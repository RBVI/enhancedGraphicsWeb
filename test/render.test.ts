import { beforeAll, describe, expect, it } from 'vitest'

import { createRenderer } from '../src/hook'
import { arcTo, ellipsePoint, sliceLabelAlignment } from '../src/render/arcs'
import { renderBarChart } from '../src/render/barChart'
import { renderCircosChart } from '../src/render/circosChart'
import { renderLinearGradient, renderRadialGradient } from '../src/render/gradients'
import { renderHeatStrip } from '../src/render/heatStrip'
import { renderLabel } from '../src/render/labelGraphic'
import { renderLineChart, renderStripeChart } from '../src/render/lineAndStripe'
import { renderPieChart } from '../src/render/pieChart'
import { placeSlot, renderNodeLayers, renderNodeSvg } from '../src/render/renderNode'
import { estimateMetrics, setTextMeasurer } from '../src/render/text'
import { parseSpec } from '../src/spec/parseSpec'
import type { StyleReader } from '../src/style/slotSources'

beforeAll(() => setTextMeasurer(estimateMetrics))

const args = (s: string) => parseSpec(s)!.args
const box = { width: 100, height: 50 }
const count = (s: string, needle: string) => s.split(needle).length - 1

const rects = (svg: string) =>
  [...svg.matchAll(/<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g)].map((m) =>
    m.slice(1).map(Number),
  )
