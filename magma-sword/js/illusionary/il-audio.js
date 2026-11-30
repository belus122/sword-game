/*
 * il-audio.js — CinematicAudio (전부 Web Audio 로 그 자리에서 합성한다 · 외부 음원 없음)
 * ------------------------------------------------------------------
 * 악보는 타임라인과 같은 시간표(IL.T)로 쓴다 → 영상과 어긋나지 않는다.
 *   0   별이 태어나는 맑은 한 음 · 차오르는 패드       12~44  분당 180박의 빠른 리듬 (세계마다 화음 · 음색 · 밀도가 다르다)
 *   44  절반으로 느려진 꿈결 같은 종소리 · 글자가 스칠 때의 신호음   60  음이 뒤틀리며 가속 → 76.4 완전한 정적
 *   78  넓은 화음 → 80.2 재가속                        98  한 음씩 올라가는 재구성 → 110 완성의 화음
 *   113 상승음 → 115.6 충격 → 116 디지털 잡음 → 116.7 마지막 화음 → 120 끝
 * 소리는 1.5초 앞까지만 미리 예약한다 (수천 개의 노드를 한꺼번에 만들지 않는다).
 */
(function (global) {
  'use strict';
  var IL = global.IL, T = IL.T;
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  var CH = { Am9: [45, 52, 59, 60, 64], F: [41, 48, 57, 60, 64], C: [36, 48, 55, 59, 64], G: [43, 50, 59, 62, 64], Em: [40, 52, 55, 59, 62], A: [45, 52, 57, 61, 64, 71] };

  IL.Audio = function () { this.ctx = null; this.timer = 0; };
  IL.Audio.prototype.prepare = function () {
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return Promise.reject(new Error('Web Audio 없음'));
    if (!this.ctx) this.ctx = new AC();
    return this.ctx.resume();
  };
  IL.Audio.prototype.stop = function () {
    clearInterval(this.timer); this.timer = 0;
    var c = this.ctx; this.ctx = null;
    if (!c) return;
    try { this.master.gain.cancelScheduledValues(c.currentTime); this.master.gain.setTargetAtTime(0, c.currentTime, 0.03); } catch (e) { /* 이미 닫힘 */ }
    setTimeout(function () { try { c.close(); } catch (e) { /* 무시 */ } }, 220);
  };

  IL.Audio.prototype.start = function (ahead) {            // ahead: 미리 예약해 둘 길이(초). 기본 1.5 — 오프라인 렌더로 검사할 때는 전부 한꺼번에 예약한다
    var c = this.ctx, self = this, t0 = c.currentTime + 0.08, ev = [], r = IL.rng(2323), i, k;
    // ---- 신호 경로: [음악 → 저역 필터] + [효과음] → 압축 → 마스터.  잔향은 따로 보낸다 ----
    var master = this.master = c.createGain(); master.gain.value = 0.6;
    var limit = c.createDynamicsCompressor(); limit.threshold.value = -8; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.08;          // 충격음이 한계를 넘어 찢어지지 않게 막는다
    var comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
    comp.connect(master); master.connect(limit); limit.connect(c.destination);
    var mus = c.createBiquadFilter(); mus.type = 'lowpass'; mus.frequency.value = 18000; mus.Q.value = 0.6; mus.connect(comp);
    var sfx = c.createGain(); sfx.connect(comp);
    var rev = c.createConvolver(), revG = c.createGain(); revG.gain.value = 0.5; rev.connect(revG); revG.connect(comp);
    (function () {           // 잔향: 지수 감쇠하는 잡음
      var len = Math.floor(c.sampleRate * 3.2), b = c.createBuffer(2, len, c.sampleRate);
      for (var ch = 0; ch < 2; ch++) { var d = b.getChannelData(ch); for (var n = 0; n < len; n++) d[n] = (Math.random() * 2 - 1) * Math.pow(1 - n / len, 3.2); }
      rev.buffer = b;
    })();
    var nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), nd = nb.getChannelData(0); for (i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    function env(g, at, a, dur, rel, peak) { g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(peak, at + a); g.gain.setValueAtTime(peak, at + Math.max(a, dur)); g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(a, dur) + rel); }
    // 한 음. o: type · gain · a(어택) · r(릴리즈) · lp · slide(끝 음높이) · det · wet(잔향) · dst
    function tone(at, f, dur, o) {
      o = o || {};
      var os = c.createOscillator(), g = c.createGain(), a = o.a === undefined ? 0.005 : o.a, rel = o.r === undefined ? 0.08 : o.r, end = at + Math.max(a, dur) + rel + 0.05, node = g;
      os.type = o.type || 'sine'; os.frequency.setValueAtTime(f, at); if (o.slide) os.frequency.exponentialRampToValueAtTime(o.slide, at + dur + rel); if (o.det) os.detune.value = o.det;
      env(g, at, a, dur, rel, o.gain === undefined ? 0.2 : o.gain); os.connect(g);
      if (o.lp) { var fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(o.lp, at); if (o.lp2) fl.frequency.exponentialRampToValueAtTime(o.lp2, at + dur + rel); g.connect(fl); node = fl; }
      node.connect(o.dst || mus); if (o.wet) { var w = c.createGain(); w.gain.value = o.wet; node.connect(w); w.connect(rev); }
      os.start(at); os.stop(end);
    }
    // 잡음. o: gain · type · f0 → f1 · q · a · r · wet · dst
    function noise(at, dur, o) {
      o = o || {};
      var s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(), a = o.a === undefined ? 0.004 : o.a, rel = o.r === undefined ? 0.05 : o.r;
      s.buffer = nb; s.loop = true; fl.type = o.type || 'bandpass'; fl.Q.value = o.q || 0.8;
      fl.frequency.setValueAtTime(o.f0 || 2000, at); if (o.f1) fl.frequency.exponentialRampToValueAtTime(o.f1, at + dur + rel);
      env(g, at, a, dur, rel, o.gain === undefined ? 0.2 : o.gain); s.connect(fl); fl.connect(g); g.connect(o.dst || sfx);
      if (o.wet) { var w = c.createGain(); w.gain.value = o.wet; g.connect(w); w.connect(rev); }
      s.start(at, Math.random()); s.stop(at + Math.max(a, dur) + rel + 0.05);
    }
    function kick(at, g) { tone(at, 150, 0.02, { slide: 42, gain: g, r: 0.22, dst: sfx }); noise(at, 0.005, { gain: g * 0.4, type: 'highpass', f0: 2500, r: 0.015 }); }
    function snare(at, g) { noise(at, 0.02, { gain: g, type: 'bandpass', f0: 1900, q: 0.6, r: 0.13, wet: 0.2 }); tone(at, 210, 0.02, { slide: 140, gain: g * 0.6, r: 0.07, type: 'triangle', dst: sfx }); }
    function hat(at, g, open) { noise(at, 0.004, { gain: g, type: 'highpass', f0: 8200, r: open ? 0.16 : 0.03 }); }
    function pad(at, notes, dur, g, lp, a) { notes.forEach(function (m, n) { [-7, 7].forEach(function (d) { tone(at, hz(m), dur, { type: 'sawtooth', gain: g / (1 + n * 0.25), a: a === undefined ? 1.2 : a, r: 1.6, lp: lp, det: d, wet: 0.5 }); }); }); }
    function bell(at, m, g) { tone(at, hz(m), 0.02, { gain: g, r: 1.1, wet: 0.7 }); tone(at, hz(m) * 2.76, 0.01, { gain: g * 0.3, r: 0.4, wet: 0.5 }); }
    function impact(at, g) { tone(at, 90, 0.05, { slide: 28, gain: g, r: 1.4, dst: sfx }); noise(at, 0.05, { gain: g * 0.7, type: 'lowpass', f0: 5000, f1: 200, r: 1.2, wet: 0.5 }); }
    function whoosh(at, dur, g, up) { noise(at, dur, { gain: g, f0: up ? 300 : 7000, f1: up ? 9000 : 250, q: 1.4, a: dur * 0.8, r: 0.12, wet: 0.3 }); }
    function blip(at, m, g) { tone(at, hz(m), 0.035, { type: 'square', gain: g, r: 0.03, lp: 5000, dst: sfx }); }
    function at(t, fn) { ev.push([t, fn]); }

    // ================= 악보 =================
    // 0 — THE FIRST STAR
    at(T.born, function (x) { bell(x, 88, 0.3); tone(x, hz(100), 0.05, { gain: 0.08, r: 2.5, wet: 0.9 }); });
    at(2.6, function (x) { pad(x, CH.Am9, 7.6, 0.035, 900, 6); });
    [5.0, 6.2, 7.1, 7.9, 8.6, 9.2, 9.7, 10.1, 10.5, 10.8, 11.05, 11.25].forEach(function (t, n) { at(t, function (x) { bell(x, [76, 83, 88, 84, 91, 88, 95, 91, 96, 100, 95, 103][n], 0.1 + n * 0.012); }); });      // 작은 별들이 태어난다
    at(8.6, function (x) { whoosh(x, 3.3, 0.22, true); tone(x, 55, 3.3, { type: 'sawtooth', slide: 220, gain: 0.07, a: 3, r: 0.1, lp: 600, lp2: 4000 }); });
    at(T.w1, function (x) { impact(x, 0.8); });

    // 12~44 — FOUR WORLDS: 분당 180박 (한 박 1/3초 · 한 마디 4박 · 세계마다 6마디)
    var BEAT = 1 / 3;
    [[T.w1, CH.F, 0], [T.w2, CH.Am9, 1], [T.w3, CH.C, 2], [T.w4, CH.G, 3]].forEach(function (w) {
      var w0 = w[0], ch = w[1], lvl = w[2], arp = [ch[2] + 12, ch[3] + 12, ch[4] + 12, ch[3] + 24, ch[4] + 12, ch[3] + 12, ch[2] + 24, ch[4] + 12];
      at(w0, function (x) { pad(x, ch, 7.2, 0.03 + lvl * 0.004, [700, 1800, 3200, 5200][lvl], 0.3); tone(x, hz(ch[0] - 12), 7.6, { gain: 0.24, a: 0.05, r: 0.3, dst: sfx }); });
      for (var b = 0; b < 24; b++) (function (b) {
        var bt = w0 + b * BEAT, inBar = b % 4, bar = Math.floor(b / 4), fill = bar === 5 && inBar >= 2;
        at(bt, function (x) {
          if (inBar === 0) kick(x, 0.75);
          if (lvl > 0 && inBar === 2) kick(x + BEAT / 2, 0.6);                    // 두 번째 킥은 반 박 뒤 (투스텝)
          if (lvl > 0 && (inBar === 1 || inBar === 3)) snare(x, 0.32 + lvl * 0.04);
          if (lvl === 0 && inBar === 2) noise(x, 0.01, { gain: 0.2, f0: 900, r: 0.25, wet: 0.7 });      // 물속: 둔한 타격
          for (var s = 0; s < 4; s++) {
            var st = x + s * BEAT / 4;
            if (lvl >= 1 && (s % 2 === 0 || lvl >= 2)) hat(st, s === 2 ? 0.1 : 0.06, s === 2 && inBar === 3);
            if (fill && lvl > 0) snare(st, 0.12 + s * 0.05);                       // 넘어가기 직전의 연타
            var note = arp[(b * 4 + s) % 8];
            if (lvl === 0 ? s % 2 === 0 : true) tone(st, hz(note), 0.05, { type: lvl >= 2 ? 'square' : 'triangle', gain: [0.07, 0.06, 0.035, 0.04][lvl], r: 0.12, lp: [900, 2600, 4200, 6000][lvl], wet: 0.4 });
          }
        });
      })(b);
    });
    at(T.w2 - 0.6, function (x) { whoosh(x, 0.6, 0.3, true); });  at(T.w2, function (x) { impact(x, 0.5); whoosh(x, 0.5, 0.2, false); });
    at(T.w3 - 1.3, function (x) { whoosh(x, 1.3, 0.34, true); tone(x, 220, 1.3, { slide: 1760, gain: 0.07, a: 1.2, r: 0.05, type: 'sawtooth', lp: 3000 }); });  at(T.w3, function (x) { impact(x, 0.7); });
    at(T.w4 - 0.5, function (x) { for (var n = 0; n < 10; n++) blip(x + n * 0.05, 60 + Math.floor(Math.random() * 36), 0.1); });  at(T.w4, function (x) { impact(x, 0.7); noise(x, 0.25, { gain: 0.25, type: 'highpass', f0: 4000, r: 0.1 }); });
    at(T.dream - 2.2, function (x) { whoosh(x, 2.2, 0.26, false); });
    at(T.dream, function (x) { impact(x, 0.9); tone(x, 440, 2.4, { slide: 55, gain: 0.1, type: 'sawtooth', a: 0.02, r: 0.4, lp: 3000, lp2: 300, wet: 0.5 }); });      // 속도가 꺼진다

    // 44 — THE DIGITAL DREAM: 절반의 빠르기, 종소리
    [CH.Am9, CH.F, CH.C, CH.G].forEach(function (ch, n) {
      var c0 = T.dream + n * 4;
      at(c0, function (x) { pad(x, ch, 3.6, 0.04, 2200, 1.0); tone(x, hz(ch[0] - 12), 3.8, { gain: 0.2, a: 0.1, r: 0.4, dst: sfx }); kick(x, 0.5); });
      at(c0 + 2, function (x) { kick(x, 0.35); });
      for (var s = 0; s < 12; s++) (function (s) { at(c0 + s / 3, function (x) { if ((s * 7 + n * 3) % 5 !== 0) bell(x, ch[1 + (s * 3 + n) % 4] + 24, 0.07); if (s % 3 === 1) hat(x, 0.04, false); }); })(s);
    });
    IL.WORDS.forEach(function (w, n) { at(w[0], function (x) { blip(x, 81, 0.16); blip(x + 0.07, 88, 0.16); blip(x + 0.14, 93, 0.12); noise(x, 0.3, { gain: 0.12, type: 'highpass', f0: 5000, r: 0.05 }); if (n === 3) impact(x, 0.5); }); });

    // 60 — REALITY BREAK: 뒤틀리며 가속한다
    at(T.brk, function (x) {
      CH.Am9.forEach(function (m, n) { tone(x, hz(m), 15.6, { type: 'sawtooth', slide: hz(m + 3 + n), gain: 0.03, a: 3, r: 0.02, lp: 900, lp2: 7000, det: n * 9 - 18, wet: 0.4 }); });
      noise(x, 16.2, { gain: 0.16, f0: 200, f1: 9000, q: 0.7, a: 15.5, r: 0.02 });
      tone(x, 36, 16.2, { gain: 0.2, slide: 72, a: 4, r: 0.02, dst: sfx });
    });
    (function () {            // 킥의 간격이 점점 좁아진다
      var t = T.brk, gap = 0.667, n = 0;
      while (t < T.freeze - 0.03) { (function (t, n, gap) { at(t, function (x) { kick(x, 0.55 + 0.25 * (1 - gap / 0.667)); if (n % 2 && gap < 0.45) snare(x + gap / 2, 0.2); if (gap < 0.2) hat(x + gap / 2, 0.08, false); }); })(t, n, gap); t += gap; gap = Math.max(0.07, gap * 0.955); n++; }
    })();
    [62.3, 63.1, 64.6, 65.0, 66.2, 66.5, 67.4, 68.0, 68.9, 69.3, 70.6, 71.2, 71.5, 72.8, 73.6, 74.1, 74.9, 75.3, 75.8, 76.1].forEach(function (t) {      // 별이 터진다
      at(t, function (x) { noise(x, 0.02, { gain: 0.3, f0: 3000, f1: 400, r: 0.3, wet: 0.5 }); bell(x, 84 + Math.floor(Math.random() * 16), 0.14); });
    });
    for (k = 0; k < 26; k++) (function (t) { at(t, function (x) { var m = 50 + Math.floor(Math.random() * 40); for (var n = 0; n < 5; n++) blip(x + n * 0.035, m, 0.1); }); })(T.crack + 0.4 + r() * (T.freeze - T.crack - 0.8));      // 끊기는 소리
    at(T.shatter, function (x) { impact(x, 0.9); });

    // 78 — THE UNKNOWN
    at(T.unknown, function (x) { pad(x, CH.F, 2.6, 0.03, 1400, 1.8); bell(x + 0.3, 88, 0.2); });
    at(T.surge - 0.8, function (x) { whoosh(x, 0.8, 0.3, true); });
    at(T.surge, function (x) { impact(x, 1.0); });
    [CH.F, CH.G, CH.Am9, CH.Em].forEach(function (ch, n) {
      var c0 = T.surge + n * 4.45;
      at(c0, function (x) { pad(x, ch, 4.0, 0.045, 2600 + n * 700, 0.6); tone(x, hz(ch[0] - 12), 4.2, { gain: 0.22, a: 0.05, r: 0.3, dst: sfx }); });
      for (var b = 0; b < 8; b++) (function (b) {
        at(c0 + b * 0.556, function (x) {
          kick(x, 0.6); hat(x + 0.278, 0.07, b % 2 === 1); if (b % 2) snare(x, 0.22 + n * 0.03);
          for (var s = 0; s < (n === 3 ? 4 : 2); s++) tone(x + s * 0.556 / (n === 3 ? 4 : 2), hz(ch[1 + (b + s * 2) % 4] + 12 + (n === 3 ? 12 : 0)), 0.06, { type: 'triangle', gain: 0.07, r: 0.2, lp: 4000, wet: 0.5 });
        });
      })(b);
    });
    at(T.recon - 3.2, function (x) { whoosh(x, 3.2, 0.3, true); tone(x, 110, 3.2, { slide: 1760, type: 'sawtooth', gain: 0.06, a: 3, r: 0.03, lp: 5000 }); });
    at(T.recon, function (x) { impact(x, 0.8); bell(x, 93, 0.25); });

    // 98 — RECONSTRUCTION: 조각이 맞물릴 때마다 한 음씩 오른다
    var scale = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88, 91, 93];
    at(T.recon + 0.2, function (x) { tone(x, hz(33), 11.4, { gain: 0.22, a: 1, r: 0.3, dst: sfx }); pad(x, CH.Am9, 11, 0.022, 1200, 4); });
    for (k = 0; k < 16; k++) (function (k) {
      var t = T.recon + 0.6 + k * 0.7;
      at(t, function (x) { bell(x, scale[k], 0.12 + k * 0.006); tone(x, hz(scale[k]), 0.05, { type: 'square', gain: 0.03, r: 0.1, lp: 3000 }); noise(x, 0.006, { gain: 0.16, type: 'highpass', f0: 6000, r: 0.02 }); });
      for (var s = 1; s < 4; s++) at(t + s * 0.175, function (x) { hat(x, 0.035 + k * 0.002, false); });
    })(k);
    at(T.formed - 0.9, function (x) { whoosh(x, 0.9, 0.3, true); });
    at(T.formed, function (x) { impact(x, 1.0); pad(x, CH.A, 5.2, 0.05, 6000, 0.03); [81, 85, 88, 93].forEach(function (m, n) { bell(x + n * 0.09, m, 0.2); }); });

    // 113 — ILLUSIONARY
    at(T.final, function (x) { whoosh(x, 2.5, 0.34, true); tone(x, 82, 2.5, { slide: 1320, type: 'sawtooth', gain: 0.08, a: 2.3, r: 0.03, lp: 800, lp2: 9000 }); });
    [113.2, 113.9, 114.5, 114.95].forEach(function (t) { at(t, function (x) { kick(x, 0.6); }); });
    at(T.grasp, function (x) { tone(x, 120, 0.03, { slide: 40, gain: 0.8, r: 0.3, dst: sfx }); noise(x, 0.01, { gain: 0.4, f0: 1200, r: 0.08 }); });
    at(T.flash2, function (x) { impact(x, 1.2); noise(x, 0.3, { gain: 0.4, type: 'highpass', f0: 3000, r: 0.2, wet: 0.4 }); });
    at(T.noise, function (x) { for (var n = 0; n < 20; n++) noise(x + n * 0.033, 0.024, { gain: 0.3, type: n % 3 ? 'highpass' : 'bandpass', f0: 1500 + Math.random() * 7000, q: 2, a: 0.001, r: 0.004 }); });      // 디지털 잡음
    at(T.title, function (x) {
      impact(x, 1.3);
      CH.A.forEach(function (m, n) { tone(x, hz(m), 2.6, { type: 'sawtooth', gain: 0.07 / (1 + n * 0.2), a: 0.01, r: 0.45, lp: 7000, lp2: 1200, det: n % 2 ? 8 : -8, wet: 0.5 }); });
      tone(x, hz(33), 2.9, { gain: 0.4, a: 0.01, r: 0.2, dst: sfx });
      [81, 88, 93, 97, 100].forEach(function (m, n) { bell(x + n * 0.06, m, 0.22); });
    });

    ev.sort(function (a, b) { return a[0] - b[0]; });
    // 필터 · 음량의 큰 흐름: 물속(12~20)은 먹먹하게, 76.4 에서 모든 소리가 끊기고, 120 에서 끝난다
    var F = mus.frequency, G = master.gain;
    F.setValueAtTime(18000, t0); F.setValueAtTime(18000, t0 + T.w1 - 0.02); F.linearRampToValueAtTime(900, t0 + T.w1 + 0.05); F.setValueAtTime(900, t0 + T.w2 - 0.4); F.exponentialRampToValueAtTime(18000, t0 + T.w2 + 0.1);
    G.setValueAtTime(0.6, t0); G.setValueAtTime(0.6, t0 + T.freeze - 0.004); G.linearRampToValueAtTime(0, t0 + T.freeze + 0.004); G.setValueAtTime(0, t0 + T.unknown - 0.05); G.linearRampToValueAtTime(0.6, t0 + T.unknown);
    G.setValueAtTime(0.6, t0 + T.end - 0.2); G.linearRampToValueAtTime(0, t0 + T.end - 0.02);

    var idx = 0;
    function pump() {
      if (self.ctx !== c) return;
      var now = c.currentTime - t0;
      while (idx < ev.length && ev[idx][0] < now + (ahead || 1.5)) { var e = ev[idx++]; if (e[0] > now - 0.2) { try { e[1](t0 + e[0]); } catch (err) { console.error('[illusionary] audio', err); } } }
    }
    pump(); this.timer = setInterval(pump, 250);
  };
})(window);
