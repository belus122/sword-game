/*
 * ld-director.js — LucidCinematic (타임라인 · 플레이어 · 검 · 조명 · 후처리 값 · 화면 글자 · 호스트 연동)
 * ------------------------------------------------------------------
 * 한 프레임 = renderAt(t). 모든 모듈이 같은 t 를 받아 움직이므로 어느 시점이든 바로 그릴 수 있다 (결정적).
 *   URL: ?embed=1 (강화검 뷰어의 iframe 안)  ?t=120 (그 시점의 정지 화면)  ?q=high|medium|low  ?mute=1  ?debug=1
 *   호스트 약속(+20 ~ +23 컷신과 같다): 준비되면 { sv: 'ready' } → 부모가 { sv: 'play' } → 끝나거나 건너뛰면 { sv: 'done' }
 *   Esc: 건너뛰기. 건너뛰어도 부모가 +24 검을 지급하고 원래 화면으로 돌아간다.
 *
 *   0 INTRODUCTION · 30 EXPLORATION · 60 DISTORTION · 110 LUCIDITY · 160 THE GUARDIAN · 210 THE RELIC · 255 AWAKENING · 285 AFTERIMAGE · 300 끝
 *   장면별 내용은 각 파일이 맡는다: ld-way(30~110) · ld-lucid + ld-guardian(110~285) · ld-camera(카메라) · ld-audio(소리).
 *   이 파일의 GRADE 표가 장면별 색 보정 · 노출 · 블룸을 정한다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, IL = global.IL, LD = global.LD, T = LD.T, G = LD.G, ss = IL.ss, sat = IL.sat, pulse = IL.pulse, hit = IL.hit, col = IL.col, V3 = THREE.Vector3, PI = Math.PI, SH = IL.shared;

  var Q = {}; location.search.slice(1).split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) Q[p[0]] = p[1] === undefined ? '1' : decodeURIComponent(p[1]); });
  function $(id) { return document.getElementById(id); }
  var el = { canvas: $('ld'), gate: $('gate'), end: $('end'), bars: $('bars'), say: $('say'), l1: $('l1'), l2: $('l2'), fin: $('fin'), sig: $('sig'), cur: $('cur'), start: $('start'), replay: $('replay'), skip: $('skip'), dbg: $('dbg'), note: $('note') };
  var quality = LD.QUALITY[Q.q] ? Q.q : (global.PERF && global.PERF.low ? 'low' : 'high'), autoQ = !LD.QUALITY[Q.q];
  var BUILD = IL.q = LD.QUALITY[quality];

  // ---- 렌더러 · 씬 · 카메라 ----------------------------------------
  var renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, IL.q.pr));
  renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false;
  var scene = new THREE.Scene(); scene.background = new THREE.Color(0x000000);
  scene.fog = new THREE.FogExp2(0x000000, 0); scene.fog.color = SH.uFogC.value;
  var camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.2, 3000); scene.add(camera);
  var envMap = (function () {          // 금속 반사용 환경맵: 어두운 공간에 흰 판과 보라 · 분홍 · 파란 판
    var pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 8), new THREE.MeshBasicMaterial({ color: 0x05040f, side: THREE.BackSide })));
    [[0.5, 0.5, 0.6, 0, 9, 3, 8, 6], [0.28, 0.12, 0.6, -9, 2, -3, 5, 9], [0.5, 0.15, 0.36, 9, 2, -3, 5, 9], [0.32, 0.33, 0.45, 2, 3, 10, 3, 5], [0.07, 0.1, 0.36, -3, -6, -6, 6, 4], [0.28, 0.25, 0.42, 0, 6, -9, 4, 3]].forEach(function (p) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(p[6], p[7]), new THREE.MeshBasicMaterial({ color: new THREE.Color(p[0], p[1], p[2]), side: THREE.DoubleSide })); m.position.set(p[3], p[4], p[5]); m.lookAt(0, 0, 0); s.add(m); });
    var t = pm.fromScene(s, 0.03).texture; pm.dispose();
    s.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    return t;
  })();
  // 조명: 수가 바뀌면 셰이더를 다시 엮어야 하므로, 같은 등을 장면마다 색 · 자리만 바꿔 쓴다 (0 · 1: 장면의 빛, 2: 플레이어의 윤곽광)
  var rig = { hemi: new THREE.HemisphereLight(0xffffff, 0x000000, 0), dir: new THREE.DirectionalLight(0xffffff, 0), pl: [] };
  scene.add(rig.hemi, rig.dir, rig.dir.target);
  for (var li = 0; li < 3; li++) { var pl = new THREE.PointLight(0xffffff, 0, 60, 1.6); scene.add(pl); rig.pl.push(pl); }

  // ---- 모듈 조립 ---------------------------------------------------
  var way = new LD.Way(envMap), lucid = new LD.Lucid(), guardian = new LD.Guardian(envMap), player = new LD.Player(), arms = new LD.FPArms(player);
  camera.add(arms.group);
  scene.add(way.group, lucid.group, guardian.group, guardian.base, player.root);
  var sword = global.LucidSword.build({ envMap: envMap, scale: 1.08 }); scene.add(sword.group);
  var afterStar = new IL.Star(); afterStar.u.uBlue.value.copy(col(LD.PAL.lav, 2)); scene.add(afterStar.mesh);
  var post = new LD.Post(renderer, scene, camera);
  var audio = Q.mute ? null : new LD.Audio();

  // ---- 장면별 색 보정 (노출 · 블룸 · 채도 · 대비 · 색조 · 그림자의 색 · 색수차 · 그레인) ----
  var GRADE = LD.track([
    [0, { expo: 1, bloom: 0.5, sat: 1.05, con: 0.3, tr: 1, tg: 1, tb: 1, Lift: 0x000000, chroma: 0.1, grain: 0.055, vig: 0.7 }],
    [30, { expo: 1.3, bloom: 0.6, sat: 1.1, con: 0.4, tr: 1.0, tg: 0.98, tb: 1.08, Lift: 0x03020a, chroma: 0.14, grain: 0.05, vig: 0.8 }], [42.5, {}],
    [44.5, { expo: 1.35, bloom: 0.6, sat: 0.92, con: 0.45, tr: 0.95, tg: 0.98, tb: 1.1, Lift: 0x02030c }], [49.9, {}],
    [51.5, { expo: 1.15, bloom: 0.9, sat: 1.2, con: 0.5, tr: 1.12, tg: 0.95, tb: 0.9, Lift: 0x0a0100, chroma: 0.3 }], [56, {}],
    [60, { expo: 1.0, bloom: 0.52, sat: 1.22, con: 0.62, tr: 1, tg: 0.97, tb: 1.08, Lift: 0x020108, chroma: 0.1 }], [84.5, {}],
    [87.5, { expo: 1.45, bloom: 0.85, sat: 1.0, con: 0.5, tr: 0.96, tg: 0.96, tb: 1.1, Lift: 0x020208, chroma: 0.14 }], [98, {}],
    [100.5, { expo: 1.15, bloom: 0.95, sat: 1.15, con: 0.4, tr: 1.02, tg: 0.96, tb: 1.08, Lift: 0x06030f, chroma: 0.4 }], [109.99, {}],
    [110, { expo: 1.25, bloom: 0.8, sat: 1.2, con: 0.35, tr: 1.02, tg: 0.98, tb: 1.06, Lift: 0x040310, chroma: 0.12 }], [159.99, {}],
    [160, { expo: 1.15, bloom: 0.85, con: 0.45 }], [190, { bloom: 1.0 }], [210, {}],
    [216, { expo: 1.05, bloom: 0.7, sat: 1.0, con: 0.55, Lift: 0x020108 }], [235, {}], [250, { expo: 1.1, bloom: 0.85, sat: 1.15 }], [T.burst, {}],
    [T.burst + 0.4, { expo: 0.82, bloom: 0.8, sat: 1.25, con: 0.55, tr: 1.03, tg: 0.97, tb: 1.06, Lift: 0x070312, chroma: 0.35 }], [T.after - 0.01, {}],
    [T.after, { expo: 1, bloom: 0.9, sat: 1, con: 0.3, tr: 1, tg: 1, tb: 1, Lift: 0x010209, chroma: 0.1, grain: 0.06, vig: 1 }], [300, {}]
  ]);
  var C_RUNE = IL.spline([[T.runes, 0], [243, 0.62], [251, 1]]);
  function bump(t0, rise, k, t) { return t < t0 ? ss(t0 - rise, t0, t) : Math.exp(-(t - t0) * k); }
  var tmp = { p: new V3(), p2: new V3(), c: new THREE.Color(), grip: new V3() };
  var P = {}, S = { t: 0, wt: 0, pp: new V3(), ph: P, camera: camera, rig: rig, act: 0, boost: 0 }, lastT = 0, lastNF = '';
  function project(v, out) { tmp.p2.copy(v).project(camera); out.set(tmp.p2.x * 0.5 + 0.5, tmp.p2.y * 0.5 + 0.5); return tmp.p2.z < 1 && Math.abs(tmp.p2.x) < 1.6 && Math.abs(tmp.p2.y) < 1.6; }
  function setText(node, s) { if (node._s !== s) { node._s = s; node.textContent = s; } }
  function setOp(node, o) { o = o < 0.004 ? 0 : Math.round(o * 250) / 250; if (node._o !== o) { node._o = o; node.style.opacity = o; } }

  function renderAt(t) {
    var i, w = t < T.explore ? 0 : t < T.lucid ? 1 : t < T.after ? 2 : 3, frozen = t >= T.touch && t < T.burst, err = w === 1 ? LD.errAt(t) : 0;
    renderer.info.reset();
    // 흐르는 시간 te: 정적(260.4~262)에는 멈추고, 오류가 터질 때는 한 프레임씩 끊긴다
    var te = frozen ? T.touch : (err > 0.3 ? Math.floor(t * 8) / 8 : t);
    S.t = te; S.wt = te;

    // 1) 보이는 세계 · 카메라의 깊이 범위
    way.group.visible = w === 1; lucid.group.visible = guardian.group.visible = guardian.base.visible = w === 2;
    var close = w === 2 && ((t >= 219 && t < T.burst + 0.1) || (t >= T.sync && t < 276) || (t >= 279 && t < T.final)), fp = w === 1 && t >= T.run && t < LD.FP_END + 1.2, nf = w + (close ? 'c' : (fp ? 'f' : ''));
    if (nf !== lastNF) { camera.near = close || fp ? 0.06 : (w === 2 ? 0.6 : 0.2); camera.far = w === 2 ? 4200 : (fp ? 1600 : 3000); camera.updateProjectionMatrix(); lastNF = nf; }

    // 2) 플레이어의 자리 → 카메라
    LD.playerAt(te, P); S.pp.set(P.x, P.y, P.z);
    LD.cam.apply(camera, te, S);
    SH.uScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * PI / 360));

    // 3) 세계 (안개 · 조명도 여기서 정해진다)
    rig.hemi.intensity = 0; rig.dir.intensity = 0; rig.pl[0].intensity = rig.pl[1].intensity = rig.pl[2].intensity = 0;
    var awake = ss(T.burst, T.burst + 0.6, t), runes = C_RUNE(te), cs = LD.cam.state; S.close = close;
    if (w === 1) way.update(S);
    else if (w === 2) {
      guardian.update(S); S.act = guardian.A.act; S.boost = awake * (0.5 + 0.5 * ss(T.sync, T.final, t)); lucid.update(S);
      rig.dir.position.set(cs.f.x - 30, cs.f.y + 60, cs.f.z + 40); rig.dir.target.position.copy(cs.f);
      rig.pl[0].color.copy(col(0xc4b0ff)); rig.pl[0].position.set(0, G.H, 6); rig.pl[0].intensity = (2.6 * guardian.A.act + 1.5 * guardian.A.core) * (close && t < T.burst ? 0.12 : 1); rig.pl[0].distance = 240; if (close && t < T.burst) rig.dir.intensity *= 0.35;
      var back = 1 - ss(T.runes - 2, T.runes + 4, t);                                                    // 처음에는 검 뒤에서만 비춘다 (실루엣)
      rig.pl[1].color.copy(col(0xd2c2ff)); rig.pl[1].position.set(0.9 * (1 - back) - 1.2 * back, G.H + 0.8, back * -3.2 + (1 - back) * 2.2);
      rig.pl[1].intensity = t < T.reveal ? 0 : (0.3 * ss(T.reveal, 228, t) * back + (1 - back) * (0.22 + 0.5 * runes) + (close ? 0.9 : 2.2) * awake) * (frozen ? 0.4 : 1); rig.pl[1].distance = 16;
    } else { SH.uFogC.value.setRGB(0.0012, 0.0018, 0.008); SH.uFogD.value = 0; }
    scene.fog.density = SH.uFogD.value; scene.background.copy(SH.uFogC.value);

    // 4) 플레이어
    var pr = player.root, body = P.vis && (w === 1 || w === 2);
    pr.visible = body && !LD.cam.state.fp; P.time = te; arms.update(P, w === 1 ? LD.cam.state.arms : 0);
    if (body) {
      pr.position.copy(S.pp); pr.rotation.set(P.tumble, P.yaw, 0);
      P.target = tmp.grip.set(G.SWORD.x + 0.03, G.SWORD.y, G.SWORD.z + 0.06);
      P.wind = P.fall > 0 ? 1 : (t > T.stop && t < T.drop ? 0.32 + 0.06 * Math.sin(te * 1.3) : (t >= T.burst && w === 2 ? 0.55 + 0.45 * hit(T.burst, 0.4, t) : undefined));
      player.update(P);
      rig.pl[2].color.copy(col(w === 1 && t > 50 && t < 58 ? 0xff9a6a : 0xcbbcff)); rig.pl[2].position.set(S.pp.x - 1.2, S.pp.y + 2.4, S.pp.z + 1.6); rig.pl[2].intensity = (w === 1 && t > 85 ? 1.5 : 1.1) * (frozen ? 0.4 : 1); rig.pl[2].distance = 9;
    }

    // 5) 양날검: 핵이 열리면 어둠 속에 떠 있다 → 문양이 차례로 켜진다 → 각성
    var sw = sword.group; sw.visible = w === 2 && t >= 221.5;
    if (sw.visible) {
      sw.position.set(G.SWORD.x, G.SWORD.y + 0.02 * Math.sin(te * 1.1), G.SWORD.z); sw.rotation.set(0, t >= T.burst ? (te - T.burst) * 0.5 : 0, 0);
      sword.set({ runes: runes, core: ss(246, 252, te) * (frozen ? 0.5 : 1) + 0.5 * awake, power: 0.6 * ss(248, T.awaken, te) * (frozen ? 0.4 : 1) + 0.6 * awake + 0.4 * hit(T.burst, 1, t) });
      sword.update(te);
    }
    // 6) 잔상: 작은 별빛 하나
    if (w === 3) { afterStar.set(1.7, 0.2 + 0.03 * Math.sin(t * 2.1), 0.22, ss(285.5, 287.5, t) * (1 - ss(T.title + 0.4, T.signal + 0.4, t)), t * 0.05); afterStar.mesh.position.set(0, 1.35, 0); afterStar.mesh.quaternion.copy(camera.quaternion); }
    else afterStar.set(1, 0, 0, 0, 0);
    LD.syncLit(rig);

    // 7) 후처리
    var u = post.u, g = GRADE(t), q = IL.q, fall = w === 1 ? ss(T.drop, T.drop + 2, t) : 0, soft = 0, beat = 0, shock = 0;
    for (i = 0; i < LD.CUTS.length; i++) soft += pulse(LD.CUTS[i] - 0.1, LD.CUTS[i], LD.CUTS[i], LD.CUTS[i] + 0.3, t);
    for (i = 0; i < LD.BEATS.length; i++) beat += hit(LD.BEATS[i], 4, t);
    for (i = 0; i < LD.SHOCKS.length; i++) shock += hit(LD.SHOCKS[i], 2.2, t);
    u.uTime.value = t >= T.hold && t < T.wake ? T.hold : te; u.uNear.value = camera.near; u.uFar.value = camera.far;
    u.uTaps.value = q.dof; u.uRays.value = q.rays; u.uFocus.value = cs.focus; u.uAper.value = w === 0 || w === 3 ? 0 : cs.aper;
    u.uSoft.value = 0.007 * soft + 0.006 * pulse(T.lucid, T.lucid + 0.1, T.lucid + 0.5, T.lucid + 3, t);
    u.uExposure.value = g.expo * (frozen ? 0.5 : 1); post.bloom.strength = g.bloom + 0.3 * shock; u.uSat.value = frozen ? 0.3 : g.sat; u.uCon.value = g.con; u.uVig.value = g.vig; u.uGrain.value = g.grain; u.uChroma.value = g.chroma + 0.5 * shock + 0.3 * beat;
    u.uTint.value.set(g.tr, g.tg, g.tb); u.uLift.value.set(g.Lift.r, g.Lift.g, g.Lift.b);
    u.uIntro.value = w === 0 ? 1 : 0; u.uIntroT.value = t < T.hold ? t : T.hold + 0.6 * Math.max(0, t - T.wake); u.uIntroB.value = Math.pow(ss(T.wake, T.explore, t), 1.6) * 0.92;
    var wh = 1.5 * hit(T.explore, 1.1, t) + 0.5 * hit(T.distort, 5, t) + 3.2 * bump(T.lucid, 1.3, 1.2, t) + 0.3 * hit(T.guardian, 3, t) + 2.6 * hit(T.burst, 1.5, t) + 0.5 * shock + (w === 2 ? 3 * Math.pow(ss(283.2, 284.9, t), 2) : 0);
    var vi = 0.4 * hit(T.rift, 3, t) + 0.7 * hit(T.burst, 0.8, t) + 0.2 * beat, rd = 0.9 * hit(T.hell, 3.5, t);
    u.uFlash.value.set(wh + 0.55 * vi + rd, wh + 0.3 * vi + 0.12 * rd, wh + vi + 0.04 * rd);
    u.uFade.value = Math.max(1 - ss(0, 1.2, t), ss(T.signal - 0.1, T.end - 0.12, t) * (w === 3 ? 1 : 0));
    u.uHeat.value = w === 1 ? ss(50.3, 52, t) * (1 - 0.75 * ss(57, 61, t)) * (1 - ss(84, 86, t)) : 0;
    u.uGlitch.value = Math.min(1, 0.42 * err + 0.3 * hit(T.distort, 5, t) + 0.22 * beat + 0.6 * pulse(T.signal - 0.03, T.signal, T.signal + 0.1, T.signal + 0.16, t));
    u.uPixel.value = err > 0.6 && IL.hash(Math.floor(t * 6)) > 0.72 ? 0.35 : 0;
    u.uStatic.value = Math.min(1, 0.12 * err * (IL.hash(Math.floor(t * 12) + 5) > 0.7 ? 1 : 0) + 0.85 * pulse(T.signal - 0.02, T.signal, T.signal + 0.08, T.signal + 0.14, t));
    u.uBlur.value.set(0.12 * pulse(59.7, 60, 60, 60.35, t), 0);
    u.uZoom.value = (w === 1 ? 0.008 * ss(56, 60, t) * (1 - ss(85, 87, t)) + 0.035 * fall + 0.09 * ss(104, 110, t) : 0) + (w === 2 ? 0.1 * hit(T.burst, 1.3, t) + 0.07 * ss(282.6, 285, t) + 0.03 * hit(T.lucid, 1, t) : 0);
    var ray = 0, rc = u.uRayC.value; u.uZoomC.value.set(0.5, 0.5);
    if (w === 1 && t > 89) { ray = t < T.drop ? 0.5 * ss(89.5, 97.5, t) : 0.4; if (!project(t < T.drop ? tmp.p.set(0, -40, -1300) : tmp.p.set(S.pp.x, -430, S.pp.z - 24), rc)) ray = 0; }
    else if (w === 2 && t > 160) { ray = (0.35 * sat(guardian.A.act) + 0.4 * awake) * (close ? 0.25 : 1); if (!project(tmp.p.copy(G.SWORD), rc)) ray = 0; else if (t >= T.burst) u.uZoomC.value.copy(rc); }
    u.uRay.value = ray;

    // 8) 화면 글자
    var a1 = 0, a2 = 0, s1 = '', s2 = '', echo = false;
    for (i = 0; i < LD.SAY.length; i++) { var sy = LD.SAY[i], fd = i < 5 ? 0.9 : 0.6; if (t >= sy[0] - 0.05 && t <= sy[1] + 0.05) { a1 = pulse(sy[0], sy[0] + fd, sy[1] - fd, sy[1], t); s1 = sy[2][0][0]; if (sy[2][1]) { s2 = sy[2][1][0]; a2 = pulse(sy[0] + sy[2][1][1], sy[0] + sy[2][1][1] + fd, sy[1] - fd, sy[1], t); echo = true; } } }
    if (s1) setText(el.l1, s1); setText(el.l2, s2); setOp(el.l1, a1); setOp(el.l2, a2);
    if (el.l2.classList.contains('echo') !== echo) el.l2.classList.toggle('echo', echo);
    setOp(el.fin, pulse(T.title, T.title + 0.4, T.signal + 0.15, T.end - 0.2, t)); setOp(el.sig, ss(T.signal, T.signal + 0.1, t)); setOp(el.cur, Math.floor(t * 6) % 2);
    var bars = t >= T.explore - 0.4 && t < T.after; if (el.bars.classList.contains('on') !== bars) el.bars.classList.toggle('on', bars);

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
    if (!LD.QUALITY[name]) return;
    quality = name; IL.q = LD.QUALITY[name];
    var kp = Math.min(1, IL.q.part / BUILD.part);
    scene.traverse(function (o) { if (o.isPoints && o.userData.full) o.geometry.setDrawRange(0, Math.floor(o.userData.full * kp)); });
    resize();
    document.querySelectorAll('[data-q]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-q') === (autoQ ? 'auto' : name)); });
  }
  var frameTimes = [], lastFrameAt = 0;
  function adapt(now) {            // 프레임이 밀리면 화질을 한 단계 낮춘다 (자동일 때만)
    if (lastFrameAt && now - lastFrameAt < 250) frameTimes.push(now - lastFrameAt);
    lastFrameAt = now;
    if (frameTimes.length < 75) return;
    var avg = frameTimes.reduce(function (a, b) { return a + b; }, 0) / frameTimes.length; frameTimes = [];
    API.avgMs = avg;
    if (autoQ && avg > 24 && quality !== 'low') setQuality(quality === 'high' ? 'medium' : 'low');
  }

  // ---- 재생 · 건너뛰기 · 다시 보기 · 정리 --------------------------
  var mode = 'idle', startAt = 0, raf = 0, disposed = false;
  function tellHost(msg) { if (Q.embed && global.parent !== global) global.parent.postMessage({ sv: msg }, '*'); }
  function showPlaying() { el.gate.style.display = 'none'; el.end.style.display = 'none'; if (el.skip) el.skip.style.display = Q.embed ? 'none' : 'block'; }
  function clearText() { setOp(el.l1, 0); setOp(el.l2, 0); setOp(el.fin, 0); setOp(el.sig, 0); el.bars.classList.remove('on'); }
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
    clearText(); if (el.skip) el.skip.style.display = 'none';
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
    sword.dispose();
    for (var k in IL.textures) { var x = IL.textures[k]; if (x && x.dispose) x.dispose(); }
    IL.textures = {};
    envMap.dispose(); post.dispose(); renderer.dispose();
  }
  global.addEventListener('keydown', onKey); document.addEventListener('visibilitychange', onHide); global.addEventListener('pagehide', dispose);
  if (el.start) el.start.addEventListener('click', play);
  if (el.replay) el.replay.addEventListener('click', play);
  if (el.skip) el.skip.addEventListener('click', finish);
  document.querySelectorAll('[data-q]').forEach(function (b) { b.addEventListener('click', function () { var v = b.getAttribute('data-q'); autoQ = v === 'auto'; setQuality(autoQ ? 'high' : v); }); });

  var API = global.LucidCinematic = {
    TOTAL: T.end, T: T, scene: scene, camera: camera, renderer: renderer, sword: sword, player: player, way: way, lucid: lucid, guardian: guardian, post: post, audio: audio, renderAt: renderAt, avgMs: 0,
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
  try { resize(); [31, 38, 40, 46, 52, 57, 59, 65, 78, 92, 100, 106, 115, 128, 138, 150, 158, 162, 178, 184, 188, 200, 215, 228, 238, 245, 250, 253, 258, 261, 263, 271, 274, 277, 280, 284, 290, 299.5, 1].forEach(renderAt); } catch (e) { console.error('[lucid] warmup', e); if (el.note) el.note.textContent = '준비 중 오류: ' + e.message; }
  clearText(); post.u.uFade.value = 1; post.render();
  if (Q.t !== undefined) seek(+Q.t);
  if (Q.embed) { document.documentElement.classList.add('embed'); global.addEventListener('message', onMsg); tellHost('ready'); }
  else if (el.start) { el.start.disabled = false; el.start.textContent = '시작'; }
  raf = requestAnimationFrame(loop);
})(window);
