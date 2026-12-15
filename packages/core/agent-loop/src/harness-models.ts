/**
 * The model picker's `yumi-code` provider: its models are the ones the Yumi Code harness itself can route to, read
 * from `yumi-code models --json` each time the catalog asks (no cache: the list follows the harness's own config).
 * Turns never stream through this adapter; the agent loop hands them to the harness (see harness.ts).
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { LlmAdapter, LlmError, type GenerateOptions, type LlmModelInfo, type StreamChunk } from '@deepseek-ai/dsh-llm'

/** The provider route the picker shows for the harness's models. */
export const HARNESS_PROVIDER = 'yumi-code'

/** The model id that leaves the choice to the harness: the turn runs without --model, on the harness's own default. */
export const HARNESS_DEFAULT_MODEL = 'default'

const run = promisify(execFile)

/** `yumi-code models --json`, as far as the catalog reads it. */
interface HarnessModels {
  providers?: { name?: string; refs?: string[] }[]
}

/** Parse the harness's model listing into catalog entries: the harness default first, then one per model reference. */
export function harnessModelInfos(listing: HarnessModels): LlmModelInfo[] {
  const refs = (listing.providers ?? []).flatMap(provider => provider.refs ?? [])
  return [HARNESS_DEFAULT_MODEL, ...refs].map(ref => ({ provider: HARNESS_PROVIDER, id: ref, name: ref }))
}

export class HarnessModelsAdapter extends LlmAdapter {
  /** @param command - resolves the harness executable (agent-loop's `harnessCommand()`). */
  constructor(private readonly command: () => Promise<string>) {
    super()
  }

  override async listModels(_provider: string): Promise<readonly LlmModelInfo[]> {
    const { stdout } = await run(await this.command(), ['models', '--json'])
    return harnessModelInfos(JSON.parse(stdout) as HarnessModels)
  }

  stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    throw new LlmError(
      `provider "${HARNESS_PROVIDER}" (model "${options.model}") is run by the Yumi Code harness for agent turns only; `
      + 'a direct model call (session title, summary) needs a provider configured in Settings > Models',
      'INVALID_REQUEST',
    )
  }
}
