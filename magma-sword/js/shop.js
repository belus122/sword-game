/* shop.js — 재화(코인 · 방지권 · 원석)와 건틀릿 소유/장착 상태, 그리고 방지권 상점. localStorage 에 저장한다.
 *   강화 로직(main.js): Shop.addCoins · addGems · useTicket · getLuck
 *   건틀릿 제작소(gauntlet-ui.js): Shop.craftGauntlet · equipGauntlet · ownsGauntlet · getGauntlet
 *   서버가 없는 정적 페이지라 검증은 이 모듈 안에서만 한다 (불러올 때 값 정리 + 제작/장착 조건 검사). */
(function () {
  'use strict';
  var KEY = 'swordShopV3', OLD_KEY = 'swordShopV2';
  var START_COINS = 2000;
  var TICKET_PRICE = 1000;         // 방지권 1장 (main.js 의 판매가표는 +6 부터 이 값을 넘는다)
  var OLD_EQUIP_PRICE = { low: 3000, mid: 10000, top: 40000 };      // 삭제된 반지 · 목걸이 · 부적의 구매가 (환불용)
  var G = window.Gauntlets || { DEFS: [], byId: function () { return null; } };

  function count(v) { v = Math.floor(Number(v)); return isFinite(v) && v > 0 ? v : 0; }       // 음수 · NaN · 소수는 버린다
  var save = { coins: START_COINS, tickets: 0, gems: 0, gauntlets: {}, gauntlet: null };
  try {
    var s = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY));             // 이전 저장값을 이어받는다
    if (s && typeof s.coins === 'number') {
      save.coins = count(s.coins); save.tickets = count(s.tickets); save.gems = count(s.gems);
      if (s.owned) Object.keys(s.owned).forEach(function (id) { save.coins += OLD_EQUIP_PRICE[id.split('_')[1]] || 0; });   // 옛 장비는 코인으로 환불
      if (s.gauntlets) G.DEFS.forEach(function (d) { if (s.gauntlets[d.id] === true) save.gauntlets[d.id] = true; });        // 아는 건틀릿만 남긴다
      if (save.gauntlets[s.gauntlet]) save.gauntlet = s.gauntlet;                                                           // 소유한 것만 장착할 수 있다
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
  }
  function open() { root.classList.add('on'); renderShop(); }
  function close() { root.classList.remove('on'); }

  root.querySelector('.shop-x').addEventListener('click', close);
  document.getElementById('btn-shop').addEventListener('click', function () { root.classList.contains('on') ? close() : open(); });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && root.classList.contains('on')) close(); });

  window.Shop = {
    open: open, close: close, onChange: function (f) { listeners.push(f); },
    getCoins: function () { return save.coins; },
    addCoins: function (n) { save.coins += count(n); changed(); },
    getTickets: function () { return save.tickets; },
    useTicket: function (n) { n = Math.max(1, count(n)); if (save.tickets < n) return false; save.tickets -= n; changed(); return true; },
    getLuck: getLuck,
    getGems: function () { return save.gems; },
    addGems: function (n) { n = count(n); if (n) { save.gems += n; changed(); } },
    ownsGauntlet: function (id) { return save.gauntlets[id] === true; },
    getGauntlet: function () { return save.gauntlet; },
    // 제작: 존재하는 건틀릿 · 미소유 · 원석 충분할 때만. 차감과 소유 기록을 한 번에 처리해 중복 제작/차감이 없다.
    craftGauntlet: function (id) {
      var d = G.byId(id);
      if (!d) return 'unknown';
      if (save.gauntlets[id]) return 'owned';
      if (save.gems < d.cost) return 'gems';
      save.gems -= d.cost; save.gauntlets[id] = true; changed();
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
