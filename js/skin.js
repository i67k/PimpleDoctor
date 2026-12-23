// Skin: scanned shape + painted detail maps + a scattering light model.
import * as T from '../vendor/three.min.js';

export const MAX_MARKS = 64;
export const MAX_PRESS = 6;
const TEX = new URL('../assets/face/', import.meta.url).href;

async function image(name, aniso) {
  const blob = await (await fetch(TEX + name + '.webp')).blob(), im = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new T.CanvasTexture(im); t.flipY = false; t.colorSpace = T.NoColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = aniso; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; return t;
}

export class Skin {
  constructor(aniso) {
    this.marks = new Float32Array(MAX_MARKS * 2 * 4);
    this.markTex = new T.DataTexture(this.marks, MAX_MARKS, 2, T.RGBAFormat, T.FloatType); this.markTex.minFilter = this.markTex.magFilter = T.NearestFilter; this.markTex.needsUpdate = true;
    const v3 = () => Array.from({ length: MAX_PRESS }, () => new T.Vector3()), f = (value) => ({ value });
    this.u = { uMarks: f(this.markTex), uMarkN: f(0), uPress: f(v3()), uAxis: f(v3()), uForce: f(new Float32Array(MAX_PRESS)),
      tDetail: f(null), tTone: f(null), tHair: f(null), tWrinkle: f(null), uLip: f(new T.Color()), uBrow: f(new T.Color()), uStub: f(new T.Color()), uFlush: f(new T.Color('#b5301c')),
      uBlood: f(1), uMel: f(1), uFreckle: f(0), uStubble: f(0), uBrowK: f(1), uAcne: f(0), uOil: f(0.5), uClean: f(0), uGlow: f(0), uWet: f(0), uMad: f(0), uWr: f(new T.Vector3()), uScalp: f(0), uLineup: f(0), uScalpC: f(new T.Color()) };
    this.ready = Promise.all(['detail', 'tone', 'hair', 'wrinkle'].map((n) => image(n, aniso))).then(([a, b, c, d]) => { this.u.tDetail.value = a; this.u.tTone.value = b; this.u.tHair.value = c; this.u.tWrinkle.value = d; });
    const m = this.mat = new T.MeshStandardMaterial({ roughness: 0.5, metalness: 0 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 aInfo; attribute vec3 aRest; varying vec4 vInfo; varying vec3 vRest; varying vec3 vObj; varying vec2 vT; varying vec3 vMark;
        uniform highp sampler2D uMarks; uniform int uMarkN; uniform vec3 uPress[${MAX_PRESS}]; uniform vec3 uAxis[${MAX_PRESS}]; uniform float uForce[${MAX_PRESS}];
        float gH; vec3 gG;
        void blob(vec3 p, vec3 c, float R, float h){ vec3 d=p-c; float k=2.0/(R*R); float e=h*exp(-dot(d,d)*k); gH+=e; gG-=2.0*k*e*d; }`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vInfo=aInfo; vRest=aRest; vObj=position; vT=uv; vMark=vec3(0.0); gH=0.0; gG=vec3(0.0);
        if(position.z>-.1){
          for(int i=0;i<uMarkN;i++){
            vec4 a=texelFetch(uMarks,ivec2(i,0),0), b=texelFetch(uMarks,ivec2(i,1),0); vec3 d=position-a.xyz; float r2=dot(d,d)/(a.w*a.w);
            if(r2<7.0){ blob(position,a.xyz,a.w,b.x); vMark.x+=b.y*exp(-r2*0.62); vMark.y+=b.z*exp(-r2*4.5); vMark.z+=b.y*exp(-r2*2.2); }
          }
          for(int i=0;i<${MAX_PRESS};i++){
            float f=uForce[i]; if(f<0.004) continue; vec3 d=position-uPress[i]; if(dot(d,d)>0.3) continue;
            float r=length(d)+1e-5, R=uAxis[i].x, w=R*.55, u=(r-R)/w, ring=exp(-u*u)*uAxis[i].y*f, mid=exp(-r*r/(R*R*.8))*uAxis[i].z*f, wide=.010*f*exp(-r*r/(R*R*9.0));
            gH+=mid-ring-wide; gG+=(d/r)*(ring*2.0*u/w-mid*2.0*r/(R*R*.8)+wide*2.0*r/(R*R*9.0));
            vMark.x+=.34*f*exp(-r*r/(R*R*1.1))-.26*f*exp(-u*u*1.4);
          }
          vec3 g=gG-normal*dot(gG,normal); objectNormal=normalize(normal-g);
        }`)
        .replace('#include <begin_vertex>', 'vec3 transformed = position + normal*gH;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vInfo; varying vec3 vRest; varying vec3 vObj; varying vec2 vT; varying vec3 vMark;
        uniform sampler2D tDetail,tTone,tHair,tWrinkle; uniform vec3 uLip,uBrow,uStub,uFlush,uWr,uScalpC; uniform float uBlood,uMel,uFreckle,uStubble,uBrowK,uAcne,uOil,uClean,uGlow,uWet,uMad,uScalp,uLineup;
        vec3 sN; float sLip,sCav,sOil,sFace; vec3 sAlb;
        float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
        float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
        uniform mat3 normalMatrix;
        // beads of sweat, xyz = tilt of the surface, w = coverage
        vec4 sweat(vec3 p,float dens){ vec3 i=floor(p); vec4 o=vec4(0.0); for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 c=i+vec3(x,y,z); if(h31(c+3.1)>dens*.42) continue; vec3 q=c+.5+.6*(vec3(h31(c+1.7),h31(c+4.9),h31(c+8.1))-.5); float R=.13+.17*h31(c+6.3); vec3 d=(p-q)/R; float l=length(d); if(l<1.0){ float e=smoothstep(1.0,.82,l); o=vec4(d*e*1.15,e); } } return o; }
        // small inflamed spots, x = redness, y = height
        vec2 spots(vec3 p,float dens){ vec3 i=floor(p); vec2 o=vec2(0.0); for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 c=i+vec3(x,y,z); float r=h31(c+7.7), on=smoothstep(r,r+.07,dens); if(on<=0.0) continue; vec3 q=c+.5+.7*(vec3(h31(c+1.3),h31(c+2.9),h31(c+5.1))-.5); float R=.14+.2*h31(c+9.1); float e=on*exp(-dot(p-q,p-q)/(R*R)); o+=vec2(e*(.45+.55*h31(c+3.3)),e*R); } return o; }`)
        .replace('#include <color_fragment>', `
        if(vObj.y<-1.38&&length(vObj.xz-vec2(0.0,-.42))>.92) discard;
        sFace=smoothstep(0.0,.8,vInfo.z); vec4 dt=texture2D(tDetail,vT), tn=texture2D(tTone,vT), hr=texture2D(tHair,vT);
        dt=mix(vec4(.5,.5,.9,1.0),dt,sFace); tn=mix(vec4(.27,.38,0.0,1.0),tn,sFace); hr*=sFace;
        sLip=tn.b; sCav=dt.b; float calm=1.0-.42*uClean;
        sOil=clamp(exp(-pow(vRest.x*2.6,2.0))*smoothstep(-1.1,-.2,vRest.y)*1.1+.1,0.0,1.0)*uOil; vec4 dw=uWet>.01?sweat(vRest*26.0,uWet*smoothstep(.3,.62,vn(vRest*7.0+4.0))*sFace*(1.0-sLip)):vec4(0.0); float drop=dw.w; sOil=clamp(sOil+uWet*.35+drop*.8,0.0,1.4);
        float bl=(tn.r-.3)*uBlood*calm, me=(tn.g-.38)*uMel;
        vec3 col=diffuseColor.rgb*exp(-max(bl,-.1)*vec3(.10,.72,.58))*exp(-me*vec3(.26,.44,.58));
        vec2 ac=vec2(0.0); if(uAcne>0.0){ float zone=smoothstep(.12,.34,abs(vRest.x))*smoothstep(-1.2,-.75,vRest.y)*smoothstep(.12,-.05,vRest.y)+smoothstep(.62,.78,vRest.y)*.7; zone*=sFace*(1.0-sLip)*smoothstep(.1,.35,vRest.z); ac=spots(vRest*17.0,.34*uAcne*zone)+.7*spots(vRest*31.0+3.0,.2*uAcne*zone); ac*=1.0-.55*uClean; col*=exp(-ac.x*vec3(.12,.95,.8)); }
        col=mix(col,col*vec3(.55,.36,.26),hr.r*uFreckle*.85);
        vec3 lipc=uLip*exp(-(tn.r-.2)*vec3(.1,.7,.6))*(.82+.36*vn(vRest*vec3(90.0,22.0,30.0)));
        col=mix(col,lipc,sLip*.86);
        col=mix(col,uBrow,clamp(hr.b*.5*uBrowK,0.0,.7)); col=mix(col,uStub,clamp(hr.g*uStubble*1.15,0.0,.86));
        if(uScalp>0.0){ float line=mix(mix(-.45,.5,smoothstep(-.55,-.2,vRest.z)),1.03-.35*pow(abs(vRest.x)/.8,3.0),smoothstep(.0,.42,vRest.z)); float sc=smoothstep(line-.05,line+.07,vRest.y+.05*(vn(vRest*18.0)-.5))*step(abs(vRest.x),.93);
          if(uLineup>.5){ // razor sharp line-up, skin fade on the sides
            float low=max(mix(-.35,.3,smoothstep(-.75,-.3,vRest.z)),.52*smoothstep(.8,.9,abs(vRest.x))*smoothstep(-.95,-.7,vRest.z)), e=max(vRest.y-.97,min(.3-vRest.z,vRest.y-low)); float aa=max(fwidth(e),.004);
            sc=smoothstep(-aa,aa,e)*mix(.0,1.15,smoothstep(low-.02,.86,vRest.y))*(.82+.36*vn(vRest*vec3(150.0,90.0,150.0))); sc=min(sc,1.15); } col=mix(col,uScalpC*.55,sc*.8*uScalp); }
        col=mix(col,col*vec3(1.0,.42,.34),clamp(vMark.x,-.5,1.0)*.72); if(vMark.x<0.0) col=mix(col,col*1.18+.03,min(1.0,-vMark.x*2.0));
        col=mix(col,vec3(.62,.13,.07),clamp(vMark.z*.34,0.0,.45)); col=mix(col,vec3(.93,.76,.42),clamp(vMark.y,0.0,.9));
        col*=mix(1.0,sCav,.36); { float g=dot(col,vec3(.3,.59,.11)); col=mix(vec3(g),col,.86)*vec3(.97,1.0,1.03); } if(uMad>.01) col*=mix(vec3(1.0),vec3(1.10,.56,.50),uMad*(.30+.42*smoothstep(.95,.1,length((vRest.xy-vec2(sign(vRest.x)*.42,-.12))*vec2(1.0,.9)))+.14*smoothstep(.3,.7,vn(vRest*3.0)))); sAlb=col; diffuseColor.rgb=col;`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor=mix(.6,.43,sOil)+.1*(1.0-sCav)-.05*uClean; roughnessFactor=mix(roughnessFactor,.33,sLip)-clamp(vMark.z,0.0,1.0)*.14-ac.x*.05+(vn(vRest*13.0)-.5)*.09; roughnessFactor=clamp(roughnessFactor,.2,.9);`)
        .replace('#include <normal_fragment_maps>', `sN=normal;
        { vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition); vec2 s0=dFdx(vT),s1=dFdy(vT); vec3 N=normal; vec3 q1p=cross(q1,N),q0p=cross(N,q0); vec3 tt=q1p*s0.x+q0p*s1.x, bb=q1p*s0.y+q0p*s1.y; float dd=max(dot(tt,tt),dot(bb,bb)); float sc=dd==0.0?0.0:inversesqrt(dd);
          vec2 mi=texture2D(tDetail,vT*4.7+.13).xy-.5; vec2 sl=(dt.xy-.5)*mix(1.0,1.35,sLip)+mi*.62*(1.0-sLip)*sFace; 
          if(sFace<.99){ vec2 n2=vec2(vn(vRest*70.0),vn(vRest*70.0+9.0))-.5; sl+=n2*.16*(1.0-sFace); }
          vec3 wn=texture2D(tWrinkle,vT).rgb*sFace; float hgt=-dot(wn,uWr)*.011+ac.y*.03; vec2 dh=vec2(dFdx(hgt),dFdy(hgt)); vec3 grad=(q1p*dh.x+q0p*dh.y)*sign(dot(q0,q1p)); float det=dot(q0,q1p);
          normal=normalize(N+(tt*sl.x+bb*sl.y)*sc*(1.0-.25*uClean)); normal=normalize(abs(det)*normal-grad*1.0);
          sCav*=1.0-.22*clamp(dot(wn,uWr),0.0,1.0); normal=normalize(normal+normalMatrix*dw.xyz*.85); }`)
        .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
        void RE_Direct_Skin(const in IncidentLight l,const in vec3 gp,const in vec3 gn,const in vec3 gv,const in vec3 gc,const in PhysicalMaterial mt,inout ReflectedLight rl){
          PhysicalMaterial a=mt; ReflectedLight r=ReflectedLight(vec3(0.0),vec3(0.0),vec3(0.0),vec3(0.0));
          RE_Direct_Physical(l,gp,gn,gv,gc,a,r); vec3 sp=r.directSpecular*.5; r.directSpecular=vec3(0.0);
          a.roughness=max(.16,mt.roughness*.55); RE_Direct_Physical(l,gp,gn,gv,gc,a,r); sp+=r.directSpecular*(.07+.36*sOil+.26*sLip);
          rl.directSpecular+=sp*sCav*vInfo.x;
          // light travels furthest in red: soften the normal and wrap per channel
          vec3 nl=vec3(dot(normalize(mix(gn,sN,.9)),l.direction),dot(normalize(mix(gn,sN,.55)),l.direction),dot(normalize(mix(gn,sN,.35)),l.direction));
          vec3 w=vec3(.34,.16,.10); vec3 d=max(vec3(0.0),(nl+w)/((1.0+w)*(1.0+w))); d=mix(d,d*d*(3.0-2.0*d),.18);
          rl.directDiffuse+=l.color*d*RECIPROCAL_PI*mt.diffuseColor;
          rl.directDiffuse+=l.color*uFlush*sqrt(sAlb.r)*vInfo.y*vInfo.y*max(0.0,dot(-sN,l.direction)*.6+.35)*.1;
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_Skin`)
        .replace('#include <aomap_fragment>', `
        { float ao=vInfo.x*mix(1.0,sCav,.6); vec3 aoc=pow(vec3(max(ao,.001)),vec3(.72,1.12,1.2)); reflectedLight.indirectDiffuse*=aoc; reflectedLight.indirectSpecular*=ao*ao*(.42+.3*sOil+.2*sLip); reflectedLight.directDiffuse*=mix(vec3(1.0),pow(vec3(max(vInfo.x,.001)),vec3(.35,.6,.65)),.75);
          float fr=pow(1.0-saturate(dot(sN,normalize(vViewPosition))),3.2); totalEmissiveRadiance+=sAlb*fr*vInfo.x*(.10+.18*uGlow)*vec3(1.05,.95,.9); }`);
    };
  }
  set(p) {
    const u = this.u; this.mat.color.set(p.skin); u.uLip.value.set(p.lip); u.uBrow.value.set(p.brow); u.uStub.value.set(p.stubbleC); u.uBlood.value = p.blood; u.uMel.value = p.mel; u.uFreckle.value = p.freckles; u.uStubble.value = p.stubble; u.uBrowK.value = p.browK; u.uAcne.value = p.acne; u.uOil.value = p.oil; u.uScalp.value = p.hair === 'none' ? 0 : 1; u.uLineup.value = p.hair === 'boxer' ? 1 : 0; u.uScalpC.value.set(p.hairC); this.age = p.age;
  }
  /** Wrinkles appear with age and with the expression. */
  wrinkles(up, down, eyes) { const a = this.age || 0; this.u.uWr.value.set(a * 0.85 + up * 0.7, a * 0.6 + down * 0.7, a * 0.95 + eyes * 0.8); }
}
