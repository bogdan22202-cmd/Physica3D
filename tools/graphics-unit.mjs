import assert from 'node:assert/strict';
import {startGraphics} from '../js/graphics.js';
const gl={isContextLost:()=>false,getExtension:name=>name==='EXT_color_buffer_float'};
class Renderer{constructor(o){this.gl=o.context;}}
function run(results,Type=Renderer){
  const requests=[];
  let listener;
  const canvas={
    addEventListener:(name,fn)=>{listener=fn;},
    removeEventListener:(name,fn)=>{assert.equal(listener,fn);listener=null;},
    getContext(name,options){
      assert.equal(name,'webgl2');requests.push(options.powerPreference);
      const result=results.shift();
      if(!result)listener({statusMessage:'GPU unavailable'});
      return result;
    }
  };
  try{assert.equal(startGraphics(canvas,Type).gl,gl);return requests;}
  finally{assert.equal(listener,null);}
}
assert.deepEqual(run([gl]),['high-performance']);
assert.deepEqual(run([null,gl]),['high-performance','default']);
assert.throws(()=>run([]),/GPU unavailable/);
assert.throws(()=>run([{...gl,isContextLost:()=>true}]),/потеряна/);
assert.throws(()=>run([{...gl,getExtension:()=>null}]),/EXT_color_buffer_float/);
assert.throws(()=>run([gl],class {constructor(){throw Error('driver');}}),/Three.js.*driver/);
console.log('OK: запуск, повтор, диагностика контекста и Three.js');
import {lightURL} from '../js/graphics.js';
let calls=0;
const blocked=new EventTarget();
blocked.getContext=()=>{
  calls++;
  blocked.dispatchEvent(Object.assign(new Event('webglcontextcreationerror'),{statusMessage:'Web page caused context loss and was blocked'}));
  return null;
};
assert.throws(()=>startGraphics(blocked,Renderer),/заблокировал/);
assert.equal(calls,1);
assert.equal(lightURL('https://example.org/game/?n=768&g=2&seed=7'),'https://example.org/game/?n=768&g=0&seed=7&safe=1');
assert.equal(lightURL('https://example.org/game/'),'https://example.org/game/?g=0&safe=1');
import {warmGPU} from '../js/graphics.js';
{
  let steps=0,frames=0,live=0,lost=false;
  const progress=[];
  const gpu={TIMEOUT_EXPIRED:1,WAIT_FAILED:2,isContextLost:()=>lost,
    fenceSync(){assert.equal(live++,0);return {};},flush(){},
    clientWaitSync(){return frames%2?1:3;},deleteSync(){live--;}};
  const sim={step(){assert.equal(live,0);steps++;}};
  await warmGPU(gpu,sim,9,4,async()=>{frames++;},k=>progress.push(k));
  assert.deepEqual(progress,[4/9,8/9,1]);
  assert.deepEqual([steps,frames,live],[9,6,0]);
  await assert.rejects(warmGPU(gpu,sim,12,4,async()=>{lost=true;},()=>{}),/Сброс/);
  assert.deepEqual([steps,live],[13,0]);
}
import {recoveryGrid,recoveryDpr} from '../js/graphics.js';
assert.equal(recoveryGrid(1024,null,true),512);
assert.equal(recoveryGrid(1024,null,false),1024);
assert.equal(recoveryGrid(1024,{N:1536},true),1536);
assert.equal(recoveryGrid(1024,{N:512},true),512);
assert.equal(recoveryGrid(256,null,true),256);
assert.equal(recoveryDpr(2,3840,2160),1/3);
assert.equal(recoveryDpr(1,1920,1080),2/3);
assert.equal(recoveryDpr(1,800,600),1);
// Direct3D не различает ivec2(float,int) и ivec2(int,float): дробный sign() в целом векторе приводи к int.
import {readdirSync,readFileSync} from 'node:fs';
const mixed=/\bi(?:vec)[234]\((?:[^;()]*,)?\s*(?:sign|floor|round|ceil|abs)\([^()]*\)\s*[,)]/g;
assert.match('ivec2(sign(v.x),0)',mixed);
for(const name of readdirSync(new URL('../js/',import.meta.url)).filter(f=>f.endsWith('.js'))){
  const code=readFileSync(new URL('../js/'+name,import.meta.url),'utf8');
  const bad=(code.match(mixed)||[]).filter(t=>t.includes(','));
  assert.deepEqual(bad,[],'js/'+name+': дробное вместе с целым в ivec');
}
// Выключенный браузером WebGL: нужен перезапуск браузера, а не облегчённый режим.
const disabled=new EventTarget();
disabled.getContext=()=>{disabled.dispatchEvent(Object.assign(new Event('webglcontextcreationerror'),{statusMessage:'Could not create a WebGL context, GL_VENDOR = Disabled, GL_RENDERER = Disabled, ErrorMessage = BindToCurrentSequence failed: .'}));return null;};
assert.throws(()=>startGraphics(disabled,Renderer),e=>e.restart&&!e.blocked&&/chrome:\/\/restart/.test(e.message));
