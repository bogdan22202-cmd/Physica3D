"""Проверка FLUX, WATER, BRUSH, WETMAP, PROBE, EROSION и STIR на Mesa EGL (Linux, Python 3, NumPy, Node).
python3 tools/water-basin.py [--long] — без окна, без загрузки внешних файлов.
Участок 64×64 с шагом штатной сетки 1024. Дно на нулевой отметке,
без впитывания, обмена с океаном, дождя, эрозии и родников.
"""
import sys
if not __debug__:
    raise RuntimeError("Запустите без -O для проверки assert")
import ctypes as c, numpy as np, json, os, subprocess
from pathlib import Path
os.environ['EGL_PLATFORM'] = 'surfaceless'
e = c.CDLL('libEGL.so.1')
g = c.CDLL('libGLESv2.so.2')
P = c.c_void_p
I = c.c_int
F = c.c_float
e.eglGetDisplay.restype = e.eglCreateContext.restype = P
d = P(e.eglGetDisplay(0))
assert e.eglInitialize(d, None, None)
cfg = P()
n = I()
assert e.eglChooseConfig(d, (I * 5)(12339, 1, 12352, 64, 12344), c.byref(cfg), 1, c.byref(n)) and n.value
ctx = P(e.eglCreateContext(d, cfg, None, (I * 3)(12440, 3, 12344)))
assert e.eglMakeCurrent(d, None, None, ctx)
g.glGetString.restype = c.c_char_p
print(g.glGetString(7937))



def shader(typ, src):
    s = g.glCreateShader(typ)
    v = c.c_char_p(('#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;\n' + src).encode())
    g.glShaderSource(s, 1, c.byref(v), None)
    g.glCompileShader(s)
    k = I()
    g.glGetShaderiv(s, 35713, c.byref(k))
    if not k.value:
        buf = c.create_string_buffer(4096)
        g.glGetShaderInfoLog(s, 4096, None, buf)
        raise Exception(buf.value)
    return s
vs = shader(35633, 'out vec2 vUv; void main(){vUv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);gl_Position=vec4(vUv*2.-1.,0.,1.);}')
# Получаем собранный GLSL из настоящих материалов Sim без отрисовки сцены.
sources = json.loads(subprocess.check_output(['node','--input-type=module','-e', """
import {Sim} from './js/sim.js';
const renderer = {setRenderTarget(){}, setClearColor(){}, clear(){}, render(){}};
const data = new Float32Array(64*64*4);
const sim = new Sim(renderer,64,{data,veg:data,soil:new Uint8Array(4),
    shore:{n:1,data:new Uint16Array(4)},springs:[]});
console.log(JSON.stringify({FLOW_LOAD:sim.m.FLOW_LOAD.fragmentShader,FLOW_STATE:sim.m.FLOW_STATE.fragmentShader,WIND:sim.m.WIND.fragmentShader,FROST:sim.m.FROST.fragmentShader,LAUNCH:sim.m.LAUNCH.fragmentShader,LANDFILL:sim.m.LANDFILL.fragmentShader,LANDBED:sim.m.LANDBED.fragmentShader,CAST:sim.m.CAST.fragmentShader,ATLAS:sim.m.ATLAS.fragmentShader,PROBE:sim.m.PROBE.fragmentShader,EROSION:sim.m.EROSION.fragmentShader,STIR:sim.m.STIR.fragmentShader,WETMAP:sim.m.WETMAP.fragmentShader,BRUSH:sim.m.BRUSH.fragmentShader,FLUX:sim.m.FLUX.fragmentShader,WATER:sim.m.WATER.fragmentShader}));
"""],cwd=Path(__file__).resolve().parents[1]))
progs = {}
for name, src in sources.items():
    # Центр малого стенда совпадает с центром мира, далеко от океанской границы.
    src=src.replace(")*L - 2688.0;", ")*L - 168.0;")
    p = g.glCreateProgram()
    g.glAttachShader(p, vs)
    g.glAttachShader(p, shader(35632, src))
    g.glLinkProgram(p)
    k = I()
    g.glGetProgramiv(p, 35714, c.byref(k))
    assert k.value, name
    progs[name] = p
N = 64
L = 5.25
T = 3553
FB = 36160
A = 36064
g.glViewport(0, 0, N, N)
f = I()
g.glGenFramebuffers(1, c.byref(f))
g.glBindFramebuffer(FB, f)
zero = np.zeros((N, N, 4), np.float32)



def tex(a):
    t = I()
    g.glGenTextures(1, c.byref(t))
    g.glBindTexture(T, t)
    g.glTexParameteri(T, 10241, 9728)
    g.glTexParameteri(T, 10240, 9728)
    g.glTexImage2D(T, 0, 34836, N, N, 0, 6408, 5126, P(a.ctypes.data))
    return t.value



