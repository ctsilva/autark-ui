/** The on/off interface exposed by AutkPlot.events. Only the extent of a brush is required. */
interface BrushEvents<E extends string, T> {
  on(event: E, listener: (payload: { extent: T | null }) => void): void;
  off(event: E, listener: (payload: { extent: T | null }) => void): void;
}

/** Preview brush events during a drag. Commit the final extent once, including a click-to-clear (null). */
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
