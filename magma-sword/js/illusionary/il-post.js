/*
 * il-post.js — 후처리: 블룸 → (모션 블러 · 색수차 · RGB 어긋남 · 픽셀 글리치 · 화면 겹침) → 톤매핑 → CRT 주사선 · 노이즈
 * ------------------------------------------------------------------
 *   uBlur   방향성 모션 블러 (Whip Pan)        uZoom / uZoomC  방사형 블러 (고속 돌진 · 별빛이 번지는 볼류메트릭 느낌)
 *   uChroma 가장자리 색수차                    uSplit  RGB 어긋남
 *   uGlitch 줄 · 덩어리가 밀리는 글리치        uSlice  화면이 여러 겹으로 어긋난다
 *   uPixel  모자이크로 부서진다                uStatic 디지털 노이즈로 덮인다
 *   uScan   주사선                             uNoise  CRT 잡음              uCurve  브라운관의 볼록함
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, IL = global.IL;
  var FINAL = {
    uniforms: { tDiffuse: { value: null }, uRes: { value: new THREE.Vector2(1280, 720) }, uTime: { value: 0 }, uAspect: { value: 1.78 }, uExposure: { value: 1 }, uFade: { value: 0 }, uVig: { value: 0.8 }, uSat: { value: 1.1 },
      uChroma: { value: 0.02 }, uSplit: { value: 0 }, uGlitch: { value: 0 }, uSlice: { value: 0 }, uPixel: { value: 0 }, uStatic: { value: 0 }, uNoise: { value: 0 }, uScan: { value: 0.12 }, uZoom: { value: 0 }, uInvert: { value: 0 }, uCurve: { value: 0.06 }, uTaps: { value: 8 },
      uBlur: { value: new THREE.Vector2() }, uZoomC: { value: new THREE.Vector2(0.5, 0.5) }, uFlash: { value: new THREE.Vector3() }, uTint: { value: new THREE.Vector3(1, 1, 1) } },
    vertexShader: IL.UV_VS,
    fragmentShader: [
      'uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uTime; uniform float uAspect; uniform float uExposure; uniform float uFade; uniform float uVig; uniform float uSat;',
      'uniform float uChroma; uniform float uSplit; uniform float uGlitch; uniform float uSlice; uniform float uPixel; uniform float uStatic; uniform float uNoise; uniform float uScan; uniform float uZoom; uniform float uInvert; uniform float uCurve; uniform float uTaps;',
      'uniform vec2 uBlur; uniform vec2 uZoomC; uniform vec3 uFlash; uniform vec3 uTint;',
      'varying vec2 vUv;',
      'float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }',
      'float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
      'vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
      // 색수차: 평소에는 파란 잔상만 번진다 (검정 · 흰색 · 파랑의 색조를 지킨다). 글리치가 셀 때만 진짜 RGB 로 갈라진다.
      'vec3 tap(vec2 uv, vec2 ca) {',
      '  vec3 a = texture2D(tDiffuse, uv + ca).rgb, b = texture2D(tDiffuse, uv).rgb, c = texture2D(tDiffuse, uv - ca).rgb;',
      '  vec3 ghost = b + max(a - b, 0.0) * vec3(0.08, 0.38, 1.0) + max(c - b, 0.0) * vec3(0.3, 0.55, 1.0) * 0.5;',
      '  return mix(ghost, vec3(a.r, b.g, c.b), clamp((uSplit - 0.7) * 0.6, 0.0, 0.3));',
      '}',
      'void main() {',
      '  vec2 cc = vUv - 0.5; vec2 uv = 0.5 + cc * (1.0 + uCurve * (dot(cc, cc) - 0.25));',
      '  float gt = floor(uTime * 20.0);',
      '  if (uPixel > 0.001) { vec2 g = vec2(uAspect, 1.0) * mix(240.0, 16.0, uPixel); uv = (floor(uv * g) + 0.5) / g; }',
      '  if (uGlitch > 0.001) {',
      '    float rows = mix(6.0, 46.0, h1(gt)), ln = floor(uv.y * rows);',
      '    float on = step(1.0 - 0.55 * uGlitch, h2(vec2(ln, gt)));',
      '    uv.x += on * (h2(vec2(ln, gt + 3.1)) - 0.5) * 0.3 * uGlitch;',
      '    vec2 bl = floor(uv * vec2(5.0, 3.0) * (1.0 + floor(3.0 * h1(gt + 1.7))));',
      '    float bo = step(1.0 - 0.3 * uGlitch, h2(bl + gt));',
      '    uv += bo * (vec2(h2(bl + gt + 1.3), h2(bl + gt + 4.7)) - 0.5) * 0.16 * uGlitch;',
      '  }',
      '  vec2 c2 = uv - 0.5;',
      '  vec2 ca = c2 * (uChroma * dot(c2, c2) + uSplit * 0.02) + vec2(uSplit * 0.012 + uGlitch * 0.008, 0.0);',
      '  vec2 dir = uBlur + (uv - uZoomC) * uZoom;',
      '  vec3 c = vec3(0.0); float ws = 0.0;',
      '  for (int i = 0; i < 8; i++) {',
      '    if (float(i) >= uTaps) break;',
      '    float f = float(i) / max(uTaps - 1.0, 1.0), w = 1.0 - 0.45 * f;',
      '    c += tap(uv - dir * f, ca * (1.0 + f)) * w; ws += w;',
      '  }',
      '  c /= ws;',
      '  if (uSlice > 0.001) {',                                                     // 화면이 여러 겹으로 어긋난다
      '    float sh = (h1(floor(uv.y * 9.0) + gt) - 0.5) * 0.12 * uSlice;',
      '    c += uSlice * 0.55 * texture2D(tDiffuse, uv + vec2(0.035 + sh, 0.012)).rgb * vec3(0.2, 0.45, 1.0);',
      '    c += uSlice * 0.4 * texture2D(tDiffuse, uv - vec2(0.05 - sh, 0.02)).rgb;',
      '  }',
      '  c = c * uExposure * uTint + uFlash;',
      '  c = pow(aces(c), vec3(1.0 / 2.2));',
      '  c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, uSat);',
      '  c = clamp(c, 0.0, 1.0); c = mix(c, c * c * (3.0 - 2.0 * c), 0.5);',
      '  c = mix(c, 1.0 - c, uInvert);',
      '  float v = smoothstep(1.3, 0.3, length(cc * vec2(1.05, 1.3)) * 1.7); c *= mix(1.0, v, uVig);',
      '  c *= 1.0 - uScan * (0.5 + 0.5 * sin(vUv.y * uRes.y * 2.0944));',                                      // 3px 주기의 주사선
      '  c *= 1.0 + uScan * 0.25 * sin(vUv.y * 5.0 - uTime * 1.8);',                                            // 천천히 흐르는 밝기 띠
      '  c += (h2(vUv * uRes + fract(uTime) * 61.0) - 0.5) * (0.03 + uNoise);',
      '  if (uStatic > 0.001) { vec2 sg = floor(vUv * uRes / 3.0); float s = h2(sg + gt * 7.0); c = mix(c, vec3(s) * mix(vec3(0.35, 0.6, 1.0), vec3(1.0), h2(sg * 0.5 + 9.0 + gt)), uStatic); }',
      '  gl_FragColor = vec4(c * (1.0 - uFade), 1.0);',
      '}'].join('\n')
  };
  IL.Post = function (renderer, scene, camera) {
    var q = IL.q, size = renderer.getSize(new THREE.Vector2());
    this.target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q.msaa });
    this.composer = new THREE.EffectComposer(renderer, this.target);
    this.composer.addPass(new THREE.RenderPass(scene, camera));
    this.bloom = new THREE.UnrealBloomPass(new THREE.Vector2(size.x * q.bloom, size.y * q.bloom), 0.6, 0.5, 1.0);
    this.composer.addPass(this.bloom);
    this.final = new THREE.ShaderPass(FINAL);
    this.composer.addPass(this.final);
    this.u = this.final.uniforms;
  };
  IL.Post.prototype = {
    setSize: function (w, h, pr) { this.composer.setPixelRatio(pr); this.composer.setSize(w, h); this.u.uAspect.value = w / h; this.u.uRes.value.set(w, h); },
    render: function () { this.composer.render(); },
    dispose: function () { this.target.dispose(); this.composer.renderTarget1.dispose(); this.composer.renderTarget2.dispose(); if (this.bloom.dispose) this.bloom.dispose(); }
  };
})(window);
