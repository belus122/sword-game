/* nv-main.js — NIVALIS 전투의 진행 · 입력 · HUD. 게임(js/boss-ui.js)이 iframe 으로 띄우고 메시지로 연결한다.
 *   받는 것  setup(검 · 행운 · 재료 상태) · begin(입장 결과) · got(페이즈 보상) · reward(전투 보상)
 *   보내는 것 ready · start · phase · result · act(담금질 · 제작 · 교환) · done
 *   이 화면은 저장소의 검 · 재화를 읽거나 쓰지 않는다. 보상은 게임 쪽이 정하고 저장한 뒤 알려 준 것만 보여 준다. */
(function () {
  'use strict';
  var NV = window.NV, S = window.NVStage, A = window.NVAudio, R = NV.RULES, W = NV.REWARD;
  function $(id) { return document.getElementById(id); }
  var B3 = window.NVBattle, PL = window.NVPlayer, loading = !!(B3 && B3.load);      // 3D 전장. 준비되지 않으면 2D 화면으로 진행한다
  function d3() { return !!(B3 && B3.ready); }
  var cv = $('stage'), info = null, tier = 0, fight = null, mode = 'ready', real = false, won = null, waiting = false, tab = 'war', sure = '', sureT = 0, lootT = [], held = {}, space = false, last = 0, acc = 0, endT = 0, bannerT = 0, freed = 0;
  var pips = document.querySelectorAll('.pips i'), mineB = document.querySelector('#mine b'), burst = $('burst'), burstTx = burst.querySelector('small'), banner = $('banner');
  function fmt(n) { return Math.round(n).toLocaleString('ko-KR'); }
  function tell(d) { if (window.parent !== window) window.parent.postMessage(d, '*'); }
  function idle() { var f = NV.create({ atk: 1, luck: 0, tier: tier }); f.on = false; return f; }      // 준비 화면 뒤에 보일 멈춰 있는 막대

  // ---- 재료 그림과 이름
  var ICON = {
    ice: '<path d="M12 1.5l6 6.5-6 14.5-6-14.5z" fill="#8fe0ff"/><path d="M12 1.5l2 7-2 14-2-14z" fill="#fff"/><path d="M6 8h12" stroke="#2f7fb0"/>',
    scale: '<path d="M12 2c6 2 8 6 8 10 0 5-4 8-8 10-4-2-8-5-8-10 0-4 2-8 8-10z" fill="#c3cedb"/><path d="M12 2c3 6 3 14 0 20-3-6-3-14 0-20z" fill="#fff"/><path d="M5 10c4 3 10 3 14 0" fill="none" stroke="#6b8299"/>',
    heart: '<path d="M12 1.5l9 5.2v10.6l-9 5.2-9-5.2V6.7z" fill="#0d4a7a" stroke="#8fe0ff" stroke-width="1.4"/><path d="M12 6l5 3v6l-5 3-5-3V9z" fill="#6fd6ff"/><circle cx="12" cy="12" r="2.6" fill="#fff"/>',
    seal: '<circle cx="12" cy="12" r="10" fill="#12385c" stroke="#bfeaf2" stroke-width="1.5"/><path d="M12 5v14M6 8.5l12 7M18 8.5l-12 7" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>',
    gems: '<path d="M6 4h12l4 6-10 11L2 10z" fill="#9b7bff"/><path d="M8 10h8l-4 11z" fill="#d8caff"/>',
    tickets: '<path d="M12 2l8 3v6c0 6-4 9.5-8 11-4-1.5-8-5-8-11V5z" fill="#e8f0ff" stroke="#3b6ef6" stroke-width="1.5"/><path d="M8 12l3 3 5-6" fill="none" stroke="#3b6ef6" stroke-width="2"/>',
    ash: '<circle cx="12" cy="13" r="8" fill="#6a5a54"/><circle cx="10" cy="11" r="3" fill="#ff8a4a"/>',
    hexa: '<path d="M9 2h6v2h-1v5l5 9c1 2-0 4-3 4H8c-3 0-4-2-3-4l5-9V4H9z" fill="#ffd66b"/>', abs: '<path d="M9 2h6v2h-1v5l5 9c1 2-0 4-3 4H8c-3 0-4-2-3-4l5-9V4H9z" fill="#5ff2e0"/>',
    star: '<path d="M12 2l3 7 7 .6-5.3 4.7L18.4 22 12 18l-6.4 4 1.7-7.7L2 9.6 9 9z" fill="#ffd98a"/>'
  };
  var NAME = { ice: '얼음 결정', scale: '용의 비늘', heart: '니발리스의 심장', seal: '서리 인장', gems: '원석', tickets: '방지권', ash: '소멸의 재', hexa: 'HEXADECA 포션', abs: 'ABSOLUTE 포션' };
  function icon(k) { return '<svg class="ic" viewBox="0 0 24 24" role="img" aria-label="' + (NAME[k] || '') + '">' + ICON[k] + '</svg>'; }

  // ---- 준비 화면
  function reach(atk, luck, t) {                         // 평균적인 솜씨로 어디까지 갈지 어림한다 (피하느라 못 베는 시간은 난이도마다 다르다)
    var left = R.limit, crit = R.critBase + luck, up = [0.94, 0.9, 0.84][t];
    for (var p = 0; p < 5; p++) { left -= NV.phaseHP(R.tiers[t], p) / (atk * R.phases[p].take * (2.38 + 0.017 * (crit - 5)) * up); if (left < 0) return p; }
    return 5;
  }
  function renderReady() {
    var atk = power(), st = info && info.state;
    if (info) { $('r-sword').textContent = '+' + info.lv + ' ' + info.name; $('r-atk').textContent = fmt(atk); $('r-crit').textContent = (R.critBase + info.luck) + '%';
      $('r-bag').innerHTML = ['seal', 'ice', 'scale', 'heart'].map(function (k) { return '<span title="' + NAME[k] + '">' + icon(k) + '<small>' + { seal: '인장', ice: '결정', scale: '비늘', heart: '심장' }[k] + '</small>' + (k === 'seal' ? st.seals + '/' + W.sealMax : fmt(st[k])) + '</span>'; }).join('');
      $('title-tag').className = 'sub' + (st.ach.hundred || st.wins[2] ? ' won' : ''); $('title-tag').textContent = st.ach.hundred ? '칭호 · 겨울의 증인' : st.wins[2] ? '칭호 · ' + W.tiers[2].title : 'THE ETERNAL FROST · 영원의 겨울'; }
    $('r-tiers').innerHTML = '';
    R.tiers.forEach(function (t, i) {
      var b = document.createElement('button'), n = info ? reach(atk, info.luck, i) : 0; b.type = 'button'; b.className = 'tier' + (info && !info.open[i] ? ' lock' : ''); b.setAttribute('aria-pressed', i === tier ? 'true' : 'false');
      b.innerHTML = '<b></b><span></span><strong></strong><em></em>'; var w = W.tiers[i]; b.children[3].textContent = '승리: 결정 ' + ((9 + W.iceWin) * w.mul) + ' · 비늘 ' + (w.scale < 1 ? w.scale * 100 + '%' : w.scale) + ' · 심장 ' + Math.round(w.heart * 100) + '% · 원석 ' + fmt(w.gems) + ' · 방지권 ' + w.tickets; b.children[0].textContent = t.name; b.children[1].textContent = 'HP ' + fmt(t.hp) + ' → ' + fmt(t.hp * R.regrow) + ' · 권장 +' + t.rec;
      b.children[2].textContent = info && !info.open[i] ? R.tiers[i - 1].name + ' 승리 시 열림' : n >= 5 ? '승리를 노려볼 만합니다' : (n + 1) + '페이즈까지 예상';
      b.addEventListener('click', function () { tier = i; renderReady(); $('r-tiers').children[i].focus(); }); $('r-tiers').appendChild(b);
    });
    var ok = !!info && info.open[tier] && st.seals > 0;
    $('b-start').disabled = !ok || loading; $('b-train').disabled = !info || loading; $('b-start').textContent = loading ? '전장을 불러오는 중' : info && info.open[tier] && st.seals < 1 ? '인장이 없습니다' : '도전하기';
    $('r-note').textContent = !info ? '' : '도전하면 서리 인장 1개를 씁니다. 인장은 강화 200회마다 1개 모입니다' + (st.seals < W.sealMax ? ' (지금 ' + st.tries + '/200)' : ' (가득 참)') + '. 져도 검은 잃지 않고, 연습에는 보상이 없습니다.';
    renderForge(); renderLog();
    ['war', 'forge', 'log'].forEach(function (k) { $('t-' + k).hidden = k !== tab; document.querySelector('[data-tab="' + k + '"]').setAttribute('aria-selected', k === tab ? 'true' : 'false'); });
  }
  function power() { return info ? Math.round(NV.attack(info.rates, info.lv) * info.power) : 0; }
  function need(list) { return '<div class="need">' + list.map(function (r) { return '<span class="' + (r[1] < r[2] ? 'lack' : '') + '">' + (ICON[r[0]] ? icon(r[0]) : '') + (r[3] || fmt(r[1]) + ' / ' + fmt(r[2])) + '</span>'; }).join('') + '</div>'; }
  function renderForge() {                               // 담금질 · 서리검 · 교환
    var box = $('t-forge'); box.innerHTML = ''; if (!info) return;
    var st = info.state, n = st.temper, max = W.temper.ice.length, B = W.blade, can;
    function work(title, desc, extra, act, label, on, ask) {
      var d = document.createElement('div'); d.className = 'work'; d.innerHTML = '<div><h3></h3><p></p>' + extra + '</div><button type="button"></button>';
      d.querySelector('h3').textContent = title; d.querySelector('p').textContent = desc; var b = d.querySelector('button');
      b.textContent = ask && sure === act ? '정말 바치기' : label; b.disabled = !on; b.classList.toggle('sure', !!ask && sure === act); b.setAttribute('data-act', act);
      b.addEventListener('click', function () { if (ask && sure !== act) { sure = act; clearTimeout(sureT); sureT = setTimeout(function () { sure = ''; if (mode === 'ready') renderReady(); }, 4000); renderReady(); return; } sure = ''; tell({ nv: 'act', act: act }); });
      box.appendChild(d);
    }
    var bar = '<div class="steps" aria-hidden="true">'; for (var i = 0; i < max; i++) bar += '<i class="' + (i < n ? 'on' : '') + '"></i>'; bar += '</div>';
    can = n < max && st.ice >= W.temper.ice[n] && st.scale >= W.temper.scale[n];
    work('서리 담금질 ' + n + ' / ' + max, '보스에게 주는 피해가 한 단계마다 2% 늘어납니다. 검이 바뀌어도 유지됩니다. 지금 +' + n * 2 + '%', bar + (n < max ? need([['ice', st.ice, W.temper.ice[n]]].concat(W.temper.scale[n] ? [['scale', st.scale, W.temper.scale[n]]] : [])) : ''), 'temper', n < max ? '담금질' : '완성', can);
    can = !st.blade && st.ice >= B.ice && st.scale >= B.scale && st.heart >= B.heart && info.lv >= B.lv;
    work('ETERNAL FROSTBLADE', st.blade ? '완성했습니다. 보스 피해 +10%, 전투에서 베는 빛이 서리로 바뀝니다.' : '보스 피해 +10%, 전투에서 베는 빛이 서리로 바뀝니다. 지금 든 검(+' + B.lv + ' 이상)을 바쳐야 하며, 검은 +0이 됩니다.',
      st.blade ? '' : need([['ice', st.ice, B.ice], ['scale', st.scale, B.scale], ['heart', st.heart, B.heart], ['', info.lv, B.lv, '지금 든 검 +' + info.lv + ' / +' + B.lv]]), 'craft', st.blade ? '완성' : '제작', can, true);
    work('결정 → 방지권', '얼음 결정 ' + W.trade.ice + '개를 방지권 ' + W.trade.tickets + '장으로 바꿉니다. 보유 방지권 ' + fmt(info.tickets) + '장', need([['ice', st.ice, W.trade.ice]]), 'ice', '교환', st.ice >= W.trade.ice);
    if (st.blade) work('심장 → 결정', '남은 심장 1개를 얼음 결정 ' + W.trade.heartIce + '개로 바꿉니다.', need([['heart', st.heart, 1]]), 'heart', '교환', st.heart > 0);
  }
  function renderLog() {
    if (!info) return; var st = info.state;
    $('t-log').innerHTML = '<table class="rec"><tr><th>난이도</th><th>승리</th><th>최단 시간</th><th>심장 확정까지</th></tr>' + R.tiers.map(function (t, i) { return '<tr><td>' + t.name + '</td><td>' + fmt(st.wins[i]) + '회</td><td>' + (st.best[i] ? (st.best[i] / 1000).toFixed(1) + '초' : '-') + '</td><td>' + Math.max(1, W.tiers[i].pity - st.pity[i]) + '승 이내</td></tr>'; }).join('') + '</table><ul class="ach">' +
      W.ach.map(function (a) { var g = Object.keys(a.give).map(function (k) { return NAME[k] + ' ' + a.give[k]; }).concat(a.title ? ['칭호 "' + a.title + '"'] : []).join(', '); return '<li class="' + (st.ach[a.id] ? 'on' : '') + '"><b>' + a.name + (st.ach[a.id] ? ' · 달성' : '') + '</b>' + a.desc + ' (' + g + ')</li>'; }).join('') + '</ul>';
  }
  function go(next) {
    mode = next; $('s-ready').hidden = next !== 'ready'; $('s-pause').hidden = next !== 'pause'; $('s-result').hidden = next !== 'result';
    document.body.classList.toggle('fight', next === 'fight' || next === 'pause' || next === 'end'); release(); if (d3()) { if (next === 'fight') PL.lock(); else PL.unlock(); }
  }
  function ask() {                                       // 도전: 게임 쪽이 인장을 받아 준 뒤에만 시작한다
    if (!info || waiting || !info.open[tier] || info.state.seals < 1) return;
    A.init(); waiting = true; tell({ nv: 'start', tier: tier });
  }
  function start(paid) {
    if (!info) return;
    lootT.forEach(clearTimeout); lootT = []; real = paid === true; won = null; $('drop').classList.remove('on');
    $('p-note').textContent = real ? '포기하면 패배로 끝납니다. 이미 받은 페이즈 보상은 남습니다.' : '연습 중입니다. 포기해도 잃는 것이 없습니다.';
    A.init(); fight = NV.create({ atk: power(), luck: info.luck, tier: tier }); fight.on = true; fight.live = d3(); fight.frostblade = info.state.blade; S.reset(); acc = 0; if (d3()) { PL.equip(info.lv, info.theme); B3.begin(fight); } go('fight');
    if (document.activeElement) document.activeElement.blur();
    show(real ? 'PHASE 1' : '연습 · PHASE 1', R.phases[0].ko, 2);
  }
  function show(a, b, sec) { banner.children[0].textContent = a; banner.children[1].textContent = b; banner.classList.add('on'); bannerT = sec; }

  // ---- 결과
  var RANK = { diamond: ['다이아', '#9fe9ff'], gold: ['골드', '#ffd98a'], silver: ['실버', '#dbe6f0'], bronze: ['브론즈', '#e0a374'], join: ['참가', '#9db4cb'], none: ['기록 없음', '#9db4cb'] };
  function rows(box, list) {
    var sum = list.reduce(function (a, r) { return a + r[1]; }, 0) || 1; box.innerHTML = '';
    list.forEach(function (r) { var d = document.createElement('div'); d.className = 'rowx'; d.innerHTML = '<span></span><span></span><i></i>'; d.children[0].textContent = r[0]; d.children[1].textContent = fmt(r[1]) + (r[2] || ' (' + Math.round(r[1] / sum * 100) + '%)'); d.children[2].style.width = (r[1] / sum * 100) + '%'; box.appendChild(d); });
  }
  function result() {
    var f = fight, s = f.stat, win = f.over === 'win', used = R.limit - f.time, rk = RANK[f.rank()];
    $('res-title').textContent = win ? '승리' : '패배'; $('res-sub').textContent = f.tier.name + ' · ' + (win ? Math.floor(used / 60) + '분 ' + (used % 60).toFixed(1) + '초 만에 승리' : f.cause === 'cold' ? '체온이 모두 식었습니다' : '시간 초과');
    $('res-rank').textContent = rk[0]; $('res-rank').style.color = rk[1];
    rows($('res-kind'), [['일반', s.normal], ['치명타', s.crit], ['약점', s.weak], ['해방', s.burst]]);
    rows($('res-phase'), R.phases.map(function (p, i) { return [(i + 1) + '페이즈', s.phase[i], ' · ' + s.secs[i].toFixed(0) + '초']; }));
    $('res-note').textContent = '약점 ' + s.weakHit + ' / ' + s.weakAll + ' · 막아 낸 공격 ' + s.iceBreak + ' / ' + s.iceAll + ' · 맞은 횟수 ' + s.hurt + worst(s.by) + (win ? '' : ' · 남은 HP ' + fmt(f.hp));
    $('loot').innerHTML = ''; document.querySelector('#s-result details').open = !real;
    $('b-again').textContent = real ? '다시 도전' : '다시 연습'; $('b-again').disabled = real && info.state.seals < 1; if ($('b-again').disabled) $('b-again').textContent = '인장이 없습니다';
    if (real) { if (won) loot(won); } else $('res-sub').textContent = '연습 · ' + $('res-sub').textContent;
    go('result');
  }
  function worst(by) { var k = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; })[0]; return k && R.moves[k] ? ' (가장 아팠던 공격: ' + R.moves[k].ko + ')' : ''; }
  function loot(end) {                                   // 받은 것을 하나씩 녹여 낸다. 심장은 잠시 정적 뒤에 나온다
    var box = $('loot'), at = 250, sum = {}, list = [], TAG = { first: '첫 승리', ach: '업적', rare: '희귀' };
    end.got.forEach(function (g) {                       // 같은 재료는 한 칸에 모은다 (희귀 · 칭호 · 업적은 따로)
      if (g.k === 'ach' || g.k === 'title' || g.tag === 'rare') { list.push(g); return; }
      if (!sum[g.k]) list.push(sum[g.k] = { k: g.k, n: 0, tags: [] }); sum[g.k].n += g.n; if (TAG[g.tag] && sum[g.k].tags.indexOf(TAG[g.tag]) < 0) sum[g.k].tags.push(TAG[g.tag]);
    });
    list.sort(function (a, b) { function o(g) { return g.tag === 'rare' ? 2 : g.k === 'ach' || g.k === 'title' ? 1 : 0; } return o(a) - o(b); });
    box.innerHTML = '';
    if (end.back) box.innerHTML = '<div class="on gold">' + icon('seal') + '<span><b>인장을 돌려받았습니다</b><small>1페이즈를 넘지 못해 인장을 쓰지 않았습니다</small></span></div>';
    list.forEach(function (g) {
      var d = document.createElement('div'), text = g.k === 'ach' || g.k === 'title', rare = g.tag === 'rare'; if (text) d.className = 'gold'; if (rare) d.className = 'rare';
      d.innerHTML = icon(text ? 'star' : g.k) + '<span><b></b><small></small></span>'; d.querySelector('b').textContent = text ? g.n : rare ? NAME[g.k] : '+' + fmt(g.n);
      d.querySelector('small').textContent = text ? (g.k === 'ach' ? '업적 달성' : '새 칭호') : rare ? '아직도 천천히 뛰는 푸른 심장' : NAME[g.k] + (g.tags.length ? ' (' + g.tags.join(', ') + ' 포함)' : ''); box.appendChild(d);
      at += rare ? 1100 : 170; lootT.push(setTimeout(function () { d.classList.add('on'); A.play(rare ? 'heart' : 'loot'); }, at));
    });
  }

  // ---- 입력
  function release() { held = {}; space = false; if (d3()) PL.release(); if (fight) fight.hold = false; }
  function near(p, x, y) { var dx = p.x - x, dy = p.y - y, r = p.r * 1.25; return dx * dx + dy * dy <= r * r; }
  cv.addEventListener('pointerdown', function (e) {
    if (mode !== 'fight') return; if (d3()) { B3.skip(); return; } if (e.button > 0) return; e.preventDefault();
    held[e.pointerId] = 1; try { cv.setPointerCapture(e.pointerId); } catch (x) {}
    if (fight.ice) { var p = S.iceAt(fight); if (near(p, e.clientX, e.clientY) && fight.breakIce()) { var last = fight.events[fight.events.length - 1]; last.x = p.x; last.y = p.y; } }
    if (fight.weak) { var wp = S.weakAt(fight); if (near(wp, e.clientX, e.clientY) && fight.hitWeak()) fight.events.forEach(function (x) { if (x.kind === 'weak') x.pos = wp; }); }
  });
  function up(e) { delete held[e.pointerId]; }
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('lostpointercapture', up); cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  function doBurst() { if (mode === 'fight') fight.burst(); }
  burst.addEventListener('pointerdown', function (e) { e.preventDefault(); doBurst(); });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (performance.now() - freed < 300) return; if (mode === 'fight') go('pause'); else if (mode === 'pause') go('fight'); else if (mode === 'ready' || mode === 'result') tell({ nv: 'done' }); return; }
    if (mode !== 'fight') return;
    if (e.code === 'Space') { e.preventDefault(); if (d3()) B3.skip(); else space = true; } else if (e.code === 'KeyF' && !e.repeat) doBurst();
  });
  window.addEventListener('keyup', function (e) { if (e.code === 'Space') space = false; });
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', function () { if (document.hidden && mode === 'fight') go('pause'); });
  $('b-start').addEventListener('click', ask); $('b-train').addEventListener('click', function () { start(false); }); $('b-again').addEventListener('click', function () { if (real) ask(); else start(false); });
  document.querySelectorAll('.tabs button').forEach(function (b) { b.addEventListener('click', function () { tab = b.getAttribute('data-tab'); renderReady(); }); }); $('b-tier').addEventListener('click', function () { fight = null; if (d3()) B3.leave(); S.reset(); renderReady(); go('ready'); });
  $('b-pause').addEventListener('click', function () { if (mode === 'fight') go('pause'); }); $('b-resume').addEventListener('click', function () { go('fight'); });
  $('b-quit').addEventListener('click', function () { if (real) { tell({ nv: 'result', win: false }); real = false; } fight = null; if (d3()) B3.leave(); S.reset(); banner.classList.remove('on'); renderReady(); go('ready'); });
  document.querySelectorAll('.b-exit').forEach(function (b) { b.addEventListener('click', function () { tell({ nv: 'done' }); }); });
  function renderMute() { var m = A.isMuted(); $('b-mute').innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/>' + (m ? '<path d="M16 9.5l5 5M21 9.5l-5 5"/>' : '<path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>') + '</svg>'; $('b-mute').setAttribute('aria-label', m ? '소리 켜기' : '소리 끄기'); }
  $('b-mute').addEventListener('click', function () { A.mute(!A.isMuted()); renderMute(); this.blur(); });
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) $('r-key').hidden = true;

  // ---- 진행
  function handle(e) {
    if (d3()) { B3.onEvent(e, fight); window.NVDragon.onEvent(e, fight); }
    S.onEvent(e, fight);
    if (e.type === 'hit') A.play(e.kind); else if (e.type === 'weak') A.play('weakup'); else if (e.type === 'ice' || e.type === 'icebreak' || e.type === 'freeze' || e.type === 'gauge' || e.type === 'hurt') A.play(e.type);
    else if (e.type === 'phase') { if (real) tell({ nv: 'phase', phase: e.from }); A.play('phase'); if (e.heal) { A.play('heal'); show('겨울은 끝나지 않는다', '부서진 얼음이 다시 자라나 HP가 처음의 ' + R.regrow + '배가 됩니다', 4.6); } else show('PHASE ' + (e.from + 2), R.phases[e.from + 1].ko, 2.4); }
    else if (e.type === 'start') { if (e.phase === 3) show('PHASE 4', R.phases[3].ko, 1.8); }
    else if (e.type === 'win' || e.type === 'lose') {
      if (real) {                                        // 연출을 기다리지 않고 바로 지급받는다 (도중에 새로고침해도 보상이 남는다)
        if (e.type === 'win') tell({ nv: 'phase', phase: 4 });
        tell({ nv: 'result', win: e.type === 'win', left: fight.time, clean: fight.stat.hurt === 0 });
      }
      A.play(e.type); endT = d3() ? (e.type === 'win' ? 6.4 : 4.6) : e.type === 'win' ? 3.2 : 2.4; show(e.type === 'win' ? '겨울이 끝났다' : e.cause === 'cold' ? '얼어붙었다' : '시간이 다했다', e.type === 'win' ? '첫 햇살이 비칩니다' : 'NIVALIS 가 다시 눈을 감습니다', 9); go('end'); }
  }
  var warmN = -1, warmTx = document.querySelector('#warm b'), warmBar = document.querySelector('#warm .bar i'), dash = $('dash');
  function hud() {
    var f = fight, s = f.stat, t = Math.ceil(f.time), P = f.trans > 0 && !f.healing() ? f.phase + 1 : f.phase;
    $('timer').textContent = Math.floor(t / 60) + ':' + ('0' + t % 60).slice(-2); $('timer').classList.toggle('low', t <= 30);
    $('ph-name').textContent = R.phases[P].name; for (var i = 0; i < 5; i++) pips[i].className = i < P ? 'done' : i === P ? 'on' : '';
    var wm = Math.ceil(f.warm); if (wm !== warmN) { warmN = wm; warmTx.textContent = wm; warmBar.style.width = wm / R.warm * 100 + '%'; $('warm').classList.toggle('low', wm <= 35); } if (d3()) { var dr = PL.dashReady(); dash.style.setProperty('--d', dr.toFixed(3)); dash.classList.toggle('full', dr >= 1); $('t-dash').style.setProperty('--d', dr.toFixed(3)); }
    mineB.textContent = fmt(s.normal + s.crit + s.weak + s.burst); burst.style.setProperty('--g', f.gauge); burst.classList.toggle('full', f.gauge >= R.gauge); burstTx.textContent = f.gauge >= R.gauge ? '사용!' : f.gauge + '%';
  }
  var still = idle(), STEP = 1 / 60;
  function frame(now) {
    var dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
    if (mode === 'fight') {
      fight.hold = d3() ? PL.fire : space || Object.keys(held).length > 0;
      if (d3() && B3.busy()) acc = 0; else for (acc += dt; acc >= STEP; acc -= STEP) fight.step(STEP);
      while (fight.events.length) handle(fight.events.shift());
    } else if (mode === 'end') { endT -= dt; if (endT <= 0) { banner.classList.remove('on'); result(); } }
    if (bannerT > 0 && mode !== 'pause') { bannerT -= dt; if (bannerT <= 0) banner.classList.remove('on'); }
    if (fight) hud();
    if (d3() && mode === 'fight') window.NVWorld.pace(dt * 1000); A.wind(d3() && fight && mode !== 'pause' ? 0.15 + window.NVWorld.wind() / 9 : 0);
    S.draw(fight || still, mode === 'pause' ? 0 : dt);
    requestAnimationFrame(frame);
  }
  window.addEventListener('message', function (e) {
    if (e.source !== window.parent || !e.data) return;
    var d = e.data;
    if (info && d.state) info.state = d.state;
    if (d.nv === 'begin') { waiting = false; if (d.ok) start(true); else if (mode === 'ready') renderReady(); return; }
    if (d.nv === 'got') { var n = 0; d.got.forEach(function (g) { if (g.k === 'ice') n += g.n; }); $('drop').innerHTML = icon('ice') + '얼음 결정 +' + n; $('drop').classList.add('on'); lootT.push(setTimeout(function () { $('drop').classList.remove('on'); }, 2200)); return; }
    if (d.nv === 'reward') { for (var i = 0; i < 3; i++) info.open[i] = i === 0 || info.state.wins[i - 1] > 0; won = d.end; if (mode === 'ready') renderReady(); return; }
    if (d.nv !== 'setup') return;
    if (!Array.isArray(d.rates) || !(d.lv >= 0 && d.lv < d.rates.length)) return;
    info = { theme: String(d.theme || 'fire'), lv: Math.floor(d.lv), name: String(d.name || ''), luck: Math.max(0, Number(d.luck) || 0), rates: d.rates, power: Number(d.power) || 1, open: d.open, tickets: d.tickets, state: d.state }; if (d3()) PL.equip(info.lv, info.theme);
    if (d.did) { if (d.did !== 'no') A.play(d.did === 'craft' ? 'heart' : 'loot'); renderReady(); var bt = document.querySelector('[data-act="' + d.did + '"]'); if (bt) bt.focus(); return; }
    var atk = power(); for (tier = 2; tier > 0 && (!info.open[tier] || reach(atk, info.luck, tier) < 5); tier--); renderReady();      // 이길 만한 가장 높은 난이도를 골라 둔다
  });
  window.NVGame = { get fight() { return fight; }, get mode() { return mode; } };      // 확인용
  renderMute(); renderReady(); requestAnimationFrame(frame); tell({ nv: 'ready' });
  if (loading) { PL.bind(function () { return mode === 'fight' && !B3.busy(); }); PL.onburst = doBurst; PL.onunlock = function () { if (mode === 'fight') { freed = performance.now(); go('pause'); } };
    B3.load().then(function () { document.body.classList.add('d3'); if (info) PL.equip(info.lv, info.theme); }, function (e) { console.warn('3D 전장을 불러오지 못해 2D 화면으로 진행합니다', e); $('dragon').style.display = 'none'; }).then(function () { loading = false; if (mode === 'ready') renderReady(); }); }
  $('sens').value = PL && PL.sens ? PL.sens() : 1; $('sens').addEventListener('input', function () { if (PL && PL.sens) PL.sens(Number(this.value)); });
  if (window.parent === window) $('r-sword').textContent = '게임 화면의 "보스" 버튼으로 열어 주세요';
})();
