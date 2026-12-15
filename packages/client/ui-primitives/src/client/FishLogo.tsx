import type { IconProps } from './icons/props.ts'

/** Native viewBox of {@link FISH_LOGO_PATH} (width and height in user units). */
export const FISH_LOGO_VIEWBOX = { width: 15, height: 10 }

/** The Yumi mascot silhouette path data, exported for consumers that compose their own svg (entrance effects, masks) around the same geometry. */
export const FISH_LOGO_PATH = 'M1 0h1v2h-1zM2 0h1v2h-1zM3 0h1v2h-1zM4 0h1v2h-1zM5 0h1v2h-1zM6 0h1v2h-1zM7 0h1v2h-1zM8 0h1v2h-1zM9 0h1v2h-1zM10 0h1v2h-1zM11 0h1v2h-1zM12 0h1v2h-1zM13 0h1v2h-1zM1 2h1v2h-1zM2 2h1v2h-1zM3 2h1v2h-1zM6 2h1v2h-1zM7 2h1v2h-1zM8 2h1v2h-1zM11 2h1v2h-1zM12 2h1v2h-1zM13 2h1v2h-1zM0 5h1v1h-1zM0 4h0.5v1h-0.5zM1 4h1v2h-1zM2 4h1v2h-1zM3 4h1v2h-1zM6 4h1v2h-1zM7 4h1v2h-1zM8 4h1v2h-1zM11 4h1v2h-1zM12 4h1v2h-1zM13 4h1v2h-1zM14 5h1v1h-1zM14.5 4h0.5v1h-0.5zM1 6h1v2h-1zM2 6h1v2h-1zM3 6h1v2h-1zM4 6h1v2h-1zM5 6h1v2h-1zM6 6h1v2h-1zM7 6h1v2h-1zM8 6h1v2h-1zM9 6h1v2h-1zM10 6h1v2h-1zM11 6h1v2h-1zM12 6h1v2h-1zM13 6h1v2h-1zM3 8h1v1h-1zM4 8h1v2h-1zM10 8h1v2h-1zM11 8h1v1h-1z'

/**
 * Render the Yumi mascot logo (the export keeps its upstream FishLogo name).
 * @param props.size - width in px (default 24; height keeps the 15:10 ratio).
 * @param props.className - extra class for layout placement.
 * @returns the logo svg (aria-hidden; pair with the wordmark for accessibility).
 */
export function FishLogo({ size = 24, className }: IconProps) {
  return (
    <svg
      width={size}
      height={(size * FISH_LOGO_VIEWBOX.height) / FISH_LOGO_VIEWBOX.width}
      className={className}
      viewBox={`0 0 ${FISH_LOGO_VIEWBOX.width} ${FISH_LOGO_VIEWBOX.height}`}
      fill="none"
      aria-hidden="true"
    >
      <path d={FISH_LOGO_PATH} fill="currentColor" />
    </svg>
  )
}
