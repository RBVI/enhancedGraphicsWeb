// Common chart arguments and data lookup, ported from
// AbstractChartCustomGraphics.populateValues and getDataFromAttributes.

import { BLACK, normalizeValue, parseColor, type Rgba } from '../color/colors'
import { DEFAULT_FONT, type FontSpec } from '../render/text'
import { parseBoolean, parseNumber, parseNumberList, parseStringList } from './args'

/** A node's table row, as the render hook receives it. */
export type Row = Readonly<Record<string, unknown>>

export interface ChartOptions {
  /** From valuelist (normalized if a range was given). */
  readonly values: (number | null)[] | null
  readonly attributes: string[] | null
  /**
   * Labels from labellist; [] when none were given (charts then label with the
   * attribute names); null when showlabels=false.
   */
  readonly labels: string[] | null
  readonly rangeMin: number
  readonly rangeMax: number
  /** Values are already in -1..1: a range was given, or normalize=false. */
  readonly normalized: boolean
  readonly borderWidth: number
  readonly borderColor: Rgba
  readonly scale: number
  /** Where zero sits, from 0 (top) to 1 (bottom). */
  readonly ybase: number
  readonly font: FontSpec
  readonly labelColor: Rgba
  /** Wrap width for labels; unlimited by default. */
  readonly labelWidth: number
  readonly labelSpacing: number
  readonly showYAxis: boolean
}

export const readFont = (args: ReadonlyMap<string, string>): FontSpec => {
  const size = parseInt(args.get('labelsize') ?? '', 10)
  const style = (args.get('labelstyle') ?? '').toLowerCase()
  return {
    family: args.get('labelfont') ?? DEFAULT_FONT.family,
    size: Number.isNaN(size) || size <= 0 ? DEFAULT_FONT.size : size,
    bold: style === 'bold' || style === 'bolditalic',
    italic: style === 'italics' || style === 'bolditalic',
  }
}

const numberOr = (s: string | undefined, fallback: number): number => {
  const v = parseNumber(s)
  return Number.isNaN(v) ? fallback : v
}

export const readChartOptions = (args: ReadonlyMap<string, string>): ChartOptions => {
  let rangeMin = 0
  let rangeMax = 0
  const range = args.get('range')
  if (range !== undefined) {
    const parts = range.split(',')
    if (parts.length === 2) {
      rangeMin = parseNumber(parts[0])
      rangeMax = parseNumber(parts[1])
      if (Number.isNaN(rangeMin) || Number.isNaN(rangeMax)) rangeMin = rangeMax = 0
    }
  }
  const hasRange = rangeMin !== 0 || rangeMax !== 0

  // Desktop's odd-looking inversion: "normalize=false" means the values are
  // already normalized, so do not normalize them again.
  let normalized = args.has('normalize') ? !parseBoolean(args.get('normalize')) : false

  let values: (number | null)[] | null = parseNumberList(args.get('valuelist'))
  if (values !== null && hasRange) {
    values = values.map((v) => (v === null ? v : normalizeValue(v, rangeMin, rangeMax)))
    normalized = true
  }

  const showLabels = args.has('showlabels') ? parseBoolean(args.get('showlabels')) : true
  const attributes = args.has('attributelist') ? parseStringList(args.get('attributelist')) : null

  return {
    values,
    attributes: attributes !== null && attributes.length > 0 ? attributes : null,
    labels: showLabels ? parseStringList(args.get('labellist')) : null,
    rangeMin,
    rangeMax,
    normalized,
    borderWidth: numberOr(args.get('borderwidth'), 0.1),
    borderColor: parseColor(args.get('bordercolor')) ?? BLACK,
    scale: numberOr(args.get('scale'), 1),
    ybase: readYBase(args.get('ybase')),
    font: readFont(args),
    labelColor: parseColor(args.get('labelcolor')) ?? BLACK,
    labelWidth: numberOr(args.get('labelwidth'), Infinity),
    labelSpacing: numberOr(args.get('labelspacing'), 1),
    showYAxis: parseBoolean(args.get('showyaxis')),
  }
}

const readYBase = (s: string | undefined): number => {
  if (s === undefined) return 0.5
  switch (s.toLowerCase()) {
    case 'bottom': return 1
    case 'top': return 0
    case 'middle': return 0.5
  }
  return numberOr(s, 0.5)
}

const toNumber = (v: unknown): number | null => {
  if (typeof v === 'number') return v
  if (typeof v === 'string') return parseNumber(v)
  return null
}

/**
 * Values from a list of columns: a single list column supplies every value,
 * otherwise each column supplies one. Cytoscape Web leaves empty cells out of
 * the row, so a missing column reads as an empty value (null), which is what
 * desktop gets for an empty cell.
 */
export const readColumns = (row: Row, columns: readonly string[]): (number | null)[] => {
  const first = row[columns[0]]
  if (columns.length === 1 && Array.isArray(first)) return first.map(toNumber)
  if (columns.length === 1 && first === undefined) return []
  return columns.map((c) => toNumber(row[c]))
}

/** True when the chart's single attribute is a list column. */
export const isSingleListColumn = (row: Row, columns: readonly string[] | null): boolean =>
  columns !== null && columns.length === 1 && Array.isArray(row[columns[0]])

export interface ChartData {
  readonly values: (number | null)[]
  /** One per value, or null for no labels. */
  readonly labels: string[] | null
}

/**
 * The chart's values and labels for one node. Without a labellist, charts
 * driven by columns are labeled with the column names, as on desktop.
 */
export const readChartData = (opts: ChartOptions, row: Row): ChartData => {
  if (opts.attributes === null) {
    const labels = opts.labels !== null && opts.labels.length > 0 ? opts.labels : null
    return { values: opts.values ?? [], labels }
  }
  let values = readColumns(row, opts.attributes)
  if (opts.rangeMin !== 0 || opts.rangeMax !== 0) {
    values = values.map((v) => (v === null ? v : normalizeValue(v, opts.rangeMin, opts.rangeMax)))
  }
  let labels: string[] | null = opts.labels
  if (labels !== null && labels.length === 0) labels = [...opts.attributes]
  return { values, labels }
}

/** Whether readChartData normalized the values it returned. */
export const valuesAreNormalized = (opts: ChartOptions): boolean =>
  opts.normalized || opts.rangeMin !== 0 || opts.rangeMax !== 0

/** A cell's value as label text, formatted like Java's toString. */
export const cellText = (v: unknown): string | null => {
  if (v === null || v === undefined) return null
  if (Array.isArray(v)) return `[${v.map((x) => cellText(x) ?? 'null').join(', ')}]`
  return String(v)
}
