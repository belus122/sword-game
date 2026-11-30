/*
 * ld-player.js — 꿈속을 걷는 사람 (두건과 망토를 두른 여행자)
 * ------------------------------------------------------------------
 * 관절 구조: root(발밑) > body(골반) > spine(상체) > 머리 · 두 팔 · 망토,  body > 두 다리
 * update(P) 한 번으로 자세가 정해진다 (걷기 ↔ 달리기 ↔ 멈춤 ↔ 추락 ↔ 손 뻗기). 앞은 -Z.
 *   P = { phase, run, move, speed, headYaw, headPitch, reach, target(세계 좌표), brace, fall, time, wind }
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, IL = global.IL, LD = global.LD, lerp = IL.lerp, sat = IL.sat, col = IL.col, V3 = THREE.Vector3, PI = Math.PI;
  var COLS = 8, ROWS = 11;

  function std(hex, rough, metal, o) { var m = new THREE.MeshStandardMaterial({ color: col(hex), roughness: rough, metalness: metal }); if (o) for (var k in o) m[k] = o[k]; return m; }
  function limb(len, r0, r1, mat) { var g = new THREE.CylinderGeometry(r0, r1, len, 10, 1); g.translate(0, -len / 2, 0); var m = new THREE.Mesh(g, mat); m.add(new THREE.Mesh(new THREE.SphereGeometry(r0 * 1.04, 10, 8), mat)); return m; }
  function lathe(pts, seg, mat, sz) { var m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), seg), mat); m.scale.z = sz; return m; }

  LD.Player = function () {
    var root = this.root = new THREE.Group(), body = this.body = new THREE.Group(), spine = this.spine = new THREE.Group();
    root.add(body); body.add(spine);
    var cloth = std(0x1f1c38, 0.9, 0.02), dark = std(0x121020, 0.8, 0.05), leather = std(0x1d1826, 0.5, 0.25), trim = std(0xbdb4ee, 0.32, 0.9), capeM = std(0xffffff, 0.86, 0.02, { side: THREE.DoubleSide, vertexColors: true });
    this.mats = [cloth, dark, leather, trim, capeM];

    // 상체 · 허리띠 · 겉옷 자락
    spine.add(lathe([[0.158, 0], [0.146, 0.1], [0.14, 0.2], [0.165, 0.36], [0.184, 0.46], [0.168, 0.52], [0.075, 0.56], [0.055, 0.63]], 16, cloth, 0.68));
    body.add(lathe([[0.235, -0.3], [0.2, -0.12], [0.162, 0.02]], 16, std(0x1c1934, 0.9, 0.02, { side: THREE.DoubleSide }), 0.76));
    var belt = new THREE.Mesh(new THREE.TorusGeometry(0.166, 0.022, 6, 20), leather); belt.rotation.x = PI / 2; belt.scale.y = 0.7; belt.position.y = 0.03; body.add(belt);
    var buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.02), trim); buckle.position.set(0, 0.03, -0.118); body.add(buckle);
    spine.add(lathe([[0.235, 0.4], [0.2, 0.49], [0.07, 0.565]], 16, std(0x26223f, 0.88, 0.02), 0.82));                    // 어깨를 덮는 두건 자락
    var clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.026), trim); clasp.position.set(0, 0.5, -0.135); clasp.scale.z = 0.5; spine.add(clasp);

    // 머리 · 두건 (얼굴은 어둠에 잠겨 있다)
    var head = this.head = new THREE.Group(); head.position.y = 0.68; spine.add(head);
    var face = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), std(0x06050c, 1, 0)); face.scale.set(0.9, 1.08, 0.95); head.add(face);
    var hg = new THREE.SphereGeometry(0.15, 18, 12, 0, PI * 2, 0, 2.08); hg.rotateX(1.25);
    var hoodM = std(0x26223f, 0.88, 0.02, { side: THREE.DoubleSide }), hood = new THREE.Mesh(hg, hoodM); hood.scale.set(0.94, 1.06, 1.2); hood.position.set(0, 0.012, 0.025); head.add(hood);
    var peak = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.3, 12, 1), hoodM); peak.position.set(0, 0.03, 0.2); peak.rotation.x = 2.05; peak.scale.x = 0.8; head.add(peak);                    // 뒤로 늘어진 두건 끝
    var brim = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.02, 6, 20, PI * 1.3), hoodM); brim.position.set(0, 0.0, -0.085); brim.rotation.set(0.35, 0, PI * 0.85 - PI / 2 - 0.5); head.add(brim);

    // 팔: 어깨 > 위팔 > 팔꿈치 > 아래팔 > 손
    function arm(sx) {
      var sh = new THREE.Group(); sh.position.set(sx * 0.205, 0.5, 0); spine.add(sh);
      sh.add(limb(0.28, 0.052, 0.043, cloth));
      var el = new THREE.Group(); el.position.y = -0.28; sh.add(el);
      el.add(limb(0.25, 0.043, 0.034, cloth));
      var cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.038, 0.07, 10), leather); cuff.position.y = -0.22; el.add(cuff);
      var hand = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.1, 0.034), leather); hand.position.y = -0.305; el.add(hand);
      var thumb = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.022), leather); thumb.position.set(0, -0.28, -0.026); thumb.rotation.x = -0.5; el.add(thumb);
      return { sh: sh, el: el };
    }
    this.armL = arm(-1); this.armR = arm(1);
    // 다리: 엉덩이 > 허벅지 > 무릎 > 정강이(장화) > 발
    function leg(sx) {
      var hip = new THREE.Group(); hip.position.set(sx * 0.088, 0, 0); body.add(hip);
      hip.add(limb(0.44, 0.078, 0.056, dark));
      var knee = new THREE.Group(); knee.position.y = -0.44; hip.add(knee);
      knee.add(limb(0.42, 0.058, 0.043, leather));
      var top = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.058, 0.05, 10), trim); top.position.y = -0.04; knee.add(top);
      var foot = new THREE.Group(); foot.position.y = -0.42; knee.add(foot);
      var sole = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.25), leather); sole.position.set(0, -0.035, -0.065); foot.add(sole);
      return { hip: hip, knee: knee, foot: foot };
    }
    this.legL = leg(-1); this.legR = leg(1);

    // 망토: 어깨에 매달린 천 — 꼭짓점을 매 프레임 직접 옮긴다 (속도가 붙으면 뒤로 날리고, 떨어질 때는 위로 솟는다)
    var cg = new THREE.PlaneGeometry(1, 1, COLS, ROWS), cc = new Float32Array((COLS + 1) * (ROWS + 1) * 3), a = col(0x191628), b = col(0x3d3470), i, j;
    for (j = 0; j <= ROWS; j++) for (i = 0; i <= COLS; i++) { var n = j * (COLS + 1) + i, v = j / ROWS, k = v * v; cc[n * 3] = lerp(a.r, b.r, k); cc[n * 3 + 1] = lerp(a.g, b.g, k); cc[n * 3 + 2] = lerp(a.b, b.b, k); }
    cg.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    this.cape = new THREE.Mesh(cg, capeM); this.cape.frustumCulled = false; spine.add(this.cape);
    this.hem = []; for (i = 0; i <= COLS; i++) this.hem.push(1 + 0.1 * (IL.hash(i * 7.7) - 0.5) + (i % 2 ? 0.035 : 0));       // 해진 밑단
    root.traverse(function (o) { if (o.isMesh) o.frustumCulled = false; });
    this._q = new THREE.Quaternion(); this._v = new V3(); this._down = new V3(0, -1, 0);
    this.update({ phase: 0, run: 0, move: 0, time: 0 });
  };

  LD.Player.prototype.update = function (P) {
    var s = Math.sin(P.phase), c = Math.cos(P.phase), run = P.run || 0, mv = P.move || 0, fl = P.fall || 0, tm = P.time || 0, br = P.brace || 0, rc = P.reach || 0;
    var A = lerp(0.46, 1.0, run) * mv, K = lerp(0.85, 1.9, run) * mv, body = this.body, spine = this.spine;
    function leg(L, sg, fa, fk) {
      var sn = sg * s, cs = Math.max(0, sg * c);
      var h = A * sn + 0.2 * run * mv, k = -(K * cs * (0.6 + 0.4 * cs) + 0.05 * mv + 0.3 * run * mv * Math.max(0, -sn));
      h = lerp(h, fa + 0.3 * Math.sin(tm * 2.4 + sg), fl); k = lerp(k, fk, fl);
      L.hip.rotation.x = h; L.knee.rotation.x = k; L.foot.rotation.x = -(h + k) * 0.55 + 0.5 * fl;
    }
    leg(this.legL, 1, 0.5, -0.9); leg(this.legR, -1, -0.35, -0.6);
    body.position.y = 0.93 - 0.86 * (1 - Math.cos(A * Math.abs(s))) * lerp(1, 0.25, run) + 0.05 * run * mv * Math.abs(c) + 0.004 * Math.sin(tm * 1.3) * (1 - mv);
    body.rotation.set(0, 0.07 * s * mv, 0.02 * c * mv);
    var lean = (0.05 + 0.3 * run) * mv;
    spine.rotation.set(-lean + 0.16 * br - 0.35 * fl, -0.12 * s * mv * (1 + run), 0);
    this.head.rotation.set((P.headPitch || 0) + lean * 0.7 - 0.1 * br, (P.headYaw || 0) + 0.08 * s * mv, 0);
    var aA = lerp(0.5, 1.1, run) * mv, eb = lerp(0.16, 1.45, run * mv), aL = this.armL, aR = this.armR;
    aL.sh.rotation.set(lerp(lerp(-aA * s, 1.75, br), 2.7 + 0.4 * Math.sin(tm * 2.1), fl), 0, lerp(-0.07, -0.75, fl) + 0.25 * br);
    aL.el.rotation.x = lerp(lerp(eb + 0.15 * mv * Math.max(0, -s), 1.5, br), 0.5, fl);
    aR.sh.rotation.set(lerp(aA * s, 2.5 + 0.4 * Math.sin(tm * 2.6 + 1), fl), 0, lerp(0.07, 0.8, fl));
    aR.el.rotation.x = lerp(lerp(eb + 0.15 * mv * Math.max(0, s), 0.1, rc), 0.6, fl);
    if (rc > 0.001 && P.target) {              // 오른팔을 목표 지점으로 뻗는다
      this.root.updateMatrixWorld(true);
      this._v.copy(P.target); spine.worldToLocal(this._v); this._v.sub(aR.sh.position).normalize();
      this._q.setFromUnitVectors(this._down, this._v); aR.sh.quaternion.slerp(this._q, rc * rc * (3 - 2 * rc));
    }
    // 망토
    var p = this.cape.geometry.attributes.position, wind = sat((P.wind === undefined ? 0.12 + (P.speed || 0) / 8.5 : P.wind)), i, j;
    for (j = 0; j <= ROWS; j++) for (i = 0; i <= COLS; i++) {
      var u = i / COLS - 0.5, v = j / ROWS, len = 1.0 * this.hem[i] * v;
      var sw = v * (0.1 + 1.05 * wind), wave = Math.sin(v * 5.5 - tm * (2.6 + 7 * wind) + i * 0.85) * 0.05 * (0.45 + 1.7 * wind) * v;
      var x = u * (0.43 + 0.36 * v) * (1 - 0.3 * wind * v) + 0.6 * wave * (0.3 + wind), y = 0.5 - Math.cos(sw) * len, z = 0.1 - 0.42 * u * u * (1 - v) + Math.sin(sw) * len + wave + 0.1 * v * (1 - wind);
      if (fl > 0) { y = lerp(y, 0.5 + len * 0.95 + wave, fl); z = lerp(z, 0.12 + 0.3 * v + wave * 2, fl); x = lerp(x, x * (1 + 0.5 * v), fl); }
      p.setXYZ(j * (COLS + 1) + i, x, y, z);
    }
    p.needsUpdate = true; this.cape.geometry.computeVertexNormals();
  };
  // ---- 1인칭의 두 팔 (카메라에 붙인다): 발걸음에 맞춰 번갈아 흔들린다 ----
  LD.FPArms = function (player) {
    var group = this.group = new THREE.Group(), cloth = player.mats[0], leather = player.mats[2], trim = player.mats[3];
    var glove = std(0x6a5c9c, 0.42, 0.45), rune = new THREE.MeshBasicMaterial({ color: col(LD.PAL.lav, 2.4) });
    this.mats = [glove, rune];
    function cyl(r0, r1, len, mat, z) { var m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, len, 14, 1), mat); m.rotation.x = -PI / 2; m.position.z = z; return m; }
    function bx(w, h, d, mat, x, y, z, rx, ry, rz) { var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0); return m; }
    function arm(sx) {
      var a = new THREE.Group();                       // 팔꿈치(+Z) → 손(-Z)
      a.add(cyl(0.056, 0.1, 0.36, cloth, 0.08), cyl(0.05, 0.058, 0.14, leather, -0.15));
      [-0.095, -0.215].forEach(function (z) { var t = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.008, 6, 20), trim); t.position.z = z; a.add(t); });
      var h = new THREE.Group(); h.position.z = -0.22; h.scale.setScalar(1.42); a.add(h);                     // 손 (손목이 원점)
      h.add(bx(0.082, 0.05, 0.095, glove, 0, 0, -0.05), bx(0.016, 0.004, 0.052, rune, 0, 0.028, -0.045), bx(0.05, 0.004, 0.012, rune, 0, 0.028, -0.048), bx(0.082, 0.014, 0.022, trim, 0, 0.022, -0.094));
      for (var f = 0; f < 4; f++) { var x = (f - 1.5) * 0.021; h.add(bx(0.018, 0.027, 0.05, glove, x, -0.006, -0.118, -0.35), bx(0.017, 0.023, 0.036, glove, x, -0.031, -0.142, -1.25)); }
      h.add(bx(0.024, 0.026, 0.06, glove, -sx * 0.052, -0.014, -0.07, -0.25, sx * 0.45, 0));
      a.traverse(function (o) { o.frustumCulled = false; });
      group.add(a); return a;
    }
    this.L = arm(-1); this.R = arm(1); group.visible = false;
  };
  LD.FPArms.prototype.update = function (P, k) {       // k: 보이는 정도 (0 이면 화면 아래로 내려간다)
    this.group.visible = k > 0.01; if (!this.group.visible) return;
    var run = P.run || 0, mv = P.move || 0, down = (1 - k) * 0.55;
    [[this.L, -1], [this.R, 1]].forEach(function (d) {
      var a = d[0], sx = d[1], s = Math.sin(P.phase + (sx > 0 ? PI : 0)), amp = mv * (0.35 + 0.65 * run);
      a.position.set(sx * (0.29 - 0.025 * s * amp), -0.32 + 0.085 * s * amp - 0.12 * (1 - mv) - down, -0.37 - 0.12 * s * amp);
      a.rotation.set(0.3 + 0.42 * s * amp, sx * 0.24, -sx * 0.75);
    });
  };
  LD.Player.prototype.dispose = function () { this.root.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); this.mats.forEach(function (m) { m.dispose(); }); };
})(window);