def draw(name, outs, blast=None, ocean=1., step=None, **inputs):
    p = progs[name]
    g.glUseProgram(p)
    loc = lambda s: g.glGetUniformLocation(p, s.encode())
    g.glUniform1i(loc('N'), N)
    g.glUniform1i(loc('uBarriers'), gate)
    for s, v in [('L', L), ('dt', 1 / 15), ('uOcean', ocean)]:
        g.glUniform1f(loc(s), F(v))
    if blast is None:
        g.glUniform4f(loc('uBlast'),F(0),F(0),F(0),F(0))
    if blast is not None:
        x,z,r,age=blast
        g.glUniform4f(loc('uBlast'),F(x),F(z),F(r),F(age))
        g.glUniform4f(loc('uImpact'),F(x),F(z),F(.6),F(.8))
        g.glUniform1i(loc('uTool'),9)
        for key,val in [('dt',.04*L),('uStone',1.18),('uR',r),('uAmt',26)]:
            g.glUniform1f(loc(key),F(val))
    if step is not None:
        g.glUniform1f(loc("dt"), F(step))
    for i, t in enumerate([empty, *inputs.values()]):
        g.glActiveTexture(33984 + i)
        g.glBindTexture(T, t)
        if i:
            g.glUniform1i(loc(list(inputs)[i - 1]), i)
    for j in range(2):
        g.glFramebufferTexture2D(FB, A + j, T, outs[j] if j < len(outs) else 0, 0)
    g.glDrawBuffers(len(outs), (I * len(outs))(*range(A, A + len(outs))))
    g.glDrawArrays(4, 0, 3)
    assert g.glGetError() == 0, name



def read(t):
    g.glFramebufferTexture2D(FB, A, T, t, 0)
    a = zero.copy()
    g.glReadPixels(0, 0, N, N, 6408, 5126, P(a.ctypes.data))
    assert g.glGetError() == 0
    return a
empty = tex(zero)

# Сплошная перегородка высотой 20 м вдоль грани x=31.
walls = zero.copy()
walls[:, 31, 0] = 512 + 20
walls[:, 31, 2] = 1
wall = tex(walls)
# Перелив через гребень 20 м. Пока нижний бьеф ниже гребня,
# глубина обрыва за ним не должна увеличивать напор на входе.
gate = 1
qb = tex(zero)
def spill(up, down, reverse=False, barrier=wall):
    a = zero.copy()
    left, right = (down, up) if reverse else (up, down)
    a[:, :32, 1], a[:, 32:, 1] = left, right
    draw('FLUX', [qb], tA=tex(a), tQ=empty, tV=empty, tBarrier=barrier)
    return float(read(qb)[32, 31, 0])

dry, shallow, drowned = spill(21, 0), spill(21, 19), spill(21, 20.5)
print('spill dry, shallow, drowned', dry, shallow, drowned)
assert spill(20, 0) == spill(21, 21) == 0
assert 0 < drowned < shallow and np.isclose(dry, shallow)
assert np.isclose(spill(21, 0, True), -dry)
assert spill(22, 0) > dry
partial = walls.copy()
partial[:, 31, 2] = .5
assert np.isclose(spill(21, 0, barrier=tex(partial)), (dry + spill(21, 0, barrier=empty)) / 2)

