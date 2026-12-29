// Ход цунами без картинки: откуда идёт, сколько волн, когда слабеет и заканчивается.
// Одни и те же числа берут симуляция, шейдеры (через TSU в sim.js) и подсказки.
export const GAP = 680;             // метров между волнами серии
export const AMPS = [1, 0.72, 0.5]; // каждая следующая волна ниже
export const DRAIN = 45;            // секунд после волны вода ещё бежит бурно и размывает
const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
export const huge = (h) => smooth(28, 55, h); // та же мера, что B в TSU: 0 обычная волна, 1 мега
// hit: где берег на прямой волны (отрицательное число, ноль в центре карты)
export function plan({ hit, height, waves = 1 }) {
  waves = Math.min(AMPS.length, Math.max(1, Math.round(waves)));
  const B = huge(height), from = hit - 620 - 280 * B, speed = 22 + 0.15 * height;
  // Волна прошла берег, дальше по суше бежит уже настоящая вода. Море успокаиваем, а не гоним волну до края карты
  const fade0 = -hit * (0.35 + 0.55 * B) + (waves - 1) * GAP, fade1 = fade0 + 600;
  return { hit, height, waves, from, speed, fade0, fade1, pos: from, a: from, b: from, flood: (fade1 - from) / speed + DRAIN };
}
export const heightAt = (w, pos) => w.height * smooth(w.from, w.from + 90, pos) * (1 - smooth(w.fade0, w.fade1, pos));
// Остановить: волна оседает за несколько секунд, вода с острова стекает сама
export function calm(w) { if (w.pos + 150 < w.fade1) { const k = heightAt(w, w.pos) / w.height; w.height *= Math.max(k, 0.01); w.from = w.pos - 1000; w.fade0 = w.pos; w.fade1 = w.pos + 150; w.stopped = true; } return w; }
// Что сейчас происходит, для подсказок: draw море отходит, near волна у берега, land на суше, next подходит ещё одна
export function phase(w) {
  const near = w.speed * 9; if (w.stopped) return 'calm';
  if (w.pos < w.hit - near) return 'draw'; if (w.pos < w.hit) return 'near';
  for (let k = 1; k < w.waves; k++) { const p = w.pos - k * GAP; if (p > w.hit - near && p < w.hit) return 'next' + (k + 1); }
  return 'land';
}
const num = (v, d = 1) => v.toLocaleString('ru-RU', { maximumFractionDigits: d });
export function report(t) {
  const soil = t.soil >= 1e6 ? num(t.soil / 1e6) + ' млн м³' : num(Math.round(t.soil / 1e3), 0) + ' тыс. м³';
  if (!(t.area > 0.05)) return 'Волна ушла, суша почти не пострадала';
  return `Затоплено ${num(t.area, t.area < 10 ? 1 : 0)} га, вода дошла до высоты ${num(t.top, 0)} м, сдвинуто земли ${soil}` + (t.trees > 0 ? `, унесено деревьев около ${num(t.trees, 0)}` : '') + (t.rocks > 0 ? `, сорвано с места камней ${num(t.rocks, 0)}` : '');
}
