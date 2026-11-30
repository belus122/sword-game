/*
 * ar-audio.js — CinematicAudio
 * ------------------------------------------------------------------
 * 모든 소리는 Web Audio 로 그 자리에서 합성한다 (외부 음원 · 저작권 자료 없음).
 * 타임라인과 같은 시간표(AR.T)로 한꺼번에 예약한다 → 영상과 어긋나지 않는다.
 *   바람 · 발소리 · 룬의 울림 · 문의 기계음 · 합창풍 패드 · 종 · 저음 드론 · 정적 · 각성의 타격 · 마지막 화음
 */
(function (global) {
  'use strict';
  var AR = global.AR, T = AR.T;
  var N = { D1: 36.71, D2: 73.42, G2: 98, A2: 110, Bb2: 116.54, C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, Fs3: 185, G3: 196, A3: 220, Bb3: 233.08, B3: 246.94, C4: 261.63, Cs4: 277.18,
    D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392, A4: 440, Bb4: 466.16, B4: 493.88, D5: 587.33, E5: 659.25, Fs5: 739.99, A5: 880, B5: 987.77, D6: 1174.66, Fs6: 1479.98, A6: 1760, D7: 2349.32 };

  AR.Audio = function () { this.ctx = null; this.nodes = []; };
  AR.Audio.prototype.prepare = function () {
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return Promise.reject(new Error('Web Audio 없음'));
    if (!this.ctx) this.ctx = new AC();
    return this.ctx.resume();
  };
  AR.Audio.prototype.stop = function () {
    var c = this.ctx; this.ctx = null; this.nodes = [];
    if (!c) return;
    try { this.master.gain.cancelScheduledValues(c.currentTime); this.master.gain.setTargetAtTime(0, c.currentTime, 0.05); } catch (e) { /* 이미 닫힘 */ }
    setTimeout(function () { try { c.close(); } catch (e) { /* 무시 */ } }, 250);
  };

  AR.Audio.prototype.start = function (offset) {
    var ctx = this.ctx; if (!ctx || ctx.state !== 'running') return false;
    var off = offset || 0, base = ctx.currentTime + 0.08, rnd = AR.rng(9001), i;
    function at(t) { return base + Math.max(0, t - off); }
    function live(t1) { return t1 > off; }

    // ---- 버스: 마스터 ← (직접음 + 잔향) -----------------------------
    var master = this.master = ctx.createGain(); master.gain.value = 0.9;
    var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.3;
    master.connect(comp); comp.connect(ctx.destination);
    var music = ctx.createGain(), fx = ctx.createGain(); music.connect(master); fx.connect(master);
    var rev = ctx.createConvolver(), revGain = ctx.createGain(); revGain.gain.value = 0.7;
    (function () {                       // 큰 석조 공간의 잔향 (감쇠하는 잡음으로 만든 충격 응답)
      var len = Math.floor(ctx.sampleRate * 4.2), buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (var ch = 0; ch < 2; ch++) { var d = buf.getChannelData(ch), lp = 0; for (var k = 0; k < len; k++) { var e = Math.pow(1 - k / len, 2.6); lp += ((Math.random() * 2 - 1) - lp) * (0.25 + 0.6 * e); d[k] = lp * e; } }
      rev.buffer = buf;
    })();
    rev.connect(revGain); revGain.connect(master);
    var mSend = ctx.createGain(); mSend.gain.value = 0.55; music.connect(mSend); mSend.connect(rev);
    var fSend = ctx.createGain(); fSend.gain.value = 0.35; fx.connect(fSend); fSend.connect(rev);
    var noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = noiseBuf.getChannelData(0);
    for (i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    function env(p, pts) {               // [[t, v], ...] 선형 구간
      var first = true;
      pts.forEach(function (q) { if (first) { p.setValueAtTime(q[1], at(q[0])); first = false; } else p.linearRampToValueAtTime(q[1], Math.max(at(q[0]), base + 0.001)); });
    }
    function tone(f, t0, dur, peak, o) {
      o = o || {}; if (!live(t0 + dur)) return;
      var os = ctx.createOscillator(), g = ctx.createGain(), a = o.attack === undefined ? 0.02 : o.attack;
      os.type = o.type || 'sine'; os.frequency.setValueAtTime(f, at(t0)); if (o.to) os.frequency.exponentialRampToValueAtTime(o.to, at(t0 + dur));
      if (o.detune) os.detune.value = o.detune;
      g.gain.setValueAtTime(0, at(t0)); g.gain.linearRampToValueAtTime(peak, at(t0 + a));
      if (o.exp) g.gain.setTargetAtTime(0, at(t0 + a), dur / 4.5); else { g.gain.setValueAtTime(peak, at(t0 + dur - (o.release || 0.1))); g.gain.linearRampToValueAtTime(0, at(t0 + dur)); }
      os.connect(g); g.connect(o.dest || fx); os.start(at(t0)); os.stop(at(t0 + dur) + 0.1);
    }
    function noise(t0, dur, peak, o) {
      o = o || {}; if (!live(t0 + dur)) return;
      var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), a = o.attack === undefined ? 0.01 : o.attack;
      s.buffer = noiseBuf; s.loop = true; f.type = o.type || 'lowpass'; f.Q.value = o.q || 0.7;
      f.frequency.setValueAtTime(o.f0 || 800, at(t0)); if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, at(t0 + dur));
      g.gain.setValueAtTime(0, at(t0)); g.gain.linearRampToValueAtTime(peak, at(t0 + a));
      if (o.exp) g.gain.setTargetAtTime(0, at(t0 + a), dur / 4.5); else { g.gain.setValueAtTime(peak, at(t0 + dur - (o.release || 0.05))); g.gain.linearRampToValueAtTime(0, at(t0 + dur)); }
      s.connect(f); f.connect(g); g.connect(o.dest || fx); s.start(at(t0), rnd() * 1.5); s.stop(at(t0 + dur) + 0.1);
    }
    function bell(f, t0, peak, decay, dest) {                   // 종 · 결정: 비화성 배음
      [[1, 1], [2.76, 0.42], [5.4, 0.2], [8.93, 0.08]].forEach(function (p) { tone(f * p[0], t0, decay / Math.sqrt(p[0]), peak * p[1], { exp: true, attack: 0.004, dest: dest || music }); });
    }
    function pad(freqs, t0, t1, peak, o) {                      // 합창 · 현 · 금관풍 화음
      o = o || {}; if (!live(t1)) return;
      var g = ctx.createGain(), lp = ctx.createBiquadFilter(), a = o.attack || 2.5, r = o.release || 3;
      lp.type = 'lowpass'; lp.Q.value = 0.6; lp.frequency.setValueAtTime(o.cut || 900, at(t0)); if (o.cut1) lp.frequency.linearRampToValueAtTime(o.cut1, at(t1 - r));
      g.gain.setValueAtTime(0, at(t0)); g.gain.linearRampToValueAtTime(peak, at(t0 + a));
      if (o.swell) g.gain.linearRampToValueAtTime(peak * o.swell, at(t1 - r)); else g.gain.setValueAtTime(peak, at(t1 - r));
      g.gain.linearRampToValueAtTime(0, at(t1));
      freqs.forEach(function (f) {
        [-7, 6].forEach(function (dt) {
          var os = ctx.createOscillator(); os.type = o.type || 'sawtooth'; os.frequency.value = f; os.detune.value = dt + (rnd() - 0.5) * 4;
          var og = ctx.createGain(); og.gain.value = 1 / freqs.length; os.connect(og); og.connect(lp); os.start(at(t0)); os.stop(at(t1) + 0.2);
        });
      });
      if (o.choir) {                      // "아" 모음에 가까운 포먼트
        var f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(), mix = ctx.createGain();
        f1.type = f2.type = 'bandpass'; f1.frequency.value = 720; f1.Q.value = 3; f2.frequency.value = 1180; f2.Q.value = 4; mix.gain.value = 1.6;
        lp.connect(f1); lp.connect(f2); f1.connect(mix); f2.connect(mix); mix.connect(g);
      } else lp.connect(g);
      g.connect(o.dest || music);
    }
    function boom(t0, peak, dur) {
      tone(86, t0, dur || 2.2, peak, { to: 27, exp: true, attack: 0.008 });
      noise(t0, (dur || 2.2) * 0.7, peak * 0.5, { f0: 1800, f1: 120, exp: true });
    }
    function loopNoise(type, freq, q, pts, dest) {
      var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
      env(g.gain, pts); s.connect(f); f.connect(g); g.connect(dest || fx); s.start(base); s.stop(at(pts[pts.length - 1][0]) + 0.5);
      return f;
    }

    // ================= ACT I · II — 바람, 발소리, 회랑의 울림 =================
    var wind = loopNoise('bandpass', 420, 0.5, [[0, 0], [1.6, 0.2], [8, 0.17], [12, 0.06], [22, 0.03], [33, 0.06], [56, 0.04], [T.touch, 0.04], [T.touch + 0.05, 0], [T.awaken, 0], [T.awaken + 1, 0.07], [T.end, 0]]);
    var lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.13; lg.gain.value = 170; lfo.connect(lg); lg.connect(wind.frequency); lfo.start(base); lfo.stop(at(T.end) + 1);
    loopNoise('highpass', 2600, 0.4, [[0, 0], [2, 0.012], [10, 0.006], [33, 0.012], [T.touch, 0.01], [T.touch + 0.05, 0], [T.end, 0]]);
    bell(N.A2, 3.4, 0.05, 7); bell(N.D3, 7.2, 0.04, 7);                                       // 먼 곳의 울림
    AR.cam.steps.forEach(function (s, k) {
      var inside = s.z < 15, v = Math.min(1, s.speed / 2.2) * (s.t > T.artifact ? 0.6 : 1);
      noise(s.t, 0.1, 0.13 * v, { f0: inside ? 1500 : 800, f1: 260, exp: true, attack: 0.003 });
      tone(inside ? 74 : 60, s.t, 0.12, 0.11 * v, { to: 42, exp: true, attack: 0.004 });
      if (inside) noise(s.t + 0.012, 0.03, 0.03 * v, { type: 'highpass', f0: 3200, exp: true, attack: 0.002 });
    });
    pad([55, 55.3, 110.2], 10, T.gateOpen, 0.05, { cut: 210, attack: 6, release: 2, dest: fx });          // 희미한 마법의 웅웅거림
    var penta = [N.D5, N.E5, N.A5, N.B5, N.D6, N.Fs5];
    for (i = 0; i < 22; i++) bell(penta[Math.floor(rnd() * 6)], 10.8 + i * 0.44 + rnd() * 0.2, 0.012 + rnd() * 0.012, 2.2);       // 룬이 깨어나는 소리
    [13.2, 16.9, 18.4, 20.6].forEach(function (t) { noise(t, 0.08, 0.04, { type: 'bandpass', f0: 2400, q: 2, exp: true }); noise(t + 0.13, 0.05, 0.02, { type: 'bandpass', f0: 3100, q: 2, exp: true }); });
    [14.6, 19.2].forEach(function (t) { tone(58, t, 1.4, 0.07, { to: 40, exp: true }); noise(t, 0.6, 0.03, { f0: 300, exp: true }); });     // 먼 기계음

    // ================= ACT III — 봉인된 문 =================
    var gs = T.gateStar;
    bell(N.D5, gs, 0.07, 5); bell(N.A5, gs + 0.08, 0.05, 5); tone(N.D3, gs, 3, 0.05, { exp: true, dest: music });
    noise(gs + 0.3, 2.3, 0.045, { type: 'bandpass', f0: 500, f1: 3400, q: 3, attack: 0.6, release: 0.5 });
    for (i = 0; i < 12; i++) bell(N.D5 * Math.pow(2, [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26][i] / 12), gs + 0.9 + i * 0.117, 0.03, 1.4);
    [0, 0.4, 0.8].forEach(function (d) {
      var t = T.gateTurn + d; noise(t, 0.85, 0.11, { f0: 190, q: 2, attack: 0.1, release: 0.1 }); noise(t, 0.85, 0.035, { type: 'bandpass', f0: 820, q: 5, attack: 0.1, release: 0.1 });
      boom(t + 0.85, 0.3, 1.2); bell(176 + d * 60, t + 0.85, 0.09, 1.1, fx);
    });
    var slide = loopNoise('lowpass', 130, 1.2, [[T.gateOpen, 0], [T.gateOpen + 0.4, 0.5], [T.gateOpen + 4.0, 0.42], [T.gateOpen + 4.6, 0]]);
    var wob = ctx.createOscillator(), wg = ctx.createGain(); wob.frequency.value = 7; wg.gain.value = 40; wob.connect(wg); wg.connect(slide.frequency); wob.start(at(T.gateOpen)); wob.stop(at(T.gateOpen + 5));
    loopNoise('bandpass', 640, 2.5, [[T.gateOpen, 0], [T.gateOpen + 0.5, 0.06], [T.gateOpen + 4.1, 0.05], [T.gateOpen + 4.6, 0]]);
    tone(41, T.gateOpen, 4.6, 0.2, { attack: 0.5, release: 0.6 });
    boom(T.gateOpen + 4.55, 0.5, 2.6);
    [0.9, 2.1, 3.2].forEach(function (d) { noise(T.gateOpen + d, 0.2, 0.04, { type: 'bandpass', f0: 1800, q: 1.5, exp: true }); });

    // ================= ACT IV · V — 성소, 의식 =================
    var S0 = T.sanct, R0 = T.ritual, A0 = T.artifact, TC = T.touch;
    tone(N.D1, S0, TC - S0, 0.11, { attack: 5, release: 0.05 }); tone(N.D2, S0 + 2, TC - S0 - 2, 0.05, { attack: 6, release: 0.05 });
    pad([N.D3, N.A3, N.D4, N.F4, N.A4], S0 + 0.5, R0 + 1.5, 0.07, { choir: true, attack: 4.5, cut: 1500 });
    pad([N.Bb2, N.F3, N.Bb3, N.D4, N.F4], R0, R0 + 5.5, 0.085, { choir: true, attack: 2.5, cut: 1700 });
    pad([N.C3, N.G3, N.C4, N.E4, N.G4], R0 + 4.5, R0 + 9.5, 0.1, { choir: true, attack: 2.5, cut: 2000 });
    pad([N.D3, N.A3, N.D4, N.G4, N.A4], R0 + 8.5, A0 + 0.8, 0.12, { choir: true, attack: 2.5, release: 1.2, cut: 2300 });
    pad([N.D2, N.A2, N.D3, N.A3], R0, A0 + 0.6, 0.02, { attack: 3, release: 1, cut: 500, cut1: 2600, swell: 5.5 });      // 점점 커지는 현
    var chime = [N.D5, N.F4 * 2, N.A5, N.D6, N.E5, N.A6];
    for (i = 0; i < 20; i++) bell(chime[Math.floor(rnd() * 6)], S0 + 1.5 + i * 1.12 + rnd() * 0.5, 0.02 + rnd() * 0.016, 3.5);
    [1, 3, 4.8, 6.4, 7.8, 9, 10, 10.9, 11.6].forEach(function (d, k) { tone(64 + k * 2, R0 + d, 1.1, 0.13 + k * 0.012, { to: 34, exp: true, attack: 0.03 }); noise(R0 + d, 0.9, 0.03, { type: 'bandpass', f0: 300, f1: 1400, q: 2, exp: true }); });
    [4, 8, 11].forEach(function (d) { boom(R0 + d, 0.26, 1.6); });

    // ================= ACT VI — 신검 =================
    pad([N.D3, N.A3], A0 + 0.5, TC, 0.018, { choir: true, attack: 3, release: 0.06, cut: 1200 });
    bell(N.D5, A0 + 1.2, 0.07, 8); bell(N.A5, A0 + 3.6, 0.05, 7); bell(N.Fs5, A0 + 5.6, 0.045, 6);          // 금속의 공명
    for (i = 0; i < 14; i++) tone(2400 + rnd() * 2600, A0 + 1 + i * 0.62 + rnd() * 0.3, 0.5, 0.008 + rnd() * 0.008, { exp: true, attack: 0.003, dest: music });     // 결정의 소리
    pad([N.D4, N.Eb4, N.A4, N.Bb4], A0 + 5, TC, 0.012, { attack: 1, release: 0.05, cut: 700, cut1: 3200, swell: 6 });       // 조여 오는 긴장
    tone(196, A0 + 7, 3, 0.03, { to: 880, attack: 2.4, release: 0.04, dest: music });

    // ================= ACT VII — 접촉 · 정적 · 각성 =================
    tone(2093, TC + 0.28, 1.6, 0.045, { exp: true, attack: 0.004, dest: music });                 // 닿는 순간의 작은 빛
    tone(N.D6, TC + 1.0, 2.4, 0.016, { exp: true, dest: music });
    var AW = T.awaken;
    tone(30, TC + 1.2, AW - TC - 1.2, 0.3, { to: 62, attack: AW - TC - 1.4, release: 0.03 });
    noise(TC + 1.4, AW - TC - 1.4, 0.2, { type: 'bandpass', f0: 180, f1: 4200, q: 1.4, attack: AW - TC - 1.6, release: 0.03 });
    noise(AW - 1.1, 1.1, 0.16, { type: 'highpass', f0: 3000, attack: 1.05, release: 0.03 });
    boom(AW, 0.9, 3.4); noise(AW, 2.4, 0.4, { f0: 5200, f1: 180, exp: true });
    var Dmaj = [N.D2, N.A2, N.D3, N.Fs3, N.A3, N.D4, N.Fs4, N.A4, N.D5];
    pad(Dmaj, AW, AW + 4.6, 0.3, { attack: 0.04, release: 2.6, cut: 2400 });                       // 관현악의 타격
    pad([N.D3, N.A3, N.D4, N.Fs4, N.A4, N.D5], AW + 0.2, T.ascend + 1, 0.16, { choir: true, attack: 1.2, cut: 2800 });
    tone(N.D1, AW, T.end - AW - 2, 0.12, { attack: 0.2, release: 3 });
    [0, 0.3, 0.75, 1.35, 2.1, 3.0].forEach(function (d) { noise(AW + d, 1.7, 0.12, { type: 'bandpass', f0: 3600, f1: 260, q: 1.2, attack: 0.08, release: 1.2 }); });    // 퍼지는 파동
    [N.D5, N.Fs5, N.A5, N.B5, N.D6, N.Fs6, N.A6, N.D7].forEach(function (f, k) { bell(f, AW + 0.5 + k * 0.22, 0.045, 4); });
    noise(T.pull, 1.9, 0.05, { type: 'bandpass', f0: 600, f1: 2600, q: 3, attack: 1.4, release: 0.2 });
    noise(T.grasp, 0.5, 0.11, { type: 'highpass', f0: 5200, exp: true, attack: 0.004 }); bell(N.D6, T.grasp, 0.08, 3.5); boom(T.grasp, 0.3, 1.2);      // 움켜쥠

    // ================= ACT VIII · IX — 승천, 절대의 광휘 =================
    var AS = T.ascend, horn = { type: 'sawtooth', attack: 0.5, release: 0.8, cut: 1500, dest: music };
    pad([N.D3, N.A3, N.D4, N.Fs4, N.A4], AS, AS + 3.4, 0.13, { choir: true, attack: 1, cut: 2600 });
    pad([N.G2, N.G3, N.B3, N.D4, N.G4], AS + 3, AS + 5.9, 0.14, { choir: true, attack: 0.9, cut: 2600 });
    pad([N.A2, N.A3, N.Cs4, N.E4, N.A4], AS + 5.5, T.flash + 0.2, 0.16, { choir: true, attack: 0.9, release: 0.4, cut: 3000, swell: 1.5 });
    [[N.D4, 0, 1.6], [N.Fs4, 1.5, 1.6], [N.A4, 3, 1.6], [N.B4, 4.5, 1.2], [N.A4, 5.5, 1.2], [N.D5, 6.6, 1.6], [N.E5, 8.0, 1.8]].forEach(function (m) { pad([m[0], m[0] / 2], AS + m[1], AS + m[1] + m[2], 0.1, horn); });
    var FL = T.flash;
    noise(T.final, FL - T.final, 0.2, { f0: 240, attack: FL - T.final - 0.05, release: 0.04 });            // 팀파니 롤 · 상승음
    noise(T.final + 0.3, FL - T.final - 0.3, 0.12, { type: 'bandpass', f0: 400, f1: 5200, q: 1.5, attack: FL - T.final - 0.4, release: 0.04 });
    boom(FL, 0.85, 4); noise(FL, 2.6, 0.3, { f0: 6000, f1: 200, exp: true });
    pad([N.D2, N.A2, N.D3, N.Fs3, N.A3, N.D4, N.Fs4, N.A4, N.D5, N.Fs5], FL, T.end, 0.3, { attack: 0.05, release: 4.2, cut: 3200 });
    pad([N.D3, N.A3, N.D4, N.Fs4, N.A4, N.D5], FL, T.end, 0.15, { choir: true, attack: 0.3, release: 4.2, cut: 3200 });
    [N.D6, N.A6, N.D7, N.Fs6].forEach(function (f, k) { bell(f, FL + 0.02 + k * 0.05, 0.075, 6.5); });       // 눈부신 종
    [N.A5, N.D6, N.Fs6, N.A6].forEach(function (f, k) { bell(f, T.title + 0.3 + k * 0.3, 0.035, 5); });

    // 접촉하는 순간 음악이 끊긴다 → 각성과 함께 돌아온다
    env(music.gain, [[0, 1], [A0, 1], [A0 + 1.2, 0.55], [TC - 0.02, 0.75], [TC + 0.03, 0.0], [TC + 0.25, 1], [T.end - 2.5, 1], [T.end, 0]]);
    env(fx.gain, [[0, 1], [TC - 0.02, 1], [TC + 0.03, 0], [TC + 0.25, 1], [T.end - 2, 1], [T.end, 0]]);
    env(revGain.gain, [[0, 0.7], [TC - 0.02, 0.7], [TC + 0.04, 0], [TC + 0.3, 0.7], [T.end, 0.7]]);
    return true;
  };
})(window);
