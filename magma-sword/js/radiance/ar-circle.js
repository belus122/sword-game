/*
 * ar-circle.js — CelestialMagicCircle / RunicRing
 * ------------------------------------------------------------------
 * 마법진은 한 장의 그림이 아니라, 깊이가 다른 여러 겹을 따로 돌리는 3D 구조다.
 * 각 겹(layer)은 다음을 따로 가진다: 무늬(tex) · 크기(r) · 회전 속도와 방향(speed) · 깊이(z) · 색 · 불투명도 · 빛 세기(glow) · 켜지는 순서(delay)
 *
 *   var c = new AR.MagicCircle({ radius: 12, layers: AR.CIRCLE_GRAND, symbols: 12 });
 *   c.set(act, power, time)   act 0~1: 겹이 순서대로 그려지는 정도 / power: 빛 세기 / time: 회전 시간
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, AR = global.AR, sat = AR.sat;
  var TAU = Math.PI * 2;

  // ---- 겹 무늬 (흰 선, 알파) ---------------------------------------
  var draw = {
    outer: function (g, S) {          // 바깥 룬 고리: 두 겹 원 사이에 고대 문자
      ring(g, S, 0.975, 3); ring(g, S, 0.955, 1.2); ring(g, S, 0.83, 1.2); ring(g, S, 0.81, 3);
      glyphRing(g, S, 0.893, 44, S * 0.062, 0);
    },
    inscription: function (g, S) {    // 안쪽 원형 각인: 더 촘촘한 문자 + 눈금
      ring(g, S, 0.97, 2.4); ring(g, S, 0.74, 2.4); ring(g, S, 0.70, 1);
      glyphRing(g, S, 0.855, 26, S * 0.105, 17);
      for (var i = 0; i < 72; i++) tick(g, S, i / 72 * TAU, 0.70, i % 6 ? 0.72 : 0.735, 1.4);
    },
    rings: function (g, S) {          // 동심원 + 점선 + 여덟 개의 작은 원
      ring(g, S, 0.97, 2.2); ring(g, S, 0.93, 1); ring(g, S, 0.62, 2); ring(g, S, 0.585, 1);
      g.save(); g.setLineDash([S * 0.012, S * 0.02]); ring(g, S, 0.78, 2); g.restore();
      for (var i = 0; i < 8; i++) {
        var a = i / 8 * TAU, x = S / 2 + Math.cos(a) * S * 0.39, y = S / 2 + Math.sin(a) * S * 0.39;
        g.lineWidth = 2; g.beginPath(); g.arc(x, y, S * 0.03, 0, TAU); g.stroke();
        g.beginPath(); g.arc(x, y, S * 0.008, 0, TAU); g.fill();
      }
      for (i = 0; i < 48; i++) tick(g, S, i / 48 * TAU, 0.93, 0.97, 1.2);
    },
    squares: function (g, S) {        // 겹정사각형 (기준 그림의 중심 구조)
      poly(g, S, 4, 0.97, Math.PI / 4, 3.2); poly(g, S, 4, 0.86, Math.PI / 4, 1.4);
    },
    diamonds: function (g, S) {       // 맞물린 마름모
      poly(g, S, 4, 0.97, 0, 3.2); poly(g, S, 4, 0.9, 0, 1.2);
      for (var i = 0; i < 4; i++) rhombus(g, S, i / 4 * TAU + Math.PI / 4, 0.97, 0.3, 1.6);
    },
    triangles: function (g, S) {      // 맞물린 두 삼각형
      poly(g, S, 3, 0.97, -Math.PI / 2, 3); poly(g, S, 3, 0.97, Math.PI / 2, 3);
      poly(g, S, 3, 0.86, -Math.PI / 2, 1.1); poly(g, S, 3, 0.86, Math.PI / 2, 1.1);
      ring(g, S, 0.485, 1.6);
      for (var i = 0; i < 6; i++) { var a = i / 6 * TAU + Math.PI / 6; g.beginPath(); g.arc(S / 2 + Math.cos(a) * S * 0.485, S / 2 + Math.sin(a) * S * 0.485, S * 0.014, 0, TAU); g.fill(); }
    },
    web: function (g, S) {            // 가는 기운 연결선
      g.lineWidth = 1.1;
      for (var i = 0; i < 12; i++) {
        var a = i / 12 * TAU, b = (i + 5) / 12 * TAU;
        g.beginPath(); g.moveTo(S / 2 + Math.cos(a) * S * 0.48, S / 2 + Math.sin(a) * S * 0.48);
        g.lineTo(S / 2 + Math.cos(b) * S * 0.48, S / 2 + Math.sin(b) * S * 0.48); g.stroke();
        tick(g, S, a, 0.3, 0.97, 0.8);
      }
      ring(g, S, 0.965, 1.2);
    },
    star: function (g, S) {           // 네 갈래 별 (긴 십자 + 작은 대각 별)
      star4(g, S, 0.97, 0.13, 0, true); star4(g, S, 0.5, 0.11, Math.PI / 4, false);
      ring(g, S, 0.3, 1.6);
    }
  };
  function ring(g, S, r, lw) { g.lineWidth = lw * S / 1024; g.beginPath(); g.arc(S / 2, S / 2, r * S / 2, 0, TAU); g.stroke(); }
  function tick(g, S, a, r0, r1, lw) {
    g.lineWidth = lw * S / 1024; g.beginPath();
    g.moveTo(S / 2 + Math.cos(a) * r0 * S / 2, S / 2 + Math.sin(a) * r0 * S / 2); g.lineTo(S / 2 + Math.cos(a) * r1 * S / 2, S / 2 + Math.sin(a) * r1 * S / 2); g.stroke();
  }
  function poly(g, S, n, r, rot, lw) {
    g.lineWidth = lw * S / 1024; g.lineJoin = 'miter'; g.beginPath();
    for (var i = 0; i <= n; i++) { var a = rot + i / n * TAU, x = S / 2 + Math.cos(a) * r * S / 2, y = S / 2 + Math.sin(a) * r * S / 2; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.closePath(); g.stroke();
  }
  function rhombus(g, S, a, len, wid, lw) {
    g.save(); g.translate(S / 2, S / 2); g.rotate(a); g.lineWidth = lw * S / 1024; g.beginPath();
    var L = len * S / 2, Wd = wid * S / 2; g.moveTo(L, 0); g.lineTo(0, Wd); g.lineTo(-L, 0); g.lineTo(0, -Wd); g.closePath(); g.stroke(); g.restore();
  }
  function star4(g, S, r, inner, rot, fill) {
    g.save(); g.translate(S / 2, S / 2); g.rotate(rot); g.beginPath();
    for (var i = 0; i < 8; i++) { var a = i / 8 * TAU, rr = (i % 2 ? inner : r) * S / 2; if (i) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else g.moveTo(rr, 0); }
    g.closePath();
    if (fill) { var gr = g.createRadialGradient(0, 0, 0, 0, 0, r * S / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0.12)'); g.fillStyle = gr; g.fill(); g.fillStyle = '#fff'; }
    g.lineWidth = 2.4 * S / 1024; g.stroke(); g.restore();
  }
  function glyphRing(g, S, r, n, size, seed) {
    for (var i = 0; i < n; i++) {
      var a = i / n * TAU;
      g.save(); g.translate(S / 2 + Math.cos(a) * r * S / 2, S / 2 + Math.sin(a) * r * S / 2); g.rotate(a + Math.PI / 2);
      AR.drawGlyph(g, i * 5 + seed, 0, 0, size); g.restore();
    }
  }
  AR.layerTex = function (name) {
    var key = 'layer_' + name;
    if (AR.textures[key]) return AR.textures[key];
    var S = AR.q.tex, c = AR.canvas(S), g = c.getContext('2d');
    g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = S / 256;
    draw[name](g, S);
    return (AR.textures[key] = AR.tex(c));
  };

  // ---- 겹 재질: 각도·반지름 방향으로 "그려지는" 셰이더 -------------
  var VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  var FS = [
    'uniform sampler2D uMap; uniform vec3 uColor; uniform float uOpacity; uniform float uReveal; uniform float uRevealR;',
    'varying vec2 vUv;',
    'void main() {',
    '  vec2 p = vUv - 0.5; float ang = atan(p.y, p.x) / 6.2831853 + 0.5; float rr = length(p) * 2.0;',
    '  float m = texture2D(uMap, vUv).a;',
    '  float fa = uReveal * 1.06 - ang, fr = uRevealR * 1.08 - rr;',
    '  float w = smoothstep(0.0, 0.03, fa) * smoothstep(0.0, 0.05, fr);',
    '  float head = exp(-abs(fa - 0.015) * 60.0) * step(uReveal, 0.999) + exp(-abs(fr - 0.03) * 30.0) * step(uRevealR, 0.999);',
    '  gl_FragColor = vec4(uColor * uOpacity * m * w * (1.0 + head * 2.5), 1.0);',
    '}'].join('\n');
  AR.layerMaterial = function (texName, color, opacity) {
    return new THREE.ShaderMaterial({
      uniforms: { uMap: { value: AR.layerTex(texName) }, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity === undefined ? 1 : opacity }, uReveal: { value: 1 }, uRevealR: { value: 1 } },
      vertexShader: VS, fragmentShader: FS, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false
    });
  };

  // ---- 기본 구성 ---------------------------------------------------
  var B = AR.PAL.blue, B2 = AR.PAL.blue2, G = AR.PAL.gold, G3 = AR.PAL.gold3;
  // tex, r(상대 반지름), speed(rad/s, 부호 = 방향), z(상대 깊이), color, opacity, glow, delay(켜지는 순서)
  AR.CIRCLE_GRAND = [
    { tex: 'web', r: 0.93, speed: 0.03, z: -0.05, color: B, opacity: 0.35, glow: 0.6, delay: 7 },
    { tex: 'outer', r: 1.0, speed: 0.05, z: 0, color: B, opacity: 1, glow: 1, delay: 0 },
    { tex: 'rings', r: 0.8, speed: -0.08, z: 0.03, color: G, opacity: 0.9, glow: 1, delay: 1 },
    { tex: 'squares', r: 0.76, speed: 0.12, z: 0.06, color: B2, opacity: 1, glow: 1, delay: 2 },
    { tex: 'squares', r: 0.54, speed: -0.17, z: 0.09, color: B, opacity: 0.9, glow: 1, delay: 3 },
    { tex: 'diamonds', r: 0.76, speed: -0.1, z: 0.12, color: G, opacity: 0.85, glow: 1, delay: 3 },
    { tex: 'triangles', r: 0.5, speed: 0.2, z: 0.15, color: B2, opacity: 0.9, glow: 1, delay: 4 },
    { tex: 'inscription', r: 0.38, speed: -0.26, z: 0.18, color: G, opacity: 1, glow: 1.2, delay: 5 },
    { tex: 'star', r: 0.27, speed: 0.1, z: 0.22, color: G3, opacity: 1, glow: 1.6, delay: 6 }
  ];
  AR.CIRCLE_FLOOR = [
    { tex: 'outer', r: 1.0, speed: 0.04, z: 0, color: B, opacity: 1, glow: 1, delay: 0 },
    { tex: 'rings', r: 0.8, speed: -0.07, z: 0.004, color: G, opacity: 0.8, glow: 1, delay: 1 },
    { tex: 'squares', r: 0.76, speed: 0.1, z: 0.008, color: B2, opacity: 0.9, glow: 1, delay: 2 },
    { tex: 'diamonds', r: 0.6, speed: -0.12, z: 0.012, color: G, opacity: 0.8, glow: 1, delay: 3 },
    { tex: 'triangles', r: 0.46, speed: 0.16, z: 0.016, color: B, opacity: 0.9, glow: 1, delay: 4 },
    { tex: 'inscription', r: 0.3, speed: -0.2, z: 0.02, color: G, opacity: 1, glow: 1.2, delay: 5 }
  ];
  AR.CIRCLE_HALO = [
    { tex: 'outer', r: 1.0, speed: -0.035, z: 0, color: B, opacity: 0.9, glow: 1, delay: 0 },
    { tex: 'web', r: 0.92, speed: 0.02, z: 0.02, color: B2, opacity: 0.4, glow: 0.6, delay: 1 },
    { tex: 'triangles', r: 0.8, speed: 0.06, z: 0.05, color: G, opacity: 0.7, glow: 1, delay: 2 },
    { tex: 'rings', r: 0.6, speed: -0.09, z: 0.08, color: B, opacity: 0.8, glow: 1, delay: 3 },
    { tex: 'star', r: 0.34, speed: 0.05, z: 0.1, color: G3, opacity: 0.8, glow: 1.2, delay: 4 }
  ];

  AR.MagicCircle = function (o) {
    var R = o.radius, defs = o.layers || AR.CIRCLE_GRAND, self = this;
    this.group = new THREE.Group(); this.layers = []; this.R = R; this.maxDelay = 0;
    var plane = new THREE.PlaneGeometry(2, 2);
    this._geo = plane;
    defs.forEach(function (d) {
      var mat = AR.layerMaterial(d.tex, d.color, d.opacity), m = new THREE.Mesh(plane, mat);
      m.scale.setScalar(R * d.r); m.position.z = d.z * R * (o.depth === undefined ? 1 : o.depth); m.frustumCulled = false; m.renderOrder = 3;
      self.group.add(m); self.layers.push({ mesh: m, mat: mat, def: d });
      self.maxDelay = Math.max(self.maxDelay, d.delay);
    });
    // 진 둘레를 도는 금빛 문자들 (앞뒤로 엇갈린 깊이)
    if (o.symbols) {
      this.symbols = new AR.RuneField(o.symbols, { base: 0, gain: 1.5 });
      for (var i = 0; i < o.symbols; i++) {
        var a = i / o.symbols * TAU;
        this.symbols.add(new THREE.Vector3(Math.cos(a) * R * 1.13, Math.sin(a) * R * 1.13, (i % 2 ? 0.1 : 0.2) * R), new THREE.Quaternion(), R * 0.1, i * 9 + 4, -99, AR.PAL.gold);
      }
      this.symGroup = new THREE.Group(); this.symGroup.add(this.symbols.finish()); this.group.add(this.symGroup);
    }
    // 중심의 별빛
    this.flare = AR.sprite(AR.flareTex(), AR.PAL.gold3, 0, R * 0.9); this.flare.position.z = 0.24 * R * (o.depth === undefined ? 1 : o.depth);
    this.group.add(this.flare);
  };
  AR.MagicCircle.prototype.set = function (act, power, time) {
    var n = this.maxDelay + 2;
    for (var i = 0; i < this.layers.length; i++) {
      var L = this.layers[i], d = L.def, rv = sat((act * n - d.delay) / 2);
      L.mesh.visible = rv > 0.001 && power > 0.001;
      L.mat.uniforms.uReveal.value = rv;
      L.mat.uniforms.uOpacity.value = d.opacity * power * d.glow;
      L.mesh.rotation.z = time * d.speed + d.delay * 0.7;
    }
    if (this.symbols) {
      this.symbols.uniforms.uGain.value = power * sat(act * 2 - 1) * 1.4; this.symbols.uniforms.uTime.value = time;
      this.symGroup.rotation.z = -time * 0.06; this.symGroup.visible = act > 0.5;
    }
    this.flare.material.opacity = sat(act * 3 - 2) * Math.min(1, power * 0.45);
    this.flare.material.rotation = time * 0.1;
  };
})(window);
