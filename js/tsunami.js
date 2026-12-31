// Ход цунами без картинки: откуда идёт, сколько волн, когда слабеет и заканчивается.
// Одни и те же числа берут симуляция, шейдеры (через TSU в sim.js) и подсказки.
export const GAP = 680;             // метров между волнами серии
export const AMPS = [1, 0.72, 0.5]; // каждая следующая волна ниже
export const DRAIN = 45;            // секунд после волны вода ещё бежит бурно и размывает
const LONGEST = 255;               // секунд от рождения до конца всей серии
const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
export const huge = (h) => smooth(28, 55, h); // та же мера, что B в TSU: 0 обычная волна, 1 мега
// hit: где берег на прямой волны (отрицательное число, ноль в центре карты)
export function plan({ hit, height, waves = 1, edge = Infinity }) {
  waves = Math.min(AMPS.length, Math.max(1, Math.round(waves)));
  const B = huge(height), from = Math.max(-edge, hit - 620 - 280 * B), speed = Math.sqrt(9.81 * 16);
  // Волна прошла берег, дальше по суше бежит уже настоящая вода. Море успокаиваем, а не гоним волну до края карты
  // После последнего удара не держим весь океан в режиме затопления до центра карты.
  // Ждём и хвост волны (hold), но всё вместе не дольше LONGEST: пятиминутная волна казалась вечной.
  const base = hit + (waves - 1) * GAP + 300 + 260 * B, spare = LONGEST * speed - (base + 360 - from);
  const fade0 = base + Math.max(0, Math.min(hold(height) * speed, spare)), fade1 = fade0 + 360;
  return { hit, height, waves, from, speed, fade0, fade1, pos: from, a: from, b: from, flood: (fade1 - from) / speed + DRAIN };
}
export const heightAt = (w, pos) => w.height * smooth(w.from, w.from + 90, pos) * (1 - smooth(w.fade0, w.fade1, pos));
// Сколько секунд море подпирает гребень: от этого зависит, сколько воды придёт на сушу.
export const hold = (h) => 44 + 6 * huge(h);
// Подпор текущей волны, 0..1: держится hold секунд и плавно спадает
export function pushAt(w) {
  if (!w.sent) return 0;
  const t = (w.pos - w.from) / w.speed - (w.sent - 1) * GAP / w.speed, T = hold(w.height);
  return t < 0 ? 0 : 1 - smooth(T * .6, T, t);
}
// Остановить: волна оседает за несколько секунд, вода с острова стекает сама
export function calm(w) { w.stopped = true; if (w.pos + 150 < w.fade1) { const k = heightAt(w, w.pos) / w.height; w.height *= Math.max(k, 0.01); w.from = w.pos - 1000; w.fade0 = w.pos; w.fade1 = w.pos + 150; } return w; }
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

// Оставляем место для гребня и четырёх полос, откуда DISPLACE берёт воду.
// В узком проливе ищем ближайший пригодный луч, сначала в выбранном направлении.
export function coast(x, z, world, ground) {
  const angle = Math.atan2(z, x);
  let best;
  for (let i = 0; i <= 72; i++) {
    const a = angle + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 72;
    const ox = Math.cos(a), oz = Math.sin(a);
    const edge = (world / 2 - 225) / Math.max(Math.abs(ox), Math.abs(oz));
    let r = world * .49;
    while (r > 100 && ground(ox * r, oz * r) < .6) r -= 4;
    if (r <= 100) continue;
    const room = edge - r;
    if (!best || room > best.room) best = { x:ox, z:oz, r, room };
    if (room >= 480) break;
  }
  return best || { x:Math.cos(angle), z:Math.sin(angle), r:100 };
}

// Гул только у уже выпущенных гребней, с затуханием к боковым краям.
export function waveSound(w, p) {
  if (!w || w.stopped || !w.sent) return 0;
  const side = Math.abs(p.z*w.dx - p.x*w.dz);
  const along = p.x*w.dx + p.z*w.dz - w.pos;
  let gain = 0;
  for (let k=0; k<w.sent; k++) {
    const d = Math.abs(along + k*GAP);
    gain = Math.max(gain, AMPS[k] * (1-smooth(0, 180+w.height*5, d)));
  }
  return gain * (1-smooth(350,1100,side)) * heightAt(w,w.pos)/w.height;
}
