/*
 * gauntlet-ui.js — 건틀릿 제작소(목록 · 3D 프리뷰 · 제작 · 장착)와 뷰어 씬 연동
 *   모델은 gauntlet.js, 원석 · 검의 코어 · 소유 · 장착 상태는 shop.js 가 맡는다.
 *   제작에는 원석과 코어가 함께 들고, 코어는 머리 줄의 교환 버튼으로 원석 100개당 1개씩 바꾼다.
 *   뷰어 씬에는 장착한 건틀릿 하나만 올리고, 프리뷰는 제작소가 열려 있을 때만 그린다.
 */
(function () {
  'use strict';
  var THREE = window.THREE, G = window.Gauntlets, Shop = window.Shop, V = window.SwordViewer;
  var root = document.getElementById('forge'), openBtn = document.getElementById('btn-forge');
  if (!THREE || !G || !Shop || !V || !root || !openBtn) return;
  function fmt(n) { return n.toLocaleString('ko-KR'); }

  // ------------------------------------------------------------------
  // 뷰어 씬 — 장착한 건틀릿이 검 곁에 떠 있는다
  // ------------------------------------------------------------------
  var worn = null, wornId = null, fading = [], BASE_FOV = V.camera.fov;
  var lamp = new THREE.PointLight(0xffffff, 0, 6, 2);     // 건틀릿 빛 하나만 쓴다 (장착할 때마다 조명을 새로 만들지 않는다)
  if (!(window.PERF && window.PERF.low)) V.scene.add(lamp);      // 저사양에서는 조명 하나도 아낀다 (모든 재질의 계산이 늘어난다)
  function syncWorn() {
    var id = Shop.getGauntlet();
    if (id === wornId) return;
    if (worn) { worn.unequip(); fading.push(worn); }      // 기존 건틀릿은 해제 연출 후 사라진다
    wornId = id; worn = id ? G.create(id) : null;         // 새 건틀릿은 장착 연출부터
    if (worn) { V.scene.add(worn.group); lamp.color.set(worn.def.color); }
  }
  V.onFrame(function (t, dt) {
    var cam = V.camera, i, target = 0;
    if (worn) {
      var R = Math.max(1.3, Math.min(2.6, cam.aspect * 2.6));          // 좁은 화면에서는 검 위쪽으로 올려 화면 안에 둔다
      var a = 0.35 + Math.sin(t * 0.15) * 0.45;
      var x = Math.cos(a) * R, y = 2.5 + (2.6 - R) * 0.9 + Math.sin(t * 0.8) * 0.08, z = Math.sin(a) * R;
      worn.group.position.set(x, y, z);
      worn.group.scale.setScalar(0.8 * worn.def.scale);
      worn.update(t, dt, cam);
      lamp.position.set(x, y, z);
      target = 1.3 + 0.5 * Math.sin(t * 2);
    }
    lamp.intensity += (target - lamp.intensity) * Math.min(1, dt * 3);
    for (i = fading.length - 1; i >= 0; i--) {
      fading[i].update(t, dt, cam);
      if (fading[i].dead) { fading[i].dispose(); fading.splice(i, 1); }
    }
    var fov = BASE_FOV + (worn ? worn.burst : 0) * 2.4;                // SINGULARITY 방출 순간 화면이 살짝 빨려 든다
    if (Math.abs(cam.fov - fov) > 0.005) { cam.fov = fov; cam.updateProjectionMatrix(); }
  });

  // ------------------------------------------------------------------
  // 제작소 UI
  // ------------------------------------------------------------------
  root.innerHTML =
    '<header class="fg-head"><button type="button" class="fg-x" aria-label="닫기"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>' +
    '<h2>건틀릿 제작소</h2><div class="fg-gems" title="보유 원석"><i class="gem"></i><b class="g"></b></div>' +
    '<div class="fg-gems" title="보유 검의 코어"><i class="core"></i><b class="c"></b></div>' +
    '<div class="fg-ex"><button type="button" data-n="1">코어 1</button><button type="button" data-n="10">코어 10</button></div></header>' +
    '<div class="fg-main"><div class="fg-stage"><canvas class="fg-canvas"></canvas>' +
    '<div class="fg-info"><span class="fg-grade"></span><h3 class="fg-name"></h3><p class="fg-title"></p><p class="fg-stat"></p>' +
    '<button type="button" class="fg-act"></button></div></div><div class="fg-list"></div></div><div class="fg-toast"></div>';
  var el = {
    gems: root.querySelector('.fg-gems b.g'), cores: root.querySelector('.fg-gems b.c'), ex: root.querySelectorAll('.fg-ex button'), canvas: root.querySelector('.fg-canvas'), grade: root.querySelector('.fg-grade'),
    name: root.querySelector('.fg-name'), title: root.querySelector('.fg-title'), stat: root.querySelector('.fg-stat'),
    act: root.querySelector('.fg-act'), list: root.querySelector('.fg-list'), toast: root.querySelector('.fg-toast')
  };
  var cards = {}, sel = G.DEFS[0].id, isOpen = false, toastT = 0;
  G.DEFS.forEach(function (d) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'fg-card'; b.style.setProperty('--gc', d.color);
    b.innerHTML = '<canvas width="160" height="160"></canvas><span class="fg-cn"></span><span class="fg-cg"></span><span class="fg-cs"></span>';
    b.querySelector('.fg-cn').textContent = d.name; b.querySelector('.fg-cg').textContent = d.grade;
    b.addEventListener('click', function () { select(d.id); });
    el.list.appendChild(b);
    cards[d.id] = { root: b, thumb: b.querySelector('canvas'), state: b.querySelector('.fg-cs') };
  });
  function toast(msg) {
    el.toast.textContent = msg; el.toast.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { el.toast.classList.remove('on'); }, 1800);
  }

  function render() {                                     // 원석 · 소유 · 장착 상태를 화면에 반영
    var gems = Shop.getGems(), cores = Shop.getCores(), worn = Shop.getGauntlet(), d = G.byId(sel);
    el.gems.textContent = fmt(gems); el.cores.textContent = fmt(cores);
    el.ex.forEach(function (b) { var n = +b.getAttribute('data-n'); b.disabled = gems < n * Shop.CORE_GEMS; b.title = '원석 ' + fmt(n * Shop.CORE_GEMS) + ' → 검의 코어 ' + n; });
    G.DEFS.forEach(function (g) {
      var c = cards[g.id], own = Shop.ownsGauntlet(g.id);
      c.root.classList.toggle('sel', g.id === sel); c.root.classList.toggle('own', own); c.root.classList.toggle('worn', g.id === worn);
      c.state.innerHTML = g.id === worn ? '장착 중' : (own ? '소유' : '<i class="gem"></i>' + fmt(g.cost) + ' <i class="core"></i>' + fmt(g.core));
      c.state.classList.toggle('lack', !own && (gems < g.cost || cores < g.core));
    });
    root.style.setProperty('--gc', d.color);
    el.grade.textContent = d.grade; el.name.textContent = d.name; el.title.textContent = d.title;
    el.stat.innerHTML = '강화 행운 <b>+' + d.luck + '%</b> (성공 확률 ×' + (1 + d.luck / 100).toFixed(2) + ') · 필요 <i class="gem"></i><b>' + fmt(d.cost) + '</b> <i class="core"></i><b>' + fmt(d.core) + '</b>';
    var own = Shop.ownsGauntlet(sel);
    if (sel === worn) { el.act.textContent = '장착 해제'; el.act.disabled = false; el.act.className = 'fg-act off'; }
    else if (own) { el.act.textContent = '장착'; el.act.disabled = false; el.act.className = 'fg-act'; }
    else if (gems >= d.cost && cores >= d.core) { el.act.textContent = '제작 (원석 ' + fmt(d.cost) + ' · 코어 ' + fmt(d.core) + ')'; el.act.disabled = false; el.act.className = 'fg-act'; }
    else if (gems < d.cost) { el.act.textContent = '원석 부족 (' + fmt(gems) + ' / ' + fmt(d.cost) + ')'; el.act.disabled = true; el.act.className = 'fg-act'; }
    else { el.act.textContent = '검의 코어 부족 (' + fmt(cores) + ' / ' + fmt(d.core) + ')'; el.act.disabled = true; el.act.className = 'fg-act'; }
  }
  el.ex.forEach(function (b) {                           // 원석 → 검의 코어 교환
    b.addEventListener('click', function () {
      var n = +b.getAttribute('data-n');
      toast(Shop.exchangeCores(n) ? '검의 코어 ' + n + '개 교환 (원석 ' + fmt(n * Shop.CORE_GEMS) + ')' : '원석이 부족합니다 (코어 1개 = 원석 ' + Shop.CORE_GEMS + ')');
    });
  });
  el.act.addEventListener('click', function () {
    var d = G.byId(sel);
    if (!Shop.ownsGauntlet(sel)) {
      var res = Shop.craftGauntlet(sel);                  // 조건 검사와 차감은 Shop 이 한 번에 처리한다
      if (res === 'ok') { toast(d.name + ' 제작 완료'); showPreview(true); }
      else toast(res === 'gems' ? '원석이 부족합니다' : (res === 'cores' ? '검의 코어가 부족합니다' : '이미 소유한 건틀릿입니다'));
    } else if (Shop.getGauntlet() === sel) { Shop.equipGauntlet(null); toast(d.name + ' 해제'); }
    else if (Shop.equipGauntlet(sel)) toast(d.name + ' 장착');
  });

  // ------------------------------------------------------------------
  // 3D 프리뷰 — 렌더러 하나로 목록 썸네일(한 번만)과 선택한 건틀릿(열려 있는 동안)을 그린다
  // ------------------------------------------------------------------
  var pv = null, shown = null, yaw = 0.5, pitch = 0.12, drag = null;
  function ensurePreview() {
    if (pv) return;
    var renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(window.PERF ? window.PERF.pr(2) : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping;
    var scene = new THREE.Scene(); scene.background = new THREE.Color(0x07080d);
    var pmrem = new THREE.PMREMGenerator(renderer), env = new THREE.Scene();       // 결정 반사용 작은 스튜디오
    env.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 8), new THREE.MeshBasicMaterial({ color: 0x06070c, side: THREE.BackSide })));
    [[1.6, 1.6, 1.8, 0, 9, 2, 8, 8], [0.9, 1.0, 1.5, 9, 1, 3, 5, 9], [0.7, 0.5, 1.1, -9, 2, -3, 5, 9], [1.0, 0.9, 0.8, -2, 1, 10, 4, 6]].forEach(function (p) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(p[6], p[7]), new THREE.MeshBasicMaterial({ color: new THREE.Color(p[0], p[1], p[2]), side: THREE.DoubleSide }));
      m.position.set(p[3], p[4], p[5]); m.lookAt(0, 0, 0); env.add(m);
    });
    scene.environment = pmrem.fromScene(env, 0.03).texture; pmrem.dispose();
    scene.add(new THREE.HemisphereLight(0x8890b0, 0x101018, 0.6));
    var key = new THREE.DirectionalLight(0xffffff, 1.2); key.position.set(3, 5, 4); scene.add(key);
    var rim = new THREE.DirectionalLight(0x8fa0ff, 0.7); rim.position.set(-4, 2, -4); scene.add(rim);
    var camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
    pv = { renderer: renderer, scene: scene, camera: camera, clock: new THREE.Clock(), w: 0, h: 0 };

    renderer.setSize(160, 160, false);                    // 썸네일: 실제 모델을 한 번씩 그려 2D 캔버스에 옮긴다
    camera.position.set(2.4, 0.9, 4.7); camera.lookAt(0, 0.1, 0);
    G.DEFS.forEach(function (d) {
      var inst = G.create(d.id, { instant: true });
      scene.add(inst.group); inst.update(2.2, 0.016, camera);
      renderer.render(scene, camera);
      cards[d.id].thumb.getContext('2d').drawImage(renderer.domElement, 0, 0, 160, 160);
      inst.dispose();
    });
  }
  function showPreview(replay) {                          // 선택한 건틀릿을 무대에 올린다 (장착 연출로 등장)
    if (!isOpen || !pv) return;
    if (shown && shown.def.id === sel && !replay) return;
    if (shown) shown.dispose();
    shown = G.create(sel);
    shown.group.scale.setScalar(shown.def.scale);
    pv.scene.add(shown.group);
  }
  function loop() {
    if (!isOpen) return;
    requestAnimationFrame(loop);
    var w = el.canvas.clientWidth, h = el.canvas.clientHeight;
    if (!w || !h) return;
    if (w !== pv.w || h !== pv.h) { pv.w = w; pv.h = h; pv.renderer.setSize(w, h, false); pv.camera.aspect = w / h; pv.camera.updateProjectionMatrix(); }
    var dt = Math.min(pv.clock.getDelta(), 0.05), t = pv.clock.elapsedTime, s = shown ? shown.def.scale : 1;
    var dist = 5.0 * Math.pow(s, 0.8) * (pv.camera.aspect < 1 ? 1 / pv.camera.aspect : 1), cy = 0.12 * s;
    pv.camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, cy + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
    pv.camera.lookAt(0, cy, 0);
    if (shown) shown.update(t, dt, pv.camera);
    pv.renderer.render(pv.scene, pv.camera);
  }
  el.canvas.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, y: e.clientY }; el.canvas.setPointerCapture(e.pointerId); });
  el.canvas.addEventListener('pointermove', function (e) {          // 끌어서 돌려 보기
    if (!drag) return;
    yaw -= (e.clientX - drag.x) * 0.01; pitch = Math.max(-0.5, Math.min(0.9, pitch + (e.clientY - drag.y) * 0.006));
    drag.x = e.clientX; drag.y = e.clientY;
  });
  el.canvas.addEventListener('pointerup', function () { drag = null; });
  el.canvas.addEventListener('pointercancel', function () { drag = null; });

  function select(id) { if (!G.byId(id)) return; sel = id; render(); showPreview(false); }
  function open() {
    if (isOpen) return;
    Shop.close();
    isOpen = true; root.classList.add('on');
    if (window.PERF && window.PERF.mobile) V.state.hold = true;      // 모바일: 제작소가 화면을 거의 덮으므로 뒤의 뷰어는 멈춘다 (3D 를 두 번 그리지 않게)
    sel = Shop.getGauntlet() || sel;
    render();
    try { ensurePreview(); } catch (e) { console.error(e); toast('3D 프리뷰를 만들지 못했습니다'); }
    if (pv) { pv.clock.getDelta(); showPreview(false); loop(); }
  }
  function close() {
    if (!isOpen) return;
    isOpen = false; root.classList.remove('on'); V.state.hold = false;
    if (shown) { shown.dispose(); shown = null; }         // 닫혀 있는 동안에는 프리뷰를 그리지도 들고 있지도 않는다
  }
  openBtn.addEventListener('click', function () { isOpen ? close() : open(); });
  root.querySelector('.fg-x').addEventListener('click', close);
  document.getElementById('btn-shop').addEventListener('click', close);
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

  Shop.onChange(function () { syncWorn(); if (isOpen) render(); });
  syncWorn();
  window.GauntletForge = { open: open, close: close, select: select };
})();
