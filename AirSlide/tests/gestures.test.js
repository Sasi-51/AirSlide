import test from 'node:test';
import assert from 'node:assert';
import { classify } from '../public/gestures.js';
function hand(up, thumb = false) {
  const p = Array.from({ length: 21 }, () => ({ x: .5, y: .8 }));
  p[9] = { x: .5, y: .6 }; p[17] = { x: .6, y: .65 };
  [8, 12, 16, 20].forEach((t, i) => { p[t - 2] = { x: .45 + i * .03, y: .55 }; p[t] = { x: .45 + i * .03, y: up[i] ? .35 : .65 }; });
  p[3] = { x: .45, y: .7 }; p[4] = thumb ? { x: .3, y: .65 } : { x: .55, y: .7 };
  return p;
}
for (const [name, up] of [['palm', [1, 1, 1, 1]], ['two', [1, 1, 0, 0]], ['point', [1, 0, 0, 0]], ['three', [1, 1, 1, 0]], ['horns', [1, 0, 0, 1]], ['fist', [0, 0, 0, 0]]])
  test(name, () => assert.equal(classify(hand(up)), name));
test('thumb up and down', () => {
  const p = hand([0, 0, 0, 0], true); p[2] = { x: .4, y: .75 }; p[4] = { x: .3, y: .5 };
  assert.equal(classify(p), 'thumbUp');
  p[4] = { x: .3, y: .98 }; assert.equal(classify(p), 'thumbDown');
});