# Пролом шириной две ячейки в середине перегородки. До открытия
# резервуар переливается только верхним слоем воды над гребнем.
broken = walls.copy()
broken[31:33, 31] = 0
gap = tex(broken)
for mode in ['pulse', 'outflow', 'gate', 'breach']:
    a, b = zero.copy(), zero.copy()
    a[:3,:,0] = a[-3:,:,0] = a[:,:3,0] = a[:,-3:,0] = 50
    if mode == 'pulse':
        a[32,32,1] = 10
    if mode == 'outflow':
        # Предельный расход сразу через четыре грани одной клетки.
        a[3:-3,3:-3,1] = 10
        a[31:34,31:34,1] = 6
        b[32,32,:2] = 2000
        b[32,31,0] = b[31,32,1] = -2000
    if mode == 'gate':
        a[3:-3,3:32,1] = 8
    if mode == 'breach':
        a[3:-3,3:32,1] = 21
    initial = a[:,:,1].sum(dtype=float)*L**2
    aa, q, v = tex(a), tex(b), tex(zero)
    ab, vb, qb = [tex(zero) for _ in range(3)]
    steps = 1
    if mode == 'gate':
        steps = 27000 if '--long' in sys.argv else 1200
    if mode == 'breach':
        steps = 1200
    for i in range(steps):
        gate = int(mode == 'breach' or (mode == 'gate' and i < 900))
        barrier = gap if mode == 'breach' and i >= 900 else wall
        draw('FLUX', [qb], tA=aa, tQ=q, tV=v, tBarrier=barrier)
        draw('WATER', [ab,vb], tA=aa, tQ=qb, tV=v)
        aa, ab, v, vb, q, qb = ab, aa, vb, v, qb, q
        if i in (0,899,900,steps-1) or (i+1)%900 == 0:
            depth = read(aa)[:,:,1]
            assert np.isfinite(depth).all() and depth.min() >= 0
            volume = depth.sum(dtype=float)*L**2
            assert abs(volume-initial) < initial*1e-5, (mode,i,initial,volume)
            if mode == 'gate':
                assert (depth[:,32:].max() > 0) == (not gate), i
            if mode == 'breach':
                downstream = depth[:,32:].sum(dtype=float)*L**2
                if i == 899:
                    before = downstream
                    assert 0 < before <= initial / 21
                if i == 900:
                    flux = read(q)[:,31,0]
                    assert min(flux[31:33]) > max(abs(flux[:31]).max(), abs(flux[33:]).max())
                if i == steps-1:
                    print('downstream before/after gap', before, downstream)
                    assert downstream > initial / 21
    print(mode, steps, initial, volume)

# Удар в замкнутом бассейне. Считаем объём на основной сетке,
# до эрозии и без внешнего обмена. Отдельно проверяем угол карты.
gate = 0
for center in (32, 3):
    a = zero.copy()
    a[:,:,0], a[:,:,1], a[:,:,3] = -18, 18, 2
    origin = center*L - 168
    hit = (origin, origin, 60, 0)
    aa,ab,v,vb,q,qb,veg = [tex(zero) for _ in range(7)]
    draw('BRUSH',[aa,veg],hit,tA=tex(a))
    b = read(aa)
    change = b[:,:,0].astype(float)-a[:,:,0]
    removed = -np.minimum(change,0).sum()*L**2
    deposited = np.maximum(change,0).sum()*L**2
    water = a[:,:,1].sum(dtype=float)
    print('impact', center, 'cut/rim m3',removed,deposited,'water delta m3',(b[:,:,1].sum(dtype=float)-water)*L**2)
    assert removed>1000 and abs(removed-deposited)<removed*1e-5
    assert abs(b[:,:,1].sum(dtype=float)-water)<water*1e-6
    assert b[:,:,1].min()>=0 and b[:,:,1].max()>18
    if center!=32: continue
    y,x=np.indices((N,N))
    ring=(np.hypot(x+.5-center,y+.5-center)*L>100)
    crest=0
    for step in range(600):
        blast=(*hit[:3],(step+1)*.04*L) if (step+1)*.04*L<=72 else None
        draw('FLUX',[qb],blast,tA=aa,tQ=q,tV=v)
        draw('WATER',[ab,vb],blast,tA=aa,tQ=qb,tV=v)
        aa,ab,v,vb,q,qb=ab,aa,vb,v,qb,q
        if step<40 or step%30==0 or step==599:
            b=read(aa)
            depth=b[:,:,1]
            assert np.isfinite(b).all() and depth.min()>=0
            assert abs(depth.sum(dtype=float)-water)<water*1e-5
            if step<40: crest=max(crest,(b[:,:,0]+depth)[ring].max())
    print('impact crest beyond 100 m',crest,'final peak', (b[:,:,0]+depth).max())
    assert crest>5


# Ручей шириной в одну клетку между точками старой разреженной выборки.
channel=zero.copy()
channel[22,20:28,1]=.2
mask=tex(zero)
draw('WETMAP',[mask],tA=tex(channel))
assert read(mask)[1,1,0]==1
draw('WETMAP',[mask],tA=empty)
assert read(mask)[1,1,0]==0

# Сухой склон: никаких искусственных источников воды или породы.
dry=zero.copy()
dry[:,:,0]=20
dry[:,:,3]=2
draw('BRUSH',[aa,veg],(0,0,60,0),tA=tex(dry))
bed=read(aa)
assert bed[:,:,1].max()==0 and bed[:,:,3].min()>=0
assert bed[:,:,0].min()<0 and bed[:,:,0].max()>21
assert abs((bed[:,:,0].astype(float)-20).sum()*L**2)<.2

