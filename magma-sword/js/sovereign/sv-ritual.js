/*
 * sv-ritual.js — SCENE 04 THE WORLD RESPONDS (12–16초~) : 공중의 거대한 인장, 차원의 균열, 빛기둥, 그림자를 드리우는 조명
 *
 *   인장     세 겹의 원판(z 로 어긋남). 절차적 극좌표 셰이더: 고리가 각도로 쓸려 그려지고, 지어낸 글자가 하나씩 점화되며,
 *            다각형·바큇살·마디가 겹겹이 서로 반대로 돈다. 에너지(혜성·나선 아크·궤도 입자), 목소리 맥동, 마지막 섬광.
 *   균열     가는 빛줄기 → 찢어지는 틈. 들쭉날쭉 움직이는 가장자리(청백 → 진홍으로 식음), 시차가 있는 소용돌이 공허,
 *            공기의 금, 불티 · 파편 · 바닥으로 흘러나오는 연기.
 *   빛기둥   인장과 균열에서 연기 속으로 뻗는 원뿔 (시선 각도 + 노이즈 먼지).
 *   조명     인장의 진홍 점광원, 균열의 점광원, 균열 뒤에서 플레이어 쪽을 비추는 그림자 스포트라이트 (castShadow 항상 true).
 *   끌림     주변의 에너지 입자가 인장으로 빨려 든다 (선분 꼬리).
 */
