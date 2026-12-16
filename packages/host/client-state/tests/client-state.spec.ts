/** Save-body validation and the boot snapshot of the Host-kept client state. */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CLIENT_STATE_GLOBAL, CLIENT_STATE_PATH } from '@deepseek-ai/dsh-client-store'
import { CLIENT_STATE_DOC_PATH, CLIENT_STATE_ERRORS, parseClientStateChange } from '../src/change.ts'
import { apply } from '../src/index.ts'

describe('parseClientStateChange', () => {
  it('accepts written entries and removed keys', () => {
    expect(parseClientStateChange('{"set":{"theme":"dark"},"remove":["old"]}'))
      .toEqual({ ok: true, change: { set: { theme: 'dark' }, remove: ['old'] } })
  })

  it('names the entry whose value is not a string', () => {
    expect(parseClientStateChange('{"set":{"theme":"dark","width":640},"remove":[]}')).toEqual({ ok: false, refusal: {
      code: 'client-state/invalid-body', message: 'entry "width" must be a string', location: ['body', 'set', 'width'],
    } })
  })

  it('refuses an unknown field instead of ignoring it', () => {
    expect(parseClientStateChange('{"set":{},"remove":[],"replace":{}}')).toMatchObject({ ok: false, refusal: {
      code: 'client-state/invalid-body', location: ['body', 'replace'],
    } })
  })

  it('names the removed key that is not a string by its index', () => {
    expect(parseClientStateChange('{"set":{},"remove":["a",2]}')).toMatchObject({ ok: false, refusal: {
      location: ['body', 'remove', 1],
    } })
  })

  it('refuses a body that is not a JSON object or misses a field', () => {
    for (const text of ['not json', '[]', 'null', '"x"']) {
      expect(parseClientStateChange(text)).toMatchObject({ ok: false, refusal: { code: 'client-state/invalid-body', location: ['body'] } })
    }
    expect(parseClientStateChange('{"remove":[]}')).toMatchObject({ ok: false, refusal: { location: ['body', 'set'] } })
    expect(parseClientStateChange('{"set":{}}')).toMatchObject({ ok: false, refusal: { location: ['body', 'remove'] } })
  })
})

describe('client-state plugin', () => {
  const dirs: string[] = []
  afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

  /**
   * Run the plugin against a recorded context.
   * @param file - state file.
   * @returns the injection listener, the save route and the documentation route.
   */
  async function start(file: string) {
    let inject: ((table: unknown[], peer: { principal: unknown }) => void) | undefined
    type Route = { path: string; methods: string[]; fetch: (request: Request) => Promise<Response> }
    const routes = new Map<string, Route>()
    const ctx = {
      on: (_event: string, listener: typeof inject) => { inject = listener },
      effect: (setup: () => unknown) => setup(),
      connection: { fetch: { register: (r: Route) => { routes.set(r.path, r); return async () => undefined } } },
      // A prefix-stripping proxy root: the documentation link must keep its path.
      webApp: { getAdvertisedUrl: () => ADVERTISED_URL },
      logger: { error: () => undefined },
    }
    await apply(ctx as never, { file })
    return { inject: inject!, route: routes.get(CLIENT_STATE_PATH)!, docs: routes.get(CLIENT_STATE_DOC_PATH)! }
  }

  const ADVERTISED_URL = 'https://example.test/code/'

  /**
   * Post one save body.
   * @param route - the registered route.
   * @param body - request body.
   * @returns the route's answer.
   */
  const post = (route: { fetch: (request: Request) => Promise<Response> }, body: string): Promise<Response> =>
    route.fetch(new Request('http://host/api/client-state', { method: 'POST', body }))

  it('injects the saved entries for the owner only and merges each save into them', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'client-state-'))
    dirs.push(dir)
    const file = join(dir, 'state', 'client-state.json')
    const { inject, route } = await start(file)
    expect(route.path).toBe(CLIENT_STATE_PATH)

    expect((await post(route, '{"set":{"theme":"dark","old":"x"},"remove":[]}')).status).toBe(204)
    // A second page's save keeps the first page's keys.
    expect((await post(route, '{"set":{"width":"640"},"remove":["old"]}')).status).toBe(204)
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ theme: 'dark', width: '640' })

    const owner: unknown[] = []
    inject(owner, { principal: { kind: 'owner' } })
    expect(owner).toEqual([{ kind: 'global', name: CLIENT_STATE_GLOBAL, value: { theme: 'dark', width: '640' } }])
    const guest: unknown[] = []
    inject(guest, { principal: { kind: 'remote-access' } })
    expect(guest).toEqual([])

    const refused = await post(route, '{"set":{"theme":1},"remove":[]}')
    expect(refused.status).toBe(422)
    expect(await refused.json()).toEqual({ error: {
      code: 'client-state/invalid-body', message: 'entry "theme" must be a string', location: ['body', 'set', 'theme'],
      doc: 'https://example.test/code/api/client-state/docs#client-state/invalid-body',
    } })
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ theme: 'dark', width: '640' })
  })

  it('serves a save from memory whether or not its file write lands, and answers a failed write as such', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'client-state-'))
    dirs.push(dir)
    const { inject, route } = await start(join(dir, 'state', 'client-state.json'))
    // A regular file where the state directory belongs makes every write fail.
    writeFileSync(join(dir, 'state'), '')
    const failed = await post(route, '{"set":{"theme":"dark"},"remove":[]}')
    expect(failed.status).toBe(500)
    expect(await failed.json()).toMatchObject({ error: {
      code: 'client-state/write-failed', doc: 'https://example.test/code/api/client-state/docs#client-state/write-failed',
    } })
    const table: unknown[] = []
    inject(table, { principal: { kind: 'owner' } })
    expect(table).toEqual([{ kind: 'global', name: CLIENT_STATE_GLOBAL, value: { theme: 'dark' } }])
  })

  it('reloads the saved entries at start', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'client-state-'))
    dirs.push(dir)
    const file = join(dir, 'client-state.json')
    const first = await start(file)
    await post(first.route, '{"set":{"a":"1"},"remove":[]}')
    const table: unknown[] = []
    ;(await start(file)).inject(table, { principal: { kind: 'owner' } })
    expect(table).toEqual([{ kind: 'global', name: CLIENT_STATE_GLOBAL, value: { a: '1' } }])
  })

  it('serves the documentation every refusal links to, one anchor per code', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'client-state-'))
    dirs.push(dir)
    const { docs } = await start(join(dir, 'client-state.json'))
    expect(docs.methods).toEqual(['GET'])
    const page = await docs.fetch(new Request(`http://host${CLIENT_STATE_DOC_PATH}`))
    expect(page.headers.get('content-type')).toMatch(/^text\/html/)
    const html = await page.text()
    for (const code of Object.keys(CLIENT_STATE_ERRORS)) expect(html).toContain(`id="${code}"`)
    expect(html).toContain('"remove"')
  })
})
