import type { Choice, ChoiceList } from './codecs.js';
import type { Choices, Fields, Values } from './choices.js';

interface ButtonOptions<T extends string, State> {
  label: string;
  text(value: T): string;
  className?: string;
  title?(value: T, on: boolean): string;
  disabled?(value: T, state: State): boolean;
}

function buttons<T extends string, State>(
  values: readonly T[], options: ButtonOptions<T, State>, read: () => State,
  isOn: (value: T, state: State) => boolean, pick: (value: T) => void,
  subscribe: (sync: () => void) => () => void,
) {
  const element = document.createElement('div');
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', options.label);
  if (options.className) element.className = options.className;
  const events = new AbortController();
  const entries = values.map(value => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = options.text(value);
    button.addEventListener('click', () => pick(value), { signal: events.signal });
    element.append(button);
    return { value, button };
  });
  function sync() {
    const state = read();
    for (const { value, button } of entries) {
      const on = isOn(value, state);
      button.setAttribute('aria-pressed', String(on));
      button.disabled = options.disabled?.(value, state) ?? false;
      if (options.title) button.title = options.title(value, on);
    }
  }
  sync();
  const off = subscribe(sync);
  return { element, dispose() { off(); events.abort(); } };
}

/** One pressed button for a choice field. Native buttons keep their focus across model updates. */
export function segmented<K extends string, F extends Fields & Record<K, Choice<string>>>(
  settings: Choices<F>, key: K, options: ButtonOptions<F[K]['options'][number], Values<F>>,
) {
  const field = settings.fields[key];
  return buttons(field.options, options, () => settings.value,
    (value, state) => value === state[key],
    value => settings.set(key, value as Values<F>[K]), settings.onChange);
}

/** Independent buttons for a list(choice) field. The minimum limits deselection in this control. */
export function toggles<K extends string, F extends Fields & Record<K, ChoiceList<string>>>(
  settings: Choices<F>, key: K, options: ButtonOptions<F[K]['options'][number], Values<F>> & { minimum?: number },
) {
  const field = settings.fields[key];
  const minimum = options.minimum ?? 0;
  if (!Number.isSafeInteger(minimum) || minimum < 0 || minimum > field.options.length) throw new RangeError('Invalid minimum');
  const selected = (state: Values<F>) => state[key] as readonly F[K]['options'][number][];
  function pick(value: F[K]['options'][number]) {
    const current = selected(settings.value);
    const next = current.includes(value) ? current.filter(item => item !== value) : [...current, value];
    settings.set(key, next as Values<F>[K]);
  }
  return buttons(field.options, {
    ...options,
    disabled(value, state) {
      const current = selected(state);
      return (current.length <= minimum && current.includes(value)) || Boolean(options.disabled?.(value, state));
    },
  }, () => settings.value, (value, state) => selected(state).includes(value), pick, settings.onChange);
}
