/*
 * sv-landscape.js — 지형 · 용암 · 균열 · 전경 바위 · 가까운 불 · 첨탑 · 먼 능선 · 세 화산과 그 사건 · 먼 폐허 요새
 *
 *   지형은 lib.terrainH 를 그대로 따르는 극좌표 격자(카메라 근처 0.15m → 지평선 10m)다. 잔 표면은 셰이더의 범프로 만든다.
 *   균열: (a) 깨어나는 자리의 붉은 균열 — 지형 셰이더의 보로노이 + 시차 깊이, (b) 균열 지점에서 번지는 균열 · (c) 발자국 균열 — 지형 위 리본 메시.
 *   화산: V1 폭발(5.35초) · V2/V3 분출 — 화구 빛, 산비탈 용암 줄기, 불덩이, 충격파, 용암탄(GPU 포물선), 분출 기둥, 연기 기둥.
 */
(function (global) {
  'use strict';
  var SV = global.Sovereign;
  if (!SV || !SV.register) return;

  SV.register('landscape', { order: 10, build: function (ctx) {
    var THREE = ctx.THREE, lib = ctx.lib, L = ctx.layout, T = ctx.times, scene = ctx.scene;
    var ss = lib.ss, clamp = lib.clamp, lerp = lib.lerp, TH = lib.terrainH, pulse = lib.pulse, fbm = lib.fbm;
    var root = new THREE.Group(); root.name = 'sv-landscape'; scene.add(root);
    var rnd = lib.rng(4242);
    var FOGU = lib.fogUniforms();
    var TAU = Math.PI * 2;
    function frac(x) { return x - Math.floor(x); }
    var CAM0 = { x: 0, z: 2.4 };                                  // 둘러보기 때의 카메라 자리 (시선 검사용)

    // ==================================================================
    // 공용 uniform (모든 바위 재질이 같은 객체를 쓴다)
    // ==================================================================
    var U = {
      uSvNoise: { value: lib.noiseTexture() },
      uSvTime: { value: 0 }, uSvRev: { value: 0 }, uSvRevFar: { value: 0 }, uSvLive: { value: 1 },
      uSvFogK: { value: 0.92 }, uSvCrackB: { value: 0 }, uSvCrackSeg: { value: new THREE.Vector4(0.15, 3.35, 0.0, -1.2) },
      uSvLavaFl: { value: 1 }, uSvWin: { value: 0 },
      uSvVA: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
      uSvStreamA: { value: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
    };

    // ------------------------------------------------------------------
    // 바위 셰이더 주입 (MeshStandardMaterial): 현무암 · 재 · 청동빛 · 열 · 균열 · 화산 줄기 · 창문
    // ------------------------------------------------------------------
    var ROCK_VS_PARS = [
      'varying vec3 vSvW; varying vec3 vSvN;',
      '#ifdef SV_HEAT', 'attribute vec2 aHeat; varying vec2 vSvHeat;', '#endif',
      '#ifdef SV_GLOW', 'attribute float aGlow; varying float vSvGlow;', '#endif',
      '#ifdef SV_VOLC', 'attribute vec4 aVolc; varying vec4 vSvVolc;', '#endif',
      '#ifdef SV_WIN', 'attribute float aWin; varying float vSvWin;', '#endif'
    ].join('\n');
    var ROCK_VS_MAIN = [
      'vec4 svWp = vec4(transformed, 1.0);',
      '#ifdef USE_INSTANCING', 'svWp = instanceMatrix * svWp;', '#endif',
      'vSvW = (modelMatrix * svWp).xyz;',
      'vSvN = normalize(inverseTransformDirection(transformedNormal, viewMatrix));',
      '#ifdef SV_HEAT', 'vSvHeat = aHeat;', '#endif',
      '#ifdef SV_GLOW', 'vSvGlow = aGlow;', '#endif',
      '#ifdef SV_VOLC', 'vSvVolc = aVolc;', '#endif',
      '#ifdef SV_WIN', 'vSvWin = aWin;', '#endif'
    ].join('\n');
    var VORO_GLSL = [
      'vec2 svVoro(vec2 p){ vec2 n = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;',
      '  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j));',
      '    vec2 o = vec2(svHash(n + g), svHash(n + g + 17.31)); vec2 r = g + o - f; float d = dot(r, r);',
      '    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; } }',
      '  return vec2(sqrt(d1), sqrt(d2)); }'
    ].join('\n');
    var ROCK_FS_PARS = [
      'uniform sampler2D uSvNoise; uniform float uSvTime, uSvRev, uSvRevFar, uSvLive, uSvFogK, uSvCrackB, uSvLavaFl, uSvWin;',
      'uniform vec4 uSvCrackSeg; uniform vec4 uSvVA[3]; uniform float uSvStreamA[15];',
      'varying vec3 vSvW; varying vec3 vSvN;',
      '#ifdef SV_HEAT', 'varying vec2 vSvHeat;', '#endif',
      '#ifdef SV_GLOW', 'varying float vSvGlow;', '#endif',
      '#ifdef SV_VOLC', 'varying vec4 vSvVolc;', '#endif',
      '#ifdef SV_WIN', 'varying float vSvWin;', '#endif',
      lib.NOISE_GLSL, lib.FOG_GLSL, VORO_GLSL,
      'vec4 svTri(vec3 p, vec3 w){ return texture2D(uSvNoise, p.zy) * w.x + texture2D(uSvNoise, p.xz) * w.y + texture2D(uSvNoise, p.xy) * w.z; }',
      'vec3 svPerturb(vec3 sp, vec3 sn, vec2 dh, float fd){ vec3 sx = dFdx(sp), sy = dFdy(sp); vec3 r1 = cross(sy, sn), r2 = cross(sn, sx);',
      '  float det = dot(sx, r1) * fd; vec3 g = sign(det) * (dh.x * r1 + dh.y * r2); return normalize(abs(det) * sn - g); }'
    ].join('\n');
    var ROCK_MAP = [
      'vec3 svP = vSvW; vec3 svNw = normalize(vSvN);',
      'float svD = length(svP - cameraPosition);',
      'vec3 svBw = pow(abs(svNw), vec3(4.0)); svBw /= (svBw.x + svBw.y + svBw.z);',
      'vec4 svA = svTri(svP * 0.031, svBw);',
      'vec4 svB = svTri(svP * 0.37, svBw);',
      'vec4 svC = svTri(svP * 2.9, svBw);',
      'float svF = texture2D(uSvNoise, svP.xz * 0.0021).a;',
      'float svMi = 1.0 - smoothstep(3.0, 18.0, svD);',
      'float svH = (svA.r - 0.5) * 0.7 + (svB.r - 0.5) * 0.11 + (svC.r - 0.5) * 0.02 * svMi;',
      '#ifdef SV_VOLC', 'svH += (texture2D(uSvNoise, svP.xz * 0.0045).r - 0.5) * 7.0 + (svTri(svP * 0.011, svBw).g - 0.5) * 3.0;', '#endif',
      'float svPl = 1.0;',
      'vec3 svE = vec3(0.0);',
      'float svRv = mix(uSvRev, uSvRevFar, smoothstep(40.0, 160.0, svD)) * uSvLive;',
      '#ifdef SV_TERRAIN',
      '{ vec2 vq = svP.xz * 0.85 + (svA.gb - 0.5) * 2.2; vec2 vr = svVoro(vq); float e = vr.y - vr.x;',      // 식은 용암 지각의 다각형 금
      '  float fw = fwidth(e);',
      '  svPl = mix(1.0, smoothstep(0.008, 0.045 + fw * 1.5, e), (1.0 - smoothstep(25.0, 60.0, svD)) * smoothstep(0.6, 0.9, svNw.y) * smoothstep(0.5, 0.72, svA.a + (svB.a - 0.5) * 0.4)); }',
      'svH -= (1.0 - svPl) * 0.05;',
      '#endif',
      'float svCav = clamp(0.5 - (svB.r - 0.5) * 2.0, 0.0, 1.0);',
      'vec3 svAlb = vec3(0.046, 0.036, 0.033) * (0.55 + 0.9 * svB.a) * (0.7 + 0.6 * svA.a) * (0.75 + 0.5 * svF);',
      'svAlb *= mix(vec3(1.0), vec3(1.3, 0.9, 0.76), smoothstep(0.5, 0.8, svA.b));',
      'float svHX = 0.0, svHY = 0.0;',
      '#ifdef SV_HEAT', 'svHX = vSvHeat.x; svHY = vSvHeat.y;', '#endif',
      'float svAsh = smoothstep(0.5, 0.92, svNw.y + (svB.g - 0.5) * 0.5) * smoothstep(0.3, 0.62, svA.g + (svC.g - 0.5) * 0.3 * svMi) * (0.55 + 0.45 * svCav);',
      'svAsh *= 1.0 - smoothstep(0.05, 0.4, svHX + svHY * 0.5);',
      'vec3 svAshC = vec3(0.135, 0.124, 0.118) * (0.75 + 0.5 * svC.b * svMi + 0.25 * (1.0 - svMi));',
      '#ifdef SV_VOLC', 'svAsh *= 0.45;', '#endif', 'svAlb = mix(svAlb, svAshC, svAsh * 0.75);',
      'float svBz = smoothstep(0.66, 0.8, svB.b) * smoothstep(0.4, 0.7, svC.a * svMi + 0.5 * (1.0 - svMi)) * (1.0 - svAsh);',
      'svAlb = mix(svAlb, vec3(0.30, 0.16, 0.075), svBz * 0.8);',
      'float svRough = mix(0.93, 0.34, svBz); svRough = mix(svRough, 1.0, svAsh);',
      'float svMetal = mix(0.02, 0.8, svBz);',
      'svAlb *= mix(0.45, 1.0, svPl);',
      'svAlb = mix(svAlb, svAlb * vec3(0.6, 0.35, 0.28), clamp(svHX * 1.5 + svHY * 0.4, 0.0, 1.0));',
      // (a) 깨어나는 자리의 균열 — 입구는 어둡고, 바닥의 뜨거운 심은 시선 방향으로 비껴 보인다 (시차 깊이)
      '#ifdef SV_TERRAIN',
      'if (uSvCrackB > 0.001) {',
      '  vec2 ca = uSvCrackSeg.xy, cb = uSvCrackSeg.zw, pa = svP.xz - ca, ba = cb - ca;',
      '  float hh = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); float dsg = length(pa - ba * hh);',
      '  float reach = 1.1 + uSvCrackB * 4.6;',
      '  float m = (1.0 - smoothstep(reach - 1.6, reach, length(pa))) * (1.0 - smoothstep(1.2, 2.9, dsg));',
      '  if (m > 0.001) {',
      '    vec3 vd = normalize(svP - cameraPosition);',
      '    vec2 off = vd.xz / max(-vd.y, 0.3) * 0.035;',
      '    vec2 wq = (vec2(svNoise(svP.xz * 0.9), svNoise(svP.xz * 0.9 + 7.7)) - 0.5) * 1.7 + (vec2(svNoise(svP.xz * 3.1 + 2.0), svNoise(svP.xz * 3.1 + 5.0)) - 0.5) * 0.35;',
      '    vec2 q = svP.xz * 2.1 + wq;',
      '    vec2 c0 = svVoro(q), c1 = svVoro(q + off * 2.1);',
      '    float e0 = c0.y - c0.x, e1 = c1.y - c1.x;',
      '    float wv = (0.03 + 0.08 * svNoise(svP.xz * 1.9 + 3.0)) * m;',
      '    float mouth = 1.0 - smoothstep(wv * 1.0, wv * 2.2 + 0.006, e0);',
      '    float core = 1.0 - smoothstep(0.0, wv * 0.6 + 0.002, e1);',
      '    vec2 c2 = svVoro(q * 2.7 + 5.0); float e2 = c2.y - c2.x;',
      '    float hair = (1.0 - smoothstep(0.0, 0.045, e2)) * smoothstep(0.45, 0.7, svNoise(svP.xz * 2.3 + 9.0)) * m;',
      '    float sel = 0.06 + 0.94 * smoothstep(0.42, 0.58, svNoise(svP.xz * 1.1 + 21.0));',
      '    float glow = core * mouth * sel + hair * 0.12;',
      '    float kB = pow(uSvCrackB, 0.3) * 0.82 *(0.82 + 0.18 * sin(uSvTime * 2.3 + svP.x * 3.0 + svP.z * 2.0)) * uSvLive;',
      '    vec3 hotC = mix(vec3(0.8, 0.045, 0.01), vec3(2.3, 0.62, 0.1), clamp(core * sel, 0.0, 1.0));',
      '    svE += hotC * glow * 1.7 * kB + vec3(0.28, 0.02, 0.005) * exp(-e0 * 8.0) * m * (0.3 + 0.7 * svC.g) * 0.4 * kB;',
      '    svAlb *= 1.0 - 0.85 * max(mouth, hair * 0.6);',
      '    svH -= max(mouth, hair * 0.5) * 0.02;',
      '  }',
      '}',
      '#endif',
      // 용암 가장자리의 열과, 아래 용암에서 비친 빛 (협곡 벽)
      '#ifdef SV_TERRAIN',
      '{ float low = smoothstep(-0.2, -1.05, svP.y) * smoothstep(9.0, 18.0, abs(svP.x)) * (1.0 - smoothstep(200.0, 320.0, svD));',
      '  if (low > 0.001) {',
      '    vec2 rq = svP.xz * 0.16 + (svA.rg - 0.5) * 0.7; vec2 rv = svVoro(rq); float re = rv.y - rv.x;',
      '    float rw = 0.03 + 0.05 * svB.g;',
      '    float riv = (1.0 - smoothstep(rw * 0.4, rw + fwidth(re), re)) * low;',
      '    float rflow = 0.6 + 0.4 * svNoise(svP.xz * 0.35 + vec2(uSvTime * 0.25, -uSvTime * 0.18));',
      '    svE += mix(vec3(1.0, 0.13, 0.015), vec3(2.3, 0.75, 0.15), smoothstep(0.4, 1.0, riv * rflow)) * riv * rflow * 1.3 * svRv;',
      '    svE += vec3(0.35, 0.05, 0.008) * exp(-re * 9.0) * low * 0.25 * svRv;',
      '    svAlb *= 1.0 - riv; svAsh *= 1.0 - low; } }',
      '#endif',
      '#ifdef SV_HEAT',
      '{ float fl = 0.85 + 0.15 * sin(uSvTime * 1.3 + svA.g * 20.0);',
      '  svE += vec3(1.6, 0.32, 0.03) * svHX * svHX * (0.1 + 1.4 * (1.0 - svPl) + 0.6 * smoothstep(0.62, 0.8, svB.g)) * svRv * fl;',
      '  svE += svAlb * vec3(1.0, 0.3, 0.05) * svHY * (0.45 + 0.55 * max(0.0, -svNw.y) + 0.35 * (1.0 - abs(svNw.y))) * 7.0 * svRv * uSvLavaFl; }',
      '#endif',
      '#ifdef SV_GLOW',
      '{ float vein = (1.0 - smoothstep(0.0, 0.02 + 0.02 * svB.r, abs(svA.g - 0.5) + (svB.g - 0.5) * 0.03)) * smoothstep(0.35, 0.6, svB.a);',
      '  svE += vec3(1.5, 0.3, 0.03) * vein * vSvGlow * svRv * (0.7 + 0.3 * sin(uSvTime * 1.7 + svA.r * 12.0));',
      '  svAlb *= 1.0 - vein * min(vSvGlow, 1.0) * 0.6; }',
      '#endif',
      '#ifdef SV_VOLC',
      '{ float th = vSvVolc.x, rho = vSvVolc.y, Rb = vSvVolc.w; int vi = int(vSvVolc.z + 0.5);',
      '  vec4 va = vi == 0 ? uSvVA[0] : (vi == 1 ? uSvVA[1] : uSvVA[2]);',
      '  float st = 0.0, sth = 0.0;',
      '  for (int k = 0; k < 5; k++) {',
      '    float fk = float(k); float a0 = uSvStreamA[vi * 5 + k];',
      '    float ac = a0 + 0.10 * sin(rho * 11.0 + fk * 2.1 + vSvVolc.z) + 0.04 * sin(rho * 29.0 + fk);',
      '    float da = abs(atan(sin(th - ac), cos(th - ac))) * rho * Rb;',
      '    float wid = (1.0 + 1.4 * fract(sin(fk * 7.13 + vSvVolc.z * 3.1) * 437.5)) * (0.5 + rho);',
      '    float len = va.y * (0.55 + 0.45 * fract(sin(fk * 3.71 + vSvVolc.z) * 917.3));',
      '    float on = (1.0 - smoothstep(len - 0.05, len, rho)) * smoothstep(0.08, 0.13, rho);',
      '    float flow = 0.5 + 0.5 * svNoise(vec2(rho * 38.0 - uSvTime * 1.1, fk * 5.0 + vSvVolc.z * 11.0));',
      '    float dw = da + (svNoise(vec2(rho * 60.0, fk)) - 0.5) * wid * 0.9;',
      '    float core = 1.0 - smoothstep(wid * 0.1, wid * 0.55, dw);',
      '    float hotc = 1.0 - smoothstep(0.0, wid * 0.18, dw);',
      '    float cr = smoothstep(0.3, 0.62, svNoise(vec2(rho * 140.0 - uSvTime * 0.9, dw * 0.6 + fk * 9.0)));',
      '    float kk = on * flow * (1.0 - 0.65 * rho / max(len, 0.01));',
      '    st += core * kk * mix(0.18, 1.0, cr); sth += hotc * kk * cr;',
      '  }',
      '  float crater = 1.0 - smoothstep(0.08, 0.125, rho);',
      '  float lake = 0.6 + 0.4 * svNoise(svP.xz * 0.15 + uSvTime * 0.2);',
      '  svE += (vec3(0.9, 0.09, 0.012) * st * 1.4 + vec3(1.6, 0.55, 0.1) * sth * 1.4 + vec3(2.2, 0.5, 0.06) * crater * va.x * lake) * uSvRevFar * uSvLive;',
      '  svE += vec3(1.0, 0.25, 0.04) * va.z * pow(max(0.0, 1.0 - rho * 1.5), 3.0) * 1.2 * uSvRevFar * uSvLive;',
      '  svAlb = mix(svAlb, svAlb * vec3(0.5, 0.3, 0.25), clamp(st, 0.0, 1.0)); }',
      '#endif',
      '#ifdef SV_WIN',
      'svE += vec3(2.4, 0.7, 0.14) * vSvWin * uSvWin * (0.55 + 0.45 * sin(uSvTime * 2.3 + svP.x * 1.7 + svP.y * 0.9));',
      'svAlb *= 1.0 - min(vSvWin, 1.0);',
      '#endif',
      'vec2 svDH = vec2(dFdx(svH), dFdy(svH));',
      'diffuseColor.rgb = svAlb * diffuse;'
    ].join('\n');
    function rockCompile(sh) {
      for (var k in U) sh.uniforms[k] = U[k];
      sh.uniforms.svFogColor = FOGU.svFogColor; sh.uniforms.svFogDensity = FOGU.svFogDensity;
      sh.uniforms.svFogHeightDensity = FOGU.svFogHeightDensity; sh.uniforms.svFogHeightFalloff = FOGU.svFogHeightFalloff;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + ROCK_VS_PARS)
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + ROCK_VS_MAIN);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + ROCK_FS_PARS)
        .replace('#include <map_fragment>', ROCK_MAP)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = svRough;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = svMetal;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = svPerturb(-vViewPosition, normal, svDH, faceDirection);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += svE;')
        .replace('#include <fog_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, svFogColor, svFogFactor(vSvW) * uSvFogK);');
    }
    function rockMat(defs, key) {
      var m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.0, fog: false });
      m.defines = defs; m.onBeforeCompile = rockCompile;
      m.customProgramCacheKey = function () { return 'svland-' + key; };
      return m;
    }
    var terrainMat = rockMat({ SV_TERRAIN: '', SV_HEAT: '' }, 'terrain');
    var stoneMat = rockMat({ SV_GLOW: '' }, 'stone');
    var farMat = rockMat({}, 'far');
    var volcMat = rockMat({ SV_VOLC: '' }, 'volc');
    var fortMat = rockMat({ SV_WIN: '' }, 'fort');

    // ==================================================================
    // 1. 용암 격자 (2m): 용암 칸 · 가장 가까운 용암까지의 거리 · 그 용암면 높이
    // ==================================================================
    var G = { x0: -231, z0: -252, n: 160, c: 3 };
    var GN = G.n + 1, gH = new Float32Array(GN * GN), gType = new Uint8Array(GN * GN), gD = new Float32Array(GN * GN), gLv = new Float32Array(GN * GN);
    (function () {
      var i, j, k;
      for (j = 0; j < GN; j++) for (i = 0; i < GN; i++) {
        k = j * GN + i;
        var x = G.x0 + i * G.c, z = G.z0 + j * G.c, h = TH(x, z), lv = lib.lavaH(x, z);
        gH[k] = h; gLv[k] = lv;
        if (h < lv) { gType[k] = lv === L.lavaY ? 1 : 2; gD[k] = 0; } else gD[k] = 1e9;
      }
      var D1 = G.c, D2 = G.c * 1.4142;
      function relax(k, kk, d) { if (gD[kk] + d < gD[k]) { gD[k] = gD[kk] + d; gLv[k] = gLv[kk]; } }
      for (j = 0; j < GN; j++) for (i = 0; i < GN; i++) {
        k = j * GN + i;
        if (i > 0) relax(k, k - 1, D1);
        if (j > 0) { relax(k, k - GN, D1); if (i > 0) relax(k, k - GN - 1, D2); if (i < GN - 1) relax(k, k - GN + 1, D2); }
      }
      for (j = GN - 1; j >= 0; j--) for (i = GN - 1; i >= 0; i--) {
        k = j * GN + i;
        if (i < GN - 1) relax(k, k + 1, D1);
        if (j < GN - 1) { relax(k, k + GN, D1); if (i < GN - 1) relax(k, k + GN + 1, D2); if (i > 0) relax(k, k + GN - 1, D2); }
      }
    })();
    var _dt = { d: 99, lv: L.lavaY };
    function sampleDT(x, z) {
      var fx = (x - G.x0) / G.c, fz = (z - G.z0) / G.c;
      if (fx < 0 || fz < 0 || fx >= G.n || fz >= G.n) { _dt.d = 99; _dt.lv = L.lavaY; return _dt; }
      var i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * GN + i;
      var a = Math.min(gD[k], 99), b = Math.min(gD[k + 1], 99), c = Math.min(gD[k + GN], 99), d = Math.min(gD[k + GN + 1], 99);
      _dt.d = lerp(lerp(a, b, u), lerp(c, d, u), v);
      _dt.lv = gLv[Math.round(fz) * GN + Math.round(fx)];
      return _dt;
    }
    // 먼 곳 지형 높이 (8m 격자, 용암탄 착지 계산용)
    var FG = { x0: -480, n: 120, c: 8 }, FGN = FG.n + 1, fgH = new Float32Array(FGN * FGN);
    (function () { for (var j = 0; j < FGN; j++) for (var i = 0; i < FGN; i++) fgH[j * FGN + i] = TH(FG.x0 + i * FG.c, FG.x0 + j * FG.c); })();
    var fgA = null;                                                   // 화산을 포함한 먼 지면 (용암탄 착지용, 아래에서 채운다)
    function farTH(x, z) {
      var fx = clamp((x - FG.x0) / FG.c, 0, FG.n - 0.001), fz = clamp((z - FG.x0) / FG.c, 0, FG.n - 0.001);
      var i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * FGN + i;
      var A = fgA || fgH;
      return lerp(lerp(A[k], A[k + 1], u), lerp(A[k + FGN], A[k + FGN + 1], u), v);
    }

    // ==================================================================
    // 2. 지형 — 극좌표 격자 (중심 0,-1)
    // ==================================================================
    var terrain = (function () {
      var CX = 0, CZ = -1, SEG = 440, dth = TAU / SEG, radii = [0], r = 0;
      while (r < 760) { r += r < 160 ? Math.max(0.15, r * dth * 1.4) : r * dth * 2.0; radii.push(Math.min(r, 760)); }
      var NR = radii.length, NC = SEG + 1, n = NR * NC;
      var pos = new Float32Array(n * 3), heat = new Float32Array(n * 2), cs = [], sn = [];
      for (var j = 0; j < NC; j++) { cs.push(Math.cos(j * dth)); sn.push(Math.sin(j * dth)); }
      var k = 0;
      for (var i = 0; i < NR; i++) {
        var rr = radii[i];
        for (j = 0; j < NC; j++, k++) {
          var x = CX + cs[j] * rr, z = CZ + sn[j] * rr, h;
          if (j === SEG) { pos[k * 3] = pos[(k - SEG) * 3]; pos[k * 3 + 1] = pos[(k - SEG) * 3 + 1]; pos[k * 3 + 2] = pos[(k - SEG) * 3 + 2]; heat[k * 2] = heat[(k - SEG) * 2]; heat[k * 2 + 1] = heat[(k - SEG) * 2 + 1]; continue; }
          h = TH(x, z);
          pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
          if (rr < 330) {
            var dt = sampleDT(x, z), above = Math.max(0, h - dt.lv);
            heat[k * 2] = Math.exp(-dt.d / 1.7) * Math.exp(-above / 0.9);
            heat[k * 2 + 1] = Math.exp(-dt.d / 6.0) * Math.exp(-above / 4.5);
          }
        }
      }
      var idx = new Uint32Array((NR - 1) * SEG * 6), q = 0;
      for (i = 0; i < NR - 1; i++) for (j = 0; j < SEG; j++) {
        var a = i * NC + j, b = a + 1, c = a + NC, d = c + 1;
        idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = b; idx[q++] = d; idx[q++] = c;
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aHeat', new THREE.BufferAttribute(heat, 2));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeVertexNormals();
      var nr = geo.attributes.normal;                                   // 0/2π 이음매의 법선을 맞춘다
      for (i = 0; i < NR; i++) {
        var p0 = i * NC, p1 = p0 + SEG;
        var nx = nr.getX(p0) + nr.getX(p1), ny = nr.getY(p0) + nr.getY(p1), nz = nr.getZ(p0) + nr.getZ(p1), l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nr.setXYZ(p0, nx / l, ny / l, nz / l); nr.setXYZ(p1, nx / l, ny / l, nz / l);
      }
      var m = new THREE.Mesh(geo, terrainMat);
      m.receiveShadow = true; m.frustumCulled = false; m.name = 'terrain';
      root.add(m);
      return m;
    })();

    // ==================================================================
    // 3. 용암 — 평지 웅덩이(격자) + 협곡의 흐르는 용암(띠)
    // ==================================================================
    var LAVA_FS = [
      'uniform float uSvTime, uSvRev, uSvRevFar, uSvLive, uSvFogK; varying vec3 vW; varying vec3 vF;',
      lib.NOISE_GLSL, lib.FOG_GLSL, VORO_GLSL,
      'void main(){',
      '#ifdef POOL',
      '  if (vF.z < 0.5) discard;',
      '  vec2 p = vW.xz * 0.26 + vec2(uSvTime * 0.018, uSvTime * 0.011);',
      '  float shallow = smoothstep(0.9, 0.05, vF.x);',
      '#else',
      '  float ac = clamp(abs(vF.y) / 5.5, 0.0, 1.0);',
      '  vec2 p = vec2(vF.x * 0.3 - uSvTime * (0.16 + 0.22 * (1.0 - ac * ac)), vF.y * 0.42);',
      '  float shallow = smoothstep(0.75, 1.0, ac) * 0.6;',
      '#endif',
      '  vec2 wp = p + (vec2(svFbm(p * 0.35 + uSvTime * 0.04), svFbm(p * 0.35 + 5.2 - uSvTime * 0.03)) - 0.5) * 1.7;',
      '  vec2 v = svVoro(wp); float e = v.y - v.x;',
      '  float seam = 1.0 - smoothstep(0.0, 0.13 + fwidth(e) * 1.5, e);',
      '  float hotN = svFbm(wp * 0.6 + 3.0 - uSvTime * 0.05);',
      '  float crust = smoothstep(0.36, 0.62, hotN + shallow * 0.35);',
      '  vec3 crustC = vec3(0.032, 0.009, 0.006) * (0.55 + 0.9 * svNoise(wp * 3.1)) + vec3(0.25, 0.035, 0.006) * (1.0 - crust) * 0.6;',
      '  vec3 hotC = mix(vec3(1.2, 0.19, 0.02), vec3(2.7, 1.0, 0.24), smoothstep(0.35, 0.95, seam * (1.0 - crust * 0.6)));',
      '  float molten = max(seam * (1.0 - 0.45 * crust), (1.0 - crust) * 0.62);',
      '  vec3 col = mix(crustC, hotC, molten);',
      '  col *= 0.82 + 0.28 * sin(uSvTime * 0.9 + hotN * 14.0);',
      '  float dist = length(vW - cameraPosition);',
      '  col *= mix(uSvRev, uSvRevFar, smoothstep(40.0, 160.0, dist)) * uSvLive;',
      '  gl_FragColor = vec4(mix(col, svFogColor, svFogFactor(vW) * uSvFogK), 1.0);',
      '}'
    ].join('\n');
    var LAVA_VS = 'attribute vec3 aFlow; varying vec3 vW; varying vec3 vF; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vF = aFlow; gl_Position = projectionMatrix * viewMatrix * w; }';
    function lavaMat(pool) {
      return new THREE.ShaderMaterial({ uniforms: Object.assign({ uSvTime: U.uSvTime, uSvRev: U.uSvRev, uSvRevFar: U.uSvRevFar, uSvLive: U.uSvLive, uSvFogK: U.uSvFogK }, FOGU),
        vertexShader: LAVA_VS, fragmentShader: LAVA_FS, defines: pool ? { POOL: '' } : {} });
    }
    (function () {                                                    // 평지 웅덩이
      var map = new Int32Array(GN * GN).fill(-1), pos = [], fl = [], idx = [];
      function vid(i, j) {
        var k = j * GN + i;
        if (map[k] < 0) { map[k] = pos.length / 3; pos.push(G.x0 + i * G.c, L.lavaY, G.z0 + j * G.c); fl.push(L.lavaY - gH[k], 0, gType[k] === 2 ? 0 : 1); }
        return map[k];
      }
      for (var j = 0; j < G.n; j++) for (var i = 0; i < G.n; i++) {
        var k = j * GN + i;
        if (gType[k] === 1 || gType[k + 1] === 1 || gType[k + GN] === 1 || gType[k + GN + 1] === 1) {
          var a = vid(i, j), b = vid(i + 1, j), c = vid(i, j + 1), d = vid(i + 1, j + 1);
          idx.push(a, c, b, b, c, d);
        }
      }
      if (!idx.length) return;
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aFlow', new THREE.Float32BufferAttribute(fl, 3));
      g.setIndex(idx);
      var m = new THREE.Mesh(g, lavaMat(true)); m.renderOrder = 1; m.name = 'lava-pools';
      root.add(m);
    })();
    (function () {                                                    // 협곡 용암 (흐름 방향 좌표)
      var pos = [], fl = [], idx = [];
      L.ravines.forEach(function (R, ri) {
        var P = R.pts, hw = R.width * 0.78, NA = 7, pts = [], s = 0;
        for (var i = 0; i < P.length - 1; i++) {
          var ax = P[i][0], az = P[i][1], bx = P[i + 1][0], bz = P[i + 1][1], len = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
          var n = Math.ceil(len / 1.5);
          for (var k = (i === 0 ? 0 : 1); k <= n; k++) { var u = k / n; pts.push([ax + (bx - ax) * u, az + (bz - az) * u, s + len * u]); }
          s += len;
        }
        var base = pos.length / 3;
        for (i = 0; i < pts.length; i++) {
          var p = pts[i], pa = pts[Math.max(0, i - 1)], pb = pts[Math.min(pts.length - 1, i + 1)];
          var tx = pb[0] - pa[0], tz = pb[1] - pa[1], tl = Math.sqrt(tx * tx + tz * tz) || 1; tx /= tl; tz /= tl;
          var y = R.lava, along = p[2];
          if (ri === 1) { along = -p[2]; y = lerp(L.ravines[0].lava + 0.04, R.lava, ss(0, 7, p[2])); }   // 두 번째 협곡은 합류점으로 흘러내린다
          for (var a = 0; a < NA; a++) {
            var o = (a / (NA - 1) * 2 - 1) * hw;
            pos.push(p[0] + tz * o, y, p[1] - tx * o); fl.push(along, o, 0);
          }
          if (i > 0) for (a = 0; a < NA - 1; a++) {
            var q0 = base + (i - 1) * NA + a, q1 = q0 + NA;
            idx.push(q0, q1, q0 + 1, q0 + 1, q1, q1 + 1);
          }
        }
      });
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aFlow', new THREE.Float32BufferAttribute(fl, 3));
      g.setIndex(idx);
      var m = new THREE.Mesh(g, lavaMat(false)); m.renderOrder = 1; m.name = 'lava-ravines';
      m.material.side = THREE.DoubleSide;
      root.add(m);
    })();
    (function () {                                                    // 협곡에서 솟는 빛: 가장자리 높이의 얇은 빛 띠 (멀리서도 협곡의 길이 읽힌다)
      var pos = [], fl = [], idx = [];
      L.ravines.forEach(function (R) {
        var P = R.pts, hw = R.width * 0.85, s = 0;
        for (var i = 0; i < P.length - 1; i++) {
          var ax = P[i][0], az = P[i][1], bx = P[i + 1][0], bz = P[i + 1][1], len = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
          var n = Math.ceil(len / 2.5), tx = (bx - ax) / len, tz = (bz - az) / len;
          for (var k = 0; k <= n; k++) {
            var u = k / n, x = ax + (bx - ax) * u, z = az + (bz - az) * u;
            var y = Math.max(TH(x + tz * hw, z - tx * hw), TH(x - tz * hw, z + tx * hw)) + 0.6;
            var base = pos.length / 3;
            for (var a = -1; a <= 1; a++) { pos.push(x + tz * hw * a * 1.2, y, z - tx * hw * a * 1.2); fl.push(s + len * u, a, 0); }
            if (k > 0) { var q = base - 3; idx.push(q, q + 3, q + 1, q + 1, q + 3, q + 4, q + 1, q + 4, q + 2, q + 2, q + 4, q + 5); }
          }
          s += len;
        }
      });
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aFlow', new THREE.Float32BufferAttribute(fl, 3));
      g.setIndex(idx);
      var mat = new THREE.ShaderMaterial({
        uniforms: Object.assign({ uSvTime: U.uSvTime, uSvRev: U.uSvRev, uSvRevFar: U.uSvRevFar, uSvLive: U.uSvLive }, FOGU),
        vertexShader: LAVA_VS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        fragmentShader: ['uniform float uSvTime, uSvRev, uSvRevFar, uSvLive; varying vec3 vW; varying vec3 vF;', lib.NOISE_GLSL, lib.FOG_GLSL,
          'void main(){ float a = 1.0 - abs(vF.y); a = a * a * (3.0 - 2.0 * a);',
          '  float n = 0.55 + 0.45 * svNoise(vec2(vF.x * 0.12 - uSvTime * 0.3, vF.y * 2.0));',
          '  float dist = length(vW - cameraPosition);',
          '  float rv = mix(uSvRev, uSvRevFar, smoothstep(40.0, 160.0, dist)) * uSvLive;',
          '  vec3 c = vec3(0.55, 0.075, 0.012) * a * n * 0.55 * rv * smoothstep(6.0, 25.0, dist);',
          '  gl_FragColor = vec4(c * (1.0 - svFogFactor(vW) * 0.7), 1.0); }'].join('\n')
      });
      var m = new THREE.Mesh(g, mat); m.renderOrder = 2; m.name = 'ravine-glow';
      root.add(m);
    })();

    // ==================================================================
    // 4. 화산 (높이 함수는 지오메트리 · 배치 · 용암탄 착지가 함께 쓴다)
    // ==================================================================
    var VOL = ['V1', 'V2', 'V3'].map(function (k, i) {
      var v = L.volcanoes[k], camA = Math.atan2(-v.z, -v.x), streams = [];
      for (var s = 0; s < 5; s++) { streams.push(camA + (s - 2) * 0.4 + (rnd() - 0.5) * 0.18); U.uSvStreamA.value[i * 5 + s] = streams[s]; }
      return { k: k, i: i, x: v.x, z: v.z, H: v.height, Rb: v.height * 1.55, rc: 0.11, streams: streams, seed: 11 + i * 7 };
    });
    var _vo = { rho: 0, th: 0 };
    function volcProf(V, x, z, o) {
      var dx = x - V.x, dz = z - V.z, rho = Math.sqrt(dx * dx + dz * dz) / V.Rb, th = Math.atan2(dz, dx);
      if (o) { o.rho = rho; o.th = th; }
      if (rho > 1.12) return -50;
      var c = Math.cos(th), sn = Math.sin(th);
      var rim = 1 + 0.07 * (fbm(c * 2.2 + V.seed, sn * 2.2, 3) - 0.5) * 2, prof;
      if (rho >= V.rc) prof = Math.pow(Math.max(0, 1 - rho) / (1 - V.rc), 1.7) * rim;
      else { var q = rho / V.rc; prof = rim - 0.15 * (1 - q * q); }
      var rid = fbm(c * 4.0 + V.seed * 2, sn * 4.0 + rho * 3.0, 4) - 0.5;
      var gul = fbm(c * 14 + V.seed, sn * 14 + rho * 9, 3) - 0.5;
      var gul2 = fbm(c * 34 + V.seed * 3, sn * 34 + rho * 20, 2) - 0.5;
      var ero = (rid * 0.13 + gul * 0.07 + gul2 * 0.03) * Math.sin(Math.min(rho, 1) * Math.PI);
      var ch = 0;
      for (var s = 0; s < 5; s++) {
        var ac = V.streams[s] + 0.10 * Math.sin(rho * 11 + s * 2.1 + V.i) + 0.04 * Math.sin(rho * 29 + s);
        var da = Math.abs(Math.atan2(Math.sin(th - ac), Math.cos(th - ac))) * rho * V.Rb;
        var wid = (1.6 + 2.2 * frac(Math.sin(s * 7.13 + V.i * 3.1) * 437.5)) * (0.5 + rho) * 1.8;
        ch = Math.max(ch, Math.exp(-(da / wid) * (da / wid)) * ss(0.1, 0.2, rho));
      }
      return V.H * (prof + ero) - ch * 2.2 * (0.5 + rho);
    }
    function volcY(V, x, z, th0) { var p = volcProf(V, x, z, _vo); return (th0 !== undefined ? th0 : TH(x, z)) + p - 2.0 * ss(0.9, 1.08, _vo.rho); }
    function volcAt(x, z, far) {                                      // 모든 화산을 포함한 지면 높이
      var h = far ? farTH(x, z) : TH(x, z), best = h;
      for (var i = 0; i < 3; i++) {
        var V = VOL[i], dx = x - V.x, dz = z - V.z;
        if (dx * dx + dz * dz < V.Rb * V.Rb * 1.2) best = Math.max(best, volcY(V, x, z, h));
      }
      return best;
    }
    (function () {
      var geos = [];
      VOL.forEach(function (V) {
        var SEG = 128, rings = [0, 0.025, 0.05, 0.075, 0.095, 0.105, 0.112, 0.12, 0.135], r = 0.135;
        while (r < 1.08) { r = Math.min(1.08, r * 1.075 + 0.006); rings.push(r); }
        var NC = SEG + 1, pos = [], vol = [], idx = [];
        for (var i = 0; i < rings.length; i++) for (var j = 0; j < NC; j++) {
          var th = (j % SEG) / SEG * TAU, rr = rings[i] * V.Rb, x = V.x + Math.cos(th) * rr, z = V.z + Math.sin(th) * rr;
          pos.push(x, volcY(V, x, z), z); vol.push(Math.atan2(Math.sin(th), Math.cos(th)), rings[i], V.i, V.Rb);
        }
        for (i = 0; i < rings.length - 1; i++) for (j = 0; j < SEG; j++) {
          var a = i * NC + j, b = a + 1, c = a + NC, d = c + 1;
          idx.push(a, b, c, b, d, c);
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('aVolc', new THREE.Float32BufferAttribute(vol, 4));
        g.setIndex(idx); g.computeVertexNormals();
        V.rimY = volcY(V, V.x + V.Rb * V.rc, V.z);
        V.top = new THREE.Vector3(V.x, V.rimY, V.z);
        geos.push(g);
      });
      var m = new THREE.Mesh(lib.merge(geos), volcMat); m.name = 'volcanoes';
      root.add(m);
    })();

    // ==================================================================
    // 5. 먼 능선 세 겹 (첫 겹이 요새 자리를 지난다)
    // ==================================================================
    var FORTS = L.fortresses.map(function (f) { return { x: f[0], z: f[1], r: Math.sqrt(f[0] * f[0] + f[1] * f[1]), a: Math.atan2(f[1], f[0]) }; });
    var RINGS = [
      { R0: 365, amp: 40, Amin: 26, Amax: 70, Wf: 48, Wb: 75, seed: 3, fort: true },
      { R0: 515, amp: 45, Amin: 50, Amax: 125, Wf: 70, Wb: 95, seed: 9 },
      { R0: 655, amp: 25, Amin: 80, Amax: 175, Wf: 90, Wb: 110, seed: 17 }
    ];
    function ringAt(K, th) {
      var c = Math.cos(th), s = Math.sin(th);
      var R = K.R0 + K.amp * (fbm(c * 1.6 + K.seed, s * 1.6 - K.seed, 3) - 0.5) * 2;
      var A = K.Amin + (K.Amax - K.Amin) * Math.pow(clamp(fbm(c * 2.4 + K.seed * 3, s * 2.4 + 1.7, 4) * 1.3 - 0.15, 0, 1), 1.3);
      var jag = fbm(c * 38 + K.seed, s * 38 - K.seed, 3) - 0.5, w = 0;
      if (K.fort) FORTS.forEach(function (F) {
        var d = Math.atan2(Math.sin(th - F.a), Math.cos(th - F.a)), k = Math.exp(-(d / 0.09) * (d / 0.09));
        R = lerp(R, F.r, k); A = lerp(A, 46, k); w = Math.max(w, k);
      });
      return { R: R, A: A, jag: jag * (1 - w * 0.85) };
    }
    function volcSupp(x, z) {
      var k = 1;
      VOL.forEach(function (V) { var dx = x - V.x, dz = z - V.z; k *= ss(0.75, 1.1, Math.sqrt(dx * dx + dz * dz) / V.Rb); });
      return k;
    }
    function ringProf(K, d) { var W = d < 0 ? K.Wf : K.Wb; return Math.exp(-(d / W) * (d / W)); }
    function ridgeY(K, x, z, base) {
      var r = Math.sqrt(x * x + z * z), th = Math.atan2(z, x), q = ringAt(K, th), f = ringProf(K, r - q.R);
      return base - 3 + q.A * volcSupp(x, z) * (f + 0.24 * q.jag * f * f * f);
    }
    function groundAll(x, z) {                                        // 화산과 능선까지 포함한 지면
      var h = volcAt(x, z), b = TH(x, z);
      for (var i = 0; i < RINGS.length; i++) h = Math.max(h, ridgeY(RINGS[i], x, z, b));
      return h;
    }
    (function () {
      var geos = [], SEG = 540, ROWS = [-150, -80, -42, -18, -6, 0, 10, 35, 90];
      RINGS.forEach(function (K) {
        var NC = SEG + 1, pos = [], idx = [];
        for (var i = 0; i < ROWS.length; i++) for (var j = 0; j < NC; j++) {
          var th = (j % SEG) / SEG * TAU, q = ringAt(K, th), rr = q.R + ROWS[i], x = Math.cos(th) * rr, z = Math.sin(th) * rr;
          pos.push(x, ridgeY(K, x, z, TH(x, z)), z);
        }
        for (i = 0; i < ROWS.length - 1; i++) for (j = 0; j < SEG; j++) {
          var a = i * NC + j, b = a + 1, c = a + NC, d = c + 1;
          idx.push(a, b, c, b, d, c);
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(idx); g.computeVertexNormals();
        geos.push(g);
      });
      var m = new THREE.Mesh(lib.merge(geos), farMat); m.name = 'ridges'; m.frustumCulled = false;
      root.add(m);
    })();

    // ==================================================================
    // 6. 배치 규칙 (길목 · 균열 반경 · 팔/성채로의 시선)
    // ==================================================================
    var ARM = L.arm, CIT = L.citadel, RUP = L.rupture;
    function yawOf(x, z) { return Math.atan2(-(x - CAM0.x), -(z - CAM0.z)); }
    function nearOK(x, z, h, rad) {                                   // 가까운 물체의 자리
      if (Math.abs(x) < 3.5 + rad && z > L.corridor.z1 - rad && z < L.corridor.z0 + rad && h > 0.4) return false;
      var dr = Math.sqrt((x - RUP.x) * (x - RUP.x) + (z - RUP.z) * (z - RUP.z));
      if (dr < 9 + rad) return false;
      if (h > 0.6) {
        if (lib.segDist(x, z, CAM0.x, CAM0.z, ARM.x + 3, ARM.z + 2) < 3.2 + rad) return false;
        if (lib.segDist(x, z, CAM0.x, CAM0.z, CAM0.x + (CIT.x - CAM0.x) * 0.8, CAM0.z + (CIT.z - CAM0.z) * 0.8) < 3.5 + rad) return false;
        if (lib.segDist(x, z, ARM.x, ARM.z, ARM.x, ARM.z) < 6 + rad) return false;
      }
      var rv = lib.ravineAt(x, z);
      if (rv.ravine && rv.d < rv.ravine.width * 0.8 + rad) return false;
      return TH(x, z) > lib.lavaH(x, z) + 0.35;
    }
    function farOK(x, z, rad) {                                       // 첨탑 (40~220m)
      var r = Math.sqrt(x * x + z * z), yw = yawOf(x, z);
      if (r < 40 || r > 225) return false;
      if (Math.abs(yw) < 0.34 && r < 110) return false;              // 인장 · 균열 뒤 배경
      var ya = yawOf(ARM.x, ARM.z), yc = yawOf(CIT.x, CIT.z), y1 = yawOf(VOL[0].x, VOL[0].z), y3 = yawOf(VOL[2].x, VOL[2].z);
      var m = rad / Math.max(r, 1);
      if (Math.abs(yw - ya) < 0.17 + m) return false;
      if (Math.abs(yw - yc) < 0.5 + m && r < 200) return false;
      if (Math.abs(yw - y1) < 0.1 + m) return false;
      if (Math.abs(yw - y3) < 0.1 + m) return false;
      var rv = lib.ravineAt(x, z);
      if (rv.ravine && rv.d < rv.ravine.width + rad) return false;
      return TH(x, z) > lib.lavaH(x, z) + 0.5;
    }

    // ==================================================================
    // 7. 뒤틀린 바위 첨탑
    // ==================================================================
    var spireTops = [];
    (function () {
      var geos = [], count = 0, tries = 0;
      function spire(cx, cz, Hh, rb, seed, glow) {
        var g = new THREE.CylinderGeometry(1, 1, 1, 14, 30, true), p = g.attributes.position, gl = new Float32Array(p.count);
        var rr = lib.rng(seed), twist = (rr() - 0.5) * 2.4, la = rr() * TAU, lean = (rr() - 0.3) * 0.22, hook = (rr() - 0.5) * 0.25;
        var base = TH(cx, cz) - 3, sd = seed * 0.37;
        for (var i = 0; i < p.count; i++) {
          var y01 = p.getY(i) + 0.5, ang = Math.atan2(p.getZ(i), p.getX(i));
          var prof = Math.pow(1 - y01, 0.78) * (0.9 + 0.18 * Math.sin(y01 * 7 + sd)) + 0.02;
          prof *= 1 + 0.7 * Math.pow(1 - y01, 6);
          var ca = Math.cos(ang), sa = Math.sin(ang);
          prof *= 0.68 + 0.62 * fbm(ca * 1.8 + sd, y01 * 6 + sa * 1.8, 3);
          prof *= 1 - 0.08 * Math.abs(Math.sin(ang * 4 + y01 * 3 + sd));
          prof *= 1 - 0.1 * ss(0.75, 0.95, frac(y01 * 5 + sd));       // 층층이 깨진 턱
          var a2 = ang + twist * y01, bend = lean * y01 * y01 * Hh + hook * Math.pow(y01, 4) * Hh;
          p.setXYZ(i, cx + Math.cos(a2) * prof * rb + Math.cos(la) * bend, base + y01 * Hh, cz + Math.sin(a2) * prof * rb + Math.sin(la) * bend);
          gl[i] = glow * ss(0.1, 0.0, y01 - 0.15) * 0.0 + glow * (0.4 + 0.6 * (1 - y01));
        }
        g.deleteAttribute('uv'); g.deleteAttribute('normal');
        g.setAttribute('aGlow', new THREE.BufferAttribute(gl, 1));
        g.computeVertexNormals();
        geos.push(g);
        spireTops.push([cx, base + Hh, cz]);
      }
      while (count < 30 && tries < 600) {
        tries++;
        var a = rnd() * TAU, r = 42 + Math.pow(rnd(), 0.8) * 180, x = Math.cos(a) * r, z = Math.sin(a) * r;
        var Hh = (18 + 72 * Math.pow(r / 220, 0.8)) * (0.6 + 0.5 * rnd()), rb = Hh * (0.09 + 0.07 * rnd());
        if (!farOK(x, z, rb * 1.6)) continue;
        spire(x, z, Hh, rb, 100 + count * 7, 0);
        count++;
        var sat = Math.floor(rnd() * 3);                                // 곁가지 송곳니
        for (var k = 0; k < sat; k++) {
          var ox = x + (rnd() - 0.5) * rb * 5, oz = z + (rnd() - 0.5) * rb * 5, h2 = Hh * (0.3 + 0.4 * rnd());
          if (farOK(ox, oz, rb)) spire(ox, oz, h2, rb * (0.45 + 0.3 * rnd()), 900 + count * 13 + k, 0);
        }
      }
      var m = new THREE.Mesh(lib.merge(geos), stoneMat); m.name = 'spires';
      root.add(m);
    })();

    // ==================================================================
    // 8. 폐허 요새 (능선 위, 짙은 안개)
    // ==================================================================
    (function () {
      var geos = [];
      function finish(g, win) {
        if (g.attributes.uv) g.deleteAttribute('uv');
        var a = new Float32Array(g.attributes.position.count); if (win) a.fill(win);
        g.setAttribute('aWin', new THREE.BufferAttribute(a, 1));
        geos.push(g);
      }
      function broken(g, top, jag, sx) {                              // 꼭대기를 위치 함수로 깨뜨린다 (면끼리 틈이 없게)
        var p = g.attributes.position;
        for (var i = 0; i < p.count; i++) if (p.getY(i) > top - 0.01) {
          var h = lib.hash2(Math.round(p.getX(i) * 10) * 0.37 + sx, Math.round(p.getZ(i) * 10) * 0.61);
          p.setY(i, p.getY(i) - jag * h * h);
        }
        g.computeVertexNormals();
      }
      FORTS.forEach(function (F, fi) {
        var rr = lib.rng(500 + fi * 31), by = groundAll(F.x, F.z), face = Math.atan2(-F.z, -F.x);
        var NW = 7, Rw = 20 + rr() * 9, corners = [];
        for (var i = 0; i < NW; i++) { var a = face + i / NW * TAU + (rr() - 0.5) * 0.3; corners.push([F.x + Math.cos(a) * Rw * (0.8 + rr() * 0.35), F.z + Math.sin(a) * Rw * (0.8 + rr() * 0.35)]); }
        for (i = 0; i < NW; i++) {
          if (rr() < 0.22) continue;                                    // 무너진 구간
          var A = corners[i], B = corners[(i + 1) % NW], dx = B[0] - A[0], dz = B[1] - A[1], len = Math.sqrt(dx * dx + dz * dz);
          var piece = rr() < 0.4 ? 0.45 + rr() * 0.3 : 1, wh = 7 + rr() * 6;
          var g = new THREE.BoxGeometry(len * piece, wh + 10, 2.6, Math.ceil(len * piece / 2.5), 1, 1);
          broken(g, (wh + 10) / 2, 5, fi * 7 + i);
          g.rotateY(-Math.atan2(dz, dx));
          var mx = A[0] + dx * (piece < 1 ? 0.3 : 0.5), mz = A[1] + dz * (piece < 1 ? 0.3 : 0.5);
          g.translate(mx, groundAll(mx, mz) + (wh + 10) / 2 - 10, mz);
          finish(g, 0);
        }
        for (i = 0; i < NW; i += 1) {
          if (rr() < 0.35) continue;
          var C = corners[i], tr = 3 + rr() * 2.5, th = 20 + rr() * 26, ty = groundAll(C[0], C[1]) - 6;
          var tg = new THREE.CylinderGeometry(tr * 0.82, tr, th + 6, 8, 3, false);
          broken(tg, (th + 6) / 2, 6 + rr() * 8, fi * 13 + i);
          var lean = (rr() - 0.5) * 0.12; tg.rotateZ(lean);
          tg.translate(C[0], ty + (th + 6) / 2, C[1]);
          finish(tg, 0);
          var nwin = 2 + Math.floor(rr() * 4);
          for (var k = 0; k < nwin; k++) {
            if (rr() < 0.3) continue;
            var wa = face + (rr() - 0.5) * 1.4, wy = ty + 10 + rr() * (th - 6);
            var wg = new THREE.PlaneGeometry(1.1, 2.0);
            wg.rotateY(Math.PI / 2 - wa); wg.translate(C[0] + Math.cos(wa) * (tr * 0.9 + 0.1), wy, C[1] + Math.sin(wa) * (tr * 0.9 + 0.1));
            finish(wg, 0.4 + rr() * 0.8);
          }
        }
        // 성채 본관 + 꺾인 첨탑
        var kh = 26 + rr() * 16, kg = new THREE.BoxGeometry(13, kh + 8, 10, 3, 2, 3);
        broken(kg, (kh + 8) / 2, 10, fi * 3.3);
        kg.rotateY(face + 0.4); kg.translate(F.x, by - 8 + (kh + 8) / 2, F.z);
        finish(kg, 0);
        var sp = new THREE.ConeGeometry(3.2, 26 + rr() * 14, 6, 2); sp.rotateZ(0.18 * (rr() - 0.5)); sp.translate(F.x + 2, by + kh + 8, F.z - 1);
        finish(sp, 0);
        for (k = 0; k < 4; k++) {
          var ka = face + (k - 1.5) * 0.35, kw = new THREE.PlaneGeometry(1.2, 2.2);
          kw.rotateY(Math.PI / 2 - ka); kw.translate(F.x + Math.cos(ka) * 6.6, by + 6 + k * 5.5 + rr() * 3, F.z + Math.sin(ka) * 6.6);
          finish(kw, rr() < 0.5 ? 0.9 : 0.35);
        }
        // 기반 바위 둔덕
        var mg = new THREE.CylinderGeometry(Rw * 0.9, Rw * 1.7, 22, 18, 3, true);
        var mp = mg.attributes.position;
        for (i = 0; i < mp.count; i++) { var n = fbm(mp.getX(i) * 0.08 + fi, mp.getZ(i) * 0.08 + mp.getY(i) * 0.05, 3); mp.setXYZ(i, mp.getX(i) * (0.75 + n * 0.5), mp.getY(i), mp.getZ(i) * (0.75 + n * 0.5)); }
        mg.computeVertexNormals(); mg.translate(F.x, by - 11 + 2, F.z);
        finish(mg, 0);
      });
      var m = new THREE.Mesh(lib.merge(geos), fortMat); m.name = 'fortresses';
      root.add(m);
    })();

    // ==================================================================
    // 9. 전경 바위 · 불타는 바위 무더기 · 잔돌 (인스턴스)
    // ==================================================================
    function chunkGeo(detail, seed, sx, sy, sz, shard) {
      var r = lib.rng(seed), g = new THREE.IcosahedronGeometry(1, detail);
      g.deleteAttribute('normal'); g.deleteAttribute('uv');
      g = THREE.BufferGeometryUtils.mergeVertices(g, 1e-4);
      var planes = [], np = 9 + Math.floor(r() * 5), i, k, v = new THREE.Vector3(), p = g.attributes.position;
      for (i = 0; i < np; i++) { var a = r() * TAU, b = Math.acos(2 * r() - 1); planes.push([Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a), 0.6 + r() * 0.4]); }
      for (i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).normalize();
        var rad = 1.25;
        for (k = 0; k < np; k++) { var d = v.x * planes[k][0] + v.y * planes[k][1] + v.z * planes[k][2]; if (d > 0.05) rad = Math.min(rad, planes[k][3] / d); }
        rad *= 0.93 + 0.14 * fbm(v.x * 2.5 + seed, v.y * 2.5 + v.z * 2.5, 3);
        var y = v.y * rad * sy, tp = shard ? 1 - 0.45 * clamp((y / sy + 0.3) / 1.3, 0, 1) : 1;
        p.setXYZ(i, v.x * rad * sx * tp, y, v.z * rad * sz * tp);
      }
      g.computeVertexNormals();
      return g;
    }
    var near = {
      A: { geo: chunkGeo(5, 11, 1, 0.62, 0.9), list: [] }, B: { geo: chunkGeo(2, 23, 1, 0.55, 0.85), list: [] },
      C: { geo: chunkGeo(2, 37, 0.9, 1.45, 0.8, true), list: [] }, D: { geo: chunkGeo(1, 41, 1, 0.5, 0.8), list: [] }
    };
    function place(kind, x, z, s, sy, glow, sink) {
      near[kind].list.push({ x: x, z: z, s: s, sy: sy, ry: rnd() * TAU, tx: (rnd() - 0.5) * 0.25, tz: (rnd() - 0.5) * 0.25, glow: glow || 0, sink: sink === undefined ? 0.3 : sink });
    }
    var fireSpots = [];
    (function () {
      var i, x, z, s, tries;
      // 불타는 바위 무더기 (+ 불)
      [[-7.5, -14], [11, -16], [-15, -29], [17, -30], [7.5, 4.5], [-13, -2.5], [22, -8]].forEach(function (c, ci) {
        var n = 3 + Math.floor(rnd() * 3), top = 0;
        for (var k = 0; k < n; k++) {
          x = c[0] + (rnd() - 0.5) * 3.2; z = c[1] + (rnd() - 0.5) * 3.2; s = 0.9 + rnd() * 1.1; var sy = s * (0.7 + rnd() * 0.9);
          if (!nearOK(x, z, sy * 2.4, s)) continue;
          place('C', x, z, s, sy, 0.5 + rnd() * 0.6, 0.6);
          if (sy * 2.2 > top) top = sy * 2.2;
          if (k < 2) fireSpots.push({ x: x + (rnd() - 0.5) * 0.6, z: z + (rnd() - 0.5) * 0.6, w: 1.1 + rnd() * 0.9, h: 1.8 + rnd() * 1.4, y: TH(x, z) + sy * (1.2 + rnd() * 0.6), g: 'near' });
        }
        for (k = 0; k < 5; k++) { x = c[0] + (rnd() - 0.5) * 6; z = c[1] + (rnd() - 0.5) * 6; s = 0.3 + rnd() * 0.5; if (nearOK(x, z, s * 0.7, s)) place('B', x, z, s, s, rnd() < 0.4 ? 0.4 : 0); }
      });
      // 큰 바위
      for (i = 0, tries = 0; i < 24 && tries < 500; tries++) {
        var a = rnd() * TAU, r = 9 + rnd() * 45; x = Math.cos(a) * r; z = Math.sin(a) * r - 8; s = 1.3 + rnd() * 2.8;
        if (!nearOK(x, z, s * 0.75, s)) continue;
        place('A', x, z, s, s, rnd() < 0.15 ? 0.5 : 0, 0.35); i++;
      }
      // 중간 바위
      for (i = 0, tries = 0; i < 110 && tries < 1500; tries++) {
        var a2 = rnd() * TAU, r2 = 4 + Math.pow(rnd(), 1.4) * 34; x = Math.cos(a2) * r2; z = Math.sin(a2) * r2 - 6; s = 0.25 + Math.pow(rnd(), 2) * 1.3;
        if (!nearOK(x, z, s * 0.6, s)) continue;
        place('B', x, z, s, s, 0, 0.3); i++;
      }
      // 잔돌: 깨어나는 자리에 촘촘히 + 길목 전체
      for (i = 0, tries = 0; i < 430 && tries < 3000; tries++) {
        if (i < 170) { var aa = rnd() * TAU, rr0 = 0.3 + Math.pow(rnd(), 0.8) * 3.0; x = 0.15 + Math.cos(aa) * rr0; z = 2.3 + Math.sin(aa) * rr0 * 1.4; s = 0.025 + Math.pow(rnd(), 3) * 0.16; }
        else { x = (rnd() - 0.5) * 24; z = 7 - rnd() * 40; s = 0.04 + Math.pow(rnd(), 3) * 0.28; }
        if (!nearOK(x, z, s * 0.5, s)) continue;
        place('D', x, z, s, s * (0.6 + rnd() * 0.5), 0, 0.25); i++;
      }
    })();
    var dummy = new THREE.Object3D();
    Object.keys(near).forEach(function (k) {
      var N = near[k], n = N.list.length;
      if (!n) return;
      var im = new THREE.InstancedMesh(N.geo, stoneMat, n), gl = new Float32Array(n);
      N.list.forEach(function (o, i) {
        dummy.position.set(o.x, TH(o.x, o.z) - o.sink * o.sy, o.z);
        dummy.rotation.set(o.tx, o.ry, o.tz);
        dummy.scale.set(o.s, o.sy, o.s * (0.8 + 0.4 * lib.hash(i + 3)));
        dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); gl[i] = o.glow;
      });
      N.geo.setAttribute('aGlow', new THREE.InstancedBufferAttribute(gl, 1));
      im.instanceMatrix.needsUpdate = true; im.name = 'rocks-' + k;
      im.computeBoundingSphere && im.computeBoundingSphere();
      root.add(im);
    });

    // ==================================================================
    // 10. 불 (공용 불꽃) + 가까운 불빛 3개
    // ==================================================================
    var LIGHT_FIRES = [[-4.6, 4.6, 1.7, 2.6], [4.6, -9.2, 2.1, 3.1], [-5.4, -6.6, 1.8, 2.8]];
    (function () {
      var i, x, z, tries;
      LIGHT_FIRES.concat([[7.2, 1.6, 1.4, 2.0], [-9.5, 1.0, 1.2, 1.8], [6.0, -19, 1.6, 2.4]]).forEach(function (f) {
        if (nearOK(f[0], f[1], f[3], f[2] * 0.4)) fireSpots.push({ x: f[0], z: f[1], w: f[2], h: f[3], g: 'near' });
      });
      for (i = 0, tries = 0; i < 12 && tries < 400; tries++) {   // 땅이 타는 곳
        var a = rnd() * TAU, r = 5 + rnd() * 35; x = Math.cos(a) * r; z = Math.sin(a) * r - 8;
        var w = 0.8 + rnd() * 1.4, h = 1.2 + rnd() * 1.8;
        if (!nearOK(x, z, h, w * 0.4)) continue;
        fireSpots.push({ x: x, z: z, w: w, h: h, g: 'near' }); i++;
      }
      for (i = 0, tries = 0; i < 9 && tries < 3000; tries++) {    // 용암 가장자리
        x = (rnd() - 0.5) * 160; z = 10 - rnd() * 150;
        var dt = sampleDT(x, z), rr = Math.sqrt(x * x + z * z);
        if (dt.d > 3.5 || rr < 14 || !nearOK(x, z, 3, 1)) continue;
        fireSpots.push({ x: x, z: z, w: 1.6 + rnd() * 1.8, h: 2.4 + rnd() * 2.4, g: rr < 60 ? 'near' : 'far' }); i++;
      }
      for (i = 0, tries = 0; i < 18 && tries < 800; tries++) {    // 먼 들불
        var a3 = rnd() * TAU, r3 = 60 + rnd() * 170; x = Math.cos(a3) * r3; z = Math.sin(a3) * r3;
        if (!farOK(x, z, 4) && !(Math.abs(yawOf(x, z)) > 0.34 && r3 > 60 && TH(x, z) > lib.lavaH(x, z) + 0.5)) continue;
        if (Math.abs(yawOf(x, z) - yawOf(ARM.x, ARM.z)) < 0.12) continue;
        fireSpots.push({ x: x, z: z, w: 3 + rnd() * 4, h: 4.5 + rnd() * 6, g: 'far' }); i++;
      }
      fireSpots.slice(0, 58).forEach(function (f, k) {
        ctx.fire.add({ x: f.x, z: f.z, y: f.y, w: f.w, h: f.h, seed: 3.1 + k * 1.73, intensity: f.g === 'far' ? 1.2 : 0.9 + 0.3 * lib.hash(k), group: f.g });
      });
    })();
    var fireLights = LIGHT_FIRES.map(function (f, i) {
      var l = new THREE.PointLight(0xff6a2a, 0, 15, 2);
      l.position.set(f[0], TH(f[0], f[1]) + 1.1, f[1]); l.castShadow = false;
      root.add(l);
      return l;
    });
    var flash = new THREE.PointLight(0xff7a30, 0, 0, 0); flash.castShadow = false; root.add(flash);

    // ==================================================================
    // 11. 균열 리본 — (b) 균열 지점에서 플레이어 쪽으로, (c) 발자국 균열
    // ==================================================================
    var RB = { pos: [], u: [], info: [], idx: [] }, mainTrunk = null;
    function emitRibbon(pts, group, seed) {
      if (pts.length < 2) return;
      var base = RB.pos.length / 3;
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        var tx = b.x - a.x, tz = b.z - a.z, tl = Math.sqrt(tx * tx + tz * tz) || 1; tx /= tl; tz /= tl;
        var w = i === pts.length - 1 ? 0.02 : p.w;
        for (var sd = -1; sd <= 1; sd += 2) {
          var x = p.x + tz * w * sd, z = p.z - tx * w * sd;
          RB.pos.push(x, TH(x, z) + 0.035, z); RB.u.push(sd); RB.info.push(p.arrive, p.along, seed, group);
        }
        if (i > 0) { var k = base + (i - 1) * 2; RB.idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
    }
    function crackOK(x, z) {
      var rv = lib.ravineAt(x, z);
      if (rv.ravine && rv.d < rv.ravine.width * 0.85) return false;
      return TH(x, z) > lib.lavaH(x, z) + 0.5;
    }
    function grow(o, x, z, head, len, w0, lvl, arr, along, target, group) {
      var pts = [], n = Math.max(2, Math.ceil(len / 0.32)), a = head, seed = rnd() * 10;
      for (var i = 0; i <= n; i++) {
        var dx = x - o.x, dz = z - o.z;
        arr = Math.max(arr, Math.sqrt(dx * dx + dz * dz));
        pts.push({ x: x, z: z, w: w0 * (1 - 0.8 * Math.pow(i / n, 1.4)), arrive: arr, along: along });
        if (!crackOK(x, z)) break;
        var want = target ? Math.atan2(target[0] - x, target[1] - z) : head, d = want - a;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        a += d * 0.14 + (rnd() - 0.5) * 0.16 + (rnd() < 0.16 ? (rnd() - 0.5) * 1.3 : 0);
        if (lvl < 2 && i > 2 && i < n - 3 && rnd() < (lvl === 0 ? 0.075 : 0.04)) {
          var side = rnd() < 0.5 ? -1 : 1;
          grow(o, x, z, a + side * (0.45 + rnd() * 0.6), (len - i * 0.32) * (0.22 + rnd() * 0.3) + 0.8, w0 * 0.6, lvl + 1, arr, along, null, group);
        }
        var st = 0.26 + rnd() * 0.14;
        x += Math.sin(a) * st; z += Math.cos(a) * st; along += st;
      }
      emitRibbon(pts, group, seed);
      return pts;
    }
    (function () {
      var O = { x: RUP.x, z: RUP.z };
      // [방향(0 = 플레이어 쪽 +Z), 길이, 폭, 목표]
      var trunks = [[0.0, 31, 0.55, [0.25, 9.0]], [0.52, 25, 0.42, null], [-0.55, 26, 0.42, null], [1.0, 19, 0.38, null], [-1.05, 20, 0.38, null],
        [1.6, 15, 0.34, null], [-1.62, 15, 0.34, null], [2.5, 9, 0.28, null], [-2.6, 9, 0.28, null]];
      trunks.forEach(function (tk, i) {
        var a = tk[0] + (i ? (rnd() - 0.5) * 0.12 : 0), sx = O.x + Math.sin(a) * 1.4, sz = O.z + Math.cos(a) * 1.4;
        var p = grow(O, sx, sz, a, tk[1], tk[2], 0, 1.4, 0, tk[3], 0);
        if (i === 0) mainTrunk = p;
      });
      var M = SV.paths.messenger(T.footstep, {}), F = { x: M.x, z: M.z };
      for (var k = 0; k < 10; k++) {
        var aa = k / 10 * TAU + (rnd() - 0.5) * 0.4;
        grow(F, F.x + Math.sin(aa) * 0.15, F.z + Math.cos(aa) * 0.15, aa, 2.0 + rnd() * 2.8, 0.26 + rnd() * 0.1, 1, 0, 0, null, 1);
      }
    })();
    var ribbonU = Object.assign({
      uTime: { value: 0 }, uPulse: { value: 0 }, uLive: U.uSvLive, uT0: { value: T.crackSpread[0] }, uDur: { value: T.crackSpread[1] - T.crackSpread[0] },
      uReach: { value: L.crackReach }, uStepT: { value: T.footstep }, uStepK: { value: 0 }
    }, FOGU);
    var ribbons = (function () {
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(RB.pos, 3));
      g.setAttribute('aU', new THREE.Float32BufferAttribute(RB.u, 1));
      g.setAttribute('aInfo', new THREE.Float32BufferAttribute(RB.info, 4));
      g.setIndex(RB.idx);
      var mat = new THREE.ShaderMaterial({
        uniforms: ribbonU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
        vertexShader: [
          'attribute float aU; attribute vec4 aInfo; uniform float uTime, uT0, uDur, uReach, uStepT;',
          'varying vec3 vW; varying float vU, vAlong, vSeed, vDt, vGroup;',
          'void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vU = aU; vAlong = aInfo.y; vSeed = aInfo.z; vGroup = aInfo.w;',
          '  float tArr = aInfo.w < 0.5 ? uT0 + aInfo.x / uReach * uDur : uStepT + aInfo.x / 11.0;',
          '  vDt = uTime - tArr; gl_Position = projectionMatrix * viewMatrix * w; }'
        ].join('\n'),
        fragmentShader: [
          'uniform float uTime, uPulse, uLive, uStepK; varying vec3 vW; varying float vU, vAlong, vSeed, vDt, vGroup;',
          lib.NOISE_GLSL, lib.FOG_GLSL,
          'void main(){',
          '  float vis = smoothstep(0.0, 0.05, vDt) * uLive;',
          '  if (vis <= 0.0) discard;',
          '  float u = vU + (svNoise(vec2(vAlong * 4.5, vSeed)) - 0.5) * 0.4 + (svNoise(vec2(vAlong * 17.0, vSeed + 3.0)) - 0.5) * 0.12;',
          '  float wv = 0.55 + 0.9 * svNoise(vec2(vAlong * 1.3, vSeed * 3.0));',
          '  float open = smoothstep(0.0, 0.4, vDt);',
          '  float cw = max((0.07 + 0.11 * open) * wv, fwidth(vU) * 0.9);',
          '  float au = abs(u);',
          '  float core = exp(-(au * au) / (cw * cw));',
          '  float mid = exp(-(au * au) / (cw * cw * 7.0));',
          '  float halo = exp(-au * au * 2.2);',
          '  float hot = exp(-max(vDt, 0.0) / 0.45);',
          '  float smol = 0.2 + 0.07 * sin(uTime * 1.7 + vAlong * 0.7 + vSeed * 6.0) + 0.12 * (svNoise(vec2(vAlong * 0.6 - uTime * 0.4, vSeed)) - 0.5);',
          '  float pul = uPulse * (0.55 + 0.45 * svNoise(vec2(vAlong * 0.3 + vSeed, uTime * 3.0)));',
          '  float I = vGroup < 0.5 ? hot * 2.6 + smol + pul * 0.6 : (hot * 5.0 * uStepK + smol * 0.8 + pul * 0.8);',
          '  float k = clamp(hot * 0.9 + 0.22 * uPulse, 0.0, 1.0);',
          '  vec3 coreC = mix(vec3(1.5, 0.3, 0.035), vec3(2.6, 1.45, 0.55), k);',
          '  vec3 rgb = (coreC * core + vec3(0.75, 0.05, 0.01) * mid * 0.55 + vec3(0.32, 0.025, 0.006) * halo * 0.35) * I;',
          '  float sel = 0.35 + 0.65 * smoothstep(0.2, 0.7, svNoise(vec2(vAlong * 0.7, vSeed + 7.0)));',
          '  float f = svFogFactor(vW);',
          '  float a = (smoothstep(cw * 4.0, cw * 1.3, au) * 0.82 + 0.3 * halo) * open;',
          '  gl_FragColor = vec4(rgb * sel * vis * (1.0 - f), min(a, 0.9) * vis * (1.0 - f));',
          '}'
        ].join('\n')
      });
      var m = new THREE.Mesh(g, mat); m.renderOrder = 2; m.name = 'cracks'; m.frustumCulled = false;
      root.add(m);
      return m;
    })();

    // ==================================================================
    // 12. 화산 효과 — 화구 빛 · 하늘 역광 · 불덩이 · 충격파 · 분출 기둥 · 연기 기둥 · 용암탄
    // ==================================================================
    var BILL_VS = [
      'uniform vec2 uSize, uAnchor; uniform float uCyl; varying vec2 vUv; varying vec3 vW;',
      'void main(){ vUv = uv; vec3 c = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vec3 rt, up;',
      '  if (uCyl > 0.5) { vec3 tc = cameraPosition - c; tc.y = 0.0; tc = normalize(tc); rt = vec3(tc.z, 0.0, -tc.x); up = vec3(0.0, 1.0, 0.0); }',
      '  else { rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); }',
      '  vec3 w = c + rt * (uv.x - uAnchor.x) * uSize.x + up * (uv.y - uAnchor.y) * uSize.y;',
      '  vW = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }'
    ].join('\n');
    var FX_HEAD = ['uniform float uT, uInt, uSeed, uGrow, uGlow, uFlash, uFogK; uniform vec3 uColor; varying vec2 vUv; varying vec3 vW;', lib.NOISE_GLSL, lib.FOG_GLSL].join('\n');
    var FX_FS = {
      glow: [FX_HEAD, 'void main(){ vec2 q = vUv * 2.0 - 1.0; float d = dot(q, q);',
        '  float g = (exp(-d * 4.5) * 0.7 + exp(-d * 18.0) * 0.5) * (1.0 - smoothstep(0.6, 1.0, d));',
        '  gl_FragColor = vec4(uColor * g * uInt * (1.0 - svFogFactor(vW) * uFogK), 1.0); }'].join('\n'),
      fireball: [FX_HEAD, 'void main(){ float tau = uT; if (tau <= 0.0 || tau > 10.0) discard;',
        '  vec2 q = vUv * 2.0 - 1.0;',
        '  vec2 c1 = vec2(0.0, -0.62 + 0.42 * (1.0 - exp(-tau * 0.55))); float R1 = 0.08 + 0.36 * (1.0 - exp(-tau * 1.5));',
        '  vec2 c2 = vec2(0.0, -0.7); float R2 = 0.1 + 0.85 * (1.0 - exp(-tau * 0.9));',
        '  float n = svFbm3(vec3(q * 3.2, tau * 0.35 + uSeed)); float n2 = svNoise3(vec3(q * 9.0, tau * 0.6));',
        '  float d1 = length((q - c1) / vec2(1.0, 0.92)) / R1, d2 = length((q - c2) / vec2(1.0, 0.22)) / R2;',
        '  float d = min(d1, d2 * 1.05) + (n - 0.5) * 0.65 + (n2 - 0.5) * 0.15;',
        '  float dens = smoothstep(1.0, 0.55, d);',
        '  float temp = exp(-tau / 0.8) * smoothstep(1.0, 0.05, d) * 1.4 + 0.3 * exp(-tau / 2.6) * smoothstep(0.85, 0.2, d) * n;',
        '  vec3 col = mix(vec3(0.5, 0.04, 0.01), vec3(2.2, 0.65, 0.1), smoothstep(0.08, 0.45, temp));',
        '  col = mix(col, vec3(3.2, 2.3, 1.4), smoothstep(0.65, 1.2, temp));',
        '  float a = dens * smoothstep(0.0, 0.3, tau) * (1.0 - smoothstep(5.5, 10.0, tau)) * 0.92;',
        '  float f = svFogFactor(vW) * uFogK;',
        '  vec3 smoke = mix(vec3(0.025, 0.016, 0.013) * (0.6 + 0.8 * n), svFogColor, f);',
        '  vec3 em = col * temp * dens * uInt * (1.0 - f * 0.6);',
        '  gl_FragColor = vec4(smoke * a + em, a); }'].join('\n'),
      shock: [FX_HEAD, 'void main(){ float tau = uT; if (tau <= 0.0 || tau > 4.5) discard;',
        '  vec2 q = vUv * 2.0 - 1.0; float r = length(q); float fr = 1.0 - exp(-tau * 1.1);',
        '  float n = svNoise(vec2(atan(q.y, q.x) * 6.0, tau * 2.0));',
        '  float ring = exp(-pow((r - fr) / (0.035 + 0.04 * fr), 2.0)) * (0.55 + 0.45 * n);',
        '  float inner = (1.0 - smoothstep(fr * 0.8, fr, r)) * 0.12;',
        '  float g = (ring + inner) * exp(-tau / 1.3) * (1.0 - smoothstep(0.85, 1.0, r));',
        '  gl_FragColor = vec4(uColor * g * uInt * (1.0 - svFogFactor(vW) * uFogK), 1.0); }'].join('\n'),
      fountain: [FX_HEAD, 'void main(){ float E = uInt; if (E <= 0.002) discard;',
        '  float x = (vUv.x - 0.5) * 2.0, y = vUv.y; float hf = pow(clamp(E, 0.0, 1.0), 0.6);',
        '  float wd = 0.07 + 0.5 * y * y + 0.12 * y;',
        '  float n = svNoise(vec2(x * 9.0 / (0.25 + y), y * 5.0 - uT * 3.2 + uSeed));',
        '  float n2 = svNoise(vec2(x * 22.0 / (0.25 + y), y * 11.0 - uT * 5.0));',
        '  float core = 1.0 - smoothstep(wd * 0.3, wd, abs(x) + (n - 0.5) * 0.1);',
        '  float top = 1.0 - smoothstep(hf * 0.6, hf, y + (n2 - 0.5) * 0.18);',
        '  vec3 col = mix(vec3(2.8, 1.1, 0.28), vec3(1.1, 0.14, 0.02), clamp(y / max(hf, 0.05), 0.0, 1.0));',
        '  float g = core * top * (0.35 + 0.9 * n * n2) + exp(-y * 14.0) * (1.0 - smoothstep(0.0, 0.5, abs(x))) * 0.7;',
        '  gl_FragColor = vec4(col * g * E * 1.4 * (1.0 - svFogFactor(vW) * uFogK), 1.0); }'].join('\n'),
      plume: [FX_HEAD, 'void main(){',
        '  float x = (vUv.x - 0.5) * 2.0, y = vUv.y;',
        '  x -= 0.22 * y * y;',
        '  float gr = max(uGrow, 0.05);',
        '  float wd = 0.08 + 0.22 * y + 0.38 * smoothstep(0.55, 1.0, y / gr) * smoothstep(1.15, 0.9, y / gr);',
        '  float n = svFbm3(vec3(x * 2.6, y * 3.2 - uT * 0.07, uSeed));',
        '  float n2 = svNoise3(vec3(x * 7.0, y * 8.0 - uT * 0.12, uSeed + 4.0));',
        '  float edge = abs(x) / wd + (n - 0.5) * 1.0 + (n2 - 0.5) * 0.25;',
        '  float dens = smoothstep(1.0, 0.4, edge) * (1.0 - smoothstep(gr * 0.8, gr, y + (n - 0.5) * 0.14)) * smoothstep(0.0, 0.025, y);',
        '  float a = dens * 0.88;',
        '  if (a < 0.003) discard;',
        '  float under = exp(-y / 0.1) * uGlow + exp(-y / 0.35) * uFlash * 0.6;',
        '  vec3 col = vec3(0.026, 0.018, 0.016) * (0.55 + 0.9 * n) + vec3(1.0, 0.24, 0.045) * under * (0.4 + 0.9 * n2);',
        '  col += vec3(0.5, 0.12, 0.03) * uFlash * smoothstep(0.6, 0.3, edge) * 0.4;',
        '  float f = svFogFactor(vW) * uFogK;',
        '  col = mix(col, svFogColor, f);',
        '  gl_FragColor = vec4(col * a, a); }'].join('\n')
    };
    function bill(kind, pos, w, h, anchorY, cyl, color, order, premul) {
      var u = Object.assign({ uSize: { value: new THREE.Vector2(w, h) }, uAnchor: { value: new THREE.Vector2(0.5, anchorY) }, uCyl: { value: cyl ? 1 : 0 },
        uT: { value: 0 }, uInt: { value: 0 }, uSeed: { value: rnd() * 10 }, uGrow: { value: 0.3 }, uGlow: { value: 0 }, uFlash: { value: 0 }, uFogK: { value: 0.6 },
        uColor: { value: new THREE.Vector3(color[0], color[1], color[2]) } }, FOGU);
      var mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: BILL_VS, fragmentShader: FX_FS[kind], transparent: true, depthWrite: false,
        blending: premul ? THREE.CustomBlending : THREE.AdditiveBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
      mat.defines = { SVFX: kind };
      var m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), mat);
      m.position.copy(pos); m.frustumCulled = false; m.renderOrder = order; m.name = 'fx-' + kind;
      root.add(m);
      return m;
    }
    var FX = VOL.map(function (V, i) {
      var up = V.top.clone();
      return {
        back: bill('glow', up.clone().add(new THREE.Vector3(0, 30, 0)), 460, 340, 0.5, false, [1.0, 0.2, 0.04], 3, false),
        plume: bill('plume', up.clone().add(new THREE.Vector3(0, -6, 0)), [240, 200, 220][i], [340, 290, 320][i], 0.0, true, [1, 1, 1], 4, true),
        crater: bill('glow', up.clone().add(new THREE.Vector3(0, 4, 0)), V.H * 0.9, V.H * 0.6, 0.5, false, [1.8, 0.42, 0.06], 5, false),
        fountain: bill('fountain', up.clone().add(new THREE.Vector3(0, -4, 0)), V.H * 0.9, V.H * 1.1, 0.0, true, [1, 1, 1], 6, false)
      };
    });
    var fireball = bill('fireball', VOL[0].top.clone(), 300, 300, 0.5 - 0.0, false, [1, 1, 1], 7, true);
    fireball.material.uniforms.uAnchor.value.set(0.5, 0.17);
    var shock = bill('shock', VOL[0].top.clone().setY(TH(VOL[0].x, VOL[0].z) + 10), 520, 70, 0.5, false, [2.0, 0.7, 0.2], 7, false);

    // 용암탄: 사건마다 수백 개, 꼬리 7점. 위치는 셰이더가 t 에서 바로 계산한다.
    var EV = [{ t: T.explosion, v: 0, s: 1.0, n: 300, ex: true }];
    T.eruptions.forEach(function (e) { EV.push({ t: e[0], v: e[1] === 'V2' ? 1 : 2, s: e[2], n: Math.round(130 + 70 * e[2]), ex: false }); });
    (function () {
      var A = new Float32Array(fgH.length);
      for (var j = 0; j < FGN; j++) for (var i = 0; i < FGN; i++) {
        var k = j * FGN + i, x = FG.x0 + i * FG.c, z = FG.x0 + j * FG.c, h = fgH[k];
        for (var v = 0; v < 3; v++) { var V = VOL[v], dx = x - V.x, dz = z - V.z; if (dx * dx + dz * dz < V.Rb * V.Rb * 1.2) h = Math.max(h, volcY(V, x, z, fgH[k])); }
        A[k] = h;
      }
      fgA = A;
    })();
    var GRAV = 16, KTR = 11;
    var bombs = (function () {
      var P0 = [], VEL = [], INF = [];
      EV.forEach(function (E) {
        var V = VOL[E.v], camA = Math.atan2(-V.z, -V.x);
        for (var b = 0; b < E.n; b++) {
          var az = rnd() < 0.6 ? camA + (rnd() - 0.5) * 2.6 : rnd() * TAU;
          var el = E.ex ? 0.7 + rnd() * 0.65 : 1.1 + rnd() * 0.4, sp = (E.ex ? 18 + rnd() * 24 : 16 + rnd() * 20) * (0.75 + 0.25 * E.s);
          var jr = V.Rb * V.rc * 0.5 * Math.sqrt(rnd()), ja = rnd() * TAU;
          var px = V.x + Math.cos(ja) * jr, pz = V.z + Math.sin(ja) * jr, py = V.rimY + 2 + rnd() * 6;
          var vx = Math.cos(az) * Math.cos(el) * sp, vz = Math.sin(az) * Math.cos(el) * sp, vy = Math.sin(el) * sp;
          var t0 = E.t + rnd() * (E.ex ? 0.5 : 1.4), land = 99, prev = 0.3;
          for (var tt = 0.4; tt < 9; tt += 0.15) {
            var x = px + vx * tt, z = pz + vz * tt, y = py + vy * tt - 0.5 * GRAV * tt * tt;
            if (vy - GRAV * tt < 0 && y < farTH(x, z)) {
              var lo = prev, hi = tt;
              for (var it = 0; it < 4; it++) { var mid = (lo + hi) / 2, xm = px + vx * mid, zm = pz + vz * mid; if (py + vy * mid - 0.5 * GRAV * mid * mid < farTH(xm, zm)) hi = mid; else lo = mid; }
              land = hi; break;
            }
            prev = tt;
          }
          var size = 1.6 + rnd() * 3.5;
          for (var k = 0; k < KTR; k++) { P0.push(px, py, pz); VEL.push(vx, vy, vz); INF.push(t0, land, size, k); }
        }
      });
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P0, 3));
      g.setAttribute('aVel', new THREE.Float32BufferAttribute(VEL, 3));
      g.setAttribute('aInfo', new THREE.Float32BufferAttribute(INF, 4));
      var mat = new THREE.ShaderMaterial({
        uniforms: Object.assign({ uTime: { value: 0 }, uPx: { value: 800 }, uRevFar: U.uSvRevFar, uLive: U.uSvLive, uG: { value: GRAV } }, FOGU),
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: [
          'attribute vec3 aVel; attribute vec4 aInfo; uniform float uTime, uPx, uRevFar, uLive, uG; varying float vI; varying vec3 vC;',
          lib.FOG_GLSL,
          'void main(){ float k = aInfo.w, tau = uTime - aInfo.x - k * 0.028, land = aInfo.y; vI = 0.0; vC = vec3(0.0);',
          '  vec3 p = position;',
          '  if (tau > 0.0) { float tf = min(tau, land); p = position + aVel * tf + vec3(0.0, -0.5 * uG * tf * tf, 0.0);',
          '    float fly = 1.0 - step(land, tau), cool = exp(-tau / 3.5), trail = pow(1.0 - k / 11.0, 1.4);',
          '    vI = fly * trail * (0.45 + 0.55 * cool) + (k < 0.5 ? (1.0 - fly) * exp(-(tau - land) / 1.6) * 0.75 : 0.0);',
          '    vC = mix(vec3(1.3, 0.16, 0.02), vec3(2.6, 1.0, 0.25), cool * fly);',
          '    if (land > 90.0) vI *= 1.0 - smoothstep(3.5, 5.0, tau); }',
          '  vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;',
          '  float sz = aInfo.z * (k < 0.5 ? 1.0 : 0.85) * uPx / max(-mv.z, 1.0);',
          '  vI *= (1.0 - 0.7 * svFogFactor(p)) * uRevFar * uLive * min(1.0, sz * sz / 4.0);',
          '  gl_PointSize = vI > 0.001 ? clamp(sz, 1.5, 28.0) : 0.0; }'
        ].join('\n'),
        fragmentShader: 'varying float vI; varying vec3 vC; void main(){ vec2 q = gl_PointCoord - 0.5; float d = dot(q, q) * 4.0; gl_FragColor = vec4(vC * vI * exp(-d * 2.3) * (1.0 - smoothstep(0.7, 1.0, d)), 1.0); }'
      });
      var pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 8; pts.name = 'lava-bombs';
      root.add(pts);
      return pts;
    })();

    // ==================================================================
    // 갱신
    // ==================================================================
    var _M = {};
    function erupt(t, v, attack, decay) {
      var e = 0;
      for (var i = 1; i < EV.length; i++) if (EV[i].v === v) e += pulse(t, EV[i].t, attack, decay) * EV[i].s;
      return e;
    }
    return {
      update: function (t, s) {
        var live = 1 - s.cut;
        U.uSvTime.value = t; U.uSvRev.value = s.reveal; U.uSvRevFar.value = s.revealFar; U.uSvLive.value = live;
        U.uSvCrackB.value = s.crackBeneath * live;
        U.uSvLavaFl.value = 0.88 + 0.12 * lib.noise1(t * 1.7 + 3);
        U.uSvWin.value = s.revealFar * live;
        // 화산 활동
        var ex = pulse(t, T.explosion, 0.05, 1.6), e2 = erupt(t, 1, 0.12, 1.8), e3 = erupt(t, 2, 0.12, 1.8);
        var VA = U.uSvVA.value;
        VA[0].set(0.7 + 2.5 * ex + 0.5 * ss(5.35, 7, t), 0.42 + 0.45 * ss(5.5, 13, t), ex, 0);
        VA[1].set(0.55 + 2.2 * e2, 0.45 + 0.4 * ss(8.3, 15, t), e2, 0);
        VA[2].set(0.6 + 2.0 * e3, 0.45 + 0.2 * ss(9.8, 13, t) + 0.2 * ss(11.2, 17, t), e3, 0);
        var rf = s.revealFar * live, acts = [ex, e2, e3];
        for (var i = 0; i < 3; i++) {
          var F = FX[i], a = acts[i];
          F.crater.material.uniforms.uInt.value = rf * (0.5 + VA[i].x * 0.6);
          F.back.material.uniforms.uInt.value = rf * (0.07 + [0.5, 1.2, 1.1][i] * a + 0.04 * s.lightning);
          var fu = F.plume.material.uniforms, g0;
          if (i === 0) g0 = 0.28 + 0.72 * (1 - Math.pow(1 - ss(5.35, 13.5, t), 2));
          else if (i === 1) g0 = 0.3 + 0.5 * (1 - Math.pow(1 - ss(8.2, 14.5, t), 2));
          else g0 = 0.32 + 0.33 * ss(9.75, 13.5, t) + 0.3 * ss(11.15, 16.5, t);
          fu.uGrow.value = g0; fu.uT.value = t; fu.uGlow.value = rf * (0.35 + 0.5 * VA[i].x); fu.uFlash.value = rf * a;
          var fo = F.fountain.material.uniforms;
          fo.uT.value = t;
          fo.uInt.value = rf * (i === 0 ? 0.7 * pulse(t, T.explosion + 0.1, 0.25, 3.0) + 0.18 * ss(6, 8.5, t) : (i === 1 ? erupt(t, 1, 0.2, 2.4) : erupt(t, 2, 0.2, 2.4)) + 0.06);
          F.fountain.visible = fo.uInt.value > 0.003;
        }
        var tb = t - T.explosion;
        fireball.visible = tb > 0 && tb < 10; shock.visible = tb > 0 && tb < 4.5;
        fireball.material.uniforms.uT.value = tb; fireball.material.uniforms.uInt.value = rf * 1.3;
        shock.material.uniforms.uT.value = tb; shock.material.uniforms.uInt.value = rf * 1.2;
        bombs.material.uniforms.uTime.value = t;
        if (s.camera) bombs.material.uniforms.uPx.value = ctx.renderer.domElement.height / (2 * Math.tan(s.camera.fov * Math.PI / 360));
        // 균열 리본
        ribbonU.uTime.value = t; ribbonU.uPulse.value = s.crackPulse; ribbonU.uStepK.value = 1;
        // 가까운 불빛
        for (i = 0; i < 3; i++) fireLights[i].intensity = 2.4 * lib.flicker(s.fireClock, 1.7 + i * 2.3) * s.flameAll * s.reveal * live;
        // 섬광 하나: 화산(무한 거리) → 번지는 균열의 전선 → 사자의 발밑
        if (t < 12.8) {
          var w0 = 3.2 * pulse(t, T.explosion, 0.03, 0.4) + 0.9 * pulse(t, T.explosion, 0.1, 2.0), w1 = 0, w2 = 0;
          for (i = 1; i < EV.length; i++) { var p = 1.6 * pulse(t, EV[i].t, 0.1, 0.8) * EV[i].s; if (EV[i].v === 1) w1 += p; else w2 += p; }
          var sum = w0 + w1 + w2 + 1e-6;
          flash.position.set((VOL[0].x * w0 + VOL[1].x * w1 + VOL[2].x * w2) / sum, (VOL[0].rimY * w0 + VOL[1].rimY * w1 + VOL[2].rimY * w2) / sum + 50,
            (VOL[0].z * w0 + VOL[1].z * w1 + VOL[2].z * w2) / sum);
          flash.distance = 0; flash.decay = 0; flash.color.setRGB(1.0, 0.34, 0.1);
          flash.intensity = Math.min(sum, 5) * 0.3 * rf;
        } else if (t < 16.6) {
          var R = s.crackSpread * L.crackReach, mt = mainTrunk, j = 0;
          while (j < mt.length - 1 && mt[j].arrive < R) j++;
          var q = mt[j];
          flash.position.set(q.x, TH(q.x, q.z) + 0.6, q.z);
          flash.distance = 9; flash.decay = 2; flash.color.setRGB(1.0, 0.38, 0.1);
          flash.intensity = 3.2 * ss(0, 0.04, s.crackSpread) * (1 - ss(15.25, 15.9, t)) * live;
        } else {
          var M = s.messenger || SV.paths.messenger(t, _M);
          flash.position.set(M.x, M.y + 0.35, M.z + 0.6);
          flash.distance = 11; flash.decay = 2; flash.color.setRGB(1.0, 0.3, 0.08);
          flash.intensity = (5.5 * s.stepImpact + 0.9 * s.crackPulse) * live;
        }
      }
    };
  } });
})(window);
