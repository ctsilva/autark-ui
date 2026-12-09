import assert from 'node:assert/strict';
import { setTimeout as tick } from 'node:timers/promises';
import test from 'node:test';
import { onBrushEnd } from '../dist/index.js';

function setup() {
  const browser = Object.assign(new EventTarget(), { setTimeout, clearTimeout });
  const host = Object.assign(new EventTarget(), { ownerDocument: { defaultView: browser } });
  let listener;
  const events = {
    on(_, fn) { listener = fn; },
    off(_, fn) { assert.equal(fn, listener); listener = undefined; },
  };
  const previews = [], commits = [];
  const dispose = onBrushEnd(host, events, 'brush', e => commits.push(e), e => previews.push(e));
  function pointer(target, type, id = 1) {
    target.dispatchEvent(Object.assign(new Event(type), {pointerId: id, isPrimary: true, button: 0}));
  }
  return { previews, commits, dispose, brush: extent => listener?.({extent}),
    down: () => pointer(host, 'pointerdown'), up: id => pointer(browser, 'pointerup', id),
    cancel: () => pointer(browser, 'pointercancel') };
}

test('previews locally, commits the final D3 event once after release, handles click-to-clear', async () => {
  const b = setup();
  b.brush('programmatic');
  b.down();
  b.brush([1, 2]);
  b.up(2);
  await tick(5);
  assert.deepEqual(b.commits, []);
  b.brush([2, 4]);
  b.up(1);
  b.brush([2, 5]); // D3 mouseup, after pointerup
  await tick(5);
  assert.deepEqual(b.previews, [[1, 2], [2, 4], [2, 5]]);
  assert.deepEqual(b.commits, [[2, 5]]);
  b.down(); b.up(); b.brush(null);
  await tick(5);
  assert.deepEqual(b.commits, [[2, 5], null]);
  b.dispose();
});

test('canceled, eventless and disposed gestures do not commit stale extents', async () => {
  const b = setup();
  b.down(); b.brush(1); b.cancel(); b.up();
  b.down(); b.up();
  await tick(5);
  b.down(); b.brush(2); b.up(); b.dispose();
  await tick(5);
  assert.deepEqual(b.commits, []);
});
