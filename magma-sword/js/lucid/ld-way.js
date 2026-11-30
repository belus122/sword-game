/*
 * ld-way.js — 꿈길 (30 ~ 110초): -Z 로 뻗은 한 줄의 길 위에 지나온 세계들이 이어 붙어 있다
 * ------------------------------------------------------------------
 *   s = 걸어온 거리 (z = -s).  0~12 꿈 · 9~17 오류 · 14~34 유적 · 30~50 지옥 · 46~72 뒤섞임 · 66~262 대회랑 · 262~276 절벽 · 그 아래 균열
 *   update(S): S = { t, wt(끊기는 시간), pp(플레이어 자리), camera, rig } — 안개 · 조명 · 하늘도 여기서 정한다.
 *   56~89초의 질주 구간(거대한 대회랑)은 ld-passage.js 가 맡는다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, IL = global.IL, LD = global.LD, T = LD.T, ss = IL.ss, sat = IL.sat, lerp = IL.lerp, pulse = IL.pulse, hit = IL.hit, col = IL.col, V3 = THREE.Vector3, PI = Math.PI, SH = IL.shared;

  var MOOD = LD.track([
    [30, { Fog: 0x1b1245, fogD: 0.036, Hs: 0x7466ff, Hg: 0x35174f, hI: 0.95, Dc: 0xff9fe0, dI: 0.75, Top: 0x02031a, Hor: 0x18103e, Glow: 0xff7fd8, glow: 0.09, star: 1, crack: 0, Crk: 0xb9c8ff, neb: 0.7 }],
    [42.6, {}],
    [44.6, { Fog: 0x10143a, fogD: 0.016, Hs: 0x8792cc, Hg: 0x1c1630, hI: 0.6, Dc: 0xcfc4ff, dI: 1.1, Top: 0x02030d, Hor: 0x141a44, glow: 0.02, crack: 1, neb: 0.4 }],
    [49.95, {}],
    [51.6, { Fog: 0x2c0705, fogD: 0.024, Hs: 0xff5a36, Hg: 0x260404, hI: 0.75, Dc: 0xff8a40, dI: 0.9, Top: 0x090202, Hor: 0x5a0d06, Glow: 0xff3a10, glow: 0.5, star: 0.1, crack: 0.5, Crk: 0xff5030, neb: 0.9 }],
    [56, {}],
    [60, { Fog: 0x0c0724, fogD: 0.0062, Hs: 0x8a7cf0, Hg: 0x3c1430, hI: 0.48, Dc: 0xe0d0ff, dI: 0.7, Top: 0x030214, Hor: 0x170c40, Glow: 0xc070ff, glow: 0.25, star: 1, crack: 0.45, Crk: 0xc9a8ff, neb: 0.9 }],
    [84, {}],
    [87, { Fog: 0x04040e, fogD: 0.005, Hs: 0x6068b8, Hg: 0x100e20, hI: 0.75, Dc: 0xa894ff, dI: 0.55, Top: 0x010108, Hor: 0x070616, glow: 0, star: 0.9, crack: 0, neb: 0.15 }],
    [90, {}], [98, { dI: 1.15 }],
    [100.5, { Fog: 0x0c0626, fogD: 0.0028, Hs: 0x1c1244, Hg: 0xb49cff, hI: 0.9, Dc: 0xd9c8ff, dI: 0.6, Top: 0x02020c, Hor: 0x100a30, star: 1, neb: 0.5 }],
    [110, {}]
  ]);
  var SUN = IL.splineN([[30, [-6, 10, -8]], [43, [-6, 10, -8]], [45, [5, 14, -3]], [50, [5, 14, -3]], [52, [0, 3.5, -10]], [57, [0, 3.5, -10]], [60, [2, 10, 2]], [85, [2, 10, 2]], [88, [0, 1.5, -30]], [99, [0, 1.5, -30]], [101, [0, -10, -3]], [110, [0, -10, -3]]]);
  LD.errAt = function (t) {            // 오류가 터지는 순간들 (0~1)
    return Math.max(pulse(37.15, 37.2, 37.4, 37.5, t), 0.7 * pulse(38.0, 38.05, 38.35, 38.5, t), pulse(39.3, 39.45, 40.5, 40.9, t) * (0.5 + 0.5 * (IL.hash(Math.floor(t * 7)) > 0.3 ? 1 : 0)), 0.8 * pulse(41.7, 41.75, 41.95, 42.1, t));
  };
  LD.segRot = function (i, t) {        // 복도 토막 i 가 지금까지 돌아간 횟수 (90도 단위, 물결처럼 번진다)
    var k = 0, d = (i - 16) * 0.035; for (var b = 0; b < LD.BEATS.length; b++) k += ss(LD.BEATS[b] + d, LD.BEATS[b] + d + 0.85, t); return k;
  };

  function arch(w, h, d, th) { return IL.merge([IL.xf(IL.box(th, h, d), -w / 2, h / 2, 0), IL.xf(IL.box(th, h, d), w / 2, h / 2, 0), IL.xf(IL.box(w + th * 1.7, th, d * 1.15), 0, h + th / 2, 0)]); }
  function stairs(n, w, rise, run) { var l = []; for (var i = 0; i < n; i++) l.push(IL.xf(IL.box(w, rise * (i + 1), run), 0, rise * (i + 1) / 2, -i * run)); return IL.merge(l); }
  function statue(H) {                 // 검을 짚고 선 두건의 거상
    var pts = [[0.26, 0], [0.24, 0.05], [0.2, 0.3], [0.14, 0.55], [0.17, 0.74], [0.19, 0.79], [0.07, 0.83], [0.06, 0.87]].map(function (p) { return new THREE.Vector2(p[0] * H, p[1] * H); });
    return IL.merge([new THREE.LatheGeometry(pts, 9), IL.xf(new THREE.IcosahedronGeometry(0.072 * H, 1), 0, 0.915 * H, 0.012 * H), IL.xf(new THREE.IcosahedronGeometry(0.095 * H, 1), 0, 0.925 * H, -0.02 * H, 0, 0, 0, 1, 1.05, 1.1),
      IL.xf(IL.box(0.07 * H, 0.3 * H, 0.08 * H), -0.11 * H, 0.64 * H, 0.11 * H, -0.5, 0, -0.55), IL.xf(IL.box(0.07 * H, 0.3 * H, 0.08 * H), 0.11 * H, 0.64 * H, 0.11 * H, -0.5, 0, 0.55),
      IL.xf(IL.box(0.036 * H, 0.6 * H, 0.02 * H), 0, 0.28 * H, 0.2 * H), IL.xf(IL.box(0.17 * H, 0.026 * H, 0.032 * H), 0, 0.55 * H, 0.2 * H), IL.xf(IL.box(0.72 * H, 0.08 * H, 0.72 * H), 0, -0.04 * H, 0)]);
  }
  LD.statue = statue;
  var NOISE_FS = [LD.H,
    'uniform float uEt; uniform float uErr; varying vec2 vUv;',
    'void main() {',
    '  float on = step(0.4, h2(floor(vUv * vec2(4.0, 3.0)) + uEt * 1.7)) * uErr; if (on < 0.02) discard;',
    '  vec2 g = floor(vUv * vec2(20.0, 13.0)); float s = h2(g + uEt); if (s < 0.42) discard;',
    '  vec3 c = mix(vec3(1.7, 0.4, 1.4), vec3(0.3, 0.7, 2.3), step(0.5, h2(g * 1.3 + uEt))); if (s > 0.9) c = vec3(2.8);',
    '  gl_FragColor = vec4(c * on, 1.0);',
    '}'].join('\n');

  LD.Way = function (env) {
    var self = this, g = this.group = new THREE.Group(), r = IL.rng(2400), q = IL.q, i, j, x, z, h, m;
    var stoneM = LD.stone(), glowM = LD.glow(), glowTex = IL.glowTex();
    this.u = {};
    function mesh(list, mat, parent) { var o = new THREE.Mesh(IL.merge(list), mat || stoneM); (parent || g).add(o); return o; }
    function P(geo, hex, vary) { return IL.paint(geo, hex, vary === undefined ? 0.28 : vary, r); }
    function spr(parent, hex, k, op, sc, x, y, z) { var s = IL.sprite(glowTex, col(hex, k), op, sc); s.position.set(x, y, z); parent.add(s); return s; }

    // ---- 하늘 ----
    var skyU = this.skyU = { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlowD: { value: new V3(0, 0.3, -1).normalize() }, uGlowC: { value: new THREE.Color() }, uCrack: { value: 0 }, uCrackC: { value: new THREE.Color() }, uNeb: { value: 0 }, uTime: { value: 0 } };
    var sky = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), new THREE.ShaderMaterial({ uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); gl_Position = p.xyww; }',
      fragmentShader: [IL.GLSL_NOISE,
        'uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uGlowD; uniform vec3 uGlowC; uniform float uCrack; uniform vec3 uCrackC; uniform float uNeb; uniform float uTime; varying vec3 vD;',
        'void main() {',
        '  vec3 d = normalize(vD);',
        '  vec3 c = mix(uHor, uTop, smoothstep(-0.05, 0.55, d.y)); c = mix(c, uHor * 0.22, smoothstep(0.0, -0.5, d.y));',
        '  float n = ilfbm(d * 2.6 + vec3(0.0, 0.0, uTime * 0.012));',
        '  c += uHor * 0.8 * smoothstep(0.45, 0.9, n) * uNeb;',
        '  c += uGlowC * (2.0 * pow(max(dot(d, uGlowD), 0.0), 60.0) + 0.5 * pow(max(dot(d, uGlowD), 0.0), 7.0));',
        '  float cx = d.x * 1.25 + 0.16 * sin(d.z * 5.0 + 1.0) + 0.2 * (iln(vec3(d.z * 9.0, 1.0, 0.0)) - 0.5) + 0.09 * (iln(vec3(d.z * 33.0, 2.0, 0.0)) - 0.5) + 0.035 * (iln(vec3(d.z * 90.0, 3.0, 0.0)) - 0.5) - 0.16;',          // 하늘을 가로지르는 균열
        '  float w = 0.007 + 0.02 * (0.5 + 0.5 * sin(d.z * 3.0 + 0.7)), up = smoothstep(0.04, 0.3, d.y);',
        '  float br = smoothstep(0.005, 0.0, abs(cx - 0.1 - 0.32 * (d.z + 0.25))) * step(-0.25, d.z) * step(d.z, 0.2);',
        '  c += uCrackC * uCrack * up * (smoothstep(w, w * 0.3, abs(cx)) * 7.0 + exp(-abs(cx) * 10.0) * 0.5 + br * 3.0);',
        '  gl_FragColor = vec4(c, 1.0);',
        '}'].join('\n') }));
    sky.frustumCulled = false; sky.renderOrder = -10; g.add(sky);
    var stars = this.stars = new IL.StarField(Math.floor(1300 * q.part), { seed: 41, size: 3.0, place: function (n, rr, o) { var d = new V3(rr() - 0.5, rr() * 0.9 - 0.25, rr() - 0.5).normalize().multiplyScalar(600); o[0] = d.x; o[1] = d.y; o[2] = d.z; o[3] = -10; } });
    g.add(stars.points);

    // ---- 바닥: 한 장의 판 위에 꿈(젖은 유리) · 유적(석판) · 지옥(용암 균열)을 거리와 시간에 따라 섞는다 ----
    var gu = this.gu = { uTime: { value: 0 }, uTop: skyU.uTop, uHor: skyU.uHor, uGlowD: skyU.uGlowD, uGlowC: skyU.uGlowC, uHellR: { value: 0 }, uCol: { value: -1e3 }, uFogC: SH.uFogC, uFogD: SH.uFogD };
    for (var k in LD.lit) gu[k] = LD.lit[k];
    var ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 118).rotateX(-PI / 2), new THREE.ShaderMaterial({ uniforms: gu, vertexShader: LD.W_VS,
      fragmentShader: [IL.GLSL_NOISE, LD.H, LD.LIT, IL.FOG_PARS,
        'uniform float uTime; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uGlowD; uniform vec3 uGlowC; uniform float uHellR; uniform float uCol; varying vec3 vW;',
        'void main() {',
        '  vec2 p = vW.xz; float s = -vW.z;',
        '  if (s < uCol - 9.0 * h2(floor(p / 2.4))) discard;',                                                       // 지나온 길이 뒤에서 떨어져 나간다
        '  vec3 V = normalize(cameraPosition - vW);',
        // 꿈: 젖은 유리 같은 바닥 — 하늘 · 별 · 분홍빛이 비친다
        '  vec3 N = normalize(vec3(0.03 * sin(p.x * 1.7 + uTime * 0.6) + 0.02 * sin(p.y * 2.3 - uTime * 0.4), 1.0, 0.03 * sin(p.y * 1.3 + uTime * 0.5)));',
        '  vec3 R = reflect(-V, N); float fr = 0.05 + 0.95 * pow(clamp(1.0 - V.y, 0.0, 1.0), 4.0);',
        '  vec3 skyR = mix(uHor, uTop, smoothstep(0.0, 0.6, R.y)) + uGlowC * pow(max(dot(R, uGlowD), 0.0), 30.0) * 3.0;',
        '  vec2 sg = R.xz / (R.y + 0.25) * 16.0; float st = step(0.987, h2(floor(sg))) * (0.6 + 0.4 * sin(uTime * 2.0 + h2(floor(sg)) * 40.0));',
        '  float px = 0.7 * sin(s * 0.13) * (1.0 - smoothstep(52.0, 64.0, s));',
        '  vec3 dream = vec3(0.006, 0.006, 0.02) + fr * (skyR + vec3(0.8, 0.75, 1.0) * st * 0.5) + vec3(0.14, 0.1, 0.26) * exp(-pow((p.x - px) / 1.5, 2.0)) * 0.22;',
        // 유적: 금 간 석판
        '  vec2 q = p / 2.4, f = fract(q); float e = smoothstep(0.0, 0.035, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));',
        '  vec3 alb = vec3(0.2, 0.18, 0.3) * (0.55 + 0.6 * h2(floor(q))) * (0.7 + 0.5 * iln(vec3(p * 1.7, 0.0))) * (0.3 + 0.7 * e);',
        '  vec3 ruin = alb * ldLight(vW, vec3(0.0, 1.0, 0.0));',
        // 지옥: 검은 화산암과 용암 균열
        '  float n = ilfbm(vec3(p * 0.21, 1.0)), n2 = ilfbm(vec3(p * 0.66, 9.0));',
        '  float ck = 1.0 - smoothstep(0.0, 0.03, abs(n - 0.5)), ck2 = 1.0 - smoothstep(0.0, 0.016, abs(n2 - 0.5));',
        '  vec3 hell = vec3(0.03, 0.022, 0.024) * (0.5 + iln(vec3(p * 2.2, 3.0))) * ldLight(vW, vec3(0.0, 1.0, 0.0))',
        '    + vec3(3.0, 0.5, 0.06) * (ck + 0.45 * ck2) * (0.7 + 0.3 * sin(uTime * 2.2 + n * 30.0)) + vec3(0.55, 0.05, 0.0) * smoothstep(0.13, 0.0, abs(n - 0.5));',
        '  float wR = smoothstep(11.0, 15.5, s);',
        '  float wH = (1.0 - smoothstep(uHellR - 4.0, uHellR, abs(s - 31.0))) * step(0.01, uHellR);',
        '  wH *= mix(1.0, smoothstep(-0.6, 0.6, p.x + 0.8 * sin(s * 0.3)), smoothstep(50.0, 62.0, s));',               // 뒤섞이는 구간: 오른쪽만 지옥
        '  vec3 c = mix(mix(dream, ruin, wR), hell, wH);',
        '  ' + IL.FOG_F + ' gl_FragColor = vec4(mix(c, uFogC, fogF), 1.0);',
        '}'].join('\n') }));
    ground.position.set(0, 0, -13); ground.frustumCulled = false; g.add(ground); this.ground = ground;

    // ---- 꿈: 떠 있는 바위와 건축물 · 분홍 등불 · 보랏빛 안개 ----
    var dream = this.dream = new THREE.Group(), floatA = this.floatA = new THREE.Group(); g.add(dream); dream.add(floatA);
    var fix = [], flo = [], lampG = [], DS = 0x3d3776;
    function lamp(parent, x, y, z) { lampG.push(IL.xf(LD.tint(new THREE.SphereGeometry(0.13, 8, 6), 2.6, 0.8, 1.9), x, y, z)); spr(parent, LD.PAL.pink, 1, 0.5, 2.6, x, y, z); }
    for (i = 0; i < 9; i++) { x = (i % 2 ? 1 : -1) * (5 + r() * 13); z = 26 - i * 4.6 + r() * 2; h = 4 + r() * 5; var ay = 2 + r() * 12; flo.push(IL.xf(P(arch(3 + r() * 3, h, 0.9, 0.7), DS), x, ay, z, (r() - 0.5) * 0.4, r() * PI, (r() - 0.5) * 0.5)); if (i % 2 === 0) lamp(floatA, x, ay + h * 0.75, z); }
    for (i = 0; i < 4; i++) flo.push(IL.xf(P(stairs(8, 2.2, 0.42, 0.7), DS), (i % 2 ? 1 : -1) * (8 + r() * 9), 3 + r() * 9, 18 - i * 8, (r() - 0.5) * 0.3, r() * 6.3, (r() - 0.5) * 0.3));
    for (i = 0; i < 5; i++) { x = (i % 2 ? 1 : -1) * (15 + r() * 14); z = 20 - i * 8; h = 14 + r() * 9; fix.push(IL.xf(P(IL.merge([IL.xf(IL.box(3.4, h, 3.4), 0, h / 2, 0), IL.xf(IL.box(4.2, 0.6, 4.2), 0, h * 0.7, 0), IL.xf(new THREE.ConeGeometry(2.9, 4.5, 4, 1), 0, h + 2.25, 0, 0, PI / 4, 0)]), 0x2e2a60), x, -3 + r() * 3, z, 0, r(), (r() - 0.5) * 0.12)); }
    [[-3.3, 3.5], [3.5, -2.5], [-3.6, -6.8]].forEach(function (d, n) { fix.push(IL.xf(P(arch(1.7, 3.3, 0.5, 0.36), 0x4a4488), d[0], 0, d[1], 0, (n % 2 ? -1 : 1) * 0.5, 0)); lamp(dream, d[0], 3.05, d[1]); });
    for (i = 0; i < 24; i++) { var rs = 1 + r() * 2.8; flo.push(IL.xf(P(LD.rock(rs, i * 7.1, 1), 0x35306a), (r() > 0.5 ? 1 : -1) * (4.5 + r() * 24), 3 + r() * 20, 30 - r() * 44, r(), r() * 6, r(), 1, 0.55 + r() * 0.3, 1)); }
    for (i = 0; i < 5; i++) { var fw = 1.6 + r() * 1.5; flo.push(IL.xf(P(IL.merge([arch(fw, fw * 1.3, 0.3, 0.26), IL.xf(IL.box(fw + 0.44, 0.26, 0.34), 0, -0.13, 0)]), 0x4a4488), (r() - 0.5) * 30, 5 + r() * 10, 20 - r() * 30, r() - 0.5, r() * 6, r() - 0.5)); }
    mesh(fix, stoneM, dream); mesh(flo, stoneM, floatA); mesh(lampG, glowM, dream);
    for (i = 0; i < 12; i++) spr(dream, 0x6a4cff, 1, 0.04, 18 + r() * 14, (i % 2 ? 1 : -1) * (6 + r() * 16), 1 + r() * 2.5, 26 - i * 3.6);

    // ---- 오류: 깨지는 벽 · 모습이 바뀌는 건물 · 디지털 노이즈로 변한 공간 ----
    var eu = this.eu = { uErr: { value: 0 }, uEt: { value: 0 }, uFogC: SH.uFogC, uFogD: SH.uFogD }; for (k in LD.lit) eu[k] = LD.lit[k];
    var bricks = [], M4 = new THREE.Matrix4(), Qy = IL.QY(PI / 2), one = new V3(1, 1, 1), pv = new V3();
    for (i = 0; i < 11; i++) for (j = 0; j < 8; j++) { if (i >= 4 && i <= 6 && j < 5) continue; if (j > 5 && r() > 0.5) continue; bricks.push([-3.7, 0.26 + j * 0.5, -8.4 - i * 0.8 - (j % 2) * 0.4]); }
    for (i = 0; i < 9; i++) for (j = 0; j < 6 - Math.floor(r() * 3) - (i > 5 ? 2 : 0); j++) bricks.push([4.3, 0.26 + j * 0.5, -9.2 - i * 0.8 - (j % 2) * 0.4]);
    var bm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.78, 0.48, 0.52), new THREE.ShaderMaterial({ uniforms: eu, extensions: { derivatives: true },
      vertexShader: [LD.H,
        'attribute float aId; uniform float uErr; uniform float uEt; varying vec3 vW; varying float vN; varying vec2 vUv; varying float vFogZ; varying float vId;',
        'void main() {',
        '  float on = step(1.0 - uErr * 0.75, h1(aId * 3.1 + uEt));',
        '  vec3 off = (vec3(h1(aId + uEt * 13.0), h1(aId * 1.7 + uEt * 7.0), h1(aId * 2.3 + uEt * 3.0)) - 0.5) * vec3(2.6, 1.8, 2.6) * on;',
        '  vec4 w = modelMatrix * instanceMatrix * vec4(position * (1.0 + on * (h1(aId + uEt) - 0.35) * 1.2), 1.0); w.xyz += off;',
        '  vW = w.xyz; vUv = uv; vId = aId; vN = step(1.0 - uErr * 0.6, h1(aId * 5.3 + uEt * 2.0));',
        '  vec4 mv = viewMatrix * w; vFogZ = -mv.z; gl_Position = projectionMatrix * mv;',
        '}'].join('\n'),
      fragmentShader: [LD.H, LD.LIT, IL.FOG_PARS,
        'uniform float uEt; varying vec3 vW; varying float vN; varying vec2 vUv; varying float vId;',
        'void main() {',
        '  vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));',
        '  vec3 c = vec3(0.17, 0.15, 0.33) * (0.65 + 0.7 * h1(vId * 9.1)) * ldLight(vW, N);',
        '  if (vN > 0.5) { float s = h2(floor(vUv * 5.0) + floor(uEt * 3.0) + vId); c = mix(vec3(0.02), mix(vec3(2.4, 0.5, 1.8), vec3(0.4, 0.8, 2.6), step(0.5, h1(vId + uEt))), step(0.45, s)); if (s > 0.86) c = vec3(3.0); }',
        '  ' + IL.FOG_F + ' gl_FragColor = vec4(mix(c, uFogC, fogF), 1.0);',
        '}'].join('\n') }), bricks.length);
    var ids = new Float32Array(bricks.length);
    bricks.forEach(function (b, n) { M4.compose(pv.set(b[0], b[1], b[2]), Qy, one); bm.setMatrixAt(n, M4); ids[n] = n + 1; });
    bm.geometry.setAttribute('aId', new THREE.InstancedBufferAttribute(ids, 1)); bm.frustumCulled = false; dream.add(bm);
    var mA = new THREE.Mesh(P(IL.merge([IL.xf(IL.box(3, 9, 3), 0, 4.5, 0), IL.xf(IL.box(3.8, 0.5, 3.8), 0, 6.4, 0), IL.xf(new THREE.ConeGeometry(2.6, 4, 4, 1), 0, 11, 0, 0, PI / 4, 0)]), 0x3d3776), stoneM);
    var mbL = []; for (i = 0; i < 9; i++) { var cs = 3.4 - i * 0.32; mbL.push(IL.xf(IL.box(cs, cs * 0.55, cs), (r() - 0.5) * 1.5, 12.5 - i * 1.35, (r() - 0.5) * 1.5, 0, r(), 0)); }
    var mB = new THREE.Mesh(P(IL.merge(mbL), 0x4a4488), stoneM);
    mA.position.set(-10, 0, -15.5); mB.position.copy(mA.position); dream.add(mA, mB); this.morph = [mA, mB];
    var nu = this.nu = { uErr: eu.uErr, uEt: eu.uEt }, noiseM = new THREE.ShaderMaterial({ uniforms: nu, vertexShader: IL.UV_VS, fragmentShader: NOISE_FS, side: THREE.DoubleSide, fog: false });
    this.noise = new THREE.Group(); dream.add(this.noise);
    [[-2.2, 2.6, -13.5, 4, 3, 0.5], [3.2, 1.8, -11.5, 3, 3.4, -0.7], [0, 6, -18, 9, 4, 0], [-6.5, 4, -10.5, 5, 6, 1.2], [7, 5, -16, 6, 5, -1.0], [0.5, 0.05, -14.5, 5, 5, 0]].forEach(function (d, n) {
      var pm = new THREE.Mesh(new THREE.PlaneGeometry(d[3], d[4]), noiseM); pm.position.set(d[0], d[1], d[2]); if (n === 5) pm.rotation.x = -PI / 2; else pm.rotation.y = d[5]; self.noise.add(pm); });

    // ---- 유적: 거대한 기둥 · 무너진 들보 · 거상 · 떠 있는 석조 파편 ----
    var ruins = this.ruins = new THREE.Group(), rl = [], RS = 0x6c6a7e; g.add(ruins);
    for (i = 0; i < 8; i++) {
      x = (i % 2 ? 1 : -1) * 8.6; z = -(15.5 + Math.floor(i / 2) * 6.2); var broken = i === 3 || i === 4; h = broken ? 8 + r() * 5 : 24 + r() * 9;
      rl.push(IL.xf(P(LD.column(h, 1.5), RS), x, 0, z));
      if (broken) { rl.push(IL.xf(P(new THREE.CylinderGeometry(1.3, 1.3, 4.5, 14, 1), RS), x * 0.62, 1.3, z + 2.2, PI / 2, 0.5, 0.2)); rl.push(IL.xf(P(new THREE.CylinderGeometry(1.3, 1.3, 2.6, 14, 1), RS), x * 1.25, 1.0, z - 2.5, 0.3, 0, 1.4)); }
    }
    rl.push(IL.xf(P(IL.box(11, 2.2, 2.6), RS), -4.4, 26.5, -15.5, 0, 0, 0.1), IL.xf(P(IL.box(7, 2.2, 2.6), RS), 6, 27, -27.9, 0, 0.1, -0.16), IL.xf(P(IL.box(20.5, 2.4, 2.8), RS), 0, 28, -34.1));
    rl.push(IL.xf(P(statue(19), 0x4b4670), -15.5, 1.5, -24, 0, PI / 2, 0), IL.xf(P(statue(19), 0x4b4670), 15.5, 1.5, -21.5, 0, -PI / 2, 0.05));
    for (i = 0; i < 16; i++) rl.push(IL.xf(P(LD.rock(0.5 + r() * 1.2, i * 3.3 + 50, 1), RS), (r() > 0.5 ? 1 : -1) * (3 + r() * 11), 0.2, -(13 + r() * 21), r(), r() * 6, r()));
    mesh(rl, stoneM, ruins);
    var debG = P(LD.rock(1, 91, 1, 0.32), RS, 0.3), slabG = P(IL.box(1.8, 0.5, 1.2), RS, 0.3);
    this.deb = []; var debA = new THREE.InstancedMesh(debG, stoneM, 30), debB = new THREE.InstancedMesh(slabG, stoneM, 22); debA.frustumCulled = debB.frustumCulled = false; ruins.add(debA, debB);
    for (i = 0; i < 52; i++) this.deb.push({ m: i < 30 ? debA : debB, n: i < 30 ? i : i - 30, p: new V3((r() > 0.5 ? 1 : -1) * (2.5 + r() * 20), 4 + r() * 30, -(11 + r() * 25)), a: new V3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), sp: 0.1 + r() * 0.3, ph: r() * 6.3, s: 0.4 + r() * 1.7 });
    this.ruinGlow = [spr(ruins, LD.PAL.blue, 1.2, 0.5, 16, -10, 9, -21), spr(ruins, LD.PAL.violet, 1.2, 0.5, 18, 9.5, 12, -28.5), spr(ruins, LD.PAL.ice, 1, 0.3, 30, 3, 36, -26)];

    // ---- 지옥: 솟아오르는 화산암 · 무너지는 문 · 불길 · 붉은 연기 ----
    var hell = this.hell = new THREE.Group(), spikes = this.spikes = new THREE.Group(), hl = []; g.add(hell); hell.add(spikes);
    for (i = 0; i < 36; i++) {
      h = 4 + r() * r() * 24; var cg = new THREE.ConeGeometry(0.8 + h * 0.1 + r(), h, 6, 3), cp = cg.attributes.position;
      for (j = 0; j < cp.count; j++) { var hh = IL.hash(Math.round(cp.getX(j) * 31) + Math.round(cp.getY(j) * 17) * 3.1 + Math.round(cp.getZ(j) * 29) * 7.3 + i); if (cp.getY(j) < h * 0.49) { cp.setX(j, cp.getX(j) * (0.75 + hh * 0.6)); cp.setZ(j, cp.getZ(j) * (0.75 + IL.hash(hh * 91) * 0.6)); } }
      cg.computeVertexNormals();
      hl.push(IL.xf(P(cg, 0x16101a, 0.5), (i % 2 ? 1 : -1) * (4.6 + r() * 22), h / 2 - 0.3, -(29.5 + r() * 21), (r() - 0.5) * 0.24, r() * 6, (r() - 0.5) * 0.24));
    }
    mesh(hl, stoneM, spikes);
    this.gate = []; var blockG = P(IL.box(3.6, 5.6, 3.6, 0.2), 0x241e30, 0.3), lintG = P(IL.box(21, 3, 3.8, 0.2), 0x241e30, 0.3);
    for (i = 0; i < 8; i++) { m = new THREE.Mesh(blockG, stoneM); m.userData.home = new V3((i < 4 ? -1 : 1) * 8.7, 2.8 + (i % 4) * 5.6, -44); m.userData.t0 = 52.5 + (3 - i % 4) * 0.5 + (i < 4 ? 0 : 1.6); m.userData.sx = i < 4 ? 1 : -1; hell.add(m); this.gate.push(m); }
    m = new THREE.Mesh(lintG, stoneM); m.userData.home = new V3(0, 23.9, -44); m.userData.t0 = 54.5; m.userData.sx = 0.3; hell.add(m); this.gate.push(m);
    var fu = this.fu = { uTime: { value: 0 }, uOn: { value: 0 } }, fN = 28, fire = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), new THREE.ShaderMaterial({ uniforms: fu, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      vertexShader: ['varying vec2 vUv; varying float vS;', 'void main() {', '  vec3 c = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float sc = length(instanceMatrix[0].xyz); vS = c.x * 3.1 + c.z;',
        '  vec3 rt = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));', '  vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(c + rt * position.x * sc + vec3(0.0, position.y * sc * 1.9, 0.0), 1.0);', '}'].join('\n'),
      fragmentShader: [IL.GLSL_NOISE, 'uniform float uTime; uniform float uOn; varying vec2 vUv; varying float vS;', 'void main() {',
        '  float n = ilfbm(vec3(vUv.x * 3.0, vUv.y * 2.4 - uTime * 2.3, vS));',
        '  float sh = (1.0 - vUv.y) * smoothstep(0.5, 0.08, abs(vUv.x - 0.5) + vUv.y * 0.22);',
        '  float f = smoothstep(0.24, 0.9, sh + (n - 0.5) * 0.85) * uOn;',
        '  gl_FragColor = vec4(mix(vec3(1.7, 0.12, 0.02), vec3(3.2, 1.7, 0.4), f * f) * f, 1.0);', '}'].join('\n') }), fN);
    for (i = 0; i < fN; i++) { var fs = 1.1 + r() * 2.6; M4.compose(pv.set((i % 2 ? 1 : -1) * (2.6 + r() * 12), 0, -(28.5 + r() * 23)), new THREE.Quaternion(), new V3(fs, fs, fs)); fire.setMatrixAt(i, M4); }
    fire.frustumCulled = false; hell.add(fire);
    this.smoke = []; for (i = 0; i < 9; i++) this.smoke.push(spr(hell, 0xff2a08, 0.6, 0.12, 22 + r() * 12, (r() - 0.5) * 36, 5 + r() * 12, -(30 + r() * 20)));
    this.embers = new IL.Dust(Math.floor(900 * q.part), 40, { seed: 5, size: 0.075, color: col(0xff6a20, 2.6), drift: [0.2, 1.5, 0.1] }); g.add(this.embers.points);

    // ---- 뒤섞임: 네 세계의 조각들 — 지나가면 뒤에서 무너진다 ----
    var mix = this.mix = new THREE.Group(); g.add(mix); this.chunks = [];
    var cGeo = [P(LD.column(15, 1.0), RS), P(new THREE.ConeGeometry(1.8, 13, 6, 2).translate(0, 6.5, 0), 0x16101a, 0.5), P(LD.rock(1.8, 5, 1), 0x35306a), P(arch(3.4, 5.5, 0.9, 0.7), DS)];
    for (i = 0; i < 30; i++) { var kind = i % 4; m = new THREE.Mesh(cGeo[kind], stoneM); m.scale.setScalar(1.5 + r() * 1.1); m.userData = { s: 47 + i * 0.85 + r(), home: new V3((i % 2 ? 1 : -1) * (9 + r() * 19), kind === 2 ? 6 + r() * 18 : (kind === 3 ? r() * 12 : 0), 0), rot: new V3((r() - 0.5) * 0.3, r() * 6, (r() - 0.5) * 0.3), ax: r() - 0.5 }; m.userData.home.z = -m.userData.s; mix.add(m); this.chunks.push(m); }

    // ---- 대회랑: 달리는 구간의 거대한 구조물은 ld-passage.js 가 만든다 (벽 대신 떠 있는 오류의 조각) ----
    var pu = this.pu = { uErr: { value: 0.75 }, uEt: { value: 0 } }, panelM = new THREE.ShaderMaterial({ uniforms: pu, vertexShader: IL.UV_VS, fragmentShader: NOISE_FS, side: THREE.DoubleSide, fog: false });
    this.passage = new LD.Passage(env, panelM); g.add(this.passage.group);
    var E = new THREE.Euler(), Q = new THREE.Quaternion();

    // ---- 절벽 · 먼 보랏빛 · 균열 · 추락하는 공간 ----
    var cliff = this.cliff = new THREE.Group(); g.add(cliff);
    var shp = new THREE.Shape(); [[-13, -254], [-14.5, -262], [-9, -267], [-5.2, -270.2], [-2.6, -271.2], [2.7, -271], [6.2, -269], [10.5, -265], [14, -259], [13, -254]].forEach(function (p, n) { if (n) shp.lineTo(p[0], p[1]); else shp.moveTo(p[0], p[1]); });
    var cl = [P(new THREE.ExtrudeGeometry(shp, { depth: 4, bevelEnabled: false }).rotateX(PI / 2), 0x2d2a48)];
    for (i = 0; i < 16; i++) { h = 26 + r() * 40; cl.push(IL.xf(P(LD.rock(1, i * 9 + 7, 1, 0.34), 0x211f38), (r() - 0.5) * 22, -4.5 - h * 1.36, -(255 + r() * 12), 0, r() * 6, 0, 4.5 + r() * 4, h, 4.5 + r() * 4)); }
    cl.push(IL.xf(P(LD.column(13, 0.9), RS), -5.6, 0, -262.5), IL.xf(P(LD.column(8, 0.9), RS), 5.6, 0, -262.5, 0, 0, 0.06), IL.xf(P(IL.box(5.5, 1.2, 1.9), RS), -3.6, 13.3, -262.5, 0, 0, -0.1));
    mesh(cl, stoneM, cliff);
    this.tips = []; var tipG = P(IL.box(1, 1, 1), 0x2d2a48, 0.3);
    [[-1.7, -272.1, 1.9, 1.7, 2.1], [0.1, -272.2, 1.7, 2.0, 2.2], [1.8, -272, 1.9, 1.6, 2.0], [-0.9, -273.9, 1.8, 1.5, 1.6], [0.9, -274, 1.7, 1.7, 1.7], [0.05, -275.5, 1.5, 1.3, 1.5], [0.15, -276.6, 0.9, 0.9, 0.9]].forEach(function (d, n) {
      var tm = new THREE.Mesh(tipG, stoneM); tm.scale.set(d[2], d[3], d[4]); tm.userData = { home: new V3(d[0], -d[3] / 2, d[1]), t0: T.drop - 0.12 + n * 0.05, ax: new V3(IL.hash(n) - 0.5, IL.hash(n + 9) - 0.5, IL.hash(n + 5) - 0.5) }; cliff.add(tm); self.tips.push(tm); });
    this.far = spr(cliff, LD.PAL.violet, 1.5, 0, 420, 0, -40, -1300); this.far.material.fog = false;
    this.farStar = new IL.Star(); this.farStar.u.uBlue.value.copy(col(LD.PAL.violet, 2.4)); this.farStar.mesh.position.set(0, -40, -1300); cliff.add(this.farStar.mesh);
    var ru = this.ru = { uOpen: { value: 0 }, uTime: { value: 0 } };
    var rift = this.rift = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600).rotateX(-PI / 2), new THREE.ShaderMaterial({ uniforms: ru, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, vertexShader: LD.W_VS,
      fragmentShader: [IL.GLSL_NOISE, 'uniform float uOpen; uniform float uTime; varying vec3 vW;', 'void main() {',
        '  vec2 p = vW.xz; float n = iln(vec3(p.x * 0.006, 1.0, 3.0)) - 0.5, n2 = iln(vec3(p.x * 0.05, 5.0, uTime * 0.2)) - 0.5;',
        '  float d = abs(p.y + 300.0 - n * 240.0 * smoothstep(120.0, 600.0, abs(p.x)) - n2 * 22.0);',
        '  float w = uOpen * (16.0 + 26.0 * iln(vec3(p.x * 0.017, 9.0, 0.0))) * (1.0 - smoothstep(500.0, 1150.0, abs(p.x)));',
        '  float core = smoothstep(w, w * 0.45, d), k = min(uOpen, 1.0);',
        '  vec3 c = vec3(3.4, 3.1, 4.2) * core + vec3(1.0, 0.4, 2.0) * exp(-d / (30.0 + 70.0 * uOpen)) * k * 0.7 + vec3(1.4, 0.4, 1.2) * exp(-d / (8.0 + 12.0 * uOpen)) * k * 0.7;',
        '  gl_FragColor = vec4(c, 1.0);', '}'].join('\n') }));
    rift.position.set(0, -430, -300); rift.frustumCulled = false; g.add(rift);
    var fall = this.fall = new THREE.Group(); g.add(fall);
    var fr = new THREE.InstancedMesh(P(LD.rock(1, 33, 1, 0.34), 0x2d2a48, 0.3), stoneM, 150); fr.frustumCulled = false; fall.add(fr);
    for (i = 0; i < 150; i++) { var fa = r() * 6.283, fd = 7 + r() * r() * 50, fsz = 0.5 + r() * r() * 4.5; M4.compose(pv.set(Math.cos(fa) * fd, -12 - r() * 410, -279 + Math.sin(fa) * fd), Q.setFromEuler(E.set(r() * 6, r() * 6, r() * 6)), new V3(fsz, fsz * (0.6 + r()), fsz)); fr.setMatrixAt(i, M4); }
    var sh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 140), sc = new THREE.Color(); sh.frustumCulled = false; fall.add(sh);
    for (i = 0; i < 140; i++) { fa = r() * 6.283; fd = 4 + r() * 34; M4.compose(pv.set(Math.cos(fa) * fd, -6 - r() * 415, -279 + Math.sin(fa) * fd), Q.setFromEuler(E.set(r() * 6, r() * 6, r() * 6)), new V3(0.2 + r() * 1.4, 0.3 + r() * 2.4, 1)); sh.setMatrixAt(i, M4); sh.setColorAt(i, sc.copy(col([LD.PAL.pink, LD.PAL.blue, LD.PAL.white, LD.PAL.violet][i % 4], 0.9 + r()))); }
    this.fallStars = new IL.StarField(Math.floor(1500 * q.part), { seed: 43, size: 0.55, place: function (n, rr, o) { var a2 = rr() * 6.283, d2 = 3 + rr() * 70; o[0] = Math.cos(a2) * d2; o[1] = -rr() * 440; o[2] = -279 + Math.sin(a2) * d2; o[3] = -10; } }); fall.add(this.fallStars.points);
    this.dust = new IL.Dust(Math.floor(800 * q.part), 30, { seed: 9, size: 0.055, color: col(LD.PAL.lav, 1.4), drift: [0.05, 0.08, 0.02] }); g.add(this.dust.points);
    this._m = M4; this._q = Q; this._e = E; this._p = pv; this._s = new V3(); this._sun = [];
  };

  LD.Way.prototype.update = function (S) {
    var t = S.t, wt = S.wt, pp = S.pp, cam = S.camera, rig = S.rig, ps = -pp.z, m = MOOD(t), i, o, k, M4 = this._m, Q = this._q, E = this._e, pv = this._p, sv = this._s;
    SH.uFogC.value.copy(m.Fog); SH.uFogD.value = m.fogD;
    rig.hemi.color.copy(m.Hs); rig.hemi.groundColor.copy(m.Hg); rig.hemi.intensity = m.hI; rig.dir.color.copy(m.Dc); rig.dir.intensity = m.dI;
    var sn = SUN(t, this._sun); rig.dir.position.set(pp.x + sn[0], pp.y + sn[1], pp.z + sn[2]); rig.dir.target.position.copy(pp);
    var wD = 1 - ss(42, 43.5, t), wR = pulse(42.5, 44.5, 50, 51, t), wH = pulse(50, 51, 57, 59, t), wC = pulse(58, 60, 85, 87, t), wF = ss(99, 101, t), p0 = rig.pl[0], p1 = rig.pl[1];
    if (wF > 0) { p0.color.copy(col(LD.PAL.violet)); p0.position.set(pp.x, pp.y - 12, pp.z); p0.intensity = 2.2 * wF; p0.distance = 70; p1.intensity = 0; }
    else if (wC > Math.max(wH, 0.001)) { p0.color.copy(col(0x7a74ff)); p0.position.set(-12, 12, pp.z - 24); p0.intensity = 1.5 * wC; p0.distance = 70; p1.color.copy(col(0xff5a2e)); p1.position.set(13, 3, pp.z - 14); p1.intensity = 1.6 * wC; p1.distance = 55; }
    else if (wH > Math.max(wR, 0.001)) { p0.color.copy(col(0xff6a20)); p0.position.set(pp.x - 3, 1, pp.z - 6); p0.intensity = 2.6 * wH; p0.distance = 26; p1.color.copy(col(0xff3010)); p1.position.set(pp.x + 5, 2, pp.z - 14); p1.intensity = 2.2 * wH; p1.distance = 30; }
    else if (wR > Math.max(wD, 0.001)) { p0.color.copy(col(LD.PAL.blue)); p0.position.set(-9, 8, -21); p0.intensity = 1.1 * wR; p0.distance = 40; p1.color.copy(col(LD.PAL.violet)); p1.position.set(9, 11, -28); p1.intensity = 1.2 * wR; p1.distance = 40; }
    else { p0.color.copy(col(LD.PAL.pink)); p0.position.set(pp.x - 2.5, 3, pp.z - 6); p0.intensity = 1.3 * wD; p0.distance = 22; p1.intensity = 0; }

    var su = this.skyU; su.uTop.value.copy(m.Top); su.uHor.value.copy(m.Hor); su.uGlowC.value.copy(m.Glow).multiplyScalar(m.glow); su.uCrack.value = m.crack; su.uCrackC.value.copy(m.Crk); su.uNeb.value = m.neb; su.uTime.value = wt;
    su.uGlowD.value.set(t > 50 && t < 60 ? 0 : -0.3, t > 50 && t < 60 ? -0.1 : 0.32, -1).normalize();
    this.stars.points.position.copy(cam.position); this.stars.u.uOpacity.value = m.star; this.stars.u.uTime.value = wt;
    this.gu.uTime.value = wt; this.gu.uHellR.value = 54 * ss(50, 52.7, t); this.gu.uCol.value = t >= 56.3 ? ps - 7 : -1e3; this.ground.visible = t < 76;

    // 꿈 · 오류
    var err = LD.errAt(t);
    this.dream.visible = t < 54; this.floatA.position.y = 0.3 * Math.sin(wt * 0.45);
    this.eu.uErr.value = err; this.eu.uEt.value = Math.floor(t * 11); this.noise.visible = err > 0.03;
    var flip = err > 0.05 && IL.hash(Math.floor(t * 9) + 3) > 0.45; this.morph[0].visible = !flip; this.morph[1].visible = flip;
    // 유적
    this.ruins.visible = t > 34 && t < 62;
    if (this.ruins.visible) for (i = 0; i < this.deb.length; i++) { o = this.deb[i]; sv.setScalar(o.s); Q.setFromAxisAngle(o.a, o.ph + wt * o.sp); pv.copy(o.p); pv.y += 0.6 * Math.sin(wt * 0.5 + o.ph); M4.compose(pv, Q, sv); o.m.setMatrixAt(o.n, M4); o.m.instanceMatrix.needsUpdate = true; }
    this.ruinGlow[0].material.opacity = this.ruinGlow[1].material.opacity = 0.5 * wR; this.ruinGlow[2].material.opacity = 0.3 * wR;
    // 지옥
    var hs = ss(50.3, 52.7, t);
    this.hell.visible = t > 40 && t < 66; this.spikes.visible = t > 50.3; this.spikes.scale.y = Math.max(0.001, hs * (1 + 0.14 * Math.sin(hs * PI)));
    for (i = 0; i < this.gate.length; i++) { o = this.gate[i]; k = Math.max(0, t - o.userData.t0); o.position.copy(o.userData.home); o.position.y = Math.max(-6, o.position.y - 3.2 * k * k); o.position.x += o.userData.sx * 1.3 * k; o.rotation.set(0.12 * k, 0, -o.userData.sx * 0.3 * k); }
    this.fu.uTime.value = wt; this.fu.uOn.value = ss(50.4, 52, t);
    for (i = 0; i < this.smoke.length; i++) this.smoke[i].material.opacity = 0.12 * hs;
    this.embers.points.visible = t > 50 && t < 99; this.embers.u.uTime.value = wt; this.embers.u.uCam.value.copy(cam.position); this.embers.u.uOpacity.value = ss(50.4, 52, t) * (1 - 0.6 * ss(58, 62, t)) * (1 - ss(84, 87, t));
    // 뒤섞임: 지나온 조각이 뒤에서 무너진다
    this.mix.visible = t > 46 && t < 76;
    if (this.mix.visible) for (i = 0; i < this.chunks.length; i++) { o = this.chunks[i]; var ud = o.userData; k = sat((ps - ud.s - 3) / 16); o.position.copy(ud.home); o.position.y -= 34 * k * k; o.rotation.set(ud.rot.x + k * 1.3 * (ud.ax > 0 ? 1 : -1), ud.rot.y, ud.rot.z + k * 0.9 * ud.ax * 2); }
    // 대회랑
    var pg = this.passage.group; pg.visible = t > 50 && t < 100; this.pu.uEt.value = Math.floor(t * 9);
    if (pg.visible) this.passage.update(S);
    // 절벽 · 균열 · 추락
    this.cliff.visible = t > 78;
    for (i = 0; i < this.tips.length; i++) { o = this.tips[i]; k = Math.max(0, t - o.userData.t0); o.position.copy(o.userData.home); o.position.y -= 4.6 * k * k * (1 + 0.25 * i); o.quaternion.setFromAxisAngle(sv.copy(o.userData.ax).normalize(), k * (0.5 + 0.2 * i)); }
    var fl = ss(89.5, 97.5, t) * (0.85 + 0.15 * Math.sin(t * 1.7));
    this.far.material.opacity = 0.55 * fl; this.farStar.set(900, 0.75 * fl, 0.5 * fl, fl, t * 0.05); this.farStar.mesh.quaternion.copy(cam.quaternion);
    this.rift.visible = t > 97.6; this.ru.uOpen.value = RIFT(t); this.ru.uTime.value = t;
    this.fall.visible = t > 97; this.fallStars.u.uTime.value = t; this.fallStars.u.uOpacity.value = ss(98, 100, t);
    this.dust.u.uTime.value = wt; this.dust.u.uCam.value.copy(cam.position); this.dust.u.uOpacity.value = 1 - 0.7 * wH;
  };
  var RIFT = IL.spline([[98, 0], [98.6, 0.3], [99.6, 1], [104, 2.4], [109, 6.5], [110, 8]]);
  LD.riftOpen = RIFT;
})(window);
