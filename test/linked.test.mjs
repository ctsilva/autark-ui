import assert from 'node:assert/strict';
import test from 'node:test';
import { linked } from '../dist/index.js';

test('hover replays on connect, skips its origin and echoes, and frees replaced views', () => {
  const hover = linked({ initial: null, equals: Object.is });
  const calls = [];
  const off = hover.connect('chart', id => { calls.push(['old',id]); hover.publish(99); });
  hover.publish(7,'map');
  hover.publish(7,'map');
  const offNew = hover.connect('chart', id => calls.push(['new',id]));
  off(); // an older chart finished tearing down
  hover.publish(8,'map');
  hover.publish(9,'chart');
  offNew();
  hover.publish(10);
  assert.deepEqual(calls, [['old',null], ['old',7], ['new',7], ['new',8]]);
  assert.equal(hover.value, 10);
});

test('disconnecting and replacing a target during delivery updates the new target exactly once', () => {
  const link = linked({ initial: 0 });
  const received = [];
  link.connect('map', () => {
    off();
    link.connect('chart', n => received.push(n));
  }, {replay:false});
  const off = link.connect('chart', () => assert.fail('detached target called'), {replay:false});
  link.publish(1);
  assert.deepEqual(received, [1]);
});
