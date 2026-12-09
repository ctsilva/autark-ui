import assert from 'node:assert/strict';
import test from 'node:test';
import { bindUrl, choice, choices, custom, flag, integer, list, numbers, optional } from '../dist/index.js';

const layers = list(choice(['depth', 'velocity', 'risk'], 'depth'), ['depth']);
const point = numbers(2, { valid: ([lon, lat]) => Math.abs(lon) <= 180 && Math.abs(lat) <= 90 });
const frame = integer({ min: 0, max: 48, fallback: null });
const site = optional(choice(['nyc', 'miami'], 'nyc'));
const scenario = custom(raw => {
  const [driver, year] = (raw ?? '').split('.');
  return driver && year ? { driver, year } : { driver: 'coastal', year: 'current' };
}, value => value.driver + '.' + value.year);

test('built-in and custom codecs round-trip values and supply defaults for bad links', () => {
  const split = flag();
  const count = integer({ min: 1, max: 10, fallback: 3 });
  for (const [field, value] of [
    [split, false], [split, true], [frame, null], [frame, 0], [count, 10],
    [site, null], [site, 'miami'], [point, [-74, 40.7]], [layers, []], [layers, ['risk', 'depth']],
    [scenario, {driver:'coastal', year:'2080'}],
  ]) assert.deepEqual(field.parse(field.format(value)), value);
  assert.equal(split.parse('false'), false);
  assert.equal(site.parse(null), null);
  assert.deepEqual(layers.parse(null), ['depth']);
  assert.deepEqual(layers.parse('depth,obsolete'), ['depth']);
  for (const invalid of ['-1', '1.5', '49', '', '1e0', 'Infinity', '9007199254740992']) assert.equal(frame.parse(invalid), null);
  for (const invalid of ['', '3,', '1,2,3', '181,0', '1,NaN']) assert.equal(point.parse(invalid), null);
  assert.equal(count.parse('50'), 3);
  assert.throws(() => count.format(11), RangeError);
  assert.throws(() => list(choice(['a,b'], 'a,b')), RangeError);
});

function makeBrowser(href) {
  const browser = Object.assign(new EventTarget(), { location: new URL(href) });
  const entries = [href], writes = [];
  const token = {};
  let index = 0;
  browser.history = {
    state: token,
    pushState(state, _, url) {
      assert.equal(state, token);
      entries.splice(++index, Infinity, url.href);
      browser.location = new URL(url);
      writes.push('push');
    },
    replaceState(state, _, url) {
      assert.equal(state, token);
      entries[index] = url.href;
      browser.location = new URL(url);
      writes.push('replace');
    },
  };
  function go(by) {
    index += by;
    browser.location = new URL(entries[index]);
    browser.dispatchEvent(new Event('popstate'));
    browser.dispatchEvent(new Event('hashchange'));
  }
  return { browser, go, writes };
}

test('a shared flood view restores atomically, discrete actions push and camera moves replace', async () => {
  const { browser, go, writes } = makeBrowser('https://example.test/view?q=keep#frame=12&point=-74,40&layer=depth,velocity&extra=a&extra=b');
  const settings = choices({ frame, point, layer: layers, split: flag(), site, scenario });
  const changes = [];
  settings.onChange((next, previous) => changes.push([next, previous]));
  const stop = bindUrl(settings, { part: 'hash' }, browser);
  assert.equal(changes.length, 1);
  assert.deepEqual(settings.value.point, [-74, 40]);
  assert.deepEqual(writes, ['replace']); // fills in the scenario default
  assert.equal(browser.location.hash.includes('site='), false);
  settings.update({ frame: 7, split: true }, { history: 'push' });
  settings.set('point', [-73, 41]);
  assert.deepEqual(writes, ['replace']);
  await Promise.resolve();
  assert.deepEqual(writes, ['replace', 'push']);
  settings.set('point', [-72, 41]);
  await Promise.resolve();
  assert.deepEqual(writes, ['replace', 'push', 'replace']);
  settings.update({ point: [-72, 41], layer: ['depth','velocity'] });
  assert.equal(changes.length, 4, 'equivalent arrays are the same setting');
  assert.equal(browser.location.search, '?q=keep');
  assert.deepEqual(new URLSearchParams(browser.location.hash.slice(1)).getAll('extra'), ['a','b']);
  go(-1);
  assert.equal(changes.length, 5, 'popstate and hashchange deliver one restore');
  assert.equal(settings.value.frame, 12);
  assert.deepEqual(settings.value.point, [-74, 40]);
  go(1);
  assert.equal(settings.value.split, true);
  assert.deepEqual(settings.value.point, [-72, 41]);
  assert.deepEqual(writes, ['replace','push','replace']);
  stop();
});

test('navigation or teardown supersedes a queued write in either URL part', async () => {
  for (const part of ['hash', 'search']) {
    const { browser, writes } = makeBrowser('https://example.test/?frame=4#frame=4');
    const settings = choices({frame});
    const stop = bindUrl(settings, { part }, browser);
    settings.set('frame', 12, { history: 'push' });
    browser.location = new URL('https://example.test/?frame=6#frame=6');
    browser.dispatchEvent(new Event(part === 'hash' ? 'hashchange' : 'popstate'));
    await Promise.resolve();
    assert.equal(settings.value.frame, 6);
    settings.set('frame', null);
    await Promise.resolve();
    assert.equal(browser.location[part], '');
    assert.equal(browser.location[part === 'hash' ? 'search' : 'hash'].slice(1), 'frame=6');
    settings.set('frame', 10, {history:'push'});
    stop();
    await Promise.resolve();
    assert.deepEqual(writes, ['replace']);
  }
});

test('a rejected multi-field update leaves the entire previous snapshot intact', () => {
  const settings = choices({ point, frame });
  const old = settings.value;
  assert.throws(() => settings.update({ point:[1,1], frame:-1 }), RangeError);
  assert.equal(settings.value, old);
  const input = [2, 3];
  settings.set('point', input);
  input[0] = 4;
  assert.deepEqual(settings.value.point, [2, 3]);
});
