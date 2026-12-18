import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { ProvidersEditor } from '../src/providers-editor.ts'

const dirs: string[] = []
const editors: ProvidersEditor[] = []
afterEach(() => {
  for (const editor of editors.splice(0)) editor.close()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/**
 * A stand-in for `yumi-code providers --no-open --addr 127.0.0.1:0`: it prints the editor's three lines the way
 * yumi-cli internal/providerui/server.go does, counts its launches, and stays up until killed.
 * @param page - the address it says it serves.
 * @param fails - when set, it says this on stderr and exits 1 instead.
 * @returns the executable, the file it names, and its launch count.
 */
function fakeEditor(page = 'http://127.0.0.1:61234/?t=token', fails?: string) {
  const dir = mkdtempSync(join(tmpdir(), 'providers-editor-'))
  dirs.push(dir)
  const file = join(dir, 'config.env')
  const launches = join(dir, 'launches')
  writeFileSync(launches, '')
  const path = join(dir, 'yumi-code')
  writeFileSync(path, `#!${process.execPath}
require('node:fs').appendFileSync(${JSON.stringify(launches)}, 'x')
${fails === undefined
  ? `process.stdout.write(${JSON.stringify(`Providers editor: ${page}\nFile: ${file}\nCtrl+C to stop.\n`)})
setInterval(() => {}, 1000)`
  : `process.stderr.write(${JSON.stringify(`${fails}\n`)}); process.exit(1)`}
`)
  chmodSync(path, 0o755)
  return { path, file, launched: () => readFileSync(launches, 'utf8').length }
}

function editorOf(path: string, changed: () => void = () => {}): ProvidersEditor {
  const editor = new ProvidersEditor(() => Promise.resolve(path), changed)
  editors.push(editor)
  return editor
}

it('starts the editor once, joins it, and starts a new one after it stopped', async () => {
  const fake = fakeEditor()
  const editor = editorOf(fake.path)
  const open = { state: 'open', url: 'http://127.0.0.1:61234/?t=token' }
  await expect(editor.open()).resolves.toEqual(open)
  await expect(editor.open()).resolves.toEqual(open)
  expect(fake.launched()).toBe(1)
  editor.close()
  await expect(editor.open()).resolves.toEqual(open)
  expect(fake.launched()).toBe(2)
})

it('gives the harness words when the editor exits before serving, then tries again on the next ask', async () => {
  const fake = fakeEditor(undefined, 'config.env: line 3: unknown key')
  const editor = editorOf(fake.path)
  await expect(editor.open()).resolves.toEqual({
    state: 'unavailable', message: `${fake.path} providers --no-open --addr 127.0.0.1:0: config.env: line 3: unknown key`,
  })
  await editor.open()
  expect(fake.launched()).toBe(2)
})

it('hands the page no address off loopback', async () => {
  const editor = editorOf(fakeEditor('http://example.com/?t=token').path)
  await expect(editor.open()).resolves.toMatchObject({ state: 'unavailable', message: expect.stringContaining('off loopback') })
})

it('tells the model picker when the editor writes its file', async () => {
  const fake = fakeEditor()
  const changed = vi.fn()
  await editorOf(fake.path, changed).open()
  // The file line follows the address line; give the watch its turn before writing.
  await vi.waitFor(() => {
    writeFileSync(fake.file, 'YUMI_PROVIDER_LOCAL_BASE_URL=http://127.0.0.1:9/v1\n')
    expect(changed).toHaveBeenCalled()
  })
})
