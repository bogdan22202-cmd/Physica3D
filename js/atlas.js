import * as T from '../lib/three.min.js';
import {WORLD} from './island.js';
import {airAt} from './climate.js';

const N=192, scale=4;
export function atlas(drawState){
  const box=document.createElement('dialog');
  box.id='geoAtlas';
  box.style.cssText='background:#092c38;color:white;border:1px solid #53989a;border-radius:14px;padding:10px;width:min(94vw,74dvh,740px);margin:auto';
  box.innerHTML='<div style="display:flex;flex-wrap:wrap;gap:4px"></div><canvas width="768" height="768" style="position:static;height:auto;display:block;width:100%;margin:8px auto"></canvas><small></small>';
  document.body.append(box);
  const canvas=box.querySelector('canvas'),ctx=canvas.getContext('2d'),note=box.querySelector('small');
  const layers=['Остров','Ветер','Температура','Течения','Влажность','Геология','Устойчивость'];
  let layer=0,timer,busy=false,target;
  const buffer=new Float32Array(N*N*8);
  const buttons=[...layers,'Закрыть'].map((label,i)=>{
    const b=document.createElement('button');
    b.textContent=label;b.style.cssText='font-size:13px;padding:6px;flex:1';
    b.onclick=()=>{if(i===layers.length)box.close();else{layer=i;refresh();}};
    box.firstChild.append(b);return b;
  });
  const legends=['Высота суши и глубина воды','Местный ветер · длиннее стрелка — сильнее ветер',
    'Оценка воздуха · синий −20 °C · зелёный 5 °C · красный 30 °C',
    'Скорость воды · длиннее стрелка — быстрее поток',
    'Влажность поверхности · охра — сухо, синий — насыщение',
    'Глина — рыжая, песок — жёлтый, галька — серая, порода — фиолетовая',
    'Склон · зелёный — устойчив, жёлтый — близок к пределу, красный — возможен сдвиг'];
  async function refresh(){
    const state=drawState();
    if(!state){box.close();return;}
    if(busy||!box.open)return;
    busy=true;
    const {sim,weather,air,hour,winter,point}=state;
    const r=sim.r;
    try{
      target ||= new T.WebGLRenderTarget(N*2,N,{type:T.FloatType,depthBuffer:false});
      const old=r.getRenderTarget();
      try{sim.run('ATLAS',target);}finally{r.setRenderTarget(old);}
      await r.readRenderTargetPixelsAsync(target,0,0,N*2,N,buffer);
      if(!box.open||drawState()?.sim!==sim)return;
      buttons.forEach((b,i)=>b.style.background=i===layer?'#207783':'#163e4c');
      note.textContent=legends[layer]+' · Белая точка — ваша позиция';
      const H=(x,y)=>buffer[(Math.max(0,Math.min(N-1,y))*2*N+Math.max(0,Math.min(N-1,x)))*4];
      const arrows=[];
      for(let y=0;y<N;y++)for(let x=0;x<N;x++){
        const j=(y*2*N+x)*4,h=buffer[j],d=buffer[j+1],water=d>.04;
        const z=(y+.5-N/2)*WORLD/N,u=(x+.5-N/2)*WORLD/N;
        const k=j+N*4,code=buffer[k+1];
        if(layer===4){
          const w=Math.min(1,Math.max(0,buffer[k]));
          ctx.fillStyle='rgb('+Math.round(210-182*w)+','+Math.round(161-58*w)+','+Math.round(77+133*w)+')';
        }else if(layer===5){
          ctx.fillStyle=['#bd6039','#efcd75','#999eae','#594675'][Math.floor(code)];
        }else if(layer===6){
          const ratio=(code%1)*2;
          ctx.fillStyle=ratio>=1?'#ef4731':ratio>=.78?'#fbbf45':water?'#225964':'#368359';
        }else if(layer===2){
          let sea=0,hollow=0;
          for(const [dx,dy] of [[0,1],[1,0],[0,-1],[-1,0]]){
            if(H(x+dx*6,y+dy*6)<0)sea+=.25;
            hollow+=Math.max(0,H(x+dx*3,y+dy*3))*.25;
          }
          const t=airAt({air,hour,winter,y:h+d,rain:weather.at(u,z),sea,hollow:hollow-Math.max(h,0)});
          ctx.fillStyle='hsl('+Math.max(0,Math.min(230,(30-t)*4.6))+' 64% '+(water?39:54)+'%)';
        }else{
          ctx.fillStyle=water?'hsl(194 62% '+Math.max(19,48-d*.63)+'%)':
            'hsl('+Math.max(30,106-h*.75)+' 30% '+Math.min(83,33+h*.29)+'%)';
        }
        ctx.fillRect(x*scale,y*scale,scale,scale);
        if((layer===1||layer===3&&water)&&x%8===4&&y%8===4){
          const k=j+(layer===1?N*4:0),v=buffer[k+2],w=buffer[k+3],speed=Math.hypot(v,w);
          if(speed>(layer===1?.025:.003))arrows.push([x,y,Math.atan2(w,v),Math.min(25,5+Math.sqrt(speed)*(layer===1?13:20))]);
        }
      }
      ctx.strokeStyle='#fff';ctx.lineWidth=2;
      for(const [x,y,a,l] of arrows){
        ctx.save();ctx.translate(x*scale,y*scale);ctx.rotate(a);ctx.beginPath();
        ctx.moveTo(-l/2,0);ctx.lineTo(l/2,0);ctx.lineTo(l/2-4,-3);
        ctx.moveTo(l/2,0);ctx.lineTo(l/2-4,3);ctx.stroke();ctx.restore();
      }
      ctx.beginPath();ctx.arc((point.x/WORLD+.5)*768,(point.z/WORLD+.5)*768,6,0,2*Math.PI);
      ctx.fillStyle='white';ctx.fill();ctx.strokeStyle='black';ctx.stroke();
    }catch(e){note.textContent='Не удалось прочитать карту';console.error(e);}
    finally{busy=false;if(!box.open){target?.dispose();target=null;}}
  }
  box.onclose=()=>{clearInterval(timer);if(!busy){target?.dispose();target=null;}};
  return ()=>{
    if(box.open){box.close();return;}
    if(!drawState())return;
    box.showModal();refresh();timer=setInterval(refresh,750);
  };
}
