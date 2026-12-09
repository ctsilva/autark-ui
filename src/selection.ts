/** Route feature IDs to the other views. Programmatic echoes during delivery are ignored. */
export function linkedSelection<const Source extends string>(
  targets: Record<Source, (ids: number[]) => void>,
  changed?: (ids: number[]) => void,
) {
  let value: number[] = [];
  let delivering = false;
  return {
    get value(): readonly number[] { return value; },
    publish(ids: readonly number[], source?: Source): void {
      if (delivering) return;
      value = [...ids];
      delivering = true;
      try {
        for (const key of Object.keys(targets) as Source[]) {
          if (key !== source) targets[key](value);
        }
        changed?.(value);
      } finally { delivering = false; }
    },
  };
}
