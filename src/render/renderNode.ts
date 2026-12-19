// Compose a node's enhancedGraphics specs, one per custom-graphics slot, into
// a single SVG. The host draws one image per node, so the slots are stacked
// here: slot 1 at the bottom, as on desktop.
//
// Renderers draw in node-centered model units, like desktop's layers, and
// the whole drawing is shifted so the node box is the SVG's viewBox.

import type { ParsedSpec } from '../spec/parseSpec'
import type { Row } from '../spec/chartData'
import { renderBarChart } from './barChart'
import { renderCircosChart } from './circosChart'
import { renderLinearGradient, renderRadialGradient } from './gradients'
import { renderHeatStrip } from './heatStrip'
import { renderLabel } from './labelGraphic'
import { renderLineChart, renderStripeChart } from './lineAndStripe'
import { renderPieChart } from './pieChart'
import { Extent, boxRect, num, type Box, type Fragment } from './svg'

export interface SlotSpec {
  readonly slot: number
  readonly spec: ParsedSpec
}

/**
 * Spec types this app draws. `clear` is accepted but draws nothing: desktop
 * never registers it either.
 */
export const SUPPORTED_TYPES: ReadonlySet<string> = new Set([
  'barchart',
  'circoschart',
  'heatstripchart',
  'label',
  'lingrad',
  'linechart',
  'piechart',
  'radgrad',
  'stripechart',
])

/** A slot's Size and Position at a node, as the host resolves them. */
export interface SlotLayout {
  readonly size: number
  readonly position: {
    readonly MARGIN_X?: number
    readonly MARGIN_Y?: number
    readonly ENTITY_ANCHOR?: string
    readonly GRAPHICS_ANCHOR?: string
  }
}

/** What the host says about the node being drawn. */
export interface NodeContext {
  /** The node's width and height. */
  readonly box: Box
  readonly borderWidth?: number
  /** Absent on hosts without the 'customGraphicsLayout' feature: every slot fills the node. */
  readonly layout?: { readonly fitted: boolean; readonly slots: readonly SlotLayout[] }
}

/** Each anchor's displacement as a fraction of a box, from Desktop's CustomGraphicsPositionCalculator. */
const DISPLACEMENT: Readonly<Record<string, readonly [number, number]>> = {
  C: [0, 0],
  N: [0, -0.5],
  NW: [-0.5, -0.5],
  NE: [0.5, -0.5],
  S: [0, 0.5],
  SW: [-0.5, 0.5],
  SE: [0.5, 0.5],
  W: [-0.5, 0],
  E: [0.5, 0],
}
const displacement = (anchor: string | undefined) => DISPLACEMENT[anchor ?? 'C'] ?? DISPLACEMENT.C

const isGradient = (type: string) => type === 'lingrad' || type === 'radgrad'

/** Where one slot's graphic draws: its box, and its center's offset from the node's. */
export interface SlotPlacement {
  readonly box: Box
  readonly dx: number
  readonly dy: number
}

/**
 * Desktop's CustomGraphicsInfo layout. Locked to the node ("fitted"), a
 * graphic is the node's box less its border; otherwise it is its Size square.
 * It then moves by `-d(GRAPHICS_ANCHOR) * node size + d(ENTITY_ANCHOR) *
 * graphic size + margin` (Desktop's naming, as Cytoscape Web reads it).
 * Gradients stay centered, as in Desktop 3.10.5, but keep their size.
 */
export const placeSlot = (slot: number, type: string, ctx: NodeContext): SlotPlacement | null => {
  const { width, height } = ctx.box
  const layout = ctx.layout
  const s = layout?.slots[slot - 1]
  const fitted = layout?.fitted ?? true
  const border = Math.max(0, ctx.borderWidth ?? 0)
  const box = fitted
    ? { width: width - border, height: height - border }
    : { width: s?.size ?? width, height: s?.size ?? height }
  if (!(box.width > 0 && box.height > 0)) return null
  if (s === undefined || isGradient(type)) return { box, dx: 0, dy: 0 }
  const [gx, gy] = displacement(s.position.GRAPHICS_ANCHOR)
  const [ex, ey] = displacement(s.position.ENTITY_ANCHOR)
  return {
    box,
    dx: -gx * width + ex * box.width + (Number(s.position.MARGIN_X) || 0),
    dy: -gy * height + ey * box.height + (Number(s.position.MARGIN_Y) || 0),
  }
}

/** Shift a fragment drawn about (0,0) so it is centered at (dx, dy). */
const shifted = (f: Fragment, dx: number, dy: number, box: Box): Fragment => {
  if (dx === 0 && dy === 0) return f
  const e = f.extent ?? boxRect(box)
  return {
    ...f,
    body: `<g transform="translate(${num(dx)} ${num(dy)})">${f.body}</g>`,
    extent: { x: e.x + dx, y: e.y + dy, width: e.width, height: e.height },
  }
}

const renderOne = (s: SlotSpec, row: Row, ctx: NodeContext): Fragment | null => {
  const place = placeSlot(s.slot, s.spec.type, ctx)
  if (place === null) return null
  // Desktop's Label positions its text against the whole node.
  const box = s.spec.type === 'label' ? ctx.box : place.box
  const f = renderType(s, row, box)
  if (f === null) return null
  const placed = shifted(f, place.dx, place.dy, box)
  // A graphic smaller than the node, or moved off it, reaches only as far as its own box.
  return placed.extent === undefined && (place.box.width !== ctx.box.width || place.box.height !== ctx.box.height)
    ? { ...placed, extent: boxRect(place.box) }
    : placed
}

