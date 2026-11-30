/*
 * ar-sword.js — 신검 "THE ABSOLUTE RADIANCE" (+21)
 * ------------------------------------------------------------------
 * 컷신과 강화검 뷰어가 같은 검을 쓴다 (THREE 외에는 의존하지 않는다).
 *   RadianceSword.build({ scale, envMap }) → { group, parts, tip, set(state), update(time), dispose() }
 *   state = { charge: 0~1 금빛 각인이 밑동에서 칼끝으로 차오른 정도, core: 0~1 푸른 핵의 밝기, power: 0~1 전체 기운 }
 * 원점은 가드 중심, 칼날은 +Y, 손잡이 중심은 y = GRIP_Y.
 *
 * 형상: 백금빛 칼날(밑동에 결정이 떠 있는 마름모 창) · 금 각인과 푸른 기운 길 · 초승달 가드와 날개 끝 결정 ·
 *       푸른 핵 · 금실을 감은 손잡이 · 결정 폼멜 · 칼날 밑동을 도는 혼천의 고리
 */
(function (global) {
  'use strict';
  var THREE = global.THREE;
  var GRIP_Y = -0.16, TIP_Y = 1.16, cache = {};

  function overlayTexture() {        // R = 금 각인, G = 푸른 기운 길 (칼날 면의 UV: 가로 0.16m, 세로 1.16m)
    if (cache.overlay) return cache.overlay;
    var W = 128, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d');
    function X(x) { return (x / 0.16 + 0.5) * W; }
    function Y(y) { return (1 - y / TIP_Y) * H; }
    function line(pts, col, lw) {
      g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath();
      pts.forEach(function (p, i) { if (i) g.lineTo(X(p[0]), Y(p[1])); else g.moveTo(X(p[0]), Y(p[1])); });
      g.stroke();
    }
    g.globalCompositeOperation = 'lighter';
    // 금: 가장자리를 따라가는 테두리선
    var rim = [[0.026, 0.035], [0.05, 0.075], [0.036, 0.17], [0.026, 0.4], [0.031, 0.78], [0.036, 0.885], [0.016, 0.955], [0.012, 1.0], [0, 1.085]];
    [1, -1].forEach(function (s) { line(rim.map(function (p) { return [p[0] * s, p[1]]; }), '#f00', 1.6); });
    // 금: 마름모 창의 테
    line([[0, 0.065], [0.033, 0.215], [0, 0.365], [-0.033, 0.215], [0, 0.065]], '#f00', 2);
    // 금: 중심선과 고대 문자
    line([[0, 0.375], [0, 0.4]], '#f00', 2); line([[0, 0.93], [0, 1.03]], '#f00', 1.6);
    var atlas = global.AR && global.AR.runeAtlas ? (global.AR.runeAtlas(), global.AR.textures.runeCanvas) : null;
    var tmp = document.createElement('canvas'); tmp.width = tmp.height = 64; var tg = tmp.getContext('2d');
    for (var i = 0; i < 11; i++) {
      var y = 0.43 + i * 0.046, s = 15;
      if (atlas) {
        var n = (i * 7 + 3) % 64;
        tg.globalCompositeOperation = 'source-over'; tg.clearRect(0, 0, 64, 64);
        tg.drawImage(atlas, (n % 8) * 64, Math.floor(n / 8) * 64, 64, 64, 0, 0, 64, 64);
        tg.globalCompositeOperation = 'source-in'; tg.fillStyle = '#f00'; tg.fillRect(0, 0, 64, 64);
        g.drawImage(tmp, X(0) - s / 2, Y(y) - s * 1.1, s, s * 2.2);
      } else {                                                    // 문자판이 없을 때(뷰어 단독): 단순한 각인
        line([[-0.006, y - 0.012], [0.006, y], [-0.006, y + 0.012]], '#f00', 1.6);
      }
    }
    // 금: 가드 쪽 소용돌이 장식
    [1, -1].forEach(function (s) {
      g.strokeStyle = '#f00'; g.lineWidth = 1.5; g.beginPath();
      g.arc(X(0.03 * s), Y(0.11), 6, 0, 6.3); g.stroke();
      line([[0.04 * s, 0.1], [0.03 * s, 0.045]], '#f00', 1.3);
    });
    // 푸른 기운 길: 중심 양옆의 가는 두 줄 + 갈래
    [1, -1].forEach(function (s) {
      line([[0.012 * s, 0.39], [0.014 * s, 0.6], [0.016 * s, 0.86], [0.007 * s, 0.97], [0, 1.06]], '#0f0', 1.5);
      for (var k = 0; k < 6; k++) { var by = 0.45 + k * 0.075; line([[0.014 * s, by], [0.024 * s, by + 0.022]], '#0f0', 1.1); }
      line([[0.012 * s, 0.39], [0.03 * s, 0.3], [0.03 * s, 0.24]], '#0f0', 1.3);
    });
    var t = new THREE.CanvasTexture(c); t.anisotropy = 8;
    return (cache.overlay = t);
  }
  function glowTexture() {
    if (cache.glow) return cache.glow;
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,255,255,0.5)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return (cache.glow = new THREE.CanvasTexture(c));
  }

  var OV_VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  var OV_FS = [
    'uniform sampler2D uMap; uniform float uCharge; uniform float uBlue; uniform float uTime; uniform vec3 uGold; uniform vec3 uBlueC;',
    'varying vec2 vUv;',
    'void main() {',
    '  vec4 m = texture2D(uMap, vUv);',
    '  float f = uCharge * 1.12 - vUv.y;',
    '  float wipe = smoothstep(0.0, 0.07, f);',
    '  float head = exp(-abs(f - 0.03) * 34.0) * step(0.004, uCharge) * step(uCharge, 0.995);',
    '  float flow = 0.72 + 0.28 * sin(vUv.y * 46.0 - uTime * 3.2);',
    '  float sh = pow(0.5 + 0.5 * sin(vUv.y * 8.0 - uTime * 1.3), 8.0);',          // 칼날을 타고 오르는 금빛 물결
    '  vec3 col = uGold * m.r * (0.3 + wipe * (1.1 + 2.2 * sh) + head * 4.0)',
    '           + uBlueC * m.g * (0.06 + uBlue * wipe * 1.9 * flow + head * 4.0);',
    '  float a = clamp(max(m.r, m.g * (0.25 + uBlue)), 0.0, 1.0);',
    '  if (a < 0.02) discard;',
    '  gl_FragColor = vec4(col, a);',
    '}'].join('\n');

  class Helix extends THREE.Curve {
    constructor(y0, y1, turns, rad) { super(); this.y0 = y0; this.y1 = y1; this.turns = turns; this.rad = rad; }
    getPoint(t, target) {
      var a = t * this.turns * Math.PI * 2;
      return (target || new THREE.Vector3()).set(Math.cos(a) * this.rad, this.y0 + (this.y1 - this.y0) * t, Math.sin(a) * this.rad);
    }
  }
  function mirrorShape(half) {       // 오른쪽 절반 윤곽(위→아래)을 좌우 대칭 도형으로
    var pts = half.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    for (var i = half.length - 1; i >= 0; i--) if (half[i][0] > 1e-6) pts.push(new THREE.Vector2(-half[i][0], half[i][1]));
    return new THREE.Shape(pts);
  }
  function extrude(shape, depth, bt, bs) {
    var g = new THREE.ExtrudeGeometry(shape, { depth: depth, bevelEnabled: true, bevelThickness: bt, bevelSize: bs, bevelOffset: -bs, bevelSegments: 1, curveSegments: 1, steps: 1 });
    g.translate(0, 0, -depth / 2);
    return g;
  }

  function build(o) {
    o = o || {};
    var env = o.envMap || null, DS = THREE.DoubleSide;
    var root = new THREE.Group(); root.name = 'AbsoluteRadiance';
    var body = new THREE.Group(); root.add(body); body.scale.setScalar(o.scale || 1);

    var platinum = new THREE.MeshStandardMaterial({ color: 0xe8eef6, metalness: 0.96, roughness: 0.2, envMap: env, envMapIntensity: 1.5, flatShading: true });
    var gold = new THREE.MeshStandardMaterial({ color: 0xffd76a, metalness: 1, roughness: 0.3, envMap: env, envMapIntensity: 1.4, emissive: 0xffc43d, emissiveIntensity: 0.04, flatShading: true });
    var goldLine = new THREE.MeshStandardMaterial({ color: 0xffd76a, metalness: 1, roughness: 0.32, envMap: env, emissive: 0xffd76a, emissiveIntensity: 0.05 });
    var leather = new THREE.MeshStandardMaterial({ color: 0x121a30, metalness: 0.2, roughness: 0.68, envMap: env, envMapIntensity: 0.4 });
    var gem = new THREE.MeshStandardMaterial({ color: 0x2a6aa8, metalness: 0.1, roughness: 0.12, envMap: env, envMapIntensity: 1.6, emissive: 0x91cfff, emissiveIntensity: 0.1, flatShading: true });
    var crystal = new THREE.MeshStandardMaterial({ color: 0x9fd4ff, metalness: 0.05, roughness: 0.1, envMap: env, envMapIntensity: 1.8, emissive: 0x91cfff, emissiveIntensity: 0.12, flatShading: true, transparent: true, opacity: 0.9 });
    var ovU = { uMap: { value: overlayTexture() }, uCharge: { value: 0 }, uBlue: { value: 0 }, uTime: { value: 0 },
      uGold: { value: new THREE.Color(0xffd76a) }, uBlueC: { value: new THREE.Color(0x91cfff) } };
    var ovMat = new THREE.ShaderMaterial({ uniforms: ovU, vertexShader: OV_VS, fragmentShader: OV_FS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    function sprite(color, sx, sy) {
      var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      s.scale.set(sx, sy, 1); s.userData.noShadow = true; return s;
    }

    // ================= Blade =================
    var blade = new THREE.Group(); blade.name = 'Blade'; blade.position.y = 0.03; body.add(blade);
    var bShape = mirrorShape([[0, 1.13], [0.03, 0.97], [0.034, 0.93], [0.058, 0.87], [0.052, 0.75], [0.046, 0.37], [0.06, 0.13], [0.078, 0.04], [0.05, -0.03], [0, -0.03]]);
    bShape.holes.push(new THREE.Path([new THREE.Vector2(0, 0.07), new THREE.Vector2(0.021, 0.185), new THREE.Vector2(0, 0.3), new THREE.Vector2(-0.021, 0.185)]));
    blade.add(new THREE.Mesh(extrude(bShape, 0.008, 0.007, 0.014), platinum));
    // 칼날 등줄기(금) — 창 위에서 칼끝 쪽으로
    var spineGeo = new THREE.BoxGeometry(0.006, 0.52, 0.026);
    var spine = new THREE.Mesh(spineGeo, gold); spine.position.y = 0.66; spine.scale.z = 1; blade.add(spine);
    // 각인 · 기운 길 (양면)
    [1, -1].forEach(function (s) {
      var pl = new THREE.Mesh(new THREE.PlaneGeometry(0.16, TIP_Y), ovMat);
      pl.position.set(0, TIP_Y / 2 - 0.03, 0.0118 * s); if (s < 0) pl.rotation.y = Math.PI;
      pl.userData.noShadow = true; pl.renderOrder = 2; blade.add(pl);
    });
    // 창 안에 떠 있는 결정
    var shard = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), crystal); shard.scale.set(0.012, 0.075, 0.01); shard.position.y = 0.155; blade.add(shard);
    var shardGlow = sprite(0x91cfff, 0.22, 0.4); shardGlow.position.y = 0.155; blade.add(shardGlow);
    var aura = sprite(0xb7e1ff, 0.42, 1.7); aura.position.y = 0.55; blade.add(aura);
    // 혼천의 고리
    var rings = new THREE.Group(); rings.position.y = 0.155; blade.add(rings);
    var ringA = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.0028, 6, 56), goldLine); ringA.rotation.x = 1.25; rings.add(ringA);
    var ringB = new THREE.Mesh(new THREE.TorusGeometry(0.128, 0.0022, 6, 56), goldLine); ringB.rotation.x = 1.9; ringB.rotation.y = 0.5; rings.add(ringB);
    for (var bi = 0; bi < 3; bi++) {       // 고리 위의 작은 결정
      var bead = new THREE.Mesh(new THREE.OctahedronGeometry(0.008, 0), crystal), ba = bi / 3 * Math.PI * 2;
      bead.position.set(Math.cos(ba) * 0.105, Math.sin(ba) * 0.105, 0); ringA.add(bead);
    }
    var tip = new THREE.Object3D(); tip.position.y = 1.13; blade.add(tip);

    // ================= Guard =================
    var guard = new THREE.Group(); guard.name = 'Guard'; body.add(guard);
    var gHalf = [[0, 0.088], [0.044, 0.07], [0.07, 0.034], [0.15, 0.04], [0.215, 0.086], [0.264, 0.17], [0.245, 0.074], [0.172, -0.006], [0.07, -0.04], [0.03, -0.052], [0, -0.056]];
    guard.add(new THREE.Mesh(extrude(mirrorShape(gHalf), 0.018, 0.006, 0.008), gold));
    var plate = mirrorShape(gHalf.map(function (p) { return [p[0] * 0.6, p[1] * 0.72 + 0.004]; }));
    guard.add(new THREE.Mesh(extrude(plate, 0.03, 0.004, 0.006), platinum));
    [1, -1].forEach(function (s) {
      var wc = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), crystal); wc.scale.set(0.013, 0.052, 0.013);
      wc.position.set(0.268 * s, 0.215, 0); wc.rotation.z = -0.22 * s; guard.add(wc);
      var arc = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.0042, 6, 28, 1.9), goldLine);
      arc.position.set(0.118 * s, -0.012, 0); arc.rotation.z = s > 0 ? -2.5 : -2.5416; guard.add(arc);
      var stud = new THREE.Mesh(new THREE.OctahedronGeometry(0.011, 0), crystal); stud.position.set(0.15 * s, 0.022, 0.017); guard.add(stud);
      var stud2 = stud.clone(); stud2.position.z = -0.017; guard.add(stud2);
    });
    var bezel = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.0075, 8, 6), gold); bezel.rotation.z = Math.PI / 6; guard.add(bezel);     // 육각 테
    var core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.031, 1), gem); core.scale.z = 0.72; guard.add(core);
    var coreGlow = sprite(0x91cfff, 0.42, 0.42); guard.add(coreGlow);

    // ================= Grip =================
    var grip = new THREE.Group(); grip.name = 'Grip'; body.add(grip);
    var prof = [[0.0165, -0.262], [0.018, -0.23], [0.0205, -0.16], [0.018, -0.09], [0.0165, -0.058]].map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    grip.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 14), leather));
    grip.add(new THREE.Mesh(new THREE.TubeGeometry(new Helix(-0.258, -0.062, 7, 0.0198), 120, 0.002, 5, false), goldLine));
    [-0.058, -0.262].forEach(function (y) {
      var f = new THREE.Mesh(new THREE.CylinderGeometry(0.0225, 0.0225, 0.012, 8), gold); f.position.y = y; grip.add(f);
    });

    // ================= Pommel =================
    var pommel = new THREE.Group(); pommel.name = 'Pommel'; body.add(pommel);
    var cup = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.027, 0.022, 8), gold); cup.position.y = -0.279; pommel.add(cup);
    var pc = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), crystal); pc.scale.set(0.024, 0.04, 0.024); pc.position.y = -0.325; pommel.add(pc);
    for (var pi = 0; pi < 4; pi++) {
      var pr = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.04, 0.005), gold), pa = pi / 4 * Math.PI * 2 + Math.PI / 4;
      pr.position.set(Math.cos(pa) * 0.022, -0.305, Math.sin(pa) * 0.022); pr.rotation.set(Math.sin(pa) * 0.35, 0, -Math.cos(pa) * 0.35); pommel.add(pr);
    }
    var pommelGlow = sprite(0x91cfff, 0.2, 0.2); pommelGlow.position.y = -0.325; pommel.add(pommelGlow);

    var st = { charge: 0, core: 0, power: 0 };
    function apply() {
      ovU.uCharge.value = st.charge; ovU.uBlue.value = Math.max(st.core * 0.6, st.power);
      gem.emissiveIntensity = 0.1 + 3.2 * st.core;
      crystal.emissiveIntensity = 0.12 + 1.1 * st.core + 1.4 * st.power;
      gold.emissiveIntensity = 0.04 + 0.22 * st.charge * (0.4 + 0.6 * st.power);
      goldLine.emissiveIntensity = 0.05 + 1.2 * st.power;
      coreGlow.material.opacity = 0.42 * st.core; shardGlow.material.opacity = 0.5 * Math.max(st.core * 0.5, st.power);
      pommelGlow.material.opacity = 0.4 * st.power; aura.material.opacity = 0.2 * st.power;
      rings.visible = st.power > 0.01; rings.scale.setScalar(0.3 + 0.7 * st.power);
    }
    apply();

    return {
      group: root, body: body, parts: { blade: blade, guard: guard, grip: grip, pommel: pommel }, tip: tip, GRIP_Y: GRIP_Y, TIP_Y: TIP_Y,
      set: function (s) { for (var k in s) st[k] = s[k]; apply(); },
      update: function (t) {
        ovU.uTime.value = t;
        shard.rotation.y = t * 0.9; shard.position.y = 0.155 + 0.006 * Math.sin(t * 1.4);
        ringA.rotation.z = t * 0.7; ringB.rotation.z = -t * 0.45; rings.rotation.y = t * 0.2;
        var p = 0.92 + 0.08 * Math.sin(t * 2.2);
        coreGlow.scale.setScalar(0.42 * p * (0.6 + 0.6 * st.core));
      },
      dispose: function () {
        root.traverse(function (x) { if (x.geometry) x.geometry.dispose(); if (x.material) x.material.dispose(); });
      }
    };
  }

  global.RadianceSword = { build: build, GRIP_Y: GRIP_Y, TIP_Y: TIP_Y };
})(window);
