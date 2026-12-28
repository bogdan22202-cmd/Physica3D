// Рыбалка: заброс, ожидание, поклёвка, подсечка. Только числа, поэтому проверяется в node.
export const BITE = 1.5, LINE = 13; // сколько секунд рыба держит наживку; на сколько метров достаёт леска
export class Angler {
  constructor(rand = Math.random) { this.rand = rand; this.state = ''; this.t = 0; }
  // depth: глубина воды, hole: прорубь, flow: скорость течения
  cast(x, z, y, { depth, hole = false, flow = 0 }) { this.state = 'fly'; this.t = 0; this.x = x; this.z = z; this.y = y; this.hole = hole; this.luck = Math.min(1, 0.45 + depth * 0.18) * (flow > 3 ? 0.5 : 1); this.wait = (5 + this.rand() * 11) / (hole ? 1.25 : 1) / (0.6 + 0.4 * this.luck); this.nib = this.wait * (0.35 + 0.4 * this.rand()); return true; }
  // Возвращает событие: 'plop' поплавок упал, 'nibble' проба, 'bite' клюёт, 'lost' сорвалась
  update(dt) {
    if (!this.state) return ''; this.t += dt;
    if (this.state === 'fly') { if (this.t < 0.55) return ''; this.state = 'wait'; this.t = 0; return 'plop'; }
    if (this.state === 'wait') { if (this.nib && this.t > this.nib) { this.nib = 0; this.dip = 0.35; return 'nibble'; } if (this.t > this.wait) { this.state = 'bite'; this.t = 0; return 'bite'; } }
    else if (this.state === 'bite' && this.t > BITE) { this.state = 'wait'; this.t = 0; this.wait = 6 + this.rand() * 9; this.nib = 0; return 'lost'; }
    this.dip = Math.max(0, (this.dip || 0) - dt); return '';
  }
  // Подсечка: рыба только во время поклёвки
  pull() { const got = this.state === 'bite'; this.state = ''; return got; }
  get sink() { return this.state === 'bite' ? 0.16 + 0.05 * Math.sin(this.t * 22) : this.dip > 0 ? 0.05 : 0; }
}
