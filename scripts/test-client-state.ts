/** Start every test from a blank Host-kept client state, as each page load starts from its own Host snapshot. */
import { afterEach } from 'vitest'
import { clientState } from '@deepseek-ai/dsh-client-store'

afterEach(() => { clientState.clear() })
