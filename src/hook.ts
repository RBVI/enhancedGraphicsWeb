// The node-graphics render hook: for each node the host asks about, find its
// enhancedGraphics specs and draw them as one SVG.

import {
  renderNodeLayers,
  renderNodeSvg,
  SUPPORTED_TYPES,
  type NodeContext,
  type Overflow,
  type SlotLayout,
} from './render/renderNode'
import { readSlotSources, specsForNode, type SlotSource, type StyleReader } from './style/slotSources'
import type { Row } from './spec/chartData'

/** Matches NodeGraphicsRequest; only the fields used here. */
export interface HookRequest {
  readonly networkId: string
  readonly nodeId: string
  readonly attributes: Row
  readonly width?: number
  readonly height?: number
  /** Hosts with the 'customGraphicsLayout' feature also send these. */
  readonly borderWidth?: number
  readonly customGraphics?: { readonly fitted: boolean; readonly slots: readonly SlotLayout[] }
}

export interface HookImage {
  readonly image: string
  readonly fit: 'contain'
  readonly containment: 'inside'
  readonly clip?: 'node' | 'none'
  readonly overflow?: Overflow
  /** Its custom graphics slot, for hosts that stack several apps' images. */
  readonly order?: number
}

export interface RendererOptions {
  /**
   * The host draws stacked layers with their own clip and overflow
   * (nodeGraphics features 'layers' and 'overflow'). Without it, everything is
   * one image of the node box, and what desktop draws past the node is lost.
   */
  readonly layered?: boolean
}

/** Cytoscape Web's default node size, used when the host omits it. */
const DEFAULT_SIZE = { width: 75, height: 35 }

export interface EnhancedGraphicsRenderer {
  readonly hook: (request: HookRequest) => HookImage | HookImage[] | null
  /** Forget what was read from a network's style (all networks if omitted). */
  readonly invalidate: (networkId?: string) => void
}

export const createRenderer = (
  style: StyleReader,
  options: RendererOptions = {},
): EnhancedGraphicsRenderer => {
  // Reading nine slots' mappings, defaults and bypasses is too slow to repeat
  // per node, so it is read once per network and dropped on style changes.
  const sources = new Map<string, SlotSource[]>()

  const sourcesFor = (networkId: string): SlotSource[] => {
    let s = sources.get(networkId)
    if (s === undefined) {
      s = readSlotSources(style, networkId)
      sources.set(networkId, s)
    }
    return s
  }

  const hook = (req: HookRequest): HookImage | HookImage[] | null => {
    try {
      const src = sourcesFor(req.networkId)
      if (src.length === 0) return null
      const specs = specsForNode(src, req.nodeId, req.attributes).filter((s) =>
        SUPPORTED_TYPES.has(s.spec.type),
      )
      if (specs.length === 0) return null
      const node: NodeContext = {
        box: {
          width: req.width ?? DEFAULT_SIZE.width,
          height: req.height ?? DEFAULT_SIZE.height,
        },
        borderWidth: req.borderWidth,
        layout: req.customGraphics,
      }
      // 'inside' keeps the node border drawn on top, as on desktop.
      if (!options.layered) {
        const svg = renderNodeSvg(specs, req.attributes, node)
        const order = Math.min(...specs.map((s) => s.slot))
        return svg === null ? null : { image: svg, fit: 'contain', containment: 'inside', order }
      }
      const layers: HookImage[] = renderNodeLayers(specs, req.attributes, node).map((l) => ({
        image: l.svg,
        fit: 'contain',
        containment: 'inside',
        clip: l.clip,
        overflow: l.overflow,
        order: l.order,
      }))
      if (layers.length === 0) return null
      return layers.length === 1 ? layers[0] : layers
    } catch (e) {
      // The host disables a hook that keeps throwing; one bad spec must not
      // cost every other node its graphics.
      console.warn('[enhancedGraphics] failed to render node', req.nodeId, e)
      return null
    }
  }

  const invalidate = (networkId?: string) => {
    if (networkId === undefined) sources.clear()
    else sources.delete(networkId)
  }

  return { hook, invalidate }
}
