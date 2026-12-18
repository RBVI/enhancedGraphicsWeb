// Color parsing and generation, ported from enhancedGraphics
// AbstractChartCustomGraphics (parseColor, convertInputToColor and the
// generate*Colors helpers). Channel values are 0-255, as in java.awt.Color.

import { COLOR_KEYWORDS } from './colorKeywords'

export interface Rgba {
  readonly r: number
  readonly g: number
  readonly b: number
  readonly a: number
}

export const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 255 }

const HEX_RE = /^#([A-Fa-f0-9]{8}|[A-Fa-f0-9]{6})$/

/** A hex (#rrggbb or #rrggbbaa) or X11 keyword color, or null if unknown. */
export const parseColor = (input: string | undefined | null): Rgba | null => {
  if (input == null) return null
  const s = input.trim()
  if (HEX_RE.test(s)) {
    return {
      r: parseInt(s.substring(1, 3), 16),
      g: parseInt(s.substring(3, 5), 16),
      b: parseInt(s.substring(5, 7), 16),
      a: s.length > 7 ? parseInt(s.substring(7, 9), 16) : 255,
    }
  }
  const code = Object.prototype.hasOwnProperty.call(COLOR_KEYWORDS, s)
    ? COLOR_KEYWORDS[s]
    : undefined
  if (code === undefined) return null
  return { r: (code >> 16) & 0xff, g: (code >> 8) & 0xff, b: code & 0xff, a: 255 }
}

/** Like desktop, one unknown color invalidates the whole list. */
export const parseColorList = (inputs: (string | undefined)[]): Rgba[] | null => {
  const colors: Rgba[] = []
  for (const s of inputs) {
    if (s == null) continue
    const c = parseColor(s)
    if (c === null) return null
    colors.push(c)
  }
  return colors
}

export const toCssColor = (c: Rgba): string =>
  c.a === 255 ? `rgb(${c.r},${c.g},${c.b})` : `rgba(${c.r},${c.g},${c.b},${round3(c.a / 255)})`

const round3 = (v: number): number => Math.round(v * 1000) / 1000

/** java.awt.Color.HSBtoRGB, so generated palettes match desktop exactly. */
export const hsbToRgb = (hue: number, saturation: number, brightness: number): Rgba => {
  let r = 0
  let g = 0
  let b = 0
  if (saturation === 0) {
    r = g = b = Math.trunc(brightness * 255 + 0.5)
  } else {
    const h = (hue - Math.floor(hue)) * 6
    const f = h - Math.floor(h)
    const p = brightness * (1 - saturation)
    const q = brightness * (1 - saturation * f)
    const t = brightness * (1 - saturation * (1 - f))
    const to255 = (v: number) => Math.trunc(v * 255 + 0.5)
    switch (Math.trunc(h)) {
      case 0: r = to255(brightness); g = to255(t); b = to255(p); break
      case 1: r = to255(q); g = to255(brightness); b = to255(p); break
      case 2: r = to255(p); g = to255(brightness); b = to255(t); break
      case 3: r = to255(p); g = to255(q); b = to255(brightness); break
      case 4: r = to255(t); g = to255(p); b = to255(brightness); break
      case 5: r = to255(brightness); g = to255(p); b = to255(q); break
    }
  }
  return { r, g, b, a: 255 }
}

export const generateRainbowColors = (n: number): Rgba[] =>
  Array.from({ length: n }, (_, i) => hsbToRgb(i / n, 1, 1))

export const generateModulatedRainbowColors = (n: number): Rgba[] =>
  Array.from({ length: n }, (_, i) => {
    const sat = Math.abs(Math.cos((8 * i) / (2 * Math.PI))) * 0.7 + 0.3
    const br = Math.abs(Math.sin(i / (2 * Math.PI) + Math.PI / 2)) * 0.7 + 0.3
    return hsbToRgb(i / n, sat, br)
  })

/** Rainbow, alternating sides of the color wheel. Desktop's default palette. */
export const generateContrastingColors = (n: number): Rgba[] =>
  Array.from({ length: n }, (_, i) =>
    hsbToRgb(i % 2 === 1 ? i / n + 0.5 : i / n, 1, 1),
  )

/**
 * Desktop seeds java.util.Random with the current second, so colors change
 * between redraws. Here the seed is fixed: every node gets the same palette and
 * the render hook's output stays stable, which the host relies on to skip
 * unchanged images.
 */
