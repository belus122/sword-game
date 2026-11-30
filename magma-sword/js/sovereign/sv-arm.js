/*
 * sv-arm.js — 거대한 악마의 팔 (order 40)
 *
 * 왼쪽 들판(LAYOUT.arm)에서 땅을 찢고 솟은 고대의 팔뚝과 손. 7.0~8.6초 왼쪽 패닝으로 드러나고, 8.2초 V2 분출이 등 뒤에서 윤곽을 태운다.
 *   - 하나의 SkinnedMesh (뼈 16개): 팔뚝(힘줄·근육·척골 능선·뿔), 손바닥(낙인), 다섯 손가락(마디), 발톱, 부서진 청동 팔찌, 땅에 박힌 말뚝
 *   - 비늘·화석 같은 가죽, 깊은 균열과 천천히 맥동하는 용암 혈관은 모두 셰이더에서 절차적으로 만든다
 *   - 손가락 사이를 옮겨 다니는 불, 뚫고 나온 자리의 불과 균열, 바위 더미, 끊어진 쇠사슬, 떨어지는 재·먼지·파편, 연기
 *   - 조명 2개 (손바닥 불빛, 뿌리 불빛)
 */
(function (global) {
  'use strict';
  var SV = global.Sovereign;
  if (!SV || !SV.register) return;

  SV.register('arm', { order: 40, build: function (ctx) {
    var THREE = ctx.THREE, lib = ctx.lib, L = ctx.layout, scene = ctx.scene, renderer = ctx.renderer;
    var ss = lib.ss, clamp = lib.clamp, lerp = lib.lerp, n1 = lib.noise1, fbm = lib.fbm, pulse = lib.pulse;
    var PI = Math.PI, TAU = PI * 2;
    var R = lib.rng(4040);
    var AX = L.arm.x, AZ = L.arm.z;
    var S = L.arm.scale * 0.58;            // 팔 로컬 1 단위 = S m (8.6초 화각 안에 손끝까지 들어오도록)
    var SINK = 3.0, WY = 11.0, WX = -0.22; // 땅에 묻힌 깊이(단위), 손목 높이, 손목 젖힘

    function g(x, w) { var q = x / w; return Math.exp(-q * q); }
    function adiff(a, b) { var d = a - b; return d - Math.round(d / TAU) * TAU; }
    function sp(x, e) { return (x < 0 ? -1 : 1) * Math.pow(Math.abs(x), e); }

    // ------------------------------------------------------------------
    // 배치: 플레이어 쪽을 비스듬히 보고, 바깥(왼쪽)으로 살짝 기운다
    // ------------------------------------------------------------------
    var root = new THREE.Group(); root.name = 'arm';
    root.position.set(AX, lib.terrainH(AX, AZ) - SINK * S, AZ);
    root.rotation.order = 'YXZ';
    root.rotation.set(-0.04, Math.atan2(-AX, 2.45 - AZ) - 0.3, 0.27);
    root.scale.setScalar(S);
    scene.add(root); root.updateMatrixWorld(true);
    var rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    var C = new THREE.Vector3(0, SINK, 0).applyMatrix4(root.matrixWorld);   // 팔이 땅을 뚫은 중심
    var GROUND = lib.terrainH(C.x, C.z);

    // 뚫고 나온 자리의 솟아오른 땅
    function moundH(x, z) {
      var dx = x - C.x, dz = z - C.z, r = Math.sqrt(dx * dx + dz * dz);
      var b = 2.3 * g(r - 3.6, 2.5) * (0.45 + 0.95 * fbm(x * 0.33 + 4.1, z * 0.33 - 2.2, 3));
      b += 0.55 * (fbm(x * 0.9 + 5, z * 0.9, 2) - 0.5) * (1 - ss(6, 14, r));
      return lib.terrainH(x, z) + b * (1 - ss(8, 15, r)) - 0.45 * ss(12.5, 16, r);
    }

    // ------------------------------------------------------------------
    // 기하 도우미
    // ------------------------------------------------------------------
    // u: 둘레(wrapU 이면 닫힘), v: 길이. fn(u, v, out, uvOut). 감김 방향은 바깥쪽 법선이 되도록 맞춰 두었다.
    function grid(nu, nv, wrapU, wrapV, fn) {
      var cu = wrapU ? nu : nu + 1, cv = wrapV ? nv : nv + 1, n = cu * cv;
      var pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), vv = new Float32Array(n), idx = [], o = new THREE.Vector3(), uo = [0, 0];
      for (var j = 0; j < cv; j++) for (var i = 0; i < cu; i++) {
        var k = j * cu + i; uo[0] = i / nu; uo[1] = j / nv;
        fn(i / nu, j / nv, o, uo);
        pos[k * 3] = o.x; pos[k * 3 + 1] = o.y; pos[k * 3 + 2] = o.z; uv[k * 2] = uo[0]; uv[k * 2 + 1] = uo[1]; vv[k] = j / nv;
      }
      for (j = 0; j < nv; j++) for (i = 0; i < nu; i++) {
        var a = j * cu + i, b = j * cu + (i + 1) % cu, c = ((j + 1) % cv) * cu + i, d = ((j + 1) % cv) * cu + (i + 1) % cu;
        idx.push(a, c, b, b, c, d);
      }
      var geo = new THREE.BufferGeometry();
      geo.setIndex(idx);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      geo.userData.vv = vv;
      return geo;
    }
    // 곡선을 따라가는 관 (평행 이동 프레임). radius(u, v, th, j) -> [rx, rz]
    function pathTube(pts, nu, radius, ref0) {
      var nv = pts.length - 1, frames = [], T = new THREE.Vector3(), X = (ref0 || new THREE.Vector3(1, 0, 0)).clone();
      for (var j = 0; j <= nv; j++) {
        T.subVectors(pts[Math.min(nv, j + 1)], pts[Math.max(0, j - 1)]).normalize();
        X.addScaledVector(T, -X.dot(T)).normalize();
        frames.push([X.clone(), new THREE.Vector3().crossVectors(X, T)]);
      }
      return grid(nu, nv, true, false, function (u, v, out) {
        var j = Math.round(v * nv), F = frames[j], th = u * TAU, rr = radius(u, v, th, j);
        out.copy(pts[j]).addScaledVector(F[0], Math.cos(th) * rr[0]).addScaledVector(F[1], Math.sin(th) * rr[1]);
      });
    }
    var parts = [];
    // 뼈 가중치(두 뼈 사이 섞기)와 재질 번호를 붙인다. part: 0 팔뚝 1 손바닥 2 손가락 3 발톱·뿔 4 청동
    function finalize(geo, part, wfn) {
      var p = geo.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), ap = new Float32Array(n);
      var v = new THREE.Vector3(), o = [0, 0, 0];
      for (var i = 0; i < n; i++) {
        v.fromBufferAttribute(p, i); o[0] = 0; o[1] = 0; o[2] = 0; wfn(v, i, o);
        si[i * 4] = o[0]; si[i * 4 + 1] = o[1]; sw[i * 4] = 1 - o[2]; sw[i * 4 + 1] = o[2]; ap[i] = part;
      }
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      geo.setAttribute('aPart', new THREE.Float32BufferAttribute(ap, 1));
      delete geo.userData.vv;
      parts.push(geo);
      return geo;
    }
    function rigid(bi) { return function (v, i, o) { o[0] = bi; o[1] = bi; o[2] = 0; }; }

    // ------------------------------------------------------------------
    // 뼈대: 0 팔뚝 · 1 손목 · 손가락(검지·중지·약지·소지) 3마디씩 · 엄지 2마디
    // ------------------------------------------------------------------
    var FING = [
      { x: 1.85, y: 15.75, z: 0.05, splay: -0.17, segs: [2.75, 1.95, 1.45], r: 0.68, claw: 3.0, bend: 1.05, curl: [0.18, 0.78, 0.6] },
      { x: 0.62, y: 16.15, z: 0.0, splay: -0.03, segs: [3.05, 2.15, 1.55], r: 0.7, claw: 3.4, bend: 1.1, curl: [0.12, 0.74, 0.62] },
      { x: -0.62, y: 15.95, z: 0.0, splay: 0.13, segs: [2.85, 2.0, 1.5], r: 0.66, claw: 3.1, bend: 1.05, curl: [0.24, 0.8, 0.62] },
      { x: -1.8, y: 15.4, z: 0.05, splay: 0.3, segs: [2.3, 1.6, 1.25], r: 0.56, claw: 2.5, bend: 1.0, curl: [0.36, 0.85, 0.62] },
      { x: 2.2, y: 12.4, z: 0.45, splay: -0.9, segs: [2.4, 1.85], r: 0.78, claw: 2.8, bend: 1.0, curl: [0.55, 0.5], thumb: true }
    ];
    var bones = [], bRoot = new THREE.Bone(), bWrist = new THREE.Bone();
    bones.push(bRoot, bWrist); bRoot.add(bWrist);
    bWrist.position.set(0, WY, 0); bWrist.rotation.x = WX;
    FING.forEach(function (F, fi) {
      F.id = fi; F.bones = []; F.L = 0; F.bw = 0.55 * F.r;
      F.segs.forEach(function (sl) { F.L += sl; });
      var parent = bWrist;
      for (var k = 0; k < F.segs.length; k++) {
        var b = new THREE.Bone();
        if (k === 0) { b.position.set(F.x, F.y - WY, F.z); b.rotation.order = 'ZYX'; b.rotation.z = F.splay; }
        else b.position.set(0, F.segs[k - 1], 0);
        b.rotation.x = F.curl[k];
        parent.add(b); F.bones.push(bones.length); bones.push(b); parent = b;
      }
    });
    bRoot.updateMatrixWorld(true);

    // ---- 팔뚝: 타원 단면 + 근육 덩어리 + 손목으로 모이는 힘줄 + 척골 능선 + 혈관 ----
    function armBase(y) { return 1.68 + 0.6 * (1 - ss(2, 11, y)) + 0.45 * g(y - 4.5, 3.6); }
    function armR(th, y) {
      var r = armBase(y), k = ss(5, 11, y);
      var rx = r * lerp(1.12, 1.3, k), rz = r * lerp(0.84, 0.66, k), c = Math.cos(th), sn = Math.sin(th);
      var re = 1 / Math.sqrt(c * c / (rx * rx) + sn * sn / (rz * rz));
      var d = 0.16 * g(adiff(th, 0.35), 0.7) * g(y - 5.5, 3.5) + 0.14 * g(adiff(th, 1.75), 0.75) * g(y - 4.5, 3.5)
        + 0.12 * g(adiff(th, -1.4), 0.8) * g(y - 5.0, 4) + 0.08 * g(adiff(th, PI), 0.2);
      var ten = ss(6.5, 9, y) * (1 - ss(10.6, 11.8, y)), conv = 1 - 0.35 * k, i;
      for (i = 0; i < 4; i++) d += 0.09 * ten * g(adiff(th, PI / 2 + (-0.45 + 0.3 * i) * conv), 0.075);
      for (i = 0; i < 3; i++) d += 0.06 * ten * g(adiff(th, -PI / 2 + (-0.35 + 0.35 * i) * conv), 0.085);
      d += 0.045 * g(adiff(th, 1.15 + 0.35 * Math.sin(y * 0.45)), 0.05) * (1 - ss(8, 11, y));        // 굵은 혈관
      d += 0.035 * g(adiff(th, -0.6 + 0.3 * Math.sin(y * 0.6 + 1)), 0.045) * (1 - ss(7, 10.5, y));
      d += 0.22 * (fbm(c * 1.2 + y * 0.13 + 3, sn * 1.2 - y * 0.11, 4) - 0.5) + 0.07 * (fbm(c * 4 + y * 0.6, sn * 4 - y * 0.5, 3) - 0.5);
      return re + d * r;
    }
    finalize(grid(76, 100, true, false, function (u, v, out) {
      var th = u * TAU, y = lerp(-7, 12.0, v), rr = armR(th, y);
      out.set(Math.cos(th) * rr, y, Math.sin(th) * rr);
    }), 0, function (v, i, o) { o[0] = 0; o[1] = 1; o[2] = ss(8.6, 11.4, v.y); });

    // ---- 손바닥: 각진 초타원체, 오목한 안쪽, 엄지·소지 두덩, 손등의 마디 능선 ----
    var handM = new THREE.Matrix4().copy(bWrist.matrixWorld).multiply(new THREE.Matrix4().makeTranslation(0, -WY, 0));
    var palmGeo = grid(64, 46, true, false, function (u, v, out) {
      var th = u * TAU, la = -PI / 2 + v * PI, cl = Math.cos(la), sl = Math.sin(la);
      var x = sp(cl, 0.62) * sp(Math.cos(th), 0.62), y = sp(sl, 0.7), z = sp(cl, 0.62) * sp(Math.sin(th), 0.85);
      var py = 13.55 + y * 2.85, px = x * 2.55 * lerp(0.74, 1.05, ss(10.6, 15.2, py)), pz = z * lerp(1.15, 1.32, g(py - 13.2, 2.2));
      if (pz > 0) {
        var f = ss(0, 0.6, pz / 1.2);
        pz -= 0.38 * (1 - (px / 2.5) * (px / 2.5)) * g(py - 13.9, 1.7) * f;
        pz += 0.42 * g(Math.sqrt((px - 1.45) * (px - 1.45) + (py - 12.3) * (py - 12.3)), 1.15) * f;
        pz += 0.3 * g(Math.sqrt((px + 1.6) * (px + 1.6) + (py - 12.7) * (py - 12.7)), 1.25) * f;
      } else {
        var bk = ss(0, 0.6, -pz / 1.2);
        pz -= (0.16 * g(py - 15.5, 0.7) + 0.06 * Math.abs(Math.cos(px * 2.55)) * ss(12, 15, py)) * bk;
      }
      var nz = 1 + 0.05 * (fbm(px * 0.8 + 11, py * 0.8 + pz, 3) - 0.5);
      out.set(px * nz, py, pz * nz);
    });
    finalize(palmGeo, 1, function (v, i, o) { o[0] = 0; o[1] = 1; o[2] = ss(10.4, 11.8, v.y); });
    palmGeo.applyMatrix4(handM);

    // ---- 손가락: 기본 굽힘 자세로 묶는다 (움직임은 그 둘레의 작은 변화라 마디가 무너지지 않는다) ----
    function curlAt(F, s) { var a = 0, J = 0; for (var k = 0; k < F.segs.length; k++) { a += F.curl[k] * ss(J - F.bw, J + F.bw, s); J += F.segs[k]; } return a; }
    function fingerLine(F, s0, s1, n, outS, extra) {     // 손가락 틀(마디 위치·벌림만 적용)에서의 중심선
      var pts = [], p = new THREE.Vector3(0, -1.3, 0), s = -1.3, ds = 0.01;
      for (var j = 0; j <= n; j++) {
        var st = s0 + (s1 - s0) * j / n;
        while (s < st - 1e-6) { var h = Math.min(ds, st - s), a = curlAt(F, s + h * 0.5) + (extra ? extra(s + h * 0.5) : 0); p.y += Math.cos(a) * h; p.z += Math.sin(a) * h; s += h; }
        pts.push(p.clone()); if (outS) outS.push(st);
      }
      return pts;
    }
    function fingerFrame(F) {
      var m = new THREE.Matrix4().compose(new THREE.Vector3(F.x, F.y - WY, F.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, F.splay)), new THREE.Vector3(1, 1, 1));
      return new THREE.Matrix4().copy(bWrist.matrixWorld).multiply(m);
    }
    FING.forEach(function (F) {
      var M = fingerFrame(F), rb = F.r, rt = rb * 0.64, sEnd = F.L + 0.12, sArr = [], NV = 60;
      var pts = fingerLine(F, -1.3, sEnd, NV, sArr);
      var geo = pathTube(pts, 30, function (u, v, th, j) {
        var s = sArr[j], r = rb * (1 - 0.36 * clamp(s / F.L, 0, 1)), J = 0, pad = 0, back = 0, k;
        for (k = 0; k < F.segs.length; k++) {
          r += rb * 0.11 * g(s - J, 0.45 * rb);
          pad += g(s - (J + F.segs[k] * 0.5), F.segs[k] * 0.3); back += g(s - J, 0.42 * rb);
          J += F.segs[k];
        }
        var tipS = F.L - rt * 0.9;
        if (s > tipS) r *= Math.sqrt(Math.max(0.03, 1 - Math.pow((s - tipS) / (rt * 1.05 + 0.12), 2)));
        var sn = Math.sin(th), rx = r, rz = r * 0.86;
        if (sn > 0) rz += r * 0.1 * pad * sn * sn; else rz += r * 0.17 * back * sn * sn * (-sn);
        var nz = 1 + 0.07 * (lib.vnoise(Math.cos(th) * 2 + s * 0.9 + F.id * 7, sn * 2 + s * 0.6) - 0.5);
        return [rx * nz, rz * nz];
      });
      finalize(geo, 2, function (v, i, o) {
        var s = sArr[Math.round(geo.userData.vv[i] * NV)], J = 0, a = 1, b = F.bones[0], w = ss(-F.bw, F.bw, s);
        for (var k = 1; k < F.segs.length; k++) { J += F.segs[k - 1]; if (s > J - F.bw) { a = F.bones[k - 1]; b = F.bones[k]; w = ss(J - F.bw, J + F.bw, s); } }
        o[0] = a; o[1] = b; o[2] = w;
      });
      geo.applyMatrix4(M);
      // 발톱: 손끝에서 이어져 손바닥 쪽으로 길게 휜다
      var cs0 = F.L - rt * 0.6, cl = F.claw, base = F.L, cpts = fingerLine(F, cs0, cs0 + cl, 26, null, function (s) {
        var q = clamp((s - cs0) / cl, 0, 1); return F.bend * Math.pow(q, 1.35);
      });
      var cg = pathTube(cpts, 16, function (u, v, th) {
        var q = v, r = rt * 0.84 * Math.pow(1 - q, 0.85) + 0.008;
        r *= 1 + 0.35 * (1 - ss(0, 0.18, q));
        return [r * 0.72, r];
      });
      finalize(cg, 3, rigid(F.bones[F.bones.length - 1]));
      cg.applyMatrix4(M);
      void base;
      // 손등 마디의 작은 뿔
      if (!F.thumb) {
        var sp0 = new THREE.Vector3(0, 0.15, -rb * 0.55), sd = new THREE.Vector3(0, 0.55, -1).normalize(), spts = [];
        for (var q = 0; q <= 10; q++) spts.push(sp0.clone().addScaledVector(sd, q / 10 * 0.95).add(new THREE.Vector3(0, 0.25 * (q / 10) * (q / 10), 0)));
        var spg = pathTube(spts, 10, function (u, v) { var r = 0.2 * Math.pow(1 - v, 1.1) + 0.006; return [r, r]; });
        finalize(spg, 3, rigid(F.bones[0]));
        spg.applyMatrix4(new THREE.Matrix4().copy(bones[F.bones[0]].matrixWorld));
      }
    });

    // ---- 척골 능선을 따라 솟은 뿔 ----
    [[3.6, PI + 0.2, 2.0, 0.45], [4.9, PI, 2.4, 0.52], [7.6, PI - 0.15, 2.0, 0.45], [5.2, PI + 0.55, 1.3, 0.3], [5.0, PI - 0.6, 1.2, 0.28], [7.9, PI + 0.45, 1.1, 0.25],
      [10.0, PI + 0.05, 1.2, 0.28], [7.3, PI - 0.62, 0.9, 0.2]].forEach(function (d) {
      var y = d[0], th = d[1], rr = armR(th, y), nrm = new THREE.Vector3(Math.cos(th), 0, Math.sin(th));
      var st = new THREE.Vector3(nrm.x * (rr - 0.3 * d[3]), y, nrm.z * (rr - 0.3 * d[3])), dir = nrm.clone().add(new THREE.Vector3(0, 0.55, 0)).normalize(), pts = [];
      for (var q = 0; q <= 14; q++) { var k = q / 14; pts.push(st.clone().addScaledVector(dir, d[2] * k).add(new THREE.Vector3(0, d[2] * 0.3 * k * k, 0))); }
      finalize(pathTube(pts, 12, function (u, v) { var r = d[3] * (Math.pow(1 - v, 1.1) * (1 + 0.6 * (1 - ss(0, 0.2, v)))) + 0.008; return [r, r]; }, new THREE.Vector3(0, 1, 0)), 3, rigid(0));
    });

    // ---- 부서진 청동 팔찌: 두꺼운 띠, 들쭉날쭉 찢긴 끝, 리벳, 새겨진 글자 띠(uv) ----
    var BANDS = [{ y: 6.1, h: 1.4, th0: 2.55, span: TAU - 0.75 }, { y: 9.0, h: 1.0, th0: -0.95, span: TAU - 1.05 }];
    BANDS.forEach(function (B, bi) {
      var t = 0.28, R0 = armR(PI / 2, B.y) + 0.3;
      finalize(grid(120, 18, false, true, function (u, v, out, uvo) {
        var ph = v * TAU, c = Math.cos(ph), sn = Math.sin(ph), dr = t * sp(c, 0.35), dy = B.h * 0.5 * sp(sn, 0.35);
        var endk = Math.min(u, 1 - u) * B.span, side = u < 0.5 ? 1 : -1;
        var jag = 0.22 * fbm(dy * 3.1 + side * 5 + bi * 3, 1.7 + bi, 3) * (1 - ss(0, 0.06, Math.min(u, 1 - u)));
        var th = B.th0 + u * B.span + side * jag, y = B.y + dy;
        var Rr = armR(th, y) + 0.1 + t + dr;
        Rr += 0.06 * (fbm(th * 3 + bi, dy * 2.5, 3) - 0.5) + 0.3 * (1 - ss(0, 0.5, endk));
        if (c > 0) {
          var rv = Math.cos(th * 16) * 0.5 + 0.5;
          Rr += 0.05 * Math.pow(c, 4) * Math.pow(rv, 12) * (g(dy - 0.38 * B.h, 0.07) + g(dy + 0.38 * B.h, 0.07));
        }
        out.set(Math.cos(th) * Rr, y, Math.sin(th) * Rr);
        uvo[0] = u * B.span * R0 / (B.h * 0.72); uvo[1] = 0.5 + dy / B.h;
      }), 4, rigid(0));
    });

    // ---- 땅에 박힌 말뚝 (사슬이 끝나는 곳) — 월드에서 만들고 팔 로컬로 옮긴다 ----
    var STAKES = [];
    [[8.6, 1.4], [-3.4, 9.6]].forEach(function (o, si) {
      var x = C.x + o[0], z = C.z + o[1], gy = moundH(x, z), tow = new THREE.Vector3(C.x - x, 0, C.z - z).normalize();
      var up = new THREE.Vector3(0, 1, 0).addScaledVector(tow, 0.38).normalize(), base = new THREE.Vector3(x, gy - 1.6, z), pts = [];
      for (var q = 0; q <= 12; q++) pts.push(base.clone().addScaledVector(up, 3.6 * q / 12));
      var sg = pathTube(pts, 12, function (u, v) {
        var r = 0.12 + 0.2 * ss(0, 0.35, v) + 0.18 * g(v - 0.93, 0.05) + 0.05 * Math.pow(Math.abs(Math.cos(u * TAU * 2)), 8);
        if (v > 0.97) r *= 0.6;
        return [r, r];
      }, tow.clone());
      sg.applyMatrix4(rootInv); finalize(sg, 4, rigid(0));
      var top = base.clone().addScaledVector(up, 3.75), ring = [], rr = 0.42, ax = new THREE.Vector3().crossVectors(up, tow).normalize();
      for (q = 0; q <= 16; q++) { var a = q / 16 * TAU; ring.push(top.clone().addScaledVector(up, Math.sin(a) * rr).addScaledVector(tow, Math.cos(a) * rr)); }
      ring[16] = ring[0].clone();
      var rgeo = pathTube(ring, 8, function () { return [0.09, 0.09]; }, ax);
      rgeo.applyMatrix4(rootInv); finalize(rgeo, 4, rigid(0));
      STAKES.push(top.addScaledVector(up, rr));
      void si;
    });

    var armGeo = lib.merge(parts);
    parts.forEach(function (p) { p.dispose(); });

    // ------------------------------------------------------------------
    // 팔 재질: MeshStandard + 절차적 가죽·균열·용암·낙인·글자 띠·역광 (안개는 감독이 덧붙인다)
    // ------------------------------------------------------------------
    var U = {
      uArmTime: { value: 0 }, uArmReveal: { value: 0 }, uArmGround: { value: GROUND + 1.4 },
      uArmRim: { value: new THREE.Color(0, 0, 0) }, uArmCenter: { value: new THREE.Vector2(C.x, C.z) }
    };
    var ARM_FS_HEAD = [
      'uniform float uArmTime, uArmReveal, uArmGround; uniform vec3 uArmRim;',
      'varying vec3 vObj; varying float vPart; varying float vWY;',
      lib.NOISE_GLSL
    ].join('\n');
    var ARM_FS_FUNCS = [
      'float svCellEdge(vec3 p){',
      '  vec3 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;',
      '  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {',
      '    vec3 o = vec3(float(x), float(y), float(z)), c = i + o;',
      '    vec3 r = o + vec3(svHash3(c), svHash3(c + 17.31), svHash3(c + 41.73)) * 0.85 - f;',
      '    float d = dot(r, r);',
      '    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;',
      '  }',
      '  return sqrt(d2) - sqrt(d1);',
      '}',
      'float svCrackD(vec3 p){ p += (vec3(svNoise3(p * 3.3), svNoise3(p * 3.3 + 5.2), svNoise3(p * 3.3 + 9.7)) - 0.5) * 0.32; p += (vec3(svNoise3(p * 9.0), svNoise3(p * 9.0 + 3.3), svNoise3(p * 9.0 + 6.1)) - 0.5) * 0.2; float n = svNoise3(p) * 0.62 + svNoise3(p * 2.17 + 7.1) * 0.38; return abs(n - 0.5); }',
      'float svSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }',
      // 지어낸 글자: 칸마다 3×3 격자 점을 잇는 획 세 개 + 고리/점
      'float svGlyph(vec2 uv){',
      '  float id = floor(uv.x); vec2 q = vec2(fract(uv.x) - 0.5, (uv.y - 0.5) * 1.35);',
      '  float d = 10.0;',
      '  for (int k = 0; k < 3; k++) {',
      '    float fk = float(k);',
      '    vec2 a = floor(vec2(svHash(vec2(id, fk * 3.1 + 0.5)), svHash(vec2(id + 7.3, fk * 5.7 + 1.0))) * 2.999) - 1.0;',
      '    vec2 b = floor(vec2(svHash(vec2(id - 3.1, fk * 1.3 + 2.0)), svHash(vec2(id + 1.9, fk * 9.1 + 3.0))) * 2.999) - 1.0;',
      '    if (dot(a - b, a - b) < 0.5) b = vec2(a.x > 0.5 ? -1.0 : 1.0, a.y);',
      '    d = min(d, svSeg(q, a * 0.27, b * 0.27));',
      '  }',
      '  if (svHash(vec2(id, 11.0)) > 0.62) d = min(d, abs(length(q) - 0.2));',
      '  if (svHash(vec2(id, 13.0)) > 0.7) d = min(d, length(q - vec2(0.0, 0.31)) - 0.035);',
      '  d = min(d, abs(fract(uv.x) - 0.0) < 0.012 ? 0.0 : 10.0);',
      '  return min(d, min(abs(uv.y - 0.1), abs(uv.y - 0.9)) * 1.35);',
      '}',
      'float gH, gPlate, gN, gCrack, gHalo, gPolish, gGroove, gSoot;',
      'void svArmEval(){',
      '  gH = 0.0; gPlate = 0.0; gN = 0.0; gCrack = 0.0; gHalo = 0.0; gPolish = 0.0; gGroove = 0.0; gSoot = 0.0;',
      '  if (vPart < 2.5) {',
      '    float fq = vPart < 0.5 ? 1.0 : (vPart < 1.5 ? 1.3 : 2.3);',
      '    vec3 p = vObj * fq;',
      '    gPlate = smoothstep(0.03, 0.24, svCellEdge(p * vec3(1.2, 0.7, 1.2)));',     // 세로로 긴 비늘판
      '    gN = svFbm3(p * 1.9);',
      '    float rid = 1.0 - abs(svNoise3(p * vec3(2.6, 0.5, 2.6)) * 2.0 - 1.0);',  // 화석 같은 세로 결
      '    float cd = svCrackD(vObj * 0.42 + 1.7), fw = fwidth(cd);',
      '    float msk = smoothstep(0.38, 0.66, svNoise3(vObj * 0.11 + 3.0)) * (vPart < 0.5 ? 1.0 : (vPart < 1.5 ? 0.5 : 0.28));',
      '    float w = 0.017 * msk;',
      '    gCrack = (1.0 - smoothstep(w * 0.35, w + fw, cd)) * step(0.02, msk);',
      '    gHalo = (1.0 - smoothstep(0.0, w * 5.0 + fw * 2.0, cd)) * msk;',
      '    gH = gPlate * 0.55 + gN * 0.5 + rid * 0.22 - gCrack * 1.2 - gHalo * 0.3;',
      '  } else if (vPart < 3.5) {',
      '    gN = svNoise3(vObj * vec3(7.0, 2.2, 7.0));',
      '    gH = gN * 0.35 + svNoise3(vObj * 22.0) * 0.08;',
      '  } else {',
      '    gN = svFbm3(vObj * 2.4);',
      '    gGroove = 1.0 - smoothstep(0.03, 0.065, svGlyph(vUv));',
      '    gPolish = smoothstep(0.42, 0.72, gN);',
      '    gSoot = smoothstep(0.5, 0.72, svNoise3(vObj * 0.8 + 2.0));',
      '    gH = gN * 0.5 - gGroove * 0.5;',
      '  }',
      '}'
    ].join('\n');
    var BUMP_CHUNK = THREE.ShaderChunk.bumpmap_pars_fragment.replace('vec2 dHdxy_fwd() {',
      'vec2 dHdxy_fwd() {\n\t\tfloat svHH = bumpScale * gH; return vec2(dFdx(svHH), dFdy(svHH));');
    var armMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.05, bumpMap: lib.noiseTexture(), bumpScale: 0.075 });
    armMat.onBeforeCompile = function (sh) {
      for (var k in U) sh.uniforms[k] = U[k];
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aPart; varying vec3 vObj; varying float vPart; varying float vWY;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vPart = aPart;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvWY = (modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + ARM_FS_HEAD)
        .replace('#include <bumpmap_pars_fragment>', ARM_FS_FUNCS + '\n' + BUMP_CHUNK)
        .replace('#include <color_fragment>', [
          'svArmEval();',
          'vec3 svWN = inverseTransformDirection(normalize(vNormal), viewMatrix);',
          'vec3 alb;',
          'if (vPart < 2.5) {',
          '  alb = mix(vec3(0.018, 0.012, 0.01), vec3(0.075, 0.056, 0.046), gPlate * 0.6 + gN * 0.4);',
          '  alb = mix(alb, vec3(0.010, 0.007, 0.006), gHalo * 0.8);',                                    // 균열 둘레는 그을렸다
          '  alb = mix(alb, vec3(0.15, 0.14, 0.13), smoothstep(0.4, 0.95, svWN.y) * gPlate * 0.5);',      // 위를 향한 면에 내려앉은 재
          '} else if (vPart < 3.5) {',
          '  alb = vec3(0.016, 0.012, 0.011) * (0.7 + 0.6 * gN);',
          '} else {',
          '  alb = mix(vec3(0.085, 0.045, 0.022), vec3(0.26, 0.14, 0.06), gPolish);',
          '  alb = mix(alb, vec3(0.03, 0.026, 0.022), gSoot * 0.8);',
          '  alb = mix(alb, vec3(0.018, 0.01, 0.006), gGroove);',
          '}',
          'diffuseColor.rgb = alb;'
        ].join('\n'))
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vPart < 2.5 ? mix(0.9, 0.68, gPlate) : (vPart < 3.5 ? 0.3 : mix(0.62, 0.34, gPolish * (1.0 - gSoot)));')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vPart < 2.5 ? 0.04 : (vPart < 3.5 ? 0.25 : mix(0.45, 0.85, gPolish * (1.0 - gSoot)));')
        .replace('#include <emissivemap_fragment>', [
          '#include <emissivemap_fragment>',
          'float svPulse = 0.62 + 0.38 * sin(uArmTime * 1.15 - vObj.y * 0.33 + svNoise3(vObj * 0.17) * 5.0);',   // 천천히 위로 흐르는 맥동
          'vec3 svEm = vec3(0.0);',
          'if (vPart < 2.5) {',
          '  float heat = 0.35 + 0.65 * (1.0 - smoothstep(0.0, 17.0, vObj.y));',
          '  svEm += vec3(2.0, 0.3, 0.035) * gCrack * svPulse * (0.35 + 0.65 * heat);',
          '  svEm += vec3(0.5, 0.04, 0.008) * gHalo * svPulse * 0.35 * heat;',
          '  svEm += vec3(0.45, 0.05, 0.01) * (1.0 - gPlate) * (0.03 + 0.5 * gHalo) * heat * svPulse * 0.6;',    // 비늘 틈으로 새는 열
          '  if (vPart > 0.5 && vPart < 1.5) {',                                                            // 손바닥의 낙인
          '    vec2 bq = vec2(vObj.x - 0.1, vObj.y - 13.4); float br = length(bq), ba = atan(bq.y, bq.x);',
          '    float gap = step(fract(ba / 6.2832 * 5.0 + 0.07), 0.14);',
          '    float bd = min(abs(br - 1.3) + gap * 10.0, abs(br - 0.72));',
          '    for (int k = 0; k < 3; k++) { float an = 1.5708 + float(k) * 2.0944; vec2 dr = vec2(cos(an), sin(an)); bd = min(bd, svSeg(bq, dr * 0.3, dr * 1.75)); }',
          '    bd = min(bd, br - 0.12);',
          '    float fm = smoothstep(0.25, 0.7, vObj.z), beat = 0.55 + 0.45 * pow(0.5 + 0.5 * sin(uArmTime * 2.1), 6.0);',
          '    svEm += vec3(2.6, 0.36, 0.05) * (1.0 - smoothstep(0.03, 0.06 + fwidth(bd), bd)) * fm * beat;',
          '    svEm += vec3(0.55, 0.05, 0.01) * (1.0 - smoothstep(0.0, 0.3, bd)) * fm * 0.45 * beat;',
          '  }',
          '} else if (vPart > 3.5) {',
          '  svEm += vec3(0.9, 0.15, 0.02) * gGroove * (0.3 + 0.7 * svPulse) * 0.45;',                     // 글자 홈에 남은 열
          '}',
          'svEm += vec3(1.5, 0.26, 0.03) * exp(-abs(vWY - uArmGround) * 0.85) * (0.55 + 0.45 * svPulse);', // 땅과 맞닿은 용암 띠
          'totalEmissiveRadiance += svEm * uArmReveal;',
          'float svFres = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 4.0);',
          'totalEmissiveRadiance += uArmRim * svFres;'
        ].join('\n'));
    };
    armMat.customProgramCacheKey = function () { return 'sv-arm-skin'; };

    var arm = new THREE.SkinnedMesh(armGeo, armMat);
    arm.add(bRoot); arm.updateMatrixWorld(true);
    var skeleton = new THREE.Skeleton(bones);
    arm.bind(skeleton);
    arm.castShadow = true; arm.receiveShadow = true;
    root.add(arm);
    root.updateMatrixWorld(true);

    // ------------------------------------------------------------------
    // 자세: 손가락마다 다른 위상의 느린 굽힘 + 공용 움켜쥠 + 8.2초 분출에 움찔
    // ------------------------------------------------------------------
    var AMP = [0.07, 0.1, 0.085];
    function pose(t) {
      var cl = 0.06 * n1(t * 0.19 + 4.0) + 0.03 * n1(t * 0.47 + 9.0);
      for (var fi = 0; fi < FING.length; fi++) {
        var F = FING[fi], ph = fi * 3.7 + 1.3, tw = pulse(t, 8.24 + (4 - fi) * 0.05, 0.2, 0.85);
        for (var k = 0; k < F.bones.length; k++) {
          var b = bones[F.bones[k]];
          b.rotation.x = F.curl[k] + AMP[k] * (0.62 * n1(t * (0.33 + 0.07 * fi) + ph + k * 1.9) + 0.38 * n1(t * (0.81 + 0.05 * k) + ph * 2.3 + k))
            + cl * (0.6 + 0.3 * k) + 0.14 * tw * (k ? 1 : 0.4);
        }
        bones[F.bones[0]].rotation.z = F.splay + 0.03 * n1(t * 0.23 + ph * 1.7) - (F.thumb ? -0.05 : 0.03 * (fi - 1.5)) * tw;
      }
      bWrist.rotation.x = WX + 0.03 * n1(t * 0.17 + 2.0) - 0.04 * pulse(t, 8.22, 0.25, 1.0);
      bWrist.rotation.z = 0.025 * n1(t * 0.13 + 5.0);
      root.updateMatrixWorld(true);
    }
    var _p = new THREE.Vector3();
    function bonePt(bi, x, y, z, out) { return out.set(x, y, z).applyMatrix4(bones[bi].matrixWorld); }
    pose(8.0);

    // ------------------------------------------------------------------
    // 솟아오른 땅 (불타는 균열) + 바위 더미
    // ------------------------------------------------------------------
    var NR = 26, NT = 104, mpos = [], midx = [];
    for (var ir = 0; ir <= NR; ir++) for (var it = 0; it < NT; it++) {
      var rr0 = 2.2 + 13.8 * Math.pow(ir / NR, 1.5), an0 = it / NT * TAU, mx = C.x + Math.cos(an0) * rr0, mz = C.z + Math.sin(an0) * rr0;
      mpos.push(mx, moundH(mx, mz), mz);
    }
    for (ir = 0; ir < NR; ir++) for (it = 0; it < NT; it++) {
      var a0 = ir * NT + it, b0 = ir * NT + (it + 1) % NT, c0 = (ir + 1) * NT + it, d0 = (ir + 1) * NT + (it + 1) % NT;
      midx.push(a0, b0, c0, b0, d0, c0);
    }
    var moundGeo = new THREE.BufferGeometry();
    moundGeo.setIndex(midx); moundGeo.setAttribute('position', new THREE.Float32BufferAttribute(mpos, 3));
    var muv = []; for (var mi = 0; mi < mpos.length; mi += 3) muv.push(mpos[mi] * 0.18, mpos[mi + 2] * 0.18);
    moundGeo.setAttribute('uv', new THREE.Float32BufferAttribute(muv, 2));
    moundGeo.computeVertexNormals();
    var rockBump = lib.rockTexture([1, 1]);
    var moundMat = new THREE.MeshStandardMaterial({ color: 0x120c0a, roughness: 0.95, metalness: 0, bumpMap: rockBump, bumpScale: 0.35 });
    moundMat.onBeforeCompile = function (sh) {
      sh.uniforms.uArmTime = U.uArmTime; sh.uniforms.uArmReveal = U.uArmReveal; sh.uniforms.uArmCenter = U.uArmCenter;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvMW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uArmTime, uArmReveal; uniform vec2 uArmCenter; varying vec3 vMW;\n' + lib.NOISE_GLSL)
        .replace('#include <color_fragment>', [
          '#include <color_fragment>',
          'vec2 svD = vMW.xz - uArmCenter; float svR = length(svD);',
          'float svRad = abs(svFbm(normalize(svD) * 2.4 + svNoise(vMW.xz * 0.35) * 0.35) - 0.5);',   // 중심에서 뻗는 균열
          'float svRing = abs(svNoise(vMW.xz * 0.32 + 4.0) - 0.5);',                                   // 엇갈리는 균열
          'float svFw = fwidth(svRad) + fwidth(svRing);',
          'float svFiss = max(1.0 - smoothstep(0.0, 0.022 + svFw, svRad), (1.0 - smoothstep(0.0, 0.018 + svFw, svRing)) * 0.7);',
          'float svWide = max(1.0 - smoothstep(0.0, 0.09, svRad), 1.0 - smoothstep(0.0, 0.07, svRing));',
          'float svFall = exp(-max(svR - 3.0, 0.0) / 6.5);',
          'diffuseColor.rgb *= 1.0 - 0.75 * svWide * svFall;'
        ].join('\n'))
        .replace('#include <emissivemap_fragment>', [
          '#include <emissivemap_fragment>',
          'float svP = 0.65 + 0.35 * sin(uArmTime * 1.3 - svR * 0.45 + svNoise(vMW.xz * 0.2) * 4.0);',
          'vec3 svE = vec3(2.2, 0.4, 0.05) * svFiss * svFall + vec3(0.5, 0.05, 0.01) * svWide * svFall * 0.6;',
          'svE += vec3(1.3, 0.22, 0.03) * (1.0 - smoothstep(2.6, 5.2, svR)) * (0.5 + 0.5 * svNoise(vMW.xz * 0.9));',   // 팔 둘레에 고인 용암
          'totalEmissiveRadiance += svE * svP * uArmReveal;'
        ].join('\n'));
    };
    moundMat.customProgramCacheKey = function () { return 'sv-arm-mound'; };
    var mound = new THREE.Mesh(moundGeo, moundMat);
    mound.receiveShadow = true;
    scene.add(mound);

    // 바위: 판처럼 들린 지각 조각, 큰 바위, 흩어진 잔돌 (규모를 알려 준다)
    var BGU = THREE.BufferGeometryUtils, rocks = [], _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _ax = new THREE.Vector3();
    function rockPiece(geo, x, z, sx, sy, sz, q, sink, tint) {
      geo.deleteAttribute('uv'); geo.deleteAttribute('normal');
      geo = BGU.mergeVertices(geo);
      var p = geo.attributes.position, v = new THREE.Vector3(), sd = R() * 50;
      for (var i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        var n = fbm(v.x * 1.3 + sd, v.y * 1.3 + v.z * 1.1, 3);
        v.multiplyScalar(0.62 + n * 0.85); p.setXYZ(i, v.x, v.y, v.z);
      }
      _m.compose(_p.set(x, 0, z), q, _s.set(sx, sy, sz)); geo.applyMatrix4(_m);
      geo.computeBoundingBox();
      geo.translate(0, moundH(x, z) - geo.boundingBox.min.y - sink, 0);
      geo.computeVertexNormals();
      var n2 = p.count, uv = new Float32Array(n2 * 2), col = new Float32Array(n2 * 3), gl = new Float32Array(n2);
      for (i = 0; i < n2; i++) {
        v.fromBufferAttribute(p, i);
        uv[i * 2] = (v.x + v.y) * 0.35; uv[i * 2 + 1] = (v.z - v.y) * 0.35;
        var cv = tint * (0.8 + 0.4 * fbm(v.x * 0.7, v.z * 0.7 + v.y, 2));
        col[i * 3] = cv; col[i * 3 + 1] = cv * 0.92; col[i * 3 + 2] = cv * 0.86;
        gl[i] = 1 - ss(0, 0.9, v.y - moundH(v.x, v.z));
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aGlow', new THREE.BufferAttribute(gl, 1));
      rocks.push(geo);
    }
    var i2, ang, rad, x2, z2;
    for (i2 = 0; i2 < 15; i2++) {                                     // 들린 지각 판
      ang = i2 / 15 * TAU + R() * 0.3; rad = 3.9 + R() * 2.2; x2 = C.x + Math.cos(ang) * rad; z2 = C.z + Math.sin(ang) * rad;
      _ax.set(-Math.sin(ang), 0, Math.cos(ang));
      _q.setFromAxisAngle(_ax, -(0.5 + R() * 0.6)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -ang + (R() - 0.5) * 0.6));
      rockPiece(new THREE.IcosahedronGeometry(1, 2), x2, z2, 1.3 + R() * 1.3, 0.35 + R() * 0.25, 1.0 + R() * 1.1, _q, 0.4, 0.6);
    }
    for (i2 = 0; i2 < 16; i2++) {                                     // 큰 바위
      ang = R() * TAU; rad = 4.5 + R() * 8; x2 = C.x + Math.cos(ang) * rad; z2 = C.z + Math.sin(ang) * rad;
      var bs = 0.5 + R() * 1.4;
      _q.setFromEuler(new THREE.Euler(R() * 3, R() * 3, R() * 3));
      rockPiece(new THREE.IcosahedronGeometry(1, 2), x2, z2, bs * (0.9 + R() * 0.5), bs * (0.6 + R() * 0.4), bs, _q, bs * 0.25, 0.55);
    }
    for (i2 = 0; i2 < 70; i2++) {                                     // 잔돌
      ang = R() * TAU; rad = 3.5 + Math.pow(R(), 0.8) * 20; x2 = C.x + Math.cos(ang) * rad; z2 = C.z + Math.sin(ang) * rad;
      var ds = 0.12 + R() * 0.35;
      _q.setFromEuler(new THREE.Euler(R() * 3, R() * 3, R() * 3));
      rockPiece(new THREE.IcosahedronGeometry(1, 1), x2, z2, ds, ds * (0.6 + R() * 0.4), ds, _q, ds * 0.2, 0.5);
    }
    var rubbleGeo = lib.merge(rocks); rocks.forEach(function (r0) { r0.dispose(); });
    var rubbleMat = new THREE.MeshStandardMaterial({ color: 0x1d1511, roughness: 0.93, metalness: 0, vertexColors: true, bumpMap: rockBump, bumpScale: 0.25 });
    rubbleMat.onBeforeCompile = function (sh) {
      sh.uniforms.uArmTime = U.uArmTime; sh.uniforms.uArmReveal = U.uArmReveal;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow; varying vec3 vRW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvGlow = aGlow; vRW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uArmTime, uArmReveal; varying float vGlow; varying vec3 vRW;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          'totalEmissiveRadiance += vec3(1.1, 0.18, 0.02) * pow(vGlow, 2.0) * (0.6 + 0.4 * sin(uArmTime * 1.4 + vRW.x * 0.7 + vRW.z * 0.5)) * uArmReveal;');
    };
    rubbleMat.customProgramCacheKey = function () { return 'sv-arm-rubble'; };
    var rubble = new THREE.Mesh(rubbleGeo, rubbleMat);
    scene.add(rubble);

    // ------------------------------------------------------------------
    // 끊어진 쇠사슬 (InstancedMesh 하나). 팔찌에서 늘어지거나, 말뚝까지 당겨지거나, 땅 위에 늘어져 있다
    // ------------------------------------------------------------------
    function bandAnchor(bi, th) { var B = BANDS[bi], rr = armR(th, B.y) + 0.75; return new THREE.Vector3(Math.cos(th) * rr, B.y - B.h * 0.25, Math.sin(th) * rr).applyMatrix4(root.matrixWorld); }
    function thToward(p) { var l = p.clone().applyMatrix4(rootInv); return Math.atan2(l.z, l.x); }
    var CH = [
      { type: 'hang', a: bandAnchor(0, PI - 0.45), len: 7.0, ph: 1.1 },
      { type: 'hang', a: bandAnchor(1, PI - 0.15), len: 10.5, ph: 4.2 },
      { type: 'hang', a: bandAnchor(1, PI + 0.5), len: 6.0, ph: 7.7 },
      { type: 'span', a: bandAnchor(0, thToward(STAKES[0])), b: STAKES[0], sag: 1.1, ph: 2.3 },
      { type: 'span', a: bandAnchor(0, thToward(STAKES[1])), b: STAKES[1], sag: 1.6, ph: 5.1 },
      { type: 'span', a: bandAnchor(0, 1.9), b: new THREE.Vector3(C.x + 1.5, 0, C.z + 10.5), sag: 3.2, ph: 8.4 }
    ];
    CH[5].b.y = moundH(CH[5].b.x, CH[5].b.z) + 0.2;
    var PITCH = 0.72, NS = 40, chainTot = 0;
    function chainPts(ch, t, out) {
      var sw = 0.05 * n1(t * 0.35 + ch.ph) + 0.05 * pulse(t, 8.35, 0.3, 1.3) * Math.sin(t * 2.6 + ch.ph);
      var sw2 = 0.045 * n1(t * 0.3 + ch.ph + 3.0);
      for (var j = 0; j <= NS; j++) {
        var u = j / NS, o = out[j];
        if (ch.type === 'hang') {
          var s = u * ch.len, bend = u * u * 0.3 * n1(t * 0.7 + ch.ph * 2);
          o.set(ch.a.x + s * sw2 + bend, ch.a.y - s, ch.a.z + s * sw);
        } else {
          o.lerpVectors(ch.a, ch.b, u);
          o.y -= ch.sag * (1 + 0.05 * n1(t * 0.5 + ch.ph)) * 4 * u * (1 - u);
          o.x += 4 * u * (1 - u) * sw * 2.0;
          var gy = moundH(o.x, o.z) + 0.2; if (o.y < gy) o.y = gy;
        }
      }
    }
    CH.forEach(function (ch) {
      if (ch.type === 'hang') ch.len = Math.max(2, Math.min(ch.len, ch.a.y - moundH(ch.a.x, ch.a.z) - 0.6));
      ch.pts = []; for (var j = 0; j <= NS; j++) ch.pts.push(new THREE.Vector3());
      chainPts(ch, 8, ch.pts);
      var len = 0; for (j = 1; j <= NS; j++) len += ch.pts[j].distanceTo(ch.pts[j - 1]);
      ch.n = Math.floor(len / PITCH); ch.off = chainTot; chainTot += ch.n;
      ch.cum = new Float32Array(NS + 1); ch.roll = R() * PI;
    });
    var linkGeo = new THREE.TorusGeometry(0.3, 0.085, 7, 14); linkGeo.scale(1, 1.5, 1);
    var chainMat = new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.48, metalness: 0.8 });
    var chains = new THREE.InstancedMesh(linkGeo, chainMat, chainTot);
    chains.frustumCulled = false; chains.castShadow = true;
    scene.add(chains);
    var _tan = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _qt = new THREE.Quaternion(), _one = new THREE.Vector3(1, 1, 1);
    function updateChains(t) {
      for (var c = 0; c < CH.length; c++) {
        var ch = CH[c], P = ch.pts; chainPts(ch, t, P);
        ch.cum[0] = 0; for (var j = 1; j <= NS; j++) ch.cum[j] = ch.cum[j - 1] + P[j].distanceTo(P[j - 1]);
        var seg = 0;
        for (var k = 0; k < ch.n; k++) {
          var d = (k + 0.5) * PITCH;
          while (seg < NS - 1 && ch.cum[seg + 1] < d) seg++;
          var f = clamp((d - ch.cum[seg]) / Math.max(1e-4, ch.cum[seg + 1] - ch.cum[seg]), 0, 1);
          _p.lerpVectors(P[seg], P[seg + 1], f);
          _tan.subVectors(P[seg + 1], P[seg]).normalize();
          _q.setFromUnitVectors(_up, _tan);
          _qt.setFromAxisAngle(_up, (k & 1) * PI * 0.5 + ch.roll + 0.15 * Math.sin(k * 1.7));
          _q.multiply(_qt);
          _m.compose(_p, _q, _one);
          chains.setMatrixAt(ch.off + k, _m);
        }
      }
      chains.instanceMatrix.needsUpdate = true;
    }
    updateChains(8);

    // ------------------------------------------------------------------
    // 불: 손가락 사이를 옮겨 다니는 불 6, 손가락 틈 4, 뿌리 8, 팔뚝 균열 2 (= 20)
    // ------------------------------------------------------------------
    var I = FING[0].bones, Mi = FING[1].bones, Ri = FING[2].bones, Pi = FING[3].bones, Th = FING[4].bones;
    function fb(F, k, y, fr) { return [F.bones[k], 0, y, F.r * fr]; }
    var WPD = [
      [[Th[1], 0, 0.7, 1.4]],                                               // 0 엄지
      [[1, 2.0, 3.6, 1.9]],                                                 // 1 엄지-검지 사이 (손바닥)
      [fb(FING[0], 1, 0.75, 1.6)],                                           // 2 검지
      [fb(FING[0], 0, 1.0, 1.35), fb(FING[1], 0, 1.0, 1.35)],                // 3 검지-중지 틈
      [fb(FING[1], 1, 0.85, 1.6)],                                           // 4 중지
      [fb(FING[1], 0, 1.0, 1.35), fb(FING[2], 0, 1.0, 1.35)],                // 5 중지-약지 틈
      [fb(FING[2], 1, 0.8, 1.6)],                                            // 6 약지
      [fb(FING[2], 0, 0.9, 1.35), fb(FING[3], 0, 0.9, 1.35)],                // 7 약지-소지 틈
      [fb(FING[3], 1, 0.6, 1.6)],                                            // 8 소지
      [[1, 0.1, 2.6, 2.0]],                                                 // 9 손바닥 가운데
      [[1, -1.3, 1.6, 1.9]],                                                 // 10 손바닥 아래 왼쪽
      [[1, 1.2, 1.1, 2.0]]                                                   // 11 손바닥 아래 오른쪽
    ];
    void I; void Mi; void Ri; void Pi;
    var WP = WPD.map(function () { return new THREE.Vector3(); });
    var _a = new THREE.Vector3();
    function updateWaypoints() {
      for (var w = 0; w < WPD.length; w++) {
        var d = WPD[w], o = WP[w]; o.set(0, 0, 0);
        for (var k = 0; k < d.length; k++) { bonePt(d[k][0], d[k][1], d[k][2], d[k][3], _a); o.add(_a); }
        o.multiplyScalar(1 / d.length);
      }
    }
    var PATHS = [[1, 2, 3, 4, 5, 6, 7, 8, 7, 9, 11, 0], [9, 3, 4, 5, 9, 7, 8, 10], [5, 6, 7, 10, 11, 1, 2, 3]];
    var TRAV = [];
    for (var tk = 0; tk < 6; tk++) {
      TRAV.push({ path: PATHS[tk % 3], ph: (tk >> 0) * 0.37 + (tk % 2) * 0.5, sp: 0.55 + R() * 0.35,
        m: ctx.fire.add({ x: 0, y: 0, z: 0, w: 1.2, h: 2.1, seed: 30 + tk * 1.7, intensity: 1.0, group: 'arm' }) });
    }
    var GAPS = [1, 3, 5, 7].map(function (w, k) {
      return { w: w, m: ctx.fire.add({ x: 0, y: 0, z: 0, w: 1.35, h: 2.4, seed: 50 + k * 2.3, intensity: 1.0, group: 'arm' }) };
    });
    function crp(p0, p1, p2, p3, t, out) {
      var t2 = t * t, t3 = t2 * t;
      out.x = 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      out.y = 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      out.z = 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
      return out;
    }
    // 뿌리의 불 (카메라 쪽 반원에 몰아 둔다)
    var camBear = Math.atan2(2.45 - C.z, 0 - C.x);
    [[-1.5, 6.6, 1.7, 2.8], [-0.95, 8.4, 2.0, 3.3], [-0.4, 4.3, 1.4, 2.3], [0.05, 9.0, 2.3, 3.8], [0.45, 6.4, 1.6, 2.6], [0.95, 8.2, 1.9, 3.1], [1.5, 4.4, 1.4, 2.2], [2.6, 7.2, 1.8, 3.0]].forEach(function (d, k) {
      var a = camBear + d[0], x = C.x + Math.cos(a) * d[1], z = C.z + Math.sin(a) * d[1];
      ctx.fire.add({ x: x, y: moundH(x, z) - 0.25, z: z, w: d[2], h: d[3], seed: 70 + k * 1.9, intensity: 1.0, group: 'arm' });
    });
    // 팔뚝 균열에서 새는 불
    [[PI / 2 + 0.35, 7.6], [PI / 2 - 0.55, 10.1]].forEach(function (d, k) {
      var rr = armR(d[0], d[1]) + 0.15, p = new THREE.Vector3(Math.cos(d[0]) * rr, d[1], Math.sin(d[0]) * rr).applyMatrix4(root.matrixWorld);
      ctx.fire.add({ x: p.x, y: p.y - 0.4, z: p.z, w: 1.0, h: 1.8, seed: 90 + k * 2.1, intensity: 0.9, group: 'arm' });
    });

    // ------------------------------------------------------------------
    // 조명 2개
    // ------------------------------------------------------------------
    var palmLight = new THREE.PointLight(0xff5a1a, 0, 46, 2.0);
    var baseLight = new THREE.PointLight(0xff4210, 0, 34, 2.0);
    var bl = new THREE.Vector3(Math.cos(camBear), 0, Math.sin(camBear)).multiplyScalar(5.5).add(C);
    baseLight.position.set(bl.x, moundH(bl.x, bl.z) + 2.6, bl.z);
    scene.add(palmLight, baseLight);

    // 손을 감싸는 열기 (가산 빛무리 하나)
    var halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: lib.glowTexture(), color: 0x000000, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
    halo.scale.set(20, 20, 1);
    scene.add(halo);

    // ------------------------------------------------------------------
    // 떨어지는 먼지·재·파편 + 위로 튀는 불티 (GPU 로 움직이는 점 하나)
    // ------------------------------------------------------------------
    var ND = 2600, dpos = new Float32Array(ND * 3), dseed = new Float32Array(ND * 4), dinfo = new Float32Array(ND * 2);
    var STREAMS = [fb(FING[0], 2, 0.1, -0.2), fb(FING[1], 2, 0.1, -0.2), fb(FING[2], 1, 1.4, -0.1), fb(FING[3], 2, 0.0, -0.2), [Th[1], 0, 1.2, -0.3], [1, -2.2, 0.5, 0.3], [1, 2.4, 0.4, 0.2]];
    for (var di = 0; di < ND; di++) {
      var st = R() < 0.42, src;
      if (st) {
        var sd = STREAMS[Math.floor(R() * STREAMS.length)];
        bonePt(sd[0], sd[1] + (R() - 0.5) * 0.3, sd[2] + (R() - 0.5) * 0.3, sd[3], _p);
      } else {
        var Fr = FING[Math.floor(R() * 5)], kb = Math.floor(R() * Fr.bones.length), th0 = R() * TAU;
        if (R() < 0.25) bonePt(1, (R() - 0.5) * 4.8, (R() - 0.2) * 5.5, (R() - 0.5) * 2.2, _p);
        else bonePt(Fr.bones[kb], Math.cos(th0) * Fr.r, R() * Fr.segs[kb], Math.sin(th0) * Fr.r, _p);
      }
      src = _p;
      dpos[di * 3] = src.x; dpos[di * 3 + 1] = src.y; dpos[di * 3 + 2] = src.z;
      var ty = R();
      dseed[di * 4] = R(); dseed[di * 4 + 1] = ty; dseed[di * 4 + 2] = R(); dseed[di * 4 + 3] = R();
      dinfo[di * 2] = st ? 1 : 0; dinfo[di * 2 + 1] = R();
    }
    var dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dseed, 4));
    dustGeo.setAttribute('aInfo', new THREE.BufferAttribute(dinfo, 2));
    var DU = Object.assign({ uTime: { value: 0 }, uReveal: { value: 0 }, uPx: { value: 500 }, uGround: { value: GROUND + 0.9 }, uPalm: { value: new THREE.Vector3() } }, lib.fogUniforms());
    var dustMat = new THREE.ShaderMaterial({
      uniforms: DU, transparent: true, depthWrite: false,
      vertexShader: [
        'attribute vec4 aSeed; attribute vec2 aInfo;',
        'uniform float uTime, uReveal, uPx, uGround; uniform vec3 uPalm;',
        'varying vec3 vCol; varying float vA, vHard;',
        lib.FOG_GLSL,
        'void main(){',
        '  float type = aSeed.y, r1 = aInfo.y, life, sz, a; vec3 p = position, col; vHard = 0.0;',
        '  bool deb = type > 0.985, spark = type > 0.93 && !deb;',
        '  life = deb ? mix(1.8, 2.6, aSeed.z) : (spark ? mix(1.4, 2.8, aSeed.z) : mix(7.0, 12.0, aSeed.z));',
        '  float age = fract(uTime / life + aSeed.x), tt = age * life;',
        '  if (deb) {',                                                       // 손에서 떨어지는 돌 조각
        '    p.y -= 3.9 * tt * tt; p.x += (r1 - 0.5) * tt * 1.4; p.z += (aSeed.w - 0.5) * tt * 1.4;',
        '    sz = mix(0.18, 0.42, aSeed.w); col = vec3(0.025, 0.018, 0.014); a = 1.0; vHard = 1.0;',
        '  } else if (spark) {',                                              // 손가락 불에서 튀는 불티
        '    p += vec3(sin(tt * 2.0 + r1 * 30.0) * 0.6 * tt, tt * mix(1.5, 3.6, aSeed.w), cos(tt * 1.7 + r1 * 20.0) * 0.6 * tt);',
        '    sz = mix(0.05, 0.11, aSeed.w); col = vec3(2.6, 0.75, 0.15) * (1.0 - age); a = 1.0 - age;',
        '  } else {',                                                         // 흘러내리는 먼지와 재
        '    bool stream = aInfo.x > 0.5, flake = type > 0.74;',
        '    float spd = stream ? mix(2.0, 3.2, aSeed.z) : mix(0.9, 2.2, aSeed.z), spread = stream ? 0.12 : 0.45;',
        '    p.y -= spd * tt;',
        '    p.x += sin(tt * 0.6 + r1 * 40.0) * spread * sqrt(tt) + tt * 0.25;',
        '    p.z += cos(tt * 0.5 + aSeed.w * 40.0) * spread * sqrt(tt) - tt * 0.1;',
        '    if (flake) { p.x += sin(tt * 2.3 + r1 * 9.0) * 0.25; p.z += cos(tt * 1.9 + r1 * 7.0) * 0.25; }',
        '    sz = flake ? mix(0.14, 0.26, aSeed.w) : mix(0.06, 0.14, aSeed.w);',
        '    float lit = 0.22 + 1.4 * exp(-distance(p, uPalm) / 7.0) + 0.9 * exp(-max(p.y - uGround, 0.0) / 3.0);',
        '    col = (flake ? vec3(0.05, 0.045, 0.042) : vec3(0.15, 0.135, 0.12)) * lit + vec3(0.16, 0.04, 0.01) * lit * 0.45;',
        '    a = (flake ? 0.75 : (stream ? 0.5 : 0.4)) * smoothstep(0.0, 0.06, age);',
        '  }',
        '  a *= smoothstep(uGround - 0.5, uGround + 0.8, p.y) * (1.0 - smoothstep(0.86, 1.0, age));',
        '  vec4 mv = viewMatrix * vec4(p, 1.0);',
        '  float px = sz * uPx / max(-mv.z, 0.1);',
        '  a *= clamp(px / 1.5, 0.0, 1.0);',
        '  gl_PointSize = clamp(px, 1.5, 48.0);',
        '  float fog = svFogFactor(p);',
        '  vCol = (spark ? col * (1.0 - fog) : mix(col, svFogColor, fog)) * uReveal;',
        '  vA = a * uReveal;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vCol; varying float vA, vHard;',
        'void main(){',
        '  float d = length(gl_PointCoord - 0.5);',
        '  float m = vHard > 0.5 ? smoothstep(0.5, 0.38, d) : smoothstep(0.5, 0.05, d);',
        '  float a = vA * m; if (a < 0.003) discard;',
        '  gl_FragColor = vec4(vCol, a);',
        '}'
      ].join('\n')
    });
    var dust = new THREE.Points(dustGeo, dustMat);
    dust.frustumCulled = false;
    scene.add(dust);

    // ------------------------------------------------------------------
    // 연기: 뿌리와 손바닥에서 피어오르는 무거운 연기 (인스턴스 사각형 하나, 셰이더가 카메라를 본다)
    // ------------------------------------------------------------------
    var NSM = 18, quad = new THREE.PlaneGeometry(1, 1), smGeo = new THREE.InstancedBufferGeometry();
    smGeo.index = quad.index; smGeo.setAttribute('position', quad.attributes.position); smGeo.setAttribute('uv', quad.attributes.uv);
    var smSeed = new Float32Array(NSM * 4), smSrc = new Float32Array(NSM * 3);
    updateWaypoints();
    for (var si = 0; si < NSM; si++) {
      var fromPalm = si >= 12, sx, sy, sz2;
      if (fromPalm) { sx = WP[9].x + (R() - 0.5) * 5; sy = WP[9].y + 2 + R() * 3; sz2 = WP[9].z + (R() - 0.5) * 4; }
      else { var sa = camBear + (R() - 0.5) * 4.2, sr = 3.5 + R() * 5; sx = C.x + Math.cos(sa) * sr; sz2 = C.z + Math.sin(sa) * sr; sy = moundH(sx, sz2) + 0.5; }
      smSrc[si * 3] = sx; smSrc[si * 3 + 1] = sy; smSrc[si * 3 + 2] = sz2;
      smSeed[si * 4] = si / NSM + R() * 0.05; smSeed[si * 4 + 1] = fromPalm ? 1 : 0; smSeed[si * 4 + 2] = R(); smSeed[si * 4 + 3] = R();
    }
    smGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(smSeed, 4));
    smGeo.setAttribute('aSrc', new THREE.InstancedBufferAttribute(smSrc, 3));
    smGeo.instanceCount = NSM;
    var SMU = Object.assign({ uTime: { value: 0 }, uReveal: { value: 0 }, uBack: { value: new THREE.Color(0, 0, 0) } }, lib.fogUniforms());
    var smokeMat = new THREE.ShaderMaterial({
      uniforms: SMU, transparent: true, depthWrite: false,
      vertexShader: [
        'attribute vec4 aSeed; attribute vec3 aSrc; uniform float uTime;',
        'varying vec2 vUv; varying float vA, vGlow, vFog, vSeed;',
        lib.FOG_GLSL,
        'void main(){',
        '  bool palm = aSeed.y > 0.5;',
        '  float life = palm ? mix(5.0, 7.0, aSeed.z) : mix(8.0, 11.0, aSeed.z);',
        '  float age = fract(uTime / life + aSeed.x), tt = age * life;',
        '  vec3 c = aSrc + vec3(0.55, 0.0, -0.25) * tt * 0.7 + vec3(0.0, tt * mix(1.0, 1.9, aSeed.w), 0.0);',
        '  c.x += sin(tt * 0.5 + aSeed.x * 30.0) * 0.8;',
        '  float size = (palm ? mix(2.5, 9.0, pow(age, 0.7)) : mix(3.0, 12.0, pow(age, 0.7))) * mix(0.8, 1.25, aSeed.w);',
        '  float ang = aSeed.x * 6.283 + tt * 0.12 * (aSeed.z - 0.5);',
        '  vec2 q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * position.xy;',
        '  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);',
        '  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);',
        '  vec3 w = c + (right * q.x + up * q.y) * size;',
        '  vUv = uv; vSeed = aSeed.x * 13.0 + aSeed.z * 7.0;',
        '  vA = smoothstep(0.0, 0.18, age) * (1.0 - smoothstep(0.5, 1.0, age));',
        '  vGlow = exp(-tt * (palm ? 0.6 : 0.4));',
        '  vFog = svFogFactor(w);',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime, uReveal; uniform vec3 uBack;',
        'varying vec2 vUv; varying float vA, vGlow, vFog, vSeed;',
        lib.NOISE_GLSL, lib.FOG_GLSL,
        'void main(){',
        '  vec2 p = vUv - 0.5; float r = length(p);',
        '  float n = svFbm(vUv * 2.6 + vSeed + vec2(0.0, -uTime * 0.05));',
        '  float d = smoothstep(0.5, 0.1, r) * smoothstep(0.3, 0.75, n + 0.3 - r * 0.55);',
        '  float a = d * vA * 0.5 * (0.3 + 0.7 * uReveal);',
        '  if (a < 0.003) discard;',
        '  vec3 col = vec3(0.03, 0.022, 0.019) * (0.7 + 0.6 * n) + vec3(0.32, 0.07, 0.015) * vGlow * uReveal * (0.5 + 0.5 * n);',
        '  col += uBack * pow(1.0 - d, 2.0) * 0.5;',
        '  col = mix(col, svFogColor, vFog);',
        '  gl_FragColor = vec4(col, a);',
        '}'
      ].join('\n')
    });
    var smoke = new THREE.Mesh(smGeo, smokeMat);
    smoke.frustumCulled = false;
    scene.add(smoke);

    var _db = new THREE.Vector2(), _lc = new THREE.Color();
    var V2 = L.volcanoes.V2, v2t = 8.2;
    (ctx.times.eruptions || []).forEach(function (e) { if (e[1] === 'V2') v2t = e[0]; });
    void V2;

    return {
      update: function (t, s) {
        pose(t);
        updateWaypoints();
        var rv = s.reveal;

        // 손가락 사이를 옮겨 다니는 불
        var act = 0;
        for (var k = 0; k < TRAV.length; k++) {
          var tr = TRAV[k], P = tr.path, n = P.length, u = (t * tr.sp * 0.32 + tr.ph) * n, i0 = Math.floor(u), f = u - i0;
          i0 = ((i0 % n) + n) % n;
          crp(WP[P[(i0 + n - 1) % n]], WP[P[i0]], WP[P[(i0 + 1) % n]], WP[P[(i0 + 2) % n]], f, tr.m.position);
          tr.m.position.y -= 0.35;
          tr.m.userData.svGain = 0.35 + 0.45 * (0.5 + 0.5 * n1(t * 0.9 + k * 5.3));
        }
        for (k = 0; k < GAPS.length; k++) {
          var gp = GAPS[k], wp = WP[gp.w], pr = 0;
          for (var j = 0; j < TRAV.length; j++) { var dd = TRAV[j].m.position.distanceToSquared(wp); pr += Math.exp(-dd / 5.0); }
          gp.m.position.copy(wp); gp.m.position.y -= 0.5;
          gp.m.userData.svGain = 0.12 + Math.min(0.75, pr * 0.9);
          act += pr;
        }

        // 조명
        bonePt(1, 0.1, 2.6, 4.2, palmLight.position);
        palmLight.intensity = 1.35 * rv * lib.flicker(t, 3.1) * (0.8 + 0.12 * Math.min(act, 2.5));
        baseLight.intensity = 1.5 * rv * lib.flicker(t, 7.7);
        bonePt(1, 0.1, 2.8, 2.0, halo.position);
        halo.material.color.setRGB(0.55, 0.14, 0.03).multiplyScalar(0.32 * rv * lib.flicker(t, 4.4));

        // 재질
        var erupt = pulse(t, v2t, 0.12, 1.6) * 0.8;
        U.uArmTime.value = t; U.uArmReveal.value = rv;
        U.uArmRim.value.setRGB(2.2, 0.5, 0.11).multiplyScalar(0.08 * s.revealFar + 0.6 * erupt).add(_lc.setRGB(0.9, 0.08, 0.04).multiplyScalar(0.45 * s.lightning));
        DU.uTime.value = t; DU.uReveal.value = rv; DU.uPalm.value.copy(WP[9]);
        renderer.getDrawingBufferSize(_db);
        DU.uPx.value = _db.y * 0.5 * s.camera.projectionMatrix.elements[5];
        SMU.uTime.value = t; SMU.uReveal.value = rv;
        SMU.uBack.value.setRGB(1.6, 0.4, 0.09).multiplyScalar(0.06 * s.revealFar + 1.2 * erupt);

        updateChains(t);
      }
    };
  } });
})(window);
