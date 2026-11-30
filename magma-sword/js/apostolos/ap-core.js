/*
 * ap-core.js — +22 APOSTOLOS · THE FORGOTTEN SANCTUARY 컷신 공용 모듈
 * ------------------------------------------------------------------
 * 시간표(AP.T), 색, 화질 단계, 보간 유틸, 절차적 텍스처(돌 · 룬 문자 · 빛 · 마법진 층),
 * 정적 형상 병합기(Builder), 순서대로 켜지는 룬 무리(RuneField).
 * 모든 연출은 "타임라인 시간 t 의 함수"다 (결정적 · 임의 시점 탐색 가능).
 * +21 컷신(js/radiance)과는 독립된 모듈이다 — 그쪽 파일을 고치지 않는다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE;
  var AP = global.AP = {};

  // ---- 시간표 (초) — 9막 · 정확히 90초 ------------------------------
  AP.T = {
    reveal: 1.4, walk: 5.4,                                   // I   잊힌 성소 (0~12)
    path: 12, gather: 17.5, rumble: 20,                       // II  고대의 길 (12~24)
    altar: 24, stop: 31.6, sealOn: 30.4, mech: 33.6,          // III 봉인된 제단 (24~36)
    crimson: 36, crimsonForm: 40.5, crimsonRaise: 44.8, crimsonPulse: 46.4,       // IV  첫 번째 사도
    blue: 48, blueForm: 51, both: 56.8,                       // V   두 번째 사도
    conflict: 60, formation: 61.5, collide: 64.4, shatter: 66, chains: 67,        // VI  사도의 충돌
    float: 72, release: 75, transform: 76, formed: 81.6,      // VII 수렴
    awaken: 82, grasp: 85.6, raise: 86.1,                     // VIII 아포스톨로스의 각성
    freeze: 87, pulse: 87.3, title: 87.75, end: 90            // IX  마지막 계시
  };
  AP.PAL = {
    teal: 0x063f45, emerald: 0x087c78, turq: 0x19c8c1, cyan: 0x73e8ff, pale: 0xd9ffff, navy: 0x06101d, stone: 0x111c25,
    crimson: 0xff1e36, blood: 0x8a0014, scarlet: 0xff5a48, redWhite: 0xffd9d0,
    ice: 0x9fdcff, electric: 0x2f7bff, blueWhite: 0xeaf6ff,
    gold: 0xffd27a, gold2: 0xffb23d, gold3: 0xfff2c4
  };
  AP.QUALITY = {
    high: { pr: 2, tex: 1024, part: 1, bloom: 1, msaa: 4, detail: 1 },
    medium: { pr: 1.25, tex: 1024, part: 0.6, bloom: 0.75, msaa: 0, detail: 0.7 },
    low: { pr: 1, tex: 512, part: 0.35, bloom: 0.5, msaa: 0, detail: 0.45 }
  };
  AP.q = AP.QUALITY.high;

  // ---- 세계 치수 (m) — 제단 중심이 원점, 플레이어는 +Z 에서 걸어 들어온다 ----
  AP.W = {
    EYE: 1.65, DAIS: 0.6, DAIS_R: 11.4, START_Z: 34, STAND_Z: 3.0,
    CRIMSON: [-42, 0, -46], BLUE: [42, 0, -46],                 // 두 사도가 깨어나는 자리
    FORM_L: [-25, 47, -14], FORM_R: [25, 47, -14], CLASH: [0, 45, -9],        // 하늘의 두 진과 충돌점
    SWORD: [0, 1.7, 1.4]                                       // 검이 떠 있는 자리 (가드 중심)
  };

  // ---- 수학 --------------------------------------------------------
  function sat(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ss(a, b, x) { var v = sat((x - a) / (b - a)); return v * v * (3 - 2 * v); }
  function pulse(a, b, c, d, x) { return ss(a, b, x) * (1 - ss(c, d, x)); }
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(x) { var v = Math.sin(x * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }
  // 한 번 치고 사그라드는 값: t0 에서 1, 이후 지수 감쇠
  function hit(t0, k, t) { return t < t0 ? 0 : Math.exp(-(t - t0) * k); }
  AP.sat = sat; AP.lerp = lerp; AP.ss = ss; AP.pulse = pulse; AP.rng = rng; AP.hash = hash; AP.hit = hit;

  // 단조 3차 보간 트랙: keys = [[t, v], ...] — 멈춤 구간은 평평하게, 이동 구간은 매끄럽게
  AP.spline = function (keys) {
    var n = keys.length, m = [], d = [], i;
    for (i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
    m.push(d[0]);
    for (i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
    m.push(d[n - 2]);
    m[0] = 0; m[n - 1] = 0;
    for (i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
      var a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
      if (s > 9) { var k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
    }
    return function (t) {
      if (t <= keys[0][0]) return keys[0][1];
      if (t >= keys[n - 1][0]) return keys[n - 1][1];
      var lo = 0, hi = n - 1;
      while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (keys[mid][0] <= t) lo = mid; else hi = mid; }
      var h = keys[hi][0] - keys[lo][0], u = (t - keys[lo][0]) / h, u2 = u * u, u3 = u2 * u;
      return (2 * u3 - 3 * u2 + 1) * keys[lo][1] + (u3 - 2 * u2 + u) * h * m[lo] + (-2 * u3 + 3 * u2) * keys[hi][1] + (u3 - u2) * h * m[hi];
    };
  };
  AP.splineN = function (keys) {
    var n = keys[0][1].length, fs = [];
    for (var c = 0; c < n; c++) (function (c) { fs.push(AP.spline(keys.map(function (k) { return [k[0], k[1][c]]; }))); })(c);
    return function (t, out) { out = out || []; for (var i = 0; i < n; i++) out[i] = fs[i](t); return out; };
  };
  // 자세(쿼터니언) 키 사이를 부드럽게 잇는다: keys = [[t, Quaternion], ...]
  AP.sampleQ = function (keys, t, out) {
    if (t <= keys[0][0]) return out.copy(keys[0][1]);
    for (var i = 1; i < keys.length; i++) if (t <= keys[i][0]) { var u = (t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]); return out.slerpQuaternions(keys[i - 1][1], keys[i][1], u * u * (3 - 2 * u)); }
    return out.copy(keys[keys.length - 1][1]);
  };

  // ---- 캔버스 · 텍스처 ---------------------------------------------
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h || w; return c; }
  AP.canvas = canvas;
  var texCache = {};
  AP.textures = texCache;
  function tex(c, srgb, repeat) {
    var t = new THREE.CanvasTexture(c);
    if (srgb) t.encoding = THREE.sRGBEncoding;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    t.anisotropy = 4;
    return t;
  }
  AP.tex = tex;

  // 돌 재질 묶음 { map, normalMap, roughnessMap } — cols/rows 가 0 이면 통돌
  AP.stoneSet = function (name, o) {
    if (texCache[name]) return texCache[name];
    var S = AP.q.tex >= 1024 ? 512 : 256, r = rng(o.seed || 1), i, x, y;
    var hc = canvas(S), hg = hc.getContext('2d'), cc = canvas(S), cg = cc.getContext('2d'), rc = canvas(S), rg = rc.getContext('2d');
    var base = o.base || [58, 74, 84];
    hg.fillStyle = '#808080'; hg.fillRect(0, 0, S, S);
    cg.fillStyle = 'rgb(' + base.join(',') + ')'; cg.fillRect(0, 0, S, S);
    rg.fillStyle = '#d0d0d0'; rg.fillRect(0, 0, S, S);
    function wrap(g, px, py, rad, fn) {
      for (var ox = -1; ox <= 1; ox++) for (var oy = -1; oy <= 1; oy++) {
        var X = px + ox * S, Y = py + oy * S;
        if (X + rad < 0 || X - rad > S || Y + rad < 0 || Y - rad > S) continue;
        fn(g, X, Y);
      }
    }
    for (i = 0; i < 220; i++) {            // 넓은 얼룩: 풍화 · 이끼빛 · 청록 물때
      x = r() * S; y = r() * S;
      (function (rad, v) {
        wrap(hg, x, y, rad, function (g, X, Y) {
          var gr = g.createRadialGradient(X, Y, 0, X, Y, rad), a = 0.10 + r() * 0.10;
          gr.addColorStop(0, v > 0.5 ? 'rgba(255,255,255,' + a + ')' : 'rgba(0,0,0,' + a + ')'); gr.addColorStop(1, 'rgba(128,128,128,0)');
          g.fillStyle = gr; g.fillRect(X - rad, Y - rad, rad * 2, rad * 2);
        });
        wrap(cg, x, y, rad, function (g, X, Y) {
          var gr = g.createRadialGradient(X, Y, 0, X, Y, rad);
          var tint = v > 0.7 ? '104,132,140' : (v > 0.36 ? '16,24,32' : '22,74,74');
          gr.addColorStop(0, 'rgba(' + tint + ',0.24)'); gr.addColorStop(1, 'rgba(' + tint + ',0)');
          g.fillStyle = gr; g.fillRect(X - rad, Y - rad, rad * 2, rad * 2);
        });
        if (v > 0.7) wrap(rg, x, y, rad, function (g, X, Y) {
          var gr = g.createRadialGradient(X, Y, 0, X, Y, rad);
          gr.addColorStop(0, 'rgba(80,80,80,0.4)'); gr.addColorStop(1, 'rgba(80,80,80,0)');
          g.fillStyle = gr; g.fillRect(X - rad, Y - rad, rad * 2, rad * 2);
        });
      })(S * (0.03 + r() * 0.12), r());
    }
    for (i = 0; i < 5200; i++) {           // 잔 알갱이 · 패임
      x = r() * S; y = r() * S; var s = 0.6 + r() * 2.2, d = r() > 0.5;
      hg.fillStyle = d ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.16)'; hg.fillRect(x, y, s, s);
      cg.fillStyle = d ? 'rgba(6,10,16,0.22)' : 'rgba(150,190,200,0.09)'; cg.fillRect(x, y, s, s);
    }
    if (o.cols) {                          // 쌓은 돌의 줄눈
      var bw = S / o.cols, bh = S / o.rows;
      for (var row = 0; row < o.rows; row++) {
        var off = (row % 2) * bw * 0.5;
        for (var col = 0; col < o.cols; col++) {
          (function (bx, by, sh) {
            [0, -S].forEach(function (ox) {
              cg.fillStyle = sh > 0 ? 'rgba(255,255,255,' + (sh / 220) + ')' : 'rgba(0,0,0,' + (-sh / 120) + ')';
              cg.fillRect(bx + ox + 2, by + 2, bw - 4, bh - 4);
              hg.fillStyle = 'rgba(' + (sh > 0 ? '255,255,255' : '0,0,0') + ',' + Math.abs(sh) / 160 + ')';
              hg.fillRect(bx + ox + 2, by + 2, bw - 4, bh - 4);
            });
          })(col * bw + off, row * bh, (r() - 0.5) * 26);
        }
        var lw = Math.max(2, S / 170);
        hg.fillStyle = 'rgba(0,0,0,0.85)'; cg.fillStyle = 'rgba(4,7,11,0.82)'; rg.fillStyle = 'rgba(255,255,255,0.7)';
        [hg, cg, rg].forEach(function (g) { g.fillRect(0, row * bh - lw / 2, S, lw); if (row === 0) g.fillRect(0, S - lw / 2, S, lw); });
        for (col = 0; col <= o.cols; col++) {
          var vx = col * bw + off;
          [hg, cg, rg].forEach(function (g) { g.fillRect(vx - lw / 2, row * bh, lw, bh); g.fillRect(vx - S - lw / 2, row * bh, lw, bh); });
        }
      }
    }
    for (i = 0; i < (o.cracks || 16); i++) {          // 균열
      x = r() * S; y = r() * S; var ang = r() * 6.28, len = 6 + Math.floor(r() * 14);
      hg.strokeStyle = 'rgba(0,0,0,0.6)'; cg.strokeStyle = 'rgba(3,5,8,0.45)';
      hg.lineWidth = cg.lineWidth = 0.5 + r() * 0.9;
      hg.beginPath(); cg.beginPath(); hg.moveTo(x, y); cg.moveTo(x, y);
      for (var j = 0; j < len; j++) { ang += (r() - 0.5) * 1.3; x += Math.cos(ang) * S * 0.022; y += Math.sin(ang) * S * 0.022; hg.lineTo(x, y); cg.lineTo(x, y); }
      hg.stroke(); cg.stroke();
    }
    var src = hg.getImageData(0, 0, S, S).data, nc = canvas(S), ng = nc.getContext('2d'), out = ng.createImageData(S, S), od = out.data, str = o.bump || 2.4;
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) {            // 높이 → 노멀
      var xl = src[(y * S + ((x + S - 1) % S)) * 4], xr = src[(y * S + ((x + 1) % S)) * 4];
      var yu = src[(((y + S - 1) % S) * S + x) * 4], yd = src[(((y + 1) % S) * S + x) * 4];
      var nx = (xl - xr) / 255 * str, ny = (yd - yu) / 255 * str, il = 1 / Math.sqrt(nx * nx + ny * ny + 1), p = (y * S + x) * 4;
      od[p] = (nx * il * 0.5 + 0.5) * 255; od[p + 1] = (ny * il * 0.5 + 0.5) * 255; od[p + 2] = (il * 0.5 + 0.5) * 255; od[p + 3] = 255;
    }
    ng.putImageData(out, 0, 0);
    return (texCache[name] = { map: tex(cc, true, true), normalMap: tex(nc, false, true), roughnessMap: tex(rc, false, true) });
  };

  // 룬 문자판 8x8 — 격자점을 잇는 획으로 만든 가상의 고대 문자 (알파 = 획). 각진 획 위주.
  AP.runeAtlas = function () {
    if (texCache.runes) return texCache.runes;
    var C = 64, c = canvas(C * 8), g = c.getContext('2d'), r = rng(2222);
    g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'square'; g.lineJoin = 'miter';
    for (var n = 0; n < 64; n++) {
      var ox = (n % 8) * C, oy = Math.floor(n / 8) * C;
      var P = function (i, j) { return [ox + 16 + i * 16, oy + 10 + j * 14.6]; };      // 3 x 4 격자점
      g.lineWidth = 4;
      var strokes = 3 + Math.floor(r() * 3), ci = Math.floor(r() * 3), cj = Math.floor(r() * 4), a, b;
      if (r() > 0.5) { a = P(0, 0); b = P(2, 0); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }      // 윗줄 (통일감)
      for (var s = 0; s < strokes; s++) {
        var ni = Math.floor(r() * 3), nj = Math.floor(r() * 4); a = P(ci, cj); b = P(ni, nj);
        g.beginPath(); g.moveTo(a[0], a[1]);
        if (r() > 0.6) g.lineTo(a[0], b[1]);          // 꺾인 획
        g.lineTo(b[0], b[1]); g.stroke(); ci = ni; cj = nj;
      }
      if (r() > 0.5) { var d = P(Math.floor(r() * 3), Math.floor(r() * 4)); g.save(); g.translate(d[0], d[1]); g.rotate(Math.PI / 4); g.fillRect(-3.4, -3.4, 6.8, 6.8); g.restore(); }
      if (r() > 0.82) { var e = P(1, 1 + Math.floor(r() * 2)); g.lineWidth = 3; g.beginPath(); g.moveTo(e[0], e[1] - 9); g.lineTo(e[0] + 9, e[1]); g.lineTo(e[0], e[1] + 9); g.lineTo(e[0] - 9, e[1]); g.closePath(); g.stroke(); }
    }
    texCache.runeCanvas = c;
    return (texCache.runes = tex(c));
  };
  AP.drawGlyph = function (g, n, x, y, size) {       // 다른 캔버스에 룬 한 글자를 찍는다
    AP.runeAtlas(); n = ((n % 64) + 64) % 64;
    g.drawImage(texCache.runeCanvas, (n % 8) * 64, Math.floor(n / 8) * 64, 64, 64, x - size / 2, y - size / 2, size, size);
  };

  AP.glowTex = function () {
    if (texCache.glow) return texCache.glow;
    var c = canvas(128), g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,0.55)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.13)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return (texCache.glow = tex(c));
  };
  AP.flareTex = function () {        // 네 갈래 별빛
    if (texCache.flare) return texCache.flare;
    var S = 256, c = canvas(S), g = c.getContext('2d');
    g.translate(S / 2, S / 2); g.globalCompositeOperation = 'lighter';
    function ray(a, len, wid, al) {
      g.save(); g.rotate(a); g.scale(len, wid);
      var gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, 'rgba(255,255,255,' + al + ')'); gr.addColorStop(0.3, 'rgba(255,255,255,' + al * 0.3 + ')'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, 6.3); g.fill(); g.restore();
    }
    ray(0, 126, 5, 1); ray(Math.PI / 2, 126, 5, 1); ray(Math.PI / 4, 50, 3, 0.6); ray(-Math.PI / 4, 50, 3, 0.6); ray(0, 46, 46, 0.7); ray(0, 14, 14, 1);
    return (texCache.flare = tex(c));
  };
  AP.sprite = function (map, color, opacity, scale) {
    var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: map, color: color, opacity: opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    s.scale.set(scale, scale, 1);
    return s;
  };

  // ---- 마법진의 층 — 흰 선으로 그린 정사각 텍스처 (색은 재질에서 입힌다) ----
  //   rings: 겹고리 + 룬 띠 / squares: 엇갈려 도는 사각 / tri: 맞물린 삼각 / diamond: 마름모 고리
  //   core: 중심 문양 / jag: 톱니 · 칼날 (적색 사도) / hex: 육각 결정 격자 (청색 사도)
  AP.circleTex = function (kind) {
    var key = 'circle_' + kind; if (texCache[key]) return texCache[key];
    var S = AP.q.tex >= 1024 ? 1024 : 512, c = canvas(S), g = c.getContext('2d'), R = S / 2, i, a, k = S / 1024;
    g.translate(R, R); g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineJoin = 'miter'; g.lineCap = 'butt';
    function ring(r, w) { g.lineWidth = w * k; g.beginPath(); g.arc(0, 0, r * R, 0, 6.2832); g.stroke(); }
    function poly(n, r, rot, w) {
      g.lineWidth = w * k; g.beginPath();
      for (var j = 0; j <= n; j++) { var an = rot + j / n * 6.2832, x = Math.cos(an) * r * R, y = Math.sin(an) * r * R; if (j) g.lineTo(x, y); else g.moveTo(x, y); }
      g.closePath(); g.stroke();
    }
    function glyphs(r, n, size, seed) { for (var j = 0; j < n; j++) { var an = j / n * 6.2832; g.save(); g.rotate(an); g.translate(0, -r * R); AP.drawGlyph(g, j * 7 + seed, 0, 0, size * k); g.restore(); } }
    function ticks(r0, r1, n, w, every) { g.lineWidth = w * k; for (var j = 0; j < n; j++) { var an = j / n * 6.2832, l = every && j % every === 0 ? r1 + (r1 - r0) * 0.8 : r1; g.beginPath(); g.moveTo(Math.cos(an) * r0 * R, Math.sin(an) * r0 * R); g.lineTo(Math.cos(an) * l * R, Math.sin(an) * l * R); g.stroke(); } }
    function diamond(x, y, w, h, lw) { g.lineWidth = lw * k; g.beginPath(); g.moveTo(x, y - h); g.lineTo(x + w, y); g.lineTo(x, y + h); g.lineTo(x - w, y); g.closePath(); g.stroke(); }
    if (kind === 'rings') {
      ring(0.97, 5); ring(0.925, 2); ring(0.82, 2); ring(0.79, 4); glyphs(0.872, 44, 46, 3); ticks(0.925, 0.94, 88, 1.6, 0);
      ring(0.6, 2); ticks(0.6, 0.63, 60, 2, 5);
    } else if (kind === 'squares') {
      poly(4, 0.93, 0, 4); poly(4, 0.93, Math.PI / 4, 4); poly(4, 0.657, Math.PI / 8, 2.4); poly(4, 0.657, Math.PI * 3 / 8, 2.4); ring(0.657, 2);
      for (i = 0; i < 8; i++) { a = i / 8 * 6.2832; g.beginPath(); g.arc(Math.cos(a) * 0.93 * R, Math.sin(a) * 0.93 * R, 12 * k, 0, 6.2832); g.fill(); }
    } else if (kind === 'tri') {
      poly(3, 0.95, -Math.PI / 2, 5); poly(3, 0.95, Math.PI / 2, 5); ring(0.475, 3); poly(3, 0.475, -Math.PI / 2, 2.4); poly(3, 0.475, Math.PI / 2, 2.4); poly(6, 0.55, 0, 2); glyphs(0.72, 6, 60, 19);
    } else if (kind === 'diamond') {
      ring(0.96, 2.4); ring(0.7, 2.4);
      for (i = 0; i < 12; i++) { g.save(); g.rotate(i / 12 * 6.2832); diamond(0, -0.83 * R, 0.085 * R, 0.13 * R, 3); diamond(0, -0.83 * R, 0.035 * R, 0.055 * R, 2); g.restore(); }
      ticks(0.7, 0.66, 48, 2, 4);
    } else if (kind === 'core') {
      ring(0.9, 5); ring(0.8, 2); poly(8, 0.8, Math.PI / 8, 3); poly(4, 0.56, 0, 4); poly(4, 0.56, Math.PI / 4, 4); ring(0.3, 4);
      for (i = 0; i < 16; i++) { a = i / 16 * 6.2832; g.lineWidth = (i % 2 ? 2 : 5) * k; g.beginPath(); g.moveTo(Math.cos(a) * 0.3 * R, Math.sin(a) * 0.3 * R); g.lineTo(Math.cos(a) * (i % 2 ? 0.5 : 0.78) * R, Math.sin(a) * (i % 2 ? 0.5 : 0.78) * R); g.stroke(); }
      diamond(0, 0, 0.13 * R, 0.2 * R, 5);
    } else if (kind === 'jag') {            // 톱니 · 칼날: 날카롭고 비대칭
      ring(0.9, 6); ring(0.62, 3);
      for (i = 0; i < 9; i++) {
        a = i / 9 * 6.2832 + 0.2 * Math.sin(i * 2.1); g.save(); g.rotate(a);
        var L = (0.2 + 0.16 * hash(i * 3.3)) * R; g.beginPath(); g.moveTo(-0.045 * R, -0.9 * R); g.lineTo(0.012 * R, -0.9 * R - L); g.lineTo(0.05 * R, -0.9 * R); g.closePath(); g.fill();
        g.lineWidth = 4 * k; g.beginPath(); g.moveTo(0, -0.62 * R); g.lineTo(0.07 * R, -0.76 * R); g.lineTo(-0.03 * R, -0.8 * R); g.lineTo(0.02 * R, -0.9 * R); g.stroke(); g.restore();
      }
      poly(3, 0.62, -Math.PI / 2, 5); poly(3, 0.38, Math.PI / 2, 4); glyphs(0.5, 9, 48, 41);
    } else if (kind === 'hex') {            // 육각 결정 격자: 정연하고 대칭
      ring(0.96, 3); ring(0.9, 1.6); poly(6, 0.9, 0, 4); poly(6, 0.9, Math.PI / 6, 2); poly(6, 0.52, 0, 3); poly(6, 0.3, Math.PI / 6, 3);
      for (i = 0; i < 6; i++) { a = i / 6 * 6.2832; g.lineWidth = 2.4 * k; g.beginPath(); g.moveTo(Math.cos(a) * 0.3 * R, Math.sin(a) * 0.3 * R); g.lineTo(Math.cos(a) * 0.9 * R, Math.sin(a) * 0.9 * R); g.stroke(); g.save(); g.rotate(a + Math.PI / 6); diamond(0, -0.7 * R, 0.05 * R, 0.1 * R, 2.4); g.restore(); }
      glyphs(0.93, 60, 26, 7);
    }
    return (texCache[key] = tex(c));
  };

  // ---- 형상 도우미 -------------------------------------------------
  AP.boxGeo = function (w, h, d, s) {         // 면 크기에 맞춰 UV 를 키운 상자 (돌 무늬 밀도가 어디서나 같다)
    s = s || 0.2;
    var g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (var f = 0; f < 6; f++) for (var v = 0; v < 4; v++) { var i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0] * s, uv.getY(i) * dims[f][1] * s); }
    return g;
  };
  AP.scaleUV = function (g, su, sv) { var uv = g.attributes.uv; for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return g; };
  AP.cylGeo = function (rt, rb, h, seg, s, open) {
    s = s || 0.2;
    return AP.scaleUV(new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!open), Math.max(1, Math.round(6.283 * Math.max(rt, rb) * s)), h * s);
  };

  // 재질별로 형상을 모아 한 덩어리로 병합한다 (드로우콜 절감)
  AP.Builder = function () { this.b = {}; this.uv = 0.2; };
  AP.Builder.prototype = {
    add: function (key, geo, x, y, z, rx, ry, rz, sx, sy, sz) {
      if (geo.index) { var ni = geo.toNonIndexed(); geo.dispose(); geo = ni; }
      for (var k in geo.attributes) if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k);
      var m = new THREE.Matrix4().compose(new THREE.Vector3(x || 0, y || 0, z || 0),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(sx || 1, sy || sx || 1, sz || sx || 1));
      geo.applyMatrix4(m);
      if (this.parent) geo.applyMatrix4(this.parent);
      (this.b[key] = this.b[key] || []).push(geo);
      return this;
    },
    origin: function (x, y, z, ry, rx, rz) {      // 이후에 더하는 형상의 기준 자리 (인자 없이 부르면 해제)
      this.parent = x === undefined ? null : new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
      return this;
    },
    box: function (key, w, h, d, x, y, z, ry, rx, rz) { return this.add(key, AP.boxGeo(w, h, d, this.uv), x, y, z, rx || 0, ry || 0, rz || 0); },
    build: function (mats, name) {
      var grp = new THREE.Group(); grp.name = name || 'static';
      for (var k in this.b) {
        var merged = THREE.BufferGeometryUtils.mergeBufferGeometries(this.b[k], false);
        this.b[k].forEach(function (g) { g.dispose(); });
        var mesh = new THREE.Mesh(merged, mats[k]); mesh.name = k; grp.add(mesh);
      }
      this.b = {};
      return grp;
    }
  };

  // ---- RuneField — 한 번의 드로우콜로 그리는 룬 무리 ---------------
  //   각 룬은 자기 "켜지는 시각"(act)을 가진다: 그 순간 번쩍이고 은은히 남는다.
  var RUNE_VS = [
    'attribute float aGlyph; attribute float aAct; attribute vec3 aCol;',
    'uniform float uTime; uniform float uBase; uniform float uGain; uniform float uAll;',
    'varying vec2 vUv; varying vec3 vCol;',
    'void main() {',
    '  vUv = (uv + vec2(mod(aGlyph, 8.0), 7.0 - floor(aGlyph / 8.0))) / 8.0;',
    '  float dt = uTime - aAct;',
    '  float on = smoothstep(0.0, 0.6, dt);',
    '  float fl = step(0.0, dt) * exp(-dt * 1.4);',
    '  float tw = 0.75 + 0.25 * sin(uTime * 1.7 + aGlyph * 2.3);',
    '  vCol = aCol * (uBase * tw + uGain * (on * (0.8 + 0.2 * tw) + fl * 2.0) + uAll);',
    '  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);',
    '}'].join('\n');
  var RUNE_FS = 'uniform sampler2D uMap; varying vec2 vUv; varying vec3 vCol;\nvoid main() { float m = texture2D(uMap, vUv).a; gl_FragColor = vec4(vCol * m, 1.0); }';
  AP.RuneField = function (max, o) {
    o = o || {};
    this.max = max; this.n = 0;
    this.glyph = new Float32Array(max); this.act = new Float32Array(max); this.col = new Float32Array(max * 3);
    this.uniforms = { uMap: { value: AP.runeAtlas() }, uTime: { value: 0 }, uBase: { value: o.base === undefined ? 0.08 : o.base }, uGain: { value: o.gain === undefined ? 1.6 : o.gain }, uAll: { value: 0 } };
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: RUNE_VS, fragmentShader: RUNE_FS, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    }), max);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    this._m = new THREE.Matrix4(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
  };
  AP.RuneField.prototype = {
    add: function (pos, quat, size, glyph, act, color) {       // quat: 면의 방향(평면 +Z 가 바라볼 곳), act: 켜지는 시각
      if (this.n >= this.max) return;
      var i = this.n++;
      this._s.set(size, size, size); this._m.compose(pos, quat, this._s); this.mesh.setMatrixAt(i, this._m);
      this.glyph[i] = ((glyph % 64) + 64) % 64; this.act[i] = act; this._c.set(color); this._c.toArray(this.col, i * 3);
    },
    finish: function () {
      var g = this.mesh.geometry;
      g.setAttribute('aGlyph', new THREE.InstancedBufferAttribute(this.glyph, 1));
      g.setAttribute('aAct', new THREE.InstancedBufferAttribute(this.act, 1));
      g.setAttribute('aCol', new THREE.InstancedBufferAttribute(this.col, 3));
      this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true;
      return this.mesh;
    }
  };
  AP.QY = function (a) { return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a); };
  AP.QFLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);      // 바닥에 눕힌 면 (위를 본다)
  AP.qe = function (x, y, z) { return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ')); };

  // 셰이더 공용 잡음 (값 잡음 · 3D)
  AP.GLSL_NOISE = [
    'float aph(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
    'float apn(vec3 x) { vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(mix(aph(i), aph(i + vec3(1,0,0)), f.x), mix(aph(i + vec3(0,1,0)), aph(i + vec3(1,1,0)), f.x), f.y),',
    '             mix(mix(aph(i + vec3(0,0,1)), aph(i + vec3(1,0,1)), f.x), mix(aph(i + vec3(0,1,1)), aph(i + vec3(1,1,1)), f.x), f.y), f.z); }',
    'float apfbm(vec3 p) { return 0.55 * apn(p) + 0.3 * apn(p * 2.1 + 7.0) + 0.15 * apn(p * 4.3 + 19.0); }'].join('\n');
})(window);
