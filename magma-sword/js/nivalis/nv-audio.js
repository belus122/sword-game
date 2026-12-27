/* nv-audio.js — NIVALIS 전투 효과음. 음원 없이 Web Audio 로 합성한다. NVAudio.play(이름) */
(function () {
  'use strict';
  var AC = window.AudioContext || window.webkitAudioContext, ctx = null, out = null, noiseBuf = null, muted = false;
  try { muted = localStorage.getItem('nivalisMute') === '1'; } catch (e) {}
  function init() {
    if (!AC) return false;
    if (!ctx) {
      ctx = new AC(); out = ctx.createGain(); out.gain.value = muted ? 0 : 0.5;
      var cp = ctx.createDynamicsCompressor(); out.connect(cp); if (ctx.createStereoPanner) { side = ctx.createStereoPanner(); cp.connect(side); side.connect(ctx.destination); } else cp.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  }
  function env(t, a, d, v) { var g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); g.connect(out); return g; }
  function tone(f0, f1, a, d, v, type, at) {
    var t = ctx.currentTime + (at || 0), o = ctx.createOscillator(); o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + a + d); o.connect(env(t, a, d, v)); o.start(t); o.stop(t + a + d + 0.05);
  }
  function noise(f0, f1, a, d, v, type, q, at) {
    var t = ctx.currentTime + (at || 0), s = ctx.createBufferSource(), b = ctx.createBiquadFilter();
    s.buffer = noiseBuf; s.loop = true; b.type = type || 'bandpass'; b.Q.value = q || 1;
    b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + a + d); s.connect(b); b.connect(env(t, a, d, v)); s.start(t, Math.random()); s.stop(t + a + d + 0.05);
  }
  function growl(f0, f1, v) {                                          // 거친 떨림이 섞인 낮은 울음
    var t = ctx.currentTime, o = ctx.createOscillator(), l = ctx.createOscillator(), lg = ctx.createGain(), b = ctx.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0 * 0.7, t); o.frequency.linearRampToValueAtTime(f0, t + 0.25); o.frequency.exponentialRampToValueAtTime(f1, t + 1.9);
    l.frequency.value = 27 + Math.random() * 9; lg.gain.value = f0 * 0.22; l.connect(lg); lg.connect(o.frequency); b.type = 'lowpass'; b.frequency.setValueAtTime(500, t); b.frequency.linearRampToValueAtTime(1500, t + 0.3); b.frequency.exponentialRampToValueAtTime(260, t + 1.9); o.connect(b); b.connect(env(t, 0.14, 1.8, v)); o.start(t); l.start(t); o.stop(t + 2.1); l.stop(t + 2.1);
  }
  var wind = null, side = null;
  function blow(k) {                                                   // 전장에 흐르는 바람. k 는 바람의 세기
    if (!ctx || !noiseBuf) return; if (!wind) { var s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf; s.loop = true; b.type = 'bandpass'; b.Q.value = 0.9; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(out); s.start(); wind = { b: b, g: g }; }
    var t = ctx.currentTime, w = Math.sin(t * 0.7) * 0.5 + Math.sin(t * 0.23) * 0.5; wind.b.frequency.setTargetAtTime(320 + 260 * k + 140 * w, t, 0.4); wind.g.gain.setTargetAtTime(k <= 0 ? 0 : (0.03 + 0.10 * k) * (1 + 0.35 * w), t, 0.4);
  }
  function chime(n, v, gap) { for (var i = 0; i < n; i++) tone(1500 + Math.random() * 2600, 1400 + Math.random() * 1200, 0.002, 0.25 + Math.random() * 0.4, v, 'sine', i * gap); }
  var S = {
    normal: function () { noise(2600, 700, 0.004, 0.11, 0.35); tone(170, 70, 0.003, 0.1, 0.35); },
    crit: function () { noise(4200, 900, 0.004, 0.18, 0.5); tone(240, 60, 0.003, 0.18, 0.5, 'triangle'); chime(2, 0.06, 0.03); },
    weak: function () { noise(5200, 700, 0.003, 0.28, 0.6); tone(300, 50, 0.003, 0.3, 0.6, 'triangle'); chime(4, 0.09, 0.035); },
    burst: function () { noise(300, 5000, 0.12, 0.12, 0.4); noise(3000, 120, 0.01, 1.1, 0.8, 'lowpass', 1, 0.12); tone(130, 28, 0.01, 1.2, 0.95, 'sine', 0.12); chime(8, 0.07, 0.05); },
    loot: function () { tone(1180 + Math.random() * 500, 1180, 0.003, 0.5, 0.14); tone(2360, 2300, 0.003, 0.35, 0.05, 'sine', 0.02); },
    heart: function () { tone(58, 34, 0.01, 0.3, 0.8); tone(50, 30, 0.01, 0.3, 0.6, 'sine', 0.26); [392, 523, 659, 988].forEach(function (f, i) { tone(f, f, 0.05, 1.8, 0.12, 'sine', 0.5 + i * 0.12); }); },
    gauge: function () { tone(440, 880, 0.02, 0.35, 0.16, 'triangle'); },
    weakup: function () { tone(1320, 1320, 0.005, 0.22, 0.12); tone(1980, 1980, 0.005, 0.3, 0.09, 'sine', 0.07); },
    ice: function () { noise(900, 4200, 0.5, 0.5, 0.16, 'bandpass', 5); tone(620, 930, 0.35, 0.5, 0.09); },
    icebreak: function () { noise(6000, 2400, 0.002, 0.2, 0.45, 'highpass'); chime(6, 0.08, 0.025); },
    freeze: function () { noise(5000, 500, 0.02, 0.8, 0.45, 'bandpass', 3); tone(95, 45, 0.01, 0.8, 0.5); },
    phase: function () { noise(5000, 300, 0.004, 1.1, 0.7, 'lowpass'); tone(90, 26, 0.01, 1.6, 0.9); chime(12, 0.07, 0.07); },
    heal: function () {                                                // 정적 → 얼음이 다시 자라는 상승음 → 가득 찬 순간
      noise(200, 6000, 2.8, 0.25, 0.4, 'bandpass', 2, 1.6);
      [110, 165, 220, 330].forEach(function (f, i) { tone(f, f * 2, 2.7, 0.7, 0.13, 'triangle', 1.6 + i * 0.05); });
      tone(70, 24, 0.01, 1.8, 0.95, 'sine', 4.7); noise(4000, 200, 0.005, 1.2, 0.6, 'lowpass', 1, 4.7);
    },
    swing: function () { noise(500 + Math.random() * 200, 2600, 0.05, 0.13, 0.22, 'bandpass', 1.4); }, phaseup: function () { noise(300, 4200, 0.22, 0.2, 0.4, 'bandpass', 1.2); tone(90, 260, 0.2, 0.2, 0.25, 'triangle'); },
    step: function () { noise(1700, 500, 0.012, 0.09, 0.07, 'bandpass', 0.8); noise(3800, 2200, 0.02, 0.06, 0.03, 'highpass'); }, jump: function () { noise(900, 1500, 0.03, 0.1, 0.07); },
    stomp: function () { tone(62, 30, 0.006, 0.3, 0.5); noise(400, 120, 0.008, 0.28, 0.22, 'lowpass'); }, land: function () { tone(74, 24, 0.005, 0.9, 0.95); noise(1500, 90, 0.005, 0.9, 0.6, 'lowpass'); chime(5, 0.05, 0.05); },
    flap: function () { noise(140, 420, 0.16, 0.34, 0.34, 'lowpass', 0.8); }, sweep: function () { noise(200, 1700, 0.12, 0.4, 0.5, 'bandpass', 0.9); tone(70, 34, 0.02, 0.5, 0.5); }, inhale: function () { noise(300, 2200, 1.1, 0.3, 0.2, 'bandpass', 2.5); },
    breath: function () { noise(900, 2600, 0.08, 1.2, 0.5, 'bandpass', 0.7); noise(5200, 3000, 0.1, 1.1, 0.16, 'highpass'); tone(80, 46, 0.05, 1.2, 0.4, 'sawtooth'); },
    roar: function () { [[118, 52, 0.34], [87, 40, 0.30], [176, 70, 0.14]].forEach(function (r) { growl(r[0], r[1], r[2]); }); noise(700, 260, 0.12, 1.6, 0.45, 'bandpass', 0.9); noise(2600, 900, 0.2, 1.2, 0.12, 'bandpass', 2); },
    dash: function () { noise(700, 3400, 0.03, 0.2, 0.3, 'bandpass', 1.1); }, hurt: function () { tone(150, 52, 0.004, 0.32, 0.6, 'triangle'); noise(2400, 260, 0.004, 0.35, 0.5, 'bandpass', 0.8); },
    warn: function () { tone(196, 185, 0.01, 0.22, 0.22, 'sawtooth'); tone(294, 277, 0.01, 0.22, 0.12, 'square', 0.02); }, lance: function () { noise(1800, 6200, 0.02, 0.16, 0.3, 'bandpass', 3); tone(1400, 420, 0.004, 0.2, 0.12, 'triangle'); },
    stun: function () { tone(66, 26, 0.005, 1.0, 0.8); chime(9, 0.07, 0.05); [330, 440, 554].forEach(function (f, i) { tone(f, f, 0.02, 0.6, 0.1, 'triangle', 0.1 + i * 0.08); }); },
    beat: function () { tone(58, 34, 0.01, 0.2, 0.42); tone(50, 30, 0.01, 0.24, 0.3, 'sine', 0.22); },
    win: function () { [262, 330, 392, 523, 659].forEach(function (f, i) { tone(f, f, 0.4, 3, 0.12, 'sine', i * 0.28); }); chime(14, 0.05, 0.12); },
    lose: function () { noise(700, 150, 0.8, 3, 0.3, 'bandpass', 0.7); tone(130, 65, 0.3, 2.6, 0.3); }
  };
  window.NVAudio = {
    init: init, play: function (n) { if (!muted && S[n] && init()) S[n](); }, isMuted: function () { return muted; },
    from: function (x) { if (!side) return; var t = ctx.currentTime; side.pan.cancelScheduledValues(t); side.pan.setValueAtTime(Math.max(-0.9, Math.min(0.9, x)), t); side.pan.setValueAtTime(Math.max(-0.9, Math.min(0.9, x)), t + 1.2); side.pan.linearRampToValueAtTime(0, t + 1.7); }, wind: blow,      // from: 다음 소리가 나는 쪽 (-1 왼쪽 ~ 1 오른쪽)
    mute: function (v) { muted = !!v; if (out) out.gain.value = muted ? 0 : 0.5; try { localStorage.setItem('nivalisMute', muted ? '1' : '0'); } catch (e) {} }
  };
})();
