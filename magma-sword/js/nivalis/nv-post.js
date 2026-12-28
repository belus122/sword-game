/* nv-post.js — NIVALIS 전장의 HDR 후처리. 전장(NVWorld)이 그린 장면을 받아 화면으로 옮긴다.
 *   NVPost.init(렌더러) → 쓸 수 있으면 true · size(가로, 세로) · render(장면, 카메라, 손, 설정) · shock(화면 자리, 세기)
 *   순서: ① 전장을 HDR(MSAA)로 그림 ② AO ③ 빛줄기와 안개(그림자 지도를 따라가므로 기둥과 용이 빛을 가른다) ④ 합성 · 손
 *         ⑤ 초점 흐림(카메라 연출 때만) ⑥ 번짐 ⑦ 색 보정 · 톤 매핑
 *   저사양에서는 만들지 않는다. 그때는 NVWorld 가 예전처럼 화면에 바로 그린다. */
(function () {
  'use strict';
  var T3 = window.THREE, api = window.NVPost = { ready: false };
  if (!T3) return;
  var rd, W = 0, H = 0, main, handT, half = [], vol = [], hdr, hdr2, down = [], up = [], LV = 6, tri, cam0 = new T3.OrthographicCamera(-1, 1, 1, -1, 0, 1), scn = new T3.Scene(), P = {}, shocks = [], frame = 0;
  var VS = 'varying vec2 u;void main(){u=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
  var DEPTH = 'uniform sampler2D tD;uniform vec2 uNF,uP;float lz(vec2 q){float d=texture2D(tD,q).x;return uNF.x*uNF.y/((uNF.y-uNF.x)*d-uNF.y);}vec3 vp(vec2 q){float z=lz(q);return vec3((q*2.-1.)*uP*-z,z);}float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}\n';

  function target(w, h, o) { var t = new T3.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), Object.assign({ type: T3.HalfFloatType, format: T3.RGBAFormat, minFilter: T3.LinearFilter, magFilter: T3.LinearFilter, depthBuffer: false, stencilBuffer: false }, o)); t.texture.generateMipmaps = false; return t; }
  function pass(fs, un) { return new T3.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 u;\n' + fs, uniforms: un, depthTest: false, depthWrite: false, toneMapped: false, blending: T3.NoBlending }); }
  function draw(m, to) { tri.material = m; rd.setRenderTarget(to || null); rd.render(scn, cam0); }
  function U(v) { return { value: v }; }

  function build() {
    var D = { tD: U(null), uNF: U(new T3.Vector2()), uP: U(new T3.Vector2()) };
    function withD(o) { o.tD = D.tD; o.uNF = D.uNF; o.uP = D.uP; return o; } P.D = D;
    // 틈과 맞닿은 곳의 그늘. 법선은 깊이에서 되살린다. g 에는 거리를 담아 흐리기와 확대에 쓴다
    P.ao = pass(DEPTH + 'uniform vec2 uPx;uniform float uR;void main(){float z0=lz(u);if(z0<-240.){gl_FragColor=vec4(1.,-z0,0.,1.);return;}vec3 p=vp(u);vec3 a=vp(u+vec2(uPx.x,0.))-p,b=p-vp(u-vec2(uPx.x,0.)),c=vp(u+vec2(0.,uPx.y))-p,d=p-vp(u-vec2(0.,uPx.y));vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));' +
      'float sum=0.,rot=ign(gl_FragCoord.xy)*6.2832;for(int k=0;k<2;k++){float R=k==0?uR:uR*.22;vec2 rs=clamp(vec2(R)/(uP*-z0*2.),uPx*3.,vec2(.16));float s=0.;for(int i=0;i<8;i++){float f=(float(i)+.5)/8.,an=rot+f*6.2832*3.+float(k)*1.3;vec2 su=u+vec2(cos(an),sin(an))*f*rs;if(su!=clamp(su,uPx,1.-uPx))continue;vec3 v=vp(su)-p;float q=dot(v,v);s+=max(0.,dot(v,n)+z0*.0012)/(q+.02*R)*step(q,R*R*2.);}sum+=s*R*.115;}' +
      'gl_FragColor=vec4(clamp(1.-sum,0.,1.),-z0,0.,1.);}', withD({ uPx: U(new T3.Vector2()), uR: U(2.4) }));
    // 공기 속의 빛: 카메라에서 나아가며 그림자 지도를 읽는다. 땅에 깔린 안개는 바람에 흐른다
    P.vol = pass('#include <packing>\n' + DEPTH + 'uniform sampler2D tS;uniform mat4 uSM,uCW;uniform vec3 uSun,uSunC,uAmb,uDrift;uniform float uDen,uHasS;\n' +
      'float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}\n' +
      'void main(){vec3 q=vp(u);float dist=length(q);vec3 dir=(uCW*vec4(q/dist,0.)).xyz,o=uCW[3].xyz;float L=min(dist,95.),c=dot(dir,uSun),ph=.040+.30*.49/pow(max(1.51-1.43*c,.02),1.5)*.13+.05*pow(max(c,0.),6.);float T=1.,pt=0.,j=ign(gl_FragCoord.xy);vec3 S=vec3(0.);' +
      'for(int i=0;i<16;i++){float k=(float(i)+j)/16.,t=L*pow(k,1.5),dt=max(t-pt,.02);pt=t;vec3 p=o+dir*t;float n=n3(p*vec3(.075,.16,.075)-uDrift*.075);n=n*.65+.35*n3(p*vec3(.23,.4,.23)-uDrift*.31);float d=uDen*(exp(-max(p.y+.6,0.)*.30)*(.10+2.6*n*n*n*2.)+.05+.14*exp(-max(p.y,0.)*.07));float sh=1.;if(uHasS>.5){vec4 s=uSM*vec4(p,1.);if(all(greaterThan(s.xyz,vec3(0.)))&&all(lessThan(s.xyz,vec3(1.))))sh=step(s.z-.002,unpackRGBAToDepth(texture2D(tS,s.xy)));}' +
      'S+=T*(uSunC*ph*sh+uAmb)*d*dt;T*=exp(-d*dt);}gl_FragColor=vec4(S,T);}', withD({ tS: U(null), uSM: U(new T3.Matrix4()), uCW: U(new T3.Matrix4()), uSun: U(new T3.Vector3(0, 1, 0)), uSunC: U(new T3.Color()), uAmb: U(new T3.Color()), uDrift: U(new T3.Vector3()), uDen: U(0.01), uHasS: U(0) }));
    // 거리가 비슷한 이웃끼리만 섞는 흐리기 (물체의 경계로 번지지 않는다)
    P.blur = pass('uniform sampler2D tA,tZ;uniform vec2 uDir;void main(){float z=texture2D(tZ,u).g;vec4 s=vec4(0.);float w=0.;for(int i=-3;i<=3;i++){vec2 q=u+uDir*float(i);float k=exp(-float(i*i)*.16)*exp(-abs(texture2D(tZ,q).g-z)/(z*.02+.05));s+=texture2D(tA,q)*k;w+=k;}s/=max(w,1e-4);gl_FragColor=s;}', { tA: U(null), tZ: U(null), uDir: U(new T3.Vector2()) });
    // 합성: 그늘 → 안개와 빛줄기 → 1인칭 손
    P.mix = pass(DEPTH + 'uniform sampler2D tC,tA,tV,tH;uniform vec2 uHx;uniform float uHand,uFog,uAoK;void main(){float z=-lz(u);vec3 c=clamp(texture2D(tC,u).rgb,0.,80.);float ao=0.,w=0.;vec4 v=vec4(0.);for(int i=0;i<4;i++){vec2 q=u+(vec2(float(i-i/2*2),float(i/2))-.5)*uHx;vec4 a=texture2D(tA,q);float k=1./(.002+abs(a.g-z)/z);ao+=a.r*k;v+=texture2D(tV,q)*k;w+=k;}ao/=w;v/=w;' +
      'float l=dot(c,vec3(.3,.59,.11));ao=mix(1.,ao,uAoK*exp(-z*uFog)*(1.-smoothstep(1.4,4.,l)));c*=mix(vec3(ao),vec3(1.),vec3(.0,.05,.12)*(1.-ao));c=c*v.a+v.rgb;if(uHand>.5){vec4 h=texture2D(tH,u);c=c*(1.-clamp(h.a,0.,1.))+clamp(h.rgb,0.,60.);}gl_FragColor=vec4(c,1.);}',
      withD({ tC: U(null), tA: U(null), tV: U(null), tH: U(null), uHx: U(new T3.Vector2()), uHand: U(0), uFog: U(0.006), uAoK: U(1) }));
    P.dof = pass(DEPTH + 'uniform sampler2D tC;uniform float uK,uF,uAsp;float coc(float z){return clamp(abs(1./uF-1./z)*uF*1.1-.22,0.,1.);}void main(){float z=-lz(u),c0=coc(z);vec3 s=texture2D(tC,u).rgb;float w=1.;for(int i=0;i<22;i++){float f=sqrt((float(i)+.5)/22.),a=float(i)*2.39996;vec2 o=vec2(cos(a),sin(a)*uAsp)*f*.0085*uK;float zz=-lz(u+o),c=coc(zz);if(zz>z)c=min(c,c0);float k=smoothstep(f-.25,f+.05,c);s+=min(texture2D(tC,u+o).rgb,12.)*k;w+=k;}gl_FragColor=vec4(s/w,1.);}', withD({ tC: U(null), uK: U(0), uF: U(20), uAsp: U(1.7) }));
    P.down = pass('uniform sampler2D tC;uniform vec2 uPx;uniform float uFirst;vec3 g(vec2 o){return min(texture2D(tC,u+o*uPx).rgb,40.);}float k(vec3 c){return uFirst>.5?1./(1.+max(c.r,max(c.g,c.b))):1.;}void main(){vec3 a=g(vec2(-2,2)),b=g(vec2(0,2)),c=g(vec2(2,2)),d=g(vec2(-2,0)),e=g(vec2(0)),f=g(vec2(2,0)),h=g(vec2(-2,-2)),i=g(vec2(0,-2)),j=g(vec2(2,-2)),l=g(vec2(-1,1)),m=g(vec2(1,1)),n=g(vec2(-1,-1)),o=g(vec2(1,-1));' +
      'vec3 A=(l+m+n+o)*.25,B=(a+b+d+e)*.25,C=(b+c+e+f)*.25,E=(d+e+h+i)*.25,F=(e+f+i+j)*.25;float wa=.5*k(A),wb=.125*k(B),wc=.125*k(C),we=.125*k(E),wf=.125*k(F);vec3 r=(A*wa+B*wb+C*wc+E*we+F*wf)/(wa+wb+wc+we+wf);if(uFirst>.5){float l_=max(r.r,max(r.g,r.b));r*=smoothstep(.75,2.2,l_)*.95+.05;}gl_FragColor=vec4(max(r,0.),1.);}', { tC: U(null), uPx: U(new T3.Vector2()), uFirst: U(0) });
    P.up = pass('uniform sampler2D tC,tB;uniform vec2 uPx;uniform float uR;vec3 g(vec2 o){return texture2D(tB,u+o*uPx).rgb;}void main(){vec3 s=g(vec2(0))*4.+(g(vec2(1,0))+g(vec2(-1,0))+g(vec2(0,1))+g(vec2(0,-1)))*2.+g(vec2(1,1))+g(vec2(-1,1))+g(vec2(1,-1))+g(vec2(-1,-1));gl_FragColor=vec4(texture2D(tC,u).rgb+s/16.*uR,1.);}', { tC: U(null), tB: U(null), uPx: U(new T3.Vector2()), uR: U(0.85) });
    // 마무리. uShock: 화면을 밀어내는 충격파 (자리, 반지름, 세기). uPunch: 타격 순간의 방사형 흐림과 색 갈라짐
    P.end = pass('uniform sampler2D tC,tB;uniform float uT,uAsp,uExp,uBloom,uPunch,uSat,uCon,uCalm,uCold;uniform vec3 uLift,uGain;uniform vec4 uShock[3];\n' +
      'vec3 aces(vec3 c){const mat3 A=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777),B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);c=A*c;vec3 a=c*(c+.0245786)-.000090537,b=c*(.983729*c+.4329510)+.238081;return clamp(B*(a/b),0.,1.);}\n' +
      'float hh(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}\nvoid main(){vec2 q=u,m=u-.5;for(int i=0;i<3;i++){vec4 s=uShock[i];if(s.w<=0.)continue;vec2 d=(u-s.xy)*vec2(uAsp,1.);float l=length(d),w=smoothstep(.09,.0,abs(l-s.z));q-=d/max(l,.001)/vec2(uAsp,1.)*w*s.w;}' +
      'float e=dot(m,m);vec3 c;float pk=uPunch*(1.-uCalm);if(pk>.01){c=vec3(0.);for(int i=0;i<8;i++){float f=float(i)/7.;vec2 o=-m*f*.055*pk*smoothstep(.02,.30,e);vec3 t=texture2D(tC,q+o).rgb;c+=t;}c/=8.;vec2 ca=m*e*.020*pk;c.r=mix(c.r,texture2D(tC,q+ca).r,.7);c.b=mix(c.b,texture2D(tC,q-ca).b,.7);}else c=texture2D(tC,q).rgb;' +
      'c+=texture2D(tB,q).rgb*uBloom;c*=uExp;c*=1.-e*.95;float l=dot(c,vec3(.2126,.7152,.0722));c=max(mix(vec3(l),c,uSat),0.);c=pow(c/.18,vec3(uCon))*.18;c=c*uGain+uLift*exp(-l*9.);c=aces(c/.6);c=mix(c,c*vec3(.72,.90,1.12),uCold*smoothstep(.10,.42,e));' +
      'c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));float g=hh(gl_FragCoord.xy+fract(uT)*61.7)-.5;c+=g*(.018*(1.-uCalm*.6)*(1.-l*.4)+.004);gl_FragColor=vec4(c,1.);}',
      { tC: U(null), tB: U(null), uT: U(0), uAsp: U(1), uExp: U(1), uBloom: U(0.1), uPunch: U(0), uSat: U(1), uCon: U(1), uCalm: U(0), uCold: U(0), uLift: U(new T3.Color(0, 0, 0)), uGain: U(new T3.Color(1, 1, 1)), uShock: U([new T3.Vector4(), new T3.Vector4(), new T3.Vector4()]) });
  }

  api.init = function (r) {
    rd = r; if (!rd.capabilities.isWebGL2 || !rd.extensions.get('EXT_color_buffer_float')) return false;
    var g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); tri = new T3.Mesh(g); tri.frustumCulled = false; scn.add(tri);
    build(); api.size(64, 64); rd.setRenderTarget(main); var gl = rd.getContext(), ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; rd.setRenderTarget(null);
    if (!ok) { free(); return false; } api.ready = true; return true;
  };
  function free() { [main, handT, hdr, hdr2].concat(half, vol, down, up).forEach(function (t) { if (t) { if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); } }); half = []; vol = []; down = []; up = []; }
  api.size = function (w, h) {
    w = Math.floor(w); h = Math.floor(h); if (w === W && h === H) return; free(); W = w; H = h; var dt = new T3.DepthTexture(w, h, T3.UnsignedIntType), i, hw = Math.ceil(w / 2), hh = Math.ceil(h / 2), sm = w * h > 3.2e6 ? 2 : 4;
    main = target(w, h, { depthBuffer: true, depthTexture: dt, samples: sm }); handT = target(w, h, { depthBuffer: true, samples: sm }); hdr = target(w, h); hdr2 = target(w, h);
    for (i = 0; i < 2; i++) { half.push(target(hw, hh)); vol.push(target(hw, hh)); } half.push(target(hw, hh)); for (i = 0; i < LV; i++) { hw = Math.max(2, hw); hh = Math.max(2, hh); down.push(target(hw, hh)); up.push(target(hw, hh)); hw = Math.ceil(hw / 2); hh = Math.ceil(hh / 2); }
  };
  // 화면 자리(0~1)에서 퍼지는 충격파
  api.shock = function (x, y, k) { if (shocks.length > 2) shocks.shift(); shocks.push({ x: x, y: y, k: k, t: 0 }); };
  api.step = function (dt) { for (var i = shocks.length - 1; i >= 0; i--) { shocks[i].t += dt; if (shocks[i].t > 0.75) shocks.splice(i, 1); } };

  // o: { key 해 · sun 방향 · sunC · amb · drift · den · fog · exp · bloom · sat · con · lift · gain · punch · cold · calm · dof · focus · time }
  api.render = function (scene, cam, hand, o) {
    var tone = rd.toneMapping, i, m, src, hw = half[0].width, hh = half[0].height, th = Math.tan(cam.fov * Math.PI / 360), smap = o.key.shadow.map; rd.toneMapping = T3.NoToneMapping; frame++;
    rd.setRenderTarget(main); rd.clear(); rd.render(scene, cam);
    if (hand) { rd.setClearColor(0x000000, 0); rd.setRenderTarget(handT); rd.clear(); rd.render(hand.scene, hand.cam); }
    P.D.tD.value = main.depthTexture; P.D.uNF.value.set(cam.near, cam.far); P.D.uP.value.set(th * cam.aspect, th);
    P.ao.uniforms.uPx.value.set(1 / hw, 1 / hh); draw(P.ao, half[0]);
    m = P.vol.uniforms; m.tS.value = smap ? smap.texture : null; m.uHasS.value = smap && o.key.castShadow ? 1 : 0; m.uSM.value.copy(o.key.shadow.matrix); m.uCW.value.copy(cam.matrixWorld); m.uSun.value.copy(o.sun); m.uSunC.value.copy(o.sunC); m.uAmb.value.copy(o.amb); m.uDrift.value.copy(o.drift); m.uDen.value = o.den; draw(P.vol, vol[0]);
    m = P.blur.uniforms; m.tZ.value = half[0].texture; m.tA.value = vol[0].texture; m.uDir.value.set(1 / hw, 0); draw(P.blur, vol[1]); m.tA.value = vol[1].texture; m.uDir.value.set(0, 1 / hh); draw(P.blur, vol[0]);
    m.tA.value = half[0].texture; m.uDir.value.set(1 / hw, 0); draw(P.blur, half[1]); m.tA.value = half[1].texture; m.uDir.value.set(0, 1 / hh); draw(P.blur, half[2]);
    m = P.mix.uniforms; m.tC.value = main.texture; m.tA.value = half[2].texture; m.tV.value = vol[0].texture; m.tH.value = handT.texture; m.uHand.value = hand ? 1 : 0; m.uHx.value.set(1 / hw, 1 / hh); m.uFog.value = o.fog; draw(P.mix, hdr); src = hdr;
    if (o.dof > 0.02) { m = P.dof.uniforms; m.tC.value = hdr.texture; m.uK.value = o.dof; m.uF.value = Math.max(1, o.focus); m.uAsp.value = cam.aspect; draw(P.dof, hdr2); src = hdr2; }
    for (i = 0; i < LV; i++) { m = P.down.uniforms; m.tC.value = i ? down[i - 1].texture : src.texture; m.uPx.value.set(1 / (i ? down[i - 1].width : W), 1 / (i ? down[i - 1].height : H)); m.uFirst.value = i ? 0 : 1; draw(P.down, down[i]); }
    var last = down[LV - 1]; for (i = LV - 2; i >= 0; i--) { m = P.up.uniforms; m.tC.value = down[i].texture; m.tB.value = last.texture; m.uPx.value.set(1 / last.width, 1 / last.height); draw(P.up, up[i]); last = up[i]; }
    m = P.end.uniforms; m.tC.value = src.texture; m.tB.value = last.texture; m.uT.value = o.time; m.uAsp.value = cam.aspect; m.uExp.value = o.exp; m.uBloom.value = o.bloom; m.uPunch.value = Math.min(1.5, o.punch); m.uSat.value = o.sat; m.uCon.value = o.con; m.uLift.value.copy(o.lift); m.uGain.value.copy(o.gain); m.uCalm.value = o.calm ? 1 : 0; m.uCold.value = o.cold;
    for (i = 0; i < 3; i++) { var s = shocks[i], k = s ? s.t / 0.75 : 0; if (s && !o.calm) m.uShock.value[i].set(s.x, s.y, 0.04 + 0.95 * (1 - Math.pow(1 - k, 2)), 0.045 * s.k * (1 - k) * (1 - k)); else m.uShock.value[i].set(0, 0, 0, 0); }
    draw(P.end, null); rd.toneMapping = tone;
  };
  api.debug = { P: P, targets: function () { return { main: main, half: half, vol: vol, hdr: hdr }; } };
})();
