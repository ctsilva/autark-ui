import assert from 'node:assert/strict';
import test from 'node:test';
import { choice, choices, flag, list, segmented, toggles } from '../dist/index.js';

class Element extends EventTarget {
  children = [];
  attributes = new Map();
  setAttribute(key, value) { this.attributes.set(key, value); }
  append(child) { this.children.push(child); }
  click() { if (!this.disabled) this.dispatchEvent(new Event('click')); }
}

test('buttons keep their identity, update labels and disabled states, and detach cleanly', t => {
  const original = globalThis.document;
  globalThis.document = { createElement: () => new Element() };
  t.after(() => {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  });
  const modes = choice(['2d','3d'], '3d');
  const settings = choices({ mode:modes, layers:list(choice(['depth','risk'], 'depth'), ['depth'], { minimum:1 }), locked:flag() });
  const mode = segmented(settings, 'mode', { label:'Mode', text:id=>id, disabled:(_, state)=>state.locked });
  const layers = toggles(settings, 'layers', { label:'Layers', text:id=>id, title:(id,on)=>on ? 'Hide '+id : 'Show '+id });
  const [depth, risk] = layers.element.children;
  assert.equal(depth.disabled, true);
  assert.equal(risk.title, 'Show risk');
  risk.click();
  assert.deepEqual(settings.value.layers, ['depth','risk']);
  assert.equal(depth.disabled, false);
  assert.equal(risk.title, 'Hide risk');
  depth.click();
  assert.deepEqual(settings.value.layers, ['risk']);
  assert.equal(risk.disabled, true);
  const [flat] = mode.element.children;
  flat.click();
  assert.equal(flat.attributes.get('aria-pressed'), 'true');
  settings.set('locked', true);
  assert.equal(flat.disabled, true);
  assert.equal(flat, mode.element.children[0]);
  layers.dispose();
  depth.click();
  assert.deepEqual(settings.value.layers, ['risk']);
  mode.dispose();
});