const texts = (svg: string) => [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((m) => m[1])

describe('barchart', () => {
  it('places bars with desktop geometry, centered on the node', () => {
    const f = renderBarChart(args('barchart: valuelist="1,-1" colorlist="red,blue"'), {}, box)
    // Default border 0.1, zero line at the node's middle.
    expect(rects(f!.body)).toEqual([
      [-50, -25.1, 49.9, 25.025],
      [0, -0.025, 49.9, 24.9],
    ])
    expect(f!.body).toContain('fill="rgb(255,0,0)"')
    expect(f!.body).toContain('fill="rgb(0,0,255)"')
  })

  it('draws positive bars from the bottom with ybase=bottom', () => {
    const f = renderBarChart(args('barchart: valuelist="2,1" ybase=bottom borderwidth=0'), {}, box)
    expect(rects(f!.body)).toEqual([
      [-50, -25, 50, 50],
      [0, 0, 50, 25],
    ])
  })

  it('labels bars with column names, rotated 70 degrees under the chart', () => {
    const f = renderBarChart(args('barchart: attributelist="a,b"'), { a: 1, b: 2 }, box)
    expect(texts(f!.body)).toEqual(['a', 'b'])
    expect(f!.body).toContain('rotate(70 ')
    const quiet = renderBarChart(args('barchart: attributelist="a,b" showlabels=false'), { a: 1, b: 2 }, box)
    expect(texts(quiet!.body)).toEqual([])
  })

  it('adds y-axis labels with showyaxis', () => {
    const f = renderBarChart(args('barchart: valuelist="-1,3" showyaxis=true'), {}, box)
    expect(texts(f!.body)).toEqual(['-1.0', '3.0', '0.0'])
    const ranged = renderBarChart(args('barchart: valuelist="1" range="-4,4" showyaxis=true'), {}, box)
    expect(texts(ranged!.body)).toEqual(['-4.0', '4.0', '0.0'])
  })

  it('skips empty cells and draws nothing when there is no data', () => {
    const f = renderBarChart(args('barchart: attributelist="a,b" showlabels=false'), { b: 3 }, box)
    expect(rects(f!.body)).toHaveLength(1)
    expect(renderBarChart(args('barchart: attributelist="a"'), {}, box)).toBeNull()
  })

  it('gives up on colors it cannot parse, or labels that do not match', () => {
    expect(renderBarChart(args('barchart: valuelist="1" colorlist="nope"'), {}, box)).toBeNull()
    expect(renderBarChart(args('barchart: valuelist="1,2" labellist="x"'), {}, box)).toBeNull()
  })
})

describe('gradients', () => {
  it('scales lingrad endpoints to the node box', () => {
    const f = renderLinearGradient(
      args('lingrad: start="0,0" end="1,1" stoplist="255,0,0,0|0,0,255,128,1"'),
      box,
      'g',
    )
    expect(f!.defs).toContain('x1="-50" y1="-25" x2="50" y2="25"')
    expect(f!.defs).toContain('<stop offset="1" stop-color="rgb(0,0,255)" stop-opacity="0.502"/>')
    expect(f!.body).toContain('fill="url(#g)"')
  })

  it('sizes the radgrad radius from the smaller side', () => {
    const f = renderRadialGradient(args('radgrad: center="0.5,0.5" radius=0.5 stoplist="0,0,0,0|255,255,255,1"'), box, 'g')
    expect(f!.defs).toContain('cx="0" cy="0" r="25"')
  })

  it('needs a stop list', () => {
    expect(renderLinearGradient(args('lingrad: start="0,0"'), box, 'g')).toBeNull()
  })
})

describe('piechart', () => {
  it('draws one slice per value, sized by share, filling the node box', () => {
    const f = renderPieChart(args('piechart: valuelist="1,1,2" colorlist="red,green,blue"'), {}, box)
    const paths = [...f!.body.matchAll(/d="([^"]+)"/g)].map((m) => m[1])
    expect(paths).toEqual([
      'M 0 0 L 50 0 A 50 25 0 0 0 0 -25 Z', // 0..90
      'M 0 0 L 0 -25 A 50 25 0 0 0 -50 0 Z', // 90..180
      'M 0 0 L -50 0 A 50 25 0 0 0 50 0 Z', // 180..360
    ])
  })

  it('goes the other way with arcdirection=cw', () => {
    const f = renderPieChart(args('piechart: valuelist="1,3" arcdirection=cw'), {}, box)
    expect(f!.body).toContain('M 0 0 L 50 0 A 50 25 0 0 1 0 25 Z')
  })

  it('labels slices with column names and leader lines, but not a single list column', () => {
    const f = renderPieChart(args('piechart: attributelist="a,b"'), { a: 1, b: 1 }, box)
    expect(texts(f!.body)).toEqual(['a', 'b'])
    expect(count(f!.body, '<line ')).toBe(2)
    const list = renderPieChart(args('piechart: attributelist="xs"'), { xs: [1, 2, 3] }, box)
    expect(texts(list!.body)).toEqual([])
    expect(count(list!.body, '<path ')).toBe(3)
  })

  it('skips empty slices', () => {
    const f = renderPieChart(args('piechart: valuelist="0,1"'), {}, box)
    expect(count(f!.body, '<path ')).toBe(1)
  })

  it('colors by column when both valuelist and attributelist are given', () => {
    const f = renderPieChart(
      args('piechart: valuelist="1,1" attributelist="x,y" colorlist="up:red,down:blue;up:green,down:black" showlabels=false'),
      { x: 2, y: -1 },
      box,
    )
    expect(f!.body).toContain('fill="rgb(255,0,0)"')
    expect(f!.body).toContain('fill="rgb(0,0,0)"')
  })
})

describe('linechart', () => {
  it('spans the node from the lowest to the highest value', () => {
    const f = renderLineChart(args('linechart: valuelist="0,1" colorlist="red"'), {}, box)
    expect(f!.body).toBe('<line x1="-50" y1="25" x2="50" y2="-24" stroke="rgb(255,0,0)" stroke-width="1.5"/>')
  })

  it('colors segments by direction with up/down colors', () => {
    const f = renderLineChart(args('linechart: valuelist="0,2,1" colorlist="up:red,down:blue" linewidth=3'), {}, box)
    expect(f!.body).toContain('stroke="rgb(255,0,0)" stroke-width="3"')
    expect(f!.body).toContain('stroke="rgb(0,0,255)" stroke-width="3"')
  })

  it('needs two points with values', () => {
    expect(renderLineChart(args('linechart: valuelist="1"'), {}, box)).toBeNull()
    expect(renderLineChart(args('linechart: attributelist="a,b"'), { a: 1 }, box)).toBeNull()
  })
})

describe('stripechart', () => {
  it('draws equal vertical stripes', () => {
    const f = renderStripeChart(args('stripechart: colorlist="red,green,blue"'), box)
    expect(rects(f!.body).map((r) => r[0])).toEqual([-50, -16.667, 16.667])
    expect(renderStripeChart(args('stripechart: colorlist="contrasting"'), box)).toBeNull()
  })
})

describe('heatstripchart', () => {
  it('fills bars from one bottom-to-top gradient', () => {
    const f = renderHeatStrip(args('heatstripchart: valuelist="1,-1" showlabels=false'), {}, box, 'h')
    expect(f!.defs).toContain('x1="0" y1="25" x2="0" y2="-25"')
    expect(f!.defs).toContain('stop-color="rgb(0,255,255)"') // down: cyan
    expect(f!.defs).toContain('stop-color="rgb(255,255,0)"') // up: yellow
    expect(count(f!.body, 'fill="url(#h)"')).toBe(2)
  })

  it('takes named gradients and up/down colors', () => {
    const named = renderHeatStrip(args('heatstripchart: valuelist="1" colorlist="redgreen"'), {}, box, 'h')
    expect(count(named!.defs!, '<stop ')).toBe(2)
    const updown = renderHeatStrip(args('heatstripchart: valuelist="1" colorlist="up:red,down:blue,zero:white"'), {}, box, 'h')
    expect(updown!.defs).toContain('offset="0.5" stop-color="rgb(255,255,255)"')
  })
})

describe('label', () => {
  it('draws literal text or a column value', () => {
    expect(texts(renderLabel(args('label: label="Hello"'), {}, box, 'l')!.body)).toEqual(['Hello'])
    expect(texts(renderLabel(args('label: attribute="gene"'), { gene: 'TP53' }, box, 'l')!.body)).toEqual(['TP53'])
    expect(renderLabel(args('label: attribute="gene"'), {}, box, 'l')).toBeNull()
  })

  it('centers the text on the node by default', () => {
    const f = renderLabel(args('label: label="ab" labelsize=10'), {}, box, 'l')
    // Estimated width 11 and height 7.2, centered on (0,0).
    expect(f!.body).toContain('translate(-5.5 -3.6)')
  })

  it('positions with compass points and anchors', () => {
    const f = renderLabel(args('label: label="ab" labelsize=10 position=north anchor=south'), {}, box, 'l')
    // North edge at y=-25; anchor south lifts it by half its height.
    expect(f!.body).toContain('translate(-5.5 -32.2)')
  })

  it('wraps to labelwidth and breaks on \\n', () => {
    expect(texts(renderLabel(args('label: label="abcdef" labelsize=10 labelwidth=12'), {}, box, 'l')!.body)).toEqual(['ab', 'cd', 'ef'])
    expect(texts(renderLabel(args('label: label="a\\nb"'), {}, box, 'l')!.body)).toEqual(['a', 'b'])
  })

  it('draws background, outline and drop shadow', () => {
    const f = renderLabel(
      args('label: label="x" background=true bgColor=red outline=true outlineColor=white outlineWidth=4 dropShadow=true'),
      {},
      box,
      'l',
    )
    expect(f!.body).toContain('<rect ')
    expect(f!.body).toContain('fill="rgb(255,0,0)" fill-opacity="0.49"') // opaque made translucent
    expect(f!.body).toContain('stroke="rgb(255,255,255)" stroke-width="1.6"')
    expect(f!.defs).toContain('feGaussianBlur')
    expect(count(f!.body, '<text ')).toBe(2)
  })
})

describe('circoschart', () => {
  it('draws one ring per column, from firstarc outward', () => {
    const f = renderCircosChart(
      args('circoschart: attributelist="r1,r2" colorlist="red,blue"'),
      { r1: [1, 1], r2: [1, 3] },
      box,
    )
    expect(count(f!.body, '<path ')).toBe(4)
    // First ring: 20%..30% of the width as diameters, so radii 10 and 15.
    expect(f!.body).toContain('M -10 0 A 10 5 0 0 1 10 0 L 15 0 A 15 7.5 0 0 0 -15 0 Z')
  })

  it('reads bracketed value lists as rings', () => {
    const f = renderCircosChart(args('circoschart: valuelist="[1,1],[1,1,1]"'), {}, box)
    expect(count(f!.body, '<path ')).toBe(5)
  })

  it('labels the outer ring only with a labellist, and circles with labelcircles', () => {
    const plain = renderCircosChart(args('circoschart: attributelist="r1"'), { r1: [1, 1] }, box)
    expect(texts(plain!.body)).toEqual([])
    const sliced = renderCircosChart(args('circoschart: valuelist="[1,1],[1,1]" labellist="p,q"'), {}, box)
    expect(texts(sliced!.body)).toEqual(['p', 'q'])
    const circles = renderCircosChart(
      args('circoschart: attributelist="r1,r2" labelcircles=west'),
      { r1: [1], r2: [1] },
      box,
    )
    expect(texts(circles!.body)).toEqual(['r2', 'r1'])
  })
})

describe('arcs', () => {
  it('measures angles counterclockwise from 3 o\'clock on screen', () => {
    const p = ellipsePoint(10, 5, 90)
    expect(p.x).toBeCloseTo(0)
    expect(p.y).toBeCloseTo(-5)
    expect(sliceLabelAlignment(0)).toBe('left')
    expect(sliceLabelAlignment(90)).toBe('center_bottom')
    expect(sliceLabelAlignment(180)).toBe('right')
    expect(sliceLabelAlignment(-90)).toBe('center_top')
  })

  it('splits a full turn in two', () => {
    expect(count(arcTo(10, 10, 0, 360), 'A ')).toBe(2)
  })
})

describe('renderNodeSvg', () => {
  it('stacks slots in slot order with unique gradient ids, centered on the node', () => {
    const svg = renderNodeSvg(
      [
        { slot: 2, spec: parseSpec('barchart: valuelist="1"')! },
        { slot: 1, spec: parseSpec('lingrad: stoplist="0,0,0,0|255,255,255,1"')! },
      ],
      {},
      box,
    )!
    // Node-centered coordinates: the viewBox is the node box around (0,0).
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -25 100 50"')).toBe(true)
    expect(svg.indexOf('url(#eg1)')).toBeLessThan(svg.indexOf('paint-order'))
  })

  it('draws every type and ignores clear', () => {
    const all = [
      'barchart: valuelist="1"',
      'piechart: valuelist="1,2"',
      'linechart: valuelist="1,2"',
      'stripechart: colorlist="red,blue"',
      'heatstripchart: valuelist="1"',
      'circoschart: valuelist="1,2"',
      'label: label="x"',
      'lingrad: stoplist="0,0,0,0|9,9,9,1"',
      'radgrad: stoplist="0,0,0,0|9,9,9,1"',
    ]
    for (const s of all) {
      expect(renderNodeSvg([{ slot: 1, spec: parseSpec(s)! }], {}, box), s).not.toBeNull()
    }
    expect(renderNodeSvg([{ slot: 1, spec: parseSpec('clear: x=1')! }], {}, box)).toBeNull()
  })

  it('returns null for an empty box or nothing drawable', () => {
    expect(renderNodeSvg([{ slot: 1, spec: parseSpec('barchart: valuelist="1"')! }], {}, { width: 0, height: 10 })).toBeNull()
    expect(renderNodeSvg([], {}, box)).toBeNull()
  })
})

describe('renderNodeLayers', () => {
  const layers = (specs: string[], row = {}) =>
    renderNodeLayers(specs.map((s, i) => ({ slot: i + 1, spec: parseSpec(s)! })), row, box)

  it('keeps a chart that fits inside the node to the node box, unclipped', () => {
    const [l] = layers(['stripechart: colorlist="red,blue"'])
    expect(l.clip).toBe('none')
    expect(l.overflow).toEqual({ top: 0, right: 0, bottom: 0, left: 0 })
    expect(l.svg).toContain('viewBox="-50 -25 100 50"')
  })

  it('makes room for what reaches past the node', () => {
    // A negative bar with ybase=bottom hangs below the node.
    const [l] = layers(['barchart: valuelist="2,-1" ybase=bottom showlabels=false'])
    expect(l.overflow.bottom).toBeGreaterThan(20)
    expect(l.overflow.top).toBeLessThan(1) // just the top bar's border
    const { top, right, bottom, left } = l.overflow
    expect(l.svg).toContain(
      `viewBox="${-50 - left} ${-25 - top} ${100 + left + right} ${50 + top + bottom}"`,
    )
  })

  it('makes room for a label placed off the node', () => {
    const [l] = layers(['label: label="x" position=north anchor=south labelsize=10'])
    expect(l.overflow.top).toBeGreaterThan(7)
  })

  it('clips gradients to the node shape, in their own layer', () => {
    const ls = layers([
      'lingrad: stoplist="0,0,0,0|9,9,9,1"',
      'barchart: valuelist="1"',
      'label: label="a"',
    ])
    expect(ls.map((l) => l.clip)).toEqual(['node', 'none'])
    // Each layer carries its lowest slot, for hosts stacking other apps' images.
    expect(ls.map((l) => l.order)).toEqual([1, 2])
    expect(ls[0].overflow).toEqual({ top: 0, right: 0, bottom: 0, left: 0 })
  })

  it('draws nothing for nothing', () => {
    expect(layers(['clear: x=1'])).toEqual([])
  })
})

describe('custom graphics position and size', () => {
  const pos = (graphics: string, entity: string, mx = 0, my = 0) => ({
    JUSTIFICATION: 'center',
    MARGIN_X: mx,
    MARGIN_Y: my,
    ENTITY_ANCHOR: entity,
    GRAPHICS_ANCHOR: graphics,
  })
  const slots = (first: { size: number; position: object }) =>
    [first, ...Array(8).fill({ size: 50, position: pos('C', 'C') })]

  it('fills the node less its border when locked to the node', () => {
    const p = placeSlot(1, 'barchart', { box, borderWidth: 4, layout: { fitted: true, slots: slots({ size: 20, position: pos('C', 'C') }) } })
    expect(p).toEqual({ box: { width: 96, height: 46 }, dx: 0, dy: 0 })
  })

  it('uses the Size square when not locked to the node', () => {
    const p = placeSlot(1, 'barchart', { box, layout: { fitted: false, slots: slots({ size: 20, position: pos('C', 'C') }) } })
    expect(p?.box).toEqual({ width: 20, height: 20 })
  })

  it('moves by desktop\'s anchor formula, plus margins', () => {
    // Graphics anchor N moves down by half the node; entity anchor S down by half the graphic.
    const p = placeSlot(1, 'piechart', {
      box,
      layout: { fitted: false, slots: slots({ size: 20, position: pos('N', 'S', 3, -1) }) },
    })
    expect(p).toEqual({ box: { width: 20, height: 20 }, dx: 3, dy: 25 + 10 - 1 })
    const ne = placeSlot(1, 'piechart', { box, layout: { fitted: false, slots: slots({ size: 20, position: pos('SW', 'NE') }) } })
    expect(ne).toMatchObject({ dx: 50 + 10, dy: -25 - 10 })
  })

  it('keeps gradients centered but sized', () => {
    const p = placeSlot(1, 'radgrad', { box, layout: { fitted: false, slots: slots({ size: 20, position: pos('N', 'S', 5, 5) }) } })
    expect(p).toEqual({ box: { width: 20, height: 20 }, dx: 0, dy: 0 })
  })

  it('fills the node on hosts that send no layout', () => {
    expect(placeSlot(3, 'barchart', { box })).toEqual({ box, dx: 0, dy: 0 })
  })

  it('draws a small, moved chart where the slot says, with room for it', () => {
    const [layer] = renderNodeLayers(
      [{ slot: 1, spec: parseSpec('piechart: valuelist="1,1" showlabels=false')! }],
      {},
      { box, layout: { fitted: false, slots: slots({ size: 20, position: pos('N', 'S') }) } },
    )
    // Moved down 35: the 20-unit pie spans y 25..45, past the node's bottom (25).
    expect(layer.svg).toContain('<g transform="translate(0 35)">')
    expect(layer.overflow.bottom).toBeCloseTo(20, 0)
    expect(layer.overflow.top).toBe(0)
  })
})

describe('render hook', () => {
  /** The single-image form of a hook result. */
  const one = (r: unknown) => r as { image: string; containment: string } | null
  const ok = <T,>(data: T) => ({ success: true as const, data })
  const style = (overrides: Partial<Record<string, { column?: string; def?: unknown; bypass?: Record<string, unknown> }>>): StyleReader => ({
    getMapping: (_n, vp) => {
      const column = overrides[vp]?.column
      return ok({ mapping: column ? { type: 'passthrough', attribute: column } : undefined })
    },
    getDefault: (_n, vp) => ok({ value: overrides[vp]?.def ?? { type: 'none', name: 'none', properties: {} } }),
    getBypasses: (_n, vp) => ok({ bypasses: overrides[vp]?.bypass ?? {} }),
  })

  it('draws the passthrough column, and leaves other nodes alone', () => {
    const { hook } = createRenderer(style({ nodeImageChart1: { column: 'eg' } }))
    const drawn = one(hook({
      networkId: 'n',
      nodeId: '1',
      attributes: { eg: 'barchart: attributelist="a"', a: 3 },
      width: 40,
      height: 40,
    }))
    expect(drawn?.image).toContain('<rect x=')
    expect(drawn?.containment).toBe('inside')
    expect(hook({ networkId: 'n', nodeId: '2', attributes: { eg: 'http://x/a.png' } })).toBeNull()
    expect(hook({ networkId: 'n', nodeId: '3', attributes: {} })).toBeNull()
  })

  it('prefers a bypass over the mapped column', () => {
    const { hook } = createRenderer(
      style({ nodeImageChart1: { column: 'eg', bypass: { '1': 'lingrad: stoplist="0,0,0,0|9,9,9,1"' } } }),
    )
    const drawn = one(hook({ networkId: 'n', nodeId: '1', attributes: { eg: 'barchart: valuelist="1"' } }))
    expect(drawn?.image).toContain('linearGradient')
    expect(drawn?.image).not.toContain('paint-order')
  })

  it('returns layers with clip and overflow when the host supports them', () => {
    const { hook } = createRenderer(style({ nodeImageChart1: { column: 'g' }, nodeImageChart2: { column: 'c' } }), {
      layered: true,
    })
    const out = hook({
      networkId: 'n',
      nodeId: '1',
      attributes: { g: 'radgrad: stoplist="0,0,0,0|9,9,9,1"', c: 'label: label="x" position=south anchor=north' },
      width: 40,
      height: 40,
    })
    expect(Array.isArray(out)).toBe(true)
    const [grad, label] = out as { clip?: string; overflow?: { bottom: number } }[]
    expect(grad.clip).toBe('node')
    expect(label.clip).toBe('none')
    expect(label.overflow!.bottom).toBeGreaterThan(0)
  })

  it('uses the layout and border width the host sends', () => {
    const { hook } = createRenderer(style({ nodeImageChart1: { column: 'c' } }), { layered: true })
    const out = hook({
      networkId: 'n',
      nodeId: '1',
      attributes: { c: 'stripechart: colorlist="red,blue"' },
      width: 100,
      height: 50,
      borderWidth: 10,
      customGraphics: {
        fitted: true,
        slots: Array(9).fill({ size: 50, position: { ENTITY_ANCHOR: 'C', GRAPHICS_ANCHOR: 'C' } }),
      },
    }) as { image: string }
    // Stripes span the node less its border: 90 wide, from x -45.
    expect(out.image).toContain('<rect x="-45" y="-20" width="45" height="40"')
  })

  it('reads the style again only after invalidate', () => {
    let column = 'first'
    let reads = 0
    const reader: StyleReader = {
      ...style({}),
      getMapping: () => {
        reads++
        return ok({ mapping: { type: 'passthrough', attribute: column } })
      },
    }
    const r = createRenderer(reader)
    const req = { networkId: 'n', nodeId: '1', attributes: { second: 'barchart: valuelist="1"' } }
    expect(r.hook(req)).toBeNull()
    expect(r.hook(req)).toBeNull()
    expect(reads).toBe(9) // one pass over the nine slots
    column = 'second'
    r.invalidate('n')
    expect(r.hook(req)).not.toBeNull()
  })

  it('never throws', () => {
    const broken: StyleReader = {
      ...style({}),
      getMapping: () => {
        throw new Error('boom')
      },
    }
    const { hook } = createRenderer(broken)
    expect(hook({ networkId: 'n', nodeId: '1', attributes: {} })).toBeNull()
  })
})
