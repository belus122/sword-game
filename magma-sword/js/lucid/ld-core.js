/*
 * ld-core.js — +24 LUCID DREAM 컷신 공용 모듈
 * ------------------------------------------------------------------
 * 시간표(LD.T), 화면 글자(LD.SAY), 색, 화질, 플레이어의 동선(LD.playerAt), 분위기 트랙(LD.track),
 * 형상 도우미(바위 · 기둥 · 수정 · 띠), 마법진 텍스처, 직접 쓴 셰이더가 함께 쓰는 조명 값(LD.lit).
 * 보간 · 별무리 · 먼지 같은 기본 부품은 +23 의 il-core.js(IL) 를 그대로 가져다 쓴다 (그쪽 파일은 고치지 않는다).
 * 모든 연출은 "타임라인 시간 t 의 함수"다 — 어느 시점이든 바로 그릴 수 있다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, IL = global.IL, ss = IL.ss, sat = IL.sat, lerp = IL.lerp, pulse = IL.pulse, col = IL.col, V3 = THREE.Vector3, PI = Math.PI;
  var LD = global.LD = {};

  // ---- 시간표 (초) — 정확히 300초 ----------------------------------
  var T = LD.T = {
    hold: 28.0, wake: 28.5,                                              // 0   01 INTRODUCTION (글자만 · 28.0 에서 0.5초 멈춤)
    explore: 30, error: 37, halt: 39.5, ruins: 43, hell: 50, run: 56,    // 30  02 EXPLORATION (꿈 → 오류 → 유적 → 지옥 → 질주)
    distort: 60, overtake: 72, cliff: 85, stop: 88.2, rift: 98, drop: 99.2,      // 60  03 DISTORTION (복도 → 뒤집힘 → 절벽 → 추락)
    lucid: 110,                                                          // 110 04 LUCIDITY
    guardian: 160, activate: 175, orbit: 190,                            // 160 05 THE GUARDIAN
    relic: 210, reveal: 222, runes: 235,                                 // 210 06 THE RELIC
    awaken: 255, touch: 260.4, burst: 262, sync: 270, final: 282,        // 255 07 AWAKENING (260.4 ~ 262 정적)
    after: 285, title: 298.3, signal: 299.3, end: 300                    // 285 08 AFTERIMAGE
  };
  LD.BEATS = [72.6, 74.7, 76.8, 78.9, 81.0, 83.1];                      // 복도가 90도씩 돌아가는 박자
  // 화면 글자: [나타남, 사라짐, 줄들([글, 늦게 나오는 시간])]
  LD.SAY = [
    [0.6, 4.7, [['Hello.', 0]]],
    [5.4, 9.7, [['You are dreaming.', 0]]],
    [10.4, 14.7, [['Has nothing felt strange to you?', 0]]],
    [15.3, 21.6, [['Wait.', 0], ['Haven’t you read this sentence before?', 2.0]]],
    [22.4, 27.9, [['You have not woken up yet.', 0]]],
    [288.0, 291.6, [['You thought you had woken from the dream.', 0]]],
    [292.0, 295.6, [['But it was not a dream.', 0]]],
    [296.0, 298.25, [['For even where you woke was someone’s dream.', 0]]]
  ];
  LD.PAL = { violet: 0x8f5bff, pink: 0xff72d2, lav: 0xc9b6ff, navy: 0x070826, blue: 0x4f7dff, ice: 0xdcecff, white: 0xffffff, gold: 0xd2ad55, lava: 0xff5a1e };
  function ext(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }
  LD.QUALITY = { high: ext(IL.QUALITY.high, { dof: 12, rays: 10 }), medium: ext(IL.QUALITY.medium, { dof: 8, rays: 6 }), low: ext(IL.QUALITY.low, { dof: 5, rays: 0 }) };
  // 천체 구조물(수호자)의 자리: 중심 높이 H, 큰 고리 반지름 R, 빛의 계단 A → B, 검이 떠 있는 곳 SWORD, 플레이어가 서는 곳 STAND
  var G = LD.G = { H: 36, R: 20, A: new V3(0, 0, 66), B: new V3(0, 34.7, 3.2), SWORD: new V3(0, 36, 0), STAND: 0.62, STEPS: 62 };

  // ---- 플레이어의 동선 ----------------------------------------------
  //   꿈길(30~110): -Z 로 뻗은 한 줄의 길. s = 걸어온 거리.  자각몽(110~): 구조물(원점)을 향해 -Z 로 걷는다.
  var sWay = IL.spline([[30, 0], [37, 9], [39.3, 11.7], [39.8, 11.95], [40.9, 11.95], [43, 14.4], [50, 27], [56, 45], [60, 68], [72, 160], [85, 258], [87.4, 271], [88.2, 272.6], [400, 272.6]]);
  var fallY = IL.spline([[99.2, 0], [99.8, -0.6], [101, -12], [103, -70], [106, -200], [109, -345], [110, -400]]);
  var runAt = IL.spline([[30, 0], [49.5, 0], [51, 0.3], [55.5, 0.55], [57.5, 1], [85.4, 1], [87.6, 0.1], [88.2, 0], [400, 0]]);
  var zA = IL.spline([[110, 520], [114.5, 520], [160, 468]]), zB = IL.spline([[160, 96], [192, 96], [210, 76], [222, 71], [236, 67.5], [241, 66]]);
  var uS1 = IL.spline([[241, 0], [250, 0.14]]), uS2 = IL.spline([[250, 0.91], [254.6, 1]]), zP = IL.spline([[254.6, 3.2], [257, 0.62], [400, 0.62]]);
  LD.sWay = sWay; LD.runAt = runAt;
  LD.posAt = function (t, o) {
    o.x = 0; o.y = 0;
    if (t < T.lucid) { var s = sWay(t) + 5 * ss(T.drop, T.drop + 3, t); o.x = 0.7 * Math.sin(s * 0.13) * (1 - ss(52, 64, s)); o.z = -s; if (t > T.drop) o.y = fallY(t); }
    else if (t < T.guardian) o.z = zA(t);
    else if (t < 241) o.z = zB(t);
    else if (t < 254.6) { var u = t < 250 ? uS1(t) : uS2(t); o.y = G.B.y * u; o.z = G.A.z + (G.B.z - G.A.z) * u; }
    else { o.y = G.B.y; o.z = zP(t) + 0.7 * ss(T.burst, T.burst + 0.6, t) * (1 - ss(271, 276, t)); }       // 각성의 충격에 반 걸음 밀려난다
    return o;
  };
  // 걸음의 위상(한 바퀴 = 두 걸음)과 속도를 미리 적분해 둔다 → 발이 미끄러지지 않고, 발소리도 같은 표에서 뽑는다
  var N = 300 * 60, PH = new Float32Array(N + 1), SP = new Float32Array(N + 1), steps = LD.steps = [];
  (function () {
    var a = {}, b = {}, i, t, v, run;
    for (i = 0; i <= N; i++) {
      t = i / 60; LD.posAt(t - 1 / 120, a); LD.posAt(t + 1 / 120, b);
      v = Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y) + (b.z - a.z) * (b.z - a.z)) * 60;
      if (v > 14 || (t > T.drop && t < T.lucid) || t < T.explore) v = 0;                      // 장면이 바뀌는 순간 · 추락 중에는 걷지 않는다
      run = t < T.lucid ? runAt(t) : 0; SP[i] = v;
      PH[i] = (i ? PH[i - 1] : 0) + 2 * PI * v / 60 / lerp(1.45, 3.1, run);
      if (i && Math.floor(PH[i] / PI) > Math.floor(PH[i - 1] / PI) && v > 0.3) steps.push({ t: t, run: run, lucid: t >= T.lucid });
    }
  })();
  function tab(A, t) { var x = sat(t / 300) * N, i = Math.min(N - 1, Math.floor(x)); return lerp(A[i], A[i + 1], x - i); }
  LD.playerAt = function (t, o) {
    LD.posAt(t, o);
    o.phase = tab(PH, t); o.speed = tab(SP, t); o.move = sat(o.speed / 0.6); o.run = t < T.lucid ? runAt(t) : 0;
    o.yaw = 0; o.headYaw = 0; o.headPitch = 0; o.reach = 0; o.fall = 0; o.tumble = 0; o.brace = 0; o.vis = t >= T.explore - 0.2 && t < T.after;
    if (t < T.lucid) {
      o.yaw = -0.09 * Math.cos(-o.z * 0.13) * (1 - ss(52, 64, -o.z));
      o.headYaw = 0.3 * Math.sin((t - 30) * 0.7) * pulse(30.5, 32, 35.5, 37, t) + 0.75 * pulse(39.5, 40.0, 40.2, 40.6, t) - 0.8 * pulse(40.25, 40.7, 40.9, 41.4, t) + 0.5 * pulse(37.1, 37.4, 37.9, 38.4, t);
      o.headPitch = 0.3 * pulse(43.5, 45.5, 48, 50, t) - 0.12 * pulse(88.5, 90, 97.5, 98.5, t) - 0.5 * pulse(98.2, 98.9, 99.2, 99.6, t);
      o.fall = ss(T.drop, T.drop + 0.9, t); o.tumble = o.fall * (0.5 + 0.22 * (t - T.drop));
    } else {
      o.headYaw = 0.7 * Math.sin((t - 110) * 0.62) * pulse(110.6, 112, 115, 117, t) + 0.28 * Math.sin(t * 0.21) * pulse(117, 120, 150, 156, t);
      o.headPitch = 0.16 * pulse(111, 113, 150, 158, t) + 0.4 * pulse(160, 162, 236, 241, t) + 0.3 * pulse(241, 243, 249.5, 250, t) + 0.12 * ss(262, 263, t);
      o.reach = ss(257.4, 260.3, t) * (1 - ss(T.burst, T.burst + 0.35, t)) + 0.75 * ss(279.2, 281.6, t);
      o.brace = pulse(T.burst, T.burst + 0.3, 267, 270, t);
    }
    return o;
  };

  // ---- 분위기 트랙: 색(대문자로 시작하는 이름) · 수치를 시간에 따라 잇는다 ----
  LD.track = function (keys) {
    var names = {}, prev = {}, k, out = {};
    function isC(n) { var c = n.charAt(0); return c >= 'A' && c <= 'Z'; }
    keys.forEach(function (K) { for (k in K[1]) names[k] = 1; });
    var data = keys.map(function (K) { var o = {}; for (k in names) { var v = K[1][k] !== undefined ? K[1][k] : (prev[k] || 0); prev[k] = v; o[k] = isC(k) ? col(v) : v; } return [K[0], o]; });
    for (k in names) out[k] = isC(k) ? new THREE.Color() : 0;
    return function (t) {
      var n = data.length, lo = 0, i;
      for (i = 1; i < n; i++) if (data[i][0] <= t) lo = i;
      var hi = Math.min(n - 1, lo + 1), a = data[lo][1], b = data[hi][1], u = hi === lo ? 0 : ss(data[lo][0], data[hi][0], t);
      for (var k2 in names) { if (isC(k2)) out[k2].copy(a[k2]).lerp(b[k2], u); else out[k2] = lerp(a[k2], b[k2], u); }
      return out;
    };
  };

  // ---- 직접 쓴 셰이더(바닥 · 벽돌)가 보는 조명: 감독이 매 프레임 조명 장치의 값을 옮겨 적는다 ----
  var L = LD.lit = { uHemiS: { value: new THREE.Color() }, uHemiG: { value: new THREE.Color() }, uSunD: { value: new V3(0, 1, 0) }, uSunC: { value: new THREE.Color() },
    uP0: { value: new THREE.Vector4() }, uP0C: { value: new THREE.Color() }, uP1: { value: new THREE.Vector4() }, uP1C: { value: new THREE.Color() }, uP2: { value: new THREE.Vector4() }, uP2C: { value: new THREE.Color() } };
  LD.LIT = [
    'uniform vec3 uHemiS; uniform vec3 uHemiG; uniform vec3 uSunD; uniform vec3 uSunC; uniform vec4 uP0; uniform vec3 uP0C; uniform vec4 uP1; uniform vec3 uP1C; uniform vec4 uP2; uniform vec3 uP2C;',
    'vec3 ldPt(vec3 P, vec3 N, vec4 Lp, vec3 C) { vec3 d = Lp.xyz - P; float r = length(d); float a = clamp(1.0 - r / max(Lp.w, 0.01), 0.0, 1.0); return C * a * a * max(dot(N, d / max(r, 0.001)), 0.0); }',
    'vec3 ldLight(vec3 P, vec3 N) { return mix(uHemiG, uHemiS, N.y * 0.5 + 0.5) + uSunC * max(dot(N, uSunD), 0.0) + ldPt(P, N, uP0, uP0C) + ldPt(P, N, uP1, uP1C) + ldPt(P, N, uP2, uP2C); }'].join('\n');
  LD.syncLit = function (rig) {
    var t = new V3();
    L.uHemiS.value.copy(rig.hemi.color).multiplyScalar(rig.hemi.intensity); L.uHemiG.value.copy(rig.hemi.groundColor).multiplyScalar(rig.hemi.intensity);
    L.uSunD.value.copy(rig.dir.position).sub(rig.dir.target.position).normalize(); L.uSunC.value.copy(rig.dir.color).multiplyScalar(rig.dir.intensity);
    [['uP0', 'uP0C'], ['uP1', 'uP1C'], ['uP2', 'uP2C']].forEach(function (n, i) { var p = rig.pl[i]; t.copy(p.position); L[n[0]].value.set(t.x, t.y, t.z, p.distance || 1e4); L[n[1]].value.copy(p.color).multiplyScalar(p.intensity); });
  };
  LD.H = 'float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }\nfloat h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\n';
  LD.W_VS = 'varying vec3 vW; varying vec2 vUv; varying float vFogZ; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vFogZ = -mv.z; gl_Position = projectionMatrix * mv; }';

  // ---- 재질 --------------------------------------------------------
  LD.stone = function (o) { return new THREE.MeshStandardMaterial(ext({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0.04 }, o || {})); };
  LD.glow = function (o) { return new THREE.MeshBasicMaterial(ext({ vertexColors: true }, o || {})); };
  LD.add = function (hex, k, o) { return new THREE.MeshBasicMaterial(ext({ color: col(hex, k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }, o || {})); };
  // 꼭짓점 색을 그대로(선형 값) 입힌다 — 1 을 넘기면 블룸이 번지는 발광체가 된다
  LD.tint = function (g, r, gg, b) { var n = g.attributes.position.count, a = new Float32Array(n * 3); for (var i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = gg; a[i * 3 + 2] = b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };

  // ---- 형상 --------------------------------------------------------
  LD.rock = function (r, seed, detail, amp) {            // 울퉁불퉁한 바위 (같은 자리의 꼭짓점은 같이 움직인다)
    var g = new THREE.IcosahedronGeometry(r, detail === undefined ? 1 : detail), p = g.attributes.position, v = new V3(), i;
    amp = amp === undefined ? 0.3 : amp;
    for (i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      var h = IL.hash(Math.round(v.x / r * 53) * 1.31 + Math.round(v.y / r * 53) * 7.77 + Math.round(v.z / r * 53) * 3.19 + seed);
      v.multiplyScalar(1 + (h - 0.5) * 2 * amp); p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  };
  LD.column = function (h, r) {                          // 받침 · 기둥 몸 · 머리 (바닥 가운데가 원점)
    return IL.merge([IL.xf(IL.box(r * 2.7, r * 0.5, r * 2.7), 0, r * 0.25, 0), IL.xf(IL.box(r * 2.3, r * 0.3, r * 2.3), 0, r * 0.65, 0),
      IL.xf(new THREE.CylinderGeometry(r * 0.86, r, h - r * 1.9, 14, 1), 0, r * 0.8 + (h - r * 1.9) / 2, 0),
      IL.xf(IL.box(r * 2.2, r * 0.35, r * 2.2), 0, h - r * 0.92, 0), IL.xf(IL.box(r * 2.8, r * 0.75, r * 2.8), 0, h - r * 0.375, 0)]);
  };
  LD.crystal = function (r, h) {                         // 길쭉한 육각 수정 (가운데가 원점)
    var g = IL.merge([IL.xf(new THREE.ConeGeometry(r, h * 0.42, 6, 1), 0, h * 0.29, 0), new THREE.CylinderGeometry(r, r * 0.86, h * 0.16, 6, 1, true), IL.xf(new THREE.ConeGeometry(r * 0.86, h * 0.42, 6, 1), 0, -h * 0.29, 0, PI, 0, 0)]);
    g.computeVertexNormals();
    return g;
  };
  LD.ribbon = function (pts, wf, seg) {                  // 곡선을 따라가는 납작한 빛의 띠 (uv.x = 길이, uv.y = 폭)
    var c = new THREE.CatmullRomCurve3(pts), n = seg || 48, pos = [], uv = [], idx = [], p = new V3(), tg = new V3(), i;
    for (i = 0; i <= n; i++) {
      var u = i / n, w = wf(u); c.getPoint(u, p); c.getTangent(u, tg); var nx = -tg.y, ny = tg.x, l = Math.sqrt(nx * nx + ny * ny) || 1; nx /= l; ny /= l;
      pos.push(p.x + nx * w, p.y + ny * w, p.z, p.x - nx * w, p.y - ny * w, p.z); uv.push(u, 0, u, 1);
      if (i < n) { var a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    return g;
  };
  LD.wire = function (geo, hex, k, op) {                 // 모서리만 남긴 빛의 도형
    var e = new THREE.EdgesGeometry(geo); geo.dispose();
    return new THREE.LineSegments(e, new THREE.LineBasicMaterial({ color: col(hex, k), transparent: true, opacity: op === undefined ? 1 : op, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  };

  // 바닥에 펼쳐지는 원형 마법진 (흰 선 — 색은 재질에서)
  LD.circleTex = function () {
    var tc = IL.textures; if (tc.ldCircle) return tc.ldCircle;
    var S = IL.q.tex >= 2048 ? 2048 : 1024, c = IL.canvas(S), g = c.getContext('2d'), R = S / 2, i, a, at = IL.glyphAtlas('rune').image, k = S / 2048;
    g.translate(R, R); g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineJoin = 'miter';
    function ring(r, w) { g.lineWidth = w * k; g.beginPath(); g.arc(0, 0, r * R, 0, 6.2832); g.stroke(); }
    function poly(n, step, r, w, rot) { g.lineWidth = w * k; g.beginPath(); for (var j = 0; j <= n; j++) { var an = (j * step) / n * 6.2832 + (rot || 0); g.lineTo(Math.cos(an) * r * R, Math.sin(an) * r * R); } g.stroke(); }
    function glyphs(n, r, sz, seed) { for (var j = 0; j < n; j++) { var cell = Math.floor(IL.hash(j * 3.3 + seed) * 64); g.save(); g.rotate(j / n * 6.2832); g.drawImage(at, (cell % 8) * 64, Math.floor(cell / 8) * 64, 64, 64, -sz * R / 2, -r * R - sz * R / 2, sz * R, sz * R); g.restore(); } }
    ring(0.975, 9); ring(0.945, 3); ring(0.81, 5); ring(0.785, 2); ring(0.6, 4); ring(0.585, 2); ring(0.37, 4); ring(0.13, 3);
    g.lineWidth = 3 * k; for (i = 0; i < 144; i++) { a = i / 144 * 6.2832; var r1 = i % 12 === 0 ? 0.905 : (i % 3 === 0 ? 0.925 : 0.935); g.beginPath(); g.moveTo(Math.cos(a) * 0.945 * R, Math.sin(a) * 0.945 * R); g.lineTo(Math.cos(a) * r1 * R, Math.sin(a) * r1 * R); g.stroke(); }
    glyphs(40, 0.862, 0.064, 1); glyphs(22, 0.692, 0.07, 7); glyphs(12, 0.48, 0.066, 13);
    poly(12, 5, 0.785, 3); poly(3, 1, 0.585, 3, -1.5708); poly(3, 1, 0.585, 3, 1.5708); poly(8, 3, 0.37, 3);
    for (i = 0; i < 6; i++) { a = i / 6 * 6.2832 + 0.5236; var x = Math.cos(a) * 0.48 * R, y = Math.sin(a) * 0.48 * R; g.lineWidth = 3 * k; g.beginPath(); g.arc(x, y, 0.055 * R, 0, 6.2832); g.stroke(); g.beginPath(); g.arc(x + 0.014 * R, y, 0.04 * R, 0, 6.2832); g.stroke(); g.beginPath(); g.arc(x, y, 0.012 * R, 0, 6.2832); g.fill(); }
    for (i = 0; i < 12; i++) { a = i / 12 * 6.2832; g.beginPath(); g.arc(Math.cos(a) * 0.81 * R, Math.sin(a) * 0.81 * R, 0.016 * R, 0, 6.2832); g.fill(); }
    return (tc.ldCircle = IL.tex(c));
  };
})(window);
