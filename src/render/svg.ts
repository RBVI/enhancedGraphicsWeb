// Small SVG-building helpers shared by the renderers.

import { toCssColor, type Rgba } from '../color/colors'

/** A node's drawing box in model units. */
export interface Box {
  readonly width: number
  readonly height: number
}

/** An axis-aligned rectangle, node-centered. */
export interface Rect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** The node's box as a node-centered rectangle. */
export const boxRect = (box: Box): Rect => ({
  x: -box.width / 2,
  y: -box.height / 2,
  width: box.width,
  height: box.height,
})

/** Collects the bounds of everything a renderer draws. */
export class Extent {
  private x0 = Infinity
  private y0 = Infinity
  private x1 = -Infinity
  private y1 = -Infinity

  /** Add a rectangle, optionally grown on every side (for strokes). */
  add(r: Rect | null | undefined, grow = 0): this {
    if (r == null) return this
    this.x0 = Math.min(this.x0, r.x - grow)
    this.y0 = Math.min(this.y0, r.y - grow)
    this.x1 = Math.max(this.x1, r.x + r.width + grow)
    this.y1 = Math.max(this.y1, r.y + r.height + grow)
    return this
  }

  addPoint(x: number, y: number, grow = 0): this {
    return this.add({ x, y, width: 0, height: 0 }, grow)
  }

  get(): Rect | null {
    return this.x0 > this.x1 ? null : { x: this.x0, y: this.y0, width: this.x1 - this.x0, height: this.y1 - this.y0 }
  }
}

/**
 * One rendered graphic: optional <defs> content plus the drawing itself.
 *
 * `extent` is how far the drawing reaches, node-centered; omitted means the
 * node box. `clip` says whether desktop draws it clipped to the node's shape
 * (gradients) or whole (charts and labels).
 */
export interface Fragment {
  readonly defs?: string
  readonly body: string
  readonly extent?: Rect | null
  readonly clip?: 'node' | 'none'
  /** The custom graphics slot (1-9) it was drawn for. */
  readonly slot?: number
}

/** Fixed precision keeps output stable, so the host can skip unchanged images. */
export const num = (v: number): string => {
  const r = Math.round(v * 1000) / 1000
  return Object.is(r, -0) ? '0' : String(r)
}

export const escapeXml = (s: string): string =>
  s.replace(/[<>&"']/g, (c) =>
    c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '&' ? '&amp;' : c === '"' ? '&quot;' : '&apos;',
  )

/** fill/stroke attributes, with a separate opacity for translucent colors. */
export const paint = (attr: 'fill' | 'stroke' | 'stop-color', c: Rgba): string => {
  if (c.a === 255) return `${attr}="${toCssColor(c)}"`
  const opacityAttr = attr === 'stop-color' ? 'stop-opacity' : `${attr}-opacity`
  return `${attr}="rgb(${c.r},${c.g},${c.b})" ${opacityAttr}="${num(c.a / 255)}"`
}
