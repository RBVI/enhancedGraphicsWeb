// Parse an enhancedGraphics spec string, `type: key="value" key=value ...`,
// as written in a node table column and passed through to a custom-graphics
// slot. Port of AbstractEnhancedCustomGraphics.parseInput.

/** Every prefix desktop enhancedGraphics registers. */
export const KNOWN_TYPES = [
  'barchart',
  'circoschart',
  'clear',
  'heatstripchart',
  'label',
  'lingrad',
  'linechart',
  'piechart',
  'radgrad',
  'stripechart',
] as const

export type SpecType = (typeof KNOWN_TYPES)[number]

export interface ParsedSpec {
  readonly type: SpecType
  /** Argument names lowercased; values verbatim (quotes removed). */
  readonly args: ReadonlyMap<string, string>
}

const PREFIX_RE = /^\s*([A-Za-z]+)\s*:/

const isKnownType = (t: string): t is SpecType =>
  (KNOWN_TYPES as readonly string[]).includes(t)

/** The parsed spec, or null when the string is not an enhancedGraphics spec. */
export const parseSpec = (raw: unknown): ParsedSpec | null => {
  if (typeof raw !== 'string') return null
  const m = PREFIX_RE.exec(raw)
  if (m === null) return null
  const type = m[1].toLowerCase()
  if (!isKnownType(type)) return null
  return { type, args: parseArgs(raw.substring(m[0].length)) }
}

const isSpace = (c: string) => c === ' ' || c === '\t' || c === '\n' || c === '\r'

/**
 * Tokenize `key=value` pairs. Values are either double-quoted (with `\"` and
 * `\\`, `\n` and `\t` escapes; other backslashes are kept so `\,` survives for list
 * splitting) or a bare run of non-space characters.
 *
 * Desktop's StreamTokenizer stops a bare value at characters such as `,` or
 * `#`, so `colorlist=red,blue` there yields just "red". This parser keeps the
 * whole run: every spec desktop accepts parses the same way here, and the
 * unquoted lists people often write also work.
 */
export const parseArgs = (input: string): Map<string, string> => {
  const args = new Map<string, string>()
  let i = 0
  const n = input.length

  const skipSpace = () => {
    while (i < n && isSpace(input[i])) i++
  }
  const readQuoted = (): string => {
    i++ // opening quote
    let out = ''
    while (i < n && input[i] !== '"') {
      const next = input[i + 1]
      if (input[i] === '\\' && i + 1 < n && (next === '"' || next === '\\' || next === 'n' || next === 't')) {
        out += next === 'n' ? '\n' : next === 't' ? '\t' : next
        i += 2
      } else {
        out += input[i++]
      }
    }
    i++ // closing quote, if any
    return out
  }
  const readBare = (stopAtEquals: boolean): string => {
    const start = i
    while (i < n && !isSpace(input[i]) && input[i] !== '"' && !(stopAtEquals && input[i] === '=')) i++
    return input.substring(start, i)
  }

  while (i < n) {
    skipSpace()
    if (i >= n) break
    const key = input[i] === '"' ? readQuoted() : readBare(true)
    skipSpace()
    if (input[i] !== '=') {
      if (key === '' && i < n) i++ // stray character: skip it
      continue
    }
    i++ // '='
    skipSpace()
    if (i >= n) break
    const value = input[i] === '"' ? readQuoted() : readBare(false)
    if (key !== '') args.set(key.toLowerCase(), value)
  }
  return args
}
