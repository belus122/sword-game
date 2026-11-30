/*
 * sv-hands.js — SCENE 02 FIRST BREATH (3.3–6.3초): 1인칭 두 손
 *
 * 카메라의 자식. 손은 거리장(SDF)으로 조각한 하나의 매끈한 살갗을 Surface Nets 로 뽑아내고,
 * 마디마다 뼈를 둔 THREE.SkinnedMesh 로 만든다 (오른손을 만들고 왼손은 거울상).
 *   - 뼈: 손 하나에 아래팔 · 손 · 손가락 4×3 마디 · 엄지 3 마디 = 17개, 관절 둘레로 부드럽게 나눈 가중치
 *   - 살갗: 굳은 재 · 그을음 · 긁힌 상처 · 덴 자국 · 손톱 · 관절 주름 · 손금 · 핏줄 (모두 손 공간 좌표로 그려서 피부를 따라 움직인다)
 *   - 그늘: SDF 로 구운 차폐(AO) + 주먹을 쥘 때의 접촉 그늘, 얇은 가장자리는 붉게 비친다
 *   - 소매: 해진 천을 감은 아래팔 (같은 뼈대를 쓰는 두 번째 SkinnedMesh)
 * 연기: 3.3초 아래에서 올라와 손등을 보고 → 4.4초 손바닥을 뒤집어 → 손가락을 천천히 쥐어 보다가 →
 *       5.35초 폭발 섬광에 움찔 → 5.6초부터 화면 아래로 내려간다 (6.3초에 사라짐).
 * 예산: 삼각형 ~36.5k (손 30.5k + 소매 6k), draw call 2, 점광원 1.
 */
