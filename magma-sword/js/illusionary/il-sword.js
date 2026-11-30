/*
 * il-sword.js — 환상검 "ILLUSIONARY" (+23)
 * ------------------------------------------------------------------
 * 컷신과 강화검 뷰어가 같은 검을 쓴다 (THREE 외에는 의존하지 않는다).
 *   IllusionarySword.build({ scale, envMap }) → { group, parts, tip, set(state), update(time), dispose() }
 *   state = { form: 0~1 조립된 정도(컷신의 재구성), power: 0~1 빛의 세기, glitch: 0~1 어긋남의 세기, core: 0~1 중심 핵 }
 *   IllusionarySword.samplePoints(n, rand) → 검의 윤곽 위의 점들 (컷신의 디지털 파편이 모여드는 자리)
 * 원점은 가드 중심, 칼날은 +Y, 손잡이 중심은 y = GRIP_Y (+21 · +22 검과 같은 약속).
 *
 * 형상: 흑요석처럼 검은 외날 — 등(−X)은 곧고 날(+X)은 흰 강철로 벼려져 있다. 칼끝은 등 쪽으로 비스듬히 잘린다.
 *       칼날은 일곱 토막으로 "잘려" 있고, 토막마다 조금씩 옆으로 어긋나 있다 (깨진 화면처럼). 토막 사이를 푸른 빛줄기가 꿴다.
 *       칼날 양옆에는 어긋난 윤곽선(파랑 · 흰색)이 잔상처럼 겹치고, 칼끝은 작은 픽셀로 흩어져 올라간다.
 *       가드는 여덟 갈래 별. 그 위를 두 고리가 궤도처럼 돈다. 폼멜은 작은 네 갈래 별.
 * +21 · +22 검의 색만 바꾼 것이 아니다 — 윤곽 · 구조 · 움직임이 모두 다르다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE;
  var GRIP_Y = -0.16, TIP_Y = 1.3, cache = {};
  var C = { white: 0xffffff, blue: 0x1f6dff, sky: 0x8fc2ff, ink: 0x070b18 };
  var CUTS = [0.05, 0.2, 0.36, 0.53, 0.7, 0.86, 1.02, TIP_Y], GAP = 0.011, SLANT = 0.022, EDGE = 0.014, NECK = 1.02;
  var SHIFT = [0, 0.011, -0.008, 0.015, -0.012, 0.008, -0.004];          // 토막마다의 어긋남 (기본값)

  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function hash(x) { var v = Math.sin(x * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }
  function ss(a, b, x) { var v = Math.min(1, Math.max(0, (x - a) / (b - a))); return v * v * (3 - 2 * v); }

  // 칼날의 윤곽: 등(왼쪽)과 날(오른쪽)
  function xL(y) { return -(0.044 + 0.012 * (1 - y / TIP_Y)); }
  function xRbody(y) { return 0.058 + 0.02 * Math.sin(Math.PI * Math.min(1, y / NECK) * 0.92); }
  function xR(y) { if (y <= NECK) return xRbody(y); var a = xRbody(NECK), b = xL(TIP_Y) + 0.004; return a + (b - a) * (y - NECK) / (TIP_Y - NECK); }
  function starR(a, k) {              // 가드의 별: 좌우 팔이 길고(오른쪽이 조금 더 길다) 위아래는 짧다
    var i = Math.round(a / (Math.PI / 8)) % 16; if (i % 2) return 0.042 * k;
    return [0.32, 0, 0.135, 0, 0.1, 0, 0.135, 0, 0.27, 0, 0.12, 0, 0.085, 0, 0.12, 0][i] * k;
  }
  function starShape(k) { var s = new THREE.Shape(); for (var i = 0; i < 16; i++) { var a = i * Math.PI / 8, r = starR(a, k); if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return s; }
  function outline() {                // 칼날 전체의 테두리 (잔상 윤곽선 · 무늬 오려내기에 쓴다)
    var pts = [], y;
    for (y = CUTS[0]; y <= TIP_Y + 1e-6; y += 0.05) pts.push([xL(y), y]);
    for (y = TIP_Y; y >= CUTS[0] - 1e-6; y -= 0.035) pts.push([xR(y), y]);
    return pts;
  }

  // 칼날 무늬: 눈금 · 이진수 · 별자리 (알파 = 선). 칼날의 윤곽 안쪽에만 그린다.
  var OX = -0.066, OW = 0.15, OY = 0.05, OH = 1.25;
  function overlayTexture() {
    if (cache.overlay) return cache.overlay;
    var W = 256, H = 2048, c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d'), r = rng(2323), i;
    function X(x) { return (x - OX) / OW * W; }
    function Y(y) { return (1 - (y - OY) / OH) * H; }
    g.beginPath(); outline().forEach(function (p, k) { if (k) g.lineTo(X(p[0]), Y(p[1])); else g.moveTo(X(p[0]), Y(p[1])); }); g.closePath(); g.clip();
    g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(X(0.03), Y(0.07)); g.lineTo(X(0.03), Y(1.0)); g.stroke();                     // 날을 따라 흐르는 기준선
    for (i = 0; i < 50; i++) { var ty = 0.07 + i * 0.024; g.fillRect(X(-0.056), Y(ty), i % 5 ? 10 : 22, 2); }      // 등 쪽 눈금
    g.font = 'bold 20px "Courier New", Consolas, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (i = 0; i < 44; i++) g.fillText(r() > 0.5 ? '1' : '0', X(0.048), Y(0.08 + i * 0.021));              // 이진수 기둥
    var stars = [];
    for (i = 0; i < 9; i++) stars.push([-0.03 + r() * 0.05, 0.12 + i * 0.125 + r() * 0.04]);
    g.lineWidth = 1.5; g.beginPath(); stars.forEach(function (s, k) { if (k) g.lineTo(X(s[0]), Y(s[1])); else g.moveTo(X(s[0]), Y(s[1])); }); g.stroke();      // 별자리
    stars.forEach(function (s, k) {
      var R = k % 3 === 0 ? 17 : 10, x = X(s[0]), y = Y(s[1]); g.beginPath();
      for (var a = 0; a < 8; a++) { var rr = a % 2 ? R * 0.22 : R, an = a * Math.PI / 4 - Math.PI / 2; g.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); }
      g.closePath(); g.fill();
    });
    for (i = 0; i < 60; i++) { var s = 3 + Math.floor(r() * 4); g.fillRect(X(-0.05 + r() * 0.11), Y(0.08 + r() * 1.15), s, s); }      // 흩어진 픽셀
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
    'uniform sampler2D uMap; uniform float uPower; uniform float uTime; uniform vec3 uBlue; varying vec2 vUv;',
    'void main() {',
    '  float m = texture2D(uMap, vUv).a; if (m < 0.03) discard;',
    '  float band = exp(-pow((fract(vUv.y - uTime * 0.22) - 0.5) / 0.06, 2.0));',                                  // 칼끝으로 오르는 빛의 띠
    '  float fl = 0.75 + 0.25 * step(0.3, fract(sin(floor(uTime * 14.0) * 12.99 + floor(vUv.y * 7.0) * 3.3) * 43758.5));',      // 토막마다 깜빡인다
    '  vec3 col = uBlue * (0.35 + 1.5 * uPower) * fl + vec3(1.0) * band * (0.4 + 1.6 * uPower);',
    '  gl_FragColor = vec4(col, m * (0.25 + 0.75 * uPower));',
    '}'].join('\n');

  class Helix extends THREE.Curve {
    constructor(y0, y1, turns, rad) { super(); this.y0 = y0; this.y1 = y1; this.turns = turns; this.rad = rad; }
    getPoint(t, target) { var a = t * this.turns * Math.PI * 2; return (target || new THREE.Vector3()).set(Math.cos(a) * this.rad, this.y0 + (this.y1 - this.y0) * t, Math.sin(a) * this.rad); }
  }
  function shape(pts) { return new THREE.Shape(pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); })); }
  function extrude(sh, depth, bt, bs) {
    var g = new THREE.ExtrudeGeometry(sh, { depth: depth, bevelEnabled: bs > 0, bevelThickness: bt, bevelSize: bs, bevelOffset: -bs, bevelSegments: 1, curveSegments: 1, steps: 1 });
    g.translate(0, 0, -depth / 2);
    return g;
  }

  function build(o) {
    o = o || {};
    var env = o.envMap || null, r = rng(23), i;
    var root = new THREE.Group(); root.name = 'Illusionary';
    var body = new THREE.Group(); root.add(body); body.scale.setScalar(o.scale || 1);

    var obsidian = new THREE.MeshStandardMaterial({ color: C.ink, metalness: 1, roughness: 0.18, envMap: env, envMapIntensity: 1.4, emissive: C.blue, emissiveIntensity: 0.03, flatShading: true });
    var edgeMat = new THREE.MeshStandardMaterial({ color: 0xeaf2ff, metalness: 0.9, roughness: 0.12, envMap: env, envMapIntensity: 1.6, emissive: 0xbfd8ff, emissiveIntensity: 0.5 });
    var steel = new THREE.MeshStandardMaterial({ color: 0xe6eeff, metalness: 1, roughness: 0.2, envMap: env, envMapIntensity: 1.5, emissive: C.sky, emissiveIntensity: 0.06, flatShading: true });
    var lineMat = new THREE.MeshStandardMaterial({ color: 0x6fa8ff, metalness: 0.2, roughness: 0.3, emissive: C.sky, emissiveIntensity: 1.2 });
    var blueGlow = new THREE.MeshStandardMaterial({ color: 0x0a1c4a, metalness: 0.3, roughness: 0.2, envMap: env, emissive: C.blue, emissiveIntensity: 1.6, flatShading: true });
    var whiteGlow = new THREE.MeshStandardMaterial({ color: C.white, metalness: 0.1, roughness: 0.3, emissive: C.white, emissiveIntensity: 1.0, flatShading: true });
    var wrap = new THREE.MeshStandardMaterial({ color: 0x0a0c14, metalness: 0.3, roughness: 0.6, envMap: env, envMapIntensity: 0.5 });
    var ovU = { uMap: { value: overlayTexture() }, uPower: { value: 0 }, uTime: { value: 0 }, uBlue: { value: new THREE.Color(C.blue) } };
    var ovMat = new THREE.ShaderMaterial({ uniforms: ovU, vertexShader: OV_VS, fragmentShader: OV_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    function sprite(color, sx, sy) {
      var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      s.scale.set(sx, sy, 1); s.userData.noShadow = true; return s;
    }
    var asm = [];        // 재구성 연출: 각 조각이 흩어진 자리에서 제자리로
    function part(obj, a, b, p0, r0, s0, axis) {
      asm.push({ o: obj, a: a, b: b, p: obj.position.clone(), r: obj.rotation.clone(), s: obj.scale.clone(), p0: p0 || [0, 0, 0], r0: r0 || [0, 0, 0], s0: s0 === undefined ? 1 : s0, axis: axis });
      return obj;
    }

    // ================= Blade =================
    var blade = new THREE.Group(); blade.name = 'Blade'; blade.position.y = 0.03; body.add(blade);
    var slices = [];
    for (i = 0; i < CUTS.length - 1; i++) {
      var last = i === CUTS.length - 2, y0 = CUTS[i] + (i ? GAP / 2 : 0), y1 = last ? TIP_Y : CUTS[i + 1] - GAP / 2, sl0 = i ? SLANT : 0, sl1 = last ? 0 : SLANT, k, yy;
      var bp = [[xL(y0 + sl0), y0 + sl0]], ep = [], inner = [];          // 몸통(검은 흑요석) + 벼린 날(흰 강철)
      for (k = 0; k <= 3; k++) { yy = y0 + (y1 - y0) * k / 3; var xr = xR(yy), xi = Math.max(xL(yy) + 0.003, xr - EDGE); bp.push([xi, yy]); ep.push([xr, yy]); inner.push([xi, yy]); }
      bp.push([xL(y1 + sl1), Math.min(TIP_Y, y1 + sl1)]);
      for (k = inner.length - 1; k >= 0; k--) ep.push(inner[k]);
      var sg = new THREE.Group();
      sg.add(new THREE.Mesh(extrude(shape(bp), 0.014, 0.003, 0.004), obsidian));
      sg.add(new THREE.Mesh(extrude(shape(ep), 0.0045, 0, 0), edgeMat));
      sg.position.x = SHIFT[i];
      blade.add(sg);
      var dir = (i % 2 ? 1 : -1), ang = r() * 6.28;
      part(sg, 0.12 + i * 0.085, 0.42 + i * 0.085, [dir * (0.5 + r() * 0.5), Math.sin(ang) * 0.4, Math.cos(ang) * 0.7], [(r() - 0.5) * 3, dir * (2 + r() * 2), (r() - 0.5) * 2], 0.2);
      slices.push({ g: sg, x: SHIFT[i], i: i });
    }
    // 토막을 꿰는 푸른 빛줄기
    var coreLine = new THREE.Mesh(new THREE.BoxGeometry(0.005, 1.17, 0.0195), lineMat); coreLine.position.set(-0.004, 0.655, 0); blade.add(coreLine);
    part(coreLine, 0.08, 0.92, [0, -0.585, 0], [0, 0, 0], 0.001, 'y');                          // 가드에서 칼끝으로 자라난다
    // 무늬 (양면)
    [1, -1].forEach(function (s) {
      var pl = new THREE.Mesh(new THREE.PlaneGeometry(OW, OH), ovMat); pl.position.set(OX + OW / 2, OY + OH / 2, 0.0112 * s);
      if (s < 0) { pl.rotation.y = Math.PI; var uv = pl.geometry.attributes.uv; for (var q = 0; q < uv.count; q++) uv.setX(q, 1 - uv.getX(q)); }
      pl.userData.noShadow = true; pl.renderOrder = 2; blade.add(pl);
    });
    // 어긋난 윤곽선: 파랑은 오른쪽 · 흰색은 왼쪽으로 밀린 잔상
    var op = outline().map(function (p) { return new THREE.Vector3(p[0], p[1], 0); });
    function ghost(color) {
      var l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(op), new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      l.userData.noShadow = true; blade.add(l); return l;
    }
    var ghostB = ghost(C.blue), ghostW = ghost(0xdfeaff);
    // 칼끝에서 흩어져 오르는 픽셀
    var pixels = [], pixGeo = new THREE.BoxGeometry(1, 1, 1);
    for (i = 0; i < 12; i++) {
      var px = new THREE.Mesh(pixGeo, i % 3 ? blueGlow : whiteGlow), pd = { m: px, x: -0.05 + r() * 0.07, ph: r(), sp: 0.16 + r() * 0.2, s: 0.01 + r() * 0.012, w: r() * 6.28 };
      px.userData.noShadow = true; px.scale.setScalar(pd.s); px.position.set(pd.x, 1.14 + pd.ph * 0.4, 0); blade.add(px);          // 단위 상자이므로 크기를 먼저 정해 둔다 (조립 중에도 작은 픽셀로 보인다)
      pixels.push(pd);
      part(px, 0.9, 1, [0, 0, 0], [0, 0, 0], 0.001);
    }
    // 칼날 밑동을 도는 두 궤도 고리 + 고리 위의 작은 결정
    var halo = new THREE.Group(); halo.position.y = 0.15; blade.add(halo);
    var ringA = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.0034, 6, 72), blueGlow); ringA.rotation.x = 1.28; halo.add(ringA);
    var ringB = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.0022, 6, 72), whiteGlow); ringB.rotation.x = 1.86; ringB.rotation.y = 0.5; halo.add(ringB);
    for (i = 0; i < 3; i++) { var rd = new THREE.Mesh(new THREE.OctahedronGeometry(0.011, 0), whiteGlow), ra = i / 3 * Math.PI * 2; rd.scale.set(0.8, 1.8, 0.8); rd.position.set(Math.cos(ra) * 0.17, Math.sin(ra) * 0.17, 0); ringA.add(rd); }
    part(halo, 0.78, 0.98, [0, 0, 0], [0, 5, 0], 0.001);
    var bladeGlow = sprite(C.blue, 0.55, 1.9); bladeGlow.position.y = 0.66; blade.add(bladeGlow);
    var tipGlow = sprite(0xdfeaff, 0.3, 0.3); tipGlow.position.set(-0.03, 1.27, 0); blade.add(tipGlow);
    var tip = new THREE.Object3D(); tip.position.set(-0.036, 1.28, 0); blade.add(tip);

    // ================= Guard =================
    var guard = new THREE.Group(); guard.name = 'Guard'; body.add(guard);
    var star = new THREE.Mesh(extrude(starShape(1), 0.02, 0.005, 0.006), steel); guard.add(part(star, 0.3, 0.66, [0, 0, 0], [0, 0, 3.2], 0.001));
    var inlay = new THREE.Mesh(extrude(starShape(0.5), 0.028, 0.003, 0.004), obsidian); guard.add(part(inlay, 0.4, 0.74, [0, 0, 0], [0, 0, -3.2], 0.001));
    var coreG = new THREE.Group(); guard.add(coreG);
    var core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.03, 1), blueGlow); core.scale.z = 0.86; coreG.add(core);
    var coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.0032, 6, 32), whiteGlow); coreG.add(coreRing);
    part(coreG, 0.5, 0.8, [0, 0, 0], [0, 6, 0], 0.001);
    var coreGlow = sprite(C.blue, 0.5, 0.5); guard.add(coreGlow);

    // ================= Grip =================
    var grip = new THREE.Group(); grip.name = 'Grip'; body.add(grip);
    var gripIn = new THREE.Group(); grip.add(gripIn);
    var prof = [[0.0165, -0.268], [0.018, -0.23], [0.0205, -0.16], [0.018, -0.09], [0.0165, -0.062]].map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    gripIn.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 8), wrap));
    gripIn.add(new THREE.Mesh(new THREE.TubeGeometry(new Helix(-0.264, -0.066, 7, 0.0202), 120, 0.0016, 5, false), lineMat));       // 한 줄의 푸른 실
    [-0.062, -0.268].forEach(function (y) { var f = new THREE.Mesh(new THREE.CylinderGeometry(0.0225, 0.0225, 0.012, 8), steel); f.position.y = y; gripIn.add(f); });
    part(gripIn, 0.24, 0.58, [0, 0, 0], [0, 0, 0], 0.001);

    // ================= Pommel =================
    var pommel = new THREE.Group(); pommel.name = 'Pommel'; body.add(pommel);
    var pomIn = new THREE.Group(); pommel.add(pomIn);
    var ps = new THREE.Shape(); for (i = 0; i < 8; i++) { var pa = i * Math.PI / 4 + Math.PI / 2, pr = i % 2 ? 0.018 : (i % 4 === 0 ? 0.062 : 0.04); if (i) ps.lineTo(Math.cos(pa) * pr, Math.sin(pa) * pr); else ps.moveTo(Math.cos(pa) * pr, Math.sin(pa) * pr); }
    var pstar = new THREE.Mesh(extrude(ps, 0.014, 0.003, 0.004), steel); pstar.position.y = -0.318; pomIn.add(pstar);
    var pgem = new THREE.Mesh(new THREE.OctahedronGeometry(0.013, 0), blueGlow); pgem.position.y = -0.318; pgem.scale.z = 1.3; pomIn.add(pgem);
    var pRing = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.002, 6, 28), whiteGlow); pRing.position.y = -0.318; pomIn.add(pRing);
    part(pomIn, 0.56, 0.88, [0, -0.3, 0], [0, 5, 0], 0.001);

    var st = { form: 1, power: 0, glitch: 0.3, core: 0 };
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
      var f = st.form, done = f >= 1 ? 1 : 0;
      obsidian.emissiveIntensity = 0.02 + 0.05 * st.power; edgeMat.emissiveIntensity = 0.2 + 1.1 * st.power;
      lineMat.emissiveIntensity = 0.4 + 2.4 * st.power; whiteGlow.emissiveIntensity = 0.5 + 1.4 * st.power; steel.emissiveIntensity = 0.04 + 0.1 * st.power;
      blueGlow.emissiveIntensity = 0.5 + 2.6 * st.core;
      ovU.uPower.value = st.power * ss(0.88, 1, f);
      ovMat.visible = f > 0.88;
      coreGlow.material.opacity = 0.3 * st.core * (f > 0.5 ? 1 : 0);
      bladeGlow.material.opacity = 0.11 * st.power * done; tipGlow.material.opacity = 0.5 * st.power * done;
    }
    apply();

    return {
      group: root, body: body, parts: { blade: blade, guard: guard, grip: grip, pommel: pommel }, tip: tip, GRIP_Y: GRIP_Y, TIP_Y: TIP_Y,
      set: function (s) { for (var k in s) st[k] = s[k]; apply(); },
      update: function (t) {
        var i, s, f, gl = st.glitch, done = st.form >= 1, q = Math.floor(t * 9);
        ovU.uTime.value = t;
        for (i = 0; i < slices.length; i++) {
          s = slices[i];
          if (done) {                     // 토막은 가끔 한 박자씩 옆으로 튄다
            var jump = hash(q * 13.1 + i * 7.7) > 1 - 0.1 * (0.4 + gl) ? (hash(q * 3.3 + i) - 0.5) * 0.07 * (0.3 + gl) : 0;
            s.g.position.x = s.x * (0.55 + 0.9 * gl) + jump; s.g.visible = true;
          } else if (st.form > 0.02) {    // 재구성 중: 조각이 나타났다 사라진다
            s.g.visible = s.g.visible && hash(Math.floor(t * 22) * 1.7 + i * 3.3) > 0.42 * (1 - st.form);
          }
        }
        var on = done ? st.power : 0, fk = hash(Math.floor(t * 12)) > 0.25 ? 1 : 0.35;
        ghostB.position.set(0.02 + 0.014 * gl + 0.004 * Math.sin(t * 2.3), 0.004 * Math.sin(t * 1.7), 0.002); ghostB.material.opacity = (0.5 + 0.3 * gl) * on * fk;
        ghostW.position.set(-0.015 - 0.01 * gl - 0.004 * Math.sin(t * 1.9), -0.003, -0.002); ghostW.material.opacity = (0.3 + 0.25 * gl) * on * (hash(Math.floor(t * 12) + 5) > 0.3 ? 1 : 0.3);
        ghostB.visible = ghostW.visible = on > 0.01;
        for (i = 0; i < pixels.length; i++) {
          s = pixels[i]; f = (t * s.sp + s.ph) % 1;
          if (done) {
            s.m.position.set(s.x + 0.03 * f * Math.sin(s.w + t), 1.14 + f * 0.48, 0.015 * Math.sin(s.w * 2 + t * 0.7));
            s.m.scale.setScalar(s.s * (1 - f) * (0.4 + 0.6 * st.power)); s.m.rotation.set(t * 1.3 + s.w, t * 0.9, 0);
          }
        }
        ringA.rotation.z = t * 0.9; ringB.rotation.z = -t * 0.55; halo.rotation.y = t * 0.25;
        coreRing.rotation.set(t * 1.1, t * 0.7, 0); core.rotation.y = t * 0.6; pRing.rotation.set(Math.PI / 2 + 0.4 * Math.sin(t), t * 1.4, 0); pgem.rotation.y = t;
        coreGlow.scale.setScalar(0.36 * (0.92 + 0.08 * Math.sin(t * 2.4)) * (0.6 + 0.6 * st.core));
      },
      dispose: function () { root.traverse(function (x) { if (x.geometry) x.geometry.dispose(); if (x.material) x.material.dispose(); }); }
    };
  }

  // 검의 윤곽 위에서 고른 점들 (x, y, z 반복) — 컷신에서 디지털 파편이 모여드는 자리
  function samplePoints(n, rand) {
    var out = new Float32Array(n * 3), i = 0, v, y, a, rr;
    while (i < n) {
      v = rand();
      if (v < 0.76) { y = 0.05 + rand() * 1.25; out[i * 3] = xL(y) + rand() * (xR(y) - xL(y)); out[i * 3 + 1] = y + 0.03; }
      else if (v < 0.92) { a = Math.floor(rand() * 16) * Math.PI / 8; rr = starR(a, 1) * Math.sqrt(rand()); out[i * 3] = Math.cos(a) * rr + (rand() - 0.5) * 0.03; out[i * 3 + 1] = Math.sin(a) * rr + (rand() - 0.5) * 0.03; }
      else { out[i * 3] = (rand() - 0.5) * 0.04; out[i * 3 + 1] = -0.33 + rand() * 0.27; }
      out[i * 3 + 2] = (rand() - 0.5) * 0.016; i++;
    }
    return out;
  }

  global.IllusionarySword = { build: build, samplePoints: samplePoints, GRIP_Y: GRIP_Y, TIP_Y: TIP_Y };
})(window);
