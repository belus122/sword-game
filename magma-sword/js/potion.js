/* potion.js — 포션 가방 UI · 포션 사용 흐름 · 연출 · WARPER 자동 강화.
 *   수량 · 효과 상태 · 저장은 shop.js (Shop.usePotion / settle), 강화 규칙은 main.js (SwordViewer.potion.resolve) 를 그대로 쓴다.
 *   서버가 없는 정적 페이지라 검증은 사용 직전 조건 검사 + shop.js 의 차감 함수에서 한다.
 *   사용 중에는 SwordViewer.potion.lock 으로 강화 · 판매 · 단계 변경 · 다른 포션 사용을 막는다. */
(function () {
  'use strict';
  var V = window.SwordViewer, S = window.Shop, THREE = window.THREE;
  var root = document.getElementById('potions'), openBtn = document.getElementById('btn-potion');
  if (!V || !V.potion || !S || !S.POTIONS || !root || !openBtn) return;
  var P = V.potion, LOW = !!(window.PERF && window.PERF.low);
  var lvEl = document.getElementById('lv'), viewer = document.getElementById('viewer');
  var TAU = Math.PI * 2;
  function fmt(n) { return n.toLocaleString('ko-KR'); }
  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function easeOut(x) { return 1 - Math.pow(1 - clamp01(x), 3); }

  // ---------------------------------------------------------------- 연출 (2D 캔버스 한 장을 화면 위에 덮는다)
  var cv = document.getElementById('pfx'), ctx = cv.getContext('2d'), fxList = [], fxOn = false, W = 0, H = 0;
  function fitFx() {
    var s = LOW ? 0.6 : 1, w = Math.round(window.innerWidth * s), h = Math.round(window.innerHeight * s);
    if (w !== W || h !== H) { W = cv.width = w; H = cv.height = h; }
  }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + clamp01(a).toFixed(3) + ')'; }
  function glow(x, y, r, c, a) {
    if (r <= 0 || a <= 0) return;
    var g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(c, a)); g.addColorStop(0.35, rgba(c, a * 0.4)); g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // 화면 왜곡: 뷰어 캔버스를 실제로 일그러뜨린다. 저사양은 필터 없이 확대 · 흔들림만 쓴다.
  var disp = document.getElementById('pwarp-disp');
  function distort(k, t) {
    if (k < 0.01) { viewer.style.filter = ''; viewer.style.transform = ''; return; }
    if (!LOW && disp) { disp.setAttribute('scale', (k * 70).toFixed(1)); viewer.style.filter = 'url(#pwarp)'; }
    viewer.style.transform = 'scale(' + (1 + k * 0.07).toFixed(4) + ') rotate(' + (Math.sin(t * 9) * k * 1.2).toFixed(3) + 'deg)';
  }
  function fxLoop(now) {
    fitFx();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, W, H);
    var warp = 0, t = now / 1000;
    for (var i = fxList.length - 1; i >= 0; i--) {
      var f = fxList[i], k = (now - f.t0) / f.dur;
      if (k >= 1 || f.dead) { fxList.splice(i, 1); if (f.done) f.done(); continue; }
      ctx.globalCompositeOperation = 'lighter';
      warp = Math.max(warp, f.draw(Math.max(0, k), t, W / 2, H * 0.42, Math.min(W, H)) || 0);
    }
    distort(warp, t);
    if (fxList.length) requestAnimationFrame(fxLoop); else { fxOn = false; cv.style.display = 'none'; }
  }
  function play(f) {
    f.t0 = performance.now(); fxList.push(f);
    if (!fxOn) { fxOn = true; cv.style.display = 'block'; requestAnimationFrame(fxLoop); }
    return f;
  }
  function seeds(n, seed) {                               // 입자의 고정 난수 (연출마다 같은 모양)
    var a = [], s = seed;
    function r() { s = (s * 16807) % 2147483647; return s / 2147483647; }
    for (var i = 0; i < n; i++) a.push({ a: r() * TAU, r: 0.35 + r() * 0.65, sp: 0.6 + r() * 1.6, z: 0.5 + r(), ph: r() * TAU });
    return a;
  }
  // 에너지가 중심으로 모였다가(0~split) 터져 나간다(split~1).
  //   o: a · b 색 [r,g,b] · dur · split · rays 빛줄기 수 · pillar 빛기둥 · squares 네모 균열 · dark 암전 · flash 섬광 · warp 왜곡 세기 · size
  function energy(o) {
    var pts = seeds(LOW ? 36 : 84, o.seed || 7), split = o.split === undefined ? 0.6 : o.split, size = o.size || 1;
    return {
      dur: o.dur, done: o.done,
      draw: function (k, t, cx, cy, S0) {
        var Sz = S0 * size, g = split ? clamp01(k / split) : 1, b = k > split ? (k - split) / (1 - split) : 0, e = easeOut(b), i, p, r, an, x, y;
        if (o.dark) { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(4,0,10,' + (o.dark * Math.sin(Math.PI * clamp01(k * 1.1))).toFixed(3) + ')'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'lighter'; }
        if (o.pillar) {                                    // 하늘에서 내려오는 빛기둥
          var pw = Sz * 0.16 * g * (1 + e * 1.5), pa = g * (1 - b) * 0.75, pg = ctx.createLinearGradient(cx - pw, 0, cx + pw, 0);
          pg.addColorStop(0, rgba(o.a, 0)); pg.addColorStop(0.5, rgba(o.b, pa)); pg.addColorStop(1, rgba(o.a, 0));
          ctx.fillStyle = pg; ctx.fillRect(cx - pw, 0, pw * 2, H);
        }
        for (i = 0; i < (o.rays || 0); i++) {              // 중심에서 뻗는 빛줄기
          an = i / o.rays * TAU + t * 0.5 * (i % 2 ? 1 : -1); r = Sz * (0.12 + 0.3 * g + 0.75 * e) * (i % 2 ? 1 : 0.62);
          ctx.strokeStyle = rgba(i % 2 ? o.b : o.a, (0.25 + 0.5 * g) * (1 - b)); ctx.lineWidth = Sz * 0.006 * (1 + g);
          ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * Sz * 0.03, cy + Math.sin(an) * Sz * 0.03); ctx.lineTo(cx + Math.cos(an) * r, cy + Math.sin(an) * r); ctx.stroke();
        }
        for (i = 0; i < (o.squares || 0); i++) {           // 돌면서 조여드는 네모 균열
          r = Sz * (0.46 - 0.3 * g + i * 0.07) * (1 + e * 1.6); an = t * (1.1 + i * 0.5) * (i % 2 ? -1 : 1) + i;
          ctx.strokeStyle = rgba(i % 2 ? o.b : o.a, 0.75 * g * (1 - b)); ctx.lineWidth = Sz * 0.005;
          ctx.save(); ctx.translate(cx, cy); ctx.rotate(an); ctx.strokeRect(-r, -r, r * 2, r * 2); ctx.restore();
        }
        for (i = 0; i < pts.length; i++) {                 // 입자: 소용돌이치며 모이고, 터지면 흩어진다
          p = pts[i];
          if (b > 0) { r = Sz * 0.95 * p.r * easeOut(b * p.z); an = p.a + p.sp; }
          else { r = Sz * 0.62 * p.r * (1 - Math.pow(g, 1.5)) + Sz * 0.02; an = p.a + g * p.sp * 3.5; }
          x = cx + Math.cos(an) * r; y = cy + Math.sin(an) * r * 0.86;
          glow(x, y, Sz * 0.016 * p.z * (1 + g), i % 3 ? o.a : o.b, (b > 0 ? 1 - b : 0.25 + 0.75 * g));
        }
        glow(cx, cy, Sz * (0.06 + 0.2 * g * g) * (1 + e * 2.4), o.a, g * (1 - b) * 0.9);                  // 에너지 코어
        glow(cx, cy, Sz * (0.03 + 0.08 * g * g) * (1 + e * 1.5), [255, 255, 255], g * (1 - b));
        if (b > 0) for (i = 0; i < 2; i++) {               // 충격파
          var bb = clamp01(b * 1.25 - i * 0.22); if (bb <= 0 || bb >= 1) continue;
          ctx.strokeStyle = rgba(i ? o.b : o.a, 1 - bb); ctx.lineWidth = Sz * 0.03 * (1 - bb) + 1;
          ctx.beginPath(); ctx.arc(cx, cy, Sz * 0.85 * easeOut(bb), 0, TAU); ctx.stroke();
        }
        if (o.flash && b > 0 && b < 0.45) { ctx.fillStyle = rgba(o.flashColor || [255, 255, 255], (1 - b / 0.45) * o.flash); ctx.fillRect(0, 0, W, H); }
        return o.warp ? o.warp * (b > 0 ? 1 - b : g * 0.6) : 0;
      }
    };
  }
  // ABSOLUTE 성공: 화면 전체로 빛이 퍼진다
  function lightSpread() {
    return {
      dur: 1300,
      draw: function (k, t, cx, cy) {
        var R = Math.sqrt(W * W + H * H), r = R * easeOut(k * 1.2), a = 1 - k, g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(r, 1)), i, an;
        g.addColorStop(0, 'rgba(255,255,255,' + a.toFixed(3) + ')'); g.addColorStop(0.55, 'rgba(160,255,244,' + (a * 0.8).toFixed(3) + ')');
        g.addColorStop(0.9, 'rgba(60,220,210,' + (a * 0.5).toFixed(3) + ')'); g.addColorStop(1, 'rgba(60,220,210,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        for (i = 0; i < 18; i++) {
          an = i / 18 * TAU + t * 0.3; ctx.strokeStyle = 'rgba(255,255,255,' + (a * 0.7).toFixed(3) + ')'; ctx.lineWidth = 2 + (i % 3) * 2;
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(an) * r, cy + Math.sin(an) * r); ctx.stroke();
        }
      }
    };
  }
  // WARPER 진행 중: 어두운 가장자리, 검 둘레를 빠르게 도는 고리, 안쪽으로 빨려 드는 빛줄기
  function warpField() {
    var pts = seeds(LOW ? 20 : 44, 31), self = {
      dur: 1e9, out: 0,
      draw: function (k, t, cx, cy, Sz) {
        var age = (performance.now() - self.t0) / 1000, a = clamp01(age / 0.5), i, p, r;
        if (self.out) { a *= 1 - clamp01((performance.now() - self.out) / 350); if (a <= 0) { self.dead = true; return 0; } }
        ctx.globalCompositeOperation = 'source-over';
        var vg = ctx.createRadialGradient(cx, cy, Sz * 0.2, cx, cy, Math.max(W, H) * 0.75);
        vg.addColorStop(0, 'rgba(10,0,24,0)'); vg.addColorStop(0.6, 'rgba(14,2,34,' + (0.55 * a).toFixed(3) + ')'); vg.addColorStop(1, 'rgba(0,0,0,' + (0.9 * a).toFixed(3) + ')');
        ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = 'lighter';
        for (i = 0; i < pts.length; i++) {
          p = pts[i]; r = Sz * (0.95 - ((t * p.sp * 0.9 + p.ph) % 1) * 0.8);
          ctx.strokeStyle = rgba(i % 2 ? [150, 90, 255] : [220, 190, 255], 0.5 * a); ctx.lineWidth = 1 + p.z;
          ctx.beginPath(); ctx.moveTo(cx + Math.cos(p.a) * r, cy + Math.sin(p.a) * r); ctx.lineTo(cx + Math.cos(p.a) * (r + Sz * 0.07), cy + Math.sin(p.a) * (r + Sz * 0.07)); ctx.stroke();
        }
        for (i = 0; i < 4; i++) {                          // 기울어진 타원 고리가 서로 다른 속도로 돈다
          ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * (2.2 + i * 1.3) * (i % 2 ? -1 : 1) + i);
          ctx.strokeStyle = rgba(i % 2 ? [120, 60, 255] : [200, 150, 255], (0.75 - i * 0.12) * a); ctx.lineWidth = Sz * 0.006;
          ctx.beginPath(); ctx.ellipse(0, 0, Sz * (0.26 + i * 0.045), Sz * (0.09 + i * 0.02), 0, 0.3, TAU - 0.5); ctx.stroke();
          ctx.restore();
        }
        glow(cx, cy, Sz * 0.3, [110, 50, 255], 0.3 * a);
        return 0.16 * a + 0.05 * a * Math.sin(t * 6);
      }
    };
    return self;
  }
  // 검 둘레의 3D 에너지 고리 (WARPER 동안만 씬에 붙는다)
  var rings = null, ringsOn = 0;
  function showRings(on) {
    if (on && !rings && THREE) {
      rings = new THREE.Group();
      [[1.5, 0.02, 0xb38cff, 0.4, 0.2], [1.85, 0.014, 0x7a3cff, -0.6, 0.5], [2.2, 0.01, 0xe0ccff, 1.0, -0.3]].forEach(function (d) {
        var m = new THREE.Mesh(new THREE.TorusGeometry(d[0], d[1], 6, 72, Math.PI * 1.6),
          new THREE.MeshBasicMaterial({ color: d[2], transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        m.rotation.set(Math.PI / 2 + d[3], 0, d[4]); var g = new THREE.Group(); g.add(m); rings.add(g);
      });
      rings.visible = false; V.scene.add(rings);
      V.onFrame(function (t, dt) {
        if (!rings.visible) return;
        ringsOn += ((rings.userData.on ? 1 : 0) - ringsOn) * Math.min(1, dt * 6);
        if (!rings.userData.on && ringsOn < 0.02) { rings.visible = false; return; }
        rings.position.copy(V.holder.position); rings.scale.setScalar(0.4 + 0.6 * ringsOn);
        for (var i = 0; i < 3; i++) { rings.children[i].rotation.y += dt * (7 + i * 4) * (i % 2 ? -1 : 1); rings.children[i].children[0].material.opacity = 0.85 * ringsOn; }
      });
    }
    if (rings) { rings.userData.on = on; if (on) rings.visible = true; }
  }

  var FX = {
    deca: { a: [255, 60, 50], b: [255, 170, 90], dur: 2000, rays: 10, flash: 0.5, flashColor: [255, 90, 60], seed: 3 },
    dodeca: { a: [160, 90, 255], b: [225, 190, 255], dur: 2300, squares: 4, dark: 0.55, flash: 0.45, flashColor: [170, 110, 255], warp: 1, seed: 5 },
    hexa: { a: [255, 214, 107], b: [255, 255, 255], dur: 2800, rays: 20, pillar: true, flash: 0.95, size: 1.2, seed: 9 },
    arm: { a: [95, 242, 224], b: [255, 255, 255], dur: 1400, rays: 6, split: 0.75, size: 0.7, seed: 11 },
    boom: { a: [140, 70, 255], b: [235, 215, 255], dur: 1500, split: 0.12, rays: 24, squares: 5, dark: 0.7, flash: 0.9, flashColor: [200, 160, 255], warp: 1, size: 1.5, seed: 13 }
  };

  // ---------------------------------------------------------------- 가방 UI
  var FLASK = '<svg viewBox="0 0 64 64"><path d="M26 8h12v4h-2v12l12 20c3 6-1 12-8 12H24c-7 0-11-6-8-12l12-20V12h-2z" fill="rgba(255,255,255,.08)" stroke="var(--pc)" stroke-width="3" stroke-linejoin="round"/><path d="M21 40h22l5 8c1 3-1 6-5 6H21c-4 0-6-3-5-6z" fill="var(--pc)"/><circle cx="29" cy="46" r="2.4" fill="#fff" opacity=".8"/><circle cx="36" cy="42" r="1.5" fill="#fff" opacity=".8"/></svg>';
  root.innerHTML = '<header class="pt-head"><button type="button" class="pt-x" aria-label="닫기"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button><h2>포션 가방</h2><span class="pt-armed">ABSOLUTE 적용 중</span></header>' +
    '<div class="pt-body"><div class="pt-list"></div><h3>획득 기록</h3><ul class="pt-log"></ul></div><div class="pt-toast"></div>';
  var listEl = root.querySelector('.pt-list'), logEl = root.querySelector('.pt-log'), toastEl = root.querySelector('.pt-toast'), armedEl = root.querySelector('.pt-armed');
  var rows = {}, toastT = 0, isOpen = false;
  S.POTIONS.forEach(function (p) {
    var d = document.createElement('div'); d.className = 'pt-row'; d.style.setProperty('--pc', p.color);
    d.innerHTML = '<div class="pt-icon">' + FLASK + '<b class="pt-n"></b></div><div class="pt-info"><div class="pt-name"></div><div class="pt-title"></div><p class="pt-desc"></p></div><button type="button" class="pt-use">사용</button>';
    d.querySelector('.pt-name').textContent = p.name; d.querySelector('.pt-title').textContent = p.grade + ' · ' + p.title; d.querySelector('.pt-desc').textContent = p.desc;
    var b = d.querySelector('.pt-use');
    b.addEventListener('click', function () { use(p.id); });
    listEl.appendChild(d);
    rows[p.id] = { root: d, n: d.querySelector('.pt-n'), btn: b };
  });
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { toastEl.classList.remove('on'); }, 1800);
  }
  // 사용할 수 없는 까닭 (쓸 수 있으면 null). 버튼 표시와 실제 사용 직전 검사에 똑같이 쓴다.
  function blocked(id) {
    var p = S.potion(id), lv = V.getLevel();
    if (!p) return '알 수 없는 포션';
    if (S.getPotion(id) < 1) return '보유 없음';
    if (running || !P.idle()) return '진행 중';
    if (!P.validLevel(lv)) return '무기 데이터 오류';
    if (p.target) return lv >= p.target ? '+' + p.target + ' 이상' : null;
    if (lv >= P.max) return '최대 강화';
    if (id === 'abs' && S.isArmed()) return '이미 적용 중';
    return null;
  }
  function render() {
    var total = 0;
    S.POTIONS.forEach(function (p) {
      var r = rows[p.id], n = S.getPotion(p.id), why = blocked(p.id);
      total += n;
      r.n.textContent = '×' + n; r.root.classList.toggle('none', n < 1);
      r.btn.disabled = !!why; r.btn.textContent = why || '사용';
    });
    openBtn.textContent = total ? '포션 ' + total : '포션';
    armedEl.hidden = !S.isArmed();
    if (!isOpen) return;
    var log = S.getPotionLog();
    logEl.innerHTML = log.length ? '' : '<li class="empty">아직 획득한 포션이 없습니다</li>';
    log.slice(0, 12).forEach(function (e) {
      var li = document.createElement('li'), d = new Date(e.t), p = S.potion(e.id);
      li.style.setProperty('--pc', p.color);
      li.textContent = ('0' + (d.getMonth() + 1)).slice(-2) + '.' + ('0' + d.getDate()).slice(-2) + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + '  ' + p.name + ' ×' + e.n + ' · ' + e.src;
      logEl.appendChild(li);
    });
  }
  function open() { if (isOpen || running) return; S.close(); if (window.GauntletForge) window.GauntletForge.close(); isOpen = true; root.classList.add('on'); render(); }
  function close() { isOpen = false; root.classList.remove('on'); }
  openBtn.addEventListener('click', function () { isOpen ? close() : open(); });
  root.querySelector('.pt-x').addEventListener('click', close);
  document.getElementById('btn-shop').addEventListener('click', close);
  document.getElementById('btn-forge').addEventListener('click', close);
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

  // ---------------------------------------------------------------- 사용
  function use(id) {
    var why = blocked(id), p = S.potion(id);
    if (why) { toast(p ? p.name + ' — ' + why : why); return false; }
    if (!S.usePotion(id)) { toast('사용할 수 없습니다'); return false; }       // 여기서 수량이 실제로 줄어든다 (ABSOLUTE 는 효과도 함께 걸린다)
    close();
    if (p.target) startJump(p);
    else if (id === 'abs') { P.say('ABSOLUTE POTION — 다음 강화는 반드시 성공합니다', 'ok'); play(energy(FX.arm)); V.state.pop = 0.5; }
    else startWarp();
    return true;
  }
  // 시작 포션: 에너지가 모이는 동안 강화 숫자가 올라가고, 터지는 순간 검이 바뀐다
  function startJump(p) {
    var from = V.getLevel(), o = FX[p.id], t0 = performance.now(), gather = o.dur * 0.6, raised = false;
    P.lock(true);
    P.say(p.name + ' — +' + from + ' → +' + p.target, 'ok');
    lvEl.classList.add('pt-count'); lvEl.style.setProperty('--pc', p.color);
    function finish() { lvEl.classList.remove('pt-count'); P.lock(false); }
    function count() {
      var k = clamp01((performance.now() - t0) / gather);
      if (k < 1) { lvEl.textContent = '+' + Math.min(p.target - 1, Math.floor(from + (p.target - from) * k * k)); requestAnimationFrame(count); return; }
      if (raised) return;
      raised = true;
      if (!P.raise(p.target)) { S.addPotion(p.id, 1, '사용 취소 환불'); P.say('포션을 사용할 수 없어 되돌렸습니다', 'fail'); }      // 단계가 낮아지는 경우는 절대 적용하지 않는다
    }
    play(energy({ a: o.a, b: o.b, dur: o.dur, rays: o.rays, squares: o.squares, pillar: o.pillar, dark: o.dark, flash: o.flash, flashColor: o.flashColor, warp: o.warp, size: o.size, seed: o.seed, done: finish }));
    count();
    setTimeout(function () { if (!raised) { lvEl.textContent = '+' + from; count(); } }, gather + 400);      // 탭이 가려져 프레임이 멈춰도 반드시 적용한다
    setTimeout(finish, o.dur + 600);
  }
  function absoluteHit() { play(lightSpread()); }

  // ---------------------------------------------------------------- WARPER
  var hud = document.getElementById('warp'), running = false;
  hud.innerHTML = '<div class="wp-card"><div class="wp-run"><div class="wp-top"><span class="wp-tag">WARPER</span><span class="wp-cnt"><b>0</b> / 100</span></div>' +
    '<div class="wp-lv">+0</div><div class="wp-bar"><i></i></div><div class="wp-stat"><span class="ok">성공 <b>0</b></span><span class="no">실패 <b>0</b></span><span class="last"></span></div>' +
    '<button type="button" class="wp-cancel">취소</button></div><div class="wp-res"><h3>WARPER 결과</h3><dl></dl><button type="button" class="wp-ok">확인</button></div></div>';
  var h = {
    cnt: hud.querySelector('.wp-cnt b'), lv: hud.querySelector('.wp-lv'), bar: hud.querySelector('.wp-bar i'), ok: hud.querySelector('.ok b'), no: hud.querySelector('.no b'),
    last: hud.querySelector('.last'), cancel: hud.querySelector('.wp-cancel'), dl: hud.querySelector('dl'), done: hud.querySelector('.wp-ok')
  };
  var WARP_MAX = 100, BATCH = 5, BATCH_MS = 170;
  function startWarp() {
    if (running) return;                                  // 중복 실행 방지
    running = true; P.lock(true);
    var start = V.getLevel(), lv = start, res = [], shown = 0, stop = '', cancel = false, t0 = performance.now(), field = play(warpField());
    var st = { ok: 0, kept: 0, back: 0, lost: 0, moon: 0, bless: 0, tickets: 0, ash: 0, coins: 0, abs: false, drops: [], top: start };
    hud.className = 'on run'; h.cnt.textContent = '0'; h.lv.textContent = '+' + start; h.bar.style.width = '0%'; h.ok.textContent = h.no.textContent = '0'; h.last.textContent = '';
    h.cancel.disabled = false; h.cancel.onclick = function () { cancel = true; h.cancel.disabled = true; };
    showRings(true);
    P.say('WARPER — 초고속 자동 강화 중…', 'ok');

    // 계산: 한 묶음(BATCH 회)을 순서대로 계산한 뒤 저장에 한 번에 반영한다. 화면 표시는 아래 draw 가 따로 따라온다.
    function batch() {
      var list = [], cur = lv, tk = S.getTickets(), armed = S.isArmed(), coins = 0, used = 0, ash = 0, sure = false, moon = S.getMoon(), r;
      while (list.length < BATCH && !stop) {
        if (res.length + list.length >= WARP_MAX) stop = '100회 완료';
        else if (cancel) stop = '플레이어 취소';
        else if (!P.validLevel(cur)) stop = '무기 데이터 오류';
        else if (cur >= P.max) stop = '최대 강화 도달';
        else {
          r = P.resolve(cur, tk - used, armed && !sure, moon);
          if (r.sure) sure = true;
          coins += r.gain; used += r.tickets; ash += r.ash; cur = r.to; list.push(r);
        }
      }
      if (list.length) {
        var drops = S.settle({ coins: coins, tickets: used, ash: ash, absolute: sure, attempts: list.length, level: cur, moon: moon });
        if (!drops) stop = '유효하지 않은 요청';             // 저장 상태와 맞지 않으면 이 묶음은 버린다
        else {
          lv = cur; st.coins += coins; st.tickets += used; st.ash += ash; if (sure) st.abs = true; st.drops = st.drops.concat(drops);
          for (var i = 0; i < list.length; i++) res.push(list[i]);
        }
      }
      if (!stop) setTimeout(batch, BATCH_MS);
    }
    // 표시: 프레임마다 결과를 하나씩 넘긴다
    function draw() {
      if (shown < res.length) {
        var r = res[shown++];
        if (r.ok) st.ok++; else if (r.back) st.back++; else if (r.kept) st.kept++; else st.lost++;
        if (r.omen) st.moon++; if (r.omen === 'yes') st.bless++;
        if (r.to > st.top) st.top = r.to;
        h.cnt.textContent = shown; h.lv.textContent = '+' + r.to; lvEl.textContent = '+' + r.to; h.bar.style.width = (shown / WARP_MAX * 100) + '%';
        h.ok.textContent = st.ok; h.no.textContent = st.kept + st.back + st.lost;
        h.last.textContent = r.ok ? '+' + r.from + ' → +' + r.to + ' 성공' : r.back ? '+' + r.from + ' 실패 · 되감기' : (r.kept ? '+' + r.from + ' 실패 · 방지' : '+' + r.from + ' 소멸');
        h.last.className = 'last ' + (r.ok ? 'ok' : 'no'); h.lv.className = 'wp-lv ' + (r.ok ? 'ok' : 'no');
        if (r.ok) V.state.pop = Math.max(V.state.pop, 0.25);
      }
      if (stop && shown >= res.length) { finish(); return; }
      requestAnimationFrame(draw);
    }
    var finished = false;
    function finish() {
      if (finished) return; finished = true;
      var full = res.length >= WARP_MAX, secs = (performance.now() - t0) / 1000;
      field.out = performance.now(); showRings(false); h.cancel.disabled = true;
      if (full) play(energy(FX.boom)); else V.state.pop = 0.6;
      P.set(lv);                                          // 최종 단계를 검에 반영
      setTimeout(function () {
        var used = 'WARPER ×1' + (st.abs ? ', ABSOLUTE ×1' : ''), got = {};
        st.drops.forEach(function (id) { got[id] = (got[id] || 0) + 1; });
        var gotText = Object.keys(got).map(function (id) { return S.potion(id).name + ' ×' + got[id]; }).join(', ');
        var rowsHtml = [['총 강화 시도', res.length + '회'], ['성공', st.ok + '회'], ['실패', (st.kept + st.back + st.lost) + '회 (방지 ' + st.kept + (st.back ? ' · 되감기 ' + st.back : '') + ' · 소멸 ' + st.lost + ')'],
          ['시작 단계', '+' + start], ['최종 단계', '+' + lv], ['최고 단계', '+' + st.top], ['사용한 포션', used], ['방지권 사용', st.tickets + '장'],
          ['획득 코인', fmt(st.coins)], ['소멸의 재', fmt(st.ash)]].concat(st.moon ? [['월화의 축복', '만월 ' + st.moon + '회 중 ' + st.bless + '회']] : [], [ ['획득 포션', gotText || '없음'], ['소요 시간', secs.toFixed(1) + '초'], ['종료 사유', stop]]);
        h.dl.innerHTML = '';
        rowsHtml.forEach(function (r) { var dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = r[0]; dd.textContent = r[1]; h.dl.appendChild(dt); h.dl.appendChild(dd); });
        hud.className = 'on res';
        P.say('WARPER 종료 — +' + start + ' → +' + lv + ' (' + res.length + '회 · ' + stop + ')', lv >= start ? 'ok' : 'fail');
        running = false; P.lock(false); render();
        api.last = { attempts: res.length, ok: st.ok, fail: st.kept + st.back + st.lost, start: start, end: lv, reason: stop, seconds: secs, tickets: st.tickets, coins: st.coins };
      }, full ? 1100 : 350);
    }
    batch(); draw();
    (function watchdog() { if (finished) return; if (stop && shown < res.length) { while (shown < res.length) draw(); } setTimeout(watchdog, 1500); })();     // 탭이 가려져 프레임이 멈춰도 끝까지 표시한다
  }
  h.done.addEventListener('click', function () { hud.className = ''; });

  S.onChange(render);
  var api = window.Potions = { open: open, close: close, use: use, blocked: blocked, absoluteHit: absoluteHit, isRunning: function () { return running; }, last: null };
  render();
})();
