/* shop.js — 재화(코인 · 방지권 · 원석 · 검의 코어 · 소멸의 재)와 건틀릿 소유/장착 상태, 그리고 방지권 상점. localStorage 에 저장한다.
 *   강화 로직(main.js): Shop.addCoins · addGems · useTicket · getLuck
 *   건틀릿 제작소(gauntlet-ui.js): Shop.craftGauntlet · equipGauntlet · ownsGauntlet · getGauntlet · exchangeCores
 *   검의 코어: 원석 CORE_GEMS(100)개를 코어 1개로 바꾼다 (되돌리기 없음). 건틀릿 제작에 원석과 함께 든다.
 *   소멸의 재: +16 이상 검이 소멸할 때만 나온다 (main.js 의 ASH). 신규 건틀릿 재료이며 사고팔 수 없다.
 *   제물: 직접 만든 검을 건틀릿마다 정해진 수만큼 바친다 — save.offer[건틀릿] 에 쌓인다.
 *   NIVALIS 보스 보상: 서리 인장 · 겨울 재료 · 담금질 — save.nival (표는 nivalis/nv-rules.js 의 NV.REWARD, 지급은 아래 boss* 함수)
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
  var MAX_LV = window.SwordViewer ? window.SwordViewer.potion.max : 26;
  var save = { level: 5, coins: START_COINS, tickets: 0, gems: 0, cores: 0, ash: 0, offer: {}, guard: true, gauntlets: {}, gauntlet: null, potions: {}, armed: false, moon: { n: 0, sure: 0 }, plog: [],
    nival: { tries: 0, seals: 1, ice: 0, scale: 0, heart: 0, temper: 0, blade: false, wins: [0, 0, 0], pity: [0, 0, 0], best: [0, 0, 0], ach: {}, run: null } };
  var RW = window.NV ? window.NV.REWARD : null;
  POTIONS.forEach(function (p) { save.potions[p.id] = 0; });
  try {
    var s = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY));             // 이전 저장값을 이어받는다
    if (s && typeof s.coins === 'number') {
      if (s.level !== undefined) save.level = Math.min(MAX_LV, count(s.level));                   // 단계가 없는 옛 저장값은 처음 한 번만 +5 로 시작한다
      save.coins = count(s.coins); save.tickets = count(s.tickets); save.gems = count(s.gems); save.cores = count(s.cores); save.ash = count(s.ash); save.guard = s.guard !== false;
      if (s.offer) G.DEFS.forEach(function (d) { if (d.offer && count(s.offer[d.id])) save.offer[d.id] = Math.min(d.offer.n, count(s.offer[d.id])); });
      if (s.owned) Object.keys(s.owned).forEach(function (id) { save.coins += OLD_EQUIP_PRICE[id.split('_')[1]] || 0; });   // 옛 장비는 코인으로 환불
      if (s.gauntlets) G.DEFS.forEach(function (d) { if (s.gauntlets[d.id] === true && !d.soon) save.gauntlets[d.id] = true; });        // 아는 건틀릿만 남긴다
      if (save.gauntlets[s.gauntlet]) save.gauntlet = s.gauntlet;                                                           // 소유한 것만 장착할 수 있다
      if (s.potions) POTIONS.forEach(function (p) { save.potions[p.id] = count(s.potions[p.id]); });                         // 아는 포션만, 개수는 정리해서
      save.armed = s.armed === true;
      if (s.moon && save.gauntlet === 'lunar') save.moon = { n: Math.min(99, count(s.moon.n)), sure: Math.min(2, count(s.moon.sure)) };
      if (s.nival && RW) {
        var nv = save.nival, o = s.nival;
        nv.tries = Math.min(RW.sealEvery - 1, count(o.tries)); nv.seals = Math.min(RW.sealMax, count(o.seals)); nv.ice = count(o.ice); nv.scale = count(o.scale); nv.heart = count(o.heart);
        nv.temper = Math.min(RW.temper.ice.length, count(o.temper)); nv.blade = o.blade === true;
        ['wins', 'pity', 'best'].forEach(function (k) { if (Array.isArray(o[k])) nv[k] = [count(o[k][0]), count(o[k][1]), count(o[k][2])]; });
        RW.ach.forEach(function (a) { if (o.ach && o.ach[a.id] === true) nv.ach[a.id] = true; });
        if (o.run && !count(o.run.paid)) nv.seals = Math.min(RW.sealMax, nv.seals + 1);      // 전투 도중 새로고침하면 패배로 끝난다. 1페이즈도 못 깼다면 인장만 돌려준다
      }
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
  // 보스 보상 지급: bag 의 재료를 더하고 got 에 { k 종류, n 수량, tag 출처 } 로 남긴다. 저장은 부른 쪽이 changed 로
  function give(bag, got, tag) {
    Object.keys(bag).forEach(function (k) {
      var n = count(bag[k]); if (!n) return;
      if (k === 'hexa' || k === 'abs') givePotion(k, n, 'NIVALIS 첫 승리');
      else if (k === 'ice' || k === 'scale' || k === 'heart') save.nival[k] += n;
      else save[k] += n;                                    // gems · tickets · ash
      got.push({ k: k, n: n, tag: tag || '' });
    });
  }
  function achieve(id, got) {
    if (save.nival.ach[id]) return;
    var a = RW.ach.filter(function (x) { return x.id === id; })[0];
    save.nival.ach[id] = true; got.push({ k: 'ach', n: a.name, tag: 'ach' }); give(a.give, got, 'ach'); if (a.title) got.push({ k: 'title', n: a.title, tag: 'ach' });
  }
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
      '<span class="ah" title="소멸의 재 — +16 이상 검이 소멸할 때 얻는다"><i class="ash"></i>' + fmt(save.ash) + '</span>' +
      '<span class="tk">방지권 ' + save.tickets + '장</span>' + (getLuck() ? '<span class="lk">행운 +' + getLuck() + '%</span>' : '') +
      (save.gauntlet === 'lunar' ? '<span class="mn" title="강화 100회마다 50% 확률로 다음 2강 확정 (벗으면 처음부터)">' + (save.moon.sure ? '축복 ' + save.moon.sure + '회' : '달 ' + save.moon.n + '/100') + '</span>' : '');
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
    saveLevel: function (n) { n = Math.min(MAX_LV, count(n)); if (n !== save.level) { save.level = n; persist(); } },
    getAsh: function () { return save.ash; },
    isGuard: function () { return save.guard; },              // 방지권 자동 사용 여부. 끄면 실패한 검은 소멸하고 재를 남긴다
    setGuard: function (v) { save.guard = !!v; changed(); },
    getOffer: function (id) { return save.offer[id] || 0; },
    canOffer: function (id, lv) { var d = G.byId(id); return !!(d && d.offer && !d.soon && !save.gauntlets[id] && lv >= d.offer.lv && (save.offer[id] || 0) < d.offer.n); },
    addOffer: function (id, lv) { if (!api.canOffer(id, lv)) return false; save.offer[id] = (save.offer[id] || 0) + 1; changed(); return true; },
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
    // LUNAR EMPRESS: 100회 중 몇 회째인지 · 남은 확정 강화. 끼고 있을 때만 세고, 벗으면 처음부터 다시 센다
    //   (99회까지 채워 두고 다른 건틀릿으로 높은 단계에 오른 뒤 갈아 끼우는 꼼수를 막는다).
    getMoon: function () { return save.gauntlet === 'lunar' ? { n: save.moon.n, sure: save.moon.sure } : null; },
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
    // 강화 결과 묶음 반영: 코인 · 재 지급 · 방지권 차감 · ABSOLUTE 효과 소모 · 포션 드롭. 조건이 안 맞으면 아무것도 바꾸지 않고 null.
    settle: function (d) {
      var coins = count(d.coins), tk = count(d.tickets), ash = count(d.ash), tries = Math.min(100, count(d.attempts)), drops = [], i, j, more = save.gauntlet === 'mono' ? 1.5 : 1;      // MONOCHROME ORACLE 을 끼면 포션이 1.5배 잘 나온다
      if (tk > save.tickets || (d.absolute && !save.armed)) return null;
      save.coins += coins; save.tickets -= tk; save.ash += ash;
      if (d.absolute) save.armed = false;
      if (d.moon && save.gauntlet === 'lunar') save.moon = { n: Math.min(99, count(d.moon.n)), sure: Math.min(2, count(d.moon.sure)) };
      if (d.level !== undefined) save.level = Math.min(MAX_LV, count(d.level));
      if (RW) {                                             // 강화 횟수만큼 서리 인장이 찬다. 가득 차 있으면 더 세지 않는다
        var nv = save.nival; nv.tries += tries;
        while (nv.tries >= RW.sealEvery && nv.seals < RW.sealMax) { nv.tries -= RW.sealEvery; nv.seals++; }
        if (nv.seals >= RW.sealMax) nv.tries = Math.min(nv.tries, RW.sealEvery - 1);
      }
      for (i = 0; i < tries; i++) for (j = 0; j < POTIONS.length; j++) {
        if (Math.random() < POTIONS[j].drop * more) { givePotion(POTIONS[j].id, 1, '강화 중 획득'); drops.push(POTIONS[j].id); }
      }
      changed();
      return drops;
    },
    // ---- NIVALIS 보스전. 전투 하나를 run 으로 저장해 두고, 페이즈 순서와 지급 여부를 run.paid 로 확인해 보상이 두 번 나가지 않게 한다.
    boss: function () { return JSON.parse(JSON.stringify(save.nival)); },
    bossPower: function () { return RW ? 1 + save.nival.temper * RW.temper.per + (save.nival.blade ? RW.blade.bonus : 0) : 1; },
    bossOpen: function (t) { return t === 0 || (t === 1 && save.nival.wins[0] > 0) || (t === 2 && save.nival.wins[1] > 0); },
    // 입장: 인장을 쓰고 희귀 드롭을 미리 정해 저장한다 (새로고침으로 다시 굴릴 수 없다). 성공하면 전투 번호, 아니면 이유
    bossStart: function (t, lv) {
      var nv = save.nival;
      if (!RW || !RW.tiers[t] || nv.run) return { no: 'busy' };
      if (!api.bossOpen(t)) return { no: 'locked' };
      if (nv.seals < 1) return { no: 'seal' };
      var T = RW.tiers[t];
      nv.seals--; nv.run = { id: Date.now() + '-' + Math.floor(Math.random() * 1e6), tier: t, lv: count(lv), paid: 0, ice: 0,
        scale: T.scale < 1 ? (Math.random() < T.scale ? 1 : 0) : T.scale, heart: Math.random() < T.heart || nv.pity[t] + 1 >= T.pity ? 1 : 0 };
      changed();
      return { id: nv.run.id };
    },
    bossPhase: function (id, p) {                           // p 번째(0~4) 페이즈 돌파 보상. 순서대로 한 번씩만
      var nv = save.nival, run = nv.run;
      if (!run || run.id !== id || p !== run.paid || p > 4) return null;
      var got = [], n = RW.ice[p] * RW.tiers[run.tier].mul;
      run.paid++; run.ice += n; give({ ice: n }, got); if (p === 0) achieve('crack', got);
      changed();
      return got;
    },
    // 끝: d = { win, left 남은 시간(초), clean 얼음 공격을 모두 깼는지 }. 받은 목록 [{ k, n, tag }] 을 돌려준다
    bossEnd: function (id, d) {
      var nv = save.nival, run = nv.run, got = [];
      if (!run || run.id !== id) return null;
      var t = run.tier, T = RW.tiers[t], win = d.win === true && run.paid === 5, left = Math.max(0, Math.min(window.NV.RULES.limit, Number(d.left) || 0)), used = Math.round((window.NV.RULES.limit - left) * 1000);
      if (win) {
        run.ice += RW.iceWin * T.mul; give({ ice: RW.iceWin * T.mul, scale: run.scale, gems: T.gems, tickets: T.tickets, ash: T.ash }, got);
        if (run.heart) give({ heart: 1 }, got, 'rare');
        nv.pity[t] = run.heart ? 0 : nv.pity[t] + 1; nv.wins[t]++; if (!nv.best[t] || used < nv.best[t]) nv.best[t] = Math.max(1, used);
      }
      var rank = window.NV.rankOf(win, left, run.paid), more = Math.ceil(run.ice * (1 + RW.rank[rank]) - 1e-9) - run.ice;
      if (more > 0) give({ ice: more }, got, 'rank');
      if (win) {
        if (nv.wins[t] === 1) { give(T.first, got, 'first'); if (T.title) got.push({ k: 'title', n: T.title, tag: 'first' }); }
        if (d.clean === true) achieve('clean', got);
        if (run.lv <= 17) achieve('ember', got);
        if (t >= 1 && used <= RW.blink * 1000) achieve('blink', got);
        if (nv.wins[0] + nv.wins[1] + nv.wins[2] >= 100) achieve('hundred', got);
      }
      var back = !run.paid; if (back) nv.seals = Math.min(RW.sealMax, nv.seals + 1);      // 1페이즈도 못 깼으면 인장을 돌려준다
      nv.run = null; changed();
      return { got: got, rank: rank, back: back };
    },
    bossTemper: function () {                               // 서리 담금질 한 단계. 실패하지 않는다
      var nv = save.nival, n = nv.temper; if (!RW || n >= RW.temper.ice.length || nv.ice < RW.temper.ice[n] || nv.scale < RW.temper.scale[n]) return false;
      nv.ice -= RW.temper.ice[n]; nv.scale -= RW.temper.scale[n]; nv.temper++; changed(); return true;
    },
    bossCraft: function () {                                // 서리검 제작. 지금 든 검(+20 이상)을 바치므로 단계가 +0 이 된다
      var nv = save.nival, B = RW && RW.blade; if (!B || nv.run || nv.blade || save.level < B.lv || nv.ice < B.ice || nv.scale < B.scale || nv.heart < B.heart) return false;
      nv.ice -= B.ice; nv.scale -= B.scale; nv.heart -= B.heart; nv.blade = true; save.level = 0; changed(); return true;
    },
    bossTrade: function (kind) {                            // 'ice' 결정 → 방지권 · 'heart' 심장 → 결정
      var nv = save.nival, X = RW && RW.trade; if (!X) return false;
      if (kind === 'ice') { if (nv.ice < X.ice) return false; nv.ice -= X.ice; save.tickets += X.tickets; }
      else if (kind === 'heart') { if (nv.heart < 1) return false; nv.heart--; nv.ice += X.heartIce; }
      else return false;
      changed(); return true;
    },
    // 제작: 존재하는 건틀릿 · 미소유 · 재료가 모두 충분할 때만. 차감과 소유 기록을 한 번에 처리해 중복 제작/차감이 없다.
    craftGauntlet: function (id) {
      var d = G.byId(id);
      if (!d) return 'unknown';
      if (d.soon) return 'soon';
      if (save.gauntlets[id]) return 'owned';
      if (save.gems < d.cost) return 'gems';
      if (save.cores < (d.core || 0)) return 'cores';
      if (save.ash < (d.ash || 0)) return 'ash';
      if (d.offer && (save.offer[id] || 0) < d.offer.n) return 'offer';
      if (d.all && !d.all.every(function (x) { return save.gauntlets[x]; })) return 'all';
      save.gems -= d.cost; save.cores -= d.core || 0; save.ash -= d.ash || 0; delete save.offer[id]; save.gauntlets[id] = true; changed();
      return 'ok';
    },
    // 장착: 소유한 건틀릿 하나만. null 이면 해제.
    equipGauntlet: function (id) {
      if (id !== null && !save.gauntlets[id]) return false;
      if (save.gauntlet === id) return true;
      save.gauntlet = id; save.moon = { n: 0, sure: 0 }; changed();
      return true;
    }
  };
  persist();                       // 이전 버전 저장값을 새 형식으로 바로 옮겨 둔다 (환불이 두 번 되지 않게)
  renderWallet();
  if (window.SwordViewer && save.level !== 5) window.SwordViewer.show('fire', save.level, false);      // 저장된 검으로 시작한다 (main.js 의 기본은 +5)
  if (window.SwordViewer) { listeners.push(window.SwordViewer.refresh); window.SwordViewer.refresh(); }   // 행운이 바뀌면 확률 표시도 갱신
})();
