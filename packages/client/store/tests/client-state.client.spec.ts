// @vitest-environment jsdom
/** The browser half of the Host-kept client state: what a page sends back to the Host. */
import { afterEach, expect, it, vi } from 'vitest'
import type { ClientStateChange } from '../src/client/client-state.ts'

const pageGlobals = globalThis as Record<string, unknown>

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(pageGlobals, '__DSH_CLIENT_STATE__')
})

/**
 * Load a fresh module instance, as a page load does.
 * @returns the page's client state.
 */
async function load() {
  vi.resetModules()
  return (await import('../src/client/client-state.ts')).clientState
}

it('sends only the keys changed since the last save, coalesced into one request', async () => {
  vi.useFakeTimers()
  pageGlobals.__DSH_CLIENT_STATE__ = { keep: '1', gone: '2' }
  const fetch = vi.fn(async (_input: URL, _init: RequestInit) => new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetch)
  const clientState = await load()
  expect(clientState.getItem('keep')).toBe('1')
  clientState.setItem('theme', 'light')
  clientState.setItem('theme', 'dark')
  clientState.removeItem('gone')
  expect(fetch).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(250)
  expect(fetch).toHaveBeenCalledOnce()
  const [url, init] = fetch.mock.calls[0]!
  expect(url.pathname).toBe('/api/client-state')
  expect(JSON.parse(init.body as string) as ClientStateChange).toEqual({ set: { theme: 'dark' }, remove: ['gone'] })
})

it('sends a pending change as the page is about to unload, before the next document is requested', async () => {
  vi.useFakeTimers()
  pageGlobals.__DSH_CLIENT_STATE__ = {}
  const fetch = vi.fn(async (_input: URL, _init: RequestInit) => new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetch)
  const clientState = await load()
  globalThis.dispatchEvent(new Event('beforeunload'))
  expect(fetch).not.toHaveBeenCalled()
  clientState.setItem('theme', 'dark')
  globalThis.dispatchEvent(new Event('beforeunload'))
  expect(fetch).toHaveBeenCalledOnce()
  expect(fetch.mock.calls[0]![1]).toMatchObject({ keepalive: true, body: JSON.stringify({ set: { theme: 'dark' }, remove: [] }) })
  await vi.advanceTimersByTimeAsync(250)
  expect(fetch).toHaveBeenCalledOnce()
})

it('sends the keys of a save that did not reach the Host with the next save', async () => {
  vi.useFakeTimers()
  pageGlobals.__DSH_CLIENT_STATE__ = {}
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const fetch = vi.fn(async (_input: URL, _init: RequestInit) => new Response(null, { status: 204 }))
  fetch.mockRejectedValueOnce(new TypeError('offline'))
  vi.stubGlobal('fetch', fetch)
  const clientState = await load()
  clientState.setItem('theme', 'dark')
  await vi.advanceTimersByTimeAsync(250)
  expect(error).toHaveBeenCalledOnce()
  clientState.setItem('width', '640')
  await vi.advanceTimersByTimeAsync(250)
  expect(JSON.parse(fetch.mock.calls[1]![1].body as string) as ClientStateChange)
    .toEqual({ set: { theme: 'dark', width: '640' }, remove: [] })
  error.mockRestore()
})

it('keeps entries in memory and sends nothing when the Host gave no snapshot', async () => {
  vi.useFakeTimers()
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const clientState = await load()
  clientState.setItem('theme', 'dark')
  await vi.advanceTimersByTimeAsync(1000)
  expect(clientState.getItem('theme')).toBe('dark')
  expect(fetch).not.toHaveBeenCalled()
})

it('refuses an injected snapshot that is not an object of strings', async () => {
  pageGlobals.__DSH_CLIENT_STATE__ = { width: 640 }
  await expect(load()).rejects.toThrow('__DSH_CLIENT_STATE__.width must be a string')
})
