/*
 * sv-atmosphere.js — 대기: 지옥의 하늘(구름층 · 소용돌이 · 검은 태양), 붉은 번개, 연기, 불티, 재
 *
 *   하늘     카메라를 따라다니는 돔 하나. 용암빛을 아래에서 받는 세 겹의 구름, 10.7~12.4초 위를 올려다볼 때 드러나는
 *            거대한 소용돌이와 푸른 흰빛 코로나를 두른 검은 태양. 12.8초부터 인장 위의 구름이 돌기 시작해 24초까지 거세진다.
 *   번개     TIMES.lightning 마다 미리 만든 가지 친 리본 (한 번의 draw call), 하늘 구름의 섬광과 함께.
 *   연기     인스턴스 빌보드 한 덩어리 (GPU 에서 움직임 계산): 바닥 안개, 협곡 안개, 기둥, 중경 연기 둑, 화산 연기.
 *   불티     GPU 점 입자. 0.35초 어둠 속 첫 불티 → 떠오름 → 12.2초 역류 → 인장으로 나선 → 목소리에 떨림.
 *   재       렌즈 앞을 가로지르는 회색 조각 (가까운 것은 크고 부드럽게).
 *   draw call 5개, 빛 없음.
 */
(function () {
  'use strict';
  var SV = window.Sovereign;
  if (!SV || !SV.register) return;

  SV.register('atmosphere', {
    order: 20,
    build: function (ctx) {
      var THREE = ctx.THREE, lib = ctx.lib, L = ctx.layout, T = ctx.times, PAL = ctx.palette, scene = ctx.scene;
      var ss = lib.ss, pulse = lib.pulse, rng = lib.rng;
      var noiseTex = lib.noiseTexture();
      var FOG = lib.fogUniforms();
      var SG = L.sigil;
      var WIND = new THREE.Vector3(1, 0, -0.28).normalize();         // 왼쪽에서 오른쪽으로 부는 바람

      // ---------------------------------------------------------------
      // 미리 적분한 시계: 바람 시계(12초에 거의 멈춤), 끌림 시계(∫attract)
      // ---------------------------------------------------------------
      var DT = 1 / 60, NC = Math.ceil(26 / DT) + 2, windClk = new Float32Array(NC), attrClk = new Float32Array(NC), smokeClk = new Float32Array(NC);
      (function () {
        var st = {}, w = 0, a = 0, sm = 0;
        for (var i = 1; i < NC; i++) {
          SV.state((i - 0.5) * DT, st);
          w += (0.03 + 0.97 * st.wind) * DT; sm += (0.006 + 0.994 * st.wind) * DT; a += st.attract * DT;
          windClk[i] = w; attrClk[i] = a; smokeClk[i] = sm;
        }
      })();
      function clk(arr, t) {
        if (t <= 0) return t;
        var x = t / DT, i = Math.floor(x);
        if (i >= NC - 1) return arr[NC - 1];
        return arr[i] + (arr[i + 1] - arr[i]) * (x - i);
      }
      function dirYP(yaw, pitch) {                                      // 카메라 yaw/pitch 규약의 방향
        return new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      }

      // ---------------------------------------------------------------
      // 번개 정의: 각 번개가 그 시각의 카메라 화면 안에 들어오도록 놓는다 (감독 키프레임 기준)
      //   yaw/D/top: 땅으로 내리꽂는 번개, a/b: 구름에서 구름으로 달리는 번개 [yaw, 높이, 거리]
      // ---------------------------------------------------------------
      var BOLTS = [
        { yaw: 0.55, D: 430, top: 250, camZ: 2.44, seed: 11 },
        { yaw: 0.80, D: 520, top: 270, camZ: 2.30, seed: 23 },
        { yaw: -0.43, D: 470, top: 260, camZ: 2.11, seed: 37 },
        { a: [-0.52, 330, 380], b: [-1.18, 290, 430], camZ: 2.02, seed: 41 },
        { a: [-0.56, 455, 420], b: [-1.22, 390, 470], camZ: 2.01, seed: 53, blue: true },
        { yaw: 0.36, D: 620, top: 290, camZ: 1.46, seed: 67 },
        { yaw: 0.27, D: 700, top: 320, camZ: -2.29, seed: 71 },
        { yaw: -0.25, D: 700, top: 330, camZ: -4.20, seed: 83, blue: true }
      ];
      var NB = BOLTS.length;
      var boltDirs = [];

      // ===============================================================
      // 1. 하늘 돔
      // ===============================================================
      var vDirs = ['V1', 'V2', 'V3'].map(function (k) {
        var V = L.volcanoes[k];
        return new THREE.Vector3(V.x, V.height + 40, V.z - 2).normalize();
      });
      var VORTEX = dirYP(-0.86, 0.90), SUN = dirYP(-0.875, 0.875), SWIRL = dirYP(0.0, 0.56);
      function planeOf(d) { return new THREE.Vector2(d.x / (d.y + 0.07), d.z / (d.y + 0.07)); }
      var sunA = new THREE.Vector3().crossVectors(SUN, new THREE.Vector3(0, 1, 0)).normalize();
      var sunB = new THREE.Vector3().crossVectors(sunA, SUN).normalize();

      var skyU = Object.assign({
        uNoise: { value: noiseTex }, uDrift: { value: 0 }, uReveal: { value: 0 },
        uVDir: { value: vDirs }, uVI: { value: [0, 0, 0] },
        uBoltDir: { value: new THREE.Vector3(0, 0.5, -1).normalize() }, uBolt: { value: 0 }, uBoltCol: { value: new THREE.Vector3(1, 0.2, 0.08) },
        uVortexP: { value: planeOf(VORTEX) }, uSwirlP: { value: planeOf(SWIRL) }, uSwirlAng: { value: 0 }, uSwirl: { value: 0 },
        uSun: { value: SUN }, uSunA: { value: sunA }, uSunB: { value: sunB }, uTime: { value: 0 }, uRed: { value: 0 }
      }, FOG);
      var skyMat = new THREE.ShaderMaterial({
        uniforms: skyU, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
        vertexShader: [
          'varying vec3 vDir;',
          'void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
          '  gl_Position = p; gl_Position.z = p.w * 0.99999; }'                  // 먼 평면에 붙여 가려진 픽셀은 건너뛴다
        ].join('\n'),
        fragmentShader: [
          'uniform sampler2D uNoise; uniform float uDrift, uReveal, uBolt, uSwirlAng, uSwirl, uTime, uRed;',
          'uniform vec3 uVDir[3]; uniform float uVI[3]; uniform vec3 uBoltDir, uBoltCol, uSun, uSunA, uSunB;',
          'uniform vec2 uVortexP, uSwirlP; uniform vec3 svFogColor;',
          'varying vec3 vDir;',
          'float cf(vec2 uv){ return texture2D(uNoise, uv).r * 0.5 + texture2D(uNoise, uv * 2.07 + 0.31).g * 0.27',
          '  + texture2D(uNoise, uv * 4.13 + 0.67).b * 0.15 + texture2D(uNoise, uv * 8.3 + 0.13).a * 0.08; }',
          'vec2 rot(vec2 v, float a){ float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }',
          // 구름면 좌표를 소용돌이와 인장 위 회오리로 비튼다 (중심에 가까울수록 더 돈다 → 나선 팔)
          'vec2 twist(vec2 p, float layer){',
          '  vec2 dv = p - uVortexP; float rv = length(dv);',
          '  float av = (2.6 + 0.9 * layer) * exp(-rv / 0.30) + uDrift * 0.045 * exp(-rv / 0.45);',
          '  p = uVortexP + rot(dv, av) * (1.0 - 0.18 * exp(-rv / 0.25));',
          '  vec2 ds = p - uSwirlP; float rs = length(ds);',
          '  p = uSwirlP + rot(ds, uSwirlAng * exp(-rs / 0.75) * (0.8 + 0.3 * layer)) * (1.0 - 0.12 * uSwirl * exp(-rs / 0.9));',
          '  return p; }',
          // 아래에서 구름을 비추는 용암빛 (방위마다 다르고, 화산 · 번개 · 인장 쪽이 세다)
          'vec3 under(vec3 d){',
          '  vec2 hd = normalize(d.xz + vec2(1e-4));',
          '  float va = texture2D(uNoise, hd * 0.21 + 0.5).r;',
          '  float va2 = texture2D(uNoise, hd * 0.53 + 0.21).g;',
          '  vec3 c = vec3(0.42, 0.085, 0.02) * (0.10 + 3.0 * va * va * va) * (0.5 + 1.0 * va2);',
          '  for (int i = 0; i < 3; i++) { vec3 v = uVDir[i]; float az = max(dot(hd, normalize(v.xz)), 0.0);' +
          '    float el = exp(-max(d.y - v.y, 0.0) * 5.0) * smoothstep(-0.05, v.y, d.y);' +
          '    c += vec3(1.3, 0.34, 0.06) * uVI[i] * (pow(az, 90.0) * 1.4 + pow(az, 14.0) * 0.25) * el; }',
          '  float kb = max(dot(d, uBoltDir), 0.0); c += uBoltCol * uBolt * (pow(kb, 24.0) * 2.0 + pow(kb, 5.0) * 0.12);',
          '  float ks = max(dot(d, normalize(vec3(0.0, 0.53, -0.85))), 0.0); c += vec3(1.1, 0.12, 0.04) * uSwirl * (pow(ks, 18.0) * 1.4 + 0.25 * pow(ks, 4.0)) * (1.0 + 0.5 * uRed);',
          '  return c; }',
          'void main(){',
          '  vec3 d = normalize(vDir); float h = d.y, hz = max(h, 0.0);',
          '  vec3 U = under(d);',
          '  float low = exp(-hz * 3.2);',                                     // 지평선 가까운 구름일수록 용암빛을 더 받는다
          '  vec3 col = mix(U * 0.30, vec3(0.006, 0.0028, 0.0026), smoothstep(0.0, 0.22, hz));',
          '  col += U * 0.30 * exp(-hz * 26.0);',                             // 지평선의 뜨거운 아지랑이 띠
          '  vec2 pl = d.xz / (hz + 0.07);',
          // 높은 층: 얇고 느린 베일
          '  vec2 p2 = twist(pl, 1.0) * 0.11 + vec2(uDrift * 0.0016, uDrift * 0.0007);',
          '  float n2 = cf(p2 + 3.7);',
          '  col = mix(col, U * (0.04 + 0.12 * low) + vec3(0.008, 0.007, 0.0075), smoothstep(0.48, 0.72, n2) * 0.75);',
          // 주 구름층: 아래가 달아오르고 위는 검다
          '  vec2 p1 = twist(pl, 0.0) * 0.15 + vec2(uDrift * 0.0045, uDrift * 0.0018);',
          '  float n1 = cf(p1);',
          '  float nb = cf(p1 * (1.0 + 0.05 / (hz + 0.06)));',               // 지평선 쪽(아래)으로 조금 옮긴 표본
          '  float rvx = length(pl - uVortexP);',
          '  float vx = exp(-rvx / 0.55);',                                     // 소용돌이 영향
          '  float eye = smoothstep(0.06, 0.20, rvx);',                         // 소용돌이의 눈은 비어 있다
          '  n1 += 0.10 * vx * smoothstep(0.08, 0.3, rvx);',                    // 소용돌이 둘레는 구름이 더 짙다
          '  float cov = smoothstep(0.41, 0.57, n1) * eye * smoothstep(0.0, 0.05, h);',
          '  float thick = smoothstep(0.50, 0.70, n1);',
          '  float lit = clamp(0.45 + (n1 - nb) * 4.0, 0.0, 1.3);',
          '  float ks = max(dot(d, uSun), 0.0);',
          '  vec3 cl = U * (0.07 + 0.9 * low * low) * (0.18 + lit) * (1.0 - 0.8 * thick) + vec3(0.004, 0.003, 0.0028) * (1.0 - vx);',
          '  cl += vec3(0.55, 0.06, 0.012) * vx * (0.08 + lit * lit * 1.1) * (1.0 - 0.85 * thick) * (1.0 + 2.0 * uBolt);',   // 소용돌이 팔은 핏빛으로 달아오른다
          '  float wall = exp(-pow((rvx - 0.17) / 0.07, 2.0));',
          '  cl += vec3(0.35, 0.45, 0.85) * wall * 0.045 * (0.3 + lit) * (1.0 - 0.6 * thick);',   // 코로나가 눈의 안벽을 차갑게 비춘다
          '  cl += vec3(0.30, 0.38, 0.62) * pow(ks, 90.0) * 0.20 * (1.0 - thick);',
          '  col = mix(col, cl, cov);',
          // 낮은 층: 빠르게 흐르는 검은 연기 조각 (시차)
          '  vec2 p0 = pl * 0.34 + vec2(uDrift * 0.016, uDrift * 0.006);',
          '  float n0 = texture2D(uNoise, p0 + 0.21).g * 0.65 + texture2D(uNoise, p0 * 2.3).b * 0.35;',
          '  float c0 = smoothstep(0.52, 0.70, n0) * smoothstep(0.0, 0.06, h) * (1.0 - smoothstep(0.25, 0.6, hz));',
          '  col = mix(col, U * 0.12 * low + vec3(0.006, 0.004, 0.004), c0 * 0.85);',
          // 번개가 구름 속을 달리는 핏줄
          '  float kb = max(dot(d, uBoltDir), 0.0);',
          '  float rg = 1.0 - abs(texture2D(uNoise, p1 * 2.3 + 0.41).a * 2.0 - 1.0);',
          '  float vein = pow(rg, 18.0) * pow(kb, 16.0) * thick;',
          '  col += uBoltCol * vein * uBolt * 1.2 * cov;',
          // 검은 태양과 푸른 흰빛 코로나
          '  float as = acos(clamp(dot(d, uSun), -1.0, 1.0)), R = 0.048;',
          '  vec2 qs = vec2(dot(d, uSunA), dot(d, uSunB));',
          '  float st = texture2D(uNoise, normalize(qs + vec2(1e-5)) * 0.45 + vec2(0.13, 0.71) + uTime * 0.002).g;',
          '  float e = max(as - R, 0.0);',
          '  float st2 = st * st;',
          '  float cor = exp(-pow((as - R) / 0.002, 2.0)) * 2.3 + exp(-e / 0.006) * 0.55 + exp(-e / (0.012 + 0.03 * st2)) * st2 * 1.3 + exp(-e / 0.05) * 0.035;',
          '  float front = smoothstep(0.55, 0.75, n2) * 0.55;',                   // 얇은 베일이 태양 앞을 스친다
          '  col += vec3(0.78, 0.92, 1.7) * cor * (1.0 - front * 0.7);',
          '  col += vec3(0.012, 0.004, 0.003) * uBolt;',
          '  col *= uReveal;',
          '  col = mix(svFogColor, col + svFogColor * 0.2 * (1.0 - smoothstep(0.1, 0.5, hz)), smoothstep(-0.02, 0.045, h));',   // 지평선에서 안개 색으로 녹아든다
          '  col *= 1.0 - smoothstep(R + 0.0012, R - 0.0012, as) * (1.0 - front * 0.25);',   // 검은 태양은 무엇보다 검다
          '  gl_FragColor = vec4(col, 1.0);',
          '}'
        ].join('\n')
      });
      var sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 64, 32), skyMat);
      sky.frustumCulled = false; sky.renderOrder = 900;
      scene.add(sky);

      // ===============================================================
      // 2. 번개 리본 (모든 번개를 하나의 메시로)
      // ===============================================================
      var bPos = [], bInfo = [], bIdx = [];
      function midpoint(a, b, depth, rough, r) {
        var pts = [a, b], disp = a.distanceTo(b) * rough;
        for (var lv = 0; lv < depth; lv++) {
          var np = [pts[0]];
          for (var i = 0; i < pts.length - 1; i++) {
            var m = pts[i].clone().add(pts[i + 1]).multiplyScalar(0.5);
            m.x += (r() - 0.5) * disp; m.y += (r() - 0.5) * disp * 0.6; m.z += (r() - 0.5) * disp;
            np.push(m, pts[i + 1]);
          }
          pts = np; disp *= lv < 2 ? 0.5 : 0.66;
        }
        return pts;
      }
      function ribbon(pts, bi, p0, p1, w0, w1, level, cam) {
        var base = bPos.length / 3, tg = new THREE.Vector3(), tc = new THREE.Vector3(), sd = new THREE.Vector3();
        for (var i = 0; i < pts.length; i++) {
          var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], f = i / (pts.length - 1);
          tg.subVectors(b, a).normalize(); tc.subVectors(cam, pts[i]).normalize();
          sd.crossVectors(tg, tc).normalize().multiplyScalar((w0 + (w1 - w0) * f) * 0.5);
          var pr = p0 + (p1 - p0) * f;
          bPos.push(pts[i].x - sd.x, pts[i].y - sd.y, pts[i].z - sd.z, pts[i].x + sd.x, pts[i].y + sd.y, pts[i].z + sd.z);
          bInfo.push(bi, -1, pr, level, bi, 1, pr, level);
          if (i < pts.length - 1) { var k = base + i * 2; bIdx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
        }
      }
      function branches(pts, bi, p0, p1, level, w, r, cam, count, down) {
        if (level > 2) return;
        for (var c = 0; c < count; c++) {
          var i = Math.floor((0.08 + r() * 0.75) * (pts.length - 2)), s = pts[i];
          var dir = pts[i + 1].clone().sub(s).normalize();
          var side = new THREE.Vector3(r() - 0.5, 0, r() - 0.5).normalize();
          dir.addScaledVector(side, 0.8 + r() * 0.6); dir.y -= down * (0.3 + r() * 0.5); dir.normalize();
          var len = s.distanceTo(pts[pts.length - 1]) * (0.18 + r() * 0.35) + 20;
          var e = s.clone().addScaledVector(dir, len);
          var bp = midpoint(s.clone(), e, level === 1 ? 5 : 4, 0.22, r);
          var pf = p0 + (p1 - p0) * (i / (pts.length - 1));
          ribbon(bp, bi, pf, pf + (p1 - p0) * (len / 300), w * 0.62, w * 0.12, level, cam);
          if (r() < 0.75) branches(bp, bi, pf, pf + (p1 - p0) * 0.4, level + 1, w * 0.62, r, cam, 1 + Math.floor(r() * 2), down);
        }
      }
      BOLTS.forEach(function (B, bi) {
        var r = rng(B.seed * 977 + 5), cam = new THREE.Vector3(0, 1.8, B.camZ), a, b, top;
        if (B.a) {
          var pa = function (q) { return new THREE.Vector3(-Math.sin(q[0]) * q[2], q[1], B.camZ - Math.cos(q[0]) * q[2]); };
          a = pa(B.a); b = pa(B.b);
          var main = midpoint(a, b, 7, 0.26, r);
          ribbon(main, bi, 0, 1, 11, 7, 0, cam);
          branches(main, bi, 0, 1, 1, 9, r, cam, 10, 0.45);
          top = a.clone().lerp(b, 0.5);
        } else {
          var x = -Math.sin(B.yaw) * B.D, z = B.camZ - Math.cos(B.yaw) * B.D;
          var gy = lib.terrainH(x, z) - 3;
          a = new THREE.Vector3(x + (r() - 0.5) * 60, B.top, z + (r() - 0.5) * 60); b = new THREE.Vector3(x, gy, z);
          var mn = midpoint(a, b, 7, 0.17, r);
          ribbon(mn, bi, 0, 1, 12, 8, 0, cam);
          branches(mn, bi, 0, 1, 1, 10, r, cam, 6 + Math.floor(r() * 3), 1);
          top = a;
        }
        boltDirs.push(top.clone().sub(cam).normalize());
      });
      var bGeo = new THREE.BufferGeometry();
      bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
      bGeo.setAttribute('aInfo', new THREE.Float32BufferAttribute(bInfo, 4));
      bGeo.setIndex(bIdx);
      var boltU = Object.assign({ uB: { value: new Array(NB).fill(0) }, uLead: { value: new Array(NB).fill(0) }, uBr: { value: new Array(NB).fill(0) },
        uBlue: { value: BOLTS.map(function (B) { return B.blue ? 1 : 0; }) } }, FOG);
      var boltMat = new THREE.ShaderMaterial({
        uniforms: boltU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
        vertexShader: [
          'attribute vec4 aInfo; uniform float uB[' + NB + '], uLead[' + NB + '], uBr[' + NB + '], uBlue[' + NB + '];',
          'varying float vSide, vI, vBlue, vLv;',
          lib.FOG_GLSL,
          'void main(){',
          '  int bi = int(aInfo.x + 0.5); float pr = aInfo.z, lv = aInfo.w;',
          '  float lead = uLead[bi];',
          '  float vis = 1.0 - smoothstep(lead - 0.04, lead, pr);',
          '  float br = lv < 0.5 ? uB[bi] : uB[bi] * uBr[bi] * (lv < 1.5 ? 0.75 : 0.5);',
          '  vec4 w = modelMatrix * vec4(position, 1.0);',
          '  vI = br * vis * smoothstep(0.0, 0.07, pr) * (1.0 - 0.35 * svFogFactor(w.xyz));',
          '  vSide = aInfo.y; vBlue = uBlue[bi]; vLv = lv;',
          '  gl_Position = projectionMatrix * viewMatrix * w;',
          '}'
        ].join('\n'),
        fragmentShader: [
          'varying float vSide, vI, vBlue, vLv;',
          'void main(){',
          '  if (vI < 0.002) discard;',
          '  float x = vSide, x2 = x * x;',
          '  float core = exp(-x2 * (vLv < 0.5 ? 120.0 : 70.0));',
          '  float glow = exp(-x2 * 7.0) * 0.45 + exp(-abs(x) * 3.0) * 0.12;',
          '  vec3 cc = mix(vec3(5.5, 3.6, 2.6), vec3(3.4, 4.6, 8.5), vBlue);',
          '  vec3 gc = mix(vec3(2.3, 0.22, 0.06), vec3(1.1, 0.22, 0.55), vBlue * 0.6);',
          '  gl_FragColor = vec4((cc * core * 1.6 + gc * glow) * vI, 1.0);',
          '}'
        ].join('\n')
      });
      var bolts = new THREE.Mesh(bGeo, boltMat);
      bolts.frustumCulled = false; bolts.renderOrder = 8;
      scene.add(bolts);

      // ===============================================================
      // 3. 연기 (인스턴스 빌보드, 멀리서 가까이 순서로 정렬)
      //   type 0 바닥 안개 · 1 협곡 안개 · 2 연기 기둥 · 3 중경 연기 둑 · 4/5/6 화산 V1/V2/V3 연기
      // ===============================================================
      var sm = [], r = rng(2024);
      function addS(x, y, z, size, aspect, type, riseH, rate, op, ph) { sm.push([x, y, z, size, aspect, type, r(), riseH, rate, op, ph]); }
      var i, k;
      // 바닥 안개: 길목 양옆과 앞쪽 (카메라 길목에서 4m 이상 떨어뜨린다)
      for (i = 0; i < 26; i++) {
        var hx = (r() < 0.5 ? -1 : 1) * (4.5 + r() * 22), hz = 6 - r() * 46;
        if (hz < -6 && r() < 0.45) hx *= 0.35;
        addS(hx, lib.terrainH(hx, hz) + 0.6 + r() * 1.2, hz, 9 + r() * 12, 0.32 + r() * 0.12, 0, 0, 0.25 + r() * 0.4, 0.16 + r() * 0.12, 0);
      }
      // 협곡 안개: 용암에 달아오른 낮은 연무
      L.ravines.forEach(function (R, ri) {
        for (var j = 0; j < 9; j++) {
          var sgi = Math.floor(r() * (R.pts.length - 1)), u = r(), A = R.pts[sgi], B2 = R.pts[sgi + 1];
          var x = A[0] + (B2[0] - A[0]) * u, z = A[1] + (B2[1] - A[1]) * u;
          addS(x, R.lava + 2.5 + r() * 3, z, 14 + r() * 14, 0.35 + r() * 0.15, 1, 0, 0.3, 0.22 + r() * 0.12, 0);
        }
      });
      // 불타는 땅과 먼 불길에서 오르는 연기 기둥
      var cols = [[-30, -48], [34, -40], [-62, -95], [70, -120], [-120, -150], [140, -60], [-150, -30], [30, -170], [-85, -230], [175, -175], [-210, -60]];
      cols.forEach(function (c, ci) {
        var n = ci < 2 ? 4 : 5;
        for (var j = 0; j < n; j++) {
          var dist = Math.sqrt(c[0] * c[0] + c[1] * c[1]), sc = 0.6 + dist / 160;
          addS(c[0] + (r() - 0.5) * 4, lib.groundH(c[0], c[1]) + 1, c[1] + (r() - 0.5) * 4, (9 + r() * 5) * sc, 1.0, 2, (32 + r() * 18) * sc, 0.045 + r() * 0.02, 0.5 + r() * 0.2, j / n + r() * 0.1);
        }
      });
      // 중경을 가로지르는 연기 둑 (시차)
      for (i = 0; i < 24; i++) {
        var ba = -1.6 + r() * 3.2 + (r() < 0.3 ? Math.PI : 0), bd = 55 + r() * 150;
        var bx = -Math.sin(ba) * bd, bz = 2 - Math.cos(ba) * bd;
        addS(bx, lib.terrainH(bx, bz) + 6 + r() * 18, bz, 34 + r() * 40, 0.42 + r() * 0.2, 3, 0, 0.6 + r() * 0.9, 0.28 + r() * 0.15, 0);
      }
      // 화산 연기 (분화구 위로 솟는 거대한 기둥)
      ['V1', 'V2', 'V3'].forEach(function (key, vi) {
        var V = L.volcanoes[key];
        for (var j = 0; j < 6; j++) addS(V.x + (r() - 0.5) * 10, V.height - 4, V.z + (r() - 0.5) * 10, 55 + r() * 30, 1.0, 4 + vi, 150 + r() * 60, 0.03 + r() * 0.012, 0.6, j / 6 + r() * 0.08);
      });
      var CAM0 = new THREE.Vector3(0, 1.8, 1.5);
      sm.sort(function (a, b) {
        var da = (a[0] - CAM0.x) * (a[0] - CAM0.x) + (a[2] - CAM0.z) * (a[2] - CAM0.z), db = (b[0] - CAM0.x) * (b[0] - CAM0.x) + (b[2] - CAM0.z) * (b[2] - CAM0.z);
        return db - da;
      });
      var NS = sm.length, siPos = new Float32Array(NS * 3), siA = new Float32Array(NS * 4), siB = new Float32Array(NS * 4);
      for (i = 0; i < NS; i++) {
        var q = sm[i];
        siPos.set([q[0], q[1], q[2]], i * 3); siA.set([q[3], q[4], q[5], q[6]], i * 4); siB.set([q[7], q[8], q[9], q[10]], i * 4);
      }
      var sGeo = new THREE.InstancedBufferGeometry();
      var quad = new THREE.PlaneGeometry(1, 1);
      sGeo.index = quad.index; sGeo.setAttribute('position', quad.attributes.position); sGeo.setAttribute('uv', quad.attributes.uv);
      sGeo.setAttribute('iPos', new THREE.InstancedBufferAttribute(siPos, 3));
      sGeo.setAttribute('iA', new THREE.InstancedBufferAttribute(siA, 4));
      sGeo.setAttribute('iB', new THREE.InstancedBufferAttribute(siB, 4));
      sGeo.instanceCount = NS;
      var smokeU = Object.assign({
        uNoise: { value: noiseTex }, uClock: { value: 0 }, uAttrClk: { value: 0 }, uReveal: { value: 0 }, uRevealFar: { value: 0 },
        uWind: { value: WIND }, uSigil: { value: new THREE.Vector3(SG.x, SG.y, SG.z) }, uVI: { value: [0, 0, 0] }, uFlash: { value: 0 },
        uFlashDir: { value: new THREE.Vector3(0, 0.5, -1) }, uRed: { value: 0 }, uTime: { value: 0 }
      }, FOG);
      var smokeMat = new THREE.ShaderMaterial({
        uniforms: smokeU, transparent: true, depthWrite: false, fog: false,
        vertexShader: [
          'attribute vec3 iPos; attribute vec4 iA, iB;',
          'uniform float uClock, uAttrClk, uReveal, uRevealFar, uFlash, uRed, uVI[3]; uniform vec3 uWind, uSigil, uFlashDir;',
          'varying vec2 vUv; varying vec3 vW, vLit; varying float vA, vSeed, vType;',
          'void main(){',
          '  vUv = uv; float size = iA.x, asp = iA.y, type = iA.z, seed = iA.w;',
          '  vec3 c = iPos; float env = 1.0, grow = 1.0, ph = 0.0;',
          '  vec3 lit; float far = 0.0;',
          '  if (type < 1.5) {',                                                    // 바닥 · 협곡 안개: 옆으로 흐르고 숨쉰다
          '    c += uWind * uClock * iB.y + vec3(0.0, sin(uClock * 0.21 + seed * 9.0) * 0.4, 0.0);',
          '    env = 0.75 + 0.25 * sin(uClock * 0.33 + seed * 17.0);',
          '    lit = type < 0.5 ? vec3(0.30, 0.07, 0.022) : vec3(1.35, 0.30, 0.045);',
          '    lit *= uReveal;',
          '  } else if (type < 2.5 || type > 3.5) {',                               // 기둥 · 화산: 위로 솟으며 퍼진다
          '    ph = fract(iB.w + uClock * iB.y);',
          '    c.y += ph * iB.x; c += uWind * ph * iB.x * 0.5;',
          '    grow = 0.35 + 1.5 * ph;',
          '    env = smoothstep(0.0, 0.14, ph) * (1.0 - smoothstep(0.5, 1.0, ph));',
          '    if (type < 2.5) { lit = vec3(0.55, 0.12, 0.03) * uReveal; }',
          '    else { int vi = int(type - 3.5); float g = vi == 0 ? uVI[0] : (vi == 1 ? uVI[1] : uVI[2]);',
          '      lit = vec3(1.0, 0.24, 0.045) * (0.5 + 2.2 * g) * uRevealFar * (1.0 - 0.6 * ph); far = 1.0; }',
          '  } else {',                                                             // 중경 연기 둑: 바람에 밀려간다
          '    c += uWind * uClock * iB.y;',
          '    lit = vec3(0.24, 0.06, 0.02) * uRevealFar; far = 0.6;',
          '  }',
          // 인장으로 끌려간다 (가까운 연기일수록 세게, 나선으로)
          '  vec3 toS = uSigil - c; float dS = length(toS);',
          '  float pull = (1.0 - exp(-uAttrClk * 0.28)) * exp(-dS / 55.0) * (type < 1.5 ? 0.35 : 0.55);',
          '  vec3 tang = normalize(cross(toS, vec3(0.0, 0.0, 1.0)) + vec3(1e-4));',
          '  c += toS * pull + tang * pull * dS * 0.25;',
          '  vec3 toF = normalize(c - cameraPosition);',
          '  lit += vec3(1.0, 0.2, 0.08) * uFlash * pow(max(dot(toF, uFlashDir), 0.0), 6.0) * 0.6;',
          '  lit *= 1.0 + 0.25 * uRed;',
          '  vLit = lit;',
          '  vec3 right, up; vec3 toC = cameraPosition - c;',
          '  if (type < 1.5 || type > 2.5 && type < 3.5) { up = vec3(0.0, 1.0, 0.0); right = normalize(cross(up, toC)); }',
          '  else { right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); }',
          '  float ang = seed * 6.28 + uClock * 0.03 * (seed - 0.5) * (type > 1.5 ? 3.0 : 0.3);',
          '  vec2 pq = position.xy * vec2(1.0, asp);',
          '  if (type > 1.5 && (type < 2.5 || type > 3.5)) pq = vec2(cos(ang) * pq.x - sin(ang) * pq.y, sin(ang) * pq.x + cos(ang) * pq.y);',
          '  vec3 wp = c + (right * pq.x + up * pq.y) * size * grow;',
          '  float dc = length(toC);',
          '  vA = iB.z * env * smoothstep(2.0, 7.0, dc) * mix(uReveal, uRevealFar, far) ;',  // 렌즈에 바짝 붙은 연기는 지운다
          '  vW = wp; vSeed = seed; vType = type;',
          '  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);',
          '}'
        ].join('\n'),
        fragmentShader: [
          'uniform sampler2D uNoise; uniform float uClock;',
          'varying vec2 vUv; varying vec3 vW, vLit; varying float vA, vSeed, vType;',
          lib.FOG_GLSL,
          'void main(){',
          '  if (vA < 0.003) discard;',
          '  vec2 p = vUv - 0.5; float r = length(p) * 2.0;',
          '  vec2 nu = vUv * 0.42 + vec2(vSeed * 7.31, vSeed * 3.17) + vec2(uClock * 0.006, -uClock * 0.011);',
          '  float n = texture2D(uNoise, nu).r * 0.62 + texture2D(uNoise, nu * 2.4 + 0.37).g * 0.38;',
          '  float shape = 1.0 - smoothstep(0.15, 1.0, r + (n - 0.5) * 1.1);',
          '  float a = shape * smoothstep(0.25, 0.62, n) * vA;',
          '  if (a < 0.002) discard;',
          '  float below = clamp(1.0 - vUv.y, 0.0, 1.0);',
          '  vec3 col = vec3(0.010, 0.008, 0.0075) + vLit * (0.08 + 1.05 * pow(below, 1.7)) * (0.45 + 0.9 * n) * (1.0 - 0.5 * smoothstep(0.55, 0.85, n));',
          '  float f = svFogFactor(vW);',
          '  col = mix(col, svFogColor, f * (vType > 1.5 ? 0.5 : 0.8));',
          '  gl_FragColor = vec4(col, a);',
          '}'
        ].join('\n')
      });
      var smoke = new THREE.Mesh(sGeo, smokeMat);
      smoke.frustumCulled = false; smoke.renderOrder = 10;
      scene.add(smoke);

      // ===============================================================
      // 4. 불티 (GPU 점 입자)
      //   kind 0: 카메라 둘레 상자 안에서 떠오르는 불티, kind 1: 0.35초 어둠 속 첫 불티 (눈앞)
      // ===============================================================
      var FIRST = [[-0.25, -0.75, 1.0], [0.35, -1.1, 1.3], [-0.05, -0.45, 0.6], [0.55, -0.6, 0.8]];   // 발밑 균열 몇 곳에서 오르는 첫 불티
      var NE0 = 4300, NE1 = 44, NE = NE0 + NE1;
      var ePos = new Float32Array(NE * 3), eSeed = new Float32Array(NE * 4), eKind = new Float32Array(NE);
      r = rng(777);
      var VENTS = [];   // 불티가 솟는 땅의 틈 (상자 안에서 감싸 돈다)
      for (i = 0; i < 34; i++) VENTS.push([(r() - 0.5) * 56, (r() - 0.5) * 56, 1.2 + r() * 3.5]);
      for (i = 0; i < NE; i++) {
        if (i < NE0) {
          var yy = Math.pow(r(), 2.0) * 24;
          if (r() < 0.7) { var vt = VENTS[Math.floor(r() * VENTS.length)], ga = r() * 6.283, gd = Math.sqrt(-2 * Math.log(1 - r() * 0.999)) * vt[2];
            ePos.set([vt[0] + Math.cos(ga) * gd, yy, vt[1] + Math.sin(ga) * gd], i * 3); }
          else ePos.set([(r() - 0.5) * 56, yy, (r() - 0.5) * 56], i * 3);
        } else {
          var cc = FIRST[(i - NE0) % 4];
          ePos.set([L.player.x + cc[0] + (r() - 0.5) * 0.45 * cc[2], r() * 1.0, L.player.z + cc[1] + (r() - 0.5) * 0.45 * cc[2]], i * 3);
          eKind[i] = 1;
        }
        eSeed.set([r(), r(), r(), r()], i * 4);
      }
      var eGeo = new THREE.BufferGeometry();
      eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
      eGeo.setAttribute('aSeed', new THREE.BufferAttribute(eSeed, 4));
      eGeo.setAttribute('aKind', new THREE.BufferAttribute(eKind, 1));
      var emberU = Object.assign({
        uClock: { value: 0 }, uWindClk: { value: 0 }, uAttrClk: { value: 0 }, uAttr: { value: 0 }, uVoice: { value: 0 }, uEmph: { value: 0 },
        uTime: { value: 0 }, uReveal: { value: 0 }, uFirst: { value: 0 }, uScale: { value: 800 }, uWind: { value: WIND },
        uSigil: { value: new THREE.Vector3(SG.x, SG.y, SG.z) }, uSigilR: { value: SG.radius }, uMouth: { value: new THREE.Vector3(0, 4, -24) },
        uCam: { value: new THREE.Vector3() }, uGain: { value: 1 }
      }, FOG);
      var emberMat = new THREE.ShaderMaterial({
        uniforms: emberU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
        vertexShader: [
          'attribute vec4 aSeed; attribute float aKind;',
          'uniform float uClock, uWindClk, uAttrClk, uAttr, uVoice, uEmph, uTime, uReveal, uFirst, uScale, uSigilR, uGain;',
          'uniform vec3 uWind, uSigil, uMouth, uCam;',
          'varying float vI, vHot, vPx;',
          lib.FOG_GLSL,
          'void main(){',
          '  vec4 s = aSeed; vec3 p = position; float fade = 1.0, k = 0.0;',
          '  float sp = 0.35 + 1.25 * s.x;',                                       // 상승 속도 (m/s)
          '  float tc = uClock;',
          '  if (aKind < 0.5) {',
          '    float H = 24.0;',
          '    float yy = mod(p.y + tc * sp * (1.0 + 0.6 * s.y) + 100.0 * H, H);',
          '    fade = smoothstep(0.0, 2.5, yy) * (1.0 - smoothstep(H - 6.0, H, yy));',
          '    p.y = yy - 1.0; fade *= 1.0 - 0.8 * smoothstep(7.0, 18.0, yy);',
          '    p += uWind * uWindClk * (0.8 + 1.6 * s.z);',
          '    vec3 sz = vec3(56.0, 0.0, 56.0);',
          '    vec3 q = (p - uCam) / vec3(56.0, 1.0, 56.0) + 0.5;',
          '    vec3 fq = fract(q); p.xz = uCam.xz + (fq.xz - 0.5) * sz.xz;',
          '    fade *= 1.0 - smoothstep(0.38, 0.5, max(abs(fq.x - 0.5), abs(fq.z - 0.5)));',
          '  } else {',                                                             // 눈앞의 첫 불티: 낮게 떠서 천천히 오른다
          '    float H = 1.0;',
          '    float yy = mod(p.y + tc * (0.07 + 0.12 * s.y), H);',
          '    fade = smoothstep(0.0, 0.12, yy) * (1.0 - smoothstep(H - 0.45, H, yy)) * 5.0;',
          '    p.y = lib_ground(p) + yy;',
          '    p += uWind * uWindClk * 0.08;',
          '  }',
          // 소용돌이치는 난류 (불티 시계를 따라 멈추고 거꾸로 돈다)
          '  float tw = tc * (0.6 + 0.9 * s.w) + s.z * 40.0;',
          '  float amp = aKind > 0.5 ? 0.08 : 0.6 + 1.4 * s.w;',
          '  p.x += sin(tw) * amp; p.z += cos(tw * 0.83 + s.x * 9.0) * amp; p.y += sin(tw * 1.37) * amp * 0.3;',
          // 인장으로 나선을 그리며 끌려간다
          '  if (aKind < 0.5) {',
          '    vec3 rel = p - uSigil;',
          '    float dist = length(rel);',
          '    k = (1.0 - exp(-uAttrClk * (0.6 + 1.3 * s.y))) * (0.45 + 0.55 * clamp(uAttr * 1.2, 0.0, 1.0)) * (1.0 - smoothstep(40.0, 70.0, dist));',
          '    float a0 = atan(rel.y, rel.x), r0 = length(rel.xy);',
          '    float ang = a0 + uAttrClk * (1.1 + 1.8 * s.z) * k * (s.w > 0.5 ? 1.0 : 0.82);',
          '    float rt = uSigilR * (0.35 + 1.25 * s.x);',
          '    float rr = mix(r0, rt, k);',
          '    vec3 sp3 = uSigil + vec3(cos(ang) * rr, sin(ang) * rr, mix(rel.z, (s.y - 0.5) * 4.0, k));',
          '    p = mix(p, sp3, smoothstep(0.0, 0.25, k));',
          '  }',
          // 목소리에 떨린다
          '  vec3 jit = vec3(sin(uTime * 57.0 + s.x * 61.0), sin(uTime * 63.0 + s.y * 47.0), sin(uTime * 51.0 + s.z * 53.0));',
          '  p += jit * uVoice * (0.025 + 0.11 * uEmph) * (1.0 + 2.0 * s.w);',
          '  vec3 fm = p - uMouth; float dm = length(fm);',
          '  p += fm / max(dm, 0.01) * (0.25 * uVoice + 0.6 * uEmph) * exp(-dm / 9.0) * 0.6;',
          '  vec4 mv = viewMatrix * vec4(p, 1.0);',
          '  float wsz = aKind > 0.5 ? (0.0045 + 0.005 * s.w) : (0.045 + 0.11 * s.w * s.w * s.w);',
          '  float px = wsz * uScale / max(-mv.z, 0.05);',
          '  float e = px < 2.6 ? pow(px / 2.6, 3.0) : 1.0;',
          '  px = clamp(px, 1.6, 48.0);',
          '  float fl = 0.55 + 0.45 * sin(uTime * (5.0 + 14.0 * s.y) + s.x * 40.0);',
          '  float ap = s.x * s.x * 1.1;',
          '  float rv = aKind > 0.5 ? max(smoothstep(ap, ap + 0.12, uFirst) * (0.7 + 0.3 * smoothstep(ap, ap + 0.8, uFirst)), uReveal) : uReveal;',
          '  vHot = s.y * (0.6 + 0.4 * fl) + 0.25 * k;',
          '  fade *= 1.0 - smoothstep(7.0, 24.0, -mv.z) * (1.0 - k) * 0.92;',          // 먼 불티는 별처럼 보이지 않게 지운다
          '  vI = fade * e * fl * rv * uGain * (1.0 + 0.6 * k) * (1.0 + 0.8 * uVoice + 0.9 * uEmph) * (1.0 - 0.85 * svFogFactor(p));',
          '  vPx = px;',
          '  gl_PointSize = px;',
          '  gl_Position = projectionMatrix * mv;',
          '}'
        ].join('\n').replace('lib_ground(p)', '0.02'),
        fragmentShader: [
          'varying float vI, vHot, vPx;',
          'void main(){',
          '  if (vI < 0.003) discard;',
          '  vec2 q = gl_PointCoord - 0.5; float d2 = dot(q, q) * 4.0;',
          '  float core = exp(-d2 * 14.0), glow = exp(-d2 * 3.5) * 0.35;',
          '  vec3 hot = mix(vec3(2.6, 1.15, 0.32), vec3(4.0, 2.6, 1.3), vHot);',
          '  vec3 col = hot * core + vec3(1.5, 0.32, 0.05) * glow;',
          '  gl_FragColor = vec4(col * vI, 1.0);',
          '}'
        ].join('\n')
      });
      var embers = new THREE.Points(eGeo, emberMat);
      embers.frustumCulled = false; embers.renderOrder = 14;
      scene.add(embers);

      // ===============================================================
      // 5. 재 (바람에 옆으로 흐르는 회색 조각, 렌즈 바로 앞의 것은 크고 부드럽다)
      // ===============================================================
      var NA0 = 1500, NA1 = 110, NA = NA0 + NA1;
      var aPos = new Float32Array(NA * 3), aSeed = new Float32Array(NA * 4), aKind = new Float32Array(NA);
      r = rng(4242);
      for (i = 0; i < NA; i++) {
        if (i < NA0) aPos.set([(r() - 0.5) * 60, r() * 22 - 0.5, (r() - 0.5) * 60], i * 3);
        else { aPos.set([(r() - 0.5) * 5, (r() - 0.5) * 3, (r() - 0.5) * 5], i * 3); aKind[i] = 1; }
        aSeed.set([r(), r(), r(), r()], i * 4);
      }
      var aGeo = new THREE.BufferGeometry();
      aGeo.setAttribute('position', new THREE.BufferAttribute(aPos, 3));
      aGeo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 4));
      aGeo.setAttribute('aKind', new THREE.BufferAttribute(aKind, 1));
      var ashU = Object.assign({
        uWindClk: { value: 0 }, uAttrClk: { value: 0 }, uTime: { value: 0 }, uReveal: { value: 0 }, uScale: { value: 800 },
        uWind: { value: WIND }, uSigil: { value: new THREE.Vector3(SG.x, SG.y, SG.z) }, uCam: { value: new THREE.Vector3() },
        uFlash: { value: 0 }, uVoice: { value: 0 }, uEmph: { value: 0 }, uWindNow: { value: 1 }
      }, FOG);
      var ashMat = new THREE.ShaderMaterial({
        uniforms: ashU, transparent: true, depthWrite: false, fog: false,
        vertexShader: [
          'attribute vec4 aSeed; attribute float aKind;',
          'uniform float uWindClk, uAttrClk, uTime, uReveal, uScale, uFlash, uVoice, uEmph, uWindNow; uniform vec3 uWind, uSigil, uCam;',
          'varying float vA, vRot, vSoft; varying vec3 vCol;',
          lib.FOG_GLSL,
          'void main(){',
          '  vec4 s = aSeed; vec3 p = position;',
          '  float wc = uWindClk;',
          '  p += uWind * wc * (1.6 + 2.4 * s.x) + vec3(0.0, -wc * (0.25 + 0.3 * s.y), 0.0);',
          '  p += vec3(sin(wc * 1.3 + s.z * 30.0), sin(wc * 1.9 + s.w * 20.0) * 0.6, cos(wc * 1.1 + s.x * 25.0)) * 0.35;',
          '  p.y += sin(uTime * 0.6 + s.z * 12.0) * 0.04 * (1.0 - uWindNow);',     // 바람이 멎으면 공중에 매달려 아주 조금 흔들린다
          '  vec3 box = aKind > 0.5 ? vec3(5.0, 3.0, 5.0) : vec3(60.0, 22.0, 60.0);',
          '  vec3 ctr = aKind > 0.5 ? uCam : vec3(uCam.x, 10.5, uCam.z);',
          '  vec3 fq = fract((p - ctr) / box + 0.5);',
          '  p = ctr + (fq - 0.5) * box;',
          '  vec3 eq = abs(fq - 0.5) * 2.0;',
          '  float fade = 1.0 - smoothstep(0.75, 1.0, max(max(eq.x, eq.y), eq.z));',
          '  if (aKind < 0.5) {',
          '    vec3 toS = uSigil - p; float dS = length(toS);',
          '    float k = (1.0 - exp(-uAttrClk * (0.25 + 0.5 * s.y))) * (1.0 - smoothstep(30.0, 55.0, dS)) * 0.75;',
          '    vec3 tg = normalize(cross(toS, vec3(0.0, 0.0, 1.0)) + vec3(1e-4));',
          '    p += toS * k * 0.8 + tg * k * dS * 0.3;',
          '  }',
          '  vec3 jit = vec3(sin(uTime * 47.0 + s.x * 31.0), sin(uTime * 53.0 + s.y * 37.0), sin(uTime * 41.0 + s.z * 29.0));',
          '  p += jit * uVoice * (0.01 + 0.05 * uEmph);',
          '  vec4 mv = viewMatrix * vec4(p, 1.0);',
          '  float dz = max(-mv.z, 0.05);',
          '  float wsz = aKind > 0.5 ? (0.014 + 0.024 * s.w) : (0.05 + 0.08 * s.w);',
          '  float px = wsz * uScale / dz;',
          '  float e = px < 1.5 ? (px * px) / 2.25 : 1.0;',
          '  px = clamp(px, 1.5, 110.0);',
          '  vSoft = aKind > 0.5 ? 1.0 : 0.0;',
          '  vRot = s.z * 6.28 + uWindClk * (s.x - 0.5) * 4.0;',
          '  float near = smoothstep(0.12, 0.5, dz);',
          '  vA = fade * e * near * (aKind > 0.5 ? 0.45 : 0.75) * (0.25 + 0.75 * uReveal);',
          '  vec3 c = vec3(0.17, 0.15, 0.14) * (0.45 + 0.55 * s.y) + vec3(0.30, 0.09, 0.035) * (0.3 + 0.7 * s.w);',
          '  c += vec3(0.5, 0.1, 0.05) * uFlash * 0.35;',
          '  c *= uReveal;',
          '  vCol = mix(c, svFogColor, svFogFactor(p) * 0.9);',
          '  gl_PointSize = px;',
          '  gl_Position = projectionMatrix * mv;',
          '}'
        ].join('\n'),
        fragmentShader: [
          'varying float vA, vRot, vSoft; varying vec3 vCol;',
          'void main(){',
          '  if (vA < 0.003) discard;',
          '  vec2 q = gl_PointCoord - 0.5; float c = cos(vRot), s = sin(vRot);',
          '  q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);',
          '  q.y *= 2.1;',                                                          // 납작하고 찢어진 조각
          '  float ang = atan(q.y, q.x);',
          '  float edge = 0.38 + 0.07 * sin(ang * 3.0 + vRot * 2.0) + 0.05 * sin(ang * 7.0 - vRot);',
          '  float d = length(q);',
          '  float a = 1.0 - smoothstep(edge - mix(0.04, 0.3, vSoft), edge, d);',
          '  if (a < 0.01) discard;',
          '  gl_FragColor = vec4(vCol * (1.0 + 0.5 * (0.5 - d)), a * vA);',
          '}'
        ].join('\n')
      });
      var ash = new THREE.Points(aGeo, ashMat);
      ash.frustumCulled = false; ash.renderOrder = 12;
      scene.add(ash);

      // ===============================================================
      // 매 프레임
      // ===============================================================
      var LT = T.lightning, buf = new THREE.Vector2();
      function boltEnv(d) { return d < 0 || d > 0.65 ? 0 : (Math.exp(-d * 7) * (0.55 + 0.45 * Math.sin(d * 90)) + 0.6 * pulse(d, 0.13, 0.02, 0.07)) * (1 - ss(0.3, 0.6, d)); }
      return {
        update: function (t, s) {
          var cam = s.camera, alive = 1 - s.cut;
          var wc = clk(windClk, t), ac = clk(attrClk, t), sc = clk(smokeClk, t);
          var rf = s.revealFar * alive, rn = s.reveal * alive;
          sky.position.copy(s.camPos);

          // 화산빛: V1 폭발, V2/V3 분출 (늘 조금은 타오른다)
          var vi0 = 0.35 + 4.0 * s.explosion, vi1 = 0.3, vi2 = 0.3, E = T.eruptions;
          for (var j = 0; j < E.length; j++) {
            var g = pulse(t, E[j][0], 0.12, 1.6) * E[j][2] * 3.0;
            if (E[j][1] === 'V2') vi1 += g; else if (E[j][1] === 'V3') vi2 += g; else vi0 += g;
          }
          var VI = skyU.uVI.value; VI[0] = vi0; VI[1] = vi1; VI[2] = vi2;
          var SVI = smokeU.uVI.value; SVI[0] = vi0; SVI[1] = vi1; SVI[2] = vi2;

          // 번개
          var li = s.lightningIndex, bl = 0;
          for (var b = 0; b < NB; b++) {
            var d = t - LT[b], env = boltEnv(d);
            boltU.uB.value[b] = env * 1.7 * alive;
            boltU.uLead.value[b] = lib.clamp(d / 0.07, 0, 1) * 1.08;
            boltU.uBr.value[b] = Math.exp(-Math.max(d, 0) * 6);
          }
          if (li >= 0 && li < NB) {
            skyU.uBoltDir.value.copy(boltDirs[li]); smokeU.uFlashDir.value.copy(boltDirs[li]);
            var blue = BOLTS[li].blue;
            skyU.uBoltCol.value.set(blue ? 0.62 : 1.3, blue ? 0.66 : 0.2, blue ? 0.85 : 0.08);
            bl = s.lightning;
          }
          skyU.uBolt.value = bl; smokeU.uFlash.value = bl * rf; ashU.uFlash.value = bl;

          // 하늘
          skyU.uDrift.value = wc; skyU.uReveal.value = rf; skyU.uTime.value = t;
          var sw = Math.max(0, t - 12.8);
          skyU.uSwirlAng.value = 0.06 * sw + 0.035 * sw * sw;
          skyU.uSwirl.value = ss(12.8, 24.0, t) * (0.6 + 0.4 * ss(12.8, 16, t)) * (1 + 0.3 * s.emphasis);
          skyU.uRed.value = s.redLight;

          // 연기
          smokeU.uClock.value = sc; smokeU.uAttrClk.value = ac; smokeU.uReveal.value = rn; smokeU.uRevealFar.value = rf;
          smokeU.uRed.value = s.redLight; smokeU.uTime.value = t;

          // 점 입자 크기 배율 (화면 높이 / (2 tan(fov/2)))
          ctx.renderer.getDrawingBufferSize(buf);
          var scale = buf.y / (2 * Math.tan(cam.fov * Math.PI / 360));
          emberU.uClock.value = s.emberClock; emberU.uWindClk.value = wc; emberU.uAttrClk.value = ac; emberU.uAttr.value = s.attract;
          emberU.uVoice.value = s.voice; emberU.uEmph.value = s.emphasis; emberU.uTime.value = t;
          emberU.uReveal.value = rn; emberU.uFirst.value = alive ? t - T.embers : -1;   // 첫 불티는 0.35초부터 하나씩 켜진다 (s.emberReveal 과 같은 시작점) emberU.uScale.value = scale;
          emberU.uCam.value.copy(s.camPos); emberU.uMouth.value.set(s.messenger.x, s.messenger.eyeY - 0.3, s.messenger.z);
          emberU.uGain.value = 1 + 0.5 * s.explosion + 0.3 * s.flameAll;

          ashU.uWindClk.value = wc; ashU.uAttrClk.value = ac; ashU.uTime.value = t; ashU.uReveal.value = rn;
          ashU.uScale.value = scale; ashU.uCam.value.copy(s.camPos); ashU.uVoice.value = s.voice; ashU.uEmph.value = s.emphasis;
          ashU.uWindNow.value = s.wind;
        }
      };
    }
  });
})();
