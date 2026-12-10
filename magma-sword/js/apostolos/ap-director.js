/*
 * ap-director.js — ApostolosCinematic (CinematicTimeline · CinematicLighting · DualEnergyConvergence · 호스트 연동)
 * ------------------------------------------------------------------
 * 한 프레임 = renderAt(t). 모든 모듈이 같은 t 를 받아 움직이므로 어느 시점이든 바로 그릴 수 있다 (결정적).
 *   URL: ?embed=1 (강화검 뷰어의 iframe 안)  ?t=70 (그 시점의 정지 화면)  ?q=high|medium|low  ?mute=1  ?debug=1
 *   호스트 약속(+20 · +21 컷신과 같다): 준비되면 { sv: 'ready' } → 부모가 { sv: 'play' } → 끝나거나 건너뛰면 { sv: 'done' }
 *   Esc: 건너뛰기. 건너뛰어도 부모가 +22 검을 지급하고 원래 화면으로 돌아간다.
 *
 *   I 0 잊힌 성소 · II 12 고대의 길 · III 24 봉인된 제단 · IV 36 적색 사도 · V 48 청색 사도 ·
 *   VI 60 사도의 충돌 · VII 72 수렴 · VIII 82 각성 · IX 87 마지막 계시 · 90 끝
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, AP = global.AP, T = AP.T, W = AP.W, PAL = AP.PAL, ss = AP.ss, sat = AP.sat, lerp = AP.lerp, pulse = AP.pulse, hit = AP.hit, qe = AP.qe;
  var V3 = THREE.Vector3, PI = Math.PI, D = W.DAIS;

  var Q = {}; location.search.slice(1).split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) Q[p[0]] = p[1] === undefined ? '1' : decodeURIComponent(p[1]); });
  var el = { canvas: document.getElementById('ap'), gate: document.getElementById('gate'), end: document.getElementById('end'), bars: document.getElementById('bars'), title: document.getElementById('title'),
    start: document.getElementById('start'), replay: document.getElementById('replay'), skip: document.getElementById('skip'), dbg: document.getElementById('dbg'), note: document.getElementById('note'), credit: document.getElementById('credit') };
  var quality = AP.QUALITY[Q.q] ? Q.q : (global.PERF && global.PERF.low ? 'low' : 'high'), autoQ = !AP.QUALITY[Q.q];
  AP.q = AP.QUALITY[quality];

  // ---- 렌더러 · 씬 · 카메라 ----------------------------------------
  var renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, AP.q.pr));
  renderer.toneMapping = THREE.NoToneMapping;                 // 톤매핑 · 감마는 후처리 마지막 단계에서
  var scene = new THREE.Scene(); scene.background = new THREE.Color(0x02060a);
  scene.fog = new THREE.FogExp2(0x06141c, 0.011); scene.fog.color = AP.shared.uFogC.value;          // 결정 · 사도 셰이더와 같은 안개색을 쓴다
  var camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.08, 900); scene.add(camera);

  // 금속 반사용 환경맵 (청록 천장 · 오른쪽의 푸른 판 · 뒤쪽의 금빛 판)
  var envMap = (function () {
    var pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 8), new THREE.MeshBasicMaterial({ color: 0x04090d, side: THREE.BackSide })));
    [[0.35, 1.3, 1.3, 0, 9, 3, 9, 7], [0.14, 0.24, 0.28, -9, 2, -3, 5, 9], [0.2, 0.4, 0.75, 9, 2, -3, 5, 9], [1.0, 1.5, 1.6, 2, 3, 10, 3, 5], [0.2, 0.7, 0.7, -3, -6, -6, 6, 4], [1.3, 1.0, 0.5, 0, 6, -9, 4, 3]].forEach(function (p) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(p[6], p[7]), new THREE.MeshBasicMaterial({ color: new THREE.Color(p[0], p[1], p[2]), side: THREE.DoubleSide }));
      m.position.set(p[3], p[4], p[5]); m.lookAt(0, 0, 0); s.add(m);
    });
    var t = pm.fromScene(s, 0.03).texture; pm.dispose();
    s.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    return t;
  })();

  // ---- 모듈 조립 ---------------------------------------------------
  var sanct = new AP.Sanctuary(envMap); scene.add(sanct.group);
  var crimson = new AP.CrimsonApostle(); scene.add(crimson.root);
  var blue = new AP.BlueApostle(); scene.add(blue.root);
  var oldSword = global.RadianceSword.build({ envMap: envMap }); scene.add(oldSword.group);              // +21 검 (그대로 가져와 든다)
  var sword = global.ApostolosSword.build({ envMap: envMap }); scene.add(sword.group); sword.group.visible = false;
  var handR = new AP.Hands(envMap, false); camera.add(handR.root); handR.anchor.rotation.y = -PI / 2;          // 검의 붉은 날(-X)이 손가락 쪽에 온다 → 쥐었을 때도 화면 왼쪽이 붉은 쪽
  var handL = new AP.Hands(envMap, true); camera.add(handL.root);
  var parts = new AP.Particles(); scene.add(parts.group);
  var waves = new AP.Waves(); scene.add(waves.group);
  var bolts = new AP.Lightning(20); scene.add(bolts.group);
  var chains = new AP.Chains(envMap, 4, 96); scene.add(chains.mesh);
  var streamR = new AP.Stream(PAL.crimson, 3, 5), streamB = new AP.Stream(PAL.ice, 3, 3.5); scene.add(streamR.group, streamB.group);
  var beamR = new AP.Beam(PAL.crimson, PAL.redWhite), beamB = new AP.Beam(PAL.electric, PAL.blueWhite), feedR = new AP.Beam(PAL.crimson, PAL.scarlet), feedB = new AP.Beam(PAL.electric, PAL.ice);
  scene.add(beamR.group, beamB.group, feedR.group, feedB.group);
  var rift = new AP.Rift(); scene.add(rift.group);
  var aura = new AP.SwordAura(); scene.add(aura.group);
  var runeOrbit = new AP.RuneOrbit(30); scene.add(runeOrbit.mesh);
  var swordGlow = AP.sprite(AP.glowTex(), PAL.turq, 0, 1); scene.add(swordGlow);
  // 하늘의 두 진: 적색은 톱니 · 삼각, 청색은 육각 · 마름모 — 층의 구성도 서로 다르다
  var formL = new AP.MagicCircle([{ kind: 'jag', color: PAL.crimson, scale: 21, speed: 0.16 }, { kind: 'rings', color: PAL.scarlet, scale: 16, speed: -0.1, z: 1, delay: 0.25 }, { kind: 'tri', color: PAL.crimson, scale: 11.5, speed: 0.3, z: 2, delay: 0.5 }, { kind: 'core', color: PAL.redWhite, scale: 5.5, speed: -0.5, z: 3, delay: 0.7 }]);
  var formR = new AP.MagicCircle([{ kind: 'hex', color: PAL.ice, scale: 21, speed: -0.07 }, { kind: 'rings', color: PAL.blueWhite, scale: 16.5, speed: 0.05, z: 1, delay: 0.25 }, { kind: 'diamond', color: PAL.ice, scale: 12.5, speed: -0.1, z: 2, delay: 0.5 }, { kind: 'squares', color: PAL.electric, scale: 8.5, speed: 0.14, z: 2.6, delay: 0.6 }, { kind: 'core', color: PAL.blueWhite, scale: 5, speed: -0.2, z: 3.2, delay: 0.75 }]);
  var FL = new V3().fromArray(W.FORM_L), FR = new V3().fromArray(W.FORM_R), CLASH = new V3().fromArray(W.CLASH);
  formL.group.position.copy(FL); formR.group.position.copy(FR); formL.group.lookAt(0, 4, 8); formR.group.lookAt(0, 4, 8); scene.add(formL.group, formR.group);
  // 검 둘레의 진: 바닥(금 · 사각) + 검을 꿰는 세 겹 (금 고리 · 적 톱니 · 청 육각) + 뒤에 서는 큰 진
  var swFloor = new AP.MagicCircle([{ kind: 'squares', color: PAL.gold, scale: 3.4, speed: 0.3 }, { kind: 'rings', color: PAL.gold3, scale: 4.4, speed: -0.2, delay: 0.3, pulse: 1 }, { kind: 'tri', color: PAL.gold, scale: 2.2, speed: -0.5, delay: 0.5 }]);
  swFloor.group.rotation.x = -PI / 2; scene.add(swFloor.group);
  var swRings = [new AP.MagicCircle([{ kind: 'rings', color: PAL.gold, scale: 0.95, speed: 0.9 }]), new AP.MagicCircle([{ kind: 'jag', color: PAL.crimson, scale: 0.74, speed: -1.4 }]), new AP.MagicCircle([{ kind: 'hex', color: PAL.ice, scale: 0.62, speed: 1.1 }]), new AP.MagicCircle([{ kind: 'diamond', color: PAL.gold3, scale: 0.5, speed: -1.8 }])];
  swRings.forEach(function (c) { c.group.rotation.x = -PI / 2; scene.add(c.group); });
  var swBack = new AP.MagicCircle([{ kind: 'core', color: PAL.gold, scale: 3.0, speed: 0.2 }, { kind: 'rings', color: PAL.gold3, scale: 4.6, speed: -0.12, delay: 0.3, gain: 0.7 }, { kind: 'diamond', color: PAL.gold, scale: 6.0, speed: 0.08, delay: 0.6, gain: 0.45 }]);
  scene.add(swBack.group);
  var post = new AP.Post(renderer, scene, camera);
  var audio = Q.mute ? null : new AP.Audio();

  // ---- CinematicLighting -------------------------------------------
  var hemi = new THREE.HemisphereLight(0x1f6470, 0x04070b, 0.5); scene.add(hemi);
  var moon = new THREE.DirectionalLight(0x8fd8e6, 0.5); moon.position.set(-30, 80, 46); scene.add(moon, moon.target);
  var PL = [[PAL.cyan, 9], [PAL.turq, 24], [PAL.cyan, 24], [PAL.turq, 44], [PAL.crimson, 210], [PAL.electric, 210], [PAL.gold3, 170], [PAL.turq, 90]].map(function (d) { var l = new THREE.PointLight(d[0], 0, d[1], 1.6); scene.add(l); return l; });
  var WARM = new THREE.Color(1, 0.86, 0.6), GOLDC = new THREE.Color(PAL.gold), GOLD3C = new THREE.Color(PAL.gold3), FOG0 = new THREE.Color(0x06141c), FOGR = new THREE.Color(0x1c0509), FOGB = new THREE.Color(0x061230);

  // ---- 시간에 따른 값들 --------------------------------------------
  var exposure = AP.spline([[0, 0], [1.0, 0], [T.reveal + 3.4, 0.94], [12, 1.0], [T.crimson, 1.0], [T.crimson + 0.3, 1.16], [T.crimson + 3, 0.94], [T.conflict, 0.96], [T.collide + 0.2, 1.06], [T.float, 0.92], [T.formed, 0.92], [T.formed + 0.2, 1.04], [T.freeze, 0.9], [T.pulse + 0.15, 1.02], [200, 0.94]]);
  var bloomS = AP.spline([[0, 0.5], [T.sealOn, 0.5], [T.crimson, 0.55], [T.crimson + 0.3, 0.8], [T.crimson + 3, 0.6], [T.conflict, 0.55], [T.collide + 0.3, 0.68], [T.float, 0.55], [T.release + 0.2, 0.7], [T.formed, 0.6], [T.formed + 0.3, 0.72], [T.freeze, 0.55], [T.pulse + 0.2, 0.75], [200, 0.6]]);
  // 사도의 자세
  var cRaise = AP.spline([[T.crimsonRaise, 0], [T.crimsonPulse - 0.1, 1], [47.6, 0.8], [T.conflict, 0.72], [61.8, 1], [T.float, 0.85], [T.release, 1], [T.formed, 0.9], [83, 0.5], [85.6, 0.12], [200, 0.12]]);
  var cLean = AP.spline([[T.crimsonRaise, 0], [T.crimsonPulse - 0.1, -0.16], [T.conflict, -0.12], [62.6, 0.34], [T.float, 0.3], [T.release, -0.5], [T.formed, -0.46], [85.6, -0.2], [200, -0.2]]);
  var cReach = AP.spline([[60, 0], [62.6, 0.5], [T.float, 0.4], [T.release, 1], [T.formed, 0.9], [85.6, 0.1], [200, 0.1]]);
  var bRaise = AP.spline([[56.5, 0], [59, 0.32], [60.8, 0.4], [62.8, 1], [T.float, 0.88], [T.release, 1], [T.formed, 0.9], [83, 0.5], [85.6, 0.12], [200, 0.12]]);
  var bLean = AP.spline([[56.5, 0], [62.8, -0.3], [T.float, -0.28], [T.release, 0.5], [T.formed, 0.46], [85.6, 0.2], [200, 0.2]]);
  var bReach = AP.spline([[60, 0], [62.8, 0.5], [T.float, 0.4], [T.release, 1], [T.formed, 0.9], [85.6, 0.1], [200, 0.1]]);
  var moveIn = AP.spline([[T.awaken, 0], [85.6, 1], [200, 1]]);                       // VIII: 두 사도가 검 뒤로 다가와 대칭을 이룬다
  // 검이 떠 있는 자리 · 회전
  var swY = AP.spline([[T.float, D + 0.98], [74.2, D + 0.92], [T.transform, W.SWORD[1]], [T.formed, W.SWORD[1] + 0.14], [83.2, W.SWORD[1] + 0.3], [200, W.SWORD[1] + 0.3]]);
  var TURNS = 12 * PI;
  var swYaw = AP.spline([[T.float, 0], [T.release, 1.2], [T.transform, 3.4], [80.4, TURNS - 5], [T.formed, TURNS - 0.8], [82.6, TURNS - 0.55], [83.6, TURNS + 0.5], [84.5, TURNS], [200, TURNS]]);
  // 손 (카메라 기준)
  // 손의 방향 = (검날이 향하는 쪽 = 엄지 쪽, 손가락이 뻗는 쪽). 손잡이 축과 손가락 방향으로 자세를 정하면 읽기 쉽다.
  function gripQ(bl, fg) {
    var y = new V3().fromArray(bl).normalize(), f = new V3().fromArray(fg); f.addScaledVector(y, -f.dot(y)).normalize();
    var z = f.multiplyScalar(-1), x = new V3().crossVectors(y, z);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  }
  var Q_CARRY = gripQ([0.1, 0.5, -0.86], [-0.35, -0.75, -0.55]), Q_LOOK = gripQ([-0.3, 0.88, -0.36], [-0.7, -0.3, -0.65]), Q_SEAL = gripQ([-0.1, 0.72, -0.68], [-0.5, -0.6, -0.6]),
    Q_OPEN = gripQ([-0.2, 0.9, -0.4], [-0.3, 0.2, -0.93]), Q_TOUCH = gripQ([0, 1, 0.05], [-0.92, -0.05, -0.38]), Q_BACK = gripQ([-0.6, 0.6, 0.5], [0.1, 0.8, -0.6]),
    Q_GRIP = gripQ([-0.04, 0.95, -0.3], [-0.9, -0.1, -0.42]), Q_FINAL = gripQ([0, 0.92, -0.4], [-0.95, -0.05, -0.3]);
  var P_CARRY = [0.33, -0.29, -0.6], P_LOOK = [0.14, -0.2, -0.58], P_SEAL = [0.3, -0.22, -0.62], P_RECOIL = [0.38, -0.36, -0.5], P_OPEN = [0.3, -0.3, -0.5], P_GRIP = [0.2, -0.3, -0.6], P_FINAL = [0.03, -0.42, -0.8];
  var handQ = [[0, Q_CARRY], [19.4, Q_CARRY], [20.8, Q_LOOK], [22.6, Q_LOOK], [24, Q_CARRY], [30.2, Q_CARRY], [31.6, Q_SEAL], [33.6, Q_SEAL], [35.2, Q_CARRY], [T.float, Q_CARRY], [73.6, Q_OPEN], [74.8, Q_TOUCH], [T.release, Q_TOUCH], [75.5, Q_BACK],
    [77, Q_OPEN], [84.2, Q_OPEN], [85.3, Q_TOUCH], [T.grasp + 0.4, Q_GRIP], [T.raise + 0.1, Q_GRIP], [T.freeze - 0.1, Q_FINAL], [200, Q_FINAL]];
  var handP = AP.splineN([[0, P_CARRY], [19.4, P_CARRY], [20.8, P_LOOK], [22.6, P_LOOK], [24, P_CARRY], [30.2, P_CARRY], [31.6, P_SEAL], [33.6, P_SEAL], [35.2, P_CARRY], [T.crimsonPulse, P_CARRY], [T.crimsonPulse + 0.35, P_RECOIL], [48.4, P_CARRY],
    [T.collide, P_CARRY], [T.collide + 0.4, P_RECOIL], [66.6, P_CARRY], [T.float, P_CARRY], [73.6, [0.26, -0.3, -0.5]], [74.8, [0.2, -0.3, -0.52]], [T.release, [0.2, -0.3, -0.52]], [75.5, [0.4, -0.3, -0.4]], [77, P_OPEN], [84.2, P_OPEN],
    [85.3, [0.14, -0.32, -0.55]], [T.grasp + 0.4, P_GRIP], [T.raise + 0.1, P_GRIP], [T.freeze - 0.1, P_FINAL], [200, P_FINAL]]);
  var handCurl = AP.spline([[0, 0.96], [T.float, 0.96], [73.4, 0.18], [74.8, 0.08], [T.release, 0.1], [75.5, 0.4], [77, 0.25], [84.2, 0.22], [85.3, 0.1], [T.grasp, 0.96], [200, 0.96]]);
  var handThumb = AP.spline([[0, 1], [T.float, 1], [73.4, 0.1], [T.release, 0], [75.5, 0.4], [77, 0.15], [85.3, 0.02], [T.grasp + 0.1, 1], [200, 1]]);
  var handSpread = AP.spline([[0, 0], [T.float, 0], [73.6, 0.4], [74.8, 0.75], [T.release, 0.8], [75.5, 0.9], [77, 0.5], [84.2, 0.4], [85.3, 0.55], [T.grasp, 0], [200, 0]]);
  var touchW = AP.spline([[73.6, 0], [74.9, 0.62], [T.release - 0.05, 0.66], [75.4, 0], [84.2, 0], [85.3, 1], [T.grasp, 1], [T.grasp + 0.4, 0], [200, 0]]);
  var attachW = AP.spline([[0, 1], [T.float + 0.2, 1], [73.7, 0], [T.grasp - 0.2, 0], [T.grasp + 0.4, 1], [200, 1]]);
  // 왼손: 큰 파동을 막아 든다 (적색의 맥동 · 하늘의 충돌 · 방출)
  var Q_SHIELD = new THREE.Quaternion().multiplyQuaternions(AP.QY(-PI / 2 + 0.3), qe(PI / 2 - 0.3, 0, 0)), Q_LDOWN = qe(0.2, 0.3, 0);
  var lVis = AP.spline([[45.9, 0], [46.3, 1], [48.6, 1], [49.2, 0], [63.9, 0], [64.3, 1], [66.4, 1], [67, 0], [74.7, 0], [75.05, 1], [77.2, 1], [77.9, 0], [200, 0]]);
  var lUp = AP.spline([[45.9, 0], [46.5, 1], [48, 1], [49.2, 0], [63.9, 0], [64.5, 1], [66, 1], [67, 0], [74.7, 0], [75.2, 1], [76.8, 1], [77.9, 0], [200, 0]]);

  var tmp = { p: new V3(), p2: new V3(), p3: new V3(), q: new THREE.Quaternion(), q2: new THREE.Quaternion(), arr: [0, 0, 0], hp: new V3(), hq: new THREE.Quaternion(), eul: new THREE.Euler(), floatP: new V3(), floatQ: new THREE.Quaternion(), aim: new V3(), grip: new V3(), off: new V3(),
    inv: new THREE.Matrix4(), tip: new V3(), cTip: new V3(), bTip: new V3(), cCore: new V3(), bCore: new V3(), a: new V3(), b: new V3(), col: new THREE.Color(), up: new V3(), lp: new V3(), v2: new THREE.Vector2() };
  var S = { t: 0, wt: 0, camera: camera }, lastT = 0, CP = {}, BP = {};
  var CHAIN_ROOT = [new V3(-2.6, D + 0.1, -3.4), new V3(2.6, D + 0.1, -3.4), new V3(-4.4, D + 0.1, -1.4), new V3(4.4, D + 0.1, -1.4)];
  var CHAIN_END = [new V3(-6, -3, 3), new V3(6, -3, 3), new V3(-2, -7, 5), new V3(2, -7, 5)];                    // 진의 중심에서 본 사슬 끝의 자리
  var GROUND = [new V3(-13, 22, -27), new V3(-40, 26, -27), new V3(-30, 0, -20), new V3(-16, 14, 6), new V3(13, 22, -27), new V3(40, 26, -27), new V3(30, 8, -20), new V3(15.7, 22, 6.5),
    new V3(-12, 21, 12), new V3(12.6, 20, 17.6), new V3(0, 46, -27), new V3(-6.5, 28, 15.7), new V3(-4, D, -3), new V3(4, D, -3)];
  function project(v, out) { tmp.p3.copy(v).project(camera); out.set(tmp.p3.x * 0.5 + 0.5, tmp.p3.y * 0.5 + 0.5); return tmp.p3.z < 1; }

  function renderAt(t) {
    var i, wt = Math.min(t, T.freeze), frozen = t >= T.freeze;
    S.t = t; S.wt = wt;
    var form = ss(T.transform, T.formed, t), formed = t >= T.formed, conv = pulse(T.release, T.release + 0.5, T.formed - 0.5, T.formed + 0.3, t), flt = ss(T.float, T.float + 1.6, t);
    var redA = ss(T.crimson + 3.5, T.crimson + 7.5, t), blueA = ss(T.blue + 3.5, T.blue + 7.5, t), still = pulse(T.blue, T.blue + 1, T.conflict - 0.6, T.conflict + 0.6, t);     // still: 적색 사도가 멈춰 선 정도
    var clash = pulse(T.collide, T.collide + 0.6, T.float + 1.6, T.release + 0.2, t), pulseF = sat((t - T.pulse) / 0.85), fin = ss(T.freeze, T.pulse, t);

    // 1) 검이 떠 있는 자리 (VII~)
    tmp.floatP.set(0, swY(t) + 0.03 * Math.sin(wt * 1.3), W.SWORD[2]);
    tmp.eul.set(0, swYaw(Math.min(t, T.freeze)), 0.03 * Math.sin(wt * 0.8) * (1 - form)); tmp.floatQ.setFromEuler(tmp.eul);
    tmp.aim.copy(tmp.floatP); tmp.aim.y += 0.6;

    // 2) 카메라
    AP.cam.apply(camera, t, tmp.aim);

    // 3) 손
    handP(t, tmp.arr); tmp.hp.fromArray(tmp.arr); AP.sampleQ(handQ, t, tmp.hq);
    var walk = sat((AP.cam.z(t - 0.06) - AP.cam.z(t + 0.06)) / 0.12 / 1.3), ph = (W.START_Z - AP.cam.z(t)) / AP.cam.stride * PI;
    tmp.hp.x += 0.008 * Math.sin(ph) * walk; tmp.hp.y += 0.012 * Math.abs(Math.sin(ph)) * walk + 0.004 * Math.sin(wt * 1.3) + 0.004 * conv * Math.sin(t * 31);       // 걸음에 따른 흔들림 · 수렴 중의 떨림
    var tw = touchW(t);
    if (tw > 0.001) {            // 검의 손잡이로 손을 뻗는다: 세계 좌표의 목표를 카메라 기준으로 옮긴다
      tmp.grip.set(0, sword.GRIP_Y, 0).applyQuaternion(tmp.floatQ).add(tmp.floatP);
      tmp.inv.copy(camera.matrixWorld).invert(); tmp.p.copy(tmp.grip).applyMatrix4(tmp.inv);
      tmp.off.copy(handR.anchor.position).applyQuaternion(tmp.hq); tmp.p.sub(tmp.off); tmp.p.x += 0.034; tmp.p.z += 0.036;       // 손끝이 먼저 닿는다
      tmp.hp.lerp(tmp.p, tw);
    }
    handR.set({ pos: tmp.hp, quat: tmp.hq, curl: handCurl(t), thumb: handThumb(t), spread: handSpread(t), vis: 1 });
    var lv = lVis(t);
    if (lv > 0.001) { var lu = lUp(t); tmp.p2.set(0.3 - 0.12 * lu, -0.62 + 0.5 * lu, -0.24 - 0.2 * lu); tmp.q2.slerpQuaternions(Q_LDOWN, Q_SHIELD, lu); handL.set({ pos: tmp.p2, quat: tmp.q2, curl: 0.3 - 0.22 * lu, thumb: 0.1, spread: 0.2 + 0.6 * lu, vis: lv }); }
    else handL.set({ vis: 0 });
    camera.updateMatrixWorld(true);

    // 4) 검: 손 안 ↔ 떠 있는 자리.  +21 검이 조각조각 +22 로 바뀐다
    var aw = attachW(t), sw = sword.group, ow = oldSword.group;
    if (aw > 0.001) {
      handR.anchor.getWorldPosition(tmp.p); handR.anchor.getWorldQuaternion(tmp.q);
      tmp.off.set(0, sword.GRIP_Y, 0).applyQuaternion(tmp.q); tmp.p.sub(tmp.off);
      var e = aw * aw * (3 - 2 * aw);
      sw.position.lerpVectors(tmp.floatP, tmp.p, e); sw.quaternion.slerpQuaternions(tmp.floatQ, tmp.q, e);
    } else { sw.position.copy(tmp.floatP); sw.quaternion.copy(tmp.floatQ); }
    ow.position.copy(sw.position); ow.quaternion.copy(sw.quaternion);
    var shrink = ss(0.28, 0.62, form); ow.visible = form < 0.63; sw.visible = form > 0.1;
    oldSword.body.scale.set(1 - shrink, 1 - 0.3 * shrink, 1 - shrink);
    var seen = ss(T.sealOn, T.sealOn + 2.5, t);                                   // 봉인이 검을 알아본 뒤의 빛
    oldSword.set({ charge: 1, core: 0.25 + 0.2 * ss(T.gather, T.gather + 4, t) + 0.2 * seen + 0.15 * flt, power: 0.25 + 0.15 * ss(T.gather, T.gather + 4, t) + 0.15 * seen + 0.25 * flt + 0.3 * shrink });
    oldSword.update(wt);
    sword.set({ form: form, red: formed ? 0.9 + 0.1 * Math.sin(wt * 3) : ss(0.3, 0.9, form), blue: formed ? 0.9 + 0.1 * Math.sin(wt * 1.7) : ss(0.34, 0.94, form), gold: ss(0.6, 1, form) * (0.8 + 0.5 * fin),
      core: ss(0.5, 0.9, form) * (0.75 + 0.25 * Math.sin(wt * 2.4)) + 0.6 * hit(T.pulse, 1.4, t), pulse: frozen ? pulseF : 0 });
    sword.update(wt);
    sw.updateMatrixWorld(true); sword.tip.getWorldPosition(tmp.tip);
    tmp.up.set(0, 1, 0).applyQuaternion(sw.quaternion);

    // 5) 두 사도
    var mv = moveIn(t), cw = t < T.blue ? t : (t < T.conflict ? T.blue + (t - T.blue) * 0.035 : T.blue + 0.42 + (Math.min(t, T.freeze) - T.conflict));           // 청색이 깨어나는 동안 적색은 멈춰 선다
    var cPow = hit(T.crimsonPulse, 1.1, t) + 0.5 * hit(T.collide, 0.7, t) + 0.7 * conv + 0.3 * hit(T.formed, 1.2, t), bPow = 0.5 * hit(T.blueForm + 3.2, 0.8, t) + 0.5 * hit(T.collide, 0.7, t) + 0.7 * conv + 0.3 * hit(T.formed, 1.2, t);
    CP.wt = cw; CP.scale = 1.35; CP.x = lerp(W.CRIMSON[0], -31, mv); CP.y = 0; CP.z = lerp(W.CRIMSON[2], -50, mv); CP.yaw = lerp(0.62, 0.42, mv);
    CP.rise = ss(T.crimson + 0.6, T.crimson + 6.4, t); CP.lit = ss(T.crimson + 4, T.crimson + 8, t) * (1 - 0.55 * still); CP.vein = redA * (1 - 0.6 * still);
    CP.unfold = ss(T.crimsonForm, T.crimsonForm + 3.8, t); CP.raise = cRaise(t); CP.lean = cLean(t); CP.reach = cReach(t); CP.power = cPow; CP.look = ss(T.both, T.conflict + 1.5, t) * (1 - ss(T.float, T.release, t));
    CP.back = 0.5 * ss(T.crimson + 0.4, T.crimson + 3, t) * (1 - 0.5 * redA) * (1 - 0.5 * still) + 0.14 * cPow;
    crimson.update(CP);
    BP.wt = wt; BP.scale = 1.35; BP.x = lerp(W.BLUE[0], 31, mv); BP.y = 0; BP.z = lerp(W.BLUE[2], -50, mv); BP.yaw = lerp(-0.62, -0.42, mv);
    BP.rise = ss(T.blue + 1.2, T.blue + 7.4, t); BP.lit = ss(T.blue + 4, T.blue + 8, t); BP.vein = blueA;
    BP.unfold = ss(T.blueForm + 1, T.blueForm + 6.4, t); BP.raise = bRaise(t); BP.lean = bLean(t); BP.reach = bReach(t); BP.power = bPow; BP.look = -ss(T.both, T.conflict + 1.5, t) * (1 - ss(T.float, T.release, t));
    BP.back = 0.5 * ss(T.blue + 0.7, T.blue + 3.4, t) * (1 - 0.5 * blueA) + 0.14 * bPow;
    blue.update(BP);
    crimson.root.updateMatrixWorld(true); blue.root.updateMatrixWorld(true);
    crimson.tip.getWorldPosition(tmp.cTip); blue.tip.getWorldPosition(tmp.bTip); crimson.core.getWorldPosition(tmp.cCore); blue.core.getWorldPosition(tmp.bCore);

    // 6) 하늘의 두 진 · 기운의 기둥 · 충돌 · 일그러짐
    var fo = ss(T.formation, T.formation + 2.6, t) * (1 - ss(T.formed, T.formed + 1.6, t)), fRev = ss(T.formation, T.formation + 2.8, t);
    formL.set(0.85 * fo * (1 + 0.5 * hit(T.collide, 1.5, t)), fRev, wt); formR.set(0.8 * fo * (1 + 0.5 * hit(T.collide, 1.5, t)), ss(T.formation + 0.7, T.formation + 3.3, t), wt);
    var beamO = ss(T.collide - 1.3, T.collide - 0.2, t) * (1 - ss(T.float + 1.5, T.release, t)), beamRv = ss(T.collide - 1.3, T.collide, t), feedO = ss(T.formation + 0.4, T.formation + 2, t) * (1 - ss(T.float + 1.5, T.release, t));
    beamR.span(FL, CLASH, 1.7 + 0.25 * Math.sin(wt * 9), 0.7 * beamO, beamRv); beamB.span(FR, CLASH, 1.6 + 0.15 * Math.sin(wt * 3), 0.7 * beamO, beamRv);
    feedR.span(tmp.cTip, FL, 1.0, 0.7 * feedO, ss(T.formation + 0.4, T.formation + 1.6, t)); feedB.span(tmp.bTip, FR, 0.9, 0.7 * feedO, ss(T.formation + 0.9, T.formation + 2.1, t));
    var dive = ss(T.release - 0.9, T.release + 0.1, t), riftP = clash * (1 - dive) + 0.5 * conv * dive;
    tmp.lp.lerpVectors(CLASH, tmp.aim, dive);
    rift.group.position.copy(tmp.lp); rift.set(lerp(5.4 + 0.5 * Math.sin(wt * 5), 1.4, dive), riftP * (1 - 0.6 * dive), wt, dive > 0.5); rift.dark.visible = dive < 0.5;          // 검 앞에서는 어두운 구를 끈다 — 검을 가리지 않는다

    // 7) 사슬: 봉인에서 솟아 두 진에 걸리고(VI), 뿌리가 검으로 옮겨 온다(VII). 완성과 함께 끊겨 하늘로 걷힌다
    var chOn = t > T.chains && t < T.formed + 2.2;
    if (chOn) {
      var toSword = ss(T.float + 1.2, T.release, t), gone = ss(T.formed, T.formed + 1.8, t);
      for (i = 0; i < 4; i++) {
        tmp.a.copy(CHAIN_ROOT[i]); tmp.a.y += 0.5 * toSword;
        tmp.b.copy(i % 2 ? FR : FL).add(CHAIN_END[i]);
        chains.flip = gone > 0;
        if (gone > 0) chains.set(i, tmp.b, tmp.a, 3 * (1 - toSword) + 6 * gone, 1 - gone, wt, 1);
        else chains.set(i, tmp.a, tmp.b, 5 * (1 - toSword) + 0.6, ss(T.chains + i * 0.35, T.chains + 3.2 + i * 0.35, t), wt, 1);
      }
    }
    chains.commit(chOn); chains.mat.emissiveIntensity = 0.5 + 0.5 * conv + 0.25 * Math.sin(wt * 6) * conv;

    // 8) 수렴: 사도 → 검의 나선 줄기, 검을 휘감는 두 기운, 마법진, 문자
    streamR.span(tmp.cTip, tmp.aim, 3.4, 0.36 * conv, ss(T.release, T.release + 0.7, t)); streamB.span(tmp.bTip, tmp.aim, 3.2, 0.34 * conv, ss(T.release, T.release + 0.7, t));
    aura.group.position.copy(sw.position); aura.group.quaternion.copy(sw.quaternion);
    var auraA = flt * (1 - ss(T.formed - 0.3, T.formed + 0.8, t));
    aura.set(0.7 * auraA * (0.5 + 0.5 * ss(T.release, T.transform, t)), 0.7 * auraA * (0.5 + 0.5 * ss(T.release, T.transform, t)), wt);
    var cir = ss(T.float + 0.8, T.float + 2.6, t), cirOut = 1 - ss(T.formed + 0.2, T.awaken + 1.6, t);
    swFloor.group.position.set(0, D + 0.16, W.SWORD[2]); swFloor.set(0.3 * cir * cirOut + 0.14 * cir * (1 - cirOut), cir, wt);
    for (i = 0; i < 4; i++) { swRings[i].group.position.copy(tmp.floatP); swRings[i].group.position.y += -0.42 + i * 0.5 + 0.06 * Math.sin(wt * 2 + i); swRings[i].set(0.75 * ss(T.release - 0.6 + i * 0.25, T.release + 0.6 + i * 0.25, t) * cirOut, 1, wt); }
    swBack.group.position.set(0, D + 4.2, -4.5); swBack.set(0.5 * ss(T.formed, T.formed + 1.2, t) * (1 - 0.3 * ss(T.grasp, T.freeze, t)), ss(T.formed, T.formed + 1.6, t), wt);
    runeOrbit.u.uCenter.value.copy(tmp.floatP); runeOrbit.u.uOpacity.value = ss(T.release - 0.4, T.release + 0.8, t) * cirOut; runeOrbit.u.uSpread.value = 1 + 0.5 * ss(T.formed - 0.6, T.formed + 0.6, t); runeOrbit.mesh.visible = runeOrbit.u.uOpacity.value > 0.003;
    swordGlow.position.copy(sw.position).addScaledVector(tmp.up, 0.5);
    swordGlow.material.color.set(PAL.turq).lerp(GOLD3C, sat(form * 1.4 + flt * 0.4));
    swordGlow.scale.setScalar(1.2 + 0.5 * flt + 0.5 * shrink * (1 - ss(0.9, 1, form)));
    swordGlow.material.opacity = 0.05 * ss(T.gather, T.gather + 4, t) + 0.06 * seen + 0.05 * flt + 0.06 * Math.sin(PI * form) + 0.12 * hit(T.formed, 1.6, t) + 0.1 * Math.sin(PI * pulseF);

    // 9) 번개: 적색은 굵고 자주 튀고, 청색은 가늘고 곧다
    var cAct = CP.vein * CP.unfold * (1 - still) * (frozen ? 0 : 1), bAct = BP.vein * BP.unfold * (frozen ? 0 : 1);
    for (i = 0; i < 4; i++) bolts.set(i, i % 2 ? tmp.cTip : tmp.cCore, GROUND[i], PAL.scarlet, 0.7, 5, cAct * (0.5 + 0.6 * cPow + 0.3 * clash), cw + i * 0.37, 13, camera);
    for (i = 0; i < 4; i++) bolts.set(4 + i, i % 2 ? tmp.bTip : tmp.bCore, GROUND[4 + i], PAL.ice, 0.4, 2.2, bAct * (0.34 + 0.5 * bPow + 0.3 * clash), wt + i * 0.53, 6, camera);
    for (i = 0; i < 6; i++) bolts.set(8 + i, i < 2 ? (i ? FR : FL) : CLASH, i < 2 ? CLASH : GROUND[8 + i - 2], i % 2 ? PAL.blueWhite : PAL.redWhite, i < 2 ? 1.0 : 0.6, i < 2 ? 4 : 7, clash * (1 - dive) * (i < 2 ? 1 : 0.8), wt + i * 0.29, 16, camera);
    var cv = conv * (frozen ? 0 : 1);
    bolts.set(14, tmp.aim, tmp.cTip, PAL.scarlet, 0.5, 4, cv, wt, 15, camera); bolts.set(15, tmp.aim, tmp.bTip, PAL.ice, 0.4, 3, cv, wt + 0.4, 12, camera);
    bolts.set(16, tmp.aim, FL, PAL.redWhite, 0.3, 4, cv * 0.7, wt + 0.7, 11, camera); bolts.set(17, tmp.aim, FR, PAL.blueWhite, 0.3, 4, cv * 0.7, wt + 0.9, 11, camera);
    bolts.set(18, tmp.tip, GROUND[12], PAL.gold3, 0.05, 0.5, cv * 0.9, wt + 0.2, 18, camera); bolts.set(19, tmp.tip, GROUND[13], PAL.gold3, 0.05, 0.5, cv * 0.9, wt + 0.6, 18, camera);

    // 10) 성소
    var redEnv = 2.4 * hit(T.crimson, 0.45, t) + 1.0 * ss(T.crimson + 1, T.crimson + 6, t) * (1 - 0.6 * still) * (1 - 0.3 * ss(T.formed, T.awaken + 2, t)) + 1.2 * cPow;
    var blueEnv = 1.6 * hit(T.blue + 0.6, 0.6, t) + 1.0 * ss(T.blue + 1.5, T.blue + 7, t) * (1 - 0.3 * ss(T.formed, T.awaken + 2, t)) + 1.2 * bPow;
    var goldEnv = 0.6 * ss(T.shatter, T.shatter + 4, t) + 0.8 * conv + 0.6 * hit(T.formed, 0.8, t) + 0.5 * ss(T.formed, T.awaken, t) + 0.8 * Math.sin(PI * pulseF);
    var over = pulse(T.crimson, T.crimson + 0.4, T.crimson + 2.6, T.crimson + 5.5, t);           // 청록빛이 붉은빛에 잠시 눌린다
    S.front = lerp(AP.cam.z(t) - 9, -420, ss(T.sealOn + 0.8, T.mech + 1.6, t));
    S.sealFront = t < T.sealOn ? 0 : Math.min(40, (t - T.sealOn) * 6.5);
    S.sealRed = ss(T.crimson, T.crimson + 0.3, t) * (1 - 0.55 * still) + 0.6 * conv; S.sealBlue = ss(T.blue, T.blue + 0.7, t) + 0.6 * conv; S.sealGold = 0.6 * ss(T.shatter - 0.4, T.shatter + 3.6, t) * (1 + 0.5 * conv) + 0.4 * Math.sin(PI * pulseF);
    S.sealLevel = 1 - 0.55 * ss(T.float, T.release, t);
    S.brk = ss(T.shatter, T.shatter + 4.6, t); S.sealRings = 0.4 * ss(T.sealOn + 1.2, T.sealOn + 3, t) * (1 - 0.5 * over) * (1 - 0.6 * ss(T.float, T.release, t));
    S.coreBeam = 0.07 * ss(T.shatter + 0.6, T.chains + 3, t) + 0.08 * conv + 0.04 * ss(T.formed, T.awaken, t);
    S.mech = ss(T.mech, T.mech + 3, t); var mu = Math.max(0, wt - T.mech); S.mechT = mu - (1 - Math.exp(-mu));
    S.lift = ss(T.collide + 0.3, T.float - 0.5, t);
    S.redRise = ss(T.crimson + 0.2, T.crimson + 3.4, t); S.blueRise = ss(T.blue + 0.8, T.blue + 5, t); S.redGlow = Math.min(2, redEnv); S.blueGlow = Math.min(2, blueEnv);
    S.turq = (1 - 0.72 * over) * (1 + 0.35 * ss(T.collide, T.shatter + 2, t)); S.boost = 0.25 * pulse(T.sealOn, T.sealOn + 1.2, T.mech + 1, T.crimson, t) + 0.22 * ss(T.collide, T.shatter + 2, t) * (1 - 0.4 * ss(T.formed, T.awaken + 2, t)) + 0.12 * conv;
    S.glow = (0.55 + 0.45 * ss(T.sealOn, T.mech + 3, t)) * (1 - 0.4 * over) + 0.3 * ss(T.collide, T.shatter + 2, t); S.shaft = (1 - 0.6 * over) * ss(T.reveal, T.reveal + 4, t);
    S.skyRed = Math.min(1.6, 0.7 * redEnv); S.skyBlue = Math.min(1.6, 0.7 * blueEnv); S.skyGold = 0.16 * clash + 0.2 * conv + 0.14 * ss(T.formed, T.awaken, t);
    sanct.mats.crystal.uniforms.uGain.value = 1.15 * S.turq; sanct.mats.pane.uniforms.uGain.value = 0.8 * S.turq; sanct.mats.glow.uniforms.uGain.value = 1.9 * S.turq; sanct.runes.uniforms.uGain.value = 1.7 * S.turq;
    sanct.update(S);
    AP.shared.uRedL.value.set(tmp.cCore.x, tmp.cCore.y, tmp.cCore.z + 14, Math.min(3, redEnv * 0.9)); AP.shared.uBlueL.value.set(tmp.bCore.x, tmp.bCore.y, tmp.bCore.z + 14, Math.min(3, blueEnv * 0.9)); AP.shared.uGoldL.value.set(tmp.aim.x, tmp.aim.y, tmp.aim.z, goldEnv * 0.8);

    // 11) 입자
    var hgt = renderer.domElement.height, uScale = hgt / (2 * Math.tan(camera.fov * PI / 360)), P = parts;
    P.list.forEach(function (p) { p.material.uniforms.uTime.value = wt; p.material.uniforms.uScale.value = uScale; });
    P.dustU.uCam.value.copy(camera.position); P.dustU.uOpacity.value = 0.6 * ss(0.8, 4, t); P.dustU.uRed.value = sat(0.6 * redEnv); P.dustU.uBlue.value = sat(0.6 * blueEnv);
    P.motesU.uOpacity.value = 0.85 * ss(1.2, 6, t) * (0.7 + 0.3 * S.glow);
    P.gatherU.uTarget.value.copy(sw.position); P.gatherU.uAxis.value.copy(tmp.up); P.gatherU.uOpacity.value = 0.9 * ss(T.gather, T.gather + 3, t) * (1 - 0.6 * ss(T.crimson, T.crimson + 2, t)) * (1 - ss(T.transform, T.transform + 2, t)); P.gather.visible = t > T.gather && t < T.transform + 2;
    P.embersU.uSrc.value.set(CP.x, 40 + CP.y, CP.z); P.embersU.uOpacity.value = 0.95 * CP.vein + 0.4 * cPow; P.embers.visible = t > T.crimson + 2; P.embersU.uTime.value = cw;
    P.shardsU.uSrc.value.set(BP.x, BP.y + 22, BP.z); P.shardsU.uOpacity.value = 0.85 * BP.vein; P.shards.visible = t > T.blue + 2;
    P.convergeU.uSrcA.value.copy(tmp.cTip); P.convergeU.uSrcB.value.copy(tmp.bTip); P.convergeU.uTarget.value.copy(tmp.aim); P.convergeU.uOpacity.value = 0.75 * conv; P.converge.visible = conv > 0.003;
    P.burstU.uTarget.value.copy(tmp.floatP); P.burstU.uAge.value = wt - T.formed; P.burstU.uOpacity.value = 1.0; P.burst.visible = t >= T.formed;
    waves.update(t);

    // 12) 조명
    var cz = camera.position.z, lit = ss(T.reveal, T.reveal + 4, t);
    hemi.intensity = (0.3 + 0.12 * S.glow) * lit * (1 - 0.4 * over); moon.intensity = 0.42 * lit * (1 - 0.5 * over) + 0.2 * S.boost;
    tmp.col.set(PAL.cyan); if (t > T.float) tmp.col.lerp(WARM, sat(form + flt * 0.3));
    PL[0].color.setRGB(tmp.col.r, tmp.col.g, tmp.col.b); PL[0].position.copy(sw.position).addScaledVector(tmp.up, 0.5); PL[0].position.z += 0.5;
    PL[0].intensity = 0.3 * ss(T.gather, T.gather + 4, t) + 0.3 * seen + 0.4 * flt + 0.5 * Math.sin(PI * form) + 0.6 * hit(T.formed, 1.5, t) + 0.5 * Math.sin(PI * pulseF);
    PL[1].position.set(-4.5, 4, cz - 5); PL[2].position.set(4.5, 4.5, cz - 6.5); PL[1].intensity = PL[2].intensity = (0.5 + 0.7 * ss(T.walk, T.path + 4, t)) * (1 - 0.6 * ss(T.altar + 3, T.stop, t)) * lit * S.turq;
    PL[3].position.set(0, 3.4, 0); PL[3].color.set(PAL.turq).lerp(GOLDC, sat(S.sealGold * 0.7)); PL[3].intensity = 0.4 * ss(T.sealOn, T.sealOn + 3, t) * S.turq + 0.35 * S.brk + 0.25 * conv;
    PL[4].position.set(tmp.cCore.x, tmp.cCore.y, tmp.cCore.z + 16); PL[4].intensity = Math.min(3.4, 1.3 * redEnv);
    PL[5].position.set(tmp.bCore.x, tmp.bCore.y, tmp.bCore.z + 16); PL[5].intensity = Math.min(3.2, 1.2 * blueEnv);
    PL[6].position.copy(tmp.lp); PL[6].intensity = 1.0 * clash * (1 - dive) + 0.8 * hit(T.collide, 0.9, t);
    PL[7].position.set(0, 20, -19); PL[7].intensity = 2.4 * S.mech * S.turq + 1.5 * S.boost;
    AP.shared.uFogC.value.copy(FOG0).lerp(FOGR, sat(0.5 * redEnv) * 0.6).lerp(FOGB, sat(0.5 * blueEnv) * 0.42).multiplyScalar(0.6 + 0.4 * lit);
    handR.gem.emissiveIntensity = 0.5 + 1.5 * seen; handL.gem.emissiveIntensity = 0.6;

    // 13) 후처리
    var u = post.u;
    u.uExposure.value = exposure(t); u.uFade.value = ss(T.end - 0.75, T.end - 0.08, t); u.uTime.value = t; u.uVig.value = 0.82 - 0.2 * conv; u.uSat.value = 1.22;
    post.bloom.strength = bloomS(t);
    var fR = 0.2 * hit(T.crimson, 2.6, t) + 0.16 * hit(T.crimsonPulse, 2.8, t), fB = 0.14 * hit(T.blue + 0.6, 2.6, t), fW = 0.2 * hit(T.collide, 2.4, t) + 0.16 * hit(T.release, 2.8, t), fG = 0.14 * hit(T.formed, 2.4, t) + 0.1 * hit(T.pulse + 0.25, 3.0, t);
    u.uFlash.value.set(fR + 0.55 * fB + fW + fG, 0.14 * fR + 0.8 * fB + 0.94 * fW + 0.86 * fG, 0.2 * fR + fB + 0.9 * fW + 0.6 * fG);
    u.uTint.value.set(1 + 0.22 * over, 1 - 0.2 * over, 1 - 0.2 * over);
    var ev = [[T.crimson, -5.4, 1.2, 0, 1], [T.crimsonPulse, CP.x, 44, CP.z, 1.3], [T.blue + 0.6, 5.4, 1.2, 0, 0.8], [T.collide, CLASH.x, CLASH.y, CLASH.z, 1.3], [T.release, tmp.aim.x, tmp.aim.y, tmp.aim.z, 1.1], [T.formed, tmp.aim.x, tmp.aim.y, tmp.aim.z, 1.1], [T.pulse + 0.25, tmp.aim.x, tmp.aim.y, tmp.aim.z, 0.7]];
    u.uShockS.value = 0;
    for (i = ev.length - 1; i >= 0; i--) { var sd = t - ev[i][0]; if (sd > 0 && sd < 3.2) { if (project(tmp.p.set(ev[i][1], ev[i][2], ev[i][3]), u.uShockC.value)) { u.uShockR.value = sd * 0.62; u.uShockS.value = Math.exp(-sd * 1.25) * ev[i][4]; } break; } }
    if (riftP > 0.003 && project(tmp.lp, u.uLensC.value)) {
      tmp.p.copy(tmp.lp).addScaledVector(tmp.p2.set(0, 1, 0).applyQuaternion(camera.quaternion), rift.group.scale.x); project(tmp.p, tmp.v2);
      u.uLensR.value = Math.max(0.02, Math.abs(tmp.v2.y - u.uLensC.value.y)); u.uLensS.value = (dive < 0.5 ? 0.5 : 0.12) * riftP;
    } else u.uLensS.value = 0;

    // 14) 화면 글자
    var showTitle = t >= T.title && t < T.end - 0.5;
    if (el.title && el.title.classList.contains('on') !== showTitle) el.title.classList.toggle('on', showTitle);
    var showCredit = !!(audio && audio.usingTrack()) && t > 2.5 && t < 9.5;
    if (el.credit && el.credit.classList.contains('on') !== showCredit) el.credit.classList.toggle('on', showCredit);

    post.render();
    lastT = t;
  }

  // ---- 크기 · 화질 --------------------------------------------------
  function resize() {
    var w = el.canvas.clientWidth, h = el.canvas.clientHeight; if (!w || !h) return false;
    var pr = Math.min(global.devicePixelRatio || 1, AP.q.pr);
    if (resize.w === w && resize.h === h && resize.pr === pr) return true;
    resize.w = w; resize.h = h; resize.pr = pr;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false); post.setSize(w, h, pr);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    return true;
  }
  function setQuality(name) {
    if (!AP.QUALITY[name]) return;
    quality = name; AP.q = AP.QUALITY[name];
    parts.list.forEach(function (p) { p.geometry.setDrawRange(0, Math.min(p.geometry.attributes.position.count, Math.floor(p.userData.full * AP.q.part))); });
    bolts.group.visible = true; crimson.frag.count = Math.floor(crimson.fragN * AP.q.detail); blue.frag.count = Math.floor(blue.fragN * (AP.q.detail > 0.6 ? 1 : 0.67) / 3) * 3;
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
    showPlaying(); frameTimes = []; lastFrameAt = 0;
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
    el.title.classList.remove('on'); if (el.credit) el.credit.classList.remove('on'); el.bars.classList.remove('on'); if (el.skip) el.skip.style.display = 'none';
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
    if (el.dbg && Q.debug) el.dbg.textContent = t.toFixed(2) + 's  ' + quality + '  ' + (API.avgMs || 0).toFixed(1) + 'ms  calls ' + renderer.info.render.calls + '  tris ' + renderer.info.render.triangles;
  }
  function onKey(e) { if (e.key === 'Escape' && mode === 'playing') finish(); }
  function onMsg(e) { if (e.source === global.parent && e.data && e.data.sv === 'play') play(); }
  function onHide() { if (document.hidden && mode === 'playing') finish(); }           // 탭이 가려지면 rAF 가 멈추므로 바로 끝낸다
  function dispose() {
    if (disposed) return; disposed = true;
    cancelAnimationFrame(raf);
    global.removeEventListener('keydown', onKey); global.removeEventListener('message', onMsg); document.removeEventListener('visibilitychange', onHide); global.removeEventListener('pagehide', dispose);
    if (audio) { audio.stop(); audio.buffer = null; }
    scene.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { if (m.map) m.map.dispose(); m.dispose(); });
    });
    for (var k in AP.textures) { var x = AP.textures[k]; if (x && x.dispose) x.dispose(); else if (x && x.map) { x.map.dispose(); x.normalMap.dispose(); x.roughnessMap.dispose(); } }
    AP.textures = {};
    envMap.dispose(); post.dispose(); renderer.dispose();
  }
  global.addEventListener('keydown', onKey); document.addEventListener('visibilitychange', onHide); global.addEventListener('pagehide', dispose);
  if (el.start) el.start.addEventListener('click', play);
  if (el.replay) el.replay.addEventListener('click', play);
  if (el.skip) el.skip.addEventListener('click', finish);
  document.querySelectorAll('[data-q]').forEach(function (b) { b.addEventListener('click', function () { var v = b.getAttribute('data-q'); autoQ = v === 'auto'; setQuality(autoQ ? 'high' : v); }); });

  var API = global.ApostolosCinematic = {
    TOTAL: T.end, T: T, scene: scene, camera: camera, renderer: renderer, sword: sword, oldSword: oldSword, hands: handR, sanctuary: sanct, crimson: crimson, blue: blue, post: post, parts: parts, audio: audio, renderAt: renderAt, avgMs: 0,
    play: play, seek: seek, finish: finish, dispose: dispose, quality: function (q) { if (q) { autoQ = false; setQuality(q); } return quality; },
    mode: function () { return mode; },
    stats: function () { var i = renderer.info; return { t: lastT, calls: i.render.calls, triangles: i.render.triangles, points: i.render.points, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs ? i.programs.length : 0, quality: quality, w: el.canvas.width, h: el.canvas.height }; },
    bench: function (t0, t1, n) {                    // GPU 완료까지 기다린 프레임 시간 (ms)
      n = n || 30; var gl = renderer.getContext(), px = new Uint8Array(4), ts = [];
      for (var i = 0; i < n; i++) { var a = performance.now(); renderAt(t0 + (t1 - t0) * i / Math.max(1, n - 1)); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ts.push(performance.now() - a); }
      ts.sort(function (a, b) { return a - b; });
      return { avg: +(ts.reduce(function (a, b) { return a + b; }, 0) / n).toFixed(2), p95: +ts[Math.max(0, Math.floor(n * 0.95) - 1)].toFixed(2), max: +ts[n - 1].toFixed(2) };
    }
  };

  // 셰이더를 미리 컴파일하고 주요 장면을 한 번씩 그려 둔다 (시작 화면 뒤에서 · 재생 중 끊김 방지)
  setQuality(quality);
  try { resize(); [6, 18, 32, 38, 46.6, 54, 59, 65, 70, 75.6, 79, 83, 86.5, 88.2, 0].forEach(renderAt); } catch (e) { console.error('[apostolos] warmup', e); if (el.note) el.note.textContent = '준비 중 오류: ' + e.message; }
  post.u.uFade.value = 1; post.render();
  function ready() {
    if (Q.t !== undefined) seek(+Q.t);
    if (Q.embed) { document.documentElement.classList.add('embed'); global.addEventListener('message', onMsg); tellHost('ready'); }
    else if (el.start) { el.start.disabled = false; el.start.textContent = '시작'; }
  }
  // 음원 파일이 있으면 불러와 분석한 뒤에 준비 완료를 알린다 (없으면 곧바로)
  if (audio) {
    var waited = false, go = function () { if (!waited) { waited = true; ready(); } };
    audio.loadTrack().then(function (info) {
      if (el.note) el.note.textContent = info && info.usable
        ? '음악: ' + AP.Audio.TRACK.artist + ' - ' + AP.Audio.TRACK.title + ' · ' + info.bpm + ' BPM · 시작 위치 ' + info.offset + '초 · 맞물린 전환 ' + info.matched.length + '곳'
        : '음원 파일(audio/something-different.mp3)이 없어 합성 음악으로 재생합니다.';
      if (Q.debug && info) console.log('[apostolos] track analysis', info);
      go();
    }).catch(go);
    setTimeout(go, 6000);
  } else ready();
  raf = requestAnimationFrame(loop);
})(window);
