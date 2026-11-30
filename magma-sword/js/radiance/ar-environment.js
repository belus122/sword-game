/*
 * ar-environment.js — AncientRuinsEnvironment
 * ------------------------------------------------------------------
 *   잊힌 입구(Exterior) → 고대 회랑(AncientCorridor) → 봉인된 문(SealedGate) → 천상의 성소(CelestialSanctuary · DivineAltar)
 * 정적인 돌 구조물은 재질별로 병합하고(구역당 몇 번의 드로우콜), 룬은 RuneField 로 한 번에 그린다.
 * 룬이 켜지는 시각은 카메라 경로(AR.cam.tAt)에서 미리 계산한다 → 플레이어가 다가가면 차례로 깨어난다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, AR = global.AR, T = AR.T, W = AR.W, PAL = AR.PAL, cam = AR.cam, ss = AR.ss, sat = AR.sat, lerp = AR.lerp;
  var V3 = THREE.Vector3, PI = Math.PI, TAU = PI * 2, CZ = W.CZ;
  var QPX = AR.QY(PI / 2), QNX = AR.QY(-PI / 2), QPZ = new THREE.Quaternion(), QUP = AR.QFLAT;

  function materials(env) {
    var ws = AR.stoneSet('wall', { cols: 4, rows: 8, seed: 11 }), fs = AR.stoneSet('floor', { cols: 2, rows: 2, seed: 23, cracks: 24 }),
      ps = AR.stoneSet('plain', { cols: 0, seed: 37, cracks: 22, bump: 2.6 });
    function stone(s, color, x) {
      var o = { map: s.map, normalMap: s.normalMap, roughnessMap: s.roughnessMap, roughness: 1, metalness: 0.06, color: color, envMap: env, envMapIntensity: 0.07 };
      for (var k in x) o[k] = x[k];
      return new THREE.MeshStandardMaterial(o);
    }
    return {
      wall: stone(ws, 0xb4bac6), wallIn: stone(ws, 0xa8b0c0, { side: THREE.BackSide }), floor: stone(fs, 0xaab0bc), plain: stone(ps, 0xbcc2ce), dark: stone(ps, 0x5e6470),
      gold: new THREE.MeshStandardMaterial({ color: 0xa8873f, metalness: 0.9, roughness: 0.42, envMap: env, envMapIntensity: 0.9, emissive: PAL.gold2, emissiveIntensity: 0.03 }),
      root: new THREE.MeshStandardMaterial({ color: 0x2c2218, roughness: 0.95, metalness: 0 }),
      leaf: new THREE.MeshStandardMaterial({ color: 0x1d3a26, roughness: 0.9, side: THREE.DoubleSide })
    };
  }
  function lamps(list, mat, size) {         // 벽과 난간에 박힌 작은 결정 등불
    var m = new THREE.InstancedMesh(new THREE.OctahedronGeometry(size || 0.15, 0), mat, list.length), mx = new THREE.Matrix4();
    list.forEach(function (p, i) { mx.makeTranslation(p[0], p[1], p[2]); m.setMatrixAt(i, mx); });
    m.frustumCulled = false; return m;
  }
  function lampMat() { return new THREE.MeshBasicMaterial({ color: new THREE.Color(PAL.blue).multiplyScalar(1.5) }); }
  function pillarDrums(b, x, z, h, r, rand) {  // 원통 북돌을 쌓은 기둥 (h 에서 부러져 있다)
    b.box('plain', r * 2.7, 0.6, r * 2.7, x, -0.6, z);
    var y = -0.3, i = 0;
    while (y < h) {
      var dh = 1.5, top = y + dh > h;
      b.add('plain', AR.cylGeo(r, r, dh, 12), x + (rand() - 0.5) * 0.08, y + dh / 2, z + (rand() - 0.5) * 0.08, top ? (rand() - 0.5) * 0.3 : 0, rand() * 3, top ? (rand() - 0.5) * 0.3 : 0);
      b.add('plain', AR.cylGeo(r * 1.06, r * 1.06, 0.12, 12), x, y + dh, z);
      y += dh + 0.06; i++;
    }
  }

  // ================================================================
  // ACT I — 잊힌 입구
  // ================================================================
  function buildExterior(E) {
    var g = new THREE.Group(), b = new AR.Builder(), r = AR.rng(101), i, s;
    g.name = 'exterior'; b.uv = 0.125;
    b.block('floor', -70, 70, -3, -0.9, 15, 80);
    for (i = 0; i < 3; i++) b.block('floor', -8.5, 8.5, -0.9, -0.9 + 0.3 * (i + 1), 15, 19.4 - 1.3 * i);
    // 정면 벽 + 문 위의 벽
    b.block('wall', -40, -4, -0.9, 40, 11, 15); b.block('wall', 4, 40, -0.9, 40, 11, 15); b.block('wall', -4, 4, 11, 40, 11, 15);
    b.uv = 0.25;
    [-1, 1].forEach(function (s) {
      b.block('plain', s * 6.4 - 1.8, s * 6.4 + 1.8, -0.9, 23, 15, 17.2);             // 문 양옆의 탑 기둥
      b.block('plain', s * 6.4 - 1.4, s * 6.4 + 1.4, 23, 31, 15, 16.7);
      b.block('plain', s * 6.4 - 2.1, s * 6.4 + 2.1, 22.4, 23.3, 15, 17.5);
      b.block('plain', s * 6.4 - 1.7, s * 6.4 + 1.7, 31, 31.8, 15, 17);
      b.block('plain', s * 4.3 - 0.3, s * 4.3 + 0.3, 0, 11.6, 15, 15.6);              // 문설주
      [16, 27].forEach(function (x) { b.block('wall', s * x - 1.5, s * x + 1.5, -0.9, 33, 15, 16.5); });     // 버팀벽
    });
    b.block('plain', -5, 5, 11, 12.5, 15, 15.9);                                      // 상인방
    b.block('gold', -4.4, 4.4, 11.5, 11.72, 15.9, 15.96);
    [20, 33].forEach(function (y) { b.block('plain', -40, 40, y, y + 0.9, 15, 15.8); });   // 돌림띠
    b.add('plain', AR.scaleUV(new THREE.TorusGeometry(3.6, 0.28, 6, 40), 6, 1), 0, 16.4, 15.05);   // 문 위 문장의 돌테
    b.add('plain', AR.scaleUV(new THREE.TorusGeometry(2.3, 0.14, 6, 32), 4, 1), 0, 16.4, 15.05);
    // 부러진 기둥들 · 쓰러진 북돌 · 돌무더기
    [[-10, 21, 9.5], [10, 21, 5.2], [-10, 26, 3.1], [10, 26, 12.5], [-5.6, 22.5, 1.6], [16, 24, 7]].forEach(function (p) { pillarDrums(b, p[0], p[1], p[2], 0.85, r); });
    for (i = 0; i < 7; i++) b.add('plain', AR.cylGeo(0.85, 0.85, 1.5, 12), (i % 2 ? 1 : -1) * (5 + r() * 12), -0.9 + 0.85, 19 + r() * 7, 0, r() * 3, PI / 2);
    for (i = 0; i < 46; i++) { s = 0.25 + r() * 0.9; b.box('dark', s, s * (0.5 + r() * 0.5), s * (0.6 + r() * 0.6), (i % 2 ? 1 : -1) * (2.6 + r() * 15), -0.9 + s * 0.2, 15.6 + r() * 9, r() * 3, r() * 0.5, r() * 0.5); }
    // 덩굴 뿌리와 잎
    var curves = [];
    function root(pts, rad) { var c = new THREE.CatmullRomCurve3(pts.map(function (p) { return new V3(p[0], p[1], p[2]); })); b.add('root', new THREE.TubeGeometry(c, 26, rad, 5, false)); curves.push(c); }
    for (i = 0; i < 9; i++) {
      var sgn = i % 2 ? 1 : -1, x0 = sgn * (9 + Math.floor(i / 2) * 4.6 + r() * 2.5), x1 = x0 + (r() - 0.5) * 3, top = 14 + r() * 16;      // 문 앞은 비워 둔다
      root([[x0, top, 15.2], [x0 + (r() - 0.5) * 1.5, top * 0.66, 15.3 + r() * 0.3], [x1, top * 0.3, 15.35 + r() * 0.5], [x1 + (r() - 0.5), -0.5, 15.9 + r() * 0.6], [x1 + sgn * (1 + r() * 3), -0.84, 17 + r() * 2.5]], 0.09 + r() * 0.13);
    }
    for (i = 0; i < 9; i++) {         // 문 위에서 늘어진 가는 덩굴
      var hx = -3.6 + i * 0.9 + (r() - 0.5) * 0.4, len = 0.8 + r() * 2.6;
      root([[hx, 12.6, 15.95], [hx + 0.1, 11.2, 16.05], [hx + (r() - 0.5) * 0.3, 11 - len * 0.6, 15.9], [hx + (r() - 0.5) * 0.5, 11 - len, 15.8]], 0.035 + r() * 0.03);
    }
    g.add(b.build(E.M, 'exterior-static'));
    var LN = Math.floor(520 * AR.q.detail), leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.24, 0.14), E.M.leaf, LN), mx = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new V3();
    for (i = 0; i < LN; i++) {
      curves[i % curves.length].getPoint(r(), p); p.x += (r() - 0.5) * 0.4; p.y += (r() - 0.5) * 0.3; p.z += 0.05 + r() * 0.12;
      q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3)); s = 0.5 + r();
      mx.compose(p, q, new V3(s, s, s)); leaves.setMatrixAt(i, mx);
    }
    g.add(leaves);
    // 벽에 박힌 희미한 푸른 룬 — 다가가면 문설주를 타고 깨어난다
    var rf = new AR.RuneField(260, { base: 0.2, gain: 1.0 }), n = 0;
    [-1, 1].forEach(function (s) {
      for (var y = 0.9; y < 10.6; y += 0.74) rf.add(new V3(s * 4.3, y, 15.615), QPZ, 0.42, n++, 5.2 + y * 0.22, PAL.blue);
      for (y = 1.4; y < 21; y += 1.05) rf.add(new V3(s * 6.4, y, 17.215), QPZ, 0.7, n++, 3.2 + y * 0.16, y > 14 && (n % 4 === 0) ? PAL.gold : PAL.blue);
      for (y = 2; y < 16; y += 1.3) [16, 27].forEach(function (x) { rf.add(new V3(s * x, y, 16.515), QPZ, 0.6, n++, -99, PAL.blue); });
    });
    for (var x = -3.75; x <= 3.76; x += 0.62) rf.add(new V3(x, 12.05, 15.915), QPZ, 0.46, n++, 7.6 + Math.abs(x) * 0.12, PAL.blue);
    g.add(rf.finish());
    // 문 위의 문장 (희미하게 살아 있는 마법진)
    var emblem = new AR.MagicCircle({ radius: 3.3, layers: AR.CIRCLE_HALO, depth: 0.15 });
    emblem.group.position.set(0, 16.4, 15.12); g.add(emblem.group);
    return { group: g, runes: rf, emblem: emblem };
  }

  // ================================================================
  // ACT II — 고대 회랑
  // ================================================================
  function statue(b, rf, x, z, ry, variant, act) {
    var Y = 0.9;
    b.origin(x, 0, z, ry);
    b.box('plain', 1.5, Y, 1.5, 0, Y / 2, 0);
    b.box('plain', 1.7, 0.16, 1.7, 0, Y, 0);
    var full = [[0.64, 0], [0.58, 0.25], [0.45, 1.7], [0.5, 2.5], [0.68, 2.95], [0.36, 3.15], [0.22, 3.26]], cut = [[0.64, 0], [0.58, 0.25], [0.5, 1.2], [0.42, 1.5], [0.1, 1.62]];
    function lathe(pts) { return AR.scaleUV(new THREE.LatheGeometry(pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 10), 1.2, 1); }
    if (variant === 2) {              // 허리에서 부러져 윗몸이 바닥에 누웠다
      b.add('plain', lathe(cut), 0, Y, 0);
      b.add('plain', lathe([[0.48, 0], [0.5, 0.8], [0.68, 1.25], [0.36, 1.45], [0.22, 1.56]]), 0.5, 0.5, 1.05, PI / 2 - 0.15, 1.2, 0);
      b.add('dark', new THREE.IcosahedronGeometry(0.34, 0), -0.7, 0.3, 1.2); b.add('dark', new THREE.IcosahedronGeometry(0.22, 0), 0.9, 0.2, 0.9);
    } else {
      b.add('plain', lathe(full), 0, Y, 0);
      [-1, 1].forEach(function (s) {
        b.box('plain', 0.46, 0.3, 0.6, s * 0.62, Y + 2.9, 0, 0, 0, s * -0.25);
        b.box('plain', 0.2, 1.15, 0.24, s * 0.4, Y + 2.3, 0.36, 0, -0.55, s * 0.5);
      });
      b.box('plain', 0.17, 2.75, 0.07, 0, Y + 1.38, 0.66);                // 땅을 짚은 검
      b.box('plain', 0.74, 0.1, 0.13, 0, Y + 2.7, 0.66); b.box('plain', 0.09, 0.5, 0.09, 0, Y + 3.0, 0.66);
      if (variant === 1) b.add('dark', new THREE.IcosahedronGeometry(0.3, 1), 0.95, 0.3, 1.0);       // 떨어진 머리
      else {
        b.add('plain', new THREE.IcosahedronGeometry(0.3, 1), 0, Y + 3.5, 0.02);
        b.add('plain', AR.scaleUV(new THREE.ConeGeometry(0.38, 0.62, 8), 2, 1), 0, Y + 3.78, -0.06, -0.2);          // 두건
        b.add('plain', AR.scaleUV(new THREE.TorusGeometry(0.5, 0.045, 5, 24), 3, 1), 0, Y + 3.55, -0.2);           // 머리 뒤의 원광
      }
      // 가슴의 문장: 플레이어가 지나갈 때 깨어난다
      var p = new V3(0, Y + 2.42, 0.5).applyAxisAngle(new V3(0, 1, 0), ry).add(new V3(x, 0, z));
      rf.add(p, AR.QY(ry), 0.42, Math.floor(Math.abs(z * 3 + x)), act, PAL.gold);
    }
    b.origin();
  }
  function crackTex() {
    if (AR.textures.crack) return AR.textures.crack;
    var S = 256, c = AR.canvas(S), g = c.getContext('2d'), r = AR.rng(77);
    g.strokeStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 6; g.lineCap = 'round';
    function branch(x, y, a, len, w) {
      for (var i = 0; i < len; i++) {
        var nx = x + Math.cos(a) * 9, ny = y + Math.sin(a) * 9;
        g.lineWidth = w; g.globalAlpha = Math.min(1, w / 2); g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
        x = nx; y = ny; a += (r() - 0.5) * 0.9; w *= 0.93;
        if (r() > 0.78 && w > 0.8) branch(x, y, a + (r() > 0.5 ? 0.8 : -0.8), Math.floor(len * 0.5), w * 0.7);
      }
    }
    for (var k = 0; k < 5; k++) branch(128, 128, k / 5 * TAU + r(), 11, 2.6);
    return (AR.textures.crack = AR.tex(c));
  }
  function buildCorridor(E) {
    var g = new THREE.Group(), b = new AR.Builder(), r = AR.rng(202), i, H = W.CEIL, G = W.GATE;
    g.name = 'corridor';
    b.block('floor', -8, 8, -1.2, 0, G - 1.2, 15);
    [-1, 1].forEach(function (s) {
      b.block('wall', s * 4, s * 8, 0, H + 1.5, G - 1.2, 11);
      b.block('plain', s * 3.72, s * 4, 0, 0.95, G, 11); b.block('plain', s * 3.6, s * 4, 9.3, 9.9, G, 11);
    });
    b.block('wall', -4, 4, H, H + 1.5, 0.6, 11); b.block('wall', -4, 0.7, H, H + 1.5, -4.6, 0.6); b.block('wall', -4, 4, H, H + 1.5, G - 1.2, -4.6);     // 천장 (무너진 구멍을 남기고)
    // 구멍 위로 솟은 굴뚝 벽
    b.block('wall', 0.2, 0.7, H + 1.5, H + 9, -4.6, 0.6); b.block('wall', 0.7, 4.6, H + 1.5, H + 9, 0.6, 1.1); b.block('wall', 0.7, 4.6, H + 1.5, H + 9, -5.1, -4.6);
    var rf = new AR.RuneField(1500, { base: 0.07, gain: 1.7 }), n = 0, lampList = [];
    var PZ = [8.5, 3.5, -1.5, -6.5, -11.5], BAY = [11.4, 6, 1, -4, -9, -13.8];
    PZ.forEach(function (z, pi) {
      [-1, 1].forEach(function (s) {
        var broken = s > 0 && pi === 2, x = s * 3.3;
        b.box('plain', 1.5, 0.7, 1.5, x, 0.35, z);
        if (broken) {
          b.box('plain', 1.0, 3.0, 1.0, x, 2.2, z); b.box('plain', 1.0, 1.3, 1.0, x - 0.1, 4.2, z + 0.05, 0.2, 0.12, 0.1);
        } else {
          b.box('plain', 1.0, 8.2, 1.0, x, 4.8, z); b.box('plain', 1.6, 0.6, 1.6, x, 9.2, z); b.box('plain', 1.25, 0.25, 1.25, x, 8.75, z);
          for (var y = 1.3; y < 8; y += 0.62) rf.add(new V3(s * 2.795, y, z), s < 0 ? QPX : QNX, 0.36, n++, cam.tAt(z + 6.5) + y * 0.1, (n % 5 === 0) ? PAL.gold : PAL.blue);
        }
      });
      if (pi === 2) b.block('plain', -4, 0.3, 9.9, H, z - 0.45, z + 0.45); else b.block('plain', -4, 4, 9.9, H, z - 0.45, z + 0.45);     // 천장 들보
    });
    // 무너진 자리의 돌무더기
    for (i = 0; i < 26; i++) { var s2 = 0.3 + r() * 1.0; b.box(i % 3 ? 'dark' : 'plain', s2 * 1.3, s2 * 0.7, s2, 1.2 + r() * 2.6, s2 * 0.3 + r() * 0.5, -4 + r() * 4.2, r() * 3, r() * 0.7, r() * 0.7); }
    b.box('plain', 1.0, 3.6, 1.0, 1.9, 0.55, -3.4, 0.5, PI / 2 - 0.12, 0.1);                 // 쓰러진 기둥 토막
    b.box('plain', 3.4, 0.9, 0.9, 2.4, 1.0, -0.6, 0.3, 0.1, -0.4);                           // 떨어진 들보
    for (i = 0; i < 18; i++) { var s3 = 0.12 + r() * 0.3; b.box('dark', s3, s3 * 0.6, s3, (r() - 0.5) * 6.4, s3 * 0.3, G + 1 + r() * 26, r() * 3, r(), r()); }
    // 수호자 석상 (온전 0 · 머리 없음 1 · 허리 부러짐 2)
    var variants = { '-1': [0, 1, 0, 2, 0], '1': [1, 0, -1, 0, 2] };
    [6, 1, -4, -9, -13.8].forEach(function (z, k) {
      [-1, 1].forEach(function (s) {
        var v = variants[s][k];
        if (v >= 0) statue(b, rf, s * 3.2, z, s < 0 ? PI / 2 : -PI / 2, v, cam.tAt(z + 2.4));
      });
    });
    // 벽의 룬 띠 · 비문 석판 · 박힌 등불
    BAY.forEach(function (zc, k) {
      [-1, 1].forEach(function (s) {
        var Q = s < 0 ? QPX : QNX, x = s * 3.985, z;
        if (s > 0 && k === 3) return;                                                       // 무너진 칸
        for (z = zc + 1.75; z >= zc - 1.76; z -= 0.44) {
          rf.add(new V3(x, 2.15, z), Q, 0.34, n++, cam.tAt(z + 5.5) + (s > 0 ? 0.1 : 0), (n % 9 === 0) ? PAL.gold : PAL.blue);
          rf.add(new V3(x, 2.62, z), Q, 0.22, n++, cam.tAt(z + 5.5) + 0.25, PAL.blue2);
        }
        b.block('plain', s * 3.86, s * 4, 5.0, 7.7, zc - 1.7, zc + 1.7);                    // 비문 석판
        for (var row = 0; row < 4; row++) for (var col = 0; col < 8; col++)
          rf.add(new V3(s * 3.85, 7.25 - row * 0.6, zc + 1.4 - col * 0.4), Q, 0.3, n++, cam.tAt(zc + 5) + row * 0.16 + col * 0.05, PAL.gold);
        lampList.push([s * 3.9, 3.7, zc + 1.9], [s * 3.9, 3.7, zc - 1.9]);
      });
    });
    g.add(b.build(E.M, 'corridor-static')); g.add(rf.finish());
    var lm = lampMat(); g.add(lamps(lampList, lm, 0.13));
    // 바닥 균열의 희미한 빛
    var crackMat = new THREE.MeshBasicMaterial({ map: crackTex(), color: PAL.blue, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
    [[-1.4, 9], [1.8, 5], [-2.2, 1.5], [0.6, -3], [-1.6, -7], [2.0, -10.5], [-0.3, -13.5]].forEach(function (p, k) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), crackMat); m.rotation.x = -PI / 2; m.rotation.z = k * 1.3; m.position.set(p[0], 0.012, p[1]); g.add(m);
    });
    // 무너진 천장으로 드는 빛줄기
    var shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.3, 14, 20, 1, true), AR.rayMaterial(0x9fc4ff, { face: 1.6, opacity: 0.2, fadeLo: 0.25, fadeHi: 0.3, streak: 14 }));
    shaft.position.set(2.4, 6.6, -2); shaft.rotation.z = 0.1; g.add(shaft);
    // 문 쪽 깊은 곳의 금빛
    var beacon = AR.sprite(AR.glowTex(), PAL.gold, 0.8, 6); beacon.position.set(0, 2.6, G + 0.5); g.add(beacon);
    return { group: g, runes: rf, lampMat: lm, crackMat: crackMat, shaft: shaft, beacon: beacon };
  }

  // ================================================================
  // ACT III — 봉인된 문
  // ================================================================
  function halfRing(ri, ro, depth, side, studs) {
    var s = new THREE.Shape(), H = PI / 2;
    if (side > 0) { s.moveTo(0, -ro); s.absarc(0, 0, ro, -H, H, false); if (ri > 0) { s.lineTo(0, ri); s.absarc(0, 0, ri, H, -H, true); } }
    else { s.moveTo(0, ro); s.absarc(0, 0, ro, H, 3 * H, false); if (ri > 0) { s.lineTo(0, -ri); s.absarc(0, 0, ri, 3 * H, H, true); } }
    s.closePath();
    var geo = AR.scaleUV(new THREE.ExtrudeGeometry(s, { depth: depth, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelOffset: -0.03, bevelSegments: 1, curveSegments: 22 }), 0.3, 0.3);
    if (!studs) return geo;
    var list = [geo], rm = (ri + ro) / 2;
    for (var k = 0; k < studs; k++) {
      var a = (side > 0 ? -H : H) + (k + 0.5) * PI / studs, bx = AR.boxGeo(0.34, 0.2, 0.12).toNonIndexed();
      bx.applyMatrix4(new THREE.Matrix4().compose(new V3(Math.cos(a) * rm, Math.sin(a) * rm, depth + 0.06), new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), a), new V3(1, 1, 1)));
      list.push(bx);
    }
    return THREE.BufferGeometryUtils.mergeBufferGeometries(list, false);
  }
  function halfPlane(side) {
    var g = new THREE.PlaneGeometry(1, 2); g.translate(side * 0.5, 0, 0);
    var uv = g.attributes.uv;
    for (var i = 0; i < uv.count; i++) uv.setX(i, side > 0 ? 0.5 + 0.5 * uv.getX(i) : 0.5 * uv.getX(i));
    return g;
  }
  function buildGate(E) {
    var g = new THREE.Group(), b = new AR.Builder(), G = W.GATE, SY = 2.6, FZ = G - 0.15;
    g.name = 'gate';
    [-1, 1].forEach(function (s) {
      b.block('wall', s * 3.3, s * 4, 0, 11, G - 1.2, G);
      b.block('plain', s * 3.3, s * 3.8, 0, 9.2, G, G + 0.3);
      b.block('gold', s * 3.5, s * 3.6, 0.3, 8.9, G + 0.3, G + 0.33);
    });
    b.block('wall', -3.3, 3.3, 8.7, 11, G - 1.2, G); b.block('plain', -3.8, 3.8, 8.7, 9.3, G, G + 0.3); b.block('gold', -3.5, 3.5, 9.0, 9.1, G + 0.3, G + 0.33);
    g.add(b.build(E.M, 'gate-frame'));

    var starMat = new THREE.MeshStandardMaterial({ color: 0xffd76a, metalness: 1, roughness: 0.32, envMap: E.env, emissive: PAL.gold, emissiveIntensity: 0.5 });
    var ov = {          // 문에 새겨진 기운의 길 (겹마다 따로 켜진다)
      web: AR.layerMaterial('web', PAL.blue, 0), squares: AR.layerMaterial('squares', PAL.blue, 0), outer: AR.layerMaterial('outer', PAL.blue, 0),
      insc: AR.layerMaterial('inscription', PAL.gold, 0), tri: AR.layerMaterial('triangles', PAL.blue2, 0), star: AR.layerMaterial('star', PAL.gold3, 0)
    };
    var OV = [['web', 3.2, 0.02], ['squares', 3.22, 0.025], ['outer', 2.33, 0.2], ['insc', 1.7, 0.28], ['tri', 1.1, 0.36], ['star', 0.58, 0.47]];
    var RINGS = [[1.72, 2.3, 0.16, -0.7, 0.8, 5], [1.14, 1.68, 0.24, 1.05, 0.4, 0], [0.6, 1.1, 0.32, -1.57, 0, 4], [0, 0.56, 0.4, 0, 0, 0]];
    var sides = [], rots = [];
    [-1, 1].forEach(function (s) {
      var sg = new THREE.Group(), sb = new AR.Builder();
      sb.block('plain', s > 0 ? 0 : -3.3, s > 0 ? 3.3 : 0, 0, 8.7, FZ - 0.7, FZ);
      sb.block('plain', s * 2.95, s * 3.3, 0, 8.7, FZ, FZ + 0.1); sb.block('plain', s * 0.02, s * 0.3, 5.4, 8.7, FZ, FZ + 0.1); sb.block('plain', s * 0.02, s * 3.3, 8.2, 8.7, FZ, FZ + 0.12);
      sb.block('plain', s * 0.02, s * 3.3, 0, 0.3, FZ, FZ + 0.14); sb.block('plain', s * 0.5, s * 2.8, 5.9, 7.9, FZ, FZ + 0.06);
      sb.block('gold', s * 0.6, s * 2.7, 6.0, 6.08, FZ + 0.06, FZ + 0.08); sb.block('gold', s * 0.6, s * 2.7, 7.72, 7.8, FZ + 0.06, FZ + 0.08);
      for (var k = 0; k < 5; k++) sb.add('gold', new THREE.OctahedronGeometry(0.09, 0), s * 3.12, 0.9 + k * 1.75, FZ + 0.12);
      sg.add(sb.build(E.M, 'slab'));
      RINGS.forEach(function (R, i) {
        var rg = new THREE.Group(); rg.position.set(0, SY, FZ); rg.rotation.z = R[3];
        rg.add(new THREE.Mesh(halfRing(R[0], R[1], R[2], s, R[5]), E.M.plain)); sg.add(rg);
        if (R[3]) rots.push({ g: rg, a0: R[3], t0: T.gateTurn + R[4] });
      });
      var sp = [new THREE.Vector2(0, 0.5), new THREE.Vector2(s * 0.1, 0.1), new THREE.Vector2(s * 0.5, 0), new THREE.Vector2(s * 0.1, -0.1), new THREE.Vector2(0, -0.5)];
      var star = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(sp), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.015, bevelOffset: -0.015, bevelSegments: 1 }), starMat);
      star.position.set(0, SY, FZ + 0.43); sg.add(star);
      var hp = halfPlane(s);
      OV.forEach(function (o) { var m = new THREE.Mesh(hp, ov[o[0]]); m.scale.set(o[1], o[1], 1); m.position.set(0, SY, FZ + o[2] + 0.03); m.renderOrder = 3; sg.add(m); });
      // 문 위쪽 판의 금빛 문자열
      var rf = new AR.RuneField(12, { base: 0.1, gain: 1.6 });
      for (k = 0; k < 6; k++) rf.add(new V3(s * (0.75 + k * 0.36), 6.9, FZ + 0.075), QPZ, 0.4, k * 11 + (s > 0 ? 3 : 40), T.gateStar + 1.4 + (s > 0 ? k : 5 - k) * 0.16 + (s > 0 ? 1 : 0), PAL.gold);
      sg.add(rf.finish()); sg.userData.runes = rf;
      g.add(sg); sides.push(sg);
    });
    // 문틈으로 쏟아지는 빛
    var rayMat = AR.rayMaterial(PAL.blue3, { plane: 1, opacity: 0, fadeLo: 0.04, fadeHi: 0.85, streak: 18 }), rays = new THREE.Group();
    [[0, 0.02, 0], [0.16, -0.1, 0.5], [-0.2, -0.05, -0.6], [0.05, 0.1, 1.2], [-0.08, -0.16, 1.57], [0.24, 0.04, -1.1], [-0.3, 0.07, 0.9]].forEach(function (d, i) {
      var geo = new THREE.PlaneGeometry(2.6, 17); geo.rotateX(PI / 2); geo.rotateZ(d[2]); geo.translate(0, 0, 8.5);
      var m = new THREE.Mesh(geo, rayMat), pv = new THREE.Group(); pv.position.set(0, 3 + i * 0.6, G - 0.6); pv.rotation.set(d[1], d[0], 0); pv.add(m); rays.add(pv);
    });
    g.add(rays);
    return { group: g, sides: sides, rots: rots, ov: ov, starMat: starMat, rays: rays, rayMat: rayMat };
  }

  // ================================================================
  // ACT IV~ — 천상의 성소 · 제단
  // ================================================================
  var SKY_FS = [
    'uniform float uI; uniform float uCosmic; uniform float uTime; varying vec3 vDir;',
    'float h3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }',
    'float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),',
    '             mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }',
    'float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }',
    'float stars(vec3 d, float sc, float th) { vec3 g = floor(d * sc), f = fract(d * sc) - 0.5; float r = h3(g);',
    '  return smoothstep(th, 1.0, r) * (0.6 + 0.4 * sin(uTime * (1.0 + r * 3.0) + r * 50.0)) * smoothstep(0.32, 0.0, length(f)); }',
    'void main() {',
    '  vec3 d = normalize(vDir); float up = smoothstep(-0.15, 0.5, d.y);',
    '  float st = stars(d, 70.0, 0.985) * 1.5 + stars(d, 150.0, 0.99) + uCosmic * (stars(d, 46.0, 0.955) * 2.0 + stars(d, 210.0, 0.965) * 1.2);',
    '  float n = fbm(d * 2.4 + vec3(0.0, uTime * 0.012, 0.0)), n2 = fbm(d * 4.6 + 7.0);',
    '  vec3 neb = mix(vec3(0.015, 0.04, 0.1), vec3(0.2, 0.45, 0.95), smoothstep(0.42, 0.78, n)) + vec3(1.0, 0.78, 0.32) * smoothstep(0.58, 0.85, n2) * 0.4;',
    '  vec3 col = vec3(0.004, 0.007, 0.016) * up + st * vec3(0.78, 0.9, 1.0) * up + neb * uCosmic * up * (0.3 + 0.7 * n);',
    '  col += uCosmic * smoothstep(0.7, 1.0, d.y) * vec3(0.45, 0.68, 1.0) * (0.25 + 0.6 * n);',
    '  gl_FragColor = vec4(col * uI, 1.0);',
    '}'].join('\n');
  function buildSky() {
    var u = { uI: { value: 1 }, uCosmic: { value: 0 }, uTime: { value: 0 } };
    var m = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: SKY_FS }));
    m.frustumCulled = false; m.renderOrder = -10;
    return { mesh: m, u: u };
  }

  function buildSanctuary(E) {
    var g = new THREE.Group(), b = new AR.Builder(), r = AR.rng(303), i, k, G = W.GATE, R = W.RAD, DY = W.DAIS;
    g.name = 'sanctuary';
    var lampList = [], rf = new AR.RuneField(2200, { base: 0.06, gain: 1.7 }), n = 0;
    // 문 안쪽 벽 (원통 벽에서 문 자리만 비운다) · 층계참
    b.uv = 0.125;
    b.block('wall', -5.2, 5.2, 8.7, 66, G - 2.6, G - 1.2); b.block('wall', -5.2, -3.3, -46, 8.7, G - 2.6, G - 1.2); b.block('wall', 3.3, 5.2, -46, 8.7, G - 2.6, G - 1.2);
    b.uv = 0.25;
    b.block('floor', -7, 7, -1.6, 0, G - 5.6, G - 1.2); b.block('plain', -6, 6, -46, -1.6, G - 5, G - 1.2);
    [-1, 1].forEach(function (s) {
      b.block('plain', s * 6.6, s * 7, 0, 0.7, G - 5.6, G - 2.6); b.block('plain', s * 2.9, s * 7, 0, 0.7, G - 5.6, G - 5.2);
      b.block('plain', s * 5.2, s * 6.2, 0, 3.4, G - 3.6, G - 2.6); lampList.push([s * 5.7, 3.9, G - 3.1]);
    });
    // 제단으로 가는 다리
    var Z0 = G - 5.6, Z1 = CZ + 10 - 0.3;
    b.block('floor', -2.6, 2.6, -1.3, 0, Z1, Z0);
    b.block('plain', -2.9, 2.9, -1.9, -1.3, Z1, Z0);
    [-27.5, -36, -44.5].forEach(function (z) { b.block('plain', -1.7, 1.7, -46, -1.9, z - 1.3, z + 1.3); b.block('plain', -2.4, 2.4, -3.2, -1.9, z - 1.8, z + 1.8); });
    for (var z = Z0 - 1.2; z > Z1 + 0.5; z -= 3) {
      [-1, 1].forEach(function (s) {
        var gone = (s > 0 && z < -30 && z > -37) || (s < 0 && z < -40 && z > -44);         // 난간이 무너진 곳
        b.box('plain', 0.5, gone ? 0.4 : 1.15, 0.5, s * 2.6, gone ? 0.2 : 0.575, z);
        if (!gone) { lampList.push([s * 2.6, 1.42, z]); b.block('plain', s * 2.48, s * 2.72, 0, 0.52, z - 2.75, z - 0.25); }
      });
    }
    // 다리 바닥의 각인 — 발밑에서 켜진다
    for (z = Z0 - 0.4; z > Z1; z -= 0.5) {
      var at = cam.tAt(z + 6);
      rf.add(new V3(-0.95, 0.014, z), QUP, 0.36, n++, at, PAL.blue); rf.add(new V3(0.95, 0.014, z), QUP, 0.36, n++, at + 0.06, PAL.blue);
      if (Math.round((Z0 - z) * 2) % 6 === 0) rf.add(new V3(0, 0.014, z), QUP, 0.95, n++, at + 0.1, PAL.gold);
      if (Math.round((Z0 - z) * 2) % 6 === 3) { rf.add(new V3(-1.9, 0.014, z), QUP, 0.3, n++, at + 0.2, PAL.blue2); rf.add(new V3(1.9, 0.014, z), QUP, 0.3, n++, at + 0.2, PAL.blue2); }
    }
    for (var x = -6; x <= 6; x += 0.75) rf.add(new V3(x, 0.014, G - 2.2), QUP, 0.42, n++, T.sanct + 0.6 + Math.abs(x) * 0.12, Math.abs(x) < 0.1 ? PAL.gold : PAL.blue);

    // 제단 (세 단) + 깊은 곳까지 내려가는 밑기둥
    [[10, 0.4], [8, 0.8], [6, 1.2]].forEach(function (d) {
      b.add('floor', AR.cylGeo(d[0], d[0], 0.4, 56), 0, d[1] - 0.2, CZ);
      b.add('gold', new THREE.TorusGeometry(d[0] - 0.02, 0.06, 5, 72), 0, d[1], CZ, PI / 2);
    });
    b.add('plain', AR.cylGeo(9.6, 6.8, 46, 28), 0, -23, CZ);
    b.add('gold', new THREE.TorusGeometry(1.35, 0.1, 6, 40), 0, DY + 0.04, CZ, PI / 2);
    for (k = 0; k < 3; k++) for (i = 0; i < (k ? 40 : 56); i++) {                             // 단마다 둘레를 도는 룬
      var rr = [9, 7, 4.9][k], a = i / (k ? 40 : 56) * TAU, da = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));     // a = 0 이 플레이어 쪽(+Z)
      rf.add(new V3(Math.sin(a) * rr, [0.414, 0.814, 1.214][k], CZ + Math.cos(a) * rr), new THREE.Quaternion().setFromEuler(new THREE.Euler(-PI / 2, 0, -a + PI, 'YXZ')),
        [0.6, 0.5, 0.42][k], n++, cam.tAt(CZ + rr + 6) + da * 0.5, (i % 4 === 0) ? PAL.gold : PAL.blue);
    }
    // 네 개의 오벨리스크 + 작은 표석
    var crystals = [];
    for (k = 0; k < 4; k++) {
      a = PI / 4 + k * PI / 2; var ox = Math.sin(a) * 7, oz = CZ + Math.cos(a) * 7;
      b.add('plain', AR.cylGeo(0.36, 0.64, 5.6, 4), ox, 0.8 + 2.8, oz, 0, a + PI / 4);
      b.add('gold', new THREE.ConeGeometry(0.36, 0.7, 4), ox, 0.8 + 5.95, oz, 0, a + PI / 4);
      b.box('plain', 1.5, 0.3, 1.5, ox, 0.95, oz, a);
      crystals.push([ox, 0.8 + 7.2, oz]);
      var order = [1, 0, 3, 2][k];                                                           // 켜지는 순서: 앞의 둘 → 뒤의 둘
      for (var j = 0; j < 8; j++) rf.add(new V3(ox - Math.sin(a) * 0.5, 1.6 + j * 0.56, oz - Math.cos(a) * 0.5), AR.QY(a + PI), 0.34 - j * 0.012, n++, T.ritual + 2.2 + order * 1.5 + j * 0.12, j % 3 ? PAL.blue : PAL.gold);
    }
    for (k = 0; k < 8; k++) {
      a = k * PI / 4 + PI / 8; if (Math.abs(Math.sin(a)) < 0.4 && Math.cos(a) > 0) continue;
      b.box('plain', 0.5, 1.3, 0.5, Math.sin(a) * 9.2, 0.4 + 0.65, CZ + Math.cos(a) * 9.2, a); lampList.push([Math.sin(a) * 9.2, 1.95, CZ + Math.cos(a) * 9.2]);
    }
    // 끊어진 다리들 (좌 · 우 · 뒤)
    [[1, 0], [-1, 0], [0, -1]].forEach(function (d) {
      var ang = Math.atan2(d[0], d[1]);
      b.origin(0, 0, CZ, ang);
      b.block('floor', -2, 2, -1.2, 0, 9.7, 18); b.block('plain', -2.3, 2.3, -1.8, -1.2, 9.7, 17.2);
      b.box('floor', 2.6, 1.1, 2.2, 0.5, -0.8, 19.2, 0.3, 0.15, 0.1);
      b.block('floor', -2, 2, -1.2, 0, 30, R + 0.5); b.box('floor', 3, 1.1, 2, -0.4, -0.75, 29.2, -0.2, -0.1, 0.12);
      b.block('plain', -1.6, 1.6, -46, -1.8, 12, 14.6);
      b.origin();
    });
    b.add('floor', AR.cylGeo(6, 6, 1.2, 28), 0, -0.6, CZ - 24); b.add('plain', AR.cylGeo(5.2, 3.6, 45, 16), 0, -23.6, CZ - 24);     // 대마법진 아래의 먼 단

    // 둥근 벽의 회랑 층 (돌림띠 + 기둥 열 + 등불)
    var TIERS = [10, 23, 36, 49], colList = [];
    TIERS.forEach(function (y, ti) {
      function band(y0, y1, rin) { return AR.scaleUV(new THREE.LatheGeometry([new THREE.Vector2(rin, y0), new THREE.Vector2(R + 0.3, y0), new THREE.Vector2(R + 0.3, y1), new THREE.Vector2(rin, y1), new THREE.Vector2(rin, y0)], 72), 60, 1); }
      b.add('plain', band(y, y + 0.9, R - 1.9)); b.add('plain', band(y + 8.2, y + 9.2, R - 1.5));
      for (i = 0; i < 64; i++) {
        a = (i + 0.5) / 64 * TAU; colList.push([Math.sin(a) * (R - 1.1), y + 0.9 + 3.65, CZ + Math.cos(a) * (R - 1.1)]);
        if (i % 4 === ti % 4) lampList.push([Math.sin(a + TAU / 128) * (R - 0.5), y + 3, CZ + Math.cos(a + TAU / 128) * (R - 0.5)]);
      }
    });
    b.add('plain', AR.scaleUV(new THREE.LatheGeometry([new THREE.Vector2(R - 3.4, 62), new THREE.Vector2(R + 0.3, 62), new THREE.Vector2(R + 0.3, 64.5), new THREE.Vector2(R - 3.4, 64.5), new THREE.Vector2(R - 3.4, 62)], 72), 60, 1));
    for (k = 0; k < 8; k++) {            // 부서진 궁륭의 갈빗대 (하늘이 열려 있다)
      a = k * PI / 4 + 0.2; var len = [16, 9, 21, 12, 18, 7, 14, 20][k];
      b.origin(0, 63, CZ, a);
      b.box('plain', 1.6, 1.3, len, 0, len * 0.29, R - 1 - len * 0.45, 0, 0.62, 0);
      b.origin();
    }
    b.add('dark', AR.cylGeo(R, R, 1, 48), 0, -46, CZ);
    // 거대한 기둥 여덟 (두 개는 부러졌다) — 띠마다 룬
    var PR = 26, pillars = [];
    for (k = 0; k < 8; k++) {
      a = (k + 0.5) * PI / 4; var px = Math.sin(a) * PR, pz = CZ + Math.cos(a) * PR, topY = k === 2 ? 30 : (k === 5 ? 21 : 64.5);
      b.add('plain', AR.cylGeo(2.5, 2.75, topY + 46, 16), px, (topY - 46) / 2, pz);
      b.add('plain', AR.cylGeo(3.7, 3.9, 2.4, 8), px, -1.2, pz);
      [0.6, 17, 34, 51].forEach(function (cy) {
        if (cy > topY - 2) return;
        b.add('plain', AR.cylGeo(3.1, 3.1, 1.7, 16), px, cy + 0.85, pz); b.add('gold', new THREE.TorusGeometry(3.14, 0.09, 5, 32), px, cy + 1.7, pz, PI / 2);
        for (i = 0; i < 14; i++) { var ra = i / 14 * TAU; rf.add(new V3(px + Math.sin(ra) * 3.13, cy + 0.85, pz + Math.cos(ra) * 3.13), AR.QY(ra), 0.9, n++, T.awaken + 0.25 + cy * 0.03 + k * 0.05, i % 3 ? PAL.blue : PAL.gold); }
      });
      if (topY < 60) {
        b.add('plain', AR.cylGeo(2.5, 2.5, 7, 16), px + 0.8, topY + 9, pz - 0.6, 0.24, 0, 0.18);       // 떠 있는 토막
        b.add('plain', AR.cylGeo(2.5, 2.5, 4, 16), px - 0.6, topY + 19, pz + 0.4, -0.12, 0, -0.3);
      }
      pillars.push([px, pz, topY]);
    }
    // 원통 벽 (문 자리를 비운다)
    var wallGeo = AR.scaleUV(new THREE.CylinderGeometry(R, R, 112, 72, 1, true, 0.13, TAU - 0.26), 34, 14);
    var wall = new THREE.Mesh(wallGeo, E.M.wallIn); wall.position.set(0, 10, CZ); g.add(wall);
    g.add(b.build(E.M, 'sanctuary-static'));
    var cols = new THREE.InstancedMesh(AR.cylGeo(0.46, 0.5, 7.3, 8), E.M.plain, colList.length), mx = new THREE.Matrix4();
    colList.forEach(function (p, ci) { mx.makeTranslation(p[0], p[1], p[2]); cols.setMatrixAt(ci, mx); });
    cols.frustumCulled = false; g.add(cols);
    g.add(rf.finish());
    var lm = lampMat(); g.add(lamps(lampList, lm, 0.17));

    // 오벨리스크 위의 결정
    var cryMat = new THREE.MeshStandardMaterial({ color: 0x9fd4ff, metalness: 0.1, roughness: 0.12, envMap: E.env, emissive: PAL.blue, emissiveIntensity: 0.3, flatShading: true });
    var cry = crystals.map(function (p) { var m = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), cryMat); m.scale.y = 1.7; m.position.set(p[0], p[1], p[2]); m.userData.y = p[1]; g.add(m); return m; });

    // 공중에 매달린 돌 단들
    var plats = [];
    [[-14, 9, -40, 4], [13, 14, -46, 3.4], [-21, 22, -62, 5.5], [18, 27, -71, 4.6], [-9, 34, -79, 3.8], [9, 41, -50, 3.2], [23, 12, -57, 3], [-24, 38, -45, 4.2]].forEach(function (p, pi) {
      var pb = new AR.Builder(), rad = p[3];
      pb.add('floor', AR.cylGeo(rad, rad * 0.94, 0.9, 10), 0, 0, 0);
      pb.add('dark', AR.scaleUV(new THREE.ConeGeometry(rad * 0.92, rad * 1.3, 8), 4, 2), 0, -0.45 - rad * 0.65, 0, PI);
      if (pi % 2) { pb.add('plain', AR.cylGeo(0.5, 0.5, 3 + pi * 0.4, 10), rad * 0.4, 2 + pi * 0.2, 0); pb.box('plain', 1.3, 0.4, 1.3, rad * 0.4, 0.65, 0); }
      else { pb.box('plain', 0.6, 3.6, 0.6, -rad * 0.45, 2.2, 0); pb.box('plain', 0.6, 2.2, 0.6, rad * 0.45, 1.5, 0); pb.box('plain', rad * 0.9, 0.6, 0.7, -rad * 0.2, 4.2, 0, 0, 0, 0.2); }
      [-1, 1].forEach(function (s) { pb.box('dark', 0.09, 70, 0.09, s * rad * 0.7, 35.4, 0); });         // 위로 뻗은 사슬
      var pg = pb.build(E.M, 'platform'); pg.position.set(p[0], p[1], p[2]); pg.rotation.y = pi * 1.1; pg.userData = { y: p[1], ph: pi * 1.7 };
      g.add(pg); plats.push(pg);
    });

    // 떠오르는 돌 (의식이 시작되면 제단 주변의 잔돌이 뜬다) + 끊어진 다리의 파편
    var SN = Math.floor(70 * AR.q.detail) + 14, stones = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), E.M.dark, SN), sd = [];
    for (i = 0; i < SN; i++) {
      if (i < 14) { var side = [[1, 0], [-1, 0], [0, -1]][i % 3], dist = 20 + r() * 9; sd.push({ x: side[0] * dist + (r() - 0.5) * 3, y: -1.5 + r() * 3, z: CZ + side[1] * dist + (r() - 0.5) * 3, s: 0.35 + r() * 0.8, rise: 0, d: 0, ph: r() * 6 }); }
      else { a = r() * TAU; var sr = 2.5 + r() * 8.5; sd.push({ x: Math.sin(a) * sr, y: (sr > 8 ? 0.4 : (sr > 6 ? 0.8 : 1.2)) - 0.12, z: CZ + Math.cos(a) * sr, s: 0.05 + r() * 0.16, rise: 0.5 + r() * 4.2, d: r() * 6, ph: r() * 6 }); }
    }
    stones.frustumCulled = false; g.add(stones);

    // 마법진들: 검 뒤의 대마법진 · 더 먼 진 · 머리 위의 광륜 · 제단 바닥의 진
    var c1 = new AR.MagicCircle({ radius: 12, layers: AR.CIRCLE_GRAND, symbols: 12 }); c1.group.position.set(0, 15, CZ - 18);
    var c2 = new AR.MagicCircle({ radius: 21, layers: AR.CIRCLE_HALO, symbols: 16, depth: 0.6 }); c2.group.position.set(0, 21, CZ - 33);
    var c3 = new AR.MagicCircle({ radius: 15, layers: AR.CIRCLE_HALO, depth: 0.5 }); c3.group.position.set(0, 46, CZ); c3.group.rotation.x = PI / 2;
    var c4 = new AR.MagicCircle({ radius: 5.7, layers: AR.CIRCLE_FLOOR }); c4.group.position.set(0, DY + 0.02, CZ); c4.group.rotation.x = -PI / 2;
    var c5 = new AR.MagicCircle({ radius: 30, layers: [AR.CIRCLE_HALO[0], AR.CIRCLE_HALO[2]], depth: 0 }); c5.group.position.set(0, -45.4, CZ); c5.group.rotation.x = -PI / 2;       // 심연 바닥
    [c1, c2, c3, c4, c5].forEach(function (c) { g.add(c.group); });

    // 하늘에서 제단으로 내리는 빛기둥 · 기둥이 뿜는 빛줄기
    var beamMat = AR.rayMaterial(PAL.blue3, { face: 2.2, opacity: 0.05, fadeLo: 0.35, fadeHi: 0.25, streak: 22 });
    [[1.2, 3.6], [2.6, 7.5], [4.5, 11.5]].forEach(function (d) { var m = new THREE.Mesh(new THREE.CylinderGeometry(d[0], d[1], 66, 28, 1, true), beamMat); m.position.set(0, 34, CZ); g.add(m); });
    var streamMat = AR.rayMaterial(PAL.blue2, { face: 1.2, opacity: 0, fadeLo: 0.02, fadeHi: 0.35, streak: 40 });
    pillars.forEach(function (p) { var h = p[2] + 46 + 30, m = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, h, 18, 1, true), streamMat); m.position.set(p[0], -46 + h / 2, p[1]); g.add(m); });

    // 열린 하늘에 떠 있는 먼 구조물들
    var far = new THREE.Group(), fb = new AR.Builder(), farLamps = [];
    for (i = 0; i < 11; i++) {
      a = r() * TAU; var fr = 22 + r() * 80, fy = 110 + r() * 110, fs = 5 + r() * 10, fx = Math.sin(a) * fr, fz = Math.cos(a) * fr;
      fb.add('dark', new THREE.OctahedronGeometry(1, 0), fx, fy, fz, r(), r() * 3, r() * 0.4, fs * 0.5, fs * 1.6, fs * 0.5);
      fb.add('dark', new THREE.TorusGeometry(fs * 0.95, fs * 0.05, 5, 28), fx, fy, fz, PI / 2 + (r() - 0.5), 0, r());
      if (i % 3 === 0) fb.box('dark', fs * 2.4, fs * 0.2, fs * 0.8, fx + fs, fy - fs * 1.2, fz, r() * 3);
      farLamps.push([fx, fy + fs * 1.6, fz], [fx, fy - fs * 1.6, fz]);
    }
    far.add(fb.build(E.M, 'far')); var flm = new THREE.MeshBasicMaterial({ color: new THREE.Color(PAL.blue).multiplyScalar(2), fog: false }); far.add(lamps(farLamps, flm, 0.9));
    far.position.set(0, 0, CZ); g.add(far);

    return { group: g, runes: rf, lampMat: lm, cryMat: cry.length ? cryMat : null, cry: cry, plats: plats, stones: stones, sd: sd, circles: [c1, c2, c3, c4, c5],
      beamMat: beamMat, streamMat: streamMat, far: far, farLampMat: flm };
  }

  // ================================================================
  AR.Environment = function (env) {
    this.env = env; this.M = materials(env);
    this.group = new THREE.Group();
    this.sky = buildSky(); this.group.add(this.sky.mesh);
    this.ext = buildExterior(this); this.cor = buildCorridor(this); this.gate = buildGate(this); this.san = buildSanctuary(this);
    this.group.add(this.ext.group, this.cor.group, this.gate.group, this.san.group);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new V3(); this._s = new V3();
  };
  // S = { t, ct(마법진 시간), pt(입자 · 부유 시간), camera }
  AR.Environment.prototype.update = function (S) {
    var t = S.t, ct = S.ct, pt = S.pt, ext = this.ext, cor = this.cor, gate = this.gate, san = this.san, i;
    var aw = ss(T.awaken, T.awaken + 1.6, t), awFlash = t > T.awaken ? Math.exp(-(t - T.awaken) * 0.9) : 0, fin = ss(T.final, T.flash, t);
    // 구역 표시 (보이지 않는 곳은 그리지 않는다)
    ext.group.visible = t < 14.5; cor.group.visible = t < 37; gate.group.visible = t > 9 && t < 40; san.group.visible = t > T.gateOpen - 0.5;
    this.sky.mesh.position.copy(S.camera.position);
    this.sky.u.uTime.value = pt; this.sky.u.uCosmic.value = ss(T.awaken + 0.3, T.awaken + 3.4, t); this.sky.u.uI.value = 1 + 0.6 * aw;

    // 입구
    if (ext.group.visible) { ext.runes.uniforms.uTime.value = t; ext.emblem.set(1, 0.16 + 0.1 * ss(5, 9, t), t); }
    // 회랑
    if (cor.group.visible) {
      cor.runes.uniforms.uTime.value = t;
      cor.lampMat.color.set(AR.PAL.blue).multiplyScalar(0.5 + 1.3 * ss(10, 15, t) + 0.3 * Math.sin(t * 1.3));
      cor.crackMat.opacity = 0.12 + 0.3 * ss(10, 16, t) + 0.06 * Math.sin(t * 2.1);
      cor.shaft.material.uniforms.uTime.value = t;
      cor.beacon.material.opacity = 0.85 * (1 - ss(17, 21.5, t)); cor.beacon.scale.setScalar(6 + 0.5 * Math.sin(t * 1.1));
    }
    // 봉인된 문
    if (gate.group.visible) {
      var ov = gate.ov, sA = ss(T.gateStar, T.gateStar + 0.7, t), open = ss(T.gateOpen, T.gateOpen + 4.6, t), live = 1 + 0.35 * Math.sin(t * 3.1) * sA;
      gate.starMat.emissiveIntensity = 0.3 * (1 - ss(17, 21.5, t)) + 0.03 + 1.6 * sA;
      ov.star.uniforms.uOpacity.value = 1.5 * sA * live;
      ov.tri.uniforms.uOpacity.value = 0.8 * live; ov.tri.uniforms.uRevealR.value = ss(T.gateStar + 0.4, T.gateStar + 1.1, t);
      ov.insc.uniforms.uOpacity.value = 1.0 * live; ov.insc.uniforms.uReveal.value = ss(T.gateStar + 0.9, T.gateStar + 2.3, t);          // 금빛 문자가 하나씩
      ov.outer.uniforms.uOpacity.value = 0.8 * live; ov.outer.uniforms.uRevealR.value = ss(T.gateStar + 1.2, T.gateStar + 1.9, t);
      ov.web.uniforms.uOpacity.value = 0.3 * live; ov.web.uniforms.uRevealR.value = ss(T.gateStar + 1.6, T.gateStar + 2.5, t);
      ov.squares.uniforms.uOpacity.value = 0.6 * live; ov.squares.uniforms.uRevealR.value = ss(T.gateStar + 1.7, T.gateStar + 2.6, t);
      for (i = 0; i < gate.rots.length; i++) { var ro = gate.rots[i], e = ss(ro.t0, ro.t0 + 0.85, t); gate.rots[i].g.rotation.z = ro.a0 * (1 - e) + 0.012 * Math.sin(e * PI) * Math.sin(t * 40); }
      gate.sides[0].position.x = -3.15 * open; gate.sides[1].position.x = 3.15 * open;
      gate.sides[0].position.z = gate.sides[1].position.z = -0.1 * ss(T.gateOpen - 0.5, T.gateOpen, t);
      gate.sides.forEach(function (sg) { sg.userData.runes.uniforms.uTime.value = t; });
      gate.rayMat.uniforms.uOpacity.value = 0.16 * AR.pulse(T.gateOpen + 0.2, T.gateOpen + 2.4, T.sanct + 1.5, T.sanct + 5, t); gate.rayMat.uniforms.uTime.value = t;
      gate.rays.scale.x = 0.15 + 0.85 * open;
    }
    // 성소
    if (san.group.visible) {
      var rit = ss(T.ritual, T.ritual + 10, t), pulse = 0.5 + 0.5 * Math.sin(ct * 1.6);
      san.runes.uniforms.uTime.value = t; san.runes.uniforms.uAll.value = 0.3 * aw + 0.7 * awFlash;
      san.lampMat.color.set(AR.PAL.blue).multiplyScalar(0.9 + 0.5 * rit + 0.9 * aw + 0.9 * awFlash);
      san.farLampMat.color.set(AR.PAL.blue).multiplyScalar(1.2 + 3 * aw);
      san.far.rotation.y = ct * 0.006;
      san.cryMat.emissiveIntensity = 0.25 + 1.6 * ss(T.ritual + 2, T.ritual + 9, t) + 2.5 * aw;
      for (i = 0; i < san.cry.length; i++) { var c = san.cry[i]; c.rotation.y = ct * 0.6 + i; c.position.y = c.userData.y + 0.16 * Math.sin(ct * 0.9 + i * 1.7); }
      for (i = 0; i < san.plats.length; i++) { var p = san.plats[i]; p.position.y = p.userData.y + 0.5 * Math.sin(pt * 0.22 + p.userData.ph); }
      // 마법진: 성소에 들어서면 희미하게 돌고 있고, 의식이 시작되면 겹겹이 차례로 켜진다
      var cs = san.circles;
      cs[0].set(lerp(0.42, 1, ss(T.ritual + 2, T.ritual + 9.5, t)), 0.4 + 0.3 * rit + 0.4 * aw + 0.45 * awFlash + 0.12 * fin, ct);
      cs[1].set(lerp(0.34, 1, ss(T.ritual + 4, T.ritual + 11, t)), 0.25 + 0.25 * rit + 0.3 * aw + 0.3 * awFlash, ct * 0.8);
      cs[2].set(ss(T.ritual + 5, T.ritual + 11.5, t), 0.5 * rit + 0.35 * aw + 0.3 * awFlash, ct * 0.9);
      cs[3].set(ss(T.ritual + 0.8, T.ritual + 8, t), (0.6 + 0.12 * pulse) * rit + 0.4 * aw + 0.5 * awFlash, ct);
      cs[4].set(1, 0.25 + 0.4 * aw, ct * 0.5);
      san.beamMat.uniforms.uOpacity.value = 0.03 + 0.025 * rit + 0.035 * aw + 0.04 * awFlash + 0.015 * fin; san.beamMat.uniforms.uTime.value = pt;
      san.streamMat.uniforms.uOpacity.value = 0.15 * aw + 0.14 * awFlash; san.streamMat.uniforms.uReveal.value = ss(T.awaken + 0.15, T.awaken + 2.2, t); san.streamMat.uniforms.uTime.value = pt * 3;
      // 떠오르는 돌
      var m = this._m, q = this._q, e2 = this._e, pp = this._p, sc = this._s;
      for (i = 0; i < san.sd.length; i++) {
        var d = san.sd[i], up = d.rise * ss(T.ritual + 1 + d.d, T.ritual + 5 + d.d, t);
        e2.set(pt * 0.2 + d.ph, pt * 0.31 + d.ph * 2, d.ph); q.setFromEuler(e2);
        pp.set(d.x, d.y + up + (d.rise ? ss(0.01, 0.6, up) : 1) * 0.12 * Math.sin(pt * 0.8 + d.ph), d.z); sc.set(d.s, d.s * 0.75, d.s * 0.9);
        m.compose(pp, q, sc); san.stones.setMatrixAt(i, m);
      }
      san.stones.instanceMatrix.needsUpdate = true;
    }
  };
})(window);
