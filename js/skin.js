// Skin material: a standard PBR material extended with pores, oil, blemish
// bumps, finger dents and a cheap subsurface glow.
import * as T from '../vendor/three.min.js';
import { makeRng } from './util.js';

export const MAX_MARKS = 64;
export const MAX_PRESS = 6;

/** Tileable pore normal map (xy = slope, z = cavity). */
function poreTexture(size = 256) {
  const rng = makeRng(11), cells = 26, pts = [];
  for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) pts.push([(x + 0.15 + rng() * 0.7) / cells, (y + 0.15 + rng() * 0.7) / cells, 0.55 + rng() * 0.9]);
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, cx = Math.floor(u * cells), cy = Math.floor(v * cells);
    let d1 = 9, d2 = 9, s1 = 1;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const p = pts[((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)];
      let dx = Math.abs(p[0] - u), dy = Math.abs(p[1] - v); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy);
      const d = Math.hypot(dx, dy) * cells;
      if (d < d1) { d2 = d1; d1 = d; s1 = p[2]; } else if (d < d2) d2 = d;
    }
    const pore = -Math.exp(-(d1 * d1) / (0.035 * s1)) * 0.9 * s1;
    h[y * size + x] = pore + Math.min(0.35, (d2 - d1) * 0.55) * 0.55;
  }
  const px = new Uint8Array(size * size * 4), at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = (y * size + x) * 4;
    px[o] = 127.5 + Math.max(-1, Math.min(1, (at(x - 1, y) - at(x + 1, y)) * 1.5)) * 127;
    px[o + 1] = 127.5 + Math.max(-1, Math.min(1, (at(x, y - 1) - at(x, y + 1)) * 1.5)) * 127;
    px[o + 2] = Math.max(0, Math.min(255, 200 + at(x, y) * 200)); px[o + 3] = 255;
  }
  const t = new T.DataTexture(px, size, size, T.RGBAFormat, T.UnsignedByteType);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export class Skin {
  constructor() {
    this.marks = new Float32Array(MAX_MARKS * 2 * 4);
    this.markTex = new T.DataTexture(this.marks, MAX_MARKS, 2, T.RGBAFormat, T.FloatType);
    this.markTex.minFilter = this.markTex.magFilter = T.NearestFilter;
    this.markTex.needsUpdate = true;
    const v3 = () => Array.from({ length: MAX_PRESS }, () => new T.Vector3());
    this.u = {
      uMarks: { value: this.markTex }, uMarkN: { value: 0 },
      uPress: { value: v3() }, uAxis: { value: v3() }, uForce: { value: new Float32Array(MAX_PRESS) },
      uPore: { value: poreTexture() }, uFlush: { value: new T.Color() }, uDeep: { value: new T.Color() },
      uClean: { value: 0 }, uFreckle: { value: 0 }, uGlow: { value: 0 },
    };
    const m = this.mat = new T.MeshStandardMaterial({ roughness: 0.55, metalness: 0 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 aInfo; varying vec4 vInfo; varying vec3 vP; varying vec3 vN; varying vec2 vMark;
        uniform highp sampler2D uMarks; uniform int uMarkN;
        uniform vec3 uPress[${MAX_PRESS}]; uniform vec3 uAxis[${MAX_PRESS}]; uniform float uForce[${MAX_PRESS}];
        float gH; vec3 gG;
        void blob(vec3 p, vec3 c, float R, float h){ vec3 d=p-c; float k=2.0/(R*R); float e=h*exp(-dot(d,d)*k); gH+=e; gG-=2.0*k*e*d; }
      `).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vInfo=aInfo; vP=position; vN=normal; vMark=vec2(0.0); gH=0.0; gG=vec3(0.0);
        if(aInfo.w>0.5){
          for(int i=0;i<uMarkN;i++){
            vec4 a=texelFetch(uMarks,ivec2(i,0),0), b=texelFetch(uMarks,ivec2(i,1),0);
            vec3 d=position-a.xyz; float r2=dot(d,d)/(a.w*a.w);
            if(r2<6.0){ blob(position,a.xyz,a.w,b.x); vMark.x+=b.y*exp(-r2*0.75); vMark.y+=b.z*exp(-r2*4.0); }
          }
          for(int i=0;i<${MAX_PRESS};i++){
            float f=uForce[i]; if(f<0.004) continue;
            vec3 d=position-uPress[i]; if(dot(d,d)>0.3) continue;
            blob(position,uPress[i]+uAxis[i],0.125,-0.05*f); blob(position,uPress[i]-uAxis[i],0.125,-0.05*f);
            blob(position,uPress[i],0.12,0.045*f);
            vMark.x+=0.35*f*exp(-dot(d,d)*22.0);
          }
          vec3 g=gG-normal*dot(gG,normal);
          objectNormal=normalize(normal-g);
        }`)
        .replace('#include <begin_vertex>', 'vec3 transformed = position + normal*gH;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vInfo; varying vec3 vP; varying vec3 vN; varying vec2 vMark;
        uniform sampler2D uPore; uniform vec3 uFlush, uDeep; uniform float uClean, uFreckle, uGlow; uniform mat3 normalMatrix;
        vec3 poreA, poreB, poreC, triW;
        float vnoise(vec3 p){ return sin(p.x*7.1+sin(p.y*5.3))*sin(p.y*6.7+sin(p.z*4.9))*sin(p.z*7.9+sin(p.x*6.1)); }`)
        .replace('#include <color_fragment>', `
        triW=pow(abs(normalize(vN)),vec3(4.0)); triW/=triW.x+triW.y+triW.z;
        const float S=3.1;
        poreA=texture2D(uPore,vP.xy*S).xyz; poreB=texture2D(uPore,vP.zy*S+.37).xyz; poreC=texture2D(uPore,vP.xz*S+.71).xyz;
        float cav=poreA.z*triW.z+poreB.z*triW.x+poreC.z*triW.y;
        float mott=vnoise(vP*1.3)*.5+vnoise(vP*3.7+2.0)*.35+vnoise(vP*9.0)*.15;
        float rosy=vInfo.z*(.42-.2*uClean)+max(0.0,mott)*.10*(1.0-.6*uClean);
        diffuseColor.rgb*=1.0+mott*.05*(1.0-.5*uClean);
        diffuseColor.rgb=mix(diffuseColor.rgb,uFlush,clamp(rosy,0.0,.6));
        diffuseColor.rgb=mix(diffuseColor.rgb,uDeep,clamp(vMark.x,0.0,.88));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.98,.86,.6),clamp(vMark.y,0.0,.9));
        diffuseColor.rgb*=mix(1.0,cav*1.22,.24*vInfo.w);
        if(uFreckle>0.0){ float f=smoothstep(.42,.75,vnoise(vP*vec3(5.1,5.7,4.0)+4.0)*vnoise(vP*vec3(4.1,3.3,3.0)+1.0)*3.2)*smoothstep(.15,.8,vInfo.z); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.72,.5,.38),f*.8*uFreckle); }`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor=mix(.6,.36,vInfo.z*.8)+(1.0-cav)*.25-vMark.x*.12+mott*.05; roughnessFactor=clamp(roughnessFactor+.03*uClean,.22,.9);`)
        .replace('#include <normal_fragment_maps>', `
        { vec2 a=poreA.xy*2.0-1.0,b=poreB.xy*2.0-1.0,c=poreC.xy*2.0-1.0;
          vec3 dn=vec3(a,0.0)*triW.z+vec3(0.0,b.y,b.x)*triW.x+vec3(c.x,0.0,c.y)*triW.y;
          normal=normalize(normal+normalMatrix*dn*(.2+.12*vInfo.z)*(1.0-.35*uClean)); }`)
        .replace('#include <aomap_fragment>', `
        { float ao=vInfo.x; vec3 aoc=mix(pow(vec3(ao),vec3(.75,1.15,1.25)),vec3(1.0),ao*ao);
          reflectedLight.indirectDiffuse*=aoc; reflectedLight.indirectSpecular*=ao*ao; reflectedLight.directDiffuse*=mix(vec3(1.0),aoc,.5); reflectedLight.directSpecular*=ao;
          vec3 L=directionalLights[0].direction; float nl=dot(normalize(vNormal),L);
          float wrap=max(0.0,(nl+.55)/1.55); wrap=wrap*wrap-max(nl,0.0)*max(nl,0.0);
          totalEmissiveRadiance+=mix(diffuseColor.rgb,uFlush,.65)*max(wrap,0.0)*.34*ao;
          float thin=vInfo.y; float rim=pow(1.0-abs(dot(normalize(vNormal),normalize(vViewPosition))),2.5);
          totalEmissiveRadiance+=uFlush*(thin*.1+rim*.14)*ao*(1.0+uGlow); }`);
    };
  }
  set(p) {
    this.mat.color.set(p.skin); this.u.uFlush.value.set(p.flush); this.u.uDeep.value.set(p.deep);
    this.u.uFreckle.value = p.freckles || 0;
  }
  /** Adds the skin attributes a plain geometry (lids, ears, neck) needs. */
  static prep(g, ao = 1, thin = 0.2, rosy = 0.1) {
    const n = g.attributes.position.count, a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) a.set([ao, thin, rosy, 0], i * 4);
    g.setAttribute('aInfo', new T.BufferAttribute(a, 4));
    return g;
  }
}
