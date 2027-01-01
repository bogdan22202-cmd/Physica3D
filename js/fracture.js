// Разлом льда как плоский граф трещин в метрах мира. Готовых рисунков нет: трещина растёт шагами,
// тянется к соседним, упирается в них и останавливается. Кусок откалывается, когда сквозные трещины его замкнули.
export const rng=seed=>{let s=seed>>>0;return ()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296);};
const TAU=2*Math.PI,CELL=.5,SNAP=.035;
const cross=(ax,az,bx,bz)=>ax*bz-az*bx;
const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
export const wrap=a=>{a%=TAU;return a>Math.PI?a-TAU:a<-Math.PI?a+TAU:a;};
export function inside(poly,x,z){
  let c=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [a,b]=poly[i],[p,q]=poly[j];
    if((b>z)!==(q>z)&&x<(p-a)*(z-b)/(q-b)+a)c=!c;
  }
  return c;
}
export function measure(poly){
  let s=0,x=0,z=0;const [ox,oz]=poly[0]; // от первой точки: вдали от нуля иначе теряется точность
  for(let i=0;i<poly.length;i++){
    const [a,b]=poly[i],[c,d]=poly[(i+1)%poly.length],w=cross(a-ox,b-oz,c-ox,d-oz);
    s+=w;x+=(a+c-2*ox)*w;z+=(b+d-2*oz)*w;
  }
  return {area:s/2,x:ox+(s?x/(3*s):0),z:oz+(s?z/(3*s):0)};
}
// Отрезание ушей; если контур касается сам себя, берётся лучшее из оставшегося.
export function triangulate(points){
  const id=points.map((_,i)=>i),faces=[];
  while(id.length>3){
    let ear=-1,best=0,top=-Infinity;
    for(let n=0;n<id.length;n++){
      const i=id[(n+id.length-1)%id.length],j=id[n],k=id[(n+1)%id.length],a=points[i],b=points[j],c=points[k],w=turn(a,b,c);
      if(w>top){top=w;best=n;}
      if(w<=1e-9)continue;
      if(id.some(l=>l!==i&&l!==j&&l!==k&&turn(a,b,points[l])>=0&&turn(b,c,points[l])>=0&&turn(c,a,points[l])>=0))continue;
      ear=n;break;
    }
    if(ear<0)ear=best;
    const n=id.length;
    if(turn(points[id[(ear+n-1)%n]],points[id[ear]],points[id[(ear+1)%n]])>1e-9)
      faces.push([id[(ear+n-1)%n],id[ear],id[(ear+1)%n]]);
    id.splice(ear,1);
  }
  if(turn(points[id[0]],points[id[1]],points[id[2]])>1e-9)faces.push(id);
  return faces;
}
// Ребро: a, b концы; d глубина трещины (1 насквозь); t время появления; l, r вода слева и справа.
export class Sheet{
  constructor(){this.nodes=new Set();this.edges=new Set();this.grid=new Map();this.hair=[];this.rev=0;}
  cells(ax,az,bx,bz,pad=0){
    const out=[];
    for(let i=Math.floor((Math.min(ax,bx)-pad)/CELL);i<=Math.floor((Math.max(ax,bx)+pad)/CELL);i++)
      for(let j=Math.floor((Math.min(az,bz)-pad)/CELL);j<=Math.floor((Math.max(az,bz)+pad)/CELL);j++)out.push(i*73856093+j);
    return out;
  }
  near(ax,az,bx,bz,pad){
    const out=new Set();
    for(const k of this.cells(ax,az,bx,bz,pad)){const s=this.grid.get(k);if(s)for(const e of s)out.add(e);}
    return out;
  }
  node(x,z){const n={x,z,e:new Set()};this.nodes.add(n);return n;}
  edge(a,b,o){
    const e={a,b,d:1,t:0,l:false,r:false,...o};
    a.e.add(e);b.e.add(e);this.edges.add(e);
    for(const k of this.cells(a.x,a.z,b.x,b.z)){let s=this.grid.get(k);if(!s)this.grid.set(k,s=new Set());s.add(e);}
    this.rev++;return e;
  }
  drop(e){
    for(const k of this.cells(e.a.x,e.a.z,e.b.x,e.b.z)){const s=this.grid.get(k);if(s){s.delete(e);if(!s.size)this.grid.delete(k);}}
    this.edges.delete(e);
    for(const n of [e.a,e.b]){n.e.delete(e);if(!n.e.size)this.nodes.delete(n);}
    this.rev++;
  }
  split(e,x,z){
    const {a,b,d,t,l,r}=e,m=this.node(x,z);
    this.edge(a,m,{d,t,l,r});this.edge(m,b,{d,t,l,r});this.drop(e);
    return m;
  }
  closest(x,z,pad,skip){
    let best=null,dist=pad;
    for(const e of this.near(x,z,x,z,pad)){
      if(skip?.(e))continue;
      const dx=e.b.x-e.a.x,dz=e.b.z-e.a.z,u=Math.max(0,Math.min(1,((x-e.a.x)*dx+(z-e.a.z)*dz)/(dx*dx+dz*dz)));
      const px=e.a.x+u*dx,pz=e.a.z+u*dz,d=Math.hypot(x-px,z-pz);
      if(d<dist){dist=d;best={e,u,x:px,z:pz,d};}
    }
    return best;
  }
  // Точка на ребре: ближний конец или новый узел.
  anchor(hit){
    const {e,x,z}=hit;
    if(Math.hypot(x-e.a.x,z-e.a.z)<SNAP)return e.a;
    if(Math.hypot(x-e.b.x,z-e.b.z)<SNAP)return e.b;
    return this.split(e,x,z);
  }
  crossing(n,x,z,skip){
    let best=null;
    const dx=x-n.x,dz=z-n.z;
    for(const e of this.near(n.x,n.z,x,z,.01)){
      if(e.a===n||e.b===n||e.a===skip||e.b===skip)continue;
      const ex=e.b.x-e.a.x,ez=e.b.z-e.a.z,den=cross(dx,dz,ex,ez);
      if(Math.abs(den)<1e-12)continue;
      const t=cross(e.a.x-n.x,e.a.z-n.z,ex,ez)/den,u=cross(e.a.x-n.x,e.a.z-n.z,dx,dz)/den;
      if(t>=0&&t<=1&&u>=0&&u<=1&&(!best||t<best.t))best={t,e,x:n.x+t*dx,z:n.z+t*dz};
    }
    return best;
  }
  // Один шаг трещины. Возвращает новый узел, узел встречи (joined) или null, если расти некуда.
  link(n,x,z,o){
    let hit=this.crossing(n,x,z),joined=!!hit;
    if(!hit){
      hit=this.closest(x,z,SNAP*1.2,e=>e.a===n||e.b===n);
      joined=!!hit;
    }
    let m;
    if(hit){
      const {e}=hit,end=Math.hypot(hit.x-e.a.x,hit.z-e.a.z)<SNAP?e.a:Math.hypot(hit.x-e.b.x,hit.z-e.b.z)<SNAP?e.b:null;
      x=end?end.x:hit.x;z=end?end.z:hit.z;
      const other=this.crossing(n,x,z,end);
      if(other&&other.e!==e&&other.t<.999)return null;
    }
    const len=Math.hypot(x-n.x,z-n.z);
    if(len<.006)return null;
    for(const e of n.e){
      const q=e.a===n?e.b:e.a,l=Math.hypot(q.x-n.x,q.z-n.z);
      if(((q.x-n.x)*(x-n.x)+(q.z-n.z)*(z-n.z))/(l*len)>.975)return null;
    }
    m=hit?this.anchor(hit):this.node(x,z);
    if(m===n)return null;
    for(const e of n.e)if(e.a===m||e.b===m)return {node:m,joined:true};
    this.edge(n,m,o);
    return {node:m,joined};
  }
  // Растущая трещина. target: узел, к которому она идёт; valid(x,z): есть ли там лёд; path копит пройденные узлы.
  grow(n,heading,length,{rand,d=1,t=0,speed=14,target,valid,attract=.4,wild=1}={}){
    const path=[{n,s:0}];
    let base=heading,s=0,joined=false;
    const drift=(rand()-.5)*.9*wild;
    for(let i=0;i<220&&s<length;i++){
      let ds=.045+.12*rand()**1.4;
      base+=drift*ds;const k=ds/.14;
      if(rand()<.05*k)base+=(rand()-.5)*.8*wild;
      let goal=null;
      if(target){
        const dx=target.x-n.x,dz=target.z-n.z,D=Math.hypot(dx,dz);
        goal=Math.atan2(dz,dx);
        base+=wrap(goal-base)*Math.min(1,k*(.22+.16/Math.max(D,.1)));
        if(D<.24){const r=this.link(n,target.x,target.z,{d,t:t+(s+D)/speed});if(r){path.push({n:r.node,s:s+D});joined=r.joined||r.node===target;}s+=D;break;}
      }else if(attract&&i>1){
        // Рядом с другой трещиной лёд слабее: конец сворачивает к ней.
        const q=this.closest(n.x+.12*Math.cos(base),n.z+.12*Math.sin(base),attract,e=>e.t>=t); // к своим же лучам не тянется, иначе завивается
        if(q)base+=wrap(Math.atan2(q.z-n.z,q.x-n.x)-base)*.4*k;
      }
      const a=base+(rand()-.5)*.52*wild,x=n.x+ds*Math.cos(a),z=n.z+ds*Math.sin(a);
      if(valid&&!valid(x,z))break;
      const depth=target?d:d*(1-.35*s/length);
      const r=this.link(n,x,z,{d:d>=1?1:depth,t:t+(s+ds)/speed});
      if(!r)break;
      s+=ds;n=r.node;path.push({n,s});
      if(r.joined){joined=true;break;}
    }
    return {path,length:s,joined,end:n,time:t+s/speed};
  }
  // Замкнутые области из сквозных трещин, появившихся к моменту now. Висячие концы не считаются.
  // box: x, z и полуширина участка. Без него перебирается вся сеть, а она за игру вырастает до тысяч рёбер.
  faces(now=Infinity,box){
    const deg=new Map(),live=new Set(),queue=[];
    for(const e of box?this.near(box.x,box.z,box.x,box.z,box.r):this.edges)if(e.d>=1&&e.t<=now)live.add(e);
    for(const e of live)for(const n of [e.a,e.b])deg.set(n,(deg.get(n)||0)+1);
    for(const [n,k] of deg)if(k===1)queue.push(n);
    while(queue.length){
      const n=queue.pop();
      for(const e of n.e)if(live.has(e)){
        live.delete(e);const m=e.a===n?e.b:e.a,k=deg.get(m)-1;deg.set(m,k);if(k===1)queue.push(m);
      }
    }
    const fan=new Map();
    const out=n=>{
      let f=fan.get(n);
      if(!f){f=[...n.e].filter(e=>live.has(e)).map(e=>{const m=e.a===n?e.b:e.a;return {e,m,a:Math.atan2(m.z-n.z,m.x-n.x)};}).sort((p,q)=>p.a-q.a);fan.set(n,f);}
      return f;
    };
    const seen=new Map(),res=[];
    for(const first of live)for(const from of [first.a,first.b]){
      if(seen.get(first)?.has(from))continue;
      const loop=[];let e=first,n=from,open=false;
      for(let guard=0;guard<20000;guard++){
        let s=seen.get(e);if(!s)seen.set(e,s=new Set());
        if(s.has(n))break;
        s.add(n);loop.push({e,n});
        if(e.a===n?e.l:e.r)open=true;
        const m=e.a===n?e.b:e.a,f=out(m),i=f.findIndex(q=>q.e===e);
        const next=f[(i+f.length-1)%f.length];n=m;e=next.e;
      }
      const poly=loop.map(h=>[h.n.x,h.n.z]);
      if(loop.length<3)continue;
      const m=measure(poly);
      if(m.area>1e-4)res.push({loop,poly,open,...m});
    }
    return {faces:res,live};
  }
  // Вырезать область: край становится берегом полыньи, недоросшие трещины уходят вместе с куском.
  take(face,x=face.x,z=face.z){
    const g=new Sheet(),map=new Map(),own=new Set(face.loop.map(h=>h.e));
    const copy=n=>{let m=map.get(n);if(!m)map.set(n,m=g.node(n.x-x,n.z-z));return m;};
    let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
    for(const [a,b] of face.poly){x0=Math.min(x0,a);x1=Math.max(x1,a);z0=Math.min(z0,b);z1=Math.max(z1,b);}
    for(const e of this.near(x0,z0,x1,z1,0)){
      if(own.has(e)||!inside(face.poly,(e.a.x+e.b.x)/2,(e.a.z+e.b.z)/2))continue;
      g.edge(copy(e.a),copy(e.b),{d:e.d,t:e.t});this.drop(e);
    }
    for(const {e,n} of face.loop){
      const m=e.a===n?e.b:e.a;
      g.edge(copy(n),copy(m),{d:1,t:0,r:true});
      if(e.a===n)e.l=true;else e.r=true;
    }
    for(const e of own)if(e.l&&e.r)this.drop(e);
    this.rev++;
    return g;
  }
  // Удар ослабляет трещины рядом: неглубокие доходят до воды.
  deepen(x,z,radius,amount){
    let changed=false;
    for(const e of this.near(x,z,x,z,radius)){
      if(e.d>=1)continue;
      const d=Math.hypot((e.a.x+e.b.x)/2-x,(e.a.z+e.b.z)/2-z);
      if(d>radius)continue;
      e.d=Math.min(1,e.d+amount*(1-.45*d/radius));if(e.d>.97)e.d=1;changed=true;
    }
    if(changed)this.rev++;
    return changed;
  }
  data(){
    const id=new Map(),n=[];
    for(const v of this.nodes){id.set(v,n.length/2);n.push(+v.x.toFixed(4),+v.z.toFixed(4));}
    return {n,e:[...this.edges].map(e=>[id.get(e.a),id.get(e.b),+e.d.toFixed(2),(e.l?1:0)+(e.r?2:0)]),h:this.hair.map(h=>h.map((v,i)=>i===4?0:+v.toFixed(3)))};
  }
  static from(data){
    const g=new Sheet();if(!data)return g;
    const v=[];for(let i=0;i<data.n.length;i+=2)v.push(g.node(data.n[i],data.n[i+1]));
    for(const [a,b,d,f] of data.e)g.edge(v[a],v[b],{d,l:!!(f&1),r:!!(f&2)});
    g.hair=data.h||[];
    return g;
  }
}
/* Удар по льду.
   hit: x, z место; dir направление длинной стороны предмета; len её длина; r радиус пятна;
   power отношение силы удара к прочности (1 и больше: пролом); size обычный размер куска для этой толщины. */
