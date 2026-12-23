// Everything that grows on the skin. Each blemish is a small curved patch that
// hugs the face; shape and colour are computed in the shader from its type.
import * as T from '../vendor/three.min.js';
import { clamp } from './util.js';

export const KIND = { pim: 0, bh: 1, mil: 2, hair: 3, big: 4, cyst: 5, gold: 6, scar: 7, cream: 8 };
const Q = new T.Quaternion(), Z = new T.Vector3(0, 0, 1), M = new T.Matrix4(), ONE = new T.Vector3(1, 1, 1), HIDE = new T.Matrix4().makeScale(0, 0, 0), A = new T.Vector3(), B = new T.Vector3(), P = new T.Vector3();

function disc(rings = 20, seg = 48) { const p = [0, 0, 0], ix = []; for (let j = 1; j <= rings; j++) { const r = Math.pow(j / rings, 1.15); for (let i = 0; i < seg; i++) { const a = (i / seg) * 6.283185; p.push(Math.cos(a) * r, Math.sin(a) * r, 0); } } for (let i = 0; i < seg; i++) ix.push(0, 1 + i, 1 + ((i + 1) % seg)); for (let j = 1; j < rings; j++) for (let i = 0; i < seg; i++) { const a = 1 + (j - 1) * seg + i, b = 1 + (j - 1) * seg + ((i + 1) % seg); ix.push(a, a + seg, b, b, a + seg, b + seg); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(p.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3)); g.setIndex(ix); return g; }

const NOISE = `float bh2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  float bn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(bh2(i),bh2(i+vec2(1,0)),f.x),mix(bh2(i+vec2(0,1)),bh2(i+vec2(1,1)),f.x),f.y); }`;

