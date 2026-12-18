// piechart: Port of PieChart and PieLayer. The pie fills the node box, so it
// is an ellipse on a non-square node, as on desktop. Labels sit at 1.7x the
// radius with leader lines, which puts them outside the node.

import { convertInputToColor, normalizeValue, type Rgba } from '../color/colors'
import { parseNumber } from '../spec/args'
import {
  isSingleListColumn,
  readChartOptions,
  readColumns,
  valuesAreNormalized,
  type Row,
} from '../spec/chartData'
import { ellipsePoint, pieSlicePath, sliceLabelAlignment } from './arcs'
import { Extent, boxRect, num, paint, type Box, type Fragment } from './svg'
import { labelLineStart, labelLineSvg, layoutText, placedExtent, positionText, textSvg } from './text'

export const isClockwise = (s: string | undefined): boolean => {
  const d = (s ?? '').trim().toLowerCase()
  return d === 'clockwise' || d === 'cw' || d === 'clock'
}

/** Values to degrees of arc, so they add up to 360. */
const toDegrees = (values: readonly number[]): number[] => {
  const total = values.reduce((a, b) => a + b, 0)
  return values.map((v) => (v * 360) / total)
}

/**
 * `piechart: attributelist="a,b" colorlist="..." arcstart=0 arcdirection=cw
 * labellist="..." showlabels=false borderwidth=w bordercolor=c ...`
 *
 * With both valuelist and attributelist, the values size the slices and the
 * columns pick their colors; `colorlist="up:red,down:blue;up:..."` then gives
 * one color spec per column.
 */
export const renderPieChart = (
  args: ReadonlyMap<string, string>,
  row: Row,
  box: Box,
): Fragment | null => {
  const opts = readChartOptions(args)
  const colorString = args.get('colorlist')
  const scale = { rangeMin: opts.rangeMin, rangeMax: opts.rangeMax, normalized: valuesAreNormalized(opts) }

  let values: (number | null)[]
  let colors: (Rgba | null)[] | null
  let labels: string[] | null = opts.labels

  if (opts.attributes !== null) {
    const noLabels = labels === null || labels.length === 0
    if (opts.values === null || opts.values.length === 0) {
      values = readColumns(row, opts.attributes)
      if (opts.rangeMin !== 0 || opts.rangeMax !== 0) {
        values = values.map((v) => (v === null ? null : normalizeValue(v, opts.rangeMin, opts.rangeMax)))
      }
      colors = convertInputToColor(colorString, values, scale)
    } else {
      // The values size the slices; the columns choose the colors.
      values = opts.values
      const attrValues = readColumns(row, opts.attributes)
      if (colorString !== undefined && colorString.indexOf(';') > 0) {
        const specs = colorString.split(';')
        if (specs.length !== attrValues.length) return null
        colors = []
        let found = false
        let next = 0
        for (const v of attrValues) {
          if (v === null) {
            colors.push(null)
          } else {
            found = true
            colors.push(...(convertInputToColor(specs[next++], [v], scale) ?? []))
          }
        }
        if (!found) return null
      } else {
        colors = convertInputToColor(colorString, attrValues, scale)
      }
    }
    if (labels !== null && labels.length === 0) labels = [...opts.attributes]
    // One list column and no labellist: the column name is not a slice label.
    if (noLabels && isSingleListColumn(row, opts.attributes)) labels = null
  } else {
    if (opts.values === null) return null
    values = opts.values
    // Desktop needs a colorlist here; default to contrasting colors instead.
    colors = convertInputToColor(colorString, values, scale)
    if (labels !== null && labels.length === 0) labels = null
  }

  if (colors === null || colors.length === 0) return null
  const degrees = toDegrees(values.map((v) => v ?? 0))
  if (labels !== null && labels.length > 0 && labels.length !== degrees.length) return null

  const clockwise = isClockwise(args.get('arcdirection'))
  const arcStartArg = parseNumber(args.get('arcstart'))
  let arc = Number.isNaN(arcStartArg) ? 0 : arcStartArg
  const rx = box.width / 2
  const ry = box.height / 2

  const ext = new Extent().add(boxRect(box), opts.borderWidth / 2)
  const slices: string[] = []
  const labelSvg: string[] = []
  degrees.forEach((extent, i) => {
    if (extent === 0 || Number.isNaN(extent)) return
    const color = colors![i % colors!.length]
    const signed = clockwise ? -extent : extent
    if (color !== null) {
      slices.push(
        `<path d="${pieSlicePath(rx, ry, arc, signed)}" ${paint('fill', color)} ` +
          `${paint('stroke', opts.borderColor)} stroke-width="${num(opts.borderWidth)}" paint-order="stroke"/>`,
      )
    }
    const label = labels !== null && labels.length > 0 ? labels[i] : null
    if (label) {
      const mid = arc + signed / 2
      const align = sliceLabelAlignment(mid)
      const placed = positionText(
        layoutText(label, opts.font, opts.labelWidth, opts.labelSpacing),
        ellipsePoint(rx * 1.7, ry * 1.7, mid),
        align,
      )
      if (placed !== null) {
        const start = labelLineStart(placed.bounds, align)
        ext.add(placedExtent(placed)).addPoint(start.x, start.y, 0.25)
        labelSvg.push(
          textSvg(placed, { color: opts.labelColor }) +
            labelLineSvg(placed.bounds, ellipsePoint(rx, ry, mid), align, opts.labelColor),
        )
      }
    }
    arc += signed
  })

  const body = slices.join('') + labelSvg.join('')
  return body === '' ? null : { body, extent: ext.get() }
}

