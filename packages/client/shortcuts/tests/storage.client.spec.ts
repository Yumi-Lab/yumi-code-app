// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { webShortcutStorage, SHORTCUT_STORAGE_KEY } from '../src/client/storage.ts'
import type { ShortcutCommandId, ShortcutConfigSnapshot } from '../src/protocol.ts'
import { clientState } from '@deepseek-ai/dsh-client-store'

afterEach(() => { clientState.clear(); vi.restoreAllMocks() })
const id = 'shortcuts.open' as ShortcutCommandId
const definitions = [{ id, defaults: {
  'web:macos': { code: 'Slash', modifiers: ['primary'] as const },
  'web:windows': { code: 'Slash', modifiers: ['primary'] as const },
  'web:linux': { code: 'Slash', modifiers: ['primary'] as const },
} }]

it('rejects stale drafts and saves edits made on the latest revision', async () => {
  let latest!: ShortcutConfigSnapshot
  const adapter = webShortcutStorage(window, 'macos', (value) => { latest = value })
  try {
    const initial = await adapter.get(definitions)
    expect((await adapter.edit({ type: 'set', id, binding: null }, initial.revision)).status).toBe('saved')
    expect(latest.document.profiles['web:macos']?.[id]).toBeNull()
    expect((await adapter.edit({ type: 'reset', id }, initial.revision)).status).toBe('stale')
    expect((await adapter.edit({ type: 'reset', id }, latest.revision)).status).toBe('saved')
    const stored: unknown = JSON.parse(clientState.getItem(SHORTCUT_STORAGE_KEY)!)
    expect(stored).toMatchObject({ profiles: { 'web:macos': {} } })
  } finally { adapter.dispose() }
})

it('retains drafts after quota failure and refuses to replace future data', async () => {
  let latest!: ShortcutConfigSnapshot
  const adapter = webShortcutStorage(window, 'windows', (value) => { latest = value })
  try {
    await adapter.get(definitions)
    const write = vi.spyOn(clientState, 'setItem').mockImplementationOnce(() => { throw new Error('quota') })
    expect((await adapter.edit({ type: 'set', id, binding: null }, latest.revision)).status).toBe('write-failed')
    expect(clientState.getItem(SHORTCUT_STORAGE_KEY)).toBeNull()
    write.mockRestore()
    const raw = '{"schemaVersion":9}'
    clientState.setItem(SHORTCUT_STORAGE_KEY, raw)
    await adapter.get(definitions)
    expect((await adapter.edit({ type: 'reset-all' }, latest.revision)).status).toBe('unreadable')
    expect(clientState.getItem(SHORTCUT_STORAGE_KEY)).toBe(raw)

  } finally { adapter.dispose() }
})
