/*
 * sv-post.js — 후처리: HDR 장면 → 블룸 → 사자(레이어 1) → 왜곡 · 움직임 흐림 · 피사계 심도 · 빛줄기 · 색수차 · 섬광 · ACES · 색 보정 · 비네트 · 감마 · 그레인 · 페이드
 *
 *   Sovereign.Post.create(renderer, scene, camera) -> { setSize(w, h, pixelRatio), render(P), dispose() }
 *
 * 패스 (1080p 기준):
 *   1. 장면(레이어 0)  → rtScene  (전해상도, HalfFloat, DepthTexture)
 *   2. UnrealBloomPass  → rtScene 에 더한다 (내부 대상을 HalfFloat 로 바꿔 HDR 을 유지)
 *   3. 장면(레이어 1)  → rtScene  (지우지 않고 깊이 비교 — 블룸이 걸리지 않는 검은 실루엣, 깊이도 쓴다)
 *   4. DOF 축소(반해상도: 색 + 부호 있는 CoC) → DOF 모으기(반해상도, 황금각 20탭)   — 흐림이 없으면 건너뛴다
 *   5. 빛줄기(1/4 해상도, 블룸의 흐린 밉을 인장 쪽으로 방사 흐림 16탭)              — 세기가 0 이면 건너뛴다
 *   6. 합성(화면): 왜곡 → 움직임 흐림(깊이 재투영 8탭, 탭마다 스펙트럼 색수차) → DOF 섞기 → 빛줄기 · 고리 빛 →
 *      노출 · ACES → 색 보정(중립 검정, 따뜻한 밝은 부분) → 섬광 → 비네트 → sRGB → 그레인 → 페이드
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, SV = global.Sovereign = global.Sovereign || {};
  if (!THREE) return;

  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

  var VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

  // 깊이 → 카메라 앞 거리 (m)
  var DEPTH_GLSL = [
    'uniform float uNear, uFar;',
    'float svViewZ(float d){ return uNear * uFar / (uFar - d * (uFar - uNear)); }'
  ].join('\n');

  // --- 사자를 그리기 전 월드의 거리 (사자 가림 판별용: 사자는 왜곡하지 않는다) ---
  var ZCOPY_FS = [
    'uniform sampler2D tDepth; varying vec2 vUv;',
    DEPTH_GLSL,
    'void main(){ gl_FragColor = vec4(svViewZ(texture2D(tDepth, vUv).x), 0.0, 0.0, 1.0); }'
  ].join('\n');

  // --- DOF 1: 반해상도 축소 + 부호 있는 CoC (반해상도 픽셀, 앞쪽은 음수) ---
  var DOWN_FS = [
    'uniform sampler2D tColor, tDepth; uniform float uFocus, uBlur, uMaxBlur; varying vec2 vUv;',
    DEPTH_GLSL,
    'void main(){',
    '  vec3 c = texture2D(tColor, vUv).rgb;',
    '  float z = svViewZ(texture2D(tDepth, vUv).x);',
    '  float coc = clamp(uBlur * abs(1.0 - uFocus / z), 0.0, uMaxBlur);',
    '  gl_FragColor = vec4(c, z < uFocus ? -coc : coc);',
    '}'
  ].join('\n');

  // --- DOF 2: 황금각 모으기. 더 깊은 탭은 중심 CoC 로 묶어 선명한 앞쪽이 뒤로 번지지 않게 한다 ---
  var GATHER_FS = [
    'uniform sampler2D tDown; uniform vec2 uTexel; varying vec2 vUv;',
    'void main(){',
    '  vec4 c0 = texture2D(tDown, vUv); float cs = abs(c0.a);',
    '  if (cs < 0.3) { gl_FragColor = vec4(c0.rgb, cs); return; }',
    '  vec3 acc = c0.rgb; float wsum = 1.0;',
    '  for (int i = 0; i < 22; i++) {',
    '    float fi = float(i);',
    '    float r = cs * sqrt((fi + 0.5) / 22.0), a = fi * 2.39996323;',
    '    vec4 s = texture2D(tDown, vUv + vec2(cos(a), sin(a)) * r * uTexel);',
    '    float sz = abs(s.a);',
    '    if (s.a > c0.a) sz = min(sz, cs * 1.5);',
    '    float w = smoothstep(r - 0.75, r + 0.25, sz);',
    '    float l = dot(s.rgb, vec3(0.2126, 0.7152, 0.0722));',
    '    w *= 1.0 + 0.6 * smoothstep(1.0, 4.0, l);',                // 밝은 점이 보케 원반으로 피어난다
    '    acc += s.rgb * w; wsum += w;',
    '  }',
    '  gl_FragColor = vec4(acc / wsum, cs);',
    '}'
  ].join('\n');

  // --- 빛줄기: 흐린 밝은 밉을 중심 쪽으로 방사 흐림 ---
  var RAYS_FS = [
    'uniform sampler2D tBright; uniform vec2 uPos; uniform float uTime; varying vec2 vUv;',
    'void main(){',
    '  vec2 d = (uPos - vUv); float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);',
    '  vec3 acc = vec3(0.0); float wsum = 0.0;',
    '  for (int i = 0; i < 16; i++) {',
    '    float k = (float(i) + j) / 16.0;',
    '    vec2 p = vUv + d * k * 0.92;',
    '    float w = pow(0.9, float(i));',
    '    acc += texture2D(tBright, p).rgb * w; wsum += w;',
    '  }',
    '  float fall = exp(-length(d * vec2(1.6, 1.0)) * 2.4);',
    '  gl_FragColor = vec4(acc / wsum * fall, 1.0);',
    '}'
  ].join('\n');

  // --- 합성 ---
  var FINAL_FS = [
    'uniform sampler2D tColor, tDepth, tDof, tRays, tNoise, tWorldZ;',
    'uniform vec2 uRes; uniform float uAspect, uTime, uScale;',
    'uniform mat4 uInvViewProj, uPrevViewProj; uniform vec3 uCamPos; uniform float uMotion;',
    'uniform float uDofOn, uFocus, uBlur, uMaxBlur;',
    'uniform float uRaysOn, uRaysStrength; uniform vec3 uRaysColor;',
    'uniform vec2 uDPos, uDSize; uniform float uDStrength;',
    'uniform vec2 uRingPos; uniform float uRingRadius, uRingStrength;',
    'uniform float uFlashC, uFlashW; uniform vec2 uFlashCenter;',
    'uniform float uChroma, uVignette, uGrain, uHaze, uExposure, uFade, uSat, uContrast; uniform vec3 uTint;',
    'varying vec2 vUv;',
    DEPTH_GLSL,
    'vec3 svRRT(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }',
    'vec3 svACES(vec3 c){',
    '  const mat3 I = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));',
    '  const mat3 O = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));',
    '  return clamp(O * svRRT(I * c), 0.0, 1.0);',
    '}',
    'vec3 svSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }',
    'vec3 svWorld(vec2 uv, float d){ vec4 w = uInvViewProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return w.xyz / w.w; }',
    'void main(){',
    '  vec2 uv = vUv;',
    '  float d0 = texture2D(tDepth, uv).x;',
    '  float z0 = svViewZ(d0);',
    '  vec3 wp = svWorld(uv, d0);',
    '  vec3 dir = normalize(wp - uCamPos);',
    // ---- 1. 화면 왜곡 ----
    '  vec2 off = vec2(0.0);',
    // 열기 아지랑이: 화면 아래쪽과 지평선 근처, 먼 곳일수록 (가까운 손은 흔들리지 않는다)
    '  if (uHaze > 0.001) {',
    '    vec2 hp = vec2(uv.x * uAspect, uv.y);',
    '    vec2 n = texture2D(tNoise, hp * vec2(2.2, 1.4) + vec2(0.0, -uTime * 0.21)).rg - 0.5;',
    '    n += 0.6 * (texture2D(tNoise, hp * vec2(5.0, 3.1) + vec2(uTime * 0.03, -uTime * 0.47)).ba - 0.5);',
    '    float low = (1.0 - uv.y); low *= low;',
    '    float hor = exp(-abs(dir.y) * 9.0) * smoothstep(6.0, 60.0, z0);',
    '    float amp = uHaze * (0.0022 * low + 0.0030 * hor) * smoothstep(1.2, 4.0, z0);',
    '    off += n * amp * vec2(0.6, 1.0);',
    '  }',
    // 차원의 균열: 타원 안은 휘감기는 굴절, 둘레는 공간이 밀려난다
    '  if (uDStrength > 0.001) {',
    '    vec2 q = uv - uDPos; vec2 e = q / max(uDSize, vec2(1e-4));',
    '    float r = length(e);',
    '    float inside = 1.0 - smoothstep(0.65, 1.1, r);',
    '    float ring = exp(-max(r - 0.9, 0.0) * 0.9) * (1.0 - inside * 0.6);',
    '    vec4 nz = texture2D(tNoise, e * 0.23 + vec2(uTime * 0.07, -uTime * 0.19));',
    '    float ang = (0.55 + 0.6 * (nz.r - 0.5)) * inside;',
    '    float cs = cos(ang), sn = sin(ang);',
    '    vec2 qa = q * vec2(uAspect, 1.0);',
    '    vec2 rot = vec2(cs * qa.x - sn * qa.y, sn * qa.x + cs * qa.y) - qa;',
    '    vec2 rad = qa / max(length(qa), 1e-4);',
    // 안쪽 굴절은 약하게: 밝은 테두리가 빨려 들어가면 검은 공허가 분홍 렌즈처럼 보인다
    '    vec2 o = (rot * 0.7 - qa * 0.35 * inside + (nz.gb - 0.5) * 0.065 * inside) * 0.25 + rad * ring * 0.022 * (0.7 + 0.6 * nz.a);',
    '    off += o * vec2(1.0 / uAspect, 1.0) * uDStrength;',
    '  }',
    // 충격파 고리: 렌즈처럼 휘는 띠
    '  float ringBand = 0.0;',
    '  if (uRingStrength > 0.001) {',
    '    vec2 q = (uv - uRingPos) * vec2(uAspect, 1.0); float dist = length(q);',
    '    float w = 0.022 + 0.04 * uRingRadius, x = (dist - uRingRadius) / w;',
    '    float band = exp(-x * x), xc = x * 3.2;',
    '    float nr = texture2D(tNoise, vec2(atan(q.y, q.x) * 0.4774648, uRingRadius * 2.0)).r;',
    '    ringBand = (exp(-xc * xc) + 0.25 * band) * (0.6 + 0.8 * nr) * smoothstep(0.0, 0.03, uRingRadius);',
    '    vec2 rd = q / max(dist, 1e-4);',
    '    off += rd * vec2(1.0 / uAspect, 1.0) * (-x * band) * 0.02 * uRingStrength;',
    '  }',
    // 사자(레이어 1)는 왜곡하지 않는다: 이 픽셀이나 왜곡된 표본이 사자면 원래 자리를 읽는다
    '  float mes = step(z0 + 0.05 + 0.004 * z0, texture2D(tWorldZ, uv).r);',
    '  vec2 uvD = clamp(uv + off * (1.0 - mes), vec2(0.001), vec2(0.999));',
    '  if (mes < 0.5 && dot(off, off) > 1e-9) {',
    '    float zd = svViewZ(texture2D(tDepth, uvD).x);',
    '    if (zd + 0.05 + 0.004 * zd < texture2D(tWorldZ, uvD).r) uvD = uv;',
    '  }',
    // ---- 2. 움직임 흐림 (카메라, 깊이 재투영) + 스펙트럼 색수차 ----
    '  vec2 vel = vec2(0.0);',
    '  if (uMotion > 0.001) {',
    '    vec4 pc = uPrevViewProj * vec4(wp, 1.0);',
    '    if (pc.w > 0.0) vel = uv - (pc.xy / pc.w * 0.5 + 0.5);',
    '    vel *= smoothstep(0.7, 1.4, z0);',                         // 카메라에 붙은 손은 흐리지 않는다
    '    vec2 vp = vel * uRes; float lp = length(vp), mx = 42.0 * uScale;',
    '    if (lp > mx) vel *= mx / lp;',
    '  }',
    '  vec2 ca = (uv - 0.5) * vec2(uAspect, 1.0); ca = ca * (0.006 * uChroma) * vec2(1.0 / uAspect, 1.0) * (0.6 + 0.8 * dot(ca, ca));',
    '  vec3 acc = vec3(0.0), wsum = vec3(0.0);',
    '  float jit = fract(sin(dot(gl_FragCoord.xy, vec2(41.3, 289.1))) * 43758.5453) - 0.5;',
    '  for (int i = 0; i < 8; i++) {',
    '    float f = (float(i) + 0.5) / 8.0;',
    '    vec3 w = vec3(smoothstep(0.2, 1.0, f), 1.0 - abs(f * 2.0 - 1.0), smoothstep(0.8, 0.0, f)) + 0.04;',
    // 흐림 위치는 색 순서와 섞어 둔다 (그러지 않으면 움직임 방향으로 무지개 줄이 생긴다)
    '    float fv = (mod(float(i) * 3.0, 8.0) + 0.5) / 8.0;',
    // + 0.55px 원반의 부표본: 앤티에일리어싱이 없는 장면의 계단을 필름처럼 누그러뜨린다
    '    float sa = float(i) * 2.39996 + jit;',
    '    vec2 p = uvD + vel * (fv - 0.5 + jit * 0.125) + ca * (f - 0.5) * 2.0 + vec2(cos(sa), sin(sa)) * (0.55 * sqrt(f)) / uRes;',
    '    acc += texture2D(tColor, p).rgb * w; wsum += w;',
    '  }',
    '  vec3 col = acc / wsum;',
    // ---- 3. 피사계 심도 ----
    '  if (uDofOn > 0.5) {',
    '    float z = svViewZ(texture2D(tDepth, uvD).x);',
    '    float coc = clamp(uBlur * abs(1.0 - uFocus / z), 0.0, uMaxBlur);',   // 전해상도 픽셀
    '    float k = smoothstep(0.6, 2.2, coc);',
    '    if (k > 0.001) {',
    '      vec2 cd = ca * 1.4;',
    '      vec3 dc = vec3(texture2D(tDof, uvD + cd).r, texture2D(tDof, uvD).g, texture2D(tDof, uvD - cd).b);',
    '      col = mix(col, dc, k);',
    '    }',
    '  }',
    // ---- 4. 빛줄기 · 고리 빛 ----
    // 사자의 실루엣은 빛줄기와 고리 빛을 가린다 (검은 형체가 빛 앞에 선다)
    '  float lit = 1.0 - 0.92 * mes;',
    '  if (uRaysOn > 0.5) col += texture2D(tRays, uvD).rgb * uRaysColor * uRaysStrength * lit;',
    '  col += vec3(1.6, 0.12, 0.05) * ringBand * uRingStrength * 0.22 * lit;',
    // ---- 5. 노출 · ACES ----
    '  col = svACES(col * uExposure / 0.6);',
    '  col = col * col / (col + 0.012) * 1.012;',                   // 발끝(toe): 깊은 어둠은 더 깊은 검정으로

    // ---- 6. 색 보정: 검정은 중립(살짝 차갑게), 밝은 부분은 따뜻하게 ----
    '  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));',
    '  col = mix(vec3(l), col, mix(0.35, 1.0, smoothstep(0.0, 0.16, l)));',   // 깊은 어둠의 붉은 기를 뺀다
    '  col *= mix(vec3(0.95, 0.985, 1.04), vec3(1.03, 1.0, 0.965), smoothstep(0.04, 0.5, l));',
    '  l = dot(col, vec3(0.2126, 0.7152, 0.0722));',
    '  col = mix(vec3(l), col, uSat);',
    '  col = clamp((col - 0.18) * uContrast + 0.18, 0.0, 1.0) * uTint;',
    // ---- 7. 마지막 섬광: 진홍빛이 중심에서 화면을 채우고, 흰 충격이 겹친다 ----
    '  if (uFlashC + uFlashW > 0.001) {',
    '    float fd = length((uv - uFlashCenter) * vec2(uAspect, 1.0));',
    '    float rad = uFlashC * 2.4;',
    '    float cover = smoothstep(rad, rad - 0.55, fd) * uFlashC;',
    '    vec4 nz = texture2D(tNoise, uv * vec2(uAspect, 1.0) * 1.5 + uTime * 0.3);',
    '    vec3 crim = vec3(0.50, 0.014, 0.010) * (0.75 + 0.5 * nz.r) + vec3(0.55, 0.09, 0.03) * exp(-fd * 3.5) * uFlashC;',
    '    col = mix(col, crim, cover * (0.95 - 0.6 * mes));',          // 검은 실루엣이 진홍빛 앞에 남는다
    '    col += vec3(1.0, 0.9, 0.85) * uFlashW * (0.1 + 2.2 * exp(-fd * 5.0));',
    '    col = min(col, vec3(1.0));',
    '  }',
    // ---- 8. 비네트 ----
    '  vec2 vq = (uv - 0.5) * vec2(1.0, 0.82) * 2.0;',
    '  float vg = 1.0 - smoothstep(0.35, 1.55, length(vq)) * clamp(0.62 * uVignette, 0.0, 1.0);',
    '  col *= vg * vg;',
    // ---- 9. sRGB · 그레인 · 페이드 ----
    '  col = svSRGB(clamp(col, 0.0, 1.0));',
    '  float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime * 7.31) * vec2(113.7, 71.3), vec2(12.9898, 78.233))) * 43758.5453);',
    '  float g2 = fract(sin(dot(gl_FragCoord.xy * 1.37 + fract(uTime * 3.17) * vec2(31.1, 97.7), vec2(39.346, 11.135))) * 24634.6345);',
    '  float lg = dot(col, vec3(0.333));',
    '  col += (g + g2 - 1.0) * uGrain * (0.45 + 0.9 * lg * (1.0 - lg) * 2.0);',
    '  gl_FragColor = vec4(max(col, 0.0) * uFade, 1.0);',
    '}'
  ].join('\n');

  function makeMat(fs, uniforms) {
    return new THREE.ShaderMaterial({ uniforms: uniforms, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false, toneMapped: false });
  }

  SV.Post = {
    create: function (renderer, scene, camera) {
      var lib = SV.lib;
      var quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      var quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
      quad.frustumCulled = false;
      function draw(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(quad, quadCam); }

      function hdrTarget(w, h, depth) {
        var rt = new THREE.WebGLRenderTarget(w, h, {
          type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
          depthBuffer: !!depth, stencilBuffer: false
        });
        rt.texture.generateMipmaps = false;
        if (depth) {
          rt.depthTexture = new THREE.DepthTexture(w, h);
          rt.depthTexture.type = THREE.UnsignedIntType;
          rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter;
        }
        return rt;
      }
      var rtScene = hdrTarget(4, 4, true), rtDown = hdrTarget(2, 2), rtDof = hdrTarget(2, 2), rtRays = hdrTarget(1, 1);
      var rtWZ = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, stencilBuffer: false });
      rtWZ.texture.generateMipmaps = false;

      // 블룸: 내부 대상을 HalfFloat 로 바꾼다 (r147 의 기본은 8비트라서 HDR 이 잘린다)
      var bloom = new THREE.UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.6, 0.85);
      (function () {
        function swap(rt) { var n = hdrTarget(rt.width, rt.height); n.texture.name = rt.texture.name; rt.dispose(); return n; }
        bloom.renderTargetBright = swap(bloom.renderTargetBright);
        for (var i = 0; i < bloom.renderTargetsHorizontal.length; i++) {
          bloom.renderTargetsHorizontal[i] = swap(bloom.renderTargetsHorizontal[i]);
          bloom.renderTargetsVertical[i] = swap(bloom.renderTargetsVertical[i]);
        }
        bloom.compositeMaterial.uniforms.blurTexture1.value = bloom.renderTargetsVertical[0].texture;
        bloom.compositeMaterial.uniforms.blurTexture2.value = bloom.renderTargetsVertical[1].texture;
        bloom.compositeMaterial.uniforms.blurTexture3.value = bloom.renderTargetsVertical[2].texture;
        bloom.compositeMaterial.uniforms.blurTexture4.value = bloom.renderTargetsVertical[3].texture;
        bloom.compositeMaterial.uniforms.blurTexture5.value = bloom.renderTargetsVertical[4].texture;
      })();

      // 사자 레이어(1)에도 같은 조명이 닿도록 조명을 두 레이어에 둔다 (조명은 레이어 검사를 받는다)
      scene.traverse(function (o) { if (o.isLight) o.layers.enable(1); });

      var noiseTex = lib && lib.noiseTexture ? lib.noiseTexture() : null;
      var depthU = function () { return { uNear: { value: camera.near }, uFar: { value: camera.far } }; };

      var downMat = makeMat(DOWN_FS, Object.assign({
        tColor: { value: rtScene.texture }, tDepth: { value: rtScene.depthTexture }, uFocus: { value: 10 }, uBlur: { value: 0 }, uMaxBlur: { value: 7 }
      }, depthU()));
      var zcopyMat = makeMat(ZCOPY_FS, Object.assign({ tDepth: { value: rtScene.depthTexture } }, depthU()));
      var gatherMat = makeMat(GATHER_FS, { tDown: { value: rtDown.texture }, uTexel: { value: new THREE.Vector2(1, 1) } });
      var raysMat = makeMat(RAYS_FS, { tBright: { value: bloom.renderTargetsVertical[1].texture }, uPos: { value: new THREE.Vector2(0.5, 0.5) }, uTime: { value: 0 } });
      var FU = Object.assign({
        tColor: { value: rtScene.texture }, tDepth: { value: rtScene.depthTexture }, tDof: { value: rtDof.texture }, tRays: { value: rtRays.texture },
        tNoise: { value: noiseTex }, tWorldZ: { value: rtWZ.texture },
        uRes: { value: new THREE.Vector2(1, 1) }, uAspect: { value: 1 }, uTime: { value: 0 }, uScale: { value: 1 },
        uInvViewProj: { value: new THREE.Matrix4() }, uPrevViewProj: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() }, uMotion: { value: 1 },
        uDofOn: { value: 0 }, uFocus: { value: 10 }, uBlur: { value: 0 }, uMaxBlur: { value: 14 },
        uRaysOn: { value: 0 }, uRaysStrength: { value: 0 }, uRaysColor: { value: new THREE.Color(1, 0.22, 0.1) },
        uDPos: { value: new THREE.Vector2(0.5, 0.5) }, uDSize: { value: new THREE.Vector2(0.02, 0.2) }, uDStrength: { value: 0 },
        uRingPos: { value: new THREE.Vector2(0.5, 0.5) }, uRingRadius: { value: 0 }, uRingStrength: { value: 0 },
        uFlashC: { value: 0 }, uFlashW: { value: 0 }, uFlashCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uChroma: { value: 0.25 }, uVignette: { value: 1 }, uGrain: { value: 0.035 }, uHaze: { value: 1 }, uExposure: { value: 1 }, uFade: { value: 1 },
        uSat: { value: 0.9 }, uContrast: { value: 1.06 }, uTint: { value: new THREE.Color(1, 1, 1) }
      }, depthU());
      var finalMat = makeMat(FINAL_FS, FU);
      var mats = [zcopyMat, downMat, gatherMat, raysMat, finalMat];

      var W = 1, H = 1, invVP = new THREE.Matrix4(), clearCol = new THREE.Color();

      function setSize(w, h, pr) {
        pr = pr || 1;
        W = Math.max(1, Math.floor(w * pr)); H = Math.max(1, Math.floor(h * pr));
        var hw = Math.max(1, Math.round(W / 2)), hh = Math.max(1, Math.round(H / 2));
        rtScene.setSize(W, H); rtWZ.setSize(W, H);
        rtDown.setSize(hw, hh); rtDof.setSize(hw, hh);
        rtRays.setSize(Math.max(1, Math.round(W / 4)), Math.max(1, Math.round(H / 4)));
        bloom.setSize(W, H);
        gatherMat.uniforms.uTexel.value.set(1 / hw, 1 / hh);
        FU.uRes.value.set(W, H); FU.uAspect.value = W / H; FU.uScale.value = H / 1080;
      }
      var sz = renderer.getSize(new THREE.Vector2());
      setSize(sz.x, sz.y, renderer.getPixelRatio());

      function render(P) {
        P = P || {};
        var B = P.bloom || {}, D = P.dof || {}, M = P.motion || {}, R = P.rays || {}, X = P.distort || {}, G = P.ring || {}, F = P.flash || {}, C = P.grade || {};
        var t = num(P.time, 0), scale = H / 1080;
        var oldAuto = renderer.autoClear, oldTarget = renderer.getRenderTarget();
        renderer.getClearColor(clearCol); var oldAlpha = renderer.getClearAlpha();

        // 1. 월드 (레이어 0)
        camera.layers.set(0);
        renderer.autoClear = true;
        renderer.setRenderTarget(rtScene); renderer.clear(true, true, false);
        renderer.render(scene, camera);

        // 2. 블룸 (rtScene 에 더한다)
        bloom.strength = num(B.strength, 0.55); bloom.radius = num(B.radius, 0.6); bloom.threshold = num(B.threshold, 0.85);
        if (bloom.strength > 0.001) bloom.render(renderer, null, rtScene, 0, false);

        // 3. 사자 (레이어 1): 지우지 않고 월드 깊이와 비교, 그림자 지도는 다시 그리지 않는다
        zcopyMat.uniforms.uNear.value = camera.near; zcopyMat.uniforms.uFar.value = camera.far;
        draw(zcopyMat, rtWZ);
        var oldShadow = renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate = false;
        renderer.autoClear = false;
        camera.layers.set(1);
        renderer.setRenderTarget(rtScene);
        renderer.render(scene, camera);
        camera.layers.set(0);
        renderer.shadowMap.autoUpdate = oldShadow;
        renderer.autoClear = oldAuto;

        // 4. DOF
        var blur = num(D.blur, 0) * scale, maxBlur = num(D.maxBlur, 14) * scale, focus = Math.max(0.05, num(D.focus, 10));
        var dofOn = blur > 0.08 && maxBlur > 0.5;
        downMat.uniforms.uNear.value = FU.uNear.value = camera.near;
        downMat.uniforms.uFar.value = FU.uFar.value = camera.far;
        if (dofOn) {
          downMat.uniforms.uFocus.value = focus; downMat.uniforms.uBlur.value = blur * 0.5; downMat.uniforms.uMaxBlur.value = maxBlur * 0.5;
          draw(downMat, rtDown);
          draw(gatherMat, rtDof);
        }
        FU.uDofOn.value = dofOn ? 1 : 0; FU.uFocus.value = focus; FU.uBlur.value = blur; FU.uMaxBlur.value = maxBlur;

        // 5. 빛줄기
        var rs = num(R.strength, 0), raysOn = rs > 0.001;
        if (raysOn) {
          if (R.pos) raysMat.uniforms.uPos.value.copy(R.pos);
          raysMat.uniforms.uTime.value = t;
          draw(raysMat, rtRays);
          if (R.color) FU.uRaysColor.value.copy(R.color);
        }
        FU.uRaysOn.value = raysOn ? 1 : 0; FU.uRaysStrength.value = rs * 1.6;

        // 6. 합성
        camera.updateMatrixWorld();
        invVP.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
        FU.uInvViewProj.value.copy(invVP);
        if (M.prevViewProj) FU.uPrevViewProj.value.copy(M.prevViewProj);
        else FU.uPrevViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        // 감독이 셔터 길이(amount/48 초)를 이미 이전 행렬에 넣는다 — 여기서는 켜고 끄기만
        FU.uMotion.value = num(M.amount, 1) > 0.001 ? 1 : 0;
        FU.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
        FU.uTime.value = t;
        if (X.pos) FU.uDPos.value.copy(X.pos);
        if (X.size) FU.uDSize.value.copy(X.size);
        FU.uDStrength.value = num(X.strength, 0);
        if (G.pos) FU.uRingPos.value.copy(G.pos);
        FU.uRingRadius.value = num(G.radius, 0); FU.uRingStrength.value = num(G.strength, 0);
        FU.uFlashC.value = num(F.crimson, 0); FU.uFlashW.value = num(F.white, 0);
        if (F.center) FU.uFlashCenter.value.copy(F.center);
        FU.uChroma.value = num(P.chroma, 0.25); FU.uVignette.value = num(P.vignette, 1); FU.uGrain.value = num(P.grain, 0.035);
        FU.uHaze.value = num(P.haze, 1); FU.uExposure.value = num(P.exposure, 1); FU.uFade.value = num(P.fade, 1);
        FU.uSat.value = num(C.saturation, 0.9); FU.uContrast.value = num(C.contrast, 1.06);
        if (C.tint) FU.uTint.value.copy(C.tint); else FU.uTint.value.setRGB(1, 1, 1);
        draw(finalMat, null);

        renderer.setClearColor(clearCol, oldAlpha);
        renderer.setRenderTarget(oldTarget);
      }

      function dispose() {
        rtScene.dispose(); if (rtScene.depthTexture) rtScene.depthTexture.dispose();
        rtDown.dispose(); rtDof.dispose(); rtRays.dispose(); rtWZ.dispose();
        bloom.dispose();
        for (var i = 0; i < mats.length; i++) mats[i].dispose();
        quad.geometry.dispose();
      }

      return { setSize: setSize, render: render, dispose: dispose, targets: { scene: rtScene, down: rtDown, dof: rtDof, rays: rtRays }, bloom: bloom };
    }
  };
})(window);
