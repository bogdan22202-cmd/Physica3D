// Playwright + Chromium. Из корня: node tools/tsunami-long.js > sea.json
// N=1024 для штатной сетки. Каждый прогон начинается с одного и того же острова.
const assert = require('node:assert/strict');
const { open } = require('./play.js');
const n = Number(process.env.N || 256);
assert([256,384,512,768,1024,1536].includes(n));

async function trial(waves) {
  const {p,errs,close} = await open('mode=creative&season=summer&weather=clear&n='+n+'&g=0&hour=12');
  try {
    assert.deepEqual(errs, []);
    const result = await p.evaluate(async count => {
      const s = game.sim, renderer = game.view.r, N = s.N;
      const field = new Float32Array(N*N*4), target = s.mkH();
      // Читаем скорость и глубину вместе в RGBA32F, чтобы не читать half через WebGL.
      const uniforms = {bed:{value:null}, flow:{value:null}};
      const probe = s.P.mat(`uniform sampler2D bed,flow; out vec4 o;
        void main(){ivec2 c=ivec2(gl_FragCoord.xy);
          o=vec4(texelFetch(bed,c,0).xy,texelFetch(flow,c,0).xy);}`, uniforms);
      const samples = [], pulses = [], start = s.time, run = s.run.bind(s);
      s.run = (name,...args) => {
        if (name==='DISPLACE') pulses.push({t:s.time-start, height:s.u.uTs.value.w});
        return run(name,...args);
      };
      function sample() {
        uniforms.bed.value=s.A; uniforms.flow.value=s.Vt;
        s.P.run(probe,target);
        renderer.readRenderTargetPixels(target,0,0,N,N,field);
        const gl=renderer.getContext();
        if (gl.isContextLost() || gl.getError()) throw Error('WebGL: ошибка чтения');
        let deep=0, speed2=0, peak=0;
        for(let i=0;i<field.length;i+=4){
          const h=field[i], d=field[i+1], vx=field[i+2], vz=field[i+3];
          if(!Number.isFinite(h+d+vx+vz)||d<0) throw Error('Ошибка в ячейке '+i/4);
          if(h < -12){deep++; speed2+=vx*vx+vz*vz;}
          if(h > -10 && h < 0) peak=Math.max(peak,Math.abs(h+d));
        }
        if(!deep) throw Error('Не найдены глубокие ячейки');
        samples.push({time:s.time-start, active:!!s.tsu, flood:s.flood, peak, rms:Math.sqrt(speed2/deep)});
      }
      sample();
      if(count){
        document.getElementById('tsuFrom').value='near';
        document.getElementById('tsuN').value=String(count);
        document.getElementById('mega').click();
        if(!s.tsu) throw Error('Цунами не запустилось');
      }
      const steps=Math.round(10/s.DT);
      for(let j=0;j<60;j++){
        for(let i=0;i<steps;i+=15){
          s.step(Math.min(15,steps-i));
          await new Promise(resolve=>setTimeout(resolve,0));
        }
        s.show(); s.show(); game.tick(0,0); sample();
      }
      target.dispose(); probe.dispose();
      return {count,N,dt:s.DT,pulses,samples};
    },waves);
    assert.deepEqual(errs,[]);
    assert.equal(result.pulses.length,waves);
    const last=result.samples.at(-1);
    assert(!last.active && last.flood<=0);
    return result;
  } finally { await close(); }
}

(async()=>{
  const runs=[];
  for(const waves of [0,1,2,3]) runs.push(await trial(waves));
  console.log(JSON.stringify(runs,null,2));
  const tail = r => Math.sqrt(r.samples.slice(-6).reduce((sum,p)=>sum+p.rms**2,0)/6);
  const background=tail(runs[0]);
  const peak=r=>Math.max(...r.samples.map(p=>p.peak));
  // Допуск для различий рельефа после размыва и обычного прибоя.
  for(const r of runs.slice(1)){
    assert(peak(r)>peak(runs[0])+1, 'Волна не дошла до берега');
    assert(tail(r)<=background*1.5+.03, 'Осталось сильное течение после волн: '+r.count);
  }
})().catch(e=>{console.error(e);process.exit(1);});
