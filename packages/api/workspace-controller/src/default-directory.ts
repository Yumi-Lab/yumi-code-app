/** Resolve the first-use Workspace directory under the configured workspaces root. */

import { posix, win32 } from 'node:path'
import { DEFAULT_WORKSPACE_DIRECTORY } from './default-workspace.ts'

/**
 * Validate the configured workspaces root without resolving it against cwd.
 * @param directory - fully qualified directory spelling.
 * @param platform - Host platform.
 * @returns the normalized directory.
 */
export function validateWorkspacesDirectory(directory: string, platform: NodeJS.Platform = process.platform): string {
  const paths = platform === 'win32' ? win32 : posix
  const root = paths.parse(directory).root
  if (!paths.isAbsolute(directory) || (platform === 'win32' && (root === '\\' || root === '/'))) {
    throw /* plain-error: invalid local setting, refused at startup. */ new Error(`workspacesDirectory must be fully qualified: '${directory}'`)
  }
  return paths.normalize(directory)
}

/**
 * The first-use Workspace directory: a fixed name under the configured workspaces root. The Host never asks the
 * operating system for a Documents folder, so a deployment (or a test with a disposable home) decides where
 * Workspaces live.
 * @param workspacesDirectory - the configured, fully qualified workspaces root.
 * @param platform - Host platform.
 * @returns the absolute candidate path; nothing is created here.
 */
export function defaultWorkspaceDirectory(workspacesDirectory: string, platform: NodeJS.Platform = process.platform): string {
  const paths = platform === 'win32' ? win32 : posix
  return paths.join(validateWorkspacesDirectory(workspacesDirectory, platform), DEFAULT_WORKSPACE_DIRECTORY)
}
