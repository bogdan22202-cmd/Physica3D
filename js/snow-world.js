// Снежные игры в мире: связывает расчёт из snowplay.js с человеком, деревьями, крышами, звуком и подсказками.
import {Shots,newBall,seat,above,tower,rayBalls,stepBall,shoveBalls,slideRoof,roofSnow,stepSlab,newSled,stepSled,skate,kilos,HOLD,START,MAX_BALLS} from './snowplay.js';
import {partBox,snowy,floorAt} from './build.js';
import {hangs} from './icicles.js';
import {radius,half} from './stones.js';
import {snow as snowBase} from './winter.js';
const SNOW=[1.35,1.42,1.5],SPRAY=[.72,.84,.90],hyp=Math.hypot,clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),REACH=3.6,BREATH=30;
// G: общие вещи из main.js. sim, view, life приходят функциями, потому что остров может смениться.
export function snowGames(G){
  const {me,S,sound,tip,kick,touch}=G;let sim=null,P=null,wet=null,held=null,chain=[],roofT=3,rider=null,sprayT=0,trail=0,last=null,n=0,air=BREATH,slip=0,strideT=0,warned=0;
  const near=(o,R=40)=>clamp(1-hyp(o.x-me.x,o.z-me.z)/R,0,1);
  function begin(s){ // новый остров или другой сезон
    S.offer='';G.rideUI('');sim=s;held=null;chain=[];rider=null;wet=null;S.skate=S.dive=false;S.ride=null;S.lean=0;S.breath=null;P={shots:new Shots(),balls:s.balls||=[],slabs:[],bubbles:[]};n=0;for(const b of s.balls)n=Math.max(n,+String(b.id).slice(1)||0);
    s.play={get shots(){return P.shots.list;},get splats(){return P.shots.splats;},get balls(){return s.balls;},get slabs(){return P.slabs;},get bubbles(){return P.bubbles;},get sled(){return rider;}};
  }
  const W=()=>sim.winter,ground=(x,z)=>G.ground(x,z);
  // Уровень воды процессор знает только возле человека, дальше считаем его тем же озером
  const water=(x,z)=>{const g=ground(x,z);if(g<.12)return 0;return wet&&hyp(x-wet.x,z-wet.z)<26&&g<wet.level-.06?wet.level:null;};
  const ice=(x,z)=>{const y=water(x,z);if(y===null||!W().active)return null;return W().iceAt(x,z,y,y-ground(x,z),0)>0&&!W().open(x,z)?y:null;};
  const snow=(x,z,g=ground(x,z))=>W().active&&water(x,z)===null&&!sim.room(x,z,g)?W().snowAt(x,z,g,0):0;
  const top=(x,z)=>{const y=ice(x,z);if(y!==null)return y;const g=ground(x,z);return g+snow(x,z,g)*.62;};
  const cover=(x,z)=>{const y=ice(x,z);if(y!==null)return y;const g=ground(x,z);return Math.max(water(x,z)??-1e3,floorAt(sim.parts,{x,z,y:me.y+30},g+snow(x,z,g)*.8));};
  const look=()=>W().active?Math.round(8*(1-W().melt))/8:0;
  function puff(x,y,z,k=1,m=4){
    G.view().held.burst(x,y,z,SNOW,Math.round(8+10*k),1.6+1.2*k,.018+.014*k,y-1.2);
    for(let i=0;i<m;i++){const a=Math.random()*6.28,v=.5+1.1*k*Math.random();G.view().dust.emit({x,y,z,vx:Math.cos(a)*v,vz:Math.sin(a)*v,vy:.3+.8*Math.random()*k,size:.10+.20*k*Math.random(),grow:.5+.5*k,life:.6+.7*Math.random(),alpha:.40+.20*k,sink:.9,drag:2.4,floor:y-1.5});}
  }
  const heap=(x,z,r,h,max=.9)=>W().relief.add(x,z,r,h,(a,b,v)=>Math.min(v,max));
  function hollowOut(x,z,r,h){const w=W(),[k,gone]=w.cover,y=ground(x,z);w.relief.add(x,z,r,-h,(a,b,q)=>Math.max(q,Math.min(w.relief.at(a,b),gone-snowBase(a,b,y,0)*k)));}
  function burstBall(b){if(b.burst)return;b.burst=true;puff(b.x,b.y,b.z,1+b.r*2,Math.round(6+16*b.r));G.view().held.burst(b.x,b.y,b.z,SNOW,Math.round(16+30*b.r),2+3*b.r,.05+.05*b.r,b.y-b.r);if(ice(b.x,b.z)===null)heap(b.x,b.z,.6+b.r,.35*b.r);sound.hit('flump',near(b)*(.5+b.r));if(b===held)held=null;sim.markManual();}
  /* ---------- снег с крыш ---------- */
  function shakeRoof(p,wait=0){if(p&&roofSnow(p,sim.parts,look())>.25&&!chain.some(c=>c.p===p))chain.push({p,t:wait});}
  function roofs(dt,warm){
    for(const c of chain)if((c.t-=dt)<=0){
      c.done=true;if(!sim.parts.includes(c.p))continue;const L=slideRoof(c.p,sim.parts,look(),me);if(!L.length)continue;P.slabs.push(...L);if(P.slabs.length>90)P.slabs.splice(0,P.slabs.length-90);sim.partsVersion++;sim.markManual();sound.hit('slide',near(c.p));
      // Соседний пласт лишается опоры и едет следом
      for(const q of sim.parts)if(q.kind==='deck'&&q!==c.p&&Math.abs(q.y-c.p.y)<.4&&hyp(q.x-c.p.x,q.z-c.p.z)<2.2)shakeRoof(q,.18+.2*Math.random());
    }
    chain=chain.filter(c=>!c.done);
    for(const s of P.slabs)stepSlab(s,dt,cover,(e,o)=>{
      if(e==='pass'){if(S.walk&&!o.hit&&hyp(o.x-me.x,o.z-me.z)<.6&&o.y<me.y+1.75&&o.y>me.y+.4){o.hit=o.dead=true;puff(o.x,o.y,o.z,1,3);sound.hit('flump',.8);kick(.03);const l=G.life();if(l){l.hurt(2,'slide');l.warm=clamp(l.warm-2,0,100);}if(performance.now()>warned){warned=performance.now()+4000;tip('Снег с крыши! Не стой под краем');}}return;}
      puff(o.x,o.y+.1,o.z,.8,2);sound.hit('flump',near(o,30)*.45);if(ice(o.x,o.z)===null)heap(o.x,o.z,.8,.13);});
    P.slabs=P.slabs.filter(s=>!s.dead);
    // Новый снег ложится на крышу во время снегопада, сам по себе очень медленно
    const f=W().fall,add=Math.max(0,f-(P.fall??f))/.5+dt/1500;P.fall=f;let step=false;for(const p of sim.parts)if(p.slid>0){const was=p.slid;p.slid=Math.max(0,was-add);if(Math.floor(was*6)!==Math.floor(p.slid*6))step=true;}if(step)sim.partsVersion++;
    if(warm&&W().melt<.85&&(roofT-=dt)<0){roofT=5+9*Math.random();const L=sim.parts.filter(p=>p.kind==='deck'&&near(p,45)>0&&roofSnow(p,sim.parts,look())>.25);if(L.length)shakeRoof(L[Math.random()*L.length|0]);}
  }
  /* ---------- комья ---------- */
  function blocks(b){
    let hit=null,far=1e9;const test=(x,z,r,kind,o)=>{const d=hyp(x-b.x,z-b.z)-r;if(d<b.r&&d<far){far=d;hit={x,z,r,kind,o};}};
    for(const t of G.trees(b.x,b.z,b.r+1.4))if(Math.abs(G.treeBase(t)-b.y)<4)test(t.x,t.z,.24*t.s,'tree',t);
    for(const t of G.view().rocks.L)if(!t.gone&&t.s>.35&&Math.abs(t.x-b.x)<5&&Math.abs(t.z-b.z)<5&&b.y-b.r<t.h+t.s*t.sy*.7)test(t.x,t.z,t.s*Math.min(t.sx,t.sz)*.85,'rock',t);
    for(const o of sim.stones)if(o.state!=='carried'&&Math.abs(o.y-b.y)<b.r+half(o))test(o.x,o.z,radius(o)*.9,'rock',o);
    for(const p of sim.parts)if(p.kind!=='deck'&&!(p.kind==='door'&&p.open)&&Math.abs(p.x-b.x)<4&&Math.abs(p.z-b.z)<4){const B=partBox(p);if(b.y-b.r>B.hi.y||b.y+b.r<B.lo.y)continue;const x=clamp(b.x,B.lo.x,B.hi.x),z=clamp(b.z,B.lo.z,B.hi.z);if(x!==b.x||z!==b.z)test(x,z,.001,'part',p);}
    return hit;
  }
  const env={ground,snow,ice,water:(x,z)=>water(x,z)!==null&&ice(x,z)===null,eat(){},blocks};
  function onBall(e,b,k,B){
    if(e==='roll'){const a=b.last;if(a&&hyp(a.x-b.x,a.z-b.z)<1.5&&ice(b.x,b.z)===null){W().press(a.x,a.z,b.x,b.z,Math.min(.5,b.r*.72),'stone');hollowOut(b.x,b.z,Math.max(.55,b.r),.05);}b.last={x:b.x,z:b.z};if(k===undefined&&near(b,30)>0)sound.hit('snow',near(b,30)*(.25+.5*b.r));if(hyp(b.vx,b.vz)>6)puff(b.x,b.y-b.r*.7,b.z,.8,2);}
    else if(e==='burst'){burstBall(b);if(B?.kind==='tree')G.shedTree(B.o,1);if(B?.kind==='part'&&B.o.kind!=='deck')for(const p of sim.parts)if(p.kind==='deck'&&hyp(p.x-B.x,p.z-B.z)<2)shakeRoof(p,.1);if(near(b,8)>0)kick(.03*near(b,8));}
    else if(e==='knock'){sound.hit('flump',near(b)*Math.min(1,k*.2));if(B?.kind==='tree')G.shedTree(B.o,Math.min(.8,k*.15*b.r*2));}
    else if(e==='land')sound.hit('flump',near(b)*Math.min(1,k*.15));else if(e==='melt'){puff(b.x,b.y,b.z,.6,2);sound.hit('splash',near(b));}
  }
  function balls(dt,warm){
    const L=sim.balls;let any=false;
    for(let i=0,m=Math.ceil(dt/.03);i<m;i++)for(const b of L){if(b.dead)continue;stepBall(b,dt/m,env,L,onBall);if(b.state==='move')any=true;}
    const sl=G.slide();if(sl)for(const b of L)if(!b.dead&&b.state!=='carried'&&sl.hit(b.x,b.z)){b.dead=true;burstBall(b);}
    if(warm>0)for(const b of L){b.r-=dt*warm*.00012;if(b.r<.13)b.dead=true;}
    if(L.some(b=>b.dead)){sim.balls=L.filter(b=>!b.dead);any=true;if(held?.dead)held=null;}
    for(const b of sim.balls)if(b.man&&!sim.balls.some(o=>o.id===b.on))b.man=null;
    if(any)sim.edited=true;
  }
  function make(p){
    if(sim.balls.length>=MAX_BALLS){tip(`Больше ${MAX_BALLS} комьев не слепить, разбей лишние`);return;}
    const b=newBall(p.x,p.y+START,p.z);b.id='b'+ ++n;sim.balls.push(b);hollowOut(p.x,p.z,.6,.06);sound.hit('snow');puff(p.x,p.y+.2,p.z,.3,2);sim.markManual();tip('Толкай ком телом по снегу: он растёт. Из трёх выйдет снеговик');
  }
  function lift(b){held=b;b.state='carried';b.on=0;b.man=null;b.vx=b.vy=b.vz=0;S.hand='snow';sound.hit('push');sim.markManual();G.handUI();}
  // Нижний ком ищем впереди, на расстоянии вытянутых рук
  const spot=b=>{for(const k of [1.1,1.7,2.3,2.8]){const s=seat(b,sim.balls,{x:me.x-Math.sin(me.yaw)*k,z:me.z-Math.cos(me.yaw)*k});if(s)return s;}return null;};
  function put(){
    const b=held,o=G.eye(),s=spot(b);held=null;b.state='move';b.still=0;
    if(s){s.on.vx=s.on.vz=0;s.on.state='rest';b.on=s.on.id;b.x=s.x;b.y=s.y;b.z=s.z;b.state='rest';sound.hit('flump',.7);puff(b.x,b.y-b.r*.8,b.z,.3,2);const T=tower(b,sim.balls);if(T.length===3){b.man={yaw:Math.atan2(-(me.x-b.x),-(me.z-b.z))};sound.hit('build',.6,.12);tip('Снеговик готов!');}else tip('Ещё один ком сверху, и выйдет снеговик');}
    else{b.x=me.x-Math.sin(me.yaw)*(.7+b.r);b.z=me.z-Math.cos(me.yaw)*(.7+b.r);b.y=me.y+.6+b.r;}
    sim.markManual();G.handUI();G.save();
  }
  function carry(){const b=held,o=G.eye(),k=.62+b.r;b.x=o.x-Math.sin(me.yaw)*k;b.z=o.z-Math.cos(me.yaw)*k;b.y=o.y-.42-b.r*.62+Math.sin(me.bob*1.6)*.012;}
  // Под рукой снежок или ком: возвращает подсказку и что сделает удар
  function aim(hit,limit){
    if(held){const s=spot(held);return {T:{kind:'throwBall'},deed:{label:s?'Поставить':'Положить',say:'',act:put},say:s?touch?'Поставить ком сверху':'E: поставить ком сверху, ЛКМ бросить':touch?'Ком в руках':'ЛКМ бросить ком, E положить'};}
    if(!G.winter())return null;const o=G.eye(),d=G.way(),R=rayBalls(sim.balls,o,d,Math.min(limit,REACH));
    if(R&&['snow','hands','axe','dig'].includes(S.hand)){
      const b=R.b,up=above(b,sim.balls),man=tower(b,sim.balls).some(q=>q.man),can=b.r<=HOLD&&!up;
      const deed=can&&!man?{label:'Поднять',say:'',act:()=>lift(b)}:null,T=S.hand==='snow'?{kind:'snowball'}:{kind:'ball',b,d:R.t};
      return {T,deed,say:man?S.hand==='axe'?'Разбить снеговика':'Снеговик':can?touch?`Ком ${kilos(b)} кг, можно поднять`:`E: поднять ком, ${kilos(b)} кг`:`Ком ${kilos(b)} кг: толкай телом`};
    }
    if(S.hand!=='snow')return null;
    const deep=hit?snow(hit.x,hit.z):0,here=snow(me.x,me.z)>.03||deep>.03||sim.stock.snow>0;
    return {T:here?{kind:'snowball'}:null,deed:deep>.05&&!sim.room(hit.x,hit.z,hit.y)?{label:'Слепить ком',say:'',act:()=>make(hit)}:null,say:here?deep>.05?touch?'Бросить снежок или слепить ком':'ЛКМ бросить снежок, E слепить ком':'Бросить снежок':'Снега рядом нет'};
  }
  function strike(T){
    const o=G.eye(),d=G.way();
    if(T.kind==='throwBall'){const b=held,v=8.5/(.75+3*b.r);held=null;b.state='move';b.still=0;b.x=o.x+d.x*(.7+b.r);b.y=o.y-.2+d.y*.6;b.z=o.z+d.z*(.7+b.r);b.vx=d.x*v;b.vy=d.y*v+1.6;b.vz=d.z*v;sound.hit('miss');sim.markManual();G.handUI();return true;}
    if(T.kind==='snowball'){if(!(snow(me.x,me.z)>.03)&&sim.stock.snow>0&&!(T.free))sim.stock.snow--;const c=Math.cos(me.yaw),s=Math.sin(me.yaw);P.shots.toss({x:o.x+d.x*.5+c*.13,y:o.y+d.y*.5-.06,z:o.z+d.z*.5-s*.13},d);sound.hit('miss');kick(.003);return true;}
    if(T.kind==='ball'){const b=T.b;if(S.hand==='axe'||S.hand==='dig'){const T_=tower(b,sim.balls);b.dead=true;burstBall(b);for(const q of T_)if(q!==b)q.state='move';kick(.008);}
      else{const v=2.6/(.6+2.4*b.r*b.r);if(above(b,sim.balls)){sound.hit('push');return true;}if(b.on){b.on=0;b.man=null;b.vy=.6;}b.vx+=d.x*v;b.vz+=d.z*v;b.state='move';b.still=0;sound.hit('push');kick(.004);}sim.markManual();return true;}
    return false;
  }
  /* ---------- шаг мира ---------- */
  function step(dt,warm){
    if(!sim)return;if(!W().active){if(sim.balls.length||P.shots.list.length){sim.balls=[];P.shots=new Shots();P.slabs=[];held=null;}bubbles(dt);return;}if(!(dt>0))return;
    if(held&&!sim.balls.includes(held)){held=null;G.handUI();}if(held)carry();
    if(P.shots.list.length)P.shots.step(Math.min(dt,.05),{ground:(x,z)=>top(x,z),trees:(x,z)=>G.trees(x,z,3).map(t=>({x:t.x,z:t.z,y:G.treeBase(t),s:t.s,t})),parts:sim.parts,balls:sim.balls},(e,b,o)=>{
      const k=near(b,45);
      if(e==='ground'&&water(b.x,b.z)!==null&&ice(b.x,b.z)===null){sound.hit('splash',k*.4);G.view().held.burst(b.x,b.y,b.z,SPRAY,10,1.8,.016,b.y);return;}
      puff(b.x,b.y,b.z,.35,3);sound.hit('flump',k*.4);sound.hit('snow',k*.5);
      if(e==='tree')G.shedTree(o.t,.45);if(e==='part'&&o.kind==='deck')shakeRoof(o);
      if(e==='ball'){const T=tower(o,sim.balls),q=T[T.length-1];if(q.man&&(q.beat=(q.beat||0)+1)>3){q.on=0;q.man=null;q.beat=0;q.state='move';q.vx=b.vx*.16;q.vz=b.vz*.16;q.vy=1.2;tip('Голова слетела!');}}});
    if(P.shots.splats.length)P.shots.fade(sim.parts,sim.balls,warm>0?dt*.02:0);
    if(W().icicle>.15)for(const b of P.shots.list){const p=sim.parts.find(q=>{const u=Math.max(Math.abs(b.x-q.x),Math.abs(b.z-q.z));return hangs(q)&&!(q.bare>.5)&&b.y<q.y+.1&&b.y>q.y-.6&&u<1.35&&u>.85;});if(p&&G.knock(p,b)){b.dead=true;puff(b.x,b.y,b.z,.3,2);P.shots.list=P.shots.list.filter(q=>q!==b);}}
    if(sim.balls.length)balls(Math.min(dt,.12),warm);roofs(Math.min(dt,.1),warm>0);bubbles(dt);
  }
  /* ---------- санки, коньки, ныряние ---------- */
  // Что предлагает кнопка здесь и сейчас. o: {frozen, drift, depth, wood}
  function offer(o){
    const k=S.ride?'Встать':S.dive?'Всплыть':S.skate?'Снять коньки':held||sim.carried||sim.lifted||G.life()?.dead?'':o.depth>1.7&&!o.frozen?'Нырнуть':G.winter()&&o.frozen?'Коньки':G.winter()&&o.drift>.05&&!o.wood?'Санки':'';if(k!==S.offer){S.offer=k;G.rideUI(k);}
  }
  function toggle(){
    if(!sim||!S.walk||!S.ready)return;const k=S.offer,w=W();if(!k||G.life()?.dead)return;
    if(G.life()&&(k==='Санки'||k==='Коньки')){const [id,st,fl]=k==='Санки'?['sled',4,0]:['skates',1,2],s=sim.stock;if(!sim.tools[id]){if(s.stick<st||s.flint<fl)return tip(`${k}: нужно веток ${st}${fl?`, осколков камня ${fl}`:''}. Есть ${s.stick}${fl?` и ${s.flint}`:''}`);s.stick-=st;s.flint-=fl;sim.tools[id]=1;sim.markManual();G.packUI();sound.hit('build');}}
    S.offer='';G.rideUI('');
    if(k==='Встать'){me.vy=0;w.dx=rider.vx*.4;w.dz=rider.vz*.4;S.ride=rider=null;S.lean=0;sound.hit('snow');}
    else if(k==='Санки'){S.skate=false;rider=S.ride=newSled(me.x,Math.max(me.y,top(me.x,me.z)),me.z,me.yaw);rider.vx=w.dx||0;rider.vz=w.dz||0;last=null;sound.hit('build',.6);tip(touch?'Джойстик: вперёд толкаться, назад тормозить, в стороны поворот':'W толкаться, S тормоз, A и D поворот, G встать');}
    else if(k==='Коньки'){S.skate=true;sound.hit('stone',.5);tip(touch?'Джойстик вперёд: разгон, в стороны: поворот, назад: тормоз':'W разгон, A и D поворот, S тормоз, Shift быстрее');}
    else if(k==='Снять коньки')S.skate=false;
    else if(k==='Нырнуть'){S.dive=true;me.vy=0;air=BREATH;S.breath=air;sound.hit('splash');tip(touch?'Смотри, куда плыть, и веди джойстик вперёд':'Смотри, куда плыть, и держи W');}
    else if(k==='Всплыть')S.dive='up';
    G.handUI();
  }
  function spray(x,y,z,vx,vz,k,cold){const v=G.view();if(cold)v.held.burst(x,y,z,[1.1,1.25,1.4],Math.round(3+7*k),.8+2.2*k,.009+.008*k,y-.1);if(!cold)v.dust.emit({x,y:y+.1,z,vx:vx*.25+(Math.random()-.5),vz:vz*.25+(Math.random()-.5),vy:.5+1.2*k*Math.random(),size:.10+.16*k,grow:.9,life:.5+.6*Math.random(),alpha:.22+.26*k,sink:.8,drag:1.6,floor:y-.2});}
  function crash(v,what){const s=rider;S.ride=rider=null;S.lean=0;kick(.05);sound.hit('thud',Math.min(1,v/12));sound.hit('flump');navigator.vibrate?.(120);puff(s.x,s.y+.4,s.z,1.4,8);me.vy=2.2;W().dx=-s.vx*.12;W().dz=-s.vz*.12;tip(`Бум! ${what} на скорости ${Math.round(v*3.6)} км/ч`);const l=G.life();if(l&&v>7)l.hurt((v-7)*4,'fall');G.handUI();}
  // Едем на санках. true: ходьбу в этом кадре не считать
  function ride(dt,f,r,a){
    const s=rider;if(!s)return false;const w=W();if(!w.active||sim.tsu||sim.flood>0||G.life()?.dead||!S.walk){S.ride=rider=null;return false;}
    if(me.jump||G.keys.has('Space')){me.jump=false;if(!s.air&&!(s.hop>0)){s.vy=3.4;s.air=true;s.jump=0;s.y+=.04;s.hop=.5;sound.hit('push');}}s.hop=Math.max(0,(s.hop||0)-dt);
    if(a[1]>.04)wet={x:me.x,z:me.z,level:a[0]+a[1]};
    if(water(s.x,s.z)!==null&&ice(s.x,s.z)===null){S.ride=rider=null;sound.hit('splash');G.handUI();return false;}
    const cold=ice(s.x,s.z)!==null,deep=cold?0:snow(s.x,s.z),rub=cold?.012:deep>.04?.032+.03*Math.min(1,deep):.40,was=s.yaw,from={x:s.x,z:s.z};let cut=0;
    stepSled(s,Math.min(dt,.066),f,r,top,rub,(e,_,k)=>{if(e==='carve')cut=Math.max(cut,k);else if(e==='land'){if(k>1.5){sound.hit('flump',Math.min(1,k*.16));kick(Math.min(.04,k*.006));puff(s.x,s.y+.1,s.z,Math.min(1.4,k*.2),Math.round(2+k));}if(s.jump>.55)tip(`Прыжок ${(s.jump*s.v).toFixed(0)} м`);if(k>10){const l=G.life();if(l)l.hurt((k-10)*5,'fall');}s.jump=0;}});
    me.yaw+=s.yaw-was;const v=s.v;me.x=clamp(s.x,-G.LIM,G.LIM);me.z=clamp(s.z,-G.LIM,G.LIM);me.y=s.y;
    if(v>6.5)for(const q of sim.parts.slice())if(snowy(q)&&q.kind==='panel'&&hyp(q.x-s.x,q.z-s.z)<1.3&&Math.abs(q.y-s.y)<2){sim.removePart(q,null,true);puff(q.x,q.y+1,q.z,1.6,12);sound.hit('flump');kick(.03);s.vx*=.7;s.vz*=.7;}
    for(const b of sim.balls)if(!b.dead&&b.state!=='carried'&&hyp(b.x-s.x,b.z-s.z)<b.r+.45&&Math.abs(b.y-s.y)<b.r+.8){if(v>3.5){b.dead=true;burstBall(b);s.vx*=.8;s.vz*=.8;kick(.02);}else{const d=hyp(b.x-s.x,b.z-s.z)||1;me.x=b.x-(b.x-s.x)/d*(b.r+.45);me.z=b.z-(b.z-s.z)/d*(b.r+.45);s.vx*=.3;s.vz*=.3;}}
    const x=me.x,z=me.z,what=G.block(from,ground(x,z)),dx=me.x-x,dz=me.z-z,d=hyp(dx,dz);
    if(d>.001){const n=-(s.vx*dx+s.vz*dz)/d;if(what.tree)G.shedTree(what.tree,Math.min(1,.25+n*.1));if(n>5){crash(v,what.tree?'Дерево':'Препятствие');return true;}if(n>0){s.vx+=1.2*n*dx/d;s.vz+=1.2*n*dz/d;if(n>1)sound.hit('push');}}
    s.x=me.x;s.z=me.z;me.depth=0;me.flow=0;me.run=false;S.room=null;
    // Следы двух полозьев и снежная пыль
    if(!s.air){const c=Math.cos(s.yaw),q=-Math.sin(s.yaw),P_=[-.23,.23].map(k=>({x:s.x+c*k,z:s.z+q*k}));if(!last)last=P_;const go=hyp(P_[0].x-last[0].x,P_[0].z-last[0].z);
      if(go>Math.max(.5,v*.10)){if(go<5&&deep>.03)for(const i of [0,1])w.press(last[i].x,last[i].z,P_[i].x,P_[i].z,.075,'runner');else if(cold&&go<2)for(const i of [0,1]){const t=(s.sc||=[{},{}])[i];t.x=P_[i].x;t.z=P_[i].z;w.scrape(t,-.05);}last=P_;sim.edited=true;}
      sprayT-=dt*(1+cut);if(v>4.5&&deep>.03&&sprayT<0){sprayT=.05;const k=clamp(v/18+cut*.12,0,1);for(const i of [-1,1])spray(s.x-Math.sin(s.yaw)*(.75+v*.035)+c*.34*i,s.y+.10,s.z-Math.cos(s.yaw)*(.75+v*.035)+q*.34*i,s.vx*2.6+c*i*(3+v*.2),s.vz*2.6+q*i*(3+v*.2),k);}
      trail-=dt*v;if(trail<0&&v>1){trail=5+v*.35;sound.hit(cold?'ice':'slide',clamp(.18+v/26+cut*.1,0,1));}
    }else last=null;
    S.lean+=((s.roll*.45+r*Math.min(1,v/12)*-.10)-S.lean)*(1-Math.exp(-dt*7));
    const shake=s.air?0:Math.min(1,v/20)*.012,t=performance.now()/1000;
    G.cam(me.x+Math.sin(s.yaw)*.52,s.y+1.06+Math.sin(t*37)*shake,me.z+Math.cos(s.yaw)*.52,me.pitch+s.tilt*.45,S.lean);
    G.info(`Санки · ${Math.round(v*3.6)} км/ч`);offer({});return true;
  }
  // Коньки на льду: меняет скорость человека, true если сработали
  function glide(dt,f,r,run){
    const w=W(),v=hyp(w.dx,w.dz);if(v>1.2||r)me.yaw-=r*dt*1.75*clamp(v/3,.35,1);const V_={x:w.dx,z:w.dz},q=skate(V_,me.yaw,f,run,dt);w.dx=V_.x;w.dz=V_.z;slip=q.slip;S.lean+=(-r*Math.min(1,v/9)*.13-S.lean)*(1-Math.exp(-dt*6));
    strideT-=dt;if(v>.8&&strideT<0){strideT=f>0?.62:1.5;sound.hit('slide',.25+Math.min(.5,v*.05));if(f>0)sound.hit('ice',.22);}
    const k=S.side=(S.side||1);const t=S.blade||={};t.x=me.x+Math.cos(me.yaw)*.10*k;t.z=me.z-Math.sin(me.yaw)*.10*k;w.scrape(t,-.10);if(strideT>.6)S.side*=-1,S.blade=null;
    if(slip>1.7&&v>2){sprayT-=dt;if(sprayT<0){sprayT=.05;spray(me.x-Math.sin(me.yaw)*.45,me.y+.04,me.z-Math.cos(me.yaw)*.45,w.dx,w.dz,clamp(slip/6,.2,1),true);sound.hit('ice',Math.min(.6,slip*.08));}}
    return v;
  }
  // Под водой: плывём, куда смотрим. o: {ground, level, water, f, r, open}
  function swim(dt,o){
    const w=W(),life=G.life(),h=w.active?w.iceAt(me.x,me.z,o.level,o.water,0):0,roof=h>0&&!w.open(me.x,me.z),lid=o.level-(roof?h+.16:-.10);
    if(!S.dive||o.water<1.2){S.dive=false;S.breath=null;return false;}
    if(!(S.free&&hyp(S.free.x-me.x,S.free.z-me.z)<200))S.free={x:me.x,z:me.z,t:0};if(!roof)S.free={x:me.x,z:me.z,t:performance.now()};
    const up=S.dive==='up',vy=up?1.6:Math.sin(me.pitch)*2.5*o.f-.10+(o.f?0:-.05);S.vy=(S.vy||0)+(vy-(S.vy||0))*Math.min(1,dt*3);let eye=me.y+1.72+S.vy*dt;
    if(!S.dove){S.dove=true;eye=Math.min(eye,o.level-.05);S.vy=-1.6;}
    eye=clamp(eye,o.ground+.35,Math.max(lid,o.ground+.35));me.y=eye-1.72;me.vy=0;
    if(!roof&&eye>o.level-.02&&S.vy>0){S.dive=S.dove=false;S.breath=null;S.vy=0;me.y=o.level-1.35;sound.hit('splash',.7);G.handUI();return false;}
    if(up&&roof){S.dive=true;tip('Сверху лёд: ищи прорубь');}
    air-=dt*(o.f?1.15:1);S.breath=air;
    if((P.bub=(P.bub||0)-dt)<0){P.bub=.9+Math.random()*.8;for(let i=0;i<5;i++)P.bubbles.push({x:me.x-Math.sin(me.yaw)*.55+(Math.random()-.5)*.22,y:eye-.34-Math.random()*.1,z:me.z-Math.cos(me.yaw)*.55+(Math.random()-.5)*.22,r:.004+.011*Math.random()**2,t:0,lid:roof?o.level-h-.01:o.level});sound.hit('gulp',.22);if(P.bubbles.length>140)P.bubbles.splice(0,P.bubbles.length-140);}
    if(air<=0){if(life)life.hurt(14*dt,'drown');else{me.x=S.free.x;me.z=S.free.z;w.dx=w.dz=0;S.dive='up';air=4;tip('Воздух кончился, возвращаю к проруби');}}
    if(life)life.warm=clamp(life.warm-dt*.5,0,100);
    // Подсказка, где выход
    let way='';const x=S.free.x-me.x,z=S.free.z-me.z,d=hyp(x,z);if(roof&&d>1){const c=(-Math.sin(me.yaw)*x-Math.cos(me.yaw)*z)/d,s=(Math.cos(me.yaw)*x-Math.sin(me.yaw)*z)/d;way=` · прорубь ${d.toFixed(0)} м ${c>.7?'впереди':c<-.7?'позади':s>0?'справа':'слева'}`;}
    G.info(`Воздуха на ${Math.max(0,Math.ceil(air))} с${way}`);G.view().iceRoof=roof?1:0;return true;
  }
  function bubbles(dt){if(!P.bubbles.length)return;for(const b of P.bubbles){b.t+=dt;if(b.y<b.lid-b.r)b.y=Math.min(b.lid-b.r,b.y+(.35+9*b.r)*dt);else b.stuck=true;b.x+=Math.sin(b.t*7+b.r*900)*.05*dt*(b.stuck?0:1);}P.bubbles=P.bubbles.filter(b=>b.t<(b.stuck?14:20));}
  return {begin,step,aim,strike,offer,toggle,ride,glide,swim,shakeRoof,get held(){return held;},drop(){if(held){const b=held;held=null;b.state='move';b.still=0;sim.markManual();}},
    leave(){S.offer='';G.rideUI('');this.drop();S.ride=rider=null;S.skate=S.dive=S.dove=false;S.lean=0;S.breath=null;},
    walk(level,depth){if(depth>.04)wet={x:me.x,z:me.z,level};else if(wet&&hyp(wet.x-me.x,wet.z-me.z)>30)wet=null;},
    shove(dt){return sim.balls.length?shoveBalls(sim.balls,me,dt):0;},
    slow(){return held?clamp(1-held.r*.7,.55,.9):1;},get P(){return P;}};
}
