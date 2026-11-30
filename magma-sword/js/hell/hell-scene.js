/*
 * hell-scene.js — 지옥 컷신의 3D 공간 (지형, 용암, 하늘, 화산, 거대한 팔, 불, 연기, 불티, 그림자 존재)
 * 모든 형상은 코드로 만든다 (배경 이미지 없음). 타임라인은 hell-cinematic.js 가 담당한다.
 *
 *   Hell.buildWorld() -> { scene, camera, update(t, s) }
 *     s = { flameAll, flameWall, presence, entityZ, eye, speak, redLight, smokeThin }
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, Hell = global.Hell = global.Hell || {};

  var LAVA_Y = -1.2, FOG_COLOR = 0x140302, FOG_DENSITY = 0.0125;

  // ------------------------------------------------------------------
  // 노이즈 (JS / GLSL)
  // ------------------------------------------------------------------
  function hash2(x, y) { var s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
  function vnoise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, oct) {
    var s = 0, a = 0.5;
    for (var i = 0; i < oct; i++) { s += a * vnoise(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 9.2; a *= 0.5; }
    return s;
  }
  function sstep(a, b, x) { var t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var NOISE_GLSL = [
    'float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }',
    'float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }'
  ].join('\n');
  var FOG_GLSL = 'uniform vec3 uFogColor; uniform float uFogDensity;\nfloat fogAmount(float d){ return 1.0 - exp(-d * d * uFogDensity * uFogDensity); }';
  function fogUniforms() { return { uFogColor: { value: new THREE.Color(FOG_COLOR) }, uFogDensity: { value: FOG_DENSITY } }; }

  // ------------------------------------------------------------------
  // 절차적 텍스처
  // ------------------------------------------------------------------
  function canvasTex(w, h, draw, repeat) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c);
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
    return t;
  }
  function rockTexture(repeat) {
    return canvasTex(256, 256, function (g) {
      var r = rng(7);
      g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
      for (var i = 0; i < 3200; i++) {
        var v = 60 + Math.floor(r() * 150), s = 2 + r() * 10;
        g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.35)'; g.fillRect(r() * 256, r() * 256, s, s * (0.5 + r()));
      }
      g.strokeStyle = 'rgba(15,15,15,0.8)';
      for (var k = 0; k < 40; k++) {
        g.lineWidth = 0.6 + r() * 2; g.beginPath();
        var x = r() * 256, y = r() * 256; g.moveTo(x, y);
        for (var j = 0; j < 6; j++) { x += (r() - 0.5) * 60; y += (r() - 0.5) * 60; g.lineTo(x, y); }
        g.stroke();
      }
    }, repeat);
  }
  function crackTexture(repeat) {           // 검은 바탕 위의 달아오른 균열 (발광 맵)
    return canvasTex(256, 512, function (g) {
      var r = rng(31);
      g.fillStyle = '#000'; g.fillRect(0, 0, 256, 512);
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (var k = 0; k < 22; k++) {
        var x = r() * 256, y = r() * 512, pts = [[x, y]];
        for (var j = 0; j < 7; j++) { x += (r() - 0.5) * 60; y += 20 + r() * 50; pts.push([x, y]); }
        [[9, 'rgba(160,20,0,0.35)'], [4, 'rgba(255,70,10,0.8)'], [1.4, 'rgba(255,200,120,1)']].forEach(function (st) {
          g.lineWidth = st[0]; g.strokeStyle = st[1]; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
          for (var i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
          g.stroke();
        });
      }
    }, repeat);
  }
  var glowTex = null, smokeTex = null;
  function glowTexture() {
    return glowTex || (glowTex = canvasTex(128, 128, function (g) {
      var gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    }));
  }
  function smokeTexture() {
    return smokeTex || (smokeTex = canvasTex(256, 256, function (g) {
      var r = rng(5);
      for (var i = 0; i < 26; i++) {
        var a = r() * 6.28, d = r() * 62, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, rad = 34 + r() * 40;
        var gr = g.createRadialGradient(x, y, 0, x, y, rad);
        gr.addColorStop(0, 'rgba(255,255,255,0.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
      }
    }));
  }

  // ------------------------------------------------------------------
  // 지형 — 플레이어가 선 길목은 평탄하고, 주변은 갈라져 용암이 드러난다
  // ------------------------------------------------------------------
  function terrainH(x, z) {
    var zc = Math.max(-30, Math.min(4, z)), r = Math.sqrt(x * x + (z - zc) * (z - zc));   // 길목(선분)까지의 거리
    var flat = sstep(4, 20, r), dist = Math.sqrt(x * x + z * z);
    var base = (fbm(x * 0.045 + 3.1, z * 0.045 + 7.7, 5) - 0.47) * 10;
    var detail = (fbm(x * 0.22, z * 0.22, 3) - 0.5) * 0.9;
    return base * flat + detail * (0.25 + 0.75 * flat) + sstep(55, 125, dist) * 16 * fbm(x * 0.02 + 40, z * 0.02, 3) + 0.15;
  }
  function buildTerrain() {
    var geo = new THREE.PlaneGeometry(280, 280, 220, 220); geo.rotateX(-Math.PI / 2);
    var p = geo.attributes.position, heat = new Float32Array(p.count);
    for (var i = 0; i < p.count; i++) {
      var h = terrainH(p.getX(i), p.getZ(i));
      p.setY(i, h);
      heat[i] = sstep(LAVA_Y + 1.3, LAVA_Y + 0.05, h) * 0.85;          // 용암 가장자리는 달아오른다
    }
    geo.setAttribute('heat', new THREE.BufferAttribute(heat, 1));
    geo.computeVertexNormals();
    var mat = new THREE.MeshStandardMaterial({ color: 0x150e0c, roughness: 0.95, metalness: 0.03, bumpMap: rockTexture([70, 70]), bumpScale: 0.12 });
    mat.onBeforeCompile = function (sh) {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float heat;\nvarying float vHeat;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeat = heat;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHeat;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.8, 0.1, 0.01) * vHeat * vHeat;');
    };
    return new THREE.Mesh(geo, mat);
  }
  function buildLava(time) {
    var mat = new THREE.ShaderMaterial({
      uniforms: Object.assign({ uTime: time }, fogUniforms()),
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: [
        'uniform float uTime; varying vec3 vW;', NOISE_GLSL, FOG_GLSL,
        'void main(){',
        '  vec2 p = vW.xz * 0.13;',
        '  float warp = fbm(p * 1.7 - uTime * 0.025);',
        '  float n = fbm(p + vec2(uTime * 0.03, uTime * 0.018) + warp * 0.9);',
        '  float crust = smoothstep(0.40, 0.58, n);',
        '  vec3 col = mix(vec3(1.5, 0.3, 0.02), vec3(0.035, 0.006, 0.003), crust);',
        '  col += vec3(1.3, 0.7, 0.15) * smoothstep(0.36, 0.24, n);',
        '  col *= 0.85 + 0.15 * sin(uTime * 1.7 + n * 20.0);',
        '  float f = fogAmount(length(vW - cameraPosition));',
        '  gl_FragColor = vec4(mix(col, uFogColor, f), 1.0);',
        '}'
      ].join('\n')
    });
    var m = new THREE.Mesh(new THREE.PlaneGeometry(280, 280), mat);
    m.rotation.x = -Math.PI / 2; m.position.y = LAVA_Y;
    return m;
  }
  function buildSky(time) {
    var mat = new THREE.ShaderMaterial({
      uniforms: { uTime: time, uBolt: { value: 0 } }, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform float uTime, uBolt; varying vec3 vP;', NOISE_GLSL,
        'void main(){',
        '  vec3 d = normalize(vP); float h = d.y;',
        '  vec3 col = mix(vec3(0.42, 0.055, 0.018), vec3(0.012, 0.006, 0.01), smoothstep(-0.06, 0.42, h));',
        '  col += vec3(0.025, 0.035, 0.055) * smoothstep(0.35, 1.0, h);',                       // 꼭대기의 푸르스름한 재
        '  vec2 q = d.xz / (abs(h) + 0.28);',
        '  float cl = fbm(q * 1.6 + vec2(uTime * 0.012, 0.0));',
        '  float band = smoothstep(0.0, 0.2, h) * (1.0 - smoothstep(0.3, 0.95, h));',
        '  col = mix(col, vec3(0.006, 0.003, 0.004), smoothstep(0.45, 0.75, cl) * band * 0.9);', // 검은 연기 구름
        '  col += vec3(0.5, 0.07, 0.02) * smoothstep(0.55, 0.3, cl) * band * 0.35;',            // 아래에서 비친 붉은 빛
        '  float vein = smoothstep(0.02, 0.0, abs(fbm(q * 2.3 + 7.0) - 0.5)) * band;',          // 구름 속을 달리는 붉은 번개 줄기
        '  col += (vec3(1.3, 0.16, 0.04) * smoothstep(0.7, 0.25, cl) * band * 0.9 + vec3(3.0, 0.5, 0.15) * vein) * uBolt;',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });
    var m = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), mat);
    m.frustumCulled = false;
    return m;
  }

  function displace(geo, fn) {
    var p = geo.attributes.position, v = new THREE.Vector3();
    for (var i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z); }
    geo.computeVertexNormals();
    return geo;
  }
  // 먼 곳의 화산 지형: 뒤틀린 바위 첨탑들 + 분화구가 타오르는 화산
  function buildFarLandscape(scene, lights) {
    var r = rng(91), mat = new THREE.MeshStandardMaterial({ color: 0x0d0807, roughness: 1, metalness: 0 });
    for (var i = 0; i < 34; i++) {
      var a = r() * Math.PI * 2, d = 48 + r() * 85, h = 16 + r() * 52 * (d / 130), rad = 3 + r() * 7;
      var geo = new THREE.ConeGeometry(rad, h, 9, 7);
      (function (seed, rad, h) {
        displace(geo, function (v) {
          var f = 1 - (v.y + h / 2) / h, n = vnoise(v.x * 0.35 + seed, v.y * 0.18 + v.z * 0.35);
          v.x += (n - 0.5) * rad * 0.9 * f + Math.sin(v.y * 0.21 + seed) * rad * 0.25;
          v.z += (vnoise(v.z * 0.35 + seed * 2, v.y * 0.2) - 0.5) * rad * 0.9 * f;
        });
      })(i * 13.7, rad, h);
      var m = new THREE.Mesh(geo, mat), x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.abs(x) < 14 && z < 0 && z > -70) x += x < 0 ? -18 : 18;      // 정면 길목은 비워 둔다
      m.position.set(x, terrainH(x, z) + h / 2 - 3, z); m.rotation.y = r() * 6;
      m.rotation.z = (r() - 0.5) * 0.25;
      scene.add(m);
    }
    // 화산 (오른쪽 먼 곳)
    var vx = 46, vz = -84, vh = 46;
    var vg = new THREE.CylinderGeometry(7, 38, vh, 28, 8, true);
    displace(vg, function (v) { var n = fbm(v.x * 0.08 + 5, v.z * 0.08 + v.y * 0.05, 3); v.x *= 0.85 + n * 0.4; v.z *= 0.85 + n * 0.4; });
    var vol = new THREE.Mesh(vg, mat); vol.position.set(vx, vh / 2 - 4, vz); scene.add(vol);
    var crater = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color().setRGB(1.5, 0.3, 0.04), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7, fog: false }));
    crater.scale.set(26, 16, 1); crater.position.set(vx, vh - 2, vz); scene.add(crater);
    var streams = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 38.2, vh, 28, 1, true), new THREE.MeshBasicMaterial({
      map: crackTexture([5, 1]), color: new THREE.Color().setRGB(1.2, 0.4, 0.15), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0.4
    }));
    streams.position.copy(vol.position); scene.add(streams);                 // 산비탈을 타고 흐르는 용암 줄기
    lights.push({ light: null, crater: crater });
    return { vx: vx, vz: vz, top: vh - 4 };
  }

  // ------------------------------------------------------------------
  // 불 — 노이즈 셰이더로 타오르는 빌보드
  // ------------------------------------------------------------------
  var fireGeo = null;
  function makeFire(time, w, h, seed) {
    if (!fireGeo) { fireGeo = new THREE.PlaneGeometry(1, 1); fireGeo.translate(0, 0.5, 0); }
    var mat = new THREE.ShaderMaterial({
      uniforms: Object.assign({ uTime: time, uSeed: { value: seed }, uIntensity: { value: 1 } }, fogUniforms()),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; varying float vD; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = length(mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: [
        'uniform float uTime, uSeed, uIntensity; varying vec2 vUv; varying float vD;', NOISE_GLSL, FOG_GLSL,
        'void main(){',
        '  float x = (vUv.x - 0.5) * 2.0, y = vUv.y;',
        '  x += (noise(vec2(y * 2.0 - uTime * 1.1, uSeed)) - 0.5) * 0.55 * y;',
        '  vec2 q = vec2(x * 1.2 + uSeed * 7.0, y * 1.8 - uTime * 1.55);',
        '  float n = fbm(q * 2.2) + 0.5 * noise(q * 6.0 + uSeed);',
        '  float hh = y / (0.3 + 0.7 * clamp(uIntensity, 0.0, 1.7));',                           // 약해지면 낮아진다
        '  float f = clamp(n * 1.15 - x * x * 1.45 - hh * 1.55 + 0.5, 0.0, 1.0);',
        '  vec3 c = mix(vec3(0.42, 0.02, 0.004), vec3(1.15, 0.26, 0.025), smoothstep(0.05, 0.45, f));',
        '  c = mix(c, vec3(1.7, 0.78, 0.17), smoothstep(0.5, 0.95, f));',
        '  float a = smoothstep(0.0, 0.3, f) * smoothstep(0.0, 0.05, y) * smoothstep(1.0, 0.7, y);',
        '  gl_FragColor = vec4(c * a * min(uIntensity, 1.6) * (1.0 - fogAmount(vD) * 0.85), 1.0);',
        '}'
      ].join('\n')
    });
    var m = new THREE.Mesh(fireGeo, mat); m.scale.set(w, h, 1); m.frustumCulled = false;
    return m;
  }

  // ------------------------------------------------------------------
  // 거대한 악마의 팔 — 땅을 뚫고 솟은 고대의 팔뚝, 손바닥, 굽은 손가락과 발톱
  // ------------------------------------------------------------------
  function buildArm() {
    var root = new THREE.Group(), lean = new THREE.Group(); root.add(lean);
    lean.rotation.z = 0.16; lean.rotation.x = 0.1;
    var skin = new THREE.MeshStandardMaterial({
      color: 0x2a1a15, roughness: 0.82, metalness: 0.12, bumpMap: rockTexture([3, 5]), bumpScale: 0.3,
      emissive: 0xff3a0a, emissiveMap: crackTexture([2, 2]), emissiveIntensity: 0.9
    });
    var claw = new THREE.MeshStandardMaterial({ color: 0x0a0605, roughness: 0.45, metalness: 0.4, emissive: 0x5a0c02, emissiveIntensity: 0.6 });
    var rough = function (amp, fq) {
      return function (v) {
        var n = fbm(v.x * fq + v.y * 0.3, v.z * fq + v.y * 0.25, 3) - 0.5, len = Math.sqrt(v.x * v.x + v.z * v.z) || 1;
        var ridge = Math.sin(Math.atan2(v.z, v.x) * 7 + v.y * 0.5) * 0.06;      // 힘줄 같은 세로 결
        v.x += v.x / len * (n * amp + ridge); v.z += v.z / len * (n * amp + ridge);
      };
    };
    var fore = new THREE.Mesh(displace(new THREE.CylinderGeometry(1.45, 2.7, 15, 22, 16), rough(0.9, 0.5)), skin);
    fore.position.y = 5; lean.add(fore);
    var palm = new THREE.Mesh(displace(new THREE.SphereGeometry(2.25, 20, 14), rough(0.5, 0.7)), skin);
    palm.scale.set(1.3, 1.4, 0.62); palm.position.y = 14; lean.add(palm);

    var fingers = [];
    function finger(x, y, len, splay, curl, thumb) {
      var pivot = new THREE.Group(), cur = pivot, segs = thumb ? [2.0, 1.6] : [2.3, 1.9, 1.5];
      pivot.position.set(x, y, 0.2); pivot.rotation.z = splay; lean.add(pivot);
      var joints = [];
      segs.forEach(function (sl, i) {
        var l = sl * len, r0 = 0.52 - i * 0.1, r1 = r0 - 0.09;
        var j = new THREE.Group(); j.rotation.x = curl[i]; cur.add(j); joints.push([j, curl[i]]);
        var g = displace(new THREE.CylinderGeometry(r1, r0, l, 10, 4), rough(0.12, 1.6)); g.translate(0, l / 2, 0);
        j.add(new THREE.Mesh(g, skin));
        var knuckle = new THREE.Mesh(new THREE.SphereGeometry(r0 * 1.12, 10, 8), skin); j.add(knuckle);
        var next = new THREE.Group(); next.position.y = l; j.add(next); cur = next;
      });
      var cg = new THREE.ConeGeometry(0.3, 2.1, 8); cg.translate(0, 1.05, 0);
      var c = new THREE.Mesh(cg, claw); c.rotation.x = 0.35; cur.add(c);
      fingers.push(joints);
    }
    finger(-1.95, 15.6, 0.92, 0.2, [0.2, 0.55, 0.65]);
    finger(-0.65, 16.2, 1.08, 0.06, [0.12, 0.5, 0.7]);
    finger(0.65, 16.2, 1.02, -0.07, [0.18, 0.6, 0.6]);
    finger(1.95, 15.5, 0.85, -0.22, [0.28, 0.6, 0.7]);
    finger(-2.9, 12.8, 1.0, 0.95, [0.35, 0.5], true);
    root.userData = { fingers: fingers, lean: lean, firePoints: [[-1.3, 16.4, 0.9], [0, 16.8, 1.0], [1.3, 16.3, 0.9], [-2.6, 14.4, 0.8]] };
    return root;
  }

  // ------------------------------------------------------------------
  // 정체 불명의 그림자 — 윤곽이 연기처럼 흩어지는 검은 인간형, 붉은 눈만 보인다
  // ------------------------------------------------------------------
  function buildEntity(time) {
    var u = { uTime: time, uPresence: { value: 0 } };
    var mat = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false,
      vertexShader: [
        'uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vL;',
        'void main(){',
        '  vec3 p = position;',
        '  p += normal * (sin(p.y * 5.0 - uTime * 1.6 + p.x * 4.0) * 0.022 + sin(p.y * 11.0 + uTime * 2.3) * 0.012);',   // 윤곽이 일렁인다
        '  vL = (modelMatrix * vec4(p, 1.0)).xyz;',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime, uPresence; varying vec3 vN; varying vec3 vV; varying vec3 vL;', NOISE_GLSL,
        'void main(){',
        '  float f = abs(dot(normalize(vN), normalize(vV)));',
        '  float n = fbm(vec2(vL.x * 2.6 + vL.z * 2.6, vL.y * 2.2 - uTime * 0.7));',
        '  float a = smoothstep(0.06, 0.5, f + (n - 0.5) * 0.55);',                  // 가장자리는 연기처럼 흩어진다
        '  a *= smoothstep(-0.2, 1.3, vL.y + n * 1.1);',                             // 발치는 바닥의 어둠에 녹아든다
        '  vec3 rim = vec3(0.30, 0.02, 0.008) * pow(1.0 - f, 2.5);',                 // 뒤의 불빛이 스친 윤곽
        '  gl_FragColor = vec4(rim, a * uPresence);',
        '}'
      ].join('\n')
    });
    var root = new THREE.Group(), upper = new THREE.Group(), head = new THREE.Group();
    function lathe(prof, seg) { return new THREE.LatheGeometry(prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), seg); }
    // 바닥까지 끌리는 긴 옷자락 같은 몸 — 팔다리의 경계가 드러나지 않는다
    var body = new THREE.Mesh(lathe([[1.1, 0], [0.86, 0.5], [0.62, 1.2], [0.5, 1.9], [0.57, 2.3], [0.82, 2.55], [0.72, 2.7], [0.34, 2.86], [0.16, 2.95]], 30), mat);
    body.scale.z = 0.55; root.add(body);
    upper.position.y = 2.3; root.add(upper);
    [-1, 1].forEach(function (s) {
      var ag = new THREE.CylinderGeometry(0.13, 0.045, 2.15, 10, 5); ag.translate(0, -1.075, 0);
      var arm = new THREE.Mesh(ag, mat); arm.position.set(s * 0.68, 0.28, 0.04); arm.rotation.z = s * 0.035; upper.add(arm);
      for (var i = 0; i < 4; i++) {                                            // 비정상적으로 길게 늘어진 손끝
        var fg = new THREE.ConeGeometry(0.02, 0.62, 6); fg.translate(0, -0.31, 0);
        var fm = new THREE.Mesh(fg, mat); fm.position.set(s * 0.75 + (i - 1.5) * 0.045, -1.82, 0.05); fm.rotation.z = s * 0.04 + (i - 1.5) * 0.1; upper.add(fm);
      }
    });
    head.position.y = 0.82; upper.add(head);
    var skull = new THREE.Mesh(new THREE.SphereGeometry(0.27, 22, 16), mat); skull.scale.set(0.88, 1.15, 0.95); head.add(skull);
    var hood = new THREE.Mesh(lathe([[0.5, -0.5], [0.47, -0.15], [0.4, 0.16], [0.25, 0.4], [0.03, 0.52]], 26), mat);   // 어깨로 흘러내리는 두건
    hood.scale.z = 0.95; hood.position.set(0, 0.02, -0.06); head.add(hood);

    var eyes = [];
    [-1, 1].forEach(function (s) {
      var e = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: new THREE.Color().setRGB(3.4, 0.16, 0.05), blending: THREE.AdditiveBlending,
        transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false
      }));
      e.position.set(s * 0.105, 0.03, 0.26); e.renderOrder = 10; head.add(e); eyes.push(e);
    });
    var halo = new THREE.Sprite(new THREE.SpriteMaterial({                  // 등 뒤의 붉은 역광 — 윤곽을 드러낸다
      map: glowTexture(), color: new THREE.Color().setRGB(0.9, 0.09, 0.02), blending: THREE.AdditiveBlending,
      transparent: true, opacity: 0, depthWrite: false, fog: false
    }));
    halo.scale.set(7.5, 8.5, 1); halo.position.set(0, 2.2, -1.6); root.add(halo);

    var wisps = [], r = rng(404);
    for (var i = 0; i < 28; i++) {                                           // 몸에서 피어오르는 검은 연기
      var w = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTexture(), color: 0x000000, transparent: true, opacity: 0, depthWrite: false, fog: false }));
      root.add(w); wisps.push([w, (r() - 0.5) * 2.0, r() * 2.9, 0.1 + r() * 0.18, r(), 1.1 + r() * 1.2]);
    }
    root.scale.setScalar(1.28);
    root.traverse(function (o) { o.layers.set(1); });      // 본체는 블룸 뒤에 따로 그려 불빛에 씻기지 않는 검은 윤곽을 지킨다
    halo.layers.set(0);
    root.userData = { u: u, upper: upper, head: head, eyes: eyes, halo: halo, wisps: wisps };
    return root;
  }

  // ------------------------------------------------------------------
  // 월드 조립
  // ------------------------------------------------------------------
  Hell.buildWorld = function () {
    var scene = new THREE.Scene(), time = { value: 0 }, r = rng(2024);
    scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
    var camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 900);
    camera.rotation.order = 'YXZ';

    var sky = buildSky(time); scene.add(sky);
    scene.add(buildTerrain()); scene.add(buildLava(time));
    var farInfo = buildFarLandscape(scene, []);

    // ---- 조명 (실시간 그림자는 쓰지 않는다: 불빛·안개·역광으로 깊이를 만든다) ----
    scene.add(new THREE.AmbientLight(0x30100a, 0.32));
    scene.add(new THREE.HemisphereLight(0x5a1608, 0x0a0302, 0.3));
    var rimLight = new THREE.DirectionalLight(0xff4a18, 0.32); rimLight.position.set(30, 14, -60); scene.add(rimLight);
    var coolFill = new THREE.DirectionalLight(0x44566e, 0.16); coolFill.position.set(-20, 30, 40); scene.add(coolFill);
    var pointLights = [];
    function fireLight(x, y, z, intensity, dist, group) {
      var l = new THREE.PointLight(0xff4a14, intensity * 0.38, dist, 2.0); l.position.set(x, y, z); scene.add(l);
      pointLights.push({ l: l, base: intensity * 0.38, group: group, ph: r() * 10 });
      return l;
    }
    var redLight = new THREE.PointLight(0xff1205, 0, 60, 1.4); redLight.position.set(0, 5, -7); scene.add(redLight);

    // ---- 불 ----
    var fires = [];
    function addFire(x, z, w, h, group, base, y) {
      var f = makeFire(time, w, h, r() * 10);
      f.position.set(x, y === undefined ? terrainH(x, z) - 0.15 : y, z); scene.add(f);
      fires.push({ m: f, group: group, base: base || 1 });
      return f;
    }
    // 발치의 타는 땅
    [[-3.4, -3.5, 1.6, 2.2], [4.2, -5.5, 2.2, 3.2], [2.9, -1.2, 1.1, 1.4], [-5.5, -8, 2.6, 3.6], [6.5, -11, 3, 4.4], [-7.5, -1.5, 2, 2.6],
      [-3.0, -8.5, 1.2, 1.6], [8.5, -3, 2.4, 3], [-10, -14, 3.4, 5], [11, -17, 3.6, 5.4], [4.5, 3.5, 2, 2.6], [-4, 4.5, 2.2, 3]].forEach(function (d) {
      addFire(d[0], d[1], d[2], d[3], 'near', 1);
    });
    fireLight(-3.5, 1.4, -4, 1.5, 18, 'near'); fireLight(4.5, 1.8, -7, 1.7, 22, 'near'); fireLight(-8, 2.4, -11, 1.6, 26, 'near');
    // 존재가 걸어 나오는 불의 장막
    for (var wx = -17; wx <= 17; wx += 2.6) {
      var wz = -22.5 - Math.abs(wx) * 0.12 + (r() - 0.5) * 3;
      addFire(wx + (r() - 0.5), wz, 3.6 + r() * 2.2, 5.5 + r() * 4.5, 'wall', 1);
    }
    fireLight(0, 4, -21, 2.4, 46, 'wall'); fireLight(-11, 4, -22, 1.6, 36, 'wall'); fireLight(11, 4, -22, 1.6, 36, 'wall');
    // 멀리 흩어진 불길 (깊이감)
    for (var fi = 0; fi < 26; fi++) {
      var fa = r() * Math.PI * 2, fd = 30 + r() * 60, fx = Math.cos(fa) * fd, fz = Math.sin(fa) * fd;
      if (terrainH(fx, fz) < LAVA_Y + 0.2) continue;
      addFire(fx, fz, 4 + r() * 5, 6 + r() * 9, 'far', 1);
    }

    // ---- 거대한 팔 (왼쪽) ----
    var arm = buildArm(), AX = -27, AZ = -13.5;
    arm.position.set(AX, terrainH(AX, AZ) - 3.5, AZ); arm.rotation.y = Math.atan2(-AX, -AZ) - 0.25; arm.scale.setScalar(1.55);
    scene.add(arm); arm.updateMatrixWorld(true);
    arm.userData.firePoints.forEach(function (p) {                           // 손가락 사이에서 타는 불
      var w = arm.userData.lean.localToWorld(new THREE.Vector3(p[0], p[1], p[2]));
      addFire(w.x, w.z, 3.4, 6.2, 'arm', 1, w.y - 0.6);
    });
    var palmW = arm.userData.lean.localToWorld(new THREE.Vector3(0, 16, 2));
    fireLight(palmW.x, palmW.y, palmW.z, 3.2, 44, 'arm');
    for (var bi = 0; bi < 9; bi++) {                                          // 팔이 뚫고 나온 자리의 불과 바위
      var ba = bi / 9 * Math.PI * 2, bx = AX + Math.cos(ba) * 6.2, bz = AZ + Math.sin(ba) * 6.2;
      addFire(bx, bz, 3 + r() * 2, 4 + r() * 3, 'arm', 1);
    }
    fireLight(AX + 4, 3, AZ + 4, 2.2, 34, 'arm');
    var rubbleMat = new THREE.MeshStandardMaterial({ color: 0x18100d, roughness: 0.95, bumpMap: rockTexture([2, 2]), bumpScale: 0.2 });
    function rock(x, z, s) {
      var g = displace(new THREE.DodecahedronGeometry(s, 1), function (v) { var n = fbm(v.x * 1.2 + x, v.z * 1.2 + v.y, 3); v.multiplyScalar(0.75 + n * 0.6); });
      var m = new THREE.Mesh(g, rubbleMat); m.position.set(x, terrainH(x, z) + s * 0.25, z); m.rotation.set(r() * 3, r() * 3, r() * 3); m.scale.y = 0.6 + r() * 0.5;
      scene.add(m);
    }
    for (var ri = 0; ri < 14; ri++) { var ra = r() * 6.28, rd = 5 + r() * 5; rock(AX + Math.cos(ra) * rd, AZ + Math.sin(ra) * rd, 1 + r() * 2.2); }
    for (var rj = 0; rj < 46; rj++) {                                         // 길목 주변의 타는 바위
      var rx = (r() - 0.5) * 70, rz = 8 - r() * 60;
      if (Math.abs(rx) < 3.2 && rz > -30) continue;
      if (terrainH(rx, rz) < LAVA_Y + 0.3) continue;
      rock(rx, rz, 0.4 + r() * 1.6);
    }

    // ---- 불타며 떨어지는 파편 (4~7초) ----
    var debris = [];
    for (var di = 0; di < 12; di++) {
      var dm = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22 + r() * 0.3, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.8, 0.5, 0.08) }));
      var glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color().setRGB(1.2, 0.3, 0.04), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
      glow.scale.set(1.3, 4, 1); glow.position.y = 1.5; dm.add(glow);
      scene.add(dm);
      debris.push([dm, AX + 4 + (r() - 0.5) * 20, 30 + r() * 12, AZ + 2 + (r() - 0.5) * 16, 3.9 + r() * 2.4, (r() - 0.5) * 3]);
    }

    // ---- 연기 ----
    var smokes = [];
    function addSmoke(x, y, z, size, rise, opacity, color, group) {
      var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTexture(), color: color, transparent: true, opacity: 0, depthWrite: false, rotation: r() * 6 }));
      scene.add(s); smokes.push({ s: s, x: x, y: y, z: z, size: size, rise: rise, op: opacity, ph: r(), sp: 0.035 + r() * 0.04, group: group });
    }
    for (var si = 0; si < 46; si++) {                                         // 지면을 덮은 연무와 먼 연기 기둥
      var sa = r() * Math.PI * 2, sd = 9 + r() * 60;
      addSmoke(Math.cos(sa) * sd, 1 + r() * 3, Math.sin(sa) * sd - 6, 10 + r() * 16, 10 + r() * 12, 0.42, r() < 0.4 ? 0x3a0d07 : 0x0c0706, 'air');
    }
    for (var sw = 0; sw < 22; sw++) addSmoke((r() - 0.5) * 16, 1 + r() * 4, -18 - r() * 9, 8 + r() * 7, 7, 0.75, r() < 0.3 ? 0x2a0805 : 0x050303, 'veil');   // 존재를 가리는 짙은 연막
    for (var sv = 0; sv < 12; sv++) addSmoke(farInfo.vx + (r() - 0.5) * 10, farInfo.top + r() * 6, farInfo.vz, 22 + r() * 16, 38, 0.6, 0x120605, 'air');   // 화산 연기

    // ---- 불티 ----
    var EN = 1500, epos = new Float32Array(EN * 3), eseed = [];
    for (var ei = 0; ei < EN; ei++) eseed.push([(r() - 0.5) * 90, r(), 10 - r() * 75, 0.04 + r() * 0.1, r() * 6.28, 0.3 + r() * 1.2]);
    var eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(epos, 3));
    var embers = new THREE.Points(eg, new THREE.PointsMaterial({
      map: glowTexture(), color: new THREE.Color().setRGB(1.8, 0.5, 0.08), size: 0.13, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    }));
    embers.frustumCulled = false; scene.add(embers);

    // ---- 존재를 감아 오르는 불꽃 소용돌이 (등장과 마지막 순간에 거세진다) ----
    var SN = 320, spos = new Float32Array(SN * 3), sseed = [];
    for (var si = 0; si < SN; si++) sseed.push([r() * 6.28, r(), 0.9 + r() * 2.6, 0.25 + r() * 0.35, 0.8 + r() * 1.4]);
    var sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(spos, 3));
    var swirl = new THREE.Points(sg, new THREE.PointsMaterial({
      map: glowTexture(), color: new THREE.Color().setRGB(2.4, 0.42, 0.06), size: 0.2, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    }));
    swirl.frustumCulled = false; scene.add(swirl);

    // ---- 존재 ----
    var entity = buildEntity(time); scene.add(entity);
    var ed = entity.userData;

    function update(t, s) {
      time.value = t;
      sky.position.copy(camera.position);
      var i, cx = camera.position.x, cz = camera.position.z;
      for (i = 0; i < fires.length; i++) {
        var f = fires[i], g = f.group === 'wall' ? s.flameWall : (f.group === 'far' ? 0.6 + 0.4 * s.flameAll : s.flameAll);
        f.m.material.uniforms.uIntensity.value = f.base * g;
        f.m.rotation.y = Math.atan2(cx - f.m.position.x, cz - f.m.position.z);
      }
      for (i = 0; i < pointLights.length; i++) {
        var pl = pointLights[i], pg = pl.group === 'wall' ? s.flameWall : s.flameAll;
        pl.l.intensity = pl.base * pg * (0.82 + 0.18 * Math.sin(t * 11 + pl.ph) * Math.sin(t * 7.3 + pl.ph * 2));
      }
      redLight.intensity = s.redLight;
      for (i = 0; i < smokes.length; i++) {
        var sm = smokes[i], q = (sm.ph + t * sm.sp) % 1, env = Math.sin(Math.PI * q);
        sm.s.position.set(sm.x + Math.sin(t * 0.12 + sm.ph * 9) * 2.5, sm.y + q * sm.rise, sm.z);
        var sc = sm.size * (0.7 + 0.6 * q); sm.s.scale.set(sc, sc, 1);
        sm.s.material.opacity = sm.op * env * (sm.group === 'veil' ? s.smokeThin : 1);
        sm.s.material.rotation += 0.0006;
      }
      for (i = 0; i < EN; i++) {
        var e = eseed[i], ef = (e[1] + t * e[3]) % 1;
        epos[i * 3] = e[0] + Math.sin(t * e[5] + e[4]) * 1.4 + ef * 2.5;
        epos[i * 3 + 1] = terrainFloor + ef * 17 + Math.sin(t * 1.9 + e[4]) * 0.3;
        epos[i * 3 + 2] = e[2] + Math.cos(t * e[5] * 0.8 + e[4]) * 1.4;
      }
      eg.attributes.position.needsUpdate = true;
      var surge = s.surge || 0;
      sky.material.uniforms.uBolt.value = s.skyFlash || 0;
      swirl.visible = surge > 0.01; swirl.material.opacity = Math.min(1, surge);
      if (swirl.visible) {
        for (i = 0; i < SN; i++) {
          var w = sseed[i], wf = (w[1] + t * w[3]) % 1, wa = w[0] + t * w[4] + wf * 5, wr = w[2] * (1 - 0.45 * wf);
          spos[i * 3] = Math.cos(wa) * wr;
          spos[i * 3 + 1] = wf * 7.5 - 0.3;
          spos[i * 3 + 2] = s.entityZ + Math.sin(wa) * wr;
        }
        sg.attributes.position.needsUpdate = true;
      }
      for (i = 0; i < debris.length; i++) {
        var d = debris[i], dt = t - d[4], y = d[2] - 9 * dt * dt, on = dt > 0 && y > -1;
        d[0].visible = on;
        if (on) { d[0].position.set(d[1] + d[5] * dt, y, d[3]); d[0].rotation.set(dt * 3, dt * 2, 0); }
      }
      arm.userData.fingers.forEach(function (joints, fi) {                    // 손가락이 느리게 꿈틀거린다
        joints.forEach(function (j, ji) { j[0].rotation.x = j[1] + Math.sin(t * 0.7 + fi * 1.3 + ji) * 0.045; });
      });

      // 존재
      ed.u.uPresence.value = s.presence;
      entity.visible = s.presence > 0.002;
      entity.position.set(Math.sin(t * 0.5) * 0.12, terrainH(0, s.entityZ) - 0.1 + Math.sin(t * 0.9) * 0.05, s.entityZ);
      entity.rotation.y = Math.atan2(cx - entity.position.x, cz - entity.position.z);          // 언제나 플레이어를 마주 본다
      ed.upper.rotation.z = Math.sin(t * 0.8) * 0.02 + s.speak * Math.sin(t * 5.1) * 0.012;
      ed.upper.rotation.x = 0.04 + Math.sin(t * 0.6) * 0.015 + s.speak * 0.03;
      ed.head.rotation.y = Math.sin(t * 0.45) * 0.07;
      ed.head.rotation.x = 0.1 + s.speak * (0.05 + Math.sin(t * 7.3) * 0.035);
      ed.head.rotation.z = Math.sin(t * 0.37 + 1) * 0.05;
      var es = 0.075 * (0.6 + 0.4 * Math.min(s.eye, 1)) + 0.035 * Math.max(0, s.eye - 1);
      ed.eyes.forEach(function (e, k) {
        e.material.opacity = Math.min(1, s.eye) * (0.86 + 0.14 * Math.sin(t * 9 + k));
        e.scale.set(es * 1.35, es * 0.8, 1);
      });
      ed.halo.material.opacity = 0.42 * s.presence * (0.85 + 0.15 * Math.sin(t * 3.1)) + 0.25 * Math.max(0, s.eye - 1);
      ed.wisps.forEach(function (w) {
        var q = (w[4] + t * w[3]) % 1;
        w[0].position.set(w[1] * (1 - 0.4 * q) + Math.sin(t * 0.7 + w[4] * 20) * 0.25, w[2] + q * 2.2, -0.2);
        var ws = w[5] * (0.8 + q * 1.4); w[0].scale.set(ws, ws, 1);
        w[0].material.opacity = 0.9 * Math.sin(Math.PI * q) * s.presence;
      });
    }
    var terrainFloor = -0.5;
    return { scene: scene, camera: camera, update: update, entityEyeHeight: 3.14 * 1.28 };
  };
  Hell.terrainH = terrainH;
})(window);
