/*
 * sv-core.js — PROJECT HELL: THE SOVEREIGN'S DOMAIN (25초) 공용 코어
 *
 * 모든 장면 모듈이 함께 지키는 약속을 한곳에 둔다. 모듈끼리는 서로를 직접 부르지 않고 이 약속만 본다.
 *
 *   Sovereign.TIMES     사건 시각표 (초)
 *   Sovereign.LAYOUT    월드 배치 (m). 플레이어는 +Z 쪽에서 -Z 방향을 본다. 카메라 yaw + 는 왼쪽, pitch + 는 위.
 *   Sovereign.PALETTE   색 (배열은 선형 RGB, 1 을 넘으면 블룸이 걸리는 HDR 값)
 *   Sovereign.LAYER     렌더 레이어 (0: 월드, 1: 사자 본체 — 블룸 뒤에 따로 그린다)
 *   Sovereign.state(t)  시각 t 의 공용 상태. 순수 함수라서 어느 시점으로든 건너뛸 수 있다.
 *   Sovereign.paths     여러 모듈이 같은 값을 써야 하는 움직임 (사자의 위치)
 *   Sovereign.lib       노이즈 · 절차적 텍스처 · 지형 높이 · 안개 · 도우미
 *   Sovereign.fire      공용 불꽃 빌보드 (얼어붙기 · 한 방향으로 휘기 · 목소리 맥동을 한 번에 처리)
 *   Sovereign.register(name, { order, build(ctx) -> { update(t, s) } })
 */
