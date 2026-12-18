import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { HARNESS_ACCOUNT_REQUIRED_REASON } from '../src/harness.ts'
import { accountOffers } from '../src/harness-models.ts'
import { YumiAccount, accountKeyBody, accountStatus, probeState, type HarnessAccountStatus } from '../src/yumi-account.ts'

const REFUSAL = 'No Yumi Code account is connected. Run `yumi-code account login` to sign in.'
const SIGN_IN_URL = 'http://127.0.0.1:9/authorize/?client_id=yumi-cli'
const SIGNUP_URL = 'https://issuer.example/accounts/signup/'
const EMAIL = 'person@example.com'
const GOOD_KEY = 'good-key'
const KEY_REFUSED = 'The gateway refused the key: it was revoked or is unknown.'
/** The harness's environment key; a test that sets it stubs the Host's environment, which every child inherits. */
const KEY_ENV = 'YUMI_ACCOUNT_KEY'

/** `account status --json` with nothing signed in. */
const SIGNED_OUT: HarnessAccountStatus = {
  signed_in: false, email: null, sub: null, source: null, site_url: 'https://issuer.example', signup_url: SIGNUP_URL,
}

const dirs: string[] = []
afterEach(() => {
  vi.unstubAllEnvs()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/**
 * A stand-in harness: its probe refuses until its sign-in ran, its sign-in prints the address the way
 * `yumi-code account login` does, then signs in, its sign-out signs out, and `account status --json` describes it.
 * @returns the executable's path.
 */
function fakeHarness(): string {
  const dir = mkdtempSync(join(tmpdir(), 'yumi-account-'))
  dirs.push(dir)
  const marker = join(dir, 'signed-in')
  const path = join(dir, 'yumi-code')
  writeFileSync(path, `#!${process.execPath}
const { existsSync, rmSync, writeFileSync } = require('node:fs')
const args = process.argv.slice(2)
const fromEnv = process.env.${KEY_ENV} !== undefined
const stored = existsSync(${JSON.stringify(marker)})
if (args[0] === 'account' && args[1] === 'status') {
  process.stdout.write(JSON.stringify({ ...${JSON.stringify(SIGNED_OUT)}, signed_in: fromEnv || stored,
    email: fromEnv || !stored ? null : ${JSON.stringify(EMAIL)}, sub: fromEnv || !stored ? null : '1440',
    source: fromEnv ? 'env' : stored ? 'stored' : null }) + '\\n')
} else if (args[0] === 'account' && args[2] === '--key-stdin') {
  let key = ''
  process.stdin.on('data', (chunk) => { key += chunk })
  process.stdin.on('end', () => {
    if (key === ${JSON.stringify(GOOD_KEY)}) { writeFileSync(${JSON.stringify(marker)}, ''); process.exit(0) }
    process.stderr.write(${JSON.stringify(KEY_REFUSED)} + '\\n')
    process.exit(1)
  })
} else if (args[0] === 'account' && args[1] === 'logout') {
  rmSync(${JSON.stringify(marker)}, { force: true })
} else if (args[0] === 'account') {
  process.stderr.write('Opening the browser to sign in to a Yumi Code account. A new e-mail address creates the account.\\n')
  process.stderr.write('If the browser does not open, visit:\\n${SIGN_IN_URL}\\n')
  setTimeout(() => { writeFileSync(${JSON.stringify(marker)}, ''); process.exit(0) }, 50)
} else if (fromEnv || stored) {
  process.exit(0)
} else {
  process.stdout.write(JSON.stringify({ type: 'result', subtype: 'error_during_execution', is_error: true,
    errors: [${JSON.stringify(REFUSAL)}], startup_failure_reason: ${JSON.stringify(HARNESS_ACCOUNT_REQUIRED_REASON)} }) + '\\n')
  process.exit(1)
}
`)
  chmodSync(path, 0o755)
  return path
}

/**
 * The probe's stdout, captured on 2026-12-16 from a Yumi Code harness that requires an account, run as
 * `yumi-code --init-only --bare -p --output-format stream-json` on an empty config with no account and no key.
 */
const CAPTURED_REFUSAL = '{"type":"result","subtype":"error_during_execution","duration_ms":0,"duration_api_ms":0,"is_error":true,"num_turns":0,"stop_reason":null,"session_id":"8f0150fd-3773-4dce-beef-76c0514f4b57","total_cost_usd":0,"usage":{"output_tokens_details":{"thinking_tokens":0},"input_tokens":0,"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"output_tokens":0,"server_tool_use":{"web_search_requests":0,"web_fetch_requests":0},"service_tier":"standard","cache_creation":{"ephemeral_1h_input_tokens":0,"ephemeral_5m_input_tokens":0},"inference_geo":"","iterations":[],"speed":"standard","fallback_credit":null},"modelUsage":{},"permission_denials":[],"uuid":"69048647-88f4-4e34-943b-9c03feb5454e","errors":["No Yumi account is connected. Run `yumi-code account login` to sign in (a new e-mail address creates the account), or set YUMI_ACCOUNT_KEY to an account key."],"startup_failure_reason":"yumi_account_required","result_index":0}'

it('reads the harness refusal, a clean exit and a harness that could not answer', () => {
  expect(probeState({ code: 1, stdout: [CAPTURED_REFUSAL], stderr: [] }, 'yumi-code', SIGNED_OUT)).toEqual({
    state: 'required',
    message: 'No Yumi account is connected. Run `yumi-code account login` to sign in (a new e-mail address creates the account), or set YUMI_ACCOUNT_KEY to an account key.',
    signupUrl: SIGNUP_URL,
  })
  const refusal = JSON.stringify({ type: 'result', startup_failure_reason: HARNESS_ACCOUNT_REQUIRED_REASON, errors: [REFUSAL] })
  expect(probeState({ code: 1, stdout: [refusal], stderr: [REFUSAL] }, 'yumi-code', SIGNED_OUT))
    .toEqual({ state: 'required', message: REFUSAL, signupUrl: SIGNUP_URL })
  const stored: HarnessAccountStatus = { ...SIGNED_OUT, signed_in: true, email: EMAIL, sub: '1440', source: 'stored' }
  expect(probeState({ code: 0, stdout: [], stderr: [] }, 'yumi-code', stored))
    .toEqual({ state: 'ready', fromEnvironment: false, email: EMAIL })
  expect(probeState({ code: 0, stdout: [], stderr: [] }, 'yumi-code', { ...SIGNED_OUT, signed_in: true, source: 'env' }))
    .toEqual({ state: 'ready', fromEnvironment: true, email: null })
  expect(probeState({ code: 2, stdout: [], stderr: ['flag provided but not defined: -init-only'] }, 'yumi-code', SIGNED_OUT))
    .toEqual({ state: 'unavailable', message: 'yumi-code exited with code 2: flag provided but not defined: -init-only' })
  expect(probeState({ code: null, stdout: [], stderr: [], error: new Error('spawn yumi-code ENOENT') }, 'yumi-code', SIGNED_OUT))
    .toEqual({ state: 'unavailable', message: 'yumi-code: spawn yumi-code ENOENT' })
})

it('reads the account description, and refuses a harness without it instead of guessing the sign-up page', () => {
  expect(accountStatus({ code: 0, stdout: [JSON.stringify(SIGNED_OUT)], stderr: [] }, 'yumi-code')).toEqual(SIGNED_OUT)
  // Captured on 2026-12-18 from a harness built before the command.
  expect(accountStatus({ code: 1, stdout: [], stderr: ["error: unknown command 'status'"] }, 'yumi-code')).toEqual({
    state: 'unavailable',
    message: "yumi-code account status --json exited with code 1: error: unknown command 'status'; this app needs a Yumi Code harness that has this command",
  })
  expect(accountStatus({ code: 0, stdout: ['{"signed_in":false}'], stderr: [] }, 'yumi-code')).toMatchObject({ state: 'unavailable' })
  expect(accountStatus({ code: 0, stdout: ['{not json'], stderr: [] }, 'yumi-code')).toMatchObject({ state: 'unavailable' })
})

it('asks for an account, hands out the sign-in address, then takes the account once the sign-in ends', async () => {
  vi.stubEnv(KEY_ENV, undefined)
  const harness = fakeHarness()
  const account = new YumiAccount(() => Promise.resolve(harness))
  await expect(account.status()).resolves.toEqual({ state: 'required', message: REFUSAL, signupUrl: SIGNUP_URL })
  const signingIn = { state: 'signing-in', url: SIGN_IN_URL }
  await expect(account.signIn()).resolves.toEqual(signingIn)
  // A second page joins the sign-in running instead of starting another.
  await expect(account.signIn()).resolves.toEqual(signingIn)
  await vi.waitFor(async () => {
    await expect(account.status()).resolves.toEqual({ state: 'ready', fromEnvironment: false, email: EMAIL })
  })
})

it('signs the stored account out and asks the harness again', async () => {
  vi.stubEnv(KEY_ENV, undefined)
  const harness = fakeHarness()
  const account = new YumiAccount(() => Promise.resolve(harness))
  await account.signIn()
  await vi.waitFor(async () => {
    await expect(account.status()).resolves.toEqual({ state: 'ready', fromEnvironment: false, email: EMAIL })
  })
  await expect(account.signOut()).resolves.toEqual({ state: 'required', message: REFUSAL, signupUrl: SIGNUP_URL })
})

it('says the account comes from the environment key, which a sign-out does not remove', async () => {
  vi.stubEnv(KEY_ENV, 'test-key')
  const harness = fakeHarness()
  const account = new YumiAccount(() => Promise.resolve(harness))
  const fromEnvironment = { state: 'ready', fromEnvironment: true, email: null }
  await expect(account.status()).resolves.toEqual(fromEnvironment)
  await expect(account.signOut()).resolves.toEqual(fromEnvironment)
})

it('asks the harness again when a turn was refused after the account was taken', async () => {
  vi.stubEnv(KEY_ENV, 'test-key')
  const harness = fakeHarness()
  const account = new YumiAccount(() => Promise.resolve(harness))
  await expect(account.status()).resolves.toMatchObject({ state: 'ready' })
  vi.stubEnv(KEY_ENV, undefined)
  account.required()
  await expect(account.status()).resolves.toEqual({ state: 'required', message: REFUSAL, signupUrl: SIGNUP_URL })
})

it('hands a pasted key to the harness on stdin, and keeps the harness refusal when it is refused', async () => {
  vi.stubEnv(KEY_ENV, undefined)
  const harness = fakeHarness()
  const account = new YumiAccount(() => Promise.resolve(harness))
  await expect(account.useKey('wrong-key')).resolves.toEqual({ state: 'required', message: KEY_REFUSED, signupUrl: SIGNUP_URL })
  await expect(account.useKey(GOOD_KEY)).resolves.toEqual({ state: 'ready', fromEnvironment: false, email: EMAIL })
})

it('takes exactly {"key": "..."} on the key route, and says what is wrong and where otherwise', () => {
  expect(accountKeyBody('{"key":" abc "}')).toEqual({ key: 'abc' })
  expect(accountKeyBody('{"Key":"abc"}')).toEqual({
    error: { code: 'invalid_account_key_body', message: 'unknown field `Key`; the only field is `key`', loc: ['body', 'Key'] },
  })
  expect(accountKeyBody('{"key":""}')).toMatchObject({ error: { loc: ['body', 'key'] } })
  expect(accountKeyBody('{"key":12}')).toMatchObject({ error: { loc: ['body', 'key'] } })
  expect(accountKeyBody('abc')).toMatchObject({ error: { loc: ['body'] } })
  expect(accountKeyBody('[]')).toMatchObject({ error: { loc: ['body'] } })
})

/**
 * `yumi-code models --json` for an account on the free plan, captured on 2026-12-18 from a harness built at yumi-cli
 * 5e310f230 (johndoe@3d-expert.fr), trimmed to two models and one price; the path is replaced.
 */
const CAPTURED_FREE_PLAN = '{"path":"/home/person/.yumi/config.env","providers":[{"name":"yumi","base_url":"https://api.yumi-lab.ai/v1","has_key":true,"refs":["yumi:lime-1.5-free","yumi:go-image-2.5-flash"],"models":[{"ref":"yumi:lime-1.5-free","included":true},{"ref":"yumi:go-image-2.5-flash","included":false,"available_from":{"plan":"Ulysse","prices":[{"currency":"CNY","period":"month","amount_minor":4900}],"subscribe_url":"https://yumi-lab.ai"}}]}]}'

/**
 * A stand-in harness that prints `stdout` and exits with `code`, whatever it is asked.
 * @returns the executable's path.
 */
function printingHarness(stdout: string, code: number): string {
  const dir = mkdtempSync(join(tmpdir(), 'yumi-offers-'))
  dirs.push(dir)
  const path = join(dir, 'yumi-code')
  writeFileSync(path, `#!${process.execPath}\nprocess.stdout.write(${JSON.stringify(stdout)} + '\\n')\nprocess.exitCode = ${code}\n`)
  chmodSync(path, 0o755)
  return path
}

it('points to the gateway offers when the plan leaves a Yumi model out, and to nothing when it includes them all', () => {
  expect(accountOffers(JSON.parse(CAPTURED_FREE_PLAN))).toEqual({ url: 'https://yumi-lab.ai' })
  expect(accountOffers({ providers: [{ name: 'yumi', models: [{ ref: 'yumi:prime-1.1', included: true }] }] })).toEqual({ url: null })
  expect(accountOffers({ providers: null })).toEqual({ url: null })
  expect(accountOffers({ providers: [{ name: 'yumi', models: [{ ref: 'yumi:x', included: false, available_from: { plan: 'P', subscribe_url: 'javascript:alert(1)' } }] }] }))
    .toMatchObject({ error: expect.stringContaining('not a web address') })
})

it('reads the offers from the listing a harness prints before exiting 1, and says why when there is none', async () => {
  const unreadable = JSON.stringify({ path: '/x', providers: [{ name: 'yumi', refs: [], error: 'catalog: dial tcp: connection refused' }] })
  await expect(new YumiAccount(() => Promise.resolve(printingHarness(CAPTURED_FREE_PLAN, 0))).offers()).resolves.toEqual({ url: 'https://yumi-lab.ai' })
  await expect(new YumiAccount(() => Promise.resolve(printingHarness(unreadable, 1))).offers())
    .resolves.toEqual({ error: 'catalog: dial tcp: connection refused' })
  await expect(new YumiAccount(() => Promise.resolve(printingHarness('unknown command "models"', 2))).offers())
    .resolves.toMatchObject({ error: expect.stringContaining('exit 2, no JSON listing') })
})
