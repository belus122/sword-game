/* nv-dragon.js — 천상의 얼음 용 NIVALIS. Blender 로 만든 모델과 동작(nv-dragon-data.js)을 전장(NVWorld)에 세운다.
 *   NVDragon.load() · update(f, dt, look, heal) · onEvent(hit) · act(동작, 초) · spot(이름) 월드 좌표 · hits() 베이는 몸 · block(p, r) 몸통 충돌
 *   NVDragon.body 에 갈 곳 · 고도 · 자세를 적으면 그리로 헤엄치듯 난다 (무엇을 할지는 nv-battle.js 가 정한다).
 *   움직임은 네 겹이다: ① Blender 동작 재생과 섞기 ② 몸이 머리가 지나간 방향을 늦게 따라옴 · 플레이어 바라보기 ③ 땅에 닿으면 땅을 탐 ④ 갈기 · 깃 · 띠의 용수철
 *   모델 자료는 nivalis/celestial/scripts 의 cel_build.py → cel_export.py → cel_pack.py 가 만든다 (직접 고치지 않는다). 불러오지 못하면 HP 막대만으로 진행한다. */
(function () {
  'use strict';
  var T3 = window.THREE, WD = window.NVWorld, LOW = !!(window.PERF && window.PERF.low);
  var api = window.NVDragon = { ready: false, load: load, update: update, onEvent: onEvent, reset: reset, pace: 0 };
  if (!T3 || !T3.GLTFLoader) return;
  var NN = 8, NS = 28, SEG = 2.8, root, shade = null, B = {}, U, time = 0, lod = -1, lods = [[], [], []], morph = [], v = new T3.Vector3(), v2 = new T3.Vector3(), v3 = new T3.Vector3(), q = new T3.Quaternion(), q2 = new T3.Quaternion(), eu = new T3.Euler();
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ss(a, b, x) { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }
  function near(a, b, dt, r) { return a + (b - a) * (1 - Math.exp(-dt * r)); }
  function wrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

  // ---------------------------------------------------------------- 재질
  U = { uT: { value: 0 }, uGlow: { value: new T3.Color(0x5aaae6) }, uSnow: { value: 1 }, uBreak: { value: 0 }, uIce: { value: 0 }, uCrack: { value: 0 }, uOpen: { value: 0 }, uHeart: { value: 0.3 }, uEdge: { value: 1 }, uFlow: { value: 0 },
    uFlash: { value: 0 }, uHit: { value: new T3.Vector3() }, uHitK: { value: 0 }, uHitC: { value: new T3.Color(0xff7a28) }, uGone: { value: 0 }, uMouth: { value: 0 }, uGray: { value: 0 }, uSunD: { value: new T3.Vector3(0, 1, 0) }, uSunC: { value: new T3.Color(0, 0, 0) }, uHor: { value: new T3.Color(0, 0, 0) } };
  var NOISE = 'float nh(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}\n' +
    'float nn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(nh(i),nh(i+vec3(1,0,0)),f.x),mix(nh(i+vec3(0,1,0)),nh(i+vec3(1,1,0)),f.x),f.y),mix(mix(nh(i+vec3(0,0,1)),nh(i+vec3(1,0,1)),f.x),mix(nh(i+vec3(0,1,1)),nh(i+vec3(1,1,1)),f.x),f.y),f.z);}\n';
  var HEAD = 'uniform float uT,uSnow,uBreak,uIce,uCrack,uOpen,uHeart,uEdge,uFlow,uFlash,uHitK,uGone,uMouth,uGray;uniform vec3 uGlow,uHit,uHitC,uSunD,uSunC,uHor;varying vec3 vObj,vWld;varying vec2 vSd;\n';
  // kind: head · body · belly · leaf · plume · crystal · eye.  uv2 = (난수, 머리에서 꼬리까지의 위치)
  function dress(m, kind, mask) {
    m.onBeforeCompile = function (s) {
      Object.keys(U).forEach(function (k) { s.uniforms[k] = U[k]; }); if (mask) s.uniforms.tMask = { value: mask }; var fin = kind === 'leaf' || kind === 'plume';
      s.vertexShader = HEAD + 'attribute vec2 uv2;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;vSd=uv2;')
        // 깃털 하나하나가 끝으로 갈수록 크게, 저마다 다른 박자로 떨린다
        .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n' + (fin ? 'float fl=uv.y*uv.y*(.10+.16*uFlow);transformed+=vec3(sin(uT*2.1+uv2.x*40.),cos(uT*1.7+uv2.x*57.),sin(uT*2.6+uv2.x*23.))*fl;' : ''))
        .replace('#include <project_vertex>', '#include <project_vertex>\nvWld=(modelMatrix*vec4(transformed,1.)).xyz;');
      var veil = 'vec3 V=normalize(vViewPosition);float fr=pow(1.-abs(dot(normal,V)),3.);\n';
      var snow = 'vec3 wn=inverseTransformDirection(normal,viewMatrix);float sn=0.;if(uSnow>.01)sn=uSnow*smoothstep(.18,.60,wn.y+.45*(nn(vWld*.9)-.5)+.2*(nn(vWld*4.)-.5));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.87,.96),sn);\n';
      var ice = 'float lum=dot(diffuseColor.rgb,vec3(.3,.5,.2));diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.30,.52,.72),vec3(.80,.93,1.),lum*1.3),uIce*.42);\n';
      var crack = 'float ck=0.;if(uCrack>.01){float c1=abs(nn(vObj*1.7+7.)-.5),c2=abs(nn(vObj*4.1+3.)-.5);ck=smoothstep(.035,.0,c1)+.6*smoothstep(.03,.0,c2);}float pul=.75+.25*sin(uT*2.4-vSd.y*30.);\n';
      var THRU = 'vec3 vw=normalize(vWld-cameraPosition);float bk_=max(dot(-wn,uSunD),0.),fw=pow(max(dot(vw,uSunD),0.),3.);vec3 iri=.5+.5*cos(6.2832*(fr*1.1+ty*.45+vSd.x)+vec3(0.,2.1,4.2));totalEmissiveRadiance+=uSunC*vec3(.13,.50,.50)*(bk_*.22+fw*.45)*(.25+.75*ty)*L*(1.-sn)+iri*uHor*fr*.55*(1.-sn);';
      var em = {
        head: 'diffuseColor.rgb*=vec3(.66,.70,.76);\n' + ice + snow + crack + 'totalEmissiveRadiance*=uEdge*(1.-sn);totalEmissiveRadiance+=uGlow*(ck*uCrack*.9*pul*(1.-sn)+fr*(.10+.25*uIce))+uGlow*uMouth*1.6*smoothstep(.02,.30,diffuseColor.r-diffuseColor.g*1.25)*step(vObj.z,24.2);',
        body: 'float L=.5,ty=.6;vec3 mk=texture2D(tMask,vUv).rgb;diffuseColor.rgb*=(.30+.72*mk.r)*(.78+.34*mk.g)*vec3(.62,.74,.74);\n' + ice + snow + crack + 'float back=smoothstep(.5,.0,abs(vUv.x-.5));float band=.45+.55*sin(uT*1.1-vSd.y*46.);totalEmissiveRadiance+=uGlow*((mk.b*back*(.20+.35*band)*uEdge+ck*uCrack*1.3*pul)*(1.-sn)+fr*(.08+.2*uIce));',
        belly: 'diffuseColor.rgb*=vec3(.62,.64,.78);\n' + ice + snow + crack + 'totalEmissiveRadiance+=uGlow*(ck*uCrack*1.0*pul+fr*(.10+.2*uIce)+vUv.y*vUv.y*.05*uEdge);',
        leaf: 'float L=dot(diffuseColor.rgb,vec3(.3,.5,.2)),qx=abs(vUv.x-.5)*2.,ty=vUv.y,barb=.5+.5*sin((ty*34.+qx*13.)*3.1416),rv=fract(vSd.x*7.);vec3 lc=mix(vec3(.012,.050,.070),mix(vec3(.10,.34,.36),vec3(.32,.55,.60),rv*.8),smoothstep(.0,1.,ty*.95+.12*(rv-.5)));lc=mix(lc,lc*vec3(.80,.72,1.45),smoothstep(.25,.95,vSd.y)*.8);diffuseColor.rgb=lc*(.40+1.15*L)*(.80+.30*barb)+vec3(.12,.17,.19)*smoothstep(.09,.0,qx)*(1.-ty*.6);\n' + ice + snow + 'float tip=vUv.y;totalEmissiveRadiance*=uEdge*(.55+.45*sin(uT*1.3-vSd.y*24.+vSd.x*3.))*(1.-sn*.85);totalEmissiveRadiance+=diffuseColor.rgb*(.05+.16*tip)*(1.-sn*.7)+uGlow*fr*(.05+.16*uIce);' + THRU,
        plume: 'float L=.35+dot(diffuseColor.rgb,vec3(.3,.5,.2)),ty=vUv.y;diffuseColor.rgb*=mix(vec3(.12,.36,.50),vec3(.42,.80,.92),ty);\n' + ice + snow + 'totalEmissiveRadiance*=uEdge*(1.05+.35*sin(uT*1.7-vUv.y*5.+vSd.x*20.))*(1.-sn*.8);totalEmissiveRadiance+=diffuseColor.rgb*.22*(1.-sn*.6)+uGlow*fr*(.22+.2*uIce);diffuseColor.a=clamp(mix(.92,.60,vUv.y)+fr*.4+sn,0.,1.);' + THRU,
        crystal: 'float hrt=step(.99,vSd.x),tooth=step(.978,vSd.x)*(1.-hrt),lid=step(.895,vSd.x)*step(vSd.x,.905);\n' + snow + 'float inn=pow(max(0.,dot(normal,V)),2.);diffuseColor.rgb=mix(diffuseColor.rgb*mix(vec3(.30,.62,.74),vec3(.72,1.,1.05),vUv.y),diffuseColor.rgb*vec3(.35,.62,.86),inn*.45*(1.-tooth)*(1.-lid));totalEmissiveRadiance+=(diffuseColor.rgb*(.10+.16*vUv.y)+uGlow*(.30*fr+.05+.18*uIce*vUv.y))*uEdge*(1.-tooth*.8)*(1.-sn*.7)*(1.-lid*.9)+tooth*uGlow*uMouth*.4;' +
          'totalEmissiveRadiance=mix(totalEmissiveRadiance,mix(uGlow,vec3(1.),.10+.5*pow(max(0.,normal.z),6.)+.3*fr)*uHeart*(.30+.5*max(0.,dot(normal,normalize(vec3(-.4,.6,.7))))),hrt);',
        eye: 'vec2 e=(vUv-.5)*2.;float ld=smoothstep(uOpen*.60-.03,uOpen*.60+.03,abs(e.y));totalEmissiveRadiance=mix(diffuseColor.rgb*(.75+.75*smoothstep(.5,.4,length(e))*(.8+uCrack+.8*uIce)),vec3(0.),ld);diffuseColor.rgb=mix(diffuseColor.rgb*.4,mix(vec3(.20,.13,.42),vec3(.8,.87,.96),uSnow*.6),ld);'
      }[kind];
      var fs = HEAD + NOISE + (mask ? 'uniform sampler2D tMask;\n' : '') + s.fragmentShader;
      // 비늘잎과 결정은 난수가 uBreak 보다 작으면 빛나는 가장자리를 남기며 떨어져 나간다
      if (fin || kind === 'crystal') fs = fs.replace('#include <map_fragment>', 'float bk=-1.;if(uBreak>.01){bk=' + (kind === 'crystal' ? '(vSd.x<.89?uBreak*.62:0.)' : 'uBreak*.62') + '*1.05-vSd.x+.10*(nn(vWld*2.5)-.5);if(bk>0.)discard;}\n#include <map_fragment>');
      fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + veil + em + (fin ? 'totalEmissiveRadiance+=uGlow*smoothstep(-.05,.0,bk)*step(.01,uBreak)*1.2;' : '') + '\nfloat hd=length(vWld-uHit);totalEmissiveRadiance+=uHitC*uHitK*pow(smoothstep(3.6,.0,hd),2.)*1.1+vec3(.55,.8,1.)*uFlash;');
      // 최후에는 눈으로 흩어진다
      s.fragmentShader = fs.replace('#include <dithering_fragment>', '#include <dithering_fragment>\nvec3 oc=mix(gl_FragColor.rgb,vec3(dot(gl_FragColor.rgb,vec3(.3,.59,.11))),uGray);' +
        'if(uGone>0.){float g=nn(vWld*1.5+vec3(0.,-uT*.4,0.))*.75+nn(vWld*5.)*.25;float lim=uGone*1.35-.05-.012*vWld.y;if(g<lim)discard;oc+=vec3(.8,.95,1.)*smoothstep(lim+.08,lim,g);}gl_FragColor.rgb=oc;');
    };
    m.customProgramCacheKey = function () { return 'nivalis2-' + kind; }; m.defines.USE_UV = ''; return m;
  }
  function std(o) { return new T3.MeshStandardMaterial(o); }

  // ---------------------------------------------------------------- 불러오기
  function script(src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = function () { s.remove(); ok(); }; s.onerror = function () { s.remove(); no(new Error(src)); }; document.head.appendChild(s); }); }
  function texture(url, srgb, wrapT) { return new Promise(function (ok, no) { new T3.TextureLoader().load(url, function (t) { t.flipY = false; t.anisotropy = LOW ? 2 : 8; if (srgb) t.encoding = T3.sRGBEncoding; if (wrapT) t.wrapS = t.wrapT = T3.RepeatWrapping; ok(t); }, undefined, no); }); }
  function glb(b64) { var bin = atob(b64), a = new Uint8Array(bin.length); for (var i = 0; i < a.length; i++) a[i] = bin.charCodeAt(i); return new Promise(function (ok, no) { new T3.GLTFLoader().parse(a.buffer, '', ok, no); }); }
  function load() {
    if (!WD || !WD.ready || !T3.GLTFLoader) return Promise.reject(new Error('three'));
    return script('js/nivalis/nv-dragon-data.js').then(function () {
      var d = window.NIVALIS_DATA; delete window.NIVALIS_DATA; return Promise.all([glb(d.glb), glb(d.hand), texture(d.headN), texture(d.headC, 1), texture(d.headG, 1), texture(d.bodyN, 0, 1), texture(d.bodyM, 0, 1), texture(d.leafN), texture(d.leafC, 1), texture(d.leafG, 1), texture(d.eyeC, 1)]);
    }).then(function (r) { build(r[0], r); api.ready = true; return r[1].scene; });
  }
  function build(gltf, r) {
    var model = gltf.scene, D2 = T3.DoubleSide, W = 0xffffff, mats = {
      Head: dress(std({ map: r[3], normalMap: r[2], emissive: W, emissiveMap: r[4], roughness: 0.42, metalness: 0.05, envMapIntensity: 0.8 }), 'head'), Body: dress(std({ normalMap: r[5], roughness: 0.45, metalness: 0.06, envMapIntensity: 0.7, vertexColors: true }), 'body', r[6]), Belly: dress(std({ roughness: 0.34, metalness: 0.08, envMapIntensity: 0.8, vertexColors: true }), 'belly'),
      Leaf: dress(std({ map: r[8], normalMap: r[7], emissive: W, emissiveMap: r[9], roughness: 0.36, envMapIntensity: 0.8, side: D2, vertexColors: true }), 'leaf'), Plume: dress(std({ map: r[8], normalMap: r[7], emissive: W, emissiveMap: r[9], roughness: 0.14, envMapIntensity: 1.1, side: D2, vertexColors: true, transparent: true }), 'plume'),
      Crystal: dress(std({ roughness: 0.09, metalness: 0.08, envMapIntensity: 1.25, flatShading: true, vertexColors: true }), 'crystal'), Eye: dress(std({ map: r[10], roughness: 0.10, envMapIntensity: 0.9 }), 'eye') };
    model.traverse(function (o) {
      if (o.isBone) { B[o.name] = { o: o, n: o.name }; return; } if (!o.isMesh) return;
      var n = o.name.split('_L'), l = +n[1]; o.material = mats[o.material.name]; o.frustumCulled = false; o.visible = false; lods[l].push(o); if (o.morphTargetInfluences) morph.push(o); if (!LOW) { o.castShadow = n[0] !== 'Eye' && n[0] !== 'Plume'; o.receiveShadow = n[0] !== 'Eye'; } if (n[0] === 'Plume') o.renderOrder = 2;
    });
    if (WD.U) { U.uSunD.value = WD.sun; U.uSunC = WD.U.uSunC; U.uHor = WD.U.uHor; }
    root = new T3.Group(); root.add(model); root.updateMatrixWorld(true); WD.scene.add(root);
    Object.keys(B).forEach(function (n) {                  // 뼈의 처음 회전과 자리. 이후 회전은 모두 '처음에서 얼마나 돌았나'(d)로 다룬다
      var b = B[n], p = b.o.parent; b.p = b.o.getWorldQuaternion(new T3.Quaternion()); b.pi = b.p.clone().invert(); b.pos = b.o.getWorldPosition(new T3.Vector3()); b.par = p && p.isBone ? B[p.name] : null; b.d = new T3.Quaternion(); b.w = new T3.Vector3(); b.off = b.pos.clone(); if (b.par) b.off.sub(b.par.o.getWorldPosition(v)); b.dir = new T3.Vector3(0, 1, 0).applyQuaternion(b.p); b.base = b.par ? b.par.o.getWorldQuaternion(new T3.Quaternion()) : p.getWorldQuaternion(new T3.Quaternion()); b.bi = b.base.clone().invert();
    });
    for (var i = 0; i < NN; i++) CHN.push(B['n' + i]); CHN.push(B.head); for (i = 0; i < NS; i++) CHS.push(B['s' + i]);
    model.traverse(function (o) {                          // 용수철로 움직이는 뼈: 부모가 먼저 오도록 모델 순서 그대로 모은다
      if (!o.isBone) return; var k = SPR[o.name[0]], b = B[o.name]; if (!k || o.name.length < 2) return; var lv = 0, p = b.par; while (p && SPR[p.n[0]]) { lv++; p = p.par; }
      b.k = k; b.lv = lv; b.cur = b.dir.clone(); b.vel = new T3.Vector3(); b.last = null; b.sd = Math.random() * 6.28; b.sd2 = Math.random() * 6.28; b.out = new T3.Vector3(b.pos.x, b.pos.y, 0).normalize(); b.mane = o.name[0] === 'm' || o.name[0] === 'c'; SP.push(b);
    });
    KEEP = CHN.concat(CHS, [B.jaw]); KEEP.forEach(function (b) { b.mq = b.o.quaternion.clone(); });
    mix = new T3.AnimationMixer(model); gltf.animations.forEach(function (c) { var a = mix.clipAction(c); a.play(); a.setEffectiveWeight(0); A[c.name] = { a: a, w: 0, d: c.duration }; if (c.name !== 'Idle' && c.name !== 'Fly' && c.name !== 'Rest') a.paused = true; });
    if (LOW) {                                             // 그림자를 끈 기기에서는 몸 아래에 옅은 그늘만 둔다
      shade = new T3.Mesh(new T3.PlaneGeometry(1, 1), new T3.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { a: { value: 0.4 } }, vertexShader: 'varying vec2 u;void main(){u=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform float a;void main(){gl_FragColor=vec4(.02,.06,.13,a*smoothstep(.5,.05,length(u)));}' })); shade.rotation.x = -Math.PI / 2; shade.renderOrder = 1; WD.scene.add(shade);
    }
    level(LOW ? 1 : 0); reset(); for (i = 0; i < 30; i++) { move(0.033); pose(0.033); } root.updateMatrixWorld(true);
  }
  // 거울 용: 같은 뼈대를 쓰는 분신 셋. 장면을 축 p 둘레로 돌린 자리에 그리므로 몸짓이 똑같고 뼈 계산이 늘지 않는다. 눈만 푸르다
  var twins = null, twinOn = null;
  function makeTwins() {
    var L = LOW ? 2 : 1, eye = new T3.MeshBasicMaterial({ color: 0x9fe2ff, toneMapped: false }); twins = [];
    [0, 1, 2].forEach(function () { var list = [], m = new T3.Matrix4(); lods[L].forEach(function (o) {
      var t = new T3.SkinnedMesh(o.geometry, /^Eye/.test(o.name) ? eye : o.material); t.bindMode = 'detached'; t.bind(o.skeleton, o.bindMatrix); t.bindMatrixInverse.identity(); t.morphTargetInfluences = o.morphTargetInfluences; t.morphTargetDictionary = o.morphTargetDictionary; t.renderOrder = o.renderOrder; t.frustumCulled = false; t.visible = false;
      t.matrixAutoUpdate = false; t.updateMatrixWorld = function () { this.matrixWorld.copy(m); }; WD.scene.add(t); list.push(t); }); twins.push({ list: list, m: m }); });
  }
  api.mirrors = function (p) {                             // p { x, z } 축. null 이면 거둔다. 돌려주는 것: [{ m 자리 행렬, a 돌린 각 }]
    if (twins) twins.forEach(function (t) { t.list.forEach(function (o) { o.visible = false; }); }); twinOn = null; if (!p) return null; if (!twins) makeTwins();
    twinOn = twins.map(function (t, i) { var g = (i + 1) * Math.PI / 2; t.m.makeRotationY(g).premultiply(new T3.Matrix4().makeTranslation(p.x, 0, p.z)).multiply(new T3.Matrix4().makeTranslation(-p.x, 0, -p.z)); t.list.forEach(function (o) { o.visible = true; }); return { m: t.m, a: g, x: p.x, z: p.z }; }); return twinOn;
  };
  api.unmirror = function (i) { if (twins) twins[i].list.forEach(function (o) { o.visible = false; }); };
  function level(n) { if (twinOn) n = Math.max(n, LOW ? 2 : 1); if (n === lod) return; lod = n; lods.forEach(function (l, i) { l.forEach(function (o) { o.visible = i === n; }); }); }

  // ---------------------------------------------------------------- 자세와 동작
  //   clip 바탕 동작(Idle 은 속도에 따라 Fly 와 섞인다) / at 플레이어를 바라보는 정도 / lift 목 들기 / jaw 입 / open 갈기 펼침 / fly 나는 자세의 비율(없으면 속도로 정한다)
  var CHN = [], CHS = [], KEEP = [], SP = [], A = {}, mix, SPR = { m: [70, 7.5, 0.012], c: [42, 5.5, 0.016], w: [13, 3.6, 0.060], f: [34, 5, 0.020] };        // 되돌리는 힘 · 감쇠 · 공기 저항
  var BASE = { at: 0.9, lift: 0, jaw: 0, open: 0, fly: -1 };
  var POSE = {
    sleep: { clip: 'Rest', at: 0, open: -0.45 }, stir: { clip: 'Rest', at: 0.5, lift: 0.5, open: -0.2 }, wake: {}, stalk: { lift: -0.12 }, fury: { jaw: 0.14, open: 0.35 }, run: { lift: -0.2, jaw: 0.18, open: 0.1 }, zero: { lift: -0.38, open: 0.5, fly: 0.12, jaw: 0.05 },
    fly: { fly: 1, at: 0.45 }, glide: { fly: 1, at: 0.6, jaw: 0.12, open: 0.1 }, flare: { fly: 0.25, open: 0.7, at: 0.7 }, leap: { fly: 0.8, open: 0.4, lift: 0.25, at: 0.5 }, crouch: { lift: -0.4, open: -0.3 }, queen: { open: 0.55, jaw: 0.05, lift: 0.08 }, dead: { clip: 'Defeat', at: 0, open: -0.5 }
  };
  // [동작 이름, 시작 초, 끝 초, 갈기 펼침, 바라보기]. 예고 동작의 끝과 공격 동작의 처음이 같은 동작 안에서 이어진다
  var ACT = {
    roar: ['Roar', 0.25, 3.0, 1.0, 0.35], call: ['Roar', 0.1, 2.5, 0.9, 0.6], inhale: ['Attack', 0, 1.88, -0.3, 1], breath: ['Attack', 1.92, 3.3, 0.65, 0.9], bite: ['Attack', 1.55, 2.6, 0.5, 1], rear: ['Slam', 0, 1.88, 0.35, 0.8], stomp: ['Slam', 1.9, 2.9, 0.8, 0.6],
    coil: ['TailSweep', 0, 1.88, 0.2, 0.9], sweep: ['TailSweep', 1.9, 3.0, 0.4, 0.8], curl: ['Transform', 0, 4.35, -0.75, 0], burst: ['Transform', 4.35, 6.6, 1.15, 0.3], land: ['Landing', 1.42, 3.4, 0.45, 0.6]
  };
  Object.keys(POSE).forEach(function (n) { for (var k in BASE) if (POSE[n][k] === undefined) POSE[n][k] = BASE[k]; });
  var P, flinch, act = '', actT = 0, actD = 1, one = null, oneW = 0, oneT = 0, vel = 0, yawV = 0, climb = 0, gx = 0, gy = 0, flyW = 0, TY = [], TP = [], TR = [], wasAir = false, gust = 0, deadT = 0, lastAct = '';
  var qa = new T3.Quaternion(), qb = new T3.Quaternion(), qy = new T3.Quaternion(), X1 = new T3.Vector3(1, 0, 0), Y1 = new T3.Vector3(0, 1, 0), wind = new T3.Vector3(), g0 = new T3.Vector3();
  // 움직임: base 자세 · goal 갈 곳 {x, z} · alt 고도 · speed · face 바라볼 곳(플레이어)
  var D = api.body = { pos: new T3.Vector3(0, 0, -26), alt: 0, yaw: 0, base: 'sleep', goal: null, high: 0, speed: 0, face: new T3.Vector3(0, 1.7, 30), air: false, spin: 1 };
  function reset() {
    P = { at: 0, lift: 0, jaw: 0, open: -0.45 }; flinch = { x: 0, vx: 0, y: 0, vy: 0 }; act = lastAct = ''; actT = 0; one = null; oneW = 0; vel = yawV = climb = flyW = deadT = 0; wasAir = false; D.pos.set(0, 0, -26); D.alt = 0; D.high = 0; D.yaw = 0.25; D.base = 'sleep'; D.goal = null; D.speed = 0; D.air = false;
    for (var i = 0; i < NS; i++) { TY[i] = D.yaw; TP[i] = TR[i] = 0; } SP.forEach(function (b) { b.last = null; }); for (var n in A) { A[n].w = n === 'Rest' ? 1 : 0; }
    U.uGone.value = 0; U.uFlash.value = 0; U.uHitK.value = 0; U.uBreak.value = 0; U.uIce.value = 0; U.uSnow.value = 1; U.uOpen.value = 0; U.uCrack.value = 0; U.uEdge.value = 0.15;
  }

  api.warp = function (x, z, yaw) { var d = yaw - D.yaw; D.pos.x = x; D.pos.z = z; D.yaw = wrap(yaw); D.goal = null; vel = yawV = 0; for (var i = 0; i < NS; i++) TY[i] = wrap(TY[i] + d); SP.forEach(function (b) { b.last = null; }); };      // 눈보라 속에서 자리를 옮긴다
  function move(dt) {
    var want = D.yaw, dx, dz, dist = 0, sp = 0; if (D.goal) { dx = D.goal.x - D.pos.x; dz = D.goal.z - D.pos.z; dist = Math.sqrt(dx * dx + dz * dz); }
    if (dist > (D.air ? 3 : 1.5)) { want = Math.atan2(dx, dz); var err = Math.abs(wrap(want - D.yaw)); sp = Math.min(D.speed, dist * 1.1 + 1) * (D.air ? 1 - 0.35 * clamp(err / 2) : Math.max(0.12, Math.cos(Math.min(1.5, err)))); } else if (D.face && D.base !== 'sleep' && D.base !== 'stir' && D.base !== 'dead') { want = Math.atan2(D.face.x - D.pos.x, D.face.z - D.pos.z); if (!D.air && Math.abs(wrap(want - D.yaw)) < 0.35) want = D.yaw; }
    vel = near(vel, sp, dt, D.air ? 1.3 : 2.4); var rate = (D.air ? 0.95 + vel * 0.012 : 0.75 + vel * 0.05) * D.spin, e = wrap(want - D.yaw); yawV = near(yawV, Math.max(-rate, Math.min(rate, e * 1.8)), dt, 4); D.yaw = wrap(D.yaw + yawV * dt);
    D.pos.x += Math.sin(D.yaw) * vel * dt; D.pos.z += Math.cos(D.yaw) * vel * dt; var r = Math.sqrt(D.pos.x * D.pos.x + D.pos.z * D.pos.z), lim = D.air ? 66 : 44; if (r > lim) { D.pos.x *= lim / r; D.pos.z *= lim / r; }
    var y0 = D.alt; D.alt = near(D.alt, D.high, dt, D.air ? 1.15 : 5); climb = near(climb, Math.atan2((D.alt - y0) / Math.max(dt, 0.001), vel + 9), dt, 3); api.pace = D.base === 'sleep' || D.base === 'stir' ? 0 : vel + Math.abs(yawV) * 5; D.vel = vel;
    D.pos.y = WD.height(D.pos.x, D.pos.z) * (1 - ss(0, 6, D.alt)) + D.alt;
    // 몸은 머리가 지나간 방향을 마디마다 조금씩 늦게 물려받는다
    var k = 1 - Math.exp(-dt * (4.5 + vel * 0.62)), i; for (i = 0; i < NS; i++) { var up = i ? TY[i - 1] : D.yaw, dd = wrap(up - TY[i]); TY[i] = wrap(TY[i] + dd * k); dd = wrap(up - TY[i]); if (Math.abs(dd) > 0.34) TY[i] = wrap(up - 0.34 * Math.sign(dd)); TP[i] += ((i ? TP[i - 1] : climb) - TP[i]) * k; TR[i] += ((i ? TR[i - 1] : -yawV * Math.min(1, vel / 14) * 0.6) - TR[i]) * k; }
  }
  function play(dt) {                                      // 동작 재생: 바탕 동작끼리 섞고, 한 번짜리 동작을 그 위에 덮는다
    var b = POSE[D.base], n, s = 0, want = { Idle: 0, Fly: 0, Rest: 0, Defeat: 0 }, oneOn = !!act; flyW = near(flyW, b.fly >= 0 ? b.fly : 0.75 * ss(1.5, 11, vel), dt, 2); if (b.clip) want[b.clip] = 1; else { want.Fly = flyW; want.Idle = 1 - flyW; }
    if (act) { var c = ACT[act]; one = c[0]; oneT = c[1] + (c[2] - c[1]) * clamp(1 - actT / actD); } else if (one) oneT = Math.min(A[one].d, oneT + dt);
    oneW = near(oneW, oneOn ? 1 : 0, dt, oneOn ? 9 : 3.2); if (!oneOn && oneW < 0.01) { one = null; oneW = 0; } deadT = D.base === 'dead' ? deadT + dt : 0;
    for (n in A) { var a = A[n], t = want[n] || 0; if (n in want) a.w = near(a.w, t, dt, n === 'Defeat' ? 6 : 2.6); else a.w = near(a.w, n === one ? 1 : 0, dt, 9); if (n in want) s += a.w; }
    for (n in A) { a = A[n]; t = n in want ? a.w / (s || 1) * (1 - oneW) : n === one ? oneW : 0; a.a.enabled = t > 0.002; a.a.setEffectiveWeight(t); if (n === one) a.a.time = oneT; else if (n === 'Defeat') a.a.time = Math.min(a.d - 0.02, deadT + 0.3); }
    A.Fly.a.setEffectiveTimeScale(0.55 + vel * 0.03);
    // 재생기는 값이 바뀐 뼈만 다시 적으므로, 지난 프레임에 덧씌운 회전을 동작의 값으로 되돌려 놓고 진행한다
    KEEP.forEach(function (b) { b.o.quaternion.copy(b.mq); }); mix.update(dt); KEEP.forEach(function (b) { b.mq.copy(b.o.quaternion); });
  }
  function local(b, par) { b.o.quaternion.copy(q2.copy(par).multiply(b.base).invert()).multiply(q.copy(b.d).multiply(b.p)); }        // 돌아간 정도 d 를 부모 기준 회전으로 되돌려 적는다
  function pose(dt) {
    play(dt); var t = time, i, b, k, x, R = B.root, breathe = act === 'breath' || act === 'roar';
    root.position.copy(D.pos); root.rotation.y = D.yaw; qy.setFromAxisAngle(Y1, D.yaw);
    // 시선: 목과 고개가 나누어 플레이어를 쫓는다
    b = B.head; var hx = b.w.x, hy = b.w.y, hz = b.w.z, fx = D.face.x - hx, fz = D.face.z - hz, ty = wrap(Math.atan2(fx, fz) - D.yaw), tp = Math.atan2(hy - D.face.y, Math.sqrt(fx * fx + fz * fz)); if (fx * fx + fz * fz < 30) ty *= 0.3;
    gy = near(gy, Math.max(-1.3, Math.min(1.3, ty)) * P.at, dt, 2.6); gx = near(gx, Math.max(-0.5, Math.min(1.0, tp)) * P.at, dt, 2.6);
    // 목: 동작이 정한 방향에 시선 · 움찔거림 · 상승 각도를 더한다
    R.d.copy(R.o.quaternion); R.d.premultiply(R.base).multiply(R.pi); g0.copy(R.o.position).applyQuaternion(R.base); R.w.copy(g0).applyQuaternion(qy).add(D.pos); var pd = R.d; R.c = R.d;
    for (i = 0; i <= NN; i++) {
      b = CHN[i]; k = (i + 1) / (NN + 1); clipD(b, i ? CHN[i - 1] : R); x = i === NN ? 1 : k * 0.55;
      qb.setFromEuler(eu.set((i === NN ? gx : gx * k * 0.25) - P.lift * Math.sin(k * Math.PI) - climb * 0.6 * (1 - k * 0.6) - flinch.x * 0.16 * k, gy * x + flinch.y * 0.05 * k, flinch.y * 0.05 * k, 'YXZ')); b.d.copy(qb).multiply(b.c); local(b, pd); b.w.copy(b.off).applyQuaternion(q.copy(qy).multiply(pd)).add((i ? CHN[i - 1] : R).w); pd = b.d;
    }
    b = B.jaw; b.o.quaternion.multiply(q.setFromAxisAngle(v.copy(X1).applyQuaternion(b.pi), P.jaw + (breathe ? Math.sin(t * 31) * 0.02 : 0) + Math.abs(flinch.x) * 0.08));
    // 몸: 늦게 따라오는 방향을 더하고, 땅 밑으로 내려가려는 마디는 땅을 타게 한다
    pd = R.d; v2.copy(R.w); for (i = 0; i < NS; i++) {
      b = CHS[i]; clipD(b, i ? CHS[i - 1] : R); qb.setFromEuler(eu.set(-TP[i], wrap(TY[i] - D.yaw), TR[i], 'YXZ')); b.d.copy(qb).multiply(b.c);
      v.copy(b.dir).applyQuaternion(b.d).applyQuaternion(qy); var rr = RAD[i] + 0.1, ex = v2.x + v.x * SEG, ez = v2.z + v.z * SEG, fl = WD.height(ex, ez) + rr, ey = v2.y + v.y * SEG;
      if (ey < fl) { var ny = Math.max(-0.94, Math.min(0.94, (fl - v2.y) / SEG)), hl = Math.sqrt(v.x * v.x + v.z * v.z) || 1, hk = Math.sqrt(1 - ny * ny) / hl; v3.set(v.x * hk, ny, v.z * hk); q.setFromUnitVectors(v, v3); qb.copy(qy).invert().multiply(q).multiply(qy); b.d.premultiply(qb); v.copy(v3); }
      local(b, pd); b.w.copy(v2); v2.addScaledVector(v, SEG); pd = b.d;
    }
    spring(dt); var c = WD.cam ? WD.cam.position.distanceTo(B.n4.w) : 40; level(Math.min(2, (LOW ? 1 : 0) + (c > (LOW ? 85 : 72) + (lod > (LOW ? 1 : 0) ? -5 : 0) ? 1 : 0)));
    if (flyW > 0.5) { gust -= dt; if (gust <= 0) { gust = 1.7; if (api.onflap) api.onflap(); } }
    if (shade) { shade.position.set(D.pos.x - Math.sin(D.yaw) * 8, WD.height(D.pos.x, D.pos.z) + 0.25, D.pos.z - Math.cos(D.yaw) * 8); k = 40 + D.alt; shade.scale.set(k, k, 1); shade.material.uniforms.a.value = 0.40 / (1 + D.alt * 0.06); }
  }
  var RAD = []; (function () { var S = [0, 12, 26, 40, 54, 66, 74, 79], H = [2.05, 2.16, 1.94, 1.56, 1.08, 0.62, 0.27, 0.08]; for (var i = 0; i < NS; i++) { var s = (i + 1) * SEG, j = 0; while (j < 6 && S[j + 1] < s) j++; RAD[i] = H[j] + (H[j + 1] - H[j]) * clamp((s - S[j]) / (S[j + 1] - S[j])); } })();
  function clipD(b, par) { if (!b.c) b.c = new T3.Quaternion(); b.c.copy(par.c || par.d).multiply(b.base).multiply(b.o.quaternion).multiply(b.pi); }          // 동작만 따랐을 때 이 뼈가 돌아간 정도
  function spring(dt) {                                    // 갈기 · 깃 · 띠 · 수염: 뿌리가 움직이면 늦게 따라오고, 달리면 뒤로 눕고, 멈추면 앞으로 쏠렸다 돌아온다
    var h = Math.min(0.033, dt), n = 2, i, j, b, K, op = P.open, t = time; if (h <= 0) return; wind.set(Math.sin(t * 0.31) * 3 + 2, Math.sin(t * 0.7) * 0.8, 2.5 + Math.sin(t * 0.47) * 1.5); U.uFlow.value = near(U.uFlow.value, clamp(vel / 16), dt, 3);
    for (i = 0; i < SP.length; i++) {
      b = SP[i]; K = b.k; var pd = b.par.d; qb.copy(qy).multiply(pd); b.w.copy(b.off).applyQuaternion(qb).add(b.par.w); if (!b.last) { b.last = b.w.clone(); b.cur.copy(b.dir).applyQuaternion(qb); b.vel.set(0, 0, 0); }
      v2.copy(wind).addScaledVector(v.copy(b.w).sub(b.last), -1 / h); b.last.copy(b.w); var sp = v2.length(); if (sp > 26) v2.multiplyScalar(26 / sp);
      v.copy(b.dir); if (b.mane) v.addScaledVector(b.out, op * (b.lv ? 0.15 : 0.42)); v.x += 0.055 * (1 + b.lv) * Math.sin(t * 4.3 + b.sd); v.y += 0.055 * (1 + b.lv) * Math.sin(t * 3.1 + b.sd2); v.normalize().applyQuaternion(qb); var g = K === SPR.w ? 0.26 : 0.03;
      for (j = 0; j < n; j++) {
        var c = b.cur, wd = v2.dot(c), a = K[2] * K[0], hh = h / n; b.vel.x += (K[0] * (v.x - c.x) - K[1] * b.vel.x + a * (v2.x - c.x * wd)) * hh; b.vel.y += (K[0] * (v.y - c.y - g) - K[1] * b.vel.y + a * (v2.y - c.y * wd)) * hh; b.vel.z += (K[0] * (v.z - c.z) - K[1] * b.vel.z + a * (v2.z - c.z * wd)) * hh;
        b.vel.addScaledVector(c, -b.vel.dot(c)); c.addScaledVector(b.vel, hh).normalize();
      }
      v3.copy(b.cur).applyQuaternion(q.copy(qy).invert()); v.copy(b.dir).applyQuaternion(pd); b.d.setFromUnitVectors(v, v3).multiply(pd); local(b, pd);
    }
  }

  // ---------------------------------------------------------------- 진행
  api.act = function (n, sec) { if (n === 'roar' && lastAct === 'curl') n = 'burst'; act = n; actT = actD = sec || 0.01; lastAct = n || lastAct; }; api.acting = function () { return act; };
  function onEvent(e, f) {
    if (!api.ready || e.type !== 'hit') return;
    var big = e.kind === 'burst' ? 1 : e.kind === 'weak' ? 0.55 : e.kind === 'crit' ? 0.32 : 0.13; flinch.vx += big * 9; flinch.vy += (Math.random() - 0.5) * big * 16; U.uHitK.value = Math.min(1.6, 0.5 + big * 1.4); U.uFlash.value = Math.max(U.uFlash.value, big > 0.5 ? 0.30 : 0); if (e.point) U.uHit.value.copy(e.point);
    U.uHitC.value.set(f.frostblade ? 0x49b8ff : 0xff7a28); SP.forEach(function (b) { if (b.mane) { b.vel.x += (Math.random() - 0.5) * big * 14; b.vel.y += (Math.random() - 0.3) * big * 14; } });         // 맞은 충격이 갈기로 퍼진다
  }
  function update(f, dt, L, heal) {
    if (!api.ready) return; time += dt; U.uT.value = time;
    var ph = f.trans > 0 && !f.healing() && f.phase < 4 ? f.phase + 1 : f.phase, el = f.healing() ? f.transMax - f.trans : 0, k, base = POSE[D.base], over;
    if (act) { actT -= dt; if (actT <= 0) act = ''; } if (wasAir && !D.air && D.base !== 'dead' && !act) api.act('land', 1.7); wasAir = D.air; over = act ? ACT[act] : null;
    P.at = near(P.at, over ? over[4] * Math.min(1, base.at + 0.2) : base.at, dt, 3); P.open = near(P.open, over ? over[3] : base.open + (ph === 4 ? 0.15 : 0), dt, over ? 6 : 2); P.lift = near(P.lift, over ? base.lift * 0.3 : base.lift, dt, 2); P.jaw = near(P.jaw, over ? 0 : base.jaw, dt, 4);
    flinch.vx += (-flinch.x * 90 - flinch.vx * 11) * dt; flinch.x += flinch.vx * dt; flinch.vy += (-flinch.y * 70 - flinch.vy * 9) * dt; flinch.y += flinch.vy * dt; if (Math.abs(flinch.x) > 1.4) flinch.x *= 0.8;
    // 페이즈별 겉모습: 눈에 덮임 → 깃이 빛남 → 깃과 결정이 떨어져 나감 → 다시 자란 수정 갑옷 → 심장과 오로라
    var hp = f.hp / f.full(), gone = f.over === 'win', brk = f.healing() ? 0.72 * (1 - ss(1.7, 4.7, el)) : ph === 2 ? 0.25 + 0.47 * clamp((0.75 - hp) / 0.2) : ph === 1 ? 0.10 * clamp((0.9 - hp) / 0.15) : ph === 3 ? 0.10 * clamp((1 - hp) / 0.45) : ph === 4 ? 0.08 + 0.22 * clamp((0.55 - hp) / 0.55) : 0;
    function to(n, x, r) { U[n].value = near(U[n].value, x, dt, r || 2.2); }
    if (gone) goneT += dt; else goneT = 0;
    to('uBreak', brk, 5); to('uSnow', ph === 0 && f.over !== 'lose' ? 0.92 - 0.35 * clamp((1 - hp) / 0.1) : f.over === 'lose' ? 1 : 0, ph === 0 ? 2 : 2.4); to('uIce', f.healing() ? ss(1.7, 4.7, el) : ph === 3 ? 1 : ph === 4 ? 0.45 : 0); to('uCrack', [0, 0.15, 0.9, 0.2, 0.45][ph] + (f.healing() ? 0.8 * heal : 0));
    to('uEdge', f.over === 'lose' ? 0.15 : [0.22, 0.85, 0.75, 1.15, 1.45][ph] + (act === 'roar' || act === 'burst' ? 0.9 : act === 'breath' ? 0.5 : 0) + heal * 1.3 + 0.2 * (L.beat || 0), 4);
    to('uOpen', f.over === 'lose' || goneT > 1.6 ? 0 : ph === 0 ? 0.55 * clamp((0.97 - hp) / 0.05) : f.healing() && el < 4.2 ? 0.25 : 1, 5); to('uGray', L.mono * 0.22, 3); to('uMouth', act === 'inhale' ? 0.7 : act === 'breath' ? 1.6 : act === 'roar' ? 0.8 : 0, 7);
    U.uHeart.value = [0.35, 0.8, 1.2, 0.9, 2.0][ph] * (0.75 + 0.7 * (L.beat || 0)) + heal * 1.6; if (gone) U.uHeart.value *= 1 - ss(0.5, 3, goneT); U.uGone.value = gone ? ss(2.6, 5.6, goneT) : 0;
    U.uFlash.value *= Math.pow(0.01, dt); U.uHitK.value *= Math.pow(0.012, dt); U.uGlow.value.setRGB(L.glow[0] / 255, L.glow[1] / 255, L.glow[2] / 255).convertSRGBToLinear();
    k = clamp(U.uIce.value + (ph === 4 ? 0.35 : 0)); morph.forEach(function (o) { o.morphTargetInfluences[0] = k; });
    move(dt); pose(dt); root.updateMatrixWorld(true);
  }
  var goneT = 0;
  // 몸의 지점 (월드 좌표). 약점 · 타격 · 숨결의 자리를 정한다. wingL · wingR 은 양옆 갈기다
  var SPOT = { head: ['head', 0, 0.4, 2], brow: ['head', 0, 1.15, 1.6], eyeL: ['head', 0.75, 0.5, 2.3], eyeR: ['head', -0.75, 0.5, 2.3], mouth: ['head', 0, -0.75, 6.2], neck: ['n5', 0, 0, 0.6], throat: ['n4', 0, -1.6, 0], heart: ['n1', 0, -2.2, 0], wingL: ['n2', 3, 0.5, -1], wingR: ['n2', -3, 0.5, -1], back: ['s1', 0, 3, 0], footL: ['a2L', 0, 0, 0], footR: ['a2R', 0, 0, 0], tail: ['s19', 0, 0.6, 0], hip: ['s0', 0, 0, 0] };
  function world(n, x, y, z, out) { var b = B[n]; b.o.matrixWorld.decompose(out, q, v2); q.multiply(b.pi); return out.add(v.set(x, y, z).applyQuaternion(q)); }
  api.spot = function (n, out) { var s = SPOT[n]; return world(s[0], s[1], s[2], s[3], out || new T3.Vector3()); };
  // 베이는 몸과 플레이어가 통과하지 못하는 몸: [뼈, x, y, z, 반지름]
  var HIT = [['head', 0, 0.3, 1.2, 1.7], ['head', 0, 0.1, 3.6, 1.2], ['head', 0, 0, 5.6, 0.9]], BL = [['head', 0, 0, 1.5, 1.2], ['head', 0, 0, 4.5, 0.9]];
  for (var hi = 0; hi < NN; hi++) { HIT.push(['n' + hi, 0, 0, 1.1, 2.8 - hi * 0.13]); BL.push(['n' + hi, 0, 0, 1.1, 1.9 - hi * 0.1]); } for (hi = 0; hi < NS; hi++) { HIT.push(['s' + hi, 0, 0, -1.4, Math.max(0.8, RAD[hi] * (hi < 5 ? 1.35 : 1.1))]); BL.push(['s' + hi, 0, 0, -1.4, Math.max(0.3, RAD[hi])]); }
  HIT = HIT.map(function (h) { return { h: h, p: new T3.Vector3(), r: h[4] }; });
  api.hits = function () { HIT.forEach(function (o) { world(o.h[0], o.h[1], o.h[2], o.h[3], o.p); }); return HIT; };
  api.block = function (p, r) { BL.forEach(function (b) { world(b[0], b[1], b[2], b[3], v3); if (v3.y - b[4] > p.y + 1.9) return; var dx = p.x - v3.x, dz = p.z - v3.z, m = b[4] + r, d = Math.sqrt(dx * dx + dz * dz) || 0.01; if (d < m) { p.x = v3.x + dx / d * m; p.z = v3.z + dz / d * m; } }); };
  api.debug = { U: U, POSE: POSE, ACT: ACT, B: B, A: A, lod: function () { return lod; }, level: level };
})();
