// Text layout and placement, ported from enhancedGraphics ViewUtils
// (getLabelShape, positionLabel, getLabelLine, positionAdjust, anchorOffset).
//
// Desktop turns text into glyph outlines and positions them by their tight
// bounds. Here text stays as SVG <text>, measured with a canvas so the tight
// bounds match closely. Coordinates are node-centered model units, as on
// desktop.

import { BLACK, type Rgba } from '../color/colors'
import { num, escapeXml, paint, type Rect } from './svg'

export interface FontSpec {
  /** Java font name: a logical name (SansSerif, Serif, Monospaced, Dialog) or a family. */
  readonly family: string
  readonly size: number
  readonly bold: boolean
  readonly italic: boolean
}

export const DEFAULT_FONT: FontSpec = { family: 'SansSerif', size: 8, bold: false, italic: false }

/** Tight glyph bounds of one line, relative to its baseline origin. */
export interface LineMetrics {
  /** Distance from the origin to the right edge of the glyphs. */
  readonly right: number
  /** Distance from the origin to the left edge (positive means left of the origin). */
  readonly left: number
  readonly ascent: number
  readonly descent: number
}

export type TextMeasurer = (text: string, font: FontSpec) => LineMetrics

/** Font size the canvas measures at; results are scaled to the real size. */
const MEASURE_SIZE = 100

export const cssFontFamily = (family: string): string => {
  switch (family.toLowerCase()) {
    case 'sansserif':
    case 'sans-serif':
    case 'dialog':
      return 'sans-serif'
    case 'serif':
      return 'serif'
    case 'monospaced':
    case 'monospace':
    case 'dialoginput':
      return 'monospace'
    default:
      return `"${family.replace(/["\\]/g, '')}", sans-serif`
  }
}

const cssFont = (font: FontSpec, size: number): string =>
  `${font.italic ? 'italic ' : ''}${font.bold ? 'bold ' : ''}${size}px ${cssFontFamily(font.family)}`

/** Rough metrics for when no canvas exists (tests, server). Deterministic. */
export const estimateMetrics: TextMeasurer = (text, font) => ({
  left: 0,
  right: text.length * font.size * 0.55,
  ascent: font.size * 0.72,
  descent: /[gjpqy,;]/.test(text) ? font.size * 0.2 : 0,
})

type Ctx2D = { font: string; measureText(t: string): TextMetrics }

const makeCanvasContext = (): Ctx2D | null => {
  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      return new OffscreenCanvas(1, 1).getContext('2d') as Ctx2D | null
    }
    if (typeof document !== 'undefined') {
      return document.createElement('canvas').getContext('2d') as Ctx2D | null
    }
  } catch {
    // fall through to estimates
  }
  return null
}

let ctx: Ctx2D | null | undefined

const canvasMetrics: TextMeasurer = (text, font) => {
  if (ctx === undefined) ctx = makeCanvasContext()
  if (ctx === null) return estimateMetrics(text, font)
  ctx.font = cssFont(font, MEASURE_SIZE)
  const m = ctx.measureText(text)
  const k = font.size / MEASURE_SIZE
  return {
    left: m.actualBoundingBoxLeft * k,
    right: m.actualBoundingBoxRight * k,
    ascent: m.actualBoundingBoxAscent * k,
    descent: m.actualBoundingBoxDescent * k,
  }
}

const metricsCache = new Map<string, LineMetrics>()
let measurer: TextMeasurer = canvasMetrics

/** Replace the measurer (tests use estimateMetrics for stable numbers). */
export const setTextMeasurer = (m: TextMeasurer): void => {
  measurer = m
  metricsCache.clear()
}

const measure = (text: string, font: FontSpec): LineMetrics => {
  const key = `${font.family}|${font.size}|${font.bold}|${font.italic}|${text}`
  let m = metricsCache.get(key)
  if (m === undefined) {
    m = measurer(text, font)
    if (metricsCache.size > 5000) metricsCache.clear()
    metricsCache.set(key, m)
  }
  return m
}

