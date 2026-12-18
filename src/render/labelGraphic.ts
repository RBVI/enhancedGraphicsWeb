// label: text placed on or around the node. Port of Label and LabelLayer
// (and ShadowLayer for dropShadow). Coordinates are node-centered.
//
// Desktop's argument names are camelCase (labelAlignment, bgColor,
// dropShadow, outlineColor, ...); the parser lowercases every name, so either
// spelling works here.

import { parseColor, type Rgba } from '../color/colors'
import { parseBoolean, parseNumber, parsePoint } from '../spec/args'
import { cellText, readFont, type Row } from '../spec/chartData'
import { Extent, boxRect, num, paint, type Box, type Fragment } from './svg'
import {
  TEXT_ALIGNMENTS,
  layoutText,
  parsePosition,
  placedExtent,
  positionAdjust,
  textSvg,
  type PlacedText,
  type Point,
  type TextAlignment,
  type TextBlock,
} from './text'

const numberOr = (s: string | undefined, fallback: number): number => {
  const v = parseNumber(s)
  return Number.isNaN(v) ? fallback : v
}

/**
 * LabelLayer.positionLabel: like ViewUtils.positionLabel, but with padding
 * and an extra offset, and 'center' meaning 'center_top'.
 */
const placeLabel = (
  block: TextBlock,
  point: Point,
  align: TextAlignment,
  pad: number,
  offset: Point | null,
): PlacedText => {
  const tw = block.width
  const th = block.height
  let x = point.x
  let y = point.y
  switch (align) {
    case 'center':
    case 'center_top': x -= tw / 2; y += pad; break
    case 'center_bottom': x -= tw / 2; y -= th + pad; break
    case 'right': x -= tw + pad; y += pad; break
    case 'left': x += pad; y += pad; break
    case 'middle': x -= tw / 2; y -= th / 2; break
    default: break
  }
  if (offset !== null) {
    x += offset.x
    y += offset.y
  }
  return {
    block,
    placement: { tx: x, ty: y, scale: 1, rotation: 0, pivot: point },
    bounds: { x, y, width: tw, height: th },
  }
}

/** Scale placed text about the node center (rescale=true). */
const scaleAboutCenter = (p: PlacedText, s: number): PlacedText => ({
  block: p.block,
  placement: { ...p.placement, tx: p.placement.tx * s, ty: p.placement.ty * s, scale: p.placement.scale * s },
  bounds: { x: p.bounds.x * s, y: p.bounds.y * s, width: p.bounds.width * s, height: p.bounds.height * s },
})

/**
 * `label: label="text" | attribute="column" color=black labelsize=12
 * labelfont=SansSerif labelstyle=bold position=north anchor=south
 * labelAlignment=middle labeloffset="x,y" labelwidth=w padding=0.1
 * background=true bgColor=white outline=true outlineColor=white
 * outlineWidth=2 outlineTransparency=128 dropShadow=true rescale=true`
 */
export const renderLabel = (
  args: ReadonlyMap<string, string>,
  row: Row,
  box: Box,
  id: string,
): Fragment | null => {
  const column = args.get('attribute')
  const text = column !== undefined ? cellText(row[column]) : args.get('label') ?? null
  if (text === null || text.length === 0) return null

  const font = readFont(args)
  const color = parseColor(args.get('color')) ?? { r: 0, g: 0, b: 0, a: 255 }
  const padding = numberOr(args.get('padding'), 0)
  const pad = box.width * padding
  const labelWidth = numberOr(args.get('labelwidth'), Infinity)
  const labelSpacing = numberOr(args.get('labelspacing'), 1)

  const block = layoutText(text, font, labelWidth - 2 * pad, labelSpacing)
  if (block === null) return null

  const alignArg = args.get('labelalignment')
  const align: TextAlignment =
    alignArg !== undefined && TEXT_ALIGNMENTS.has(alignArg) ? (alignArg as TextAlignment) : 'middle'
  const position = parsePosition(args.get('position') ?? 'center') ?? 'center'
  const anchor = args.has('anchor') ? parsePosition(args.get('anchor')) : 'center'
  const offset = args.has('labeloffset') ? parsePoint(args.get('labeloffset')) : null

  const point = positionAdjust(box.width, box.height, block.width, block.height, position, anchor ?? 'center')
  let placed = placeLabel(block, point, align, pad, offset)

  // rescale=true fits the text to the node, keeping its shape; otherwise the
  // text keeps its font size whatever the node size.
  if (parseBoolean(args.get('rescale'))) {
    const s = Math.min(box.width / placed.bounds.width, box.height / placed.bounds.height)
    if (Number.isFinite(s) && s > 0) placed = scaleAboutCenter(placed, s)
  }

  const parts: string[] = []
  const defs: string[] = []
  const ext = new Extent().add(boxRect(box))

  if (parseBoolean(args.get('background'))) {
    let bg: Rgba = parseColor(args.get('bgcolor')) ?? { r: 255, g: 255, b: 255, a: 125 }
    if (bg.a === 255) bg = { ...bg, a: 125 } // desktop makes opaque backgrounds translucent
    const b = placed.bounds
    ext.add({ x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad })
    parts.push(
      `<rect x="${num(b.x - pad)}" y="${num(b.y - pad)}" width="${num(b.width + 2 * pad)}" ` +
        `height="${num(b.height + 2 * pad)}" rx="${num(pad)}" ry="${num(pad)}" ${paint('fill', bg)}/>`,
    )
  }

  const outlined = parseBoolean(args.get('outline'))
  let outlineColor = parseColor(args.get('outlinecolor'))
  if (args.has('outlinetransparency')) {
    const t = parseInt(args.get('outlinetransparency') ?? '', 10)
    if (!Number.isNaN(t)) outlineColor = { ...(outlineColor ?? { r: 0, g: 0, b: 0, a: 255 }), a: t }
  }
  const outline = outlined
    ? { color: outlineColor ?? { r: 0, g: 0, b: 0, a: 255 }, width: (numberOr(args.get('outlinewidth'), 0) * font.size) / 20 }
    : undefined

  if (parseBoolean(args.get('dropshadow'))) {
    // Desktop blurs a translucent black copy of the text, in place.
    const filterId = `${id}s`
    defs.push(
      `<filter id="${filterId}" x="-20%" y="-20%" width="140%" height="140%">` +
        '<feGaussianBlur stdDeviation="0.33"/></filter>',
    )
    parts.push(textSvg(placed, { color: { r: 0, g: 0, b: 0, a: 150 }, filter: filterId }))
  }

  parts.push(textSvg(placed, { color, outline }))
  // The shadow's blur and the outline reach a little past the glyphs.
  ext.add(placedExtent(placed, Math.max(1, (outline?.width ?? 0) / 2)))
  return { defs: defs.join('') || undefined, body: parts.join(''), extent: ext.get() }
}
