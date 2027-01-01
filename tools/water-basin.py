"""Проверка FLUX, WATER и FROST на Mesa EGL (Linux, Python 3, NumPy, Node).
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
vs = shader(35633,'out vec2 vUv; void main(){vUv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);gl_Position=vec4(vUv*2.-1.,0.,1.);}')
# Получаем собранный GLSL из настоящих материалов Sim без отрисовки сцены.
sources = json.loads(subprocess.check_output(['node','--input-type=module','-e', """
import {Sim} from './js/sim.js';
const renderer = {setRenderTarget(){}, setClearColor(){}, clear(){}, render(){}};
const data = new Float32Array(64*64*4);
const sim = new Sim(renderer,64,{data,veg:data,soil:new Uint8Array(4),
    shore:{n:1,data:new Uint16Array(4)},springs:[]});
console.log(JSON.stringify({FROST:sim.m.FROST.fragmentShader,FLUX:sim.m.FLUX.fragmentShader,WATER:sim.m.WATER.fragmentShader}));
"""],cwd=Path(__file__).resolve().parents[1]))
progs = {}
for name, src in sources.items():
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



def draw(name, outs, **inputs):
    p = progs[name]
    g.glUseProgram(p)
    loc = lambda s: g.glGetUniformLocation(p, s.encode())
    g.glUniform1i(loc('N'), N)
    g.glUniform1i(loc('uBarriers'), gate)
    for s, v in [('L', L), ('dt', 1 / 15), ('uOcean', 1), ('uDt', .5), ('uCold', 7)]:
        g.glUniform1f(loc(s), F(v))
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
for mode in ['pulse', 'outflow', 'gate']:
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
    initial = a[:,:,1].sum(dtype=float)*L**2
    aa, q, v = tex(a), tex(b), tex(zero)
    ab, vb, qb = [tex(zero) for _ in range(3)]
    steps = 1
    if mode == 'gate':
        steps = 27000 if '--long' in sys.argv else 1200
    for i in range(steps):
        gate = int(mode == 'gate' and i < 900)
        draw('FLUX', [qb], tA=aa, tQ=q, tV=v, tBarrier=wall)
        draw('WATER', [ab,vb], tA=aa, tQ=qb, tV=v)
        aa, ab, v, vb, q, qb = ab, aa, vb, v, qb, q
        if i in (0,899,900,steps-1) or (i+1)%900 == 0:
            depth = read(aa)[:,:,1]
            assert np.isfinite(depth).all() and depth.min() >= 0
            volume = depth.sum(dtype=float)*L**2
            assert abs(volume-initial) < initial*1e-5, (mode,i,initial,volume)
            if mode == 'gate':
                assert (depth[:,32:].max() > 0) == (not gate), i
    print(mode, steps, initial, volume)


# Одна и та же зрелая плита. Краткий приток, постоянный поток и удар волны.
gate = 0
for depth, speed, lower, upper in [(1.5, 0, .98, 1), (1, 3.5, .85, .99), (4, 8, 0, .01)]:
    water, flow, ice = zero.copy(), zero.copy(), zero.copy()
    water[:, :, :2] = [10, depth]
    flow[:, :, 0] = speed
    ice[:, :, :3] = [1, 0, 1]
    bed, vel, old, new = map(tex, [water, flow, ice, zero])
    for i in range(6):
        draw('FROST', [new], tLog=old, tA=bed, tV=vel)
        old, new = new, old
    age = read(old)[:, :, 0].mean()
    print('FROST 3s', depth, speed, float(age))
    assert lower <= age <= upper
    water[:, :, 1] = 0
    draw('FROST', [new], tLog=old, tA=tex(water), tV=empty)
    assert read(new)[:, :, 1].min() > .95, 'Снег вернулся сразу после ухода воды'
