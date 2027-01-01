// Сценарий для отдельной страницы Playwright с отключёнными service workers.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export async function recordFalls(page, baseURL, output) {
  const url = new URL('?seed=77&n=512&g=1&warm=16&season=winter&hour=12&mode=creative&still', baseURL);
  const cameras = [[232.2,-813.75,136.59,-3.02,43], [220.5,-407,146.89,-.99,48]];
  await mkdir(output, {recursive:true});
  const errors = [];
  const fail = e => errors.push(e.message);
  const shader = msg => { if (msg.type()==='error') errors.push(msg.text()); };
  page.on('pageerror',fail);
  page.on('console',shader);
  try {
    await page.setViewportSize({width:432,height:310});
    await page.goto(url.href);
    await page.waitForFunction(()=>window.game?.S.ready,null,{timeout:180000});
    const start = await page.evaluate(()=>{
      const { S, sim } = window.game;
      S.speed=1;
      return { n:sim.N, step:sim.steps };
    });
    assert.equal(start.n,512);
    for (let i=0;i<20;i++) {
      const frame = await page.evaluate(async ([x,z,y,yaw,dist,j])=>{
        const { orb, sim, tick, view } = window.game;
        Object.assign(orb,{x,z,y,yaw:yaw+.26*Math.sin(j*.47-.9),pitch:.41,dist,dt:dist});
        tick(1/15);
        while(sim.busy) await new Promise(resolve=>setTimeout(resolve,20));
        return [sim.steps,view.cam.position.y];
      },[...cameras[Math.floor(i/10)],i%10]);
      assert.equal(frame[0],start.step+i+1);
      assert.ok(Number.isFinite(frame[1]));
      await page.screenshot({path:join(output,i+'.png'),timeout:120000});
    }
    assert.deepEqual(errors,[]);
  } finally {
    page.off('pageerror',fail);
    page.off('console',shader);
  }
}
