/*
 * lu-audio.js — LUNARIA 컷신의 음악과 효과음 (전부 합성: 외부 음원 없음)
 * ------------------------------------------------------------------
 *   new LunariaAudio().prepare() → start() / stop().  start(ahead, OfflineAudioContext) 로 영상판의 소리도 같은 악보에서 뽑는다.
 *   한 마디 = 7/3초(6박). 마디선이 92초(음악 해결)에서 거꾸로 이어져 24.3 개화 · 57 검날 · 75.7 심장 · 85 주제에 닿는다.
 *   0    밤공기, 낮은 화음, 멀리서 첼레스타가 주제의 첫 네 음만 들려준다
 *   24.3 하프와 현 — 꽃잎마다 한 음   38 고리마다 울림, 합창이 커진다
 *   57   검날을 따라 오르는 결정음 → 은 덩굴 → 다섯 달(다섯 음) → 초승달 → 가드의 꽃 → 심장 박동
 *   77.9 숨을 멈춘다 → 78.6 충격 → 80.3 주제 전체(라장조) → 94.3 달빛의 단조 화음 → 끝
 */
(function (global) {
  'use strict';
  var BAR = 7 / 3, BEAT = BAR / 6, B0 = 92 - 29 * BAR, END = 100;        // B0 = 24.33초 = 0번째 마디
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function rng(a) { return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // 화음: [베이스, 현 네 성부]
  var CH = { D: [38, 57, 62, 66, 69], Dm7: [38, 57, 61, 66, 69], Bm: [35, 54, 59, 62, 66], G: [31, 55, 59, 62, 66], A: [33, 52, 57, 61, 64], Fsm: [30, 54, 57, 61, 64], Em: [40, 55, 59, 62, 64], Fs: [30, 54, 58, 61, 64], As: [33, 52, 57, 62, 64], AC: [37, 52, 57, 61, 64], Gm: [31, 55, 58, 62, 67] };
  var BARS = ['Dm7', 'Dm7', 'Bm', 'G', 'A', 'Fsm', 'Bm', 'G', 'D', 'Em', 'G', 'Bm', 'A', 'Fs', 'Bm', 'G', 'D', 'Em', 'G', 'A', 'Bm', 'G', 'As', null, 'D', 'AC', 'Bm', 'G', 'A', 'D', 'Gm', 'D'];
  var THEME = [[24, 0, 78, 3], [24, 3, 81, 2], [24, 5, 83, 1], [25, 0, 85, 3], [25, 3, 81, 3], [26, 0, 86, 2], [26, 2, 88, 1], [26, 3, 90, 3], [27, 0, 88, 2], [27, 2, 86, 1], [27, 3, 83, 3], [28, 0, 85, 2], [28, 2, 86, 1], [28, 3, 88, 2], [28, 5, 85, 1], [29, 0, 86, 6], [30, 0, 82, 3], [30, 3, 79, 3], [31, 0, 81, 6]];

  function LunariaAudio(light) { this.light = !!light; this.ctx = null; this.timer = 0; this.out = null; }
  LunariaAudio.prototype.prepare = function () {
    if (!this.ctx) { var AC = global.AudioContext || global.webkitAudioContext; if (!AC) return Promise.reject(new Error('no audio')); this.ctx = new AC(); }
    return this.ctx.state === 'suspended' ? this.ctx.resume() : Promise.resolve();
  };
  LunariaAudio.prototype.stop = function () {
    clearInterval(this.timer); this.timer = 0;
    if (this.out) { var o = this.out, c = this.ctx; this.out = null; try { o.gain.cancelScheduledValues(c.currentTime); o.gain.setTargetAtTime(0, c.currentTime, 0.04); } catch (e) {} setTimeout(function () { try { o.disconnect(); } catch (e2) {} }, 300); }
  };
  LunariaAudio.prototype.close = function () { var c = this.ctx; this.stop(); this.ctx = null; if (c) setTimeout(function () { c.close().catch(function () {}); }, 350); };
  LunariaAudio.prototype.start = function (ahead, ctxO) {
    var ctx = ctxO || this.ctx, self = this, rr = rng(2600), i, ch; if (!ctx) return 0; ahead = ahead || 1.5;
    var out = ctx.createGain(), bus = ctx.createGain(), lim = ctx.createDynamicsCompressor(), rev = ctx.createConvolver(), revG = ctx.createGain(), SR = ctx.sampleRate, light = this.light;       // light: 휴대폰용 — 잔향을 짧게, 높은 배음을 뺀다
    out.gain.value = 1.12; lim.threshold.value = -9; lim.knee.value = 8; lim.ratio.value = 12; lim.attack.value = 0.004; lim.release.value = 0.3;
    var ir = ctx.createBuffer(2, Math.floor(SR * (light ? 1.8 : 3.6)), SR);               // 밤의 정원: 부드럽고 갈수록 어두워지는 잔향
    for (ch = 0; ch < 2; ch++) { var d = ir.getChannelData(ch), y = 0, n = d.length; for (i = 0; i < n; i++) { var x = i / n; y += (rr() * 2 - 1 - y) * (0.55 - 0.45 * x); d[i] = y * Math.pow(1 - x, 3) * Math.min(1, i / (SR * 0.02)); } }
    rev.buffer = ir; revG.gain.value = 1; rev.connect(revG); revG.connect(bus); bus.connect(lim); lim.connect(out); out.connect(ctx.destination);
    var nb = ctx.createBuffer(1, SR * 3, SR), nd = nb.getChannelData(0); for (i = 0; i < nd.length; i++) nd[i] = rr() * 2 - 1;
    var t0 = ctxO ? 0 : ctx.currentTime + 0.08; if (!ctxO) this.out = out;

    // ---- 악기 ----
    function env(g, at, dur, o) {
      var a = o.a || 0.006, pk = o.g, p = g.gain; p.setValueAtTime(0, at); p.linearRampToValueAtTime(pk, at + a);
      if (o.decay) { p.exponentialRampToValueAtTime(0.0001, at + Math.max(dur, a + 0.02)); return at + Math.max(dur, a + 0.02) + 0.03; }
      var e = at + Math.max(a, dur), r = o.r || 0.1; p.setValueAtTime(pk, e); p.linearRampToValueAtTime(0, e + r); return e + r + 0.03;
    }
    function route(g, o) {
      var s = g; if (o.pan && ctx.createStereoPanner) { s = ctx.createStereoPanner(); s.pan.value = o.pan; g.connect(s); }
      if (o.dry !== 0) s.connect(bus); if (o.send) { var q = ctx.createGain(); q.gain.value = o.send; s.connect(q); q.connect(rev); }
    }
    function tone(at, f, dur, o) {
      var s = ctx.createOscillator(), g = ctx.createGain(), e = env(g, at, dur, o), last = s; s.type = o.type || 'sine'; s.frequency.setValueAtTime(f, at); if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, at + dur); if (o.det) s.detune.value = o.det;
      if (o.lp) { var l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.setValueAtTime(o.lp, at); if (o.lpTo) l.frequency.exponentialRampToValueAtTime(o.lpTo, at + dur); s.connect(l); last = l; }
      last.connect(g); route(g, o); s.start(at); s.stop(e);
    }
    function noise(at, dur, o) {
      var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), e = env(g, at, dur, o); s.buffer = nb; s.loop = true; f.type = o.type || 'lowpass'; f.Q.value = o.q || 0.7; f.frequency.setValueAtTime(o.f0, at); if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, at + dur);
      s.connect(f); f.connect(g); route(g, o); s.start(at, rr() * 2.5); s.stop(e);
    }
    function celesta(at, m, g, pan, dur) { var f = hz(m); dur = dur || 3; tone(at, f, dur, { g: g, decay: 1, send: 0.8, pan: pan }); tone(at, f * 2, dur * 0.5, { g: g * 0.28, decay: 1, send: 0.6, pan: pan }); if (light) return; tone(at, f * 4, dur * 0.18, { g: g * 0.14, decay: 1, send: 0.4, pan: pan }); tone(at, f * 6.8, 0.12, { g: g * 0.06, decay: 1, pan: pan }); }
    function harp(at, m, g, pan) { var f = hz(m); tone(at, f, 1.9, { type: 'triangle', g: g, decay: 1, a: 0.004, send: 0.5, pan: pan, lp: Math.min(7000, f * 4) }); if (!light) tone(at, f * 2.003, 0.7, { g: g * 0.22, decay: 1, send: 0.4, pan: pan }); }
    // 현 · 합창: 성부마다 필터를 두지 않고 좌우 한 벌씩 함께 쓴다 (휴대폰에서도 끊기지 않게)
    function section(at, notes, dur, g, a, det, sides) {
      var stop = 0; notes.forEach(function (m, k) { [-1, 1].forEach(function (sd) { var s = ctx.createOscillator(), v = ctx.createGain(); s.type = 'sawtooth'; s.frequency.value = hz(m); s.detune.value = sd * det + k; stop = env(v, at, dur, { g: g / (1 + k * 0.12), a: a, r: 0.8 }); s.connect(v); v.connect(sides[sd < 0 ? 0 : 1]); s.start(at); s.stop(stop); }); });
    }
    function strings(at, notes, dur, g, bright, a) {
      section(at, notes, dur, g, a || 0.7, 6.5, [-0.4, 0.4].map(function (pan) { var l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = bright * 0.9; route(l, { send: 0.45, pan: pan }); return l; }));
    }
    function choir(at, notes, dur, g, a) {       // '아' 모음: 톱니파를 세 포먼트로 거른다
      section(at, notes, dur, g, a || 1, 9.5, [-0.35, 0.35].map(function (pan) { var into = ctx.createGain(), sum = ctx.createGain(); [[720, 1, 5], [1150, 0.6, 7], [2700, 0.22, 9]].forEach(function (F) { var b = ctx.createBiquadFilter(), v = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = F[0]; b.Q.value = F[2]; v.gain.value = F[1]; into.connect(b); b.connect(v); v.connect(sum); }); route(sum, { send: 0.9, pan: pan }); return into; }));
    }
    function bass(at, m, dur, g) { tone(at, hz(m), dur, { g: g * 0.42, a: 0.12, r: 0.35 }); tone(at, hz(m + 12), dur, { type: 'triangle', g: g * 0.36, a: 0.15, r: 0.35, lp: 400 }); }
    function boom(at, g, dur) { tone(at, 74, dur, { to: 29, g: g, decay: 1, send: 0.25 }); noise(at, dur * 0.5, { g: g * 0.4, f0: 1800, f1: 90, decay: 1, send: 0.4 }); }
    function air(at, dur, g, f0, f1, a) { noise(at, dur, { type: 'bandpass', g: g, f0: f0, f1: f1, q: 0.9, a: a, r: 0.35, send: 0.5 }); }
    function sparkle(at, dur, cnt, g, up) { var P = [86, 88, 90, 93, 95, 98, 100, 102, 105]; for (var k = 0; k < cnt; k++) { var u = k / cnt, m = up ? P[Math.min(8, Math.floor(u * 7 + rr() * 2))] : P[Math.floor(rr() * 9)]; tone(at + dur * u + rr() * 0.06, hz(m), 0.9, { g: g * (0.5 + 0.5 * rr()), decay: 1, send: 1, pan: rr() * 1.6 - 0.8 }); } }

    var ev = []; function E(t, fn) { ev.push([t, fn]); }
    function bar(b) { return B0 + b * BAR; }
    E(0, function (at) {       // 전체 크기: 서서히 들어오고, 77.9 에 숨을 멈췄다가, 끝에서 사라진다
      var p = bus.gain; p.setValueAtTime(0, at); p.linearRampToValueAtTime(1, at + 1.5); p.setValueAtTime(1, at + 77.75); p.linearRampToValueAtTime(0.05, at + 78.05); p.setValueAtTime(0.05, at + 78.54); p.linearRampToValueAtTime(1, at + 78.58); p.setValueAtTime(1, at + 97.6); p.linearRampToValueAtTime(0, at + END - 0.1);
    });
    // 01 고요한 정원
    E(0, function (at) { noise(at, 38, { type: 'bandpass', g: 0.022, f0: 420, f1: 700, q: 0.5, a: 4, r: 6, pan: -0.3 }); noise(at, 98, { type: 'highpass', g: 0.0035, f0: 6000, a: 5, r: 1.5, pan: 0.3 }); });
    E(1, function (at) { bass(at, 38, 16.5, 0.07); strings(at, [50, 57, 64], 8.5, 0.010, 700, 4); air(at, 3.2, 0.03, 300, 1500, 2.6); });
    E(3.4, function (at) { celesta(at, 98, 0.018, 0.2, 5); });
    [[5, 78], [5.8, 81], [6.6, 83], [7.6, 85], [13, 81], [13.8, 83], [14.6, 88], [15.8, 85]].forEach(function (n, k) { E(n[0], function (at) { celesta(at, n[1], 0.045, k % 2 ? 0.25 : -0.25, 4); }); });
    E(9.5, function (at) { strings(at, [50, 55, 59, 66], 8.6, 0.011, 850, 3); });
    // 02 첫 개화
    E(18.5, function (at) { boom(at, 0.12, 2); tone(at, 55, 6, { g: 0.05, a: 2.5, r: 0.6, type: 'triangle', to: 73.4 }); strings(at, [50, 57, 61, 66], 5.6, 0.010, 900, 2.5); air(at, 5.6, 0.022, 250, 2400, 5); });
    [74, 78, 81, 85, 86, 90, 93].forEach(function (m, k) { E(20.4 + k * 0.52, function (at) { tone(at, hz(m), 1.8, { g: 0.012, decay: 1, send: 1, pan: k * 0.2 - 0.6 }); }); });
    E(31.33, function (at) { sparkle(at, 4, 22, 0.012); air(at, 3.5, 0.03, 400, 3200, 1.2); });
    // 화음과 하프 (0번째 마디 = 24.33초)
    BARS.forEach(function (name, b) {
      if (!name) return; var c = CH[name], big = b >= 24, build = b >= 9 && b < 14, forge = b >= 14 && b < 23;
      E(bar(b), function (at) {
        var last = b === 31, dur = last ? 3.2 : b === 22 ? 2.1 : BAR - 0.1; bass(at, c[0], dur, big ? 0.15 : build ? 0.10 + (b - 9) * 0.008 : 0.09);
        strings(at, c.slice(1), dur, big ? 0.020 : build ? 0.012 + (b - 9) * 0.0018 : 0.0115, big ? 2300 : build ? 1100 + (b - 9) * 250 : 1100, big ? 0.35 : 0.7);
        if (build || big) choir(at, c.slice(2).map(function (m) { return m + (big ? 12 : 0); }), dur, big ? 0.052 : 0.022 + (b - 9) * 0.007, big ? 0.4 : 1);
        if (b >= 29) { harp(at, c[1] + 12, 0.05, -0.3); harp(at + BEAT, c[3] + 12, 0.045, 0); harp(at + BEAT * 2, c[4] + 12, 0.045, 0.3); return; }
        var N = [c[1], c[2], c[3], c[4], c[3], c[2]]; for (var k = 0; k < 6; k++) harp(at + k * BEAT, N[k] + 12, (big ? 0.05 : forge ? 0.026 : 0.040) * (k ? 0.8 : 1), (k - 2.5) * 0.2);
        if (big) for (k = 0; k < 6; k++) harp(at + (k + 0.5) * BEAT, N[k] + 24, 0.022, (2.5 - k) * 0.25);
      });
    });
    [[0, 85], [2, 86], [3, 90], [6, 88], [9, 85], [12, 83], [15, 81], [18, 83], [21, 86], [24, 88], [27, 85], [30, 81], [33, 85]].forEach(function (n) { E(bar(0) + n[0] * BEAT, function (at) { celesta(at, n[1], 0.036, 0.15); }); });
    // 03 천상의 의식
    [[39.5, 62, -0.4], [40.6, 57, 0.4], [43, 66, 0]].forEach(function (r, k) { E(r[0], function (at) { [1, 2.41, 3.9].forEach(function (p, j) { tone(at, hz(r[1]) * p, 4 / (1 + j * 0.5), { g: 0.045 / (1 + j * 1.6), a: 0.25, decay: 1, send: 1, pan: r[2] }); }); air(at, 2.4, 0.028, 500, 2600, 1.6); if (k < 2) boom(at, 0.08, 1.5); }); });
    E(44.5, function (at) { air(at, 11.4, 0.05, 300, 4200, 11); tone(at, 73.4, 11.4, { type: 'sawtooth', to: 146.8, g: 0.03, a: 10, r: 0.08, lp: 200, lpTo: 1500, send: 0.3 }); });
    for (var s = 0; s < 16; s++) (function (s) { E(44.5 + s * 0.28, function (at) { tone(at, hz([78, 81, 85, 88, 90, 93][s % 6]), 2.2, { g: 0.013, decay: 1, send: 1, pan: s % 2 ? 0.7 : -0.7 }); }); })(s);
    [[47.66, 78], [49.99, 81], [52.33, 83], [53.5, 85], [54.67, 90]].forEach(function (n) { E(n[0], function (at) { celesta(at, n[1], 0.042, 0, 3.5); }); });
    // 04 검의 재구성
    E(56, function (at) { boom(at, 0.3, 2.2); celesta(at, 102, 0.03, 0, 3); noise(at, 0.8, { type: 'highpass', g: 0.03, f0: 3500, decay: 1, send: 0.8 }); });
    var up = [59, 62, 66, 69, 71, 74, 76, 78, 81, 83, 86, 88, 90, 93, 95, 98];
    up.forEach(function (m, k) { E(57 + k * 0.36, function (at) { celesta(at, m + 12, 0.022, (k % 4 - 1.5) * 0.3, 1.8); noise(at, 0.05, { type: 'highpass', g: 0.012, f0: 7000, decay: 1, send: 0.7 }); }); });
    E(57, function (at) { air(at, 5.5, 0.03, 600, 5200, 5); });
    E(62.6, function (at) { celesta(at, 102, 0.045, 0, 4); boom(at, 0.12, 1.6); sparkle(at + 0.1, 1.2, 8, 0.012, true); });
    E(63.4, function (at) { for (var k = 0; k < 11; k++) harp(at + k * 0.15, [74, 76, 78, 81, 83, 86][k % 6] + (k > 5 ? 12 : 0), 0.022, k * 0.12 - 0.6); });
    [78, 81, 83, 85, 90].forEach(function (m, k) { E(65.2 + k * 0.45, function (at) { celesta(at, m, 0.05, k * 0.25 - 0.5, 3.5); tone(at, hz(m - 24), 0.5, { g: 0.07, decay: 1, send: 0.3 }); noise(at, 0.06, { type: 'bandpass', g: 0.05, f0: 3800, q: 3, decay: 1, send: 0.5 }); }); });
    E(69.2, function (at) { [1, 2.76, 5.4].forEach(function (p, j) { tone(at, hz(69) * p, 3.4 / (1 + j), { g: 0.04 / (1 + j * 1.5), decay: 1, a: 0.05, send: 1, pan: j % 2 ? 0.6 : -0.6 }); }); noise(at, 1.1, { type: 'bandpass', g: 0.06, f0: 1200, f1: 6500, q: 2, a: 0.7, r: 0.3, send: 0.7 }); });
    for (var L = 0; L < 5; L++) (function (L) { E(70.6 + L * 0.75, function (at) { [0, 1, 2, 3].forEach(function (k) { harp(at + k * 0.09, [66, 69, 71, 74, 78, 81, 83, 86][L + k], 0.024, k * 0.25 - 0.4); }); air(at, 0.7, 0.022, 700, 2600, 0.3); celesta(at, [78, 81, 83, 86, 90][L], 0.035, 0.3 - L * 0.15, 2.6); }); })(L);
    for (var h = 0, ht = 75.6, gap = 0.62; ht < 77.7; h++, ht += gap, gap *= 0.86) (function (ht, h) { E(ht, function (at) { tone(at, 58, 0.3, { to: 36, g: 0.20 + h * 0.03, decay: 1 }); tone(at + 0.12, 52, 0.22, { to: 34, g: 0.11, decay: 1 }); }); })(ht, h);
    E(75.6, function (at) { tone(at, 146.8, 2.2, { to: 587.3, type: 'triangle', g: 0.045, a: 2, r: 0.1, send: 0.6 }); air(at, 2.2, 0.06, 400, 6500, 2.1); choir(at, [57, 62, 64], 2.1, 0.03, 1.9); });
    // 05 각성
    E(78.6, function (at) { boom(at, 0.55, 3.6); noise(at, 2.2, { type: 'highpass', g: 0.05, f0: 3000, decay: 1, send: 0.9 }); strings(at, [50, 57, 62, 66, 74], 1.6, 0.018, 2200, 0.05); choir(at, [69, 74, 78, 81], 1.6, 0.05, 0.08); bass(at, 26, 1.6, 0.17); celesta(at, 102, 0.05, 0, 5); air(at + 0.05, 2.6, 0.05, 5000, 300, 0.1); });
    E(80, function (at) { sparkle(at, 4.5, 30, 0.013, true); });
    THEME.forEach(function (n) { E(bar(n[0]) + n[1] * BEAT, function (at) { var d = n[3] * BEAT; celesta(at, n[2] + 12, 0.030, 0.1, 2.6); if (n[0] < 31) strings(at, [n[2]], d, 0.034, 3200, 0.09); tone(at, hz(n[2]), d, { type: 'triangle', g: 0.030, a: 0.07, r: 0.3, send: 0.7 }); }); });
    E(85, function (at) { boom(at, 0.22, 2.4); }); E(92, function (at) { boom(at, 0.16, 2.6); });
    E(93.2, function (at) { [86, 90, 93, 98].forEach(function (m, k) { celesta(at + k * 0.11, m, 0.030, k * 0.3 - 0.45, 4.5); }); });
    E(97.3, function (at) { celesta(at, 90, 0.03, 0, 2.6); });

    ev.sort(function (a, b) { return a[0] - b[0]; }); var next = 0;
    function pump() { var now = ctx.currentTime - t0; while (next < ev.length && ev[next][0] < now + ahead) { var e = ev[next++]; try { e[1](t0 + e[0]); } catch (err) { console.error('[lunaria audio]', e[0], err); } } if (next >= ev.length) { clearInterval(self.timer); self.timer = 0; } }
    pump(); if (!ctxO) this.timer = setInterval(pump, 250); else for (i = 2; i < END; i += 2) ctx.suspend(i).then(function () { pump(); ctx.resume(); }); return ev.length;
  };
  // 영상판에 넣을 소리: 같은 악보를 48 kHz 스테레오로 한 번에 그린다
  LunariaAudio.renderOffline = function (rate) { var C = global.OfflineAudioContext || global.webkitOfflineAudioContext, c = new C(2, END * (rate || 48000), rate || 48000); new LunariaAudio().start(2.5, c); return c.startRendering(); };
  global.LunariaAudio = LunariaAudio;
})(window);
