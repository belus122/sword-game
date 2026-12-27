/*
 * lu-cut.js — LunariaCinematic: +26 LUNARIA 각성 컷신의 실시간 버전 (영상판은 lunaria/cutscene/LUNARIA_Cutscene_Final.mp4)
 * ------------------------------------------------------------------
 * 영상판과 같은 타임라인 · 카메라 · 꽃 배치를 쓴다 (lu-cut-data.js 는 lunaria/cutscene/export_realtime.py 가 만든다).
 * 한 프레임 = renderAt(t). 모든 움직임이 t 만의 함수라 어느 시점이든 바로 그릴 수 있다.
 *   꽃잎 1,458장의 개화와 검 조각 307개의 조립은 정점 셰이더가 계산한다 → CPU 부담과 그리기 호출이 적다.
 *   URL: ?embed=1 (강화검 뷰어의 iframe)  ?t=80 (정지 화면)  ?q=high|medium|low  ?debug=1
 *   호스트 약속(+20 ~ +25 컷신과 같다): { sv: 'ready' } → 부모가 { sv: 'play' } → 끝나거나 건너뛰면 { sv: 'done' }
 *   소리는 lunaria.mp3 (악보: lunaria/cutscene/lunaria_score.js, ?mute=1 로 끈다). 장면의 순간은 cues 로도 알린다: 부모에게 { sv: 'cue', id, t }, 페이지 안에서는 LunariaCinematic.onCue(id, t).
 *   이 컷신은 화면 연출만 한다 — 저장 데이터나 보유 검에는 손대지 않는다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, D = global.LUNARIA_CUT, V3 = THREE.Vector3, PI = Math.PI, TAU = PI * 2, END = D.duration, AWAKE = D.times.awake;
  var Q = {}; location.search.slice(1).split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) Q[p[0]] = p[1] === undefined ? '1' : decodeURIComponent(p[1]); });
  function $(id) { return document.getElementById(id); }
  var el = { canvas: $('lu'), gate: $('gate'), end: $('end'), title: $('title'), start: $('start'), replay: $('replay'), skip: $('skip'), dbg: $('dbg') };
  var QUALITY = { high: { pr: 1.5, msaa: 4, snow: 1100, motes: 1000, bloom: 0.75, grass: 1 }, medium: { pr: 1.25, msaa: 2, snow: 700, motes: 600, bloom: 0.5, grass: 0.6 }, low: { pr: 1, msaa: 0, snow: 380, motes: 320, bloom: 0.4, grass: 0.3 } };
  var quality = QUALITY[Q.q] ? Q.q : (global.PERF && global.PERF.low ? 'low' : 'high'), autoQ = !QUALITY[Q.q], BUILD = QUALITY[quality], dyn = 1;

  // ---- 수학 ---------------------------------------------------------
  function sat(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ss(a, b, x) { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); }
  function mix(a, b, k) { return a + (b - a) * k; }
  function K(ts, vs, lin) { return function (t) { if (t <= ts[0]) return vs[0]; for (var i = 1; i < ts.length; i++) if (t < ts[i]) { var u = (t - ts[i - 1]) / (ts[i] - ts[i - 1]); return mix(vs[i - 1], vs[i], lin ? u : u * u * (3 - 2 * u)); } return vs[vs.length - 1]; }; }
  function rng(a) { return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function lin(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  function rgb(r, g, b) { return new THREE.Color(r, g, b); }                     // 선형 값 그대로
  function bytes(b64) { var s = atob(b64), n = s.length, a = new Uint8Array(n); for (var i = 0; i < n; i++) a[i] = s.charCodeAt(i); return a; }

  // ---- 시간에 따라 변하는 값 (영상판 LUNARIA_Animation.py 의 animate_light 와 같은 표) ---------------
  var C = {
    w1: K(D.wave1[0], D.wave1[1], true), w2: K(D.wave2[0], D.wave2[1], true), lines: K([0, 18.5, 20.5, 23.5, 30, 36], [-1, 0, 3.2, 8, 24, 60], true),
    moon: K([0, 1, 5, 18, 38, 56, 75, 78.4, 79.3, 82, 90, 100], [0, 0, 0.62, 0.66, 0.74, 0.85, 0.7, 0.58, 1.4, 1.1, 0.92, 0.88]), ritual: K([0, 39, 47, 56, 60, 75, 78.4, 78.9, 82, 90], [0, 0, 0.7, 1.2, 0.7, 0.5, 0.4, 2.6, 1, 0.7]),
    core: K([0, 75.5, 78.4, 78.9, 82, 88, 94, 100], [0, 0, 0.8, 3.2, 1.3, 1, 1.25, 1]), charge: K([0, 75.5, 76.2, 77.8, 78.6, 79.5], [-2.2, -2.2, 0.3, 3.6, 5.2, 7], true),
    back: K([0, 1, 6, 38, 56, 75, 78.4, 79.3, 83, 100], [0, 0, 1.3, 1.5, 1.8, 1.6, 1.2, 3.4, 2.3, 2.1]), front: K([0, 2, 10, 38, 56, 66, 78.4, 79.6, 86, 100], [0, 0, 0.16, 0.22, 0.42, 0.75, 0.6, 1.15, 0.95, 0.9]), heart: K([0, 47, 55.6, 57.2, 63, 69, 75.5, 78.3, 78.8, 82, 90, 100], [0, 0, 5, 2.4, 1.2, 0.6, 0.6, 2, 14, 4, 2, 1.8]),
    heartY: K([0, 56, 62.7, 64, 75.5, 77.8, 80, 86], [3.2, 3.2, 6.6, 4.2, 2.9, 5, 4.6, 5]), expo: K([0, 0.8, 3, 4.6, 77.6, 78.5, 78.75, 80.6, 97.2, 98.6, 99.6, 100], [-16, -8, -0.9, 0, 0, -0.8, 0.55, 0, 0, -2, -8, -16]),
    snow: K([0, 3, 12, 60, 78, 86, 100], [0.3, 0.35, 0.62, 0.55, 0.5, 1, 1], true), motes: K([0, 18, 24, 36, 56, 78, 82, 100], [0, 0, 0.28, 0.62, 0.5, 0.4, 1, 0.9], true), dust: K([0, 38.5, 46, 56, 76, 78, 81, 86, 100], [0, 0, 0.5, 0.8, 0.45, 0.9, 1, 0.35, 0.25], true),
    title: K([0, 93.2, 95.2, 97.6, 98.8], [0, 0, 1, 1, 0])
  };
  var U = { uT: { value: 0 }, uW1: { value: 0 }, uW2: { value: 0 }, uLines: { value: 0 }, uRitual: { value: 0 }, uCore: { value: 0 }, uCharge: { value: -3 }, uMoon: { value: 0 }, uFog: { value: rgb(0, 0, 0) }, uMoonMap: { value: null } };

  // ---- 렌더러 -------------------------------------------------------
  var renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false;
  var scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 600); scene.fog = new THREE.FogExp2(0x000000, 0.0095);
  var MOON = new V3().fromArray(D.moonAt), MR = D.moonR;
  scene.environment = (function () {
    var pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 8), new THREE.MeshBasicMaterial({ color: rgb(0.012, 0.009, 0.045), side: THREE.BackSide })));
    [[1.0, 0.95, 1.35, 0, 7, -9, 9, 8], [0.75, 0.8, 1.05, -8, 4, 7, 6, 7], [0.35, 0.28, 0.9, 9, 2, 3, 5, 8]].forEach(function (p) { var m = new THREE.Mesh(new THREE.PlaneGeometry(p[6], p[7]), new THREE.MeshBasicMaterial({ color: rgb(p[0], p[1], p[2]), side: THREE.DoubleSide })); m.position.set(p[3], p[4], p[5]); m.lookAt(0, 0, 0); s.add(m); });
    var t = pm.fromScene(s, 0.03).texture; pm.dispose(); return t;
  })();
  var rig = { hemi: new THREE.HemisphereLight(0x6a5cd0, 0x0a0620, 0.2), back: new THREE.DirectionalLight(0xb6a8ff, 1), front: new THREE.DirectionalLight(0xc4d0ff, 0.5), heart: new THREE.PointLight(0x9a7cff, 0, 26, 2) };
  rig.back.position.copy(MOON); rig.front.position.set(-7, 9, 13); scene.add(rig.hemi, rig.back, rig.front, rig.heart);

  // ---- 셰이더 조각 ---------------------------------------------------
  var NOISE = 'float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }\n' +
    'float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z); }\n';
  var HEAD = 'uniform float uT, uW1, uW2, uLines, uRitual, uCore, uCharge;\n';
  // 표준 재질에 코드를 끼운다. o.vhead / o.vpos(transformed 를 고친다) / o.vnor(objectNormal) / o.fhead / o.diff / o.emit
  function patch(m, o) {
    m.onBeforeCompile = function (s) {
      Object.keys(U).forEach(function (k) { s.uniforms[k] = U[k]; }); Object.keys(o.u || {}).forEach(function (k) { s.uniforms[k] = o.u[k]; });
      s.vertexShader = HEAD + 'varying vec3 vWp; varying vec3 vLp; varying float vB;\n' + (o.vhead || '') + s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vB = -1000.0;\n' + (o.vnor || ''))
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.vpos || '') + '\n vLp = position; vec4 wq = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n wq = instanceMatrix * wq;\n#endif\n vWp = (modelMatrix * wq).xyz;');
      s.fragmentShader = HEAD + NOISE + 'varying vec3 vWp; varying vec3 vLp; varying float vB;\n' + (o.fhead || '') + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n float rr = length(vWp.xz); float a1 = smoothstep(0.0, 3.0, uW1 - rr), a2 = smoothstep(0.0, 3.0, uW2 - rr);\n' + (o.diff || ''))
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (o.emit || ''));
    };
    m.customProgramCacheKey = function () { return o.key; }; return m;
  }
  function std(p) { return new THREE.MeshStandardMaterial(p); }
  function add(vs, fs, u) { return new THREE.ShaderMaterial({ uniforms: Object.assign({}, U, u), vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }); }

  var S = {}, camT = D.camera, cuts = {}, shotLast = [], tmp = new V3(), tmp2 = new V3(), m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), sc = new V3(), eu = new THREE.Euler(), composer, bloom, post;
  camT.cuts.forEach(function (i) { cuts[i] = true; });

  // ---- 하늘 · 달 · 물 ------------------------------------------------
  function buildSky(moonImg) {
    var tex = new THREE.Texture(moonImg); tex.encoding = THREE.sRGBEncoding; tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = 4; tex.needsUpdate = true; U.uMoonMap.value = tex;
    var SKY = NOISE + 'uniform float uMoon; vec3 sky(vec3 d) { float up = smoothstep(-0.02, 0.7, d.y); vec3 c = mix(vec3(0.036, 0.024, 0.13), vec3(0.0025, 0.0025, 0.016), up); vec3 m = normalize(vec3(' + MOON.toArray().map(function (x) { return x.toFixed(2); }).join(',') + '));\n' +
      ' float a = acos(clamp(dot(d, m), -1.0, 1.0)); c += vec3(0.30, 0.16, 1.0) * 0.62 * pow(max(0.0, 1.0 - a / 0.72), 3.2) * uMoon; return c * (0.10 + 0.48 * uMoon) * 1.9; }\n';
    S.sky = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p; }',
      fragmentShader: SKY + 'varying vec3 vD; void main() { vec3 d = normalize(vD), c = sky(d); vec3 q = d * 95.0, i = floor(q); float h = h31(i); vec3 o = vec3(h31(i + 7.0), h31(i + 13.0), h31(i + 19.0)) * 0.6 + 0.2;\n float s = pow(h, 26.0) * smoothstep(0.16, 0.0, length(fract(q) - o)) * smoothstep(0.05, 0.3, d.y); c += vec3(3.0, 2.9, 4.0) * s * min(1.0, uMoon * 1.4); gl_FragColor = vec4(c, 1.0); }' }));
    S.sky.renderOrder = -10; S.sky.frustumCulled = false; scene.add(S.sky);
    S.moon = new THREE.Mesh(new THREE.SphereGeometry(MR, 64, 40), new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec2 vUv; varying vec3 vN, vV; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform sampler2D uMoonMap; uniform float uMoon; varying vec2 vUv; varying vec3 vN, vV; void main() { vec3 c = texture2D(uMoonMap, vUv).rgb; float f = dot(normalize(vN), normalize(vV)); gl_FragColor = vec4(c * uMoon * 0.95 * mix(0.42, 1.0, smoothstep(0.0, 0.75, f)), 1.0); }' }));
    S.moon.position.copy(MOON); S.moon.rotation.y = 2.62; scene.add(S.moon);
    // 물: 반사 방향으로 하늘과 달을 직접 계산한다 (장면을 두 번 그리지 않는다)
    S.water = new THREE.Mesh(new THREE.PlaneGeometry(440, 440).rotateX(-PI / 2), new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: SKY + 'uniform sampler2D uMoonMap; uniform vec3 uFog; uniform float uT, uLines, uRitual, uW2; varying vec3 vW; void main() { vec3 V = vW - cameraPosition; float dist = length(V); V /= dist; vec2 p = vW.xz; float fade = 1.0 / (1.0 + dist * 0.05); float t = uT * 0.35;\n' +
        ' vec2 g = vec2(vn(vec3(p * 1.1, t)) - vn(vec3(p * 1.1 + vec2(0.35, 0.0), t)), vn(vec3(p * 1.1, t)) - vn(vec3(p * 1.1 + vec2(0.0, 0.35), t))) + 0.35 * vec2(vn(vec3(p * 5.0, t * 2.0)) - 0.5, vn(vec3(p * 5.0 + 9.0, t * 2.0)) - 0.5) * fade;\n' +
        ' vec3 N = normalize(vec3(g.x * 0.085, 1.0, g.y * 0.085)), R = reflect(V, N); R.y = abs(R.y) + 0.002; float F = 0.05 + 0.95 * pow(1.0 - max(0.0, -dot(V, N)), 4.0); vec3 c = sky(normalize(R));\n' +
        ' vec3 oc = vW - vec3(' + MOON.toArray().map(function (x) { return x.toFixed(2); }).join(',') + '); float b = dot(oc, R), q = b * b - dot(oc, oc) + ' + (MR * MR).toFixed(1) + '; if (q > 0.0) { vec3 n = normalize(oc + R * (-b - sqrt(q))); float cs = cos(-2.62), sn = sin(-2.62); vec3 o = vec3(cs * n.x + sn * n.z, n.y, -sn * n.x + cs * n.z); vec2 uv = vec2(atan(o.z, -o.x) / 6.28318 + 0.5, asin(clamp(o.y, -1.0, 1.0)) / 3.14159 + 0.5); uv.x = fract(atan(o.z, -o.x) / 6.28318 + 1.0); c = texture2D(uMoonMap, uv, -6.0).rgb * uMoon * 0.75; }\n' +
        ' float r = length(p); c = c * F * 0.8 + vec3(0.002, 0.0018, 0.008) + vec3(0.10, 0.06, 0.34) * smoothstep(6.0, 0.0, abs(uLines - r)) * 0.10 * step(0.0, uLines) + vec3(0.10, 0.07, 0.30) * uRitual * 0.12 * exp(-max(0.0, r - 5.2) * 0.45);\n' +
        ' c = mix(uFog, c, exp(-pow(dist * 0.0095, 2.0))); gl_FragColor = vec4(c, 1.0); }' })); scene.add(S.water);
  }

  // ---- 정원 ----------------------------------------------------------
  function buildGarden(G, LM) {
    var mats = {
      Earth: patch(std({ color: 0xffffff, roughness: 1, envMapIntensity: 0.35 }), { key: 'earth', diff: 'float n = vn(vWp * 0.8) * 0.6 + vn(vWp * 3.1) * 0.4; diffuseColor.rgb = mix(vec3(0.020, 0.020, 0.050), vec3(0.075, 0.075, 0.14), smoothstep(0.42, 0.68, n)) * smoothstep(-0.05, 0.22, vWp.y) * (0.6 + 0.8 * vn(vWp * 13.0));' }),
      Stone: patch(std({ color: 0xffffff, roughness: 0.82, envMapIntensity: 0.35 }), { key: 'stone', diff: 'float n = vn(vWp * 2.2) * 0.5 + vn(vWp * 9.0) * 0.3 + vn(vWp * 27.0) * 0.2; diffuseColor.rgb = mix(vec3(0.010, 0.009, 0.020), vec3(0.055, 0.052, 0.088), smoothstep(0.3, 0.72, n));' }),
      Lines: patch(std({ color: 0x0a0620, roughness: 0.4 }), { key: 'lines', emit: 'float d = uLines - rr; totalEmissiveRadiance += vec3(0.36, 0.22, 1.0) * (5.0 * smoothstep(0.0, 0.5, d) * smoothstep(7.0, 0.5, d) + smoothstep(0.0, 1.5, d) * (0.7 + 1.0 * uRitual));' }),
      Spire: patch(std({ color: rgb(0.16, 0.12, 0.36), roughness: 0.3, envMapIntensity: 0.5 }), { key: 'spire', emit: 'totalEmissiveRadiance += vec3(0.38, 0.24, 1.0) * (0.012 + 0.15 * a1 + 0.2 * a2) * (0.35 + 1.1 * smoothstep(4.5, 0.0, vWp.y));' }),
      Stem: patch(std({ color: rgb(0.10, 0.07, 0.26), roughness: 0.3 }), { key: 'stem', emit: 'totalEmissiveRadiance += vec3(0.38, 0.24, 1.0) * (0.01 + 0.12 * a1 + 0.12 * a2);' })
    };
    ['Earth', 'Stone', 'Lines', 'Spire', 'Stem'].forEach(function (n) { var m = new THREE.Mesh(G['Env_' + n], mats[n]); scene.add(m); m.matrixAutoUpdate = false; m.frustumCulled = false; });
    var gr = new Float32Array(bytes(D.grass).buffer), n = Math.floor(gr.length / 12 * BUILD.grass), grass = new THREE.InstancedMesh(G.Env_Grass, mats.Spire, n);
    for (var i = 0; i < n; i++) grass.setMatrixAt(i, mat34(gr, i * 12)); grass.frustumCulled = false; scene.add(grass);

    // 꽃잎: 닫힘 → 첫 개화 → 두 번째 개화. 각도는 정점 셰이더가 구한다
    var raw = new Float32Array(bytes(D.inst).buffer), W = 18, at = 0, F = LM.LUN_FrostCrystal;
    var opt = { key: 'petal', vhead: 'attribute vec4 iA; attribute vec2 iB; float uClosed; vec2 rot2(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(p.x * c - p.y * s, p.x * s + p.y * c); }\n',
      vnor: 'float k1 = smoothstep(0.0, 1.0, clamp((uT - iA.x) / iA.y, 0.0, 1.0)), k2 = smoothstep(0.0, 1.0, clamp((uT - iB.x) / 1.6, 0.0, 1.0)); float el = mix(mix(iA.z, iA.w, k1), iB.y, k2); uClosed = 1.0 - mix(0.9 * k1, 1.0, k2); objectNormal.xy = rot2(objectNormal.xy, el);\n',
      vpos: 'float tx = max(0.0, transformed.x); transformed.z *= 1.0 - 0.18 * uClosed; transformed.y = transformed.y * (1.0 - 0.35 * uClosed) + uClosed * tx * (0.05 * floor(fract(iA.x * 7.31) * 3.0) * (1.0 - tx) + 0.09 * tx); transformed.xy = rot2(transformed.xy, el);\n',
      diff: 'diffuseColor.rgb = mix(vec3(0.012, 0.010, 0.040), diffuseColor.rgb * 0.8, 0.10 + 0.90 * a1);', emit: 'totalEmissiveRadiance *= 0.035 + 0.68 * a1 + 0.62 * a2;' };
    D.instCounts.forEach(function (cnt, kind) {
      var g = G['Petal_' + kind].clone(), A = new Float32Array(cnt * 4), B = new Float32Array(cnt * 2), m = patch(std({ map: F.map, emissiveMap: F.emissiveMap, emissive: 0xffffff, roughness: 0.42, envMapIntensity: 0.45, side: THREE.DoubleSide }), opt), mesh = new THREE.InstancedMesh(g, m, cnt);
      for (var i = 0; i < cnt; i++, at += W) { mesh.setMatrixAt(i, mat34(raw, at)); A.set([raw[at + 12], raw[at + 13], raw[at + 14], raw[at + 15]], i * 4); B.set([raw[at + 16], raw[at + 17]], i * 2); }
      g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 2)); mesh.frustumCulled = false; scene.add(mesh);
    });
    // 떠다니는 꽃잎
    var kp = D.instKinds.indexOf('mid'), pm = std({ map: F.map, emissiveMap: F.emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.2, roughness: 0.3, side: THREE.DoubleSide });
    S.petals = new THREE.InstancedMesh(G['Petal_' + kp], pm, D.petals.length); S.petals.frustumCulled = false; S.petals.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(S.petals);
  }
  function mat34(a, o) { return m4.set(a[o], a[o + 1], a[o + 2], a[o + 3], a[o + 4], a[o + 5], a[o + 6], a[o + 7], a[o + 8], a[o + 9], a[o + 10], a[o + 11], 0, 0, 0, 1); }

  function updatePetals(t) {       // LUNARIA_VFX.petal_state 와 같은 식 (Blender 좌표로 구해 마지막에 바꾼다)
    var P = D.petals, i, r, k, w, x, y, z, a, R, sz, b, ex, u, s; S.petals.visible = t > 31; if (!S.petals.visible) return;
    for (i = 0; i < P.length; i++) {
      r = P[i]; k = Math.max(0, t - r.t0); w = ss(r.t0 + 1.2, r.t0 + 9.5, t); b = Math.max(0, t - AWAKE); ex = 1 - Math.exp(-b * 0.75);
      x = r.src[0] + 0.55 * Math.sin(k * 0.45 + r.a) * Math.min(1, k) + 0.1 * k; y = r.src[1] + 0.55 * Math.cos(k * 0.38 + r.a * 2) * Math.min(1, k); z = r.src[2] + 0.52 * Math.pow(k, 0.9) + 0.12 * Math.sin(k * 1.1 + r.a);
      a = r.a + 0.2 * (t - 38) + 0.16 * Math.max(0, t - 46) * ss(46, 52, t) + ex * 0.35; R = r.R * (1 - 0.42 * ss(56, 70, t) * (0.5 + 0.5 * r.q)) + 0.25 * Math.sin(t * 0.5 + r.a * 3) + ex * r.burst;
      sz = r.h + 0.35 * Math.sin(t * 0.42 + r.a * 5) + 0.6 * ss(56, 74, t) * r.q + ex * r.lift - 0.1 * b * ss(2, 8, b);
      x = mix(x, Math.cos(a) * R, w); y = mix(y, Math.sin(a) * R, w); z = mix(z, sz, w); s = r.size * ss(r.t0, r.t0 + 0.8, t);
      if (r.feeds) { if (t < AWAKE) { u = 1 - Math.pow(ss(r.feeds - 2.6, r.feeds, t), 1.6); x *= u; y *= u; z = r.to + (z - r.to) * u; s *= 1 - ss(r.feeds - 0.5, r.feeds, t); } else s *= ss(0, 0.5, b); }
      eu.set(r.r0[0] + r.rot[0] * (t - r.t0), r.r0[1] + r.rot[1] * (t - r.t0), r.r0[2] + r.rot[2] * (t - r.t0) + 0.5 * Math.sin(t * 0.7 + i));
      S.petals.setMatrixAt(i, m4.compose(tmp.set(x, z, -y), qt.setFromEuler(eu), sc.setScalar(Math.max(s, 1e-4))));
    }
    S.petals.instanceMatrix.needsUpdate = true;
  }

  // ---- 검: 원본 조각이 저마다의 시각에 태어난다 ------------------------
  function buildSword(G, LM) {
    S.sword = new THREE.Group(); scene.add(S.sword);
    var V = 'attribute float _birth, _dur; attribute vec3 _pivot, _fold; vec3 rq(vec3 p, vec3 a, float g) { float c = cos(g), s = sin(g); return p * c + cross(a, p) * s + a * dot(a, p) * (1.0 - c); }\n';
    Object.keys(G).filter(function (n) { return n.indexOf('Sword_') === 0; }).forEach(function (n) {
      var k = n.slice(6), m = LM['LUN_' + k].clone(), en = k === 'Energy', chg = en ? 7 : k === 'Pearl' ? 0.9 : 1.6, hot = /Energy|Gem|VioletCrystal|Pearl/.test(k);
      patch(m, { key: 'sword' + k, vhead: V, vnor: 'float kk = clamp((uT - _birth) / max(_dur, 0.001), 0.0, 1.0), ub = kk - 1.0, ez = 1.0 + ub * ub * (2.0 * ub + 1.0), fl = length(_fold); vec3 ax = fl > 0.0001 ? _fold / fl : vec3(0.0, 1.0, 0.0); if (_dur > 0.0) objectNormal = rq(objectNormal, ax, fl * (1.0 - ez)); else vB = _birth;\n',
        vpos: 'if (_dur > 0.0) transformed = _pivot + rq(transformed - _pivot, ax, fl * (1.0 - ez)) * (kk <= 0.0 ? 0.0 : ez * mix(0.3, 1.0, smoothstep(0.0, 0.7, kk)));\n',
        diff: 'float bb = vB + (vn(vLp * 7.0) - 0.5) * 0.30; if (uT < bb) discard;',
        emit: (k === 'FrostCrystal' ? 'totalEmissiveRadiance *= 0.45;\n' : '') + (hot ? 'float lit = smoothstep(0.0, 0.5, uCharge - vLp.y), hd = lit * smoothstep(1.3, 0.3, uCharge - vLp.y); totalEmissiveRadiance = totalEmissiveRadiance * (0.15 + 0.85 * lit) * ' + (en ? '1.6' : '1.0') + ' + (hd + lit * uCore * 0.35) * ' + chg.toFixed(1) + ' * ' + (en ? 'vec3(0.24, 0.15, 1.0)' : k === 'Pearl' ? 'vec3(0.3, 0.26, 0.55)' : 'totalEmissiveRadiance') + ';\n' : '') + 'totalEmissiveRadiance += vec3(0.62, 0.48, 1.0) * 7.0 * exp(-max(0.0, uT - bb) * 9.0) * step(-900.0, vB);' });
      var mesh = new THREE.Mesh(G[n], m); mesh.frustumCulled = false; S.sword.add(mesh);
    });
  }

  // ---- 의식의 고리 · 빛줄기 · 씨앗 · 결정 조각 · 파동 --------------------
  function buildMagic(G, LM) {
    var RINGS = [['Inner', 0.95, 0, 0, -0.22, 39.5, 78.4], ['Outer', 0.8, 0, 0, 0.13, 40.6, 78.4], ['GyroA', 3.75, 1.32, 0.22, 0.16, 43, 57.2], ['GyroB', 3.75, 1.05, -0.55, -0.12, 44.4, 57.6]];
    S.rings = RINGS.map(function (r) {
      var g = new THREE.Group(), u = { uRev: { value: 0 } }, o = { key: 'ring', u: u, fhead: 'uniform float uRev;\n', diff: 'float an = atan(-vLp.z, vLp.x) / 6.28318 + 0.5; if (an > uRev) discard;', emit: 'totalEmissiveRadiance += vec3(0.6, 0.48, 1.0) * 5.0 * smoothstep(0.02, 0.0, uRev - an) * step(uRev, 1.02);' };
      [['Silver', std({ color: rgb(0.8, 0.8, 0.88), metalness: 0.9, roughness: 0.3 })], ['Energy', std({ color: 0x100830, emissive: rgb(0.24, 0.15, 1), emissiveIntensity: 3 })], ['FrostCrystal', std({ color: rgb(0.5, 0.4, 0.95), emissive: rgb(0.3, 0.2, 0.9), emissiveIntensity: 0.8, roughness: 0.25 })]].forEach(function (p) { g.add(new THREE.Mesh(G['Ring_' + r[0] + '_' + p[0]], patch(p[1], Object.assign({}, o)))); });
      scene.add(g); return { g: g, u: u, z: r[1], tx: r[2], ty: r[3], spin: r[4], t0: r[5], t1: r[6], gy: r[2] !== 0 };
    });
    [[0.014, 5, 3.4], [0.08, 7, 0.32]].forEach(function (w) {
      var P = [], N = [], uv = [], ix = [], I = [], base = 0;
      D.streams.forEach(function (s, si) {
        var pts = []; for (var i = 0; i < 49; i += 2) pts.push(new V3(s[i * 3], s[i * 3 + 2], -s[i * 3 + 1])); var g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, w[0], w[1], false), n = g.attributes.position.count, j;
        P.push(g.attributes.position.array); N.push(g.attributes.normal.array); uv.push(g.attributes.uv.array); for (j = 0; j < g.index.count; j++) ix.push(g.index.array[j] + base); for (j = 0; j < n; j++) I.push(si); base += n; g.dispose();
      });
      function cat(a, k) { var n = 0, o; a.forEach(function (x) { n += x.length; }); o = new Float32Array(n); n = 0; a.forEach(function (x) { o.set(x, n); n += x.length; }); return new THREE.BufferAttribute(o, k); }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', cat(P, 3)); g.setAttribute('normal', cat(N, 3)); g.setAttribute('uv', cat(uv, 2)); g.setAttribute('si', new THREE.BufferAttribute(new Float32Array(I), 1)); g.setIndex(ix);
      var m = new THREE.Mesh(g, add('attribute float si; varying float vU, vI, vF; void main() { vU = uv.x; vI = si; vec4 mv = modelViewMatrix * vec4(position, 1.0); vF = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
        'uniform float uT; varying float vU, vI, vF; void main() { float t0 = 44.5 + vI * 0.28, fr = 1.15 * smoothstep(0.0, 4.2, uT - t0), tl = mix(-0.25, 1.05, smoothstep(55.5 + vI * 0.12, 59.5 + vI * 0.12, uT)); float e = smoothstep(0.0, 0.12, fr - vU) * smoothstep(0.0, 0.2, vU - tl) * step(t0, uT);\n float p = 0.22 + 0.85 * pow(0.5 + 0.5 * sin(vU * 26.0 - 3.2 * uT + vI * 1.7), 3.0); gl_FragColor = vec4(vec3(0.50, 0.34, 1.0) * e * p * smoothstep(0.0, 0.9, vF) * ' + w[2].toFixed(2) + ', 1.0); }')); m.frustumCulled = false; scene.add(m); (S.streams = S.streams || []).push(m);
    });
    S.seed = new THREE.Group(); var sm = new THREE.MeshBasicMaterial({ color: rgb(20, 17, 26), fog: false }), sg = new THREE.OctahedronGeometry(1, 0);
    [[0.16, 1, 0.16], [0.55, 0.07, 0.07], [0.07, 0.07, 0.55]].forEach(function (s) { var m = new THREE.Mesh(sg, sm); m.scale.fromArray(s); S.seed.add(m); }); scene.add(S.seed);
    S.halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), add('varying vec2 vP; uniform float uS; void main() { vP = position.xy; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * uS; gl_Position = projectionMatrix * mv; }', 'varying vec2 vP; void main() { float r = length(vP); gl_FragColor = vec4(vec3(0.42, 0.28, 1.0) * 1.3 * pow(max(0.0, 1.0 - r), 3.0), 1.0); }', { uS: { value: 0 } })); S.halo.frustumCulled = false; scene.add(S.halo);
    var fx = D.bladeFront, top = K(fx[1], fx[0], true), r = rng(12), n = 150; S.shards = new THREE.InstancedMesh(G.Shard, std({ color: rgb(0.7, 0.65, 1), emissive: rgb(0.5, 0.38, 1), emissiveIntensity: 1.3, roughness: 0.2 }), n); S.shards.frustumCulled = false; scene.add(S.shards); S.shardData = [];
    for (var i = 0; i < n; i++) { var z = mix(fx[1][0], fx[1][4], (i + r()) / n), t1 = top(z); S.shardData.push({ z: z, t1: t1, L: 1.8 + 1.4 * r(), a: r() * TAU, R: 1.6 + 2 * r(), w: (r() * 2 - 1) * 0.16, dz: -1.6 + 2.5 * r(), s: 0.05 + 0.08 * r(), r: r() * 6 }); }
    S.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), add('varying float vF; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vF = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }', 'uniform float uG; varying float vF; void main() { gl_FragColor = vec4(vec3(0.52, 0.38, 1.0) * pow(vF, 5.0) * uG, 1.0); }', { uG: { value: 0 } })); scene.add(S.dome);
    S.wave = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 96, 1).rotateX(-PI / 2), add('varying float vR; void main() { vR = length(position.xz); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', 'uniform float uG; varying float vR; void main() { float s = sin(clamp((vR - 0.8) * 5.0, 0.0, 1.0) * 3.14159); gl_FragColor = vec4(vec3(0.56, 0.42, 1.0) * s * s * uG, 1.0); }', { uG: { value: 0 } })); S.wave.position.y = 0.4; scene.add(S.wave);
    function field(cnt, lo, hi, vel, sway, size, flake, seed, col) {
      var q = rng(seed), P = new Float32Array(cnt * 3), E = new Float32Array(cnt * 3), W = new Float32Array(cnt * 3), i, a; for (i = 0; i < cnt; i++) { var f = 0.6 + 0.8 * q(); for (a = 0; a < 3; a++) { P[i * 3 + a] = lo[a] + (hi[a] - lo[a]) * q(); E[i * 3 + a] = q(); W[i * 3 + a] = vel[a] * f; } }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('seed', new THREE.BufferAttribute(E, 3)); g.setAttribute('vel', new THREE.BufferAttribute(W, 3));
      var u = { uA: { value: 0 }, uPx: { value: 500 }, uLo: { value: new V3().fromArray(lo) }, uHi: { value: new V3().fromArray(hi) }, uSw: { value: new V3().fromArray(sway) }, uC: { value: rgb(col[0], col[1], col[2]) } };
      var m = new THREE.Points(g, add('uniform float uT, uA, uPx; uniform vec3 uLo, uHi, uSw; attribute vec3 seed, vel; varying float vK, vR; void main() { vec3 sp = uHi - uLo, p = uLo + mod(position - uLo + vel * uT, sp); float e = smoothstep(0.0, 0.08, (p.y - uLo.y) / sp.y) * smoothstep(0.0, 0.08, (uHi.y - p.y) / sp.y); p += uSw * sin(seed * 6.28318 + (seed * 0.5 + 0.3) * uT);\n vec4 mv = modelViewMatrix * vec4(p, 1.0); float d = -mv.z; vK = e * clamp((uA - seed.x) * 6.0, 0.0, 1.0) * clamp(d * 0.9 - 1.0, 0.0, 1.0); vR = seed.y * 6.28 + uT * (seed.z - 0.5); float s = mix(' + size[0].toFixed(4) + ', ' + size[1].toFixed(4) + ', pow(seed.y, 2.5)) * uPx / max(d, 0.1); vK *= min(1.0, s * 0.7); gl_PointSize = clamp(s * 2.0, 1.5, 48.0); gl_Position = projectionMatrix * mv; if (vK <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }',
        'uniform vec3 uC; varying float vK, vR; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q), a = ' + (flake ? 'atan(q.y, q.x) + vR; float arm = smoothstep(0.42, 0.0, abs(sin(a * 3.0)) * r * 1.6) * smoothstep(1.0, 0.75, r); a = max(arm, smoothstep(0.3, 0.1, r))' : 'pow(max(0.0, 1.0 - r), 1.6)') + '; gl_FragColor = vec4(uC * a * vK, 1.0); }', u)); m.frustumCulled = false; scene.add(m); return m;
    }
    S.snow = field(BUILD.snow, [-17, 0, -14], [17, 13, 24], [0.07, -0.34, -0.03], [0.35, 0.1, 0.35], [0.016, 0.042], true, 1, [0.75, 0.74, 1]); S.motes = field(BUILD.motes, [-15, 0.05, -15], [15, 8, 20], [0, 0.24, 0], [0.45, 0.15, 0.45], [0.012, 0.045], false, 2, [1.5, 1.15, 2.6]); S.dust = field(Math.round(BUILD.motes * 0.42), [-3.6, 0.4, -3.6], [3.6, 8.5, 3.6], [0, 0.62, 0], [0.3, 0.1, 0.3], [0.012, 0.045], false, 3, [1.6, 1.25, 2.8]);
  }

  function updateMagic(t) {
    S.rings.forEach(function (r) {
      var d = t - r.t0, e = r.gy ? r.t1 : AWAKE + 2.8, g = r.g, k; g.visible = d > 0 && t < e; if (!g.visible) return; r.u.uRev.value = -0.05 + 1.13 * ss(0, 3.6, d);
      eu.set(r.tx + (r.gy ? 0.05 * d : 0), r.ty, r.spin * d * (1 + 0.02 * d), 'ZYX'); qt.setFromEuler(eu); eu.order = 'XYZ'; g.quaternion.set(qt.x, qt.z, -qt.y, qt.w);
      if (r.gy) { g.position.set(0, r.z, 0); g.scale.setScalar(Math.max(0.001, 1 - ss(r.t1 - 2.2, r.t1, t))); } else { k = ss(AWAKE - 0.1, AWAKE + 2.8, t); g.scale.set(1 + 6 * k, 1 - 0.98 * ss(AWAKE - 0.1, AWAKE + 2.6, t), 1 + 6 * k); g.position.set(0, r.z - 0.4 * (1 - ss(0, 4, d)) + 0.3 * k, 0); }
    });
    S.streams.forEach(function (m) { m.visible = t > 44.4 && t < 62; });
    var fx = D.bladeFront, on = t > 47 && t < 63.7, y = t < 56 ? 3.2 : t < 56.6 ? mix(3.2, D.zGuard + 0.1, ss(56, 56.6, t)) : D.zGuard + seedY(t); S.seed.visible = S.halo.visible = on;
    if (on) { S.seed.position.set(0, y, 0); S.halo.position.copy(S.seed.position); S.seed.rotation.y = (t - 47) * 0.39; S.seed.scale.setScalar(Math.max(0.001, seedS(t))); S.halo.material.uniforms.uS.value = haloS(t) * 1.5; }
    S.shards.visible = t > 53 && t < 63; if (S.shards.visible) S.shardData.forEach(function (s, i) {
      var u = (t - s.t1 + s.L) / s.L, live = u > 0 && u < 1, k = live ? 1 - Math.pow(u, 2.2) : 0, a = s.a + 1.5 * u * u; tmp.set(Math.cos(a) * s.R * k + s.w * (1 - k), D.zGuard + s.z + s.dz * k, -Math.sin(a) * s.R * k); eu.set(s.r + u * 3, s.r * 2 + u * 2, 0); S.shards.setMatrixAt(i, m4.compose(tmp, qt.setFromEuler(eu), sc.setScalar(live ? s.s * ss(0, 0.25, u) * (1 - 0.85 * ss(0.9, 1, u)) : 1e-5))); });
    if (S.shards.visible) S.shards.instanceMatrix.needsUpdate = true;
    var b = t - AWAKE, f = waveR(b); S.dome.visible = S.wave.visible = b > 0 && b < 6; S.dome.position.set(0, D.zGuard + 1, 0); S.dome.scale.setScalar(f * 34); S.wave.scale.set(f * 52, 1, f * 52); var gn = waveG(b); S.dome.material.uniforms.uG.value = gn * 1.5; S.wave.material.uniforms.uG.value = gn * 3.2;
    S.snow.material.uniforms.uA.value = C.snow(t); S.motes.material.uniforms.uA.value = C.motes(t); S.dust.material.uniforms.uA.value = C.dust(t);
  }
  var bf = D.bladeFront, seedY = K([56.6].concat(bf[0], [63.3]), [0.1].concat(bf[1], [4.4])), seedS = K([47, 52, 55.6, 56.4, 57.2, 62.3, 63.05, 63.7], [0, 0.16, 0.38, 0.55, 0.2, 0.16, 0.34, 0]), haloS = K([47, 52, 55.6, 56.4, 57.2, 62.3, 63.05, 63.7], [0, 0.35, 0.85, 1.1, 0.5, 0.42, 0.8, 0]);
  var waveR = K([0, 0.4, 1, 2, 3.2, 4.6, 6], [0.01, 0.16, 0.34, 0.58, 0.78, 0.93, 1], true), waveG = K([0, 0.25, 1.2, 3, 5.8], [0, 1, 0.75, 0.25, 0]);

  // ---- 카메라: 영상판에서 0.1초마다 뽑은 값을 매끄럽게 잇는다 -------------
  function camAt(t) {
    var T = camT.t, n = T.length, lo = 0, hi = n - 1, m; t = Math.min(t, T[n - 1]); while (hi - lo > 1) { m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; }
    var i = lo, j = cuts[i] ? i : i + 1, h = Math.max(1e-6, T[j] - T[i]), u = i === j ? 0 : (t - T[i]) / h, a = i > 0 && !cuts[i - 1] ? i - 1 : i, b = j < n - 1 && !cuts[j] ? j + 1 : j;
    function c(A) { var p = A[i], q = A[j], m0 = a === i ? q - p : (q - A[a]) / (T[j] - T[a]) * h, m1 = b === j ? q - p : (A[b] - p) / (T[b] - T[i]) * h, u2 = u * u, u3 = u2 * u; return p * (2 * u3 - 3 * u2 + 1) + m0 * (u3 - 2 * u2 + u) + q * (3 * u2 - 2 * u3) + m1 * (u3 - u2); }
    function v(A, o) { var k = [0, 1, 2].map(function (x) { return c({ [i]: A[i][x], [j]: A[j][x], [a]: A[a][x], [b]: A[b][x] }); }); return o.set(k[0], k[1], k[2]); }
    v(camT.pos, camera.position); v(camT.to, tmp2); var th = 18 / c(camT.lens), tv = Math.max(th * 9 / 16, th * 0.6 / camera.aspect);      // 세로 화면에서는 위아래를 넓혀 검이 잘리지 않게 한다
    camera.fov = 2 * Math.atan(tv) * 180 / PI; camera.updateProjectionMatrix(); camera.lookAt(tmp2);
  }

  // ---- 한 프레임 -----------------------------------------------------
  function renderAt(t) {
    renderer.info.reset(); camAt(t); var mo = C.moon(t), px = renderer.domElement.height / (2 * Math.tan(camera.fov * PI / 360));
    U.uT.value = t; U.uW1.value = C.w1(t); U.uW2.value = C.w2(t); U.uLines.value = C.lines(t); U.uRitual.value = C.ritual(t); U.uCore.value = C.core(t); U.uCharge.value = C.charge(t); U.uMoon.value = mo;
    U.uFog.value.setRGB(0.036, 0.024, 0.13).multiplyScalar((0.1 + 0.48 * mo) * 1.9); scene.fog.color.copy(U.uFog.value);
    rig.back.intensity = C.back(t) * 0.6; rig.front.intensity = C.front(t); rig.hemi.intensity = 0.05 + 0.3 * mo; rig.heart.intensity = C.heart(t); rig.heart.position.set(0, C.heartY(t), 2);
    S.sword.visible = t > 56.7; S.sword.position.y = D.zGuard + D.zRise * ss(79.2, 85.5, t) + 0.045 * Math.sin(t * 0.9) * ss(74, 80, t); S.sword.rotation.y = 0.1 * Math.sin((t - 56) * 0.22) * (1 - ss(86, 93, t));
    [S.snow, S.motes, S.dust].forEach(function (m) { m.material.uniforms.uPx.value = px; }); updatePetals(t); updateMagic(t);
    post.uniforms.uExpo.value = Math.pow(2, C.expo(t)); post.uniforms.uSeed.value = (t * 61) % 97; composer.render();
    var o = C.title(t); el.title.style.opacity = o; el.title.style.transform = 'scale(' + (1 + 0.035 * sat((t - 93.2) / 5.6)).toFixed(4) + ')'; API.t = t;
  }
  function buildPost() {
    var rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: BUILD.msaa }); composer = new THREE.EffectComposer(renderer, rt); composer.addPass(new THREE.RenderPass(scene, camera)); bloom = new THREE.UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.55, 0.8); composer.addPass(bloom);
    post = new THREE.ShaderPass({ uniforms: { tDiffuse: { value: null }, uExpo: { value: 1 }, uSeed: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D tDiffuse; uniform float uExpo, uSeed; varying vec2 vUv;\n vec3 neutral(vec3 c) { float x = min(c.r, min(c.g, c.b)), o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o; float p = max(c.r, max(c.g, c.b)); if (p < 0.76) return c; float d = 0.24, n = 1.0 - d * d / (p + d - 0.76); c *= n / p; float g = 1.0 - 1.0 / (0.15 * (p - n) + 1.0); return mix(c, vec3(n), g); }\n' +
        ' void main() { vec3 c = texture2D(tDiffuse, vUv).rgb * uExpo; vec2 q = vUv - 0.5; c *= 1.0 - 0.55 * dot(q, q) * 1.6; c = neutral(max(c, 0.0)); c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); c += (fract(sin(dot(gl_FragCoord.xy + uSeed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0 * 1.5; gl_FragColor = vec4(c, 1.0); }' }); composer.addPass(post);
  }

  // ---- 크기 · 화질 ---------------------------------------------------
  function resize(force) {
    var w = el.canvas.clientWidth, h = el.canvas.clientHeight; if (!w || !h) return false; var pr = Math.min(global.devicePixelRatio || 1, QUALITY[quality].pr) * dyn;
    if (!force && resize.w === w && resize.h === h && resize.pr === pr) return true; resize.w = w; resize.h = h; resize.pr = pr;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false); composer.setPixelRatio(pr); composer.setSize(w, h); var b = QUALITY[quality].bloom; bloom.setSize(w * pr * b, h * pr * b); camera.aspect = w / h; return true;
  }
  var times = [], lastAt = 0, DYN = [1, 0.85, 0.72, 0.6];
  function adapt(now) {
    if (lastAt && now - lastAt < 250) times.push(now - lastAt); lastAt = now; if (times.length < 50) return;
    var avg = times.reduce(function (a, b) { return a + b; }, 0) / times.length, k = DYN.indexOf(dyn); times = []; API.avgMs = avg;
    if (avg > 23) { if (k < 3) dyn = DYN[k + 1]; else if (autoQ && quality !== 'low') { quality = quality === 'high' ? 'medium' : 'low'; } } else if (avg < 12.5 && k > 0) dyn = DYN[k - 1];
  }

  // ---- 재생 · 건너뛰기 · 정리 -----------------------------------------
  var audio = null, mode = 'idle', startAt = 0, raf = 0, disposed = false, cueAt = 0;
  if (!Q.mute) { audio = new Audio('js/lunaria/lunaria.mp3'); audio.preload = 'auto'; audio.volume = 0.8; }
  function hush() { if (audio) audio.pause(); }
  function tellHost(msg, x) { if (Q.embed && global.parent !== global) global.parent.postMessage(Object.assign({ sv: msg }, x), '*'); }
  function showPlaying() { el.gate.style.display = 'none'; el.end.style.display = 'none'; el.skip.style.display = Q.embed ? 'none' : 'block'; }
  function play() {
    if (disposed || !API.ready || mode === 'starting') return; showPlaying(); mode = 'starting'; var done = false;
    function go(sound) { if (done || disposed || mode !== 'starting') return; done = true; times = []; lastAt = 0; cueAt = 0; startAt = performance.now() - (sound ? audio.currentTime * 1000 : 0); mode = 'playing'; if (!sound) hush(); }
    if (!audio) { go(false); return; }
    setTimeout(function () { go(false); }, 1500);          // 브라우저가 소리를 막으면 소리 없이 재생한다
    audio.currentTime = 0; Promise.resolve(audio.play()).then(function () { if (mode === 'starting') go(true); else if (mode !== 'playing') hush(); }, function () { go(false); });
  }
  function finish() { if (mode === 'done') return; mode = 'done'; hush(); el.skip.style.display = 'none'; el.title.style.opacity = 0; post.uniforms.uExpo.value = 0; composer.render(); if (!Q.embed) el.end.style.display = 'flex'; tellHost('done'); if (Q.embed) dispose(); }
  function seek(t) { hush(); mode = 'seek'; showPlaying(); el.skip.style.display = 'none'; resize(); renderAt(+t); return API.stats(); }
  function loop(now) {
    if (disposed) return; raf = requestAnimationFrame(loop); var pw = resize.w, ph = resize.h; if (!resize()) return; if (mode === 'seek' && (pw !== resize.w || ph !== resize.h)) renderAt(API.t); if (mode !== 'playing') return; if (audio && !audio.paused && !audio.ended) { var off = (now - startAt) / 1000 - audio.currentTime; if (Math.abs(off) > 0.06) startAt += off * 1000 * (Math.abs(off) > 0.5 ? 1 : 0.08); }      // 화면이 소리를 따라간다
    var t = Math.max(0, (now - startAt) / 1000);
    while (cueAt < D.cues.length && D.cues[cueAt].t <= t) { var c = D.cues[cueAt++]; tellHost('cue', { id: c.id, t: c.t }); if (API.onCue) API.onCue(c.id, c.t); }
    if (t >= END) { finish(); return; }
    renderAt(t); adapt(now); if (Q.debug) el.dbg.textContent = t.toFixed(2) + 's ' + quality + ' x' + dyn + ' ' + API.avgMs.toFixed(1) + 'ms calls ' + renderer.info.render.calls;
  }
  function onKey(e) { if (e.key === 'Escape' && (mode === 'playing' || mode === 'starting')) finish(); }
  function onMsg(e) { if (e.source === global.parent && e.data && e.data.sv === 'play') play(); }
  function onHide() { if (document.hidden && mode === 'playing') finish(); }
  function dispose() {
    if (disposed) return; disposed = true; if (audio) { hush(); audio.removeAttribute('src'); audio.load(); } cancelAnimationFrame(raf); global.removeEventListener('keydown', onKey); global.removeEventListener('message', onMsg); document.removeEventListener('visibilitychange', onHide); global.removeEventListener('pagehide', dispose);
    scene.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) { Object.keys(o.material).forEach(function (k) { if (o.material[k] && o.material[k].isTexture) o.material[k].dispose(); }); o.material.dispose(); } }); if (U.uMoonMap.value) U.uMoonMap.value.dispose(); if (scene.environment) scene.environment.dispose();
    if (composer) { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); bloom.dispose(); } renderer.dispose();
  }
  global.addEventListener('keydown', onKey); document.addEventListener('visibilitychange', onHide); global.addEventListener('pagehide', dispose);
  el.start.addEventListener('click', play); el.replay.addEventListener('click', play); el.skip.addEventListener('click', finish);
  if (Q.embed) document.documentElement.classList.add('embed');

  var API = global.LunariaCinematic = {
    TOTAL: END, ready: false, avgMs: 0, t: 0, onCue: null, cues: D.cues, scene: scene, camera: camera, renderer: renderer, parts: S, uniforms: U, audio: audio, play: play, seek: seek, finish: finish, dispose: dispose, renderAt: renderAt, mode: function () { return mode; }, quality: function () { return quality; },
    stats: function () { var i = renderer.info; return { t: API.t, calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, quality: quality }; },
    bench: function (t0, t1, n) { var gl = renderer.getContext(), px = new Uint8Array(4), a, i, r = []; for (i = 0; i < n; i++) { a = performance.now(); renderAt(mix(t0, t1, i / (n - 1))); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); r.push(performance.now() - a); } r.sort(function (x, y) { return x - y; }); return { avg: +(r.reduce(function (x, y) { return x + y; }, 0) / n).toFixed(2), p95: +r[Math.floor(n * 0.95) - 1].toFixed(2) }; }
  };

  function parse(b64) { return new Promise(function (ok, no) { new THREE.GLTFLoader().parse(bytes(b64).buffer, '', ok, no); }); }
  function image(b64) { return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = no; i.src = 'data:image/jpeg;base64,' + b64; }); }
  Promise.all([parse(D.glb), parse(global.LUNARIA_DATA.sword), image(D.moon)]).then(function (r) {
    var G = {}, LM = {}; r[0].scene.traverse(function (o) { if (o.isMesh) G[o.name] = o.geometry; }); r[1].scene.traverse(function (o) { if (o.isMesh) LM[o.material.name] = o.material; else return; }); D.glb = D.moon = null; global.LUNARIA_DATA = null;
    buildSky(r[2]); buildGarden(G, LM); buildSword(G, LM); buildMagic(G, LM); D.inst = D.grass = null; buildPost(); resize(true);
    [3, 12, 21, 26, 36, 46, 52, 56.5, 60, 66, 72, 77, 78.8, 80, 88, 95].forEach(renderAt);        // 셰이더를 미리 엮어 재생 중 끊김을 막는다
    el.title.style.opacity = 0; API.ready = true; post.uniforms.uExpo.value = 0; composer.render();
    if (Q.t !== undefined) seek(+Q.t); if (Q.embed) { global.addEventListener('message', onMsg); tellHost('ready'); } else { el.start.disabled = false; el.start.textContent = '시작'; } raf = requestAnimationFrame(loop);
  }).catch(function (e) { console.error('[lunaria]', e); el.start.textContent = '불러오지 못했습니다'; tellHost('done'); });      // 강화는 이미 성공했으므로 컷신 없이 검을 내준다
})(window);
