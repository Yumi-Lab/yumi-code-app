/**
 * Yumi Code keeps browser preferences on the Host (`clientState` in
 * `@deepseek-ai/dsh-client-store`): no shipped source may use the browser's
 * Web Storage, through any spelling. Tests may still name it, for example to
 * prove a page never touches it.
 */

import { globSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('..', import.meta.url))

/** Shipped source: every application, package and vendored library, outside tests and build output. */
const SOURCES = ['apps', 'packages', 'vendor', 'python'].map(dir => `${dir}/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,html,vue,svelte}`)
const EXCLUDED = [
  '**/node_modules/**', '**/lib/**', '**/dist/**', '**/out/**', '**/build/**', '**/.vite/**',
  '**/tests/**', '**/test/**', '**/__tests__/**', '**/*.spec.*', '**/*.e2e.*', '**/*.test.*',
]
const FORBIDDEN = /\b(localStorage|sessionStorage)\b/u

describe('browser storage', () => {
  it('is used by no shipped source', { timeout: 60_000 }, () => {
    const files = globSync(SOURCES, { cwd: root, exclude: EXCLUDED })
    expect(files.length).toBeGreaterThan(1000)
    const offenders = files.flatMap(file => readFileSync(`${root}/${file}`, 'utf8').split('\n')
      .flatMap((line, index) => FORBIDDEN.test(line) ? [`${file}:${index + 1}: ${line.trim()}`] : []))
    expect(offenders).toEqual([])
  })
})
