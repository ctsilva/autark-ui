# Autark UI

Small TypeScript utilities for state, shared links and communication between Autark views. The optional button controls render those same models in the DOM. The package has no runtime dependencies and works with Autark 5.0.0-rc.3.

## Why

Every Autark app writes the same plumbing again, and usually gets some of it wrong:

- **The view lives in the inputs.** A reload loses it, Back does nothing, and there is no link to show someone a particular view.
- **Slow work finishes out of order.** A result computed for an old click, or a map the user already closed, lands on top of the current view.
- **Views talk to each other ad hoc.** Every map, plot and table needs to be told about every selection.

autk-ui gives each of these one small, tested answer, so an app only declares its view and draws it. See [docs/why.md](docs/why.md) for the case in detail, with the code GeoFlood had before and after adopting it.

| | |
| --- | --- |
| ![GeoFlood: two flood scenarios side by side](docs/images/geoflood.jpg) | **GeoFlood** keeps its whole view in the link: scenarios, split view, layers, 2D or 3D, the animation frame, camera, inspected point and route. `#region=nyc&left=coastal.2080&right=coastal.2080.escr&layer=depth,vulnerability&split=1&mode=3d&cam=…` reopens exactly this screen; Back and Forward step through the user's changes. The layer and view buttons are `toggles` and `segmented`. |
| ![Brazil Election: a brushed histogram selects 12 states on the map and the scatter plot](docs/images/brazil-election.jpg) | **Brazil Election** puts level, view and round in the query string (`?level=state&view=margin&round=2`) with `segmented` buttons, and links the map, histogram, scatter plot and table with `linkedSelection`: brushing the histogram selected 12 states everywhere. |
| ![TaxiVis: NYC taxi pickups as a heat map with linked charts](docs/images/taxivis.jpg) | **TaxiVis** runs its DuckDB queries with `onBrushEnd`, once a brush on a chart is released instead of on every mouse move. |


| Need | Use |
| --- | --- |
| View settings in one typed, immutable snapshot, with change events | `choices()` with fields: `choice`, `flag`, `integer`, `numbers`, `list`, `optional`, `omitDefault`, `custom` |
| Share a view as a link; Back and Forward through the user's steps | `bindUrl()` |
| Buttons for a setting | `segmented()` (one of several), `toggles()` (any of several) |
| Selection or hover shared between plots and maps | `linked()` |
| Ignore a result a newer click made obsolete; start a map the user may close meanwhile | `Latest`, `Opening` |
| Run a slow query once a brush is finished | `onBrushEnd()` |

Every export has a doc comment with an example, shown by editors on hover.

## Model and share a view

```ts
import { bindUrl, choice, choices, flag, integer, list, numbers } from '@urban-toolkit/autk-ui';

const settings = choices({
  mode: choice(['2d', '3d'], '3d'),
  split: flag(),
  frame: integer({ min: 0, fallback: null }),
  layer: list(choice(['depth', 'risk'], 'depth'), ['depth']),
  point: numbers(2, { valid: ([lon, lat]) => Math.abs(lon) <= 180 && Math.abs(lat) <= 90 }),
});

const unbind = bindUrl(settings, { part: 'hash' });
draw(settings.value);
const unsubscribe = settings.onChange((next, previous) => draw(next));
settings.update({ point: [-74.008, 40.717], split: true }, { history: 'push' });
```

Here `draw` is the application's rendering function. Each update or URL restore delivers one snapshot. Nested edits notify listeners in edit order before the outer call returns. Pass an `edit(patch, previous)` option to `choices` to include related fields in one edit. Restoring a URL bypasses this hook. Unchanged field encodings suppress redundant notifications, including equal coordinates supplied in a new array. Treat values as immutable. Call `unsubscribe()` and `unbind()` when removing the page.

Each field has a `parse(raw: string | null)` and a `format(value)` method. Parsing an absent parameter supplies the initial value. Formatting to `null` removes that parameter. Model edits round-trip through the codec, so a shared link restores the same value that the app renders.

| Field | URL representation |
| --- | --- |
| `choice(options, fallback)` | One of the declared strings. Unknown or missing values use the fallback. |
| `flag()` | `1` for true, absent for false. |
| `integer({ min?, max?, fallback })` | A safe integer in the inclusive range. Use a null fallback for an optional frame. |
| `numbers(count, { valid?, digits? })` | A fixed number of finite, comma-separated numbers. Missing or invalid input gives null. `digits` rounds what is written (one count, or one per value), so a camera read from a map gives a short link; the model holds the rounded values. |
| `list(choice, fallback?)` | Distinct choices in the supplied order. The fallback defaults to an empty list. An empty parameter represents an explicitly empty list by default. Set `{ minimum: 1 }` as the third argument to enforce a nonempty list in links, edits, and toggle controls. |
| `optional(codec)` | Absent gives null. Present input follows the wrapped codec. Use it when the wrapped values have distinct, non-null encodings. |
| `omitDefault(codec)` | Leaves the parameter out while the field has its default, for short links. Wrapping a choice or list keeps its options for the controls. |
| `custom(parse, format)` | An app-defined representation, such as a scenario or saved camera. Supply a canonical format and a parser that accepts it. |

`bindUrl` defaults to search parameters and replacement history. It preserves the other part of the URL, unrelated parameters and browser history state. Use `{ history: 'push' }` for a discrete action the user can undo with Back. Several edits in one turn result in one URL write at the next microtask, with push taking priority. Use `update` to batch the model notifications as well. Back, Forward and fragment changes restore the model atomically. Normalizing an old link replaces its history entry. The original `bindQuery(settings, mode?)` keeps its synchronous query-string writes.

