/*
 * sv-architecture.js — 고대 고딕 건축 (order 30)
 *
 *   성채 (LAYOUT.citadel)  협곡(ravines[1])이 가르는 두 날개 + 뒤쪽 대성당. 175m 의 교차탑 첨탑, 장미창, 버팀벽,
 *                          탑 사이의 거대한 사슬, 청동 첨두. 창은 안쪽에서 타오른다 (revealFar).
 *   무너지는 탑 (LAYOUT.collapseTower)  9.85초 중간 높이에서 달아오른 균열 → 협곡 쪽(화면 왼쪽)으로 기울다가
 *                          11.0초 아랫부분이 조각나고, 종탑+첨탑 덩어리는 통째로 넘어간다. 먼지·불티·점광원 하나.
 *   부서진 다리             ravines[1] 를 가로지르는 석교. 가운데 경간이 무너져 사슬이 매달려 있다.
 *   오른쪽 중경 폐허        쓰러진 거상, 부서진 아케이드, 기둥들, 랜싯 창이 뚫린 벽 (40~90m)
 *   왼쪽 먼 성문 폐허       7~12초 동안 부서진 탑 꼭대기에서 돌덩이가 하나씩 떨어진다. 성채 오른쪽 날개의 부서진 탑도 같다.
 *
 * 정적 기하는 재질별로 합쳐 그린다 (돌 · 청동 · 창). 움직임은 모두 t 의 순수 함수 (탐색 가능).
 */