export class Blemishes {
  constructor(parent, n = 110, rings = 20, seg = 48) {
    const g = disc(rings, seg), at = (k) => { const a = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage); g.setAttribute(k, a); return a; };
    this.a = at('iA'); this.b = at('iB'); this.c = at('iC'); // kind seed charge grow | swell open heat radius | curvature xx xy yy, press height
    const m = new T.MeshPhysicalMaterial({ roughness: 0.4, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -30, clearcoat: 0.0 });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 iA,iB,iC; varying vec2 vP; varying vec4 vA,vB; ${NOISE}
        float prof(vec2 q){ // height over the undisturbed skin; q in world units
          float R=iB.w, r=length(q)/R, k=iA.x, c=iA.z, g=iA.w; float z=iB.x*exp(-2.0*r*r)+iC.x*q.x*q.x+iC.y*q.x*q.y+iC.z*q.y*q.y;
          float w=1.0+.16*(bn(q/R*2.6+iA.y)-.5);
          r*=w;
          if(k<.5){ float sq=c*(1.0-iB.y); float h=.42*(1.0-.62*c*iB.y); float d=max(0.0,1.0-r*r/(h*h)); z+=R*h*g*(.46+.42*sq-.30*c*iB.y)*pow(d,.62); z-=iB.y*R*.10*smoothstep(.14,.0,r); }
          else if(k<1.5){ z+=R*g*(.16*exp(-pow((r-.40)/.13,2.0))+.10*smoothstep(.30,.0,r)); }
          else if(k<2.5){ z+=R*.40*g*.62*pow(max(0.0,1.0-r*r/.16),.6); }
          else if(k<3.5){ z+=R*.10*g*exp(-r*r*6.0); }
          else if(k<4.5){ z+=R*g*(.20*exp(-pow((r-.58)/.15,2.0))+.17*smoothstep(.50,.1,r)*(.7+.6*bn(q/R*9.0+iA.y))); }
          else if(k<5.5){ z-=iB.y*R*.10*smoothstep(.3,.05,length(q/R*vec2(1.0,2.6))); z+=iB.y*R*.05*exp(-pow((length(q/R*vec2(1.0,2.4))-.34)/.09,2.0)); }
          else if(k<6.5){ z+=R*.5*g*.7*pow(max(0.0,1.0-r*r/.25),.55); }
          else if(k>7.5){ z+=R*.17*(1.0-c)*smoothstep(1.0,.7,r)*(.75+.5*bn(q/R*vec2(3.0,9.0)+iA.y)); }
          else { z-=R*.12*g*smoothstep(.36,.0,r); z+=R*.06*g*exp(-pow((r-.42)/.12,2.0)); }
          return z; }`)
        .replace('#include <beginnormal_vertex>', `float ext=iA.x<.5?1.7:iA.x<1.5?1.25:iA.x<2.5?1.3:iA.x<3.5?1.6:iA.x<4.5?1.35:iA.x<5.5?1.55:iA.x<6.5?1.2:1.5;
          vec2 q0=position.xy*iB.w*ext; float e0=iB.w*.03; float z0=prof(q0); vec3 objectNormal=normalize(vec3((prof(q0-vec2(e0,0.0))-prof(q0+vec2(e0,0.0)))/(2.0*e0),(prof(q0-vec2(0.0,e0))-prof(q0+vec2(0.0,e0)))/(2.0*e0),1.0)); vP=q0/iB.w; vA=iA; vB=iB;`)
        .replace('#include <begin_vertex>', 'vec3 transformed=vec3(q0,z0+.0022);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vP; varying vec4 vA,vB; float bRough,bCoat,bMetal,bGlow; ${NOISE}
        float ell(vec2 p,vec2 r){ return length(p/r); }`)
        .replace('#include <color_fragment>', `{
          float k=vA.x, sd=vA.y, c=vA.z, g=vA.w; float n=bn(vP*3.1+sd), n2=bn(vP*9.0+sd*1.7), n3=bn(vP*26.0+sd*2.3);
          vec2 p=vP*(1.0+.20*(n-.5)); p.x*=1.0+.10*sin(sd); float r=length(p); vec3 col=vec3(0.0); float a=0.0; bRough=.42; bCoat=0.0; bMetal=0.0; bGlow=0.0;
          vec3 red=vec3(.50,.075,.055), blood=vec3(.22,.010,.008);
          if(k<.5){ // pustule: translucent cap, pus shining through, inflamed collar
            float h=.44*(1.0-.62*c*vB.y), cap=smoothstep(h+.02,h-.13,r+.05*(n2-.5)); float ring=smoothstep(1.35,.40,r)*(1.0-cap);
            vec3 pus=mix(vec3(.72,.50,.24),vec3(.90,.80,.54),smoothstep(h,.0,r+.22*(n2-.5))); pus=mix(pus,vec3(.97,.93,.78),vB.z*.6); pus*=.95+.1*n3; pus=mix(pus,pus*vec3(.98,.66,.52),smoothstep(h*.55,h,r)*.75);
            col=mix(red*(.8+.5*n2),pus,cap); a=max(cap*.94,ring*(.34+.30*n+.18*c)); float hol=smoothstep(.13,.06,length(vP*vec2(1.0,1.35)))*vB.y; col=mix(col,vec3(.30,.05,.03),hol*.8); col=mix(col,blood*1.6,smoothstep(.8,.2,r+.5*(n2-.5))*smoothstep(.86,1.0,c)*.8); bRough=mix(.42,.17,cap); bCoat=cap*.85; bGlow=cap*.06; }
          else if(k<1.5){ // blackhead: oxidised plug in a widened pore
            float core=smoothstep(.37,.25,r+.14*(n2-.5)), rim=smoothstep(.80,.36,r)*(1.0-core); vec3 plug=mix(vec3(.010,.006,.005),vec3(.085,.040,.018),smoothstep(.02,.34,r)*(.35+.9*n2)); plug+=.05*n3*n3*vec3(1.0,.8,.55);
            col=mix(vec3(.26,.10,.06),plug,core); a=max(core*.98,rim*.42); bRough=mix(.5,.34,core); bCoat=core*.35; }
          else if(k<2.5){ // milium: hard white pearl under the surface
            float h=smoothstep(.42,.30,r); vec3 w=mix(vec3(.78,.66,.54),vec3(.93,.89,.80),smoothstep(.40,.05,r)); col=mix(vec3(.55,.20,.15),w,h); a=max(h*.90,smoothstep(.75,.38,r)*(1.0-h)*.22); bRough=.24; bCoat=h*.6; bGlow=h*.05; }
          else if(k<3.5){ // ingrown hair: dark loop under inflamed skin
            float an=sd*1.3; vec2 q=mat2(cos(an),-sin(an),sin(an),cos(an))*vP; float d=abs(length((q-vec2(0.0,-.34))*vec2(.92,1.0))-.50); float side=smoothstep(-.12,-.02,q.y+.02)*smoothstep(.56,.40,abs(q.x)); float hair=smoothstep(.062,.020,d)*side; float halo=smoothstep(.20,.03,d)*side;
            float base=smoothstep(1.25,.1,r); vec2 hp=q-vec2(.47,-.10); float pus=smoothstep(.17,.09,length(hp)); col=red*(.85+.4*n2); a=base*(.40+.25*n); col=mix(col,vec3(.16,.05,.045),halo*.5); a=max(a,halo*.5); col=mix(col,vec3(.028,.016,.012),hair); a=max(a,hair*.90); col=mix(col,vec3(.80,.62,.34),pus); a=max(a,pus*.85); bRough=mix(.36,.2,pus); bCoat=.25+pus*.5; }
          else if(k<4.5){ // giant plug: layered keratin, black in the middle
            float core=smoothstep(.56,.47,r+.06*(n2-.5)), rim=smoothstep(1.05,.5,r)*(1.0-core); float lay=.5+.5*sin(r*46.0+n*7.0); vec3 pl=mix(vec3(.011,.007,.006),vec3(.17,.085,.035),smoothstep(.18,.44,r+.12*(n2-.5))); pl=mix(pl,vec3(.46,.31,.15),smoothstep(.40,.52,r)*.7); pl*=.72+.4*lay*smoothstep(.1,.3,r)+.25*n3;
            col=mix(red*.8,pl,core); a=max(core*.99,rim*(.30+.2*n)); bRough=mix(.45,.40,core); bCoat=core*.15; }
          else if(k<5.5){ // cyst: deep, taut and livid; once lanced it gapes
            float base=smoothstep(1.45,.35,r); col=mix(vec3(.36,.045,.055),vec3(.52,.12,.075),n); float vs=smoothstep(.045,.0,abs(bn(vP*4.2+sd*3.0)-.5))*smoothstep(.25,.6,r)*smoothstep(1.3,.8,r); col=mix(col,vec3(.24,.02,.05),vs*.6);
            float yel=smoothstep(.62,.0,r+.2*(n-.5)); col=mix(col,vec3(.74,.45,.20),yel*(.42+.25*c)*(1.0-.6*vB.y)); a=base*(.52+.16*n)+yel*.14; bRough=.24; bCoat=.75*base; bGlow=yel*.04;
            float punc=smoothstep(.075,.03,r)*(1.0-vB.y); col=mix(col,vec3(.05,.02,.015),punc); a=max(a,punc*.9);
            float e=ell(p,vec2(.40,.135)); float lip=smoothstep(1.55,1.02,e)*vB.y, hole=smoothstep(1.06,.86,e)*vB.y; float sm=smoothstep(1.0,.2,ell(p-vec2(.04,-.22),vec2(.62,.62))+.75*(n2-.5))*vB.y; col=mix(col,blood*1.5,sm*.72); a=max(a,sm*.72); col=mix(col,vec3(.62,.16,.12),lip*.8); a=max(a,lip*.9); vec3 inn=mix(vec3(.10,.004,.004),vec3(.84,.70,.42),smoothstep(.75,.15,e+.35*(n2-.5))*(.55+.45*c)); col=mix(col,inn,hole); a=max(a,hole); bCoat=max(bCoat,max(hole,sm)); bRough=mix(bRough,.12,max(sm,hole)); }
          else if(k<6.5){ float h=smoothstep(.52,.46,r); col=mix(vec3(.95,.55,.10),vec3(1.0,.70,.20),n2); a=max(h,smoothstep(1.1,.5,r)*.35); bMetal=h*.9; bRough=.2; bGlow=.22+.12*vB.z; }
          else if(k>7.5){ // a dab of cream, soaking in
            float e=r+.34*(n-.5)+.05*(n2-.5); float h=smoothstep(1.0,.84,e); col=vec3(.93,.91,.86)*(.90+.12*n2); a=h*.93*(1.0-smoothstep(.25,1.0,c)); bRough=.3; bCoat=h*.4*(1.0-c); }
          else { // what is left behind: an empty pore, a little blood, slowly drying
            float pit=smoothstep(.34,.20,r+.10*(n2-.5)), halo=smoothstep(1.2,.25,r)*(1.0-pit), dr=smoothstep(.9,.3,ell(p-vec2(.0,-.12),vec2(.62,.70))+.8*(n2-.5))*vB.y; col=mix(red,blood,max(pit*.9,dr)); a=max(max(pit*.92,dr*.72),halo*.38); bRough=.3; bCoat=max(pit,dr)*.9; a*=1.0-c; }
          a*=smoothstep(0.0,.35,g); if(a<.004) discard; diffuseColor=vec4(col,a); }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=bRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=bMetal;')
        .replace('#include <normal_fragment_maps>', '{ float hh=(bn(vP*20.0+vA.y)-.5)*(vA.x<.5||(vA.x>4.5&&vA.x<6.5)?0.0:.0007); vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition); vec3 r1=cross(dy,normal),r2=cross(normal,dx); float dt=dot(dx,r1); normal=normalize(abs(dt)*normal-sign(dt)*(dFdx(hh)*r1+dFdy(hh)*r2)); }')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat=bCoat; material.clearcoatRoughness=.07;')
        .replace('#include <aomap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*(bGlow+.05*pow(1.0-saturate(dot(normal,normalize(vViewPosition))),2.0));');
    };
    m.defines = { ...m.defines, USE_CLEARCOAT: '' }; m.clearcoat = 0.001;
    this.mesh = new T.InstancedMesh(g, m, n); this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); this.mesh.receiveShadow = true; this.mesh.renderOrder = 2; for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, HIDE);
    parent.add(this.mesh); this.free = Array.from({ length: n }, (_, i) => n - 1 - i);
  }
  /** Reserves a patch and fits its curvature to the face. */
  take(face, pos, n, R) {
    const i = this.free.pop(); if (i === undefined) return i; Q.setFromUnitVectors(Z, n); A.set(1, 0, 0).applyQuaternion(Q); B.set(0, 1, 0).applyQuaternion(Q); const s = R * 1.1, d = [];
    for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; P.copy(pos).addScaledVector(A, Math.cos(a) * s).addScaledVector(B, Math.sin(a) * s); d.push(clamp(((face.height(P.x, P.y) - P.z) * Math.max(0.35, n.z)) / (s * s), -6, 5)); }
    this.c.array.set([(d[0] + d[4]) / 2, (d[1] + d[5] - d[3] - d[7]) / 2, (d[2] + d[6]) / 2, 0], i * 4); this.c.needsUpdate = true; return i;
  }
  put(i, kind, pos, n, o) { if (i === undefined) return; Q.setFromUnitVectors(Z, n); this.mesh.setMatrixAt(i, M.compose(pos, Q, ONE)); this.a.array.set([KIND[kind], o.seed, o.charge || 0, o.grow ?? 1], i * 4); this.b.array.set([o.swell || 0, o.open || 0, o.heat || 0, o.R], i * 4); this.dirty = true; }
  release(i) { if (i === undefined) return; this.mesh.setMatrixAt(i, HIDE); this.free.push(i); this.dirty = true; }
  flush() { if (this.dirty) { this.dirty = false; this.mesh.instanceMatrix.needsUpdate = this.a.needsUpdate = this.b.needsUpdate = true; } }
}
