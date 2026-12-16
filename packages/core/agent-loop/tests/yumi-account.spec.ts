import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { HARNESS_ACCOUNT_REQUIRED_REASON } from '../src/harness.ts'
import { YumiAccount, probeState } from '../src/yumi-account.ts'

const REFUSAL = 'No Yumi Code account is connected. Run `yumi-code account login` to sign in.'
const SIGN_IN_URL = 'http://127.0.0.1:9/authorize/?client_id=yumi-cli'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

/**
 * A stand-in harness: its probe refuses until its sign-in ran, and its sign-in prints the address the way
 * `yumi-code account login` does, then signs in.
 * @returns the executable's path.
 */
function fakeHarness(): string {
  const dir = mkdtempSync(join(tmpdir(), 'yumi-account-'))
  dirs.push(dir)
  const marker = join(dir, 'signed-in')
  const path = join(dir, 'yumi-code')
  writeFileSync(path, `#!${process.execPath}
const { existsSync, writeFileSync } = require('node:fs')
const args = process.argv.slice(2)
if (args[0] === 'account') {
  process.stderr.write('Opening the browser to sign in to a Yumi Code account. A new e-mail address creates the account.\\n')
  process.stderr.write('If the browser does not open, visit:\\n${SIGN_IN_URL}\\n')
  setTimeout(() => { writeFileSync(${JSON.stringify(marker)}, ''); process.exit(0) }, 50)
} else if (existsSync(${JSON.stringify(marker)})) {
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
  expect(probeState({ code: 1, stdout: [CAPTURED_REFUSAL], stderr: [] }, 'yumi-code'))
    .toEqual({ state: 'required', message: 'No Yumi account is connected. Run `yumi-code account login` to sign in (a new e-mail address creates the account), or set YUMI_ACCOUNT_KEY to an account key.' })
  const refusal = JSON.stringify({ type: 'result', startup_failure_reason: HARNESS_ACCOUNT_REQUIRED_REASON, errors: [REFUSAL] })
  expect(probeState({ code: 1, stdout: [refusal], stderr: [REFUSAL] }, 'yumi-code')).toEqual({ state: 'required', message: REFUSAL })
  expect(probeState({ code: 0, stdout: [], stderr: [] }, 'yumi-code')).toEqual({ state: 'ready' })
  expect(probeState({ code: 2, stdout: [], stderr: ['flag provided but not defined: -init-only'] }, 'yumi-code'))
    .toEqual({ state: 'unavailable', message: 'yumi-code exited with code 2: flag provided but not defined: -init-only' })
  expect(probeState({ code: null, stdout: [], stderr: [], error: new Error('spawn yumi-code ENOENT') }, 'yumi-code'))
    .toEqual({ state: 'unavailable', message: 'yumi-code: spawn yumi-code ENOENT' })
})

it('asks for an account, hands out the sign-in address, then takes the account once the sign-in ends', async () => {
  const harness = fakeHarness()
  const account = new YumiAccount(() => Promise.resolve(harness))
  await expect(account.status()).resolves.toEqual({ state: 'required', message: REFUSAL })
  const signingIn = { state: 'signing-in', url: SIGN_IN_URL }
  await expect(account.signIn()).resolves.toEqual(signingIn)
  // A second page joins the sign-in running instead of starting another.
  await expect(account.signIn()).resolves.toEqual(signingIn)
  await vi.waitFor(async () => { await expect(account.status()).resolves.toEqual({ state: 'ready' }) })
})

it('asks again when a turn was refused after the account was taken', async () => {
  const account = new YumiAccount(() => Promise.resolve(process.execPath))
  account.required(REFUSAL)
  await expect(account.status()).resolves.toEqual({ state: 'required', message: REFUSAL })
})
