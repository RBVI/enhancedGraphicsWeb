// heatstripchart: bars colored by a vertical gradient. Port of
// HeatStripChart, HeatStripLayer and ColorGradients.

import { BLACK, parseColor, type Rgba } from '../color/colors'
import { readChartData, readChartOptions, valuesAreNormalized, type Row } from '../spec/chartData'
import { barLabelsSvg, barRect, type BarLayout } from './barGeometry'
import { Extent, boxRect, num, paint, type Box, type Fragment } from './svg'

const rgb = (r: number, g: number, b: number): Rgba => ({ r, g, b, a: 255 })
// java.awt.Color constants
const GREEN = rgb(0, 255, 0)
const RED = rgb(255, 0, 0)
const BLUE = rgb(0, 0, 255)
const CYAN = rgb(0, 255, 255)
const WHITE = rgb(255, 255, 255)
const YELLOW = rgb(255, 255, 0)
const ORANGE = rgb(255, 200, 0)
const MAGENTA = rgb(255, 0, 255)

/** Named gradients, bottom (down) to top (up). */
const GRADIENTS: Readonly<Record<string, readonly Rgba[]>> = {
  redgreen: [GREEN, RED],
  redblue: [RED, BLUE],
  yellowwhitecyan: [CYAN, WHITE, YELLOW],
  yellowcyan: [CYAN, YELLOW],
  yellowblackcyan: [CYAN, BLACK, YELLOW],
  yellowblue: [BLUE, YELLOW],
  orangepurple: [ORANGE, MAGENTA],
  bluegreenyellow: [BLUE, GREEN, YELLOW],
  purpleyellow: [MAGENTA, YELLOW],
  greenpurple: [GREEN, MAGENTA],
  redyellow: [RED, YELLOW],
}

/** The gradient from a colorlist: a gradient name, or up:/down:/zero: colors. */
const readColorScale = (spec: string | undefined): readonly Rgba[] => {
  const fallback = GRADIENTS.yellowblackcyan
  if (spec === undefined) return fallback
  if (Object.prototype.hasOwnProperty.call(GRADIENTS, spec)) return GRADIENTS[spec]
  let up: Rgba | null = null
  let down: Rgba | null = null
  let zero: Rgba | null = BLACK
  for (const part of spec.split(',')) {
    const lower = part.toLowerCase()
    if (lower.startsWith('up:')) up = parseColor(part.substring(3))
    else if (lower.startsWith('down:')) down = parseColor(part.substring(5))
    else if (lower.startsWith('zero:')) zero = parseColor(part.substring(5))
  }
  return up && down && zero ? [down, zero, up] : fallback
}

/**
 * `heatstripchart: attributelist="a,b,c" colorlist="yellowblackcyan"
 * range="-2,2" separation=n showyaxis=true ...`
 */
export const renderHeatStrip = (
  args: ReadonlyMap<string, string>,
  row: Row,
  box: Box,
  id: string,
): Fragment | null => {
  const opts = readChartOptions(args)
  const { values, labels } = readChartData(opts, row)
  const nBars = values.length
  if (nBars === 0) return null
  if (labels !== null && labels.length !== nBars) return null

  const normalized = valuesAreNormalized(opts)
  let minValue = 0
  let maxValue = 0
  for (const v of values) {
    if (v === null || Number.isNaN(v)) continue
    minValue = Math.min(minValue, v)
    maxValue = Math.max(maxValue, v)
  }
  if (normalized) {
    minValue = -1
    maxValue = 1
  }

  let separation = parseInt(args.get('separation') ?? '0', 10)
  if (Number.isNaN(separation)) separation = 0

  const layout: BarLayout = {
    box,
    nBars,
    separation,
    minValue,
    maxValue,
    ybase: 0.5,
    scale: opts.scale,
    strokeWidth: opts.borderWidth,
    resetSeparationWhenThin: true,
  }

  // One gradient over the whole (unscaled) node, bottom to top; each bar
  // shows the part of it that it covers.
  const scale = readColorScale(args.get('colorlist'))
  const offsets = scale.length === 2 ? [0, 1] : [0, 0.5, 1]
  const defs =
    `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${num(box.height / 2)}" ` +
    `x2="0" y2="${num(-box.height / 2)}">` +
    scale.map((c, i) => `<stop offset="${offsets[i]}" ${paint('stop-color', c)}/>`).join('') +
    '</linearGradient>'

  const ext = new Extent().add(boxRect(box))
  const rects: string[] = []
  values.forEach((v, bar) => {
    if (v === null || Number.isNaN(v)) return
    const r = barRect(layout, bar, v)
    if (r.height <= 0 || r.width <= 0) return
    ext.add(r, opts.borderWidth / 2)
    rects.push(
      `<rect x="${num(r.x)}" y="${num(r.y)}" width="${num(r.width)}" height="${num(r.height)}" ` +
        `fill="url(#${id})" ${paint('stroke', opts.borderColor)} stroke-width="${num(opts.borderWidth)}" paint-order="stroke"/>`,
    )
  })

  const body = rects.join('') + barLabelsSvg(layout, opts, labels, values, normalized, ext)
  return body === '' ? null : { defs, body, extent: ext.get() }
}
