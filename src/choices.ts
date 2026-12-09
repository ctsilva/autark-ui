/** The valid strings for one setting and its fallback for old or incomplete links. */
export function choice<const T extends string>(options: readonly T[], fallback: NoInfer<T>) {
  const allowed = Object.freeze([...options]);
  if (!allowed.includes(fallback)) throw new RangeError('The default must be one of the choices');
  return {
    options: allowed,
    parse: (raw: string | null): T => allowed.find(value => value === raw) ?? fallback,
  };
}

type Fields = Record<string, ReturnType<typeof choice<string>>>;
type Values<F extends Fields> = { readonly [K in keyof F]: F[K]['options'][number] };
type Listener<F extends Fields> = (next: Values<F>, previous: Values<F>) => void;

export interface Choices<F extends Fields> {
  readonly fields: F;
  readonly value: Values<F>;
  set<K extends keyof F>(key: K, value: Values<F>[K]): void;
  restore(params: URLSearchParams): void;
  onChange(listener: Listener<F>): () => void;
}

/** A change delivers one snapshot, including when several fields are restored together. */
export function choices<const F extends Fields>(fields: F): Choices<F> {
  const listeners = new Set<Listener<F>>();
  const read = (params: URLSearchParams) => Object.fromEntries(
    Object.entries(fields).map(([key, field]) => [key, field.parse(params.get(key))]),
  ) as Values<F>;
  let value = Object.freeze(read(new URLSearchParams()));

  function update(next: Values<F>) {
    if (Object.keys(fields).every(key => next[key] === value[key])) return;
    const previous = value;
    value = Object.freeze(next);
    for (const listener of listeners) listener(next, previous);
  }

  return {
    fields,
    get value() { return value; },
    set(key, next) {
      if (!fields[key].options.includes(next)) throw new RangeError('Unknown choice for ' + String(key));
      update({ ...value, [key]: next });
    },
    restore(params) { update(read(params)); },
    onChange(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

/** Restore immediately, then synchronize these query parameters while preserving the rest of the URL. */
export function bindQuery<F extends Fields>(
  settings: Choices<F>, mode: 'replace' | 'push' = 'replace', browser: Window = window,
): () => void {
  const write = (push: boolean) => {
    const url = new URL(browser.location.href);
    for (const [key, value] of Object.entries(settings.value)) url.searchParams.set(key, value);
    if (url.href === browser.location.href) return;
    const method = push ? 'pushState' : 'replaceState';
    browser.history[method](browser.history.state, '', url);
  };
  let restoring = false;
  const restore = () => {
    restoring = true;
    try {
      settings.restore(new URL(browser.location.href).searchParams);
      write(false);
    } finally { restoring = false; }
  };
  restore();
  const off = settings.onChange(() => { if (!restoring) write(mode === 'push'); });
  browser.addEventListener('popstate', restore);
  return () => {
    off();
    browser.removeEventListener('popstate', restore);
  };
}

/** Native, keyboard-operable buttons. Updating the model keeps the focused button mounted. */
export function segmented<F extends Fields, K extends keyof F>(
  settings: Choices<F>, key: K,
  options: { label: string; text: (value: Values<F>[K]) => string; className?: string },
) {
  const element = document.createElement('div');
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', options.label);
  if (options.className) element.className = options.className;
  const events = new AbortController();
  const buttons = settings.fields[key].options.map(value => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = options.text(value);
    button.addEventListener('click', () => settings.set(key, value), { signal: events.signal });
    element.append(button);
    return { value, button };
  });
  function sync() {
    for (const { value, button } of buttons) button.setAttribute('aria-pressed', String(value === settings.value[key]));
  }
  sync();
  const off = settings.onChange(sync);
  return { element, dispose() { off(); events.abort(); } };
}
