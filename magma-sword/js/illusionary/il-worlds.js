/*
 * il-worlds.js — FOUR WORLDS 가운데 셋: SUNKEN RUINS · FORGOTTEN FOREST · LOST CITY
 * ------------------------------------------------------------------
 * 각 세계는 실제 3D 공간이다 (그림을 바꿔 끼우는 것이 아니다). 한 번에 한 세계만 보인다.
 *   new IL.Ruins() / IL.Forest() / IL.City()  →  { group, fog: [색, 밀도], update(S) }
 *   S = { t, lt(그 세계 안의 시각), camera, rig: { hemi, dir, pl[] } }
 * 카메라 경로(il-camera.js)와 맞물리는 자리 값은 IL.RUINS · IL.FOREST · IL.CITY 에 둔다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, IL = global.IL, V3 = THREE.Vector3, PI = Math.PI, ss = IL.ss, col = IL.col, SH = IL.shared;
  var FOG_PARS = IL.FOG_PARS, FOG_F = IL.FOG_F;

  // ==================================================================
  // WORLD 01 — SUNKEN RUINS: 가라앉은 고대 유적. 거대한 생물의 갈비뼈가 굴을 이루고, 그 사이를 지난다.
  // ==================================================================
  IL.RUINS = {
    path: [[10, 20, 78], [5, 11, 58], [0.5, 6, 42], [-3.2, 4.2, 24], [3.4, 6.5, 6], [-3.0, 3.4, -12], [2.6, 5.5, -30], [0, 5, -46], [0, 9, -62], [-2, 14, -84], [-8, 20, -110]],
    obelisks: [[3.6, 24], [-3.7, 6], [3.7, -12], [-3.7, -30]]
  };
  IL.Ruins = function () {
    var grp = this.group = new THREE.Group(); grp.name = 'ruins';
    var r = IL.rng(1201), noise = IL.noiseTex(), i, k, z;
    this.fog = [0x031a33, 0.024];
    var stone = new THREE.MeshStandardMaterial({ color: col(0x56708a), roughness: 0.92, metalness: 0.04, map: noise, flatShading: true });
    var bone = new THREE.MeshStandardMaterial({ color: col(0xc4d2de), roughness: 0.72, metalness: 0, map: noise });
    var sand = new THREE.MeshStandardMaterial({ color: col(0x3a556e), roughness: 1, metalness: 0, map: noise });
    var glowLine = new THREE.MeshBasicMaterial({ color: col(IL.PAL.blue, 1.7), fog: true });

    // 바닥: 모래 언덕
    var fl = new THREE.PlaneGeometry(520, 520, 64, 64); fl.rotateX(-PI / 2);
    var fp = fl.attributes.position, fu = fl.attributes.uv;
    for (i = 0; i < fp.count; i++) {
      var fx = fp.getX(i), fz = fp.getZ(i), flat = ss(8, 30, Math.abs(fx));
      fp.setY(i, -0.4 + flat * (2.4 * Math.sin(fx * 0.045 + 1.3) * Math.cos(fz * 0.038) + 0.9 * Math.sin(fx * 0.13 + fz * 0.09)) + 0.25 * Math.sin(fx * 0.5) * Math.sin(fz * 0.43));
      fu.setXY(i, fu.getX(i) * 26, fu.getY(i) * 26);
    }
    fl.computeVertexNormals(); grp.add(new THREE.Mesh(fl, sand));

    // 갈비뼈: 등뼈에서 양옆으로 굽어 내려와 모래에 박힌다
    var bones = [];
    function rib(side, z0, sc, lean) {
      var pts = [new V3(0.7 * side, 13.3, 0), new V3(5.6 * side, 13.9, lean * 0.3), new V3(9.8 * side, 10, lean), new V3(10.6 * side, 4.8, lean * 1.4), new V3(8.6 * side, 0.4, lean * 1.7), new V3(6.6 * side, -3, lean * 1.8)];
      var curve = new THREE.CatmullRomCurve3(pts), seg = 22, rs = 7, g = new THREE.TubeGeometry(curve, seg, 0.7, rs, false), p = g.attributes.position, c = new V3();
      for (var a = 0; a <= seg; a++) {          // 끝으로 갈수록 가늘어진다
        curve.getPointAt(a / seg, c); var kk = 1.15 - 0.72 * (a / seg);
        for (var b = 0; b <= rs; b++) { var q = a * (rs + 1) + b; p.setXYZ(q, c.x + (p.getX(q) - c.x) * kk, c.y + (p.getY(q) - c.y) * kk, c.z + (p.getZ(q) - c.z) * kk); }
      }
      g.computeVertexNormals();
      return IL.xf(g, 0, (sc - 1) * 3, z0, 0, 0, 0, sc, sc, 1);
    }
    var NR = 13;
    for (k = 0; k < NR; k++) {
      z = 43 - k * 7.2; var sc = 0.78 + 0.26 * Math.sin(PI * k / (NR - 1));
      if (k !== 4) bones.push(rib(1, z, sc, -1.6 + r()));
      if (k !== 9) bones.push(rib(-1, z, sc, -1.6 + r()));
    }
    for (z = 47; z > -47; z -= 3.3) {          // 등뼈: 척추 마디 + 위로 솟은 가시 + 옆 돌기
      var vs = 0.8 + 0.3 * Math.sin(PI * (47 - z) / 94);
      bones.push(IL.xf(new THREE.CylinderGeometry(1.15 * vs, 1.15 * vs, 2.5, 8), 0, 13.6, z, PI / 2, 0, 0));
      bones.push(IL.xf(new THREE.ConeGeometry(0.55 * vs, 4.2 * vs, 5), 0, 13.6 + 2.6 * vs, z, -0.35, 0, 0));
      bones.push(IL.xf(new THREE.ConeGeometry(0.4 * vs, 2.6, 5), 1.7 * vs, 13.9, z, 0, 0, -1.2));
      bones.push(IL.xf(new THREE.ConeGeometry(0.4 * vs, 2.6, 5), -1.7 * vs, 13.9, z, 0, 0, 1.2));
    }
    [[-26, 3.5, 30, 0.5, 0.3, 22], [30, 6, -8, -0.4, 0.5, 30], [-34, 4, -44, 1.1, 0.22, 26], [24, 2.2, 52, 0.2, 0.1, 18]].forEach(function (d) {      // 흩어진 큰 뼈
      bones.push(IL.xf(new THREE.CylinderGeometry(1.1, 1.1, d[5], 8), d[0], d[1], d[2], PI / 2 + d[4], d[3], 0));
      var ex = Math.sin(d[3]) * Math.cos(d[4]) * d[5] / 2, ez = Math.cos(d[3]) * Math.cos(d[4]) * d[5] / 2, ey = -Math.sin(d[4]) * d[5] / 2;
      bones.push(IL.xf(new THREE.SphereGeometry(2.1, 8, 6), d[0] + ex, d[1] - ey, d[2] + ez)); bones.push(IL.xf(new THREE.SphereGeometry(2.1, 8, 6), d[0] - ex, d[1] + ey, d[2] - ez));
    });
    grp.add(new THREE.Mesh(IL.merge(bones), bone));

    // 유적: 기둥 열 · 들보 · 오벨리스크 · 문 · 계단 · 무너진 돌
    var st = [], glyphs = new IL.GlyphField(900, 'rune', { gain: 1.5 }), BL = col(IL.PAL.blue, 1.2), SK = col(IL.PAL.sky, 1.1), gi = 0, lines = [];
    function glyphCol(x, y0, zz, ry, n, size, c) { for (var j = 0; j < n; j++) glyphs.add(new V3(x, y0 + j * size * 1.15, zz), IL.QY(ry), size, gi++ * 7 + 3, r(), c); }
    function column(x, zz, rad, h, broken) {
      st.push(IL.xf(new THREE.CylinderGeometry(rad, rad * 1.12, h, 10), x, h / 2 - 0.5, zz, broken ? (r() - 0.5) * 0.12 : 0, r() * 3, 0));
      st.push(IL.xf(IL.box(rad * 2.9, 1, rad * 2.9), x, 0, zz));
      if (!broken) st.push(IL.xf(IL.box(rad * 2.8, 1.2, rad * 2.8), x, h, zz));
      lines.push(IL.xf(new THREE.TorusGeometry(rad * 1.08, 0.07, 5, 20), x, Math.min(h - 2, 7), zz, PI / 2, 0, 0));
      glyphCol(x - Math.sign(x) * (rad + 0.06), 1.6, zz, x > 0 ? -PI / 2 : PI / 2, 4, 0.9, r() > 0.5 ? BL : SK);
    }
    var prev = { '-1': null, '1': null };
    for (k = 0; k < 11; k++) [-1, 1].forEach(function (s) {
      var zz = 56 - k * 11.4, br = r() < 0.3, h = br ? 5 + r() * 8 : 17 + r() * 4;
      column(s * 15.5, zz, 1.3, h, br);
      if (!br && prev[s] && r() > 0.25) st.push(IL.xf(IL.box(3.2, 1.7, 12.6), s * 15.5, Math.min(h, prev[s]) + 1.4, zz + 5.7));
      prev[s] = br ? null : h;
      if (k % 2 === 0) column(s * (28 + r() * 4), zz - 4, 1.9, br ? 22 : 9 + r() * 18, !br && r() < 0.5);
    });
    IL.RUINS.obelisks.forEach(function (o, n) {
      var g = new THREE.CylinderGeometry(0.34, 0.85, 9.5, 4); st.push(IL.xf(g, o[0], 4.3, o[1], 0, PI / 4, 0)); st.push(IL.xf(IL.box(2.2, 0.7, 2.2), o[0], -0.1, o[1]));
      for (var f = 0; f < 4; f++) { var a = f * PI / 2; glyphCol(o[0] + Math.sin(a) * 0.62, 1.0, o[1] + Math.cos(a) * 0.62, a, 6, 0.62, n % 2 ? BL : SK); }
      lines.push(IL.xf(new THREE.TorusGeometry(1.7, 0.06, 5, 28), o[0], 0.32, o[1], PI / 2, 0, 0));
    });
    [-1, 1].forEach(function (s) {            // 굴 끝의 문
      st.push(IL.xf(IL.box(6, 30, 6), s * 9.6, 14.5, -62));
      for (var c = 0; c < 2; c++) glyphCol(s * 9.6 - 1.2 + c * 2.4, 3, -58.9, 0, 12, 1.5, c ? BL : SK);
    });
    st.push(IL.xf(IL.box(26, 5, 6.6), 0, 32, -62)); st.push(IL.xf(new THREE.TorusGeometry(7, 1.2, 6, 20), 0, 42.5, -62));
    for (k = 0; k < 5; k++) st.push(IL.xf(IL.box(13.6 - k * 0.2, 0.7, 2.2), 0, 0.1 + k * 0.6, -50 - k * 2.2));
    for (k = 0; k < 46; k++) { var bx = (r() - 0.5) * 170, bz = (r() - 0.5) * 240; if (Math.abs(bx) < 14) continue; var bs = 1 + r() * 3.4; st.push(IL.xf(IL.box(bs * (1 + r()), bs, bs * (1 + r())), bx, bs * 0.25, bz, r() * 0.4, r() * 3, r() * 0.4)); }
    [[-58, 20], [62, -20], [-70, -70], [54, 60], [0, -150], [-30, -130], [40, -120]].forEach(function (d) { var h = 46 + r() * 50; st.push(IL.xf(IL.box(12 + r() * 10, h, 12 + r() * 10), d[0], h / 2 - 4, d[1], (r() - 0.5) * 0.3, r() * 3, (r() - 0.5) * 0.3)); });      // 멀리 선 거석
    for (k = 0; k < 16; k++) {            // 문 너머: 부러진 큰 기둥들이 줄지어 선 길
      var pz = -74 - k * 6.5, px = (k % 2 ? -1 : 1) * (9 + r() * 20), ph = 14 + r() * 34;
      column(px, pz, 2.2 + r() * 1.4, ph, r() < 0.5);
    }
    grp.add(new THREE.Mesh(IL.merge(st), stone));
    // 바닥의 고대 문양: 굴 한가운데의 겹고리와 글자 띠
    [[0, 6], [0, -30]].forEach(function (d, n) {
      [3.2, 5.4, 5.9].forEach(function (rad) { lines.push(IL.xf(new THREE.TorusGeometry(rad, 0.05, 5, 56), d[0], 0.02, d[1], PI / 2, 0, 0)); });
      for (var j = 0; j < 22; j++) { var a = j / 22 * PI * 2; glyphs.add(new V3(d[0] + Math.cos(a) * 4.3, 0.06, d[1] + Math.sin(a) * 4.3), IL.QFLAT.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), -a - PI / 2)), 0.78, gi++ * 5, r(), n ? BL : SK); }
    });
    grp.add(new THREE.Mesh(IL.merge(lines), glowLine)); grp.add(glyphs.finish()); this.glyphs = glyphs;

    // 수면에서 내려오는 빛기둥
    var rayU = this.rayU = { uTime: { value: 0 }, uOpacity: { value: 0.5 } }, rays = [];
    var rayMat = new THREE.ShaderMaterial({
      uniforms: rayU, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec2 vUv; void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: [
        'uniform float uTime; uniform float uOpacity; varying vec3 vN; varying vec3 vV; varying vec2 vUv;',
        'void main() {',
        '  float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);',
        '  float st = 0.55 + 0.45 * sin(vUv.x * 50.0 + sin(uTime * 0.7 + vUv.x * 9.0) * 2.5);',
        '  float a = f * st * smoothstep(0.0, 0.3, vUv.y) * (0.2 + 0.8 * vUv.y);',
        '  gl_FragColor = vec4(vec3(0.16, 0.42, 1.0) * a * uOpacity, 1.0);',
        '}'].join('\n')
    });
    [[-4, 30], [5, 12], [-6, -6], [4, -24], [0, -44], [-22, 8], [24, -30], [-28, -52], [20, 44], [0, -70]].forEach(function (d) {
      rays.push(IL.xf(new THREE.CylinderGeometry(0.9, 5 + r() * 3, 52, 18, 1, true), d[0], 25, d[1], (r() - 0.5) * 0.22, 0, 0.1 + (r() - 0.5) * 0.2));
    });
    var rm = new THREE.Mesh(IL.merge(rays), rayMat); rm.renderOrder = 4; grp.add(rm);

    this.dust = new IL.Dust(Math.floor(2600 * IL.q.part), 70, { size: 0.11, color: col(0xbfe0ff, 1.3), drift: [0.15, 0.35, 0], seed: 3 });
    grp.add(this.dust.points);
    this.fill = new V3();
  };
  IL.Ruins.prototype.update = function (S) {
    var lt = S.lt, rig = S.rig, c = S.camera.position;
    this.rayU.uTime.value = lt; this.rayU.uOpacity.value = 0.2;
    this.glyphs.u.uTime.value = lt;
    this.dust.u.uTime.value = lt; this.dust.u.uCam.value.copy(c); this.dust.u.uOpacity.value = 0.9;
    rig.hemi.color.copy(col(0x9cc4e8)); rig.hemi.groundColor.copy(col(0x06182c)); rig.hemi.intensity = 0.6;
    rig.dir.color.copy(col(0xe4f0ff)); rig.dir.intensity = 1.0; rig.dir.position.set(-20, 80, 30);
    rig.pl[0].color.copy(col(IL.PAL.sky)); rig.pl[0].position.set(c.x, c.y + 2, c.z - 14); rig.pl[0].intensity = 0.7; rig.pl[0].distance = 46;
    rig.pl[1].color.copy(col(IL.PAL.sky)); rig.pl[1].position.set(0, 12, -58); rig.pl[1].intensity = 1.2; rig.pl[1].distance = 70;
    rig.pl[2].intensity = 0;
  };

  // ==================================================================
  // WORLD 02 — FORGOTTEN FOREST: 흐린 하늘 아래의 짙은 침엽수림. 풀이 무성한 오솔길을 낮게 난다.
  // ==================================================================
  var FOREST = IL.FOREST = {
    pathX: function (z) { return 7 * Math.sin(z * 0.045) + 3 * Math.sin(z * 0.11 + 1.3); },
    h: function (x, z) {
      var d = Math.abs(x - FOREST.pathX(z)), f = ss(1.5, 15, d);
      return f * (1.9 * Math.sin(x * 0.031 + 1.1) * Math.cos(z * 0.027) + 0.7 * Math.sin(x * 0.09 + z * 0.07)) + 0.12 * Math.sin(x * 0.4) * Math.sin(z * 0.37) * ss(0.6, 3, d);
    },
    CLEAR: [-78, -24, 11]            // 솟구치는 자리: z 구간과 길에서의 거리 — 이 안에는 나무를 심지 않는다
  };
  function treeGeo(r) {              // 가지가 처진 가문비나무 한 그루 (높이 1)
    var parts = [], N = 10, i, j;
    parts.push(IL.paint(IL.xf(new THREE.CylinderGeometry(0.008, 0.026, 0.62, 6), 0, 0.31, 0), 0x241a12, 0.3, r));
    for (i = 0; i < N; i++) {
      var f = i / (N - 1), y0 = 0.15 + f * 0.73, rad = 0.15 * Math.pow(1 - f, 0.82) + 0.014, h = 0.22 * (1 - 0.55 * f), seg = 11;
      var c = new THREE.ConeGeometry(rad, h, seg, 1, true), p = c.attributes.position, jag = [];
      for (j = 0; j < seg; j++) jag.push([0.62 + r() * 0.62, r() * 0.42]); jag.push(jag[0]);
      for (j = 0; j < p.count; j++) if (p.getY(j) < 0) { var q = jag[j % (seg + 1)]; p.setXYZ(j, p.getX(j) * q[0], p.getY(j) - q[1] * h, p.getZ(j) * q[0]); }      // 들쭉날쭉 처진 가지 끝
      IL.xf(c, (r() - 0.5) * 0.012, y0 + h / 2, (r() - 0.5) * 0.012, 0, r() * 6.28, 0);
      c.computeVertexNormals();
      var colr = IL.col(i % 3 ? 0x1d3a26 : 0x274a31), a = new Float32Array(p.count * 3);
      for (j = 0; j < p.count; j++) { var top = p.getY(j) > y0 + h * 0.5 ? 1.25 : 0.55, kk = top * (0.75 + r() * 0.5); a[j * 3] = colr.r * kk; a[j * 3 + 1] = colr.g * kk; a[j * 3 + 2] = colr.b * kk; }
      c.setAttribute('color', new THREE.BufferAttribute(a, 3));
      parts.push(c);
    }
    return IL.merge(parts);
  }
  IL.Forest = function () {
    var grp = this.group = new THREE.Group(); grp.name = 'forest';
    var r = IL.rng(2002), q = IL.q, noise = IL.noiseTex(), i, x, z, m = new THREE.Matrix4(), qt = new THREE.Quaternion(), e = new THREE.Euler(), sc = new V3(), ps = new V3();
    this.fog = [0x5d6a6d, 0.021];

    // 땅: 길은 흙빛, 그 밖은 어두운 풀빛
    var gg = new THREE.PlaneGeometry(380, 380, 150, 150); gg.rotateX(-PI / 2);
    var gp = gg.attributes.position, gu = gg.attributes.uv, gc = new Float32Array(gp.count * 3), soil = col(0x2a2118), turf = col(0x10200f), tmp = new THREE.Color();
    for (i = 0; i < gp.count; i++) {
      x = gp.getX(i); z = gp.getZ(i); gp.setY(i, FOREST.h(x, z));
      var d = Math.abs(x - FOREST.pathX(z)); tmp.copy(soil).lerp(turf, ss(0.5, 2.2, d)).multiplyScalar(0.8 + 0.4 * IL.hash(i * 0.37));
      tmp.toArray(gc, i * 3); gu.setXY(i, gu.getX(i) * 60, gu.getY(i) * 60);
    }
    gg.setAttribute('color', new THREE.BufferAttribute(gc, 3)); gg.computeVertexNormals();
    grp.add(new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, map: noise })));

    // 나무: 길 바로 옆에도 선다 (가장 낮은 가지 아래를 스치며 난다)
    var NT = Math.floor(520 * (0.5 + 0.5 * q.detail)), trees = this.trees = new THREE.InstancedMesh(treeGeo(r), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: true, side: THREE.DoubleSide }), NT), n = 0, guard = 0;
    while (n < NT && guard++ < 20000) {
      z = -170 + r() * 300; var near = r() < 0.4; x = near ? FOREST.pathX(z) + (r() < 0.5 ? -1 : 1) * (4.2 + r() * 15) : -130 + r() * 260;
      var dp = Math.abs(x - FOREST.pathX(z));
      if (dp < 4.2 || (z > FOREST.CLEAR[0] && z < FOREST.CLEAR[1] && dp < FOREST.CLEAR[2])) continue;
      var h = 13 + r() * 15 + (r() < 0.12 ? 8 : 0), wf = 0.85 + r() * 0.5;
      e.set((r() - 0.5) * 0.07, r() * 6.28, (r() - 0.5) * 0.07); qt.setFromEuler(e); sc.set(h * wf, h, h * wf); ps.set(x, FOREST.h(x, z) - 0.4, z);
      trees.setMatrixAt(n++, m.compose(ps, qt, sc));
    }
    trees.count = n; trees.frustumCulled = false; grp.add(trees);

    // 풀: 세 장이 엇갈린 포기를 한 번에 그린다. 바람에 눕는다.
    var bl = [], bw = 0.045;
    [0, 1.05, 2.1].forEach(function (a, bi) {
      var ox = [0, 0.05, -0.04][bi], oz = [0, 0.04, 0.05][bi], lean = [0.12, -0.1, 0.06][bi], pts = [[-bw, 0], [bw, 0], [-bw * 0.6 + lean * 0.4, 0.55], [bw * 0.6 + lean * 0.4, 0.55], [lean, 1]];
      [[0, 1, 2], [1, 3, 2], [2, 3, 4]].forEach(function (t) { t.forEach(function (vi) { var p = pts[vi]; bl.push(ox + Math.cos(a) * p[0], p[1], oz + Math.sin(a) * p[0]); }); });
    });
    var NG = Math.floor(40000 * q.detail), off = new Float32Array(NG * 4), par = new Float32Array(NG * 3);
    for (i = 0; i < NG; i++) {
      z = -72 + r() * 170; var side = r() < 0.5 ? -1 : 1, dd = 0.65 + Math.pow(r(), 1.7) * 24; x = FOREST.pathX(z) + side * dd;
      off[i * 4] = x; off[i * 4 + 1] = FOREST.h(x, z) - 0.02; off[i * 4 + 2] = z; off[i * 4 + 3] = r() * 6.28;
      par[i * 3] = (0.32 + r() * 0.62) * (dd < 1.4 ? 0.55 : 1); par[i * 3 + 1] = r(); par[i * 3 + 2] = r() * 6.28;
    }
    var ig = new THREE.InstancedBufferGeometry(); ig.setAttribute('position', new THREE.Float32BufferAttribute(bl, 3));
    ig.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4)); ig.setAttribute('aPar', new THREE.InstancedBufferAttribute(par, 3)); ig.instanceCount = NG;
    this.grassU = { uTime: { value: 0 }, uFogC: SH.uFogC, uFogD: SH.uFogD };
    this.grass = new THREE.Mesh(ig, new THREE.ShaderMaterial({
      uniforms: this.grassU, side: THREE.DoubleSide,
      vertexShader: [
        'attribute vec4 aOff; attribute vec3 aPar; uniform float uTime; varying float vH; varying float vTint; varying float vFogZ;',
        'void main() {',
        '  float c = cos(aOff.w), s = sin(aOff.w); vec3 p = position; p.xz = vec2(c * p.x - s * p.z, s * p.x + c * p.z);',
        '  p.y *= aPar.x; p.xz *= 0.7 + 0.5 * aPar.x;',
        '  vec3 w = p + aOff.xyz; float b = position.y * position.y * aPar.x;',
        '  w.x += b * (0.2 * sin(uTime * 1.9 + w.x * 0.33 + aPar.z) + 0.12);',
        '  w.z += b * 0.14 * cos(uTime * 1.4 + w.z * 0.41 + aPar.z);',
        '  vH = position.y; vTint = aPar.y;',
        '  vec4 mv = viewMatrix * vec4(w, 1.0); vFogZ = -mv.z; gl_Position = projectionMatrix * mv;',
        '}'].join('\n'),
      fragmentShader: [
        FOG_PARS + 'varying float vH; varying float vTint;',
        'void main() {',
        '  vec3 col = mix(vec3(0.004, 0.012, 0.005), vec3(0.035, 0.115, 0.022) * (0.55 + 0.9 * vTint), vH * vH);',
        '  ' + FOG_F + ' gl_FragColor = vec4(mix(col, uFogC, fogF), 1.0);',
        '}'].join('\n')
    }));
    this.grass.frustumCulled = false; this.grass.userData.full = NG; grp.add(this.grass);

    // 바위 · 쓰러진 나무
    var rocks = [];
    for (i = 0; i < 70; i++) { z = -150 + r() * 260; x = FOREST.pathX(z) + (r() < 0.5 ? -1 : 1) * (2.6 + r() * 40); var rs = 0.4 + r() * r() * 2.6; rocks.push(IL.xf(new THREE.IcosahedronGeometry(1, 0), x, FOREST.h(x, z) + rs * 0.2, z, r() * 3, r() * 3, r() * 3, rs * (1 + r() * 0.6), rs * (0.5 + r() * 0.4), rs)); }
    for (i = 0; i < 9; i++) { z = -60 + i * 17 + r() * 8; x = FOREST.pathX(z) + (i % 2 ? -1 : 1) * (4.5 + r() * 8); rocks.push(IL.xf(new THREE.CylinderGeometry(0.34, 0.42, 9 + r() * 6, 7), x, FOREST.h(x, z) + 0.3, z, PI / 2 + (r() - 0.5) * 0.2, r() * 3, 0)); }
    grp.add(new THREE.Mesh(IL.merge(rocks), new THREE.MeshStandardMaterial({ color: col(0x1b1f1d), roughness: 1, metalness: 0, map: noise, flatShading: true })));

    // 흐린 하늘 (카메라를 따라다니는 반구)
    this.skyU = { uTime: { value: 0 }, uFogC: SH.uFogC, uBright: { value: 1 } };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 24, 14), new THREE.ShaderMaterial({
      uniforms: this.skyU, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform float uTime; uniform vec3 uFogC; uniform float uBright; varying vec3 vD;', IL.GLSL_NOISE,
        'void main() {',
        '  vec3 d = normalize(vD); vec2 uv = d.xz / (abs(d.y) + 0.22);',
        '  float n = ilfbm(vec3(uv * 1.3 + uTime * 0.012, 3.0)) * 0.7 + ilfbm(vec3(uv * 3.7 - uTime * 0.02, 9.0)) * 0.3;',
        '  vec3 cloud = mix(vec3(0.13, 0.15, 0.165), vec3(0.62, 0.68, 0.72), smoothstep(0.3, 0.72, n));',
        '  gl_FragColor = vec4(mix(uFogC, cloud * uBright, smoothstep(0.0, 0.3, d.y)), 1.0);',
        '}'].join('\n')
    }));
    this.sky.renderOrder = -1; this.sky.frustumCulled = false; grp.add(this.sky);

    // 나무 사이에 낮게 깔린 안개 덩이
    this.mist = [];
    for (i = 0; i < 26; i++) {
      z = -80 + r() * 180; x = FOREST.pathX(z) + (r() - 0.5) * 70;
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: IL.glowTex(), color: col(0x8d9a9c), opacity: 0.1, transparent: true, depthWrite: false, fog: false }));
      sp.position.set(x, 2 + r() * 5, z); sp.scale.set(34 + r() * 40, 9 + r() * 9, 1); grp.add(sp); this.mist.push({ s: sp, x: x, ph: r() * 6 });
    }
    this.dust = new IL.Dust(Math.floor(900 * q.part), 46, { size: 0.045, color: col(0xbfc9c4, 0.8), drift: [0.5, 0.05, 0.2], seed: 5 }); grp.add(this.dust.points);
  };
  IL.Forest.prototype.update = function (S) {
    var lt = S.lt, rig = S.rig, c = S.camera.position, i;
    this.grassU.uTime.value = lt; this.skyU.uTime.value = lt; this.sky.position.copy(c); this.skyU.uBright.value = 1 + 2.2 * ss(6.6, 8, lt);          // 솟구치며 하늘이 하얗게 탄다
    for (i = 0; i < this.mist.length; i++) this.mist[i].s.position.x = this.mist[i].x + 3 * Math.sin(lt * 0.3 + this.mist[i].ph);
    this.dust.u.uTime.value = lt; this.dust.u.uCam.value.copy(c); this.dust.u.uOpacity.value = 0.5;
    rig.hemi.color.copy(col(0xb4c0c4)); rig.hemi.groundColor.copy(col(0x34432f)); rig.hemi.intensity = 1.5;
    rig.dir.color.copy(col(0xd3dde0)); rig.dir.intensity = 0.55; rig.dir.position.set(30, 90, -40);
    rig.pl[0].intensity = 0; rig.pl[1].intensity = 0; rig.pl[2].intensity = 0;
  };

  // ==================================================================
  // WORLD 03 — LOST CITY: 버려진 거대 도시. 머리 위에도 도시가 거꾸로 매달려 있다. 간판은 옛 웹 창이다.
  // ==================================================================
  IL.CITY = {
    cam: [[0, [0, 560, 150]], [1.2, [4, 300, 138]], [2.2, [2, 76, 122]], [2.9, [-3, 22, 98]], [3.8, [7, 15, 40]], [4.6, [-6, 19, -20]], [5.2, [0, 16, -64]], [6.0, [0, 15, -150]], [6.9, [0, 18, -250]], [7.5, [0, 22, -298]], [8, [0, 24, -340]]],          // 마지막에 둥근 문을 꿰뚫는다
    portal: [0, 24, -334], ALLEY: [-66, -282, 2.6]            // 골목: z 구간과 벽까지의 거리
  };
  IL.City = function () {
    var grp = this.group = new THREE.Group(); grp.name = 'city';
    var r = IL.rng(3003), q = IL.q, i, gx, gz, m = new THREE.Matrix4(), qt = new THREE.Quaternion(), e = new THREE.Euler(), sc = new V3(), ps = new V3(), CI = IL.CITY;
    this.fog = [0x060d22, 0.0024];
    var B = [], seeds = [], signs = new IL.Windows(80, false), tubes = [], glyphs = new IL.GlyphField(700, 'ascii', { gain: 1.9, cycle: 5 });
    var BL = col(IL.PAL.blue, 1.3), WH = col(0xdfeaff, 1.0);
    function bld(x, y, z, w, h, d, rx, ry, rz) { B.push([x, y, z, w, h, d, rx || 0, ry || 0, rz || 0]); seeds.push(r()); }
    function tube(x, y, z, w, h, d, white) { tubes.push([x, y, z, w, h, d, white ? 1 : 0]); }

    // 큰길 양옆의 건물 (큰길: |x| < 13)
    for (gx = -8; gx <= 8; gx++) for (gz = -17; gz <= 7; gz++) {
      if (gx === 0) continue;
      var w = 24 + r() * 14, d = 24 + r() * 14, cz = gz * 44 + (r() - 0.5) * 6, cx = Math.abs(gx) === 1 ? gx * (14 + w / 2) : gx * 44 + (r() - 0.5) * 6;
      if (cz < CI.ALLEY[0] + 22 && cz > CI.ALLEY[1] - 22 && Math.abs(cx) < 60) continue;          // 골목 자리
      if (cz < CI.ALLEY[1] - 10 && cz > -420 && Math.abs(cx) < 70) continue;                       // 문 앞의 빈터
      var h = 40 + 260 * Math.pow(r(), 2.2) + (r() < 0.08 ? 380 : 0);
      bld(cx, 0, cz, w, h, d);
      if (Math.abs(gx) === 1 && cz > -40) {      // 큰길에 면한 벽: 간판과 네온 줄
        var fx = gx * 13.6, ry = gx > 0 ? -PI / 2 : PI / 2;
        if (r() < 0.75) signs.add(ps.set(fx, 12 + r() * 30, cz + (r() - 0.5) * 8).clone(), IL.QY(ry), 13 + r() * 9, Math.floor(r() * 16), -1, r());
        if (r() < 0.5) signs.add(ps.set(fx, 52 + r() * 50, cz + (r() - 0.5) * 8).clone(), IL.QY(ry), 18 + r() * 14, Math.floor(r() * 16), -1, r());
        tube(gx * 14.1, h / 2, cz - d / 2, 0.5, h, 0.5, r() < 0.3); if (r() < 0.6) tube(gx * 14.1, h / 2, cz + d / 2, 0.5, h, 0.5, false);
        if (r() < 0.5) tube(gx * 14.1, 8 + r() * 60, cz, 0.4, 0.4, d, r() < 0.4);
      }
    }
    // 골목: 아주 높은 두 벽 사이의 좁은 틈
    var az = (CI.ALLEY[0] + CI.ALLEY[1]) / 2, al = CI.ALLEY[0] - CI.ALLEY[1];
    [-1, 1].forEach(function (s) {
      bld(s * (CI.ALLEY[2] + 21), 0, az, 42, 560, al);
      for (i = 0; i < 9; i++) tube(s * (CI.ALLEY[2] + 0.1), 6 + i * 3.4 + (s > 0 ? 1.7 : 0), az, 0.16, 0.16, al, i % 4 === 0);      // 벽을 따라 달리는 빛줄기
      for (i = 0; i < 7; i++) signs.add(new V3(s * (CI.ALLEY[2] - 0.1), 10 + r() * 14, CI.ALLEY[0] - 16 - i * 28 - r() * 8), IL.QY(s > 0 ? -PI / 2 : PI / 2), 4.5 + r() * 2, Math.floor(r() * 16), -1, r());
    });
    // 다리 (하나는 아래로, 하나는 위로 지난다) · 큰길 위에 가로놓인 초현실적인 덩어리들
    bld(0, 30, 40, 64, 4, 9); tube(0, 29.6, 44.6, 64, 0.3, 0.3, true); bld(0, 6, -10, 64, 3.4, 7); tube(0, 9.6, -6.4, 64, 0.3, 0.3, false);
    bld(-60, 0, 20, 30, 380, 30, 0, 0.3, -0.42); bld(70, 0, -30, 26, 420, 26, 0.2, 0, 0.5);          // 큰길 위로 기울어 쓰러지는 거석 bld(-30, 150, 120, 60, 16, 60, 0.5, 0.4, 0.3); bld(40, 210, 60, 44, 44, 44, 0.6, 0.8, 0.2);
    for (i = 0; i < 12; i++) { var ca = i * 0.9, cr = 46 + i * 5; bld(Math.cos(ca) * cr, 90 + i * 16, 70 + Math.sin(ca) * cr, 10, 10, 10, ca, ca * 0.7, 0); }      // 나선으로 떠오르는 방들
    // 머리 위에 거꾸로 매달린 도시
    for (i = 0; i < 70; i++) { var ux = (r() - 0.5) * 560, uz = -260 + r() * 520; if (Math.abs(ux) < 60 && Math.abs(uz - 140) < 70) continue; bld(ux, 660, uz, 24 + r() * 26, 70 + 330 * r() * r(), 24 + r() * 26, PI, 0, 0); }
    // 문 너머의 벽
    for (i = 0; i < 9; i++) bld(-240 + i * 60, 0, -760 - r() * 60, 56, 300 + r() * 500, 56);

    var bg = new THREE.BoxGeometry(1, 1, 1); bg.translate(0, 0.5, 0);
    bg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seeds), 1));
    this.bldU = { uTime: { value: 0 }, uFogC: SH.uFogC, uFogD: SH.uFogD };
    var bm = this.buildings = new THREE.InstancedMesh(bg, new THREE.ShaderMaterial({
      uniforms: this.bldU,
      vertexShader: [
        'attribute float aSeed; varying vec3 vP; varying vec3 vN; varying float vSeed; varying float vFogZ; varying vec3 vWN;',
        'void main() {',
        '  vec3 scl = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));',
        '  vP = position * scl; vN = normal; vSeed = aSeed; vWN = normalize(mat3(instanceMatrix) * normal);',
        '  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vFogZ = -mv.z; gl_Position = projectionMatrix * mv;',
        '}'].join('\n'),
      fragmentShader: [
        'uniform float uTime; ' + FOG_PARS + 'varying vec3 vP; varying vec3 vN; varying float vSeed; varying vec3 vWN;',
        'float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
        'void main() {',
        '  vec3 n = abs(vN); vec2 f = n.x > 0.5 ? vP.zy : (n.z > 0.5 ? vP.xy : vP.xz); float side = 1.0 - step(0.5, n.y);',
        '  vec2 cell = vec2(3.2, 4.4), id = floor(f / cell), qq = fract(f / cell);',
        '  float win = step(0.16, qq.x) * step(qq.x, 0.84) * step(0.22, qq.y) * step(qq.y, 0.8) * side;',
        '  float h = h2(id + vSeed * 17.0), lit = step(0.9, h);',
        '  float fl = mix(1.0, step(0.5, h2(id + floor(uTime * 4.0 + h * 9.0))), step(0.975, h));',                    // 몇몇 창은 깜빡인다
        '  float shade = 0.5 + 0.5 * clamp(dot(vWN, normalize(vec3(-0.4, 0.7, 0.6))), 0.0, 1.0);',
        '  vec3 col = vec3(0.007, 0.011, 0.024) * (0.6 + 0.8 * h2(id * 0.37 + vSeed)) * shade + vec3(0.006, 0.012, 0.03) * win;',
        '  col += vec3(0.004, 0.01, 0.03) * step(0.955, qq.y) * side;',                                                 // 층마다의 줄눈
        '  vec3 wc = mix(vec3(0.1, 0.34, 1.0), vec3(0.85, 0.92, 1.0), step(0.72, h2(id + 3.3 + vSeed)));',
        '  col += wc * win * lit * fl * 1.5;',
        '  ' + FOG_F + ' gl_FragColor = vec4(mix(col, uFogC, fogF), 1.0);',
        '}'].join('\n')
    }), B.length);
    B.forEach(function (b, n) { e.set(b[6], b[7], b[8]); bm.setMatrixAt(n, m.compose(ps.set(b[0], b[1], b[2]), qt.setFromEuler(e), sc.set(b[3], b[4], b[5]))); });
    bm.frustumCulled = false; grp.add(bm);

    // 거대한 아치 (큰길을 가로지른다) + 네온 테두리
    var dark = new THREE.MeshBasicMaterial({ color: col(0x050a18), fog: true }), neonB = new THREE.MeshBasicMaterial({ color: col(IL.PAL.blue, 2.6), fog: true }), neonW = new THREE.MeshBasicMaterial({ color: col(0xdfeaff, 2.4), fog: true });
    var arches = [], archLines = [];
    [[90, 86], [-36, 64], [-300, 120]].forEach(function (a) { arches.push(IL.xf(new THREE.TorusGeometry(a[1], 5, 6, 40, PI), 0, 0, a[0])); archLines.push(IL.xf(new THREE.TorusGeometry(a[1] - 5.4, 0.45, 5, 60, PI), 0, 0, a[0] + 3)); });
    grp.add(new THREE.Mesh(IL.merge(arches), dark)); grp.add(new THREE.Mesh(IL.merge(archLines), neonB));
    // 네온 줄
    var tb = new THREE.BoxGeometry(1, 1, 1), tB = tubes.filter(function (t) { return !t[6]; }), tW = tubes.filter(function (t) { return t[6]; });
    [[tB, neonB], [tW, neonW]].forEach(function (pr) {
      var im = new THREE.InstancedMesh(tb, pr[1], pr[0].length);
      pr[0].forEach(function (t, n) { im.setMatrixAt(n, m.compose(ps.set(t[0], t[1], t[2]), qt.identity(), sc.set(t[3], t[4], t[5]))); });
      im.frustumCulled = false; grp.add(im);
    });
    // 공중에 떠 있는 웹 창: 내려꽂히는 동안 올려다보는 창 · 큰길 위에 걸린 창
    for (i = 0; i < 14; i++) signs.add(new V3((r() - 0.5) * 70, 90 + i * 30, 150 - i * 2.4 + (r() - 0.5) * 30), IL.QFLAT.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), r() * 6.28)), 22 + r() * 26, i, -1, r());
    for (i = 0; i < 12; i++) signs.add(new V3((r() - 0.5) * 20, 26 + r() * 46, 80 - i * 11), IL.qe((r() - 0.5) * 0.3, (r() - 0.5) * 0.7, (r() - 0.5) * 0.2), 7 + r() * 9, Math.floor(r() * 16), -1, r());
    for (i = 0; i < 4; i++) signs.add(new V3(i % 2 ? -34 : 34, 20 + i * 9, CI.portal[2] + 14 + i * 5), IL.QY(i % 2 ? 0.5 : -0.5), 16, [1, 0, 4, 9][i], -1, r());
    grp.add(signs.finish()); this.signs = signs;
    // 떠 있는 글자 기둥 · 내려다보이는 글줄
    for (i = 0; i < 34; i++) { var lx = (r() < 0.5 ? -1 : 1) * (3 + r() * 9), lz = 100 - i * 5 - r() * 4, ly = 4 + r() * 22, lc = r() < 0.3 ? WH : BL; for (gx = 0; gx < 12; gx++) glyphs.add(new V3(lx, ly + gx * 2.3, lz), IL.QY(0), 2.1, Math.floor(r() * 64), r(), lc); }
    for (i = 0; i < 9; i++) { var tz = 105 + r() * 60, ty = 110 + i * 42, tx = (r() - 0.5) * 60; for (gx = 0; gx < 14; gx++) glyphs.add(new V3(tx + gx * 6.5, ty, tz), IL.QFLAT, 6, Math.floor(r() * 64), r(), i % 3 ? BL : WH); }
    grp.add(glyphs.finish()); this.glyphs = glyphs;

    // 땅: 가로의 격자가 희미하게 빛난다
    this.groundU = { uFogC: SH.uFogC, uFogD: SH.uFogD };
    var gm = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.ShaderMaterial({
      uniforms: this.groundU,
      vertexShader: 'varying vec3 vW; varying float vFogZ; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vFogZ = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: [
        FOG_PARS + 'varying vec3 vW;',
        'void main() {',
        '  vec2 g = abs(fract(vW.xz / 44.0 + 0.5) - 0.5) * 44.0; float ln = smoothstep(1.2, 0.0, min(g.x, g.y));',
        '  float mid = smoothstep(0.5, 0.0, abs(vW.x)) * step(0.5, fract(vW.z / 9.0));',
        '  vec3 col = vec3(0.004, 0.006, 0.014) + vec3(0.02, 0.07, 0.24) * ln + vec3(0.5, 0.6, 0.8) * mid;',
        '  ' + FOG_F + ' gl_FragColor = vec4(mix(col, uFogC, fogF), 1.0);',
        '}'].join('\n')
    }));
    gm.rotation.x = -PI / 2; grp.add(gm);

    // 골목 끝의 둥근 문 — 다음 세계의 원형 구조물과 겹친다
    var portal = this.portal = new THREE.Group(); portal.position.fromArray(CI.portal); grp.add(portal);
    portal.add(new THREE.Mesh(new THREE.TorusGeometry(9, 0.42, 8, 72), neonW)); portal.add(new THREE.Mesh(new THREE.TorusGeometry(11.6, 0.14, 6, 72), neonB)); portal.add(new THREE.Mesh(new THREE.TorusGeometry(13.4, 0.07, 6, 72), neonB));
    for (i = 0; i < 24; i++) { var ta = i / 24 * PI * 2, tk = new THREE.Mesh(tb, neonB); tk.position.set(Math.cos(ta) * 10.4, Math.sin(ta) * 10.4, 0); tk.rotation.z = ta; tk.scale.set(1.3, 0.12, 0.12); portal.add(tk); }
    this.portalGlow = IL.sprite(IL.glowTex(), col(IL.PAL.blue), 0.5, 44); portal.add(this.portalGlow);

    this.dust = new IL.Dust(Math.floor(1400 * q.part), 110, { size: 0.16, color: col(0xbfd8ff, 1.2), drift: [0, -0.6, 0], square: true, seed: 9 }); grp.add(this.dust.points);
  };
  IL.City.prototype.update = function (S) {
    var lt = S.lt, rig = S.rig;
    this.bldU.uTime.value = lt; this.signs.u.uTime.value = lt; this.signs.u.uNow.value = 1e6; this.glyphs.u.uTime.value = lt;
    this.portal.rotation.z = lt * 0.5; this.portalGlow.material.opacity = 0.35 + 0.15 * Math.sin(lt * 9);
    this.dust.u.uTime.value = lt; this.dust.u.uCam.value.copy(S.camera.position); this.dust.u.uOpacity.value = 0.8;
    rig.hemi.intensity = 0; rig.dir.intensity = 0; rig.pl[0].intensity = 0; rig.pl[1].intensity = 0; rig.pl[2].intensity = 0;
  };
})(window);
