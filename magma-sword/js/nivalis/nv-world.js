/* nv-world.js — NIVALIS 의 전장. 지형 · 빙하 산맥 · 유적 · 하늘 · 눈보라와 타격 효과를 하나의 3D 장면으로 그린다 (단위 m).
 *   NVWorld.init() · height(x, z) · collide(p, r) · update(dt, cam) · render(hand) · mood(페이즈 또는 'dawn')
 *   효과: puff · chunks · ring · spikes · wave · breath · marks(위험 표시) · veil(눈보라) · solid(잠깐 생기는 장애물)
 *   반복되는 것(기둥 · 바위 · 얼음)은 인스턴싱, 눈은 셰이더로 움직이는 점 하나로 그린다. */
(function () {
  'use strict';
  var T3 = window.THREE, PF = window.PERF || {}, LOW = !!PF.low, CALM = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var api = window.NVWorld = { ready: false, low: LOW, calm: CALM, R: 70 };
  if (!T3) return;
  var cv = document.getElementById('dragon'), rd, scene, cam, time = 0, W = 0, H = 0, scale = 1, v = new T3.Vector3(), v2 = new T3.Vector3(), m4 = new T3.Matrix4(), q = new T3.Quaternion(), eu = new T3.Euler(), one = new T3.Vector3(), UP = new T3.Vector3(0, 1, 0);
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ss(a, b, x) { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }
  function mix(a, b, k) { return a + (b - a) * k; }
  var seed = 4711; function R() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  function lin(h) { return new T3.Color(h).convertSRGBToLinear(); }

  // ---------------------------------------------------------------- 지형의 높이. 발 · 용 · 소품이 모두 이 함수를 쓴다
  function hs(i, j) { var s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); }
  function vn(x, z) { var i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); return mix(mix(hs(i, j), hs(i + 1, j), f), mix(hs(i, j + 1), hs(i + 1, j + 1), f), g); }
  function fbm(x, z, o) { var a = 0.5, s = 0, n = 0; for (var i = 0; i < o; i++) { s += a * vn(x, z); n += a; a *= 0.5; x = x * 2.03 + 17; z = z * 2.03 + 5; } return s / n; }
  function ridge(x, z, o) { var a = 0.5, s = 0, n = 0; for (var i = 0; i < o; i++) { s += a * (1 - Math.abs(2 * vn(x, z) - 1)); n += a; a *= 0.5; x = x * 2.1 + 31; z = z * 2.1 + 11; } return s / n; }
  var LAKE = { x: -30, z: 16, a: 24, b: 17 };
  function lake(x, z) { var a = (x - LAKE.x) / LAKE.a, b = (z - LAKE.z) / LAKE.b; return 1 - ss(0.75, 1.35, a * a + b * b + (vn(x * 0.13, z * 0.13) - 0.5) * 0.35); }
  function height(x, z) {
    var r = Math.sqrt(x * x + z * z), n = (fbm(x * 0.032 + 4, z * 0.032, 3) - 0.5) * 7 * (0.45 + 0.55 * ss(15, 60, r)) + (vn(x * 0.17, z * 0.17) - 0.5) * 0.55, l = lake(x, z);
    n = mix(n, -1.1, l); if (r < 72) return n;
    var an = Math.atan2(x, -z), val = Math.exp(-Math.pow(an / 0.30, 2)), bank = ss(72, 100, r) * (9 + 13 * fbm(x * 0.05, z * 0.05, 2)) * (1 - 0.45 * val);
    var m = ss(105, 330, r) * (1 - 0.86 * val * (1 - ss(420, 560, r)));
    return n * (1 - ss(80, 110, r)) + bank + m * (Math.pow(ridge(x * 0.0085, z * 0.0085, LOW ? 4 : 5), 2.1) * 235 + 8);
  }

  // ---------------------------------------------------------------- 셰이더 조각
  var NOISE = 'float nh(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}\n' +
    'float nn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(nh(i),nh(i+vec3(1,0,0)),f.x),mix(nh(i+vec3(0,1,0)),nh(i+vec3(1,1,0)),f.x),f.y),mix(mix(nh(i+vec3(0,0,1)),nh(i+vec3(1,0,1)),f.x),mix(nh(i+vec3(0,1,1)),nh(i+vec3(1,1,1)),f.x),f.y),f.z);}\n';
  var NZ = 8, NS = 3, U = { uT: { value: 0 }, uWind: { value: new T3.Vector3() }, uGlow: { value: new T3.Color(0x5aaae6) }, uIce: { value: 0 }, uZ: { value: [] }, uZK: { value: 0 }, uLine: { value: new T3.Vector4() }, uLineS: { value: new T3.Vector4() }, uZQ: { value: [] }, uSec: { value: new T3.Vector4() }, uSecS: { value: new T3.Vector4() }, uSafe: { value: [] }, uFlashP: { value: new T3.Vector4(0, 0, 0, 0) }, uTop: { value: new T3.Color() }, uHor: { value: new T3.Color() }, uSun: { value: null }, uSunC: { value: new T3.Color() } };
  for (var zi = 0; zi < NZ; zi++) { U.uZ.value.push(new T3.Vector4()); U.uZQ.value.push(new T3.Vector2()); } for (zi = 0; zi < NS; zi++) U.uSafe.value.push(new T3.Vector3());
  function shade(m, key, col, em, extra) {                 // 표준 재질에 눈 · 얼음 무늬를 얹는다
    m.onBeforeCompile = function (s) {
      Object.keys(U).forEach(function (k) { s.uniforms[k] = U[k]; });
      s.vertexShader = 'attribute float occ;varying float vOcc;varying vec3 vWld;varying float vRnd;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wq=vec4(transformed,1.);vRnd=0.;vOcc=occ;\n#ifdef USE_INSTANCING\nwq=instanceMatrix*wq;vRnd=fract(dot(instanceMatrix[3].xyz,vec3(.137,.71,.317)));\n#endif\nvWld=(modelMatrix*wq).xyz;');
      s.fragmentShader = 'varying vec3 vWld;varying float vRnd,vOcc;uniform float uT,uIce,uZK;uniform vec3 uWind,uGlow,uTop,uHor,uSun,uSunC;uniform vec4 uZ[' + NZ + '];uniform vec2 uZQ[' + NZ + '];uniform vec3 uSafe[' + NS + '];uniform vec4 uLine,uFlashP,uLineS,uSec,uSecS;\n' + NOISE + s.fragmentShader
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nvec3 wn=inverseTransformDirection(normal,viewMatrix);float dist=length(vViewPosition);\n' + (extra || ''))
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness;')
        .replace('#include <emissivemap_fragment>', col + '\ndiffuseColor.rgb*=1.-.72*vOcc;\n' + (em || ''));
    };
    m.customProgramCacheKey = function () { return 'nvw-' + key; }; return m;
  }
  var GROUND = 'float r=length(vWld.xz);vec2 lk=(vWld.xz-vec2(' + LAKE.x + '.,' + LAKE.z + '.))/vec2(' + LAKE.a + '.,' + LAKE.b + '.);float far=smoothstep(90.,150.,r);\n' +
    'float lm=(1.-smoothstep(-1.02,-.80,vWld.y+.22*(nn(vWld*.55)-.5)))*step(dot(lk,lk),1.7);\n' +
    // 바람이 깎은 눈결과 멀리 갈수록 옅어지는 잔결
    'float near=1.-smoothstep(18.,60.,dist);vec3 p1=vec3(vWld.x*.55+vWld.z*.18,vWld.y,vWld.z*1.9);float e=.09;float n0=nn(p1),nx=nn(p1+vec3(e,0,0)),nz=nn(p1+vec3(0,0,e));vec3 gb=vec3(n0-nx,0.,n0-nz)/e*.30*(1.-far);\n' +
    'if(dist<45.){vec3 p2=vWld*6.5;float f0=nn(p2);gb+=vec3(f0-nn(p2+vec3(.2,0,0)),0.,f0-nn(p2+vec3(0,0,.2)))*.75*near;}\n' +
    'if(far>0.){vec3 p3=vWld*.085;float g0=nn(p3)+.5*nn(p3*2.7);gb+=vec3(g0-nn(p3+vec3(.3,0,0))-.5*nn((p3+vec3(.3,0,0))*2.7),0.,g0-nn(p3+vec3(0,0,.3))-.5*nn((p3+vec3(0,0,.3))*2.7))*1.7*far;vec3 p4=vWld*vec3(.42,.16,.42);float k0=abs(nn(p4)-.5)+.5*abs(nn(p4*2.3+4.)-.5);gb+=vec3(k0-abs(nn(p4+vec3(.25,0,0))-.5)-.5*abs(nn((p4+vec3(.25,0,0))*2.3+4.)-.5),0.,k0-abs(nn(p4+vec3(0,0,.25))-.5)-.5*abs(nn((p4+vec3(0,0,.25))*2.3+4.)-.5))*2.6*far*(1.-smoothstep(260.,620.,dist));}\n' +
    'gb*=1.-lm;wn=normalize(wn+gb);normal=normalize((viewMatrix*vec4(wn,0.)).xyz);\n';
  var GCOL = 'float steep=1.-smoothstep(mix(.62,.66,far),mix(.80,.80,far),wn.y+mix(.12,.30,far)*(nn(vWld*mix(.7,.05,far))-.5)+.16*far*(nn(vWld*.33)-.5));vec3 snowc=mix(vec3(.34,.44,.60),vec3(.62,.68,.77),smoothstep(.72,1.,wn.y))*(.80+.32*nn(vWld*vec3(.11,.3,.23)));vec3 rock=mix(vec3(.035,.05,.08),vec3(.15,.19,.25),nn(vWld*mix(.8,.09,far)))*(.62+.7*nn(vec3(vWld.y*.55+2.*nn(vWld*.05),vWld.x*.03,vWld.z*.03)));\n' +
    // 빙하가 드러난 곳은 푸르다
    'float gl=smoothstep(.52,.66,nn(vWld*.021+3.))*far;rock=mix(rock,vec3(.16,.42,.62),gl*.85);diffuseColor.rgb=mix(snowc,rock,steep);roughnessFactor=mix(.86,.62,steep);\n' +
    // 얼어붙은 호수: 깊은 푸른색 · 갈라진 금 · 위를 스치는 가루눈
    'vec3 lp=vec3(vWld.xz*.32,0.);float c1=abs(nn(lp+1.7*nn(lp*.7))-.5),c2=abs(nn(lp*2.6+9.)-.5);float ck=smoothstep(.011,.0,c1)+.45*smoothstep(.008,.0,c2)+.16*smoothstep(.10,.0,c1);float dust=smoothstep(.66,.92,nn(vec3(vWld.x*.22+uT*.10*uWind.x,vWld.z*.8,uT*.12)));vec3 icec=mix(vec3(.006,.030,.055),vec3(.022,.10,.15),nn(vWld*.35))+vec3(.36,.50,.60)*ck;icec=mix(icec,vec3(.60,.68,.78),dust*.45);diffuseColor.rgb=mix(diffuseColor.rgb,icec,lm);roughnessFactor=mix(roughnessFactor,mix(.055,.6,max(ck,dust*.7)),lm);\n' +
    // 지면을 흐르는 눈보라
    'float st=smoothstep(.50,.92,nn(vec3(vWld.x*.09-uT*.35*uWind.x,vWld.z*.42,uT*.22)))*min(1.,length(uWind)*.12)*(1.-far);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.92,1.),st*.45*(1.-steep));';
  var GEM = 'float sp=step(.985,nh(floor(vWld*26.)+floor(uT*1.5+nh(floor(vWld*26.))*6.)))*near*(1.-lm)*(1.-steep);totalEmissiveRadiance+=vec3(.55,.75,1.)*sp*.55+uGlow*lm*ck*(.10+.55*uIce);\n' +
    // 위험 표시: 차오르는 면과 테두리. 푸른색은 베어서 끊을 수 있는 공격, 붉은색은 피해야만 하는 공격. uSafe 는 몸을 숨길 수 있는 자리
    'if(uZK>0.){float in_=0.,rim=0.,red=0.,f,rr,d;for(int i=0;i<' + NZ + ';i++){vec4 z=uZ[i];if(z.z<=0.)continue;d=length(vWld.xz-z.xy);f=step(d,z.z)*step(z.w,d)*(.42+.58*step(d,mix(z.w,z.z,uZQ[i].x)));rr=smoothstep(.34,.12,abs(d-z.z))+(z.w>0.?smoothstep(.34,.12,abs(d-z.w)):0.);if(max(f,rr)>max(in_,rim))red=uZQ[i].y;in_=max(in_,f);rim=max(rim,rr);}\n' +
    'if(uLineS.x>0.){vec2 dd=vWld.xz-uLine.xy;float a=dot(dd,uLine.zw),b=abs(dot(dd,vec2(-uLine.w,uLine.z)));float ins=step(0.,a)*step(a,uLineS.x)*step(b,uLineS.y);f=ins*(.42+.58*step(a,uLineS.x*uLineS.z));if(f>in_)red=uLineS.w;in_=max(in_,f);rim=max(rim,step(-.3,a)*step(a,uLineS.x+.3)*smoothstep(.36,.12,abs(b-uLineS.y)));}\n' +
    'if(uSecS.x>0.){vec2 dd=vWld.xz-uSec.xy;float l=length(dd),an=acos(clamp(dot(dd/max(l,.01),uSec.zw),-1.,1.));f=step(l,uSecS.x)*step(an,uSecS.y)*(.42+.58*step(l,uSecS.x*uSecS.z));if(f>in_)red=uSecS.w;in_=max(in_,f);rim=max(rim,step(l,uSecS.x)*smoothstep(.36,.12,abs(an-uSecS.y)*l)+step(an,uSecS.y)*smoothstep(.36,.12,abs(l-uSecS.x)));}\n' +
    'float sf=0.,sr=0.;for(int i=0;i<' + NS + ';i++){vec3 z=uSafe[i];if(z.z<=0.)continue;d=length(vWld.xz-z.xy);sf=max(sf,step(d,z.z));sr=max(sr,smoothstep(.40,.14,abs(d-z.z)));}in_*=1.-sf;rim*=1.-sf;\n' +
    'float pt=.78+.22*sin(uT*14.),hot=smoothstep(.6,1.,in_),fl=nn(vec3(vWld.xz*.75+uT*vec2(.5,.3),uT*.9)),ve=smoothstep(.055,.0,abs(nn(vec3(vWld.xz*1.15,uT*.45)+2.*fl)-.5));diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.004,.03,.13),vec3(.13,.006,.008),red),smoothstep(.0,.40,in_)*(.86+.08*hot));totalEmissiveRadiance+=mix(vec3(.02,.26,1.),vec3(1.,.045,.03),red)*(in_*(.55+.85*fl*fl)+ve*in_*1.7+hot*.35)*pt+mix(vec3(.35,.75,1.),vec3(1.,.30,.18),red)*rim*2.6;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.95,.85),sf*.6);totalEmissiveRadiance+=vec3(.25,1.,.75)*(sr*1.3+sf*.22*pt);}\n' +
    'totalEmissiveRadiance+=vec3(.5,.8,1.)*uFlashP.w*smoothstep(26.,.0,length(vWld-uFlashP.xyz));';
  var SNOWCAP = 'float cap=smoothstep(.40,.72,wn.y+.30*(nn(vWld*1.7)-.5));';

  // ---------------------------------------------------------------- 형상
  // Blender 로 만든 유적과 얼음 (nivalis/arena). 위치 · 법선 · 구석 그늘(occ)이 양자화되어 있다
  var KIT = window.NIVALIS_ARENA, kitB = null, kits = {}; delete window.NIVALIS_ARENA;
  function kit(name) {
    if (kits[name]) return kits[name]; if (!kitB) { var bin = atob(KIT.b), i; kitB = new Uint8Array(bin.length); for (i = 0; i < bin.length; i++) kitB[i] = bin.charCodeAt(i); }
    var m = KIT.m[name], n = m[1], dv = new DataView(kitB.buffer), P = new Float32Array(n * 3), N = new Float32Array(n * 3), O = new Float32Array(n), k, o; for (k = 0; k < n; k++) { o = m[0] + k * 12; for (i = 0; i < 3; i++) { P[k * 3 + i] = dv.getInt16(o + i * 2, true) * m[4]; N[k * 3 + i] = dv.getInt8(o + 8 + i) / 127; } O[k] = dv.getUint8(o + 6) / 255; }
    var g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(P, 3)); g.setAttribute('normal', new T3.BufferAttribute(N, 3)); g.setAttribute('occ', new T3.BufferAttribute(O, 1)); g.setIndex(new T3.BufferAttribute(new Uint16Array(kitB.buffer.slice(m[2], m[2] + m[3] * 2)), 1)); return (kits[name] = g);
  }
  function spike(n) { return kit(n === 5 ? 'crystalC' : n === 7 ? 'crystalB' : 'crystalA'); }      // 결정면으로 깎은 얼음 (높이 1, 가운데가 원점)

  // ---------------------------------------------------------------- 만들기
  var SOLID = [], skyM, key, hemi, rim, sun = new T3.Vector3(-0.78, 0.36, -0.40).normalize(), snowPt, snowU;
  function ground() {
    var rs = [], r = 0, n = LOW ? 120 : 300, i, j, P = [], N = [], I = []; while (r < 760) { rs.push(r); r += r < 78 ? (LOW ? 2 : 1.35) : r < 120 ? (LOW ? 3 : 2) : r * (LOW ? 0.05 : 0.021); }
    for (i = 0; i < rs.length; i++) for (j = 0; j <= n; j++) { var a = j / n * Math.PI * 2 + (i % 2) * Math.PI / n, x = Math.cos(a) * rs[i], z = Math.sin(a) * rs[i], e = Math.max(0.25, rs[i] * 0.012), h = height(x, z); P.push(x, h, z); v.set(h - height(x + e, z), e, h - height(x, z + e)).normalize(); N.push(v.x, v.y, v.z); }
    for (i = 0; i < rs.length - 1; i++) for (j = 0; j < n; j++) { var A = i * (n + 1) + j, B = A + n + 1; if (i % 2) I.push(A, A + 1, B, A + 1, B + 1, B); else I.push(A, B + 1, B, A, A + 1, B + 1); }
    var g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T3.Float32BufferAttribute(N, 3)); g.setIndex(I);
    var m = new T3.Mesh(g, shade(new T3.MeshStandardMaterial({ roughness: 0.85, metalness: 0, envMapIntensity: 0.55 }), 'ground', GCOL, GEM, GROUND)); m.receiveShadow = !LOW; m.frustumCulled = false; scene.add(m);
  }
  function field(g, mat, list, shadow) {                   // list: [x, z, 가라앉음, rx, ry, rz, sx, sy, sz]
    var im = new T3.InstancedMesh(g, mat, list.length); list.forEach(function (t, i) { m4.compose(v.set(t[0], (t[9] === undefined ? height(t[0], t[1]) : t[9]) - t[2], t[1]), q.setFromEuler(eu.set(t[3], t[4], t[5], 'YXZ')), one.set(t[6], t[7], t[8])); im.setMatrixAt(i, m4); });
    im.castShadow = !!shadow && !LOW; im.receiveShadow = !LOW; im.frustumCulled = false; scene.add(im); return im;
  }
  function props() {
    var BUMP = 'float b0=nn(vWld*4.2)+.5*nn(vWld*10.5);vec3 bg=vec3(b0-nn(vWld*4.2+vec3(.3,0,0))-.5*nn(vWld*10.5+vec3(.4,0,0)),b0-nn(vWld*4.2+vec3(0,.3,0))-.5*nn(vWld*10.5+vec3(0,.4,0)),b0-nn(vWld*4.2+vec3(0,0,.3))-.5*nn(vWld*10.5+vec3(0,0,.4)));wn=normalize(wn+bg*.85*(1.-smoothstep(25.,90.,dist)));normal=normalize((viewMatrix*vec4(wn,0.)).xyz);\n';
    var stone = shade(new T3.MeshStandardMaterial({ roughness: 0.9, envMapIntensity: 0.6 }), 'stone', SNOWCAP + 'float sn=nn(vWld*2.3)*.6+nn(vWld*.6)*.4;diffuseColor.rgb=mix(mix(vec3(.055,.068,.090),vec3(.19,.22,.27),sn),vec3(.60,.67,.77),cap);float fz=smoothstep(.56,.78,nn(vWld*vec3(1.1,.22,1.1))+.10*nn(vWld*6.));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.33,.46),fz*.65*(1.-cap));roughnessFactor=mix(mix(.86,.16,fz),.88,cap);',
      // 옛 문자가 얼음 아래에서 희미하게 빛난다
      'float rn=smoothstep(.030,.0,abs(nn(vWld*vec3(1.7,1.1,1.7)+19.)-.5))*smoothstep(.55,.75,nn(vWld*.33+5.))*(1.-cap);totalEmissiveRadiance+=uGlow*rn*(.25+1.6*uIce)*(1.-smoothstep(60.,140.,dist));', BUMP);
    // 얼음: 겉은 하늘을 비추고, 속은 굴절된 하늘과 갈라진 면이 보이며, 해를 등지면 빛이 스며 나온다
    var ICE = 'vec3 vw=normalize(vWld-cameraPosition);float fr=pow(1.-clamp(-dot(vw,wn),0.,1.),4.);vec3 rr=refract(vw,wn,.76);float sheet=0.,bub=0.;for(int i=0;i<3;i++){vec3 q=vWld+rr*(.12+.34*float(i))+vRnd*17.;float a=nn(q*vec3(.9,.42,.9)+1.3*nn(q*.7));sheet+=(smoothstep(.014,.0,abs(a-.5))+.35*smoothstep(.10,.0,abs(a-.5)))*smoothstep(.42,.70,nn(q*.62+7.))*(1.-.27*float(i));bub+=smoothstep(.82,.95,nn(q*9.))*.30;}' +
      'float dn=clamp(nn(vWld*vec3(.55,.28,.55)+vRnd*9.)*1.15-.1,0.,1.);float frost=smoothstep(.62,.95,nn(vWld*3.3)*.6+nn(vWld*11.)*.25+.30*vOcc+.22*(1.-smoothstep(.0,.55,fract(vRnd*7.)+.2)));float sunT=pow(max(dot(vw,uSun),0.),5.)*.9+.10*max(dot(-wn,uSun),0.);' +
      'diffuseColor.rgb=mix(mix(vec3(.006,.032,.060),vec3(.035,.145,.22),dn)+vec3(.30,.42,.50)*(sheet*.26+bub*.18),vec3(.52,.63,.75),max(cap*.92,frost*.55));roughnessFactor=mix(mix(.05,.16,dn),.82,max(cap,frost*.7));',
      ICEM = 'vec3 sk=mix(uHor,uTop,clamp(rr.y*1.4+.15,0.,1.));float op=(1.-cap)*(1.-frost*.55);totalEmissiveRadiance+=sk*vec3(.26,.58,.80)*(.07+.34*dn*dn)*op*(1.-fr)*(1.-.6*vOcc)+uSunC*vec3(.16,.52,.76)*sunT*(.12+.9*sheet+.45*dn*dn)*op*.42+uGlow*(sheet*(.05+.45*uIce)+.10*uIce*(.6+.4*sin(uT*1.6+vRnd*20.)))*op;';
    var ice = shade(new T3.MeshStandardMaterial({ roughness: 0.1, metalness: 0, envMapIntensity: 1.35 }), 'ice', SNOWCAP + ICE, ICEM);
    var steel = shade(new T3.MeshStandardMaterial({ roughness: 0.4, metalness: 0.85, envMapIntensity: 1.1 }), 'steel', SNOWCAP + 'float ru=nn(vWld*5.)*.6+nn(vWld*17.)*.4;diffuseColor.rgb=mix(vec3(.20,.23,.27),vec3(.055,.05,.05),smoothstep(.45,.7,ru));float hf=smoothstep(.45,.75,nn(vWld*2.6)+.35*vOcc);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.50,.62,.75),max(cap,hf*.75));roughnessFactor=mix(mix(.26,.62,ru),.8,max(cap,hf*.75));metalnessFactor*=1.-max(cap,hf*.75);', '', BUMP);
    api.iceMat = ice;
    var sp = [spike(6), spike(7), spike(5)], L = [[], [], []], i, a, r, x, z, s;
    function cluster(x, z, h, n, solid) { for (var k = 0; k < n; k++) { var b = k / n * 6.283 + R(), d = k ? h * 0.10 * (1 + R()) : 0, hh = h * (k ? 0.28 + 0.45 * R() : 1); L[k % 3].push([x + Math.cos(b) * d, z + Math.sin(b) * d, hh * -0.16, Math.sin(b) * (k ? 0.28 + 0.2 * R() : 0.06), 0, -Math.cos(b) * (k ? 0.28 + 0.2 * R() : 0.06), hh * (0.8 + 0.4 * R()), hh, hh * (0.8 + 0.4 * R())]); } if (solid) SOLID.push([x, z, h * 0.17]); }
    // 안쪽: 몸을 숨길 만한 얼음 기둥 몇 무리 · 경계: 높은 빙벽 · 바깥: 거대한 얼음 산
    [[34, 26, 9], [44, -18, 12], [-44, -24, 11], [-12, 48, 8], [16, 56, 10], [-56, 40, 9]].forEach(function (t) { cluster(t[0], t[1], t[2], 7, true); });
    for (i = 0; i < 34; i++) { a = i / 34 * 6.283 + (R() - 0.5) * 0.12; r = 76 + R() * 9; if (Math.abs(Math.atan2(Math.cos(a), -Math.sin(a))) < 0.34) continue; cluster(Math.cos(a) * r, Math.sin(a) * r, 12 + R() * 16, LOW ? 4 : 6, true); }
    for (i = 0; i < 16; i++) { a = i / 16 * 6.283 + R() * 0.3; r = 130 + R() * 60; if (Math.abs(Math.atan2(Math.cos(a), -Math.sin(a))) < 0.4) continue; cluster(Math.cos(a) * r, Math.sin(a) * r, 40 + R() * 45, 4); }
    sp.forEach(function (g, k) { field(g, ice, L[k], true); });
    var RK = []; for (i = 0; i < (LOW ? 130 : 260); i++) { a = R() * 6.283; r = 6 + Math.pow(R(), 0.6) * 82; x = Math.cos(a) * r; z = Math.sin(a) * r; if (lake(x, z) > 0.4 && R() < 0.8) continue; s = 0.14 + Math.pow(R(), 5) * (r > 40 ? 3.4 : 1.1); RK.push([x, z, s * 0.35, R() * 6, R() * 6, R() * 6, s, s * 0.7, s * 1.1]); if (s > 0.9) SOLID.push([x, z, s * 0.95]); }
    field(kit('rockA'), stone, RK.filter(function (t, k) { return k % 2; }), true); field(kit('rockB'), stone, RK.filter(function (t, k) { return !(k % 2); }), true);
    // 얼음 파편이 흩어진 전경
    var IC = []; for (i = 0; i < (LOW ? 90 : 200); i++) { a = R() * 6.283; r = 4 + R() * 66; x = Math.cos(a) * r; z = Math.sin(a) * r; s = 0.25 + R() * R() * 0.9; IC.push([x, z, s * 0.15, (R() - 0.5) * 1.5, R() * 6, (R() - 0.5) * 1.5, s, s, s]); } field(spike(5), ice, IC, false);
    // 앞서 도전했던 이들의 검이 눈밭에 꽂힌 채 얼어 있다
    var SW = [[], [], []]; for (i = 0; i < 27; i++) { a = i * 2.4 + R() * 0.5; r = 15 + 41 * Math.sqrt((i + 0.5) / 27); x = Math.cos(a) * r; z = Math.sin(a) * r; if (lake(x, z) > 0.4 || (Math.abs(x) < 7 && z > 8 && z < 34)) continue; s = 0.85 + R() * 0.75; SW[i % 3].push([x, z, -0.02, (R() - 0.5) * 0.5, R() * 6.283, (R() - 0.5) * 0.5, s, s, s]); SOLID.push([x, z, 0.3 * s]); }
    ['swordA', 'swordB', 'swordC'].forEach(function (n, k) { field(kit(n), steel, SW[k], true); });
    // 유적: 원형으로 늘어선 기둥 · 아치 · 무너진 벽
    var full = [], brk = [], n = 0; for (i = 0; i < 20; i++) { a = i / 20 * 6.283 + 0.12; r = 60 + (i % 2) * 2.2; x = Math.cos(a) * r; z = Math.sin(a) * r; if (lake(x, z) > 0.3) continue; s = 1.15 + R() * 0.2; ((i * 7) % 5 < 2 ? full : brk).push([x, z, 0.5, (R() - 0.5) * 0.08, a, (R() - 0.5) * 0.10, s, s * (0.8 + R() * 0.35), s]); SOLID.push([x, z, 1.9 * s]); }
    brk.push([22, -44, 0.2, Math.PI / 2 - 0.05, 0.7, 0, 1.2, 1, 1.2, height(22, -44) + 1.1], [-24, -50, 0.2, Math.PI / 2 + 0.03, -0.9, 0, 1.25, 1, 1.25, height(-24, -50) + 1.1]); SOLID.push([24.5, -41, 1.6], [28, -37.6, 1.6], [-27.6, -47, 1.6], [-32, -43.5, 1.6]);
    field(kit('columnA'), stone, full, true); field(kit('columnB'), stone, brk, true);
    var AR = [[0, -72, 0.6, 0, 0, 0, 1.7, 1.7, 1.7], [66, 10, 0.6, 0, -1.45, 0.03, 1.1, 1.1, 1.1], [40, 52, 0.6, 0, -2.45, -0.04, 1, 1, 1]]; field(kit('arch'), stone, AR, true); AR.forEach(function (t) { [-1, 1].forEach(function (k) { SOLID.push([t[0] + k * Math.cos(t[4]) * 4.5 * t[6], t[1] - k * Math.sin(t[4]) * 4.5 * t[6], 1.7 * t[6]]); }); });
    var WL = [[-52, -40, 0.4, 0, 0.9, 0, 1.2, 1.2, 1.2], [54, -38, 0.4, 0, -0.95, 0, 1.2, 1.2, 1.2], [58, 34, 0.4, 0, 1.0, 0, 1.1, 1.1, 1.1]]; field(kit('wall'), stone, WL, true); WL.forEach(function (t) { for (var k = -4; k <= 4; k++) SOLID.push([t[0] + Math.cos(t[4]) * k * 2 * t[6], t[1] - Math.sin(t[4]) * k * 2 * t[6], 1.5]); });
    field(kit('castle'), stone, [[0, -330, 6, 0, 0, 0, 1.25, 1.25, 1.25, 26]], false);
    // 4페이즈부터 떠오르는 얼음 조각
    floats = []; for (i = 0; i < 46; i++) { a = R() * 6.283; r = 14 + R() * 62; floats.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: 3 + R() * 24, s: 0.4 + R() * R() * 2.4, p: R() * 6.283 }); } floatM = new T3.InstancedMesh(sp[1], ice, floats.length); floatM.frustumCulled = false; floatM.visible = false; scene.add(floatM);
  }
  var floats, floatM, floatK = 0, floatT = 0;

  function sky() {
    skyM = new T3.ShaderMaterial({ side: T3.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: { uT: U.uT, top: { value: new T3.Color() }, hor: { value: new T3.Color() }, sunC: { value: new T3.Color() }, sunD: { value: sun }, aur: { value: 0 }, cloud: { value: 0.6 }, star: { value: 0.4 } },
      vertexShader: 'varying vec3 p;void main(){p=position;vec4 q=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=q.xyww;}',
      fragmentShader: 'varying vec3 p;uniform float uT,aur,cloud,star;uniform vec3 top,hor,sunC,sunD;' + NOISE + 'void main(){vec3 d=normalize(p);float h=max(d.y,0.);vec3 c=mix(hor,top,pow(smoothstep(0.,.75,h),.62));float s=max(0.,dot(d,sunD));c+=sunC*(pow(s,900.)*7.+pow(s,60.)*.34+pow(s,6.)*.16);' +
        'vec2 q=d.xz/(d.y+.16);float n=nn(vec3(q*.9+uT*.012,uT*.01))*.6+nn(vec3(q*2.3-uT*.02,3.))*.28+nn(vec3(q*5.2,uT*.03))*.12;float cl=smoothstep(.42,.80,n)*smoothstep(.02,.22,d.y)*cloud;c=mix(c,mix(hor*1.12,top*.75,.35)+sunC*.10*pow(s,3.),cl);' +
        'if(star>0.&&d.y>.05){vec3 g=floor(d*210.);float k=step(.9965,nh(g));c+=vec3(.8,.9,1.)*k*star*(1.-cl)*smoothstep(.05,.35,d.y)*(.6+.4*sin(uT*2.+nh(g+3.)*40.));}' +
        // 오로라: 하늘을 가로지르는 두 겹의 빛 장막
        'if(aur>.01&&d.y>.03){float a=atan(d.x,-d.z);vec3 A=vec3(0.);for(int i=0;i<2;i++){float f=float(i);float w=.20+.10*f+.09*sin(a*2.1+uT*.11+f*2.)+.05*sin(a*5.3-uT*.17);float y=d.y-w;float ray=.55+.45*nn(vec3(a*26.+f*9.,uT*.5,0.))*nn(vec3(a*9.,uT*.3,f))*2.;float b=smoothstep(-.015,.03,y)*exp(-max(y,0.)*(4.6-f))*ray;A+=mix(vec3(.12,1.,.62),vec3(.42,.30,1.),clamp(y*2.6+f*.25,0.,1.))*b;}c+=A*aur*.85*(1.-cl*.6);}' +
        'gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}' });
    var m = new T3.Mesh(new T3.SphereGeometry(10, 32, 20), skyM); m.renderOrder = -10; m.frustumCulled = false; scene.add(m);
  }
  function snow() {
    var n = LOW ? 900 : 2600, a = new Float32Array(n * 3), g = new T3.BufferGeometry(); for (var i = 0; i < n * 3; i++) a[i] = R(); g.setAttribute('position', new T3.BufferAttribute(a, 3));
    snowU = { off: { value: new T3.Vector3() }, cp: { value: new T3.Vector3() }, px: { value: 1 }, amt: { value: 1 }, col: { value: new T3.Color(1, 1, 1) } };
    snowPt = new T3.Points(g, new T3.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: snowU, vertexShader: 'uniform vec3 off,cp;uniform float px,amt;varying float a;void main(){vec3 B=vec3(46.,26.,46.);vec3 w=mod(position*B+off*(.65+.7*position.x)-cp,B)-B*.5+cp;w.y+=6.;vec4 m=viewMatrix*vec4(w,1.);gl_Position=projectionMatrix*m;float d=-m.z;gl_PointSize=clamp(px*(.035+.05*position.z)/d,1.,px*.02);a=smoothstep(.4,1.6,d)*(1.-smoothstep(16.,24.,d))*step(position.y,amt)*.85;}',
      fragmentShader: 'varying float a;uniform vec3 col;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;gl_FragColor=vec4(col,a*smoothstep(.5,.12,r));}' })); snowPt.frustumCulled = false; snowPt.renderOrder = 6; scene.add(snowPt);
  }

  // ---------------------------------------------------------------- 분위기 (페이즈별 하늘 · 빛 · 바람)
  var MOOD = [
    { top: 0x071738, hor: 0x3f6c98, key: 0xbcd6ff, ki: 2.6, hemi: 0.20, fog: 0.0042, wx: 1.6, fall: 1.1, aur: 0.10, cloud: 0.55, star: 0.55, glow: 0x5aaae6, ice: 0.05, amt: 0.6, flo: 0 },
    { top: 0x123a63, hor: 0x6f9dbf, key: 0xffe6c4, ki: 3.4, hemi: 0.24, fog: 0.0058, wx: 8.5, fall: 3.2, aur: 0, cloud: 0.95, star: 0, glow: 0x78d7ff, ice: 0.15, amt: 1, flo: 0 },
    { top: 0x171a4c, hor: 0x5f62aa, key: 0xffc9d8, ki: 3.0, hemi: 0.21, fog: 0.0050, wx: 5.0, fall: 2.0, aur: 0.12, cloud: 0.8, star: 0.2, glow: 0xaac8ff, ice: 0.45, amt: 1, flo: 0.35 },
    { top: 0x0b1017, hor: 0x66727d, key: 0xf4f8ff, ki: 3.4, hemi: 0.17, fog: 0.0072, wx: 0, fall: 0, aur: 0, cloud: 0.9, star: 0, glow: 0xe6f4ff, ice: 1, amt: 1, flo: 1 },
    { top: 0x03122f, hor: 0x1c6478, key: 0xb4f4ff, ki: 2.7, hemi: 0.21, fog: 0.0046, wx: 6.0, fall: 1.4, aur: 1, cloud: 0.35, star: 0.9, glow: 0x5effea, ice: 0.8, amt: 1, flo: 0.7 }
  ], DAWN = { top: 0x4a7fb8, hor: 0xd9bfb4, key: 0xffcf98, ki: 3.4, hemi: 0.45, fog: 0.0040, wx: 1, fall: 0.8, aur: 0, cloud: 0.5, star: 0, glow: 0xffd9a8, ice: 0, amt: 0.5, flo: 0 };
  // 후처리의 색: den 공기의 짙기 · sat 채도 · con 대비 · lift 그늘의 색 · gain 밝은 곳의 색
  var LOOK = [{ den: 0.010, sat: 1.06, con: 1.12, lift: [0.000, 0.004, 0.014], gain: [0.97, 1.00, 1.05] }, { den: 0.011, sat: 1.08, con: 1.12, lift: [0.000, 0.004, 0.012], gain: [1.03, 1.00, 0.98] }, { den: 0.012, sat: 1.12, con: 1.14, lift: [0.005, 0.001, 0.016], gain: [1.03, 0.98, 1.04] }, { den: 0.017, sat: 0.62, con: 1.24, lift: [0.002, 0.004, 0.008], gain: [1.00, 1.01, 1.03] }, { den: 0.011, sat: 1.16, con: 1.14, lift: [0.000, 0.006, 0.014], gain: [0.96, 1.03, 1.03] }], LOOK_DAWN = { den: 0.018, sat: 1.12, con: 1.06, lift: [0.008, 0.003, 0.006], gain: [1.07, 1.00, 0.93] };
  MOOD.forEach(function (m, i) { join(m, LOOK[i]); }); join(DAWN, LOOK_DAWN); function join(m, l) { m.den = l.den; m.sat = l.sat; m.con = l.con; m.lift = new T3.Color(l.lift[0], l.lift[1], l.lift[2]); m.gain = new T3.Color(l.gain[0], l.gain[1], l.gain[2]); }
  function conv(m) { ['top', 'hor', 'key', 'glow'].forEach(function (k) { m[k] = lin(m[k]); }); return m; } MOOD.forEach(conv); conv(DAWN);
  function copy(m) { var o = {}; for (var k in m) o[k] = m[k].isColor ? m[k].clone() : m[k]; return o; }
  var M = copy(MOOD[0]), goal = MOOD[0], lift = 0;
  api.mood = function (p, now) { goal = p === 'dawn' ? DAWN : MOOD[p]; if (now) M = copy(goal); if (envs[p === 'dawn' ? 5 : p]) api.env = scene.environment = envs[p === 'dawn' ? 5 : p]; };
  api.lift = function (k) { lift = k; };                   // 회복 중에는 눈이 하늘로 거슬러 오른다

  // ---------------------------------------------------------------- 효과
  var NP = LOW ? 260 : 620, pt, pp, pi = 0, ps = [], ch, chs = [], ci = 0, rings = [], waves = [], spk, sps = [], si = 0, cone, coneK = 0, coneU, tint = new T3.Color(0xff8a3c);
  var BOOST = { value: 0 }, sunV = { value: new T3.Vector3() }, NS_ = LOW ? 90 : 340, sk, skA, sks = [], sq = 0;
  // 불꽃: 날아가는 방향으로 길게 늘어나는 빛. 땅에 닿으면 튄다
  function sparkInit() {
    var g = new T3.InstancedBufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]); skA = { p: new T3.InstancedBufferAttribute(new Float32Array(NS_ * 3), 3), w: new T3.InstancedBufferAttribute(new Float32Array(NS_ * 3), 3), c: new T3.InstancedBufferAttribute(new Float32Array(NS_ * 4), 4) };
    g.setAttribute('ip', skA.p); g.setAttribute('iw', skA.w); g.setAttribute('ic', skA.c); g.instanceCount = NS_; for (var i = 0; i < NS_; i++) sks.push({ t: 1, d: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, c: [1, 1, 1] });
    sk = new T3.Mesh(g, new T3.ShaderMaterial({ transparent: true, depthWrite: false, side: T3.DoubleSide, blending: T3.AdditiveBlending, uniforms: { uB: BOOST }, vertexShader: 'attribute vec3 ip,iw;attribute vec4 ic;varying vec4 c;varying vec2 q;void main(){c=ic;q=position.xy;vec3 a=(viewMatrix*vec4(ip,1.)).xyz,b=(viewMatrix*vec4(ip-iw*.032,1.)).xyz;vec3 s=normalize(cross(b-a,a)+1e-5);float w=max(.012,-a.z*.0011);gl_Position=projectionMatrix*vec4(mix(a,b,q.x)+s*q.y*w,1.);}', fragmentShader: 'varying vec4 c;varying vec2 q;uniform float uB;void main(){float e=(1.-q.x)*(1.-q.y*q.y);gl_FragColor=vec4(mix(c.rgb,vec3(1.),e*e*.5)*(1.+4.*uB),c.a*e);}' })); sk.frustumCulled = false; sk.renderOrder = 7; scene.add(sk);
  }
  // o: { n, v 빠르기, c 색, d 초, dir 방향, up }
  api.sparks = function (p, o) { var n = Math.ceil((o.n || 10) * (LOW ? 0.4 : 1)), dr = o.dir; for (var i = 0; i < n; i++) { var s = sks[sq = (sq + 1) % NS_], x = Math.random() * 2 - 1, y = Math.random() * 2 - 1, z = Math.random() * 2 - 1, l = Math.sqrt(x * x + y * y + z * z) || 1, k = o.v * (0.25 + Math.random() * 0.95) / l; s.t = 0; s.d = (o.d || 0.6) * (0.4 + Math.random() * 0.9); s.x = p.x; s.y = p.y; s.z = p.z; s.vx = x * k + (dr ? dr.x * o.v * 0.8 : 0); s.vy = y * k + (o.up || 0) + (dr ? dr.y * o.v * 0.8 : 0); s.vz = z * k + (dr ? dr.z * o.v * 0.8 : 0); s.c = o.c; } };
  function stepSparks(dt) { var P = skA.p.array, V = skA.w.array, C = skA.c.array; for (var i = 0; i < NS_; i++) { var s = sks[i], j = i * 3; if (s.t >= s.d) { C[i * 4 + 3] = 0; continue; } s.t += dt; var dr = Math.exp(-1.1 * dt); s.vx *= dr; s.vz *= dr; s.vy = s.vy * dr - 13 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; if (s.vy < 0) { var h = height(s.x, s.z) + 0.03; if (s.y < h) { s.y = h; s.vy *= -0.38; s.vx *= 0.6; s.vz *= 0.6; } } P[j] = s.x; P[j + 1] = s.y; P[j + 2] = s.z; V[j] = s.vx; V[j + 1] = s.vy; V[j + 2] = s.vz; var k = s.t / s.d; C[i * 4] = s.c[0]; C[i * 4 + 1] = s.c[1]; C[i * 4 + 2] = s.c[2]; C[i * 4 + 3] = k >= 1 ? 0 : 1 - k * k; } skA.p.needsUpdate = skA.w.needsUpdate = skA.c.needsUpdate = true; }
  function fx() {
    sparkInit();
    var i, g = new T3.BufferGeometry(); pp = { p: new Float32Array(NP * 3), c: new Float32Array(NP * 4), s: new Float32Array(NP) };
    g.setAttribute('position', new T3.BufferAttribute(pp.p, 3)); g.setAttribute('col', new T3.BufferAttribute(pp.c, 4)); g.setAttribute('siz', new T3.BufferAttribute(pp.s, 1));
    pt = new T3.Points(g, new T3.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { px: snowU.px, uT: U.uT, uSunC: U.uSunC, uHor: U.uHor, sv: sunV, uB: BOOST }, vertexShader: 'attribute vec4 col;attribute float siz;uniform float px;varying vec4 c;varying float sd;void main(){sd=fract(position.y*.013+siz*.37);vec4 m=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(px*siz/max(.3,-m.z),px*.55);c=col;c.a*=smoothstep(.5,3.,-m.z);}', fragmentShader: 'varying vec4 c;varying float sd;uniform float uT,uB;uniform vec3 uSunC,uHor,sv;' + NOISE + 'void main(){vec2 p=gl_PointCoord-.5;p.y=-p.y;float r=length(p);if(r>.5)discard;float n=nn(vec3(p*5.+sd*40.,uT*.35))*.62+nn(vec3(p*13.+sd*90.,uT*.6))*.38;float a=smoothstep(.5,.06,r+(n-.42)*.42);' +
      // 색이 뚜렷한 알갱이는 스스로 빛나고, 흰 가루는 해와 하늘의 빛을 받는다
      'float hue=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));vec3 N=normalize(vec3(p*2.2,.75+n*.4));vec3 lit=c.rgb*(uHor*.75+uSunC*(.10+.30*max(dot(N,sv),0.)));gl_FragColor=vec4(mix(lit,c.rgb*(1.+.7*uB),smoothstep(.25,.45,hue)),c.a*a*a*(.6+.6*n));}' }));
    pt.frustumCulled = false; pt.renderOrder = 5; scene.add(pt); for (i = 0; i < NP; i++) ps.push({ t: 1, d: 1 });
    ch = new T3.InstancedMesh(new T3.TetrahedronGeometry(1, 0), api.iceMat, LOW ? 50 : 110); ch.frustumCulled = false; ch.instanceMatrix.setUsage(T3.DynamicDrawUsage); scene.add(ch); for (i = 0; i < ch.count; i++) { chs.push({ t: 1, d: 1, p: new T3.Vector3(), v: new T3.Vector3(), s: 1, r: 0 }); ch.setMatrixAt(i, m4.makeScale(0, 0, 0)); }
    var rg = new T3.CylinderGeometry(1.03, 1, 1, LOW ? 40 : 72, 1, true); for (i = 0; i < 5; i++) { var rm = new T3.Mesh(rg, new T3.ShaderMaterial({ transparent: true, depthWrite: false, side: T3.DoubleSide, blending: T3.AdditiveBlending, uniforms: { a: { value: 0 }, c: { value: new T3.Color(0.6, 0.85, 1) }, uT: U.uT, uB: BOOST }, vertexShader: 'varying vec2 u;varying vec3 w;void main(){u=uv;w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}', fragmentShader: 'varying vec2 u;varying vec3 w;uniform float a,uB;uniform vec3 c;' + NOISE + 'void main(){float n=nn(w*.9)*.6+nn(w*vec3(2.6,1.1,2.6))*.4;float e=pow(1.-u.y,1.6);gl_FragColor=vec4(c*(1.+.7*uB*e*e),a*e*smoothstep(.18,.85,n+.45*(1.-u.y)));}' })); rm.visible = false; rm.frustumCulled = false; rm.renderOrder = 4; scene.add(rm); rings.push({ m: rm, t: 1, d: 1 }); }
    var wg = new T3.BufferGeometry(), wp = [], wu = [], wi = []; for (i = 0; i <= 24; i++) { var an = (i / 24 - 0.5) * 2.1, w = Math.pow(Math.sin(Math.PI * i / 24), 0.8) * 0.30; wp.push(Math.sin(an), 0, -Math.cos(an) + 0.6, Math.sin(an) * (1 - w), 0, -Math.cos(an) * (1 - w) + 0.6); wu.push(i / 24, 0, i / 24, 1); if (i < 24) wi.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); } wg.setAttribute('position', new T3.Float32BufferAttribute(wp, 3)); wg.setAttribute('uv', new T3.Float32BufferAttribute(wu, 2)); wg.setIndex(wi);
    for (i = 0; i < 6; i++) { var wm = new T3.Mesh(wg, new T3.ShaderMaterial({ transparent: true, depthWrite: false, side: T3.DoubleSide, blending: T3.AdditiveBlending, uniforms: { a: { value: 0 }, c: { value: new T3.Color() }, uB: BOOST, uT: U.uT }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform float a,uB,uT;uniform vec3 c;' + NOISE + 'void main(){float e=pow(1.-u.y,1.5),s=nn(vec3(u.x*26.,u.y*3.+uT*9.,uT*3.));gl_FragColor=vec4(mix(c,vec3(1.),e*e*.6)*(.7+1.6*e)*(1.+.9*uB*e),a*(.10+.90*e)*mix(s*1.5,1.,e));}' })); wm.visible = false; wm.frustumCulled = false; wm.renderOrder = 7; scene.add(wm); waves.push({ m: wm, t: 1, d: 1, a: new T3.Vector3(), b: new T3.Vector3() }); }
    spk = new T3.InstancedMesh(spike(6), api.iceMat, 60); spk.frustumCulled = false; spk.castShadow = !LOW; spk.instanceMatrix.setUsage(T3.DynamicDrawUsage); scene.add(spk); for (i = 0; i < 60; i++) { sps.push({ t: 9, d: 1 }); spk.setMatrixAt(i, m4.makeScale(0, 0, 0)); }
    coneU = { a: { value: 0 }, uT: U.uT, uB: BOOST }; cone = new T3.Mesh(new T3.CylinderGeometry(1, 0.10, 1, 28, 12, true), new T3.ShaderMaterial({ transparent: true, depthWrite: false, side: T3.DoubleSide, blending: T3.AdditiveBlending, uniforms: coneU, vertexShader: 'varying vec3 o;varying vec3 n;varying vec3 e;void main(){o=position;n=normalize(normalMatrix*vec3(position.x,0.,position.z));vec4 m=modelViewMatrix*vec4(position,1.);e=normalize(-m.xyz);gl_Position=projectionMatrix*m;}',
      fragmentShader: 'varying vec3 o,n,e;uniform float a,uT,uB;' + NOISE + 'void main(){float y=o.y+.5;float s=nn(vec3(o.x*5.,y*7.-uT*9.,o.z*5.))*.6+nn(vec3(o.x*12.,y*15.-uT*16.,o.z*12.))*.4;float f=pow(abs(dot(n,e)),1.4);float core=pow(f,5.)*(1.-y*.7);gl_FragColor=vec4(mix(vec3(.10,.42,1.),vec3(.75,.95,1.),s)*(1.+.45*uB*(s*s+core)),a*.62*(f*smoothstep(.30,.80,s)*(1.-y*.55)+core*.35));}' })); cone.visible = false; cone.frustumCulled = false; cone.renderOrder = 5; scene.add(cone);
  }
  api.tint = function (c) { tint.set(c); };
  // 부드러운 알갱이. o: {n, v, s, d, c, g, drag, dir, spread, grow}
  api.puff = function (p, o) {
    var n = Math.ceil((o.n || 8) * (LOW ? 0.5 : 1)); for (var i = 0; i < n; i++) { var k = pi = (pi + 1) % NP, a = ps[k], j = k * 3, sp = o.spread === undefined ? 1 : o.spread, vv = (o.v || 4) * (0.4 + Math.random() * 0.8), x = (Math.random() * 2 - 1), y = (Math.random() * 2 - 1), z = (Math.random() * 2 - 1), l = Math.sqrt(x * x + y * y + z * z) || 1, jit = o.jit || 0;
      a.t = 0; a.d = (o.d || 1) * (0.6 + Math.random() * 0.8); a.vx = x / l * vv * sp + (o.dir ? o.dir.x * vv : 0); a.vy = y / l * vv * sp * (o.flat ? 0.25 : 1) + (o.dir ? o.dir.y * vv : 0) + (o.up || 0); a.vz = z / l * vv * sp + (o.dir ? o.dir.z * vv : 0); a.g = o.g || 0; a.drag = o.drag === undefined ? 1.2 : o.drag; a.s = (o.s || 0.5) * (0.5 + Math.random()); a.grow = o.grow || 0; a.a = o.a === undefined ? 0.8 : o.a; a.wind = o.wind || 0;
      pp.p[j] = p.x + x * jit; pp.p[j + 1] = p.y + y * jit * (o.flat ? 0.1 : 1); pp.p[j + 2] = p.z + z * jit; var c = o.c || [0.86, 0.94, 1]; pp.c[k * 4] = c[0]; pp.c[k * 4 + 1] = c[1]; pp.c[k * 4 + 2] = c[2]; }
  };
  api.chunks = function (p, n, sp, size, up) { n = Math.ceil(n * (LOW ? 0.5 : 1)); for (var i = 0; i < n; i++) { var c = chs[ci = (ci + 1) % chs.length]; c.t = 0; c.d = 1.6 + Math.random() * 1.6; c.p.copy(p); c.v.set(Math.random() - 0.5, Math.random() * 0.7 + (up || 0), Math.random() - 0.5).normalize().multiplyScalar(sp * (0.4 + Math.random())); c.s = size * (0.35 + Math.random()); c.r = Math.random() * 6; } };
  api.ring = function (p, r, h, d, a, c, even) { var o = rings.reduce(function (x, y) { return y.t / y.d > x.t / x.d ? y : x; }); o.t = 0; o.d = d; o.r = r; o.h = h; o.a = a || 0.8; o.even = even; o.m.position.set(p.x, p.y, p.z); o.m.visible = true; o.m.material.uniforms.c.value.setRGB.apply(o.m.material.uniforms.c.value, c || [0.6, 0.85, 1]); };
  api.spikes = function (x, z, r, n, h) { v2.set(x, height(x, z) + 0.4, z); api.sparks(v2, { n: 3 + n, v: 9 + h, up: 7, c: [0.45, 0.8, 1], d: 0.7 }); if (h > 2.5) api.light(v2, 0x7cc8ff, 26, 24, 0.45); for (var i = 0; i < n; i++) { var s = sps[si = (si + 1) % sps.length], a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * r; s.x = x + Math.cos(a) * d; s.z = z + Math.sin(a) * d; s.y = height(s.x, s.z); s.t = -d / r * 0.12; s.d = 1.7 + Math.random() * 0.8; s.h = h * (0.5 + Math.random() * 0.8) * (1.15 - 0.5 * d / r); s.rx = Math.sin(a) * 0.4 * d / r; s.rz = -Math.cos(a) * 0.4 * d / r; } };
  // 검기: a 에서 b 로 날아가는 초승달
  api.wave = function (a, b, size, roll, dur, hue) { var o = waves.reduce(function (x, y) { return y.t / y.d > x.t / x.d ? y : x; }); o.t = 0; o.d = dur; o.a.copy(a); o.b.copy(b); o.s = size; o.m.visible = true; o.m.material.uniforms.c.value.copy(hue || tint); o.m.position.copy(a); o.m.lookAt(v.copy(a).multiplyScalar(2).sub(b)); o.m.rotateZ(roll); };
  api.breath = function (from, to, k) {                    // 매 프레임 부른다. k 가 0 이면 꺼진다
    coneK = k; if (k <= 0.01) { cone.visible = false; return; } cone.visible = true; coneU.a.value = 0.85 * k; v.copy(to).sub(from); var l = v.length(), r = Math.max(2.5, l * 0.16); cone.position.copy(from).addScaledVector(v, 0.5); cone.quaternion.setFromUnitVectors(UP, v.normalize()); cone.scale.set(r, l, r);
    api.light(to, 0x6fc4ff, 38 * k, 44, 0.35); if (Math.random() < 0.8) api.sparks(to, { n: 5, v: 16, up: 6, c: [0.35, 0.75, 1], d: 0.8 }); if (Math.random() < 0.7) api.sparks(from, { n: 3, v: l * 1.4, dir: v, c: [0.5, 0.85, 1], d: 0.7 });
    if (Math.random() < 0.9) api.puff(from, { n: 5, v: l * 1.5, dir: v, spread: 0.10, s: 0.9, grow: 4, d: 0.8, a: 0.35, drag: 0.3 }); if (Math.random() < 0.7) api.puff(to, { n: 4, v: 9, s: 1.6, grow: 4, d: 0.9, a: 0.35, up: 2, flat: 1 });
  };
  // 위험 표시. m: { discs [{ x, z, r, i 안쪽 반지름, p 진행, c 붉은색 }] · line { x, z, dx, dz, l, w, p, c } · sec 부채꼴 { x, z, dx, dz, l, h 반각, p, c } · safe [{ x, z, r }] }. null 이면 지운다
  api.marks = function (m) {
    var i, z; U.uZK.value = m ? 1 : 0; if (!m) return;
    for (i = 0; i < NZ; i++) { z = m.discs[i]; U.uZ.value[i].set(z ? z.x : 0, z ? z.z : 0, z ? z.r : 0, z ? z.i || 0 : 0); if (z) U.uZQ.value[i].set(z.p, z.c); } for (i = 0; i < NS; i++) { z = m.safe && m.safe[i]; U.uSafe.value[i].set(z ? z.x : 0, z ? z.z : 0, z ? z.r : 0); }
    z = m.line; if (z) { U.uLine.value.set(z.x, z.z, z.dx, z.dz); U.uLineS.value.set(z.l, z.w, z.p, z.c); } else U.uLineS.value.set(0, 0, 0, 0); z = m.sec; if (z) { U.uSec.value.set(z.x, z.z, z.dx, z.dz); U.uSecS.value.set(z.l, z.h, z.p, z.c); } else U.uSecS.value.set(0, 0, 0, 0);
  };
  var veil = 0, veilTo = 0; api.veil = function (k, now) { veilTo = k; if (now) veil = k; };      // 눈보라가 앞을 가린다 (0~1)
  api.solid = []; api.spike = spike;                       // solid: 공격이 잠깐 세우는 장애물 [x, z, 반지름]
  api.flash = function (p, k) { U.uFlashP.value.set(p.x, p.y, p.z, k); api.light(p, 0x9fd8ff, 24 * k, 46, 0.7); if (k >= 2) api.blow(p, 0.55 * k); };
  // 잠깐 켜지는 빛. 숨결 · 타격 · 폭발이 눈밭과 용을 실제로 비춘다
  var glim = null, glimK = 0, glimT = 0, glimD = 1; api.light = function (p, c, k, far, sec) { if (!glim) return; var left = glimK * (1 - glimT / glimD); k *= 0.07; if (left > k * 1.1) return; glim.position.set(p.x, p.y + 0.6, p.z); glim.color.set(c).convertSRGBToLinear(); glim.distance = far; glimK = k; glimT = 0; glimD = sec; };
  // 화면을 밀어내는 충격파와 순간적인 방사형 흐림 (후처리가 있을 때만 보인다)
  var punch = 0, sp_ = {}; api.blow = function (p, k) { punch = Math.max(punch, Math.min(1.2, k * 0.6)); if (!post) return; api.screen(p, sp_); if (sp_.front) post.shock(sp_.x / W, 1 - sp_.y / H, k); }; api.punch = function (k) { punch = Math.max(punch, k); }; api.film = function (k, d) { dofK = k; dofD = d; }; api.cold = 0; api.sun = sun; api.U = U;
  var post = null, dofK = 0, dofD = 30, envs = [], drift = new T3.Vector3(), amb = new T3.Color(), sunC = new T3.Color();

  function stepFx(dt) {
    stepSparks(dt); var i, a, k, j, c = pp.c, p = pp.p; for (i = 0; i < NP; i++) { a = ps[i]; if (a.t >= a.d) { if (pp.s[i]) { pp.s[i] = 0; c[i * 4 + 3] = 0; } continue; } a.t += dt; k = a.t / a.d; j = i * 3; var dr = Math.exp(-a.drag * dt); a.vx = a.vx * dr + M.wx * a.wind * dt; a.vy = a.vy * dr - a.g * dt; a.vz *= dr; p[j] += a.vx * dt; p[j + 1] += a.vy * dt; p[j + 2] += a.vz * dt; pp.s[i] = a.s + a.grow * k; c[i * 4 + 3] = k >= 1 ? 0 : a.a * Math.min(1, k * 8) * (1 - k) * (1 - k * 0.3); }
    ['position', 'col', 'siz'].forEach(function (n) { pt.geometry.attributes[n].needsUpdate = true; });
    var any = false; chs.forEach(function (o, n) { if (o.t >= o.d) { if (o.on) { o.on = 0; any = true; ch.setMatrixAt(n, m4.makeScale(0, 0, 0)); } return; } o.on = 1; any = true; o.t += dt; o.v.y -= 15 * dt; o.p.addScaledVector(o.v, dt); var y = height(o.p.x, o.p.z) + o.s * 0.3; if (o.p.y < y) { o.p.y = y; o.v.y *= -0.32; o.v.x *= 0.6; o.v.z *= 0.6; } else o.r += dt * 6; var s = o.s * (1 - ss(0.75, 1, o.t / o.d)); ch.setMatrixAt(n, m4.compose(o.p, q.setFromEuler(eu.set(o.r, o.r * 1.3, 0)), one.set(s, s * 1.7, s * 0.8))); }); if (any) ch.instanceMatrix.needsUpdate = true;
    rings.forEach(function (o) { if (o.t >= o.d) { o.m.visible = false; return; } o.t += dt; k = Math.min(1, o.t / o.d); var r = o.r * (o.even ? k : 1 - Math.pow(1 - k, 2.4)) + 0.1; o.m.scale.set(r, o.h * (0.4 + 0.6 * k), r); o.m.material.uniforms.a.value = o.a * (o.even ? 1 - k * k * k : (1 - k) * (1 - k)); });
    waves.forEach(function (o) { if (o.t >= o.d) { o.m.visible = false; return; } o.t += dt; k = Math.min(1, o.t / o.d); o.m.position.lerpVectors(o.a, o.b, k); var s = o.s * (0.22 + 0.98 * k); o.m.scale.set(s, s, s); o.m.material.uniforms.a.value = Math.min(1, k * 4 + 0.2) * (1 - ss(0.80, 1, k)); });
    any = false; sps.forEach(function (o, n) { if (o.t >= o.d) { if (o.on) { o.on = 0; any = true; spk.setMatrixAt(n, m4.makeScale(0, 0, 0)); } return; } o.on = 1; any = true; o.t += dt; if (o.t < 0) return; var g = ss(0, 0.13, o.t) * (1 - ss(o.d - 0.55, o.d, o.t)); spk.setMatrixAt(n, m4.compose(v.set(o.x, o.y - o.h * 0.1, o.z), q.setFromEuler(eu.set(o.rx, o.x, o.rz)), one.set(o.h * 0.8, o.h * g + 0.001, o.h * 0.8))); }); if (any) spk.instanceMatrix.needsUpdate = true;
    floatK += (M.flo - floatK) * Math.min(1, dt); floatM.visible = floatK > 0.02; if (floatM.visible) { floatT += dt * (goal === MOOD[3] ? 0.12 : 1); floats.forEach(function (o, n) { var s = o.s * floatK; floatM.setMatrixAt(n, m4.compose(v.set(o.x, o.y * floatK + Math.sin(floatT * 0.5 + o.p) * 0.7, o.z), q.setFromEuler(eu.set(o.p + floatT * 0.12, o.p * 2, floatT * 0.17)), one.set(s, s * 1.6, s))); }); floatM.instanceMatrix.needsUpdate = true; }
    U.uFlashP.value.w *= Math.exp(-dt * 5);
  }

  // ---------------------------------------------------------------- 진행
  api.init = function () {
    try { rd = new T3.WebGLRenderer({ canvas: cv, antialias: !LOW, powerPreference: 'high-performance' }); } catch (e) { return false; }
    rd.outputEncoding = T3.sRGBEncoding; rd.toneMapping = T3.ACESFilmicToneMapping; rd.toneMappingExposure = 0.95; rd.autoClear = false; rd.info.autoReset = false; if (!LOW) { rd.shadowMap.enabled = true; rd.shadowMap.type = T3.PCFSoftShadowMap; }
    scene = api.scene = new T3.Scene(); cam = api.cam = new T3.PerspectiveCamera(66, 1, 0.12, 900); scene.fog = new T3.FogExp2(0x000000, 0.006); api.rd = rd;
    key = new T3.DirectionalLight(0xffffff, 2); key.position.copy(sun).multiplyScalar(90); scene.add(key, key.target); hemi = new T3.HemisphereLight(0xa8cdf2, 0x40566e, 0.6); scene.add(hemi); rim = new T3.DirectionalLight(0x6fb2ff, 0.42); rim.position.set(60, 26, 55); scene.add(rim); glim = new T3.PointLight(0x9fd8ff, 0, 40, 1.6); scene.add(glim);
    if (!LOW) { key.castShadow = true; key.shadow.mapSize.set(SM, SM); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.07; var c = key.shadow.camera; c.left = c.bottom = -62; c.right = c.top = 62; c.near = 10; c.far = 260; }
    U.uSun.value = sun; sky(); bakeEnv(); ground(); props(); snow(); fx(); api.env = scene.environment = envs[0]; api.ready = true; if (!LOW && window.NVPost && window.NVPost.init(rd)) post = window.NVPost; api.post = post; BOOST.value = post ? 1 : 0; api.size(); return true;
  };
  // 페이즈마다 실제 하늘을 구워 반사와 주변광으로 쓴다
  function bakeEnv() { var pm = new T3.PMREMGenerator(rd), tone = rd.toneMapping, sc = new T3.Scene(), m = scene.children.filter(function (o) { return o.material === skyM; })[0]; rd.toneMapping = T3.NoToneMapping; sc.add(m); MOOD.concat([DAWN]).forEach(function (g) { paint(g); envs.push(pm.fromScene(sc, 0.012, 0.1, 100).texture); }); scene.add(m); rd.toneMapping = tone; pm.dispose(); }
  function paint(g) { var u = skyM.uniforms; u.top.value.copy(g.top); u.hor.value.copy(g.hor); u.sunC.value.copy(g.key).multiplyScalar(g === DAWN ? 0.9 : 0.55); u.aur.value = g.aur; u.cloud.value = g.cloud; u.star.value = 0; }
  api.size = function () { var w = window.innerWidth, h = window.innerHeight, pr = Math.max(0.6, (PF.pr ? PF.pr(LOW ? 1.25 : 1.6) : 1) * scale); if (w === W && h === H && Math.abs(rd.getPixelRatio() - pr) < 0.01) return; W = w; H = h; rd.setPixelRatio(pr); rd.setSize(w, h, false); if (post) post.size(w * pr, h * pr); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  api.height = height;
  api.collide = function (p, r) {                          // 기둥 · 바위 · 전장의 경계 밖으로 밀어낸다
    for (var i = 0; i < SOLID.length; i++) { var s = SOLID[i], dx = p.x - s[0], dz = p.z - s[1], m = s[2] + r, d = dx * dx + dz * dz; if (d < m * m) { d = Math.sqrt(d) || 0.01; p.x = s[0] + dx / d * m; p.z = s[1] + dz / d * m; } }
    for (i = 0; i < api.solid.length; i++) { s = api.solid[i]; dx = p.x - s[0]; dz = p.z - s[1]; m = s[2] + r; d = dx * dx + dz * dz; if (d < m * m) { d = Math.sqrt(d) || 0.01; p.x = s[0] + dx / d * m; p.z = s[1] + dz / d * m; } }
    var l = Math.sqrt(p.x * p.x + p.z * p.z); if (l > api.R) { p.x *= api.R / l; p.z *= api.R / l; }
  };
  var slow = 0, fast = 0, SM = 4096;
  api.update = function (dt, focus) {
    time += dt; U.uT.value = time; api.size(); var k = Math.min(1, dt * 1.1), n;
    for (n in M) { if (M[n].isColor) M[n].lerp(goal[n], k); else M[n] = mix(M[n], goal[n], n === 'wx' || n === 'fall' ? Math.min(1, dt * 1.8) : k); }
    skyM.uniforms.top.value.copy(M.top); skyM.uniforms.hor.value.copy(M.hor); skyM.uniforms.sunC.value.copy(M.key).multiplyScalar(goal === DAWN ? 0.9 : 0.55); skyM.uniforms.aur.value = M.aur; skyM.uniforms.cloud.value = M.cloud; skyM.uniforms.star.value = M.star; scene.fog.color.copy(M.hor); scene.fog.density = M.fog;
    veil += (veilTo - veil) * Math.min(1, dt * 2.4); if (veil > 0.01) { scene.fog.density += 0.062 * veil; scene.fog.color.multiplyScalar(1 - 0.45 * veil); skyM.uniforms.hor.value.copy(scene.fog.color); skyM.uniforms.top.value.lerp(scene.fog.color, veil); skyM.uniforms.sunC.value.multiplyScalar(1 - veil); skyM.uniforms.aur.value *= 1 - veil; skyM.uniforms.star.value *= 1 - veil; }
    key.color.copy(M.key); key.intensity = M.ki; hemi.intensity = M.hemi; U.uGlow.value.copy(M.glow); U.uTop.value.copy(M.top); U.uHor.value.copy(M.hor); U.uSunC.value.copy(M.key).multiplyScalar(M.ki * (1 - 0.8 * veil)); U.uIce.value = M.ice; U.uWind.value.set(M.wx, 0, M.wx * 0.35); snowU.amt.value = M.amt; snowU.cp.value.copy(cam.position); sunV.value.copy(sun).transformDirection(cam.matrixWorldInverse); snowU.col.value.copy(M.hor).lerp(M.key, 0.55).multiplyScalar(post ? 1.5 : 1.1);
    var o = snowU.off.value, gust = 1 + 0.45 * Math.sin(time * 0.6) + 0.25 * Math.sin(time * 1.7); o.x += M.wx * gust * dt; o.z += M.wx * 0.35 * gust * dt; o.y -= (M.fall - lift * 9) * dt; snowU.px.value = H * rd.getPixelRatio() * 0.75;
    if (!LOW) { var st = 124 / SM * 16; key.target.position.set(Math.round(focus.x / st) * st, 0, Math.round(focus.z / st) * st); key.position.copy(sun).multiplyScalar(110).add(key.target.position); }
    if (dt > 0) stepFx(dt); punch *= Math.exp(-dt * 6.5); drift.x += M.wx * dt; drift.z += M.wx * 0.35 * dt; drift.y -= 0.25 * dt; if (post) post.step(dt); if (glim) { glimT = Math.min(glimD, glimT + dt); glim.intensity = glimK * Math.pow(1 - glimT / glimD, 2); }
  };
  // 느린 기기에서는 화면 배율을 조금씩 낮춘다
  api.pace = function (ms) { if (ms > 90) return; slow = slow * 0.97 + ms * 0.03; fast++; if (fast > 90 && slow > 24 && scale > 0.6) { scale = Math.max(0.6, scale - 0.12); fast = 0; } };
  api.render = function (hand) { rd.info.reset(); if (hand) hand.scene.environment = scene.environment;
    if (post) { amb.copy(M.hor).lerp(M.top, 0.35).multiplyScalar(0.40 * (1 - 0.4 * veil)); sunC.copy(M.key).multiplyScalar(M.ki * 0.80 * (1 - veil));
      post.render(scene, cam, hand, { key: key, sun: sun, sunC: sunC, amb: amb, drift: drift, den: M.den * (1 + veil), fog: scene.fog.density, exp: 0.86, bloom: 0.15, sat: M.sat, con: M.con, lift: M.lift, gain: M.gain, punch: punch, cold: api.cold, calm: CALM, dof: CALM ? 0 : dofK, focus: dofD, time: time }); return; }
    rd.clear(); rd.render(scene, cam); if (hand) { rd.clearDepth(); rd.render(hand.scene, hand.cam); } };
  api.screen = function (p, out) { v2.copy(p).project(cam); out = out || {}; out.x = (v2.x * 0.5 + 0.5) * W; out.y = (0.5 - v2.y * 0.5) * H; out.front = v2.z < 1; return out; };
  api.wind = function () { return M.wx; };
})();
