/*
 * ar-director.js — AbsoluteRadianceCinematic (CinematicTimeline · CinematicLighting · 호스트 연동)
 * ------------------------------------------------------------------
 * 한 프레임 = renderAt(t). 모든 모듈이 같은 t 를 받아 움직이므로 어느 시점이든 바로 그릴 수 있다.
 *   URL: ?embed=1 (강화검 뷰어의 iframe 안)  ?t=70 (그 시점의 정지 화면)  ?q=high|medium|low  ?mute=1  ?debug=1
 *   호스트 약속(기존 +20 컷신과 같다): 준비되면 { sv: 'ready' } → 부모가 { sv: 'play' } → 끝나거나 건너뛰면 { sv: 'done' }
 *   Esc: 건너뛰기. 건너뛰어도 부모가 +21 검을 지급하고 원래 화면으로 돌아간다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, AR = global.AR, T = AR.T, W = AR.W, PAL = AR.PAL, ss = AR.ss, sat = AR.sat, lerp = AR.lerp, pulse = AR.pulse;
  var V3 = THREE.Vector3, PI = Math.PI, CZ = W.CZ;

  var Q = {}; location.search.slice(1).split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) Q[p[0]] = p[1] === undefined ? '1' : decodeURIComponent(p[1]); });
  var el = { canvas: document.getElementById('ar'), gate: document.getElementById('gate'), end: document.getElementById('end'), bars: document.getElementById('bars'), title: document.getElementById('title'),
    start: document.getElementById('start'), replay: document.getElementById('replay'), skip: document.getElementById('skip'), dbg: document.getElementById('dbg'), note: document.getElementById('note') };
  var quality = AR.QUALITY[Q.q] ? Q.q : (global.PERF && global.PERF.low ? 'low' : 'high'), autoQ = !AR.QUALITY[Q.q];
  AR.q = AR.QUALITY[quality];

  // ---- 렌더러 · 씬 · 카메라 ----------------------------------------
  var renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, AR.q.pr));
  renderer.toneMapping = THREE.NoToneMapping;                 // 톤매핑 · 감마는 후처리 마지막 단계에서
  var scene = new THREE.Scene(); scene.background = new THREE.Color(PAL.bg); scene.fog = new THREE.FogExp2(PAL.bg, 0.02);
  var camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.08, 520); scene.add(camera);

  // 금속 반사용 환경맵 (푸른 빛 · 금빛 판으로 만든 작은 방)
  var envMap = (function () {
    var pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 8), new THREE.MeshBasicMaterial({ color: 0x05080f, side: THREE.BackSide })));
    [[0.6, 0.85, 1.3, 0, 9, 3, 9, 7], [1.4, 1.1, 0.55, 8, 2, -4, 5, 9], [0.35, 0.6, 1.1, -9, 1, 2, 5, 9], [1.2, 1.3, 1.5, 2, 3, 10, 3, 5], [0.9, 0.7, 0.3, -3, -6, -6, 6, 4]].forEach(function (p) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(p[6], p[7]), new THREE.MeshBasicMaterial({ color: new THREE.Color(p[0], p[1], p[2]), side: THREE.DoubleSide }));
      m.position.set(p[3], p[4], p[5]); m.lookAt(0, 0, 0); s.add(m);
    });
    var t = pm.fromScene(s, 0.03).texture; pm.dispose();
    s.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    return t;
  })();

  // ---- 모듈 조립 ---------------------------------------------------
  var env = new AR.Environment(envMap); scene.add(env.group);
  var sword = global.RadianceSword.build({ envMap: envMap }); scene.add(sword.group);
  var swordGlow = AR.sprite(AR.glowTex(), PAL.blue2, 0, 1); scene.add(swordGlow);          // 멀리서 검을 감싸는 빛
  var hands = new AR.Hands(envMap); camera.add(hands.root); hands.anchor.rotation.y = PI / 2;
  var parts = new AR.Particles(); scene.add(parts.group);
  var waves = new AR.Waves(); scene.add(waves.group);
  var post = new AR.Post(renderer, scene, camera);
  var audio = Q.mute ? null : new AR.Audio();

  // ---- CinematicLighting -------------------------------------------
  var hemi = new THREE.HemisphereLight(0x33486e, 0x06070c, 0.5); scene.add(hemi);
  var moon = new THREE.DirectionalLight(0x9db8e6, 0); scene.add(moon, moon.target);
  var PL = [[PAL.gold, 34], [PAL.blue, 13], [PAL.blue, 13], [0x9fc4ff, 16], [PAL.blue3, 46], [PAL.blue, 60], [PAL.blue, 110]].map(function (d) {
    var l = new THREE.PointLight(d[0], 0, d[1], 2); scene.add(l); return l;
  });
  var FOGC = [[0, new THREE.Color(0x070b15)], [10, new THREE.Color(0x05070d)], [28.6, new THREE.Color(0x05070d)], [31.5, new THREE.Color(0x0a1322)], [38, new THREE.Color(0x050a15)],
    [T.awaken, new THREE.Color(0x050a15)], [T.awaken + 2.5, new THREE.Color(0x08142a)], [200, new THREE.Color(0x08142a)]];
  var fogD = AR.spline([[0, 0.02], [10, 0.03], [28.6, 0.03], [33, 0.012], [38, 0.006], [T.awaken, 0.006], [T.awaken + 2, 0.004], [200, 0.004]]);
  var exposure = AR.spline([[0, 0], [0.5, 0], [3.6, 1.0], [10, 1.05], [T.gateOpen, 1.05], [T.gateOpen + 2.2, 1.2], [35, 1.05], [T.touch, 1.0], [T.touch + 2, 0.8], [T.awaken - 0.1, 0.72],
    [T.awaken + 0.12, 1.1], [T.awaken + 2, 0.78], [T.flash - 0.1, 0.78], [T.flash + 0.1, 0.95], [T.flash + 2, 0.72], [200, 0.7]]);
  var bloomS = AR.spline([[0, 0.34], [25, 0.36], [T.gateOpen + 2, 0.5], [35, 0.3], [T.touch, 0.32], [T.awaken, 0.36], [T.awaken + 0.3, 0.62], [T.awaken + 4, 0.4], [T.flash - 0.1, 0.4], [T.flash + 0.15, 0.5], [T.flash + 2.5, 0.4], [200, 0.42]]);

  // ---- 검의 움직임 (떠 있을 때) ------------------------------------
  var swY = AR.spline([[0, 8.2], [46, 8.2], [56, 2.6], [61, 2.6], [65.5, 2.69], [200, 2.69]]);
  var swZ = AR.spline([[0, CZ], [61, CZ], [65.5, CZ + 0.53], [200, CZ + 0.53]]);
  var swYaw = AR.spline([[32, -9.42], [46, -6.2832], [56, -3.1416], [59.8, 0], [200, 0]]);
  var swScale = AR.spline([[0, 1.9], [46, 1.9], [56, 1.0], [200, 1.0]]);

  // ---- 손의 움직임 (카메라 기준) -----------------------------------
  function qe(x, y, z) { return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ')); }
  var Q_REST = qe(0.2, 0.3, 0), Q_DOOR = new THREE.Quaternion().multiplyQuaternions(AR.QY(-PI / 2 + 0.18), qe(PI / 2 - 0.22, 0, 0)), Q_TOUCH = qe(0.22, 0.8, 0),
    Q_H1 = qe(-0.42, 0.95, 0.1), Q_H2a = qe(-0.12, 1.35, 0.06), Q_H2b = qe(-0.16, 0.85, 0.02), Q_H3 = qe(-0.72, 0.75, 0.2), Q_H4 = qe(-0.88, 1.38, 0);
  var handQ = [[22.9, Q_REST], [24.7, Q_DOOR], [27.7, Q_DOOR], [29.3, Q_REST], [62.2, Q_REST], [65.6, Q_TOUCH], [T.pull, Q_TOUCH], [T.grasp, Q_H1], [77.6, Q_H1], [79.1, Q_H2a], [80.5, Q_H2b],
    [81.8, Q_H3], [84.2, Q_H3], [86.3, Q_H4], [200, Q_H4]];
  var P_DOWN = [0.3, -0.64, -0.2], P_DOOR = [0.17, -0.09, -0.5], P_H1 = [0.27, -0.25, -0.66];
  var handP = AR.splineN([[22.9, P_DOWN], [24.7, P_DOOR], [27.7, P_DOOR], [29.3, P_DOWN], [62.2, P_DOWN], [64.6, [0.22, -0.36, -0.4]], [66, [0.14, -0.32, -0.55]], [T.pull, [0.14, -0.32, -0.55]],
    [T.grasp, P_H1], [77.6, P_H1], [79.1, [0.1, -0.21, -0.66]], [80.5, [0.14, -0.21, -0.66]], [81.8, [0.35, -0.28, -0.64]], [84.2, [0.35, -0.28, -0.64]], [86.3, [0.02, -0.3, -0.7]], [200, [0.02, -0.3, -0.7]]]);
  var handVis = AR.spline([[22.9, 0], [23.2, 1], [29.1, 1], [29.4, 0], [62.2, 0], [62.5, 1], [200, 1]]);
  var handCurl = AR.spline([[22.9, 0.35], [24.7, 0.05], [27.7, 0.1], [29.3, 0.4], [62.2, 0.4], [65.4, 0.1], [T.pull + 0.6, 0.14], [T.grasp, 0.96], [200, 0.96]]);
  var handThumb = AR.spline([[22.9, 0.2], [24.7, 0], [29.3, 0.2], [65.4, 0], [T.pull + 0.9, 0.05], [T.grasp + 0.1, 1], [200, 1]]);
  var handSpread = AR.spline([[22.9, 0.2], [24.7, 0.85], [27.7, 0.7], [29.3, 0.2], [62.2, 0.2], [65.4, 0.5], [T.grasp, 0], [200, 0]]);
  var touchW = AR.spline([[64.4, 0], [66, 1], [T.pull, 1], [T.grasp - 0.2, 0], [200, 0]]);
  var attachW = AR.spline([[T.pull, 0], [T.grasp, 1], [200, 1]]);
  function sampleQ(keys, t, out) {
    if (t <= keys[0][0]) return out.copy(keys[0][1]);
    for (var i = 1; i < keys.length; i++) if (t <= keys[i][0]) { var u = (t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]); return out.slerpQuaternions(keys[i - 1][1], keys[i][1], u * u * (3 - 2 * u)); }
    return out.copy(keys[keys.length - 1][1]);
  }

  // 멈추는 시간: 접촉 ~ 각성 사이에는 마법진(ct)과 입자(pt)의 시간이 흐르지 않는다. 각성 직후에는 잠시 더 빠르게 흐른다.
  function warped(t) { return t < T.touch ? t : (t < T.awaken ? T.touch : T.touch + (t - T.awaken) + 4.5 * (1 - Math.exp(-(t - T.awaken) / 2))); }

  var tmp = { p: new V3(), p2: new V3(), q: new THREE.Quaternion(), q2: new THREE.Quaternion(), s: new V3(), arr: [0, 0, 0], hp: new V3(), hq: new THREE.Quaternion(), eul: new THREE.Euler(),
    floatP: new V3(), floatQ: new THREE.Quaternion(), aim: new V3(), grip: new V3(), off: new V3(), inv: new THREE.Matrix4(), col: new THREE.Color(), tip: new V3() };
  var S = { t: 0, ct: 0, pt: 0, camera: camera }, lastTrailT = -1, lastT = 0;

  function renderAt(t) {
    var i, ct = warped(t), pt = ct, aw = ss(T.awaken, T.awaken + 1.6, t), awF = t > T.awaken ? Math.exp(-(t - T.awaken) * 0.9) : 0, rit = ss(T.ritual, T.ritual + 10, t);
    var fin = ss(T.final, T.flash, t), flashF = t > T.flash ? Math.exp(-(t - T.flash) * 1.6) : 0;
    S.t = t; S.ct = ct; S.pt = pt;

    // 1) 검이 떠 있는 자리
    var sc = swScale(t), far = sat((sc - 1) / 0.9);
    tmp.floatP.set(0, swY(t) + 0.05 * Math.sin(ct * 1.1) * (0.4 + far), swZ(t));
    tmp.eul.set(0, swYaw(t), 0.04 * Math.sin(ct * 0.7) * far); tmp.floatQ.setFromEuler(tmp.eul);
    tmp.aim.copy(tmp.floatP); tmp.aim.y += 0.42 * sc;

    // 2) 카메라
    AR.cam.apply(camera, t, tmp.aim);

    // 3) 손
    var vis = handVis(t);
    if (vis > 0.001) {
      handP(t, tmp.arr); tmp.hp.fromArray(tmp.arr); sampleQ(handQ, t, tmp.hq);
      var tw = touchW(t);
      if (tw > 0.001) {         // 검의 손잡이로 손을 뻗는다: 세계 좌표의 목표를 카메라 기준으로 옮긴다
        tmp.grip.set(0, sword.GRIP_Y * sc, 0).applyQuaternion(tmp.floatQ).add(tmp.floatP);
        tmp.inv.copy(camera.matrixWorld).invert();
        tmp.p.copy(tmp.grip).applyMatrix4(tmp.inv);
        tmp.off.copy(hands.anchor.position).applyQuaternion(tmp.hq);
        tmp.p.sub(tmp.off); tmp.p.x += 0.034; tmp.p.z += 0.036;                    // 손끝이 먼저 닿는다
        tmp.hp.lerp(tmp.p, tw);
      }
      hands.set({ pos: tmp.hp, quat: tmp.hq, curl: handCurl(t), thumb: handThumb(t), spread: handSpread(t), vis: vis });
    } else hands.set({ vis: 0 });
    camera.updateMatrixWorld(true);

    // 4) 검: 떠 있는 자리 ↔ 손 안
    var aw2 = attachW(t);
    if (aw2 > 0.001) {
      hands.anchor.getWorldPosition(tmp.p); hands.anchor.getWorldQuaternion(tmp.q);
      tmp.off.set(0, sword.GRIP_Y, 0).applyQuaternion(tmp.q); tmp.p.sub(tmp.off);
      var e = aw2 * aw2 * (3 - 2 * aw2);
      sword.group.position.lerpVectors(tmp.floatP, tmp.p, e); sword.group.quaternion.slerpQuaternions(tmp.floatQ, tmp.q, e);
    } else { sword.group.position.copy(tmp.floatP); sword.group.quaternion.copy(tmp.floatQ); }
    sword.group.scale.setScalar(sc);
    var touchGlow = ss(T.touch + 0.2, T.touch + 1.2, t);
    sword.set({
      core: 0.14 + 0.5 * ss(T.ritual + 3, T.artifact, t) + 0.36 * touchGlow,
      charge: 0.3 * ss(T.ritual + 6, T.artifact + 2, t) + 0.7 * ss(T.touch + 0.7, T.awaken - 0.5, t),
      power: Math.min(1.2, aw + 0.2 * fin)
    });
    sword.update(t);
    sword.group.updateMatrixWorld(true);
    sword.tip.getWorldPosition(tmp.tip);
    swordGlow.position.copy(tmp.aim); swordGlow.scale.setScalar(2 + 5 * far + aw); swordGlow.material.opacity = 0.42 * far + 0.12 * ss(T.sanct, T.sanct + 3, t) * (1 - aw * 0.6) + 0.12 * fin;
    swordGlow.visible = t > T.gateOpen;

    // 5) 접촉점의 빛 · 파동
    tmp.grip.set(0.012, sword.GRIP_Y * 0.55, 0.03).applyQuaternion(sword.group.quaternion).add(sword.group.position);
    waves.spark.position.copy(tmp.grip);
    var sp = 0.8 * pulse(T.touch + 0.2, T.touch + 0.5, T.awaken + 0.1, T.awaken + 0.9, t);
    waves.spark.material.opacity = sp; waves.spark.scale.setScalar(0.05 + 0.4 * ss(T.touch + 0.3, T.awaken, t) + 0.9 * ss(T.awaken - 0.15, T.awaken + 0.5, t)); waves.spark.material.rotation = t * 0.6;
    waves.burst.position.copy(tmp.aim); waves.burst.material.opacity = Math.min(0.3, 0.34 * awF * awF * ss(T.awaken, T.awaken + 0.1, t) + 0.12 * flashF * flashF);
    waves.burst.scale.setScalar(1.2 + 5 * ss(T.awaken, T.awaken + 1.2, t) + 3 * ss(T.flash, T.flash + 1, t));
    waves.update(t);

    // 6) 환경
    env.update(S);

    // 7) 입자
    var hgt = renderer.domElement.height, uScale = hgt / (2 * Math.tan(camera.fov * PI / 360));
    var pd = parts.dustU, drift = pt - (T.ritual + 1); drift = drift < 0 ? 0 : (drift < 5 ? drift * drift / 10 : drift - 2.5);
    pd.uTime.value = pt; pd.uScale.value = uScale; pd.uCam.value.copy(camera.position); pd.uCam.value.z += drift * 0.9; pd.uCam.value.y -= drift * 0.12;
    pd.uOpacity.value = 0.55 * ss(0.6, 3.5, t) * (1 - 0.3 * ss(33, 38, t)) - 0.15 * aw; pd.uGoldMix.value = 0.15 + 0.4 * ss(10, 14, t);
    parts.dust.position.set(0, drift * 0.12, -drift * 0.9);                                // 먼지가 제단 쪽으로 끌려간다
    parts.pullU.uTime.value = pt; parts.pullU.uScale.value = uScale; parts.pullU.uOpacity.value = 0.9 * ss(T.ritual + 1, T.ritual + 6, t) * (1 - 0.4 * aw);
    parts.pull.visible = t > T.ritual;
    parts.starU.uTime.value = pt; parts.starU.uScale.value = uScale; parts.starU.uOpacity.value = 0.6 * aw; parts.starU.uConverge.value = ss(T.final + 0.2, T.flash + 0.1, t) * (1 - ss(T.flash + 0.2, T.flash + 2.5, t));
    parts.starU.uSword.value.copy(sword.group.position).lerp(tmp.tip, 0.5); parts.stars.visible = t > T.awaken;
    parts.fallU.uTime.value = t - T.gateTurn; parts.fallU.uScale.value = uScale; parts.fallU.uOpacity.value = 0.8; parts.fall.visible = t > T.gateTurn && t < T.gateTurn + 14;
    parts.trailU.uScale.value = uScale; parts.trailU.uOpacity.value = 0.55 * ss(T.grasp, T.grasp + 0.6, t);
    if (t > T.grasp && Math.abs(t - lastTrailT) > 0.012) { parts.pushTrail(tmp.tip, Math.abs(t - lastTrailT) > 0.5); lastTrailT = t; }

    // 8) 조명
    var open = ss(T.gateOpen, T.gateOpen + 4.6, t), sA = ss(T.gateStar, T.gateStar + 0.7, t), inS = ss(32.5, 36.5, t), cz = camera.position.z;
    hemi.intensity = lerp(lerp(0.5, 0.16, ss(9.5, 12.5, t)), 0.2, inS) + 0.2 * aw + 0.1 * awF;
    if (t < 20) { moon.target.position.set(0, 5, 15); moon.position.set(-35, 80, 70); moon.intensity = 0.95 * ss(0.8, 4, t) * (1 - ss(9.3, 11.8, t)); }
    else { moon.target.position.set(0, 0, CZ); moon.position.set(10, 110, CZ + 30); moon.intensity = 0.12 * inS + 0.16 * aw; }
    PL[0].position.set(0, 2.8, W.GATE + 2.4); PL[0].intensity = (1.8 * (1 - ss(17, 22, t)) + 0.3 + 1.1 * sA) * (1 - ss(T.gateOpen + 2, T.gateOpen + 5, t));
    var corr = ss(10.5, 13.5, t) * (1 - inS);
    PL[1].position.set(lerp(-3.2, -1.6, inS), lerp(2.3, 1.7, inS), cz - 2.5); PL[2].position.set(lerp(3.2, 1.6, inS), lerp(2.3, 1.7, inS), cz - 3.2);
    PL[1].intensity = PL[2].intensity = 1.3 * corr + 0.4 * inS * (1 - 0.6 * ss(56, 58, t));
    if (t < 40) { PL[3].color.set(0x9fc4ff); PL[3].distance = 16; PL[3].position.set(2.4, 6, -2); PL[3].intensity = 1.6 * (1 - ss(30, 34, t)); }
    else {              // 접촉의 빛 → 손에 쥔 검의 빛
      PL[3].color.set(PAL.blue3); PL[3].distance = 8; PL[3].position.copy(sword.group.position).lerp(tmp.tip, 0.3 * attachW(t)); PL[3].position.x += 0.35; PL[3].position.y += 0.5; PL[3].position.z += 0.8 * (1 - attachW(t));
      PL[3].intensity = 1.1 * ss(T.artifact - 2, T.artifact + 1.5, t) + 1.4 * ss(T.touch + 0.2, T.awaken, t) + 1.0 * awF;
    }
    if (t < 38) { PL[4].color.set(PAL.blue3); PL[4].distance = 46; PL[4].position.set(0, 4.5, W.GATE - 2.6); PL[4].intensity = 3.2 * open * (1 - ss(33.5, 38, t)); }
    else { PL[4].color.set(PAL.gold); PL[4].distance = 70; PL[4].position.set(0, 6, CZ + 1.5); PL[4].intensity = 0.5 * ss(38, 42, t) + 0.9 * rit + 0.8 * aw + 0.6 * awF; }
    PL[5].position.set(0, 2.6, CZ + 1.2); PL[5].intensity = 0.7 * inS + 1.1 * rit + 0.9 * aw + 0.8 * awF + 0.6 * flashF;
    PL[6].position.set(0, 15, CZ - 13); PL[6].intensity = 1.3 * ss(T.gateOpen + 1, 36, t) + 1.0 * rit + 0.7 * aw + 0.6 * awF;
    for (i = 1; i < FOGC.length; i++) if (t <= FOGC[i][0]) { scene.fog.color.copy(FOGC[i - 1][1]).lerp(FOGC[i][1], sat((t - FOGC[i - 1][0]) / (FOGC[i][0] - FOGC[i - 1][0]))); break; }
    scene.background.copy(scene.fog.color); scene.fog.density = fogD(t);
    hands.gem.emissiveIntensity = 0.5 + 2 * sA * (1 - ss(29, 31, t)) + 2.5 * aw;

    // 9) 후처리
    var u = post.u;
    u.uExposure.value = exposure(t); u.uFade.value = ss(T.end - 1.7, T.end - 0.2, t); u.uTime.value = t; u.uVig.value = 0.85 - 0.25 * aw;
    post.bloom.strength = bloomS(t);
    var fa = t > T.awaken ? 0.16 * Math.exp(-(t - T.awaken) * 3.2) : 0, fb = t > T.flash ? 0.14 * Math.exp(-(t - T.flash) * 2.4) : 0, fg = 0.04 * pulse(T.gateOpen + 0.3, T.gateOpen + 2.2, 32, 35, t);
    u.uFlash.value.set(0.55 * fa + 0.9 * fb + 0.7 * fg, 0.7 * fa + 0.86 * fb + 0.85 * fg, 0.95 * fa + 0.78 * fb + fg);
    tmp.p2.copy(tmp.aim).project(camera); u.uShockC.value.set(tmp.p2.x * 0.5 + 0.5, tmp.p2.y * 0.5 + 0.5);
    var sd = t - T.awaken, sd2 = t - T.flash;
    if (sd2 > 0 && sd2 < 3) { u.uShockR.value = sd2 * 0.7; u.uShockS.value = Math.exp(-sd2 * 1.3); }
    else if (sd > 0 && sd < 3.5) { u.uShockR.value = sd * 0.55; u.uShockS.value = Math.exp(-sd * 1.1); }
    else u.uShockS.value = 0;

    // 10) 화면 글자
    var showTitle = t >= T.title && t < T.end - 1.4;
    if (el.title && el.title.classList.contains('on') !== showTitle) el.title.classList.toggle('on', showTitle);

    post.render();
    lastT = t;
  }

  // ---- 크기 · 화질 --------------------------------------------------
  function resize() {
    var w = el.canvas.clientWidth, h = el.canvas.clientHeight; if (!w || !h) return false;
    var pr = Math.min(global.devicePixelRatio || 1, AR.q.pr);
    if (resize.w === w && resize.h === h && resize.pr === pr) return true;
    resize.w = w; resize.h = h; resize.pr = pr;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false); post.setSize(w, h, pr);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    return true;
  }
  var ALLN = [parts.dust, parts.pull, parts.stars, parts.fall].map(function (p) { return [p, p.geometry.attributes.position.count / AR.q.part]; });
  function setQuality(name) {
    if (!AR.QUALITY[name]) return;
    quality = name; AR.q = AR.QUALITY[name];
    ALLN.forEach(function (a) { a[0].geometry.setDrawRange(0, Math.min(a[0].geometry.attributes.position.count, Math.floor(a[1] * AR.q.part))); });
    resize();
    document.querySelectorAll('[data-q]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-q') === (autoQ ? 'auto' : name)); });
  }
  var frameTimes = [], lastFrameAt = 0;
  function adapt(now) {            // 프레임이 밀리면 화질을 한 단계 낮춘다 (자동일 때만)
    if (lastFrameAt && now - lastFrameAt < 250) frameTimes.push(now - lastFrameAt);       // 탭이 가려져 rAF 가 느려진 구간은 세지 않는다
    lastFrameAt = now;
    if (frameTimes.length < 75) return;
    var avg = frameTimes.reduce(function (a, b) { return a + b; }, 0) / frameTimes.length; frameTimes = [];
    API.avgMs = avg;
    if (autoQ && avg > 24 && quality !== 'low') setQuality(quality === 'high' ? 'medium' : 'low');
  }

  // ---- 재생 · 건너뛰기 · 정리 --------------------------------------
  var mode = 'idle', startAt = 0, raf = 0, disposed = false;
  function tellHost(msg) { if (Q.embed && global.parent !== global) global.parent.postMessage({ sv: msg }, '*'); }
  function showPlaying() { el.gate.style.display = 'none'; el.end.style.display = 'none'; el.bars.classList.add('on'); if (el.skip) el.skip.style.display = Q.embed ? 'none' : 'block'; }
  function play() {
    if (disposed) return;
    showPlaying(); frameTimes = []; lastFrameAt = 0; lastTrailT = -1;
    var token = {}; play.token = token;
    function go(withSound) {
      if (play.token !== token) return; play.token = null;
      if (withSound) { try { audio.start(0); } catch (e) { console.error(e); } }
      startAt = performance.now() + 80; mode = 'playing';
    }
    if (!audio) { go(false); return; }
    audio.stop();
    var done = false;
    audio.prepare().then(function () { if (!done) { done = true; go(true); } }).catch(function () { if (!done) { done = true; go(false); } });
    setTimeout(function () { if (!done) { done = true; go(false); } }, 900);        // 소리가 막혀도 영상은 시작한다
  }
  function finish() {
    if (mode === 'done') return;
    mode = 'done'; play.token = null;
    if (audio) audio.stop();
    el.title.classList.remove('on'); el.bars.classList.remove('on'); if (el.skip) el.skip.style.display = 'none';
    post.u.uFade.value = 1; post.render();
    if (!Q.embed) el.end.style.display = 'flex';
    tellHost('done');
    if (Q.embed) dispose();                                   // 부모가 iframe 을 지우기 전에 스스로 정리한다
  }
  function seek(t) { if (audio) audio.stop(); mode = 'seek'; showPlaying(); if (el.skip) el.skip.style.display = 'none'; resize(); renderAt(+t); return API.stats(); }
  function loop(now) {
    if (disposed) return;
    raf = requestAnimationFrame(loop);
    if (!resize()) return;
    if (mode !== 'playing') return;
    var t = Math.max(0, (now - startAt) / 1000);
    if (t >= T.end) { finish(); return; }
    renderAt(t); adapt(now);
    if (el.dbg && Q.debug) el.dbg.textContent = t.toFixed(2) + 's  ' + quality + '  ' + (API.avgMs || 0).toFixed(1) + 'ms  calls ' + renderer.info.render.calls;
  }
  function onKey(e) { if (e.key === 'Escape' && mode === 'playing') finish(); }
  function onMsg(e) { if (e.source === global.parent && e.data && e.data.sv === 'play') play(); }
  function onHide() { if (document.hidden && mode === 'playing') finish(); }           // 탭이 가려지면 rAF 가 멈추므로 바로 끝낸다
  function dispose() {
    if (disposed) return; disposed = true;
    cancelAnimationFrame(raf);
    global.removeEventListener('keydown', onKey); global.removeEventListener('message', onMsg); document.removeEventListener('visibilitychange', onHide); global.removeEventListener('pagehide', dispose);
    if (audio) audio.stop();
    scene.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { m.dispose(); });
    });
    for (var k in AR.textures) { var x = AR.textures[k]; if (x && x.dispose) x.dispose(); else if (x && x.map) { x.map.dispose(); x.normalMap.dispose(); x.roughnessMap.dispose(); } }
    AR.textures = {};
    envMap.dispose(); post.dispose(); renderer.dispose();
  }
  global.addEventListener('keydown', onKey); document.addEventListener('visibilitychange', onHide); global.addEventListener('pagehide', dispose);
  if (el.start) el.start.addEventListener('click', play);
  if (el.replay) el.replay.addEventListener('click', play);
  if (el.skip) el.skip.addEventListener('click', finish);
  document.querySelectorAll('[data-q]').forEach(function (b) {
    b.addEventListener('click', function () { var v = b.getAttribute('data-q'); autoQ = v === 'auto'; setQuality(autoQ ? 'high' : v); });
  });

  var API = global.AbsoluteRadianceCinematic = {
    TOTAL: T.end, T: T, scene: scene, camera: camera, renderer: renderer, sword: sword, hands: hands, env: env, post: post, parts: parts, waves: waves, renderAt: renderAt, avgMs: 0,
    play: play, seek: seek, finish: finish, dispose: dispose, quality: function (q) { if (q) { autoQ = false; setQuality(q); } return quality; },
    mode: function () { return mode; },
    stats: function () { var i = renderer.info; return { t: lastT, calls: i.render.calls, triangles: i.render.triangles, points: i.render.points, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs ? i.programs.length : 0, quality: quality, w: el.canvas.width, h: el.canvas.height }; },
    bench: function (t0, t1, n) {                    // GPU 완료까지 기다린 프레임 시간 (ms)
      n = n || 30; var gl = renderer.getContext(), px = new Uint8Array(4), ts = [];
      for (var i = 0; i < n; i++) { var a = performance.now(); renderAt(t0 + (t1 - t0) * i / Math.max(1, n - 1)); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ts.push(performance.now() - a); }
      ts.sort(function (a, b) { return a - b; });
      return { avg: +(ts.reduce(function (a, b) { return a + b; }, 0) / n).toFixed(2), p95: +ts[Math.floor(n * 0.95) - 1 < 0 ? 0 : Math.floor(n * 0.95) - 1].toFixed(2), max: +ts[n - 1].toFixed(2) };
    }
  };

  // 셰이더를 미리 컴파일하고 주요 장면을 한 번씩 그려 둔다 (시작 화면 뒤에서 · 재생 중 끊김 방지)
  setQuality(quality);
  try { resize(); [5, 15, 26, 30.5, 40, 50, 60, 68, 71, 76, 82, 88, 0].forEach(renderAt); } catch (e) { console.error('[radiance] warmup', e); if (el.note) el.note.textContent = '준비 중 오류: ' + e.message; }
  post.u.uFade.value = 1; post.render();
  if (Q.t !== undefined) seek(+Q.t);
  if (Q.embed) { document.documentElement.classList.add('embed'); global.addEventListener('message', onMsg); tellHost('ready'); }
  else if (el.start) { el.start.disabled = false; el.start.textContent = '시작'; }
  raf = requestAnimationFrame(loop);
})(window);