(function () {
  'use strict';
  var SV = window.Sovereign;
  if (!SV || !SV.register) return;

  // ------------------------------------------------------------------
  // 셰이더 조각
  // ------------------------------------------------------------------
  var SIGIL_VS = [
    'varying vec2 vP; varying vec3 vW;',
    'void main(){ vP = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }'
  ].join('\n');

  var SIGIL_FS = [
    'uniform float uTime, uSigil, uEnergy, uPulse, uFlare, uGain, uLayer, uRMax; uniform sampler2D uNoise;',
    'uniform vec2 uWave;',
    'varying vec2 vP; varying vec3 vW;',
    '#define TAU 6.28318531',
    'const vec3 CRIM = vec3(1.3, 0.075, 0.03);',
    'const vec3 HOT = vec3(2.9, 1.15, 0.55);',
    'const vec3 BLUE = vec3(1.25, 1.6, 3.4);',
    'vec3 acc = vec3(0.0);',
    'float px = 0.01;',
    'float aaLine(float d, float w){ return 1.0 - smoothstep(w - px, w + px, d); }',
    'float prog(float s0, float du){ return clamp((uSigil - s0) / du, 0.0, 1.0); }',
    'float comet(float a, float spd, float n, float seed){ float f = fract(n * a / TAU - uTime * spd + seed); f *= f; f *= f; return f * f; }',
    // 선 하나: 선명한 몸통 + 번짐 + 뜨거운 심
    'void ink(float d, float w, float vis, float heat){',
    '  float c = aaLine(d, w); float g = exp(-d / (w * 4.0 + 0.07));',
    '  acc += vis * (CRIM * (c * 0.9 + g * 0.07) + HOT * (c * heat * 0.6 + g * heat * 0.03));',
    '}',
    // 각도 스윕 (f < p 인 곳이 그려졌다) + 펜 끝
    'float sweepVis(float a, float a0, float dir, float p, out float head){',
    '  float f = fract(dir * (a - a0) / TAU);',
    '  float v = p >= 1.0 ? 1.0 : 1.0 - smoothstep(p - 0.006, p, f);',
    '  head = p >= 1.0 ? 0.0 : v * exp(-(p - f) * 45.0);',
    '  return v;',
    '}',
    'void ring(float r, float a, float R, float w, float a0, float dir, float s0, float du, float rot, float heat){',
    '  float d = abs(r - R); if (d > 0.75) return;',
    '  float p = prog(s0, du); if (p <= 0.0) return;',
    '  float hd; float v = sweepVis(a - rot, a0, dir, p, hd);',
    '  ink(d, w, v, heat + hd * 2.5);',
    '  acc += BLUE * hd * exp(-d / 0.09) * 0.9;',
    '}',
    // 정다각형 (외접원 Rc). m = 동시에 그려지는 변의 수 (1: 차례로, n: 모든 변이 함께)
    'void poly(float r, float a, float n, float Rc, float w, float rot, float s0, float du, float m, float heat){',
    '  if (r > Rc + 0.7 || r < Rc * cos(3.14159 / n) - 0.7) return;',
    '  float p = prog(s0, du); if (p <= 0.0) return;',
    '  float sec = TAU / n, aa = a - rot, k = floor(aa / sec), al = aa - k * sec - 0.5 * sec;',
    '  float ap = Rc * cos(0.5 * sec), hl = Rc * sin(0.5 * sec);',
    '  vec2 q = vec2(r * cos(al), r * sin(al));',
    '  float per = (mod(k, n) + clamp(q.y / hl * 0.5 + 0.5, 0.0, 1.0)) / n; per = m > 1.5 ? fract(per * m * 0.9999) : per;',
    '  float d = length(vec2(q.x - ap, max(abs(q.y) - hl, 0.0)));',
    '  float v = p >= 1.0 ? 1.0 : 1.0 - smoothstep(p - 0.004, p, per);',
    '  float hd = p >= 1.0 ? 0.0 : v * exp(-(p - per) * 60.0);',
    '  ink(d, w, v, heat + hd * 2.5);',
    '  acc += BLUE * hd * exp(-d / 0.09) * 0.8;',
    '}',
    // 바큇살 (안쪽에서 바깥으로 자란다, 끝에 마름모)
    'void spokes(float r, float a, float n, float r0, float r1, float w, float rot, float s0, float du, float heat){',
    '  if (r < r0 - 0.5 || r > r1 + 0.6) return;',
    '  float sec = TAU / n, aa = a - rot, kk = floor(aa / sec + 0.5), al = aa - kk * sec;',
    '  vec2 q = vec2(r * cos(al), r * sin(al)); float k = mod(kk, n);',
    '  float p = prog(s0 + du * 0.5 * fract(k * 0.618), du * 0.5); if (p <= 0.0) return;',
    '  float re = r0 + (r1 - r0) * p;',
    '  float d = length(vec2(max(max(r0 - q.x, q.x - re), 0.0), q.y));',
    '  float hd = p >= 1.0 ? 0.0 : exp(-abs(q.x - re) / 0.12) * aaLine(abs(q.y), w * 2.0);',
    '  ink(d, w, 1.0, heat + hd * 2.0); acc += BLUE * hd * 0.6;',
    '  if (p >= 1.0) { vec2 e = vec2(q.x - r1 - 0.13, q.y); ink(abs(abs(e.x) + abs(e.y) * 1.7 - 0.1), w * 0.8, 1.0, heat); }',
    '}',
    // 지어낸 글자: 3x3 격자의 획 + 고리 (해시 비트로 고른다)
    'float segD(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }',
    'float bit(float h, float i){ return mod(floor(h / exp2(i)), 2.0); }',
    'float glyphD(vec2 q, float h){',
    '  float X = 0.6, Y = 0.72, d = 1e3;',
    '  if (bit(h, 0.0) > 0.5) d = min(d, segD(q, vec2(0.0, -Y), vec2(0.0, Y)));',
    '  if (bit(h, 1.0) > 0.5) d = min(d, segD(q, vec2(-X, Y), vec2(X, Y)));',
    '  if (bit(h, 2.0) > 0.5) d = min(d, segD(q, vec2(-X, -Y), vec2(X, -Y)));',
    '  if (bit(h, 3.0) > 0.5) d = min(d, segD(q, vec2(-X, 0.0), vec2(X * 0.5, 0.0)));',
    '  if (bit(h, 4.0) > 0.5) d = min(d, segD(q, vec2(-X, Y), vec2(0.0, 0.0)));',
    '  if (bit(h, 5.0) > 0.5) d = min(d, segD(q, vec2(X, Y), vec2(0.0, 0.0)));',
    '  if (bit(h, 6.0) > 0.5) d = min(d, segD(q, vec2(-X, -Y), vec2(0.0, 0.0)));',
    '  if (bit(h, 7.0) > 0.5) d = min(d, segD(q, vec2(X, -Y), vec2(0.0, 0.0)));',
    '  if (bit(h, 8.0) > 0.5) d = min(d, segD(q, vec2(-X, Y), vec2(-X, -Y * 0.3)));',
    '  if (bit(h, 9.0) > 0.5) d = min(d, segD(q, vec2(X, Y * 0.3), vec2(X, -Y)));',
    '  if (bit(h, 10.0) > 0.5) d = min(d, segD(q, vec2(-X, 0.0), vec2(0.0, Y)));',
    '  if (bit(h, 11.0) > 0.5) d = min(d, segD(q, vec2(X, 0.0), vec2(0.0, -Y)));',
    '  if (bit(h, 12.0) > 0.5) d = min(d, abs(length(q - vec2(0.0, Y * 0.35)) - 0.24));',
    '  if (bit(h, 13.0) > 0.5) d = min(d, abs(length(q - vec2(X * 0.55, -Y * 0.55)) - 0.12));',
    '  return d;',
    '}',
    'void glyphBand(float r, float a, float rIn, float rOut, float N, float rot, float seed, float s0, float du){',
    '  if (r < rIn - 0.3 || r > rOut + 0.3) return;',
    '  float rm = 0.5 * (rIn + rOut), hh = 0.5 * (rOut - rIn);',
    '  float cf = (a - rot) / TAU * N, ci = floor(cf), fx = cf - ci - 0.5; ci = mod(ci, N);',
    '  float cw = TAU * rm / N; vec2 q = vec2(fx * cw, r - rm) / hh;',
    '  float ign = s0 + du * fract(ci / N + 0.09 * svHash(vec2(ci, seed + 7.0)));',
    '  float p = uSigil - ign; if (p < 0.0) return;',
    '  float h1 = floor(svHash(vec2(ci * 1.37 + seed, seed * 3.1 + 0.5)) * 16384.0);',
    '  float h2 = floor(svHash(vec2(ci * 2.71 + seed * 1.9, seed + 5.3)) * 16384.0);',
    '  float h = 0.0;',
    '  for (int i = 0; i < 14; i++) { float fi = float(i); h += bit(h1, fi) * max(bit(h2, fi), step(fi, 0.5) * 0.0) * exp2(fi); }',
    '  if (svHash(vec2(ci, seed + 2.0)) < 0.6 && bit(h, 0.0) < 0.5) h += 1.0;',
    '  if (h < 3.0) h += 6.0 + 16.0;',
    '  float d = abs(q.x) < 1.05 ? glyphD(q, h) : 1e3;',
    '  float ex = 0.5 * cw / hh;',
    '  d = min(d, segD(vec2(abs(q.x), q.y), vec2(ex, -0.3), vec2(ex, 0.3)));',
    '  float qpx = px / hh, w = 0.075;',
    '  float c = 1.0 - smoothstep(w - qpx, w + qpx, d), g = exp(-d / 0.3);',
    '  float fl = exp(-p * 7.0);',
    '  float br = 0.85 + 0.15 * sin(uTime * 2.1 + ci * 1.9) + uEnergy * 1.1 * comet(a - rot, 0.22, 1.0, seed);',
    '  acc += CRIM * (c * 1.0 + g * 0.06) * br + HOT * c * (0.18 * br + 2.0 * fl) + BLUE * (c * 1.2 + g * 0.3) * fl;',
    '}',
    'void main(){',
    '  vec2 P = vP; float r = length(P);',
    '  px = max(length(fwidth(P)) * 0.75, 0.002);',
    '  if (r > uRMax) discard;',
    '  float a = atan(P.y, P.x), E = uEnergy, u = 1.0 - uSigil;',
    '  if (uLayer < 0.5) {',
    // ---- 뒤 원판: 바깥 이중 고리 · 눈금 · 바깥 글자띠 · 코로나 · 나선 아크
    '    float rotA = 0.035 * uTime + 0.7 * u * u;',
    '    ring(r, a, 7.0, 0.05, 1.3, 1.0, 0.0, 0.38, rotA, 0.25 + E * comet(a - rotA, 0.16, 3.0, 0.0) * 3.5);',
    '    ring(r, a, 6.80, 0.022, 1.3, -1.0, 0.05, 0.38, rotA, 0.08);',
    '    float rotG = -0.022 * uTime - 0.5 * u * u;',
    '    ring(r, a, 5.86, 0.03, -1.9, 1.0, 0.14, 0.4, rotG, 0.12 + E * comet(a - rotG, -0.2, 2.0, 0.5) * 3.0);',
    '    glyphBand(r, a, 5.98, 6.66, 40.0, rotG, 3.0, 0.3, 0.55);',
    '    if (r > 7.05 && r < 7.6) {',
    '      float pT = prog(0.12, 0.4);',
    '      if (pT > 0.0) {',
    '        float sec = TAU / 144.0, aa = a - rotA, kk = floor(aa / sec + 0.5), al = aa - kk * sec, k = mod(kk, 144.0);',
    '        float len = mod(k, 12.0) < 0.5 ? 0.42 : (mod(k, 3.0) < 0.5 ? 0.22 : 0.11);',
    '        float d = length(vec2(max(max(7.12 - r, r - 7.12 - len), 0.0), r * abs(sin(al))));',
    '        float f = fract((aa - 1.3) / TAU); float v = pT >= 1.0 ? 1.0 : step(f, pT);',
    '        ink(d, 0.014, v, 0.1);',
    '      }',
    '    }',
    '    if (r > 6.9 && r < 8.7) {',
    '      float ca = a - rotA * 2.0; vec3 cq = vec3(cos(ca) * 9.0, sin(ca) * 9.0, (r - 7.0) * 1.3 - uTime * 0.9);',
    '      float n = svNoise3(cq) * 0.62 + svNoise3(cq * 2.1 + 3.7) * 0.38;',
    '      float wisp = smoothstep(0.5, 0.8, n) * exp(-(r - 7.05) / 0.5) * smoothstep(6.95, 7.15, r);',
    '      acc += CRIM * wisp * (0.2 + 1.3 * E) * prog(0.2, 0.5);',
    '    }',
    '    if (abs(r - 7.0) < 0.7) for (int i = 0; i < 2; i++) {',
    '      float fi = float(i), ar = a - rotA;',
    '      float off = 0.22 * sin(ar * 13.0 - uTime * (2.4 + fi) + fi * 3.14);',
    '      float d = abs(r - 7.0 - off);',
    '      float ma = ar - uTime * (0.9 + fi * 0.5);',
    '      float m = smoothstep(0.55, 0.78, svNoise3(vec3(cos(ma) * 2.2, sin(ma) * 2.2, fi * 7.0 + uTime * 0.4)));',
    '      acc += (HOT * 0.7 + BLUE * 0.4 * fi) * (aaLine(d, 0.011) * 2.0 + exp(-d / 0.08) * 0.25) * m * E;',
    '    }',
    '    float halo = exp(-abs(r - 6.4) / 1.3) * 0.05 + exp(-r / 3.0) * 0.03;',
    '    float sa = uTime * 0.08 + r * 0.35, cs = cos(sa), sn = sin(sa);',
    '    float sw = texture2D(uNoise, (vec2(cs * P.x - sn * P.y, sn * P.x + cs * P.y) * 0.45 + vec2(0.0, uTime * 0.05)) * 0.125).r;',
    '    acc += CRIM * (halo + 0.07 * sw * sw * smoothstep(5.9, 2.5, r)) * prog(0.0, 0.6);',
    '  } else if (uLayer < 1.5) {',
    // ---- 가운데 원판: 구각형 · 마디 · 삼각형 · 끊어진 고리 · 바큇살 · 점선 고리
    '    float rotB = -0.055 * uTime - 0.6 * u * u;',
    '    poly(r, a, 9.0, 5.72, 0.035, rotB, 0.16, 0.42, 9.0, 0.15 + E * comet(a - rotB, 0.12, 3.0, 0.7) * 2.5);',
    '    float sec = TAU / 9.0, kk = floor((a - rotB) / sec + 0.5), va = kk * sec + rotB;',
    '    float dv = length(P - 5.72 * vec2(cos(va), sin(va)));',
    '    float pv = uSigil - 0.58 - 0.12 * fract(mod(kk, 9.0) * 0.618);',
    '    if (pv > 0.0) { float fl = exp(-pv * 8.0); ink(abs(dv - 0.36), 0.03, 1.0, 0.2 + 2.0 * fl); ink(abs(dv - 0.2), 0.012, 1.0, 0.1); ink(dv, 0.065, 1.0, 1.0 + 3.0 * fl); acc += BLUE * fl * exp(-dv / 0.3) * 0.8; }',
    '    poly(r, a, 3.0, 5.72, 0.028, rotB, 0.4, 0.38, 1.0, 0.1);',
    '    float rotC = 0.09 * uTime;',
    '    { float p = prog(0.25, 0.4); if (p > 0.0) { float hd; float v = sweepVis(a - rotC, 0.3, -1.0, p, hd);',
    '      float g = fract((a - rotC) / TAU * 9.0); float gap = smoothstep(0.03, 0.045, 0.5 - abs(g - 0.5));',
    '      ink(abs(r - 4.48), 0.032, v * gap, 0.15 + hd * 2.5 + E * comet(a - rotC, 0.3, 3.0, 0.2) * 3.0);',
    '      ink(abs(r - 4.64), 0.011, v, 0.05); } }',
    '    spokes(r, a, 18.0, 3.85, 5.2, 0.018, rotB, 0.3, 0.45, 0.08);',
    '    float rotD = -0.14 * uTime;',
    '    float dash = smoothstep(0.4, 0.47, fract((a - rotD) / TAU * 72.0));',
    '    ink(abs(r - 5.1), 0.02, dash * prog(0.45, 0.2), 0.1 + E * comet(a - rotD, -0.35, 2.0, 0.1) * 3.0);',
    '  } else {',
    // ---- 앞 원판: 안쪽 글자띠 · 칠각형 · 뜨거운 안 고리(푸른 심선) · 짧은 바큇살 · 중심의 세로 눈
    '    float rotF = 0.075 * uTime + 0.8 * u * u;',
    '    ring(r, a, 3.74, 0.04, -0.4, -1.0, 0.06, 0.34, rotF, 0.25 + E * comet(a - rotF, -0.25, 2.0, 0.3) * 3.5);',
    '    ring(r, a, 2.92, 0.026, -0.4, 1.0, 0.1, 0.34, rotF, 0.1);',
    '    glyphBand(r, a, 2.98, 3.66, 18.0, rotF, 11.0, 0.32, 0.45);',
    '    poly(r, a, 7.0, 2.82, 0.026, -0.12 * uTime, 0.28, 0.4, 7.0, 0.12);',
    '    ring(r, a, 1.30, 0.05, 1.57, 1.0, 0.2, 0.3, 0.0, 0.6 + E * comet(a, 0.4, 2.0, 0.0) * 3.0);',
    '    acc += BLUE * aaLine(abs(r - 1.30), 0.012) * prog(0.5, 0.3) * (0.5 + 0.5 * sin(uTime * 1.7));',
    '    float dash = smoothstep(0.35, 0.45, fract((a + 0.2 * uTime) / TAU * 28.0));',
    '    ink(abs(r - 1.56), 0.018, dash * prog(0.4, 0.3), 0.1);',
    '    spokes(r, a, 7.0, 0.62, 1.2, 0.02, -0.12 * uTime, 0.45, 0.3, 0.2);',
    '    float H = 0.92, W = 0.3, Rl = (H * H + W * W) / (2.0 * W), cc = Rl - W;',
    '    float dl = max(length(P - vec2(cc, 0.0)), length(P - vec2(-cc, 0.0))) - Rl;',
    '    float pl = prog(0.55, 0.3);',
    '    ink(abs(dl), 0.035, pl, 0.6 + 2.0 * uFlare);',
    '    if (dl < 0.0) acc += CRIM * 0.3 * pl * smoothstep(0.0, -0.25, dl) * (0.6 + 0.4 * sin(uTime * 2.0));',
    '    ink(length(vec2(P.x, max(abs(P.y) - 0.6, 0.0))), 0.02 + 0.03 * uFlare, pl, 1.5 + 4.0 * uFlare);',
    '    acc += HOT * exp(-r / 0.5) * 0.25 * pl * (1.0 + 3.0 * uFlare);',
    '  }',
    '  acc *= smoothstep(0.0, 0.06, uSigil + uFlare);',
    '  float wv = uWave.y * exp(-abs(r - uWave.x) * 2.2);',
    '  vec3 col = acc * (1.0 + uPulse + wv * 1.5) + CRIM * wv * 0.14 * step(uLayer, 0.5);',
    '  float m = max(col.r, max(col.g, col.b));',
    '  col = mix(col, m * vec3(1.0, 0.62, 0.48), clamp(uFlare * 0.2, 0.0, 0.3)) * (1.0 + 1.1 * uFlare);',
    '  col *= uGain * (1.0 - 0.9 * svFogFactor(vW));',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  var RIFT_FS = [
    'uniform float uTime, uCrack, uOpen, uCool, uGain, uPulse, uFlick, uDepthOnly; uniform sampler2D uNoise;',
    'varying vec2 vP; varying vec3 vW;',
    'const vec3 BW = vec3(0.78, 0.92, 1.7);',
    'float prof(float y){',
    '  float yn = clamp(y / 8.0, 0.0, 1.0);',
    '  float p = pow(max(sin(3.14159 * pow(yn, 0.8)), 0.0), 0.8);',
    '  return max(p, 0.4 * (1.0 - smoothstep(0.0, 0.3, yn))) * step(y, 8.0);',
    '}',
    'void main(){',
    '  vec2 P = vP; float y = P.y, open = uOpen;',
    '  float cx = (svNoise(vec2(y * 0.42, 3.7)) - 0.5) * 0.5 + (svNoise(vec2(y * 1.9, 8.1)) - 0.5) * 0.12;',
    '  float x = P.x - cx, side = x < 0.0 ? 0.0 : 1.0, pr = prof(y);',
    '  float jag = (texture2D(uNoise, vec2(y * 1.6, side * 4.3 + uTime * 0.3) * 0.125).g - 0.5) * 0.75',
    '    + (abs(fract(y * 2.4 + side * 0.37 + svNoise(vec2(y * 0.7, side + 2.0)) * 0.9) - 0.5) - 0.25) * 0.28;',
    '  float hw = open * pr * (1.6 + jag);',
    '  float d = hw - abs(x);',
    '  float ext = 4.25 * sqrt(uCrack);',
    '  float ymask = (1.0 - smoothstep(ext - 0.5, ext, abs(y - 4.0))) * smoothstep(-0.3, 0.1, y);',
    // 가장자리
    '  float ad = abs(d);',
    '  float lineK = exp(-ad / 0.025);',
    '  float rimIn = d > 0.0 ? exp(-d / 0.09) : 0.0;',
    '  float glowOut = d < 0.0 ? (exp(d / 0.16) * 0.32 + exp(d / 1.0) * 0.07) : 0.0;',
    '  float flow = 0.6 + 0.8 * svNoise(vec2(y * 2.3 - uTime * 3.2, side * 6.0 + 1.0));',
    '  vec3 hotC = mix(BW * 2.6, vec3(2.6, 0.8, 0.3), uCool);',
    '  vec3 rimC = mix(BW * 1.1, vec3(1.5, 0.09, 0.03), uCool);',
    '  float crackBoost = uCrack * (1.0 - open) * 1.6;',
    '  vec3 em = (hotC * lineK + rimC * (rimIn * 0.6 + glowOut)) * flow * ymask * (0.35 + 0.65 * smoothstep(0.0, 0.15, open) + crackBoost);',
    // 공기에 간 금
    '  if (d < 0.0 && d > -1.7 && open > 0.01) {',
    '    float n = svNoise(P * vec2(1.6, 0.9) + vec2(4.0, uTime * 0.05)), n2 = svNoise(P * vec2(3.5, 2.0) + 9.0);',
    '    float rd = (1.0 - abs(n * 2.0 - 1.0)) * (0.75 + 0.25 * n2);',
    '    float fr = smoothstep(0.9, 0.99, rd) * exp(d / 0.8) * smoothstep(0.0, 0.5, open) * ymask;',
    '    em += mix(vec3(1.6, 1.4, 2.4), vec3(2.2, 0.2, 0.06), uCool) * fr * (0.6 + 0.8 * svNoise(vec2(uTime * 4.0, y * 2.0)));',
    '  }',
    // 안쪽의 공허: 시차가 있는 소용돌이 층
    '  float mask = smoothstep(0.0, 0.04, d) * ymask;',
    '  if (uDepthOnly > 0.5) { if (mask < 0.5) discard; gl_FragColor = vec4(0.0); return; }',
    '  vec3 inner = vec3(0.0);',
    '  if (mask > 0.0) {',
    '    vec3 V = normalize(vW - cameraPosition);',
    '    vec2 par = V.xy / max(-V.z, 0.25);',
    '    for (int i = 0; i < 3; i++) {',
    '      float fi = float(i), D = 1.2 + fi * fi * 5.0;',
    '      vec2 q = vec2(x, y - 3.4) + par * D;',
    '      float rr = length(q), an = uTime * 0.1 * (1.0 + fi * 0.5) + 1.8 / (1.0 + rr * 0.6);',
    '      float c = cos(an), s = sin(an); vec2 q2 = vec2(c * q.x - s * q.y, s * q.x + c * q.y);',
    '      float n = texture2D(uNoise, (q2 * (0.55 - 0.1 * fi) + fi * 5.3) * 0.125).r;',
    '      float rid = pow(1.0 - abs(n * 2.0 - 1.0), 5.0);',
    '      inner += vec3(0.42, 0.022, 0.014) * rid * (0.22 / (1.0 + fi * 0.5));',
    '      vec2 g = q2 * 3.0 + fi * 17.0; float hs = svHash(floor(g));',
    '      float st = step(0.975, hs) * smoothstep(0.14, 0.0, length(fract(g) - 0.5));',
    '      inner += mix(vec3(1.2, 0.15, 0.05), BW, step(0.993, hs)) * st * 0.3 / (1.0 + fi);',
    '    }',
    '    inner += vec3(0.35, 0.02, 0.01) * exp(-abs(x) / 0.5) * smoothstep(0.0, 0.6, d) * 0.4;',
    '    inner *= smoothstep(0.0, 0.35, d);',
    '  }',
    '  float fogF = svFogFactor(vW);',
    '  vec3 col = (inner * mask + em) * uGain * (1.0 + uPulse) * uFlick * (1.0 - 0.9 * fogF) + svFogColor * fogF * mask;',
    '  gl_FragColor = vec4(col, mask * 0.98);',
    '}'
  ].join('\n');

  // 원뿔 빛기둥
  var SHAFT_VS = [
    'attribute float aL; attribute vec2 aK;',
    'varying vec3 vN, vW; varying float vL; varying vec2 vK;',
    'void main(){ vL = aL; vK = aK; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }'
  ].join('\n');
  var SHAFT_FS = [
    'uniform float uTime, uSig, uRup; uniform sampler2D uNoise;',
    'varying vec3 vN, vW; varying float vL; varying vec2 vK;',
    'void main(){',
    '  vec3 V = normalize(cameraPosition - vW);',
    '  float f = abs(dot(normalize(vN), V)); float soft = f * f * sqrt(f);',
    '  float n = texture2D(uNoise, vec2(vW.x + vW.z * 0.6, vW.y - uTime * 1.1) * 0.028 + vK.y).r * 1.4 - 0.2;',
    '  float n2 = texture2D(uNoise, vec2(vW.z - uTime * 0.4, vW.y + vW.x * 0.5) * 0.09).g;',
    '  float dust = 0.35 + 1.1 * n * (0.55 + 0.45 * n2);',
    '  float along = smoothstep(0.0, 0.06, vL) * pow(1.0 - vL, 1.6);',
    '  float gain = vK.x < 0.5 ? uSig : uRup;',
    '  float br = 0.7 + 0.3 * sin(uTime * 1.3 + vK.y * 20.0);',
    '  vec3 c = mix(vec3(1.2, 0.17, 0.07), vec3(1.35, 0.35, 0.16), vK.x);',
    '  gl_FragColor = vec4(c * soft * dust * along * gain * br * (1.0 - svFogFactor(vW)), 1.0);',
    '}'
  ].join('\n');

  // 인장 궤도 입자
  var ORBIT_VS = [
    'attribute vec4 aS, aB;',
    'uniform float uTime, uEnergy, uPx, uGain; uniform vec3 uC;',
    'varying float vI, vH; varying vec3 vW;',
    'void main(){',
    '  float ang = aS.z + aS.y * uTime, R = aS.x + 0.05 * sin(uTime * 2.3 + aB.w * 40.0), b = aB.z;',
    '  if (aB.x > 0.5) { float f = fract(uTime * 0.18 + aB.w); R = aS.x * (1.0 - f * 0.92); ang += 2.5 * f * f; b *= smoothstep(0.0, 0.1, f) * (1.0 - smoothstep(0.85, 1.0, f)); }',
    '  vec3 p = uC + vec3(cos(ang) * R, sin(ang) * R, aS.w);',
    '  vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;',
    '  float sz = aB.y * uPx / -mv.z;',
    '  gl_PointSize = clamp(sz, 1.5, 18.0);',
    '  vI = b * uEnergy * uGain * min(1.0, sz * sz / 2.25); vH = b; vW = p;',
    '}'
  ].join('\n');
  var ORBIT_FS = [
    'varying float vI, vH; varying vec3 vW;',
    'void main(){',
    '  float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); a *= a;',
    '  vec3 c = mix(vec3(2.2, 0.16, 0.05), vec3(3.2, 1.4, 0.7), vH * vH);',
    '  gl_FragColor = vec4(c * a * vI * (1.0 - svFogFactor(vW)), 1.0);',
    '}'
  ].join('\n');

  // 선분 꼬리 입자 (끌림 · 불티) 공용 조각
  var STREAK_FS = [
    'varying float vI; varying vec3 vC, vW;',
    'void main(){ gl_FragColor = vec4(vC * vI * (1.0 - svFogFactor(vW)), 1.0); }'
  ].join('\n');
  var ATTRACT_VS = [
    'attribute vec3 aEnd; attribute vec4 aT; attribute float aTail;',
    'uniform float uTime, uT0, uAmt; uniform vec3 uC;',
    'varying float vI; varying vec3 vC, vW;',
    'void main(){',
    '  float p = (uTime - uT0 - aT.x) / aT.y, f = fract(p), vis = step(0.0, p);',
    '  float ft = max(f - aTail * (0.008 + 0.016 * f), 0.0), e = pow(ft, 1.7);',
    '  vec3 q = mix(position - uC, aEnd - uC, e);',
    '  float an = aT.z * (1.0 - e), c = cos(an), s = sin(an);',
    '  q.xy = vec2(c * q.x - s * q.y, s * q.x + c * q.y);',
    '  vec3 w = uC + q; vW = w;',
    '  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);',
    '  vI = vis * smoothstep(0.0, 0.15, f) * (1.0 - smoothstep(0.88, 1.0, f)) * uAmt * aT.w * (1.0 - aTail * 0.85);',
    '  vC = mix(vec3(1.6, 0.3, 0.05), vec3(2.6, 0.9, 0.35), e);',
    '}'
  ].join('\n');
  var SPARK_VS = [
    'attribute vec3 aV; attribute vec4 aT; attribute float aTail;',
    'uniform float uTime, uGain, uGround, uCool;',
    'varying float vI; varying vec3 vC, vW;',
    'void main(){',
    '  float age = uTime - aT.x, vis = step(0.0, age) * step(age, aT.y);',
    '  float a2 = max(age - aTail * 0.035, 0.0), k = aT.z;',
    '  vec3 p = position + aV * (1.0 - exp(-k * a2)) / k + vec3(0.0, -3.6, 0.0) * a2 * a2;',
    '  p.y = max(p.y, uGround + 0.04);',
    '  vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);',
    '  float lf = clamp(age / aT.y, 0.0, 1.0), heat = exp(-age * 2.2);',
    '  vI = vis * pow(1.0 - lf, 1.4) * aT.w * uGain * (1.0 - aTail * 0.7);',
    '  vec3 hot = mix(vec3(2.4, 2.8, 4.5), vec3(3.5, 1.6, 0.7), uCool);',
    '  vC = mix(vec3(1.8, 0.14, 0.04), hot, heat);',
    '}'
  ].join('\n');

  // 파편 (인스턴스, 불투명)
  var SHARD_VS = [
    'attribute vec3 aBary, aO, aV; attribute vec4 aR, aS;',
    'uniform float uTime, uGround;',
    'varying vec3 vB, vW; varying float vHeat;',
    'vec3 rotAx(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }',
    'void main(){',
    '  float age = uTime - aS.x, alive = step(0.0, age) * step(age, aS.y);',
    '  float sc = aS.z * alive * (1.0 - smoothstep(aS.y * 0.6, aS.y, age));',
    '  vec3 lp = rotAx(position * sc, normalize(aR.xyz), aR.w * age + aS.w * 6.28);',
    '  vec3 c = aO + aV * (1.0 - exp(-1.3 * age)) / 1.3 + vec3(0.0, -2.6, 0.0) * age * age;',
    '  c.y = max(c.y, uGround + 0.06);',
    '  vec3 w = c + lp; vW = w; vB = aBary; vHeat = exp(-age * 1.4);',
    '  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);',
    '}'
  ].join('\n');
  var SHARD_FS = [
    'uniform float uGain, uCool; uniform vec3 uL;',
    'varying vec3 vB, vW; varying float vHeat;',
    'void main(){',
    '  vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));',
    '  vec3 L = normalize(uL - vW); float dif = abs(dot(n, L));',
    '  float e = min(vB.x, min(vB.y, vB.z)), edge = exp(-e / 0.07);',
    '  vec3 hot = mix(vec3(2.0, 2.4, 3.8), vec3(3.0, 0.7, 0.2), uCool);',
    '  vec3 col = vec3(0.012, 0.008, 0.008) + vec3(0.9, 0.08, 0.03) * dif * 0.5 * uGain + hot * edge * (0.12 + 0.9 * vHeat) * uGain;',
    '  gl_FragColor = vec4(svFog(col, vW), 1.0);',
    '}'
  ].join('\n');

  // 바닥으로 흘러나오는 연기 (인스턴스 빌보드)
  var SMOKE_VS = [
    'attribute vec4 aA, aB;',
    'uniform float uTime, uT0; uniform vec3 uBase;',
    'varying vec2 vUv; varying float vA, vSeed, vAge; varying vec3 vW;',
    'void main(){',
    '  float tt = uTime - uT0 - aB.y * aB.x, age = mod(max(tt, 0.0), aB.x), k = age / aB.x;',
    '  vec3 c = uBase + vec3(aA.x + aA.z * k * aB.w * 2.2, aA.y + k * 1.1, k * aB.w * 4.0);',
    '  float size = aB.z * (0.55 + 1.3 * k);',
    '  float ro = aA.w * 6.28 + age * 0.15 * (aA.w - 0.5), cr = cos(ro), sr = sin(ro);',
    '  vec2 cp = vec2(cr * position.x - sr * position.y, sr * position.x + cr * position.y) * size;',
    '  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);',
    '  vec3 w = c + R * cp.x + U * cp.y; vW = w;',
    '  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);',
    '  vUv = position.xy + 0.5; vSeed = aA.w; vAge = k;',
    '  vA = step(0.0, tt) * sin(3.14159 * k) * smoothstep(0.0, 0.15, k);',
    '}'
  ].join('\n');
  var SMOKE_FS = [
    'uniform sampler2D uNoise; uniform float uAmt, uGlow; uniform vec3 uRift;',
    'varying vec2 vUv; varying float vA, vSeed, vAge; varying vec3 vW;',
    'void main(){',
    '  vec4 n = texture2D(uNoise, vUv * 0.55 + vec2(vSeed * 3.7, vSeed * 1.3 - vAge * 0.3));',
    '  float m = smoothstep(0.5, 0.12, length(vUv - 0.5));',
    '  float den = m * smoothstep(0.3, 0.75, n.r * 0.65 + n.g * 0.45) * vA * uAmt;',
    '  if (den < 0.004) discard;',
    '  float dr = length(vW - uRift);',
    '  vec3 lit = vec3(0.012, 0.007, 0.006) + vec3(1.1, 0.07, 0.025) * exp(-dr / 2.6) * uGlow * (0.6 + 0.6 * n.b);',
    '  float fogF = svFogFactor(vW);',
    '  vec3 col = mix(lit, svFogColor, fogF);',
    '  gl_FragColor = vec4(col * den, den * 0.7);',
    '}'
  ].join('\n');

  SV.register('ritual', {
    order: 70,
    build: function (ctx) {
      var THREE = ctx.THREE, lib = ctx.lib, L = ctx.layout, T = ctx.times, scene = ctx.scene;
      var ss = lib.ss, clamp = lib.clamp, pulse = lib.pulse, n1 = lib.noise1;
      var NG = lib.NOISE_GLSL + '\n' + lib.FOG_GLSL + '\n';
      var FOG = lib.fogUniforms();
      var SG = L.sigil, RU = L.rupture;
      var gy = lib.terrainH(RU.x, RU.z);
      var root = new THREE.Group(); root.name = 'ritual';
      scene.add(root);
      var rand = lib.rng(7070);

      function shaderMat(o) {
        return new THREE.ShaderMaterial({
          uniforms: o.uniforms, vertexShader: o.vs, fragmentShader: NG + o.fs,
          transparent: o.transparent !== false, depthWrite: !!o.depthWrite, depthTest: true,
          blending: o.blending !== undefined ? o.blending : THREE.AdditiveBlending, side: o.side || THREE.FrontSide
        });
      }

      // ==============================================================
      // 1. 인장 — 세 겹의 원판
      // ==============================================================
      var SU = { uTime: { value: 0 }, uSigil: { value: 0 }, uEnergy: { value: 0 }, uPulse: { value: 0 }, uFlare: { value: 0 },
        uGain: { value: 0 }, uWave: { value: new THREE.Vector2(0, 0) }, uNoise: { value: lib.noiseTexture() } };
      var sigilLayers = [];
      [[0, 8.7, -0.75], [1, 6.3, 0.0], [2, 4.1, 0.55]].forEach(function (d) {
        var u = Object.assign({ uLayer: { value: d[0] }, uRMax: { value: d[1] } }, SU, FOG);
        var m = new THREE.Mesh(new THREE.PlaneGeometry(d[1] * 2, d[1] * 2), shaderMat({ uniforms: u, vs: SIGIL_VS, fs: SIGIL_FS }));
        m.position.set(SG.x, SG.y, SG.z + d[2]);
        m.frustumCulled = false;
        root.add(m); sigilLayers.push(m);
      });

      // 궤도 입자 (고리를 따라 도는 에너지 흐름)
      var ORB = [[7.0, -0.75, 0.16, 1.0], [5.86, -0.75, -0.2, 0.7], [4.48, 0, 0.3, 0.8], [5.1, 0, -0.14, 0.5],
        [3.74, 0.55, -0.25, 0.9], [2.92, 0.55, 0.35, 0.6], [1.3, 0.55, 0.5, 0.6]];
      var wsum = ORB.reduce(function (a, o) { return a + o[3]; }, 0);
      var NO = 3200, oS = new Float32Array(NO * 4), oB = new Float32Array(NO * 4);
      for (var i = 0; i < NO; i++) {
        var pick = rand() * wsum, ri = 0;
        while (ri < ORB.length - 1 && pick > ORB[ri][3]) { pick -= ORB[ri][3]; ri++; }
        var O = ORB[ri], sink = rand() < 0.13;
        var bunch = Math.floor(rand() * 5), off = Math.pow(rand(), 1.3) * 1.1, dir = O[2] > 0 ? 1 : -1;
        var ph = (bunch / 5) * Math.PI * 2 + ri * 1.7 - dir * off;
        oS[i * 4] = sink ? 2 + rand() * 5.2 : O[0] + (rand() - 0.5) * 0.12 * (1 + off * 2);
        oS[i * 4 + 1] = sink ? (0.4 + rand() * 0.6) * (rand() < 0.5 ? 1 : -1) : O[2] * (1 + (rand() - 0.5) * 0.08) * 1.6;
        oS[i * 4 + 2] = sink ? rand() * 6.283 : ph;
        oS[i * 4 + 3] = O[1] + (rand() - 0.5) * 0.35;
        oB[i * 4] = sink ? 1 : 0;
        oB[i * 4 + 1] = 0.05 + rand() * 0.1;
        oB[i * 4 + 2] = sink ? 0.5 + rand() * 0.5 : Math.pow(1 - off / 1.1, 1.5) * (0.6 + rand() * 0.6);
        oB[i * 4 + 3] = rand();
      }
      var og = new THREE.BufferGeometry();
      og.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NO * 3), 3));
      og.setAttribute('aS', new THREE.BufferAttribute(oS, 4));
      og.setAttribute('aB', new THREE.BufferAttribute(oB, 4));
      var OU = Object.assign({ uTime: SU.uTime, uEnergy: { value: 0 }, uPx: { value: 500 }, uGain: { value: 0 },
        uC: { value: new THREE.Vector3(SG.x, SG.y, SG.z) } }, FOG);
      var orbit = new THREE.Points(og, shaderMat({ uniforms: OU, vs: ORBIT_VS, fs: ORBIT_FS }));
      orbit.frustumCulled = false; root.add(orbit);

      // 끌려 드는 입자 (선분 꼬리)
      var NA = 1000, aP = new Float32Array(NA * 6), aE = new Float32Array(NA * 6), aT = new Float32Array(NA * 8), aTl = new Float32Array(NA * 2);
      for (i = 0; i < NA; i++) {
        var sx, sy, sz, tries = 0;
        do {
          sx = (rand() * 2 - 1) * 40; sz = -52 + rand() * 47; sy = 0.3 + Math.pow(rand(), 1.4) * 22;
          tries++;
        } while (tries < 8 && Math.sqrt(sx * sx + (sy - SG.y) * (sy - SG.y) + (sz - SG.z) * (sz - SG.z)) < 8);
        var O2 = ORB[Math.floor(rand() * ORB.length)], ea = rand() * 6.283, er = O2[0] + (rand() - 0.5) * 0.3;
        var ex = SG.x + Math.cos(ea) * er, ey = SG.y + Math.sin(ea) * er, ez = SG.z + O2[1];
        var dl = rand() * 3.0, du = 1.3 + rand() * 1.5, sp = (rand() - 0.5) * 3.2, br = 0.5 + rand();
        for (var e = 0; e < 2; e++) {
          var j = i * 2 + e;
          aP[j * 3] = sx; aP[j * 3 + 1] = sy; aP[j * 3 + 2] = sz;
          aE[j * 3] = ex; aE[j * 3 + 1] = ey; aE[j * 3 + 2] = ez;
          aT[j * 4] = dl; aT[j * 4 + 1] = du; aT[j * 4 + 2] = sp; aT[j * 4 + 3] = br;
          aTl[j] = e;
        }
      }
      var ag = new THREE.BufferGeometry();
      ag.setAttribute('position', new THREE.BufferAttribute(aP, 3));
      ag.setAttribute('aEnd', new THREE.BufferAttribute(aE, 3));
      ag.setAttribute('aT', new THREE.BufferAttribute(aT, 4));
      ag.setAttribute('aTail', new THREE.BufferAttribute(aTl, 1));
      var AU = Object.assign({ uTime: SU.uTime, uT0: { value: T.attract[0] }, uAmt: { value: 0 }, uC: OU.uC }, FOG);
      var attract = new THREE.LineSegments(ag, shaderMat({ uniforms: AU, vs: ATTRACT_VS, fs: STREAK_FS }));
      attract.frustumCulled = false; root.add(attract);

      // ==============================================================
      // 2. 차원의 균열
      // ==============================================================
      var RUU = Object.assign({ uTime: SU.uTime, uCrack: { value: 0 }, uOpen: { value: 0 }, uCool: { value: 0 }, uGain: { value: 0 },
        uPulse: { value: 0 }, uFlick: { value: 1 }, uDepthOnly: { value: 0 }, uNoise: SU.uNoise }, FOG);
      var rg = new THREE.PlaneGeometry(6.6, 9.6, 1, 1); rg.translate(0, 4.4, 0);
      var riftMat = shaderMat({ uniforms: RUU, vs: SIGIL_VS, fs: RIFT_FS, blending: THREE.CustomBlending });
      riftMat.blendSrc = THREE.OneFactor; riftMat.blendDst = THREE.OneMinusSrcAlphaFactor; riftMat.blendEquation = THREE.AddEquation;
      var rift = new THREE.Mesh(rg, riftMat);
      rift.position.set(RU.x, gy - 0.05, RU.z);
      rift.frustumCulled = false; root.add(rift);
      // 공허의 깊이만 쓰는 판 (사자의 첫 자리보다 조금 뒤) — 피사계 심도가 공허를 먼 하늘로 보고 번지게 하지 않도록
      var RDU = Object.assign({}, RUU, { uDepthOnly: { value: 1 } });
      var riftDepthMat = new THREE.ShaderMaterial({ uniforms: RDU, vertexShader: SIGIL_VS, fragmentShader: NG + RIFT_FS, colorWrite: false, depthWrite: true });
      var riftDepth = new THREE.Mesh(rg, riftDepthMat);
      riftDepth.position.set(RU.x, gy - 0.05, RU.z - 0.45);
      riftDepth.frustumCulled = false; root.add(riftDepth);
      var riftCenter = new THREE.Vector3(RU.x, gy + 3.4, RU.z);

      function profJS(y) {
        var yn = clamp(y / 8, 0, 1), p = Math.pow(Math.max(Math.sin(Math.PI * Math.pow(yn, 0.8)), 0), 0.8);
        return Math.max(p, 0.4 * (1 - ss(0, 0.3, yn)));
      }

      // 불티 (선분 꼬리)
      var NSP = 700, spP = new Float32Array(NSP * 6), spV = new Float32Array(NSP * 6), spT = new Float32Array(NSP * 8), spTl = new Float32Array(NSP * 2);
      for (i = 0; i < NSP; i++) {
        var r0 = rand(), birth, open, life;
        if (r0 < 0.42) { birth = T.rupture[0] + rand() * 0.14; open = 0.15; life = 0.8 + rand() * 1.6; }
        else if (r0 < 0.58) { birth = T.shakes[1][0] + rand() * 0.1; open = 0.95; life = 0.7 + rand() * 1.3; }
        else if (r0 < 0.66) { birth = T.ruptureCrack + rand() * 0.25; open = 0.02; life = 0.4 + rand() * 0.6; }
        else { birth = T.rupture[0] + 0.2 + rand() * 10.2; open = 1; life = 0.6 + rand() * 1.4; }
        var yy = 0.2 + rand() * 7.4, side = rand() < 0.5 ? -1 : 1, hw = profJS(yy) * 1.6 * open;
        var ox = RU.x + side * hw * (0.85 + rand() * 0.2), oy = gy + yy, oz = RU.z + 0.05;
        var spd = r0 < 0.58 ? 4 + rand() * 9 : 1.5 + rand() * 4;
        var vx = side * (0.4 + rand()) * spd, vy = (rand() - 0.3) * spd * 0.7, vz = (0.2 + rand() * 0.9) * spd * 0.7;
        var drag = 0.6 + rand() * 1.4, bright = r0 < 0.66 ? 0.8 + rand() * 1.2 : 0.4 + rand() * 0.8;
        for (e = 0; e < 2; e++) {
          j = i * 2 + e;
          spP[j * 3] = ox; spP[j * 3 + 1] = oy; spP[j * 3 + 2] = oz;
          spV[j * 3] = vx; spV[j * 3 + 1] = vy; spV[j * 3 + 2] = vz;
          spT[j * 4] = birth; spT[j * 4 + 1] = life; spT[j * 4 + 2] = drag; spT[j * 4 + 3] = bright;
          spTl[j] = e;
        }
      }
      var spg = new THREE.BufferGeometry();
      spg.setAttribute('position', new THREE.BufferAttribute(spP, 3));
      spg.setAttribute('aV', new THREE.BufferAttribute(spV, 3));
      spg.setAttribute('aT', new THREE.BufferAttribute(spT, 4));
      spg.setAttribute('aTail', new THREE.BufferAttribute(spTl, 1));
      var SPU = Object.assign({ uTime: SU.uTime, uGain: { value: 0 }, uGround: { value: gy }, uCool: RUU.uCool }, FOG);
      var sparks = new THREE.LineSegments(spg, shaderMat({ uniforms: SPU, vs: SPARK_VS, fs: STREAK_FS }));
      sparks.frustumCulled = false; root.add(sparks);

      // 파편 (납작한 사면체, 인스턴스)
      var sv = [[0, 0.5, 0], [-0.18, -0.3, 0.03], [0.2, -0.25, -0.02], [0.02, -0.05, 0.1]];
      var faces = [[0, 1, 2], [0, 2, 3], [0, 3, 1], [1, 3, 2]], spos = [], sbar = [];
      faces.forEach(function (f) {
        for (var k = 0; k < 3; k++) { spos.push(sv[f[k]][0], sv[f[k]][1], sv[f[k]][2]); sbar.push(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0); }
      });
      var NSH = 110, shg = new THREE.InstancedBufferGeometry();
      shg.setAttribute('position', new THREE.Float32BufferAttribute(spos, 3));
      shg.setAttribute('aBary', new THREE.Float32BufferAttribute(sbar, 3));
      var shO = new Float32Array(NSH * 3), shV = new Float32Array(NSH * 3), shR = new Float32Array(NSH * 4), shS = new Float32Array(NSH * 4);
      for (i = 0; i < NSH; i++) {
        var second = rand() < 0.3, yy2 = 0.4 + rand() * 7, sd = rand() < 0.5 ? -1 : 1;
        var hw2 = profJS(yy2) * 1.6 * (second ? 0.95 : 0.25);
        shO[i * 3] = RU.x + sd * hw2; shO[i * 3 + 1] = gy + yy2; shO[i * 3 + 2] = RU.z + 0.1;
        var s2 = 3 + rand() * 7;
        shV[i * 3] = sd * (0.3 + rand()) * s2; shV[i * 3 + 1] = (rand() - 0.2) * s2 * 0.6; shV[i * 3 + 2] = (0.3 + rand()) * s2 * 0.6;
        shR[i * 4] = rand() - 0.5; shR[i * 4 + 1] = rand() - 0.5; shR[i * 4 + 2] = rand() - 0.5; shR[i * 4 + 3] = (rand() - 0.5) * 16;
        shS[i * 4] = (second ? T.shakes[1][0] : T.rupture[0]) + rand() * 0.15;
        shS[i * 4 + 1] = 1.2 + rand() * 1.8;
        shS[i * 4 + 2] = 0.07 + Math.pow(rand(), 2.5) * 0.38;
        shS[i * 4 + 3] = rand();
      }
      shg.setAttribute('aO', new THREE.InstancedBufferAttribute(shO, 3));
      shg.setAttribute('aV', new THREE.InstancedBufferAttribute(shV, 3));
      shg.setAttribute('aR', new THREE.InstancedBufferAttribute(shR, 4));
      shg.setAttribute('aS', new THREE.InstancedBufferAttribute(shS, 4));
      shg.instanceCount = NSH;
      var SHU = Object.assign({ uTime: SU.uTime, uGround: { value: gy }, uGain: { value: 0 }, uCool: RUU.uCool, uL: { value: riftCenter } }, FOG);
      var shards = new THREE.Mesh(shg, shaderMat({ uniforms: SHU, vs: SHARD_VS, fs: SHARD_FS, transparent: false, depthWrite: true,
        blending: THREE.NormalBlending, side: THREE.DoubleSide }));
      shards.frustumCulled = false; root.add(shards);

      // 연기 (균열 바닥에서 흘러나온다)
      var NSM = 16, smg = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
      smg.index = quad.index; smg.setAttribute('position', quad.attributes.position);
      var smA = new Float32Array(NSM * 4), smB = new Float32Array(NSM * 4);
      for (i = 0; i < NSM; i++) {
        smA[i * 4] = (rand() - 0.5) * 1.6; smA[i * 4 + 1] = 0.3 + rand() * 0.9; smA[i * 4 + 2] = (rand() - 0.5) * 2; smA[i * 4 + 3] = rand();
        smB[i * 4] = 3.2 + rand() * 2.4; smB[i * 4 + 1] = rand(); smB[i * 4 + 2] = 1.8 + rand() * 1.8; smB[i * 4 + 3] = 0.6 + rand() * 0.8;
      }
      smg.setAttribute('aA', new THREE.InstancedBufferAttribute(smA, 4));
      smg.setAttribute('aB', new THREE.InstancedBufferAttribute(smB, 4));
      smg.instanceCount = NSM;
      var SMU = Object.assign({ uTime: SU.uTime, uT0: { value: T.rupture[0] - 0.1 }, uBase: { value: new THREE.Vector3(RU.x, gy, RU.z + 0.2) },
        uNoise: { value: lib.noiseTexture() }, uAmt: { value: 0 }, uGlow: { value: 0 }, uRift: { value: riftCenter } }, FOG);
      var smokeMat = shaderMat({ uniforms: SMU, vs: SMOKE_VS, fs: SMOKE_FS, blending: THREE.CustomBlending });
      smokeMat.blendSrc = THREE.OneFactor; smokeMat.blendDst = THREE.OneMinusSrcAlphaFactor; smokeMat.blendEquation = THREE.AddEquation;
      var smoke = new THREE.Mesh(smg, smokeMat);
      smoke.frustumCulled = false; root.add(smoke);

      // ==============================================================
      // 3. 빛기둥 (원뿔을 하나로 합친다)
      // ==============================================================
      var cones = [], up = new THREE.Vector3(0, -1, 0), qq = new THREE.Quaternion(), dv = new THREE.Vector3();
      function cone(ax, ay, az, bx, by, bz, r0, r1, kind, seed) {
        var a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz), len = a.distanceTo(b);
        var g = new THREE.CylinderGeometry(r0, r1, len, 20, 1, true);
        g.translate(0, -len / 2, 0);
        var pa = g.attributes.position, n = pa.count, al = new Float32Array(n), ak = new Float32Array(n * 2);
        for (var k = 0; k < n; k++) { al[k] = -pa.getY(k) / len; ak[k * 2] = kind; ak[k * 2 + 1] = seed; }
        g.setAttribute('aL', new THREE.BufferAttribute(al, 1));
        g.setAttribute('aK', new THREE.BufferAttribute(ak, 2));
        g.deleteAttribute('uv');
        dv.subVectors(b, a).normalize(); qq.setFromUnitVectors(up, dv);
        g.applyQuaternion(qq); g.translate(a.x, a.y, a.z);
        cones.push(g);
      }
      for (i = 0; i < 10; i++) {
        var ang = -Math.PI * 0.5 + (i < 5 ? -1 : 1) * (0.55 + (i % 5) * 0.5) + (rand() - 0.5) * 0.2, rr = 2.5 + rand() * 4;   // 균열 정면은 비운다
        var cxp = SG.x + Math.cos(ang) * rr, cyp = SG.y + Math.sin(ang) * rr, czp = SG.z + 0.2;
        var reach = 16 + rand() * 9;
        var dx2 = Math.cos(ang) * 0.75, dy2 = Math.sin(ang) * 0.75 - 0.15, dz2 = 0.7;
        var dl2 = Math.sqrt(dx2 * dx2 + dy2 * dy2 + dz2 * dz2);
        cone(cxp, cyp, czp, cxp + dx2 / dl2 * reach, cyp + dy2 / dl2 * reach, czp + dz2 / dl2 * reach, 0.25 + rand() * 0.3, 2.2 + rand() * 2.2, 0, rand());
      }
      cone(RU.x - 1.3, gy + 2.4, RU.z + 0.3, RU.x - 10, gy - 1.5, RU.z + 9, 0.5, 3.6, 1, 0.31);       // 균열 양옆으로 새는 빛
      cone(RU.x + 1.3, gy + 2.8, RU.z + 0.3, RU.x + 10.5, gy - 1.2, RU.z + 8, 0.5, 3.4, 1, 0.77);
      var SHU2 = Object.assign({ uTime: SU.uTime, uSig: { value: 0 }, uRup: { value: 0 }, uNoise: SU.uNoise }, FOG);
      var shafts = new THREE.Mesh(lib.merge(cones), shaderMat({ uniforms: SHU2, vs: SHAFT_VS, fs: SHAFT_FS }));
      shafts.frustumCulled = false; root.add(shafts);
      cones.forEach(function (g) { g.dispose(); });

      // ==============================================================
      // 4. 조명
      // ==============================================================
      var sigLight = new THREE.PointLight(0xff2010, 0, 60, 2);
      sigLight.position.set(SG.x, SG.y, SG.z + 1.2);
      var rupLight = new THREE.PointLight(0xc8dcff, 0, 32, 2);
      rupLight.position.set(RU.x, gy + 3.0, RU.z + 1.0);
      var spot = new THREE.SpotLight(0xff4a1e, 0, 60, 0.56, 0.55, 1.2);
      spot.position.set(RU.x, gy + 5.6, RU.z - 3.8);
      spot.target.position.set(RU.x, gy, RU.z + 12.2);
      spot.castShadow = true;
      spot.shadow.mapSize.set(1024, 1024);
      spot.shadow.camera.near = 2; spot.shadow.camera.far = 42;
      spot.shadow.bias = -0.0005; spot.shadow.normalBias = 0.03;
      spot.shadow.camera.layers.enableAll();              // 사자 본체(레이어 1)도 그림자를 드리운다
      [sigLight, rupLight, spot].forEach(function (l) { l.layers.enableAll(); root.add(l); });
      root.add(spot.target);
      var cRupHot = new THREE.Color(0.75, 0.86, 1.0), cRupCool = new THREE.Color(1.0, 0.22, 0.07);

      // ==============================================================
      // 5. 균열 둘레의 끊어진 불꽃 고리
      // ==============================================================
      var fires = [];
      [-25, 8, 38, 62, 118, 142, 172, 205].forEach(function (deg, k) {
        var th = deg * Math.PI / 180, R = 5.4 + rand() * 1.4;
        var f = ctx.fire.add({ x: RU.x + Math.cos(th) * R, z: RU.z - Math.sin(th) * R * 0.75 - 0.6, w: 0.9 + rand() * 0.6, h: 1.4 + rand() * 1.3,
          seed: 40 + k * 2.3, intensity: 0.85, group: 'ritual' });
        f.userData.svGain = 0;
        fires.push({ m: f, t0: 13.0 + k * 0.17 + rand() * 0.1 });
      });

      // 강조 단어와 큰 사건에 맞춰 퍼지는 파동 [시각, 세기]
      var WAVES = T.emphasis.map(function (e) { return [e[0], e[1]]; }).concat([[T.rupture[0], 0.9], [T.eyeFlare, 1.4]]);
      WAVES.sort(function (a, b) { return a[0] - b[0]; });
      var dbs = new THREE.Vector2();

      return {
        update: function (t, s) {
          var live = 1 - s.cut, gain = s.reveal * live;
          SU.uTime.value = t;
          // ---- 인장
          var flare = ss(T.eyeFlare, T.eyeFlare + 0.33, t) + 0.5 * s.flash;
          SU.uSigil.value = s.sigil; SU.uEnergy.value = s.sigilEnergy;
          SU.uPulse.value = 0.45 * s.voice + 0.9 * s.emphasis + 0.6 * pulse(t, T.rupture[0], 0.04, 0.5);
          var close = ss(16.8, 19.5, t);                                  // 망원으로 당기면 인장이 화면을 채우니 밝기를 낮춘다
          SU.uFlare.value = flare; SU.uGain.value = gain * (0.8 - 0.42 * close);
          var wr = 0, wa = 0;
          for (var k = 0; k < WAVES.length; k++) {
            var age = t - WAVES[k][0];
            if (age >= 0 && age < 2.0) { wr = 0.8 + age * 8.5; wa = Math.exp(-age * 2.2) * WAVES[k][1]; }
          }
          SU.uWave.value.set(wr, wa);
          var sigOn = (s.sigil > 0.0001 || flare > 0) && live > 0;
          for (k = 0; k < sigilLayers.length; k++) sigilLayers[k].visible = sigOn;

          ctx.renderer.getDrawingBufferSize(dbs);
          OU.uPx.value = dbs.y / (2 * Math.tan(s.camera.fov * Math.PI / 360));
          OU.uEnergy.value = s.sigilEnergy * (1 + 0.5 * s.voice + 0.8 * s.emphasis + 2 * flare);
          OU.uGain.value = gain;
          orbit.visible = s.sigilEnergy > 0.0001 && live > 0;
          AU.uAmt.value = s.attract * gain * 1.4;
          attract.visible = t > T.attract[0] && s.attract > 0.001 && live > 0;

          // ---- 균열
          var open = s.rupture * (1 + 0.03 * Math.sin(t * 1.3) + 0.05 * s.voice + 0.04 * s.emphasis);
          var fl = lib.flicker(t, 5.1);
          RUU.uCrack.value = s.ruptureCrack; RUU.uOpen.value = open;
          RUU.uCool.value = ss(14.55, 16.6, t);
          RUU.uGain.value = gain;
          RUU.uPulse.value = 0.3 * s.voice + 0.6 * s.emphasis + 1.2 * pulse(t, T.rupture[0], 0.03, 0.35) + 0.6 * pulse(t, T.shakes[1][0], 0.03, 0.3) + 2 * flare;
          RUU.uFlick.value = 0.82 + 0.18 * fl + 0.25 * s.ruptureCrack * (1 - s.rupture) * (0.5 + 0.5 * Math.sin(t * 60));
          rift.visible = s.ruptureCrack > 0.0001 && live > 0; riftDepth.visible = s.rupture > 0.001 && live > 0;
          SPU.uGain.value = gain; sparks.visible = t > T.ruptureCrack && live > 0;
          SHU.uGain.value = gain; shards.visible = t > T.rupture[0] && t < T.shakes[1][0] + 3.5 && live > 0;
          SMU.uAmt.value = s.rupture * live; SMU.uGlow.value = gain * (0.8 + 0.3 * s.voice + 0.5 * s.emphasis);
          smoke.visible = s.rupture > 0.001 && live > 0;

          // ---- 빛기둥
          SHU2.uSig.value = ss(0.45, 1.0, s.sigil) * gain * (1 - 0.75 * close) * (0.55 + 0.25 * s.sigilEnergy + 0.3 * s.voice + 0.6 * s.emphasis + 1.5 * flare);
          SHU2.uRup.value = s.rupture * gain * (1 - 0.6 * close) * (0.45 + 0.2 * fl + 0.3 * s.emphasis);
          shafts.visible = (s.sigil > 0.001 || s.rupture > 0.001) && live > 0;

          // ---- 조명
          sigLight.intensity = 2.6 * s.sigil * gain * (0.6 + 0.3 * s.redLight + 0.4 * s.voice + 0.9 * s.emphasis) * (0.92 + 0.08 * n1(t * 3.1));
          var openFlash = pulse(t, T.rupture[0], 0.04, 0.55) + 0.6 * pulse(t, T.shakes[1][0], 0.03, 0.4);
          var crackFl = s.ruptureCrack * (1 - s.rupture) * (0.6 + 0.4 * Math.sin(t * 47) * Math.sin(t * 31));
          rupLight.intensity = gain * (2.5 * crackFl + 7 * openFlash + 2.0 * s.rupture * fl * (1 + 0.4 * s.voice + 0.8 * s.emphasis) + 6 * flare);
          rupLight.color.copy(cRupHot).lerp(cRupCool, RUU.uCool.value);
          spot.intensity = t < T.rupture[0] ? 0 : gain * (3 * openFlash + 3.2 * s.rupture * (0.85 + 0.15 * fl) * (1 + 0.25 * s.voice + 0.5 * s.emphasis) + 4 * flare);

          // ---- 불꽃 고리: 인장이 나타날 때 하나씩 붙는다
          for (k = 0; k < fires.length; k++) fires[k].m.userData.svGain = ss(fires[k].t0, fires[k].t0 + 0.45, t) * (1 + 0.6 * openFlash) * live;
        }
      };
    }
  });
})();
