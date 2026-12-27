/* nv-stage.js — NIVALIS 전투 화면의 앞쪽 층: 얼음 HP 막대 · 십자선 · 약점과 얼음 문양 · 피해 숫자 · 서리.
 *   평소에는 뒤에 3D 전장(nv-battle.js)이 있다. 3D 를 쓸 수 없는 기기에서는 이 파일이 2D 설원까지 그려 막대만으로 싸운다.
 *   NVStage.draw(fight, dt)  · onEvent(e, fight)  · weakAt / iceAt(fight) 는 2D 화면에서 누를 위치 {x, y, r} */
(function () {
  'use strict';
  var cv = document.getElementById('stage'), front = cv.getContext('2d'), sky = document.getElementById('sky'), back = sky.getContext('2d'), g = front, BT = window.NVBattle, WD = window.NVWorld, PL = window.NVPlayer, D3 = false, up = 0, LOW = !!(window.PERF && window.PERF.low), TAU = Math.PI * 2;
  var CALM = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var W = 0, H = 0, T = 0, B = { x: 0, y: 0, w: 0, h: 0 };
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ss(a, b, x) { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }
  function mix(a, b, k) { return a + (b - a) * k; }
  function rgba(c, a) { return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + clamp(a).toFixed(3) + ')'; }
  var seed = 20261; function R() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

  // 페이즈별 하늘 · 바람 · 눈의 흐름
  var LOOK = [
    { a: [4, 9, 22], b: [24, 50, 84], glow: [90, 170, 230], wind: 0.12, fall: 0.35, aur: 0, shard: 0, mono: 0 },
    { a: [7, 20, 38], b: [44, 92, 124], glow: [120, 215, 255], wind: 0.75, fall: 0.8, aur: 0, shard: 0, mono: 0 },
    { a: [13, 18, 46], b: [84, 96, 160], glow: [170, 200, 255], wind: 0.35, fall: 0.5, aur: 0, shard: 1, mono: 0 },
    { a: [9, 10, 13], b: [104, 113, 122], glow: [240, 248, 255], wind: 0, fall: 0, aur: 0, shard: 0.7, mono: 1 },
    { a: [4, 14, 38], b: [28, 112, 134], glow: [130, 255, 236], wind: 0.2, fall: 0.3, aur: 1, shard: 0.4, mono: 0 }
  ];
  var L = JSON.parse(JSON.stringify(LOOK[0]));
  function easeLook(to, k) {
    for (var i = 0; i < 3; i++) { L.a[i] = mix(L.a[i], to.a[i], k); L.b[i] = mix(L.b[i], to.b[i], k); L.glow[i] = mix(L.glow[i], to.glow[i], k); }
    ['wind', 'fall', 'aur', 'shard', 'mono'].forEach(function (n) { L[n] = mix(L[n], to[n], k); });
  }

  // ---- 고정 모양 (한 번만 만든다)
  var snow = [], shards = [], ridges = [], facets = [], cracks = [], icicles = [], horns = [], i, j;
  for (i = 0; i < (LOW ? 90 : 210); i++) snow.push({ x: R(), y: R(), z: 0.25 + R() * R() * 1.1, p: R() * TAU });
  for (i = 0; i < 16; i++) { var pts = [], n = 4 + (R() * 3 | 0); for (j = 0; j < n; j++) pts.push([Math.cos(j / n * TAU) * (0.45 + R() * 0.75), Math.sin(j / n * TAU) * (0.45 + R() * 0.75)]); shards.push({ x: R(), y: 0.08 + R() * 0.74, s: 7 + R() * 24, p: R() * TAU, v: 0.1 + R() * 0.25, pts: pts }); }
  for (j = 0; j < 3; j++) { var rg = [], hh = 0; for (i = 0; i <= 44; i++) { hh = mix(hh, R(), 0.62); rg.push(hh); } ridges.push(rg); }
  for (i = 0; i < 84; i++) facets.push({ x: i / 84 + (R() - 0.5) * 0.02, w: 0.012 + R() * 0.03, sk: (R() - 0.5) * 1.6, l: R(), top: R() < 0.5 });
  for (i = 0; i < 30; i++) { var cp = [[0, R() < 0.5 ? 0 : 1]], cx = 0, cy = cp[0][1], dir = cy ? -1 : 1; for (j = 0; j < 5; j++) { cx += (R() - 0.5) * 0.7; cy += dir * (0.12 + R() * 0.16); cp.push([cx, cy]); } cracks.push({ x: 0.02 + (i * 0.618 % 1) * 0.96, at: (i + 1) / 31, pts: cp, br: [(R() - 0.5) * 1.1, (R() - 0.5) * 0.7] }); }
  for (i = 0; i < 34; i++) icicles.push({ x: (i + 0.2 + R() * 0.6) / 34, l: 0.22 + R() * R() * 1.15, w: 0.10 + R() * 0.12, k: 1 });
  for (i = 34; i < 34 * window.NV.RULES.regrow; i++) { j = icicles[i % 34]; icicles.push({ x: j.x + (i / 34 | 0), l: j.l, w: j.w, k: 0 }); }      // 자라난 막대의 고드름
  for (i = -3; i <= 3; i++) horns.push({ i: i, h: 1.75 - Math.abs(i) * 0.36, k: 1 });

  var au = document.createElement('canvas'), ag = au.getContext('2d'); au.width = 96; au.height = 40;

  // ---- 움직이는 상태
  var ghost = 1, shown = 1, shake = 0, flash = 0, frost = 0, crackK = 0, beatT = 0, beat = 0, parts = [], nums = [], slashes = [], rings = [], heal = 0, dead = 0, blade = false, intro = 0, lastPhase = -1;
  function reset() { ghost = shown = 1; shake = flash = frost = crackK = heal = dead = intro = 0; lastPhase = -1; parts = []; nums = []; slashes = []; rings = []; icicles.forEach(function (c) { c.k = 1; }); horns.forEach(function (c) { c.k = 1; }); icicles.forEach(function (c) { if (c.x > 1) c.k = 0; }); hurtK = 0; }
  function resize() {
    var pr = window.PERF ? window.PERF.pr(2) : 1, w = window.innerWidth, h = window.innerHeight;
    [cv, sky].forEach(function (c, n) { var p = n ? Math.min(pr, 1.25) : pr; if (c.width !== Math.round(w * p) || c.height !== Math.round(h * p)) { c.width = Math.round(w * p); c.height = Math.round(h * p); } (n ? back : front).setTransform(c.width / w, 0, 0, c.height / h, 0, 0); });
    W = w; H = h; front.clearRect(0, 0, W, H);
    B.h = Math.max(30, Math.min(60, H * 0.075, W * 0.12) * (1 - 0.28 * up)); if (D3) B.h = W < 620 ? 24 : 28; B.w = Math.min(1080, W * (W < 620 ? 0.94 : 0.88) - B.h - 12); if (D3) B.w = Math.min(680, W * 0.9 - B.h - 12); B.x = (W - B.w) / 2; B.y = mix(H * (H < 480 ? 0.45 : 0.4), H < 480 ? 74 : W < 620 ? 134 : 92, up) - B.h / 2;
  }
  function spark(x, y, n, o) {
    var max = LOW ? 130 : 300;
    for (var q = 0; q < n && parts.length < max; q++) {
      var an = o.an === undefined ? Math.random() * TAU : o.an + (Math.random() - 0.5) * (o.spread || 1), v = (o.v || 200) * (0.3 + Math.random());
      parts.push({ x: x, y: y, vx: Math.cos(an) * v, vy: Math.sin(an) * v, g: o.g === undefined ? 520 : o.g, t: 0, d: (o.d || 0.8) * (0.6 + Math.random() * 0.8), s: (o.s || 5) * (0.4 + Math.random()), r: Math.random() * TAU, c: o.c || [200, 238, 255], ice: !o.soft });
    }
  }
  function barX(k) { return B.x + B.w * k; }

  // ---- 배경
  function drawSky(f) {
    var bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, rgba(L.a, 1)); bg.addColorStop(0.72, rgba(L.b, 1)); bg.addColorStop(1, rgba([L.b[0] * 0.55, L.b[1] * 0.6, L.b[2] * 0.68], 1));
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    if (L.aur > 0.02) {                                                // 오로라: 작은 캔버스에 그려 크게 늘리면 줄무늬 없이 부드럽다
      var AW = au.width, AH = au.height; ag.clearRect(0, 0, AW, AH); ag.globalCompositeOperation = 'lighter';
      for (var r = 0; r < 2; r++) for (var q = 0; q < AW; q++) {
        var u = q / AW * 5 + r * 2.3, y = AH * (0.08 + r * 0.12) + Math.sin(u + T * 0.23) * AH * 0.08 + Math.sin(u * 2.3 - T * 0.17) * AH * 0.035, hh = AH * (0.6 + 0.2 * Math.sin(u * 1.7 + T * 0.4));
        var a = L.aur * (0.26 + 0.17 * Math.sin(u * 3.1 + T * 0.6) + 0.07 * Math.sin(u * 11 - T * 1.1)), gr = ag.createLinearGradient(0, y, 0, y + hh);
        gr.addColorStop(0, 'rgba(90,255,215,0)'); gr.addColorStop(0.25, r ? rgba([150, 130, 255], a) : rgba([80, 255, 205], a)); gr.addColorStop(1, 'rgba(70,170,255,0)');
        ag.fillStyle = gr; ag.fillRect(q, y, 1, hh);
      }
      g.globalCompositeOperation = 'lighter'; g.imageSmoothingEnabled = true; g.drawImage(au, 0, 0, W, H * 0.62); g.globalCompositeOperation = 'source-over';
    }
    for (var m = 0; m < 3; m++) {                                      // 얼어붙은 산맥 세 겹, 가운데 겹에는 왕국의 첨탑
      var base = H * (0.70 + m * 0.085), amp = H * (0.22 - m * 0.05), rg = ridges[m], dk = 0.80 - m * 0.2, col = [L.b[0] * dk, L.b[1] * dk, L.b[2] * dk];
      g.fillStyle = rgba(col, 1); g.beginPath(); g.moveTo(0, H);
      for (var p = 0; p < rg.length; p++) g.lineTo(p / (rg.length - 1) * W, base - rg[p] * amp);
      g.lineTo(W, H); g.closePath(); g.fill();
      if (m === 1) for (var t = 0; t < 9; t++) { var tx = W * (0.5 + (t - 4) * 0.028), th = H * (0.21 - Math.abs(t - 4) * 0.026 - (t % 2) * 0.025), tw = Math.max(4, W * 0.0065); g.beginPath(); g.moveTo(tx - tw, base); g.lineTo(tx - tw * 0.7, base - th * 0.7); g.lineTo(tx, base - th); g.lineTo(tx + tw * 0.7, base - th * 0.7); g.lineTo(tx + tw, base); g.fill(); }
    }
    var mist = g.createLinearGradient(0, H * 0.6, 0, H); mist.addColorStop(0, rgba(L.b, 0)); mist.addColorStop(0.55, rgba([L.b[0] + 26, L.b[1] + 30, L.b[2] + 34], 0.42)); mist.addColorStop(1, rgba([L.a[0], L.a[1], L.a[2]], 0.9));
    g.fillStyle = mist; g.fillRect(0, H * 0.6, W, H * 0.4);
  }
  function drawHeart(f) {                                              // 막대 뒤에서 뛰는 육각 심장빛
    var cx = W / 2, cy = B.y + B.h / 2, r = Math.min(W, H) * (0.34 + 0.05 * beat + 0.12 * heal), a = (0.22 + 0.2 * beat + 0.4 * heal) * (1 - dead);
    var gr = g.createRadialGradient(cx, cy, 0, cx, cy, r * 1.7); gr.addColorStop(0, rgba(L.glow, a)); gr.addColorStop(0.4, rgba(L.glow, a * 0.3)); gr.addColorStop(1, rgba(L.glow, 0));
    g.globalCompositeOperation = 'lighter'; g.fillStyle = gr; g.fillRect(cx - r * 1.7, cy - r * 1.7, r * 3.4, r * 3.4);
    for (var k = 0; k < 3; k++) {
      var rr = r * (0.55 + k * 0.23) * (1 + 0.04 * beat), ro = T * (k % 2 ? -0.05 : 0.07) + Math.PI / 6;
      g.strokeStyle = rgba(L.glow, a * (0.75 - k * 0.2)); g.lineWidth = 1.3; g.beginPath();
      for (var q = 0; q <= 6; q++) { var an = q / 6 * TAU + ro; if (q) g.lineTo(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr); else g.moveTo(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr); }
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
  }
  function drawShards(dt) {
    if (L.shard < 0.03) return;
    for (var q = 0; q < shards.length; q++) {
      var s = shards[q], x = s.x * W, y = s.y * H + Math.sin(T * s.v + s.p) * 9 * (1 - L.mono);
      g.save(); g.translate(x, y); g.rotate(s.p + T * s.v * 0.3 * (1 - L.mono)); g.beginPath();
      for (var k = 0; k < s.pts.length; k++) { var pt = s.pts[k]; if (k) g.lineTo(pt[0] * s.s, pt[1] * s.s); else g.moveTo(pt[0] * s.s, pt[1] * s.s); }
      g.closePath(); g.fillStyle = 'rgba(205,232,255,' + (0.15 * L.shard) + ')'; g.fill(); g.strokeStyle = 'rgba(240,250,255,' + (0.5 * L.shard) + ')'; g.lineWidth = 1; g.stroke();
      g.beginPath(); g.moveTo(s.pts[0][0] * s.s, s.pts[0][1] * s.s); g.lineTo(0, 0); g.lineTo(s.pts[2][0] * s.s, s.pts[2][1] * s.s); g.stroke(); g.restore();
    }
  }
  function drawSnow(dt) {
    g.fillStyle = '#fff';
    var suck = heal;                                                   // 회복 중에는 눈이 막대로 빨려 든다
    for (var q = 0; q < snow.length; q++) {
      var s = snow[q];
      s.x += dt * (L.wind * 0.22 + Math.sin(T * 0.7 + s.p) * 0.012 * (1 - L.mono)) * s.z; s.y += dt * L.fall * 0.16 * s.z;
      if (suck > 0.02) { s.x += (0.5 - s.x) * dt * 1.1 * suck; s.y += (0.4 - s.y) * dt * 1.5 * suck; if (Math.abs(s.y - 0.4) < 0.03) { s.x = Math.random(); s.y = Math.random() < 0.5 ? -0.02 : 1.02; } }
      if (s.x > 1.02) s.x = -0.02; if (s.y > 1.03) { s.y = -0.02; s.x = Math.random(); }
      g.globalAlpha = Math.min(0.85, 0.2 + s.z * 0.45); g.beginPath(); g.arc(s.x * W, s.y * H, 0.7 + s.z * 1.7, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
  }

  // ---- 얼음 HP 막대
  // 자라난 막대: 3페이즈가 끝나면 왼쪽 끝은 그대로 두고 오른쪽으로 regrow 배까지 자란다. 화면 밖으로 나가도 그대로 둔다
  function span(f) { return f.phase > window.NV.RULES.healAt ? window.NV.RULES.regrow : f.healing() ? Math.max(1, shown) : 1; }
  function hexBar(x, y, w, h, e) { g.beginPath(); g.moveTo(x - e, y + h / 2); g.lineTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w + e, y + h / 2); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); }
  function drawBar(f, dt) {
    var sx = 0, sy = 0; if (shake > 0.2 && !CALM) { sx = (Math.random() - 0.5) * shake; sy = (Math.random() - 0.5) * shake; }
    var x = B.x, y = B.y, w1 = B.w, h = B.h, e = h * 0.5, q, c, cx, SPAN = span(f), w = (w1 + e * 2) * SPAN - e * 2, j;
    g.save(); g.translate(sx, sy); g.globalAlpha = ss(0, 0.8, intro) * (1 - dead);
    // 왕관: 뿔 7개. 페이즈가 끝날 때마다 바깥부터 부러지고, 회복할 때 다시 자란다
    for (q = 0; q < 7; q++) {
      c = horns[q]; if (c.k < 0.02) continue;
      var hx = W / 2 + c.i * h * 0.62, hh = h * c.h * c.k * (1 + 0.03 * beat), lean = c.i * h * 0.24, hw = h * 0.2, top = y - hh;
      var hg = g.createLinearGradient(0, top, 0, y); hg.addColorStop(0, 'rgba(255,255,255,0.98)'); hg.addColorStop(0.45, rgba(L.glow, 0.8)); hg.addColorStop(1, 'rgba(38,82,122,0.95)');
      g.fillStyle = hg; g.beginPath(); g.moveTo(hx - hw, y); g.quadraticCurveTo(hx - hw * 0.5 + lean * 0.25, y - hh * 0.5, hx + lean, top); g.quadraticCurveTo(hx + hw + lean * 0.35, y - hh * 0.42, hx + hw, y); g.closePath(); g.fill();
      g.fillStyle = 'rgba(8,30,56,0.34)'; g.beginPath(); g.moveTo(hx + hw * 0.08, y); g.lineTo(hx + lean, top); g.quadraticCurveTo(hx + hw + lean * 0.35, y - hh * 0.42, hx + hw, y); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1; g.beginPath(); g.moveTo(hx + hw * 0.08, y); g.lineTo(hx + lean, top); g.stroke();
    }
    // 고드름: HP 가 지나가면 떨어진다
    for (q = 0; q < icicles.length; q++) {
      c = icicles[q]; cx = barX(c.x); if (cx > W + 20) { c.k = c.x <= shown + 0.004 ? 1 : 0; continue; } var want = c.x <= shown + 0.004 ? 1 : 0;
      if (want < c.k && c.k > 0.5 && !f.healing()) { spark(cx, y + h * (1 + c.l * 0.5), 3, { an: Math.PI / 2, v: 90, s: 5 }); c.k = 0; }
      if (want) c.k = Math.min(1, c.k + dt * 1.6);
      if (c.k < 0.03) continue;
      var il = h * c.l * c.k, iw = h * c.w, ig = g.createLinearGradient(0, y + h, 0, y + h + il); ig.addColorStop(0, 'rgba(200,238,255,0.85)'); ig.addColorStop(1, 'rgba(235,250,255,0.25)');
      g.fillStyle = ig; g.beginPath(); g.moveTo(cx - iw, y + h - 1); g.lineTo(cx + iw * 0.15, y + h + il); g.lineTo(cx + iw, y + h - 1); g.closePath(); g.fill();
    }
    // 틀
    if (!LOW) { g.shadowColor = rgba(L.glow, 0.8); g.shadowBlur = 24 + 22 * beat + 50 * heal; }
    var fg = g.createLinearGradient(0, y - 7, 0, y + h + 7); fg.addColorStop(0, '#ffffff'); fg.addColorStop(0.3, '#8fa9c2'); fg.addColorStop(0.55, '#2d4761'); fg.addColorStop(0.8, '#b9d3e6'); fg.addColorStop(1, '#5d7c98');
    g.fillStyle = fg; hexBar(x - 3, y - 6, w + 6, h + 12, e + 6); g.fill(); g.shadowBlur = 0;
    g.fillStyle = '#050d19'; hexBar(x, y, w, h, e); g.fill();
    g.save(); hexBar(x, y, w, h, e); g.clip();
    var full = w1 + e * 2, fx = x - e + full * shown, gx = x - e + full * ghost;
    if (ghost > shown) { g.fillStyle = 'rgba(255,196,132,0.92)'; g.fillRect(fx - 1, y, gx - fx + 1, h); }
    // 채워진 얼음
    g.save(); g.beginPath(); g.moveTo(x - e, y); g.lineTo(fx + h * 0.08, y); g.lineTo(fx - h * 0.06, y + h * 0.45); g.lineTo(fx + h * 0.05, y + h * 0.7); g.lineTo(fx - h * 0.04, y + h); g.lineTo(x - e, y + h); g.closePath(); g.clip();
    var mono = L.mono, top2 = [mix(214, 250, mono), mix(247, 252, mono), 255], mid = [mix(74, 170, mono), mix(180, 190, mono), mix(236, 208, mono)], low = [mix(16, 74, mono), mix(76, 90, mono), mix(140, 108, mono)];
    var ic = g.createLinearGradient(0, y, 0, y + h); ic.addColorStop(0, rgba(top2, 1)); ic.addColorStop(0.32, rgba(mid, 1)); ic.addColorStop(1, rgba(low, 1)); g.fillStyle = ic; g.fillRect(x - e, y, full * SPAN, h);
    for (j = 0; j < SPAN; j++) for (q = 0; q < facets.length; q++) {   // 얼음 속의 결정면. 한 칸(처음 막대의 길이)마다 되풀이한다
      c = facets[q]; cx = x - e + full * (c.x + j); if (cx > W) break; var fw = full * c.w, tw = 0.5 + 0.5 * Math.sin(T * 0.8 + c.l * 20);
      g.fillStyle = c.l > 0.5 ? 'rgba(255,255,255,' + (0.05 + 0.17 * (c.l - 0.5) * 2 * (0.6 + 0.4 * tw)).toFixed(3) + ')' : 'rgba(2,22,50,' + (0.06 + 0.26 * (0.5 - c.l)).toFixed(3) + ')';
      g.beginPath(); if (c.top) { g.moveTo(cx, y); g.lineTo(cx + fw, y); g.lineTo(cx + fw * c.sk, y + h); } else { g.moveTo(cx, y + h); g.lineTo(cx + fw, y + h); g.lineTo(cx + fw * c.sk, y); } g.closePath(); g.fill();
    }
    g.lineJoin = 'round';                                              // 균열: 맞을수록 늘고 회복하면 아문다
    for (j = 0; j < SPAN; j++) for (q = 0; q < cracks.length; q++) {
      c = cracks[q]; var ck = clamp((crackK - c.at) * 9 + 0.0); if (ck <= 0) continue;
      cx = x - e + full * (c.x + j); if (cx > W) continue; g.beginPath(); var lim = 1 + ck * (c.pts.length - 1);
      for (var k = 0; k < c.pts.length && k < lim; k++) { var px = cx + c.pts[k][0] * h, py = y + c.pts[k][1] * h; if (k) g.lineTo(px, py); else g.moveTo(px, py); }
      if (ck > 0.7) { var bp = c.pts[2]; g.moveTo(cx + bp[0] * h, y + bp[1] * h); g.lineTo(cx + (bp[0] + c.br[0]) * h, y + (bp[1] + c.br[1]) * h); }
      g.strokeStyle = 'rgba(3,20,42,0.75)'; g.lineWidth = 3; g.stroke(); g.strokeStyle = 'rgba(240,252,255,0.95)'; g.lineWidth = 1.1; g.stroke();
    }
    var swp = (T * 0.16 % 1.5 - 0.25) * full + x - e, sg = g.createLinearGradient(swp - h * 2, 0, swp + h * 2, 0); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.32)'); sg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = sg; g.fillRect(swp - h * 2, y, h * 4, h);
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(x - e, y + 2, full * SPAN, Math.max(1.5, h * 0.05));
    g.restore();
    if (shown > 0.003 && shown < SPAN - 0.002) { var eg = g.createLinearGradient(fx - h * 0.6, 0, fx + h * 0.35, 0); eg.addColorStop(0, 'rgba(255,255,255,0)'); eg.addColorStop(0.65, 'rgba(255,255,255,' + (0.55 + 0.45 * heal) + ')'); eg.addColorStop(1, 'rgba(255,255,255,0)'); g.globalCompositeOperation = 'lighter'; g.fillStyle = eg; g.fillRect(fx - h * 0.6, y, h * 0.95, h); g.globalCompositeOperation = 'source-over'; }
    g.restore();
    // 페이즈 경계
    var P = window.NV.RULES.phases, marks = f.phase < 3 && !f.healing() ? [1 - P[0].hp, 1 - P[0].hp - P[1].hp, 1 - P[0].hp - P[1].hp - P[2].hp] : [P[4].hp];
    marks.forEach(function (m) { cx = x - e + full * m; g.fillStyle = m < shown ? 'rgba(4,20,40,0.85)' : 'rgba(190,225,245,0.55)'; g.fillRect(cx - 1, y, 2, h); g.fillStyle = '#eaf7ff'; g.beginPath(); g.moveTo(cx, y + h + 3); g.lineTo(cx - 5, y + h + 10); g.lineTo(cx, y + h + 17); g.lineTo(cx + 5, y + h + 10); g.closePath(); g.fill(); });
    // 수치
    g.font = '600 ' + Math.round(Math.max(14, h * 0.36)) + 'px Bahnschrift, "DIN Alternate", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 4; g.strokeStyle = 'rgba(3,14,30,0.75)'; g.fillStyle = '#fff';
    var tx = Math.max(0, Math.ceil(f.hp)).toLocaleString('ko-KR') + ' / ' + (f.healing() ? Math.max(f.max, f.hp) : f.full()).toLocaleString('ko-KR'); g.strokeText(tx, W / 2, y + h / 2 + 1); g.fillText(tx, W / 2, y + h / 2 + 1);
    g.restore();
  }

  // ---- 누를 것: 금빛 약점(막대 둘레) · 얼음 문양(아래쪽)
  function weakAt(f) { var r = Math.max(34, Math.min(46, W * 0.06)); return { x: mix(W * 0.14, W * 0.86, f.weak.x), y: mix(B.y - r * 0.4, B.y + B.h + r * 0.7, f.weak.y), r: r }; }
  // 3D 전장의 지점을 화면에 옮긴다. 시야 밖이면 가장자리에 화살표로 알려 준다
  var sp = {};
  function mark(p, r, col) {
    if (!p) return null; WD.screen(p, sp); var x = sp.x, y = sp.y, m = r + 18, top = B.y + B.h + 30 + r, out = !sp.front || x < m || x > W - m || y < top * 0.6 || y > H - m; if (!out) return { x: x, y: y, r: r };
    var dx = x - W / 2, dy = y - H / 2; if (!sp.front) { dx = -dx; dy = -dy; } var an = Math.atan2(dy, dx), rx = W / 2 - 54, ry = H / 2 - 120, px = W / 2 + Math.cos(an) * rx, py = H / 2 + 20 + Math.sin(an) * ry;
    g.save(); g.translate(px, py); g.rotate(an); g.fillStyle = col; g.strokeStyle = 'rgba(4,16,32,0.85)'; g.lineWidth = 3; g.beginPath(); g.moveTo(20, 0); g.lineTo(-10, -13); g.lineTo(-4, 0); g.lineTo(-10, 13); g.closePath(); g.stroke(); g.fill(); g.restore(); return null;
  }
  function iceAt(f) { var r = Math.max(38, Math.min(52, W * 0.07)); return { x: mix(W * 0.2, W * 0.72, f.ice.x), y: mix(H * 0.59, H * 0.71, f.ice.y), r: r }; }
  function drawWeak(f) {
    if (!f.weak) return; var a = D3 ? mark(BT.weakSpot(f, pt), Math.max(24, Math.min(40, W * 0.035)), '#ffd98a') : weakAt(f); if (!a) return; var k = clamp((f.clock - f.weak.from) / (f.weak.until - f.weak.from)), pop = ss(0, 0.12, k), r = a.r * (0.7 + 0.3 * pop), q, an;
    g.globalCompositeOperation = 'lighter'; var gr = g.createRadialGradient(a.x, a.y, 0, a.x, a.y, r * 2.2); gr.addColorStop(0, 'rgba(255,220,130,0.85)'); gr.addColorStop(0.35, 'rgba(255,170,60,0.32)'); gr.addColorStop(1, 'rgba(255,150,40,0)'); g.fillStyle = gr; g.fillRect(a.x - r * 2.2, a.y - r * 2.2, r * 4.4, r * 4.4); g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(56,24,2,0.6)'; g.strokeStyle = '#ffe3a0'; g.lineWidth = 2.5; g.beginPath(); for (q = 0; q < 6; q++) { an = q / 6 * TAU + T * 0.9; if (q) g.lineTo(a.x + Math.cos(an) * r * 0.62, a.y + Math.sin(an) * r * 0.62); else g.moveTo(a.x + Math.cos(an) * r * 0.62, a.y + Math.sin(an) * r * 0.62); } g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#fff6d8'; g.beginPath(); for (q = 0; q < 8; q++) { an = q / 8 * TAU - T * 0.5; var sr = r * (q % 2 ? 0.1 : 0.42); if (q) g.lineTo(a.x + Math.cos(an) * sr, a.y + Math.sin(an) * sr); else g.moveTo(a.x + Math.cos(an) * sr, a.y + Math.sin(an) * sr); } g.closePath(); g.fill();
    g.strokeStyle = '#ffd98a'; g.lineWidth = 4; g.beginPath(); g.arc(a.x, a.y, r, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - k)); g.stroke();
  }
  function drawIce(f) {
    if (!f.ice) return; if (D3 && BT.hint()) tip(BT.hint(), BT.danger()); if (!f.ice.cut) return; var a = D3 ? mark(BT.iceSpot(f, pt), Math.max(24, Math.min(38, W * 0.034)), '#9fe4ff') : iceAt(f); if (!a) return; var k = clamp((f.clock - f.ice.from) / (f.ice.until - f.ice.from)), r = a.r, q, b;
    var gr = g.createRadialGradient(a.x, a.y, 0, a.x, a.y, r * 1.25); gr.addColorStop(0, 'rgba(6,34,66,0.9)'); gr.addColorStop(0.8, 'rgba(20,92,146,0.72)'); gr.addColorStop(1, 'rgba(111,214,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(a.x, a.y, r * 1.25, 0, TAU); g.fill();
    g.save(); g.translate(a.x, a.y); g.rotate(k * 0.7); g.strokeStyle = '#e9faff'; g.lineWidth = 3; g.lineCap = 'round';
    for (q = 0; q < 6; q++) { g.rotate(TAU / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r * 0.72); for (b = 0; b < 2; b++) { var by = -r * (0.32 + b * 0.2); g.moveTo(0, by); g.lineTo(r * 0.16, by - r * 0.13); g.moveTo(0, by); g.lineTo(-r * 0.16, by - r * 0.13); } g.stroke(); }
    g.restore();
    g.strokeStyle = 'rgba(111,214,255,0.55)'; g.lineWidth = 2; g.beginPath(); g.arc(a.x, a.y, r, 0, TAU); g.stroke();
    g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.beginPath(); g.arc(a.x, a.y, r * (1 + 0.7 * (1 - k)), 0, TAU); g.stroke();                  // 닫혀 오는 고리
    g.font = '700 15px "Pretendard","Noto Sans KR","Malgun Gothic",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 4; g.strokeStyle = 'rgba(3,14,30,0.85)'; var tx = D3 ? '베어서 끊기' : '눌러서 깨기'; g.strokeText(tx, a.x, a.y + r * 1.7 + 16); g.fillStyle = '#fff'; g.fillText(tx, a.x, a.y + r * 1.7 + 16);
  }

  var pt = window.THREE ? new window.THREE.Vector3() : null, cross = 0, hitK = 0, hitC = '#fff', warn = '', warnT = 0;
  function tip(tx, bad) { g.font = '700 ' + (W < 620 ? 16 : 19) + 'px "Pretendard","Noto Sans KR","Malgun Gothic",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 5; g.strokeStyle = 'rgba(3,14,30,0.85)'; g.strokeText(tx, W / 2, H * 0.68); g.fillStyle = bad ? '#ffd0c2' : '#d9f4ff'; g.fillText(tx, W / 2, H * 0.68); }
  function drawCross(f, dt) {                                          // 십자선: 용을 겨누면 모이고, 맞으면 튄다
    if (!f.on || f.over || BT.filming()) return; cross += ((BT.onTarget() ? 1 : 0) - cross) * Math.min(1, dt * 14); hitK *= Math.pow(0.002, dt); var x = W / 2, y = H / 2, o = 11 - 4 * cross, l = 7, q, an;
    for (var p = 0; p < 2; p++) { g.strokeStyle = p ? (cross > 0.5 ? '#ffffff' : 'rgba(255,255,255,0.7)') : 'rgba(3,14,30,0.6)'; g.lineWidth = p ? 2 : 4.5; g.beginPath(); for (q = 0; q < 4; q++) { an = q * Math.PI / 2; g.moveTo(x + Math.cos(an) * o, y + Math.sin(an) * o); g.lineTo(x + Math.cos(an) * (o + l), y + Math.sin(an) * (o + l)); } g.stroke(); }
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 1.6, 0, TAU); g.fill();
    if (hitK > 0.05) { g.globalAlpha = Math.min(1, hitK * 1.4); g.strokeStyle = hitC; g.lineWidth = 3; g.beginPath(); for (q = 0; q < 4; q++) { an = Math.PI / 4 + q * Math.PI / 2; g.moveTo(x + Math.cos(an) * (10 + 8 * hitK), y + Math.sin(an) * (10 + 8 * hitK)); g.lineTo(x + Math.cos(an) * (19 + 10 * hitK), y + Math.sin(an) * (19 + 10 * hitK)); } g.stroke(); g.globalAlpha = 1; }
    if (f.stun > 0) tip('용이 쓰러졌습니다 · 피해 1.5배', false); if (!f.weak && !f.ice && f.trans <= 0) mark(window.NVDragon.spot('neck', pt), 0, 'rgba(255,255,255,0.75)');
    if (warnT > 0) { warnT -= dt; if (!f.ice && !(f.stun > 0)) tip(warn, false); }
  }

  // ---- 타격 연출
  function drawFx(dt) {
    var q, p, k;
    g.globalCompositeOperation = 'lighter';
    for (q = slashes.length - 1; q >= 0; q--) {                        // 불의 검이 남기는 궤적
      p = slashes[q]; p.t += dt; k = p.t / p.d; if (k >= 1) { slashes.splice(q, 1); continue; }
      var head = ss(0, 0.45, k), tail = ss(0.25, 1, k);
      g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.scale(1, p.f);
      var rr = p.l * 1.35, a0 = -Math.PI / 2 - 0.46 + 0.92 * tail, a1 = -Math.PI / 2 - 0.46 + 0.92 * head;
      for (var l = 0; l < 3; l++) {                                    // 양 끝이 뾰족한 초승달 세 겹
        var ww = p.w * [1, 0.55, 0.2][l] * (1 - 0.6 * k); g.fillStyle = blade ? ['rgba(40,120,255,', 'rgba(110,214,255,', 'rgba(244,252,255,'][l] + [0.5, 0.8, 1][l] * (1 - k) + ')' : l === 2 ? 'rgba(255,250,232,' + (1 - k) + ')' : l ? 'rgba(255,164,62,' + 0.75 * (1 - k) + ')' : 'rgba(255,74,14,' + 0.4 * (1 - k) + ')'; g.beginPath();
        for (var v = 0; v <= 16; v++) { var va = a0 + (a1 - a0) * v / 16; g.lineTo(Math.cos(va) * rr, p.l * 1.2 + Math.sin(va) * rr); }
        for (v = 16; v >= 0; v--) { va = a0 + (a1 - a0) * v / 16; var vr = rr - ww * Math.sin(Math.PI * v / 16); g.lineTo(Math.cos(va) * vr, p.l * 1.2 + Math.sin(va) * vr); }
        g.closePath(); g.fill();
      }
      g.restore();
    }
    for (q = rings.length - 1; q >= 0; q--) {
      p = rings[q]; p.t += dt; k = p.t / p.d; if (k >= 1) { rings.splice(q, 1); continue; } if (k < 0) continue;
      g.strokeStyle = rgba(p.c, 0.6 * (1 - k) * (1 - k)); g.lineWidth = p.w * (1 - k) + 1; g.beginPath(); g.arc(p.x, p.y, p.r * (1 - Math.pow(1 - k, 3)), 0, TAU); g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
    for (q = parts.length - 1; q >= 0; q--) {
      p = parts[q]; p.t += dt; k = p.t / p.d; if (k >= 1) { parts.splice(q, 1); continue; }
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 5; g.fillStyle = rgba(p.c, (1 - k) * 0.95);
      if (p.ice) { var c = Math.cos(p.r) * p.s, s = Math.sin(p.r) * p.s; g.beginPath(); g.moveTo(p.x + c, p.y + s); g.lineTo(p.x - s * 0.55, p.y + c * 0.55); g.lineTo(p.x - c * 0.8, p.y - s * 0.8); g.closePath(); g.fill(); } else g.fillRect(p.x - p.s / 3, p.y - p.s / 3, p.s * 0.66, p.s * 0.66);
    }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (q = nums.length - 1; q >= 0; q--) {
      p = nums[q]; p.t += dt; k = p.t / p.d; if (k >= 1) { nums.splice(q, 1); continue; }
      var sc = 1 + 0.5 * (1 - ss(0, 0.16, k)), yy = p.y - 44 * ss(0, 1, k);
      g.globalAlpha = 1 - ss(0.65, 1, k); g.font = '700 ' + Math.round(p.s * sc) + 'px Bahnschrift, "DIN Alternate", sans-serif'; g.lineWidth = 5; g.strokeStyle = 'rgba(3,12,28,0.8)'; g.strokeText(p.v, p.x, yy); g.fillStyle = p.c; g.fillText(p.v, p.x, yy);
    }
    g.globalAlpha = 1;
  }
  function drawFrost(f, dt) {                                          // 얼어붙음: 화면 가장자리에서 서리가 자란다
    var want = f.frozen > 0 ? 1 : f.over === 'lose' ? 1 : f.healing() ? 0.45 * heal : f.phase === 3 && f.trans <= 0 ? 0.16 : 0; frost += (want - frost) * Math.min(1, dt * (want > frost ? 9 : 4));
    if (frost > 0.01) {
      var m = Math.max(W, H), gr = g.createRadialGradient(W / 2, H / 2, m * (0.5 - 0.26 * frost), W / 2, H / 2, m * 0.66); gr.addColorStop(0, 'rgba(190,232,255,0)'); gr.addColorStop(1, 'rgba(226,246,255,' + (0.88 * frost).toFixed(3) + ')'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.strokeStyle = 'rgba(255,255,255,' + (0.7 * frost).toFixed(3) + ')'; g.lineWidth = 1.4; g.beginPath();
      for (var q = 0; q < 26; q++) {                                   // 가장자리의 성에 가지
        var u = q / 26, side = q % 4, x0 = side === 0 ? 0 : side === 1 ? W : (u * 7.3 % 1) * W, y0 = side === 2 ? 0 : side === 3 ? H : (u * 5.1 % 1) * H, an = side === 0 ? 0 : side === 1 ? Math.PI : side === 2 ? Math.PI / 2 : -Math.PI / 2, len = Math.min(W, H) * (0.1 + 0.16 * ((q * 0.618) % 1)) * frost;
        an += Math.sin(q * 9.1) * 0.5; g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(an) * len, y0 + Math.sin(an) * len);
        for (var b = 1; b < 5; b++) { var bx = x0 + Math.cos(an) * len * b / 5, by = y0 + Math.sin(an) * len * b / 5, bl = len * 0.3 * (1 - b / 6); g.moveTo(bx, by); g.lineTo(bx + Math.cos(an + 1) * bl, by + Math.sin(an + 1) * bl); g.moveTo(bx, by); g.lineTo(bx + Math.cos(an - 1) * bl, by + Math.sin(an - 1) * bl); }
      }
      g.stroke();
    }
    // 맞은 순간의 붉은 가장자리, 체온이 낮을 때의 숨은 맥박
    hurtK *= Math.pow(0.05, dt); var cold = f.on && !f.over && f.trans <= 0 ? clamp((35 - f.warm) / 35) * (0.35 + 0.3 * beat) : 0, hk = Math.max(hurtK * (CALM ? 0.5 : 1), cold); if (hk > 0.02) { var hm = Math.max(W, H), hr = g.createRadialGradient(W / 2, H / 2, hm * 0.30, W / 2, H / 2, hm * 0.62); hr.addColorStop(0, 'rgba(190,20,30,0)'); hr.addColorStop(1, 'rgba(190,20,30,' + (0.75 * hk).toFixed(3) + ')'); g.fillStyle = hr; g.fillRect(0, 0, W, H); }
    var wk = D3 ? BT.white() : 0; if (wk > 0.01) { g.fillStyle = 'rgba(232,244,255,' + (Math.min(1, wk) * (CALM ? 0.5 : 0.92)).toFixed(3) + ')'; g.fillRect(0, 0, W, H); }
    if (f.frozen > 0 && !f.over) { g.font = '700 30px "Pretendard","Noto Sans KR","Malgun Gothic",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 6; g.strokeStyle = 'rgba(4,24,50,0.85)'; var tx = '얼어붙음 ' + f.frozen.toFixed(1); g.strokeText(tx, W / 2, H * 0.66); g.fillStyle = '#fff'; g.fillText(tx, W / 2, H * 0.66); }
    if (flash > 0.01) { g.fillStyle = 'rgba(240,250,255,' + (flash * (CALM ? 0.25 : 0.7)).toFixed(3) + ')'; g.fillRect(0, 0, W, H); }
  }

  var hurtK = 0;
  var KIND = { normal: ['#ffffff', 22], crit: ['#8fe0ff', 30], weak: ['#ffd98a', 40], burst: ['#ffb25c', 60] };
  function onEvent(e, f) {
    if (e.type === 'hurt') { hurtK = 1; shake = Math.max(shake, 14); }
    blade = !!f.frostblade;                                             // 서리검을 만들었으면 베는 빛이 서리로 바뀐다
    var y = B.y + B.h / 2, q;
    if (D3) { onEvent3(e, f); return; }
    if (e.type === 'hit') {
      var big = e.kind === 'burst', x = barX(0.08 + Math.random() * Math.max(0.05, Math.min(0.84, Math.min(1, shown) * 0.9))), sm = W < 620 ? 0.8 : 1, K = KIND[e.kind], hy = B.h, bp = e.pos;
      if (bp) { x = bp.x; y = bp.y; hy = 44; }
      if (big) { if (!bp) x = W / 2; for (q = 0; q < 3; q++) slashes.push({ x: x, y: y, a: -0.3 + q * 0.3, l: Math.max(300, B.w * 0.62), w: hy * 0.9, f: 1, t: -q * 0.05, d: 0.6 }); rings.push({ x: x, y: y, r: Math.max(W, H) * 0.6, w: 26, c: [255, 170, 90], t: 0, d: 0.9 }); }
      else slashes.push({ x: x, y: y, a: (Math.random() - 0.5) * 1.7, l: hy * (e.kind === 'weak' ? 3.6 : 2.3), w: hy * (e.kind === 'normal' ? 0.3 : 0.5), f: Math.random() < 0.5 ? 1 : -1, t: 0, d: 0.3 });
      spark(x, y, big ? 46 : e.kind === 'weak' ? 20 : e.kind === 'crit' ? 11 : 5, { v: big ? 620 : e.kind === 'weak' ? 380 : 230, s: big ? 11 : 7 }); spark(x, y, big ? 26 : 4, { v: 260, s: 5, c: blade ? [150, 225, 255] : [255, 160, 70], g: -60, soft: 1, d: 0.5 });
      shake = Math.max(shake, big ? 26 : e.kind === 'weak' ? 13 : e.kind === 'crit' ? 8 : 3.5); if (big) flash = Math.max(flash, 0.5);
      if (nums.length >= 8) nums.shift(); nums.push({ x: x + (big ? 0 : (Math.random() - 0.5) * 40), y: bp ? y - (big ? 60 : 30) : B.y + B.h * (big ? 2.4 : 1.95) + (Math.random() - 0.5) * 18, v: e.dmg.toLocaleString('ko-KR'), c: K[0], s: K[1] * sm, t: 0, d: big ? 1.1 : 0.7 });
    } else if (e.type === 'phase') {
      flash = 1; shake = 34; for (q = 0; q < 9; q++) spark(barX(q / 8), y, LOW ? 6 : 14, { v: 480, s: 12, d: 1.3 }); rings.push({ x: W / 2, y: y, r: Math.max(W, H) * 0.7, w: 18, c: [210, 242, 255], t: 0, d: 1.2 });
    } else if (e.type === 'start' && e.phase === 3) { flash = 0.8; shake = 24; rings.push({ x: W / 2, y: y, r: Math.max(W, H) * 0.8, w: 30, c: [255, 255, 255], t: 0, d: 1.2 }); }
    else if (e.type === 'icebreak') { spark(e.x, e.y, 26, { v: 420, s: 10 }); rings.push({ x: e.x, y: e.y, r: 120, w: 8, c: [170, 230, 255], t: 0, d: 0.45 }); }
    else if (e.type === 'freeze') { shake = 16; flash = Math.max(flash, 0.35); }
    else if (e.type === 'win') { flash = 1; shake = 44; for (q = 0; q < 14; q++) spark(barX(q / 13), y, LOW ? 8 : 20, { v: 620, s: 14, d: 2, g: 160 }); for (q = 0; q < 3; q++) rings.push({ x: W / 2, y: y, r: Math.max(W, H), w: 20, c: [255, 236, 200], t: -q * 0.25, d: 1.8 }); }
  }
  function onEvent3(e, f) {                                            // 3D 전장에서는 숫자와 막대의 반응만 그린다
    if (e.type === 'hit') {
      var K = KIND[e.kind], big = e.kind === 'burst', p = e.pos || { x: W / 2, y: H / 2 }; hitK = big ? 1.4 : e.kind === 'normal' ? 0.7 : 1; hitC = K[0]; shake = Math.max(shake, big ? 12 : e.kind === 'weak' ? 7 : 3); if (big) flash = Math.max(flash, 0.35);
      if (nums.length >= 8) nums.shift(); nums.push({ x: Math.max(50, Math.min(W - 50, p.x + (Math.random() - 0.5) * 70)), y: Math.max(B.y + B.h + 70, p.y - 26 - Math.random() * 22), v: e.dmg.toLocaleString('ko-KR'), c: K[0], s: K[1] * (W < 620 ? 0.85 : 1), t: 0, d: big ? 1.2 : 0.8 }); spark(Math.min(W - 6, barX(shown)), B.y + B.h / 2, big ? 20 : 3, { v: 160, s: 5 });
    } else if (e.type === 'phase') { flash = 0.7; shake = 14; for (var q = 0; q < 9; q++) spark(barX(q / 8), B.y + B.h / 2, LOW ? 4 : 9, { v: 300, s: 9, d: 1.1 }); }
    else if (e.type === 'start' && e.phase === 3) flash = 0.4; else if (e.type === 'freeze') flash = Math.max(flash, 0.35); else if (e.type === 'win') flash = 1;
    else if (e.type === 'dodge') { warn = '피했습니다'; warnT = 0.9; } else if (e.type === 'icebreak') { warn = '공격을 끊었습니다'; warnT = 0.9; if (e.pos) rings.push({ x: e.pos.x, y: e.pos.y, r: 110, w: 8, c: [170, 230, 255], t: 0, d: 0.45 }); } else if (e.type === 'noaim') { warn = '용을 바라보고 쓰세요'; warnT = 1.1; }
  }
  function draw(f, dt) {
    if (!D3 && BT && BT.ready) { D3 = true; up = 1; sky.style.display = 'none'; document.body.classList.add('dragon'); }
    resize(); T += dt; intro += dt;
    var look = f.trans > 0 && f.phase < 4 ? LOOK[f.phase + 1] : LOOK[f.phase]; easeLook(look, Math.min(1, dt * 1.6));
    var hp = f.hp / f.max; shown += (hp - shown) * Math.min(1, dt * 16); if (hp >= ghost) ghost = shown; else ghost += (Math.max(shown, hp) - ghost) * Math.min(1, dt * 2.6);
    var hk = f.healing() ? ss(window.NV.RULES.healFrom - 0.4, window.NV.RULES.healFrom + 0.5, f.transMax - f.trans) * (1 - ss(window.NV.RULES.healTo, window.NV.RULES.healTo + 0.8, f.transMax - f.trans)) : 0; heal += (hk - heal) * Math.min(1, dt * 8);
    if (hk > 0.1 && Math.random() < 0.9) { var ex = Math.min(W - 8, barX(shown)); spark(ex, B.y + Math.random() * B.h, 3, { v: 120, g: -120, s: 6, d: 0.7 }); shake = Math.max(shake, 3 + 5 * hk); }
    var ck = f.phase < 3 ? clamp((1 - hp) / 0.46) : clamp((1 - f.hp / f.full()) * 1.03); if (f.healing()) ck = clamp((1 - hp) / 0.46); crackK += (ck - crackK) * Math.min(1, dt * 6);
    var keep = f.phase >= 3 || f.healing() ? (f.healing() ? 7 - Math.round(6 * clamp((1 - hp) / 0.45)) : f.phase === 3 ? 7 : 5) : 7 - f.phase * 2; if (f.over === 'win') keep = 0;
    horns.forEach(function (c, q) { var alive = Math.abs(c.i) * 2 < keep; if (!alive && c.k > 0.5) { spark(W / 2 + c.i * B.h * 0.8, B.y - B.h * 0.6, 14, { v: 260, s: 10, d: 1.1 }); c.k = 0; } if (alive) c.k = Math.min(1, c.k + dt * 1.1); });
    if (f.over === 'win') dead = Math.min(1, dead + dt * 0.7);
    beatT += dt * [0.55, 0.8, 1, 1.15, 1.35][f.phase]; if (beatT >= 1.4) { beatT = 0; beat = 1; if (f.on && !f.over && window.NVAudio) window.NVAudio.play('beat'); } beat *= Math.pow(0.03, dt);
    shake *= Math.pow(0.004, dt); flash *= Math.pow(0.02, dt);
    if (D3) { L.beat = beat; BT.update(f, dt, L, heal); if (!f.on) return; if (BT.busy()) { drawFx(dt); return; } drawBar(f, dt); drawWeak(f); drawIce(f); drawCross(f, dt); drawFx(dt); drawFrost(f, dt); return; }
    g = back; drawSky(f); drawHeart(f); g = front;
    drawShards(dt); drawSnow(dt); drawBar(f, dt);
    if (f.on) { drawWeak(f); drawIce(f); } drawFx(dt); drawFrost(f, dt);
  }
  window.NVStage = { draw: draw, onEvent: onEvent, weakAt: weakAt, iceAt: iceAt, reset: reset };
})();
