import { describe, expect, it } from 'vitest'

import { defaultWorkspaceDirectory, validateWorkspacesDirectory } from '../src/default-directory.ts'

describe('default workspace directory', () => {
  it('lives under the configured workspaces root, never a system Documents folder', () => {
    expect(defaultWorkspaceDirectory('/srv/yumi/workspaces', 'linux')).toBe('/srv/yumi/workspaces/default-workspace')
    expect(defaultWorkspaceDirectory('C:\\Yumi\\workspaces', 'win32')).toBe('C:\\Yumi\\workspaces\\default-workspace')
  })

  it.each(['\\Documents', '/Documents', 'C:Documents'])('rejects partial Windows path %s', (path) => {
    expect(() => validateWorkspacesDirectory(path, 'win32')).toThrow('fully qualified')
  })

  it('accepts UNC roots and rejects relative POSIX paths', () => {
    expect(validateWorkspacesDirectory('\\\\server\\share\\Workspaces', 'win32')).toBe('\\\\server\\share\\Workspaces')
    expect(() => validateWorkspacesDirectory('relative', 'linux')).toThrow('fully qualified')
  })
})
