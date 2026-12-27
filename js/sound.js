// Звук целиком синтезируется: прибой, река, ветер, копание. Громкость идёт от симуляции рядом с камерой.
export class Sound {
  constructor(on) { this.on = on; this.t = 0; }
  start() {
    if (this.c || !this.on) { if (this.on) this.c?.resume?.(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const c = this.c = new A(), n = c.sampleRate * 4, buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    let p = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; p = p * 0.93 + w * 0.07; d[i] = p * 2.2 + w * 0.25; }
    const m = Math.floor(n / 8); for (let i = 0; i < m; i++) { const k = i / m; d[i] = d[i] * k + d[n - m + i] * (1 - k); } // стык петли без щелчка
    this.out = c.createGain(); this.out.gain.value = 0.55; this.out.connect(c.destination);
    const chain = (type, f, q, rate, end = n - m) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; s.loopEnd = end / c.sampleRate; s.playbackRate.value = rate; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(this.out); s.start(0, Math.random() * 2); return { g: g.gain, f: b.frequency, r: s.playbackRate }; };
    this.sea = chain('lowpass', 620, 0.3, 0.8); this.river = chain('bandpass', 1300, 0.5, 1.15); this.wind = chain('bandpass', 330, 0.8, 0.55); this.dig = chain('lowpass', 420, 1.2, 0.7); this.pour = chain('bandpass', 1900, 0.9, 1.3);
  }
  toggle() { this.on = !this.on; if (this.on) this.start(); else this.c?.suspend(); }
  pause(h) { if (this.c) h || !this.on ? this.c.suspend() : this.c.resume(); }
  update(sim, S, cam, dt) {
    if (!this.c || !this.on) return; this.t += dt; const c = this.c.currentTime, v = sim.vals, set = (p, x) => p.setTargetAtTime(x, c, 0.18);
    const h = Math.max(0, cam.position.y - Math.max(0, v[12])), near = 1 / (1 + h / 45), run = S.speed ? 1 : 0;
    set(this.sea.g, run * Math.max(1.5 * (S.roar || 0), Math.min(1, v[21] / 9) * near) * (0.55 + 0.35 * Math.sin(this.t * 0.75) + 0.12 * Math.sin(this.t * 1.7)));
    set(this.river.g, run * Math.min(0.6, v[20] / 14) * near); set(this.wind.g, 0.10 + 0.22 * Math.min(1, Math.max(0, cam.position.y) / 160) * (0.8 + 0.3 * Math.sin(this.t * 0.31)) + (sim.rain ? 0.16 : 0));
    set(this.wind.f, sim.rain ? 900 : 300 + 80 * Math.sin(this.t * 0.23)); const use = S.down;
    set(this.dig.g, use && S.tool < 3 ? 0.5 + 0.35 * Math.sin(this.t * 23) * Math.sin(this.t * 7.3) : 0); set(this.pour.g, use && S.tool === 3 ? 0.4 : 0);
  }
}
