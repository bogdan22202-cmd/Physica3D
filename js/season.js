// Смена сезонов: числа без картинки. Зима, весна (сперва оттепель, потом зелень), лето, осень.
export const SEASONS = ['winter', 'thaw', 'summer', 'autumn'], NAME = { winter: 'Зима', thaw: 'Весна', summer: 'Лето', autumn: 'Осень' };
export const LONG = { creative: 600, survival: 1800 }; // секунд игры на один сезон: в «Выживании» это сутки
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export class Year {
  constructor(old, first = 'winter') { const i = SEASONS.indexOf(old?.name); this.i = i >= 0 ? i : Math.max(0, SEASONS.indexOf(first)); this.t = clamp(+old?.t || 0, 0, 1e5); this.years = Math.max(0, +old?.years || 0); this.green = !!old?.green; }
  save() { return { name: this.name, t: +this.t.toFixed(1), years: this.years, green: this.green }; }
  get name() { return SEASONS[this.i]; }
  // Снег и лёд есть зимой и в оттепель, пока всё не растаяло
  get cold() { return this.name === 'winter' || this.name === 'thaw' && !this.green; }
  set(name) { const i = SEASONS.indexOf(name); if (i < 0 || i === this.i) return false; this.i = i; this.t = 0; this.green = false; return true; }
  // melt: сколько снега сошло (0..1). hold: сезон закреплён. Возвращает имя события: сезон или green (весна зазеленела)
  step(dt, long, hold, melt = 1) {
    if (!(dt > 0)) return ''; this.t = hold ? Math.min(long,this.t+dt) : this.t+dt;
    if (this.name === 'thaw' && !this.green && melt > 0.97) { this.green = true; return 'green'; } // лето не настанет, пока лежит снег
    if (hold || this.t < long || this.name === 'thaw' && !this.green) return '';
    this.i = (this.i + 1) % 4; this.t = clamp(this.t-long,0,dt); this.green = false; if (this.i === 0) this.years++; return this.name;
  }
  // Насколько листва пожелтела: осенью за первую половину сезона
  autumn(long) { return this.name === 'autumn' ? clamp(this.t / (Math.min(long, 900) * 0.5), 0, 1) : 0; }
  // Средняя температура воздуха днём у моря
  air(long) { const k = clamp(this.t / long, 0, 1); return this.name === 'winter' ? -7 : this.name === 'thaw' ? this.green ? 9 + 5 * k : 6 : this.name === 'summer' ? 18 : 13 - 9 * k; }
}
