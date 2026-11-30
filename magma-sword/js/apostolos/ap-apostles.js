/*
 * ap-apostles.js — CrimsonApostle · CelestialBlueApostle (ApostleAnimationController)
 * ------------------------------------------------------------------
 * 두 사도는 서로 다른 모델 · 윤곽 · 재질 · 움직임을 가진다 (색만 바꾼 복제가 아니다).
 *
 *   적색 사도   구부정하고 넓다 · 비대칭. 뿔 돋은 쐐기 머리, 한쪽만 거대한 어깨, 톱니 대검, 갈퀴 손,
 *               좌우 개수가 다른 칼날 날개, 부서진 고리. 다리 대신 흩어지는 파편의 꼬리.
 *               재질: 검붉은 갑옷에 용암처럼 갈라진 맥 (잡음의 등고선). 움직임: 무겁고, 끊기듯 덜컥인다.
 *   청색 사도   곧고 가늘다 · 좌우 대칭. 결정 기둥 머리와 완전한 원의 후광, 떠 있는 어깨 결정,
 *               결정 판을 두른 긴 옷자락, 여섯 장의 깃 날개, 긴 창. 손바닥 위의 별.
 *               재질: 얼음빛 결정에 정연한 격자 무늬. 움직임: 느리고 고르며 차례대로 펼쳐진다.
 *
 * 외부 모델이 없어 전부 코드로 만든 형상이다 — 캐릭터 조각 수준의 세밀함(얼굴 · 근육 · 천)은 없고,
 * 파편 · 결정 · 칼날로 이루어진 "형상의 집합"으로 읽히도록 설계했다.
 *
 *   apostle.update({ wt, t, x, y, z, yaw, rise, lit, vein, unfold, raise, lean, reach, power })
 *   apostle.tip / apostle.core / apostle.head — 기운이 뻗어 나오는 자리 (Object3D)
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, AP = global.AP, PAL = AP.PAL, ss = AP.ss, sat = AP.sat, lerp = AP.lerp, hash = AP.hash;
  var PI = Math.PI, V3 = THREE.Vector3;

  var VS = [
    'varying vec3 vW; varying vec3 vP;',
    'void main() {',
    '  vec4 lp = vec4(position, 1.0);',
    '#ifdef USE_INSTANCING',
    '  lp = instanceMatrix * lp;',
    '#endif',
    '  vP = position; vec4 w = modelMatrix * lp; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;',
    '}'].join('\n');
  var FS = [
    'uniform vec3 uBase; uniform vec3 uVein; uniform vec3 uRim; uniform vec3 uFogC; uniform float uLit; uniform float uVeinI; uniform float uRimI; uniform float uTime; uniform float uStyle; uniform float uAdd; uniform float uOpacity; uniform float uVS; uniform float uHaze;',
    'varying vec3 vW; varying vec3 vP;',
    AP.GLSL_NOISE,
    'void main() {',
    '  vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); vec3 v = cameraPosition - vW; float dist = length(v); v /= dist;',
    '  float fr = pow(1.0 - abs(dot(n, v)), 2.0);',
    '  float key = max(dot(n, normalize(vec3(0.15, 0.55, 0.8))), 0.0); float under = max(-n.y, 0.0);',
    '  float veins;',
    '  if (uStyle < 0.5) {',                                                    // 적: 용암처럼 갈라진 맥 — 거칠게 깜빡인다
    '    float c = abs(apfbm(vP * uVS) - 0.5) * 3.4;',
    '    veins = (1.0 - smoothstep(0.0, 0.03, c)) + 0.22 * (1.0 - smoothstep(0.0, 0.14, c));',
    '    veins *= 0.6 + 0.4 * sin(vP.y * 0.45 - uTime * 4.0 + apn(vP * 0.31) * 6.0);',
    '    veins *= 0.8 + 0.2 * step(0.4, fract(sin(floor(uTime * 14.0) * 17.3) * 4375.5));',
    '  } else {',                                                               // 청: 정연한 결정 격자 — 고르게 흐른다
    '    float l1 = 1.0 - smoothstep(0.0, 0.03, abs(fract(vP.y * uVS * 1.3) - 0.5));',
    '    float l2 = 1.0 - smoothstep(0.0, 0.028, abs(fract((vP.x + vP.y * 0.577) * uVS) - 0.5));',
    '    float l3 = 1.0 - smoothstep(0.0, 0.028, abs(fract((vP.x - vP.y * 0.577) * uVS) - 0.5));',
    '    veins = (l1 * 0.5 + (l2 + l3) * 0.4) * (0.65 + 0.35 * sin(vP.y * 0.5 - uTime * 1.5));',
    '  }',
    '  vec3 col = uBase * (0.1 + 0.75 * key + 0.3 * under) * uLit + uVein * veins * uVeinI + uRim * fr * uRimI;',
    '  if (uAdd > 0.5) { gl_FragColor = vec4(col * uOpacity * (0.35 + 0.65 * fr + veins * 0.5), 1.0); return; }',
    '  float f = 1.0 - exp(-uHaze * uHaze * dist * dist); col = mix(col, uFogC, f);',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'].join('\n');
  function mat(style, o) {
    var add = !!o.add;
    return new THREE.ShaderMaterial({
      uniforms: { uBase: { value: new THREE.Color(o.base) }, uVein: { value: new THREE.Color(o.vein) }, uRim: { value: new THREE.Color(o.rim) }, uFogC: AP.shared.uFogC, uLit: { value: 0 }, uVeinI: { value: 0 }, uRimI: { value: 0 },
        uTime: AP.shared.uTime, uStyle: { value: style }, uAdd: { value: add ? 1 : 0 }, uOpacity: { value: 0 }, uVS: { value: o.vs || 0.2 }, uHaze: { value: 0.0065 } },
      vertexShader: VS, fragmentShader: FS, extensions: { derivatives: true }, side: THREE.DoubleSide,
      transparent: add, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !add, fog: false
    });
  }
  var GHOST_FS = [
    'uniform vec3 uColor; uniform float uOpacity; uniform float uTime; varying vec3 vW; varying vec3 vP;',
    AP.GLSL_NOISE,
    'void main() {',
    '  vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); vec3 v = normalize(cameraPosition - vW); float fr = pow(1.0 - abs(dot(n, v)), 1.5);',
    '  float nz = apfbm(vP * 0.14 + vec3(0.0, -uTime * 0.45, 0.0));',
    '  gl_FragColor = vec4(uColor * uOpacity * (0.2 + fr) * (0.35 + 1.3 * nz * nz), 1.0);',
    '}'].join('\n');
  function ghost(color) {
    return new THREE.ShaderMaterial({ uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 }, uTime: AP.shared.uTime }, vertexShader: VS, fragmentShader: GHOST_FS, extensions: { derivatives: true },
      side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  }

  // ---- 형상 도우미 -------------------------------------------------
  function G(parent, x, y, z) { var g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); parent.add(g); return g; }
  function fill(parent, mats, fn) { var b = new AP.Builder(); fn(b); var g = b.build(mats, 'part'); parent.add(g); g.traverse(function (o) { o.frustumCulled = false; }); return g; }
  function oct(b, k, x, y, z, sx, sy, sz, rx, ry, rz) { b.add(k, new THREE.OctahedronGeometry(1, 0), x, y, z, rx || 0, ry || 0, rz || 0, sx, sy, sz); }
  function hang(b, k, geo, len, x, y, z, rx, ry, rz) { geo.translate(0, -len / 2, 0); b.add(k, geo, x, y, z, rx || 0, ry || 0, rz || 0); }       // 윗끝이 축
  function stand(b, k, geo, len, x, y, z, rx, ry, rz) { geo.translate(0, len / 2, 0); b.add(k, geo, x, y, z, rx || 0, ry || 0, rz || 0); }       // 밑동이 축
  function slab(pts, depth, bevel) {
    var sh = new THREE.Shape(pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); }));
    var g = new THREE.ExtrudeGeometry(sh, { depth: depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 1, steps: 1 });
    g.translate(0, 0, -depth / 2); return g;
  }
  function jagged(L, w, seed, n) {           // +Y 로 뻗는 톱니 칼날의 윤곽 (밑동이 원점)
    var q = AP.rng(seed), R = [[w * 0.25, 0]], Lf = [], i, seg = L * 0.8 / n;
    for (i = 0; i < n; i++) { var y0 = L * 0.08 + i * seg, ww = w * (1 - 0.55 * i / n) * (0.75 + 0.5 * q()); R.push([ww * 0.55, y0], [ww, y0 + seg * 0.62], [ww * 0.5, y0 + seg * 0.82]); }
    R.push([0.05 * w, L]);
    for (i = n - 1; i >= 0; i--) { var yy = L * 0.12 + i * seg; Lf.push([-w * 0.32 * (1 - 0.5 * i / n) * (0.7 + 0.6 * q()), yy + L * 0.05], [-w * 0.18 * (1 - 0.5 * i / n), yy]); }
    Lf.push([-w * 0.25, 0]);
    return R.concat(Lf);
  }
  function leaf(L, w) { return [[0, 0], [w * 0.5, L * 0.14], [w * 0.42, L * 0.62], [w * 0.2, L * 0.88], [0, L], [-w * 0.2, L * 0.88], [-w * 0.42, L * 0.62], [-w * 0.5, L * 0.14]]; }
  // 팔: 어깨 → 팔꿈치 → 손. z 축 회전만으로 굽힌다 (팔은 -Y 로 늘어뜨려 만든다)
  function setArm(arm, shZ, elZ, shX) { arm.sh.rotation.set(shX || 0, 0, shZ); arm.el.rotation.z = elZ; return shZ + elZ; }

  // =================================================================
  // 적색 사도 — 파괴 · 공격 · 심판
  // =================================================================
  AP.CrimsonApostle = function () {
    var self = this, i;
    var M = this.M = {
      armor: mat(0, { base: 0x4a1a20, vein: PAL.crimson, rim: 0xb01424, vs: 0.21 }),
      weapon: mat(0, { base: 0x2a0a10, vein: 0xff3348, rim: PAL.scarlet, vs: 0.3 }),
      energy: mat(0, { base: 0x200408, vein: PAL.crimson, rim: PAL.scarlet, vs: 0.26, add: true }),
      ghost: ghost(PAL.crimson)
    };
    var root = this.root = new THREE.Group(); root.name = 'CrimsonApostle';
    var body = this.body = G(root, 0, 0, 0);

    // ---- 꼬리: 다리 대신 흩어지는 파편의 줄기 + 영체의 안개 ----
    this.tail = fill(body, M, function (b) {
      for (var k = 0; k < 11; k++) {
        var y = 16.5 - k * 1.5, s = 2.7 - k * 0.2;
        oct(b, 'armor', Math.sin(k * 1.3) * 0.2 * k, y, -1 - k * 0.3 + Math.cos(k * 1.7) * 0.7, s * 0.75, s * 1.5, s * 0.62, 0.2 * Math.sin(k), k * 0.9, 0.3 * Math.cos(k * 2.1));
      }
      b.add('ghost', new THREE.ConeGeometry(7.5, 24, 9, 4, true), 0, 9, -1, PI, 0, 0);
    });
    // 골반: 찢긴 치마처럼 늘어진 칼날 판 (왼쪽이 더 길다)
    this.skirt = fill(body, M, function (b) {
      [[-5.6, -0.9, 14, 0.72, 0.1], [-3.5, 2.3, 12, 0.5, 0.35], [-1.1, 3.5, 9.5, 0.2, 0.5], [1.7, 3.3, 10.5, -0.25, 0.45], [4.1, 1.7, 8.5, -0.6, 0.2], [5.3, -1.4, 7, -0.85, -0.1], [-2.6, -3.3, 13, 0.4, -0.5], [2.5, -3.1, 9, -0.4, -0.45]].forEach(function (d, k) {
        hang(b, 'armor', new THREE.CylinderGeometry(0.12, 1.5 - (k % 3) * 0.25, d[2], 4), d[2], d[0], 18.6, d[1], d[4], k * 0.7, d[3]);
      });
      b.add('armor', new THREE.CylinderGeometry(4.2, 5.6, 2.4, 7), 0, 18.4, 0, 0, 0.3, 0); oct(b, 'armor', 0, 20.2, 2.2, 2.4, 2.2, 1.4, 0.3, 0, 0);
    });

    // ---- 몸통 (앞으로 구부정하다) ----
    var torso = this.torso = G(body, 0, 19.5, 0);
    fill(torso, M, function (b) {
      var k;
      for (k = 0; k < 6; k++) b.add('armor', new THREE.CylinderGeometry(1.5 + k * 0.16, 1.2 + k * 0.16, 2.3, 5), 0, 1.2 + k * 2.3, -1.6 - k * 0.1, 0.12, k * 0.5, 0);        // 등뼈
      for (k = 0; k < 5; k++) {              // 갈비: 칼날이 앞으로 휘어 감싼다 (오른쪽 가슴은 터져서 핵이 드러난다)
        var y = 3 + k * 2.2, w = 5.2 + k * 0.5;
        [-1, 1].forEach(function (s) {
          if (s > 0 && k >= 2 && k <= 3) return;
          oct(b, 'armor', s * w * 0.62, y, -0.4, w * 0.5, 0.75, 0.9, 0, s * 0.5, s * -0.28); oct(b, 'armor', s * w * 0.78, y - 0.5, 2.1, 0.8, 0.7, 2.4, 0.25, s * -0.5, 0);
        });
      }
      oct(b, 'armor', -3.4, 11.6, 2.4, 3.6, 3.4, 1.5, 0.2, 0.3, 0.3);                           // 왼쪽 가슴판 (크다)
      oct(b, 'armor', 3.0, 12.6, 2.0, 2.2, 1.8, 1.2, 0.2, -0.4, -0.5); oct(b, 'armor', 0, 6.4, 2.6, 2.0, 3.8, 1.3, 0.1, 0, 0);
      oct(b, 'armor', 0, 14.6, -1.2, 6.4, 2.2, 3.0, 0, 0, 0.06);                                // 어깨 띠
      b.add('ghost', new THREE.SphereGeometry(5.2, 12, 8), 0, 8, 0.2, 0, 0, 0, 1, 1.5, 0.75);
    });
    this.core = G(torso, 2.6, 9.4, 2.6);
    fill(this.core, M, function (b) { oct(b, 'weapon', 0, 0, 0, 1.3, 1.9, 1.3, 0, 0.6, 0); });
    this.coreGlow = AP.sprite(AP.glowTex(), PAL.crimson, 0, 16); this.core.add(this.coreGlow);

    // ---- 어깨: 무기 쪽(+x)만 거대하다. 반대쪽은 부서져 파편이 떠 있다 ----
    fill(torso, M, function (b) {
      oct(b, 'armor', 8.2, 15.2, 0, 4.6, 2.6, 3.8, 0, 0.2, -0.32); oct(b, 'armor', 9.6, 17.2, -0.4, 3.4, 1.8, 3.0, 0, -0.2, -0.5); oct(b, 'armor', 6.4, 13.2, 1.4, 3.0, 2.2, 2.2, 0.2, 0.4, -0.1);
      [[9, 18.4, 0, 6.5, -0.5, 0.1], [11, 17.4, -1, 8.5, -0.95, -0.2], [7, 18.8, -1.6, 5, -0.15, -0.4], [11.6, 15.4, 1, 5.5, -1.35, 0.3], [8.4, 18, 2, 4, -0.4, 0.6]].forEach(function (d) {
        stand(b, 'armor', new THREE.ConeGeometry(0.9, d[3], 4), d[3], d[0], d[1], d[2], d[5], 0, d[4]);
      });
      oct(b, 'armor', -6.8, 14.6, 0, 2.6, 1.7, 2.4, 0, 0.3, 0.4); stand(b, 'armor', new THREE.ConeGeometry(0.6, 3.6, 4), 3.6, -7.4, 15.6, 0, 0, 0, 0.7);
    });
    this.shoulderBits = G(torso, -9.5, 17, 0);
    fill(this.shoulderBits, M, function (b) { oct(b, 'armor', 0, 0, 0, 1.2, 0.7, 1.0, 0.4, 0.2, 0.6); oct(b, 'armor', -1.8, 1.6, 0.6, 0.8, 1.1, 0.6, 0.2, 1, 0.3); oct(b, 'armor', 0.4, 2.8, -0.8, 0.6, 0.9, 0.5, 1, 0.4, 0.8); oct(b, 'armor', -2.6, -0.6, -0.4, 0.5, 1.3, 0.5, 0.5, 0, 1.2); });

    // ---- 머리: 아래로 숙인 쐐기 + 비대칭 뿔 + 세로로 갈라진 눈 ----
    var head = this.head = G(torso, 0, 17.2, 3.4);
    fill(head, M, function (b) {
      oct(b, 'armor', 0, 0, 0.6, 2.0, 3.6, 2.6, 0.5, 0, 0);                                     // 두개
      oct(b, 'armor', 0, -2.6, 2.2, 1.1, 2.4, 1.0, 0.25, 0, 0);                                 // 턱
      oct(b, 'armor', -0.9, -3.4, 1.6, 0.3, 1.6, 0.3, 0.1, 0, 0.12); oct(b, 'armor', 0.9, -3.2, 1.6, 0.3, 1.3, 0.3, 0.1, 0, -0.12);       // 송곳니
      oct(b, 'armor', -1.5, 1.2, 1.3, 0.8, 1.9, 1.2, 0.5, 0.3, 0.3); oct(b, 'armor', 1.5, 1.2, 1.3, 0.8, 1.9, 1.2, 0.5, -0.3, -0.3);     // 이마 판
      [[-1.4, 2.2, -0.4, 9, 0.5, -0.75, 1.0], [-2.3, 1.2, -0.2, 6, 1.0, -0.5, 0.8], [1.3, 2.3, -0.4, 6.4, -0.42, -0.8, 0.9], [2.2, 1.0, 0, 3.2, -0.95, -0.4, 0.8], [0, 2.9, -0.9, 5, 0.05, -1.1, 0.7]].forEach(function (d) {
        stand(b, 'armor', new THREE.ConeGeometry(d[6] * 0.75, d[3], 4), d[3], d[0], d[1], d[2], d[5], 0, d[4]);                          // 뿔: 왼쪽 것이 가장 길고, 오른쪽 하나는 부러졌다
      });
      oct(b, 'weapon', 0, 0.1, 2.75, 0.2, 1.5, 0.3, 0.5, 0, 0);                                 // 눈의 틈
    });
    this.eye = AP.sprite(AP.flareTex(), PAL.scarlet, 0, 9); this.eye.position.set(0, 0.1, 3.2); head.add(this.eye);
    // 부서진 고리: 머리 뒤에서 도는 불완전한 파편의 원
    this.halo = G(torso, 0, 18.5, -3.5);
    fill(this.halo, M, function (b) { for (var k = 0; k < 12; k++) { var a = k / 15 * 6.2832 + 0.3, s = 0.7 + hash(k * 3.3) * 1.0; oct(b, 'weapon', Math.cos(a) * 8.5, Math.sin(a) * 8.5, 0, s * 0.55, s * 2.2, s * 0.4, 0, 0, a - PI / 2 + (hash(k) - 0.5) * 0.7); } });

    // ---- 무기를 든 팔 (+x): 위팔 · 아래팔 · 손 · 톱니 대검 ----
    function arm(x, y, z, len, thick, claw) {
      var sh = G(torso, x, y, z), el = G(sh, 0, -len, 0), hand = G(el, 0, -len, 0);
      fill(sh, M, function (b) {
        oct(b, 'armor', 0, -len * 0.5, 0, thick, len * 0.56, thick, 0, 0.4, 0); oct(b, 'armor', thick * 0.5, -len * 0.3, 0.3, thick * 0.7, len * 0.3, thick * 0.6, 0.2, 0, -0.2);
        oct(b, 'armor', 0, -len, 0, thick * 0.9, thick * 0.9, thick * 0.9, 0.5, 0.5, 0);
      });
      fill(el, M, function (b) {
        oct(b, 'armor', 0, -len * 0.5, 0, thick * 0.85, len * 0.56, thick * 0.85, 0, 0.9, 0);
        stand(b, 'armor', new THREE.ConeGeometry(thick * 0.4, len * 0.5, 4), len * 0.5, thick * 0.6, -len * 0.4, -0.2, 0.3, 0, -0.7); stand(b, 'armor', new THREE.ConeGeometry(thick * 0.3, len * 0.36, 4), len * 0.36, thick * 0.5, -len * 0.7, -0.2, 0.3, 0, -0.9);
        if (claw) for (var k = 0; k < 4; k++) hang(b, 'weapon', new THREE.ConeGeometry(0.42, 6.5 - k * 0.7, 4), 6.5 - k * 0.7, (k - 1.5) * 0.9, -len - 0.4, 0.3, -0.25 + 0.1 * k, 0, (k - 1.5) * 0.16);      // 갈퀴 손가락
        else oct(b, 'armor', 0, -len, 0, thick * 1.1, thick * 1.2, thick * 1.1, 0.3, 0.3, 0.3);
      });
      return { sh: sh, el: el, hand: hand, len: len };
    }
    this.armW = arm(8.4, 14.2, 0.4, 9, 1.7, false); this.armC = arm(-7.6, 13.6, 0.6, 8.2, 1.2, true);
    var weapon = this.weapon = G(this.armW.hand, 0, 0, 0);
    fill(weapon, M, function (b) {
      var pts = [[-0.6, -9], [0.6, -9], [0.75, 0], [2.9, 0.7], [1.5, 2.1], [3.3, 6], [2.6, 7.3], [4.0, 12], [3.1, 13.5], [4.5, 20], [3.4, 21.5], [4.2, 27], [2.6, 29.2], [3.0, 32], [0.4, 37.5],
        [-0.6, 30], [-1.7, 24], [-1.0, 22.4], [-2.1, 14], [-1.2, 12.5], [-1.9, 5], [-3.1, 0.9], [-0.75, 0]];
      b.add('weapon', slab(pts, 1.1, 0.45), 0, 0, 0);
      oct(b, 'armor', 0, -9.6, 0, 1.0, 1.6, 1.0); oct(b, 'armor', 0, 0.2, 0, 3.4, 0.9, 1.3);
      [[5.4, 16, 2.6], [5.0, 24.5, 2.0], [-3.2, 18.6, 1.7], [3.6, 34.5, 1.5], [-2.6, 27.6, 1.3]].forEach(function (d, k) { oct(b, 'weapon', d[0], d[1], 0, 0.5, d[2], 0.4, 0, k, 0.2 * (k % 2 ? 1 : -1)); });       // 날에서 떨어져 나와 함께 떠 있는 조각
    });
    this.weaponGlow = new THREE.Mesh(new THREE.PlaneGeometry(13, 50), AP.rayMaterial(PAL.crimson, { plane: 1, streak: 9, flow: 6, fadeLo: 0.25, fadeHi: 0.3, opacity: 0 })); this.weaponGlow.position.set(0.8, 15, 0); this.weaponGlow.frustumCulled = false; weapon.add(this.weaponGlow);
    this.tip = G(weapon, 0.4, 37, 0);

    // ---- 칼날 날개: 바깥쪽(-x) 넷, 안쪽(+x) 셋 — 길이도 제각각 ----
    this.wings = [];
    [[-2.6, 13.6, 27, 3.6, 0.55, 1], [-3, 12.4, 23, 3.2, 0.98, 2], [-3.2, 11, 19, 3, 1.42, 3], [-3, 9.4, 14, 2.6, 1.9, 4], [2.6, 13.8, 21, 3.2, -0.5, 5], [3, 12.4, 16, 2.8, -1.05, 6], [3, 10.6, 11, 2.4, -1.62, 7]].forEach(function (d, k) {
      var w = G(torso, d[0], d[1], -3.2);
      fill(w, M, function (b) { b.add('weapon', slab(jagged(d[2], d[3], 40 + k, 4 + (k % 2)), 0.5, 0.2), 0, 0, 0, 0, 0, 0); b.add('energy', slab(jagged(d[2] * 1.04, d[3] * 1.5, 40 + k, 4 + (k % 2)), 0.2, 0.08), 0, -0.3, -0.5); });
      self.wings.push({ g: w, open: d[4], fold: d[0] < 0 ? PI - 0.12 - k * 0.05 : -PI + 0.12 + (k - 4) * 0.05, k: k });
    });

    // ---- 독립적으로 떠도는 파편 ----
    var N = this.fragN = 64; this.frag = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1, 0), M.armor, N); this.frag.frustumCulled = false; body.add(this.frag);
    this.fragSeed = []; var q = AP.rng(5150);
    for (i = 0; i < N; i++) this.fragSeed.push([q() * 6.2832, 9 + q() * 16, 4 + q() * 44, (q() - 0.5) * 0.9, 0.3 + q() * 1.4, q() * 6]);

    this.backGlow = AP.sprite(AP.glowTex(), PAL.crimson, 0, 120); this.backGlow.position.set(0, 26, -9); root.add(this.backGlow);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new V3(); this._s = new V3();
  };
  AP.CrimsonApostle.prototype.update = function (P) {
    var wt = P.wt, i, M = this.M, pw = P.power || 0, beat = Math.sin(wt * 1.1), jolt = hash(Math.floor(wt * 5)) > 0.8 ? 0.02 : 0;       // 끊기듯 덜컥이는 떨림
    this.root.visible = P.rise > 0.001;
    if (!this.root.visible) return;
    var SC = P.scale || 1; this.root.scale.setScalar(SC);
    this.root.position.set(P.x, P.y - 58 * SC * (1 - P.rise), P.z); this.root.rotation.y = P.yaw || 0;
    this.body.rotation.z = 0.025 * beat + jolt; this.body.position.y = 0.5 * Math.sin(wt * 0.55);
    this.torso.rotation.set(0.24 + 0.03 * Math.sin(wt * 0.8) - 0.2 * P.raise, 0.05 * Math.sin(wt * 0.4), 0.03 * beat);
    this.head.rotation.set(0.3 - 0.45 * P.raise + 0.04 * Math.sin(wt * 0.7), 0.12 * Math.sin(wt * 0.33) + 0.25 * (P.look || 0), jolt * 3);
    this.halo.rotation.z = wt * 0.13; this.halo.rotation.x = -0.25; this.halo.scale.setScalar(0.3 + 0.7 * P.unfold);
    this.shoulderBits.rotation.set(wt * 0.2, wt * 0.31, 0); this.shoulderBits.position.y = 17 + 0.5 * Math.sin(wt * 0.9);
    // 팔: 쉴 때는 대검을 곧추세워 들고, 치켜들면 머리 위로
    var r = sat(P.raise), tot = setArm(this.armW, lerp(0.32, 1.5, r) + 0.03 * beat, lerp(0.9, 0.85, r), lerp(0.05, -0.35, r) + (P.reach || 0) * 0.5);
    this.weapon.rotation.set(-0.24 * (1 - r) - 0.1, 0, (P.lean || 0) - tot);
    setArm(this.armC, -0.55 - 0.5 * r - 0.04 * beat, -0.35 - 0.3 * r, 0.3 + 0.5 * (P.reach || 0));
    for (i = 0; i < this.wings.length; i++) {        // 날개: 하나씩 "덜컥" 하고 펼쳐진다 (조금 지나쳤다가 돌아온다)
      var w = this.wings[i], u = sat((P.unfold - i * 0.09) / 0.36), k = 1 - Math.pow(1 - u, 3) + 0.12 * Math.sin(u * PI) * (1 - u);
      w.g.rotation.z = lerp(w.fold, w.open + (w.open > 0 ? 1 : -1) * 0.14 * pw, k) + 0.03 * Math.sin(wt * 1.3 + i * 1.7); w.g.rotation.y = (w.open > 0 ? -1 : 1) * 0.25 * k; w.g.scale.setScalar(0.25 + 0.75 * k);
    }
    for (i = 0; i < this.fragN; i++) {
      var s = this.fragSeed[i], a = s[0] + wt * s[3], rad = (6 + s[1]) * (1 + 0.35 * pw) * (0.4 + 0.6 * P.unfold), sc = 0.7 * s[4] * P.unfold;
      this._p.set(Math.cos(a) * rad, s[2] + 1.6 * Math.sin(wt * 0.6 + s[5]), -Math.abs(Math.sin(a)) * rad * 0.5 - 3);          // 몸 앞을 가리지 않도록 옆과 뒤로만 돈다
      this._e.set(wt * s[3] * 2 + s[5], wt * 0.7 + s[5], s[5]); this._q.setFromEuler(this._e); this._s.set(sc * 0.6, sc * 1.7, sc * 0.5);
      this._m.compose(this._p, this._q, this._s); this.frag.setMatrixAt(i, this._m);
    }
    this.frag.instanceMatrix.needsUpdate = true;
    var vein = P.vein * (0.85 + 0.15 * Math.sin(wt * 2.3)) + 1.6 * pw;
    M.armor.uniforms.uLit.value = P.lit; M.armor.uniforms.uVeinI.value = 1.5 * vein; M.armor.uniforms.uRimI.value = 0.3 * P.lit + 0.7 * pw;
    M.weapon.uniforms.uLit.value = P.lit; M.weapon.uniforms.uVeinI.value = 2.4 * vein; M.weapon.uniforms.uRimI.value = 0.5 * P.lit + 1.0 * pw;
    M.energy.uniforms.uVeinI.value = 1.4; M.energy.uniforms.uRimI.value = 0.4; M.energy.uniforms.uOpacity.value = (0.16 + 0.5 * pw) * P.vein * P.unfold;
    M.ghost.uniforms.uOpacity.value = 0.14 * P.vein + 0.3 * pw;
    this.coreGlow.material.opacity = 0.5 * P.vein + 0.4 * pw; this.coreGlow.scale.setScalar(14 + 5 * pw + 1.5 * Math.sin(wt * 3.1));
    this.eye.material.opacity = sat(1.1 * P.vein + pw); this.eye.material.rotation = 0.2;
    this.weaponGlow.material.uniforms.uOpacity.value = 0.16 * P.vein * r + 0.3 * pw;
    this.backGlow.material.opacity = P.back;
  };

  // =================================================================
  // 청색 사도 — 영원 · 절대 · 차가운 완전함
  // =================================================================
  AP.BlueApostle = function () {
    var self = this, i;
    var M = this.M = {
      armor: mat(1, { base: 0x2a55b0, vein: PAL.ice, rim: PAL.ice, vs: 0.2 }),
      weapon: mat(1, { base: 0x6fa4f0, vein: 0xffffff, rim: PAL.blueWhite, vs: 0.3 }),
      energy: mat(1, { base: 0x102a66, vein: PAL.ice, rim: PAL.blueWhite, vs: 0.24, add: true }),
      ghost: ghost(PAL.electric)
    };
    var root = this.root = new THREE.Group(); root.name = 'CelestialBlueApostle';
    var body = this.body = G(root, 0, 0, 0);
    function prism(b, k, rt, rb, h, x, y, z, rx, ry, rz, sz) { b.add(k, new THREE.CylinderGeometry(rt, rb, h, 6), x, y, z, rx || 0, ry || 0, rz || 0, 1, 1, sz || 1); }

    // ---- 옷자락: 원뿔꼴로 두른 긴 결정 판 (바깥 12 + 안쪽 8) — 땅에 닿지 않는다 ----
    this.robe = G(body, 0, 0, 0);
    fill(this.robe, M, function (b) {
      var k, a;
      for (k = 0; k < 12; k++) { a = k / 12 * 6.2832; hang(b, 'armor', new THREE.CylinderGeometry(0.5, 1.15, 20, 6), 20, Math.cos(a) * 2.7, 23.5, Math.sin(a) * 2.7, Math.sin(a) * 0.23, -a, -Math.cos(a) * 0.23); }
      for (k = 0; k < 8; k++) { a = (k + 0.5) / 8 * 6.2832; hang(b, 'weapon', new THREE.CylinderGeometry(0.3, 0.8, 15, 6), 15, Math.cos(a) * 1.7, 23, Math.sin(a) * 1.7, Math.sin(a) * 0.12, -a, -Math.cos(a) * 0.12); }
      for (k = 0; k < 12; k++) { a = k / 12 * 6.2832; oct(b, 'weapon', Math.cos(a) * 7.6, 2.4, Math.sin(a) * 7.6, 0.3, 1.5, 0.3); }             // 옷자락 끝에 매달린 듯 떠 있는 결정 방울
      b.add('ghost', new THREE.ConeGeometry(6.5, 23, 12, 3, true), 0, 12, 0);
    });
    // 허리띠: 고리 + 마름모 장식
    this.belt = G(body, 0, 24, 0);
    fill(this.belt, M, function (b) { b.add('weapon', new THREE.TorusGeometry(3.4, 0.28, 6, 36), 0, 0, 0, PI / 2); for (var k = 0; k < 6; k++) { var a = k / 6 * 6.2832; oct(b, 'weapon', Math.cos(a) * 3.4, 0, Math.sin(a) * 3.4, 0.45, 1.1, 0.45); } });

    // ---- 몸통: 가늘고 곧다 ----
    var torso = this.torso = G(body, 0, 24, 0);
    fill(torso, M, function (b) {
      prism(b, 'armor', 1.7, 2.5, 5, 0, 2.5, 0, 0, 0, 0, 0.7); prism(b, 'armor', 3.6, 1.7, 5, 0, 7.5, 0, 0, 0, 0, 0.62);
      oct(b, 'armor', 0, 9.6, 0.5, 3.6, 4.6, 1.7);                                              // 가슴 결정
      oct(b, 'weapon', 0, 9.6, 1.9, 0.9, 1.8, 0.5);                                             // 가슴의 핵
      for (var k = 0; k < 7; k++) { var a = (k - 3) * 0.36; stand(b, 'weapon', new THREE.CylinderGeometry(0.08, 0.5, 4.6, 6), 4.6, Math.sin(a) * 2.6, 12.2, -1.2 + Math.cos(a) * 0.6 - 0.6, -0.5, 0, -a * 0.8); }      // 높은 깃
      prism(b, 'armor', 0.9, 1.3, 3, 0, 14, 0);                                                  // 목
      b.add('ghost', new THREE.SphereGeometry(4, 12, 8), 0, 8.5, 0, 0, 0, 0, 1, 1.6, 0.7);
    });
    this.core = G(torso, 0, 9.6, 2.0);
    this.coreGlow = AP.sprite(AP.flareTex(), PAL.blueWhite, 0, 16); this.core.add(this.coreGlow);
    // 떠 있는 어깨 결정 (몸에 붙지 않는다) — 좌우 대칭
    this.pauldrons = [];
    [-1, 1].forEach(function (s) {
      var p = G(torso, s * 6.4, 12.6, 0);
      fill(p, M, function (b) { oct(b, 'armor', 0, 0, 0, 2.6, 1.5, 2.0, 0, 0, s * -0.2); oct(b, 'weapon', s * 1.6, 1.8, 0, 0.5, 2.6, 0.5, 0, 0, s * -0.5); oct(b, 'weapon', s * 2.6, 0.4, 0, 0.4, 1.9, 0.4, 0, 0, s * -0.9); oct(b, 'weapon', 0, 2.2, 0, 0.4, 1.6, 0.4); });
      self.pauldrons.push({ g: p, y: 12.6, s: s });
    });

    // ---- 머리: 높은 결정 + 매끈한 가면 + 관 · 완전한 원의 후광 ----
    var head = this.head = G(torso, 0, 18.4, 0);
    fill(head, M, function (b) {
      oct(b, 'armor', 0, 0, 0, 1.5, 3.4, 1.5); oct(b, 'weapon', 0, -0.2, 1.05, 0.9, 2.3, 0.5);
      for (var k = 0; k < 5; k++) { var a = (k - 2) * 0.42; stand(b, 'weapon', new THREE.ConeGeometry(0.24, 3.4 - Math.abs(k - 2) * 0.7, 6), 3.4 - Math.abs(k - 2) * 0.7, Math.sin(a) * 1.5, 2.0, -0.3, -0.12, 0, -a * 0.5); }
      b.add('weapon', new THREE.TorusGeometry(6.2, 0.12, 6, 72), 0, 1.2, -1.8); b.add('weapon', new THREE.TorusGeometry(5.2, 0.06, 5, 72), 0, 1.2, -1.8);
      for (var n = 0; n < 12; n++) { var an = n / 12 * 6.2832; oct(b, 'weapon', Math.cos(an) * 6.2, 1.2 + Math.sin(an) * 6.2, -1.8, 0.22, 0.9, 0.22, 0, 0, an - PI / 2); }
    });
    this.eye = AP.sprite(AP.flareTex(), PAL.blueWhite, 0, 7); this.eye.position.set(0, 0.2, 1.7); head.add(this.eye);
    this.haloCircle = new AP.MagicCircle([{ kind: 'hex', color: PAL.ice, scale: 6.1, speed: 0.12 }, { kind: 'rings', color: PAL.blueWhite, scale: 8.2, speed: -0.07, delay: 0.3, gain: 0.7 }, { kind: 'diamond', color: PAL.ice, scale: 10.4, speed: 0.05, delay: 0.6, gain: 0.5 }]);
    this.haloCircle.group.position.set(0, 1.2, -2.0); head.add(this.haloCircle.group);

    // ---- 팔: 가늘고 길다. 창을 든 팔(-x)과 별을 받친 팔(+x) ----
    function arm(x, y, len) {
      var sh = G(torso, x, y, 0), el = G(sh, 0, -len, 0), hand = G(el, 0, -len, 0);
      fill(sh, M, function (b) { prism(b, 'armor', 0.75, 0.55, len, 0, -len / 2, 0); oct(b, 'weapon', 0, -len, 0, 0.8, 0.8, 0.8); });
      fill(el, M, function (b) { prism(b, 'armor', 0.55, 0.36, len, 0, -len / 2, 0); oct(b, 'weapon', (x < 0 ? -1 : 1) * 0.7, -len * 0.45, 0, 0.3, len * 0.42, 0.7); oct(b, 'armor', 0, -len, 0, 0.5, 0.9, 0.5); });
      return { sh: sh, el: el, hand: hand, len: len };
    }
    this.armW = arm(-4.6, 13, 8); this.armS = arm(4.6, 13, 8);
    var weapon = this.weapon = G(this.armW.hand, 0, 0, 0);
    fill(weapon, M, function (b) {
      prism(b, 'armor', 0.3, 0.3, 36, 0, 4, 0);                                                  // 자루 (-14 ~ +22)
      b.add('weapon', slab(leaf(13, 3.4), 0.5, 0.22), 0, 22, 0);                                 // 긴 잎 모양의 창날
      [-1, 1].forEach(function (s) { b.add('weapon', slab(leaf(6.4, 1.6), 0.36, 0.15), s * 1.5, 21, 0, 0, 0, s * -0.62); b.add('weapon', slab(leaf(3.4, 1.0), 0.3, 0.12), s * 1.0, 19.4, 0, 0, 0, s * -1.25); });       // 양옆의 초승달 날 (대칭)
      b.add('weapon', new THREE.TorusGeometry(1.5, 0.14, 6, 30), 0, 20.6, 0, PI / 2); oct(b, 'weapon', 0, 20.6, 0, 0.6, 1.3, 0.6);
      oct(b, 'weapon', 0, -14.6, 0, 0.7, 1.9, 0.7); b.add('weapon', new THREE.TorusGeometry(1.1, 0.1, 6, 24), 0, -13, 0, PI / 2);
      for (var k = 0; k < 4; k++) prism(b, 'weapon', 0.42, 0.42, 0.3, 0, -8 + k * 6, 0);
    });
    this.spearRing = G(weapon, 0, 27, 0);                                                         // 창날을 도는 작은 날 여섯 (정연한 고리)
    fill(this.spearRing, M, function (b) { for (var k = 0; k < 6; k++) { var a = k / 6 * 6.2832; b.add('energy', slab(leaf(4.4, 0.9), 0.2, 0.08), Math.cos(a) * 3.4, -2.2, Math.sin(a) * 3.4, 0, -a, 0); } });
    this.weaponGlow = new THREE.Mesh(new THREE.PlaneGeometry(8, 52), AP.rayMaterial(PAL.ice, { plane: 1, streak: 5, flow: 3, fadeLo: 0.3, fadeHi: 0.25, opacity: 0 })); this.weaponGlow.position.set(0, 10, 0); this.weaponGlow.frustumCulled = false; weapon.add(this.weaponGlow);
    this.tip = G(weapon, 0, 35, 0);
    // 손바닥 위의 별: 겹친 팔면체 틀
    this.star = G(this.armS.hand, 0, -3.4, 0);
    fill(this.star, M, function (b) { oct(b, 'weapon', 0, 0, 0, 0.9, 1.9, 0.9); oct(b, 'energy', 0, 0, 0, 1.7, 1.7, 1.7, 0, 0.8, 0); b.add('weapon', new THREE.TorusGeometry(2.3, 0.07, 5, 40), 0, 0, 0, PI / 2); b.add('weapon', new THREE.TorusGeometry(2.3, 0.07, 5, 40), 0, 0, 0, 0, 0, 0); });
    this.starGlow = AP.sprite(AP.flareTex(), PAL.blueWhite, 0, 9); this.star.add(this.starGlow);

    // ---- 깃 날개 여섯 (좌우 세 쌍): 긴 주날 + 아래로 줄지어 달린 깃 ----
    this.wings = [];
    [[25, 3.4, 0.42], [29, 3.8, 0.95], [22, 3.2, 1.5]].forEach(function (d, k) {
      [-1, 1].forEach(function (s) {
        var w = G(torso, s * 1.8, 12.6 - k * 1.5, -2.4);
        fill(w, M, function (b) {
          b.add('weapon', slab(leaf(d[0], d[1]), 0.4, 0.18), 0, 0, 0);
          for (var n = 0; n < 5; n++) { var L = d[0] * (0.78 - n * 0.13); b.add('energy', slab(leaf(L, d[1] * 0.72), 0.16, 0.07), s * (n + 1) * d[1] * 0.66, 1.2 + n * 0.9, -0.2 - n * 0.12, 0, 0, s * -0.045 * (n + 1)); }
          b.add('energy', slab(leaf(d[0] * 1.06, d[1] * 1.9), 0.1, 0.04), 0, -0.5, -0.6);
        });
        self.wings.push({ g: w, open: -s * d[2], fold: -s * (PI - 0.1), k: k, s: s });
      });
    });

    // ---- 떠 있는 결정: 세 겹의 정연한 고리 ----
    var N = this.fragN = 54; this.frag = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), M.weapon, N); this.frag.frustumCulled = false; body.add(this.frag);
    this.backGlow = AP.sprite(AP.glowTex(), PAL.electric, 0, 120); this.backGlow.position.set(0, 30, -9); root.add(this.backGlow);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new V3(); this._s = new V3();
  };
  AP.BlueApostle.prototype.update = function (P) {
    var wt = P.wt, i, M = this.M, pw = P.power || 0, br = Math.sin(wt * 0.5);
    this.root.visible = P.rise > 0.001;
    if (!this.root.visible) return;
    var SC = P.scale || 1; this.root.scale.setScalar(SC);
    this.root.position.set(P.x, P.y - 62 * SC * (1 - P.rise), P.z); this.root.rotation.y = (P.yaw || 0) + 1.5 * (1 - P.rise) * (1 - P.rise);       // 천천히 돌아서며 떠오른다
    this.body.position.y = 0.8 * br; this.body.rotation.z = 0.008 * Math.sin(wt * 0.3);
    this.robe.rotation.y = wt * 0.03; this.belt.rotation.y = -wt * 0.2;
    this.torso.rotation.set(-0.03 + 0.012 * br, 0, 0);
    this.head.rotation.set(0.1 - 0.2 * P.raise, 0.25 * (P.look || 0), 0);
    this.haloCircle.set(1.2 * P.vein + 0.8 * pw, P.unfold, wt);
    for (i = 0; i < 2; i++) { var pd = this.pauldrons[i]; pd.g.position.y = pd.y + 0.5 * Math.sin(wt * 0.6 + i * PI); pd.g.rotation.y = pd.s * 0.15 * Math.sin(wt * 0.4); }
    // 팔: 창은 늘 곧게. 들어 올릴 때도 고르게 움직인다
    var r = sat(P.raise), tot = setArm(this.armW, -(lerp(0.32, 1.25, r)), -(lerp(0.95, 0.8, r)), lerp(0, -0.2, r) + (P.reach || 0) * 0.4);
    this.weapon.rotation.set(0, wt * 0.0, (P.lean || 0) - tot); this.spearRing.rotation.y = wt * 0.5; this.spearRing.scale.setScalar(0.2 + 0.8 * P.unfold + 0.3 * pw);
    setArm(this.armS, 0.5 + 0.25 * r, 1.25 + 0.2 * r, 0.25 + 0.3 * (P.reach || 0));
    this.star.rotation.set(wt * 0.4, wt * 0.6, 0); this.star.position.y = -3.4 + 0.4 * Math.sin(wt * 0.8); this.star.scale.setScalar((0.2 + 0.8 * P.unfold) * (1 + 0.5 * pw));
    for (i = 0; i < this.wings.length; i++) {        // 날개: 아래 쌍부터 차례로, 매끄럽게 (지나침 없이)
      var w = this.wings[i], u = sat((P.unfold - (2 - w.k) * 0.2) / 0.5), k = u * u * (3 - 2 * u);
      w.g.rotation.z = lerp(w.fold, w.open, k) + w.s * 0.035 * Math.sin(wt * 0.55 + w.k * 0.9) * k; w.g.rotation.y = w.s * -0.2 * k; w.g.scale.setScalar(0.2 + 0.8 * k);
    }
    for (i = 0; i < this.fragN; i++) {
      var ring = i % 3, n = Math.floor(i / 3), a = n / 18 * 6.2832 + wt * 0.12 * (ring === 1 ? -1 : 1), rad = (13 + ring * 4.5) * (1 + 0.2 * pw), sc = (0.5 + 0.25 * ring) * P.unfold;
      this._p.set(Math.cos(a) * rad, 12 + ring * 16 + 0.6 * Math.sin(wt * 0.5 + n), Math.sin(a) * rad * 0.62);
      this._e.set(0, wt * 0.3 + n, 0); this._q.setFromEuler(this._e); this._s.set(sc * 0.5, sc * 1.8, sc * 0.5);
      this._m.compose(this._p, this._q, this._s); this.frag.setMatrixAt(i, this._m);
    }
    this.frag.instanceMatrix.needsUpdate = true;
    var vein = P.vein * (0.92 + 0.08 * Math.sin(wt * 1.1)) + 1.2 * pw;
    M.armor.uniforms.uLit.value = 1.5 * P.lit; M.armor.uniforms.uVeinI.value = 0.7 * vein; M.armor.uniforms.uRimI.value = 0.8 * P.lit + 0.8 * pw;
    M.weapon.uniforms.uLit.value = 1.3 * P.lit; M.weapon.uniforms.uVeinI.value = 1.2 * vein; M.weapon.uniforms.uRimI.value = 1.1 * P.lit + 1.0 * pw;
    M.energy.uniforms.uVeinI.value = 0.9; M.energy.uniforms.uRimI.value = 0.7; M.energy.uniforms.uOpacity.value = (0.2 + 0.5 * pw) * P.vein * P.unfold;
    M.ghost.uniforms.uOpacity.value = 0.16 * P.vein + 0.25 * pw;
    this.coreGlow.material.opacity = 0.7 * P.vein + 0.3 * pw; this.coreGlow.scale.setScalar(13 + 5 * pw); this.coreGlow.material.rotation = wt * 0.15;
    this.eye.material.opacity = sat(0.9 * P.vein + pw); this.starGlow.material.opacity = 0.8 * P.vein * P.unfold; this.starGlow.material.rotation = -wt * 0.3;
    this.weaponGlow.material.uniforms.uOpacity.value = 0.12 * P.vein + 0.26 * pw;
    this.backGlow.material.opacity = P.back;
  };
})(window);
