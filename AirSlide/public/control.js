// Pure gesture and voice logic, so it can be tested without a camera
export const DEFAULTS = { hand: 'right', confidence: .7, stable: 180, hold: 2000, swipe: .18, cooldown: 900,
  map: { two: 'pen', three: 'high', horns: 'erase', thumbUp: 'start', thumbDown: 'stop' } };
export function createEngine(s) {
  let pose = '', seen = '', seenAt = 0, since = 0, fired = false, paused = false, trail = [], cool = 0;
  return {
    reset() { pose = seen = ''; trail = []; },
    step(raw, x, now) {
      let changed = false, action = null;
      if (raw !== seen) { seen = raw; seenAt = now; }
      if (seen !== pose && now - seenAt >= s.stable) { pose = seen; since = now; fired = false; trail = []; changed = true; }
      const held = now - since;
      if (pose === 'fist' && held >= s.hold) paused = true;
      if (pose === 'palm' && paused && held >= s.hold) { paused = false; trail = []; }
      if (!paused) {
        if (s.map[pose] && !fired && held >= s.hold) { fired = true; action = s.map[pose]; }
        if (pose === 'palm' && raw === 'palm' && now >= cool) {
          trail = [...trail.filter(t => now - t[0] < 400), [now, x]];
          const dx = x - trail[0][1];
          if (Math.abs(dx) > s.swipe) { action = dx > 0 ? 'next' : 'prev'; cool = now + s.cooldown; trail = []; }
        }
      }
      return { pose, paused, changed, action, steady: raw === pose && !paused };
    }
  };
}
const VOICE = { 'next slide': 'next', 'previous slide': 'prev', 'first slide': 'first', 'last slide': 'last', 'start slideshow': 'start', 'stop slideshow': 'stop',
  'black screen': 'black', 'blank screen': 'black', 'zoom in': 'in', 'zoom out': 'out', undo: 'undo', redo: 'redo', 'show pointer': 'laser', 'hide pointer': 'hide' };
export function parseVoice(text) {
  const t = ` ${String(text).toLowerCase().replace(/[^a-z ]/g, ' ')} `;
  return Object.entries(VOICE).find(([w]) => t.includes(` ${w} `))?.[1] ?? null;
}
