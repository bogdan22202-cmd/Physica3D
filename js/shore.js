// Общая интерполяция кромки для сеток воды, земли и пробы под ногами.
export const SHORE_GLSL = `
vec2 shoreCoords(vec2 p,vec2 f,vec4 wet,float resolution){
  // Вдоль мелководья смещаем выборку поперёк берега. Смещение
  // обнуляется на узлах, а на общей стороне зависит только от её концов.
  if(min(min(wet.x,wet.y),min(wet.z,wet.w))<1. &&
     max(max(wet.x,wet.y),max(wet.z,wet.w))>0.){

    vec2 normal=vec2(mix(wet.y-wet.x,wet.w-wet.z,f.y),
                     mix(wet.z-wet.x,wet.w-wet.y,f.x));
    // Не превращаем субметровую кромку в зубцы на крупной сетке.
    float bend=.021*sin(dot(p,vec2(.25,.31))+.55*sin(p.x*.36))
              +.007*cos(dot(p,vec2(.43,-.28)));
    f+=4.*f*(1.-f)*normal*bend*min(1.,resolution/480.);
  }
  return mix(f,smoothstep(0.,1.,f),.68);
}
`;
