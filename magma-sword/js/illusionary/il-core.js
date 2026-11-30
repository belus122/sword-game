/*
 * il-core.js — +23 ILLUSIONARY 컷신 공용 모듈
 * ------------------------------------------------------------------
 * 시간표(IL.T), 색, 화질 단계, 보간 유틸, 절차적 텍스처(별빛 · 문자판 · 옛 웹 창 · 원형 인터페이스),
 * 형상 도우미, 공용 셰이더 조각, 그리고 여러 세계가 함께 쓰는 부품(별 · 별무리 · 먼지 · 문자 무리 · 창 무리).
 * 모든 연출은 "타임라인 시간 t 의 함수"다 (결정적 · 임의 시점 탐색 가능).
 * +20 · +21 · +22 컷신과는 독립된 모듈이다 — 그쪽 파일을 읽지도 고치지도 않는다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE;
  var IL = global.IL = {};

  // ---- 시간표 (초) — 정확히 120초 ----------------------------------
  IL.T = {
    born: 1.0, grown: 6.0, flash: 11.5,                        // 0   THE FIRST STAR
    w1: 12, w2: 20, w3: 28, w4: 36,                            // 12  FOUR WORLDS (유적 · 숲 · 도시 · 공허, 각 8초)
    dream: 44,                                                 // 44  THE DIGITAL DREAM
    brk: 60, crack: 61, shatter: 68, freeze: 76.4, black: 77.5, // 60  REALITY BREAK (76.4 에서 모든 것이 멈춘다)
    unknown: 78, surge: 80.2, converge: 94,                    // 78  THE UNKNOWN
    recon: 98, formed: 110,                                    // 98  RECONSTRUCTION
    final: 113, grasp: 115.3, flash2: 115.6, noise: 116.0, title: 116.7, end: 120      // 113 ILLUSIONARY
  };
  IL.WORDS = [[47.0, 'UNKNOWN'], [50.6, 'DREAM'], [54.2, 'NOT FOUND'], [57.6, 'ILLUSIONARY']];      // 순간적으로 스치는 글자
  IL.PAL = { white: 0xffffff, blue: 0x1f6dff, sky: 0x6fb4ff, pale: 0xcfe6ff, navy: 0x050d2a, deep: 0x0a1d5c };
  IL.QUALITY = {
    high: { pr: 2, tex: 2048, part: 1, bloom: 1, msaa: 4, detail: 1, taps: 8 },
    medium: { pr: 1.25, tex: 1024, part: 0.6, bloom: 0.75, msaa: 0, detail: 0.7, taps: 6 },
    low: { pr: 1, tex: 1024, part: 0.35, bloom: 0.5, msaa: 0, detail: 0.45, taps: 4 }
  };
  IL.q = IL.QUALITY.high;

  // ---- 수학 --------------------------------------------------------
  function sat(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ss(a, b, x) { var v = sat((x - a) / (b - a)); return v * v * (3 - 2 * v); }
  function pulse(a, b, c, d, x) { return ss(a, b, x) * (1 - ss(c, d, x)); }
  function hit(t0, k, t) { return t < t0 ? 0 : Math.exp(-(t - t0) * k); }          // t0 에서 1, 이후 지수 감쇠
  function hash(x) { var v = Math.sin(x * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }
  function rng(seed) {
    var a = seed >>> 0;
    return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  IL.sat = sat; IL.lerp = lerp; IL.ss = ss; IL.pulse = pulse; IL.hit = hit; IL.hash = hash; IL.rng = rng;

  // 단조 3차 보간 트랙: keys = [[t, v], ...] — 멈춤 구간은 평평하게, 이동 구간은 매끄럽게
  IL.spline = function (keys) {
    var n = keys.length, m = [], d = [], i;
    for (i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
    m.push(0);
    for (i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
    m.push(0);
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
  IL.splineN = function (keys) {
    var n = keys[0][1].length, fs = [];
    for (var c = 0; c < n; c++) (function (c) { fs.push(IL.spline(keys.map(function (k) { return [k[0], k[1][c]]; }))); })(c);
    return function (t, out) { out = out || []; for (var i = 0; i < n; i++) out[i] = fs[i](t); return out; };
  };
  IL.sampleQ = function (keys, t, out) {          // 자세(쿼터니언) 키 사이를 부드럽게 잇는다
    if (t <= keys[0][0]) return out.copy(keys[0][1]);
    for (var i = 1; i < keys.length; i++) if (t <= keys[i][0]) { var u = (t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]); return out.slerpQuaternions(keys[i - 1][1], keys[i][1], u * u * (3 - 2 * u)); }
    return out.copy(keys[keys.length - 1][1]);
  };

  // 색: 16진 sRGB → 선형 (후처리 마지막에 감마를 입힌다). k 를 주면 그만큼 밝힌다 (1 을 넘으면 블룸이 번진다)
  IL.col = function (hex, k) { var c = new THREE.Color(hex).convertSRGBToLinear(); if (k !== undefined) c.multiplyScalar(k); return c; };

  // 여러 재질이 함께 보는 값 (안개 · 점 크기 환산)
  var SH = IL.shared = { uFogC: { value: new THREE.Color(0, 0, 0) }, uFogD: { value: 0 }, uScale: { value: 500 } };
  var FOG_PARS = 'uniform vec3 uFogC; uniform float uFogD; varying float vFogZ;\n';
  var FOG_F = 'float fogF = 1.0 - exp(-uFogD * uFogD * vFogZ * vFogZ);';
  IL.FOG_PARS = FOG_PARS; IL.FOG_F = FOG_F;
  IL.GLSL_NOISE = [
    'float ilh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
    'float iln(vec3 x) { vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(mix(ilh(i), ilh(i + vec3(1,0,0)), f.x), mix(ilh(i + vec3(0,1,0)), ilh(i + vec3(1,1,0)), f.x), f.y),',
    '             mix(mix(ilh(i + vec3(0,0,1)), ilh(i + vec3(1,0,1)), f.x), mix(ilh(i + vec3(0,1,1)), ilh(i + vec3(1,1,1)), f.x), f.y), f.z); }',
    'float ilfbm(vec3 p) { return 0.55 * iln(p) + 0.3 * iln(p * 2.1 + 7.0) + 0.15 * iln(p * 4.3 + 19.0); }'].join('\n');

  // ---- 캔버스 · 텍스처 ---------------------------------------------
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h || w; return c; }
  var tc = IL.textures = {};
  function tex(c, srgb, repeat) {
    var t = new THREE.CanvasTexture(c);
    if (srgb) t.encoding = THREE.sRGBEncoding;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  }
  IL.canvas = canvas; IL.tex = tex;

  IL.glowTex = function () {
    if (tc.glow) return tc.glow;
    var c = canvas(128), g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.13)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return (tc.glow = tex(c));
  };
  IL.flareTex = function () {        // 날카로운 여덟 갈래 별빛
    if (tc.flare) return tc.flare;
    var S = 256, c = canvas(S), g = c.getContext('2d');
    g.translate(S / 2, S / 2); g.globalCompositeOperation = 'lighter';
    function ray(a, len, wid, al) {
      g.save(); g.rotate(a); g.scale(len, wid);
      var gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, 'rgba(255,255,255,' + al + ')'); gr.addColorStop(0.3, 'rgba(255,255,255,' + al * 0.3 + ')'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, 6.3); g.fill(); g.restore();
    }
    ray(0, 126, 3.2, 1); ray(Math.PI / 2, 126, 3.2, 1); ray(Math.PI / 4, 56, 2.2, 0.7); ray(-Math.PI / 4, 56, 2.2, 0.7); ray(0, 30, 30, 0.6); ray(0, 9, 9, 1);
    return (tc.flare = tex(c));
  };
  IL.noiseTex = function () {        // 돌 · 흙의 얼룩 (밝기만 — 색은 재질에서)
    if (tc.noise) return tc.noise;
    var S = 256, c = canvas(S), g = c.getContext('2d'), r = rng(77), i;
    g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, S, S);
    for (i = 0; i < 260; i++) {
      var x = r() * S, y = r() * S, rad = S * (0.03 + r() * 0.14), v = r() > 0.5 ? 255 : 0, a = 0.05 + r() * 0.1;
      for (var ox = -1; ox <= 1; ox++) for (var oy = -1; oy <= 1; oy++) {
        var gr = g.createRadialGradient(x + ox * S, y + oy * S, 0, x + ox * S, y + oy * S, rad);
        gr.addColorStop(0, 'rgba(' + v + ',' + v + ',' + v + ',' + a + ')'); gr.addColorStop(1, 'rgba(' + v + ',' + v + ',' + v + ',0)');
        g.fillStyle = gr; g.fillRect(x + ox * S - rad, y + oy * S - rad, rad * 2, rad * 2);
      }
    }
    for (i = 0; i < 6000; i++) { g.fillStyle = r() > 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.12)'; g.fillRect(r() * S, r() * S, 0.6 + r() * 2, 0.6 + r() * 2); }
    return (tc.noise = tex(c, true, true));
  };

  // 문자판 8x8 (알파 = 획). rune: 격자점을 잇는 가상의 고대 문자 / ascii: 옛 단말기의 글자
  IL.glyphAtlas = function (kind) {
    var key = 'glyph_' + kind; if (tc[key]) return tc[key];
    var C = 64, c = canvas(C * 8), g = c.getContext('2d'), r = rng(kind === 'rune' ? 2301 : 2302), n;
    g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'square'; g.lineJoin = 'miter';
    if (kind === 'ascii') {
      var chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ<>/\\{}[]#@*+=?!:;._-|&%$~^"\'()';
      g.font = 'bold 50px "Courier New", Consolas, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (n = 0; n < 64; n++) g.fillText(chars.charAt(n), (n % 8) * C + 32, Math.floor(n / 8) * C + 34);
    } else {
      for (n = 0; n < 64; n++) {
        var ox = (n % 8) * C, oy = Math.floor(n / 8) * C;
        var P = function (i, j) { return [ox + 16 + i * 16, oy + 10 + j * 14.6]; };      // 3 x 4 격자점
        g.lineWidth = 4;
        var strokes = 3 + Math.floor(r() * 3), ci = Math.floor(r() * 3), cj = Math.floor(r() * 4), a, b;
        if (r() > 0.6) { g.beginPath(); g.arc(ox + 32, oy + 32, 9 + r() * 12, r() * 6.3, r() * 6.3 + 2.4 + r() * 2.5); g.stroke(); }      // 물결 · 고리 (수중 유적의 문양)
        for (var s = 0; s < strokes; s++) {
          var ni = Math.floor(r() * 3), nj = Math.floor(r() * 4); a = P(ci, cj); b = P(ni, nj);
          g.beginPath(); g.moveTo(a[0], a[1]); if (r() > 0.6) g.lineTo(a[0], b[1]); g.lineTo(b[0], b[1]); g.stroke(); ci = ni; cj = nj;
        }
        if (r() > 0.5) { var d = P(Math.floor(r() * 3), Math.floor(r() * 4)); g.beginPath(); g.arc(d[0], d[1], 4.2, 0, 6.3); g.fill(); }
      }
    }
    return (tc[key] = tex(c));
  };

  // 화면을 스치는 큰 글자 (흰 글자 + 어긋난 파란 잔상 + 주사선)
  IL.wordTex = function (text) {
    var key = 'word_' + text; if (tc[key]) return tc[key];
    var W = 1024, H = 256, c = canvas(W, H), g = c.getContext('2d'), r = rng(text.length * 131 + 5), i;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    var px = 170; g.font = '900 ' + px + 'px "Arial Black", "Segoe UI Black", Impact, sans-serif';
    var w = g.measureText(text).width; if (w > W - 90) { px = Math.floor(px * (W - 90) / w); g.font = '900 ' + px + 'px "Arial Black", "Segoe UI Black", Impact, sans-serif'; }
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = '#1f6dff'; g.fillText(text, W / 2 - 12, H / 2 + 4);
    g.fillStyle = '#0a2a8a'; g.fillText(text, W / 2 + 14, H / 2 - 3);
    g.globalCompositeOperation = 'source-over'; g.fillStyle = '#fff'; g.fillText(text, W / 2, H / 2);
    for (i = 0; i < 5; i++) { var y = Math.floor(r() * (H - 30)), h = 6 + Math.floor(r() * 18), dx = Math.floor((r() - 0.5) * 70); g.drawImage(c, 0, y, W, h, dx, y, W, h); }      // 어긋난 띠
    for (i = 0; i < H; i += 6) g.clearRect(0, i, W, 2);                                  // 주사선
    return (tc[key] = tex(c, true));
  };

  // 검 둘레의 원형 인터페이스 (흰 선 — 색은 재질에서)
  IL.hudTex = function (kind) {
    var key = 'hud_' + kind; if (tc[key]) return tc[key];
    var S = 1024, c = canvas(S), g = c.getContext('2d'), R = S / 2, i, a;
    g.translate(R, R); g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'butt';
    function ring(r, w) { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r * R, 0, 6.2832); g.stroke(); }
    function arc(r, w, a0, a1) { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r * R, a0, a1); g.stroke(); }
    function ticks(r0, r1, n, w, every, long) { g.lineWidth = w; for (var j = 0; j < n; j++) { var an = j / n * 6.2832, l = every && j % every === 0 ? long : r1; g.beginPath(); g.moveTo(Math.cos(an) * r0 * R, Math.sin(an) * r0 * R); g.lineTo(Math.cos(an) * l * R, Math.sin(an) * l * R); g.stroke(); } }
    function around(str, r, px) { g.font = 'bold ' + px + 'px "Courier New", Consolas, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (var j = 0; j < str.length; j++) { g.save(); g.rotate(j / str.length * 6.2832); g.translate(0, -r * R); g.fillText(str.charAt(j), 0, 0); g.restore(); } }
    function star(x, y, rad) { g.beginPath(); for (var j = 0; j < 8; j++) { var rr = j % 2 ? rad * 0.24 : rad, an = j * Math.PI / 4; g.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); } g.closePath(); g.fill(); }
    if (kind === 'a') {
      ring(0.96, 3); ring(0.9, 1.5); ticks(0.9, 0.93, 120, 2, 10, 0.955); around('ILLUSIONARY * +23 * UNKNOWN * DREAM * NOT FOUND * ', 0.82, 34); ring(0.74, 2);
      for (i = 0; i < 4; i++) arc(0.68, 9, i * 1.5708 + 0.12, i * 1.5708 + 1.1);
    } else if (kind === 'b') {
      ring(0.95, 2); for (i = 0; i < 6; i++) arc(0.88, 14, i * 1.0472 + 0.06, i * 1.0472 + 0.62);
      ticks(0.7, 0.76, 48, 3, 4, 0.82); ring(0.66, 1.5);
      for (i = 0; i < 8; i++) { a = i / 8 * 6.2832; star(Math.cos(a) * 0.5 * R, Math.sin(a) * 0.5 * R, i % 2 ? 16 : 28); }
    } else {
      ring(0.97, 4); arc(0.9, 3, 0.3, 2.6); arc(0.9, 3, 3.5, 5.9); ticks(0.8, 0.84, 72, 2, 6, 0.88);
      around('0101 1101 0010 1110 0111 0001 1011 0100 ', 0.72, 30); ring(0.62, 2); ring(0.59, 1);
      g.lineWidth = 2; for (i = 0; i < 12; i++) { a = i / 12 * 6.2832; g.beginPath(); g.moveTo(Math.cos(a) * 0.2 * R, Math.sin(a) * 0.2 * R); g.lineTo(Math.cos(a) * 0.59 * R, Math.sin(a) * 0.59 * R); g.stroke(); }
      star(0, 0, 0.16 * R);
    }
    return (tc[key] = tex(c));
  };

  // 옛 웹 창 16장 (4x4). 한 칸은 정사각이고 창은 그 가운데 4:3 영역에 그린다.
  IL.windowAtlas = function () {
    if (tc.win) return tc.win;
    var S = IL.q.tex >= 2048 ? 2048 : 1024, C = S / 4, k = C / 512, c = canvas(S), g = c.getContext('2d'), r = rng(2323), i;
    var BLUE = '#1f6dff', WH = '#ffffff', DIM = '#7fa6ff', MONO = '"Courier New", Consolas, monospace';
    function font(px) { g.font = 'bold ' + Math.round(px) + 'px ' + MONO; }
    function text(s, x, y, px, col, align) { font(px); g.fillStyle = col || WH; g.textAlign = align || 'left'; g.textBaseline = 'middle'; g.fillText(s, x, y); }
    function box(x, y, w, h, lw) { g.lineWidth = lw || 3; g.strokeStyle = WH; g.strokeRect(x, y, w, h); }
    function btn(s, x, y, w) { box(x, y, w, 40); text(s, x + w / 2, y + 21, 22, WH, 'center'); }
    function star4(x, y, R, col) { g.fillStyle = col || WH; g.beginPath(); for (var a = 0; a < 8; a++) { var rr = a % 2 ? R * 0.22 : R, an = a * Math.PI / 4 - Math.PI / 2; g.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); } g.closePath(); g.fill(); }
    function win(n, title, body) {
      g.save(); g.translate((n % 4) * C, Math.floor(n / 4) * C + 64 * k); g.scale(k, k);          // 512 x 384
      g.fillStyle = 'rgba(2,4,14,0.94)'; g.fillRect(0, 0, 512, 384);
      g.fillStyle = BLUE; g.fillRect(0, 0, 512, 42);
      box(2, 2, 508, 380, 4); g.beginPath(); g.moveTo(0, 42); g.lineTo(512, 42); g.stroke();
      text(title, 14, 23, 24);
      for (var b = 0; b < 3; b++) box(512 - 38 - b * 34, 10, 24, 22, 3);
      g.beginPath(); g.moveTo(479, 15); g.lineTo(493, 27); g.moveTo(493, 15); g.lineTo(479, 27); g.stroke();
      g.translate(0, 42); body(); g.restore();
    }
    win(0, 'unknown', function () { text('?', 256, 120, 190, WH, 'center'); text('who are you', 256, 232, 30, DIM, 'center'); btn('OK', 196, 276, 120); });
    win(1, 'error 404', function () { text('404', 256, 104, 150, WH, 'center'); text('NOT FOUND', 256, 206, 44, BLUE, 'center'); text('the page you are looking', 256, 262, 22, DIM, 'center'); text('for is a dream', 256, 292, 22, DIM, 'center'); });
    win(2, 'dream.exe', function () {
      text('loading memory...', 30, 60, 28); box(30, 110, 452, 46);
      for (i = 0; i < 11; i++) { g.fillStyle = i < 8 ? BLUE : 'rgba(31,109,255,0.18)'; g.fillRect(38 + i * 40, 118, 32, 30); }
      text('63%', 482, 196, 30, WH, 'right'); text('> star.dat', 30, 228, 22, DIM); text('> sky.dat', 30, 258, 22, DIM); text('> you.dat  [missing]', 30, 288, 22, WH);
    });
    win(3, 'guestbook', function () {
      text('you are visitor no.', 256, 70, 28, DIM, 'center');
      '0000023'.split('').forEach(function (ch, j) { g.fillStyle = '#000'; g.fillRect(66 + j * 56, 110, 46, 76); box(66 + j * 56, 110, 46, 76); text(ch, 89 + j * 56, 150, 54, WH, 'center'); });
      text('thank you for coming', 256, 236, 24, WH, 'center'); text('* * *', 256, 284, 30, BLUE, 'center');
    });
    win(4, 'illusionary', function () { star4(256, 104, 84); star4(256, 104, 40, BLUE); text('ILLUSIONARY', 256, 226, 56, WH, 'center'); g.fillStyle = BLUE; g.fillRect(70, 262, 372, 5); text('[home] [links] [sky]', 256, 300, 22, DIM, 'center'); });
    win(5, 'search', function () {
      box(30, 40, 340, 46); text('where am i_', 44, 64, 26); btn('go', 386, 43, 96);
      text('0 results found.', 30, 132, 24, DIM); text('did you mean:', 30, 184, 24, DIM); text('"where was i"', 30, 222, 28, BLUE); text('"who was i"', 30, 262, 28, BLUE);
    });
    win(6, 'image', function () {
      box(146, 36, 220, 190); g.beginPath(); g.moveTo(146, 36); g.lineTo(366, 226); g.moveTo(366, 36); g.lineTo(146, 226); g.stroke();
      g.fillStyle = BLUE; g.fillRect(160, 50, 30, 30); text('image not found', 256, 268, 28, WH, 'center'); text('memory_023.jpg', 256, 304, 20, DIM, 'center');
    });
    win(7, 'chat', function () {
      ['> hello?', '> is anyone there', '> ...', '> you are dreaming', '> wake up'].forEach(function (s, j) { text(s, 30, 46 + j * 44, 26, j === 3 ? BLUE : WH); });
      box(30, 270, 452, 44); text('_', 44, 292, 26);
    });
    win(8, 'sky map', function () {
      var pts = []; for (i = 0; i < 36; i++) { var x = 30 + r() * 452, y = 24 + r() * 290; pts.push([x, y]); if (i % 5 === 0) star4(x, y, 12); else { g.fillStyle = WH; g.fillRect(x - 2, y - 2, 4, 4); } }
      g.strokeStyle = BLUE; g.lineWidth = 2; g.beginPath(); for (i = 0; i < 9; i++) { var p = pts[i * 4]; if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); } g.stroke();
      text('the first star', 30, 322, 20, DIM);
    });
    win(9, 'notice', function () {
      g.save(); g.beginPath(); g.rect(20, 30, 472, 70); g.clip(); for (i = -2; i < 16; i++) { g.fillStyle = i % 2 ? BLUE : WH; g.beginPath(); g.moveTo(20 + i * 40, 100); g.lineTo(60 + i * 40, 30); g.lineTo(100 + i * 40, 30); g.lineTo(60 + i * 40, 100); g.closePath(); g.fill(); } g.restore();
      text('UNDER', 256, 160, 62, WH, 'center'); text('CONSTRUCTION', 256, 226, 50, WH, 'center'); text('this world is not finished', 256, 292, 22, DIM, 'center');
    });
    win(10, 'clock', function () { text('00:00:00', 256, 130, 92, WH, 'center'); g.fillStyle = BLUE; g.fillRect(60, 196, 392, 5); text('time not found', 256, 250, 30, DIM, 'center'); });
    win(11, 'player', function () {
      text('track23.mid', 30, 50, 28); for (i = 0; i < 22; i++) { var h = 20 + r() * 130; g.fillStyle = i % 3 ? BLUE : WH; g.fillRect(30 + i * 21, 232 - h, 14, h); }
      box(30, 258, 452, 12); g.fillStyle = WH; g.fillRect(30, 258, 150, 12); text('|<  >  ||  >|', 256, 304, 28, WH, 'center');
    });
    win(12, 'login', function () {
      text('user:', 40, 70, 28); box(170, 46, 300, 48); text('guest', 184, 70, 26, DIM);
      text('pass:', 40, 150, 28); box(170, 126, 300, 48); text('*******', 184, 152, 26, DIM); btn('enter', 170, 216, 150); text('access denied', 170, 300, 24, BLUE);
    });
    win(13, 'warning', function () {
      g.strokeStyle = WH; g.lineWidth = 6; g.beginPath(); g.moveTo(256, 26); g.lineTo(346, 170); g.lineTo(166, 170); g.closePath(); g.stroke(); text('!', 256, 116, 96, WH, 'center');
      text('this world does not exist', 256, 214, 26, WH, 'center'); btn('retry', 110, 262, 130); btn('ignore', 272, 262, 130);
    });
    win(14, 'c:\\dream', function () {
      [['star.exe', '23 kb'], ['forest.bmp', '404 kb'], ['city.htm', '8 kb'], ['ruins.wav', '--'], ['void', '<dir>'], ['you.txt', '0 kb']].forEach(function (f, j) {
        if (j === 4) { g.fillStyle = BLUE; g.fillRect(22, 26 + j * 48, 468, 42); }
        text(f[0], 34, 48 + j * 48, 26); text(f[1], 478, 48 + j * 48, 26, j === 4 ? WH : DIM, 'right');
      });
    });
    win(15, 'homepage', function () {
      for (i = 0; i < 26; i++) for (var j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? BLUE : '#061a52'; g.fillRect(i * 20, j * 20, 20, 20); }
      text('welcome to', 256, 96, 36, WH, 'center'); text('my homepage', 256, 146, 50, WH, 'center'); star4(84, 220, 30); star4(428, 220, 30); star4(256, 220, 44, BLUE);
      text('best viewed in 800x600', 256, 300, 20, DIM, 'center');
    });
    return (tc.win = tex(c, true));
  };

  IL.sprite = function (map, color, opacity, scale) {
    var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: map, color: color, opacity: opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    s.scale.set(scale, scale, 1);
    return s;
  };

  // ---- 형상 도우미 -------------------------------------------------
  IL.box = function (w, h, d, s) {         // 면 크기에 맞춰 UV 를 키운 상자
    s = s || 0.12;
    var g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (var f = 0; f < 6; f++) for (var v = 0; v < 4; v++) { var i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0] * s, uv.getY(i) * dims[f][1] * s); }
    return g;
  };
  IL.xf = function (g, x, y, z, rx, ry, rz, sx, sy, sz) {
    if (sx === undefined) sx = 1; if (sy === undefined) sy = sx; if (sz === undefined) sz = sx;
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x || 0, y || 0, z || 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(sx, sy, sz)));
    return g;
  };
  IL.paint = function (g, hex, vary, r) {      // 꼭짓점 색을 입힌다 (vary: 밝기 흔들림)
    var c = IL.col(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) { var k = vary ? 1 + (r() - 0.5) * vary : 1; a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  };
  IL.merge = function (list) {                 // 같은 재질의 형상을 한 덩어리로 (드로우콜 절감)
    var out = list.map(function (g) {
      var n = g.index ? g.toNonIndexed() : g; if (n !== g) g.dispose();
      for (var k in n.attributes) if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') n.deleteAttribute(k);
      return n;
    });
    var m = THREE.BufferGeometryUtils.mergeBufferGeometries(out, false);
    out.forEach(function (g) { g.dispose(); });
    return m;
  };
  IL.QFLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);      // 바닥에 눕힌 면 (위를 본다)
  IL.QY = function (a) { return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a); };
  IL.qe = function (x, y, z) { return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ')); };

  // ---- Star — 날카로운 다중 광선의 별 (중심은 순백, 바깥은 전기 파랑) ----
  var UV_VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  IL.UV_VS = UV_VS;
  IL.Star = function () {
    this.u = { uRay: { value: 0 }, uCore: { value: 0 }, uHalo: { value: 0.4 }, uOpacity: { value: 0 }, uSpin: { value: 0 }, uBlue: { value: IL.col(IL.PAL.blue, 2.2) } };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: UV_VS, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      fragmentShader: [
        'uniform float uRay; uniform float uCore; uniform float uHalo; uniform float uOpacity; uniform float uSpin; uniform vec3 uBlue; varying vec2 vUv;',
        'float ray(vec2 p, float a, float len, float wid) { float c = cos(a), s = sin(a); vec2 q = vec2(c * p.x + s * p.y, -s * p.x + c * p.y); return exp(-abs(q.y) / wid) * exp(-abs(q.x) / max(len, 0.0005)); }',
        'void main() {',
        '  vec2 p = vUv * 2.0 - 1.0; float r = length(p), L = uRay, w = 0.0035 + 0.004 * uCore;',
        '  float rays = ray(p, uSpin, 0.36 * L, w) + ray(p, uSpin + 1.5708, 0.36 * L, w)',
        '    + 0.7 * (ray(p, uSpin + 0.7854, 0.19 * L, w * 0.8) + ray(p, uSpin - 0.7854, 0.19 * L, w * 0.8))',
        '    + 0.42 * (ray(p, uSpin + 0.3927, 0.1 * L, w * 0.7) + ray(p, uSpin - 0.3927, 0.1 * L, w * 0.7) + ray(p, uSpin + 1.1781, 0.1 * L, w * 0.7) + ray(p, uSpin - 1.1781, 0.1 * L, w * 0.7));',
        '  float a = atan(p.y, p.x);',
        '  float fan = pow(abs(sin(a * 14.0 + uSpin * 5.0)), 60.0) * exp(-r / max(0.1 * L, 0.0005)) * 0.5;',            // 느리게 도는 가는 빛살
        '  float core = exp(-r * r / (0.00012 + 0.0022 * uCore * uCore));',
        '  float halo = exp(-r / 0.085) * uHalo;',
        '  vec3 col = vec3(1.0) * (core * 6.0 + rays * (2.2 - 1.6 * smoothstep(0.0, 0.42, r))) + uBlue * (rays * 1.7 * smoothstep(0.02, 0.4, r) + halo * (0.4 + 0.6 * uCore) + fan);',
        '  gl_FragColor = vec4(col * smoothstep(1.0, 0.72, r) * uOpacity, 1.0);',
        '}'].join('\n')
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  };
  IL.Star.prototype.set = function (scale, ray, core, opacity, spin) {
    this.mesh.visible = opacity > 0.002; this.mesh.scale.setScalar(scale);
    this.u.uRay.value = ray; this.u.uCore.value = core; this.u.uOpacity.value = opacity; this.u.uSpin.value = spin;
  };

  // ---- StarField — 한 번에 그리는 별무리 (태어나는 시각 · 반짝임) ----
  //   o.place(i, r, out) 로 자리를 정한다. aSeed = (크기, 위상, 태어나는 시각)
  IL.StarField = function (n, o) {
    var r = rng(o.seed || 11), pos = new Float32Array(n * 3), sd = new Float32Array(n * 3), v = [0, 0, 0, 0], i;
    for (i = 0; i < n; i++) { v[3] = 0; o.place(i, r, v); pos[i * 3] = v[0]; pos[i * 3 + 1] = v[1]; pos[i * 3 + 2] = v[2]; sd[i * 3] = 0.35 + Math.pow(r(), 3) * 1.65; sd[i * 3 + 1] = r() * 6.28; sd[i * 3 + 2] = v[3]; }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 3));
    this.u = { uMap: { value: IL.flareTex() }, uTime: { value: 0 }, uNow: { value: 1e6 }, uSize: { value: o.size || 1 }, uOpacity: { value: 1 }, uScale: SH.uScale, uColor: { value: (o.color || IL.col(0xffffff)).clone() }, uBurst: { value: 0 } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      vertexShader: [
        'attribute vec3 aSeed; uniform float uTime; uniform float uNow; uniform float uSize; uniform float uScale; uniform float uBurst; varying float vA; varying float vBlue;',
        'void main() {',
        '  float dt = uNow - aSeed.z; float born = clamp(dt / 0.5, 0.0, 1.0);',
        '  vec3 p = position * (1.0 + uBurst * (0.6 + 2.4 * fract(aSeed.y * 3.7)));',                                    // 붕괴: 바깥으로 튕겨 나간다
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  float tw = 0.7 + 0.3 * sin(uTime * (1.5 + aSeed.x * 2.0) + aSeed.y);',
        '  float popv = born * (1.0 + 1.6 * exp(-dt * 4.0) * step(0.0, dt));',                                          // 태어나는 순간 번쩍
        '  gl_PointSize = clamp(aSeed.x * uSize * uScale / max(-mv.z, 0.01) * popv, 0.0, 180.0);',
        '  vA = tw * born; vBlue = step(0.62, fract(aSeed.y * 7.13));',
        '  gl_Position = projectionMatrix * mv;',
        '}'].join('\n'),
      fragmentShader: 'uniform sampler2D uMap; uniform float uOpacity; uniform vec3 uColor; varying float vA; varying float vBlue;\nvoid main() { float m = texture2D(uMap, gl_PointCoord).a; gl_FragColor = vec4(mix(uColor, uColor * vec3(0.25, 0.5, 1.6), vBlue) * m * vA * uOpacity, 1.0); }'
    }));
    this.points.frustumCulled = false; this.points.userData.full = n;
  };

  // ---- Dust — 카메라를 따라 감기는 부유 입자 (물속 부유물 · 숲의 티끌 · 디지털 먼지) ----
  IL.Dust = function (n, box, o) {
    o = o || {};
    var r = rng(o.seed || 7), pos = new Float32Array(n * 3), sd = new Float32Array(n * 2), i;
    for (i = 0; i < n; i++) { pos[i * 3] = r() * box; pos[i * 3 + 1] = r() * box; pos[i * 3 + 2] = r() * box; sd[i * 2] = 0.4 + r() * r() * 1.6; sd[i * 2 + 1] = r(); }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 2));
    this.u = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: box }, uSize: { value: o.size || 0.06 }, uOpacity: { value: 1 }, uScale: SH.uScale,
      uColor: { value: (o.color || IL.col(0xffffff)).clone() }, uDrift: { value: new THREE.Vector3().fromArray(o.drift || [0, 0.2, 0]) }, uSquare: { value: o.square ? 1 : 0 }, uFogC: SH.uFogC, uFogD: SH.uFogD };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      vertexShader: [
        'attribute vec2 aSeed; uniform float uTime; uniform vec3 uCam; uniform float uBox; uniform float uSize; uniform float uScale; uniform vec3 uDrift; uniform float uFogD; varying float vA;',
        'void main() {',
        '  vec3 p = position + uDrift * uTime * (0.4 + aSeed.y) + vec3(sin(uTime * 0.5 + position.z), 0.0, cos(uTime * 0.4 + position.x)) * 0.4;',
        '  p = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;',
        '  vec4 mv = viewMatrix * vec4(p, 1.0); float d = -mv.z;',
        '  gl_PointSize = clamp(aSeed.x * uSize * uScale / max(d, 0.3), 0.0, 64.0);',
        '  vA = smoothstep(uBox * 0.5, uBox * 0.3, d) * smoothstep(0.4, 2.5, d) * exp(-uFogD * uFogD * d * d * 0.6) * (0.5 + 0.5 * sin(uTime * 2.0 + aSeed.y * 40.0) * 0.6 + 0.3);',
        '  gl_Position = projectionMatrix * mv;',
        '}'].join('\n'),
      fragmentShader: 'uniform vec3 uColor; uniform float uOpacity; uniform float uSquare; varying float vA;\nvoid main() { vec2 d = gl_PointCoord - 0.5; float a = mix(smoothstep(0.5, 0.0, length(d)), 1.0, uSquare); gl_FragColor = vec4(uColor * a * vA * uOpacity, 1.0); }'
    }));
    this.points.frustumCulled = false; this.points.userData.full = n;
  };

  // ---- GlyphField — 한 번의 드로우콜로 그리는 문자 무리 (유적의 문양 · 떠 있는 글자) ----
  IL.GlyphField = function (max, kind, o) {
    o = o || {};
    this.max = max; this.n = 0; this.glyph = new Float32Array(max * 2); this.col = new Float32Array(max * 3);
    this.u = { uMap: { value: IL.glyphAtlas(kind) }, uTime: { value: 0 }, uGain: { value: o.gain === undefined ? 1.6 : o.gain }, uCycle: { value: o.cycle || 0 }, uFogC: SH.uFogC, uFogD: SH.uFogD };
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: [
        'attribute vec2 aGlyph; attribute vec3 aCol; uniform float uTime; uniform float uGain; uniform float uCycle; uniform float uFogD; varying vec2 vUv; varying vec3 vCol;',
        'void main() {',
        '  float g = mod(aGlyph.x + floor(uTime * uCycle * (0.5 + aGlyph.y) + aGlyph.y * 64.0), 64.0);',
        '  vUv = (uv + vec2(mod(g, 8.0), 7.0 - floor(g / 8.0))) / 8.0;',
        '  float tw = 0.7 + 0.3 * sin(uTime * 2.3 + aGlyph.y * 50.0);',
        '  tw *= 0.55 + 0.45 * step(0.12, fract(sin(floor(uTime * 9.0) * 3.7 + aGlyph.y * 91.0) * 437.5));',              // 가끔 깜빡인다
        '  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);',
        '  vCol = aCol * uGain * tw * exp(-uFogD * uFogD * mv.z * mv.z);',
        '  gl_Position = projectionMatrix * mv;',
        '}'].join('\n'),
      fragmentShader: 'uniform sampler2D uMap; varying vec2 vUv; varying vec3 vCol;\nvoid main() { float m = texture2D(uMap, vUv).a; gl_FragColor = vec4(vCol * m, 1.0); }'
    }), max);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    this._m = new THREE.Matrix4(); this._s = new THREE.Vector3();
  };
  IL.GlyphField.prototype = {
    add: function (pos, quat, size, glyph, seed, color) {
      if (this.n >= this.max) return;
      var i = this.n++;
      this._s.set(size, size, size); this._m.compose(pos, quat, this._s); this.mesh.setMatrixAt(i, this._m);
      this.glyph[i * 2] = ((glyph % 64) + 64) % 64; this.glyph[i * 2 + 1] = seed; color.toArray(this.col, i * 3);
    },
    finish: function () {
      var g = this.mesh.geometry;
      g.setAttribute('aGlyph', new THREE.InstancedBufferAttribute(this.glyph, 2)); g.setAttribute('aCol', new THREE.InstancedBufferAttribute(this.col, 3));
      this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true;
      return this.mesh;
    }
  };

  // ---- Windows — 옛 웹 창 무리 (도시의 간판 · 공허에 떠오르는 창). bill: 늘 카메라를 본다 ----
  IL.Windows = function (max, bill) {
    this.max = max; this.n = 0; this.win = new Float32Array(max * 3);
    this.u = { uMap: { value: IL.windowAtlas() }, uTime: { value: 0 }, uNow: { value: 1e6 }, uOpacity: { value: 1 }, uGain: { value: 1.5 }, uBill: { value: bill ? 1 : 0 }, uFogC: SH.uFogC, uFogD: SH.uFogD };
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.75), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: [
        'attribute vec3 aWin; uniform float uNow; uniform float uBill; varying vec2 vUv; varying float vA; varying float vFogZ; varying float vSeed;',       // aWin = (칸 번호, 나타나는 시각, 씨앗)
        'void main() {',
        '  float dt = uNow - aWin.y, pop = clamp(dt / 0.22, 0.0, 1.0); pop = 1.0 - (1.0 - pop) * (1.0 - pop);',
        '  float cx = mod(aWin.x, 4.0), cy = floor(aWin.x / 4.0);',
        '  vUv = vec2((cx + uv.x) / 4.0, 1.0 - (cy + 0.125 + (1.0 - uv.y) * 0.75) / 4.0);',
        '  vec3 lp = position * vec3(mix(0.3, 1.0, pop), mix(0.03, 1.0, pop * pop), 1.0);',                     // 가로줄 하나에서 펼쳐진다
        '  vec3 wf = (modelMatrix * instanceMatrix * vec4(lp, 1.0)).xyz;',
        '  vec3 c = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz; float sc = length(instanceMatrix[0].xyz);',
        '  vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);',
        '  vec4 mv = viewMatrix * vec4(mix(wf, c + (rt * lp.x + up * lp.y) * sc, uBill), 1.0);',
        '  vFogZ = -mv.z; vSeed = aWin.z; vA = step(0.0, dt);',
        '  gl_Position = projectionMatrix * mv;',
        '}'].join('\n'),
      fragmentShader: [
        'uniform sampler2D uMap; uniform float uTime; uniform float uOpacity; uniform float uGain; ' + FOG_PARS + 'varying vec2 vUv; varying float vA; varying float vSeed;',
        'void main() {',
        '  vec2 uv = vUv; float gl = step(0.9, fract(sin(floor(uTime * 11.0) * 12.99 + vSeed * 78.2) * 43758.5));',
        '  uv.x += gl * 0.006 * sin(uv.y * 900.0 + uTime * 30.0);',                                               // 가끔 가로로 떨린다
        '  vec4 m = texture2D(uMap, uv);',
        '  float a = m.a * uOpacity * vA * (1.0 - 0.5 * gl); if (a < 0.02) discard;',
        '  vec3 col = m.rgb * uGain * (0.86 + 0.14 * sin(uTime * 8.0 + vSeed * 40.0));',
        '  ' + FOG_F + ' gl_FragColor = vec4(mix(col, uFogC, fogF), a);',
        '}'].join('\n')
    }), max);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = 3;
    this._m = new THREE.Matrix4(); this._s = new THREE.Vector3();
  };
  IL.Windows.prototype = {
    add: function (pos, quat, size, cell, birth, seed) {
      if (this.n >= this.max) return;
      var i = this.n++;
      this._s.set(size, size, size); this._m.compose(pos, quat, this._s); this.mesh.setMatrixAt(i, this._m);
      this.win[i * 3] = cell % 16; this.win[i * 3 + 1] = birth; this.win[i * 3 + 2] = seed;
    },
    finish: function () {
      this.mesh.geometry.setAttribute('aWin', new THREE.InstancedBufferAttribute(this.win, 3));
      this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true;
      return this.mesh;
    }
  };
})(window);