/** Laid-out text with its tight bounds starting at (0,0). */
export interface TextBlock {
  readonly font: FontSpec
  readonly lines: readonly { readonly text: string; readonly x: number; readonly baseline: number }[]
  readonly width: number
  readonly height: number
}

/**
 * Lay out a label, wrapping it to `maxWidth` the way desktop does: the longest
 * prefix that fits goes on a line, one character at a time, so words can be
 * split. Lines are `lineSpacing` units apart. Explicit newlines also break.
 */
export const layoutText = (
  label: string | null | undefined,
  font: FontSpec,
  maxWidth = Infinity,
  lineSpacing = 1,
): TextBlock | null => {
  if (label == null || label.length === 0) return null

  const raw: { text: string; baseline: number; m: LineMetrics }[] = []
  let top = 0
  let bottom = 0
  let left = Infinity
  let right = -Infinity

  for (const para of label.split('\n')) {
    let first = 0
    let last = para.length
    while (first < para.length) {
      const text = para.substring(first, last)
      const m = measure(text, font)
      if (text.length === 1 || m.left + m.right <= maxWidth) {
        // Desktop moves each new line's baseline down by the height of
        // everything laid out so far, plus the spacing.
        const baseline = raw.length === 0 ? 0 : bottom - top + lineSpacing
        const lineTop = baseline - m.ascent
        const lineBottom = baseline + m.descent
        top = raw.length === 0 ? lineTop : Math.min(top, lineTop)
        bottom = raw.length === 0 ? lineBottom : Math.max(bottom, lineBottom)
        raw.push({ text, baseline, m })
        left = Math.min(left, -m.left)
        right = Math.max(right, m.right)
        first = last
        last = para.length
      } else {
        last--
      }
    }
  }
  if (raw.length === 0) return null

  return {
    font,
    lines: raw.map((l) => ({ text: l.text, x: -left, baseline: l.baseline - top })),
    width: right - left,
    height: bottom - top,
  }
}

export type TextAlignment =
  | 'none'
  | 'left'
  | 'center'
  | 'center_top'
  | 'right'
  | 'center_bottom'
  | 'middle'

export const TEXT_ALIGNMENTS: ReadonlySet<string> = new Set([
  'none', 'left', 'center', 'center_top', 'right', 'center_bottom', 'middle',
])

export interface Point {
  readonly x: number
  readonly y: number
}

export type { Rect }

/** Where a TextBlock is drawn: rotate(rotation about pivot) · translate · scale. */
export interface Placement {
  readonly tx: number
  readonly ty: number
  readonly scale: number
  readonly rotation: number
  readonly pivot: Point
}

export interface PlacedText {
  readonly block: TextBlock
  readonly placement: Placement
  /** Bounds before rotation. */
  readonly bounds: Rect
}

/**
 * ViewUtils.positionLabel: align the text to a point, shrinking it to fit
 * maxWidth/maxHeight (to 90% of the limit) when given, and rotating it about
 * the point. Returns null when it would shrink below 20%. As on desktop, the
 * alignment offset uses the unshrunk size.
 */
export const positionText = (
  block: TextBlock | null,
  point: Point,
  align: TextAlignment,
  maxHeight = 0,
  maxWidth = 0,
  rotation = 0,
): PlacedText | null => {
  if (block === null) return null
  const tw = block.width
  const th = block.height
  let scale = 1
  if (maxHeight > 0 || maxWidth > 0) {
    const sw = maxWidth > 0 && tw > maxWidth ? (maxWidth / tw) * 0.9 : 1
    const sh = maxHeight > 0 && th > maxHeight ? (maxHeight / th) * 0.9 : 1
    scale = Math.min(sw, sh)
    if (scale < 0.2) return null
  }
  let x = point.x
  let y = point.y
  switch (align) {
    case 'center_top': x -= tw / 2; y += th / 2; break
    case 'center_bottom': x -= tw / 2; y -= th; break
    case 'right': x -= tw; y -= th / 2; break
    case 'left': y -= th / 2; break
    case 'middle': x -= tw / 2; y -= th / 2; break
    case 'center': x -= tw / 2; break
    default: break
  }
  return {
    block,
    placement: { tx: x, ty: y, scale, rotation, pivot: point },
    bounds: { x, y, width: tw * scale, height: th * scale },
  }
}

