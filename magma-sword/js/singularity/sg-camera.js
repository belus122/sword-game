/*
 * sg-camera.js — 카메라: 컷 없는 한 번의 빠른 낙하
 * ------------------------------------------------------------------
 *   SG.cam.apply(camera, t)   SG.cam.state = { pos, target, fov, roll, rush }
 * 0 ~ 38초: 블랙홀(원점)을 향해 극좌표 (r, 방위각, 고도) 로 떨어진다. 3 ~ 10초에 내리꽂히듯 가장 빠르고, 지평선 근처에서는
 *   시간 지연으로 느려지다 38초에 거의 멈춘다. 고도는 15도 → 7도 (원반을 시선각 75 ~ 83도로 본다).
 *   검이 찢기는 순간(SG.impact)마다 짧게 흔들린다. rush 는 다가가는 빠르기 (후처리의 방사형 흐림 세기).
 * 38초 이후: 암전 동안 자리를 옮겨, 원점에 선 최종 검을 돌며 다가간다 (마지막은 가드의 클로즈업).
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, SG = global.SG, V3 = THREE.Vector3;
  var rC = SG.spline([[0, 270], [3, 250], [6.2, 172], [10, 64], [17, 36], [24, 23.5], [31.6, 14], [35.4, 10.2], [38, 8.6]]);
  var az = SG.spline([[0, 0], [3, 0.02], [10, 0.16], [24, 0.42], [38, 0.62]]);
  var el = SG.spline([[0, 0.26], [10, 0.22], [24, 0.16], [38, 0.12]]);
  var fov = SG.spline([[0, 42], [3, 44], [10, 50], [24, 54], [38, 60], [38.01, 42], [50, 42], [58.1, 36]]);
  var sx = SG.spline([[0, -0.06], [3, -0.045], [10, -0.02], [24, 0]]), sy = SG.spline([[0, -0.03], [10, -0.012], [24, 0]]);      // 블랙홀을 화면 가운데에서 살짝 비켜 둔다
  var d2 = SG.spline([[38, 10], [43.5, 8.2], [48, 7.0], [51.7, 5.6], [58.1, 2.7]]), az2 = SG.spline([[38, 0.5], [43.5, 0.75], [60, 1.9]]);
  var el2 = SG.spline([[38, 0.1], [48, 0.16], [58.1, 0.07]]), ty2 = SG.spline([[38, 1.15], [50, 1.15], [57.1, 0.3]]);
  var st = { pos: new V3(), target: new V3(), fov: 50, roll: 0, rush: 0 }, right = new V3(), up = new V3(0, 1, 0), fw = new V3(), cu = new V3();

  SG.camAt = function (t, o) {
    var a, e, r;
    if (t < SG.T.dark) {
      r = rC(t); a = az(t); e = el(t);
      o.pos.set(r * Math.cos(e) * Math.cos(a), r * Math.sin(e), r * Math.cos(e) * Math.sin(a));
      fw.copy(o.pos).multiplyScalar(-1).normalize(); right.crossVectors(fw, up).normalize();
      o.target.copy(right).multiplyScalar(r * sx(t)).addScaledVector(up, r * sy(t));
      // 충격: 검이 찢길 때마다 짧고 빠르게 흔들린다 (결정적 — 사인파의 합)
      var k = SG.impact(t) * 0.0035 * r;
      if (k > 1e-5) { cu.crossVectors(right, fw); o.target.addScaledVector(right, k * (0.6 * Math.sin(t * 53.1) + 0.4 * Math.sin(t * 31.7 + 1.3))).addScaledVector(cu, k * (0.6 * Math.sin(t * 47.3 + 2.1) + 0.4 * Math.sin(t * 29.9))); }
      o.roll = 0.018 * Math.sin(t * 0.25) + 0.004 * SG.impact(t) * Math.sin(t * 41.0);
      o.rush = Math.min(1, Math.max(0, (rC(t - 0.05) - rC(t + 0.05)) * 10 / r * 2.5));
    } else {
      r = d2(t); a = az2(t); e = el2(t);
      o.target.set(0, ty2(t), 0);
      o.pos.set(r * Math.cos(e) * Math.cos(a), o.target.y + r * Math.sin(e), r * Math.cos(e) * Math.sin(a));
      o.roll = 0; o.rush = 0;
    }
    o.fov = fov(t);
    return o;
  };
  SG.cam = {
    state: st,
    apply: function (camera, t) {
      SG.camAt(t, st);
      camera.position.copy(st.pos); camera.up.set(0, 1, 0); camera.lookAt(st.target);
      if (st.roll) camera.rotateZ(st.roll);
      // 세로로 긴 화면(모바일): 가로 화각이 너무 좁아져 원반이 잘리지 않게 세로 화각을 넓힌다
      var k = Math.max(1, Math.min(2.3, 1.15 / camera.aspect)), f = k > 1 ? 2 * Math.atan(Math.tan(st.fov * Math.PI / 360) * k) * 180 / Math.PI : st.fov;
      if (Math.abs(camera.fov - f) > 1e-4) { camera.fov = f; camera.updateProjectionMatrix(); }
      camera.updateMatrixWorld();
    }
  };
})(window);
