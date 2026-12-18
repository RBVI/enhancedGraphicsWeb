/**
 * enhancedGraphics for Cytoscape Web.
 *
 * Draws desktop enhancedGraphics specs (`barchart: attributelist="a,b"`, ...)
 * that a style passes through to a node custom-graphics slot. It registers a
 * node-graphics render hook, so nothing it draws is written into the style or
 * exported: the style keeps desktop's passthrough mapping unchanged, and the
 * file still opens in Cytoscape Desktop with the enhancedGraphics app.
 */
import type { AppContext, CyAppWithLifecycle } from 'cyweb/ApiTypes'
import { description, displayName, id, version } from 'virtual:cyweb-app-meta'

import { createRenderer } from './hook'
import type { StyleReader } from './style/slotSources'

/**
 * Events after which a network's slot mappings may differ. `style:assigned`
 * replaces `style:switched` in API types beta.6; both are listened to.
 */
const STYLE_EVENTS = ['style:changed', 'style:switched', 'style:assigned'] as const

let detach: (() => void) | null = null

export const EnhancedGraphicsApp: CyAppWithLifecycle = {
  id,
  name: displayName,
  description,
  version,
  apiVersion: '1.0',

  mount(context: AppContext): void {
    const { nodeGraphics, visualStyle } = context.apis
    // Hosts that can draw past the node say so; older ones get one clipped image.
    const features: readonly string[] = (nodeGraphics as { features?: readonly string[] }).features ?? []
    const layered = features.includes('layers') && features.includes('overflow')
    const renderer = createRenderer(visualStyle as unknown as StyleReader, { layered })

    // The published API types (beta.5) predate layer arrays; a host that
    // reports the 'layers' feature accepts them.
    const result = nodeGraphics.setRenderHook(
      renderer.hook as unknown as Parameters<typeof nodeGraphics.setRenderHook>[0],
    )
    if (!result.success) {
      console.error('[enhancedGraphics] could not register the render hook', result.error)
      return
    }

    // Style edits don't re-run the hook on their own (table edits do), so
    // drop the cached mappings and ask for a redraw. The host merges refresh
    // calls made in the same tick, and skips nodes whose image is unchanged.
    const onStyleEvent = (e: Event) => {
      const networkId = (e as CustomEvent<{ networkId?: string }>).detail?.networkId
      renderer.invalidate(networkId)
      nodeGraphics.refresh(networkId)
    }
    const onNetworkDeleted = (e: Event) => {
      renderer.invalidate((e as CustomEvent<{ networkId?: string }>).detail?.networkId)
    }

    STYLE_EVENTS.forEach((name) => window.addEventListener(name, onStyleEvent))
    window.addEventListener('network:deleted', onNetworkDeleted)
    detach = () => {
      STYLE_EVENTS.forEach((name) => window.removeEventListener(name, onStyleEvent))
      window.removeEventListener('network:deleted', onNetworkDeleted)
    }
  },

  // The hook and its images are removed by the host when the app is disabled.
  unmount(): void {
    detach?.()
    detach = null
  },
}
