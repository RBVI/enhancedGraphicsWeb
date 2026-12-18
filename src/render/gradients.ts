// lingrad and radgrad: a gradient filling the node.
// Ports of LinearGradientCustomGraphics/Layer and RadialGradientCustomGraphics/Layer.
//
// Desktop fills the node shape with the gradient. Here the gradient fills the
// node's box; the host clips background images to the node shape, which gives
// the same result. Coordinates are node-centered.

import { parseNumber, parsePoint, parseStopList, type GradientStop } from '../spec/args'
import { num, paint, type Box, type Fragment } from './svg'

export const stopsSvg = (stops: readonly GradientStop[]): string =>
  stops.map((s) => `<stop offset="${num(s.offset)}" ${paint('stop-color', s.color)}/>`).join('')

const boxRect = (box: Box, fill: string): string =>
  `<rect x="${num(-box.width / 2)}" y="${num(-box.height / 2)}" width="${num(box.width)}" ` +
  `height="${num(box.height)}" fill="${fill}"/>`

/** `lingrad: start="x,y" end="x,y" stoplist="r,g,b,a,stop|..."`, points in 0..1 of the node box. */
export const renderLinearGradient = (
  args: ReadonlyMap<string, string>,
  box: Box,
  id: string,
): Fragment | null => {
  const start = args.has('start') ? parsePoint(args.get('start')) : { x: 0, y: 0 }
  const end = args.has('end') ? parsePoint(args.get('end')) : { x: 1, y: 0 }
  const stops = parseStopList(args.get('stoplist'))
  if (start === null || end === null || stops.length === 0) return null

  const x0 = -box.width / 2
  const y0 = -box.height / 2
  return {
    defs:
      `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" ` +
      `x1="${num(x0 + start.x * box.width)}" y1="${num(y0 + start.y * box.height)}" ` +
      `x2="${num(x0 + end.x * box.width)}" y2="${num(y0 + end.y * box.height)}">${stopsSvg(stops)}</linearGradient>`,
    body: boxRect(box, `url(#${id})`),
    clip: 'node',
  }
}

/**
 * `radgrad: center="x,y" radius="r" stoplist="..."`. The center is in 0..1 of
 * the node box; the radius is a fraction of the node's smaller side.
 */
export const renderRadialGradient = (
  args: ReadonlyMap<string, string>,
  box: Box,
  id: string,
): Fragment | null => {
  const center = args.has('center') ? parsePoint(args.get('center')) : { x: 0.5, y: 0.5 }
  let radius = args.has('radius') ? parseNumber(args.get('radius')) : 1
  const stops = parseStopList(args.get('stoplist'))
  if (center === null || Number.isNaN(radius) || stops.length === 0) return null
  if (radius === 0) radius = 1

  return {
    defs:
      `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" ` +
      `cx="${num(-box.width / 2 + center.x * box.width)}" cy="${num(-box.height / 2 + center.y * box.height)}" ` +
      `r="${num(radius * Math.min(box.width, box.height))}">${stopsSvg(stops)}</radialGradient>`,
    body: boxRect(box, `url(#${id})`),
    clip: 'node',
  }
}
