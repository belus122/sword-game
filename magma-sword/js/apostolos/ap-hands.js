/*
 * ap-hands.js — FirstPersonHands
 * ------------------------------------------------------------------
 * 외부 손 모델(스키닝된 메시)이 없어, 뼈대(손목 → 손바닥 → 손가락 마디 3개 × 5)를 코드로 만들고 절차적으로 움직인다.
 * 맨손 대신 "가죽 장갑 + 손등 갑 + 팔 보호대" 차림: 단순한 형상으로도 어색하지 않게 읽힌다.
 * 팔뚝은 화면 아래(몸 쪽)에서 뻗어 나오므로 손이 허공에 떠 보이지 않는다.
 *   오른손: 검을 든다 · 떠오른 검으로 뻗는다 · 움켜쥔다.   왼손(거울상): 기운의 파동을 막아 든다.
 *
 * 손의 기준 자세(오른손): 손가락 = -Z, 엄지 쪽 = +Y, 손바닥이 보는 쪽 = -X  → "악수" 자세.
 *   검을 쥐면 손잡이 축이 손의 +Y 와 나란하다 (hand.anchor 에 검의 손잡이 중심이 온다).
 *   hands.set({ pos: Vector3(카메라 기준), quat, curl: 0~1, thumb: 0~1, spread: 0~1, vis: 0~1 })
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, AP = global.AP, V3 = THREE.Vector3;

  AP.Hands = function (env, left) {
    var leather = new THREE.MeshStandardMaterial({ color: 0x18222a, roughness: 0.62, metalness: 0.15, envMap: env, envMapIntensity: 0.35 });
    var cloth = new THREE.MeshStandardMaterial({ color: 0x15303a, roughness: 0.85, metalness: 0.05 });
    var plate = new THREE.MeshStandardMaterial({ color: 0xcfdde4, roughness: 0.3, metalness: 0.95, envMap: env, envMapIntensity: 1.2, flatShading: true });
    var trim = new THREE.MeshStandardMaterial({ color: 0xffd27a, roughness: 0.32, metalness: 1, envMap: env, envMapIntensity: 1.2 });
    var gem = new THREE.MeshStandardMaterial({ color: 0x8fe9ff, roughness: 0.15, metalness: 0.1, emissive: AP.PAL.turq, emissiveIntensity: 0.5, flatShading: true });
    this.gem = gem;
    this.root = new THREE.Group(); this.root.name = left ? 'handL' : 'handR';          // 카메라의 자식
    if (left) this.root.scale.x = -1;                                                   // 왼손은 오른손의 거울상
    function cap(r, len) { var g = new THREE.CapsuleGeometry(r, len, 3, 8); g.rotateX(Math.PI / 2); g.translate(0, 0, -len / 2); return g; }   // 관절(원점)에서 -Z 로 뻗는 마디

    // ---- 팔 (팔꿈치 쪽 → 손목). 길이 방향 = -Z ----
    var arm = this.arm = new THREE.Group(); this.root.add(arm);
    var sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.068, 0.62, 12), cloth); sleeve.rotation.x = -Math.PI / 2; sleeve.position.z = 0.44; arm.add(sleeve);
    var fore = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.05, 0.24, 12), leather); fore.rotation.x = -Math.PI / 2; fore.position.z = 0.13; arm.add(fore);
    var bracer = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.056, 0.17, 8, 1, true, -0.2, Math.PI + 0.4), plate); bracer.material.side = THREE.DoubleSide;
    bracer.rotation.x = -Math.PI / 2; bracer.position.z = 0.17; arm.add(bracer);
    [0.085, 0.255].forEach(function (z, i) { var b = new THREE.Mesh(new THREE.TorusGeometry(i ? 0.058 : 0.045, 0.0045, 6, 20), trim); b.position.z = z; arm.add(b); });
    var bg = new THREE.Mesh(new THREE.OctahedronGeometry(0.012, 0), gem); bg.position.set(0.048, 0, 0.17); bg.scale.z = 2.2; arm.add(bg);

    // ---- 손 ----
    var hand = this.hand = new THREE.Group(); this.root.add(hand);
    var palm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.088, 0.1, 2, 2, 2), leather); palm.position.set(0, 0, -0.052); hand.add(palm);
    (function (g) { var p = g.attributes.position, v = new V3(); for (var i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); var k = 1 - 0.16 * (Math.abs(v.y) / 0.044) * (Math.abs(v.z) / 0.05); p.setXYZ(i, v.x * (0.75 + 0.25 * k), v.y * k, v.z * k); } g.computeVertexNormals(); })(palm.geometry);
    var wrist = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), leather); wrist.scale.set(0.8, 1, 1.1); wrist.position.z = 0.005; hand.add(wrist);
    var heel = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), leather); heel.position.set(-0.008, 0.026, -0.022); heel.scale.set(0.8, 1.1, 1.5); hand.add(heel);      // 엄지 두덩
    var back = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.074, 0.074), plate); back.position.set(0.018, 0, -0.05); hand.add(back);
    var backTrim = new THREE.Mesh(new THREE.BoxGeometry(0.0085, 0.01, 0.078), trim); backTrim.position.set(0.0185, 0, -0.05); hand.add(backTrim);
    var hg = new THREE.Mesh(new THREE.OctahedronGeometry(0.009, 0), gem); hg.position.set(0.024, 0, -0.05); hg.scale.set(0.6, 1.4, 1.4); hand.add(hg);

    this.fingers = [];
    var FY = [0.033, 0.011, -0.011, -0.033], FL = [1.0, 1.1, 1.02, 0.8], self = this;
    FY.forEach(function (y, i) {
      var s = FL[i], rad = i === 3 ? 0.0082 : 0.0094, L = [0.04 * s, 0.026 * s, 0.021 * s];
      var j0 = new THREE.Group(); j0.position.set(-0.002, y, -0.1 + (i === 3 ? 0.006 : 0) + (i === 0 ? 0.002 : 0)); hand.add(j0);
      j0.add(new THREE.Mesh(cap(rad, L[0]), leather));
      var kn = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.019, 0.02), plate); kn.position.set(0.008, 0, 0.002); j0.add(kn);          // 손마디 갑
      var j1 = new THREE.Group(); j1.position.z = -L[0] - 0.003; j0.add(j1); j1.add(new THREE.Mesh(cap(rad * 0.94, L[1]), leather));
      var pl = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.014, L[0] * 0.7), plate); pl.position.set(0.008, 0, -L[0] * 0.5); j0.add(pl);
      var j2 = new THREE.Group(); j2.position.z = -L[1] - 0.003; j1.add(j2); j2.add(new THREE.Mesh(cap(rad * 0.86, L[2]), leather));
      self.fingers.push({ j: [j0, j1, j2], y: y, k: [0.95, 1.15, 0.8], i: i });
    });
    var t0 = new THREE.Group(); t0.position.set(-0.012, 0.04, -0.03); hand.add(t0);          // 엄지: 손바닥 위쪽 뒤에서 앞 · 안쪽으로
    t0.add(new THREE.Mesh(cap(0.011, 0.034), leather));
    var t1 = new THREE.Group(); t1.position.z = -0.037; t0.add(t1); t1.add(new THREE.Mesh(cap(0.0098, 0.028), leather));
    this.thumb = [t0, t1];
    this.anchor = new THREE.Object3D(); this.anchor.position.set(-0.034, 0.0, -0.072); hand.add(this.anchor);      // 검의 손잡이 중심이 놓일 자리

    this.base = new V3(0.34, -0.66, 0.22);         // 팔이 뻗어 나오는 몸 쪽 자리 (카메라 기준)
    this._d = new V3(); this._z = new V3(0, 0, -1);
    this.root.traverse(function (o) { if (o.isMesh) o.frustumCulled = false; });
    this.root.visible = false;
  };

  AP.Hands.prototype.set = function (p) {
    if (p.vis <= 0.001) { this.root.visible = false; return; }
    this.root.visible = true;
    this.hand.position.copy(p.pos); this.hand.quaternion.copy(p.quat);
    var d = this._d.copy(p.pos).sub(this.base).normalize();                             // 팔: 몸 쪽 기준점에서 손목을 향한다 (길이는 일정)
    this.arm.position.copy(p.pos); this.arm.quaternion.setFromUnitVectors(this._z, d);
    var curl = p.curl, sp = p.spread || 0;
    for (var i = 0; i < 4; i++) {
      var f = this.fingers[i], c = Math.min(1, curl * (1 + 0.08 * i));
      f.j[0].rotation.y = c * 1.45 * f.k[0]; f.j[1].rotation.y = c * 1.5 * f.k[1]; f.j[2].rotation.y = c * 1.1 * f.k[2];
      f.j[0].rotation.x = (i - 1.5) * -0.09 * sp - (i - 1.5) * 0.02;                    // 손가락 벌림
    }
    var th = p.thumb === undefined ? curl : p.thumb;
    this.thumb[0].rotation.set(0.75 - 0.3 * th, 0.55 + 0.75 * th, -0.5 * th); this.thumb[1].rotation.y = 0.15 + 0.9 * th;
  };
})(window);
