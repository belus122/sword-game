/*
 * ap-sword.js — 사도검 "APOSTOLOS" (+22)
 * ------------------------------------------------------------------
 * 컷신과 강화검 뷰어가 같은 검을 쓴다 (THREE 외에는 의존하지 않는다).
 *   ApostolosSword.build({ scale, envMap }) → { group, parts, tip, set(state), update(time), dispose() }
 *   state = { form: 0~1 조립된 정도(컷신의 변형), red / blue: 0~1 두 사도의 기운, gold: 0~1 금빛 각인,
 *             core: 0~1 중심 핵, pulse: 0~1 칼날을 타고 오르는 백금빛 맥동 }
 * 원점은 가드 중심, 칼날은 +Y, 손잡이 중심은 y = GRIP_Y (+21 검과 같은 약속).
 *
 * 형상: 둘로 갈라진 칼날 — 왼쪽(−X)은 톱니 돋은 검붉은 날, 오른쪽(+X)은 매끈한 얼음빛 결정 날.
 *       두 날 사이의 틈을 금빛 등줄기와 걸쇠가 잇는다. 칼끝은 두 갈래(푸른 쪽이 조금 더 높다).
 *       가드도 비대칭: 왼쪽은 갈라진 칼날 날개, 오른쪽은 초승달 결정 날개 + 떠 있는 결정 깃.
 *       중심에는 두 고리가 도는 백금빛 핵. 칼날 양옆으로 붉은 파편 · 푸른 결정이 떠 있다.
 * +21 검의 색만 바꾼 것이 아니다 — 윤곽 자체가 다르다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE;
  var GRIP_Y = -0.16, TIP_Y = 1.3, BW = 0.24, cache = {};
  var C = { crimson: 0xff1e36, scarlet: 0xff5a48, ice: 0x9fdcff, electric: 0x4f9bff, gold: 0xffd27a, gold2: 0xffb23d };

  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // R = 붉은 균열 맥 (왼쪽 날), G = 푸른 기운 길 (오른쪽 날), B = 금 각인 (틈 양옆의 고대 문자)
  function overlayTexture() {
    if (cache.overlay) return cache.overlay;
    var W = 256, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d'), r = rng(2207), i;
    function X(x) { return (x / BW + 0.5) * W; }
    function Y(y) { return (1 - y / TIP_Y) * H; }
    function line(pts, col, lw) {
      g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'miter'; g.beginPath();
      pts.forEach(function (p, k) { if (k) g.lineTo(X(p[0]), Y(p[1])); else g.moveTo(X(p[0]), Y(p[1])); });
      g.stroke();
    }
    g.globalCompositeOperation = 'lighter';
    // 붉은 맥: 밑동에서 칼끝으로 꺾이며 오르는 균열 + 톱니 쪽으로 뻗는 갈래
    var vein = [], y = 0.07, x = -0.04;
    while (y < 1.16) { vein.push([x, y]); y += 0.03 + r() * 0.03; x = -0.042 + (r() - 0.5) * 0.026 + 0.022 * Math.max(0, (y - 0.95) / 0.25); }
    vein.push([-0.008, 1.22]);
    line(vein, '#f00', 3.2); line(vein, '#600', 7);
    [0.15, 0.44, 0.7, 0.97].forEach(function (by) {         // 톱니 끝으로
      line([[-0.042, by - 0.05], [-0.06, by - 0.02], [-0.07 - 0.012 * r(), by], [-0.088, by + 0.004]], '#f00', 2.2);
    });
    for (i = 0; i < 9; i++) { var vy = 0.12 + i * 0.115 + r() * 0.04; line([[-0.042, vy], [-0.03 + r() * 0.006, vy + 0.03], [-0.024, vy + 0.07 * r()]], '#f00', 1.5); }
    // 푸른 길: 날의 곡선을 따르는 두 줄 + 일정한 간격의 마름모 마디
    var b1 = [[0.03, 0.08], [0.04, 0.2], [0.036, 0.5], [0.038, 0.8], [0.04, 0.97], [0.03, 1.12], [0.012, 1.26]];
    var b2 = [[0.055, 0.09], [0.064, 0.14], [0.052, 0.28], [0.047, 0.5], [0.049, 0.78], [0.053, 0.95], [0.04, 1.1]];
    function smooth(pts, col, lw) {
      g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.beginPath(); g.moveTo(X(pts[0][0]), Y(pts[0][1]));
      for (var k = 1; k < pts.length - 1; k++) g.quadraticCurveTo(X(pts[k][0]), Y(pts[k][1]), X((pts[k][0] + pts[k + 1][0]) / 2), Y((pts[k][1] + pts[k + 1][1]) / 2));
      g.lineTo(X(pts[pts.length - 1][0]), Y(pts[pts.length - 1][1])); g.stroke();
    }
    smooth(b1, '#0f0', 2.4); smooth(b2, '#0f0', 1.5);
    for (i = 0; i < 8; i++) {
      var dy = 0.2 + i * 0.125, dx = 0.037, s = 5.5;
      g.fillStyle = '#0f0'; g.beginPath(); g.moveTo(X(dx), Y(dy) - s * 1.7); g.lineTo(X(dx) + s, Y(dy)); g.lineTo(X(dx), Y(dy) + s * 1.7); g.lineTo(X(dx) - s, Y(dy)); g.closePath(); g.fill();
      line([[dx + 0.004, dy], [0.05, dy + 0.012]], '#0f0', 1.2);
    }
    // 금 각인: 틈 양옆의 문자 기둥 (3x4 격자점을 잇는 각진 획) + 가는 테
    function glyph(cx, cy, sz) {
      var P = function (a, b) { return [cx + (a - 1) * sz * 0.5, cy + (b - 1.5) * sz * 0.62]; };
      g.strokeStyle = '#00f'; g.lineWidth = 1.5; g.lineCap = 'square';
      var ci = Math.floor(r() * 3), cj = Math.floor(r() * 4), n = 2 + Math.floor(r() * 3);
      for (var k = 0; k < n; k++) { var ni = Math.floor(r() * 3), nj = Math.floor(r() * 4), a = P(ci, cj), b = P(ni, nj); g.beginPath(); g.moveTo(a[0], a[1]); if (r() > 0.5) g.lineTo(a[0], b[1]); g.lineTo(b[0], b[1]); g.stroke(); ci = ni; cj = nj; }
    }
    for (i = 0; i < 19; i++) { glyph(X(-0.021), Y(0.16 + i * 0.05), 9); glyph(X(0.021), Y(0.16 + i * 0.05), 9); }
    line([[-0.0125, 0.08], [-0.0125, 1.12]], '#00f', 1.2); line([[0.0125, 0.08], [0.0125, 1.14]], '#00f', 1.2);
    var t = new THREE.CanvasTexture(c); t.anisotropy = 8;
    return (cache.overlay = t);
  }
  function glowTexture() {
    if (cache.glow) return cache.glow;
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,255,255,0.5)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return (cache.glow = new THREE.CanvasTexture(c));
  }

  var OV_VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  var OV_FS = [
    'uniform sampler2D uMap; uniform float uRed; uniform float uBlue; uniform float uGold; uniform float uTime; uniform float uPulse;',
    'uniform vec3 uRedC; uniform vec3 uBlueC; uniform vec3 uGoldC;',
    'varying vec2 vUv;',
    'void main() {',
    '  vec4 m = texture2D(uMap, vUv); float y = vUv.y;',
    '  float fr = 0.62 + 0.38 * sin(y * 58.0 - uTime * 7.0 + sin(uTime * 11.0 + y * 9.0) * 1.6);',            // 붉은 쪽: 거칠게 튄다
    '  fr *= 0.78 + 0.22 * step(0.45, fract(sin(floor(uTime * 16.0) * 12.99) * 43758.5));',
    '  float fb = 0.76 + 0.24 * sin(y * 30.0 - uTime * 2.4);',                                              // 푸른 쪽: 고르게 흐른다
    '  float band = exp(-pow((y - (uPulse * 1.3 - 0.12)) / 0.075, 2.0)) * step(0.001, uPulse) * step(uPulse, 0.999);',
    '  float any = max(max(m.r, m.g), m.b);',
    '  vec3 col = uRedC * m.r * (0.1 + uRed * 2.3 * fr) + uBlueC * m.g * (0.1 + uBlue * 2.1 * fb) + uGoldC * m.b * (0.22 + uGold * 1.5)',
    '           + vec3(1.0, 0.94, 0.78) * band * (any * 3.5 + 0.5);',
    '  float a = clamp(any + band * 0.45, 0.0, 1.0);',
    '  if (a < 0.02) discard;',
    '  gl_FragColor = vec4(col, a);',
    '}'].join('\n');

  class Helix extends THREE.Curve {
    constructor(y0, y1, turns, rad) { super(); this.y0 = y0; this.y1 = y1; this.turns = turns; this.rad = rad; }
    getPoint(t, target) { var a = t * this.turns * Math.PI * 2; return (target || new THREE.Vector3()).set(Math.cos(a) * this.rad, this.y0 + (this.y1 - this.y0) * t, Math.sin(a) * this.rad); }
  }
  function shape(pts) { return new THREE.Shape(pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); })); }
  function mirrorShape(half) {
    var pts = half.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    for (var i = half.length - 1; i >= 0; i--) if (half[i][0] > 1e-6) pts.push(new THREE.Vector2(-half[i][0], half[i][1]));
    return new THREE.Shape(pts);
  }
  function extrude(sh, depth, bt, bs) {
    var g = new THREE.ExtrudeGeometry(sh, { depth: depth, bevelEnabled: true, bevelThickness: bt, bevelSize: bs, bevelOffset: -bs, bevelSegments: 1, curveSegments: 1, steps: 1 });
    g.translate(0, 0, -depth / 2);
    return g;
  }

  function build(o) {
    o = o || {};
    var env = o.envMap || null;
    var root = new THREE.Group(); root.name = 'Apostolos';
    var body = new THREE.Group(); root.add(body); body.scale.setScalar(o.scale || 1);

    var crimsonMetal = new THREE.MeshStandardMaterial({ color: 0x4a0a12, metalness: 0.92, roughness: 0.32, envMap: env, envMapIntensity: 1.3, emissive: C.crimson, emissiveIntensity: 0.05, flatShading: true });
    var iceMetal = new THREE.MeshStandardMaterial({ color: 0xdcebff, metalness: 0.9, roughness: 0.14, envMap: env, envMapIntensity: 1.7, emissive: C.ice, emissiveIntensity: 0.05, flatShading: true });
    var gold = new THREE.MeshStandardMaterial({ color: C.gold, metalness: 1, roughness: 0.28, envMap: env, envMapIntensity: 1.4, emissive: C.gold2, emissiveIntensity: 0.05, flatShading: true });
    var goldLine = new THREE.MeshStandardMaterial({ color: C.gold, metalness: 1, roughness: 0.3, envMap: env, emissive: C.gold, emissiveIntensity: 0.06 });
    var wrap = new THREE.MeshStandardMaterial({ color: 0x14121c, metalness: 0.25, roughness: 0.66, envMap: env, envMapIntensity: 0.4 });
    var coreMat = new THREE.MeshStandardMaterial({ color: 0xfff2c4, metalness: 0.1, roughness: 0.12, envMap: env, envMapIntensity: 1.6, emissive: 0xffe6a8, emissiveIntensity: 0.3, flatShading: true });
    var redShard = new THREE.MeshStandardMaterial({ color: 0x5a0a12, metalness: 0.5, roughness: 0.25, envMap: env, emissive: C.crimson, emissiveIntensity: 0.4, flatShading: true });
    var blueShard = new THREE.MeshStandardMaterial({ color: 0xa8d8ff, metalness: 0.05, roughness: 0.08, envMap: env, envMapIntensity: 1.8, emissive: C.ice, emissiveIntensity: 0.3, flatShading: true, transparent: true, opacity: 0.9 });
    var ovU = { uMap: { value: overlayTexture() }, uRed: { value: 0 }, uBlue: { value: 0 }, uGold: { value: 0 }, uTime: { value: 0 }, uPulse: { value: 0 },
      uRedC: { value: new THREE.Color(C.crimson) }, uBlueC: { value: new THREE.Color(C.ice) }, uGoldC: { value: new THREE.Color(C.gold) } };
    var ovMat = new THREE.ShaderMaterial({ uniforms: ovU, vertexShader: OV_VS, fragmentShader: OV_FS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    function sprite(color, sx, sy) {
      var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      s.scale.set(sx, sy, 1); s.userData.noShadow = true; return s;
    }
    var asm = [];        // 변형(조립) 연출: 각 조각이 흩어진 자리에서 제자리로
    function part(obj, a, b, p0, r0, s0, axis) {
      asm.push({ o: obj, a: a, b: b, p: obj.position.clone(), r: obj.rotation.clone(), s: obj.scale.clone(), p0: p0 || [0, 0, 0], r0: r0 || [0, 0, 0], s0: s0 === undefined ? 1 : s0, axis: axis });
      return obj;
    }

    // ================= Blade =================
    var blade = new THREE.Group(); blade.name = 'Blade'; blade.position.y = 0.03; body.add(blade);
    // 왼쪽: 톱니 돋은 검붉은 날
    var lPts = [[-0.014, 0.05], [-0.076, 0.058], [-0.1, 0.15], [-0.062, 0.2], [-0.07, 0.36], [-0.094, 0.44], [-0.06, 0.47], [-0.064, 0.62], [-0.086, 0.7], [-0.056, 0.73], [-0.056, 0.9],
      [-0.074, 0.97], [-0.044, 1.0], [-0.03, 1.12], [-0.004, 1.25], [-0.014, 1.13]];
    var halfL = part(new THREE.Mesh(extrude(shape(lPts), 0.011, 0.006, 0.012), crimsonMetal), 0.12, 0.62, [-0.6, 0.16, 0.12], [0, 2.2, 0.9], 0.25);
    blade.add(halfL);
    // 오른쪽: 매끈한 얼음빛 결정 날 (길게 뚫린 창 하나)
    var rPts = [[0.014, 0.05], [0.07, 0.055], [0.083, 0.12], [0.067, 0.26], [0.058, 0.5], [0.06, 0.78], [0.067, 0.96], [0.051, 1.1], [0.031, 1.21], [0.006, 1.3], [0.014, 1.15]];
    var rShape = shape(rPts);
    rShape.holes.push(new THREE.Path([new THREE.Vector2(0.03, 0.31), new THREE.Vector2(0.041, 0.43), new THREE.Vector2(0.032, 0.7), new THREE.Vector2(0.024, 0.43)]));
    var halfR = part(new THREE.Mesh(extrude(rShape, 0.011, 0.006, 0.012), iceMetal), 0.16, 0.66, [0.6, -0.12, -0.12], [0, -2.2, -0.9], 0.25);
    blade.add(halfR);
    // 각인 · 기운 길 (양면, 날마다 따로 — 날과 함께 움직인다)
    [[halfL, -1], [halfR, 1]].forEach(function (d) {
      [1, -1].forEach(function (s) {
        var pg = new THREE.PlaneGeometry(BW / 2, TIP_Y), uv = pg.attributes.uv;
        for (var i = 0; i < uv.count; i++) { var u = uv.getX(i) * 0.5 + (d[1] > 0 ? 0.5 : 0); uv.setX(i, s > 0 ? u : (d[1] > 0 ? 1.5 - u : 0.5 - u)); }
        var pl = new THREE.Mesh(pg, ovMat); pl.position.set(d[1] * BW / 4, TIP_Y / 2, 0.0128 * s); if (s < 0) pl.rotation.y = Math.PI;
        pl.userData.noShadow = true; pl.renderOrder = 2; d[0].add(pl);
      });
    });
    // 금빛 등줄기 + 걸쇠: 두 힘을 잇는 구조
    var spine = new THREE.Group(); blade.add(spine);
    var bar = new THREE.Mesh(new THREE.BoxGeometry(0.007, 1.0, 0.016), gold); bar.position.y = 0.6; spine.add(bar);
    [0.14, 0.36, 0.58, 0.8, 1.0].forEach(function (y, i) {
      var cl = new THREE.Mesh(new THREE.BoxGeometry(0.058 - i * 0.004, 0.013, 0.026), gold); cl.position.y = y; spine.add(cl);
      var dm = new THREE.Mesh(new THREE.OctahedronGeometry(0.011, 0), coreMat); dm.scale.set(0.9, 1.7, 1.5); dm.position.set(0, y, 0); spine.add(dm);
    });
    var cap = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), gold); cap.scale.set(0.014, 0.06, 0.012); cap.position.y = 1.15; spine.add(cap);
    part(spine, 0.5, 0.86, [0, 0, 0], [0, 0, 0], 0.001, 'y');                                      // 가드에서 칼끝으로 자라난다
    var seam = sprite(0xffe6a8, 0.1, 1.5); seam.position.y = 0.6; blade.add(seam);                 // 틈에서 새어 나오는 빛
    var auraL = sprite(C.crimson, 0.5, 1.7); auraL.position.set(-0.1, 0.6, 0); blade.add(auraL);
    var auraR = sprite(C.electric, 0.5, 1.7); auraR.position.set(0.1, 0.62, 0); blade.add(auraR);
    // 떠 있는 기하 파편: 왼쪽은 날카로운 붉은 조각, 오른쪽은 정연한 푸른 결정
    var floats = [];
    [[-0.155, 0.28, 0.05], [-0.17, 0.57, 0.062], [-0.14, 0.85, 0.045], [-0.115, 1.08, 0.03]].forEach(function (d, i) {
      var m = new THREE.Mesh(new THREE.TetrahedronGeometry(1, 0), redShard); m.scale.set(d[2] * 0.42, d[2] * 1.5, d[2] * 0.3); m.position.set(d[0], d[1], 0); m.rotation.set(0.3 * i, 0.7 * i, 0.5 - 0.35 * i);
      blade.add(m); floats.push({ m: m, y: d[1], x: d[0], ph: i * 1.7, k: 1.9, red: true }); part(m, 0.8 + 0.03 * i, 0.96 + 0.01 * i, [0.14, 0, 0], [0, 3, 0], 0.001);
    });
    [[0.15, 0.24, 0.05], [0.136, 0.5, 0.04], [0.142, 0.76, 0.05], [0.12, 1.02, 0.036]].forEach(function (d, i) {
      var m = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), blueShard); m.scale.set(d[2] * 0.3, d[2] * 1.5, d[2] * 0.3); m.position.set(d[0], d[1], 0);
      blade.add(m); floats.push({ m: m, y: d[1], x: d[0], ph: i * 1.57, k: 0.8 }); part(m, 0.82 + 0.03 * i, 0.98 + 0.005 * i, [-0.13, 0, 0], [0, -3, 0], 0.001);
    });
    // 칼날 밑동의 금빛 후광 고리 (마름모 여덟 개)
    var halo = new THREE.Group(); halo.position.y = 0.14; blade.add(halo);
    var haloA = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.0026, 6, 64), goldLine); haloA.rotation.x = 1.32; halo.add(haloA);
    var haloB = new THREE.Mesh(new THREE.TorusGeometry(0.178, 0.002, 6, 64), goldLine); haloB.rotation.x = 1.85; haloB.rotation.y = 0.45; halo.add(haloB);
    for (var hi = 0; hi < 8; hi++) {
      var hd = new THREE.Mesh(new THREE.OctahedronGeometry(0.008, 0), hi % 2 ? redShard : blueShard), ha = hi / 8 * Math.PI * 2;
      hd.scale.set(1, 1.8, 1); hd.position.set(Math.cos(ha) * 0.15, Math.sin(ha) * 0.15, 0); haloA.add(hd);
    }
    part(halo, 0.76, 0.98, [0, 0, 0], [0, 4, 0], 0.001);
    var tip = new THREE.Object3D(); tip.position.y = 1.27; blade.add(tip);

    // ================= Guard =================
    var guard = new THREE.Group(); guard.name = 'Guard'; body.add(guard);
    var frame = new THREE.Mesh(extrude(mirrorShape([[0, 0.078], [0.05, 0.06], [0.17, 0.022], [0.215, -0.004], [0.11, -0.046], [0.04, -0.06], [0, -0.064]]), 0.03, 0.005, 0.007), gold);
    guard.add(part(frame, 0.3, 0.62, [0, 0, 0], [0, 0, 0], 0.001));
    // 왼쪽: 갈라진 칼날 날개
    var wl = [[-0.04, 0.03], [-0.19, 0.075], [-0.315, 0.215], [-0.25, 0.07], [-0.345, 0.03], [-0.225, -0.02], [-0.285, -0.115], [-0.14, -0.05], [-0.04, -0.05]];
    var wingL = part(new THREE.Mesh(extrude(shape(wl), 0.02, 0.006, 0.01), crimsonMetal), 0.36, 0.76, [-0.34, 0.24, 0.05], [0, 0.6, -1.7], 0.3); guard.add(wingL);
    // 오른쪽: 초승달 결정 날개 + 떠 있는 결정 깃 셋
    var wr = [[0.04, 0.03], [0.16, 0.05], [0.25, 0.105], [0.312, 0.235], [0.282, 0.1], [0.205, 0.0], [0.1, -0.044], [0.04, -0.05]];
    var wingR = part(new THREE.Mesh(extrude(shape(wr), 0.02, 0.006, 0.01), iceMetal), 0.4, 0.8, [0.34, 0.24, -0.05], [0, -0.6, 1.7], 0.3); guard.add(wingR);
    var feathers = [];
    [[0.2, 0.15, 0.07, -0.5], [0.25, 0.2, 0.085, -0.34], [0.215, 0.255, 0.06, -0.62]].forEach(function (d, i) {
      var f = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), blueShard); f.scale.set(0.011, d[2], 0.009); f.position.set(d[0] + 0.03, d[1] + 0.03, 0); f.rotation.z = d[3];
      guard.add(f); feathers.push({ m: f, y: f.position.y, ph: i * 2.1 }); part(f, 0.84 + 0.03 * i, 1, [-0.1, -0.1, 0], [0, 2, 0], 0.001);
    });
    var spikes = [];
    [[-0.3, 0.3, 0.05, 0.5], [-0.37, 0.09, 0.04, 1.2], [-0.33, -0.17, 0.045, 2.2]].forEach(function (d, i) {
      var f = new THREE.Mesh(new THREE.TetrahedronGeometry(1, 0), redShard); f.scale.set(0.012, d[2], 0.01); f.position.set(d[0], d[1], 0); f.rotation.z = d[3];
      guard.add(f); spikes.push({ m: f, x: d[0], ph: i * 1.3 }); part(f, 0.84 + 0.03 * i, 1, [0.12, -0.05, 0], [0, -2, 0], 0.001);
    });
    // 중심 핵: 육각 금테 안의 백금빛 결정, 그 둘레를 도는 붉은 고리 · 푸른 고리
    var coreG = new THREE.Group(); guard.add(coreG);
    var bezel = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.008, 8, 6), gold); bezel.rotation.z = Math.PI / 6; coreG.add(bezel);
    var core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.033, 1), coreMat); core.scale.z = 0.8; coreG.add(core);
    var ringRed = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.0034, 6, 40), redShard); coreG.add(ringRed);
    var ringBlue = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.003, 6, 40), blueShard); coreG.add(ringBlue);
    part(coreG, 0.5, 0.82, [0, 0, 0], [0, 6, 0], 0.001);
    var coreGlow = sprite(0xffe6a8, 0.5, 0.5); guard.add(coreGlow);

    // ================= Grip =================
    var grip = new THREE.Group(); grip.name = 'Grip'; body.add(grip);
    var gripIn = new THREE.Group(); grip.add(gripIn);
    var prof = [[0.0168, -0.268], [0.0185, -0.23], [0.021, -0.16], [0.0185, -0.09], [0.0168, -0.062]].map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    gripIn.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 8), wrap));
    gripIn.add(new THREE.Mesh(new THREE.TubeGeometry(new Helix(-0.264, -0.066, 5, 0.0204), 100, 0.0021, 5, false), goldLine));
    gripIn.add(new THREE.Mesh(new THREE.TubeGeometry(new Helix(-0.066, -0.264, 5, 0.0204), 100, 0.0021, 5, false), goldLine));       // 반대로 감긴 두 번째 금실 (마름모 무늬)
    [-0.062, -0.164, -0.268].forEach(function (y, i) { var f = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, i === 1 ? 0.008 : 0.013, 8), gold); f.position.y = y; gripIn.add(f); });
    part(gripIn, 0.26, 0.6, [0, 0, 0], [0, 0, 0], 0.001);

    // ================= Pommel =================
    var pommel = new THREE.Group(); pommel.name = 'Pommel'; body.add(pommel);
    var pomIn = new THREE.Group(); pommel.add(pomIn);
    var cup = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.029, 0.024, 8), gold); cup.position.y = -0.285; pomIn.add(cup);
    var pr = new THREE.Mesh(new THREE.TetrahedronGeometry(1, 0), redShard); pr.scale.set(0.02, 0.05, 0.018); pr.position.set(-0.008, -0.335, 0); pr.rotation.z = 0.32; pomIn.add(pr);
    var pb = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), blueShard); pb.scale.set(0.016, 0.05, 0.016); pb.position.set(0.008, -0.337, 0); pb.rotation.z = -0.32; pomIn.add(pb);
    var pRing = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.0028, 6, 28), goldLine); pRing.position.y = -0.33; pRing.rotation.x = Math.PI / 2; pomIn.add(pRing);
    var pommelGlow = sprite(0xffe6a8, 0.22, 0.22); pommelGlow.position.y = -0.335; pomIn.add(pommelGlow);
    part(pomIn, 0.6, 0.9, [0, -0.3, 0], [0, 5, 0], 0.001);

    var st = { form: 1, red: 0, blue: 0, gold: 0, core: 0, pulse: 0 };
    function apply() {
      var i, e, u, k;
      for (i = 0; i < asm.length; i++) {
        e = asm[i]; u = (st.form - e.a) / (e.b - e.a); u = u < 0 ? 0 : (u > 1 ? 1 : u);
        e.o.visible = st.form > e.a || st.form >= 1;
        k = 1 - (1 - u) * (1 - u) * (1 - u);                              // 빠르게 다가와 부드럽게 맞물린다
        e.o.position.set(e.p.x + e.p0[0] * (1 - k), e.p.y + e.p0[1] * (1 - k), e.p.z + e.p0[2] * (1 - k));
        e.o.rotation.set(e.r.x + e.r0[0] * (1 - k), e.r.y + e.r0[1] * (1 - k), e.r.z + e.r0[2] * (1 - k));
        var sc = e.s0 + (1 - e.s0) * k;
        if (e.axis === 'y') e.o.scale.set(e.s.x, e.s.y * sc, e.s.z); else e.o.scale.set(e.s.x * sc, e.s.y * sc, e.s.z * sc);
      }
      var f = st.form;
      ovU.uRed.value = st.red * f; ovU.uBlue.value = st.blue * f; ovU.uGold.value = st.gold; ovU.uPulse.value = st.pulse;
      crimsonMetal.emissiveIntensity = 0.02 + 0.05 * st.red; iceMetal.emissiveIntensity = 0.03 + 0.07 * st.blue;
      redShard.emissiveIntensity = 0.4 + 2.2 * st.red; blueShard.emissiveIntensity = 0.3 + 1.6 * st.blue;
      gold.emissiveIntensity = 0.05 + 0.3 * st.gold; goldLine.emissiveIntensity = 0.06 + 1.1 * st.gold;
      coreMat.emissiveIntensity = 0.3 + 3.4 * st.core;
      coreGlow.material.opacity = 0.26 * st.core * (f > 0.5 ? 1 : 0); pommelGlow.material.opacity = 0.35 * st.gold * (f > 0.9 ? 1 : 0);
      seam.material.opacity = (0.3 * st.gold + 0.6 * st.pulse * (1 - st.pulse) * 4) * (f > 0.86 ? 1 : 0);
      auraL.material.opacity = 0.1 * st.red * (f >= 1 ? 1 : 0); auraR.material.opacity = 0.1 * st.blue * (f >= 1 ? 1 : 0);
    }
    apply();

    return {
      group: root, body: body, parts: { blade: blade, guard: guard, grip: grip, pommel: pommel }, tip: tip, GRIP_Y: GRIP_Y, TIP_Y: TIP_Y,
      set: function (s) { for (var k in s) st[k] = s[k]; apply(); },
      update: function (t) {
        var i, f;
        ovU.uTime.value = t;
        if (st.form >= 1) {
          for (i = 0; i < floats.length; i++) {            // 붉은 조각은 불안하게 떨고, 푸른 결정은 느리게 오르내린다
            f = floats[i];
            if (f.red) { f.m.position.y = f.y + 0.012 * Math.sin(t * f.k + f.ph) + 0.004 * Math.sin(t * 9.1 + f.ph); f.m.position.x = f.x + 0.006 * Math.sin(t * 2.7 + f.ph * 2); f.m.rotation.y = t * 1.3 + f.ph; }
            else { f.m.position.y = f.y + 0.014 * Math.sin(t * f.k + f.ph); f.m.rotation.y = t * 0.5 + f.ph; }
          }
          for (i = 0; i < feathers.length; i++) feathers[i].m.position.y = feathers[i].y + 0.006 * Math.sin(t * 1.1 + feathers[i].ph);
          for (i = 0; i < spikes.length; i++) spikes[i].m.position.x = spikes[i].x + 0.005 * Math.sin(t * 3.1 + spikes[i].ph);
          haloA.rotation.z = t * 0.6; haloB.rotation.z = -t * 0.4; halo.rotation.y = t * 0.2;
        }
        ringRed.rotation.set(t * 1.7, t * 0.9, 0); ringBlue.rotation.set(1.2 - t * 0.6, 0.4, t * 0.8);
        core.rotation.y = t * 0.5;
        coreGlow.scale.setScalar(0.34 * (0.92 + 0.08 * Math.sin(t * 2.2)) * (0.6 + 0.6 * st.core));
      },
      dispose: function () { root.traverse(function (x) { if (x.geometry) x.geometry.dispose(); if (x.material) x.material.dispose(); }); }
    };
  }

  global.ApostolosSword = { build: build, GRIP_Y: GRIP_Y, TIP_Y: TIP_Y };
})(window);
