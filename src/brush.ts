/** The on/off interface exposed by AutkPlot.events. Only the extent of a brush is required. */
interface BrushEvents<E extends string, T> {
  on(event: E, listener: (payload: { extent: T | null }) => void): void;
  off(event: E, listener: (payload: { extent: T | null }) => void): void;
}

/**
 * Tell a brush being dragged (preview) from a brush that is finished (commit), for work too slow to do on every
 * pointer move, such as a database query.
 *
 * ```ts
 * const stop = onBrushEnd(plotHost, plot.events, PlotEvent.BRUSH,
 *   extent => runQuery(extent),          // once, when the mouse button is released; null when the brush is cleared
 *   extent => drawOutline(extent));      // optional: on every move
 * ```
 *
 * Brushes set by code (setSelection) and drags cancelled by the browser commit nothing. Call `stop()` before
 * replacing the plot.
 *
 * This works around autk-plot reporting no brush end: it waits until just after the pointer is released, when D3
 * has sent its last extent. Drop it once autk-plot reports the end of a brush itself.
 *
 * @param host The element holding the plot; brushes start with a primary-button press inside it.
 * @param events The plot's `events` (anything with on and off).
 * @param event The brush event to follow, such as `PlotEvent.BRUSH` or `PlotEvent.BRUSH_X`.
 */
export function onBrushEnd<E extends string, T>(
  host: HTMLElement, events: BrushEvents<NoInfer<E>, T>, event: E,
  commit: (extent: T | null) => void, preview?: (extent: T | null) => void,
): () => void {
  const browser = host.ownerDocument.defaultView!;
  let pointer: number | undefined;
  let pending: { extent: T | null } | undefined;
  let timer: number | undefined;

  function reset() {
    browser.clearTimeout(timer);
    timer = undefined;
    pointer = undefined;
    pending = undefined;
  }
  function finish() {
    const last = pending;
    reset();
    if (last) commit(last.extent);
  }
  function down(e: PointerEvent) {
    if (e.button !== 0 || !e.isPrimary) return;
    if (timer !== undefined) finish();
    if (pointer === undefined) pointer = e.pointerId;
  }
  function brush({ extent }: { extent: T | null }) {
    if (pointer === undefined) return;
    pending = { extent };
    preview?.(extent);
  }
  function up(e: PointerEvent) {
    if (e.pointerId !== pointer || timer !== undefined) return;
    // D3 sends its final extent on mouseup or touchend, after pointerup.
    timer = browser.setTimeout(finish, 0);
  }
  function cancel(e: PointerEvent) {
    if (e.pointerId === pointer) reset();
  }

  const lifetime = new AbortController();
  const capture = { capture: true, signal: lifetime.signal };
  host.addEventListener('pointerdown', down, capture);
  browser.addEventListener('pointerup', up, capture);
  browser.addEventListener('pointercancel', cancel, capture);
  browser.addEventListener('blur', reset, { signal: lifetime.signal });
  events.on(event, brush);
  return () => {
    reset();
    lifetime.abort();
    events.off(event, brush);
  };
}
