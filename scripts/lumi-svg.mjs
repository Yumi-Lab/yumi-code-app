// Turns LuMi's pixel grid (yumi-cli internal/tui/assets/lumi.txt) into the composer mascot's SVG paths, one per color.
// Usage: git -C <yumi-cli> show <commit>:internal/tui/assets/lumi.txt | node scripts/lumi-svg.mjs <commit> > <module>
import { readFileSync } from 'node:fs'

// The grid's letters, as yumi-cli's mascot_lumi.go reads them; '.' is empty.
const COLORS = { '#': 'body', s: 'shadow', e: 'eyes' }
const commit = process.argv[2]
if (!commit) throw new Error('usage: node scripts/lumi-svg.mjs <yumi-cli commit> < lumi.txt')

const rows = readFileSync(0, 'utf8').trimEnd().split('\n')
const columns = rows[0].length
// Per color, one path piece per grid row, so no generated line outgrows the line limit.
const paths = { body: [], shadow: [], eyes: [] }
rows.forEach((row, y) => {
  if (row.length !== columns) throw new Error(`row ${y + 1} has ${row.length} cells, the grid has ${columns}`)
  const pieces = { body: '', shadow: '', eyes: '' }
  // A run of same-letter cells on a row becomes one rectangle.
  for (const run of row.matchAll(/([^.])\1*/g)) {
    const name = COLORS[run[1]]
    if (name === undefined) throw new Error(`row ${y + 1}: unknown cell "${run[1]}", expected one of . ${Object.keys(COLORS).join(' ')}`)
    pieces[name] += `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`
  }
  for (const name in pieces) if (pieces[name] !== '') paths[name].push(`'${pieces[name]}'`)
})

process.stdout.write(`// Generated from LuMi's pixel grid, internal/tui/assets/lumi.txt in yumi-cli at ${commit}. Do not edit; regenerate:
// git -C <yumi-cli> show ${commit}:internal/tui/assets/lumi.txt \\
//   | node scripts/lumi-svg.mjs ${commit} > packages/client/ui-conversation/src/client/skeleton/lumi-pixels.ts

/** The grid's size in cells. */
export const LUMI_COLUMNS = ${columns}
export const LUMI_ROWS = ${rows.length}

/** One path per color, in grid cells. */
export const LUMI_PATHS = {
${Object.entries(paths)
  .map(([name, pieces]) => `  ${name}:\n    ${pieces.join(' +\n    ')},`)
  .join('\n')}
} as const
`)