(function (global) {
  'use strict';
  var THREE = global.THREE;
  var SV = global.Sovereign = global.Sovereign || {};

  // ==================================================================
  // 1. 시각표 (초)
  // ==================================================================
  var TIMES = SV.TIMES = {
    total: 28.5,
    cut: 28.1,                                   // 모든 소리와 빛이 끊기고 완전한 암전
    // SCENE 01 — THE AWAKENING (0–3)
    embers: 0.35, cracks: 0.85, revealStart: 1.3, revealEnd: 3.8, riseStart: 0.7, riseEnd: 3.0,
    // SCENE 02 — FIRST BREATH (3–7)
    handsIn: 3.3, handsOut: 6.3, explosion: 5.35,
    // SCENE 03 — THE LAND OF THE DAMNED (7–12)
    lookLeft: [7.0, 8.6], lookRight: [9.1, 10.7], tiltUp: [10.7, 12.0],
    eruptions: [[8.2, 'V2', 0.8], [9.75, 'V3', 0.7], [11.15, 'V3', 1.0]],   // [시각, 화산, 세기]
    collapse: 9.85,                               // 성채 왼쪽 탑이 무너지기 시작
    lightning: [7.55, 8.95, 10.35, 11.3, 11.62, 14.45, 20.5, 23.95],
    // SCENE 04 — THE WORLD RESPONDS (12–16)
    windStop: 12.0, freeze: [12.0, 13.5], emberReverse: 12.2, sigil: [12.8, 14.1], attract: [13.2, 16.4],
    crackSpread: [13.6, 15.3], ruptureCrack: 14.15, rupture: [14.4, 15.7],
    shakes: [[14.4, 0.6], [15.45, 0.45]],
    // 삽입 장면 — 달아나다 넘어진다 (실제 시각 16–21.5초). 이 뒤의 사건은 모두 shift 만큼 늦게 일어난다.
    //   장면 모듈은 '이야기 시각'을 받는다: resume 전에는 실제 시각 그대로, 그 뒤에는 실제 시각 - shift.
    //   시각이 되감기는 순간(resume)은 넘어지며 눈앞이 캄캄해지는 사이에 숨긴다.
    run: { start: 16.0, fall: 20.0, impact: 20.5, resume: 20.62, shift: 5.5 },
    // SCENE 05 — THE MESSENGER (16–19)
    materialize: [16.0, 17.5], step: [17.45, 18.45], footstep: 18.25, headTilt: [18.45, 19.0],
    // SCENE 06 — THE SOVEREIGN'S DECREE (19–24)
    lines: [
      [19.0, 20.85, "So... you've crossed the threshold into Hell."],
      [21.05, 22.45, "You stand within the Sovereign's domain."],
      [22.6, 24.15, 'You will obey. Without question. Without exception.']
    ],
    emphasis: [[20.45, 1.0], [21.8, 0.8], [22.95, 1.0], [23.45, 0.8], [23.95, 1.1]],   // Hell / Sovereign's / obey / question / exception
    // 낫: 등에 메고 있다가 → 어깨 너머로 손을 뻗어 잡고 → 뽑아 머리 위로 치켜든다
    scytheReach: [21.0, 21.95], scytheDraw: [22.15, 23.45],
    // SCENE 07 — 웃으며 사라진다 (24.3–28)
    laugh: [24.3, 27.3], laughs: [24.55, 24.95, 25.33, 25.69, 26.07, 26.47, 26.9], vanish: [25.7, 27.2],
    eyeFlare: 27.2, flash: 27.65, impact: 27.7
  };

  // ==================================================================
  // 2. 월드 배치 (m)
  // ==================================================================
  var LAYOUT = SV.LAYOUT = {
    eye: 1.66,                                                    // 서 있을 때 눈높이 (지면 위)
    player: { x: 0.18, z: 3.2 },                                  // 깨어나는 자리
    corridor: { z0: 7, z1: -32 },                                 // x≈0 의 평탄한 길목 (플레이어 ~ 균열)
    rupture: { x: 0, z: -24.2, height: 8.0, width: 3.2 },         // 차원의 균열: 지면에서 세로로 찢어진다
    sigil: { x: 0, y: 8.2, z: -25.4, radius: 7.0 },               // 공중의 거대한 인장: 플레이어(+Z)를 향한 세로 원판
    messenger: { z0: -24.05, z1: -22.9, scale: 1.95, height: 8.39, eyeHeight: 7.53 },
    crackReach: 30,                                               // 균열 지점에서 플레이어 발밑까지 번지는 거리
    arm: { x: -27, z: -13.5, scale: 1.55 },                       // 왼쪽 (yaw ≈ +1.0)
    citadel: { x: 118, z: -92, width: 120, height: 175 },         // 오른쪽 (yaw ≈ -0.9)
    collapseTower: { x: 96, z: -70, height: 95 },
    volcanoes: {
      V1: { x: -38, z: -215, height: 88 },                        // 정면 왼쪽 먼 곳 — 5.35초 폭발
      V2: { x: -198, z: -116, height: 110 },                      // 팔 너머 — 8.2초 분출
      V3: { x: 205, z: -240, height: 130 }                        // 성채 너머 — 9.75 / 11.15초 분출
    },
    fortresses: [[24, -390], [-330, -70], [-260, -300], [330, 60], [280, -330]],
    ravines: [                                                    // 깊은 용암 협곡 (중심선, 폭, 깊이, 용암면 높이)
      { pts: [[-140, -78], [-60, -50], [-18, -41], [10, -36], [26, -22], [36, -2], [64, 24], [120, 40]], width: 9, depth: 11, lava: -7.5 },
      { pts: [[26, -22], [52, -44], [80, -66], [104, -78], [150, -96]], width: 7, depth: 10, lava: -7.0 }
    ],
    lavaY: -1.2,                                                  // 평지 용암 웅덩이의 수면
    worldRadius: 700
  };

  var PALETTE = SV.PALETTE = {
    black: 0x040303, rock: 0x161110, ash: 0x2b2725, ashLight: 0x6b625c, bronze: 0x4a3020,
    crimson: [0.55, 0.03, 0.02], crimsonHot: [2.4, 0.16, 0.05], orange: [1.7, 0.45, 0.07], ember: [1.9, 0.55, 0.1],
    lava: [1.6, 0.32, 0.03], blueWhite: [0.78, 0.92, 1.7],
    fog: [0.085, 0.024, 0.016]
  };
  SV.LAYER = { WORLD: 0, ENTITY: 1 };

  // ==================================================================
  // 3. 수학 · 노이즈
  // ==================================================================
  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
  function lerp(a, b, x) { return a + (b - a) * x; }
  function ss(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function sst(x) { x = clamp(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); }
  // t0 에서 attack 초 동안 0→1, 이후 시간상수 decay 로 지수 감쇠
  function pulse(t, t0, attack, decay) { var d = t - t0; if (d < 0) return 0; if (d < attack) return d / attack; return Math.exp(-(d - attack) / decay); }
  function hash(x) { var v = Math.sin(x * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); }
  function hash2(x, y) { var s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
  function vnoise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, oct) {
    var s = 0, a = 0.5;
    for (var i = 0; i < oct; i++) { s += a * vnoise(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 9.2; a *= 0.5; }
    return s;
  }
  function noise1(x) { var i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), u) * 2 - 1; }   // -1..1, 부드러운 1차원 노이즈
  function flicker(t, seed) { return clamp(0.82 + 0.12 * noise1(t * 8.3 + seed * 13.1) + 0.06 * noise1(t * 21.7 + seed * 5.3), 0.55, 1.0); }
  function rng(seed) {                                            // 재현 가능한 난수 (Math.random 대신)
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // GLSL 노이즈 — three 의 내장 함수와 겹치지 않게 sv 접두어를 쓴다
  var NOISE_GLSL = [
    'float svHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float svHash3(vec3 p){ p = fract(p * vec3(123.34, 456.21, 289.13)); p += dot(p, p.yzx + 45.32); return fract((p.x + p.y) * p.z); }',
    'float svNoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(svHash(i), svHash(i + vec2(1.0, 0.0)), u.x), mix(svHash(i + vec2(0.0, 1.0)), svHash(i + vec2(1.0, 1.0)), u.x), u.y); }',
    'float svNoise3(vec3 p){ vec3 i = floor(p), f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);',
    '  float a = mix(mix(svHash3(i), svHash3(i + vec3(1,0,0)), u.x), mix(svHash3(i + vec3(0,1,0)), svHash3(i + vec3(1,1,0)), u.x), u.y);',
    '  float b = mix(mix(svHash3(i + vec3(0,0,1)), svHash3(i + vec3(1,0,1)), u.x), mix(svHash3(i + vec3(0,1,1)), svHash3(i + vec3(1,1,1)), u.x), u.y);',
    '  return mix(a, b, u.z); }',
    'float svFbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * svNoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }',
    'float svFbm6(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * svNoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }',
    'float svFbm3(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * svNoise3(p); p = p * 2.03 + vec3(17.1, 9.2, 4.7); a *= 0.5; } return s; }'
  ].join('\n');

  // ==================================================================
  // 4. 절차적 텍스처 (모두 캔버스나 데이터로 만든다 — 외부 이미지 없음)
  // ==================================================================
  function canvasTex(w, h, draw, opts) {
    opts = opts || {};
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c);
    if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(opts.repeat[0], opts.repeat[1]); }
    if (opts.srgb) t.encoding = THREE.sRGBEncoding;                // 색 지도(albedo)는 sRGB 로 읽는다
    t.anisotropy = 4;
    return t;
  }
  var cache = {};
  function glowTexture() {
    return cache.glow || (cache.glow = canvasTex(128, 128, function (g) {
      var gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    }));
  }
  function smokeTexture() {
    return cache.smoke || (cache.smoke = canvasTex(256, 256, function (g) {
      var r = rng(5);
      for (var i = 0; i < 26; i++) {
        var a = r() * 6.28, d = r() * 62, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, rad = 34 + r() * 40;
        var gr = g.createRadialGradient(x, y, 0, x, y, rad);
        gr.addColorStop(0, 'rgba(255,255,255,0.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
      }
    }));
  }
  function rockTexture(repeat) {                                   // 회색 범프 지도
    return canvasTex(256, 256, function (g) {
      var r = rng(7);
      g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
      for (var i = 0; i < 3200; i++) {
        var v = 60 + Math.floor(r() * 150), s = 2 + r() * 10;
        g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.35)'; g.fillRect(r() * 256, r() * 256, s, s * (0.5 + r()));
      }
      g.strokeStyle = 'rgba(15,15,15,0.8)';
      for (var k = 0; k < 40; k++) {
        g.lineWidth = 0.6 + r() * 2; g.beginPath();
        var x = r() * 256, y = r() * 256; g.moveTo(x, y);
        for (var j = 0; j < 6; j++) { x += (r() - 0.5) * 60; y += (r() - 0.5) * 60; g.lineTo(x, y); }
        g.stroke();
      }
    }, { repeat: repeat });
  }
  function crackTexture(repeat) {                                  // 검은 바탕 위의 달아오른 균열 (발광 지도)
    return canvasTex(256, 512, function (g) {
      var r = rng(31);
      g.fillStyle = '#000'; g.fillRect(0, 0, 256, 512);
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (var k = 0; k < 22; k++) {
        var x = r() * 256, y = r() * 512, pts = [[x, y]];
        for (var j = 0; j < 7; j++) { x += (r() - 0.5) * 60; y += 20 + r() * 50; pts.push([x, y]); }
        [[9, 'rgba(160,20,0,0.35)'], [4, 'rgba(255,70,10,0.8)'], [1.4, 'rgba(255,200,120,1)']].forEach(function (st) {
          g.lineWidth = st[0]; g.strokeStyle = st[1]; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
          for (var i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
          g.stroke();
        });
      }
    }, { repeat: repeat });
  }
  // 이어 붙여도 이음매가 없는 256² 값 노이즈 (RGBA 네 채널이 서로 다른 fbm). 셰이더에서 싸게 노이즈를 읽을 때 쓴다.
  function noiseTexture() {
    if (cache.noise) return cache.noise;
    var N = 256, data = new Uint8Array(N * N * 4);
    function lat(ix, iy, p, ch) { ix = ((ix % p) + p) % p; iy = ((iy % p) + p) % p; return hash2(ix + ch * 131.7, iy + ch * 71.3); }
    function pn(x, y, p, ch) {
      var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      var a = lat(xi, yi, p, ch), b = lat(xi + 1, yi, p, ch), c = lat(xi, yi + 1, p, ch), d = lat(xi + 1, yi + 1, p, ch);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    }
    for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) for (var ch = 0; ch < 4; ch++) {
      var s = 0, amp = 0.5, p = 8;
      for (var o = 0; o < 5; o++) { s += amp * pn(x / N * p, y / N * p, p, ch * 5 + o); amp *= 0.5; p *= 2; }
      data[(y * N + x) * 4 + ch] = Math.floor(clamp(s / 0.97, 0, 1) * 255);
    }
    var tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true; tex.needsUpdate = true;
    return (cache.noise = tex);
  }

  function displace(geo, fn) {
    var p = geo.attributes.position, v = new THREE.Vector3();
    for (var i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v, i); p.setXYZ(i, v.x, v.y, v.z); }
    geo.computeVertexNormals();
    return geo;
  }
  function merge(geos) {                                           // 같은 재질의 조각을 하나의 draw call 로
    var U = THREE.BufferGeometryUtils;
    return U && U.mergeBufferGeometries ? U.mergeBufferGeometries(geos, false) : null;
  }

  // ==================================================================
  // 5. 지형 높이 — 지형 모듈과, 지면 위에 무언가를 세우는 모든 모듈이 같은 함수를 쓴다
  // ==================================================================
  function segDist(px, pz, ax, az, bx, bz) {
    var dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, u = l2 ? clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1) : 0;
    var x = ax + dx * u - px, z = az + dz * u - pz;
    return Math.sqrt(x * x + z * z);
  }
  var _rv = { d: 1e9, ravine: null, index: -1 };
  function ravineAt(x, z) {                                        // 가장 가까운 협곡 중심선까지의 거리
    _rv.d = 1e9; _rv.ravine = null; _rv.index = -1;
    for (var k = 0; k < LAYOUT.ravines.length; k++) {
      var R = LAYOUT.ravines[k], P = R.pts;
      for (var i = 0; i < P.length - 1; i++) {
        var d = segDist(x, z, P[i][0], P[i][1], P[i + 1][0], P[i + 1][1]);
        if (d < _rv.d) { _rv.d = d; _rv.ravine = R; _rv.index = k; }
      }
    }
    return _rv;
  }
  // 단단한 지면(바위)의 높이. 길목은 평탄하고, 멀어질수록 언덕과 능선이 솟으며, 협곡은 깊이 파인다.
  function terrainH(x, z) {
    var C = LAYOUT.corridor, zc = clamp(z, C.z1, C.z0), r = Math.sqrt(x * x + (z - zc) * (z - zc));
    var flat = ss(4, 20, r), dist = Math.sqrt(x * x + z * z);
    var base = (fbm(x * 0.045 + 3.1, z * 0.045 + 7.7, 5) - 0.47) * 10;
    var detail = (fbm(x * 0.22, z * 0.22, 3) - 0.5) * 0.9;
    var h = base * flat + detail * (0.25 + 0.75 * flat) + 0.15;
    h += ss(55, 140, dist) * 14 * fbm(x * 0.02 + 40, z * 0.02, 3);
    h += ss(170, 460, dist) * 46 * (fbm(x * 0.008 + 11, z * 0.008 - 3, 4) - 0.2);
    var rv = ravineAt(x, z);
    if (rv.ravine) {
      var w = rv.ravine.width, carve = 1 - ss(w * 0.32, w * 0.62, rv.d);
      h -= rv.ravine.depth * carve;
      h += 0.8 * ss(w * 0.5, w * 0.72, rv.d) * (1 - ss(w * 0.72, w * 1.4, rv.d));   // 협곡 가장자리의 둔덕
    }
    return h;
  }
  // 그 자리에 용암이 있다면 용암면의 높이 (지면이 이보다 낮은 곳이 용암)
  function lavaH(x, z) {
    var rv = ravineAt(x, z);
    return rv.ravine && rv.d < rv.ravine.width * 0.62 ? rv.ravine.lava : LAYOUT.lavaY;
  }
  function groundH(x, z) { return Math.max(terrainH(x, z), lavaH(x, z)); }

  // ==================================================================
  // 6. 안개 — 거리 안개 + 낮게 깔리는 높이 안개 (협곡과 저지대에 고인다)
  //   표준 재질(MeshStandardMaterial 등)은 감독 모듈이 모든 모듈을 만든 뒤 patchFogAll 로 한꺼번에 바꾼다.
  //   ShaderMaterial 은 lib.FOG_GLSL 을 넣고 uniforms 에 lib.fogUniforms() 를 합친 뒤 svFog(color, worldPos) 를 부른다.
  // ==================================================================
  var FOG_U = {
    svFogColor: { value: new THREE.Color(PALETTE.fog[0], PALETTE.fog[1], PALETTE.fog[2]) },
    svFogDensity: { value: 0.0045 }, svFogHeightDensity: { value: 0.010 }, svFogHeightFalloff: { value: 0.16 }
  };
  var FOG_GLSL = [
    'uniform vec3 svFogColor; uniform float svFogDensity, svFogHeightDensity, svFogHeightFalloff;',
    'float svFogFactor(vec3 wpos){',
    '  vec3 d = wpos - cameraPosition; float dist = length(d);',
    '  float a = dist * svFogDensity; float f1 = 1.0 - exp(-a * a);',
    '  float k = svFogHeightFalloff, h0 = max(cameraPosition.y, -20.0), h1 = max(wpos.y, -20.0), dh = h1 - h0;',
    '  float e0 = exp(-k * h0);',
    '  float integ = abs(dh) > 0.05 ? (e0 - exp(-k * h1)) / (k * dh) : e0;',
    '  float f2 = 1.0 - exp(-svFogHeightDensity * dist * max(integ, 0.0));',
    '  return clamp(f1 + f2 * (1.0 - f1), 0.0, 1.0);',
    '}',
    'vec3 svFog(vec3 col, vec3 wpos){ return mix(col, svFogColor, svFogFactor(wpos)); }'
  ].join('\n');
  function fogUniforms() { return FOG_U; }                         // 같은 객체를 돌려준다: 감독이 한 번 바꾸면 모두 따라온다
  var FOG_WORLD_VS = [
    'vec4 svW = vec4(transformed, 1.0);',
    '#ifdef USE_INSTANCING',
    '  svW = instanceMatrix * svW;',
    '#endif',
    'vSvWorld = (modelMatrix * svW).xyz;'
  ].join('\n');
  function patchFog(mat) {
    if (!mat || mat.userData.svFog || mat.isShaderMaterial || mat.isRawShaderMaterial || mat.fog === false) return;
    if (!(mat.isMeshStandardMaterial || mat.isMeshBasicMaterial || mat.isMeshLambertMaterial || mat.isMeshPhongMaterial)) return;
    var prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
    mat.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      sh.uniforms.svFogColor = FOG_U.svFogColor; sh.uniforms.svFogDensity = FOG_U.svFogDensity;
      sh.uniforms.svFogHeightDensity = FOG_U.svFogHeightDensity; sh.uniforms.svFogHeightFalloff = FOG_U.svFogHeightFalloff;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSvWorld;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\n' + FOG_WORLD_VS);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSvWorld;\n' + FOG_GLSL)
        .replace('#include <fog_fragment>', 'gl_FragColor.rgb = svFog(gl_FragColor.rgb, vSvWorld);');
    };
    // three 는 onBeforeCompile 의 소스 문자열로 프로그램을 나눈다: 감싼 함수는 모두 같으니 원래 함수의 키를 이어 붙인다
    mat.customProgramCacheKey = function () {
      return 'svfog|' + (prevKey && prevKey !== THREE.Material.prototype.customProgramCacheKey ? prevKey.call(mat) : (prev ? prev.toString() : ''));
    };
    mat.userData.svFog = true;
    mat.needsUpdate = true;
  }
  function patchFogAll(root) {
    root.traverse(function (o) {
      if (!o.material) return;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(patchFog);
    });
  }

  SV.lib = {
    THREE: THREE, clamp: clamp, lerp: lerp, ss: ss, sst: sst, pulse: pulse, hash: hash, hash2: hash2, vnoise: vnoise, fbm: fbm,
    noise1: noise1, flicker: flicker, rng: rng, NOISE_GLSL: NOISE_GLSL, FOG_GLSL: FOG_GLSL, fogUniforms: fogUniforms,
    patchFog: patchFog, patchFogAll: patchFogAll, canvasTex: canvasTex, glowTexture: glowTexture, smokeTexture: smokeTexture,
    rockTexture: rockTexture, crackTexture: crackTexture, noiseTexture: noiseTexture, displace: displace, merge: merge,
    terrainH: terrainH, lavaH: lavaH, groundH: groundH, ravineAt: ravineAt, segDist: segDist
  };

  // ==================================================================
  // 7. 공용 상태 — 시각 t 만으로 정해진다
  // ==================================================================
  function freezeAt(t) { return ss(12.0, 12.18, t) * (1 - ss(12.95, 13.5, t)); }          // 불꽃이 잠시 얼어붙는다
  function emberFlowAt(t) {                                                              // +1: 위로 떠오름, 음수: 거꾸로
    if (t < 12.2) return 1;
    if (t < 12.6) return lerp(1, -0.8, ss(12.2, 12.6, t));
    if (t < 14.5) return lerp(-0.8, -0.3, ss(12.6, 14.5, t));
    return lerp(-0.3, 0.15, ss(14.5, 17.0, t));
  }
  // 얼어붙거나 거꾸로 흐르는 시간을 미리 적분해 둔다 (임의 시점 탐색에서도 위치가 이어진다)
  var CLK_DT = 1 / 240, CLK_N = Math.ceil((TIMES.total + 1) / CLK_DT) + 2, fireClk = new Float32Array(CLK_N), emberClk = new Float32Array(CLK_N);
  (function () {
    var f = 0, e = 0;
    for (var i = 1; i < CLK_N; i++) {
      var tm = (i - 0.5) * CLK_DT;
      f += (1 - 0.97 * freezeAt(tm)) * CLK_DT; e += emberFlowAt(tm) * CLK_DT;
      fireClk[i] = f; emberClk[i] = e;
    }
  })();
  function clockAt(arr, t) {
    if (t <= 0) return t;
    var x = t / CLK_DT, i = Math.floor(x);
    if (i >= CLK_N - 1) return arr[CLK_N - 1] + (t - (CLK_N - 1) * CLK_DT);
    return arr[i] + (arr[i + 1] - arr[i]) * (x - i);
  }
  function lightningAt(t, o) {
    var v = 0, idx = -1, L = TIMES.lightning;
    for (var i = 0; i < L.length; i++) {
      var d = t - L[i];
      if (d >= 0 && d < 0.65) { v += Math.exp(-d * 7) * (0.55 + 0.45 * Math.sin(d * 90)) + 0.6 * pulse(d, 0.13, 0.02, 0.07); idx = i; }
    }
    o.lightning = Math.min(v, 1.6); o.lightningIndex = idx;
  }

  SV.paths = {
    // 사자의 발 위치(x, y, z)와 눈 높이(eyeY, 월드). 사자 모듈·감독(초점, 시선)·지형(발자국 균열)이 같은 값을 쓴다.
    messenger: function (t, out) {
      out = out || {};
      var M = LAYOUT.messenger, k = sst((t - TIMES.step[0]) / (TIMES.step[1] - TIMES.step[0]));
      out.x = 0; out.z = M.z0 + (M.z1 - M.z0) * k;
      out.y = terrainH(out.x, out.z);
      out.eyeY = out.y + M.eyeHeight;
      return out;
    }
  };

  /*
   * 상태 필드 (모듈의 update(t, s) 가 읽는다). 모두 0..1 이 기본이고, 표시한 것만 1 을 넘는다.
   *   fade       최종 화면 밝기 (0 = 암전)          cut      1 이면 완전한 암전 (24.62초~)
   *   wake       깨어남 진행                         emberReveal  어둠 속 첫 불티
   *   crackBeneath  카메라 발밑의 붉은 균열            reveal / revealFar  가까운 / 먼 세계가 빛으로 드러남 (모든 발광에 곱한다)
   *   hands      1인칭 손이 화면에 있는 정도          explosion  5.35초 화산 폭발 섬광 (감쇠)
   *   eruption   분출 섬광 (가장 센 것)              collapse  탑 붕괴 진행 (9.85초부터 2.4초)
   *   lightning  붉은 번개 섬광 (~1.6)  lightningIndex  가장 최근 번개 번호 (-1 없음)
   *   wind       바람 (12초에 멎는다)                freeze  불꽃 얼어붙음   bend  불꽃이 균열 쪽으로 휨
   *   fireClock  불꽃 애니메이션 시간 (얼어붙으면 멈춘다)   emberFlow  불티 흐름 (+ 위로, - 거꾸로)  emberClock  그 적분
   *   attract    불티·재가 인장으로 끌려감            sigil  인장이 그려지는 진행   sigilEnergy  인장을 도는 붉은 에너지
   *   crackSpread  균열이 균열 지점에서 플레이어 쪽으로 번진 비율 (전선 반지름 = crackSpread × LAYOUT.crackReach)
   *   crackPulse  목소리·강조·발걸음에 맞춘 균열 맥동 (~2)
   *   ruptureCrack  균열이 열리기 직전의 가는 빛줄기   rupture  차원의 균열이 열린 정도
   *   presence   사자의 실체화   step  한 걸음 진행   stepImpact  발이 땅에 닿는 충격 (감쇠)   headTilt  고개 기울임
   *   speaking   대사 구간 포락선   voice  음절까지 반영한 목소리 세기   line  대사 번호 (-1 없음)   emphasis  강조 단어 맥동 (~1.3)
   *   eye        눈빛 (1 = 보통, 24초 이후 ~4.5)     flash  마지막 진홍빛 섬광   impact  마지막 충격 (감쇠)
   *   redLight   장면 전체에 번지는 붉은 빛 (~3.5)   flameAll  불꽃 전체 세기 (~1.6)   shake  카메라 흔들림 (~1.2)
   *   messenger  { x, y, z, eyeY }  사자의 발 위치와 눈 높이
   * 감독이 더하는 필드: camera (THREE.PerspectiveCamera), camPos (Vector3)
   */
  SV.storyTime = function (tr) { var R = TIMES.run; return tr < R.resume ? tr : tr - R.shift; };
  SV.inRun = function (tr) { var R = TIMES.run; return tr >= R.start && tr < R.resume; };
  // 이야기 시각 → 실제 시각 (소리 예약용). 1000 이상은 삽입 구간의 실제 시각을 직접 가리킨다.
  SV.realTime = function (x) { var R = TIMES.run; return x >= 1000 ? x - 1000 : (x < R.start ? x : x + R.shift); };
  // ins: 달아나는 동안 — 사자와 대사에 관한 값은 등장 직전(15.98초)에 멈춰 두고, 불꽃·번개의 시계만 흐른다
  SV.state = function (t, o, ins) {
    o = o || {};
    var T = TIMES, i, tt = t;
    if (ins) t = Math.min(t, 15.98);
    o.t = tt;
    o.cut = t >= T.cut ? 1 : 0;
    o.fade = o.cut ? 0 : ss(0.05, 0.5, t);
    o.wake = ss(0.6, 3.1, t);
    o.emberReveal = ss(T.embers, T.embers + 0.9, t);
    o.crackBeneath = ss(T.cracks, T.cracks + 1.2, t) * (1 - 0.55 * ss(3.0, 5.5, t));
    o.reveal = ss(T.revealStart, T.revealEnd, t);
    o.revealFar = ss(T.revealStart + 0.7, T.revealEnd + 0.6, t);
    o.hands = ss(T.handsIn, T.handsIn + 0.6, t) * (1 - ss(T.handsOut - 0.3, T.handsOut + 0.3, t));
    o.explosion = pulse(t, T.explosion, 0.05, 1.3);
    var er = 0;
    for (i = 0; i < T.eruptions.length; i++) er = Math.max(er, pulse(t, T.eruptions[i][0], 0.12, 1.6) * T.eruptions[i][2]);
    o.eruption = er;
    o.collapse = clamp((t - T.collapse) / 2.4, 0, 1);
    lightningAt(tt, o);
    o.wind = 1 - ss(T.windStop, T.windStop + 0.18, t);
    o.freeze = freezeAt(t);
    o.bend = ss(12.0, 12.45, t) * (1 - 0.75 * ss(15.8, 17.0, t));
    o.fireClock = clockAt(fireClk, tt);
    o.emberFlow = emberFlowAt(tt);
    o.emberClock = clockAt(emberClk, tt);
    o.attract = ss(T.attract[0], T.attract[0] + 1.4, t) * (1 - 0.7 * ss(T.attract[1] - 0.2, T.attract[1] + 1.2, t));
    o.sigil = ss(T.sigil[0], T.sigil[1], t);
    o.sigilEnergy = ss(13.4, 16.0, t);
    o.crackSpread = clamp((t - T.crackSpread[0]) / (T.crackSpread[1] - T.crackSpread[0]), 0, 1);
    o.ruptureCrack = ss(T.ruptureCrack, T.rupture[0], t);
    o.rupture = ss(T.rupture[0], T.rupture[1], t);
    o.vanish = ss(T.vanish[0], T.vanish[1], t);
    o.presence = ss(T.materialize[0], T.materialize[1], t) * (1 - o.vanish);
    o.scytheReach = sst((t - T.scytheReach[0]) / (T.scytheReach[1] - T.scytheReach[0]));
    o.scytheDraw = sst((t - T.scytheDraw[0]) / (T.scytheDraw[1] - T.scytheDraw[0]));
    o.laugh = ss(T.laugh[0], T.laugh[0] + 0.3, t) * (1 - ss(T.laugh[1], T.laugh[1] + 0.35, t));
    var lp = 0;
    for (i = 0; i < T.laughs.length; i++) lp += pulse(t, T.laughs[i], 0.07, 0.13);
    o.laughPulse = Math.min(lp, 1.2);
    o.step = ss(T.step[0], T.step[1], t);
    o.stepImpact = pulse(t, T.footstep, 0.03, 0.45);
    o.headTilt = ss(T.headTilt[0], T.headTilt[1], t);
    var sp = 0, li = -1;
    for (i = 0; i < T.lines.length; i++) {
      var a = T.lines[i][0], b = T.lines[i][1];
      if (t >= a - 0.05 && t <= b + 0.1) { sp = ss(a, a + 0.12, t) * (1 - ss(b - 0.18, b + 0.05, t)); li = i; }
    }
    var syl = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 15.7 + li * 1.3)) * (0.55 + 0.45 * Math.sin(t * 5.3 + li));
    o.speaking = sp; o.line = sp > 0.001 ? li : -1; o.voice = sp * syl;
    var em = 0;
    for (i = 0; i < T.emphasis.length; i++) em += pulse(t, T.emphasis[i][0], 0.05, 0.42) * T.emphasis[i][1];
    o.emphasis = Math.min(em, 1.3);
    o.eye = ss(16.9, 17.7, t) * (1 + 0.15 * o.voice + 0.25 * o.emphasis) + 0.5 * o.laughPulse + 3.5 * ss(T.eyeFlare, T.eyeFlare + 0.33, t);
    o.flash = ss(T.flash - 0.02, T.flash + 0.15, t);
    o.impact = pulse(t, T.impact, 0.02, 0.35);
    o.crackPulse = 0.35 * o.voice + 0.9 * o.emphasis + 0.8 * o.stepImpact + 0.8 * o.laughPulse + 1.5 * o.impact;
    o.redLight = 0.5 * ss(13.4, 15.5, t) + 0.5 * ss(16, 19, t) + 0.25 * o.voice + 0.5 * o.emphasis + 2.5 * ss(T.eyeFlare, T.flash + 0.1, t);
    o.flameAll = o.reveal * (1 + 0.28 * o.voice + 0.55 * o.emphasis);
    var sh = 0.3 * o.explosion + 0.12 * o.eruption + 0.45 * o.stepImpact + 1.0 * o.impact + 0.12 * o.emphasis + 0.22 * o.laughPulse;
    sh += 0.35 * o.collapse * (1 - o.collapse);
    for (i = 0; i < T.shakes.length; i++) sh += pulse(t, T.shakes[i][0], 0.03, 0.5) * T.shakes[i][1];
    sh += 0.12 * ss(13.6, 14.0, t) * (1 - ss(15.6, 16.2, t));      // 균열이 번지는 동안의 낮은 떨림
    o.shake = Math.min(sh, 1.2);
    o.messenger = SV.paths.messenger(t, o.messenger || {});
    return o;
  };

  // ==================================================================
  // 8. 공용 불꽃 — 노이즈 셰이더로 타오르는 빌보드.
  //   Sovereign.fire.add({ x, y, z, w, h, seed, intensity, group, tint }) -> Mesh (월드에 바로 놓인다)
  //   - 월드 공간 객체다 (회전하는 부모에 붙이지 않는다). 움직이려면 그 모듈이 매 프레임 mesh.position 을 바꾼다.
  //   - mesh.userData.svGain 을 바꾸면 그 불꽃만 세기가 바뀐다 (기본 1).
  //   - 카메라 쪽으로 돌리기, 세기(reveal·목소리·발걸음), 얼어붙기, 휘기는 이 코어가 처리한다.
  //   group: 'near' | 'far' | 'arm' | 'arch' | 'ritual'  ('far' 는 revealFar 를 따른다)
  // ==================================================================
  var FIRE_U = {
    svFireTime: { value: 0 }, svBend: { value: 0 }, svBendTarget: { value: new THREE.Vector3(LAYOUT.rupture.x, 0, LAYOUT.rupture.z) },
    svRecoil: { value: 0 }, svRecoilCenter: { value: new THREE.Vector3(0, 0, LAYOUT.messenger.z0) }
  };
  var FIRE_VS = [
    'uniform float svBend, svRecoil, uAspect; uniform vec3 svBendTarget, svRecoilCenter;',
    'varying vec2 vUv; varying vec3 vW; varying float vLean;',
    'void main(){',
    '  vUv = uv; vec3 p = position;',
    '  vec3 base = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;',
    '  vec3 right = normalize(modelMatrix[0].xyz);',
    '  vec3 tt = svBendTarget - base; tt.y = 0.0; tt /= max(length(tt), 0.001);',
    '  vec3 ar = base - svRecoilCenter; ar.y = 0.0; float dr = length(ar); ar /= max(dr, 0.001);',
    '  float prox = 1.0 - smoothstep(4.0, 16.0, dr);',
    '  float lean = dot(tt * svBend + ar * (svRecoil * prox), right);',
    '  float y = p.y; vLean = lean;',
    '  p.x += lean * uAspect * y * y * 0.42;',                     // 꼭대기가 높이의 42% 까지 기운다
    '  p.y *= 1.0 - 0.18 * abs(lean) * y;',
    '  vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz;',
    '  gl_Position = projectionMatrix * viewMatrix * w;',
    '}'
  ].join('\n');
  var FIRE_FS = [
    'uniform float svFireTime, uSeed, uIntensity; uniform vec3 uTint; varying vec2 vUv; varying vec3 vW; varying float vLean;',
    NOISE_GLSL, FOG_GLSL,
    'void main(){',
    '  float x = (vUv.x - 0.5) * 2.0, y = vUv.y, tm = svFireTime;',
    '  x += (svNoise(vec2(y * 2.0 - tm * 1.1, uSeed)) - 0.5) * 0.55 * y;',
    '  vec2 q = vec2(x * 1.2 + uSeed * 7.0, y * 1.8 - tm * 1.55);',
    '  float n = svFbm(q * 2.2) + 0.5 * svNoise(q * 6.0 + uSeed);',
    '  float hh = y / (0.3 + 0.7 * clamp(uIntensity, 0.0, 1.7));',
    '  float f = clamp(n * 1.15 - x * x * 1.45 - hh * 1.55 + 0.5, 0.0, 1.0);',
    '  vec3 c = mix(vec3(0.42, 0.02, 0.004), vec3(1.15, 0.26, 0.025), smoothstep(0.05, 0.45, f));',
    '  c = mix(c, vec3(1.7, 0.78, 0.17), smoothstep(0.5, 0.95, f));',
    '  float a = smoothstep(0.0, 0.3, f) * smoothstep(0.0, 0.05, y) * smoothstep(1.0, 0.7, y);',
    '  gl_FragColor = vec4(c * uTint * a * min(uIntensity, 1.8) * (1.0 - svFogFactor(vW) * 0.9), 1.0);',
    '}'
  ].join('\n');
  var fireGeo = null, fires = [], fireScene = null, _wp = new THREE.Vector3();
  SV.fire = {
    uniforms: FIRE_U,
    list: fires,
    attach: function (scene) { fireScene = scene; },
    add: function (o) {
      if (!fireGeo) {
        fireGeo = new THREE.PlaneGeometry(1, 1, 1, 8); fireGeo.translate(0, 0.5, 0);
        fireGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 1.2);
      }
      var w = o.w || 2, h = o.h || 3, tint = o.tint || [1, 1, 1];
      var mat = new THREE.ShaderMaterial({
        uniforms: Object.assign({ uSeed: { value: o.seed !== undefined ? o.seed : fires.length * 1.37 }, uIntensity: { value: 0 },
          uAspect: { value: h / w }, uTint: { value: new THREE.Vector3(tint[0], tint[1], tint[2]) } }, FIRE_U, FOG_U),
        vertexShader: FIRE_VS, fragmentShader: FIRE_FS,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide   // 늘 카메라를 향하므로 앞면만 (양면 투명은 draw call 이 두 배)
      });
      var m = new THREE.Mesh(fireGeo, mat);
      m.scale.set(w, h, 1); m.position.set(o.x || 0, o.y !== undefined ? o.y : terrainH(o.x || 0, o.z || 0) - 0.15, o.z || 0);
      m.userData.svGain = 1;
      (o.parent || fireScene).add(m);
      fires.push({ m: m, base: o.intensity !== undefined ? o.intensity : 1, group: o.group || 'near' });
      return m;
    },
    update: function (t, s, camera) {
      FIRE_U.svFireTime.value = s.fireClock;
      FIRE_U.svBend.value = s.bend;
      FIRE_U.svRecoil.value = 0.55 * s.presence * (1 - 0.6 * s.speaking) + 0.9 * s.stepImpact;
      FIRE_U.svRecoilCenter.value.set(s.messenger.x, 0, s.messenger.z);
      var cx = camera.position.x, cz = camera.position.z, mx = s.messenger.x, mz = s.messenger.z;
      for (var i = 0; i < fires.length; i++) {
        var f = fires[i], m = f.m;
        m.getWorldPosition(_wp);
        m.rotation.y = Math.atan2(cx - _wp.x, cz - _wp.z);
        var g = f.group === 'far' ? (0.12 + 0.88 * s.revealFar) * (1 + 0.2 * s.voice) : s.flameAll;
        var dx = _wp.x - mx, dz = _wp.z - mz, prox = 1 - ss(4, 16, Math.sqrt(dx * dx + dz * dz));
        g *= 1 + 1.1 * s.stepImpact * prox * s.presence;
        m.material.uniforms.uIntensity.value = f.base * g * m.userData.svGain;
      }
    }
  };

  // ==================================================================
  // 9. 모듈 등록
  //   Sovereign.register('hands', { order: 60, build: function (ctx) { ...; return { update: function (t, s) {} }; } });
  //   ctx = { THREE, SV, lib, scene, camera, renderer, layout, times, palette, layers, fire, query }
  // ==================================================================
  SV.modules = SV.modules || [];
  SV.register = function (name, def) {
    SV.modules.push({ name: name, order: def.order !== undefined ? def.order : 100, build: def.build });
  };
})(window);
