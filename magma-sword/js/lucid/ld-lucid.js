/*
 * ld-lucid.js — 자각몽의 세계 (110초 ~): 끝없는 남색 공간 · 성운 · 거울 같은 바닥 · 떠 있는 기하 구조물
 * ------------------------------------------------------------------
 * 원점에는 천체 구조물(ld-guardian.js)이 떠 있고, 플레이어는 +Z 먼 곳에서 그쪽으로 걸어온다.
 *   update(S): S = { t, wt, pp, camera, rig, act(구조물의 밝기), boost(각성 뒤의 하늘 밝기) }
 *   LD.crystalMat(): 수정 재질 (인스턴스마다 aLit 로 켜지는 정도를 준다) — 구조물의 수정도 같이 쓴다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, IL = global.IL, LD = global.LD, T = LD.T, ss = IL.ss, lerp = IL.lerp, col = IL.col, V3 = THREE.Vector3, PI = Math.PI, SH = IL.shared, G = LD.G;

  var MOOD = LD.track([
    [110, { Fog: 0x070826, fogD: 0.0011, Hs: 0x5f59cc, Hg: 0x271c5a, hI: 0.85, Dc: 0xcdbcff, dI: 0.95, wave: 1.3 }],
    [158, {}], [162, { hI: 0.55, dI: 0.6, wave: 0.5 }], [175, {}],
    [190, { Hs: 0x7c68e6, hI: 0.75, dI: 0.8, wave: 1.2 }], [210, {}],
    [216, { Hs: 0x3b3690, hI: 0.34, dI: 0.3, wave: 0.4 }], [235, {}],
    [255, { Hs: 0x6a5ad6, hI: 0.6, dI: 0.6, wave: 0.9 }], [T.burst, {}],
    [T.burst + 0.5, { Hs: 0xbfa6ff, Hg: 0x5a3a9a, hI: 0.85, Dc: 0xffffff, dI: 1.0, wave: 2.2 }], [285, {}]
  ]);

  LD.crystalMat = function () {
    var u = { uA: { value: col(LD.PAL.violet, 1.5) }, uB: { value: col(0xffffff, 2.6) }, uFogC: SH.uFogC, uFogD: SH.uFogD };
    return new THREE.ShaderMaterial({ uniforms: u, extensions: { derivatives: true },
      vertexShader: 'attribute float aLit; varying vec3 vW; varying float vLit; varying float vFogZ; void main() { vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; vLit = aLit; vec4 mv = viewMatrix * w; vFogZ = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: [IL.FOG_PARS, 'uniform vec3 uA; uniform vec3 uB; varying vec3 vW; varying float vLit;', 'void main() {',
        '  vec3 N = normalize(cross(dFdx(vW), dFdy(vW))), V = normalize(cameraPosition - vW); float f = pow(clamp(1.0 - abs(dot(N, V)), 0.0, 1.0), 2.0);',
        '  float fac = fract(sin(dot(floor(N * 3.0 + 0.5), vec3(12.9, 78.2, 37.7))) * 43758.5);',                         // 깎인 면마다 조금씩 다르게
        '  vec3 c = mix(vec3(0.02, 0.02, 0.07), vec3(0.16, 0.13, 0.36), N.y * 0.5 + 0.5) * (0.5 + fac) + vec3(0.5, 0.55, 0.9) * f * 0.5;',
        '  c += mix(uA, uB, f * 0.7 + fac * 0.3) * vLit * (1.6 + 1.2 * fac);',
        '  ' + IL.FOG_F + ' gl_FragColor = vec4(mix(c, uFogC, fogF), 1.0);', '}'].join('\n') });
  };
  LD.cometMat = function (hex, k) {    // 고리를 따라 도는 빛 (uv.x = 고리를 한 바퀴)
    return new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uOn: { value: 1 }, uCol: { value: col(hex, k) } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, vertexShader: IL.UV_VS,
      fragmentShader: 'uniform float uTime; uniform float uOn; uniform vec3 uCol; varying vec2 vUv;\nvoid main() { float h = pow(fract(vUv.x * 2.0 - uTime), 22.0), h2 = pow(fract(vUv.x - uTime * 0.37 + 0.4), 60.0); gl_FragColor = vec4((uCol * (0.16 + 1.5 * h) + vec3(2.4) * (h * h + h2)) * uOn, 1.0); }' });
  };

  LD.Lucid = function () {
    var g = this.group = new THREE.Group(), r = IL.rng(2410), q = IL.q, i, m, M4 = new THREE.Matrix4(), pv = new V3(), Q = new THREE.Quaternion(), E = new THREE.Euler();
    // ---- 하늘: 성운과 멀리 떠 있는 거대한 천체 ----
    var su = this.su = { uTime: { value: 0 }, uA: { value: col(LD.PAL.violet) }, uB: { value: col(LD.PAL.pink) }, uBoost: { value: 0 } };
    var sky = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), new THREE.ShaderMaterial({ uniforms: su, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); gl_Position = p.xyww; }',
      fragmentShader: [IL.GLSL_NOISE, 'uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform float uBoost; varying vec3 vD;', 'void main() {',
        '  vec3 d = normalize(vD);',
        '  vec3 c = mix(vec3(0.004, 0.006, 0.03), vec3(0.014, 0.018, 0.085), smoothstep(-0.25, 0.6, d.y));',
        '  float n = ilfbm(d * 2.1 + vec3(0.0, uTime * 0.003, 0.0)), n2 = ilfbm(d * 4.4 + 11.0 + n);',
        '  float band = exp(-pow(dot(d, normalize(vec3(0.34, 0.8, -0.22))) * 2.6, 2.0));',                                 // 하늘을 가로지르는 성운의 띠
        '  float neb = smoothstep(0.4, 0.86, n) * (0.35 + band);',
        '  c += uA * neb * 0.42 + uB * smoothstep(0.52, 0.9, n2) * neb * 0.5 + vec3(0.1, 0.2, 0.7) * smoothstep(0.5, 0.82, ilfbm(d * 1.5 + 30.0)) * 0.1;',
        '  c *= 1.0 + 1.6 * uBoost;',
        // 거대한 천체 (고리를 두른 행성)
        '  vec3 pc = normalize(vec3(-0.6, 0.31, -0.74)); vec3 tx = normalize(cross(vec3(0.0, 1.0, 0.0), pc)), ty = cross(pc, tx);',
        '  vec2 q = vec2(dot(d, tx), dot(d, ty)) / 0.17; float rr = length(q), front = step(0.0, dot(d, pc));',
        '  vec2 rq = vec2(q.x * 0.94 + q.y * 0.34, (q.y * 0.94 - q.x * 0.34) * 3.6); float rl = length(rq);',
        '  float ring = smoothstep(1.32, 1.4, rl) * smoothstep(2.25, 2.1, rl) * (0.45 + 0.55 * sin(rl * 46.0)) * front;',
        '  if (rr < 1.0 && front > 0.5) {',
        '    float z = sqrt(1.0 - rr * rr); vec3 nn = vec3(q, z); float lit = max(dot(nn, normalize(vec3(0.62, 0.48, 0.3))), 0.0);',
        '    vec3 pcol = mix(vec3(0.1, 0.05, 0.24), vec3(0.55, 0.32, 0.75), ilfbm(vec3(q.y * 5.0 + q.x, q.x * 1.3, 3.0))) * (0.03 + lit) + vec3(0.6, 0.5, 1.0) * pow(1.0 - z, 3.0) * (0.15 + lit);',
        '    c = mix(pcol, c * 0.3 + vec3(0.5, 0.4, 0.8) * ring * 0.5, ring * step(0.0, -(q.y * 0.94 - q.x * 0.34)) * 0.8);',
        '  } else c += vec3(0.6, 0.48, 0.95) * ring * 0.42 + vec3(0.3, 0.2, 0.6) * exp(-max(rr - 1.0, 0.0) * 5.0) * 0.3 * front;',
        '  gl_FragColor = vec4(c, 1.0);', '}'].join('\n') }));
    sky.frustumCulled = false; sky.renderOrder = -10; g.add(sky);
    var stars = this.stars = new IL.StarField(Math.floor(1700 * q.part), { seed: 61, size: 3.2, color: col(0xe6dcff), place: function (n, rr, o) { var d = new V3(rr() - 0.5, rr() * 0.95 - 0.15, rr() - 0.5).normalize().multiplyScalar(900); o[0] = d.x; o[1] = d.y; o[2] = d.z; o[3] = -10; } });
    g.add(stars.points);

    // ---- 바닥: 별빛과 구조물이 비치는 검은 거울 · 번져 나가는 에너지의 물결 ----
    var fu = this.fu = { uTime: { value: 0 }, uCore: { value: new V3(0, G.H, 0) }, uRing: { value: G.R }, uAct: { value: 0 }, uWave: { value: 1 }, uPl: { value: new V3() }, uA: su.uA, uFogC: SH.uFogC, uFogD: SH.uFogD };
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-PI / 2), new THREE.ShaderMaterial({ uniforms: fu, vertexShader: LD.W_VS,
      fragmentShader: [IL.GLSL_NOISE, LD.H, IL.FOG_PARS, 'uniform float uTime; uniform vec3 uCore; uniform float uRing; uniform float uAct; uniform float uWave; uniform vec3 uPl; uniform vec3 uA; varying vec3 vW;', 'void main() {',
        '  vec2 p = vW.xz; vec3 V = normalize(cameraPosition - vW); float rb = length(p);',
        '  vec3 N = normalize(vec3(sin(rb * 0.9 - uTime * 1.2) * 0.012 + 0.03 * (iln(vec3(p * 0.35, uTime * 0.25)) - 0.5), 1.0, 0.03 * (iln(vec3(p * 0.35 + 7.0, uTime * 0.2)) - 0.5)));',
        '  vec3 R = reflect(-V, N); float fr = 0.04 + 0.96 * pow(clamp(1.0 - V.y, 0.0, 1.0), 5.0);',
        '  vec3 sky = mix(vec3(0.014, 0.018, 0.085), vec3(0.004, 0.006, 0.03), clamp(R.y, 0.0, 1.0)) + uA * smoothstep(0.42, 0.85, ilfbm(R * 2.1)) * 0.4;',
        '  vec2 sg = R.xz / (R.y + 0.2) * 22.0; float hs = h2(floor(sg));',
        '  float st = step(0.984, hs) * (0.55 + 0.45 * sin(uTime * 1.5 + hs * 50.0)) * smoothstep(0.5, 0.12, length(fract(sg) - 0.5));',
        '  vec3 c = vec3(0.004, 0.005, 0.02) + fr * (sky + vec3(0.85, 0.8, 1.0) * st * 1.3);',
        '  if (abs(R.z) > 0.001) { float tt = (uCore.z - vW.z) / R.z; if (tt > 0.0) {',                                    // 구조물의 고리와 핵이 바닥에 비친다
        '    vec2 qq = (vW + R * tt).xy - uCore.xy; float rl = length(qq);',
        '    c += fr * uAct * (vec3(0.75, 0.6, 1.6) * (exp(-abs(rl - uRing) * 0.9) + 0.35 * exp(-abs(rl - uRing * 1.17) * 1.6)) * 1.6 + vec3(1.3, 1.1, 1.9) * exp(-rl * 0.22) * 1.4) * exp(-tt * 0.004); } }',
        '  c += vec3(0.42, 0.2, 0.95) * uAct * exp(-rb / 46.0) * (0.25 + 0.9 * ilfbm(vec3(p * 0.06, uTime * 0.12))) * 0.55;',  // 바닥으로 번지는 보랏빛
        '  float wv = 0.0; for (int i = 0; i < 4; i++) { float Rk = mod(uTime * 26.0 + float(i) * 175.0, 700.0); wv += exp(-pow((rb - Rk) / 2.2, 2.0)) * (1.0 - Rk / 700.0); }',
        '  c += vec3(0.6, 0.4, 1.4) * wv * uWave;',
        '  vec2 dp = p - uPl.xz; c += vec3(0.25, 0.2, 0.5) * exp(-dot(dp, dp) * 0.4) * 0.22 * step(abs(uPl.y), 0.5);',
        '  ' + IL.FOG_F + ' gl_FragColor = vec4(mix(c, uFogC, fogF), 1.0);', '}'].join('\n') }));
    floor.frustumCulled = false; g.add(floor);

    // ---- 떠 있는 기하 구조물 (반투명한 면 + 빛나는 모서리) ----
    var wireM = new THREE.LineBasicMaterial({ color: col(LD.PAL.lav, 1.5), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    var faceM = new THREE.MeshBasicMaterial({ color: col(0x7a66e0), transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    var makers = [function (s) { return new THREE.OctahedronGeometry(s); }, function (s) { return new THREE.IcosahedronGeometry(s, 0); }, function (s) { return new THREE.TetrahedronGeometry(s * 1.2); }, function (s) { return new THREE.BoxGeometry(s * 1.3, s * 1.3, s * 1.3); }, function (s) { return new THREE.DodecahedronGeometry(s); }];
    this.shapes = [];
    function shape(kind, s, x, y, z) {
      var o = new THREE.Group(), geo = makers[kind](s);
      o.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), wireM), new THREE.Mesh(geo, faceM));
      if (kind !== 2) { var in2 = makers[(kind + 1) % 5](s * 0.42); o.add(new THREE.LineSegments(new THREE.EdgesGeometry(in2), wireM)); in2.dispose(); }
      var sp = IL.sprite(IL.glowTex(), col(LD.PAL.lav), 0.35, s * 1.6); o.add(sp);
      o.position.set(x, y, z); o.userData = { ax: new V3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), sp: (0.04 + r() * 0.1) * (r() > 0.5 ? 1 : -1), y: y, ph: r() * 6 };
      g.add(o); return o;
    }
    for (i = 0; i < 14; i++) this.shapes.push(shape(i % 5, 2.5 + r() * 7, (i % 2 ? 1 : -1) * (12 + r() * 70), 8 + r() * 46, 545 - i * 9 - r() * 6));          // 걷는 길 둘레
    for (i = 0; i < 16; i++) { var a = r() * 6.283, d = 110 + r() * 300; var sx = Math.cos(a) * d, sz = Math.sin(a) * d * 0.8 + 40; if (sz > -40 && Math.abs(sx) < 90) sx = (sx < 0 ? -1 : 1) * (90 + r() * 120); this.shapes.push(shape(i % 5, 8 + r() * 26, sx, 30 + r() * 130, sz)); }

    // ---- 느리게 도는 수정 · 희미한 빛의 선 ----
    var cm = this.cm = LD.crystalMat(); this.cry = [];
    var cmesh = this.cmesh = new THREE.InstancedMesh(LD.crystal(1, 6), cm, 18), lit = new Float32Array(18); cmesh.frustumCulled = false; g.add(cmesh);
    for (i = 0; i < 18; i++) { this.cry.push({ p: new V3((i % 2 ? 1 : -1) * (5 + r() * 26), 2.5 + r() * 14, 532 - i * 4.4), s: 0.35 + r() * 1.1, sp: 0.1 + r() * 0.25, tilt: (r() - 0.5) * 0.8, ph: r() * 6 }); lit[i] = 0.02 + r() * 0.07; }
    cmesh.geometry.setAttribute('aLit', new THREE.InstancedBufferAttribute(lit, 1));
    var beams = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.13, 500, 5, 1, true), LD.add(LD.PAL.violet, 0.5, { opacity: 0.5 }), 22); beams.frustumCulled = false; g.add(beams);
    for (i = 0; i < 22; i++) { var a2 = r() * 6.283, d2 = i < 10 ? 20 + r() * 80 : 90 + r() * 260; M4.compose(pv.set(i < 10 ? (i % 2 ? 1 : -1) * d2 : Math.cos(a2) * d2, 250, i < 10 ? 540 - i * 9 : Math.sin(a2) * d2), Q.identity(), new V3(1 + r() * 2, 1, 1 + r() * 2)); beams.setMatrixAt(i, M4); }

    // ---- 하늘을 가로지르는 빛의 궤도 ----
    this.orbits = []; var om = this.om = LD.cometMat(LD.PAL.lav, 1.3);
    [[330, 1.25, 0.2, 0.014], [470, 1.0, -0.5, -0.01], [620, 1.42, 0.9, 0.008], [820, 0.8, 0.3, -0.006], [1050, 1.15, -0.2, 0.005]].forEach(function (d, n) {
      var geo = new THREE.TorusGeometry(d[0], 0.9, 4, 300), uv = geo.attributes.uv; for (var j = 0; j < uv.count; j++) uv.setX(j, uv.getX(j) + n * 0.37);
      var o = new THREE.Mesh(geo, om); o.rotation.set(d[1], d[2], 0); o.position.y = G.H; o.userData.sp = d[3]; o.frustumCulled = false; g.add(o); this.orbits.push(o);
    }, this);
    this.dust = new IL.Dust(Math.floor(1000 * q.part), 34, { seed: 13, size: 0.06, color: col(LD.PAL.lav, 1.6), drift: [0.04, 0.1, 0.03] }); g.add(this.dust.points);
    this._m = M4; this._q = Q; this._e = E; this._s = new V3(); this._p = pv;
  };

  LD.Lucid.prototype.update = function (S) {
    var t = S.t, wt = S.wt, cam = S.camera, rig = S.rig, m = MOOD(t), i, o;
    SH.uFogC.value.copy(m.Fog); SH.uFogD.value = m.fogD;
    rig.hemi.color.copy(m.Hs); rig.hemi.groundColor.copy(m.Hg); rig.hemi.intensity = m.hI; rig.dir.color.copy(m.Dc); rig.dir.intensity = m.dI;
    this.su.uTime.value = wt; this.su.uBoost.value = S.boost || 0;
    this.stars.points.position.copy(cam.position); this.stars.u.uTime.value = wt;
    var fu = this.fu; fu.uTime.value = wt; fu.uAct.value = S.act || 0; fu.uWave.value = m.wave; fu.uPl.value.copy(S.pp);
    for (i = 0; i < this.shapes.length; i++) { o = this.shapes[i]; o.quaternion.setFromAxisAngle(o.userData.ax, o.userData.ph + wt * o.userData.sp); o.position.y = o.userData.y + 1.2 * Math.sin(wt * 0.25 + o.userData.ph); }
    var near = t < T.guardian + 2; this.cmesh.visible = near;
    if (near) { for (i = 0; i < this.cry.length; i++) { o = this.cry[i]; this._s.set(o.s, o.s, o.s); this._q.setFromEuler(this._e.set(o.tilt, o.ph + wt * o.sp, o.tilt * 0.5)); this._p.copy(o.p); this._p.y += 0.5 * Math.sin(wt * 0.4 + o.ph); this._m.compose(this._p, this._q, this._s); this.cmesh.setMatrixAt(i, this._m); } this.cmesh.instanceMatrix.needsUpdate = true; }
    this.om.uniforms.uTime.value = wt * 0.05; this.om.uniforms.uOn.value = 0.7 + 1.2 * (S.boost || 0);
    for (i = 0; i < this.orbits.length; i++) this.orbits[i].rotation.z = wt * this.orbits[i].userData.sp;
    this.dust.u.uTime.value = wt; this.dust.u.uCam.value.copy(cam.position);
  };
})(window);
