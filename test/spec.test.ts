import { describe, expect, it } from 'vitest'

import { parseNumberList, parsePoint, parseStopList, parseStringList } from '../src/spec/args'
import { readChartData, readChartOptions } from '../src/spec/chartData'
import { parseArgs, parseSpec } from '../src/spec/parseSpec'

describe('parseSpec', () => {
  it('reads the type prefix and quoted arguments', () => {
    const spec = parseSpec('barchart: attributelist="a,b,c" colorlist="red,blue,green" showlabels=false')
    expect(spec?.type).toBe('barchart')
    expect(spec?.args.get('attributelist')).toBe('a,b,c')
    expect(spec?.args.get('colorlist')).toBe('red,blue,green')
    expect(spec?.args.get('showlabels')).toBe('false')
  })

  it('accepts any case and spacing around the prefix', () => {
    expect(parseSpec('  LinGrad :start="0,0"')?.type).toBe('lingrad')
  })

  it('rejects strings that are not enhancedGraphics specs', () => {
    expect(parseSpec('https://example.org/a.png')).toBeNull()
    expect(parseSpec('notachart: a=b')).toBeNull()
    expect(parseSpec('plain text')).toBeNull()
    expect(parseSpec(42)).toBeNull()
    expect(parseSpec(undefined)).toBeNull()
  })

  it('keeps unquoted lists whole and handles escapes in quotes', () => {
    const args = parseArgs('colorlist=red,blue labellist="say \\"hi\\",a\\,b" x = 3')
    expect(args.get('colorlist')).toBe('red,blue')
    expect(args.get('labellist')).toBe('say "hi",a\\,b')
    expect(args.get('x')).toBe('3')
  })

  it('lowercases argument names', () => {
    expect(parseArgs('AttributeList="a"').get('attributelist')).toBe('a')
  })

  it('ignores stray tokens without a value', () => {
    const args = parseArgs('dangling key="v" =oops')
    expect([...args.entries()]).toEqual([['key', 'v']])
  })
})

describe('argument helpers', () => {
  it('splits string lists on unescaped commas', () => {
    expect(parseStringList('a,b\\,c,d')).toEqual(['a', 'b,c', 'd'])
    expect(parseStringList('')).toEqual([])
  })

  it('parses number lists strictly', () => {
    expect(parseNumberList('1,2.5,-3')).toEqual([1, 2.5, -3])
    expect(parseNumberList('1,x')).toBeNull()
  })

  it('parses points', () => {
    expect(parsePoint('0.5, 1')).toEqual({ x: 0.5, y: 1 })
    expect(parsePoint('1')).toBeNull()
  })

  it('parses stop lists with and without alpha, skipping bad stops', () => {
    expect(parseStopList('255,0,0,0|0,0,255,128,1|bad')).toEqual([
      { color: { r: 255, g: 0, b: 0, a: 255 }, offset: 0 },
      { color: { r: 0, g: 0, b: 255, a: 128 }, offset: 1 },
    ])
  })
})

describe('chart data', () => {
  const opts = (s: string) => readChartOptions(parseSpec(s)!.args)

  it('reads one value per listed column; empty or missing cells are null', () => {
    const o = opts('barchart: attributelist="a,missing,b,c"')
    expect(readChartData(o, { a: 1, b: '2.5', c: null }).values).toEqual([1, null, 2.5, null])
  })

  it('reads every value from a single list column', () => {
    expect(readChartData(opts('barchart: attributelist="xs"'), { xs: [1, 2, 3] }).values).toEqual([1, 2, 3])
  })

  it('normalizes into -1..1 around zero when a range is given', () => {
    const o = opts('barchart: attributelist="a,b,c" range="-2,4"')
    expect(readChartData(o, { a: -1, b: 2, c: 10 }).values).toEqual([-0.5, 0.5, 1])
  })

  it('uses valuelist when there is no attributelist', () => {
    expect(readChartData(opts('barchart: valuelist="1,2"'), {}).values).toEqual([1, 2])
  })

  it('labels with the column names unless told otherwise', () => {
    expect(readChartData(opts('barchart: attributelist="a,b"'), {}).labels).toEqual(['a', 'b'])
    expect(readChartData(opts('barchart: attributelist="a,b" labellist="x,y"'), {}).labels).toEqual(['x', 'y'])
    expect(readChartData(opts('barchart: attributelist="a,b" showlabels=false'), {}).labels).toBeNull()
    expect(readChartData(opts('barchart: valuelist="1,2"'), {}).labels).toBeNull()
  })

  it('treats normalize=false as already normalized, like desktop', () => {
    expect(opts('barchart: normalize=false').normalized).toBe(true)
    expect(opts('barchart: normalize=true').normalized).toBe(false)
  })

  it('reads ybase keywords', () => {
    expect(opts('barchart: ybase=bottom').ybase).toBe(1)
    expect(opts('barchart: ybase=top').ybase).toBe(0)
    expect(opts('barchart: ybase=0.25').ybase).toBe(0.25)
  })

  it('reads font arguments', () => {
    expect(opts('barchart: labelfont=Serif labelsize=12 labelstyle=bolditalic').font).toEqual({
      family: 'Serif',
      size: 12,
      bold: true,
      italic: true,
    })
  })
})

describe('escapes', () => {
  it('turns \\n in quoted values into a newline', () => {
    expect(parseArgs('label="a\\nb"').get('label')).toBe('a\nb')
  })
})
