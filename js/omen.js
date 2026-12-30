// Редкое цунами в «Выживании»: когда придёт, как предупредит и какая высота спасёт. Числа без картинки.
import { DAY } from './life.js';
export const QUAKE = 6, EBB = 55, LOW = 5; // секунд трясёт, секунд море отходит до появления волны, на сколько метров падает вода
export const FIRST = [1.4, 2.4], LATER = [2.2, 4.5]; // через сколько суток игры приходит первая волна и следующие
const between = ([a, b], r) => a + (b - a) * r;
export const next = (clock, first, rand = Math.random) => clock + DAY * between(first ? FIRST : LATER, rand());
// Какая волна придёт: чаще невысокая. safe: высота, на которой не достанет
export function wave(rand = Math.random) { const height = Math.round(10 + 16 * rand() ** 1.6), waves = rand() < 0.35 ? 2 : 1; return { height, waves, safe: Math.ceil((height * 1.25 + 4) / 5) * 5 }; }
export class Omen {
  constructor(w) { Object.assign(this, w); this.t = 0; this.stage = 'quake'; }
  // Возвращает имя события, когда начинается новая часть: ebb (море уходит), wave (пора пускать волну)
  step(dt) { this.t += dt; const now = this.t < QUAKE ? 'quake' : this.t < QUAKE + EBB ? 'ebb' : 'wave'; if (now === this.stage) return ''; this.stage = now; return now; }
  get shake() { return this.stage === 'quake' ? Math.sin(Math.PI * Math.min(1, this.t / QUAKE)) : 0; }
}
