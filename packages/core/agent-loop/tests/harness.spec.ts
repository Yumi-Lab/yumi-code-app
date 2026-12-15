import { expect, it } from 'vitest'
import { harnessArgs } from '../src/harness.ts'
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