(function (global) {
  'use strict';
  var SV = global.Sovereign;
  if (!SV || !SV.register) return;

  // 손 치수 (오른손, 손 공간 m): 원점 = 손목 중심, +y 손끝 쪽, +z 손등 쪽, 엄지는 -x 쪽
  var FING = [
    { x: -0.0300, y: 0.0895, a: 0.085, L: [0.0430, 0.0250, 0.0170], R: [0.0094, 0.0084, 0.0074, 0.0063] },    // 검지
    { x: -0.0095, y: 0.0920, a: 0.012, L: [0.0460, 0.0290, 0.0185], R: [0.0097, 0.0087, 0.0077, 0.0066] },    // 중지
    { x: 0.0105, y: 0.0880, a: -0.065, L: [0.0430, 0.0275, 0.0175], R: [0.0091, 0.0082, 0.0072, 0.0062] },    // 약지
    { x: 0.0290, y: 0.0785, a: -0.165, L: [0.0340, 0.0200, 0.0155], R: [0.0081, 0.0072, 0.0063, 0.0055] }     // 새끼
  ];
  var THUMB = { cmc: [-0.020, 0.020, -0.004], dirs: [[-0.622, 0.723, -0.301], [-0.42, 0.86, -0.28], [-0.30, 0.92, -0.22]],
    L: [0.044, 0.031, 0.026], R: [0.0125, 0.0108, 0.0097, 0.0083], dors: [-0.68, 0.05, 0.73] };
  var FORE = 0.26;                  // 팔꿈치 ~ 손목
  var NB = 17;                      // 손 하나의 뼈 수
  var CELL = 0.0029;                // Surface Nets 격자 (m)

  SV.register('hands', { order: 60, build: build });

  // ------------------------------------------------------------------
  // 작은 벡터 도우미 (배열 [x, y, z])
  // ------------------------------------------------------------------
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm(a) { var l = Math.sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function frame(dir, hint) {                     // y = 뼈 방향, z = 손등 쪽, x = 굽힘 축
    var y = norm(dir), z = norm(sub(hint, mul(y, dot(hint, y)))), x = cross(y, z);
    return { x: x, y: y, z: z };
  }

  // ------------------------------------------------------------------
  // 거리장 기본 도형
  // ------------------------------------------------------------------
  function smin(a, b, k) { var h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
  function smax(a, b, k) { return -smin(-a, -b, k); }
  function cap(a, b, r1, r2) {
    var ba = sub(b, a);
    return { ax: a[0], ay: a[1], az: a[2], bx: ba[0], by: ba[1], bz: ba[2], l2: dot(ba, ba), r1: r1, r2: r2,
      min: [Math.min(a[0], b[0]) - Math.max(r1, r2), Math.min(a[1], b[1]) - Math.max(r1, r2), Math.min(a[2], b[2]) - Math.max(r1, r2)],
      max: [Math.max(a[0], b[0]) + Math.max(r1, r2), Math.max(a[1], b[1]) + Math.max(r1, r2), Math.max(a[2], b[2]) + Math.max(r1, r2)] };
  }
  function dCap(c, x, y, z) {
    var px = x - c.ax, py = y - c.ay, pz = z - c.az;
    var h = (px * c.bx + py * c.by + pz * c.bz) / c.l2; h = h < 0 ? 0 : (h > 1 ? 1 : h);
    var dx = px - c.bx * h, dy = py - c.by * h, dz = pz - c.bz * h;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - (c.r1 + (c.r2 - c.r1) * h);
  }
  function ell(c, r) { return { cx: c[0], cy: c[1], cz: c[2], rx: r[0], ry: r[1], rz: r[2] }; }
  function dEll(e, x, y, z) {
    var px = (x - e.cx) / e.rx, py = (y - e.cy) / e.ry, pz = (z - e.cz) / e.rz;
    var k0 = Math.sqrt(px * px + py * py + pz * pz);
    var qx = px / e.rx, qy = py / e.ry, qz = pz / e.rz, k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
    return k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -Math.min(e.rx, e.ry, e.rz);
  }
  function sph(c, r) { return { cx: c[0], cy: c[1], cz: c[2], r: r }; }
  function dSph(s, x, y, z) { var dx = x - s.cx, dy = y - s.cy, dz = z - s.cz; return Math.sqrt(dx * dx + dy * dy + dz * dz) - s.r; }
  function boxDist(mn, mx, x, y, z) {
    var dx = Math.max(mn[0] - x, 0, x - mx[0]), dy = Math.max(mn[1] - y, 0, y - mx[1]), dz = Math.max(mn[2] - z, 0, z - mx[2]);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  // ------------------------------------------------------------------
  // 오른손의 뼈대 (손 공간) + 거리장
  // ------------------------------------------------------------------
  function makeHandModel(lib) {
    var ss = lib.ss, lerp = lib.lerp, Z = [0, 0, 1];
    var E = [0, -FORE, 0], W = [0, 0, 0];
    var bones = [];                               // { parent, pos(world), f(frame) }
    bones[0] = { parent: -1, pos: E, f: frame([0, 1, 0], Z) };
    bones[1] = { parent: 0, pos: W, f: frame([0, 1, 0], Z) };
    var fingers = [], chains = [];
    FING.forEach(function (F, fi) {
      var dir = [-Math.sin(F.a), Math.cos(F.a), 0], fr = frame(dir, Z);
      var J = [[F.x, F.y, 0]];
      for (var k = 0; k < 3; k++) J.push(add(J[k], mul(dir, F.L[k])));
      for (k = 0; k < 3; k++) bones[2 + fi * 3 + k] = { parent: k === 0 ? 1 : 2 + fi * 3 + k - 1, pos: J[k], f: fr };
      // 살: 마디 원뿔 3개 + 관절 마디의 도톰함 + 바닥 쪽 살집
      var caps = [], ext = [];
      for (k = 0; k < 3; k++) caps.push(cap(J[k], J[k + 1], F.R[k], F.R[k + 1]));
      ext.push(sph(add(J[1], [0, 0, F.R[1] * 0.2]), F.R[1] * 0.93));
      ext.push(sph(add(J[2], [0, 0, F.R[2] * 0.2]), F.R[2] * 0.92));
      var pads = [];
      for (k = 0; k < 2; k++) {
        var rm = (F.R[k] + F.R[k + 1]) * 0.5, mid = mul(add(J[k], J[k + 1]), 0.5);
        pads.push(ell(add(mid, [0, 0, -rm * 0.3]), [rm * 0.86, F.L[k] * 0.4, rm * 0.72]));
      }
      var r2 = F.R[2], tipLen = F.L[2] + F.R[3];
      pads.push(ell(add(add(J[2], mul(dir, F.L[2] * 0.62)), [0, 0, -r2 * 0.26]), [r2 * 0.9, tipLen * 0.48, r2 * 0.76]));
      var mn = [1, 1, 1], mx = [-1, -1, -1];
      caps.forEach(function (c) { for (var i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], c.min[i]); mx[i] = Math.max(mx[i], c.max[i]); } });
      fingers.push({ caps: caps, ext: ext, pads: pads, min: mn, max: mx });
      chains.push({ pts: [E, W, J[0], J[1], J[2], J[3]], bones: [0, 1, 2 + fi * 3, 3 + fi * 3, 4 + fi * 3], hw: [0.016, 0.011, 0.0065, 0.0055],
        frames: [bones[0].f, frame(sub(J[0], W), Z), fr, fr, fr], thumb: false, Ld: F.L[2], Rt: F.R[3] });
    });
    // 엄지: 손허리뼈 + 두 마디
    var T = THUMB, TJ = [T.cmc], tf = [];
    for (var k = 0; k < 3; k++) { var dk = norm(T.dirs[k]); TJ.push(add(TJ[k], mul(dk, T.L[k]))); tf.push(frame(dk, T.dors)); }
    for (k = 0; k < 3; k++) bones[14 + k] = { parent: k === 0 ? 1 : 14 + k - 1, pos: TJ[k], f: tf[k] };
    var tcaps = [];
    for (k = 0; k < 3; k++) tcaps.push(cap(TJ[k], TJ[k + 1], T.R[k], T.R[k + 1]));
    var tExt = [sph(add(TJ[2], mul(tf[2].z, T.R[2] * 0.2)), T.R[2] * 0.95),
      ell(add(add(TJ[2], mul(tf[2].y, T.L[2] * 0.55)), mul(tf[2].z, -T.R[2] * 0.25)), [T.R[2] * 0.88, T.L[2] * 0.48, T.R[2] * 0.85])];
    var tmn = [1, 1, 1], tmx = [-1, -1, -1];
    tcaps.forEach(function (c) { for (var i = 0; i < 3; i++) { tmn[i] = Math.min(tmn[i], c.min[i]); tmx[i] = Math.max(tmx[i], c.max[i]); } });
    chains.push({ pts: [E, W, TJ[0], TJ[1], TJ[2], TJ[3]], bones: [0, 1, 14, 15, 16], hw: [0.016, 0.013, 0.0085, 0.006],
      frames: [bones[0].f, frame(sub(TJ[0], W), Z), tf[0], tf[1], tf[2]], thumb: true, Ld: T.L[2], Rt: T.R[3] });
    chains.forEach(function (c) {                 // 사슬의 각 점까지의 길이 (호 길이)
      c.A = [0]; c.len = [];
      for (var i = 0; i < c.pts.length - 1; i++) { var l = Math.sqrt(dot(sub(c.pts[i + 1], c.pts[i]), sub(c.pts[i + 1], c.pts[i]))); c.len.push(l); c.A.push(c.A[i] + l); }
    });

    // 손바닥 · 손등의 덩어리
    var thenar = ell([-0.024, 0.036, -0.0085], [0.0165, 0.027, 0.0115]);
    var hypo = ell([0.026, 0.034, -0.007], [0.0125, 0.030, 0.0095]);
    var pad = cap([-0.026, 0.080, -0.0075], [0.028, 0.072, -0.007], 0.0095, 0.0095);
    var knuck = FING.map(function (F) { return sph([F.x, F.y - 0.002, 0.0045], F.R[0] * 0.95); });
    var tend = FING.map(function (F) { return cap([F.x * 0.35, 0.010, 0.0118], [F.x, F.y - 0.006, 0.0103], 0.0021, 0.0021); });
    var fore = cap([0, -0.040, 0], [0, 0.008, 0], 0.0235, 0.0215);
    function palm(x, y, z) {
      var hx = lerp(0.0225, 0.0355, ss(-0.01, 0.06, y)), hz = lerp(0.0075, 0.0058, ss(0.03, 0.095, y)), r = 0.0065;
      var qx = Math.abs(x) - hx, qy = Math.abs(y - 0.046) - 0.050, qz = Math.abs(z + 0.001) - hz;
      var ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
      var d = Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
      var edge = 0.0985 - 0.019 * ss(-0.005, 0.042, x) - 0.004 * ss(-0.02, -0.042, x);   // 새끼 쪽이 낮은 손바닥 끝
      return smax(d, y - edge, 0.008);
    }
    function fingerD(F, x, y, z) {
      var bd = boxDist(F.min, F.max, x, y, z);
      if (bd > 0.010) return bd;
      var d = dCap(F.caps[0], x, y, z);
      d = smin(d, dCap(F.caps[1], x, y, z), 0.002); d = smin(d, dCap(F.caps[2], x, y, z), 0.002);
      for (var i = 0; i < F.ext.length; i++) d = smin(d, dSph(F.ext[i], x, y, z), 0.003);
      for (i = 0; i < F.pads.length; i++) d = smin(d, dEll(F.pads[i], x, y, z), 0.003);
      return d;
    }
    function thumbD(x, y, z) {
      var bd = boxDist(tmn, tmx, x, y, z);
      if (bd > 0.012) return bd;
      var d = dCap(tcaps[0], x, y, z);
      d = smin(d, dCap(tcaps[1], x, y, z), 0.003); d = smin(d, dCap(tcaps[2], x, y, z), 0.0025);
      d = smin(d, dSph(tExt[0], x, y, z), 0.003); d = smin(d, dEll(tExt[1], x, y, z), 0.003);
      return d;
    }
    function sdf(x, y, z) {
      var d = palm(x, y, z);
      if (d < 0.03) {
        d = smin(d, dEll(thenar, x, y, z), 0.012); d = smin(d, dEll(hypo, x, y, z), 0.012); d = smin(d, dCap(pad, x, y, z), 0.008);
        for (var i = 0; i < 4; i++) { d = smin(d, dSph(knuck[i], x, y, z), 0.006); d = smin(d, dCap(tend[i], x, y, z), 0.0035); }
      }
      d = smin(d, dCap(fore, x, y, z * 1.3), 0.012);
      var fd = fingerD(fingers[0], x, y, z);
      for (var f = 1; f < 4; f++) fd = Math.min(fd, fingerD(fingers[f], x, y, z));
      d = smin(d, fd, 0.0075);
      d = smin(d, thumbD(x, y, z), 0.009);
      return Math.max(d, -0.036 - y);           // 소매 속에서 잘린 아래팔
    }
    return { bones: bones, chains: chains, sdf: sdf };
  }

  // ------------------------------------------------------------------
  // Surface Nets: 거리장 → 매끈한 사각형 그물 (꼭짓점은 표면으로 끌어당기고 법선은 거리장의 기울기)
  // ------------------------------------------------------------------
  function surfaceNets(f, b0, b1, h) {
    var nx = Math.ceil((b1[0] - b0[0]) / h) + 1, ny = Math.ceil((b1[1] - b0[1]) / h) + 1, nz = Math.ceil((b1[2] - b0[2]) / h) + 1;
    var val = new Float32Array(nx * ny * nz), id = 0, i, j, k;
    for (k = 0; k < nz; k++) for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) val[id++] = f(b0[0] + i * h, b0[1] + j * h, b0[2] + k * h);
    var sy = nx, sz = nx * ny, cells = new Int32Array(nx * ny * nz), P = [];
    var corner = [0, 1, sy, 1 + sy, sz, 1 + sz, sy + sz, 1 + sy + sz];
    var CO = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
    var ED = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    var cv = new Float32Array(8);
    cells.fill(-1);
    for (k = 0; k < nz - 1; k++) for (j = 0; j < ny - 1; j++) for (i = 0; i < nx - 1; i++) {
      var base = i + j * sy + k * sz, mask = 0, c;
      for (c = 0; c < 8; c++) { cv[c] = val[base + corner[c]]; if (cv[c] < 0) mask |= 1 << c; }
      if (mask === 0 || mask === 255) continue;
      var ax = 0, ay = 0, az = 0, cnt = 0;
      for (var e = 0; e < 12; e++) {
        var a = ED[e][0], b = ED[e][1];
        if ((cv[a] < 0) === (cv[b] < 0)) continue;
        var tt = cv[a] / (cv[a] - cv[b]);
        ax += CO[a][0] + (CO[b][0] - CO[a][0]) * tt; ay += CO[a][1] + (CO[b][1] - CO[a][1]) * tt; az += CO[a][2] + (CO[b][2] - CO[a][2]) * tt; cnt++;
      }
      cells[base] = P.length / 3;
      P.push(b0[0] + (i + ax / cnt) * h, b0[1] + (j + ay / cnt) * h, b0[2] + (k + az / cnt) * h);
    }
    var Qd = [];
    for (k = 1; k < nz - 1; k++) for (j = 1; j < ny - 1; j++) for (i = 1; i < nx - 1; i++) {
      var n0 = i + j * sy + k * sz, ins = val[n0] < 0;
      if ((val[n0 + 1] < 0) !== ins) Qd.push(cells[n0 - sy - sz], cells[n0 - sz], cells[n0], cells[n0 - sy]);
      if ((val[n0 + sy] < 0) !== ins) Qd.push(cells[n0 - 1 - sz], cells[n0 - sz], cells[n0], cells[n0 - 1]);
      if ((val[n0 + sz] < 0) !== ins) Qd.push(cells[n0 - 1 - sy], cells[n0 - sy], cells[n0], cells[n0 - 1]);
    }
    return { P: P, Q: Qd };
  }

  function build(ctx) {
    var THREE = ctx.THREE, lib = ctx.lib, camera = ctx.camera, L = ctx.layout;
    var ss = lib.ss, sst = lib.sst, lerp = lib.lerp, n1 = lib.noise1, clamp = lib.clamp;
    var model = makeHandModel(lib), sdf = model.sdf, chains = model.chains;

    // ---------------- 살갗 그물 ----------------
    var net = surfaceNets(sdf, [-0.086, -0.044, -0.042], [0.056, 0.205, 0.026], CELL);
    var nv = net.P.length / 3, P = net.P, g = [0, 0, 0];
    function grad(x, y, z, out) {
      var e = 0.0004, a = sdf(x + e, y - e, z - e), b = sdf(x - e, y - e, z + e), c = sdf(x - e, y + e, z - e), d = sdf(x + e, y + e, z + e);
      var gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d, l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
      out[0] = gx / l; out[1] = gy / l; out[2] = gz / l; return out;
    }
    var pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), i, k;
    for (i = 0; i < nv; i++) {
      var x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], d0 = sdf(x, y, z);
      grad(x, y, z, g); x -= g[0] * d0; y -= g[1] * d0; z -= g[2] * d0;
      grad(x, y, z, g);
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; nrm[i * 3] = g[0]; nrm[i * 3 + 1] = g[1]; nrm[i * 3 + 2] = g[2];
    }
    var tri = [];
    function vlen2(a, b) { var dx = pos[a * 3] - pos[b * 3], dy = pos[a * 3 + 1] - pos[b * 3 + 1], dz = pos[a * 3 + 2] - pos[b * 3 + 2]; return dx * dx + dy * dy + dz * dz; }
    function pushTri(a, b, c) {
      var ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
      var vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
      var fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
      var s = fx * (nrm[a * 3] + nrm[b * 3] + nrm[c * 3]) + fy * (nrm[a * 3 + 1] + nrm[b * 3 + 1] + nrm[c * 3 + 1]) + fz * (nrm[a * 3 + 2] + nrm[b * 3 + 2] + nrm[c * 3 + 2]);
      if (s >= 0) tri.push(a, b, c); else tri.push(a, c, b);
    }
    for (i = 0; i < net.Q.length; i += 4) {
      var q0 = net.Q[i], q1 = net.Q[i + 1], q2 = net.Q[i + 2], q3 = net.Q[i + 3];
      if (vlen2(q0, q2) < vlen2(q1, q3)) { pushTri(q0, q1, q2); pushTri(q0, q2, q3); } else { pushTri(q0, q1, q3); pushTri(q1, q2, q3); }
    }

    // ---------------- 뼈 가중치 · 피부 정보 ----------------
    var sIdx = new Uint16Array(nv * 4), sW = new Float32Array(nv * 4);
    var aJ = new Float32Array(nv * 4), aN = new Float32Array(nv * 4), aX = new Float32Array(nv * 4);
    var bw = new Float32Array(NB), proj = [];
    for (k = 0; k < chains.length; k++) proj.push({ d: 0, a: 0, seg: 0, ax: [0, 0, 0] });
    var AOH = [0.0025, 0.005, 0.0075, 0.010, 0.0125], AOW = [0.35, 0.25, 0.18, 0.12, 0.10], THK = [0.006, 0.010, 0.014, 0.018, 0.022, 0.026];
    for (i = 0; i < nv; i++) {
      var p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], n = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]], dmin = 1e9, best = 0, c, s;
      for (c = 0; c < chains.length; c++) {
        var C = chains[c], pr = proj[c]; pr.d = 1e9;
        for (s = 0; s < 5; s++) {
          var A0 = C.pts[s], ba = sub(C.pts[s + 1], A0), pa = sub(p, A0), u = dot(pa, ba) / dot(ba, ba);
          var uc = clamp(u, 0, 1), dd = Math.sqrt(dot(sub(pa, mul(ba, uc)), sub(pa, mul(ba, uc))));
          if (dd < pr.d) { pr.d = dd; pr.seg = s; pr.a = C.A[s] + (s === 4 ? Math.max(u, 0) : uc) * C.len[s]; pr.ax = add(A0, mul(ba, uc)); }
        }
        if (pr.d < dmin) { dmin = pr.d; best = c; }
      }
      bw.fill(0);
      for (c = 0; c < chains.length; c++) {
        var cw = Math.exp(-(proj[c].d - dmin) / 0.0035);
        if (cw < 0.01) continue;
        var Cc = chains[c], a = proj[c].a, S = [1, 0, 0, 0, 0, 0];
        for (s = 1; s <= 4; s++) S[s] = ss(Cc.A[s] - Cc.hw[s - 1], Cc.A[s] + Cc.hw[s - 1], a);
        S[5] = 0;
        for (s = 0; s < 5; s++) bw[Cc.bones[s]] += cw * Math.max(0, S[s] - S[s + 1]);   // S[0] = 1: 아래팔부터 차례로 넘겨받는다
      }
      // 상위 4개
      var top = [-1, -1, -1, -1], tw = [0, 0, 0, 0], sum = 0;
      for (var b = 0; b < NB; b++) {
        var wv = bw[b]; if (wv <= 0) continue;
        for (var t4 = 0; t4 < 4; t4++) if (wv > tw[t4]) { for (var m = 3; m > t4; m--) { tw[m] = tw[m - 1]; top[m] = top[m - 1]; } tw[t4] = wv; top[t4] = b; break; }
      }
      for (t4 = 0; t4 < 4; t4++) sum += tw[t4];
      for (t4 = 0; t4 < 4; t4++) { sIdx[i * 4 + t4] = top[t4] < 0 ? 0 : top[t4]; sW[i * 4 + t4] = sum > 0 ? tw[t4] / sum : (t4 === 0 ? 1 : 0); }

      // 가장 가까운 사슬 기준의 피부 좌표
      var BC = chains[best], bp = proj[best], fr = BC.frames[bp.seg], arc = bp.a;
      var rad = sub(p, bp.ax), ang = bp.seg >= 1 ? Math.atan2(dot(rad, fr.x), dot(rad, fr.z)) : 0;
      var dors = dot(n, fr.z);
      if (BC.thumb) { aJ[i * 4] = arc - BC.A[3]; aJ[i * 4 + 1] = arc - BC.A[4]; aJ[i * 4 + 2] = 1.0; }
      else { aJ[i * 4] = arc - BC.A[2]; aJ[i * 4 + 1] = arc - BC.A[3]; aJ[i * 4 + 2] = arc - BC.A[4]; }
      aJ[i * 4 + 3] = dors;
      var nStart = BC.A[4] + 0.28 * BC.Ld, nEnd = BC.A[5] + 0.35 * BC.Rt;
      aN[i * 4] = ang;
      aN[i * 4 + 1] = (arc - nStart) / (nEnd - nStart);
      aN[i * 4 + 2] = (bp.seg === 4 && arc > BC.A[4] + 0.1 * BC.Ld && Math.abs(ang) < 1.35) ? 1 : 0;
      aN[i * 4 + 3] = BC.thumb ? ss(BC.A[3] - 0.012, BC.A[3] + 0.004, arc) : ss(BC.A[2] - 0.006, BC.A[2] + 0.010, arc);
      // 구운 차폐 (법선 방향으로 거리장을 더듬는다) + 두께 (안쪽으로 들어가 다시 나오는 거리)
      var occ = 0;
      for (k = 0; k < 5; k++) occ += AOW[k] * Math.max(0, AOH[k] - sdf(p[0] + n[0] * AOH[k], p[1] + n[1] * AOH[k], p[2] + n[2] * AOH[k])) / AOH[k];
      var thick = 0.03;
      for (k = 0; k < THK.length; k++) if (sdf(p[0] - n[0] * THK[k], p[1] - n[1] * THK[k], p[2] - n[2] * THK[k]) > 0) { thick = THK[k]; break; }
      aX[i * 4] = clamp(1 - occ * 1.5, 0.12, 1);
      aX[i * 4 + 1] = 1 - ss(0.010, 0.024, thick);
      aX[i * 4 + 2] = 0;
      aX[i * 4 + 3] = BC.thumb ? 1 : 0;
    }

    // ---------------- 두 손을 하나의 그물로 (왼손 = 거울상, 뼈 번호 +17) ----------------
    function twin(arr, size, fn) {
      var out = new arr.constructor(arr.length * 2);
      out.set(arr, 0);
      for (var v = 0; v < arr.length / size; v++) for (var cI = 0; cI < size; cI++) out[arr.length + v * size + cI] = fn(arr[v * size + cI], cI);
      return out;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(twin(pos, 3, function (v, c) { return c === 0 ? -v : v; }), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(twin(nrm, 3, function (v, c) { return c === 0 ? -v : v; }), 3));
    geo.setAttribute('aBind', new THREE.BufferAttribute(twin(pos, 3, function (v) { return v; }), 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(twin(sIdx, 4, function (v) { return v + NB; }), 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(twin(sW, 4, function (v) { return v; }), 4));
    geo.setAttribute('aJ', new THREE.BufferAttribute(twin(aJ, 4, function (v) { return v; }), 4));
    geo.setAttribute('aN', new THREE.BufferAttribute(twin(aN, 4, function (v) { return v; }), 4));
    geo.setAttribute('aX', new THREE.BufferAttribute(twin(aX, 4, function (v, c) { return c === 2 ? 1 : v; }), 4));
    var idx = new Uint32Array(tri.length * 2);
    idx.set(tri, 0);
    for (i = 0; i < tri.length; i += 3) { idx[tri.length + i] = tri[i] + nv; idx[tri.length + i + 1] = tri[i + 2] + nv; idx[tri.length + i + 2] = tri[i + 1] + nv; }
    geo.setIndex(new THREE.BufferAttribute(idx, 1));

    // ---------------- 소매 (해진 천을 감은 아래팔) ----------------
    var SR = 44, SLn = 34, sv = (SR + 1) * (SLn + 1), sp = new Float32Array(sv * 3), sS = new Float32Array(sv * 3);
    var sIx = new Uint16Array(sv * 4), sWt = new Float32Array(sv * 4), sIdxArr = [];
    for (var jj = 0; jj <= SLn; jj++) {
      var vv = jj / SLn, yy = 0.007 - 0.31 * Math.pow(vv, 1.35);
      for (var ii = 0; ii <= SR; ii++) {
        var th = ii / SR * Math.PI * 2, vi = jj * (SR + 1) + ii;
        var grow = ss(0.0, -0.24, yy), rx = lerp(0.0300, 0.0435, grow), rz = lerp(0.0258, 0.0375, grow);
        var hem = jj === 0 ? 0.0038 * n1(th * 2.2 + 3.1) + 0.0016 * n1(th * 7.3) : (jj === 1 ? 0.0012 * n1(th * 2.2 + 3.1) : 0);
        var fold = 0.0013 * Math.sin(th * 3 + yy * 55 + 1.3) + 0.0010 * Math.sin(th * 5 - yy * 90) + 0.0009 * n1(th * 1.6 + yy * 40 + 7);
        var band = -yy / 0.027 + ii / SR, layer = 0.0007 * Math.sin(band * Math.PI * 2);
        var flare = 0.0022 * ss(-0.02, 0.007, yy);
        var rr = fold + layer + flare;
        sp[vi * 3] = Math.cos(th) * (rx + rr); sp[vi * 3 + 1] = yy + hem; sp[vi * 3 + 2] = Math.sin(th) * (rz + rr);
        sS[vi * 3] = ii / SR; sS[vi * 3 + 1] = yy + hem; sS[vi * 3 + 2] = 0;
        var wh = 0.3 * ss(-0.035, 0.006, yy);
        sIx[vi * 4] = 0; sIx[vi * 4 + 1] = 1; sWt[vi * 4] = 1 - wh; sWt[vi * 4 + 1] = wh;
        if (jj < SLn && ii < SR) { var a0 = vi, a1 = vi + 1, a2 = vi + SR + 1, a3 = vi + SR + 2; sIdxArr.push(a0, a2, a1, a1, a2, a3); }
      }
    }
    var sgR = new THREE.BufferGeometry();
    sgR.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    sgR.setIndex(sIdxArr);
    sgR.computeVertexNormals();
    var sn = sgR.attributes.normal.array;
    for (jj = 0; jj <= SLn; jj++) {                // 이음매의 법선을 맞춘다
      var s0 = jj * (SR + 1), s1 = s0 + SR;
      for (k = 0; k < 3; k++) { var av = (sn[s0 * 3 + k] + sn[s1 * 3 + k]) * 0.5; sn[s0 * 3 + k] = av; sn[s1 * 3 + k] = av; }
    }
    var sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute('position', new THREE.BufferAttribute(twin(sp, 3, function (v, c) { return c === 0 ? -v : v; }), 3));
    sgeo.setAttribute('normal', new THREE.BufferAttribute(twin(sn, 3, function (v, c) { return c === 0 ? -v : v; }), 3));
    sgeo.setAttribute('aS', new THREE.BufferAttribute(twin(sS, 3, function (v, c) { return c === 2 ? 1 : v; }), 3));
    sgeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(twin(sIx, 4, function (v) { return v + NB; }), 4));
    sgeo.setAttribute('skinWeight', new THREE.BufferAttribute(twin(sWt, 4, function (v) { return v; }), 4));
    var sidx = new Uint32Array(sIdxArr.length * 2);
    sidx.set(sIdxArr, 0);
    for (i = 0; i < sIdxArr.length; i += 3) { sidx[sIdxArr.length + i] = sIdxArr[i] + sv; sidx[sIdxArr.length + i + 1] = sIdxArr[i + 2] + sv; sidx[sIdxArr.length + i + 2] = sIdxArr[i + 1] + sv; }
    sgeo.setIndex(new THREE.BufferAttribute(sidx, 1));
    sgR.dispose();

    // ---------------- 뼈대 (오른손 17 + 왼손 17) ----------------
    var M4 = THREE.Matrix4, worldM = model.bones.map(function (B) {
      return new M4().makeBasis(new THREE.Vector3().fromArray(B.f.x), new THREE.Vector3().fromArray(B.f.y), new THREE.Vector3().fromArray(B.f.z)).setPosition(B.pos[0], B.pos[1], B.pos[2]);
    });
    var bindPos = [], bindQ = [], tmpM = new M4(), tmpS = new THREE.Vector3();
    model.bones.forEach(function (B, bi) {
      if (B.parent < 0) tmpM.copy(worldM[bi]);
      else tmpM.copy(worldM[B.parent]).invert().multiply(worldM[bi]);
      var pv = new THREE.Vector3(), qv = new THREE.Quaternion();
      tmpM.decompose(pv, qv, tmpS);
      bindPos.push(pv); bindQ.push(qv);
    });
    var allBones = [], sideBones = [[], []];
    for (var sd = 0; sd < 2; sd++) {
      for (var bi = 0; bi < NB; bi++) {
        var bone = new THREE.Bone(), bp0 = bindPos[bi], bq0 = bindQ[bi];
        bone.position.set(sd ? -bp0.x : bp0.x, bp0.y, bp0.z);
        bone.quaternion.set(bq0.x, sd ? -bq0.y : bq0.y, sd ? -bq0.z : bq0.z, bq0.w);
        var par = model.bones[bi].parent;
        if (par >= 0) sideBones[sd][par].add(bone);
        sideBones[sd].push(bone); allBones.push(bone);
      }
    }

    // ---------------- 재질 ----------------
    var rnd = lib.rng(9127);
    function scratchSet() {                        // 손등 쪽 긁힌 자국 (손 공간 xy, mm)
      var out = [];
      for (var q = 0; q < 10; q++) {
        var cx, cy;
        if (q < 6) { cx = -34 + rnd() * 68; cy = 8 + rnd() * 80; }                 // 손등
        else { var ff = FING[Math.floor(rnd() * 4)]; cx = ff.x * 1000 + (rnd() - 0.5) * 12; cy = ff.y * 1000 + 8 + rnd() * 50; }   // 손가락
        var an = rnd() * Math.PI, ln = 5 + rnd() * (q < 6 ? 20 : 9);
        out.push(new THREE.Vector4(cx - Math.cos(an) * ln * 0.5, cy - Math.sin(an) * ln * 0.5, cx + Math.cos(an) * ln * 0.5, cy + Math.sin(an) * ln * 0.5));
      }
      return out;
    }
    var U = {
      uUp: { value: new THREE.Vector3(0, 1, 0) }, uGround: { value: new THREE.Vector3() }, uFlash: { value: new THREE.Vector3() },
      uFlashDir: { value: new THREE.Vector3(0, 0, -1) }, uSky: { value: new THREE.Vector3() }, uSss: { value: new THREE.Vector3(0.55, 0.09, 0.035) },
      uSssLight: { value: new THREE.Vector3() }, uFill: { value: new THREE.Vector3() }, uFillDir: { value: new THREE.Vector3(0.0, -0.45, 0.89).normalize() }, uCurl: { value: new THREE.Vector2() }, uEmber: { value: 0 },
      uScrR: { value: scratchSet() }, uScrL: { value: scratchSet() }
    };
    var LIGHT_GLSL = [
      '{',
      '  reflectedLight.directDiffuse *= mix(1.0, svOcc, 0.7);',
      '  reflectedLight.indirectDiffuse *= svOcc;',
      '  reflectedLight.directSpecular *= mix(1.0, svOcc, 0.85);',
      '  reflectedLight.indirectSpecular *= svOcc;',
      '  vec3 svNv = normal, svVv = normalize(vViewPosition);',
      '  float svUp = dot(svNv, uUp), svBel = clamp(0.5 - 0.5 * svUp, 0.0, 1.0);',
      '  float svFl = clamp((dot(svNv, uFlashDir) + 0.3) / 1.3, 0.0, 1.0);',
      '  float svFi = clamp((dot(svNv, uFillDir) + 0.4) / 1.4, 0.0, 1.0);',
      '  vec3 svLit = uGround * svBel * svBel + uFlash * svFl + uSky * clamp(0.5 + 0.5 * svUp, 0.0, 1.0) + uFill * svFi * svFi;',
      '  reflectedLight.indirectDiffuse += diffuseColor.rgb * svLit * svOcc;',
      '  float svRim = pow(1.0 - clamp(dot(svNv, svVv), 0.0, 1.0), 2.0);',
      '  float svE = dot(uGround + uFlash * 0.6 + uSssLight, vec3(0.3333));',
      '  reflectedLight.indirectDiffuse += uSss * svThin * svE * (0.25 + 0.75 * svRim) * mix(1.0, svOcc, 0.5);',
      '}'
    ].join('\n');
    var COMMON_FS = [
      'uniform vec3 uUp, uGround, uFlash, uFlashDir, uSky, uSss, uSssLight, uFill, uFillDir; uniform vec2 uCurl; uniform float uEmber;',
      lib.NOISE_GLSL,
      'float svLn(float d, float w){ float aa = max(fwidth(d), 1e-4); return 1.0 - smoothstep(max(w - aa, 0.0), w + aa, abs(d)); }',
      'vec3 svBumpN(vec3 sp, vec3 n, float h, float fd){',
      '  vec3 sx = dFdx(sp), sy = dFdy(sp); vec3 r1 = cross(sy, n), r2 = cross(n, sx);',
      '  float det = dot(sx, r1) * fd; vec2 dh = vec2(dFdx(h), dFdy(h));',
      '  vec3 gr = sign(det) * (dh.x * r1 + dh.y * r2); return normalize(abs(det) * n - gr); }'
    ].join('\n');

    var SKIN_FS = [
      'uniform vec4 uScrR[10]; uniform vec4 uScrL[10];',
      'varying vec3 vBind; varying vec4 vJ; varying vec4 vNl; varying vec4 vX;',
      'float svSeg(vec2 p, vec2 a, vec2 b, out float h){ vec2 pa = p - a, ba = b - a; h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }',
      'void svSkin(out vec3 alb, out float rough, out float hgt, out float occ){',
      '  float hid = vX.z;',
      '  vec3 P = vBind * 1000.0;',                                 // mm, 손 공간
      '  vec3 Q = P + hid * vec3(41.0, 17.0, 29.0);',
      '  float dors = vJ.w, fing = vNl.w;',
      '  float dorsM = smoothstep(0.05, 0.55, dors), palmM = smoothstep(-0.1, -0.6, dors);',
      '  float nA = svFbm3(Q * 0.045), nB = svNoise3(Q * 0.22), nC = svNoise3(Q * 0.95);',
      '  float px = fwidth(P.x) + fwidth(P.y) + fwidth(P.z);',
      '  float fineK = 1.0 - smoothstep(0.5, 1.4, px);',
      // 바탕 피부
      '  alb = vec3(0.30, 0.165, 0.118) * (0.8 + 0.4 * nA);',
      '  alb = mix(alb, alb * vec3(1.08, 0.86, 0.84), nB * 0.5);',
      '  hgt = (nC - 0.5) * 0.00005 * fineK;',
      '  rough = 0.58 + 0.12 * nB;',
      // 손등 관절 주름 (가운데가 손끝 쪽으로 휜 호)
      '  vec3 dj = vJ.xyz * 1000.0; float ang = vNl.x;',
      '  float kM = exp(-dj.x * dj.x / 40.0), kP = exp(-dj.y * dj.y / 26.0), kD = exp(-dj.z * dj.z / 12.0);',
      '  float arcP = dj.y + 1.2 * ang * ang + 0.6 * (nB - 0.5);',
      '  float wrP = smoothstep(0.35, 0.95, 0.5 + 0.5 * cos(arcP * 6.2832 / 1.3)) * kP;',
      '  float arcD = dj.z + 0.9 * ang * ang + 0.4 * (nB - 0.5);',
      '  float wrD = smoothstep(0.45, 0.95, 0.5 + 0.5 * cos(arcD * 6.2832 / 1.05)) * kD * 0.7;',
      '  float arcM = dj.x + 1.6 * ang * ang + 0.8 * (nB - 0.5);',
      '  float wrM = smoothstep(0.5, 0.95, 0.5 + 0.5 * cos(arcM * 6.2832 / 1.8)) * kM * 0.55;',
      '  float wr = ((wrP + wrD) * fing + wrM) * dorsM * fineK;',
      '  hgt -= wr * 0.00011;',
      '  alb *= 1.0 - 0.38 * wr;',
      // 손바닥 쪽 굽힘 주름
      '  float cr = svLn(dj.y - 0.7, 0.32) + svLn(dj.y + 0.9, 0.26) * 0.8 + svLn(dj.z - 0.3, 0.3) + svLn(dj.x - mix(19.0, 3.0, vX.w), 0.4) * 0.9;',
      '  cr *= palmM * fing;',
      // 손금
      '  float pm = palmM * (1.0 - fing), xh = P.x;',
      '  float heart = svLn(P.y - (71.0 + 12.0 * smoothstep(40.0, -20.0, xh) + 1.2 * sin(xh * 0.21)), 0.5) * smoothstep(-24.0, -14.0, xh) * smoothstep(44.0, 36.0, xh);',
      '  float head = svLn(P.y - (64.0 - 0.27 * (xh + 40.0) + sin(xh * 0.27)), 0.45) * smoothstep(-44.0, -36.0, xh) * smoothstep(30.0, 18.0, xh);',
      '  vec2 lc = P.xy - vec2(-42.0, 25.0);',
      '  float life = svLn(length(lc) - 40.5 + 0.7 * sin(atan(lc.y, lc.x) * 9.0), 0.5) * smoothstep(4.0, 12.0, P.y) * smoothstep(68.0, 60.0, P.y) * step(-40.0, P.x);',
      '  float wrist = svLn(P.y - 3.0, 0.45) + svLn(P.y + 4.0, 0.35);',
      '  float fineL = smoothstep(0.82, 0.97, 1.0 - abs(svNoise3(Q * vec3(0.35, 0.12, 0.35)) * 2.0 - 1.0)) * 0.35 * fineK;',
      '  float creases = clamp((heart + head + life + fineL) * pm + wrist * palmM * (1.0 - fing) + cr, 0.0, 1.0);',
      '  hgt -= creases * 0.00012;',
      '  alb = mix(alb, alb * vec3(0.42, 0.3, 0.27), creases * 0.8);',
      // 손등 핏줄
      '  vec2 vq = P.xy + hid * vec2(3.0, -6.0);',
      '  float vm = dorsM * (1.0 - fing) * smoothstep(-5.0, 8.0, P.y) * smoothstep(80.0, 58.0, P.y);',
      '  float v1 = exp(-pow((vq.x - (-14.0 + 5.0 * sin(vq.y * 0.07 + 1.0) + 0.12 * vq.y)) / 1.7, 2.0));',
      '  float v2 = exp(-pow((vq.x - (6.0 + 4.0 * sin(vq.y * 0.09 + 2.3) - 0.05 * vq.y)) / 1.5, 2.0));',
      '  float v3 = exp(-pow((vq.x - (22.0 + 3.0 * sin(vq.y * 0.08 + 4.0) - 0.1 * vq.y)) / 1.4, 2.0));',
      '  float vein = clamp((v1 + v2 * 0.8 + v3 * 0.7) * vm, 0.0, 1.0);',
      '  hgt += vein * 0.0004;',
      '  alb *= mix(vec3(1.0), vec3(0.84, 0.82, 0.96), vein * 0.6);',
      // 피가 몰린 관절 · 손끝 · 주름 속
      '  occ = vX.x;',
      '  float red = clamp(kP * dorsM * fing * 0.6 + kM * dorsM * 0.35 + smoothstep(0.7, 1.1, vNl.y) * fing * 0.45 + (1.0 - occ) * 0.25, 0.0, 1.0);',
      '  alb = mix(alb, alb * vec3(1.2, 0.76, 0.7), red);',
      // 재 · 그을음 · 때
      '  float ash = smoothstep(0.44, 0.72, svFbm3(Q * 0.075 + 3.1) + 0.2 * dors - 0.12 * palmM) * (0.6 + 0.4 * nC);',
      '  float soot = smoothstep(0.52, 0.68, svFbm3(Q * vec3(0.028, 0.075, 0.028) + 11.0));',
      '  alb = mix(alb, vec3(0.035, 0.03, 0.028), soot * 0.6);',
      '  float dirt = clamp((1.0 - occ) * 1.5 - 0.15, 0.0, 1.0) * (0.6 + 0.4 * nB);',
      '  alb = mix(alb, vec3(0.045, 0.03, 0.024), dirt * 0.7);',
      // 덴 자국 (번들거리는 붉은 살과 검게 탄 가장자리)
      '  float bn = svFbm3(Q * 0.024 + 7.3) + 0.06 * nC;',
      '  float burn = smoothstep(0.63, 0.69, bn), charE = smoothstep(0.585, 0.63, bn) * (1.0 - smoothstep(0.645, 0.69, bn));',
      '  alb = mix(alb, vec3(0.13, 0.045, 0.032) * (0.7 + 0.5 * nC), burn * 0.8);',
      '  alb = mix(alb, vec3(0.018, 0.013, 0.011), charE * 0.75);',
      '  rough = mix(rough, 0.34, burn); rough = mix(rough, 0.95, charE);',
      '  hgt += burn * (nC - 0.5) * 0.00016 + charE * 0.00008;',
      // 긁힌 자국
      '  float scr = 0.0, halo = 0.0;',
      '  for (int i = 0; i < 10; i++) {',
      '    vec4 S = hid > 0.5 ? uScrL[i] : uScrR[i];',
      '    float hh; float d = svSeg(P.xy, S.xy, S.zw, hh);',
      '    float taper = sqrt(max(sin(3.1416 * hh), 0.0));',
      '    scr = max(scr, svLn(d + 0.12 * sin(hh * 30.0 + float(i)), 0.1 + 0.28 * taper) * taper);',
      '    halo = max(halo, exp(-d * d / 2.4) * taper);',
      '  }',
      '  scr *= dorsM; halo *= dorsM;',
      '  alb = mix(alb, vec3(0.3, 0.25, 0.22), halo * 0.3);',
      '  alb = mix(alb, vec3(0.10, 0.012, 0.008), scr * 0.9);',
      '  rough = mix(rough, 0.4, scr); rough = mix(rough, 0.85, halo * 0.4);',
      '  hgt -= scr * 0.0001;',
      // 손톱
      '  float nu = ang / 0.74, nvv = vNl.y;',
      '  float aaU = fwidth(nu) + 1e-3, aaV = fwidth(nvv) + 1e-3;',
      '  float vb = 0.10 * nu * nu;',
      '  float nOk = smoothstep(0.3, 0.8, vNl.z) * step(abs(nu), 1.6);',
      '  float side = 1.0 - smoothstep(0.88 - aaU, 0.88 + aaU, abs(nu));',
      '  float baseM = smoothstep(vb - aaV, vb + aaV, nvv);',
      '  float tipM = 1.0 - smoothstep(1.0 - aaV, 1.0 + aaV, nvv + 0.12 * nu * nu);',
      '  float nail = side * baseM * tipM * nOk;',
      '  float grime = smoothstep(0.78, 0.97, nvv + 0.12 * nu * nu);',
      '  float lun = (1.0 - smoothstep(0.1, 0.2, nvv - vb * 0.5)) * (1.0 - smoothstep(0.35, 0.6, abs(nu)));',
      '  vec3 nailC = mix(vec3(0.33, 0.23, 0.205), vec3(0.42, 0.37, 0.33), lun * 0.5) * (0.85 + 0.3 * nB);',
      '  nailC = mix(nailC, vec3(0.05, 0.038, 0.03), grime * 0.85);',
      '  alb = mix(alb, nailC, nail);',
      '  float cut = svLn(nvv - vb, 0.04) * side * nOk;',
      '  alb = mix(alb, vec3(0.05, 0.03, 0.025), cut * 0.7);',
      '  rough = mix(rough, 0.3 + 0.4 * grime, nail);',
      '  hgt += nail * (0.0003 + 0.000012 * sin(nu * 38.0));',
      // 재는 맨 위에 얹힌다
      '  alb = mix(alb, vec3(0.20, 0.19, 0.18) * (0.8 + 0.4 * nC), ash * 0.72);',
      '  rough = mix(rough, 0.92, ash);',
      '  hgt += ash * nC * 0.00005 * fineK;',
      // 주먹을 쥘 때 손바닥 · 손가락 안쪽의 접촉 그늘
      '  float cu = hid > 0.5 ? uCurl.y : uCurl.x;',
      '  occ *= 1.0 - cu * 0.5 * palmM * (0.35 + 0.65 * fing);',
      '}'
    ].join('\n');

    var skinMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0 });
    skinMat.onBeforeCompile = function (sh) {
      for (var key in U) sh.uniforms[key] = U[key];
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aBind; attribute vec4 aJ; attribute vec4 aN; attribute vec4 aX;\nvarying vec3 vBind; varying vec4 vJ; varying vec4 vNl; varying vec4 vX;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = aBind; vJ = aJ; vNl = aN; vX = aX;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + COMMON_FS + '\n' + SKIN_FS)
        .replace('#include <map_fragment>', 'vec3 svAlb; float svRough, svH, svOcc; svSkin(svAlb, svRough, svH, svOcc); float svThin = vX.y; diffuseColor.rgb = svAlb;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = svRough;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = svBumpN(-vViewPosition, normal, svH, faceDirection);')
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + LIGHT_GLSL);
    };
    skinMat.customProgramCacheKey = function () { return 'sv-hands-skin'; };

    var CLOTH_FS = [
      'varying vec3 vS;',
      'void svCloth(out vec3 alb, out float rough, out float hgt, out float emis){',
      '  float u = vS.x, y = vS.y * 1000.0, hid = vS.z;',
      '  float circ = u * 215.0;',
      '  float b = -y / 27.0 + u, fr = fract(b);',
      '  float edgeLo = 1.0 - smoothstep(0.0, 0.06, fr), edgeHi = smoothstep(0.88, 0.995, fr);',
      '  vec2 wv = vec2(circ * 0.96 + y * 0.27, y * 0.96 - circ * 0.27);',
      '  float weave = sin(wv.x * 2.4) * sin(wv.y * 2.4);',
      '  vec3 Q = vec3(circ, y, hid * 50.0);',
      '  float nA = svFbm3(Q * 0.03), nB = svNoise3(Q * 0.2), nC = svNoise3(Q * vec3(0.9, 0.15, 0.9));',
      '  alb = vec3(0.05, 0.036, 0.027) * (0.55 + 0.9 * nA) * (0.85 + 0.3 * nC);',
      '  alb = mix(alb, vec3(0.12, 0.105, 0.095), smoothstep(0.55, 0.85, nA + 0.35 * edgeHi) * 0.6);',
      '  float cuff = smoothstep(-50.0, 2.0, y);',
      '  float burnt = smoothstep(0.52, 0.72, svFbm3(Q * 0.05 + 4.0) + cuff * 0.28);',
      '  alb = mix(alb, vec3(0.009, 0.007, 0.006), burnt * 0.85);',
      '  alb *= 1.0 - 0.55 * edgeLo;',
      '  rough = 0.93;',
      '  hgt = weave * 0.00007 + edgeHi * 0.0005 - edgeLo * 0.0003 + (nB - 0.5) * 0.0003;',
      '  emis = smoothstep(0.9, 0.95, svNoise3(vec3(circ * 0.45, y * 0.45, hid * 20.0))) * smoothstep(-14.0, 3.0, y) * burnt;',
      '}'
    ].join('\n');
    var clothMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0, side: THREE.DoubleSide });
    clothMat.onBeforeCompile = function (sh) {
      for (var key in U) sh.uniforms[key] = U[key];
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aS; varying vec3 vS;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = aS;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + COMMON_FS + '\n' + CLOTH_FS)
        .replace('#include <map_fragment>', 'vec3 svAlb; float svRough, svH, svEm; svCloth(svAlb, svRough, svH, svEm); float svOcc = gl_FrontFacing ? 1.0 : 0.2; float svThin = 0.0; diffuseColor.rgb = svAlb;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = svRough;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = svBumpN(-vViewPosition, normal, svH, faceDirection);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += svEm * uEmber * vec3(1.7, 0.42, 0.06);')
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + LIGHT_GLSL);
    };
    clothMat.customProgramCacheKey = function () { return 'sv-hands-cloth'; };

    // ---------------- 조립 (카메라의 자식) ----------------
    var rig = new THREE.Group(); rig.name = 'hands';
    var handMesh = new THREE.SkinnedMesh(geo, skinMat), sleeveMesh = new THREE.SkinnedMesh(sgeo, clothMat);
    handMesh.add(sideBones[0][0]); handMesh.add(sideBones[1][0]);
    rig.add(handMesh); rig.add(sleeveMesh);
    rig.updateMatrixWorld(true);
    var skeleton = new THREE.Skeleton(allBones);
    handMesh.bind(skeleton); sleeveMesh.bind(skeleton);
    [handMesh, sleeveMesh].forEach(function (m) { m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.visible = false; });
    camera.add(rig);
    // 손을 비추는 앞 아래쪽의 불빛 (용암의 반사) — 하나뿐인 점광원
    var lamp = new THREE.PointLight(0xff7a33, 0, 1.9, 2);
    lamp.position.set(0.02, -0.10, -0.78);
    camera.add(lamp);

    // ---------------- 연기 (순수 함수) ----------------
    var V3 = THREE.Vector3, _x = new V3(), _y = new V3(), _z = new V3(), _w = new V3(), _m = new M4(), _q = new THREE.Quaternion(), _qr = new THREE.Quaternion(), _e = new THREE.Euler();
    var SPREAD = [0.10, 0.02, -0.06, -0.16], CASC = [-0.04, 0, 0.04, 0.09];
    var PO = [{ c: [0, 0, 0, 0] }, { c: [0, 0, 0, 0] }];
    function pose(t, side, o) {
      var off = side ? 0.11 : 0, seed = side * 17.3;
      var kIn = sst((t - 3.3 - off) / 0.8);
      var kTurn = sst((t - 4.42 - off * 0.8) / 0.62);
      var dt = t - 5.35 - (side ? 0.03 : 0);
      var fl = dt > 0 ? (1 - Math.exp(-dt / 0.03)) * (0.45 + 0.55 * Math.exp(-dt / 0.38)) : 0;
      var kOut = Math.pow(sst((t - 5.74 - off * 0.4) / 0.5), 1.5);
      o.kIn = kIn; o.kOut = kOut;
      // 손목 위치 (카메라 공간, 오른손 기준)
      var wx = lerp(0.15, 0.102, kIn), wy = lerp(-0.36, -0.152, kIn), wz = lerp(-0.31, -0.385, kIn) - 0.03 * Math.sin(Math.PI * kIn);
      wx = lerp(wx, 0.092, kTurn); wy = lerp(wy, -0.146, kTurn); wz = lerp(wz, -0.378, kTurn);
      wx += 0.014 * fl; wy += 0.01 * fl; wz += 0.065 * fl;
      wx = lerp(wx, 0.17, kOut); wy = lerp(wy, -0.46, kOut); wz = lerp(wz, -0.29, kOut);
      if (side) { wx += 0.004; wy += 0.006; wz -= 0.012; }
      var tr = 1 + 2.4 * fl + 0.6 * (1 - kIn);                 // 떨림 세기: 폭발 뒤에 커진다
      wx += 0.0045 * n1(t * 0.62 + 3 + seed) + 0.0008 * tr * n1(t * 9.1 + seed);
      wy += 0.0040 * n1(t * 0.55 + 7 + seed) + 0.0008 * tr * n1(t * 10.3 + 2 + seed);
      wz += 0.0035 * n1(t * 0.48 + 11 + seed) + 0.0006 * tr * n1(t * 8.7 + 4 + seed);
      o.w = [wx, wy, wz];
      // 아래팔 방향
      var dx = lerp(-0.10, -0.22, kIn), dy = lerp(0.88, 0.56, kIn), dz = lerp(-0.46, -0.77, kIn);
      dx = lerp(dx, -0.28, kTurn); dy = lerp(dy, 0.50, kTurn);
      dy += 0.08 * fl; dz += 0.16 * fl;
      dx = lerp(dx, -0.12, kOut); dy = lerp(dy, 0.30, kOut); dz = lerp(dz, -0.95, kOut);
      o.d = norm([dx, dy, dz]);
      // 아래팔의 비틀기 (손등 → 손바닥)
      o.roll = lerp(-0.6, -0.3, kIn) + o.TURN * kTurn - 1.4 * kOut + 0.05 * n1(t * 0.7 + seed + 5) + 0.012 * tr * n1(t * 9.7 + seed + 1);
      // 손목
      o.ext = lerp(-0.55, 0.08, kIn) + 0.14 * kTurn + 0.42 * fl - 0.3 * kOut + 0.03 * n1(t * 0.9 + seed + 2) + 0.01 * tr * n1(t * 11.3 + seed);
      o.dev = 0.05 + 0.04 * n1(t * 0.6 + seed + 3);
      // 손가락: 새끼부터 한 박자씩 늦게 움직인다
      var gripSum = 0;
      for (var f = 0; f < 4; f++) {
        var lag = (3 - f) * 0.075 * (side ? 1.15 : 1);
        var c = 0.16 + 0.55 * (1 - kIn) + CASC[f];
        var k1 = clamp((t - 3.98 - lag * 0.7 - off) / 0.42, 0, 1);
        c += 0.24 * Math.sin(Math.PI * k1) * (side ? 0.8 : 1);
        var k2 = clamp((t - 4.80 - lag - off * 0.5) / 0.65, 0, 1), grip = 0.62 * Math.sin(Math.PI * k2 * 0.85) * (side ? 0.85 : 1);
        c += grip; gripSum += grip;
        c = lerp(c, -0.14, Math.min(1, fl * 1.1));
        c = lerp(c, 0.42 + CASC[f], kOut);
        c += 0.05 * n1(t * 1.1 + f * 3.7 + seed) + 0.016 * tr * n1(t * 10.7 + f * 5.1 + seed);
        o.c[f] = c;
      }
      o.grip = gripSum / 4;
      o.spread = 0.25 + 0.35 * Math.sin(Math.PI * clamp((t - 3.95 - off) / 0.5, 0, 1)) - 0.7 * o.grip + 1.0 * fl - 0.15 * kOut;
      o.ct = 0.3 + 0.55 * (1 - kIn) + 0.5 * o.grip - 0.6 * fl + 0.2 * kOut + 0.04 * n1(t * 1.3 + seed + 9);
      o.fl = fl;
      return o;
    }
    PO[0].TURN = 2.85; PO[1].TURN = 2.85;
    function setQ(bone, bq, ex, ey, ez, order, mir) {
      _e.set(ex, ey, ez, order); _q.setFromEuler(_e).premultiply(bq);
      bone.quaternion.set(_q.x, mir ? -_q.y : _q.y, mir ? -_q.z : _q.z, _q.w);
    }
    function applyPose(side, o) {
      var B = sideBones[side], mir = side === 1;
      // 아래팔 뼈: 팔꿈치 위치와 방향
      _y.fromArray(o.d);
      _w.set(0.18, 0.62, 0.76); _z.copy(_w).addScaledVector(_y, -_w.dot(_y)).normalize();
      _x.crossVectors(_y, _z);
      _m.makeBasis(_x, _y, _z);
      _q.setFromRotationMatrix(_m);
      _e.set(0, o.roll, 0, 'XYZ'); _qr.setFromEuler(_e);
      _q.multiply(_qr);
      B[0].position.set((o.w[0] - FORE * o.d[0]) * (mir ? -1 : 1), o.w[1] - FORE * o.d[1], o.w[2] - FORE * o.d[2]);
      B[0].quaternion.set(_q.x, mir ? -_q.y : _q.y, mir ? -_q.z : _q.z, _q.w);
      setQ(B[1], bindQ[1], o.ext, 0, o.dev, 'XYZ', mir);
      for (var f = 0; f < 4; f++) {
        var c = o.c[f], mcp = c >= 0 ? -c * 1.3 : -c * 1.3, pip = c >= 0 ? -c * 1.55 : -c * 0.3, dip = c >= 0 ? -c * 0.95 : -c * 0.5;
        var sp = o.spread * SPREAD[f] * (1 - 0.6 * clamp(c, 0, 1));
        setQ(B[2 + f * 3], bindQ[2 + f * 3], mcp, 0, sp, 'ZXY', mir);
        setQ(B[3 + f * 3], bindQ[3 + f * 3], pip, 0, 0, 'XYZ', mir);
        setQ(B[4 + f * 3], bindQ[4 + f * 3], dip, 0, 0, 'XYZ', mir);
      }
      setQ(B[14], bindQ[14], -o.ct * 0.35, 0, 0.12 * o.fl - 0.1 * o.ct, 'ZXY', mir);
      setQ(B[15], bindQ[15], -o.ct * 0.45, 0, 0, 'XYZ', mir);
      setQ(B[16], bindQ[16], -o.ct * 0.7 + 0.15 * o.fl, 0, 0, 'XYZ', mir);
    }

    var _fd = new V3(), V1 = L.volcanoes.V1;
    return {
      update: function (t, s) {
        var live = t > 3.25 && t < 6.45;
        if (live) { pose(t, 0, PO[0]); pose(t, 1, PO[1]); }
        var vis = live && Math.max(PO[0].kIn, PO[1].kIn) > 0.001 && Math.min(PO[0].kOut, PO[1].kOut) < 0.999;
        handMesh.visible = vis; sleeveMesh.visible = vis;
        var on = vis ? s.hands * s.reveal : 0, fk = lib.flicker(t, 3.7);
        lamp.intensity = 4.0 * on * fk * (1 + 0.25 * s.explosion);
        lamp.position.set(0.02 + 0.02 * n1(t * 1.7), -0.04 + 0.015 * n1(t * 2.1 + 4), -0.74);
        if (!vis) return;
        applyPose(0, PO[0]); applyPose(1, PO[1]);
        var inv = camera.matrixWorldInverse;
        U.uUp.value.set(0, 1, 0).transformDirection(inv);
        var gk = (0.85 + 0.15 * lib.flicker(t, 8.1)) * s.reveal;
        U.uGround.value.set(0.42, 0.075, 0.03).multiplyScalar(gk * (0.7 + 0.5 * s.crackBeneath));
        U.uSky.value.set(0.22, 0.08, 0.06).multiplyScalar(s.revealFar);
        U.uFill.value.set(0.26, 0.075, 0.035).multiplyScalar(gk * (0.6 + 0.6 * s.crackBeneath));
        U.uSssLight.value.set(0.25, 0.08, 0.04).multiplyScalar(on * fk);
        var cp = camera.position;
        _fd.set(V1.x - cp.x, V1.height * 0.9 - cp.y, V1.z - cp.z).normalize().transformDirection(inv);
        U.uFlashDir.value.copy(_fd);
        U.uFlash.value.set(0.62, 0.22, 0.07).multiplyScalar(s.explosion * s.revealFar);
        U.uCurl.value.set(clamp(PO[0].grip * 1.4, 0, 1), clamp(PO[1].grip * 1.4, 0, 1));
        U.uEmber.value = (0.6 + 0.4 * lib.flicker(t, 5.2)) * on * (1 + 1.5 * s.explosion);
      }
    };
  }
})(window);
