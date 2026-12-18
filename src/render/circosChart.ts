// circoschart: concentric rings of slices, one ring per column (or per
// [list] in valuelist). Port of CircosChart and CircosLayer.
//
// Ring sizes are fractions of the node: firstarc=0.2 means the innermost ring
// starts at 20% of the node's width (as a diameter). With the defaults, rings
// stay inside the node; slice labels go just outside the outermost ring, and
// circle labels (labelcircles=east|west) go beside the rings.

import { convertInputToColor, normalizeValue, parseColor, type Rgba } from '../color/colors'
import { parseNumber, parseNumberList, parseStringList } from '../spec/args'
import { cellText, readChartOptions, readColumns, type Row } from '../spec/chartData'
import { ellipsePoint, ringSegmentPath, sliceLabelAlignment } from './arcs'
import { isClockwise } from './pieChart'
import { Extent, boxRect, num, paint, type Box, type Fragment } from './svg'
import {
  labelLineStart,
  labelLineSvg,
  layoutText,
  placedExtent,
  positionText,
  textSvg,
  type TextAlignment,
} from './text'

const numberOr = (s: string | undefined, fallback: number): number => {
  const v = parseNumber(s)
  return Number.isNaN(v) ? fallback : v
}

/** Degrees of arc per value; negative values are left out of the total and never drawn. */
const toDegrees = (values: readonly (number | null)[]): number[] => {
  const nums = values.map((v) => v ?? 0)
  const total = nums.reduce((a, v) => (v >= 0 ? a + v : a), 0)
  return nums.map((v) => (v * 360) / total)
}

/** "[a,b],[c,d]" into ["a,b", "c,d"], or null when not bracketed. */
const splitBracketed = (s: string | undefined): string[] | null => {
  if (s === undefined || !s.startsWith('[') || !s.endsWith(']')) return null
  return s.substring(1, s.length - 1).split('],[')
}

/** The color spec for ring `index`: its own [..] entry if given, else the whole spec. */
const colorSpecFor = (spec: string | undefined, index: number): string | undefined => {
  const parts = splitBracketed(spec)
  if (parts === null) return spec
  return index < parts.length ? parts[index] : spec?.substring(1, spec.length - 1)
}

/**
 * `circoschart: attributelist="a,b" colorlist="..." firstarc=0.2
 * firstarcwidth=0.1 arcwidth=0.1 arcstart=0 arcdirection=cw
 * labellist="..." labelcircles=west circlelabels="..." outlineWidth=0.1`
 */
