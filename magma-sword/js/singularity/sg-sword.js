/*
 * sg-sword.js — +25 특이점검 SINGULARITY · Event Horizon Blade (컷신 · 강화검 뷰어가 함께 쓰는 모델)
 * ------------------------------------------------------------------
 * 검신은 빛을 전혀 반사하지 않는 검정이다. 날 가장자리에만 가는 광자 고리의 빛이 흐르고, 가드는 작은 블랙홀 —
 * 검은 구(사건의 지평선) · 천천히 도는 강착원반 · 그 위아래로 휘어 보이는 빛의 고리 — 이다.
 * 검신의 평평한 면에는 파괴된 아홉 검의 색이 가는 줄기로 엮여 있고, 각성할 때 낮은 단계의 색부터 차례로 켜진다.
 *   SingularitySword.build({ scale, hdr, bg: { tex, res } }) → { group, parts, set(state), update(t), dispose() }
 *   state = { form: 0~1 (가드에서 자라난다), ring: 0~1 (광자 고리 점등), runes: 0~1 (색 줄기가 차례로 켜진다), power: 0~1.5 (각성의 기운) }
 *   bg 를 주면(컷신) 검신 둘레의 껍질이 뒤 배경을 렌즈처럼 휘어 보인다. 없으면(뷰어) 옅은 빛무리만 그린다.
 * 원점 = 가드 바로 아래 (다른 검들과 같다: 칼날은 +Y, 손잡이는 -Y). 다른 파일에 기대지 않는다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, PI = Math.PI;
  var Y0 = 0.2, LEN = 3.1, W0 = 0.12, TH = 0.016, FLAT = 0.55, GY = 0.08;
  var COLORS = [0x9aa3ad, 0xff5a14, 0xffa23a, 0xff2a2a, 0xffe08a, 0x91cfff, 0x19c8c1, 0x1f6dff, 0xb48cff];      // 파괴된 검들의 대표색 (+0 · 5 · 10 · 15 · 20 · 21 · 22 · 23 · 24)
  function lin(hex, k) { var c = new THREE.Color(hex).convertSRGBToLinear(); if (k !== undefined) c.multiplyScalar(k); return c; }
  function sat(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function ss(a, b, x) { var v = sat((x - a) / (b - a)); return v * v * (3 - 2 * v); }
  function wAt(v) { var tip = v < 0.86 ? 1 : 1 - Math.pow((v - 0.86) / 0.14, 1.6); return W0 * (1 - 0.36 * v) * (0.84 + 0.16 * sat(v / 0.07)) * Math.max(0, tip); }
  function tAt(v) { var tip = v < 0.86 ? 1 : Math.sqrt(Math.max(0, 1 - (v - 0.86) / 0.14)); return TH * (1 - 0.4 * v) * tip; }
  function geo(pos, uv, idx) { var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (idx) g.setIndex(idx); return g; }

  function bladeGeo() {            // 가운데가 평평하고 양 날이 비스듬한 육각 단면
    var N = 36, pos = [], i, f;
    function ring(i) { var v = i / N, w = wAt(v), t = tAt(v), wf = w * FLAT, y = Y0 + v * LEN; return [[w, y, 0], [wf, y, t], [-wf, y, t], [-w, y, 0], [-wf, y, -t], [wf, y, -t]]; }
    for (i = 0; i < N; i++) { var a = ring(i), b = ring(i + 1); for (f = 0; f < 6; f++) { var p0 = a[f], p1 = a[(f + 1) % 6], q0 = b[f], q1 = b[(f + 1) % 6]; pos.push(p0[0], p0[1], p0[2], q1[0], q1[1], q1[2], p1[0], p1[1], p1[2], p0[0], p0[1], p0[2], q0[0], q0[1], q0[2], q1[0], q1[1], q1[2]); } }
    var g = geo(pos); g.computeVertexNormals(); return g;
  }
  function shellGeo(pad) {         // 검신을 감싸는 둥근 껍질 (매끄러운 법선 — 렌즈 왜곡 · 빛무리용)
    var N = 30, M = 16, pos = [], idx = [], i, j;
    for (i = 0; i <= N; i++) {
      var s = i / N, v = -0.05 + 1.11 * s, vc = sat(v), k = Math.sin(PI * s), rx = (wAt(vc) + pad) * Math.pow(k, 0.5), rz = (tAt(vc) + pad * 0.8) * Math.pow(k, 0.5), y = Y0 + v * LEN;
      for (j = 0; j < M; j++) { var a = j / M * 2 * PI; pos.push(Math.cos(a) * rx, y, Math.sin(a) * rz); }
    }
    for (i = 0; i < N; i++) for (j = 0; j < M; j++) { var a0 = i * M + j, a1 = i * M + (j + 1) % M, b0 = a0 + M, b1 = a1 + M; idx.push(a0, b0, a1, a1, b0, b1); }
    var g = geo(pos, null, idx); g.computeVertexNormals(); return g;
  }
  function edgeGeo() {             // 두 날을 따라 흐르는 가는 빛: 날마다 서로 수직인 띠 둘 (어느 쪽에서 봐도 선으로 보인다)
    var N = 40, pos = [], idx = [], sd, i, n = 0;
    for (sd = -1; sd <= 1; sd += 2) for (var kind = 0; kind < 2; kind++) {
      for (i = 0; i <= N; i++) {
        var v = i / N, w = wAt(v) + 0.002, y = Y0 + v * LEN;
        if (kind === 0) pos.push(sd * (w - 0.004), y, 0, sd * (w + 0.009), y, 0); else pos.push(sd * (w + 0.002), y, -0.0065, sd * (w + 0.002), y, 0.0065);
        if (i < N) { var a = n + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      n += (N + 1) * 2;
    }
    return geo(pos, null, idx);
  }
  function veinGeo(side) {         // 평평한 면에 얹는 색 줄기의 띠 (uv.x = 폭, uv.y = 가드 0 → 칼끝 1)
    var v0 = 0.03, v1 = 0.82, n = 12, pos = [], uv = [], idx = [], i;
    for (i = 0; i <= n; i++) { var v = v0 + (v1 - v0) * i / n, w = wAt(v) * FLAT * 0.92, z = side * (tAt(v) + 0.0009), y = Y0 + v * LEN; pos.push(-w * side, y, z, w * side, y, z); uv.push(0, i / n, 1, i / n); if (i < n) { var a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    return geo(pos, uv, idx);
  }
  var NOISE = [
    'float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
    'float pn(vec2 p, float per) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float x0 = mod(i.x, per), x1 = mod(i.x + 1.0, per);',
    '  return mix(mix(h2(vec2(x0, i.y)), h2(vec2(x1, i.y)), f.x), mix(h2(vec2(x0, i.y + 1.0)), h2(vec2(x1, i.y + 1.0)), f.x), f.y); }',
    'float fbm(vec2 p, float per) { float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * pn(p, per); p *= 2.0; per *= 2.0; a *= 0.5; } return s; }'].join('\n');

  function build(opts) {
    opts = opts || {};
    var group = new THREE.Group(), hdr = opts.hdr || 1, bg = opts.bg || null, mats = [], geos = [];
    function M(m) { mats.push(m); return m; }
    function G(g) { geos.push(g); return g; }
    var black = M(new THREE.ShaderMaterial({ vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }' }));      // 어떤 빛에도 반응하지 않는 검정
    var EDGE = lin(0xffb46a), edgeM = M(new THREE.MeshBasicMaterial({ color: new THREE.Color(0, 0, 0), side: THREE.DoubleSide, fog: false }));
    var dark = M(new THREE.MeshStandardMaterial({ color: lin(0x0a0a0c), metalness: 0.7, roughness: 0.5, envMapIntensity: 0.6 }));
    var bandM = M(new THREE.MeshBasicMaterial({ color: new THREE.Color(0, 0, 0), fog: false }));

    // ---- 칼날 ----
    var bladeG = new THREE.Group(); bladeG.name = 'Blade'; group.add(bladeG);
    bladeG.add(new THREE.Mesh(G(bladeGeo()), black));
    var edges = new THREE.Mesh(G(edgeGeo()), edgeM); edges.userData.noShadow = true; bladeG.add(edges);
    var veinU = { uCol: { value: COLORS.map(function (c) { return lin(c); }) }, uLit: { value: 0 }, uGain: { value: 1 }, uTime: { value: 0 } };
    var veinM = M(new THREE.ShaderMaterial({ uniforms: veinU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform vec3 uCol[9]; uniform float uLit; uniform float uGain; uniform float uTime; varying vec2 vUv;',
        'void main() {',
        '  vec3 c = vec3(0.0);',
        '  for (int i = 0; i < 9; i++) {',
        '    float fi = float(i), x = 0.5 + 0.38 * sin(vUv.y * (4.0 + fi * 0.9) + fi * 2.4) * (1.0 - 0.55 * vUv.y);',                 // 서로 엮이며 칼끝으로 모인다
        '    float line = smoothstep(0.075, 0.015, abs(vUv.x - x));',
        '    float f = uLit * 10.0 - fi - vUv.y, lit = smoothstep(0.0, 0.12, f), head = exp(-abs(f) * 14.0) * step(0.001, uLit) * step(uLit, 0.999);',      // 낮은 단계의 색부터, 가드에서 칼끝으로
        '    c += (uCol[i] * (0.8 + 0.2 * sin(uTime * 1.7 + fi * 1.3 + vUv.y * 9.0)) * lit + vec3(1.6) * head) * line;',
        '  }',
        '  gl_FragColor = vec4(c * uGain, 1.0);',
        '}'].join('\n') }));
    [1, -1].forEach(function (sd) { var v = new THREE.Mesh(G(veinGeo(sd)), veinM); v.userData.noShadow = true; bladeG.add(v); });
    // 검신 둘레의 껍질: 컷신에서는 뒤 배경을 휘어 보이고(중력 렌즈), 뷰어에서는 옅은 빛무리만 더한다
    var shellU = { tBg: { value: bg ? bg.tex : null }, uRes: { value: bg ? bg.res : new THREE.Vector2(1, 1) }, uGlow: { value: new THREE.Color() }, uLens: { value: 0.045 } };
    var shellM = M(new THREE.ShaderMaterial({ uniforms: shellU, defines: bg ? { HAS_BG: 1 } : {}, depthWrite: false, transparent: !bg, blending: bg ? THREE.NormalBlending : THREE.AdditiveBlending,
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main() { vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
      fragmentShader: [
        'uniform sampler2D tBg; uniform vec2 uRes; uniform vec3 uGlow; uniform float uLens; varying vec3 vN; varying vec3 vV;',
        'void main() {',
        '  vec3 n = normalize(vN); float f = clamp(dot(n, normalize(vV)), 0.0, 1.0);',                      // 1 = 정면(검신 쪽), 0 = 껍질의 윤곽
        '  vec3 c = uGlow * pow(f, 3.0);',
        '#ifdef HAS_BG',
        '  vec2 uv = gl_FragCoord.xy / uRes - n.xy * uLens * 4.0 * f * (1.0 - f) * vec2(uRes.y / uRes.x, 1.0);',      // 검신 쪽으로 끌어당겨 읽는다 → 배경이 바깥으로 밀려 보인다
        '  c += texture2D(tBg, uv).rgb;',
        '#endif',
        '  gl_FragColor = vec4(c, 1.0);',
        '}'].join('\n') }));
    var shell = new THREE.Mesh(G(shellGeo(0.1)), shellM); shell.renderOrder = -1; shell.userData.noShadow = true; bladeG.add(shell);

    // ---- 가드: 작은 블랙홀 ----
    var guardG = new THREE.Group(); guardG.name = 'Guard'; guardG.position.y = GY; group.add(guardG);
    guardG.add(new THREE.Mesh(G(new THREE.SphereGeometry(0.1, 28, 18)), black));
    var diskU = { uTime: { value: 0 }, uGain: { value: 1 } };
    var diskM = M(new THREE.ShaderMaterial({ uniforms: diskU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: [
        'varying vec2 vP; varying float vDop;',
        'void main() {',
        '  vP = position.xy; vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz, wc = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;',
        '  vec3 L = normalize((modelMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);',
        '  vDop = dot(cross(L, normalize(wp - wc)), normalize(cameraPosition - wp));',                    // 다가오는 쪽 +, 멀어지는 쪽 -
        '  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);',
        '}'].join('\n'),
      fragmentShader: [
        'uniform float uTime; uniform float uGain; varying vec2 vP; varying float vDop;', NOISE,
        'void main() {',
        '  float r = length(vP), rn = (r - 0.15) / 0.31, th = atan(vP.y, vP.x), om = 0.55 * pow(0.15 / r, 1.5);',
        '  float f0 = fract(uTime / 14.0), f1 = fract(uTime / 14.0 + 0.5);',
        '  float n = mix(fbm(vec2((th - om * (f0 - 0.5) * 14.0) * 5.0 / 6.2832, r * 26.0), 5.0), fbm(vec2((th - om * (f1 - 0.5) * 14.0) * 5.0 / 6.2832, r * 26.0 + 17.0), 5.0), abs(2.0 * f0 - 1.0));',
        '  float edge = smoothstep(0.0, 0.14, rn) * (1.0 - smoothstep(0.45, 1.0, rn)), g = 1.0 + 0.5 * vDop;',
        '  vec3 col = mix(vec3(1.0, 0.42, 0.1), vec3(1.0, 0.9, 0.78), clamp(1.15 - rn * 1.2 + 0.6 * vDop, 0.0, 1.0));',
        '  gl_FragColor = vec4(col * edge * (0.3 + 1.5 * n * n) * g * g * g * uGain, 1.0);',
        '}'].join('\n') }));
    var disk = new THREE.Mesh(G(new THREE.RingGeometry(0.15, 0.46, 96, 6)), diskM); disk.rotation.x = -PI / 2; disk.userData.noShadow = true; guardG.add(disk);
    // 사건의 지평선을 감싸는 빛: 광자 고리 + 뒤쪽 원반이 위아래로 휘어 보이는 띠 (늘 카메라를 본다)
    var haloU = { uTime: { value: 0 }, uGain: { value: 1 }, uSize: { value: 0.62 } };
    var haloM = M(new THREE.ShaderMaterial({ uniforms: haloU, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      vertexShader: [
        'uniform float uSize; varying vec2 vQ; varying vec2 vSide; varying vec2 vPole; varying float vTilt;',
        'void main() {',
        '  vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); float sc = length(modelMatrix[0].xyz);',
        '  vec3 L = normalize((modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), V = normalize(-c.xyz), sd = cross(V, L);',
        '  vSide = sd.xy / max(length(sd.xy), 1e-4); vPole = L.xy / max(length(L.xy), 1e-4); vTilt = abs(dot(V, L)); vQ = position.xy * 2.0;',
        '  c.xy += position.xy * uSize * sc; gl_Position = projectionMatrix * c;',
        '}'].join('\n'),
      fragmentShader: [
        'uniform float uTime; uniform float uGain; varying vec2 vQ; varying vec2 vSide; varying vec2 vPole; varying float vTilt;', NOISE,
        'void main() {',
        '  float rho = length(vQ); vec2 q = vQ / max(rho, 1e-4); float ang = atan(vQ.y, vQ.x);',
        '  float ring = exp(-pow((rho - 0.385) / 0.02, 2.0)), band = smoothstep(0.39, 0.44, rho) * (1.0 - smoothstep(0.47, 0.68, rho));',
        '  float n = fbm(vec2(ang * 6.0 / 6.2832, rho * 11.0 - uTime * 0.12), 6.0);',
        '  float w = mix(1.0, mix(0.3, 1.0, pow(abs(dot(q, vPole)), 1.5)), 1.0 - vTilt), g = 1.0 + 0.5 * dot(q, vSide) * (1.0 - vTilt);',
        '  vec3 col = ring * vec3(1.0, 0.9, 0.74) * 1.5 + band * w * (0.25 + 1.3 * n * n) * vec3(1.0, 0.58, 0.22);',
        '  gl_FragColor = vec4(col * g * g * g * uGain, 1.0);',
        '}'].join('\n') }));
    var halo = new THREE.Mesh(G(new THREE.PlaneGeometry(1, 1)), haloM); halo.frustumCulled = false; halo.renderOrder = 3; halo.userData.noShadow = true; guardG.add(halo);

    // ---- 손잡이 · 폼멜 ----
    var gripG = new THREE.Group(); gripG.name = 'Grip'; group.add(gripG);
    var gp = new THREE.Mesh(G(new THREE.CylinderGeometry(0.05, 0.042, 0.88, 18, 1)), dark); gp.position.y = -0.47; gripG.add(gp);
    var bandGeo = G(new THREE.TorusGeometry(0.05, 0.0045, 6, 24)), i;
    for (i = 0; i < 6; i++) { var bd = new THREE.Mesh(bandGeo, bandM); bd.rotation.x = PI / 2; bd.position.y = -0.14 - i * 0.13; bd.scale.setScalar(1 - 0.03 * i); bd.userData.noShadow = true; gripG.add(bd); }
    var pommelG = new THREE.Group(); pommelG.name = 'Pommel'; pommelG.position.y = -0.98; group.add(pommelG);
    pommelG.add(new THREE.Mesh(G(new THREE.SphereGeometry(0.07, 20, 14)), black));
    var pr = new THREE.Mesh(G(new THREE.TorusGeometry(0.105, 0.0055, 6, 40)), bandM); pr.rotation.x = PI / 2; pr.userData.noShadow = true; pommelG.add(pr);

    var state = { form: 1, ring: 1, runes: 1, power: 0 };
    if (opts.scale) group.scale.setScalar(opts.scale);
    return {
      group: group, parts: { blade: bladeG, guard: guardG, grip: gripG, pommel: pommelG }, state: state, COLORS: COLORS,
      set: function (s) { for (var k in s) state[k] = s[k]; },
      update: function (t) {
        var f = state.form, rg = state.ring, p = state.power, k = hdr * rg * (1 + 0.7 * p);
        group.visible = f > 0.001;
        guardG.scale.setScalar(Math.max(1e-4, ss(0, 0.16, f))); bladeG.scale.y = Math.max(1e-4, ss(0.08, 1, f)); gripG.scale.y = Math.max(1e-4, ss(0.08, 0.6, f)); pommelG.scale.setScalar(Math.max(1e-4, ss(0.5, 0.7, f)));
        edgeM.color.copy(EDGE).multiplyScalar((1.0 + 1.3 * (hdr - 1)) * rg * (1 + 0.7 * p)); edges.visible = rg > 0.002;
        bandM.color.copy(EDGE).multiplyScalar(0.55 * k);
        veinU.uLit.value = state.runes; veinU.uGain.value = hdr * (1 + 0.6 * p); veinU.uTime.value = t;
        shellU.uGlow.value.copy(EDGE).multiplyScalar((bg ? 0.22 : 0.16) * k);
        diskU.uTime.value = t; diskU.uGain.value = (0.55 + 0.2 * (hdr - 1)) * (0.25 + 0.75 * rg) * (1 + 0.5 * p);
        haloU.uTime.value = t; haloU.uGain.value = (0.6 + 0.2 * (hdr - 1)) * (0.15 + 0.85 * rg) * (1 + 0.5 * p);
        disk.rotation.z = t * 0.05;
      },
      dispose: function () { geos.forEach(function (g) { g.dispose(); }); mats.forEach(function (m) { m.dispose(); }); }
    };
  }
  global.SingularitySword = { build: build, COLORS: COLORS };
})(window);
