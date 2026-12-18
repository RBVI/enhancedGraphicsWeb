import { describe, expect, it } from 'vitest'

import {
  convertInputToColor,
  generateContrastingColors,
  hsbToRgb,
  normalizeValue,
  parseColor,
} from '../src/color/colors'

const rgb = (r: number, g: number, b: number, a = 255) => ({ r, g, b, a })
const unscaled = { rangeMin: 0, rangeMax: 0, normalized: false }

describe('parseColor', () => {
  it('reads hex with and without alpha', () => {
    expect(parseColor('#ff8000')).toEqual(rgb(255, 128, 0))
    expect(parseColor('#ff800080')).toEqual(rgb(255, 128, 0, 128))
  })

  it('reads X11 keywords, including numbered greys', () => {
    expect(parseColor('red')).toEqual(rgb(255, 0, 0))
    expect(parseColor('grey50')).toEqual(rgb(0x7f, 0x7f, 0x7f))
  })

  it('rejects unknown colors', () => {
    expect(parseColor('notacolor')).toBeNull()
    expect(parseColor('#12345')).toBeNull()
    expect(parseColor('toString')).toBeNull()
  })
})

describe('generated palettes', () => {
  it('matches java.awt.Color.HSBtoRGB', () => {
    expect(hsbToRgb(0, 1, 1)).toEqual(rgb(255, 0, 0))
    expect(hsbToRgb(1 / 3, 1, 1)).toEqual(rgb(0, 255, 0))
    expect(hsbToRgb(0.75, 1, 1)).toEqual(rgb(128, 0, 255))
    expect(hsbToRgb(0, 0, 0.5)).toEqual(rgb(128, 128, 128))
  })

  it('alternates sides of the wheel for contrasting colors', () => {
    expect(generateContrastingColors(4)).toEqual([
      rgb(255, 0, 0), // hue 0
      rgb(128, 0, 255), // hue 0.25 + 0.5
      rgb(0, 255, 255), // hue 0.5
      rgb(128, 255, 0), // hue 0.75 + 0.5, wrapping to 0.25
    ])
  })
})

describe('convertInputToColor', () => {
  it('defaults to contrasting colors', () => {
    expect(convertInputToColor(undefined, [1, 2], unscaled)).toEqual(generateContrastingColors(2))
  })

  it('reads color lists', () => {
    expect(convertInputToColor('red,#0000ff', [1, 2], unscaled)).toEqual([rgb(255, 0, 0), rgb(0, 0, 255)])
    expect(convertInputToColor('red,nope', [1, 2], unscaled)).toBeNull()
  })

  it('picks up and down colors by sign, without a range', () => {
    const colors = convertInputToColor('up:red,down:blue', [2, -1, 0, null], unscaled)
    expect(colors).toEqual([rgb(255, 0, 0), rgb(0, 0, 255), rgb(0, 0, 0), rgb(0xbe, 0xbe, 0xbe)])
  })

  it('blends toward zero:color in proportion when a range is given', () => {
    const colors = convertInputToColor('up:red,down:blue,zero:white', [0.5], {
      rangeMin: -1,
      rangeMax: 1,
      normalized: true,
    })
    expect(colors).toEqual([rgb(255, 127, 127)])
  })
})

describe('normalizeValue', () => {
  it('keeps zero at zero and clamps to the range', () => {
    expect(normalizeValue(0, -2, 4)).toBe(0)
    expect(normalizeValue(-1, -2, 4)).toBe(-0.5)
    expect(normalizeValue(8, -2, 4)).toBe(1)
  })

  it('maps an all-positive range onto 0..1', () => {
    expect(normalizeValue(15, 10, 20)).toBe(0.5)
  })
})
