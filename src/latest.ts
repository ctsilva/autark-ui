// Asynchronous work that a newer request makes obsolete: reading a point that the user has since replaced, or opening a
// map that the user has since closed. Each request takes a ticket; only the newest ticket is still current, so work
// that finishes late can tell that it must not touch the screen.

/** Whether a request is still the newest; `signal` aborts when it is not, to stop work such as a fetch early. */
export type Current = (() => boolean) & { readonly signal: AbortSignal };

/**
 * Requests where only the newest counts, such as reading a raster at the point the user clicked last.
 *
 * ```ts
 * const reading = new Latest();
 * async function inspect(point) {
 *   const current = reading.start();
 *   const values = await source.identify(point[0], point[1], current.signal);
 *   if (!current()) return;          // the user clicked elsewhere meanwhile: show nothing
 *   show(values);
 * }
 * ```
 *
 * Check `current()` after every await, before touching the screen. Read everything the result depends on (the
 * scenario, the frame) before the first await, so the result is shown against what was on screen when it started.
 */
export class Latest {
  private count = 0;
  private controller: AbortController | null = null;

  /** Start a request: the returned function says whether it is still the newest one. */
  start(): Current {
    this.cancel();
    const mine = this.count;
    const controller = this.controller = new AbortController();
    return Object.assign(() => mine === this.count, { signal: controller.signal });
  }

  /** Make every pending request obsolete (the point was cleared, the split view closed), and abort its signal. */
  cancel() {
    this.count++;
    this.controller?.abort();
    this.controller = null;
  }
}

/**
 * Something that takes a while to start and that the user can cancel meanwhile, such as the right map of a split
 * view, which needs a WebGPU device and its data before it can draw.
 *
 * ```ts
 * const rightMap = new Opening<AutkMap>(map => map.destroy());
 * async function showSplit() {
 *   const map = await rightMap.open(
 *     async () => { const m = new AutkMap(canvas); await m.init(); return m; },
 *     m => linkCameras(left, m),        // runs once, only if the map is still wanted
 *   );
 *   if (map) await map.loadLayers(...);  // null: the split view was closed meanwhile
 * }
 * function hideSplit() { rightMap.close(); }
 * ```
 *
 * - At most one start runs at a time; callers during a start share it.
 * - `close()` disposes of the open item, or of the item a start is making once it is ready, so nothing leaks however
 *   fast the user toggles.
 * - A start that fails rejects (and should clean up what it made); the next `open` tries again.
 */
export class Opening<T> {
  private item: T | null = null;
  private pending: Promise<T | null> | null = null;
  private readonly latest = new Latest();

  constructor(private readonly dispose: (item: T) => void) {}

  /**
   * The item, started by `start` unless it is open or starting already. `ready` runs once, when the start that is
   * still wanted finishes. Resolves to null when it was cancelled; a failed start rejects, and can be tried again.
   */
  open(start: () => Promise<T>, ready: (item: T) => void): Promise<T | null> {
    if (this.item !== null) return Promise.resolve(this.item);
    if (this.pending) return this.pending;
    const current = this.latest.start();
    let started: Promise<T>;
    try { started = start(); } catch (error) { return Promise.reject(error); }
    const pending: Promise<T | null> = started.then(item => {
      if (!current()) {
        this.dispose(item);
        return null;
      }
      this.item = item;
      try { ready(item); } catch (error) {
        if (current()) this.close();
        throw error;
      }
      return current() ? item : null;
    }).finally(() => {
      // A later start may own the slot by now: only this one's own entry is cleared.
      if (this.pending === pending) this.pending = null;
    });
    if (current()) this.pending = pending;
    return pending;
  }

  /** Cancel a start in progress and dispose of the open item. */
  close() {
    this.latest.cancel();
    this.pending = null;
    const item = this.item;
    this.item = null;
    if (item !== null) this.dispose(item);
  }
}
