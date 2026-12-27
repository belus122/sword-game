/* nv-dragon.js — 얼음 용 NIVALIS. Blender 로 만든 모델(nv-dragon-data.js)을 전장(NVWorld)에 세우고 뼈를 코드로 움직인다.
 *   NVDragon.load() · update(f, dt, look, heal) · onEvent(hit) · act(동작, 초) · spot(이름) 월드 좌표 · hits() 베이는 몸 · block(p, r) 몸통 충돌
 *   NVDragon.body 에 갈 곳 · 고도 · 자세를 적으면 걷고 난다 (무엇을 할지는 nv-battle.js 가 정한다).
 *   모델 자료는 nivalis/scripts/build.py · hand.py → pack.py 가 만든다 (직접 고치지 않는다). 불러오지 못하면 HP 막대만으로 진행한다. */
(function () {
  'use strict';
  var T3 = window.THREE, WD = window.NVWorld, LOW = !!(window.PERF && window.PERF.low);
  var api = window.NVDragon = { ready: false, load: load, update: update, onEvent: onEvent, reset: reset };
  if (!T3 || !T3.GLTFLoader) return;
  var S = 1.7, FOOT = 11.7, PIV = 7.8, root, tilt, shade = null, B = {}, U, time = 0, v = new T3.Vector3(), v2 = new T3.Vector3(), q = new T3.Quaternion(), q2 = new T3.Quaternion(), eu = new T3.Euler();      // 배율 1.7: 키 약 20m, 날개폭 약 45m
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ss(a, b, x) { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }

  // ---------------------------------------------------------------- 재질
  U = { uT: { value: 0 }, uGlow: { value: new T3.Color(0x5aaae6) }, uSnow: { value: 1 }, uBreak: { value: 0 }, uIce: { value: 0 }, uCrack: { value: 0 }, uOpen: { value: 0 }, uHeart: { value: 0.3 },
    uHorn: { value: 14 }, uFlash: { value: 0 }, uHit: { value: new T3.Vector3() }, uHitK: { value: 0 }, uHitC: { value: new T3.Color(0xff7a28) }, uGone: { value: 0 }, uMouth: { value: 0 }, uGray: { value: 0 } };
  var NOISE = 'float nh(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}\n' +
    'float nn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(nh(i),nh(i+vec3(1,0,0)),f.x),mix(nh(i+vec3(0,1,0)),nh(i+vec3(1,1,0)),f.x),f.y),mix(mix(nh(i+vec3(0,0,1)),nh(i+vec3(1,0,1)),f.x),mix(nh(i+vec3(0,1,1)),nh(i+vec3(1,1,1)),f.x),f.y),f.z);}\n';
  var HEAD = 'uniform float uT,uSnow,uBreak,uIce,uCrack,uOpen,uHeart,uHorn,uFlash,uHitK,uGone,uMouth,uGray;uniform vec3 uGlow,uHit,uHitC;varying vec3 vObj,vWld;varying float vSeed;\n';
  // kind: head · skin · plate · crystal · bone · membrane · eye · heart · tooth
  function dress(m, kind) {
    m.onBeforeCompile = function (s) {
      Object.keys(U).forEach(function (k) { s.uniforms[k] = U[k]; });
      var parts = kind === 'plate' || kind === 'crystal';
      s.vertexShader = HEAD + (parts ? 'attribute vec3 _center;attribute float _seed;\n' : '') + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;vSeed=0.;\n' + (parts ? 'vSeed=_seed;\n' : '') +
        // 비늘: 난수가 uBreak 보다 작으면 튕겨 나가며 사라진다. 뿔: 순번(10~13)이 uHorn 이상이면 부러진다
        (kind === 'plate' ? 'float bk=smoothstep(_seed,_seed+.05,uBreak*1.06);vec3 od=transformed-_center;transformed=_center+od*(1.-bk)*(1.+uIce*.10)+normalize(vec3(_center.x,0.,_center.z-(-1.))+.001)*bk*(1.-bk)*3.;\n' :
          kind === 'crystal' ? 'float hk=_seed>=9.5?smoothstep(uHorn-.02,uHorn+.02,_seed):0.;float gr=_seed<1.5?1.+uIce*(.18+.35*_seed):1.;transformed=_center+(transformed-_center)*(1.-hk)*gr;\n' : ''))
        .replace('#include <project_vertex>', '#include <project_vertex>\nvWld=(modelMatrix*vec4(transformed,1.)).xyz;');
      var fs = HEAD + NOISE + (kind === 'head' ? 'uniform sampler2D tMask;\n' : '') + s.fragmentShader;
      var col = {
        head: 'vec3 mk=texture2D(tMask,vUv).rgb;float cr=smoothstep(.05,.75,mk.g);diffuseColor.rgb=mix(vec3(.055,.12,.20),mix(vec3(.42,.54,.67),vec3(.82,.88,.95),mk.b),cr)*mix(.30,1.,mk.r);float inside=smoothstep(.0,-.10,vObj.y+.27)*smoothstep(.30,.18,abs(vObj.x));',
        plate: 'diffuseColor.rgb=mix(vec3(.34,.47,.62),vec3(.70,.78,.88),fract(vSeed*7.3))*mix(.22,1.08,smoothstep(.0,.8,vUv.x))*mix(.82,1.08,vUv.y)*mix(1.,.78,uIce);',
        skin: 'diffuseColor.rgb=vec3(.045,.10,.17);', bone: 'diffuseColor.rgb=mix(vec3(.55,.66,.77),vec3(.88,.93,.98),nn(vObj*6.));', tooth: 'diffuseColor.rgb=vec3(.93,.95,.93);', crystal: 'diffuseColor.rgb=mix(vec3(.16,.42,.66),vec3(.62,.86,1.),fract(vSeed*3.7));',
        membrane: '', eye: '', heart: ''
      }[kind];
      fs = fs.replace('#include <map_fragment>', '#include <map_fragment>\n' + col);
      if (kind === 'head') fs = fs.replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.72,.30,cr);');
      var veil = 'vec3 V=normalize(vViewPosition);float fr=pow(1.-abs(dot(normal,V)),3.);\n';
      // 위를 보는 면에 쌓인 눈
      var snow = 'vec3 wn=inverseTransformDirection(normal,viewMatrix);float sn=uSnow*smoothstep(.22,.62,wn.y+.35*(nn(vWld*1.5)-.5)+.16*(nn(vWld*6.)-.5));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.96,1.),sn);\n';
      var crack = 'float c1=abs(nn(vObj*3.4+7.)-.5),c2=abs(nn(vObj*7.7+3.)-.5);float ck=smoothstep(.035,.0,c1)+.6*smoothstep(.03,.0,c2);float pul=.75+.25*sin(uT*2.4+vObj.y*1.5);\n';
      var em = {
        head: snow + crack + 'totalEmissiveRadiance+=uGlow*(ck*uCrack*1.6*pul*(1.-sn)+fr*(.14+.4*uIce)+(1.-cr)*uCrack*.30)+uGlow*uMouth*3.*inside;',
        plate: snow + 'totalEmissiveRadiance+=uGlow*(fr*(.16+.55*uIce)+uIce*.03+uCrack*.03)*(1.-sn*.6);',
        skin: crack + 'totalEmissiveRadiance+=uGlow*(ck*uCrack*2.2*pul+uCrack*.10+fr*.2);',
        crystal: 'float up=clamp(length(vObj)*.0+.5+.5*normal.y,0.,1.);totalEmissiveRadiance+=uGlow*(.07+.55*fr+.10*up+.16*uIce+.16*uCrack)*(.85+.15*sin(uT*1.7+vSeed*40.));',
        bone: snow + 'totalEmissiveRadiance+=uGlow*fr*(.25+.4*uIce);', tooth: 'totalEmissiveRadiance+=uGlow*uMouth*.4;',
        heart: 'vec3 hcol=mix(vec3(.03,.42,1.),uGlow,.35);totalEmissiveRadiance=mix(hcol,vec3(1.),.10+.5*pow(max(0.,normal.z),6.)+.3*fr)*uHeart*(.28+.55*max(0.,dot(normal,normalize(vec3(-.4,.6,.7)))));', eye: '', membrane: ''
      }[kind];
      if (kind === 'membrane') em = 'float su=vUv.x,sv=vUv.y;float wob=.30*nn(vec3(su*6.,sv*4.,1.));float r1=abs(fract(su*4.+wob)-.5),r2=abs(fract(su*12.+sv*1.5+wob*2.)-.5);float vein=smoothstep(.045,.0,r1*(.25+sv))+.35*smoothstep(.10,.0,r2)*smoothstep(.25,.8,sv);float edge=smoothstep(.80,1.,sv);' +
        'float back=pow(clamp(dot(-V,normalize((viewMatrix*vec4(-.55,.42,.62,0.)).xyz)),0.,1.),1.5);diffuseColor.rgb=mix(vec3(.03,.09,.17),vec3(.20,.38,.54),.15+.5*nn(vObj*1.6)+edge*.5);totalEmissiveRadiance+=uGlow*(.03+.16*back+vein*(.09+.38*uCrack+.18*uIce)+edge*(.20+.35*uIce)+fr*.10);diffuseColor.a=mix(.80,.97,clamp(vein*.6+edge*.6+fr,0.,1.));';
      if (kind === 'eye') em = 'vec2 e=(vUv-.5)*2.;float lid=smoothstep(uOpen*.62-.03,uOpen*.62+.03,abs(e.y+.04-e.x*.12));e.x+=.32;float ir=length(e);float sl=smoothstep(.055,.015,abs(e.x)*(1.+ir))*smoothstep(.75,.45,abs(e.y));' +
        'vec3 ic=mix(vec3(.10,.75,1.),mix(vec3(.0,.13,.75),vec3(.0,.42,.5),uHeart>1.4?.5:0.),smoothstep(.05,.7,ir))*(1.35+.25*sin(uT*1.3));totalEmissiveRadiance=mix(ic*(1.-sl)*smoothstep(1.35,.7,ir)*(1.+uCrack),vec3(0.),lid);diffuseColor.rgb=mix(vec3(.02,.06,.1),vec3(.42,.52,.62),lid);';
      fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + veil + em + '\nfloat hd=length(vWld-uHit);totalEmissiveRadiance+=uHitC*uHitK*smoothstep(3.2,.0,hd)*1.5+vec3(.55,.8,1.)*uFlash;');
      // 최후에는 눈으로 흩어진다
      fs = fs.replace('#include <dithering_fragment>', '#include <dithering_fragment>\nvec3 oc=mix(gl_FragColor.rgb,vec3(dot(gl_FragColor.rgb,vec3(.3,.59,.11))),uGray);' +
        'if(uGone>0.){float g=nn(vWld*1.5+vec3(0.,-uT*.4,0.))*.75+nn(vWld*5.)*.25;float lim=uGone*1.35-.05-.012*vWld.y;if(g<lim)discard;oc+=vec3(.8,.95,1.)*smoothstep(lim+.08,lim,g);}gl_FragColor.rgb=oc;');
      if (kind === 'head') s.uniforms.tMask = { value: m.userData.mask };
      s.fragmentShader = fs;
    };
    m.customProgramCacheKey = function () { return 'nivalis-' + kind; };
    return m;
  }
  function std(o) { return new T3.MeshStandardMaterial(o); }

  // ---------------------------------------------------------------- 불러오기
  function script(src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = function () { s.remove(); ok(); }; s.onerror = function () { s.remove(); no(new Error(src)); }; document.head.appendChild(s); }); }
  function texture(url) { return new Promise(function (ok, no) { new T3.TextureLoader().load(url, function (t) { t.flipY = false; t.anisotropy = LOW ? 2 : 8; ok(t); }, undefined, no); }); }
  function glb(b64) { var bin = atob(b64), a = new Uint8Array(bin.length); for (var i = 0; i < a.length; i++) a[i] = bin.charCodeAt(i); return new Promise(function (ok, no) { new T3.GLTFLoader().parse(a.buffer, '', function (r) { ok(r.scene); }, no); }); }
  function load() {
    if (!WD || !WD.ready || !T3.GLTFLoader) return Promise.reject(new Error('three'));
    return script('js/nivalis/nv-dragon-data.js').then(function () {
      var d = window.NIVALIS_DATA; delete window.NIVALIS_DATA; return Promise.all([glb(d.glb), texture(d.normal), texture(d.mask), glb(d.hand)]);
    }).then(function (r) { build(r[0], r[1], r[2]); api.ready = true; return r[3]; });
  }
  function build(model, nrm, mask) {
    var hm = std({ normalMap: nrm, metalness: 0.15, roughness: 0.4, envMapIntensity: 0.7 }); hm.normalScale.set(1.15, 1.15); hm.userData.mask = mask; hm.defines.USE_UV = '';
    var mats = { Head: dress(hm, 'head'), Skin: dress(std({ roughness: 0.5, metalness: 0.2 }), 'skin'), Plate: dress(std({ roughness: 0.32, metalness: 0.30, envMapIntensity: 0.7, flatShading: true, side: T3.DoubleSide }), 'plate'), Crystal: dress(std({ roughness: 0.07, metalness: 0.12, flatShading: true, envMapIntensity: 1.2 }), 'crystal'),
      Heart: dress(std({ color: 0x0a2a4a, roughness: 0.1, flatShading: true, envMapIntensity: 0.4 }), 'heart'), Membrane: dress(std({ roughness: 0.42, metalness: 0.1, side: T3.DoubleSide, transparent: true, envMapIntensity: 0.4 }), 'membrane'), Bone: dress(std({ roughness: 0.38, metalness: 0.2, envMapIntensity: 0.6 }), 'bone'), Eye: dress(std({ roughness: 0.12, metalness: 0 }), 'eye'), Tooth: dress(std({ roughness: 0.3, metalness: 0 }), 'tooth') };
    mats.Membrane.defines.USE_UV = ''; mats.Plate.defines.USE_UV = ''; mats.Eye.defines.USE_UV = '';
    model.traverse(function (o) { if (o.isMesh) { o.material = mats[o.material.name] || mats.Bone; o.frustumCulled = false; if (!LOW) { o.castShadow = o.material !== mats.Eye && o.material !== mats.Heart && o.material !== mats.Tooth; o.receiveShadow = o.material !== mats.Eye; } if (o.material === mats.Membrane) o.renderOrder = 2; } });
    root = new T3.Group(); tilt = new T3.Group(); root.add(tilt); tilt.add(model); root.updateMatrixWorld(true);
    model.traverse(function (o) { if (!o.isBone) return; var p = new T3.Quaternion(); o.parent.getWorldQuaternion(p); B[o.name] = { o: o, rest: o.quaternion.clone(), p: p, pi: p.clone().invert(), ri: o.getWorldQuaternion(new T3.Quaternion()).invert() }; });
    root.scale.set(S, S, S); tilt.position.set(0, FOOT - PIV, 0); model.position.set(0, PIV, 7); WD.scene.add(root);
    if (LOW) {                                             // 그림자를 끈 기기에서는 발밑에 옅은 그늘만 둔다
      shade = new T3.Mesh(new T3.PlaneGeometry(1, 1), new T3.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { a: { value: 0.4 } }, vertexShader: 'varying vec2 u;void main(){u=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform float a;void main(){gl_FragColor=vec4(.02,.06,.13,a*smoothstep(.5,.05,length(u)));}' })); shade.rotation.x = -Math.PI / 2; shade.renderOrder = 1; WD.scene.add(shade);
    }
    reset(); move(0.016); pose(0.016); root.updateMatrixWorld(true);
  }

  // ---------------------------------------------------------------- 자세. 각도는 모델 좌표(x 옆 · y 위 · z 앞) 기준이고 + 가 앞으로 숙이는 쪽이다
  //   nb · nm · nt 목의 밑 · 가운데 · 위 / hp 고개 / at 플레이어를 바라보는 정도 / jaw 입 / wing 날개 펼침 / lift 날개 들기 / flat 날개를 눕혀 난다
  //   flap · rate 날갯짓 / pitch 몸통 기울기 / y 몸 높이 / lie · air 다리(엎드림 · 접음) / tp 꼬리 들기 / tc 꼬리 말기
  var BASE = { nb: 0.2, nm: 0.05, nt: 0, hp: 0.12, at: 0.9, jaw: 0, wing: 0.12, lift: 0, flat: 0, flap: 0.05, rate: 1.1, pitch: 0, y: 0, lie: 0, air: 0, tp: 0, tc: 0.03 };
  var POSE = {
    sleep: { nb: 1.75, nm: 0.50, nt: -1.30, hp: 0.06, at: 0, wing: 0, lift: -0.12, flap: 0.02, rate: 0.7, y: -2.1, lie: 1, tp: -0.01, tc: 0.17 },
    stir: { nb: 1.30, nm: 0.20, nt: -0.95, hp: 0.05, at: 0.6, wing: 0.04, lift: -0.08, flap: 0.03, rate: 0.8, y: -2.0, lie: 1, tc: 0.14 },
    wake: { nb: 0.28, wing: 0.30, lift: 0.05, flap: 0.05 }, stalk: { nb: 0.62, nm: 0.12, nt: -0.35, wing: 0.10, lift: 0.02, tp: -0.02 },
    fury: { nb: 0.55, nm: 0.10, nt: -0.25, jaw: 0.16, wing: 0.55, lift: 0.18, flap: 0.10, rate: 2.2, tp: -0.03, tc: 0.05 }, run: { nb: 0.85, nm: 0.12, nt: -0.55, jaw: 0.20, wing: 0.25, lift: 0.10, flap: 0.12, rate: 3, tp: -0.03 },
    zero: { nb: 0.25, nm: 0.10, nt: 0.10, wing: 1, lift: 0.05, flat: 0.72, flap: 0.62, rate: 2.5, pitch: -0.42, air: 1, tp: 0.05 },
    fly: { nb: 0.98, nm: 0.18, nt: -0.72, at: 0.5, wing: 1, lift: -0.12, flat: 1.28, flap: 0.55, rate: 3.1, pitch: -0.04, air: 1, tp: 0 }, glide: { nb: 1.02, nm: 0.18, nt: -0.72, at: 0.6, jaw: 0.1, wing: 1.05, lift: -0.10, flat: 1.30, flap: 0.10, rate: 1.6, pitch: 0.05, air: 1 },
    flare: { nb: 0.4, wing: 1.1, lift: 0.25, flat: 0.62, flap: 0.75, rate: 5, pitch: -0.50, air: 0.45, tp: 0.05 }, leap: { nb: 0.6, nt: -0.3, wing: 1.05, lift: 0.30, flat: 0.9, flap: 0.85, rate: 5, pitch: -0.45, air: 0.7 }, crouch: { nb: 0.6, nt: -0.4, wing: 0.75, lift: 0.55, flap: 0.02, y: -1.2, lie: 0.5 },
    queen: { nb: 0.10, nm: -0.05, nt: 0.05, wing: 1.05, lift: 0.22, flap: 0.10, rate: 1.5, tp: -0.03, tc: 0.04 }, dead: { nb: 1.55, nm: 0.35, nt: -1.2, hp: 0.15, at: 0, wing: 0.55, lift: -0.55, flap: 0, y: -2.3, lie: 1, tc: 0.02 }
  };
  // 동작은 자세 위에 겹치는 일부 값
  var ACT = {
    roar: { nb: -0.02, nm: -0.18, nt: -0.12, hp: -0.42, at: 0.25, jaw: 0.66, wing: 1.1, lift: 0.42 }, inhale: { nb: -0.05, nm: -0.15, nt: 0.05, hp: 0.05, at: 1, jaw: 0.30 }, breath: { nb: 0.75, nm: 0.2, nt: -0.3, hp: 0.02, at: 1, jaw: 0.62 },
    rear: { nb: 0.15, nm: -0.05, hp: 0.25, jaw: 0.4, pitch: -0.55, wing: 0.9, lift: 0.5, hop: 1 }, stomp: { nb: 0.85, nt: -0.4, jaw: 0.5, pitch: 0.12, wing: 1, lift: -0.1 }, curl: { nb: 0.95, nm: 0.4, nt: 0.35, hp: 1.0, at: 0, jaw: 0, wing: 0.55, lift: -0.35, y: -1.4, lie: 0.7 },
    coil: { nb: 0.3, jaw: 0.25, hip: -0.65, tc: 0.16 }, sweep: { nb: 0.5, jaw: 0.4, hip: 0.75, tc: -0.20 }, bite: { nb: 1.3, nm: 0.1, nt: -0.8, jaw: 0.5, at: 1 }, call: { nb: 0.05, nm: -0.1, hp: -0.15, at: 0.5, jaw: 0.45, lift: 0.5 }
  };
  Object.keys(POSE).forEach(function (n) { for (var k in BASE) if (POSE[n][k] === undefined) POSE[n][k] = BASE[k]; POSE[n].hip = 0; POSE[n].hop = 0; });
  var P, flinch, act = '', actT = 0, step = 0, beatW = 0, vel = 0, yawV = 0, bank = 0, gx = 0, gy = 0, gz = 0, Q = new T3.Quaternion(), qa = new T3.Quaternion(), qb = new T3.Quaternion();
  var X1 = new T3.Vector3(1, 0, 0), Y1 = new T3.Vector3(0, 1, 0), Z1 = new T3.Vector3(0, 0, 1);
  // 움직임: base 자세 · goal 갈 곳 {x, z} · alt 고도 · speed · face 바라볼 곳(플레이어)
  var D = api.body = { pos: new T3.Vector3(0, 0, -26), alt: 0, yaw: 0, base: 'sleep', goal: null, high: 0, speed: 0, face: new T3.Vector3(0, 1.7, 30), air: false, spin: 1 };
  function reset() {
    P = JSON.parse(JSON.stringify(POSE.sleep)); flinch = { x: 0, vx: 0, y: 0, vy: 0 }; act = ''; actT = 0; vel = yawV = bank = 0; D.pos.set(0, 0, -26); D.alt = 0; D.high = 0; D.yaw = 0.25; D.base = 'sleep'; D.goal = null; D.speed = 0; D.air = false;
    U.uGone.value = 0; U.uFlash.value = 0; U.uHitK.value = 0; U.uBreak.value = 0; U.uHorn.value = 14; U.uIce.value = 0; U.uSnow.value = 1; U.uOpen.value = 0; U.uCrack.value = 0;
  }
  function set(n, qq) { var b = B[n]; q2.copy(b.pi).multiply(qq).multiply(b.p); b.o.quaternion.copy(q2).multiply(b.rest); }
  function turn(n, x, y, z) { q.setFromEuler(eu.set(x, y, z, 'YXZ')); set(n, q); return q; }                 // 모델 좌표 기준으로 뼈를 돌린다
  function near(a, b, dt, r) { return a + (b - a) * (1 - Math.exp(-dt * r)); }
  function wrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

  function move(dt) {
    var want = D.yaw, dx, dz, dist = 0, sp = 0; if (D.goal) { dx = D.goal.x - D.pos.x; dz = D.goal.z - D.pos.z; dist = Math.sqrt(dx * dx + dz * dz); }
    if (dist > (D.air ? 3 : 1.5)) { want = Math.atan2(dx, dz); var err = Math.abs(wrap(want - D.yaw)); sp = Math.min(D.speed, dist * 1.1 + 1) * (D.air ? 1 - 0.35 * clamp(err / 2) : Math.max(0.12, Math.cos(Math.min(1.5, err)))); } else if (D.face && D.base !== 'sleep' && D.base !== 'stir' && D.base !== 'dead') { want = Math.atan2(D.face.x - D.pos.x, D.face.z - D.pos.z); if (!D.air && Math.abs(wrap(want - D.yaw)) < 0.45) want = D.yaw; }
    vel = near(vel, sp, dt, D.air ? 1.3 : 2.4); var rate = (D.air ? 0.95 + vel * 0.012 : 0.75 + vel * 0.05) * D.spin, e = wrap(want - D.yaw); yawV = near(yawV, Math.max(-rate, Math.min(rate, e * 1.8)), dt, 4); D.yaw = wrap(D.yaw + yawV * dt);
    D.pos.x += Math.sin(D.yaw) * vel * dt; D.pos.z += Math.cos(D.yaw) * vel * dt; var r = Math.sqrt(D.pos.x * D.pos.x + D.pos.z * D.pos.z), lim = D.air ? 66 : 47; if (r > lim) { D.pos.x *= lim / r; D.pos.z *= lim / r; }
    D.alt = near(D.alt, D.high, dt, D.air ? 1.15 : 5); bank = near(bank, D.air ? -yawV * Math.min(1, vel / 14) * 0.75 : 0, dt, 2.5);
    var pace = D.air || D.base === 'sleep' || D.base === 'stir' ? 0 : vel + Math.abs(yawV) * 5; step += dt * (pace > 0.4 ? 1.6 + pace * 0.42 : 0); api.pace = pace; D.vel = vel;
    D.pos.y = WD.height(D.pos.x, D.pos.z) * (1 - ss(0, 6, D.alt)) + D.alt;
  }
  function leg(a, b, c, front, ph, A) {                    // 걸음 · 엎드림 · 비행 때 접기를 섞는다
    var sw = Math.sin(ph) * A, up = Math.max(0, Math.cos(ph)) * A, k = P.lie, f = P.air, n = 1 - Math.max(k, f), hop = P.hop && front ? P.hop : 0;
    if (front) { turn(a, n * (-sw * 0.42 - up * 0.30) + k * 0.5 + f * 0.55 - hop * 0.75, 0, 0); turn(b, n * (up * 0.75) - k * 1.3 + f * 1.0 + hop * 0.9, 0, 0); turn(c, n * (sw * 0.3 + up * 0.2) + k * 0.3 + f * 0.4, 0, 0); }
    else { turn(a, n * (-sw * 0.40 - up * 0.35) - k * 0.55 + f * 1.15 + (P.hop ? 0.5 * P.hop : 0), 0, 0); turn(b, n * (up * 0.55) + k * 0.8 - f * 0.65, 0, 0); turn(c, n * (sw * 0.32 - up * 0.1) - k * 1.0 + f * 0.9, 0, 0); }
  }
  function pose(dt) {
    var t = time, br = Math.sin(t * (P.lie > 0.5 ? 0.85 : 1.2)), slow = Math.sin(t * 0.53), slow2 = Math.sin(t * 0.37 + 1.3), i, s, k, a, ay, A = Math.min(1, api.pace / 7), bob = Math.sin(step * 2) * 0.10 * A;
    beatW += dt * P.rate; var fl = Math.sin(beatW), climb = clamp((D.high - D.alt) / 8), amp = P.flap * (1 + 0.5 * climb); if (P.air > 0.5 && P.flap > 0.3 && fl > 0.6 && !flapped) { flapped = true; if (api.onflap) api.onflap(); } if (fl < 0) flapped = false;
    root.position.set(D.pos.x, D.pos.y + (P.y + br * 0.05 + bob + (P.air > 0.5 ? -Math.cos(beatW) * amp * 0.7 : 0)) * S, D.pos.z); root.rotation.y = D.yaw; tilt.rotation.set(P.pitch - flinch.x * 0.02, 0, bank + Math.sin(step) * 0.025 * A + flinch.y * 0.03, 'YXZ');
    // 시선: 고개와 목이 나누어 플레이어를 쫓는다
    v.set(0, 1, 7).applyAxisAngle(Y1, D.yaw).multiplyScalar(S).add(D.pos); var fx = D.face.x - v.x, fz = D.face.z - v.z, fy = D.face.y - (D.pos.y + (P.lie > 0.5 ? 3 : 15)), ty = wrap(Math.atan2(fx, fz) - D.yaw), tp = Math.atan2(-fy, Math.sqrt(fx * fx + fz * fz));
    gy = near(gy, Math.max(-1.35, Math.min(1.35, ty)) * P.at, dt, 2.6); gx = near(gx, Math.max(-0.7, Math.min(1.15, tp)) * P.at, dt, 2.6); Q.identity();
    for (i = 0; i < 8; i++) {
      k = i / 7; a = i < 3 ? P.nb / 3 : i < 5 ? P.nm / 2 : P.nt / 3; ay = gy * 0.55 / 8 + Math.sin(i * 0.95 + t * 0.5) * 0.045 * (1 - P.lie * 0.7);
      Q.multiply(turn('n' + i, a + br * 0.008 + Math.sin(t * 0.8 - i * 0.55) * 0.014 * (1 - P.lie * 0.7) - flinch.x * 0.05 * (0.4 + k) + Math.sin(step * 2 - i * 0.4) * 0.02 * A, ay, Math.sin(i * 0.8 + slow2) * 0.03 + flinch.y * 0.03));
    }
    qa.setFromEuler(eu.set(P.hp + gx - P.pitch * (P.at > 0.3 ? 0.9 : 0.2) - flinch.x * 0.20 + slow * 0.02, gy, slow2 * 0.05 + flinch.y * 0.12, 'YXZ')); set('head', qb.copy(Q).invert().multiply(qa));
    turn('jaw', P.jaw + (act === 'roar' || act === 'breath' ? Math.sin(t * 31) * 0.02 : 0) + Math.abs(flinch.x) * 0.10, 0, 0);
    for (s = -1; s <= 1; s += 2) {                         // 날개: 눕히기(flat) → 퍼덕임 순서로 곱해야 눕힌 채 위아래로 친다
      var sd = s > 0 ? '_L' : '_R', fo = clamp(1 - P.wing + Math.max(0, Math.cos(beatW)) * 0.22 * clamp(P.flap * 2)), over = Math.max(0, P.wing - 1), up = P.lift + fl * amp + (P.flat > 0.3 ? bank * -s * 0.2 : 0), lag = Math.sin(beatW - 0.75) * amp, lag2 = Math.sin(beatW - 1.35) * amp;
      qa.setFromAxisAngle(Z1, s * up); qb.setFromAxisAngle(X1, P.flat); qa.multiply(qb); qb.setFromEuler(eu.set(0.10 * fo, s * 1.18 * fo, -s * 0.62 * fo + s * over * 0.3, 'YXZ')); set('arm' + sd, qa.multiply(qb));
      turn('fore' + sd, 0, s * (lag * 0.45 + 0.12 * fo), s * (-0.20 * fo)); for (i = 0; i < 4; i++) turn('f' + i + sd, 0, s * (lag2 * 0.42 + (P.flat > 0.3 ? 0.06 * i : 0)), s * [-0.02, 0.62, 1.12, 1.62][i] * fo);
    }
    turn('hip', bob * 0.1, P.hip + Math.sin(step) * 0.05 * A, 0); for (i = 0; i < 8; i++) turn('t' + i, P.tp + Math.sin(t * 0.6 - i * 0.5) * 0.02 - (P.air > 0.5 ? P.pitch * 0.10 + fl * amp * 0.03 : 0), P.tc + P.hip * 0.12 + Math.sin(t * (0.7 + vel * 0.05) - i * 0.6) * (0.05 + 0.05 * A + (P.lie > 0.5 ? -0.04 : 0)) - yawV * 0.10, 0);
    leg('leg_L', 'shin_L', 'foot_L', true, step, A); leg('leg_R', 'shin_R', 'foot_R', true, step + Math.PI, A); leg('thigh_L', 'calf_L', 'paw_L', false, step + Math.PI * 0.85, A); leg('thigh_R', 'calf_R', 'paw_R', false, step - Math.PI * 0.15, A);
    k = Math.floor(step / Math.PI); if (k !== lastStep) { lastStep = k; if (api.pace > 1.5 && api.onstep) api.onstep(); }
    if (shade) { shade.position.set(D.pos.x, WD.height(D.pos.x, D.pos.z) + 0.25, D.pos.z); k = 34 + D.alt; shade.scale.set(k, k, 1); shade.material.uniforms.a.value = 0.45 / (1 + D.alt * 0.06); }
  }
  var flapped = false, lastStep = 0;

  // ---------------------------------------------------------------- 진행
  api.act = function (n, sec) { act = n; actT = sec; }; api.acting = function () { return act; };
  function onEvent(e, f) {
    if (!api.ready || e.type !== 'hit') return;
    var big = e.kind === 'burst' ? 1 : e.kind === 'weak' ? 0.55 : e.kind === 'crit' ? 0.32 : 0.13; flinch.vx += big * 9; flinch.vy += (Math.random() - 0.5) * big * 16; U.uHitK.value = Math.min(1.6, 0.5 + big * 1.4); U.uFlash.value = Math.max(U.uFlash.value, big > 0.5 ? 0.35 : 0); if (e.point) U.uHit.value.copy(e.point);
    U.uHitC.value.set(f.frostblade ? 0x49b8ff : 0xff7a28);
  }
  function update(f, dt, L, heal) {
    if (!api.ready) return; time += dt; U.uT.value = time;
    var ph = f.trans > 0 && !f.healing() && f.phase < 4 ? f.phase + 1 : f.phase, el = f.healing() ? f.transMax - f.trans : 0, k, base = POSE[D.base], over;
    if (act) { actT -= dt; if (actT <= 0) act = ''; } over = act ? ACT[act] : null;
    var rate = act === 'stomp' || act === 'sweep' || act === 'bite' ? 7 : act === 'roar' || act === 'breath' || act === 'rear' ? 4.5 : act ? 3 : 1.9; for (k in P) P[k] = near(P[k], over && over[k] !== undefined ? over[k] : base[k], dt, rate);
    flinch.vx += (-flinch.x * 90 - flinch.vx * 11) * dt; flinch.x += flinch.vx * dt; flinch.vy += (-flinch.y * 70 - flinch.vy * 9) * dt; flinch.y += flinch.vy * dt; if (Math.abs(flinch.x) > 1.4) flinch.x *= 0.8;
    // 페이즈별 겉모습: 눈에 덮임 → 드러남 → 비늘이 깨짐 → 수정 갑옷 → 심장이 드러난 여왕
    var hp = f.hp / f.max, gone = f.over === 'win', brk = f.healing() ? 0.72 * (1 - ss(1.7, 4.7, el)) : ph === 2 ? 0.25 + 0.47 * clamp((0.75 - hp) / 0.2) : ph === 1 ? 0.10 * clamp((0.9 - hp) / 0.15) : ph === 3 ? 0.10 * clamp((1 - hp) / 0.45) : ph === 4 ? 0.12 + 0.30 * clamp((0.55 - hp) / 0.55) : 0;
    function to(n, x, r) { U[n].value = near(U[n].value, x, dt, r || 2.2); }
    if (gone) goneT += dt; else goneT = 0;
    to('uBreak', brk, 5); to('uSnow', ph === 0 && f.over !== 'lose' ? 0.95 - 0.35 * clamp((1 - hp) / 0.1) : f.over === 'lose' ? 1 : 0, ph === 0 ? 2 : 2.4); to('uIce', f.healing() ? ss(1.7, 4.7, el) : ph === 3 ? 1 : ph === 4 ? 0.55 : 0); to('uCrack', [0.06, 0.3, 1.1, 0.35, 0.8][ph] + (f.healing() ? 0.8 * heal : 0));
    to('uOpen', f.over === 'lose' || goneT > 1.6 ? 0 : ph === 0 ? 0.45 * clamp((0.97 - hp) / 0.05) : f.healing() && el < 4.2 ? 0.25 : 1, 5); to('uGray', L.mono * 0.7, 3); to('uMouth', act === 'inhale' ? 0.7 : act === 'breath' ? 1.6 : act === 'roar' ? 0.8 : 0, 7);
    U.uHeart.value = [0.35, 0.8, 1.2, 0.9, 2.0][ph] * (0.75 + 0.7 * (L.beat || 0)) + heal * 1.6; if (gone) U.uHeart.value *= 1 - ss(0.5, 3, goneT);
    U.uHorn.value = f.healing() ? 10.5 + Math.floor(3.4 * ss(1.7, 4.7, el)) : ph === 0 || ph === 3 ? 14 : ph === 1 ? 12.5 : ph === 2 ? 11.5 : 12.5; U.uGone.value = gone ? ss(2.6, 5.6, goneT) : 0;
    U.uFlash.value *= Math.pow(0.01, dt); U.uHitK.value *= Math.pow(0.012, dt); U.uGlow.value.setRGB(L.glow[0] / 255, L.glow[1] / 255, L.glow[2] / 255).convertSRGBToLinear();
    move(dt); pose(dt); root.updateMatrixWorld(true);
  }
  var goneT = 0;
  // 몸의 지점 (월드 좌표). 약점 · 타격 · 숨결의 자리를 정한다
  var SPOT = { head: ['head', 0, 0.15, 1.2], brow: ['head', 0, 0.45, 0.5], eyeL: ['head', 0.42, 0.28, 1.28], eyeR: ['head', -0.42, 0.28, 1.28], mouth: ['head', 0, -0.35, 2.4], neck: ['n5', 0, 0, 0.4], throat: ['n3', 0, 0, 0.5], heart: ['n0', 0, 0.4, 1.3], wingL: ['fore_L', 0, 0, 0], wingR: ['fore_R', 0, 0, 0], back: ['hip', 0, 1.4, 2], footL: ['foot_L', 0, 0, 0.6], footR: ['foot_R', 0, 0, 0.6], tail: ['t6', 0, 0, 0], hip: ['hip', 0, 0, 0] };
  function world(b, x, y, z, out) { var o = B[b].o; o.matrixWorld.decompose(out, q, v2); q.multiply(B[b].ri); return out.add(v.set(x, y, z).multiplyScalar(S).applyQuaternion(q)); }
  api.spot = function (n, out) { var s = SPOT[n]; return world(s[0], s[1], s[2], s[3], out || new T3.Vector3()); };
  // 베이는 몸: [뼈, x, y, z, 반지름]
  var HIT = [['head', 0, 0, 1.2, 1.4], ['head', 0, 0, 2.6, 0.9], ['n6', 0, 0, 0, 1], ['n4', 0, 0, 0, 1.1], ['n2', 0, 0, 0, 1.4], ['n0', 0, 0.2, 0, 1.9], ['n0', 0, -1.8, -1.8, 2], ['hip', 0, 0, 4.5, 2], ['hip', 0, 0, 1.5, 2], ['t0', 0, 0, 0, 1.7], ['t2', 0, 0, 0, 1.2], ['t4', 0, 0, 0, 0.9], ['t6', 0, 0, 0, 0.8], ['shin_L', 0, 0, 0, 1.1], ['shin_R', 0, 0, 0, 1.1], ['calf_L', 0, 0, 0, 1.2], ['calf_R', 0, 0, 0, 1.2], ['fore_L', 0, 0, 0, 1.3], ['fore_R', 0, 0, 0, 1.3], ['f1_L', 3.2, -0.6, 0, 2.6], ['f1_R', -3.2, -0.6, 0, 2.6]].map(function (h) { return { h: h, p: new T3.Vector3(), r: h[4] * S }; });
  api.hits = function () { HIT.forEach(function (o) { world(o.h[0], o.h[1], o.h[2], o.h[3], o.p); }); return HIT; };
  // 플레이어가 통과하지 못하는 부분
  var BL = [['shin_L', 0, -1, 1, 1], ['shin_R', 0, -1, 1, 1], ['calf_L', 0, -1, -1, 1.1], ['calf_R', 0, -1, -1, 1.1], ['n0', 0, -2.4, -1, 1.7], ['hip', 0, -1, 4, 1.9], ['hip', 0, -1, 0, 1.9], ['head', 0, 0, 1.4, 1.3], ['n4', 0, 0, 0, 1], ['t1', 0, 0, 0, 1.2], ['t3', 0, 0, 0, 0.9], ['t5', 0, 0, 0, 0.7]];
  api.block = function (p, r) { BL.forEach(function (b) { world(b[0], b[1], b[2], b[3], v3); if (v3.y - b[4] * S > p.y + 1.9) return; var dx = p.x - v3.x, dz = p.z - v3.z, m = b[4] * S + r, d = Math.sqrt(dx * dx + dz * dz) || 0.01; if (d < m) { p.x = v3.x + dx / d * m; p.z = v3.z + dz / d * m; } }); };
  var v3 = new T3.Vector3();
  api.debug = { U: U, POSE: POSE, ACT: ACT, B: B };
})();