# Сухая и насыщенная водой насыпь. Измеряем грунт по обе стороны
# ступеньки. Отключены внешние источники и размыв течением.
def bank_loss(material, wet, thickness=2., steps=1, base=None):
    earth = zero.copy()
    earth[:,:32,0] = 4
    earth[:,:,3] = thickness
    motion = zero.copy()
    motion[:,:,3] = wet
    native = zero.copy()
    native[:,:,material if base is None else base] = 1
    cap = zero.copy()
    if base is not None:
        cap[:,:,material] = 1
        cap[:,:32,3] = thickness
    aa, ab, vel, soil, top, bottom, plants, next_plants = map(tex,
        [earth,zero,motion,native,cap,zero,zero,zero])
    original = tex(earth)
    for i in range(steps):
        args = dict(tA=aa,tV=vel,tG=plants,tSoil0=soil,tSoil=top,tNative=original)
        draw('STIR',[bottom],**args)
        draw('EROSION',[ab,next_plants],**args)
        aa, ab, plants, next_plants, top, bottom = ab, aa, next_plants, plants, bottom, top
    result = read(aa)
    assert np.isfinite(result).all() and result[:,:,3].min()>=0
    assert abs(result[:,:,0].sum(dtype=float)-earth[:,:,0].sum(dtype=float))<.01
    loss = 4-result[32,31,0]
    if steps==1:
        assert abs(loss-read(top)[32,32,3])<1e-5
    return loss

clay = bank_loss(0,1)
sand = bank_loss(1,0)
wet_sand = bank_loss(1,1)
print('bank clay, sand, wet sand',clay,sand,wet_sand)
assert wet_sand>sand>clay>=0
assert bank_loss(1,1,0)==0
assert abs(bank_loss(1,1,base=0)-wet_sand)<1e-5
assert bank_loss(0,1,base=1)==clay
assert 0<bank_loss(1,1,steps=300)<2

# Мелководная ступенька. Гладкая поверхность не должна давать
# расход при разной глубине. Волна на сухом дне останавливается у гребня.
def face_flow(bed, depth):
    a=zero.copy()
    a[:,:,0]=3
    a[:,:,1]=.24
    a[:,32:,0]=bed
    a[:,32:,1]=depth
    draw('FLUX',[qb],tA=tex(a),tQ=empty,tV=empty)
    return read(qb)[32,31,0]

assert abs(face_flow(3.14,.1))<1e-5
assert face_flow(3.25,0)==0
assert 0<face_flow(3.12,0)<face_flow(3,0)

# Канал 43 пробы игрока. При пересечении прямого берега покрытие
# меняется непрерывно и монотонно от сухой клетки до мокрой.
strip = zero.copy()
strip[:,32:,1] = .5
strip_tex = tex(strip)
samples = []
for x in np.linspace(-L/2,L/2,21):
    program = progs['PROBE']
    g.glUseProgram(program)
    g.glUniform4f(g.glGetUniformLocation(program,b'uPts'),F(x*5376/(N*L)),F(0),F(0),F(0))
    draw('PROBE',[mask],tA=strip_tex)
    samples.append(float(read(mask)[0,10,3]))
assert samples[0]==0 and samples[-1]==1 and abs(samples[10]-.5)<.05, samples
assert min(np.diff(samples))>=0 and max(np.diff(samples))<.12, samples

# Вдоль прямой кромки следим за сдвигом покрытия в середине ячейки.
# Допуск масштабируется так же, как амплитуда в shoreCoords.
edge = []
for z in np.linspace(-12*L, 12*L, 97):
    g.glUseProgram(program)
    g.glUniform4f(g.glGetUniformLocation(program,b'uPts'),F(0),F(z*5376/(N*L)),F(0),F(0))
    draw('PROBE',[mask],tA=strip_tex)
    edge.append(float(read(mask)[0,10,3]))
offset = max(abs(np.asarray(edge)-.5))
print('shore offset in coverage',offset)
assert offset < .04*min(1,N/480), offset

# У симметричного разлива не должно быть предпочтительной стороны.
# Проверяем обе оси, в том числе с торможением на фронте затопления.
gate = 0
for ocean in (1., 0.):
    a = zero.copy()
    a[:3,:,0] = a[-3:,:,0] = a[:,:3,0] = a[:,-3:,0] = 50
    a[3:-3,3:-3,1] = .25
    a[24:40,24:40,1] = 4
    aa, ab, q, qb, v, vb = [tex(x) for x in (a,zero,zero,zero,zero,zero)]
    initial = a[:,:,1].sum(dtype=float) * L**2
    for i in range(90):
        draw('FLUX', [qb], ocean=ocean, tA=aa, tQ=q, tV=v, tBarrier=empty)
        draw('WATER', [ab,vb], ocean=ocean, tA=aa, tQ=qb, tV=v)
        aa, ab, q, qb, v, vb = ab, aa, qb, q, vb, v
        if (i+1)%15 == 0:
            depth = read(aa)[:,:,1]
            error = max(abs(depth-depth[::-1]).max(), abs(depth-depth[:,::-1]).max())
            delta = depth.sum(dtype=float) * L**2 - initial
            print('mirror ocean', ocean, 'step', i+1, 'error m', error, 'delta m3', delta)
            assert np.isfinite(depth).all() and depth.min() >= 0
            assert abs(delta) < initial * 1e-5
            assert error < .001
    assert depth[20,32] > .3  # фронт покинул исходный квадрат

