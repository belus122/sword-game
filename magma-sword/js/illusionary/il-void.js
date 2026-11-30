/*
 * il-void.js — DIGITAL VOID (네 번째 세계 · 디지털 드림 · 현실 붕괴) / THE UNKNOWN / 재구성 효과 / 1인칭 손
 * ------------------------------------------------------------------
 *   IL.Void(env)     36~78초: 끝없는 검은 공간의 거대한 파란 원형 구조물. 44초부터 창과 글자가 떠오르고, 60초부터 부서진다.
 *   IL.Unknown(env)  78초~: 정적 뒤에 드러나는 새 공간. 흰 별을 파란 기하 구조물과 여러 궤도가 둘러싼다.
 *   IL.Recon()       98초~: 디지털 파편이 검의 윤곽으로 모여들고, 원형 인터페이스와 별빛이 검 둘레를 돈다.
 *   IL.Hand(env)     마지막에 검을 쥐는 손 (카메라의 자식).
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, IL = global.IL, V3 = THREE.Vector3, PI = Math.PI, ss = IL.ss, sat = IL.sat, lerp = IL.lerp, col = IL.col, SH = IL.shared, T = IL.T;

  // ---- 토막 난 고리: 토막마다 따로 움직일 수 있다 (균열 · 붕괴) ----
  function SegRing(R, tube, n, fill, depth, solidMat, lineMat, seed) {
    var arc = PI * 2 / n * fill, r = IL.rng(seed), i;
    var sg = IL.xf(new THREE.TorusGeometry(R, tube, 6, 5, arc), 0, 0, 0, 0, 0, 0, 1, 1, depth);
    var lw = Math.max(0.12, tube * 0.07);
    var lg = IL.merge([new THREE.TorusGeometry(R - tube * 1.1, lw, 4, 5, arc), new THREE.TorusGeometry(R + tube * 1.1, lw, 4, 5, arc)]);
    this.solid = new THREE.InstancedMesh(sg, solidMat, n); this.line = new THREE.InstancedMesh(lg, lineMat, n);
    this.solid.frustumCulled = this.line.frustumCulled = false;
    this.group = new THREE.Group(); this.group.add(this.solid, this.line);
    this.n = n; this.R = R; this.arc = arc; this.seed = [];
    for (i = 0; i < n; i++) this.seed.push([r(), r(), r(), r(), new V3(r() - 0.5, r() - 0.5, r() - 0.5).normalize()]);
    this._m = new THREE.Matrix4(); this._a = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._c = new V3(); this._o = new V3(); this._one = new V3(1, 1, 1);
  }
  SegRing.prototype.set = function (rot, crack, brk, t) {
    var n = this.n, R = this.R, i, s, a, mid, m = this._m, A = this._a, c = this._c, o = this._o;
    for (i = 0; i < n; i++) {
      s = this.seed[i]; a = i / n * PI * 2 + rot; mid = a + this.arc / 2;
      var jolt = IL.hash(Math.floor(t * 8) * 3.1 + i * 9.7) > 0.86 ? 1 : 0;                                  // 균열: 토막이 순간순간 튄다
      var rad = crack * ((s[0] - 0.5) * 11 + jolt * (s[1] - 0.5) * 16) + Math.pow(brk, 1.4) * (140 + 520 * s[0]);
      var dz = crack * ((s[2] - 0.5) * 9 + jolt * (s[3] - 0.5) * 12) + brk * (s[2] - 0.5) * 700;
      c.set(Math.cos(mid) * R, Math.sin(mid) * R, 0);
      o.set(Math.cos(mid) * (R + rad), Math.sin(mid) * (R + rad), dz);
      this._q.setFromAxisAngle(s[4], crack * (s[1] - 0.5) * 0.25 + brk * (2 + 7 * s[3]));
      m.compose(o, this._q, this._one); A.makeTranslation(-c.x, -c.y, -c.z); m.multiply(A); A.makeRotationZ(a); m.multiply(A);
      this.solid.setMatrixAt(i, m); this.line.setMatrixAt(i, m);
    }
    this.solid.instanceMatrix.needsUpdate = true; this.line.instanceMatrix.needsUpdate = true;
  };

  // ==================================================================
  // WORLD 04 — DIGITAL VOID
  // ==================================================================
  IL.Void = function (env) {
    var grp = this.group = new THREE.Group(); grp.name = 'void';
    var r = IL.rng(4004), q = IL.q, i, j;
    this.fog = [0x000000, 0];
    var metal = this.metal = new THREE.MeshStandardMaterial({ color: col(0x0e2a70), metalness: 0.85, roughness: 0.34, envMap: env, envMapIntensity: 1.2, emissive: col(IL.PAL.blue), emissiveIntensity: 0.3, flatShading: true });
    var lineB = this.lineB = new THREE.MeshBasicMaterial({ color: col(IL.PAL.blue, 3) }), lineW = new THREE.MeshBasicMaterial({ color: col(0xdfeaff, 2.4) });

    // 원형 구조물: 겹겹의 토막 난 고리 (축은 Z)
    var gate = this.gate = new THREE.Group(); grp.add(gate);
    this.rings = [new SegRing(100, 5, 48, 0.86, 1.8, metal, lineB, 1), new SegRing(64, 2.6, 16, 0.6, 1.5, metal, lineW, 2), new SegRing(141, 1.7, 72, 0.5, 1.2, metal, lineB, 3), new SegRing(190, 0.9, 24, 0.9, 1, metal, lineB, 4)];
    this.rings.forEach(function (s) { gate.add(s.group); });
    this.rimMat = new THREE.MeshBasicMaterial({ color: col(IL.PAL.blue, 1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    var far = []; [[262, 0.38], [330, 0.26], [420, 0.2]].forEach(function (d) { far.push(new THREE.TorusGeometry(d[0], d[1], 4, 160)); });
    for (i = 0; i < 16; i++) { var sa = i / 16 * PI * 2; far.push(IL.xf(new THREE.BoxGeometry(70, 0.5, 0.5), Math.cos(sa) * 228, Math.sin(sa) * 228, 0, 0, 0, sa)); }
    this.farLines = new THREE.Mesh(IL.merge(far), this.rimMat); gate.add(this.farLines);
    this.crackGlow = new THREE.Mesh(new THREE.TorusGeometry(100, 2.2, 6, 120), new THREE.MeshBasicMaterial({ color: col(0xffffff, 0), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); gate.add(this.crackGlow);
    this.heart = IL.sprite(IL.glowTex(), col(IL.PAL.blue), 0.25, 260); gate.add(this.heart);

    // 떠 있는 기하 조각 (속이 찬 것 + 선으로만 된 것)
    var geos = [new THREE.OctahedronGeometry(1, 0), new THREE.TetrahedronGeometry(1, 0), new THREE.BoxGeometry(1.3, 1.3, 1.3)];
    var NS = Math.floor(60 * (0.5 + 0.5 * q.detail)), wire = new THREE.MeshBasicMaterial({ color: col(IL.PAL.blue, 1.7), wireframe: true });
    this.shards = [];
    for (j = 0; j < 3; j++) {
      var sm = new THREE.InstancedMesh(geos[j], metal, NS), wm = new THREE.InstancedMesh(geos[j], wire, NS), list = [];
      for (i = 0; i < NS; i++) {
        var p = new V3(), inner = i % 5 === 0;
        do {
          if (inner) p.set((r() - 0.5) * 200, (r() - 0.5) * 200, (r() < 0.5 ? -1 : 1) * (40 + r() * 120));
          else p.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(340 + r() * 620);
        } while (!inner && Math.abs(p.x) < 90 && Math.abs(p.y) < 90 && p.z > 0);                              // 돌진하는 길은 비워 둔다
        var s = inner ? 2 + r() * 5 : 8 + r() * r() * 46;
        list.push({ p: p, ax: new V3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), sp: 0.1 + r() * 0.5, s: new V3(s * (0.6 + r()), s * (0.6 + r() * 1.6), s * (0.6 + r())), ph: r() * 6.28, k: r(), solid: r() < 0.55 });
      }
      sm.frustumCulled = wm.frustumCulled = false; grp.add(sm, wm);
      this.shards.push({ solid: sm, wire: wm, list: list });
    }
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new V3(); this._s = new V3(); this._z = new V3(0, 0, 0);

    // 흰 별 · 빛의 궤적
    this.stars = new IL.StarField(Math.floor(3600 * q.part), { seed: 41, size: 24, place: function (n, rr, o) { var d = new V3(rr() - 0.5, rr() - 0.5, rr() - 0.5).normalize().multiplyScalar(2700 + rr() * 800); o[0] = d.x; o[1] = d.y; o[2] = d.z; o[3] = -1e6; } });
    grp.add(this.stars.points);
    var NTR = Math.floor(760 * q.part), tp = new Float32Array(NTR * 6), tcol = new Float32Array(NTR * 6);
    for (i = 0; i < NTR; i++) {
      var ta = r() * 6.28, tr = 46 + Math.pow(r(), 0.7) * 640, tz = -700 + r() * 3300, tl = 50 + r() * 240, tb = r() < 0.6 ? [0.25, 0.5, 1.6] : [1.3, 1.4, 1.6];
      tp[i * 6] = tp[i * 6 + 3] = Math.cos(ta) * tr; tp[i * 6 + 1] = tp[i * 6 + 4] = Math.sin(ta) * tr; tp[i * 6 + 2] = tz; tp[i * 6 + 5] = tz + tl;
      tcol[i * 6] = tb[0]; tcol[i * 6 + 1] = tb[1]; tcol[i * 6 + 2] = tb[2];           // 머리는 밝고 꼬리는 어둠 속으로 사라진다
    }
    var tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
    this.trails = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.trails.frustumCulled = false; grp.add(this.trails);

    // 아득히 아래의 격자
    this.gridU = { uOpacity: { value: 1 } };
    var grid = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000), new THREE.ShaderMaterial({
      uniforms: this.gridU, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      vertexShader: 'varying vec3 vW; varying float vZ; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vZ = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uOpacity; varying vec3 vW; varying float vZ;\nvoid main() { vec2 g = abs(fract(vW.xz / 90.0 + 0.5) - 0.5) * 90.0; float ln = 1.0 - smoothstep(0.0, 1.2 + 0.005 * vZ, min(g.x, g.y)); gl_FragColor = vec4(vec3(0.03, 0.13, 0.6) * ln * exp(-vZ * 0.0009) * uOpacity, 1.0); }'
    }));
    grid.rotation.x = -PI / 2; grid.position.y = -330; grp.add(grid);

    // 여러 겹의 궤도를 이루는 별들 (44초~)
    var NO = 6, PER = Math.floor(46 * (0.5 + 0.5 * q.part)), op = new Float32Array(NO * PER * 3), orb = new Float32Array(NO * PER * 4);
    for (j = 0; j < NO; j++) {
      var orad = 28 + j * 13 + r() * 4, tx = (r() - 0.5) * 2.4 + PI / 2, ty = r() * 6.28, osp = (j % 2 ? -1 : 1) * (0.5 - j * 0.05);
      for (i = 0; i < PER; i++) { var n = j * PER + i; op[n * 3] = osp; op[n * 3 + 1] = 2 + r() * r() * 7; op[n * 3 + 2] = r(); orb[n * 4] = orad; orb[n * 4 + 1] = i / PER * 6.283 + r() * 0.05; orb[n * 4 + 2] = tx; orb[n * 4 + 3] = ty; }
    }
    var og = new THREE.BufferGeometry(); og.setAttribute('position', new THREE.BufferAttribute(op, 3)); og.setAttribute('aOrb', new THREE.BufferAttribute(orb, 4));
    this.orbU = { uMap: { value: IL.flareTex() }, uTime: { value: 0 }, uForm: { value: 0 }, uBurst: { value: 0 }, uOpacity: { value: 0 }, uScale: SH.uScale };
    this.orbits = new THREE.Points(og, new THREE.ShaderMaterial({
      uniforms: this.orbU, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      vertexShader: [
        'attribute vec4 aOrb; uniform float uTime; uniform float uForm; uniform float uBurst; uniform float uScale; varying float vK;',
        'void main() {',
        '  float th = aOrb.y + uTime * position.x;',
        '  vec3 p = vec3(cos(th), 0.0, sin(th)) * aOrb.x;',
        '  float cx = cos(aOrb.z), sx = sin(aOrb.z); p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);',
        '  float cy = cos(aOrb.w), sy = sin(aOrb.w); p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);',
        '  vec3 scat = (vec3(fract(position.z * 13.1), fract(position.z * 7.7), fract(position.z * 3.3)) - 0.5) * 420.0;',
        '  p = mix(scat, p, uForm) * (1.0 + uBurst * (1.0 + 9.0 * position.z));',                                  // 흩어져 있다가 궤도로 모이고, 붕괴에서 튕겨 나간다
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  gl_PointSize = clamp(position.y * uScale / max(-mv.z, 0.01) * (0.8 + 0.2 * sin(uTime * 3.0 + position.z * 40.0)), 0.0, 140.0); vK = position.z;',
        '  gl_Position = projectionMatrix * mv;',
        '}'].join('\n'),
      fragmentShader: 'uniform sampler2D uMap; uniform float uOpacity; varying float vK;\nvoid main() { float m = texture2D(uMap, gl_PointCoord).a; gl_FragColor = vec4(mix(vec3(1.5), vec3(0.3, 0.6, 2.0), step(0.7, vK)) * m * uOpacity, 1.0); }'
    }));
    this.orbits.frustumCulled = false; grp.add(this.orbits);

    // 떠오르는 옛 웹 창 (늘 카메라를 본다)
    var wins = this.wins = new IL.Windows(40, true);
    for (i = 0; i < 36; i++) {
      var wf = i / 36, wa = 0.25 + wf * 3.1 + (r() - 0.5) * 0.3, wr = 130 + r() * 120, wy = -80 + r() * 170;
      wins.add(new V3(Math.sin(wa) * wr, wy, Math.cos(wa) * wr), new THREE.Quaternion(), 20 + r() * r() * 34, Math.floor(r() * 16), T.dream + 1 + wf * 13.5 + r() * 0.6, r());
    }
    grp.add(wins.finish());

    // 화면을 스치는 글자 (카메라의 자식으로 붙인다)
    this.words = new THREE.Group(); this.wordMesh = [];
    var WP = [[0, 0.3, -9, 2.3], [-1.6, -1.3, -9, 2.6], [1.2, 1.1, -9, 2.2], [0, -0.2, -8, 2.5]], self = this;
    IL.WORDS.forEach(function (w, n) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(4, 1), new THREE.MeshBasicMaterial({ map: IL.wordTex(w[1]), color: col(0xffffff, 0.95), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false }));
      m.position.set(WP[n][0], WP[n][1], WP[n][2]); m.userData.s = WP[n][3]; m.visible = false; m.renderOrder = 9; m.frustumCulled = false; self.words.add(m); self.wordMesh.push(m);
    });

    // 붕괴: 고리에서 쏟아져 나오는 픽셀
    var NP = Math.floor(5200 * q.part), pp = new Float32Array(NP * 3), px = new Float32Array(NP * 4);
    for (i = 0; i < NP; i++) { var d = new V3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(); pp[i * 3] = d.x; pp[i * 3 + 1] = d.y; pp[i * 3 + 2] = d.z; px[i * 4] = r() * 6.283; px[i * 4 + 1] = r(); px[i * 4 + 2] = 0.3 + r() * 1.4; px[i * 4 + 3] = r(); }
    var pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('aPx', new THREE.BufferAttribute(px, 4));
    this.pixU = { uT: { value: 0 }, uScale: SH.uScale };
    this.pixels = new THREE.Points(pg, new THREE.ShaderMaterial({
      uniforms: this.pixU, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      vertexShader: [
        'attribute vec4 aPx; uniform float uT; uniform float uScale; varying vec3 vC;',
        'void main() {',
        '  float age = uT - aPx.y * 10.0, life = clamp(1.0 - age / 6.5, 0.0, 1.0);',
        '  vec3 o = vec3(cos(aPx.x), sin(aPx.x), 0.0) * (100.0 + (aPx.w - 0.5) * 16.0); o.z = (fract(aPx.w * 7.0) - 0.5) * 14.0;',
        '  vec3 p = o + position * aPx.z * pow(max(age, 0.0), 1.3) * 30.0;',
        '  p = floor(p / 3.0 + 0.5) * 3.0;',                                                                         // 격자에 맞춰 움직인다 (디지털 조각)
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  gl_PointSize = clamp((1.2 + 3.4 * fract(aPx.w * 13.0)) * uScale / max(-mv.z, 0.01) * life * step(0.0, age), 0.0, 60.0);',
        '  vC = mix(vec3(0.2, 0.5, 1.9), vec3(1.6), step(0.6, fract(aPx.w * 5.0))) * life;',
        '  gl_Position = projectionMatrix * mv;',
        '}'].join('\n'),
      fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }'
    }));
    this.pixels.frustumCulled = false; this.pixels.userData.full = NP; grp.add(this.pixels);

    // 불규칙하게 터지는 별
    this.bursts = [];
    [62.3, 63.1, 64.6, 65.0, 66.2, 66.5, 67.4, 68.0, 68.9, 69.3, 70.6, 71.2, 71.5, 72.8, 73.6, 74.1, 74.9, 75.3, 75.8, 76.1].forEach(function (tb, n) {
      var s = IL.sprite(IL.flareTex(), n % 3 ? col(0xffffff, 1.5) : col(IL.PAL.sky, 1.5), 0, 1);
      s.position.set((r() - 0.5) * 300, (r() - 0.5) * 220, (r() - 0.5) * 300); s.visible = false; grp.add(s);
      self.bursts.push({ s: s, t: tb, k: 0.6 + r() * 1.2 });
    });
    this.dust = new IL.Dust(Math.floor(1200 * q.part), 220, { size: 0.5, color: col(0x9fc4ff, 1.2), drift: [0, 0, 0], square: true, seed: 13 }); grp.add(this.dust.points);
  };
  IL.Void.prototype.update = function (S) {
    var wt = S.wt, rig = S.rig, i, j, c = S.camera.position;
    var crack = ss(T.crack, T.shatter - 0.4, wt) * (0.7 + 0.3 * Math.sin(wt * 23)), brk = sat((wt - T.shatter) / (T.freeze - T.shatter)), dream = ss(T.dream, T.dream + 3, wt);
    // 고리: 겹마다 다른 방향으로 천천히 돈다
    this.rings[0].set(wt * 0.05, crack, brk, wt); this.rings[1].set(-wt * 0.13, crack * 0.8, brk, wt + 3); this.rings[2].set(wt * 0.03, crack * 1.3, brk, wt + 7); this.rings[3].set(-wt * 0.02, crack * 1.6, brk, wt + 11);
    this.farLines.rotation.z = wt * 0.012; this.farLines.scale.setScalar(1 + 2.5 * brk * brk);
    this.rimMat.opacity = (1 - brk) * (wt > T.crack && IL.hash(Math.floor(wt * 14)) < 0.25 * crack ? 0.2 : 1);
    this.crackGlow.material.color.setScalar(5 * crack * (1 - ss(0, 0.35, brk))); this.crackGlow.visible = crack > 0.01 && brk < 0.4;
    this.heart.material.opacity = 0.2 + 0.1 * dream + 0.5 * crack; this.heart.scale.setScalar(260 + 300 * crack + 900 * brk);
    this.metal.emissiveIntensity = 0.3 + 0.5 * crack + 0.2 * dream;
    // 조각
    var m = this._m, q = this._q, p = this._p;
    for (j = 0; j < 3; j++) {
      var sh = this.shards[j], ns = 0, nw = 0;
      for (i = 0; i < sh.list.length; i++) {
        var d = sh.list[i];
        q.setFromAxisAngle(d.ax, d.ph + wt * d.sp * (1 + 6 * brk));
        p.copy(d.p).multiplyScalar(1 + brk * brk * (0.4 + 2 * d.k)); p.y += 4 * Math.sin(wt * 0.4 + d.ph);
        m.compose(p, q, d.s);
        if (d.solid) sh.solid.setMatrixAt(ns++, m); else sh.wire.setMatrixAt(nw++, m);
      }
      sh.solid.count = ns; sh.wire.count = nw; sh.solid.instanceMatrix.needsUpdate = true; sh.wire.instanceMatrix.needsUpdate = true;
    }
    this.stars.u.uTime.value = wt; this.stars.u.uBurst.value = 0.3 * brk * brk; this.stars.u.uOpacity.value = 1;
    this.trails.material.opacity = (1 - 0.65 * dream) * (1 - brk); this.trails.rotation.z = wt * 0.01 + 3 * brk * brk;
    this.gridU.uOpacity.value = (0.4 + 0.6 * dream) * (1 - brk);
    this.orbU.uTime.value = wt; this.orbU.uForm.value = ss(T.dream + 0.5, T.dream + 6, wt); this.orbU.uBurst.value = brk * brk; this.orbU.uOpacity.value = ss(T.dream, T.dream + 2, wt) * (1 - 0.7 * brk);
    this.wins.u.uNow.value = wt; this.wins.u.uTime.value = wt; this.wins.u.uOpacity.value = 1 - ss(T.shatter + 1, T.shatter + 5, wt); this.wins.mesh.visible = wt > T.dream && wt < T.shatter + 5;
    for (i = 0; i < this.wordMesh.length; i++) {            // 글자: 0.7초쯤 깜빡이며 스친다
      var wm = this.wordMesh[i], dt = wt - IL.WORDS[i][0], on = dt > 0 && dt < 0.72 && IL.hash(Math.floor(dt * 26) + i * 7.3) > 0.22;
      wm.visible = on; if (on) { var k = wm.userData.s * (1 + 0.5 * dt + 0.35 * Math.exp(-dt * 16)); wm.scale.set(k, k, 1); wm.material.opacity = 1 - ss(0.5, 0.72, dt); }
    }
    this.pixU.uT.value = wt - T.crack; this.pixels.visible = wt > T.crack;
    for (i = 0; i < this.bursts.length; i++) { var b = this.bursts[i], age = wt - b.t; b.s.visible = age > 0 && age < 1.6; if (b.s.visible) { b.s.scale.setScalar((30 + 420 * age) * b.k); b.s.material.opacity = Math.exp(-age * 3.2); b.s.material.rotation = b.k * 3 + age; } }
    this.dust.u.uTime.value = wt; this.dust.u.uCam.value.copy(c); this.dust.u.uOpacity.value = 0.5 * dream;
    rig.hemi.color.copy(col(0x2a55c8)); rig.hemi.groundColor.copy(col(0x02040c)); rig.hemi.intensity = 0.55;
    rig.dir.color.copy(col(0xdfeaff)); rig.dir.intensity = 0.9 + 1.5 * crack; rig.dir.position.set(c.x * 0.5 + 60, c.y * 0.5 + 120, c.z * 0.5 + 160);
    rig.pl[0].color.copy(col(IL.PAL.blue)); rig.pl[0].position.set(0, 0, 0); rig.pl[0].intensity = 5 + 14 * crack; rig.pl[0].distance = 520;
    rig.pl[1].color.copy(col(0xffffff)); rig.pl[1].position.set(0, 0, 60); rig.pl[1].intensity = 6 * crack; rig.pl[1].distance = 500;
    rig.pl[2].intensity = 0;
  };

  // ==================================================================
  // THE UNKNOWN — 흰 별 · 파란 기하 구조물 · 서로 다른 방향으로 도는 궤도들
  // ==================================================================
  function strut(a, b, rad) {
    var d = new V3().subVectors(b, a), len = d.length(), g = new THREE.CylinderGeometry(rad, rad, len, 5);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    return g;
  }
  IL.Unknown = function (env) {
    var grp = this.group = new THREE.Group(); grp.name = 'unknown';
    var r = IL.rng(5005), q = IL.q, i, j, self = this;
    this.fog = [0x000000, 0];
    // 팔면체 우리 + 그것을 감싼 정육면체 틀
    var R = 46, v = [new V3(R, 0, 0), new V3(-R, 0, 0), new V3(0, R, 0), new V3(0, -R, 0), new V3(0, 0, R), new V3(0, 0, -R)], cage = [];
    for (i = 0; i < 6; i++) for (j = i + 1; j < 6; j++) if (v[i].dot(v[j]) === 0) cage.push(strut(v[i], v[j], 0.34));
    v.forEach(function (p) { cage.push(IL.xf(new THREE.OctahedronGeometry(2.2, 0), p.x, p.y, p.z)); });
    this.cageMat = new THREE.MeshBasicMaterial({ color: col(IL.PAL.blue, 2.4) });
    this.cage = new THREE.Mesh(IL.merge(cage), this.cageMat); grp.add(this.cage);
    var C = 72, cv = [], cube = [];
    for (i = 0; i < 8; i++) cv.push(new V3(i & 1 ? C : -C, i & 2 ? C : -C, i & 4 ? C : -C));
    for (i = 0; i < 8; i++) for (j = i + 1; j < 8; j++) { var df = i ^ j; if (df === 1 || df === 2 || df === 4) cube.push(strut(cv[i], cv[j], 0.2)); }
    this.cubeMat = new THREE.MeshBasicMaterial({ color: col(IL.PAL.sky, 1.3) });
    this.cube = new THREE.Mesh(IL.merge(cube), this.cubeMat); grp.add(this.cube);
    this.wireMat = new THREE.LineBasicMaterial({ color: col(IL.PAL.blue, 1.4), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    this.wire = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(118, 1)), this.wireMat); grp.add(this.wire);
    this.wire2 = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.DodecahedronGeometry(190, 0)), this.wireMat); grp.add(this.wire2);
    // 둘레에 선 거대한 결정 기둥들
    var mono = new THREE.MeshStandardMaterial({ color: col(0x0b1f5c), metalness: 0.9, roughness: 0.3, envMap: env, envMapIntensity: 1.3, emissive: col(IL.PAL.blue), emissiveIntensity: 0.22, flatShading: true });
    var edge = new THREE.LineBasicMaterial({ color: col(IL.PAL.sky, 1.6) });
    this.monos = [];
    for (i = 0; i < 12; i++) {
      var a = i / 12 * PI * 2 + r() * 0.3, rad = 128 + r() * 70, h = 26 + r() * 46, w = 5 + r() * 6, g = IL.xf(new THREE.OctahedronGeometry(1, 0), 0, 0, 0, 0, 0, 0, w, h, w);
      var grp2 = new THREE.Group(); grp2.add(new THREE.Mesh(g, mono)); grp2.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), edge));
      grp2.position.set(Math.cos(a) * rad, (r() - 0.5) * 120, Math.sin(a) * rad); grp2.rotation.set((r() - 0.5) * 0.7, r() * 3, (r() - 0.5) * 0.7); grp.add(grp2);
      this.monos.push({ g: grp2, y: grp2.position.y, ph: r() * 6.28, sp: 0.1 + r() * 0.2 });
    }
    // 서로 다른 방향으로 도는 궤도 고리
    var orbit = this.orbit = new THREE.Group(); grp.add(orbit);
    var matB = new THREE.MeshBasicMaterial({ color: col(IL.PAL.blue, 3) }), matW = new THREE.MeshBasicMaterial({ color: col(0xeaf2ff, 2.6) });
    this.rings = [];
    [[17, 0.11, 1.1, 0.2, 0.9], [23, 0.16, -0.5, 1.3, -0.6], [30, 0.1, 0.4, -0.9, 0.42], [38, 0.2, 1.5, 0.6, -0.3], [48, 0.12, -1.0, -0.4, 0.2], [60, 0.08, 0.2, 1.9, -0.14]].forEach(function (d, n) {
      var tilt = new THREE.Group(); tilt.rotation.set(d[2], d[3], 0); var spin = new THREE.Group(); tilt.add(spin); orbit.add(tilt);
      spin.add(new THREE.Mesh(new THREE.TorusGeometry(d[0], d[1], 5, 128), n % 2 ? matW : matB));
      for (var b = 0; b < 3 + n; b++) { var ba = b / (3 + n) * PI * 2 + r(), bead = new THREE.Mesh(new THREE.OctahedronGeometry(0.5 + d[1] * 3, 0), n % 2 ? matB : matW); bead.position.set(Math.cos(ba) * d[0], Math.sin(ba) * d[0], 0); bead.scale.z = 2; spin.add(bead); }
      var fl = IL.sprite(IL.flareTex(), col(0xffffff, 1.4), 0.9, 5 + d[0] * 0.14); fl.position.set(d[0], 0, 0); spin.add(fl);
      self.rings.push({ spin: spin, sp: d[4], flare: fl });
    });
    this.stars = new IL.StarField(Math.floor(2800 * q.part), { seed: 51, size: 9, place: function (n, rr, o) { var d = new V3(rr() - 0.5, rr() - 0.5, rr() - 0.5).normalize().multiplyScalar(520 + rr() * 800); o[0] = d.x; o[1] = d.y; o[2] = d.z; o[3] = -1e6; } });
    grp.add(this.stars.points);
    this.dust = new IL.Dust(Math.floor(1100 * q.part), 60, { size: 0.07, color: col(0xbfd8ff, 1.3), drift: [0, 0.3, 0], square: true, seed: 17 }); grp.add(this.dust.points);

    // 수렴: 빛의 알갱이가 나선을 그리며 한 점으로 모인다
    var NG = Math.floor(1800 * q.part), gp = new Float32Array(NG * 3), gs = new Float32Array(NG * 2);
    for (i = 0; i < NG; i++) { var d2 = new V3(r() - 0.5, (r() - 0.5) * 0.7, r() - 0.5).normalize().multiplyScalar(14 + r() * 56); gp[i * 3] = d2.x; gp[i * 3 + 1] = d2.y; gp[i * 3 + 2] = d2.z; gs[i * 2] = r(); gs[i * 2 + 1] = r(); }
    var gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(gp, 3)); gg.setAttribute('aSeed', new THREE.BufferAttribute(gs, 2));
    this.gatherU = { uP: { value: 0 }, uScale: SH.uScale, uOpacity: { value: 1 } };
    this.gather = new THREE.Points(gg, new THREE.ShaderMaterial({
      uniforms: this.gatherU, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      vertexShader: [
        'attribute vec2 aSeed; uniform float uP; uniform float uScale; varying float vA; varying float vB;',
        'void main() {',
        '  float u = clamp((uP - aSeed.x * 0.55) / 0.45, 0.0, 1.0), k = (1.0 - u) * (1.0 - u);',
        '  float an = u * (3.0 + 5.0 * aSeed.y), c = cos(an), s = sin(an);',
        '  vec3 p = position * k; p.xz = vec2(c * p.x - s * p.z, s * p.x + c * p.z);',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  gl_PointSize = clamp((0.25 + 0.5 * aSeed.y) * uScale / max(-mv.z, 0.01), 0.0, 40.0);',
        '  vA = smoothstep(0.0, 0.1, u) * (1.0 - smoothstep(0.92, 1.0, u)); vB = step(0.5, aSeed.y);',
        '  gl_Position = projectionMatrix * mv;',
        '}'].join('\n'),
      fragmentShader: 'uniform float uOpacity; varying float vA; varying float vB;\nvoid main() { vec2 d = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(d)); gl_FragColor = vec4(mix(vec3(0.3, 0.6, 2.0), vec3(1.7), vB) * a * vA * uOpacity, 1.0); }'
    }));
    this.gather.frustumCulled = false; this.gather.userData.full = NG; grp.add(this.gather);
    this.ringScale = IL.spline([[T.unknown, 0.25], [T.unknown + 1.8, 1], [T.converge, 1], [T.recon, 0.04], [T.recon + 0.2, 0], [T.title - 0.05, 0], [T.title, 0.3], [T.end, 0.33]]);
  };
  IL.Unknown.prototype.update = function (S) {
    var t = S.t, rig = S.rig, i, conv = ss(T.converge, T.recon, t), after = t >= T.recon ? 1 : 0, fin = t >= T.title ? 1 : 0;
    var appear = ss(T.unknown, T.unknown + 2.2, t), dim = appear * (1 - 0.72 * ss(T.recon - 1.5, T.recon + 1, t)) * (fin ? 1.6 : 1);
    this.cage.rotation.set(t * 0.05, t * 0.08, 0); this.cube.rotation.set(-t * 0.03, t * 0.04 + 0.6, 0.4); this.wire.rotation.set(t * 0.02, -t * 0.015, 0); this.wire2.rotation.set(-t * 0.011, t * 0.009, 0.3);
    this.cage.scale.setScalar(lerp(1.6, 1, appear) * (1 - 0.25 * conv * (1 - fin)));
    this.cageMat.color.copy(col(IL.PAL.blue, 2.4 * dim)); this.cubeMat.color.copy(col(IL.PAL.sky, 1.3 * dim)); this.wireMat.opacity = 0.5 * dim;
    var ms = fin ? 1 : 1 - ss(T.converge, T.recon - 0.3, t);                                               // 수렴: 결정 기둥이 사라졌다가 마지막에 돌아온다
    for (i = 0; i < this.monos.length; i++) { var m = this.monos[i]; m.g.position.y = m.y + 6 * Math.sin(t * m.sp + m.ph); m.g.visible = ms > 0.01; m.g.scale.setScalar(Math.max(ms, 0.01)); }
    var rs = this.ringScale(t); this.orbit.visible = rs > 0.002; this.orbit.scale.setScalar(Math.max(rs, 0.001));
    for (i = 0; i < this.rings.length; i++) { var rg = this.rings[i]; rg.spin.rotation.z = t * rg.sp * (1 + 3.5 * conv * (1 - fin)); rg.flare.material.opacity = 0.9; }
    this.stars.u.uTime.value = t; this.stars.u.uOpacity.value = appear;
    this.dust.u.uTime.value = t; this.dust.u.uCam.value.copy(S.camera.position); this.dust.u.uOpacity.value = 0.6 * appear;
    this.gatherU.uP.value = (t - (T.converge - 0.6)) / (T.recon + 0.3 - (T.converge - 0.6)); this.gather.visible = t > T.converge - 0.6 && t < T.recon + 0.3;
    rig.hemi.color.copy(col(0x2a55c8)); rig.hemi.groundColor.copy(col(0x02040c)); rig.hemi.intensity = 0.5 + 0.3 * after;
    rig.dir.color.copy(col(0xeaf2ff)); rig.dir.intensity = 0.4 + 1.3 * after;
    rig.pl[0].color.copy(col(0xffffff)); rig.pl[0].position.set(0, 0, 0); rig.pl[0].intensity = (after ? 0 : 7 * appear) + 9 * fin; rig.pl[0].distance = 420;
  };

  // ==================================================================
  // Recon — 파편이 검의 윤곽으로 모여든다 · 검 둘레의 원형 인터페이스와 별빛
  // ==================================================================
  IL.Recon = function () {
    var grp = this.group = new THREE.Group(); grp.name = 'recon';
    var r = IL.rng(6006), q = IL.q, i;
    var N = Math.floor(3000 * q.part), tgt = global.IllusionarySword.samplePoints(N, r), st = new Float32Array(N * 3), sd = new Float32Array(N * 2);
    for (i = 0; i < N; i++) {
      var d = new V3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(2.5 + r() * 9);
      st[i * 3] = d.x; st[i * 3 + 1] = d.y; st[i * 3 + 2] = d.z;
      sd[i * 2] = sat((tgt[i * 3 + 1] + 0.33) / 1.66) * 0.72 + r() * 0.14; sd[i * 2 + 1] = r();           // 손잡이에서 칼끝 순서로 닿는다
    }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(tgt, 3)); g.setAttribute('aStart', new THREE.BufferAttribute(st, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 2));
    this.fragU = { uP: { value: 0 }, uFade: { value: 0 }, uTime: { value: 0 }, uScale: SH.uScale, uSword: { value: new THREE.Matrix4() } };
    this.frags = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.fragU, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      vertexShader: [
        'attribute vec3 aStart; attribute vec2 aSeed; uniform float uP; uniform float uFade; uniform float uTime; uniform float uScale; uniform mat4 uSword; varying vec3 vC;',
        'void main() {',
        '  float u = clamp((uP - aSeed.x) / 0.16, 0.0, 1.0), k = 1.0 - (1.0 - u) * (1.0 - u) * (1.0 - u);',
        '  vec3 tg = (uSword * vec4(position, 1.0)).xyz, c0 = (uSword * vec4(0.0, 0.5, 0.0, 1.0)).xyz;',
        '  float an = (1.0 - k) * (2.0 + 4.0 * aSeed.y) + uTime * 0.3 * (1.0 - u), c = cos(an), s = sin(an);',
        '  vec3 sp = aStart; sp.xz = vec2(c * sp.x - s * sp.z, s * sp.x + c * sp.z);',
        '  vec3 p = mix(c0 + sp, tg, k);',
        '  p += (1.0 - k) * 0.0 + step(0.999, u) * (fract(sin(floor(uTime * 16.0) + aSeed.y * 91.0) * 437.5) - 0.5) * vec3(0.03, 0.0, 0.0);',      // 닿은 뒤에도 가끔 옆으로 튄다
        '  float grid = mix(0.14, 0.004, k); p = floor(p / grid + 0.5) * grid;',                                              // 격자를 따라 끊기며 움직인다
        '  vec4 mv = viewMatrix * vec4(p, 1.0);',
        '  float size = mix(0.07, 0.016, k) * (0.6 + 0.8 * aSeed.y);',
        '  gl_PointSize = clamp(size * uScale / max(-mv.z, 0.01), 1.0, 40.0);',
        '  float a = smoothstep(0.0, 0.08, u) * (1.0 - uFade * step(0.999, u)) * (0.7 + 0.3 * sin(uTime * 20.0 + aSeed.y * 60.0));',
        '  vC = mix(vec3(0.25, 0.55, 2.0), vec3(1.6), step(0.55, aSeed.y)) * a;',
        '  gl_Position = projectionMatrix * mv;',
        '}'].join('\n'),
      fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }'
    }));
    this.frags.frustumCulled = false; this.frags.userData.full = N; grp.add(this.frags);

    // 원형 인터페이스 세 장 + 궤도를 도는 별빛 여섯
    this.hud = new THREE.Group(); grp.add(this.hud);
    function plane(kind, color) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: IL.hudTex(kind), color: color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.renderOrder = 4; return m;
    }
    this.h0 = plane('a', col(IL.PAL.blue, 2.6)); this.h1 = plane('b', col(0xeaf2ff, 1.8)); this.h2 = plane('c', col(IL.PAL.blue, 2.2));
    this.hud.add(this.h0, this.h1, this.h2);
    this.sparks = [];
    for (i = 0; i < 6; i++) { var s = IL.sprite(IL.flareTex(), i % 2 ? col(IL.PAL.sky, 1.6) : col(0xffffff, 1.6), 0, 0.3); this.hud.add(s); this.sparks.push({ s: s, ph: i / 6 * PI * 2, y: 0.1 + (i % 3) * 0.42, r: 0.62 + (i % 2) * 0.22, sp: i % 2 ? 1.5 : -1.1, k: 0.22 + 0.1 * (i % 3) }); }
  };
  // sword: 검의 group (세계 좌표), big: 마지막 장면 — 인터페이스가 별 둘레의 큰 후광이 된다
  IL.Recon.prototype.update = function (S, sword, big) {
    var t = S.t, i, formed = ss(T.formed - 0.4, T.formed + 0.6, t);
    this.fragU.uSword.value.copy(sword.matrixWorld); this.fragU.uTime.value = t;
    this.fragU.uP.value = sat((t - (T.recon + 0.3)) / (T.formed - 0.6 - (T.recon + 0.3))) * 1.02; this.fragU.uFade.value = ss(T.formed - 1.6, T.formed + 0.4, t);
    this.frags.visible = t > T.recon + 0.2 && t < T.formed + 0.5;
    var a0 = ss(T.recon + 3, T.recon + 4.2, t), a1 = ss(T.recon + 5.5, T.recon + 6.7, t), a2 = ss(T.recon + 8, T.recon + 9.4, t), fl = 0.8 + 0.2 * Math.sin(t * 13), near = 1 - 0.8 * ss(T.final + 0.2, T.final + 1.6, t);          // 카메라가 바짝 다가오면 물러난다
    if (big) {
      this.hud.position.set(0, 0, 0); this.hud.quaternion.copy(S.camera.quaternion); this.hud.scale.setScalar(1);
      this.h0.visible = this.h1.visible = false; this.h2.position.set(0, 0, -2); this.h2.rotation.set(0, 0, t * 0.12); this.h2.scale.setScalar(24); this.h2.material.opacity = 0.45;
      for (i = 0; i < this.sparks.length; i++) { var b = this.sparks[i], ba = b.ph + t * b.sp * 0.3; b.s.position.set(Math.cos(ba) * 10, Math.sin(ba) * 10, -1); b.s.scale.setScalar(2.2 + 1 * Math.sin(t * 3 + b.ph)); b.s.material.opacity = 0.8; }
      return;
    }
    this.hud.position.copy(sword.position); this.hud.quaternion.identity(); this.hud.scale.setScalar(1);
    this.h0.visible = this.h1.visible = true;
    this.h0.position.set(0, 0.04, 0); this.h0.rotation.set(-PI / 2, 0, t * 0.9); this.h0.scale.setScalar(1.5 + 0.5 * (1 - a0) + 0.35 * IL.hit(T.formed, 3, t)); this.h0.material.opacity = 0.8 * a0 * fl * near;
    this.h1.position.set(0, 0.78, 0); this.h1.rotation.set(-PI / 2 + 0.25 * Math.sin(t * 0.7), 0.2 * Math.cos(t * 0.6), -t * 1.4); this.h1.scale.setScalar(0.95 + 0.6 * (1 - a1)); this.h1.material.opacity = 0.7 * a1 * fl * near;
    this.h2.position.set(0, 0.56, 0); this.h2.rotation.set(0, S.camYaw || 0, t * 0.25); this.h2.scale.setScalar(2.7 + 1.2 * (1 - a2) + 0.5 * IL.hit(T.formed, 2.5, t)); this.h2.material.opacity = 0.42 * a2;
    for (i = 0; i < this.sparks.length; i++) {
      var s = this.sparks[i], an = s.ph + t * s.sp, on = ss(T.recon + 4 + i * 0.8, T.recon + 5 + i * 0.8, t);
      s.s.position.set(Math.cos(an) * s.r, s.y + 0.06 * Math.sin(t * 2 + s.ph), Math.sin(an) * s.r); s.s.scale.setScalar(s.k * (0.8 + 0.3 * Math.sin(t * 5 + s.ph)) * (1 + 0.8 * formed)); s.s.material.opacity = 0.95 * on * near; s.s.material.rotation = t * 0.6;
    }
  };

  // ==================================================================
  // Hand — 검을 쥐는 손. 뼈대(손목 → 손바닥 → 손가락 마디 3개 × 4 + 엄지)를 코드로 만들고 절차적으로 움직인다.
  //   기준 자세(오른손): 손가락 = -Z, 엄지 쪽 = +Y, 손바닥이 보는 쪽 = -X. anchor 에 검의 손잡이 중심이 온다.
  //   set({ pos(카메라 기준), quat, curl, thumb, spread, vis })
  // ==================================================================
  IL.Hand = function (env) {
    var glove = new THREE.MeshStandardMaterial({ color: col(0x0c0f18), roughness: 0.55, metalness: 0.3, envMap: env, envMapIntensity: 0.6 });
    var cloth = new THREE.MeshStandardMaterial({ color: col(0x0a1436), roughness: 0.85, metalness: 0.05 });
    var plate = new THREE.MeshStandardMaterial({ color: col(0xdfe8f5), roughness: 0.25, metalness: 1, envMap: env, envMapIntensity: 1.3, flatShading: true });
    var glow = this.glow = new THREE.MeshStandardMaterial({ color: col(0x0a1c4a), roughness: 0.2, metalness: 0.2, emissive: col(IL.PAL.blue), emissiveIntensity: 2, flatShading: true });
    this.root = new THREE.Group(); this.root.name = 'hand';
    function cap(rad, len) { var g = new THREE.CapsuleGeometry(rad, len, 3, 8); g.rotateX(PI / 2); g.translate(0, 0, -len / 2); return g; }      // 관절(원점)에서 -Z 로 뻗는 마디
    var arm = this.arm = new THREE.Group(); this.root.add(arm);
    var sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.068, 0.62, 12), cloth); sleeve.rotation.x = -PI / 2; sleeve.position.z = 0.44; arm.add(sleeve);
    var fore = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.05, 0.24, 12), glove); fore.rotation.x = -PI / 2; fore.position.z = 0.13; arm.add(fore);
    var bracer = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.056, 0.17, 8, 1, true, -0.2, PI + 0.4), plate); bracer.material.side = THREE.DoubleSide; bracer.rotation.x = -PI / 2; bracer.position.z = 0.17; arm.add(bracer);
    [0.085, 0.255].forEach(function (z, i) { var b = new THREE.Mesh(new THREE.TorusGeometry(i ? 0.058 : 0.045, 0.004, 6, 20), glow); b.position.z = z; arm.add(b); });
    var hand = this.hand = new THREE.Group(); this.root.add(hand);
    var palm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.088, 0.1, 2, 2, 2), glove); palm.position.set(0, 0, -0.052); hand.add(palm);
    (function (g) { var p = g.attributes.position, v = new V3(); for (var i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); var k = 1 - 0.16 * (Math.abs(v.y) / 0.044) * (Math.abs(v.z) / 0.05); p.setXYZ(i, v.x * (0.75 + 0.25 * k), v.y * k, v.z * k); } g.computeVertexNormals(); })(palm.geometry);
    var wrist = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), glove); wrist.scale.set(0.8, 1, 1.1); wrist.position.z = 0.005; hand.add(wrist);
    var heel = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), glove); heel.position.set(-0.008, 0.026, -0.022); heel.scale.set(0.8, 1.1, 1.5); hand.add(heel);
    var back = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.074, 0.074), plate); back.position.set(0.018, 0, -0.05); hand.add(back);
    var star = new THREE.Mesh(new THREE.OctahedronGeometry(0.012, 0), glow); star.position.set(0.024, 0, -0.05); star.scale.set(0.5, 1.9, 1.9); hand.add(star);           // 손등의 별
    this.fingers = [];
    var FY = [0.033, 0.011, -0.011, -0.033], FL = [1.0, 1.1, 1.02, 0.8], self = this;
    FY.forEach(function (y, i) {
      var s = FL[i], rad = i === 3 ? 0.0082 : 0.0094, L = [0.04 * s, 0.026 * s, 0.021 * s];
      var j0 = new THREE.Group(); j0.position.set(-0.002, y, -0.1 + (i === 3 ? 0.006 : 0) + (i === 0 ? 0.002 : 0)); hand.add(j0);
      j0.add(new THREE.Mesh(cap(rad, L[0]), glove));
      var kn = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.019, 0.02), plate); kn.position.set(0.008, 0, 0.002); j0.add(kn);
      var j1 = new THREE.Group(); j1.position.z = -L[0] - 0.003; j0.add(j1); j1.add(new THREE.Mesh(cap(rad * 0.94, L[1]), glove));
      var pl = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.014, L[0] * 0.7), plate); pl.position.set(0.008, 0, -L[0] * 0.5); j0.add(pl);
      var j2 = new THREE.Group(); j2.position.z = -L[1] - 0.003; j1.add(j2); j2.add(new THREE.Mesh(cap(rad * 0.86, L[2]), glove));
      self.fingers.push({ j: [j0, j1, j2], k: [0.95, 1.15, 0.8] });
    });
    var t0 = new THREE.Group(); t0.position.set(-0.012, 0.04, -0.03); hand.add(t0); t0.add(new THREE.Mesh(cap(0.011, 0.034), glove));
    var t1 = new THREE.Group(); t1.position.z = -0.037; t0.add(t1); t1.add(new THREE.Mesh(cap(0.0098, 0.028), glove));
    this.thumb = [t0, t1];
    this.anchor = new THREE.Object3D(); this.anchor.position.set(-0.034, 0, -0.072); this.anchor.rotation.y = -PI / 2; hand.add(this.anchor);      // 칼날의 넓은 면이 카메라를 향한다
    this.base = new V3(0.34, -0.7, 0.24);          // 팔이 뻗어 나오는 몸 쪽 자리 (카메라 기준)
    this._d = new V3(); this._z = new V3(0, 0, -1);
    this.root.traverse(function (o) { if (o.isMesh) o.frustumCulled = false; });
    this.root.visible = false;
  };
  IL.Hand.prototype.set = function (p) {
    if (p.vis <= 0.001) { this.root.visible = false; return; }
    this.root.visible = true;
    this.hand.position.copy(p.pos); this.hand.quaternion.copy(p.quat);
    var d = this._d.copy(p.pos).sub(this.base).normalize();
    this.arm.position.copy(p.pos); this.arm.quaternion.setFromUnitVectors(this._z, d);
    var curl = p.curl, sp = p.spread || 0;
    for (var i = 0; i < 4; i++) {
      var f = this.fingers[i], c = Math.min(1, curl * (1 + 0.08 * i));
      f.j[0].rotation.y = c * 1.45 * f.k[0]; f.j[1].rotation.y = c * 1.5 * f.k[1]; f.j[2].rotation.y = c * 1.1 * f.k[2];
      f.j[0].rotation.x = (i - 1.5) * -0.09 * sp - (i - 1.5) * 0.02;
    }
    var th = p.thumb === undefined ? curl : p.thumb;
    this.thumb[0].rotation.set(0.75 - 0.3 * th, 0.55 + 0.75 * th, -0.5 * th); this.thumb[1].rotation.y = 0.15 + 0.9 * th;
  };
})(window);
