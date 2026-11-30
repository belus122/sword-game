/*
 * sv-messenger.js — 군주의 사자 (SCENE 05–07, 16–25초)
 *
 * 절차적으로 만든 SkinnedMesh (척추 · 가슴 · 목 · 머리 · 턱 · 쇄골 · 팔 · 손가락 · 다리) 하나에
 * 두건 · 가면 · 부서진 관 · 망토 · 겉옷 · 소매 · 문장 띠를 모두 합쳐 한 번에 그린다.
 *   - 정점 셰이더: 스키닝 + 천의 초자연적 움직임 (바람이 멎었는데도 끝자락이 위로 떠오른다) + 숨
 *   - 조각 셰이더: 너덜너덜한 끝단, 위에서부터 번지는 실체화 경계, 연기로 흩어지는 아랫몸,
 *     등 뒤 인장 · 균열의 윤곽광 (진홍 + 드문 청백), 눈빛이 비추는 가면
 *   - 연기 · 실연기 · 발 디딤 먼지 · 불티: GPU 로 움직이는 점 하나 (미리 곱한 알파: 연기는 덮고 불티는 더한다)
 *   - 눈: 몸 뒤에 그리는 빛점 (깊이 검사 없음), 등 뒤 역광 · 마지막 눈빛 폭발은 레이어 0 (블룸)
 *   - 그림자: 레이어 0 의 보이지 않는 저해상도 대역 (같은 뼈대)
 * 레이어: 본체 · 연기 · 눈 = 1 (블룸 뒤), 역광 · 섬광 · 그림자 대역 = 0
 */
