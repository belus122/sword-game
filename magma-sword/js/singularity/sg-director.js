/*
 * sg-director.js — SingularityCinematic (타임라인 · 조명 · 후처리 값 · 화면 글자 · 호스트 연동)
 * ------------------------------------------------------------------
 * 한 프레임 = renderAt(t). 모든 모듈이 같은 t 를 받아 움직이므로 어느 시점이든 바로 그릴 수 있다 (결정적).
 *   URL: ?embed=1 (강화검 뷰어의 iframe 안)  ?t=120 (그 시점의 정지 화면)  ?q=high|medium|low  ?mute=1  ?debug=1
 *   호스트 약속(+20 ~ +24 컷신과 같다): 준비되면 { sv: 'ready' } → 부모가 { sv: 'play' } → 끝나거나 건너뛰면 { sv: 'done' }
 *   Esc: 건너뛰기. 건너뛰어도 부모가 +25 검을 지급하고 원래 화면으로 돌아간다.
 *
 *   0 GALLERY · 3 PULL · 10 ACCRETION · 24 HORIZON · 38 SINGULARITY · 43.5 BORN · 60 끝 (빠른 호흡: 검이 2~3초마다 찢긴다)
 *   검이 찢기는 순간(SG.impact)마다 블룸 · 노출 · 색수차가 튀고, 내리꽂히는 동안은 방사형 흐림(rush)이 걸린다.
 *   한 프레임의 순서: 카메라 → 검들(앞 · 뒤 판정) → 블랙홀 너머의 검을 큐브맵에 → 블랙홀 패스(sg-hole) → 그 위에 가까운 검 · 입자 · 최종 검 → 블룸 · 색 보정.
 *   이 파일의 GRADE 표가 장면별 노출 · 블룸 · 색 보정을, DISK / STAR 곡선이 원반과 별빛의 밝기를 정한다.
 *   이 컷신은 화면 연출만 한다 — 저장 데이터나 보유 검에는 손대지 않는다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, SG = global.SG, T = SG.T, ss = SG.ss, sat = SG.sat, pulse = SG.pulse, hit = SG.hit, V3 = THREE.Vector3, PI = Math.PI;

  var Q = {}; location.search.slice(1).split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) Q[p[0]] = p[1] === undefined ? '1' : decodeURIComponent(p[1]); });
  function $(id) { return document.getElementById(id); }
  var el = { canvas: $('sg'), gate: $('gate'), end: $('end'), say: $('say'), fin: $('fin'), start: $('start'), replay: $('replay'), skip: $('skip'), dbg: $('dbg'), note: $('note') };
  var quality = SG.QUALITY[Q.q] ? Q.q : (global.PERF && global.PERF.low ? 'low' : 'high'), autoQ = !SG.QUALITY[Q.q];
  var BUILD = SG.q = SG.QUALITY[quality];

  // ---- 렌더러 · 씬 · 카메라 ----------------------------------------
  var renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, SG.q.pr));
  renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false;
  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.2, 3000); scene.add(camera);
  var envMap = (function () {          // 금속 반사용 환경맵: 캄캄한 공간에 차가운 흰 판과 원반빛의 주황 판
    var pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 8), new THREE.MeshBasicMaterial({ color: 0x020203, side: THREE.BackSide })));
    [[0.7, 0.75, 0.85, 0, 9, 3, 8, 6], [1.3, 0.62, 0.22, -9, 1, -3, 5, 9], [0.3, 0.34, 0.42, 9, 2, -3, 5, 9], [0.5, 0.52, 0.58, 2, 3, 10, 3, 5]].forEach(function (p) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(p[6], p[7]), new THREE.MeshBasicMaterial({ color: new THREE.Color(p[0], p[1], p[2]), side: THREE.DoubleSide })); m.position.set(p[3], p[4], p[5]); m.lookAt(0, 0, 0); s.add(m); });
    var t = pm.fromScene(s, 0.03).texture; pm.dispose();
    s.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    return t;
  })();
  scene.environment = envMap;
  // 조명: 별빛(반구) · 카메라 쪽에서 비추는 차가운 빛 · 원반의 빛(원점). 블랙홀 너머의 검을 그리는 큐브맵 패스(층 1)에서도 켜진다.
  var rig = { hemi: new THREE.HemisphereLight(0x5a6c8a, 0x000000, 0.3), key: new THREE.DirectionalLight(0xdfe8ff, 1), disk: new THREE.PointLight(0xffb070, 0, 0, 0) };
  scene.add(rig.hemi, rig.key, rig.key.target, rig.disk);
  [rig.hemi, rig.key, rig.disk].forEach(function (l) { l.layers.enable(1); });

  // ---- 모듈 조립 ---------------------------------------------------
  var stars = new SG.Stars(renderer, BUILD.stars), hole = new SG.Hole(renderer, stars.texture);
  var post = new SG.Post(renderer, scene, camera, hole.rt.texture), bgRes = new THREE.Vector2(1, 1);
  var sword = global.SingularitySword.build({ hdr: 2.4, bg: { tex: hole.rt.texture, res: bgRes } }); scene.add(sword.group);
  var shards = new SG.Shards(scene, sword), swords = new SG.Swords(scene, camera);
  // 특이점의 한 점의 빛: 아주 작고 아주 밝은 구 — 빛무리는 블룸이 만든다 (투명도 8비트의 계단이 생기지 않는다)
  var SPARK = SG.col(0xffe2c0), spark = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 10), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false, depthTest: false }));
  spark.position.set(0, 0.08, 0); spark.renderOrder = 5; scene.add(spark);
  var audio = Q.mute ? null : new SG.Audio();

  // ---- 장면별 값 -----------------------------------------------------
  var GRADE = SG.track([
    [0, { expo: 1.5, bloom: 0.45, sat: 1.0, con: 0.3, tr: 0.97, tg: 1.0, tb: 1.05, chroma: 0.06, vig: 0.7 }], [3, {}],
    [10, { expo: 0.95, bloom: 0.58, sat: 1.05, con: 0.38, tr: 1, tg: 1, tb: 1, chroma: 0.1, vig: 0.65 }],
    [24, { expo: 0.66, bloom: 0.5, sat: 1.12, con: 0.45, chroma: 0.14 }], [35.5, { expo: 0.6, bloom: 0.52, sat: 0.95, chroma: 0.2 }], [37.99, {}],
    [38, { expo: 1.25, bloom: 0.75, sat: 1.05, con: 0.35, tr: 1, tg: 1, tb: 1, chroma: 0.06, vig: 0.8 }], [60, {}]
  ]);
  var DISK = SG.spline([[0, 0.035], [2.6, 0.035], [6.2, 0.12], [10, 0.5], [16, 0.85], [24, 1], [35.5, 1.05], [38, 0.9]]);      // 삼킨 것이 늘수록 원반이 밝아진다
  var STAR = SG.spline([[0, 1], [38, 1], [38.01, 0], [41.2, 0], [45.9, 0.5], [51.7, 0.75], [60, 0.75]]);
  var S = { camera: camera }, lastT = 0, lastNF = '', frameNo = 0, dyn = 1, tmp = new V3();
  function setText(node, s) { if (node._s !== s) { node._s = s; node.textContent = s; } }
  function setOp(node, o) { o = o < 0.004 ? 0 : Math.round(o * 250) / 250; if (node._o !== o) { node._o = o; node.style.opacity = o; } }

  function renderAt(t) {
    var A = t < T.dark, u = hole.u, q = SG.q, i;
    renderer.info.reset(); frameNo++;
    // 1) 카메라 (215초의 암전 뒤로는 최종 검 곁이다)
    var nf = A ? 'a' : 'b';
    if (nf !== lastNF) { camera.near = A ? 0.2 : 0.05; camera.far = A ? 3000 : 300; camera.updateProjectionMatrix(); lastNF = nf; }
    SG.cam.apply(camera, t);
    swords.pxMain = renderer.domElement.height / (2 * Math.tan(camera.fov * PI / 360)); swords.pxCube = q.cube / 2;

    // 2) 조명
    var disk = A ? DISK(t) : 0;
    rig.key.position.copy(camera.position).normalize().add(tmp.set(0, 0.7, 0.35)); rig.key.target.position.set(0, 0, 0);
    rig.key.intensity = A ? 1.25 - 0.7 * ss(10, 24, t) : 0.5; rig.hemi.intensity = A ? 0.3 : 0.2; rig.disk.intensity = 3.2 * disk;

    // 3) 기존 검들 → 블랙홀 너머의 것은 큐브맵으로
    swords.update(t, S);
    if (A && swords.anyFar) { if (!hole.cubeLive || frameNo % q.cubeEvery === 0) hole.updateCube(scene, camera.position); u.uSwords.value = 1; }
    else { hole.clearCube(); u.uSwords.value = 0; }

    // 4) 블랙홀 패스
    hole.sync(camera);
    u.uHole.value = A ? 1 : 0; u.uTime.value = SG.clock(t); u.uDisk.value = disk; u.uStar.value = STAR(t);
    hole.render();

    // 5) 특이점 → 탄생: 한 점의 빛 · 색 조각 · 최종 검
    var sp = A ? 0 : pulse(T.spark, T.spark + 0.8, T.born + 0.4, T.born + 2.2, t) * (0.85 + 0.15 * Math.sin(t * 9.0)) + 1.6 * hit(T.born, 6, t);
    spark.visible = sp > 0.002; spark.material.color.copy(SPARK).multiplyScalar(26 * sp); spark.scale.setScalar(0.35 + 0.65 * sp + 0.5 * ss(T.gather, T.born, t));
    shards.update(t);
    sword.set({ form: A ? 0 : 0.08 * ss(T.born, T.born + 0.5, t) + 0.92 * ss(T.born + 0.4, T.formed, t), ring: ss(T.ring, T.ring + 0.7, t), runes: sat((t - T.veins) / (T.awake - T.veins)),
      power: 1.2 * hit(T.ring, 1.6, t) + 0.5 * ss(T.awake - 0.3, T.awake + 0.8, t) });
    sword.update(t);

    // 6) 후처리
    var p = post.u, g = GRADE(t), im = A ? SG.impact(t) : 0;
    p.uExposure.value = g.expo * (1 + 0.22 * im); post.bloom.strength = g.bloom + 0.3 * im + 0.3 * hit(T.born, 3, t) + 0.6 * hit(T.ring, 3, t);
    p.uSat.value = g.sat; p.uCon.value = g.con; p.uVig.value = g.vig; p.uChroma.value = g.chroma + 0.25 * im; p.uRush.value = SG.cam.state.rush;
    p.uTint.value.set(g.tr, g.tg, g.tb);
    var wh = 0.03 * im + 0.06 * hit(T.born, 5, t) + 0.22 * hit(T.ring, 4, t); p.uFlash.value.set(wh, wh * 0.9, wh * 0.75);
    p.uFade.value = Math.max(1 - ss(0, 0.8, t), ss(37.35, 37.95, t) * (1 - ss(T.spark - 0.4, T.spark + 0.3, t)), ss(T.fade, T.end - 0.25, t));

    // 7) 화면 글자: 장면 이름뿐
    var a1 = 0, s1 = '';
    for (i = 0; i < SG.NAMES.length; i++) { var nm = SG.NAMES[i]; if (t >= nm[0] && t <= nm[1]) { a1 = pulse(nm[0], nm[0] + 0.5, nm[1] - 0.8, nm[1], t); s1 = nm[2]; } }
    if (s1) setText(el.say, s1); setOp(el.say, a1 * 0.8);
    setOp(el.fin, pulse(T.title, T.title + 0.9, T.fade, T.end - 0.4, t));

    post.render();
    lastT = t;
  }

  // ---- 크기 · 화질 --------------------------------------------------
  function resize(force) {
    var w = el.canvas.clientWidth, h = el.canvas.clientHeight; if (!w || !h) return false;
    var pr = Math.min(global.devicePixelRatio || 1, SG.q.pr), hs = SG.q.scale * dyn;
    if (!force && resize.w === w && resize.h === h && resize.pr === pr && resize.hs === hs) return true;
    resize.w = w; resize.h = h; resize.pr = pr; resize.hs = hs;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false); post.setSize(w, h, pr);
    hole.setSize(w * pr * hs, h * pr * hs); bgRes.set(Math.floor(w * pr), Math.floor(h * pr));          // 블랙홀 패스만 따로 낮은 해상도로 그린다
    camera.aspect = w / h; camera.updateProjectionMatrix();
    return true;
  }
  function setQuality(name) {
    if (!SG.QUALITY[name]) return;
    quality = name; SG.q = SG.QUALITY[name]; dyn = 1;
    hole.setQuality(SG.q); resize(true);
    document.querySelectorAll('[data-q]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-q') === (autoQ ? 'auto' : name)); });
  }
  var frameTimes = [], lastFrameAt = 0, DYN = [1, 0.85, 0.7, 0.6, 0.5];
  function adapt(now) {            // 프레임이 밀리면 블랙홀 패스의 해상도부터 낮추고, 그래도 모자라면(자동일 때) 화질을 한 단계 내린다
    if (lastFrameAt && now - lastFrameAt < 250) frameTimes.push(now - lastFrameAt);
    lastFrameAt = now;
    if (frameTimes.length < 60) return;
    var avg = frameTimes.reduce(function (a, b) { return a + b; }, 0) / frameTimes.length, k = DYN.indexOf(dyn); frameTimes = [];
    API.avgMs = avg;
    if (avg > 23) { if (k < DYN.length - 1) dyn = DYN[k + 1]; else if (autoQ && quality !== 'low') setQuality(quality === 'high' ? 'medium' : 'low'); }
    else if (avg < 12.5 && k > 0) dyn = DYN[k - 1];
  }

  // ---- 재생 · 건너뛰기 · 다시 보기 · 정리 --------------------------
  var mode = 'idle', startAt = 0, raf = 0, disposed = false;
  function tellHost(msg) { if (Q.embed && global.parent !== global) global.parent.postMessage({ sv: msg }, '*'); }
  function showPlaying() { el.gate.style.display = 'none'; el.end.style.display = 'none'; if (el.skip) el.skip.style.display = Q.embed ? 'none' : 'block'; }
  function clearText() { setOp(el.say, 0); setOp(el.fin, 0); }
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
    if (el.dbg && Q.debug) el.dbg.textContent = t.toFixed(2) + 's  ' + quality + ' x' + dyn + '  ' + (API.avgMs || 0).toFixed(1) + 'ms (' + (API.avgMs ? (1000 / API.avgMs).toFixed(0) : '-') + 'fps)  hole ' + hole.rt.width + 'x' + hole.rt.height + '  calls ' + renderer.info.render.calls;
  }
  function onKey(e) { if (e.key === 'Escape' && mode === 'playing') finish(); }
  function onMsg(e) { if (e.source === global.parent && e.data && e.data.sv === 'play') play(); }
  function onHide() { if (document.hidden && mode === 'playing') finish(); }           // 탭이 가려지면 rAF 가 멈추므로 바로 끝낸다
  function dispose() {
    if (disposed) return; disposed = true;
    cancelAnimationFrame(raf);
    global.removeEventListener('keydown', onKey); global.removeEventListener('message', onMsg); document.removeEventListener('visibilitychange', onHide); global.removeEventListener('pagehide', dispose);
    if (audio) audio.stop();
    swords.dispose(); shards.dispose(); sword.dispose(); spark.geometry.dispose(); spark.material.dispose();
    post.backdrop.geometry.dispose(); post.backdrop.material.dispose();
    stars.dispose(); hole.dispose(); envMap.dispose(); post.dispose(); renderer.dispose();
  }
  global.addEventListener('keydown', onKey); document.addEventListener('visibilitychange', onHide); global.addEventListener('pagehide', dispose);
  if (el.start) el.start.addEventListener('click', play);
  if (el.replay) el.replay.addEventListener('click', play);
  if (el.skip) el.skip.addEventListener('click', finish);
  document.querySelectorAll('[data-q]').forEach(function (b) { b.addEventListener('click', function () { var v = b.getAttribute('data-q'); autoQ = v === 'auto'; setQuality(autoQ ? (global.PERF && global.PERF.low ? 'low' : 'high') : v); }); });

  var API = global.SingularityCinematic = {
    TOTAL: T.end, T: T, scene: scene, camera: camera, renderer: renderer, sword: sword, swords: swords, shards: shards, hole: hole, post: post, audio: audio, renderAt: renderAt, avgMs: 0,
    play: play, seek: seek, finish: finish, dispose: dispose, quality: function (q) { if (q) { autoQ = false; setQuality(q); } return quality; },
    mode: function () { return mode; },
    stats: function () { var i = renderer.info; return { t: lastT, calls: i.render.calls, triangles: i.render.triangles, points: i.render.points, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs ? i.programs.length : 0, quality: quality, dyn: dyn, w: el.canvas.width, h: el.canvas.height, hole: hole.rt.width + 'x' + hole.rt.height }; },
    bench: function (t0, t1, n) {                    // GPU 완료까지 기다린 프레임 시간 (ms)
      n = n || 30; var gl = renderer.getContext(), px = new Uint8Array(4), ts = [];
      for (var i = 0; i < n; i++) { var a = performance.now(); renderAt(t0 + (t1 - t0) * i / Math.max(1, n - 1)); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ts.push(performance.now() - a); }
      ts.sort(function (a, b) { return a - b; });
      return { avg: +(ts.reduce(function (a, b) { return a + b; }, 0) / n).toFixed(2), p95: +ts[Math.max(0, Math.floor(n * 0.95) - 1)].toFixed(2), max: +ts[n - 1].toFixed(2) };
    }
  };

  // 셰이더를 미리 컴파일하고 주요 장면을 한 번씩 그려 둔다 (시작 화면 뒤에서 · 재생 중 끊김 방지)
  setQuality(quality);
  function warmCube(t) { renderAt(t); swords.items.forEach(function (it) { swords.setLayer(it, true); }); hole.updateCube(scene, camera.position); }      // 큐브맵 패스용 셰이더도 미리 엮는다 (검이 처음 블랙홀 뒤로 갈 때 끊기지 않게)
  try { resize(); warmCube(0.5); warmCube(17.6); warmCube(26.5); [2.6, 5.6, 8.7, 12, 13.6, 16, 18.4, 21, 24, 27, 30.1, 32.9, 35.7, 37.5, 38.9, 40, 42.1, 43.6, 44.3, 46.4, 48.6, 49, 51.1, 54, 59.9, 0.1].forEach(renderAt); } catch (e) { console.error('[singularity] warmup', e); if (el.note) el.note.textContent = '준비 중 오류: ' + e.message; }
  clearText(); post.u.uFade.value = 1; post.render();
  if (Q.t !== undefined) seek(+Q.t);
  if (Q.embed) { document.documentElement.classList.add('embed'); global.addEventListener('message', onMsg); tellHost('ready'); }
  else if (el.start) { el.start.disabled = false; el.start.textContent = '시작'; }
  raf = requestAnimationFrame(loop);
})(window);
