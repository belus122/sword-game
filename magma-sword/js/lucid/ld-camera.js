/*
 * ld-camera.js — 카메라 (장면마다 따로 관리하는 경로 · 화각 · 기울임 · 초점)
 * ------------------------------------------------------------------
 * LD.cam.apply(camera, t, S): S.pp = 플레이어 자리. 결과는 LD.cam.state 에도 남는다 (초점 거리 focus · 조리개 aper 는 후처리가 쓴다).
 *   REL(키) : 플레이어 기준 [카메라 x, y, z, 시선 x, y, z, 화각]   (플레이어의 앞은 -Z, 뒤는 +Z)
 *   ABS(키) : 세계 기준   [카메라 x, y, z, 시선 x, y, z, 화각]
 * 장면 순서와 시각은 ld-core.js 의 LD.T 를 따른다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, IL = global.IL, LD = global.LD, T = LD.T, ss = IL.ss, sat = IL.sat, lerp = IL.lerp, pulse = IL.pulse, hit = IL.hit, V3 = THREE.Vector3, PI = Math.PI, G = LD.G;
  var st = { p: new V3(), l: new V3(), f: new V3(), fov: 50, roll: 0, shake: 0, aper: 0.4, focus: 10 }, a = [];
  function rel(tr, t, P) { tr(t, a); st.p.set(P.x + a[0], P.y + a[1], P.z + a[2]); st.l.set(P.x + a[3], P.y + a[4], P.z + a[5]); st.fov = a[6]; }
  function abs(tr, t) { tr(t, a); st.p.set(a[0], a[1], a[2]); st.l.set(a[3], a[4], a[5]); st.fov = a[6]; }
  function orbit(cx, cy, cz, phi, r, y) { st.p.set(cx + Math.sin(phi) * r, y, cz + Math.cos(phi) * r); }

  // 02 EXPLORATION: 뒤에서 따라간다 → 낮은 곳에서 솟구쳐 유적을 올려다본다 → 지옥에서 내리꽂힌다
  var EXPLORE = IL.splineN([[30, [2.2, 2.6, 7.5, 0, 1.5, -6, 52]], [37, [0.9, 1.75, 4.0, 0, 1.5, -6, 50]], [39.6, [-0.9, 1.65, 2.9, 0.2, 1.5, -5, 46]], [41, [-1.0, 1.6, 2.6, 0, 1.5, -5, 44]],
    [43, [1.2, 0.5, 3.6, 0, 2.2, -5, 44]], [45, [1.6, 0.45, 4.2, -0.5, 6, -8, 46]], [48, [2.2, 3.5, 6.5, -1, 13, -10, 54]], [50, [1.0, 7.5, 8.5, 0, 10, -12, 58]], [51, [0.6, 6.0, 8.0, 0, 1.0, -8, 58]],
    [53, [-1.6, 2.2, 4.6, 0, 1.6, -9, 60]], [56, [0.3, 1.65, 1.9, 0, 1.6, -9, 68]]]);
  // 03 DISTORTION: 대회랑을 1인칭으로 달린다 → 절벽 → 추락
  // 1인칭 질주 (56 ~ 89.4초): [고개 방향(+ 오른쪽, 약 ±3 이면 뒤), 올려다봄, 화각]
  var FP = IL.splineN([[56, [0, -0.03, 76]], [57.3, [0, 0.02, 82]], [58.3, [2.65, 0.04, 78]], [59.0, [2.8, 0.12, 78]], [59.9, [0, 0.14, 86]], [60.8, [0, 0.46, 90]], [62.2, [0, 0.12, 86]], [63.6, [0.6, 0.18, 84]], [65.4, [-0.6, 0.17, 84]],
    [67.0, [0, 0.05, 86]], [68.0, [0, 0.0, 86]], [69.0, [-2.8, 0.08, 78]], [70.2, [-2.95, 0.2, 78]], [71.3, [0, 0.08, 86]], [72.8, [0, 0.26, 90]], [76, [0.16, 0.1, 94]], [79, [-0.24, 0.34, 92]], [81.5, [0.05, 0.08, 94]], [84, [0, 0.12, 88]],
    [86.2, [0, 0.02, 76]], [88.2, [0, -0.08, 68]], [88.85, [0, -0.58, 66]], [89.4, [0, -0.1, 60]]]);
  var FP_END = LD.FP_END = 89.4, FP_OUT = 92.4;
  function firstPerson(t, P, ph, o) {
    FP(t, a); var yaw = a[0], pit = a[1], run = ph.run || 0, sn = Math.sin(ph.phase || 0);
    o.p.set(P.x + 0.04 * sn * run, P.y + 1.62 + 0.085 * (Math.abs(sn) - 0.62) * run, P.z - 0.1);
    o.l.set(o.p.x + Math.sin(yaw) * Math.cos(pit) * 12, o.p.y + Math.sin(pit) * 12, o.p.z - Math.cos(yaw) * Math.cos(pit) * 12);
    o.fov = a[2]; o.yaw = yaw;
  }
  function beatRoll(t) {                    // 공간이 돌아가는 박자에 맞춘 화면의 기울임 (두 번은 반 바퀴씩 뒤집힌다)
    var roll = 0; for (var b = 0; b < LD.BEATS.length; b++) { var dt = t - LD.BEATS[b]; if (b === 2 || b === 4) roll += PI * ss(0, 0.95, dt); else if (dt > 0 && dt < 1) roll += (b % 2 ? -0.42 : 0.36) * Math.sin(PI * dt); }
    return roll;
  }
  var fpo = { p: new V3(), l: new V3(), fov: 70, yaw: 0 };
  var CLIFF_P = IL.splineN([[85, [2.4, 2.0, -252]], [88.2, [4.5, 4.6, -262.5]], [93, [7.5, 2.0, -267]], [98, [8, 1.7, -266.5]], [99.2, [4, 16, -262]]]);
  var FALL = IL.splineN([[99.2, [4, 16, 10.6, 0, -40, -11.4, 50]], [101, [1.8, 8, 4, 0, -40, -6, 58]], [105, [0.8, 5, 2, 0, -30, -3, 70]], [108.5, [0.3, 2.5, 1, 0, -20, -1.5, 84]], [110, [0, 0.8, 0.3, 0, -10, -0.5, 96]]]);
  // 05 THE GUARDIAN
  var REVEAL = IL.splineN([[160, [-9, 9, 12, -5, 13, 0, 34]], [166, [-4, 12, 30, 0, 24, 0, 38]], [175, [0, 6, 128, 0, 33, 0, 46]]]);
  var CRYST = IL.splineN([[175, [-16, 10, 17, -10, 14, 0, 40]], [181, [16, 11, 17, 10, 15, 0, 40]]]);
  var CIRCLE = IL.splineN([[181, [38, 62, 70, 0, 4, 0, 50]], [186, [30, 70, 58, 0, 4, 0, 50]]]);
  var WAIT = IL.splineN([[186, [2.2, 0.7, 102, 0, 24, 0, 58]], [190, [2.0, 0.8, 100.5, 0, 26, 0, 58]]]);
  // 06 THE RELIC
  var APPROACH = IL.splineN([[210, [17.5, 19.2, 68, 0, 34, 0, 50]], [213, [4, 34, 56, 0, 36, 0, 46]], [222, [0, 36, 14.5, 0, 36, 0, 44]]]);
  var SILH = IL.splineN([[222, [0.9, 34.9, 2.6, 0, 35.0, 0, 38]], [230, [0.7, 37.0, 2.6, 0, 36.9, 0, 38]], [235, [0, 36, 4.4, 0, 36, 0, 38]]]);
  var RUNE = IL.splineN([[235, [0.38, 36.28, 0.5, 0, 36.3, 0, 30]], [243, [0.34, 37.14, 0.5, 0, 37.16, 0, 30]]]);
  var STAIR = IL.splineN([[243, [-7, 2.2, 76, 0, 22, 20, 52]], [248, [-5, 3.2, 73, 0, 23, 20, 52]]]);
  var GRIP = IL.splineN([[248, [0.42, 36.05, 0.6, 0, 36, 0, 30]], [252, [-0.3, 36.04, 0.62, 0, 36, 0, 30]]]);
  // 07 AWAKENING
  var TOUCH = IL.splineN([[255, [2.6, 36.0, 1.5, 0, 36.0, 0.3, 40]], [T.touch, [1.9, 36.0, 0.95, 0, 36.0, 0.3, 34]]]);
  var BURST = IL.splineN([[T.burst, [0, 37, 7, 0, 36, 0, 60]], [265, [0, 40, 150, 0, 36, 0, 60]], [270, [0, 44, 210, 0, 36, 0, 58]]]);
  var CLOSE = IL.splineN([[270, [0.25, 35.75, 0.42, 0, 35.8, 0, 28]], [273, [0.2, 36.6, 0.42, 0, 36.65, 0, 28]]]);
  var WIDE = IL.splineN([[276, [-70, 16, 165, 0, 40, 0, 52]], [279, [-50, 22, 175, 0, 40, 0, 52]]]);
  var BOTH = IL.splineN([[279, [1.2, 35.9, 4.6, 0, 36.3, -2, 44]], [282, [2.2, 36.6, 9, 0, 36.3, -2, 44]]]);
  var END = IL.splineN([[282, [0, 46, 200, 0, 38, 0, 55]], [285, [0, 52, 330, 0, 38, 0, 55]]]);
  var CUTS = LD.CUTS = [56, 124, 134, 144, 175, 181, 186, 190, 235, 243, 248, 252, 255, 270, 273, 276, 279, 282];          // 장면이 바뀌는 순간 (후처리가 살짝 번지게 한다)

  function apply(camera, t, S) {
    var P = S.pp, ph = S.ph || {}, u, phi;
    st.roll = 0; st.shake = 0; st.aper = 0.35; st.f.copy(P); st.f.y += 1.3;                       // 기본 초점은 플레이어
    st.fp = 0; st.arms = 0;                                                                     // fp: 1인칭이라 몸을 숨긴다
    if (t < T.explore) { st.p.set(0, 1.6, 6); st.l.set(0, 1.5, -6); st.fov = 52; }
    else if (t < T.run) { rel(EXPLORE, t, P); st.shake = 0.03 * LD.errAt(t) + 0.035 * pulse(50, 50.3, 52.5, 54, t) + 0.012 * ss(53, 56, t); if (t > 43 && t < 51) st.f.copy(st.l); }
    else if (t < FP_END) {                    // 03 질주 · 뒤틀림: 1인칭
      firstPerson(t, P, ph, fpo); st.p.copy(fpo.p); st.l.copy(fpo.l); st.fov = fpo.fov; st.aper = 0; st.fp = 1; st.arms = 1 - ss(0.5, 1.6, Math.abs(fpo.yaw));
      st.shake = 0.008 + 0.012 * ss(56, 57, t) * (1 - ss(85, 87, t)); st.roll = beatRoll(t) + 0.014 * Math.sin(ph.phase || 0) * (ph.run || 0); for (var b = 0; b < LD.BEATS.length; b++) st.shake += 0.028 * hit(LD.BEATS[b], 3, t);
    }
    else if (t < T.drop) {                    // 절벽: 눈의 자리에서 천천히 빠져나와 옆모습으로
      CLIFF_P(t, a); st.p.set(a[0], a[1], a[2]); u = ss(90.5, 96, t); var d = ss(98, 99.2, t);
      st.l.set(lerp(lerp(P.x, -4.5, u), 0, d), lerp(lerp(1.2, 1.0, u), -40, d), lerp(lerp(P.z - 3, -290, u), -284, d)); st.fov = lerp(lerp(52, 44, ss(88, 91, t)), 40, u) + 10 * d; st.aper = 0.5; st.shake = 0.03 * d;
      if (t < FP_OUT) {
        var out = ss(FP_END, FP_OUT, t); firstPerson(FP_END, P, ph, fpo); fpo.p.set(P.x, P.y + 1.62, P.z - 0.1); fpo.l.set(fpo.p.x, fpo.p.y - 1.2, fpo.p.z - 11.9);
        st.p.lerpVectors(fpo.p, st.p, out); st.p.y += 1.1 * Math.sin(PI * out); st.l.lerpVectors(fpo.l, st.l, ss(0, 0.8, out)); st.fov = lerp(fpo.fov, st.fov, out); st.aper *= out; st.fp = out < 0.3 ? 1 : 0;
      }
    }
    else if (t < T.lucid) { rel(FALL, t, P); st.roll = (t - T.drop) * 0.32; st.shake = 0.02 + 0.05 * ss(104, 110, t); st.aper = 0.2; }
    // 04 LUCIDITY: 둘레를 돈다 → 높이 떠서 내려다본다 → 바닥에서 올려다본다 → 어깨 너머로 먼 구조물 → 줌 인
    else if (t < 124) { u = ss(110, 124, t); orbit(P.x, 0, P.z, 2.6 + 2.2 * u, lerp(9, 5, u), lerp(0.55, 2.1, u)); st.l.set(P.x, 1.4 + 2.5 * (1 - u), P.z); st.fov = 46; }
    else if (t < 134) { u = (t - 124) / 10; st.p.set(P.x - 14 + 6 * u, 26 + 8 * u, P.z + 30 - 8 * u); st.l.set(P.x, 0, P.z - 40); st.fov = 62; st.aper = 0.15; }
    else if (t < 144) { u = (t - 134) / 10; st.p.set(P.x + 3.5 - 1.2 * u, 0.35, P.z - 9 + 3.5 * u); st.l.set(P.x, 2.2 + 1.5 * u, P.z); st.fov = 38; st.aper = 0.6; }
    else if (t < T.guardian) {
      u = ss(144, 152, t); var zm = ss(152, 160, t); zm = zm * zm;
      st.p.set(P.x + lerp(1.1, -0.9, u) * (1 - zm), lerp(1.75, 2.9, ss(151, 156, t)), P.z + 2.6 - 0.4 * u);
      st.l.set(0, lerp(lerp(8, 30, u), G.H + 4, zm), lerp(P.z - 40, 0, Math.max(u * 0.6, zm))); st.fov = lerp(lerp(50, 40, u), 7.5, zm); st.aper = 0.3 * (1 - zm); if (zm > 0.2) st.f.copy(st.l);
    }
    else if (t < T.activate) { abs(REVEAL, t); st.f.set(0, G.H - 14, 0); st.aper = 0.45 * (1 - ss(166, 174, t)); }
    else if (t < 181) { abs(CRYST, t); st.f.set(st.l.x, 14, 0); st.aper = 0.6; }
    else if (t < 186) { abs(CIRCLE, t); st.f.copy(st.l); st.aper = 0.1; }
    else if (t < T.orbit) { abs(WAIT, t); st.aper = 0.55; }
    else if (t < T.relic) { u = ss(190, 210, t); phi = 0.25 + PI * 2 * u; orbit(0, 0, 0, phi, lerp(82, 70, u), 18 + 26 * Math.pow(Math.sin(phi / 2 - 0.125), 2)); st.l.set(0, 34, 0); st.fov = 50; st.f.copy(st.l); st.aper = 0.15; }
    else if (t < T.reveal) { abs(APPROACH, t); st.f.copy(st.l); st.aper = 0.3; }
    else if (t < T.runes) { abs(SILH, t); st.f.copy(st.l); st.aper = 0.7; }
    else if (t < 243) { abs(RUNE, t); st.f.copy(st.l); st.aper = 1; }
    else if (t < 248) { abs(STAIR, t); st.aper = 0.4; }
    else if (t < 252) { abs(GRIP, t); st.f.copy(st.l); st.aper = 1; }
    else if (t < T.awaken) { st.p.set(P.x + 0.55, P.y + 1.75, P.z + 1.9); st.l.copy(G.SWORD); st.fov = 46; st.f.copy(G.SWORD); st.aper = 0.75; }
    else if (t < T.burst) { abs(TOUCH, Math.min(t, T.touch)); st.f.copy(G.SWORD); st.aper = 0.8; }
    else if (t < T.sync) { abs(BURST, t); st.shake = 0.1 * hit(T.burst, 0.7, t) + 0.015; st.f.copy(st.l); st.aper = 0.1; }
    else if (t < 273) { abs(CLOSE, t); st.f.copy(st.l); st.aper = 1; st.shake = 0.004; }
    else if (t < 276) { phi = (t - 273) * PI; orbit(0, 0, 0, phi, 3.4, 36.4 + 0.5 * Math.sin(phi)); st.l.copy(G.SWORD); st.fov = 50; st.f.copy(st.l); st.aper = 0.6; }
    else if (t < 279) { abs(WIDE, t); st.f.copy(st.l); st.aper = 0.1; st.shake = 0.01; }
    else if (t < T.final) { abs(BOTH, t); st.aper = 0.5; st.shake = 0.008; }
    else if (t < T.after) { abs(END, t); st.f.copy(st.l); st.aper = 0; st.shake = 0.03 + 0.1 * ss(282.6, 285, t); }
    else { st.p.set(0, 0, 10); st.l.set(0, 0, 0); st.fov = 40; st.f.copy(st.l); st.aper = 0; }

    camera.position.copy(st.p); camera.up.set(0, 1, 0); camera.lookAt(st.l);
    if (st.shake > 0) { var k = st.shake; camera.rotateX(k * 0.35 * (Math.sin(t * 31.7) + 0.6 * Math.sin(t * 57.3 + 1))); camera.rotateY(k * 0.35 * (Math.sin(t * 27.1 + 2) + 0.6 * Math.sin(t * 49.9))); st.roll += k * 0.2 * Math.sin(t * 23.3); }
    if (st.roll) camera.rotateZ(st.roll);
    if (camera.fov !== st.fov) { camera.fov = st.fov; camera.updateProjectionMatrix(); }
    st.focus = st.p.distanceTo(st.f);
  }
  LD.cam = { apply: apply, state: st };
})(window);
