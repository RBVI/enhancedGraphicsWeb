// barchart: one bar per value, with labels. Port of BarChart and BarLayer.
// Desktop's axis *lines* are zero-area shapes that never actually paint, so
// there is nothing to port for them.

import { convertInputToColor } from '../color/colors'
import { readChartData, readChartOptions, valuesAreNormalized, type Row } from '../spec/chartData'
import { barLabelsSvg, barRect, type BarLayout } from './barGeometry'
import { Extent, boxRect, num, paint, type Box, type Fragment } from './svg'

/**
 * `barchart: attributelist="a,b,c" colorlist="..." range="min,max"
 * separation=n ybase=bottom scale=s borderwidth=w bordercolor=c
 * labellist="..." showlabels=false showyaxis=true labelsize=8 ...`
 */
export const renderBarChart = (
  args: ReadonlyMap<string, string>,
  row: Row,
  box: Box,
): Fragment | null => {
  const opts = readChartOptions(args)
  const { values, labels } = readChartData(opts, row)
  const nBars = values.length
  if (nBars === 0) return null
  if (labels !== null && labels.length !== nBars) return null // desktop: counts must match

  const normalized = valuesAreNormalized(opts)
  const colors = convertInputToColor(args.get('colorlist'), values, {
    rangeMin: opts.rangeMin,
    rangeMax: opts.rangeMax,
    normalized,
  })
  if (colors === null || colors.length === 0) return null

  let separation = parseInt(args.get('separation') ?? '0', 10)
  if (Number.isNaN(separation)) separation = 0

  // Zero is always inside the value range so the baseline exists.
  let minValue = 0
  let maxValue = 0
  for (const v of values) {
    if (v === null || Number.isNaN(v)) continue
    minValue = Math.min(minValue, v)
    maxValue = Math.max(maxValue, v)
  }
  if (normalized) {
    minValue = Math.max(-1, minValue)
    maxValue = Math.min(1, maxValue)
  }

  const layout: BarLayout = {
    box,
    nBars,
    separation,
    minValue,
    maxValue,
    ybase: opts.ybase,
    scale: opts.scale,
    strokeWidth: opts.borderWidth,
    resetSeparationWhenThin: false,
  }

  const ext = new Extent().add(boxRect(box))
  const rects: string[] = []
  values.forEach((v, bar) => {
    if (v === null || Number.isNaN(v)) return
    const r = barRect(layout, bar, v)
    if (r.height <= 0 || r.width <= 0) return // desktop draws nothing for these either
    ext.add(r, opts.borderWidth / 2)
    // Desktop strokes, then fills over the stroke. Colors repeat when there
    // are fewer colors than bars; desktop gives up instead.
    rects.push(
      `<rect x="${num(r.x)}" y="${num(r.y)}" width="${num(r.width)}" height="${num(r.height)}" ` +
        `${paint('fill', colors[bar % colors.length])} ${paint('stroke', opts.borderColor)} ` +
        `stroke-width="${num(opts.borderWidth)}" paint-order="stroke"/>`,
    )
  })

  const body = rects.join('') + barLabelsSvg(layout, opts, labels, values, normalized, ext)
  return body === '' ? null : { body, extent: ext.get() }
}