export const renderCircosChart = (
  args: ReadonlyMap<string, string>,
  row: Row,
  box: Box,
): Fragment | null => {
  // valuelist may be "[1,2],[3,4]", which the common reader would reject.
  const rawValues = args.get('valuelist')
  const common = new Map(args)
  common.delete('valuelist')
  const opts = readChartOptions(common)
  const hasRange = opts.rangeMin !== 0 || opts.rangeMax !== 0
  const scale = { rangeMin: opts.rangeMin, rangeMax: opts.rangeMax, normalized: opts.normalized || hasRange }
  const normalize = (vs: number[]) => (hasRange ? vs.map((v) => normalizeValue(v, opts.rangeMin, opts.rangeMax)) : vs)

  // Slice labels only when a labellist is given.
  const labels = args.has('labellist') && opts.labels !== null ? opts.labels : null
  const colorString = args.get('colorlist')

  let rings: { degrees: number[]; colors: Rgba[] }[] = []
  const bracketed = splitBracketed(rawValues)
  const flatValues = bracketed === null ? parseNumberList(rawValues) : null
  if (rawValues !== undefined && bracketed === null && flatValues === null) return null

  if (opts.attributes !== null) {
    if (flatValues === null || flatValues.length === 0) {
      // Each column is a ring; its values size the slices.
      rings = opts.attributes.map((attr, i) => {
        const vals = readColumns(row, [attr])
        const normed = hasRange ? vals.map((v) => (v === null ? v : normalizeValue(v, opts.rangeMin, opts.rangeMax))) : vals
        const degrees = toDegrees(normed)
        return { degrees, colors: convertInputToColor(colorSpecFor(colorString, i), degrees, scale) ?? [] }
      })
    } else {
      // valuelist sizes the slices; each column colors one ring.
      const degrees = toDegrees(normalize(flatValues))
      for (let i = 0; i < opts.attributes.length; i++) {
        const colors = convertInputToColor(colorSpecFor(colorString, i), readColumns(row, [opts.attributes[i]]), scale)
        if (colors === null) return null
        rings.push({ degrees, colors })
      }
    }
  } else if (bracketed !== null) {
    for (let i = 0; i < bracketed.length; i++) {
      const vals = parseNumberList(bracketed[i])
      if (vals === null) return null
      const degrees = toDegrees(normalize(vals))
      const colors = convertInputToColor(colorSpecFor(colorString, i), degrees, scale)
      if (colors === null) return null
      rings.push({ degrees, colors })
    }
  } else if (flatValues !== null) {
    const degrees = toDegrees(normalize(flatValues))
    const colors = convertInputToColor(colorSpecFor(colorString, 0), degrees, scale)
    if (colors === null) return null
    rings.push({ degrees, colors })
  }
  const nCircles = rings.length
  if (nCircles === 0) return null

  // Circle labels: circlelabels, or a column holding them, or the column names.
  let circleLabels: string[] | null = args.has('circlelabels') ? parseStringList(args.get('circlelabels')) : null
  if (circleLabels !== null && (circleLabels.length !== nCircles || nCircles === 1)) {
    if (circleLabels.length === 1 && Object.prototype.hasOwnProperty.call(row, circleLabels[0])) {
      const cell = row[circleLabels[0]]
      circleLabels = Array.isArray(cell) ? cell.map((c) => cellText(c) ?? '') : parseStringList(cellText(cell) ?? '')
    }
    if (circleLabels.length !== nCircles) return null
  }

  const firstArc = numberOr(args.get('firstarc'), 0.2)
  const arcWidth = numberOr(args.get('arcwidth'), 0.1)
  const firstArcWidth = numberOr(args.get('firstarcwidth'), arcWidth)
  const arcStart = numberOr(args.get('arcstart'), 0)
  const clockwise = isClockwise(args.get('arcdirection'))
  const outlineWidth = args.has('outlinewidth')
    ? numberOr(args.get('outlinewidth'), 0.1)
    : args.has('borderwidth')
      ? opts.borderWidth
      : 0.1
  const outlineColor = parseColor(args.get('outlinecolor')) ?? opts.borderColor
  const labelCirclesArg = args.get('labelcircles')
  const circleLabelSide = labelCirclesArg === 'west' || labelCirclesArg === 'east' ? labelCirclesArg : null

  const W = box.width
  const H = box.height
  const segments: string[] = []
  const labelSvg: string[] = []
  const ext = new Extent().add(boxRect(box))

  let rad = firstArc
  rings.forEach((ring, circle) => {
    const cw = circle === 0 ? firstArcWidth : arcWidth
    const inner = { rx: (W * rad) / 2, ry: (H * rad) / 2 }
    const outer = { rx: (W * (rad + cw)) / 2, ry: (H * (rad + cw)) / 2 }
    ext.add({ x: -outer.rx, y: -outer.ry, width: 2 * outer.rx, height: 2 * outer.ry }, outlineWidth / 2)
    let arc = arcStart
    ring.degrees.forEach((extent, slice) => {
      if (!(extent > 0)) return // desktop skips empty and negative slices
      const low = clockwise ? arc - extent : arc
      const high = clockwise ? arc : arc + extent
      const color = ring.colors.length > 0 ? ring.colors[slice % ring.colors.length] : null
      if (color !== null) {
        const stroke = outlineWidth > 0 ? ` ${paint('stroke', outlineColor)} stroke-width="${num(outlineWidth)}" paint-order="stroke"` : ''
        segments.push(`<path d="${ringSegmentPath(inner, outer, low, high)}" ${paint('fill', color)}${stroke}/>`)
      }
      // Slice labels go on the outermost ring only.
      const label = labels !== null && labels.length > 0 ? labels[slice] : null
      if (label && circle === nCircles - 1) {
        const mid = clockwise ? arc - extent / 2 : arc + extent / 2
        const align = sliceLabelAlignment(mid)
        const r = { rx: (W * (rad + cw / 2)) / 2, ry: (H * (rad + cw / 2)) / 2 }
        const placed = positionText(
          layoutText(label, opts.font, opts.labelWidth, opts.labelSpacing),
          ellipsePoint(r.rx * (1 + cw), r.ry * (1 + cw), mid),
          align,
        )
        if (placed !== null) {
          const start = labelLineStart(placed.bounds, align)
          ext.add(placedExtent(placed)).addPoint(start.x, start.y, 0.25)
          labelSvg.push(
            textSvg(placed, { color: opts.labelColor }) +
              labelLineSvg(placed.bounds, ellipsePoint(r.rx, r.ry, mid), align, opts.labelColor),
          )
        }
      }
      arc = clockwise ? arc - extent : arc + extent
    })
    rad += cw
  })

  if (circleLabelSide !== null) {
    labelSvg.push(...circleLabelsSvg(rings.length, firstArc, firstArcWidth, arcWidth, circleLabelSide, circleLabels, opts.attributes, opts, box, ext))
  }

  const body = segments.join('') + labelSvg.join('')
  return body === '' ? null : { body, extent: ext.get() }
}

