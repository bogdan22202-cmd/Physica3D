// Вид льда. Один и тот же рисунок у целого поля и у отколотых льдин, поэтому льдина сохраняет свой кусок узора.
// Подключать после COMMON: нужны sky, uAmbT, uSunC, uSun, tNoise, tWaves.
export const ICE_GLSL=`
uniform sampler2DArray tMat; uniform bool uHD;
// Мокрая снежная каша в воде мельче 8 см. Не служит опорой.
vec3 snowRunoff(vec3 water,vec2 p,float load,vec3 light){
  if(load<.002)return water;
  vec2 drift=textureLod(tNoise,p*.12,0.).rg-.5;
  vec2 q=p+drift*.22;
  float clods=textureLod(tNoise,q*.46,0.).r*.64+textureLod(tNoise,q*1.32,0.).g*.36;
  float grit=textureLod(tNoise,q*3.,0.).r;
  float rim=.62-.17*smoothstep(.012,.47,load);
  float cover=smoothstep(rim-.04,rim+.05,clods+.12*(grit-.5))*smoothstep(.008,.18,load);
  return mix(water,vec3(.66,.78,.86)*light*(.66+.53*grit),cover*.94);
}
// Кромка у берега: рваная корка смёрзшегося снега с резким краем, между пятнами видно то, что под ней.
// Её рисуют и земля, и вода. want: сколько места занять, rgb: цвет, a: есть ли корка.
vec4 shoreCrust(vec2 p,float want,vec3 light){
  // Искажение координат в метрах, разные направления для каждой частоты.
  mat2 rot=mat2(.8,.6,-.6,.8);
  vec2 q=p+(texture(tNoise,p*.017).rg-.5)*.84;
  vec2 r=rot*q;
  float n1=texture(tNoise,r*.067).r,n2=texture(tNoise,q*.271).g;
  float n3=texture(tNoise,rot*r*1.213).r,n4=texture(tNoise,rot*rot*r*4.97).g;
  float n=n1*.34+n2*.34+n3*.22+n4*.10,over=n-mix(.86,.14,want),e=max(fwidth(n),.006);
  float a=smoothstep(-e,e*1.4,over);if(a<.004)return vec4(0.);
  // Край корки тоньше и темнее от воды, дальше сухой наст с зерном.
  float dry=smoothstep(.0,.13,over),grain=n3*.45+n4*.55;
  vec3 al=mix(vec3(.25,.38,.49),vec3(.62,.70,.79),dry)*(.62+.72*grain);
  return vec4(al*light,a);
}
// Лёд нарастает и ломается плитами: у каждой свой порог. age: 0 открытая вода, 1 целое поле
float plates(vec2 p,float age){
  if(age>.93)return 1.;if(age<.03)return 0.;
  p*=.27;p+=.16*vec2(sin(p.y*2.3),sin(p.x*2.7));vec2 i=floor(p),best=vec2(9.,0.);
  for(int b=-1;b<=1;b++)for(int a=-1;a<=1;a++){vec2 c=i+vec2(a,b);vec3 h=fract(sin(vec3(dot(c,vec2(127.1,311.7)),dot(c,vec2(269.5,183.3)),dot(c,vec2(41.7,97.3))))*43758.5);float r=distance(p,c+.15+.7*h.xy);if(r<best.x)best=vec2(r,h.z);}
  float t=.06+.70*best.y;return smoothstep(t,t+.14,age)*mix(.55,1.,smoothstep(.15,.7,age));
}
vec3 bankSlush(vec3 water,vec2 p,float d,float bed,float speed,float lit,out float solid){
  solid=0.;
  if(d>=.14||bed<.4||speed>=3.85)return water;
  vec4 k=shoreCrust(p,(1.-smoothstep(1.6,3.85,speed))*mix(.74,.40,smoothstep(.0,.13,d)),uAmbT+uSunC*max(.0,uSun.y)*lit);
  // Тонкий припай не держит вес. Защищённую от течения отмель закрывает наст.
  float rim=(1.-smoothstep(1.8,3.85,speed))*(1.-smoothstep(.08,.135,d));
  vec3 frost=vec3(.45,.62,.73)*(uAmbT+uSunC*max(.0,uSun.y)*lit);
  k.rgb=mix(frost,k.rgb,k.a);
  solid=max(rim,k.a*(1.-smoothstep(.10,.14,d)));
  return mix(water,k.rgb,solid);
}
float powder(vec2 p,float dist){
  if(uGust.y<.01)return 0.;
  const vec2 D=vec2(-.863,-.505);float a=dot(p,D)-uGust.x,b=dot(p,vec2(-D.y,D.x))+.9*sin(a*.11)+.35*sin(a*.31+p.x*.2);
  float n=textureLod(tNoise,vec2(a*.011,b*.085),0.).r*.62+textureLod(tNoise,vec2((a-uGust.x*.30)*.052,b*.36),0.).g*.38;
  return smoothstep(.55,.80,n+.16*uGust.y)*uGust.y*(1.-smoothstep(60.,170.,dist));
}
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
  if(layers<1)return 0.;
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
// Граница между соседними ячейками: расстояние до середины отрезка между двумя ближайшими точками.
float iceWeb(vec2 p,float px){
  vec2 c=floor(p),f=p-c,a=vec2(9.),b=a,ia=a,ib=a;float da=99.,db=99.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 g=vec2(x,y),id=c+g;vec3 r=fract(vec3(id.xyx)*vec3(.1031,.1030,.0973));r+=dot(r,r.yzx+33.33);
    vec2 q=g+fract((r.xx+r.yz)*r.zy)-f;float d=dot(q,q);
    if(d<da){db=da;b=a;ib=ia;da=d;a=q;ia=id;}else if(d<db){db=d;b=q;ib=id;}
  }
  float e=dot(.5*(a+b),normalize(b-a)),keep=fract(sin(dot(ia+ib,vec2(12.9898,78.233)))*43758.5453);
  float w=max(px*.7,.0022);
  return (1.-smoothstep(w*.5,w*1.5,e))*min(1.,.006/w+.35)*step(.42,keep)*(.4+.6*keep);
}
Ice iceSkin(vec2 p,vec2 shift,float h,float px,float soak,int layers){
  float thick=smoothstep(.025,.235,h);
  float big=texture(tNoise,p*.006).r,mid=texture(tNoise,p*.025).r,fine=texture(tNoise,p*.13).r;
  float grit=texture(tNoise,p*.83).g;
  float cloud=big*.58+mid*.29+fine*.13;
  // Тонкий прозрачный лёд почти чёрный, толстый бирюзовый с молочными прослойками.
  vec3 al=mix(vec3(.009,.037,.062),vec3(.076,.204,.27),thick);
  al*=.45+cloud*1.05;
  // Матовая кайма тонкой плиты. Пузырьки и трещины рисуются поверх неё.
  float edgeIce=1.-smoothstep(.026,.085,h);
  float frost=smoothstep(.32,.67,.48*mid+.30*fine+.22*grit);
  al=mix(al,vec3(.23,.47,.59),edgeIce*(.34+.50*frost));
  float milk=texture(tNoise,mat2(.12,.04,-.21,.013)*(p+shift*.8)).r;
  al=mix(al,vec3(.26,.43,.49),smoothstep(.50,.86,milk*.62+cloud*.38)*(.22+.25*thick));
  float wob=(mid-.5)*3.2+(fine-.5)*.34;
  vec2 s=iceSeam(p,shift,7.3,.31,1.7,px,wob);
  s=max(s,iceSeam(p,shift,9.7,1.42,5.1,px,wob*.8));
  if(layers>1)s=max(s,iceSeam(p,shift,5.9,2.47,9.3,px,wob*1.2));
  al=mix(al,vec3(.38,.68,.76),s.x*.62);
  al=mix(al,vec3(.62,.78,.83),iceBubbles(p,shift,px,h<.09?1:layers)*.78);
  al=mix(al,vec3(.72,.88,.93),s.y*.85);
  // Царапины от позёмки и изморозь: вблизи гладкий лёд не должен быть одноцветным.
  float near_=1.-smoothstep(.006,.04,px);
  if(near_>0.){
    // Паутина старых трещин: ломаные линии кусками, часть граней пропущена.
    float hair=layers>1?iceWeb(p*.62+(fine-.5)*.16,px*.62)*smoothstep(.44,.58,textureLod(tNoise,p*.043+.6,0.).r):0.;
    float rime=texture(tNoise,p*2.3).r*.5+texture(tNoise,p*.61+.2).g*.5;
    al*=1.+(rime-.5)*.55*near_;
    al=mix(al,vec3(.52,.72,.78),hair*.50*near_);
  }
  // Позёмка: снег лежит полосами вдоль ветра, у края тонкий и рваный.
  vec2 w=mat2(.90,.44,-.44,.90)*p;
  float drift=texture(tNoise,w*vec2(.013,.034)).r*.60+texture(tNoise,w*vec2(.050,.11)+.3).g*.27+texture(tNoise,w*vec2(.31,.62)).r*.13;
  float snow=smoothstep(.480,.520,drift+(fine-.5)*.07+(grit-.5)*.05+(texture(tNoise,p*3.3).g-.5)*.05*(1.-smoothstep(.008,.05,px))),dust=smoothstep(.43,.51,drift)*.13*fine;
  // Вблизи: мелкие комки рвут край снега, зёрна дают свет и тень от солнца. Без этого снег под ногами мутный.
  float crisp=1.-smoothstep(.004,.022,px),lump=.5,relief=0.;
  if(crisp>0.){
    vec2 sd=normalize(uSun.xz+1e-4);
    float a=textureLod(tNoise,p*3.7,0.).r,b=textureLod(tNoise,p*11.,0.).g;
    lump=a*.55+b*.45;
    relief=((a-textureLod(tNoise,p*3.7+sd*.05,0.).r)*.9+(b-textureLod(tNoise,p*11.+sd*.05,0.).g)*.7)*crisp;
    float cut=drift+(fine-.5)*.07+(grit-.5)*.05+(lump-.5)*.085;
    snow=mix(snow,smoothstep(.496,.509,cut),crisp);
  }
  snow=max(snow*(.72+.25*fine+.28*grit),dust);
  vec2 ridge=texture(tWaves,w*vec2(.045,.16)).xy-.5;
  // Вода, выплеснутая из пролома, превращает снег в тёмную кашу.
  snow=max(snow,edgeIce*smoothstep(.42,.75,fine*.55+grit*.45)*.73);
  snow*=1.-.80*soak;al*=1.-.30*soak;
  // Зерно и наст: снег на льду не гладкая белая краска, а плотная корка с тенью в ямках.
  float crust=texture(tNoise,w*vec2(.55,1.25)).g,grain=mix(texture(tNoise,p*3.1).r,.5,smoothstep(.006,.05,px));
  al=mix(al,mix(vec3(.44,.56,.70),vec3(.70,.78,.86),clamp(drift*.5+crust*.45+(grain-.5)*.55+.10+(lump-.5)*.75*crisp-relief*1.5,0.,1.)),clamp(snow*(.80+.35*crust),0.,1.));
  vec2 slope=(texture(tWaves,p*.034).xy-.5)*.055+(texture(tWaves,p*.31).xy-.5)*.030*(1.-smoothstep(.01,.06,px));
  if(uHD){
    vec4 inclusion=texture(tMat,vec3(p*.205,11.));
    float clearIce=(1.-smoothstep(.018,.12,px))*(1.-clamp(snow,0.,1.));
    al=mix(al,vec3(.52,.81,.86),clearIce*smoothstep(.33,.92,inclusion.w)*.55);
    slope+=(inclusion.xy-.5)*.08*clearIce;
  }
  return Ice(al,mix(slope,ridge*.55,clamp(snow,0.,1.)),clamp(snow,0.,1.));
}
vec3 iceLight(Ice s,vec3 V,float li,vec3 mirror,float hit){
  vec3 n=normalize(vec3(s.slope.x,1.,s.slope.y));
  vec3 c=s.al*(uAmbT+uSunC*li*max(0.,dot(n,uSun)));
  float nv=clamp(dot(n,V),0.,1.),F=.03+.72*pow(1.-nv,5.);
  vec3 R=reflect(-V,n);R.y=max(abs(R.y),.004);
  // При скользящем взгляде блик не должен закрывать всю фактуру плиты.
  c=mix(c,mix(sky(R),mirror,hit),min(F,.44)*(1.-.92*s.snow));
  vec3 H=normalize(V+uSun);float nh=max(dot(n,H),0.);
  return c+uSunC*li*(1.-s.snow)*(pow(nh,900.)*2.6+pow(nh,70.)*.075);
}
// Замёрзший водопад: сросшиеся ледяные столбы на крутой воде, в щелях между ними ещё бежит струя.
// g: наклон воды, вторая ось узора это высота, поэтому на отвесной стене он не растягивается.
float fallRelief(float u,float y){
  float a=texture(tNoise,vec2(u*.083,y*.0045)).r,b=texture(tNoise,vec2(u*.31+a*.12,y*.013+.3)).g,c=texture(tNoise,vec2(u*1.27,y*.05)).r;
  // Уступы: столбы местами прерываются наплывами.
  return a*.46+b*.34+c*.20+.05*(texture(tNoise,vec2(u*.052+.7,y*.10)).g-.5);
}
vec3 iceFall(vec3 c,vec3 p,vec2 g,vec3 V,float cold,float px,float li,float speed,float mask){
  vec2 q=g*g/max(dot(g,g),1e-4);q=smoothstep(.36,.64,q);q/=q.x+q.y;
  float w=.05+px*1.5,H=q.x*fallRelief(p.z,p.y)+q.y*fallRelief(p.x,p.y);
  float hx=(fallRelief(p.x+w,p.y)-fallRelief(p.x-w,p.y))/(2.*w)*q.y,hz=(fallRelief(p.z+w,p.y)-fallRelief(p.z-w,p.y))/(2.*w)*q.x;
  float thr=mix(.58,.375,clamp(cold,0.,1.1))+.030*clamp(speed-3.,0.,3.);
  float cover=smoothstep(thr-.03,thr+.015,H)*mask;
  if(cover<.004)return c;
  float round_=clamp((H-thr)/.18,0.,1.),knob=texture(tNoise,vec2((p.x*q.y+p.z*q.x)*.23,p.y*.11)).g,fine=texture(tNoise,vec2((p.x*q.y+p.z*q.x)*2.1,p.y*.34)).r;
  // Толстый столб белый от пузырей, тонкий край прозрачный и бирюзовый: сквозь него просвечивает вода.
  vec3 al=mix(vec3(.13,.37,.46),vec3(.52,.74,.82),smoothstep(0.,.45,round_));
  al=mix(al,vec3(.80,.89,.95),smoothstep(.35,.95,round_*.75+knob*.45));
  al*=.80+.30*fine;al*=mix(.55,1.,smoothstep(0.,.28,round_));
  vec3 n=normalize(vec3(-g.x,1.,-g.y));n=normalize(n-vec3(hx,(knob-.5)*.25,hz)*mix(1.5,.6,smoothstep(.02,.3,px)));
  float nl=max(dot(n,uSun),0.),back=pow(max(dot(-V,uSun),0.),3.);
  vec3 L=al*(uAmbT*(.72+.28*n.y)+uSunC*li*(nl*.85+.15+.35*back*(1.-round_)));
  vec3 R=reflect(-V,n);R.y=abs(R.y)+.01;float F=.03+.5*pow(1.-clamp(dot(n,V),0.,1.),5.);
  L=mix(L,sky(R),F*.55);L+=uSunC*li*pow(max(dot(n,normalize(V+uSun)),0.),160.)*1.1*(.4+.6*fine);
  return mix(c,L,cover*mix(.80,.98,round_));
}
// Молодая корка на полынье: от первых игл до чистого тёмного льда. young: доля старой толщины.
vec3 youngIce(vec3 c,vec2 p,vec2 shift,vec3 V,float young,float h,float px,int layers,float li,vec3 mirror){
  // Иглы: вытянутый шум в случайных направлениях, поэтому корка схватывается перьями.
  float a=floor(texture(tNoise,p*.05).r*9.)*.7,s=sin(a),k=cos(a);vec2 q=mat2(k,-s,s,k)*p;
  float n=texture(tNoise,q*vec2(.09,1.1)).r*.45+texture(tNoise,q.yx*vec2(.13,1.7)+.4).g*.33+texture(tNoise,p*.4).r*.22;
  float grow=young*3.1,cover=smoothstep(n-.05,n+.03,grow*.8),front=cover*(1.-smoothstep(n+.02,n+.20,grow*.8));
  Ice skin=iceSkin(p+vec2(31.7,12.3),shift*young,max(h*young,.012),px,1.,layers);
  // Чистый лёд без снега: сквозь него видна тёмная вода.
  vec3 clear=mix(vec3(.010,.040,.058),vec3(.045,.135,.18),young)*(.7+.6*texture(tNoise,p*.11).r);
  clear=mix(clear,vec3(.50,.70,.78),iceBubbles(p,shift*.6,px,1)*.55*young);
  float vein=smoothstep(.055,.0,abs(texture(tNoise,q*vec2(.21,2.3)).r-.5))*(1.-smoothstep(.01,.07,px));
  clear=mix(clear,vec3(.34,.50,.58),vein*.35*(1.-.6*young)+front*.55);
  float mature=smoothstep(.62,1.,young);
  skin.al=mix(clear,skin.al,mature);skin.snow*=mature;skin.slope=mix((texture(tWaves,p*.12).xy-.5)*.03+(n-.5)*.05*(1.-young),skin.slope,mature);
  return mix(c,iceLight(skin,V,li,mirror,.4),cover*mix(.72,1.,smoothstep(.1,.5,young)));
}
`;

