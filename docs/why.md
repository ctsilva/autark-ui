# Why autk-ui

Autark draws maps and plots. What sits around them in an app is left to each app: which scenario, layer, date or selection is on screen; the link that reproduces that view; and the order in which slow work comes back. Every app solves these again, in its own way, and the same bugs come back each time. autk-ui is a small, dependency-free answer to them, meant to become an Autark package next to autk-map and autk-plot.

## The problems

**The view lives in the inputs.** The usual pattern reads `<select>` and checkbox values when the user clicks Run. A reload loses the view, Back leaves the page, and there is no link to send to a colleague, cite in a paper or attach to a social post. Apps that do write the URL hand-code an encoder and a decoder for every field, and the two drift apart: a value rounded for the link differs from the one on screen, and an old link opens something slightly different.

**Slow work finishes out of order.** Raster reads, DuckDB queries, GPU passes and map initialization all take time. If the user changes something meanwhile, an obsolete result arrives after the current one and is drawn over it. A map the user closed finishes starting and is attached anyway. A cancel button aborts the wrong run. These bugs are timing-dependent, so they rarely show in a demo and often show in use.

**Views talk to each other ad hoc.** A brush on a histogram should select on the map, the scatter plot and the table; a hover on a building should highlight its bar. Without a shared channel each view calls every other one, and each new view means editing all of them.

## What autk-ui gives

| Problem | autk-ui |
| --- | --- |
| The view in one place | `choices({...})`: a typed, immutable snapshot of the view's fields, with change events. Every control only changes it; one listener draws it. |
| The view as a link | `bindUrl(settings)`: the URL follows the snapshot and the snapshot follows the URL. Back and Forward step through the user's changes; `{ history: 'push' }` marks the steps worth one. Field codecs (`choice`, `flag`, `integer`, `numbers`, `list`, `custom`, `omitDefault`) parse and format each value, so the link and the screen always agree. |
| Buttons | `segmented` and `toggles` render a field as native buttons and stay in step with it. |
| Late results | `Latest` tells a run whether it is still the newest, and gives it an `AbortSignal` to stop early. `Opening` starts a resource such as a second map once, and disposes it if it was closed meanwhile. |
| Linked views | `linked` and `linkedSelection` share a selection or hover between named views. |
| Brushes | `onBrushEnd` runs a slow query once a brush is released, not on every mouse move. |

It is about 900 lines of TypeScript, with no runtime dependencies. It does not render anything except the optional buttons, and does not replace autk-map or autk-plot: it uses their events.

## GeoFlood before and after

[GeoFlood](https://github.com/ctsilva/geoflood-autark) is a 3D flood-scenario viewer for Lower Manhattan, built on autk-map. Its whole view is in the link: two scenarios, split view, layers, 2D or 3D, the animation frame, the camera, an inspected point and a flood-aware route.

Before, the state was a mutable object plus about 80 lines that wrote and read the hash, field by field:

```ts
export function encodeHash(): string {
  const p = new URLSearchParams();
  if (S.region) p.set('region', S.region.id);
  p.set('left', encodeChoice(S.left));
  if (S.split) p.set('right', encodeChoice(S.right));
  p.set('layer', S.layers.join(','));
  if (S.split) p.set('split', '1');
  p.set('mode', S.mode);
  if (S.frame !== null) p.set('frame', String(S.frame));
  if (S.camera) { /* five numbers, each rounded by hand */ }
  // ... point, from, to, route weights
}

export function decodeHash(hash: string) {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  S.left = decodeChoice(p.get('left')) ?? S.left;
  const layers = orderLayers(p.get('layer')?.split(',') ?? []);
  if (layers.length) S.layers = layers;
  S.split = p.get('split') === '1';
  S.mode = p.get('mode') === '2d' ? '2d' : '3d';
  const frame = Number(p.get('frame'));
  S.frame = p.has('frame') && Number.isInteger(frame) && frame >= 0 ? frame : null;
  // ... camera, point, from, to, route weights, each validated by hand
}
```

Every control then changed `S`, called `writeHash(push)` itself and redrew what it thought had changed.

After, the view is declared once; reading, writing, validation, rounding and history come from the fields:

```ts
export const settings = choices({
  region: custom<string>(raw => raw ?? '', id => id || null),
  left: scenario({ driver: 'coastal', slr: 'current', escr: false }),
  right: omitDefault(scenario({ driver: 'coastal', slr: 'current', escr: true })),
  layer: list(choice(VARIABLES, 'depth'), ['depth'], { order: 'options', minimum: 1 }),
  split: flag(),
  mode: choice(['3d', '2d'], '3d'),
  frame: integer({ min: 0, fallback: null }),
  cam: numbers(5, { digits: [5, 5, 2, 1, 1], valid: cameraInRange }),   // shortened
  point: lonLat, from: lonLat, to: lonLat,
  rw: weights,
});
bindUrl(settings, { part: 'hash' });
settings.onChange((next, previous, { source }) => redraw(next, previous));
```

What changed for the app:

- **Smaller, despite doing more.** The files the port touched went from 1,010 to 920 lines, after the port also added one-step history entries and guards against late redraws. The state module went from 156 to 112 lines, most of them now the scenario and route-weight codecs that are specific to GeoFlood.
- **One way to react.** Every control (scenario menus, split view, layer and 2D/3D buttons, animation, the point and route cards) only changes `settings`. One listener decides what to redraw, and all the changes of one turn produce one redraw.
- **Fewer races.** A redraw overtaken by a newer one stops; a right-hand map that finishes opening after split view was turned off is disposed; a point read or route pick for an old click is ignored. GeoFlood had its own copy of some of these guards before; now they are shared and tested, and the ones that were missing were added with the same tools.
- **Saved views and paper figures for free.** `settings.read`, `settings.params` and `settings.same` store and compare views, so the Views menu shows which figure is on screen.

## Where it is used

- **GeoFlood** ([public](https://github.com/ctsilva/geoflood-autark)): state, link, history, buttons, `Latest` and `Opening`.
- **Brazil Election**: the level, view and round in the query string with `segmented` buttons, and `linkedSelection` across the map, histogram, scatter plot and table.
- **TaxiVis**: `onBrushEnd` for its DuckDB queries.

All three run the current version.

## The proposal

1. Move this package into the Autark repository as `autk-ui`, beside autk-map and autk-plot, with Autark's build, versioning and tests. It is already published as `@urban-toolkit/autk-ui`, so imports do not change.
2. Use it in new use cases, and adopt it in existing ones when they are next changed, not all at once.
3. Settle the API before it is released: the names, whether to keep the older `bindQuery` and `linkedSelection` alongside `bindUrl` and `linked`, and whether a function-based API sits well next to Autark's classes.
