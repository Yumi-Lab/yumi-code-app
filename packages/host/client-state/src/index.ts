/**
 * Host half of the client state: the browser preferences Yumi Code keeps on the
 * Host instead of in the browser's Web Storage. Every page rendered for the
 * owner opens with the saved entries as a page global, and the owner-only
 * route merges each page's changed keys into them. The entries live in one
 * JSON file under the DSH home; the browser half is `clientState` in
 * `@deepseek-ai/dsh-client-store`.
 * @module @deepseek-ai/dsh-host-client-state
 */

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-client-connection'
import { CLIENT_STATE_GLOBAL, CLIENT_STATE_PATH } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-web-app'
import {
  CLIENT_STATE_DOC_PATH, CLIENT_STATE_ERRORS, entriesRefusal, parseClientStateChange, type ClientStateErrorCode, type Refusal,
} from './change.ts'

/** Stable plugin name. */
export const name = 'host-client-state'
/** The shared API channel owns the routes; the web server renders the snapshot into each page; the Web app gives the
 * advertised root the documentation links are built on. */
export const inject = ['connection', 'webServer', 'webApp']

/** Where the saved entries live. */
export interface Config {
  /** Absolute path of the JSON file holding the owner's entries. */
  file: string
}

/** Validate the file location. */
export const Config: z<Config> = z.object({
  file: z.string().min(1).required().description('Absolute path of the JSON file holding the owner\'s client state.'),
})

/**
 * Escape text for an HTML page.
 * @param text - raw text.
 * @returns the escaped text.
 */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/gu, char => `&#${char.charCodeAt(0)};`)
}

/** The documentation page, built from the error table so a new code gets its anchor. */
const DOC_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Client state save route</title></head><body>
<h1>POST ${CLIENT_STATE_PATH}</h1>
<p>Saves the keys a page changed: <code>{ "set": { key: value }, "remove": [key] }</code>, string values and keys only, no other field. Success answers 204. An error answers <code>{ "error": { "code", "message", "location", "doc" } }</code>, where <code>location</code> is the path of the faulty field, for example <code>["body", "remove", 2]</code>.</p>
${Object.entries(CLIENT_STATE_ERRORS).map(([code, meaning]) => `<h2 id="${code}">${code}</h2><p>${escapeHtml(meaning)}</p>`).join('\n')}
</body></html>`

/**
 * Read the saved entries; a missing file is an empty set.
 * @param file - JSON file path.
 * @returns the saved entries.
 * @throws {Error} When the file exists but does not hold a valid saved set.
 */
async function load(file: string): Promise<Record<string, string>> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}
    throw error
  }
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    throw /* plain-error: an unreadable local state file stops startup instead of being overwritten. */ new Error(`client state: ${file}: the file is not JSON`, { cause: error })
  }
  const refusal = entriesRefusal(value, [])
  if (refusal !== undefined) throw /* plain-error: an invalid local state file stops startup instead of being overwritten. */ new Error(`client state: ${file}: ${refusal.message} at ${JSON.stringify(refusal.location)}`)
  return value as Record<string, string>
}

/**
 * Serve the saved entries to owner pages and accept the owner's saves.
 * @param ctx - plugin scope owning the route and the injection listener.
 * @param config - file location.
 */
export async function apply(ctx: Context, config: Config): Promise<void> {
  const { file } = Config(config)
  let entries = await load(file)
  // Relative to the advertised root, so a prefix-stripping proxy deployment keeps its prefix.
  const doc = (code: ClientStateErrorCode): string =>
    new URL(`${CLIENT_STATE_DOC_PATH.slice(1)}#${code}`, ctx.webApp.getAdvertisedUrl()).href
  const answer = (refusal: Refusal | { code: 'client-state/write-failed'; message: string; location: [] }, status: number): Response =>
    Response.json({ error: { ...refusal, doc: doc(refusal.code) } }, { status })
  let writing: Promise<void> = Promise.resolve()

  // Only the owner's pages carry the snapshot; a shared page's Peer has another principal kind.
  ctx.on('webserver/index-inject', (table, peer) => {
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- other packages merge non-owner kinds into PrincipalMap.
    if (peer.principal.kind !== 'owner') return
    table.push({ kind: 'global', name: CLIENT_STATE_GLOBAL, value: entries })
  })

  ctx.effect(() => ctx.connection.fetch.register({
    path: CLIENT_STATE_PATH,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const parsed = parseClientStateChange(await request.text())
      if (!parsed.ok) return answer(parsed.refusal, 422)
      const { change } = parsed
      // Saves merge in arrival order and reach pages loaded from now on before the file write lands, so a page
      // reloaded right after a change loads it. The file is replaced whole, never left half-written; a failed
      // write is answered as such and its entries go to disk with the next save.
      const removed = new Set(change.remove)
      const next = Object.fromEntries(Object.entries({ ...entries, ...change.set }).filter(([key]) => !removed.has(key)))
      entries = next
      const job = writing.then(async () => {
        await mkdir(dirname(file), { recursive: true })
        await writeFile(`${file}.tmp`, JSON.stringify(next), 'utf8')
        await rename(`${file}.tmp`, file)
      })
      writing = job.catch(() => undefined)
      try {
        await job
      } catch (error) {
        ctx.logger.error('client state: the save could not be written', error)
        return answer({ code: 'client-state/write-failed', message: String(error), location: [] }, 500)
      }
      return new Response(null, { status: 204 })
    },
  }), 'client-state: save route')

  ctx.effect(() => ctx.connection.fetch.register({
    path: CLIENT_STATE_DOC_PATH,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: () => Promise.resolve(new Response(DOC_PAGE, { headers: { 'content-type': 'text/html; charset=utf-8' } })),
  }), 'client-state: documentation route')
}
