import assert from 'node:assert/strict';
import test from 'node:test';
import { bindQuery, choice, choices, linkedSelection } from '../dist/index.js';

const model = () => choices({ level: choice(['town', 'state'], 'town'), view: choice(['votes', 'shift'], 'votes') });

test('URL restore is atomic, validates values, and preserves other URL and history state', () => {
  const browser = new EventTarget();
  browser.location = new URL('https://example.test/?level=state&view=shift&extra=x#map');
  const writes = [];
  const state = { scroll: 24 };
  browser.history = { state };
  for (const method of ['pushState', 'replaceState']) browser.history[method] = (s, _, url) => {
    assert.equal(s, state);
    writes.push(method);
    browser.location = new URL(url);
  };
  const settings = model();
  const changes = [];
  settings.onChange((next, prev) => changes.push([next, prev]));
  const stop = bindQuery(settings, 'push', browser);
  assert.deepEqual(changes, [[{level:'state', view:'shift'}, {level:'town', view:'votes'}]]);
  settings.set('view', 'votes');
  settings.set('view', 'votes');
  assert.deepEqual(writes, ['pushState']);
  assert.equal(browser.location.href, 'https://example.test/?level=state&view=votes&extra=x#map');
  browser.location = new URL('https://example.test/?view=obsolete&extra=x#map');
  browser.dispatchEvent(new Event('popstate'));
  assert.deepEqual(settings.value, {level:'town', view:'votes'});
  assert.deepEqual(writes, ['pushState', 'replaceState']);
  stop();
  settings.set('level', 'state');
  browser.dispatchEvent(new Event('popstate'));
  assert.equal(settings.value.level, 'state');
  assert.equal(writes.length, 2);
});

test('selection skips its origin and ignores synchronous echoes, including during clear', () => {
  const calls = [];
  const link = linkedSelection({
    table: ids => { calls.push(['table', ids]); link.publish(ids, 'table'); },
    map: ids => calls.push(['map', ids]),
  }, ids => calls.push(['details', ids]));
  const picked = [7];
  link.publish(picked, 'map');
  picked.push(8);
  assert.deepEqual(link.value, [7]);
  link.publish([]);
  assert.deepEqual(calls, [['table',[7]], ['details',[7]], ['table',[]], ['map',[]], ['details',[]]]);
});

test('nested edits notify every listener in order, with each change’s metadata', () => {
  const settings = model();
  const observed = [];
  settings.onChange((_next, _previous, { source }) => {
    if (source === 'first') {
      settings.set('view', 'shift', { source: 'second' });
      settings.set('level', 'town', { source: 'third' });
    }
  });
  settings.onChange((next, previous, { source }) => observed.push([source, previous, next]));
  settings.set('level', 'state', { source: 'first' });
  const values = [
    { level: 'town', view: 'votes' }, { level: 'state', view: 'votes' },
    { level: 'state', view: 'shift' }, { level: 'town', view: 'shift' },
  ];
  assert.deepEqual(observed, ['first','second','third'].map((source, i) => [source, values[i], values[i + 1]]));
});

test('a throwing listener does not strand a committed edit or poison later notifications', () => {
  const settings = model();
  const failure = Error('draw failed');
  const observed = [];
  const off = settings.onChange(() => {
    if (settings.value.view === 'shift') return;
    settings.set('view', 'shift');
    throw failure;
  });
  settings.onChange(next => observed.push(next.view));
  assert.throws(() => settings.set('level', 'state'), error => error === failure);
  off();
  settings.set('view', 'votes');
  assert.deepEqual(observed, ['votes', 'shift', 'votes']);
});

test('a user edit can update a dependent field atomically while a restore honors both fields', () => {
  const settings = choices({
    level: choice(['town','state'], 'town'), view: choice(['votes','shift'], 'votes'),
  }, { edit: patch => patch.level ? { ...patch, view: 'votes' } : patch });
  const observed = [];
  settings.onChange(next => observed.push(next));
  settings.restore(new URLSearchParams('level=state&view=shift'));
  settings.set('level', 'town');
  assert.deepEqual(observed, [{level:'state', view:'shift'}, {level:'town', view:'votes'}]);
});

test('synchronous query history records the snapshot of each nested edit', () => {
  const settings = model();
  const browser = Object.assign(new EventTarget(), { location: new URL('https://example.test/?level=town&view=votes') });
  const writes = [];
  const write = (_state, _title, url) => { writes.push(url.search); browser.location = url; };
  browser.history = { state: null, pushState: write, replaceState: write };
  settings.onChange((next, prev) => {
    if (next.level !== prev.level) settings.set('view', 'shift');
  });
  const stop = bindQuery(settings, 'push', browser);
  settings.set('level', 'state');
  assert.deepEqual(writes, ['?level=state&view=votes', '?level=state&view=shift']);
  stop();
});
