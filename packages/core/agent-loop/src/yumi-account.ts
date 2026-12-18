/**
 * Host half of the Yumi account screen. A harness built for the public Yumi Code release starts no agent without a
 * signed-in Yumi account: it says so on a start-failure `result` line whose `startup_failure_reason`
 * is `yumi_account_required`, and signs in with `account login` (OpenID Connect in the browser, answered on
 * 127.0.0.1; an unknown e-mail address creates the account at its first code), and out with `account logout`.
 * `account status --json` names the account, where its key comes from, and the issuer's sign-up page. The page reads
 * the state on `YUMI_ACCOUNT_PATH`, starts the sign-in on `YUMI_ACCOUNT_LOGIN_PATH` and the sign-out on
 * `YUMI_ACCOUNT_LOGOUT_PATH`; the account key stays with the harness.
 */
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import type { YumiAccountOffers, YumiAccountState } from '@deepseek-ai/dsh-client-store'
import { HARNESS_ACCOUNT_REQUIRED_REASON, type HarnessLine } from './harness.ts'
import { MODELS_ARGS, accountOffers, type HarnessModels } from './harness-models.ts'

/**
 * The cheapest launch that passes the harness's account check: print mode with its stream-json start-failure line,
 * `--init-only` to exit before any model call, `--bare` so no user hook runs.
 */
export const ACCOUNT_PROBE_ARGS = ['--init-only', '--bare', '-p', '--output-format', 'stream-json'] as const

/** The harness's sign-in command. */
export const ACCOUNT_LOGIN_ARGS = ['account', 'login'] as const

/** The harness's key sign-in: the key is read on stdin (never an argument, which `ps` shows), checked, then stored. */
export const ACCOUNT_KEY_ARGS = ['account', 'login', '--key-stdin'] as const

/** The harness's sign-out command: the stored account leaves this computer. */
export const ACCOUNT_LOGOUT_ARGS = ['account', 'logout'] as const

/** The harness's account description: one JSON line on stdout, exit 0 with or without an account, no network call. */
export const ACCOUNT_STATUS_ARGS = ['account', 'status', '--json'] as const

/** `account status --json`, as the harness writes it (yumi-cli `account_gate_yumicode.go`). */
export interface HarnessAccountStatus {
  signed_in: boolean
  email: string | null
  sub: string | null
  /** `env` when the key is the one in YUMI_ACCOUNT_KEY, which no sign-out removes. */
  source: 'stored' | 'env' | null
  site_url: string
  signup_url: string
}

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
 * @param input - written to stdin, which is then closed; without it the child reads an empty stdin.
 * @returns the exit code and output lines.
 */
function run(
  command: string, args: readonly string[], onStderrLine?: (line: string) => void, input?: string,
): Promise<ChildOutcome> {
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] })
  // A child that exits before reading its stdin makes the write fail; its exit code says why.
  child.stdin.on('error', () => {})
  child.stdin.end(input)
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
 * @param account - the harness's account description, for the sign-up page and the account it names.
 * @returns `required` for the harness's account refusal, `ready` for a clean exit, `unavailable` otherwise.
 */
export function probeState(outcome: ChildOutcome, command: string, account: HarnessAccountStatus): YumiAccountState {
  for (const raw of outcome.stdout) {
    if (!raw.startsWith('{')) continue
    const line = JSON.parse(raw) as HarnessLine
    if (line.type === 'result' && line.startup_failure_reason === HARNESS_ACCOUNT_REQUIRED_REASON) {
      const [message] = Array.isArray(line.errors) ? line.errors as unknown[] : []
      return {
        state: 'required',
        message: typeof message === 'string' ? message : outcome.stderr.join('\n'),
        signupUrl: account.signup_url,
      }
    }
  }
  if (outcome.error !== undefined) return { state: 'unavailable', message: `${command}: ${outcome.error.message}` }
  if (outcome.code === 0) return { state: 'ready', fromEnvironment: account.source === 'env', email: account.email }
  return { state: 'unavailable', message: `${command} exited with code ${String(outcome.code)}: ${outcome.stderr.join('\n').trim()}` }
}

/**
 * Read `account status --json`. A harness without the command (one built before it) or with another output cannot
 * name the sign-up page, so the app refuses it instead of guessing an address.
 * @param outcome - the command's exit and output.
 * @param command - the harness, named in the refusal.
 * @returns the description, or the refusal as an `unavailable` state.
 */
export function accountStatus(outcome: ChildOutcome, command: string): HarnessAccountStatus | YumiAccountState {
  const refusal = (why: string): YumiAccountState => ({
    state: 'unavailable',
    message: `${command} ${ACCOUNT_STATUS_ARGS.join(' ')} ${why}; this app needs a Yumi Code harness that has this command`,
  })
  if (outcome.error !== undefined) return refusal(`could not start: ${outcome.error.message}`)
  if (outcome.code !== 0) return refusal(`exited with code ${String(outcome.code)}: ${outcome.stderr.join('\n').trim()}`)
  const line = outcome.stdout.find(raw => raw.startsWith('{'))
  let parsed: unknown
  try {
    parsed = line === undefined ? undefined : JSON.parse(line)
  } catch {
    parsed = undefined
  }
  const status = parsed as Partial<HarnessAccountStatus> | undefined
  if (typeof status?.signup_url !== 'string' || typeof status.signed_in !== 'boolean') {
    return refusal(`printed no account description (signed_in, signup_url): ${outcome.stdout.join('\n').trim()}`)
  }
  return status as HarnessAccountStatus
}