export interface TextStyle {
  readonly color?: Rgba
  readonly outline?: { readonly color: Rgba; readonly width: number }
  readonly filter?: string
}

/** SVG for placed text. */
export const textSvg = (placed: PlacedText, style: TextStyle = {}): string => {
  const { block, placement: p } = placed
  const transforms: string[] = []
  if (p.rotation !== 0) transforms.push(`rotate(${num(p.rotation)} ${num(p.pivot.x)} ${num(p.pivot.y)})`)
  transforms.push(`translate(${num(p.tx)} ${num(p.ty)})`)
  if (p.scale !== 1) transforms.push(`scale(${num(p.scale)})`)

  const f = block.font
  const fontAttrs =
    `font-family="${escapeXml(cssFontFamily(f.family))}" font-size="${num(f.size)}"` +
    (f.bold ? ' font-weight="bold"' : '') +
    (f.italic ? ' font-style="italic"' : '')
  const outline = style.outline
    ? ` ${paint('stroke', style.outline.color)} stroke-width="${num(style.outline.width)}" ` +
      'stroke-linejoin="round" stroke-linecap="round" paint-order="stroke"'
    : ''
  const filter = style.filter ? ` filter="url(#${style.filter})"` : ''
  const lines = block.lines
    .map((l) => `<text x="${num(l.x)}" y="${num(l.baseline)}">${escapeXml(l.text)}</text>`)
    .join('')
  return (
    `<g transform="${transforms.join(' ')}" ${fontAttrs} ${paint('fill', style.color ?? BLACK)}${outline}${filter}>` +
    `${lines}</g>`
  )
}

/**
 * Bounds of placed text after rotation, grown by `grow` on every side (for an
 * outline stroke).
 */
export const placedExtent = (p: PlacedText, grow = 0): Rect => {
  const { tx, ty, scale, rotation, pivot } = p.placement
  const w = p.block.width * scale
  const h = p.block.height * scale
  const corners = [
    { x: tx, y: ty },
    { x: tx + w, y: ty },
    { x: tx, y: ty + h },
    { x: tx + w, y: ty + h },
  ]
  const t = (rotation * Math.PI) / 180
  const cos = Math.cos(t)
  const sin = Math.sin(t)
  const pts = corners.map((c) => ({
    x: pivot.x + (c.x - pivot.x) * cos - (c.y - pivot.y) * sin,
    y: pivot.y + (c.x - pivot.x) * sin + (c.y - pivot.y) * cos,
  }))
  const xs = pts.map((q) => q.x)
  const ys = pts.map((q) => q.y)
  const x = Math.min(...xs) - grow
  const y = Math.min(...ys) - grow
  return { x, y, width: Math.max(...xs) + grow - x, height: Math.max(...ys) + grow - y }
}

/** ViewUtils.getLabelLineStart: the edge of the text a leader line starts from. */
export const labelLineStart = (b: Rect, align: TextAlignment): Point => {
  switch (align) {
    case 'center_top': return { x: b.x + b.width / 2, y: b.y - 1 }
    case 'center_bottom': return { x: b.x + b.width / 2, y: b.y + b.height + 1 }
    case 'right': return { x: b.x + b.width + 1, y: b.y + b.height / 2 }
    case 'left': return { x: b.x - 1, y: b.y + b.height / 2 }
    default: return { x: 0, y: 0 }
  }
}

