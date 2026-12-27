// Полноэкранные проходы: один треугольник и шейдер
import * as T from '../lib/three.min.js';
const V = 'in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
export const PREC = 'precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp sampler2DArray; precision highp sampler2DShadow;\n';
export class Passes {
  constructor(renderer) {
    this.r = renderer; this.scene = new T.Scene(); this.cam = new T.Camera(); const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.quad = new T.Mesh(g); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  mat(frag, uniforms, o = {}) { return new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: V, fragmentShader: PREC + 'in vec2 vUv;\n' + frag, uniforms, depthTest: false, depthWrite: false, blending: T.NoBlending, ...o }); }
  compile(list) { const s = new T.Scene(), g = this.quad.geometry; for (const m of list) s.add(new T.Mesh(g, m)); this.r.compile(s, this.cam); }
  run(m, target, layer) { this.quad.material = m; this.r.setRenderTarget(target, layer); this.r.render(this.scene, this.cam); }
}
