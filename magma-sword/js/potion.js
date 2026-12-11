/*
 * potion.js — 포션 가방(인벤토리 UI) · 포션 사용 연출 · WARPER 자동 강화
 *   재고 · 저장 · 차감은 shop.js (Shop.usePotion · settle), 강화 계산과 단계 변경은 main.js (SwordViewer.potion) 가 맡는다.
 *   이 파일은 "언제 써도 되는가"를 다시 확인한 뒤 그 둘을 순서대로 부르고, 화면 연출을 얹는다.
 *     Potions.use(id)        포션 사용 (성공하면 true). 조건이 안 맞으면 아무것도 바꾸지 않는다.
 *     Potions.canUse(id)     { ok, why } — 사용 가능 여부와 불가 사유
 *     Potions.absoluteHit()  ABSOLUTE 로 강화에 성공한 순간의 연출 (main.js 가 부른다)
 *     Potions.cancelWarp()   WARPER 중단
 *   연출이 끝나면 window 에 'potion:done' 이벤트를 보낸다 (detail: { id, ... } — WARPER 는 결과 요약).
 */
(function () {
  'use strict';
  var THREE = window.THREE, Shop = window.Shop, V = window.SwordViewer, P = V && V.potion;
  var btn = document.getElementById('btn-potion'), root = document.getElementById('potions');
  if (!Shop || !Shop.POTIONS || !P || !btn || !root) return;
  var LOW = !!(window.PERF && window.PERF.low), TAU = Math.PI * 2;
  var viewer = document.getElementById('viewer'), lvEl = document.getElementById('lv');
  var MAX_TRIES = 100, BATCH = 5, BATCH_MS = 175, STEP_MS = BATCH_MS / BATCH;      // WARPER: 5회씩 계산 · 저장하고, 화면은 1회씩 따라간다

  function fmt(n) { return n.toLocaleString('ko-KR'); }
  function ss(a, b, x) { var v = Math.min(1, Math.max(0, (x - a) / (b - a))); return v * v * (3 - 2 * v); }
  function rgba(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')';
  }
  function mk(tag, cls, parent) { var e = document.createElement(tag); if (cls) e.className = cls; (parent || document.body).appendChild(e); return e; }

  // ------------------------------------------------------------------
  // 사용 조건 — 버튼 표시와 실제 사용이 같은 검사를 쓴다
  // ------------------------------------------------------------------
  var running = false;            // 포션 연출 · WARPER 가 하나라도 진행 중이면 다른 포션을 쓸 수 없다
  function canUse(id) {
    var p = Shop.potion(id), lv = V.getLevel();
    if (!p) return { ok: false, why: '알 수 없는 포션입니다' };
    if (Shop.getPotion(id) < 1) return { ok: false, why: '보유한 포션이 없습니다' };
    if (running || !P.idle()) return { ok: false, why: '강화 · 연출 중에는 사용할 수 없습니다' };
    if (!P.validLevel(lv)) return { ok: false, why: '무기 데이터 오류' };
    if (p.target) return lv < p.target ? { ok: true, why: '+' + lv + ' → +' + p.target } : { ok: false, why: '이미 +' + p.target + ' 이상입니다' };
    if (lv >= P.max) return { ok: false, why: '최대 강화 상태입니다' };
    if (id === 'abs' && Shop.isArmed()) return { ok: false, why: '이미 효과가 적용되어 있습니다' };
    return { ok: true, why: id === 'abs' ? '다음 강화 1회 100%' : '최대 ' + MAX_TRIES + '회 자동 강화' };
  }

  // ------------------------------------------------------------------
  // 포션 가방 UI
  // ------------------------------------------------------------------
  var GLYPH = { deca: '10', dodeca: '12', hexa: '16', abs: 'A', warp: 'W' };
  function icon(p) {
    return '<svg viewBox="0 0 64 64" width="52" height="52" aria-hidden="true"><path d="M26 8h12v4h-2v12l12 20c3 6-1 12-8 12H24c-7 0-11-6-8-12l12-20V12h-2z" fill="rgba(255,255,255,0.08)" stroke="' + p.color +
      '" stroke-width="3" stroke-linejoin="round"/><path d="M22 38h20l6 10c1 3-1 6-5 6H21c-4 0-6-3-5-6z" fill="' + p.color + '"/><text x="32" y="51" text-anchor="middle" font-size="12" font-weight="800" fill="#0b0c12" font-family="system-ui,sans-serif">' +
      GLYPH[p.id] + '</text></svg>';
  }
  root.innerHTML =
    '<header class="pt-head"><button type="button" class="fg-x" aria-label="닫기"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>' +
    '<h2>포션 가방</h2><span class="pt-armed" hidden>ABSOLUTE 적용 중 · 다음 강화 100%</span></header>' +
    '<div class="pt-body"><div class="pt-list"></div><h3>획득 기록</h3><ul class="pt-log"></ul></div><div class="fg-toast"></div>';
  var el = { list: root.querySelector('.pt-list'), log: root.querySelector('.pt-log'), armed: root.querySelector('.pt-armed'), toast: root.querySelector('.fg-toast') };
  var cards = {}, isOpen = false, toastT = 0, lastTotal = -1, sig = '';
  Shop.POTIONS.forEach(function (p) {
    var c = mk('div', 'pt-card', el.list); c.style.setProperty('--pc', p.color);
    c.innerHTML = '<div class="pt-icon">' + icon(p) + '</div><div class="pt-info"><div class="pt-name"><b></b><span class="pt-grade"></span></div>' +
      '<div class="pt-title"></div><div class="pt-desc"></div><div class="pt-why"></div></div>' +
      '<div class="pt-side"><span class="pt-n"></span><button type="button" class="pt-use">사용</button></div>';
    c.querySelector('.pt-name b').textContent = p.name; c.querySelector('.pt-grade').textContent = p.grade;
    c.querySelector('.pt-title').textContent = p.title; c.querySelector('.pt-desc').textContent = p.desc;
    cards[p.id] = { box: c, n: c.querySelector('.pt-n'), why: c.querySelector('.pt-why'), use: c.querySelector('.pt-use') };
    cards[p.id].use.addEventListener('click', function () { if (!use(p.id)) toast(canUse(p.id).why); });
  });
  function toast(msg) {
    el.toast.textContent = msg; el.toast.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { el.toast.classList.remove('on'); }, 1800);
  }
  function render() {
    var total = 0;
    Shop.POTIONS.forEach(function (p) {
      var n = Shop.getPotion(p.id), c = cards[p.id], u = canUse(p.id);
      total += n;
      c.n.textContent = '×' + fmt(n); c.why.textContent = u.why;
      c.use.disabled = !u.ok; c.box.classList.toggle('off', !u.ok); c.box.classList.toggle('none', n < 1);
    });
    btn.textContent = total ? '포션 ' + fmt(total) : '포션';
    if (lastTotal >= 0 && total > lastTotal) { btn.classList.remove('new'); void btn.offsetWidth; btn.classList.add('new'); }      // 새로 얻으면 버튼이 반짝인다
    lastTotal = total;
    el.armed.hidden = !Shop.isArmed();
    document.body.classList.toggle('armed', Shop.isArmed());
    if (!isOpen) return;
    el.log.innerHTML = '';
    var log = Shop.getPotionLog();
    if (!log.length) mk('li', 'pt-empty', el.log).textContent = '아직 획득한 포션이 없습니다. 상점에서 원석으로 사거나, 강화 중 낮은 확률로 얻습니다.';
    log.forEach(function (e) {
      var p = Shop.potion(e.id), li = mk('li', '', el.log); li.style.setProperty('--pc', p.color);
      mk('i', '', li); mk('b', '', li).textContent = p.name + ' ×' + e.n; mk('span', '', li).textContent = e.src;
      mk('time', '', li).textContent = e.t ? new Date(e.t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    });
  }
  function open() {
    if (isOpen || running) return;
    Shop.close(); if (window.GauntletForge) window.GauntletForge.close();
    isOpen = true; root.classList.add('on'); render();
  }
  function close() { isOpen = false; root.classList.remove('on'); }
  btn.addEventListener('click', function () { isOpen ? close() : open(); });
  root.querySelector('.fg-x').addEventListener('click', close);
  document.getElementById('btn-shop').addEventListener('click', close);
  document.getElementById('btn-forge').addEventListener('click', close);
  window.addEventListener('keydown', function (e) { if (e.key !== 'Escape') return; if (warp) cancelWarp(); else close(); });
  Shop.onChange(render);
  V.onFrame(function () {         // 강화 단계 · 잠금 상태가 바뀌면 사용 가능 여부를 다시 그린다 (main.js 에 단계 변경 알림이 따로 없다)
    if (!isOpen) return;
    var s = V.getLevel() + '|' + P.idle() + '|' + running;
    if (s !== sig) { sig = s; render(); }
  });

  // ------------------------------------------------------------------
  // 연출 캔버스 — 화면 전체를 덮는 2D 층. 연출이 있을 때만 돈다.
  // ------------------------------------------------------------------
  var cv = mk('canvas'); cv.id = 'pfx';
  var g = cv.getContext('2d'), fx = [], raf = 0;
  var block = mk('div'); block.id = 'pblock';             // 연출 중에는 뒤의 버튼을 누를 수 없다
  function addFx(dur, draw, marks, onEnd) {               // marks: [[초, 함수]] — 그 시각에 한 번 실행 (연출이 끝나면 남은 것도 반드시 실행)
    var f = { t0: performance.now(), dur: dur, draw: draw, marks: (marks || []).slice(), end: onEnd, dead: false };
    fx.push(f);
    if (!raf) { cv.style.display = 'block'; raf = requestAnimationFrame(tick); }
    return f;
  }
  function tick(now) {
    var w = cv.clientWidth, h = cv.clientHeight, pr = window.PERF ? window.PERF.pr(2) : 1, i, f, t;
    if (cv.width !== Math.floor(w * pr) || cv.height !== Math.floor(h * pr)) { cv.width = Math.floor(w * pr); cv.height = Math.floor(h * pr); }
    g.setTransform(pr, 0, 0, pr, 0, 0); g.clearRect(0, 0, w, h);
    for (i = 0; i < fx.length; i++) {
      f = fx[i]; t = (now - f.t0) / 1000;
      while (f.marks.length && (t >= f.marks[0][0] || t >= f.dur || f.dead)) f.marks.shift()[1]();
      if (t >= f.dur || f.dead) { fx.splice(i--, 1); if (f.end) f.end(); continue; }
      g.save(); g.globalCompositeOperation = 'lighter'; f.draw(t, w, h, now); g.restore();
    }
    if (fx.length) raf = requestAnimationFrame(tick); else { raf = 0; cv.style.display = 'none'; }
  }
  // 그리기 도구
  function glow(x, y, r, col, a) {
    if (r <= 0.5 || a <= 0.003) return;
    var gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rgba(col, a)); gr.addColorStop(0.35, rgba(col, a * 0.4)); gr.addColorStop(1, rgba(col, 0));
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  function ring(x, y, r, lw, col, a, sides, rot) {        // sides 가 있으면 다각형
    if (r <= 0.5 || a <= 0.003) return;
    g.strokeStyle = rgba(col, a); g.lineWidth = lw; g.beginPath();
    if (!sides) g.arc(x, y, r, 0, TAU);
    else for (var i = 0; i <= sides; i++) { var an = i / sides * TAU + (rot || 0); g[i ? 'lineTo' : 'moveTo'](x + Math.cos(an) * r, y + Math.sin(an) * r); }
    g.stroke();
  }
  function arc(x, y, r, lw, col, a, from, len) {
    if (r <= 0.5 || a <= 0.003) return;
    g.strokeStyle = rgba(col, a); g.lineWidth = lw; g.lineCap = 'round'; g.beginPath(); g.arc(x, y, r, from, from + len); g.stroke();
  }
  function rays(x, y, n, len, wid, rot, col, a) {
    if (len <= 1 || a <= 0.003) return;
    var gr = g.createRadialGradient(x, y, 0, x, y, len);
    gr.addColorStop(0, rgba(col, a)); gr.addColorStop(1, rgba(col, 0)); g.fillStyle = gr;
    for (var i = 0; i < n; i++) {
      var an = i / n * TAU + rot, l = len * (i % 2 ? 0.62 : 1);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(an - wid) * l, y + Math.sin(an - wid) * l); g.lineTo(x + Math.cos(an + wid) * l, y + Math.sin(an + wid) * l); g.closePath(); g.fill();
    }
  }
  function streak(x, y, len, th, col, a) {                // 가로로 길게 뻗는 렌즈 빛줄기
    if (len <= 1 || a <= 0.003) return;
    var gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, rgba('#ffffff', a)); gr.addColorStop(0.25, rgba(col, a * 0.8)); gr.addColorStop(1, rgba(col, 0));
    g.save(); g.translate(x, y); g.scale(len, th); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill(); g.restore();
  }
  function shade(w, h, col, a) {                          // 가장자리를 어둡게(또는 색으로) 덮는다 — 검은 가운데에 그대로 보인다
    if (a <= 0.003) return;
    var gr = g.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.18, w / 2, h * 0.45, Math.max(w, h) * 0.75);
    gr.addColorStop(0, rgba(col, 0)); gr.addColorStop(1, rgba(col, a));
    g.save(); g.globalCompositeOperation = 'source-over'; g.fillStyle = gr; g.fillRect(0, 0, w, h); g.restore();
  }
  function wash(w, h, col, a) { if (a > 0.003) { g.fillStyle = rgba(col, a); g.fillRect(0, 0, w, h); } }
  function label(x, y, S, big, small, col, a) {
    if (a <= 0.003) return;
    g.save(); g.globalCompositeOperation = 'source-over'; g.globalAlpha = Math.min(1, a); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = col; g.shadowBlur = S * 0.05; g.fillStyle = '#fff';
    g.font = '900 ' + Math.round(S * 0.17) + 'px "Arial Black", "Segoe UI Black", system-ui, sans-serif'; g.fillText(big, x, y);
    g.shadowBlur = S * 0.02; g.font = '700 ' + Math.max(11, Math.round(S * 0.032)) + 'px system-ui, sans-serif';
    g.fillText(small.split('').join(String.fromCharCode(8202)), x, y + S * 0.125);
    g.restore();
  }
  var FLASK = window.Path2D ? new Path2D('M26 8h12v4h-2v12l12 20c3 6-1 12-8 12H24c-7 0-11-6-8-12l12-20V12h-2z') : null;
  function flask(x, y, s, col, a) {                       // 포션 사용: 병이 떠올라 빛으로 흩어진다
    if (!FLASK || a <= 0.003) return;
    glow(x, y, s * 1.3, col, a * 0.7);
    g.save(); g.globalCompositeOperation = 'source-over'; g.globalAlpha = Math.min(1, a);
    g.translate(x - 32 * s / 40, y - 32 * s / 40); g.scale(s / 40, s / 40);
    g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.lineJoin = 'round'; g.fill(FLASK); g.stroke(FLASK); g.restore();
  }
  function seeds(n) { var a = []; for (var i = 0; i < n; i++) a.push([Math.random(), Math.random(), Math.random(), Math.random()]); return a; }

  // 공간 왜곡 — 뷰어 캔버스를 일그러뜨린다. 고사양은 SVG 변위 필터까지, 저사양은 확대 · 기울임만.
  var svgNS = 'http://www.w3.org/2000/svg', disp = null;
  if (!LOW) {
    var svg = document.createElementNS(svgNS, 'svg'); svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.style.position = 'absolute';
    svg.innerHTML = '<filter id="pwarp" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.02" numOctaves="2" seed="3" result="n"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="n" scale="0" xChannelSelector="R" yChannelSelector="G"/></filter>';
    document.body.appendChild(svg); disp = svg.querySelector('feDisplacementMap');
  }
  function distort(k, now, hue) {
    if (k <= 0.004) { viewer.style.transform = viewer.style.filter = ''; return; }
    var s = now / 1000;
    viewer.style.transform = 'scale(' + (1 + 0.07 * k + 0.012 * k * Math.sin(s * 9)) + ') rotate(' + (0.9 * k * Math.sin(s * 5.3)).toFixed(3) + 'deg) skewX(' + (1.6 * k * Math.sin(s * 7.1)).toFixed(3) + 'deg)';
    if (disp) { disp.setAttribute('scale', (70 * k).toFixed(1)); viewer.style.filter = 'url(#pwarp) hue-rotate(' + Math.round((hue || 0) * k) + 'deg)'; }
  }

  // ------------------------------------------------------------------
  // 시작 포션 (DECA · DODECA · HEXADECA) — 기운이 모였다가 터지는 순간 단계가 오른다
  // ------------------------------------------------------------------
  var STYLE = {
    deca: { dur: 2.4, peak: 1.35, c1: '#ff3b30', c2: '#ffb199', dark: '#2a0303', sub: 'DECA · 10강의 시작' },
    dodeca: { dur: 2.9, peak: 1.7, c1: '#a66bff', c2: '#e6d4ff', dark: '#0d0326', sub: 'DODECA · 12강의 시작' },
    hexa: { dur: 3.6, peak: 2.1, c1: '#ffd66b', c2: '#ffffff', dark: '#1c1403', sub: 'HEXADECA · 16강의 시작' }
  };
  function startFx(p, from, done) {
    var st = STYLE[p.id], N = LOW ? 36 : 90, pt = seeds(N), em = seeds(LOW ? 18 : 40), shown = from, raised = false;
    function raise() { raised = P.raise(p.target, true); }
    addFx(st.dur, function (t, w, h, now) {
      var S = Math.min(w, h), cx = w / 2, cy = h * 0.45, u = Math.min(1, t / st.peak), v = Math.max(0, (t - st.peak) / (st.dur - st.peak)), i, s, an, r;
      var live = ss(0, 0.3, t) * (1 - ss(0.75, 1, v)), boom = t >= st.peak ? 1 - v : 0;
      shade(w, h, st.dark, 0.85 * live);
      flask(cx, cy - S * 0.1 * ss(0, 0.5, t), S * (0.07 + 0.05 * ss(0, 0.5, t)), st.c1, ss(0, 0.12, t) * (1 - ss(0.4, 0.62, t)));

      // 단계 숫자가 목표까지 빠르게 올라간다
      var lv = t < st.peak ? Math.min(p.target - 1, from + Math.floor((p.target - from) * ss(0.45, st.peak, t))) : p.target;
      if (lv !== shown && lv > shown) { shown = lv; lvEl.textContent = '+' + lv; lvEl.classList.remove('tick'); void lvEl.offsetWidth; lvEl.classList.add('tick'); }

      if (p.id === 'deca') {                              // 붉은 기운: 아래에서 솟는 불티 + 안으로 빨려 드는 소용돌이
        for (i = 0; i < em.length; i++) {
          s = em[i]; r = (s[2] + t * (0.35 + s[1] * 0.5)) % 1;
          glow(cx + (s[0] - 0.5) * w * 0.7 * (1 - 0.5 * r), h - r * h * 0.9, 2 + s[3] * 5, st.c1, (1 - r) * live * 0.9);
        }
        glow(cx, h, S * 0.7, st.c1, 0.25 * live * (0.85 + 0.15 * Math.sin(t * 9)));
      }
      if (p.id === 'dodeca') {                            // 보라 왜곡: 엇갈려 도는 끊긴 고리 + 안으로 조여 드는 물결
        distort(Math.sin(Math.PI * Math.min(1, t / (st.peak + 0.5))) * (t < st.peak + 0.5 ? 1 : 0), now, 40);
        for (i = 0; i < 3; i++) {
          r = S * (0.16 + i * 0.09) * (1 - 0.35 * u * u) * (1 + 2.5 * (1 - boom) * (t >= st.peak ? 1 : 0));
          arc(cx, cy, r, 2.5 - i * 0.5, i % 2 ? st.c2 : st.c1, 0.8 * live, t * (i % 2 ? -2.6 : 2) * (1 + u * 2) + i, 1.9);
          arc(cx, cy, r, 2.5 - i * 0.5, st.c1, 0.5 * live, t * (i % 2 ? -2.6 : 2) * (1 + u * 2) + i + Math.PI, 1.2);
        }
        if (t < st.peak) for (i = 0; i < 3; i++) { r = 1 - ((t * 0.9 + i / 3) % 1); ring(cx, cy, S * 0.55 * r, 1.2, st.c1, 0.45 * (1 - r) * live); }
      }
      if (p.id === 'hexa') {                              // 금빛 · 흰빛: 하늘에서 내리는 빛기둥 + 도는 빛살 + 겹후광 + 내려앉는 빛알
        var pw = S * (0.06 + 0.2 * ss(0.3, st.peak, t)) * (1 + 1.5 * boom), pg = g.createLinearGradient(cx - pw, 0, cx + pw, 0);
        pg.addColorStop(0, rgba(st.c1, 0)); pg.addColorStop(0.5, rgba(st.c2, 0.55 * live)); pg.addColorStop(1, rgba(st.c1, 0));
        g.fillStyle = pg; g.fillRect(cx - pw, 0, pw * 2, h);
        rays(cx, cy, 16, S * (0.3 + 0.5 * u) * (1 + boom), 0.03, t * 0.35, st.c1, 0.5 * live);
        ring(cx, cy, S * 0.2 * (1 + 0.1 * Math.sin(t * 3)), 2, st.c2, 0.7 * live * u); ring(cx, cy, S * 0.245, 1, st.c1, 0.6 * live * u);
        for (i = 0; i < em.length; i++) {
          s = em[i]; r = (s[2] + t * (0.2 + s[1] * 0.25)) % 1;
          glow(cx + (s[0] - 0.5) * S * 0.9, r * h * 0.8, 1.5 + s[3] * 3.5, i % 3 ? st.c1 : st.c2, Math.sin(Math.PI * r) * live);
        }
      }

      // 공통: 모여드는 알갱이 → 중심 광채 → 폭발
      for (i = 0; i < N; i++) {
        s = pt[i];
        if (t < st.peak) { r = S * (0.12 + s[1] * 0.5) * (1 - u * u); an = s[0] * TAU + u * (2 + s[2] * 5); }
        else { r = S * (0.02 + (0.25 + s[1] * 0.9) * (1 - boom * boom)); an = s[0] * TAU + s[2]; }
        glow(cx + Math.cos(an) * r, cy + Math.sin(an) * r * 0.85, 2 + s[3] * 4, i % 4 ? st.c1 : st.c2, (t < st.peak ? u : boom) * 0.95);
      }
      glow(cx, cy, S * (0.06 + 0.2 * u * u) * (1 + 2.2 * (1 - boom) * (t >= st.peak ? 1 : 0)), st.c1, (0.45 + 0.55 * u) * (t < st.peak ? live : boom));
      glow(cx, cy, S * 0.07 * u, '#ffffff', u * (t < st.peak ? 1 : boom));
      if (t >= st.peak) {
        var sides = p.id === 'dodeca' ? 6 : 0;
        ring(cx, cy, S * (0.08 + 0.95 * v), 3, st.c2, boom, sides, t); ring(cx, cy, S * (0.04 + 0.6 * v), 1.5, st.c1, boom, sides, -t);
        if (p.id === 'hexa') { rays(cx, cy, 16, S * (0.4 + 0.9 * ss(0, 0.25, v)), 0.012, Math.PI / 16, st.c2, boom); ring(cx, cy, S * (0.02 + 1.3 * v), 5, st.c1, boom * 0.7); }
        streak(cx, cy, S * (0.5 + 0.6 * v), 2 + 5 * boom, st.c1, boom);
        wash(w, h, p.id === 'hexa' ? '#ffffff' : st.c1, (p.id === 'hexa' ? 0.85 : 0.5) * Math.pow(1 - ss(0, 0.35, v), 2));
        label(cx, cy, S, '+' + p.target, st.sub, st.c1, ss(0.02, 0.18, v) * (1 - ss(0.7, 0.95, v)));
      }
    }, [[st.peak, raise]], function () { distort(0); lvEl.classList.remove('tick'); done(raised); });
  }

  // ------------------------------------------------------------------
  // ABSOLUTE — 사용: 중앙에 에너지 핵이 맺힌다 / 강화 성공: 빛이 화면 전체로 번진다
  // ------------------------------------------------------------------
  var ABS = { c1: '#5ff2e0', c2: '#ffffff', dark: '#021a1c' };
  function armFx(done) {
    var ln = seeds(LOW ? 14 : 28);
    addFx(1.9, function (t, w, h) {
      var S = Math.min(w, h), cx = w / 2, cy = h * 0.45, live = ss(0, 0.25, t) * (1 - ss(1.45, 1.9, t)), u = ss(0.2, 1.2, t), i, s, an, r;
      shade(w, h, ABS.dark, 0.8 * live);
      flask(cx, cy - S * 0.1 * ss(0, 0.5, t), S * (0.07 + 0.05 * ss(0, 0.5, t)), ABS.c1, ss(0, 0.12, t) * (1 - ss(0.4, 0.62, t)));
      for (i = 0; i < ln.length; i++) {                   // 핵으로 빨려 드는 가는 빛줄
        s = ln[i]; an = s[0] * TAU; r = S * (0.6 - 0.55 * ((s[1] + t * (0.8 + s[2])) % 1));
        g.strokeStyle = rgba(i % 2 ? ABS.c1 : ABS.c2, 0.7 * live); g.lineWidth = 1.2; g.beginPath();
        g.moveTo(cx + Math.cos(an) * r, cy + Math.sin(an) * r); g.lineTo(cx + Math.cos(an) * (r + S * 0.06), cy + Math.sin(an) * (r + S * 0.06)); g.stroke();
      }
      ring(cx, cy, S * (0.34 - 0.2 * u), 1.5, ABS.c1, 0.8 * live); ring(cx, cy, S * 0.11 * (1 + 0.06 * Math.sin(t * 14)), 2.5, ABS.c2, u * live);
      glow(cx, cy, S * (0.1 + 0.16 * u), ABS.c1, 0.9 * live); glow(cx, cy, S * 0.08 * u, ABS.c2, live);
      streak(cx, cy, S * 0.55 * u, 2.5, ABS.c1, 0.9 * live);
      label(cx, cy + S * 0.24, S * 0.5, '100%', 'ABSOLUTE · 다음 강화 반드시 성공', ABS.c1, ss(0.7, 1.0, t) * (1 - ss(1.5, 1.85, t)));
    }, null, done);
  }
  function absoluteHit() {
    var pt = seeds(LOW ? 30 : 70);
    addFx(1.9, function (t, w, h) {
      var S = Math.min(w, h), D = Math.sqrt(w * w + h * h), cx = w / 2, cy = h * 0.45, v = t / 1.9, e = 1 - Math.pow(1 - v, 3), a = 1 - ss(0.45, 1, v), i, s, an, r;
      glow(cx, cy, D * (0.1 + 0.95 * e), ABS.c1, 0.75 * a);              // 화면 끝까지 번지는 청록빛
      glow(cx, cy, D * (0.05 + 0.6 * e), ABS.c2, 0.9 * a);
      for (i = 0; i < 3; i++) ring(cx, cy, D * 0.6 * Math.max(0, e - i * 0.12), 3 - i, i ? ABS.c1 : ABS.c2, a);
      rays(cx, cy, 24, D * 0.7 * e, 0.01, 0.2, ABS.c2, 0.6 * a);
      streak(cx, cy, w * 0.6 * e, 3 + 6 * a, ABS.c1, a);
      for (i = 0; i < pt.length; i++) { s = pt[i]; an = s[0] * TAU; r = D * 0.55 * e * (0.3 + s[1]); glow(cx + Math.cos(an) * r, cy + Math.sin(an) * r, 2 + s[2] * 4, i % 2 ? ABS.c1 : ABS.c2, a); }
      wash(w, h, '#ffffff', 0.8 * Math.pow(1 - ss(0, 0.3, v), 2));
      label(cx, cy, S, 'ABSOLUTE', '확률을 넘어선 강화 성공', ABS.c1, ss(0.03, 0.15, v) * (1 - ss(0.6, 0.9, v)));
    });
  }

  // ------------------------------------------------------------------
  // WARPER — 최대 100회 자동 강화
  //   계산: main.js 의 resolve() 를 그대로 써서 5회씩 순서대로 굴리고, 묶음마다 Shop.settle() 로 한 번에 저장한다.
  //   화면: 저장이 끝난 결과만 1회씩 빠르게 따라가며 보여 준다 (검 모델은 끝났을 때 한 번만 바꾼다).
  //   중단: 100회 완료 · 취소 · 최대 강화 도달 · 무기 데이터 오류 · 저장 거절(유효하지 않은 요청)
  // ------------------------------------------------------------------
  var WC = { c1: '#8b5cff', c2: '#d9c8ff', dark: '#05010f' };
  var STOP = { done: '100회 완료', cancel: '플레이어 취소', max: '최대 강화 도달', error: '무기 데이터 오류로 중단', invalid: '유효하지 않은 요청으로 중단' };
  var warp = null, rings3d = null;
  var hud = mk('div'); hud.id = 'warp-hud';
  hud.innerHTML = '<div class="wh-top"><span class="wh-tag">WARPER</span><span class="wh-count"><b>0</b> / ' + MAX_TRIES + '</span><span class="wh-last"></span></div>' +
    '<div class="wh-lv">+0</div><div class="wh-bar"><i></i></div>' +
    '<div class="wh-stat"><span class="ok">성공 <b>0</b></span><span class="kp">방지 <b>0</b></span><span class="ng">소멸 <b>0</b></span><button type="button" class="wh-cancel">중단 (Esc)</button></div>';
  var hq = { count: hud.querySelector('.wh-count b'), last: hud.querySelector('.wh-last'), lv: hud.querySelector('.wh-lv'), bar: hud.querySelector('.wh-bar i'),
    ok: hud.querySelector('.ok b'), kp: hud.querySelector('.kp b'), ng: hud.querySelector('.ng b'), cancel: hud.querySelector('.wh-cancel') };
  hq.cancel.addEventListener('click', cancelWarp);
  var card = mk('div'); card.id = 'warp-result';
  card.innerHTML = '<div class="wr-box"><div class="wr-tag">WARPER POTION</div><h2></h2><p class="wr-why"></p><dl></dl><button type="button" class="wr-ok">확인</button></div>';
  card.querySelector('.wr-ok').addEventListener('click', closeResult);

  function ringsOn(on) {          // 검 둘레를 빠르게 도는 3D 에너지 고리
    if (!THREE) return;
    if (!rings3d) {
      rings3d = new THREE.Group(); rings3d.position.set(0, 2.2, 0); rings3d.visible = false; rings3d.userData.k = 0;
      [[2.0, 0xa97bff], [2.45, 0x6a3cff], [2.9, 0xe0d0ff]].forEach(function (d, i) {
        var m = new THREE.Mesh(new THREE.TorusGeometry(d[0], 0.022 + i * 0.006, 6, LOW ? 48 : 96, Math.PI * 1.6),
          new THREE.MeshBasicMaterial({ color: d[1], transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        m.rotation.set(Math.PI / 2 + (i - 1) * 0.5, i * 0.7, 0); rings3d.add(m);
      });
      V.scene.add(rings3d);
      V.onFrame(function (t, dt) {
        var k = rings3d.userData.k += ((rings3d.userData.on ? 1 : 0) - rings3d.userData.k) * Math.min(1, dt * 5);
        rings3d.visible = k > 0.01;
        if (!rings3d.visible) return;
        rings3d.scale.setScalar(0.4 + 0.6 * k);
        rings3d.children.forEach(function (m, i) { m.rotation.z += dt * (7 + i * 3) * (i % 2 ? -1 : 1); m.rotation.y += dt * (0.8 + i * 0.4); m.material.opacity = k; });
      });
    }
    rings3d.userData.on = on;
  }

  function startWarp() {
    var from = V.getLevel(), run = warp = {
      from: from, lv: from, peak: from, tk: Shop.getTickets(), armed: Shop.isArmed(), res: [], shown: 0, ok: 0, kept: 0, lost: 0,
      coins: 0, tkUsed: 0, drops: [], absUsed: false, stop: null, cancel: false, t0: performance.now(), tShow: 0, timer: 0, pulse: 0, pulseCol: WC.c1, fin: false
    };
    var st = seeds(LOW ? 40 : 110);
    hq.count.textContent = '0'; hq.lv.textContent = '+' + from; hq.bar.style.width = '0%'; hq.last.textContent = ''; hq.last.className = 'wh-last';
    hq.ok.textContent = hq.kp.textContent = hq.ng.textContent = '0'; hq.cancel.disabled = false;
    hud.classList.add('on'); ringsOn(true);
    P.say('WARPER — 자동 강화 중…', 'ok');
    run.fx = addFx(Infinity, function (t, w, h, now) {
      var S = Math.min(w, h), cx = w / 2, cy = h * 0.45, k = ss(0, 0.5, t), i, s, an, f, r;
      showResults(run, now);
      distort(0.45 * k + 0.5 * run.pulse, now, 60);
      shade(w, h, WC.dark, 0.92 * k); shade(w, h, WC.c1, 0.22 * k * (0.8 + 0.2 * Math.sin(t * 6)));
      flask(cx, cy - S * 0.1 * ss(0, 0.5, t), S * (0.07 + 0.05 * ss(0, 0.5, t)), WC.c1, ss(0, 0.12, t) * (1 - ss(0.4, 0.62, t)));
      g.lineCap = 'round';
      for (i = 0; i < st.length; i++) {                   // 바깥으로 쏟아져 나가는 빛줄 (초고속 이동)
        s = st[i]; f = (s[1] + t * (0.9 + s[2] * 1.6)) % 1; an = s[0] * TAU; r = S * (0.12 + 0.75 * f * f);
        g.strokeStyle = rgba(i % 3 ? WC.c1 : WC.c2, f * k * 0.9); g.lineWidth = 0.8 + s[3] * 1.6; g.beginPath();
        g.moveTo(cx + Math.cos(an) * r, cy + Math.sin(an) * r); g.lineTo(cx + Math.cos(an) * (r + S * 0.14 * f), cy + Math.sin(an) * (r + S * 0.14 * f)); g.stroke();
      }
      for (i = 0; i < 3; i++) {                           // 기울어진 채 빠르게 도는 고리
        g.save(); g.translate(cx, cy); g.rotate(i * 1.05 + t * 0.4); g.scale(1, 0.32 + i * 0.07);
        r = S * (0.26 + i * 0.04) * k; an = t * (9 + i * 3) * (i % 2 ? -1 : 1);
        ring(0, 0, r, 1, WC.c1, 0.35 * k); arc(0, 0, r, 3, WC.c2, 0.95 * k, an, 1.3); arc(0, 0, r, 2, WC.c1, 0.8 * k, an + Math.PI, 0.9);
        g.restore();
      }
      glow(cx, cy, S * (0.22 + 0.2 * run.pulse), run.pulseCol, 0.35 * k + 0.5 * run.pulse);
      run.pulse = Math.max(0, run.pulse - 0.07);
    });
    run.timer = setTimeout(function () { run.tShow = performance.now(); batch(run); }, 650);      // 포션 사용 연출이 지나간 뒤부터 굴린다
  }
  function batch(run) {
    if (run !== warp || run.stop) return;
    try {
      if (run.cancel) return stopWarp(run, 'cancel');
      // 굴리기 전 검증: 단계가 올바른지, 그리고 진행 도중 밖에서 검 · 방지권 · ABSOLUTE 상태가 바뀌지 않았는지
      if (!P.validLevel(run.lv) || V.getLevel() !== run.from || Shop.getTickets() !== run.tk || Shop.isArmed() !== run.armed) return stopWarp(run, 'error');
      var lv = run.lv, tk = run.tk, armed = run.armed, out = [], coins = 0, used = 0, abs = false, r;
      while (out.length < BATCH && run.res.length + out.length < MAX_TRIES && lv < P.max) {
        r = P.resolve(lv, tk, armed);                     // 일반 강화와 같은 계산 (확률 · 행운 · 방지권 · 소멸)
        if (r.sure) { abs = true; armed = false; }
        lv = r.to; tk -= r.tickets; coins += r.gain; used += r.tickets; out.push(r);
      }
      if (!out.length) return stopWarp(run, 'max');
      var drops = Shop.settle({ coins: coins, tickets: used, absolute: abs, attempts: out.length });      // 코인 · 방지권 · ABSOLUTE 소모 · 드롭을 한 번에 저장
      if (!drops) return stopWarp(run, 'invalid');        // 저장이 거절되면 이 묶음은 없던 일이 된다
      run.lv = lv; run.tk = tk; run.armed = armed; run.coins += coins; run.tkUsed += used; run.absUsed = run.absUsed || abs;
      run.drops = run.drops.concat(drops); run.res = run.res.concat(out);
      if (run.res.length >= MAX_TRIES) stopWarp(run, 'done');
      else if (lv >= P.max) stopWarp(run, 'max');
      else run.timer = setTimeout(function () { batch(run); }, BATCH_MS);
    } catch (e) { console.error(e); stopWarp(run, 'error'); }
  }
  function stopWarp(run, why) { if (!run.stop) { run.stop = why; clearTimeout(run.timer); hq.cancel.disabled = true; } }
  function cancelWarp() {
    if (!warp || warp.stop) return;
    warp.cancel = true; hq.cancel.disabled = true;
    if (!warp.tShow) { clearTimeout(warp.timer); warp.tShow = performance.now(); stopWarp(warp, 'cancel'); }      // 아직 한 번도 굴리지 않았다면 바로 끝낸다
  }
  function showResults(run, now) {                        // 저장된 결과를 화면이 따라간다 (취소 · 종료 뒤에는 남은 것을 두 배 속도로)
    if (!run.tShow || run.fin) return;
    var want = Math.min(run.res.length, Math.max(run.shown + (run.stop ? 2 : 0), Math.floor((now - run.tShow) / STEP_MS))), r = null;
    while (run.shown < want) {
      r = run.res[run.shown++];
      if (r.ok) run.ok++; else if (r.kept) run.kept++; else run.lost++;
      if (r.to > run.peak) run.peak = r.to;
    }
    if (r) {
      hq.count.textContent = run.shown; hq.lv.textContent = '+' + r.to; lvEl.textContent = '+' + r.to; hq.bar.style.width = (run.shown / MAX_TRIES * 100) + '%';
      hq.ok.textContent = run.ok; hq.kp.textContent = run.kept; hq.ng.textContent = run.lost;
      hq.last.textContent = r.ok ? (r.sure ? 'ABSOLUTE 성공' : '성공 ' + r.rate + '%') : (r.kept ? '방지 −' + r.need + '장' : '소멸');
      hq.last.className = 'wh-last ' + (r.ok ? 'ok' : (r.kept ? 'kp' : 'ng'));
      hq.lv.classList.remove('tick'); void hq.lv.offsetWidth; hq.lv.classList.add('tick');
      run.pulse = r.ok ? 0.5 : 1; run.pulseCol = r.ok ? WC.c2 : (r.kept ? '#6fa8ff' : '#ff4a6a');
    }
    if (run.stop && run.shown >= run.res.length) { run.fin = true; finale(run); }
  }
  function finale(run) {          // 거대한 워프 폭발 → 검이 최종 단계로 바뀐다 → 결과 화면
    var pt = seeds(LOW ? 50 : 130), big = run.stop === 'done' || run.stop === 'max';
    run.ms = performance.now() - run.t0;
    hud.classList.remove('on'); ringsOn(false);
    setTimeout(function () { run.fx.dead = true; }, 250);
    addFx(big ? 2.0 : 1.2, function (t, w, h, now) {
      var S = Math.min(w, h), D = Math.sqrt(w * w + h * h), cx = w / 2, cy = h * 0.45, v = t / (big ? 2.0 : 1.2), e = 1 - Math.pow(1 - v, 3), a = 1 - ss(0.4, 1, v), i, s, an, r;
      distort((1 - v) * (1 - v), now, 60);
      shade(w, h, WC.dark, 0.9 * (1 - ss(0.5, 1, v)));
      glow(cx, cy, D * (0.08 + (big ? 0.9 : 0.5) * e), WC.c1, 0.85 * a); glow(cx, cy, D * (0.04 + 0.45 * e), '#ffffff', 0.9 * a);
      for (i = 0; i < (big ? 5 : 2); i++) ring(cx, cy, D * 0.65 * Math.max(0, e - i * 0.09), 4 - i * 0.6, i % 2 ? WC.c1 : WC.c2, a, i % 2 ? 0 : 8, t * (i + 1));
      rays(cx, cy, 20, D * 0.75 * e, 0.012, t * 0.5, WC.c2, 0.55 * a);
      streak(cx, cy, w * 0.65 * e, 3 + 7 * a, WC.c1, a);
      for (i = 0; i < pt.length; i++) { s = pt[i]; an = s[0] * TAU + e * (s[2] - 0.5) * 2; r = D * 0.6 * e * (0.2 + s[1]); glow(cx + Math.cos(an) * r, cy + Math.sin(an) * r, 2 + s[3] * 5, i % 3 ? WC.c1 : WC.c2, a); }
      wash(w, h, big ? '#ffffff' : WC.c1, (big ? 0.9 : 0.45) * Math.pow(1 - ss(0, 0.3, v), 2));
      label(cx, cy, S, '+' + run.lv, big ? 'WARP COMPLETE' : 'WARP ' + (run.stop === 'cancel' ? 'CANCELLED' : 'ABORTED'), WC.c1, ss(0.05, 0.2, v) * (1 - ss(0.65, 0.95, v)));
    }, [[0.18, function () { P.set(run.lv); }]], function () { distort(0); showResult(run); });
  }
  function row(dl, k, v) { mk('dt', '', dl).textContent = k; mk('dd', '', dl).textContent = v; }
  function showResult(run) {
    var n = run.res.length, dl = card.querySelector('dl'), used = ['WARPER POTION ×1'], got = {};
    if (run.absUsed) used.push('ABSOLUTE 효과 ×1');
    run.drops.forEach(function (id) { got[id] = (got[id] || 0) + 1; });
    card.querySelector('h2').textContent = '+' + run.from + ' → +' + run.lv;
    card.querySelector('.wr-why').textContent = STOP[run.stop];
    dl.innerHTML = '';
    row(dl, '총 강화 시도', n + '회'); row(dl, '성공', run.ok + '회');
    row(dl, '실패', (run.kept + run.lost) + '회 (방지 ' + run.kept + ' · 소멸 ' + run.lost + ')');
    row(dl, '시작 강화 단계', '+' + run.from); row(dl, '최종 강화 단계', '+' + run.lv); row(dl, '최고 도달 단계', '+' + run.peak);
    row(dl, '사용한 포션', used.join(', ')); row(dl, '사용한 방지권', run.tkUsed + '장'); row(dl, '획득 코인', fmt(run.coins));
    row(dl, '획득 포션', Object.keys(got).map(function (id) { return Shop.potion(id).name + ' ×' + got[id]; }).join(', ') || '없음');
    row(dl, '총 소요 시간', (run.ms / 1000).toFixed(2) + '초');
    card.classList.add('on');
    P.say('WARPER 종료 — ' + n + '회 시도 · +' + run.from + ' → +' + run.lv + ' (' + STOP[run.stop] + ')', run.lv >= run.from ? 'ok' : 'fail');
    run.summary = { id: 'warp', attempts: n, success: run.ok, fail: run.kept + run.lost, kept: run.kept, lost: run.lost, from: run.from, to: run.lv, peak: run.peak,
      used: used, tickets: run.tkUsed, coins: run.coins, drops: run.drops.slice(), ms: run.ms, stop: run.stop };
  }
  function closeResult() {
    if (!warp || !card.classList.contains('on')) return;
    var sum = warp.summary; card.classList.remove('on'); warp = null; finish(sum);
  }

  // ------------------------------------------------------------------
  // 사용 — 검사 → 차감(저장) → 잠금 → 연출. 차감과 효과 적용 사이에 다른 입력이 끼어들 수 없다.
  // ------------------------------------------------------------------
  function finish(detail) {
    running = false; block.classList.remove('on'); P.lock(false); render();
    window.dispatchEvent(new CustomEvent('potion:done', { detail: detail }));
  }
  function use(id) {
    if (!canUse(id).ok) return false;                     // 조건이 안 맞으면 재고를 건드리지 않는다
    var p = Shop.potion(id), from = V.getLevel();
    if (!Shop.usePotion(id)) return false;                // 여기서 1개 차감 + 저장 (ABSOLUTE 는 효과 예약까지 한 번에)
    running = true; P.lock(true); block.classList.add('on');
    close(); Shop.close(); if (window.GauntletForge) window.GauntletForge.close();
    try {
      if (p.target) {
        P.say(p.name + ' — +' + from + ' → +' + p.target, 'ok');
        startFx(p, from, function (ok) {
          if (!ok) { Shop.addPotion(id, 1, '사용 실패 환불'); P.say('포션을 적용하지 못해 되돌려 드렸습니다', 'fail'); }      // 단계를 올리지 못했다면 포션을 돌려준다
          finish({ id: id, from: from, to: ok ? p.target : from, ok: ok });
        });
      } else if (id === 'abs') {
        P.say('ABSOLUTE — 다음 강화 1회가 반드시 성공합니다', 'ok');
        armFx(function () { finish({ id: id, armed: true }); });
      } else startWarp();
    } catch (e) {
      console.error(e); finish({ id: id, error: true });
    }
    return true;
  }

  window.Potions = {
    open: open, close: close, use: use, canUse: canUse, absoluteHit: absoluteHit, cancelWarp: cancelWarp, closeResult: closeResult,
    isRunning: function () { return running; }
  };
  render();
})();
