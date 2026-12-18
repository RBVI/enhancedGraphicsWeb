// linechart and stripechart. Ports of LineChart/LineLayer and
// StripeChart/StripeLayer. Coordinates are node-centered.

import { convertInputToColor, parseColorList, type Rgba } from '../color/colors'
import { parseNumber } from '../spec/args'
import { readChartData, readChartOptions, valuesAreNormalized, type Row } from '../spec/chartData'
import { boxRect, num, paint, type Box, type Fragment } from './svg'

const isScaledColorSpec = (spec: string | undefined): boolean => {
  if (spec === undefined) return false
  const parts = spec.split(',')
  const f = parts[0].toLowerCase()
  const up = f.startsWith('up:')
  const down = f.startsWith('down:')
  const zero = f.startsWith('zero:')
  const missing = f.startsWith('missing:')
  return (
    (parts.length === 2 && (up || down)) ||
    (parts.length === 3 && (up || down || zero)) ||
    (parts.length === 4 && (up || down || zero || missing))
  )
}

/**
 * `linechart: attributelist="a,b,c" colorlist="..." linewidth=1.5`
 *
 * One segment per pair of points, spanning the node from the lowest to the
 * highest value. With up:/down: colors, each segment is colored by whether it
 * rises or falls. Labels are not drawn, as on desktop.
 */
export const renderLineChart = (
  args: ReadonlyMap<string, string>,
  row: Row,
  box: Box,
): Fragment | null => {
  const opts = readChartOptions(args)
  const { values } = readChartData(opts, row)
  // Desktop cannot draw a line through an empty value either.
  if (values.length < 2 || values.some((v) => v === null || Number.isNaN(v))) return null
  const pts = values as number[]

  const colorString = args.get('colorlist')
  const scale = { rangeMin: opts.rangeMin, rangeMax: opts.rangeMax, normalized: valuesAreNormalized(opts) }
  let colors: Rgba[] | null
  if (isScaledColorSpec(colorString)) {
    // Color by the change between points, unscaled.
    const deltas = pts.slice(1).map((v, i) => v - pts[i])
    colors = convertInputToColor(colorString, deltas, { rangeMin: 0, rangeMax: 0, normalized: false })
  } else {
    // Desktop requires a colorlist; default to contrasting colors instead.
    colors = convertInputToColor(colorString, pts, scale)
  }
  if (colors === null || colors.length === 0) return null

  const lw = parseNumber(args.get('linewidth'))
  const lineWidth = Number.isNaN(lw) ? 1.5 : lw

  let minValue = 0.000001
  let maxValue = -minValue
  for (const v of pts) {
    minValue = Math.min(minValue, v)
    maxValue = Math.max(maxValue, v)
  }

  const { width, height } = box
  const x = -width / 2
  const y = -height / 2
  const step = width / (pts.length - 1)
  const divisor = maxValue > minValue ? (maxValue - minValue) / (height - 1) : 1
  const py = (v: number) => y + (height - (v - minValue) / divisor)

  const segments: string[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const color = i < colors.length ? colors[i] : colors[0]
    segments.push(
      `<line x1="${num(x + i * step)}" y1="${num(py(pts[i]))}" x2="${num(x + (i + 1) * step)}" ` +
        `y2="${num(py(pts[i + 1]))}" ${paint('stroke', color)} stroke-width="${num(lineWidth)}"/>`,
    )
  }
  // Lines along the top or bottom edge stick out by half their width.
  const b = boxRect(box)
  const g = lineWidth / 2
  return {
    body: segments.join(''),
    extent: { x: b.x - g, y: b.y - g, width: b.width + 2 * g, height: b.height + 2 * g },
  }
}

/** `stripechart: colorlist="red,green,blue"`: equal vertical stripes. */
export const renderStripeChart = (
  args: ReadonlyMap<string, string>,
  box: Box,
): Fragment | null => {
  const spec = args.get('colorlist')
  if (spec === undefined) return null
  // Desktop reads the list with no values, so only an explicit list yields stripes.
  const colors = isScaledColorSpec(spec) ? [] : parseColorList(spec.split(','))
  if (colors === null || colors.length === 0) return null

  const w = box.width / colors.length
  const body = colors
    .map(
      (c, i) =>
        `<rect x="${num(-box.width / 2 + i * w)}" y="${num(-box.height / 2)}" width="${num(w)}" ` +
        `height="${num(box.height)}" ${paint('fill', c)} stroke="rgb(0,0,0)" stroke-width="0.1" paint-order="stroke"/>`,
    )
    .join('')
  return { body }
}
