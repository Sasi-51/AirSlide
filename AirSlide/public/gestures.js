export const d = (a, b) => Math.hypot((a.x - b.x) * 16, (a.y - b.y) * 9);
export function classify(p) {
  const palm = d(p[0], p[9]), up = [8, 12, 16, 20].map(i => d(p[i], p[0]) > d(p[i - 2], p[0]) * 1.15);
  const [i, m, r, k] = up, thumb = d(p[4], p[17]) > d(p[3], p[17]) * 1.1;
  if (d(p[4], p[8]) < palm * .3 && m && r && k) return 'pinch';
  if (i && m && r && k) return 'palm';
  if (i && m && !r && !k) return 'two';
  if (i && m && r && !k) return 'three';
  if (i && !m && !r && k) return 'horns';
  if (i && !m && !r && !k) return 'point';
  if (up.some(Boolean)) return '';
  const dy = (p[4].y - p[2].y) * 9;
  return thumb && dy < -palm * .6 ? 'thumbUp' : thumb && dy > palm * .6 ? 'thumbDown' : 'fist';
}
