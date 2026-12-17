// @vitest-environment jsdom
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { apply, inject } from '../src/client/index.ts'
import { OfficialBrandMark } from '../src/client/Brand.tsx'
import { apply as hostApply } from '../src/index.ts'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

const MARK = 'sidebar.brand.mark'

/** The slots this package must leave on their fallbacks: the sidebar name, the hero mark and the hero frame. */
const UNTOUCHED = ['sidebar.brand.name', 'conversation.hero.brand.mark', 'conversation.hero.frame'] as const

async function bench(declare = true) {
  const ctx = new Context()
  await ctx.plugin(SlotRegistry).await()
  const slots = ctx.get('slots') as SlotRegistry
  const declareHoles = () => slots.register({
    name: 'root',
    children: Object.fromEntries([MARK, ...UNTOUCHED].map(name => [name, {
      kind: name === 'conversation.hero.frame' ? 'hoc' : 'single',
      scope: 'root',
    }])),
  } as never, () => null)
  const disposeHoles = declare ? declareHoles() : undefined
  return { ctx, slots, declareHoles, disposeHoles }
}

describe('official browser-brand plugin', () => {
  it('keeps the host Loader entry inert', () => {
    expect(hostApply).not.toThrow()
  })

  it('declares the slot registry only', () => {
    expect(inject).toEqual(['slots'])
  })

  it('registers nothing outside the official profile', async () => {
    vi.stubEnv('DSH_CLIENT_BUILD_PROFILE', 'local')
    const subject = await bench()
    await subject.ctx.plugin({ inject: [...inject], apply }).await()
    for (const hole of [MARK, ...UNTOUCHED] as const) expect(subject.slots.entries(hole)).toHaveLength(0)
  })

  it('fills the official mark before or after its declaration and removes it on teardown', async () => {
    vi.stubEnv('DSH_CLIENT_BUILD_PROFILE', 'official')
    const before = await bench()
    const fiber = before.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    expect(before.slots.entries(MARK)).toHaveLength(1)
    for (const hole of UNTOUCHED) expect(before.slots.entries(hole)).toHaveLength(0)

    before.disposeHoles?.()
    expect(before.slots.entries(MARK)).toHaveLength(0)
    before.declareHoles()
    await Promise.resolve()
    expect(before.slots.entries(MARK)).toHaveLength(1)

    await fiber.dispose()
    expect(before.slots.entries(MARK)).toHaveLength(0)

    const after = await bench(false)
    await after.ctx.plugin({ inject: [...inject], apply }).await()
    expect(after.slots.entries(MARK)).toHaveLength(0)
    after.declareHoles()
    await Promise.resolve()
    expect(after.slots.entries(MARK)).toHaveLength(1)
  })

  it('renders the mascot mark at both requested sizes', () => {
    const mark = render(<OfficialBrandMark size={34} />)
    expect(mark.container.querySelector('svg')?.getAttribute('width')).toBe('34')
    mark.rerender(<OfficialBrandMark size={24} />)
    expect(mark.container.querySelector('svg')?.getAttribute('width')).toBe('24')
  })
})
