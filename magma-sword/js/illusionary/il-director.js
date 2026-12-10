/*
 * il-director.js — IllusionaryCinematic (타임라인 · 조명 · 후처리 값 · 호스트 연동)
 * ------------------------------------------------------------------
 * 한 프레임 = renderAt(t). 모든 모듈이 같은 t 를 받아 움직이므로 어느 시점이든 바로 그릴 수 있다 (결정적).
 *   URL: ?embed=1 (강화검 뷰어의 iframe 안)  ?t=70 (그 시점의 정지 화면)  ?q=high|medium|low  ?mute=1  ?debug=1
 *   호스트 약속(+20 · +21 · +22 컷신과 같다): 준비되면 { sv: 'ready' } → 부모가 { sv: 'play' } → 끝나거나 건너뛰면 { sv: 'done' }
 *   Esc: 건너뛰기. 건너뛰어도 부모가 +23 검을 지급하고 원래 화면으로 돌아간다.
 *
 *   0 THE FIRST STAR · 12 SUNKEN RUINS · 20 FORGOTTEN FOREST · 28 LOST CITY · 36 DIGITAL VOID · 44 THE DIGITAL DREAM ·
 *   60 REALITY BREAK (76.4 정지) · 78 THE UNKNOWN · 98 RECONSTRUCTION · 113 ILLUSIONARY · 120 끝
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, IL = global.IL, T = IL.T, ss = IL.ss, sat = IL.sat, pulse = IL.pulse, hit = IL.hit, col = IL.col, V3 = THREE.Vector3, PI = Math.PI, SH = IL.shared;

  var Q = {}; location.search.slice(1).split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) Q[p[0]] = p[1] === undefined ? '1' : decodeURIComponent(p[1]); });
  var el = { canvas: document.getElementById('il'), gate: document.getElementById('gate'), end: document.getElementById('end'), bars: document.getElementById('bars'), title: document.getElementById('title'),
    start: document.getElementById('start'), replay: document.getElementById('replay'), skip: document.getElementById('skip'), dbg: document.getElementById('dbg'), note: document.getElementById('note') };
  var quality = IL.QUALITY[Q.q] ? Q.q : (global.PERF && global.PERF.low ? 'low' : 'high'), autoQ = !IL.QUALITY[Q.q];
  var BUILD = IL.q = IL.QUALITY[quality];                      // 입자 · 풀의 수는 처음 화질로 만들고, 낮출 때는 그리는 수만 줄인다

  // ---- 렌더러 · 씬 · 카메라 ----------------------------------------
  var renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, IL.q.pr));
  renderer.toneMapping = THREE.NoToneMapping;                  // 톤매핑 · 감마는 후처리 마지막 단계에서
  renderer.info.autoReset = false;                             // 후처리 패스까지 합친 한 프레임의 통계를 본다
  var scene = new THREE.Scene(); scene.background = new THREE.Color(0x000000);
  scene.fog = new THREE.FogExp2(0x000000, 0); scene.fog.color = SH.uFogC.value;          // 기본 재질과 직접 쓴 셰이더가 같은 안개를 쓴다
  var camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 6000); scene.add(camera);

  var envMap = (function () {          // 금속 반사용 환경맵: 검은 공간에 흰 판과 파란 판
    var pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 8), new THREE.MeshBasicMaterial({ color: 0x01030a, side: THREE.BackSide })));
    [[0.8, 0.86, 1.0, 0, 9, 3, 8, 6], [0.06, 0.24, 1.1, -9, 2, -3, 5, 9], [0.04, 0.14, 0.7, 9, 2, -3, 5, 9], [0.6, 0.66, 0.8, 2, 3, 10, 3, 5], [0.04, 0.1, 0.5, -3, -6, -6, 6, 4], [0.5, 0.56, 0.7, 0, 6, -9, 4, 3]].forEach(function (p) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(p[6], p[7]), new THREE.MeshBasicMaterial({ color: new THREE.Color(p[0], p[1], p[2]), side: THREE.DoubleSide }));
      m.position.set(p[3], p[4], p[5]); m.lookAt(0, 0, 0); s.add(m);
    });
    var t = pm.fromScene(s, 0.03).texture; pm.dispose();
    s.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    return t;
  })();

  // 조명: 수가 바뀌면 셰이더를 다시 엮어야 하므로, 같은 등을 세계마다 색 · 자리만 바꿔 쓴다
  var rig = { hemi: new THREE.HemisphereLight(0xffffff, 0x000000, 0), dir: new THREE.DirectionalLight(0xffffff, 0), pl: [] };
  scene.add(rig.hemi, rig.dir, rig.dir.target);
  for (var li = 0; li < 3; li++) { var pl = new THREE.PointLight(0xffffff, 0, 60, 1.6); scene.add(pl); rig.pl.push(pl); }

  // ---- 모듈 조립 ---------------------------------------------------
  var star = new IL.Star(); scene.add(star.mesh);
  var born = new IL.StarField(Math.floor(900 * IL.q.part), { seed: 3, size: 1.5, place: function (i, r, o) {          // 첫 별 둘레에서 태어나는 작은 별들 (가까운 것부터)
    var d = new V3(r() - 0.5, (r() - 0.5) * 0.7, (r() - 0.5) * 0.8).normalize(), k = Math.pow(r(), 0.7), rad = 5 + k * 36;
    o[0] = d.x * rad; o[1] = d.y * rad; o[2] = d.z * rad - 4; o[3] = 5.4 + k * 5.6 + r() * 0.5;
  } });
  scene.add(born.points);
  var ruins = new IL.Ruins(), forest = new IL.Forest(), city = new IL.City(), voidW = new IL.Void(envMap), unknown = new IL.Unknown(envMap), recon = new IL.Recon(), hand = new IL.Hand(envMap);
  var worlds = [null, ruins, forest, city, voidW, unknown];
  scene.add(ruins.group, forest.group, city.group, voidW.group, unknown.group, recon.group);
  camera.add(voidW.words); camera.add(hand.root);
  var sword = global.IllusionarySword.build({ envMap: envMap }); scene.add(sword.group); sword.group.visible = false;
  var swordGlow = IL.sprite(IL.glowTex(), col(IL.PAL.blue), 0, 1); scene.add(swordGlow);
  var post = new IL.Post(renderer, scene, camera);
  var audio = Q.mute ? null : new IL.Audio();

  // ---- 시간에 따른 값들 --------------------------------------------
  var starRay = IL.spline([[0, 0], [1.0, 0], [2.4, 0.03], [6, 0.55], [9, 0.8], [11.2, 1.0], [12, 1.5], [12.4, 1.5]]);
  var starCore = IL.spline([[0, 0], [1.0, 0], [1.6, 0.14], [6, 0.5], [11, 0.9], [12, 1.6], [12.4, 1.6]]);
  var uRay = IL.spline([[78, 0], [78.4, 0.05], [79.8, 0.9], [80.2, 1.0], [80.5, 1.5], [82, 1.0], [T.converge, 1.0], [T.recon - 0.4, 0.06], [T.recon, 0]]);
  var uCore = IL.spline([[78, 0.1], [79.8, 0.8], [T.converge, 0.9], [T.recon - 0.6, 0.45], [T.recon, 2.4], [T.recon + 0.5, 0]]);
  var swY = IL.spline([[T.recon, -0.55], [T.formed, -0.55], [T.formed + 1.8, -0.2], [200, -0.2]]);                    // 완성된 검이 떠오른다
  var swYaw = IL.spline([[T.recon, 0], [103, 5], [108, 14.6], [T.formed + 0.2, IL.cam.PHI_F + 2 * PI], [200, IL.cam.PHI_F + 2 * PI]]);
  function gripQ(bl, fg) {             // 손의 자세 = (검날이 향하는 쪽, 손가락이 뻗는 쪽)
    var y = new V3().fromArray(bl).normalize(), f = new V3().fromArray(fg); f.addScaledVector(y, -f.dot(y)).normalize();
    var z = f.multiplyScalar(-1), x = new V3().crossVectors(y, z);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  }
  var Q_OPEN = gripQ([-0.2, 0.9, -0.4], [-0.3, 0.2, -0.93]), Q_TOUCH = gripQ([0, 1, 0.05], [-0.92, -0.05, -0.38]), Q_FINAL = gripQ([0, 0.92, -0.4], [-0.95, -0.05, -0.3]);
  var P_IN = new V3(0.5, -0.72, -0.3), P_FINAL = new V3(0.02, -0.52, -0.98);
  var handQ = [[114.1, Q_OPEN], [115.0, Q_TOUCH], [200, Q_TOUCH]];
  var reach = IL.spline([[114.1, 0], [115.25, 1], [200, 1]]), handCurl = IL.spline([[114.1, 0.3], [115.0, 0.1], [T.grasp, 0.12], [T.grasp + 0.16, 0.96], [200, 0.96]]), handSpread = IL.spline([[114.1, 0.3], [115.1, 0.7], [T.grasp, 0.6], [T.grasp + 0.15, 0], [200, 0]]);
  var EXPO = [1.0, 1.2, 1.2, 1.5, 1.05, 1.0], BLOOM = [0.95, 0.42, 0.3, 0.8, 0.8, 0.85], SCAN = [0.1, 0.1, 0.08, 0.16, 0.2, 0.15], SATV = [1.1, 1.15, 0.95, 1.15, 1.15, 1.15];
  function bump(t0, rise, k, t) { return t < t0 ? ss(t0 - rise, t0, t) : Math.exp(-(t - t0) * k); }          // 차올랐다가 사그라든다

  var tmp = { p: new V3(), p2: new V3(), q: new THREE.Quaternion(), hp: new V3(), hq: new THREE.Quaternion(), eul: new THREE.Euler(), floatP: new V3(), floatQ: new THREE.Quaternion(), grip: new V3(), off: new V3(), inv: new THREE.Matrix4(), v2: new THREE.Vector2(), up: new V3(), c: new THREE.Color() };
  var S = { t: 0, wt: 0, lt: 0, camera: camera, rig: rig, aimY: 0, camYaw: 0 }, lastT = 0, lastW = -1;
  function project(v, out) { tmp.p2.copy(v).project(camera); out.set(tmp.p2.x * 0.5 + 0.5, tmp.p2.y * 0.5 + 0.5); return tmp.p2.z < 1; }

  function renderAt(t) {
    var i, frozen = t >= T.freeze && t < T.unknown, wt = frozen ? T.freeze : t;                                  // 붕괴의 끝에서 모든 움직임이 멈춘다
    renderer.info.reset();
    var w = t < T.w1 ? 0 : t < T.w2 ? 1 : t < T.w3 ? 2 : t < T.w4 ? 3 : t < T.unknown ? 4 : 5, w0 = [0, T.w1, T.w2, T.w3, T.w4, T.unknown][w];
    S.t = t; S.wt = wt; S.lt = t - w0;
    var fin = t >= T.title, form = sat((t - (T.recon + 1.4)) / (T.formed - (T.recon + 1.4))), formed = t >= T.formed;

    // 1) 보이는 세계 · 안개 · 카메라의 깊이 범위
    for (i = 1; i < worlds.length; i++) worlds[i].group.visible = i === w;
    born.points.visible = w === 0; voidW.words.visible = w === 4;
    var wd = worlds[w];
    SH.uFogC.value.copy(wd ? col(wd.fog[0]) : tmp.c.setRGB(0, 0, 0)); scene.fog.density = SH.uFogD.value = wd ? wd.fog[1] : 0;
    scene.background.copy(SH.uFogC.value);
    if (w !== lastW) { camera.near = w === 5 ? 0.05 : 0.3; camera.far = w === 5 ? 3000 : 6000; camera.updateProjectionMatrix(); lastW = w; }

    // 2) 검이 떠 있는 자리
    tmp.floatP.set(0, swY(t) + (formed ? 0.02 * Math.sin(t * 1.4) : 0), 0);
    tmp.eul.set(0, swYaw(t), 0); tmp.floatQ.setFromEuler(tmp.eul);
    S.aimY = tmp.floatP.y + 0.5 - 0.3 * ss(T.final + 0.2, T.grasp - 0.3, t);                             // 다가가면서 시선이 손잡이 쪽으로 내려간다

    // 3) 카메라
    IL.cam.apply(camera, t, S);
    SH.uScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * PI / 360));

    // 4) 세계
    rig.hemi.intensity = 0; rig.dir.intensity = 0; rig.pl[0].intensity = rig.pl[1].intensity = rig.pl[2].intensity = 0;
    if (wd) wd.update(S);

    // 5) 별: 처음의 별 · 미지의 별 · 마지막에 검 뒤에서 타오르는 별
    if (w === 0) { var pu = t > 4.5 ? 1 + 0.13 * Math.sin(t * 4.4) * ss(4.5, 6, t) : 1; star.set(44, starRay(t) * pu, starCore(t) * (0.9 + 0.1 * pu), ss(T.born, T.born + 0.6, t), t * 0.12); born.u.uNow.value = t; born.u.uTime.value = t; born.u.uOpacity.value = 1; }
    else if (w === 5 && fin) star.set(30, 1.0 + 0.06 * Math.sin(t * 5), 0.5, 0.85, t * 0.1);
    else if (w === 5 && t < T.recon + 0.5) star.set(64, uRay(t) * (1 + 0.06 * Math.sin(t * 3.7)), uCore(t), pulse(T.unknown, T.unknown + 0.6, T.recon + 0.2, T.recon + 0.5, t), t * 0.08);
    else star.set(1, 0, 0, 0, 0);
    star.mesh.position.set(0, 0, 0); star.mesh.quaternion.copy(camera.quaternion);

    // 6) 손 · 검
    var sw = sword.group, power = 0;
    if (w === 5 && t > T.recon + 0.3) {
      var hv = t >= 114.1 ? 1 : 0;
      if (fin) { tmp.hp.copy(P_FINAL); tmp.hp.y += 0.004 * Math.sin(t * 2.2); tmp.hq.copy(Q_FINAL); hand.set({ pos: tmp.hp, quat: tmp.hq, curl: 0.96, thumb: 1, spread: 0, vis: 1 }); }
      else if (hv) {              // 떠 있는 검의 손잡이로 손을 뻗는다: 세계 좌표의 목표를 카메라 기준으로 옮긴다
        IL.sampleQ(handQ, t, tmp.hq);
        tmp.grip.set(0, sword.GRIP_Y, 0).applyQuaternion(tmp.floatQ).add(tmp.floatP);
        tmp.inv.copy(camera.matrixWorld).invert(); tmp.p.copy(tmp.grip).applyMatrix4(tmp.inv);
        tmp.off.copy(hand.anchor.position).applyQuaternion(tmp.hq); tmp.p.sub(tmp.off); tmp.p.x += 0.03 * (1 - ss(T.grasp, T.grasp + 0.15, t)); tmp.p.z += 0.02;
        var rc = reach(t); rc = rc * rc * (3 - 2 * rc); tmp.hp.lerpVectors(P_IN, tmp.p, rc);
        hand.set({ pos: tmp.hp, quat: tmp.hq, curl: handCurl(t), thumb: sat(handCurl(t) * 1.1), spread: handSpread(t), vis: 1 });
      } else hand.set({ vis: 0 });
      camera.updateMatrixWorld(true);
      if (fin) { hand.anchor.getWorldPosition(tmp.p); hand.anchor.getWorldQuaternion(tmp.q); tmp.off.set(0, sword.GRIP_Y, 0).applyQuaternion(tmp.q); sw.position.copy(tmp.p).sub(tmp.off); sw.quaternion.copy(tmp.q); }
      else { sw.position.copy(tmp.floatP); sw.quaternion.copy(tmp.floatQ); }
      sw.visible = form > 0.02;
      power = 0.55 * ss(0.3, 1, form) + 0.45 * ss(T.formed - 0.4, T.formed + 0.4, t) + 0.5 * hit(T.formed, 2, t) + 0.6 * hit(T.grasp, 3, t) + (fin ? 0.15 * Math.sin(t * 6) : 0);
      sword.set({ form: form, power: Math.min(1.6, power), glitch: 0.3 + 0.7 * (1 - form) + 0.8 * hit(T.grasp, 4, t) + 0.5 * hit(T.title, 3, t), core: ss(0.5, 0.9, form) * (0.8 + 0.2 * Math.sin(t * 2.6)) + 0.6 * hit(T.formed, 1.6, t) });
      sword.update(t); sw.updateMatrixWorld(true);
      recon.group.visible = true; recon.update(S, sw, fin);
      tmp.up.set(0, 1, 0).applyQuaternion(sw.quaternion);
      swordGlow.position.copy(sw.position).addScaledVector(tmp.up, 0.5); swordGlow.scale.setScalar(2.4 + 1.2 * hit(T.formed, 2, t));
      swordGlow.material.opacity = (0.1 * ss(0.1, 0.9, form) + 0.2 * hit(T.formed, 1.5, t) + 0.25 * hit(T.grasp, 3, t)) * (fin ? 0.3 : 1 - 0.6 * ss(T.final + 0.2, T.final + 1.6, t)); swordGlow.visible = true;
      // 검을 비추는 빛: 카메라 왼쪽 위의 흰 빛 + 검 앞의 파란 빛 + 쥐는 순간의 섬광
      rig.dir.position.copy(camera.position).add(tmp.p.set(-2.5, 3, 0.5).applyQuaternion(camera.quaternion)); rig.dir.target.position.copy(sw.position).addScaledVector(tmp.up, 0.5);
      rig.pl[1].color.copy(col(IL.PAL.blue)); rig.pl[1].position.copy(sw.position).addScaledVector(tmp.up, 0.6).add(tmp.p.set(0, 0, 0.9).applyQuaternion(camera.quaternion)); rig.pl[1].intensity = 1.2 + 2.2 * power; rig.pl[1].distance = 9;
      rig.pl[2].color.copy(col(0xffffff)); rig.pl[2].position.copy(camera.position).add(tmp.p.set(1.1, 0.8, 0.3).applyQuaternion(camera.quaternion));          // 정면에서 비추면 납작한 칼날 토막이 통째로 하얗게 탄다 → 비껴서 비춘다
      rig.pl[2].intensity = 0.7 * ss(0.5, 1, form) + 2.4 * hit(T.grasp, 3, t) + (fin ? 0.9 : 0); rig.pl[2].distance = 14;
    } else { sw.visible = false; recon.group.visible = false; swordGlow.visible = false; hand.set({ vis: 0 }); }

    // 7) 후처리
    var u = post.u, brk = w === 4 ? ss(T.crack, T.freeze, wt) : 0, words = 0, q20 = IL.hash(Math.floor(wt * 3.3)), q30 = IL.hash(Math.floor(wt * 4.7) + 9);
    for (i = 0; i < IL.WORDS.length; i++) words += pulse(IL.WORDS[i][0], IL.WORDS[i][0] + 0.03, IL.WORDS[i][0] + 0.3, IL.WORDS[i][0] + 0.62, t);
    var stat = pulse(T.noise, T.noise + 0.07, T.title - 0.08, T.title + 0.07, t);
    u.uTime.value = wt; u.uTaps.value = IL.q.taps;
    u.uExposure.value = EXPO[w] * (w === 2 ? 1 + 0.5 * ss(6.6, 8, S.lt) : 1);
    post.bloom.strength = BLOOM[w] + 0.3 * hit(T.formed, 2, t) - (w === 5 ? 0.25 * ss(T.final, T.final + 1.5, t) + (fin ? 0.15 : 0) : 0);
    u.uScan.value = SCAN[w] + 0.1 * brk; u.uSat.value = frozen ? 0.2 : SATV[w]; u.uVig.value = 0.85; u.uNoise.value = 0.01 + 0.07 * brk + 0.05 * words;
    u.uTint.value.set(w === 1 ? 0.86 : 1, 1, w === 1 ? 1.14 : 1);
    var fW = 2.4 * bump(T.w1, 0.6, 3.6, t) + 1.7 * bump(T.w3, 0.55, 4.2, t) + 0.35 * hit(T.dream, 4, t) + 0.6 * hit(T.surge, 4, t) + 1.5 * bump(T.recon, 0.4, 4.5, t) + 2.6 * hit(T.flash2, 7, t) + 0.7 * hit(T.title, 5, t) + 0.5 * hit(T.shatter, 5, t);
    var fB = 0.5 * hit(T.w4, 4, t) + 0.8 * hit(T.formed, 3, t) + 1.3 * hit(T.flash2, 2.3, t) + 0.3 * hit(T.w2, 6, t);
    u.uFlash.value.set(fW + 0.12 * fB, fW + 0.4 * fB, fW + fB);
    u.uFade.value = Math.max(pulse(T.black - 0.25, T.black, T.unknown, T.unknown + 0.9, t), ss(T.end - 0.1, T.end - 0.02, t), 1 - ss(0, 0.3, t));
    u.uGlitch.value = Math.min(1, 0.9 * bump(T.w2, 0.14, 6, t) + pulse(T.w4 - 0.32, T.w4, T.w4 + 0.05, T.w4 + 0.45, t) + 0.5 * hit(T.dream, 5, t) + 0.14 * words
      + brk * (0.12 + 0.5 * (q20 > 0.55 ? 1 : 0)) + 0.5 * hit(T.recon, 5, t) + (w === 5 && !formed && t > T.recon ? 0.16 * (1 - form) * (q20 > 0.7 ? 1 : 0) : 0) + 0.3 * hit(T.grasp, 6, t) + 0.9 * stat + 0.35 * hit(T.title, 4, t));
    u.uPixel.value = Math.min(1, 0.8 * pulse(T.w4 - 0.22, T.w4, T.w4, T.w4 + 0.3, t) + (w === 4 ? 0.55 * ss(T.shatter - 2, T.freeze, wt) * (q30 > 0.55 ? 1 : 0) : 0) + 0.85 * pulse(T.noise - 0.04, T.noise + 0.06, T.title - 0.2, T.title, t));
    u.uSlice.value = w === 4 ? ss(T.crack + 3, T.freeze - 2, wt) * (0.55 + 0.45 * Math.sin(wt * 9)) : 0;
    u.uSplit.value = (w === 4 ? 0.22 : 0.06) + 1.0 * hit(T.w2, 5, t) + 1.2 * hit(T.w4, 4, t) + 0.6 * words + 0.9 * brk + 0.6 * hit(T.surge, 3, t) + 0.5 * hit(T.formed, 3, t) + 1.0 * hit(T.flash2, 3, t) + 0.5 * hit(T.title, 3, t);
    u.uChroma.value = [0.3, 0.3, 0.12, 0.45, 0.3, 0.25][w] + 0.6 * brk;
    u.uStatic.value = Math.min(1, stat + 0.3 * pulse(T.w4 - 0.1, T.w4, T.w4, T.w4 + 0.14, t));
    u.uInvert.value = (w === 4 && wt > T.shatter && IL.hash(Math.floor(wt * 6.1) + 3) > 0.92) ? 1 : 0;
    u.uBlur.value.set(0.16 * pulse(T.w2 - 0.6, T.w2, T.w2, T.w2 + 0.6, t), 0);                              // Whip Pan
    u.uZoom.value = 0.05 * ss(9, 12, t) * (w === 0 ? 1 : 0) + (w === 1 ? 0.014 + 0.016 * pulse(2.6, 3.4, 4.2, 5, S.lt) + 0.05 * ss(7.2, 8, S.lt) : 0) + (w === 2 ? 0.016 + 0.07 * ss(6.4, 8, S.lt) : 0) + (w === 3 ? 0.022 + 0.03 * pulse(0, 0.3, 2, 2.8, S.lt) + 0.07 * ss(7, 8, S.lt) : 0)
      + (w === 4 ? 0.07 * (1 - ss(T.dream - 2.5, T.dream, t)) + 0.012 * words + 0.08 * brk : 0)
      + (w === 5 ? 0.14 * hit(T.surge, 1.6, t) + 0.1 * pulse(T.converge, T.recon - 0.1, T.recon, T.recon + 0.4, t) + 0.08 * pulse(T.final, T.final + 0.6, T.grasp - 0.1, T.grasp + 0.2, t) + 0.06 * hit(T.flash2, 4, t) : 0);
    if (!((w === 0 || (w === 5 && t < T.recon + 0.5)) && project(tmp.p.set(0, 0, 0), u.uZoomC.value))) u.uZoomC.value.set(0.5, 0.5);          // 별이 있으면 별에서 번져 나온다

    // 8) 화면 글자
    var showTitle = t >= T.title && t < T.end - 0.1;
    if (el.title && el.title.classList.contains('on') !== showTitle) el.title.classList.toggle('on', showTitle);

    post.render();
    lastT = t;
  }

  // ---- 크기 · 화질 --------------------------------------------------
  function resize() {
    var w = el.canvas.clientWidth, h = el.canvas.clientHeight; if (!w || !h) return false;
    var pr = Math.min(global.devicePixelRatio || 1, IL.q.pr);
    if (resize.w === w && resize.h === h && resize.pr === pr) return true;
    resize.w = w; resize.h = h; resize.pr = pr;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false); post.setSize(w, h, pr);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    return true;
  }
  function setQuality(name) {
    if (!IL.QUALITY[name]) return;
    quality = name; IL.q = IL.QUALITY[name];
    var kp = Math.min(1, IL.q.part / BUILD.part), kd = Math.min(1, IL.q.detail / BUILD.detail);
    scene.traverse(function (o) { if (o.isPoints && o.userData.full) o.geometry.setDrawRange(0, Math.floor(o.userData.full * kp)); });
    forest.grass.geometry.instanceCount = Math.floor(forest.grass.userData.full * kd);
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
      if (withSound) { try { audio.start(); } catch (e) { console.error(e); } }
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
    if (el.dbg && Q.debug) el.dbg.textContent = t.toFixed(2) + 's  ' + quality + '  ' + (API.avgMs || 0).toFixed(1) + 'ms  calls ' + renderer.info.render.calls + '  tris ' + renderer.info.render.triangles;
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
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { if (m.map) m.map.dispose(); m.dispose(); });
    });
    for (var k in IL.textures) { var x = IL.textures[k]; if (x && x.dispose) x.dispose(); }
    IL.textures = {};
    envMap.dispose(); post.dispose(); renderer.dispose();
  }
  global.addEventListener('keydown', onKey); document.addEventListener('visibilitychange', onHide); global.addEventListener('pagehide', dispose);
  if (el.start) el.start.addEventListener('click', play);
  if (el.replay) el.replay.addEventListener('click', play);
  if (el.skip) el.skip.addEventListener('click', finish);
  document.querySelectorAll('[data-q]').forEach(function (b) { b.addEventListener('click', function () { var v = b.getAttribute('data-q'); autoQ = v === 'auto'; setQuality(autoQ ? 'high' : v); }); });

  var API = global.IllusionaryCinematic = {
    TOTAL: T.end, T: T, scene: scene, camera: camera, renderer: renderer, sword: sword, hand: hand, worlds: worlds, star: star, recon: recon, post: post, audio: audio, renderAt: renderAt, avgMs: 0,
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
  try { resize(); [3, 9, 14, 18, 22, 26.5, 30, 34, 38, 47.1, 57.7, 64, 72, 79, 88, 96, 101, 108, 112, 115.4, 116.3, 118, 0].forEach(renderAt); } catch (e) { console.error('[illusionary] warmup', e); if (el.note) el.note.textContent = '준비 중 오류: ' + e.message; }
  post.u.uFade.value = 1; post.render();
  if (Q.t !== undefined) seek(+Q.t);
  if (Q.embed) { document.documentElement.classList.add('embed'); global.addEventListener('message', onMsg); tellHost('ready'); }
  else if (el.start) { el.start.disabled = false; el.start.textContent = '시작'; }
  raf = requestAnimationFrame(loop);
})(window);
