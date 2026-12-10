/*
 * sv-director.js — 연출 감독: GSAP 마스터 타임라인, 1인칭 시네마틱 카메라, 모듈 조립, 후처리 매개변수, 자막, 시작/재생/종료
 *
 * 카메라는 마우스가 아니라 타임라인이 움직인다. 모든 장면 상태는 시각 t 의 함수라서 임의 시점으로 건너뛸 수 있다.
 *
 *   SovereignCinematic.play()           처음부터 재생 (소리 포함)
 *   SovereignCinematic.seek(t)          t 초 장면을 정지 화면으로 그린다 (점검용)
 *   SovereignCinematic.finish()         즉시 종료 (Esc)
 *   SovereignCinematic.bench(t0,t1,n)   t0~t1 사이 n 장면의 렌더 시간 (ms)
 *   SovereignCinematic.debugCamera({ pos:[x,y,z], yaw, pitch, roll, fov, lookAt:[x,y,z] } | null)
 *   SovereignCinematic.stats() / errors / state(t)
 *
 * URL: ?only=a,b (그 모듈만 만든다) ?skip=a,b ?nopost=1 ?t=12.5 (열자마자 그 장면) ?q=0.75 (해상도 배율) ?debug=1
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, SV = global.Sovereign, gsap = global.gsap;
  var el = {
    canvas: document.getElementById('sv'), gate: document.getElementById('gate'), sound: document.getElementById('sound'),
    end: document.getElementById('end'), replay: document.getElementById('replay'), sub: document.getElementById('sub'),
    note: document.getElementById('note'), bars: document.getElementById('bars'), err: document.getElementById('err'), dbg: document.getElementById('dbg')
  };
  if (!THREE || !SV || !SV.lib || !gsap) { if (el.err) el.err.style.display = 'flex'; return; }
  var lib = SV.lib, T = SV.TIMES, L = SV.LAYOUT, ss = lib.ss, sst = lib.sst, lerp = lib.lerp, n1 = lib.noise1;

  var Q = (function () {
    var q = {}, p = new URLSearchParams(global.location.search);
    p.forEach(function (v, k) { q[k] = v; });
    ['only', 'skip'].forEach(function (k) { if (q[k]) q[k] = q[k].split(',').map(function (x) { return x.trim(); }).filter(Boolean); });
    return q;
  })();

  // ------------------------------------------------------------------
  // 렌더러 · 장면 · 카메라 · 기본 조명
  // ------------------------------------------------------------------
  var renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: false, powerPreference: 'high-performance' });
  var LOW = !!(global.PERF && global.PERF.low);           // 모바일 · 저사양: 해상도와 그림자를 낮춰 시작한다
  var DPR = global.PERF ? global.PERF.pr(1.5) : Math.min(global.devicePixelRatio || 1, 1.5), quality = Q.q ? Math.max(0.3, Math.min(1.5, +Q.q)) : (LOW ? 0.7 : 1);
  renderer.setPixelRatio(DPR * quality);
  renderer.setClearColor(0x000000, 1);
  renderer.outputEncoding = THREE.LinearEncoding;        // 톤 매핑과 감마는 후처리가 한다
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = LOW ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.info.autoReset = false;
  renderer.shadowMap.autoUpdate = false;                 // 그림자 지도는 한 프레임에 한 번만 (사자 레이어 패스에서 다시 그리지 않는다)

  var scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x000000, 0.0045);        // 스프라이트·점 입자용 기본 안개 (메시 재질은 lib.patchFogAll 의 높이 안개를 쓴다)
  var camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.05, 2600);
  camera.rotation.order = 'YXZ';
  scene.add(camera);                                       // 1인칭 손이 카메라에 붙는다

  var amb = new THREE.AmbientLight(0x2a0e08, 0);
  var hemi = new THREE.HemisphereLight(0x5c1a0c, 0x050202, 0);
  var key = new THREE.DirectionalLight(0xff5a22, 0); key.position.set(-40, 60, -200);       // 먼 화산 쪽 하늘의 붉은 빛
  var cool = new THREE.DirectionalLight(0x8fa6d6, 0); cool.position.set(-60, 45, 80);        // 뒤쪽 높은 곳의 차가운 윤곽광
  scene.add(amb, hemi, key, cool);

  SV.fire.attach(scene);
  var ctx = {
    THREE: THREE, SV: SV, lib: lib, scene: scene, camera: camera, renderer: renderer, layout: L, times: T,
    palette: SV.PALETTE, layers: SV.LAYER, fire: SV.fire, query: Q
  };

  // ------------------------------------------------------------------
  // 모듈 조립 (하나가 실패해도 나머지는 그린다)
  // ------------------------------------------------------------------
  var errors = [], mods = [];
  function report(name, phase, e) {
    var msg = (e && e.message) || String(e);
    errors.push({ module: name, phase: phase, message: msg, stack: e && e.stack ? String(e.stack).split('\n').slice(0, 4).join(' | ') : '' });
    if (global.console) console.error('[sovereign] ' + name + ' ' + phase + ': ' + msg);
  }
  SV.modules.slice().sort(function (a, b) { return a.order - b.order; }).forEach(function (m) {
    if (Q.only && Q.only.indexOf(m.name) < 0) return;
    if (Q.skip && Q.skip.indexOf(m.name) >= 0) return;
    try {
      var h = m.build(ctx) || {};
      h.name = m.name; mods.push(h);
    } catch (e) { report(m.name, 'build', e); }
  });
  lib.patchFogAll(scene);

  var post = null;
  if (SV.Post && !Q.nopost) {
    try { post = SV.Post.create(renderer, scene, camera); } catch (e) { report('post', 'create', e); post = null; }
  }
  if (!post) {                                             // 후처리 없이 점검할 때도 최종 화면에 가깝게: 톤 매핑과 sRGB 출력을 렌더러에 맡긴다
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.outputEncoding = THREE.sRGBEncoding;
  }

  // ------------------------------------------------------------------
  // GSAP 마스터 타임라인 — 카메라와 화면 매개변수의 키프레임
  //   각 항목: [시각, 값, 그 키에 도착하는 구간의 ease]
  // ------------------------------------------------------------------
  var CAM = {};
  var tl = gsap.timeline({ paused: true });
  function keys(prop, list) {
    CAM[prop] = list[0][1];
    for (var i = 1; i < list.length; i++) {
      var a = list[i - 1], b = list[i], from = {}, to = { duration: Math.max(0.0001, b[0] - a[0]), ease: b[2] || 'sine.inOut', immediateRender: false };
      from[prop] = a[1]; to[prop] = b[1];
      tl.fromTo(CAM, from, to, a[0]);
    }
  }
  // 시선 (yaw + 왼쪽, pitch + 위). 12.45초 이후는 시선 목표(인장 → 사자)가 넘겨받는다.
  keys('yaw', [[0, 0.10], [0.7, 0.10], [3.0, 0.03], [3.6, 0.0], [4.6, -0.05], [5.35, -0.03], [5.8, 0.04, 'power2.out'], [6.4, 0.05], [7.0, 0.05],
    [8.6, 1.02], [9.1, 1.0], [10.7, -0.9], [12.45, -0.86], [13.5, 0.0, 'power2.inOut'], [28.5, 0.0]]);
  keys('pitch', [[0, -0.62], [0.7, -0.60], [3.0, -0.10], [3.6, -0.22], [4.3, -0.36], [5.35, -0.33], [5.75, 0.04, 'power3.out'], [6.4, 0.07],
    [7.0, 0.05], [8.6, 0.10], [9.1, 0.10], [10.7, 0.12], [12.0, 0.78], [12.45, 0.80], [13.5, 0.24, 'power2.inOut'], [28.5, 0.2]]);
  keys('roll', [[0, 0.42], [0.7, 0.40], [3.0, 0.05], [4.0, 0.0], [28.5, 0.0]]);
  // 눈높이(지면 위): 누운 채 → 상체를 일으키고 → 일어선다
  keys('h', [[0, 0.30], [0.7, 0.30], [1.6, 0.85, 'power2.out'], [2.1, 0.92], [3.0, 1.64, 'power2.inOut'], [3.5, L.eye], [28.5, L.eye]]);
  keys('x', [[0, L.player.x], [3.0, 0.05], [7.0, 0.0], [28.5, 0.0]]);
  // 앞으로 밀고 들어가는 돌리
  keys('z', [[0, L.player.z], [3.0, 2.9], [7.0, 2.45], [12.0, 2.0], [16.0, 1.2], [19.0, -1.8], [24.0, -4.2], [28.1, -5.8], [28.5, -5.8]]);
  keys('fov', [[0, 58], [3.0, 60], [7.0, 58], [8.6, 54], [10.7, 52], [12.0, 54], [13.5, 50], [16.0, 48], [19.0, 39], [20.9, 40], [22.6, 47], [24.3, 45], [26.0, 35], [28.1, 31], [28.5, 31]]);
  keys('look', [[0, 0], [12.45, 0], [13.5, 1, 'power2.inOut'], [28.5, 1]]);
  // 초점: 손에 초점(3.4~5.3) → 먼 풍경 → 시선 목표
  keys('handsFocus', [[0, 0], [3.4, 0], [3.9, 1], [5.3, 1], [5.75, 0], [28.5, 0]]);
  keys('blur', [[0, 7], [2.5, 4], [3.4, 1.5], [3.9, 10], [5.3, 10], [5.8, 0], [12.4, 0], [13.6, 1.5], [16.0, 2.5], [19.0, 6], [25.6, 6], [26.5, 0.6], [28.5, 0.6]]);
  keys('motion', [[0, 0.35], [7.0, 1.0], [28.5, 1.0]]);
  keys('exposure', [[0, 0.62], [1.0, 0.66], [3.8, 1.0], [28.5, 1.0]]);
  keys('vignette', [[0, 1.6], [3.8, 1.05], [12.4, 1.0], [13.5, 1.15], [19.0, 1.35], [28.1, 1.5], [28.5, 1.5]]);
  keys('bloom', [[0, 0.45], [3.8, 0.55], [12.4, 0.6], [16.0, 0.7], [28.1, 0.8], [28.5, 0.8]]);
  keys('rays', [[0, 0], [13.0, 0], [14.2, 0.6], [16.0, 0.9], [19.0, 0.6], [27.2, 0.7], [27.8, 1.6], [28.5, 1.6]]);
  keys('chroma', [[0, 0.6], [3.8, 0.25], [28.5, 0.25]]);
  keys('haze', [[0, 0.4], [3.8, 1.0], [12.0, 1.0], [12.3, 0.2], [16.0, 0.7], [28.5, 0.7]]);
  tl.time(0, true);

  // ------------------------------------------------------------------
  // 시네마틱 카메라: 타임라인 → 시선 목표 → 숨 · 자연스러운 고갯짓 · 깨어남의 어지러움 · 흔들림
  // ------------------------------------------------------------------
  var S = {}, SP = {}, tmpM = {}, tgt = new THREE.Vector3();
  function lerpAngle(a, b, k) { var d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + d * k; }
  function lookTarget(t, cx, cz, fovDeg, out) {
    var M = SV.paths.messenger(t, tmpM), k = ss(15.9, 17.6, t);
    var dist = Math.sqrt((M.x - cx) * (M.x - cx) + (M.z - cz) * (M.z - cz));
    var third = 0.333 * dist * Math.tan(fovDeg * Math.PI / 360);             // 눈을 화면 위쪽 1/3 에 둔다
    var by = lerp(2.4, M.eyeY - third, ss(16.8, 19.0, t));
    by = lerp(by, M.y + 6.5, ss(20.9, 22.4, t) * (1 - ss(24.3, 25.9, t)));      // 낫을 치켜드는 동안은 머리 위까지 담는다
    out.set(lerp(0, M.x, k), lerp(6.2, by, k), lerp(-25.2, M.z, k));
    return out;
  }
  var RUN = T.run, STRIDE = 2.9;                            // 초당 걸음 수
  function pose(tr, s, out) {                               // tr: 실제 시각
    var t = SV.storyTime(tr);
    tl.time(Math.max(0, Math.min(T.total, t)), true);
    var yaw = CAM.yaw, pitch = CAM.pitch, roll = CAM.roll, x = CAM.x, z = CAM.z, fov = CAM.fov, h = CAM.h;
    var running = tr >= RUN.start && tr < RUN.resume, u = tr - RUN.start, uf = tr - RUN.fall, go = 0, fallK = 0;
    if (running) {                                          // 등을 돌려 +Z 로 달아난다
      go = ss(0.3, 1.2, u); fallK = sst(uf / 0.5);
      var ur = Math.min(u, RUN.fall - RUN.start) + (uf > 0 ? 0.3 * (1 - Math.exp(-uf * 5)) : 0);
      z += 5.6 * Math.max(0, ur - 0.3) * ss(0.3, 1.2, ur);
      x += 0.55 * Math.sin(u * 0.9) * go;
      h = lerp(h, 0.2, fallK);
    }
    var y = lib.terrainH(x, z) + h;
    if (CAM.look > 0.0001) {
      lookTarget(t, x, z, fov, tgt);
      var dx = tgt.x - x, dy = tgt.y - y, dz = tgt.z - z;
      yaw = lerpAngle(yaw, Math.atan2(-dx, -dz), CAM.look);
      pitch = lerp(pitch, Math.atan2(dy, Math.sqrt(dx * dx + dz * dz)), CAM.look);
    }
    if (running) {
      var turn = sst(u / 0.75), glance = ss(2.05, 2.45, u) * (1 - ss(2.95, 3.35, u)), sp = Math.PI * STRIDE * u, bob = go * (1 - fallK);
      yaw = yaw + (Math.PI - yaw) * turn - 2.55 * glance;                   // 달리다 어깨 너머로 돌아본다
      pitch = lerp(pitch, -0.07, turn) + 0.12 * glance - 0.95 * fallK;       // 넘어지며 땅이 덮쳐 온다
      roll += 0.42 * fallK + 0.08 * glance;
      y += 0.075 * Math.abs(Math.sin(sp)) * bob;
      roll += 0.032 * Math.sin(sp) * bob; yaw += 0.022 * Math.sin(sp) * bob; pitch += 0.018 * Math.sin(sp * 2) * bob;
      fov = lerp(fov, 66, go);
    } else if (tr >= RUN.resume) {                          // 쓰러진 자리에서 돌아보고, 천천히 몸을 일으킨다
      var g = 1 - sst((tr - RUN.resume) / 3.6);
      y -= (CAM.h - 0.45) * g; roll += 0.2 * g * g;
      yaw += 0.03 * g * n1(tr * 0.9 + 4.1); pitch += 0.02 * g * n1(tr * 1.1 + 6.3);
    }
    // 숨: 12초의 정적에서 숨을 멈췄다가 다시 쉰다
    var br = 1 - 0.75 * ss(12.0, 12.4, t) * (1 - ss(15.5, 17.0, t)), ph = t * Math.PI * 2 / 3.4;
    y += Math.sin(ph) * 0.011 * br; pitch += Math.sin(ph - 0.6) * 0.0045 * br;
    // 자연스러운 고갯짓
    yaw += n1(t * 0.35 + 1.3) * 0.010 + n1(t * 0.9 + 7.1) * 0.004;
    pitch += n1(t * 0.4 + 3.7) * 0.007; roll += n1(t * 0.3 + 9.2) * 0.006;
    // 깨어난 직후의 어지러움 (7초까지 잦아든다)
    var dis = 1 - ss(2.0, 7.5, t);
    yaw += dis * n1(t * 0.6 + 5.5) * 0.05; pitch += dis * n1(t * 0.7 + 2.2) * 0.035; roll += dis * n1(t * 0.5 + 8.8) * 0.05;
    // 흔들림 (세기의 제곱 — 약한 떨림은 더 약하게)
    var sh = s.shake * s.shake + 0.9 * lib.pulse(tr, RUN.impact, 0.02, 0.28) + 0.05 * go * (1 - fallK);
    yaw += sh * n1(t * 31 + 11) * 0.018; pitch += sh * n1(t * 29 + 13) * 0.018; roll += sh * n1(t * 25 + 17) * 0.02;
    x += sh * n1(t * 27 + 19) * 0.03; y += sh * n1(t * 33 + 23) * 0.03;
    out.x = x; out.y = y; out.z = z; out.yaw = yaw; out.pitch = pitch; out.roll = roll; out.fov = fov - 2.5 * s.impact;
    return out;
  }
  function applyPose(cam, p) {
    cam.position.set(p.x, p.y, p.z); cam.rotation.set(p.pitch, p.yaw, p.roll);
    if (cam.fov !== p.fov) { cam.fov = p.fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true);
  }

  // ------------------------------------------------------------------
  // 후처리 매개변수 (sv-post.js 가 읽는다)
  // ------------------------------------------------------------------
  var P = {
    time: 0, fade: 0, exposure: 1,
    bloom: { strength: 0.55, radius: 0.6, threshold: 0.85 },
    dof: { focus: 10, blur: 0, maxBlur: 14 },
    motion: { prevViewProj: new THREE.Matrix4(), amount: 1 },
    rays: { pos: new THREE.Vector2(0.5, 0.5), strength: 0, color: new THREE.Color(1.0, 0.22, 0.1) },
    distort: { pos: new THREE.Vector2(0.5, 0.5), size: new THREE.Vector2(0.02, 0.2), strength: 0 },
    ring: { pos: new THREE.Vector2(0.5, 0.5), radius: 0, strength: 0 },
    flash: { crimson: 0, white: 0, center: new THREE.Vector2(0.5, 0.5) },
    chroma: 0.25, vignette: 1.0, grain: 0.035, haze: 1.0,
    grade: { saturation: 0.9, contrast: 1.06, tint: new THREE.Color(1, 1, 1) }
  };
  var prevCam = new THREE.PerspectiveCamera(), pp = {}, cp = {}, _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
  prevCam.rotation.order = 'YXZ';
  function toUV(x, y, z, out) {                     // 월드 점 → 화면 uv. 카메라 뒤면 false
    _v.set(x, y, z).project(camera);
    out.set(_v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5);
    return _v.z < 1 && _v.z > -1;
  }
  var RINGS = [[T.rupture[0], 'rupture', 1.0, 0.9, 0.6], [T.footstep, 'feet', 0.7, 0.45, 0.3], [T.impact, 'eyes', 0.35, 1.4, 1.0]];   // [시각, 중심, 길이, 최대 반지름, 세기]
  var focusTmp = new THREE.Vector3();

  function updatePost(t, s, tr) {
    P.time = t;
    P.fade = s.fade * (1 - ss(RUN.impact, RUN.impact + 0.07, tr) * (1 - ss(RUN.resume + 0.12, RUN.resume + 0.5, tr)));   // 넘어지며 눈앞이 캄캄해진다
    P.exposure = CAM.exposure * (1 + 0.18 * s.explosion + 0.2 * s.eruption + 0.12 * s.lightning);
    if (SV.inRun(tr)) P.exposure *= 1 + 0.9 * ss(0.3, 1.2, tr - RUN.start);            // 등진 쪽은 어둡다: 달리는 동안 눈이 어둠에 맞춰진다
    P.bloom.strength = CAM.bloom + 0.6 * s.flash + 0.25 * s.explosion + 0.1 * s.lightning;
    // 초점 거리: 깨어남(0.9m) → 먼 풍경 → 손(0.5m) → 시선 목표 — 역수 공간에서 섞어 부드럽게 옮긴다
    var inv = lerp(1 / 0.9, 1 / 90, ss(2.6, 3.4, t));
    inv = lerp(inv, 1 / 0.5, CAM.handsFocus);
    if (CAM.look > 0.0001) {
      lookTarget(t, camera.position.x, camera.position.z, camera.fov, focusTmp);
      if (t > 15.9) focusTmp.y = s.messenger.eyeY;
      inv = lerp(inv, 1 / Math.max(1, focusTmp.distanceTo(camera.position)), CAM.look);
    }
    P.dof.focus = 1 / inv; P.dof.blur = CAM.blur;
    P.motion.amount = CAM.motion;
    P.chroma = CAM.chroma + 0.6 * s.shake * s.shake + 1.2 * s.impact;
    P.vignette = CAM.vignette; P.haze = CAM.haze;
    // 인장의 빛줄기
    var SG = L.sigil, rv = toUV(SG.x, SG.y, SG.z, P.rays.pos);
    P.rays.strength = rv ? CAM.rays * s.sigil * (1 + 0.4 * s.voice + 0.6 * s.emphasis) : 0;
    // 균열 주변의 공간 일그러짐
    var R = L.rupture, rvis = toUV(R.x, R.height * 0.5, R.z, P.distort.pos);
    if (rvis) {
      toUV(R.x, R.height, R.z, P.distort.size); var top = P.distort.size.y;
      toUV(R.x + R.width * 0.5, R.height * 0.5, R.z, P.distort.size); var right = P.distort.size.x;
      P.distort.size.set(Math.abs(right - P.distort.pos.x), Math.abs(top - P.distort.pos.y));
      P.distort.strength = (s.rupture + 0.4 * s.ruptureCrack * (1 - s.rupture)) * (0.75 + 0.25 * Math.sin(t * 9.0));
    } else P.distort.strength = 0;
    // 충격파 고리
    P.ring.strength = 0;
    for (var i = 0; i < RINGS.length; i++) {
      var g = RINGS[i], k = (t - g[0]) / g[2];
      if (k < 0 || k > 1) continue;
      var M = s.messenger, vis;
      if (g[1] === 'rupture') vis = toUV(R.x, R.height * 0.45, R.z, P.ring.pos);
      else if (g[1] === 'feet') vis = toUV(M.x, M.y + 0.1, M.z, P.ring.pos);
      else vis = toUV(M.x, M.eyeY, M.z, P.ring.pos);
      if (!vis) continue;
      P.ring.radius = g[3] * (1 - Math.pow(1 - k, 2.2)); P.ring.strength = g[4] * Math.pow(1 - k, 1.5);
    }
    // 마지막 섬광
    P.flash.crimson = s.flash; P.flash.white = 0.22 * s.impact;
    toUV(s.messenger.x, s.messenger.eyeY, s.messenger.z, P.flash.center);
    // 움직임 흐림: 셔터 1/48초 앞의 카메라
    applyPose(prevCam, pose(tr - CAM.motion / 48, S, pp));
    prevCam.aspect = camera.aspect; prevCam.near = camera.near; prevCam.far = camera.far; prevCam.updateProjectionMatrix();
    P.motion.prevViewProj.multiplyMatrices(prevCam.projectionMatrix, prevCam.matrixWorldInverse);
    if (dbgCam) P.motion.amount = 0;                // 점검용 카메라에는 움직임 흐림을 끈다
  }

  // ------------------------------------------------------------------
  // 한 프레임
  // ------------------------------------------------------------------
  var dbgCam = null, lastMs = 0, fogBase = SV.PALETTE.fog;
  function resize() {
    var w = el.canvas.clientWidth, h = el.canvas.clientHeight;
    if (!w || !h) return false;
    var pr = renderer.getPixelRatio();
    if (el.canvas.width !== Math.floor(w * pr) || el.canvas.height !== Math.floor(h * pr)) {
      renderer.setSize(w, h, false);
      if (post && post.setSize) post.setSize(w, h, pr);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    return true;
  }
  function renderAt(t) {
    if (!resize()) return;
    var t0 = performance.now(), tr = t, ins = SV.inRun(tr);
    t = SV.storyTime(tr);                                  // 아래는 모두 이야기 시각
    SV.state(t, S, ins);
    applyPose(camera, pose(tr, S, cp));
    if (dbgCam) {
      if (dbgCam.pos) camera.position.fromArray(dbgCam.pos);
      if (dbgCam.fov) { camera.fov = dbgCam.fov; camera.updateProjectionMatrix(); }
      if (dbgCam.lookAt) camera.lookAt(_v2.fromArray(dbgCam.lookAt));
      else camera.rotation.set(dbgCam.pitch || 0, dbgCam.yaw || 0, dbgCam.roll || 0);
      camera.updateMatrixWorld(true);
    }
    S.camera = camera; S.camPos = camera.position;

    // 기본 조명과 안개: 어둠 속에서 서서히 드러난다
    amb.intensity = 0.22 * S.reveal; hemi.intensity = 0.32 * S.reveal;
    key.intensity = 0.32 * S.revealFar; cool.intensity = 0.14 * S.revealFar + 0.1 * S.lightning;
    var fk = 0.06 + 0.94 * S.revealFar, FC = lib.fogUniforms().svFogColor.value;
    FC.setRGB(fogBase[0] * fk + 0.045 * S.explosion + 0.01 * S.redLight, fogBase[1] * fk + 0.009 * S.explosion, fogBase[2] * fk + 0.0015 * S.explosion);
    scene.fog.color.copy(FC);

    for (var i = 0; i < mods.length; i++) {
      var m = mods[i];
      if (!m.update || m.failed) continue;
      try { m.update(ins && m.name === 'messenger' ? Math.min(t, 15.98) : t, S); } catch (e) { m.failed = true; report(m.name, 'update', e); }
    }
    SV.fire.update(t, S, camera);

    renderer.info.reset();
    renderer.shadowMap.needsUpdate = true;
    if (post) {
      try {
        tl.time(Math.max(0, Math.min(T.total, t)), true);   // 화면 매개변수는 현재 시각의 값 (updatePost 끝에서 움직임 흐림용으로 타임라인을 앞당긴다)
        updatePost(t, S, tr);
        tl.time(Math.max(0, Math.min(T.total, t)), true);
        post.render(P);
      } catch (e) { report('post', 'render', e); post = null; }
    }
    if (!post) {
      renderer.setRenderTarget(null);
      camera.layers.enableAll();
      renderer.render(scene, camera);
      camera.layers.set(0);
    }
    lastMs = performance.now() - t0;

    // 자막
    var line = '';
    for (var k = 0; k < T.lines.length; k++) if (t >= T.lines[k][0] && t <= T.lines[k][1] + 0.25) line = T.lines[k][2];
    if (t >= T.cut || ins) line = '';
    if (el.sub.textContent !== line) el.sub.textContent = line;
    el.sub.style.opacity = line ? 1 : 0;
    if (el.dbg && Q.debug) el.dbg.textContent = 't ' + t.toFixed(2) + '  ' + lastMs.toFixed(1) + 'ms  q ' + quality.toFixed(2) + '  calls ' + renderer.info.render.calls;
  }

  // ------------------------------------------------------------------
  // 시작 / 재생 / 종료
  // ------------------------------------------------------------------
  var mode = 'idle', startAt = 0, frames = 0, lastFrameAt = 0, frameTimes = [], lastQualityChange = 0;
  var AU = SV.Audio || null;
  function setQuality(qv) {
    quality = Math.max(0.3, Math.min(1.5, qv));
    renderer.setPixelRatio(DPR * quality);
    el.canvas.width = 0;                              // 다음 resize 에서 크기를 다시 맞춘다
  }
  function adapt(now) {                               // 프레임이 밀리면 해상도를 조금씩 낮춘다
    if (lastFrameAt) { frameTimes.push(now - lastFrameAt); if (frameTimes.length > 45) frameTimes.shift(); }
    lastFrameAt = now;
    if (Q.q || frameTimes.length < 45 || now - lastQualityChange < 1500) return;
    var avg = frameTimes.reduce(function (a, b) { return a + b; }, 0) / frameTimes.length;
    if (avg > 19.5 && quality > (LOW ? 0.45 : 0.6)) { setQuality(Math.max(LOW ? 0.45 : 0.6, quality * 0.85)); lastQualityChange = now; frameTimes = []; }
    else if (avg < 12 && quality < (LOW ? 0.85 : 1)) { setQuality(Math.min(LOW ? 0.85 : 1, quality * 1.1)); lastQualityChange = now; frameTimes = []; }
  }
  function loop(now) {
    if (mode === 'playing') {
      var t = (now - startAt) / 1000;
      if (t >= T.total + RUN.shift) finish();
      else {
        if (AU && AU.update) { try { AU.update(t); } catch (e) { report('audio', 'update', e); } }
        renderAt(t); frames++; adapt(now);
      }
    }
    requestAnimationFrame(loop);
  }
  function tellHost(msg) { if (Q.embed && global.parent !== global) global.parent.postMessage({ sv: msg }, '*'); }
  function showPlaying() { el.sound.style.display = 'none'; el.gate.style.display = 'none'; el.end.style.display = 'none'; el.bars.classList.add('on'); }
  function play(auto) {
    auto = auto === true;                               // 클릭 이벤트로 불리면 false
    showPlaying();
    if (AU && AU.stop) { try { AU.stop(); } catch (e) { /* 이전 재생 없음 */ } }
    var ready = AU && AU.prepare ? AU.prepare().catch(function (e) { report('audio', 'prepare', e); }) : Promise.resolve();
    // 소리 준비가 멈춰도(자동재생 차단 등) 영상은 3초 안에 시작한다
    var timeout = new Promise(function (res) { setTimeout(function () { res('timeout'); }, auto ? 700 : 3000); });
    var token = {}; play.token = token;
    Promise.race([ready, timeout]).then(function (r) {
      if (play.token !== token) return;
      // 클릭 없이 연 페이지는 브라우저가 소리를 막는다: 영상부터 틀고, 누르면 소리와 함께 처음부터
      if (r === 'timeout' && auto) el.sound.style.display = 'inline-flex';
      else {
        if (r === 'timeout') report('audio', 'prepare', new Error('timed out — playing without sound'));
        if (AU && AU.start) { try { AU.start(); } catch (e) { report('audio', 'start', e); } }
      }
      frames = 0; frameTimes = []; lastFrameAt = 0; startAt = performance.now(); mode = 'playing';
    });
  }
  function finish() {
    if (mode === 'done') return;
    var fps = mode === 'playing' ? frames / Math.max(0.001, (performance.now() - startAt) / 1000) : 0;
    mode = 'done';
    el.sound.style.display = 'none';
    if (AU && AU.stop) { try { AU.stop(); } catch (e) { report('audio', 'stop', e); } }
    renderer.setRenderTarget(null); renderer.clear();          // 완전한 암전으로 끝난다
    el.sub.style.opacity = 0; el.end.style.display = 'flex'; el.bars.classList.remove('on');
    API.lastFps = Math.round(fps);
    tellHost('done');
  }
  function seek(t) {
    if (mode === 'playing' && AU && AU.stop) AU.stop();
    mode = 'seek'; showPlaying();
    renderAt(t);
    return API.stats();
  }
  el.sound.addEventListener('click', play);
  el.replay.addEventListener('click', play);
  document.addEventListener('visibilitychange', function () { if (document.hidden && mode === 'playing') finish(); });   // 탭을 숨기면 rAF 가 멈추므로 바로 끝낸다
  global.addEventListener('keydown', function (e) { if (e.key === 'Escape' && mode === 'playing') finish(); });

  var API = global.SovereignCinematic = {
    TOTAL: T.total + T.run.shift, lastFps: 0, errors: errors,
    scene: scene, camera: camera, renderer: renderer, timeline: tl, CAM: CAM, post: function () { return post; }, P: P,
    play: play, seek: seek, finish: finish,
    mode: function () { return mode; },
    modules: function () { return mods.map(function (m) { return m.name + (m.failed ? ' (failed)' : ''); }); },
    state: function (t) { return Object.assign({}, SV.state(t, {})); },
    quality: function (qv) { if (qv) setQuality(qv); return quality; },
    debugCamera: function (o) { dbgCam = o || null; return dbgCam; },
    stats: function () {
      var i = renderer.info;
      return { ms: +lastMs.toFixed(2), calls: i.render.calls, triangles: i.render.triangles, points: i.render.points, programs: i.programs ? i.programs.length : 0,
        geometries: i.memory.geometries, textures: i.memory.textures, w: el.canvas.width, h: el.canvas.height, quality: quality,
        post: !!post, modules: API.modules(), errors: errors.length };
    },
    bench: function (t0, t1, n) {                      // 동기화된 렌더 시간 (readPixels 로 GPU 완료를 기다린다)
      n = n || 40; t0 = t0 === undefined ? 0.2 : +t0; t1 = t1 === undefined ? T.cut + RUN.shift : +t1; var gl = renderer.getContext(), px = new Uint8Array(4), ts = [];
      for (var i = 0; i < n; i++) {
        var t = t0 + (t1 - t0) * (n > 1 ? i / (n - 1) : 0), a = performance.now();
        renderAt(t); renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        ts.push(performance.now() - a);
      }
      ts.sort(function (a, b) { return a - b; });
      return { avg: +(ts.reduce(function (a, b) { return a + b; }, 0) / n).toFixed(2), p95: +ts[Math.min(n - 1, Math.floor(n * 0.95))].toFixed(2), max: +ts[n - 1].toFixed(2), w: el.canvas.width, h: el.canvas.height };
    }
  };

  // 셰이더를 미리 컴파일하고 몇 장면을 그려 둔다 (시작 화면이 가리고 있어 보이지 않는다)
  // 워밍업이 실패해도 재생은 시도한다 (원인은 콘솔·errors 에 남긴다)
  try {
    resize();
    renderer.compile(scene, camera);
    [1.5, 4.5, 8.0, 10.5, 13.5, 15.5, 18.4, 23.0, 25.5, 29.3, 0].forEach(function (t) { renderAt(t); });
    renderer.setRenderTarget(null); renderer.clear();
  } catch (e) { report('director', 'warmup', e); }
  if (el.note) {
    var vm = AU && AU.describeVoice ? AU.describeVoice() : '';
    el.note.textContent = vm || (AU ? '' : '소리 모듈을 불러오지 못했습니다.');
  }
  if (Q.t !== undefined) seek(+Q.t);
  if (Q.embed) {                                           // 강화검 뷰어의 iframe 안: 부모가 보내는 'play' 를 기다린다
    document.documentElement.classList.add('embed');
    global.addEventListener('message', function (e) { if (e.source === global.parent && e.data && e.data.sv === 'play') play(); });
    tellHost('ready');
  } else if (Q.t === undefined) {                          // 바로 재생 (탭이 가려져 있으면 보일 때)
    if (!document.hidden) play(true);
    else document.addEventListener('visibilitychange', function first() { if (!document.hidden) { document.removeEventListener('visibilitychange', first); play(true); } });
  }
  requestAnimationFrame(loop);
})(window);
