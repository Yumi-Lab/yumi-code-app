/**
 * Delegates a whole turn to the Yumi Code harness (`yumi-code`), run as a child process in print mode with its
 * stream-json output. The harness owns the model calls, the system prompt and the tools; this module only translates
 * its output lines into this session's durable events and live assistant frames, and routes its permission requests
 * through the approval service so the UI asks the user.
 *
 * Line mapping (one harness model call = one step here):
 * - `system/status requesting`: a model call starts, so a step opens.
 * - `stream_event` text/thinking deltas: live `text-delta` / `reasoning-delta` chunks.
 * - `assistant`: the complete blocks of the call (text, thinking, tool_use) and its token usage.
 * - `permission_request`: `approval.request()`, answered on stdin with a `permission_response` line.
 * - `user` with `tool_result`: `tool/result` for the matching `tool/call`.
 * - `result`: the turn ends, completed or failed.
 *
 * ponytail: images in the user's message and messages sent mid-turn (steer) are not forwarded yet; the harness
 * supports both (`--prompt-file`, `--inject-stdin` `user_message` lines), so they are the next additions.
 */
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { Agent, ModelSelection } from '@deepseek-ai/dsh-agent'
import {
  createAssistantMessage,
  createToolResultMessage,
  type ContentBlock,
  type StreamChunk,
  type TokenUsage,
  type ToolCallId,
} from '@deepseek-ai/dsh-llm'
import type { Session, SessionSeq, TurnEndReason, UserMessage } from '@deepseek-ai/dsh-session'
import type { AssistantStreamAttempt } from './assistant-stream.ts'
import { HARNESS_DEFAULT_MODEL } from './harness-models.ts'

/** The session id prefix this host gives its sessions; the harness takes the bare UUID. */
const SESSION_ID_PREFIX = 'session-'

/** What the loop lends one harness turn. */
export interface HarnessTurnHost {
  readonly agent: Agent
  readonly session: Session
  readonly turn: number
  readonly signal: AbortSignal
  readonly selection: Readonly<ModelSelection>
  /** The harness executable. */
  readonly command: string
  /** The messages this turn claimed from the inbox. */
  readonly messages: readonly UserMessage[]
  /** Opens a live assistant attempt for one step. */
  attempt(step: number): AssistantStreamAttempt
  /** Records the step the loop is in, for cancellation and error reporting. */
  setStep(step: number): void
  /** Tells the account screen the harness refused to start for want of a Yumi account. */
  accountRequired(message: string): void
  /** The approval service, when one is mounted. */
  approval(): { request(req: { agent: Agent; toolName: string; callId?: ToolCallId; signal?: AbortSignal }): Promise<string> } | undefined
}

/** One harness output line, as far as this translation reads it. */
export interface HarnessLine {
  type: string
  subtype?: string
  status?: string
  event?: { type: string; delta?: { type: string; text?: string; thinking?: string } }
  message?: { content?: unknown; usage?: HarnessUsage }
  tool_name?: string
  tool_args?: string
  is_error?: boolean
  result?: string
  errors?: unknown
  /** Why the harness stopped before any session, on its start-failure `result` line. */
  startup_failure_reason?: string
}

/**
 * The start-failure reason of a harness built for the public Yumi Code release when no Yumi account is signed in, or
 * the gateway refuses its key.
 */
export const HARNESS_ACCOUNT_REQUIRED_REASON = 'yumi_account_required'

/**
 * The turn ending a harness `result` line reports. A launch refused for want of a Yumi account ends with
 * `ACCOUNT_SIGN_IN_REQUIRED` and the harness's own message, so the UI asks for the sign-in instead of showing an error.
 * @param line - the `result` line.
 * @returns the reason `turn/end` records.
 */
export function harnessResultEnding(line: HarnessLine): TurnEndReason {
  if (line.subtype === 'success' && line.is_error !== true) return { kind: 'completed' }
  if (line.startup_failure_reason === HARNESS_ACCOUNT_REQUIRED_REASON) {
    const [message] = Array.isArray(line.errors) ? line.errors as unknown[] : []
    return { kind: 'error', error: { message: typeof message === 'string' ? message : HARNESS_ACCOUNT_REQUIRED_REASON, code: 'ACCOUNT_SIGN_IN_REQUIRED' } }
  }
  return { kind: 'error', error: { message: line.result ?? JSON.stringify(line.errors ?? line.subtype), code: 'UNKNOWN' } }
}

interface HarnessUsage {
  input_tokens?: number
  output_tokens?: number
  cache_read_input_tokens?: number
  cache_creation_input_tokens?: number
}

interface HarnessBlock {
  type: string
  text?: string
  thinking?: string
  id?: string
  name?: string
  input?: unknown
  tool_use_id?: string
  content?: unknown
  is_error?: boolean
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map(part => (part as { text?: string }).text ?? '').join('\n')
}

