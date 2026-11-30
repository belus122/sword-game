/*
 * ld-post.js — 후처리: 블룸 → 피사계 심도 · 움직임 번짐 · 빛줄기 → 색 보정 · 필름 그레인 (+ 첫 30초의 흐르는 그라데이션)
 * ------------------------------------------------------------------
 *   uFocus / uAper  초점 거리 · 조리개 (깊이 텍스처로 흐림의 크기를 정한다)      uSoft   장면이 바뀔 때의 부드러운 번짐
 *   uRay / uRayC    화면 속 광원에서 뻗는 빛줄기 (볼류메트릭 느낌)                uHeat   열기로 일렁이는 공기
 *   uGlitch / uPixel / uStatic  오류 구간의 글리치                               uBlur / uZoom  방향 · 방사형 번짐
 *   uTint / uLift / uSat / uCon 장면별 색 보정      uGrain 필름 그레인      uIntro / uIntroB  그라데이션 배경과 그 밝기
 * +23 과 달리 주사선 · CRT 효과는 쓰지 않는다 (필름 같은 화면).
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, IL = global.IL, LD = global.LD;
  var FINAL = {
    uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1280, 720) }, uTime: { value: 0 }, uAspect: { value: 1.78 }, uNear: { value: 0.1 }, uFar: { value: 3000 },
      uFocus: { value: 10 }, uAper: { value: 0 }, uTaps: { value: 12 }, uSoft: { value: 0 }, uRay: { value: 0 }, uRays: { value: 10 }, uRayC: { value: new THREE.Vector2(0.5, 0.5) }, uHeat: { value: 0 },
      uExposure: { value: 1 }, uFade: { value: 0 }, uVig: { value: 0.8 }, uSat: { value: 1.1 }, uCon: { value: 0.4 }, uChroma: { value: 0.15 }, uGlitch: { value: 0 }, uPixel: { value: 0 }, uStatic: { value: 0 }, uGrain: { value: 0.05 }, uZoom: { value: 0 },
      uIntro: { value: 0 }, uIntroB: { value: 0 }, uIntroT: { value: 0 },
      uBlur: { value: new THREE.Vector2() }, uZoomC: { value: new THREE.Vector2(0.5, 0.5) }, uFlash: { value: new THREE.Vector3() }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uLift: { value: new THREE.Vector3() } },
    vertexShader: IL.UV_VS,
    fragmentShader: [
      'uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform vec2 uRes; uniform float uTime; uniform float uAspect; uniform float uNear; uniform float uFar;',
      'uniform float uFocus; uniform float uAper; uniform float uTaps; uniform float uSoft; uniform float uRay; uniform float uRays; uniform vec2 uRayC; uniform float uHeat;',
      'uniform float uExposure; uniform float uFade; uniform float uVig; uniform float uSat; uniform float uCon; uniform float uChroma; uniform float uGlitch; uniform float uPixel; uniform float uStatic; uniform float uGrain; uniform float uZoom;',
      'uniform float uIntro; uniform float uIntroB; uniform float uIntroT; uniform vec2 uBlur; uniform vec2 uZoomC; uniform vec3 uFlash; uniform vec3 uTint; uniform vec3 uLift;',
      'varying vec2 vUv;',
      'float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }',
      'float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
      'float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }',
      'float fbm2(vec2 p) { return 0.5 * n2(p) + 0.3 * n2(p * 2.03 + 7.1) + 0.2 * n2(p * 4.1 + 13.7); }',
      'vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
      'void main() {',
      '  vec2 cc = vUv - 0.5, uv = vUv; float gt = floor(uTime * 20.0);',
      '  if (uHeat > 0.001) uv += (vec2(n2(vUv * vec2(9.0, 14.0) + vec2(0.0, -uTime * 1.6)), n2(vUv * vec2(11.0, 13.0) + vec2(5.0, -uTime * 1.3))) - 0.5) * 0.014 * uHeat * smoothstep(1.0, 0.15, vUv.y);',
      '  if (uPixel > 0.001) { vec2 g = vec2(uAspect, 1.0) * mix(240.0, 18.0, uPixel); uv = (floor(uv * g) + 0.5) / g; }',
      '  if (uGlitch > 0.001) {',
      '    float rows = mix(6.0, 46.0, h1(gt)), ln = floor(uv.y * rows);',
      '    uv.x += step(1.0 - 0.55 * uGlitch, h2(vec2(ln, gt))) * (h2(vec2(ln, gt + 3.1)) - 0.5) * 0.3 * uGlitch;',
      '    vec2 bl = floor(uv * vec2(5.0, 3.0) * (1.0 + floor(3.0 * h1(gt + 1.7))));',
      '    uv += step(1.0 - 0.3 * uGlitch, h2(bl + gt)) * (vec2(h2(bl + gt + 1.3), h2(bl + gt + 4.7)) - 0.5) * 0.16 * uGlitch;',
      '  }',
      // 피사계 심도: 깊이 → 흐림의 크기. 같은 표본으로 방향 · 방사형 번짐도 함께 만든다.
      '  float z = texture2D(tDepth, uv).x, d = uNear * uFar / (uFar - z * (uFar - uNear));',
      '  float coc = clamp(abs(d - uFocus) / max(d, 0.001) * uAper * 1.4 - 0.03, 0.0, 1.0);',
      '  vec2 rad = vec2(1.0 / uAspect, 1.0) * (0.011 * coc + uSoft), dir = uBlur + (uv - uZoomC) * uZoom;',
      '  vec3 c = vec3(0.0); float ws = 0.0, rot = h2(vUv * uRes) * 6.2832;',
      '  for (int i = 0; i < 12; i++) {',
      '    if (float(i) >= uTaps) break;',
      '    float f = (float(i) + 0.5) / uTaps, an = float(i) * 2.39996 + rot;',
      '    c += texture2D(tDiffuse, uv + vec2(cos(an), sin(an)) * sqrt(f) * rad - dir * f).rgb; ws += 1.0;',
      '  }',
      '  c /= ws;',
      '  vec2 ca = cc * (uChroma * dot(cc, cc)) * 0.12 + vec2(uGlitch * 0.012, 0.0);',
      '  if (uChroma + uGlitch > 0.001) { c.r = mix(c.r, texture2D(tDiffuse, uv + ca).r, 0.85); c.b = mix(c.b, texture2D(tDiffuse, uv - ca).b, 0.85); }',
      '  if (uRay > 0.001) {',                                                         // 광원 쪽으로 밝은 곳을 끌어당긴다
      '    vec2 dl = uRayC - uv; vec3 g = vec3(0.0); float w = 1.0, jt = h2(vUv * uRes + 3.7);',
      '    for (int i = 1; i <= 10; i++) { if (float(i) > uRays) break; g += max(texture2D(tDiffuse, uv + dl * ((float(i) - jt) / uRays) * 0.85).rgb - 0.9, 0.0) * w; w *= 0.88; }',
      '    c += g * uRay / max(uRays, 1.0);',
      '  }',
      '  c = c * uExposure * uTint + uFlash;',
      '  c = pow(aces(c), vec3(1.0 / 2.2));',
      '  c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, uSat);',
      '  c = clamp(c, 0.0, 1.0); c = mix(c, c * c * (3.0 - 2.0 * c), uCon); c += uLift * (1.0 - c);',
      '  c *= mix(1.0, smoothstep(1.3, 0.3, length(cc * vec2(1.05, 1.3)) * 1.7), uVig);',
      '  if (uStatic > 0.001) { vec2 sg = floor(vUv * uRes / 3.0); float s = h2(sg + gt * 7.0); c = mix(c, vec3(s) * mix(vec3(1.0, 0.45, 0.85), vec3(0.6, 0.6, 1.0), h2(sg * 0.5 + 9.0 + gt)), uStatic); }',
      '  if (uIntro > 0.001) {',                                                       // 첫 30초: 보라 · 분홍이 천천히 섞이는 배경 + 희미한 푸른 광원
      '    vec2 p = cc * vec2(uAspect, 1.0); float tt = uIntroT;',
      '    float a = fbm2(p * 0.9 + vec2(tt * 0.035, -tt * 0.02)), b = fbm2(p * 1.4 - vec2(tt * 0.028, tt * 0.02) + 5.2), e = fbm2(p * 0.6 + vec2(-tt * 0.02, tt * 0.03) + 11.0);',
      '    vec3 g = mix(vec3(0.035, 0.018, 0.085), vec3(0.27, 0.1, 0.5), smoothstep(0.25, 0.8, a + 0.22 * (0.4 - p.y)));',
      '    g = mix(g, vec3(0.6, 0.2, 0.5), smoothstep(0.48, 0.95, b) * 0.6);',
      '    vec2 bc = vec2(0.55 * sin(tt * 0.05 + 1.0), 0.3 * cos(tt * 0.04)); g += vec3(0.08, 0.16, 0.5) * exp(-dot(p - bc, p - bc) * 1.6) * 0.55;',
      '    g += vec3(0.5, 0.3, 0.6) * e * e * e * 0.25; g *= smoothstep(1.3, 0.25, length(p * vec2(0.8, 1.1)));',
      '    c = mix(c, mix(g, vec3(1.0, 0.95, 1.0), uIntroB), uIntro);',
      '  }',
      '  c += (h2(vUv * uRes + fract(uTime) * 61.0) - 0.5) * uGrain * (1.15 - 0.6 * dot(c, vec3(0.333)));',
      '  gl_FragColor = vec4(c * (1.0 - uFade), 1.0);',
      '}'].join('\n')
  };
  LD.Post = function (renderer, scene, camera) {
    var q = IL.q, size = renderer.getSize(new THREE.Vector2());
    this.target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q.msaa });
    this.composer = new THREE.EffectComposer(renderer, this.target);
    this.depth = new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType);
    this.composer.renderTarget2.depthTexture = this.depth;                     // 장면은 늘 이 버퍼에 그려진다 (마지막 패스가 버퍼를 바꾸지 않게 해 둔다)
    this.composer.addPass(new THREE.RenderPass(scene, camera));
    this.bloom = new THREE.UnrealBloomPass(new THREE.Vector2(size.x * q.bloom, size.y * q.bloom), 0.6, 0.55, 1.0);
    this.composer.addPass(this.bloom);
    this.final = new THREE.ShaderPass(FINAL); this.final.needsSwap = false;
    this.composer.addPass(this.final);
    this.u = this.final.uniforms; this.u.tDepth.value = this.depth;
  };
  LD.Post.prototype = {
    setSize: function (w, h, pr) { this.composer.setPixelRatio(pr); this.composer.setSize(w, h); this.u.uAspect.value = w / h; this.u.uRes.value.set(w, h); },
    render: function () { this.composer.render(); },
    dispose: function () { this.target.dispose(); this.composer.renderTarget1.dispose(); this.composer.renderTarget2.dispose(); this.depth.dispose(); if (this.bloom.dispose) this.bloom.dispose(); }
  };
})(window);
