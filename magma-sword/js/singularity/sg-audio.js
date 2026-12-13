/*
 * sg-audio.js — 소리 (전부 합성: 외부 파일 없음). 악보 = [시각, 함수] 목록이고, 재생 중 조금씩 앞당겨 예약한다.
 * ------------------------------------------------------------------
 *   new SG.Audio().prepare() → start() / stop()
 *   0 GALLERY    옅은 공기 소리와 높은 음 하나
 *   3 PULL       바람이 휘몰아치며 낮은 드론이 깔리고, 시간 지연을 따라 음이 계속 낮아진다 (55Hz → 23Hz)
 *   13 ~ 37      검이 찢길 때마다(SG.BREAKS) 금속성 음 — 단계가 오를수록 더 낮고 더 길다. +24 는 멎어 가는 맥박
 *   38           지평선 — 빨려 들어가는 소리 끝에 완전한 무음 (잔향까지 끊는다)
 *   39.4 ~ 48.5  한 점의 빛 → 모여드는 상승음 → 탄생의 충격 → 광자 고리의 높은 음 → 문양마다 종소리 하나씩
 */
(function (global) {
  'use strict';
  var SG = global.SG, T = SG.T;
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  SG.Audio = function () { this.ctx = null; this.timer = 0; this.out = null; };
  SG.Audio.prototype.prepare = function () {
    if (!this.ctx) { var AC = global.AudioContext || global.webkitAudioContext; if (!AC) return Promise.reject(new Error('no audio')); this.ctx = new AC(); }
    return this.ctx.state === 'suspended' ? this.ctx.resume() : Promise.resolve();
  };
  SG.Audio.prototype.stop = function () {
    clearInterval(this.timer); this.timer = 0;
    if (this.out) { var o = this.out, c = this.ctx; try { o.gain.cancelScheduledValues(c.currentTime); o.gain.setTargetAtTime(0, c.currentTime, 0.02); } catch (e) {} setTimeout(function () { try { o.disconnect(); } catch (e2) {} }, 200); this.out = null; }
  };
  SG.Audio.prototype.start = function (ahead, ctxO) {
    var ctx = ctxO || this.ctx, self = this; if (!ctx) return 0;
    ahead = ahead || 1.5;
    var out = ctx.createGain(), bus = ctx.createGain(), lim = ctx.createDynamicsCompressor(), rev = ctx.createConvolver(), revG = ctx.createGain(), i, ch, rr = SG.rng(2500);
    out.gain.value = 0.6; lim.threshold.value = -10; lim.ratio.value = 16; lim.attack.value = 0.004; lim.release.value = 0.25;
    var ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 5), ctx.sampleRate);          // 길고 어두운 잔향 (넓은 공간)
    for (ch = 0; ch < 2; ch++) { var d = ir.getChannelData(ch); for (i = 0; i < d.length; i++) d[i] = (rr() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); }
    rev.buffer = ir; revG.gain.value = 0.6; rev.connect(revG); revG.connect(bus); bus.connect(lim); lim.connect(out); out.connect(ctx.destination);
    var nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0); for (i = 0; i < nd.length; i++) nd[i] = rr() * 2 - 1;
    if (!ctxO) this.out = out;
    var t0 = ctx.currentTime + 0.08;

    function tone(at, f, dur, o) {
      o = o || {}; var osc = ctx.createOscillator(), g = ctx.createGain(), a = o.a || 0.01, rl = o.r || 0.08, pk = o.g || 0.05, src = osc;
      osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(f, at); if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, at + dur);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(pk, at + a);
      if (o.decay) g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(dur, a + 0.02)); else { g.gain.setValueAtTime(pk, at + Math.max(a, dur)); g.gain.linearRampToValueAtTime(0, at + Math.max(a, dur) + rl); }
      if (o.lp) { var fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(o.lp, at); if (o.lpTo) fl.frequency.exponentialRampToValueAtTime(o.lpTo, at + dur); osc.connect(fl); src = fl; }
      src.connect(g); g.connect(bus); if (o.send) { var s = ctx.createGain(); s.gain.value = o.send; g.connect(s); s.connect(rev); }
      osc.start(at); osc.stop(at + Math.max(a, dur) + rl + 0.05);
    }
    function noise(at, dur, o) {
      o = o || {}; var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), a = o.a || 0.01, rl = o.r || 0.05, pk = o.g || 0.05;
      s.buffer = nb; s.loop = true; f.type = o.type || 'lowpass'; f.frequency.setValueAtTime(o.f0 || 1000, at); if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, at + dur); f.Q.value = o.q || 0.7;
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(pk, at + a);
      if (o.decay) g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(dur, a + 0.02)); else { g.gain.setValueAtTime(pk, at + Math.max(a, dur)); g.gain.linearRampToValueAtTime(0, at + Math.max(a, dur) + rl); }
      s.connect(f); f.connect(g); g.connect(bus); if (o.send) { var sd = ctx.createGain(); sd.gain.value = o.send; g.connect(sd); sd.connect(rev); }
      s.start(at, rr() * 1.5); s.stop(at + Math.max(a, dur) + rl + 0.05);
    }
    // 금속이 찢기는 소리: 어긋난 배음의 종소리가 아래로 휘며 길게 남는다 (k = 0 ~ 8, 클수록 낮고 길다)
    function rend(at, k) {
      var f = hz(69 - k * 3.5), dur = 2.6 + k * 0.35, g = 0.05 + 0.006 * k;
      [1, 2.76, 5.4, 8.93].forEach(function (p, j) { tone(at, f * p, dur / (1 + j * 0.8), { to: f * p * 0.62, g: g / (1 + j * 1.3), decay: 1, send: 0.9 }); });
      noise(at, 1.0 + 0.12 * k, { g: 0.06, type: 'bandpass', f0: 2400 - 200 * k, f1: 180, q: 2.5, decay: 1, send: 0.7 });
      tone(at, 70 - 3 * k, 1.8, { to: 28, g: 0.13, decay: 1 });
    }
    function mute(at, a, b) { bus.gain.setValueAtTime(1, at + a - 0.02); bus.gain.linearRampToValueAtTime(0, at + a); bus.gain.setValueAtTime(0, at + b - 0.02); bus.gain.linearRampToValueAtTime(1, at + b); }

    function boom(at, g, dur) { tone(at, 62, dur, { to: 24, g: g, decay: 1, send: 0.3 }); noise(at, dur * 0.6, { g: g * 0.45, f0: 3200, f1: 100, decay: 1, send: 0.4 }); }
    function bell(at, m, g, dur) { var f = hz(m); tone(at, f, dur, { g: g, decay: 1, send: 0.9 }); tone(at, f * 2.76, dur * 0.4, { g: g * 0.2, decay: 1, send: 0.6 }); tone(at, f * 5.4, dur * 0.18, { g: g * 0.07, decay: 1 }); }

    var ev = [];
    function E(tt, fn) { ev.push([tt, fn]); }
    E(0, function (at) { mute(at, T.dark + 0.02, T.spark - 0.05); bus.gain.setValueAtTime(1, at + T.end - 1.2); bus.gain.linearRampToValueAtTime(0, at + T.end - 0.05); });
    // 0 GALLERY
    E(0, function (at) { noise(at, T.pull + 0.5, { g: 0.01, type: 'highpass', f0: 5000, a: 0.6, r: 0.6 }); bell(at + 0.3, 93, 0.012, 3); });
    // 3 PULL ~ 38: 휘몰아치는 바람 → 드론 (시간 지연을 따라 계속 낮아진다)
    E(T.pull, function (at) {
      var dur = T.dark - T.pull;
      noise(at, 6.5, { g: 0.07, type: 'bandpass', f0: 260, f1: 2600, q: 1.2, a: 1.8, r: 1.2, send: 0.4 });
      boom(at + 0.1, 0.18, 2.5);
      tone(at, 55, dur, { to: 23, type: 'sawtooth', g: 0.085, a: 3, r: 0.05, lp: 150, lpTo: 70 });
      tone(at, 55.4, dur, { to: 23.2, type: 'sawtooth', g: 0.07, a: 4, r: 0.05, lp: 170, lpTo: 70 });
      tone(at, 82.5, dur, { to: 34.5, g: 0.04, a: 5, r: 0.05 });
      noise(at, dur, { g: 0.05, type: 'bandpass', f0: 420, f1: 60, q: 0.8, a: 6, r: 0.05, send: 0.3 });
    });
    E(T.accretion, function (at) { boom(at, 0.22, 3); tone(at, 110, T.dark - T.accretion, { to: 30, type: 'triangle', g: 0.03, a: 3, r: 0.05, send: 0.5 }); });
    SG.BREAKS.forEach(function (x, k) { E(x, function (at) { rend(at, k); }); });
    // 마지막 검: 멎어 가는 맥박
    for (var x = 33, gap = 0.35; x < 37.4; x += gap, gap *= 1.16) (function (x) { E(x, function (at) { tone(at, 46, 0.4, { to: 30, g: 0.16, decay: 1 }); }); })(x);
    // 지평선: 빨려 드는 소리 → 38초에 뚝 끊긴다
    E(T.dark - 2.4, function (at) { noise(at, 2.4, { g: 0.09, type: 'bandpass', f0: 180, f1: 3800, q: 1.4, a: 2.3, r: 0.02, send: 0.2 }); tone(at, 70, 2.4, { to: 380, g: 0.05, a: 2.3, r: 0.02 }); });
    // 39.4 한 점의 빛 → 모여드는 상승음 → 43.5 탄생
    E(T.spark, function (at) { bell(at, 105, 0.02, 2.5); });
    E(T.gather, function (at) {
      var dur = T.born - T.gather;
      noise(at, dur, { g: 0.07, type: 'highpass', f0: 400, f1: 7000, a: dur * 0.95, r: 0.03, send: 0.6 });
      tone(at, 82, dur, { to: 330, type: 'sawtooth', g: 0.035, a: dur * 0.9, r: 0.03, lp: 400, lpTo: 3000, send: 0.4 });
      tone(at, 123, dur, { to: 495, g: 0.025, a: dur * 0.9, r: 0.03, send: 0.5 });
    });
    E(T.born, function (at) { boom(at, 0.55, 3.5); noise(at, 1.2, { g: 0.08, type: 'highpass', f0: 4500, decay: 1, send: 0.6 }); tone(at, 41, T.ring - T.born, { g: 0.06, a: 0.05, r: 0.5, send: 0.2 }); });
    // 48.5 광자 고리 점등: 높은 음 · 낮은 울림
    E(T.ring, function (at) { tone(at, hz(98), 7, { g: 0.07, decay: 1, send: 1 }); tone(at, hz(98) * 2.005, 4, { g: 0.012, decay: 1, send: 1 }); boom(at, 0.35, 3); });
    // 49.2 ~ 52.5 문양이 켜질 때마다 종소리 (낮은 단계의 색부터 — sg-sword 의 uLit 순서와 같다)
    [74, 76, 79, 81, 83, 86, 88, 91, 93].forEach(function (m, k) { E(T.veins + (T.awake - T.veins) * k / 10, function (at) { bell(at, m, 0.03, 3.2); }); });
    // 52.5 각성: 넓은 화음이 끝까지 남는다
    E(T.awake, function (at) { [50, 57, 62, 66, 69, 74].forEach(function (m, j) { tone(at, hz(m), T.end - T.awake, { g: 0.022 / (1 + j * 0.3), a: 1.2, r: 0.3, send: 0.8, type: j < 2 ? 'triangle' : 'sine' }); }); });

    ev.sort(function (a, b) { return a[0] - b[0]; });
    var next = 0;
    function pump() { var now = ctx.currentTime - t0; while (next < ev.length && ev[next][0] < now + ahead) { var e = ev[next++]; try { e[1](t0 + e[0]); } catch (err) { console.error('[singularity audio]', e[0], err); } } if (next >= ev.length) { clearInterval(self.timer); self.timer = 0; } }
    pump(); if (!ctxO) this.timer = setInterval(pump, 250);
    return ev.length;
  };
})(window);
