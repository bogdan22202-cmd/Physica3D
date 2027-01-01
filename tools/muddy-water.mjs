// Запускать через Playwright на локальной копии игры. Пример в plan/physics.md.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export async function recordMud(page, baseURL, output) {
  const url = new URL('?seed=77&n=256&g=1&warm=3&season=winter&hour=12&mode=creative&still', baseURL);
  await mkdir(output, { recursive: true });
  const errors = [];
  const fail = e => errors.push(e.message);
  const shader = msg => { if (msg.type() === 'error') errors.push(msg.text()); };
  page.on('pageerror', fail);
  page.on('console', shader);
  try {
    await page.setViewportSize({ width: 480, height: 320 });
    await page.goto(url.href);
    await page.waitForFunction(() => window.game?.S.ready, null, { timeout: 180000 });
    await page.evaluate(() => {
      const { S, orb, sim } = window.game;
      S.speed = 0;
      Object.assign(orb, { x: 262.5, z: -1438.5, dist: 365, dt: 365, y: 6, pitch: .97, yaw: 0 });
      // Только для воспроизведения снимка. Шаг на телефоне меньше.
      sim.DT = .28;
      sim.tsunami(0, 1, -1480.5, 24, 1);
    });
    for (let batch = 0; batch < 8; batch++) await page.evaluate(async () => {
      const sim = window.game.sim;
      sim.step(32);
      await sim.save(); // дождаться GPU без записи в IndexedDB
    });
    let time;
    for (let i = 0; i < 16; i++) {
      const now = await page.evaluate(async i => {
        const { sim, orb, tick } = window.game;
        const h = .5 - .5 * Math.cos(i * Math.PI / 8), dist = 365 - h * 158;
        Object.assign(orb, { x: 262.5 + 55*h, z: -1438.5 - 35*h, dist, dt: dist, yaw: h*.42 });
        if (!i) { sim.show(); sim.show(); sim.changed = true; }
        tick(1/30);
        while (sim.busy) await new Promise(resolve => setTimeout(resolve, 30));
        return sim.time;
      }, i);
      time ??= now;
      assert.equal(now, time, 'При движении камеры изменилась фаза волны');
      await page.screenshot({ path: join(output, i+'.png'), timeout: 120000 });
    }
    assert.deepEqual(errors, []);
  } finally {
    page.off('pageerror', fail);
    page.off('console', shader);
  }
}
