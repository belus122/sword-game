/*
 * ap-audio.js — CinematicAudio
 * ------------------------------------------------------------------
 * 두 가지 길:
 *  (1) 음원 파일이 있으면 그것을 쓴다 — magma-sword/audio/something-different.mp3 (또는 .ogg)
 *      (의도한 곡: Derpcat - Something Different (feat. Talurre). 사용 허가를 받은 파일을 직접 넣어야 한다. 이 저장소에는 들어 있지 않다.)
 *      재생 전에 실제 파형을 분석한다: 50ms 단위의 음량 · 저음 에너지 → "구간이 바뀌며 음량이 크게 뛰는 지점"을 찾고,
 *      그 지점들이 타임라인의 주요 장면(적색 각성 · 청색 각성 · 충돌 · 방출 · 완성 · 마지막 맥동)에 가장 잘 겹치는 시작 위치를 고른다.
 *      드롭 시각을 지어내지 않는다 — 전부 파일에서 잰 값이다. 결과는 audio.info 에 남는다 (?debug=1 로 화면에 표시).
 *      곡을 쓸 때는 합성 음악을 끄고 효과음만 얹는다. 화면에 곡명 · 아티스트를 표기한다.
 *  (2) 파일이 없으면 전부 Web Audio 로 그 자리에서 합성한다 (외부 음원 없음).
 *
 * 효과음: 고대의 바람 · 돌바닥 발소리 · 결정의 공명 · 깊은 기계음 · 붉은 기운의 파열음 · 푸른 결정의 차임 · 사슬 · 공간의 일그러짐 · 거대한 충격
 * 모든 소리는 타임라인과 같은 시간표(AP.T)로 한꺼번에 예약한다 → 영상과 어긋나지 않는다.
 */
