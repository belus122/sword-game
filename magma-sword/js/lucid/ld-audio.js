/*
 * ld-audio.js — 소리 (전부 합성: 외부 파일 없음). 악보 = [시각, 함수] 목록이고, 재생 중 조금씩 앞당겨 예약한다.
 * ------------------------------------------------------------------
 *   new LD.Audio().prepare() → start() / stop().  start(ahead, ctx): 검사용으로 OfflineAudioContext 와 큰 ahead 를 줄 수 있다.
 *   챕터별 악보는 아래 score() 안에 시간 순서로 적혀 있다. 발소리는 LD.steps, 수정의 종소리는 LD.CRYSTAL_T 를 그대로 쓴다.
 *   정적: 28.0~28.5 (글자가 사라진 뒤) · 260.4~262 (검에 손이 닿는 순간) · 285 (폭발 뒤) 에는 잔향까지 끊는다.
 */
(function (global) {
  'use strict';
  var IL = global.IL, LD = global.LD, T = LD.T;
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  LD.Audio = function () { this.ctx = null; this.timer = 0; this.bus = null; };
  LD.Audio.prototype.prepare = function () {
    if (!this.ctx) { var AC = global.AudioContext || global.webkitAudioContext; if (!AC) return Promise.reject(new Error('no audio')); this.ctx = new AC(); }
    return this.ctx.state === 'suspended' ? this.ctx.resume() : Promise.resolve();
  };
  LD.Audio.prototype.stop = function () {
    clearInterval(this.timer); this.timer = 0;
    if (this.out) { var o = this.out, c = this.ctx; try { o.gain.cancelScheduledValues(c.currentTime); o.gain.setTargetAtTime(0, c.currentTime, 0.02); } catch (e) {} setTimeout(function () { try { o.disconnect(); } catch (e2) {} }, 200); this.out = null; }
  };
  LD.Audio.prototype.start = function (ahead, ctxO, from, to) {      // from ~ to: 검사할 때 악보의 일부 구간만 렌더한다
    var ctx = ctxO || this.ctx, self = this; if (!ctx) return;
    ahead = ahead || 1.5; from = from || 0; to = to || 1e9;
    var out = ctx.createGain(), bus = ctx.createGain(), lim = ctx.createDynamicsCompressor(), rev = ctx.createConvolver(), revG = ctx.createGain(), i, ch;
    out.gain.value = 0.6; lim.threshold.value = -9; lim.ratio.value = 18; lim.attack.value = 0.003; lim.release.value = 0.2; lim.knee.value = 4;
    var ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 3.4), ctx.sampleRate), rr = IL.rng(99);
    for (ch = 0; ch < 2; ch++) { var d = ir.getChannelData(ch); for (i = 0; i < d.length; i++) d[i] = (rr() * 2 - 1) * Math.pow(1 - i / d.length, 2.6); }
    rev.buffer = ir; revG.gain.value = 0.55; rev.connect(revG); revG.connect(bus); bus.connect(lim); lim.connect(out); out.connect(ctx.destination);
    var nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0); for (i = 0; i < nd.length; i++) nd[i] = rr() * 2 - 1;
    if (!ctxO) this.out = out;
    var t0 = ctx.currentTime + 0.08 - from, r = IL.rng(2424);

    // ---- 악기 ----
    function tone(at, f, dur, o) {
      if (f > 9000) return;                       // 들리지 않는 높은 배음은 만들지 않는다
      o = o || {}; var osc = ctx.createOscillator(), g = ctx.createGain(), a = o.a || 0.01, rl = o.r || 0.08, pk = o.g || 0.05, src = osc;
      osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(f, at); if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, at + dur); if (o.det) osc.detune.value = o.det;
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(pk, at + a);
      if (o.decay) g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(dur, a + 0.02)); else { g.gain.setValueAtTime(pk, at + Math.max(a, dur)); g.gain.linearRampToValueAtTime(0, at + Math.max(a, dur) + rl); }
      if (o.lp) { var fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(o.lp, at); if (o.lpTo) fl.frequency.exponentialRampToValueAtTime(o.lpTo, at + dur); osc.connect(fl); src = fl; }
      if (o.trem) { var tg = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = o.trem; lg.gain.value = 0.45; tg.gain.value = 0.55; lfo.connect(lg); lg.connect(tg.gain); src.connect(tg); src = tg; lfo.start(at); lfo.stop(at + dur + rl + 0.1); }
      src.connect(g); g.connect(bus); if (o.send) { var s = ctx.createGain(); s.gain.value = o.send; g.connect(s); s.connect(rev); }
      osc.start(at); osc.stop(at + Math.max(a, dur) + rl + 0.05);
    }
    function noise(at, dur, o) {
      o = o || {}; var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), a = o.a || 0.01, rl = o.r || 0.05, pk = o.g || 0.05;
      s.buffer = nb; s.loop = true; f.type = o.type || 'lowpass'; f.frequency.setValueAtTime(o.f0 || 1000, at); if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, at + dur); f.Q.value = o.q || 0.7;
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(pk * (o.g0 === undefined ? 1 : o.g0), at + a);
      if (o.decay) g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(dur, a + 0.02)); else { g.gain.linearRampToValueAtTime(pk, at + Math.max(a, dur)); g.gain.linearRampToValueAtTime(0, at + Math.max(a, dur) + rl); }
      s.connect(f); f.connect(g); g.connect(bus); if (o.send) { var sd = ctx.createGain(); sd.gain.value = o.send; g.connect(sd); sd.connect(rev); }
      s.start(at, r() * 1.5); s.stop(at + Math.max(a, dur) + rl + 0.05);
    }
    function bell(at, m, g, dur, send) { var f = hz(m); tone(at, f, dur || 2.2, { g: g, decay: 1, send: send === undefined ? 0.8 : send }); tone(at, f * 2.76, (dur || 2.2) * 0.45, { g: g * 0.22, decay: 1, send: 0.5 }); tone(at, f * 5.4, (dur || 2.2) * 0.2, { g: g * 0.08, decay: 1 }); }
    function piano(at, m, g) { var f = hz(m); tone(at, f, 2.6, { g: g, decay: 1, send: 0.7, type: 'triangle' }); tone(at, f * 2, 1.2, { g: g * 0.3, decay: 1, send: 0.4 }); tone(at, f * 0.5, 1.8, { g: g * 0.25, decay: 1 }); }
    function pad(at, notes, dur, o) { o = o || {}; notes.forEach(function (m) { tone(at, hz(m), dur, { type: 'sawtooth', g: (o.g || 0.03) / Math.sqrt(notes.length) * 1.6, a: o.a || 1.5, r: o.r || 1.5, lp: o.lp || 1100, lpTo: o.lpTo, det: -7, send: o.send === undefined ? 0.5 : o.send, trem: o.trem }); tone(at, hz(m), dur, { type: 'sawtooth', g: (o.g || 0.03) / Math.sqrt(notes.length) * 1.6, a: o.a || 1.5, r: o.r || 1.5, lp: o.lp || 1100, lpTo: o.lpTo, det: 8, trem: o.trem }); }); }
    function kick(at, g, deep) { tone(at, deep ? 90 : 130, deep ? 0.6 : 0.26, { to: deep ? 30 : 42, g: g, decay: 1 }); noise(at, 0.03, { g: g * 0.3, type: 'highpass', f0: 2000, decay: 1 }); }
    function boom(at, g, dur) { tone(at, 62, dur, { to: 26, g: g, decay: 1, send: 0.3 }); noise(at, dur * 0.7, { g: g * 0.5, f0: 3500, f1: 120, decay: 1, send: 0.4 }); }
    function step(at, run, lucid) { noise(at, 0.07, { g: lucid ? 0.022 : 0.03 + 0.02 * run, f0: lucid ? 900 : 420 + 300 * run, decay: 1, send: lucid ? 0.9 : 0.25 }); tone(at, 85, 0.08, { to: 50, g: 0.02 + 0.02 * run, decay: 1 }); }
    function blip(at) { tone(at, 200 + r() * 2400, 0.03 + r() * 0.06, { type: 'square', g: 0.03, r: 0.005 }); if (r() > 0.5) noise(at, 0.04, { g: 0.04, type: 'highpass', f0: 3000, r: 0.005 }); }
    function mute(at, a, b) { if (at + a - 0.02 < ctx.currentTime) return; bus.gain.setValueAtTime(1, at + a - 0.02); bus.gain.linearRampToValueAtTime(0, at + a); bus.gain.setValueAtTime(0, at + b - 0.02); bus.gain.linearRampToValueAtTime(1, at + b); }

    // ---- 악보 ----
    var ev = [], k, t, n;
    function E(tt, fn) { if (tt === 0 || (tt >= from && tt < to)) ev.push([tt, fn]); }
    function seq(tA, tB, stepS, fn) { for (var x = tA, c = 0; x < tB - 1e-6; x += stepS, c++) (function (x, c) { E(x, function (at) { fn(at, c, x); }); })(x, c); }
    E(0, function (at) { mute(at, 28.0, 28.5); mute(at, T.touch + 0.25, T.burst - 0.02); mute(at, T.after - 0.02, T.after + 0.3); mute(at, 299.98, 400); });
    // 01 INTRODUCTION — 낮게 깔린 화음과 드문 피아노. "잠깐." 에서 끊겼다가, 같은 가락이 한 번 더 들린다 (기시감)
    E(0.3, function (at) { pad(at, [50, 53, 57, 64], 14.9, { g: 0.045, a: 4, r: 0.06, lp: 800 }); });
    [[0.6, 74], [2.5, 69], [5.4, 77], [6.3, 81], [7.7, 76], [10.4, 76], [11.4, 79], [12.7, 74]].forEach(function (p) { E(p[0], function (at) { piano(at, p[1], 0.07); }); });
    E(15.3, function (at) { tone(at, hz(38), 0.5, { g: 0.12, decay: 1 }); tone(at + 0.3, hz(93), 1.6, { g: 0.008, a: 0.4, r: 0.4 }); });
    E(17.3, function (at) { pad(at, [50, 53, 57, 64], 10.7, { g: 0.045, a: 1.5, r: 0.04, lp: 800 }); });
    [[17.3, 77], [18.2, 81], [19.6, 76]].forEach(function (p) { E(p[0], function (at) { piano(at, p[1] + 0.12, 0.07); piano(at + 0.33, p[1] + 0.12, 0.025); }); });
    [[22.4, 62], [22.4, 69], [24.5, 72], [26.0, 69]].forEach(function (p) { E(p[0], function (at) { piano(at, p[1], 0.07); }); });
    E(22.4, function (at) { tone(at, hz(38), 5.5, { g: 0.07, a: 0.3, r: 0.05 }); });
    E(28.5, function (at) { noise(at, 1.5, { g: 0.05, g0: 0.05, type: 'highpass', f0: 800, f1: 6000, a: 1.2, r: 0.4, send: 0.5 }); pad(at, [50, 57, 66, 69, 74], 2.6, { g: 0.06, a: 1.4, r: 1.2, lp: 500, lpTo: 2600 }); });
    // 02 EXPLORATION
    LD.steps.forEach(function (s) { E(s.t, function (at) { step(at, s.run, s.lucid); }); });
    E(30, function (at) { pad(at, [50, 57, 64, 65], 3.6, { g: 0.04, lp: 1200 }); bell(at, 86, 0.04); }); E(33.5, function (at) { pad(at, [46, 53, 57, 62], 3.4, { g: 0.04, lp: 1200, r: 0.1 }); });
    seq(30.8, 37, 0.9, function (at, c) { if (c % 3 !== 2) bell(at, [74, 77, 81, 84, 86][Math.floor(r() * 5)], 0.03); });
    [37.15, 38.0, 41.7].forEach(function (x) { for (var j = 0; j < 6; j++) E(x + j * 0.04, blip); });
    seq(39.3, 40.9, 0.055, function (at) { if (r() > 0.35) blip(at); });
    E(37, function (at) { pad(at, [50, 57, 64, 65], 2.3, { g: 0.04, lp: 1000, r: 0.02 }); }); E(39.45, function (at) { tone(at, 55, 1.5, { g: 0.05, type: 'square', lp: 200, r: 0.05 }); }); E(41, function (at) { pad(at, [50, 57, 64, 65], 1.9, { g: 0.04, lp: 1000, a: 0.3 }); });
    E(43, function (at) { boom(at, 0.3, 2.2); pad(at, [38, 45, 50, 53, 57], 6.8, { g: 0.07, a: 2.5, r: 0.2, lp: 500, lpTo: 1300 }); }); E(45.5, function (at) { bell(at, 81, 0.04, 4); }); E(47.5, function (at) { bell(at, 84, 0.04, 4); pad(at, [57, 62, 69], 2.3, { g: 0.03, a: 1.2, r: 0.2, lp: 1600 }); });
    E(50, function (at) { boom(at, 0.5, 2.6); tone(at, hz(26), 10, { type: 'sawtooth', g: 0.09, a: 0.2, r: 0.3, lp: 170 }); tone(at, hz(38), 10, { type: 'square', g: 0.03, a: 0.2, r: 0.3, lp: 240 }); }); E(52, function (at) { tone(at, hz(32), 8, { type: 'sawtooth', g: 0.05, a: 1, r: 0.3, lp: 200 }); });
    for (t = 50.5, k = 0.55; t < 56; t += k, k = Math.max(0.27, k * 0.93)) (function (x) { E(x, function (at) { kick(at, 0.22, r() > 0.6); }); })(t);
    seq(50.4, 58, 0.11, function (at) { if (r() > 0.6) noise(at, 0.02 + r() * 0.03, { g: 0.012 + r() * 0.02, type: 'highpass', f0: 2500 + r() * 3000, decay: 1 }); });
    seq(56, 60, 0.176, function (at, c) { kick(at, 0.16 + 0.1 * (c % 4 === 0)); }); E(56, function (at) { noise(at, 4, { g: 0.1, g0: 0.05, type: 'bandpass', f0: 300, f1: 5000, a: 3.6, r: 0.05, q: 1.2 }); tone(at, 110, 4, { to: 440, g: 0.03, type: 'sawtooth', lp: 900, a: 2, r: 0.05 }); });
    // 03 DISTORTION — 달리는 박자 (160 BPM), 공간이 돌 때마다 낮은 울림
    function drive(tA, tB, root) {
      var bt = 0.375, arp = [0, 3, 7, 12, 7, 3, 0, 7];
      seq(tA, tB, bt, function (at, c) { kick(at, 0.24); tone(at + bt / 2, hz(root - 24), 0.14, { type: 'sawtooth', g: 0.06, lp: 320, r: 0.03 }); tone(at, hz(root - 24), 0.14, { type: 'sawtooth', g: 0.07, lp: 320, r: 0.03 }); noise(at + bt / 2, 0.03, { g: 0.02, type: 'highpass', f0: 7000, decay: 1 }); if (c % 16 === 0) pad(at, [root - 12, root - 5, root + 3], 2.6, { g: 0.045, a: 0.05, r: 0.4, lp: 1500 }); });
      seq(tA, tB, bt / 4, function (at, c) { tone(at, hz(root + arp[c % 8] + (c % 32 > 23 ? 12 : 0)), 0.09, { type: 'triangle', g: 0.028, r: 0.04, send: 0.3 }); });
    }
    E(60, function (at) { boom(at, 0.35, 1.5); }); drive(60, 72, 62); drive(72, 85, 64);
    LD.BEATS.forEach(function (x) { E(x, function (at) { noise(at, 0.85, { g: 0.09, g0: 0.2, type: 'bandpass', f0: 300, f1: 3600, a: 0.5, r: 0.3, q: 1.5, send: 0.4 }); tone(at, hz(28), 0.9, { type: 'sawtooth', g: 0.12, lp: 260, a: 0.03, r: 0.3 }); }); });
    E(85, function (at) { boom(at, 0.3, 2); noise(at, 13, { g: 0.03, type: 'bandpass', f0: 380, f1: 520, q: 0.8, a: 3, r: 0.3, send: 0.3 }); });
    E(90, function (at) { tone(at, hz(81), 8, { g: 0.018, a: 4, r: 0.4, send: 0.9 }); pad(at, [53, 57, 60, 64], 7.9, { g: 0.045, a: 5, r: 0.2, lp: 500, lpTo: 1500 }); });
    E(98, function (at) { noise(at, 2.2, { g: 0.14, f0: 140, a: 0.3, r: 0.4 }); noise(at + 0.15, 0.35, { g: 0.12, type: 'highpass', f0: 1800, decay: 1, send: 0.5 }); boom(at + 0.2, 0.3, 1.6); });
    [99.15, 99.4, 99.75].forEach(function (x) { E(x, function (at) { kick(at, 0.25, true); noise(at, 0.2, { g: 0.07, f0: 900, decay: 1 }); }); });
    E(99.2, function (at) { noise(at, 10.2, { g: 0.13, g0: 0.12, type: 'bandpass', f0: 300, f1: 2600, q: 0.9, a: 9.8, r: 0.3 }); tone(at, 880, 10, { to: 110, g: 0.03, a: 0.5, r: 0.3, send: 0.6 }); tone(at, 1320, 10, { to: 165, g: 0.02, a: 0.5, r: 0.3, send: 0.6 }); });
    for (t = 100, k = 0.5; t < 109.4; t += k, k = Math.max(0.09, k * 0.9)) (function (x, m) { E(x, function (at) { bell(at, m, 0.03, 1.2); }); })(t, 93 - Math.floor((t - 100) * 3.4));
    E(108.6, function (at) { noise(at, 1.4, { g: 0.2, g0: 0.1, type: 'highpass', f0: 500, f1: 7000, a: 1.3, r: 0.05 }); });
    // 04 LUCIDITY — 고요하고 넓다
    E(110, function (at) { boom(at, 0.3, 3); [74, 78, 81, 86, 90].forEach(function (m, j) { bell(at + j * 0.07, m, 0.045, 5); }); });
    var CH = [[50, 57, 66, 68, 73], [47, 54, 62, 69, 73], [43, 50, 59, 66, 69], [45, 52, 61, 66, 71]], PENT = [74, 76, 78, 81, 83, 86, 88, 90, 93];
    seq(110.4, 159, 6.2, function (at, c) { pad(at, CH[c % 4], 6.0, { g: 0.05, a: 2.2, r: 2.4, lp: 1400 }); tone(at, hz(CH[c % 4][0] - 12), 6, { g: 0.05, a: 1.5, r: 1.5 }); });
    seq(111, 159, 0.78, function (at) { if (r() > 0.42) bell(at + r() * 0.3, PENT[Math.floor(r() * PENT.length)], 0.018 + r() * 0.02, 3.5); });
    E(152, function (at) { noise(at, 8, { g: 0.07, g0: 0.03, type: 'bandpass', f0: 200, f1: 2400, q: 2, a: 7.6, r: 0.1 }); tone(at, hz(57), 8, { to: hz(69), g: 0.03, type: 'sawtooth', lp: 700, lpTo: 2400, a: 4, r: 0.1 }); });
    // 05 THE GUARDIAN
    E(160, function (at) { boom(at, 0.4, 4); [26, 33, 38].forEach(function (m) { tone(at, hz(m), 15, { type: 'sawtooth', g: 0.07, a: 3, r: 0.6, lp: 110, lpTo: 600 }); }); pad(at, [50, 57, 64], 14.5, { g: 0.04, a: 6, r: 0.5, lp: 900 }); });
    LD.CRYSTAL_T.forEach(function (x, j) { E(x, function (at) { bell(at, 62 + [0, 2, 4, 7, 9][j % 5] + 12 * Math.floor(j / 5) * 0.5 | 0, 0.05, 3); }); });
    seq(175, 190, 3.75, function (at, c) { pad(at, [[47, 54, 62, 66], [43, 50, 59, 62], [45, 52, 61, 64], [50, 57, 62, 66]][c], 3.7, { g: 0.04 + 0.012 * c, a: 1, r: 0.8, lp: 900 + 300 * c }); tone(at, hz([35, 31, 33, 38][c]), 3.7, { g: 0.07, a: 0.5, r: 0.5 }); });
    E(181, function (at) { noise(at, 7.5, { g: 0.03, g0: 0.2, type: 'highpass', f0: 2000, f1: 8000, a: 6, r: 0.5, send: 0.7 }); });
    seq(190, 210, 5, function (at, c) { pad(at, c === 3 ? [50, 57, 62, 67, 76] : [50, 57, 66, 69, 76], 5, { g: 0.055 + 0.01 * c, a: 1.5, r: 1.2, lp: 1500 + 300 * c }); tone(at, hz(38), 5, { g: 0.08, a: 0.5, r: 0.5 }); });
    seq(190.5, 209.5, 2.2, function (at, c) { kick(at, 0.1 + 0.012 * c, true); kick(at + 0.3, 0.07 + 0.01 * c, true); });
    seq(191, 209, 0.55, function (at, c) { if (c % 4 !== 3) bell(at, PENT[(c * 2) % PENT.length], 0.022, 2.4); });
    // 06 THE RELIC
    E(210, function (at) { noise(at, 9, { g: 0.06, f0: 260, f1: 70, a: 0.8, r: 2 }); tone(at, hz(57), 6, { to: hz(50), g: 0.04, type: 'sawtooth', lp: 500, a: 0.5, r: 2 }); tone(at + 4, hz(38), 9, { g: 0.06, a: 2, r: 1 }); });
    E(222, function (at) { tone(at, hz(81), 12, { g: 0.02, a: 3, r: 1.5, send: 0.9 }); tone(at, hz(88), 12, { g: 0.012, a: 4, r: 1.5, send: 0.9 }); tone(at, hz(38), 12.5, { g: 0.07, a: 2, r: 0.5 }); }); E(228.5, function (at) { bell(at, 81, 0.035, 5); });
    seq(235, 255, 1.25, function (at, c) { bell(at, [74, 76, 78, 81, 83, 86, 88, 90][c % 8] + (c >= 8 ? 12 : 0) - (c >= 8 ? 12 : 0) * (c % 2), 0.05, 3); });
    seq(235, 255, 5, function (at, c) { pad(at, [[47, 54, 62, 66], [43, 50, 59, 66], [45, 50, 57, 66], [45, 52, 61, 64]][c], 5, { g: 0.04 + 0.012 * c, a: 1.5, r: 1, lp: 900 + 350 * c }); tone(at, hz([35, 31, 38, 33][c]), 5, { g: 0.075, a: 0.5, r: 0.5 }); });
    for (t = 236, k = 1.6; t < 255; t += k, k = Math.max(1.1, k * 0.97)) (function (x) { E(x, function (at) { kick(at, 0.12, true); kick(at + 0.28, 0.08, true); }); })(t);
    // 07 AWAKENING
    E(255, function (at) { pad(at, [50, 57, 62, 64], 5.6, { g: 0.07, a: 2, r: 0.03, lp: 300, lpTo: 3200, trem: 9 }); noise(at, 5.6, { g: 0.08, g0: 0.02, type: 'bandpass', f0: 400, f1: 4000, q: 1.5, a: 5.4, r: 0.03 }); tone(at, hz(62), 5.6, { to: hz(74), g: 0.03, type: 'sawtooth', lp: 1200, a: 3, r: 0.03 }); });
    for (t = 255.2, k = 0.8; t < T.touch - 0.1; t += k, k = Math.max(0.3, k * 0.9)) (function (x) { E(x, function (at) { kick(at, 0.18, true); }); })(t);
    E(T.touch, function (at) { tone(at, hz(93), 0.22, { g: 0.07, decay: 1 }); });
    E(T.burst, function (at) { boom(at, 0.7, 4); noise(at, 6, { g: 0.1, type: 'highpass', f0: 5000, decay: 1, send: 0.5 }); pad(at, [38, 45, 50, 54, 57, 62, 66, 69, 74], 8, { g: 0.16, a: 0.03, r: 0.5, lp: 5200, lpTo: 1800 }); [86, 90, 93, 98].forEach(function (m, j) { bell(at + j * 0.05, m, 0.06, 6); }); });
    LD.SHOCKS.forEach(function (x, j) { if (j) E(x, function (at) { boom(at, j === 3 ? 0.7 : 0.4, j === 3 ? 3 : 2.2); }); });
    seq(T.burst + 0.2, 282, 0.1, function (at, c) { tone(at, hz([62, 66, 69, 74, 78, 81, 86, 81, 78, 74, 69, 66][c % 12] + (c % 48 > 35 ? 12 : 0)), 0.08, { type: 'triangle', g: 0.026, r: 0.05, send: 0.4 }); if (r() > 0.8) noise(at, 0.03 + r() * 0.05, { g: 0.03, type: 'highpass', f0: 4000 + r() * 4000, decay: 1 }); });
    seq(270, 282, 3, function (at, c) { pad(at, [[38, 50, 57, 62, 66, 69], [37, 49, 57, 61, 64, 69], [35, 47, 54, 59, 62, 66], [31, 43, 50, 55, 59, 62]][c], 3, { g: 0.12, a: 0.05, r: 0.5, lp: 3600 }); boom(at, 0.3, 1.5); });
    seq(270, 282, 0.5, function (at, c) { kick(at, 0.2); if (c % 2) bell(at, 86 + [0, 4, 7, 12][(c >> 1) % 4], 0.035, 2); });
    E(282, function (at) { noise(at, 2.9, { g: 0.2, g0: 0.1, type: 'bandpass', f0: 300, f1: 6000, q: 1, a: 2.8, r: 0.05 }); tone(at, hz(50), 2.9, { to: hz(86), g: 0.05, type: 'sawtooth', lp: 3000, a: 1.5, r: 0.05 }); pad(at, [38, 50, 57, 62, 66, 69, 74, 78], 2.9, { g: 0.14, a: 0.1, r: 0.05, lp: 2000, lpTo: 6000 }); });
    // 08 AFTERIMAGE — 거의 아무 소리도 없다. 처음의 가락이 한 음씩 돌아온다
    E(285.6, function (at) { tone(at, hz(50), 13.6, { g: 0.012, a: 2, r: 0.3 }); noise(at, 13.6, { g: 0.004, f0: 300, a: 2, r: 0.3 }); });
    [[288, 74], [292, 77], [292.6, 81], [296, 76]].forEach(function (p) { E(p[0], function (at) { piano(at, p[1], 0.06); }); });
    E(T.title, function (at) { pad(at, [38, 45, 53], 1.5, { g: 0.05, a: 0.3, r: 0.1, lp: 700 }); });
    E(T.signal, function (at) { noise(at, 0.1, { g: 0.05, type: 'highpass', f0: 3000, r: 0.01 }); tone(at + 0.12, 1000, 0.52, { g: 0.02, r: 0.005 }); });

    ev.sort(function (a, b) { return a[0] - b[0]; });
    var next = 0;
    function pump() { var now = ctx.currentTime - t0; while (next < ev.length && ev[next][0] < now + ahead) { var e = ev[next++]; try { e[1](t0 + e[0]); } catch (err) { console.error('[lucid audio]', e[0], err); } } if (next >= ev.length) { clearInterval(self.timer); self.timer = 0; } }
    pump(); if (!ctxO) this.timer = setInterval(pump, 250);
    return ev.length;
  };
})(window);