function tokenUsage(usage: HarnessUsage): TokenUsage {
  const inputTokens = (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0)
  const outputTokens = usage.output_tokens ?? 0
  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    ...usage.cache_read_input_tokens ? { cacheReadTokens: usage.cache_read_input_tokens } : {},
    ...usage.cache_creation_input_tokens ? { cacheWriteTokens: usage.cache_creation_input_tokens } : {},
  }
}

/**
 * The harness arguments for one turn: print mode, stream-json, the session to resume or create, cwd and model.
 * The default model passes no --model, so the harness picks its own.
 */
export function harnessArgs(sessionId: string, cwd: string, model: string, prompt: string): string[] {
  const id = sessionId.startsWith(SESSION_ID_PREFIX) ? sessionId.slice(SESSION_ID_PREFIX.length) : sessionId
  return ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--inject-stdin',
    '--session', id, '--cwd', cwd, ...model === HARNESS_DEFAULT_MODEL ? [] : ['--model', model], '--', prompt]
}

/** One open step: its live attempt, the blocks the harness delivered, and its tool calls. */
class HarnessStep {
  private chunkIndex = 0
  private streamedText: number | undefined
  private streamedReasoning: number | undefined
  private usage: TokenUsage | undefined
  private settled = false
  readonly calls = new Map<string, { seq: SessionSeq; name: string; args: string; answered: boolean }>()

  constructor(readonly step: number, readonly live: AssistantStreamAttempt) {}

  delta(kind: 'text' | 'reasoning', text: string): void {
    const index = kind === 'text' ? (this.streamedText ??= this.chunkIndex++) : (this.streamedReasoning ??= this.chunkIndex++)
    this.live.push({ type: kind === 'text' ? 'text-delta' : 'reasoning-delta', index, text })
  }

  /** Close the blocks of one `assistant` line; streamed text and reasoning close on their own index. */
  blocks(content: HarnessBlock[], usage: HarnessUsage | undefined): void {
    if (usage !== undefined) this.usage = tokenUsage(usage)
    for (const block of content) {
      let chunk: StreamChunk
      if (block.type === 'text') {
        const index = this.streamedText ?? this.chunkIndex++
        this.streamedText = undefined
        chunk = { type: 'block-end', index, block: { type: 'text', text: block.text ?? '' } }
      } else if (block.type === 'thinking') {
        const index = this.streamedReasoning ?? this.chunkIndex++
        this.streamedReasoning = undefined
        chunk = { type: 'block-end', index, block: { type: 'reasoning', text: block.thinking ?? '' } }
      } else if (block.type === 'tool_use') {
        const index = this.chunkIndex++
        const id = brandString<ToolCallId>(block.id ?? `call-${index}`)
        const args = JSON.stringify(block.input ?? {})
        this.live.push({ type: 'tool-call-delta', index, id, name: block.name ?? '', argumentsDelta: args })
        chunk = { type: 'block-end', index, block: { type: 'tool-call', id, name: block.name ?? '', arguments: args } }
      } else {
        continue
      }
      this.live.push(chunk)
    }
  }

  /** Commit the step's assistant message, then present its tool calls. Idempotent. */
  settle(host: HarnessTurnHost): void {
    if (this.settled) return
    this.settled = true
    const { session, turn, selection } = host
    if (this.usage !== undefined) this.live.push({ type: 'usage', usage: this.usage })
    const content: ContentBlock[] = this.live.blocks()
    const toolCalls = content.filter(block => block.type === 'tool-call')
    this.live.push({ type: 'finish', reason: toolCalls.length > 0 ? { kind: 'tool-calls' } : { kind: 'stop' } })
    const source = { provider: selection.provider, model: selection.model }
    const message = createAssistantMessage({ content: this.live.blocks(), source })
    this.live.settle('assistant/message', () => session.append('assistant/message', {
      turn, step: this.step, message,
      ...this.usage === undefined ? {} : { usage: this.usage },
      stream: this.live.stream,
    }, { surfaceOp: 'append' }).seq)
    for (const call of toolCalls) {
      const seq = session.append('tool/call', { turn, step: this.step, callId: call.id, name: call.name, arguments: call.arguments }).seq
      this.calls.set(call.id, { seq, name: call.name, args: call.arguments, answered: false })
    }
  }

  get done(): boolean {
    return [...this.calls.values()].every(call => call.answered)
  }
}

/**
 * Run one turn on the harness. Resolves the turn's end reason; rejects only when the session log refuses an append.
 * @param host - what the loop lends this turn.
 * @returns the reason `turn/end` records.
 */
