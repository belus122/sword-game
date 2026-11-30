/*
 * sv-audio.js — PROJECT HELL: THE SOVEREIGN'S DOMAIN 사운드 (Web Audio 합성, 외부 음원 없음)
 *
 * 장면 모듈이 아니다. Sovereign.VOICE 와 Sovereign.Audio 를 정의하고, 감독(sv-director.js)이 부른다.
 *   prepare()  ENTER 클릭에서 호출. AudioContext 생성·재개, 목소리 파일 디코드 → 'file' | 'tts' | 'none'
 *   start()    지금이 t=0. 모든 소리를 AudioContext 시계에 Sovereign.TIMES 기준으로 예약한다
 *              (노드 수를 줄이려고 1초 앞까지만 만들어 두고 나머지는 update / 타이머가 채운다)
 *   update(t)  매 프레임. tts 모드에서 TIMES.lines 시작 시각에 speechSynthesis 로 대사를 읽는다
 *   stop()     ~8ms 안에 무음, TTS 취소, 노드 해제
 *   time()     start() 이후 오디오 시계 초 (없으면 -1)
 *   voiceMode() / describeVoice()
 *   renderOffline()  테스트용: 25초 전체 믹스(TTS 제외)를 OfflineAudioContext 로 렌더해
 *                    { rms[0.25초 창, dBFS], peak, events, maxNodes } 를 돌려준다
 *
 * 목소리 파일 (magma-sword/ 기준 상대 경로, 지금은 없음):
 *   audio/sovereign/line1.mp3  "So... you've crossed the threshold into Hell."     19.00초 시작
 *   audio/sovereign/line2.mp3  "You stand within the Sovereign's domain."          21.05초 시작
 *   audio/sovereign/line3.mp3  "You will obey. Without question. Without exception." 22.60초 시작
 *   재생 속도 0.92 로 낮춰 틀기 때문에 실제 길이는 파일 길이 / 0.92 가 된다.
 *   대사 창(1.85 / 1.40 / 1.55초)에 맞추려면 파일 길이는 최대 약 1.70 / 1.29 / 1.43초,
 *   다음 대사 직전까지 넘쳐도 되는 한계는 1.89 / 1.43 / 1.45초(마지막은 24.33초 충격 전에 끝나야 함).
 *   앞뒤 무음은 잘라서 넣을 것. 세 파일이 모두 있어야 파일 모드가 된다.
 *   가공: 피치 다운(0.92) · 저역 셸프 강조 · 약한 웨이브셰이퍼 왜곡 · 긴 잔향 + 짧은 메아리 · 낮은 그르렁 층.
 */