export function strikeIce(g,hit,{rand,t=0,valid,open}){
  const {x,z,power}=hit,through=power>=1,d=through?1:Math.min(.92,.30+.62*power);
  const size=hit.size,arms=[],o={rand,d,t,valid},len=hit.len||0;
  const pick=(p,s)=>{let b=p[0];for(const q of p)if(Math.abs(q.s-s)<Math.abs(b.s-s))b=q;return b;};
  const near=g.closest(x,z,.12);
  let root=near?g.anchor(near):g.node(x,z);
  // Удар в уже треснувшее место: прежние трещины становятся лучами этого разлома.
  for(const e0 of [...root.e]){
    const path=[{n:root,s:0}];let n=root,e=e0,s=0;
    for(let i=0;i<60&&s<size*1.6;i++){
      const m=e.a===n?e.b:e.a,ax=m.x-n.x,az=m.z-n.z,l=Math.hypot(ax,az);
      if(through)e.d=1;
      s+=l;path.push({n:m,s});
      if(m===root)break;
      let next=null,best=.3;
      for(const q of m.e){if(q===e||q.l||q.r)continue;const k=q.a===m?q.b:q.a,c=((k.x-m.x)*ax+(k.z-m.z)*az)/(l*Math.hypot(k.x-m.x,k.z-m.z));if(c>best){best=c;next=q;}}
      if(!next||path.some(p=>p.n===(next.a===m?next.b:next.a)))break;
      n=m;e=next;
    }
    const q=path[Math.min(path.length-1,3)].n;
    arms.push({path,length:s,end:path.at(-1).n,a:Math.atan2(q.z-z,q.x-x),old:true});
  }
  const arm=(n,a,l,more)=>{
    if(open?.(n.x+.05*Math.cos(a),n.z+.05*Math.sin(a)))return null;
    const p=g.grow(n,a,l,{...o,...more});
    if(p.path.length<2)return null;
    p.a=Math.atan2(p.path[Math.min(p.path.length-1,3)].n.z-z,p.path[Math.min(p.path.length-1,3)].n.x-x);
    arms.push(p);return p;
  };
  const reach=size*Math.min(1.9,.42+.62*power);
  if(len>.18){
    // Длинный предмет сначала раскалывает лёд вдоль себя, от концов трещины расходятся вилкой.
    for(const side of [0,Math.PI]){
      const a=hit.dir+side+(rand()-.5)*.14,l=len*.5;
      const spine=g.grow(root,a,l,{...o,wild:.45,attract:0});
      if(spine.path.length<2)continue;
      spine.a=a;arms.push(spine);
      const q=spine.path;
      if(!spine.joined){
        const n=rand()<.35+.3*power?2:1,first=rand()<.5?-1:1;
        for(let i=0;i<n;i++)arm(spine.end,a+(n>1?(i?1:-1)*(.3+.6*rand()):first*.5*rand()),reach*(.45+.9*rand()));
      }
      const ribs=Math.round(len*(.15+.32*Math.min(power,2))*(.5+rand()));
      for(let i=0;i<ribs;i++){
        const s=pick(q,l*(.12+.8*rand())),w=(rand()<.5?-1:1)*(1.05+.9*rand());
        arm(s.n,a+w,reach*(.35+.9*rand()));
      }
    }
  }else{
    // Точечный удар: несколько главных трещин под случайными углами, остальные отходят от них в стороне от центра.
    const n=Math.round(Math.max(2,Math.min(6,1.6+1.5*Math.min(power,2.6)+1.4*rand())));
    const gaps=Array.from({length:n},()=>.30+rand()**1.6),sum=gaps.reduce((a,b)=>a+b,0);
    let a=(hit.dir??rand()*TAU)+(rand()-.5)*.3;
    for(let i=0;i<n;i++){
      const main=i===0||rand()<.45,l=reach*(main?.8+.8*rand():.35+.55*rand());
      const donor=i>1&&rand()<.55&&arms.length?arms[Math.floor(rand()*arms.length)]:null;
      // Новые трещины идут в самый широкий ещё целый сектор.
      const A=arms.map(p=>p.a).sort((p,q)=>p-q);
      if(A.length>1&&(A.length>2||i>0)&&through){
        let k=0,w=0;A.forEach((v,j)=>{const gap=(j+1<A.length?A[j+1]:A[0]+TAU)-v;if(gap>w){w=gap;k=j;}});
        if(w<1.0)break;
        a=A[k]+w*(.32+.36*rand());
      }
      if(donor)arm(pick(donor.path,donor.length*(.10+.45*rand())).n,a,l);else arm(root,a,l);
      a+=TAU*gaps[i]/sum;
    }
  }
  // Короткое лезвие: от зарубки в стороны идут ещё одна-три трещины.
  if(len>.18&&len<.6){
    const n=through?2+Math.floor(2.4*rand()):Math.floor(1+2.2*rand()*power*1.6);
    for(let i=0;i<n;i++)arm(root,hit.dir+(i%2?-1:1)*(.7+1.6*rand()),reach*(.35+.8*rand()));
  }
  // Ответвления.
  for(const p of [...arms])if(!p.old&&p.length>.45&&rand()<.22+.18*Math.min(power,2)){
    const s=pick(p.path,p.length*(.3+.6*rand()));
    arm(s.n,p.a+(rand()<.5?-1:1)*(.45+.6*rand()),p.length*(.25+.5*rand()));
  }
  // Волосяные трещинки не режут лёд, их только видно. Они гуще у места удара.
  const hairs=(x0,z0,a,l,w,k)=>{
    let s=0;const kink=()=>(rand()-.5)*.7;
    while(s<l){
      const ds=.04+.10*rand(),b=a+kink(),X=x0+ds*Math.cos(b),Z=z0+ds*Math.sin(b);
      if(valid&&!valid(X,Z)||open?.(X,Z))break;
      g.hair.push([x0,z0,X,Z,t+Math.hypot(X-x,Z-z)/12,w*(1-.6*s/l)]);
      if(k&&rand()<.16)hairs(X,Z,b+(rand()<.5?-1:1)*(.4+.8*rand()),(l-s)*.6*rand(),w*.7,k-1);
      a+=(rand()-.5)*.5;x0=X;z0=Z;s+=ds;
    }
  };
  for(const p of arms)if(!p.old)for(let i=0,n=Math.round(p.length*(.5+1.5*rand()));i<n;i++){
    const q=p.path[Math.floor(rand()**1.3*p.path.length)].n;
    hairs(q.x,q.z,p.a+(rand()<.5?-1:1)*(.35+1.1*rand()),size*(.06+.34*rand()**2),.16+.22*rand(),1);
  }
  for(let i=0,n=3+Math.round(5*rand()*Math.min(power,1.6));i<n;i++)hairs(x+(rand()-.5)*.12,z+(rand()-.5)*.12,rand()*TAU,size*(.08+.38*rand()**1.5),.14+.24*rand(),2);
  // Поверхностное продолжение самых длинных лучей. Для них свой генератор,
  // чтобы рисунок не менял разбиение плиты и последующие удары.
  if(power>1.1 && valid){
    const noise=rng(Math.floor((x*71+z*173+t*37)*1000));
    for(const arm of arms.filter(a=>!a.old && a.length>.6).sort((a,b)=>b.length-a.length).slice(0,3)){
      let X=arm.end.x,Z=arm.end.z;
      const n=Math.ceil(Math.min(6,size*(power-1)*1.6)/.22);
      for(let i=0;i<n;i++){
        const angle=arm.a+(noise()-.5)*.56;
        const u=X+.22*Math.cos(angle),v=Z+.22*Math.sin(angle);
        if(!valid(u,v)||open?.(u,v))break;
        g.hair.push([X,Z,u,v,t+Math.hypot(u-x,v-z)/12,.7-.48*i/n]);
        X=u;Z=v;
      }
    }
  }
  if(g.hair.length>5000)g.hair.splice(0,g.hair.length-5000);
  // Клин между лучами ломается у основания поперёк. У каждого клина своё расстояние, часть клиньев держится.
  const hinge=(chance,far)=>{
    if(!arms.length)return;
    const L=[...arms].filter(p=>p.length>.16).sort((p,q)=>p.a-q.a);
    for(let i=0;i<L.length;i++){
      const p=L[i],q=L[(i+1)%L.length];
      if(L.length<2||p===q||rand()>chance)continue;
      const base=size*far*(.30+.85*rand());
      const s=pick(p.path,Math.min(p.length*.96,base)),e=pick(q.path,Math.min(q.length*.96,base*(.55+.9*rand())));
      if(s.n===e.n||!g.nodes.has(s.n)||!g.nodes.has(e.n))continue;
      let gap=q.a-p.a;if(gap<=0)gap+=TAU;
      const toward=Math.atan2(e.n.z-s.n.z,e.n.x-s.n.x);
      // Широкий клин обходим дугой, иначе трещина пройдёт через место удара.
      const c=g.grow(s.n,gap>2.4?p.a+1.2:toward+(rand()-.5)*.5,size*7,{...o,d:1,target:e.n,attract:0,t:t+s.s/14,wild:.75});
      if(c.path.length>1){c.a=p.a+gap/2;c.cross=true;}
    }
  };
  if(!root.e.size)g.nodes.delete(root);
  return {arms,hinge,through};
}
