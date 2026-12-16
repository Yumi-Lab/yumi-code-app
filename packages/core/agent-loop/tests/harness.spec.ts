import { expect, it } from 'vitest'
import { HARNESS_ACCOUNT_REQUIRED_REASON, harnessArgs, harnessResultEnding } from '../src/harness.ts'
import { HARNESS_DEFAULT_MODEL, HARNESS_PROVIDER, harnessModelInfos } from '../src/harness-models.ts'

it('passes the session id without its prefix, and --model only for a chosen model', () => {
  expect(harnessArgs('session-abc', '/w', 'codebench:fixture', 'hi')).toEqual(['-p', '--output-format', 'stream-json',
    '--verbose', '--include-partial-messages', '--inject-stdin', '--session', 'abc', '--cwd', '/w',
    '--model', 'codebench:fixture', '--', 'hi'])
  expect(harnessArgs('session-abc', '/w', HARNESS_DEFAULT_MODEL, 'hi')).not.toContain('--model')
})

it('lists the harness default first, then every provider reference', () => {
  const infos = harnessModelInfos({ providers: [{ name: 'a', refs: ['a:x', 'a:y'] }, { name: 'b' }] })
  expect(infos.map(info => info.id)).toEqual([HARNESS_DEFAULT_MODEL, 'a:x', 'a:y'])
  expect(new Set(infos.map(info => info.provider))).toEqual(new Set([HARNESS_PROVIDER]))
})

it('ends a turn the harness refused for want of a Yumi account with the sign-in code, not a generic error', () => {
  const message = 'No Yumi Code account is connected. Run `yumi-code account login` to sign in.'
  expect(harnessResultEnding({
    type: 'result', subtype: 'error_during_execution', is_error: true, errors: [message],
    startup_failure_reason: HARNESS_ACCOUNT_REQUIRED_REASON,
  })).toEqual({ kind: 'error', error: { message, code: 'ACCOUNT_SIGN_IN_REQUIRED' } })
  expect(harnessResultEnding({ type: 'result', subtype: 'success', is_error: false })).toEqual({ kind: 'completed' })
  expect(harnessResultEnding({ type: 'result', subtype: 'error_max_turns', is_error: true, errors: ['too many turns'] }))
    .toEqual({ kind: 'error', error: { message: '["too many turns"]', code: 'UNKNOWN' } })
})
