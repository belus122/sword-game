/*
 * ld-guardian.js — 천체 구조물 THE GUARDIAN (꿈을 붙들고 있는 고대의 장치 · 드림캐처) + 유물과 각성의 연출
 * ------------------------------------------------------------------
 * 큰 고리 · 고리에 엮인 그물 · 눈동자 같은 핵과 그것을 감싼 꽃잎 판 · 아래로 늘어진 수정 · 양옆으로 뻗은 빛의 날개 ·
 * 어긋난 빛의 궤도 · 별자리 · 바닥의 마법진. 핵이 열리면 그 안에 양날검이 떠 있다 (검 자체는 감독이 놓는다).
 *   update(S): S = { t, wt(정적 동안 멈추는 시간), camera } — 장치의 모든 움직임은 이 파일의 시간 곡선이 정한다.
 *   this.A = { act, core, open } 은 감독(조명 · 후처리)과 바닥의 반사가 읽는다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, IL = global.IL, LD = global.LD, T = LD.T, ss = IL.ss, sat = IL.sat, lerp = IL.lerp, pulse = IL.pulse, hit = IL.hit, col = IL.col, V3 = THREE.Vector3, PI = Math.PI, G = LD.G, R = G.R;

  var C_ACT = IL.spline([[110, 0.1], [160, 0.1], [170, 0.22], [175, 0.3], [190, 1], [210, 1], [215, 0.55], [235, 0.5], [255, 0.9], [T.touch, 1], [T.burst, 1], [T.burst + 0.4, 2.2], [270, 1.6], [282, 2], [285, 3]]);
  var C_CORE = IL.spline([[160, 0], [166, 0.05], [175, 0.35], [190, 0.8], [205, 1.5], [210, 1.4], [218, 0]]);
  var C_SPIN = IL.spline([[175, 0], [182, 0.5], [190, 2.2], [210, 7.2], [255, 18.5], [T.touch, 19.9], [T.burst, 19.9], [270, 30], [285, 48]]);
  var C_STAIR = IL.spline([[236, 0], [244, 0.5], [249.5, 1]]);
  LD.CRYSTAL_T = []; for (var ci = 0; ci < 36; ci++) LD.CRYSTAL_T.push(T.activate + 0.4 + ci * 0.4);          // 수정이 하나씩 켜지는 시각 (소리도 이 표를 쓴다)
  LD.SHOCKS = [T.burst, T.burst + 0.55, T.burst + 1.3, T.final + 0.6];

  LD.Guardian = function (env) {
    var self = this, g = this.group = new THREE.Group(), base = this.base = new THREE.Group(), r = IL.rng(2440), q = IL.q, i, j, a, m, M4 = new THREE.Matrix4();
    g.position.set(0, G.H, 0);
    var metal = new THREE.MeshStandardMaterial({ color: col(0x25224e), metalness: 0.9, roughness: 0.38, envMap: env, envMapIntensity: 1.3 });
    var silver = new THREE.MeshStandardMaterial({ color: col(0xb4b9e0), metalness: 1, roughness: 0.3, envMap: env, envMapIntensity: 1.2 });
    var em = this.em = {};
    function E(name, hex, k, add, o) { var mm = add ? LD.add(hex, 1, o) : new THREE.MeshBasicMaterial({ color: col(hex), fog: false }); mm.userData.base = col(hex, k); em[name] = mm; return mm; }
    function line(pos, mat) { var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); var l = new THREE.LineSegments(geo, mat); l.frustumCulled = false; return l; }
    var lineM = function (name, hex, k) { var mm = new THREE.LineBasicMaterial({ color: col(hex), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }); mm.userData.base = col(hex, k); em[name] = mm; return mm; };

    // 1) 큰 고리
    g.add(new THREE.Mesh(new THREE.TorusGeometry(R, 0.78, 12, 128), metal));
    var trim = E('trim', 0xa98cff, 2.2);
    [0.74, -0.74].forEach(function (z) { var tm = new THREE.Mesh(new THREE.TorusGeometry(R, 0.17, 6, 128), trim); tm.position.z = z; g.add(tm); });
    g.add(new THREE.Mesh(new THREE.TorusGeometry(R + 1.15, 0.09, 6, 128), silver), new THREE.Mesh(new THREE.TorusGeometry(R - 1.2, 0.1, 6, 128), trim));
    var studs = []; for (i = 0; i < 24; i++) { a = i / 24 * PI * 2; studs.push(IL.xf(new THREE.BoxGeometry(1.9, 0.5, 1.9), Math.cos(a) * R, Math.sin(a) * R, 0, 0, 0, a + PI / 2)); }
    g.add(new THREE.Mesh(IL.merge(studs), silver));
    // 1-2) 깊이: 앞뒤로 벌어진 작은 고리 둘과 버팀대, 비스듬히 감싼 천구 고리 둘 (옆에서 보아도 납작하지 않게)
    var deep = [], deepG = [];
    [[-6.5, 0.88], [4.5, 0.93]].forEach(function (d) { deep.push(IL.xf(new THREE.TorusGeometry(R * d[1], 0.32, 8, 96), 0, 0, d[0])); deepG.push(IL.xf(new THREE.TorusGeometry(R * d[1], 0.09, 4, 96), 0, 0, d[0] + (d[0] < 0 ? -0.36 : 0.36)));
      for (var k = 0; k < 12; k++) { var an = k / 12 * PI * 2 + 0.26, len = Math.sqrt(d[0] * d[0] + Math.pow(R * (1 - d[1]), 2)); deep.push(IL.xf(new THREE.BoxGeometry(0.22, 0.22, len), Math.cos(an) * R * (1 + d[1]) / 2, Math.sin(an) * R * (1 + d[1]) / 2, d[0] / 2, 0, 0, an, 1, 1, 1)); } });
    g.add(new THREE.Mesh(IL.merge(deep), metal), new THREE.Mesh(IL.merge(deepG), trim));
    [1.02, -1.02].forEach(function (ry) { var cage = new THREE.Mesh(new THREE.TorusGeometry(R + 1.9, 0.24, 8, 128), silver); cage.rotation.y = ry; g.add(cage); var cg = new THREE.Mesh(new THREE.TorusGeometry(R + 1.9, 0.07, 4, 128), trim); cg.rotation.y = ry; cg.scale.setScalar(1.018); g.add(cg); });
    // 2) 바깥에서 거꾸로 도는 조각 고리
    var arcs = this.arcs = new THREE.Group(), al = [], ag = [], sp = []; g.add(arcs);
    for (i = 0; i < 8; i++) { a = i * PI / 4; al.push(IL.xf(new THREE.TorusGeometry(R + 3.4, 0.3, 6, 16, 0.52), 0, 0, 0, 0, 0, a)); ag.push(IL.xf(new THREE.TorusGeometry(R + 3.4, 0.08, 4, 16, 0.46), 0, 0, 0.34, 0, 0, a + 0.03)); sp.push(IL.xf(new THREE.ConeGeometry(0.36, 2.8, 4, 1), Math.cos(a + 0.26) * (R + 5.1), Math.sin(a + 0.26) * (R + 5.1), 0, 0, 0, a + 0.26 - PI / 2)); }
    arcs.add(new THREE.Mesh(IL.merge(al), metal), new THREE.Mesh(IL.merge(ag), trim), new THREE.Mesh(IL.merge(sp), silver));
    // 3) 고리 안쪽을 도는 문자 띠
    var band = this.band = new IL.GlyphField(48, 'rune', { gain: 0 }), bp = new V3();
    for (i = 0; i < 48; i++) { a = i / 48 * PI * 2; band.add(bp.set(Math.cos(a) * (R - 2.5), Math.sin(a) * (R - 2.5), 0.25), new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), a - PI / 2), 1.25, Math.floor(r() * 64), r(), col(LD.PAL.lav)); }
    g.add(band.finish());
    // 4) 고리에 엮인 그물 (드림캐처의 매듭)
    var web = [], nodes = [], N = 18, J = 5;
    function Pn(jj, ii) { var rr = lerp(R - 3.6, 10.8, jj / J), an = (ii + 0.5 * jj) / N * PI * 2; return [Math.cos(an) * rr, Math.sin(an) * rr, 0]; }
    for (j = 0; j < J; j++) for (i = 0; i < N; i++) { var p0 = Pn(j, i), p1 = Pn(j + 1, i), p2 = Pn(j + 1, i - 1); web.push(p0[0], p0[1], 0, p1[0], p1[1], 0, p0[0], p0[1], 0, p2[0], p2[1], 0); nodes.push(p0[0], p0[1], 0); }
    for (i = 0; i < N; i++) { var q0 = Pn(J, i), q1 = Pn(J, i + 1); web.push(q0[0], q0[1], 0, q1[0], q1[1], 0); nodes.push(q0[0], q0[1], 0); }
    this.web = line(web, lineM('web', LD.PAL.lav, 1.3)); this.webN = web.length / 3; g.add(this.web);
    var ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(nodes, 3));
    this.beads = new THREE.Points(ng, new THREE.PointsMaterial({ map: IL.glowTex(), size: 1.1, color: col(LD.PAL.ice, 1.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); g.add(this.beads);
    // 5) 핵을 감싼 꽃잎 판 — 핵이 열릴 때 바깥으로 젖혀진다
    function petalGeo(s) { var sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(0.95 * s, 1.7 * s); sh.lineTo(0, 4.8 * s); sh.lineTo(-0.95 * s, 1.7 * s); sh.closePath(); var geo = new THREE.ExtrudeGeometry(sh, { depth: 0.26 * s, bevelEnabled: true, bevelThickness: 0.08 * s, bevelSize: 0.08 * s, bevelSegments: 1 }); geo.translate(0, 0, -0.13 * s); return geo; }
    var pgA = petalGeo(1), pgB = petalGeo(0.62), peA = new THREE.EdgesGeometry(pgA, 30), peB = new THREE.EdgesGeometry(pgB, 30), petalL = lineM('petal', 0xb9a0ff, 1.6);
    this.petals = [];
    for (i = 0; i < 24; i++) {
      var inner = i >= 12, piv = new THREE.Group(), slide = new THREE.Group(), pm = new THREE.Mesh(inner ? pgB : pgA, inner ? silver : metal);
      piv.rotation.z = (i + (inner ? 0.5 : 0)) / 12 * PI * 2 - PI / 2; pm.add(new THREE.LineSegments(inner ? peB : peA, petalL)); slide.add(pm); piv.add(slide); piv.position.z = inner ? 0.5 : 0.1; g.add(piv);
      this.petals.push({ slide: slide, mesh: pm, r0: inner ? 3.25 : 5.6, inner: inner });
    }
    // 6) 핵: 보는 이를 따라오는 눈동자
    var cu = this.cu = { uTime: { value: 0 }, uCore: { value: 0 }, uFade: { value: 1 } };
    this.eye = new THREE.Mesh(new THREE.SphereGeometry(3.2, 48, 32), new THREE.ShaderMaterial({ uniforms: cu, transparent: true, fog: false,
      vertexShader: 'varying vec3 vN; void main() { vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [IL.GLSL_NOISE, 'uniform float uTime; uniform float uCore; uniform float uFade; varying vec3 vN;', 'void main() {',
        '  vec3 n = normalize(vN); vec2 q = n.xy; float r = length(q), a = atan(q.y, q.x);',
        '  float iris = smoothstep(0.17, 0.3, r) * smoothstep(0.96, 0.6, r);',
        '  float sk = ilfbm(vec3(cos(a) * 3.0, sin(a) * 3.0, r * 4.0 - uTime * 0.35)), sk2 = iln(vec3(a * 9.0, r * 2.0, uTime * 0.2));',
        '  vec3 c = mix(vec3(0.5, 0.25, 1.4), vec3(1.5, 0.5, 1.3), sk) * iris * (0.5 + 1.7 * sk * sk2);',
        '  c += vec3(2.4, 2.2, 3.0) * pow(smoothstep(0.36, 0.24, r) * smoothstep(0.15, 0.24, r), 2.0);',                   // 동공 둘레의 밝은 고리
        '  c *= 1.0 - 0.96 * smoothstep(0.2, 0.14, r); c += vec3(1.6) * exp(-dot(q - vec2(0.05, 0.06), q - vec2(0.05, 0.06)) * 900.0);',
        '  c += vec3(0.7, 0.85, 1.6) * pow(clamp(1.0 - n.z, 0.0, 1.0), 2.6) * 1.5;',
        '  c *= uCore * (1.0 + 0.16 * sin(uTime * 1.4));',
        '  gl_FragColor = vec4(c + vec3(0.012, 0.01, 0.03), uFade);', '}'].join('\n') }));
    this.eye.renderOrder = 2; g.add(this.eye);
    var vu = this.vu = { uOn: { value: 0 } };
    this.voidD = new THREE.Mesh(new THREE.CircleGeometry(8.2, 48), new THREE.ShaderMaterial({ uniforms: vu, transparent: true, depthWrite: false, fog: false, vertexShader: IL.UV_VS,
      fragmentShader: 'uniform float uOn; varying vec2 vUv;\nvoid main() { float r = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(0.0, 0.0, 0.004, smoothstep(1.0, 0.55, r) * uOn); }' }));
    this.voidD.position.z = -0.9; this.voidD.renderOrder = 1; g.add(this.voidD);
    // 7) 늘어진 줄과 수정 (끝 9 · 중간 9 · 고리의 12 · 둘레에 떠 있는 6 = 36, 하나씩 켜진다)
    this.strands = [];
    for (i = 0; i < 9; i++) { a = (205 + i * 16.25) * PI / 180; var ay = Math.sin(a) * R, tipY = -G.H + 3.2 + 5.5 * Math.abs(i - 4) / 4 + (i % 2) * 2.4; this.strands.push({ x: Math.cos(a) * R, y: ay - 0.7, L: (ay - 0.7) - tipY - 1.9, ph: i * 1.3 }); }
    this.strandL = line(new Array(9 * 6).fill(0), lineM('strand', LD.PAL.ice, 0.8)); g.add(this.strandL);
    this.cm = LD.crystalMat(); this.cmesh = new THREE.InstancedMesh(LD.crystal(0.46, 3.8), this.cm, 36); this.cmesh.frustumCulled = false; g.add(this.cmesh);
    this.lit = new Float32Array(36); this.cmesh.geometry.setAttribute('aLit', new THREE.InstancedBufferAttribute(this.lit, 1));
    this.floaters = []; for (i = 0; i < 6; i++) this.floaters.push({ p: new V3((i % 2 ? 1 : -1) * (28 + r() * 10), -16 + r() * 30, (r() - 0.5) * 14), s: 1.3 + r() * 0.9, ph: r() * 6, sp: 0.2 + r() * 0.2 });
    this.order = []; [4, 3, 5, 2, 6, 1, 7, 0, 8].forEach(function (n) { self.order.push(n); }); [4, 3, 5, 2, 6, 1, 7, 0, 8].forEach(function (n) { self.order.push(9 + n); }); for (i = 0; i < 18; i++) this.order.push(18 + i);          // 가운데 끝에서부터
    // 8) 양옆으로 뻗은 빛의 날개 · 위로 솟는 오로라
    var wu = this.wu = { uTime: { value: 0 }, uOn: { value: 0 }, uCol: { value: col(0x9a7bff, 1.5) } };
    var wingM = new THREE.ShaderMaterial({ uniforms: wu, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, vertexShader: IL.UV_VS,
      fragmentShader: ['uniform float uTime; uniform float uOn; uniform vec3 uCol; varying vec2 vUv;', 'void main() {',
        '  float e = clamp(1.0 - abs(vUv.y - 0.5) * 2.0, 0.0, 1.0), flow = 0.6 + 0.4 * sin(vUv.x * 30.0 - uTime * 2.0 + vUv.y * 4.0);',
        '  float tip = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.72, vUv.x), rev = smoothstep(0.0, 0.1, uOn * 1.15 - vUv.x);',
        '  gl_FragColor = vec4((uCol * (0.3 * e + 1.5 * pow(e, 3.0) * flow) + vec3(1.6) * pow(e, 12.0)) * tip * rev * min(uOn, 1.5), 1.0);', '}'].join('\n') });
    function V(arr) { return arr.map(function (p) { return new V3(p[0], p[1], p[2]); }); }
    var wings = [[V([[7, 17.5, 0.4], [18, 22, 0.8], [31, 21.5, 1.4], [43, 24.5, 1.6], [52, 34, 1]]), 2.4], [V([[6, 19, 0.2], [15, 26, 0.4], [26, 29, 0.8], [36, 36, 0.8], [40, 46, 0.4]]), 1.5], [V([[4, 20, 0], [10, 29, 0.2], [17, 36, 0.4], [22, 46, 0.3]]), 1.0], [V([[12, 13, 0.6], [24, 12, 1], [36, 15, 1.2], [46, 22, 0.8]]), 1.2], [V([[16, -8, 0.5], [27, -13, 0.8], [38, -12, 1], [47, -5, 0.6]]), 0.9]];
    wings.forEach(function (w) { var geo = LD.ribbon(w[0], function (u) { return w[1] * Math.pow(Math.sin(PI * u), 0.7) * (1 - 0.45 * u) + 0.02; }, 56), ma = new THREE.Mesh(geo, wingM), mb = new THREE.Mesh(geo, wingM); mb.scale.x = -1; ma.frustumCulled = mb.frustumCulled = false; g.add(ma, mb); });
    var au = this.au = { uTime: { value: 0 }, uOn: { value: 0 } };
    var aurM = new THREE.ShaderMaterial({ uniforms: au, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, vertexShader: LD.W_VS,
      fragmentShader: [IL.GLSL_NOISE, 'uniform float uTime; uniform float uOn; varying vec3 vW; varying vec2 vUv;', 'void main() {',
        '  float n = ilfbm(vec3(vW.x * 0.34, uTime * 0.16, vW.z * 0.2)), v = smoothstep(0.0, 0.2, vUv.y) * pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.5), sd = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);',
        '  gl_FragColor = vec4(mix(vec3(0.75, 0.35, 1.6), vec3(0.25, 0.5, 1.6), vUv.y) * n * n * v * sd * uOn * 1.5, 1.0);', '}'].join('\n') });
    for (i = 0; i < 7; i++) { var aw = 16 + r() * 12, ah = 30 + r() * 26; m = new THREE.Mesh(new THREE.PlaneGeometry(aw, ah), aurM); m.position.set(-33 + i * 11 + r() * 4, 20 + ah / 2 + 6 * Math.abs(i - 3) / 3, -5 - r() * 7); m.rotation.y = (r() - 0.5) * 0.5; m.frustumCulled = false; g.add(m); }
    // 9) 어긋난 빛의 궤도
    this.orbits = []; var om = this.om = LD.cometMat(0xb9a8ff, 1.6);
    [[26.5, 0.62, 1.2, 0.3, 0.5], [30, 0.86, -0.9, 0.9, -0.36], [34, 0.5, 0.4, -0.5, 0.27], [38, 0.74, 1.7, 0.1, -0.2], [43, 0.6, -0.3, 1.3, 0.16]].forEach(function (d, n) {
      var geo = new THREE.TorusGeometry(d[0], 0.085, 4, 200), uv = geo.attributes.uv; for (var k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) + n * 0.37);
      var hold = new THREE.Group(), o = new THREE.Mesh(geo, om); hold.rotation.set(d[2], d[3], 0); hold.scale.y = d[1]; hold.add(o); o.userData.sp = d[4]; o.frustumCulled = false; g.add(hold); self.orbits.push(o);
    });
    // 10) 별자리 · 반짝이는 별가루
    var cs = [], cpn = [];
    [[-33, -15, 6], [31, -18, 8], [-40, 9, -4], [38, 13, 5]].forEach(function (c, n) { var px = c[0], py = c[1], pz = c[2]; for (var k = 0; k < 7; k++) { var nx = px + (r() - 0.5) * 9, ny = py + (r() - 0.3) * 7, nz = pz + (r() - 0.5) * 4; cs.push(px, py, pz, nx, ny, nz); cpn.push(px, py, pz); if (r() > 0.6) { cs.push(nx, ny, nz, nx + (r() - 0.5) * 6, ny - r() * 5, nz); } px = nx; py = ny; pz = nz; } cpn.push(px, py, pz); });
    this.cons = line(cs, lineM('cons', LD.PAL.ice, 0.9)); g.add(this.cons);
    var cg2 = new THREE.BufferGeometry(); cg2.setAttribute('position', new THREE.Float32BufferAttribute(cpn, 3));
    this.consP = new THREE.Points(cg2, new THREE.PointsMaterial({ map: IL.flareTex(), size: 3.2, color: col(0xffffff, 1.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); g.add(this.consP);
    this.spark = new IL.StarField(Math.floor(1100 * q.part), { seed: 71, size: 0.5, color: col(0xf0e8ff, 1.4), place: function (n, rr, o) {
      var d = new V3(rr() - 0.5, rr() - 0.5, (rr() - 0.5) * 0.45).normalize().multiplyScalar(8 + Math.pow(rr(), 0.7) * 44); o[0] = d.x; o[1] = d.y - 4; o[2] = d.z; o[3] = n % 5 === 0 ? 162 + rr() * 12 : 175 + Math.pow(rr(), 0.6) * 15; } });
    g.add(this.spark.points);
    // 11) 둘레의 청백색 빛 · 바닥의 마법진과 보랏빛 웅덩이
    this.halo = IL.sprite(IL.glowTex(), col(LD.PAL.ice, 1), 0, 130); this.halo.position.z = -3; this.coreGlow = IL.sprite(IL.glowTex(), col(0xc0a8ff, 1.4), 0, 30); g.add(this.halo, this.coreGlow);
    var ku = this.ku = { uMap: { value: LD.circleTex() }, uRev: { value: 0 }, uTime: { value: 0 }, uGain: { value: 1 } };
    this.circle = new THREE.Mesh(new THREE.PlaneGeometry(100, 100).rotateX(-PI / 2), new THREE.ShaderMaterial({ uniforms: ku, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, vertexShader: IL.UV_VS,
      fragmentShader: ['uniform sampler2D uMap; uniform float uRev; uniform float uTime; uniform float uGain; varying vec2 vUv;', 'void main() {',
        '  vec2 q = vUv - 0.5; float r = length(q) * 2.0, a = atan(q.y, q.x) / 6.2832 + 0.5, m = texture2D(uMap, vUv).a;',
        '  float rev = smoothstep(0.0, 0.08, uRev * 1.5 - (a * 0.5 + (1.0 - r) * 0.9)), head = exp(-abs(uRev * 1.5 - (a * 0.5 + (1.0 - r) * 0.9)) * 22.0) * step(uRev, 0.99);',
        '  gl_FragColor = vec4((vec3(0.8, 0.6, 1.7) * (0.8 + 0.2 * sin(uTime * 1.6 + r * 9.0)) + vec3(2.0) * head) * m * rev * uGain, 1.0);', '}'].join('\n') }));
    this.circle.position.y = 0.07; this.circle.frustumCulled = false; base.add(this.circle);
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: IL.glowTex(), color: col(0x8a5cff, 1.3), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.pool.position.y = 0.05; this.pool.scale.setScalar(150); base.add(this.pool);

    // ---- 유물로 가는 빛의 계단과 발판 ----
    var tu = this.tu = { uShown: { value: 0 }, uTime: { value: 0 } }, NS = G.STEPS, idx = new Float32Array(NS + 1), dir = new V3().subVectors(G.B, G.A), sp2 = new V3();
    this.stairs = new THREE.InstancedMesh(new THREE.BoxGeometry(2.5, 0.1, 0.98), new THREE.ShaderMaterial({ uniforms: tu, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
      vertexShader: ['attribute float aIdx; uniform float uShown; varying vec2 vUv; varying float vK; varying float vPop;', 'void main() {',
        '  float d = uShown - aIdx, k = clamp(d, 0.0, 1.0); vK = k; vPop = exp(-max(d, 0.0) * 0.7) * step(0.0, d); vUv = uv;',
        '  vec3 p = position * vec3(mix(0.3, 1.0, k), 1.0, mix(0.3, 1.0, k)); p.y -= (1.0 - k) * (1.0 - k) * 1.4;',
        '  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);', '}'].join('\n'),
      fragmentShader: 'uniform float uTime; varying vec2 vUv; varying float vK; varying float vPop;\nvoid main() { float e = max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)) * 2.0; gl_FragColor = vec4((vec3(0.55, 0.42, 1.25) * (0.22 + 1.7 * pow(e, 7.0)) + vec3(1.4, 1.2, 1.8) * vPop) * vK, 1.0); }' }), NS + 1);
    for (i = 0; i < NS; i++) { sp2.copy(G.A).addScaledVector(dir, (i + 0.5) / NS); sp2.y -= 0.07; M4.makeTranslation(sp2.x, sp2.y, sp2.z); this.stairs.setMatrixAt(i, M4); idx[i] = i; }
    M4.compose(sp2.set(0, G.B.y - 0.07, (G.B.z + 0.32) / 2 + 0.05), new THREE.Quaternion(), new V3(1.5, 1, (G.B.z - 0.3) / 0.98)); this.stairs.setMatrixAt(NS, M4); idx[NS] = NS;          // 맨 위의 발판
    this.stairs.geometry.setAttribute('aIdx', new THREE.InstancedBufferAttribute(idx, 1)); this.stairs.frustumCulled = false; base.add(this.stairs);

    // ---- 각성: 충격파 · 빛의 기둥 · 전기 · 별가루 · 구조물 뒤의 거대한 별 · 검을 도는 도형 ----
    this.shocks = []; var shM = function () { return new THREE.ShaderMaterial({ uniforms: { uOn: { value: 0 } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, vertexShader: IL.UV_VS,
      fragmentShader: 'uniform float uOn; varying vec2 vUv;\nvoid main() { float r = length(vUv - 0.5) * 2.0, e = smoothstep(0.78, 0.97, r) * smoothstep(1.0, 0.975, r); gl_FragColor = vec4((vec3(0.8, 0.5, 1.9) * e + vec3(2.2) * pow(e, 6.0) + vec3(0.5, 0.3, 1.2) * smoothstep(0.3, 0.97, r) * 0.12 * step(r, 0.985)) * uOn, 1.0); }' }); };
    for (i = 0; i < 4; i++) { m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shM()); m.frustumCulled = false; g.add(m); var fm = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-PI / 2), shM()); fm.position.y = 0.3; fm.frustumCulled = false; base.add(fm); this.shocks.push([m, fm]); }
    this.pillars = []; var pilM = E('pillar', LD.PAL.pink, 1.2, true, { side: THREE.DoubleSide }), pilG = new THREE.CylinderGeometry(1.5, 2.6, 800, 10, 1, true).translate(0, 400, 0);
    var pilC = E('pillarC', 0xffffff, 1.6, true);
    for (i = 0; i < 8; i++) { a = i / 8 * PI * 2 + 0.39; m = new THREE.Mesh(pilG, pilM); m.position.set(Math.cos(a) * 74, 0, Math.sin(a) * 74); m.frustumCulled = false; base.add(m); var core = new THREE.Mesh(pilG, pilC); core.scale.set(0.3, 1, 0.3); m.add(core); this.pillars.push(m); }
    this.NA = 8; this.SEG = 12; this.boltPos = new Float32Array(this.NA * 2 * this.SEG * 6);
    var bgeo = new THREE.BufferGeometry(); bgeo.setAttribute('position', new THREE.BufferAttribute(this.boltPos, 3));
    this.bolts = new THREE.LineSegments(bgeo, lineM('bolt', 0x9fc8ff, 3.2)); this.bolts.frustumCulled = false; g.add(this.bolts);
    this.burst = new IL.StarField(Math.floor(3200 * q.part), { seed: 81, size: 1.5, color: col(0xf2e6ff, 1.5), place: function (n, rr, o) { var d = new V3(rr() - 0.5, rr() - 0.5, rr() - 0.5).normalize().multiplyScalar(0.6 + rr() * 5); o[0] = d.x; o[1] = d.y; o[2] = d.z; o[3] = -10; } });
    g.add(this.burst.points);
    this.star = new IL.Star(); this.star.u.uBlue.value.copy(col(LD.PAL.violet, 2.4)); this.star.mesh.position.z = -30; g.add(this.star.mesh);
    var st = [], k2, R1 = 66, R2 = 82, R3 = 96;
    function seg(a0, r0, a1, r1) { st.push(Math.cos(a0) * r0, Math.sin(a0) * r0, 0, Math.cos(a1) * r1, Math.sin(a1) * r1, 0); }
    for (k2 = 0; k2 < 8; k2++) { a = k2 * PI / 4; seg(a, R1, a + 3 * PI / 4, R1); seg(a + PI / 8, R1 * 0.8, a + PI / 8 + 3 * PI / 4, R1 * 0.8); seg(a, R3, a, R3 + 52); seg(a + PI / 8, R3, a + PI / 8, R3 + 16); seg(a - 0.05, R3 + 22, a, R3 + 52); seg(a + 0.05, R3 + 22, a, R3 + 52); }
    for (k2 = 0; k2 < 96; k2++) { a = k2 / 96 * PI * 2; seg(a, R2, a + PI * 2 / 96, R2); seg(a, R3, a + PI * 2 / 96, R3); if (k2 % 2 === 0) seg(a, R2, a, R2 + 2.4); }
    this.struct = line(st, lineM('struct', 0xd9ccff, 1.6)); this.struct.position.z = -16; g.add(this.struct);
    this.polys = []; var polyM = lineM('poly', 0xe6dcff, 1.6);
    [new THREE.IcosahedronGeometry(2.3, 0), new THREE.OctahedronGeometry(3.3), new THREE.DodecahedronGeometry(4.5)].forEach(function (geo, n) { var l = new THREE.LineSegments(new THREE.EdgesGeometry(geo), polyM); geo.dispose(); l.userData = { ax: new V3(n === 0 ? 1 : 0.3, n === 1 ? 1 : 0.4, n === 2 ? 1 : 0.2).normalize(), sp: [0.9, -0.6, 0.4][n] }; g.add(l); self.polys.push(l); });
    this.rings = []; [1.5, 1.95, 2.5].forEach(function (rad, n) { var o = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.012, 4, 96), E('ring' + n, 0xd9c8ff, 2.2, true)); o.userData.n = n; g.add(o); self.rings.push(o); });
    this.swordGlow = IL.sprite(IL.glowTex(), col(0xb99aff, 1.2), 0, 5); g.add(this.swordGlow);
    this.A = { act: 0, core: 0, open: 0 }; this._v = new V3(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._m = M4; this._s = new V3();
  };

  LD.Guardian.prototype.update = function (S) {
    var t = S.t, wt = S.wt, cam = S.camera, em = this.em, i, o, k, A = this.A, V = this._v, Q = this._q, M4 = this._m, sv = this._s, self = this;
    var ck = S.close ? 0.25 : 1, act = C_ACT(t) * (t >= T.touch && t < T.burst ? 0.45 : 1), core = C_CORE(t), open = ss(211, 221, t), spin = C_SPIN(t), aw = ss(T.burst, T.burst + 0.6, t);
    A.act = act; A.core = core; A.open = open;
    function lum(name, kk) { var mm = em[name]; mm.color.copy(mm.userData.base).multiplyScalar(kk); }
    lum('trim', 0.05 + act); lum('web', 0.25 + 0.75 * act); lum('petal', 0.15 + act); lum('strand', 0.3 + 0.7 * act); lum('cons', ss(180, 188, t) * (0.5 + 0.5 * act));
    this.arcs.rotation.z = -spin * 0.6; this.band.mesh.rotation.z = spin * 0.35; this.band.u.uGain.value = 1.5 * ss(177, 185, t) * (0.5 + 0.5 * act); this.band.u.uTime.value = wt;
    this.web.geometry.setDrawRange(0, Math.floor(this.webN * (0.12 + 0.88 * ss(176, 186, t)) / 2) * 2); this.beads.material.opacity = ss(178, 187, t) * Math.min(1, act);
    this.consP.material.opacity = ss(180, 188, t);
    for (i = 0; i < 24; i++) { o = this.petals[i]; var op = ss(o.inner ? 0 : 0.2, o.inner ? 0.8 : 1, open); o.slide.position.y = o.r0 + op * (o.inner ? 3.4 : 2.6) + 0.12 * Math.sin(wt * 0.8 + i) * (1 - open); o.mesh.rotation.set(-op * 0.95, 0, op * 0.5 + (o.inner ? -1 : 1) * 0.05 * Math.sin(wt * 0.5)); }
    this.cu.uTime.value = wt; this.cu.uCore.value = core; this.cu.uFade.value = 1 - ss(211.5, 219, t); this.eye.visible = t < 219;
    this.vu.uOn.value = pulse(213, 220, T.burst, T.burst + 0.3, t); this.voidD.visible = this.vu.uOn.value > 0.001;
    // 수정: 줄에 매달려 흔들리고, 차례로 켜진다
    var sp = this.strandL.geometry.attributes.position, n = 0;
    for (i = 0; i < 36; i++) this.lit[this.order[i]] = (0.06 + ss(LD.CRYSTAL_T[i], LD.CRYSTAL_T[i] + 0.5, t) * (0.75 + 0.25 * Math.sin(wt * 2 + i)) + 1.6 * hit(LD.CRYSTAL_T[i], 3, t)) * (t >= T.touch && t < T.burst ? 0.4 : 1) + 1.5 * aw;
    for (i = 0; i < 9; i++) {
      o = this.strands[i]; var th = 0.05 * Math.sin(wt * 0.6 + o.ph) + 0.25 * hit(T.burst, 0.6, t) * Math.sin(wt * 3 + i), sx = Math.sin(th), cx = Math.cos(th);
      sp.setXYZ(i * 2, o.x, o.y, 0); sp.setXYZ(i * 2 + 1, o.x + sx * o.L, o.y - cx * o.L, 0);
      Q.setFromAxisAngle(V.set(0, 0, 1), th); sv.set(1, 1, 1); V.set(o.x + sx * (o.L + 1.9), o.y - cx * (o.L + 1.9), 0); M4.compose(V, Q, sv); this.cmesh.setMatrixAt(n++, M4);
    }
    for (i = 0; i < 9; i++) { o = this.strands[i]; th = 0.05 * Math.sin(wt * 0.6 + o.ph); Q.setFromAxisAngle(V.set(0, 0, 1), th + 0.5); sv.set(0.5, 0.42, 0.5); V.set(o.x + Math.sin(th) * o.L * 0.55, o.y - Math.cos(th) * o.L * 0.55, 0); M4.compose(V, Q, sv); this.cmesh.setMatrixAt(n++, M4); }
    for (i = 0; i < 12; i++) { var a = i / 12 * PI * 2 + 0.13; Q.setFromAxisAngle(V.set(0, 0, 1), a - PI / 2); sv.set(0.6, 0.5, 0.6); V.set(Math.cos(a) * (R + 2.1), Math.sin(a) * (R + 2.1), 0); M4.compose(V, Q, sv); this.cmesh.setMatrixAt(n++, M4); }
    for (i = 0; i < 6; i++) { o = this.floaters[i]; Q.setFromEuler(this._e.set(0.3 * Math.sin(o.ph), wt * o.sp + o.ph, 0.2)); sv.setScalar(o.s); V.copy(o.p); V.y += 1.2 * Math.sin(wt * 0.4 + o.ph); M4.compose(V, Q, sv); this.cmesh.setMatrixAt(n++, M4); }
    sp.needsUpdate = true; this.cmesh.instanceMatrix.needsUpdate = true; this.cmesh.geometry.attributes.aLit.needsUpdate = true;
    this.wu.uTime.value = wt; this.wu.uOn.value = ss(181, 189, t) * (0.55 + 0.45 * act); this.au.uTime.value = wt; this.au.uOn.value = ss(184, 192, t) * (0.35 + 0.5 * act);
    this.om.uniforms.uTime.value = wt * 0.22; this.om.uniforms.uOn.value = ss(178, 188, t) * (0.5 + 0.6 * act);
    for (i = 0; i < this.orbits.length; i++) this.orbits[i].rotation.z = wt * this.orbits[i].userData.sp + i;
    this.spark.u.uNow.value = t; this.spark.u.uTime.value = wt; this.spark.u.uOpacity.value = 0.9;
    this.halo.material.opacity = (0.05 + 0.3 * sat(act) * ss(160, 190, t) + 0.2 * aw) * ck; this.halo.scale.setScalar(130 + 60 * aw);
    this.coreGlow.material.opacity = (0.5 * sat(core) + 0.3 * aw) * ck; this.coreGlow.scale.setScalar(26 + 10 * core);
    this.ku.uRev.value = ss(181, 188.5, t); this.ku.uTime.value = wt; this.ku.uGain.value = 0.5 + 0.7 * act; this.circle.rotation.y = spin * 0.08; this.circle.visible = t > 180.5;
    this.pool.material.opacity = 0.32 * ss(165, 190, t) * sat(act) + 0.3 * aw;
    // 계단
    this.tu.uShown.value = C_STAIR(t) * (G.STEPS + 2); this.tu.uTime.value = wt; this.stairs.visible = t > 236 && t < T.after;
    // 각성
    for (i = 0; i < 4; i++) { k = t - LD.SHOCKS[i]; o = this.shocks[i]; var on = k > 0 && k < 9; o[0].visible = o[1].visible = on; if (on) { var rad = 4 + k * (i === 3 ? 150 : 95) * (1 - 0.03 * k), op2 = Math.exp(-k * 0.42) * 1.6; o[0].scale.set(rad, rad, 1); o[1].scale.set(rad * 1.25, 1, rad * 1.25); o[0].material.uniforms.uOn.value = op2; o[1].material.uniforms.uOn.value = op2 * 0.8; } }
    var pil = ss(T.burst + 0.3, T.burst + 1.6, t); lum('pillar', 0.5 * pil * (0.8 + 0.2 * Math.sin(wt * 5))); lum('pillarC', 0.9 * pil);
    for (i = 0; i < 8; i++) { o = this.pillars[i]; o.visible = pil > 0.001; o.scale.set(0.6 + 0.4 * Math.sin(wt * 2 + i), Math.max(0.001, ss(T.burst + 0.3 + i * 0.07, T.burst + 1.2 + i * 0.07, t)), 0.6 + 0.4 * Math.sin(wt * 2 + i)); }
    var bolt = t >= T.burst ? 0.45 + 0.55 * hit(T.burst, 0.5, t) + 0.5 * ss(T.final, T.after, t) : 0; this.bolts.visible = bolt > 0; lum('bolt', bolt);
    if (bolt > 0) {
      var bp = this.boltPos, w = 0, SEG = this.SEG;
      for (var arc = 0; arc < this.NA * 2; arc++) {
        var sd = Math.floor(wt * 15 + (arc >> 1) * 0.37) * 7.13 + (arc >> 1) * 31.7, ea = IL.hash(sd) * PI * 2, er = R * (0.9 + 0.5 * IL.hash(sd + 3)), ez = (IL.hash(sd + 5) - 0.5) * 8, sy0 = (IL.hash(sd + 7) - 0.5) * 2.2, px = 0, py = sy0, pz = 0, jit = arc & 1 ? 0.35 : 0;
        for (var s = 1; s <= SEG; s++) {
          var u = s / SEG, env = Math.sin(PI * u) * 2.6, nx = Math.cos(ea) * er * u + (IL.hash(sd + s * 1.7 + jit) - 0.5) * env, ny = sy0 * (1 - u) + Math.sin(ea) * er * u + (IL.hash(sd + s * 2.9 + jit) - 0.5) * env, nz = ez * u + (IL.hash(sd + s * 4.3 + jit) - 0.5) * env;
          bp[w++] = px; bp[w++] = py; bp[w++] = pz; bp[w++] = nx; bp[w++] = ny; bp[w++] = nz; px = nx; py = ny; pz = nz;
        }
      }
      this.bolts.geometry.attributes.position.needsUpdate = true;
    }
    var bk = Math.max(0, t - T.burst), b2 = Math.max(0, t - (T.final + 0.6));
    this.burst.points.visible = bk > 0; this.burst.u.uBurst.value = b2 > 0 ? 60 * (1 - Math.exp(-b2 * 1.4)) : 38 * (1 - Math.exp(-bk * 0.55)) * (1 - 0.82 * ss(274, 282, t)); this.burst.u.uTime.value = wt; this.burst.u.uOpacity.value = bk > 0 ? (S.close ? 0.35 : 0.8) : 0;
    var gs = ss(T.sync, T.sync + 2.5, t), fin = ss(T.final + 0.6, T.after, t);
    this.star.set(520 + 900 * fin, 0.85 * gs * (1 + 0.07 * Math.sin(wt * 4)) + fin, 0.28 * gs + 2.4 * fin, (0.75 * gs + 0.25 * fin) * ck, wt * 0.05); this.star.mesh.quaternion.copy(cam.quaternion);
    lum('struct', gs * (0.8 + 0.2 * Math.sin(wt * 3))); this.struct.visible = gs > 0.001; this.struct.rotation.z = wt * 0.06; this.struct.scale.setScalar(0.6 + 0.4 * gs);
    var ps = ss(T.sync, T.sync + 1.5, t); lum('poly', ps); for (i = 0; i < 3; i++) { o = this.polys[i]; o.visible = ps > 0.001; o.scale.setScalar(Math.max(0.001, ps)); o.quaternion.setFromAxisAngle(o.userData.ax, wt * o.userData.sp); }
    var rg = ss(246, 254, t) * (t >= T.touch && t < T.burst ? 0.5 : 1);
    for (i = 0; i < 3; i++) { o = this.rings[i]; lum('ring' + i, rg * (0.7 + 0.5 * aw)); o.visible = rg > 0.001; o.scale.setScalar(Math.max(0.001, ss(246 + i * 2, 250 + i * 2, t)) * (1 + 0.5 * aw)); o.rotation.set(1.1 + i * 0.7 + 0.3 * Math.sin(wt * 0.6 + i), wt * (0.7 - i * 0.45) + i, 0); }
    this.swordGlow.material.opacity = (0.16 * ss(236, 255, t) + 0.4 * aw * (1 - 0.5 * ss(T.sync, T.sync + 1, t))) * (S.close && t > T.burst ? 0.3 : 1); this.swordGlow.scale.setScalar(5 + 9 * aw);
  };
})(window);
