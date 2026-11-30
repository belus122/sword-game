/*
 * ap-camera.js — CinematicCamera / FirstPersonController
 * ------------------------------------------------------------------
 * 처음부터 끝까지 1인칭이다. 걸음(위치) · 고개(시선) · 화각 · 흔들림이 모두 시간 t 의 함수.
 *   AP.cam.z(t), AP.cam.floorY(z), AP.cam.tAt(z)   경로 (구조물이 켜지는 시각 계산에도 쓴다)
 *   AP.cam.steps                                    발걸음이 닿는 시각들 (소리용)
 *   AP.cam.apply(camera, t, aimTarget)              카메라에 적용
 * 고개: yaw > 0 = 왼쪽(적색 사도 쪽), yaw < 0 = 오른쪽(청색 사도 쪽)
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, AP = global.AP, T = AP.T, W = AP.W, ss = AP.ss, lerp = AP.lerp, hit = AP.hit;

  // 입구에 서 있다가 → 고대의 길 → 제단 위. 마지막에 검을 쥐러 반 걸음 다가선다.
  var zT = AP.spline([[0, 34], [T.walk, 34], [7.2, 32.4], [12, 25.6], [14.5, 22.6], [18, 18.6], [21, 15], [24, 12.9], [27.5, 8.2], [30.6, 3.5], [T.stop, W.STAND_Z],
    [84.0, W.STAND_Z], [85.4, 2.34], [100, 2.34]]);
  var xT = AP.spline([[0, 0.5], [9, 0.2], [13, -0.5], [17, 0.45], [21, 0.1], [26, -0.15], [T.stop, 0], [100, 0]]);
  function floorY(z) {          // 제단으로 오르는 세 단 (각 0.2m)
    return 0.2 * (ss(12.55, 12.25, z) + ss(12.05, 11.75, z) + ss(11.55, 11.25, z));
  }

  var yawT = AP.spline([[0, 0.04], [3.5, 0.1], [6.2, -0.06], [9, 0.05], [12, 0],
    [13.6, 0.62], [15.2, 0.5], [16.4, 0], [17.8, -0.66], [19.4, -0.5], [20.6, -0.3], [22.4, -0.22], [23.6, 0], [28.5, 0.06], [30.4, 0], [35.6, 0],
    [36.8, 0.36], [38.6, 0.64], [44, 0.7], [46.4, 0.64], [48.2, 0.46], [49.6, -0.26], [51.2, -0.64], [55.2, -0.7], [56.8, -0.36], [58.2, 0], [60, 0],
    [61.2, 0.36], [62.4, -0.3], [63.6, 0], [100, 0]]);
  var pitchT = AP.spline([[0, 0.0], [1.6, 0.03], [3.2, 0.14], [6.2, 0.66], [8.4, 0.42], [10.4, 0.16], [12, 0.06],
    [13.6, 0.24], [15.2, 0.4], [16.4, 0.1], [17.8, 0.3], [19.4, 0.12], [20.6, -0.3], [22.4, -0.24], [23.6, 0.12], [25, 0.16], [26.6, 0.3], [28.6, 0.04],
    [30.2, -0.34], [31.6, -0.78], [33.2, -0.7], [34.4, 0.0], [35.6, 0.52], [36.6, 0.36],
    [38.2, 0.36], [41, 0.42], [44.4, 0.46], [46, 0.52], [47.2, 0.44], [48.6, 0.36], [50, 0.26], [52, 0.38], [55, 0.48], [56.8, 0.44], [58.4, 0.4], [60, 0.4],
    [61.2, 0.46], [62.4, 0.5], [64.2, 0.98], [66.2, 0.9], [67.8, -0.36], [69.4, -0.1], [70.8, 0.9], [71.8, 0.4], [73, -0.3], [100, -0.3]]);
  var aimT = AP.spline([[72.2, 0], [73.6, 1], [100, 1]]);                       // 떠오른 검을 눈으로 좇는 정도
  var aimUp = AP.spline([[0, 0], [77.6, 0], [79.2, 0.16], [80.6, 0.02], [82.2, 0.0], [83.4, 0.0], [84.4, 0.0], [85.4, 0.0], [86, 0.12], [86.9, 0.36], [100, 0.38]]);    // 검 너머(사도)로 올려다보는 정도 (rad)
  var fovT = AP.spline([[0, 58], [6.2, 66], [10.5, 60], [20.6, 56], [23.6, 62], [30.2, 60], [31.6, 56], [35.6, 64], [44, 66], [46.4, 70], [48.5, 64], [55, 66], [58.4, 78], [60, 78],
    [64.2, 80], [67.8, 64], [70.8, 78], [73.6, 54], [76, 56], [80, 62], [82, 62], [84, 66], [85.6, 62], [86.9, 74], [100, 76]]);

  // 경로 표: 시각 ↔ z, 발걸음
  var STEP = 0.74, DT = 0.02, table = [], steps = [], t, lastK = 0;
  for (t = 0; t <= T.end; t += DT) {
    var z = zT(t); table.push(z);
    var k = Math.floor((W.START_Z - z) / STEP);
    if (k > lastK) { steps.push({ t: t, z: z, speed: (zT(t - 0.1) - zT(t + 0.1)) / 0.2 }); lastK = k; }
  }
  function tAt(z) {                 // 카메라가 처음으로 z 에 닿는 시각
    if (z >= table[0]) return 0;
    for (var i = 1; i < table.length; i++) if (table[i] <= z) return (i - (z - table[i]) / ((table[i - 1] - table[i]) || 1)) * DT;
    return T.end;
  }

  // 흔들림은 큰 충격에서만: 붉은 파동 · 사도의 맥동 · 푸른 각성 · 하늘의 충돌 · 방출 · 수렴
  function shakeAmp(t) {
    return 0.003 * AP.pulse(T.rumble, T.rumble + 3, T.mech + 2, T.crimson, t)
      + 0.016 * hit(T.crimson, 1.6, t) + 0.032 * hit(T.crimsonPulse, 1.5, t) + 0.012 * hit(T.blue + 0.6, 1.8, t)
      + 0.03 * hit(T.collide, 1.1, t) + 0.006 * AP.pulse(T.collide, T.collide + 1, T.float - 1.5, T.float, t)
      + 0.026 * hit(T.release, 1.6, t) + 0.007 * AP.pulse(T.release, T.transform, T.formed - 0.6, T.awaken, t) + 0.012 * hit(T.formed, 2.2, t);
  }

  var eul = new THREE.Euler(0, 0, 0, 'YXZ'), v = new THREE.Vector3();
  function apply(camera, t, aim) {
    var z = zT(t), x = xT(t), speed = (zT(t - 0.06) - zT(t + 0.06)) / 0.12, amp = AP.sat(speed / 1.3);
    var ph = (W.START_Z - z) / STEP * Math.PI;
    var y = floorY(z) + W.EYE - Math.abs(Math.sin(ph)) * 0.055 * amp + 0.012 * Math.sin(t * 1.3);        // 걸음에 따른 오르내림 + 숨
    x += Math.sin(ph) * 0.03 * amp;
    camera.position.set(x, y, z);
    var yaw = yawT(t), pitch = pitchT(t), a = aimT(t);
    if (aim && a > 0.001) {
      v.copy(aim).sub(camera.position);
      var ay = Math.atan2(-v.x, -v.z), ap = Math.atan2(v.y, Math.sqrt(v.x * v.x + v.z * v.z)) + aimUp(t);
      yaw = lerp(yaw, ay, a); pitch = lerp(pitch, ap, a);
    }
    var sh = shakeAmp(t), calm = t >= T.freeze ? 0 : 1;                         // 모든 것이 멈추는 순간에는 숨도 멎는다
    yaw += sh * (Math.sin(t * 61.3) + Math.sin(t * 37.7 + 1.3)) + 0.004 * Math.sin(t * 0.7) * calm;
    pitch += sh * (Math.sin(t * 53.1 + 0.7) + Math.sin(t * 29.9)) + 0.004 * Math.sin(t * 0.9 + 1) * calm + Math.sin(ph * 2) * 0.004 * amp;
    eul.set(pitch, yaw, Math.sin(ph) * 0.007 * amp + sh * Math.sin(t * 43.3) * 0.5);
    camera.quaternion.setFromEuler(eul);
    var fov = fovT(t);
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld(true);
  }

  AP.cam = { z: zT, x: xT, floorY: floorY, tAt: tAt, steps: steps, apply: apply, shake: shakeAmp, stride: STEP };
})(window);
