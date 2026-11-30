/*
 * ld-sword.js — +24 자각몽의 양날검 LUCID DREAM (컷신 · 강화검 뷰어가 함께 쓰는 모델)
 * ------------------------------------------------------------------
 * 가운데 황금 손잡이에서 위아래로 길고 얇은 은빛 칼날이 대칭으로 뻗는다. 원점 = 손잡이 한가운데, 칼날은 ±Y.
 * 기본 재질은 은과 금뿐이다. 보라색 빛은 문양이 깨어날 때와 각성의 기운(aura)에만 쓴다.
 *   LucidSword.build({ scale, envMap }) → { group, parts, set(state), update(t), dispose(), HALF }
 *   state = { runes: 0~1 (문양이 손잡이 쪽에서 칼끝으로 차례로 켜진다), power: 0~1.5 (각성의 기운), core: 0~1 (손잡이의 보석) }
 * 다른 파일에 기대지 않는다 (뷰어에서는 이 파일만 불러 쓴다).
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, PI = Math.PI;
  var HALF = 1.3, BASE = 0.275, LEN = HALF - BASE, W0 = 0.043, TH = 0.0072;
  function lin(hex, k) { var c = new THREE.Color(hex).convertSRGBToLinear(); if (k !== undefined) c.multiplyScalar(k); return c; }
  function sat(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  function wearTex() {             // 오래 쓴 금속의 잔흠집 · 얼룩 (거칠기 지도)
    var c = document.createElement('canvas'), g, r = rng(2401), i; c.width = 256; c.height = 512; g = c.getContext('2d');
    g.fillStyle = '#6e6e6e'; g.fillRect(0, 0, 256, 512);
    for (i = 0; i < 70; i++) { var x = r() * 256, y = r() * 512, rad = 10 + r() * 46, gr = g.createRadialGradient(x, y, 0, x, y, rad), v = r() > 0.45 ? 255 : 0; gr.addColorStop(0, 'rgba(' + v + ',' + v + ',' + v + ',0.22)'); gr.addColorStop(1, 'rgba(' + v + ',' + v + ',' + v + ',0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
    for (i = 0; i < 420; i++) { var x0 = r() * 256, y0 = r() * 512, l = 4 + r() * r() * 70, an = (r() - 0.5) * 0.9 + (r() > 0.8 ? 1.2 : 0); g.strokeStyle = r() > 0.4 ? 'rgba(255,255,255,' + (0.1 + r() * 0.3) + ')' : 'rgba(0,0,0,' + (0.1 + r() * 0.25) + ')'; g.lineWidth = 0.5 + r(); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.sin(an) * l, y0 + Math.cos(an) * l); g.stroke(); }
    for (i = 0; i < 900; i++) { g.fillStyle = 'rgba(255,255,255,' + (0.1 + r() * 0.3) + ')'; g.fillRect(r() * 256, r() * 512, 1, 1); }
    var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    return t;
  }
  function runeTex() {             // 칼날 가운데를 따라 새긴 고대 문양 (세로 한 줄)
    var N = 18, C = 64, c = document.createElement('canvas'), g, r = rng(2424), n; c.width = C; c.height = C * N; g = c.getContext('2d');
    g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'square';
    g.lineWidth = 2; g.beginPath(); g.moveTo(5, 0); g.lineTo(5, C * N); g.moveTo(C - 5, 0); g.lineTo(C - 5, C * N); g.stroke();
    for (n = 0; n < N; n++) {
      var oy = n * C, P = function (i, j) { return [16 + i * 16, oy + 12 + j * 13.5]; }, ci = Math.floor(r() * 3), cj = Math.floor(r() * 4), st = 3 + Math.floor(r() * 3), s, a, b;
      g.lineWidth = 4.5;
      if (r() > 0.55) { g.beginPath(); g.arc(32, oy + 32, 8 + r() * 10, r() * 6.3, r() * 6.3 + 2.6 + r() * 2.4); g.stroke(); }
      for (s = 0; s < st; s++) { var ni = Math.floor(r() * 3), nj = Math.floor(r() * 4); a = P(ci, cj); b = P(ni, nj); g.beginPath(); g.moveTo(a[0], a[1]); if (r() > 0.6) g.lineTo(a[0], b[1]); g.lineTo(b[0], b[1]); g.stroke(); ci = ni; cj = nj; }
      if (r() > 0.5) { var d = P(Math.floor(r() * 3), Math.floor(r() * 4)); g.beginPath(); g.arc(d[0], d[1], 4, 0, 6.3); g.fill(); }
      g.fillRect(28, oy + 60, 8, 3);
    }
    var t = new THREE.CanvasTexture(c); t.anisotropy = 8;
    return t;
  }
  function glowTex() {
    var c = document.createElement('canvas'), g, gr; c.width = c.height = 128; g = c.getContext('2d'); gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,255,255,0.5)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  // 칼날: 가운데가 평평하고 양 날이 비스듬한 육각 단면. 밑동이 살짝 잘록하고 끝으로 갈수록 가늘어진다.
  function wAt(v) { var tip = v < 0.83 ? 1 : 1 - Math.pow((v - 0.83) / 0.17, 1.7); return W0 * (1 - 0.4 * v) * (0.8 + 0.2 * sat(v / 0.1)) * (1 + 0.1 * Math.sin(PI * sat(v / 0.5))) * tip; }
  function tAt(v) { var tip = v < 0.83 ? 1 : Math.sqrt(Math.max(0, 1 - (v - 0.83) / 0.17)); return TH * (1 - 0.45 * v) * tip; }
  function bladeGeo() {
    var N = 30, pos = [], uv = [], r = rng(77), nick = [], i, f;
    for (i = 0; i <= N; i++) nick.push(r() > 0.82 ? 1 - 0.035 * r() : 1);                      // 날이 군데군데 닳았다
    function ring(i) { var v = i / N, w = wAt(v) * nick[i], t = tAt(v), wf = w * 0.3, y = BASE + v * LEN; return [[w, y, 0], [wf, y, t], [-wf, y, t], [-w, y, 0], [-wf, y, -t], [wf, y, -t]]; }
    for (i = 0; i < N; i++) {
      var a = ring(i), b = ring(i + 1), v0 = i / N, v1 = (i + 1) / N;
      for (f = 0; f < 6; f++) {
        var p0 = a[f], p1 = a[(f + 1) % 6], q0 = b[f], q1 = b[(f + 1) % 6];
        pos.push(p0[0], p0[1], p0[2], q1[0], q1[1], q1[2], p1[0], p1[1], p1[2], p0[0], p0[1], p0[2], q0[0], q0[1], q0[2], q1[0], q1[1], q1[2]);
        var u0 = p0[0] / W0 * 0.5 + 0.5, u1 = p1[0] / W0 * 0.5 + 0.5;
        uv.push(u0, v0 * 3, u1, v1 * 3, u1, v0 * 3, u0, v0 * 3, u0, v1 * 3, u1, v1 * 3);
      }
    }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    return g;
  }
  function runeGeo(side) {         // 칼날의 평평한 면에 얹는 문양 띠 (면의 기울기를 따라간다)
    var v0 = 0.05, v1 = 0.76, n = 8, pos = [], uv = [], idx = [], i;
    for (i = 0; i <= n; i++) { var v = v0 + (v1 - v0) * i / n, w = wAt(v) * 0.27, z = side * (tAt(v) + 0.0006), y = BASE + v * LEN; pos.push(-w * side, y, z, w * side, y, z); uv.push(0, 1 - i / n, 1, 1 - i / n); if (i < n) { var a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    return g;
  }
  function shapeGeo(pts, depth) { var s = new THREE.Shape(); pts.forEach(function (p, i) { if (i) s.lineTo(p[0], p[1]); else s.moveTo(p[0], p[1]); }); var g = new THREE.ExtrudeGeometry(s, { depth: depth, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1 }); g.translate(0, 0, -depth / 2); return g; }

  function build(opts) {
    opts = opts || {};
    var group = new THREE.Group(), env = opts.envMap || null, wear = wearTex(), runes = runeTex(), glow = glowTex(), tex = [wear, runes, glow];
    var silver = new THREE.MeshStandardMaterial({ color: lin(0xd4d8e2), metalness: 0.82, roughness: 0.42, roughnessMap: wear, envMap: env, envMapIntensity: 1.25, flatShading: true });
    var gold = new THREE.MeshStandardMaterial({ color: lin(0xcfa349), metalness: 1, roughness: 0.56, roughnessMap: wear, envMap: env, envMapIntensity: 1.15 });
    var goldDark = new THREE.MeshStandardMaterial({ color: lin(0x7c5a22), metalness: 0.9, roughness: 0.62, roughnessMap: wear, envMap: env });
    var gemM = new THREE.MeshStandardMaterial({ color: lin(0x2a2140), metalness: 0.3, roughness: 0.18, envMap: env, envMapIntensity: 1.6, emissive: lin(0x9a6bff), emissiveIntensity: 0, flatShading: true });
    var runeU = { uMap: { value: runes }, uLit: { value: 0 }, uGlow: { value: lin(0xdccbff, 1.7) }, uTime: { value: 0 } };
    var runeM = new THREE.ShaderMaterial({ uniforms: runeU, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform sampler2D uMap; uniform float uLit; uniform vec3 uGlow; uniform float uTime; varying vec2 vUv;',
        'void main() {',
        '  float m = texture2D(uMap, vUv).a, y = 1.0 - vUv.y, f = uLit * 1.08 - y;',                         // y: 손잡이 쪽 0 → 칼끝 쪽 1
        '  float lit = smoothstep(0.0, 0.05, f), head = exp(-abs(f) * 30.0) * step(uLit, 0.995) * step(0.002, uLit);',
        '  vec3 c = mix(vec3(0.012, 0.012, 0.018), uGlow * (0.85 + 0.15 * sin(uTime * 2.3 + y * 14.0)), lit) + vec3(2.2) * head;',
        '  gl_FragColor = vec4(c, m * mix(0.72, 1.0, lit));',
        '}'].join('\n') });
    var mats = [silver, gold, goldDark, gemM, runeM];

    // 손잡이: 가운데가 볼록한 금 자루 + 감긴 띠 + 보석
    var grip = new THREE.Group(); grip.name = 'Grip'; group.add(grip);
    var prof = [[0.027, -0.2], [0.035, -0.192], [0.035, -0.172], [0.025, -0.162], [0.0265, -0.1], [0.029, -0.046], [0.039, -0.034], [0.044, -0.016], [0.045, 0], [0.044, 0.016], [0.039, 0.034], [0.029, 0.046], [0.0265, 0.1], [0.025, 0.162], [0.035, 0.172], [0.035, 0.192], [0.027, 0.2]];
    grip.add(new THREE.Mesh(new THREE.LatheGeometry(prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 24), gold));
    var bandG = new THREE.TorusGeometry(0.0275, 0.0036, 6, 20), i, sgn;
    for (sgn = -1; sgn <= 1; sgn += 2) for (i = 0; i < 5; i++) { var bd = new THREE.Mesh(bandG, goldDark); bd.rotation.x = PI / 2; bd.rotation.y = 0.2; bd.position.y = sgn * (0.062 + i * 0.021); grip.add(bd); }
    var gemG = new THREE.OctahedronGeometry(0.021, 0), gems = [];
    for (sgn = -1; sgn <= 1; sgn += 2) { var gm = new THREE.Mesh(gemG, gemM); gm.scale.set(1, 1.25, 0.55); gm.position.z = sgn * 0.041; grip.add(gm); gems.push(gm); var bz = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0045, 6, 16), gold); bz.position.z = sgn * 0.04; bz.scale.y = 1.25; grip.add(bz); }

    // 반쪽(위): 꽃받침 모양의 금 장식 + 짧은 날개 가드 + 칼날을 문 혀 장식 + 칼날 + 문양
    function half() {
      var h = new THREE.Group();
      var cupP = [[0.028, 0.198], [0.047, 0.208], [0.058, 0.232], [0.05, 0.256], [0.036, 0.268], [0.03, 0.283]];
      h.add(new THREE.Mesh(new THREE.LatheGeometry(cupP.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 24), gold));
      var rg = new THREE.Mesh(new THREE.TorusGeometry(0.0585, 0.005, 6, 24), goldDark); rg.rotation.x = PI / 2; rg.position.y = 0.232; h.add(rg);
      var wing = shapeGeo([[0.026, 0.222], [0.082, 0.226], [0.118, 0.25], [0.14, 0.298], [0.112, 0.268], [0.082, 0.252], [0.026, 0.25]], 0.009);
      var w1 = new THREE.Mesh(wing, gold), w2 = new THREE.Mesh(wing, gold); w2.scale.x = -1; h.add(w1, w2);
      var tongue = shapeGeo([[-0.017, 0.27], [0.017, 0.27], [0.013, 0.4], [0, 0.455], [-0.013, 0.4]], 0.021); h.add(new THREE.Mesh(tongue, gold));
      var stud = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 8, 6), goldDark), stud2 = stud.clone(); stud.position.set(0, 0.33, 0.0125); stud2.position.set(0, 0.33, -0.0125); h.add(stud, stud2);
      var blade = new THREE.Mesh(bladeGeo(), silver); h.add(blade);
      var r1 = new THREE.Mesh(runeGeo(1), runeM), r2 = new THREE.Mesh(runeGeo(-1), runeM); r1.userData.noShadow = r2.userData.noShadow = true; h.add(r1, r2);
      return h;
    }
    var up = half(), down = half(); up.name = 'BladeUp'; down.name = 'BladeDown'; down.rotation.z = PI; group.add(up, down);

    // 각성의 기운: 손잡이를 도는 가는 고리 둘 + 빛 (평소에는 보이지 않는다)
    var aura = new THREE.Group(); aura.visible = false; group.add(aura);
    var auraM = new THREE.MeshBasicMaterial({ color: lin(0xb48cff, 1.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    var ringA = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.0035, 6, 72), auraM), ringB = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.0028, 6, 84), auraM);
    var sprM = new THREE.SpriteMaterial({ map: glow, color: lin(0xa67cff), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    var spr = new THREE.Sprite(sprM); spr.scale.set(0.9, 0.9, 1);
    ringA.userData.noShadow = ringB.userData.noShadow = spr.userData.noShadow = true; aura.add(ringA, ringB, spr); mats.push(auraM, sprM);

    var state = { runes: 0, power: 0, core: 0 };
    if (opts.scale) group.scale.setScalar(opts.scale);
    return {
      group: group, parts: { blade: up, guard: grip, pommel: down }, HALF: HALF, state: state,
      set: function (s) { for (var k in s) state[k] = s[k]; },
      update: function (t) {
        runeU.uLit.value = state.runes; runeU.uTime.value = t;
        gemM.emissiveIntensity = 2.6 * state.core * (0.85 + 0.15 * Math.sin(t * 3.1));
        var p = state.power; aura.visible = p > 0.01; auraM.opacity = Math.min(1, p) * 0.9; sprM.opacity = Math.min(1, p) * 0.5; spr.scale.setScalar(0.7 + 0.5 * p);
        ringA.rotation.set(1.25 + 0.2 * Math.sin(t * 0.7), t * 1.3, 0); ringB.rotation.set(1.9, -t * 0.9, 0.5 + 0.2 * Math.sin(t * 0.5));
        ringA.scale.setScalar(0.6 + 0.4 * Math.min(1, p)); ringB.scale.setScalar(0.6 + 0.4 * Math.min(1, p));
      },
      dispose: function () {
        group.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
        mats.forEach(function (m) { m.dispose(); }); tex.forEach(function (x) { x.dispose(); });
      }
    };
  }
  global.LucidSword = { build: build, HALF: HALF };
})(window);
