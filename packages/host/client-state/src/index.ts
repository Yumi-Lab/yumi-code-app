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
import { entriesRefusal, parseClientStateChange, type Refusal } from './change.ts'

/** Stable plugin name. */
export const name = 'host-client-state'
/** The shared API channel owns the save route; the web server renders the snapshot into each page. */
export const inject = ['connection', 'webServer']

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
 * Answer a refused save with the shared error shape.
 * @param refusal - what was wrong and where.
 * @returns a 422 JSON response.
 */
function refuse(refusal: Refusal): Response {
  return Response.json({ error: refusal }, { status: 422 })
}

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
      if (!parsed.ok) return refuse(parsed.refusal)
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
        return Response.json({ error: { code: 'client-state/write-failed', message: String(error), location: [] } }, { status: 500 })
      }
      return new Response(null, { status: 204 })
    },
  }), 'client-state: save route')
}
