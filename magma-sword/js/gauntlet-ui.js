/*
 * gauntlet-ui.js — 건틀릿 제작소(목록 · 3D 프리뷰 · 제작 · 장착)와 뷰어 씬 연동
 *   모델은 gauntlet.js, 원석 · 검의 코어 · 소유 · 장착 상태는 shop.js 가 맡는다.
 *   재료: 원석 · 검의 코어(재료 줄의 버튼으로 원석 100개당 1개 교환) · 소멸의 재 · 제물 검 · 앞선 건틀릿.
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
    if (id === wornId) { if (worn) worn.moon = Shop.getMoon(); return; }      // LUNAR EMPRESS 의 달은 강화 횟수만큼 찬다
    if (worn) { worn.unequip(); fading.push(worn); }      // 기존 건틀릿은 해제 연출 후 사라진다
    wornId = id; worn = id ? G.create(id) : null;         // 새 건틀릿은 장착 연출부터
    if (worn) { worn.moon = Shop.getMoon(); V.scene.add(worn.group); lamp.color.set(worn.def.color); }
  }
  V.onFrame(function (t, dt) {
    var cam = V.camera, i, target = 0;
    if (isOpen && V.getLevel() !== seenLv) render();                  // 제작소를 연 채 검이 바뀌면 봉헌 버튼도 갱신한다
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
  // 화면: 왼쪽 = 고른 레시피(이름 · 3D · 설명 · 재료 · 제작), 오른쪽 = 분류 탭 · 검색 · 레시피 목록
  root.innerHTML =
    '<header class="fg-head"><h2>건틀릿 제작소</h2><button type="button" class="fg-x" aria-label="닫기"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 4l16 16M20 4L4 20" stroke="currentColor" stroke-width="2"/></svg></button></header>' +
    '<div class="fg-main"><section class="fg-left">' +
    '<div class="fg-stage bk"><h3 class="fg-name"></h3><canvas class="fg-canvas"></canvas><div class="fg-soon">형상을 빚는 중</div><span class="fg-title"></span><span class="fg-grade"></span></div>' +
    '<p class="fg-line"></p>' +
    '<div class="fg-recipe bk"><h4><span>재료</span></h4><ul class="fg-mats"></ul><p class="fg-stat"></p></div>' +
    '<div class="fg-btns"><button type="button" class="fg-act bk"></button></div></section>' +
    '<section class="fg-right"><nav class="fg-tabs"><button type="button" class="bk" data-f="all">전체</button><button type="button" class="bk" data-f="todo">미제작</button><button type="button" class="bk" data-f="own">보유</button></nav>' +
    '<label class="fg-find bk"><svg viewBox="0 0 24 24" width="16" height="16"><circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M15 15l6 6" stroke="currentColor" stroke-width="2.8"/></svg><input type="search" placeholder="건틀릿 찾기" aria-label="건틀릿 찾기"></label>' +
    '<div class="fg-list"></div></section></div><div class="fg-toast"></div>';
  function q(c) { return root.querySelector(c); }
  var el = {
    main: q('.fg-main'), stage: q('.fg-stage'), canvas: q('.fg-canvas'), grade: q('.fg-grade'), name: q('.fg-name'), title: q('.fg-title'), line: q('.fg-line'),
    mats: q('.fg-mats'), stat: q('.fg-stat'), act: q('.fg-act'), tabs: root.querySelectorAll('.fg-tabs button'), find: q('.fg-find input'), list: q('.fg-list'), toast: q('.fg-toast')
  };
  var cards = {}, sel = G.DEFS[0].id, isOpen = false, toastT = 0, filter = 'all', sure = 0, seenLv = -1;
  function lineHtml(d) { return d.line.replace(/\{(.+?)\}/g, '<b>$1</b>'); }              // 설명의 핵심 낱말만 건틀릿 색
  G.DEFS.forEach(function (d) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'fg-card bk'; b.style.setProperty('--gc', d.color);
    b.innerHTML = '<span class="fg-top"><i></i><strong></strong><em></em></span><span class="fg-low"><canvas width="160" height="160"></canvas><span class="fg-cl"></span></span><span class="fg-stamp"></span>';
    b.querySelector('i').textContent = d.grade; b.querySelector('strong').textContent = d.name; b.querySelector('em').textContent = '행운 +' + d.luck + '%';
    b.querySelector('.fg-cl').innerHTML = lineHtml(d);
    b.addEventListener('click', function () { select(d.id); el.main.scrollTo({ top: 0, behavior: 'smooth' }); });      // 휴대폰에서는 목록이 아래에 있어 위로 올려 보여준다
    el.list.appendChild(b);
    cards[d.id] = { root: b, thumb: b.querySelector('canvas'), stamp: b.querySelector('.fg-stamp') };
  });
  var none = document.createElement('p'); none.className = 'fg-none'; none.textContent = '맞는 건틀릿이 없습니다'; el.list.appendChild(none);
  function toast(msg) {
    el.toast.textContent = msg; el.toast.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { el.toast.classList.remove('on'); }, 1800);
  }
  // 재료 줄: { icon, name, have, need, btn }. 채운 만큼 줄 바닥의 막대가 찬다
  function matsOf(d) {
    var m = [{ icon: 'gem', name: '원석', have: Shop.getGems(), need: d.cost }, { icon: 'core', name: '검의 코어', have: Shop.getCores(), need: d.core, ex: true }];
    if (d.ash) m.push({ icon: 'ash', name: '소멸의 재', have: Shop.getAsh(), need: d.ash, tip: '+16 이상 검이 소멸할 때 얻는다' });
    if (d.offer) m.push({ icon: 'blade', name: '제물 · +' + d.offer.lv + ' 이상 검', have: Shop.getOffer(d.id), need: d.offer.n, offer: true });
    if (d.all) m.push({ icon: 'hand', name: '신규 건틀릿 4종 보유', have: d.all.filter(function (x) { return Shop.ownsGauntlet(x); }).length, need: d.all.length });
    return m;
  }
  function renderMats(d) {
    var own = Shop.ownsGauntlet(d.id), short = null; el.mats.innerHTML = '';
    matsOf(d).forEach(function (m) {
      var ok = own || m.have >= m.need, li = document.createElement('li'); if (!ok && !short) short = m;
      li.className = ok ? 'ok' : ''; li.style.setProperty('--p', (own ? 100 : Math.min(100, m.have / m.need * 100)) + '%'); if (m.tip) li.title = m.tip;
      li.innerHTML = '<i class="' + m.icon + '"></i><span></span><b></b>'; li.querySelector('span').textContent = m.name; li.querySelector('b').textContent = own ? '사용함' : fmt(m.have) + ' / ' + fmt(m.need);
      if (!own && m.ex) [1, 10].forEach(function (n) {
        var b = document.createElement('button'); b.type = 'button'; b.textContent = '+' + n; b.title = '원석 ' + fmt(n * Shop.CORE_GEMS) + ' → 검의 코어 ' + n; b.disabled = Shop.getGems() < n * Shop.CORE_GEMS;
        b.addEventListener('click', function () { toast(Shop.exchangeCores(n) ? '검의 코어 ' + n + '개 교환 (원석 ' + fmt(n * Shop.CORE_GEMS) + ')' : '원석이 부족합니다'); }); li.appendChild(b);
      });
      if (!own && m.offer && !d.soon) {                   // 되돌릴 수 없으므로 두 번 눌러야 바친다
        var o = document.createElement('button'), lv = V.getLevel(); o.type = 'button'; o.disabled = !Shop.canOffer(d.id, lv) || !V.idle(); o.textContent = sure && !o.disabled ? '+' + lv + ' 검 소멸 · 확인' : '바치기'; o.className = sure && !o.disabled ? 'warn' : '';
        o.addEventListener('click', function () {
          if (!sure) { sure = setTimeout(function () { sure = 0; if (isOpen) render(); }, 3000); render(); return; }
          clearTimeout(sure); sure = 0; toast(V.offer(d.id) ? '+' + lv + ' 검을 바쳤습니다' : '지금은 바칠 수 없습니다'); render();
        }); li.appendChild(o);
      }
      el.mats.appendChild(li);
    });
    return short;
  }
  function render() {                                     // 재료 · 소유 · 장착 상태를 화면에 반영
    seenLv = V.getLevel();
    var worn = Shop.getGauntlet(), d = G.byId(sel), own = Shop.ownsGauntlet(sel), key = el.find.value.trim().toLowerCase(), hits = 0;
    G.DEFS.forEach(function (g) {
      var c = cards[g.id], has = Shop.ownsGauntlet(g.id), hit = (filter === 'all' || (filter === 'own') === has) && (!key || (g.name + ' ' + g.title + ' ' + g.grade).toLowerCase().indexOf(key) >= 0);
      c.root.hidden = !hit; if (hit) hits++;
      c.root.classList.toggle('sel', g.id === sel); c.root.classList.toggle('own', has); c.root.classList.toggle('worn', g.id === worn); c.root.classList.toggle('soon', !!g.soon);
      c.stamp.textContent = g.id === worn ? '장착 중' : has ? '제작 완료' : g.soon ? '준비 중' : '';
    });
    none.hidden = hits > 0;
    el.tabs.forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-f') === filter); });
    root.style.setProperty('--gc', d.color); el.stage.classList.toggle('soon', !!d.soon);
    el.grade.textContent = d.grade; el.name.textContent = d.name; el.title.textContent = d.title; el.line.innerHTML = lineHtml(d);
    el.stat.innerHTML = '<span>강화 행운 <b>+' + d.luck + '%</b></span>' + (d.perk ? '<span>고유 능력 <b>' + d.perk + '</b></span>' : '');
    var short = renderMats(d), text = '제작', dis = false, off = false;
    if (sel === worn) { text = '장착 해제'; off = true; } else if (own) text = '장착'; else if (d.soon) { text = '준비 중'; dis = true; } else if (short) { text = short.name + ' 부족'; dis = true; }
    el.act.textContent = text; el.act.disabled = dis; el.act.classList.toggle('off', off);
  }
  el.tabs.forEach(function (b) { b.addEventListener('click', function () { filter = b.getAttribute('data-f'); el.list.scrollTop = 0; render(); }); });
  el.find.addEventListener('input', render);
  el.act.addEventListener('click', function () {
    var d = G.byId(sel);
    if (!Shop.ownsGauntlet(sel)) {
      var res = Shop.craftGauntlet(sel);                  // 조건 검사와 차감은 Shop 이 한 번에 처리한다
      if (res === 'ok') { toast(d.name + ' 제작 완료'); showPreview(true); }
      else toast({ gems: '원석이 부족합니다', cores: '검의 코어가 부족합니다', ash: '소멸의 재가 부족합니다', offer: '제물이 부족합니다', all: '앞의 건틀릿이 더 필요합니다', soon: '아직 준비 중입니다' }[res] || '이미 소유한 건틀릿입니다');
    } else if (Shop.getGauntlet() === sel) { Shop.equipGauntlet(null); toast(d.name + ' 해제'); }
    else if (Shop.equipGauntlet(sel)) toast(d.name + ' 장착');
  });

  // ------------------------------------------------------------------
  // 3D 프리뷰 — 렌더러 하나로 목록 썸네일(한 번만)과 선택한 건틀릿(열려 있는 동안)을 그린다
  // ------------------------------------------------------------------
  var pv = null, shown = null, yaw = 0.5, pitch = 0.12, drag = null;
  function ensurePreview() {
    if (pv) return;
    var renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(window.PERF ? window.PERF.pr(2) : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping;
    var scene = new THREE.Scene();                       // 배경은 비워 뒤의 화면이 비친다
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
      var inst = G.create(d.id, { instant: true }); if (!inst) return;
      scene.add(inst.group); inst.update(2.2, 0.016, camera);
      renderer.render(scene, camera);
      cards[d.id].root.classList.add('pic'); cards[d.id].thumb.getContext('2d').drawImage(renderer.domElement, 0, 0, 160, 160);
      inst.dispose();
    });
  }
  function showPreview(replay) {                          // 선택한 건틀릿을 무대에 올린다 (장착 연출로 등장)
    if (!isOpen || !pv) return;
    if (shown && shown.def.id === sel && !replay) return;
    if (shown) shown.dispose();
    shown = G.create(sel); if (!shown) return;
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
    var dist = 5.0 * (shown && shown.def.view || 1) * Math.pow(s, 0.8) * (pv.camera.aspect < 1 ? 1 / pv.camera.aspect : 1), cy = 0.12 * s;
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

  function select(id) { if (!G.byId(id)) return; sel = id; clearTimeout(sure); sure = 0; render(); showPreview(false); }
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
    isOpen = false; clearTimeout(sure); sure = 0; root.classList.remove('on'); V.state.hold = false;
    if (shown) { shown.dispose(); shown = null; }         // 닫혀 있는 동안에는 프리뷰를 그리지도 들고 있지도 않는다
  }
  openBtn.addEventListener('click', function () { isOpen ? close() : open(); });
  root.querySelector('.fg-x').addEventListener('click', close);
  document.getElementById('btn-shop').addEventListener('click', close);
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

  Shop.onChange(function () { syncWorn(); if (isOpen) render(); });
  syncWorn();
  window.GauntletForge = { pulse: function (kind) { if (worn && worn.pulse) worn.pulse(kind); }, open: open, close: close, select: select };
})();