(function (global) {
  'use strict';
  var SV = global.Sovereign = global.Sovereign || {};
  var T = SV.TIMES;

  var VOICE = SV.VOICE = {
    files: ['audio/sovereign/line1.mp3', 'audio/sovereign/line2.mp3', 'audio/sovereign/line3.mp3'],
    tts: false,                         // 브라우저 음성 합성은 부자연스러워 끔 (자막만). true 로 되살릴 수 있다
    rate: 0.92,                         // 파일 재생 속도 (피치 다운)
    maxFileDur: [1.70, 1.29, 1.43],     // 대사 창에 맞는 파일 최대 길이 (초)
    ttsRate: 1.12
  };

  var LOOK = 0.6;                       // 몇 초 앞까지 노드를 미리 만드는가
  var WORLD_END = T.windStop;           // 12.0초: 바람·불·드론·잔향 꼬리가 한 번에 끊긴다

  // ------------------------------------------------------------------
  // 결정적 난수 / 해시 / 값 노이즈
  // ------------------------------------------------------------------
  function rng(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var x = Math.imul(a ^ (a >>> 15), 1 | a);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(i, s) {
    var x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
    return x - Math.floor(x);
  }
  function vnoise(x, s) {
    var i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
    return hash(i, s) * (1 - u) + hash(i + 1, s) * u;
  }
  function ss(a, b, x) { var k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); }

  // ------------------------------------------------------------------
  // 절차적 음원 버퍼 (샘플레이트별로 한 번만 만든다)
  // ------------------------------------------------------------------
  var assetCache = {};
  function makeBuf(sr, chans) {
    var b = new AudioBuffer({ numberOfChannels: chans.length, length: chans[0].length, sampleRate: sr });
    for (var c = 0; c < chans.length; c++) b.copyToChannel(chans[c], c);
    return b;
  }
  function normalize(arrs, target) {
    var m = 0, c, i;
    for (c = 0; c < arrs.length; c++) for (i = 0; i < arrs[c].length; i++) m = Math.max(m, Math.abs(arrs[c][i]));
    var k = m > 0 ? target / m : 1;
    for (c = 0; c < arrs.length; c++) for (i = 0; i < arrs[c].length; i++) arrs[c][i] *= k;
  }
  // 끝과 처음을 겹쳐 이음매 없는 루프로 만든다
  function loopify(d, xf) {
    var n = d.length - xf, o = new Float32Array(n);
    for (var i = 0; i < n; i++) o[i] = i < xf ? d[i] * (i / xf) + d[n + i] * (1 - i / xf) : d[i];
    return o;
  }
  // 감쇠 공진기를 거친 잡음 알갱이를 out 에 더한다 (나무 터짐·돌 부딪힘·속삭임 포먼트)
  function grain(out, R, start, len, freq, bw, amp, sr, wrap, kind) {
    var r = Math.exp(-Math.PI * bw / sr), c = 2 * r * Math.cos(2 * Math.PI * freq / sr), r2 = r * r;
    var y1 = 0, y2 = 0, n = out.length, px = 0, g = (1 - r) * 2;
    for (var i = 0; i < len; i++) {
      var e;
      if (kind === 1) { var p = i / len; e = Math.sin(Math.PI * p); e *= e; }      // 부드러운 알갱이
      else e = Math.exp(-i / (len * 0.25));                                         // 타격
      var x = (R() * 2 - 1);
      if (kind === 2) { var dx = x - px; px = x; x = dx; }                          // 치찰음
      var y = x * g + c * y1 - r2 * y2; y2 = y1; y1 = y;
      var k = start + i;
      if (k >= n) { if (!wrap) break; k -= n; }
      out[k] += y * e * amp;
    }
  }
  function genIR(sr, sec, t60, seed, dark) {
    var R = rng(seed), n = Math.floor(sec * sr), chans = [];
    for (var c = 0; c < 2; c++) {
      var d = new Float32Array(n), y = 0, pre = Math.floor(0.018 * sr);
      for (var i = pre; i < n; i++) {
        var t = (i - pre) / sr;
        var a = 0.25 + dark * Math.min(1, t / (sec * 0.6));                         // 꼬리일수록 어둡게
        y += (1 - a) * ((R() * 2 - 1) - y);
        d[i] = y * Math.exp(-6.91 * t / t60) * Math.min(1, t / 0.006);
      }
      for (var k = 0; k < 9; k++) {                                                 // 초기 반사
        var at = pre + Math.floor((0.006 + R() * 0.075) * sr);
        d[at] += (R() < 0.5 ? -1 : 1) * (0.35 + 0.5 * R()) * (1 - k / 12);
      }
      chans.push(d);
    }
    return makeBuf(sr, chans);
  }
  function genAssets(sr) {
    if (assetCache[sr]) return assetCache[sr];
    var R = rng(9001), A = {}, i, c, n, d, t;
    // 백색 / 갈색 잡음 루프
    var w = [];
    for (c = 0; c < 2; c++) { d = new Float32Array(Math.floor(3 * sr)); for (i = 0; i < d.length; i++) d[i] = R() * 2 - 1; w.push(d); }
    A.white = makeBuf(sr, w);
    var br = [];
    for (c = 0; c < 2; c++) {
      d = new Float32Array(Math.floor(4.1 * sr)); var l = 0;
      for (i = 0; i < d.length; i++) { l = (l + 0.02 * (R() * 2 - 1)) / 1.02; d[i] = l * 3.5; }
      br.push(loopify(d, Math.floor(0.1 * sr)));
    }
    normalize(br, 0.9); A.brown = makeBuf(sr, br);
    // 불꽃 탁탁거림 (5초 스테레오 루프)
    var cr = [];
    for (c = 0; c < 2; c++) {
      n = Math.floor(5 * sr); d = new Float32Array(n);
      for (t = 0.01; t < 5;) {
        t += -Math.log(1 - R()) / 24;
        var amp = 0.12 + 0.88 * Math.pow(R(), 3), st = Math.floor(t * sr);
        if (R() < 0.3) { if (st < n) d[st] += amp * (R() < 0.5 ? -1 : 1); if (st + 1 < n) d[st + 1] -= amp * 0.5; }
        else grain(d, R, st, Math.floor((0.002 + 0.014 * R()) * sr), 900 + 3500 * R(), 900 + 2000 * R(), amp * 3, sr, true, 0);
      }
      for (i = 0; i < n; i++) d[i] += (R() * 2 - 1) * 0.015 * (0.6 + 0.4 * Math.sin(i / sr * 2.3 + c));
      cr.push(d);
    }
    normalize(cr, 0.9); A.crackle = makeBuf(sr, cr);
    // 무너지는 잔해 (2.6초 모노): 밀도가 치솟았다가 잦아든다
    n = Math.floor(2.6 * sr); d = new Float32Array(n);
    for (t = 0.0; t < 2.55;) {
      var dens = 6 + 60 * (t < 0.55 ? t / 0.55 : Math.exp(-(t - 0.55) / 1.0));
      t += -Math.log(1 - R()) / dens;
      var envA = 0.3 + 0.7 * (t < 0.55 ? t / 0.55 : Math.exp(-(t - 0.55) / 1.3));
      var f = 140 * Math.pow(12, R());
      grain(d, R, Math.floor(t * sr), Math.floor((0.02 + 0.12 * (300 / f)) * sr), f, f * 0.25, envA * (0.3 + 0.7 * R()) * 4, sr, false, 0);
    }
    for (i = 0; i < 9; i++) grain(d, R, Math.floor(R() * 2.0 * sr), Math.floor(0.35 * sr), 55 + 90 * R(), 30, 9, sr, false, 0);
    normalize([d], 0.9); A.debris = makeBuf(sr, [d]);
    // 속삭임 알갱이 (6초 스테레오 루프): 포먼트 잡음 + 치찰음
    var wh = [new Float32Array(Math.floor(6 * sr)), new Float32Array(Math.floor(6 * sr))];
    for (t = 0; t < 6;) {
      t += 0.015 + 0.06 * R();
      var len = Math.floor((0.07 + 0.22 * R()) * sr), p = R(), gl = Math.cos(p * 1.5708), gr = Math.sin(p * 1.5708);
      var syl = 0.45 + 0.55 * Math.pow(Math.sin(t * Math.PI * 4.3) * 0.5 + 0.5, 2);
      var a2 = (0.25 + 0.75 * R()) * syl, st2 = Math.floor(t * sr);
      var tmp = new Float32Array(len);
      if (R() < 0.7) {
        grain(tmp, R, 0, len, 280 + 600 * R(), 120, a2, sr, false, 1);
        grain(tmp, R, 0, len, 900 + 1700 * R(), 160, a2 * 0.7, sr, false, 1);
      } else grain(tmp, R, 0, len, 4000 + 3500 * R(), 1800, a2 * 0.5, sr, false, 2);
      for (i = 0; i < len; i++) { var k2 = (st2 + i) % wh[0].length; wh[0][k2] += tmp[i] * gl; wh[1][k2] += tmp[i] * gr; }
    }
    normalize(wh, 0.9); A.whisper = makeBuf(sr, wh);
    // 찢어지는 소리 (1.6초 모노): 섬유가 끊기는 촘촘한 터짐 + 내려가는 공명
    n = Math.floor(1.6 * sr); d = new Float32Array(n);
    var r0 = 0, y1 = 0, y2 = 0, lo = 0;
    for (i = 0; i < n; i++) {
      t = i / sr;
      var env = (t < 0.04 ? t / 0.04 : Math.exp(-(t - 0.04) / 0.5));
      if (R() < (90 + 900 * Math.exp(-t / 0.35)) / sr) r0 = 0.4 + 0.6 * R();
      r0 *= 0.996;
      var x = (R() * 2 - 1) * (0.25 + r0);
      var fq = 350 * Math.pow(3000 / 350, Math.exp(-t / 0.45)), rr = Math.exp(-Math.PI * 700 / sr);
      var yy = x * (1 - rr) * 2 + 2 * rr * Math.cos(2 * Math.PI * fq / sr) * y1 - rr * rr * y2; y2 = y1; y1 = yy;
      lo += 0.02 * (x - lo);
      d[i] = env * (yy * 1.4 + x * 0.25 + lo * 2.5);
    }
    normalize([d], 0.9); A.rip = makeBuf(sr, [d]);
    // 전기 지지직 (0.5초 모노)
    n = Math.floor(0.5 * sr); d = new Float32Array(n);
    var gate = 0, gateLeft = 0, sp = 0;
    for (i = 0; i < n; i++) {
      t = i / sr;
      var envZ = Math.min(1, t / 0.03) * (t < 0.26 ? 1 : Math.exp(-(t - 0.26) / 0.06)) * (0.6 + 0.4 * R());
      if (--gateLeft <= 0) { gate = R() < 0.65 ? 1 : 0; gateLeft = Math.floor((0.004 + 0.025 * R()) * sr); }
      var buzz = (Math.sin(2 * Math.PI * 118 * t) > 0 ? 1 : -1) * 0.35 + Math.sin(2 * Math.PI * 1770 * t) * 0.15;
      if (R() < 380 / sr) sp = (R() < 0.5 ? -1 : 1);
      sp *= 0.93;
      d[i] = envZ * (buzz * gate + sp * 1.2 + (R() * 2 - 1) * 0.15 * gate);
    }
    for (i = 0; i < 3; i++) { var aft = Math.floor((0.33 + 0.12 * R()) * sr); grain(d, R, aft, Math.floor(0.012 * sr), 3000, 2500, 2.5, sr, false, 0); }
    normalize([d], 0.9); A.zap = makeBuf(sr, [d]);
    // 잔향: 세계(열린 지옥 평원)와 사자 이후(닫힌 거대 공간, 더 길고 어둡다)
    A.irWorld = genIR(sr, 4.2, 3.4, 77, 0.55);
    A.irPost = genIR(sr, 6.0, 5.2, 91, 0.68);
    // 셰이퍼 곡선
    function curve(fn) { var cv = new Float32Array(2048); for (var j = 0; j < 2048; j++) cv[j] = fn(j / 1023.5 - 1); return cv; }
    A.soft = curve(function (x) { return Math.tanh(1.8 * x) / Math.tanh(1.8); });
    A.hard = curve(function (x) { return Math.tanh(4.0 * x) / Math.tanh(4.0); });
    A.clip = curve(function (x) { return 0.88 * Math.tanh(2 * x) / Math.tanh(2); });     // 입력 x2 범위, 최대 -1.1 dBFS
    assetCache[sr] = A;
    return A;
  }

  // ------------------------------------------------------------------
  // 세션: 한 번의 재생 (실시간 또는 오프라인)
  // ------------------------------------------------------------------
  function Session(ctx, t0, opt) {
    this.ctx = ctx; this.t0 = t0; this.A = genAssets(ctx.sampleRate); this.opt = opt || {};
    this.events = []; this.ei = 0; this.live = []; this.stat = []; this.seed = 1;
    var c = ctx, S = this;
    function G(v) { var g = c.createGain(); g.gain.value = v; return g; }
    this.base = [];
    // 버스 컴프레서는 쓰지 않는다 (크롬의 자동 메이크업 게인이 다이내믹을 평평하게 만든다):
    // 트림 → 리미터(-2 dB, 봉우리만) → 소프트 클리퍼(최대 -1.1 dBFS) → 최종 문
    var mix = G(1), trim = G(0.7), lim = c.createDynamicsCompressor();
    lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.1;
    var pre = G(0.5), clip = c.createWaveShaper(); clip.curve = this.A.clip; clip.oversample = '2x';
    var out = G(1);
    mix.connect(trim);
    if (this.opt.raw) trim.connect(pre);                           // 진단용: 리미터 없이
    else { trim.connect(lim); lim.connect(pre); } pre.connect(clip); clip.connect(out); out.connect(c.destination);
    // 12초까지의 세계: 소리와 잔향 꼬리를 한 문으로 끊는다
    var world = G(1), wRevIn = G(1), wConv = c.createConvolver();
    wConv.buffer = this.A.irWorld; wRevIn.connect(wConv); wConv.connect(world); world.connect(mix);
    var pRevIn = G(1), pConv = c.createConvolver();
    pConv.buffer = this.A.irPost; pRevIn.connect(pConv); pConv.connect(mix);
    // 목소리 메아리
    var echoIn = G(1), dl = c.createDelay(1), fb = G(0.3), elp = c.createBiquadFilter();
    dl.delayTime.value = 0.23; elp.type = 'lowpass'; elp.frequency.value = 2400;
    echoIn.connect(dl); dl.connect(elp); elp.connect(fb); fb.connect(dl); elp.connect(mix); elp.connect(pRevIn);
    this.base.push(mix, trim, lim, pre, clip, out, world, wRevIn, wConv, pRevIn, pConv, echoIn, dl, fb, elp);
    this.out = out; this.mix = mix;
    this.world = { dry: world, rev: wRevIn, end: WORLD_END + 0.03 };
    this.post = { dry: mix, rev: pRevIn, echo: echoIn, end: T.cut + 0.08 };
    var tw = this.at(WORLD_END);
    world.gain.setValueAtTime(1, Math.max(0, tw - 0.001)); world.gain.linearRampToValueAtTime(0, tw + 0.012);
    var tc = this.at(T.cut);                                       // 마지막 암전: 모든 소리 즉시 끊김
    out.gain.setValueAtTime(1, Math.max(0, tc - 0.001)); out.gain.linearRampToValueAtTime(0, tc + 0.006);
    schedule(this);
    this.events.sort(function (a, b) { return a[0] - b[0]; });
  }
  Session.prototype.at = function (x) { return this.t0 + SV.realTime(x); };      // x: 이야기 시각 (1000+ 는 삽입 구간)
  Session.prototype.on = function (t, fn) {
    if (this.opt.solo) {                                          // 진단용: 이름이 맞는 소리만
      var m = fn.name || ((String(fn).match(/(\w+)\(S2/) || [])[1]) || '';
      if (!this.opt.solo.test(m)) return;
    }
    this.events.push([SV.realTime(t), fn, t]);
  };
  Session.prototype.pump = function (until) {
    while (this.ei < this.events.length && this.events[this.ei][0] - LOOK <= until) {
      var ev = this.events[this.ei++];
      ev[1](this, ev[2]);
    }
  };
  Session.prototype.group = function (a, b, bus) { return new Group(this, a, b, bus || this.post); };
  Session.prototype.dispose = function () {
    var i, j;
    for (i = 0; i < this.live.length; i++) this.live[i].kill();
    for (j = 0; j < this.base.length; j++) { try { this.base[j].disconnect(); } catch (e) { /* 이미 해제 */ } }
    this.live = [];
  };

  function Group(S, a, b, bus) {
    this.S = S; this.c = S.ctx; this.bus = bus; this.a = a; this.b = b >= 1000 ? b : Math.min(b, bus.end);
    this.nodes = []; this.srcs = []; this.ended = 0; this.seed = S.seed++;
    this.R = rng(this.seed * 7919);
  }
  var GP = Group.prototype;
  GP.add = function (n) { this.nodes.push(n); return n; };
  GP.gain = function (v) { var g = this.c.createGain(); g.gain.value = v === undefined ? 1 : v; return this.add(g); };
  GP.filt = function (type, f, q, gn) {
    var b = this.c.createBiquadFilter(); b.type = type; b.frequency.value = f;
    if (q !== undefined && q !== null) b.Q.value = q; if (gn !== undefined) b.gain.value = gn; return this.add(b);
  };
  GP.osc = function (type, f) { var o = this.c.createOscillator(); o.type = type; o.frequency.value = f; this.srcs.push(o); return this.add(o); };
  GP.src = function (buf, loop, rate, off) {
    var s = this.c.createBufferSource(); s.buffer = buf; s.loop = !!loop; s.playbackRate.value = rate || 1;
    s._off = off === undefined ? this.R() * buf.duration : off; this.srcs.push(s); return this.add(s);
  };
  GP.shaper = function (cv) { var w = this.c.createWaveShaper(); w.curve = cv; return this.add(w); };
  GP.pan = function (p) {
    if (!this.c.createStereoPanner) return this.gain(1);
    var n = this.c.createStereoPanner(); n.pan.value = p; return this.add(n);
  };
  // dry 1 이면 이득 노드 없이 바로 연결
  GP.out = function (node, dry, rev, echo) {
    var B = this.bus, g;
    if (dry === 1) node.connect(B.dry); else if (dry) { g = this.gain(dry); node.connect(g); g.connect(B.dry); }
    if (rev) { g = this.gain(rev); node.connect(g); g.connect(B.rev); }
    if (echo && B.echo) { g = this.gain(echo); node.connect(g); g.connect(B.echo); }
  };
  // 포락선: [[t, v, 's'|'l'|'e']]
  GP.env = function (p, pts) {
    var S = this.S;
    for (var i = 0; i < pts.length; i++) {
      var q = pts[i], tt = Math.max(0, S.at(q[0])), v = q[1];
      if (q[2] === 's') p.setValueAtTime(v, tt);
      else if (q[2] === 'e') p.exponentialRampToValueAtTime(Math.max(1e-5, v), tt);
      else p.linearRampToValueAtTime(v, tt);
    }
  };
  // 함수로 그린 포락선 (step 초 간격 직선 보간) — LFO 노드 없이 돌풍·굴림·음절을 만든다
  GP.fenv = function (p, a, b, step, fn) {
    var S = this.S;
    p.setValueAtTime(fn(a), Math.max(0, S.at(a)));
    for (var t = a + step; t < b + step * 0.5; t += step) p.linearRampToValueAtTime(fn(Math.min(t, b)), Math.max(0, S.at(Math.min(t, b))));
  };
  GP.go = function () {
    var S = this.S, me = this, ta = Math.max(0, S.at(this.a)), tb = Math.max(ta + 0.01, S.at(this.b));
    for (var i = 0; i < this.srcs.length; i++) {
      var s = this.srcs[i];
      s.onended = function () { if (++me.ended >= me.srcs.length) me.kill(); };
      if (s.buffer) s.start(ta, s.loop ? s._off % s.buffer.duration : Math.min(s._off, s.buffer.duration - 0.001));
      else s.start(ta);
      s.stop(tb);
    }
    S.live.push(this);
    S.stat.push([Math.max(0, this.a - LOOK), this.b, this.nodes.length]);
  };
  GP.kill = function () {
    if (this.dead) return; this.dead = true;
    for (var i = 0; i < this.nodes.length; i++) {
      try { this.nodes[i].disconnect(); } catch (e) { /* 무시 */ }
    }
    var L = this.S.live, k = L.indexOf(this); if (k >= 0) L.splice(k, 1);
  };
  GP.stopNow = function () {
    for (var i = 0; i < this.srcs.length; i++) { try { this.srcs[i].onended = null; this.srcs[i].stop(); } catch (e) { /* 무시 */ } }
    this.kill();
  };

  // ------------------------------------------------------------------
  // 소리 하나하나
  // ------------------------------------------------------------------
  // 심장 박동: 쿵-쿵 (사인 + 저역 잡음 → 포화로 작은 스피커에서도 들리는 배음)
  function heartbeat(S, t, amp, close) {
    var g = S.group(t, t + 0.95, t < WORLD_END ? S.world : S.post), A = S.A;
    var sat = g.shaper(A.soft), lp = g.filt('lowpass', close ? 260 : 170, 0.8);
    var o = g.osc('sine', 54), e = g.gain(0);
    var f0 = close ? 50 : 54;
    o.frequency.setValueAtTime(f0, S.at(t)); o.frequency.exponentialRampToValueAtTime(f0 * 0.6, S.at(t + 0.16));
    o.frequency.setValueAtTime(f0 * 0.88, S.at(t + 0.27)); o.frequency.exponentialRampToValueAtTime(f0 * 0.55, S.at(t + 0.42));
    g.env(e.gain, [[t, 0, 's'], [t + 0.012, amp, 'l'], [t + 0.26, 0.002, 'e'], [t + 0.27, 0.002, 's'], [t + 0.283, amp * 0.62, 'l'], [t + 0.62, 0.0005, 'e']]);
    var n = g.src(A.brown, true, 1), nl = g.filt('lowpass', 110, 1.2), ne = g.gain(0);
    g.env(ne.gain, [[t, 0, 's'], [t + 0.008, amp * 0.9, 'l'], [t + 0.12, 0.001, 'e'], [t + 0.27, 0, 's'], [t + 0.28, amp * 0.5, 'l'], [t + 0.4, 0.001, 'e']]);
    o.connect(e); e.connect(sat); n.connect(nl); nl.connect(ne); ne.connect(sat); sat.connect(lp);
    g.out(lp, close ? 1 : 0.85, close ? 0.06 : 0.22);
    g.go();
  }
  // 낮은 드론 + 땅울림
  function drone(S, a) {
    var b = WORLD_END, g = S.group(a, b, S.world), A = S.A;
    var lp = g.filt('lowpass', 100, 1.4), e = g.gain(0);
    g.osc('sawtooth', 36.71).connect(lp); g.osc('sawtooth', 36.98).connect(lp);
    var o3 = g.osc('triangle', 55.1), g3 = g.gain(0.6); o3.connect(g3); g3.connect(lp);
    var sub = g.osc('sine', 27.5), gs = g.gain(0.7); sub.connect(gs); gs.connect(e);
    lp.connect(e);
    g.fenv(lp.frequency, a, b, 0.25, function (t) { return 90 + 150 * ss(0.5, 4.5, t) + 70 * vnoise(t * 0.6, 3) + 160 * Math.max(0, 1 - Math.abs(t - T.explosion - 0.4)); });
    g.fenv(e.gain, a, b, 0.25, function (t) { return 0.15 * (0.06 + 0.42 * ss(0.4, 4.5, t) + 0.1 * ss(7, 11.5, t)); });
    g.out(e, 1, 0.3);
    var r = g.src(A.brown, true, 0.7), rl = g.filt('lowpass', 80, 0.9), re = g.gain(0);
    r.connect(rl); rl.connect(re);
    g.fenv(re.gain, a, b, 0.2, function (t) { return 0.2 * (0.15 + 0.75 * ss(1, 5, t) + 0.3 * ss(9.8, 11.5, t)) * (0.65 + 0.35 * vnoise(t * 1.7, 11)); });
    re.connect(S.world.dry);
    g.go();
  }
  // 바람: 대역 잡음 두 겹 + 휘파람 (돌풍은 함수 포락선)
  function wind(S, a) {
    var b = WORLD_END, g = S.group(a, b, S.world), A = S.A;
    var n = g.src(A.white, true, 1);
    var b1 = g.filt('bandpass', 520, 3.2), b2 = g.filt('bandpass', 250, 1.4), b3 = g.filt('bandpass', 1250, 16), g3 = g.gain(0.5);
    var e = g.gain(0), p = g.pan(0);
    n.connect(b1); n.connect(b2); n.connect(b3); b3.connect(g3); b1.connect(e); b2.connect(e); g3.connect(e); e.connect(p);
    g.fenv(b1.frequency, a, b, 0.2, function (t) { return 330 + 520 * vnoise(t * 0.45, 21); });
    g.fenv(b2.frequency, a, b, 0.3, function (t) { return 170 + 180 * vnoise(t * 0.3, 22); });
    g.fenv(b3.frequency, a, b, 0.15, function (t) { return 900 + 700 * vnoise(t * 0.35, 23); });
    g.fenv(e.gain, a, b, 0.1, function (t) {
      var gust = 0.45 + 0.55 * Math.pow(vnoise(t * 0.55, 24), 1.5) + 0.2 * vnoise(t * 2.3, 25);
      return gust * (0.25 * ss(0.6, 2.5, t) + 0.75 * ss(2.0, 5.0, t) + 0.25 * ss(7, 11.8, t)) * 0.58;
    });
    if (p.pan) g.fenv(p.pan, a, b, 0.3, function (t) { return (vnoise(t * 0.2, 26) - 0.5) * 1.1; });
    g.out(p, 1, 0.25);
    g.go();
  }
  // 불: 탁탁거림 + 낮은 포효
  function fire(S, a, b, bus, lvl) {
    var g = S.group(a, b, bus), A = S.A;
    var c = g.src(A.crackle, true, 1), hp = g.filt('highpass', 650, 0.7);
    var r = g.src(A.brown, true, 1.6), bp = g.filt('bandpass', 320, 0.6), gr = g.gain(0), e = g.gain(0);
    c.connect(hp); hp.connect(e); r.connect(bp); bp.connect(gr); gr.connect(e);
    g.fenv(gr.gain, a, b, 0.07, function (t) { return 1.6 * (0.7 + 0.3 * vnoise(t * 4.3, 31)); });
    g.fenv(e.gain, a, b, 0.2, lvl);
    g.out(e, 0.9, 0.22);
    g.go();
  }
  // 멀리서 비틀리는 금속의 신음
  function groan(S, t, dur, f0, pan, amp) {
    var g = S.group(t, t + dur, S.world), A = S.A;
    var sum = g.gain(0), lp = g.filt('lowpass', 1300, 0.7), p = g.pan(pan);
    [[1, 1], [2.32, 0.55], [3.86, 0.4]].forEach(function (pr, k) {
      var o = g.osc(k === 0 ? 'triangle' : 'sine', f0 * pr[0]), og = g.gain(pr[1]);
      g.fenv(o.frequency, t, t + dur, 0.12, function (x) {
        var u = (x - t) / dur;
        return f0 * pr[0] * (1 - 0.1 * u) * (1 + 0.025 * (vnoise(x * 3.1, 40 + k) - 0.5));
      });
      o.connect(og); og.connect(sum);
    });
    var n = g.src(A.white, true, 1), nb = g.filt('bandpass', f0 * 3.86, 28), ng = g.gain(0.9);
    n.connect(nb); nb.connect(ng); ng.connect(sum);
    g.fenv(sum.gain, t, t + dur, 0.08, function (x) {
      var u = (x - t) / dur, sh = Math.sin(Math.PI * Math.min(1, u * 1.25)); sh = sh < 0 ? 0 : sh;
      return amp * sh * (0.6 + 0.4 * vnoise(x * 5, 44));
    });
    sum.connect(lp); lp.connect(p);
    g.out(p, 0.22, 1.0);
    g.go();
  }
  // 아득한 울부짖음 (포먼트 톱니파 두 겹, 단3도)
  function wail(S, t, dur, f, pan, amp) {
    var g = S.group(t, t + dur, S.world);
    var o1 = g.osc('sawtooth', f), o2 = g.osc('sawtooth', f * 1.19);
    var vib = g.osc('sine', 5.3), vg = g.gain(f * 0.025);
    vib.connect(vg); vg.connect(o1.frequency); vg.connect(o2.frequency);
    [o1, o2].forEach(function (o, k) {
      var m = k ? 1.19 : 1;
      g.env(o.frequency, [[t, f * m, 's'], [t + dur * 0.35, f * m * 1.32, 'l'], [t + dur, f * m * 0.78, 'l']]);
    });
    var f1 = g.filt('bandpass', 660, 6), f2 = g.filt('bandpass', 1080, 8), e = g.gain(0), lp = g.filt('lowpass', 2200, 0.7), p = g.pan(pan);
    o1.connect(f1); o1.connect(f2); o2.connect(f1); o2.connect(f2); f1.connect(e); f2.connect(e); e.connect(lp); lp.connect(p);
    g.env(e.gain, [[t, 0, 's'], [t + dur * 0.3, amp, 'l'], [t + dur * 0.6, amp * 0.8, 'l'], [t + dur, 0.0005, 'e']]);
    g.out(p, 0.1, 1.0);
    g.go();
  }
  // 폭발 / 분출: 섬광과 맞춘 균열음 → 쿵 → 서브 → 긴 굴림 꼬리
  function explosion(S, t, k, pan, crack, tail, gush) {
    var g = S.group(t, t + tail + 0.4, S.world), A = S.A;
    var p = g.pan(pan);
    var w = g.src(A.white, true, 1), hp = g.filt('highpass', 900, 0.7), gc = g.gain(0);
    w.connect(hp); hp.connect(gc); gc.connect(p);
    g.env(gc.gain, [[t, 0, 's'], [t + 0.003, crack, 'l'], [t + 0.08, crack * 0.22, 'e'], [t + 0.7, 0.0005, 'e']]);
    var b = g.src(A.brown, true, 1), l1 = g.filt('lowpass', 1200, 0.8), gb = g.gain(0);
    b.connect(l1); l1.connect(gb); gb.connect(p);
    g.env(l1.frequency, [[t, 1400, 's'], [t + 1.6, 70, 'e']]);
    g.env(gb.gain, [[t, 0, 's'], [t + 0.02, 1.3 * k, 'l'], [t + 2.6, 0.0005, 'e']]);
    var o = g.osc('sine', 52), go = g.gain(0);
    o.connect(go); go.connect(p);
    g.env(o.frequency, [[t, 52, 's'], [t + 1.8, 22, 'e']]);
    g.env(go.gain, [[t, 0, 's'], [t + 0.012, 0.95 * k, 'l'], [t + 2.2, 0.0005, 'e']]);
    var l2 = g.filt('lowpass', gush ? 300 : 170, 0.7), gr = g.gain(0);
    b.connect(l2); l2.connect(gr); gr.connect(p);
    var sd = g.seed;
    g.fenv(gr.gain, t, t + tail, 0.12, function (x) {
      var u = x - t, att = ss(0.1, gush ? 0.6 : 0.9, u);
      return k * (gush ? 1.1 : 0.85) * att * Math.exp(-u / (tail * 0.33)) * (0.45 + 0.55 * vnoise(x * 2.6, sd));
    });
    g.out(p, 1, 0.55);
    g.go();
  }
  // 붉은 번개: 먼 균열음 + 굴러가는 천둥
  function thunder(S, times, k, pan, bus) {
    var t = times[0], end = times[times.length - 1] + 3.4, g = S.group(t, end, bus), A = S.A;
    var p = g.pan(pan);
    var w = g.src(A.white, true, 1), bp = g.filt('bandpass', 1900, 0.5), gc = g.gain(0);
    w.connect(bp); bp.connect(gc); gc.connect(p);
    var pts = [[t, 0, 's']], R = g.R;
    times.forEach(function (x) {
      pts.push([x, 0.0005, 's'], [x + 0.006, k * 0.55, 'l'], [x + 0.05, k * 0.12, 'e'], [x + 0.08, k * 0.35 * R(), 'l'], [x + 0.3, 0.0005, 'e']);
    });
    g.env(gc.gain, pts);
    var b = g.src(A.brown, true, 0.8), lp = g.filt('lowpass', 210, 0.8), gr = g.gain(0);
    b.connect(lp); lp.connect(gr); gr.connect(p);
    var sd = g.seed;
    g.fenv(gr.gain, t, end, 0.1, function (x) {
      var v = 0;
      for (var i = 0; i < times.length; i++) { var u = x - times[i]; if (u > 0) v += ss(0.05, 0.5, u) * Math.exp(-u / 0.9); }
      return k * 0.75 * v * (0.4 + 0.6 * vnoise(x * 3.3, sd));
    });
    g.out(p, 1, 0.6);
    g.go();
  }
  // 성채 탑 붕괴: 잔해 + 깊은 울림
  function collapse(S, t) {
    var g = S.group(t, WORLD_END, S.world), A = S.A;
    var p = g.pan(0.4);
    var d = g.src(A.debris, false, 0.9, 0), lp = g.filt('lowpass', 2600, 0.7), gd = g.gain(0);
    d.connect(lp); lp.connect(gd); gd.connect(p);
    g.env(gd.gain, [[t, 0, 's'], [t + 0.3, 0.28, 'l'], [t + 1.2, 0.38, 'l'], [WORLD_END, 0.25, 'l']]);
    var b = g.src(A.brown, true, 0.6), bl = g.filt('lowpass', 130, 0.9), gb = g.gain(0);
    b.connect(bl); bl.connect(gb); gb.connect(p);
    g.fenv(gb.gain, t, WORLD_END, 0.1, function (x) { return 0.55 * ss(t, t + 0.9, x) * (0.6 + 0.4 * vnoise(x * 3, 55)); });
    g.out(p, 1, 0.7);
    g.go();
  }
  // 12초 이후의 정적: 아주 옅은 높은 긴장음 (맥놀이)
  function tension(S, t) {
    var g = S.group(t, 17.3), e = g.gain(0);
    g.osc('sine', 3150).connect(e); g.osc('sine', 3157.5).connect(e);
    g.env(e.gain, [[t, 0, 's'], [t + 0.05, 0.009, 'l'], [13.5, 0.0075, 'l'], [16.5, 0.0038, 'l'], [17.2, 0.00002, 'e']]);
    e.connect(S.post.dry);
    g.go();
  }
  // 인장의 마력: 올라가는 반짝이는 화음 + 맥동 + 속삭임
  function sigil(S, t) {
    var end = 19.3, g = S.group(t, end), A = S.A;
    var lp = g.filt('lowpass', 300, 1.5), hi = g.gain(0.16), pulse = g.gain(0.65), e = g.gain(0), p = g.pan(0);
    var rise = 1.335, t1 = T.materialize[0];
    var defs = [['triangle', 110, lp], ['sine', 164.8, lp], ['sine', 233.08, lp], ['sawtooth', 55, lp], ['sine', 659.3, hi], ['sine', 662.4, hi]];
    var vib = g.osc('sine', 5.7), vg = g.gain(9);
    vib.connect(vg);
    defs.forEach(function (d, k) {
      var o = g.osc(d[0], d[1]);
      g.env(o.frequency, [[t, d[1], 's'], [t1, d[1] * rise, 'e'], [end, d[1] * rise * 0.94, 'l']]);
      if (k === 2 || k >= 4) vg.connect(o.detune);
      o.connect(d[2]);
    });
    hi.connect(pulse); lp.connect(pulse);
    var lfo = g.osc('sine', 1.2), lg = g.gain(0.35);
    lfo.connect(lg); lg.connect(pulse.gain);
    g.env(lfo.frequency, [[t, 1.2, 's'], [t1, 5.5, 'e'], [18, 2.6, 'e']]);
    g.env(lp.frequency, [[t, 300, 's'], [t1, 3400, 'e'], [18.2, 900, 'e']]);
    g.env(e.gain, [[t, 0, 's'], [T.sigil[1], 0.09, 'l'], [t1, 0.17, 'l'], [17.0, 0.13, 'l'], [18.8, 0.012, 'e'], [end, 0.0002, 'e']]);
    pulse.connect(e); e.connect(p);
    if (p.pan) g.fenv(p.pan, t, end, 0.25, function (x) { return 0.35 * Math.sin(x * 1.3); });
    g.out(p, 0.8, 0.8);
    var w = g.src(A.whisper, true, 0.85), wb = g.filt('bandpass', 1700, 0.55), we = g.gain(0);
    w.connect(wb); wb.connect(we);
    g.env(w.playbackRate, [[t, 0.85, 's'], [t1, 1.15, 'l']]);
    g.fenv(we.gain, t + 0.1, end, 0.1, function (x) {
      return 0.4 * (0.35 * ss(t, T.sigil[1], x) + 0.8 * ss(T.sigil[1], t1, x)) * (1 - ss(16.6, 19.0, x)) * (0.6 + 0.4 * vnoise(x * 4, 61));
    });
    g.out(we, 1, 0.9);
    g.go();
  }
  // 균열이 번지는 갈림 소리
  function grind(S, a, b) {
    var g = S.group(a, b + 0.6), A = S.A;
    var d = g.src(A.debris, true, 0.55, 0.4), lp = g.filt('lowpass', 750, 0.8), gd = g.gain(0);
    d.connect(lp); lp.connect(gd);
    var r = g.src(A.brown, true, 0.5), rl = g.filt('lowpass', 75, 1), gr = g.gain(0);
    r.connect(rl); rl.connect(gr);
    g.fenv(gd.gain, a, b + 0.6, 0.08, function (x) { return 0.21 * ss(a, b, x) * (1 - ss(b, b + 0.5, x)) * (0.5 + 0.5 * vnoise(x * 6, 71)); });
    g.fenv(gr.gain, a, b + 0.6, 0.1, function (x) { return 0.35 * ss(a, a + 0.8, x) * (1 - ss(b, b + 0.55, x)); });
    g.out(gd, 1, 0.4); gr.connect(S.post.dry);
    g.go();
  }
  function zap(S, t) {
    var g = S.group(t, t + 0.55), hp = g.filt('highpass', 260, 0.7), e = g.gain(1.6);
    g.src(S.A.zap, false, 1, 0).connect(hp); hp.connect(e);
    g.out(e, 1, 0.5);
    g.go();
  }
  // 거꾸로 빨려드는 스웰 (끝에서 딱 끊긴다)
  function swell(S, a, b, f0, f1, amp, rev) {
    var g = S.group(a, b + 0.01), n = g.src(S.A.white, true, 1), bp = g.filt('bandpass', f0, 1.3), e = g.gain(0);
    n.connect(bp); bp.connect(e);
    g.env(bp.frequency, [[a, f0, 's'], [b, f1, 'e']]);
    g.env(e.gain, [[a, 0.0003, 's'], [b - 0.004, amp, 'e'], [b, 0, 'l']]);
    g.out(e, 1, rev);
    g.go();
  }
  // 차원이 찢어진다: 찢김 + 서브 드롭 + 쿵
  function tear(S, t) {
    var g = S.group(t, t + 2.6), A = S.A;
    var r = g.src(A.rip, false, 1, 0), pk = g.filt('peaking', 900, 0.8, 5), gr = g.gain(0.6);
    r.connect(pk); pk.connect(gr);
    g.out(gr, 1, 0.6);
    var o = g.osc('sine', 95), go = g.gain(0), sat = g.shaper(A.soft);
    g.env(o.frequency, [[t, 95, 's'], [t + 1.3, 24, 'e']]);
    g.env(go.gain, [[t, 0, 's'], [t + 0.01, 0.8, 'l'], [t + 2.4, 0.0005, 'e']]);
    o.connect(go); go.connect(sat); sat.connect(S.post.dry);
    var b = g.src(A.brown, true, 1), bl = g.filt('lowpass', 1100, 0.7), gb = g.gain(0);
    g.env(bl.frequency, [[t, 1100, 's'], [t + 1.2, 110, 'e']]);
    g.env(gb.gain, [[t, 0, 's'], [t + 0.01, 0.85, 'l'], [t + 1.8, 0.0005, 'e']]);
    b.connect(bl); bl.connect(gb);
    g.out(gb, 1, 0.5);
    g.go();
  }
  // 열린 균열의 낮은 웅웅거림 (끝까지 남아 사자의 존재감을 받친다)
  function riftHum(S, t) {
    var g = S.group(t, T.cut + 0.05), A = S.A;
    var b = g.src(A.brown, true, 0.9), lp = g.filt('lowpass', 230, 0.8), e = g.gain(0);
    var o1 = g.osc('sine', 41.2), o2 = g.osc('sawtooth', 82.4), l2 = g.filt('lowpass', 160, 1.5), g2 = g.gain(0.45);
    b.connect(lp); lp.connect(e); o1.connect(e); o2.connect(l2); l2.connect(g2); g2.connect(e);
    g.fenv(e.gain, t, T.cut, 0.1, function (x) {
      var base = 0.75 * ss(t, t + 0.3, x) - 0.45 * ss(15.0, 17.0, x) - 0.12 * ss(18.5, 20, x);
      var em = 0, i;
      for (i = 0; i < T.emphasis.length; i++) { var u = x - T.emphasis[i][0]; if (u > -0.05) em += Math.exp(-Math.max(0, u) / 0.35) * T.emphasis[i][1] * (u < 0 ? 0 : 1); }
      return 0.25 * (Math.max(0.02, base) * (0.75 + 0.25 * Math.sin(x * 3.77)) + 0.18 * Math.min(1.2, em));
    });
    g.out(e, 1, 0.35);
    g.go();
  }
  function shakeRumble(S, t, k) {
    var g = S.group(t, t + 2.0), A = S.A;
    var b = g.src(A.brown, true, 0.7), lp = g.filt('lowpass', 140, 0.9), gb = g.gain(0);
    var d = g.src(A.debris, false, 1.1, 0.5), dl = g.filt('lowpass', 1500, 0.7), gd = g.gain(0);
    b.connect(lp); lp.connect(gb); d.connect(dl); dl.connect(gd); gd.connect(gb);
    g.env(gb.gain, [[t, 0, 's'], [t + 0.05, k, 'l'], [t + 1.9, 0.0005, 'e']]);
    g.env(gd.gain, [[t, 0.35, 's']]);
    g.out(gb, 1, 0.5);
    g.go();
  }
  // 사자의 실체화: 낮은 반음 군집 + 어두운 스웰
  function materialize(S, a, b) {
    var g = S.group(a, T.cut + 0.05), A = S.A;
    var lp = g.filt('lowpass', 170, 1.0), e = g.gain(0);
    g.osc('sawtooth', 36.71).connect(lp); g.osc('sawtooth', 38.89).connect(lp);
    lp.connect(e);
    g.env(e.gain, [[a, 0, 's'], [b, 0.08, 'l'], [19.0, 0.05, 'l'], [24.0, 0.065, 'l']]);
    g.out(e, 1, 0.3);
    var n = g.src(A.brown, true, 1.2), nl = g.filt('lowpass', 90, 0.9), ne = g.gain(0);
    n.connect(nl); nl.connect(ne);
    g.env(nl.frequency, [[a, 90, 's'], [b - 0.2, 750, 'e'], [b + 0.6, 200, 'e']]);
    g.env(ne.gain, [[a, 0.0005, 's'], [b - 0.2, 0.5, 'e'], [b + 0.7, 0.0005, 'e']]);
    g.out(ne, 1, 0.6);
    g.go();
  }
  // 발을 끄는 소리 (17.6초)
  function scrape(S, t) {
    var g = S.group(t, t + 0.65), n = g.src(S.A.white, true, 1), bp = g.filt('bandpass', 1400, 2.4), e = g.gain(0);
    n.connect(bp); bp.connect(e);
    g.env(bp.frequency, [[t, 1500, 's'], [t + 0.55, 520, 'e']]);
    var sd = g.seed;
    g.fenv(e.gain, t, t + 0.6, 0.02, function (x) { var u = (x - t) / 0.6; return 1.1 * Math.sin(Math.PI * Math.min(1, u)) * (0.3 + 0.7 * hash(Math.floor(x * 50), sd)); });
    g.out(e, 0.8, 0.7);
    g.go();
  }
  // 단 한 번의 무거운 발걸음 (긴 잔향)
  function footstep(S, t) {
    var g = S.group(t, t + 1.2), A = S.A, sum = g.gain(1);
    var o = g.osc('sine', 72), go = g.gain(0), sat = g.shaper(A.soft);
    g.env(o.frequency, [[t, 72, 's'], [t + 0.7, 27, 'e']]);
    g.env(go.gain, [[t, 0, 's'], [t + 0.006, 0.9, 'l'], [t + 1.0, 0.0005, 'e']]);
    o.connect(go); go.connect(sat); sat.connect(sum);
    var b = g.src(A.brown, true, 1), bl = g.filt('lowpass', 520, 0.8), gb = g.gain(0);
    g.env(bl.frequency, [[t, 600, 's'], [t + 0.4, 110, 'e']]);
    g.env(gb.gain, [[t, 0, 's'], [t + 0.004, 0.85, 'l'], [t + 0.55, 0.0005, 'e']]);
    b.connect(bl); bl.connect(gb); gb.connect(sum);
    var d = g.src(A.debris, false, 1.25, 0.62), db = g.filt('bandpass', 900, 0.7), gd = g.gain(0);
    g.env(gd.gain, [[t, 0, 's'], [t + 0.005, 0.65, 'l'], [t + 0.4, 0.0005, 'e']]);
    d.connect(db); db.connect(gd); gd.connect(sum);
    g.out(sum, 1, 1.4);
    g.go();
  }
  function runStep(S, t, k) {
    var g = S.group(t, t + 0.3), A = S.A, sum = g.gain(1);
    var o = g.osc('sine', 90), go = g.gain(0);
    g.env(o.frequency, [[t, 95, 's'], [t + 0.12, 45, 'e']]);
    g.env(go.gain, [[t, 0, 's'], [t + 0.005, 0.45 * k, 'l'], [t + 0.16, 0.0005, 'e']]);
    o.connect(go); go.connect(sum);
    var d = g.src(A.debris, false, 1.5, 0.3), db = g.filt('bandpass', 1400, 0.8), gd = g.gain(0);
    g.env(gd.gain, [[t, 0, 's'], [t + 0.004, 0.5 * k, 'l'], [t + 0.14, 0.0005, 'e']]);
    d.connect(db); db.connect(gd); gd.connect(sum);
    g.out(sum, 1, 0.3);
    g.go();
  }
  function laughThud(S, t, k) {
    var g = S.group(t, t + 0.6), A = S.A, sum = g.gain(1);
    var o = g.osc('sine', 64), go = g.gain(0);
    g.env(o.frequency, [[t, 66, 's'], [t + 0.3, 34, 'e']]);
    g.env(go.gain, [[t, 0, 's'], [t + 0.01, 0.7 * k, 'l'], [t + 0.34, 0.0005, 'e']]);
    o.connect(go); go.connect(sum);
    var b = g.src(A.brown, true, 1), bl = g.filt('lowpass', 380, 0.9), gb = g.gain(0);
    g.env(gb.gain, [[t, 0, 's'], [t + 0.012, 0.6 * k, 'l'], [t + 0.26, 0.0005, 'e']]);
    b.connect(bl); bl.connect(gb); gb.connect(sum);
    g.out(sum, 1, 1.0);
    g.go();
  }
  // 초자연적 목소리 바탕 (그르렁 + 포먼트 + 숨): 대사 창과 강조 단어를 따라간다
  function voiceBed(S, i, lvl) {
    var L = T.lines[i], a = L[0] - 0.08, b = L[1] + 0.25, g = S.group(a, b), A = S.A;
    var o1 = g.osc('sawtooth', 46), o2 = g.osc('sawtooth', 46.6), drv = g.gain(2.2), sh = g.shaper(A.hard);
    o1.connect(drv); o2.connect(drv); drv.connect(sh);
    var f1 = g.filt('bandpass', 380, 3.5), f2 = g.filt('bandpass', 1050, 5), e = g.gain(0);
    sh.connect(f1); sh.connect(f2); f1.connect(e); f2.connect(e);
    var n = g.src(A.white, true, 1), nb = g.filt('bandpass', 520, 0.9), ng = g.gain(0.5);
    n.connect(nb); nb.connect(ng); ng.connect(e);
    var sd = 80 + i;
    g.fenv(o1.frequency, a, b, 0.06, function (x) { return 44 + 8 * vnoise(x * 7, sd); });
    g.fenv(f1.frequency, a, b, 0.05, function (x) { return 280 + 300 * vnoise(x * 9.3, sd + 1); });
    g.fenv(f2.frequency, a, b, 0.05, function (x) { return 800 + 650 * vnoise(x * 8.1, sd + 2); });
    function emph(x) {
      var em = 0;
      for (var k = 0; k < T.emphasis.length; k++) { var u = x - T.emphasis[k][0]; em += Math.exp(-u * u / 0.02) * T.emphasis[k][1]; }
      return Math.min(1.3, em);
    }
    g.fenv(e.gain, a, b, 0.03, function (x) {
      var win = ss(L[0] - 0.05, L[0] + 0.1, x) * (1 - ss(L[1] - 0.15, L[1] + 0.2, x));
      var syl = 0.4 + 0.6 * vnoise(x * 11, sd + 3);
      return lvl * win * (syl * 0.6 + 0.5 * emph(x));
    });
    var so = g.osc('sine', 34), sg = g.gain(0);
    so.connect(sg); sg.connect(S.post.dry);
    g.fenv(sg.gain, a, b, 0.03, function (x) { return lvl * 0.35 * emph(x); });
    g.out(e, 1, 0.6, 0.25);
    g.go();
  }
  // 녹음된 목소리 가공 (파일 모드)
  function voiceFile(S, i, buf) {
    var a = T.lines[i][0], dur = buf.duration / VOICE.rate, g = S.group(a, Math.min(a + dur + 0.05, T.cut)), A = S.A;
    var s = g.src(buf, false, VOICE.rate, 0);
    var ls = g.filt('lowshelf', 170, null, 8), pk = g.filt('peaking', 2800, 0.9, -2.5);
    var dry = g.gain(0.85), drv = g.gain(3.0), sh = g.shaper(A.soft), wet = g.gain(0.16), v = g.gain(buf._norm || 1);
    s.connect(ls); ls.connect(pk); pk.connect(dry); pk.connect(drv); drv.connect(sh); sh.connect(wet); dry.connect(v); wet.connect(v);
    g.out(v, 1, 0.5, 0.22);
    g.go();
  }
  // 마지막 충격: 브람 + 서브 + 균열음 (24.62초에 통째로 끊긴다)
  function impact(S, t) {
    var g = S.group(t, T.cut + 0.05), A = S.A;
    var lp = g.filt('lowpass', 180, 1.2), drv = g.gain(2.4), sh = g.shaper(A.hard), e = g.gain(0);
    [36.71, 36.95, 55.0, 73.42, 110.3].forEach(function (f) { g.osc('sawtooth', f).connect(lp); });
    g.env(lp.frequency, [[t, 180, 's'], [t + 0.07, 2400, 'e'], [T.cut, 800, 'e']]);
    lp.connect(drv); drv.connect(sh); sh.connect(e);
    g.env(e.gain, [[t, 0, 's'], [t + 0.008, 0.95, 'l'], [T.cut, 0.75, 'l']]);
    g.out(e, 1, 0.4);
    var o = g.osc('sine', 60), go = g.gain(0);
    g.env(o.frequency, [[t, 60, 's'], [t + 0.3, 30, 'e']]);
    g.env(go.gain, [[t, 0, 's'], [t + 0.006, 1.6, 'l'], [T.cut, 0.6, 'e']]);
    o.connect(go); go.connect(S.post.dry);
    var b = g.src(A.brown, true, 1), bl = g.filt('lowpass', 1600, 0.7), gb = g.gain(0);
    g.env(bl.frequency, [[t, 1800, 's'], [T.cut, 220, 'e']]);
    g.env(gb.gain, [[t, 0, 's'], [t + 0.004, 1.1, 'l'], [T.cut, 0.25, 'e']]);
    b.connect(bl); bl.connect(gb);
    var w = g.src(A.white, true, 1), hp = g.filt('highpass', 1500, 0.7), gw = g.gain(0);
    g.env(gw.gain, [[t, 0, 's'], [t + 0.002, 0.6, 'l'], [t + 0.12, 0.001, 'e']]);
    w.connect(hp); hp.connect(gw); gw.connect(gb);
    g.out(gb, 1, 0.5);
    g.go();
  }

  // ------------------------------------------------------------------
  // 시간표 (Sovereign.TIMES 에서 모두 읽는다)
  // ------------------------------------------------------------------
  function schedule(S) {
    var i, t;
    // 심장 박동 0–7초: 점점 느려지고 약해진다
    for (t = 0.25; t < 7.0;) {
      (function (tt) { S.on(tt, function (S2) { heartbeat(S2, tt, Math.min(1, 0.55 + tt * 0.25) * (1 - 0.7 * ss(3.5, 7.0, tt)) * 0.5, false); }); })(t);
      t += 0.74 + 0.6 * Math.pow(t / 7, 1.3);
    }
    // 정적 속에서 홀로, 가까이 (12초 이후 몇 번, 16초 전에 사라진다)
    [[12.5, 1.0], [13.45, 0.95], [14.38, 0.7], [15.3, 0.4]].forEach(function (h) { S.on(h[0], function (S2) { heartbeat(S2, h[0], h[1] * 0.55, true); }); });
    S.on(0.15, drone);
    S.on(0.6, wind);
    S.on(1.2, function (S2) {
      fire(S2, 1.2, WORLD_END, S2.world, function (x) {
        var fl = Math.max(0, 1 - Math.abs(x - T.explosion - 0.5) / 1.2);
        for (var k = 0; k < T.eruptions.length; k++) fl = Math.max(fl, Math.max(0, 1 - Math.abs(x - T.eruptions[k][0] - 0.5) / 1.5) * 0.7);
        return (0.25 * ss(1.2, T.revealEnd, x) + 0.07 * ss(6, 10, x)) * (1 + 0.5 * fl);
      });
    });
    S.on(16.3, function (S2) { fire(S2, 16.3, T.cut + 0.05, S2.post, function (x) { return 0.15 * ss(16.3, 18.5, x); }); });
    // 금속의 신음과 울부짖음 (멀리, 낮게)
    [[1.9, 3.4, 88, -0.6, 0.08], [4.4, 3.0, 71, 0.55, 0.07], [7.4, 3.3, 79, -0.3, 0.08]].forEach(function (q) { S.on(q[0], function (S2) { groan(S2, q[0], q[1], q[2], q[3], q[4]); }); });
    [[3.1, 2.6, 235, 0.7, 0.18], [6.5, 2.8, 205, -0.75, 0.15], [8.9, 2.3, 260, 0.6, 0.14]].forEach(function (q) { S.on(q[0], function (S2) { wail(S2, q[0], q[1], q[2], q[3], q[4]); }); });
    // V1 폭발과 분출
    S.on(T.explosion, function (S2) { explosion(S2, T.explosion, 0.8, -0.3, 1.0, 6.0, false); });
    var epan = { V2: -0.45, V3: 0.45 };
    T.eruptions.forEach(function (e) { S.on(e[0], function (S2) { explosion(S2, e[0], 0.7 * (0.65 + 0.35 * e[2]), epan[e[1]] || 0, 0.35 * e[2], 4.5, true); }); });
    S.on(T.collapse, function (S2) { collapse(S2, T.collapse); });
    // 번개 (12초 전의 것은 천둥, 대사 중의 20.5초는 먼 굴림만)
    var L = T.lightning.filter(function (x) { return x < WORLD_END - 0.2; }), grp = [];
    for (i = 0; i < L.length; i++) {
      if (grp.length && L[i] - grp[grp.length - 1] < 0.6) grp.push(L[i]);
      else { if (grp.length) addThunder(grp); grp = [L[i]]; }
    }
    if (grp.length) addThunder(grp);
    function addThunder(g2) { var c = g2.slice(); S.on(c[0], function (S2) { thunder(S2, c, 0.65, (hash(c[0], 5) - 0.5) * 1.2, S2.world); }); }
    T.lightning.forEach(function (x) { if (x > 19 && x < 21) S.on(x, function (S2) { thunder(S2, [x], 0.3, -0.5, S2.post); }); });
    // 정적 전환 이후
    S.on(WORLD_END, tension);
    S.on(T.sigil[0], sigil);
    S.on(T.crackSpread[0], function (S2) { grind(S2, T.crackSpread[0], T.crackSpread[1]); });
    S.on(T.ruptureCrack - 0.6, function (S2) { swell(S2, T.ruptureCrack - 0.6, T.rupture[0], 280, 3200, 0.6, 0.25); });
    S.on(T.ruptureCrack, zap);
    S.on(T.rupture[0], tear);
    S.on(T.rupture[0] + 0.05, riftHum);
    T.shakes.forEach(function (sh) { if (sh[0] > T.rupture[0] + 0.3) S.on(sh[0], function (S2) { shakeRumble(S2, sh[0], sh[1] * 1.6); }); });
    S.on(T.materialize[0], function (S2) { materialize(S2, T.materialize[0], T.materialize[1]); });
    S.on(T.step[0] + 0.15, scrape);
    S.on(T.footstep, footstep);
    // 목소리
    var vb = S.opt.voiceBuffers;
    T.lines.forEach(function (ln, k) {
      S.on(ln[0] - 0.08, function (S2) {
        if (vb && vb[k]) { voiceFile(S2, k, vb[k]); voiceBed(S2, k, 0.2); }
      });
    });
    // 달아나는 4초: 발소리 · 빨라진 심장 · 넘어지는 소리 (1000 + 실제 시각)
    var RN = T.run, IN = 1000;
    for (t = RN.start + 0.7; t < RN.fall + 0.1; t += 0.345) (function (x) { S.on(IN + x, function (S2) { runStep(S2, IN + x, 0.5 + 0.2 * hash(Math.round(x * 10), 3)); }); })(t);
    for (t = RN.start + 0.15; t < RN.impact; t += 0.4) (function (x) { S.on(IN + x, function (S2) { heartbeat(S2, IN + x, 0.5, true); }); })(t);
    S.on(IN + RN.start, function (S2) { swell(S2, IN + RN.start, IN + RN.start + 0.8, 300, 2400, 0.3, 0.1); });
    S.on(IN + RN.impact, function (S2) { footstep(S2, IN + RN.impact); });
    // 낫을 치켜드는 바람 소리 → 웃음에 맞춘 낮은 울림(목소리는 쓰지 않는다) → 흩어지는 소리
    S.on(T.scytheDraw[0], function (S2) { swell(S2, T.scytheDraw[0], T.scytheDraw[1], 400, 3600, 0.35, 0.15); });
    T.laughs.forEach(function (x, k) { S.on(x, function (S2) { laughThud(S2, x, 1 - 0.07 * k); }); });
    S.on(T.vanish[0], function (S2) { swell(S2, T.vanish[0], T.vanish[1], 2600, 220, 0.4, 0.15); });
    S.on(T.eyeFlare - 0.15, function (S2) { swell(S2, T.eyeFlare - 0.15, T.impact, 350, 4200, 0.5, 0.2); });
    S.on(T.impact, impact);
  }

  // ------------------------------------------------------------------
  // 목소리 파일 확인 (불러올 때 미리), TTS 목소리 고르기
  // ------------------------------------------------------------------
  var probe = { state: 'pending', data: null };
  probe.promise = (function () {
    if (!global.fetch) { probe.state = 'missing'; return Promise.resolve(); }
    return Promise.all(VOICE.files.map(function (f) {
      return fetch(f, { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error('missing');
        var ct = r.headers.get('content-type') || '';
        if (/text\/html/i.test(ct)) throw new Error('missing');
        return r.arrayBuffer();
      });
    })).then(function (bufs) { probe.state = 'found'; probe.data = bufs; })
      .catch(function () { probe.state = 'missing'; });
  })();

  function hasTTS() { return VOICE.tts && !!(global.speechSynthesis && global.SpeechSynthesisUtterance); }
  function pickVoice() {
    if (!hasTTS()) return null;
    var vs = global.speechSynthesis.getVoices() || [], best = null, bs = -1;
    var male = /(david|mark|guy|george|ryan|christopher|eric|brian|daniel|fred|alex|male|thomas|james|roger|davis|andrew|arthur|oliver)/i;
    for (var i = 0; i < vs.length; i++) {
      var v = vs[i], sc = 0;
      if (!/^en/i.test(v.lang)) continue;
      if (male.test(v.name)) sc += 4;
      if (/female|zira|susan|hazel|samantha|aria|jenny|libby|sonia/i.test(v.name)) sc -= 4;
      if (v.localService) sc += 2;
      if (/en[-_]GB/i.test(v.lang)) sc += 1;
      if (sc > bs) { bs = sc; best = v; }
    }
    return best;
  }

  // ------------------------------------------------------------------
  // 공개 API
  // ------------------------------------------------------------------
  var ctx = null, S = null, mode = 'none', voiceBufs = null, timer = 0, spoken = [], ttsCut = false;
  function getCtx() {
    if (ctx) return ctx;
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC({ latencyHint: 'interactive' });
    return ctx;
  }
  function decodeAll(c) {
    if (probe.state !== 'found') return Promise.resolve(null);
    return Promise.all(probe.data.map(function (ab) { return c.decodeAudioData(ab.slice(0)); })).then(function (bs) {
      bs.forEach(function (b) {                                   // 최대치를 -3 dBFS 근처로 맞춘다
        var m = 0;
        for (var ch = 0; ch < b.numberOfChannels; ch++) { var d = b.getChannelData(ch); for (var i = 0; i < d.length; i += 4) m = Math.max(m, Math.abs(d[i])); }
        b._norm = m > 0 ? 0.7 / m : 1;
      });
      return bs;
    }).catch(function () { return null; });
  }
  function speak(i) {
    var syn = global.speechSynthesis;
    var text = T.lines[i][2].replace('So...', 'So,');            // 말줄임표의 긴 쉼은 창에 들어가지 않는다
    var u = new global.SpeechSynthesisUtterance(text);
    var v = pickVoice(); if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-US';
    u.pitch = 0; u.rate = VOICE.ttsRate; u.volume = 1;
    syn.speak(u);
  }

  var Audio = SV.Audio = {
    prepare: function () {
      var c = getCtx();
      if (!c) { mode = hasTTS() ? 'tts' : 'none'; return Promise.resolve(mode); }
      var res = c.state === 'suspended' && c.resume ? c.resume().catch(function () {}) : Promise.resolve();
      if (hasTTS()) { try { global.speechSynthesis.getVoices(); } catch (e) { /* 무시 */ } }
      try { genAssets(c.sampleRate); } catch (e) { /* 아래 start 에서 다시 보고된다 */ }
      return Promise.all([res, probe.promise.then(function () { return voiceBufs || decodeAll(c); })]).then(function (r) {
        voiceBufs = r[1] || null;
        mode = voiceBufs ? 'file' : (hasTTS() ? 'tts' : 'none');
        return mode;
      });
    },
    start: function () {
      var c = getCtx(); if (!c) return;
      if (S) Audio.stop();
      if (hasTTS()) { try { global.speechSynthesis.cancel(); } catch (e) { /* 무시 */ } }
      spoken = []; ttsCut = false;
      S = new Session(c, c.currentTime + 0.005, { voiceBuffers: mode === 'file' ? voiceBufs : null });
      S.pump(0);
      var s0 = S;
      timer = setInterval(function () { if (S === s0) s0.pump(c.currentTime - s0.t0); }, 200);
    },
    update: function (t) {
      if (!S) return;
      S.pump(Math.max(t, ctx.currentTime - S.t0));
      if (mode === 'tts') {
        for (var i = 0; i < T.lines.length; i++) {
          if (!spoken[i] && t >= T.lines[i][0] - 0.12 && t < T.lines[i][1]) { spoken[i] = true; try { speak(i); } catch (e) { /* 무시 */ } }
        }
        if (t >= T.cut && !ttsCut) { ttsCut = true; try { global.speechSynthesis.cancel(); } catch (e) { /* 무시 */ } }
      }
    },
    stop: function () {
      if (timer) { clearInterval(timer); timer = 0; }
      if (hasTTS()) { try { global.speechSynthesis.cancel(); } catch (e) { /* 무시 */ } }
      if (!S) return;
      var old = S, now = ctx.currentTime; S = null;
      var gp = old.out.gain;
      gp.cancelScheduledValues(now); gp.setValueAtTime(gp.value, now); gp.linearRampToValueAtTime(0, now + 0.008);
      setTimeout(function () { var L = old.live.slice(); for (var i = 0; i < L.length; i++) L[i].stopNow(); old.dispose(); }, 60);
    },
    time: function () { return S && ctx ? ctx.currentTime - S.t0 : -1; },
    voiceMode: function () { return mode; },
    describeVoice: function () {
      if (probe.state === 'found') return '목소리: audio/sovereign/line1~3.mp3 녹음을 낮은 음조·저역 강조·왜곡·긴 잔향으로 가공해 재생합니다.';
      if (hasTTS()) return '목소리 파일(audio/sovereign/line1.mp3, line2.mp3, line3.mp3)이 없어 브라우저 음성 합성으로 임시 대체합니다 — 잔향·왜곡 가공을 걸 수 없고 대사 시간에 딱 맞지 않습니다.';
      return '대사는 자막으로만 나옵니다.';
    },
    // 테스트: 25초 믹스를 오프라인으로 렌더하고 수치로 돌려준다
    renderOffline: function (opt) {
      opt = opt || {};
      var sr = opt.sampleRate || 48000, len = Math.ceil((T.total + T.run.shift) * sr);
      var oc = new OfflineAudioContext(2, len, sr), t0 = performance.now();
      var s = new Session(oc, 0, { voiceBuffers: opt.withFiles ? voiceBufs : null, raw: !!opt.raw, solo: opt.solo ? new RegExp(opt.solo) : null });
      s.pump(1e9);
      var buildMs = performance.now() - t0;
      return oc.startRendering().then(function (buf) {
        var L = buf.getChannelData(0), R = buf.getChannelData(1), win = Math.floor(sr * 0.25), rms = [], peak = 0, i, k;
        for (k = 0; k * win < len; k++) {
          var sum = 0, n = 0;
          for (i = k * win; i < Math.min(len, (k + 1) * win); i++) {
            sum += L[i] * L[i] + R[i] * R[i]; n += 2;
            var ab = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (ab > peak) peak = ab;
          }
          rms.push(Math.round(10 * Math.log10(Math.max(1e-12, sum / n)) * 10) / 10);
        }
        function at(t) { return rms[Math.floor(t / 0.25)]; }
        function maxIn(a, b) { var m = -999; for (var j = Math.floor(a / 0.25); j < Math.ceil(b / 0.25) && j < rms.length; j++) m = Math.max(m, rms[j]); return m; }
        function exactPeak(a, b) { var m = 0; for (var j = Math.floor(a * sr); j < Math.min(len, b * sr); j++) m = Math.max(m, Math.abs(L[j]), Math.abs(R[j])); return m > 0 ? Math.round(200 * Math.log10(m)) / 10 : -999; }
        var ev = {}, list = { explosion: T.explosion, eruption1: T.eruptions[0][0], eruption2: T.eruptions[1][0], eruption3: T.eruptions[2][0], collapse: T.collapse, windStop: T.windStop, sigil: T.sigil[0], ruptureCrack: T.ruptureCrack, rupture: T.rupture[0], footstep: T.footstep, line1: T.lines[0][0], line2: T.lines[1][0], line3: T.lines[2][0], impact: T.impact, cut: T.cut };
        Object.keys(list).forEach(function (key) { var t = list[key]; ev[key] = { t: t, before: at(t - 0.25), after: maxIn(t, t + 0.5) }; });
        ev.windStop.window_11_75 = at(11.8); ev.windStop.window_12_00 = at(12.05); ev.windStop.window_12_25 = at(12.3);
        ev.cut.peakAfterCut_dB = exactPeak(T.cut + 0.008, T.total);
        // 동시에 살아있는 노드 수 (실시간 예약 방식 기준)
        var maxN = 0, maxAt = 0, base = 15;
        for (var x = 0; x < T.total; x += 0.05) {
          var cnt = base;
          for (i = 0; i < s.stat.length; i++) if (s.stat[i][0] <= x && x < s.stat[i][1]) cnt += s.stat[i][2];
          if (cnt > maxN) { maxN = cnt; maxAt = Math.round(x * 100) / 100; }
        }
        s.dispose();
        return { rms: rms, window: 0.25, peak: Math.round(200 * Math.log10(Math.max(1e-9, peak))) / 10, events: ev, maxNodes: maxN, maxNodesAt: maxAt, groups: s.stat.length, buildMs: Math.round(buildMs), renderMs: Math.round(performance.now() - t0) };
      });
    }
  };

  // 기본 샘플레이트용 음원을 미리 만들어 둔다 (ENTER 를 누른 뒤 지연을 줄인다)
  setTimeout(function () { try { genAssets(48000); } catch (e) { /* prepare 에서 다시 시도 */ } }, 0);
})(this);
