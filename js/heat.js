import {PREC} from './fullscreen.js';
import {WORLD} from './island.js';

// Оценка перегрева поверхностного слоя над фоном 20 °C.
// xy — центр, z — радиус, w — секунды с момента последнего удара.
export const HEAT = `
uniform vec4 uHeat;
float excessAt(vec2 p,float age){
  if(uHeat.z<=0.)return 0.;
  float r=length(p-uHeat.xy)/uHeat.z;
  return 1300.*(1.-smoothstep(.23,1.26,r))*exp(-max(0.,age)/9.);
}
`;

export const STEAM_V = PREC+HEAT+`
in vec3 position;
in vec4 aG;
uniform sampler2D tHotWater;
uniform mat4 viewMatrix,projectionMatrix;
uniform vec4 uWind;
out vec2 st;
out float opacity;
void main(){
  float a=aG.x*6.2831853;
  vec2 p=uHeat.xy+vec2(cos(a),sin(a))*sqrt(aG.y)*uHeat.z*1.1;
  vec2 uv=p/${WORLD.toFixed(1)}+.5;
  vec2 bed=textureLod(tHotWater,uv,0.).xy;
  float life=2.+aG.z*2.;
  float age=fract(uHeat.w/life+aG.w)*life;
  float f=age/life;
  float hot=excessAt(p,uHeat.w-age);
  opacity=.23*smoothstep(80.,660.,hot)*smoothstep(.0,.025,bed.y)
    *smoothstep(0.,.14,f)*(1.-smoothstep(.28,1.,f));
  st=position.xy;
  if(age>uHeat.w||opacity<=0.||any(notEqual(uv,clamp(uv,0.,1.)))){
    gl_Position=vec4(2.,2.,2.,1.);return;
  }
  p+=uWind.xy*uWind.z*age*.65;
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
