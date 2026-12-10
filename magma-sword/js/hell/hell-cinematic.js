/*
 * hell-cinematic.js — 15초 컷신의 연출 (타임라인, 1인칭 카메라, 후처리, 자막, 시작/종료)
 * 카메라는 마우스가 아니라 타임라인이 움직인다. 모든 상태는 시각 t 의 함수라서 임의 시점으로 건너뛸 수 있다.
 *
 *   HellCinematic.play()    처음부터 재생
 *   HellCinematic.seek(t)   t 초 장면을 정지 화면으로 (점검용)
 *   HellCinematic.finish()  즉시 종료
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, Hell = global.Hell;
  var TOTAL = 15, CUT = 14.72;                     // CUT: 완전한 암전으로 끊기는 시각

  var LINES = [                                    // [시작, 끝, 대사]
    [9.2, 11.0, "So... you've finally arrived in Hell."],
    [11.35, 12.7, 'You will obey the Sovereign.'],
    [13.0, 14.45, 'Without question. Without hesitation.']
  ];

  // ---- 타임라인 트랙: [시각, 값] — 구간마다 부드럽게 가속·감속한다 ----
  var TRACK = {
    yaw: [[0, 0.07], [2, 0.03], [3.8, -0.05], [5.0, 1.02], [5.25, 1.02], [6.25, -0.56], [6.5, -0.56], [7.7, 0], [15, 0]],
    pitch: [[0, -0.3], [2, -0.22], [3.8, 0.0], [5.0, 0.47], [5.25, 0.47], [6.25, 0.09], [6.5, 0.09], [7.7, 0.1], [9.2, 0.17], [15, 0.19]],
    roll: [[0, 0.24], [2, 0.17], [3.9, 0], [15, 0]],
    y: [[0, 0.42], [2, 0.5], [3.9, 1.7], [15, 1.7]],
    z: [[0, 2.4], [4, 1.7], [9, 0.9], [14, -0.1], [15, -0.1]],
    fov: [[0, 64], [6.4, 64], [9.2, 44], [14, 40], [15, 40]],
    presence: [[0, 0], [6.1, 0], [8.7, 1], [15, 1]],
    entityZ: [[0, -27.5], [6.0, -27.5], [9.3, -11], [15, -11]],
    eye: [[0, 0], [7.9, 0], [9.1, 1], [14.0, 1], [14.5, 6], [15, 6]],
    flameAll: [[0, 1], [9, 1], [14, 0.36], [15, 0.36]],
    wallBoost: [[0, 0], [6.3, 0], [7.3, 1.1], [8.9, 0.2], [15, 0]],         // 존재의 등장에 불길이 치솟는다
    smokeThin: [[0, 1], [6.4, 1], [9.4, 0.35], [15, 0.3]],
    redLight: [[0, 0], [8.4, 0], [10, 2.6], [14, 3.4], [14.5, 9], [15, 9]],
    vignette: [[0, 1.5], [3.9, 1.0], [6.4, 1.0], [9.2, 1.45], [15, 1.6]],  // 존재에 초점이 모일수록 주변이 어두워진다
    flash: [[0, 0], [14.3, 0], [14.68, 1.2], [15, 1.2]],
    shake: [[0, 0], [7.1, 0], [7.3, 0.3], [7.9, 0], [14.05, 0], [14.6, 1], [15, 1]],
    surge: [[0, 0], [6.6, 0], [7.4, 1], [9.5, 0.3], [14.0, 0.3], [14.5, 1.3], [15, 1.3]],
    rays: [[0, 0], [6.7, 0], [7.4, 0.4], [9.2, 0.3], [14.0, 0.5], [14.6, 1.8], [15, 1.8]]
  };
  function ease(x) { return x * x * x * (x * (x * 6 - 15) + 10); }
  function track(keys, t) {
    if (t <= keys[0][0]) return keys[0][1];
    for (var i = 1; i < keys.length; i++) {
      if (t <= keys[i][0]) { var a = keys[i - 1], b = keys[i]; return a[1] + (b[1] - a[1]) * ease((t - a[0]) / (b[0] - a[0])); }
    }
    return keys[keys.length - 1][1];
  }
  function ss(a, b, x) { var v = Math.min(1, Math.max(0, (x - a) / (b - a))); return v * v * (3 - 2 * v); }
  var BOLTS = [3.3, 5.55, 7.2, 10.95, 12.9, 14.3];
  function skyFlash(t) {
    var v = 0;
    for (var i = 0; i < BOLTS.length; i++) {
      var d = t - BOLTS[i];
      if (d > 0 && d < 0.7) v += Math.exp(-d * 6) * (0.55 + 0.45 * Math.sin(d * 70));
    }
    return v;
  }
  function ring(t) {
    if (t > 7.15 && t < 8.1) { var p = (t - 7.15) / 0.95; return [p * 1.1, 0.5 * (1 - p)]; }
    if (t > 14.25) return [(t - 14.25) / 0.47 * 1.0, 1];
    return [0, 0];
  }
  function hash(x) { var v = Math.sin(x * 12.9898) * 43758.5453; return v - Math.floor(v); }

  // ------------------------------------------------------------------
  // 렌더러 + 후처리 (블룸 → 색수차·열기 아지랑이·비네트·필름 입자·톤매핑)
  // ------------------------------------------------------------------
  var el = {
    canvas: document.getElementById('hell'), gate: document.getElementById('gate'), start: document.getElementById('start'),
    end: document.getElementById('end'), replay: document.getElementById('replay'), sub: document.getElementById('sub'),
    note: document.getElementById('note'), bars: document.getElementById('bars')
  };
  var renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(global.PERF ? global.PERF.pr(1.5) : Math.min(global.devicePixelRatio || 1, 1.5));
  renderer.setClearColor(0x000000);

  var world = Hell.buildWorld(), scene = world.scene, camera = world.camera;

  var composer = new THREE.EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
  composer.addPass(new THREE.RenderPass(scene, camera));
  var bloom = new THREE.UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.6, 0.85);
  composer.addPass(bloom);
  var shadowCam = new THREE.PerspectiveCamera();             // 그림자 존재(레이어 1)만 블룸 뒤에 덧그린다
  var shadowPass = new THREE.RenderPass(scene, shadowCam);
  shadowPass.clear = false; shadowPass.clearDepth = true;
  composer.addPass(shadowPass);
  var grade = new THREE.ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uFade: { value: 0 }, uVig: { value: 1 }, uFlash: { value: 0 }, uExposure: { value: 1.0 },
      uCenter: { value: new THREE.Vector2(0.5, 0.5) }, uRays: { value: 0 }, uRing: { value: new THREE.Vector2(0, 0) }, uAspect: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform sampler2D tDiffuse; uniform float uTime, uFade, uVig, uFlash, uExposure, uRays, uAspect; uniform vec2 uCenter, uRing; varying vec2 vUv;',
      'vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
      'float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
      'void main(){',
      '  vec2 uv = vUv;',
      '  uv.x += sin(uv.y * 46.0 + uTime * 3.2) * 0.0011 * (1.0 - uv.y);',            // 지면의 열기 아지랑이
      '  vec2 cd = (uv - uCenter) * vec2(uAspect, 1.0); float cl = length(cd);',
      '  float wave = smoothstep(0.07, 0.0, abs(cl - uRing.x)) * uRing.y;',
      '  uv += (uv - uCenter) / max(cl, 0.001) * wave * 0.022;',
      '  vec2 d = uv - 0.5; float r = dot(d, d);',
      '  vec2 off = d * r * 0.022;',                                                   // 가장자리 색수차
      '  vec3 c = vec3(texture2D(tDiffuse, uv - off).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv + off).b);',
      '  if (uRays > 0.001) {',
      '    vec2 dir = uCenter - uv; vec3 rays = vec3(0.0);',
      '    for (int i = 1; i <= 10; i++) rays += max(texture2D(tDiffuse, uv + dir * float(i) * 0.05).rgb - 0.8, 0.0) * (1.0 - float(i) / 11.0);',
      '    c += rays * vec3(1.0, 0.55, 0.4) * 0.13 * uRays;',
      '  }',
      '  c += vec3(1.6, 0.3, 0.06) * wave * 0.9;',
      '  c += vec3(1.0, 0.045, 0.02) * uFlash * (1.15 - r * 1.6);',                    // 마지막 붉은 폭발
      '  c = aces(c * uExposure);',
      '  c *= 1.0 - smoothstep(0.1, 0.62, r * uVig) * 0.85;',
      '  c = pow(c, vec3(1.0 / 2.2));',
      '  c += (rnd(uv * 800.0 + uTime) - 0.5) * 0.035;',                               // 필름 입자
      '  gl_FragColor = vec4(c * uFade, 1.0);',
      '}'
    ].join('\n')
  });
  composer.addPass(grade);

  function resize() {
    var w = el.canvas.clientWidth, h = el.canvas.clientHeight;
    if (!w || !h) return false;
    var pr = renderer.getPixelRatio();
    if (el.canvas.width !== Math.floor(w * pr) || el.canvas.height !== Math.floor(h * pr)) {
      renderer.setSize(w, h, false); composer.setSize(w, h);
      camera.aspect = w / h;
    }
    return true;
  }

  // ------------------------------------------------------------------
  // 한 프레임: 시각 t 의 장면을 그린다
  // ------------------------------------------------------------------
  function speakAmount(t) {
    for (var i = 0; i < LINES.length; i++) if (t >= LINES[i][0] && t <= LINES[i][1]) return ss(LINES[i][0], LINES[i][0] + 0.2, t) * (1 - ss(LINES[i][1] - 0.25, LINES[i][1], t));
    return 0;
  }
  function renderAt(t) {
    if (!resize()) return;
    // 1인칭 카메라: 트랙 + 숨·고갯짓 + 깨어나는 순간의 휘청임 + 마지막 흔들림
    var wake = 1 - ss(2.0, 4.6, t), shake = track(TRACK.shake, t), n = Math.floor(t * 40);
    var yaw = track(TRACK.yaw, t) + Math.sin(t * 0.9) * 0.012 + Math.sin(t * 2.3) * 0.004 + wake * Math.sin(t * 1.7) * 0.035;
    var pitch = track(TRACK.pitch, t) + Math.sin(t * 1.3 + 1) * 0.008 + wake * Math.sin(t * 2.1 + 0.5) * 0.03;
    var roll = track(TRACK.roll, t) + Math.sin(t * 0.7) * 0.006 + wake * Math.sin(t * 1.3) * 0.03;
    yaw += (hash(n) - 0.5) * 0.03 * shake; pitch += (hash(n + 7.7) - 0.5) * 0.03 * shake;
    camera.position.set(Math.sin(t * 0.6) * 0.03, track(TRACK.y, t) + Math.sin(t * 1.8) * 0.014, track(TRACK.z, t));
    camera.rotation.set(pitch, yaw, roll);
    camera.fov = track(TRACK.fov, t) - 3 * shake; camera.updateProjectionMatrix();

    var flameAll = track(TRACK.flameAll, t), speak = speakAmount(t);
    world.update(t, {
      flameAll: flameAll, flameWall: flameAll * (1 + 0.9 * track(TRACK.wallBoost, t)),
      surge: track(TRACK.surge, t), skyFlash: skyFlash(t),
      presence: track(TRACK.presence, t), entityZ: track(TRACK.entityZ, t),
      eye: track(TRACK.eye, t) * (1 + 0.25 * speak), speak: speak,
      redLight: track(TRACK.redLight, t), smokeThin: track(TRACK.smokeThin, t)
    });

    var flash = track(TRACK.flash, t);
    grade.uniforms.uTime.value = t;
    grade.uniforms.uFade.value = t >= CUT ? 0 : ss(0.25, 3.0, t) * (0.25 + 0.75 * ss(1.6, 3.6, t));     // 어둠 → 희미한 붉은빛 → 눈이 뜨인다
    grade.uniforms.uVig.value = track(TRACK.vignette, t);
    grade.uniforms.uFlash.value = flash;
    var bolt = skyFlash(t), surge = track(TRACK.surge, t), rg = ring(t);
    bloom.strength = 0.58 + 0.7 * flash + 0.08 * surge + 0.12 * bolt;
    grade.uniforms.uExposure.value = 1.0 + 0.16 * bolt;
    camera.updateMatrixWorld();
    var cp = new THREE.Vector3(0, world.entityEyeHeight, track(TRACK.entityZ, t)).project(camera);
    grade.uniforms.uCenter.value.set(cp.x * 0.5 + 0.5, cp.y * 0.5 + 0.5);
    grade.uniforms.uRays.value = cp.z < 1 ? track(TRACK.rays, t) : 0;
    grade.uniforms.uRing.value.set(rg[0], rg[1]);
    grade.uniforms.uAspect.value = camera.aspect;
 shadowCam.copy(camera, false); shadowCam.layers.set(1);
    composer.render();

    // 자막
    var line = '';
    for (var i = 0; i < LINES.length; i++) if (t >= LINES[i][0] && t <= LINES[i][1] + 0.2) line = LINES[i][2];
    if (t >= CUT) line = '';
    if (el.sub.textContent !== line) el.sub.textContent = line;
    el.sub.style.opacity = line ? 1 : 0;
  }

  // ------------------------------------------------------------------
  // 시작 / 재생 / 종료
  // ------------------------------------------------------------------
  var mode = 'idle', startAt = 0, spoken = 0, frames = 0;
  function loop() {
    if (mode === 'playing') {
      var t = (performance.now() - startAt) / 1000;
      if (t >= TOTAL) finish();
      else {
        while (spoken < LINES.length && t >= LINES[spoken][0]) { Hell.Audio.speak(spoken, LINES[spoken][2]); spoken++; }
        renderAt(t); frames++;
      }
    }
    requestAnimationFrame(loop);
  }
  function play() {
    el.gate.style.display = 'none'; el.end.style.display = 'none'; el.bars.classList.add('on');
    Hell.Audio.prepareVoice().then(function () {
      Hell.Audio.start(TOTAL, CUT);
      spoken = 0; frames = 0; startAt = performance.now(); mode = 'playing';
    });
  }
  function finish() {
    if (mode === 'done') return;
    var fps = mode === 'playing' ? frames / Math.max(0.001, (performance.now() - startAt) / 1000) : 0;
    mode = 'done'; Hell.Audio.stop();
    renderer.setRenderTarget(null); renderer.clear();          // 완전한 암전으로 끝난다
    el.sub.style.opacity = 0; el.end.style.display = 'flex'; el.bars.classList.remove('on');
    HellCinematic.lastFps = Math.round(fps);
  }
  function seek(t) {
    mode = 'seek'; Hell.Audio.stop();
    el.gate.style.display = 'none'; el.end.style.display = 'none'; el.bars.classList.add('on');
    renderAt(t);
  }
  el.start.addEventListener('click', play);
  el.replay.addEventListener('click', play);
  global.addEventListener('keydown', function (e) { if (e.key === 'Escape' && mode === 'playing') finish(); });

  var HellCinematic = global.HellCinematic = { play: play, seek: seek, finish: finish, TOTAL: TOTAL, lastFps: 0, mode: function () { return mode; } };

  // 셰이더를 미리 컴파일해 재생 첫 순간의 멈칫거림을 줄인다 (화면에는 검은색만 나온다)
  resize(); renderAt(0);
  el.start.disabled = false;
  if (el.note) el.note.textContent = Hell.VOICE.files.length ? '' : '음성 파일이 없어 브라우저 내장 음성을 임시로 사용합니다.';
  loop();
})(window);
