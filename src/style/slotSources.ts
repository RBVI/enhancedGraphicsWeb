// Find where each custom-graphics slot (nodeImageChart1..9) gets its
// enhancedGraphics spec: a passthrough mapping to a column, a default, or
// per-node bypasses.
//
// Core Cytoscape Web does not draw these strings: its passthrough mapper only
// accepts image URLs, and anything else falls back to the slot's default. So
// the style still holds the mapping exactly as desktop wrote it, and this
// reads it back.

import { parseSpec, type ParsedSpec } from '../spec/parseSpec'
import type { Row } from '../spec/chartData'
import type { SlotSpec } from '../render/renderNode'

export const SLOT_COUNT = 9

/** The slice of VisualStyleApi this needs; also what tests fake. */
export interface StyleReader {
  getMapping(networkId: string, vpName: string): ApiResultLike<{ mapping: MappingLike | undefined }>
  getDefault(networkId: string, vpName: string): ApiResultLike<{ value: unknown }>
  getBypasses(networkId: string, vpName: string): ApiResultLike<{ bypasses: Record<string, unknown> }>
}

export type ApiResultLike<T> = { success: true; data: T } | { success: false; error: unknown }

export interface MappingLike {
  readonly type: string
  readonly attribute: string
}

export interface SlotSource {
  readonly slot: number
  /** Column of a passthrough mapping, if any. */
  readonly column?: string
  readonly defaultSpec?: ParsedSpec
  readonly bypasses: ReadonlyMap<string, ParsedSpec>
}

/** Parsing is cached by string: most nodes share a handful of distinct specs. */
const parseCache = new Map<string, ParsedSpec | null>()
const PARSE_CACHE_LIMIT = 5000

export const parseCached = (raw: unknown): ParsedSpec | null => {
  if (typeof raw !== 'string') return null
  const hit = parseCache.get(raw)
  if (hit !== undefined) return hit
  const parsed = parseSpec(raw)
  if (parseCache.size >= PARSE_CACHE_LIMIT) parseCache.clear()
  parseCache.set(raw, parsed)
  return parsed
}

/**
 * Read every slot of a network's style. Slots with nothing that could hold an
 * enhancedGraphics spec are left out.
 */
export const readSlotSources = (style: StyleReader, networkId: string): SlotSource[] => {
  const sources: SlotSource[] = []
  for (let slot = 1; slot <= SLOT_COUNT; slot++) {
    const vpName = `nodeImageChart${slot}`

    const mapping = style.getMapping(networkId, vpName)
    const column =
      mapping.success && mapping.data.mapping?.type === 'passthrough'
        ? mapping.data.mapping.attribute
        : undefined

    const def = style.getDefault(networkId, vpName)
    const defaultSpec = def.success ? parseCached(def.data.value) ?? undefined : undefined

    const bypasses = new Map<string, ParsedSpec>()
    const byp = style.getBypasses(networkId, vpName)
    if (byp.success) {
      for (const [nodeId, value] of Object.entries(byp.data.bypasses)) {
        const spec = parseCached(value)
        if (spec !== null) bypasses.set(nodeId, spec)
      }
    }

    if (column !== undefined || defaultSpec !== undefined || bypasses.size > 0) {
      sources.push({ slot, column, defaultSpec, bypasses })
    }
  }
  return sources
}

/**
 * A node's spec per slot: its bypass, else the mapped column's value, else the
 * default. A mapped cell that is empty or not a spec falls back to the default,
 * as on desktop.
 */
export const specsForNode = (sources: readonly SlotSource[], nodeId: string, row: Row): SlotSpec[] => {
  const specs: SlotSpec[] = []
  for (const src of sources) {
    const spec =
      src.bypasses.get(nodeId) ??
      (src.column !== undefined ? parseCached(row[src.column]) : null) ??
      src.defaultSpec ??
      null
    if (spec !== null) specs.push({ slot: src.slot, spec })
  }
  return specs
}