# Поток вдоль прямого берега без лобового удара (tDrift = 0).
# Учитываем и взвесь, и отложившийся за тот же шаг материал.
def bank_shear(speed, material=1, thickness=2., axis=0, rate=1.):
    a, velocity, soil = zero.copy(), zero.copy(), zero.copy()
    a[:,:,0] = 3
    a[:,:,3] = thickness
    a[:,:32,0] += 1.25
    a[:,32:,1] = 1
    velocity[:,32:,1] = speed
    if axis:
        a = a.transpose(1,0,2).copy()
        velocity = velocity.transpose(1,0,2)[:,:,[1,0,2,3]].copy()
    soil[:,:,material] = 1
    source = tex(a)
    p = progs['EROSION']
    g.glUseProgram(p)
    g.glUniform1f(g.glGetUniformLocation(p,b'uEro'),F(rate))
    draw('EROSION',[ab,vb],tA=source,tNative=source,tV=tex(velocity),
         tSoil0=tex(soil),tG=empty,tSoil=empty,tDrift=empty,tSediment=empty,tWash=empty)
    result = read(ab)
    assert np.isfinite(result).all() and result[:,:,3].min() >= 0
    delta = (result[:,:,0].astype(float)-a[:,:,0]+result[:,:,2]).sum()
    assert abs(delta)<.01, delta
    return 4.25-result[31,31,0]

scour = bank_shear(7)
print('bank shear',scour)
assert scour > bank_shear(7,0) > 0
assert abs(scour-bank_shear(-7,axis=1))<1e-5
assert bank_shear(1)==bank_shear(7,rate=0)==bank_shear(7,thickness=0)==0

# Узкий поток между песчаными склонами. Проверяем запуск обвала и
# последующий перенос грунта, когда струя уже остановлена.
def slide(height, speed, thickness=5., material=1, direction=0):
    a, v, soil = zero.copy(), zero.copy(), zero.copy()
    a[:,:,0] = 3 + np.minimum(abs(np.arange(N)-32),3)*height
    a[:,:,3] = thickness
    a[:,32,1] = 1
    v[:,32,1] = speed
    soil[:,:,material] = 1
    if direction:
        a = a.transpose(1,0,2).copy()
        v = v.transpose(1,0,2)[:,:,[1,0,2,3]].copy()
    initial = a[:,:,0].sum(dtype=float)
    src, native, field, soil0 = map(tex,[a,a,v,soil])
    plants, out, growth = map(tex,[zero,zero,zero])
    p = progs['EROSION']
    g.glUseProgram(p)
    g.glUniform1f(g.glGetUniformLocation(p,b'uEro'),F(1))
    for step in range(12):
        draw('EROSION',[out,growth],tA=src,tNative=native,tV=field if step==0 else empty,
             tSoil0=soil0,tG=plants,tSoil=empty,tDrift=empty,tSediment=empty,tWash=empty)
        r = read(out)
        assert np.isfinite(r).all() and r[:,:,3].min() >= 0
        assert abs(r[:,:,0].sum(dtype=float)+r[:,:,2].sum(dtype=float)-initial)<.02
        if step==0:
            trigger = read(growth)[31,31,3]
            first = r[32,32,0]
        src,out,plants,growth = out,src,growth,plants
    return trigger, r[32,32,0]-first

active = slide(3,7)
print('slide trigger, bed rise after current stops',active)
assert active[0]>.5 and active[1]>.2
assert np.allclose(active, slide(3,-7,direction=1),atol=1e-5)
for quiet in [slide(3,0), slide(1.25,7), slide(3,7,.1), slide(3,7,material=0)]:
    assert quiet[0]<.5, quiet

# На 28-й секунде глубокое открытое море не должно сбрасывать гребень.
sea = zero.copy()
sea[:,:,0], sea[:,:,1] = -40, 40
base = tex(sea)
sea[:,:,1] += 1
raised = tex(sea)
def residual(age):
    draw('WATER',[ab,vb],(0,0,60,age),tA=raised,tNative=base,tQ=empty,tV=empty,tShore=empty)
    return read(ab)[32,32,1]-40
