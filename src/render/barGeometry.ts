// Geometry and labels shared by barchart and heatstripchart, ported from
// BarLayer and HeatStripLayer (getBar/getHeatStrip, labelShape,
// axisLabelShape). Coordinates are node-centered.

import type { ChartOptions } from '../spec/chartData'
import type { Box, Extent } from './svg'
import {
  javaDoubleString,
  layoutText,
  placedExtent,
  positionText,
  textSvg,
  type Rect,
} from './text'

export interface BarLayout {
  readonly box: Box
  readonly nBars: number
  readonly separation: number
  /** Smallest and largest value, both including zero (and clamped to ±1 when normalized). */
  readonly minValue: number
  readonly maxValue: number
  /** Fraction of the height where zero sits. */
  readonly ybase: number
  readonly scale: number
  readonly strokeWidth: number
  /** Heatstrips drop the separation entirely when bars get too thin; bars keep it. */
  readonly resetSeparationWhenThin: boolean
}

/** The rectangle for one bar at a value. Height may be negative; callers skip those. */
export const barRect = (l: BarLayout, bar: number, val: number): Rect => {
  const width = l.box.width * l.scale
  const height = l.box.height * l.scale
  const x = -width / 2
  const y = -height / 2
  const sw = l.strokeWidth

  let separation = l.separation
  let sliceSize = (width - l.nBars * separation + separation) / l.nBars
  if (sliceSize < 1 && separation > 0) {
    sliceSize = width / l.nBars
    if (l.resetSeparationWhenThin) separation = 0
  }
  sliceSize -= sw

  // Symmetric scale: the larger magnitude sets both ends.
  const max = Math.abs(l.maxValue) > Math.abs(l.minValue) ? l.maxValue : -l.minValue
  const ratio = max === 0 ? 0 : val / max
  const base = l.ybase * height
  const px = x + bar * (sliceSize + sw + separation)
  if (val > 0) {
    return { x: px, y: y + base - base * ratio - sw, width: sliceSize, height: base * ratio + sw / 4 }
  }
  return { x: px, y: y + base - sw / 4, width: sliceSize, height: base * -ratio - sw }
}

/**
 * Per-bar labels under the chart, rotated 70 degrees and shrunk to the bar
 * width, plus y-axis value labels when showyaxis=true. Desktop draws these
 * below and left of the node, so they mostly fall outside the node box.
 */
export const barLabelsSvg = (
  l: BarLayout,
  opts: ChartOptions,
  labels: readonly (string | null)[] | null,
  values: readonly (number | null)[],
  normalized: boolean,
  ext: Extent,
): string => {
  const out: string[] = []
  // Labels sit under the bar for the smallest value (labelMin), before clamping.
  let labelMin = 0
  for (const v of values) if (v !== null && !Number.isNaN(v)) labelMin = Math.min(labelMin, v)
  const fontSize = opts.font.size

  values.forEach((v, bar) => {
    if (v === null) return
    const label = labels !== null && labels.length > 0 ? labels[bar] : null
    if (label != null) {
      const r = barRect(l, bar, labelMin)
      const placed = positionText(
        layoutText(label, opts.font, opts.labelWidth, opts.labelSpacing),
        { x: r.x + r.width / 2, y: r.y + r.height + fontSize / 2 },
        'left',
        r.width,
        0,
        70,
      )
      if (placed !== null) {
        out.push(textSvg(placed, { color: opts.labelColor }))
        ext.add(placedExtent(placed))
      }
    }
    if (bar === 0 && opts.showYAxis) out.push(axisLabelsSvg(l, opts, normalized, ext))
  })
  return out.join('')
}

const axisLabelsSvg = (
  l: BarLayout,
  opts: ChartOptions,
  normalized: boolean,
  ext: Extent,
): string => {
  let minVal = l.minValue
  let maxVal = l.maxValue
  let minLabel = javaDoubleString(l.minValue)
  let maxLabel = javaDoubleString(l.maxValue)
  if (normalized) {
    // A range was given: show it, at the -1/0/1 positions it maps to.
    minVal = opts.rangeMin < 0 ? -1 : 0
    minLabel = javaDoubleString(opts.rangeMin)
    maxVal = opts.rangeMax > 0 ? 1 : 0
    maxLabel = javaDoubleString(opts.rangeMax)
  }
  const one = (value: number, label: string) => {
    const r = barRect(l, 0, value)
    const y = value < 0 ? r.y + r.height : r.y
    const placed = positionText(
      layoutText(label, opts.font, opts.labelWidth, opts.labelSpacing),
      { x: r.x - opts.font.size, y },
      'right',
    )
    if (placed === null) return ''
    ext.add(placedExtent(placed))
    return textSvg(placed, { color: opts.labelColor })
  }
  let svg = one(minVal, minLabel) + one(maxVal, maxLabel)
  if (minVal < 0 && maxVal > 0) svg += one(0, '0.0')
  return svg
}
