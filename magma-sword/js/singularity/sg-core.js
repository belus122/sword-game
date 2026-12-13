/*
 * sg-core.js — +25 SINGULARITY 컷신 공용 모듈
 * ------------------------------------------------------------------
 * 시간표(SG.T), 화질 단계(SG.QUALITY), 블랙홀의 치수(SG.HOLE), 파괴되는 검들의 일정(SG.SWORDS),
 * 시간 지연이 반영된 시계(SG.clock), 보간 도우미. 다른 컷신의 파일에 기대지 않는다.
 * 모든 연출은 "타임라인 시간 t 의 함수"다 — 어느 시점이든 바로 그릴 수 있다.
 *
 * 단위: 블랙홀의 질량 M = 1 (G = c = 1). 사건의 지평선 r = 2, 광자 구 r = 3, 가장 안쪽 안정 궤도(ISCO) r = 6.
 *       블랙홀은 원점에 있고 강착원반은 xz 평면(법선 +Y)에 놓인다. 38초 이후(특이점 · 탄생)는 최종 검이 원점에 선다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE;
  var SG = global.SG = {};

  // ---- 수학 --------------------------------------------------------
  function sat(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ss(a, b, x) { var v = sat((x - a) / (b - a)); return v * v * (3 - 2 * v); }
  function pulse(a, b, c, d, x) { return ss(a, b, x) * (1 - ss(c, d, x)); }
  function hit(t0, k, t) { return t < t0 ? 0 : Math.exp(-(t - t0) * k); }          // t0 에서 1, 이후 지수 감쇠
  function hash(x) { var v = Math.sin(x * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  SG.sat = sat; SG.lerp = lerp; SG.ss = ss; SG.pulse = pulse; SG.hit = hit; SG.hash = hash; SG.rng = rng;
  SG.col = function (hex, k) { var c = new THREE.Color(hex).convertSRGBToLinear(); if (k !== undefined) c.multiplyScalar(k); return c; };

  // 단조 3차 보간: 키 사이에서 값이 튀어 오르지 않는다 (반지름이 음수가 되거나 검이 되돌아가는 일이 없다)
  SG.spline = function (keys) {
    var n = keys.length, d = [], m = [], i;
    for (i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
    for (i = 0; i < n; i++) m.push(i === 0 ? d[0] : (i === n - 1 ? d[n - 2] : (d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]))));
    return function (t) {
      if (t <= keys[0][0]) return keys[0][1];
      if (t >= keys[n - 1][0]) return keys[n - 1][1];
      var lo = 0; while (lo < n - 2 && keys[lo + 1][0] <= t) lo++;
      var h = keys[lo + 1][0] - keys[lo][0], s = (t - keys[lo][0]) / h, s2 = s * s, s3 = s2 * s;
      return (2 * s3 - 3 * s2 + 1) * keys[lo][1] + (s3 - 2 * s2 + s) * h * m[lo] + (-2 * s3 + 3 * s2) * keys[lo + 1][1] + (s3 - s2) * h * m[lo + 1];
    };
  };
  // 분위기 트랙: 색(대문자로 시작하는 이름) · 수치를 시간에 따라 잇는다. 빠진 값은 앞의 키를 물려받는다.
  SG.track = function (keys) {
    var names = {}, prev = {}, k, out = {};
    function isC(n) { var c = n.charAt(0); return c >= 'A' && c <= 'Z'; }
    keys.forEach(function (K) { for (k in K[1]) names[k] = 1; });
    var data = keys.map(function (K) { var o = {}; for (k in names) { var v = K[1][k] !== undefined ? K[1][k] : (prev[k] || 0); prev[k] = v; o[k] = isC(k) ? SG.col(v) : v; } return [K[0], o]; });
    for (k in names) out[k] = isC(k) ? new THREE.Color() : 0;
    return function (t) {
      var n = data.length, lo = 0, i;
      for (i = 1; i < n; i++) if (data[i][0] <= t) lo = i;
      var hi = Math.min(n - 1, lo + 1), a = data[lo][1], b = data[hi][1], u = hi === lo ? 0 : ss(data[lo][0], data[hi][0], t);
      for (var k2 in names) { if (isC(k2)) out[k2].copy(a[k2]).lerp(b[k2], u); else out[k2] = lerp(a[k2], b[k2], u); }
      return out;
    };
  };

  // ---- 시간표 (초) — 정확히 60초, 컷 없는 한 번의 빠른 낙하 -------------
  SG.T = {
    gallery: 0,          // 0    GALLERY      검들이 떠 있다 — 카메라는 처음부터 움직인다
    pull: 3,             // 3    PULL         별빛이 휘고, 카메라가 블랙홀로 내리꽂힌다
    accretion: 10,       // 10   ACCRETION    원반 진입. 낮은 단계의 검부터 2~3초 간격으로 찢겨 나간다
    horizon: 24,         // 24   HORIZON      높은 단계의 검들. +24 가 가장 오래 버틴다
    dark: 38,            // 38   SINGULARITY  지평선을 넘는 순간의 암전과 무음 (1.4초)
    spark: 39.4, gather: 40,                 //      한 점의 빛 → 색 조각들이 소용돌이치며 모여든다
    born: 43.5, formed: 48, ring: 48.5, veins: 49.2, awake: 52.5,  // 43.5 BORN  재조립 → 광자 고리 점등 → 문양이 차례로 켜진다
    title: 53.2, fade: 57.5, end: 60
  };
  SG.NAMES = [[3.2, 6.4, 'PULL'], [10.2, 13.4, 'ACCRETION'], [24.2, 27.4, 'HORIZON'], [43.7, 46.9, 'BORN']];     // 화면 글자는 장면 이름뿐이다 (특이점은 글자도 없다)

  // ---- 화질 ---------------------------------------------------------
  //   steps / dphi  측지선 적분 스텝 수와 한 스텝의 각도(rad).  steps × dphi 가 광선이 블랙홀을 감아 도는 한계 각도다.
  //   scale         블랙홀 패스의 해상도 배율 (캔버스 CSS 픽셀 기준)      orders  원반의 몇 번째 상까지 그리는가 (3 = 광자 고리 안쪽의 3차 상까지)
  //   cube          검 큐브맵의 한 변 (px)    cubeEvery  큐브맵 갱신 간격 (프레임)    stars  별 배경 큐브맵의 한 변 (px)
  SG.QUALITY = {
    high: { pr: 1.5, steps: 160, dphi: 0.062, scale: 1, orders: 3, cube: 1024, cubeEvery: 1, stars: 1024, bloom: 1, msaa: 4, part: 1 },
    medium: { pr: 1.25, steps: 90, dphi: 0.105, scale: 0.75, orders: 3, cube: 512, cubeEvery: 1, stars: 1024, bloom: 0.75, msaa: 0, part: 0.6 },
    low: { pr: 1, steps: 48, dphi: 0.17, scale: 0.5, orders: 2, cube: 256, cubeEvery: 2, stars: 512, bloom: 0.5, msaa: 0, part: 0.35 }
  };
  SG.q = SG.QUALITY.high;

  // ---- 블랙홀 --------------------------------------------------------
  //   rin / rout  강착원반의 안쪽 · 바깥쪽 반지름. 안쪽은 ISCO(6M) 그대로이고, 바깥쪽은 화면 구성에 맞춰 정한 값이다 (조정 가능).
  //   K           궤도 각속도 ω = K · r^(-3/2) 의 배율 (케플러 회전의 모양은 그대로 두고 화면 속 빠르기만 정한다). 원반의 무늬와 검의 공전이 함께 쓴다.
  //   T0          원반에서 가장 뜨거운 곳의 온도 (K) — 색을 정한다.
  SG.HOLE = { rin: 6, rout: 16, K: 8, T0: 3600 };

  // ---- 파괴되는 검들 --------------------------------------------------
  //   lv 강화 단계 · S 조석력에 늘어나기 시작하는 시각 · D 완전히 사라지는 시각 · color 그 단계의 대표색 (입자 · 조각 · 최종 검의 문양)
  //   낮은 단계부터 차례로 사라지고 +24 가 마지막까지 버틴다.
  SG.SWORDS = [
    { lv: 0, S: 11.2, D: 14, color: 0x9aa3ad },     // 식은 철
    { lv: 5, S: 13.2, D: 16.4, color: 0xff5a14 },   // 불
    { lv: 10, S: 15.6, D: 18.8, color: 0xffa23a },  // 태초의 불꽃
    { lv: 15, S: 18, D: 21.4, color: 0xff2a2a },    // 업화
    { lv: 20, S: 22, D: 26, color: 0xffe08a },      // 태양의 금
    { lv: 21, S: 24.5, D: 28.8, color: 0x91cfff },  // 천상의 푸른빛
    { lv: 22, S: 27.3, D: 31.6, color: 0x19c8c1 },  // 성소의 청록
    { lv: 23, S: 29.9, D: 34.2, color: 0x1f6dff },  // 번개의 파랑
    { lv: 24, S: 31.6, D: 37.6, color: 0xb48cff }   // 꿈의 보라
  ];
  // 검이 찢기는 순간 (메시가 입자로 풀리기 직전) — 소리 · 화면 충격 · 카메라 흔들림이 모두 이 시각에 맞춘다
  SG.BREAKS = SG.SWORDS.map(function (s, i) { return s.D - (i === 8 ? 0.15 : 0.28) * (s.D - s.S); });
  SG.impact = function (t) { var v = 0; for (var i = 0; i < 9; i++) v += hit(SG.BREAKS[i], 4.5, t) * (0.55 + 0.06 * i); return v; };

  // ---- 시간 지연이 반영된 시계 ----------------------------------------
  //   바깥에서 본 낙하는 지평선에 가까울수록 느려진다. rate(t) 가 그 빠르기이고 clock(t) 는 그것을 적분한 시각이다.
  //   원반의 흐름 · 검의 공전 · 소리의 높이가 모두 이 값을 따른다 (연출용 곡선이다 — 실제 적색편이를 계산한 값은 아니다).
  SG.rate = SG.spline([[0, 2], [22, 2], [30.4, 1.1], [34.9, 0.48], [37.2, 0.16], [38, 0.04], [60, 0.04]]);
  var CK_DT = 0.02, CK_N = Math.ceil(SG.T.end / CK_DT), CK = new Float32Array(CK_N + 1);
  (function () { for (var i = 1; i <= CK_N; i++) CK[i] = CK[i - 1] + CK_DT * SG.rate((i - 0.5) * CK_DT); })();
  SG.clock = function (t) { var x = sat(t / SG.T.end) * CK_N, i = Math.min(CK_N - 1, Math.floor(x)); return lerp(CK[i], CK[i + 1], x - i); };

  // 화면 전체를 덮는 사각형 (PlaneGeometry(2, 2)) 용 정점 셰이더
  SG.FS_VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }';
  // 흑체 복사의 색 (세 파장의 플랑크 분포를 6200K 가 흰색이 되게 맞추고 가장 밝은 채널로 나눈다 — 밝기는 따로 곱한다)
  SG.GLSL_BB = [
    'vec3 sgBB(float T) {',
    '  vec3 lam = vec3(0.61, 0.55, 0.465), x = min(14388.0 / (lam * max(T, 300.0)), vec3(60.0));',
    '  vec3 I = 1.0 / (vec3(0.08446, 0.05033, 0.02174) * (exp(x) - 1.0)) / vec3(0.2696, 0.2967, 0.3156);',
    '  return I / max(max(I.r, I.g), max(I.b, 1e-30));',
    '}'].join('\n');
})(window);