assert residual(27.9)==residual(28.1)==1
assert 0 < residual(66) < residual(55) < 1
assert .97 < residual(72) < residual(66)
assert residual(165)==0

# Проверка, что экран карты читает настоящий вектор скорости и ветер.
velocity, wind = zero.copy(), zero.copy()
velocity[:,:,:2] = [3,-2]
velocity[:,:,3] = .75
wind[:,:,:2] = [-.5,.25]
p = progs['ATLAS']
g.glUseProgram(p)
g.glUniform4f(g.glGetUniformLocation(p,b'uWind'),F(0),F(0),F(2),F(0))
draw('ATLAS',[ab],tA=base,tV=tex(velocity),tWind=tex(wind),tSoil=empty,tSoil0=empty,tG=empty)
data = read(ab)
assert np.allclose(data[32,10],[-40,40,3,-2])
assert np.allclose(data[32,50],[.75,3,-1,.5])

# Выделенный камням объём вычитается из вала. На нём остаётся смесь
# песка и раздробленной породы. Вне зоны удара слой не меняется.
earth, soil = zero.copy(), zero.copy()
earth[:,:,0],earth[:,:,3],soil[:,:,1] = 25,4,1
source = tex(earth)
for name,outs in [('BRUSH',[ab,vb]),('CAST',[aa])]:
    p = progs[name]
    g.glUseProgram(p)
    g.glUniform3f(g.glGetUniformLocation(p,b'uChips'),F(32),F(32),F(.6))
    draw(name,outs,(0,0,60,0),tA=source,tSoil0=tex(soil),tSoil=empty,tG=empty)
rim = read(aa)
delta = (read(ab)[:,:,0].astype(float)-25).sum()
assert abs(delta+.6)<.002, delta
assert ((rim[:,:,1]>.05)&(rim[:,:,2]>.05)&(rim[:,:,3]>.1)).any()
assert rim[0,0,3]==0
print('OK: ocean recovery, atlas vectors, crater + stone volume')

# Отложенный выброс: баланс кратера, мгновенного вала, отдельных
# камней и порций до/после посадки. Смещения проверяет ejecta-unit.
for name,outs in [('LAUNCH',[aa]),('BRUSH',[ab,vb])]:
    p=progs[name]
    g.glUseProgram(p)
    g.glUniform3f(g.glGetUniformLocation(p,b'uChips'),F(32),F(32),F(.6))
    g.glUniform3f(g.glGetUniformLocation(p,b'uFlight'),F(0),F(0),F(64))
    draw(name,outs,(0,0,60,0),tA=source,tSoil0=tex(soil),tSoil=empty,tG=empty)
airborne=read(aa)
cut=read(ab)
mass=airborne[:,:,3].sum(dtype=float)
assert mass>0 and abs((cut[:,:,0].astype(float)-25).sum()+.6+mass)<.002
airborne[:,:,:3]*=airborne[:,:,3:]
deposits=tex(np.roll(airborne,10,axis=1))
for name,outs in [('LANDFILL',[aa,veg]),('LANDBED',[qb])]:
    p=progs[name]
    g.glUseProgram(p)
    g.glUniform3f(g.glGetUniformLocation(p,b'uFlight'),F(0),F(0),F(64))
    draw(name,outs,tA=ab,tG=vb,tFall=deposits,tSoil=empty)
assert abs((read(aa)[:,:,0].astype(float)-25).sum()+.6)<.002
assert abs(read(qb)[:,:,3].sum(dtype=float)-mass)<.002
print('OK: airborne and landed volume', mass*L**2)

# Локальное испарение над горячей породой, без обмена с океаном.
def steam(depth, age):
    water = zero.copy()
    water[:,:,1] = depth
    source = tex(water)
    p = progs['WATER']
    g.glUseProgram(p)
    g.glUniform4f(g.glGetUniformLocation(p,b'uHeat'),F(0),F(0),F(60),F(age))
    draw('WATER',[ab,vb],ocean=0,tA=source,tNative=source,tQ=empty,tV=empty,tShore=empty)
    return read(ab)[:,:,1]
