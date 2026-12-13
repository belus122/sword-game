/* shop.js — 재화(코인 · 방지권 · 원석 · 검의 코어)와 건틀릿 소유/장착 상태, 그리고 방지권 상점. localStorage 에 저장한다.
 *   강화 로직(main.js): Shop.addCoins · addGems · useTicket · getLuck
 *   건틀릿 제작소(gauntlet-ui.js): Shop.craftGauntlet · equipGauntlet · ownsGauntlet · getGauntlet · exchangeCores
 *   검의 코어: 원석 CORE_GEMS(100)개를 코어 1개로 바꾼다 (되돌리기 없음). 건틀릿 제작에 원석과 함께 든다.
 *   서버가 없는 정적 페이지라 검증은 이 모듈 안에서만 한다 (불러올 때 값 정리 + 제작/장착 조건 검사). */
(function () {
  'use strict';
  var KEY = 'swordShopV3', OLD_KEY = 'swordShopV2';
  var START_COINS = 2000;
  var CORE_GEMS = 100;             // 검의 코어 1개 = 원석 100개
  var TICKET_PRICE = 1000;         // 방지권 1장 (main.js 의 판매가표는 +6 부터 이 값을 넘는다)
  var OLD_EQUIP_PRICE = { low: 3000, mid: 10000, top: 40000 };      // 삭제된 반지 · 목걸이 · 부적의 구매가 (환불용)
  var G = window.Gauntlets || { DEFS: [], byId: function () { return null; } };

  function count(v) { v = Math.floor(Number(v)); return isFinite(v) && v > 0 ? v : 0; }       // 음수 · NaN · 소수는 버린다
  // 포션 — price 는 원석(0 이면 상점에서 팔지 않는다), drop 은 강화 시도 1회당 획득 확률
  var POTIONS = [
    { id: 'deca', name: 'DECA POTION', title: '10강의 시작', grade: 'Rare', color: '#ff4a4a', target: 10, price: 60, drop: 0.004,
      desc: '검을 즉시 +10 으로 만듭니다. +10 미만일 때만 쓸 수 있습니다.' },
    { id: 'dodeca', name: 'DODECA POTION', title: '12강의 시작', grade: 'Epic', color: '#a66bff', target: 12, price: 110, drop: 0.0015,
      desc: '검을 즉시 +12 로 만듭니다. +12 미만일 때만 쓸 수 있습니다.' },
    { id: 'hexa', name: 'HEXADECA POTION', title: '16강의 시작', grade: 'Mythic', color: '#ffd66b', target: 16, price: 400, drop: 0.0003,
      desc: '검을 즉시 +16 으로 만듭니다. +16 미만일 때만 쓸 수 있습니다.' },
    { id: 'abs', name: 'ABSOLUTE POTION', title: '100% 강화 성공', grade: 'Divine', color: '#5ff2e0', price: 0, drop: 0.0015,
      desc: '다음 강화 1회가 확률과 상관없이 반드시 성공합니다. 강화할 때까지 효과가 유지됩니다.' },
    { id: 'warp', name: 'WARPER POTION', title: '100회 초고속 자동 강화', grade: 'Transcendent', color: '#8b5cff', price: 40, drop: 0.004,
      desc: '강화를 최대 100회 자동으로 연속 시도합니다. 확률 · 방지권 · 소멸 규칙은 그대로입니다.' }
  ];
  var P_BY_ID = {}, LOG_MAX = 30;
  POTIONS.forEach(function (p) { P_BY_ID[p.id] = p; });
  var save = { coins: START_COINS, tickets: 0, gems: 0, cores: 0, gauntlets: {}, gauntlet: null, potions: {}, armed: false, plog: [] };
  POTIONS.forEach(function (p) { save.potions[p.id] = 0; });
  try {
    var s = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY));             // 이전 저장값을 이어받는다
    if (s && typeof s.coins === 'number') {
      save.coins = count(s.coins); save.tickets = count(s.tickets); save.gems = count(s.gems); save.cores = count(s.cores);
      if (s.owned) Object.keys(s.owned).forEach(function (id) { save.coins += OLD_EQUIP_PRICE[id.split('_')[1]] || 0; });   // 옛 장비는 코인으로 환불
      if (s.gauntlets) G.DEFS.forEach(function (d) { if (s.gauntlets[d.id] === true) save.gauntlets[d.id] = true; });        // 아는 건틀릿만 남긴다
      if (save.gauntlets[s.gauntlet]) save.gauntlet = s.gauntlet;                                                           // 소유한 것만 장착할 수 있다
      if (s.potions) POTIONS.forEach(function (p) { save.potions[p.id] = count(s.potions[p.id]); });                         // 아는 포션만, 개수는 정리해서
      save.armed = s.armed === true;
      if (Array.isArray(s.plog)) save.plog = s.plog.filter(function (e) { return e && P_BY_ID[e.id] && count(e.n) && typeof e.src === 'string'; }).slice(0, LOG_MAX)
        .map(function (e) { return { id: e.id, n: count(e.n), src: e.src.slice(0, 20), t: count(e.t) }; });
    }
  } catch (e) {}
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} }

  var ICON_TICKET = '<svg viewBox="0 0 64 64" width="64" height="64"><path d="M32 6 52 13v15c0 15-9 25-20 30C21 53 12 43 12 28V13z" fill="#e8f0ff" stroke="#3b6ef6" stroke-width="3" stroke-linejoin="round"/><path d="M22 31l7 7 13-14" fill="none" stroke="#3b6ef6" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var PACKS = [
    { name: '방지권 1장', sub: '검 소멸을 막아줍니다 (+10부터 여러 장 소모)', n: 1, price: TICKET_PRICE },
    { name: '방지권 3장', sub: '10% 할인', n: 3, price: 2700 },
    { name: '방지권 5장', sub: '20% 할인', n: 5, price: 4000 },
    { name: '방지권 10장', sub: '30% 할인', n: 10, price: 7000 }
  ];

  function givePotion(id, n, src) {                      // 획득: 수량과 획득 기록을 함께 남긴다 (저장은 호출한 쪽이 changed 로)
    save.potions[id] += n;
    save.plog.unshift({ id: id, n: n, src: src, t: Date.now() });
    if (save.plog.length > LOG_MAX) save.plog.length = LOG_MAX;
  }
  var ICON_POTION = '<svg viewBox="0 0 64 64" width="64" height="64"><path d="M26 8h12v4h-2v12l12 20c3 6-1 12-8 12H24c-7 0-11-6-8-12l12-20V12h-2z" fill="#fff" stroke="var(--pc)" stroke-width="3" stroke-linejoin="round"/><path d="M21 40h22l5 8c1 3-1 6-5 6H21c-4 0-6-3-5-6z" fill="var(--pc)"/><circle cx="29" cy="46" r="2.4" fill="#fff" opacity=".8"/><circle cx="36" cy="42" r="1.5" fill="#fff" opacity=".8"/></svg>';
  function getLuck() { var d = G.byId(save.gauntlet); return d ? d.luck : 0; }       // 장착한 건틀릿의 행운 (%p)

  var root = document.getElementById('shop'), wallet = document.getElementById('wallet');
  if (!root) return;
  var body = root.querySelector('.shop-body'), toastEl = root.querySelector('.shop-toast'), toastT = 0;
  var listeners = [];

  function fmt(n) { return n.toLocaleString('ko-KR'); }
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { toastEl.classList.remove('on'); }, 1800);
  }
  function renderWallet() {
    var h = '<span><i class="coin"></i>' + fmt(save.coins) + '</span><span class="gm"><i class="gem"></i>' + fmt(save.gems) + '</span>' +
      '<span class="cr"><i class="core"></i>' + fmt(save.cores) + '</span>' +
      '<span class="tk">방지권 ' + save.tickets + '장</span>' + (getLuck() ? '<span class="lk">행운 +' + getLuck() + '%</span>' : '');
    wallet.innerHTML = h;
    root.querySelector('.shop-bal').innerHTML = h;
  }
  function changed() {
    persist(); renderWallet();
    if (root.classList.contains('on')) renderShop();
    listeners.forEach(function (f) { f(); });
  }

  function renderShop() {
    body.innerHTML = '';
    var sec = document.createElement('section');
    sec.innerHTML = '<h3>방지권</h3><div class="shop-row"></div>';
    var r = sec.querySelector('.shop-row');
    PACKS.forEach(function (p) {
      var d = document.createElement('div'); d.className = 'shop-card';
      d.innerHTML = '<div class="shop-thumb">' + ICON_TICKET + '</div><div class="shop-name"></div><div class="shop-sub"></div>' +
        '<div class="shop-price"><i class="coin"></i>' + fmt(p.price) + '</div><button type="button" class="shop-buy">구매</button>';
      d.querySelector('.shop-name').textContent = p.name;
      d.querySelector('.shop-sub').textContent = p.sub;
      var b = d.querySelector('.shop-buy'); b.disabled = save.coins < p.price;
      b.addEventListener('click', function () {
        if (save.coins < p.price) { toast('코인이 부족합니다'); return; }
        save.coins -= p.price; save.tickets += p.n; changed(); toast(p.name + ' 구매 완료');
      });
      r.appendChild(d);
    });
    body.appendChild(sec);

    sec = document.createElement('section');
    sec.innerHTML = '<h3>포션</h3><div class="shop-row"></div>';
    r = sec.querySelector('.shop-row');
    POTIONS.forEach(function (p) {
      var d = document.createElement('div'); d.className = 'shop-card'; d.style.setProperty('--pc', p.color);
      d.innerHTML = '<div class="shop-thumb">' + ICON_POTION + '</div><div class="shop-name"></div><div class="shop-sub"></div>' +
        '<div class="shop-price">' + (p.price ? '<i class="gem"></i>' + fmt(p.price) : '강화 중 획득') + '</div><button type="button" class="shop-buy">' + (p.price ? '구매' : '판매 안 함') + '</button>';
      d.querySelector('.shop-name').textContent = p.name;
      d.querySelector('.shop-sub').textContent = p.title + ' · 보유 ' + save.potions[p.id] + '개';
      var b = d.querySelector('.shop-buy'); b.disabled = !p.price || save.gems < p.price;
      b.addEventListener('click', function () {
        var res = api.buyPotion(p.id);
        toast(res === 'ok' ? p.name + ' 구매 완료' : (res === 'gems' ? '원석이 부족합니다' : '구매할 수 없습니다'));
      });
      r.appendChild(d);
    });
    body.appendChild(sec);
  }
  function open() { root.classList.add('on'); renderShop(); }
  function close() { root.classList.remove('on'); }

  root.querySelector('.shop-x').addEventListener('click', close);
  document.getElementById('btn-shop').addEventListener('click', function () { root.classList.contains('on') ? close() : open(); });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && root.classList.contains('on')) close(); });

  var api = window.Shop = {
    open: open, close: close, onChange: function (f) { listeners.push(f); },
    getCoins: function () { return save.coins; },
    addCoins: function (n) { save.coins += count(n); changed(); },
    getTickets: function () { return save.tickets; },
    useTicket: function (n) { n = Math.max(1, count(n)); if (save.tickets < n) return false; save.tickets -= n; changed(); return true; },
    getLuck: getLuck,
    getGems: function () { return save.gems; },
    addGems: function (n) { n = count(n); if (n) { save.gems += n; changed(); } },
    CORE_GEMS: CORE_GEMS,
    getCores: function () { return save.cores; },
    // 교환: 원석 CORE_GEMS × n 개 → 코어 n 개. 원석이 모자라면 아무것도 바꾸지 않는다.
    exchangeCores: function (n) {
      n = count(n); if (!n) return false;
      if (save.gems < n * CORE_GEMS) return false;
      save.gems -= n * CORE_GEMS; save.cores += n; changed();
      return true;
    },
    ownsGauntlet: function (id) { return save.gauntlets[id] === true; },
    getGauntlet: function () { return save.gauntlet; },
    // ---- 포션. 서버가 없으므로 조건 검사 · 차감 · 저장을 이 함수들 안에서 한 번에 끝낸다 (중간 상태가 저장되지 않는다).
    POTIONS: POTIONS, potion: function (id) { return P_BY_ID[id] || null; },
    getPotion: function (id) { return P_BY_ID[id] ? save.potions[id] : 0; },
    getPotionLog: function () { return save.plog.slice(); },
    isArmed: function () { return save.armed; },
    addPotion: function (id, n, src) { n = count(n); if (!P_BY_ID[id] || !n) return false; givePotion(id, n, String(src || '획득')); changed(); return true; },
    buyPotion: function (id) {
      var p = P_BY_ID[id];
      if (!p || !p.price) return 'unknown';
      if (save.gems < p.price) return 'gems';
      save.gems -= p.price; givePotion(id, 1, '상점 구매'); changed();
      return 'ok';
    },
    // 사용: 1개 차감. ABSOLUTE 는 효과가 이미 걸려 있으면 거절하고, 차감과 동시에 효과를 건다.
    usePotion: function (id) {
      if (!P_BY_ID[id] || save.potions[id] < 1) return false;
      if (id === 'abs') { if (save.armed) return false; save.armed = true; }
      save.potions[id] -= 1; changed();
      return true;
    },
    // 강화 결과 묶음 반영: 코인 지급 · 방지권 차감 · ABSOLUTE 효과 소모 · 포션 드롭. 조건이 안 맞으면 아무것도 바꾸지 않고 null.
    settle: function (d) {
      var coins = count(d.coins), tk = count(d.tickets), tries = Math.min(100, count(d.attempts)), drops = [], i, j;
      if (tk > save.tickets || (d.absolute && !save.armed)) return null;
      save.coins += coins; save.tickets -= tk;
      if (d.absolute) save.armed = false;
      for (i = 0; i < tries; i++) for (j = 0; j < POTIONS.length; j++) {
        if (Math.random() < POTIONS[j].drop) { givePotion(POTIONS[j].id, 1, '강화 중 획득'); drops.push(POTIONS[j].id); }
      }
      changed();
      return drops;
    },
    // 제작: 존재하는 건틀릿 · 미소유 · 원석과 코어가 모두 충분할 때만. 차감과 소유 기록을 한 번에 처리해 중복 제작/차감이 없다.
    craftGauntlet: function (id) {
      var d = G.byId(id);
      if (!d) return 'unknown';
      if (save.gauntlets[id]) return 'owned';
      if (save.gems < d.cost) return 'gems';
      if (save.cores < (d.core || 0)) return 'cores';
      save.gems -= d.cost; save.cores -= d.core || 0; save.gauntlets[id] = true; changed();
      return 'ok';
    },
    // 장착: 소유한 건틀릿 하나만. null 이면 해제.
    equipGauntlet: function (id) {
      if (id !== null && !save.gauntlets[id]) return false;
      if (save.gauntlet === id) return true;
      save.gauntlet = id; changed();
      return true;
    }
  };
  persist();                       // 이전 버전 저장값을 새 형식으로 바로 옮겨 둔다 (환불이 두 번 되지 않게)
  renderWallet();
  if (window.SwordViewer) { listeners.push(window.SwordViewer.refresh); window.SwordViewer.refresh(); }   // 행운이 바뀌면 확률 표시도 갱신
})();