export async function runHarnessTurn(host: HarnessTurnHost): Promise<TurnEndReason> {
  const { session, turn, signal } = host
  const prompt = host.messages.map(message => textOf(message.content)).filter(text => text !== '').join('\n\n')
  const cwd = session.header.cwd
  if (cwd === undefined) {
    return { kind: 'error', error: { message: `session ${session.id} has no working directory to run ${host.command} in`, code: 'UNKNOWN' } }
  }
  const child = spawn(host.command, harnessArgs(session.id, cwd, host.selection.model, prompt), {
    cwd, stdio: ['pipe', 'pipe', 'pipe'],
  })
  const stderr: string[] = []
  child.stderr.setEncoding('utf8').on('data', (text: string) => { stderr.push(text) })
  const spawned = new Promise<Error | undefined>((resolve) => {
    child.once('spawn', () => { resolve(undefined) })
    child.once('error', resolve)
  })
  const exited = new Promise<number | null>(resolve => child.once('close', resolve))
  const kill = () => { child.kill() }
  signal.addEventListener('abort', kill, { once: true })

  let stepNumber = 0
  let current: HarnessStep | undefined
  let ending: TurnEndReason | undefined
  const pending: Promise<void>[] = []

  const closeStep = () => {
    if (current === undefined) return
    current.settle(host)
    session.append('step/end', { turn, step: current.step })
    current = undefined
  }
  const openStep = (): HarnessStep => {
    closeStep()
    stepNumber += 1
    host.setStep(stepNumber)
    session.append('step/start', { turn, step: stepNumber })
    if (stepNumber === 1) {
      for (const message of host.messages) session.append('user/message', message, { surfaceOp: 'append' })
    }
    const live = host.attempt(stepNumber)
    live.start()
    current = new HarnessStep(stepNumber, live)
    return current
  }
  const answer = (line: HarnessLine) => {
    const step = current
    step?.settle(host)
    const name = line.tool_name ?? ''
    const open = [...step?.calls.entries() ?? []].filter(([, call]) => !call.answered && call.name === name)
    const match = open.find(([, call]) => call.args === line.tool_args) ?? open.at(-1)
    const approval = host.approval()
    const callId = match === undefined ? {} : { callId: brandString<ToolCallId>(match[0]) }
    const decided = approval === undefined
      ? Promise.resolve('unavailable')
      : approval.request({ agent: host.agent, toolName: name, ...callId, signal })
    pending.push(decided.then((outcome) => {
      child.stdin.write(`${JSON.stringify({ type: 'permission_response', tool: name, args: line.tool_args, allow: outcome === 'allowed-once' })}\n`)
    }))
  }

  const failure = await spawned
  if (failure !== undefined) {
    signal.removeEventListener('abort', kill)
    return { kind: 'error', error: { message: `${host.command}: ${failure.message}`, code: 'UNKNOWN' } }
  }
  for await (const raw of createInterface({ input: child.stdout })) {
    if (raw.trim() === '') continue
    const line = JSON.parse(raw) as HarnessLine
    switch (line.type) {
      case 'system':
        if (line.subtype === 'status' && line.status === 'requesting') openStep()
        break
      case 'stream_event': {
        const delta = line.event?.type === 'content_block_delta' ? line.event.delta : undefined
        const step = current ?? openStep()
        if (delta?.type === 'text_delta' && delta.text) step.delta('text', delta.text)
        if (delta?.type === 'thinking_delta' && delta.thinking) step.delta('reasoning', delta.thinking)
        break
      }
      case 'assistant': {
        const step = current ?? openStep()
        step.blocks((line.message?.content ?? []) as HarnessBlock[], line.message?.usage)
        break
      }
      case 'permission_request':
        answer(line)
        break
      case 'user':
        for (const block of (line.message?.content ?? []) as HarnessBlock[]) {
          if (block.type !== 'tool_result' || block.tool_use_id === undefined || current === undefined) continue
          current.settle(host)
          const call = current.calls.get(block.tool_use_id)
          if (call === undefined) continue
          call.answered = true
          session.append('tool/result', {
            turn, step: current.step,
            message: createToolResultMessage({
              callId: brandString<ToolCallId>(block.tool_use_id),
              content: [{ type: 'text', text: textOf(block.content) }],
              isError: block.is_error === true,
            }),
          }, { surfaceOp: 'append', sourceEventSeqs: [call.seq] })
        }
        break
      case 'result':
        ending = harnessResultEnding(line)
        if (ending.kind === 'error' && ending.error.code === 'ACCOUNT_SIGN_IN_REQUIRED') host.accountRequired(ending.error.message)
        break
    }
  }
  await Promise.all(pending)
  const code = await exited
  signal.removeEventListener('abort', kill)
  if (current !== undefined && signal.aborted) {
    if (!current.live.ended) current.live.abandon()
    session.append('step/end', { turn, step: current.step })
    current = undefined
  }
  closeStep()
  if (signal.aborted) signal.throwIfAborted()
  return ending ?? {
    kind: 'error',
    error: { message: `${host.command} exited with code ${String(code)} without a result: ${stderr.join('').trim()}`, code: 'UNKNOWN' },
  }
}
