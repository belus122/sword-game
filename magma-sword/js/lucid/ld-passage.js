/*
 * ld-passage.js — 질주의 대회랑 (56 ~ 89초, 1인칭으로 달리는 구간)
 * ------------------------------------------------------------------
 *   s = 달려온 거리 (z = -s).  66 거대한 입구 · 80~240 고리 회랑과 거상의 열주(번갈아) · 256 출구의 빛의 문 · 그 너머는 절벽
 *   회전하는 칸(bay)은 s 160 부터 — LD.BEATS 박자마다 달리는 길을 축으로 90도씩 돌아간다 (바닥과 천장이 뒤바뀐다).
 *   그 바깥: 떠 있는 신전 · 거꾸로 매달린 도시 · 거대한 거상 · 하늘의 고리 · 빛과 용암의 폭포 · 심연의 마법진 · 오로라 · 빛줄기.
 *   지나온 길은 뒤에서 무너진다. 길 끝(s 262) 너머에는 아무것도 두지 않는다 — 절벽 앞은 텅 빈 어둠이어야 한다.
 *   new LD.Passage(env, noiseMaterial) → { group, update(S) }
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, IL = global.IL, LD = global.LD, T = LD.T, ss = IL.ss, sat = IL.sat, col = IL.col, V3 = THREE.Vector3, PI = Math.PI, SH = IL.shared;
  var AY = 4;                                                    // 회랑의 중심축 높이 (칸은 이 축을 돌며 회전한다)
  var VIOLET = [2.0, 1.1, 3.6], PINK = [3.4, 0.8, 2.2], BLUE = [0.45, 1.3, 3.4], GOLD = [3.2, 2.0, 0.6], LAVA = [3.0, 0.6, 0.06], WHITE = [3.0, 2.8, 3.6];

  // 형상을 모아 두었다가 재질별로 한 덩어리씩 만든다
  function Kit(r) { this.r = r; this.l = { stone: [], metal: [], gold: [], glow: [] }; }
  Kit.prototype = {
    S: function (g, hex, x, y, z, rx, ry, rz, sx, sy, sz) { this.l.stone.push(IL.xf(IL.paint(g, hex, 0.26, this.r), x, y, z, rx, ry, rz, sx, sy, sz)); },
    M: function (g, x, y, z, rx, ry, rz, sx, sy, sz) { this.l.metal.push(IL.xf(g, x, y, z, rx, ry, rz, sx, sy, sz)); },
    A: function (g, x, y, z, rx, ry, rz, sx, sy, sz) { this.l.gold.push(IL.xf(g, x, y, z, rx, ry, rz, sx, sy, sz)); },
    G: function (g, c, x, y, z, rx, ry, rz, sx, sy, sz) { this.l.glow.push(IL.xf(LD.tint(g, c[0], c[1], c[2]), x, y, z, rx, ry, rz, sx, sy, sz)); },
    geos: function () { var o = {}, k; for (k in this.l) if (this.l[k].length) o[k] = IL.merge(this.l[k]); return o; }
  };
  function put(geos, mats, parent) { for (var k in geos) { var m = new THREE.Mesh(geos[k], mats[k]); m.frustumCulled = true; parent.add(m); } }
  function box(w, h, d) { return IL.box(w, h, d, 0.1); }
  function tor(R, t, a, b, arc) { return new THREE.TorusGeometry(R, t, a || 8, b || 96, arc || PI * 2); }
  function cone(r, h, n) { return new THREE.ConeGeometry(r, h, n || 4, 1); }
  function oct(r) { return new THREE.OctahedronGeometry(r, 0); }

  // 검을 짚은 거상 + 빛나는 눈 · 가슴의 문장 · 머리 뒤의 광륜
  function titan(k, H, hex, eye, x, y, z, ry) {
    var g = LD.statue(H), c = Math.cos(ry), s = Math.sin(ry);
    function at(lx, ly, lz) { return [x + lx * c + lz * s, y + ly, z - lx * s + lz * c]; }
    k.S(g, hex, x, y, z, 0, ry, 0);
    [-1, 1].forEach(function (sd) { var p = at(sd * 0.025 * H, 0.92 * H, 0.086 * H); k.G(oct(0.011 * H), eye, p[0], p[1], p[2], 0, ry, 0, 1.6, 0.7, 1); });
    var q = at(0, 0.7 * H, 0.17 * H); k.G(oct(0.028 * H), eye, q[0], q[1], q[2], 0, ry, 0, 1, 1.8, 0.4);
    var h = at(0, 0.93 * H, -0.09 * H); k.G(tor(0.17 * H, 0.006 * H, 6, 64), GOLD, h[0], h[1], h[2], 0, ry, 0);
    for (var i = 0; i < 12; i++) { var a = i / 12 * PI * 2, o = at(Math.cos(a) * 0.22 * H, 0.93 * H + Math.sin(a) * 0.22 * H, -0.09 * H); k.G(cone(0.008 * H, 0.07 * H), GOLD, o[0], o[1], o[2], 0, ry, a - PI / 2); }
  }

  // 칸 A: 겹겹의 거대한 고리 (중심 = 회전축)
  function ringBay(seed) {
    var r = IL.rng(seed), k = new Kit(r), i, a;
    k.M(tor(19, 1.15, 10, 96), 0, 0, 0);
    k.A(tor(21.3, 0.34, 6, 128), 0, 0, 0.5); k.A(tor(17.1, 0.26, 6, 128), 0, 0, -0.5);
    k.G(tor(19, 0.16, 5, 128), VIOLET, 0, 0, 1.2); k.G(tor(19, 0.16, 5, 128), PINK, 0, 0, -1.2); k.G(tor(16.2, 0.09, 4, 128), WHITE, 0, 0, 0);
    k.M(tor(27.5, 0.5, 8, 96), 0, 0, -2.5); k.G(tor(27.5, 0.12, 4, 128), BLUE, 0, 0, -1.9);
    for (i = 0; i < 24; i++) { a = i / 24 * PI * 2; k.A(box(2.1, 0.7, 2.9), Math.cos(a) * 19, Math.sin(a) * 19, 0, 0, 0, a + PI / 2); if (i % 2 === 0) k.G(oct(0.42), i % 4 ? PINK : WHITE, Math.cos(a) * 19, Math.sin(a) * 19, 1.75); }
    for (i = 0; i < 12; i++) {
      a = i / 12 * PI * 2 + 0.13; var long = i % 3 === 0 ? 17 : 10, rr = 21.6 + long / 2;
      k.M(cone(1.15, long, 4), Math.cos(a) * rr, Math.sin(a) * rr, 0, 0, 0, a - PI / 2, 1, 1, 0.45);
      k.G(box(0.16, long * 0.75, 0.16), i % 2 ? VIOLET : BLUE, Math.cos(a) * (rr - 1), Math.sin(a) * (rr - 1), 0.62, 0, 0, a - PI / 2);
      k.A(tor(1.5, 0.18, 6, 24), Math.cos(a + 0.26) * 24.4, Math.sin(a + 0.26) * 24.4, -1.2); k.G(oct(0.75), GOLD, Math.cos(a + 0.26) * 24.4, Math.sin(a + 0.26) * 24.4, -1.2, 0, 0, a, 0.6, 1.4, 0.6);
    }
    for (i = 0; i < 8; i++) { a = i / 8 * PI * 2 + 0.39; var d = 31 + r() * 6; k.G(LD.crystal(0.7 + r() * 0.7, 6 + r() * 5), i % 2 ? PINK.map(function (v) { return v * 0.45; }) : VIOLET.map(function (v) { return v * 0.5; }), Math.cos(a) * d, Math.sin(a) * d, (r() - 0.5) * 8, 0, 0, a - PI / 2); }
    return k.geos();
  }
  // 칸 B: 왼쪽은 고대의 열주, 오른쪽은 지옥의 흑요석 첨탑, 위는 뾰족 아치와 수정 샹들리에
  function colonBay(seed) {
    var r = IL.rng(seed), k = new Kit(r), i, j, y, base = -AY;
    [[-17, 4], [-23, -6]].forEach(function (p, n) {
      var h = 62 + n * 10, rad = 2.5 - n * 0.4;
      k.S(LD.column(h, rad), 0x7b779c, p[0], base - 28, p[1]);
      for (j = 0; j < 5; j++) { y = base - 14 + j * 11; k.A(tor(rad * 1.08, 0.2, 6, 28), p[0], y, p[1], PI / 2, 0, 0); k.G(tor(rad * 1.13, 0.07, 4, 28), j % 2 ? BLUE : VIOLET, p[0], y + 0.5, p[1], PI / 2, 0, 0); }
      for (j = 0; j < 8; j++) { var an = j / 8 * PI * 2; k.G(box(0.1, h * 0.62, 0.1), BLUE.map(function (v) { return v * 0.6; }), p[0] + Math.cos(an) * rad * 1.0, base + 3, p[1] + Math.sin(an) * rad * 1.0); }
    });
    [[17.5, 3], [24, -5], [30, 5]].forEach(function (p, n) {
      var h = 54 + r() * 26;
      k.S(new THREE.CylinderGeometry(0.7, 3.4 - n * 0.4, h, 6, 4), 0x251630, p[0], base - 26 + h / 2, p[1], 0, r(), (r() - 0.5) * 0.08);
      k.S(cone(2.1, 9, 6), 0x251630, p[0], base - 26 + h + 4, p[1]);
      for (j = 0; j < 6; j++) { var yy = base - 18 + j * 8.5 + r() * 3; k.G(box(0.22, 3 + r() * 5, 0.22), LAVA, p[0] - 2.5 + n * 0.3 + (base - yy) * 0.012, yy, p[1] + (r() - 0.5) * 2.6, 0, 0, (r() - 0.5) * 0.7); }
      k.G(oct(1.1), LAVA, p[0], base - 26 + h + 10.5, p[1], 0, 0, 0, 0.6, 1.7, 0.6);
    });
    [-1, 1].forEach(function (sd) {
      k.S(box(21, 2.6, 3.2), sd < 0 ? 0x6f6b92 : 0x2c1b38, sd * 9.4, 29.5, 0, 0, 0, -sd * 0.42);
      k.A(box(20.5, 0.3, 3.5), sd * 9.4, 28.0, 0, 0, 0, -sd * 0.42);
      k.G(box(19, 0.14, 0.14), sd < 0 ? BLUE : PINK, sd * 9.4, 27.65, 1.8, 0, 0, -sd * 0.42);
    });
    k.A(tor(3.6, 0.35, 8, 48), 0, 34.5, 0); k.G(tor(2.6, 0.1, 4, 48), GOLD, 0, 34.5, 0.2); k.G(oct(1.7), WHITE, 0, 34.5, 0, 0, 0, 0, 0.8, 1.5, 0.8);
    for (i = 0; i < 13; i++) { var cx = (r() - 0.5) * 9, cy = 22.5 + r() * 6; k.G(LD.crystal(0.28 + r() * 0.36, 2.6 + r() * 3.4), i % 3 ? VIOLET.map(function (v) { return v * 0.6; }) : WHITE.map(function (v) { return v * 0.6; }), cx, cy, (r() - 0.5) * 5); k.G(box(0.05, 33 - cy, 0.05), VIOLET.map(function (v) { return v * 0.35; }), cx, (33 + cy) / 2, 0); }
    // 길 양옆의 거상과 받침
    [-1, 1].forEach(function (sd) {
      k.S(box(8, 22, 8), sd < 0 ? 0x635f86 : 0x2a1a34, sd * 15.5, base - 19, -1);
      k.A(box(8.8, 0.7, 8.8), sd * 15.5, base - 7.8, -1);
      titan(k, 24, sd < 0 ? 0x8682a8 : 0x3a2448, sd < 0 ? BLUE : LAVA, sd * 15.5, base - 6.4, -1, -sd * PI / 2);
    });
    for (i = 0; i < 16; i++) { var sd2 = r() > 0.5 ? 1 : -1, rs = 0.8 + r() * 2.4; k.S(LD.rock(rs, seed + i * 7, 1, 0.32), sd2 < 0 ? 0x6d699a : 0x2c1b38, sd2 * (24 + r() * 18), (r() - 0.35) * 40, (r() - 0.5) * 14, r(), r() * 6, r()); }
    return k.geos();
  }

  LD.Passage = function (env, noiseM) {
    var g = this.group = new THREE.Group(), r = IL.rng(2477), q = IL.q, i, j, a, k, s, m, M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), pv = new V3(), sv = new V3(), glowTex = IL.glowTex();
    var mats = {
      stone: LD.stone(), glow: LD.glow(),
      metal: new THREE.MeshStandardMaterial({ color: col(0x8678c8), metalness: 0.88, roughness: 0.34, envMap: env, envMapIntensity: 1.35, flatShading: true }),
      gold: new THREE.MeshStandardMaterial({ color: col(0xe0b866), metalness: 0.92, roughness: 0.3, envMap: env, envMapIntensity: 1.5, flatShading: true })
    };
    function mesh(kit, parent) { put(kit.geos(), mats, parent || g); }
    function spr(parent, c, kk, op, sc, x, y, z) { var sp = IL.sprite(glowTex, col(c, kk), op, sc); sp.position.set(x, y, z); parent.add(sp); return sp; }
    function inst(geo, mat, n) { var o = new THREE.InstancedMesh(geo, mat, n); o.frustumCulled = false; g.add(o); return o; }
    function place(list, n, x, y, z, rx, ry, rz, sx, sy, sz) { M4.compose(pv.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), sv.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz)); list.forEach(function (o) { o.setMatrixAt(n, M4); }); }

    // ---- 거대한 입구 (s 66) ----
    var gate = new THREE.Group(); gate.position.z = -66; g.add(gate); this.gate = gate; k = new Kit(r);
    [-1, 1].forEach(function (sd) {
      var hx = sd < 0 ? 0x726e98 : 0x2e1c3a;
      k.S(box(8, 66, 8), hx, sd * 17, 17, 0); k.S(box(11, 5, 11), hx, sd * 17, 2.5, 0); k.S(box(10, 3, 10), hx, sd * 17, 36, 0); k.S(box(10.5, 4, 10.5), hx, sd * 17, 50, 0);
      k.S(cone(5.4, 17, 4), hx, sd * 17, 60.5, 0, 0, PI / 4, 0); k.G(oct(1.5), GOLD, sd * 17, 71, 0, 0, 0, 0, 0.7, 1.8, 0.7);
      [-2.4, 0, 2.4].forEach(function (dx, n) { k.G(box(0.28, 40, 0.2), n === 1 ? WHITE : (sd < 0 ? BLUE : LAVA), sd * 17 + dx, 20, 4.15); });
      [7, 34, 48].forEach(function (y) { k.A(box(11.4, 0.5, 11.4), sd * 17, y, 0); });
      k.S(box(5, 38, 5), hx, sd * 27, 3, -2); k.S(cone(3.4, 12, 4), hx, sd * 27, 28, -2, 0, PI / 4, 0);
      titan(k, 30, sd < 0 ? 0x8a86ae : 0x3c2650, sd < 0 ? BLUE : LAVA, sd * 22, -2, 9, -sd * 0.5);
      for (var n = 0; n < 3; n++) k.S(box(15, 2.4, 6), hx, sd * (10.5 - n * 1.6), 40 + n * 5.4, 0, 0, 0, -sd * (0.3 + n * 0.16));
      for (n = 0; n < 3; n++) k.G(box(14, 0.18, 0.18), n % 2 ? PINK : VIOLET, sd * (10.5 - n * 1.6), 38.7 + n * 5.4, 3.1, 0, 0, -sd * (0.3 + n * 0.16));
    });
    k.S(box(14, 5, 9), 0x4a4270, 0, 57, 0); k.A(box(15, 0.7, 9.6), 0, 54.2, 0);
    mesh(k, gate);
    var seal = this.seal = new THREE.Group(); seal.position.set(0, 42, 0.5); gate.add(seal); k = new Kit(r);
    k.A(tor(9.2, 0.5, 8, 96), 0, 0, 0); k.G(tor(8.2, 0.14, 4, 96), WHITE, 0, 0, 0.3); k.G(tor(10.4, 0.1, 4, 96), PINK, 0, 0, 0.2); k.G(tor(5.2, 0.1, 4, 64), VIOLET, 0, 0, 0.3);
    for (i = 0; i < 16; i++) { a = i / 16 * PI * 2; k.G(cone(0.34, i % 2 ? 3.2 : 5.4, 4), i % 2 ? VIOLET : GOLD, Math.cos(a) * (i % 2 ? 12 : 13.2), Math.sin(a) * (i % 2 ? 12 : 13.2), 0, 0, 0, a - PI / 2, 1, 1, 0.4); if (i % 2 === 0) k.G(box(0.12, 6.4, 0.12), VIOLET, Math.cos(a) * 5, Math.sin(a) * 5, 0, 0, 0, a - PI / 2 + 0.5); }
    k.G(oct(2.2), WHITE, 0, 0, 0, 0, 0, 0, 0.8, 1.4, 0.5);
    mesh(k, seal);
    spr(gate, 0xb08cff, 1.2, 0.32, 34, 0, 42, 1); spr(gate, LD.PAL.blue, 1, 0.22, 26, -17, 22, 6); spr(gate, 0xff5a20, 1, 0.22, 26, 17, 22, 6);

    // ---- 칸: 고리 회랑 · 열주 ----
    var ringG = [ringBay(901), ringBay(917)], colG = [colonBay(933), colonBay(951)];
    this.bays = [];
    for (i = 0; i < 9; i++) {
      s = 82 + i * 20; var bay = new THREE.Group(); bay.position.set(0, AY, -s); g.add(bay);
      var isRing = i % 2 === 0;
      put(isRing ? ringG[(i >> 1) % 2] : colG[(i >> 1) % 2], mats, bay);
      var band = null;
      if (isRing) {
        band = new IL.GlyphField(56, 'rune', { gain: 2.1, cycle: 0.12 });
        for (j = 0; j < 56; j++) { a = j / 56 * PI * 2; band.add(pv.set(Math.cos(a) * 23.2, Math.sin(a) * 23.2, 0.3), new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), a - PI / 2), 1.8, Math.floor(r() * 64), r(), col(j % 3 ? LD.PAL.lav : LD.PAL.pink)); }
        bay.add(band.finish());
        spr(bay, LD.PAL.violet, 1, 0.16, 20, -19, 0, 0); spr(bay, LD.PAL.pink, 1, 0.16, 20, 19, 0, 0);
      } else { spr(bay, LD.PAL.ice, 1, 0.24, 16, 0, 25, 0); spr(bay, 0xff4a18, 1, 0.14, 24, 20, -4, 0); spr(bay, LD.PAL.blue, 1, 0.14, 24, -19, -4, 0); }
      this.bays.push({ g: bay, s: s, ring: isRing, band: band, rot: s >= 160, dir: i % 3 === 2 ? -1 : 1, i: i });
    }

    // ---- 다리: 보랏빛 석판 · 금 테두리 · 난간의 등불 (지나온 뒤에는 떨어져 나간다) ----
    k = new Kit(r);
    k.S(box(5.6, 0.34, 2.9), 0x4e477c, 0, -0.17, 0);
    [-1, 1].forEach(function (sd) {
      k.A(box(0.22, 0.14, 2.9), sd * 2.78, 0.04, 0); k.S(box(0.5, 1.5, 0.5), 0x3a3462, sd * 3.2, -0.5, 0); k.A(box(0.62, 0.12, 0.62), sd * 3.2, 0.3, 0);
      k.G(oct(0.2), VIOLET, sd * 3.2, 0.62, 0, 0, 0, 0, 0.8, 1.5, 0.8); k.G(box(0.07, 0.07, 2.9), sd < 0 ? BLUE : PINK, sd * 2.55, 0.03, 0);
      k.S(box(0.3, 4.5, 0.3), 0x2c2850, sd * 2.4, -2.6, 0); k.S(box(1.6, 0.25, 0.4), 0x3a3462, sd * 1.6, -0.6, 0, 0, 0, sd * 0.5);
    });
    k.A(box(1.5, 0.03, 0.08), 0, 0.012, 1.4);
    var bg = k.geos(), NB = 66; this.slabs = ['stone', 'gold', 'glow'].map(function (n) { return inst(bg[n], mats[n], NB); }); this.slabS = [];
    for (i = 0; i < NB; i++) this.slabS.push({ s: 64 + i * 3, ax: r() - 0.5, ay: r() - 0.5 });
    // 바닥의 흐르는 빛 (앞으로 달리라고 재촉하는 갈매기 무늬)
    var pu = this.pu = { uTime: { value: 0 }, uCol: { value: -1e3 }, uOn: { value: 1 } };
    var path = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 192).rotateX(-PI / 2), new THREE.ShaderMaterial({ uniforms: pu, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, vertexShader: LD.W_VS,
      fragmentShader: ['uniform float uTime; uniform float uCol; uniform float uOn; varying vec3 vW; varying vec2 vUv;', 'void main() {',
        '  float s = -vW.z; if (s < uCol) discard; float x = abs(vUv.x - 0.5) * 2.0;',
        '  float ch = smoothstep(0.16, 0.0, abs(fract((s + x * 1.1) / 5.0 - uTime * 1.5) - 0.5)) * smoothstep(0.75, 0.55, x);',
        '  float ln = smoothstep(0.05, 0.0, abs(x - 0.93)) + 0.6 * smoothstep(0.03, 0.0, x);',
        '  float far = exp(-distance(vW, cameraPosition) / 90.0);',
        '  gl_FragColor = vec4((vec3(1.1, 0.55, 2.2) * ch * 0.9 + vec3(0.7, 0.8, 1.9) * ln * 0.7) * uOn * far, 1.0);', '}'].join('\n') }));
    path.position.set(0, 0.035, -158); path.frustumCulled = false; g.add(path);

    // ---- 떠 있는 신전 섬 ----
    k = new Kit(r);
    k.S(cone(8, 15, 7), 0x453d6c, 0, -8, 0, PI, 0, 0); for (i = 0; i < 7; i++) { a = i / 7 * PI * 2; k.S(LD.rock(2.6, 40 + i, 1, 0.34), 0x4c4476, Math.cos(a) * 5.4, -3.2 - r() * 3, Math.sin(a) * 5.4); k.G(LD.crystal(0.55, 4.5), i % 2 ? PINK : VIOLET, Math.cos(a + 0.4) * 4.6, -9 - r() * 3, Math.sin(a + 0.4) * 4.6, 0, 0, (r() - 0.5) * 0.6); }
    k.S(new THREE.CylinderGeometry(8.4, 8, 1.4, 10), 0x7d76a8, 0, 0, 0); k.A(tor(8.45, 0.25, 6, 48), 0, 0.7, 0, PI / 2, 0, 0);
    for (i = 0; i < 8; i++) { a = i / 8 * PI * 2; k.S(LD.column(8, 0.55), 0x9690bc, Math.cos(a) * 6.4, 0.7, Math.sin(a) * 6.4); }
    k.S(new THREE.CylinderGeometry(7.6, 7.6, 1, 8), 0x7d76a8, 0, 9.2, 0); k.S(cone(7.2, 7, 8), 0x5a5288, 0, 13.2, 0); k.A(tor(7.65, 0.22, 6, 48), 0, 9.75, 0, PI / 2, 0, 0);
    k.G(oct(1.6), WHITE, 0, 4.4, 0, 0, 0, 0, 0.8, 1.7, 0.8); k.G(tor(3.4, 0.08, 4, 48), GOLD, 0, 4.4, 0); k.G(box(0.18, 12, 0.18), GOLD, 0, 22, 0); k.G(oct(0.9), GOLD, 0, 28.6, 0, 0, 0, 0, 0.7, 1.8, 0.7);
    var ig = k.geos(), NI = 16, isl = ['stone', 'gold', 'glow'].map(function (n) { return inst(ig[n], mats[n], NI); }); this.isl = isl; this.islD = [];
    for (i = 0; i < NI; i++) this.islD.push({ x: (i % 2 ? 1 : -1) * (46 + r() * 52), y: -22 + r() * 56, z: -(62 + i * 11 + r() * 6), ry: r() * 6, s: 0.7 + r() * r() * 1.7, ph: r() * 6 });

    // ---- 머리 위의 거꾸로 매달린 도시 ----
    k = new Kit(r);
    k.S(box(4, 20, 4), 0x35305c, 0, -10, 0); k.S(box(5.2, 1.2, 5.2), 0x4a4478, 0, -13, 0); k.S(box(2.6, 8, 2.6), 0x35305c, 0, -23.5, 0); k.S(cone(2, 7, 4), 0x4a4478, 0, -31, 0, PI, PI / 4, 0);
    for (i = 0; i < 26; i++) { var face = i % 4, off = (Math.floor(r() * 4) - 1.5) * 0.85, yy = -1.5 - r() * 17; k.G(box(face % 2 ? 0.06 : 0.38, 0.55, face % 2 ? 0.38 : 0.06), r() > 0.7 ? PINK : (r() > 0.5 ? GOLD : BLUE), face === 1 ? 2.02 : (face === 3 ? -2.02 : off), yy, face === 0 ? 2.02 : (face === 2 ? -2.02 : off)); }
    k.G(oct(0.7), WHITE, 0, -35.5, 0, 0, 0, 0, 0.6, 1.8, 0.6);
    var cg = k.geos(), NC = 74, city = ['stone', 'glow'].map(function (n) { return inst(cg[n], mats[n], NC); });
    for (i = 0; i < NC; i++) { var cx = (r() - 0.5) * 130, cs = 0.5 + r() * 1.1; place(city, i, cx, 78 + r() * 18 + Math.abs(cx) * 0.1, -(70 + r() * 165), 0, r() * 6, (r() - 0.5) * 0.12, cs, cs * (0.7 + r() * 0.8), cs); }

    // ---- 멀리 선 초거대 거상 · 하늘의 고리 ----
    k = new Kit(r);
    [[-66, -128, 0], [68, -176, 1], [-72, -226, 0], [74, -108, 1]].forEach(function (p) { var sd = p[0] < 0 ? -1 : 1; titan(k, 96, p[2] ? 0x38214a : 0x6a6692, p[2] ? LAVA : BLUE, p[0], -46, p[1], -sd * (PI / 2 - 0.35)); k.S(box(30, 40, 30), p[2] ? 0x281834 : 0x4a4670, p[0], -70, p[1]); });
    mesh(k);
    this.skyRings = []; var cm = this.cm = LD.cometMat(0xb9a0ff, 1.5), cm2 = this.cm2 = LD.cometMat(0xff9ad8, 1.3);
    [[112, 52, 0.5, 0], [160, 70, -0.35, 1], [214, 60, 0.25, 0], [236, 96, -0.6, 1]].forEach(function (d, n) {
      var hold = new THREE.Group(); hold.position.set(0, 12, -d[0]); hold.rotation.set(d[2] * 0.5, d[2], 0); g.add(hold);
      var o = new THREE.Group(); hold.add(o);
      [0, 3.6].forEach(function (dr, j2) { var tm = new THREE.Mesh(new THREE.TorusGeometry(d[1] + dr, 0.32 - j2 * 0.18, 5, 200), (d[3] + j2) % 2 ? cm2 : cm); tm.frustumCulled = false; o.add(tm); });
      var kk = new Kit(r); for (var j = 0; j < 20; j++) { var an = j / 20 * PI * 2; kk.M(box(3.6, 1.1, 1.1), Math.cos(an) * (d[1] + 1.8), Math.sin(an) * (d[1] + 1.8), 0, 0, 0, an); kk.G(oct(0.9), j % 2 ? WHITE : GOLD, Math.cos(an + 0.15) * (d[1] + 6.5), Math.sin(an + 0.15) * (d[1] + 6.5), 0, 0, 0, an - PI / 2, 0.6, 2, 0.6); }
      mesh(kk, o); o.userData.sp = (n % 2 ? -1 : 1) * (0.07 + 0.02 * n); this.skyRings.push(o);
    }, this);

    // ---- 왼쪽의 빛 폭포 · 오른쪽의 용암 폭포 ----
    var fu = this.fu = { uTime: { value: 0 }, uOn: { value: 1 } };
    var fallM = new THREE.ShaderMaterial({ uniforms: fu, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
      vertexShader: 'attribute vec3 aCol; varying vec3 vC; varying vec2 vUv; varying float vD; varying float vS; void main() { vUv = uv; vC = aCol; vS = instanceMatrix[3].z; vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: [IL.GLSL_NOISE, 'uniform float uTime; uniform float uOn; varying vec3 vC; varying vec2 vUv; varying float vD; varying float vS;', 'void main() {',
        '  float n = iln(vec3(vUv.x * 14.0, vUv.y * 5.0 + uTime * 1.7, vS)), n2 = iln(vec3(vUv.x * 34.0, vUv.y * 13.0 + uTime * 3.1, vS + 5.0));',
        '  float e = smoothstep(0.0, 0.24, vUv.x) * smoothstep(1.0, 0.76, vUv.x), v = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.8, vUv.y);',
        '  gl_FragColor = vec4(vC * (0.12 + pow(n * n2, 1.5) * 2.4) * e * v * exp(-vD / 190.0) * uOn, 1.0);', '}'].join('\n') });
    var NF = 14, fg = new THREE.PlaneGeometry(1, 1), falls = inst(fg, fallM, NF), fc = new Float32Array(NF * 3);
    for (i = 0; i < NF; i++) { var sd = i % 2 ? 1 : -1; place([falls], i, sd * (34 + r() * 14), -6 + r() * 12, -(72 + i * 12.5), 0, -sd * (PI / 2 - 0.6), 0, 7 + r() * 10, 80 + r() * 40, 1); var c = sd > 0 ? [1.9, 0.42, 0.05] : (i % 4 ? [0.35, 0.7, 2.0] : [1.2, 0.45, 1.9]); fc[i * 3] = c[0]; fc[i * 3 + 1] = c[1]; fc[i * 3 + 2] = c[2]; }
    fg.setAttribute('aCol', new THREE.InstancedBufferAttribute(fc, 3));

    // ---- 심연의 마법진 ----
    this.abyss = []; var circM = new THREE.MeshBasicMaterial({ map: LD.circleTex(), color: col(0x9a6cff, 1.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    var circG = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2);
    [[92, -46, 66], [134, -62, 96], [176, -50, 74], [220, -66, 104]].forEach(function (d, n) { var o = new THREE.Mesh(circG, circM); o.position.set((n % 2 ? 1 : -1) * 6, d[1], -d[0]); o.scale.setScalar(d[2]); o.userData.sp = (n % 2 ? -1 : 1) * 0.12; g.add(o); this.abyss.push(o); spr(g, LD.PAL.violet, 1, 0.14, d[2] * 0.9, o.position.x, d[1] - 2, -d[0]); }, this);

    // ---- 머리 위를 흐르는 오로라 ----
    var au = this.au = { uTime: { value: 0 }, uOn: { value: 1 } };
    var aurM = new THREE.ShaderMaterial({ uniforms: au, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
      vertexShader: 'uniform float uTime; varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec3 p = position; p.x += 7.0 * sin(p.z * 0.045 + uTime * 0.5); p.y += 4.0 * sin(p.z * 0.07 - uTime * 0.7 + p.x * 0.2); vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: [IL.GLSL_NOISE, 'uniform float uTime; uniform float uOn; varying vec2 vUv; varying vec3 vW;', 'void main() {',
        '  float n = ilfbm(vec3(vW.x * 0.16, vW.z * 0.035 + uTime * 0.25, 2.0)), e = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x) * smoothstep(0.0, 0.15, vUv.y) * smoothstep(1.0, 0.85, vUv.y);',
        '  gl_FragColor = vec4(mix(vec3(0.9, 0.3, 1.5), vec3(0.2, 0.7, 1.7), n) * n * n * e * 1.15 * uOn, 1.0);', '}'].join('\n') });
    var ag = new THREE.PlaneGeometry(16, 180, 6, 90).rotateX(-PI / 2);
    [[-22, 44, 0.35], [18, 52, -0.3], [0, 62, 0.08]].forEach(function (d) { var o = new THREE.Mesh(ag, aurM); o.position.set(d[0], d[1], -152); o.rotation.z = d[2]; o.frustumCulled = false; g.add(o); });

    // ---- 스쳐 지나가는 빛줄기 (속도감) ----
    var su = this.su = { uTime: { value: 0 }, uOn: { value: 0 } };
    var NS = Math.floor(240 * q.part), sg = new THREE.BoxGeometry(0.035, 0.035, 1), sa = new Float32Array(NS * 4), sc = new Float32Array(NS * 3);
    for (i = 0; i < NS; i++) { a = r() * PI * 2; var rad = 6 + r() * 11; sa[i * 4] = Math.cos(a) * rad; sa[i * 4 + 1] = AY + Math.sin(a) * rad; sa[i * 4 + 2] = r() * 150; sa[i * 4 + 3] = 0.8 + r() * r() * 5; var c2 = [VIOLET, PINK, BLUE, WHITE][i % 4]; sc[i * 3] = c2[0] * 0.55; sc[i * 3 + 1] = c2[1] * 0.55; sc[i * 3 + 2] = c2[2] * 0.55; }
    sg.setAttribute('aS', new THREE.InstancedBufferAttribute(sa, 4)); sg.setAttribute('aC', new THREE.InstancedBufferAttribute(sc, 3));
    var streaks = new THREE.InstancedMesh(sg, new THREE.ShaderMaterial({ uniforms: su, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      vertexShader: 'attribute vec4 aS; attribute vec3 aC; uniform float uTime; uniform float uOn; varying vec3 vC; void main() { float z = 15.0 - mod(aS.z - uTime * 26.0, 150.0); vec3 p = vec3(position.x + aS.x, position.y + aS.y, position.z * aS.w + cameraPosition.z + z); vC = aC * uOn * smoothstep(-135.0, -90.0, z) * smoothstep(15.0, 2.0, z) * (1.0 - abs(position.z) * 1.2); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }',
      fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }' }), NS);
    streaks.frustumCulled = false; g.add(streaks); this.streaks = streaks;

    // ---- 오류의 조각 (거대한 디지털 노이즈 판) · 천장의 별 ----
    var np = [];
    for (i = 0; i < 12; i++) { var sd3 = i % 2 ? 1 : -1; np.push(IL.xf(new THREE.PlaneGeometry(6 + r() * 7, 4 + r() * 6), sd3 * (29 + r() * 12), -2 + r() * 26, -(92 + i * 12.5), 0, -sd3 * (0.7 + r() * 0.6), 0)); }
    var noise = new THREE.Mesh(IL.merge(np), noiseM); g.add(noise);
    var stars = this.stars = new IL.StarField(Math.floor(750 * q.part), { seed: 77, size: 1.1, color: col(0xe8dcff, 1.5), place: function (n, rr, o) { o[0] = (rr() - 0.5) * 90; o[1] = 16 + rr() * 38; o[2] = -(60 + rr() * 185); o[3] = -10; } });
    g.add(stars.points);

    // ---- 출구의 빛의 문 (s 255) ----
    var exit = this.exit = new THREE.Group(); exit.position.set(0, 6, -253); g.add(exit); k = new Kit(r);
    k.M(tor(15, 1.1, 10, 96), 0, 0, 0); k.A(tor(16.8, 0.35, 6, 128), 0, 0, 0.4); k.G(tor(13.7, 0.2, 5, 128), WHITE, 0, 0, 0); k.G(tor(15, 0.16, 5, 128), PINK, 0, 0, 1.2);
    for (i = 0; i < 20; i++) { a = i / 20 * PI * 2; var ln = i % 2 ? 5 : 11; k.M(cone(0.8, ln, 4), Math.cos(a) * (16.8 + ln / 2), Math.sin(a) * (16.8 + ln / 2), 0, 0, 0, a - PI / 2, 1, 1, 0.45); k.G(oct(0.4), i % 4 ? VIOLET : GOLD, Math.cos(a) * 15, Math.sin(a) * 15, 1.5); }
    mesh(k, exit); this.exitGlow = spr(exit, 0xcab0ff, 1.2, 0.3, 30, 0, 0, -1);
    this._m = M4; this._q = Q; this._e = E; this._p = pv; this._s = sv; this._z = new V3(0, 0, 1);
  };

  LD.Passage.prototype.update = function (S) {
    var t = S.t, wt = S.wt, ps = -S.pp.z, cz = S.camera.position.z, i, k, b, o, M4 = this._m, Q = this._q, E = this._e, p = this._p, s = this._s;
    var falling = t >= 57.6;
    // 칸: 보이는 것만 · 박자마다 회전 · 지나온 칸은 아래로 무너진다
    for (i = 0; i < this.bays.length; i++) {
      b = this.bays[i]; var dz = -b.s - cz, drop = falling ? sat((ps - b.s - 22) / 55) : 0;
      b.g.visible = dz > -230 && dz < 110 && drop < 1; if (!b.g.visible) continue;
      var rot = b.rot ? (PI / 2) * LD.segRot(16 + b.i - 3, t) * b.dir : 0;
      b.g.rotation.set(-drop * drop * 1.1, 0, rot + (b.ring ? wt * 0.12 * b.dir : 0) + drop * 0.5 * b.dir); b.g.position.y = AY - 75 * drop * drop;
      if (b.band) b.band.u.uTime.value = wt;
    }
    this.gate.visible = ps < 170; var gd = falling ? sat((ps - 66 - 24) / 55) : 0; this.gate.position.set(0, -90 * gd * gd, -66); this.gate.rotation.x = -gd * 0.5; this.seal.rotation.z = wt * 0.35;
    // 다리
    for (i = 0; i < this.slabS.length; i++) {
      o = this.slabS[i]; k = falling && o.s < 244 ? sat((ps - o.s - 6) / 15) : 0;
      p.set(o.ax * 3 * k, -34 * k * k, -o.s); Q.setFromEuler(E.set(o.ax * 2.4 * k, o.ay * 0.8 * k, o.ay * 2.6 * k)); s.set(1, 1, 1); M4.compose(p, Q, s);
      this.slabs[0].setMatrixAt(i, M4); this.slabs[1].setMatrixAt(i, M4); this.slabs[2].setMatrixAt(i, M4);
    }
    this.slabs.forEach(function (m) { m.instanceMatrix.needsUpdate = true; });
    this.pu.uTime.value = wt; this.pu.uCol.value = falling ? Math.min(ps - 11, 243) : -1e3;
    // 떠 있는 섬
    for (i = 0; i < this.islD.length; i++) { o = this.islD[i]; p.set(o.x, o.y + 2.2 * Math.sin(wt * 0.5 + o.ph), o.z); Q.setFromEuler(E.set(0, o.ry + wt * 0.05, 0.04 * Math.sin(wt * 0.4 + o.ph))); s.setScalar(o.s); M4.compose(p, Q, s); this.isl[0].setMatrixAt(i, M4); this.isl[1].setMatrixAt(i, M4); this.isl[2].setMatrixAt(i, M4); }
    this.isl.forEach(function (m) { m.instanceMatrix.needsUpdate = true; });
    for (i = 0; i < this.skyRings.length; i++) { o = this.skyRings[i]; o.rotation.z = wt * o.userData.sp; }
    this.cm.uniforms.uTime.value = wt * 0.18; this.cm2.uniforms.uTime.value = wt * 0.13;
    for (i = 0; i < this.abyss.length; i++) { o = this.abyss[i]; o.rotation.y = wt * o.userData.sp; }
    this.fu.uTime.value = wt; this.au.uTime.value = wt; this.stars.u.uTime.value = wt;
    this.su.uTime.value = wt; this.su.uOn.value = ss(56, 58, t) * (1 - ss(83.5, 86.5, t)); this.streaks.visible = this.su.uOn.value > 0.001;
    this.exitGlow.material.opacity = 0.3 * ss(6, 40, cz + 253);
  };
})(window);
