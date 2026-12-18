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

const renderOne = (s: SlotSpec, row: Row, box: Box): Fragment | null => {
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

const renderFragments = (specs: readonly SlotSpec[], row: Row, box: Box): Fragment[] => {
  if (!(box.width > 0 && box.height > 0)) return []
  return [...specs]
    .sort((a, b) => a.slot - b.slot)
    .map((s) => renderOne(s, row, box))
    .filter((f): f is Fragment => f !== null)
}

/**
 * The node's graphics as host layers. Slots next to each other that desktop
 * clips the same way share a layer; gradients are clipped to the node's shape,
 * and everything else is drawn whole, with room for whatever reaches past the
 * node.
 */
export const renderNodeLayers = (specs: readonly SlotSpec[], row: Row, box: Box): NodeLayer[] => {
  const groups: { clip: 'node' | 'none'; fragments: Fragment[] }[] = []
  for (const f of renderFragments(specs, row, box)) {
    const clip = f.clip ?? 'none'
    const last = groups[groups.length - 1]
    if (last !== undefined && last.clip === clip) last.fragments.push(f)
    else groups.push({ clip, fragments: [f] })
  }
  return groups.map(({ clip, fragments }) => {
    const overflow = clip === 'none' ? overflowFor(fragments, box) : NO_OVERFLOW
    return { svg: layerSvg(fragments, box, overflow), clip, overflow }
  })
}

/**
 * The node's graphics as one SVG of the node box, for hosts without layers or
 * overflow: anything past the node is cut off.
 */
export const renderNodeSvg = (specs: readonly SlotSpec[], row: Row, box: Box): string | null => {
  const fragments = renderFragments(specs, row, box)
  return fragments.length === 0 ? null : layerSvg(fragments, box, NO_OVERFLOW)
}
