/*
 * sg-stars.js — 절차적 HDR 별 배경 (큐브맵에 한 번만 굽는다)
 * ------------------------------------------------------------------
 *   new SG.Stars(renderer, size) → { texture, dispose() }
 * 방향 벡터의 함수로 만든다: 밝기별 세 겹의 별(멱법칙 분포 · 색온도 2600K ~ 11000K), 은하수 띠와 먼지 띠, 아주 옅은 성운.
 * 밝은 별은 1 을 훌쩍 넘는 HDR 값으로 저장한다 → 블룸이 자연스럽게 번지고, 렌즈에 늘어나도 빛을 잃지 않는다.
 * 블랙홀 셰이더(sg-hole.js)가 "휘어진 광선의 마지막 방향"으로 이 큐브맵을 읽는다 → 아인슈타인 링과 별빛의 이중상이 생긴다.
 * 밉맵은 쓰지 않는다: 렌즈 경계에서는 방향의 변화율이 무한히 커져, 자동 밉 선택이 어두운 선을 만든다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, SG = global.SG;
  var FS = [
    'precision highp float;',
    'varying vec3 vDir; uniform float uSize; uniform vec3 uMW;',
    SG.GLSL_BB,
    'float h1(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
    'float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(mix(h1(i), h1(i + vec3(1, 0, 0)), f.x), mix(h1(i + vec3(0, 1, 0)), h1(i + vec3(1, 1, 0)), f.x), f.y),',
    '             mix(mix(h1(i + vec3(0, 0, 1)), h1(i + vec3(1, 0, 1)), f.x), mix(h1(i + vec3(0, 1, 1)), h1(i + vec3(1, 1, 1)), f.x), f.y), f.z); }',
    'float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n3(p); p = p * 2.03 + vec3(7.1, 3.3, 5.7); a *= 0.5; } return s; }',
    'vec4 h4(vec2 p, float k) { return fract(sin(vec4(dot(p, vec2(127.1, 311.7)) + k * 17.3, dot(p, vec2(269.5, 183.3)) + k * 5.1, dot(p, vec2(419.2, 371.9)) + k * 9.7, dot(p, vec2(97.3, 157.1)) + k * 3.3)) * 43758.5453); }',
    'void main() {',
    '  vec3 d = normalize(vDir), a = abs(d); vec2 uv; float face;',
    '  if (a.x >= a.y && a.x >= a.z) { uv = d.yz / a.x; face = d.x > 0.0 ? 0.0 : 1.0; }',
    '  else if (a.y >= a.z) { uv = d.xz / a.y; face = d.y > 0.0 ? 2.0 : 3.0; }',
    '  else { uv = d.xy / a.z; face = d.z > 0.0 ? 4.0 : 5.0; }',
    // 은하수: 기울어진 큰 원을 따라가는 띠 + 그 한가운데의 먼지 띠
    '  float lat = dot(d, uMW), band = exp(-lat * lat / 0.05), cloud = fbm(d * 3.1 + 11.0), dust = smoothstep(0.42, 0.68, fbm(d * 5.3 + 3.0)) * exp(-lat * lat / 0.006);',
    '  vec3 col = vec3(0.0);',
    '  for (int L = 0; L < 3; L++) {',
    '    float N = floor((L == 0 ? 26.0 : (L == 1 ? 70.0 : 150.0)) * uSize / 1024.0);',
    '    vec2 g = (uv * 0.5 + 0.5) * N, id0 = floor(g), f = fract(g);',
    '    float dens = (L == 0 ? 0.16 : (L == 1 ? 0.24 : 0.3)) * (0.45 + 2.2 * band * cloud);',
    '    float sig = (L == 0 ? 0.95 : (L == 1 ? 0.7 : 0.55)) * N / uSize;',
    '    for (int oy = -1; oy <= 1; oy++) for (int ox = -1; ox <= 1; ox++) {',                 // 별은 칸 안 어디에나 놓인다 → 이웃 칸까지 본다 (격자가 드러나지 않는다)
    '      vec2 o = vec2(float(ox), float(oy)), id = id0 + o;',
    '      if (id.x < 0.0 || id.y < 0.0 || id.x >= N || id.y >= N) continue;',
    '      vec4 h = h4(id + face * 53.0, float(L));',
    '      float on = smoothstep(0.0, 0.06, dens - h.x); if (on <= 0.0) continue;',
    '      vec2 c = o + vec2(h.y, fract(h.y * 91.7 + h.z * 13.3)); float m = fract(h.z * 7.31);',
    '      float B = L == 0 ? 0.5 + 36.0 * pow(m, 8.0) : (L == 1 ? 0.1 + 2.2 * pow(m, 6.0) : 0.02 + 0.4 * pow(m, 4.0));',     // 대부분은 어둡고 드물게 아주 밝다
    '      col += sgBB(mix(2600.0, 11000.0, pow(h.w, 1.3))) * B * on * exp(-dot(f - c, f - c) / (sig * sig));',
    '    }',
    '  }',
    '  col += vec3(1.0, 0.86, 0.68) * 0.055 * band * pow(cloud, 1.6) + vec3(0.62, 0.7, 0.8) * 0.012 * exp(-lat * lat / 0.2);',
    '  col *= 1.0 - 0.78 * dust;',
    '  col += vec3(0.22, 0.42, 0.46) * 0.014 * smoothstep(0.55, 0.82, fbm(d * 1.6 + 20.0)) + vec3(0.6, 0.36, 0.2) * 0.011 * smoothstep(0.55, 0.82, fbm(d * 1.9 + 40.0));',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'].join('\n');

  SG.Stars = function (renderer, size) {
    var rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    var scene = new THREE.Scene(), geo = new THREE.BoxGeometry(2, 2, 2);
    var mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false,
      uniforms: { uSize: { value: size }, uMW: { value: new THREE.Vector3(0, Math.cos(0.5), Math.sin(0.5)) } },      // 은하수의 극 — 띠가 블랙홀의 뒤(-X)를 비스듬히 지난다
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: FS });
    scene.add(new THREE.Mesh(geo, mat));
    new THREE.CubeCamera(0.1, 10, rt).update(renderer, scene);
    geo.dispose(); mat.dispose();
    this.texture = rt.texture; this.rt = rt;
  };
  SG.Stars.prototype.dispose = function () { this.rt.dispose(); };
})(window);
