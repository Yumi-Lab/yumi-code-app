/**
 * The Yumi Code harness's providers editor, which Settings > Models links to when turns run on the harness. The Host
 * runs `yumi-code providers --no-open --addr 127.0.0.1:0`: a page on loopback, behind the editor's own token, that
 * writes the harness's `~/.yumi/config.env`, the one source of providers. The app keeps no provider of its own; while
 * the editor runs, a write to that file tells the model picker to read the harness's models again.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { watch, type FSWatcher } from 'node:fs'
import { basename, dirname } from 'node:path'
import { createInterface } from 'node:readline'
import type { YumiProvidersEditor } from '@deepseek-ai/dsh-client-store'

/** The editor without a browser of its own, on a free loopback port. */
export const PROVIDERS_EDITOR_ARGS = ['providers', '--no-open', '--addr', '127.0.0.1:0'] as const

/** The line the editor prints its address on (yumi-cli internal/providerui/server.go:156, at 5e310f230). */
export const PROVIDERS_EDITOR_PREFIX = 'Providers editor: '

/** The line after it, naming the file the editor writes (same `Fprintf`). */
export const PROVIDERS_FILE_PREFIX = 'File: '

/** The only address the page is handed: the editor's own loopback page. */
const LOOPBACK_PAGE = /^http:\/\/127\.0\.0\.1:\d+\//u

/** One editor per Host, started on the first ask and joined by the next ones until it exits. */
export class ProvidersEditor {
  private running: Promise<YumiProvidersEditor> | undefined
  private child: ChildProcess | undefined
  private watcher: FSWatcher | undefined

  /**
   * @param command - resolves the harness executable (agent-loop's `harnessCommand()`).
   * @param changed - told each time the editor's file changes, so the model picker reads the harness's models again.
   */
  constructor(private readonly command: () => Promise<string>, private readonly changed: () => void) {}

  /**
   * Start the editor, or join the one running.
   * @returns its address, or why it did not start.
   */
  open(): Promise<YumiProvidersEditor> {
    this.running ??= this.start()
    return this.running
  }

  /** Stop the editor and its file watch; the next ask starts a new one. */
  close(): void {
    this.watcher?.close()
    this.watcher = undefined
    this.child?.kill()
    this.child = undefined
    this.running = undefined
  }

  private async start(): Promise<YumiProvidersEditor> {
    const command = await this.command()
    const child = spawn(command, PROVIDERS_EDITOR_ARGS, { stdio: ['ignore', 'pipe', 'pipe'] })
    this.child = child
    const said: string[] = []
    const { promise, resolve } = Promise.withResolvers<YumiProvidersEditor>()
    createInterface({ input: child.stderr }).on('line', (line) => { said.push(line) })
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (line.startsWith(PROVIDERS_EDITOR_PREFIX)) {
        const url = line.slice(PROVIDERS_EDITOR_PREFIX.length).trim()
        resolve(LOOPBACK_PAGE.test(url)
          ? { state: 'open', url }
          : { state: 'unavailable', message: `${command} ${PROVIDERS_EDITOR_ARGS.join(' ')} served its page off loopback` })
      } else if (line.startsWith(PROVIDERS_FILE_PREFIX)) {
        this.watchFile(line.slice(PROVIDERS_FILE_PREFIX.length).trim())
      } else {
        said.push(line)
      }
    })
    const ended = (why: string) => {
      if (this.child === child) this.close()
      resolve({ state: 'unavailable', message: `${command} ${PROVIDERS_EDITOR_ARGS.join(' ')}: ${said.at(-1) ?? why}` })
    }
    child.once('error', (error) => { ended(error.message) })
    child.once('close', (code) => { ended(`exit ${String(code)} before serving its page`) })
    return await promise
  }

  /**
   * Watch the editor's file through its folder: a save may replace the file, which a watch on the file itself loses.
   * @param path - the file the editor named.
   */
  private watchFile(path: string): void {
    const name = basename(path)
    try {
      this.watcher = watch(dirname(path), (_event, file) => { if (file === name) this.changed() })
    } catch (error) {
      // ponytail: without the folder there is nothing to watch yet; the picker then reads the new providers at its
      // next load (app reload). Upgrade path: watch the nearest existing parent.
      console.warn(`providers editor: cannot watch ${dirname(path)} (${String(error)}); the model picker refreshes at the next load`)
    }
  }
}