/** A 0.5-wide leader line from the text to a point. */
export const labelLineSvg = (b: Rect, to: Point, align: TextAlignment, color: Rgba): string => {
  const from = labelLineStart(b, align)
  return (
    `<line x1="${num(from.x)}" y1="${num(from.y)}" x2="${num(to.x)}" y2="${num(to.y)}" ` +
    `${paint('stroke', color)} stroke-width="0.5"/>`
  )
}

/** A compass position, or explicit x,y offset from the node center. */
export type Position =
  | 'center' | 'east' | 'north' | 'northeast' | 'northwest'
  | 'south' | 'southeast' | 'southwest' | 'west'
  | Point

const POSITIONS: ReadonlySet<string> = new Set([
  'center', 'east', 'north', 'northeast', 'northwest', 'south', 'southeast', 'southwest', 'west',
])

/** ViewUtils.getPosition: a keyword (case-sensitive, as on desktop) or "x,y". */
export const parsePosition = (s: string | undefined): Position | null => {
  if (s === undefined) return null
  if (POSITIONS.has(s)) return s as Position
  const xy = s.split(',')
  if (xy.length !== 2) return null
  const x = Number(xy[0])
  const y = Number(xy[1])
  return Number.isFinite(x) && Number.isFinite(y) && xy[0].trim() !== '' && xy[1].trim() !== ''
    ? { x, y }
    : null
}

/** ViewUtils.anchorOffset, for a text box whose top left is (0,0). */
const anchorOffset = (tw: number, th: number, anchor: Position): Point => {
  if (typeof anchor === 'object') return anchor
  switch (anchor) {
    case 'east': return { x: -tw / 2, y: 0 }
    case 'west': return { x: tw / 2, y: 0 }
    case 'north': return { x: 0, y: th / 2 }
    case 'south': return { x: 0, y: -th / 2 }
    case 'northeast': return { x: -tw / 2, y: th / 2 }
    case 'northwest': return { x: tw / 2, y: th / 2 }
    case 'southeast': return { x: -tw / 2, y: -th / 2 }
    case 'southwest': return { x: tw / 2, y: -th / 2 }
    default: return { x: 0, y: 0 }
  }
}

/** ViewUtils.positionAdjust: the node-centered point a label is aligned to. */
export const positionAdjust = (
  nodeWidth: number,
  nodeHeight: number,
  tw: number,
  th: number,
  pos: Position,
  anchor: Position | null,
): Point => {
  const a = anchor === null ? { x: 0, y: 0 } : anchorOffset(tw, th, anchor)
  let x = 0
  let y = 0
  if (typeof pos === 'object') {
    x = pos.x
    y = pos.y
  } else {
    if (pos === 'east' || pos === 'northeast' || pos === 'southeast') x = nodeWidth / 2
    if (pos === 'west' || pos === 'northwest' || pos === 'southwest') x = -nodeWidth / 2
    if (pos === 'north' || pos === 'northeast' || pos === 'northwest') y = -nodeHeight / 2
    if (pos === 'south' || pos === 'southeast' || pos === 'southwest') y = nodeHeight / 2
  }
  return { x: x + a.x, y: y + a.y }
}

/** Java's String.valueOf(double), for axis labels: 3.0, -1.5, 1.0E-4. */
export const javaDoubleString = (v: number): string => {
  if (Number.isNaN(v)) return 'NaN'
  if (!Number.isFinite(v)) return v > 0 ? 'Infinity' : '-Infinity'
  if (v === 0) return Object.is(v, -0) ? '-0.0' : '0.0'
  const abs = Math.abs(v)
  if (abs >= 1e-3 && abs < 1e7) {
    const s = String(v)
    return s.includes('.') ? s : `${s}.0`
  }
  const [mant, exp] = v.toExponential().split('e')
  return `${mant.includes('.') ? mant : `${mant}.0`}E${Number(exp)}`
}
