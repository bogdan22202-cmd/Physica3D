// Игры со снегом: снежки, комья, которые растут на ходу, снеговики, снег с крыш, санки. Только числа, рисует js/snow-view.js.
import {rayParts} from './build.js';
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),hyp=Math.hypot;
export const SHOT=.062,START=.21,GROWN=.95,WILD=1.5,HOLD=.52,MAX_BALLS=48,MAX_SPLATS=70,THROW=17;
export const kilos=b=>Math.round(380*4.19*b.r**3);
/* ---------- снежки ---------- */
export class Shots{
  constructor(){this.list=[];this.splats=[];}
  toss(o,d,v=THROW){this.list.push({x:o.x,y:o.y,z:o.z,vx:d.x*v,vy:d.y*v+1.1,vz:d.z*v,t:0});if(this.list.length>24)this.list.shift();}
  // W: ground(x,z) верх снега или льда; trees(x,z) рядом [{x,z,y,s}]; parts; balls. on(что, где, во что)
  step(dt,W,on){
    for(const b of this.list){
      b.t+=dt;const v=hyp(b.vx,b.vy,b.vz)||1,d={x:b.vx/v,y:b.vy/v,z:b.vz/v},len=v*dt;let hit=null,far=len;
      const P=rayParts(W.parts,b,d,len+SHOT);if(P){far=P.t;hit=['part',P.p,P.k,P.s];}
      for(const q of W.balls){if(q.state==='carried')continue;const x=q.x-b.x,y=q.y-b.y,z=q.z-b.z,k=clamp(x*d.x+y*d.y+z*d.z,0,len);if(k<far&&hyp(x-k*d.x,y-k*d.y,z-k*d.z)<q.r+SHOT){far=k;hit=['ball',q];}}
      for(const t of W.trees(b.x,b.z)){
        // ствол тонкий, крона конусом: снежок застревает в ветках
        for(let k=0;k<=far;k+=.12){const h=(b.y+d.y*k-t.y)/t.s,r=hyp(b.x+d.x*k-t.x,b.z+d.z*k-t.z)/t.s;if(h<0||h>6.4)continue;if(r<.2||h>1.1&&r<1.5*(1-(h-1.1)/5.6)){far=k;hit=['tree',t];break;}}
      }
      b.x+=d.x*far;b.y+=d.y*far;b.z+=d.z*far;b.vy-=9.8*dt;const drag=1-.16*dt;b.vx*=drag;b.vz*=drag;
      const g=W.ground(b.x,b.z);if(b.y-SHOT<=g&&(!hit||far>=len)){b.y=g+SHOT*.4;hit=['ground'];}
      if(hit){b.dead=true;if(hit[0]==='part'||hit[0]==='ball')this.stick(b,d,hit);on?.(hit[0],b,hit[1]);}else if(b.t>9)b.dead=true;
    }
    this.list=this.list.filter(b=>!b.dead);
  }
  // Прилипшая лепёшка на стене
  stick(b,d,[kind,o,k,s]){
    const n=kind==='part'&&k?{x:k==='x'?s:0,y:k==='y'?s:0,z:k==='z'?s:0}:{x:-d.x,y:-d.y,z:-d.z};
    this.splats.push({x:b.x,y:b.y,z:b.z,n,s:.075+.05*Math.random(),turn:Math.random()*6.28,on:o});if(this.splats.length>MAX_SPLATS)this.splats.shift();
  }
  fade(parts,balls,melt){this.splats=this.splats.filter(s=>(parts.includes(s.on)||balls.includes(s.on))&&!(Math.random()<melt));}
}
/* ---------- комья и снеговики ---------- */
export const newBall=(x,y,z,r=START)=>({x,y,z,r,vx:0,vy:0,vz:0,q:[0,0,0,1],state:'rest'});
const spin=(b,ax,az,a)=>{ // повернуть на угол a вокруг горизонтальной оси
  const s=Math.sin(a/2),w=Math.cos(a/2),[x,y,z,k]=b.q,X=ax*s,Z=az*s,q=[w*x+X*k-Z*y,w*y+Z*x-X*z,w*z+Z*k+X*y,w*k-X*x-Z*z],l=hyp(...q)||1;b.q=q.map(v=>v/l);
};
export const above=(b,L)=>L.find(o=>o!==b&&o.on===b.id);
export const tower=(b,L)=>{let n=b;const T=[];while(n.on&&T.length<4){const o=L.find(q=>q.id===n.on);if(!o)break;n=o;T.push(n);}T.length=0;for(let q=n;q&&T.length<5;q=above(q,L))T.push(q);return T;};
// На какой ком можно поставить этот. Верхний должен быть не больше нижнего.
export function seat(b,L,at){
  let best=null,dist=.45;for(const o of L){if(o===b||o.state==='carried'||hyp(o.vx,o.vz)>.8||above(o,L)||b.r>o.r*1.12||tower(o,L).length>2)continue;const d=hyp(o.x-at.x,o.z-at.z)-o.r;if(d<dist){dist=d;best=o;}}
  return best&&{on:best,x:best.x,z:best.z,y:best.y+(best.r+b.r)*.80};
}
export function rayBalls(L,o,d,reach){
  let best=null;for(const b of L){if(b.state==='carried')continue;const x=b.x-o.x,y=b.y-o.y,z=b.z-o.z,k=x*d.x+y*d.y+z*d.z,q=k*k-(x*x+y*y+z*z-b.r*b.r);if(k<0||q<0)continue;const t=k-Math.sqrt(q);if(t<reach){reach=t;best={b,t};}}return best;
}
// W: ground(x,z) земля; snow(x,z) глубина снега; ice(x,z) высота льда или null; water(x,z) открытая вода; eat(x,z,r,m) выбрать снег; blocks(b) препятствие {x,z,r,kind,o} или null
export function stepBall(b,dt,W,L,on){
  if(b.state==='carried'||!(dt>0))return;
  if(b.on){const o=L.find(q=>q.id===b.on);if(o&&o.state==='rest'){b.y=o.y+(o.r+b.r)*.80;b.x=o.x;b.z=o.z;b.vx=b.vy=b.vz=0;b.state='rest';return;}b.on=0;b.man=null;b.state='move';}
  const load=above(b,L),ice=W.ice(b.x,b.z),g=ice??W.ground(b.x,b.z),deep=ice===null?W.snow(b.x,b.z):0,floor=g+deep*.35;
  if(ice===null&&W.water(b.x,b.z)){b.dead=true;on?.('melt',b);return;}
  if(b.state==='rest'){const y=floor+b.r*.93;if(b.y>y+.12){b.state='move';}else{b.y+=(y-b.y)*Math.min(1,dt*6);if(load)return;if(hyp(b.vx,b.vz)<.05)return;b.state='move';}}
  const e=.8,gx=ice!==null?0:(W.ground(b.x+e,b.z)-W.ground(b.x-e,b.z))/(2*e),gz=ice!==null?0:(W.ground(b.x,b.z+e)-W.ground(b.x,b.z-e))/(2*e),s2=1+gx*gx+gz*gz,down=b.y<=floor+b.r*.93+.03;
  if(down){b.vx-=7*gx/s2*dt;b.vz-=7*gz/s2*dt;}else b.vy-=9.8*dt;
  let v=hyp(b.vx,b.vz);
  if(down&&v>0){const f=(ice!==null?.35:(.95+1.5*Math.min(.4,deep))/(.7+b.r))+.008*v*v,k=Math.max(0,v-f*dt)/v;b.vx*=k;b.vz*=k;v*=k;}
  if(v>19){b.vx*=19/v;b.vz*=19/v;v=19;}
  const ds=v*dt;b.x+=b.vx*dt;b.z+=b.vz*dt;b.y+=b.vy*dt;
  if(ds>0){spin(b,b.vz/v,-b.vx/v,ds/b.r);if(down&&deep>.03){
    // Снег налипает: объём прибывает по ширине дорожки, быстро катящийся ком растёт дальше
    const cap=v>6?WILD:GROWN,take=Math.min(deep,.24,b.r*.55),dv=b.r<cap?.42*take*b.r*1.1*ds:0;if(dv){b.r=Math.cbrt(b.r**3+dv/4.19);W.eat(b.x,b.z,b.r,dv);}
    b.run=(b.run||0)+ds;if(b.run>.22){b.run=0;on?.('roll',b);}
  }}
  const h=(ice!==null?ice:W.ground(b.x,b.z)+deep*.35)+b.r*.93;
  if(down&&b.vy<=0&&b.y-h<ds*.9+.02)b.y=h; // под горку ком не отрывается от склона
  if(b.y<=h){const fall=-b.vy;b.y=h;b.vy=0;if(fall>7){b.dead=true;on?.('burst',b,fall);return;}if(fall>1.5)on?.('land',b,fall);}
  const B=W.blocks(b);
  if(B){const x=b.x-B.x,z=b.z-B.z,d=hyp(x,z)||.01,n=-(b.vx*x+b.vz*z)/d;b.x=B.x+x/d*(B.r+b.r);b.z=B.z+z/d*(B.r+b.r);if(n>4.6){b.dead=true;on?.('burst',b,n,B);return;}if(n>0){b.vx+=1.25*n*x/d;b.vz+=1.25*n*z/d;if(n>1)on?.('knock',b,n,B);}}
  for(const o of L){if(o===b||o.state==='carried'||o.on||Math.abs(o.y-b.y)>o.r+b.r)continue;const x=o.x-b.x,z=o.z-b.z,d=hyp(x,z)||.01,D=(o.r+b.r)*.96;if(d>=D)continue;
    const n=((b.vx-o.vx)*x+(b.vz-o.vz)*z)/d;b.x-=x/d*(D-d);b.z-=z/d*(D-d);if(n>7){o.dead=b.r<o.r*1.5;b.dead=true;on?.('burst',b,n);if(o.dead)on?.('burst',o,n);return;}
    if(n>0){const m=b.r**3,M=o.r**3*(above(o,L)?4:1),j=1.2*n*m*M/(m+M);b.vx-=x/d*j/m;b.vz-=z/d*j/m;if(!above(o,L)){o.vx+=x/d*j/M;o.vz+=z/d*j/M;o.state='move';}}}
  if(down&&hyp(b.vx,b.vz)<.12&&hyp(gx,gz)<.3){b.still=(b.still||0)+dt;if(b.still>.2){b.state='rest';b.vx=b.vz=0;}}else b.still=0;
}
// Человек толкает ком телом. Тяжёлый ком едва идёт.
export function shoveBalls(L,me,dt){
  let hard=0;for(const b of L){if(b.state==='carried'||b.on||Math.abs(b.x-me.x)>3||Math.abs(b.z-me.z)>3||me.y>b.y+b.r*.8||me.y<b.y-b.r-1.6)continue;
    const x=b.x-me.x,z=b.z-me.z,d=hyp(x,z)||.01,D=b.r+.30;if(d>=D)continue;const pin=!!above(b,L),want=pin?0:2.9/(.75+1.5*b.r**2),n=(b.vx*x+b.vz*z)/d;
    if(!pin&&n<want){b.vx+=x/d*(want-n);b.vz+=z/d*(want-n);b.state='move';b.still=0;}
    me.x=b.x-x/d*D;me.z=b.z-z/d*D;hard=Math.max(hard,pin?1:b.r);
  }return hard;
}
/* ---------- снег с крыш ---------- */
export const roofSnow=(p,parts,look)=>p.kind!=='deck'||p.mat==='snow'||p.y-(p.g??p.y)<1.2||parts.some(q=>q!==p&&q.kind==='deck'&&q.y>p.y+1.2&&Math.abs(q.x-p.x)<1.9&&Math.abs(q.z-p.z)<1.9)?0:look*(1-(p.slid||0));
// Пласт едет к свободному краю, ломается на куски и падает. toward: к кому ближе край
export function slideRoof(p,parts,look,toward){
  const k=roofSnow(p,parts,look);if(k<.25)return [];
  const free=[[1,0],[-1,0],[0,1],[0,-1]].filter(([x,z])=>!parts.some(q=>q!==p&&q.kind==='deck'&&Math.abs(q.y-p.y)<.4&&Math.abs(q.x-p.x-2*x)<.3&&Math.abs(q.z-p.z-2*z)<.3));if(!free.length)return [];
  const [x,z]=free.sort((a,b)=>hyp(p.x+a[0]-toward.x,p.z+a[1]-toward.z)-hyp(p.x+b[0]-toward.x,p.z+b[1]-toward.z))[0],h=(.05+.13*k)/2,L=[];
  for(let i=0;i<3;i++)for(let j=0;j<3;j++){const u=(j-1)*.66,w=(1-i)*.66;L.push({x:p.x+x*w+z*u,z:p.z+z*w+x*u,y:p.y+.12+h,hx:.31+.04*Math.random(),hy:h,hz:.31+.04*Math.random(),nx:x,nz:z,edge:p.x*x+p.z*z+1.1,v:.25+.12*j*Math.random(),vy:0,tilt:0,wait:i*.05+Math.random()*.06,yaw:0});}
  p.slid=1;return L;
}
export function stepSlab(s,dt,floor,on){
  if((s.wait-=dt)>0)return;const at=s.x*s.nx+s.z*s.nz;
  if(at<s.edge&&!s.vy)s.v+=4.6*dt;else{s.vy-=9.8*dt;s.tilt+=dt*2.6;s.yaw+=dt*(s.hx-.33)*18;}
  s.x+=s.nx*s.v*dt;s.z+=s.nz*s.v*dt;s.y+=s.vy*dt;const f=floor(s.x,s.z,s.y);if(s.vy<0){on?.('pass',s);if(s.y-s.hy<=f){s.y=f;s.dead=true;on?.('land',s);}}
}
/* ---------- санки ---------- */
export const newSled=(x,y,z,yaw)=>({x,y,z,yaw,v:0,vx:0,vy:0,vz:0,air:false,tilt:0,roll:0});
// f вперёд или тормоз, r поворот. top(x,z) поверхность, по которой едем; rub трение
export function stepSled(s,dt,f,r,top,rub,on){
  for(let n=Math.max(1,Math.ceil(dt/.02)),h=dt/n;n>0;n--){
    const e=.7,gx=(top(s.x+e,s.z)-top(s.x-e,s.z))/(2*e),gz=(top(s.x,s.z+e)-top(s.x,s.z-e))/(2*e),k=1/(1+gx*gx+gz*gz);
    s.yaw-=r*h*(s.air?.4:1.9/(1+Math.max(0,hyp(s.vx,s.vz)-5)*.09));const dx=-Math.sin(s.yaw),dz=-Math.cos(s.yaw);
    if(!s.air){
      s.vx-=9.8*gx*k*h;s.vz-=9.8*gz*k*h;let al=s.vx*dx+s.vz*dz,lx=s.vx-al*dx,lz=s.vz-al*dz;const slip=hyp(lx,lz);
      // Полозья держат поперёк: занос гаснет, часть скорости уходит вперёд
      const g=Math.exp(-h*3.1),was=al;lx*=g;lz*=g;al+=Math.sign(al||1)*slip*(1-g)*.55;if(slip>1.8)on?.('carve',s,slip);
      if(f>0&&al<3.4)al+=3.6*f*h;if(f<0&&al>-1)al+=(al>0?6.5:1.4)*f*h;
      const drag=(9.8*rub*Math.sqrt(k)+.0021*al*al)*h;al=Math.abs(al)<=drag?0:al-Math.sign(al)*drag;
      s.vx=al*dx+lx;s.vz=al*dz+lz;
    }else s.vy-=9.8*h;
    const v=hyp(s.vx,s.vz);if(v>31){s.vx*=31/v;s.vz*=31/v;}s.v=v;
    const y0=top(s.x,s.z);s.x+=s.vx*h;s.z+=s.vz*h;const y=top(s.x,s.z);
    if(!s.air){const up=(y-y0)/h;if(s.vy>up+1.3&&s.vy>-2||y<s.y+s.vy*h-9.8*h*h-.05&&v>6){s.air=true;s.jump=0;s.y+=s.vy*h;}else{s.y=y;s.vy=up;}}
    else{s.jump+=h;s.y+=s.vy*h;if(s.y<=y){const hit=(y-y0)/h-s.vy;s.y=y;s.air=false;s.vy=(y-y0)/h;on?.('land',s,hit);}}
    // Санки ложатся на склон плавно
    const nose=-(gx*dx+gz*dz),side=gx*-dz+gz*dx,q=1-Math.exp(-h*9);s.tilt+=((s.air?-s.vy*.04:-Math.atan(nose))-s.tilt)*q;s.roll+=(Math.atan(side)-s.roll)*q;
  }
}
/* ---------- коньки ---------- */
// Скорость раскладываем вдоль и поперёк лезвия: вдоль конёк скользит, поперёк режет лёд
export function skate(v,yaw,f,run,dt){
  const dx=-Math.sin(yaw),dz=-Math.cos(yaw);let al=v.x*dx+v.z*dz,lx=v.x-al*dx,lz=v.z-al*dz;const slip=hyp(lx,lz),g=Math.exp(-dt*2.7);
  lx*=g;lz*=g;al+=Math.sign(al||1)*slip*(1-g)*.72;const top=run?14:10.5;
  if(f>0&&al<top)al+=5.2*f*(1-Math.max(0,al)/top*.8)*dt;if(f<0)al+=(al>0?7.5:2.2)*f*dt;al=Math.max(al,-2.5);
  const d=(.16+.018*Math.abs(al))*dt;al=Math.abs(al)<d?0:al-Math.sign(al)*d;v.x=al*dx+lx;v.z=al*dz+lz;return {al,slip};
}
