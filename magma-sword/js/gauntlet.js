/*
 * gauntlet.js — 초월 건틀릿 7종의 3D 모델 · 애니메이션 · 이펙트 (Three.js, 전부 코드로 만든다)
 *   Gauntlets.DEFS                    목록 (이름 · 등급 · 필요 원석 · 행운)
 *   Gauntlets.create(id, {instant})   인스턴스 생성. instant 가 아니면 장착 연출부터 시작한다
 *     inst.group                      씬에 붙이는 루트 (위치 · 크기는 호출하는 쪽이 정한다)
 *     inst.update(t, dt, camera)      매 프레임 호출. 프레임마다 새 객체를 만들지 않는다
 *     inst.unequip() → inst.dead      해제 연출 후 dead 가 true 가 되면 dispose() 한다
 *     inst.burst                      0~1, SINGULARITY 의 방출 세기 (화면 왜곡 연출용)
 * 상태(원석 · 소유 · 장착)는 shop.js, 화면 연동과 제작소 UI 는 gauntlet-ui.js 가 맡는다.
 */
(function () {
  'use strict';
  var DEFS = [
    { id: 'rose', name: 'ROSE SOVEREIGN', title: '장미의 군주', grade: 'Rare', color: '#ff7eb6', cost: 100, luck: 1, scale: 1 },
    { id: 'frost', name: 'FROZEN MONARCH', title: '빙결의 군주', grade: 'Epic', color: '#8fd6ff', cost: 500, luck: 2, scale: 1 },
    { id: 'void', name: 'VOID REQUIEM', title: '공허의 진혼곡', grade: 'Legendary', color: '#a66bff', cost: 2000, luck: 3, scale: 1.05 },
    { id: 'rune', name: 'RUNE BASTION', title: '각인의 수호자', grade: 'Ancient', color: '#d6ff5c', cost: 4000, luck: 4, scale: 1.05 },
    { id: 'crown', name: 'CELESTIAL CROWN', title: '천상의 왕관', grade: 'Mythic', color: '#ffd66b', cost: 8000, luck: 5, scale: 1.1 },
    { id: 'blood', name: 'BLOOD ECLIPSE', title: '혈월의 종말', grade: 'Divine', color: '#ff4458', cost: 30000, luck: 7, scale: 1.15 },
    { id: 'sing', name: 'SINGULARITY', title: '특이점', grade: 'Transcendent', color: '#b9a2ff', cost: 100000, luck: 10, scale: 1.45 }
  ];
  var BY_ID = {};
  DEFS.forEach(function (d) { BY_ID[d.id] = d; });
  window.Gauntlets = { DEFS: DEFS, byId: function (id) { return BY_ID[id] || null; }, create: function () { return null; } };

  var THREE = window.THREE;
  if (!THREE) return;

  var TAU = Math.PI * 2;
  var AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0);
  var QX90 = new THREE.Quaternion().setFromAxisAngle(AX, Math.PI / 2);
  var _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _m1 = new THREE.Matrix4();
  var LINK_SCALE = new THREE.Vector3(1.45, 1, 1);

  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function back(k) { var c = 1.70158, d = k - 1; return 1 + (c + 1) * d * d * d + c * d * d; }      // 살짝 튀어나왔다 자리잡는 등장
  function rng(seed) {                                    // 모델이 매번 같은 모양이 되도록 시드 난수를 쓴다
    return function () {
      seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // 공용 텍스처 (모든 인스턴스가 함께 쓰므로 dispose 하지 않는다)
  var TEX = {};
  function tex(kind) {
    if (TEX[kind]) return TEX[kind];
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    if (kind === 'soft') {
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    } else {                                              // 'star' — 네 갈래 별
      gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.15)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      g.translate(32, 32); g.fillStyle = '#fff'; g.beginPath();
      g.moveTo(0, -31); g.quadraticCurveTo(2, -2, 31, 0); g.quadraticCurveTo(2, 2, 0, 31);
      g.quadraticCurveTo(-2, 2, -31, 0); g.quadraticCurveTo(-2, -2, 0, -31); g.fill();
    }
    return (TEX[kind] = new THREE.CanvasTexture(c));
  }

  // ---------------------------------------------------------------- 형상 도우미
  function lathe(pts, sides, phiStart, phiLen) {
    var arr = pts.map(function (p) { return new THREE.Vector2(Math.max(p[0], 0.0001), p[1]); });
    return new THREE.LatheGeometry(arr, sides, phiStart || 0, phiLen === undefined ? TAU : phiLen);
  }
  function shardGeo(r, h, sides, base) {                  // 아래는 짧고 위로 길게 뻗은 결정
    return lathe([[0, 0], [r, h * (base === undefined ? 0.16 : base)], [0, h]], sides);
  }
  function metal(color, rough, emissive, glow) {
    return new THREE.MeshStandardMaterial({ color: color, metalness: 1, roughness: rough, emissive: emissive || 0x000000, emissiveIntensity: glow || 0, envMapIntensity: 1.5 });
  }
  function basic(color) { return new THREE.MeshBasicMaterial({ color: color, toneMapped: false }); }
  function shader(vs, fs, uniforms, additive, side) {
    return new THREE.ShaderMaterial({
      vertexShader: vs, fragmentShader: fs, uniforms: uniforms, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, side: side || THREE.FrontSide
    });
  }
  var VS_FLAT = 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  var VS_FRESNEL = 'uniform float uT; uniform float uWob; varying vec3 vN; varying vec3 vV;' +
    'void main(){ vec3 p = position + normal * uWob * sin(uT * 1.7 + position.y * 6.0 + position.x * 4.0);' +
    ' vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }';
  var FS_FRESNEL = 'uniform vec3 uIn; uniform vec3 uRim; uniform float uPow; uniform float uAlpha; varying vec3 vN; varying vec3 vV;' +
    'void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uPow); gl_FragColor = vec4(mix(uIn, uRim, f), f * uAlpha); }';
  function fresnel(inner, rim, pow, alpha, wob, additive) {     // 가장자리만 빛나는 껍질 (공간 왜곡 · 에너지 층)
    return shader(VS_FRESNEL, FS_FRESNEL, {
      uT: { value: 0 }, uWob: { value: wob }, uIn: { value: new THREE.Color(inner) }, uRim: { value: new THREE.Color(rim) },
      uPow: { value: pow }, uAlpha: { value: alpha }
    }, additive);
  }

  // ---------------------------------------------------------------- 인스턴스
  function Kit(def, instant) {
    this.def = def;
    this.group = new THREE.Group();                       // 호출하는 쪽이 위치 · 크기를 정한다
    this.root = new THREE.Group(); this.group.add(this.root);     // 부유 · 해제 연출
    this.body = new THREE.Group(); this.root.add(this.body);      // 본체 (자전)
    this.fx = new THREE.Group(); this.root.add(this.fx);          // 고리 · 파편 · 입자 (자전하지 않는다)
    this.parts = []; this.ticks = []; this.boards = [];
    this.spin = 0.3; this.bob = 0.07; this.bobSpeed = 1.1;
    this.age = 0; this.state = instant ? 'idle' : 'in'; this.dead = false; this.burst = 0; this.gather = null;
    BUILD[def.id](this);
    for (var i = 0; i < this.parts.length; i++) this.parts[i].s = this.parts[i].o.scale.clone();
    this.stagger = Math.min(0.11, 1.3 / Math.max(1, this.parts.length));
    if (!instant) {
      for (i = 0; i < this.parts.length; i++) this.parts[i].o.scale.setScalar(1e-4);
      this.fx.visible = false;
      this.makeGather();
    }
  }
  Kit.prototype.part = function (obj, parent) {           // 장착할 때 하나씩 나타나는 결정
    (parent || this.body).add(obj); this.parts.push({ o: obj, s: null }); return obj;
  };
  Kit.prototype.tick = function (fn) { this.ticks.push(fn); };
  Kit.prototype.crystal = function (color, o) {
    o = o || {};
    var op = o.opacity === undefined ? 1 : o.opacity;
    return new THREE.MeshStandardMaterial({
      color: color, emissive: o.emissive === undefined ? color : o.emissive, emissiveIntensity: o.glow === undefined ? 0.35 : o.glow,
      roughness: o.rough === undefined ? 0.08 : o.rough, metalness: o.metal === undefined ? 0.15 : o.metal,
      transparent: op < 1, opacity: op, flatShading: true, envMapIntensity: o.env || 1.5, side: o.double ? THREE.DoubleSide : THREE.FrontSide
    });
  };
  // 축 둘레 각도 a · 반지름 r 위치에 세우고 바깥쪽으로 lean 만큼 기울인다 (로컬 z 가 바깥을 향한다)
  Kit.prototype.spike = function (geo, mat, a, r, y, lean) {
    var m = new THREE.Mesh(geo, mat);
    m.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    _v1.set(-Math.sin(a), 0, Math.cos(a)); m.quaternion.setFromAxisAngle(_v1, -lean);
    _q1.setFromAxisAngle(AY, Math.PI / 2 - a); m.quaternion.multiply(_q1);
    return this.part(m);
  };
  Kit.prototype.strut = function (x1, y1, z1, x2, y2, z2, rad, mat) {
    _v1.set(x2 - x1, y2 - y1, z2 - z1);
    var m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, _v1.length(), 5), mat);
    m.position.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
    m.quaternion.setFromUnitVectors(AY, _v1.normalize());
    return this.part(m);
  };
  Kit.prototype.edges = function (mesh, color, opacity) { // 결정 모서리를 따라 흐르는 빛 (균열)
    var l = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 25),
      new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    l.scale.setScalar(1.012); mesh.add(l); return l.material;
  };
  Kit.prototype.glow = function (color, size, y, opacity) {
    var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex('soft'), color: color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: opacity === undefined ? 0.8 : opacity, toneMapped: false }));
    s.scale.setScalar(size); s.position.y = y || 0; this.fx.add(s); return s;
  };
  Kit.prototype.core = function (r, color, y, glowColor, glowSize) {
    var m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), basic(color));
    m.position.y = y; this.part(m);
    return { mesh: m, glow: this.glow(glowColor, glowSize, y) };
  };
  Kit.prototype.ring = function (r, tube, color, rx, rz, speed, y, opacity) {      // 기울어진 채 세차 운동하는 빛의 고리
    var outer = new THREE.Group(), m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 80),
      new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: opacity === undefined ? 0.85 : opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    m.rotation.set(Math.PI / 2 + rx, 0, rz); outer.add(m); outer.position.y = y || 0; this.fx.add(outer);
    this.tick(function (t, dt) { outer.rotation.y += dt * speed; });
    return m.material;
  };
  Kit.prototype.disc = function (rIn, rOut, color, opacity, y, rx, rz) {            // 얇고 납작한 고리
    var m = new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 96),
      new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    m.rotation.set(-Math.PI / 2 + (rx || 0), 0, rz || 0); m.position.y = y || 0; this.fx.add(m); return m;
  };
  Kit.prototype.wave = function (color, period, r0, r1, o) {                        // 중심에서 퍼져 나가는 파동
    o = o || {};
    var m = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 72),
      new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    if (o.facing) this.boards.push(m); else m.rotation.x = -Math.PI / 2;
    m.position.y = o.y || 0; this.fx.add(m);
    var phase = o.phase || 0, op = o.opacity === undefined ? 0.8 : o.opacity;
    this.tick(function (t) {
      var p = (t / period + phase) % 1;
      m.scale.setScalar(r0 + (r1 - r0) * p); m.material.opacity = op * Math.pow(1 - p, 1.6);
    });
    return m;
  };
  Kit.prototype.orbit = function (n, geo, mat, o) {       // 주변을 공전하는 파편 (irregular: 궤도 기울기 · 이심률 · 역회전이 섞인다)
    var items = [], rnd = rng(o.seed || 7), i;
    for (i = 0; i < n; i++) {
      var m = new THREE.Mesh(geo, mat), sc = (o.s0 || 0.7) + rnd() * ((o.s1 || 1.3) - (o.s0 || 0.7));
      m.scale.multiplyScalar(sc); this.fx.add(m);
      items.push({
        m: m, r: o.r0 + rnd() * (o.r1 - o.r0), a: o.irregular ? rnd() * TAU : (i / n) * TAU + rnd() * 0.3,
        sp: o.speed * (0.6 + rnd() * 0.8) * (o.irregular && rnd() < 0.3 ? -1 : 1),
        y: o.y0 + rnd() * (o.y1 - o.y0), inc: o.irregular ? (rnd() - 0.5) * 1.7 : 0, ecc: o.irregular ? rnd() * 0.35 : 0,
        ph: rnd() * 9, bob: 0.6 + rnd() * 1.2
      });
    }
    this.tick(function (t) {
      for (var j = 0; j < n; j++) {
        var it = items[j], a = it.a + t * it.sp, r = it.r * (1 + it.ecc * Math.sin(a * 2 + it.ph));
        var x = Math.cos(a) * r, z = Math.sin(a) * r, y = it.y + Math.sin(t * it.bob + it.ph) * 0.05;
        it.m.position.set(x, y + z * Math.sin(it.inc), z * Math.cos(it.inc));
        it.m.rotation.set(t * 0.5 + it.ph, a, it.ph);
      }
    });
  };
  Kit.prototype.dust = function (n, color, o) {           // 입자 — 위치를 시간의 함수로 계산해 버퍼만 갱신한다
    var pos = new Float32Array(n * 3), seed = new Float32Array(n * 4), rnd = rng(o.seed || 11), i;
    for (i = 0; i < n * 4; i++) seed[i] = rnd();
    var geo = new THREE.BufferGeometry(), base = new THREE.Color(color), col = null;
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (o.twinkle) { col = new Float32Array(n * 3); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
    var mat = new THREE.PointsMaterial({
      size: o.size, map: tex(o.star ? 'star' : 'soft'), color: o.twinkle ? 0xffffff : color, vertexColors: !!o.twinkle, transparent: true,
      opacity: o.opacity === undefined ? 0.9 : o.opacity, blending: o.normal ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false, toneMapped: false
    });
    var pts = new THREE.Points(geo, mat); pts.frustumCulled = false; this.fx.add(pts);
    var R = o.r, H = o.h, Y = o.y, SP = o.speed || 0.1, mode = o.mode || 'float';
    this.tick(function (t) {
      for (var j = 0; j < n; j++) {
        var s0 = seed[j * 4], s1 = seed[j * 4 + 1], s2 = seed[j * 4 + 2], s3 = seed[j * 4 + 3], a, rad, y, f;
        if (mode === 'spiral') {                          // 중심으로 빨려 들어가는 나선
          f = (s2 + t * SP * (0.5 + s3)) % 1; rad = R * (1 - f) + 0.14; a = s0 * TAU + f * f * 9 + t * 0.3; y = Y + (s1 - 0.5) * H * (1 - f);
        } else if (mode === 'float') {
          a = s0 * TAU + t * 0.12 * (s3 - 0.5); rad = R * (0.35 + 0.65 * s1); y = Y + s2 * H + Math.sin(t * (0.5 + s3) + s0 * 9) * 0.08;
        } else {                                          // 'rise' | 'fall'
          f = (s2 + t * SP * (0.5 + s3)) % 1; a = s0 * TAU + t * 0.2 * (s3 - 0.5); rad = R * (0.3 + 0.7 * s1); y = Y + (mode === 'fall' ? 1 - f : f) * H;
        }
        pos[j * 3] = Math.cos(a) * rad; pos[j * 3 + 1] = y; pos[j * 3 + 2] = Math.sin(a) * rad;
        if (col) {
          var b = 0.3 + 0.7 * Math.pow(Math.max(0, Math.sin(t * (1.5 + s3 * 3) + s0 * 40)), 4);
          col[j * 3] = base.r * b; col[j * 3 + 1] = base.g * b; col[j * 3 + 2] = base.b * b;
        }
      }
      geo.attributes.position.needsUpdate = true;
      if (col) geo.attributes.color.needsUpdate = true;
    });
    return mat;
  };
  Kit.prototype.chain = function (n, a, b, sag, mat, phase) {   // 늘어진 채 흔들리는 사슬
    var links = new THREE.InstancedMesh(new THREE.TorusGeometry(0.05, 0.014, 6, 10), mat, n), P = new Float32Array(n * 3);     // 고리 n 개를 한 번에 그린다
    links.frustumCulled = false; this.part(links);
    this.tick(function (t) {
      var j, u, w, k;
      for (j = 0; j < n; j++) {
        u = j / (n - 1); w = Math.sin(Math.PI * u) + u * 0.6;
        P[j * 3] = a[0] + (b[0] - a[0]) * u + Math.sin(t * 1.3 + phase + u * 3) * 0.07 * w;
        P[j * 3 + 1] = a[1] + (b[1] - a[1]) * u - sag * Math.sin(Math.PI * u) + Math.sin(t * 0.9 + phase + u * 2) * 0.03 * w;
        P[j * 3 + 2] = a[2] + (b[2] - a[2]) * u + Math.cos(t * 1.1 + phase + u * 2.5) * 0.06 * w;
      }
      for (j = 0; j < n; j++) {
        k = (j < n - 1 ? j : j - 1) * 3;
        _v1.set(P[k + 3] - P[k], P[k + 4] - P[k + 1], P[k + 5] - P[k + 2]).normalize();
        _q1.setFromUnitVectors(AX, _v1);
        if (j & 1) _q1.multiply(QX90);                    // 고리를 번갈아 90° 돌려 엮는다
        _v2.set(P[j * 3], P[j * 3 + 1], P[j * 3 + 2]);
        links.setMatrixAt(j, _m1.compose(_v2, _q1, LINK_SCALE));
      }
      links.instanceMatrix.needsUpdate = true;
    });
  };
  Kit.prototype.makeGather = function () {                // 장착 1단계: 주변의 에너지가 중심으로 모인다
    var n = 70, pos = new Float32Array(n * 3), dir = new Float32Array(n * 4), rnd = rng(91), i;
    for (i = 0; i < n; i++) {
      var th = rnd() * TAU, cz = rnd() * 2 - 1, sr = Math.sqrt(1 - cz * cz);
      dir[i * 4] = Math.cos(th) * sr; dir[i * 4 + 1] = cz; dir[i * 4 + 2] = Math.sin(th) * sr; dir[i * 4 + 3] = 0.5 + rnd() * 0.5;
    }
    var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.11, map: tex('soft'), color: this.def.color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    pts.frustumCulled = false; this.root.add(pts);
    this.gather = { pts: pts, pos: pos, dir: dir, n: n };
  };
  Kit.prototype.updateGather = function () {
    var g = this.gather; if (!g || !g.pts.visible) return;
    var p = this.age / 1.15;
    if (p >= 1) { g.pts.visible = false; return; }
    var e = p * p, i, r, c = Math.cos(e * 2.4), s = Math.sin(e * 2.4), x, z;
    for (i = 0; i < g.n; i++) {
      r = 2.1 * g.dir[i * 4 + 3] * (1 - e) + 0.05; x = g.dir[i * 4] * r; z = g.dir[i * 4 + 2] * r;
      g.pos[i * 3] = x * c - z * s; g.pos[i * 3 + 1] = g.dir[i * 4 + 1] * r; g.pos[i * 3 + 2] = x * s + z * c;
    }
    g.pts.geometry.attributes.position.needsUpdate = true;
    g.pts.material.opacity = Math.sin(Math.PI * p);
  };
  Kit.prototype.update = function (t, dt, camera) {
    if (this.dead) return;
    this.age += dt;
    var i, p, k, n = this.parts.length;
    if (this.state === 'in') {
      for (i = 0; i < n; i++) {                           // 2~3단계: 결정이 하나씩 나타나 본체가 완성된다
        p = this.parts[i]; k = clamp01((this.age - 0.55 - i * this.stagger) / 0.42);
        p.o.scale.copy(p.s).multiplyScalar(Math.max(back(k), 1e-4));
      }
      var live = clamp01((this.age - (0.55 + n * this.stagger + 0.3)) / 0.7);     // 4단계: 고리와 이펙트가 펼쳐진다
      this.fx.visible = live > 0;
      this.fx.scale.setScalar(Math.max(1 - Math.pow(1 - live, 3), 1e-4));
      this.updateGather();
      if (live >= 1) {                                    // 5단계: 기본 부유 상태로
        this.state = 'idle';
        for (i = 0; i < n; i++) this.parts[i].o.scale.copy(this.parts[i].s);
        if (this.gather) this.gather.pts.visible = false;
      }
    } else if (this.state === 'out') {
      k = clamp01(this.age / 0.6);
      this.root.scale.setScalar(Math.max(1 - k * k, 1e-4));
      this.body.rotation.y += dt * 9 * k;
      if (k >= 1) { this.dead = true; return; }
    }
    this.body.rotation.y += dt * this.spin;
    this.root.position.y = Math.sin(t * this.bobSpeed) * this.bob;
    for (i = 0; i < this.ticks.length; i++) this.ticks[i](t, dt, camera);
    if (camera) for (i = 0; i < this.boards.length; i++) this.boards[i].quaternion.copy(camera.quaternion);
  };
  Kit.prototype.unequip = function () { if (this.state !== 'out') { this.state = 'out'; this.age = 0; } };
  Kit.prototype.dispose = function () {
    if (this.group.parent) this.group.parent.remove(this.group);
    this.group.traverse(function (o) {
      if (o.geometry && !o.isSprite) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    this.dead = true;
  };

  // ---------------------------------------------------------------- 건틀릿 7종
  var BUILD = {};

  // 01 ROSE SOVEREIGN — 투명한 분홍 결정, 왕관처럼 솟은 세 개의 긴 결정
  BUILD.rose = function (k) {
    var pink = k.crystal(0xff62a8, { glow: 0.3, opacity: 0.8, emissive: 0xd81b6f, double: true });
    var deep = k.crystal(0xe83e8c, { glow: 0.55, emissive: 0xc2185b });
    var cuff = k.part(new THREE.Mesh(lathe([[0.02, -0.82], [0.2, -0.5], [0.36, -0.08], [0.43, 0.14], [0.36, 0.26]], 6), pink));
    cuff.rotation.y = Math.PI / 6;
    var b1 = k.part(new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.022, 6, 6), deep)); b1.rotation.x = Math.PI / 2; b1.position.y = 0.14;
    var b2 = k.part(new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.02, 6, 6), deep)); b2.rotation.x = Math.PI / 2; b2.position.y = -0.3;
    var i, a, a2;
    for (i = 0; i < 6; i++) {                             // 띠 사이를 엇갈려 잇는 격자
      a = i / 6 * TAU; a2 = (i + 1) / 6 * TAU;
      k.strut(Math.cos(a) * 0.44, 0.14, Math.sin(a) * 0.44, Math.cos(a2) * 0.3, -0.3, Math.sin(a2) * 0.3, 0.013, deep);
    }
    var tall = shardGeo(0.115, 1.12, 5), mid = shardGeo(0.092, 0.84, 5), small = shardGeo(0.06, 0.42, 4);
    k.spike(tall, pink, TAU * 0.25, 0.26, 0.14, 0.08);
    k.spike(mid, pink, TAU * 0.25 + TAU / 3, 0.3, 0.12, 0.3);
    k.spike(mid, pink, TAU * 0.25 - TAU / 3, 0.3, 0.12, 0.3);
    for (i = 0; i < 3; i++) k.spike(small, pink, TAU * 0.25 + TAU / 6 + i * TAU / 3, 0.37, 0.14, 0.5);
    var core = k.core(0.1, 0xffe6f2, 0.06, 0xff5fa8, 1.1);
    var frag = new THREE.OctahedronGeometry(0.05); frag.scale(1, 1.9, 1);
    k.orbit(7, frag, deep, { r0: 0.72, r1: 0.95, y0: -0.3, y1: 0.6, speed: 0.6, seed: 3 });
    k.dust(34, 0xffa9d0, { size: 0.09, star: true, twinkle: true, mode: 'float', r: 1.0, h: 1.9, y: -0.8, seed: 5 });
    k.ring(0.86, 0.006, 0xff8cc0, 0.28, 0.1, 0.4, 0.05, 0.7);
    k.spin = 0.35;
    k.tick(function (t) {                                 // 코어가 일정한 간격으로 빛난다
      var e = Math.pow(Math.max(0, Math.sin(t * 1.7)), 8);
      core.glow.scale.setScalar(1.1 + e * 0.9); pink.emissiveIntensity = 0.3 + e * 0.5; core.mesh.scale.setScalar(1 + e * 0.25);
    });
  };

  // 02 FROZEN MONARCH — 여러 층으로 겹친 얼음 결정과 가시, 안쪽의 차가운 빛
  BUILD.frost = function (k) {
    var ice = k.crystal(0x8fd0ff, { glow: 0.22, opacity: 0.74, emissive: 0x1f7fe0, rough: 0.05, env: 1.1 });
    var frostMat = k.crystal(0xf4fbff, { glow: 0.3, opacity: 0.92, emissive: 0x9fd8ff, double: true });
    k.part(new THREE.Mesh(lathe([[0.2, -0.62], [0.33, -0.46], [0.38, -0.3], [0.33, -0.16]], 8), frostMat));
    var g1 = shardGeo(0.1, 0.52, 5), g2 = shardGeo(0.1, 0.84, 5), g3 = shardGeo(0.09, 1.15, 5), g4 = shardGeo(0.11, 1.4, 6), i;
    for (i = 0; i < 8; i++) k.spike(g1, ice, i / 8 * TAU, 0.4, -0.36, 0.62);               // 바깥층: 낮고 넓게
    for (i = 0; i < 6; i++) k.spike(g2, ice, i / 6 * TAU + 0.26, 0.29, -0.22, 0.34);       // 가운데층
    for (i = 0; i < 4; i++) k.spike(g3, ice, i / 4 * TAU + 0.6, 0.15, -0.1, 0.14);         // 안쪽층: 높고 곧게
    k.part(new THREE.Mesh(g4, ice)).position.y = -0.05;
    var down = shardGeo(0.07, 0.5, 4);
    for (i = 0; i < 5; i++) {                             // 아래로 자란 고드름
      var d = k.part(new THREE.Mesh(down, ice)), a = i / 5 * TAU + 0.3;
      d.position.set(Math.cos(a) * 0.2, -0.58, Math.sin(a) * 0.2); d.rotation.x = Math.PI; d.scale.y = 0.6 + (i % 3) * 0.25;
    }
    var inner = k.part(new THREE.Mesh(new THREE.OctahedronGeometry(0.11), basic(0xe6f8ff))); inner.scale.set(1, 2.8, 1); inner.position.y = 0.4;
    var glow = k.glow(0x6fc8ff, 1.2, 0.4, 0.7);
    k.dust(24, 0xcfeaff, { size: 0.95, opacity: 0.07, normal: true, mode: 'fall', r: 0.95, h: 0.9, y: -1.05, speed: 0.06, seed: 21 });   // 차가운 안개
    k.dust(40, 0xffffff, { size: 0.07, star: true, twinkle: true, mode: 'fall', r: 1.05, h: 2.1, y: -1.0, speed: 0.07, seed: 22 });
    var chip = shardGeo(0.035, 0.24, 4, 0.5);
    k.orbit(8, chip, ice, { r0: 0.75, r1: 1.0, y0: -0.4, y1: 0.7, speed: 0.45, seed: 23 });
    var r1 = k.disc(0.84, 0.855, 0xbfe8ff, 0.4, -0.12, 0, 0), r2 = k.disc(1.0, 1.008, 0xe9f7ff, 0.3, 0.1, 0.35, 0.2);
    k.spin = 0.24; k.bobSpeed = 0.9;
    k.tick(function (t, dt) {                             // 일정 주기로 얼음이 빛난다
      var e = Math.pow(Math.max(0, Math.sin(t * 1.1)), 16);
      ice.emissiveIntensity = 0.22 + e * 1.3; glow.scale.setScalar(1.2 + e * 0.8);
      r1.material.opacity = 0.35 + e * 0.6; r2.material.opacity = 0.25 + e * 0.5; r2.rotation.z += dt * 0.3;
    });
  };

  // 03 VOID REQUIEM — 한쪽으로 쏠린 검보라 결정 무리, 일그러지는 주변 공간
  BUILD.void = function (k) {
    var dark = k.crystal(0x0b0614, { glow: 0.35, emissive: 0x2a0a5c, metal: 0.35, rough: 0.3, env: 0.45 });
    var darkD = k.crystal(0x0b0614, { glow: 0.35, emissive: 0x2a0a5c, metal: 0.35, rough: 0.3, env: 0.45, double: true });
    var rnd = rng(31), veins = [], i;
    k.part(new THREE.Mesh(lathe([[0.16, -0.85], [0.3, -0.62], [0.36, -0.4], [0.31, -0.3]], 7, 0.5, 3.9), darkD));     // 한쪽이 부서진 손목
    var main = k.part(new THREE.Mesh(shardGeo(0.17, 1.55, 4), dark));
    main.position.set(-0.06, -0.6, 0); main.rotation.z = 0.2;
    veins.push(k.edges(main, 0xb77bff, 0.9));
    for (i = 0; i < 8; i++) {
      var a = -0.7 + rnd() * 2.5, h = 0.4 + rnd() * 0.85;
      var m = k.spike(shardGeo(0.06 + rnd() * 0.08, h, 3 + (i % 3)), dark, a, 0.12 + rnd() * 0.3, -0.62 + rnd() * 0.35, 0.15 + rnd() * 0.65);
      veins.push(k.edges(m, 0xa05cff, 0.75));
    }
    var core = k.core(0.12, 0xd3b0ff, 0.2, 0x8a3cff, 1.3);
    var shell = new THREE.Mesh(new THREE.SphereGeometry(0.82, 28, 18), fresnel(0x000000, 0x4a17a0, 2.2, 0.8, 0.04, false));   // 어두운 공간 왜곡
    shell.position.y = 0.15; k.fx.add(shell);
    k.dust(22, 0x170a28, { size: 1.0, opacity: 0.32, normal: true, mode: 'rise', r: 0.5, h: 1.7, y: -0.75, speed: 0.1, seed: 33 });        // 검은 연기
    k.dust(30, 0xb37bff, { size: 0.06, twinkle: true, mode: 'float', r: 1.1, h: 1.9, y: -0.8, seed: 34 });
    k.wave(0x9b4dff, 2.6, 0.3, 1.5, { y: 0.1 });
    k.wave(0x9b4dff, 2.6, 0.3, 1.5, { y: 0.1, phase: 0.5 });
    k.wave(0x6a2bd6, 3.4, 0.25, 1.25, { y: 0.2, facing: true, opacity: 0.5 });
    k.orbit(9, shardGeo(0.045, 0.3, 3, 0.45), dark, { r0: 0.7, r1: 1.2, y0: -0.5, y1: 0.8, speed: 0.5, irregular: true, seed: 35 });
    k.spin = 0.2; k.bob = 0.09; k.bobSpeed = 0.8;
    k.tick(function (t) {
      var e = 0.5 + 0.5 * Math.sin(t * 2.3) * Math.sin(t * 0.7);
      core.glow.scale.setScalar(1.1 + e * 0.7); shell.material.uniforms.uT.value = t;
      shell.scale.set(1 + 0.05 * Math.sin(t * 1.3), 1 + 0.07 * Math.sin(t * 0.9 + 1), 1 + 0.05 * Math.cos(t * 1.1));
      for (var j = 0; j < veins.length; j++) veins[j].opacity = 0.45 + 0.5 * Math.abs(Math.sin(t * 1.4 + j * 1.7));
    });
  };

  // 04 CELESTIAL CROWN — 금 장식 띠 위로 흰 결정이 둘러선 왕관, 가운데 떠 있는 금빛 코어
  BUILD.crown = function (k) {
    var gold = metal(0xffc64a, 0.22, 0x8a5a00, 0.35);
    var white = k.crystal(0xfffaf0, { glow: 0.4, emissive: 0xffe9b0, opacity: 0.92, double: true });
    var gem = basic(0xfffbe6), i, a;
    k.part(new THREE.Mesh(lathe([[0.15, -0.9], [0.25, -0.62], [0.33, -0.34], [0.4, -0.12]], 8), white));
    [[0.42, 0.045, -0.1], [0.345, 0.03, -0.34], [0.265, 0.025, -0.62]].forEach(function (b) {
      var m = k.part(new THREE.Mesh(new THREE.TorusGeometry(b[0], b[1], 10, 48), gold)); m.rotation.x = Math.PI / 2; m.position.y = b[2];
    });
    var orn = new THREE.OctahedronGeometry(0.055), jewel = new THREE.IcosahedronGeometry(0.03, 0);
    var tall = shardGeo(0.085, 1.08, 6), low = shardGeo(0.066, 0.62, 6), arch = new THREE.TorusGeometry(0.155, 0.014, 6, 16, Math.PI);
    for (i = 0; i < 8; i++) {
      a = i / 8 * TAU;
      k.spike(i % 2 ? low : tall, white, a, 0.4, -0.08, i % 2 ? 0.22 : 0.12);
      var o = k.part(new THREE.Mesh(orn, gold)); o.position.set(Math.cos(a) * 0.49, -0.1, Math.sin(a) * 0.49); o.scale.y = 1.5;
      var a2 = a + TAU / 16;
      var j = k.part(new THREE.Mesh(jewel, gem)); j.position.set(Math.cos(a2) * 0.47, -0.1, Math.sin(a2) * 0.47);
      if (i % 2) {                                        // 낮은 결정을 감싸는 금 아치
        var ar = k.part(new THREE.Mesh(arch, gold)); ar.position.set(Math.cos(a) * 0.43, -0.06, Math.sin(a) * 0.43); ar.rotation.y = Math.PI / 2 - a;
      }
    }
    var core = k.core(0.13, 0xfff4c8, 0.36, 0xffc94a, 1.6);
    var halo = k.glow(0xffd98a, 3.0, 0.3, 0.2);
    var star = new THREE.OctahedronGeometry(0.05); star.scale(1, 1.7, 1);
    k.orbit(4, star, gem, { r0: 0.52, r1: 0.52, y0: 1.2, y1: 1.2, speed: 0.3, s0: 1, s1: 1, seed: 41 });     // 왕관 위에 뜬 작은 별
    k.ring(0.66, 0.008, 0xffe08a, 0.5, 0.2, 0.5, 0.3);
    k.ring(0.78, 0.006, 0xfff4c8, -0.7, 0.3, -0.35, 0.3);
    k.ring(0.9, 0.005, 0xffd15c, 1.2, -0.4, 0.25, 0.3);
    k.dust(46, 0xfff0b8, { size: 0.13, star: true, twinkle: true, mode: 'float', r: 1.15, h: 2.1, y: -0.85, seed: 42 });
    k.dust(24, 0xffd98a, { size: 0.05, mode: 'rise', r: 0.7, h: 2.0, y: -0.9, speed: 0.08, seed: 43 });
    k.spin = 0.3;
    k.tick(function (t) {                                 // 주기적으로 밝아지는 신성한 빛
      var e = Math.pow(Math.max(0, Math.sin(t * 0.9)), 3);
      halo.material.opacity = 0.14 + e * 0.36; gold.emissiveIntensity = 0.35 + e * 0.55; white.emissiveIntensity = 0.4 + e * 0.5;
      core.glow.scale.setScalar(1.6 + e * 0.8);
    });
  };

  // 05 BLOOD ECLIPSE — 한쪽으로 뻗은 검붉은 칼날, 검은 사슬, 뒤에 뜬 붉은 월식
  BUILD.blood = function (k) {
    var dark = k.crystal(0x1c0407, { glow: 0.2, emissive: 0x7a0810, metal: 0.35, rough: 0.28, env: 0.45 });
    var iron = metal(0x0c0c0f, 0.36), ironD = metal(0x0c0c0f, 0.36); ironD.side = THREE.DoubleSide;
    var i, a, veins = [];
    k.part(new THREE.Mesh(lathe([[0.2, -0.85], [0.3, -0.58], [0.34, -0.32], [0.41, -0.2]], 8), ironD));
    var stud = new THREE.ConeGeometry(0.04, 0.17, 4);
    for (i = 0; i < 8; i++) k.spike(stud, iron, i / 8 * TAU + 0.2, 0.4, -0.16, 0.7);
    var blade = shardGeo(0.17, 1, 3); blade.scale(1, 1, 0.38);       // 납작한 삼각 칼날
    var hs = [1.55, 1.28, 1.02, 0.8, 0.6];
    for (i = 0; i < 5; i++) {                             // 갈퀴처럼 한쪽으로 펼쳐진 다섯 칼날
      var m = k.spike(blade, dark, -0.95 + i * 0.47, 0.25, -0.26, 0.16 + i * 0.13); m.scale.y = hs[i];
      veins.push(k.edges(m, 0xff2a3a, 0.9));
    }
    for (i = 0; i < 2; i++) {
      var s = k.spike(blade, dark, 2.7 + i * 0.8, 0.27, -0.26, 0.55); s.scale.y = 0.5 - i * 0.12;
      veins.push(k.edges(s, 0xff2a3a, 0.8));
    }
    var core = k.core(0.11, 0xff6a6a, 0.16, 0xff1a2a, 1.3);
    k.chain(11, [0.38, -0.3, 0.1], [0.78, 0.36, 0.3], 0.34, iron, 0);
    k.chain(11, [-0.36, -0.32, -0.1], [-0.72, 0.22, -0.36], 0.38, iron, 2.1);
    k.chain(7, [0, -0.82, 0], [0.14, -1.42, 0.1], 0.04, iron, 4.2);
    var uE = { uT: { value: 0 }, uC: { value: new THREE.Color(0xff1a26) } };
    var ecl = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader(VS_FLAT,       // 붉은 테두리만 남은 검은 달
      'uniform float uT; uniform vec3 uC; varying vec2 vP;' +
      'void main(){ float r = length(vP); float a = atan(vP.y, vP.x); float disc = 1.0 - smoothstep(0.56, 0.6, r);' +
      ' float cres = 0.55 + 0.45 * cos(a - uT * 0.25); float ring = exp(-pow((r - 0.62) / 0.035, 2.0)) * cres;' +
      ' float corona = exp(-max(r - 0.62, 0.0) * 6.0) * step(0.6, r) * 0.55 * cres; float g = ring + corona;' +
      ' gl_FragColor = vec4(uC * g * 1.7, max(disc * 0.9, clamp(g, 0.0, 1.0))); }', uE, false));
    ecl.scale.setScalar(1.4); k.fx.add(ecl); k.boards.push(ecl);
    k.wave(0xff2030, 3.0, 0.3, 1.5, { y: 0.1 });
    k.wave(0xff2030, 3.0, 0.3, 1.5, { y: 0.1, phase: 0.5 });
    k.orbit(8, shardGeo(0.045, 0.28, 3, 0.45), iron, { r0: 0.75, r1: 1.15, y0: -0.5, y1: 0.8, speed: 0.55, irregular: true, seed: 51 });
    k.dust(34, 0xff3b30, { size: 0.06, twinkle: true, mode: 'rise', r: 0.9, h: 2.0, y: -0.9, speed: 0.09, seed: 52 });
    k.spin = 0.28; k.bob = 0.08;
    k.tick(function (t, dt, cam) {
      uE.uT.value = t;
      if (cam) {                                          // 월식은 언제나 건틀릿 뒤편에 뜬다
        k.group.getWorldPosition(_v1); _v2.copy(_v1).sub(cam.position).normalize();
        ecl.position.set(_v2.x * 0.8, 0.15 + _v2.y * 0.8, _v2.z * 0.8);
      }
      var e = Math.pow(Math.max(0, Math.sin(t * 2.0)), 4);
      core.glow.scale.setScalar(1.2 + e * 0.8);
      for (var j = 0; j < veins.length; j++) veins[j].opacity = 0.35 + 0.65 * Math.pow(Math.abs(Math.sin(t * 1.1 - j * 0.6)), 2);   // 균열을 따라 흐르는 붉은 빛
    });
  };

  // 06 SINGULARITY — 빛을 삼키는 블랙홀 코어, 떨어져 떠 있는 초대형 결정, 찢어진 손목
  BUILD.sing = function (k) {
    var dark = k.crystal(0x05040b, { glow: 0.3, emissive: 0x1c1150, metal: 0.4, rough: 0.28, env: 0.4 });
    var rnd = rng(61), i, edgeMats = [];
    k.part(new THREE.Mesh(new THREE.SphereGeometry(0.34, 28, 18), new THREE.MeshBasicMaterial({ color: 0x000000 })));     // 사건의 지평선
    var uL = { uT: { value: 0 }, uB: { value: 0 }, uC1: { value: new THREE.Color(0xeaf2ff) }, uC2: { value: new THREE.Color(0x7a3cff) } };
    var lens = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader(VS_FLAT,      // 광자 고리 + 휘어져 보이는 빛 (중력 렌즈)
      'uniform float uT; uniform float uB; uniform vec3 uC1; uniform vec3 uC2; varying vec2 vP;' +
      'void main(){ float r = length(vP); float a = atan(vP.y, vP.x); float ring = exp(-pow((r - 0.36) / 0.022, 2.0));' +
      ' float halo = exp(-max(r - 0.36, 0.0) * 5.5) * step(0.345, r) * 0.45;' +
      ' float arc = exp(-pow((r - 0.62) / 0.05, 2.0)) * 0.3 * (0.55 + 0.45 * sin(a * 2.0 + uT * 0.8));' +
      ' float g = (ring + halo + arc) * (1.0 + uB * 1.6); gl_FragColor = vec4(mix(uC1, uC2, smoothstep(0.3, 0.85, r)) * g, g); }', uL, true));
    lens.scale.setScalar(1.2); k.fx.add(lens); k.boards.push(lens);
    var uD = { uT: { value: 0 }, uC1: { value: new THREE.Color(0xdfeaff) }, uC2: { value: new THREE.Color(0x6a2cff) } };
    var disk = new THREE.Mesh(new THREE.RingGeometry(0.42, 1.08, 96, 1), shader(VS_FLAT,       // 소용돌이치는 강착 원반
      'uniform float uT; uniform vec3 uC1; uniform vec3 uC2; varying vec2 vP;' +
      'void main(){ float r = length(vP); float a = atan(vP.y, vP.x); float u = (r - 0.42) / 0.66;' +
      ' float band = (0.55 + 0.45 * sin(a * 3.0 - uT * 2.2 + u * 14.0)) * (0.6 + 0.4 * sin(a * 7.0 + uT * 1.3 - u * 30.0));' +
      ' float edge = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.5, 1.0, u)); float g = band * edge;' +
      ' gl_FragColor = vec4(mix(uC1, uC2, smoothstep(0.0, 0.8, u)) * g * 1.3, g); }', uD, true, THREE.DoubleSide));
    var tiltG = new THREE.Group(); disk.rotation.set(-Math.PI / 2 + 0.32, 0, 0.18); tiltG.add(disk); k.fx.add(tiltG);
    var sh1 = new THREE.Mesh(new THREE.SphereGeometry(0.52, 28, 18), fresnel(0x000000, 0x8a4dff, 3.0, 0.55, 0.02, true));     // 보라 에너지 층
    var sh2 = new THREE.Mesh(new THREE.SphereGeometry(0.68, 28, 18), fresnel(0x000000, 0xcfe4ff, 4.0, 0.35, 0.03, true));     // 청백 에너지 층
    k.fx.add(sh1); k.fx.add(sh2);
    var giants = [];
    [[0.2, 1.75, 5, 0.6, -0.55, -0.18, -0.2, 0], [0.15, 1.3, 4, -0.66, -0.25, 0.22, 0.32, 0], [0.12, 1.0, 4, 0.1, -1.25, 0.55, 0.1, 0.25],
      [0.13, 0.9, 4, -0.35, -0.75, -0.5, 0.5, Math.PI], [0.1, 0.7, 3, 0.5, -0.7, 0.45, -0.4, Math.PI]].forEach(function (g, gi) {
      var m = k.part(new THREE.Mesh(shardGeo(g[0], g[1], g[2]), dark));      // 본체와 떨어진 채 저마다 떠 있는 거대한 결정
      m.position.set(g[3], g[4], g[5]); m.rotation.set(g[7], 0, g[6]);
      edgeMats.push(k.edges(m, gi % 2 ? 0x9f7bff : 0xcfe0ff, 0.85));
      giants.push({ m: m, y: g[4], ph: gi * 1.9 });
    });
    var plate = shardGeo(0.09, 0.42, 4); plate.scale(1, 1, 0.5);
    var torn = [];
    for (i = 0; i < 9; i++) {                             // 찢어진 손목: 서로 떨어져 숨 쉬듯 벌어지는 조각들
      var a = i / 9 * TAU + (rnd() - 0.5) * 0.4, r = 0.46 + rnd() * 0.12;
      var p = k.spike(plate, dark, a, r, -0.98 + (rnd() - 0.5) * 0.16, (rnd() - 0.5) * 0.9);
      p.scale.y = 0.7 + rnd() * 0.8;
      torn.push({ m: p, a: a, r: r, ph: rnd() * 6 });
    }
    function rift(color, rad, seed) {                     // 조각 사이로 드러난 시공간의 균열
      var rr = rng(seed), n = 54, arr = new Float32Array(n * 6), px = 0, py = 0, pz = 0, j;
      for (j = 0; j <= n; j++) {
        var an = j / n * TAU, rd = rad + (rr() - 0.5) * 0.16, x = Math.cos(an) * rd, y = -0.84 + (rr() - 0.5) * 0.14, z = Math.sin(an) * rd;
        if (j > 0) { arr.set([px, py, pz, x, y, z], (j - 1) * 6); }
        px = x; py = y; pz = z;
      }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      var l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      k.part(l); return l.material;
    }
    var rift1 = rift(0xe6dcff, 0.5, 62), rift2 = rift(0x8a4dff, 0.56, 63);
    k.orbit(14, shardGeo(0.05, 0.34, 3, 0.45), dark, { r0: 0.9, r1: 1.5, y0: -0.6, y1: 0.7, speed: 0.6, irregular: true, seed: 64 });
    k.ring(1.0, 0.007, 0xb48cff, 0.9, 0.2, 0.9);          // 서로 다른 속도로 도는 세 고리
    k.ring(1.18, 0.005, 0xcfe4ff, -0.5, 0.6, -0.55);
    k.ring(1.34, 0.004, 0x7a4dff, 1.4, -0.3, 0.3);
    k.dust(70, 0xcbd6ff, { size: 0.05, mode: 'spiral', r: 1.5, h: 0.5, y: 0, speed: 0.12, seed: 65 });
    k.wave(0x9f8cff, 4, 0.4, 2.2, { facing: true, opacity: 0.6 });        // 주기적인 중력파
    k.wave(0x7a5cff, 4, 0.4, 2.2, { phase: 0.5, opacity: 0.5 });
    var flash = k.glow(0xcdbcff, 1.2, 0, 0);
    var bn = 90, bpos = new Float32Array(bn * 3), bdir = new Float32Array(bn * 4);
    for (i = 0; i < bn; i++) {
      var th = rnd() * TAU, cz = rnd() * 2 - 1, sr = Math.sqrt(1 - cz * cz);
      bdir[i * 4] = Math.cos(th) * sr; bdir[i * 4 + 1] = cz * 0.5; bdir[i * 4 + 2] = Math.sin(th) * sr; bdir[i * 4 + 3] = 0.4 + rnd() * 0.6;
    }
    var bgeo = new THREE.BufferGeometry(); bgeo.setAttribute('position', new THREE.BufferAttribute(bpos, 3));
    var blast = new THREE.Points(bgeo, new THREE.PointsMaterial({ size: 0.09, map: tex('soft'), color: 0xd6c8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    blast.frustumCulled = false; blast.visible = false; k.fx.add(blast);
    k.spin = 0.12; k.bob = 0.1; k.bobSpeed = 0.7;
    var PERIOD = 9, LEN = 1.4;
    k.tick(function (t, dt) {
      var j, ph = t % PERIOD, b = ph < LEN ? Math.sin(Math.PI * ph / LEN) : 0;       // 일정 주기의 블랙홀 에너지 방출
      k.burst = k.state === 'idle' ? b : 0;
      uL.uT.value = t; uL.uB.value = b; uD.uT.value = t;
      sh1.material.uniforms.uT.value = t; sh2.material.uniforms.uT.value = t;
      sh1.material.uniforms.uAlpha.value = 0.55 + b * 0.45; sh2.material.uniforms.uAlpha.value = 0.35 + b * 0.5;
      sh2.scale.setScalar(1 + b * 0.25);
      tiltG.rotation.y += dt * 0.15;
      flash.material.opacity = b * 0.7; flash.scale.setScalar(1.2 + b * 2.6);
      blast.visible = ph < LEN;
      if (blast.visible) {
        var f = ph / LEN;
        for (j = 0; j < bn; j++) {
          var rr = 0.4 + f * 2.6 * bdir[j * 4 + 3];
          bpos[j * 3] = bdir[j * 4] * rr; bpos[j * 3 + 1] = bdir[j * 4 + 1] * rr; bpos[j * 3 + 2] = bdir[j * 4 + 2] * rr;
        }
        bgeo.attributes.position.needsUpdate = true; blast.material.opacity = (1 - f) * 0.9;
      }
      for (j = 0; j < giants.length; j++) giants[j].m.position.y = giants[j].y + Math.sin(t * 0.6 + giants[j].ph) * 0.07 + b * 0.05;
      for (j = 0; j < torn.length; j++) {
        var q = torn[j], rad = q.r * (1 + 0.09 * Math.sin(t * 0.8 + q.ph) + b * 0.2);
        q.m.position.x = Math.cos(q.a) * rad; q.m.position.z = Math.sin(q.a) * rad;
      }
      rift1.opacity = 0.55 + 0.45 * Math.sin(t * 7.0) * Math.sin(t * 2.3); rift2.opacity = 0.5 + 0.4 * Math.sin(t * 3.1 + 1.0);
      for (j = 0; j < edgeMats.length; j++) edgeMats[j].opacity = 0.5 + 0.4 * Math.sin(t * 1.2 + j) + b * 0.4;
    });
  };

  // 07 RUNE BASTION — 각진 검은 블록을 쌓아 만든 손, 그 위에 새겨진 연두빛 문양과 둥근 인장
  function block(w, h, d, r) {                            // 모서리를 깎은 블록 (깎인 면이 빛을 받아 덩어리가 또렷해진다)
    r = r === undefined ? 0.016 : r;
    return fin([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], d, r);
  }
  function fin(pts, d, r) {                               // 다각형 판 (pts 는 반시계 방향 바깥 윤곽)
    r = r === undefined ? 0.014 : r;
    var cx = 0, cy = 0, s = new THREE.Shape(), i, x, y, l;
    for (i = 0; i < pts.length; i++) { cx += pts[i][0] / pts.length; cy += pts[i][1] / pts.length; }
    for (i = 0; i < pts.length; i++) {                    // 깎는 만큼 안으로 줄여 두면 바깥 치수가 그대로 남는다
      x = pts[i][0] - cx; y = pts[i][1] - cy; l = Math.sqrt(x * x + y * y) || 1;
      x = pts[i][0] - x / l * r * 1.3; y = pts[i][1] - y / l * r * 1.3;
      if (i) s.lineTo(x, y); else s.moveTo(x, y);
    }
    s.closePath();
    var g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 1, steps: 1 });
    g.translate(0, 0, -(d - 2 * r) / 2);
    return g;
  }
  function runeTex(kind) {                                // 'glyph' 네모 문양 16칸 · 'seal' 둥근 인장
    if (TEX[kind]) return TEX[kind];
    var S = 512, c = document.createElement('canvas'); c.width = c.height = S;
    var g = c.getContext('2d'), rnd = rng(77), i, j, a;
    g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = g.lineJoin = 'square'; g.shadowColor = '#fff';
    if (kind === 'glyph') {
      var C = S / 4;
      for (i = 0; i < 16; i++) {
        g.save(); g.translate((i % 4) * C + C / 2, Math.floor(i / 4) * C + C / 2);
        var u = C * 0.16, round = i % 4 === 3;                              // 네 칸에 하나는 둥근 문양
        g.lineWidth = C * 0.075; g.shadowBlur = C * 0.1;
        g.beginPath();
        if (round) { g.arc(0, 0, u * 2, rnd() * 3, rnd() * 3 + 4.4); }
        else {                                                               // 한쪽이 트인 네모 테두리
          var gap = Math.floor(rnd() * 4), cor = [[-2, -2], [2, -2], [2, 2], [-2, 2]];
          for (j = 0; j < 4; j++) { a = cor[(gap + 1 + j) % 4]; if (j) g.lineTo(a[0] * u, a[1] * u); else g.moveTo(a[0] * u, a[1] * u); }
        }
        g.stroke();
        var px = Math.round(rnd() * 2 - 1), py = Math.round(rnd() * 2 - 1);  // 안쪽 획: 격자 위를 직각으로 꺾으며 걷는다
        g.beginPath(); g.moveTo(px * u, py * u);
        for (j = 0; j < 3; j++) {
          if (j % 2 === (i & 1)) px = px > 0 ? -1 : (px < 0 ? 1 : (rnd() < 0.5 ? -1 : 1)); else py = py > 0 ? -1 : (py < 0 ? 1 : (rnd() < 0.5 ? -1 : 1));
          g.lineTo(px * u, py * u);
        }
        g.stroke();
        if (rnd() < 0.6) g.fillRect(Math.round(rnd() * 2 - 1) * u - u * 0.28, Math.round(rnd() * 2 - 1) * u - u * 0.28, u * 0.56, u * 0.56);
        g.restore();
      }
    } else {
      g.translate(S / 2, S / 2); g.shadowBlur = 10;
      g.lineWidth = 9; g.beginPath(); g.arc(0, 0, 236, 0, TAU); g.stroke();
      g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 212, 0, TAU); g.stroke();
      g.beginPath(); g.arc(0, 0, 96, 0, TAU); g.stroke();
      for (i = 0; i < 2; i++) {                                              // 원 안에 맞물린 두 개의 네모
        g.save(); g.rotate(i * Math.PI / 4); g.lineWidth = i ? 4 : 8; g.strokeRect(-150, -150, 300, 300); g.restore();
      }
      g.lineWidth = 8; g.strokeRect(-44, -44, 88, 88);
      g.save(); g.rotate(Math.PI / 4); g.fillRect(-17, -17, 34, 34); g.restore();
      for (i = 0; i < 24; i++) {                                             // 바깥 눈금 — 네모 점과 긴 눈금이 번갈아 온다
        g.save(); g.rotate(i / 24 * TAU);
        if (i % 3 === 0) g.fillRect(-9, -205, 18, 18); else g.fillRect(-2.5, -208, 5, 22);
        g.restore();
      }
      for (i = 0; i < 4; i++) { g.save(); g.rotate(i * Math.PI / 2 + Math.PI / 4); g.fillRect(-4, -150, 8, 46); g.restore(); }
    }
    var t = new THREE.CanvasTexture(c); t.anisotropy = 4;
    return (TEX[kind] = t);
  }
  BUILD.rune = function (k) {
    var GLOW = 0xd6ff5c, GLOW2 = 0x8cff3a, lite = !!(window.PERF && window.PERF.low);      // 저사양: 작은 장식을 덜어 낸다
    var dark = new THREE.MeshStandardMaterial({ color: 0x15171c, metalness: 0.75, roughness: 0.42, envMapIntensity: 0.9 });
    var trim = new THREE.MeshStandardMaterial({ color: 0x2b2f38, metalness: 0.9, roughness: 0.3, envMapIntensity: 1.1 });
    var lit = [0, 1, 2].map(function () {                 // 문양은 세 무리로 나뉘어 서로 다른 박자로 숨 쉰다
      return new THREE.MeshBasicMaterial({ map: runeTex('glyph'), color: GLOW, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    });
    var seam = new THREE.MeshBasicMaterial({ color: GLOW2, toneMapped: false });
    var sealM = new THREE.MeshBasicMaterial({ map: runeTex('seal'), color: GLOW, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    var cell = 0;
    function glyph(parent, size, x, y, z, ry, rx) {       // 블록 면 위에 문양 한 칸을 붙인다
      var g = new THREE.PlaneGeometry(size, size), uv = g.attributes.uv, c = cell++ % 16, u0 = (c % 4) / 4, v0 = 1 - (Math.floor(c / 4) + 1) / 4;
      for (var i = 0; i < 4; i++) uv.setXY(i, u0 + uv.getX(i) / 4, v0 + uv.getY(i) / 4);
      var m = new THREE.Mesh(g, lit[cell % 3]); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, 0); parent.add(m); return m;
    }
    function mesh(geo, mat, x, y, z) { var m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); return m; }
    function hinge(parent, r, len, y) {                   // 마디마다 들어가는 둥근 축
      var m = mesh(new THREE.CylinderGeometry(r, r, len, 14), trim, 0, y, 0); m.rotation.z = Math.PI / 2; parent.add(m);
      if (!lite) [-1, 1].forEach(function (s) { var c = mesh(new THREE.CircleGeometry(r * 0.55, 14), seam, s * (len / 2 + 0.002), y, 0); c.rotation.y = s * Math.PI / 2; parent.add(c); });
    }
    var i, m;

    // --- 팔뚝: 네모 테두리 → 둥근 고리 → 블록 순으로 쌓는다
    k.part(mesh(block(0.66, 0.1, 0.6, 0.02), dark, 0, -0.86, 0));
    m = k.part(mesh(new THREE.TorusGeometry(0.3, 0.035, 8, 40), trim, 0, -0.78, 0)); m.rotation.x = Math.PI / 2;
    m = k.part(mesh(new THREE.TorusGeometry(0.3, 0.012, 6, 40), seam, 0, -0.745, 0)); m.rotation.x = Math.PI / 2;
    var arm = k.part(mesh(block(0.48, 0.5, 0.44, 0.022), dark, 0, -0.5, 0));
    k.part(mesh(block(0.495, 0.016, 0.455, 0.004), seam, 0, -0.6, 0));                 // 블록 사이로 새어 나오는 빛
    k.part(mesh(block(0.38, 0.4, 0.06), trim, 0, -0.49, 0.235));                    // 앞 덧판
    glyph(arm, 0.2, 0, 0.07, 0.27); glyph(arm, 0.11, -0.09, -0.11, 0.27); glyph(arm, 0.11, 0.09, -0.11, 0.27);
    glyph(arm, 0.24, 0, 0.02, -0.223, Math.PI);
    // 양옆과 뒤로 솟은 뾰족한 판
    var wing = [[-0.16, -0.3], [0.16, -0.3], [0.2, 0.05], [0.06, 0.42], [-0.12, 0.16]];
    [-1, 1].forEach(function (s) {
      var w = k.part(mesh(fin(wing, 0.07), dark, s * 0.3, -0.42, -0.02));
      w.rotation.set(0, s * Math.PI / 2, 0); w.rotation.z = 0; w.rotateX(-0.22);
      glyph(w, 0.17, 0.02, -0.08, 0.037); glyph(w, 0.09, 0.03, 0.14, 0.037);
      var w2 = k.part(mesh(fin(wing, 0.05), trim, s * 0.37, -0.55, -0.04));
      w2.rotation.y = s * Math.PI / 2; w2.rotateX(-0.42); w2.scale.setScalar(0.7);
    });
    m = k.part(mesh(fin([[-0.15, -0.3], [0.15, -0.3], [0.19, 0.1], [0, 0.5], [-0.19, 0.1]], 0.07), dark, 0, -0.38, -0.27)); m.rotateX(-0.2);
    glyph(m, 0.2, 0, -0.05, -0.037, Math.PI); glyph(m, 0.1, 0, 0.2, -0.037, Math.PI);

    // --- 손목: 둥근 관절과 빛나는 고리
    k.part(mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.14, 24), trim, 0, -0.19, 0));
    m = k.part(mesh(new THREE.TorusGeometry(0.225, 0.014, 6, 40), seam, 0, -0.19, 0)); m.rotation.x = Math.PI / 2;

    // --- 손등: 블록 한가운데에 박힌 둥근 인장
    var hand = k.part(mesh(block(0.54, 0.4, 0.3, 0.024), dark, 0, 0.08, 0));
    k.part(mesh(block(0.555, 0.014, 0.315, 0.004), seam, 0, -0.07, 0));
    m = mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.05, 32), trim, 0, 0.01, -0.155); m.rotation.x = Math.PI / 2; hand.add(m);
    m = mesh(new THREE.TorusGeometry(0.168, 0.011, 6, 48), seam, 0, 0.01, -0.182); hand.add(m);
    var seal = mesh(new THREE.CircleGeometry(0.15, 40), sealM, 0, 0.01, -0.183); seal.rotation.y = Math.PI; hand.add(seal);
    glyph(hand, 0.09, -0.21, 0.13, -0.153, Math.PI); glyph(hand, 0.09, 0.21, 0.13, -0.153, Math.PI);
    glyph(hand, 0.09, -0.21, -0.12, -0.153, Math.PI); glyph(hand, 0.09, 0.21, -0.12, -0.153, Math.PI);
    glyph(hand, 0.2, 0, 0, 0.153);                                                  // 손바닥
    glyph(hand, 0.13, 0.273, 0, 0, Math.PI / 2); glyph(hand, 0.13, -0.273, 0, 0, -Math.PI / 2);

    // 너클 보호판과 둥근 징, 손 옆으로 뻗은 날개판
    var guard = k.part(mesh(block(0.6, 0.1, 0.16, 0.018), trim, 0, 0.275, -0.1));
    for (i = 0; i < 4; i++) {
      m = mesh(new THREE.CylinderGeometry(0.034, 0.04, 0.03, 16), dark, -0.2 + i * 0.1333, 0, -0.09); m.rotation.x = Math.PI / 2; guard.add(m);
      m = mesh(new THREE.CircleGeometry(0.02, 16), seam, -0.2 + i * 0.1333, 0, -0.106); m.rotation.y = Math.PI; guard.add(m);
    }
    [-1, 1].forEach(function (s) {
      var w = k.part(mesh(fin([[-0.1, -0.18], [0.1, -0.2], [0.13, 0.06], [-0.02, 0.3], [-0.11, 0.08]], 0.045), dark, s * 0.3, 0.06, -0.06));
      w.rotation.y = s * Math.PI / 2; w.rotateX(-0.3);
      glyph(w, 0.1, 0, -0.04, 0.025);
    });

    // --- 손가락: 세 마디 블록, 마디마다 둥근 축
    var curls = [];
    function finger(x, y, z, w, len, tilt, splay) {
      var root = new THREE.Group(); root.position.set(x, y, z); root.rotation.z = splay; k.part(root);
      var p1 = new THREE.Group(), p2 = new THREE.Group(), p3 = new THREE.Group();
      root.add(p1); p1.add(p2); p2.position.y = len; p2.add(p3); p3.position.y = len * 0.82;
      p1.add(mesh(block(w, len * 0.92, w * 1.15), dark, 0, len * 0.5, 0)); hinge(p1, w * 0.42, w * 1.06, 0);
      p2.add(mesh(block(w * 0.94, len * 0.76, w * 1.05), dark, 0, len * 0.41, 0)); hinge(p2, w * 0.38, w * 1.0, 0);
      p3.add(mesh(block(w * 0.86, len * 0.62, w * 0.94), trim, 0, len * 0.33, 0)); hinge(p3, w * 0.34, w * 0.92, 0);
      glyph(p1, w * 0.78, 0, len * 0.5, -w * 0.58, Math.PI);
      glyph(p2, w * 0.62, 0, len * 0.41, -w * 0.53, Math.PI);
      curls.push({ p: [p1, p2, p3], base: tilt, ph: x * 4 });
      return root;
    }
    for (i = 0; i < 4; i++) finger(-0.2 + i * 0.1333, 0.295, 0, 0.118, i === 1 || i === 2 ? 0.2 : (i ? 0.165 : 0.18), 0.35, (i - 1.5) * -0.035);
    m = finger(0.29, -0.02, 0.06, 0.125, 0.17, 0.5, -0.75); m.rotation.y = -0.5;      // 엄지

    // --- 주변: 네모 틀과 둥근 고리가 서로 반대로 돈다
    var frames = [];
    [[0.6, 0.014, -0.3, 0.14, 0.08, 0.3], [0.74, 0.009, 0.25, -0.1, -0.12, -0.2]].forEach(function (f) {
      var gq = new THREE.Group(), fm = new THREE.MeshBasicMaterial({ color: GLOW, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      for (var j = 0; j < 4; j++) {                       // 모서리가 살짝 끊긴 네모 틀
        var bar = mesh(new THREE.BoxGeometry(f[0] * 1.6, f[1], f[1]), fm); bar.rotation.y = j * Math.PI / 2;
        bar.position.set(Math.sin(j * Math.PI / 2) * f[0], 0, Math.cos(j * Math.PI / 2) * f[0]); gq.add(bar);
        var nub = mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), fm); nub.position.set((j < 2 ? 1 : -1) * f[0], 0, (j % 2 ? 1 : -1) * f[0]); gq.add(nub);
      }
      var tiltG = new THREE.Group(); tiltG.rotation.set(f[3], 0, f[4]); tiltG.position.y = f[2]; tiltG.add(gq); k.fx.add(tiltG);
      frames.push({ g: gq, sp: f[5], m: fm });
    });
    var ringM = k.ring(0.84, 0.007, GLOW2, 0.3, -0.2, 0.5, 0.05, 0.7);
    k.ring(1.08, 0.004, GLOW, -0.45, 0.3, -0.3, -0.1, 0.45);
    var floor = mesh(new THREE.CircleGeometry(0.95, 48), sealM.clone(), 0, -1.0, 0); floor.rotation.x = -Math.PI / 2; floor.material.opacity = 0.55; k.fx.add(floor);
    var halo = mesh(new THREE.CircleGeometry(0.42, 40), sealM.clone(), 0, 0.3, -0.62); halo.material.opacity = 0.4; k.fx.add(halo); k.boards.push(halo);
    var aura = k.glow(GLOW2, 1.5, 0.05, 0.3);
    k.orbit(9, block(0.075, 0.075, 0.075, 0.008), dark, { r0: 0.72, r1: 1.15, y0: -0.6, y1: 0.75, speed: 0.4, irregular: true, seed: 71 });
    if (!lite) k.orbit(6, new THREE.BoxGeometry(0.035, 0.035, 0.035), seam, { r0: 0.6, r1: 1.05, y0: -0.7, y1: 0.8, speed: 0.6, irregular: true, seed: 72 });
    k.dust(26, GLOW, { size: 0.05, twinkle: true, mode: 'rise', r: 0.7, h: 2.0, y: -0.95, speed: 0.12, seed: 73 });
    k.spin = 0.32; k.bob = 0.06; k.bobSpeed = 0.9;
    k.tick(function (t, dt) {
      var j, c, grip = 0.5 + 0.5 * Math.sin(t * 0.9);     // 천천히 쥐었다 편다
      for (j = 0; j < curls.length; j++) {
        c = curls[j]; var g = c.base + (0.25 + 0.3 * grip) + 0.04 * Math.sin(t * 1.7 + c.ph);
        c.p[0].rotation.x = g * 0.75; c.p[1].rotation.x = g * 1.15; c.p[2].rotation.x = g * 0.9;
      }
      for (j = 0; j < 3; j++) lit[j].opacity = 0.55 + 0.45 * Math.sin(t * 1.6 + j * 2.1) * Math.sin(t * 0.53 + j);
      seal.rotation.z = t * 0.5; sealM.opacity = 0.75 + 0.25 * Math.sin(t * 2.2);
      floor.rotation.z = -t * 0.15;
      for (j = 0; j < frames.length; j++) { frames[j].g.rotation.y += dt * frames[j].sp; frames[j].m.opacity = 0.55 + 0.3 * Math.sin(t * 1.3 + j * 2); }
      ringM.opacity = 0.5 + 0.25 * Math.sin(t * 1.9);
      aura.scale.setScalar(1.4 + 0.3 * grip);
    });
  };

  window.Gauntlets.create = function (id, opts) {
    var def = BY_ID[id];
    return def ? new Kit(def, !!(opts && opts.instant)) : null;
  };
})();
