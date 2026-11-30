/*
 * ar-core.js — +21 THE ABSOLUTE RADIANCE 컷신 공용 모듈
 * ------------------------------------------------------------------
 * 시간표(AR.T), 색, 화질 단계, 보간 유틸, 절차적 텍스처(돌·룬 문자·빛),
 * 정적 형상 병합기(Builder), 순서대로 켜지는 룬 무리(RuneField).
 * 모든 연출은 "타임라인 시간 t 의 함수"로 만든다 (결정적 · 임의 시점 탐색 가능).
 */
(function (global) {
  'use strict';
  var THREE = global.THREE;
  var AR = global.AR = {};

  // ---- 시간표 (초) -------------------------------------------------
  AR.T = {
    entrance: 0, corridor: 10, gate: 21, gateStar: 25, gateTurn: 27, gateOpen: 28.6, sanct: 32, ritual: 44,
    artifact: 56, touch: 66, awaken: 70.2, pull: 73.5, grasp: 75.5, ascend: 77, final: 85, flash: 86.7, title: 87.3, end: 93
  };
  AR.PAL = { blue: 0x91cfff, blue2: 0xb7e1ff, blue3: 0xe5f5ff, gold: 0xffd76a, gold2: 0xffc43d, gold3: 0xfff0b3, bg: 0x05070d };
  AR.QUALITY = {
    high: { pr: 2, tex: 1024, part: 1, bloom: 1, msaa: 4, detail: 1 },
    medium: { pr: 1.25, tex: 1024, part: 0.6, bloom: 0.75, msaa: 0, detail: 0.75 },
    low: { pr: 1, tex: 512, part: 0.35, bloom: 0.5, msaa: 0, detail: 0.5 }
  };
  AR.q = AR.QUALITY.high;

  // ---- 세계 치수 ---------------------------------------------------
  AR.W = { EYE: 1.65, HALF: 4, CEIL: 11, FACADE: 15, GATE: -16, CZ: -58, RAD: 40, DAIS: 1.2 };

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
  AR.sat = sat; AR.lerp = lerp; AR.ss = ss; AR.pulse = pulse; AR.rng = rng;

  // 단조 3차 보간 트랙: keys = [[t, v], ...] — 멈춤 구간은 평평하게, 이동 구간은 매끄럽게
  AR.spline = function (keys) {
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
  // 여러 성분을 한 번에: keys = [[t, [a,b,c]], ...] → fn(t, out)
  AR.splineN = function (keys) {
    var n = keys[0][1].length, fs = [];
    for (var c = 0; c < n; c++) (function (c) { fs.push(AR.spline(keys.map(function (k) { return [k[0], k[1][c]]; }))); })(c);
    return function (t, out) { out = out || []; for (var i = 0; i < n; i++) out[i] = fs[i](t); return out; };
  };

  // ---- 캔버스 도우미 -----------------------------------------------
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h || w; return c; }
  AR.canvas = canvas;
  var texCache = {};
  AR.textures = texCache;
  function tex(c, srgb, repeat) {
    var t = new THREE.CanvasTexture(c);
    if (srgb) t.encoding = THREE.sRGBEncoding;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    t.anisotropy = 4;
    return t;
  }
  AR.tex = tex;

  // 돌 재질 묶음 { map, normalMap, roughnessMap } — cols/rows 가 0 이면 통돌
  AR.stoneSet = function (name, o) {
    if (texCache[name]) return texCache[name];
    var S = AR.q.tex >= 1024 ? 512 : 256, r = rng(o.seed || 1), i, x, y;
    var hc = canvas(S), hg = hc.getContext('2d');        // 높이
    var cc = canvas(S), cg = cc.getContext('2d');        // 색
    var rc = canvas(S), rg = rc.getContext('2d');        // 거칠기
    var base = o.base || [96, 102, 116];
    hg.fillStyle = '#808080'; hg.fillRect(0, 0, S, S);
    cg.fillStyle = 'rgb(' + base.join(',') + ')'; cg.fillRect(0, 0, S, S);
    rg.fillStyle = '#d8d8d8'; rg.fillRect(0, 0, S, S);
    function wrap(g, px, py, rad, fn) {
      for (var ox = -1; ox <= 1; ox++) for (var oy = -1; oy <= 1; oy++) {
        var X = px + ox * S, Y = py + oy * S;
        if (X + rad < 0 || X - rad > S || Y + rad < 0 || Y - rad > S) continue;
        fn(g, X, Y);
      }
    }
    // 넓은 얼룩 (풍화 · 때)
    for (i = 0; i < 240; i++) {
      x = r() * S; y = r() * S; var rad = S * (0.03 + r() * 0.12), v = r();
      (function (rad, v) {
        wrap(hg, x, y, rad, function (g, X, Y) {
          var gr = g.createRadialGradient(X, Y, 0, X, Y, rad), a = 0.10 + r() * 0.10;
          gr.addColorStop(0, v > 0.5 ? 'rgba(255,255,255,' + a + ')' : 'rgba(0,0,0,' + a + ')'); gr.addColorStop(1, 'rgba(128,128,128,0)');
          g.fillStyle = gr; g.fillRect(X - rad, Y - rad, rad * 2, rad * 2);
        });
        wrap(cg, x, y, rad, function (g, X, Y) {
          var gr = g.createRadialGradient(X, Y, 0, X, Y, rad);
          var tint = v > 0.66 ? '150,160,178' : (v > 0.33 ? '40,46,60' : '66,78,74');
          gr.addColorStop(0, 'rgba(' + tint + ',0.22)'); gr.addColorStop(1, 'rgba(' + tint + ',0)');
          g.fillStyle = gr; g.fillRect(X - rad, Y - rad, rad * 2, rad * 2);
        });
        if (v > 0.7) wrap(rg, x, y, rad, function (g, X, Y) {          // 닳아서 매끈한 곳
          var gr = g.createRadialGradient(X, Y, 0, X, Y, rad);
          gr.addColorStop(0, 'rgba(90,90,90,0.35)'); gr.addColorStop(1, 'rgba(90,90,90,0)');
          g.fillStyle = gr; g.fillRect(X - rad, Y - rad, rad * 2, rad * 2);
        });
      })(rad, v);
    }
    // 잔 알갱이 · 패임
    for (i = 0; i < 5200; i++) {
      x = r() * S; y = r() * S; var s = 0.6 + r() * 2.2, d = r() > 0.5;
      hg.fillStyle = d ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.16)'; hg.fillRect(x, y, s, s);
      cg.fillStyle = d ? 'rgba(10,12,18,0.20)' : 'rgba(200,208,222,0.10)'; cg.fillRect(x, y, s, s);
    }
    // 쌓은 돌의 줄눈
    if (o.cols) {
      var bw = S / o.cols, bh = S / o.rows;
      for (var row = 0; row < o.rows; row++) {
        var off = (row % 2) * bw * 0.5;
        for (var col = 0; col < o.cols; col++) {
          var bx = col * bw + off, by = row * bh, sh = (r() - 0.5) * 26;
          (function (bx, by, sh) {
            [0, -S].forEach(function (ox) {
              cg.fillStyle = sh > 0 ? 'rgba(255,255,255,' + (sh / 200) + ')' : 'rgba(0,0,0,' + (-sh / 120) + ')';
              cg.fillRect(bx + ox + 2, by + 2, bw - 4, bh - 4);
              hg.fillStyle = 'rgba(' + (sh > 0 ? '255,255,255' : '0,0,0') + ',' + Math.abs(sh) / 160 + ')';
              hg.fillRect(bx + ox + 2, by + 2, bw - 4, bh - 4);
            });
          })(bx, by, sh);
        }
        var lw = Math.max(2, S / 170);
        hg.fillStyle = 'rgba(0,0,0,0.85)'; cg.fillStyle = 'rgba(8,9,14,0.8)'; rg.fillStyle = 'rgba(255,255,255,0.7)';
        [hg, cg, rg].forEach(function (g) { g.fillRect(0, row * bh - lw / 2, S, lw); if (row === 0) g.fillRect(0, S - lw / 2, S, lw); });
        for (col = 0; col <= o.cols; col++) {
          var vx = col * bw + off;
          [hg, cg, rg].forEach(function (g) { g.fillRect(vx - lw / 2, row * bh, lw, bh); g.fillRect(vx - S - lw / 2, row * bh, lw, bh); });
        }
      }
    }
    // 균열
    for (i = 0; i < (o.cracks || 14); i++) {
      x = r() * S; y = r() * S; var ang = r() * 6.28, len = 6 + Math.floor(r() * 12);
      hg.strokeStyle = 'rgba(0,0,0,0.55)'; cg.strokeStyle = 'rgba(6,7,11,0.4)';
      hg.lineWidth = cg.lineWidth = 0.5 + r() * 0.8;
      hg.beginPath(); cg.beginPath(); hg.moveTo(x, y); cg.moveTo(x, y);
      for (var j = 0; j < len; j++) {
        ang += (r() - 0.5) * 1.3; x += Math.cos(ang) * S * 0.022; y += Math.sin(ang) * S * 0.022;
        hg.lineTo(x, y); cg.lineTo(x, y);
      }
      hg.stroke(); cg.stroke();
    }
    // 높이 → 노멀
    var src = hg.getImageData(0, 0, S, S).data, nc = canvas(S), ng = nc.getContext('2d'), out = ng.createImageData(S, S), od = out.data;
    var str = o.bump || 2.2;
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) {
      var xl = src[(y * S + ((x + S - 1) % S)) * 4], xr = src[(y * S + ((x + 1) % S)) * 4];
      var yu = src[(((y + S - 1) % S) * S + x) * 4], yd = src[(((y + 1) % S) * S + x) * 4];
      var nx = (xl - xr) / 255 * str, ny = (yd - yu) / 255 * str, il = 1 / Math.sqrt(nx * nx + ny * ny + 1), p = (y * S + x) * 4;
      od[p] = (nx * il * 0.5 + 0.5) * 255; od[p + 1] = (ny * il * 0.5 + 0.5) * 255; od[p + 2] = (il * 0.5 + 0.5) * 255; od[p + 3] = 255;
    }
    ng.putImageData(out, 0, 0);
    return (texCache[name] = { map: tex(cc, true, true), normalMap: tex(nc, false, true), roughnessMap: tex(rc, false, true) });
  };

  // 룬 문자판 8x8 — 격자점을 잇는 획으로 만든 가상의 문자 (알파 = 획)
  AR.runeAtlas = function () {
    if (texCache.runes) return texCache.runes;
    var C = 64, c = canvas(C * 8), g = c.getContext('2d'), r = rng(2121);
    g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
    for (var n = 0; n < 64; n++) {
      var ox = (n % 8) * C, oy = Math.floor(n / 8) * C;
      function P(i, j) { return [ox + 16 + i * 16, oy + 10 + j * 14.6]; }     // 3 x 4 격자점
      g.lineWidth = 4.2;
      var strokes = 3 + Math.floor(r() * 3), ci = 1, cj = Math.floor(r() * 4);
      g.beginPath(); var p = P(1, 0); g.moveTo(p[0], p[1]); p = P(1, 3); g.lineTo(p[0], p[1]);        // 기둥 획 (통일감)
      if (r() > 0.35) g.stroke(); else g.beginPath();
      for (var s = 0; s < strokes; s++) {
        var ni = Math.floor(r() * 3), nj = Math.floor(r() * 4), a = P(ci, cj), b = P(ni, nj);
        g.beginPath(); g.moveTo(a[0], a[1]);
        if (r() > 0.7) g.quadraticCurveTo(a[0], b[1], b[0], b[1]); else g.lineTo(b[0], b[1]);
        g.stroke(); ci = ni; cj = nj;
      }
      if (r() > 0.55) { var d = P(Math.floor(r() * 3), Math.floor(r() * 4)); g.beginPath(); g.arc(d[0], d[1], 3.6, 0, 6.3); g.fill(); }
      if (r() > 0.8) { var e = P(1, 1 + Math.floor(r() * 2)); g.lineWidth = 3; g.beginPath(); g.arc(e[0], e[1], 9, 0, 6.3); g.stroke(); }
    }
    texCache.runeCanvas = c;
    return (texCache.runes = tex(c));
  };
  AR.drawGlyph = function (g, n, x, y, size) {       // 다른 캔버스에 룬 한 글자를 찍는다
    AR.runeAtlas(); n = ((n % 64) + 64) % 64;
    g.drawImage(texCache.runeCanvas, (n % 8) * 64, Math.floor(n / 8) * 64, 64, 64, x - size / 2, y - size / 2, size, size);
  };

  AR.glowTex = function () {
    if (texCache.glow) return texCache.glow;
    var c = canvas(128), g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,0.55)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.13)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return (texCache.glow = tex(c));
  };
  AR.flareTex = function () {        // 네 갈래 별빛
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
  AR.sprite = function (map, color, opacity, scale) {
    var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: map, color: color, opacity: opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    s.scale.set(scale, scale, 1);
    return s;
  };

  // ---- 형상 도우미 -------------------------------------------------
  // 면 크기에 맞춰 UV 를 키운 상자 (돌 무늬 밀도가 어디서나 같다). s = 1m 당 무늬 반복
  AR.boxGeo = function (w, h, d, s) {
    s = s || 0.25;
    var g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (var f = 0; f < 6; f++) for (var v = 0; v < 4; v++) {
      var i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0] * s, uv.getY(i) * dims[f][1] * s);
    }
    return g;
  };
  AR.scaleUV = function (g, su, sv) {
    var uv = g.attributes.uv;
    for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    return g;
  };
  AR.cylGeo = function (rt, rb, h, seg, s, open) {
    s = s || 0.25;
    return AR.scaleUV(new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!open), Math.max(1, Math.round(6.283 * Math.max(rt, rb) * s)), h * s);
  };

  // 재질별로 형상을 모아 한 덩어리로 병합한다 (드로우콜 절감)
  AR.Builder = function () { this.b = {}; };
  AR.Builder.prototype = {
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
    // 이후에 더하는 형상의 기준 자리 (인자 없이 부르면 해제)
    origin: function (x, y, z, ry, rx, rz) {
      this.parent = x === undefined ? null : new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
      return this;
    },
    box: function (key, w, h, d, x, y, z, ry, rx, rz) { return this.add(key, AR.boxGeo(w, h, d, this.uv), x, y, z, rx || 0, ry || 0, rz || 0); },
    // 바닥이 (x, y0, z) 에 놓이는 상자
    block: function (key, x0, x1, y0, y1, z0, z1) {
      var t; if (x0 > x1) { t = x0; x0 = x1; x1 = t; } if (y0 > y1) { t = y0; y0 = y1; y1 = t; } if (z0 > z1) { t = z0; z0 = z1; z1 = t; }
      return this.box(key, x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); },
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
  //   uBase: 꺼져 있을 때의 희미한 밝기 / uGain: 켜진 뒤의 밝기
  var RUNE_VS = [
    'attribute float aGlyph; attribute float aAct; attribute vec3 aCol;',
    'uniform float uTime; uniform float uBase; uniform float uGain; uniform float uAll;',
    'varying vec2 vUv; varying vec3 vCol;',
    'void main() {',
    '  vUv = (uv + vec2(mod(aGlyph, 8.0), 7.0 - floor(aGlyph / 8.0))) / 8.0;',
    '  float dt = uTime - aAct;',
    '  float on = smoothstep(0.0, 0.5, dt);',
    '  float fl = step(0.0, dt) * exp(-dt * 1.6);',
    '  float tw = 0.75 + 0.25 * sin(uTime * 1.7 + aGlyph * 2.3);',
    '  vCol = aCol * (uBase * tw + uGain * (on * (0.8 + 0.2 * tw) + fl * 1.8) + uAll);',
    '  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);',
    '}'].join('\n');
  var RUNE_FS = [
    'uniform sampler2D uMap; varying vec2 vUv; varying vec3 vCol;',
    'void main() { float m = texture2D(uMap, vUv).a; gl_FragColor = vec4(vCol * m, 1.0); }'].join('\n');
  AR.RuneField = function (max, o) {
    o = o || {};
    this.max = max; this.n = 0;
    this.glyph = new Float32Array(max); this.act = new Float32Array(max); this.col = new Float32Array(max * 3);
    this.uniforms = { uMap: { value: AR.runeAtlas() }, uTime: { value: 0 }, uBase: { value: o.base === undefined ? 0.1 : o.base }, uGain: { value: o.gain === undefined ? 1.6 : o.gain }, uAll: { value: 0 } };
    var geo = new THREE.PlaneGeometry(1, 1);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: RUNE_VS, fragmentShader: RUNE_FS,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    }), max);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
  };
  AR.RuneField.prototype = {
    // pos: Vector3, quat: 면의 방향(평면 +Z 가 바라볼 곳), act: 켜지는 시각 (-99 = 처음부터)
    add: function (pos, quat, size, glyph, act, color) {
      if (this.n >= this.max) return;
      var i = this.n++;
      this._s.set(size, size, size); this._m.compose(pos, quat, this._s); this.mesh.setMatrixAt(i, this._m);
      this.glyph[i] = glyph % 64; this.act[i] = act; this._c.set(color); this._c.toArray(this.col, i * 3);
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
  AR.QY = function (a) { return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a); };
  AR.QFLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);     // 바닥에 눕힌 면 (위를 본다)
})(window);