(function () {
  'use strict';
  var SV = window.Sovereign;
  if (!SV || !SV.register) return;

  SV.register('messenger', { order: 80, build: function (ctx) {
    var THREE = ctx.THREE, lib = ctx.lib, L = ctx.layout, T = ctx.times, PAL = ctx.palette, LAY = ctx.layers;
    var ss = lib.ss, clamp = lib.clamp, lerp = lib.lerp, sst = lib.sst, n1 = lib.noise1, V3 = THREE.Vector3;
    var TAU = Math.PI * 2, ENT = LAY ? LAY.ENTITY : 1;
    function gs(x, c, w) { var d = (x - c) / w; return Math.exp(-d * d); }

    // ==================================================================
    // 1. 뼈대 (바인드 자세 = 발 기준 로컬 좌표, 정면 +Z)
    // ==================================================================
    var BD = [], BI = {};
    function bone(name, parent, p, e) {
      BI[name] = BD.length;
      BD.push({ name: name, parent: parent === null ? -1 : BI[parent], p: new V3(p[0], p[1], p[2]), e: e ? new V3(e[0], e[1], e[2]) : null });
    }
    var FING = [[-0.048, 0.34], [-0.016, 0.42], [0.016, 0.45], [0.048, 0.38]];   // [앞뒤 위치, 길이] — 비정상적으로 긴 손가락
    function fingerPts(sd, i) {
      var f = FING[i], K = new V3(0.705 * sd, 1.38, 0.12 + f[0]), d = new V3(0, -1, f[0] * 1.3).normalize();
      var tip = K.clone().addScaledVector(d, f[1]);
      return [K, K.clone().addScaledVector(d, f[1] * 0.42), K.clone().addScaledVector(d, f[1] * 0.74), tip];
    }
    function thumbPts(sd) {
      var b = new V3(0.69 * sd, 1.53, 0.175), d = new V3(-0.08 * sd, -0.75, 0.62).normalize();
      return [b, b.clone().addScaledVector(d, 0.13), b.clone().addScaledVector(d, 0.27)];
    }
    function A(v) { return [v.x, v.y, v.z]; }
    bone('root', null, [0, 0, 0], [0, 1.95, 0]);
    bone('hips', 'root', [0, 1.95, 0], [0, 2.5, 0]);
    bone('spine', 'hips', [0, 2.5, 0], [0, 3.02, 0]);
    bone('chest', 'spine', [0, 3.02, 0], [0, 3.44, 0]);
    bone('neck', 'chest', [0, 3.44, 0], [0, 3.66, 0.03]);
    bone('head', 'neck', [0, 3.66, 0.03], [0, 4.22, 0.06]);
    bone('jaw', 'head', [0, 3.70, 0.07], [0, 3.6, 0.15]);
    [1, -1].forEach(function (sd) {
      var S = sd > 0 ? 'L' : 'R';
      function X(x, y, z) { return [x * sd, y, z]; }
      bone('clav' + S, 'chest', X(0.1, 3.34, 0), X(0.56, 3.30, -0.02));
      bone('upper' + S, 'clav' + S, X(0.56, 3.30, -0.02), X(0.66, 2.42, 0.06));
      bone('fore' + S, 'upper' + S, X(0.66, 2.42, 0.06), X(0.70, 1.58, 0.12));
      bone('hand' + S, 'fore' + S, X(0.70, 1.58, 0.12), X(0.705, 1.38, 0.12));
      for (var i = 0; i < 4; i++) {
        var k = fingerPts(sd, i), nm = 'f' + S + i;
        bone(nm + '0', 'hand' + S, A(k[0]), A(k[1])); bone(nm + '1', nm + '0', A(k[1]), A(k[2])); bone(nm + '2', nm + '1', A(k[2]), A(k[3]));
      }
      var th = thumbPts(sd);
      bone('t' + S + '0', 'hand' + S, A(th[0]), A(th[1])); bone('t' + S + '1', 't' + S + '0', A(th[1]), A(th[2]));
      bone('thigh' + S, 'hips', X(0.17, 1.85, 0), X(0.18, 0.98, 0.03));
      bone('shin' + S, 'thigh' + S, X(0.18, 0.98, 0.03), X(0.18, 0.1, 0.05));
    });
    BD.forEach(function (b) { if (!b.e) b.e = b.p.clone().add(new V3(0, -0.1, 0)); });
    var bones = BD.map(function (b) { var o = new THREE.Bone(); o.name = 'sv_' + b.name; return o; });
    BD.forEach(function (b, i) {
      if (b.parent >= 0) { bones[b.parent].add(bones[i]); bones[i].position.copy(b.p).sub(BD[b.parent].p); }
      else bones[i].position.copy(b.p);
      b.rest = bones[i].position.clone();
    });
    var B = {}; BD.forEach(function (b, i) { B[b.name] = bones[i]; });

    // ==================================================================
    // 2. 형상 도우미
    // ==================================================================
    // 격자 (u: 둘레 · 가로, v: 끝자락 쪽으로 0→1). 법선이 바깥을 보도록 감는 방향을 스스로 맞춘다.
    function grid(nu, nv, closed, fn, part, tat) {
      var cnt = (nu + 1) * (nv + 1), P = new Float32Array(cnt * 3), C = new Float32Array(cnt * 3), I = new Float32Array(cnt * 4), TT = new Float32Array(cnt * 3);
      var o = { p: new V3(), c: new V3(), cloth: 0, part: part }, k = 0, i, j;
      tat = tat || [0, 0, 0];
      for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++, k++) {
        o.cloth = 0; o.part = part; fn(i / nu, j / nv, o);
        P[k * 3] = o.p.x; P[k * 3 + 1] = o.p.y; P[k * 3 + 2] = o.p.z;
        C[k * 3] = o.c.x; C[k * 3 + 1] = o.c.y; C[k * 3 + 2] = o.c.z;
        I[k * 4] = o.cloth; I[k * 4 + 1] = o.part; I[k * 4 + 2] = i / nu; I[k * 4 + 3] = j / nv;
        TT[k * 3] = tat[0]; TT[k * 3 + 1] = tat[1]; TT[k * 3 + 2] = tat[2];
      }
      var idx = [];
      for (j = 0; j < nv; j++) for (i = 0; i < nu; i++) { var a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
      geo.setAttribute('aInfo', new THREE.BufferAttribute(I, 4));
      geo.setAttribute('aTat', new THREE.BufferAttribute(TT, 3));
      geo.setIndex(idx); geo.computeVertexNormals();
      var N = geo.attributes.normal.array, sum = 0;
      for (k = 0; k < cnt; k++) sum += N[k * 3] * (P[k * 3] - C[k * 3]) + N[k * 3 + 1] * (P[k * 3 + 1] - C[k * 3 + 1]) + N[k * 3 + 2] * (P[k * 3 + 2] - C[k * 3 + 2]);
      if (sum < 0) {
        for (var q = 0; q < idx.length; q += 3) { var tq = idx[q + 1]; idx[q + 1] = idx[q + 2]; idx[q + 2] = tq; }
        geo.setIndex(idx); geo.computeVertexNormals(); N = geo.attributes.normal.array;
      }
      if (closed) for (j = 0; j <= nv; j++) {
        var s0 = j * (nu + 1) * 3, s1 = (j * (nu + 1) + nu) * 3;
        for (var c = 0; c < 3; c++) { var m = (N[s0 + c] + N[s1 + c]) * 0.5; N[s0 + c] = m; N[s1 + c] = m; }
        var ln = Math.hypot(N[s0], N[s0 + 1], N[s0 + 2]) || 1;
        for (c = 0; c < 3; c++) { N[s0 + c] /= ln; N[s1 + c] = N[s0 + c]; }
      }
      return geo;
    }
    function spl(R, v, k) {                                   // 고리 목록을 따라 Catmull-Rom 보간
      var f = v * (R.length - 1), i = Math.min(Math.floor(f), R.length - 2), t = f - i;
      var p0 = R[Math.max(i - 1, 0)][k], p1 = R[i][k], p2 = R[i + 1][k], p3 = R[Math.min(i + 2, R.length - 1)][k];
      return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
    }
    // 가로 고리를 위에서 아래로 쌓은 옷 (고리: [y, 중심 z, 반지름 x, 반지름 z, 앞트임 반각])
    function ringFn(R, fold, cloth) {
      return function (u, v, o) {
        var y = spl(R, v, 0), cz = spl(R, v, 1), rx = spl(R, v, 2), rz = spl(R, v, 3), op = Math.max(0, spl(R, v, 4));
        var th = op + u * (TAU - 2 * op), f = fold ? fold(th, v) : 0;
        o.p.set(Math.sin(th) * rx * (1 + f), y, cz + Math.cos(th) * rz * (1 + f));
        o.c.set(0, y, cz);
        o.cloth = cloth ? cloth(v, th) : 0;
      };
    }
    // 경로를 따르는 관 (ref: 단면의 첫 축 방향, rad(v, φ) -> [rN, rB])
    function tubeFn(pts, ref, rad, info) {
      var curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), Nn = new V3(), Bn = new V3();
      return function (u, v, o) {
        var c = curve.getPointAt(v), tg = curve.getTangentAt(v);
        Nn.copy(ref).addScaledVector(tg, -ref.dot(tg)).normalize(); Bn.crossVectors(tg, Nn);
        var ph = u * TAU, r = rad(v, ph);
        o.p.copy(c).addScaledVector(Nn, Math.cos(ph) * r[0]).addScaledVector(Bn, Math.sin(ph) * r[1]);
        o.c.copy(c);
        if (info) info(u, v, o);
      };
    }
    // 피부 무게: 후보 뼈마디까지의 거리로 자동 계산 (가까울수록 크게), 상위 4개
    var _p = new V3(), _q = new V3();
    function segD(p, a, b) {
      _q.subVectors(b, a); var l2 = _q.lengthSq(), t = l2 ? clamp(_q.dot(_p.copy(p).sub(a)) / l2, 0, 1) : 0;
      return _q.multiplyScalar(t).add(a).distanceTo(p);
    }
    var _pt = new V3();
    function autoPick(cands) {
      var cs = cands.map(function (c) { return [BI[c[0]], c[1] === undefined ? 1 : c[1]]; });
      return function (x, y, z, out) {
        for (var i = 0; i < cs.length; i++) {
          var b = BD[cs[i][0]]; _pt.set(x, y, z); var d = segD(_pt, b.p, b.e);
          out.push([cs[i][0], cs[i][1] / Math.pow(d * d + 0.0006, 2)]);
        }
      };
    }
    function skin(geo, pick) {
      var pos = geo.attributes.position, n = pos.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), tmp = [];
      for (var i = 0; i < n; i++) {
        tmp.length = 0; pick(pos.getX(i), pos.getY(i), pos.getZ(i), tmp);
        tmp.sort(function (a, b) { return b[1] - a[1]; });
        var s = 0, k;
        for (k = 0; k < 4 && k < tmp.length; k++) s += tmp[k][1];
        for (k = 0; k < 4; k++) {
          if (k < tmp.length && s > 0) { si[i * 4 + k] = tmp[k][0]; sw[i * 4 + k] = tmp[k][1] / s; }
        }
      }
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      return geo;
    }
    function fixed(name) { var b = BI[name]; return function (x, y, z, out) { out.push([b, 1]); }; }

    // ==================================================================
    // 3. 옷과 몸
    // ==================================================================
    var ROBE = [[3.12, 0, 0.30, 0.24, 0], [2.667, 0, 0.345, 0.27, 0], [2.214, 0, 0.37, 0.29, 0], [1.761, 0, 0.45, 0.345, 0],
      [1.309, 0, 0.55, 0.415, 0], [0.856, 0, 0.65, 0.49, 0], [0.403, 0, 0.75, 0.56, 0], [-0.05, 0, 0.83, 0.62, 0]];
    function robeFold(th, v) {
      var a = 0.015 + 0.10 * Math.pow(v, 1.4);
      return a * (0.55 * Math.sin(th * 7 + 2.4 * lib.fbm(Math.cos(th) * 1.2 + 3, Math.sin(th) * 1.2 + v * 1.8, 3)) + 0.3 * Math.sin(th * 13 + 1.3 + v * 2.5) + 0.15 * Math.sin(th * 22 + v * 4));
    }
    var MANTLE = [[3.50, -0.02, 0.26, 0.24, 0.42], [3.44, -0.02, 0.45, 0.33, 0.40], [3.34, -0.02, 0.66, 0.42, 0.38], [3.15, -0.02, 0.84, 0.48, 0.36],
      [2.92, -0.02, 0.90, 0.48, 0.34], [2.68, -0.02, 0.93, 0.50, 0.33], [2.45, -0.02, 0.95, 0.51, 0.33]];
    function mantleFold(th, v) { var a = 0.01 + 0.075 * Math.pow(v, 1.2); return a * (0.6 * Math.sin(th * 9 + 1.7 * lib.fbm(Math.cos(th) + 9, Math.sin(th) + v, 3)) + 0.4 * Math.sin(th * 15 + v * 3)); }
    var CLOAK = [[3.30, -0.08, 0.60, 0.40, 1.30], [2.9, -0.1, 0.82, 0.48, 1.36], [2.2, -0.12, 0.98, 0.58, 1.42], [1.4, -0.14, 1.14, 0.70, 1.46],
      [0.6, -0.16, 1.32, 0.82, 1.50], [0.0, -0.18, 1.48, 0.90, 1.52], [-0.1, -0.18, 1.5, 0.91, 1.52]];
    function cloakFold(th, v) { var a = 0.03 + 0.12 * v; return a * (0.6 * Math.sin(th * 8 + 2.0 * lib.fbm(Math.cos(th) * 1.4 + 21, Math.sin(th) * 1.4 + v * 2, 3)) + 0.4 * Math.sin(th * 14 + v * 3.3)); }
    var HOOD = [[4.31, 0.12, 0.02, 0.06, 0.2], [4.29, 0.11, 0.09, 0.19, 0.30], [4.22, 0.09, 0.17, 0.28, 0.44], [4.12, 0.07, 0.235, 0.33, 0.56],
      [4.00, 0.06, 0.27, 0.37, 0.60], [3.84, 0.04, 0.285, 0.37, 0.62], [3.66, 0.0, 0.30, 0.34, 0.60], [3.50, -0.02, 0.36, 0.33, 0.56], [3.36, -0.03, 0.46, 0.38, 0.50]];
    function hoodFold(th, v) { return 0.022 * Math.sin(th * 6 + v * 4) * ss(0.2, 1, v) + 0.01 * Math.sin(th * 11 + 1.0); }

    var robeUp = autoPick([['hips'], ['spine'], ['chest']]);
    function robePick(x, y, z, out) {             // 겉옷: 위는 몸통, 아래 앞자락은 다리를 따라간다
      robeUp(x, y, z, out);
      var s0 = 0, i; for (i = 0; i < out.length; i++) s0 += out[i][1];
      var front = Math.max(0, z / Math.max(0.05, Math.sqrt(x * x + z * z)));
      var Lw = ss(2.0, 1.05, y) * (0.3 + 0.6 * front), sL = ss(-0.25, 0.25, x), kth = ss(0.55, 1.5, y);
      for (i = 0; i < out.length; i++) out[i][1] = out[i][1] / s0 * (1 - Lw);
      out.push([BI.thighL, Lw * sL * kth], [BI.shinL, Lw * sL * (1 - kth)], [BI.thighR, Lw * (1 - sL) * kth], [BI.shinR, Lw * (1 - sL) * (1 - kth)]);
    }
    var pickMantle = autoPick([['chest'], ['neck', 0.6], ['clavL', 0.8], ['clavR', 0.8], ['upperL', 0.35], ['upperR', 0.35]]);
    var pickCloak = autoPick([['chest'], ['spine'], ['hips'], ['clavL', 0.5], ['clavR', 0.5]]);
    var pickHood = autoPick([['head'], ['neck', 0.7], ['chest', 0.5]]);

    function sleeveGeo(sd, nu, nv) {
      var pts = [[0.53, 3.33, -0.02], [0.60, 2.9, 0.01], [0.665, 2.42, 0.06], [0.69, 2.05, 0.09], [0.71, 1.70, 0.12]].map(function (p) { return new V3(p[0] * sd, p[1], p[2]); });
      var g = grid(nu, nv, true, tubeFn(pts, new V3(0, 0, 1), function (v, ph) {
        var r = (0.155 - 0.04 * v + 0.13 * Math.pow(ss(0.6, 1, v), 1.5)) * (1 + 0.07 * Math.sin(ph * 5 + v * 6) * ss(0.2, 1, v));
        return [r, r];
      }, function (u, v, o) { o.cloth = 0.9 * ss(0.55, 1, v); }), 5, [9, 0.78, 5 + sd]);
      var S = sd > 0 ? 'L' : 'R';
      return skin(g, autoPick([['clav' + S, 0.5], ['upper' + S], ['fore' + S]]));
    }

    var parts = [], low = [];
    // 겉옷 (닫힌 관, 끝단은 셰이더가 찢는다)
    parts.push(skin(grid(76, 52, true, ringFn(ROBE, robeFold, function (v) { return ss(0.45, 1, v); }), 0, [22, 0.86, 1.3]), robePick));
    // 어깨 망토 (앞이 V 로 트였다)
    parts.push(skin(grid(68, 28, false, ringFn(MANTLE, mantleFold, function (v) { return 0.8 * ss(0.35, 1, v); }), 1, [20, 0.62, 2.7]), pickMantle));
    // 등 뒤로 끌리는 긴 망토
    parts.push(skin(grid(64, 46, false, ringFn(CLOAK, cloakFold, function (v) { return ss(0.25, 1, v); }), 2, [26, 0.80, 4.1]), pickCloak));
    // 두건
    var hoodF = ringFn(HOOD, hoodFold, function (v) { return 0.15 * ss(0.6, 1, v); });
    parts.push(skin(grid(56, 30, false, hoodF, 3), pickHood));
    // 두건 앞섶의 두툼한 단
    (function () {
      var o = { p: new V3(), c: new V3() }, pts = [], v;
      for (v = 0.97; v >= 0.0; v -= 0.06) { hoodF(0, v, o); pts.push(o.p.clone()); }
      for (v = 0.03; v <= 0.97; v += 0.06) { hoodF(1, v, o); pts.push(o.p.clone()); }
      parts.push(skin(grid(6, 64, true, tubeFn(pts, new V3(0, 1, 0), function () { return [0.017, 0.017]; }), 3), pickHood));
    })();
    // 그림자 속의 가면 — 깊은 눈구멍, V 자 눈썹뼈, 콧날, 꺼진 볼
    var MC = new V3(0, 3.80, 0.0);
    parts.push(skin(grid(36, 26, false, function (u, v, o) {
      var th = (u - 0.5) * 3.6, ph = lerp(0.3, 2.25, v);
      var ox = Math.sin(th) * Math.sin(ph) * 0.14, oy = Math.cos(ph) * 0.2, oz = Math.cos(th) * Math.sin(ph) * 0.13;
      var px = ox, py = MC.y + oy, ax = Math.abs(px), f = 0;
      for (var sd = -1; sd <= 1; sd += 2) { var dx = px - sd * 0.058, dy = py - 3.862; f -= 0.24 * Math.exp(-(dx * dx / 0.0011 + dy * dy / 0.0005)); }
      var browY = 3.888 + 0.32 * ax;
      f += 0.07 * Math.exp(-Math.pow((py - browY) / 0.013, 2)) * (1 - ss(0.1, 0.14, ax));
      f += 0.05 * Math.exp(-px * px / 0.0004) * ss(3.74, 3.80, py) * (1 - ss(3.88, 3.93, py));
      f += 0.04 * Math.exp(-Math.pow((ax - 0.085) / 0.02, 2) - Math.pow((py - 3.80) / 0.02, 2));
      f -= 0.07 * Math.exp(-Math.pow((ax - 0.07) / 0.025, 2) - Math.pow((py - 3.745) / 0.025, 2));
      f -= 0.02 * Math.exp(-px * px / 0.00004) * ss(3.92, 3.95, py);
      o.p.set(MC.x + ox * (1 + f), MC.y + oy * (1 + f), MC.z + oz * (1 + f)); o.c.copy(MC);
    }, 4), fixed('head')));
    // 턱 (말할 때 조금 벌어진다)
    var JC = new V3(0, 3.705, 0.005);
    parts.push(skin(grid(24, 12, false, function (u, v, o) {
      var th = (u - 0.5) * 3.2, ph = lerp(1.35, 2.85, v), ch = Math.pow(Math.max(Math.cos(th), 0), 3) * ss(1.9, 2.8, ph);
      var ox = Math.sin(th) * Math.sin(ph) * 0.102, oy = Math.cos(ph) * 0.1 * (1 + 0.45 * ch), oz = Math.cos(th) * Math.sin(ph) * 0.104 * (1 + 0.15 * ch);
      o.p.set(JC.x + ox, JC.y + oy, JC.z + oz); o.c.copy(JC);
    }, 4), fixed('jaw')));
    // 부서진 관: 두건에 박힌 띠와 들쭉날쭉한 가시 (한쪽 큰 뿔은 부러졌다)
    (function () {
      var vb = 0, lo = 0, hi = 0.5, o = { p: new V3(), c: new V3() }, i;
      for (i = 0; i < 30; i++) { vb = (lo + hi) * 0.5; if (spl(HOOD, vb, 0) > 4.07) lo = vb; else hi = vb; }
      var rx = spl(HOOD, vb, 2) * 1.04, rz = spl(HOOD, vb, 3) * 1.04, cz = spl(HOOD, vb, 1), op = spl(HOOD, vb, 4) + 0.08, y = spl(HOOD, vb, 0);
      function at(th) { return new V3(Math.sin(th) * rx, y, cz + Math.cos(th) * rz); }
      var band = [];
      for (i = 0; i <= 26; i++) band.push(at(op + (TAU - 2 * op) * i / 26));
      var pickH = fixed('head');
      parts.push(skin(grid(6, 60, true, tubeFn(band, new V3(0, 1, 0), function () { return [0.02, 0.012]; }), 7), pickH));
      // [각도, 길이, 부러짐]
      [[0.85, 0.36, 0], [1.35, 0.15, 0], [1.9, 0.2, 1], [2.6, 0.11, 0], [3.14, 0.19, 0], [3.68, 0.12, 0], [4.38, 0.2, 0], [4.93, 0.16, 1], [5.43, 0.34, 1]].forEach(function (sp, k) {
        var th = sp[0], base = at(th), out = new V3(Math.sin(th), 0, Math.cos(th)), len = sp[1] * (sp[2] ? 0.55 : 1);
        var dir = out.clone().multiplyScalar(0.45 + 0.4 * ss(0.25, 0.35, sp[1])).add(new V3(0, 1, -0.15)).normalize();
        var pts = [base.clone().addScaledVector(dir, -0.02), base.clone().addScaledVector(dir, len * 0.5).addScaledVector(out, 0.04 * len),
          base.clone().addScaledVector(dir, len).addScaledVector(out, 0.12 * sp[1]).add(new V3(0, 0, -0.1 * sp[1]))];
        var r0 = 0.012 + 0.03 * sp[1];
        parts.push(skin(grid(7, 9, true, tubeFn(pts, new V3(0, 0, 1), function (v) {
          var r = sp[2] ? r0 * (1 - 0.45 * v) : r0 * Math.pow(1 - v, 0.9) + 0.0015;
          r *= 1 + 0.12 * Math.sin(v * 22 + k);
          return [r, r * 0.8];
        }), 7), pickH));
      });
    })();
    // 팔: 종 모양 소매 · 뼈만 남은 손목 · 손바닥 · 갈고리 손가락
    [1, -1].forEach(function (sd) {
      var S = sd > 0 ? 'L' : 'R';
      parts.push(sleeveGeo(sd, 28, 26));
      function P3(x, y, z) { return new V3(x * sd, y, z); }
      parts.push(skin(grid(10, 8, true, tubeFn([P3(0.685, 2.0, 0.085), P3(0.695, 1.75, 0.105), P3(0.70, 1.60, 0.12)], new V3(0, 0, 1), function (v) {
        var r = 0.034 - 0.006 * v + 0.007 * gs(v, 0.9, 0.08); return [r, r];
      }), 6), autoPick([['fore' + S], ['hand' + S]])));
      parts.push(skin(grid(12, 8, true, tubeFn([P3(0.70, 1.61, 0.12), P3(0.703, 1.50, 0.12), P3(0.706, 1.37, 0.12)], new V3(0, 0, 1), function (v) {
        return [0.038 + 0.024 * v, 0.02];
      }), 6), autoPick([['hand' + S]])));
      function digit(pts, names, r0) {
        var cands = [['hand' + S, 0.4]].concat(names.map(function (n) { return [n]; }));
        parts.push(skin(grid(8, 16, true, tubeFn(pts, new V3(0, 0, 1), function (v) {
          var r = lerp(r0, r0 * 0.55, v) * (1 + 0.3 * gs(v, 0.02, 0.05) + 0.25 * gs(v, 0.42, 0.05) + 0.2 * gs(v, 0.74, 0.05));
          if (v > 0.76) r *= Math.pow(Math.max(0, (1 - v) / 0.24), 0.8);
          r = Math.max(r, 0.0012);
          return [r, r * 0.85];
        }, function (u, v, o) { o.part = v > 0.79 ? 7 : 6; }), 6), autoPick(cands)));
      }
      for (var i = 0; i < 4; i++) {
        var k = fingerPts(sd, i), tip = k[3].clone(); tip.x -= sd * 0.03;     // 발톱 끝이 손바닥 쪽으로 휜다
        digit([k[0], k[1], k[2], tip], ['f' + S + i + '0', 'f' + S + i + '1', 'f' + S + i + '2'], 0.016);
      }
      var th = thumbPts(sd), ttip = th[2].clone(); ttip.x -= sd * 0.02;
      digit([th[0], th[1], ttip], ['t' + S + '0', 't' + S + '1'], 0.018);
    });
    // 가슴에서 늘어진 문장 띠 (지어낸 문자가 목소리에 맞춰 희미하게 달아오른다)
    parts.push(skin(grid(6, 44, false, function (u, v, o) {
      var y = lerp(3.14, 1.05, v), w = 0.2 * (1 - 0.15 * v), x = (u - 0.5) * w;
      var vr = clamp((3.12 - y) / 3.17, 0, 1), rx = spl(ROBE, vr, 2), rz = spl(ROBE, vr, 3), th = Math.asin(clamp(x / rx, -0.99, 0.99));
      var z = Math.cos(th) * rz * (1 + robeFold(th, vr)) + 0.022 + 0.015 * ss(3.1, 3.3, y);
      o.p.set(x, y, z); o.c.set(0, y, 0); o.cloth = 0.4 * ss(0.6, 1, v);
    }, 8, [3, 0.82, 7.7]), autoPick([['chest'], ['spine'], ['hips']])));

    var geo = lib.merge(parts);
    parts.forEach(function (p) { p.dispose(); });
    // 그림자 대역 (저해상도)
    low.push(skin(grid(22, 10, true, ringFn(ROBE, null, null), 0), robePick));
    low.push(skin(grid(22, 6, false, ringFn(MANTLE, null, null), 1), pickMantle));
    low.push(skin(grid(20, 10, false, ringFn(CLOAK, null, null), 2), pickCloak));
    low.push(skin(grid(16, 8, false, ringFn(HOOD, null, null), 3), pickHood));
    low.push(sleeveGeo(1, 8, 8), sleeveGeo(-1, 8, 8));
    var lowGeo = lib.merge(low);
    low.forEach(function (p) { p.dispose(); });

    // ==================================================================
    // 4. 지어낸 문자 (띠)
    // ==================================================================
    var glyphTex = lib.canvasTex(64, 512, function (g, w, h) {
      var r = lib.rng(613), n = 9, cell = h / n;
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
      for (var i = 0; i < n; i++) {
        var cx = 32, cy = cell * (i + 0.5), s = 17, k;
        g.lineWidth = 2.6;
        g.beginPath(); g.moveTo(cx + (r() - 0.5) * 6, cy - s); g.lineTo(cx + (r() - 0.5) * 6, cy + s); g.stroke();
        for (k = 0; k < 2 + Math.floor(r() * 2); k++) {
          var y0 = cy + (r() - 0.5) * s * 1.6, dir = r() < 0.5 ? -1 : 1;
          g.beginPath(); g.moveTo(cx, y0); g.lineTo(cx + dir * (8 + r() * 10), y0 + (r() - 0.5) * 16);
          if (r() < 0.5) g.lineTo(cx + dir * (4 + r() * 12), y0 + (r() - 0.5) * 20);
          g.stroke();
        }
        if (r() < 0.7) { g.beginPath(); var a0 = r() * 6.28; g.arc(cx + (r() - 0.5) * 8, cy + (r() - 0.5) * s, 5 + r() * 7, a0, a0 + 1.5 + r() * 2.5); g.stroke(); }
        if (r() < 0.6) {
          var dx = cx + (r() < 0.5 ? -1 : 1) * (10 + r() * 6), dy = cy + (r() - 0.5) * s;
          g.beginPath(); g.moveTo(dx, dy - 3.5); g.lineTo(dx + 3, dy); g.lineTo(dx, dy + 3.5); g.lineTo(dx - 3, dy); g.closePath(); g.fill();
        }
        g.lineWidth = 1.2; g.beginPath(); g.moveTo(14, cell * (i + 1)); g.lineTo(50, cell * (i + 1)); g.stroke();
      }
    });

    // ==================================================================
    // 5. 본체 재질
    // ==================================================================
    function C3(a) { return new V3(a[0], a[1], a[2]); }
    var U = Object.assign({
      uTime: { value: 0 }, uPresence: { value: 0 }, uDetail: { value: 0 }, uBreath: { value: 0 }, uDrag: { value: 0 }, uLift: { value: 1 },
      uRuptI: { value: 0 }, uSigilI: { value: 0 }, uBlue: { value: 0 }, uEye: { value: 0 }, uMouthI: { value: 0 }, uGlyph: { value: 0 },
      uEdgeI: { value: 0 }, uUnder: { value: 0 }, uFill: { value: 0 }, uRimK: { value: 1 },
      uEyeL: { value: new V3() }, uEyeR: { value: new V3() }, uMouth: { value: new V3() },
      uRupt: { value: new V3(L.rupture.x, 0, L.rupture.z) }, uSigil: { value: new V3(L.sigil.x, L.sigil.y, L.sigil.z) },
      uRuptSize: { value: new V3(L.rupture.width * 0.5, L.rupture.height, L.sigil.radius) },
      uCrim: { value: C3(PAL.crimson) }, uHot: { value: C3(PAL.crimsonHot) }, uBW: { value: C3(PAL.blueWhite) }, uOrange: { value: C3(PAL.orange) },
      uGlyphTex: { value: glyphTex }
    }, lib.fogUniforms());

    var VS = [
      'uniform float uTime, uBreath, uDrag, uLift;',
      'attribute vec4 aInfo; attribute vec3 aTat;',
      'varying vec3 vW, vN, vB, vT; varying vec4 vI;',
      lib.NOISE_GLSL,
      '#include <skinning_pars_vertex>',
      'void main(){',
      '  vec3 transformed = position; vec3 objectNormal = normal;',
      '  float cl = aInfo.x, v = aInfo.w, u = aInfo.z;',
      '  float sid = floor(u * max(aTat.x, 1.0)); float sr = svHash(vec2(sid, aTat.z + 3.1));',
      '  float k = cl * v * v;',
      '  float ph = uTime * (0.5 + 0.35 * sr) + sr * 6.2832 + position.y * 1.3;',
      // 바람은 멎었다 — 끝자락은 물속처럼 위로 떠오르고 천천히 일렁인다
      '  transformed.y += k * uLift * (0.09 + 0.06 * sin(ph)) * (0.5 + sr);',
      '  transformed += objectNormal * (k * (0.04 + 0.05 * sin(ph * 1.37 + u * 31.4159)) + cl * 0.012 * sin(position.y * 4.5 - uTime * 1.2 + u * 18.85));',
      '  transformed.x += k * 0.05 * sin(ph * 0.71 + 1.7);',
      '  transformed.z += k * uDrag;',
      // 숨: 가슴이 부푼다
      '  float isChest = (aInfo.y < 1.5 || aInfo.y > 7.5) ? 1.0 : 0.0;',
      '  float chest = smoothstep(2.4, 2.85, position.y) * (1.0 - smoothstep(3.2, 3.5, position.y)) * isChest;',
      '  transformed += objectNormal * uBreath * 0.03 * chest * (0.3 + 0.7 * max(objectNormal.z, 0.0));',
      '  #include <skinbase_vertex>',
      '  #include <skinnormal_vertex>',
      '  #include <skinning_vertex>',
      '  vec4 w = modelMatrix * vec4(transformed, 1.0);',
      '  vW = w.xyz; vN = normalize(mat3(modelMatrix) * objectNormal); vB = position; vI = aInfo; vT = aTat;',
      '  gl_Position = projectionMatrix * viewMatrix * w;',
      '}'
    ].join('\n');

    var FS = [
      'uniform float uTime, uPresence, uDetail, uRuptI, uSigilI, uBlue, uEye, uMouthI, uGlyph, uEdgeI, uUnder, uFill, uRimK;',
      'uniform vec3 uEyeL, uEyeR, uMouth, uRupt, uSigil, uRuptSize, uCrim, uHot, uBW, uOrange;',
      'uniform sampler2D uGlyphTex;',
      'varying vec3 vW, vN, vB, vT; varying vec4 vI;',
      lib.NOISE_GLSL, lib.FOG_GLSL,
      'vec3 svPerturb(vec3 sp, vec3 sn, vec2 dh, float fd){',
      '  vec3 sx = dFdx(sp), sy = dFdy(sp); vec3 r1 = cross(sy, sn), r2 = cross(sn, sx);',
      '  float det = dot(sx, r1) * fd; vec3 gr = sign(det) * (dh.x * r1 + dh.y * r2);',
      '  return normalize(abs(det) * sn - gr);',
      '}',
      'vec3 ptLight(vec3 lp, vec3 N, float I){ vec3 d = lp - vW; float d2 = dot(d, d); return uHot * (I * max(dot(N, d * inversesqrt(d2)), 0.0) * 0.0009 / (d2 + 0.0005)); }',
      'void main(){',
      '  float part = floor(vI.y + 0.5), u = vI.z, v = vI.w;',
      // 너덜너덜한 끝단과 좀먹은 구멍
      '  if (vT.x > 0.5) {',
      '    float sg = u * vT.x, id = floor(sg), fr = fract(sg);',
      '    float len = mix(vT.y, 1.0, svHash(vec2(id, vT.z)));',
      '    float cut = len - pow(abs(fr * 2.0 - 1.0), 1.6) * (1.0 - vT.y) * 0.8;',
      '    if (v > cut) discard;',
      '    float hole = svNoise(vec2(u * vT.x * 2.7 + vT.z, v * 16.0));',
      '    if (v > vT.y - 0.05 && hole > 1.12 - (v - vT.y + 0.05) * 1.3) discard;',
      '  }',
      // 실체화: 위에서부터 번지는 경계
      '  float h = clamp(vB.y / 4.4, 0.0, 1.0);',
      '  float n = svFbm3(vB * 2.3 + vec3(0.0, -uTime * 0.22, 0.0));',
      '  float d = n * 0.62 + (1.0 - h) * 0.45 - 0.07;',
      '  float thr = uPresence * 1.12 - 0.06;',
      '  if (d > thr) discard;',
      '  float edge = (1.0 - smoothstep(0.0, 0.045, thr - d)) * uEdgeI;',
      // 아랫몸은 끝내 연기 속으로 흩어진다 (옷에만)
      '  float lowOn = (part < 2.5 || part > 7.5) ? 1.0 : 0.0;',
      '  float lw = (1.0 - smoothstep(0.08, 1.45, vB.y)) * lowOn;',
      '  float n2 = svNoise3(vB * vec3(3.2, 1.7, 3.2) + vec3(0.0, -uTime * 0.45, uTime * 0.08));',
      '  float lm = n2 - lw * 0.98;',
      '  if (lm < 0.0) discard;',
      '  float lowEdge = (1.0 - smoothstep(0.0, 0.07, lm)) * step(0.02, lw);',
      // 재질
      '  float fd = gl_FrontFacing ? 1.0 : -1.0; vec3 N = normalize(vN) * fd;',
      '  vec3 alb = vec3(0.014, 0.011, 0.010); float gloss = 0.0, rk = 0.45, bh;',
      '  if (part > 3.5 && part < 4.5) { alb = vec3(0.035, 0.024, 0.017) * 0.35; gloss = 0.45; rk = 0.35; bh = svNoise3(vB * 45.0) * 0.0012; }',
      '  else if (part > 5.5 && part < 6.5) { alb = vec3(0.04, 0.032, 0.03); gloss = 0.3; rk = 0.35; bh = svNoise3(vB * 60.0) * 0.0008; }',
      '  else if (part > 6.5 && part < 7.5) { alb = vec3(0.03, 0.02, 0.014); gloss = 1.0; rk = 0.5; bh = sin(v * 70.0) * 0.0006; }',
      '  else { bh = svNoise3(vB * vec3(10.0, 2.4, 10.0)) * 0.01 + svNoise3(vB * 38.0) * 0.0025; }',
      '  N = svPerturb(vW, N, vec2(dFdx(bh), dFdy(bh)), fd);',
      '  vec3 V = normalize(cameraPosition - vW);',
      '  float NV = clamp(dot(N, V), 0.0, 1.0), fres = pow(1.0 - NV, 2.5);',
      // 등 뒤의 인장 (원판 면광원 — 법선 쪽 가장자리를 대표점으로)
      '  vec3 Ls = normalize(uSigil + vec3(N.x, N.y, 0.0) * uRuptSize.z * 0.85 - vW);',
      '  float ws = max(dot(N, Ls), 0.0);',
      // 균열 (세로로 찢어진 틈, 언제나 등 뒤에 둔다)
      '  vec3 rp = vec3(uRupt.x + clamp(N.x, -1.0, 1.0) * uRuptSize.x, clamp(vW.y + N.y * 2.0, 0.2, uRuptSize.y), uRupt.z);',
      '  vec3 Lr = rp - vW; float dr2 = dot(Lr, Lr); Lr *= inversesqrt(dr2);',
      '  float wr = max(dot(N, Lr), 0.0);',
      '  float occl = gl_FrontFacing ? 1.0 : 0.3;',
      '  vec3 rim = uCrim * (uSigilI * ws * (0.15 + 1.3 * fres) + uRuptI * wr * (0.2 + 1.6 * fres) * 6.0 / (4.0 + dr2));',
      '  rim += uBW * uBlue * wr * fres * smoothstep(2.2, 3.6, vB.y) * 0.6;',
      '  vec3 amb = uOrange * uFill * (0.25 + 0.75 * max(dot(N, vec3(0.0, -0.196, 0.981)), 0.0)) + uCrim * uUnder * max(-N.y, 0.0);',
      '  vec3 col = alb * amb * occl;',
      '  vec3 R = reflect(-V, N);',
      '  col += gloss * uCrim * (uSigilI * pow(max(dot(R, Ls), 0.0), 10.0) * 0.6 + uRuptI * pow(max(dot(R, Lr), 0.0), 14.0) * 0.8) * (0.3 + 0.7 * uDetail);',
      '  col += rim * rk * uRimK * occl * (0.3 + 0.7 * uDetail);',
      // 눈빛 · 입 안의 불씨
      '  vec3 el = ptLight(uEyeL, N, uEye) + ptLight(uEyeR, N, uEye) + ptLight(uMouth, N, uMouthI);',
      '  col += el * ((part > 3.5 && part < 4.5) ? 0.22 : 0.06);',
      '  if (part > 7.5) { float gl = texture2D(uGlyphTex, vec2(u, v)).r; col += uHot * gl * uGlyph * (0.65 + 0.35 * svNoise(vec2(v * 30.0, uTime * 2.0))); }',
      '  col += uHot * (edge * 0.9 + lowEdge * 0.22 * uPresence * (0.6 + 0.4 * svNoise(vB.xz * 9.0 + uTime)));',
      '  gl_FragColor = vec4(svFog(col, vW), 1.0);',
      '}'
    ].join('\n');

    var bodyMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide, extensions: { derivatives: true } });
    var root = new THREE.Group(); root.name = 'sv_messenger';
    var SC = L.messenger.scale || 1;
    ctx.scene.add(root);
    var body = new THREE.SkinnedMesh(geo, bodyMat);
    body.frustumCulled = false; body.layers.set(ENT); body.renderOrder = 5;
    root.add(body); body.add(bones[0]);
    root.updateMatrixWorld(true);
    var skeleton = new THREE.Skeleton(bones);
    body.bind(skeleton, body.matrixWorld.clone());
    // 그림자 대역: 레이어 0, 색도 깊이도 쓰지 않고 그림자만 드리운다
    var proxy = new THREE.SkinnedMesh(lowGeo, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, fog: false }));
    proxy.castShadow = true; proxy.receiveShadow = false; proxy.frustumCulled = false; proxy.layers.set(0);
    root.add(proxy); proxy.bind(skeleton, body.bindMatrix.clone());
    root.scale.setScalar(SC);                                     // 바인드는 1배에서 한 뒤 통째로 키운다

    // ==================================================================
    // 6. 연기 · 실연기 · 먼지 · 불티 (GPU)
    // ==================================================================
    var r = lib.rng(8080), seeds = [], kinds = [];
    function addP(type, along, anc, jit) { seeds.push(r(), r(), r(), r()); kinds.push(type, along, anc, jit); }
    var i, j;
    for (i = 0; i < 520; i++) addP(0, 0, 0, 0);
    for (i = 0; i < 420; i++) addP(1, 0, 0, 0);
    // 실연기 가닥: [닻, 가닥 수, 흩어짐 반지름]
    [[0, 8, 1.7], [1, 5, 1.4], [2, 3, 0.16], [3, 3, 0.16], [4, 2, 0.3], [5, 2, 0.3], [6, 3, 0.25]].forEach(function (a) {
      for (var sN = 0; sN < a[1]; sN++) {
        var s0 = r(), s1 = r(), s2 = r(), s3 = r();
        for (var q = 0; q < 14; q++) { seeds.push(s0, s1, s2, s3); kinds.push(2, q / 14, a[0], a[2]); }
      }
    });
    for (i = 0; i < 110; i++) addP(3, 0, 0, 0);
    for (i = 0; i < 140; i++) addP(4, 0, 0, 0);
    var pg = new THREE.BufferGeometry(), np = seeds.length / 4;
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(np * 3), 3));
    pg.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(seeds), 4));
    pg.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(kinds), 4));
    var anchors = []; for (i = 0; i < 7; i++) anchors.push(new V3());
    var PU = Object.assign({
      uTime: { value: 0 }, uPresence: { value: 0 }, uPix: { value: 800 }, uYaw: { value: 0 }, uImpactAge: { value: -1 },
      uScale: { value: L.messenger.scale || 1 }, uVanish: { value: 0 },
      uSmoke: { value: 1 }, uEmber: { value: 0 }, uBack: { value: 0 }, uUnder: { value: 0 },
      uRoot: { value: new V3() }, uRupt: { value: new V3(L.rupture.x, 0, L.rupture.z) }, uPuff: { value: new V3() },
      uAnc: { value: anchors }, uCrim: { value: C3(PAL.crimson) }, uHot: { value: C3(PAL.crimsonHot) }, uOrange: { value: C3(PAL.orange) },
      uTex: { value: lib.smokeTexture() }
    }, lib.fogUniforms());
    var PVS = [
      'uniform float uTime, uPresence, uPix, uYaw, uImpactAge, uSmoke, uEmber, uBack, uUnder, uScale, uVanish;',
      'uniform vec3 uRoot, uRupt, uPuff, uAnc[7], uCrim, uHot, uOrange;',
      'attribute vec4 aSeed, aKind;',
      'varying vec3 vC; varying float vA, vRot, vType;',
      lib.FOG_GLSL,
      'vec3 rotY(vec3 l){ float c = cos(uYaw), s = sin(uYaw); return vec3(c * l.x + s * l.z, l.y, -s * l.x + c * l.z); }',
      'vec3 toW(vec3 l){ return uRoot + rotY(l) * uScale; }',
      'void main(){',
      '  float ty = aKind.x; vec4 a = aSeed; vec3 p; float size = 0.5, alpha = 0.0;',
      '  vec3 col = vec3(0.006, 0.0045, 0.004);',
      '  if (ty < 0.5) {',                                                    // 균열과 땅에서 몸으로 모여드는 검은 연기
      '    float st = 15.45 + a.x * 1.1, k = smoothstep(st, st + 0.8 + a.y * 0.9, uTime), e = k * k * (3.0 - 2.0 * k);',
      '    float ang = a.y * 6.2832, hh = a.z * 4.0;',
      '    float rr = (0.2 + 0.55 * (1.0 - smoothstep(0.5, 3.6, hh))) * sqrt(a.w) + 0.1;',
      '    vec3 tp = toW(vec3(sin(ang) * rr, hh, cos(ang) * rr * 0.8));',
      '    vec3 sp;',
      '    if (a.x < 0.5) sp = vec3(uRupt.x + (a.w - 0.5) * 1.4, a.z * 8.0 + 0.2, uRupt.z - 0.3 - a.y * 0.8);',
      '    else { float ga = a.w * 6.2832, gr = 2.0 + a.z * 3.5; sp = vec3(uRoot.x + sin(ga) * gr, uRoot.y + 0.3 + a.y * a.y * 3.5, uRoot.z + cos(ga) * gr - 0.8); }',
      '    p = mix(sp, tp, e);',
      '    float sa = ang + e * 5.0; p += vec3(sin(sa), 0.25 * sin(sa * 1.7), cos(sa)) * (1.0 - e) * e * 3.0 * (0.4 + a.z);',
      '    size = mix(0.9, 0.4, e) * (0.6 + a.x * 0.7) * uScale;',
      '    alpha = smoothstep(0.0, 0.12, k) * (1.0 - smoothstep(0.8, 1.0, uPresence) * smoothstep(0.9, 1.6, hh)) * (1.0 - smoothstep(17.4, 18.6, uTime)) * 0.62;',
      // 사라질 때: 몸이 있던 자리에서 검은 연기가 위와 바깥으로 흩어진다
      '    if (uVanish > 0.001) {',
      '      float vk = clamp(uVanish * (1.2 + a.x) - a.w * 0.3, 0.0, 1.0);',
      '      p = toW(vec3(sin(ang) * (rr + vk * (0.6 + 2.2 * a.x)), hh + vk * (0.8 + 2.4 * a.y), cos(ang) * (rr * 0.8 + vk * 1.2)));',
      '      size = (0.35 + vk * 1.1) * (0.6 + a.x * 0.7) * uScale;',
      '      alpha = smoothstep(0.0, 0.12, vk) * (1.0 - smoothstep(0.55, 1.0, vk)) * 0.75;',
      '    }',
      '  } else if (ty < 1.5) {',                                             // 발치에 고여 맴도는 연기
      '    float age = fract(uTime * (0.09 + a.x * 0.06) + a.y);',
      '    float ang = a.z * 6.2832 + age * (a.w - 0.5) * 1.6, rr = 0.15 + a.w * a.w * 1.25 + age * 0.35, hh = age * (0.35 + a.x * 1.2) * (1.0 - 0.4 * a.w);',
      '    p = toW(vec3(sin(ang) * rr, hh, cos(ang) * rr * 0.8));',
      '    size = (0.3 + age * 0.75 + a.x * 0.35) * uScale;',
      '    alpha = sin(3.1416 * age) * smoothstep(0.1, 0.7, uPresence) * 0.42 * (1.0 - 0.6 * a.w);',
      '  } else if (ty < 2.5) {',                                             // 끝자락에서 위로 풀려 나가는 실연기
      '    int ai = int(aKind.z + 0.5);',
      '    float age = fract(uTime * (0.16 + a.x * 0.1) + a.y - aKind.y * 0.3);',
      '    vec3 off = rotY(vec3((a.z - 0.5) * aKind.w, 0.0, (a.w - 0.5) * aKind.w * 0.6));',
      '    float ph = a.x * 6.2832;',
      '    vec3 dr = vec3(sin(age * 3.2 + ph) * 0.3, 1.3 + a.z, cos(age * 2.6 + ph) * 0.25) * age;',
      '    p = uAnc[ai] + (off + dr) * uScale;',
      '    size = (0.06 + age * 0.42) * uScale;',
      '    alpha = pow(1.0 - age, 1.4) * smoothstep(0.0, 0.06, age) * 0.6 * smoothstep(0.4, 1.0, uPresence);',
      '  } else if (ty < 3.5) {',                                             // 발 디딤 먼지
      '    float age = uImpactAge, ang = a.x * 6.2832, ex = 1.0 - exp(-max(age, 0.0) * 3.2);',
      '    p = uPuff + vec3(sin(ang), 0.0, cos(ang) * 0.8) * (0.15 + 1.7 * a.y) * ex + vec3(0.0, 0.04 + 0.45 * a.z * (1.0 - exp(-max(age, 0.0) * 2.0)) + max(age, 0.0) * 0.05, 0.0);',
      '    size = 0.25 + ex * 0.7 * (0.6 + a.w);',
      '    alpha = step(0.0, age) * smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(0.25, 2.0, age)) * 0.6;',
      '    col = vec3(0.045, 0.032, 0.027) + uOrange * uUnder * 0.02;',
      '  } else {',                                                           // 불티
      '    float age = fract(uTime * (0.22 + a.x * 0.2) + a.y), ang = a.z * 6.2832 + age, rr = 0.25 + a.w * 0.65;',
      '    p = toW(vec3(sin(ang) * rr, 0.3 + a.x * 3.4 + age * 1.4, cos(ang) * rr * 0.7));',
      '    float fl = 0.6 + 0.4 * sin(uTime * (9.0 + a.w * 7.0) + a.z * 30.0);',
      '    p.y += uVanish * (1.0 + 4.0 * a.x * a.x); p.x += sin(a.y * 40.0) * uVanish * 1.6;',
      '    col = uHot * (1.0 - age) * smoothstep(0.0, 0.1, age) * fl * uEmber * step(a.w, 0.25 + 0.75 * uEmber);',
      '    alpha = 1.0;',
      '  }',
      '  vType = ty; vRot = a.w * 6.2832 + uTime * (a.x - 0.5) * 0.4;',
      '  if (ty < 3.5) {',
      // 등 뒤 빛을 등진 연기 가장자리가 붉게 비친다 (전방 산란) + 땅의 붉은 빛
      '    vec3 toCam = normalize(cameraPosition - p), toL = normalize(vec3(uRupt.x, clamp(p.y, 0.5, 7.5), uRupt.z - 0.4) - p);',
      '    float sc = pow(max(dot(-toCam, toL), 0.0), 4.0);',
      '    col += uCrim * uBack * sc * 0.06 + uCrim * uUnder * 0.02 * (1.0 - smoothstep(0.0, 1.2, p.y - uRoot.y));',
      '  }',
      '  float f = svFogFactor(p);',
      '  if (ty < 3.5) col = mix(col, svFogColor, f); else col *= 1.0 - f;',
      '  vC = col; vA = alpha * uSmoke * (1.0 - 0.5 * f);',
      '  vec4 mv = viewMatrix * vec4(p, 1.0);',
      '  gl_PointSize = ty > 3.5 ? 2.0 + a.w * 2.5 : clamp(size * uPix / max(-mv.z, 0.1), 1.0, 400.0);',
      '  if (vA < 0.002 && ty < 3.5) gl_PointSize = 0.0;',
      '  gl_Position = projectionMatrix * mv;',
      '}'
    ].join('\n');
    var PFS = [
      'uniform sampler2D uTex; varying vec3 vC; varying float vA, vRot, vType;',
      'void main(){',
      '  vec2 q = gl_PointCoord - 0.5;',
      '  if (vType > 3.5) { float rr = length(q) * 2.0; gl_FragColor = vec4(vC * exp(-rr * rr * 5.0), 0.0); return; }',
      '  float c = cos(vRot), s = sin(vRot); q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);',
      '  float a = clamp(texture2D(uTex, q + 0.5).a * 1.7, 0.0, 1.0) * vA;',
      '  if (a < 0.003) discard;',
      '  gl_FragColor = vec4(vC * a, a);',
      '}'
    ].join('\n');
    var smoke = new THREE.Points(pg, new THREE.ShaderMaterial({
      uniforms: PU, vertexShader: PVS, fragmentShader: PFS, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor
    }));
    smoke.frustumCulled = false; smoke.layers.set(ENT); smoke.renderOrder = 6;
    ctx.scene.add(smoke);

    // ==================================================================
    // 7. 눈 (블룸 뒤라 빛번짐까지 직접 그린다) · 등 뒤 역광 · 마지막 눈빛 폭발
    // ==================================================================
    var EU = { uEye: { value: 0 }, uFlare: { value: 0 }, uPix: { value: 800 }, uEyeL: { value: new V3() }, uEyeR: { value: new V3() }, uHot: { value: C3(PAL.crimsonHot) } };
    var eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    eg.setAttribute('aIdx', new THREE.BufferAttribute(new Float32Array([0, 1]), 1));
    var eyes = new THREE.Points(eg, new THREE.ShaderMaterial({
      uniforms: EU, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      vertexShader: [
        'uniform float uFlare, uPix; uniform vec3 uEyeL, uEyeR; attribute float aIdx; varying float vS, vK;',
        'void main(){ vec3 p = aIdx < 0.5 ? uEyeL : uEyeR; vec4 mv = viewMatrix * vec4(p, 1.0);',
        '  vS = max(0.6 * uPix / max(-mv.z, 0.1), 1.0); float px = clamp((1.0 + 2.7 * uFlare) * vS, 12.0, 900.0);',
        '  vK = px / vS; gl_PointSize = px; gl_Position = projectionMatrix * mv; }'
      ].join('\n'),
      fragmentShader: [
        'uniform float uEye, uFlare; uniform vec3 uHot; varying float vS, vK;',
        'void main(){',
        '  vec2 q = (gl_PointCoord - 0.5) * 2.0 * vK;',                            // q: 평소 크기(0.6m) 기준 좌표
        '  float cr = max(0.033, 2.6 / vS);',                                         // 멀리서도 1~2픽셀의 핵은 남긴다
        '  float core = exp(-(q.x * q.x + q.y * q.y * 2.6) / (cr * cr)) * min(1.0, 0.033 / cr * 2.0);',
        '  float r2 = dot(q, q);',
        '  float glow = exp(-r2 * 140.0) * 0.5 + exp(-r2 * 22.0) * 0.06 + (exp(-r2 * 4.0) * 0.3 + exp(-r2 * 0.9) * 0.12) * uFlare;',
        '  float streak = exp(-abs(q.y) * 70.0) * exp(-abs(q.x) * 4.5) * 0.12;',
        '  vec3 c = uHot * (glow + streak) + vec3(3.2, 1.0, 0.55) * core;',
        '  gl_FragColor = vec4(c * uEye, 1.0);',
        '}'
      ].join('\n')
    }));
    eyes.frustumCulled = false; eyes.layers.set(ENT); eyes.renderOrder = 30;
    ctx.scene.add(eyes);

    // 웃는 입: 어둠 속에 달아오른 들쭉날쭉한 이빨
    var grinTex = lib.canvasTex(256, 128, function (g) {
      g.shadowColor = 'rgba(255,90,40,0.9)'; g.shadowBlur = 14; g.fillStyle = '#fff';
      g.beginPath(); g.moveTo(14, 28);
      g.quadraticCurveTo(128, 70, 242, 28); g.quadraticCurveTo(128, 154, 14, 28); g.fill();
      g.shadowBlur = 0; g.globalCompositeOperation = 'destination-out';
      for (var k = 1; k < 10; k++) {
        var u = k / 10, x = 14 + 228 * u, top = 28 + 84 * u * (1 - u), bot = 28 + 252 * u * (1 - u);
        g.beginPath(); g.moveTo(x - 5, top - 3); g.lineTo(x, top + (bot - top) * 0.55); g.lineTo(x + 5, top - 3); g.fill();
        g.beginPath(); g.moveTo(x + 7, bot + 3); g.lineTo(x + 11, bot - (bot - top) * 0.4); g.lineTo(x + 15, bot + 3); g.fill();
      }
    });
    var grin = new THREE.Sprite(new THREE.SpriteMaterial({ map: grinTex, color: new THREE.Color(2.6, 0.42, 0.12), blending: THREE.AdditiveBlending,
      transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false }));
    grin.layers.set(ENT); grin.renderOrder = 31; ctx.scene.add(grin);
    // 몸이 흩어질 때 얼굴 뒤에 남는 어둠: 밝은 인장 앞에서도 눈과 입이 보인다
    var veil = new THREE.Sprite(new THREE.SpriteMaterial({ map: lib.glowTexture(), color: new THREE.Color(0.004, 0.001, 0.001),
      transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false }));
    veil.layers.set(ENT); veil.renderOrder = 29; veil.scale.set(1.5 * (L.messenger.scale || 1), 1.7 * (L.messenger.scale || 1), 1); ctx.scene.add(veil);

    // 거대한 낫: 비틀린 자루 · 초승달 날 · 달아오른 날 끝 (원점 = 손이 쥐는 자리)
    var scythe = (function () {
      var list = [];
      function put(g, glow) {
        var q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, a = new Float32Array(n);
        a.fill(glow); q.setAttribute('aGlow', new THREE.BufferAttribute(a, 1)); list.push(q);
      }
      function curve(p) { return new THREE.CatmullRomCurve3(p.map(function (v) { return new V3(v[0], v[1], 0); })); }
      put(new THREE.TubeGeometry(curve([[0.05, -1.75], [-0.03, -0.9], [0.02, 0], [-0.04, 0.9], [0.03, 1.6], [0, 2.22]]), 48, 0.04, 8, false), 0);
      [-1.7, -0.28, -0.16, 0.16, 0.28, 1.72, 1.9].forEach(function (y) {
        var t = new THREE.TorusGeometry(0.056, 0.018, 6, 14); t.rotateX(Math.PI / 2); t.translate(0, y, 0); put(t, 0);
      });
      function plate(sh, depth) { var g = new THREE.ExtrudeGeometry(sh, { depth: depth, bevelEnabled: false, curveSegments: 28 }); g.translate(0, 0, -depth / 2); put(g, 0); }
      var bl = new THREE.Shape();
      bl.moveTo(-0.04, 2.24); bl.bezierCurveTo(0.55, 2.82, 1.55, 2.58, 2.0, 1.3);
      bl.bezierCurveTo(1.45, 1.98, 0.85, 2.1, 0.46, 1.96); bl.lineTo(0.36, 1.76); bl.lineTo(0.22, 1.94); bl.lineTo(0.0, 1.86); bl.closePath();
      plate(bl, 0.035);
      var sp = new THREE.Shape();
      sp.moveTo(0, 2.24); sp.quadraticCurveTo(-0.3, 2.36, -0.66, 2.08); sp.quadraticCurveTo(-0.3, 2.13, 0, 1.96); sp.closePath();
      plate(sp, 0.03);
      var pt = new THREE.ConeGeometry(0.05, 0.36, 8); pt.translate(0, 2.4, 0); put(pt, 0);
      var edge = new THREE.CubicBezierCurve3(new V3(2.0, 1.3, 0), new V3(1.45, 1.98, 0), new V3(0.85, 2.1, 0), new V3(0.46, 1.96, 0));
      put(new THREE.TubeGeometry(edge, 40, 0.016, 6, false), 1);
      var geoS = lib.merge(list); list.forEach(function (g) { g.dispose(); });
      var su = Object.assign({ uTime: { value: 0 }, uShow: { value: 0 }, uGlowK: { value: 0 }, uHot: { value: C3(PAL.crimsonHot) }, uCrim: { value: C3(PAL.crimson) } }, lib.fogUniforms());
      var mat = new THREE.ShaderMaterial({
        uniforms: su, side: THREE.DoubleSide,
        vertexShader: [
          'attribute float aGlow; varying vec3 vW, vN, vB; varying float vG;',
          'void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vB = position; vG = aGlow;',
          '  gl_Position = projectionMatrix * viewMatrix * w; }'
        ].join('\n'),
        fragmentShader: [
          'uniform float uTime, uShow, uGlowK; uniform vec3 uHot, uCrim; varying vec3 vW, vN, vB; varying float vG;',
          lib.NOISE_GLSL, lib.FOG_GLSL,
          'void main(){',
          '  float d = svFbm3(vB * 3.2 + vec3(0.0, -uTime * 0.4, 0.0)), thr = uShow * 1.1 - 0.05;',
          '  if (d > thr) discard;',
          '  float edge = (1.0 - smoothstep(0.0, 0.06, thr - d)) * (1.0 - smoothstep(0.9, 1.0, uShow));',
          '  vec3 N = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0), V = normalize(cameraPosition - vW);',
          '  float fr = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.0);',
          '  float grain = svNoise3(vB * vec3(14.0, 5.0, 14.0));',
          '  vec3 col = vec3(0.006, 0.0045, 0.005) * (0.6 + grain) + uCrim * (0.12 * grain + 0.9 * fr + 0.5 * max(N.y, 0.0)) * 0.55;',
          '  col += uHot * (vG * (0.55 + 0.9 * uGlowK) + edge * 1.1);',
          '  gl_FragColor = vec4(svFog(col, vW), 1.0);',
          '}'
        ].join('\n')
      });
      var m = new THREE.Mesh(geoS, mat);
      m.frustumCulled = false; m.layers.set(ENT); m.renderOrder = 5; root.add(m);
      return m;
    })();
    // 낫의 세 자세: 등에 비스듬히 멘 모습 → 뽑는 중(날이 등 뒤로 돌아 나온다) → 머리 위
    function quatZY(z, y) {
      var q = new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), z);
      return q.multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), y));
    }
    var SQB = quatZY(0.72, Math.PI), SQM = quatZY(0.28, Math.PI * 0.5), SQ1 = quatZY(-0.34, 0);
    // 오른손이 지나는 길 (몸 기준 좌표, 1배 크기)
    var GRIP = new V3(-0.5, 3.5, -0.62), PULL = new V3(-1.5, 4.12, -0.3), HIGH = new V3(-1.38, 4.52, 0.32);
    var POLE0 = new V3(-1, 0.55, 0.15), POLE1 = new V3(-1, -0.5, -0.1);
    var _hand = new V3(), _pole = new V3(), _s = new V3(), _e = new V3(), _tg = new V3(), _d = new V3(), _pp = new V3(), _palm = new V3();
    var _qp = new THREE.Quaternion(), _qu = new THREE.Quaternion(), _qf = new THREE.Quaternion();
    var D1 = BD[BI.foreR].rest.clone(), D2 = BD[BI.handR].rest.clone(), L1 = D1.length(), L2 = D2.length() + 0.1;
    D1.normalize(); D2.normalize();
    function handPath(d, outV) {                       // d: 뽑기 진행 0..1 (잡은 자리 → 바깥 → 위)
      var a = 1 - d;
      // 2차 베지어: PULL 을 지나 HIGH 로
      return outV.set(0, 0, 0).addScaledVector(GRIP, a * a).addScaledVector(_pp.copy(PULL).multiplyScalar(2).addScaledVector(GRIP, -0.5).addScaledVector(HIGH, -0.5), 2 * a * d).addScaledVector(HIGH, d * d);
    }
    // 두 마디 역운동학: 오른손(손바닥)이 target 에 닿도록 위팔 · 아래팔을 돌리고, 가중치 w 로 원래 몸짓과 섞는다
    function reachRight(target, pole, w) {
      root.updateMatrixWorld(true);
      B.upperR.getWorldPosition(_s);
      root.localToWorld(_tg.copy(target));
      var l1 = L1 * SC, l2 = L2 * SC;
      _d.subVectors(_tg, _s);
      var dist = clamp(_d.length(), Math.abs(l1 - l2) + 0.05, l1 + l2 - 0.02);
      _d.normalize();
      _pp.copy(pole).applyQuaternion(root.quaternion);
      _pp.addScaledVector(_d, -_pp.dot(_d)).normalize();
      var cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
      _e.copy(_s).addScaledVector(_d, l1 * cosA).addScaledVector(_pp, l1 * Math.sqrt(1 - cosA * cosA));
      B.clavR.getWorldQuaternion(_qp).invert();
      _qu.setFromUnitVectors(D1, _pp.subVectors(_e, _s).normalize().applyQuaternion(_qp));
      B.upperR.quaternion.slerp(_qu, w);
      B.upperR.updateMatrixWorld(true);
      B.upperR.getWorldQuaternion(_qp).invert();
      B.foreR.getWorldPosition(_e);
      _tg.copy(_s).addScaledVector(_d, dist);
      _qf.setFromUnitVectors(D2, _pp.subVectors(_tg, _e).normalize().applyQuaternion(_qp));
      B.foreR.quaternion.slerp(_qf, w);
    }

    var glowTex = lib.glowTexture();
    var halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(0.55, 0.035, 0.02), blending: THREE.AdditiveBlending,
      transparent: true, opacity: 0, depthWrite: false, fog: false }));
    halo.scale.set(6.0 * SC, 8.5 * SC, 1); halo.layers.set(0); halo.renderOrder = 2; ctx.scene.add(halo);
    var flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(2.4, 0.16, 0.05), blending: THREE.AdditiveBlending,
      transparent: true, opacity: 0, depthWrite: false, fog: false }));
    flare.layers.set(0); flare.renderOrder = 3; ctx.scene.add(flare);

    // ==================================================================
    // 8. 움직임 (모두 t 와 s 의 순수 함수)
    // ==================================================================
    var EYE_OFF = [new V3(0.058, 0.205, 0.085), new V3(-0.058, 0.205, 0.085)], MOUTH_OFF = new V3(0, -0.01, 0.03);
    var _a = new V3(), _b = new V3(), _v2 = new THREE.Vector2(), rest = BD.map(function (b) { return b.rest; });
    var puffLocal = new V3(-0.2, 0.03, 0.35), PM = SV.paths.messenger(T.footstep, {});
    var BLUE = [16.62, 18.27, 20.47, 22.97];

    function pose(t, s, camPos) {
      for (var k = 0; k < bones.length; k++) { bones[k].position.copy(rest[k]); bones[k].rotation.set(0, 0, 0); }
      var br = Math.sin(t * TAU / 4.8), bAmt = 0.5 + 0.5 * br, em = s.emphasis, vo = s.voice;
      var sw = ss(17.45, 17.95, t) * (1 - ss(18.22, 18.6, t));          // 앞으로 내딛는 다리
      var trail = ss(17.6, 18.25, t) * (1 - ss(18.35, 18.9, t));        // 뒤에 남는 다리
      var lean = ss(17.35, 17.8, t) * (1 - ss(18.3, 18.9, t));
      var dip = 0.03 * gs(t, 17.9, 0.18) - 0.075 * gs(t, 18.3, 0.12) + 0.012 * gs(t, 18.55, 0.1);
      var sway = 0.05 * gs(t, 17.7, 0.22) - 0.06 * gs(t, 18.3, 0.18);
      B.hips.position.y += dip + 0.006 * br;
      B.hips.rotation.z = sway; B.hips.rotation.y = 0.07 * sw;
      B.spine.rotation.x = 0.07 * lean + 0.012 * br; B.spine.rotation.y = 0.015 * n1(t * 0.25 + 5);
      // 오른팔 몸짓: "You will obey" 에서 앞으로 손을 뻗고, "exception" 에서 발톱을 움켜쥔다
      var G = sst((t - 22.4) / 0.8), CL = ss(23.88, 24.08, t);
      B.chest.rotation.x = 0.03 * lean - 0.02 * bAmt - 0.035 * vo;
      B.chest.rotation.z = -0.6 * sway + 0.012 * n1(t * 0.3 + 2);
      var RS = s.scytheDraw, REACH = s.scytheReach, HOLD = ss(0.75, 1.0, REACH);
      var twist = REACH * (1 - ss(0.1, 0.8, RS));                       // 어깨 너머로 손을 뻗을 때 몸을 튼다
      B.chest.rotation.y = -0.09 * sw - 0.06 * G + 0.1 * RS - 0.24 * twist;
      B.clavL.rotation.z = 0.025 * bAmt + 0.02 * vo + 0.06 * G; B.clavR.rotation.z = -0.025 * bAmt - 0.02 * vo - 0.22 * RS;
      // 다리
      B.thighR.rotation.x = -0.5 * sw; B.shinR.rotation.x = 0.55 * gs(t, 17.82, 0.2);
      B.thighL.rotation.x = 0.32 * trail; B.shinL.rotation.x = 0.25 * gs(t, 18.45, 0.15);
      // 목과 머리: 고개를 기울인 뒤 플레이어를 내려다보며 따라간다
      var tilt = s.headTilt, track = ss(18.6, 19.4, t);
      var hy = root.position.y + L.messenger.eyeHeight - camPos.y, hd = Math.hypot(camPos.x - root.position.x, camPos.z - root.position.z);
      var tp = Math.atan2(hy, Math.max(hd, 1));
      B.neck.rotation.x = 0.06 * tilt + 0.05 * em + 0.35 * tp * track;
      B.neck.position.z += 0.03 * em;
      B.head.rotation.x = -0.05 * (1 - tilt) + 0.12 * tilt + 0.6 * tp * track + 0.11 * em + 0.025 * vo * Math.sin(t * 4.3);
      B.head.rotation.z = 0.09 * tilt * (1 - 0.4 * track) + 0.015 * n1(t * 0.4 + 9);
      B.head.rotation.y = 0.03 * n1(t * 0.33 + 4) * (1 - 0.5 * track);
      B.jaw.rotation.x = 0.14 * vo * (0.6 + 0.4 * Math.sin(t * 11.0)) + 0.06 * em;
      // 팔과 손
      [1, -1].forEach(function (sd) {
        var S = sd > 0 ? 'L' : 'R', g = sd > 0 ? G : 0;
        B['upper' + S].rotation.set(lerp(-0.1 + (sd > 0 ? -0.1 : 0.06) * sw, -0.8, g), 0, lerp(sd * 0.17, sd * 0.62, g));
        B['fore' + S].rotation.set(lerp(-0.32 - 0.03 * br, -0.3, g), -0.9 * g, 0);
        B['hand' + S].rotation.set(-0.12 + 0.25 * g, -0.5 * g, -sd * 0.16 * (1 - g));
        if (sd < 0 && REACH > 0) B.handR.rotation.set(-0.12 * (1 - REACH), 0, 0.16 * (1 - REACH));
        var curlBase = 0.24 + 0.35 * em + 0.3 * s.stepImpact;
        curlBase = lerp(curlBase, 0.06, g * (1 - CL)) + 0.85 * CL * (sd > 0 ? 1 : 0.25);
        if (sd < 0) curlBase = lerp(curlBase, 0.95, HOLD);
        for (var i = 0; i < 4; i++) {
          var tw = 0.06 * n1(t * 0.7 + i * 3.1 + sd * 7);
          for (var j = 0; j < 3; j++) {
            var b = B['f' + S + i + j], c = (curlBase + tw) * [1.0, 1.25, 1.1][j] + [0.02, 0.06, 0.12][i % 3] * 0.5;
            b.rotation.set(j === 0 ? (i - 1.5) * 0.06 * (1 + em + g) : 0, 0, -sd * c);
          }
        }
        B['t' + S + '0'].rotation.set(0.15, 0, -sd * (0.25 + 0.4 * CL));
        B['t' + S + '1'].rotation.set(0, 0, -sd * (0.3 + 0.4 * CL));
      });
      // 웃음: 고개를 뒤로 젖히고 어깨를 들썩인다
      var LA = s.laugh, LP = s.laughPulse * LA;
      B.hips.position.y += 0.05 * LP;
      B.spine.rotation.x += -0.05 * LA + 0.06 * LP;
      B.chest.rotation.x += -0.14 * LA + 0.15 * LP;
      B.clavL.rotation.z += 0.14 * LP; B.clavR.rotation.z -= 0.14 * LP;
      B.neck.rotation.x += -0.12 * LA;
      B.head.rotation.x += -0.34 * LA + 0.22 * LP;
      B.head.rotation.z += 0.12 * LA * Math.sin(t * 3.1);
      B.jaw.rotation.x += LA * (0.22 + 0.3 * LP);
      B.head.rotation.y -= 0.14 * twist;
      // 오른팔: 등 뒤의 자루를 잡고 → 뽑아 치켜든다 (웃을 때는 함께 들썩인다)
      if (REACH > 0.001) {
        handPath(RS, _hand);
        _hand.y += 0.1 * LP;
        _pole.copy(POLE0).lerp(POLE1, RS);
        reachRight(_hand, _pole, REACH);
      }
    }

    return {
      update: function (t, s) {
        var pr = s.presence, live = t > 15.45 && !s.cut;
        smoke.visible = live; body.visible = live && pr > 0.001; eyes.visible = live && (body.visible || t > T.laugh[0]) && s.eye > 0.001;
        proxy.visible = live && pr > 0.5; halo.visible = body.visible; flare.visible = live && t > T.eyeFlare - 0.2;
        scythe.visible = body.visible;
        var grinA = ss(T.laugh[0], T.laugh[0] + 0.35, t) * (1 - ss(T.flash - 0.3, T.flash, t));
        grin.visible = live && grinA > 0.001;
        veil.visible = grin.visible && s.vanish > 0.001;
        if (!live) return;
        var cp = s.camPos, M = s.messenger;
        root.position.set(M.x, M.y, M.z);
        var yaw = Math.atan2(cp.x - M.x, cp.z - M.z);
        root.rotation.set(0, yaw, 0);
        pose(t, s, cp);
        root.updateMatrixWorld(true);

        // 낫은 오른손을 따라가고, 치켜들면서 날이 머리 위로 돌아온다
        if (scythe.visible) {
          var held = ss(T.scytheReach[1] - 0.12, T.scytheDraw[0], t), d = s.scytheDraw;
          B.handR.localToWorld(_palm.set(0, -0.1, 0.03)); root.worldToLocal(_palm);
          scythe.position.copy(GRIP).lerp(_palm, held);       // 잡기 전에는 등에, 잡은 뒤에는 손에
          if (d < 0.5) scythe.quaternion.copy(SQB).slerp(SQM, d * 2);
          else scythe.quaternion.copy(SQM).slerp(SQ1, d * 2 - 1);
          scythe.rotateZ(0.07 * s.laughPulse * s.laugh);
          var su = scythe.material.uniforms;
          su.uTime.value = t; su.uShow.value = ss(0.0, 0.9, pr);
          su.uGlowK.value = 0.5 * s.emphasis + 0.8 * s.laughPulse + 0.7 * lib.pulse(t, T.scytheDraw[1], 0.05, 0.4);
          scythe.updateMatrixWorld(true);
        }

        // 천: 걸음의 끌림 (속도에 반대) + 멈춘 뒤의 되흔들림
        var k = (t - T.step[0]) / (T.step[1] - T.step[0]), vel = 0;
        if (k > 0 && k < 1) vel = 30 * k * k * (1 - k) * (1 - k);       // sst 의 도함수
        var after = t - T.step[1], drag = -0.22 * vel + (after > 0 ? 0.1 * Math.exp(-after * 2.4) * Math.sin(after * 5.5) : 0);
        var rv = s.reveal;
        U.uTime.value = t; U.uPresence.value = pr; U.uDetail.value = ss(0.45, 1.0, pr);
        U.uBreath.value = 0.4 * (0.5 + 0.5 * Math.sin(t * TAU / 4.8)) + 0.8 * s.voice + 0.5 * s.emphasis;
        U.uDrag.value = drag; U.uLift.value = 0.6 + 0.4 * ss(16.0, 18.0, t);
        var flareK = ss(T.eyeFlare, T.flash + 0.05, t);
        U.uRuptI.value = rv * ((0.3 + 0.7 * s.rupture) * (1 + 0.3 * s.voice + 0.6 * s.emphasis) + 0.15 * s.redLight);
        U.uSigilI.value = rv * (0.25 + 0.75 * s.sigilEnergy) * s.sigil * (1 + 0.25 * s.voice + 0.5 * s.emphasis + 1.5 * flareK);
        var bl = 0.6 * s.lightning;
        for (var i = 0; i < BLUE.length; i++) bl += lib.pulse(t, BLUE[i], 0.03, 0.14);
        U.uBlue.value = rv * bl;
        U.uEye.value = s.eye; U.uMouthI.value = 0.35 * s.voice + 0.3 * s.emphasis + s.laugh * (0.8 + 1.4 * s.laughPulse) + 0.6 * flareK;
        U.uGlyph.value = rv * U.uDetail.value * (0.03 + 0.22 * s.voice + 0.4 * s.emphasis + 0.8 * flareK);
        U.uEdgeI.value = 1.6 * (1 - ss(0.92, 1.0, pr));
        U.uUnder.value = rv * (0.4 + 0.6 * s.crackSpread) * (1 + 0.5 * s.crackPulse);
        U.uFill.value = rv * 0.35 * s.flameAll;
        B.head.localToWorld(U.uEyeL.value.copy(EYE_OFF[0]));
        B.head.localToWorld(U.uEyeR.value.copy(EYE_OFF[1]));
        B.jaw.localToWorld(U.uMouth.value.copy(MOUTH_OFF));
        U.uRupt.value.z = Math.min(L.rupture.z, M.z - 0.8);

        // 연기
        var cam = s.camera || ctx.camera;
        ctx.renderer.getDrawingBufferSize(_v2);
        var pix = _v2.y / (2 * Math.tan(cam.fov * Math.PI / 360));
        PU.uTime.value = t; PU.uPresence.value = pr; PU.uPix.value = pix; PU.uYaw.value = yaw; PU.uRoot.value.copy(root.position);
        PU.uImpactAge.value = t - T.footstep;
        PU.uPuff.value.set(PM.x, PM.y, PM.z).add(puffLocal);
        PU.uVanish.value = s.vanish;
        PU.uEmber.value = rv * (0.25 + 1.2 * ss(15.9, 16.4, t) * (1 - ss(17.2, 18.0, t)) + 0.4 * s.emphasis + 2.2 * s.vanish * (1 - ss(T.eyeFlare, T.flash, t)));
        PU.uBack.value = U.uRuptI.value + U.uSigilI.value;
        PU.uUnder.value = U.uUnder.value; PU.uRupt.value.z = U.uRupt.value.z;
        root.localToWorld(anchors[0].set(0, 0.35, 0.1));
        root.localToWorld(anchors[1].set(0, 0.9, -0.75));
        B.foreL.getWorldPosition(_a); B.handL.getWorldPosition(_b); anchors[2].copy(_a).lerp(_b, 0.82);
        B.foreR.getWorldPosition(_a); B.handR.getWorldPosition(_b); anchors[3].copy(_a).lerp(_b, 0.82);
        B.chest.localToWorld(anchors[4].set(0.8, -0.45, -0.05));
        B.chest.localToWorld(anchors[5].set(-0.8, -0.45, -0.05));
        B.head.localToWorld(anchors[6].set(0, 0.5, -0.05));

        // 눈
        EU.uEye.value = s.eye * (0.93 + 0.07 * n1(t * 7.0 + 3.0)) * (t < T.laugh[0] ? ss(0.5, 0.8, pr) : 1);   // 몸이 사라져도 눈과 입은 남는다
        EU.uFlare.value = flareK; EU.uPix.value = pix * SC;
        if (veil.visible) {
          B.head.localToWorld(veil.position.set(0, 0.14, 0.1));
          veil.material.opacity = grinA * ss(0.1, 0.7, s.vanish);
        }
        if (grin.visible) {
          B.head.localToWorld(grin.position.set(0, 0.075 - 0.02 * s.laughPulse, 0.17));
          grin.scale.set(0.34 * SC * (1 + 0.12 * s.laughPulse), 0.18 * SC * (0.75 + 0.6 * s.laughPulse), 1);
          grin.material.opacity = grinA * (0.75 + 0.25 * Math.min(1, s.laughPulse));
        }
        EU.uEyeL.value.copy(U.uEyeL.value); EU.uEyeR.value.copy(U.uEyeR.value);

        // 등 뒤 역광 (블룸) · 마지막 눈빛 폭발
        root.localToWorld(halo.position.set(0, 2.5, -1.0));
        halo.material.opacity = rv * pr * (0.16 + 0.08 * s.voice + 0.18 * s.emphasis) + 0.5 * flareK;
        _a.copy(U.uEyeL.value).add(U.uEyeR.value).multiplyScalar(0.5);
        flare.position.copy(_a).addScaledVector(_b.subVectors(cp, _a).normalize(), 0.3);
        flare.scale.setScalar((0.8 + 4.5 * flareK) * SC);
        flare.material.opacity = 0.7 * flareK;
      }
    };
  } });
})();