(function (global) {
  'use strict';
  var AP = global.AP, T = AP.T;
  var N = { D1: 36.71, A1: 55, D2: 73.42, F2: 87.31, G2: 98, Ab2: 103.83, A2: 110, Bb2: 116.54, C3: 130.81, D3: 146.83, Eb3: 155.56, E3: 164.81, F3: 174.61, Fs3: 185, G3: 196, Ab3: 207.65, A3: 220, Bb3: 233.08, B3: 246.94, C4: 261.63, Cs4: 277.18,
    D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392, Ab4: 415.3, A4: 440, Bb4: 466.16, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, A5: 880, B5: 987.77, D6: 1174.66, E6: 1318.5, Fs6: 1479.98, A6: 1760, D7: 2349.32 };
  var TRACK = { title: 'Something Different (feat. Talurre)', artist: 'Derpcat', files: ['audio/something-different.mp3', 'audio/something-different.ogg'] };
  // 곡의 "큰 전환"이 얹히면 좋은 장면과 그 무게
  var CUES = [[T.crimson, 1.0, '적색 사도의 각성'], [T.blue + 0.6, 0.7, '청색 사도의 각성'], [T.conflict, 0.8, '두 사도의 대치'], [T.collide, 1.0, '충돌'], [T.release, 0.9, '방출 · 변형'], [T.formed, 0.8, '완성'], [T.pulse, 0.7, '마지막 맥동']];

  AP.Audio = function () { this.ctx = null; this.nodes = []; this.buffer = null; this.info = null; };
  AP.Audio.TRACK = TRACK;

  // ---- 음원 불러오기 + 분석 (재생 전에 한 번) -----------------------
  AP.Audio.prototype.loadTrack = function () {
    var self = this, OAC = global.OfflineAudioContext || global.webkitOfflineAudioContext;
    if (!OAC || !global.fetch || location.protocol === 'file:') return Promise.resolve(null);
    function attempt(i) {
      if (i >= TRACK.files.length) return Promise.resolve(null);
      return fetch(TRACK.files[i]).then(function (r) { if (!r.ok) throw new Error('없음'); return r.arrayBuffer(); })
        .then(function (ab) { return new Promise(function (res, rej) { new OAC(2, 2, 44100).decodeAudioData(ab, res, rej); }); })
        .then(function (buf) { self.buffer = buf; self.info = analyse(buf); self.info.file = TRACK.files[i]; return self.info; })
        .catch(function () { return attempt(i + 1); });
    }
    return attempt(0);
  };
  function analyse(buf) {
    var sr = buf.sampleRate, a = buf.getChannelData(0), b = buf.numberOfChannels > 1 ? buf.getChannelData(1) : a, hop = Math.floor(sr * 0.05), n = Math.floor(a.length / hop);
    var L = new Float32Array(n), lp = 0, k = 1 - Math.exp(-6.2832 * 150 / sr), i, j, p = 0;
    for (i = 0; i < n; i++) {           // 음량 + 저음(150Hz 아래) 에너지
      var sum = 0, low = 0;
      for (j = 0; j < hop; j++, p++) { var s = (a[p] + b[p]) * 0.5; lp += (s - lp) * k; sum += s * s; low += lp * lp; }
      L[i] = Math.sqrt(sum / hop) + 1.5 * Math.sqrt(low / hop);
    }
    var pre = new Float32Array(n + 1); for (i = 0; i < n; i++) pre[i + 1] = pre[i] + L[i];
    function mean(i0, i1) { i0 = Math.max(0, i0); i1 = Math.min(n, i1); return i1 > i0 ? (pre[i1] - pre[i0]) / (i1 - i0) : 0; }
    var W = 60, score = new Float32Array(n), mx = 0;                    // 앞뒤 3초의 평균 음량 차 = 구간이 바뀌는 정도
    for (i = 0; i < n; i++) { score[i] = mean(i, i + W) - mean(i - W, i); if (score[i] > mx) mx = score[i]; }
    var onsets = [];
    for (i = 4; i < n - 4; i++) {
      if (score[i] < mx * 0.3) continue;
      var peak = true; for (j = -40; j <= 40; j++) if (i + j >= 0 && i + j < n && score[i + j] > score[i]) { peak = false; break; }
      if (peak) onsets.push({ t: +(i * 0.05).toFixed(2), score: +(score[i] / mx).toFixed(3) });
    }
    // 빠르기: 음량 증가분의 자기상관 (60~180 BPM)
    var flux = new Float32Array(n); for (i = 1; i < n; i++) flux[i] = Math.max(0, L[i] - L[i - 1]);
    var best = 0, bpm = 0;
    for (var lag = 7; lag <= 20; lag++) { var c = 0; for (i = lag; i < n; i++) c += flux[i] * flux[i - lag]; if (c > best) { best = c; bpm = 60 / (lag * 0.05); } }
    // 시작 위치: 큰 전환들이 주요 장면에 가장 잘 겹치도록
    var dur = buf.duration, cand = [0], bestOff = 0, bestFit = -1;
    onsets.forEach(function (o) { CUES.forEach(function (c) { cand.push(o.t - c[0]); }); });
    cand.forEach(function (off) {
      if (off < -4 || off + T.end > dur + 1) return;
      var fit = 0;
      onsets.forEach(function (o) { var m = 0; CUES.forEach(function (c) { var d = (o.t - off - c[0]) / 0.6; m = Math.max(m, c[1] * Math.exp(-d * d)); }); fit += o.score * m; });
      if (fit > bestFit + 1e-6) { bestFit = fit; bestOff = off; }
    });
    var matched = [];
    onsets.forEach(function (o) { CUES.forEach(function (c) { if (Math.abs(o.t - bestOff - c[0]) < 0.6) matched.push({ cue: c[2], cinematic: c[0], track: o.t }); }); });
    return { duration: +dur.toFixed(2), bpm: Math.round(bpm), onsets: onsets, offset: +bestOff.toFixed(2), fit: +bestFit.toFixed(3), matched: matched, usable: dur >= 60 };
  }

  AP.Audio.prototype.prepare = function () {
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return Promise.reject(new Error('Web Audio 없음'));
    if (!this.ctx) this.ctx = new AC();
    return this.ctx.resume();
  };
  AP.Audio.prototype.stop = function () {
    var c = this.ctx; this.ctx = null; this.nodes = [];
    if (!c) return;
    try { this.master.gain.cancelScheduledValues(c.currentTime); this.master.gain.setTargetAtTime(0, c.currentTime, 0.05); } catch (e) { /* 이미 닫힘 */ }
    setTimeout(function () { try { c.close(); } catch (e) { /* 무시 */ } }, 250);
  };
  AP.Audio.prototype.usingTrack = function () { return !!(this.buffer && this.info && this.info.usable); };

  AP.Audio.prototype.start = function (offset) {
    var ctx = this.ctx; if (!ctx || ctx.state !== 'running') return false;
    var off = offset || 0, base = ctx.currentTime + 0.08, rnd = AP.rng(9022), i, useTrack = this.usingTrack();
    function at(t) { return base + Math.max(0, t - off); }
    function live(t1) { return t1 > off; }

    // ---- 버스: 마스터 ← (음악 + 효과음 + 잔향) -----------------------
    var master = this.master = ctx.createGain(); master.gain.value = 0.9;
    var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.3;
    master.connect(comp); comp.connect(ctx.destination);
    var music = ctx.createGain(), fx = ctx.createGain(); music.connect(master); fx.connect(master);
    var rev = ctx.createConvolver(), revGain = ctx.createGain(); revGain.gain.value = 0.75;
    (function () {                       // 탁 트인 거대한 폐허의 잔향 (감쇠하는 잡음으로 만든 충격 응답)
      var len = Math.floor(ctx.sampleRate * 5), buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (var ch = 0; ch < 2; ch++) { var d = buf.getChannelData(ch), lp = 0; for (var k = 0; k < len; k++) { var e = Math.pow(1 - k / len, 2.8); lp += ((Math.random() * 2 - 1) - lp) * (0.22 + 0.6 * e); d[k] = lp * e; } }
      rev.buffer = buf;
    })();
    rev.connect(revGain); revGain.connect(master);
    var mSend = ctx.createGain(); mSend.gain.value = 0.55; music.connect(mSend); mSend.connect(rev);
    var fSend = ctx.createGain(); fSend.gain.value = 0.4; fx.connect(fSend); fSend.connect(rev);
    var noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = noiseBuf.getChannelData(0);
    for (i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    function env(p, pts) { var first = true; pts.forEach(function (q) { if (first) { p.setValueAtTime(q[1], at(q[0])); first = false; } else p.linearRampToValueAtTime(q[1], Math.max(at(q[0]), base + 0.001)); }); }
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
    function bell(f, t0, peak, decay, dest) { [[1, 1], [2.76, 0.42], [5.4, 0.2], [8.93, 0.08]].forEach(function (p) { tone(f * p[0], t0, decay / Math.sqrt(p[0]), peak * p[1], { exp: true, attack: 0.004, dest: dest || fx }); }); }      // 결정 · 종: 비화성 배음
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
      if (o.choir) {
        var f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(), mix = ctx.createGain();
        f1.type = f2.type = 'bandpass'; f1.frequency.value = 720; f1.Q.value = 3; f2.frequency.value = 1180; f2.Q.value = 4; mix.gain.value = 1.6;
        lp.connect(f1); lp.connect(f2); f1.connect(mix); f2.connect(mix); mix.connect(g);
      } else lp.connect(g);
      g.connect(o.dest || music);
    }
    function boom(t0, peak, dur) { tone(88, t0, dur || 2.2, peak, { to: 26, exp: true, attack: 0.008 }); noise(t0, (dur || 2.2) * 0.7, peak * 0.5, { f0: 1800, f1: 120, exp: true }); }
    function loopNoise(type, freq, q, pts, dest) {
      var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
      env(g.gain, pts); s.connect(f); f.connect(g); g.connect(dest || fx); s.start(base); s.stop(at(pts[pts.length - 1][0]) + 0.5);
      return f;
    }
    function drum(t0, peak) { tone(70, t0, 0.5, peak, { to: 34, exp: true, attack: 0.004, dest: music }); noise(t0, 0.25, peak * 0.4, { f0: 700, f1: 120, exp: true, dest: music }); }

    var FZ = T.freeze, PU = T.pulse;

    // ================= 효과음 (곡을 쓰든 안 쓰든 깔린다) =================
    // 고대의 바람 — 탁 트인 폐허를 지나는 낮은 바람과 높은 숨결
    var wind = loopNoise('bandpass', 380, 0.5, [[0, 0], [1.8, 0.2], [10, 0.16], [24, 0.1], [36, 0.07], [60, 0.12], [72, 0.08], [FZ - 0.05, 0.08], [FZ + 0.02, 0], [T.end, 0]]);
    var lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.12; lg.gain.value = 160; lfo.connect(lg); lg.connect(wind.frequency); lfo.start(base); lfo.stop(at(T.end) + 1);
    loopNoise('highpass', 2800, 0.4, [[0, 0], [2.4, 0.012], [20, 0.008], [36, 0.004], [FZ, 0.004], [FZ + 0.02, 0], [T.end, 0]]);
    // 돌바닥 발소리
    AP.cam.steps.forEach(function (s) {
      var v = Math.min(1, s.speed / 1.5), dais = s.z < 12.5;
      noise(s.t, 0.1, 0.12 * v, { f0: dais ? 1700 : 1200, f1: 260, exp: true, attack: 0.003 }); tone(dais ? 78 : 66, s.t, 0.12, 0.1 * v, { to: 42, exp: true, attack: 0.004 });
      noise(s.t + 0.012, 0.03, 0.03 * v, { type: 'highpass', f0: 3200, exp: true, attack: 0.002 });
    });
    // 결정의 공명: 길을 따라 구조물이 켜질 때마다
    var penta = [N.D5, N.F5, N.A5, N.C5 * 2, N.D6, N.E6];
    for (i = 0; i < 26; i++) bell(penta[Math.floor(rnd() * 6)], 6 + i * 0.68 + rnd() * 0.3, 0.012 + rnd() * 0.014, 2.6);
    bell(N.A2 * 2, 2.6, 0.045, 8); bell(N.D3, 6.4, 0.05, 8);                                    // 먼 곳의 울림
    for (i = 0; i < 12; i++) tone(2600 + rnd() * 2600, T.gather + i * 0.5 + rnd() * 0.3, 0.5, 0.008 + rnd() * 0.008, { exp: true, attack: 0.003 });      // 검으로 모이는 빛알
    // 저음의 떨림 (II 후반부터) → 봉인이 켜지는 소리
    loopNoise('lowpass', 70, 1.4, [[T.rumble, 0], [T.rumble + 3, 0.3], [T.sealOn, 0.34], [T.crimson, 0.2], [T.conflict, 0.3], [T.float, 0.36], [T.formed, 0.3], [FZ - 0.05, 0.2], [FZ + 0.02, 0], [T.end, 0]]);
    tone(41, T.rumble, T.crimson - T.rumble, 0.1, { attack: 6, release: 0.4 });
    bell(N.D5, T.sealOn, 0.07, 6); bell(N.A5, T.sealOn + 0.1, 0.05, 6); noise(T.sealOn, 3.4, 0.07, { type: 'bandpass', f0: 400, f1: 3600, q: 3, attack: 1.6, release: 1.4 });
    for (i = 0; i < 12; i++) bell(N.D5 * Math.pow(2, [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24, 27][i] / 12), T.sealOn + 0.8 + i * 0.17, 0.03, 1.6);
    // 깊은 기계음: 거대한 고리가 덜컹이며 깨어나 돌기 시작한다
    [0, 0.5, 1.1, 1.6].forEach(function (d, k) { var t = T.mech + d; noise(t, 0.4, 0.13, { f0: 200, q: 2, attack: 0.02, release: 0.1 }); boom(t, 0.3 + k * 0.04, 1.2); bell(150 + k * 26, t, 0.08, 1.2); });
    var gear = loopNoise('lowpass', 120, 1.3, [[T.mech, 0], [T.mech + 1.6, 0.4], [T.crimson, 0.26], [T.conflict, 0.2], [T.shatter, 0.3], [T.float, 0.14], [FZ - 0.05, 0.1], [FZ + 0.02, 0], [T.end, 0]]);
    var wob = ctx.createOscillator(), wg = ctx.createGain(); wob.frequency.value = 5.5; wg.gain.value = 36; wob.connect(wg); wg.connect(gear.frequency); wob.start(at(T.mech)); wob.stop(at(T.end) + 0.5);
    for (i = 0; i < 20; i++) { var gt = T.mech + 2 + i * 1.3; if (gt < T.float) noise(gt, 0.07, 0.035, { type: 'bandpass', f0: 1500 + (i % 3) * 500, q: 3, exp: true }); }      // 톱니가 물리는 소리
    // 붉은 기운: 충격 + 파열음 (거칠고 불규칙)
    function crackle(t0, t1, level) { for (var t = t0; t < t1; t += 0.05 + rnd() * 0.22) noise(t, 0.04 + rnd() * 0.07, level * (0.4 + rnd()), { type: 'highpass', f0: 1800 + rnd() * 3000, q: 1, exp: true, attack: 0.001 }); }
    boom(T.crimson, 0.85, 3.4); noise(T.crimson, 2.6, 0.34, { f0: 4600, f1: 160, exp: true }); tone(N.D2, T.crimson, 5, 0.16, { type: 'sawtooth', attack: 0.05, exp: true });
    crackle(T.crimson, T.blue, 0.05); crackle(T.conflict, T.formed, 0.045);
    tone(52, T.crimson + 1, T.crimsonPulse - T.crimson - 1, 0.16, { to: 70, attack: 6, release: 0.05 });
    noise(T.crimsonRaise, T.crimsonPulse - T.crimsonRaise, 0.2, { type: 'bandpass', f0: 200, f1: 3000, q: 1.5, attack: T.crimsonPulse - T.crimsonRaise - 0.05, release: 0.04 });
    boom(T.crimsonPulse, 1.0, 3.6); noise(T.crimsonPulse, 2.8, 0.42, { f0: 5200, f1: 160, exp: true });
    // 푸른 결정: 맑은 차임 (정연하고 규칙적)
    boom(T.blue + 0.6, 0.5, 3); noise(T.blue + 0.6, 2.2, 0.16, { type: 'highpass', f0: 5200, exp: true });
    [N.A5, N.E6, N.A6, N.E6 * 2, N.A6 * 2].forEach(function (f, k) { bell(f, T.blue + 0.6 + k * 0.12, 0.07, 6); });
    for (i = 0; i < 22; i++) bell([N.A5, N.B5, N.E6, N.Fs6, N.A6][i % 5] * (i % 7 === 6 ? 2 : 1), T.blue + 2 + i * 0.5, 0.03, 3.2);
    for (i = 0; i < 9; i++) { noise(T.blueForm + i * 0.55, 0.5, 0.05, { type: 'bandpass', f0: 2400 + i * 260, q: 6, exp: true, attack: 0.01 }); bell(N.E6 * (1 + i * 0.06), T.blueForm + i * 0.55, 0.02, 1.4); }      // 결정이 자라는 소리 · 날개가 펼쳐지는 소리
    // 충돌 · 공간의 일그러짐
    noise(T.formation, T.collide - T.formation, 0.24, { type: 'bandpass', f0: 180, f1: 4000, q: 1.4, attack: T.collide - T.formation - 0.05, release: 0.04 });
    boom(T.collide, 1.0, 4.2); noise(T.collide, 3, 0.45, { f0: 6000, f1: 150, exp: true });
    tone(58, T.collide, T.float - T.collide, 0.2, { to: 49, type: 'sawtooth', attack: 0.3, release: 1 });
    [0, 7, 13].forEach(function (c) { tone(180, T.collide + 0.2, T.float - T.collide, 0.03, { to: 150, detune: c * 9, attack: 1, release: 1.4 }); });      // 어긋난 음들이 서로 맥놀이한다
    var warp = loopNoise('bandpass', 900, 8, [[T.collide, 0], [T.collide + 0.4, 0.2], [T.float, 0.12], [T.release, 0.2], [T.formed, 0.16], [T.formed + 0.6, 0], [T.end, 0]]);
    var wl = ctx.createOscillator(), wlg = ctx.createGain(); wl.frequency.value = 0.7; wlg.gain.value = 600; wl.connect(wlg); wlg.connect(warp.frequency); wl.start(at(T.collide)); wl.stop(at(T.formed) + 1);
    // 봉인이 깨지고 사슬이 솟는다
    boom(T.shatter, 0.6, 2.4); for (i = 0; i < 10; i++) noise(T.shatter + i * 0.34 + rnd() * 0.2, 0.3, 0.1, { f0: 900, f1: 200, exp: true, attack: 0.004 });
    for (var ct = T.chains; ct < T.float + 2; ct += 0.09 + rnd() * 0.08) { noise(ct, 0.05, 0.05, { type: 'bandpass', f0: 3200 + rnd() * 2600, q: 9, exp: true, attack: 0.001 }); if (rnd() > 0.6) bell(900 + rnd() * 900, ct, 0.02, 0.5); }
    [T.chains + 1.8, T.chains + 3.4].forEach(function (t) { boom(t, 0.4, 1.4); bell(220, t, 0.1, 2); });                      // 사슬이 팽팽해진다
    // 수렴: 검이 떠오르고, 두 힘이 쏟아져 들어온다
    bell(N.D6, T.float, 0.06, 5); tone(N.D5, T.float, 3, 0.03, { to: N.D6, attack: 2.4, release: 0.2 });
    noise(T.float + 0.4, T.release - T.float - 0.4, 0.2, { type: 'bandpass', f0: 240, f1: 5000, q: 1.2, attack: T.release - T.float - 0.5, release: 0.04 });
    boom(T.release, 1.0, 3.8); noise(T.release, 3, 0.4, { f0: 6000, f1: 180, exp: true });
    [0.9, 2.2, 3.4, 4.5].forEach(function (d, k) { boom(T.transform + d, 0.5 + k * 0.06, 1.8); bell([N.D5, N.F5, N.A5, N.D6][k], T.transform + d, 0.06, 3); noise(T.transform + d, 1.6, 0.1, { type: 'bandpass', f0: 3600, f1: 300, q: 1.2, attack: 0.06, release: 1.1 }); });
    for (i = 0; i < 26; i++) noise(T.transform + i * 0.21, 0.12, 0.05 + i * 0.002, { type: 'bandpass', f0: 1200 + i * 150, q: 5, exp: true, attack: 0.002 });           // 조각이 맞물리는 금속음
    tone(110, T.transform, T.formed - T.transform, 0.05, { to: 880, attack: T.formed - T.transform - 0.1, release: 0.05 });
    boom(T.formed, 0.95, 4); noise(T.formed, 2.6, 0.3, { f0: 6500, f1: 220, exp: true }); [N.D6, N.A6, N.D7].forEach(function (f, k) { bell(f, T.formed + k * 0.05, 0.07, 6); });
    // 움켜쥠
    noise(T.grasp - 1, 1, 0.05, { type: 'bandpass', f0: 500, f1: 2400, q: 3, attack: 0.9, release: 0.05 });
    noise(T.grasp, 0.5, 0.11, { type: 'highpass', f0: 5200, exp: true, attack: 0.004 }); bell(N.D6, T.grasp, 0.08, 3); boom(T.grasp, 0.34, 1.2);
    // 마지막: 정적 → 백금빛 맥동의 타격
    noise(PU - 0.28, 0.28, 0.09, { type: 'highpass', f0: 2400, f1: 9000, attack: 0.26, release: 0.02, dest: master });
    boom(PU, 1.0, 4.4); noise(PU, 2.8, 0.34, { f0: 7000, f1: 200, exp: true });
    [N.D6, N.Fs6, N.A6, N.D7].forEach(function (f, k) { bell(f, PU + 0.02 + k * 0.05, 0.08, 7); });
    [N.A5, N.D6, N.Fs6].forEach(function (f, k) { bell(f, T.title + 0.25 + k * 0.28, 0.035, 5); });

    // ================= 음악 =================
    if (useTrack) {
      // 실제 곡: 분석으로 고른 위치에서 시작한다 (info.offset < 0 이면 그만큼 늦게 들어온다)
      var info = this.info, src = ctx.createBufferSource(), tg = ctx.createGain(), o0 = info.offset;
      src.buffer = this.buffer; src.connect(tg); tg.connect(master);
      var startT = Math.max(0, -o0), into = Math.max(0, o0) + Math.max(0, off - startT);
      env(tg.gain, [[0, 0], [startT, 0], [startT + 1.6, 0.85], [T.end - 1.6, 0.85], [T.end - 0.1, 0]]);
      src.start(at(startT), into); src.stop(at(T.end) + 0.3);
      fx.gain.value = 0.55;
    } else {
      // 합성 음악 — D 단조의 정적에서 출발해, 두 사도의 주제가 부딪치고, 마지막에 D 장조로 열린다
      // I~III: 신비 · 탐색 · 발견
      tone(N.D1, 1, T.crimson - 1, 0.1, { attack: 5, release: 0.3, dest: music }); tone(N.D2, 3, T.crimson - 3, 0.04, { attack: 6, release: 0.3, dest: music });
      pad([N.D3, N.A3, N.D4, N.F4], 1.6, 13, 0.06, { choir: true, attack: 4, cut: 1300 });
      pad([N.Bb2, N.F3, N.Bb3, N.D4, N.F4], 12, 19, 0.07, { choir: true, attack: 2.5, cut: 1500 });
      pad([N.C3, N.G3, N.C4, N.E4, N.G4], 18, 24.5, 0.075, { choir: true, attack: 2.5, cut: 1700 });
      pad([N.D3, N.A3, N.D4, N.F4, N.A4], 24, 31, 0.085, { choir: true, attack: 2.5, cut: 1900 });
      pad([N.G2, N.D3, N.G3, N.Bb3, N.D4], 30, T.crimson + 0.3, 0.1, { choir: true, attack: 2, release: 0.5, cut: 2200, swell: 1.5 });
      [[N.A4, 4], [N.D5, 6.2], [N.F5, 8.4], [N.E5, 10.2], [N.D5, 13], [N.F5, 15.4], [N.A5, 17.6], [N.G5, 19.6], [N.E5, 22], [N.F5, 25], [N.A5, 27], [N.D6, 29.2]].forEach(function (m) { bell(m[0], m[1], 0.04, 5, music); });      // 느린 결정 선율
      pad([N.D2, N.A2, N.D3], 28, T.crimson, 0.012, { attack: 2, release: 0.1, cut: 400, cut1: 2800, swell: 7 });                // 조여 오는 현
      // IV: 적색 — 낮은 금관의 불협 (D · Ab 의 삼온음), 무거운 북
      var CR = T.crimson;
      pad([N.D2, N.Ab2, N.D3, N.Ab3, N.Eb4], CR, CR + 5, 0.3, { attack: 0.04, release: 3, cut: 1700 });
      pad([N.D2, N.A2, N.D3, N.F3, N.Ab3], CR + 2, T.crimsonPulse + 0.2, 0.14, { attack: 2, release: 0.3, cut: 1300, cut1: 2600, swell: 1.7 });
      [[N.D3, 2], [N.Eb3, 4], [N.D3, 5.4], [N.F3, 6.6], [N.Ab3, 8], [N.A3, 9.2]].forEach(function (m) { pad([m[0], m[0] / 2], CR + m[1], CR + m[1] + 1.5, 0.13, { type: 'sawtooth', attack: 0.3, release: 0.6, cut: 1100 }); });
      for (i = 0; i < 9; i++) drum(CR + 1.5 + i * 1.02, 0.34 + i * 0.03);
      pad([N.D2, N.Ab2, N.D3, N.F3, N.Ab3, N.D4], T.crimsonPulse, T.blue + 0.6, 0.3, { attack: 0.03, release: 1.4, cut: 2200 });
      // V: 청색 — 높고 맑은 5도 · 합창 (A · E), 북은 쉰다
      var BL = T.blue + 0.6;
      pad([N.A3, N.E4, N.A4, N.B4, N.E5], BL, BL + 6, 0.11, { choir: true, attack: 1.6, cut: 2800 });
      pad([N.Fs3, N.Cs4, N.Fs4, N.A4, N.E5], BL + 5.2, T.both + 0.5, 0.12, { choir: true, attack: 1.6, cut: 3000 });
      [[N.E5, 1], [N.A5, 2.6], [N.B5, 4.2], [N.E6, 5.8], [N.Fs6, 7.4]].forEach(function (m) { pad([m[0]], BL + m[1], BL + m[1] + 2.4, 0.03, { type: 'sine', attack: 0.5, release: 1.2, cut: 6000 }); });
      tone(N.A1, BL, T.conflict - BL, 0.09, { attack: 1.5, release: 0.4, dest: music });
      pad([N.D3, N.A3, N.D4, N.E4, N.A4], T.both, T.conflict + 0.4, 0.13, { choir: true, attack: 1.2, release: 0.5, cut: 2600, swell: 1.4 });      // 둘이 한 화면에
      // VI: 충돌 — 두 주제가 번갈아 치고, 북이 달린다
      var CF = T.conflict;
      for (i = 0; i < 6; i++) { var ct2 = CF + i * 0.72; pad(i % 2 ? [N.A3, N.E4, N.A4, N.E5] : [N.D2, N.Ab2, N.D3, N.Ab3], ct2, ct2 + 0.9, i % 2 ? 0.14 : 0.24, { attack: 0.03, release: 0.5, cut: i % 2 ? 3200 : 1600, choir: !!(i % 2) }); }
      for (i = 0; i < 34; i++) { var dt = CF + i * 0.36; if (dt < T.float - 0.2) drum(dt, (i % 4 === 0 ? 0.42 : 0.2) * (dt < T.collide ? 0.8 : 1)); }
      pad([N.D2, N.A2, N.D3, N.F3, N.A3, N.D4, N.F4], T.collide, T.collide + 4.6, 0.32, { attack: 0.03, release: 2.6, cut: 2600 });
      pad([N.Bb2, N.F3, N.Bb3, N.D4, N.F4], T.collide + 2.4, T.chains + 1.2, 0.15, { choir: true, attack: 1, cut: 2600 });
      pad([N.C3, N.G3, N.C4, N.E4, N.G4], T.chains, T.float + 0.4, 0.17, { choir: true, attack: 1, release: 0.6, cut: 2900, swell: 1.4 });
      [[N.F4, 0], [N.G4, 1.3], [N.A4, 2.6], [N.C5, 3.9], [N.D5, 5.2]].forEach(function (m) { pad([m[0], m[0] / 2], T.collide + 2.6 + m[1], T.collide + 2.6 + m[1] + 1.5, 0.11, { type: 'sawtooth', attack: 0.3, release: 0.5, cut: 1700 }); });
      // VII: 수렴 — 한 음에서 조여들다가, 방출과 함께 상행한다
      pad([N.D3, N.A3, N.D4], T.float, T.release, 0.06, { choir: true, attack: 1, release: 0.1, cut: 1200, cut1: 3400, swell: 2.6 });
      var RL = T.release;
      pad([N.D2, N.A2, N.D3, N.F3, N.A3, N.D4, N.A4], RL, RL + 2.6, 0.3, { attack: 0.03, release: 1.2, cut: 2800 });
      pad([N.Bb2, N.Bb3, N.D4, N.F4, N.Bb4], RL + 1.6, RL + 3.4, 0.17, { choir: true, attack: 0.5, release: 0.6, cut: 3000 });
      pad([N.C3, N.C4, N.E4, N.G4, N.C5], RL + 2.9, RL + 4.7, 0.19, { choir: true, attack: 0.5, release: 0.6, cut: 3200 });
      pad([N.A2, N.A3, N.Cs4, N.E4, N.A4, N.E5], RL + 4.2, T.formed + 0.2, 0.22, { choir: true, attack: 0.5, release: 0.3, cut: 3400, swell: 1.5 });
      for (i = 0; i < 18; i++) drum(RL + i * 0.36, i % 2 ? 0.2 : 0.4);
      [[N.D4, 0], [N.F4, 1.6], [N.G4, 2.9], [N.A4, 4.2], [N.Cs4 * 2, 5.4]].forEach(function (m) { pad([m[0], m[0] / 2], RL + m[1], RL + m[1] + 1.5, 0.12, { type: 'sawtooth', attack: 0.3, release: 0.5, cut: 1900 }); });
      // VIII: 각성 — D 장조로 열린다
      var FM = T.formed;
      pad([N.D2, N.A2, N.D3, N.Fs3, N.A3, N.D4, N.Fs4, N.A4, N.D5], FM, FM + 3.4, 0.3, { attack: 0.04, release: 2, cut: 3000 });
      pad([N.D3, N.A3, N.D4, N.Fs4, N.A4, N.D5], FM + 0.2, T.grasp + 0.3, 0.14, { choir: true, attack: 1, cut: 3000 });
      pad([N.G2, N.G3, N.B3, N.D4, N.G4, N.B4], T.grasp - 0.4, FZ, 0.2, { choir: true, attack: 0.5, release: 0.06, cut: 3200, swell: 1.4 });
      [[N.Fs4, 0.6], [N.A4, 2], [N.D5, 3.3], [N.E5, 4.4]].forEach(function (m) { pad([m[0], m[0] / 2], FM + m[1], FM + m[1] + 1.4, 0.11, { type: 'sawtooth', attack: 0.3, release: 0.5, cut: 2000 }); });
      // IX: 정적, 그리고 마지막 화음
      pad([N.D2, N.A2, N.D3, N.Fs3, N.A3, N.D4, N.Fs4, N.A4, N.D5, N.Fs5], PU, T.end, 0.34, { attack: 0.04, release: 1.6, cut: 3400 });
      pad([N.D3, N.A3, N.D4, N.Fs4, N.A4, N.D5], PU, T.end, 0.16, { choir: true, attack: 0.25, release: 1.6, cut: 3400 });
      tone(N.D1, PU, T.end - PU, 0.16, { attack: 0.05, release: 1.4, dest: music });
      env(music.gain, [[0, 1], [FZ - 0.04, 1], [FZ + 0.03, 0], [PU - 0.02, 0], [PU + 0.01, 1], [T.end - 1.2, 1], [T.end - 0.05, 0]]);
    }
    // 모든 것이 멈추는 순간 효과음과 잔향도 끊긴다 → 맥동과 함께 돌아온다
    var fxLevel = useTrack ? 0.55 : 1;
    env(fx.gain, [[0, fxLevel], [FZ - 0.04, fxLevel], [FZ + 0.03, 0], [PU - 0.02, 0], [PU + 0.01, fxLevel], [T.end - 1.2, fxLevel], [T.end - 0.05, 0]]);
    env(revGain.gain, [[0, 0.75], [FZ - 0.04, 0.75], [FZ + 0.04, 0.05], [PU - 0.02, 0.05], [PU + 0.02, 0.75], [T.end, 0.75]]);
    return true;
  };
})(window);
