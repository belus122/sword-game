/*
 * gauntlet.js — 초월 건틀릿(모두 각진 블록 손)의 3D 모델 · 애니메이션 · 이펙트 (Three.js, 전부 코드로 만든다)
 *   Gauntlets.DEFS                    목록 (이름 · 등급 · 필요 원석 cost · 필요 검의 코어 core · 행운)
 *   Gauntlets.create(id, {instant})   인스턴스 생성. instant 가 아니면 장착 연출부터 시작한다
 *   soon 인 건틀릿은 목록에만 있고 create 가 null 을 돌려준다
 *     inst.group                      씬에 붙이는 루트 (위치 · 크기는 호출하는 쪽이 정한다)
 *     inst.update(t, dt, camera)      매 프레임 호출. 프레임마다 새 객체를 만들지 않는다
 *     inst.unequip() → inst.dead      해제 연출 후 dead 가 true 가 되면 dispose() 한다
 *     inst.burst                      0~1, SINGULARITY 의 방출 세기 (화면 왜곡 연출용)
 * 상태(원석 · 소유 · 장착)는 shop.js, 화면 연동과 제작소 UI 는 gauntlet-ui.js 가 맡는다.
 */
(function () {
  'use strict';
  var DEFS = [
    { id: 'rose', name: 'ROSE SOVEREIGN', title: '장미의 군주', grade: 'Rare', color: '#ff7eb6', cost: 100, core: 1, luck: 1, scale: 1 },
    { id: 'frost', name: 'FROZEN MONARCH', title: '빙결의 군주', grade: 'Epic', color: '#8fd6ff', cost: 500, core: 3, luck: 2, scale: 1 },
    { id: 'void', name: 'VOID REQUIEM', title: '공허의 진혼곡', grade: 'Legendary', color: '#a66bff', cost: 2000, core: 10, luck: 3, scale: 1.05 },
    { id: 'rune', name: 'RUNE BASTION', title: '각인의 수호자', grade: 'Ancient', color: '#d6ff5c', cost: 4000, core: 20, luck: 4, scale: 1.05 },
    { id: 'crown', name: 'CELESTIAL CROWN', title: '천상의 왕관', grade: 'Mythic', color: '#ffd66b', cost: 8000, core: 40, luck: 5, scale: 1.1 },
    { id: 'blood', name: 'BLOOD ECLIPSE', title: '혈월의 종말', grade: 'Divine', color: '#ff4458', cost: 30000, core: 150, luck: 7, scale: 1.15 },
    { id: 'sing', name: 'SINGULARITY', title: '특이점', grade: 'Transcendent', color: '#b9a2ff', cost: 100000, core: 500, luck: 10, scale: 1.45 },
    // 신규 5종: ash 소멸의 재 · offer 제단에 바칠 검 { lv 최소 단계, n 자루 } · all 앞의 신규 4종을 모두 보유. soon = 3D 모델이 아직 없어 제작 · 봉헌을 막아 둔 것
    { id: 'solar', name: 'SOLAR FORGE', title: '태양의 대장간', grade: 'Eternal', color: '#ff8a2b', cost: 100000, core: 500, ash: 200, offer: { lv: 21, n: 3 }, luck: 11, perk: '소멸의 재 획득 +30%', scale: 1.4, view: 1.16 },
    { id: 'abyss', name: 'ABYSS LEVIATHAN', title: '심연의 괴수', grade: 'Eternal', color: '#2fd6c0', cost: 150000, core: 700, ash: 400, offer: { lv: 22, n: 3 }, luck: 12, perk: '검 판매 원석 +10%', scale: 1.4, view: 1.12 },
    { id: 'chrono', name: 'CHRONO ARBITER', title: '시간의 심판자', grade: 'Eternal', color: '#d8b04a', cost: 200000, core: 1000, ash: 900, offer: { lv: 23, n: 2 }, luck: 13, perk: '실패 시 10% 확률로 되감기', scale: 1.4, view: 1.12 },
    { id: 'mono', name: 'MONOCHROME ORACLE', title: '흑백의 예언자', grade: 'Eternal', color: '#f2f2f2', cost: 300000, core: 1500, ash: 2000, offer: { lv: 23, n: 5 }, luck: 14, perk: '강화 중 포션 획득 1.5배', scale: 1.4, view: 1.08 },
    { id: 'lunar', name: 'LUNAR EMPRESS', title: '월화의 여제', grade: 'Eternal', color: '#d9ccff', cost: 400000, core: 2000, ash: 4000, offer: { lv: 24, n: 1 }, all: ['solar', 'abyss', 'chrono', 'mono'], luck: 16, perk: '강화 100회마다 50% 확률로 다음 2강 확정', scale: 1.4, view: 1.1 }
  ];
  // 목록에 보이는 한 줄 설명. {중괄호} 안은 건틀릿 색으로 칠한다
  var LINES = { rose: '{장미}는 가시로 왕좌를 지킨다.', frost: '이 손은 정말로 {차갑다}.', void: '{공허}가 마지막 노래를 부른다.', rune: '새겨진 {룬}이 부서짐을 막는다.', crown: '{하늘}이 허락한 자의 손.', blood: '{붉은 달}이 뜨면 끝이 시작된다.', sing: '모든 것은 {한 점}으로 돌아간다.',
    solar: '{태양}을 두드려 만든 손.', abyss: '{심해}가 이쪽을 보고 있다.', chrono: '{시간}은 두 번 심판한다.', mono: '색을 버리고 {답}을 얻었다.', lunar: '{달}과 꽃이 그녀에게 고개를 숙인다.' };
  DEFS.forEach(function (d) { d.line = LINES[d.id]; });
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
  var ONE_C = new THREE.Color(1, 1, 1);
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
  // 일곱 건틀릿 모두 각진 블록을 쌓아 만든 손(blockHand)이다. 재질 · 이음새 빛 · 손등 문장 · 손끝 · 테마 장식과 주변 이펙트로 서로 구별된다.
  var BUILD = {};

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

  // 손등 문장 — 테마마다 다른 도안을 네모 테두리 안에 그린다 (흰색으로 그리고 재질 색으로 물들인다)
  function emblemTex(kind) {
    var key = 'em_' + kind; if (TEX[key]) return TEX[key];
    var S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    var g = c.getContext('2d'), i, j;
    g.translate(S / 2, S / 2); g.strokeStyle = g.fillStyle = '#fff'; g.lineJoin = 'miter'; g.lineCap = 'square'; g.shadowColor = '#fff'; g.shadowBlur = 6;
    g.lineWidth = 8; g.strokeRect(-114, -114, 228, 228); g.lineWidth = 3; g.strokeRect(-98, -98, 196, 196);
    for (i = 0; i < 4; i++) { g.save(); g.rotate(i * Math.PI / 2); g.fillRect(-114, -114, 22, 22); g.restore(); }     // 네 귀퉁이의 네모 징
    g.lineWidth = 6; g.beginPath();
    if (kind === 'rose') {                                // 다섯 장의 마름모 꽃잎
      for (i = 0; i < 5; i++) { g.save(); g.rotate(i / 5 * TAU); g.moveTo(0, -12); g.lineTo(24, -46); g.lineTo(0, -82); g.lineTo(-24, -46); g.closePath(); g.restore(); }
      g.stroke(); g.save(); g.rotate(Math.PI / 4); g.fillRect(-13, -13, 26, 26); g.restore();
    } else if (kind === 'frost') {                        // 여섯 갈래 눈꽃
      for (i = 0; i < 6; i++) {
        g.save(); g.rotate(i / 6 * TAU); g.moveTo(0, -10); g.lineTo(0, -84);
        for (j = 0; j < 2; j++) { var y = -38 - j * 24, l = 20 - j * 5; g.moveTo(0, y); g.lineTo(l, y - l); g.moveTo(0, y); g.lineTo(-l, y - l); }
        g.restore();
      }
      g.stroke(); g.save(); g.rotate(Math.PI / 4); g.strokeRect(-12, -12, 24, 24); g.restore();
    } else if (kind === 'void') {                         // 감기지 않는 눈
      g.moveTo(-86, 0); g.quadraticCurveTo(0, -74, 86, 0); g.quadraticCurveTo(0, 74, -86, 0); g.stroke();
      g.beginPath(); g.arc(0, 0, 28, 0, TAU); g.stroke(); g.fillRect(-11, -11, 22, 22);
      for (i = 0; i < 4; i++) { g.save(); g.rotate(i * Math.PI / 2 + Math.PI / 4); g.fillRect(-3, -90, 6, 22); g.restore(); }
    } else if (kind === 'crown') {                        // 다섯 봉우리 왕관
      g.moveTo(-74, 46); g.lineTo(74, 46); g.lineTo(82, -34); g.lineTo(40, 6); g.lineTo(0, -66); g.lineTo(-40, 6); g.lineTo(-82, -34); g.closePath(); g.stroke();
      g.beginPath(); g.moveTo(-74, 66); g.lineTo(74, 66); g.stroke();
      [[-82, -34], [0, -66], [82, -34]].forEach(function (p) { g.save(); g.translate(p[0], p[1] - 14); g.rotate(Math.PI / 4); g.fillRect(-8, -8, 16, 16); g.restore(); });
    } else if (kind === 'blood') {                        // 핏빛 월식과 흘러내리는 세 줄기
      g.lineWidth = 9; g.arc(0, -10, 62, 0, TAU); g.stroke();
      g.beginPath(); g.arc(0, -10, 62, -0.5 * Math.PI, 0.5 * Math.PI); g.arc(-22, -10, 56, 0.5 * Math.PI, -0.5 * Math.PI, true); g.fill();
      for (i = -1; i <= 1; i++) g.fillRect(i * 28 - 4, 56, 8, 26 + (i === 0 ? 14 : 0));
    } else if (kind === 'solar') {                       // 열두 갈래 햇살과 가운데의 모루
      for (i = 0; i < 12; i++) { g.save(); g.rotate(i / 12 * TAU); g.moveTo(-9, -58); g.lineTo(0, i % 2 ? -76 : -92); g.lineTo(9, -58); g.restore(); }
      g.stroke(); g.beginPath(); g.arc(0, 0, 50, 0, TAU); g.stroke();
      g.beginPath(); g.moveTo(-34, -18); g.lineTo(30, -18); g.lineTo(30, -4); g.lineTo(10, 4); g.lineTo(10, 14); g.lineTo(22, 26); g.lineTo(-22, 26); g.lineTo(-10, 14); g.lineTo(-10, 4); g.closePath(); g.fill();
    } else if (kind === 'abyss') {                       // 삼지창과 그 아래의 물결
      g.lineWidth = 9; g.moveTo(0, 62); g.lineTo(0, -70); g.moveTo(-44, -52); g.lineTo(-44, -18); g.quadraticCurveTo(-42, 8, 0, 8); g.quadraticCurveTo(42, 8, 44, -18); g.lineTo(44, -52); g.stroke();
      [[-44, -52], [0, -70], [44, -52]].forEach(function (p) { g.beginPath(); g.moveTo(p[0], p[1] - 20); g.lineTo(p[0] + 13, p[1] + 8); g.lineTo(p[0] - 13, p[1] + 8); g.fill(); });
      g.lineWidth = 5; for (i = 0; i < 2; i++) { g.beginPath(); for (j = -80; j <= 80; j += 4) { var wy = 44 + i * 22 + Math.sin(j / 80 * TAU) * 8; if (j > -80) g.lineTo(j, wy); else g.moveTo(j, wy); } g.stroke(); }
    } else if (kind === 'chrono') {                       // 시계판 위에 놓인 심판의 저울
      g.lineWidth = 5; g.arc(0, 0, 86, 0, TAU); g.stroke(); for (i = 0; i < 12; i++) { g.save(); g.rotate(i / 12 * TAU); g.fillRect(-2.5, -84, 5, i % 3 ? 9 : 18); g.restore(); }
      g.lineWidth = 6; g.beginPath(); g.moveTo(0, -46); g.lineTo(0, 46); g.moveTo(-24, 48); g.lineTo(24, 48); g.moveTo(-46, -30); g.lineTo(46, -30); g.stroke(); g.lineWidth = 3;
      for (i = -1; i <= 1; i += 2) { g.beginPath(); g.moveTo(i * 44 - 18, 10); g.lineTo(i * 44, -30); g.lineTo(i * 44 + 18, 10); g.stroke(); g.beginPath(); g.arc(i * 44, 10, 18, 0, Math.PI); g.fill(); }
    } else if (kind === 'mono') {                         // 태극 무늬 눈
      g.lineWidth = 6; g.moveTo(-90, 0); g.quadraticCurveTo(0, -88, 90, 0); g.quadraticCurveTo(0, 88, -90, 0); g.stroke();
      g.beginPath(); g.arc(0, 0, 36, 0, TAU); g.stroke(); g.beginPath(); g.arc(0, 0, 36, -Math.PI / 2, Math.PI / 2); g.arc(0, 18, 18, Math.PI / 2, -Math.PI / 2, true); g.arc(0, -18, 18, Math.PI / 2, -Math.PI / 2); g.fill();
      for (i = 0; i < 4; i++) { g.save(); g.rotate(i * Math.PI / 2 + Math.PI / 4); g.fillRect(-3, -92, 6, 18); g.restore(); }
    } else if (kind === 'lunar') {                        // 초승달에 안긴 여섯 잎 꽃
      g.arc(0, 0, 86, 0.12 * Math.PI, 1.62 * Math.PI); g.arc(20, -14, 70, 1.62 * Math.PI, 0.12 * Math.PI, true); g.closePath(); g.fill();
      g.save(); g.translate(18, -8); g.lineWidth = 4;
      for (i = 0; i < 6; i++) { g.save(); g.rotate(i / 6 * TAU); g.beginPath(); g.moveTo(0, -8); g.quadraticCurveTo(18, -26, 0, -50); g.quadraticCurveTo(-18, -26, 0, -8); g.stroke(); g.restore(); }
      g.beginPath(); g.arc(0, 0, 6, 0, TAU); g.fill(); g.restore();
    } else {                                              // 'sing' — 지평선을 둘러싼 고리와 빨려 드는 세 줄기
      g.lineWidth = 5; [34, 58, 80].forEach(function (r) { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); });
      for (i = 0; i < 3; i++) { g.save(); g.rotate(i / 3 * TAU); g.beginPath(); g.moveTo(90, 0); g.quadraticCurveTo(60, -60, 0, -34); g.stroke(); g.restore(); }
      g.fillRect(-12, -12, 24, 24);
    }
    var t = new THREE.CanvasTexture(c); t.anisotropy = 4;
    return (TEX[key] = t);
  }

  // 블록 손 — 일곱 건틀릿이 함께 쓰는 몸체: 네모 팔뚝 → 둥근 손목 → 블록 손등(문장) → 너클판 → 세 마디 손가락.
  //   o.body / o.trim  몸체 · 덧판 재질      o.seam  블록 틈으로 새는 빛의 색      o.emblem / o.emblemColor  손등 문장
  //   o.glyph  문양 색 (RUNE BASTION 만)      o.tip(p3, w, len)  손끝 장식      o.grip  쥐었다 펴는 빠르기
  //   돌려주는 h.grip 은 지금 쥔 정도(0~1), h.lite 는 저사양 여부다.
  function blockHand(k, o) {
    var dark = o.body, trim = o.trim, lite = !!(window.PERF && window.PERF.low), h = { grip: 0, lite: lite };
    var seam = h.seam = new THREE.MeshBasicMaterial({ color: o.seam, toneMapped: false });
    var lit = h.lit = o.glyph ? [0, 1, 2].map(function () {                 // 문양은 세 무리로 나뉘어 서로 다른 박자로 숨 쉰다
      return new THREE.MeshBasicMaterial({ map: runeTex('glyph'), color: o.glyph, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    }) : [];
    var emM = h.emblemMat = new THREE.MeshBasicMaterial({ map: o.emblem, color: o.emblemColor || o.seam, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    var cell = 0;
    function glyph(parent, size, x, y, z, ry, rx) {       // 블록 면 위에 문양 한 칸을 붙인다 (문양이 없는 건틀릿은 건너뛴다)
      if (!lit.length) return null;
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
    var arm = h.arm = k.part(mesh(block(0.48, 0.5, 0.44, 0.022), dark, 0, -0.5, 0));
    k.part(mesh(block(0.495, 0.016, 0.455, 0.004), seam, 0, -0.6, 0));                 // 블록 사이로 새어 나오는 빛
    k.part(mesh(block(0.38, 0.4, 0.06), trim, 0, -0.49, 0.235));                    // 앞 덧판
    glyph(arm, 0.2, 0, 0.07, 0.27); glyph(arm, 0.11, -0.09, -0.11, 0.27); glyph(arm, 0.11, 0.09, -0.11, 0.27);
    glyph(arm, 0.24, 0, 0.02, -0.223, Math.PI);
    // 양옆과 뒤로 솟은 뾰족한 판
    var wing = [[-0.16, -0.3], [0.16, -0.3], [0.2, 0.05], [0.06, 0.42], [-0.12, 0.16]];
    [-1, 1].forEach(function (s) {
      var w = k.part(mesh(fin(wing, 0.07), dark, s * 0.3, -0.42, -0.02));
      w.rotation.set(0, s * Math.PI / 2, 0); w.rotateX(-0.22);
      glyph(w, 0.17, 0.02, -0.08, 0.037); glyph(w, 0.09, 0.03, 0.14, 0.037);
      var w2 = k.part(mesh(fin(wing, 0.05), trim, s * 0.37, -0.55, -0.04));
      w2.rotation.y = s * Math.PI / 2; w2.rotateX(-0.42); w2.scale.setScalar(0.7);
    });
    m = k.part(mesh(fin([[-0.15, -0.3], [0.15, -0.3], [0.19, 0.1], [0, 0.5], [-0.19, 0.1]], 0.07), dark, 0, -0.38, -0.27)); m.rotateX(-0.2);
    glyph(m, 0.2, 0, -0.05, -0.037, Math.PI); glyph(m, 0.1, 0, 0.2, -0.037, Math.PI);
    // --- 손목: 둥근 관절과 빛나는 고리
    k.part(mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.14, 24), trim, 0, -0.19, 0));
    m = k.part(mesh(new THREE.TorusGeometry(0.225, 0.014, 6, 40), seam, 0, -0.19, 0)); m.rotation.x = Math.PI / 2;
    // --- 손등: 블록 한가운데에 박힌 둥근 문장
    var hand = h.hand = k.part(mesh(block(0.54, 0.4, 0.3, 0.024), dark, 0, 0.08, 0));
    k.part(mesh(block(0.555, 0.014, 0.315, 0.004), seam, 0, -0.07, 0));
    m = mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.05, 32), trim, 0, 0.01, -0.155); m.rotation.x = Math.PI / 2; hand.add(m);
    m = mesh(new THREE.TorusGeometry(0.168, 0.011, 6, 48), seam, 0, 0.01, -0.182); hand.add(m);
    var em = h.emblem = mesh(new THREE.CircleGeometry(0.15, 40), emM, 0, 0.01, -0.183); em.rotation.y = Math.PI; hand.add(em);
    glyph(hand, 0.09, -0.21, 0.13, -0.153, Math.PI); glyph(hand, 0.09, 0.21, 0.13, -0.153, Math.PI);
    glyph(hand, 0.09, -0.21, -0.12, -0.153, Math.PI); glyph(hand, 0.09, 0.21, -0.12, -0.153, Math.PI);
    glyph(hand, 0.2, 0, 0, 0.153);                                                  // 손바닥
    glyph(hand, 0.13, 0.273, 0, 0, Math.PI / 2); glyph(hand, 0.13, -0.273, 0, 0, -Math.PI / 2);
    // 너클 보호판과 둥근 징, 손 옆으로 뻗은 날개판
    var guard = h.guard = k.part(mesh(block(0.6, 0.1, 0.16, 0.018), trim, 0, 0.275, -0.1));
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
      if (o.tip) o.tip(p3, w, len);
      glyph(p1, w * 0.78, 0, len * 0.5, -w * 0.58, Math.PI);
      glyph(p2, w * 0.62, 0, len * 0.41, -w * 0.53, Math.PI);
      curls.push({ p: [p1, p2, p3], base: tilt, ph: x * 4 });
      return root;
    }
    for (i = 0; i < 4; i++) finger(-0.2 + i * 0.1333, 0.295, 0, 0.118, i === 1 || i === 2 ? 0.2 : (i ? 0.165 : 0.18), 0.35, (i - 1.5) * -0.035);
    m = finger(0.29, -0.02, 0.06, 0.125, 0.17, 0.5, -0.75); m.rotation.y = -0.5;      // 엄지
    var gs = o.grip || 0.9;
    k.tick(function (t) {                                 // 천천히 쥐었다 편다
      h.grip = 0.5 + 0.5 * Math.sin(t * gs);
      for (var j = 0; j < curls.length; j++) {
        var c = curls[j], g = c.base + (0.25 + 0.3 * h.grip) + 0.04 * Math.sin(t * 1.7 + c.ph);
        c.p[0].rotation.x = g * 0.75; c.p[1].rotation.x = g * 1.15; c.p[2].rotation.x = g * 0.9;
      }
    });
    return h;
  }
  // 테마 장식을 몸체에 붙인다: 위치 (x, y, z) · 기울기 (rx, rz) · 네모 결정이 마름모로 보이게 45° 돌린다
  function deco(k, geo, mat, x, y, z, rx, rz, sc) {
    var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx || 0, 0, rz || 0); m.rotateY(Math.PI / 4);
    if (sc) m.scale.setScalar(sc);
    return k.part(m);
  }
  function tipShard(mat, kRad, kLen) {                    // 손끝에 얹는 네모 결정
    return function (p, w, len) { var m = new THREE.Mesh(shardGeo(w * kRad, len * kLen, 4), mat); m.position.y = len * 0.6; m.rotation.y = Math.PI / 4; p.add(m); };
  }

  // 01 ROSE SOVEREIGN — 투명한 분홍 결정 블록의 손, 팔뚝 뒤로 왕관처럼 솟은 세 개의 긴 결정
  BUILD.rose = function (k) {
    var pink = k.crystal(0xff62a8, { glow: 0.3, opacity: 0.86, emissive: 0xd81b6f });
    var deep = k.crystal(0xc2185b, { glow: 0.45, emissive: 0x8a0f48 });
    var h = blockHand(k, { body: pink, trim: deep, seam: 0xff9ccc, emblem: emblemTex('rose'), emblemColor: 0xffc6e0, tip: tipShard(pink, 0.42, 0.8), grip: 1.0 });
    var tall = shardGeo(0.1, 1.0, 4), mid = shardGeo(0.08, 0.7, 4), small = shardGeo(0.05, 0.38, 4);
    deco(k, tall, pink, 0, -0.4, -0.3, -0.42, 0);
    deco(k, mid, pink, 0.17, -0.48, -0.27, -0.5, -0.38);
    deco(k, mid, pink, -0.17, -0.48, -0.27, -0.5, 0.38);
    [-1, 1].forEach(function (s) { deco(k, small, deep, s * 0.4, -0.6, 0.02, 0, -s * 0.95); deco(k, small, pink, s * 0.36, 0.1, -0.04, 0, -s * 0.8, 0.8); });
    k.orbit(7, block(0.06, 0.1, 0.06, 0.008), deep, { r0: 0.72, r1: 0.95, y0: -0.3, y1: 0.6, speed: 0.6, seed: 3 });
    k.dust(34, 0xffa9d0, { size: 0.09, star: true, twinkle: true, mode: 'float', r: 1.0, h: 1.9, y: -0.8, seed: 5 });
    k.ring(0.86, 0.006, 0xff8cc0, 0.28, 0.1, 0.4, 0.05, 0.7);
    var glow = k.glow(0xff5fa8, 1.3, 0.05, 0.25);
    k.spin = 0.35;
    k.tick(function (t) {                                 // 결정과 문장이 일정한 간격으로 빛난다
      var e = Math.pow(Math.max(0, Math.sin(t * 1.7)), 8);
      pink.emissiveIntensity = 0.3 + e * 0.5; h.emblemMat.opacity = 0.7 + e * 0.3; glow.scale.setScalar(1.3 + e * 0.8); h.emblem.rotation.z = t * 0.3;
    });
  };

  // 02 FROZEN MONARCH — 얼음 블록의 손, 팔뚝을 덮은 여러 겹의 네모 얼음 가시와 아래로 자란 고드름
  BUILD.frost = function (k) {
    var ice = k.crystal(0x8fd0ff, { glow: 0.22, opacity: 0.8, emissive: 0x1f7fe0, rough: 0.05, env: 1.1 });
    var frostMat = k.crystal(0xf4fbff, { glow: 0.3, opacity: 0.95, emissive: 0x9fd8ff });
    var h = blockHand(k, { body: ice, trim: frostMat, seam: 0xbfeaff, emblem: emblemTex('frost'), emblemColor: 0xe6f8ff, tip: tipShard(frostMat, 0.4, 0.6), grip: 0.7 });
    var g1 = shardGeo(0.07, 0.5, 4), g2 = shardGeo(0.08, 0.78, 4), g3 = shardGeo(0.09, 1.05, 4), i;
    deco(k, g3, ice, 0, -0.45, -0.3, -0.35, 0);                                     // 팔뚝 뒤: 가운데가 가장 높다
    [-1, 1].forEach(function (s) {
      deco(k, g2, ice, s * 0.13, -0.55, -0.28, -0.45, -s * 0.3);
      deco(k, g1, frostMat, s * 0.24, -0.62, -0.22, -0.55, -s * 0.6);
      deco(k, g2, ice, s * 0.36, -0.5, 0.0, 0, -s * 0.85, 0.8);                      // 옆으로 뻗은 가시
      deco(k, g1, ice, s * 0.34, 0.12, -0.02, 0, -s * 0.7, 0.75);
    });
    var down = shardGeo(0.05, 0.42, 4);
    for (i = 0; i < 6; i++) {                             // 팔뚝 아래로 자란 고드름
      var d = k.part(new THREE.Mesh(down, ice)), x = -0.25 + i * 0.1;
      d.position.set(x, -0.9, (i % 2 ? 0.2 : -0.2)); d.rotation.x = Math.PI; d.rotateY(Math.PI / 4); d.scale.y = 0.6 + (i % 3) * 0.3;
    }
    var glow = k.glow(0x6fc8ff, 1.3, 0.1, 0.45);
    k.dust(24, 0xcfeaff, { size: 0.95, opacity: 0.07, normal: true, mode: 'fall', r: 0.95, h: 0.9, y: -1.05, speed: 0.06, seed: 21 });   // 차가운 안개
    k.dust(40, 0xffffff, { size: 0.07, star: true, twinkle: true, mode: 'fall', r: 1.05, h: 2.1, y: -1.0, speed: 0.07, seed: 22 });
    k.orbit(8, block(0.05, 0.05, 0.05, 0.006), ice, { r0: 0.75, r1: 1.0, y0: -0.4, y1: 0.7, speed: 0.45, seed: 23 });
    var r1 = k.disc(0.84, 0.855, 0xbfe8ff, 0.4, -0.12, 0, 0), r2 = k.disc(1.0, 1.008, 0xe9f7ff, 0.3, 0.1, 0.35, 0.2);
    k.spin = 0.24; k.bobSpeed = 0.9;
    k.tick(function (t, dt) {                             // 일정 주기로 얼음이 빛난다
      var e = Math.pow(Math.max(0, Math.sin(t * 1.1)), 16);
      ice.emissiveIntensity = 0.22 + e * 1.3; glow.scale.setScalar(1.3 + e * 0.8); h.emblemMat.opacity = 0.65 + e * 0.35;
      r1.material.opacity = 0.35 + e * 0.6; r2.material.opacity = 0.25 + e * 0.5; r2.rotation.z += dt * 0.3;
    });
  };

  // 03 VOID REQUIEM — 검보라 결정 블록의 손, 한쪽 팔뚝에서 쏠려 자란 결정 무리, 일그러지는 주변 공간
  BUILD.void = function (k) {
    var dark = k.crystal(0x0b0614, { glow: 0.35, emissive: 0x2a0a5c, metal: 0.35, rough: 0.3, env: 0.45 });
    var trim = k.crystal(0x1a0d2e, { glow: 0.5, emissive: 0x3b1280, metal: 0.4, rough: 0.25, env: 0.5 });
    var h = blockHand(k, { body: dark, trim: trim, seam: 0xa05cff, emblem: emblemTex('void'), emblemColor: 0xc9a2ff, tip: tipShard(trim, 0.4, 0.7), grip: 0.6 });
    var rnd = rng(31), veins = [], i;
    var main = deco(k, shardGeo(0.13, 1.25, 4), dark, 0.22, -0.55, -0.18, -0.25, -0.5);
    veins.push(k.edges(main, 0xb77bff, 0.9));
    for (i = 0; i < 7; i++) {                             // 한쪽(+x)으로 쏠린 결정 무리
      var m = deco(k, shardGeo(0.04 + rnd() * 0.05, 0.35 + rnd() * 0.6, 4), dark, 0.2 + rnd() * 0.22, -0.75 + rnd() * 0.5, -0.25 + rnd() * 0.45, (rnd() - 0.5) * 0.8, -0.5 - rnd() * 0.8);
      veins.push(k.edges(m, 0xa05cff, 0.75));
    }
    var shell = new THREE.Mesh(new THREE.SphereGeometry(0.95, 28, 18), fresnel(0x000000, 0x4a17a0, 2.2, 0.8, 0.04, false));   // 어두운 공간 왜곡
    shell.position.y = -0.05; k.fx.add(shell);
    var glow = k.glow(0x8a3cff, 1.2, 0.05, 0.35);
    k.dust(22, 0x170a28, { size: 1.0, opacity: 0.32, normal: true, mode: 'rise', r: 0.5, h: 1.7, y: -0.75, speed: 0.1, seed: 33 });        // 검은 연기
    k.dust(30, 0xb37bff, { size: 0.06, twinkle: true, mode: 'float', r: 1.1, h: 1.9, y: -0.8, seed: 34 });
    k.wave(0x9b4dff, 2.6, 0.3, 1.5, { y: 0.1 });
    k.wave(0x9b4dff, 2.6, 0.3, 1.5, { y: 0.1, phase: 0.5 });
    k.wave(0x6a2bd6, 3.4, 0.25, 1.25, { y: 0.2, facing: true, opacity: 0.5 });
    k.orbit(9, block(0.06, 0.12, 0.06, 0.008), dark, { r0: 0.8, r1: 1.25, y0: -0.5, y1: 0.8, speed: 0.5, irregular: true, seed: 35 });
    k.spin = 0.2; k.bob = 0.09; k.bobSpeed = 0.8;
    k.tick(function (t) {
      var e = 0.5 + 0.5 * Math.sin(t * 2.3) * Math.sin(t * 0.7);
      glow.scale.setScalar(1.1 + e * 0.7); shell.material.uniforms.uT.value = t; h.emblemMat.opacity = 0.5 + 0.5 * e;
      shell.scale.set(1 + 0.05 * Math.sin(t * 1.3), 1 + 0.07 * Math.sin(t * 0.9 + 1), 1 + 0.05 * Math.cos(t * 1.1));
      for (var j = 0; j < veins.length; j++) veins[j].opacity = 0.45 + 0.5 * Math.abs(Math.sin(t * 1.4 + j * 1.7));
    });
  };

  // 04 CELESTIAL CROWN — 흰 결정 블록과 금 덧판의 손, 손목을 두른 금빛 왕관, 손 위에 떠 있는 금빛 코어
  BUILD.crown = function (k) {
    var gold = metal(0xffc64a, 0.22, 0x8a5a00, 0.35);
    var white = k.crystal(0xfffaf0, { glow: 0.4, emissive: 0xffe9b0, opacity: 0.94 });
    var gem = basic(0xfffbe6), i, a;
    var h = blockHand(k, { body: white, trim: gold, seam: 0xffe08a, emblem: emblemTex('crown'), emblemColor: 0xfff0c0,
      tip: function (p, w, len) { var m = new THREE.Mesh(block(w * 0.9, len * 0.14, w * 0.98, 0.006), gold); m.position.y = len * 0.66; p.add(m); }, grip: 0.8 });
    var ring = k.part(new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.03, 4, 8), gold)); ring.rotation.set(Math.PI / 2, 0, Math.PI / 8); ring.position.y = -0.26;   // 팔각 금테
    var tall = shardGeo(0.06, 0.62, 4), low = shardGeo(0.05, 0.38, 4), orn = new THREE.OctahedronGeometry(0.04);
    for (i = 0; i < 8; i++) {                             // 금테 위로 둘러선 흰 결정
      a = i / 8 * TAU;
      deco(k, i % 2 ? low : tall, white, Math.cos(a) * 0.3, -0.26, Math.sin(a) * 0.3, Math.sin(a) * 0.32, -Math.cos(a) * 0.32);
      var o = k.part(new THREE.Mesh(orn, gem)); o.position.set(Math.cos(a + TAU / 16) * 0.33, -0.26, Math.sin(a + TAU / 16) * 0.33);
    }
    var core = k.core(0.1, 0xfff4c8, 0.95, 0xffc94a, 1.4);
    var halo = k.glow(0xffd98a, 3.0, 0.3, 0.2);
    var star = new THREE.OctahedronGeometry(0.05); star.scale(1, 1.7, 1);
    k.orbit(4, star, gem, { r0: 0.45, r1: 0.45, y0: 1.2, y1: 1.2, speed: 0.3, s0: 1, s1: 1, seed: 41 });     // 코어 위에 뜬 작은 별
    k.ring(0.7, 0.008, 0xffe08a, 0.5, 0.2, 0.5, 0.3);
    k.ring(0.82, 0.006, 0xfff4c8, -0.7, 0.3, -0.35, 0.3);
    k.ring(0.94, 0.005, 0xffd15c, 1.2, -0.4, 0.25, 0.3);
    k.dust(46, 0xfff0b8, { size: 0.13, star: true, twinkle: true, mode: 'float', r: 1.15, h: 2.1, y: -0.85, seed: 42 });
    k.dust(24, 0xffd98a, { size: 0.05, mode: 'rise', r: 0.7, h: 2.0, y: -0.9, speed: 0.08, seed: 43 });
    k.spin = 0.3;
    k.tick(function (t) {                                 // 주기적으로 밝아지는 신성한 빛
      var e = Math.pow(Math.max(0, Math.sin(t * 0.9)), 3);
      halo.material.opacity = 0.14 + e * 0.36; gold.emissiveIntensity = 0.35 + e * 0.55; white.emissiveIntensity = 0.4 + e * 0.5;
      core.glow.scale.setScalar(1.4 + e * 0.8); h.emblemMat.opacity = 0.7 + e * 0.3;
    });
  };

  // 05 BLOOD ECLIPSE — 검은 강철 블록의 손, 한쪽으로 펼쳐진 검붉은 칼날, 늘어진 사슬, 뒤에 뜬 붉은 월식
  BUILD.blood = function (k) {
    var dark = k.crystal(0x1c0407, { glow: 0.2, emissive: 0x7a0810, metal: 0.35, rough: 0.28, env: 0.45 });
    var iron = metal(0x0c0c0f, 0.36);
    var h = blockHand(k, { body: iron, trim: dark, seam: 0xff2a3a, emblem: emblemTex('blood'), emblemColor: 0xff5060,
      tip: function (p, w, len) { var g = shardGeo(w * 0.5, len * 1.1, 3); g.scale(1, 1, 0.45); var m = new THREE.Mesh(g, dark); m.position.y = len * 0.6; m.rotation.x = 0.35; p.add(m); }, grip: 1.2 });
    var i, veins = [];
    var blade = shardGeo(0.13, 1, 3); blade.scale(1, 1, 0.38);       // 납작한 삼각 칼날
    var hs = [1.25, 1.05, 0.85, 0.66, 0.5];
    for (i = 0; i < 5; i++) {                             // 팔뚝 한쪽(+x)에서 갈퀴처럼 펼쳐진 다섯 칼날
      var m = k.part(new THREE.Mesh(blade, dark)); m.position.set(0.3, -0.62 + i * 0.07, -0.18 + i * 0.09);
      m.rotation.set(-0.5 + i * 0.25, 0, -0.35 - i * 0.22); m.scale.y = hs[i];
      veins.push(k.edges(m, 0xff2a3a, 0.9));
    }
    var stud = new THREE.ConeGeometry(0.035, 0.14, 4);
    for (i = 0; i < 4; i++) { var s = k.part(new THREE.Mesh(stud, iron)); s.position.set(-0.15 + i * 0.1, -0.3, -0.25); s.rotation.x = -1.2; }   // 팔뚝 뒤의 네모 징
    k.chain(11, [0.36, -0.45, 0.05], [0.72, 0.3, 0.3], 0.34, iron, 0);
    k.chain(11, [-0.36, -0.45, -0.05], [-0.7, 0.18, -0.36], 0.38, iron, 2.1);
    k.chain(7, [0, -0.92, 0], [0.12, -1.45, 0.1], 0.04, iron, 4.2);
    var uE = { uT: { value: 0 }, uC: { value: new THREE.Color(0xff1a26) } };
    var ecl = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader(VS_FLAT,       // 붉은 테두리만 남은 검은 달
      'uniform float uT; uniform vec3 uC; varying vec2 vP;' +
      'void main(){ float r = length(vP); float a = atan(vP.y, vP.x); float disc = 1.0 - smoothstep(0.56, 0.6, r);' +
      ' float cres = 0.55 + 0.45 * cos(a - uT * 0.25); float ring = exp(-pow((r - 0.62) / 0.035, 2.0)) * cres;' +
      ' float corona = exp(-max(r - 0.62, 0.0) * 6.0) * step(0.6, r) * 0.55 * cres; float g = ring + corona;' +
      ' gl_FragColor = vec4(uC * g * 1.7, max(disc * 0.9, clamp(g, 0.0, 1.0))); }', uE, false));
    ecl.scale.setScalar(1.5); k.fx.add(ecl); k.boards.push(ecl);
    k.wave(0xff2030, 3.0, 0.3, 1.5, { y: 0.1 });
    k.wave(0xff2030, 3.0, 0.3, 1.5, { y: 0.1, phase: 0.5 });
    k.orbit(8, block(0.05, 0.11, 0.05, 0.006), iron, { r0: 0.8, r1: 1.2, y0: -0.5, y1: 0.8, speed: 0.55, irregular: true, seed: 51 });
    k.dust(34, 0xff3b30, { size: 0.06, twinkle: true, mode: 'rise', r: 0.9, h: 2.0, y: -0.9, speed: 0.09, seed: 52 });
    k.spin = 0.28; k.bob = 0.08;
    k.tick(function (t, dt, cam) {
      uE.uT.value = t;
      if (cam) {                                          // 월식은 언제나 건틀릿 뒤편에 뜬다
        k.group.getWorldPosition(_v1); _v2.copy(_v1).sub(cam.position).normalize();
        ecl.position.set(_v2.x * 0.9, 0.15 + _v2.y * 0.9, _v2.z * 0.9);
      }
      var e = Math.pow(Math.max(0, Math.sin(t * 2.0)), 4);
      h.emblemMat.opacity = 0.6 + e * 0.4;
      for (var j = 0; j < veins.length; j++) veins[j].opacity = 0.35 + 0.65 * Math.pow(Math.abs(Math.sin(t * 1.1 - j * 0.6)), 2);   // 균열을 따라 흐르는 붉은 빛
    });
  };

  // 06 SINGULARITY — 빛을 삼키는 검은 블록의 손, 그 위에 떠 있는 진짜 블랙홀
  //   검은 지평선 · 주황 → 노랑 → 흰빛으로 달아오르는 강착원반(안쪽일수록 빠르고 뜨겁다, 다가오는 쪽이 더 밝다) ·
  //   지평선 위아래로 휘어 보이는 원반의 뒷면(중력 렌즈) · 가느다란 광자 고리. 주기적으로 에너지를 내뿜으며 위아래로 제트가 솟는다.
  var GLSL_NOISE = 'float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }' +
    'float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);' +
    ' return mix(mix(hsh(i), hsh(i + vec2(1.0, 0.0)), f.x), mix(hsh(i + vec2(0.0, 1.0)), hsh(i + vec2(1.0, 1.0)), f.x), f.y); }' +
    'float fb(vec2 p){ return 0.5 * vn(p) + 0.3 * vn(p * 2.1 + 3.7) + 0.2 * vn(p * 4.3 + 9.1); }' +
    'vec3 heat(float h){ vec3 c = mix(vec3(0.5, 0.06, 0.01), vec3(1.0, 0.4, 0.05), smoothstep(0.0, 0.42, h));' +
    ' c = mix(c, vec3(1.0, 0.8, 0.3), smoothstep(0.38, 0.72, h)); return mix(c, vec3(1.0, 0.97, 0.88), smoothstep(0.72, 1.0, h)); }';
  BUILD.sing = function (k) {
    var dark = new THREE.MeshStandardMaterial({ color: 0x07070a, metalness: 0.6, roughness: 0.34, envMapIntensity: 0.35, emissive: 0x040206 });      // 빛을 거의 돌려보내지 않는 검정
    var trim = metal(0x15131c, 0.3, 0x3a1a05, 0.4);
    var h = blockHand(k, { body: dark, trim: trim, seam: 0xff9a3a, emblem: emblemTex('sing'), emblemColor: 0xffc070, grip: 0.5 });
    k.body.position.y = -0.3;                             // 손은 조금 내려 블랙홀을 받쳐 든다
    var rnd = rng(61), i, BY = 0.78, RS = 0.15, RIN = 0.22, ROUT = 0.68;
    var torn = [];
    for (i = 0; i < 8; i++) {                             // 찢어진 팔뚝: 서로 떨어져 숨 쉬듯 벌어지는 네모 조각
      var a = i / 8 * TAU + (rnd() - 0.5) * 0.4, r = 0.46 + rnd() * 0.1;
      var p = k.part(new THREE.Mesh(block(0.12, 0.2 + rnd() * 0.16, 0.05, 0.008), dark));
      p.position.set(Math.cos(a) * r, -0.92 + (rnd() - 0.5) * 0.12, Math.sin(a) * r); p.rotation.set((rnd() - 0.5) * 0.6, Math.PI / 2 - a, (rnd() - 0.5) * 0.5);
      torn.push({ m: p, a: a, r: r, ph: rnd() * 6 });
    }
    // --- 블랙홀 (fx 에 둔다: 손과 함께 자전하지 않고 원반은 언제나 수평이다)
    var bh = new THREE.Group(); bh.position.y = BY; k.fx.add(bh);
    bh.add(new THREE.Mesh(new THREE.SphereGeometry(RS, 32, 20), new THREE.MeshBasicMaterial({ color: 0x000000 })));      // 사건의 지평선 (그림자)
    var uD = { uT: { value: 0 }, uB: { value: 0 }, uCam: { value: new THREE.Vector3(0, -1, 0) } };
    var disk = new THREE.Mesh(new THREE.RingGeometry(RIN, ROUT, 128, 4), shader(
      'varying vec2 vL; void main(){ vL = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      'uniform float uT; uniform float uB; uniform vec3 uCam; varying vec2 vL;' + GLSL_NOISE +
      'void main(){ float r = length(vL), a = atan(vL.y, vL.x), u = (r - ' + RIN.toFixed(3) + ') / ' + (ROUT - RIN).toFixed(3) + ';' +
      ' float om = 2.4 * pow(r / ' + RIN.toFixed(3) + ', -1.5), f0 = fract(uT / 9.0), f1 = fract(uT / 9.0 + 0.5);' +       // 케플러 회전 · 무늬가 끝없이 감기지 않게 두 겹을 번갈아 깐다
      ' float n0 = fb(vec2((a - om * (f0 - 0.5) * 9.0) * 3.0, r * 22.0)), n1 = fb(vec2((a - om * (f1 - 0.5) * 9.0) * 3.0, r * 22.0 + 17.0));' +
      ' float n = mix(n0, n1, abs(f0 * 2.0 - 1.0)); float hh = pow(1.0 - u, 1.25) * (0.7 + 0.6 * n);' +
      ' float dop = 1.0 + 0.55 * dot(vec3(-sin(a), cos(a), 0.0), uCam); float beam = dop * dop * dop;' +           // 다가오는 쪽이 밝다
      ' float edge = smoothstep(0.0, 0.05, u) * (1.0 - smoothstep(0.55, 1.0, u));' +
      ' gl_FragColor = vec4(heat(clamp(hh, 0.0, 1.0)) * (0.25 + 1.8 * hh) * beam * edge * (1.0 + uB * 0.9), 1.0); }', uD, true, THREE.DoubleSide));
    disk.rotation.x = -Math.PI / 2 + 0.06; bh.add(disk);
    var uL = { uT: { value: 0 }, uB: { value: 0 }, uSide: { value: 0 }, uFlat: { value: 1 } }, LS = 0.85;
    var lens = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader(VS_FLAT,       // 렌즈로 휘어 보이는 원반의 뒷면 + 광자 고리 + 빛무리 (언제나 카메라를 향한다)
      'uniform float uT; uniform float uB; uniform float uSide; uniform float uFlat; varying vec2 vP;' + GLSL_NOISE +
      'void main(){ float rs = ' + (RS / LS).toFixed(4) + ', r = length(vP), a = atan(vP.y, vP.x), s = sin(a), c = cos(a);' +
      ' float wT = rs * (0.12 + 1.1 * uFlat) * pow(max(s, 0.0), 0.6) + rs * 0.08, wB = rs * (0.06 + 0.4 * uFlat) * pow(max(-s, 0.0), 0.8) + rs * 0.04;' +
      ' float x = (r - rs * 1.07) / (s > 0.0 ? wT : wB), band = smoothstep(0.0, 0.05, x) * (1.0 - smoothstep(0.3, 1.0, x));' +
      ' float n = fb(vec2(a * 9.0 + uT * 1.1, x * 2.0)), hh = clamp(pow(1.0 - clamp(x, 0.0, 1.0), 1.5) * (0.75 + 0.45 * n), 0.0, 1.0);' +
      ' float dop = 1.0 + 0.45 * c * uSide, beam = dop * dop * dop;' +
      ' vec3 col = heat(hh) * band * (0.2 + 1.6 * hh) * beam * (s > 0.0 ? 1.0 : 0.6);' +
      ' col += vec3(1.0, 0.78, 0.5) * exp(-pow((r - rs * 1.03) / (rs * 0.045), 2.0)) * 1.3 * beam;' +                  // 광자 고리
      ' col += vec3(1.0, 0.5, 0.15) * exp(-max(r - rs, 0.0) / (rs * 0.6)) * step(rs, r) * 0.08;' +                      // 빛무리 (그림자 안쪽은 비운다)
      ' gl_FragColor = vec4(col * (1.0 + uB * 1.2) * (1.0 - smoothstep(0.8, 1.0, r)), 1.0); }', uL, true));
    lens.scale.setScalar(LS); bh.add(lens); k.boards.push(lens);
    var jetM = new THREE.MeshBasicMaterial({ color: 0xd8c8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    var jetG = new THREE.CylinderGeometry(0.004, 0.035, 1.1, 12, 1, true); jetG.translate(0, 0.55 + RS, 0);
    var jet1 = new THREE.Mesh(jetG, jetM), jet2 = new THREE.Mesh(jetG, jetM); jet2.rotation.x = Math.PI; bh.add(jet1); bh.add(jet2);     // 극에서 솟는 제트 (방출할 때만)
    k.dust(80, 0xffb25a, { size: 0.045, mode: 'spiral', r: 1.25, h: 0.18, y: BY, speed: 0.14, seed: 65 });       // 원반으로 빨려 드는 주황빛 먼지
    k.orbit(12, block(0.07, 0.07, 0.07, 0.008), dark, { r0: 0.95, r1: 1.45, y0: -0.6, y1: 0.9, speed: 0.55, irregular: true, seed: 64 });
    k.ring(1.12, 0.005, 0xffa040, 0.15, 0.08, 0.6, BY, 0.6);
    k.ring(1.32, 0.004, 0xb48cff, -0.4, 0.5, -0.4, 0.1, 0.45);
    k.wave(0xff9a3a, 4, 0.4, 2.2, { facing: true, opacity: 0.45, y: BY });        // 주기적인 중력파
    var bn = 90, bpos = new Float32Array(bn * 3), bdir = new Float32Array(bn * 4);
    for (i = 0; i < bn; i++) {
      var th = rnd() * TAU, cz = rnd() * 2 - 1, sr = Math.sqrt(1 - cz * cz);
      bdir[i * 4] = Math.cos(th) * sr; bdir[i * 4 + 1] = cz * 0.35; bdir[i * 4 + 2] = Math.sin(th) * sr; bdir[i * 4 + 3] = 0.4 + rnd() * 0.6;
    }
    var bgeo = new THREE.BufferGeometry(); bgeo.setAttribute('position', new THREE.BufferAttribute(bpos, 3));
    var blast = new THREE.Points(bgeo, new THREE.PointsMaterial({ size: 0.08, map: tex('soft'), color: 0xffb060, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    blast.frustumCulled = false; blast.visible = false; blast.position.y = BY; k.fx.add(blast);
    k.spin = 0.12; k.bob = 0.08; k.bobSpeed = 0.7;
    var PERIOD = 9, LEN = 1.4;
    k.tick(function (t, dt, cam) {
      var j, ph = t % PERIOD, b = ph < LEN ? Math.sin(Math.PI * ph / LEN) : 0;       // 일정 주기의 블랙홀 에너지 방출
      k.burst = k.state === 'idle' ? b : 0;
      uD.uT.value = t; uD.uB.value = b; uL.uT.value = t; uL.uB.value = b;
      if (cam) {                                          // 카메라가 원반을 보는 각도: 도플러 밝기의 방향 · 렌즈 상의 두께
        disk.updateMatrixWorld(); _v1.copy(cam.position); disk.worldToLocal(_v1).normalize(); uD.uCam.value.copy(_v1);
        uL.uFlat.value = 1 - Math.min(1, Math.abs(_v1.z) * 1.2);
        _v2.set(1, 0, 0).applyQuaternion(cam.quaternion); disk.getWorldQuaternion(_q1); _v2.applyQuaternion(_q1.invert());   // 화면 오른쪽 → 원반 좌표
        var ar = Math.atan2(_v2.y, _v2.x); uL.uSide.value = (-Math.sin(ar) * _v1.x + Math.cos(ar) * _v1.y) / Math.max(0.2, Math.sqrt(1 - _v1.z * _v1.z));
      }
      jetM.opacity = b * 0.75; jet1.scale.set(1, 0.3 + b, 1); jet2.scale.set(1, 0.3 + b, 1);
      blast.visible = ph < LEN;
      if (blast.visible) {
        var f = ph / LEN;
        for (j = 0; j < bn; j++) {
          var rr = 0.3 + f * 2.4 * bdir[j * 4 + 3];
          bpos[j * 3] = bdir[j * 4] * rr; bpos[j * 3 + 1] = bdir[j * 4 + 1] * rr; bpos[j * 3 + 2] = bdir[j * 4 + 2] * rr;
        }
        bgeo.attributes.position.needsUpdate = true; blast.material.opacity = (1 - f) * 0.9;
      }
      for (j = 0; j < torn.length; j++) {
        var q = torn[j], rad = q.r * (1 + 0.08 * Math.sin(t * 0.8 + q.ph) + b * 0.2);
        q.m.position.x = Math.cos(q.a) * rad; q.m.position.z = Math.sin(q.a) * rad;
      }
      h.emblem.rotation.z = -t * 0.6; h.emblemMat.opacity = 0.6 + 0.3 * Math.sin(t * 1.3) + b * 0.4;
      h.seam.color.setRGB(1, 0.6 + 0.25 * b, 0.23 + 0.3 * b);
    });
  };

  // 07 RUNE BASTION — 각진 검은 블록을 쌓아 만든 손, 그 위에 새겨진 연두빛 문양과 둥근 인장
  BUILD.rune = function (k) {
    var GLOW = 0xd6ff5c, GLOW2 = 0x8cff3a;
    var dark = new THREE.MeshStandardMaterial({ color: 0x15171c, metalness: 0.75, roughness: 0.42, envMapIntensity: 0.9 });
    var trim = new THREE.MeshStandardMaterial({ color: 0x2b2f38, metalness: 0.9, roughness: 0.3, envMapIntensity: 1.1 });
    var h = blockHand(k, { body: dark, trim: trim, seam: GLOW2, glyph: GLOW, emblem: runeTex('seal'), emblemColor: GLOW });
    var lit = h.lit, sealM = h.emblemMat, seam = h.seam;
    function mesh(geo, mat, x, y, z) { var m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); return m; }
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
    if (!h.lite) k.orbit(6, new THREE.BoxGeometry(0.035, 0.035, 0.035), seam, { r0: 0.6, r1: 1.05, y0: -0.7, y1: 0.8, speed: 0.6, irregular: true, seed: 72 });
    k.dust(26, GLOW, { size: 0.05, twinkle: true, mode: 'rise', r: 0.7, h: 2.0, y: -0.95, speed: 0.12, seed: 73 });
    k.spin = 0.32; k.bob = 0.06; k.bobSpeed = 0.9;
    k.tick(function (t, dt) {
      var j;
      for (j = 0; j < 3; j++) lit[j].opacity = 0.55 + 0.45 * Math.sin(t * 1.6 + j * 2.1) * Math.sin(t * 0.53 + j);
      h.emblem.rotation.z = t * 0.5; sealM.opacity = 0.75 + 0.25 * Math.sin(t * 2.2);
      floor.rotation.z = -t * 0.15;
      for (j = 0; j < frames.length; j++) { frames[j].g.rotation.y += dt * frames[j].sp; frames[j].m.opacity = 0.55 + 0.3 * Math.sin(t * 1.3 + j * 2); }
      ringM.opacity = 0.5 + 0.25 * Math.sin(t * 1.9);
      aura.scale.setScalar(1.4 + 0.3 * h.grip);
    });
  };

  // 08 SOLAR FORGE — 갈라진 틈으로 용암이 흐르는 검은 쇠 손, 손끝 위의 작은 태양과 그것을 두드리는 쇠망치
  //   등 뒤의 태양살 고리는 시계처럼 한 칸씩 돌고, 망치가 내려칠 때마다 불티가 튀며 온몸의 균열이 함께 달아오른다.
  var GLSL_CRACK = 'vec3 h3(vec3 p){ p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453); }' +
    'float crack(vec3 x){ vec3 n = floor(x), f = fract(x); float a = 8.0, b = 8.0;' +                  // 보로노이 칸의 경계 = 갈라진 틈
    ' for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec3 g = vec3(float(i), float(j), float(k)), r = g + h3(n + g) - f; float d = dot(r, r); if (d < a) { b = a; a = d; } else if (d < b) b = d; }' +
    ' return sqrt(b) - sqrt(a); }';
  BUILD.solar = function (k) {
    var uT = { value: 0 }, uH = { value: 0 }, i, m;       // uH: 망치가 친 직후의 열기 0~1
    function lava(color, rough, scale, width) {           // 쇠 재질에 달아오른 균열을 더한다 (블록 좌표 기준이라 함께 움직인다)
      var mat = new THREE.MeshStandardMaterial({ color: color, metalness: 0.8, roughness: rough, envMapIntensity: 0.55 });
      mat.onBeforeCompile = function (s) {
        s.uniforms.uT = uT; s.uniforms.uH = uH;
        s.vertexShader = 'varying vec3 vL;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vL = position;');
        s.fragmentShader = 'uniform float uT, uH; varying vec3 vL;\n' + GLSL_NOISE + GLSL_CRACK + '\n' + s.fragmentShader.replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n vec3 vq = vL + 0.035 * vec3(vn(vL.xy * 14.0), vn(vL.yz * 14.0 + 5.0), vn(vL.zx * 14.0 + 9.0)); float ck = crack(vq * ' + scale.toFixed(1) + ' + 3.7), zone = smoothstep(0.42, 0.66, vn(vL.xy * 3.1 + vL.z * 2.3 + 1.7) + 0.16 * uH + 0.12 * smoothstep(0.1, -0.3, vL.y)), flow = 0.55 + 0.45 * vn(vec2(vL.x * 5.0 + vL.z * 4.0, vL.y * 5.0 - uT * 0.55));' +
          ' float low = smoothstep(0.55, -0.45, vL.y), w = ' + width.toFixed(3) + ' * (0.35 + 0.75 * zone) * (0.7 + 0.6 * flow + 0.4 * uH);' +
          ' float hot = smoothstep(w, w * 0.15, ck) * flow * (0.10 + 0.90 * zone) * (0.7 + 0.3 * low + 0.45 * uH), halo = smoothstep(w * 5.0, 0.0, ck) * 0.10 * zone;' +
          ' totalEmissiveRadiance += heat(clamp(hot * 0.62, 0.0, 0.8)) * hot * 2.3 + vec3(1.0, 0.22, 0.02) * halo * (0.6 + uH);');
      };
      mat.customProgramCacheKey = function () { return 'lava' + scale + width; };
      return mat;
    }
    var iron = lava(0x0d0c0d, 0.55, 5.2, 0.085), plate = metal(0x2a2320, 0.42), gold = metal(0xc77a2c, 0.3, 0x6a2400, 0.35);
    var h = blockHand(k, { body: iron, trim: plate, seam: 0xff7a1c, emblem: emblemTex('solar'), emblemColor: 0xffb45a, grip: 0.55,
      tip: function (p, w, len) { var g = new THREE.Mesh(shardGeo(w * 0.5, len * 0.85, 4), gold); g.position.y = len * 0.6; g.rotation.y = Math.PI / 4; p.add(g); } });
    k.body.position.y = -0.32;
    function put(geo, mat, x, y, z) { var o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); return o; }
    // --- 팔뚝: 황동 띠와 두 개의 굴뚝
    k.part(put(block(0.56, 0.05, 0.52, 0.012), gold, 0, -0.27, 0)); k.part(put(block(0.72, 0.05, 0.66, 0.012), gold, 0, -0.93, 0));
    var mouths = [], pipe = new THREE.CylinderGeometry(0.062, 0.078, 0.46, 8), lip = new THREE.TorusGeometry(0.066, 0.017, 6, 16), mouth = new THREE.CircleGeometry(0.056, 16);
    [-1, 1].forEach(function (s) {
      var g = new THREE.Group(); g.position.set(s * 0.36, -0.36, -0.2); g.rotation.set(-0.3, 0, -s * 0.42);
      g.add(new THREE.Mesh(pipe, plate)); m = put(lip, gold, 0, 0.23, 0); m.rotation.x = Math.PI / 2; g.add(m);
      m = put(mouth, basic(0xffc060), 0, 0.235, 0); m.rotation.x = -Math.PI / 2; g.add(m); mouths.push(m.material); k.part(g);
    });
    // --- 등 뒤의 태양살 고리
    var wheel = new THREE.Group(); wheel.position.set(0, 0.05, -0.4); k.part(wheel);
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.036, 4, 48), plate)); m = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.013, 6, 72), h.seam); m.position.z = -0.03; wheel.add(m);
    var longR = fin([[-0.07, 0], [0.07, 0], [0.045, 0.22], [0, 0.42], [-0.045, 0.22]], 0.05, 0.01), shortR = fin([[-0.045, 0], [0.045, 0], [0, 0.2]], 0.045, 0.008);
    longR.computeBoundingBox(); longR.translate(0, -longR.boundingBox.min.y, 0); shortR.computeBoundingBox(); shortR.translate(0, -shortR.boundingBox.min.y, 0);
    for (i = 0; i < 16; i++) {
      var a = i / 16 * TAU, ray = new THREE.Mesh(i % 2 ? shortR : longR, i % 2 ? gold : iron); ray.position.set(Math.sin(a) * 0.585, Math.cos(a) * 0.585, 0); ray.rotation.z = -a; wheel.add(ray);
    }
    // --- 작은 태양 (fx: 손과 함께 자전하지 않는다)
    var SY = 0.6, SR = 0.2, sun = new THREE.Mesh(new THREE.SphereGeometry(SR, 40, 28), shader(
      'varying vec3 vN, vV, vL; void main(){ vL = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      'uniform float uT, uH; varying vec3 vN, vV, vL;' + GLSL_NOISE +
      'void main(){ vec3 p = normalize(vL); vec2 q = vec2(atan(p.z, p.x) * 2.5, p.y * 4.0); float n = fb(q * 1.6 + vec2(uT * 0.16, fb(q * 2.2 - uT * 0.2) * 1.7));' +
      ' n = mix(fb(p.xy * 5.0 + uT * 0.12 + fb(p.yz * 6.0 - uT * 0.15) * 1.5), n, 0.35); float rim = pow(1.0 - max(0.0, dot(normalize(vN), normalize(vV))), 2.2);' +
      ' float hh = clamp(0.38 + (n - 0.35) * 1.5 + uH * 0.16, 0.0, 1.0); gl_FragColor = vec4(heat(hh) * (0.85 + 0.75 * hh + uH * 0.4) + vec3(1.0, 0.45, 0.1) * rim * 1.1, 1.0); }', { uT: uT, uH: uH }, false));
    sun.material.transparent = false; sun.material.depthWrite = true; sun.position.y = SY; k.fx.add(sun);
    var corona = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader(VS_FLAT,
      'uniform float uT, uH; varying vec2 vP;' + GLSL_NOISE +
      'void main(){ float r = length(vP), a = atan(vP.y, vP.x), s = 0.31; float fl = fb(vec2(cos(a) * 3.0 + 7.0, sin(a) * 3.0 + r * 3.5 - uT * 0.7)), tongue = fb(vec2(cos(a) * 7.0 - 3.0, sin(a) * 7.0 + 9.0 - uT * 0.9 - r * 4.0));' +
      ' float x = max(0.0, r - s), g = exp(-x * (9.5 - 5.0 * fl)) * (0.45 + 0.9 * tongue) ; g *= 1.0 - smoothstep(0.62, 1.0, r);' +
      ' vec3 c = mix(vec3(1.0, 0.24, 0.03), vec3(1.0, 0.72, 0.28), clamp(g * 1.3, 0.0, 1.0)) * g * (1.15 + uH * 1.1); float al = clamp(c.r, 0.001, 1.0); gl_FragColor = vec4(c / al, al); }', { uT: uT, uH: uH }, true));
    corona.scale.setScalar(0.66); corona.position.y = SY; k.fx.add(corona); k.boards.push(corona);
    // --- 망치
    var hammer = new THREE.Group(), head = new THREE.Group(); hammer.position.y = SY; k.fx.add(hammer); hammer.add(head);
    head.add(put(block(0.27, 0.2, 0.27, 0.022), iron, 0, 0.1, 0)); head.add(put(block(0.31, 0.045, 0.31, 0.01), gold, 0, 0.035, 0)); head.add(put(block(0.31, 0.04, 0.31, 0.01), gold, 0, 0.19, 0));
    head.add(put(block(0.19, 0.012, 0.19, 0.003), h.seam, 0, 0.005, 0)); m = put(new THREE.CylinderGeometry(0.03, 0.036, 0.42, 8), plate, 0.32, 0.11, 0); m.rotation.z = Math.PI / 2; head.add(m);
    m = put(new THREE.CylinderGeometry(0.046, 0.046, 0.07, 8), gold, 0.53, 0.11, 0); m.rotation.z = Math.PI / 2; head.add(m);
    // --- 바닥에 고인 용암
    var pool = new THREE.Mesh(new THREE.CircleGeometry(0.78, 48), shader(VS_FLAT, 'uniform float uT, uH; varying vec2 vP;' + GLSL_NOISE + GLSL_CRACK +
      'void main(){ float r = length(vP) / 0.78, e = 1.0 - smoothstep(0.35, 1.0, r + 0.25 * (vn(vP * 9.0) - 0.5)), c = smoothstep(0.24, 0.02, crack(vec3(vP * 8.0, 2.0 + uT * 0.04)));' +
      ' vec3 q = heat(clamp(c * 0.46, 0.0, 1.0)) * c * e * (1.0 + uH * 0.8); float al = clamp(q.r, 0.001, 1.0); gl_FragColor = vec4(q / al, al); }', { uT: uT, uH: uH }, true, THREE.DoubleSide));
    pool.rotation.x = -Math.PI / 2; pool.position.y = -1.27; k.fx.add(pool);
    // --- 불티 (내려칠 때 사방으로 튀었다가 떨어진다) · 피어오르는 잉걸불
    var n = h.lite ? 36 : 80, pos = new Float32Array(n * 3), dir = new Float32Array(n * 4), rnd = rng(81);
    for (i = 0; i < n; i++) { var th = rnd() * TAU; dir[i * 4] = Math.cos(th); dir[i * 4 + 1] = 0.1 + rnd() * 1.1; dir[i * 4 + 2] = Math.sin(th); dir[i * 4 + 3] = 0.5 + rnd() * 1.0; }
    var sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var sparks = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.05, map: tex('soft'), color: 0xffc468, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    sparks.frustumCulled = false; sparks.position.y = SY + SR; k.fx.add(sparks);
    k.dust(h.lite ? 24 : 46, 0xff7a24, { size: 0.05, twinkle: true, mode: 'rise', r: 0.85, h: 2.3, y: -1.2, speed: 0.13, seed: 82 });
    k.orbit(7, block(0.06, 0.09, 0.05, 0.008), iron, { r0: 0.95, r1: 1.25, y0: -0.8, y1: 0.5, speed: 0.32, irregular: true, seed: 83 });
    k.spin = 0.16; k.bob = 0.06; k.bobSpeed = 0.8;
    var PERIOD = 3.6, HIT = 2.9, step = 0;
    k.tick(function (t) {
      var ph = t % PERIOD, d = (ph - HIT + PERIOD) % PERIOD, lift, j, f;       // d: 마지막 타격 뒤 흐른 시간
      if (ph < HIT - 0.16) lift = 0.14 + 0.13 * Math.pow(Math.sin(Math.min(1, ph / (HIT - 0.16)) * Math.PI * 0.5), 2); else if (ph < HIT) { f = (ph - HIT + 0.16) / 0.16; lift = 0.27 * (1 - f * f); } else { f = (ph - HIT) / (PERIOD - HIT); lift = 0.14 * f * (2 - f); }
      head.position.y = SR + 0.005 + lift; head.rotation.z = lift * 0.5; hammer.rotation.y = t * 0.16 + 0.6;
      var heatUp = Math.exp(-d * 2.2); uT.value = t; uH.value = heatUp; k.burst = k.state === 'idle' ? heatUp * 0.22 : 0;
      sun.scale.set(1 + heatUp * 0.1 * Math.cos(d * 16), 1 - heatUp * 0.14 * Math.cos(d * 16), 1 + heatUp * 0.1 * Math.cos(d * 16)); corona.scale.setScalar(0.66 + 0.16 * heatUp + 0.02 * Math.sin(t * 2.3));
      step = Math.floor(t / PERIOD + 1 - HIT / PERIOD); f = clamp01(d / 0.45); wheel.rotation.z = -(step - 1 + 1 - Math.pow(1 - f, 3)) * TAU / 16;     // 칠 때마다 한 칸
      sparks.visible = d < 1.3;
      if (sparks.visible) {
        for (j = 0; j < n; j++) { var v = dir[j * 4 + 3], q = 0.1 + d * v * 0.95; pos[j * 3] = dir[j * 4] * q; pos[j * 3 + 1] = dir[j * 4 + 1] * d * v - 1.5 * d * d; pos[j * 3 + 2] = dir[j * 4 + 2] * q; }
        sg.attributes.position.needsUpdate = true; sparks.material.opacity = Math.pow(1 - d / 1.3, 0.7);
      }
      h.seam.color.setRGB(1, 0.42 + 0.34 * heatUp, 0.1 + 0.3 * heatUp); h.emblemMat.opacity = 0.6 + 0.4 * heatUp; h.emblem.rotation.z = -wheel.rotation.z;
      for (j = 0; j < 2; j++) mouths[j].color.setRGB(1, 0.5 + 0.22 * Math.sin(t * 7 + j * 2) * Math.sin(t * 3.1) + 0.25 * heatUp, 0.14 + 0.3 * heatUp);
    });
  };

  // 09 ABYSS LEVIATHAN — 푸른빛이 도는 비늘 손과, 그 손을 휘감고 올라와 이쪽을 바라보는 심해의 괴수
  //   괴수는 카메라를 따라 느리게 미끄러져 돈다. 주기마다 발광점이 꼬리에서 머리로 흐르고, 머리에 닿으면 입을 벌려 음파를 내뿜는다.
  BUILD.abyss = function (k) {
    var TEAL = 0x2fe6cf, uT = { value: 0 }, uP = { value: 0 }, i, j, m;       // uP: 음파를 내뿜는 세기 0~1
    function put(geo, mat, x, y, z) { var o = new THREE.Mesh(geo, mat); o.position.set(x || 0, y || 0, z || 0); return o; }
    // 겹겹이 덮인 비늘 (블록 면마다 가장 넓은 쪽으로 펼친다). 몇 장은 스스로 빛나고, 빛의 물결이 아래에서 위로 지나간다
    function scaly(color, dens, wrap) {                   // dens: 비늘의 촘촘함 · wrap: 몸통 마디처럼 둘러 감는 면
      var scale = new THREE.MeshStandardMaterial({ color: color, metalness: 0.72, roughness: 0.36, envMapIntensity: 0.9 });
      scale.onBeforeCompile = function (s) {
        s.uniforms.uT = uT; s.uniforms.uP = uP;
        s.vertexShader = 'varying vec3 vL, vO;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n ' + (wrap ? 'vL = vec3(uv.x * 0.6666667, uv.y / 11.0, 0.0); vO = vec3(0.0, 0.0, 1.0);' : 'vL = position * ' + dens.toFixed(1) + '; vO = normal;'));
        s.fragmentShader = 'uniform float uT, uP; varying vec3 vL, vO; float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n' +
          'vec4 scl(vec2 q){ float r = floor(q.y * 2.0); for (int i = 2; i >= 0; i--) { float w = r + float(i), o = 0.5 * mod(w, 2.0); vec2 c = vec2(floor(q.x - o) + 0.5 + o, w * 0.5); float d = length(q - c) / 0.57; if (d < 1.0) return vec4(d, c, 1.0); } return vec4(1.0, q, 1.0); }\n' +
          s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n vec3 an = abs(vO); vec2 sq = an.z > max(an.x, an.y) ? vL.xy : (an.x > an.y ? vL.zy : vL.xz); vec4 sc = scl(sq * vec2(12.0, 11.0));' +
            ' float lip = smoothstep(0.78, 0.97, sc.x); diffuseColor.rgb *= mix(0.28, 1.5, sc.x * sc.x) * (0.75 + 0.5 * hs(sc.yz)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.36, 0.40), lip * 0.55);')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n float id = hs(sc.yz + 4.0), run = pow(0.5 + 0.5 * sin(sc.z * 0.55 - uT * 1.5), 8.0);' +
            ' totalEmissiveRadiance += vec3(0.03, 0.62, 0.55) * (lip * (0.05 + 0.75 * run + 0.5 * uP) + step(0.9, id) * (1.0 - sc.x) * (0.5 + 0.5 * sin(uT * 1.8 + id * 90.0)) * 2.4);');
      };
      scale.customProgramCacheKey = function () { return 'scale' + dens + !!wrap; };
      return scale;
    }
    var scale = scaly(0x15315c, 1), skin = scaly(0x1c4a74, 1, true), hide = scaly(0x1c4a74, 2.4);
    var steel = metal(0x1b3a4e, 0.3), bone = new THREE.MeshStandardMaterial({ color: 0xc9e8dc, metalness: 0.1, roughness: 0.35, emissive: 0x1d6a60, emissiveIntensity: 0.35, flatShading: true });
    var web = shader('varying vec2 vU; uniform float uT; void main(){ vU = uv; vec3 p = position; p.z += sin(uT * 1.7 + uv.x * 7.0 - uv.y * 3.0) * 0.035 * uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
      'varying vec2 vU; uniform float uT, uP; void main(){ float rib = smoothstep(0.86, 1.0, abs(fract(vU.x) * 2.0 - 1.0)), v = pow(0.5 + 0.5 * sin(vU.y * 16.0 - uT * 2.2), 6.0) * 0.35;' +      // 지느러미막: uv.x 는 뼈 번호, uv.y 는 뿌리(0)에서 끝(1)
      ' vec3 c = mix(vec3(0.03, 0.12, 0.30), vec3(0.10, 0.85, 0.78), vU.y * 0.75 + v) * (0.8 + uP * 0.7) + rib * vec3(0.25, 0.9, 0.8) * 0.6; gl_FragColor = vec4(c, 0.42 + 0.25 * vU.y + 0.35 * rib); }',
      { uT: uT, uP: uP }, false, THREE.DoubleSide);
    function fan(a0, a1, lens, r0) {                      // 뼈 사이에 막을 친 부채꼴 지느러미 (xy 평면, 막 끝은 뼈보다 조금 들어간다)
      var n = lens.length, seg = 6, pos = [], uv = [], idx = [], a, u, len, f, q;
      for (i = 0; i <= (n - 1) * seg; i++) {
        q = Math.min(n - 2, Math.floor(i / seg)); f = i / seg - q; u = q + f; a = a0 + (a1 - a0) * u / (n - 1);
        len = (lens[q] * (1 - f) + lens[q + 1] * f) * (1 - 0.6 * f * (1 - f));
        for (j = 0; j < 4; j++) { var rr = r0 + (len - r0) * j / 3; pos.push(Math.cos(a) * rr, Math.sin(a) * rr, 0); uv.push(u + 1e-4, j / 3); }
        if (i) for (j = 0; j < 3; j++) { var b = i * 4 + j; idx.push(b - 4, b, b + 1, b - 4, b + 1, b - 3); }
      }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      var grp = new THREE.Group(); grp.add(new THREE.Mesh(g, web));
      for (i = 0; i < n; i++) { a = a0 + (a1 - a0) * i / (n - 1); m = new THREE.Mesh(shardGeo(0.016, lens[i] * 1.06, 4), steel); m.rotation.z = a - Math.PI / 2; grp.add(m); }
      return grp;
    }
    var h = blockHand(k, { body: scale, trim: steel, seam: TEAL, emblem: emblemTex('abyss'), emblemColor: 0x8ffff0, grip: 0.45,
      tip: function (p, w, len) { var g = shardGeo(w * 0.42, len * 1.05, 4); g.scale(0.8, 1, 1.15); var c = put(g, bone, 0, len * 0.58, 0); c.rotation.set(0.3, Math.PI / 4, 0); p.add(c); } });
    k.body.position.y = -0.32;
    // --- 팔뚝의 지느러미 셋
    var fins = [];
    [[0.24, -0.62, -0.06, 0], [-0.24, -0.62, -0.06, Math.PI], [0, -0.66, -0.24, Math.PI / 2]].forEach(function (f, n) {
      var g = fan(-0.25, 1.25, n === 2 ? [0.42, 0.62, 0.74, 0.66, 0.46] : [0.36, 0.52, 0.6, 0.5], 0.05); g.position.set(f[0], f[1], f[2]); g.rotation.y = f[3]; k.part(g); fins.push({ g: g, y: f[3], ph: n * 2 });
    });
    // --- 괴수의 몸: 겹친 고리 마디 + 등지느러미 + 옆줄의 발광점 (모두 한 번에 그린다)
    var beast = new THREE.Group(); k.fx.add(beast);
    var N = h.lite ? 52 : 84, TURN = 1.5, ctl = [], crv, base = new Float32Array(N * 3), D = new Float32Array(N * 3), R = new Float32Array(N), P = new Float32Array(N * 3);
    for (i = 0; i <= 18; i++) { var u = i / 18, an = -Math.PI / 2 - (1 - u) * TURN * TAU, rad = 0.74 - 0.12 * u; ctl.push(new THREE.Vector3(Math.cos(an) * rad, -1.12 + 1.3 * Math.pow(u, 1.15), Math.sin(an) * rad)); }
    ctl.push(new THREE.Vector3(0.24, 0.42, -0.56), new THREE.Vector3(0.22, 0.7, -0.44), new THREE.Vector3(0.06, 0.87, -0.24), new THREE.Vector3(0, 0.86, 0.0));
    crv = new THREE.CatmullRomCurve3(ctl); var spaced = crv.getSpacedPoints(N - 1);
    for (i = 0; i < N; i++) {
      var s = i / (N - 1), p = spaced[i], neck = clamp01((s - 0.78) / 0.2), rl = Math.sqrt(p.x * p.x + p.z * p.z) || 1;
      base[i * 3] = p.x; base[i * 3 + 1] = p.y; base[i * 3 + 2] = p.z;
      D[i * 3] = p.x / rl * (1 - neck); D[i * 3 + 1] = 0.75; D[i * 3 + 2] = p.z / rl * (1 - neck) - neck * 0.6;      // 등이 향하는 쪽
      R[i] = 0.012 + 0.076 * Math.pow(Math.sin(Math.PI * Math.min(0.5, s * 0.72)), 0.8) - 0.018 * neck;
    }
    var gap = crv.getLength() / (N - 1), rings = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.88, 1.08, 1, 12, 1, true), skin, N);
    var finG = new THREE.BufferGeometry(); finG.setAttribute('position', new THREE.Float32BufferAttribute([0, -0.6, 0.8, 0, 0.7, 0.8, 0, -1.3, 2.3], 3)); finG.setAttribute('uv', new THREE.Float32BufferAttribute([0.3, 0, 0.7, 0, 0.98, 1], 2)); finG.setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3));
    var crest = new THREE.InstancedMesh(finG, new THREE.MeshBasicMaterial({ color: 0x1fa79c, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }), N);
    var spots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 5), new THREE.MeshBasicMaterial({ toneMapped: false }), N * 2);
    [rings, crest, spots].forEach(function (o) { o.frustumCulled = false; beast.add(o); });
    // --- 머리 (+z 를 바라본다)
    var head = new THREE.Group(), jaw = new THREE.Group(); head.scale.setScalar(1.3); beast.add(head);
    function side(pts, w, nose) {                         // 옆모습 판을 좌우로 부풀리고 주둥이 쪽으로 좁힌다
      var g = fin(pts, w, 0.012); g.rotateY(-Math.PI / 2); var a = g.attributes.position;
      for (var q = 0; q < a.count; q++) { var z = a.getZ(q), y = a.getY(q); a.setX(q, a.getX(q) * (1 - (1 - nose) * clamp01((z + 0.05) / 0.38)) * (1 - 0.35 * clamp01((y - 0.03) / 0.12))); }
      g.computeVertexNormals(); return g;
    }
    head.add(put(side([[-0.2, -0.05], [0.02, -0.035], [0.3, -0.045], [0.345, 0.0], [0.31, 0.045], [0.16, 0.075], [0.07, 0.13], [-0.1, 0.14], [-0.22, 0.07]], 0.23, 0.42), hide));
    [-1, 1].forEach(function (s) { m = put(side([[-0.06, 0.05], [0.13, 0.06], [0.17, 0.085], [0.05, 0.145], [-0.12, 0.17]], 0.05, 0.8), steel, s * 0.085, 0, 0); m.rotation.z = -s * 0.25; head.add(m); });     // 눈두덩
    jaw.position.set(0, -0.045, -0.08); head.add(jaw);
    jaw.add(put(side([[-0.06, -0.06], [0.18, -0.065], [0.37, -0.03], [0.385, 0.0], [0.05, 0.005], [-0.06, 0.02]], 0.2, 0.42), hide));
    var tooth = new THREE.ConeGeometry(0.0095, 0.05, 4);
    for (i = 0; i < 6; i++) [-1, 1].forEach(function (s) {
      var z = 0.07 + i * 0.043, x = s * (0.098 - i * 0.0105), big = i === 4 ? 1.7 : 1;
      m = put(tooth, bone, x, -0.05 - 0.014 * big, z); m.rotation.x = Math.PI; m.scale.set(big, big, big); head.add(m);
      m = put(tooth, bone, x * 0.86, 0.02, z + 0.09); m.scale.setScalar(i === 5 ? 1.5 : 0.85); jaw.add(m);
    });
    var throat = put(new THREE.SphereGeometry(0.036, 12, 8), basic(TEAL), 0, -0.05, -0.02); throat.scale.set(1.2, 0.5, 1.8); head.add(throat);
    var eyeM = shader('varying vec3 vL; void main(){ vL = position / 0.032; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',      // 세로로 찢어진 동공
      'varying vec3 vL; uniform float uT, uP; void main(){ float slit = smoothstep(0.10, 0.22, abs(vL.z) + 0.18 * vL.y * vL.y); float r = length(vL.zy); vec3 c = mix(vec3(0.85, 1.0, 0.75), vec3(0.05, 0.75, 0.65), smoothstep(0.1, 0.9, r)); gl_FragColor = vec4(c * slit * (1.15 + 0.6 * uP), 1.0); }', { uT: uT, uP: uP }, false);
    eyeM.transparent = false; eyeM.depthWrite = true;
    var halo = [];
    function spark(parent, size, op) { var s = k.glow(TEAL, size, 0, op); parent.add(s); return s; }
    [-1, 1].forEach(function (s) {
      m = put(new THREE.SphereGeometry(0.032, 14, 10), eyeM, s * 0.092, 0.062, 0.105); m.rotation.y = -s * 0.45; head.add(m);
      var g = spark(head, 0.17, 0.5); g.position.set(s * 0.115, 0.062, 0.12); halo.push(g);
      for (i = 0; i < 3; i++) { m = put(shardGeo(0.022 - i * 0.003, 0.3 - i * 0.07, 4), i ? steel : bone, s * (0.06 + i * 0.03), 0.11 - i * 0.055, -0.12); m.rotation.set(-1.15 - i * 0.12, 0, -s * (0.25 + i * 0.3)); head.add(m); }     // 뒤로 누운 뿔
      var ear = fan(-0.5, 0.75, [0.2, 0.29, 0.27, 0.17], 0.03); ear.position.set(s * 0.09, 0.0, -0.12); ear.rotation.y = s > 0 ? 0.75 : Math.PI - 0.75; head.add(ear); fins.push({ g: ear, y: ear.rotation.y, ph: 1 });
    });
    var stalk = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.13, 0.02), new THREE.Vector3(0, 0.36, 0.1), new THREE.Vector3(0, 0.25, 0.36)), lure = new THREE.Group();      // 이마에서 늘어뜨린 초롱
    lure.add(new THREE.Mesh(new THREE.TubeGeometry(stalk, 14, 0.007, 5), steel)); m = put(new THREE.SphereGeometry(0.026, 12, 8), basic(0xc8fff4), 0, 0.245, 0.365); lure.add(m);
    var lamp = spark(lure, 0.36, 0.75); lamp.position.copy(m.position); head.add(lure);
    // --- 음파 고리 · 바닥의 물그림자 · 거품 · 해파리
    var sonar = [];
    for (i = 0; i < 3; i++) { m = new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 72), new THREE.MeshBasicMaterial({ color: 0x5ffbe6, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); m.position.y = 0.84; k.fx.add(m); k.boards.push(m); sonar.push(m); }
    var pool = put(new THREE.CircleGeometry(1, 48), shader(VS_FLAT, 'uniform float uT, uP; varying vec2 vP;' + GLSL_NOISE +
      'float ca(vec2 p){ p += 0.35 * vec2(vn(p * 1.3 + uT * 0.25), vn(p * 1.3 - uT * 0.22 + 7.0)); float a = abs(vn(p * 2.0 + uT * 0.18) - 0.5), b = abs(vn(p * 2.3 - uT * 0.15 + 5.0) - 0.5); return pow(1.0 - min(1.0, min(a, b) * 5.0), 3.0); }' +
      'void main(){ float r = length(vP), e = 1.0 - smoothstep(0.35, 1.0, r), w = exp(-pow((r - fract(uT * 0.22)) / 0.03, 2.0)) * 0.5; float g = (ca(vP * 3.2) * 0.75 + w + 0.10) * e * (1.0 + uP); float al = clamp(g, 0.0, 1.0); gl_FragColor = vec4(mix(vec3(0.02, 0.25, 0.65), vec3(0.35, 1.0, 0.9), al), al * 0.85); }',
      { uT: uT, uP: uP }, true, THREE.DoubleSide), 0, -1.27, 0); pool.rotation.x = -Math.PI / 2; k.fx.add(pool);
    if (!TEX.bubble) {
      var cv = document.createElement('canvas'); cv.width = cv.height = 64; var g2 = cv.getContext('2d'), gr = g2.createRadialGradient(32, 32, 14, 32, 32, 30);
      gr.addColorStop(0, 'rgba(255,255,255,0.05)'); gr.addColorStop(0.75, 'rgba(255,255,255,0.35)'); gr.addColorStop(0.9, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64); g2.fillStyle = '#fff'; g2.beginPath(); g2.arc(22, 21, 4.5, 0, TAU); g2.fill(); TEX.bubble = new THREE.CanvasTexture(cv);
    }
    k.dust(h.lite ? 14 : 26, 0x9ff5ea, { size: 0.075, mode: 'rise', r: 0.95, h: 2.4, y: -1.25, speed: 0.11, opacity: 0.75, seed: 91 }).map = TEX.bubble;
    k.dust(h.lite ? 20 : 44, TEAL, { size: 0.03, twinkle: true, mode: 'float', r: 1.35, h: 2.3, y: -1.2, seed: 92 });     // 바다눈
    var jellies = [], bell = lathe([[0.075, -0.012], [0.082, 0.01], [0.066, 0.052], [0.034, 0.08], [0, 0.088]], 14), jm = fresnel(0x0d6f8f, 0x9ffff0, 1.4, 0.95, 0.004, true); jm.side = THREE.DoubleSide;
    var legM = new THREE.LineBasicMaterial({ color: 0x46d9cf, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    for (i = 0; i < (h.lite ? 2 : 4); i++) {
      var jg = new THREE.Group(), lp = new Float32Array(5 * 6 * 2 * 3), lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
      var legs = new THREE.LineSegments(lg, legM), dome = new THREE.Mesh(bell, jm); legs.frustumCulled = false; jg.add(dome); jg.add(legs); jg.scale.setScalar(0.9 + (i % 3) * 0.3); k.fx.add(jg); jellies.push({ g: jg, d: dome, p: lp, geo: lg, a: i * 1.75 + 0.5, ph: i * 2.3 });
    }
    k.spin = 0.14; k.bob = 0.05; k.bobSpeed = 0.6;
    var PERIOD = 7, ROAR = 4.6, yaw = null, X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), col = new THREE.Color(), M = new THREE.Matrix4(), V = new THREE.Vector3(), Q0 = new THREE.Quaternion(), S0 = new THREE.Vector3();
    k.tick(function (t, dt, cam) {
      var j, q, ph = t % PERIOD, d = (ph - ROAR + PERIOD) % PERIOD, a, b, w, x, y, z;
      var open = d < 1.7 ? Math.sin(Math.PI * Math.min(1, d < 0.35 ? d / 0.7 : 0.5 + (d - 0.35) / 2.7)) : 0, run = (ph - (ROAR - 2.4)) / 2.4;      // run: 발광이 꼬리(0)에서 머리(1)로 흐른다
      uT.value = t; uP.value = open; jm.uniforms.uT.value = t; k.burst = k.state === 'idle' ? open * 0.3 : 0;
      if (cam) {                                          // 머리가 언제나 보는 사람 쪽으로 천천히 돌아온다
        k.group.getWorldPosition(_v1); a = Math.atan2(cam.position.x - _v1.x, cam.position.z - _v1.z);
        if (yaw === null) yaw = a; b = a - yaw; b -= Math.round(b / TAU) * TAU; yaw += b * (1 - Math.exp(-dt * 1.1)); beast.rotation.y = yaw + 0.42 + 0.16 * Math.sin(t * 0.31);
      }
      for (j = 0; j < N; j++) {
        q = j * 3; w = 0.032 * Math.min(1, (N - 1 - j) / 14 + 0.15); a = Math.sin(t * 1.5 + j * 0.3) * w; b = Math.cos(t * 1.1 + j * 0.23) * w;
        P[q] = base[q] * (1 + a * 1.3); P[q + 1] = base[q + 1] + b; P[q + 2] = base[q + 2] * (1 + a * 1.3);
      }
      for (j = 0; j < N; j++) {
        q = j * 3; a = Math.max(0, j - 1) * 3; b = Math.min(N - 1, j + 1) * 3;
        Y.set(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]).normalize(); Z.set(D[q], D[q + 1], D[q + 2]); X.crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y);
        x = X.x; y = X.y; z = X.z; w = R[j]; V.set(P[q], P[q + 1], P[q + 2]);
        M.makeBasis(X, Y, Z).setPosition(V); _m1.copy(M).scale(S0.set(w, gap * 1.45, w)); rings.setMatrixAt(j, _m1);
        a = j > N - 5 ? 0.001 : w * (0.75 + 0.35 * Math.sin(j * 0.9)); _m1.copy(M).scale(S0.set(a, a, a * (0.85 + 0.15 * Math.sin(t * 2 + j * 0.4)))); crest.setMatrixAt(j, _m1);
        b = Math.exp(-Math.pow((j / (N - 1) - run) / 0.07, 2)); a = (j % 2 ? 0.13 : 0.2) * w * (1 + b * 0.9);
        S0.set(a, a, a); _m1.compose(_v2.set(V.x + x * w * 0.97, V.y + y * w * 0.97, V.z + z * w * 0.97), Q0, S0); spots.setMatrixAt(j * 2, _m1);
        _m1.compose(_v2.set(V.x - x * w * 0.97, V.y - y * w * 0.97, V.z - z * w * 0.97), Q0, S0); spots.setMatrixAt(j * 2 + 1, _m1);
        w = 0.4 + 0.2 * Math.sin(t * 1.3 + j * 0.5); col.setRGB(0.1 * w + b * 0.85, 0.75 * w + b, 0.7 * w + b * 0.95); spots.setColorAt(j * 2, col); spots.setColorAt(j * 2 + 1, col);
      }
      rings.instanceMatrix.needsUpdate = crest.instanceMatrix.needsUpdate = spots.instanceMatrix.needsUpdate = spots.instanceColor.needsUpdate = true;
      q = (N - 1) * 3; head.position.set(P[q], P[q + 1], P[q + 2] + 0.12); head.rotation.set(0.1 - open * 0.28 + 0.05 * Math.sin(t * 0.9), -0.3 + 0.14 * Math.sin(t * 0.47), 0.06 * Math.sin(t * 0.7));
      jaw.rotation.x = 0.1 + 0.04 * Math.sin(t * 1.4) + open * 0.62; throat.scale.set(1.2, 0.35 + open * 0.8, 1.8); throat.material.color.setRGB(0.02 + open * 0.25, 0.2 + open * 0.7, 0.22 + open * 0.6);
      lure.rotation.x = 0.07 * Math.sin(t * 1.2); lamp.material.opacity = 0.55 + 0.2 * Math.sin(t * 2.1) + open * 0.3; halo[0].material.opacity = halo[1].material.opacity = 0.3 + open * 0.45;
      for (j = 0; j < 3; j++) { a = (d - 0.3 - j * 0.28) / 1.7; sonar[j].visible = a > 0 && a < 1; if (sonar[j].visible) { sonar[j].scale.setScalar(0.12 + 1.5 * Math.sqrt(a)); sonar[j].material.opacity = 0.75 * Math.pow(1 - a, 1.5); } }
      for (j = 0; j < fins.length; j++) fins[j].g.rotation.y = fins[j].y + 0.1 * Math.sin(t * 1.1 + fins[j].ph);
      for (j = 0; j < jellies.length; j++) {
        var J = jellies[j], pu = Math.sin(t * 2.2 + J.ph), e, s, o = 0; a = J.a + t * 0.09; J.g.position.set(Math.cos(a) * 1.12, 0.05 + 0.5 * Math.sin(t * 0.23 + J.ph) + 0.03 * pu, Math.sin(a) * 1.12); J.d.scale.set(1 + 0.13 * pu, 1 - 0.12 * pu, 1 + 0.13 * pu);
        for (e = 0; e < 5; e++) for (s = 0; s < 6; s++) for (b = 0; b < 2; b++) { w = s + b; x = 0.055 * (1 - w * 0.07) * (1 + 0.13 * pu); J.p[o++] = Math.cos(e / 5 * TAU) * x + Math.sin(t * 1.9 - w * 0.8 + e + J.ph) * 0.0045 * w; J.p[o++] = -0.008 - w * 0.03; J.p[o++] = Math.sin(e / 5 * TAU) * x + Math.cos(t * 1.6 - w * 0.7 + e) * 0.0045 * w; }
        J.geo.attributes.position.needsUpdate = true;
      }
      h.seam.color.setRGB(0.18 + 0.4 * open, 0.75 + 0.15 * Math.sin(t * 1.3) + 0.1 * open, 0.7 + 0.25 * open); h.emblemMat.opacity = 0.6 + 0.2 * Math.sin(t * 1.3) + 0.2 * open;
    });
  };

  // 10 CHRONO ARBITER — 녹청이 낀 구리 손을 두른 커다란 시계판과, 손 위에서 흘러내리는 모래시계
  //   모든 부품은 하나의 값 s(0~12초)로만 움직인다: 1초마다 톱니 한 칸, 숫자 하나. 12초가 차면 시간이 멎었다가 s 가 0 으로 되돌아가며 모두 거꾸로 감긴다.
  //   되감기 능력이 발동하면 pulse() 로 그 자리에서 되감는다.
  BUILD.chrono = function (k) {
    var AMBER = 0xffc05a, MINT = 0x9dffe0, uH = { value: 0 }, uS = { value: 0 }, uT = { value: 0 }, i, j, m;      // uH: 되감는 세기 0~1
    function put(geo, mat, x, y, z) { var o = new THREE.Mesh(geo, mat); o.position.set(x || 0, y || 0, z || 0); return o; }
    var copper = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.9, roughness: 0.34, envMapIntensity: 1.1 });
    copper.onBeforeCompile = function (s) {               // 구리 위에 얼룩처럼 번진 녹청 — 녹이 슨 곳은 거칠고 덜 번쩍인다
      s.vertexShader = 'varying vec3 vL;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vL = position;');
      s.fragmentShader = 'varying vec3 vL;\n' + GLSL_NOISE + '\n' + s.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n float pn = 0.6 * fb(vL.xy * 7.0 + vL.z * 5.0) + 0.4 * fb(vL.zy * 19.0 + vL.x * 13.0 + 4.0), pat = smoothstep(0.43, 0.60, pn); diffuseColor.rgb = mix(vec3(0.62, 0.27, 0.13), mix(vec3(0.05, 0.25, 0.19), vec3(0.17, 0.48, 0.36), smoothstep(0.5, 0.75, pn)), pat);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.78, pat);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, 0.25, pat);');
    };
    copper.customProgramCacheKey = function () { return 'patina'; };
    var brass = metal(0xd9a441, 0.26, 0x3a2203, 0.35), dark = metal(0x4a3218, 0.4), mint = basic(MINT);
    var h = blockHand(k, { body: copper, trim: dark, seam: AMBER, emblem: emblemTex('chrono'), emblemColor: 0xffdf9a, grip: 0.4,
      tip: function (p, w, len) { var g = shardGeo(w * 0.44, len * 0.8, 4); var c = put(g, brass, 0, len * 0.6, 0); c.rotation.y = Math.PI / 4; p.add(c); } });
    k.body.position.y = -0.32;
    k.part(put(block(0.54, 0.045, 0.5, 0.01), brass, 0, -0.27, 0)); k.part(put(block(0.72, 0.045, 0.66, 0.01), brass, 0, -0.93, 0));
    // 톱니바퀴: 이 n 개 · 반지름 r · 살 sp 개 (0 이면 통판)
    function gear(n, r, d, sp) {
      var s = new THREE.Shape(), a, q, w = TAU / n, t = r * 3.1 / n, ro = r + t * 0.5, ri = r - t * 0.55;
      for (q = 0; q < n; q++) [[-0.27, ri], [-0.14, ro], [0.14, ro], [0.27, ri]].forEach(function (c, e) { a = (q + c[0]) * w; s[q || e ? 'lineTo' : 'moveTo'](Math.cos(a) * c[1], Math.sin(a) * c[1]); });
      s.closePath();
      for (q = 0; q < sp; q++) {                          // 살 사이의 빈 창
        var win = new THREE.Path(), a0 = (q + 0.14) / sp * TAU, a1 = (q + 0.86) / sp * TAU, r0 = r * 0.34, r1 = ri * 0.8;
        win.absarc(0, 0, r1, a0, a1, false); win.absarc(0, 0, r0, a1 - 0.12, a0 + 0.12, true); win.closePath(); s.holes.push(win);
      }
      var g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.0035, bevelThickness: 0.004, bevelSegments: 1, curveSegments: 5 }); g.translate(0, 0, -d / 2); return g;
    }
    // --- 팔뚝 앞뒤의 맞물린 톱니 (중심 · 이 개수로 각도를 정해 실제로 맞물려 돈다)
    var gears = [], MOD = 0.0085;                         // 반지름 = 이 개수 × MOD
    function train(z, flip, list) {
      var grp = new THREE.Group(); grp.position.z = z; grp.rotation.y = flip ? Math.PI : 0; k.part(grp);
      var prev = null;
      list.forEach(function (d, n) {                      // d: [이 개수, 앞 톱니에서 본 방향, 살 수, 재질]
        var r = d[0] * MOD, g = put(gear(d[0], r, 0.024, d[2]), d[3], 0, 0, n % 2 ? 0.003 : 0), o = { g: g, n: d[0], k: 1, b: 0 };
        if (prev) { var D = prev.n * MOD + r; g.position.x = prev.g.position.x + Math.cos(d[1]) * D; g.position.y = prev.g.position.y + Math.sin(d[1]) * D; o.k = -prev.k * prev.n / d[0]; o.b = d[1] + Math.PI + Math.PI / d[0] - (prev.b - d[1]) * prev.n / d[0]; }
        else g.position.y = -0.47;
        var hub = put(new THREE.CylinderGeometry(r * 0.2, r * 0.24, 0.05, 12), dark); hub.rotation.x = Math.PI / 2; g.add(hub); m = put(new THREE.CircleGeometry(r * 0.12, 12), h.seam, 0, 0, 0.027); g.add(m);
        grp.add(g); gears.push(o); prev = o;
      });
      return grp;
    }
    train(0.292, false, [[24, 0, 5, brass], [12, 2.35, 0, dark], [16, 0.75, 4, copper], [10, -0.5, 0, brass]]);
    train(-0.36, true, [[30, 0, 6, brass], [14, 0.7, 0, dark], [18, 2.2, 4, copper]]);
    var anchor = new THREE.Group(); anchor.position.set(0, -0.2, 0.3); k.part(anchor);      // 똑딱일 때마다 좌우로 까딱이는 앵커
    anchor.add(put(fin([[-0.14, -0.075], [-0.115, -0.08], [-0.07, -0.005], [0.07, -0.005], [0.115, -0.08], [0.14, -0.075], [0.085, 0.04], [0, 0.065], [-0.085, 0.04]], 0.02, 0.004), brass));
    // --- 손목을 두른 시계판 (손과 함께 자전하지 않는다)
    var dial = new THREE.Group(), face = new THREE.Group(); dial.position.y = -0.47; dial.rotation.set(0.2, 0, -0.1); k.fx.add(dial); dial.add(face);
    var RIM = 0.96, flat = function (o) { o.rotation.x = -Math.PI / 2; face.add(o); return o; };
    var rimS = new THREE.Shape(); for (i = 0; i < 72; i++) [[-0.25, 1.0], [-0.12, 1.035], [0.12, 1.035], [0.25, 1.0]].forEach(function (c, e) { var a = (i + c[0]) / 72 * TAU; rimS[i || e ? 'lineTo' : 'moveTo'](Math.cos(a) * c[1] * RIM, Math.sin(a) * c[1] * RIM); });
    rimS.closePath(); var hole = new THREE.Path(); hole.absarc(0, 0, RIM * 0.93, 0, TAU, true); rimS.holes.push(hole);
    var rimG = new THREE.ExtrudeGeometry(rimS, { depth: 0.03, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.005, bevelSegments: 1, curveSegments: 48 });
    flat(new THREE.Mesh(rimG, brass)); flat(put(new THREE.TorusGeometry(0.62, 0.012, 6, 72), brass)); flat(put(new THREE.TorusGeometry(0.40, 0.02, 6, 48), copper));
    flat(put(new THREE.RingGeometry(0.42, RIM * 0.93, 96, 1), shader(VS_FLAT,                // 초침이 지나간 자리에 남는 빛의 부채꼴 + 60 눈금
      'uniform float uS, uH, uT; varying vec2 vP; void main(){ float r = length(vP), a = atan(vP.x, vP.y) / 6.2831853, hd = uS / 12.0, tr = fract(hd - a);' +
      ' float trail = pow(1.0 - tr, 6.0) * 0.75, tk = smoothstep(0.10, 0.03, abs(fract(a * 60.0 + 0.5) - 0.5)) * smoothstep(0.80, 0.81, r) * 0.55; float edge = smoothstep(0.42, 0.6, r);' +
      ' float g = clamp(0.05 + trail * edge + tk + uH * 0.35 * (0.5 + 0.5 * sin(r * 60.0 + uT * 24.0)), 0.0, 1.0); gl_FragColor = vec4(mix(vec3(1.0, 0.66, 0.22), vec3(0.5, 1.0, 0.86), uH), g * 0.8); }',
      { uS: uS, uH: uH, uT: uT }, true, THREE.DoubleSide), 0, 0.012, 0));
    // 로마 숫자: 획(막대) 35개를 한 번에 그린다. 바깥쪽을 보고 서 있다
    var ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'], bars = [], W = { I: 0.036, V: 0.078, X: 0.078 };
    ROMAN.forEach(function (str, n) {
      var w = 0, x; str.split('').forEach(function (c) { w += W[c]; }); x = -w / 2;
      str.split('').forEach(function (c) { var cx = x + W[c] / 2; x += W[c]; if (c === 'I') bars.push([n, cx, 0]); else if (c === 'V') bars.push([n, cx - 0.018, 0.27], [n, cx + 0.018, -0.27]); else bars.push([n, cx, 0.5], [n, cx, -0.5]); });
    });
    var nums = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0165, 0.13, 0.02), new THREE.MeshBasicMaterial({ toneMapped: false }), bars.length), M = new THREE.Matrix4(), col = new THREE.Color(), E = new THREE.Euler(), ONE = new THREE.Vector3(1, 1, 1);
    function clock(n) { return Math.PI - n / 12 * TAU; }  // 위에서 볼 때 시계 방향 (12시가 -z)
    function turnNums(yaw) {                              // 숫자는 어디서 봐도 바로 읽히도록 보는 사람 쪽으로 선다
      for (var n = 0; n < bars.length; n++) {
        var b = bars[n], a = clock(b[0]); M.makeRotationY(yaw).setPosition(Math.sin(a) * RIM * 0.965, 0.1, Math.cos(a) * RIM * 0.965); _m1.compose(_v1.set(b[1], 0, 0), _q1.setFromEuler(E.set(-0.15, 0, b[2])), ONE); M.multiply(_m1); nums.setMatrixAt(n, M);
      }
      nums.instanceMatrix.needsUpdate = true;
    }
    bars.forEach(function (b, n) { nums.setColorAt(n, col.set(AMBER)); }); turnNums(0);
    nums.frustumCulled = false; face.add(nums);
    function hand(len, w, mat) {                          // 시곗바늘: 팔뚝을 두른 고리에서 바깥으로 뻗는다 (rotation.y = 0 이면 +z)
      var g = fin([[-w, 0.36], [w, 0.36], [w * 0.55, len * 0.72], [w * 1.7, len * 0.8], [0, len], [-w * 1.7, len * 0.8], [-w * 0.55, len * 0.72]], 0.018, 0.004), o = new THREE.Mesh(g, mat), p = new THREE.Group();
      g.computeBoundingBox(); g.translate(0, 0.36 - g.boundingBox.min.y, 0); g.rotateX(Math.PI / 2); o.position.y = 0.035; p.add(o); face.add(p); return p;
    }
    var sec = hand(0.9, 0.017, basic(0xffe2a0)), minute = hand(0.78, 0.028, brass), hour = hand(0.62, 0.036, copper); minute.position.y = -0.012; hour.position.y = -0.02;
    // --- 모래시계
    var HY = 0.8, glass = new THREE.Group(); glass.scale.setScalar(1.2); glass.position.y = HY; k.fx.add(glass);
    var prof = [[0.0, 0.235], [0.09, 0.232], [0.135, 0.205], [0.15, 0.16], [0.138, 0.11], [0.095, 0.06], [0.04, 0.025], [0.014, 0]], full = prof.map(function (p) { return [p[0], p[1]]; }).concat(prof.slice(0, -1).reverse().map(function (p) { return [p[0], -p[1]]; })).reverse();
    var shell = new THREE.Mesh(lathe(full, 32), fresnel(0x2a5a50, 0xd8fff2, 1.7, 0.75, 0, false));
    var uTop = { value: 0.2 }, uBot = { value: -0.235 };
    var sand = new THREE.Mesh(lathe(full.map(function (p) { return [p[0] * 0.93, p[1] * 0.97]; }), 32), shader(
      'varying vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      'uniform float uTop, uBot, uH; varying vec3 vL; float hs(vec3 p){ return fract(sin(dot(floor(p), vec3(127.1, 311.7, 74.7))) * 43758.5453); }' +
      'void main(){ float r = length(vL.xz); if (vL.y > 0.0 ? vL.y > uTop + r * 0.22 : vL.y > uBot - r * 0.45 + 0.03) discard;' +      // 위는 가운데가 패이고 아래는 봉긋하게 쌓인다
      ' float g = 0.8 + 0.35 * hs(vL * 190.0); vec3 c = mix(vec3(0.95, 0.55, 0.14), vec3(0.45, 0.95, 0.80), uH) * g; gl_FragColor = vec4(gl_FrontFacing ? c * 0.85 : c * 1.35, 1.0); }', { uTop: uTop, uBot: uBot, uH: uH }, false, THREE.DoubleSide));
    sand.material.transparent = false; sand.material.depthWrite = true; glass.add(sand);
    var stream = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.009, 1, 8, 1, true), shader('varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      'uniform float uF, uH; varying vec2 vU; void main(){ float n = fract(sin(floor((vU.y + uF) * 26.0) * 91.7 + floor(vU.x * 5.0) * 17.3) * 43758.5); gl_FragColor = vec4(mix(vec3(1.0, 0.72, 0.28), vec3(0.6, 1.0, 0.88), uH) * (0.7 + 0.9 * n), 0.95); }', { uF: { value: 0 }, uH: uH }, false)); glass.add(stream); glass.add(shell); shell.renderOrder = 2;
    var cap = gear(20, 0.2, 0.026, 0), post = new THREE.CylinderGeometry(0.011, 0.011, 0.5, 8), knob = new THREE.SphereGeometry(0.019, 10, 8), caps = [];
    [-1, 1].forEach(function (s) { m = put(cap, brass, 0, s * 0.262, 0); m.rotation.x = Math.PI / 2; glass.add(m); caps.push(m); m = put(new THREE.CylinderGeometry(0.12, 0.15, 0.024, 24), copper, 0, s * 0.292, 0); if (s < 0) m.rotation.x = Math.PI; glass.add(m); });
    for (i = 0; i < 4; i++) { var pa = (i + 0.5) / 4 * TAU, px = Math.cos(pa) * 0.172, pz = Math.sin(pa) * 0.172; glass.add(put(post, dark, px, 0, pz)); [-0.12, 0, 0.12].forEach(function (y) { glass.add(put(knob, brass, px, y, pz)); }); }
    var halo = k.glow(AMBER, 0.95, HY, 0.28);
    // --- 바닥의 시계판 문양 · 떠다니는 톱니 · 금빛 먼지 · 되감을 때 안으로 모이는 고리
    if (!TEX.dial) {
      var cv = document.createElement('canvas'); cv.width = cv.height = 512; var g2 = cv.getContext('2d'); g2.translate(256, 256); g2.strokeStyle = g2.fillStyle = '#fff'; g2.shadowColor = '#fff'; g2.shadowBlur = 8;
      [[246, 5], [226, 2], [150, 3], [70, 4]].forEach(function (r) { g2.lineWidth = r[1]; g2.beginPath(); g2.arc(0, 0, r[0], 0, TAU); g2.stroke(); });
      for (i = 0; i < 60; i++) { g2.save(); g2.rotate(i / 60 * TAU); if (i % 5) g2.fillRect(-1.5, -224, 3, 12); else g2.fillRect(-4, -224, 8, 34); g2.restore(); }
      for (i = 0; i < 12; i++) { g2.save(); g2.rotate(i / 12 * TAU); g2.lineWidth = 2; g2.beginPath(); g2.arc(0, -110, 40, 0, TAU); g2.stroke(); g2.restore(); }
      TEX.dial = new THREE.CanvasTexture(cv); TEX.dial.anisotropy = 4;
    }
    var floor = put(new THREE.CircleGeometry(0.85, 48), new THREE.MeshBasicMaterial({ map: TEX.dial, color: AMBER, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), 0, -1.27, 0); floor.rotation.x = -Math.PI / 2; k.fx.add(floor);
    var loose = [], lg = [gear(12, 0.075, 0.014, 4), gear(9, 0.05, 0.012, 0), gear(16, 0.1, 0.014, 5)], rnd = rng(101), LN = h.lite ? 5 : 9;
    for (i = 0; i < LN; i++) { m = new THREE.Mesh(lg[i % 3], i % 2 ? copper : brass); k.fx.add(m); loose.push({ m: m, a: i / LN * TAU + rnd(), r: 1.08 + rnd() * 0.3, y: -0.15 + rnd() * 1.1, tx: rnd() * 3, tz: rnd() * 3, ph: rnd() * 9 }); }
    k.dust(h.lite ? 18 : 36, AMBER, { size: 0.035, twinkle: true, mode: 'float', r: 1.3, h: 2.2, y: -1.1, seed: 102 });
    var pull = []; for (i = 0; i < 3; i++) { m = new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 72), new THREE.MeshBasicMaterial({ color: MINT, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); m.position.y = HY; k.fx.add(m); k.boards.push(m); pull.push(m); }
    k.spin = 0; k.bob = 0.05; k.bobSpeed = 0.7;
    var RUN = 12, STOP = 0.45, BACK = 1.55, t0 = 0, top = RUN, last = 0, s = 0, amber = new THREE.Color(AMBER), mintC = new THREE.Color(MINT);
    k.pulse = function () { if (last - t0 < RUN) { top = s; t0 = last - RUN - STOP * 0.4; } };      // 되감기 능력 발동: 지금 위치에서 바로 거꾸로 감는다
    k.tick(function (t, dt, cam) {
      var p = t - t0, n, f, q, j, w = 0, fl;
      if (cam) { k.group.getWorldPosition(_v1); turnNums(Math.atan2(cam.position.x - _v1.x, cam.position.z - _v1.z)); }
      if (p < 0 || p >= RUN + STOP + BACK) { if (p < 0) t0 = t; else t0 += Math.floor(p / (RUN + STOP + BACK)) * (RUN + STOP + BACK); p = t - t0; top = RUN; }
      last = t;
      if (p < RUN) { n = Math.floor(p); f = (p - n) / 0.2; s = n + (f < 1 ? back(f) : 1); }
      else if (p < RUN + STOP) { s = top; w = (p - RUN) / STOP * 0.35; }
      else { f = (p - RUN - STOP) / BACK; s = top * (1 - f * f * (3 - 2 * f)); w = Math.min(1, 0.35 + Math.sin(Math.PI * f)); if (f > 0.8) w *= (1 - f) / 0.2; }
      uS.value = s; uH.value = w; uT.value = t; k.burst = k.state === 'idle' ? w * 0.35 : 0;
      sec.rotation.y = clock(s); minute.rotation.y = clock(2 + s / 4); hour.rotation.y = clock(10 + s / 12);
      for (j = 0; j < gears.length; j++) gears[j].g.rotation.z = gears[j].b + gears[j].k * s * TAU / 24;
      f = clamp01((p - Math.floor(p)) / 0.12); n = Math.floor(p) & 1 ? 1 : -1; anchor.rotation.z = p < RUN ? 0.13 * n * (2 * f - 1) : 0.13 * Math.sin(s * Math.PI);
      k.body.rotation.y = 0.35 + s * 0.13;                // 손도 1초에 한 칸씩 돌고, 되감을 때 제자리로 돌아온다
      glass.rotation.y = -s * TAU / 24; caps[0].rotation.z = s * TAU / 20; caps[1].rotation.z = -s * TAU / 20;
      fl = s / 12; q = Math.pow(1 - fl, 0.55); uTop.value = 0.17 * q - 0.012; uBot.value = -0.235 + 0.15 * Math.pow(Math.max(0, fl), 0.6);
      var y0 = 0.02, y1 = uBot.value + 0.028; stream.visible = fl < 0.995 && (p < RUN || w > 0.3) && fl > 0.002; stream.scale.y = Math.max(0.001, y0 - y1); stream.position.y = (y0 + y1) / 2; stream.material.uniforms.uF.value = (p < RUN ? t * 1.6 : -t * 5) % 97;
      n = Math.round(((s % 12) + 12) % 12) % 12;
      for (j = 0; j < bars.length; j++) { q = bars[j][0] === n ? 1 : 0.34; col.copy(amber).lerp(mintC, w).multiplyScalar(Math.max(q, w * 0.9)); if (q === 1) col.lerp(ONE_C, 0.35); nums.setColorAt(j, col); }
      nums.instanceColor.needsUpdate = true;
      h.seam.color.copy(amber).lerp(mintC, w); halo.material.color.copy(h.seam.color); halo.material.opacity = 0.24 + 0.06 * Math.sin(t * 2) + 0.4 * w; h.emblemMat.color.copy(h.seam.color); h.emblemMat.opacity = 0.75 + 0.25 * w;
      floor.rotation.z = -s * TAU / 60 * 2; floor.material.color.copy(h.seam.color); floor.material.opacity = 0.42 + 0.4 * w;
      for (j = 0; j < loose.length; j++) { var L = loose[j], a = L.a + s * 0.09; L.m.position.set(Math.cos(a) * L.r, L.y + 0.04 * Math.sin(t * 0.8 + L.ph), Math.sin(a) * L.r); L.m.rotation.set(L.tx, L.tz + s * 0.12, s * TAU / 12 * (j % 2 ? 1 : -1)); }
      for (j = 0; j < 3; j++) { f = (p - RUN - 0.1 - j * 0.3) / 1.1; pull[j].visible = f > 0 && f < 1; if (pull[j].visible) { pull[j].scale.setScalar(0.12 + 1.5 * (1 - f) * (1 - f)); pull[j].material.opacity = 0.7 * Math.sin(Math.PI * f); } }
    });
  };

  // 11 MONOCHROME ORACLE — 먹이 번진 백자 손과, 반은 희고 반은 검은 예언자의 가면
  //   가면 뒤에서는 좌우가 같은 먹 얼룩이 끊임없이 모습을 바꾼다. 주기마다 가면이 둘로 갈라지고, 안의 먹 구슬이 ○ 또는 ✕ 로 답한다.
  //   포션을 얻으면 pulse() 로 곧바로 열려 ○ 를 보인다.
  BUILD.mono = function (k) {
    var INK = 0x08080a, PAPER = 0xf4f2ec, uT = { value: 0 }, uO = { value: 0 }, i, j, m;      // uO: 가면이 열린 정도 0~1
    function put(geo, mat, x, y, z) { var o = new THREE.Mesh(geo, mat); o.position.set(x || 0, y || 0, z || 0); return o; }
    function glaze(color, rough, env, extra) { return new THREE.MeshStandardMaterial(Object.assign({ color: color, metalness: 0.02, roughness: rough, envMapIntensity: env }, extra || {})); }
    var white = glaze(PAPER, 0.2, 0.7), black = glaze(INK, 0.16, 1.0), whiteF = glaze(PAPER, 0.25, 0.7, { flatShading: true }), blackF = glaze(INK, 0.2, 1.0, { flatShading: true });
    var marble = glaze(0xffffff, 0.2, 0.7);
    marble.onBeforeCompile = function (s) {               // 백자 유약 속에서 먹이 느리게 번지고 흐른다
      s.uniforms.uT = uT;
      s.vertexShader = 'varying vec3 vL;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vL = position;');
      s.fragmentShader = 'uniform float uT; varying vec3 vL;\n' + GLSL_NOISE + '\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n vec2 q = vec2(vL.x + vL.z * 0.7, vL.y + vL.z * 0.4) * 3.2; vec2 wq = vec2(fb(q + uT * 0.030), fb(q + 5.2 - uT * 0.024));' +
        ' float n = fb(q * 1.3 + wq * 2.6), vein = smoothstep(0.045, 0.0, abs(n - 0.47)), wash = smoothstep(0.52, 0.66, n), thin = smoothstep(0.02, 0.0, abs(fb(q * 2.1 - wq * 3.0) - 0.5)) * 0.5;' +
        ' diffuseColor.rgb = mix(vec3(0.90, 0.89, 0.86), vec3(0.018, 0.018, 0.022), clamp(max(max(vein, wash), thin), 0.0, 1.0));');
    };
    marble.customProgramCacheKey = function () { return 'marble'; };
    var h = blockHand(k, { body: marble, trim: black, seam: 0xffffff, emblem: emblemTex('mono'), emblemColor: 0xffffff, grip: 0.5,
      tip: function (p, w, len) { var g = shardGeo(w * 0.42, len * 1.0, 4), c = put(g, whiteF, 0, len * 0.58, 0); c.rotation.y = Math.PI / 4; p.add(c); } });
    k.body.position.y = -0.32;
    // --- 손목의 주름 깃: 흰 주름과 검은 주름이 번갈아 접힌다
    function ruff(n, r0, r1, amp, drop) {
      var pos = [[], []], q, A, B;
      function pt(q, r, up) { var a = q / (n * 2) * TAU; return [Math.cos(a) * r, (q & 1 ? amp : -amp) * up + drop * up, Math.sin(a) * r]; }
      for (q = 0; q < n * 2; q++) { A = pt(q, r0, 0.25); B = pt(q + 1, r0, 0.25); var C = pt(q + 1, r1, 1), D = pt(q, r1, 1); pos[q & 1].push.apply(pos[q & 1], [].concat(A, C, B, A, D, C)); }
      return pos.map(function (p) { var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g; });
    }
    var wD = glaze(PAPER, 0.3, 0.6, { side: THREE.DoubleSide }), bD = glaze(INK, 0.22, 1.0, { side: THREE.DoubleSide }), collars = [];
    [[22, 0.24, 0.6, 0.045, -0.05, -0.15], [18, 0.22, 0.46, 0.04, 0.05, -0.12]].forEach(function (c, e) {
      var g = ruff(c[0], c[1], c[2], c[3], c[4]), grp = new THREE.Group(); grp.position.y = c[5]; grp.add(new THREE.Mesh(g[0], e ? bD : wD)); grp.add(new THREE.Mesh(g[1], e ? wD : bD)); k.part(grp); collars.push(grp);
    });
    [-1, 1].forEach(function (s) {                        // 팔뚝 좌우에서 펼쳐진 칼깃: 왼쪽은 희고 오른쪽은 검다
      for (i = 0; i < 4; i++) { m = put(fin([[-0.045, 0], [0.045, 0], [0.06, 0.28], [0, 0.52 - i * 0.05], [-0.06, 0.28]], 0.022, 0.006), s < 0 ? whiteF : blackF, s * 0.27, -0.66, -0.16); m.rotation.set(-0.25, 0, -s * (0.55 + i * 0.36)); m.translateY(0.24); k.part(m); }
    });
    // --- 가면 (언제나 보는 사람 쪽으로 천천히 돌아선다)
    var MY = 0.8, orc = new THREE.Group(); orc.position.y = MY; k.fx.add(orc);
    function sq(x, s) { return Math.exp(-x * x / (s * s)); }
    function faceZ(x, y) {                                // 얼굴의 굴곡: x 는 반쪽 안쪽 거리, y 는 -0.36 ~ 0.36
      var e = 1 - x * x / 0.082 - Math.pow(Math.abs(y) / 0.385, 3), z = 0.19 * Math.sqrt(Math.max(0, e));
      var nose = clamp01((0.11 - y) / 0.17) * (y < -0.075 ? Math.max(0, 1 - (-0.075 - y) / 0.028) : 1);
      z += 0.075 * nose * sq(x, 0.021 + 0.014 * nose) + 0.012 * sq(x - 0.03, 0.013) * sq(y + 0.072, 0.017);      // 콧날 · 콧방울
      z += 0.02 * sq(y - 0.13 - x * 0.12, 0.024) * sq(x - 0.09, 0.075) - 0.034 * sq(x - 0.098, 0.046) * sq(y - 0.075, 0.03);      // 눈썹뼈 · 눈구멍
      z += 0.014 * sq(x - 0.135, 0.05) * sq(y + 0.045, 0.05) + 0.018 * sq(x, 0.06) * sq(y + 0.285, 0.036);      // 광대 · 턱
      z += (0.022 * sq(y + 0.145 - 0.006 * sq(x - 0.022, 0.02), 0.012) + 0.024 * sq(y + 0.182, 0.014)) * sq(x, 0.052) - 0.012 * sq(y + 0.1635, 0.0045) * sq(x, 0.062);      // 입술
      return z;
    }
    var NX = h.lite ? 16 : 26, NY = h.lite ? 40 : 64;
    function half(s) {
      var pos = [], idx = [], a, b, y, w, x;
      for (b = 0; b <= NY; b++) { y = -0.36 + 0.72 * b / NY; w = 0.262 * Math.sqrt(Math.max(0.0004, 1 - Math.pow(Math.abs(y) / 0.3615, 2.6))) * (y < 0 ? 1 - 0.24 * Math.pow(-y / 0.36, 1.2) : 1); for (a = 0; a <= NX; a++) { x = w * a / NX; pos.push(s * x, y, faceZ(x, y)); } }
      for (b = 0; b < NY; b++) for (a = 0; a < NX; a++) { var q = b * (NX + 1) + a, r = q + NX + 1; if (s > 0) idx.push(q, q + 1, r + 1, q, r + 1, r); else idx.push(q, r + 1, q + 1, q, r, r + 1); }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
    }
    function maskMat(paper, ink, key) {                   // 눈은 뚫려 있고, 반대 색으로 눈물선 · 이마의 표식 · 갈라진 금을 그린다
      var mat = glaze(0xffffff, key === 'w' ? 0.17 : 0.13, key === 'w' ? 0.7 : 1.1, { side: THREE.DoubleSide });
      mat.onBeforeCompile = function (s) {
        s.vertexShader = 'varying vec3 vL;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vL = position;');
        s.fragmentShader = 'varying vec3 vL;\n' + GLSL_NOISE + '\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n vec2 p = vec2(abs(vL.x), vL.y); float ex = (p.x - 0.098) / 0.058, ey = p.y - 0.073 - 0.20 * (p.x - 0.098), lid = 0.021 * (1.0 - ex * ex);' +
          ' if (abs(ex) < 1.0 && ey < lid && ey > -lid * 0.75) discard;' +
          ' float line = smoothstep(0.0035, 0.0015, abs(ey - 0.024 * (1.0 - ex * ex * 0.8)) ) * step(abs(ex), 1.35);' +                                                   // 눈꺼풀
          ' line = max(line, step(p.y, 0.05) * step(-0.2, p.y) * smoothstep(0.0075 * (p.y + 0.2) / 0.25 + 0.0005, 0.0, abs(p.x - 0.098)));' +                             // 눈물선
          ' line = max(line, step(abs(p.x) + abs(p.y - 0.225) * 0.55, 0.026) * step(0.010, abs(p.x) + abs(p.y - 0.225) * 0.55));' +                                      // 이마의 표식
          ' line = max(line, sqrt(max(0.0, 1.0 - p.x * p.x / 0.0032)) * 0.0125 > abs(p.y + 0.163) ? step(p.x, 0.0565) : 0.0);' +                                         // 입술
          ' float cr = abs(fb(p * 9.0 + 3.0) - 0.5 + 0.02 * vn(p * 60.0)); line = max(line, smoothstep(0.012, 0.004, cr) * smoothstep(0.11, 0.2, length(p - vec2(0.0, -0.02))) * 0.8);' +      // 잔금
          ' diffuseColor.rgb = gl_FrontFacing ? mix(' + paper + ', ' + ink + ', line) : ' + ink + ';');
      };
      mat.customProgramCacheKey = function () { return 'mask' + key; }; return mat;
    }
    var P3 = 'vec3(0.90, 0.89, 0.86)', I3 = 'vec3(0.018, 0.018, 0.022)', halves = [], eyes = [];
    [-1, 1].forEach(function (s) {
      var g = new THREE.Group(), f = new THREE.Mesh(half(s), s < 0 ? maskMat(P3, I3, 'w') : maskMat(I3, P3, 'b')); f.position.z = -0.03; g.add(f);
      var e = new THREE.Group(); e.position.set(s * 0.098, 0.073, 0.072); g.add(e); eyes.push(e);
      e.add(new THREE.Mesh(new THREE.SphereGeometry(0.047, 18, 12), basic(s < 0 ? INK : PAPER))); m = put(new THREE.SphereGeometry(0.019, 12, 8), basic(s < 0 ? 0xffffff : INK), 0, 0.002, 0.04); m.scale.z = 0.6; e.add(m);
      orc.add(g); halves.push(g);
    });
    // --- 먹 구슬과 답
    var orb = put(new THREE.SphereGeometry(0.115, 32, 22), black, 0, 0, -0.02); orc.add(orb);
    var uA = { uT: uT, uO: uO, uK: { value: 0 }, uD: { value: 0 } };       // uK 0: ○ · 1: ✕ , uD: 붓이 지나간 정도
    var answer = put(new THREE.PlaneGeometry(2, 2), shader(VS_FLAT, 'uniform float uK, uD, uO; varying vec2 vP;' + GLSL_NOISE +
      'void main(){ float a = atan(vP.x, vP.y) / 6.2831853 + 0.5, r = length(vP), n = fb(vP * 9.0), wob = (n - 0.5) * 0.09; float o = smoothstep(0.13, 0.085, abs(r - 0.62 + wob + 0.05 * a)) * step(a, uD * 1.02);' +
      ' vec2 q = vec2(vP.x + vP.y, vP.x - vP.y) * 0.7071; float d1 = clamp(uD * 2.0, 0.0, 1.0), d2 = clamp(uD * 2.0 - 1.0, 0.0, 1.0);' +
      ' float x = max(smoothstep(0.13, 0.08, abs(q.y + wob)) * step(-0.72, q.x) * step(q.x, -0.72 + 1.44 * d1), smoothstep(0.13, 0.08, abs(q.x + wob)) * step(-0.72, q.y) * step(q.y, -0.72 + 1.44 * d2));' +
      ' float g = mix(o, x, uK), dry = smoothstep(0.16, 0.34, vn(vec2(r * 34.0, a * 6.0)) + 0.35 * n); gl_FragColor = vec4(vec3(1.0), g * mix(0.75, 1.0, dry) * uO); }', uA, false), 0, 0, 0.11);
    answer.scale.setScalar(0.105); answer.renderOrder = 4; orc.add(answer);
    // --- 등 뒤의 먹 얼룩: 좌우 대칭으로 접힌 채 서서히 다른 그림이 된다
    var blot = put(new THREE.PlaneGeometry(2, 2), shader(VS_FLAT, 'uniform float uT, uO; varying vec2 vP;' + GLSL_NOISE +
      'void main(){ vec2 p = vec2(abs(vP.x), vP.y); float r = length(p * vec2(0.92, 1.0)); vec2 w = vec2(fb(p * 2.2 + uT * 0.055), fb(p * 2.2 + 8.0 - uT * 0.047)); float n = fb(p * 2.7 + w * 2.2 + vec2(0.0, uT * 0.05));' +
      ' float f = n * 1.15 + 0.17 * uO - 0.95 * r * r + 0.02 + 0.05 * vn(p * 22.0); float ink = smoothstep(0.30, 0.325, f), rim = smoothstep(0.255, 0.30, f) - ink, wash = smoothstep(0.17, 0.30, f) * 0.35;' +
      ' float hole = smoothstep(0.62, 0.68, fb(p * 5.0 - w * 2.0 + 20.0)) * ink; vec3 c = mix(vec3(0.93), vec3(0.02), ink - hole * 0.9); float al = max(max(ink * 0.94, rim * 0.95), wash * 0.5) * smoothstep(1.0, 0.86, r); gl_FragColor = vec4(c, al); }',
      { uT: uT, uO: uO }, false, THREE.DoubleSide), 0, 0.0, -0.2);
    blot.scale.set(0.74, 0.66, 1); blot.renderOrder = -1; orc.add(blot);
    // --- 손을 감는 두 줄의 붓질 (흰 획과 검은 획)
    function stroke(r, hgt, color, seed) {                // 앞은 젖고 꼬리로 갈수록 갈라지는 붓 자국
      return new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.97, hgt, 72, 1, true), shader('varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        'uniform vec3 uC; varying vec2 vU;' + GLSL_NOISE + 'void main(){ float u = vU.x / 0.74; if (u > 1.0) discard; float e = abs(vU.y - 0.5) * 2.0 + 0.25 * (vn(vec2(vU.x * 26.0, ' + seed + ')) - 0.5), body = smoothstep(1.0, 0.86, e / (0.35 + 0.65 * smoothstep(0.0, 0.10, 1.0 - u)));' +
        ' float hair = vn(vec2(vU.x * 9.0, vU.y * 34.0 + ' + seed + ')), dry = smoothstep(u * 0.0 + 0.95 * (1.0 - u) - 0.25, 0.95 * (1.0 - u) + 0.05, hair * 0.9); gl_FragColor = vec4(uC, body * (1.0 - dry * 0.95) * smoothstep(0.0, 0.05, u) * 0.95); }',
        { uC: { value: new THREE.Color(color) } }, false, THREE.DoubleSide));
    }
    var strokes = [[0.86, 0.13, INK, '3.1', 0.3, -0.16, -0.62, 0.42], [0.98, 0.1, 0xffffff, '7.7', -0.26, 0.2, -0.3, -0.34]].map(function (c) { var g = new THREE.Group(), o = stroke(c[0], c[1], c[2], c[3]); g.rotation.set(c[4], 0, c[5]); g.position.y = c[6]; g.add(o); k.fx.add(g); return { o: o, sp: c[7] }; });
    // --- 바닥의 태극 · 흑백 조각 · 먹방울과 흰 점
    var yy = put(new THREE.CircleGeometry(1, 64), shader(VS_FLAT, 'uniform float uO; varying vec2 vP;' + GLSL_NOISE +
      'void main(){ float r = length(vP), up = length(vP - vec2(0.0, 0.42)), dn = length(vP + vec2(0.0, 0.42)); float w = step(0.0, vP.x); if (up < 0.42) w = 1.0; if (dn < 0.42) w = 0.0; if (up < 0.115) w = 0.0; if (dn < 0.115) w = 1.0;' +
      ' float br = vn(vec2(r * 40.0, atan(vP.y, vP.x) * 3.0)), al = (1.0 - smoothstep(0.80, 0.84, r + 0.05 * (br - 0.5))) * (0.72 + 0.2 * br); float ring = smoothstep(0.03, 0.012, abs(r - 0.91 + 0.02 * (br - 0.5))); gl_FragColor = vec4(vec3(ring > 0.5 ? 0.95 : mix(0.02, 0.95, w)), max(al, ring * 0.9)); }',
      { uO: uO }, false, THREE.DoubleSide), 0, -1.27, 0); yy.rotation.x = -Math.PI / 2; yy.scale.setScalar(0.88); k.fx.add(yy);
    var cube = block(0.07, 0.07, 0.07, 0.007), oc = { r0: 1.0, r1: 1.3, y0: -0.75, y1: 0.7, speed: 0.3, irregular: true };
    k.orbit(h.lite ? 3 : 6, cube, whiteF, Object.assign({ seed: 111 }, oc)); k.orbit(h.lite ? 3 : 6, cube, blackF, Object.assign({ seed: 112 }, oc));
    k.orbit(h.lite ? 5 : 10, new THREE.SphereGeometry(0.02, 12, 8), black, { r0: 0.55, r1: 1.05, y0: -0.9, y1: 1.0, speed: 0.22, irregular: true, seed: 113 });
    k.dust(h.lite ? 16 : 32, 0xffffff, { size: 0.03, twinkle: true, mode: 'float', r: 1.25, h: 2.3, y: -1.15, seed: 114 });
    k.dust(h.lite ? 12 : 24, INK, { size: 0.055, normal: true, mode: 'rise', r: 0.9, h: 2.2, y: -1.2, speed: 0.08, opacity: 0.8, seed: 115 });
    var ripple = []; for (i = 0; i < 2; i++) { m = put(new THREE.RingGeometry(i ? 0.95 : 0.92, 1, 72), new THREE.MeshBasicMaterial({ color: i ? 0xffffff : INK, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), 0, 0, -0.16); orc.add(m); ripple.push(m); }
    k.spin = 0.13; k.bob = 0.05; k.bobSpeed = 0.55;
    var PERIOD = 9, OPEN = 5, HOLD = 3.4, t0 = 0, last = 0, forced = -1, yaw = null;
    k.pulse = function () { var p = (last - t0) % PERIOD; if (p < OPEN || p > OPEN + HOLD) { t0 = last - OPEN; forced = 0; } };
    k.tick(function (t, dt, cam) {
      if (t < t0) t0 = 0;
      last = t; var cyc = Math.floor((t - t0) / PERIOD), p = (t - t0) - cyc * PERIOD, d = p - OPEN, o = 0, f, j, a, b;
      if (d >= 0 && d < HOLD) o = d < 0.7 ? back(d / 0.7) : (d > HOLD - 0.6 ? Math.pow(Math.max(0, (HOLD - d) / 0.6), 2) : 1); else if (d >= HOLD && forced >= 0) forced = -1;
      if (d > -0.35 && d < 0) o = -0.05 * Math.sin((d + 0.35) / 0.35 * Math.PI);            // 열리기 직전 살짝 움츠린다
      uT.value = t; uO.value = clamp01(o); uA.uK.value = forced >= 0 ? forced : cyc & 1; uA.uD.value = clamp01((d - 0.55) / 0.6); k.burst = k.state === 'idle' ? clamp01(o) * 0.25 : 0;
      if (cam) {
        k.group.getWorldPosition(_v1); a = Math.atan2(cam.position.x - _v1.x, cam.position.z - _v1.z); if (yaw === null) yaw = a;
        b = a - yaw; b -= Math.round(b / TAU) * TAU; yaw += b * (1 - Math.exp(-dt * 1.6)); orc.rotation.y = yaw + 0.12 * Math.sin(t * 0.4) * (1 - uO.value);
        for (j = 0; j < 2; j++) { eyes[j].rotation.y = Math.max(-0.35, Math.min(0.35, b * 0.7)) + 0.12 * Math.sin(t * 0.7) * Math.sin(t * 0.23); eyes[j].rotation.x = 0.1 * Math.sin(t * 0.37); }      // 눈은 고개보다 먼저 돌아본다
      }
      orc.rotation.z = 0.04 * Math.sin(t * 0.5); orc.rotation.x = 0.03 * Math.sin(t * 0.63);
      for (j = 0; j < 2; j++) { a = j ? 1 : -1; halves[j].position.set(a * (0.001 + o * 0.17), 0, -o * 0.03); halves[j].rotation.y = a * o * 0.42; halves[j].rotation.z = -a * o * 0.05; }
      f = 1 + 0.02 * Math.sin(t * 2.6) + 0.12 * uO.value; orb.scale.setScalar(f);
      for (j = 0; j < 2; j++) { f = (d - 0.1 - j * 0.16) / 1.3; ripple[j].visible = f > 0 && f < 1; if (ripple[j].visible) { ripple[j].scale.setScalar(0.2 + 1.15 * Math.sqrt(f)); ripple[j].material.opacity = 0.9 * Math.pow(1 - f, 1.4); } }
      for (j = 0; j < strokes.length; j++) strokes[j].o.rotation.y = t * strokes[j].sp + j * 2.4;
      yy.rotation.z = -t * 0.18; collars[0].rotation.y = t * 0.1; collars[1].rotation.y = -t * 0.14;
      a = 0.5 + 0.5 * Math.sin(t * 1.1); a = a * a * (3 - 2 * a); a = Math.max(a, uO.value); h.seam.color.setRGB(a, a, a); h.emblemMat.opacity = 0.75 + 0.25 * uO.value;      // 이음새의 빛이 검정과 하양을 오간다
    });
  };

  // 12 LUNAR EMPRESS — 진주빛 손, 연꽃 위로 떠오른 달과 왕관, 모두를 감싼 거대한 초승달
  //   달의 위상 = 강화 횟수(k.moon.n / 100). 만월이 되면 꽃이 모두 피고, 축복을 받는 동안 꽃들이 그녀에게 고개를 숙인다.
  //   k.moon 이 없는 곳(제작소 미리보기)에서는 달이 스스로 차고 기운다.
  BUILD.lunar = function (k) {
    var uT = { value: 0 }, uB = { value: 0 }, uF = { value: 0 }, uG = { value: 0 }, i, j, m;      // uB 꽃이 핀 정도 · uF 달이 찬 정도 · uG 만월의 광휘
    function put(geo, mat, x, y, z) { var o = new THREE.Mesh(geo, mat); o.position.set(x || 0, y || 0, z || 0); return o; }
    var pearl = new THREE.MeshStandardMaterial({ color: 0xaaa0c8, metalness: 0.35, roughness: 0.26, envMapIntensity: 0.85 });
    pearl.onBeforeCompile = function (s) {                // 보는 각도에 따라 빛깔이 도는 진주 + 은으로 새긴 초승달과 별
      s.uniforms.uT = uT; s.uniforms.uF = uF; s.uniforms.uG = uG;
      s.vertexShader = 'varying vec3 vL, vO;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vL = position; vO = normal;');
      s.fragmentShader = 'uniform float uT, uF, uG; varying vec3 vL, vO; float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n' + s.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n vec3 an = abs(vO); vec2 sq = (an.z > max(an.x, an.y) ? vL.xy : (an.x > an.y ? vL.zy : vL.xz)) * 7.5; vec2 ci = floor(sq), q = fract(sq) - 0.5; float id = hs(ci), ro = id * 6.28; q = mat2(cos(ro), -sin(ro), sin(ro), cos(ro)) * q;' +
          ' float cres = smoothstep(0.02, 0.0, length(q) - 0.27) * smoothstep(0.0, 0.02, length(q - vec2(0.12, 0.05)) - 0.24), star = smoothstep(0.03, 0.0, sqrt(abs(q.x)) + sqrt(abs(q.y)) - 0.46), mk = id < 0.36 ? cres : (id < 0.62 ? star : 0.0);' +
          ' diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.84, 1.0), mk);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n float fr = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))); totalEmissiveRadiance += (0.5 + 0.5 * cos(6.2831 * (fr * 0.9 + vL.y * 0.35 + vec3(0.02, 0.34, 0.62)))) * vec3(0.55, 0.45, 0.8) * fr * 0.34;' +
          ' totalEmissiveRadiance += vec3(0.62, 0.52, 1.0) * mk * (0.12 + 0.75 * uF * (0.6 + 0.4 * sin(uT * 1.6 + id * 40.0)) + uG * 0.7);');
    };
    pearl.customProgramCacheKey = function () { return 'pearl'; };
    var silver = metal(0xcfd4e6, 0.2), dusk = metal(0x5b5488, 0.3), ice = k.crystal(0xd9ccff, { glow: 0.3, emissive: 0x7a5cff, opacity: 0.88 });
    var h = blockHand(k, { body: pearl, trim: silver, seam: 0xcbb8ff, emblem: emblemTex('lunar'), emblemColor: 0xf2ecff, grip: 0.4, tip: tipShard(ice, 0.42, 0.95) });
    k.body.position.y = -0.32;
    k.part(put(block(0.54, 0.04, 0.5, 0.01), silver, 0, -0.27, 0)); k.part(put(block(0.72, 0.04, 0.66, 0.01), silver, 0, -0.93, 0));
    // --- 수정 꽃: 꽃잎 하나하나가 뿌리를 축으로 벌어진다 (정점 셰이더, uB)
    function flower(layers) {                             // [꽃잎 수, 길이, 폭, 다문 각, 핀 각]
      var pos = [], ang = [], dim = [], idx = [], NX = 4, NY = h.lite ? 6 : 9, base = 0;
      layers.forEach(function (L, li) {
        for (var p = 0; p < L[0]; p++) {
          var ph = (p + li * 0.5) / L[0] * TAU, a, b;
          for (b = 0; b <= NY; b++) for (a = 0; a <= NX; a++) { pos.push(a / NX * 2 - 1, b / NY, li); ang.push(ph, L[3], L[4]); dim.push(L[1], L[2]); }
          for (b = 0; b < NY; b++) for (a = 0; a < NX; a++) { var q = base + b * (NX + 1) + a; idx.push(q, q + 1, q + NX + 2, q, q + NX + 2, q + NX + 1); }
          base += (NX + 1) * (NY + 1);
        }
      });
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
      g.setAttribute('aA', new THREE.Float32BufferAttribute(ang, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(dim, 2)); g.setIndex(idx); return g;
    }
    function petalMat(root, tip, op) {
      var mat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.1, roughness: 0.18, envMapIntensity: 1.0, side: THREE.DoubleSide, transparent: true, opacity: op });
      mat.onBeforeCompile = function (s) {
        s.uniforms.uB = uB; s.uniforms.uG = uG; s.uniforms.uRoot = { value: new THREE.Color(root) }; s.uniforms.uTip = { value: new THREE.Color(tip) };
        s.vertexShader = 'uniform float uB; attribute vec3 aA; attribute vec2 aD; varying vec2 vQ;\n' + s.vertexShader
          .replace('#include <beginnormal_vertex>', 'float sv = position.y, xv = position.x, th = mix(aA.y, aA.z, uB), tl = th + sv * mix(-0.55, 0.45, uB), tm = th + sv * mix(-0.28, 0.22, uB); vec2 rh = aD.x * sv * vec2(sin(tm), cos(tm)); float wd = aD.y * pow(max(sin(3.14159 * pow(sv, 0.72)), 0.0), 0.8) * (1.0 - 0.25 * sv);' +
            ' float cupv = 0.42 * aD.y * xv * xv * (wd / aD.y); vec3 pp = vec3(rh.x - cupv * cos(tl) + 0.012, rh.y + cupv * sin(tl), wd * xv); float ca = cos(aA.x), sa = sin(aA.x); vec3 nn = normalize(vec3(-cos(tl), sin(tl), -0.75 * xv));' +
            ' vec3 objectNormal = vec3(ca * nn.x - sa * nn.z, nn.y, sa * nn.x + ca * nn.z); vQ = vec2(xv, sv);')
          .replace('#include <begin_vertex>', 'vec3 transformed = vec3(ca * pp.x - sa * pp.z, pp.y, sa * pp.x + ca * pp.z);');
        s.fragmentShader = 'uniform float uB, uG; uniform vec3 uRoot, uTip; varying vec2 vQ;\n' + s.fragmentShader
          .replace('#include <color_fragment>', '#include <color_fragment>\n float vn1 = smoothstep(0.86, 1.0, abs(fract(vQ.x * (2.4 + 1.6 * vQ.y)) * 2.0 - 1.0)) * (1.0 - vQ.y); diffuseColor.rgb = mix(uRoot, uTip, smoothstep(0.0, 0.75, vQ.y)) * (1.0 - 0.25 * vn1); diffuseColor.a *= 0.72 + 0.28 * vQ.y;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n float eg = smoothstep(0.72, 1.0, abs(vQ.x)) + smoothstep(0.86, 1.0, vQ.y); totalEmissiveRadiance += uTip * eg * (0.16 + 0.3 * uB + 0.35 * uG) + uRoot * (1.0 - vQ.y) * (0.10 + 0.35 * uB + 0.35 * uG);');
      };
      mat.customProgramCacheKey = function () { return 'petal'; }; return mat;
    }
    var MY = 0.67, lotus = new THREE.Mesh(flower([[9, 0.34, 0.095, 0.42, 1.5], [9, 0.29, 0.085, 0.3, 1.12], [7, 0.22, 0.07, 0.2, 0.78]]), petalMat(0x8a63ff, 0xf6f0ff, 0.94)); lotus.position.y = 0.44; lotus.frustumCulled = false; k.fx.add(lotus);
    // --- 달 (uF 만큼 찬 위상으로 보인다) · 달무리 · 왕관
    var moon = put(new THREE.SphereGeometry(0.16, 40, 28), shader('varying vec3 vN, vL; void main(){ vL = position; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      'uniform float uF, uG; varying vec3 vN, vL;' + GLSL_NOISE + 'float cr(vec3 p, vec3 c, float r){ float d = distance(p, normalize(c)) / r; return smoothstep(1.0, 0.8, d) * 0.22 - smoothstep(0.16, 0.0, abs(d - 1.0)) * 0.16; }' +
      'void main(){ vec3 p = normalize(vL), n = normalize(vN); float th = (1.0 - uF) * 3.14159; float lit = smoothstep(-0.10, 0.16, dot(n, vec3(sin(th), 0.0, cos(th))));' +
      ' float mare = smoothstep(0.42, 0.62, fb(p.xy * 2.6 + p.z * 1.7 + 3.0)), g = 0.94 - 0.27 * mare + 0.12 * (fb(p.yz * 9.0 + p.x * 7.0) - 0.5);' +
      ' g -= cr(p, vec3(0.5, 0.4, 0.8), 0.24) + cr(p, vec3(-0.6, 0.1, 0.7), 0.17) + cr(p, vec3(0.1, -0.7, 0.6), 0.21) + cr(p, vec3(-0.3, 0.7, 0.4), 0.15) + cr(p, vec3(0.9, -0.2, 0.1), 0.2) + cr(p, vec3(-0.5, -0.3, -0.8), 0.27) + cr(p, vec3(0.4, 0.2, -0.9), 0.2);' +
      ' float rim = pow(1.0 - max(0.0, n.z), 2.5); vec3 c = mix(vec3(0.075, 0.06, 0.16), mix(vec3(1.0, 0.98, 0.93), vec3(0.86, 0.80, 1.0), rim) * g * (0.84 + 0.10 * uG), lit) + vec3(0.45, 0.36, 0.85) * rim * (0.25 + 0.4 * uG); gl_FragColor = vec4(c, 1.0); }', { uF: uF, uG: uG }, false), 0, MY, 0);
    moon.material.transparent = false; moon.material.depthWrite = true; k.fx.add(moon);
    var haze = k.glow(0xb9a4ff, 0.8, MY, 0.3);
    var crown = new THREE.Group(); crown.position.y = MY + 0.2; k.fx.add(crown);
    m = put(new THREE.TorusGeometry(0.105, 0.009, 6, 48), silver); m.rotation.x = Math.PI / 2; crown.add(m); m = put(new THREE.TorusGeometry(0.108, 0.004, 5, 48), h.seam, 0, 0.018, 0); m.rotation.x = Math.PI / 2; crown.add(m);
    var spk = shardGeo(0.017, 0.15, 4), bead = new THREE.SphereGeometry(0.011, 10, 8);
    for (i = 0; i < 10; i++) { var ca = i / 10 * TAU, tall = i % 2 ? 0.62 : 1; m = put(spk, i % 2 ? silver : ice, Math.cos(ca) * 0.106, 0.004, Math.sin(ca) * 0.106); m.scale.y = tall; m.rotation.set(Math.sin(ca) * 0.22, 0, -Math.cos(ca) * 0.22); crown.add(m); if (i % 2) crown.add(put(bead, h.seam, Math.cos(ca) * 0.132, 0.108, Math.sin(ca) * 0.132)); }
    // --- 모두를 감싸는 초승달과 거기 매달린 수정 방울 (보는 사람 쪽으로 천천히 돌아선다)
    var arc = new THREE.Group(); k.fx.add(arc);
    function crescent(R, r, ox, oy, d, bev) {             // 바깥 원에서 어긋난 원을 덜어 낸 모양
      var D = Math.sqrt(ox * ox + oy * oy), dir = Math.atan2(oy, ox), x = (D * D + R * R - r * r) / (2 * D), al = Math.acos(x / R), be = Math.atan2(R * Math.sin(al), x - D), s = new THREE.Shape(), q, n = 72, a;
      for (q = 0; q <= n; q++) { a = dir + al + (TAU - 2 * al) * q / n; s[q ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); }
      for (q = 1; q < n; q++) { a = dir - be - (TAU - 2 * be) * q / n; s.lineTo(ox + Math.cos(a) * r, oy + Math.sin(a) * r); }
      var g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 2 }); g.translate(0, 0, -d / 2); return g;
    }
    arc.add(new THREE.Mesh(crescent(1.1, 0.94, 0.17, 0.12, 0.03, 0.012), silver)); m = new THREE.Mesh(crescent(1.075, 0.975, 0.105, 0.075, 0.05, 0.004), pearl); arc.add(m);
    var glowArc = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader(VS_FLAT, 'uniform float uF, uG, uT; varying vec2 vP; void main(){ vec2 p = vP * 1.35; float o = length(p), n = length(p - vec2(0.17, 0.12)); float d = max(o - 1.1, 0.94 - n), g = exp(-max(d, 0.0) * 9.0) * step(0.0, d) * (0.18 + 0.3 * uF + 0.5 * uG);' +
      ' float ray = pow(0.5 + 0.5 * sin(atan(p.y, p.x) * 24.0 + uT * 0.3), 6.0) * exp(-max(o - 1.1, 0.0) * 6.0) * step(1.1, o) * uG * 0.4; g = (g + ray) * smoothstep(1.35, 1.05, o); gl_FragColor = vec4(0.74, 0.66, 1.0, clamp(g, 0.0, 1.0)); }', { uF: uF, uG: uG, uT: uT }, true), 0, 0, -0.03); glowArc.scale.setScalar(1.35); arc.add(glowArc);
    var drops = [], thread = new THREE.CylinderGeometry(0.0022, 0.0022, 1, 4), gem = new THREE.OctahedronGeometry(0.024, 0); thread.translate(0, -0.5, 0);
    [[0.42, 0.3], [0.62, 0.2], [2.2, 0.26], [2.5, 0.38], [2.78, 0.2]].forEach(function (d, n) {      // [매단 각도, 줄 길이]
      var g = new THREE.Group(), R = n < 2 ? 1.09 : 1.0; g.position.set(Math.cos(d[0]) * R, Math.sin(d[0]) * R - 0.03, 0); m = new THREE.Mesh(thread, silver); m.scale.y = d[1]; g.add(m); m = put(gem, ice, 0, -d[1] - 0.035, 0); m.scale.y = 1.6; g.add(m); g.add(put(bead, h.seam, 0, -d[1] * 0.55, 0)); arc.add(g); drops.push(g);
    });
    // --- 손목에서 흘러내리는 얇은 베일
    var veilM = shader('uniform float uT; attribute vec3 aV; varying vec3 vN2, vV2; varying vec2 vU; vec3 pv(float u, float v){ float s = aV.x, a = aV.y + (v - 0.5) * (0.35 + 0.95 * u) + 0.12 * sin(uT * 0.7 + u * 3.0 + s), r = 0.27 + 0.62 * pow(u, 1.25) + 0.045 * sin(uT * 1.3 + u * 6.0 + v * 7.0 + s * 2.0) * u; return vec3(sin(a) * r, -0.50 - 0.80 * u + 0.18 * u * u + 0.04 * sin(uT * 1.1 - u * 7.0 + v * 5.0 + s) * u, cos(a) * r); }' +
      'void main(){ vU = uv; vec3 p = pv(uv.x, uv.y), du = pv(uv.x + 0.02, uv.y) - p, dv = pv(uv.x, uv.y + 0.02) - p; vec4 mv = modelViewMatrix * vec4(p, 1.0); vN2 = normalize(normalMatrix * cross(du, dv)); vV2 = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      'uniform float uG; varying vec3 vN2, vV2; varying vec2 vU; void main(){ float f = 1.0 - abs(dot(normalize(vN2), normalize(vV2))), hem = smoothstep(0.93, 0.97, vU.x) + smoothstep(0.96, 0.985, abs(vU.y * 2.0 - 1.0)); vec2 q = fract(vU * vec2(9.0, 6.0)) - 0.5; float st = smoothstep(0.02, 0.0, sqrt(abs(q.x)) + sqrt(abs(q.y)) - 0.34);' +
      ' vec3 c = mix(vec3(0.72, 0.66, 0.95), vec3(1.0), f * 0.8) + vec3(0.4, 0.3, 0.7) * st; gl_FragColor = vec4(c, (0.13 + 0.5 * f * f + 0.55 * hem + 0.4 * st + 0.08 * uG) * smoothstep(0.0, 0.08, vU.x)); }', { uT: uT, uG: uG }, false, THREE.DoubleSide);
    for (i = 0; i < 3; i++) { var vg = new THREE.PlaneGeometry(1, 1, 22, 10), av = new Float32Array(vg.attributes.position.count * 3); for (j = 0; j < av.length; j += 3) { av[j] = i * 2.1; av[j + 1] = Math.PI + (i - 1) * 1.45; } vg.setAttribute('aV', new THREE.BufferAttribute(av, 3)); m = new THREE.Mesh(vg, veilM); m.frustumCulled = false; m.position.y = 0.3; k.body.add(m); }
    // --- 둘레에 돋은 달꽃: 마디마다 굽는 줄기. 만월이면 손을 향해 고개를 숙인다
    var stemM = metal(0x9fa6d6, 0.35, 0x2a2060, 0.5), bloomG = flower([[7, 0.15, 0.046, 0.3, 1.45], [6, 0.115, 0.038, 0.18, 0.95]]), bloomM = petalMat(0x6b7dff, 0xeef0ff, 0.94), buds = [], NF = h.lite ? 5 : 8, SEG = h.lite ? 3 : 5;
    var leafG = fin([[-0.02, 0], [0.02, 0], [0.035, 0.09], [0, 0.22], [-0.035, 0.09]], 0.008, 0.002);
    for (i = 0; i < NF; i++) {
      var fa = i / NF * TAU + 0.35, fr = 0.8 + (i * 7 % 5) * 0.045, fh = (0.51 + (i * 5 % 4) * 0.135) / SEG, seg = new THREE.CylinderGeometry(0.0085, 0.011, fh, 6), root = new THREE.Group(), par = root, js = []; seg.translate(0, fh / 2, 0);
      root.position.set(Math.sin(fa) * fr, -1.26, Math.cos(fa) * fr); root.rotation.y = fa + Math.PI; k.fx.add(root);      // 로컬 +z 가 손을 향한다
      for (j = 0; j < SEG; j++) { var jn = new THREE.Group(); jn.position.y = j ? fh : 0; par.add(jn); jn.add(new THREE.Mesh(seg, stemM)); if (j === 1) [-1, 1].forEach(function (s) { m = put(leafG, stemM, s * 0.03, -0.02, 0); m.rotation.z = -s * 0.85; jn.add(m); }); par = jn; js.push(jn); }
      var hd = new THREE.Group(); hd.position.y = fh; par.add(hd); m = new THREE.Mesh(bloomG, bloomM); m.frustumCulled = false; hd.add(m); hd.add(put(bead, h.seam, 0, 0.022, 0)); js.push(hd); buds.push({ j: js, ph: i * 1.7 });
    }
    // --- 물거울 · 빛기둥 · 흩날리는 꽃잎 · 달나방 · 별
    var pool = put(new THREE.CircleGeometry(1, 64), shader(VS_FLAT, 'uniform float uT, uF, uG; varying vec2 vP;' + GLSL_NOISE + 'void main(){ vec2 p = vP + 0.02 * vec2(vn(vP * 9.0 + uT * 0.6), vn(vP * 9.0 - uT * 0.5 + 4.0)); float r = length(p), e = 1.0 - smoothstep(0.55, 1.0, r);' +
      ' float w = 0.0; for (int i = 0; i < 3; i++) { float q = fract(uT * 0.13 + float(i) / 3.0); w += smoothstep(0.022, 0.0, abs(r - q)) * (1.0 - q); } vec2 c = p * 1.9; float cres = smoothstep(0.02, 0.0, length(c) - 1.25) * smoothstep(0.0, 0.03, length(c - vec2(0.28, 0.16)) - 1.02);' +
      ' float g = clamp(0.12 * e + w * 0.5 + cres * (0.35 + 0.3 * uF) * (0.8 + 0.2 * vn(p * 30.0)) + uG * 0.25 * e, 0.0, 1.0); gl_FragColor = vec4(mix(vec3(0.42, 0.36, 0.95), vec3(0.95, 0.92, 1.0), g), g * e * 0.95); }', { uT: uT, uF: uF, uG: uG }, true, THREE.DoubleSide), 0, -1.27, 0); pool.rotation.x = -Math.PI / 2; k.fx.add(pool);
    var beam = put(new THREE.CylinderGeometry(0.42, 0.62, 2.7, 40, 1, true), shader('varying vec2 vU; varying float vF; void main(){ vU = uv; vec3 n = normalize(normalMatrix * normal); vF = abs(n.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      'uniform float uG, uT; varying vec2 vU; varying float vF; void main(){ float s = 0.6 + 0.4 * sin(vU.x * 75.0 + uT * 0.6) * sin(vU.x * 31.0 - uT * 0.4); gl_FragColor = vec4(0.80, 0.74, 1.0, uG * 0.26 * s * vF * smoothstep(0.0, 0.25, vU.y) * smoothstep(1.0, 0.6, vU.y)); }', { uG: uG, uT: uT }, true, THREE.DoubleSide), 0, 0.05, 0); k.fx.add(beam);
    var PN = h.lite ? 12 : 30, petals = new THREE.InstancedMesh(fin([[-0.012, -0.03], [0.012, -0.03], [0.022, 0.005], [0, 0.04], [-0.022, 0.005]], 0.004, 0.001), k.crystal(0xe9deff, { glow: 0.5, emissive: 0x9a7bff }), PN), seedP = [], rnd = rng(121), E = new THREE.Euler(), S1 = new THREE.Vector3(1, 1, 1);
    for (i = 0; i < PN * 4; i++) seedP.push(rnd()); petals.frustumCulled = false; k.fx.add(petals);
    var wingS = new THREE.Shape(); wingS.moveTo(0, -0.01); wingS.quadraticCurveTo(0.03, 0.075, 0.095, 0.07); wingS.quadraticCurveTo(0.09, 0.02, 0.05, 0.0); wingS.quadraticCurveTo(0.075, -0.03, 0.045, -0.085); wingS.quadraticCurveTo(0.012, -0.05, 0, -0.01);
    var wingG = new THREE.ShapeGeometry(wingS, 5), wingM = new THREE.MeshBasicMaterial({ color: 0xc9bbff, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }), moths = []; wingG.rotateX(-Math.PI / 2);
    for (i = 0; i < (h.lite ? 2 : 5); i++) { var mg = new THREE.Group(), wl = new THREE.Mesh(wingG, wingM), wr = new THREE.Mesh(wingG, wingM); wl.scale.x = -1; mg.add(wl); mg.add(wr); k.fx.add(mg); moths.push({ g: mg, l: wl, r: wr, a: i * 1.3, R: 0.6 + (i % 3) * 0.2, y: 0.1 + (i % 4) * 0.25, ph: i * 2.1 }); }
    k.dust(h.lite ? 20 : 44, 0xe4dcff, { size: 0.06, star: true, twinkle: true, mode: 'float', r: 1.35, h: 2.3, y: -1.15, seed: 122 });
    k.spin = 0.12; k.bob = 0.045; k.bobSpeed = 0.55;
    var yaw = null, f0 = 0, bloom = 0, glow = 0, bow = 0, omen = null, omenT = 0, last = 0, CY = 15;
    k.moon = null;                                        // { n: 0~99, sure: 남은 확정 횟수 } — 장착했을 때만 채워진다
    k.pulse = function (kind) { omen = kind; omenT = last; };      // 'yes' 축복 · 'no' 축복 없이 달이 기운다
    k.tick(function (t, dt, cam) {
      var j, q, a, b, p, F, G, W, ot = t - omenT, e; last = t; if (omen && (ot > 2.6 || ot < 0)) omen = null;
      if (k.moon) { F = k.moon.sure || omen ? 1 : k.moon.n / 100; G = k.moon.sure ? 1 : (omen ? Math.max(0, 1 - ot / 1.2) : 0); W = omen === 'yes' || k.moon.sure ? 1 : 0; e = 1 - Math.exp(-dt * 2.6); }
      else { p = t % CY; F = p < 7 ? p / 7 : (p < 11.5 ? 1 : Math.max(0, 1 - (p - 11.5) / 3)); G = clamp01((p - 6.8) / 0.8) * clamp01((11.8 - p) / 1.0); W = G; e = 1 - Math.exp(-dt * 6); }
      f0 += (F - f0) * e; glow += (G - glow) * e; bow += (W - bow) * (1 - Math.exp(-dt * 2.2)); bloom += (0.12 + 0.88 * F * F - bloom) * e;
      uT.value = t; uF.value = f0; uG.value = glow; uB.value = bloom + 0.02 * Math.sin(t * 1.2); k.burst = k.state === 'idle' ? glow * 0.18 : 0;
      if (cam) { k.group.getWorldPosition(_v1); a = Math.atan2(cam.position.x - _v1.x, cam.position.z - _v1.z); if (yaw === null) yaw = a; b = a - yaw; b -= Math.round(b / TAU) * TAU; yaw += b * (1 - Math.exp(-dt * 1.4)); arc.rotation.y = yaw + 0.16 * Math.sin(t * 0.3); arc.position.set(-Math.sin(yaw) * 0.36, 0, -Math.cos(yaw) * 0.36); }
      arc.rotation.z = 0.03 * Math.sin(t * 0.45);
      for (j = 0; j < drops.length; j++) drops[j].rotation.z = -arc.rotation.z + 0.09 * Math.sin(t * 1.3 + j * 1.4);
      moon.rotation.y = t * 0.12; moon.position.y = MY + 0.03 * f0 + 0.008 * Math.sin(t * 1.1); lotus.rotation.y = -t * 0.1; haze.position.y = moon.position.y; haze.scale.setScalar(0.62 + 0.25 * f0 + 0.35 * glow); haze.material.opacity = 0.12 + 0.2 * f0 + 0.3 * glow;
      crown.position.y = moon.position.y + 0.175 + 0.03 * glow + 0.006 * Math.sin(t * 1.4); crown.rotation.y = t * 0.35;
      for (j = 0; j < buds.length; j++) { q = buds[j]; a = 0.05 + 0.035 * Math.sin(t * 0.9 + q.ph); b = bow * (0.9 + 0.1 * Math.sin(t * 1.1 + q.ph)); for (p = 0; p < SEG; p++) q.j[p].rotation.x = (a * 3 + b * 1.15 * p / (SEG - 1) * 2) / SEG - (p ? 0 : 0.1); q.j[SEG].rotation.x = 0.35 + b * 0.6; q.j[0].rotation.z = 0.05 * Math.sin(t * 0.7 + q.ph * 2); }
      for (j = 0; j < PN; j++) { q = j * 4; p = (seedP[q] + t * (0.045 + 0.03 * seedP[q + 1])) % 1; a = seedP[q + 2] * TAU + t * 0.25; b = 0.35 + 0.85 * seedP[q + 3] + 0.1 * Math.sin(t + j); _v1.set(Math.cos(a) * b, 1.15 - 2.38 * p, Math.sin(a) * b); _q1.setFromEuler(E.set(t * 0.9 + j, t * 0.6 + j * 2, j)); q = Math.min(1, p * 8, (1 - p) * 8) * (0.7 + 0.5 * glow); S1.set(q, q, q); petals.setMatrixAt(j, _m1.compose(_v1, _q1, S1)); }
      petals.instanceMatrix.needsUpdate = true;
      for (j = 0; j < moths.length; j++) { q = moths[j]; a = q.a + t * 0.33; b = Math.sin(t * 11 + q.ph) * 0.75 + 0.35; q.g.position.set(Math.cos(a) * q.R, q.y + 0.12 * Math.sin(t * 0.9 + q.ph), Math.sin(a) * q.R); q.g.rotation.set(0.5, -a, 0); q.r.rotation.z = b; q.l.rotation.z = -b; }
      h.seam.color.setRGB(0.58 + 0.3 * f0 + 0.12 * glow, 0.5 + 0.32 * f0 + 0.15 * glow, 0.95 + 0.05 * glow); h.emblemMat.opacity = 0.55 + 0.3 * f0 + 0.15 * glow;
    });
  };

  window.Gauntlets.create = function (id, opts) {
    var def = BY_ID[id];
    return def && !def.soon ? new Kit(def, !!(opts && opts.instant)) : null;
  };
})();
