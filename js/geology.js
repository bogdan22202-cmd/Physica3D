// Порядок материалов используется в сохранениях. Плотность в кг/м³,
// seep — относительная скорость просачивания в стенки выработки.
export const strata=[
  ['loam','Почва',1350,1,1.8,1,0],
  ['sand','Песок',1600,1.6,1.15,1,0],
  ['clay','Глина',1850,.12,2.1,1,0],
  ['gravel','Гравий',1750,2,1.45,1,0],
  ['lime','Известняк',2450,.15,3.7,2,.8],
  ['rock','Плотный камень',2650,.06,4.6,2,.55],
  ['basalt','Базальт',2900,.02,5.5,3,.2]
].map(([key,name,density,seep,span,hits,flint],id)=>({key,name,density,seep,span,hits,flint,id,hard:id>=4}));
export const soils=strata.slice(0,4);
export const rocks=strata.slice(4);
// Глубина от исходной поверхности. Подсыпка хранится отдельно.
export function layerAt(x,z,d,h,[clay,sand,gravel,stone]=[0,0,0,.45]){
  const bend=Math.sin(x*.37+z*.23)*.08+Math.sin(z*.51-x*.16)*.05;
  if(d>=h){
    const a=stone+.21*Math.sin((d-h)*.83+x*.025+z*.018)+Math.min(.25,(d-h)*.014);
    return strata[a<.34?4:a<.7?5:6];
  }
  if(d<Math.min(h*.35,.23+bend) && sand<.60 && gravel<.65)return strata[0];
  const f=d/Math.max(.01,h);
  return strata[f<.49+bend ? (sand>.55?1:gravel>.60?3:clay>.44?2:0)
    : f<.80+bend*.6 ? (clay>.32||sand<.60?2:1) : 3];
}
export const GEO_GLSL=`
int stratum(vec2 p,float d,float h,vec4 soil){
  float bend=sin(p.x*.37+p.y*.23)*.08+sin(p.y*.51-p.x*.16)*.05;
  if(d>=h){
    float a=soil.a+.21*sin((d-h)*.83+p.x*.025+p.y*.018)+min(.25,(d-h)*.014);
    return a<.34?4:a<.7?5:6;
  }
  if(d<min(h*.35,.23+bend)&&soil.g<.60&&soil.b<.65)return 0;
  float f=d/max(.01,h);
  return f<.49+bend?(soil.g>.55?1:soil.b>.60?3:soil.r>.44?2:0)
    :f<.80+bend*.6?(soil.r>.32||soil.g<.60?2:1):3;
}
vec3 sedimentColor(int id,float grain){
  vec3 tint=id==1?vec3(.61,.46,.27):id==2?vec3(.37,.109,.042):id==3?vec3(.285,.224,.17):vec3(.14,.068,.027);
  return tint*(.52+.94*grain);
}
`;
// Общие счётчики остаются для старых сохранений и рецептов.
export const LOAD=96; // 60 л по 0,625 л. Считаем доли порции в целых единицах.
export function bins(stock,group=soils){
  const total=group===soils?'soil':'stone';
  const scale=group===soils?LOAD:1;
  let left=Math.round((stock[total]||0)*scale);
  for(const m of group){
    const units=Math.min(left,Math.max(0,Math.round((stock[m.key]||0)*scale)));
    stock[m.key]=units/scale;
    left-=units;
  }
  stock[group===soils?'loam':'rock']+=left/scale;
  return group.filter(m=>stock[m.key]>0);
}
export function spend(stock,n,group=soils){
  const total=group===soils?'soil':'stone';
  if(!(stock[total]>=n))return false;
  const list=bins(stock,group);
  const scale=group===soils?LOAD:1;
  n=Math.round(n*scale);
  stock[total]=(Math.round(stock[total]*scale)-n)/scale;
  for(const m of list){
    const units=Math.round(stock[m.key]*scale),q=Math.min(n,units);
    stock[m.key]=(units-q)/scale;n-=q;
  }
  return true;
}
