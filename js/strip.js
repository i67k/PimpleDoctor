// The pore strip: moulds itself to the nose, dries, and is peeled off slowly.
// The plugs it catches stay on its underside, for everyone to admire.
import * as T from '../vendor/three.min.js';
import { clamp, lerp, smooth } from './util.js';

const NX = 56, NY = 18, BEND = 2.55, RHO = 0.06, V = () => new T.Vector3(), A = V(), N = V(), P = V(), UP = new T.Vector3(0, 1, 0), M = new T.Matrix4(), Q = new T.Quaternion(), S = V(), C = new T.Color();
export const DRY = 2.4; // seconds
export const AREA = { x: 0.3, y0: -0.2, y1: 0.12 };
const inside = (x, y) => Math.abs(x) < AREA.x * 0.94 && y > AREA.y0 && y < AREA.y1;

export class Strip {
  constructor(parent) {
    const g = this.g = new T.BufferGeometry(), I = [], uv = [], n = (NX + 1) * (NY + 1); for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) uv.push(i / NX, j / NY); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(I);
    this.u = { value: 0 }; const m = this.mat = new T.MeshStandardMaterial({ color: '#f4f5f1', roughness: 0.75, side: T.DoubleSide, transparent: true });
    m.onBeforeCompile = (s) => { s.uniforms.uDry = this.u; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS=uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vS; uniform float uDry; float sh(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); } float sn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(sh(i),sh(i+vec2(1,0)),f.x),mix(sh(i+vec2(0,1)),sh(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <color_fragment>', `vec2 q=abs(vS-.5)*2.0; float ed=max(q.x+.32*pow(q.y,3.0),q.y*(1.0-.22*exp(-pow((vS.x-.5)*7.0,2.0))*step(vS.y,.5))+.06*q.x*q.x); if(ed>1.0) discard; float fib=sn(vS*vec2(160.0,34.0))*.5+sn(vS*vec2(60.0,150.0))*.5; float dry=smoothstep(0.0,1.0,uDry*1.35-.35*sn(vS*5.0)); diffuseColor.rgb*=mix(vec3(.70,.78,.80),vec3(1.0),dry)*(.90+.14*fib); diffuseColor.a=mix(.62,1.0,dry); if(!gl_FrontFacing) diffuseColor.rgb*=vec3(.95,.92,.84)*(.92+.12*sn(vS*vec2(40.0,22.0)));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.22,.85,dry);'); };
    this.mesh = new T.Mesh(g, m); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 4; parent.add(this.mesh);
    const pg = new T.LatheGeometry([[0.0058, 0], [0.0066, 0.004], [0.0052, 0.02], [0.0036, 0.036], [0.0017, 0.044], [0.0001, 0.046]].map(([a, b]) => new T.Vector2(a, b)), 9); this.plugs = new T.InstancedMesh(pg, new T.MeshStandardMaterial({ roughness: 0.4 }), 90); this.plugs.frustumCulled = false; this.plugs.count = 0; this.plugs.castShadow = true; this.plugs.renderOrder = 5; parent.add(this.plugs);
    this.state = 'off'; this.f = 0; this.t = 0; this.dir = 1; this.caught = [];
  }
  get ready() { return this.state === 'on' && this.t >= DRY; }
  covers(x, y) { return this.state === 'on' && inside(x, y); }
  static fits(p) { return Math.abs(p.x) < 0.3 && p.y > -0.3 && p.y < 0.24; }
  place(face) { // rests on the highest points, like damp paper
    this.state = 'on'; this.t = 0; this.f = 0; this.caught = []; this.base = new Float32Array((NX + 1) * (NY + 1) * 3); const z = []; for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) z.push(Math.max(face.height(lerp(-AREA.x, AREA.x, i / NX), lerp(AREA.y0, AREA.y1, j / NY)), 0.4));
    const at = (i, j) => z[clamp(j, 0, NY) * (NX + 1) + clamp(i, 0, NX)]; for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { let s = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) s += at(i + a, j + b); this.base.set([lerp(-AREA.x, AREA.x, i / NX), lerp(AREA.y0, AREA.y1, j / NY), Math.max(at(i, j), s / 9) + 0.014], (j * (NX + 1) + i) * 3); }
    this.rest = this.base.slice(); this.vi = Array.from({ length: this.base.length / 3 }, (_, k) => face.vertex(this.base[k * 3], this.base[k * 3 + 1])); this.mesh.visible = true; this.mat.opacity = 1; this.shape();
  }
  /** Passes over blemish b? Then it hangs on the strip from now on. */
  passed(b) { const u = (b.pos.x / AREA.x) * this.dir * -0.5 + 0.5; return u < this.f; }
  hold(b, seed) { if (this.caught.length < 90) this.caught.push({ x: b.pos.x, y: b.pos.y, k: 0.75 + ((seed % 17) / 17) * 0.8, c: seed }); }
  peel(dir, f) { if (!this.f) this.dir = dir; this.f = f; this.shape(); }
  sample(x, y, out) { const i = clamp(((x / AREA.x) * 0.5 + 0.5) * NX, 0, NX), j = clamp(((y - AREA.y0) / (AREA.y1 - AREA.y0)) * NY, 0, NY), a = Math.min(NX - 1, i | 0), b = Math.min(NY - 1, j | 0), u = i - a, v = j - b, z = (p, q) => this.base[(q * (NX + 1) + p) * 3 + 2]; return out.set(x, y, (z(a, b) * (1 - u) + z(a + 1, b) * u) * (1 - v) + (z(a, b + 1) * (1 - u) + z(a + 1, b + 1) * u) * v); }
  /** Point of the strip with its outward normal, curled if already peeled. */
  point(x, y, out, nor) {
    const W = AREA.x * 2, d = this.dir, u = (x / AREA.x) * d * -0.5 + 0.5, s = (this.f - u) * W; if (s <= 0 || this.f <= 0) { this.sample(x, y, out); this.sample(clamp(x + 0.02, -AREA.x, AREA.x), y, A); this.sample(clamp(x - 0.02, -AREA.x, AREA.x), y, N); nor.set(N.z - A.z, 0, Math.max(0.01, A.x - N.x)).normalize(); }
    else { // peels from the side the hand pulls away from, folding back over itself
      const xf = AREA.x * d * (1 - 2 * Math.min(1, this.f)), th = Math.min(BEND, s / RHO), st = Math.max(0, s - RHO * BEND), tx = -d; this.sample(xf, y, out); const ox = -tx * RHO * Math.sin(th) + st * -tx * Math.cos(th), oz = RHO * (1 - Math.cos(th)) + st * Math.sin(th); out.x += ox; out.z += oz; nor.set(tx * Math.sin(th), 0, Math.cos(th)); }
    if (this.show > 0) { const k = smooth(0, 1, this.show); A.set(-x * 1.35, (y + 0.04) * 1.35 - 0.06, 1.62 + Math.sin(x * 5) * 0.03); out.lerp(A, k); nor.lerp(N.set(0.42, -0.5, -0.76), k).normalize(); }
    return out;
  }
  shape() {
    const p = this.g.attributes.position; if (!this.base) return; for (let k = 0; k < p.count; k++) { this.point(this.base[k * 3], this.base[k * 3 + 1], P, S); p.setXYZ(k, P.x, P.y - (this.fall || 0), P.z); } p.needsUpdate = true; this.g.computeVertexNormals();
    let i = 0; for (const c of this.caught) { this.point(c.x, c.y, P, S); P.y -= this.fall || 0; S.negate(); Q.setFromUnitVectors(UP, S); const z = 1 + (this.show || 0) * 1.3; M.compose(P, Q, A.set(c.k * z, c.k * z, c.k * z)); this.plugs.setMatrixAt(i, M); this.plugs.setColorAt(i++, C.set(['#ecd7a4', '#e2c88e', '#f1e2b8', '#cfae72'][c.c % 4])); }
    this.plugs.count = i; this.plugs.instanceMatrix.needsUpdate = true; if (this.plugs.instanceColor) this.plugs.instanceColor.needsUpdate = true;
  }
  finish() { this.state = 'show'; this.t = 0; }
  reset() { this.state = 'off'; this.mesh.visible = false; this.plugs.count = 0; this.f = 0; this.show = 0; this.fall = 0; this.caught = []; }
  update(dt, char) {
    if (this.state === 'off') return; this.t += dt; this.u.value = this.state === 'on' ? clamp(this.t / DRY) : 1;
    if (this.state === 'on' && char) { for (let k = 0; k < this.vi.length; k++) { char.disp(this.vi[k], P); this.base[k * 3 + 2] = this.rest[k * 3 + 2] + P.z + Math.abs(P.y) * 0.6 + Math.abs(P.x) * 0.4; } this.shape(); } // follows a wrinkling nose
    if (this.state === 'show') { this.show = clamp(this.t / 0.35); this.fall = this.t > 1.5 ? (this.t - 1.5) ** 2 * 9 : 0; if (this.t > 2.3) return this.reset(); this.shape(); }
  }
}