// Карта трещин: сторона ближней карты в метрах, её точки, дальняя карта (сторона и точки), ширина полосы вокруг линии.
// Обе карты лежат в одной текстуре, дальняя над ближней: телефоны дают шейдеру только 16 текстур, а вода занимает их все.
export const CUTS={span:24,size:1024,far:120,farSize:512,reach:.15};
const TALL=CUTS.size+CUTS.farSize;
export const CUT_GLSL=`
uniform sampler2D tCuts;uniform vec3 uCuts;
struct Cut{ float d; vec2 n; float code; };
bool cutsNear(vec2 p){ vec2 q=abs(p-uCuts.xy); return max(q.x,q.y)<${(CUTS.span*.49).toFixed(2)}; }
// Точное расстояние до ближайшей трещины: точка карты знает направление линии и отступ до неё.
Cut cutAt(vec2 p){
  vec2 q=((p-uCuts.xy)/uCuts.z+.5)*${CUTS.size.toFixed(1)};ivec2 i=ivec2(floor(q));vec4 t=texelFetch(tCuts,i,0);
  if(t.b<.01)return Cut(9.,vec2(1.,0.),0.);
  float a=(t.r-.5)*6.2831853;vec2 n=vec2(cos(a),sin(a));
  return Cut((t.g-.5)*${(2*CUTS.reach).toFixed(3)}+dot(q-(vec2(i)+.5),n)*uCuts.z/${CUTS.size.toFixed(1)},n,t.b);
}
float hollow(vec2 p){
  vec2 q=p-uCuts.xy;
  if(cutsNear(p))return textureLod(tCuts,(q/uCuts.z+.5)*vec2(1.,${(CUTS.size/TALL).toFixed(6)}),0.).a;
  q=clamp(q/${CUTS.far.toFixed(1)}+.5,${(1/CUTS.farSize).toFixed(6)},${(1-1/CUTS.farSize).toFixed(6)})*${CUTS.farSize.toFixed(1)};
  return textureLod(tCuts,vec2(q.x/${CUTS.size.toFixed(1)},(q.y+${CUTS.size.toFixed(1)})/${TALL.toFixed(1)}),0.).a;
}
// x: сама линия, y: плоскость излома в толще, z: побелевший лёд вокруг.
vec3 iceCracks(vec2 p,vec2 shift,float px,int steps,bool rims){
  if(!cutsNear(p))return vec3(0.);
  Cut c=cutAt(p);vec3 r=vec3(0.);
  if(c.code>.6&&c.code<.8){ // царапина: белёсая полоса из штрихов вдоль пути камня
    float w=.035+.5*(c.code-.66),a=dot(p,vec2(-c.n.y,c.n.x)),b=c.d;
    float q=textureLod(tNoise,vec2(b*6.+c.n.x,a*.13),0.).r*.6+textureLod(tNoise,vec2(b*17.,a*.5+c.n.y),0.).g*.4;
    r.x=(1.-smoothstep(w*.5,w,abs(b)))*smoothstep(.36,.54,q)*.85;r.z=(1.-smoothstep(w*.4,w*1.5,abs(b)))*.6;return r;
  }
  if(c.code>.01&&(c.code<.6||rims)){
    float deep=clamp(c.code/.48,0.,1.),w=.0016+.0065*deep*(.5+textureLod(tNoise,p*.43,0.).r),e=max(px*.75,.0012);
    r.x=(1.-smoothstep(w*.6,w*.6+e*1.25,abs(c.d)))*min(1.,(w*2.+.002)/e)*(.45+.55*deep);
    r.z=(1.-smoothstep(0.,.06+.07*deep,abs(c.d)))*deep;
  }
  for(int k=0;k<steps;k++){
    Cut s=cutAt(p+shift*(.12+.36*float(k)));
    if(s.code<.01||s.code>.6)continue;
    // Та же линия, но расстояние до неё считаем от точки на поверхности и от точки под ней.
    float deep=clamp(s.code/.48,0.,1.),here=s.d-dot(shift,s.n)*(.12+.36*float(k)),lean=(textureLod(tNoise,p*.19+s.n*.1,0.).r-.5)*.05;
    float below=here+dot(shift,s.n)*deep+lean;
    if(here*below<0.){
      float t=clamp(here/(here-below),0.,1.),v=dot(p,vec2(-s.n.y,s.n.x));
      float grain=.35+1.1*textureLod(tNoise,vec2(v*1.3,t*.18+dot(s.n,vec2(3.1,1.7))),0.).r;
      r.y=max(r.y,(1.-t)*(1.-.4*t)*grain*(1.-smoothstep(.02,.07,px))*(1.-smoothstep(.55,.95,abs(s.d)/${CUTS.reach.toFixed(3)})));
    }
  }
  return r;
}
// Вид снизу: лёд светится, снег на нём темнее, прорубь горит белым окном. V смотрит от поверхности к глазу (вниз).
vec3 iceBelow(vec2 q,vec3 V,float h,float gap,float px,float li,float near){
  vec3 L=uAmbT*.95+uSunC*max(uSun.y,.04)*(.30+.55*li);
  // Солнце сквозь плиту: размытое пятно там, где луч преломился
  vec3 D=-V,sd=normalize(vec3(uSun.x*.75,sqrt(max(1.-.5625*(1.-uSun.y*uSun.y),.05)),uSun.z*.75));float glow=pow(max(dot(D,sd),0.),14.),wide=pow(max(dot(D,sd),0.),3.);
  float a=texture(tNoise,q*.061).r,b=texture(tNoise,q*.23+.31).g,m=texture(tNoise,q*.97+.13).r;
  float snow=smoothstep(.40,.66,a*.6+b*.4),thick=exp(-h*2.6);
  vec3 ice=mix(vec3(.045,.27,.38),vec3(.17,.55,.64),b)*(.50+.72*thick);ice=mix(ice,vec3(.035,.115,.19),snow*.70);
  // Нижняя сторона волнистая: ямки ловят свет, у бугров тень
  vec2 g=vec2(texture(tNoise,q*.41+vec2(.012,0.)).r-texture(tNoise,q*.41-vec2(.012,0.)).r,texture(tNoise,q*.41+vec2(0.,.012)).r-texture(tNoise,q*.41-vec2(0.,.012)).r);
  ice*=.80+.45*m+1.6*dot(g,vec2(.6,.8));
  vec3 k=near>0.?iceCracks(q,vec2(0.),px,2,false):vec3(0.);
  ice=mix(ice,vec3(.62,.92,1.),min(.85,k.x*.75+k.y*.28));
  float web=iceWeb(q,px)*near;ice=mix(ice,vec3(.50,.84,.94),web*.55);
  // Пойманные пузыри воздуха: белые монеты под плитой
  vec2 c=q*2.1,i=floor(c),f=fract(c)-.5;float r1=fract(sin(dot(i,vec2(12.98,78.23)))*43758.5),r2=fract(r1*57.3);float bub=step(.74,r1)*near*(1.-smoothstep(.75,1.,length(f-(vec2(r2,fract(r1*91.))-.5)*.5)/(.05+.16*r2)));
  ice=mix(ice,vec3(.70,.93,.98),bub*.65);
  vec3 col=ice*L*(.52+.55*wide*(1.-.6*snow))+uSunC*vec3(.45,.85,.95)*glow*(.34-.20*snow);
  if(gap>.001){
    // В проруби видно небо: вода собирает его в круглое окно
    vec2 w=(texture(tWaves,q*.31+uClock*.03).xy+texture(tWaves,q*.83-uClock*.05).xy-1.)*.5;vec3 R=refract(D,normalize(vec3(w.x*.35,-1.,w.y*.35)),1.33);
    // Под острым углом окна уже нет: прорубь просто светит рассеянным светом, рябь его ломает
    float rip=.5+.5*dot(w,vec2(1.7,1.3))+.35*(m-.5);vec3 up=mix(vec3(.20,.56,.66),vec3(.62,.95,1.),clamp(rip,0.,1.))*L*1.25;
    if(dot(R,R)>.1)up=mix(up,sky(normalize(vec3(R.x,max(-R.y,R.y),R.z)))*1.5+vec3(.10,.16,.18)*L*rip,.75);
    col=mix(col,up,smoothstep(.12,.88,gap));col+=vec3(.55,.90,1.)*L*.55*smoothstep(.0,.35,gap)*(1.-smoothstep(.45,.95,gap));
  }
  return col;
}
`;