To store or compare views (saved views, a share button, the figure a menu shows as selected), use the model
without changing it: `settings.params(value?)` gives a value's URL parameters, `settings.read(params)` the value a
link describes, and `settings.same(a, b)` whether two values are the same view at the URL's precision.

## Button controls

```ts
import { segmented, toggles } from '@urban-toolkit/autk-ui';

const mode = segmented(settings, 'mode', { label: 'Map mode', text: value => value.toUpperCase() });
const layers = toggles(settings, 'layer', {
  label: 'Layers', text: value => value, minimum: 1,
  title: (value, on) => (on ? 'Hide ' : 'Show ') + value,
});
toolbar.append(mode.element, layers.element);
```

Both controls support `className` and `disabled(value, state)`. A minimum disables deselection of the last required items. The control keeps native buttons mounted when the state changes. Style active buttons with `button[aria-pressed="true"]`. Each control returns a `dispose()` function.

## Linked selection and hover

```ts
import { linked } from '@urban-toolkit/autk-ui';

const hover = linked<number | null>({ initial: null, equals: Object.is });
const detachChart = hover.connect('chart', id => chart.highlight(id));
hover.publish(buildingId, 'map');
detachChart();
```

A new view immediately receives the current value. Pass `{ replay: false }` to skip the initial delivery. Each publish skips its source. Synchronous echoes during delivery are ignored. Connecting a replacement under the same name retires the old target, and its disposer remains safe to call. The optional equality check can suppress repeated hover events. Views must agree on the meaning of their IDs.

For a fixed group of plots, `linkedSelection({ map: showOnMap, chart: showOnChart }, updateDetails)` keeps the original number-array API. Report a plot event with `selection.publish(e.selection, 'chart')` and clear all views with `selection.publish([])`.

## Asynchronous work

```ts
import { Latest, Opening } from '@urban-toolkit/autk-ui';

const reading = new Latest();
async function inspect(point: Point) {
  const current = reading.start();
  const sample = await readRaster(point);
  if (current()) showSample(sample);
}

const rightPane = new Opening<Pane>(pane => pane.destroy());
await rightPane.open(createPane, attachPane);
rightPane.close();
```

Call `reading.cancel()` when the point is cleared. It invalidates outstanding reads. `current.signal` aborts when a newer request starts or the reads are cancelled: pass it to `fetch`, or to an Autark COG source's `identify(lon, lat, signal)`, to stop obsolete work instead of only ignoring its result. `Opening` shares a pending start between callers, disposes resources that finish after a close, and lets callers retry a failed start.

## Brush completion on Autark 5.0.0-rc.3

```ts
import { onBrushEnd } from '@urban-toolkit/autk-ui';
import { PlotEvent, type BrushExtent } from '@urban-toolkit/autk-plot';

const stopBrush = onBrushEnd(host, plot.events, PlotEvent.BRUSH,
  (extent: BrushExtent | null) => refreshQuery(extent));
```

An optional fifth argument receives live previews. The commit callback runs once after the initiating pointer is released, including a release outside the host. Clearing the brush commits null. Call `stopBrush()` when replacing the plot. This adapter supports existing plot versions that report extents throughout a gesture.

## Develop and package

Use Node 22 or later for development. The public types require TypeScript 5.4 or later. Run `npm ci` and `npm test` to build the package, check the public type declarations and run the regression tests. Run `npm pack` to produce an installable tarball. The prototype is not published to npm yet. Apps that vendor the package can adopt a revision by copying that tarball into `vendor/` and running `npm install ./vendor/<filename>.tgz`.

## License and acknowledgements

autk-ui is licensed under the [MIT License](LICENSE). Copyright (c) 2026 Autark.
Third-party dependencies, datasets, imagery, and other third-party assets remain subject to their respective licenses and attribution requirements.

autk-ui is part of Autark, which is developed by a team of researchers from UFF, FGV, NYU, and UIC.

<p>
  <img src="https://raw.githubusercontent.com/urban-toolkit/autark/main/.doc/images/uff.svg" alt="UFF" height="36">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="https://raw.githubusercontent.com/urban-toolkit/autark/main/.doc/images/fgv.svg" alt="FGV" height="22">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="https://raw.githubusercontent.com/urban-toolkit/autark/main/.doc/images/nyu.svg" alt="NYU" height="38">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="https://raw.githubusercontent.com/urban-toolkit/autark/main/.doc/images/uic.svg" alt="UIC" height="36">
</p>

Autark is part of [OSCUR](https://oscur.org/), the Open-Source Cyberinfrastructure for Urban Computing project, supported by the National Science Foundation under Awards [#2411221](https://www.nsf.gov/awardsearch/show-award/?AWD_ID=2411221), [#2411222](https://www.nsf.gov/awardsearch/show-award/?AWD_ID=2411222), and [#2411223](https://www.nsf.gov/awardsearch/show-award/?AWD_ID=2411223), with additional support from CNPq and FAPERJ. Any opinions, findings, and conclusions or recommendations expressed in this material are those of the authors and do not necessarily reflect the views of the National Science Foundation or other funding agencies.

<a href="https://oscur.org/"><img src="https://raw.githubusercontent.com/urban-toolkit/autark/main/.doc/images/oscur-logo-gray.png" alt="OSCUR: Open-Source Cyberinfrastructure for Urban Computing" width="220"></a>
