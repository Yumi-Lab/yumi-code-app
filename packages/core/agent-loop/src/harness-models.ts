/**
 * The model picker's `yumi-code` provider: its models are the ones the Yumi Code harness itself can route to, read
 * from `yumi-code models --json` each time the catalog asks (no cache: the list follows the harness's own config).
 * Turns never stream through this adapter; the agent loop hands them to the harness (see harness.ts).
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { LlmAdapter, LlmError, type GenerateOptions, type LlmModelInfo, type StreamChunk } from '@deepseek-ai/dsh-llm'
import type { YumiAccountOffers } from '@deepseek-ai/dsh-client-store'

/** The provider route the picker shows for the harness's models. */
export const HARNESS_PROVIDER = 'yumi-code'

/** The model id that leaves the choice to the harness: the turn runs without --model, on the harness's own default. */
export const HARNESS_DEFAULT_MODEL = 'default'

/** The harness's model listing; it prints JSON even when a provider has an error, then exits 1. */
export const MODELS_ARGS = ['models', '--json'] as const

/** The harness's own provider, the Yumi gateway (yumi-cli `provider.OfficialEndpointName`): the only one with offers. */
export const HARNESS_ACCOUNT_PROVIDER = 'yumi'

const run = promisify(execFile)

/** One Yumi model's offer in `models --json`, under the gateway catalog's own field names. */
interface HarnessModelOffer {
  ref: string
  /** Whether the account's plan includes the model. */
  included: boolean
  /** The cheapest public plan that includes a model the account's plan does not. */
  available_from?: { plan: string; subscribe_url: string }
}

/** `yumi-code models --json`, as far as the app reads it (null providers: no account signed in). */
export interface HarnessModels {
  providers?: { name?: string; refs?: string[]; models?: HarnessModelOffer[]; error?: string }[] | null
}

/**
 * Where the account's plan stops: the gateway's subscribe address of the first Yumi model outside the plan.
 * @param listing - the harness's model listing.
 * @returns the address, null when every Yumi model is in the plan, or the harness's error.
 */
export function accountOffers(listing: HarnessModels): YumiAccountOffers {
  const yumi = (listing.providers ?? []).find(provider => provider.name === HARNESS_ACCOUNT_PROVIDER)
  if (yumi?.error !== undefined) return { error: yumi.error }
  const url = yumi?.models?.map(model => model.included ? undefined : model.available_from?.subscribe_url)
    .find(address => address !== undefined)
  if (url === undefined) return { url: null }
  return /^https?:\/\//u.test(url) ? { url } : { error: `the harness gave the subscribe address ${JSON.stringify(url)}, which is not a web address` }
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
    const { stdout } = await run(await this.command(), MODELS_ARGS)
    return harnessModelInfos(JSON.parse(stdout) as HarnessModels)
  }

  stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    throw new LlmError(
      `provider "${HARNESS_PROVIDER}" (model "${options.model}") is run by the Yumi Code harness for agent turns only; `
      + 'a direct model call (session title, summary) does not go through the harness, so it has no model to run on',
      'INVALID_REQUEST',
    )
  }
}
