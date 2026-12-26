import test from 'node:test';
import assert from 'node:assert';
import { DEFAULTS, createEngine, parseVoice } from '../public/control.js';
// Feeds [pose, x] frames 50 ms apart and collects the actions
function run(engine, frames, start = 0) {
  return frames.flatMap(([pose, x = .5], i) => engine.step(pose, x, start + i * 50).action ?? []);
}
const hold = (pose, n) => Array.from({ length: n }, () => [pose]);
const swipe = [...hold('palm', 5), ['palm', .55], ['palm', .65], ['palm', .75]];
test('a flicker does not fire, a steady hold fires once', () => {
  assert.deepEqual(run(createEngine(DEFAULTS), [...hold('thumbUp', 2), ...hold('', 20)]), []);
  assert.deepEqual(run(createEngine(DEFAULTS), hold('thumbUp', 60)), ['start']);
});
test('swipe needs enough movement and respects cooldown', () => {
  assert.deepEqual(run(createEngine(DEFAULTS), [...hold('palm', 5), ['palm', .55], ['palm', .6]]), []);
  const e = createEngine(DEFAULTS);
  assert.deepEqual(run(e, swipe), ['next']);
  assert.deepEqual(run(e, swipe, 400), []);
  assert.deepEqual(run(e, swipe, 3000), ['next']);
});
test('fist pauses until an open palm is held', () => {
  const e = createEngine(DEFAULTS);
  run(e, hold('fist', 20));
  assert.deepEqual(run(e, hold('thumbUp', 30), 2000), []);
  run(e, hold('palm', 20), 5000);
  assert.deepEqual(run(e, swipe, 8000), ['next']);
});
test('voice phrases', () => {
  assert.equal(parseVoice('Next slide, please.'), 'next');
  assert.equal(parseVoice('undo'), 'undo');
  assert.equal(parseVoice('zoom out'), 'out');
  assert.equal(parseVoice('the next slideshow'), null);
});
