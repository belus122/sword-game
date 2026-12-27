/* er-ui.js — ERROR BIOME 의 알림(픽셀 글자) · 남은 시간 · 테스트 버튼. 규칙은 biome.js 에 있다. */
(function (global) {
  'use strict';
  var B = global.Biome, V = global.SwordViewer, A = global.ErrorAudio, btn = document.getElementById('btn-testerr'), hud = document.getElementById('er-hud'), box = document.getElementById('er-note'); if (!B || !hud || !box) return;
  var CALM = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches), SEC = B.DURATION / 1000;
  var LINES = ['ERROR BIOME HAS APPEARED!', 'GLOBAL LUCK: x' + B.LUCK, 'DURATION: ' + SEC + ' SECONDS'];
  var FONT = { A: '0E11111F111111', B: '1E11111E11111E', C: '0E11101010110E', D: '1E11111111111E', E: '1F10101E10101F', G: '0E11101711110F', H: '1111111F111111', I: '0E04040404040E', K: '11121418141211', L: '1010101010101F', M: '111B1515111111', N: '11111915131111', O: '0E11111111110E', P: '1E11111E101010', R: '1E11111E141211', S: '0F10100E01011E', T: '1F040404040404', U: '1111111111110E',
    x: '0000110A040A11', '0': '0E11131519110E', '1': '040C040404040E', '2': '0E11010204081F', '3': '1F02040201110E', '4': '02060A121F0202', '5': '1F101E0101110E', '6': '0608101E11110E', '7': '1F010204080808', '8': '0E11110E11110E', '9': '0E11110F01020C', '!': '04040404040004', ':': '00000400000400', '.': '00000000000404', ' ': '00000000000000' };
  var KEYS = 'ABCDEGHIKLMNOPRSTU0123456789';

  // ---- 알림: 도트 하나하나를 직접 찍어 작은 캔버스에 그리고 그대로 키운다
  var cv = box.querySelector('canvas'), g = cv.getContext('2d'), WID = 240, HEI = 96, start = -1, lastTick = -1; cv.width = WID; cv.height = HEI;
  function rnd(a, b) { var v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); }
  function text(s, y, z, col, seen, tk, dx) {
    var x0 = Math.round((WID - (s.length * 6 - 1) * z) / 2) + dx, i, r, c;
    g.fillStyle = col;
    for (i = 0; i < s.length; i++) {
      var ch = s[i], ok = i < seen; if (!ok) { if (ch === ' ' || i > seen + 5) continue; ch = KEYS[Math.floor(rnd(i, tk) * KEYS.length)]; }
      var f = FONT[ch]; if (!f) continue;
      for (r = 0; r < 7; r++) { var b = parseInt(f.substr(r * 2, 2), 16); for (c = 0; c < 5; c++) if (b >> (4 - c) & 1) g.fillRect(x0 + (i * 6 + c) * z, y + r * z, z, z); }
    }
  }
  function draw(t, tk) {
    var close = Math.max(0, (t - 3.5) / 0.45), k, r, hit = CALM ? 0 : (t < 0.5 || (tk % 17 < 2)) ? 1 : 0.18;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, WID, HEI);
    for (r = 0; r < 24; r++) {                               // 가장자리가 뜯긴 검은 띠
      var y = r * 4, edge = Math.abs(r - 11.5) / 12, open = Math.min(1, t * 5 - edge * 0.6); if (open <= 0 || edge > 1 - close) continue;
      var a = Math.floor(rnd(r, CALM ? 1 : Math.floor(tk / 4)) * 9), w = (WID - a * 2) * open; g.fillStyle = 'rgba(6,1,8,.93)'; g.fillRect((WID - w) / 2, y, w, 4);
      if (r === 0 || r === 23) { g.fillStyle = '#ff1230'; g.fillRect((WID - w) / 2, r ? y + 2 : y, w, 2); }
      if (rnd(r, tk + 40) > 0.9 - 0.3 * hit) { g.fillStyle = rnd(r, 3) > 0.5 ? '#7a22ff' : '#ff1230'; g.fillRect(rnd(r, tk) * WID, y + 1, 6 + rnd(tk, r) * 26 * hit, 2); }
    }
    if (close > 0.5) return;
    var s1 = t < 0.25 ? -9 : (t - 0.25) * 30, off = CALM ? 0 : hit > 0.5 ? 3 : 1;
    g.globalCompositeOperation = 'lighter';
    [['#ff0022', -off], ['#00ff44', 0], ['#0044ff', off]].forEach(function (c, n) {
      if (CALM) { if (n) return; c = ['#ffffff', 0]; }
      text('ERROR BIOME', 11, 3, c[0], s1, tk, c[1]); text('HAS APPEARED!', 37, 2, c[0], s1 - 9, tk + 7, c[1]); text(LINES[1], 61, 1, c[0], s1 - 26, tk + 11, 0); text(LINES[2], 74, 1, c[0], s1 - 36, tk + 13, 0);
    });
    g.globalCompositeOperation = 'source-over'; if (CALM) return;
    for (k = 0; k < (hit > 0.5 ? 5 : 1); k++) {              // 가로 띠를 잘라 옆으로 민다
      var yy = Math.floor(rnd(k, tk + 5) * HEI), hh = 1 + Math.floor(rnd(k, tk + 6) * 6); if (yy + hh > HEI) continue;
      var im = g.getImageData(0, yy, WID, hh); g.clearRect(0, yy, WID, hh); g.putImageData(im, Math.round((rnd(k, tk + 8) - 0.5) * (hit > 0.5 ? 40 : 8)), yy);
    }
  }
  function note() { box.querySelector('p').textContent = LINES.join(' '); box.classList.add('on'); start = performance.now(); lastTick = -1; }
  function hideNote() { start = -1; box.classList.remove('on'); }

  // ---- 남은 시간: 칸 하나가 1초
  var secEl = hud.querySelector('b'), bar = hud.querySelector('.bar'), cells = [], i; for (i = 0; i < SEC; i++) { cells.push(bar.appendChild(document.createElement('i'))); }
  function tick() {
    if (start >= 0) { var t = (performance.now() - start) / 1000, tk = Math.floor(t * 16); if (t > 4) hideNote(); else if (tk !== lastTick) { lastTick = tk; draw(t, tk); } }
    if (!B.isError()) return;
    var l = B.left() / 1000, n = Math.ceil(l); secEl.textContent = l.toFixed(1); hud.classList.toggle('end', l <= 5);
    if (hud._n !== n) { hud._n = n; cells.forEach(function (c, k) { c.className = k < n ? '' : 'off'; }); btn.textContent = '에러 바이옴 ' + n + '초'; }
    if (A) A.mute(V.covered());                              // 컷신 · 보스전 · 제작소가 화면을 덮는 동안은 소리를 줄인다
  }
  V.onFrame(tick);
  B.on(function (e) {
    if (e === 'error-start') { hud._n = -1; hud.hidden = false; btn.disabled = true; document.body.classList.add('er-on'); note(); tick(); if (A) A.start(); V.potion.say('ERROR BIOME · 모든 강화 확률 ×' + B.LUCK, 'ok'); }
    else if (e === 'error-end') { hud.hidden = true; btn.disabled = false; btn.textContent = '테스트 에러 바이옴'; document.body.classList.remove('er-on'); hideNote(); if (A) A.stop(); V.potion.say('ERROR BIOME 종료 · 강화 확률이 원래대로 돌아왔습니다'); }
  });
  // 테스트용: 1% 확률을 거치지 않고 바로 발동한다. 정식 공개 전에 이 버튼을 뺀다.
  btn.addEventListener('click', function () { B.startError(); });
})(window);
