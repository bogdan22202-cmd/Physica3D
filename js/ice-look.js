// Вид льда. Один и тот же рисунок у целого поля и у отколотых льдин, поэтому льдина сохраняет свой кусок узора.
// Подключать после COMMON: нужны sky, uAmbT, uSunC, uSun, tNoise, tWaves.
export const ICE_GLSL=`
struct Ice{ vec3 al; vec2 slope; float snow; };
// Насколько взгляд смещается вбок, пока проходит лёд насквозь.
vec2 iceShift(vec3 V,float h){ return -V.xz*h*1.25/sqrt(max(.42,1.-.57*dot(V.xz,V.xz))); }
// Старые сквозные трещины: длинные линии с разрывами. y: линия на поверхности, x: плоскость излома, уходящая вглубь.
vec2 iceSeam(vec2 p,vec2 shift,float gap,float turn,float seed,float px,float wob){
  vec2 dir=vec2(cos(turn),sin(turn));
  float u=dot(p,dir)+wob,id=floor(u/gap+.5),k=fract(sin(id*12.9898+seed)*43758.5453);
  float d=u-id*gap-(k-.5)*gap*.6,v=dot(p,vec2(-dir.y,dir.x));
  float run=smoothstep(.44,.56,textureLod(tNoise,vec2(v*.017+k*7.,k*3.+seed),0.).r);
  float wide=max(px,.007),line=(1.-smoothstep(wide*.4,wide*1.3,abs(d)))*min(1.,.012/wide);
  float b=d+dot(shift,dir)+(fract(k*7.3)-.5)*.13,t=clamp(d/(d-b+(d<b?-1e-5:1e-5)),0.,1.);
  float grain=.45+.9*textureLod(tNoise,vec2(v*.9+k,t*.23+k*5.),0.).r;
  float sheet=(d*b<0.?1.:0.)*(1.-t)*grain*(1.-smoothstep(.03,.12,px));
  return vec2(sheet,line)*run;
}
// Пузыри вмёрзли слоями один под другим: под углом видны столбики белых дисков.
float iceBubbles(vec2 p,vec2 shift,float px,int layers){
  float fade=1.-smoothstep(.010,.035,px),sum=0.;
  if(fade<=0.)return 0.;
  float patch_=smoothstep(.50,.66,textureLod(tNoise,p*.031+.4,0.).g);
  for(int k=0;k<layers;k++){
    float depth=.18+.27*float(k);
    vec2 q=(p+shift*depth)*4.3,cell=floor(q),f=fract(q)-.5;
    vec3 r=fract(vec3(cell.xyx)*vec3(.1031,.1030,.0973)); r+=dot(r,r.yzx+33.33); r=fract((r.xxy+r.yzz)*r.zyx);
    float size=(.035+.12*r.z*r.z)*(1.-.22*float(k)),d=length((f-(r.xy-.5)*.55)*vec2(1.,1.+.4*r.x));
    float edge=px*4.3+.012,disc=1.-smoothstep(size-edge,size+edge,d);
    sum=max(sum,disc*(.50+.50*smoothstep(size*.3,size,d))*step(r.y,.10+.62*patch_)*(1.-.36*float(k)));
  }
  return sum*fade;
}
Ice iceSkin(vec2 p,vec2 shift,float h,float px,float soak,int layers){
  float thick=smoothstep(.025,.235,h);
  float big=texture(tNoise,p*.006).r,mid=texture(tNoise,p*.025).r,fine=texture(tNoise,p*.13).r;
  float grit=texture(tNoise,p*.83).g;
  float cloud=big*.58+mid*.29+fine*.13;
  // Тонкий прозрачный лёд почти чёрный, толстый бирюзовый с молочными прослойками.
  vec3 al=mix(vec3(.008,.036,.054),vec3(.066,.185,.235),thick);
  al*=.45+cloud*1.05;
  float milk=texture(tNoise,mat2(.12,.04,-.21,.013)*(p+shift*.8)).r;
  al=mix(al,vec3(.26,.43,.49),smoothstep(.50,.86,milk*.62+cloud*.38)*(.22+.25*thick));
  float wob=(mid-.5)*3.2+(fine-.5)*.34;
  vec2 s=iceSeam(p,shift,7.3,.31,1.7,px,wob);
  s=max(s,iceSeam(p,shift,9.7,1.42,5.1,px,wob*.8));
  if(layers>1)s=max(s,iceSeam(p,shift,5.9,2.47,9.3,px,wob*1.2));
  al=mix(al,vec3(.38,.68,.76),s.x*.62);
  al=mix(al,vec3(.62,.78,.83),iceBubbles(p,shift,px,layers)*.78);
  al=mix(al,vec3(.72,.88,.93),s.y*.85);
  // Позёмка: снег лежит полосами вдоль ветра, у края тонкий и рваный.
  vec2 w=mat2(.90,.44,-.44,.90)*p;
  float drift=texture(tNoise,w*vec2(.013,.034)).r*.60+texture(tNoise,w*vec2(.050,.11)+.3).g*.27+texture(tNoise,w*vec2(.31,.62)).r*.13;
  float snow=smoothstep(.495,.535,drift+(fine-.5)*.07+(grit-.5)*.05),dust=smoothstep(.43,.51,drift)*.13*fine;
  snow=max(snow*(.72+.25*fine+.28*grit),dust);
  vec2 ridge=texture(tWaves,w*vec2(.045,.16)).xy-.5;
  // Вода, выплеснутая из пролома, превращает снег в тёмную кашу.
  snow*=1.-.80*soak;al*=1.-.30*soak;
  al=mix(al,mix(vec3(.74,.84,.93),vec3(.90,.95,1.),drift),clamp(snow,0.,1.));
  vec2 slope=(texture(tWaves,p*.034).xy-.5)*.055+(texture(tWaves,p*.31).xy-.5)*.030*(1.-smoothstep(.01,.06,px));
  return Ice(al,mix(slope,ridge*.55,clamp(snow,0.,1.)),clamp(snow,0.,1.));
}
vec3 iceLight(Ice s,vec3 V,float li,vec3 mirror,float hit){
  vec3 n=normalize(vec3(s.slope.x,1.,s.slope.y));
  vec3 c=s.al*(uAmbT+uSunC*li*max(0.,dot(n,uSun)));
  float nv=clamp(dot(n,V),0.,1.),F=.03+.72*pow(1.-nv,5.);
  vec3 R=reflect(-V,n);R.y=max(abs(R.y),.004);
  c=mix(c,mix(sky(R),mirror,hit),F*(1.-.92*s.snow));
  vec3 H=normalize(V+uSun);float nh=max(dot(n,H),0.);
  return c+uSunC*li*(1.-s.snow)*(pow(nh,900.)*2.6+pow(nh,70.)*.075);
}
`;
