// Argument value helpers, ported from AbstractChartCustomGraphics and
// AbstractEnhancedCustomGraphics.

import type { Rgba } from '../color/colors'

/** Java Double.parseDouble, roughly: a finite number or NaN. */
export const parseNumber = (s: string | undefined): number => {
  if (s === undefined) return NaN
  const t = s.trim()
  if (t === '') return NaN
  const v = Number(t)
  return Number.isFinite(v) ? v : NaN
}

/** Java Boolean.parseBoolean: only "true", in any case, is true. */
export const parseBoolean = (s: string | undefined): boolean =>
  s !== undefined && s.trim().toLowerCase() === 'true'

/** Split on commas not preceded by a backslash, then drop the escapes. */
export const parseStringList = (s: string | undefined): string[] => {
  if (s === undefined || s.length === 0) return []
  return s.split(/(?<!\\),/).map((part) => part.replace(/\\(.)/g, '$1'))
}

/** A list of numbers, or null if any entry is not a number. */
export const parseNumberList = (s: string | undefined): number[] | null => {
  if (s === undefined) return null
  const values = s.split(',').map(parseNumber)
  return values.some(Number.isNaN) ? null : values
}

export interface Point {
  readonly x: number
  readonly y: number
}

/** "x,y", or null. */
export const parsePoint = (s: string | undefined): Point | null => {
  if (s === undefined || s.length === 0) return null
  const parts = s.split(',')
  if (parts.length !== 2) return null
  const x = parseNumber(parts[0])
  const y = parseNumber(parts[1])
  return Number.isNaN(x) || Number.isNaN(y) ? null : { x, y }
}

export interface GradientStop {
  readonly color: Rgba
  /** 0..1 */
  readonly offset: number
}

/**
 * A gradient stop list, `r,g,b,a,stop|r,g,b,a,stop|...` (alpha optional).
 * Malformed stops are skipped, as on desktop.
 */
export const parseStopList = (s: string | undefined): GradientStop[] => {
  if (s === undefined || s.length === 0) return []
  const stops: GradientStop[] = []
  for (const token of s.split('|')) {
    const c = token.split(',').map(parseNumber)
    if ((c.length !== 4 && c.length !== 5) || c.some(Number.isNaN)) continue
    const [r, g, b] = c
    const a = c.length === 5 ? c[3] : 255
    const offset = c[c.length - 1]
    stops.push({ color: { r, g, b, a }, offset })
  }
  return stops
}
