import type { Codec } from './codecs.js';

export type Fields = Record<string, Codec<unknown>>;
export type Values<F extends Fields> = { readonly [K in keyof F]: ReturnType<F[K]['parse']> };
export type HistoryMode = 'replace' | 'push';
export interface ChangeOptions { history?: HistoryMode }
type Listener<F extends Fields> = (next: Values<F>, previous: Values<F>, options: ChangeOptions) => void;

export interface Choices<F extends Fields> {
  readonly fields: F;
  readonly value: Values<F>;
  set<K extends keyof F>(key: K, value: NoInfer<Values<F>[K]>, options?: ChangeOptions): void;
  update(values: Partial<Values<F>>, options?: ChangeOptions): void;
  restore(params: URLSearchParams): void;
  onChange(listener: Listener<F>): () => void;
}

/** All fields in an update or restore become visible together. Compare values by their URL representation. */
export function choices<const F extends Fields>(fields: F): Choices<F> {
  const listeners = new Set<Listener<F>>();
  function read(params: URLSearchParams) {
    return Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.parse(params.get(key))])) as Values<F>;
  }
  let value = Object.freeze(read(new URLSearchParams()));

  function update(patch: Partial<Values<F>>, options: ChangeOptions = {}) {
    const next = { ...value };
    let changed = false;
    for (const [key, input] of Object.entries(patch)) {
      if (!Object.hasOwn(fields, key)) throw new RangeError('Unknown field: ' + key);
      const field = fields[key];
      const text = field.format(input);
      if (text === field.format(value[key])) continue;
      Object.assign(next, { [key]: field.parse(text) });
      changed = true;
    }
    if (!changed) return;
    const previous = value;
    value = Object.freeze(next);
    for (const listener of listeners) listener(next, previous, options);
  }

  return {
    fields,
    get value() { return value; },
    set(key, input, options) { update({ [key]: input } as Partial<Values<F>>, options); },
    update,
    restore(params) { update(read(params)); },
    onChange(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
