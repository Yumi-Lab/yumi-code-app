/** Explicit browser and Desktop preference adapters; Desktop never falls back to the Host-kept client state. */
import { clientState } from '@deepseek-ai/dsh-client-store'
import { ShortcutPersistence } from '../protocol.ts'
import type { DesktopShortcutsApi, ShortcutConfigSnapshot, ShortcutDefinition, ShortcutPlatform } from '../protocol.ts'

/** Client-state key of the Web shortcut preferences. */
export const SHORTCUT_STORAGE_KEY = 'dsh.keybindings.v1'

/**
 * Connect the Host-kept client state to the shared transaction coordinator.
 * @param _window - owning browser window; the client state raises no cross-page events.
 * @param platform - visiting device platform.
 * @param publish - accepts complete configuration snapshots.
 * @returns adapter and lifecycle disposal.
 */
export function webShortcutStorage(_window: Window, platform: ShortcutPlatform,
  publish: (snapshot: ShortcutConfigSnapshot) => void): DesktopShortcutsApi & { dispose(): void } {
  const persistence = new ShortcutPersistence({
    read: () => clientState.getItem(SHORTCUT_STORAGE_KEY),
    write: (raw) => { clientState.setItem(SHORTCUT_STORAGE_KEY, raw) },
  }, 'web', platform, true, publish)
  return {
    get: (definitions: readonly ShortcutDefinition[]) => { persistence.setDefinitions(definitions); return persistence.readCurrent() },
    edit: (edit, revision) => persistence.edit(edit, revision),
    subscribe: () => () => {}, recording: async () => {},
    dispose: () => { persistence.dispose() },
  }
}

/**
 * Read the origin-scoped preload capability; a missing bridge is an explicit configuration failure.
 * @param window - product window.
 * @returns the restricted Desktop API, or undefined while the preload is unavailable.
 */
export function desktopShortcutStorage(window: Window): DesktopShortcutsApi | undefined {
  return (window as Window & { dshDesktop?: { shortcuts?: DesktopShortcutsApi } }).dshDesktop?.shortcuts
}