heated = steam(1,1)
assert .999 < heated[32,32] < steam(1,10)[32,32] < 1
assert heated[0,0] == 1 and steam(1,30)[32,32] == 1
assert steam(.00001,1)[32,32] == 0 and steam(0,1).max() == 0
print('OK: local evaporation, cooling, thin film and dry bed')
# Второй очаг не обрывает испарение над первым.
p = progs['WATER']
g.glUseProgram(p)
g.glUniform4f(g.glGetUniformLocation(p,b'uEarlier[0]'),F(0),F(0),F(60),F(4))
assert steam(1,1)[32,32] < heated[32,32]
# На склоне с влажным песком проверяем индекс грунта и превышение порога.
hill, sand = zero.copy(), zero.copy()
hill[32,:,0],hill[32,:,3] = 8,3
sand[:,:,1] = 1
draw('ATLAS',[ab],tA=tex(hill),tV=tex(velocity),tWind=empty,tSoil=empty,tSoil0=tex(sand),tG=empty)
assert 1.5 <= read(ab)[32,50,1] < 2
print('OK: overlapping heat, unstable sand')
# Шаг таяния в тёплом кольце за пределами механического пролома.
ice=zero.copy()
ice[:,:,0],ice[:,:,2]=1,1
pool=zero.copy()
pool[:,:,1]=1
p=progs['FROST']
g.glUseProgram(p)
g.glUniform1f(g.glGetUniformLocation(p,b'uDt'),F(.2))
g.glUniform4f(g.glGetUniformLocation(p,b'uHeat'),F(0),F(0),F(60),F(2))
draw('FROST',[ab],tA=tex(pool),tLog=tex(ice),tV=empty)
frost=read(ab)
assert 0 < frost[32,32,0] < frost[32,42,0] < frost[0,0,0]
print('OK: ice responds to distance from heat')
# Два встречных импульса должны дать один и тот же результат
# при перестановке источников. Никакой приток извне не разрешён.
def pair(x):
    p=progs['FLUX']
    g.glUseProgram(p)
    g.glUniform4f(g.glGetUniformLocation(p,b'uOlder[0]'),F(x),F(0),F(60),F(.5))
    draw('FLUX',[qb],(-x,0,60,.5),ocean=0,tA=base,tV=empty,tQ=empty,tNative=base,tWind=empty,tShore=empty)
    return read(qb)[:,:,:2].copy()
left=pair(40)
right=pair(-40)
assert np.max(abs(left))>1
assert np.allclose(left,right,atol=.001)
assert np.max(abs(left))<=.25*L*L*40/(.04*L)+.01
p=progs['WATER']
g.glUseProgram(p)
for key in [b'uHeat',b'uEarlier[0]']:
    g.glUniform4f(g.glGetUniformLocation(p,key),F(0),F(0),F(0),F(0))
draw('WATER',[ab,vb],(40,0,60,.5),ocean=0,tA=base,tNative=base,tV=empty,tQ=qb,tShore=empty)
depth=read(ab)[:,:,1]
assert depth.min()>=0 and abs(depth.sum(dtype=float)-40*N*N)<.02
print('OK: two simultaneous sources, order, depth, volume')

# Сдвиг над мокрым песком. Меняем только насыщение, материал или
# ориентацию. Проверяем две стороны граней и баланс в замкнутой области.
def loose_bank(wet,material=1,active=True,turn=False):
    bed,soil,flow,cover=[zero.copy() for _ in range(4)]
    bed[:,:,0]=10+np.minimum(np.abs(np.arange(N)-32),5)*1.6
    bed[:,:,3]=5
    if turn:
        bed=bed.transpose(1,0,2).copy()
    soil[:,:,material]=1
    flow[:,:,3]=wet
    cover[:,:,3]=float(active)
    src=tex(bed)
    draw('EROSION',[ab,vb],tA=src,tNative=src,tV=tex(flow),tG=tex(cover),
         tSoil0=tex(soil),tSoil=empty,tDrift=empty,tSediment=empty,tWash=empty)
    land=read(ab)
    assert np.isfinite(land).all() and land[:,:,3].min()>=0
    assert abs((land[:,:,0].astype(float)-bed[:,:,0]).sum())<.005
    return land[32,32,0]-10
wet_slide=loose_bank(1)
assert wet_slide>loose_bank(0)>0
assert loose_bank(1,0)==loose_bank(1,active=False)==0
assert abs(wet_slide-loose_bank(1,turn=True))<1e-5
print('OK: wet/dry sand, clay, no shock, rotated bank',wet_slide,loose_bank(0))
q,v,slip=[zero.copy() for _ in range(3)]
q[:,:,:2]=[12,-7]
v[:,:,3]=.75
slip[:,:,3]=.375
draw('FLOW_STATE',[ab],tQ=tex(q),tV=tex(v),tG=tex(slip))
assert np.allclose(read(ab),[12,-7,.75,.375])
print('OK: checkpoint flow, moisture and slip')
draw('FLOW_LOAD',[aa,vb],tA=base,tLog=ab)
assert np.allclose(read(vb),[0,0,0,.75])

