// Замер скорости: игра сама запоминает, сколько кадров было сверху, пешком, в цунами и в селе. Числа без картинки.
export const SPOTS = { top: 'Сверху', walk: 'Пешком', wave: 'Цунами', mega: 'Мегацунами', mud: 'Сель' };
export class Speed {
  constructor(old) { this.d = {}; if (old && typeof old === 'object') for (const k in SPOTS) { const s = old[k]; if (s && [s.n, s.sum, s.low, s.gap].every(Number.isFinite) && s.n > 0) this.d[k] = { n: s.n, sum: s.sum, low: s.low, gap: s.gap }; } this.skip = 5; this.spot = ''; }
  // Раз в секунду: где человек, кадров за секунду и самый долгий кадр. Первые секунды после паузы и перемены не в счёт
  add(spot, fps, gap) {
    if (spot !== this.spot) { this.spot = spot; this.skip = Math.max(this.skip, 2); } if (this.skip > 0) { this.skip--; return; } if (!SPOTS[spot] || !(fps > 0)) return;
    const s = this.d[spot] ||= { n: 0, sum: 0, low: 1e9, gap: 0 }; if (s.n >= 600) { s.n /= 2; s.sum /= 2; } // старое забывается
    s.n++; s.sum += fps; s.low = Math.min(s.low, fps); s.gap = Math.max(s.gap, gap || 0);
  }
  rest(sec = 5) { this.skip = Math.max(this.skip, sec); }
  get lines() { return Object.keys(SPOTS).filter((k) => this.d[k]?.n >= 3).map((k) => { const s = this.d[k]; return `${SPOTS[k]}: в среднем ${Math.round(s.sum / s.n)}, худшая секунда ${Math.round(s.low)}, самый долгий кадр ${Math.round(s.gap)} мс`; }); }
  save() { return this.d; }
}
