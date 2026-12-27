/* er-audio.js — ERROR BIOME 의 소리 (Web Audio 로 합성). ErrorAudio.start() · stop() · mute(가림 여부) */
(function (global) {
  'use strict';
  var ctx = null, out = null, noise = null, run = null, hush = false;
  function init() {
    if (ctx) return true;
    var AC = global.AudioContext || global.webkitAudioContext; if (!AC) return false;
    ctx = new AC(); out = ctx.createGain(); var cp = ctx.createDynamicsCompressor(); out.connect(cp); cp.connect(ctx.destination);
    var n = ctx.sampleRate * 2, d, i, v = 0, hold = 0; noise = ctx.createBuffer(1, n, ctx.sampleRate); d = noise.getChannelData(0);
    for (i = 0; i < n; i++) { if (hold-- <= 0) { v = Math.round((Math.random() * 2 - 1) * 5) / 5; hold = 4 + Math.random() * 26; } d[i] = v; }      // 표본을 건너뛴 거친 잡음
    return true;
  }
  function gain(v, to) { var g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }
  function crush() { var w = ctx.createWaveShaper(), c = new Float32Array(1024), i; for (i = 0; i < 1024; i++) c[i] = Math.round(Math.tanh((i / 511.5 - 1) * 2.4) * 7) / 7; w.curve = c; return w; }
  function tone(type, f0, f1, at, len, vol, to) {
    var o = ctx.createOscillator(), g = gain(0, to); o.type = type; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(Math.max(12, f1), at + len);
    g.gain.setValueAtTime(vol, at); g.gain.setValueAtTime(vol, at + len * 0.7); g.gain.linearRampToValueAtTime(0, at + len); o.connect(g); o.start(at); o.stop(at + len + 0.02);
  }
  function burst(at, len, vol, freq, to) {
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = gain(vol, to); s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    s.connect(f); f.connect(g); g.gain.setValueAtTime(vol, at); g.gain.linearRampToValueAtTime(0, at + len); s.start(at, Math.random()); s.stop(at + len + 0.02);
  }
  // 알림: 경고음이 점점 빠르게 걸려 버벅이다가 바닥으로 꺼진다
  function announce(to) {
    var t = ctx.currentTime + 0.02, i, gap = 0.17, at = t;
    for (i = 0; i < 11; i++) { [311, 415, 622].forEach(function (f, k) { tone('square', f * (1 - i * 0.012), f * (1 - i * 0.012), at + k * 0.004, Math.min(0.12, gap * 0.8), 0.11, to); }); at += gap; gap *= 0.8; }
    burst(at, 0.5, 0.8, 1400, to); tone('sawtooth', 220, 24, at, 1.5, 0.5, to); tone('sine', 92, 26, at, 1.9, 0.9, to);
  }
  function start() {
    if (!init() || run) return; if (ctx.state === 'suspended') ctx.resume();
    var t = ctx.currentTime, m = gain(0, out), sh = crush(), lp = ctx.createBiquadFilter(), osc = [], r = { m: m, osc: osc, timer: 0 }; run = r;
    out.gain.value = hush ? 0 : 0.3; m.gain.setValueAtTime(0, t); m.gain.linearRampToValueAtTime(1, t + 0.05);
    announce(m);
    var bed = gain(0, m); bed.gain.setValueAtTime(0, t + 1); bed.gain.linearRampToValueAtTime(0.55, t + 2.6); lp.type = 'lowpass'; lp.frequency.value = 300; lp.Q.value = 5; sh.connect(lp); lp.connect(bed); r.lp = lp;
    [41.2, 43.6, 61.7].forEach(function (f, i) { var o = ctx.createOscillator(); o.type = i === 2 ? 'square' : 'sawtooth'; o.frequency.value = f; o.connect(gain(0.3, sh)); o.start(); osc.push(o); });
    var ns = ctx.createBufferSource(), nf = ctx.createBiquadFilter(); ns.buffer = noise; ns.loop = true; ns.playbackRate.value = 0.35; nf.type = 'bandpass'; nf.frequency.value = 700; ns.connect(nf); nf.connect(gain(0.1, bed)); ns.start(); osc.push(ns);
    (function glitch() {                                    // 불규칙하게 음정이 튀고, 데이터가 새는 소리가 난다
      if (run !== r) return; var a = ctx.currentTime + 0.02, i, k = Math.random();
      lp.frequency.setValueAtTime(140 + Math.random() * 900, a); osc[1].frequency.setValueAtTime(43.6 * [1, 1, 1.5, 0.75, 1.06][Math.floor(Math.random() * 5)], a);
      if (k < 0.45) { var f = 200 * Math.pow(2, Math.floor(Math.random() * 14) / 4), n = 2 + Math.floor(Math.random() * 7); for (i = 0; i < n; i++) tone('square', f, f * (Math.random() < 0.3 ? 2 : 1), a + i * 0.045, 0.03, 0.05, bed); }
      else if (k < 0.65) burst(a, 0.05 + Math.random() * 0.2, 0.35, 500 + Math.random() * 3000, bed);
      r.timer = setTimeout(glitch, 180 + Math.random() * 900);
    })();
  }
  function stop() {                                         // 전원이 꺼지듯 음정이 내려앉으며 끝난다
    if (!run) return; var r = run, t = ctx.currentTime; run = null; clearTimeout(r.timer);
    r.osc.forEach(function (o) { var p = o.frequency || o.playbackRate; p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.exponentialRampToValueAtTime(0.05 * p.value + 0.01, t + 0.5); o.stop(t + 0.6); });
    r.m.gain.cancelScheduledValues(t); r.m.gain.setValueAtTime(1, t); r.m.gain.linearRampToValueAtTime(0, t + 0.55); setTimeout(function () { r.m.disconnect(); }, 900);
  }
  global.ErrorAudio = { start: start, stop: stop, on: function () { return !!run; },
    mute: function (v) { if (v === hush) return; hush = v; if (ctx) out.gain.setTargetAtTime(v ? 0 : 0.3, ctx.currentTime, 0.08); } };
})(window);
