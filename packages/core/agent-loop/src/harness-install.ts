/**
 * Installs the Yumi Code harness binary from its public release into the app's data folder, checked against the
 * release's published SHA-256. A configured `harnessCommand` bypasses this entirely.
 *
 * Each resolution reads the release's `.sha256` first: an installed copy with that digest is used as is, otherwise the
 * binary is downloaded beside the target, verified, made executable and renamed over it. A digest that does not match
 * refuses the download and keeps nothing of it. When the release or its binary cannot be reached, a copy installed
 * earlier (verified when it was installed) keeps working; with no copy, the error names the setting that points at a
 * local harness.
 */
import { createHash } from 'node:crypto'
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { errorMessage, HarnessError } from '@deepseek-ai/dsh-error'

/** Where the harness is published: the latest-release download prefix and the per-platform asset name. */
export const HARNESS_RELEASE = {
  baseUrl: 'https://github.com/Yumi-Lab/Yumi-code-cli/releases/latest/download/',
  /**
   * The release asset for one platform, as the harness release workflow names it (`yumi-code-<os>-<arch>`).
   * @returns the asset name, or undefined when the release ships no binary for this platform.
   */
  asset(platform: string, arch: string): string | undefined {
    // The build matrix of the harness release workflow, keyed by Node's platform and arch.
    const published: Record<string, string | undefined> = {
      'linux-arm': 'linux-armhf',
      'linux-arm64': 'linux-arm64',
      'linux-x64': 'linux-amd64',
      'darwin-arm64': 'darwin-arm64',
      'darwin-x64': 'darwin-amd64',
      'win32-x64': 'windows-amd64.exe',
    }
    const name = published[`${platform}-${arch}`]
    return name === undefined ? undefined : `yumi-code-${name}`
  },
} as const

/** What one resolution needs; the defaults are the running process and the public release. */
export interface HarnessInstallOptions {
  /** Folder the binary is installed in. */
  readonly directory: string
  readonly baseUrl?: string
  readonly platform?: string
  readonly arch?: string
  readonly fetch?: typeof fetch
}

const DIGEST = /^[0-9a-f]{64}$/u

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

async function readInstalled(path: string): Promise<Uint8Array | undefined> {
  try {
    return await readFile(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

async function download(send: typeof fetch, url: string): Promise<Uint8Array> {
  const response = await send(url, { redirect: 'follow' })
  if (!response.ok) throw new HarnessError(`harness download: ${url} answered HTTP ${response.status}`, 'HARNESS_DOWNLOAD_FAILED')
  return new Uint8Array(await response.arrayBuffer())
}

/**
 * Make sure the release's harness binary is installed and current.
 * @returns the absolute path of the verified binary.
 * @throws HarnessError `HARNESS_UNSUPPORTED_PLATFORM`, `HARNESS_DOWNLOAD_FAILED`, or `HARNESS_CHECKSUM_MISMATCH`.
 */
export async function installHarness(options: HarnessInstallOptions): Promise<string> {
  const platform = options.platform ?? process.platform
  const arch = options.arch ?? process.arch
  const baseUrl = options.baseUrl ?? HARNESS_RELEASE.baseUrl
  const send = options.fetch ?? fetch
  const asset = HARNESS_RELEASE.asset(platform, arch)
  if (asset === undefined) {
    throw new HarnessError(
      `harness: no Yumi Code binary is published for ${platform}-${arch}; set agent-loop harnessCommand to a local harness`,
      'HARNESS_UNSUPPORTED_PLATFORM',
    )
  }
  const target = join(options.directory, asset)
  const installed = await readInstalled(target)
  let expected: string
  try {
    expected = new TextDecoder().decode(await download(send, `${baseUrl}${asset}.sha256`)).trim().split(/\s+/u)[0] ?? ''
  } catch (error) {
    // The copy on disk was verified when it was installed; an unreachable release must not stop the app.
    if (installed !== undefined) return target
    throw new HarnessError(
      `harness: cannot read ${baseUrl}${asset}.sha256 (${errorMessage(error)}) and no harness is installed in ${options.directory}; `
      + 'connect to the network once, or set agent-loop harnessCommand to a local harness',
      'HARNESS_DOWNLOAD_FAILED', { cause: error },
    )
  }
  if (!DIGEST.test(expected)) {
    throw new HarnessError(`harness: ${baseUrl}${asset}.sha256 does not hold a SHA-256 digest`, 'HARNESS_CHECKSUM_MISMATCH')
  }
  if (installed !== undefined && sha256(installed) === expected) return target
  let bytes: Uint8Array
  try {
    bytes = await download(send, `${baseUrl}${asset}`)
  } catch (error) {
    if (installed !== undefined) return target
    throw new HarnessError(
      `harness: cannot download ${baseUrl}${asset} (${errorMessage(error)}); `
      + 'try again once the network is back, or set agent-loop harnessCommand to a local harness',
      'HARNESS_DOWNLOAD_FAILED', { cause: error },
    )
  }
  const actual = sha256(bytes)
  if (actual !== expected) {
    throw new HarnessError(
      `harness: ${baseUrl}${asset} has SHA-256 ${actual}, but the release publishes ${expected}; the download was refused`,
      'HARNESS_CHECKSUM_MISMATCH',
    )
  }
  await mkdir(dirname(target), { recursive: true })
  const partial = `${target}.download`
  try {
    await writeFile(partial, bytes, { mode: 0o755 })
    await chmod(partial, 0o755)
    await rename(partial, target)
  } finally {
    await rm(partial, { force: true })
  }
  return target
}
