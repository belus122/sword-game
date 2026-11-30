/*
 * ap-sanctuary.js — AncientSanctuary (RuinsArchitecture · CircularAltar · AncientSeal)
 * ------------------------------------------------------------------
 * 잊힌 천상 문명의 성소. 평범한 돌 던전이 아니다:
 *   어두운 고대의 돌 + 속이 비치는 청록 결정 구조물 + 결정 창 + 빛나는 기하 각인 + 고대의 기계 장치.
 * 전부 실제 3D 형상이다 (배경 그림 없음). 일부러 비대칭 — 부러진 기둥, 끊긴 다리, 허공에 걸린 파편.
 *
 * 배치 (제단 중심 = 원점, 플레이어는 +Z 에서 들어온다):
 *   z = 30      부서진 정문 아치            z = 27 · 22   고대의 길 양옆 기둥 (곳곳이 부러졌다)
 *   z = 18      머리 위의 끊긴 다리          z = 15.7      제단으로 드는 문기둥 한 쌍
 *   원점        원형 제단 (세 단) + 봉인      r = 17        제단을 두른 기념 기둥 여덟
 *   z = -27     거대한 세 아치 — 가운데 아치 안에서 고대의 기계 고리가 돈다. 양옆 아치 뒤에서 사도가 깨어난다
 *   그 너머     겹겹의 먼 첨탑 · 떠 있는 섬 · 하늘의 부서진 고리
 *
 *   update(S): S = { t, wt(멈추는 세계 시간), front(밝아지는 경계 z), sealFront, sealRed, sealBlue, sealGold, brk(봉인이 깨진 정도),
 *                    mech(기계 고리의 세기), lift(파편이 뜨는 정도), redRise, blueRise, glow(전체 밝기), camera }
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, AP = global.AP, T = AP.T, W = AP.W, PAL = AP.PAL, ss = AP.ss, sat = AP.sat, lerp = AP.lerp, hash = AP.hash;
  var PI = Math.PI, V3 = THREE.Vector3;

  // ---- 재질 --------------------------------------------------------
  // 결정: 면마다 각이 지고(미분 노멀), 속에서 빛이 일렁인다. 사도가 깨어나면 붉은빛 · 푸른빛을 받는다.
  var CRY_VS = 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
  var CRY_FS = [
    'uniform vec3 uDeep; uniform vec3 uMid; uniform vec3 uHi; uniform float uTime; uniform float uOpacity; uniform float uBase; uniform float uGain; uniform float uFrontZ; uniform float uBoost;',
    'uniform vec4 uRedL; uniform vec4 uBlueL; uniform vec4 uGoldL; uniform vec3 uFogC; uniform float uFogD;',
    'varying vec3 vW;',
    AP.GLSL_NOISE,
    'void main() {',
    '  vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); vec3 v = cameraPosition - vW; float dist = length(v); v /= dist;',
    '  float fr = pow(1.0 - abs(dot(n, v)), 2.2);',
    '  float inner = apfbm(vW * 0.33 + vec3(0.0, -uTime * 0.06, 0.0));',
    '  float band = 0.5 + 0.5 * sin(vW.y * 1.1 + inner * 6.0 - uTime * 0.7);',
    '  float act = smoothstep(uFrontZ - 3.0, uFrontZ + 7.0, vW.z);',                          // 플레이어가 다가오면 깨어난다
    '  float glow = uBase + uGain * act + uBoost;',
    '  float fac = 0.6 + 0.8 * fract(sin(dot(floor(n * 3.0 + 0.5), vec3(12.9898, 78.233, 37.719))) * 43758.5453);',                  // 면마다 밝기가 다르다
    '  vec3 col = mix(uDeep, uMid, inner * 0.7 + 0.3 * band) * (0.3 + 0.45 * abs(n.y) + 0.65 * max(dot(n, normalize(vec3(0.35, 0.7, 0.6))), 0.0)) * fac;',
    '  col += uHi * pow(fr, 1.6) * (0.45 + 0.9 * band) + uMid * pow(1.0 - fr, 3.0) * band * 0.35;',
    '  col *= glow;',
    '  vec3 lr = uRedL.xyz - vW; col += vec3(1.0, 0.1, 0.16) * uRedL.w * (0.25 + 0.75 * max(dot(n, normalize(lr)), 0.0)) / (1.0 + dot(lr, lr) * 0.0007);',
    '  vec3 lb = uBlueL.xyz - vW; col += vec3(0.42, 0.72, 1.0) * uBlueL.w * (0.25 + 0.75 * max(dot(n, normalize(lb)), 0.0)) / (1.0 + dot(lb, lb) * 0.0007);',
    '  vec3 lg = uGoldL.xyz - vW; col += vec3(1.0, 0.78, 0.42) * uGoldL.w * (0.25 + 0.75 * max(dot(n, normalize(lg)), 0.0)) / (1.0 + dot(lg, lg) * 0.004);',
    '  float a = clamp(uOpacity * (0.72 + 0.4 * fr + 0.2 * inner), 0.0, 1.0);',
    '  float f = 1.0 - exp(-uFogD * uFogD * dist * dist); col = mix(col, uFogC, f * 0.7);',
    '  gl_FragColor = vec4(col, a);',
    '}'].join('\n');
  function crystalMaterial(o) {
    var s = AP.shared;
    return new THREE.ShaderMaterial({
      uniforms: { uDeep: { value: new THREE.Color(o.deep) }, uMid: { value: new THREE.Color(o.mid) }, uHi: { value: new THREE.Color(o.hi) }, uTime: s.uTime, uOpacity: { value: o.opacity === undefined ? 0.85 : o.opacity },
        uBase: { value: o.base === undefined ? 0.28 : o.base }, uGain: { value: o.gain === undefined ? 1.0 : o.gain }, uFrontZ: o.front === false ? { value: -999 } : s.uFrontZ, uBoost: { value: 0 },
        uRedL: s.uRedL, uBlueL: s.uBlueL, uGoldL: s.uGoldL, uFogC: s.uFogC, uFogD: s.uFogD },
      vertexShader: CRY_VS, fragmentShader: CRY_FS, transparent: true, depthWrite: true, side: o.side || THREE.FrontSide, extensions: { derivatives: true }
    });
  }
  // 빛나는 선 · 각인 띠 (불투명한 발광체). 플레이어가 다가오면 켜지고, 위로 빛이 흐른다.
  var GLOW_FS = [
    'uniform vec3 uColor; uniform float uTime; uniform float uBase; uniform float uGain; uniform float uFrontZ; uniform float uBoost; uniform vec3 uFogC; uniform float uFogD; varying vec3 vW;',
    'void main() {',
    '  float act = smoothstep(uFrontZ - 2.0, uFrontZ + 5.0, vW.z);',
    '  float flow = 0.7 + 0.3 * sin(vW.y * 2.4 + vW.x * 0.7 - uTime * 1.6);',
    '  vec3 col = uColor * (uBase + (uGain * act + uBoost) * flow);',
    '  float dist = length(cameraPosition - vW); float f = 1.0 - exp(-uFogD * uFogD * dist * dist);',
    '  gl_FragColor = vec4(mix(col, uFogC, f * 0.8), 1.0);',
    '}'].join('\n');
  function glowMaterial(color, base, gain, front) {
    var s = AP.shared;
    return new THREE.ShaderMaterial({ uniforms: { uColor: { value: new THREE.Color(color) }, uTime: s.uTime, uBase: { value: base }, uGain: { value: gain }, uFrontZ: front === false ? { value: -999 } : s.uFrontZ, uBoost: { value: 0 }, uFogC: s.uFogC, uFogD: s.uFogD },
      vertexShader: CRY_VS, fragmentShader: GLOW_FS });
  }

  // ---- 하늘: 깊은 남색 + 청록 성운 + 별. 사도가 깨어나면 왼쪽은 붉게, 오른쪽은 푸르게 물든다 ----
  var SKY_FS = [
    'uniform float uTime; uniform float uGlow; uniform float uRed; uniform float uBlue; uniform float uGold; varying vec3 vDir;',
    AP.GLSL_NOISE,
    'void main() {',
    '  vec3 d = normalize(vDir); float h = d.y;',
    '  vec3 col = mix(vec3(0.010, 0.050, 0.064), vec3(0.004, 0.011, 0.026), smoothstep(-0.12, 0.7, h));',
    '  float n = apfbm(d * 2.2 + vec3(0.0, uTime * 0.004, 0.0)); float n2 = apfbm(d * 5.2 + 3.0);',
    '  float band = exp(-pow((h - 0.3 - 0.22 * d.x) / 0.32, 2.0));',
    '  col += vec3(0.016, 0.20, 0.20) * pow(n, 2.2) * band * 1.7 * uGlow;',
    '  col += vec3(0.06, 0.36, 0.44) * pow(n * n2, 1.8) * band * 2.4 * uGlow;',
    '  vec3 g = d * 150.0; vec3 id = floor(g); vec3 f = fract(g) - 0.5; float rnd = aph(id);',
    '  float star = smoothstep(0.16 * rnd, 0.0, length(f)) * step(0.84, rnd);',
    '  col += vec3(0.75, 0.95, 1.0) * star * (0.6 + 0.4 * sin(uTime * (1.0 + rnd * 3.0) + rnd * 40.0)) * 1.8 * smoothstep(-0.05, 0.2, h) * uGlow;',
    '  float back = smoothstep(0.5, -0.6, d.z);',
    '  col += vec3(0.55, 0.02, 0.05) * uRed * smoothstep(0.15, -0.8, d.x) * back * (0.35 + 0.65 * n);',
    '  col += vec3(0.05, 0.22, 0.6) * uBlue * smoothstep(-0.15, 0.8, d.x) * back * (0.35 + 0.65 * n2);',
    '  col += vec3(0.6, 0.42, 0.16) * uGold * smoothstep(0.3, 1.0, h) * (0.4 + 0.6 * n);',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'].join('\n');

  // ---- 봉인 그림: R = 청록 선 (겹고리 · 문자 띠 · 맞물린 삼각 · 마름모), G = 두 상징 (왼쪽 적 · 오른쪽 청), B = 중심의 금빛 핵 ----
  function sealTexture() {
    if (AP.textures.seal) return AP.textures.seal;
    var S = AP.q.tex >= 1024 ? 2048 : 1024, c = AP.canvas(S), g = c.getContext('2d'), R = S / 2, k = S / 2048 * 1.9, i, a;
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.translate(R, R); g.globalCompositeOperation = 'lighter'; g.lineJoin = 'miter';
    function ring(r, w, col) { g.strokeStyle = col; g.lineWidth = w * k; g.beginPath(); g.arc(0, 0, r * R, 0, 6.2832); g.stroke(); }
    function poly(n, r, rot, w, col, cx, cy) {
      g.strokeStyle = col; g.lineWidth = w * k; g.beginPath();
      for (var j = 0; j <= n; j++) { var an = rot + j / n * 6.2832, x = (cx || 0) * R + Math.cos(an) * r * R, y = (cy || 0) * R + Math.sin(an) * r * R; if (j) g.lineTo(x, y); else g.moveTo(x, y); }
      g.closePath(); g.stroke();
    }
    function glyphRing(r, n, size, seed, col) {         // 룬은 흰색 → 원하는 채널 색으로 물들여 찍는다
      var tmp = AP.canvas(64), tg = tmp.getContext('2d');
      for (var j = 0; j < n; j++) {
        tg.globalCompositeOperation = 'source-over'; tg.clearRect(0, 0, 64, 64); AP.drawGlyph(tg, j * 5 + seed, 32, 32, 64);
        tg.globalCompositeOperation = 'source-in'; tg.fillStyle = col; tg.fillRect(0, 0, 64, 64);
        var gs = size * S / 2048; g.save(); g.rotate(j / n * 6.2832); g.drawImage(tmp, -gs / 2, -r * R - gs / 2, gs, gs); g.restore();
      }
    }
    var RC = '#f00', GC = '#0f0', BC = '#00f';
    // 바깥: 겹고리와 문자 띠
    ring(0.985, 7, RC); ring(0.94, 3, RC); ring(0.86, 3, RC); ring(0.835, 6, RC); glyphRing(0.9, 56, 62, 11, RC);
    for (i = 0; i < 112; i++) { a = i / 112 * 6.2832; g.strokeStyle = RC; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(Math.cos(a) * 0.94 * R, Math.sin(a) * 0.94 * R); g.lineTo(Math.cos(a) * (i % 7 ? 0.955 : 0.975) * R, Math.sin(a) * (i % 7 ? 0.955 : 0.975) * R); g.stroke(); }
    // 맞물린 삼각 (육망) + 안쪽 고리
    poly(3, 0.835, -PI / 2, 6, RC); poly(3, 0.835, PI / 2, 6, RC); poly(3, 0.78, -PI / 2, 2, RC); poly(3, 0.78, PI / 2, 2, RC);
    ring(0.62, 4, RC); ring(0.595, 2, RC); poly(6, 0.62, 0, 3, RC);
    // 마름모 무늬: 고리 사이에 열두 개
    for (i = 0; i < 12; i++) {
      g.save(); g.rotate(i / 12 * 6.2832 + PI / 12); g.strokeStyle = RC; g.lineWidth = 4 * k; g.beginPath();
      g.moveTo(0, -0.79 * R); g.lineTo(0.05 * R, -0.725 * R); g.lineTo(0, -0.66 * R); g.lineTo(-0.05 * R, -0.725 * R); g.closePath(); g.stroke();
      g.lineWidth = 2 * k; g.beginPath(); g.moveTo(0, -0.755 * R); g.lineTo(0.022 * R, -0.725 * R); g.lineTo(0, -0.695 * R); g.lineTo(-0.022 * R, -0.725 * R); g.closePath(); g.stroke(); g.restore();
    }
    ring(0.36, 3, RC); glyphRing(0.305, 24, 50, 37, RC); ring(0.25, 5, RC);
    for (i = 0; i < 4; i++) poly(4, 0.5, i * PI / 8, 2, RC);
    // 좌우를 잇는 선: 두 상징 → 중심 (사슬 무늬)
    [-1, 1].forEach(function (s) {
      g.strokeStyle = RC; g.lineWidth = 3 * k;
      for (var j = 0; j < 5; j++) { var x = s * (0.255 + j * 0.022) * R; g.beginPath(); g.ellipse(x, 0, 0.014 * R, 0.024 * R, 0, 0, 6.2832); g.stroke(); }
    });
    // 왼쪽 상징 (적): 날카로운 세 갈래 칼날 · 갈라진 원
    function left() {
      var cx = -0.54;
      poly(3, 0.19, PI, 9, GC, cx, 0); poly(3, 0.11, 0, 5, GC, cx, 0);
      g.strokeStyle = GC; g.lineWidth = 8 * k; g.beginPath(); g.arc(cx * R, 0, 0.215 * R, 0.5, 2.6); g.stroke(); g.beginPath(); g.arc(cx * R, 0, 0.215 * R, 3.2, 4.4); g.stroke(); g.beginPath(); g.arc(cx * R, 0, 0.215 * R, 4.9, 6.1); g.stroke();
      g.fillStyle = GC;
      for (var j = 0; j < 3; j++) {          // 밖으로 찌르는 칼날 셋
        g.save(); g.translate(cx * R, 0); g.rotate(PI + j * 2.0944); g.beginPath(); g.moveTo(0.1 * R, -0.02 * R); g.lineTo(0.27 * R, 0.006 * R); g.lineTo(0.1 * R, 0.03 * R); g.closePath(); g.fill(); g.restore();
      }
      g.beginPath(); g.moveTo(cx * R, -0.05 * R); g.lineTo((cx + 0.02) * R, 0); g.lineTo(cx * R, 0.05 * R); g.lineTo((cx - 0.02) * R, 0); g.closePath(); g.fill();
    }
    // 오른쪽 상징 (청): 정연한 육각 결정 · 여섯 갈래 눈결정
    function right() {
      var cx = 0.54;
      poly(6, 0.2, 0, 7, GC, cx, 0); poly(6, 0.2, PI / 6, 3, GC, cx, 0); poly(6, 0.09, PI / 6, 5, GC, cx, 0);
      g.strokeStyle = GC; g.lineWidth = 4 * k; g.beginPath(); g.arc(cx * R, 0, 0.225 * R, 0, 6.2832); g.stroke();
      for (var j = 0; j < 6; j++) {
        g.save(); g.translate(cx * R, 0); g.rotate(j * PI / 3); g.lineWidth = 5 * k; g.beginPath(); g.moveTo(0.03 * R, 0); g.lineTo(0.185 * R, 0); g.stroke();
        g.lineWidth = 3 * k; g.beginPath(); g.moveTo(0.11 * R, 0); g.lineTo(0.145 * R, 0.03 * R); g.moveTo(0.11 * R, 0); g.lineTo(0.145 * R, -0.03 * R); g.stroke(); g.restore();
      }
    }
    left(); right();
    // 중심의 금빛 핵: 팔각 테 + 빛살 + 마름모
    g.strokeStyle = BC; g.fillStyle = BC;
    ring(0.2, 7, BC); poly(8, 0.2, PI / 8, 4, BC); poly(4, 0.135, 0, 5, BC); poly(4, 0.135, PI / 4, 5, BC); ring(0.07, 5, BC);
    for (i = 0; i < 16; i++) { a = i / 16 * 6.2832; g.lineWidth = (i % 2 ? 2.4 : 6) * k; g.beginPath(); g.moveTo(Math.cos(a) * 0.075 * R, Math.sin(a) * 0.075 * R); g.lineTo(Math.cos(a) * (i % 2 ? 0.125 : 0.19) * R, Math.sin(a) * (i % 2 ? 0.125 : 0.19) * R); g.stroke(); }
    g.beginPath(); g.moveTo(0, -0.05 * R); g.lineTo(0.03 * R, 0); g.lineTo(0, 0.05 * R); g.lineTo(-0.03 * R, 0); g.closePath(); g.fill();
    var t = AP.tex(c); t.anisotropy = 8;
    return (AP.textures.seal = t);
  }
  var SEAL_FS = [
    'uniform sampler2D uMap; uniform float uTime; uniform float uBase; uniform float uFront; uniform vec2 uOrigin; uniform float uR; uniform float uRed; uniform float uBlue; uniform float uGold; uniform float uBreak; uniform float uLevel;',
    'varying vec2 vUv;',
    'void main() {',
    '  vec4 m = texture2D(uMap, vUv); vec2 p = (vUv - 0.5) * 2.0 * uR; float d = length(p - uOrigin); float r = length(p) / uR;',
    '  float act = smoothstep(uFront, uFront - 2.5, d);',                                    // 플레이어의 발밑에서 번져 나가는 빛
    '  float edge = exp(-pow((d - uFront) / 0.55, 2.0)) * step(0.05, uFront) * step(uFront, 28.0);',
    '  float flow = 0.72 + 0.28 * sin(r * 44.0 - uTime * 2.2);',
    '  vec3 col = mix(vec3(0.1, 0.78, 0.76), vec3(0.45, 0.91, 1.0), act * 0.6) * m.r * (uBase + act * 1.5 * flow + edge * 2.6);',
    '  col += vec3(0.1, 0.78, 0.76) * edge * 0.07;',
    '  float lf = step(vUv.x, 0.5);',
    '  col += vec3(1.0, 0.1, 0.17) * m.g * lf * (0.07 + uRed * 2.0 * (0.82 + 0.18 * sin(uTime * 11.0 + r * 30.0)));',
    '  col += vec3(0.56, 0.84, 1.0) * m.g * (1.0 - lf) * (0.07 + uBlue * 1.8 * (0.9 + 0.1 * sin(uTime * 2.0)));',
    '  col += vec3(1.0, 0.8, 0.45) * m.b * (0.05 + uGold * 2.0);',
    '  col *= 1.0 + uBreak * 1.2 * step(0.8, fract(sin(floor(uTime * 20.0) * 91.7) * 437.5));',          // 깨질 때의 깜빡임
    '  gl_FragColor = vec4(col * uLevel, 1.0);',
    '}'].join('\n');

  // ---- 조립 도우미 -------------------------------------------------
  function crystal(b, key, x, y, z, r, h, tx, tz, ry) {       // 육각 기둥 + 뾰족한 끝. 밑동이 (x, y, z)
    var body = new THREE.CylinderGeometry(r * 0.8, r, h * 0.78, 6, 1, false), tip = new THREE.ConeGeometry(r * 0.8, h * 0.22, 6);
    body.translate(0, h * 0.39, 0); tip.translate(0, h * 0.89, 0);
    b.add(key, body, x, y, z, tx || 0, ry || 0, tz || 0); b.add(key, tip, x, y, z, tx || 0, ry || 0, tz || 0);
  }
  function cluster(b, key, x, y, z, s, n, seed) {
    var r = AP.rng(seed);
    for (var i = 0; i < n; i++) {
      var a = r() * 6.2832, d = i ? (0.25 + r() * 0.75) * s * 0.75 : 0, h = s * (i ? 0.45 + r() * 1.1 : 2.2);
      crystal(b, key, x + Math.cos(a) * d, y, z + Math.sin(a) * d, h * 0.12 + 0.06, h, i ? Math.sin(a) * 0.55 * r() : (r() - 0.5) * 0.2, i ? -Math.cos(a) * 0.55 * r() : (r() - 0.5) * 0.2, r() * 6);
    }
  }
  // 아치: 쐐기돌을 반타원으로 늘어놓는다. skip(i) 가 참인 돌은 빠지고 floats 에 기록된다 (허공에 걸린 파편)
  function arch(b, key, cx, y0, z, span, rise, tk, depth, n, skip, ry, floats) {
    var cs = Math.cos(ry || 0), sn = Math.sin(ry || 0);
    for (var i = 0; i < n; i++) {
      var a0 = i / n * PI, a1 = (i + 1) / n * PI, am = (a0 + a1) / 2, lx = Math.cos(am) * span / 2, ly = Math.sin(am) * rise;
      var dx = (Math.cos(a1) - Math.cos(a0)) * span / 2, dy = (Math.sin(a1) - Math.sin(a0)) * rise, len = Math.sqrt(dx * dx + dy * dy) * 1.05, rot = Math.atan2(dy, dx);
      var wx = cx + lx * cs, wz = z - lx * sn;
      if (skip && skip(i)) { if (floats) floats.push({ x: wx, y: y0 + ly, z: wz, len: len, tk: tk, depth: depth, rot: rot, ry: ry || 0, i: i }); continue; }
      b.box(key, len, tk, depth, wx, y0 + ly, wz, ry || 0, 0, rot);
    }
  }
  function pillar(b, x, z, h, r, broken) {
    b.box('stone', r * 2.7, 0.7, r * 2.7, x, 0.35, z); b.box('stone', r * 2.3, 0.5, r * 2.3, x, 0.95, z, PI / 4);
    b.add('stoneB', AP.cylGeo(r * 0.86, r, h - 1.2, 8), x, 1.2 + (h - 1.2) / 2, z);
    for (var k = 1; k <= 2; k++) if (h * k / 3 + 1 < h - 1) b.add('stone', AP.cylGeo(r * 1.08, r * 1.08, 0.36, 8), x, 1.2 + (h - 1.2) * k / 3, z);
    if (!broken) { b.box('stone', r * 2.5, 0.6, r * 2.5, x, h + 0.3, z); b.box('stone', r * 3.1, 0.45, r * 3.1, x, h + 0.82, z, PI / 4); }
    else b.add('stoneB', AP.cylGeo(r * 0.45, r * 0.84, 1.3, 5), x + 0.2, h + 0.5, z, 0.22, 0.4, 0.26);
    for (var i = 0; i < 4; i++) {            // 기둥에 박힌 결정 띠 (빛나는 선)
      var a = i * PI / 2 + PI / 8, hh = (h - 3.2) * (i % 2 ? 0.55 : 0.82);
      b.box('glow', 0.11, hh, 0.07, x + Math.cos(a) * r * 0.95, 2 + hh / 2, z + Math.sin(a) * r * 0.95, -a + PI / 2);
    }
  }
  // 탑: 위로 갈수록 좁아지는 단 + 결정 창 + 빛나는 띠. o = { tiers, spire, lean, jag }
  function tower(b, x, z, w, h, ry, o) {
    o = o || {};
    var tiers = o.tiers || 4, y = 0, cw = w, frac = [0.36, 0.28, 0.21, 0.15, 0.1], i, f, sum = 0;
    for (i = 0; i < tiers; i++) sum += frac[i];
    b.origin(x, 0, z, ry || 0, o.lean || 0, 0);
    for (i = 0; i < tiers; i++) {
      var th = h * frac[i] / sum;
      b.box('stone', cw, th, cw, 0, y + th / 2, 0);
      for (f = 0; f < 4; f++) {
        var fa = f * PI / 2, cxo = Math.cos(fa + PI / 4) * cw * 0.707, czo = Math.sin(fa + PI / 4) * cw * 0.707;
        b.box('stoneB', cw * 0.17, th * 1.02, cw * 0.17, cxo, y + th / 2, czo);                         // 모서리 버팀벽
        var px = Math.sin(fa) * (cw / 2 + 0.03), pz = Math.cos(fa) * (cw / 2 + 0.03), pw = cw * 0.2, ph = th * 0.56;
        b.box('pane', pw, ph, 0.14, px, y + th * 0.48, pz, fa);                                         // 결정 창
        b.box('pane', pw * 0.707, pw * 0.707, 0.14, px, y + th * 0.48 + ph / 2, pz, fa, 0, PI / 4);      // 뾰족한 창머리
        b.box('stoneB', pw * 1.5, 0.22, 0.34, px, y + th * 0.48 - ph / 2 - 0.1, pz, fa);
      }
      b.box('stone', cw * 1.09, 0.5, cw * 1.09, 0, y + th, 0); b.box('glow', cw * 1.1, 0.09, cw * 1.1, 0, y + th - 0.5, 0);
      y += th; cw *= 0.8;
    }
    if (o.spire) { crystal(b, 'crystal', 0, y - 0.5, 0, cw * 0.36, h * o.spire, 0.06, -0.04, 0.3); crystal(b, 'crystal', cw * 0.3, y - 0.5, cw * 0.1, cw * 0.18, h * o.spire * 0.5, 0.2, -0.3, 1); }
    else { b.box('stoneB', cw * 0.9, cw * 0.7, cw * 0.5, cw * 0.1, y + cw * 0.2, 0.1, 0.3, 0.1, 0.24); b.box('stoneB', cw * 0.4, cw * 1.1, cw * 0.4, -cw * 0.3, y + cw * 0.4, -cw * 0.2, 0.2, -0.1, -0.12); }
    b.origin();
  }

  AP.Sanctuary = function (envMap) {
    var self = this, r = AP.rng(22), i, j, a;
    this.group = new THREE.Group(); this.group.name = 'sanctuary';
    var blocks = AP.stoneSet('ap_blocks', { seed: 3, cols: 3, rows: 6, base: [66, 82, 92] }), plain = AP.stoneSet('ap_plain', { seed: 7, base: [56, 70, 80], cracks: 26 }),
      slabs = AP.stoneSet('ap_slabs', { seed: 11, cols: 2, rows: 2, base: [60, 76, 86], cracks: 22 });
    function stoneMat(set, color, rough) { return new THREE.MeshStandardMaterial({ map: set.map, normalMap: set.normalMap, roughnessMap: set.roughnessMap, color: color, roughness: rough, metalness: 0.08, envMap: envMap, envMapIntensity: 0.25, normalScale: new THREE.Vector2(1.1, 1.1) }); }
    var mats = this.mats = {
      stone: stoneMat(blocks, 0x7f97a4, 0.92), stoneB: stoneMat(plain, 0x6c8492, 0.86), floor: stoneMat(slabs, 0x4c626e, 0.9),
      metal: new THREE.MeshStandardMaterial({ map: plain.map, normalMap: plain.normalMap, color: 0x4d6a6c, roughness: 0.5, metalness: 0.85, envMap: envMap, envMapIntensity: 0.9 }),
      crystal: crystalMaterial({ deep: 0x032a30, mid: PAL.emerald, hi: PAL.cyan, base: 0.3, gain: 1.15, opacity: 0.92 }),
      pane: crystalMaterial({ deep: 0x063f45, mid: 0x0f9a96, hi: PAL.cyan, base: 0.2, gain: 0.8, opacity: 0.8, side: THREE.DoubleSide }),
      glow: glowMaterial(PAL.turq, 0.12, 1.9),
      far: new THREE.MeshBasicMaterial({ color: 0x082a31, fog: false }), far2: new THREE.MeshBasicMaterial({ color: 0x0b3940, fog: false }),
      farGlow: new THREE.MeshBasicMaterial({ color: 0x1a9aa0, fog: false })
    };
    mats.far.userData.base = 0x082a31; mats.far2.userData.base = 0x0b3940;
    var B = new AP.Builder();

    // ---- 하늘 ----
    this.skyU = { uTime: AP.shared.uTime, uGlow: { value: 1 }, uRed: { value: 0 }, uBlue: { value: 0 }, uGold: { value: 0 } };
    var sky = new THREE.Mesh(new THREE.SphereGeometry(430, 32, 16), new THREE.ShaderMaterial({ uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); gl_Position = p.xyww; }', fragmentShader: SKY_FS }));
    sky.frustumCulled = false; sky.renderOrder = -10; this.group.add(sky);

    // ---- 바닥 · 고대의 길 ----
    var ground = new THREE.CircleGeometry(96, 72); AP.scaleUV(ground, 26, 26); B.add('floor', ground, 0, 0, 0, -PI / 2);
    for (i = 0; i < 14; i++) {          // 길을 이루는 넓은 판석 (조금씩 어긋나고 기울었다)
      var pz = 34.5 - i * 1.6;
      B.box('stoneB', 5.4 + r() * 0.5, 0.16, 1.5, (r() - 0.5) * 0.3, 0.07 + r() * 0.03, pz, (r() - 0.5) * 0.05, (r() - 0.5) * 0.02, (r() - 0.5) * 0.02);
    }
    [-1, 1].forEach(function (s) { B.box('glow', 0.09, 0.05, 22, s * 2.9, 0.17, 23.6); B.box('stone', 0.5, 0.3, 22, s * 3.3, 0.15, 23.6); });       // 길 양옆의 빛나는 홈

    // ---- 정문: 부서진 거대한 아치 (오른쪽 윗부분이 무너져 파편이 허공에 걸려 있다) ----
    var floatA = [], floatB = [], floatC = [];
    [-1, 1].forEach(function (s) {
      B.box('stone', 5.2, 22, 5.2, s * 10.2, 11, 30.4); B.box('stoneB', 6.4, 1.6, 6.4, s * 10.2, 0.8, 30.4); B.box('stone', 6, 1, 6, s * 10.2, 22.4, 30.4);
      B.box('glow', 0.16, 15, 0.1, s * 7.58, 10, 30.4); B.box('pane', 1.3, 9, 0.2, s * 10.2, 11, 27.75); B.box('pane', 0.92, 0.92, 0.2, s * 10.2, 15.5, 27.75, 0, 0, PI / 4);
    });
    arch(B, 'stone', 0, 22.6, 30.4, 20.4, 10.4, 2.3, 4.4, 17, function (k) { return k >= 2 && k <= 6; }, 0, floatA);
    arch(B, 'stoneB', 0, 15, 28.8, 14.6, 7.2, 1.3, 2.2, 13, function (k) { return k === 4 || k === 5 || k === 9; }, 0, floatA);
    B.box('stone', 3.4, 15, 2.6, -8.4, 7.5, 28.8); B.box('stone', 3.4, 11, 2.6, 8.4, 5.5, 28.8); B.box('stoneB', 2.6, 2.2, 2.4, 8.7, 11.6, 28.9, 0.3, 0.1, 0.28);
    // 정문 옆 벽: 왼쪽은 결정 창이 남아 있고, 오른쪽은 무너졌다
    B.box('stone', 11, 17, 2.4, -18.3, 8.5, 30.6); B.box('stone', 4, 6, 2.4, -25.6, 3, 30.6); B.box('stone', 3, 9, 2.2, -21.4, 21.5, 30.6);
    [-20.8, -16].forEach(function (x) { B.box('pane', 2.1, 9.6, 0.2, x, 8.6, 29.35); B.box('pane', 1.49, 1.49, 0.2, x, 13.4, 29.35, 0, 0, PI / 4); });
    B.box('stone', 7, 6, 2.4, 16.5, 3, 30.6, 0.05); B.box('stone', 3.2, 9.5, 2.4, 21, 4.7, 30.9, 0.08, 0, -0.06); B.box('stoneB', 3, 2, 2.4, 14.6, 6.8, 30.5, 0.2, 0, 0.3);

    // ---- 고대의 길 양옆 기둥 (비대칭) ----
    pillar(B, -7, 26.6, 16, 1.1, false); pillar(B, -7, 21.4, 9.2, 1.1, true); pillar(B, 7, 27, 7.4, 1.1, true); pillar(B, 7, 21.6, 16.5, 1.1, false);
    arch(B, 'stoneB', -7, 14.4, 24, 5.2, 4.6, 0.9, 1.5, 9, function (k) { return k < 4; }, PI / 2, floatB);           // 왼쪽 기둥 사이의 끊긴 아치 (z 방향)
    arch(B, 'stoneB', 0, 17.6, 21.6, 14, 6.2, 1.0, 1.6, 13, function (k) { return k > 5; }, 0, floatB);                // 길을 가로지르다 만 아치
    // 쓰러진 기둥 토막 · 잔해
    B.add('stoneB', AP.cylGeo(1.0, 1.0, 5.2, 8), 9.6, 1.0, 24.2, PI / 2, 0, 0.5); B.add('stoneB', AP.cylGeo(0.98, 0.98, 2.2, 8), 11.6, 0.95, 19.4, PI / 2, 0, -0.9);
    for (i = 0; i < 26; i++) { a = r() * 6.28; var rd = 5 + r() * 14, rs = 0.4 + r() * 1.3; B.box(r() > 0.5 ? 'stone' : 'stoneB', rs * 1.5, rs, rs * 1.2, Math.cos(a) * rd * (r() > 0.5 ? 1 : -1), rs * 0.36, 13 + r() * 18, r() * 3, (r() - 0.5) * 0.5, (r() - 0.5) * 0.5); }

    // ---- 왼쪽: 성당 같은 벽 — 높은 결정 창으로 빛이 든다 (윗부분은 들쭉날쭉 무너졌다) ----
    var wallH = [20, 16.5, 21.5, 12.5, 18];
    for (i = 0; i < 5; i++) {
      var wz = 27 - i * 4.2;
      B.box('stone', 2.2, wallH[i], 1.9, -14.6, wallH[i] / 2, wz); B.box('stoneB', 2.8, 1.4, 2.6, -14.6, 0.7, wz); B.box('glow', 0.1, wallH[i] * 0.6, 0.1, -13.48, wallH[i] * 0.45, wz);
      if (i < 4) {
        var top = Math.min(wallH[i], wallH[i + 1]), wh = Math.min(11.5, top - 3.4);
        B.box('pane', 0.2, wh, 2.3, -14.7, 2.2 + wh / 2, wz - 2.1); B.box('pane', 0.2, 1.63, 1.63, -14.7, 2.2 + wh, wz - 2.1, 0, PI / 4, 0);
        B.box('stone', 1.9, 2.2, 2.3, -14.6, 1.1, wz - 2.1); B.box('stone', 1.9, top - wh - 3.3, 2.3, -14.6, 3.3 + wh + (top - wh - 3.3) / 2, wz - 2.1);
        B.box('stoneB', 0.22, wh, 0.16, -14.7, 2.2 + wh / 2, wz - 2.1); B.box('stoneB', 0.22, 0.16, 2.3, -14.7, 2.2 + wh * 0.62, wz - 2.1);               // 창살
      }
    }
    tower(B, -23, 22, 9, 42, 0.12, { tiers: 4, spire: 0.34 }); tower(B, -31, 7, 8, 50, -0.2, { tiers: 5, spire: 0.26 }); tower(B, -21.5, 3, 5, 19, 0.4, { tiers: 3 });

    // ---- 오른쪽: 무너져 내린 쪽 — 불규칙한 탑, 결정이 솟은 폐허 ----
    tower(B, 16.5, 26, 7, 30, 0.2, { tiers: 4, lean: 0.035 }); tower(B, 23, 13.5, 8.5, 46, -0.1, { tiers: 5, spire: 0.3 }); tower(B, 31, 26, 6, 22, 0.5, { tiers: 3 });
    crystal(B, 'crystal', 19.3, 16, 13.6, 2.0, 11, 0.1, -0.95, 0.4); crystal(B, 'crystal', 19.6, 22, 12.6, 1.2, 7, -0.3, -1.15, 1.1);       // 탑 옆구리를 뚫고 나온 결정
    B.box('stone', 2.6, 8, 9, 13.4, 4, 16.8, 0.1); B.box('stone', 2.4, 4.4, 5, 13.6, 2.2, 23.6, -0.08); B.box('stoneB', 2.2, 2.6, 3, 13.2, 9.2, 15, 0.2, 0.15, 0.2);
    cluster(B, 'crystal', 11.2, 0, 17.2, 2.6, 7, 41); cluster(B, 'crystal', -10.8, 0, 24.2, 1.6, 5, 43); cluster(B, 'crystal', 10.2, 0, 29.2, 1.3, 4, 47);
    cluster(B, 'crystal', -11.6, 0, 14.4, 2.2, 6, 53); cluster(B, 'crystal', 7.3, 7.4, 27, 1.1, 5, 59);                     // 부러진 기둥 위에 돋은 결정
    cluster(B, 'crystal', -18, 0, 11, 3.6, 7, 61); cluster(B, 'crystal', 17, 0, 6, 3.0, 6, 67);

    // ---- 머리 위의 끊긴 다리 (왼쪽 탑 ↔ 오른쪽 탑, 가운데가 사라졌다) ----
    for (i = 0; i < 12; i++) {
      var bx = -17 + i * 3.1, gone = bx > -4.5 && bx < 6.5;
      if (gone) { floatC.push({ x: bx, y: 19.4, z: 17.6 }); continue; }
      B.box('stone', 3.0, 0.9, 3.4, bx, 19.4, 17.6); B.box('stoneB', 0.4, 1.3, 0.4, bx, 20.5, 19.1); B.box('stoneB', 0.4, 1.3, 0.4, bx, 20.5, 16.1); B.box('glow', 3.0, 0.07, 0.07, bx, 19.9, 19.32);
      if (i % 3 === 0) arch(B, 'stoneB', bx + 1.5, 14.6, 17.6, 5.4, 4.2, 0.7, 2.6, 7, null, 0);
    }
    B.box('stone', 2.6, 19, 3.6, -17.6, 9.5, 17.6); B.box('stone', 2.6, 19, 3.6, 12.6, 9.5, 17.6);

    // ---- 제단으로 드는 문기둥 한 쌍 + 제단을 두른 기념 기둥 (r = 17) ----
    var pyl = [[22.5, 20, 0], [67.5, 20.5, 1], [112.5, 27, 0], [157.5, 12, 1], [202.5, 24, 0], [247.5, 3.4, 1], [292.5, 2.6, 1], [337.5, 10.5, 1]];
    this.pylons = [];
    pyl.forEach(function (d, k) {
      var an = d[0] * PI / 180, px = Math.cos(an) * 17, pz2 = Math.sin(an) * 17, h = d[1], ry = -an + PI / 2;
      B.origin(px, 0, pz2, ry);
      B.box('stoneB', 4.0, 1.2, 4.0, 0, 0.6, 0); B.box('stone', 3.2, h * 0.5, 3.2, 0, 1.2 + h * 0.25, 0); B.box('stone', 2.6, h * 0.5, 2.6, 0, 1.2 + h * 0.75, 0); B.box('stone', 3.5, 0.5, 3.5, 0, 1.2 + h * 0.5, 0);
      B.box('glow', 0.14, h * 0.86, 0.08, 0, 1.4 + h * 0.5, -1.62); B.box('glow', 0.9, 0.09, 0.08, 0, 1.2 + h * 0.5 - 0.6, -1.62);
      if (d[2]) { B.box('stoneB', 2.2, 1.8, 2.0, 0.3, 1.6 + h, 0.1, 0.3, 0.12, 0.3); cluster(B, 'crystal', 0, 1.2 + h, 0, 1.3, 4, 100 + k); }
      else { B.box('stone', 3.2, 0.7, 3.2, 0, 1.55 + h, 0); crystal(B, 'crystal', 0, 1.9 + h, 0, 0.75, 4.6, 0, 0, 0.5); }
      B.origin();
      self.pylons.push({ x: px, z: pz2, h: h, ry: ry });
    });
    arch(B, 'stone', 0, 21.6, 15.7, 13, 6.6, 1.3, 2.2, 13, function (k) { return k >= 3 && k <= 7; }, 0, floatB);                 // 문기둥 사이의 아치 (가운데가 비었다)

    // ---- 원형 제단: 세 단 + 가장자리 장식 ----
    var D = W.DAIS;
    B.add('stoneB', AP.cylGeo(12.6, 12.8, 0.2, 64), 0, 0.1, 0); B.add('stoneB', AP.cylGeo(12.1, 12.2, 0.2, 64), 0, 0.3, 0); B.add('stoneB', AP.cylGeo(11.6, 11.7, 0.2, 64), 0, 0.5, 0);
    var top = new THREE.CircleGeometry(11.6, 64); AP.scaleUV(top, 5, 5); B.add('floor', top, 0, D + 0.001, 0, -PI / 2);
    for (i = 0; i < 16; i++) { a = i / 16 * 6.2832 + PI / 16; if (Math.abs(Math.sin(a)) > 0.93 && Math.sin(a) > 0) continue; B.box('stone', 0.9, 0.5, 0.6, Math.cos(a) * 11.25, D + 0.25, Math.sin(a) * 11.25, -a + PI / 2); B.box('glow', 0.5, 0.06, 0.06, Math.cos(a) * 11.25, D + 0.52, Math.sin(a) * 11.25, -a + PI / 2); }
    B.add('glow', new THREE.TorusGeometry(10.75, 0.035, 5, 96), 0, D + 0.02, 0, PI / 2);

    // ---- 제단 뒤: 거대한 세 아치 (z = -27). 양옆 아치 뒤에서 사도가 깨어난다 ----
    var floatD = [];
    // 낮게 무너진 회랑이다: 두 사도는 그 뒤에서 솟아 회랑 위로 상반신을 드러낸다 (기둥이 시선을 가리지 않도록 일부러 낮다).
    // 가운데의 큰 아치는 사라지고, 쐐기돌들만 옛 자리를 따라 허공에 걸려 있다.
    [-40, -15, 15, 40].forEach(function (x, k) {
      var inner = Math.abs(x) < 20, h = inner ? 15 : 19;
      B.box('stone', 6, h, 6.4, x, h / 2, -27); B.box('stoneB', 7.6, 2, 8, x, 1, -27); B.box('stone', 7, 1.2, 7.4, x, h + 0.6, -27);
      B.box('glow', 0.2, h * 0.7, 0.12, x, h * 0.5, -23.74); B.box('pane', 1.8, h * 0.4, 0.2, x - 1.2, h * 0.52, -23.76); B.box('pane', 1.8, h * 0.4, 0.2, x + 1.2, h * 0.52, -23.76);
      B.box('stoneB', 3.6, 2.6, 3.8, x + (x < 0 ? 0.6 : -0.5), h + 2.2, -27, 0.2, 0.1, x < 0 ? -0.22 : 0.26);
      if (inner) cluster(B, 'crystal', x, h + 1, -27, 1.6, 4, 90 + k);
    });
    arch(B, 'stone', 0, 16.4, -27, 30, 23, 2.6, 5, 19, function () { return true; }, 0, floatD);                                           // 가운데: 전부 허공의 파편
    arch(B, 'stone', -27.5, 15.6, -27, 25, 9.5, 2.2, 5, 13, function (k) { return k >= 4 && k <= 9; }, 0, floatD);                         // 왼쪽: 크게 부서졌다
    arch(B, 'stone', 27.5, 15.6, -27, 25, 9.5, 2.2, 5, 13, function (k) { return k >= 5 && k <= 8; }, 0, floatD);                          // 오른쪽
    B.box('stone', 15, 5, 6, 0, 2.5, -26.6); B.box('stoneB', 9, 3.4, 4.6, 0, 6.7, -26.6); B.box('glow', 15.1, 0.12, 0.12, 0, 4.6, -23.56);     // 기계 고리의 받침
    B.box('stone', 9, 14, 5, -52, 7, -27); B.box('stone', 9, 9, 5, 52, 4.5, -27, 0.1); tower(B, -58, -34, 10, 44, 0.3, { tiers: 4, spire: 0.3 }); tower(B, 59, -30, 9, 36, -0.2, { tiers: 4 });
    cluster(B, 'crystal', -24, 0, -17, 3.4, 7, 71); cluster(B, 'crystal', 25, 0, -16, 3.0, 6, 73); cluster(B, 'crystal', 0, 0, -38, 6, 6, 79);

    this.group.add(B.build(mats, 'architecture'));

    // ---- 떠 있는 파편 · 떠 있는 돌 대좌 (천천히 오르내린다) ----
    this.floats = [];
    function floatGroup(fill, base, amp, spin) {
      var b = new AP.Builder(); fill(b);
      var g = b.build(mats, 'float'); g.position.fromArray(base); self.group.add(g);
      self.floats.push({ g: g, base: base, amp: amp, ph: r() * 6.28, spin: spin || 0, lift: 0 });
      return self.floats[self.floats.length - 1];
    }
    function chunks(list, off, jitter, seed) {
      return function (b) {
        var q = AP.rng(seed);
        list.forEach(function (f) { b.box(f.i % 2 ? 'stone' : 'stoneB', f.len * 0.92, f.tk, f.depth * 0.9, f.x - off[0] + (q() - 0.5) * jitter, f.y - off[1] + (q() - 0.3) * jitter, f.z - off[2] + (q() - 0.5) * jitter, f.ry + (q() - 0.5) * 0.9, (q() - 0.5) * 0.7, f.rot + (q() - 0.5) * 0.8); });
      };
    }
    floatGroup(chunks(floatA.slice(0, 5), [4, 30, 30], 2.6, 1), [4, 31.5, 30], 0.45, 0.004);
    floatGroup(chunks(floatA.slice(5), [0, 21, 29], 1.6, 2), [0, 21.6, 29], 0.3, -0.006);
    floatGroup(chunks(floatB.slice(0, 4), [-7, 17, 24], 1.4, 3), [-7, 17.4, 24], 0.3, 0.008);
    floatGroup(chunks(floatB.slice(4, 11), [4, 21, 21.6], 2.2, 4), [4.4, 21.6, 21.6], 0.4, -0.005);
    floatGroup(chunks(floatB.slice(11), [0, 27, 15.7], 2.4, 5), [0, 28.4, 15.7], 0.5, 0.004);
    floatGroup(chunks(floatD.slice(0, 7), [10, 28, -27], 1.6, 6), [10, 28.4, -27], 0.5, 0.0015);
    floatGroup(chunks(floatD.slice(7, 12), [0, 38, -27], 2.2, 16), [0, 38.8, -27], 0.7, -0.002);
    floatGroup(chunks(floatD.slice(12, 19), [-10, 28, -27], 1.6, 26), [-10, 28.4, -27], 0.5, 0.0015);
    floatGroup(chunks(floatD.slice(19, 25), [-27, 24, -27], 4, 7), [-28, 28, -25], 0.7, -0.004);
    floatGroup(chunks(floatD.slice(25), [27, 24, -27], 3, 8), [29, 27, -26], 0.6, 0.004);
    floatGroup(function (b) { floatC.forEach(function (f, k) { b.box('stone', 2.4 - (k % 2) * 0.8, 0.8, 3.0 - (k % 3) * 0.6, f.x - 1 + (k % 2) * 0.6, (k % 3 - 1) * 0.9, (k % 2 - 0.5) * 1.2, k * 0.5, (k % 3 - 1) * 0.3, (k % 2 - 0.5) * 0.5); }); }, [1, 19.6, 17.6], 0.35, 0.002);
    floatGroup(function (b) { b.add('stoneB', AP.cylGeo(0.92, 0.95, 2.4, 8), 0, 0, 0, 0.3, 0, 0.2); b.box('stone', 2.5, 0.6, 2.5, 0.4, 1.9, 0.2, 0.3, 0.3, 0.2); b.box('stoneB', 1, 0.8, 0.9, -1.2, -1.2, 0.6, 1, 0.4, 0.3); }, [-7.2, 12.6, 21.4], 0.3, 0.012);
    floatGroup(function (b) { b.add('stoneB', AP.cylGeo(0.9, 0.94, 3.0, 8), 0, 0, 0, -0.25, 0, -0.3); b.box('stoneB', 0.9, 0.7, 0.8, 1.3, 1.6, -0.5, 0.6, 0.2, 0.5); }, [7.4, 11.6, 27], 0.35, -0.01);
    // 허공에 걸린 육각 돌 대좌: 아래로 결정이 자라고, 테두리가 빛난다
    [[-11.5, 8.2, 10.5, 2.6, 0], [12.4, 11.4, 8.6, 3.2, 1], [15.5, 17.5, -3, 3.6, 2], [-17.5, 14.5, -7, 4.2, 3], [5.5, 25, 23.5, 2.4, 4], [-4, 33, -14, 3.0, 5], [26, 24, 4, 4.6, 6], [-27, 29, -8, 5, 7]].forEach(function (d) {
      floatGroup(function (b) {
        var s = d[3];
        b.add('stone', AP.cylGeo(s, s * 0.82, 0.9, 6), 0, 0, 0); b.add('stoneB', new THREE.ConeGeometry(s * 0.8, s * 1.1, 6), 0, -0.45 - s * 0.55, 0, PI, 0, 0);
        b.add('glow', new THREE.TorusGeometry(s * 0.96, 0.05, 5, 6), 0, 0.46, 0, PI / 2, 0, PI / 6);
        cluster(b, 'crystal', 0, 0.45, 0, s * 0.42, 4, 200 + d[4]);
        crystal(b, 'crystal', s * 0.2, -0.6, 0.1, s * 0.16, s * 1.5, PI * 0.96, 0.1, 0.2); crystal(b, 'crystal', -s * 0.3, -0.5, -0.2, s * 0.11, s * 1.0, PI * 1.05, -0.1, 1.1);
        if (d[4] % 2 === 0) { b.box('stoneB', s * 0.32, s * 1.3, s * 0.32, -s * 0.45, 0.45 + s * 0.65, s * 0.3); b.box('stone', s * 0.5, 0.3, s * 0.5, -s * 0.45, 0.6 + s * 1.3, s * 0.3); }
      }, [d[0], d[1], d[2]], 0.5, 0.006 * (d[4] % 2 ? 1 : -1));
    });
    // 충돌 때 바닥에서 떠오르는 잔해 (평소에는 바닥에 놓여 있다)
    this.lifts = [];
    [[-9.5, 0.5, 14, 0.2], [10.2, 0.6, 12.6, 0.5], [-13.5, 0.7, 4, 0.35], [14, 0.6, -2, 0.1], [-8, 0.5, -13.5, 0.6], [9, 0.6, -14, 0.3], [4.6, 0.4, 19, 0.75], [-4.4, 0.4, 17.4, 0.45], [-19, 0.8, -12, 0.15], [20, 0.8, -10, 0.55]].forEach(function (d, k) {
      var f = floatGroup(function (b) {
        var q = AP.rng(300 + k);
        for (var n = 0; n < 4; n++) { var s = 0.5 + q() * 1.1; b.box(q() > 0.5 ? 'stone' : 'stoneB', s * 1.5, s, s * 1.1, (q() - 0.5) * 2.6, s * 0.3 + (n ? q() * 0.4 : 0), (q() - 0.5) * 2.6, q() * 3, (q() - 0.5) * 0.5, (q() - 0.5) * 0.5); }
        if (k % 3 === 0) b.add('stoneB', AP.cylGeo(0.7, 0.72, 1.8, 8), 0.5, 0.7, -0.6, PI / 2, 0, q() * 3);
      }, [d[0], d[1] - 0.5, d[2]], 0, 0);
      f.lift = 5 + (k * 2.7) % 11; f.delay = d[3]; self.lifts.push(f);
    });

    // ---- 고대의 기계 장치 ----
    // 1) 제단 뒤의 거대한 고리 (가운데 아치 안): 맞물려 도는 세 겹의 톱니 고리 + 결정 핵. 봉인이 켜지면 움직이기 시작한다.
    var mech = this.mech = new THREE.Group(); mech.position.set(0, 20.5, -25.2); this.group.add(mech);
    this.mechRings = [];
    function gearRing(R0, tube, teeth, toothL, arc, seed) {
      var b = new AP.Builder(), q = AP.rng(seed);
      b.add('metal', new THREE.TorusGeometry(R0, tube, 8, 96, arc || 6.2832), 0, 0, 0);
      b.add('metal', new THREE.TorusGeometry(R0 - tube * 2.2, tube * 0.45, 6, 96, arc || 6.2832), 0, 0, 0);
      for (var n = 0; n < teeth; n++) {
        var an = n / teeth * (arc || 6.2832); if (q() < 0.12) continue;          // 빠진 이
        b.box('metal', toothL, tube * 1.5, tube * 1.7, Math.cos(an) * (R0 + tube + toothL * 0.4), Math.sin(an) * (R0 + tube + toothL * 0.4), 0, 0, 0, an);
        if (n % 4 === 0) b.box('glow', tube * 0.5, tube * 0.5, tube * 2.1, Math.cos(an) * R0, Math.sin(an) * R0, 0, 0, 0, an);
      }
      var g = b.build(mats, 'gear'); return g;
    }
    [[12.2, 0.55, 40, 1.1, 5.5, 0.05], [9.2, 0.42, 30, 0.8, 6.2832, -0.09], [6.2, 0.34, 22, 0.6, 5.9, 0.14]].forEach(function (d, k) {
      var g = gearRing(d[0], d[1], d[2], d[3], d[4], 400 + k); g.position.z = k * 0.5; g.rotation.z = k * 1.3; mech.add(g); self.mechRings.push({ g: g, speed: d[5], rot: k * 1.3 });
    });
    (function () {
      var b = new AP.Builder();
      b.add('crystal', new THREE.OctahedronGeometry(2.6, 0), 0, 0, 1.2, 0, 0, 0, 0.7, 1.5, 0.7);
      for (var n = 0; n < 6; n++) { var an = n / 6 * 6.2832; b.box('metal', 0.3, 3.6, 0.3, Math.cos(an) * 4.2, Math.sin(an) * 4.2, 1.1, 0, 0, an + PI / 2); }
      var g = b.build({ crystal: (self.coreMat = crystalMaterial({ deep: PAL.emerald, mid: PAL.turq, hi: PAL.pale, base: 0.35, gain: 0, front: false })), metal: mats.metal }, 'mechCore');
      mech.add(g); self.mechCore = g;
    })();
    this.mechCircle = new AP.MagicCircle([{ kind: 'rings', color: PAL.turq, scale: 14.4, speed: 0.04, z: 1.6 }, { kind: 'diamond', color: PAL.turq, scale: 10.2, speed: -0.07, z: 1.9, delay: 0.3, gain: 0.6 },
      { kind: 'tri', color: PAL.turq, scale: 6.4, speed: 0.11, z: 2.2, delay: 0.6, gain: 0.5 }, { kind: 'core', color: PAL.cyan, scale: 3.4, speed: -0.2, z: 2.5, delay: 0.8, gain: 0.8 }]);
    mech.add(this.mechCircle.group);
    this.mechGlow = AP.sprite(AP.glowTex(), PAL.turq, 0, 30); this.mechGlow.position.z = 1; mech.add(this.mechGlow);
    // 2) 망가진 작은 장치들: 오른쪽 폐허에 기대어 선 것, 왼쪽 벽에 박힌 것
    this.gizmos = [];
    [[13.2, 3.6, 20.6, 3.4, [0.2, -1.2, 0.5], 0.16], [-13.3, 9.5, 11.2, 2.7, [0, PI / 2, 0], -0.22], [-25, 30, 22, 4.4, [0.5, 0.4, 0.2], 0.1]].forEach(function (d, k) {
      var g = gearRing(d[3], d[3] * 0.09, 18, d[3] * 0.16, k === 0 ? 4.6 : 6.2832, 500 + k), h = new THREE.Group();
      var g2 = gearRing(d[3] * 0.6, d[3] * 0.07, 12, d[3] * 0.13, 6.2832, 510 + k); g2.position.z = 0.25;
      h.add(g, g2); h.position.set(d[0], d[1], d[2]); h.rotation.set(d[4][0], d[4][1], d[4][2]); self.group.add(h);
      self.gizmos.push({ a: g, b: g2, speed: d[5], act: AP.cam.tAt(d[2] + 7) });
    });

    // ---- 룬: 길을 따라 켜지는 각인 + 제단의 각인 ----
    var runes = this.runes = new AP.RuneField(900, { base: 0.06, gain: 1.7 }), rp = new V3(), CY = PAL.cyan, TQ = PAL.turq;
    function actAt(z) { return Math.max(1.6, AP.cam.tAt(z + 6.5)); }
    for (i = 0; i < 15; i++) [-1, 1].forEach(function (s) { var z = 34 - i * 1.5; runes.add(rp.set(s * 2.25, 0.18, z), AP.QFLAT, 0.42, i * 3 + (s > 0 ? 31 : 0), actAt(z), i % 4 === 0 ? CY : TQ); });
    [[-7, 26.6, 16], [-7, 21.4, 9.2], [7, 27, 7.4], [7, 21.6, 16.5]].forEach(function (p, k) {
      for (j = 0; j < 3; j++) { var y = 3 + j * 4.2; if (y > p[2] - 1) continue; for (var n = 0; n < 8; n++) { a = n / 8 * 6.2832; runes.add(rp.set(p[0] + Math.sin(a) * 1.12, y, p[1] + Math.cos(a) * 1.12), AP.QY(a), 0.5, k * 9 + j * 5 + n, actAt(p[1]) + j * 0.35 + n * 0.05, TQ); } }
    });
    [-1, 1].forEach(function (s) { for (j = 0; j < 9; j++) runes.add(rp.set(s * 7.55, 4 + j * 1.5, 30.4), AP.QY(-s * PI / 2), 0.7, 40 + j * 3 + (s > 0 ? 7 : 0), 1.8 + j * 0.22, CY); });
    for (i = 0; i < 4; i++) for (j = 0; j < 6; j++) runes.add(rp.set(-13.45, 3 + j * 1.6, 27 - i * 4.2), AP.QY(PI / 2), 0.55, i * 11 + j, actAt(27 - i * 4.2) + j * 0.12, TQ);
    this.pylons.forEach(function (p, k) {            // 기념 기둥 안쪽 면의 문자 기둥: 봉인이 켜진 뒤 차례로
      var n = Math.floor((p.h - 2) / 1.3), dirx = -p.x / 17, dirz = -p.z / 17;
      for (j = 0; j < n; j++) runes.add(rp.set(p.x + dirx * 1.68 + dirz * 0.55, 2.4 + j * 1.3, p.z + dirz * 1.68 - dirx * 0.55), AP.QY(Math.atan2(dirx, dirz)), 0.62, k * 7 + j * 3, T.sealOn + 1.2 + k * 0.28 + j * 0.07, j % 5 === 0 ? CY : TQ);
    });
    for (i = 0; i < 72; i++) { a = i / 72 * 6.2832; runes.add(rp.set(Math.cos(a) * 11.15, D + 0.03, Math.sin(a) * 11.15), new THREE.Quaternion().setFromEuler(new THREE.Euler(-PI / 2, 0, -a + PI / 2, 'YXZ')), 0.46, i * 5, T.sealOn + 0.6 + (1 - Math.sin(a)) * 1.3, TQ); }
    [-40, -15, 15, 40].forEach(function (x, k) { for (j = 0; j < 12; j++) runes.add(rp.set(x, 5 + j * 1.7, -23.72), AP.QY(0), 1.0, k * 13 + j * 2, T.mech + 0.3 + j * 0.1 + k * 0.15, CY); });
    this.group.add(runes.finish());

    // ---- 봉인: 제단 위의 그림 + 깨질 때 떠오르는 돌판 + 그 밑에서 새는 금빛 ----
    this.sealU = { uMap: { value: sealTexture() }, uTime: AP.shared.uTime, uBase: { value: 0.12 }, uFront: { value: 0 }, uOrigin: { value: new THREE.Vector2(0, -W.STAND_Z) }, uR: { value: 10.4 },
      uRed: { value: 0 }, uBlue: { value: 0 }, uGold: { value: 0 }, uBreak: { value: 0 }, uLevel: { value: 1 } };
    var seal = new THREE.Mesh(new THREE.PlaneGeometry(20.8, 20.8), new THREE.ShaderMaterial({ uniforms: this.sealU, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: SEAL_FS, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    seal.rotation.x = -PI / 2; seal.position.y = D + 0.03; seal.renderOrder = 1; this.group.add(seal);
    var NS = 18, wedge = new THREE.Shape(), a0 = -PI / NS * 0.9, a1 = PI / NS * 0.9;
    wedge.absarc(0, 0, 9.5, a0, a1, false); wedge.absarc(0, 0, 6.5, a1, a0, true);
    var wg = new THREE.ExtrudeGeometry(wedge, { depth: 0.26, bevelEnabled: false, curveSegments: 5 }); wg.rotateX(PI / 2); wg.translate(-8, 0, 0); AP.scaleUV(wg, 0.2, 0.2);     // 윗면이 y = 0, 조각의 중심이 원점
    this.slabs = new THREE.InstancedMesh(wg, mats.stoneB, NS); this.slabs.frustumCulled = false; this.group.add(this.slabs);
    this.slabN = NS; this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new V3(); this._s = new V3(1, 1, 1); this._brk = -1;
    this.underU = { uColor: { value: new THREE.Color(PAL.gold) }, uOpacity: { value: 0 }, uWidth: { value: 0.16 } };
    var under = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.underU, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uColor; uniform float uOpacity; uniform float uWidth; varying vec2 vUv;\nvoid main() { float r = length(vUv - 0.5) * 2.0; float b = exp(-pow((r - 0.8) / uWidth, 2.0)) + 0.5 * exp(-r * r * 30.0); gl_FragColor = vec4(uColor * uOpacity * b, 1.0); }' }));
    under.rotation.x = -PI / 2; under.position.y = D + 0.012; under.scale.setScalar(10); this.group.add(under);
    this.sealCircle = new AP.MagicCircle([{ kind: 'rings', color: PAL.turq, scale: 10.2, speed: 0.05 }, { kind: 'diamond', color: PAL.cyan, scale: 8.4, speed: -0.08, z: 0.05, delay: 0.25, gain: 0.8 },
      { kind: 'squares', color: PAL.turq, scale: 6.2, speed: 0.12, z: 0.1, delay: 0.5, gain: 0.7 }]);
    this.sealCircle.group.rotation.x = -PI / 2; this.sealCircle.group.position.y = D + 0.12; this.group.add(this.sealCircle.group);
    this.coreBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.7, 60, 20, 1, true), AP.rayMaterial(PAL.gold, { face: 1.4, streak: 16, flow: 5, fadeLo: 0.02, fadeHi: 0.7, opacity: 0 }));
    this.coreBeam.position.y = D + 30; this.coreBeam.frustumCulled = false; this.group.add(this.coreBeam);

    // ---- 사도가 깨어날 때 땅에서 솟는 것: 왼쪽은 검붉은 가시, 오른쪽은 푸른 결정 ----
    this.redMat = new THREE.MeshStandardMaterial({ color: 0x1c0a0e, roughness: 0.55, metalness: 0.5, emissive: 0x7a0612, emissiveIntensity: 0.0, flatShading: true });
    this.iceMat = crystalMaterial({ deep: 0x061c4a, mid: 0x2f6fc8, hi: PAL.blueWhite, base: 0.6, gain: 0, opacity: 0.92, front: false });
    this.redSpikes = []; this.iceSpikes = [];
    for (i = 0; i < 3; i++) (function (k) {
      var b = new AP.Builder(), q = AP.rng(600 + k), n;
      for (n = 0; n < 9; n++) { var h = 6 + q() * 16, an = q() * 6.28, d = q() * 9; b.add('red', new THREE.ConeGeometry(0.6 + h * 0.07, h, 4), Math.cos(an) * d, h / 2 - 0.5, Math.sin(an) * d, (q() - 0.5) * 0.9, q() * 3, (q() - 0.5) * 0.9 + 0.2); }
      var g = b.build({ red: self.redMat }, 'redSpikes'); g.position.set([-33, -47, -57][k], 0, [-36, -38, -31][k]); self.group.add(g); self.redSpikes.push({ g: g, h: 24, delay: k * 0.22 });
      b = new AP.Builder(); q = AP.rng(700 + k);
      for (n = 0; n < 8; n++) { var h2 = 8 + q() * 18, a2 = q() * 6.28, d2 = q() * 8; crystal(b, 'ice', Math.cos(a2) * d2, -0.5, Math.sin(a2) * d2, 0.5 + h2 * 0.06, h2, (q() - 0.5) * 0.4, (q() - 0.5) * 0.4, q() * 3); }
      g = b.build({ ice: self.iceMat }, 'iceSpikes'); g.position.set([33, 47, 57][k], 0, [-36, -38, -31][k]); self.group.add(g); self.iceSpikes.push({ g: g, h: 28, delay: k * 0.3 });
    })(i);

    // ---- 빛줄기: 부서진 아치 사이, 결정 창 너머로 드는 빛 ----
    this.shafts = [];
    //   [x, y, z, 너비, 길이, 기울기(x 쪽), 기울기(z 쪽), 색, 세기]
    [[-11.6, 9, 24.9, 3.0, 17, 0.6, 0, PAL.turq, 0.11], [-11.6, 9, 20.7, 3.0, 16, 0.6, 0, PAL.cyan, 0.1], [-11.6, 9, 16.5, 3.0, 17, 0.6, 0, PAL.turq, 0.1],
      [4, 17, 30, 5, 32, -0.16, 0.1, PAL.pale, 0.07], [-3, 16, 20.5, 4, 30, 0.12, 0.06, PAL.cyan, 0.06], [-9, 22, -9, 5, 44, 0.2, 0.1, PAL.turq, 0.035], [10, 22, -11, 5, 44, -0.22, 0.08, PAL.cyan, 0.035]
    ].forEach(function (d) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(d[3], d[4]), AP.rayMaterial(d[7], { plane: 1, streak: 14, fadeLo: 0.4, fadeHi: 0.3, opacity: d[8] }));
      m.position.set(d[0], d[1], d[2]); m.frustumCulled = false; m.userData.op = d[8]; m.userData.z = d[2]; m.userData.axis = new V3(Math.sin(d[5]), Math.cos(d[5]) * Math.cos(d[6]), Math.sin(d[6])).normalize();
      m.matrixAutoUpdate = false; self.group.add(m); self.shafts.push(m);
    });
    this._ax = new V3(); this._an = new V3();

    // ---- 가느다란 기운의 흐름: 구조물을 감돌고, 결정에서 결정으로 건너간다 ----
    this.streams = [];
    function stream(pts, rad, color, speed, act) {
      var curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return new V3(p[0], p[1], p[2]); }));
      var mt = AP.streamMaterial(color, { freq: 30 + pts.length * 3, speed: speed, base: 0.16, opacity: 0 });
      var m = new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 14, rad, 5, false), mt); m.frustumCulled = false; self.group.add(m);
      self.streams.push({ m: mt, act: act });
    }
    function helix(x, z, y0, y1, rad, turns, ph) { var p = []; for (var n = 0; n <= turns * 8; n++) { var u = n / (turns * 8), an = u * turns * 6.2832 + ph; p.push([x + Math.cos(an) * rad, y0 + (y1 - y0) * u, z + Math.sin(an) * rad]); } return p; }
    stream(helix(-7, 26.6, 1.5, 18, 1.5, 3, 0), 0.035, PAL.cyan, 2.4, actAt(26.6)); stream(helix(7, 21.6, 1.5, 18.5, 1.5, 3, 2), 0.035, PAL.turq, 2.6, actAt(21.6));
    stream([[11.2, 5, 17.2], [9, 9, 14], [11, 12, 10], [12.4, 11.9, 8.6]], 0.045, PAL.cyan, 3, actAt(17)); stream([[-11.6, 4.4, 14.4], [-9, 8, 13], [-10, 9, 11], [-11.5, 8.7, 10.5]], 0.045, PAL.turq, 3, actAt(14.4));
    stream([[-4.5, 19.8, 17.6], [-2, 21.5, 17], [1, 18.6, 18.2], [4, 20.6, 17.4], [6.5, 19.8, 17.6]], 0.05, PAL.pale, 3.4, actAt(17.6));
    stream([[-10.2, 23.6, 30.4], [-5, 31.5, 30.2], [1, 33.4, 30.6], [5, 31, 30], [8, 27, 30.6]], 0.06, PAL.cyan, 2.2, 2.4);
    this.pylons.forEach(function (p, k) { if (k % 2 === 0) stream(helix(p.x, p.z, 1.6, p.h + 4, 2.3, 2.5, k), 0.04, k % 4 ? PAL.turq : PAL.cyan, 2.8, T.sealOn + 1 + k * 0.25); });
    [[-15, 30], [15, 30], [-40, 25], [40, 25]].forEach(function (d, k) { stream([[d[0], d[1] + 2, -24], [d[0] * 0.75, d[1] + 8, -24.5], [d[0] * 0.4, 30, -24.8], [d[0] * 0.2, 23, -24.6], [0, 20.5, -24]], 0.09, k < 2 ? PAL.cyan : PAL.turq, 4, T.mech + 0.6 + k * 0.3); });

    // ---- 먼 풍경: 겹겹의 첨탑 · 떠 있는 섬 · 하늘의 부서진 고리 ----
    (function () {
      var b = new AP.Builder(), q = AP.rng(909), n;
      for (n = 0; n < 46; n++) {
        var az = (q() - 0.5) * 3.9, rad = 78 + q() * 150, x = Math.sin(az) * rad, z = -Math.cos(az) * rad + 10, far = rad > 140, key = far ? 'far2' : 'far';
        if (z > 44 || (Math.abs(x) < 30 && z > -70)) continue;
        var w = 6 + q() * 12, h = 40 + q() * 110 * (far ? 1.2 : 0.8), tiers = 2 + Math.floor(q() * 3), y = -6, cw = w;
        for (var k = 0; k < tiers; k++) { var th = h * (0.5 - k * 0.1); b.box(key, cw, th, cw, x, y + th / 2, z, az); if (q() > 0.4) b.box('farGlow', cw * 0.08, th * 0.5, 0.2, x - Math.sin(az) * cw * 0.5, y + th * 0.5, z + Math.cos(az) * cw * 0.5, az); y += th; cw *= 0.72; }
        if (q() > 0.35) b.add(key, new THREE.ConeGeometry(cw * 0.6, h * 0.3, 4), x, y + h * 0.15, z, 0, az + PI / 4, 0); else b.box(key, cw * 0.6, cw, cw * 0.4, x + cw * 0.2, y + cw * 0.3, z, az, 0, 0.3);
        if (q() > 0.6) b.add('farGlow', new THREE.OctahedronGeometry(cw * 0.3, 0), x, y + h * 0.34, z, 0, 0, 0, 1, 2.4, 1);
      }
      for (n = 0; n < 11; n++) {            // 떠 있는 섬
        var az2 = (q() - 0.5) * 3.2, rd = 70 + q() * 110, ix = Math.sin(az2) * rd, iz = -Math.cos(az2) * rd, iy = 34 + q() * 70, s = 7 + q() * 14, kk = rd > 120 ? 'far2' : 'far';
        b.add(kk, new THREE.ConeGeometry(s, s * 1.5, 7), ix, iy - s * 0.75, iz, PI, q() * 3, 0); b.add(kk, new THREE.CylinderGeometry(s * 0.96, s, s * 0.2, 7), ix, iy + s * 0.1, iz);
        b.box(kk, s * 0.26, s * 1.3, s * 0.26, ix - s * 0.3, iy + s * 0.8, iz); b.box(kk, s * 0.2, s * 0.8, s * 0.2, ix + s * 0.35, iy + s * 0.55, iz + s * 0.2, 0.4);
        b.add('farGlow', new THREE.OctahedronGeometry(s * 0.16, 0), ix + s * 0.05, iy + s * 0.5, iz, 0, 0, 0, 1, 2.6, 1);
      }
      b.add('far2', new THREE.TorusGeometry(130, 3.4, 6, 90, 4.3), 50, 120, -290, 0.5, -0.3, 0.7); b.add('farGlow', new THREE.TorusGeometry(130, 0.5, 4, 90, 4.3), 50, 120, -286, 0.5, -0.3, 0.7);
      b.add('far', new THREE.TorusGeometry(64, 2.2, 6, 70, 2.6), -120, 90, -210, 0.3, 0.7, 2.2);
      self.group.add(b.build(mats, 'distant'));
    })();

    this.setSlabs(0, 0);
  };

  // 봉인의 돌판: brk 0 = 제자리, 1 = 모두 떠올라 기울었다
  AP.Sanctuary.prototype.setSlabs = function (brk, wt) {
    var NS = this.slabN, m = this._m, q = this._q, e = this._e, p = this._p, D = W.DAIS;
    for (var i = 0; i < NS; i++) {
      var a = (i + 0.5) / NS * 6.2832, d = hash(i * 7.7) * 0.55, u = ss(d, d + 0.45, brk), back = Math.sin(a) > 0.35, h = (back ? 0.35 + 0.7 * hash(i * 3.1 + 1) : 0.8 + 5.2 * hash(i * 3.1 + 1)) * u;
      var bob = u * 0.25 * Math.sin(wt * 0.7 + i * 1.9);
      p.set(Math.cos(a) * (8 + u * 1.5 * hash(i * 5.5)), D + 0.006 + h + bob, -Math.sin(a) * (8 + u * 1.5 * hash(i * 5.5)));
      e.set((hash(i * 2.3) - 0.5) * 1.1 * u + u * 0.1 * Math.sin(wt * 0.4 + i), a + (hash(i * 9.1) - 0.5) * 0.8 * u, (hash(i * 4.9) - 0.5) * 1.1 * u, 'YXZ');
      q.setFromEuler(e); m.compose(p, q, this._s); this.slabs.setMatrixAt(i, m);
    }
    this.slabs.instanceMatrix.needsUpdate = true;
  };

  AP.Sanctuary.prototype.update = function (S) {
    var t = S.t, wt = S.wt, i, f, u, sh = AP.shared, mats = this.mats;
    sh.uTime.value = wt; sh.uFrontZ.value = S.front;
    this.skyU.uGlow.value = S.glow; this.skyU.uRed.value = S.skyRed; this.skyU.uBlue.value = S.skyBlue; this.skyU.uGold.value = S.skyGold;
    this.runes.uniforms.uTime.value = t; this.runes.uniforms.uAll.value = S.boost * 0.8;
    mats.crystal.uniforms.uBoost.value = S.boost; mats.pane.uniforms.uBoost.value = S.boost * 0.8; mats.glow.uniforms.uBoost.value = S.boost * 1.2;
    mats.far.color.setHex(mats.far.userData.base).multiplyScalar(0.55 + 0.45 * S.glow + 0.5 * S.boost); mats.far2.color.setHex(mats.far2.userData.base).multiplyScalar(0.55 + 0.45 * S.glow + 0.5 * S.boost);
    mats.farGlow.color.setHex(0x1a9aa0).multiplyScalar(0.25 + 0.75 * ss(T.mech, T.mech + 3, t) + S.boost);
    // 떠 있는 것들
    for (i = 0; i < this.floats.length; i++) {
      f = this.floats[i]; u = f.lift ? ss(f.delay, f.delay + 0.5, S.lift) : 0;
      f.g.position.y = f.base[1] + f.amp * Math.sin(wt * 0.32 + f.ph) + (f.lift ? f.lift * u + 0.4 * u * Math.sin(wt * 0.5 + f.ph) : 0);
      if (f.lift) { f.g.rotation.set(u * 0.5 * Math.sin(wt * 0.21 + f.ph), u * (wt * 0.08 + f.ph), u * 0.4 * Math.cos(wt * 0.17 + f.ph)); }
      else { f.g.rotation.y = f.spin * wt; f.g.rotation.z = 0.02 * Math.sin(wt * 0.21 + f.ph); }
    }
    // 기계 장치: 덜컹거리며 깨어난 뒤 일정하게 돈다
    var mt = S.mechT, jerk = 1 + 0.5 * Math.sin(t * 9) * (1 - ss(T.mech + 1, T.mech + 4, t));
    for (i = 0; i < this.mechRings.length; i++) this.mechRings[i].g.rotation.z = this.mechRings[i].rot + this.mechRings[i].speed * mt * 6 * jerk;
    this.mechCore.rotation.z = mt * 0.3; this.mechCore.rotation.y = Math.sin(wt * 0.3) * 0.2;
    this.coreMat.uniforms.uBase.value = 0.35 + 1.5 * S.mech + S.boost; this.mechGlow.material.opacity = 0.16 * S.mech + 0.1 * S.boost;
    this.mechCircle.set(0.55 * S.mech + 0.4 * S.boost, ss(T.mech + 0.4, T.mech + 4, t), wt);
    for (i = 0; i < this.gizmos.length; i++) { f = this.gizmos[i]; u = Math.max(0, wt - f.act); var ang = f.speed * (u - (1 - Math.exp(-u))) ; f.a.rotation.z = ang; f.b.rotation.z = -ang * 1.7; }
    // 봉인
    var su = this.sealU; su.uFront.value = S.sealFront; su.uRed.value = S.sealRed; su.uBlue.value = S.sealBlue; su.uGold.value = S.sealGold; su.uBreak.value = S.brk > 0.01 && S.brk < 0.99 ? 1 : 0;
    su.uBase.value = 0.12 + 0.5 * S.boost; su.uLevel.value = S.sealLevel === undefined ? 1 : S.sealLevel;
    if (S.brk > 0.001 || this._brk > 0.001) { this.setSlabs(S.brk, wt); this._brk = S.brk; }
    this.underU.uOpacity.value = 0.45 * S.brk + 0.1 * S.sealGold;
    this.sealCircle.set(S.sealRings, ss(T.sealOn + 1.2, T.sealOn + 5, t), wt);
    this.sealCircle.group.position.y = W.DAIS + 0.08 + 0.25 * S.brk;
    this.coreBeam.material.uniforms.uOpacity.value = S.coreBeam; this.coreBeam.visible = S.coreBeam > 0.003;
    // 솟아오르는 가시 · 결정
    for (i = 0; i < 3; i++) {
      f = this.redSpikes[i]; u = ss(f.delay, f.delay + 0.6, S.redRise); f.g.position.y = -f.h * (1 - u) - 1; f.g.visible = u > 0.001;
      f = this.iceSpikes[i]; u = ss(f.delay, f.delay + 0.6, S.blueRise); f.g.position.y = -f.h * (1 - u) - 1; f.g.visible = u > 0.001;
    }
    this.redMat.emissiveIntensity = 0.35 * S.redGlow; this.iceMat.uniforms.uBase.value = 0.3 + 0.45 * S.blueGlow;
    // 빛줄기 · 흐름
    for (i = 0; i < this.shafts.length; i++) {         // 빛줄기의 면은 제 축을 중심으로 돌아 늘 카메라를 본다 (비스듬히 보여 납작한 판으로 읽히지 않도록)
      f = this.shafts[i]; f.material.uniforms.uOpacity.value = f.userData.op * S.shaft * (0.55 + 0.45 * ss(S.front - 4, S.front + 8, f.userData.z)) * (1 + 0.6 * S.boost);
      var ax = f.userData.axis, n = this._an.copy(S.camera.position).sub(f.position); n.addScaledVector(ax, -n.dot(ax)).normalize();
      this._ax.crossVectors(ax, n); f.matrix.makeBasis(this._ax, ax, n).setPosition(f.position); f.matrixWorldNeedsUpdate = true;
    }
    for (i = 0; i < this.streams.length; i++) { f = this.streams[i]; f.m.uniforms.uOpacity.value = 0.55 * ss(f.act, f.act + 2.5, t) * (1 + S.boost); f.m.uniforms.uReveal.value = ss(f.act, f.act + 3.5, t); }
  };
})(window);
