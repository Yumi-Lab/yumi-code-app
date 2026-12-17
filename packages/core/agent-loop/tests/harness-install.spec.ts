/** Harness install from a release: digest check, offline reuse and refusal, against a local release server. */
import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HARNESS_RELEASE, installHarness } from '../src/harness-install.ts'

const ASSET = 'yumi-code-linux-amd64'
const digest = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex')

/** A release server shaped like GitHub's: `latest/download/<asset>` redirects to the stored file. */
async function releaseServer(files: Map<string, string>): Promise<{ baseUrl: string; requests: string[]; server: Server }> {
  const requests: string[] = []
  const server = createServer((request, response) => {
    const url = request.url ?? ''
    requests.push(url)
    const latest = /^\/latest\/download\/(.+)$/u.exec(url)
    if (latest !== null) {
      response.writeHead(302, { location: `/files/${latest[1]}` }).end()
      return
    }
    const name = /^\/files\/(.+)$/u.exec(url)?.[1]
    const body = name === undefined ? undefined : files.get(name)
    if (body === undefined) { response.writeHead(404).end(); return }
    response.writeHead(200).end(body)
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('release server: no port')
  return { baseUrl: `http://127.0.0.1:${address.port}/latest/download/`, requests, server }
}

describe('installHarness', () => {
  let directory: string
  let server: Server | undefined
  beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'harness-install-')) })
  afterEach(async () => {
    if (server !== undefined) await new Promise<void>((resolve) => { server!.close(() => { resolve() }) })
    server = undefined
    rmSync(directory, { recursive: true, force: true })
  })
  const options = (baseUrl: string) => ({ directory, baseUrl, platform: 'linux', arch: 'x64' })

  it('names the release asset per platform in one place', () => {
    expect(HARNESS_RELEASE.baseUrl).toBe('https://github.com/Yumi-Lab/Yumi-code-cli/releases/latest/download/')
    expect(HARNESS_RELEASE.asset('darwin', 'arm64')).toBe('yumi-code-darwin-arm64')
    expect(HARNESS_RELEASE.asset('darwin', 'x64')).toBe('yumi-code-darwin-amd64')
    expect(HARNESS_RELEASE.asset('linux', 'x64')).toBe('yumi-code-linux-amd64')
    expect(HARNESS_RELEASE.asset('linux', 'arm64')).toBe('yumi-code-linux-arm64')
    expect(HARNESS_RELEASE.asset('linux', 'arm')).toBe('yumi-code-linux-armhf')
    expect(HARNESS_RELEASE.asset('win32', 'x64')).toBe('yumi-code-windows-amd64.exe')
    // Only the pairs the release publishes: anything else is refused up front, not answered by a 404.
    expect(HARNESS_RELEASE.asset('win32', 'arm64')).toBeUndefined()
    expect(HARNESS_RELEASE.asset('darwin', 'arm')).toBeUndefined()
    expect(HARNESS_RELEASE.asset('freebsd', 'x64')).toBeUndefined()
  })

  it('downloads, verifies and installs an executable, then reuses it while the digest matches', async () => {
    const files = new Map([[ASSET, 'binary-v1'], [`${ASSET}.sha256`, `${digest('binary-v1')}\n`]])
    const release = await releaseServer(files)
    server = release.server
    const path = await installHarness(options(release.baseUrl))
    expect(path).toBe(join(directory, ASSET))
    expect(readFileSync(path, 'utf8')).toBe('binary-v1')
    expect(statSync(path).mode & 0o111).not.toBe(0)
    release.requests.length = 0
    await installHarness(options(release.baseUrl))
    expect(release.requests).toEqual([`/latest/download/${ASSET}.sha256`, `/files/${ASSET}.sha256`])
  })

  it('replaces the installed copy when the release publishes a new digest', async () => {
    writeFileSync(join(directory, ASSET), 'binary-v1')
    const release = await releaseServer(new Map([[ASSET, 'binary-v2'], [`${ASSET}.sha256`, digest('binary-v2')]]))
    server = release.server
    expect(readFileSync(await installHarness(options(release.baseUrl)), 'utf8')).toBe('binary-v2')
  })

  it('refuses a download whose digest does not match and keeps the previous copy', async () => {
    writeFileSync(join(directory, ASSET), 'binary-v1')
    const release = await releaseServer(new Map([[ASSET, 'tampered'], [`${ASSET}.sha256`, digest('binary-v2')]]))
    server = release.server
    const refusal = installHarness(options(release.baseUrl))
    await expect(refusal).rejects.toMatchObject({ code: 'HARNESS_CHECKSUM_MISMATCH' })
    await expect(refusal).rejects.toThrow('the download was refused')
    expect(readFileSync(join(directory, ASSET), 'utf8')).toBe('binary-v1')
    expect(existsSync(join(directory, `${ASSET}.download`))).toBe(false)
  })

  it('refuses a release without a digest file instead of installing an unchecked binary', async () => {
    const release = await releaseServer(new Map([[ASSET, 'binary-v1']]))
    server = release.server
    await expect(installHarness(options(release.baseUrl))).rejects.toMatchObject({ code: 'HARNESS_DOWNLOAD_FAILED' })
    expect(existsSync(join(directory, ASSET))).toBe(false)
  })

  it('refuses a digest file that holds no SHA-256', async () => {
    const release = await releaseServer(new Map([[ASSET, 'binary-v1'], [`${ASSET}.sha256`, 'not a digest']]))
    server = release.server
    await expect(installHarness(options(release.baseUrl))).rejects.toMatchObject({ code: 'HARNESS_CHECKSUM_MISMATCH' })
  })

  it('keeps the installed copy when the release cannot be reached, and says what to do without one', async () => {
    const offline = 'http://127.0.0.1:9/latest/download/'
    const refusal = installHarness(options(offline))
    await expect(refusal).rejects.toMatchObject({ code: 'HARNESS_DOWNLOAD_FAILED' })
    await expect(refusal).rejects.toThrow('harnessCommand')
    writeFileSync(join(directory, ASSET), 'binary-v1')
    expect(await installHarness(options(offline))).toBe(join(directory, ASSET))
  })

  it('keeps the installed copy when the new binary cannot be downloaded', async () => {
    writeFileSync(join(directory, ASSET), 'binary-v1')
    const release = await releaseServer(new Map([[`${ASSET}.sha256`, digest('binary-v2')]]))
    server = release.server
    expect(readFileSync(await installHarness(options(release.baseUrl)), 'utf8')).toBe('binary-v1')
  })

  it('refuses a platform the release does not ship', async () => {
    await expect(installHarness({ directory, platform: 'freebsd', arch: 'x64', baseUrl: 'http://127.0.0.1:9/' }))
      .rejects.toMatchObject({ code: 'HARNESS_UNSUPPORTED_PLATFORM' })
  })
})
