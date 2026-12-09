import type { Choice, ChoiceList } from './codecs.js';
import type { Choices, Fields, HistoryMode, Values } from './choices.js';

// Button groups for a state model's choice and list fields. Each button is a native <button> with aria-pressed, so
// it works with the keyboard and screen readers; style the pressed ones with `button[aria-pressed="true"]`. The
// buttons stay mounted when the model changes (only their attributes are updated), so focus is never lost.
//
// Each function returns `{ element, dispose }`: put `element` in the page, and call `dispose()` before removing it.

/** Options of `segmented` and `toggles`. */
interface ButtonOptions<T extends string, State> {
  /** The group's accessible name, read by screen readers (aria-label). */
  label: string;
  /** A button's text, for each option. */
  text(value: T): string;
  /** A class for the group's element. */
  className?: string;
  /** A button's tooltip, which may depend on whether it is pressed (for example "Hide depth" / "Show depth"). */
  title?(value: T, on: boolean): string;
  /** Whether a button is disabled, given the whole model value; it is evaluated again after every change. */
  disabled?(value: T, state: State): boolean;
  /** How the URL records a click (default: the binding's default). `push` makes each click a step Back undoes. */
  history?: HistoryMode;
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

/**
 * One button per option of a `choice()` field, with the current one pressed; a click sets the field.
 *
 * ```ts
 * const mode = segmented(settings, 'mode', { label: 'Map mode', text: m => m.toUpperCase() });
 * toolbar.append(mode.element);
 * ```
 */
export function segmented<K extends string, F extends Fields & Record<K, Choice<string>>>(
  settings: Choices<F>, key: K, options: ButtonOptions<F[K]['options'][number], Values<F>>,
) {
  const field = settings.fields[key];
  return buttons(field.options, options, () => settings.value,
    (value, state) => value === state[key],
    value => settings.set(key, value as Values<F>[K], { history: options.history }), settings.onChange);
}

/**
 * One button per option of a `list()` field, pressed when the option is in the list; a click adds the option (at the
 * end) or removes it.
 *
 * ```ts
 * const layers = toggles(settings, 'layer', { label: 'Layers', text: l => LABELS[l], minimum: 1 });
 * ```
 *
 * `minimum` disables the buttons of the last options left on, so this control never empties the list below it; the
 * field can also specify a minimum, which the buttons honor automatically.
 */
export function toggles<K extends string, F extends Fields & Record<K, ChoiceList<string>>>(
  settings: Choices<F>, key: K, options: ButtonOptions<F[K]['options'][number], Values<F>> & { minimum?: number },
) {
  const field = settings.fields[key];
  const fieldMinimum = field.minimum ?? 0;
  const minimum = options.minimum ?? fieldMinimum;
  if (!Number.isSafeInteger(minimum) || minimum < fieldMinimum || minimum > field.options.length) throw new RangeError('Invalid minimum');
  const selected = (state: Values<F>) => state[key] as readonly F[K]['options'][number][];
  function pick(value: F[K]['options'][number]) {
    const current = selected(settings.value);
    const next = current.includes(value) ? current.filter(item => item !== value) : [...current, value];
    settings.set(key, next as Values<F>[K], { history: options.history });
  }
  return buttons(field.options, {
    ...options,
    disabled(value, state) {
      const current = selected(state);
      return (current.length <= minimum && current.includes(value)) || Boolean(options.disabled?.(value, state));
    },
  }, () => settings.value, (value, state) => selected(state).includes(value), pick, settings.onChange);
}
