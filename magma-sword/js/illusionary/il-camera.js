/*
 * il-camera.js — CinematicCamera (FPV)
 * ------------------------------------------------------------------
 * 위치 · 시선 · 기울기(roll) · 화각이 모두 시간 t 의 함수다. 구간마다 경로와 속도의 성격이 다르다.
 *   0   별: 느리게 다가간다                    12  유적: 갈비뼈 굴을 꿰뚫으며 360도 회전, 끝에서 오른쪽으로 휙 돈다 (Whip Pan)
 *   20  숲: 지면에 붙어 좌우로 꺾다가 수직 상승   28  도시: 수직 급강하 → 큰길 → 옆으로 누워 골목 통과 → 둥근 문
 *   36  공허: 고리의 중심으로 돌진(360도 회전)   44  드림: 속도를 늦추고 구조물 둘레를 돈다
 *   60  붕괴: 720도 회전 · 뒤집힘 · 끌려 들어감   78  미지: 정적 뒤 폭발적으로 재가속해 별 둘레를 크게 돈다
 *   98  재구성: 검으로 다가가 천천히 돈다        113 돌진 → 손 → 마지막 구도
 *   IL.cam.apply(camera, t, S)   S.wt: 멈춤을 반영한 시각, S.aimY: 검의 높이
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, IL = global.IL, T = IL.T, ss = IL.ss, hit = IL.hit, V3 = THREE.Vector3, PI = Math.PI;
  var st = { p: new V3(), yaw: 0, pitch: 0, roll: 0, fov: 60 }, a = [0, 0, 0], v = new V3(), v2 = new V3(), eul = new THREE.Euler(0, 0, 0, 'YXZ'), i;
  function look(x, y, z) { var dx = x - st.p.x, dy = y - st.p.y, dz = z - st.p.z; st.yaw = Math.atan2(-dx, -dz); st.pitch = Math.atan2(dy, Math.sqrt(dx * dx + dz * dz)); }

  // ---- 0 THE FIRST STAR ----
  var oZ = IL.spline([[0, 64], [5, 58], [9.5, 40], [11.2, 22], [12, 9]]), oFov = IL.spline([[0, 46], [9, 50], [12, 74]]);
  function opening(t) { st.p.set(0.6 * Math.sin(t * 0.21), 0.4 * Math.sin(t * 0.17 + 1), oZ(t)); look(0, 0, 0); st.roll = 0.05 * Math.sin(t * 0.3) + 0.7 * ss(10.4, 12, t); st.fov = oFov(t); }

  // ---- 12 SUNKEN RUINS ----
  var rCurve = new THREE.CatmullRomCurve3(IL.RUINS.path.map(function (p) { return new V3(p[0], p[1], p[2]); }));
  var rU = IL.spline([[0, 0], [1.0, 0.13], [2.6, 0.35], [4.6, 0.62], [6.2, 0.8], [8, 0.95]]);
  var rRoll = IL.spline([[0, 0.5], [1.0, 0], [2.4, -0.3], [2.9, 0], [4.5, 2 * PI], [5.4, 2 * PI - 0.3], [6.2, 2 * PI + 0.28], [7.2, 2 * PI]]);
  var rFov = IL.spline([[0, 66], [1, 82], [2.8, 86], [4.4, 98], [5.4, 82], [7.3, 86], [8, 104]]);
  function ruins(lt) {
    var u = rU(lt); rCurve.getPointAt(u, st.p); rCurve.getPointAt(Math.min(1, u + 0.05), v); look(v.x, v.y, v.z);
    st.roll = rRoll(lt); st.fov = rFov(lt);
    st.yaw -= 2.9 * Math.pow(ss(7.35, 8.0, lt), 2);                            // 끝: 오른쪽으로 휙
  }

  // ---- 20 FORGOTTEN FOREST ----
  var fZ = IL.spline([[0, 88], [0.8, 76], [3, 36], [5, -2], [6.4, -30], [8, -62]]), fFov = IL.spline([[0, 96], [0.7, 82], [5.8, 86], [6.6, 98], [8, 112]]);
  function fPos(lt, out) { var z = fZ(lt), rise = Math.pow(ss(6.1, 8.0, lt), 2); return out.set(IL.FOREST.pathX(z) + 0.4 * Math.sin(lt * 1.7), 0.85 + 0.28 * Math.sin(lt * 2.3) + 118 * rise, z); }
  function fYaw(lt) { fPos(lt, v); fPos(lt + 0.28, v2); return Math.atan2(-(v2.x - v.x), -(v2.z - v.z)); }
  function forest(lt) {
    fPos(lt, st.p); fPos(lt + 0.28, v); look(v.x, v.y, v.z);
    st.pitch = Math.min(1.5, st.pitch - 0.03 + 0.45 * ss(6.0, 7.2, lt));        // 솟구치기 직전에 먼저 고개를 든다
    var rate = (fYaw(lt + 0.12) - fYaw(lt - 0.12)) / 0.24;
    st.roll = Math.max(-0.95, Math.min(0.95, rate * 0.6)) + PI * ss(6.7, 8, lt);          // 꺾는 쪽으로 눕고, 오르면서 반 바퀴 돈다
    st.yaw += 2.6 * Math.pow(1 - ss(0, 0.6, lt), 2);                             // 앞 장면의 회전을 이어받는다
    st.fov = fFov(lt);
  }

  // ---- 28 LOST CITY ----
  var cP = IL.splineN(IL.CITY.cam);
  var cRoll = IL.spline([[0, 0], [0.3, 0], [2.3, 2 * PI], [3.4, 2 * PI + 0.42], [4.2, 2 * PI - 0.46], [5.0, 2 * PI], [5.5, 2.5 * PI], [6.5, 2.5 * PI], [7.2, 4 * PI], [8, 4 * PI]]);
  var cFov = IL.spline([[0, 98], [2.2, 90], [3, 78], [5, 82], [5.4, 100], [7, 94], [8, 120]]);
  function cPos(lt, out) { cP(lt, a); return out.set(a[0], a[1], a[2]); }
  function city(lt) {
    cPos(lt, st.p); var l2 = Math.min(lt, 7.78); cPos(l2, v); cPos(l2 + 0.2, v2);
    var dx = v2.x - v.x, dy = v2.y - v.y, dz = v2.z - v.z;
    st.pitch = Math.atan2(dy, Math.sqrt(dx * dx + dz * dz)); st.yaw = Math.atan2(-dx, -dz) * ss(1.6, 2.8, lt);
    st.roll = cRoll(lt); st.fov = cFov(lt);
  }

  // ---- 36 DIGITAL VOID: 고리의 중심으로 ----
  var vZ = IL.spline([[0, 2400], [1, 1960], [5, 720], [7, 390], [8, 300]]), vFov = IL.spline([[0, 108], [5, 96], [7.2, 72], [8, 62]]), vRoll = IL.spline([[0, 0], [0.4, 0], [6.6, 2 * PI], [8, 2 * PI]]);
  function rush(lt) { var k = 1 - ss(5.5, 8, lt); st.p.set(26 * Math.sin(lt * 1.3) * k, 18 * Math.sin(lt * 0.9 + 1) * k, vZ(lt)); look(0, 0, 0); st.roll = vRoll(lt); st.fov = vFov(lt); }

  // ---- 44 DIGITAL DREAM → 60 REALITY BREAK ----
  var dPhi = IL.spline([[44, 0], [46, 0.08], [52, 1.0], [60, 2.6], [66, 3.6], [72, 4.6], [76.4, 5.6]]);
  var dR = IL.spline([[44, 300], [48, 285], [60, 210], [68, 170], [73, 110], [76.4, 46]]);
  var dY = IL.spline([[44, 0], [50, 50], [56, -20], [60, -30], [66, 40], [72, 10], [76.4, 0]]);
  var dFov = IL.spline([[44, 62], [46, 54], [60, 56], [64, 70], [68, 84], [76.4, 100]]);
  var dRoll = IL.spline([[44, 0], [52, 0.14], [58, -0.1], [60, 0], [63, -0.35], [64, 0], [67, 4 * PI], [68.2, 4 * PI], [69.6, 5 * PI], [73, 5 * PI], [76.4, 7 * PI]]);
  function dream(t) {
    var ph = dPhi(t), R = dR(t); st.p.set(Math.sin(ph) * R, dY(t), Math.cos(ph) * R); look(0, 0, 0);
    st.roll = dRoll(t); st.fov = dFov(t);
    for (i = 0; i < IL.WORDS.length; i++) { var dt = t - IL.WORDS[i][0]; if (dt > -0.15 && dt < 0.9) st.fov += (i % 2 ? 16 : -15) * Math.exp(-Math.abs(dt) * 7); }      // 글자가 스칠 때의 순간적인 줌
  }

  // ---- 78 THE UNKNOWN → 98 RECONSTRUCTION → 113 ILLUSIONARY ----
  var PHI_F = 10.0;                                                             // 마지막에 카메라가 서는 방위 (검의 넓은 면이 이쪽을 본다)
  var uPhi = IL.spline([[78, 0], [80.2, 0.12], [81.2, 1.4], [86, 3.4], [92, 5.6], [98, 7.2], [104, 8.6], [110, 9.6], [113, PHI_F], [200, PHI_F]]);
  var uR = IL.spline([[78, 120], [80.2, 112], [81.4, 74], [88, 60], [94, 44], [98, 15], [100.5, 6.2], [106, 4.2], [110, 3.0], [113, 2.9], [114.6, 1.9], [115.3, 1.46], [116.69, 1.4]]);
  var uH = IL.spline([[78, 12], [81.4, 30], [86, -18], [92, 22], [98, 3], [101, 1.2], [106, 0.5], [110, -0.35], [113, 0.1], [115.3, 0.08], [116.69, 0.08]]);
  var uFov = IL.spline([[78, 40], [80.2, 38], [80.9, 86], [83, 62], [94, 56], [98, 50], [110, 48], [110.3, 62], [113, 52], [114, 72], [115.3, 62], [116.69, 60]]);
  var uRoll = IL.spline([[78, 0], [80.2, 0], [81.4, -0.5], [83, 0.2], [88, -0.15], [98, 0], [113, 0], [114.2, 0.25], [115.3, 0], [200, 0]]);
  function unknown(t, S) {
    if (t >= T.title) {                        // 마지막 구도: 별을 등진 검
      var R = 27 - 0.5 * (t - T.title); st.p.set(Math.sin(PHI_F) * R, 2.2, Math.cos(PHI_F) * R); look(0, -4.6, 0); st.roll = 0; st.fov = 62; return;
    }
    var ph = uPhi(t), rr = uR(t), ty = (S.aimY || 0) * ss(T.recon, T.recon + 2, t);
    st.p.set(Math.sin(ph) * rr, ty + uH(t), Math.cos(ph) * rr); look(0, ty, 0);
    st.roll = uRoll(t); st.fov = uFov(t);
  }

  // 흔들림: 큰 충격과 붕괴 구간에서
  function shake(t) {
    return 0.02 * hit(T.w1, 3, t) + 0.012 * hit(T.w2, 4, t) + 0.02 * hit(T.w3, 3, t) + 0.016 * hit(T.w4, 3, t)
      + 0.004 * IL.pulse(T.w1, T.w1 + 0.5, T.dream - 1, T.dream, t)                       // 고속 비행의 잔떨림
      + 0.03 * ss(T.crack, T.freeze, t) * (t < T.unknown ? 1 : 0)
      + 0.03 * hit(T.surge, 2, t) + 0.012 * hit(T.recon, 3, t) + 0.022 * hit(T.formed, 2.5, t) + 0.03 * hit(T.grasp, 4, t) + 0.035 * hit(T.flash2, 2.5, t);
  }

  function apply(camera, t, S) {
    var wt = S.wt;
    if (t < T.w1) opening(t); else if (t < T.w2) ruins(t - T.w1); else if (t < T.w3) forest(t - T.w2); else if (t < T.w4) city(t - T.w3); else if (t < T.dream) rush(t - T.w4); else if (t < T.unknown) dream(wt); else unknown(t, S);
    var sh = shake(wt), yaw = st.yaw + sh * (Math.sin(wt * 61.3) + Math.sin(wt * 37.7 + 1.3)), pitch = st.pitch + sh * (Math.sin(wt * 53.1 + 0.7) + Math.sin(wt * 29.9));
    eul.set(Math.max(-1.56, Math.min(1.56, pitch)), yaw, st.roll + sh * Math.sin(wt * 43.3) * 0.6);
    camera.position.copy(st.p); camera.quaternion.setFromEuler(eul);
    var fov = Math.min(124, st.fov);
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld(true);
    S.camYaw = st.yaw;
  }

  IL.cam = { apply: apply, shake: shake, PHI_F: PHI_F, state: st };
})(window);
