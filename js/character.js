// Puts a patient together: scanned skin, eyes, lashes, brows, mouth, hair, clothes.
import * as T from '../vendor/three.min.js';
import { MORPHS } from './model.js';
import { buildHair, hairMaterial, ribbons } from './hair.js';
import { clamp, damp, lerp, makeRng, smooth } from './util.js';

const M = Object.fromEntries(MORPHS.map((k, i) => [k, i]));
// headwear rim: height at the ears and slope towards the forehead
const RIM = { band: 0.9, turban: 0.84, cap: 0.88 }, TILT = 0.3;
const V = (x, y, z) => new T.Vector3(x, y, z);
const attr = (a, n) => new T.BufferAttribute(a, n);

function canvasTex(w, h, draw, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), makeRng(12)); const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; }
const memo = {}; const once = (k, f) => (memo[k] ||= f());
const terry = () => once('terry', () => { const t = canvasTex(256, 256, (g, r) => { g.fillStyle = '#666'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 9000; i++) { const x = r() * 256, y = r() * 256, v = 40 + r() * 210 | 0; g.strokeStyle = `rgba(${v},${v},${v},.7)`; g.lineWidth = 1.3; g.beginPath(); g.arc(x, y, 1.2 + r() * 1.6, r() * 6, r() * 6 + 3.6); g.stroke(); } }, false); t.wrapS = t.wrapT = T.RepeatWrapping; return t; });
const jersey = () => once('jersey', () => { const t = canvasTex(128, 128, (g) => { g.fillStyle = '#777'; g.fillRect(0, 0, 128, 128); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) for (const s of [-1, 1]) { g.strokeStyle = '#ddd'; g.lineWidth = 2.1; g.beginPath(); g.moveTo(x * 8 + 4, y * 8 + 7); g.lineTo(x * 8 + 4 + s * 3, y * 8); g.stroke(); } }, false); t.wrapS = t.wrapT = T.RepeatWrapping; return t; });
function fabric(color, tex, ru, rv, bump) { const b = tex.clone(); b.repeat.set(ru, rv); b.needsUpdate = true; const m = new T.MeshStandardMaterial({ color, roughness: 0.93, bumpMap: b, bumpScale: bump }); m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', '{ float fz=pow(1.0-saturate(dot(normal,normalize(vViewPosition))),2.6); totalEmissiveRadiance+=diffuseColor.rgb*fz*.16; }'); }; return m; }

function eyeTexture(color) { // left half: iris disc, right half: sclera with veins
  return canvasTex(1024, 512, (g, r) => {
    const base = new T.Color(color), mix = (c, k) => '#' + base.clone().lerp(new T.Color(c), k).getHexString(); g.fillStyle = '#ddd3ca'; g.fillRect(0, 0, 1024, 512);
    const C = 256, R = 246; let q = g.createRadialGradient(C, C, 70, C, C, R); q.addColorStop(0, mix('#a87b3c', 0.45)); q.addColorStop(0.3, mix('#c9ab74', 0.22)); q.addColorStop(0.68, mix('#000', 0.12)); q.addColorStop(0.88, mix('#05070a', 0.55)); q.addColorStop(1, mix('#05070a', 0.82)); g.fillStyle = q; g.beginPath(); g.arc(C, C, R + 10, 0, 7); g.fill();
    for (let i = 0; i < 1500; i++) { let a = r() * 6.283, d = 78 + r() * 26; const e = 120 + r() * 118, k = r(); g.strokeStyle = k < 0.42 ? mix('#fff3d6', 0.3 + r() * 0.45) : k < 0.55 ? mix('#c98d3c', 0.5) : mix('#000', 0.35 + r() * 0.4); g.globalAlpha = 0.1 + r() * 0.3; g.lineWidth = 0.7 + r() * 1.8; g.beginPath(); g.moveTo(C + Math.cos(a) * d, C + Math.sin(a) * d); while (d < e) { d += 13; a += (r() - 0.5) * 0.045; g.lineTo(C + Math.cos(a) * d, C + Math.sin(a) * d); } g.stroke(); }
    for (let i = 0; i < 26; i++) { const a = r() * 6.283, d = 105 + r() * 75; g.globalAlpha = 0.35; g.fillStyle = mix('#0a0705', 0.7); g.beginPath(); g.ellipse(C + Math.cos(a) * d, C + Math.sin(a) * d, 4 + r() * 11, 2 + r() * 3.5, a, 0, 7); g.fill(); }
    g.globalAlpha = 1; q = g.createRadialGradient(C, C, 46, C, C, 76); q.addColorStop(0, '#050303'); q.addColorStop(0.62, '#070404'); q.addColorStop(1, 'rgba(10,6,4,0)'); g.fillStyle = q; g.beginPath(); g.arc(C, C, 90, 0, 7); g.fill();
    g.save(); g.beginPath(); g.rect(520, 0, 504, 512); g.clip(); for (let i = 0; i < 70; i++) { let x = 520 + r() * 504, y = r() * 512, a = r() * 6.283; g.strokeStyle = `rgba(${165 + r() * 40 | 0},45,38,${0.08 + r() * 0.28})`; g.lineWidth = 0.6 + r() * 1.5; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 14; k++) { a += (r() - 0.5) * 0.9; x += Math.cos(a) * 11; y += Math.sin(a) * 11; g.lineTo(x, y); } g.stroke(); } g.restore();
  });
}
function eyeMaterial(color, lid) {
  const m = new T.MeshPhysicalMaterial({ map: eyeTexture(color), roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.02 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uLid = lid; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; varying vec3 vE;').replace('#include <project_vertex>', '#include <project_vertex>\nvO=normalize(position); vE=(inverse(modelViewMatrix)*vec4(0.0,0.0,0.0,1.0)).xyz-position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; varying vec3 vE; uniform vec4 uLid;').replace('#include <map_fragment>', `
      vec3 o=normalize(vO), e=normalize(vE); const float IR=.415; float rr=length(o.xy)/IR; vec3 iris,scl; float k=smoothstep(1.06,.93,rr)*step(0.0,o.z);
      { vec2 off=-e.xy/max(e.z,.35)*.085*(1.0-.5*rr*rr); vec2 q=(o.xy+off*k)/IR; vec2 uv=vec2(.25+q.x*.24,.5+q.y*.48); iris=textureGrad(map,uv,dFdx(o.xy/IR)*vec2(.24,.48),dFdy(o.xy/IR)*vec2(.24,.48)).rgb; float ca=.6*max(0.0,dot(normalize(q+1e-4),-vec2(-.45,.6)))*smoothstep(.25,.9,length(q)); iris*=1.0+ca*1.15; }
      scl=textureGrad(map,vec2(.76+o.x*.23,.5+o.y*.45),dFdx(o.xy)*vec2(.23,.45),dFdy(o.xy)*vec2(.23,.45)).rgb; scl=mix(scl,vec3(.78,.42,.36),smoothstep(.55,1.0,abs(o.x))*.55); scl*=vec3(.80,.77,.75); iris*=.62; { float g=dot(iris,vec3(.3,.6,.1)); iris=mix(vec3(g),iris,.72); }
      diffuseColor.rgb=mix(scl,iris,k);`)
      .replace('#include <aomap_fragment>', `{ vec3 w=vViewPosition; float y=uLid.w>.5?0.0:0.0; vec3 oo=normalize(vO); float ly=oo.y*uLid.z+oo.z*uLid.w; float ao=smoothstep(uLid.x+.02,uLid.x-.34,ly)*smoothstep(uLid.y-.05,uLid.y+.2,ly); ao=mix(.10,1.0,ao)*mix(1.0,.42,smoothstep(.5,.95,abs(oo.x))); reflectedLight.directDiffuse*=ao; reflectedLight.indirectDiffuse*=ao; reflectedLight.indirectSpecular*=ao*ao; clearcoatSpecularIndirect*=ao*ao*.75; clearcoatSpecularDirect*=mix(.4,1.0,ao); }`);
  }; return m;
}

/** Shrinks every tooth towards its gum: small teeth with little gaps. */
function smallTeeth(pos, idx, k) {
  const n = pos.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (let i = 0; i < idx.length; i += 3) { const a = root(idx[i]); up[root(idx[i + 1])] = a; up[root(idx[i + 2])] = a; }
  const box = new Map(); let mid = 0; for (let i = 0; i < n; i++) { const r = root(i), b = box.get(r) || [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; for (let c = 0; c < 3; c++) { b[c * 2] = Math.min(b[c * 2], pos[i * 3 + c]); b[c * 2 + 1] = Math.max(b[c * 2 + 1], pos[i * 3 + c]); } box.set(r, b); mid += pos[i * 3 + 1] / n; }
  const o = new Float32Array(pos.length); for (let i = 0; i < n; i++) { const b = box.get(root(i)), whole = b[1] - b[0] > 0.3, cy = (b[2] + b[3]) / 2 > mid ? b[3] : b[2]; o[i * 3] = whole ? pos[i * 3] : lerp((b[0] + b[1]) / 2, pos[i * 3], 0.95); o[i * 3 + 1] = lerp(cy, pos[i * 3 + 1], k); o[i * 3 + 2] = pos[i * 3 + 2]; } return o;
}

export class Character {
  constructor(p, face, d, base, skin) {
    this.p = p; this.face = face; this.skin = skin; this.base = base; const g = this.group = new T.Group(), inf = this.inf = new Array(MORPHS.length).fill(0); this.own = [];
    const mk = (pos, nor, idx, mp, mn, mat, extra = {}) => { const q = new T.BufferGeometry(); q.setAttribute('position', attr(pos, 3)); if (nor) q.setAttribute('normal', attr(nor, 3)); q.setIndex(attr(idx, 1)); for (const [k, [a, n]] of Object.entries(extra)) q.setAttribute(k, attr(a, n)); if (!nor) q.computeVertexNormals(); q.morphAttributes.position = mp.map((a) => new T.Float32BufferAttribute(a, 3)); if (mn) q.morphAttributes.normal = mn.map((a) => new T.Float32BufferAttribute(a, 3)); q.morphTargetsRelative = true; const m = new T.Mesh(q, mat); m.frustumCulled = false; m.morphTargetInfluences = inf; g.add(m); return m; };
    this.mk = mk; const info4 = (base.info4 ||= (() => { const n = base.info.length / 3, o = new Float32Array(n * 4); for (let i = 0; i < n; i++) o.set([base.info[i * 3], base.info[i * 3 + 1], base.info[i * 3 + 2], 0], i * 4); return o; })());
    const head = this.head = mk(d.pos, d.nor, base.tri, base.mp, base.mn, skin.mat, { uv: [base.uv, 2], aInfo: [info4, 4], aRest: [base.rest, 3] }); head.castShadow = head.receiveShadow = true;
    const std = (o) => new T.MeshStandardMaterial(o), part = (k, mat) => mk(d.parts[k], null, base.parts[k].idx, base.parts[k].morphs, null, mat, { uv: [base.parts[k].uv, 2] });
    const milk = p.milk ? smallTeeth(d.parts.teeth, base.parts.teeth.idx, p.milk) : null;
    part('mouth', std({ color: '#5a1d1d', roughness: 0.3, side: T.DoubleSide })).receiveShadow = true; { const m = part('teeth', std({ color: milk ? '#ded4c0' : '#cdbfa6', roughness: 0.3 })); m.receiveShadow = true; if (milk) { m.geometry.setAttribute('position', attr(milk, 3)); m.geometry.computeVertexNormals(); } }
    part('lac', new T.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.05, transparent: true, opacity: 0.12, clearcoat: 1, depthWrite: false }));
    this.lashes(d, base); this.eyes(p, base.eyes[p.id]); this.brow(d, base); this.dress(d);
    if (p.hair !== 'none') g.add(buildHair(p.hair, p.hairC, d, base.rest, base.tri, p.hat && { band: p.hat === 'band', y: RIM[p.hat], tilt: TILT }));
    if (p.earring) { // gold hoop through one lobe
      let b = 0; for (let i = 0; i < d.pos.length; i += 3) { const y = base.rest[i + 1], z = base.rest[i + 2]; if (y > -0.42 && y < -0.35 && z > -1.1 && z < 0 && d.pos[i] > d.pos[b]) b = i; }
      const m = new T.Mesh(new T.TorusGeometry(0.075, 0.0115, 20, 64), new T.MeshStandardMaterial({ color: '#f3c04a', metalness: 1, roughness: 0.16, envMapIntensity: 3 })); m.position.set(d.pos[b] - 0.012, d.pos[b + 1] - 0.05, d.pos[b + 2] + 0.01); m.rotation.y = 0.35; m.castShadow = true; g.add(m); this.ring = m;
    }
    this.studs = []; if (p.glasses) this.glasses(p.glasses, base.eyes[p.id]); if (p.pierced) this.pierce(d, base);
    this.x = { blink: 0, squint: 0, up: 0, down: 0, smile: 0, frown: 0, open: 0, sneer: 0, stretch: 0, upper: 0, lx: 0, ly: 0 }; this.look = [0, 0]; this.blinkIn = 2; this.moodT = 0; this.mood('calm', 1e9); this.pose();
  }
  /** Round frames that rest on the nose. */
  glasses(color, e) {
    const mat = new T.MeshPhysicalMaterial({ color, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05 }), glass = new T.MeshPhysicalMaterial({ color: '#dfeaf0', roughness: 0.02, transparent: true, opacity: 0.07, clearcoat: 1, clearcoatRoughness: 0.01, envMapIntensity: 1.6, depthWrite: false }), R = 0.232, G = new T.Group(), f = this.face, add = (g, m, s = true) => { const q = new T.Mesh(g, m); q.castShadow = s; q.frustumCulled = false; G.add(q); return q; };
    const cx = (e[0] - e[4]) / 2, y = (e[1] + e[5]) / 2 - 0.012; let z = 0; for (const s of [1, -1]) for (let i = 0; i < 32; i++) { const a = (i / 32) * 6.283; z = Math.max(z, f.height(s * cx + Math.cos(a) * R, y + Math.sin(a) * R)); } z -= 0.02;
    const at = (s, a, r = R) => V(s * (cx + Math.cos(a) * r), y + Math.sin(a) * r, z - 0.07 * Math.max(0, Math.cos(a)) ** 2 + 0.012);
    for (const s of [1, -1]) {
      add(new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => at(s, (i / 40) * 6.2832)), true), 120, 0.0165, 14, true), mat); const l = add(new T.SphereGeometry(1, 40, 24), glass, false); l.scale.set(R * 0.97, R * 0.97, 0.018); l.position.set(s * cx, y, z - 0.01); l.rotation.y = s * 0.14; l.renderOrder = 7;
      const o = at(s, 0.25, R + 0.012), ear = V(s * 1.0, y - 0.06, -0.8); add(new T.TubeGeometry(new T.CatmullRomCurve3([o, V(s * (cx + R + 0.09), o.y + 0.01, z - 0.13), V(s * 0.95, y + 0.03, z - 0.62), V(s * 1.01, y + 0.01, -0.4), ear]), 50, 0.0145, 10), mat); const h = add(new T.SphereGeometry(0.024, 16, 12), mat); h.position.copy(o);
    }
    const b = at(1, 2.75), c = at(-1, 2.75), m = V(0, y + 0.125, Math.max(z, f.height(0, y + 0.11)) + 0.035); add(new T.TubeGeometry(new T.CatmullRomCurve3([b, m, c]), 40, 0.0155, 12), mat); this.group.add(G);
  }
  /** Rings and studs; those in the face move with the skin. */
  pierce(d, base) {
    const steel = new T.MeshStandardMaterial({ color: '#d5d9dd', metalness: 1, roughness: 0.14, envMapIntensity: 3 }), f = this.face, put = (g, x, y, z, rx = 0, ry = 0, rz = 0, v = -1) => { const m = new T.Mesh(g, steel); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; m.frustumCulled = false; this.group.add(m); if (v >= 0) this.studs.push({ m, v, p: m.position.clone() }); return m; }, ball = (r) => new T.SphereGeometry(r, 20, 14);
    let ny = -0.2; while (ny > -0.45 && f.height(0, ny) - f.height(0, ny - 0.02) < 0.05) ny -= 0.01; const nz = f.height(0, ny + 0.02), nv = f.vertex(0, ny + 0.03); // septum ring: finds the tip of the nose, then the step to the lip
    put(new T.TorusGeometry(0.052, 0.0085, 14, 40, 4.9), 0, ny - 0.035, nz - 0.055, 0.25, 0, 4.0 - 0.02, nv); for (const s of [1, -1]) put(ball(0.0135), s * 0.034, ny - 0.077, nz - 0.055, 0, 0, 0, nv);
    let ly = -0.5, lo = 9; for (let y = -0.62; y > -0.8; y -= 0.01) { const z = f.height(0, y); if (z < lo) { lo = z; ly = y; } } for (const s of [1, -1]) { const x = s * 0.17, y = ly + 0.055; put(new T.TorusGeometry(0.038, 0.0075, 12, 32), x, y, f.height(x, y) - 0.002, 0, 1.45, 0, f.vertex(x, y)); } // two rings below the lip
    { const i = 5, x = 0.56, y = 0.5; void i; for (const [dx, dy] of [[0, 0.055], [0.02, -0.05]]) put(ball(0.0165), x + dx, y + dy, f.height(x + dx, y + dy) + 0.008, 0, 0, 0, f.vertex(x + dx, y + dy)); } // brow barbell
    for (const s of [1, -1]) for (const [y0, r, k] of [[-0.39, 0.06, 1], [-0.27, 0.042, 1], [-0.14, 0.036, 1], [0.12, 0.034, 0.9], [0.22, 0.034, 0.9]]) { let b = -1; for (let i = 0; i < d.pos.length; i += 3) { const y = base.rest[i + 1], z = base.rest[i + 2]; if (Math.abs(y - y0) < 0.03 && z > -1.1 && z < 0 && s * d.pos[i] > 0.5 && (b < 0 || s * d.pos[i] > s * d.pos[b])) b = i; } if (b >= 0) put(new T.TorusGeometry(r, 0.0085, 12, 36), d.pos[b] - s * 0.008, d.pos[b + 1] - r * 0.6 * k, d.pos[b + 2], 0, 0.35 * s); }
  }
  lashes(d, base) {
    // the model brings lash cards; paint fine tapered hairs on them
    const L = base.parts.lash, uv = L.uv, t = once('lash', () => canvasTex(2048, 128, (g, r) => { g.clearRect(0, 0, 2048, 128); g.strokeStyle = '#fff'; g.fillStyle = '#fff'; for (let i = 0; i < 150; i++) { const x = (i + r() * 0.8) * 13.6, h = 74 + r() * 50, b = (r() - 0.5) * 40, w = 0.9 + r() * 0.7; g.beginPath(); g.moveTo(x - w, 128); g.quadraticCurveTo(x + b * 0.15 - w * 0.5, 128 - h * 0.55, x + b, 128 - h); g.quadraticCurveTo(x + b * 0.15 + w * 0.7, 128 - h * 0.55, x + w, 128); g.fill(); } }, false));
    // every card row occupies one sixth of the tile: v runs from root to tip
    const u2 = new Float32Array(uv.length); for (let i = 0; i < uv.length; i += 2) { const row = uv[i + 1] * 6, f = row - Math.floor(row); u2[i] = uv[i] + Math.floor(row) * 0.137; u2[i + 1] = clamp((0.93 - f) / 0.84); }
    const m = new T.MeshStandardMaterial({ color: new T.Color(this.p.brow).multiplyScalar(0.35), roughness: 0.6, alphaMap: t, transparent: true, side: T.DoubleSide, depthWrite: false }); this.lash = this.mk(d.parts.lash, null, L.idx, L.morphs, null, m, { uv: [u2, 2] }); this.lash.renderOrder = 3;
  }
  eyes(p, e) {
    this.lid = { value: new T.Vector4(0.3, -0.3, 1, 0) }; const mat = eyeMaterial(p.eye, this.lid); this.eye = [0, 4].map((o) => { const r = e[o + 3], g = new T.SphereGeometry(r * 0.992, 64, 48), q = g.attributes.position; g.rotateX(Math.PI / 2); for (let i = 0; i < q.count; i++) { const x = q.getX(i) / r, y = q.getY(i) / r, z = q.getZ(i); if (z > 0) q.setZ(i, z + r * 0.075 * smooth(0.47, 0.12, Math.hypot(x, y))); } g.computeVertexNormals(); const m = new T.Mesh(g, mat); m.position.set(e[o], e[o + 1], e[o + 2]); m.receiveShadow = true; this.group.add(m); return m; });
  }
  brow(d, base) {
    const B = base.brow, rng = makeRng(5), p = this.p, keep = clamp(p.browK * 0.8, 0.3, 1), st = [], own = []; for (let i = 0; i < B.n; i++) { const r = rng(); if (r > keep) continue; const c = [d.brow[i * 3], d.brow[i * 3 + 1], d.brow[i * 3 + 2]], q = [c]; for (let k = 0; k < 3; k++) q.push([0, 1, 2].map((a) => c[a] + B.off[i * 9 + k * 3 + a] * (0.75 + 0.25 * p.browK))); const n = this.face.normal(c[0], c[1]); st.push({ p: q, n, w: 0.00125 * (0.7 + p.browK * 0.35), r: rng() }); own.push(i); }
    const g = ribbons(st, 3), mats = hairMaterial(new T.Color(p.brow).lerp(new T.Color('#8a7566'), 0.16), 0.6), vn = 8; g.morphAttributes.position = B.morphs.map((m) => { const o = new Float32Array(own.length * vn * 3); own.forEach((s, j) => { for (let k = 0; k < vn; k++) for (let c = 0; c < 3; c++) o[(j * vn + k) * 3 + c] = m[s * 3 + c]; }); return new T.Float32BufferAttribute(o, 3); }); g.morphTargetsRelative = true; const mesh = new T.Mesh(g, mats); mesh.frustumCulled = false; mesh.morphTargetInfluences = this.inf; this.group.add(mesh);
  }
  /** Outline of the head in a slightly tilted plane, as radius per angle. */
  ringAt(d, y0, tilt, n = 72, band = 0.05) { const R = new Float32Array(n), P = d.pos; for (let i = 0; i < P.length; i += 3) { const x = P[i], z = P[i + 2] + 0.28; if (Math.abs(P[i + 1] - y0 - tilt * P[i + 2]) > band) continue; const k = ((Math.atan2(x, z) / 6.2832 + 1) * n | 0) % n; R[k] = Math.max(R[k], Math.hypot(x, z)); } for (let it = 0; it < 3; it++) for (let k = 0; k < n; k++) if (!R[k]) R[k] = Math.max(R[(k + 1) % n], R[(k + n - 1) % n]); const o = R.slice(); for (let k = 0; k < n; k++) o[k] = (R[(k + n - 1) % n] + R[k] * 2 + R[(k + 1) % n]) / 4; return o; }
  dress(d) {
    const p = this.p, g = this.group, add = (m) => { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); return m; };
    const loft = (rows, cols, f, mat) => { const P = [], U = [], I = []; for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { P.push(...f(i / cols, j / rows)); U.push(i / cols, j / rows); } for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + cols + 1; I.push(a, a + 1, b, a + 1, b + 1, b); } const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(P, 3)); q.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); q.setIndex(I); q.computeVertexNormals(); const n = q.attributes.normal, v = V(0, 0, 0); for (let j = 0; j <= rows; j++) { const a = j * (cols + 1), b = a + cols; v.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); } mat.side = T.DoubleSide; return add(new T.Mesh(q, mat)); };
    const samp = (R, u) => { const k = ((u % 1) + 1) % 1 * R.length, i = k | 0, f = k - i; return lerp(R[i % R.length], R[(i + 1) % R.length], f); };
    const y0 = RIM[p.hat] || 0, tilt = TILT; // front high, back low
    if (p.hat) {
      const R0 = this.ringAt(d, y0 - 0.12, tilt), R1 = this.ringAt(d, y0 + 0.02, tilt), at = (u, r, dy) => { const a = u * 6.2832, x = Math.sin(a) * r, z = Math.cos(a) * r - 0.28; return [x, y0 + dy + tilt * z, z]; };
      if (p.hat === 'band' || p.hat === 'turban') { // soft rolled terry band, slightly uneven
        const w = p.hat === 'band' ? 0.125 : 0.1, col = p.hat === 'band' ? p.cloth : p.cloth2 === '#d9574a' ? '#f6f1e6' : p.cloth2; loft(18, 150, (u, v) => { const a = v * 6.2832, un = 1 + 0.07 * Math.sin(u * 40) + 0.05 * Math.sin(u * 97 + 1); const r = samp(R1, u) + (0.034 + 0.045 * Math.cos(a)) * un * (p.hat === 'band' ? 1 : 1.2); return at(u, r, Math.sin(a) * w * un - 0.03); }, fabric(p.hat === 'band' ? col : p.cloth, terry(), 34, 4, 3.2)); }
      if (p.hat === 'turban') loft(56, 160, (u, v) => { const t = v, th = t * 1.5708, k = Math.pow(Math.max(0, Math.cos(th)), 0.62), fold = Math.sin((u * 5 + t * 2.3) * 6.2832) * 0.5 + 0.5, f2 = Math.sin((u * 11 + t * 3.1) * 6.2832); const r = (samp(R1, u) + 0.1 * Math.sin(Math.min(1, t * 2.4) * 1.57)) * k * (1 + 0.075 * Math.pow(fold, 0.6) * Math.min(1, t * 4) + 0.014 * f2), h = Math.sin(th) * (0.86 + 0.06 * fold) + 0.01; const q = at(u, r, h * 0.98); q[1] -= tilt * q[2] * t * 0.7; q[0] += 0.12 * t * t; return q; }, fabric(p.cloth, terry(), 30, 14, 3.2));
      if (p.hat === 'cap') { loft(54, 180, (u, v) => { const t = v, th = t * 1.5708, k = Math.pow(Math.max(0, Math.cos(th)), 0.5), gather = Math.sin(u * 6.2832 * 46 + Math.sin(u * 60) * 2) * 0.011 * Math.sin(Math.min(1, t * 9) * 1.57) * Math.exp(-t * 7), wr = 0.03 * Math.sin(u * 23 + t * 9 + Math.sin(u * 41) * 1.4) * Math.sin(Math.min(1, t * 2.5) * 1.57); const r = (lerp(samp(R0, u) + 0.03, samp(R1, u) + 0.05 + 0.1 * Math.sin(Math.min(1, t * 1.8) * 1.57), Math.min(1, t * 6))) * k * (1 + wr) + gather, q = at(u, r, -0.1 + Math.sin(th) * 0.92); q[1] -= tilt * q[2] * t * 0.75; return q; }, fabric(p.cloth, jersey(), 60, 26, 0.5)); }
    }
    // T-shirt: neck hole, shoulders, chest
    const print = p.print === 'clock' ? clockShirt(p.shirt) : null, sm = fabric(print ? '#ffffff' : p.shirt, jersey(), 95, 70, 0.7);
    const torso = (u, v) => { const a = u * 6.2832, c = Math.cos(a), s = Math.sin(a), t = v, sh = smooth(0, 0.42, t), dn = Math.max(0, t - 0.34) / 0.66; const nx = 0.9, nz = c > 0 ? 0.6 : 0.96, X = lerp(nx, 2.12, Math.pow(sh, 0.8)), Z = lerp(nz, c > 0 ? 0.98 : 1.15, sh), e = lerp(1, 0.78, sh); const x = Math.sign(s) * Math.pow(Math.abs(s), e) * X, z = Math.sign(c) * Math.pow(Math.abs(c), e) * Z - 0.42 + 0.12 * c; let y = -1.4 - 0.58 * Math.pow(sh, 1.6) - dn * 2.7 - 0.27 * Math.max(0, c) * (1 - sh) - 0.05 * sh * Math.max(0, c); const w = sh * (0.035 * Math.sin(x * 5.5 + y * 3.3 + Math.sin(y * 4) * 1.5) + 0.02 * Math.sin(x * 11 - y * 7)); return [x, y + w * 0.2, z + w * Math.sign(c || 1)]; };
    const shirt = loft(70, 140, torso, sm); if (print) { const q = shirt.geometry.attributes, uv2 = new Float32Array(q.position.count * 2); for (let i = 0; i < q.position.count; i++) { uv2[i * 2] = 0.5 + q.position.getX(i) / 1.9; uv2[i * 2 + 1] = 1 - (-1.66 - q.position.getY(i)) / 1.9; } shirt.geometry.setAttribute('uv1', attr(uv2, 2)); print.channel = 1; sm.map = print; }
    if (p.jacket) this.jacket(loft, torso, add);
    loft(10, 120, (u, v) => { const q = torso(u, 0.004), a = v * 6.2832, s = Math.sin(u * 6.2832), c = Math.cos(u * 6.2832); return [q[0] + s * 0.028 * Math.cos(a), q[1] + 0.012 + 0.052 * Math.sin(a), q[2] + c * 0.028 * Math.cos(a)]; }, fabric(print ? '#a9782f' : new T.Color(p.shirt).multiplyScalar(0.82), jersey(), 120, 2, 0.8));
  }
  /** Black leather jacket, worn open, with collar, lapels and zips. */
  jacket(loft, torso, add) {
    const grain = once('leather', () => { const t = canvasTex(512, 512, (g, r) => { g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 5200; i++) { const x = r() * 512, y = r() * 512, k = 90 + r() * 90 | 0; g.strokeStyle = `rgb(${k},${k},${k})`; g.lineWidth = 0.8 + r(); g.beginPath(); g.ellipse(x, y, 3 + r() * 5, 2 + r() * 4, r() * 3, 0, 7); g.stroke(); } }, false); t.wrapS = t.wrapT = T.RepeatWrapping; return t; }), leather = () => { const b = grain.clone(); b.repeat.set(16, 12); b.needsUpdate = true; return new T.MeshPhysicalMaterial({ color: '#17161a', roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35, bumpMap: b, bumpScale: 1.1, envMapIntensity: 1.3 }); };
    const steel = new T.MeshStandardMaterial({ color: '#c9ced2', metalness: 1, roughness: 0.25, envMapIntensity: 2.2 }), open = (v) => 0.075 + 0.05 * v, out = (u, v, k) => { const q = torso(u, v), a = u * 6.2832; return [q[0] + Math.sin(a) * k, q[1] + k * 0.75 * smooth(0, 0.3, v), q[2] + Math.cos(a) * k]; };
    loft(60, 130, (u, v) => { const o = open(v), w = 0.055 + 0.016 * Math.sin(u * 70 + v * 9) * smooth(0.1, 0.6, v); return out(o + u * (1 - 2 * o), 0.05 + v * 0.95, w); }, leather());
    loft(16, 110, (u, v) => { const o = 0.085, a = o + u * (1 - 2 * o), q = out(a, 0.06, 0.07), t = v * 2, side = Math.min(1, Math.min(u, 1 - u) * 9), h = 0.24 * side + 0.05; const r = t < 1 ? [0.015 * t, h * t] : [0.03 + 0.11 * (t - 1), h - (t - 1) * h * 0.85]; const s = Math.sin(a * 6.2832), c = Math.cos(a * 6.2832); return [q[0] + s * r[0], q[1] + r[1], q[2] + c * r[0]]; }, leather()); // collar, folded over
    for (const s of [1, -1]) { // lapel and zip along the open front
      const edge = (v, k = 0.06) => out(s > 0 ? open(v) : 1 - open(v), 0.05 + v * 0.95, k); loft(24, 14, (u, v) => { const t = v * 0.62, q = edge(t, 0.075), w = 0.4 * Math.sin(Math.min(1, v * 1.25) * 2.6) * (1 - v * 0.55) * u; return [q[0] + s * w, q[1] + 0.09 * u * (1 - v), q[2] + 0.035 * Math.sin(u * 3.14) - w * 0.2]; }, leather());
      add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(Array.from({ length: 16 }, (_, i) => V(...edge(i / 15, 0.066)))), 90, 0.012, 8), steel)); for (let i = 0; i < 3; i++) { const q = out(s > 0 ? 0.2 : 0.8, 0.34 + i * 0.05, 0.075), m = add(new T.Mesh(new T.SphereGeometry(0.026, 18, 12), steel)); m.position.set(...q); }
    }
  }
  /** Displacement of a skin vertex by the current expression. */
  disp(v, out) { out.set(0, 0, 0); if (v < 0) return out; for (let i = 0; i < this.inf.length; i++) { const w = this.inf[i]; if (Math.abs(w) < 0.002) continue; const m = this.base.mp[i]; out.x += m[v * 3] * w; out.y += m[v * 3 + 1] * w; out.z += m[v * 3 + 2] * w; } return out; }
  mood(name, t = 0.6) { // squint, browUp, browDown, smile, frown, open, sneer, stretch, upper
    const rest = this.p.rest, K = name === 'calm' && rest ? rest : { calm: [0, 0, 0, 0.06, 0, 0, 0, 0, 0], wince: [0.75, 0, 0.7, 0, 0.35, 0.02, 0.45, 0.25, 0.1], ouch: [1, 0.1, 1, 0, 0.35, 0.42, 0.95, 0.75, 0.55], happy: [0.35, 0.3, 0, 0.95, 0, 0.12, 0, 0, 0.25], bliss: [1.4, 0.35, 0, 0.6, 0, 0, 0, 0, 0], wow: [-0.8, 1, 0, 0.1, 0, 0.3, 0, 0, 0], cry: [1, 1, 0.45, 0, 1, 0.6, 0.55, 0.8, 0.65] }[name]; this.moodT = t; this.crying = name === 'cry'; this.goal = Object.fromEntries(['squint', 'up', 'down', 'smile', 'frown', 'open', 'sneer', 'stretch', 'upper'].map((k, i) => [k, K[i]])); this.shut = name === 'cry' ? 1 : name === 'bliss' ? 1 : name === 'ouch' ? 0.8 : name === 'wince' ? 0.25 : 0;
  }
  update(dt, time, look) {
    this.moodT -= dt; if (this.moodT <= 0) this.mood('calm', 1e9); const X = this.x; for (const k in this.goal) X[k] = damp(X[k], this.goal[k], k === 'open' ? 13 : 10, dt); X.shut = damp(X.shut || 0, this.shut, 13, dt); X.sob = damp(X.sob || 0, this.crying ? 1 : 0, 6, dt); X.wob = Math.sin(time * 7.5) * 0.5 + Math.sin(time * 23) * 0.16; if (this.p.rest?.[3] > 0.5 && !this.crying) X.smile = Math.max(X.smile, 0.4 - 0.4 * (this.anger || 0)); const an = (this.anger || 0) * (1 - X.sob); X.an = damp(X.an || 0, an, 5, dt);
    this.blinkIn -= dt; if (this.blinkIn < -0.18) this.blinkIn = 1.8 + Math.random() * 3.6; const b = this.blinkIn < 0 ? Math.sin((-this.blinkIn / 0.18) * Math.PI) : 0; X.blink = Math.max(b, X.shut);
    // eyes jump, they do not glide
    this.sac = (this.sac || 0) - dt; const L = look ? [clamp(look[0] * 0.55, -0.55, 0.55), clamp((look[1] - 0.25) * 0.42, -0.4, 0.28)] : [Math.sin(time * 0.37) * 0.16, Math.sin(time * 0.29) * 0.06]; if (this.sac <= 0 || Math.hypot(L[0] - this.look[0], L[1] - this.look[1]) > 0.16) { this.look = [L[0] + (Math.random() - 0.5) * 0.02, L[1] + (Math.random() - 0.5) * 0.02]; this.sac = 0.25 + Math.random() * 0.6; } X.lx = damp(X.lx, this.look[0], 26, dt); X.ly = damp(X.ly, this.look[1], 26, dt); X.breath = Math.sin(time * 1.3);
    for (const s of this.studs) s.m.position.copy(this.disp(s.v, s.o ||= V(0, 0, 0))).add(s.p);
    if (this.ring) this.ring.rotation.z = Math.sin(time * 2.1) * 0.05; this.pose();
  }
  pose() {
    const X = this.x, I = this.inf, sq = Math.max(0, X.squint), bl = clamp(X.blink || 0); I[M.blink] = bl; I[M.squint] = Math.min(1, sq) * (1 - bl * 0.5); I[M.wide] = Math.max(0, -X.squint) * (1 - bl); I[M.browDown] = clamp(X.down + (X.an || 0) * 0.95); I[M.browUp] = X.up; I[M.smile] = X.smile; I[M.frown] = clamp(X.frown + (X.an || 0) * 0.5); I[M.open] = Math.max(0, X.open + (X.sob || 0) * (X.wob || 0) * 0.4); I[M.sneer] = clamp(X.sneer + (X.an || 0) * 0.35); I[M.stretch] = X.stretch; I[M.upper] = X.upper; I[M.lookUp] = Math.max(0, X.ly) * 1.6 * (1 - bl); I[M.lookDown] = Math.max(0, -X.ly) * 1.7 * (1 - bl); I[M.puff] = 0.02 + 0.02 * (X.breath || 0);
    this.eye.forEach((m, i) => { const s = i ? -1 : 1; m.userData.z ??= m.position.z; m.position.z = m.userData.z - 0.035 * smooth(0.75, 1, bl); /* never through a closed lid */ m.rotation.set(-X.ly, X.lx - s * 0.035, 0); }); const ly = X.ly; this.lid.value.set(0.36 + ly * 0.25 - bl * 0.62 - sq * 0.08 + I[M.wide] * 0.1, -0.31 + ly * 0.12 + sq * 0.08, Math.cos(ly), Math.sin(ly));
    this.skin.wrinkles(clamp(X.up), clamp(X.down + X.sneer * 0.5), clamp(sq * 0.7 + X.smile * 0.6));
  }
  dispose() { this.group.traverse((o) => { o.geometry?.dispose(); if (o.material && o.material !== this.skin.mat) { for (const k of ['map', 'bumpMap', 'alphaMap']) if (o.material[k] && o.material[k] !== memo.lash) o.material[k].dispose(); o.material.dispose(); } }); }
}

/** Print for Thomas' shirt: a wall clock that says two o'clock. */
function clockShirt(color) {
  return canvasTex(1024, 1024, (g, r) => {
    g.fillStyle = color; g.fillRect(0, 0, 1024, 1024); const cx = 512, cy = 262, R = 205; g.fillStyle = '#b5802f'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill(); g.fillStyle = '#fbf6ea'; g.beginPath(); g.arc(cx, cy, R * 0.88, 0, 7); g.fill(); g.strokeStyle = '#2a2320'; g.fillStyle = '#2a2320'; g.lineCap = 'round';
    for (let i = 0; i < 60; i++) { const a = (i / 60) * 6.2832, b = i % 5 === 0; g.lineWidth = b ? 9 : 3.5; g.beginPath(); g.moveTo(cx + Math.sin(a) * R * 0.82, cy - Math.cos(a) * R * 0.82); g.lineTo(cx + Math.sin(a) * R * (b ? 0.75 : 0.785), cy - Math.cos(a) * R * (b ? 0.75 : 0.785)); g.stroke(); }
    g.font = '700 40px Figtree, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 1; i <= 12; i++) { const a = (i / 12) * 6.2832; g.fillText(i, cx + Math.sin(a) * R * 0.62, cy - Math.cos(a) * R * 0.62 + 4); }
    const hand = (a, l, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(cx - Math.sin(a) * 20, cy + Math.cos(a) * 20); g.lineTo(cx + Math.sin(a) * l, cy - Math.cos(a) * l); g.stroke(); }; hand((2 / 12) * 6.2832, R * 0.46, 15); hand(0, R * 0.7, 9); g.fillStyle = '#c9402f'; g.beginPath(); g.arc(cx, cy, 17, 0, 7); g.fill();
    g.globalAlpha = 0.05; g.fillStyle = '#000'; for (let i = 0; i < 9000; i++) g.fillRect(r() * 1024, r() * 1024, 2, 1); // screen print grain
  });
}
