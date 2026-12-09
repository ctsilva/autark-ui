/** One URL parameter. A missing parameter is parsed as null. Formatting to null omits it. */
export interface Codec<T> {
  parse(raw: string | null): T;
  format(value: T): string | null;
}

export function custom<T>(parse: Codec<T>['parse'], format: Codec<T>['format']): Codec<T> {
  return { parse, format };
}

export interface Choice<T extends string> extends Codec<T> {
  readonly options: readonly T[];
}

export function choice<const T extends string>(options: readonly T[], fallback: NoInfer<T>): Choice<T> {
  const allowed = Object.freeze([...options]);
  function format(value: T) {
    if (!allowed.includes(value)) throw new RangeError('Unknown choice: ' + value);
    return value;
  }
  format(fallback);
  return { options: allowed, parse: raw => allowed.find(value => value === raw) ?? fallback, format };
}

export function flag(): Codec<boolean> {
  return custom(raw => raw === '1', value => {
    if (typeof value !== 'boolean') throw new TypeError('Expected a boolean');
    return value ? '1' : null;
  });
}

/** A missing optional field stays absent. Present text uses the wrapped codec's parsing rules. */
export function optional<T>(codec: Codec<T>): Codec<T | null> {
  return custom(raw => raw === null ? null : codec.parse(raw), value => value === null ? null : codec.format(value));
}

type IntegerOptions = { min?: number; max?: number };
export function integer(options: IntegerOptions & { fallback: number }): Codec<number>;
export function integer(options: IntegerOptions & { fallback: null }): Codec<number | null>;
export function integer({ min = -Infinity, max = Infinity, fallback }: IntegerOptions & { fallback: number | null }): Codec<number | null> {
  if (Number.isNaN(min) || Number.isNaN(max) || Math.ceil(min) > Math.floor(max)) throw new RangeError('Invalid integer range');
  const valid = (n: number) => Number.isSafeInteger(n) && n >= min && n <= max;
  if (fallback !== null && !valid(fallback)) throw new RangeError('Default is outside the integer range');
  return custom(raw => {
    if (raw === null || !/^[+-]?\d+$/.test(raw)) return fallback;
    const value = Number(raw);
    return valid(value) ? value : fallback;
  }, value => {
    if (value === null && fallback === null) return null;
    if (value === null || !valid(value)) throw new RangeError('Expected an integer in range');
    return String(value);
  });
}

/**
 * A fixed number of finite coordinates or weights, or null for missing or invalid text. `digits` rounds each value
 * when it is written (one count for all, or one per position), so a camera read from a map gives a short, stable link.
 */
export function numbers(count: number, { valid, digits }: {
  valid?: (values: readonly number[]) => boolean; digits?: number | readonly number[];
} = {}): Codec<readonly number[] | null> {
  if (!Number.isSafeInteger(count) || count <= 0) throw new RangeError('Expected a positive tuple length');
  const places = typeof digits === 'number' ? Array(count).fill(digits) : digits;
  if (places && (places.length !== count || places.some(d => !Number.isInteger(d) || d < 0 || d > 100))) {
    throw new RangeError('Expected one digit count, or one per value, from 0 to 100');
  }
  const accepts = (values: readonly number[]) =>
    values.length === count && values.every(Number.isFinite) && (!valid || valid(values));
  return custom(raw => {
    const parts = raw?.split(',');
    if (parts?.length !== count || parts.some(part => part.trim() === '')) return null;
    const values = parts.map(Number);
    return accepts(values) ? Object.freeze(values) : null;
  }, values => {
    if (values === null) return null;
    if (!accepts(values)) throw new RangeError('Invalid numeric tuple');
    // Number(toFixed) drops trailing zeros and turns -0 into 0, so equal values always write the same text.
    return (places ? values.map((v, i) => Number(v.toFixed(places[i])) || 0) : values).join(',');
  });
}

/**
 * Leave a field out of the URL while it has its default (what an absent parameter parses to). Links stay short, and
 * a link made before the field existed already describes its default.
 */
export function omitDefault<C extends Codec<any>>(codec: C): C {
  const fallback = codec.format(codec.parse(null));
  // Keep the codec's other properties, such as a choice's options, so the controls still accept it.
  return { ...codec, format: (value: ReturnType<C['parse']>) => {
    const text = codec.format(value);
    return text === fallback ? null : text;
  } };
}

export interface ChoiceList<T extends string> extends Codec<readonly T[]> {
  readonly options: readonly T[];
}

/** Comma-separated choices in the supplied order. A missing parameter uses fallback. An empty string means no choices. */
export function list<T extends string>(item: Choice<T>, fallback: readonly NoInfer<T>[] = []): ChoiceList<T> {
  if (item.options.some(value => !value || value.includes(','))) throw new RangeError('List choices must be nonempty and comma-free');
  function format(values: readonly T[]) {
    if (new Set(values).size !== values.length) throw new RangeError('Repeated list choice');
    return values.map(item.format).join(',');
  }
  format(fallback);
  const defaults = Object.freeze([...fallback]);
  const empty = Object.freeze([] as T[]);
  return {
    options: item.options,
    parse(raw) {
      if (raw === null) return defaults;
      if (raw === '') return empty;
      const values: T[] = [];
      for (const token of raw.split(',')) {
        const value = item.options.find(option => option === token);
        if (value === undefined || values.includes(value)) return defaults;
        values.push(value);
      }
      return Object.freeze(values);
    },
    format,
  };
}
