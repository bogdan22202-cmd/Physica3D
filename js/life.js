// Выживание: здоровье, сытость, вода и тепло. Здесь только числа, без картинки, поэтому всё проверяется в node.
import { airAt } from './climate.js';
export const DAY_MINUTES = 30, DAY = DAY_MINUTES * 60; // сутки в секундах игры
export const FUEL = 120, FUEL_MAX = 900, REGROW = DAY; // доска горит две минуты, ягоды отрастают за сутки
const clamp = (v, a = 0, b = 100) => Math.min(b, Math.max(a, v));
const DROP = { food: 4.0, water: 5.2 }; // сколько процентов уходит за минуту
// Инструменты выживания: из чего делаются и сколько ударов служат
export const CRAFT = {
  axe: { name: 'Топор', stick: 2, flint: 2, uses: 90, why: 'рубить деревья и лёд, добывать доски' },
  dig: { name: 'Лопата', stick: 2, flint: 1, uses: 120, why: 'копать' },
  pick: { name: 'Кирка', stick: 3, flint: 3, uses: 260, why: 'рубить пещеры, шахты и камень' },
  rod: { name: 'Удочка', stick: 3, flint: 0, uses: 20, why: 'ловить рыбу в реке, озере или проруби' },
};
export const canCraft = (kind, stock) => stock.stick >= CRAFT[kind].stick && stock.flint >= CRAFT[kind].flint;
export function craft(kind, stock, tools) { if (!canCraft(kind, stock) || tools[kind] >= CRAFT[kind].uses) return false; stock.stick -= CRAFT[kind].stick; stock.flint -= CRAFT[kind].flint; tools[kind] = CRAFT[kind].uses; return true; }
// Удар инструментом. true: он только что сломался
export function wearTool(kind, tools) { if (!(tools[kind] > 0)) return false; if (--tools[kind] > 0) return false; delete tools[kind]; return true; }
export const WHY = { cold: 'Ты замёрз', thirst: 'Ты умер от жажды', hunger: 'Ты умер от голода', fall: 'Ты разбился', icicle: 'Тебя убила сосулька', flow: 'Тебя убил поток', slide: 'Тебя накрыла лавина', drown: 'Ты захлебнулся', wave: 'Тебя унесло цунами', mud: 'Тебя накрыл сель', fire: 'Ты сгорел', lava: 'Ты сгорел в лаве', cave: 'Тебя завалило' };

// Градусы, которые чувствует человек. fire: метры до горящего костра
export function feels({ winter, air = winter ? -7 : 18, hour, y = 0, wind = 0, rain = 0, roof = false, depth = 0, fire = Infinity, run = false, shelter = 0, hearth = false, place = null, cave = null }) {
  const cover = shelter ? 0.25 * (1 - shelter) + 0.03 : roof ? 0.25 : 1, sun = Math.sin((hour - 8) / 24 * 2 * Math.PI); // теплее всего в 14 часов
  let t = air + (place ? airAt({ ...place, air: 0, hour, y, winter, rain: 0 }) : (winter ? 4 : 6) * sun - Math.max(0, y) * 0.03) - 2 * Math.min(4, wind) * cover - 3 * rain * cover + (run ? 3 : 0) + (winter ? 9 : 2) * shelter; // стены и крыша держат тепло
  if (cave) t += (cave.t - t) * cave.k; // под землёй ни мороза, ни жары
  if (depth > 0.5) t = Math.min(t - 6, winter && !(cave?.k > 0.5) ? -45 : 6);
  if (fire < 10 && depth <= 0.5) t = Math.max(t, Math.min(30, t + 40 / (1 + (fire / 3.5) ** 2)));
  if (hearth && shelter && depth <= 0.5) t = Math.max(t, 12 + 12 * shelter); // костёр греет весь дом
  return t;
}
export const berryBush = (x, z) => { const v = Math.sin(x * 12.99 + z * 78.23) * 43758.5; return v - Math.floor(v) < 0.45; };