const renderType = (s: SlotSpec, row: Row, box: Box): Fragment | null => {
  const id = `eg${s.slot}`
  const { args } = s.spec
  switch (s.spec.type) {
    case 'lingrad': return renderLinearGradient(args, box, id)
    case 'radgrad': return renderRadialGradient(args, box, id)
    case 'barchart': return renderBarChart(args, row, box)
    case 'piechart': return renderPieChart(args, row, box)
    case 'linechart': return renderLineChart(args, row, box)
    case 'stripechart': return renderStripeChart(args, box)
    case 'heatstripchart': return renderHeatStrip(args, row, box, id)
    case 'circoschart': return renderCircosChart(args, row, box)
    case 'label': return renderLabel(args, row, box, id)
    default: return null
  }
}

/** Space a layer needs past each side of the node box, in model units. */
export interface Overflow {
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly left: number
}

export const NO_OVERFLOW: Overflow = { top: 0, right: 0, bottom: 0, left: 0 }

/** One image for the host: SVG plus how it is clipped and how far it reaches. */
export interface NodeLayer {
  readonly svg: string
  readonly clip: 'node' | 'none'
  readonly overflow: Overflow
  /**
   * The lowest custom graphics slot in the layer, so the host can stack it
   * among other apps' images as desktop stacks slots.
   */
  readonly order: number
}

/** Round up to a quarter unit, so tiny changes in text size don't change the image. */
const roundUp = (v: number): number => (v > 1e-6 ? Math.ceil(v * 4) / 4 : 0)

const overflowFor = (fragments: readonly Fragment[], box: Box): Overflow => {
  const ext = new Extent()
  for (const f of fragments) ext.add(f.extent ?? boxRect(box))
  const r = ext.get()
  if (r === null) return NO_OVERFLOW
  const o = {
    top: roundUp(-box.height / 2 - r.y),
    right: roundUp(r.x + r.width - box.width / 2),
    bottom: roundUp(r.y + r.height - box.height / 2),
    left: roundUp(-box.width / 2 - r.x),
  }
  return o.top || o.right || o.bottom || o.left ? o : NO_OVERFLOW
}

/** SVG whose viewBox is the node box grown by `o`, in node-centered units. */
const layerSvg = (fragments: readonly Fragment[], box: Box, o: Overflow): string => {
  const x = -box.width / 2 - o.left
  const y = -box.height / 2 - o.top
  const w = num(box.width + o.left + o.right)
  const h = num(box.height + o.top + o.bottom)
  const defs = fragments.map((f) => f.defs ?? '').join('')
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${num(x)} ${num(y)} ${w} ${h}" width="${w}" height="${h}">` +
    (defs ? `<defs>${defs}</defs>` : '') +
    fragments.map((f) => f.body).join('') +
    '</svg>'
  )
}

const renderFragments = (specs: readonly SlotSpec[], row: Row, ctx: NodeContext): Fragment[] => {
  if (!(ctx.box.width > 0 && ctx.box.height > 0)) return []
  return [...specs]
    .sort((a, b) => a.slot - b.slot)
    .map((s): Fragment | null => {
      const f = renderOne(s, row, ctx)
      return f === null ? null : { ...f, slot: s.slot }
    })
    .filter((f): f is Fragment => f !== null)
}

/** A bare node box, for callers with nothing else to say about the node. */
const contextOf = (boxOrCtx: Box | NodeContext): NodeContext =>
  'box' in boxOrCtx ? boxOrCtx : { box: boxOrCtx }

/**
 * The node's graphics as host layers. Slots next to each other that desktop
 * clips the same way share a layer; gradients are clipped to the node's shape,
 * and everything else is drawn whole, with room for whatever reaches past the
 * node.
 */
export const renderNodeLayers = (
  specs: readonly SlotSpec[],
  row: Row,
  node: Box | NodeContext,
): NodeLayer[] => {
  const ctx = contextOf(node)
  const box = ctx.box
  const groups: { clip: 'node' | 'none'; fragments: Fragment[] }[] = []
  for (const f of renderFragments(specs, row, ctx)) {
    const clip = f.clip ?? 'none'
    const last = groups[groups.length - 1]
    if (last !== undefined && last.clip === clip) last.fragments.push(f)
    else groups.push({ clip, fragments: [f] })
  }
  return groups.map(({ clip, fragments }) => {
    const overflow = clip === 'none' ? overflowFor(fragments, box) : NO_OVERFLOW
    return {
      svg: layerSvg(fragments, box, overflow),
      clip,
      overflow,
      order: fragments[0].slot ?? 0,
    }
  })
}

/**
 * The node's graphics as one SVG of the node box, for hosts without layers or
 * overflow: anything past the node is cut off.
 */
export const renderNodeSvg = (
  specs: readonly SlotSpec[],
  row: Row,
  node: Box | NodeContext,
): string | null => {
  const ctx = contextOf(node)
  const fragments = renderFragments(specs, row, ctx)
  return fragments.length === 0 ? null : layerSvg(fragments, ctx.box, NO_OVERFLOW)
}