/**
 * Circle labels stacked beside the rings with leader lines into each ring
 * (CircosLayer.labelCircleWithOffset).
 */
const circleLabelsSvg = (
  nCircles: number,
  firstArc: number,
  firstArcWidth: number,
  arcWidth: number,
  side: 'east' | 'west',
  circleLabels: string[] | null,
  attributes: string[] | null,
  opts: ReturnType<typeof readChartOptions>,
  box: Box,
  ext: Extent,
): string[] => {
  const out: string[] = []
  const maxRadius = firstArc + firstArcWidth + arcWidth * (nCircles - 1)
  const sample = layoutText('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyz-_,:|"', opts.font)
  const lineHeight = sample?.height ?? opts.font.size

  let rad = maxRadius
  for (let circle = nCircles - 1; circle >= 0; circle--) {
    const cw = circle === 0 ? firstArcWidth : arcWidth
    const label = circleLabels?.[circle] ?? attributes?.[circle] ?? ''
    const offset = Math.trunc(nCircles / 2) - circle
    const y = offset * lineHeight * (1 + opts.labelSpacing)
    const align: TextAlignment = side === 'west' ? 'right' : 'left'
    const x = ((side === 'west' ? -1 : 1) * (maxRadius + cw) * box.width) / 2
    const placed = positionText(layoutText(label, opts.font, opts.labelWidth, opts.labelSpacing), { x, y }, align)
    if (placed !== null) {
      // Aim the leader line at the middle of this ring.
      const from = side === 'west'
        ? { x: placed.bounds.x + placed.bounds.width + 1, y: placed.bounds.y + placed.bounds.height / 2 }
        : { x: placed.bounds.x - 1, y: placed.bounds.y + placed.bounds.height / 2 }
      const a = ((rad - cw / 2) * box.width) / 2
      const b = ((rad - cw / 2) * box.height) / 2
      const k = (a * b) / Math.sqrt(a * a * from.y * from.y + b * b * from.x * from.x)
      ext.add(placedExtent(placed)).addPoint(from.x, from.y, 0.25)
      out.push(
        textSvg(placed, { color: opts.labelColor }) +
          labelLineSvg(placed.bounds, { x: from.x * k, y: from.y * k }, align, opts.labelColor),
      )
    }
    rad -= cw
  }
  return out
}