(function () {
  'use strict';
  var SV = window.Sovereign;
  if (!SV || !SV.register) return;

  SV.register('architecture', {
    order: 30,
    build: function (ctx) {
      var THREE = ctx.THREE, lib = ctx.lib, L = ctx.layout, T = ctx.times, scene = ctx.scene;
      var PI = Math.PI, V3 = THREE.Vector3, M4 = THREE.Matrix4, Q4 = THREE.Quaternion;
      var AY = new V3(0, 1, 0), ONE = new V3(1, 1, 1);
      var ss = lib.ss, clamp = lib.clamp, n1 = lib.noise1;
      var _e = new THREE.Euler(0, 0, 0, 'YXZ'), _q = new Q4(), _m = new M4(), _nm = new THREE.Matrix3(), _v = new V3();

      // ==================================================================
      // 1. 기하 도우미 — 틀(template)을 행렬로 찍어 큰 배열 하나에 모은다
      // ==================================================================
      function M(x, y, z, sx, sy, sz, ry, rx, rz) {
        _e.set(rx || 0, ry || 0, rz || 0, 'YXZ');
        return new M4().compose(new V3(x, y, z), _q.setFromEuler(_e), new V3(sx, sy, sz));
      }
      function frame(x, y, z, ry) { return new M4().compose(new V3(x, y, z), new Q4().setFromAxisAngle(AY, ry), ONE); }
      function tplOf(geo, flat) {
        var g = geo.index ? geo.toNonIndexed() : geo;
        if (flat) g.computeVertexNormals();
        var n = g.attributes.position.count;
        return { p: g.attributes.position.array, n: g.attributes.normal.array, u: g.attributes.uv ? g.attributes.uv.array : new Float32Array(n * 2) };
      }
      function Bld() { this.p = []; this.n = []; this.u = []; this.F = new M4(); }
      Bld.prototype.emit = function (tp, m) {
        _m.multiplyMatrices(this.F, m); _nm.getNormalMatrix(_m);
        var e = _m.elements, q = _nm.elements, P = tp.p, N = tp.n, U = tp.u, p = this.p, n = this.n, u = this.u;
        for (var i = 0, j = 0; i < P.length; i += 3, j += 2) {
          var x = P[i], y = P[i + 1], z = P[i + 2];
          p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
          var a = N[i], b = N[i + 1], c = N[i + 2];
          var nx = q[0] * a + q[3] * b + q[6] * c, ny = q[1] * a + q[4] * b + q[7] * c, nz = q[2] * a + q[5] * b + q[8] * c;
          var l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
          n.push(nx / l, ny / l, nz / l); u.push(U[j], U[j + 1]);
        }
      };
      Bld.prototype.geo = function () {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
        g.computeBoundingSphere();
        return g;
      };
      Bld.prototype.tpl = function () { return { p: new Float32Array(this.p), n: new Float32Array(this.n), u: new Float32Array(this.u) }; };

      // 창 (발광 사각형): aInfo = (seed, 종류, 높이/반폭, 세기)  종류 0 랜싯, 1 장미창, 2 문·수문, 3 작은 틈창
      function WBld() { this.p = []; this.u = []; this.i = []; this.F = new M4(); }
      WBld.prototype.add = function (m, w, h, type, seed, gain) {
        _m.multiplyMatrices(this.F, m);
        var e = _m.elements, C = [[-w / 2, 0, 0, 0], [w / 2, 0, 1, 0], [w / 2, h, 1, 1], [-w / 2, 0, 0, 0], [w / 2, h, 1, 1], [-w / 2, h, 0, 1]];
        for (var k = 0; k < 6; k++) {
          var x = C[k][0], y = C[k][1];
          this.p.push(e[0] * x + e[4] * y + e[12], e[1] * x + e[5] * y + e[13], e[2] * x + e[6] * y + e[14]);
          this.u.push(C[k][2], C[k][3]);
          this.i.push(seed, type, 2 * h / w, gain);
        }
      };
      WBld.prototype.geo = function () {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
        g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.i, 4));
        g.computeBoundingSphere();
        return g;
      };

      // 뾰족 아치 곡선: (-a, s) → 꼭짓점 → (a, s). 반지름 k·a
      function archPts(a, s, k, n) {
        var cx = (k - 1) * a, R = k * a, ph = Math.acos(-cx / R), pts = [], i;
        for (i = 0; i <= n; i++) { var an = PI + (ph - PI) * i / n; pts.push([cx + R * Math.cos(an), s + R * Math.sin(an)]); }
        for (i = n - 1; i >= 0; i--) pts.push([-pts[i][0], pts[i][1]]);
        return pts;
      }
      function extrudeTpl(pts) {
        var sh = new THREE.Shape();
        sh.moveTo(pts[0][0], pts[0][1]);
        for (var i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
        var g = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false, curveSegments: 1 });
        g.translate(0, 0, -0.5);
        return g;
      }

      // ---- 틀 ----
      var G = {};
      G.box = tplOf(new THREE.BoxGeometry(1, 1, 1), false);
      (function () {
        var g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1, true); g.rotateY(PI / 4); g.translate(0, 0.5, 0); G.pyr = tplOf(g, true);
        g = new THREE.ConeGeometry(1, 1, 8, 1, true); g.rotateY(PI / 8); g.translate(0, 0.5, 0); G.ocone = tplOf(g, true);
        g = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true); g.rotateY(PI / 8); g.translate(0, 0.5, 0); G.ocyl = tplOf(g, true);
        g = new THREE.CylinderGeometry(1, 1, 1, 18, 1, true); g.translate(0, 0.5, 0); G.cyl = tplOf(g, false);
        g = new THREE.ConeGeometry(1, 1, 18, 1, true); g.translate(0, 0.5, 0); G.cone = tplOf(g, false);
        g = new THREE.SphereGeometry(1, 18, 7, 0, PI * 2, 0, PI / 2); G.dome = tplOf(g, false);
        g = new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2 * 1.12, 1, 4, 1, true); g.rotateY(PI / 4); g.translate(0, 0.5, 0); G.frus = tplOf(g, true);
        var on = [[0, 0], [1.0, 0], [1.16, 0.28], [1.12, 0.6], [0.8, 0.98], [0.4, 1.3], [0.14, 1.62], [0.05, 1.9], [0, 2.0]].map(function (p) { return new THREE.Vector2(p[0], p[1]); });
        G.onion = tplOf(new THREE.LatheGeometry(on, 14), false);
        G.gable = tplOf(extrudeTpl([[-0.5, 0], [0.5, 0], [0, 1]]), false);
        // 벽 + 뾰족 아치 개구부 (바닥 0, 기둥머리 1.2, 꼭짓점 2.30, 윗면 2.65)
        var a = 0.78, ap = archPts(a, 1.2, 1.5, 7), pts = [[-1, 0], [-a, 0]].concat(ap, [[a, 0], [1, 0], [1, 2.65], [-1, 2.65]]);
        G.apanel = tplOf(extrudeTpl(pts), false);
        // 아치 띠 (U 자, 다리 1.5 + 아치 1.48)
        var o = archPts(1, 1.5, 1.6, 9), ii = archPts(0.84, 1.5, 1.6 / 0.84 * 0.92, 9).reverse();
        G.aband = tplOf(extrudeTpl([[-1, 0]].concat(o, [[1, 0], [0.84, 0]], ii, [[-0.84, 0]])), false);
        g = new THREE.TorusGeometry(1, 0.07, 5, 40); G.ring = tplOf(g, false);
        g = lib.displace(new THREE.IcosahedronGeometry(1, 1), function (v) { v.multiplyScalar(0.78 + 0.42 * lib.vnoise(v.x * 1.7 + 3.1, v.y * 1.7 + v.z * 1.3)); });
        G.rock = tplOf(g, true);
        G.rockGeo = g;
      })();

      function box(b, x, y, z, sx, sy, sz, ry) { b.emit(G.box, M(x, y + sy / 2, z, sx, sy, sz, ry || 0)); }
      function pyr(b, x, y, z, s, h, ry) { b.emit(G.pyr, M(x, y, z, s, h, s, ry || 0)); }
      function ocyl(b, x, y, z, r, h) { b.emit(G.ocyl, M(x, y, z, r, h, r)); }
      function ocone(b, x, y, z, r, h) { b.emit(G.ocone, M(x, y, z, r, h, r)); }
      function pin(b, x, y, z, s) { box(b, x, y, z, s, s * 2.4, s); pyr(b, x, y + s * 2.4, z, s * 1.18, s * 4.2); }
      function beam(b, ax, ay, az, bx, by, bz, t1, t2) {
        var d = new V3(bx - ax, by - ay, bz - az), len = d.length(); d.divideScalar(len);
        b.emit(G.box, new M4().compose(new V3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), new Q4().setFromUnitVectors(AY, d), new V3(t1, len, t2)));
      }
      function win(w8, x, y, z, ry, w, h, type, seed, gain) { w8.add(M(x, y, z, 1, 1, 1, ry), w, h, type, seed, gain); }

      // 두건을 쓴 날개 달린 석상 (높이 1, +z 를 본다)
      G.statue = (function () {
        var b = new Bld(), g;
        b.emit(G.box, M(0, 0.05, 0, 0.42, 0.1, 0.36));
        g = new THREE.CylinderGeometry(0.11, 0.2, 1, 6, 1, true); g.translate(0, 0.5, 0); var robe = tplOf(g, true);
        b.emit(robe, M(0, 0.1, 0, 1, 0.6, 1));
        b.emit(G.box, M(0, 0.7, 0, 0.34, 0.12, 0.2));
        g = new THREE.ConeGeometry(0.12, 0.34, 6, 1, false); g.translate(0, 0.17, 0); var hood = tplOf(g, true);
        b.emit(hood, M(0, 0.72, 0.02, 1, 1, 1, 0, 0.14));
        for (var s = -1; s <= 1; s += 2) {
          b.emit(G.box, M(s * 0.21, 0.66, -0.07, 0.045, 0.6, 0.24, 0, 0, -s * 0.4));
          b.emit(G.pyr, M(s * 0.34, 0.92, -0.07, 0.06, 0.34, 0.06, 0, 0, -s * 0.5));
        }
        b.emit(G.box, M(0.09, 0.45, 0.13, 0.025, 0.8, 0.025));                   // 칼
        return b.tpl();
      })();
      // 가고일 (+z 로 튀어나온다, 길이 1)
      G.garg = (function () {
        var b = new Bld();
        b.emit(G.box, M(0, 0, 0.32, 0.2, 0.18, 0.62));
        b.emit(G.pyr, M(0, 0, 0.6, 0.16, 0.36, 0.16, 0, PI / 2));
        for (var s = -1; s <= 1; s += 2) b.emit(G.box, M(s * 0.14, 0.15, 0.28, 0.03, 0.32, 0.34, 0, 0, -s * 0.6));
        return b.tpl();
      })();

      // ==================================================================
      // 2. 재질
      // ==================================================================
      var U_TIME = { value: 0 }, U_PULSE = { value: 0 }, U_RIMK = { value: 0 }, U_LAVA = { value: 0 };
      var V3pos = L.volcanoes.V3, rimDir = new V3(V3pos.x - L.citadel.x, 60, V3pos.z - L.citadel.z).normalize();
      var U_RIMD = { value: rimDir };

      var STONE_VS = [
        'vec4 arW4 = vec4(transformed, 1.0);',
        '#ifdef USE_INSTANCING',
        '  arW4 = instanceMatrix * arW4;',
        '#endif',
        'vArW = (modelMatrix * arW4).xyz; vArL = transformed;',
        'vec3 arN3 = objectNormal;',
        '#ifdef USE_INSTANCING',
        '  arN3 = mat3(instanceMatrix) * arN3;',
        '#endif',
        'vArN = normalize(mat3(modelMatrix) * arN3);'
      ].join('\n');
      var STONE_HEAD = [
        'uniform float uArRimK, uArLava, uArCrackY, uArCrack, uArOpen, uArHeat;',
        'uniform vec3 uArRimDir;',
        'varying vec3 vArW; varying vec3 vArN; varying vec3 vArL;',
        lib.NOISE_GLSL,
        'vec3 arPerturb(vec3 sp, vec3 sn, vec2 dh, float fd){ vec3 sx = dFdx(sp), sy = dFdy(sp); vec3 r1 = cross(sy, sn), r2 = cross(sn, sx);',
        '  float det = dot(sx, r1) * fd; vec3 g = sign(det) * (dh.x * r1 + dh.y * r2); return normalize(abs(det) * sn - g); }'
      ].join('\n');
      // 돌: 월드 좌표로 쌓은 마름돌 줄눈 · 풍화 얼룩 · 흘러내린 때 · 윗면의 재 · 줄눈 범프
      var STONE_COLOR = [
        'vec3 arWN = normalize(vArN);',
        'vec2 arF = abs(arWN.y) > 0.72 ? vArW.xz : vec2(dot(vArW.xz, normalize(vec2(-arWN.z, arWN.x) + 1e-5)), vArW.y);',
        'float arRow = floor(arF.y / 1.25);',
        'float arBx = arF.x / 2.4 + 0.5 * mod(arRow, 2.0);',
        'float arFx = fract(arBx) * 2.4, arFy = fract(arF.y / 1.25) * 1.25;',
        'float arJd = min(min(arFx, 2.4 - arFx), min(arFy, 1.25 - arFy));',
        'float arPx = length(fwidth(vArW));',
        'float arDet = 1.0 - smoothstep(0.03, 0.16, arPx);',
        'float arJ = (1.0 - smoothstep(0.03, 0.06 + arPx * 1.5, arJd)) * arDet;',
        'float arB = svHash(vec2(floor(arBx), arRow) * 0.37 + 3.1);',
        'float arN = svNoise(vArW.xz * 0.045 + vArW.y * 0.021) * 0.65 + svNoise(vArW.xz * 0.21 - vArW.y * 0.13) * 0.35;',
        'float arS = svNoise(vec2(arF.x * 0.8, vArW.y * 0.035 + arF.x * 0.1));',
        'float arTone = mix(0.86, 1.12, mix(0.5, arB, arDet)) * mix(0.45, 1.4, arN) * mix(1.0, 0.5, smoothstep(0.55, 0.85, arS));',
        'diffuseColor.rgb *= arTone * (1.0 - 0.28 * arJ);',
        'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.052, 0.047), smoothstep(0.5, 0.92, arWN.y) * (0.5 + 0.35 * arN));',
        'float arHgt = -arJ * 0.06 + (svNoise(arF * 2.7) - 0.5) * 0.07 * arDet;'
      ].join('\n');
      var STONE_EMIT = [
        'vec3 arV = normalize(cameraPosition - vArW);',
        'float arFr = pow(1.0 - abs(dot(arWN, arV)), 3.0);',
        'totalEmissiveRadiance += vec3(1.0, 0.3, 0.08) * arFr * (0.25 + 0.75 * max(dot(arWN, uArRimDir), 0.0)) * uArRimK;',
        'float arUp = exp(-max(vArW.y - 1.0, 0.0) / 9.0) * (0.45 + 0.55 * max(-arWN.y, 0.0));',
        'totalEmissiveRadiance += diffuseColor.rgb * vec3(2.6, 0.55, 0.1) * arUp * uArLava;',
        'if (uArCrack > 0.001) {',
        '  float ca = atan(vArL.x, vArL.z);',
        '  float cj = (svNoise(vec2(ca * 2.5, 1.7)) - 0.5) * 3.0 + (svNoise(vec2(ca * 9.0, 4.3)) - 0.5) * 1.1;',
        '  float cd = abs(vArL.y - uArCrackY - cj);',
        '  float core = 1.0 - smoothstep(0.0, 0.3 + 1.1 * uArOpen, cd);',
        '  float vein = smoothstep(0.66, 0.74, svNoise(vec2(ca * 14.0 + vArL.y * 0.4, vArL.y * 0.9))) * (1.0 - smoothstep(0.0, 2.0 + 7.0 * uArCrack, cd));',
        '  totalEmissiveRadiance += vec3(3.6, 1.0, 0.2) * (core * 1.5 + vein * 0.8) * uArCrack;',
        '}',
        'if (uArHeat > 0.001) { float hv = smoothstep(0.6, 0.74, svNoise3(vArL * 1.9)); totalEmissiveRadiance += vec3(2.6, 0.65, 0.1) * hv * uArHeat; }'
      ].join('\n');
      function makeStone(color, own) {
        var U = { uArRimK: U_RIMK, uArRimDir: U_RIMD, uArLava: U_LAVA,
          uArCrackY: { value: 0 }, uArCrack: { value: 0 }, uArOpen: { value: 0 }, uArHeat: { value: 0 } };
        var m = new THREE.MeshStandardMaterial({ color: color, roughness: 0.9, metalness: 0.0 });
        m.onBeforeCompile = function (sh) {
          for (var k in U) sh.uniforms[k] = U[k];
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vArW; varying vec3 vArN; varying vec3 vArL;')
            .replace('#include <project_vertex>', '#include <project_vertex>\n' + STONE_VS);
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + STONE_HEAD)
            .replace('#include <color_fragment>', '#include <color_fragment>\n' + STONE_COLOR)
            .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = arPerturb(-vViewPosition, normal, vec2(dFdx(arHgt), dFdy(arHgt)), faceDirection);')
            .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + STONE_EMIT);
        };
        m.userData.U = U;
        return m;
      }
      var stoneMat = makeStone(0x171311), towerMat = makeStone(0x1a1513), chunkMat = makeStone(0x1a1513);
      towerMat.userData.U.uArCrackY.value = 44;
      var bronzeMat = new THREE.MeshStandardMaterial({ color: 0x3e2817, metalness: 0.85, roughness: 0.46, emissive: 0x2a0c03, emissiveIntensity: 0 });
      var ironMat = new THREE.MeshStandardMaterial({ color: 0x2c221c, metalness: 0.85, roughness: 0.5, emissive: 0x220a03, emissiveIntensity: 0 });

      var WIN_VS = [
        'attribute vec4 aInfo; varying vec2 vUv; varying vec4 vInfo; varying vec3 vW;',
        'void main(){ vUv = uv; vInfo = aInfo; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }'
      ].join('\n');
      var WIN_FS = [
        'uniform float uTime, uGain, uPulse;',
        'varying vec2 vUv; varying vec4 vInfo; varying vec3 vW;',
        lib.NOISE_GLSL, lib.FOG_GLSL,
        'float arSd(vec2 p, float asp, float k){ float y0 = asp - sqrt(2.0 * k - 1.0); if (p.y < y0) return abs(p.x) - 1.0;',
        '  return max(length(p - vec2(k - 1.0, y0)), length(p + vec2(k - 1.0, -y0))) - k; }',
        'float sdTri(vec2 p, float r){ const float k = 1.7320508; p.x = abs(p.x) - r; p.y = p.y + r / k;',
        '  if (p.x + k * p.y > 0.0) p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.0; p.x -= clamp(p.x, -2.0 * r, 0.0); return -length(p) * sign(p.y); }',
        'void main(){',
        '  float seed = vInfo.x, type = vInfo.y, asp = vInfo.z, gain = vInfo.w;',
        '  vec3 hotC = vec3(2.3, 0.62, 0.1), midC = vec3(1.0, 0.11, 0.025), lowC = vec3(0.32, 0.022, 0.01);',
        '  float fl = 0.72 + 0.28 * svNoise(vec2(uTime * (0.9 + seed * 2.3), seed * 91.0));',
        '  fl *= 0.86 + 0.14 * sin(uTime * 0.55 + vW.y * 0.04 + seed * 6.28);',
        '  vec3 col = vec3(0.0); float m = 0.0;',
        '  if (type < 0.5) {',
        '    vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y * asp);',
        '    float aa = max(fwidth(p.x), fwidth(p.y)) * 1.1;',
        '    float dOut = arSd(p, asp, 1.6);',
        '    float dSub = arSd(vec2((abs(p.x) - 0.5) / 0.36, p.y / 0.36), max((asp - 1.3) / 0.36, 2.0), 2.0) * 0.36;',
        '    float dOc = length(p - vec2(0.0, asp - 0.95)) - 0.3;',
        '    float glass = max(dOut + 0.14, min(dSub, dOc));',
        '    m = mix(1.0 - smoothstep(-aa, aa, glass), (1.0 - smoothstep(-aa, aa, dOut)) * 0.62, smoothstep(0.1, 0.3, aa));',
        '    float hv = 1.0 - p.y / asp;',
        '    float n = svNoise(vec2(p.x * 1.5 + seed * 17.0, p.y * 0.8 - uTime * 0.35));',
        '    col = mix(lowC, mix(midC, hotC, smoothstep(0.35, 1.0, hv * 0.7 + n * 0.5)), smoothstep(0.0, 0.6, hv + n * 0.4));',
        '    col *= m + exp(-max(dOut, 0.0) * 5.0) * (1.0 - m) * 0.12;',
        '  } else if (type < 1.5) {',
        '    vec2 p = vUv * 2.0 - 1.0; float r = length(p), a = atan(p.y, p.x);',
        '    float aa = fwidth(r) * 1.4, N = 16.0;',
        '    float sc = (floor(a / 6.2831853 * N) + 0.5) * 6.2831853 / N;',
        '    float sect = fract(a / 6.2831853 * N) - 0.5;',
        '    float spoke = abs(sect) * r * 6.2831853 / N;',
        '    float g = 1.0 - smoothstep(0.93 - aa, 0.93 + aa, r);',
        '    g *= smoothstep(0.03 + 0.02 * r - aa, 0.03 + 0.02 * r + aa, spoke);',
        '    g *= smoothstep(0.03 - aa, 0.03 + aa, abs(r - 0.36)) * smoothstep(0.025 - aa, 0.025 + aa, abs(r - 0.66));',
        '    float lobe = length(p - vec2(cos(sc), sin(sc)) * 0.8) - 0.115;',
        '    if (r > 0.66) g *= max(1.0 - smoothstep(-aa, aa, lobe), 1.0 - smoothstep(0.7 - aa, 0.7 + aa, r));',
        '    float tri = abs(sdTri(vec2(p.x, -p.y), 0.17));',
        '    if (r < 0.36) g *= smoothstep(0.018 - aa, 0.018 + aa, tri) * smoothstep(0.02 - aa, 0.02 + aa, abs(p.x) - 0.012 * (1.0 - smoothstep(0.0, 0.3, abs(p.y))));',
        '    m = mix(g, 0.6 * (1.0 - smoothstep(0.9, 0.96, r)), smoothstep(0.04, 0.12, aa));',
        '    float pl = 1.0 + 0.22 * sin(a * 3.0 - uTime * 0.9) * r + 0.6 * uPulse;',
        '    col = mix(vec3(3.4, 1.25, 0.32), vec3(1.9, 0.42, 0.06), smoothstep(0.0, 0.45, r));',
        '    col = mix(col, vec3(0.95, 0.06, 0.02), smoothstep(0.5, 0.95, r)) * pl * m;',
        '  } else if (type < 2.5) {',
        '    vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y * asp);',
        '    float aa = fwidth(p.x) * 1.2;',
        '    m = 1.0 - smoothstep(-aa, aa, arSd(p, asp, 1.4));',
        '    float hv = 1.0 - vUv.y;',
        '    float n = svFbm(vec2(p.x * 1.2, p.y * 0.7 - uTime * 0.6) + seed * 7.0);',
        '    col = mix(lowC * 0.6, mix(midC, hotC * 1.15, smoothstep(0.45, 1.0, hv + n * 0.5)), smoothstep(0.0, 0.7, hv * 0.8 + n * 0.6)) * m;',
        '  } else {',
        '    vec2 p = abs(vUv * 2.0 - 1.0); float aa = fwidth(vUv.x) * 2.0;',
        '    m = (1.0 - smoothstep(0.7 - aa, 0.7 + aa, p.x)) * (1.0 - smoothstep(0.9 - aa, 0.9 + aa, p.y));',
        '    col = mix(midC, hotC, 0.3) * m;',
        '  }',
        '  float on = seed < 0.16 ? 0.05 : 1.0;',
        '  col *= fl * gain * on * uGain;',
        '  col += vec3(0.006, 0.0045, 0.004) * (1.0 - m);',
        '  gl_FragColor = vec4(svFog(col, vW), 1.0);',
        '}'
      ].join('\n');
      function winMat() {
        return new THREE.ShaderMaterial({ uniforms: Object.assign({ uTime: U_TIME, uGain: { value: 0 }, uPulse: U_PULSE }, lib.fogUniforms()),
          vertexShader: WIN_VS, fragmentShader: WIN_FS });
      }
      // 갈라진 단면 (달아오른 속돌)
      var hotMat = new THREE.ShaderMaterial({
        uniforms: Object.assign({ uHeat: { value: 0 }, uTime: U_TIME }, lib.fogUniforms()),
        vertexShader: 'varying vec3 vL; varying vec3 vW; void main(){ vL = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: ['uniform float uHeat, uTime; varying vec3 vL; varying vec3 vW;', lib.NOISE_GLSL, lib.FOG_GLSL,
          'void main(){ float n = svFbm(vL.xz * 0.55 + vec2(vL.y * 0.3, uTime * 0.05)); float v = smoothstep(0.42, 0.72, n);',
          '  vec3 c = vec3(0.03, 0.017, 0.012) + (vec3(3.0, 0.85, 0.16) * v * v + vec3(0.7, 0.07, 0.02) * 0.5) * uHeat;',
          '  gl_FragColor = vec4(svFog(c, vW), 1.0); }'].join('\n'),
        side: THREE.DoubleSide
      });

      // ==================================================================
      // 3. 건축 부품
      // ==================================================================
      var SB = new Bld(), SR = new Bld(), SG = new Bld(), BB = new Bld(), WB = new WBld();
      var CR4 = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      var fireList = [], chainList = [];

      function merlonRing(b, x, z, y, side, r) {
        var n = Math.max(2, Math.floor(side / 1.9));
        for (var f = 0; f < 4; f++) {
          var ry = f * PI / 2, nx = Math.sin(ry), nz = Math.cos(ry), tx = Math.cos(ry), tz = -Math.sin(ry);
          for (var i = 0; i < n; i++) {
            if (r && r() < 0.12) continue;                          // 떨어져 나간 성가퀴
            var o = (i + 0.5 - n / 2) * side / n;
            box(b, x + nx * side / 2 + tx * o, y, z + nz * side / 2 + tz * o, 0.95, 1.5, 0.95, ry);
          }
        }
      }
      function merlonLine(b, x0, z0, x1, z1, y, th, r) {
        var dx = x1 - x0, dz = z1 - z0, len = Math.sqrt(dx * dx + dz * dz), ry = Math.atan2(-dz, dx), n = Math.floor(len / 2.1);
        for (var i = 0; i < n; i++) {
          if (r && r() < 0.15) continue;
          var u = (i + 0.5) / n; box(b, x0 + dx * u, y, z0 + dz * u, 1.0, 1.4, th, ry);
        }
      }
      function gargoyle(b, x, y, z, ry, s) { b.emit(G.garg, M(x, y, z, s, s, s, ry, -0.25)); }
      function statue(b, x, y, z, ry, s) { b.emit(G.statue, M(x, y, z, s, s, s, ry)); }

      // 깨진 꼭대기: 둘레를 따라 높이가 제각각인 돌니
      function jagged(b, x, y, z, w, h, r) {
        box(b, x, y, z, w, h * 0.3, w);
        for (var f = 0; f < 4; f++) {
          var ry = f * PI / 2, nx = Math.sin(ry), nz = Math.cos(ry), tx = Math.cos(ry), tz = -Math.sin(ry);
          for (var i = 0; i < 5; i++) {
            var o = (i + 0.5 - 2.5) * w / 5, hh = h * (0.3 + 0.7 * r() * r());
            box(b, x + nx * (w / 2 - 0.8) + tx * o, y + h * 0.3, z + nz * (w / 2 - 0.8) + tz * o, w / 5 + 0.1, hh, 1.6, ry + (r() - 0.5) * 0.12);
          }
        }
      }

      // 네모 탑: 층마다 물러나는 몸체, 모서리 버팀벽, 띠돌림, 창 열, 성가퀴, 꼭대기 첨탑·박공·가고일, 팔각 첨탑과 청동 꼭지
      function towerSq(b, bz, w8, o) {
        var r = lib.rng(o.seed), x = o.x, z = o.z, y = o.y0, w = o.w, S = o.st, k, c, f, i;
        if (o.footY !== undefined && o.footY < y) box(b, x, o.footY, z, w * 1.12, y - o.footY, w * 1.12);
        for (k = 0; k < S.length; k++) {
          var h = S[k], last = k === S.length - 1, jag = o.broken && last;
          var bw = Math.max(1.1, w * 0.16), bo = w * 0.5 + bw * 0.1;
          if (jag) jagged(b, x, y, z, w, h, r); else box(b, x, y, z, w, h, w);
          for (c = 0; c < 4; c++) {
            var bh = h * (jag ? 0.45 : (last ? 1.0 : 0.93));
            box(b, x + CR4[c][0] * bo, y, z + CR4[c][1] * bo, bw, bh, bw);
            if (!last || jag) pyr(b, x + CR4[c][0] * bo, y + bh, z + CR4[c][1] * bo, bw, bw * 1.6);
          }
          if (!jag) box(b, x, y + h - 0.8, z, w + 1.0, 0.8, w + 1.0);
          var span = w - 2 * bw, nW = Math.max(1, Math.round(span / (last ? 3.0 : 3.8)));
          var ww = Math.min(last ? 1.9 : 1.6, span / nW * 0.55), wh = Math.min(h * (last ? 0.6 : 0.48), ww * (last ? 5.5 : 3.6));
          if (jag) wh = Math.min(wh, h * 0.22);
          var wy = y + h * (last ? 0.2 : 0.28);
          for (f = 0; f < 4; f++) {
            var ry = f * PI / 2, nx = Math.sin(ry), nz = Math.cos(ry), tx = Math.cos(ry), tz = -Math.sin(ry), d0 = w * 0.5 + 0.3;
            for (i = 0; i < nW; i++) {
              var oo = (i - (nW - 1) / 2) * span / nW;
              win(w8, x + nx * d0 + tx * oo, wy, z + nz * d0 + tz * oo, ry, ww, wh, 0, r(), 0.6 + 0.7 * r());
            }
            if (!last && h > 13) for (i = 0; i < nW * 2; i++) {
              var o3 = (i - (nW * 2 - 1) / 2) * span / (nW * 2);
              win(w8, x + nx * d0 + tx * o3, y + h * 0.8, z + nz * d0 + tz * o3, ry, 0.45, 1.5, 3, r(), 0.5 + 0.5 * r());
            }
          }
          if (!last) merlonRing(b, x, z, y + h, w + 1.0, r);
          y += h;
          if (!last) w *= 0.86;
        }
        o.top = y; o.wTop = w;
        if (o.broken) return o;
        var ps = Math.max(0.8, w * 0.14);
        for (c = 0; c < 4; c++) {
          pin(b, x + CR4[c][0] * (w * 0.5 + ps * 0.1), y, z + CR4[c][1] * (w * 0.5 + ps * 0.1), ps);
          gargoyle(b, x + CR4[c][0] * w * 0.5, y - 2.0, z + CR4[c][1] * w * 0.5, Math.atan2(CR4[c][0], CR4[c][1]), w * 0.24);
        }
        for (f = 0; f < 4; f++) {
          var r2 = f * PI / 2;
          b.emit(G.gable, M(x + Math.sin(r2) * (w * 0.5 + 0.35), y - 0.6, z + Math.cos(r2) * (w * 0.5 + 0.35), w * 0.5, w * 0.62, 0.9, r2));
          for (i = -1; i <= 1; i += 2) pin(b, x + Math.sin(r2) * (w * 0.5 + 0.3) + Math.cos(r2) * i * w * 0.27, y, z + Math.cos(r2) * (w * 0.5 + 0.3) - Math.sin(r2) * i * w * 0.27, ps * 0.5);
        }
        var sy = y;
        if (o.lantern) {
          var lr = w * 0.47;
          ocyl(b, x, sy, z, lr, o.lantern);
          ocyl(b, x, sy + o.lantern - 0.8, z, lr + 0.7, 0.8);
          for (f = 0; f < 8; f++) {
            var a8 = f * PI / 4, ap = lr * 0.924 + 0.3;
            win(w8, x + Math.sin(a8) * ap, sy + o.lantern * 0.16, z + Math.cos(a8) * ap, a8, lr * 0.42, o.lantern * 0.66, 0, r() * 0.84 + 0.16, 1.1);
            var av = a8 + PI / 8;
            pin(b, x + Math.sin(av) * (lr + 0.2), sy + o.lantern, z + Math.cos(av) * (lr + 0.2), ps * 0.6);
          }
          sy += o.lantern;
        }
        var sr = o.lantern ? w * 0.42 : w * 0.5, sh = o.spire;
        ocone(b, x, sy, z, sr, sh);
        for (i = 1; i <= 3; i++) { var u = i * 0.21; ocyl(bz, x, sy + sh * u, z, sr * (1 - u) + 0.22, Math.max(0.5, sh * 0.012)); }
        for (f = 0; f < 4; f++) {
          var r3 = f * PI / 2 + PI / 4 * (o.lantern ? 1 : 0), dd = sr * 0.8;
          b.emit(G.gable, M(x + Math.sin(r3) * dd, sy + sh * 0.06, z + Math.cos(r3) * dd, sr * 0.5, sr * 0.95, sr * 0.7, r3));
          win(w8, x + Math.sin(r3) * (dd + sr * 0.36), sy + sh * 0.06 + 0.3, z + Math.cos(r3) * (dd + sr * 0.36), r3, sr * 0.2, sr * 0.6, 0, 0.3 + 0.7 * r(), 0.9);
        }
        var tip = o.tip || Math.max(4, sh * 0.12);
        ocone(bz, x, sy + sh - 0.6, z, Math.max(0.45, sr * 0.09), tip);
        bz.emit(G.box, M(x, sy + sh + tip * 0.38, z, tip * 0.34, tip * 0.05, tip * 0.05));
        bz.emit(G.box, M(x, sy + sh + tip * 0.22, z, tip * 0.12, tip * 0.12, tip * 0.12, PI / 4, PI / 4));
        o.tipY = sy + sh + tip;
        return o;
      }
      function roundTower(b, bz, w8, o) {
        var r = lib.rng(o.seed), x = o.x, z = o.z, y0 = o.y0, R = o.r, h = o.h, i, k;
        b.emit(G.cyl, M(x, (o.footY !== undefined ? o.footY : y0 - 8), z, R * 1.08, h + y0 - (o.footY !== undefined ? o.footY : y0 - 8), R * 1.08));
        for (k = 1; k <= 3; k++) b.emit(G.cyl, M(x, y0 + h * k * 0.24, z, R + 0.45, 0.7, R + 0.45));
        for (k = 0; k < 3; k++) {
          var n = Math.max(5, Math.floor(R * 1.5)), wy = y0 + h * (0.06 + k * 0.24);
          for (i = 0; i < n; i++) {
            var a = (i + k * 0.5) / n * PI * 2;
            win(w8, x + Math.sin(a) * (R + 0.3), wy, z + Math.cos(a) * (R + 0.3), a, 1.3, k === 2 ? 5.2 : 4, k === 2 ? 0 : (r() < 0.5 ? 0 : 3), r(), 0.6 + 0.6 * r());
          }
        }
        b.emit(G.cyl, M(x, y0 + h - 2.6, z, R + 1.2, 2.6, R + 1.2));      // 돌출 회랑
        var nm = Math.floor(R * 2 * PI / 1.9);
        for (i = 0; i < nm; i++) {
          if (r() < 0.1) continue;
          var am = i / nm * PI * 2;
          box(b, x + Math.sin(am) * (R + 0.9), y0 + h, z + Math.cos(am) * (R + 0.9), 0.95, 1.5, 0.8, am);
        }
        for (i = 0; i < 10; i++) { var ab = (i + 0.5) / 10 * PI * 2; box(b, x + Math.sin(ab) * (R + 0.25), y0 - 6, z + Math.cos(ab) * (R + 0.25), 0.9, h + 4, 0.8, ab); }
        if (o.cap === 'cone') {
          var ch = R * 4.6;
          b.emit(G.cone, M(x, y0 + h + 0.4, z, R + 0.6, ch, R + 0.6));
          for (i = 1; i <= 2; i++) bz.emit(G.cyl, M(x, y0 + h + 0.4 + ch * i * 0.28, z, (R + 0.6) * (1 - i * 0.28) + 0.12, 0.5, (R + 0.6) * (1 - i * 0.28) + 0.12));
          for (i = 0; i < 4; i++) { var al = i * PI / 2 + 0.4; b.emit(G.gable, M(x + Math.sin(al) * (R * 0.82), y0 + h + 1.0, z + Math.cos(al) * (R * 0.82), R * 0.5, R * 1.1, R * 0.6, al)); }
          ocone(bz, x, y0 + h + ch - 0.2, z, 0.35, 6);
          o.tipY = y0 + h + ch + 6;
        } else {
          b.emit(G.cyl, M(x, y0 + h, z, R * 0.8, 3, R * 0.8));
          bz.emit(G.onion, M(x, y0 + h + 3, z, R * 0.82, R * 0.95, R * 0.82));
          ocone(bz, x, y0 + h + 3 + R * 1.8, z, 0.3, 5);
          o.tipY = y0 + h + 3 + R * 1.9 + 5;
        }
        return o;
      }
      function octTower(b, bz, w8, o) {
        var r = lib.rng(o.seed), x = o.x, z = o.z, y0 = o.y0, R = o.r, h = o.h, i, k;
        ocyl(b, x, y0 - 10, z, R, h + 10);
        for (k = 1; k <= 3; k++) ocyl(b, x, y0 + h * k * 0.25, z, R + 0.4, 0.7);
        for (k = 0; k < 4; k++) for (i = 0; i < 8; i++) {
          var a = i * PI / 4, ap = R * 0.924 + 0.28;
          win(w8, x + Math.sin(a) * ap, y0 + h * (0.04 + k * 0.25), z + Math.cos(a) * ap, a, R * 0.36, Math.min(h * 0.16, R * 1.6), 0, r(), 0.5 + 0.7 * r());
        }
        ocyl(b, x, y0 + h - 0.8, z, R + 0.8, 0.8);
        for (i = 0; i < 8; i++) { var av = i * PI / 4 + PI / 8; pin(b, x + Math.sin(av) * (R + 0.4), y0 + h, z + Math.cos(av) * (R + 0.4), Math.max(0.6, R * 0.17)); }
        ocone(b, x, y0 + h, z, R * 0.92, o.spire);
        ocone(bz, x, y0 + h + o.spire - 0.4, z, 0.35, 5);
        o.tipY = y0 + h + o.spire + 5;
        return o;
      }
      // 기단: 비스듬한 옹벽 위에 성채가 선다. 윗면 높이를 돌려준다.
      function terrace(b, gfn, x0, x1, z0, z1, r) {
        var gmax = -1e9, gmin = 1e9, i, j;
        for (i = 0; i <= 6; i++) for (j = 0; j <= 6; j++) {
          var g = gfn(x0 + (x1 - x0) * i / 6, z0 + (z1 - z0) * j / 6);
          gmax = Math.max(gmax, g); gmin = Math.min(gmin, g);
        }
        var y0 = gmax + 1.6, bot = gmin - 10;
        b.emit(G.frus, M((x0 + x1) / 2, bot, (z0 + z1) / 2, x1 - x0, y0 - bot, z1 - z0));
        var n = Math.floor((x1 - x0) / 8.5);
        for (i = 0; i <= n; i++) {
          var bx = x0 + (x1 - x0) * i / n;
          box(b, bx, bot, z1 + 0.6, 2.6, y0 - bot - 1.2, 2.6);
          pyr(b, bx, y0 - 1.2, z1 + 0.6, 2.62, 2.2);
        }
        merlonLine(b, x0, z1 - 0.4, x1, z1 - 0.4, y0, 0.7, r);
        return y0;
      }
      function curtain(b, w8, x0, z0, x1, z1, y0, h, th, r, broken) {
        var dx = x1 - x0, dz = z1 - z0, len = Math.sqrt(dx * dx + dz * dz), ry = Math.atan2(-dz, dx), nx = -dz / len, nz = dx / len, i;
        box(b, (x0 + x1) / 2, y0 - 10, (z0 + z1) / 2, len, h + 10, th, ry);
        box(b, (x0 + x1) / 2, y0 + h - 0.7, (z0 + z1) / 2, len, 0.7, th + 0.8, ry);
        merlonLine(b, x0 + nx * th * 0.4, z0 + nz * th * 0.4, x1 + nx * th * 0.4, z1 + nz * th * 0.4, y0 + h, 0.6, r);
        var nb = Math.floor(len / 7);
        for (i = 1; i < nb; i++) {
          var u = i / nb, bx = x0 + dx * u + nx * (th / 2 + 0.6), bz2 = z0 + dz * u + nz * (th / 2 + 0.6);
          box(b, bx, y0 - 10, bz2, 1.8, h + 8, 1.4, ry);
          win(w8, x0 + dx * (u + 0.5 / nb) + nx * (th / 2 + 0.25), y0 + h * 0.55, z0 + dz * (u + 0.5 / nb) + nz * (th / 2 + 0.25), Math.atan2(nx, nz), 0.5, 1.8, 3, r(), 0.8);
        }
      }
      // 작은 틈창 격자 (정면 +z 기준, ry 로 돌린다) — 먼 거리에서 규모를 알려 주는 촘촘한 불빛
      function winGrid(w8, cx, cz, ry, width, y0, y1, dx, dy, r, keep) {
        var nx = Math.floor(width / dx), ny = Math.floor((y1 - y0) / dy), tx = Math.cos(ry), tz = -Math.sin(ry);
        for (var a = 0; a < nx; a++) for (var b = 0; b < ny; b++) {
          if (r() > keep) continue;
          var o = (a + 0.5 - nx / 2) * dx;
          win(w8, cx + tx * o, y0 + b * dy, cz + tz * o, ry, 0.42, 1.3, 3, r(), 0.35 + 0.6 * r());
        }
      }
      function chain(p0, p1, sag, link) { chainList.push({ p0: p0, p1: p1, sag: sag, link: link || 3.4 }); }

      // ==================================================================
      // 4. 성채 — 지역 좌표: +z 가 카메라 쪽, +x 가 화면 오른쪽
      // ==================================================================
      var CIT = L.citadel, TH = Math.atan2(0 - CIT.x, 2.0 - CIT.z), cT = Math.cos(TH), sT = Math.sin(TH);
      function cwx(lx, lz) { return CIT.x + lx * cT + lz * sT; }
      function cwz(lx, lz) { return CIT.z - lx * sT + lz * cT; }
      function cg(lx, lz) { return lib.terrainH(cwx(lx, lz), cwz(lx, lz)); }
      var CF = frame(CIT.x, 0, CIT.z, TH);
      function cW(x, y, z) { return new V3(x, y, z).applyMatrix4(CF); }
      SB.F.copy(CF); BB.F.copy(CF); WB.F.copy(CF);
      var rc = lib.rng(1307), i, k;

      // --- 왼쪽 날개: 본당 + 정면 쌍탑 + 장미창 + 교차탑(가장 높은 첨탑) ---
      var Y0L = terrace(SB, cg, -64, -6, -38, 22, rc);
      var NX = -25, NZ0 = -30, NZ1 = 8, NW = 24, NH = 52, NR = 22;
      box(SB, NX, Y0L - 4, (NZ0 + NZ1) / 2, NW, NH + 4, NZ1 - NZ0);
      SB.emit(G.gable, M(NX, Y0L + NH, (NZ0 + NZ1) / 2, NW + 1.4, NR, NZ1 - NZ0));
      box(SB, NX, Y0L + NH - 1, (NZ0 + NZ1) / 2, NW + 1.6, 1.0, NZ1 - NZ0 + 0.4);
      for (i = 0; i < 12; i++) pyr(BB, NX, Y0L + NH + NR - 0.4, NZ0 + 1.5 + i * (NZ1 - NZ0 - 3) / 11, 0.5, 2.2);
      // 날아가는 버팀벽 (좌우)
      [-1, 1].forEach(function (sd) {
        var wallX = NX + sd * NW / 2, pierX = NX + sd * (NW / 2 + 9);
        [-25, -16, -7].forEach(function (zz) {
          box(SB, pierX, Y0L - 12, zz, 3.0, NH * 0.74 + 12, 3.4);
          pin(SB, pierX, Y0L + NH * 0.74, zz, 1.5);
          box(SB, wallX + sd * 0.8, Y0L, zz, 1.6, NH - 1, 2.6);
          beam(SB, pierX - sd * 1.4, Y0L + NH * 0.7, zz, wallX + sd * 0.4, Y0L + NH * 0.9, zz, 1.1, 1.6);
          beam(SB, pierX - sd * 1.4, Y0L + NH * 0.48, zz, wallX + sd * 0.4, Y0L + NH * 0.64, zz, 1.0, 1.5);
          statue(SB, pierX, Y0L + NH * 0.74 + 9.5, zz, sd > 0 ? PI / 2 : -PI / 2, 2.6);
        });
        // 측벽 고창 두 줄
        [-29, -20.5, -11.5, -2.5, 4].forEach(function (zz, j) {
          var ry = sd > 0 ? PI / 2 : -PI / 2;
          win(WB, wallX + sd * 0.3, Y0L + 30, zz + 1.5, ry, 2.4, 13, 0, rc(), 0.9 + 0.5 * rc());
          win(WB, wallX + sd * 0.3, Y0L + 10, zz + 1.5, ry, 2.0, 9, 0, rc(), 0.7 + 0.5 * rc());
        });
      });
      // 정면: 쌍탑
      var tL = towerSq(SB, BB, WB, { x: -39, z: 6, y0: Y0L, footY: Y0L - 12, w: 11, st: [30, 22, 18, 13], spire: 44, seed: 21 });
      var tR = towerSq(SB, BB, WB, { x: -11, z: 6, y0: Y0L, footY: Y0L - 12, w: 11, st: [30, 22, 17, 13], spire: 38, seed: 22 });
      // 정면 박공 (wimperg) + 꼭대기 석상
      SB.emit(G.gable, M(NX, Y0L + NH - 0.5, NZ1 + 0.7, NW - 6, NR * 1.15, 1.6));
      statue(SB, NX, Y0L + NH + NR * 1.15 - 1.5, NZ1 + 0.8, 0, 5.5);
      pin(SB, NX - 8.5, Y0L + NH - 0.5, NZ1 + 0.8, 1.0); pin(SB, NX + 8.5, Y0L + NH - 0.5, NZ1 + 0.8, 1.0);
      // 장미창
      var RY = Y0L + 38;
      win(WB, NX, RY - 8.4, NZ1 + 0.35, 0, 16.8, 16.8, 1, 0.77, 1.25);
      SB.emit(G.ring, M(NX, RY, NZ1 + 0.5, 8.6, 8.6, 6, 0));
      SB.emit(G.aband, M(NX, RY - 12.5, NZ1 + 0.8, 10.2, 7.2, 1.4));
      // 장미창 위 작은 회랑 창
      for (i = 0; i < 9; i++) win(WB, NX - 8 + i * 2, Y0L + 49, NZ1 + 0.35, 0, 1.1, 3.6, 0, rc(), 0.8);
      box(SB, NX, Y0L + 47.8, NZ1 + 0.6, 19, 0.7, 1.2);
      // 대문: 겹겹의 아치 + 안쪽의 깊은 진홍빛
      for (i = 0; i < 4; i++) SB.emit(G.aband, M(NX, Y0L, NZ1 + 0.6 + i * 0.9, 4.7 + i * 0.75, 8.0, 0.9));
      win(WB, NX, Y0L, NZ1 + 0.3, 0, 8.6, 23.5, 2, 0.5, 1.3);
      // 석상 회랑
      box(SB, NX, Y0L + 24.6, NZ1 + 1.4, 18, 0.8, 2.4);
      for (i = 0; i < 7; i++) statue(SB, NX - 7.2 + i * 2.4, Y0L + 25.4, NZ1 + 1.3, 0, 3.6);
      // 교차탑 — 가장 높은 첨탑 (~175m)
      var tC = towerSq(SB, BB, WB, { x: NX, z: -34, y0: Y0L, footY: Y0L - 12, w: 16, st: [46, 22, 16], lantern: 12, spire: 0, seed: 31 });
      // 첨탑 높이를 지면 + 175 m 에 맞춘다 (위에서 spire 0 으로 몸체만 만들었다)
      (function () {
        var gAvg = cg(NX, -34), sy = tC.top + 12, sh = Math.max(40, gAvg + 175 - 9 - sy), sr = tC.wTop * 0.42, x = NX, z = -34;
        ocone(SB, x, sy, z, sr, sh);
        for (i = 1; i <= 4; i++) { var u = i * 0.17; ocyl(BB, x, sy + sh * u, z, sr * (1 - u) + 0.22, 0.8); }
        for (k = 0; k < 8; k++) {
          var r3 = k * PI / 4 + PI / 8, dd = sr * 0.82;
          SB.emit(G.gable, M(x + Math.sin(r3) * dd, sy + sh * 0.05, z + Math.cos(r3) * dd, sr * 0.36, sr * 0.9, sr * 0.6, r3));
          win(WB, x + Math.sin(r3) * (dd + sr * 0.31), sy + sh * 0.05 + 0.3, z + Math.cos(r3) * (dd + sr * 0.31), r3, sr * 0.15, sr * 0.55, 0, 0.3 + 0.7 * rc(), 1.0);
          // 첨탑 모서리의 작은 돌기 (crocket)
          for (var q = 1; q < 7; q++) {
            var u2 = 0.12 + q * 0.12, ar = k * PI / 4, rr = sr * (1 - u2) + 0.35;
            box(SB, x + Math.sin(ar) * rr, sy + sh * u2, z + Math.cos(ar) * rr, 0.7, 1.1, 0.7, ar);
          }
        }
        ocone(BB, x, sy + sh - 0.6, z, 0.75, 9);
        BB.emit(G.box, M(x, sy + sh + 3.6, z, 3.4, 0.4, 0.4));
        BB.emit(G.box, M(x, sy + sh + 2.0, z, 1.0, 1.0, 1.0, PI / 4, PI / 4));
        tC.tipY = sy + sh + 9;
      })();
      // 왼쪽 원탑 (청동 원뿔 지붕), 뒤쪽 팔각탑
      var tRL = roundTower(SB, BB, WB, { x: -55, z: 4, y0: Y0L, footY: Y0L - 12, r: 7.5, h: 58, cap: 'cone', seed: 41 });
      octTower(SB, BB, WB, { x: -56, z: -30, y0: Y0L, r: 6, h: 70, spire: 34, seed: 42 });
      // 앞 성벽 + 문루
      curtain(SB, WB, -64, 21, -33, 21, Y0L, 15, 3.2, rc);
      curtain(SB, WB, -17, 21, -7, 21, Y0L, 15, 3.2, rc);
      roundTower(SB, BB, WB, { x: -33, z: 21, y0: Y0L, r: 3.0, h: 22, cap: 'cone', seed: 43 });
      roundTower(SB, BB, WB, { x: -17, z: 21, y0: Y0L, r: 3.0, h: 22, cap: 'cone', seed: 44 });
      fireList.push([-41, Y0L + 15.8, 21, 3.0, 5.0], [-12, Y0L + 15.8, 21, 2.6, 4.4], [tL.x || -39, Y0L + 83.5, 11.6, 3.4, 6.0]);

      // --- 오른쪽 날개: 첨탑 R1, 부서진 탑 R2 (천천히 무너진다), 양파 지붕 R3, 홀 ---
      var Y0R = terrace(SB, cg, 25, 64, -34, 20, rc);
      var tR1 = towerSq(SB, BB, WB, { x: 30, z: 4, y0: Y0R, footY: Y0R - 12, w: 11, st: [34, 22, 16, 12], spire: 46, seed: 51 });
      var tR2 = towerSq(SB, BB, WB, { x: 48, z: -14, y0: Y0R, footY: Y0R - 12, w: 13, st: [36, 24, 14], broken: true, seed: 52 });
      roundTower(SB, BB, WB, { x: 60, z: 8, y0: Y0R, footY: Y0R - 12, r: 6.5, h: 44, cap: 'onion', seed: 53 });
      box(SB, 45, Y0R - 4, 1, 18, 34, 14);
      SB.emit(G.gable, M(45, Y0R + 30, 1, 14.8, 12, 18.6, PI / 2));
      for (i = 0; i < 4; i++) {
        win(WB, 38.5 + i * 4.3, Y0R + 12, 8.3, 0, 2.0, 11, 0, rc(), 0.9);
        box(SB, 36.4 + i * 4.3, Y0R - 4, 8.6, 1.3, 33, 1.4);
      }
      box(SB, 58.6, Y0R - 4, 8.6, 1.3, 33, 1.4);
      merlonLine(SB, 36, 8.2, 54, 8.2, Y0R + 30, 0.7, rc);
      curtain(SB, WB, 26, 19, 62, 19, Y0R, 13, 3.0, rc);
      fireList.push([48, tR2.top - 6, -14, 9, 13], [45.5, tR2.top - 9, -11, 5, 8], [44, Y0R + 13.8, 19, 2.6, 4.4]);

      // --- 뒤쪽 대성당: 협곡이 그 발밑의 수문에서 흘러나온다 ---
      var Y0B = terrace(SB, cg, -17, 50, -72, -36, rc);
      box(SB, 17, Y0B - 4, -54, 46, 62, 24);
      SB.emit(G.gable, M(14, Y0B + 58, -54, 25.4, 22, 40, PI / 2));
      for (i = 0; i < 4; i++) {                                         // 지붕이 무너진 오른쪽 끝: 벽만 이빨처럼 남았다
        box(SB, 36 + i * 2.6, Y0B + 58, -42.6, 2.4, 3 + 9 * rc(), 1.2);
        box(SB, 36 + i * 2.6, Y0B + 58, -65.4, 2.4, 2 + 7 * rc(), 1.2);
        beam(BB, 35 + i * 2.6, Y0B + 58, -43, 35 + i * 2.6, Y0B + 66 - i, -54, 0.35, 0.35);
      }
      for (k = 0; k < 3; k++) for (i = 0; i < 11; i++) {
        var wxp = -3 + i * 4.0, wyp = Y0B + 8 + k * 16;
        if (k === 0 && wxp > 10 && wxp < 24) continue;
        win(WB, wxp, wyp, -41.7, 0, 1.8, k === 2 ? 11 : 8.5, 0, rc(), 0.6 + 0.6 * rc());
      }
      for (i = 0; i < 12; i++) box(SB, -4.8 + i * 4.0, Y0B - 4, -41.4, 1.2, 60, 1.2);
      winGrid(WB, 17, -41.75, 0, 44, Y0B + 3, Y0B + 56, 2.0, 4.0, rc, 0.45);
      [-1, 1].forEach(function (sd) { winGrid(WB, NX + sd * (NW / 2 + 0.25), (NZ0 + NZ1) / 2, sd * PI / 2, NZ1 - NZ0 - 4, Y0L + 22, Y0L + 29, 1.5, 3.0, rc, 0.7); });
      winGrid(WB, 45, 8.3, 0, 18, Y0R + 25, Y0R + 30, 1.4, 3, rc, 0.8);
      // 수문
      (function () {
        var gx = 16.7, gz = -33.2, gb = Math.min(cg(gx, gz), -2) - 4, top = Y0B + 18;
        box(SB, gx - 9, gb, gz, 4.2, top - gb + 6, 5.5); box(SB, gx + 9, gb, gz, 4.2, top - gb + 6, 5.5);
        pin(SB, gx - 9, top + 6, gz, 1.6); pin(SB, gx + 9, top + 6, gz, 1.6);
        SB.emit(G.aband, M(gx, gb, gz + 1.2, 7.6, (top - gb) / 2.98, 2.4));
        box(SB, gx, top, gz, 18, 6, 4.6);
        win(WB, gx, gb, gz - 0.4, 0, 12.4, (top - gb) * 0.98, 2, 0.6, 1.6);
        for (i = 0; i < 5; i++) statue(SB, gx - 6 + i * 3, top + 6, gz + 1.5, 0, 3.2);
      })();
      // 무너지는 탑이 앞을 가리는 x -4..14 위쪽은 비워 둔다: 그 첨탑이 하늘을 배경으로 서도록
      towerSq(SB, BB, WB, { x: 27, z: -54, y0: Y0B, w: 14, st: [62, 20, 14], lantern: 10, spire: 50, seed: 61 });
      octTower(SB, BB, WB, { x: -12, z: -50, y0: Y0B - 4, r: 5, h: 78, spire: 40, seed: 62 });
      octTower(SB, BB, WB, { x: 43, z: -46, y0: Y0B, r: 4.5, h: 66, spire: 34, seed: 63 });
      SB.emit(G.cyl, M(40, Y0B + 58, -62, 7, 8, 7));
      for (i = 0; i < 12; i++) { var ad = i / 12 * PI * 2; win(WB, 40 + Math.sin(ad) * 7.3, Y0B + 59.5, -62 + Math.cos(ad) * 7.3, ad, 1.1, 4.8, 0, rc(), 0.9); }
      BB.emit(G.dome, M(40, Y0B + 66, -62, 7.6, 8.5, 7.6));
      ocyl(SB, 40, Y0B + 74, -62, 1.4, 3.5); ocone(BB, 40, Y0B + 77.5, -62, 1.7, 6);
      // 뒤쪽 바늘 첨탑들 — 겹겹이 솟은 실루엣
      octTower(SB, BB, WB, { x: -42, z: -52, y0: Y0L - 6, r: 4.2, h: 72, spire: 38, seed: 64 });
      octTower(SB, BB, WB, { x: 56, z: -30, y0: Y0R - 6, r: 3.8, h: 60, spire: 30, seed: 65 });
      octTower(SB, BB, WB, { x: -8, z: -72, y0: Y0B - 10, r: 4.6, h: 84, spire: 42, seed: 66 });
      octTower(SB, BB, WB, { x: -30, z: -60, y0: Y0L - 6, r: 3.6, h: 58, spire: 30, seed: 67 });
      // 대성당 지붕 가장자리의 작은 첨탑 숲 (규모감)
      for (i = 0; i < 16; i++) { pin(SB, -5 + i * 2.9, Y0B + 58, -41.6, 0.55); pin(SB, -5 + i * 2.9, Y0B + 58, -66.4, 0.55); }
      for (i = 0; i < 13; i++) { pin(SB, NX - NW / 2 - 0.4, Y0L + NH, NZ0 + 1 + i * 2.9, 0.5); pin(SB, NX + NW / 2 + 0.4, Y0L + NH, NZ0 + 1 + i * 2.9, 0.5); }

      // 거대한 사슬
      chain(cW(tR.x + 5.8, Y0L + 72, 6), cW(tR1.x - 5.8, Y0R + 70, 4), 15, 3.6);
      chain(cW(tR1.x + 1, Y0R + 50, -1.5), cW(18, Y0B + 50, -41.5), 9, 3.2);
      chain(cW(tR2.x + 6.8, Y0R + 52, -14), cW(66, cg(66, 26) + 1.5, 26), 5, 3.4);
      box(SB, 66, cg(66, 26) - 2, 26, 4, 5, 4);
      chain(cW(tL.x - 5.8, Y0L + 66, 6), cW(tRL.x + 4, Y0L + 50, 4), 4, 3.0);

      // ==================================================================
      // 5. 부서진 다리 — ravines[1] 을 직각으로 가로지른다
      // ==================================================================
      var RV = L.ravines[1], BP1 = RV.pts[1], BP2 = RV.pts[2];
      var bmx = (BP1[0] + BP2[0]) / 2, bmz = (BP1[1] + BP2[1]) / 2, bdx = BP2[0] - BP1[0], bdz = BP2[1] - BP1[1], bl = Math.sqrt(bdx * bdx + bdz * bdz);
      var BDx = -bdz / bl, BDz = bdx / bl, BRY = Math.atan2(-BDz, BDx), BF = frame(bmx, 0, bmz, BRY);
      function bgx(s) { return lib.terrainH(bmx + BDx * s, bmz + BDz * s); }
      SB.F.copy(BF); BB.F.copy(BF); WB.F.copy(BF);
      var PIERS = [-31, -20, -9, 9, 19, 28], deckY = -1e9;
      PIERS.forEach(function (s) { deckY = Math.max(deckY, bgx(s)); });
      deckY += 15.5;
      var rb = lib.rng(404);
      PIERS.forEach(function (s, j) {
        var g = Math.min(bgx(s), bgx(s - 1.8), bgx(s + 1.8)), bot = (Math.abs(s) < 10 ? Math.min(g, RV.lava) : g) - 6;
        box(SB, s, bot, 0, 3.6, deckY - 1.4 - bot, 9.6);
        [-1, 1].forEach(function (sd) {
          box(SB, s, bot, sd * 4.9, 2.5, deckY - 3 - bot, 2.5, PI / 4);
          pyr(SB, s, deckY - 3, sd * 4.9, 2.55 * Math.SQRT2, 2.6, 0);
          box(SB, s, deckY, sd * 3.7, 1.5, 2.0, 1.5);
          if (rb() < 0.8) statue(SB, s, deckY + 2.0, sd * 3.7, sd > 0 ? 0 : PI, 4.2);
          else { box(SB, s, deckY + 2.0, sd * 3.7, 1.2, 1.4, 1.0); }
        });
        if (j === 1 || j === 4 || j === 5) fireList.push([bmx + BDx * s + Math.sin(BRY) * 0, deckY + 0.1, bmz + BDz * s, 1.5, 2.8]);
      });
      function span(a, b, full) {
        var mid = (a + b) / 2, len = b - a, bot = Math.min(bgx(a), bgx(b), bgx(mid)) - 5;
        if (full) SB.emit(G.apanel, M(mid, bot, 0, len / 2, (deckY - 1.4 - bot) / 2.65, 7.6));
        box(SB, mid, deckY - 1.4, 0, len, 1.4, 8.6);
        box(SB, mid, deckY - 2.0, 0, len, 0.6, 9.3);
        [-1, 1].forEach(function (sd) {
          box(SB, mid, deckY, sd * 4.05, len, 1.15, 0.5);
          for (var q = 0; q < Math.floor(len / 1.6); q++) box(SB, a + 0.8 + q * 1.6, deckY + 1.15, sd * 4.05, 0.5, 0.55, 0.55);
        });
      }
      span(-31, -20, true); span(-20, -9, true); span(9, 19, true); span(19, 28, true);
      // 무너진 가운데 경간: 양쪽 끝만 남아 허공으로 삐죽 나와 있다
      (function () {
        var segs = [[-9, -4.2], [3.4, 9]];
        segs.forEach(function (sg, j) {
          var a = sg[0], b = sg[1], mid = (a + b) / 2, len = b - a, tipS = j ? a : b;
          box(SB, mid, deckY - 1.4, 0, len, 1.4, 8.6);
          [-1, 1].forEach(function (sd) { box(SB, mid, deckY, sd * 4.05, len * (sd > 0 ? 0.8 : 1), 1.15, 0.5); });
          for (var q = 0; q < 4; q++) box(SB, tipS + (j ? -1 : 1) * (0.4 + rb() * 0.8), deckY - 2.6 - rb() * 2, -3 + q * 2, 1.4, 2 + rb() * 2.4, 1.8, rb() * 0.4);
          var sp = j ? 9 : -9;
          beam(SB, sp + (j ? -1.6 : 1.6), deckY - 13, 0, tipS + (j ? 0.6 : -0.6), deckY - 2.2, 0, 2.0, 7.4);
        });
      })();
      chain(new V3(-4.4, deckY - 1.0, 2.6).applyMatrix4(BF), new V3(-3.6, deckY - 15, 3.0).applyMatrix4(BF), 0.6, 2.4);
      chain(new V3(3.8, deckY - 1.0, -2.8).applyMatrix4(BF), new V3(3.2, deckY - 9, -3.0).applyMatrix4(BF), 0.4, 2.4);
      // 양 끝 다리목 망루
      [[-33.5, 1], [30.5, -1]].forEach(function (e) {
        var s = e[0], g = bgx(s) - 4;
        [-1, 1].forEach(function (sd) {
          box(SB, s, g, sd * 5.2, 4.2, deckY + 9 - g, 4.2);
          merlonRing(SB, s, sd * 5.2, deckY + 9, 4.4, rb);
          pin(SB, s, deckY + 10.5, sd * 5.2, 0.9);
        });
        box(SB, s, deckY + 3.5, 0, 3.4, 4, 6.4);
        win(WB, s + e[1] * 1.75, deckY + 4.2, 0, e[1] > 0 ? PI / 2 : -PI / 2, 1.0, 2.6, 0, 0.5 + rb() * 0.5, 0.8);
      });
      SB.F.identity(); BB.F.identity(); WB.F.identity();

      // ==================================================================
      // 6. 무너지는 탑 — 탑 지역 좌표 (원점 = 탑 밑동, 성채와 같은 방향)
      // ==================================================================
      var CTp = L.collapseTower;
      // 협곡 중심선에서 가장 가까운 점 → 쓰러지는 방향
      var foot = (function () {
        var best = null, bd = 1e9, P = RV.pts;
        for (var s = 0; s < P.length - 1; s++) {
          var ax = P[s][0], az = P[s][1], dx = P[s + 1][0] - ax, dz = P[s + 1][1] - az, l2 = dx * dx + dz * dz;
          var u = clamp(((CTp.x - ax) * dx + (CTp.z - az) * dz) / l2, 0, 1), fx = ax + dx * u, fz = az + dz * u, d = Math.hypot(fx - CTp.x, fz - CTp.z);
          if (d < bd) { bd = d; best = [fx, fz]; }
        }
        return best;
      })();
      var Fw = new V3(foot[0] - CTp.x, 0, foot[1] - CTp.z).normalize();
      var gT = lib.terrainH(CTp.x - Fw.x * 5, CTp.z - Fw.z * 5);
      var TF = frame(CTp.x, gT, CTp.z, TH), TFinv = new M4().copy(TF).invert(), TQ = new Q4().setFromAxisAngle(AY, TH);
      var Fl = Fw.clone().applyAxisAngle(AY, -TH).normalize(), AX = new V3().crossVectors(AY, Fl).normalize();
      var CRK = 44, HW = 4.8, PH = new V3(Fl.x * HW, CRK, Fl.z * HW);
      var stB = new Bld(), loB = new Bld(), upB = new Bld(), upBz = new Bld(), loW = new WBld(), upW = new WBld();
      WB.F.copy(TF);
      (function () {
        var r = lib.rng(909);
        stB.emit(G.frus, M(0, -18, 0, 14.4, 22, 14.4));
        function stage(b, w8, y0, h, w, last) {
          var bw = 1.7, bo = w / 2 + 0.2;
          box(b, 0, y0, 0, w, h, w);
          for (var c = 0; c < 4; c++) {
            box(b, CR4[c][0] * bo, y0 + 0.3, CR4[c][1] * bo, bw, h - 2.2, bw);
            pyr(b, CR4[c][0] * bo, y0 + h - 1.9, CR4[c][1] * bo, bw, 2.4);
          }
          box(b, 0, y0 + h - 1.8, 0, w + 1.0, 0.75, w + 1.0);
          for (var f = 0; f < 4; f++) {
            var ry = f * PI / 2, nx = Math.sin(ry), nz = Math.cos(ry), tx = Math.cos(ry), tz = -Math.sin(ry);
            for (var i2 = -1; i2 <= 1; i2 += 2) {
              win(w8, nx * (w / 2 + 0.25) + tx * i2 * w * 0.22, y0 + h * 0.25, nz * (w / 2 + 0.25) + tz * i2 * w * 0.22, ry, 1.3, Math.min(h * 0.45, 5.4), 0, r(), 0.8 + 0.4 * r());
              win(w8, nx * (w / 2 + 0.25) + tx * i2 * w * 0.12, y0 + h * 0.78 - 2, nz * (w / 2 + 0.25) + tz * i2 * w * 0.12, ry, 0.45, 1.4, 3, r(), 0.7);
            }
          }
          if (last) merlonRing(b, 0, 0, y0 + h, w + 1.0, null);
        }
        stage(stB, WB, 4, 22, 11, false);
        merlonRing(stB, 0, 0, 26, 12, r);
        stage(stB, WB, 26, CRK - 26 + 0.8, 10.2, false);
        for (var c = 0; c < 4; c++) gargoyle(stB, CR4[c][0] * 5.6, CRK - 3.4, CR4[c][1] * 5.6, Math.atan2(CR4[c][0], CR4[c][1]), 2.6);
        // 아랫 꼭대기 (균열 위 ~ 58m)
        stage(loB, loW, CRK, 14, 9.6, true);
        // 종탑 + 첨탑 (58 ~ 95m)
        var by = CRK + 14, R = 4.9;
        ocyl(upB, 0, by, 0, R, 10.5);
        ocyl(upB, 0, by + 9.8, 0, R + 0.6, 0.7);
        for (var f = 0; f < 8; f++) {
          var a8 = f * PI / 4;
          win(upW, Math.sin(a8) * (R * 0.924 + 0.25), by + 1.4, Math.cos(a8) * (R * 0.924 + 0.25), a8, 1.6, 6.8, 0, 0.2 + 0.8 * r(), 2.4);
          var av = a8 + PI / 8;
          pin(upB, Math.sin(av) * (R + 0.15), by + 10.5, Math.cos(av) * (R + 0.15), 0.75);
          if (f % 2 === 0) upB.emit(G.gable, M(Math.sin(a8) * (R * 0.92 + 0.3), by + 9.9, Math.cos(a8) * (R * 0.92 + 0.3), 3.0, 3.4, 0.7, a8));
        }
        var sy = by + 10.5, sh = CTp.height - 3.5 - sy;
        ocone(upB, 0, sy, 0, 4.3, sh);
        for (var q = 1; q <= 3; q++) ocyl(upBz, 0, sy + sh * q * 0.22, 0, 4.3 * (1 - q * 0.22) + 0.2, 0.55);
        ocone(upBz, 0, sy + sh - 0.5, 0, 0.45, 4.0);
        upBz.emit(G.box, M(0, sy + sh + 1.5, 0, 1.4, 0.2, 0.2));
      })();
      WB.F.identity();
      // 탑에서 오른쪽 날개로 이어지는 바깥 성벽
      SB.F.copy(CF); WB.F.copy(CF);
      (function () {
        var tl = new V3(0, 0, 0).applyMatrix4(TF).applyMatrix4(new M4().copy(CF).invert());
        var ex = 24, ez = 13, y0 = Math.max(cg(tl.x + 6, tl.z - 4), cg(ex, ez)) + 1;
        curtain(SB, WB, tl.x + 6, tl.z - 3, ex, ez, y0, 18, 3.2, rc);
      })();
      SB.F.identity(); WB.F.identity();

      var towerG = new THREE.Group(); towerG.matrixAutoUpdate = false; towerG.matrix.copy(TF); scene.add(towerG);
      var stumpMesh = new THREE.Mesh(stB.geo(), towerMat); towerG.add(stumpMesh);
      var lowG = new THREE.Group(), upG = new THREE.Group();
      lowG.matrixAutoUpdate = false; upG.matrixAutoUpdate = false; towerG.add(lowG, upG);
      var lowMesh = new THREE.Mesh(loB.geo(), towerMat), upMesh = new THREE.Mesh(upB.geo(), towerMat), upBzMesh = new THREE.Mesh(upBz.geo(), bronzeMat);
      var lowWinMat = winMat(), upWinMat = winMat();
      lowG.add(lowMesh, new THREE.Mesh(loW.geo(), lowWinMat));
      upG.add(upMesh, upBzMesh, new THREE.Mesh(upW.geo(), upWinMat));
      // 단면
      var capGeo = lib.displace(new THREE.PlaneGeometry(9.8, 9.8, 10, 10).rotateX(-PI / 2), function (v) { v.y += (lib.vnoise(v.x * 0.5 + 3, v.z * 0.5) - 0.5) * 2.2; });
      var hotStump = hotMat, hotLow = hotMat.clone(), hotUp = hotMat.clone();
      // clone 은 uniform 을 복사한다: 안개 uniform 을 다시 공용 객체로 묶는다
      [hotLow, hotUp].forEach(function (m) { var F = lib.fogUniforms(); for (var kk in F) m.uniforms[kk] = F[kk]; m.uniforms.uTime = U_TIME; });
      var capS = new THREE.Mesh(capGeo, hotStump); capS.position.y = CRK - 0.1; towerG.add(capS);
      var capL = new THREE.Mesh(capGeo, hotLow); capL.position.y = CRK + 0.1; lowG.add(capL);
      var capU = new THREE.Mesh(capGeo, hotUp); capU.position.y = CRK + 14.1; upG.add(capU);
      // 균열의 빛 — 유일한 점광원
      var crackLight = new THREE.PointLight(0xff6a28, 0, 95, 2);
      crackLight.position.set(Fl.x * -2, CRK + 1, 9); towerG.add(crackLight);

      // ---- 강체 운동 (순수 함수) ----
      var tTilt = T.collapse + 0.12, tRel = 11.0, ALPHA = 0.55, GRAV = 11.0;
      var thR = 0.5 * ALPHA * (tRel - tTilt) * (tRel - tTilt), omR = ALPHA * (tRel - tTilt);
      var CREST = new V3(0, 68, 0), Rr = new M4().makeRotationAxis(AX, thR);
      var C0 = CREST.clone().sub(PH).applyMatrix4(Rr).add(PH);
      var VC0 = new V3().crossVectors(AX, C0.clone().sub(PH)).multiplyScalar(omR);
      function hingeTh(t) {
        if (t < T.collapse) return 0;
        var sh = 0.0022 * Math.sin((t - T.collapse) * 47) * (1 - ss(tTilt, tTilt + 0.4, t));
        return t < tTilt ? sh : sh + 0.5 * ALPHA * (t - tTilt) * (t - tTilt);
      }
      var _r = new M4();
      function rigid(out, th, pivRest, pivNow) {
        out.makeRotationAxis(AX, th);
        _v.copy(pivRest).applyMatrix4(out);
        out.setPosition(pivNow.x - _v.x, pivNow.y - _v.y, pivNow.z - _v.z);
        return out;
      }
      var _cn = new V3();
      function upperAt(t, out) {
        if (t < tRel) return rigid(out, hingeTh(t), PH, PH);
        var tau = t - tRel;
        _cn.copy(C0).addScaledVector(VC0, tau); _cn.y -= 0.5 * GRAV * tau * tau;
        return rigid(out, thR + omR * tau, CREST, _cn);
      }
      // 종탑 덩어리가 땅에 닿는 시각
      var tLandU = (function () {
        for (var tau = 0; tau < 8; tau += 0.02) {
          var c = C0.clone().addScaledVector(VC0, tau); c.y -= 0.5 * GRAV * tau * tau;
          var w = c.clone().applyMatrix4(TF);
          if (w.y < lib.groundH(w.x, w.z) + 7) return tRel + tau;
        }
        return tRel + 8;
      })();
      var upLand = (function () { var tau = tLandU - tRel, c = C0.clone().addScaledVector(VC0, tau); c.y -= 0.5 * GRAV * tau * tau; return c.applyMatrix4(TF); })();

      // ==================================================================
      // 7. 왼쪽 먼 성문 폐허
      // ==================================================================
      var GATE = { x: -103, z: -133 }, GTH = Math.atan2(0 - GATE.x, 2 - GATE.z), GF = frame(GATE.x, 0, GATE.z, GTH);
      function gg(lx, lz) { var p = new V3(lx, 0, lz).applyMatrix4(GF); return lib.terrainH(p.x, p.z); }
      SG.F.copy(GF); BB.F.copy(GF); WB.F.copy(GF);
      var rg = lib.rng(2024), Y0G = -1e9;
      [[-21, -6], [21, -6], [-21, 6], [21, 6], [0, 0]].forEach(function (p) { Y0G = Math.max(Y0G, gg(p[0], p[1])); });
      var gL = towerSq(SG, BB, WB, { x: -16, z: 0, y0: Y0G, footY: Y0G - 14, w: 13, st: [28, 16, 10], spire: 26, seed: 71 });
      var gRt = towerSq(SG, BB, WB, { x: 16, z: 0, y0: Y0G, footY: Y0G - 14, w: 13, st: [26, 14, 9], broken: true, seed: 72 });
      SG.emit(G.aband, M(0, Y0G - 4, 0, 10.4, 13.6, 6.5));
      SG.emit(G.aband, M(0, Y0G - 4, 2.6, 11.6, 13.9, 2.2));
      box(SG, -4, Y0G + 41, 0, 9, 4, 6.5);                       // 아치 위에 남은 벽 조각
      box(SG, -8.5, Y0G + 36, 0, 4, 10, 6.5);
      merlonLine(SG, -9.5, 2.6, 0.5, 2.6, Y0G + 45, 0.7, rg);
      [-1, 1].forEach(function (sd) {
        box(SG, sd * 6.5, Y0G - 3, 9, 6, 7, 6);
        statue(SG, sd * 6.5, Y0G + 4, 9, 0, 17);
      });
      for (i = 0; i < 26; i++) SG.emit(G.rock, M(14 + (rg() - 0.3) * 18, Y0G - 0.6, (rg() - 0.5) * 18, 1 + rg() * 2.4, 0.8 + rg() * 1.6, 1 + rg() * 2.2, rg() * 6, rg(), rg()));
      chain(new V3(-9.6, Y0G + 30, 3.4).applyMatrix4(GF), new V3(-1.5, Y0G + 6, 4.2).applyMatrix4(GF), 1.5, 2.8);
      SG.F.identity(); BB.F.identity(); WB.F.identity();
      var gateFires = [[-3, Y0G + 0.1, 1, 4.5, 7.5], [4, Y0G + 0.1, -1, 3.2, 5.2]];
      gateFires.forEach(function (f) { var p = new V3(f[0], f[1], f[2]).applyMatrix4(GF); fireList.push([p.x, p.y, p.z, f[3], f[4], 'w']); });

      // ==================================================================
      // 8. 오른쪽 중경 폐허 (40~90m, 길목과 협곡 사이)
      // ==================================================================
      var rr = lib.rng(555);
      function okSite(x, z) { var rv = lib.ravineAt(x, z); return rv.d > 10.5 && Math.sqrt(x * x + (z - 2) * (z - 2)) > 30 && x > 9; }
      function siteFrame(x, z) { return frame(x, lib.terrainH(x, z), z, Math.atan2(0 - x, 2 - z)); }
      function rubble(b, n, rad, s) { for (var q = 0; q < n; q++) { var a = rr() * PI * 2, d = rad * Math.sqrt(rr()); b.emit(G.rock, M(Math.cos(a) * d, -0.4, Math.sin(a) * d, s * (0.5 + rr()), s * (0.35 + rr() * 0.6), s * (0.5 + rr()), rr() * 6, rr(), rr())); } }
      // 쓰러진 거상
      if (okSite(20, -47)) {
        SR.F.copy(siteFrame(20, -47));
        box(SR, 9, -3, -1, 7.5, 7.5, 6.5); box(SR, 9, -3, -1, 9, 2.2, 8);
        box(SR, 8, 4.5, -1.5, 2.4, 3.2, 2.6, 0.2); box(SR, 10.4, 4.5, -0.6, 2.2, 1.6, 2.4, -0.1);
        // 옆으로 누운 몸통 (두건 쓴 망토), 떨어져 굴러간 머리, 깃털이 부채꼴로 부서진 날개
        var robeT = (function () { var g = new THREE.CylinderGeometry(2.2, 3.6, 1, 9, 3, false); lib.displace(g, function (v) { v.x *= 1 + 0.12 * Math.sin(v.y * 9 + v.z); }); return tplOf(g, true); })();
        SR.emit(robeT, M(-1, 2.2, -1, 1, 13, 1, -0.2, 0.15, 1.5));
        SR.emit(G.box, M(-8.5, 2.6, -2.2, 3.2, 5.6, 7.2, -0.2, 0.15, 1.45));
        var hoodT = (function () { var g = new THREE.ConeGeometry(2.6, 6.5, 9, 2, false); g.translate(0, 3.25, 0); return tplOf(g, true); })();
        SR.emit(hoodT, M(-16.5, 2.0, 3.5, 1, 1, 1, 0.9, 0.2, 1.2));
        SR.emit(G.rock, M(-15.2, 1.6, 3.0, 1.9, 2.1, 1.8, 0.4));
        for (var fe = 0; fe < 7; fe++) SR.emit(G.pyr, M(-4 + fe * 0.6, 0.6 + fe * 0.15, 8.5 - fe * 0.2, 0.9, 7 + fe * 1.4, 0.35, 0.7 - fe * 0.16, 0.08, 1.35 + fe * 0.05));
        rubble(SR, 22, 14, 1.1);
        fireList.push((function () { var p = new V3(-3, 0, 5).applyMatrix4(SR.F); return [p.x, lib.terrainH(p.x, p.z) - 0.1, p.z, 1.3, 2.4, 'n']; })());
      }
      // 부서진 아케이드
      if (okSite(26, -68)) {
        SR.F.copy(siteFrame(26, -68));
        [-12, -4, 4, 12].forEach(function (px, j) {
          var hh = j === 3 ? 9 : 15.5;
          box(SR, px, -3, 0, 1.9, hh + 3, 1.9);
          for (var c = 0; c < 4; c++) ocyl(SR, px + CR4[c][0] * 0.95, -3, CR4[c][1] * 0.95, 0.45, hh + 3);
          box(SR, px, 10.6, 0, 2.9, 0.8, 2.9);
          if (j < 2) pin(SR, px, hh, 0, 1.0);
        });
        SR.emit(G.apanel, M(-8, -1.5, 0, 4, 17.5 / 2.65, 1.6));
        SR.emit(G.apanel, M(0, -1.5, 0, 4, 17.5 / 2.65, 1.6));
        for (i = 0; i < 6; i++) box(SR, -11.5 + i * 2.6, 16, 0, 2.6, 0.6 + rr() * 3.5 * (1 - i / 7), 1.5);
        beam(SR, 4.9, 10.2, 0, 6.8, 13.4, 0, 1.4, 1.5);
        beam(SR, 11.1, 9.0, 0, 9.6, 11.0, 0, 1.4, 1.5);
        rubble(SR, 18, 6, 1.3);
        fireList.push((function () { var p = new V3(-6.5, 0, -3.5).applyMatrix4(SR.F); return [p.x, lib.terrainH(p.x, p.z) - 0.1, p.z, 1.8, 3.4, 'n']; })());
      }
      // 기둥들
      [[15, -60, 12.5], [37, -60, 8], [18, -79, 10], [41, -77, 6.5], [9.5, -52, 5]].forEach(function (c, j) {
        if (!okSite(c[0], c[1])) return;
        SR.F.copy(siteFrame(c[0], c[1]));
        box(SR, 0, -1, 0, 2.6, 2.0, 2.6);
        ocyl(SR, 0, 0.8, 0, 0.95, c[2]);
        if (j % 2 === 0) box(SR, 0, c[2] + 0.8, 0, 2.5, 0.9, 2.5);
        SR.emit(G.rock, M(0.2, c[2] + 0.6 + (j % 2 === 0 ? 0.9 : 0), 0, 1.0, 0.7, 0.9, j, 0.3, 0.2));
        rubble(SR, 5, 4, 0.8);
      });
      if (okSite(31, -55)) {                                        // 쓰러진 기둥 세 토막
        SR.F.copy(siteFrame(31, -55));
        for (i = 0; i < 3; i++) SR.emit(G.ocyl, M(-5 + i * 3.6, 0.7, i * 0.6, 0.95, 3.2, 0.95, 0.3 + i * 0.12, 0, PI / 2));
      }
      // 랜싯 창이 뚫린 벽
      if (okSite(33, -84)) {
        SR.F.copy(siteFrame(33, -84));
        SR.emit(G.apanel, M(-3.6, -2, 0, 3.6, 21 / 2.65, 1.8));
        SR.emit(G.apanel, M(3.6, -2, 0, 3.6, 17 / 2.65, 1.8));
        for (i = 0; i < 4; i++) box(SR, -6 + i * 3, 17 + (i < 2 ? 2 : -2), 0, 3, 0.8 + rr() * 2.6, 1.8);
        box(SR, -7.8, -2, 0, 1.6, 22, 2.6); box(SR, 7.6, -2, 0, 1.6, 17, 2.6);
        rubble(SR, 12, 7, 1.0);
      }
      SR.F.identity();

      // ==================================================================
      // 9. 정적 메시
      // ==================================================================
      var winA = winMat();
      var meshes = [new THREE.Mesh(SB.geo(), stoneMat), new THREE.Mesh(SR.geo(), stoneMat), new THREE.Mesh(SG.geo(), stoneMat),
        new THREE.Mesh(BB.geo(), bronzeMat), new THREE.Mesh(WB.geo(), winA)];
      meshes.forEach(function (m) { scene.add(m); });

      // 사슬 (고리 인스턴스)
      var links = [];
      chainList.forEach(function (c) {
        var len = c.p0.distanceTo(c.p1), n = Math.max(2, Math.round(len / (c.link * 0.78)));
        for (var q = 0; q <= n; q++) {
          var u = q / n, p = c.p0.clone().lerp(c.p1, u); p.y -= c.sag * 4 * u * (1 - u);
          var u2 = Math.min(1, u + 0.01), p2 = c.p0.clone().lerp(c.p1, u2); p2.y -= c.sag * 4 * u2 * (1 - u2);
          var u1 = Math.max(0, u - 0.01), p1 = c.p0.clone().lerp(c.p1, u1); p1.y -= c.sag * 4 * u1 * (1 - u1);
          var d = p2.sub(p1).normalize(), qq = new Q4().setFromUnitVectors(new V3(1, 0, 0), d);
          if (q % 2) qq.multiply(new Q4().setFromAxisAngle(new V3(1, 0, 0), PI / 2));
          links.push(new M4().compose(p, qq, new V3(c.link * 0.42, c.link * 0.24, c.link * 0.3)));
        }
      });
      var chainMesh = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.26, 5, 10), ironMat, links.length);
      links.forEach(function (m, q) { chainMesh.setMatrixAt(q, m); });
      chainMesh.frustumCulled = false; scene.add(chainMesh);

      // ==================================================================
      // 10. 돌덩이 (인스턴스) — 미리 계산한 포물선 궤적
      // ==================================================================
      var chunks = [], rk = lib.rng(31337);
      function addChunk(o) {
        // o: rel, p (world), v (world), s (V3), q0, spin, g, pre (해제 전에도 보인다), floorFn
        o.axis = new V3(rk() - 0.5, rk() - 0.5, rk() - 0.5).normalize();
        o.spin = o.spin !== undefined ? o.spin : 0.6 + rk() * 2.2;
        o.g = o.g || 9.8;
        var rad = Math.max(o.s.x, o.s.y, o.s.z) * 0.6, tL = 9, P = new V3();
        for (var tau = 0.02; tau < 9; tau += 0.02) {
          P.copy(o.p).addScaledVector(o.v, tau); P.y -= 0.5 * o.g * tau * tau;
          var fl = lib.groundH(P.x, P.z);
          if (o.floorFn) fl = Math.max(fl, o.floorFn(P));
          if (P.y - rad * 0.5 < fl) { tL = tau; break; }
        }
        o.tL = tL; P.copy(o.p).addScaledVector(o.v, tL); P.y -= 0.5 * o.g * tL * tL;
        o.land = P.clone(); o.lava = lib.terrainH(P.x, P.z) < lib.lavaH(P.x, P.z) - 0.05 && !(o.floorFn && o.floorFn(P) > lib.groundH(P.x, P.z));
        chunks.push(o);
        return o;
      }
      var _tp = new V3();
      function stumpFloor(P) { _tp.copy(P).applyMatrix4(TFinv); return Math.abs(_tp.x) < 5.6 && Math.abs(_tp.z) < 5.6 ? gT + CRK + 0.5 : -1e9; }
      // (가) 아랫 꼭대기가 부서진 조각 64개
      var lowCenterW = new V3(0, CRK + 7, 0).applyMatrix4(rigid(new M4(), thR, PH, PH)).applyMatrix4(TF);
      (function () {
        var Hr = rigid(new M4(), thR, PH, PH), qR = new Q4().setFromAxisAngle(AX, thR), qW = TQ.clone().multiply(qR);
        for (var a = 0; a < 4; a++) for (var b = 0; b < 4; b++) for (var c = 0; c < 4; c++) {
          var pl = new V3((a - 1.5) * 2.4 + (rk() - 0.5) * 0.8, CRK + 1.75 + b * 3.5 + (rk() - 0.5) * 0.8, (c - 1.5) * 2.4 + (rk() - 0.5) * 0.8);
          var pr = pl.clone().applyMatrix4(Hr), vl = new V3().crossVectors(AX, pr.clone().sub(PH)).multiplyScalar(omR);
          var out = pr.clone().sub(new V3(0, CRK + 7, 0)).applyMatrix4(Hr).normalize();
          vl.addScaledVector(new V3(pl.x, 0, pl.z).normalize(), 1.5 + rk() * 4).add(new V3((rk() - 0.5) * 2, rk() * 2.5, (rk() - 0.5) * 2));
          var shell = (a === 0 || a === 3 || c === 0 || c === 3);
          addChunk({ rel: tRel + rk() * 0.08 * b, p: pr.applyMatrix4(TF), v: vl.applyQuaternion(TQ), s: new V3(1.2 + rk() * 0.9, 1.3 + rk() * 1.2, 1.2 + rk() * 0.9).multiplyScalar(shell ? 1.0 : 0.85),
            q0: qW.clone(), pre: false, g: GRAV, heat: true, floorFn: stumpFloor });
        }
      })();
      // (나) 균열에서 떨어져 나가는 작은 조각 (9.9 ~ 11.3초)
      for (i = 0; i < 22; i++) {
        var fc = Math.floor(rk() * 4) % 4, fry = fc * PI / 2, fnx = Math.sin(fry), fnz = Math.cos(fry), tt = (rk() - 0.5) * 9;
        var spl = new V3(fnx * 5.2 + Math.cos(fry) * tt, CRK - 1.5 + rk() * 3, fnz * 5.2 - Math.sin(fry) * tt);
        var svl = new V3(fnx * (1.5 + rk() * 3) + (rk() - 0.5), rk() * 1.5, fnz * (1.5 + rk() * 3) + (rk() - 0.5));
        addChunk({ rel: T.collapse + 0.04 + Math.pow(rk(), 1.6) * 1.4, p: spl.applyMatrix4(TF), v: svl.applyQuaternion(TQ), s: new V3(0.5 + rk() * 0.8, 0.4 + rk() * 0.7, 0.5 + rk() * 0.8),
          q0: TQ.clone(), pre: false, heat: true });
      }
      // (다) 성채 오른쪽 날개의 부서진 탑 R2 — 7~12.4초 동안 하나씩 떨어진다
      for (i = 0; i < 14; i++) {
        var fs = i % 4, fr2 = fs * PI / 2, ox = (rk() - 0.5) * 10;
        var pl2 = new V3(tR2.x + Math.sin(fr2) * 6.0 + Math.cos(fr2) * ox, tR2.top - 4 - rk() * 7, tR2.z + Math.cos(fr2) * 6.0 - Math.sin(fr2) * ox);
        addChunk({ rel: 7.1 + i * 0.38 + rk() * 0.25, p: cW(pl2.x, pl2.y, pl2.z), v: new V3(Math.sin(fr2) * (0.6 + rk()), 0.4 + rk(), Math.cos(fr2) * (0.6 + rk())).applyAxisAngle(AY, TH),
          s: new V3(0.9 + rk() * 1.2, 0.8 + rk(), 0.9 + rk() * 1.2), q0: new Q4().setFromAxisAngle(AY, TH + rk()), pre: true, spin: 0.5 + rk() });
      }
      // (라) 왼쪽 성문 폐허의 부서진 탑 — 7~11.8초
      for (i = 0; i < 12; i++) {
        var gs = [0, 1, 3][i % 3], gr = gs * PI / 2, gox = (rk() - 0.5) * 10;
        var pg = new V3(gRt.x + Math.sin(gr) * 6.0 + Math.cos(gr) * gox, gRt.top - 2 - rk() * 5, gRt.z + Math.cos(gr) * 6.0 - Math.sin(gr) * gox).applyMatrix4(GF);
        addChunk({ rel: 7.0 + i * 0.4 + rk() * 0.25, p: pg, v: new V3(Math.sin(gr) * (0.6 + rk()), 0.3 + rk(), Math.cos(gr) * (0.6 + rk())).applyAxisAngle(AY, GTH),
          s: new V3(1.0 + rk() * 1.3, 0.9 + rk(), 1.0 + rk() * 1.3), q0: new Q4().setFromAxisAngle(AY, GTH + rk()), pre: true, spin: 0.5 + rk() });
      }
      var chunkMesh = new THREE.InstancedMesh(G.rockGeo, chunkMat, chunks.length);
      chunkMesh.frustumCulled = false; chunkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(chunkMesh);
      var _cp = new V3(), _cq = new Q4(), _cs = new V3(), _ca = new Q4(), _cm = new M4(), ZERO = new V3(0, 0, 0);
      function updateChunks(t) {
        for (var q = 0; q < chunks.length; q++) {
          var c = chunks[q], tau = t - c.rel;
          if (tau < 0) {
            if (c.pre) _cm.compose(c.p, c.q0, c.s); else _cm.compose(c.p, c.q0, ZERO);
          } else {
            var tt2 = Math.min(tau, c.tL);
            _cp.copy(c.p).addScaledVector(c.v, tt2); _cp.y -= 0.5 * c.g * tt2 * tt2;
            _ca.setFromAxisAngle(c.axis, c.spin * tt2); _cq.copy(_ca).multiply(c.q0);
            _cs.copy(c.s);
            if (tau > c.tL) {
              var sk = tau - c.tL;
              if (c.lava) { _cp.y -= sk * 1.6; _cs.multiplyScalar(Math.max(0, 1 - sk / 1.4)); }
              else if (c.heat) _cp.y -= Math.min(sk, 1) * 0.25;
            }
            _cm.compose(_cp, _cq, _cs);
          }
          chunkMesh.setMatrixAt(q, _cm);
        }
        chunkMesh.instanceMatrix.needsUpdate = true;
      }

      // ==================================================================
      // 11. 먼지 · 연기 (빌보드 인스턴스 30장) 와 불티 (점 입자)
      // ==================================================================
      var dust = [];
      function addDust(p, birth, v, life, s0, s1, rise, asp, opa, heat) { dust.push([p.x, p.y, p.z, birth, v.x, v.y, v.z, life, s0, s1, rk(), rise, asp || 1, opa || 1, heat || 0]); }
      var crackW = new V3(0, CRK, 0).applyMatrix4(TF), camSide = new V3(0, 0, 1).applyQuaternion(TQ);
      for (i = 0; i < 5; i++) {
        var a5 = (i / 5) * PI * 2, pc = new V3(Math.sin(a5) * 6, CRK + (rk() - 0.5) * 2, Math.cos(a5) * 6).applyMatrix4(TF);
        addDust(pc, T.collapse + 0.03 + i * 0.09, new V3(Math.sin(a5) * 3, 0.5, Math.cos(a5) * 3).applyQuaternion(TQ), 5.5, 5, 17, 0.6, 1, 0.75, 1);
      }
      for (i = 0; i < 9; i++) {
        var a9 = rk() * PI * 2, pb = lowCenterW.clone().add(new V3(Math.sin(a9) * 4, (rk() - 0.5) * 8, Math.cos(a9) * 4));
        addDust(pb, tRel - 0.02 + rk() * 0.15, new V3(Math.sin(a9) * (4 + rk() * 5), -1 + rk() * 3, Math.cos(a9) * (4 + rk() * 5)).add(Fw.clone().multiplyScalar(4)), 6, 9, 30, 0.4, 1, 0.85, 1);
      }
      for (i = 0; i < 4; i++) {                                     // 아래로 쏟아진 잔해의 흙먼지
        var ab = (i / 4 - 0.4) * 2.2, pd = new V3(Math.sin(ab) * 10 + Fl.x * 8, 2, Math.cos(ab) * 10 + Fl.z * 8 + 4).applyMatrix4(TF);
        pd.y = lib.groundH(pd.x, pd.z) + 2;
        addDust(pd, tRel + 1.6 + i * 0.12, new V3(Math.sin(ab) * 3, 1.5, Math.cos(ab) * 3), 6, 10, 32, 2.6, 1, 0.9, 0.4);
      }
      addDust(upLand.clone().setY(lib.groundH(upLand.x, upLand.z) + 3), tLandU, new V3(0, 2, 0), 6, 14, 44, 3.5, 1, 0.95, 0.6);
      [cW(tR2.x, tR2.top - 3, tR2.z), cW(tR2.x - 3, tR2.top - 6, tR2.z + 4)].forEach(function (p, j) {
        addDust(p, 7.3 + j * 2.4, new V3(1.2, 0.8, -0.5), 6.5, 6, 18, 1.4, 1, 0.55, 0.5);
      });
      addDust(new V3(gRt.x, gRt.top - 2, gRt.z).applyMatrix4(GF), 7.6, new V3(1.0, 0.8, 0.2), 7, 6, 20, 1.3, 1, 0.5, 0.3);
      addDust(new V3(gRt.x + 2, gRt.top - 4, gRt.z + 3).applyMatrix4(GF), 9.9, new V3(-0.6, 0.6, 0.5), 7, 5, 16, 1.2, 1, 0.45, 0.2);
      // 성채 밑동에 고인 낮은 연무 (정적)
      [[-30, 30, 2.5], [22, 26, 2.2], [15, -28, 2.2], [-60, 24, 2.0]].forEach(function (h) {
        var p = cW(h[0], 0, h[1]); p.y = lib.terrainH(p.x, p.z) + 6;
        addDust(p, -100, new V3(0, 0, 0), 1000, 42, 42, 0, h[2], 0.5, 0);
      });
      var ND = dust.length;
      var dg = new THREE.InstancedBufferGeometry(), dpl = new THREE.PlaneGeometry(1, 1);
      dg.index = dpl.index; dg.setAttribute('position', dpl.attributes.position); dg.setAttribute('uv', dpl.attributes.uv);
      var dA = new Float32Array(ND * 4), dB = new Float32Array(ND * 4), dC = new Float32Array(ND * 4), dD = new Float32Array(ND * 4);
      dust.forEach(function (d, q) {
        dA.set([d[0], d[1], d[2], d[3]], q * 4); dB.set([d[4], d[5], d[6], d[7]], q * 4);
        dC.set([d[8], d[9], d[10], d[11]], q * 4); dD.set([d[12], d[13], d[14], 0], q * 4);
      });
      dg.setAttribute('aA', new THREE.InstancedBufferAttribute(dA, 4)); dg.setAttribute('aB', new THREE.InstancedBufferAttribute(dB, 4));
      dg.setAttribute('aC', new THREE.InstancedBufferAttribute(dC, 4)); dg.setAttribute('aD', new THREE.InstancedBufferAttribute(dD, 4));
      dg.instanceCount = ND;
      var dustMat = new THREE.ShaderMaterial({
        uniforms: Object.assign({ uT: { value: 0 }, uTex: { value: lib.smokeTexture() }, uGlow: { value: 0 }, uRim: { value: 0 }, uLit: { value: 0 } }, lib.fogUniforms()),
        vertexShader: [
          'attribute vec4 aA, aB, aC, aD; uniform float uT;',
          'varying vec2 vUv; varying float vAlpha, vHeat, vSeed; varying vec3 vW;',
          'void main(){',
          '  float age = uT - aA.w, life = aB.w, k = clamp(age / life, 0.0, 1.0);',
          '  float live = step(0.0, age) * step(age, life);',
          '  vec3 p = aA.xyz + aB.xyz * (1.0 - exp(-age * 0.7)) / 0.7;',
          '  p.y += aC.w * age; p += vec3(1.1, 0.0, -0.4) * age * 0.6 * step(0.5, aC.w);',
          '  float size = mix(aC.x, aC.y, 1.0 - pow(1.0 - k, 2.5));',
          '  float rot = aC.z * 6.2831 + age * (aC.z - 0.5) * 0.35;',
          '  vec2 q = vec2(position.x * aD.x, position.y); q = mat2(cos(rot), sin(rot), -sin(rot), cos(rot)) * q;',
          '  if (aD.x > 1.01) q = vec2(position.x * aD.x, position.y);',
          '  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);',
          '  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);',
          '  vec3 w = p + (right * q.x + up * q.y) * size;',
          '  vUv = uv; vW = w; vSeed = aC.z;',
          '  vAlpha = live * smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.55, 1.0, k)) * aD.y;',
          '  vHeat = aD.z * exp(-age * 1.1);',
          '  gl_Position = live > 0.5 ? projectionMatrix * viewMatrix * vec4(w, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);',
          '}'].join('\n'),
        fragmentShader: ['uniform sampler2D uTex; uniform float uT, uGlow, uRim, uLit;',
          'varying vec2 vUv; varying float vAlpha, vHeat, vSeed; varying vec3 vW;', lib.NOISE_GLSL, lib.FOG_GLSL,
          'void main(){',
          '  vec2 uv = vUv + (vec2(svNoise(vUv * 3.0 + vSeed * 9.0 + uT * 0.15), svNoise(vUv * 3.0 - vSeed * 5.0 - uT * 0.12)) - 0.5) * 0.22;',
          '  float d = texture2D(uTex, uv).a * 1.9;',
          '  float alpha = clamp(d, 0.0, 1.0) * vAlpha;',
          '  vec3 c = mix(vec3(0.03, 0.022, 0.019), vec3(0.075, 0.055, 0.048), vUv.y) * (0.6 + 0.6 * uLit);',
          '  c += vec3(1.8, 0.45, 0.08) * vHeat * uGlow * (1.0 - vUv.y * 0.7) * (0.4 + d);',
          '  c += vec3(0.6, 0.14, 0.035) * uRim * clamp(1.2 - d, 0.0, 1.0) * 0.5;',
          '  float f = svFogFactor(vW);',
          '  gl_FragColor = vec4(mix(c, svFogColor, f * 0.85), alpha * (1.0 - 0.45 * f));',
          '}'].join('\n'),
        transparent: true, depthWrite: false
      });
      var dustMesh = new THREE.Mesh(dg, dustMat); dustMesh.frustumCulled = false; dustMesh.renderOrder = 2; scene.add(dustMesh);

      // 불티
      var EM = [];
      function addEmber(o, birth, v, life, grav, size) { EM.push([o.x, o.y, o.z, birth, v.x, v.y, v.z, life, rk(), grav, size || 1]); }
      for (i = 0; i < 150; i++) {
        var ea = rk() * PI * 2, eo = new V3(Math.sin(ea) * 5.4, CRK + (rk() - 0.5) * 1.5, Math.cos(ea) * 5.4).applyMatrix4(TF);
        addEmber(eo, T.collapse + Math.pow(rk(), 1.5) * 1.1, new V3(Math.sin(ea) * (2 + rk() * 6), rk() * 4, Math.cos(ea) * (2 + rk() * 6)).applyQuaternion(TQ), 1.4 + rk() * 1.8, 4, 1);
      }
      for (i = 0; i < 210; i++) {
        var eb = rk() * PI * 2, ebo = lowCenterW.clone().add(new V3((rk() - 0.5) * 9, (rk() - 0.5) * 12, (rk() - 0.5) * 9));
        addEmber(ebo, tRel + rk() * 0.25, new V3(Math.sin(eb) * (3 + rk() * 11), -2 + rk() * 9, Math.cos(eb) * (3 + rk() * 11)).add(Fw.clone().multiplyScalar(5)), 1.8 + rk() * 2.2, 5, 1.2);
      }
      chunks.forEach(function (c) {
        if (!c.lava || c.tL > 8) return;
        for (var q = 0; q < 6; q++) addEmber(c.land, c.rel + c.tL, new V3((rk() - 0.5) * 6, 3 + rk() * 7, (rk() - 0.5) * 6), 0.9 + rk() * 1.2, 9, 1.3);
      });
      for (i = 0; i < 40; i++) addEmber(cW(tR2.x + (rk() - 0.5) * 8, tR2.top - 6, tR2.z + (rk() - 0.5) * 8), 6.0 + rk() * 7, new V3(0.8 + rk(), 2 + rk() * 3, (rk() - 0.5)), 2.5 + rk() * 2, -0.3, 0.9);
      for (i = 0; i < 30; i++) addEmber(new V3((rk() - 0.5) * 12, Y0G + 1, (rk() - 0.5) * 6).applyMatrix4(GF), 5.0 + rk() * 8, new V3(0.5 + rk(), 2 + rk() * 3, (rk() - 0.5)), 2.5 + rk() * 2, -0.3, 1.1);
      var NE = EM.length, eO = new Float32Array(NE * 4), eV = new Float32Array(NE * 4), eS = new Float32Array(NE * 4);
      EM.forEach(function (e, q) { eO.set([e[0], e[1], e[2], e[3]], q * 4); eV.set([e[4], e[5], e[6], e[7]], q * 4); eS.set([e[8], e[9], e[10], 0], q * 4); });
      var eg = new THREE.BufferGeometry();
      eg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NE * 3), 3));
      eg.setAttribute('aO', new THREE.Float32BufferAttribute(eO, 4)); eg.setAttribute('aV', new THREE.Float32BufferAttribute(eV, 4)); eg.setAttribute('aS', new THREE.Float32BufferAttribute(eS, 4));
      var emberMat = new THREE.ShaderMaterial({
        uniforms: Object.assign({ uT: { value: 0 }, uGain: { value: 0 }, uScale: { value: 400 } }, lib.fogUniforms()),
        vertexShader: ['attribute vec4 aO, aV, aS; uniform float uT, uScale; varying float vA; varying vec3 vW;',
          'void main(){',
          '  float age = uT - aO.w, k = age / aV.w;',
          '  vec3 p = aO.xyz + aV.xyz * (1.0 - exp(-age * 0.9)) / 0.9; p.y -= 0.5 * aS.y * age * age;',
          '  p += vec3(sin(age * 3.0 + aS.x * 20.0), 0.0, cos(age * 2.3 + aS.x * 13.0)) * 0.35 * age;',
          '  vec4 mv = viewMatrix * vec4(p, 1.0); vW = p;',
          '  float live = step(0.0, age) * step(k, 1.0);',
          '  vA = live * (1.0 - k) * smoothstep(0.0, 0.04, age) * (0.6 + 0.4 * sin(age * 23.0 + aS.x * 50.0));',
          '  gl_PointSize = clamp(uScale * aS.z * (0.5 + aS.x) / -mv.z, 1.2, 7.0);',
          '  gl_Position = live > 0.5 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);',
          '}'].join('\n'),
        fragmentShader: ['uniform float uGain; varying float vA; varying vec3 vW;', lib.FOG_GLSL,
          'void main(){ vec2 c = gl_PointCoord - 0.5; float d = 1.0 - smoothstep(0.1, 0.5, length(c));',
          '  gl_FragColor = vec4(vec3(3.0, 0.85, 0.16) * d * vA * uGain * (1.0 - svFogFactor(vW) * 0.85), 1.0); }'].join('\n'),
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
      });
      var emberPts = new THREE.Points(eg, emberMat); emberPts.frustumCulled = false; scene.add(emberPts);

      // ==================================================================
      // 12. 불꽃 (공용 'arch' 그룹, 20개 이하)
      // ==================================================================
      // 앞의 6개는 성채 지역 좌표 (왼쪽 날개 3, 오른쪽 날개 3), 나머지는 월드 좌표
      var ff = lib.rng(88);
      var fireMeshes = fireList.slice(0, 20).map(function (f, q) {
        var p = q < 6 ? cW(f[0], f[1], f[2]) : new V3(f[0], f[1], f[2]);
        return ctx.fire.add({ x: p.x, y: p.y, z: p.z, w: f[3], h: f[4], seed: q * 1.91 + ff() * 5, intensity: 1.0, group: 'arch' });
      });

      // ==================================================================
      // 13. 매 프레임
      // ==================================================================
      var _um = new M4();
      return {
        update: function (t, s) {
          var rf = s.revealFar;
          U_TIME.value = t;
          winA.uniforms.uGain.value = rf * (1 + 0.22 * s.voice + 0.3 * s.emphasis + 0.08 * Math.min(s.redLight, 2));
          U_PULSE.value = 0.4 * s.voice + 0.5 * s.emphasis;
          U_RIMK.value = 0.1 * rf + 1.5 * s.eruption + 0.35 * s.lightning + 0.25 * s.explosion;
          U_LAVA.value = rf * (0.85 + 0.15 * n1(t * 1.7 + 3.0));
          bronzeMat.emissiveIntensity = rf * (0.12 + 0.45 * s.eruption + 0.25 * s.lightning);
          ironMat.emissiveIntensity = rf * (0.25 + 0.6 * s.eruption);

          // 무너지는 탑
          var dt = t - T.collapse;
          var crack = dt < 0 ? 0 : Math.min(1, dt / 0.22) * (1 - 0.55 * ss(tRel + 0.6, tRel + 3.5, t));
          var fk = 0.85 + 0.15 * n1(t * 9.0 + 2.0);
          var TU = towerMat.userData.U;
          TU.uArCrack.value = crack * rf * fk;
          TU.uArOpen.value = ss(tTilt, tRel, t);
          var heat = dt < 0 ? 0 : Math.min(1, dt / 0.4) * (1 - 0.7 * ss(tRel + 1, tRel + 6, t));
          hotStump.uniforms.uHeat.value = heat * rf;
          hotLow.uniforms.uHeat.value = heat * rf;
          hotUp.uniforms.uHeat.value = ss(tRel - 0.05, tRel + 0.2, t) * rf * (1 - 0.6 * ss(tRel + 1, tRel + 5, t));
          chunkMat.userData.U.uArHeat.value = rf * (dt < 0 ? 0 : 0.4 * (1 - ss(tRel, tRel + 4, t)) + 0.1);
          lowG.visible = t < tRel;
          if (lowG.visible) { rigid(lowG.matrix, hingeTh(t), PH, PH); lowG.matrixWorldNeedsUpdate = true; }
          upG.visible = t < tLandU;
          if (upG.visible) { upperAt(t, upG.matrix); upG.matrixWorldNeedsUpdate = true; }
          lowWinMat.uniforms.uGain.value = rf * (1 - 0.7 * ss(T.collapse, T.collapse + 1.0, t));
          upWinMat.uniforms.uGain.value = rf * (1 - 0.85 * ss(tRel - 0.3, tRel + 0.8, t)) * (1 + 0.6 * crack * (1 - ss(tTilt, tRel, t)));
          crackLight.intensity = rf * (3.2 * crack * fk + 6.0 * lib.pulse(t, tRel, 0.06, 0.9));
          updateChunks(t);

          dustMat.uniforms.uT.value = t; dustMat.uniforms.uGlow.value = rf;
          dustMat.uniforms.uRim.value = s.eruption + 0.25 * s.lightning; dustMat.uniforms.uLit.value = rf;
          emberMat.uniforms.uT.value = t; emberMat.uniforms.uGain.value = rf;
          emberMat.uniforms.uScale.value = 300 * ctx.renderer.getPixelRatio();

          // 깨진 탑 R2 의 큰 불: 숨 쉬듯 일렁인다
          if (fireMeshes[3]) fireMeshes[3].userData.svGain = 1.0 + 0.3 * n1(t * 1.3 + 4.0);
          if (fireMeshes[4]) fireMeshes[4].userData.svGain = 0.9 + 0.3 * n1(t * 1.7 + 9.0);
        }
      };
    }
  });
})();
