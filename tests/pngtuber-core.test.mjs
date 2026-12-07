import assert from 'node:assert/strict';
import test from 'node:test';
import LayeredCore from '../live2d-widget/src/pngtuber/layered-core.js';

function core(metadata) {
  // Exercise state selection without a canvas or browser animation loop.
  return Object.assign(Object.create(LayeredCore.prototype), { layeredMetadata: metadata });
}

test('costume count alone does not imply emotions', () => {
  const renderer = core({ state_count: 6 });
  assert.equal(renderer.layeredEmotionSupported(), false);
  assert.equal(renderer.layeredEmotionTarget('happy'), null);
});

test('emotion mappings must identify an existing state', () => {
  const renderer = core({ state_count: 2, emotion_mappings: {
    happy: { state_index: 1 }, sad: { state_index: 7 }, angry: -1,
  } });
  assert.equal(renderer.layeredEmotionSupported(), true);
  assert.equal(renderer.layeredEmotionTarget('happy'), 1);
  assert.equal(renderer.layeredEmotionTarget('sad'), null);
  assert.equal(renderer.layeredEmotionTarget('angry'), null);
  assert.equal(renderer.layeredEmotionTarget('unknown'), null);
});
