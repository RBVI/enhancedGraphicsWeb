// Elliptical arc helpers matching java.awt.geom.Arc2D: angles are degrees,
// counterclockwise from 3 o'clock as seen on screen.

import { num } from './svg'
import type { Point } from './text'

/** The point at `deg` on a node-centered ellipse with radii rx, ry. */
export const ellipsePoint = (rx: number, ry: number, deg: number): Point => {
  const t = (deg * Math.PI) / 180
  return { x: rx * Math.cos(t), y: -ry * Math.sin(t) }
}

const pt = (p: Point) => `${num(p.x)} ${num(p.y)}`

/**
 * SVG path commands drawing an arc from `from` to `to` degrees (the pen must
 * already be at the start). Increasing angles run counterclockwise on screen.
 * Full turns are split in two, since SVG cannot draw a closed arc in one step.
 */
export const arcTo = (rx: number, ry: number, from: number, to: number): string => {
  const extent = to - from
  if (Math.abs(extent) >= 360) {
    const mid = from + extent / 2
    return arcTo(rx, ry, from, mid) + ' ' + arcTo(rx, ry, mid, to)
  }
  const large = Math.abs(extent) > 180 ? 1 : 0
  // On screen (y down), counterclockwise is SVG's negative sweep.
  const sweep = extent > 0 ? 0 : 1
  return `A ${num(rx)} ${num(ry)} 0 ${large} ${sweep} ${pt(ellipsePoint(rx, ry, to))}`
}

/** A pie slice (Arc2D.PIE) from `start` through `extent` degrees. */
export const pieSlicePath = (rx: number, ry: number, start: number, extent: number): string =>
  `M 0 0 L ${pt(ellipsePoint(rx, ry, start))} ${arcTo(rx, ry, start, start + extent)} Z`

/**
 * A ring segment between two ellipses, covering angles `low`..`high`, drawn
 * the way CircosLayer builds it: inner arc from high to low, then outer arc
 * from low to high.
 */
export const ringSegmentPath = (
  inner: { rx: number; ry: number },
  outer: { rx: number; ry: number },
  low: number,
  high: number,
): string =>
  `M ${pt(ellipsePoint(inner.rx, inner.ry, high))} ${arcTo(inner.rx, inner.ry, high, low)} ` +
  `L ${pt(ellipsePoint(outer.rx, outer.ry, low))} ${arcTo(outer.rx, outer.ry, low, high)} Z`

/** Desktop's label alignment for a slice whose middle is at `deg`. */
export const sliceLabelAlignment = (deg: number): 'left' | 'center_bottom' | 'right' | 'center_top' => {
  const a = ((deg % 360) + 360) % 360
  if (a >= 280 || a < 80) return 'left'
  if (a < 100) return 'center_bottom'
  if (a < 260) return 'right'
  return 'center_top'
}
