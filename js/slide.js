// Координата u растёт вверх по склону. Один профиль для рисунка разрыва
// и расчёта переноса. Смещения привязаны к месту, а не к кадру.
export const SLIDE = `
vec3 slideProfile(float u,float v,vec2 center){
  float seed=dot(center,vec2(.137,.083));
  float bend=v+.14*sin(5.7*u+seed)+.075*sin(12.*u-2.7*v-seed);
  float lip=.10*sin(9.*v+seed)+.049*sin(21.*v+4.*u-seed);
  float r=length(vec2(u+lip,bend*(1.+.18*u)))+.08*sin(13.*bend+8.*u+seed);
  // Разные участки края теряют опору по очереди.
  float flank=smoothstep(.04,.38,bend)+smoothstep(.12,.55,-bend)*1.8;
  float joint=.5+.5*sin(9.*u+3.*v+seed)*sin(7.*v-4.*u-seed);
  float delay=.12+1.25*(u+.8)+1.52*flank+.28*joint;
  return vec3(r,max(.05,delay),smoothstep(.58,.91,joint));
}`;
