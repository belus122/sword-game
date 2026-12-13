/*
 * sg-swords.js — 블랙홀에 끌려가 파괴되는 기존 검들(+0 ~ +24) 과, 그 조각이 다시 모이는 연출
 * ------------------------------------------------------------------
 *   new SG.Swords(scene, camera)  → update(t, S)      검은 SwordModel.createSword(level) 의 실제 모델을 그대로 쓴다 (새로 만들지 않는다).
 *   new SG.Shards(scene, sword)   → update(t)         파괴된 검들의 색 조각이 한 점으로 모여 최종 검의 모양을 이룬다.
 * 이 파일은 화면 연출만 한다 — 저장 데이터 · 보유 검 · 재화에는 손대지 않는다.
 *
 * 검 하나의 일생 (SG.SWORDS 의 S · D):
 *   떠 있음 → 끌려감(나선 낙하, 공전 각속도 ω = K r^-3/2) → S: 조석력에 늘어나기 시작 (궤도 방향으로 길어지고 수직으로 눌린다) · 가열
 *   → 입자로 풀려 원반을 따라 돌며 지평선으로 빨려든다 → D: 사라짐.   +24 는 흐름을 거슬러 버티다 지평선 앞에서 얼어붙듯 붉게 사그라든다.
 * 조석 변형은 검 전체에 거는 선형 변환이다 (검마다 재질 · 셰이더가 제각각이라 정점 셰이더를 공통으로 고칠 수 없다).
 * 렌즈: 블랙홀보다 가까운 검은 보통의 메시로 그리고 (약한 장의 겉보기 위치 이동만 준다), 블랙홀 너머의 검은 층 1 로 옮겨
 *       카메라 중심 큐브맵에 그린 뒤 sg-hole.js 가 휘어진 광선으로 읽는다. 입자는 한 알씩 앞뒤를 가려 두 패스에 나눠 그린다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, SG = global.SG, T = SG.T, H = SG.HOLE, ss = SG.ss, sat = SG.sat, lerp = SG.lerp, V3 = THREE.Vector3, PI = Math.PI;
  var HOT = SG.col(0xffc890), TH_END = T.dark + 1, DT = 0.01, NT = Math.round(TH_END / DT), ORB = 2.5;      // ORB: 짧아진 시간표에 맞춘 공전 배율

  var P_VS = [
    'attribute vec3 aSeed; attribute vec3 aCol;',
    'uniform float uProg; uniform float uHeat; uniform float uFade; uniform float uPass; uniform float uPx; uniform vec3 uCam; uniform float uSpin;',
    'varying vec3 vC; varying float vA;',
    'void main() {',
    '  vec3 pw = (modelMatrix * vec4(position, 1.0)).xyz;',
    '  float q = clamp((uProg - aSeed.x * 0.7) / 0.3, 0.0, 1.0);',                                  // 0 검에 붙어 있다 → 1 지평선
    '  float r = length(pw.xz), th = atan(pw.z, pw.x);',
    '  float rr = max(2.06, mix(r, 2.1, pow(q, 1.5)) + (aSeed.y - 0.5) * 1.4 * q * (1.0 - q));',
    '  float tt = th + uSpin * q * (1.0 + 5.0 * aSeed.z) * pow(8.0 / max(rr, 2.6), 1.5);',         // 안쪽일수록 빨리 돈다 → 원반을 따라 길게 번진다
    '  float yy = pw.y * (1.0 - q) * (1.0 - q) + (fract(aSeed.z * 7.3) - 0.5) * 0.35 * q * (1.0 - q);',
    '  vec3 P = vec3(rr * cos(tt), yy, rr * sin(tt));',
    '  float D = length(uCam); vec3 A = -uCam / D; vec3 rel = P - uCam; float s = dot(rel, A);',
    '  bool front = s < D;',
    '  if (uPass < 0.5 && front) {',                                                               // 가까운 쪽: 약한 장 근사의 겉보기 위치 이동
    '    vec3 perp = rel - s * A; float b = max(length(perp) * D / max(s, 0.5), 6.0), z = s - D;',
    '    P += perp / max(length(perp), 1e-3) * (2.0 / b) * (sqrt(z * z + b * b) - sqrt(D * D + b * b) + (z + D) * D / sqrt(D * D + b * b));',
    '  }',
    '  float hot = clamp(uHeat + q * 1.5, 0.0, 1.0);',
    '  vC = mix(aCol, vec3(1.0, 0.72, 0.42) * 2.2, hot * (1.0 - q * 0.6));',
    '  vC = mix(vec3(0.9, 0.12, 0.02) * 0.35, vC, smoothstep(2.3, 5.2, rr));',                     // 지평선 앞에서는 붉고 어둡게 (적색편이)
    '  vA = uFade * mix(uHeat * 0.55, 1.0, smoothstep(0.0, 0.08, q)) * smoothstep(2.1, 3.0, rr);',
    '  vec4 mv = viewMatrix * vec4(P, 1.0);',
    '  gl_Position = (uPass < 0.5) == front ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);', // 이 패스의 것이 아니면 버린다
    '  gl_PointSize = clamp(uPx * (0.05 + 0.07 * aSeed.y) / max(-mv.z, 0.1), 1.0, 40.0);',
    '}'].join('\n');
  var P_FS = 'varying vec3 vC; varying float vA; void main() { vec2 c = gl_PointCoord - 0.5; float d = dot(c, c) * 4.0; if (d > 1.0) discard; gl_FragColor = vec4(vC * vA * (1.0 - d) * (1.0 - d), 1.0); }';

  SG.Swords = function (scene, camera) {
    var self = this, C0 = SG.camAt(0, { pos: new V3(), target: new V3() }).pos.clone(), fw = C0.clone().multiplyScalar(-1).normalize(), rt = new V3().crossVectors(fw, new V3(0, 1, 0)).normalize(), up = new V3().crossVectors(rt, fw);
    this.camera = camera; this.pxMain = 1000; this.pxCube = 300; this.anyFar = false;
    // 처음 자리: 카메라 앞쪽에 흩어져 떠 있다 [앞, 옆, 위]
    var GAL = [[16, -5.5, -2.2], [23, 4.5, 2.6], [30, -9, 3.4], [21, 9.5, -3.6], [38, -1.5, 5.2], [34, 12, 1.2], [44, -12.5, -2.4], [48, 6, -5.4], [29, 0.6, 0.2]];
    this.items = SG.SWORDS.map(function (def, i) {
      var h = global.SwordModel.createSword(def.lv, 'fire'), it = { def: def, i: i, h: h, far: null, mats: [] };
      it.root = new THREE.Group(); it.st = new THREE.Group(); it.st.matrixAutoUpdate = false; it.spin = new THREE.Group();
      h.group.position.y = -1.0;                                         // 뷰어와 같은 중심 맞춤
      it.spin.add(h.group); it.st.add(it.spin); it.root.add(it.st); scene.add(it.root);
      h.update(0, 0);
      // 검에 딸린 조명은 끈다: 검이 층을 옮기거나 사라질 때마다 조명 수가 바뀌어 모든 재질의 셰이더가 다시 엮이는 것(끊김)을 막는다
      h.group.traverse(function (o) { if (o.isLight) o.visible = false; });
      // 가열용: 빛을 받는 재질의 발광을 기억해 둔다
      h.group.traverse(function (o) {
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { if (m.isMeshStandardMaterial && it.mats.indexOf(m) < 0) { it.mats.push(m); m.userData.sgE = m.emissive.clone(); m.userData.sgI = m.emissiveIntensity; } });
      });
      // 입자: 검의 꼭짓점에서 뽑는다
      it.spin.updateMatrixWorld(true);
      var pts = [], v = new V3(), total = 0, want = Math.floor(1500 * SG.q.part), r = SG.rng(700 + i * 31);
      h.group.traverse(function (o) { if (o.isMesh && o.geometry && o.geometry.attributes.position) total += o.geometry.attributes.position.count; });
      var stride = Math.max(1, Math.floor(total / want));
      h.group.traverse(function (o) {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
        var p = o.geometry.attributes.position, j;
        for (j = Math.floor(r() * stride); j < p.count; j += stride) { v.fromBufferAttribute(p, j).applyMatrix4(o.matrixWorld); if (v.lengthSq() < 60) pts.push(v.x, v.y, v.z); }
      });
      var n = pts.length / 3, seed = new Float32Array(n * 3), colr = new Float32Array(n * 3), base = SG.col(def.color), k;
      for (k = 0; k < n; k++) { seed[k * 3] = r(); seed[k * 3 + 1] = r(); seed[k * 3 + 2] = r(); var b = 0.7 + 1.5 * r() * r(); colr[k * 3] = base.r * b + 0.04; colr[k * 3 + 1] = base.g * b + 0.04; colr[k * 3 + 2] = base.b * b + 0.04; }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(colr, 3));
      it.pu = { uProg: { value: 0 }, uHeat: { value: 0 }, uFade: { value: 0 }, uPass: { value: 0 }, uPx: { value: 1000 }, uCam: { value: new V3() }, uSpin: { value: 1 } };
      it.pm = new THREE.ShaderMaterial({ uniforms: it.pu, vertexShader: P_VS, fragmentShader: P_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      it.points = new THREE.Points(g, it.pm); it.points.frustumCulled = false; it.points.layers.enable(1); it.points.visible = false;
      it.points.onBeforeRender = function (rn, sc, cam) { var main = cam === self.camera; it.pu.uPass.value = main ? 0 : 1; it.pu.uPx.value = main ? self.pxMain : self.pxCube; it.pm.uniformsNeedUpdate = true; };
      it.spin.add(it.points);

      // 궤적: 반지름 · 높이는 곡선으로, 방위각은 공전 각속도를 미리 적분해 둔다 (결정적)
      var gp = C0.clone().addScaledVector(fw, GAL[i][0]).addScaledVector(rt, GAL[i][1]).addScaledVector(up, GAL[i][2]);
      var rg = Math.sqrt(gp.x * gp.x + gp.z * gp.z), th0 = Math.atan2(gp.z, gp.x), last = i === 8;
      var L = def.D - def.S;
      it.r = SG.spline(last
        ? [[0, rg], [3, rg - 0.6], [6.2, rg * 0.58], [10, 46], [17, 21], [24, 16.5], [31.6, 12], [34.9, 7.2], [36.7, 4.6], [37.6, 3.3], [38.2, 3.2]]
        : [[0, rg], [3, rg - 0.6], [6.2, rg * 0.58], [10, i < 2 ? 19 + 5 * i : 29 + 2.6 * i]].concat(def.S - 3 > 11 ? [[def.S - 3, 16.5 + 0.35 * i]] : [], [[def.S, 12.5], [def.D - 0.18 * L, 6.0], [def.D, 2.6]]));      // 바깥 원반에서 차례를 기다리다 → 늘어나며 빨려든다
      it.y = function (t) { return gp.y * (1 - ss(4, 12.8, t)) + 0.25 * Math.sin(t * 0.9 + i * 1.7) * (1 - ss(def.S - 0.4 * L, def.S + 0.3 * L, t)); };
      it.th = new Float32Array(NT + 1); it.th[0] = th0;
      for (k = 1; k <= NT; k++) { var tk = (k - 0.5) * DT; it.th[k] = it.th[k - 1] + DT * ORB * H.K * Math.pow(Math.max(it.r(tk), 2.6), -1.5) * ss(3.6, 11, tk) * SG.rate(tk) * (last ? 1 - ss(30.7, 32.7, tk) : 1); }
      it.q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 1.3, r() * 6.28, (r() - 0.5) * 1.5));
      it.rot = 0.2 + 0.24 * r();
      return it;
    });
    this._v = { p: new V3(), a: new V3(), rel: new V3(), perp: new V3(), sd: new V3(), rh: new V3(), tg: new V3(), lat: new V3(), y: new V3(0, 1, 0) };
    this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion(); this._cs = { pos: new V3(), target: new V3() };
  };
  SG.Swords.prototype = {
    thAt: function (it, t) {
      var x = sat(t / TH_END) * NT, k = Math.min(NT - 1, Math.floor(x)), a = lerp(it.th[k], it.th[k + 1], x - k);
      if (it.i === 8 && t > 29.7) {      // 마지막 검은 흐름을 거슬러 카메라와 블랙홀 사이에서 버틴다
        var c = SG.camAt(t, this._cs).pos, tg = Math.atan2(c.z, c.x) + 0.2; tg += 2 * PI * Math.round((a - tg) / (2 * PI)); a = lerp(a, tg, ss(29.7, 33.5, t));
      }
      return a;
    },
    posAt: function (it, t, o) { var r = it.r(t), a = this.thAt(it, t); return o.set(r * Math.cos(a), it.y(t), r * Math.sin(a)); },
    setLayer: function (it, far) {
      if (it.far === far) return; it.far = far;
      var pts = it.points; it.h.group.traverse(function (o) { o.layers.set(far ? 1 : 0); });
      pts.layers.set(0); pts.layers.enable(1);
    },
    update: function (t, S) {
      var v = this._v, cam = S.camera.position, D = cam.length(), i, any = false, live = t < T.dark + 1;
      v.a.copy(cam).multiplyScalar(-1 / D);
      for (i = 0; i < this.items.length; i++) {
        var it = this.items[i], d = it.def, L = d.D - d.S, gone = t >= d.D + 0.5 * L || !live;
        it.root.visible = !gone; if (gone) continue;
        var p = this.posAt(it, t, v.p), r = Math.sqrt(p.x * p.x + p.z * p.z);
        // 단계별 길이 L = D - S 에 비례한 일정: 가열 → 조석 변형 → 얇아짐 → 입자로 풀림
        var tide = Math.pow(ss(d.S, d.D - 0.2 * L, t), 1.6), heat = ss(d.S - 0.45 * L, d.D - 0.28 * L, t), thin = 1 - ss(d.D - 0.45 * L, d.D - 0.24 * L, t), meshOn = t < d.D - 0.24 * L;
        // 궤도 방향 (안쪽으로 감겨 드는 나선)
        v.rh.set(p.x / r, 0, p.z / r); v.tg.set(-v.rh.z, 0, v.rh.x); v.sd.copy(v.tg).multiplyScalar(0.83).addScaledVector(v.rh, -0.55).normalize(); v.lat.crossVectors(v.sd, v.y);
        // 앞 · 뒤 판정과 겉보기 위치 이동
        v.rel.copy(p).sub(cam); var s = v.rel.dot(v.a), front = s < D;
        it.root.position.copy(p);
        if (front) {
          v.perp.copy(v.rel).addScaledVector(v.a, -s); var pl = v.perp.length(), b = Math.max(pl * D / Math.max(s, 0.5), 6), z = s - D, q = Math.sqrt(D * D + b * b);
          if (pl > 1e-3) it.root.position.addScaledVector(v.perp, (2 / b) * (Math.sqrt(z * z + b * b) - q + (z + D) * D / q) / pl);
        }
        this.setLayer(it, !front); if (!front) any = true;
        // 자세: 떠 있을 때는 제멋대로 → 끌려가며 칼끝이 궤도 방향을 향한다
        var al = ss(d.S - L, d.S + 0.15 * L, t);
        this._q.copy(it.q0); this._q2.setFromAxisAngle(v.y, t * it.rot); this._q.premultiply(this._q2);
        this._q2.setFromUnitVectors(v.y, v.sd); this._q.slerp(this._q2, al);
        it.spin.quaternion.copy(this._q);
        // 조석 변형: 궤도 방향으로 늘이고, 수직 · 옆으로 누른다
        var sl = 1 + 4 * tide, su = Math.pow(sl, -0.75) * thin, sw = Math.pow(sl, -0.35) * thin, e = it.st.matrix.elements, a = v.sd, u = v.y, l = v.lat;
        e[0] = sl * a.x * a.x + su * u.x * u.x + sw * l.x * l.x; e[1] = sl * a.y * a.x + su * u.y * u.x + sw * l.y * l.x; e[2] = sl * a.z * a.x + su * u.z * u.x + sw * l.z * l.x; e[3] = 0;
        e[4] = sl * a.x * a.y + su * u.x * u.y + sw * l.x * l.y; e[5] = sl * a.y * a.y + su * u.y * u.y + sw * l.y * l.y; e[6] = sl * a.z * a.y + su * u.z * u.y + sw * l.z * l.y; e[7] = 0;
        e[8] = sl * a.x * a.z + su * u.x * u.z + sw * l.x * l.z; e[9] = sl * a.y * a.z + su * u.y * u.z + sw * l.y * l.z; e[10] = sl * a.z * a.z + su * u.z * u.z + sw * l.z * l.z; e[11] = 0;
        e[12] = e[13] = e[14] = 0; e[15] = 1;
        it.h.group.visible = meshOn;
        if (meshOn) {
          it.h.update(SG.clock(t), 0);
          if (it._heat !== heat) { it._heat = heat; for (var m = 0; m < it.mats.length; m++) { var mt = it.mats[m]; mt.emissive.copy(mt.userData.sgE).lerp(HOT, heat * 0.85); mt.emissiveIntensity = mt.userData.sgI + 3.2 * heat; } }
        }
        // 입자
        var prog = ss(d.S + 0.07 * L, d.D + (i === 8 ? 0 : 0.2 * L), t), pu = it.pu;
        it.points.visible = heat > 0.02;
        pu.uProg.value = prog; pu.uHeat.value = heat; pu.uCam.value.copy(cam); pu.uSpin.value = i === 8 ? 0.25 : 1;
        pu.uFade.value = ss(d.S - 0.45 * L, d.S - 0.15 * L, t) * (1 - ss(d.D + 0.2 * L, d.D + 0.5 * L, t)) * (i === 8 ? 1 - ss(36.7, 37.9, t) : 1);
      }
      this.anyFar = any;
    },
    dispose: function () { this.items.forEach(function (it) { it.h.dispose(); it.points.geometry.dispose(); it.pm.dispose(); }); }
  };

  // ---- 색 조각: 한 점으로 모여 최종 검이 된다 -------------------------------
  SG.Shards = function (scene, sword) {
    var n = Math.floor(900 * SG.q.part), r = SG.rng(2525), cols = sword.COLORS.map(function (c) { return SG.col(c); }), pts = [], v = new V3(), i;
    sword.set({ form: 1 }); sword.update(0); sword.group.updateMatrixWorld(true);
    sword.group.traverse(function (o) { if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || o.userData.noShadow) return; var p = o.geometry.attributes.position; for (var j = 0; j < p.count; j += 3) { v.fromBufferAttribute(p, j).applyMatrix4(o.matrixWorld); pts.push(v.clone()); } });
    this.mesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.03, 0), new THREE.MeshBasicMaterial({ fog: false }), n);
    this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(this.mesh);
    this.d = [];
    for (i = 0; i < n; i++) {
      var tg = pts[Math.floor(r() * pts.length)], dist = Math.abs(tg.y - 0.08) / 3.25, ci = Math.floor(r() * 9), c = cols[ci].clone().multiplyScalar(1.6 + 3.2 * r() * r());
      this.d.push({ tg: tg, s: T.gather - 0.5 + 2.4 * r(), a: T.born + 0.3 + 3.9 * sat(dist) + 0.3 * r(), R: 9 + 20 * r(), ph: r() * 6.283, w: (4 + 5 * r()) * (r() > 0.5 ? 1 : -1), Y: (r() - 0.5) * 16, sc: 0.5 + 1.3 * r() * r(), ax: new V3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), sp: 3 + 9 * r() });
      this.mesh.setColorAt(i, c);
    }
    this.mesh.instanceColor.needsUpdate = true;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new V3(); this._s = new V3();
  };
  SG.Shards.prototype = {
    update: function (t) {
      var on = t > T.gather - 0.5 && t < T.formed + 2; this.mesh.visible = on; if (!on) return;
      for (var i = 0; i < this.d.length; i++) {
        var d = this.d[i], u = sat((t - d.s) / (d.a - d.s)), k = 1 - u, R = d.R * Math.pow(k, 2.1), ang = d.ph + d.w * Math.pow(k, 1.4), sc = u <= 0 ? 0 : d.sc * ss(0, 0.06, u) * (t > d.a ? 0.8 * (1 - ss(0, 1.5, t - d.a)) : 1);      // 내려앉은 조각은 검의 모양으로 잠시 빛나다 식어 검게 스민다
        this._p.set(d.tg.x + R * Math.cos(ang), d.tg.y * (1 - Math.pow(k, 3)) + 0.08 * Math.pow(k, 3) + d.Y * Math.pow(k, 1.6), d.tg.z + R * Math.sin(ang));     // 먼저 가드 자리의 한 점을 돌다가, 제자리로 흩어져 내려앉는다
        this._q.setFromAxisAngle(d.ax, t * d.sp); this._s.setScalar(Math.max(sc, 1e-5));
        this.mesh.setMatrixAt(i, this._m.compose(this._p, this._q, this._s));
      }
      this.mesh.instanceMatrix.needsUpdate = true;
    },
    dispose: function () { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
  };
})(window);
