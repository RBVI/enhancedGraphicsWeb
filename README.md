# enhancedGraphics for Cytoscape Web

A Cytoscape Web app that draws Cytoscape Desktop
[enhancedGraphics](https://github.com/RBVI/enhancedGraphics) specs on nodes.

On desktop, a node table column holds strings such as
`barchart: attributelist="a,b,c" colorlist="red,green,blue"`, and the style
passes that column through to a custom-graphics property
(`NODE_CUSTOMGRAPHICS_1` to `_9`). This app reads the same mapping from the
Cytoscape Web style and draws each node's graphics as SVG through the host's
node-graphics render hook (`apis.nodeGraphics.setRenderHook`).

Nothing the app draws is written into the style, so networks keep desktop's
mapping unchanged and still open in Cytoscape Desktop with enhancedGraphics.

## Status

Every desktop type is ported: `barchart`, `circoschart`, `heatstripchart`,
`label`, `lingrad`, `linechart`, `piechart`, `radgrad` and `stripechart`,
with their labels. `clear` is accepted and draws nothing; desktop never
registers it either.

### Drawing past the node

Desktop draws charts and labels whole, even where they reach past the node
(axis labels, pie labels, bars below a `ybase=bottom` baseline, `label`s with
`position=north`), and clips only gradients to the node's shape.

On a host whose `nodeGraphics.features` include `layers` and `overflow` (the
`feat/node-graphics-overflow` branch of cytoscape-web, in review as
[cytoscape/cytoscape-web#1116](https://github.com/cytoscape/cytoscape-web/pull/1116)), the
app does the same: gradients go in a layer clipped to the node, and charts and
labels in an unclipped layer with just enough overflow to cover them.

On any other host it falls back to one image of the node box, clipped to the
node's shape, so everything past the node is cut off.

Spec sources: passthrough mappings on `nodeImageChart1`..`9`. Defaults and
bypasses are read too, but Cytoscape Web currently refuses to store a string in
a custom-graphics default or bypass, so in practice only mappings reach the app.

### Size and position

Each slot is sized and placed as on desktop. With "Lock Size to Node" on (the
default), a graphic is the node's box less its border; with it off, it is
its slot's Size (`nodeImageChartSizeN`) square. It then moves by its slot's
Position (`nodeImageChartPositionN`): anchors and margins, using desktop's
formula. Gradients stay centered but keep their size, as in Desktop 3.10.5.
`label` graphics place their text against the whole node, as desktop's do.

The host resolves these per node, including mapped values, and sends them
with each request when its `nodeGraphics.features` include
`customGraphicsLayout`. Other hosts get every graphic filling the node box.

## Differences from desktop

- Unquoted list values (`colorlist=red,blue`) are read whole; desktop reads only
  the first item. Everything desktop accepts parses the same way.
- When there are fewer colors than bars or slices, colors repeat; desktop
  draws nothing.
- `piechart` with only a `valuelist`, and `linechart`, work without a
  `colorlist` (contrasting colors); desktop draws nothing.
- `colorlist=random` uses a fixed seed, so colors are stable between redraws.
- Text is SVG text in the browser's fonts, measured with a canvas, rather than
  Java glyph outlines, so sizes and wrapping differ slightly. Java's logical
  fonts map to CSS: SansSerif/Dialog to sans-serif, Serif to serif,
  Monospaced/DialogInput to monospace.
- Quoted values accept `\n` to break label lines.
- Argument names are case-insensitive (`bgColor` or `bgcolor`).

## Development

Needs a Cytoscape Web host with the node-graphics render hook (the
`development` branch of cytoscape/cytoscape-web, December 2026).

```bash
npm install        # npm 11; npm 10 crashes resolving these dependencies
npm test
npm run typecheck
npm run dev        # serves remoteEntry.js on http://localhost:5470
```

Register the app in the host's `src/assets/apps.local.json`. The entry needs
an `http(s)` `repository` URL, or the host skips it. (The `license` value
below is a placeholder; the code carries desktop's UCSF license, in `LICENSE`.)

```json
{
  "id": "enhancedGraphics",
  "name": "enhancedGraphics",
  "url": "http://localhost:5470/remoteEntry.js",
  "author": "RBVI",
  "description": "Desktop enhancedGraphics charts on nodes",
  "version": "0.1.0",
  "tags": ["charts"],
  "license": "BSD-3-Clause",
  "repository": "https://github.com/RBVI/enhancedGraphicsWeb"
}
```

## Layout

```text
src/
  EnhancedGraphicsApp.ts   app config; registers the hook, redraws on style events
  hook.ts                  the render hook: specs for a node -> one SVG
  style/slotSources.ts     which column/default/bypass feeds each slot
  spec/parseSpec.ts        `type: key="value" ...` parser
  spec/args.ts             list, point and gradient stop parsing
  spec/chartData.ts        common chart arguments and reading values from the row
  color/                   color names, palettes, up/down/zero scaling
  render/                  one SVG renderer per type, text layout, slot stacking
```
