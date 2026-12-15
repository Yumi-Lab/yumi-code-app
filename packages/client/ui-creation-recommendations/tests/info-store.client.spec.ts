// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { createCreationInfoStore } from '../src/client/info-store.ts'
import { clientState } from '@deepseek-ai/dsh-client-store'

afterEach(() => { clientState.clear() })

it('keeps the first notice visible until acknowledged and remembers that across plugin reloads', () => {
  const first = createCreationInfoStore()
  expect(first.getSnapshot()).toBe(false)
  first.set(true)
  expect(createCreationInfoStore().getSnapshot()).toBe(true)
})
