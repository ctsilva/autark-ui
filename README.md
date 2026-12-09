# Autark UI

Small TypeScript utilities for browser applications that link Autark maps and plots. The package has no runtime dependencies. Brazil Election and TaxiVis use it with Autark 5.0.0-rc.3.

## Controls and shared links

```ts
import { bindQuery, choice, choices, segmented } from '@urban-toolkit/autk-ui';

const settings = choices({
  level: choice(['municipality', 'state'], 'municipality'),
  view: choice(['margin', 'shift'], 'margin'),
});
const unbind = bindQuery(settings);
const control = segmented(settings, 'level', {
  label: 'Geography',
  text: level => level === 'state' ? 'States' : 'Municipalities',
});
document.body.append(control.element);
drawMap(settings.value);
const stopDrawing = settings.onChange((next, previous) => {
  if (next.level !== previous.level) drawMap(next);
});
```

Here `drawMap` is the application's rendering function. Choices can be used without a URL or DOM. `bindQuery` immediately reads the current location and fills in missing or invalid parameters with defaults. It preserves unrelated parameters, fragments and browser history state. The default history mode is `replace`. Use `bindQuery(settings, 'push')` for navigable edits. Back and Forward deliver one coherent settings snapshot. At teardown call `stopDrawing()`, `control.dispose()` and `unbind()`.

## Linked views

```ts
import { linkedSelection } from '@urban-toolkit/autk-ui';

const selected = linkedSelection({
  scatter: ids => scatter.setSelection(ids),
  histogram: ids => histogram.setSelection(ids),
}, ids => updateDetails(ids));

scatter.events.on(PlotEvent.BRUSH, e => selected.publish(e.selection, 'scatter'));
histogram.events.on(PlotEvent.BRUSH_X, e => selected.publish(e.selection, 'histogram'));
```

The two plots must use the same feature IDs. Each event updates its peers and then the details panel. Setting a peer's selection may itself emit a synchronous event, which the link ignores during delivery. Use `selected.publish([])` to clear every view. Map layers, conversions between ID spaces, render timing and statistical summaries belong to the application.

## Brush previews and commits

```ts
import { onBrushEnd } from '@urban-toolkit/autk-ui';
import { PlotEvent, type BrushExtent } from '@urban-toolkit/autk-plot';

const stopBrush = onBrushEnd(host, plot.events, PlotEvent.BRUSH,
  (extent: BrushExtent | null) => refreshQuery(extent));
```

An optional fifth argument receives live previews. The commit callback runs once after the initiating pointer is released, including a release outside the host. A click that clears a brush commits `null`. Canceled drags and programmatic plot updates do not commit. Call `stopBrush()` when replacing the plot.

## Develop and package

Run `npm ci` and `npm test` with Node 22 or later. Run `npm pack` to build the JavaScript, generate TypeScript declarations and produce an installable tarball. The prototype is private. Each example app keeps a copy of the same tarball in `vendor/`, referenced by its package manifest and lockfile. To adopt a revision, bump the prototype version, repack, and install the new tarball in the app with `npm install ./vendor/<filename>.tgz`.
