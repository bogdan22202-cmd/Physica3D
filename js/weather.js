// Погода: ветер, волны, тучи и дождь меняются вместе. Здесь только числа, рисуют и считают другие файлы.
import * as T from '../lib/three.min.js';
// wind: сила ветра, wave: высота волн, rain: пасмурно и дождь (0..1), next: что бывает потом
export const KINDS = {
  calm: { name: 'Штиль', wind: 0.22, wave: 0.7, rain: 0, next: ['clear', 'clear', 'windy'] },
  clear: { name: 'Ясно', wind: 0.75, wave: 2.2, rain: 0, next: ['windy', 'rain', 'calm', 'windy'] },
  windy: { name: 'Ветрено', wind: 1.35, wave: 3.7, rain: 0, next: ['clear', 'rain', 'storm', 'clear'] },
  rain: { name: 'Дождь', wind: 0.95, wave: 2.8, rain: 1, next: ['clear', 'storm', 'windy'] },
  storm: { name: 'Шторм', wind: 2.3, wave: 5.8, rain: 1, next: ['rain', 'windy'] },
};
export const advanceHour = (hour, seconds, dayMinutes) => (hour + seconds * 24 / (dayMinutes * 60)) % 24;
const ease = (a, b, k) => a + (b - a) * k;
export class Weather {
  constructor(mode = 'auto', kind = 'clear') {
    this.mode = mode; this.kind = mode === 'auto' ? kind : mode; this.t = Math.random() * 400; this.left = 100; this.angle = 0; this.vec = new T.Vector4(1, 0, 1, 0); this.offset = new T.Vector2(); this.gust = 1;
    const k = KINDS[this.kind]; this.wind = k.wind; this.wave = k.wave; this.wet = k.rain; this.turn();
  }
  set(mode) { this.mode = mode; if (mode !== 'auto') this.kind = mode; this.left = 60; this.rush = 1; }
  turn() { const t = this.t; this.angle = 3.67 + 0.95 * Math.sin(t * 0.0105) + 0.45 * Math.sin(t * 0.027 + 1.3) + 0.12 * Math.sin(t * 0.09); this.vec.x = Math.cos(this.angle); this.vec.y = Math.sin(this.angle); }
  update(dt) {
    this.t += dt; if (this.mode === 'auto' && (this.left -= dt) < 0) { const n = KINDS[this.kind].next; this.kind = n[Math.random() * n.length | 0]; this.left = 80 + Math.random() * 110; this.rush = 0; }
    const k = KINDS[this.kind], e = 1 - Math.exp(-dt / (this.rush ? 2.5 : 11)); this.wind = ease(this.wind, k.wind, e); this.wave = ease(this.wave, k.wave, e); this.wet = ease(this.wet, k.rain, e);
    this.turn(); this.gust = 1 + 0.22 * Math.sin(this.t * 0.31) * Math.sin(this.t * 0.17 + 1); this.vec.z = this.wind * this.gust; this.vec.w += dt * (0.8 + 0.7 * this.wind); // фаза копится, поэтому раскачка не прыгает при смене силы
    const v = 5 + 6 * this.wind; this.offset.x += this.vec.x * v * dt; this.offset.y += this.vec.y * v * dt;
  }
  get rain() { const x = Math.min(1, Math.max(0, (this.wet - 0.45) / 0.4)); return x * 0.0013 * (0.75 + 0.3 * this.wind); }
  // Куда дует: словами для меню
  get side() { const a = Math.atan2(-this.vec.x, this.vec.y); return ['северный', 'северо-восточный', 'восточный', 'юго-восточный', 'южный', 'юго-западный', 'западный', 'северо-западный'][((Math.round(-a / (Math.PI / 4)) % 8) + 8) % 8]; }
}