# При возрасте ровно dt эпицентр учитывается только в первом интервале.
gate=0
ridge=zero.copy()
ridge[:,:,0]=18
ridge[32,32,0]=24
ridge[:,:,3]=4
summit=tex(ridge)
for age,trigger in ((1/15,True),(2/15,False)):
    draw('EROSION',[ab,vb],(.5*L,.5*L,55,age),ocean=0,step=1/15,
         tA=summit,tNative=summit,tV=empty,tG=empty,tSoil0=empty,
         tSoil=empty,tDrift=empty,tSediment=empty,tWash=empty)
    assert (read(vb)[32,32,3]>.9)==trigger

# Один и тот же бассейн. Начало импульса задаётся целым номером
# тика 1/30 с, чтобы не накапливать ошибку времени в разных прогонах.
def bank_run(water_ticks, soil_ticks, width):
    z,x=np.indices((N,N))-32
    bank=np.maximum(0,abs(x)-width-np.clip((abs(z)-4)*.36,0,3))
    bed=zero.copy()
    bed[:,:,0]=18-.015*z+np.minimum(bank,6)*1.59
    bed[:,:,1]=np.maximum(0,1.2-1.59*bank)
    bed[:,:,3]=4
    soil=zero.copy()
    soil[:,:,1]=1
    wet=zero.copy()
    wet[:,:,3]=(abs(z)<=4)&(bank<7)
    native,material=tex(bed),tex(soil)
    a,b,q,qb,v,vb,cover,cb,top,tb=[tex(t) for t in (bed,zero,zero,zero,wet,zero,zero,zero,zero,zero)]
    def apply(name, out, ticks, **inputs):
        p=progs[name]
        g.glUseProgram(p)
        g.glUniform1f(g.glGetUniformLocation(p,b'uEro'),F(0))
        waves=[(dx,0,27.5,(t-start)/30) for start,dx in ((72,12.5),(24,-7.5)) if t>start]
        g.glUniform4f(g.glGetUniformLocation(p,b'uOlder[0]'),*map(F,waves[1] if len(waves)>1 else (0,0,0,0)))
        draw(name,out,waves[0] if waves else None,ocean=0,step=ticks/30,tA=a,tV=v,tNative=native,**inputs)
    for t in range(water_ticks,361,water_ticks):
        apply('FLUX',[qb],water_ticks,tQ=q,tWind=empty,tShore=empty)
        apply('WATER',[b,vb],water_ticks,tQ=qb,tShore=empty,tSrc=empty,tSoil0=empty,tSoil=empty)
        a,b,v,vb,q,qb=b,a,vb,v,qb,q
        if t%soil_ticks==0:
            args=dict(tG=cover,tSoil0=material,tSoil=top)
            apply('STIR',[tb],soil_ticks,**args)
            apply('EROSION',[b,cb],soil_ticks,tDrift=empty,tSediment=empty,tWash=empty,**args)
            a,b,cover,cb,top,tb=b,a,cb,cover,tb,top
    final=read(a)
    change=final.astype(float)-bed
    assert np.isfinite(final).all() and final[:,:,1].min()>=0
    assert final[:,:,3].min()>=0 and abs(change[:,:,0].sum())<.05
    rise=change[28:37,32,0].sum()*L**2
    print('bank',width,water_ticks,soil_ticks,'rise m3',round(rise,3),'center',round(change[32,32,0],3),'water delta',round(change[:,:,1].sum()*L**2,3))
    if (width,water_ticks,soil_ticks)==(2,2,4):
        # Изолируем перелив через уже сложившийся неподвижный завал.
        inflow=zero.copy()
        inflow[21:24,30:35,0]=.5
        source=tex(inflow)
        for t in range(362,961,2):
            draw('FLUX',[qb],ocean=0,tA=a,tNative=native,tV=v,tQ=q,tWind=empty,tShore=empty)
            draw('WATER',[b,vb],ocean=0,tA=a,tNative=native,tV=v,tQ=qb,tShore=empty,
                 tSrc=source,tSoil0=empty,tSoil=empty)
            a,b,v,vb,q,qb=b,a,vb,v,qb,q
            if t in (660,960):
                depth=read(a)[32,32,1]
                discharge=read(q)[32,30:35,1].sum()
                print('overflow',t/30,depth,discharge)
                if t==660:
                    assert depth<.01 and abs(discharge)<.1
                else:
                    assert depth>.5 and discharge>10
    return rise


for width in (0,2):
    base,coarse,medium,fine=[bank_run(w,s,width) for w,s in ((2,4),(1,4),(1,2),(1,1))]
    deposits=[coarse,medium,fine]
    assert min(base,*deposits)>0
    assert max(deposits)-min(deposits)<.025*max(deposits)
    assert abs(base-coarse)<.08*base
