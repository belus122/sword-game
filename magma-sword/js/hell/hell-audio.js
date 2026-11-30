/*
 * hell-audio.js — 지옥 컷신의 소리 (Web Audio API)
 * 환경음(저음 울림, 바람, 불 타는 소리, 먼 곳의 웅웅거림)은 전부 코드로 합성한다.
 *
 * 목소리:
 *   실제 성우 음성 파일은 이 프로젝트에 없다. 준비되면 아래 Hell.VOICE.files 에 경로 3개를 넣으면
 *   대사 타이밍에 맞춰 재생되고, 저음 보강 + 메아리 + 긴 잔향이 자동으로 걸린다.
 *     Hell.VOICE.files = ['audio/hell_line1.mp3', 'audio/hell_line2.mp3', 'audio/hell_line3.mp3'];
 *   파일이 없으면 브라우저 내장 음성 합성(speechSynthesis)을 임시 대역으로 쓴다 (tts: false 로 끌 수 있다).
 *   임시 대역은 Web Audio 를 거치지 않으므로 메아리·잔향이 걸리지 않는다.
 */
(function (global) {
  'use strict';
  var Hell = global.Hell = global.Hell || {};
  Hell.VOICE = { files: [], tts: true };

  var ctx = null, master = null, reverb = null, live = [], voiceBuffers = [], voiceMode = 'none';

  function noiseBuffer(seconds, brown) {
    var n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0), last = 0;
    for (var i = 0; i < n; i++) {
      var w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }
  function impulse(seconds) {              // 긴 잔향용 임펄스 (지수 감쇠 노이즈)
    var n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (var c = 0; c < 2; c++) {
      var d = buf.getChannelData(c);
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6);
    }
    return buf;
  }
  function loop(buffer) { var s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; live.push(s); return s; }
  function filter(type, freq, q) { var f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; if (q) f.Q.value = q; return f; }
  function gain(v) { var g = ctx.createGain(); g.gain.value = v; return g; }
  function chain() { for (var i = 0; i < arguments.length - 1; i++) arguments[i].connect(arguments[i + 1]); return arguments[arguments.length - 1]; }
  function lfo(freq, depth, param) { var o = ctx.createOscillator(), g = gain(depth); o.frequency.value = freq; o.connect(g); g.connect(param); o.start(); live.push(o); }

  function ensure() {
    if (ctx) return true;
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    return true;
  }

  // 목소리 파일 미리 읽기 (있을 때만). 반환: 'file' | 'tts' | 'none'
  function prepareVoice() {
    var files = Hell.VOICE.files || [];
    if (!files.length || !ensure()) {
      voiceMode = Hell.VOICE.tts && global.speechSynthesis ? 'tts' : 'none';
      return Promise.resolve(voiceMode);
    }
    return Promise.all(files.map(function (url) {
      return fetch(url).then(function (r) { if (!r.ok) throw new Error(url); return r.arrayBuffer(); })
        .then(function (ab) { return ctx.decodeAudioData(ab); });
    })).then(function (bufs) { voiceBuffers = bufs; return (voiceMode = 'file'); })
      .catch(function () { return (voiceMode = Hell.VOICE.tts && global.speechSynthesis ? 'tts' : 'none'); });
  }

  // 컷신 시작과 함께 호출. total: 전체 길이(초), cutAt: 암전 컷 시각
  function start(total, cutAt) {
    if (!ensure()) return;
    stop();
    if (ctx.state === 'suspended') ctx.resume();
    var t0 = ctx.currentTime, white = noiseBuffer(3, false), brown = noiseBuffer(4, true);
    master = gain(0); master.connect(ctx.destination);
    master.gain.setValueAtTime(0, t0); master.gain.linearRampToValueAtTime(0.9, t0 + 2.2);
    master.gain.setValueAtTime(0.9, t0 + cutAt); master.gain.linearRampToValueAtTime(0, t0 + cutAt + 0.04);     // 암전과 함께 끊긴다
    reverb = ctx.createConvolver(); reverb.buffer = impulse(4.5);
    chain(reverb, gain(0.55), master);

    // 저음 울림
    var rum = loop(brown), rumG = gain(0.85);
    chain(rum, filter('lowpass', 75), rumG, master); lfo(0.11, 0.25, rumG.gain); rum.start();
    // 먼 곳의 웅웅거림 (어긋난 저음 두 개)
    [41, 43.6, 61.5].forEach(function (f, i) {
      var o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; live.push(o);
      chain(o, filter('lowpass', 130), gain(i === 2 ? 0.035 : 0.07), master); o.start();
    });
    // 바람
    var wind = loop(white), windF = filter('bandpass', 420, 0.7), windG = gain(0.05);
    chain(wind, windF, windG, master); windG.connect(reverb);
    lfo(0.13, 180, windF.frequency); lfo(0.07, 0.025, windG.gain); wind.start();
    // 불: 낮게 으르렁거리는 화염 + 타닥거리는 소리
    var roar = loop(brown), roarG = gain(0.3);
    chain(roar, filter('bandpass', 260, 0.6), roarG, master); lfo(0.9, 0.08, roarG.gain); roar.start(0, 1.3);
    roarG.gain.setValueAtTime(0.3, t0 + 9); roarG.gain.linearRampToValueAtTime(0.1, t0 + 14);                 // 대사 중에 불이 잦아든다
    var crack = loop(white), crackG = gain(0);
    chain(crack, filter('highpass', 1900), crackG, master); crackG.connect(reverb); crack.start();
    for (var t = 0.4; t < cutAt; t += 0.03 + Math.random() * 0.16) {
      var a = (0.05 + Math.random() * 0.32) * (t > 9 ? 0.5 : 1);
      crackG.gain.setValueAtTime(0.0001, t0 + t);
      crackG.gain.exponentialRampToValueAtTime(a, t0 + t + 0.003);
      crackG.gain.exponentialRampToValueAtTime(0.0001, t0 + t + 0.02 + Math.random() * 0.05);
    }
    // 존재의 등장: 낮게 깔리는 긴장음 (6~9초)
    var pad = ctx.createOscillator(), padG = gain(0); pad.type = 'triangle'; pad.frequency.value = 55; live.push(pad);
    chain(pad, filter('lowpass', 300), padG, master); padG.connect(reverb);
    pad.frequency.setValueAtTime(55, t0 + 6); pad.frequency.linearRampToValueAtTime(51.9, t0 + 14);
    padG.gain.setValueAtTime(0, t0 + 6); padG.gain.linearRampToValueAtTime(0.22, t0 + 9); pad.start();
    // 마지막 충격
    var hitAt = t0 + cutAt - 0.45, boom = ctx.createOscillator(), boomG = gain(0); live.push(boom);
    boom.frequency.setValueAtTime(90, hitAt); boom.frequency.exponentialRampToValueAtTime(24, hitAt + 0.45);
    boomG.gain.setValueAtTime(0.0001, hitAt); boomG.gain.exponentialRampToValueAtTime(1.0, hitAt + 0.03);
    chain(boom, boomG, master); boom.start(hitAt);
    var burst = loop(white), burstG = gain(0);
    chain(burst, filter('lowpass', 900), burstG, master);
    burstG.gain.setValueAtTime(0.0001, hitAt); burstG.gain.exponentialRampToValueAtTime(0.5, hitAt + 0.05); burst.start();
  }

  // 대사 재생. index: 0~2, text: 임시 음성 합성용 문장
  function speak(index, text) {
    if (voiceMode === 'file' && voiceBuffers[index] && ctx && master) {
      var src = ctx.createBufferSource(); src.buffer = voiceBuffers[index]; src.playbackRate.value = 0.94; live.push(src);
      var low = filter('lowshelf', 180), delay = ctx.createDelay(1), fb = gain(0.34), dry = gain(1.0);
      low.gain.value = 9; delay.delayTime.value = 0.27;
      chain(src, low, dry, master);
      chain(low, delay, fb, delay); chain(delay, gain(0.4), master);       // 메아리
      low.connect(reverb); delay.connect(reverb);                           // 긴 잔향
      src.start();
    } else if (voiceMode === 'tts' && global.speechSynthesis) {
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US'; u.pitch = 0; u.rate = 0.72; u.volume = 1;
      var voices = global.speechSynthesis.getVoices().filter(function (v) { return /^en/i.test(v.lang); });
      var male = voices.filter(function (v) { return /male|david|daniel|mark|guy|george|james/i.test(v.name) && !/female/i.test(v.name); })[0];
      if (male || voices[0]) u.voice = male || voices[0];
      global.speechSynthesis.speak(u);
    }
  }

  function stop() {
    live.forEach(function (n) { try { n.stop(); } catch (e) { /* 이미 멈춘 노드 */ } });
    live = [];
    if (master) { try { master.disconnect(); } catch (e) { /* noop */ } master = null; }
    if (global.speechSynthesis) global.speechSynthesis.cancel();
  }

  Hell.Audio = { prepareVoice: prepareVoice, start: start, speak: speak, stop: stop, voiceMode: function () { return voiceMode; } };
})(window);
