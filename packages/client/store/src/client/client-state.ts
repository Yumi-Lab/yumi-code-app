/**
 * Browser preferences kept by the Host, never by the browser. Yumi Code does
 * not use the browser's Web Storage: the Host writes the owner's saved
 * entries into the page as {@link CLIENT_STATE_GLOBAL} before any module runs,
 * reads stay synchronous against that snapshot, and each change goes back to
 * the Host route {@link CLIENT_STATE_PATH} as the keys it set or removed, which
 * the Host merges into the entries it keeps under the DSH home
 * (`@deepseek-ai/dsh-host-client-state`). Two pages open on the same Host
 * therefore never overwrite each other's keys; each sees the other's writes
 * at its next load.
 *
 * A page the Host gave no snapshot (a non-owner Peer, a Node run of the client
 * tree, a unit test) keeps its entries in memory for the page's lifetime and
 * sends nothing.
 */

/** Page global the Host fills with the owner's saved entries. */
export const CLIENT_STATE_GLOBAL = '__DSH_CLIENT_STATE__'

/** Owner-only Host route that merges one {@link ClientStateChange} into the saved entries. */
export const CLIENT_STATE_PATH = '/api/client-state'

/** Largest save body, in UTF-16 code units of its JSON form; the Host refuses a larger body. */
export const CLIENT_STATE_MAX_CHARS = 4 * 1024 * 1024

/** Body of one save: the entries written and the keys removed since the previous save. */
export interface ClientStateChange {
  /** Entries written, by key. */
  set: Record<string, string>
  /** Keys removed. */
  remove: string[]
}

/** Delay that coalesces a burst of writes into one request. */
const FLUSH_DELAY_MS = 250

/** The Web Storage subset the client packages use, served from Host-kept entries. */
export interface ClientState {
  /** Number of entries. */
  readonly length: number
  /**
   * Name of the entry at one position.
   * @param index - position in insertion order.
   * @returns the key, or null past the end.
   */
  key(index: number): string | null
  /**
   * Read one entry.
   * @param key - entry key.
   * @returns the value, or null when absent.
   */
  getItem(key: string): string | null
  /**
   * Write one entry and schedule the save.
   * @param key - entry key.
   * @param value - entry value.
   */
  setItem(key: string, value: string): void
  /**
   * Remove one entry and schedule the save.
   * @param key - entry key.
   */
  removeItem(key: string): void
  /** Remove every entry and schedule the save. */
  clear(): void
}

/** Page transport hooks of a shell whose Host is not reached through the page origin. */
interface PageTransportGlobal {
  __DSH_TRANSPORT__?: { fetch?: (input: URL, init: RequestInit) => Promise<Response> }
}

/**
 * Call an owner-only Host route from the page, through the page's transport when the shell gives one.
 * @param path - the route, from the Host root (`/api/...`); resolved against the page base, so a proxy prefix stays.
 * @param init - request options.
 * @returns the Host's answer.
 */
export function fetchHostRoute(path: string, init: RequestInit = {}): Promise<Response> {
  const send = (globalThis as PageTransportGlobal).__DSH_TRANSPORT__?.fetch ?? ((input, options) => fetch(input, options))
  return send(new URL(path.slice(1), document.baseURI), init)
}

/**
 * Read the Host snapshot from the page.
 * @returns the saved entries, or undefined when the Host injected none.
 * @throws {TypeError} When the injected value is not a string-to-string record.
 */
function injectedEntries(): Map<string, string> | undefined {
  const value: unknown = (globalThis as Record<string, unknown>)[CLIENT_STATE_GLOBAL]
  if (value === undefined) return undefined
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw /* plain-error: the Host injects this global; a wrong shape is a boot defect. */ new TypeError(`${CLIENT_STATE_GLOBAL} must be an object of string values`)
  }
  const entries = new Map<string, string>()
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== 'string') throw /* plain-error: the Host injects this global; a wrong shape is a boot defect. */ new TypeError(`${CLIENT_STATE_GLOBAL}.${key} must be a string`)
    entries.set(key, entry)
  }
  return entries
}

/**
 * Build the page's entry set over the Host snapshot.
 * @returns the storage the client packages share.
 */
function createClientState(): ClientState {
  const saved = injectedEntries()
  const entries = saved ?? new Map<string, string>()
  const persisted = saved !== undefined
  // Keys changed since the last save; the save carries only these.
  const dirty = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | undefined

  const flush = (keepalive: boolean): void => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    const change: ClientStateChange = { set: {}, remove: [] }
    const keys = [...dirty]
    for (const key of keys) {
      const value = entries.get(key)
      if (value === undefined) change.remove.push(key)
      else change.set[key] = value
    }
    dirty.clear()
    fetchHostRoute(CLIENT_STATE_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(change),
      keepalive,
    }).then(async (response) => {
      if (!response.ok) console.error(`client state: the Host refused the save (${response.status}): ${await response.text()}`)
    }, (error: unknown) => {
      // Keep the unsent keys for the next save instead of dropping them.
      for (const key of keys) dirty.add(key)
      console.error('client state: the save did not reach the Host; it is retried with the next change', error)
    })
  }
  const changed = (key: string): void => {
    if (!persisted) return
    dirty.add(key)
    if (timer !== undefined) return
    timer = setTimeout(() => { flush(false) }, FLUSH_DELAY_MS)
  }
  // A page that reloads, navigates or closes inside the delay still saves its last change. `beforeunload` runs
  // before the next document is requested, so a reload loads the change; `pagehide` covers a close that skips it.
  if (persisted) {
    for (const event of ['beforeunload', 'pagehide']) globalThis.addEventListener(event, () => { if (timer !== undefined) flush(true) })
  }

  return {
    get length() { return entries.size },
    key: index => [...entries.keys()][index] ?? null,
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => {
      if (entries.get(key) === value) return
      entries.set(key, value)
      changed(key)
    },
    removeItem: (key) => {
      if (entries.delete(key)) changed(key)
    },
    clear: () => {
      const keys = [...entries.keys()]
      entries.clear()
      for (const key of keys) changed(key)
    },
  }
}

/** The page's Host-kept browser preferences; see the module comment. */
export const clientState: ClientState = createClientState()