/** A refused key-route body: a stable code, what is wrong, and where. */
export interface AccountKeyRefusal {
  error: { code: 'invalid_account_key_body'; message: string; loc: (string | number)[] }
}

/**
 * Read the key route's body: exactly `{"key": "<non-empty string>"}`. Anything else is refused, never guessed.
 * @param text - the raw request body.
 * @returns the key, or the refusal to answer with 422.
 */
export function accountKeyBody(text: string): { key: string } | AccountKeyRefusal {
  const refuse = (message: string, loc: (string | number)[]): AccountKeyRefusal => ({
    error: { code: 'invalid_account_key_body', message, loc: ['body', ...loc] },
  })
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return refuse('the body is not JSON; send {"key": "<account key>"}', [])
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return refuse('the body must be a JSON object', [])
  const unknown = Object.keys(body).find(name => name !== 'key')
  if (unknown !== undefined) return refuse(`unknown field \`${unknown}\`; the only field is \`key\``, [unknown])
  const { key } = body as { key?: unknown }
  if (typeof key !== 'string' || key.trim() === '') return refuse('`key` must be a non-empty string', ['key'])
  return { key: key.trim() }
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
      const account = accountStatus(await run(command, ACCOUNT_STATUS_ARGS), command)
      if ('state' in account) return account
      const state = probeState(await run(command, ACCOUNT_PROBE_ARGS), command, account)
      if (state.state !== 'unavailable') this.known = state
      return state
    })().finally(() => { this.probing = undefined })
    return this.probing
  }

  /**
   * Record that the harness refused a turn for want of an account: the known state is dropped, so the next page asks
   * the harness again and shows the screen with the harness's own explanation.
   */
  required(): void {
    if (this.known?.state !== 'signing-in') this.known = undefined
  }

  /**
   * Sign the stored account out of this computer, then ask the harness again: `required` unless a key in
   * YUMI_ACCOUNT_KEY still signs every launch in.
   * @returns the state after the sign-out.
   * @throws {Error} When the harness refuses the sign-out; the state is then unknown and asked again next time.
   */
  async signOut(): Promise<YumiAccountState> {
    const command = await this.command()
    const outcome = await run(command, ACCOUNT_LOGOUT_ARGS)
    this.known = undefined
    if (outcome.code !== 0) {
      throw new Error(`${command} account logout: ${outcome.error?.message ?? outcome.stderr.join('\n').trim()}`)
    }
    return await this.status()
  }

  /**
   * Hand an account key to the harness, which checks it with the gateway and stores it in its own vault; the Host
   * keeps nothing. A refused key leaves the account screen up with the harness's own words.
   * @param key - the account key, as the person pasted it.
   * @returns the state after the sign-in.
   */
  async useKey(key: string): Promise<YumiAccountState> {
    const command = await this.command()
    const outcome = await run(command, ACCOUNT_KEY_ARGS, undefined, key)
    this.known = undefined
    const after = await this.status()
    if (outcome.code !== 0 && after.state === 'required') {
      this.known = { ...after, message: outcome.error?.message ?? outcome.stderr.at(-1) ?? `${command} account login --key-stdin failed` }
    }
    return this.known ?? after
  }

  /**
   * Where the account's plan stops, read afresh each time from the gateway catalog the harness lists: a subscription
   * changes it, and the catalog is not the offline account state `status()` keeps. The harness prints its listing even
   * when it exits 1 for a provider's error, so the listing is read whatever the exit code.
   * @returns the subscribe address, null when the plan includes every Yumi model, or why the catalog was not read.
   */
  async offers(): Promise<YumiAccountOffers> {
    const command = await this.command()
    const outcome = await run(command, MODELS_ARGS)
    try {
      return accountOffers(JSON.parse(outcome.stdout.join('\n')) as HarnessModels)
    } catch {
      return { error: `${command} ${MODELS_ARGS.join(' ')}: ${outcome.error?.message ?? outcome.stderr.at(-1) ?? `exit ${outcome.code}, no JSON listing`}` }
    }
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
      this.known = undefined
      const after = await this.status()
      // A sign-in that ended without an account keeps the sign-in's own last words, not the probe's general refusal.
      if (outcome.code !== 0 && after.state === 'required') {
        this.known = { ...after, message: outcome.error?.message ?? outcome.stderr.at(-1) ?? `${command} account login failed` }
      }
      resolve(this.known ?? after)
    })().catch((error: unknown) => {
      this.known = { state: 'unavailable', message: String(error) }
      resolve(this.known)
    }).finally(() => { this.signingIn = undefined })
    return promise
  }
}
