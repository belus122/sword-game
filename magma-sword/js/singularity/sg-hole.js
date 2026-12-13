/*
 * sg-hole.js — 블랙홀: 픽셀마다 빛의 경로(영 측지선)를 풀어 중력 렌즈를 그린다
 * ------------------------------------------------------------------
 *   new SG.Hole(renderer, starsTexture) → { rt (결과 텍스처), u (유니폼), setSize, sync(camera), render(), updateCube(scene, pos), dispose }
 *
 * [실제로 계산하는 것 — 슈바르츠실트(회전하지 않는) 블랙홀, M = 1]
 *   · 측지선: 광선은 카메라와 블랙홀을 지나는 한 평면 안에서만 움직이므로, 그 평면의 극좌표 (u = 1/r, φ) 로 문제를 줄여
 *     Binet 방정식  d²u/dφ² = -u + 3u²  을 RK4 로 적분한다. 같은 각도 Δφ 는 거리 r·Δφ 에 해당하므로 스텝은 저절로
 *     "블랙홀에 가까울수록 촘촘"하고, 거의 정면으로 떨어지는 광선은 Δu 가 0.08 을 넘지 않게 한 번 더 줄인다.
 *   · 끝: u ≥ 1/2 (r ≤ 2M, 사건의 지평선) → 검정.  u ≤ 0 (무한히 멀어짐) → 그때의 방향으로 별 배경을 읽는다.
 *     스텝을 다 쓰도록 끝나지 않은 광선(광자 구를 여러 바퀴 도는 아주 얇은 띠)은 지평선으로 친다.
 *   · 강착원반: 적도면(xz)의 얇은 원반. 광선이 그 평면을 지나는 각도는 φ_c + kπ 로 미리 알 수 있어, 지날 때마다 원반을 쌓는다.
 *     k = 0 은 직접 보이는 상, k = 1 은 블랙홀 뒤를 돌아 위 · 아래로 휘어 보이는 상, k = 2 는 광자 고리 바로 바깥의 가는 상.
 *   · 온도 T ∝ r^(-3/4) (안쪽 경계에서 식는 Novikov–Thorne 꼴의 항은 0.9 로 누그러뜨렸다) → 흑체의 색.
 *   · 적색편이 g = √(1 - 2M/r) / (γ (1 - v·n)),  v = √(M / (r - 2M)) (정지한 관측자가 본 원 궤도의 속력), n = 광자가 떠나는 방향.
 *     관측되는 온도는 g·T, 밝기는 g^uBeam (기본 4 — 상대론적 빔잉) 을 곱한다. 다가오는 쪽은 밝고 푸르고, 멀어지는 쪽은 어둡고 붉다.
 *
 * [근사 · 생략한 것 — 완전한 일반상대론 시뮬레이션이 아니라 실시간용 근사다]
 *   · 회전하는(Kerr) 블랙홀은 다루지 않는다. 좌우의 비대칭은 원반을 비스듬히(시선각 약 75 ~ 85도) 보는 것과 도플러 효과에서 나온다.
 *   · 카메라는 "그 자리에 정지한 관측자"로 친다 (떨어지는 속도에 따른 광행차 · 별빛의 청색편이는 넣지 않았다. 원반에는 관측자 쪽 항 1/√(1 - 2M/r0) 만 넣었다).
 *   · 원반은 두께가 없고, 스스로 내는 빛만 있다 (산란 · 자기 그림자 없음). 무늬는 물리 모의가 아닌 노이즈다.
 *   · 충분히 먼 광선(충돌 매개변수 b > uFar = 120M)은 적분하지 않고 약한 장의 꺾임각 (2M/b + (15π/8)M²/b²)(1 - cos α) 만 준다.
 *   · 검: 카메라 중심의 큐브맵을 "광선이 원반 평면의 먼 쪽을 지나는 점을 카메라에서 바라본 방향"으로 읽는다 (평면을 지나지 않으면 마지막 방향).
 *     꺾이지 않은 광선에서는 정확히 맞고, 블랙홀 근처에서는 평면에 놓인 물체로 친 근사다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, SG = global.SG, H = SG.HOLE;
  var FS = [
    'precision highp float;',
    '#define PI 3.14159265359',
    '#define MAXS 160',
    '#define PER 12.0',                                                                // 무늬를 다시 까는 주기 (차등회전으로 무늬가 끝없이 감기지 않게 두 겹을 번갈아 쓴다)
    'varying vec2 vUv;',
    'uniform samplerCube tStars; uniform samplerCube tSwords;',
    'uniform vec3 uCam; uniform mat3 uRot; uniform vec2 uProj;',
    'uniform float uSteps; uniform float uDphi; uniform float uOrders; uniform float uTime; uniform float uDisk; uniform float uHole; uniform float uRin; uniform float uRout;',
    'uniform float uOmK; uniform float uStar; uniform float uSwords; uniform float uT0; uniform float uBeam; uniform float uObs; uniform float uOpac; uniform float uFar;',
    SG.GLSL_BB,
    'float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
    'float pn(vec2 p, float per) {',                                                   // x 방향(방위각)으로 이어지는 값 노이즈
    '  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float x0 = mod(i.x, per), x1 = mod(i.x + 1.0, per);',
    '  return mix(mix(h2(vec2(x0, i.y)), h2(vec2(x1, i.y)), f.x), mix(h2(vec2(x0, i.y + 1.0)), h2(vec2(x1, i.y + 1.0)), f.x), f.y);',
    '}',
    'float fbm(vec2 p, float per) { float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * pn(p, per); p *= 2.0; per *= 2.0; a *= 0.52; } return s; }',
    // 강착원반의 한 점: 방출(rgb) 과 불투명도(a).  p 위치 · r 반지름 · k 광선이 나아가는 방향 (카메라 → 장면)
    'vec4 disk(vec3 p, float r, vec3 k) {',
    '  float edge = smoothstep(uRin * 0.94, uRin * 1.2, r) * (1.0 - smoothstep(uRout * 0.5, uRout, r));',
    '  if (edge <= 0.0) return vec4(0.0);',
    '  float th = atan(p.z, p.x), om = uOmK * pow(r, -1.5);',                          // 케플러 차등회전: 안쪽일수록 빨리 돈다
    '  float f0 = fract(uTime / PER), f1 = fract(uTime / PER + 0.5);',
    '  float n0 = fbm(vec2((th - om * (f0 - 0.5) * PER) * 8.0 / (2.0 * PI), r * 1.7), 8.0);',
    '  float n1 = fbm(vec2((th - om * (f1 - 0.5) * PER) * 8.0 / (2.0 * PI), r * 1.7 + 31.7), 8.0);',
    '  float n = mix(n0, n1, abs(2.0 * f0 - 1.0));',
    '  float dens = edge * (0.1 + 2.3 * pow(n, 2.4)) * (0.82 + 0.18 * sin(r * 4.7 + n * 9.0));',       // 반지름 방향의 가는 줄무늬
    '  float v = sqrt(1.0 / (r - 2.0));',
    '  vec3 vel = v * vec3(-sin(th), 0.0, cos(th));',
    '  float g = sqrt(1.0 - 2.0 / r) * sqrt(1.0 - v * v) / (1.0 - dot(vel, -k)) / uObs;',
    '  float Te = uT0 * pow(uRin / r, 0.75) * pow(1.0 - 0.9 * sqrt(uRin / max(r, uRin)), 0.25) / 0.57;',
    '  vec3 c = sgBB(g * Te) * pow(g, uBeam) * pow(Te / uT0, 4.0);',
    '  return vec4(c * dens * uDisk, clamp(dens * uOpac, 0.0, 1.0));',
    '}',
    'void main() {',
    '  vec3 d = normalize(uRot * vec3((vUv * 2.0 - 1.0) * uProj, -1.0));',
    '  if (uHole < 0.5) { gl_FragColor = vec4(textureCube(tStars, d).rgb * uStar, 1.0); return; }',
    '  float r0 = length(uCam); vec3 e1 = uCam / r0;',
    '  float ca = dot(d, e1); vec3 ev = d - ca * e1; float sa = length(ev);',
    '  vec3 e2 = ev / max(sa, 1e-6); sa = max(sa, 1e-4);',
    '  vec3 acc = vec3(0.0), dOut = d; float T = 1.0, esc = 1.0, took = 0.0;',
    '  float b = r0 * sa;',
    '  if (b > uFar) {',                                                               // 먼 광선: 약한 장의 꺾임만
    '    float al = atan(sa, ca) + (2.0 / b + 5.89 / (b * b)) * (1.0 - ca); dOut = cos(al) * e1 + sin(al) * e2;',
    '  } else {',
    '    float u = 1.0 / r0, w = -u * ca / sa, phi = 0.0, ord = 0.0;',
    '    float nx = mod(atan(-e1.y, e2.y), PI); if (nx < 1e-4) nx += PI;',             // 원반 평면을 지나는 각도 (이후 PI 마다)
    '    esc = 0.0;',
    '    for (int i = 0; i < MAXS; i++) {',
    '      if (float(i) >= uSteps) break;',
    '      float h = min(uDphi, 0.08 / (abs(w) + 1e-5));',
    '      float k1u = w, k1w = -u + 3.0 * u * u;',
    '      float ua = u + 0.5 * h * k1u, k2u = w + 0.5 * h * k1w, k2w = -ua + 3.0 * ua * ua;',
    '      float ub = u + 0.5 * h * k2u, k3u = w + 0.5 * h * k2w, k3w = -ub + 3.0 * ub * ub;',
    '      float uc4 = u + h * k3u, k4u = w + h * k3w, k4w = -uc4 + 3.0 * uc4 * uc4;',
    '      float un = u + h / 6.0 * (k1u + 2.0 * k2u + 2.0 * k3u + k4u), wn = w + h / 6.0 * (k1w + 2.0 * k2w + 2.0 * k3w + k4w), pn2 = phi + h;',
    '      if (nx <= pn2) {',                                                          // 이 스텝 안에서 원반 평면을 지난다 → 3차 에르미트 보간으로 그 점의 u
    '        float s = (nx - phi) / h, s2 = s * s, s3 = s2 * s;',
    '        float uc = (2.0 * s3 - 3.0 * s2 + 1.0) * u + (s3 - 2.0 * s2 + s) * h * w + (-2.0 * s3 + 3.0 * s2) * un + (s3 - s2) * h * wn;',
    '        if (uc > 1e-5 && uc < 0.5) {',
    '          float r = 1.0 / uc, cs = cos(nx), sn = sin(nx), wc = mix(w, wn, s);',
    '          vec3 p = r * (cs * e1 + sn * e2);',
    '          if (uSwords > 0.5 && cs < 0.0) { vec4 sw = textureCube(tSwords, normalize(p - uCam)); acc += T * sw.rgb; T *= 1.0 - clamp(sw.a, 0.0, 1.0); took = 1.0; }',      // 블랙홀 너머의 검
    '          if (ord < uOrders && r > uRin * 0.9 && r < uRout) {',
    '            vec4 dk = disk(p, r, normalize((-sn * uc - cs * wc) * e1 + (cs * uc - sn * wc) * e2));',
    '            acc += T * dk.rgb; T *= 1.0 - dk.a;',
    '          }',
    '          ord += 1.0;',
    '        }',
    '        nx += PI;',
    '      }',
    '      if (un >= 0.5) break;',                                                     // 사건의 지평선
    '      if (un <= 0.0) { float pe = phi + h * u / max(u - un, 1e-9); dOut = cos(pe) * e1 + sin(pe) * e2; esc = 1.0; break; }',
    '      u = un; w = wn; phi = pn2;',
    '      if (T < 0.01) break;',
    '    }',
    '  }',
    '  if (esc > 0.5) {',
    '    if (uSwords > 0.5 && took < 0.5) { vec4 sw = textureCube(tSwords, dOut); acc += T * sw.rgb; T *= 1.0 - clamp(sw.a, 0.0, 1.0); }',
    '    acc += T * textureCube(tStars, dOut).rgb * uStar;',
    '  }',
    '  gl_FragColor = vec4(max(acc, vec3(0.0)), 1.0);',
    '}'].join('\n');

  SG.Hole = function (renderer, stars) {
    var q = SG.q;
    this.renderer = renderer;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.cubeRT = new THREE.WebGLCubeRenderTarget(q.cube, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.cubeCam = new THREE.CubeCamera(0.3, 900, this.cubeRT); this.cubeCam.layers.set(1);        // 층 1 = 블랙홀 너머의 검 · 입자
    this.u = {
      tStars: { value: stars }, tSwords: { value: this.cubeRT.texture }, uCam: { value: new THREE.Vector3(0, 0, 100) }, uRot: { value: new THREE.Matrix3() }, uProj: { value: new THREE.Vector2(1, 1) },
      uSteps: { value: q.steps }, uDphi: { value: q.dphi }, uOrders: { value: q.orders }, uTime: { value: 0 }, uDisk: { value: 1 }, uHole: { value: 1 }, uRin: { value: H.rin }, uRout: { value: H.rout },
      uOmK: { value: H.K }, uStar: { value: 1 }, uSwords: { value: 0 }, uT0: { value: H.T0 }, uBeam: { value: 4 }, uObs: { value: 1 }, uOpac: { value: 1.7 }, uFar: { value: 30 }
    };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: SG.FS_VS, fragmentShader: FS, depthTest: false, depthWrite: false });
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera();
    var quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); quad.frustumCulled = false; this.scene.add(quad); this.quad = quad;
    this._m4 = new THREE.Matrix4(); this._clear = new THREE.Color(); this.cubeLive = false;
  };
  SG.Hole.prototype = {
    setQuality: function (q) { this.u.uSteps.value = q.steps; this.u.uDphi.value = q.dphi; this.u.uOrders.value = q.orders; },
    setSize: function (w, h) { w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h)); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h); },
    sync: function (camera) {            // 카메라의 자리 · 방향 · 화각을 셰이더로 옮긴다
      camera.updateMatrixWorld();
      this.u.uCam.value.setFromMatrixPosition(camera.matrixWorld);
      this.u.uRot.value.setFromMatrix4(this._m4.extractRotation(camera.matrixWorld));
      var th = Math.tan(camera.fov * Math.PI / 360); this.u.uProj.value.set(th * camera.aspect, th);
      var r0 = this.u.uCam.value.length();
      this.u.uObs.value = Math.sqrt(Math.max(0.36, 1 - 2 / Math.max(r0, 2.2)));
      this.u.uFar.value = 120;                                             // 이보다 먼 광선의 오차는 한 픽셀보다 작다
    },
    render: function () {
      var r = this.renderer, prev = r.getRenderTarget();
      r.setRenderTarget(this.rt); r.render(this.scene, this.cam); r.setRenderTarget(prev);
    },
    updateCube: function (scene, pos) {  // 블랙홀 너머의 검을 카메라 자리에서 여섯 방향으로 그린다 (배경은 투명)
      var r = this.renderer, a = r.getClearAlpha(); r.getClearColor(this._clear);
      this.cubeCam.position.copy(pos); r.setClearColor(0x000000, 0);
      this.cubeCam.update(r, scene);
      r.setClearColor(this._clear, a); this.cubeLive = true;
    },
    clearCube: function () {             // 너머에 아무것도 없으면 큐브맵을 읽지 않는다
      this.cubeLive = false;
    },
    dispose: function () { this.rt.dispose(); this.cubeRT.dispose(); this.mat.dispose(); this.quad.geometry.dispose(); }
  };
})(window);
