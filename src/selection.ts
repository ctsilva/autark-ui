// Linking views: plots and maps that show the same features and should highlight the same ones.

/**
 * A channel that keeps views in step on one shared value, such as the selected feature IDs or the feature under the
 * pointer. Each view connects with a name and a function that shows a value, and publishes the changes it makes.
 *
 * ```ts
 * const hover = linked<number | null>({ initial: null, equals: Object.is });
 * const off = hover.connect('chart', id => chart.setHover(id === null ? [] : [id]));
 * map.onHover(id => hover.publish(id, 'map'));    // every view but the map receives it
 * off();                                          // when the chart is destroyed
 * ```
 *
 * - A publish reaches every connected view but its source, which already shows it.
 * - A publish made while views are receiving a value is ignored. Showing a value often makes a view emit an event
 *   in turn (a plot's setSelection fires its selection event): those echoes cannot loop back.
 * - Views can connect and disconnect at any time, also while receiving. Connecting under a name already in use
 *   replaces that view.
 * - All views must use the same IDs for the same features; translating between ID spaces is the app's job.
 *
 * @param options.initial The value before anything is published.
 * @param options.equals When given, a publish equal to the current value is skipped (useful for hover, which fires
 *   on every pointer move). Without it every publish is delivered.
 */
export function linked<T>({ initial, equals }: { initial: T; equals?: (previous: T, next: T) => boolean }) {
  type Sink = { receive: (value: T) => void };
  const targets = new Map<PropertyKey, Sink>();
  let value = initial;
  let delivering = false;

  /**
   * Add a view. It receives the current value right away, so a view created late (a pane opened in split view)
   * catches up, unless `replay` is false. Returns the function that removes it.
   */
  function connect(id: PropertyKey, receive: Sink['receive'], { replay = true } = {}) {
    const sink = { receive };
    targets.set(id, sink);
    const disconnect = () => { if (targets.get(id) === sink) targets.delete(id); };
    if (replay) {
      const alreadyDelivering = delivering;
      delivering = true;
      try { receive(value); }
      catch (error) { disconnect(); throw error; }
      finally { delivering = alreadyDelivering; }
    }
    return disconnect;
  }

  return {
    /** The last value published (or the initial one). */
    get value() { return value; },
    connect,
    /** Share a value, made by the view named `source` (or by none, such as a Clear button: then every view gets it). */
    publish(next: T, source?: PropertyKey) {
      if (delivering || equals?.(value, next)) return;
      value = next;
      delivering = true;
      try {
        // A callback can detach a view or connect a replacement that gets an immediate replay.
        for (const [id, sink] of [...targets]) {
          if (id !== source && targets.get(id) === sink) sink.receive(next);
        }
      } finally { delivering = false; }
    },
  };
}

/**
 * The original selection link, for a fixed set of views: each target shows a selection, and `changed` is told after
 * them (to update a details panel, for example). New code should use `linked<number[]>()`, which also lets views
 * come and go.
 *
 * ```ts
 * const selection = linkedSelection({ scatter: ids => scatter.setSelection(ids), map: ids => map.select(ids) });
 * scatter.events.on(PlotEvent.BRUSH, e => selection.publish(e.selection, 'scatter'));
 * ```
 */
export function linkedSelection<const Source extends string>(
  targets: Record<Source, (ids: number[]) => void>, changed?: (ids: number[]) => void,
) {
  const link = linked<number[]>({ initial: [] });
  for (const key of Object.keys(targets) as Source[]) link.connect(key, targets[key], { replay: false });
  if (changed) link.connect(Symbol('changed'), changed, { replay: false });
  return {
    get value(): readonly number[] { return link.value; },
    publish(ids: readonly number[], source?: Source) { link.publish([...ids], source); },
  };
}
