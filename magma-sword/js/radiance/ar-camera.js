/*
 * ar-camera.js — CinematicCamera / FirstPersonController
 * ------------------------------------------------------------------
 * 처음부터 끝까지 1인칭이다. 걸음(위치) · 고개(시선) · 화각 · 흔들림을 모두 시간 t 의 함수로 둔다.
 *   AR.cam.z(t), AR.cam.floorY(z), AR.cam.tAt(z)   경로 (룬이 켜지는 시각 계산에도 쓴다)
 *   AR.cam.steps                                    발걸음이 닿는 시각들 (소리용)
 *   AR.cam.apply(camera, t, aimTarget)              카메라에 적용
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, AR = global.AR, T = AR.T, W = AR.W, ss = AR.ss, lerp = AR.lerp;

  // 걸어 들어가는 길 (z 는 줄어든다). 멈춤: 문 앞 → 성소 입구 → 제단 앞
  var zT = AR.spline([[0, 27], [1.4, 27], [4, 24.6], [10, 13.5], [19.3, -9.6], [22.6, -13.3], [31.0, -13.3], [33.6, -17.2], [38.6, -26.6],
    [40.8, -28.6], [44.6, -28.6], [46.6, -31.6], [54.6, -53.2], [57.2, -56.75], [100, -56.75]]);
  var xT = AR.spline([[0, 0.35], [9, 0], [13, -0.35], [17, 0.35], [21, 0], [36, 0.25], [40, 0], [100, 0]]);
  function floorY(z) {
    var y = -0.9 * ss(15.4, 19.6, z);
    y += 0.4 * (ss(-47.6, -48.6, z) + ss(-49.6, -50.6, z) + ss(-51.6, -52.6, z));
    return y;
  }

  var yawT = AR.spline([[0, 0], [3, 0.05], [6, -0.06], [9, 0], [10.6, 0], [12.4, 0.62], [14, 0.5], [15.3, 0], [16.7, -0.6], [18.2, -0.42], [19.7, 0], [33, 0],
    [35.4, 0.34], [37.6, -0.32], [39.8, 0], [77.5, 0], [79.4, 0.1], [81.4, 0.78], [84, -0.62], [85.6, 0], [100, 0]]);
  var pitchT = AR.spline([[0, 0.02], [2.2, 0.1], [5.6, 0.44], [8.3, 0.2], [10, 0.04], [12.4, 0.05], [14, 0.2], [15.3, 0.02], [16.7, 0.3], [18.2, 0.44], [19.8, 0.1],
    [22.6, 0.26], [24.5, 0.3], [28.6, 0.3], [30.2, 0.2], [32, 0.08], [34, 0.02], [36, 0.12], [39.5, 0.1], [41, 0.2], [43, 0.64], [44.8, 0.2], [46.6, 0.1],
    [48.5, -0.52], [50.6, 0.1], [56.6, 0.02], [58.2, 0.26], [60, 0.56], [61.8, -0.1], [63.2, -0.36], [64.8, -0.2], [66, -0.16], [70.2, -0.16], [70.9, 0.02], [72, 0.52],
    [73.5, 0.02], [75.5, -0.06], [77, 0.04], [79, 0.1], [81.4, 0.3], [84, 0.36], [85.6, 0.28], [86.7, 0.33], [100, 0.3]]);
  var aimT = AR.spline([[44.2, 0], [45.6, 1], [46.6, 1], [47.7, 0.22], [49.4, 0.22], [50.8, 1], [56, 1], [57.2, 0], [100, 0]]);   // 검을 눈으로 좇는 정도
  var fovT = AR.spline([[0, 58], [5.6, 64], [10, 58], [22, 58], [26, 54], [31, 60], [36, 66], [43, 70], [46, 64], [56, 57], [66, 51], [70.2, 50], [71.2, 66],
    [75, 60], [85, 62], [87.2, 70], [100, 68]]);

  // 경로 표: 시각 ↔ z, 발걸음
  var STEP = 0.72, DT = 0.02, table = [], steps = [], t, lastK = 0;
  for (t = 0; t <= T.end; t += DT) {
    var z = zT(t); table.push(z);
    var k = Math.floor((27 - z) / STEP);
    if (k > lastK) { steps.push({ t: t, z: z, speed: (zT(t - 0.1) - zT(t + 0.1)) / 0.2 }); lastK = k; }
  }
  function tAt(z) {                 // 카메라가 처음으로 z 에 닿는 시각
    if (z >= table[0]) return 0;
    for (var i = 1; i < table.length; i++) if (table[i] <= z) return (i - (z - table[i]) / ((table[i - 1] - table[i]) || 1)) * DT;
    return T.end;
  }

  function shakeAmp(t) {
    return 0.004 * AR.pulse(T.gateTurn, T.gateTurn + 0.3, T.gateOpen - 0.2, T.gateOpen, t)
      + 0.007 * AR.pulse(T.gateOpen, T.gateOpen + 0.5, T.sanct, T.sanct + 1.2, t)
      + (t > T.awaken ? 0.034 * Math.exp(-(t - T.awaken) * 1.5) + 0.005 * (1 - ss(T.awaken + 2, T.pull + 1, t)) : 0)
      + (t > T.flash ? 0.02 * Math.exp(-(t - T.flash) * 2.2) : 0);
  }

  var eul = new THREE.Euler(0, 0, 0, 'YXZ'), v = new THREE.Vector3();
  function apply(camera, t, aim) {
    var z = zT(t), x = xT(t), speed = (zT(t - 0.06) - zT(t + 0.06)) / 0.12, amp = AR.sat(speed / 1.6);
    var ph = (27 - z) / STEP * Math.PI;
    var y = floorY(z) + W.EYE - Math.abs(Math.sin(ph)) * 0.05 * amp + 0.012 * Math.sin(t * 1.3);        // 걸음에 따른 오르내림 + 숨
    x += Math.sin(ph) * 0.028 * amp;
    camera.position.set(x, y, z);
    var yaw = yawT(t), pitch = pitchT(t), a = aimT(t);
    if (aim && a > 0.001) {
      v.copy(aim).sub(camera.position);
      var ay = Math.atan2(-v.x, -v.z), ap = Math.atan2(v.y, Math.sqrt(v.x * v.x + v.z * v.z));
      yaw = lerp(yaw, ay, a); pitch = lerp(pitch, ap, a);
    }
    var sh = shakeAmp(t);
    yaw += sh * (Math.sin(t * 61.3) + Math.sin(t * 37.7 + 1.3)) + 0.004 * Math.sin(t * 0.7);
    pitch += sh * (Math.sin(t * 53.1 + 0.7) + Math.sin(t * 29.9)) + 0.004 * Math.sin(t * 0.9 + 1) + Math.sin(ph * 2) * 0.004 * amp;
    eul.set(pitch, yaw, Math.sin(ph) * 0.006 * amp + sh * Math.sin(t * 43.3) * 0.5);
    camera.quaternion.setFromEuler(eul);
    var fov = fovT(t);
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld(true);
  }

  AR.cam = { z: zT, x: xT, floorY: floorY, tAt: tAt, steps: steps, apply: apply, shake: shakeAmp };
})(window);
