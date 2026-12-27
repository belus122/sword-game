/* boss-ui.js — 게임 화면의 "보스" 버튼. nivalis.html 을 iframe 으로 띄우고, 지금 든 검과 행운을 넘긴다.
 *   전투 동안 강화 · 판매 · 포션을 잠그고 뒤의 뷰어는 그리지 않는다.
 *   보상은 여기서 Shop.boss* 로만 지급한다. 보스 화면은 '몇 페이즈를 깼다' 같은 사실만 알리고 저장소를 직접 건드리지 않는다. */
(function () {
  'use strict';
  var V = window.SwordViewer, S = window.Shop, btn = document.getElementById('btn-boss'), box = document.getElementById('boss'), frame = null, timer = 0, run = null;
  if (!V || !V.potion || !S || !S.boss || !btn || !box) return;
  function close() {
    clearTimeout(timer); if (!frame) return;
    if (run) { S.bossEnd(run, { win: false }); run = null; }      // 전투 도중 닫으면 패배
    frame.remove(); frame = null; box.classList.remove('on'); V.state.hold = false; V.potion.lock(false); btn.focus();
  }
  function open() {
    if (frame || !V.potion.idle()) return;
    S.close(); if (window.GauntletForge && window.GauntletForge.close) window.GauntletForge.close(); if (window.Potions) window.Potions.close();
    V.potion.lock(true); V.state.hold = true; box.classList.add('on');
    frame = document.createElement('iframe'); frame.src = 'nivalis.html'; frame.allow = 'autoplay'; frame.title = 'NIVALIS 보스전'; box.appendChild(frame);
    timer = setTimeout(function () { close(); V.potion.say('보스전을 불러오지 못했습니다. 다시 시도해 주세요', 'fail'); }, 20000);
  }
  window.addEventListener('message', function (e) {
    if (!frame || e.source !== frame.contentWindow || !e.data) return;
    if (e.data.nv === 'ready') {
      clearTimeout(timer); setup(V.getLevel()); frame.focus();
    } else if (e.data.nv === 'done') close();
    else if (e.data.nv === 'start') {
      if (run) return; var r = S.bossStart(e.data.tier, V.getLevel()); run = r.id || null; tell({ nv: 'begin', ok: !!r.id, no: r.no, state: S.boss() });
    } else if (e.data.nv === 'phase') { var got = run && S.bossPhase(run, e.data.phase); if (got) tell({ nv: 'got', got: got, state: S.boss() }); }
    else if (e.data.nv === 'result') { var end = run && S.bossEnd(run, e.data); run = null; if (end) tell({ nv: 'reward', end: end, state: S.boss() }); }
    else if (e.data.nv === 'act' && !run) {
      var did = e.data.act === 'temper' ? S.bossTemper() : e.data.act === 'craft' ? S.bossCraft() : S.bossTrade(e.data.act);
      if (did && e.data.act === 'craft') V.setLevel(0, false);                 // 바친 검은 사라진다
      setup(did && e.data.act === 'craft' ? 0 : V.getLevel(), did ? e.data.act : 'no');
    }
  });
  function tell(d) { if (frame && frame.contentWindow) frame.contentWindow.postMessage(d, '*'); }
  function setup(lv, did) {
    tell({ nv: 'setup', lv: lv, theme: V.getTheme(), name: window.SwordModel.getConfig(V.getTheme(), lv).name, luck: S.getLuck(), rates: V.rates, power: S.bossPower(), open: [0, 1, 2].map(S.bossOpen), tickets: S.getTickets(), state: S.boss(), did: did });
  }
  function label() { var n = S.boss().seals; btn.textContent = '보스' + (n ? ' · 인장 ' + n : ''); btn.title = '서리 인장은 강화 200회마다 1개씩, 최대 3개까지 모입니다'; }
  S.onChange(label); label();
  btn.addEventListener('click', open);
  window.Boss = { open: open, close: close };
})();
