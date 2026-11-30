/*
 * ar-fx.js — CelestialParticleSystem / EnergyWaveController / 빛줄기 / CinematicPostProcessing
 * ------------------------------------------------------------------
 * 입자는 모두 정점 셰이더에서 "시간의 함수"로 움직인다 (CPU 갱신 없음 · 시간을 멈추면 그대로 멈춘다).
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, AR = global.AR, T = AR.T, W = AR.W, sat = AR.sat, ss = AR.ss;
  var ADD = THREE.AdditiveBlending;

  // ---- 빛줄기 (원뿔 · 원통 · 판) -----------------------------------
  //   uv.y 방향으로 길다. uFace > 0 이면 옆모습에서 사라지게(부피감), uPlane = 1 이면 판의 양옆을 흐리게.
  var RAY_VS = [
    'varying vec2 vUv; varying vec3 vN; varying vec3 vV;',
    'void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }'].join('\n');
  var RAY_FS = [
    'uniform vec3 uColor; uniform float uOpacity; uniform float uFace; uniform float uPlane; uniform float uTime; uniform float uReveal; uniform float uStreak; uniform vec2 uFade;',
    'varying vec2 vUv; varying vec3 vN; varying vec3 vV;',
    'void main() {',
    '  float f = mix(1.0, pow(abs(dot(normalize(vN), normalize(vV))), max(uFace, 0.01)), step(0.001, uFace));',
    '  float prof = smoothstep(0.0, uFade.x, vUv.y) * smoothstep(1.0, 1.0 - uFade.y, vUv.y);',
    '  float edge = mix(1.0, sin(vUv.x * 3.14159), uPlane);',
    '  float streak = 0.7 + 0.3 * sin(vUv.x * uStreak + sin(vUv.y * 3.0 - uTime * 0.6) * 2.0);',
    '  float rev = smoothstep(0.0, 0.12, uReveal * 1.12 - vUv.y);',
    '  gl_FragColor = vec4(uColor * uOpacity * f * prof * edge * streak * rev, 1.0);',
    '}'].join('\n');
  AR.rayMaterial = function (color, o) {
    o = o || {};
    return new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: o.opacity === undefined ? 0.3 : o.opacity }, uFace: { value: o.face || 0 }, uPlane: { value: o.plane || 0 },
        uTime: { value: 0 }, uReveal: { value: 1 }, uStreak: { value: o.streak || 30 }, uFade: { value: new THREE.Vector2(o.fadeLo === undefined ? 0.3 : o.fadeLo, o.fadeHi === undefined ? 0.2 : o.fadeHi) } },
      vertexShader: RAY_VS, fragmentShader: RAY_FS, transparent: true, blending: ADD, depthWrite: false, side: THREE.DoubleSide, fog: false
    });
  };

  // ---- 입자 --------------------------------------------------------
  var PT_FS = [
    'varying vec3 vCol; varying float vA;',
    'void main() { vec2 p = gl_PointCoord - 0.5; float d = length(p) * 2.0; float a = smoothstep(1.0, 0.0, d); a = a * a * vA; if (a < 0.003) discard; gl_FragColor = vec4(vCol * a, 1.0); }'].join('\n');
  function points(n, vs, uniforms) {
    var g = new THREE.BufferGeometry(), seed = new Float32Array(n * 4), r = AR.rng(n * 7 + 5);
    for (var i = 0; i < n * 4; i++) seed[i] = r();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    var p = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: uniforms, vertexShader: vs, fragmentShader: PT_FS, transparent: true, blending: ADD, depthWrite: false, fog: false }));
    p.frustumCulled = false;
    return p;
  }
  var COMMON = 'attribute vec4 aSeed; uniform float uTime; uniform float uScale; uniform float uOpacity; uniform vec3 uBlue; uniform vec3 uGold; varying vec3 vCol; varying float vA;\n';
  function baseU(extra) {
    var u = { uTime: { value: 0 }, uScale: { value: 600 }, uOpacity: { value: 0 }, uBlue: { value: new THREE.Color(AR.PAL.blue2) }, uGold: { value: new THREE.Color(AR.PAL.gold) } };
    for (var k in extra) u[k] = extra[k];
    return u;
  }

  AR.Particles = function () {
    var q = AR.q.part, self = this;
    this.group = new THREE.Group();
    // 1) 떠다니는 먼지 — 카메라 둘레의 상자 안을 끝없이 맴돈다
    this.dustU = baseU({ uCam: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(26, 14, 26) }, uGoldMix: { value: 0.3 }, uPull: { value: 0 }, uAltar: { value: new THREE.Vector3(0, 3, W.CZ) } });
    this.dust = points(Math.floor(2600 * q), COMMON + [
      'uniform vec3 uCam; uniform vec3 uBox; uniform float uGoldMix; uniform float uPull; uniform vec3 uAltar;',
      'void main() {',
      '  vec3 p = aSeed.xyz * uBox + vec3(sin(uTime * 0.13 + aSeed.y * 31.0) * 0.7, uTime * 0.035 * (0.4 + aSeed.w), cos(uTime * 0.11 + aSeed.x * 27.0) * 0.7);',
      '  vec3 toA = normalize(uAltar - uCam); p += toA * uTime * uPull * (0.5 + aSeed.w);',           // 제단 쪽으로 끌려간다
      '  p = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;',
      '  vec4 mv = viewMatrix * vec4(p, 1.0); float dz = -mv.z;',
      '  gl_PointSize = (0.018 + 0.04 * aSeed.w * aSeed.w) * uScale / max(dz, 0.2);',
      '  float tw = 0.6 + 0.4 * sin(uTime * (0.8 + aSeed.z * 2.0) + aSeed.x * 40.0);',
      '  vA = uOpacity * tw * smoothstep(0.25, 1.4, dz) * (1.0 - smoothstep(uBox.z * 0.32, uBox.z * 0.5, dz));',
      '  vCol = mix(uBlue, uGold, step(1.0 - uGoldMix, aSeed.z));',
      '  gl_Position = projectionMatrix * mv;',
      '}'].join('\n'), this.dustU);
    // 2) 제단으로 빨려드는 빛알 — 나선을 그리며 모인다
    this.pullU = baseU({ uAltar: { value: new THREE.Vector3(0, 3.2, W.CZ) } });
    this.pull = points(Math.floor(1500 * q), COMMON + [
      'uniform vec3 uAltar;',
      'void main() {',
      '  float life = fract(aSeed.w + uTime * (0.05 + 0.06 * aSeed.z));',
      '  float k = pow(1.0 - life, 1.6);',
      '  float a = aSeed.x * 6.2831853 + life * 3.5;',
      '  float r = (4.0 + 30.0 * aSeed.y) * k + 0.15;',
      '  vec3 p = uAltar + vec3(cos(a) * r, (aSeed.z - 0.35) * 26.0 * k, sin(a) * r);',
      '  vec4 mv = viewMatrix * vec4(p, 1.0);',
      '  gl_PointSize = (0.03 + 0.05 * aSeed.y) * uScale / max(-mv.z, 0.3);',
      '  vA = uOpacity * sin(life * 3.14159) * smoothstep(0.3, 1.5, -mv.z);',
      '  vCol = mix(uBlue, uGold, step(0.6, aSeed.x));',
      '  gl_Position = projectionMatrix * mv;',
      '}'].join('\n'), this.pullU);
    // 3) 성소를 채우는 작은 별들 — 마지막에 검으로 모여든다
    this.starU = baseU({ uCenter: { value: new THREE.Vector3(0, 0, W.CZ) }, uSword: { value: new THREE.Vector3() }, uConverge: { value: 0 } });
    this.stars = points(Math.floor(5200 * q), COMMON + [
      'uniform vec3 uCenter; uniform vec3 uSword; uniform float uConverge;',
      'void main() {',
      '  float a = aSeed.x * 6.2831853 + uTime * 0.02 * (aSeed.w - 0.5);',
      '  float r = 2.0 + 36.0 * sqrt(aSeed.y);',
      '  vec3 p = uCenter + vec3(cos(a) * r, -6.0 + 60.0 * aSeed.z + sin(uTime * 0.3 + aSeed.w * 20.0) * 0.6, sin(a) * r);',
      '  float c = smoothstep(aSeed.w * 0.6, aSeed.w * 0.6 + 0.4, uConverge);',
      '  p = mix(p, uSword + (p - uSword) * 0.012, c * c);',
      '  vec4 mv = viewMatrix * vec4(p, 1.0);',
      '  gl_PointSize = (0.035 + 0.07 * aSeed.w * aSeed.w) * uScale / max(-mv.z, 0.3);',
      '  float tw = 0.55 + 0.45 * sin(uTime * (1.0 + aSeed.y * 3.0) + aSeed.x * 50.0);',
      '  vA = uOpacity * tw * smoothstep(1.2, 5.0, -mv.z + c * 5.0) * (1.0 - smoothstep(0.55, 1.0, c) * 0.95);',
      '  vCol = mix(mix(uBlue, vec3(1.0), 0.4), uGold, step(0.72, aSeed.z));',
      '  gl_Position = projectionMatrix * mv;',
      '}'].join('\n'), this.starU);
    // 4) 문이 움직일 때 천장에서 떨어지는 먼지
    this.fallU = baseU({ uOrigin: { value: new THREE.Vector3(0, 10.8, W.GATE + 1.6) } });
    this.fall = points(Math.floor(700 * q), COMMON + [
      'uniform vec3 uOrigin;',
      'void main() {',
      '  float tt = max(0.0, uTime - aSeed.w * 4.5);',
      '  float y = uOrigin.y - aSeed.y * 2.2 - 0.55 * tt * tt * (0.5 + aSeed.z) - 0.4 * tt;',
      '  vec3 p = vec3(uOrigin.x + (aSeed.x - 0.5) * 7.4 + sin(tt * 2.0 + aSeed.z * 9.0) * 0.12, max(y, 0.02), uOrigin.z + (aSeed.z - 0.5) * 3.4);',
      '  vec4 mv = viewMatrix * vec4(p, 1.0);',
      '  gl_PointSize = (0.03 + 0.07 * aSeed.x) * uScale / max(-mv.z, 0.3);',
      '  vA = uOpacity * step(0.001, tt) * smoothstep(0.0, 0.5, y) * (1.0 - smoothstep(4.0, 7.0, tt));',
      '  vCol = mix(vec3(0.55, 0.6, 0.7), uGold, 0.25);',
      '  gl_Position = projectionMatrix * mv;',
      '}'].join('\n'), this.fallU);
    [this.dust, this.pull, this.stars, this.fall].forEach(function (p) { self.group.add(p); });

    // 5) 검 끝을 따르는 빛 자취 (손에 쥔 뒤)
    var TN = 28; this.trailN = TN; this.trailPos = new Float32Array(TN * 3); this.trailHead = -1;
    var tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    var ta = new Float32Array(TN); tg.setAttribute('aAge', new THREE.BufferAttribute(ta, 1)); this.trailAge = ta;
    this.trailU = { uScale: { value: 600 }, uOpacity: { value: 0 }, uColor: { value: new THREE.Color(AR.PAL.blue2) } };
    this.trail = new THREE.Points(tg, new THREE.ShaderMaterial({
      uniforms: this.trailU, transparent: true, blending: ADD, depthWrite: false, fog: false,
      vertexShader: 'attribute float aAge; uniform float uScale; uniform float uOpacity; uniform vec3 uColor; varying vec3 vCol; varying float vA;\nvoid main() { vec4 mv = viewMatrix * vec4(position, 1.0); gl_PointSize = 0.11 * (1.0 - aAge) * uScale / max(-mv.z, 0.2); vA = uOpacity * (1.0 - aAge) * (1.0 - aAge) * step(aAge, 0.999); vCol = uColor; gl_Position = projectionMatrix * mv; }',
      fragmentShader: PT_FS
    }));
    this.trail.frustumCulled = false; ta.fill(1); this.group.add(this.trail);
  };
  AR.Particles.prototype.pushTrail = function (p, reset) {
    var n = this.trailN, i;
    if (reset) { this.trailAge.fill(1); this.trailHead = -1; }
    for (i = 0; i < n; i++) this.trailAge[i] = Math.min(1, this.trailAge[i] + 1 / n);
    this.trailHead = (this.trailHead + 1) % n;
    p.toArray(this.trailPos, this.trailHead * 3); this.trailAge[this.trailHead] = 0;
    this.trail.geometry.attributes.position.needsUpdate = true; this.trail.geometry.attributes.aAge.needsUpdate = true;
  };

  // ---- 기운의 파동 -------------------------------------------------
  var WAVE_FS = [
    'uniform vec3 uColor; uniform float uOpacity; uniform float uWidth; varying vec2 vUv;',
    'void main() { float r = length(vUv - 0.5) * 2.0; float b = exp(-pow((r - 0.9) / uWidth, 2.0)); float trail = smoothstep(0.25, 0.9, r) * step(r, 0.9) * 0.16;',
    '  gl_FragColor = vec4(uColor * uOpacity * (b + trail), 1.0); }'].join('\n');
  var SHELL_FS = [
    'uniform vec3 uColor; uniform float uOpacity; varying vec3 vN; varying vec3 vV; varying vec2 vUv;',
    'void main() { float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); f = pow(f, 3.0); gl_FragColor = vec4(uColor * uOpacity * f, 1.0); }'].join('\n');
  AR.Waves = function () {
    var self = this, B = AR.PAL.blue, G = AR.PAL.gold, Wh = AR.PAL.blue3;
    this.group = new THREE.Group(); this.items = [];
    var plane = new THREE.PlaneGeometry(2, 2), sphere = new THREE.SphereGeometry(1, 48, 24);
    function mat(fs, color, extra) {
      var u = { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 } };
      for (var k in extra) u[k] = extra[k];
      return new THREE.ShaderMaterial({ uniforms: u, vertexShader: RAY_VS, fragmentShader: fs, transparent: true, blending: ADD, depthWrite: false, side: THREE.DoubleSide, fog: false });
    }
    // 바닥을 타고 퍼지는 고리 [시작(각성 후 초), 색, 높이, 최대 반지름, 지속]
    [[0, Wh, 1.3, 58, 3.0], [0.3, B, 1.3, 58, 3.4], [0.75, G, 1.35, 56, 3.6], [1.35, B, 1.3, 58, 3.8], [2.1, G, 6, 50, 3.6], [3.0, B, 1.3, 58, 4.0]].forEach(function (d) {
      var m = new THREE.Mesh(plane, mat(WAVE_FS, d[1], { uWidth: { value: 0.03 } }));
      m.rotation.x = -Math.PI / 2; m.position.set(0, d[2], W.CZ); m.visible = false; m.frustumCulled = false; self.group.add(m);
      self.items.push({ m: m, t0: d[0], max: d[3], dur: d[4], k: 2.2 });
    });
    // 검에서 부풀어 나가는 구형 파동
    [[0, B, 46, 2.6], [0.55, G, 40, 3.0], [1.4, B, 46, 3.4]].forEach(function (d) {
      var m = new THREE.Mesh(sphere, mat(SHELL_FS, d[1]));
      m.position.set(0, 3.2, W.CZ); m.visible = false; m.frustumCulled = false; self.group.add(m);
      self.items.push({ m: m, t0: d[0], max: d[2], dur: d[3], k: 2.0, shell: true });
    });
    // 뒤쪽 대마법진에서 퍼지는 세로 고리
    [[0.4, G, 40, 3.2], [1.2, B, 46, 3.6]].forEach(function (d) {
      var m = new THREE.Mesh(plane, mat(WAVE_FS, d[1], { uWidth: { value: 0.025 } }));
      m.position.set(0, 15, W.CZ - 17.6); m.visible = false; m.frustumCulled = false; self.group.add(m);
      self.items.push({ m: m, t0: d[0], max: d[2], dur: d[3], k: 2.0 });
    });
    // 접촉점의 작은 빛 · 각성의 섬광
    this.spark = AR.sprite(AR.flareTex(), AR.PAL.blue2, 0, 0.1); this.group.add(this.spark);
    this.burst = AR.sprite(AR.glowTex(), AR.PAL.blue3, 0, 1); this.group.add(this.burst);
  };
  AR.Waves.prototype.update = function (t) {
    var dt = t - T.awaken;
    for (var i = 0; i < this.items.length; i++) {
      var it = this.items[i], u = (dt - it.t0) / it.dur;
      if (u <= 0 || u >= 1) { it.m.visible = false; continue; }
      it.m.visible = true;
      var r = it.max * (1 - Math.pow(1 - u, it.k));
      it.m.scale.setScalar(it.shell ? r : r / 0.9);
      it.m.material.uniforms.uOpacity.value = (it.shell ? 0.55 : 1.2) * Math.pow(1 - u, 1.4) * sat(u * 12);
    }
    // 마지막 섬광 직전: 안으로 모여드는 고리 (첫 고리를 되감아 쓴다)
    var fu = (t - (T.final + 0.3)) / (T.flash - T.final - 0.3);
    if (fu > 0 && fu < 1) {
      var m = this.items[1].m; m.visible = true; m.scale.setScalar(40 * (1 - fu) * (1 - fu) / 0.9 + 0.5);
      m.material.uniforms.uOpacity.value = 1.6 * sat(fu * 4);
    }
  };

  // ---- 후처리: 블룸 → 톤매핑 · 비네트 · 충격파 일그러짐 · 섬광 · 페이드 ----
  var FINAL = {
    uniforms: { tDiffuse: { value: null }, uExposure: { value: 1 }, uFade: { value: 0 }, uVig: { value: 0.8 }, uTime: { value: 0 }, uAspect: { value: 1.78 },
      uShockC: { value: new THREE.Vector2(0.5, 0.5) }, uShockR: { value: 0 }, uShockS: { value: 0 }, uChroma: { value: 0.012 }, uFlash: { value: new THREE.Vector3() }, uTint: { value: new THREE.Vector3(1, 1, 1) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform sampler2D tDiffuse; uniform float uExposure; uniform float uFade; uniform float uVig; uniform float uTime; uniform float uAspect;',
      'uniform vec2 uShockC; uniform float uShockR; uniform float uShockS; uniform float uChroma; uniform vec3 uFlash; uniform vec3 uTint;',
      'varying vec2 vUv;',
      'vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
      'float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
      'void main() {',
      '  vec2 uv = vUv; vec2 d = uv - uShockC; d.x *= uAspect; float r = length(d);',
      '  float rip = exp(-pow((r - uShockR) / 0.07, 2.0)) * uShockS;',
      '  uv -= normalize(d + 1e-5) * rip * 0.03 * vec2(1.0 / uAspect, 1.0);',
      '  vec2 cc = uv - 0.5; float ca = (uChroma + rip * 0.05) * dot(cc, cc);',
      '  vec3 c = vec3(texture2D(tDiffuse, uv + cc * ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - cc * ca).b);',
      '  c = c * uExposure * uTint + uFlash;',
      '  c = pow(aces(c), vec3(1.0 / 2.2));',
      '  c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 1.22);',
      '  c = clamp(c, 0.0, 1.0); c = mix(c, c * c * (3.0 - 2.0 * c), 0.6);',
      '  float v = smoothstep(1.3, 0.3, length(cc * vec2(1.05, 1.3)) * 1.7);',
      '  c *= mix(1.0, v, uVig);',
      '  c += (hash(vUv * 917.0 + fract(uTime) * 31.0) - 0.5) * 0.022;',
      '  gl_FragColor = vec4(c * (1.0 - uFade), 1.0);',
      '}'].join('\n')
  };
  AR.Post = function (renderer, scene, camera) {
    var q = AR.q, size = renderer.getSize(new THREE.Vector2());
    this.target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q.msaa });
    this.composer = new THREE.EffectComposer(renderer, this.target);
    this.composer.addPass(new THREE.RenderPass(scene, camera));
    this.bloom = new THREE.UnrealBloomPass(new THREE.Vector2(size.x * q.bloom, size.y * q.bloom), 0.3, 0.35, 1.0);
    this.composer.addPass(this.bloom);
    this.final = new THREE.ShaderPass(FINAL);
    this.composer.addPass(this.final);
    this.u = this.final.uniforms;
  };
  AR.Post.prototype = {
    setSize: function (w, h, pr) { this.composer.setPixelRatio(pr); this.composer.setSize(w, h); this.u.uAspect.value = w / h; },
    render: function () { this.composer.render(); },
    dispose: function () {
      this.target.dispose(); this.composer.renderTarget1.dispose(); this.composer.renderTarget2.dispose();
      if (this.bloom.dispose) this.bloom.dispose();
    }
  };
})(window);
