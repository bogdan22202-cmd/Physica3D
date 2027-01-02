import {PREC} from './fullscreen.js';
import {WORLD} from './island.js';

// Оценка перегрева поверхностного слоя над фоном 20 °C.
// xy — центр, z — радиус, w — секунды с момента удара.
export const HEAT = `
uniform vec4 uHeat;
uniform vec4 uEarlier[3];
float excessOne(vec2 p,vec4 source,float ago){
  if(source.z<=0.)return 0.;
  float r=length(p-source.xy)/source.z;
  if(r>=1.26)return 0.;
  return 1300.*(1.-smoothstep(.23,1.26,r))*exp(-max(0.,source.w-ago)/9.);
}
float excessAt(vec2 p,float age){
  float ago=uHeat.w-age;
  float t=excessOne(p,uHeat,ago);
  for(int i=0;i<3;i++)t+=excessOne(p,uEarlier[i],ago);
  return t;
}
`;

export const STEAM_V = PREC+HEAT+`
in vec3 position;
in vec4 aG;
uniform sampler2D tHotWater,tWind;
uniform mat4 viewMatrix,projectionMatrix;
uniform vec4 uWind;
out vec2 st;
out float opacity;
void main(){
  int sourceId=gl_InstanceID%4;
  vec4 vent=uHeat;
  if(sourceId>0)vent=uEarlier[sourceId-1];
  if(vent.z<=0.||vent.w>30.){gl_Position=vec4(2.,2.,2.,1.);return;}
  float a=aG.x*6.2831853;
  vec2 p=vent.xy+vec2(cos(a),sin(a))*sqrt(aG.y)*vent.z*1.1;
  vec2 uv=p/${WORLD.toFixed(1)}+.5;
  vec2 bed=textureLod(tHotWater,uv,0.).xy;
  float life=2.+aG.z*2.;
  float age=fract(vent.w/life+aG.w)*life;
  float f=age/life;
  float hot=excessOne(p,vent,age);
  opacity=.23*smoothstep(80.,660.,hot)*smoothstep(.0,.025,bed.y)
    *smoothstep(0.,.14,f)*(1.-smoothstep(.28,1.,f));
  st=position.xy;
  if(age>vent.w||opacity<=0.||any(notEqual(uv,clamp(uv,0.,1.)))){
    gl_Position=vec4(2.,2.,2.,1.);return;
  }
  p+=textureLod(tWind,uv,0.).xy*uWind.z*age*.65;
  vec4 eye=viewMatrix*vec4(p.x,bed.x+bed.y+age*(6.+aG.x*4.),p.y,1.);
  eye.xy+=st*(4.+12.*f)*vec2(1.,1.25);
  gl_Position=projectionMatrix*eye;
}`;
export const STEAM_F = PREC+`
in vec2 st;
in float opacity;
out vec4 color;
void main(){
  float alpha=opacity*(1.-smoothstep(.04,1.,dot(st,st)));
  color=vec4(vec3(.82,.88,.95)*alpha,alpha);
}`;

// Тот же формат для отмены и сохранения. Старые острова без поля heat
// загружаются холодными. Сначала самый свежий источник.
export function restoreHeat(u,rows){
  const list=Array.isArray(rows)?rows.filter(r=>Array.isArray(r)&&r.length===4&&
    r.every(Number.isFinite)&&Math.max(Math.abs(r[0]),Math.abs(r[1]))<=WORLD/2&&
    r[2]>0&&r[2]<=WORLD&&r[3]>=0&&r[3]<=60).slice(0,4):[];
  list.sort((a,b)=>a[3]-b[3]);
  [u.uHeat.value,...u.uEarlier.value].forEach((v,i)=>v.fromArray(list[i]||[0,0,0,0]));
}
export function heatState(u){
  if(!u)return [];
  return [u.uHeat.value,...u.uEarlier.value].filter(v=>v.z>0).map(v=>v.toArray());
}
