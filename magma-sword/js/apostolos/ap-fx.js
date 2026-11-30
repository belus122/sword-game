/*
 * ap-fx.js — MagicCircleController · ParticleController · EnergyWaveController · 번개 · 사슬 · 기운 줄기 · PostProcessingController
 * ------------------------------------------------------------------
 * 입자는 모두 정점 셰이더에서 "시간의 함수"로 움직인다 (CPU 갱신 없음 · 시간을 멈추면 그대로 멈춘다).
 * 효과는 전부 3D 공간 안에 놓인다 — 화면에 덧씌우는 평면 그림은 쓰지 않는다 (후처리의 일그러짐 · 섬광만 화면 공간).
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, AP = global.AP, T = AP.T, W = AP.W, PAL = AP.PAL, sat = AP.sat, ss = AP.ss, hash = AP.hash;
  var ADD = THREE.AdditiveBlending, V3 = THREE.Vector3;

  // 여러 재질이 함께 쓰는 값 (같은 객체를 공유하므로 한 번만 갱신한다)
  AP.shared = {
    uTime: { value: 0 }, uFrontZ: { value: 100 }, uFogC: { value: new THREE.Color(0x06141c) }, uFogD: { value: 0.011 },
    uRedL: { value: new THREE.Vector4(-27, 28, -46, 0) }, uBlueL: { value: new THREE.Vector4(27, 30, -46, 0) }, uGoldL: { value: new THREE.Vector4(0, 4, 0, 0) }
  };

  var UV_VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  var RAY_VS = [
    'varying vec2 vUv; varying vec3 vN; varying vec3 vV;',
    'void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }'].join('\n');

  // ---- 빛줄기 (판 · 원통) — 부서진 아치 사이로 드는 빛, 사도의 기운 기둥 ----
  var RAY_FS = [
    'uniform vec3 uColor; uniform float uOpacity; uniform float uFace; uniform float uPlane; uniform float uTime; uniform float uReveal; uniform float uStreak; uniform float uFlow; uniform vec2 uFade;',
    'varying vec2 vUv; varying vec3 vN; varying vec3 vV;',
    'void main() {',
    '  float f = mix(1.0, pow(abs(dot(normalize(vN), normalize(vV))), max(uFace, 0.01)), step(0.001, uFace));',
    '  float prof = smoothstep(0.0, uFade.x, vUv.y) * smoothstep(1.0, 1.0 - uFade.y, vUv.y);',
    '  float edge = mix(1.0, sin(vUv.x * 3.14159), uPlane);',
    '  float streak = 0.68 + 0.32 * sin(vUv.x * uStreak + sin(vUv.y * 3.0 - uTime * 0.6) * 2.0);',
    '  streak *= 0.8 + 0.2 * sin(vUv.y * 22.0 - uTime * uFlow + vUv.x * 9.0);',
    '  float rev = smoothstep(0.0, 0.12, uReveal * 1.12 - vUv.y);',
    '  gl_FragColor = vec4(uColor * uOpacity * f * prof * edge * streak * rev, 1.0);',
    '}'].join('\n');
  AP.rayMaterial = function (color, o) {
    o = o || {};
    return new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: o.opacity === undefined ? 0.3 : o.opacity }, uFace: { value: o.face || 0 }, uPlane: { value: o.plane || 0 },
        uTime: AP.shared.uTime, uReveal: { value: 1 }, uStreak: { value: o.streak || 30 }, uFlow: { value: o.flow || 0 }, uFade: { value: new THREE.Vector2(o.fadeLo === undefined ? 0.3 : o.fadeLo, o.fadeHi === undefined ? 0.2 : o.fadeHi) } },
      vertexShader: RAY_VS, fragmentShader: RAY_FS, transparent: true, blending: ADD, depthWrite: false, side: THREE.DoubleSide, fog: false
    });
  };

  // ---- 흐르는 기운 줄기 (관) — uv.x = 길이 방향 ----
  var STREAM_FS = [
    'uniform vec3 uColor; uniform float uOpacity; uniform float uTime; uniform float uReveal; uniform float uFreq; uniform float uSpeed; uniform float uBase; uniform float uTail;',
    'varying vec2 vUv; varying vec3 vN; varying vec3 vV;',
    'void main() {',
    '  float head = pow(0.5 + 0.5 * sin(vUv.x * uFreq - uTime * uSpeed), 5.0);',
    '  float rev = smoothstep(0.0, 0.06, uReveal * 1.06 - vUv.x);',
    '  float ends = smoothstep(0.0, 0.04, vUv.x) * smoothstep(1.0, uTail, vUv.x);',
    '  float f = 0.4 + 0.6 * abs(dot(normalize(vN), normalize(vV)));',
    '  gl_FragColor = vec4(uColor * uOpacity * (uBase + head * 1.6) * rev * ends * f, 1.0);',
    '}'].join('\n');
  AP.streamMaterial = function (color, o) {
    o = o || {};
    return new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: o.opacity === undefined ? 1 : o.opacity }, uTime: AP.shared.uTime, uReveal: { value: 1 },
        uFreq: { value: o.freq || 24 }, uSpeed: { value: o.speed || 3 }, uBase: { value: o.base === undefined ? 0.25 : o.base }, uTail: { value: o.tail === undefined ? 0.94 : o.tail } },
      vertexShader: RAY_VS, fragmentShader: STREAM_FS, transparent: true, blending: ADD, depthWrite: false, side: THREE.DoubleSide, fog: false
    });
  };

  // ---- 마법진 — 서로 다른 속도로 도는 여러 층 ---------------------
  //   layers: [{ kind, color, scale, speed(rad/s), z, gain, delay }] — delay 만큼 늦게 그려진다
  var CIRCLE_FS = [
    'uniform sampler2D uMap; uniform vec3 uColor; uniform float uOpacity; uniform float uReveal; uniform float uPulse; uniform float uTime; varying vec2 vUv;',
    'void main() {',
    '  float a = texture2D(uMap, vUv).a; vec2 p = vUv - 0.5; float ang = atan(p.y, p.x) / 6.2831853 + 0.5; float r = length(p) * 2.0;',
    '  float rev = smoothstep(0.0, 0.05, uReveal * 1.06 - ang);',                                  // 한 바퀴 돌며 그려진다
    '  float head = exp(-abs(uReveal * 1.06 - ang) * 26.0) * step(uReveal, 0.995) * step(0.002, uReveal);',
    '  float pul = 1.0 + uPulse * 2.5 * exp(-pow((r - fract(uTime * 0.45)) / 0.07, 2.0));',
    '  gl_FragColor = vec4(uColor * uOpacity * a * (rev * pul + head * 3.0), 1.0);',
    '}'].join('\n');
  var circlePlane = null;
  AP.MagicCircle = function (layers) {
    var self = this; this.group = new THREE.Group(); this.layers = []; this.span = 0;
    if (!circlePlane) circlePlane = new THREE.PlaneGeometry(2, 2);
    layers.forEach(function (l) {
      var u = { uMap: { value: AP.circleTex(l.kind) }, uColor: { value: new THREE.Color(l.color) }, uOpacity: { value: 0 }, uReveal: { value: 1 }, uPulse: { value: l.pulse || 0 }, uTime: AP.shared.uTime };
      var m = new THREE.Mesh(circlePlane, new THREE.ShaderMaterial({ uniforms: u, vertexShader: UV_VS, fragmentShader: CIRCLE_FS, transparent: true, blending: ADD, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.scale.setScalar(l.scale || 1); m.position.z = l.z || 0; m.frustumCulled = false; self.group.add(m);
      self.layers.push({ m: m, u: u, speed: l.speed || 0, gain: l.gain === undefined ? 1 : l.gain, delay: l.delay || 0, rot: l.rot || 0 });
      self.span = Math.max(self.span, l.delay || 0);
    });
    this.group.visible = false;
  };
  AP.MagicCircle.prototype.set = function (opacity, reveal, time) {
    this.group.visible = opacity > 0.002 && reveal > 0.001;
    if (!this.group.visible) return;
    for (var i = 0; i < this.layers.length; i++) {
      var l = this.layers[i];
      l.u.uOpacity.value = opacity * l.gain; l.u.uReveal.value = sat(reveal * (1 + this.span) - l.delay); l.m.rotation.z = l.rot + l.speed * time;
    }
  };

  // ---- 입자 --------------------------------------------------------
  var PT_FS = 'varying vec3 vCol; varying float vA;\nvoid main() { vec2 p = gl_PointCoord - 0.5; float d = length(p) * 2.0; float a = smoothstep(1.0, 0.0, d); a = a * a * vA; if (a < 0.003) discard; gl_FragColor = vec4(vCol * a, 1.0); }';
  var DIA_FS = 'varying vec3 vCol; varying float vA;\nvoid main() { vec2 p = abs(gl_PointCoord - 0.5) * 2.0; float d = p.x * 1.7 + p.y; float a = smoothstep(1.0, 0.55, d) * vA; if (a < 0.003) discard; gl_FragColor = vec4(vCol * a * (0.6 + 0.8 * smoothstep(0.5, 0.0, d)), 1.0); }';
  function points(n, vs, uniforms, fs) {
    var g = new THREE.BufferGeometry(), seed = new Float32Array(n * 4), r = AP.rng(n * 7 + 5);
    for (var i = 0; i < n * 4; i++) seed[i] = r();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    var p = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: uniforms, vertexShader: vs, fragmentShader: fs || PT_FS, transparent: true, blending: ADD, depthWrite: false, fog: false }));
    p.frustumCulled = false; p.userData.full = n;
    return p;
  }
  var COMMON = 'attribute vec4 aSeed; uniform float uTime; uniform float uScale; uniform float uOpacity; varying vec3 vCol; varying float vA;\n';
  var RED = 'vec3(1.0, 0.12, 0.2)', BLUE = 'vec3(0.56, 0.84, 1.0)', GOLD = 'vec3(1.0, 0.8, 0.45)';
  function baseU(extra) { var u = { uTime: { value: 0 }, uScale: { value: 600 }, uOpacity: { value: 0 } }; for (var k in extra) u[k] = extra[k]; return u; }

  AP.Particles = function () {
    var q = AP.q.part, self = this;
    this.group = new THREE.Group(); this.list = [];
    function add(name, n, vs, u, fs) { var p = points(Math.max(8, Math.floor(n * q)), vs, u, fs); p.userData.full = Math.max(8, Math.floor(n * q)) / q; self[name] = p; self[name + 'U'] = u; self.group.add(p); self.list.push(p); }

    // 1) 떠다니는 먼지 — 카메라 둘레의 상자 안을 끝없이 맴돈다. 사도가 깨어나면 왼쪽은 붉게, 오른쪽은 푸르게 물든다.
    add('dust', 3000, COMMON + [
      'uniform vec3 uCam; uniform vec3 uBox; uniform float uRed; uniform float uBlue;',
      'void main() {',
      '  vec3 p = aSeed.xyz * uBox + vec3(sin(uTime * 0.13 + aSeed.y * 31.0) * 0.7, uTime * 0.04 * (0.4 + aSeed.w), cos(uTime * 0.11 + aSeed.x * 27.0) * 0.7);',
      '  p = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;',
      '  vec4 mv = viewMatrix * vec4(p, 1.0); float dz = -mv.z;',
      '  gl_PointSize = (0.012 + 0.03 * aSeed.w * aSeed.w) * uScale / max(dz, 0.4);',
      '  float tw = 0.6 + 0.4 * sin(uTime * (0.8 + aSeed.z * 2.0) + aSeed.x * 40.0);',
      '  vA = uOpacity * tw * smoothstep(0.7, 3.0, dz) * (1.0 - smoothstep(uBox.z * 0.32, uBox.z * 0.5, dz));',
      '  vCol = mix(vec3(0.1, 0.78, 0.76), vec3(0.85, 1.0, 1.0), step(0.72, aSeed.z));',
      '  vCol = mix(vCol, ' + RED + ', uRed * smoothstep(3.0, -9.0, p.x)); vCol = mix(vCol, ' + BLUE + ', uBlue * smoothstep(-3.0, 9.0, p.x));',
      '  gl_Position = projectionMatrix * mv;',
      '}'].join('\n'), baseU({ uCam: { value: new V3() }, uBox: { value: new V3(30, 16, 30) }, uRed: { value: 0 }, uBlue: { value: 0 } }));

    // 2) 허공에 걸린 작은 별들 — 성소 전체에 드문드문, 천천히 깜빡인다
    add('motes', 900, COMMON + [
      'void main() {',
      '  vec3 p = vec3((aSeed.x - 0.5) * 150.0, 1.0 + aSeed.y * 72.0, 34.0 - aSeed.z * 150.0)',
      '         + vec3(sin(uTime * 0.07 + aSeed.w * 20.0), sin(uTime * 0.09 + aSeed.x * 30.0) * 0.6, cos(uTime * 0.06 + aSeed.y * 25.0)) * 1.2;',
      '  vec4 mv = viewMatrix * vec4(p, 1.0); float dz = -mv.z;',
      '  gl_PointSize = (0.07 + 0.2 * aSeed.w * aSeed.w) * uScale / max(dz, 2.0);',
      '  float tw = pow(0.5 + 0.5 * sin(uTime * (0.5 + aSeed.z * 1.6) + aSeed.w * 50.0), 2.0);',
      '  vA = uOpacity * (0.25 + 0.75 * tw) * smoothstep(1.5, 6.0, dz);',
      '  vCol = mix(vec3(0.1, 0.78, 0.76), vec3(0.85, 1.0, 1.0), aSeed.w);',
      '  gl_Position = projectionMatrix * mv;',
      '}'].join('\n'), baseU({}));

    // 3) 검으로 모여드는 청록빛 알갱이 — 성소가 +21 검을 알아본다
    add('gather', 520, COMMON + [
      'uniform vec3 uTarget; uniform vec3 uAxis;',
      'void main() {',
      '  float life = fract(aSeed.w + uTime * (0.07 + 0.08 * aSeed.z));',
      '  float k = pow(1.0 - life, 1.7);',
      '  float a = aSeed.x * 6.2831853 + life * 5.0; float el = (aSeed.y - 0.35) * 2.2;',
      '  float r = (0.3 + 2.4 * aSeed.z) * k + 0.02;',
      '  vec3 p = uTarget + uAxis * (aSeed.y * 1.1) + vec3(cos(a) * cos(el) * r, sin(el) * r * 0.8 + 0.3 * k, sin(a) * cos(el) * r);',
      '  vec4 mv = viewMatrix * vec4(p, 1.0); float dz = -mv.z;',
      '  gl_PointSize = (0.007 + 0.016 * aSeed.y) * uScale / max(dz, 0.2);',
      '  vA = uOpacity * sin(life * 3.14159) * smoothstep(0.1, 0.45, dz);',
      '  vCol = mix(vec3(0.1, 0.78, 0.76), vec3(0.6, 0.95, 1.0), aSeed.x);',
      '  gl_Position = projectionMatrix * mv;',
      '}'].join('\n'), baseU({ uTarget: { value: new V3() }, uAxis: { value: new V3(0, 1, 0) } }));

    // 4) 적색 사도의 불티 — 거칠게 솟구치며 깜빡인다
    add('embers', 1500, COMMON + [
      'uniform vec3 uSrc;',
      'void main() {',
      '  float life = fract(aSeed.w + uTime * (0.06 + 0.1 * aSeed.z));',
      '  vec3 p = uSrc + vec3((aSeed.x - 0.5) * 48.0, -24.0 + life * (40.0 + 30.0 * aSeed.y), (aSeed.y - 0.5) * 28.0);',
      '  p.x += sin(uTime * 1.3 + aSeed.z * 40.0 + life * 9.0) * 2.2 * life; p.z += cos(uTime * 1.1 + aSeed.x * 33.0) * 1.6 * life;',
      '  vec4 mv = viewMatrix * vec4(p, 1.0); float dz = -mv.z;',
      '  gl_PointSize = (0.12 + 0.34 * aSeed.z * aSeed.z) * uScale / max(dz, 0.5);',
      '  float fl = 0.5 + 0.5 * sin(uTime * (9.0 + aSeed.x * 14.0) + aSeed.y * 50.0);',
      '  vA = uOpacity * fl * sin(life * 3.14159) * smoothstep(2.0, 8.0, dz);',
      '  vCol = mix(' + RED + ', vec3(1.0, 0.55, 0.4), aSeed.z * aSeed.z);',
      '  gl_Position = projectionMatrix * mv;',
      '}'].join('\n'), baseU({ uSrc: { value: new V3() } }));

    // 5) 청색 사도의 결정 가루 — 고리를 이루어 정연하게 내려앉는다 (마름모꼴)
    add('shards', 1100, COMMON + [
      'uniform vec3 uSrc;',
      'void main() {',
      '  float life = fract(aSeed.w + uTime * (0.025 + 0.02 * aSeed.z));',
      '  float ring = floor(aSeed.y * 5.0); float rad = 9.0 + ring * 5.0;',
      '  float a = aSeed.x * 6.2831853 + uTime * 0.12 * (mod(ring, 2.0) * 2.0 - 1.0);',
      '  vec3 p = uSrc + vec3(cos(a) * rad, 30.0 - life * 58.0, sin(a) * rad * 0.6);',
      '  vec4 mv = viewMatrix * vec4(p, 1.0); float dz = -mv.z;',
      '  gl_PointSize = (0.22 + 0.4 * aSeed.z) * uScale / max(dz, 0.5);',
      '  float tw = 0.5 + 0.5 * sin(uTime * 2.0 + aSeed.x * 60.0);',
      '  vA = uOpacity * sin(life * 3.14159) * (0.35 + 0.65 * tw) * smoothstep(2.0, 8.0, dz);',
      '  vCol = mix(vec3(0.42, 0.74, 1.0), vec3(0.95, 0.98, 1.0), aSeed.z);',
      '  gl_Position = projectionMatrix * mv;',
      '}'].join('\n'), baseU({ uSrc: { value: new V3() } }), DIA_FS);

    // 6) 수렴 — 두 사도에게서 검으로 나선을 그리며 쏟아지는 기운 (붉은빛 · 푸른빛) + 봉인에서 솟는 금빛
    add('converge', 3600, COMMON + [
      'uniform vec3 uSrcA; uniform vec3 uSrcB; uniform vec3 uTarget; uniform vec3 uFloor;',
      'void main() {',
      '  float kind = aSeed.x;',
      '  vec3 src = kind < 0.42 ? uSrcA : (kind < 0.84 ? uSrcB : uFloor + vec3((aSeed.y - 0.5) * 12.0, 0.0, (aSeed.z - 0.5) * 12.0));',
      '  float life = fract(aSeed.w + uTime * (0.16 + 0.14 * aSeed.z));',
      '  float e = life * life * (3.0 - 2.0 * life); e = mix(life, e * e, 0.6);',
      '  vec3 dir = uTarget - src; dir /= max(length(dir), 0.001);',
      '  vec3 side = normalize(cross(dir, vec3(0.0, 1.0, 0.001))); vec3 up2 = cross(side, dir);',
      '  float ang = aSeed.y * 6.2831853 + life * 9.0 + uTime * 0.6;',
      '  float rad = (0.6 + 7.0 * aSeed.z * aSeed.z) * pow(1.0 - life, 1.3) * smoothstep(0.0, 0.12, life) * step(kind, 0.84) + 0.02;',
      '  vec3 p = mix(src, uTarget + vec3(0.0, (aSeed.y - 0.3) * 0.9, 0.0), e) + (side * cos(ang) + up2 * sin(ang)) * rad;',
      '  vec4 mv = viewMatrix * vec4(p, 1.0); float dz = -mv.z;',
      '  gl_PointSize = (0.012 + 0.2 * aSeed.y * (1.0 - life) * (1.0 - life)) * uScale / max(dz, 0.6);',
      '  vA = uOpacity * smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.86, 1.0, life)) * smoothstep(0.5, 1.6, dz);',
      '  vCol = kind < 0.42 ? ' + RED + ' : (kind < 0.84 ? ' + BLUE + ' : ' + GOLD + ');',
      '  gl_Position = projectionMatrix * mv;',
      '}'].join('\n'), baseU({ uSrcA: { value: new V3() }, uSrcB: { value: new V3() }, uTarget: { value: new V3() }, uFloor: { value: new V3(0, W.DAIS, 0) } }));

    // 7) 완성의 순간 터져 나오는 빛알 — 느려지다가, 모든 것이 멈출 때 허공에 그대로 걸린다
    add('burst', 900, COMMON + [
      'uniform vec3 uTarget; uniform float uAge;',
      'void main() {',
      '  vec3 d = normalize(aSeed.xyz - 0.5 + vec3(0.0, 0.1, 0.0)); float sp = 1.2 + 9.0 * aSeed.w * aSeed.w;',
      '  float tt = max(uAge, 0.0); float dist = sp * (1.0 - exp(-tt * 1.5)) / 1.5;',
      '  vec3 p = uTarget + vec3(0.0, 0.5, 0.0) + d * dist + vec3(0.0, -0.03 * tt * tt, 0.0);',
      '  vec4 mv = viewMatrix * vec4(p, 1.0); float dz = -mv.z;',
      '  gl_PointSize = (0.03 + 0.075 * aSeed.w) * uScale / max(dz, 0.15);',
      '  vA = uOpacity * step(0.0, uAge) * exp(-tt * 0.3) * (0.6 + 0.4 * sin(tt * 8.0 + aSeed.x * 40.0)) * smoothstep(0.12, 0.5, dz);',
      '  vCol = mix(' + GOLD + ', mix(' + RED + ', ' + BLUE + ', step(0.5, aSeed.y)), step(0.55, aSeed.z));',
      '  gl_Position = projectionMatrix * mv;',
      '}'].join('\n'), baseU({ uTarget: { value: new V3() }, uAge: { value: -1 } }));
  };

  // ---- 검 둘레를 도는 고대 문자 (수렴) -----------------------------
  AP.RuneOrbit = function (n) {
    n = n || 30;
    var g = new THREE.InstancedBufferGeometry(), base = new THREE.PlaneGeometry(1, 1), r = AP.rng(77), prm = new Float32Array(n * 4), col = new Float32Array(n * 3), c = new THREE.Color();
    g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
    for (var i = 0; i < n; i++) {
      prm[i * 4] = r() * 6.2832; prm[i * 4 + 1] = 0.55 + r() * 0.95; prm[i * 4 + 2] = -0.5 + r() * 2.1; prm[i * 4 + 3] = Math.floor(r() * 64);
      c.set(i % 3 === 0 ? PAL.gold : (i % 3 === 1 ? PAL.crimson : PAL.ice)).toArray(col, i * 3);
    }
    g.setAttribute('aPrm', new THREE.InstancedBufferAttribute(prm, 4)); g.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 3));
    g.instanceCount = n;
    this.u = { uMap: { value: AP.runeAtlas() }, uTime: AP.shared.uTime, uOpacity: { value: 0 }, uCenter: { value: new V3() }, uSpread: { value: 1 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, blending: ADD, depthWrite: false, side: THREE.DoubleSide, fog: false,
      vertexShader: [
        'attribute vec4 aPrm; attribute vec3 aCol; uniform float uTime; uniform vec3 uCenter; uniform float uSpread; varying vec2 vUv; varying vec3 vCol;',
        'void main() {',
        '  float g = aPrm.w; vUv = (uv + vec2(mod(g, 8.0), 7.0 - floor(g / 8.0))) / 8.0;',
        '  float dirn = mod(g, 2.0) * 2.0 - 1.0; float a = aPrm.x + uTime * (0.5 + 0.4 * fract(g * 0.37)) * dirn; float r = aPrm.y * uSpread;',
        '  vec3 c = uCenter + vec3(cos(a) * r, aPrm.z + 0.08 * sin(uTime * 1.3 + g), sin(a) * r);',
        '  vec3 right = vec3(-sin(a), 0.0, cos(a)); float s = 0.09 + 0.07 * fract(g * 0.61);',
        '  vCol = aCol * (0.7 + 0.3 * sin(uTime * 3.0 + g * 1.7));',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(c + right * position.x * s + vec3(0.0, position.y * s * 1.3, 0.0), 1.0);',
        '}'].join('\n'),
      fragmentShader: 'uniform sampler2D uMap; uniform float uOpacity; varying vec2 vUv; varying vec3 vCol;\nvoid main() { float m = texture2D(uMap, vUv).a; gl_FragColor = vec4(vCol * m * uOpacity * 2.2, 1.0); }'
    }));
    this.mesh.frustumCulled = false;
  };

  // ---- 기운의 파동 — 정해진 시각에 한 번씩 퍼져 나간다 --------------
  var WAVE_FS = [
    'uniform vec3 uColor; uniform float uOpacity; uniform float uWidth; varying vec2 vUv;',
    'void main() { float r = length(vUv - 0.5) * 2.0; float b = exp(-pow((r - 0.9) / uWidth, 2.0)); float trail = smoothstep(0.2, 0.9, r) * step(r, 0.9) * 0.18;',
    '  gl_FragColor = vec4(uColor * uOpacity * (b + trail), 1.0); }'].join('\n');
  var SHELL_FS = [
    'uniform vec3 uColor; uniform float uOpacity; varying vec3 vN; varying vec3 vV; varying vec2 vUv;',
    'void main() { float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); f = pow(f, 3.0); gl_FragColor = vec4(uColor * uOpacity * f, 1.0); }'].join('\n');
  AP.Waves = function () {
    var self = this, P = PAL, D = W.DAIS + 0.06, C = W.CRIMSON, B = W.BLUE, CL = W.CLASH, SW = W.SWORD;
    this.group = new THREE.Group(); this.items = [];
    var plane = new THREE.PlaneGeometry(2, 2), sphere = new THREE.SphereGeometry(1, 40, 20);
    function mat(fs, color, extra) {
      var u = { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 } };
      for (var k in extra) u[k] = extra[k];
      return new THREE.ShaderMaterial({ uniforms: u, vertexShader: RAY_VS, fragmentShader: fs, transparent: true, blending: ADD, depthWrite: false, side: THREE.DoubleSide, fog: false });
    }
    // [시각, 종류(f=바닥 고리 · s=구형 · w=세로 고리), 색, 중심, 최대 반지름, 지속, 세기]
    [[T.sealOn, 'f', P.cyan, [0, D, W.STAND_Z], 26, 3.6, 1.0],
      [T.crimson, 'f', P.crimson, [-5.4, D, 0], 90, 3.0, 1.6], [T.crimson + 0.35, 'f', P.scarlet, [-5.4, D, 0], 90, 3.6, 1.0], [T.crimson + 0.1, 's', P.crimson, [-5.4, 1, 0], 70, 2.6, 0.7],
      [T.crimsonPulse, 's', P.crimson, [C[0], 44, C[2]], 120, 2.6, 1.3], [T.crimsonPulse + 0.05, 'f', P.scarlet, [C[0], 0.4, C[2]], 130, 3.0, 1.6], [T.crimsonPulse + 0.5, 'f', P.crimson, [C[0], 0.4, C[2]], 130, 3.6, 0.9],
      [T.blue + 0.6, 'f', P.ice, [5.4, D, 0], 90, 3.8, 1.3], [T.blue + 1.1, 'f', P.blueWhite, [5.4, D, 0], 90, 4.4, 0.7], [T.blueForm + 3.2, 's', P.ice, [B[0], 46, B[2]], 110, 3.8, 0.8],
      [T.collide, 's', P.blueWhite, CL, 80, 2.6, 1.6], [T.collide + 0.15, 's', P.crimson, CL, 70, 3.2, 1.0], [T.collide + 0.3, 's', P.ice, CL, 74, 3.6, 1.0], [T.collide + 0.05, 'w', P.gold3, CL, 70, 3.0, 1.4],
      [T.shatter, 'f', P.gold, [0, D, 0], 40, 3.0, 1.2], [T.chains + 1.5, 'f', P.gold, [0, D, 0], 40, 3.0, 0.8],
      [T.release, 's', P.blueWhite, SW, 46, 2.2, 0.35], [T.release + 0.05, 'f', P.crimson, [0, D, SW[2]], 50, 2.6, 1.4], [T.release + 0.3, 'f', P.ice, [0, D, SW[2]], 50, 3.0, 1.4],
      [T.transform + 0.9, 'f', P.gold, [0, D, SW[2]], 40, 2.4, 1.0], [T.transform + 2.2, 'f', P.crimson, [0, D, SW[2]], 40, 2.4, 1.0], [T.transform + 3.4, 'f', P.ice, [0, D, SW[2]], 40, 2.4, 1.0], [T.transform + 4.5, 'f', P.gold, [0, D, SW[2]], 40, 2.2, 1.0],
      [T.transform + 2.2, 's', P.crimson, SW, 30, 2.0, 0.16], [T.transform + 3.4, 's', P.ice, SW, 30, 2.0, 0.16],
      [T.formed, 's', P.gold3, SW, 60, 2.6, 0.4], [T.formed + 0.05, 'f', P.gold, [0, D, SW[2]], 70, 3.0, 1.6], [T.formed + 0.4, 'f', P.blueWhite, [0, D, SW[2]], 70, 3.6, 0.8],
      [T.pulse + 0.25, 'f', P.gold3, [0, D, SW[2]], 34, 2.4, 0.9]
    ].forEach(function (d) {
      var m = d[1] === 's' ? new THREE.Mesh(sphere, mat(SHELL_FS, d[2])) : new THREE.Mesh(plane, mat(WAVE_FS, d[2], { uWidth: { value: 0.03 } }));
      if (d[1] === 'f') m.rotation.x = -Math.PI / 2;
      m.position.fromArray(d[3]); m.visible = false; m.frustumCulled = false; self.group.add(m);
      self.items.push({ m: m, t0: d[0], max: d[4], dur: d[5], gain: d[6], shell: d[1] === 's' });
    });
  };
  AP.Waves.prototype.update = function (t) {
    for (var i = 0; i < this.items.length; i++) {
      var it = this.items[i], u = (t - it.t0) / it.dur;
      if (u <= 0 || u >= 1) { it.m.visible = false; continue; }
      it.m.visible = true;
      var r = it.max * (1 - Math.pow(1 - u, 2.1));
      it.m.scale.setScalar(it.shell ? r : r / 0.9);
      it.m.material.uniforms.uOpacity.value = it.gain * (it.shell ? 0.5 : 1.1) * Math.pow(1 - u, 1.4) * sat(u * 12);
    }
  };

  // ---- 번개 — 두 점을 잇는 꺾인 빛줄기 (카메라를 향한 띠) -----------
  var BOLT_FS = 'uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;\nvoid main() { float e = 1.0 - abs(vUv.y - 0.5) * 2.0; float c = pow(e, 3.0); gl_FragColor = vec4((uColor * e * 0.7 + vec3(1.0) * c * 0.9) * uOpacity, 1.0); }';
  AP.Lightning = function (count) {
    var N = this.N = 22; this.group = new THREE.Group(); this.bolts = [];
    for (var b = 0; b < count; b++) {
      var g = new THREE.BufferGeometry(), pos = new Float32Array((N + 1) * 2 * 3), uv = new Float32Array((N + 1) * 2 * 2), idx = [];
      for (var i = 0; i <= N; i++) { uv[i * 4] = i / N; uv[i * 4 + 1] = 0; uv[i * 4 + 2] = i / N; uv[i * 4 + 3] = 1; if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
      var u = { uColor: { value: new THREE.Color() }, uOpacity: { value: 0 } };
      var m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, vertexShader: UV_VS, fragmentShader: BOLT_FS, transparent: true, blending: ADD, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.frustumCulled = false; m.visible = false; this.group.add(m); this.bolts.push({ m: m, u: u, pos: pos });
    }
    this._d = new V3(); this._n1 = new V3(); this._n2 = new V3(); this._p = new V3(); this._w = new V3(); this._c = new V3();
  };
  // i 번째 번개: a → b, 색, 굵기, 휘는 폭, 세기(0 이면 끔), t(시간 — rate 에 맞춰 모양이 바뀐다)
  AP.Lightning.prototype.set = function (i, a, b, color, width, amp, power, t, rate, cam) {
    var bo = this.bolts[i]; if (!bo) return;
    var frame = Math.floor(t * (rate || 14)), fl = hash(frame * 3.1 + i * 17.7);
    if (power <= 0.01 || fl < 0.25) { bo.m.visible = false; return; }           // 깜빡임: 네 번에 한 번은 꺼진다
    bo.m.visible = true; bo.u.uColor.value.set(color); bo.u.uOpacity.value = power * (0.6 + 0.8 * fl);
    var N = this.N, d = this._d.subVectors(b, a), n1 = this._n1, n2 = this._n2, p = this._p, w = this._w, c = this._c, pos = bo.pos, seed = frame * 7.3 + i * 101.3;
    n1.set(d.z, 0.3 * d.x, -d.x).normalize(); n2.crossVectors(d, n1).normalize(); n1.crossVectors(n2, d).normalize();
    c.copy(cam.position);
    for (var j = 0; j <= N; j++) {
      var s = j / N, env = Math.sin(Math.PI * s), blk = Math.floor(j / 4);
      var o1 = ((hash(seed + j * 1.7) - 0.5) * 0.7 + (hash(seed + blk * 9.1 + 50) - 0.5) * 1.3 + Math.sin(s * 6.28 + seed) * 0.4) * amp * env;
      var o2 = ((hash(seed + j * 2.9 + 20) - 0.5) * 0.7 + (hash(seed + blk * 5.3 + 80) - 0.5) * 1.3) * amp * env;
      p.copy(a).addScaledVector(d, s).addScaledVector(n1, o1).addScaledVector(n2, o2);
      w.subVectors(c, p); var near = Math.min(1, w.length() * 0.012 / width);                     // 카메라 가까이에서는 가늘게 (화면에서 굵기가 일정해 보인다)
      w.cross(d).normalize().multiplyScalar(width * near * (0.45 + 0.55 * env) * 0.5);
      pos[j * 6] = p.x + w.x; pos[j * 6 + 1] = p.y + w.y; pos[j * 6 + 2] = p.z + w.z; pos[j * 6 + 3] = p.x - w.x; pos[j * 6 + 4] = p.y - w.y; pos[j * 6 + 5] = p.z - w.z;
    }
    bo.m.geometry.attributes.position.needsUpdate = true;
  };
  AP.Lightning.prototype.off = function (i) { if (this.bolts[i]) this.bolts[i].m.visible = false; };

  // ---- 금빛 사슬 — 봉인에서 솟아 두 진을 잇는다 --------------------
  AP.Chains = function (env, count, links) {
    this.n = count; this.L = links;
    var geo = new THREE.TorusGeometry(0.42, 0.115, 6, 12); geo.scale(1, 1.6, 1);
    this.mat = new THREE.MeshStandardMaterial({ color: PAL.gold, metalness: 1, roughness: 0.34, envMap: env, envMapIntensity: 1.0, emissive: 0xe08a1c, emissiveIntensity: 0.5 });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, count * links); this.mesh.frustumCulled = false;
    this._m = new THREE.Matrix4(); this._p = new V3(); this._p2 = new V3(); this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion(); this._s = new V3(); this._y = new V3(0, 1, 0); this._d = new V3();
    var z = new THREE.Matrix4().makeScale(0, 0, 0); for (var i = 0; i < count * links; i++) this.mesh.setMatrixAt(i, z);
    this.mesh.visible = false;
  };
  function chainS(u) { return 0.28 * u + 0.72 * u * u; }                 // 뿌리 쪽은 촘촘하고 작게, 하늘 쪽은 성기고 크게
  AP.Chains.prototype.point = function (a, b, s, sag, t, i, out) {
    var e = Math.sin(Math.PI * s);
    return out.lerpVectors(a, b, s).set(out.x + Math.sin(t * 0.8 + s * 6 + i * 2.1) * 0.3 * e, out.y - sag * e, out.z + Math.cos(t * 0.6 + s * 5 + i) * 0.3 * e);
  };
  // i 번째 사슬: a(뿌리) → b, 늘어짐, 드러난 정도(뿌리에서부터), 시간, 굵기 배율
  AP.Chains.prototype.set = function (i, a, b, sag, reveal, t, thick) {
    var L = this.L, m = this._m, p = this._p, p2 = this._p2, q = this._q, q2 = this._q2, s = this._s, d = this._d;
    var shown = Math.floor(L * sat(reveal)), rev = !!this.flip;
    for (var j = 0; j < L; j++) {
      if (j >= shown) { m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i * L + j, m); continue; }
      var u0 = j / L, u1 = (j + 1) / L, s0 = rev ? 1 - chainS(1 - u0) : chainS(u0), s1 = rev ? 1 - chainS(1 - u1) : chainS(u1);
      this.point(a, b, s0, sag, t, i, p); this.point(a, b, s1, sag, t, i, p2);
      d.subVectors(p2, p); var sc = d.length() / 0.95; d.normalize(); q.setFromUnitVectors(this._y, d); q2.setFromAxisAngle(this._y, (j % 2) * Math.PI / 2); q.multiply(q2);
      var grow = sat((shown - j) / 3);                       // 맨 끝 고리는 자라나며 나타난다
      s.set(sc * (thick || 1) * grow, sc * grow, sc * (thick || 1) * grow); m.compose(p, q, s); this.mesh.setMatrixAt(i * L + j, m);
    }
  };
  AP.Chains.prototype.commit = function (visible) { this.mesh.visible = visible; if (visible) this.mesh.instanceMatrix.needsUpdate = true; };

  // ---- 두 점을 잇는 기운: 나선 줄기 묶음 · 곧은 기둥 ---------------
  class Spiral extends THREE.Curve {
    constructor(turns, phase) { super(); this.turns = turns; this.phase = phase; }
    getPoint(t, target) { var a = t * this.turns * 6.2832 + this.phase, r = Math.pow(Math.sin(Math.PI * t), 0.7); return (target || new V3()).set(Math.cos(a) * r, Math.sin(a) * r, t); }
  }
  // 단위 길이(+Z)로 만든 뒤 span(a, b, width) 로 늘여 놓는다
  AP.Stream = function (color, strands, turns) {
    this.group = new THREE.Group(); this.mats = [];
    for (var i = 0; i < strands; i++) {
      var mt = AP.streamMaterial(color, { freq: 40 + i * 7, speed: 9 + i * 2, base: 0.3, tail: 0.72 });
      var m = new THREE.Mesh(new THREE.TubeGeometry(new Spiral(turns + i * 0.5, i / strands * 6.2832), 160, 0.035, 5, false), mt);
      m.frustumCulled = false; this.group.add(m); this.mats.push(mt);
    }
    this.group.visible = false;
  };
  AP.Stream.prototype.span = function (a, b, width, opacity, reveal) {
    this.group.visible = opacity > 0.003;
    if (!this.group.visible) return;
    this.group.position.copy(a); this.group.lookAt(b); this.group.scale.set(width, width, a.distanceTo(b));
    for (var i = 0; i < this.mats.length; i++) { this.mats[i].uniforms.uOpacity.value = opacity; this.mats[i].uniforms.uReveal.value = reveal; }
  };
  AP.Beam = function (color, coreColor) {
    this.group = new THREE.Group();
    var g = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.5);
    this.outer = new THREE.Mesh(g, AP.rayMaterial(color, { face: 1.6, streak: 26, flow: 9, fadeLo: 0.04, fadeHi: 0.03 }));
    this.inner = new THREE.Mesh(g, AP.rayMaterial(coreColor || 0xffffff, { face: 0.6, streak: 12, flow: 14, fadeLo: 0.03, fadeHi: 0.02 }));
    this.inner.scale.set(0.34, 0.34, 1); this.outer.frustumCulled = this.inner.frustumCulled = false;
    this.group.add(this.outer, this.inner); this.group.visible = false;
    // 원통의 uv.y 는 둘레가 아니라 높이 → 회전 후에는 길이 방향이 uv.y 다 (rayMaterial 의 약속과 같다)
  };
  AP.Beam.prototype.span = function (a, b, radius, opacity, reveal) {
    this.group.visible = opacity > 0.003;
    if (!this.group.visible) return;
    this.group.position.copy(a); this.group.lookAt(b); this.group.scale.set(radius, radius, a.distanceTo(b));
    this.outer.material.uniforms.uOpacity.value = opacity * 0.6; this.inner.material.uniforms.uOpacity.value = opacity * 1.5;
    this.outer.material.uniforms.uReveal.value = this.inner.material.uniforms.uReveal.value = reveal;
  };

  // ---- 충돌점의 공간 일그러짐 — 빛을 삼키는 어두운 구 + 소용돌이치는 테 ----
  var RIFT_FS = [
    'uniform float uOpacity; uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec2 vUv;',
    'void main() {',
    '  float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));',
    '  float sw = 0.5 + 0.5 * sin(vUv.x * 25.13 + vUv.y * 14.0 - uTime * 5.0); float sw2 = 0.5 + 0.5 * sin(vUv.x * 12.57 - vUv.y * 9.0 + uTime * 3.4);',
    '  vec3 col = mix(vec3(1.0, 0.1, 0.18), vec3(0.4, 0.75, 1.0), sw) * pow(f, 2.2) * (0.5 + sw2) + vec3(1.0, 0.92, 0.75) * pow(f, 7.0) * 2.0;',
    '  gl_FragColor = vec4(col * uOpacity, 1.0);',
    '}'].join('\n');
  AP.Rift = function () {
    this.group = new THREE.Group();
    var sph = new THREE.SphereGeometry(1, 40, 24);
    this.u = { uOpacity: { value: 0 }, uTime: AP.shared.uTime };
    this.rim = new THREE.Mesh(sph, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: RAY_VS, fragmentShader: RIFT_FS, transparent: true, blending: ADD, depthWrite: false, fog: false }));
    this.dark = new THREE.Mesh(sph, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.dark.scale.setScalar(0.82); this.dark.renderOrder = 3; this.rim.renderOrder = 4;
    this.flare = AP.sprite(AP.flareTex(), PAL.gold3, 0, 1); this.flare.renderOrder = 5;
    this.group.add(this.dark, this.rim, this.flare); this.group.visible = false;
  };
  AP.Rift.prototype.set = function (radius, power, t, soft) {
    this.group.visible = power > 0.003;
    if (!this.group.visible) return;
    this.group.scale.setScalar(radius); this.u.uOpacity.value = (soft ? 0.45 : 1.5) * power; this.dark.material.opacity = 0.9 * sat(power * 1.4); this.flare.visible = !soft;
    this.rim.rotation.set(t * 0.3, t * 0.5, 0);
    this.flare.scale.setScalar(3.2 + 0.5 * Math.sin(t * 9)); this.flare.material.opacity = 0.9 * power; this.flare.material.rotation = t * 0.4;
  };

  // ---- 검을 휘감는 두 줄기 (붉은빛 · 푸른빛) ------------------------
  class Helix extends THREE.Curve {
    constructor(y0, y1, turns, r0, r1, phase) { super(); this.a = [y0, y1, turns, r0, r1, phase]; }
    getPoint(t, target) { var a = this.a, ang = t * a[2] * 6.2832 + a[5], r = a[3] + (a[4] - a[3]) * t; return (target || new V3()).set(Math.cos(ang) * r, a[0] + (a[1] - a[0]) * t, Math.sin(ang) * r); }
  }
  AP.SwordAura = function () {
    this.group = new THREE.Group();
    this.red = AP.streamMaterial(PAL.crimson, { freq: 30, speed: 8, base: 0.35 }); this.blue = AP.streamMaterial(PAL.ice, { freq: 30, speed: 6, base: 0.35 });
    var a = new THREE.Mesh(new THREE.TubeGeometry(new Helix(-0.36, 1.4, 3.5, 0.2, 0.04, 0), 150, 0.008, 5, false), this.red);
    var b = new THREE.Mesh(new THREE.TubeGeometry(new Helix(-0.36, 1.4, 3.5, 0.2, 0.04, Math.PI), 150, 0.008, 5, false), this.blue);
    a.frustumCulled = b.frustumCulled = false; this.group.add(a, b);
    this.glowR = AP.sprite(AP.glowTex(), PAL.crimson, 0, 1); this.glowR.scale.set(0.7, 1.9, 1); this.glowR.position.set(-0.08, 0.55, 0);
    this.glowB = AP.sprite(AP.glowTex(), PAL.electric, 0, 1); this.glowB.scale.set(0.7, 1.9, 1); this.glowB.position.set(0.08, 0.55, 0);
    this.group.add(this.glowR, this.glowB); this.group.visible = false;
  };
  AP.SwordAura.prototype.set = function (red, blue, t) {
    this.group.visible = red + blue > 0.004;
    this.red.uniforms.uOpacity.value = 1.6 * red; this.blue.uniforms.uOpacity.value = 1.6 * blue;
    this.glowR.material.opacity = 0.2 * red; this.glowB.material.opacity = 0.2 * blue;
    this.group.rotation.y = t * 2.2;
  };

  // ---- 후처리: 블룸 → 톤매핑 · 비네트 · 충격파 · 공간 렌즈 · 섬광 · 페이드 ----
  var FINAL = {
    uniforms: { tDiffuse: { value: null }, uExposure: { value: 1 }, uFade: { value: 0 }, uVig: { value: 0.8 }, uTime: { value: 0 }, uAspect: { value: 1.78 },
      uShockC: { value: new THREE.Vector2(0.5, 0.5) }, uShockR: { value: 0 }, uShockS: { value: 0 }, uLensC: { value: new THREE.Vector2(0.5, 0.5) }, uLensR: { value: 0.2 }, uLensS: { value: 0 },
      uChroma: { value: 0.012 }, uFlash: { value: new THREE.Vector3() }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uSat: { value: 1.2 } },
    vertexShader: UV_VS,
    fragmentShader: [
      'uniform sampler2D tDiffuse; uniform float uExposure; uniform float uFade; uniform float uVig; uniform float uTime; uniform float uAspect;',
      'uniform vec2 uShockC; uniform float uShockR; uniform float uShockS; uniform vec2 uLensC; uniform float uLensR; uniform float uLensS;',
      'uniform float uChroma; uniform vec3 uFlash; uniform vec3 uTint; uniform float uSat;',
      'varying vec2 vUv;',
      'vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
      'float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
      'void main() {',
      '  vec2 uv = vUv; vec2 d = uv - uShockC; d.x *= uAspect; float r = length(d);',
      '  float rip = exp(-pow((r - uShockR) / 0.07, 2.0)) * uShockS;',
      '  uv -= normalize(d + 1e-5) * rip * 0.03 * vec2(1.0 / uAspect, 1.0);',
      '  vec2 dl = uv - uLensC; dl.x *= uAspect; float rl = length(dl);',                                   // 공간 렌즈: 충돌점 둘레의 상이 안으로 휘고 물결친다
      '  float lens = uLensS * smoothstep(uLensR * 2.6, uLensR * 0.2, rl);',
      '  uv -= (dl / vec2(uAspect, 1.0)) * lens * (0.42 + 0.16 * sin(rl * 46.0 - uTime * 7.0));',
      '  vec2 cc = uv - 0.5; float ca = (uChroma + rip * 0.05 + lens * 0.06) * dot(cc, cc);',
      '  vec3 c = vec3(texture2D(tDiffuse, uv + cc * ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - cc * ca).b);',
      '  c = c * uExposure * uTint + uFlash;',
      '  c = pow(aces(c), vec3(1.0 / 2.2));',
      '  c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, uSat);',
      '  c = clamp(c, 0.0, 1.0); c = mix(c, c * c * (3.0 - 2.0 * c), 0.55);',
      '  float v = smoothstep(1.3, 0.3, length(cc * vec2(1.05, 1.3)) * 1.7);',
      '  c *= mix(1.0, v, uVig);',
      '  c += (hash(vUv * 917.0 + fract(uTime) * 31.0) - 0.5) * 0.02;',
      '  gl_FragColor = vec4(c * (1.0 - uFade), 1.0);',
      '}'].join('\n')
  };
  AP.Post = function (renderer, scene, camera) {
    var q = AP.q, size = renderer.getSize(new THREE.Vector2());
    this.target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q.msaa });
    this.composer = new THREE.EffectComposer(renderer, this.target);
    this.composer.addPass(new THREE.RenderPass(scene, camera));
    this.bloom = new THREE.UnrealBloomPass(new THREE.Vector2(size.x * q.bloom, size.y * q.bloom), 0.4, 0.4, 1.0);
    this.composer.addPass(this.bloom);
    this.final = new THREE.ShaderPass(FINAL);
    this.composer.addPass(this.final);
    this.u = this.final.uniforms;
  };
  AP.Post.prototype = {
    setSize: function (w, h, pr) { this.composer.setPixelRatio(pr); this.composer.setSize(w, h); this.u.uAspect.value = w / h; },
    render: function () { this.composer.render(); },
    dispose: function () { this.target.dispose(); this.composer.renderTarget1.dispose(); this.composer.renderTarget2.dispose(); if (this.bloom.dispose) this.bloom.dispose(); }
  };
})(window);
