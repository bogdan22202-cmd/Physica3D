// Проверка гидротехники на синтетических клетках и в редакторе.
// Запуск: CHROMIUM=/usr/bin/chromium node tools/hydro-smoke.js
let pw;try{pw=require('playwright')}catch{pw=require(process.env.PLAYWRIGHT||'/opt/node-tools/node_modules/playwright')}
const {chromium}=pw, http=require('http'),fs=require('fs'),path=require('path'),assert=require('assert');
const root=path.join(__dirname,'..');
const server=http.createServer((req,res)=>{
  const file=path.join(root,req.url.split('?')[0].replace(/\/$/,'/index.html'));
  fs.readFile(file,(err,data)=>{res.writeHead(err?404:200,{'content-type':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html'});res.end(data);});
});
(async()=>{
  await new Promise(r=>server.listen(0,r)); const b=await chromium.launch({...(process.env.CHROMIUM&&{executablePath:process.env.CHROMIUM}),args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
  try{
    const p=await b.newPage({viewport:{width:800,height:600}}),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))errors.push(m.text());});
    await p.goto('http://localhost:'+server.address().port+'/?still&n=256&seed=7&warm=2&g=0');await p.waitForFunction('window.game && game.S.ready',null,{timeout:90000});
    const result=await p.evaluate(async()=>{
      const {Sim}=await import('/js/sim.js'),{WORLD}=await import('/js/island.js'),{wallEdges}=await import('/js/hydro.js'),T=await import('/lib/three.min.js'),{Passes}=await import('/js/fullscreen.js');
      const N=64,L=WORLD/N,at=(x,z)=>({x:x*L-WORLD/2,z:z*L-WORLD/2,y:10});
      const data=new Float32Array(N*N*4),veg=new Float32Array(data.length);
      for(let z=0;z<N;z++)for(let x=0;x<N;x++){const i=(z*N+x)*4;data[i]=10;data[i+1]=x<32?3:1;data[i+2]=x===30&&z===30?.5:0;data[i+3]=10;}
      const sim=new Sim(game.view.r,N,{...game.island,data,veg,springs:[]});sim.erosion=0;sim.wave=0;
      const gate={kind:'gate',a:at(32,28),b:at(32,36),crest:18,open:false};
      const edges=wallEdges(gate,N);if(edges.length!==8)throw Error('wrong wall length '+edges.length);
      const reader=new Passes(game.view.r),rt=new T.WebGLRenderTarget(N,N,{type:T.FloatType,depthBuffer:false}),u={t:{value:null}},mat=reader.mat('uniform sampler2D t;out vec4 o;void main(){o=texelFetch(t,ivec2(gl_FragCoord.xy),0);}',u);
      const q=()=>{u.t.value=sim.Q;reader.run(mat,rt);const v=new Float32Array(N*N*4);game.view.r.readRenderTargetPixels(rt,0,0,N,N,v);return v[(31+30*N)*4];};
      sim.hydro=[gate];sim.setHydro();sim.task(0);const closed=q();
      gate.open=true;sim.setHydro();sim.task(0);const open=q();
      gate.open=false;gate.crest=11;sim.setHydro();sim.task(0);const overflow=q();
      const pump={kind:'pump',a:at(30.5,30.5),b:at(34.5,30.5),rate:500,on:true};
      sim.hydro=[pump];sim.setHydro();const read=async()=>{const o=await sim.save();return o.data;};
      sim.task(0);sim.task(1); // actual source/destination values after flux, then test isolated pass
      const before=await read();sim.pump();const after=await read();
      const i=(30+30*N)*4,j=(34+30*N)*4,removed=before[i+1]-after[i+1],added=after[j+1]-before[j+1];
      const removedMud=before[i+2]-after[i+2],addedMud=after[j+2]-before[j+2];
      sim.snapshot();sim.hydro=[];sim.setHydro();const restored=sim.restore()&&sim.hydro.length===1;sim.dispose();rt.dispose();mat.dispose();
      game.sim.hydro=[{kind:'dam',a:{x:8,y:25,z:8},b:{x:100,y:25,z:45},crest:35}];game.sim.setHydro();game.tick(.016);
      document.getElementById('edit').click();document.querySelector('[data-t="8"]').click();
      const editor=document.getElementById('hydroList').options.length===1,mesh=!!game.view.hydroMesh;
      return {closed,open,overflow,removed,added,removedMud,addedMud,restored,editor,mesh};
    });
    console.log(JSON.stringify(result),errors);
    assert(Math.abs(result.closed)<1e-5,'gate not closed');assert(result.open>0,'gate not open');assert(result.overflow>0,'no overtopping');assert(result.removed>0&&Math.abs(result.removed-result.added)<1e-5,'pump lost water');assert(Math.abs(result.removedMud-result.addedMud)<1e-6,'pump lost sediment');assert(result.restored&&result.editor&&result.mesh,'undo/editor/render failed');assert(!errors.length,errors.join('\n'));
  }finally{await b.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
