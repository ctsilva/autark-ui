/** Link views that share a value, such as selected feature IDs or the building under the pointer. */
export function linked<T>({ initial, equals }: { initial: T; equals?: (previous: T, next: T) => boolean }) {
  type Sink = { receive: (value: T) => void };
  const targets = new Map<PropertyKey, Sink>();
  let value = initial;
  let delivering = false;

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
    get value() { return value; },
    connect,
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

/** Link a fixed group of views by feature ID. Preserve a snapshot of the IDs supplied by the plot. */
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
