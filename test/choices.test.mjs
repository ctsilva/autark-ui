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