export const generateRandomColors = (n: number): Rgba[] => {
  let seed = 0x2f6b1d
  const next = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed % 255
  }
  return Array.from({ length: n }, () => ({ r: next(), g: next(), b: next(), a: 200 }))
}

/** Scaling context for up/down/zero colors. */
export interface ColorScale {
  readonly rangeMin: number
  readonly rangeMax: number
  /** True when values are already in -1..1 (a range was given, or normalize=false). */
  readonly normalized: boolean
}

const EPSILON = 1e-8

/**
 * Zero-centered normalization: zero stays zero and signs are preserved.
 * Unbalanced ranges inflate the smaller side, as on desktop.
 */
export const normalizeValue = (v: number, rangeMin: number, rangeMax: number): number => {
  if (Number.isNaN(v)) return v
  if (rangeMin === 0 && rangeMax === 0) return v
  const range = rangeMax - rangeMin
  if (v < rangeMin) v = rangeMin
  if (v > rangeMax) v = rangeMax
  if (rangeMin > 0 && rangeMax > 0) return (v - rangeMin) / range
  if (rangeMin < 0 && rangeMax < 0) return (v - rangeMax) / range
  if (v < 0 && rangeMin < 0) return -(v / rangeMin)
  if (v > 0 && rangeMax > 0) return v / rangeMax
  return 0
}

const scaleColor = (v: number, zero: Rgba, c: Rgba, scale: ColorScale): Rgba => {
  if (scale.rangeMin === 0 && scale.rangeMax === 0) return c
  if (v < 0 || v > 1) return c
  const mix = (a: number, b: number) => Math.trunc(a * v + b * (1 - v))
  return { r: mix(c.r, zero.r), g: mix(c.g, zero.g), b: mix(c.b, zero.b), a: mix(c.a, zero.a) }
}

const UP = 'up:'
const DOWN = 'down:'
const ZERO = 'zero:'
const MISSING = 'missing:'

const parseUpDownColors = (parts: string[]): [Rgba, Rgba, Rgba, Rgba] | null => {
  const names: (string | undefined)[] = [undefined, undefined, 'black', 'grey']
  for (const part of parts) {
    const lower = part.toLowerCase()
    if (lower.startsWith(UP)) names[0] = part.substring(UP.length)
    else if (lower.startsWith(DOWN)) names[1] = part.substring(DOWN.length)
    else if (lower.startsWith(ZERO)) names[2] = part.substring(ZERO.length)
    else if (lower.startsWith(MISSING)) names[3] = part.substring(MISSING.length)
  }
  const colors = names.map((n) => (n === undefined ? null : parseColor(n)))
  if (colors.some((c) => c === null)) return null
  return colors as [Rgba, Rgba, Rgba, Rgba]
}

/**
 * Turn a colorlist argument into one color per value. Accepts a keyword
 * (contrasting, rainbow, modulated, random), a comma-separated color list, or
 * up:/down:/zero:/missing: scaling colors. Returns null when it cannot be parsed.
 */
export const convertInputToColor = (
  input: string | undefined,
  values: readonly (number | null)[],
  scale: ColorScale,
): Rgba[] | null => {
  const n = values.length
  if (input === undefined) return generateContrastingColors(n)

  const parts = input.split(',')
  const first = parts[0].toLowerCase()
  const isScaled =
    (parts.length === 2 && (first.startsWith(UP) || first.startsWith(DOWN))) ||
    (parts.length === 3 && (first.startsWith(UP) || first.startsWith(DOWN) || first.startsWith(ZERO))) ||
    (parts.length === 4 &&
      (first.startsWith(UP) || first.startsWith(DOWN) || first.startsWith(ZERO) || first.startsWith(MISSING)))

  if (isScaled) {
    const colors = parseUpDownColors(parts)
    if (colors === null) return null
    const [up, down, zero, missing] = colors
    return values.map((v) => {
      if (v === null || Number.isNaN(v)) return missing
      const vn = scale.normalized ? v : normalizeValue(v, scale.rangeMin, scale.rangeMax)
      if (vn < -EPSILON) return scaleColor(-vn, zero, down, scale)
      if (vn > EPSILON) return scaleColor(vn, zero, up, scale)
      return zero
    })
  }
  if (parts.length > 1) return parseColorList(parts)

  switch (input.trim()) {
    case 'random': return generateRandomColors(n)
    case 'rainbow': return generateRainbowColors(n)
    case 'modulated': return generateModulatedRainbowColors(n)
    case 'contrasting': return generateContrastingColors(n)
    default: return parseColorList([input])
  }
}
