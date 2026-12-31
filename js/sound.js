// Звук целиком синтезируется: прибой, река, ветер, копание. Громкость идёт от симуляции рядом с камерой.
export class Sound {
  constructor(on) { this.on = on; this.t = 0; }
  start() {
    if (this.c || !this.on) { if (this.on) this.c?.resume?.(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const c = this.c = new A(), n = c.sampleRate * 4, buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    let p = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; p = p * 0.93 + w * 0.07; d[i] = p * 2.2 + w * 0.25; }
    const m = Math.floor(n / 8); for (let i = 0; i < m; i++) { const k = i / m; d[i] = d[i] * k + d[n - m + i] * (1 - k); } // стык петли без щелчка
    this.buf = buf; this.out = c.createGain(); this.out.gain.value = 0.55; this.out.connect(c.destination);
    const chain = (type, f, q, rate, end = n - m) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; s.loopEnd = end / c.sampleRate; s.playbackRate.value = rate; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(this.out); s.start(0, Math.random() * 2); return { g: g.gain, f: b.frequency, r: s.playbackRate }; };
    this.sea = chain('lowpass', 620, 0.3, 0.8); this.river = chain('bandpass', 1300, 0.5, 1.15); this.wind = chain('bandpass', 330, 0.8, 0.55); this.howl = chain('bandpass', 620, 9, 0.9); this.leaves = chain('highpass', 2600, 0.4, 1); this.dig = chain('lowpass', 420, 1.2, 0.7); this.fall = chain('lowpass', 170, 0.9, 0.42); this.pour = chain('bandpass', 1900, 0.9, 1.3);
  }
  // Отдельный удар: шум с быстрым затуханием и низкий тон
  step(kind,level){
    this.hit(kind,level);
    if(['snow','gravel','splash','ice'].includes(kind))this.hit(kind,level*.44,.055+Math.random()*.04);
  }
  hit(kind, k = 1, delay = 0) {
    if (!this.c || !this.on || k <= 0) return; const [f, q, len, vol, tone, tv] = {
      snow:[1820,.62,.24,.72,88,.09], ice:[3100,3,.12,.58,530,.095],
      wood:[430,1.8,.19,.86,156,.26], rock:[1300,1.3,.11,.69,240,.14],
      grass:[2600,.52,.19,.39,92,.09], earth:[345,.86,.14,.61,84,.14],
      gravel:[2300,1.3,.17,.77,145,.08], sand:[940,.7,.23,.48,74,.08],
      splash:[1170,.44,.32,.83,310,.09], iceCrack:[3600,2,.34,1.25,810,.24],
      creak:[640,5,.42,.62,205,.16], drip:[2600,9,.07,.42,1150,.13], flump:[420,.5,.5,.75,60,.16], slide:[2900,.9,.26,.42,0,0], roar:[95,.5,2.6,1.5,38,.7],
      iceGroan:[185,3,.92,.46,112,.21], shatter:[2150,.6,.64,1.65,122,.56],
      gulp: [520, 3, 0.16, 0.7, 250, 0.35], bite: [1900, 1.1, 0.08, 0.6, 0, 0], hurt: [210, 0.8, 0.22, 1, 92, 0.45], crackle: [2700, 1.6, 0.05, 0.5, 0, 0], chop: [1500, 1.2, 0.09, 0.9, 190, 0.5], crack: [900, 0.8, 0.5, 1, 90, 0.4], thud: [160, 0.7, 0.7, 1.6, 48, 0.9], push: [260, 0.8, 0.16, 0.6, 90, 0.25], stone: [700, 2, 0.14, 0.7, 120, 0.3], dig: [520, 0.7, 0.22, 0.8, 0, 0], build: [1900, 2, 0.07, 0.7, 260, 0.45], miss: [420, 0.6, 0.18, 0.18, 0, 0] }[kind], c = this.c, t = c.currentTime + delay, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.buf; s.playbackRate.value = 0.9 + Math.random() * 0.25; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(vol * k, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(b).connect(g).connect(this.out); s.start(t, Math.random() * 3, len + 0.05);
    if (tone) { const o = c.createOscillator(), h = c.createGain(); o.frequency.setValueAtTime(tone * (0.95 + Math.random() * 0.1), t); o.frequency.exponentialRampToValueAtTime(tone * 0.55, t + len * 1.4); h.gain.setValueAtTime(tv * k, t); h.gain.exponentialRampToValueAtTime(0.001, t + len * 1.5); o.connect(h).connect(this.out); o.start(t); o.stop(t + len * 1.6); }
  }
  toggle() { this.on = !this.on; if (this.on) this.start(); else this.c?.suspend(); }
  pause(h) { if (this.c) h || !this.on ? this.c.suspend() : this.c.resume(); }
  update(sim, S, view, dt) {
    if (!this.c || !this.on) return; this.t += dt; const cam = view.cam, c = this.c.currentTime, v = sim.vals, set = (p, x) => p.setTargetAtTime(x, c, 0.18);
    const h = Math.max(0, cam.position.y - Math.max(0, v[12])), near = 1 / (1 + h / 45), run = S.speed ? 1 : 0; this.rain = sim.rain && view.weather ? view.weather.at(cam.position.x, cam.position.z) : 0; const out = 1 - 0.94 * (S.muff || 0); this.rain *= out; // под землёй ветра и дождя почти не слышно
    set(this.sea.g, out * run * Math.max(1.5 * (S.roar || 0), Math.min(1, v[21] / 9) * near) * (0.55 + 0.35 * Math.sin(this.t * 0.75) + 0.12 * Math.sin(this.t * 1.7)));
    set(this.river.g, out * run * Math.min(0.6, v[20] / 14) * near);
    // ветер: сила у ушей берётся из карты ветра (на вершине сильнее, за горой тихо), порывы плавают, на высоте появляется свист
    const t = this.t, gust = 0.72 + 0.28 * Math.sin(t * 0.43) * Math.sin(t * 0.19 + 2) + 0.22 * Math.sin(t * 1.1 + Math.sin(t * 0.37) * 3), w = out * run * Math.max(0, (sim.ready ? v[23] : 1) * (view.weather?.gust ?? 1)) * gust, up = Math.min(1, Math.max(0, cam.position.y - 25) / 90), s = 1 - Math.exp(-w * 0.55);
    set(this.wind.g, 0.03 + s * (0.34 + 0.5 * up) + 0.12 * this.rain); set(this.wind.f, 210 + 330 * s + 160 * up * gust); set(this.howl.g, s * s * up * 0.75); set(this.howl.f, 430 + 420 * s * gust + 60 * Math.sin(t * 0.9)); set(this.leaves.g, 0.26 * this.rain + 0.10 * s * (1 - up) * gust); const use = S.down;
    set(this.fall.g, out * run * Math.min(1.1, (v[28] || 0) / 5)); set(this.dig.g, use && S.tool < 3 ? 0.5 + 0.35 * Math.sin(this.t * 23) * Math.sin(this.t * 7.3) : 0); set(this.pour.g, use && S.tool === 3 ? 0.4 : 0);
  }
}
