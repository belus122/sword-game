/*
 * sg-post.js — 후처리: HDR 장면 → 다중 스케일 블룸 → 약한 색수차 · ACES 톤매핑 · 색 보정
 * ------------------------------------------------------------------
 *   uExposure 노출      uChroma 색수차 (화면 가장자리에서만 아주 약하게)      uTint / uSat / uCon 색 보정
 *   uVig 비네트         uFlash 화면에 더하는 빛                                uFade 암전 (1 = 완전한 검정)
 *   uRush 방사형 흐림 (화면 가운데로 내리꽂히는 속도감 — 가운데는 또렷하고 가장자리만 흐른다)
 * +23 의 글리치 · 주사선, +24 의 필름 그레인 · 얕은 심도는 쓰지 않는다 — 차갑고 또렷한 화면이다.
 * 블랙홀은 sg-hole.js 가 따로 그린 텍스처를 장면 맨 뒤의 사각형(backdrop)으로 깐다 → 그 위에 가까운 검 · 입자 · 최종 검이 그려진다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, SG = global.SG;
  var FINAL = {
    uniforms: { tDiffuse: { value: null }, uExposure: { value: 1 }, uFade: { value: 0 }, uVig: { value: 0.6 }, uSat: { value: 1 }, uCon: { value: 0.3 }, uChroma: { value: 0.1 }, uRush: { value: 0 },
      uFlash: { value: new THREE.Vector3() }, uTint: { value: new THREE.Vector3(1, 1, 1) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform sampler2D tDiffuse; uniform float uExposure; uniform float uFade; uniform float uVig; uniform float uSat; uniform float uCon; uniform float uChroma; uniform float uRush; uniform vec3 uFlash; uniform vec3 uTint;',
      'varying vec2 vUv;',
      'vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
      'void main() {',
      '  vec2 cc = vUv - 0.5; vec3 c = texture2D(tDiffuse, vUv).rgb;',
      '  if (uChroma > 0.001) { vec2 ca = cc * (uChroma * dot(cc, cc)) * 0.1; c.r = texture2D(tDiffuse, vUv + ca).r; c.b = texture2D(tDiffuse, vUv - ca).b; }',
      '  if (uRush > 0.002) { vec3 sum = c; float ws = 1.0; for (int i = 1; i <= 6; i++) { float k = float(i) / 6.0, w = 1.0 - 0.6 * k; sum += texture2D(tDiffuse, 0.5 + cc * (1.0 - uRush * 0.045 * k)).rgb * w; ws += w; } c = sum / ws; }',
      '  c = c * uExposure * uTint + uFlash;',
      '  c = pow(aces(c), vec3(1.0 / 2.2));',
      '  c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, uSat);',
      '  c = clamp(c, 0.0, 1.0); c = mix(c, c * c * (3.0 - 2.0 * c), uCon);',
      '  c *= mix(1.0, smoothstep(1.35, 0.3, length(cc * vec2(1.05, 1.3)) * 1.7), uVig);',
      '  gl_FragColor = vec4(c * (1.0 - uFade), 1.0);',
      '}'].join('\n')
  };
  SG.Post = function (renderer, scene, camera, bgTexture) {
    var q = SG.q, size = renderer.getSize(new THREE.Vector2());
    this.target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q.msaa });
    this.composer = new THREE.EffectComposer(renderer, this.target);
    this.composer.addPass(new THREE.RenderPass(scene, camera));
    this.bloom = new THREE.UnrealBloomPass(new THREE.Vector2(size.x * q.bloom, size.y * q.bloom), 0.6, 0.6, 1.0);
    this.composer.addPass(this.bloom);
    this.final = new THREE.ShaderPass(FINAL);
    this.composer.addPass(this.final);
    this.u = this.final.uniforms;
    // 블랙홀 패스의 결과를 장면 맨 뒤에 깐다
    this.backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { tBg: { value: bgTexture } }, vertexShader: SG.FS_VS,
      fragmentShader: 'uniform sampler2D tBg; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tBg, vUv).rgb, 1.0); }', depthTest: false, depthWrite: false }));
    this.backdrop.frustumCulled = false; this.backdrop.renderOrder = -1000; scene.add(this.backdrop);
  };
  SG.Post.prototype = {
    setSize: function (w, h, pr) { this.composer.setPixelRatio(pr); this.composer.setSize(w, h); },
    render: function () { this.composer.render(); },
    dispose: function () { this.target.dispose(); this.composer.renderTarget1.dispose(); this.composer.renderTarget2.dispose(); if (this.bloom.dispose) this.bloom.dispose(); }
  };
})(window);