export class Life {
  constructor(saved = {}) {
    for (const k of ['hp', 'food', 'water', 'warm']) this[k] = Number.isFinite(saved[k]) ? clamp(saved[k]) : k === 'hp' ? 100 : 85;
    this.time = Math.max(0, +saved.time || 0); this.clock = Math.max(this.time, +saved.clock || 0); // clock не сбрасывается со смертью: по нему растут ягоды
    this.wave = Math.max(0, +saved.wave || 0); /* когда придёт цунами, по clock */ this.vent = Math.max(0, +saved.vent || 0); /* когда проснётся вулкан */ this.eaten = new Map(Array.isArray(saved.eaten) ? saved.eaten : []); this.seed = saved.seed; this.pos = saved.pos || null; this.hour = Number.isFinite(saved.hour) ? saved.hour : 9; this.dead = saved.dead || ''; this.t = 10; this.village = saved.village || null; this.trend = 0;
  }
  save() { const { seed, hp, food, water, warm, time, clock, pos, hour, dead, wave, vent } = this; return { village: this.village, wave, vent, seed, hp, food, water, warm, time, clock, pos, hour, dead, eaten: [...this.eaten] }; }
  get day() { return Math.floor(this.time / DAY) + 1; }
  update(dt, env) {
    if (this.dead || !(dt > 0)) return; const m = dt / 60, work = env.run ? 1.35 : 1; this.time += dt; this.clock += dt;
    this.food = clamp(this.food - DROP.food * work * m); this.water = clamp(this.water - DROP.water * work * m * (env.winter ? 0.8 : 1));
    this.t = feels(env); this.trend = this.t < 9 ? Math.max(-45, (this.t - 9) * 0.55) : Math.min(60, (this.t - 9) * 2.2); this.warm = clamp(this.warm + this.trend * m);
    const cold = this.warm ? 0 : 10, dry = this.water ? 0 : 7, empty = this.food ? 0 : 4; this.hurt((cold + dry + empty) * m, cold ? 'cold' : dry ? 'thirst' : 'hunger');
    if (env.depth > 0.8 && env.flow > 5) this.hurt((env.flow - 5) * 2.2 * dt, env.flood ? 'wave' : 'flow'); // бурный поток бьёт о камни
    else if (env.mire > 0.4 && env.depth > 0.5 && env.flow > 2) this.hurt((env.flow - 1) * 3 * env.mire * dt, env.flood ? 'wave' : 'mud'); // грязь несёт камни и брёвна
    if (this.food > 30 && this.water > 30 && this.warm > 30) this.hp = clamp(this.hp + 6 * m);
  }
  hurt(n, why) { if (this.dead || !(n > 0)) return; this.hp = clamp(this.hp - n); this.hit = (this.hit || 0) + n; if (this.hp <= 0) this.dead = why; }
  land(speed) { if (speed > 9.5) this.hurt((speed - 9.5) * 9, 'fall'); } // безопасно примерно с трёх метров
  ripe(id) { const t = this.eaten.get(id); return t === undefined || this.clock - t > REGROW; }
  eat(id) { if (!this.ripe(id)) return false; this.eaten.set(id, this.clock); for (const [k, t] of this.eaten) if (this.clock - t > REGROW) this.eaten.delete(k); this.food = clamp(this.food + 18); this.water = clamp(this.water + 4); return true; }
  fish(cooked) { this.food = clamp(this.food + (cooked ? 38 : 12)); if (cooked) this.warm = clamp(this.warm + 6); }
  drink(winter) { this.water = clamp(this.water + 22); if (winter) this.warm = clamp(this.warm - 3); }
  eatSnow() { this.water = clamp(this.water + 7); this.warm = clamp(this.warm - 4); }
  revive() { Object.assign(this, { hp: 100, food: 70, water: 70, warm: 85, time: 0, dead: '', pos: null, hour: 9 }); }
}
export const lived = (time) => { const d = Math.floor(time / DAY), h = Math.floor(time / DAY * 24) % 24, w = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c; return (d ? `${d} ${w(d, 'день', 'дня', 'дней')} ` : '') + `${h} ${w(h, 'час', 'часа', 'часов')}`; };
