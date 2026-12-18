// Generated from LuMi's pixel grid, internal/tui/assets/lumi.txt in yumi-cli at 7d232da01. Do not edit; regenerate:
// git -C <yumi-cli> show 7d232da01:internal/tui/assets/lumi.txt \
//   | node scripts/lumi-svg.mjs 7d232da01 > packages/client/ui-conversation/src/client/skeleton/lumi-pixels.ts

/** The grid's size in cells. */
export const LUMI_COLUMNS = 13
export const LUMI_ROWS = 10

/** One path per color, in grid cells. */
export const LUMI_PATHS = {
  body:
    'M6 0h1v1h-1z' +
    'M5 1h3v1h-3z' +
    'M4 2h5v1h-5z' +
    'M0 3h5v1h-5zM6 3h1v1h-1zM8 3h5v1h-5z' +
    'M1 4h4v1h-4zM6 4h1v1h-1zM8 4h3v1h-3z' +
    'M2 5h8v1h-8z' +
    'M2 6h7v1h-7z' +
    'M3 7h5v1h-5z',
  shadow:
    'M11 4h1v1h-1z' +
    'M10 5h1v1h-1z' +
    'M9 6h2v1h-2z' +
    'M8 7h2v1h-2z' +
    'M3 8h7v1h-7z' +
    'M2 9h2v1h-2zM9 9h2v1h-2z',
  eyes:
    'M5 3h1v1h-1zM7 3h1v1h-1z' +
    'M5 4h1v1h-1zM7 4h1v1h-1z',
} as const
