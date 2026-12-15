/**
 * Vitest global setup: give the whole run a disposable home. `HOME` (read by `os.homedir()`) and
 * `DSH_HOME` point into a fresh temporary directory before any worker starts, so every worker inherits
 * them; the directory is removed when the run ends.
 *
 * Without it a suite that resolves `dshHomePath(...)` with no override writes into the developer's
 * real `~/.dsh`: the SSH exec-host suites (`exec-host-ssh-config`, `client-ui-exec-host`) mount the
 * transport with its default known-hosts file and created `~/.dsh/state/exec-host-ssh` that way.
 * A test that needs a specific home still sets its own (`vi.stubEnv('HOME', ...)`).
 * @module
 */

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * Point the run's home at a temporary directory.
 * @returns the teardown that removes it.
 */
export default function setup(): () => void {
  const home = mkdtempSync(join(tmpdir(), 'dsh-test-home-'))
  process.env['HOME'] = home
  process.env['USERPROFILE'] = home
  process.env['DSH_HOME'] = join(home, '.dsh')
  return () => { rmSync(home, { recursive: true, force: true }) }
}
