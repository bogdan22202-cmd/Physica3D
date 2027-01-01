// Ручная работа: координаты в метрах, ресурсы отдельно от режима редактора.
import { WORLD } from './island.js';
export const REACH=4.5, WALL_HEIGHT=2.2, MAX_HAND_CELL=8;
export const treeKey=t=>Math.round(t.x*100)+':'+Math.round(t.z*100);
export const treeYield=t=>Math.max(3,Math.round(t.s*5));
export const wallCost=L=>Math.max(2,Math.ceil(L/2));
const EMPTY={soil:0,stick:0,flint:0,fish:0,cooked:0,snow:0,stone:0}; // ветки, осколки камня, сырая и жареная рыба
export const copyManual=(s={})=>({wood:Math.max(0,Math.floor(Number(s?.wood)||0)),felled:[...new Set(Array.isArray(s?.felled)?s.felled.filter(x=>typeof x==='string'):[])],timber:Array.isArray(s?.timber)?s.timber.map(b=>({...b})):[],parts:Array.isArray(s?.parts)?s.parts.map(({s:_,...p})=>p):[],bodies:Array.isArray(s?.bodies)?s.bodies:[],
  stones:Array.isArray(s?.stones)?s.stones.map(({q:_,...b})=>b):[],taken:Array.isArray(s?.taken)?s.taken.slice():[],rooms:Array.isArray(s?.rooms)?s.rooms.map(r=>r.slice()):[],balls:Array.isArray(s?.balls)?s.balls.map(b=>({...b,q:b.q?.slice()||[0,0,0,1]})):[],earth:s?.earth||[],stock:{...EMPTY,...s?.stock},tools:{...s?.tools}});
export function treeRay(t,o,d,base=t.b,reach=REACH){
  const dx=o.x-t.x,dz=o.z-t.z,r=Math.max(.35,t.s*.39),a=d.x*d.x+d.z*d.z;
  if(a<1e-6)return Infinity;
  const b=dx*d.x+dz*d.z,c=dx*dx+dz*dz-r*r,disc=b*b-a*c;
  if(disc<0)return Infinity;
  const q=(-b-Math.sqrt(disc))/a,far=(-b+Math.sqrt(disc))/a,k=Math.max(0,q);
  if(far<0||k>reach)return Infinity;
  const y=o.y+d.y*k;
  return y>=base-.5&&y<=base+Math.max(3,5*t.s)?k:Infinity;
}
export function nearPoint(p,o,d,reach=REACH){
  const x=p.x-o.x,y=p.y-o.y,z=p.z-o.z,along=x*d.x+y*d.y+z*d.z;
  return along>0&&Math.hypot(x,y,z)<=reach&&Math.hypot(x-along*d.x,y-along*d.y,z-along*d.z)<.75;
}
export function planHandWall(p,d,L){
  if(L>MAX_HAND_CELL)return null;
  const snap=x=>Math.round((x+WORLD/2)/L)*L-WORLD/2, floor=x=>Math.floor((x+WORLD/2)/L)*L-WORLD/2;
  let a,b;
  if(Math.abs(d.x)>Math.abs(d.z)){const x=snap(p.x),z=floor(p.z);a={x,z,y:p.y};b={x,z:z+L,y:p.y};}
  else {const z=snap(p.z),x=floor(p.x);a={x,z,y:p.y};b={x:x+L,z,y:p.y};}
  return {kind:'dam',hand:true,a,b,crest:Math.round((p.y+WALL_HEIGHT)*4)/4,open:false};
}
export function segmentDistance(p,a,b){
  const dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1)));
  return Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz);
}
// Стены идут по граням клеток. Проверка пересечения между двумя кадрами, а не только конечной точки.
export function wallRay(s,o,d,reach=REACH){
  const vertical=s.a.x===s.b.x,k=vertical?'x':'z',j=vertical?'z':'x';
  if(Math.abs(d[k])<1e-6)return Infinity;
  const t=(s.a[k]-o[k])/d[k],along=o[j]+t*d[j];
  return t>0&&t<reach&&o.y+d.y*t<s.crest&&along>=Math.min(s.a[j],s.b[j])-s.radius&&along<=Math.max(s.a[j],s.b[j])+s.radius?t:Infinity;
}
export function collideWall(from,p,s){
  if(p.y>=s.crest-.1||segmentDistance(p,s.a,s.b)>Math.hypot(p.x-from.x,p.z-from.z)+s.radius)return;
  const vertical=s.a.x===s.b.x,k=vertical?'x':'z',j=vertical?'z':'x',v=s.a[k],lo=Math.min(s.a[j],s.b[j])-s.radius,hi=Math.max(s.a[j],s.b[j])+s.radius;
  const old=from[k]-v,next=p[k]-v;
  const cross=old*next<0,t=cross?old/(old-next):1,along=from[j]+(p[j]-from[j])*t;
  if(along<lo||along>hi||(!cross&&Math.abs(next)>=s.radius))return;
  const side=Math.sign(old)||Math.sign(next)||1;
  p[k]=v+side*s.radius;
}
