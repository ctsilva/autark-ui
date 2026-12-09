import type { Choices, Fields, HistoryMode } from './choices.js';

export interface UrlOptions {
  part?: 'search' | 'hash';
  history?: HistoryMode;
}

/** Read on bind and navigation. Coalesce edits in one microtask, with push taking priority over replace. */
export function bindUrl<F extends Fields>(settings: Choices<F>, options: UrlOptions = {}, browser: Window = window) {
  return bind(settings, options, browser, true);
}

/** Original query-only API. Its URL writes remain synchronous. */
export function bindQuery<F extends Fields>(settings: Choices<F>, mode: HistoryMode = 'replace', browser: Window = window) {
  return bind(settings, { history: mode }, browser, false);
}

function bind<F extends Fields>(settings: Choices<F>, { part = 'search', history = 'replace' }: UrlOptions, browser: Window, batch: boolean) {
  const paramsFor = (url: URL) => part === 'hash' ? new URLSearchParams(url.hash.slice(1)) : url.searchParams;
  function write(mode: HistoryMode) {
    const url = new URL(browser.location.href);
    const params = paramsFor(url);
    let changed = false;
    for (const [key, field] of Object.entries(settings.fields)) {
      const text = field.format(settings.value[key]);
      const current = params.getAll(key);
      if (text === null) {
        if (!current.length) continue;
        params.delete(key);
      } else {
        if (current.length === 1 && current[0] === text) continue;
        params.set(key, text);
      }
      changed = true;
    }
    if (!changed) return;
    if (part === 'hash') url.hash = params.toString().replaceAll('%2C', ',');
    const method = mode === 'push' ? 'pushState' : 'replaceState';
    browser.history[method](browser.history.state, '', url);
  }

  let restoring = false;
  let pending: { mode: HistoryMode } | undefined;
  function restore() {
    pending = undefined;
    restoring = true;
    try {
      settings.restore(paramsFor(new URL(browser.location.href)));
      write('replace');
    } finally { restoring = false; }
  }

  restore();
  const off = settings.onChange((_next, _previous, options) => {
    if (restoring) return;
    const mode = options.history ?? history;
    if (!batch) return write(mode);
    if (pending) {
      if (mode === 'push') pending.mode = mode;
      return;
    }
    const entry = { mode };
    pending = entry;
    queueMicrotask(() => {
      if (pending !== entry) return;
      pending = undefined;
      write(entry.mode);
    });
  });

  browser.addEventListener('popstate', restore);
  if (part === 'hash') browser.addEventListener('hashchange', restore);
  return () => {
    pending = undefined;
    off();
    browser.removeEventListener('popstate', restore);
    if (part === 'hash') browser.removeEventListener('hashchange', restore);
  };
}
