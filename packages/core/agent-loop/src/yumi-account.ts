/**
 * Host half of the Yumi account screen. A harness built for the public Yumi Code release starts no agent without a
 * signed-in Yumi account: it says so on a start-failure `result` line whose `startup_failure_reason`
 * is `yumi_account_required`, and signs in with `account login` (OpenID Connect in the browser, answered on
 * 127.0.0.1; an unknown e-mail address creates the account at its first code). The page reads the state on
 * `YUMI_ACCOUNT_PATH` and starts the sign-in on `YUMI_ACCOUNT_LOGIN_PATH`; the account key stays with the harness.
 */
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import type { YumiAccountState } from '@deepseek-ai/dsh-client-store'
import { HARNESS_ACCOUNT_REQUIRED_REASON, type HarnessLine } from './harness.ts'

/**
 * The cheapest launch that passes the harness's account check: print mode with its stream-json start-failure line,
 * `--init-only` to exit before any model call, `--bare` so no user hook runs.
 */
export const ACCOUNT_PROBE_ARGS = ['--init-only', '--bare', '-p', '--output-format', 'stream-json'] as const

/** The harness's sign-in command. */
export const ACCOUNT_LOGIN_ARGS = ['account', 'login'] as const

/** What one finished child process left. */
interface ChildOutcome {
  code: number | null
  stdout: string[]
  stderr: string[]
  /** Set when the process could not start. */
  error?: Error
}

/**
 * Run a command to its end, keeping its output lines.
 * @param command - executable.
 * @param args - arguments.
 * @param onStderrLine - called for each stderr line as it arrives.
 * @returns the exit code and output lines.
 */
function run(command: string, args: readonly string[], onStderrLine?: (line: string) => void): Promise<ChildOutcome> {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
  const stdout: string[] = []
  const stderr: string[] = []
  createInterface({ input: child.stdout }).on('line', (line) => { stdout.push(line) })
  createInterface({ input: child.stderr }).on('line', (line) => {
    stderr.push(line)
    onStderrLine?.(line)
  })
  return new Promise((resolve) => {
    child.once('error', (error) => { resolve({ code: null, stdout, stderr, error }) })
    child.once('close', (code) => { resolve({ code, stdout, stderr }) })
  })
}

/**
 * Read the account state from a finished probe.
 * @param outcome - the probe's exit and output.
 * @param command - the harness, named in an `unavailable` message.
 * @returns `required` for the harness's account refusal, `ready` for a clean exit, `unavailable` otherwise.
 */
export function probeState(outcome: ChildOutcome, command: string): YumiAccountState {
  for (const raw of outcome.stdout) {
    if (!raw.startsWith('{')) continue
    const line = JSON.parse(raw) as HarnessLine
    if (line.type === 'result' && line.startup_failure_reason === HARNESS_ACCOUNT_REQUIRED_REASON) {
      const [message] = Array.isArray(line.errors) ? line.errors as unknown[] : []
      return { state: 'required', message: typeof message === 'string' ? message : outcome.stderr.join('\n') }
    }
  }
  if (outcome.error !== undefined) return { state: 'unavailable', message: `${command}: ${outcome.error.message}` }
  if (outcome.code === 0) return { state: 'ready' }
  return { state: 'unavailable', message: `${command} exited with code ${String(outcome.code)}: ${outcome.stderr.join('\n').trim()}` }
}

/** The account state the Host keeps for every page, and the one sign-in it may run. */
export class YumiAccount {
  /** The last known state; undefined until the harness is asked. */
  private known: YumiAccountState | undefined
  private probing: Promise<YumiAccountState> | undefined
  /** Resolves with the sign-in's address, or with the state it ended on when it gave none. */
  private signingIn: Promise<YumiAccountState> | undefined

  /** @param command - resolves the harness executable (agent-loop's `harnessCommand()`). */
  constructor(private readonly command: () => Promise<string>) {}

  /**
   * The account state, asking the harness when nothing is known yet. An `unavailable` answer is not kept, so the next
   * page asks again.
   * @returns the state.
   */
  status(): Promise<YumiAccountState> {
    if (this.known !== undefined) return Promise.resolve(this.known)
    this.probing ??= (async () => {
      const command = await this.command()
      const state = probeState(await run(command, ACCOUNT_PROBE_ARGS), command)
      if (state.state !== 'unavailable') this.known = state
      return state
    })().finally(() => { this.probing = undefined })
    return this.probing
  }

  /**
   * Record that the harness refused a turn for want of an account, so every page shows the screen again.
   * @param message - the harness's explanation.
   */
  required(message: string): void {
    if (this.known?.state !== 'signing-in') this.known = { state: 'required', message }
  }

  /**
   * Start the harness's sign-in, or join the one running. Resolves once the harness printed the address the browser
   * signs in at; the sign-in then goes on in the background, and its end updates the state (`ready` after a fresh
   * check, `required` with the harness's last words otherwise).
   * @returns the `signing-in` state with its address, or the state the sign-in ended on before giving one.
   */
  signIn(): Promise<YumiAccountState> {
    if (this.known?.state === 'signing-in') return Promise.resolve(this.known)
    if (this.signingIn !== undefined) return this.signingIn
    const { promise, resolve } = Promise.withResolvers<YumiAccountState>()
    this.signingIn = promise
    void (async () => {
      const command = await this.command()
      const outcome = await run(command, ACCOUNT_LOGIN_ARGS, (line) => {
        // The harness prints the address on its own line after "If the browser does not open, visit:".
        if (this.known?.state === 'signing-in' || !/^https?:\/\//u.test(line)) return
        this.known = { state: 'signing-in', url: line.trim() }
        resolve(this.known)
      })
      this.known = outcome.code === 0
        ? undefined
        : { state: 'required', message: outcome.error?.message ?? outcome.stderr.at(-1) ?? `${command} account login failed` }
      resolve(await this.status())
    })().catch((error: unknown) => {
      this.known = { state: 'unavailable', message: String(error) }
      resolve(this.known)
    }).finally(() => { this.signingIn = undefined })
    return promise
  }
}
