// Дамбы из брёвен и камня: сколько напора держат, как рушатся по участкам. Только числа, без картинки.
export const STRONG = {
  log: { name: 'Брёвна', hold: 5.5, say: 'держит обычную реку и сель послабее' },
  stone: { name: 'Камень', hold: 13, say: 'держит сель и небольшое цунами' },
}; // hold: метров водяного столба (перепад плюс удар потока)
export const PIECE = 9; // метров в одном участке: ломается он, а не вся дамба
const len = (s) => Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z);
export const pieces = (s) => Math.max(1, Math.round(len(s) / PIECE));
export const strong = (s) => s.kind === 'dam' && !!STRONG[s.mat];
export const broken = (s, i) => !!s.gone?.includes(i);
// Участок, которому принадлежит точка (x, z)
export function pieceAt(s, x, z) { const dx = s.b.x - s.a.x, dz = s.b.z - s.a.z, l = dx * dx + dz * dz || 1, t = ((x - s.a.x) * dx + (z - s.a.z) * dz) / l, n = pieces(s); return Math.min(n - 1, Math.max(0, Math.floor(t * n))); }
export function middle(s, i) { const t = (i + 0.5) / pieces(s), l = len(s) || 1; return { x: s.a.x + (s.b.x - s.a.x) * t, z: s.a.z + (s.b.z - s.a.z) * t, nx: -(s.b.z - s.a.z) / l, nz: (s.b.x - s.a.x) / l }; }
const hash = (x, z) => { const v = Math.sin(x * 12.9 + z * 78.2) * 43758.5; return v - Math.floor(v); };
// Напор на участок: a и b это вода по обе стороны { g земля, d глубина, vx, vz }
export function load(s, a, b) {
  // На стену давит только поток, направленный к ней. Пробы a и b
  // берутся по разные стороны вдоль -n и +n в Sim.sampleTimber.
  const {nx, nz} = middle(s, 0);
  const push = (q, side) => {
    if (q.d <= .05) return 0;
    const height = s.crest - q.g;
    if (height <= 0) return 0;
    const speed = Math.max(0, side * (nx * q.vx + nz * q.vz));
    return .14 * speed ** 2 * Math.min(1, q.d / Math.max(1, height));
  };
  // Грунт с высокой стороны поддерживает заглублённую часть стены.
  const foot = Math.max(a.g, b.g);
  const head = q => q.d > .05 ? Math.max(0, Math.min(q.g + q.d, s.crest) - foot) : 0;
  return Math.abs(head(a) + push(a, 1) - (head(b) + push(b, -1)));
}
// Износ участка за dt секунд. true: участок рухнул
export function strainPiece(s, i, a, b, dt) {
  if (!strong(s) || broken(s, i)) return false; const m = middle(s, i), hold = STRONG[s.mat].hold * (0.85 + 0.3 * hash(m.x, m.z)), over = load(s, a, b) / hold - 1; s.hurt ||= {}; const was = s.hurt[i] || 0;
  if (over > 0) s.hurt[i] = was + Math.min(over, 2) * 0.55 * dt; if (!(s.hurt[i] > 1)) return false;
  (s.gone ||= []).push(i); delete s.hurt[i]; for (const j of [i - 1, i + 1]) if (j >= 0 && j < pieces(s) && !broken(s, j)) s.hurt[j] = Math.min(0.9, (s.hurt[j] || 0) + 0.22); // пролом расшатывает соседей
  return true;
}
export const worn = (s) => { const n = pieces(s), g = s.gone?.length || 0, h = Object.values(s.hurt || {}).reduce((a, x) => a + Math.min(1, x), 0); return Math.min(1, (g + h) / n); };
export function repair(s) { delete s.gone; delete s.hurt; }
