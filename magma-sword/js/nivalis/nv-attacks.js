/* nv-attacks.js — NIVALIS 의 공격. 무엇을 언제 쓸지는 규칙(nv-rules.js)이, 어떻게 보이고 어디에 맞는지는 여기가 맡는다.
 *   NVAttacks.begin(전투, 도구) · start(이름) · update(dt) · cancel() · on() · id() · busy() 용이 제자리에 있어야 하는지
 *   공격 하나는 시간표다: at(초, 할 일) · blast({ 모양, a 표시 시작, b 터지는 때, dmg }) · wave(퍼지는 고리). 모든 위험은 땅에 먼저 그려진 뒤에 판정한다.
 *   모양: 원(x, z, r, i 안쪽) 또는 줄(x, z, dx, dz, l, w). red 가 아니면 푸른색(베어서 끊을 수 있음)으로 그린다.
 *   맞으면 f.hurt, 끝나면 f.endAttack(한 번도 맞지 않았는지) 를 부른다. HP 와 체온은 여기서 바꾸지 않는다. */
(function () {
  'use strict';
  var T3 = window.THREE, WD = window.NVWorld, DR = window.NVDragon, PL = window.NVPlayer, AU = window.NVAudio; if (!T3 || !WD || !DR || !PL) return;
  var api = window.NVAttacks = {}, D = DR.body, V = function () { return new T3.Vector3(); }, a = V(), b = V(), c = V(), A = null, f = null, X = null, K = 1, px = 0, pz = 0, vx = 0, vz = 0, TAU = 6.2832;
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ss(p, q, x) { x = clamp((x - p) / (q - p)); return x * x * (3 - 2 * x); }
  function rnd(p, q) { return p + Math.random() * (q - p); }
  function say(n) { if (AU) AU.play(n); }
  function ground(p, y) { p.y = WD.height(p.x, p.z) + (y || 0); return p; }
  function dist() { var x = PL.pos.x - D.pos.x, z = PL.pos.z - D.pos.z; return Math.sqrt(x * x + z * z); }
  function at(t, fn) { A.ev.push({ t: t, f: fn }); }
  function blast(o) { A.bl.push(o); return o; }
  function aimLine(x, z, len, w) { var ux = PL.pos.x - x, uz = PL.pos.z - z, l = Math.sqrt(ux * ux + uz * uz) || 1; return { line: 1, x: x, z: z, dx: ux / l, dz: uz / l, l: Math.max(len, l + 14), w: w }; }
  function mix(o, p) { for (var k in p) o[k] = p[k]; return o; }

  // ---------------------------------------------------------------- 공격이 잠깐 세우는 얼음 (기둥 · 창)
  var NP = 24, ice = null, items = [], m4 = new T3.Matrix4(), q = new T3.Quaternion(), q2 = new T3.Quaternion(), one = V(), UP = new T3.Vector3(0, 1, 0), HIDE = new T3.Matrix4().makeScale(0, 0, 0), glow = null;
  function props() {
    if (ice) return; ice = new T3.InstancedMesh(WD.spike(6, 0.03), WD.iceMat, NP); ice.frustumCulled = false; ice.castShadow = !WD.low; ice.instanceMatrix.setUsage(T3.DynamicDrawUsage); for (var i = 0; i < NP; i++) ice.setMatrixAt(i, HIDE); WD.scene.add(ice);
    // 눈보라 속에서도 보이는 두 눈빛
    var cv = document.createElement('canvas'); cv.width = cv.height = 64; var g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,244,200,1)'); gr.addColorStop(0.25, 'rgba(255,190,70,.8)'); gr.addColorStop(1, 'rgba(255,140,20,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    var mt = new T3.SpriteMaterial({ map: new T3.CanvasTexture(cv), blending: T3.AdditiveBlending, depthWrite: false, fog: false, transparent: true, toneMapped: false }); glow = [new T3.Sprite(mt), new T3.Sprite(mt)]; glow.forEach(function (s) { s.visible = false; s.scale.set(2.6, 2.6, 1); s.renderOrder = 8; WD.scene.add(s); });
  }
  function item(o) { if (items.length < NP) items.push(o); return o; }      // { x, y, z, h, w, dir?, r? 막는 반지름 }
  function show() {
    for (var i = 0; i < NP; i++) { var o = items[i]; if (!o || o.h < 0.02) { ice.setMatrixAt(i, HIDE); continue; } if (o.dir) q.setFromUnitVectors(UP, o.dir); else q.setFromAxisAngle(UP, i * 1.7); ice.setMatrixAt(i, m4.compose(a.set(o.x, o.y, o.z), q, one.set(o.w * 5, o.h, o.w * 5))); }
    ice.instanceMatrix.needsUpdate = true; WD.solid.length = 0; items.forEach(function (o) { if (o.r) WD.solid.push([o.x, o.z, o.r]); });
  }
  function shatter(o) { a.set(o.x, o.y + o.h * 0.4, o.z); WD.chunks(a, 7, 8, 0.35, 0.4); WD.puff(a, { n: 5, v: 5, s: 0.9, grow: 3, d: 0.8, a: 0.4 }); }
  function clear() { items = []; if (ice) show(); if (glow) glow[0].visible = glow[1].visible = false; }

  // ---------------------------------------------------------------- 판정
  function inside(o, slack) {
    var x = PL.pos.x - o.x, z = PL.pos.z - o.z; slack = slack || 0;
    if (o.line) { var u = x * o.dx + z * o.dz, w = Math.abs(x * -o.dz + z * o.dx); return u > -1 && u < o.l && w < o.w + 0.2 + slack; }
    if (o.safe && o.safe.some(function (s) { var sx = PL.pos.x - s.x, sz = PL.pos.z - s.z; return sx * sx + sz * sz < (s.r + 0.3) * (s.r + 0.3); })) return false;
    var d = Math.sqrt(x * x + z * z); return d < o.r + slack && d >= (o.i || 0) - slack;
  }
  function harm(dmg, sure) { if (!sure && PL.dodging()) return; if (f.hurt(dmg === undefined ? A.dmg : dmg, A.id)) { A.hit++; WD.puff(PL.eye, { n: 14, v: 2, s: 0.4, grow: 1.2, d: 1.2, a: 0.4, jit: 1.2 }); X.jolt(null, 0.9); } }
  function resolve(o) { if (o.fx) o.fx(o); if (o.dmg === 0) return; if (o.jump && PL.airborne()) return; if (inside(o)) harm(o.dmg, o.sure); }

  // ---------------------------------------------------------------- 자주 쓰는 모습
  function burstAt(o) { ground(a.set(o.x, 0, o.z), 0.3); WD.spikes(o.x, o.z, o.r * 0.9, o.n || 6, o.h || 4.2); WD.ring(a, o.r + 1, 4, 0.6, 0.7); WD.puff(a, { n: 7, v: 7, s: 1.3, grow: 4, d: 1, a: 0.4, up: 5 }); X.jolt(a, 0.5); say('icebreak'); }
  function stompFx(o) { ground(a.set(o.x, 0, o.z), 0.3); WD.ring(a, o.r + 2, 3.2, 0.8, 1.1); WD.spikes(o.x, o.z, o.r * 0.85, 22, 3); WD.chunks(a, 30, 15, 0.6, 0.6); WD.puff(a, { n: 26, v: 16, s: 2, grow: 6, d: 1.4, a: 0.45, flat: 1, jit: 4 }); say('land'); X.jolt(a, 1.3); }
  function crackLine(L) { for (var i = 0; i < 9; i++) (function (i) { X.later(i * 0.045, function () { var x = L.x + L.dx * (i + 0.7) / 9 * L.l, z = L.z + L.dz * (i + 0.7) / 9 * L.l; WD.spikes(x, z, 3.2, 5, 3.6); WD.puff(ground(a.set(x, 0, z), 0.5), { n: 4, v: 5, s: 1, grow: 3, d: 0.9, a: 0.4, up: 3 }); }); })(i); say('icebreak'); }
  function rushFx(L) { for (var i = 0; i < 8; i++) { a.set(L.x + L.dx * L.l * i / 8, 0, L.z + L.dz * L.l * i / 8); ground(a, 0.6); WD.puff(a, { n: 7, v: 15, s: 2, grow: 6, d: 1.4, a: 0.42, flat: 1, jit: 4 }); if (i % 2) WD.spikes(a.x, a.z, 4.5, 3, 2.4); } say('flap'); X.jolt(PL.pos, 0.8); }
  function wave(o) { o.wave = 1; A.bl.push(o); }           // { x, z, b 시작, v 속도, l 끝 반지름, dmg }
  function free(x, z, r) { a.set(x, 0, z); WD.collide(a, r); return { x: a.x, z: a.z }; }

  // ---------------------------------------------------------------- 공격 목록. w 는 예고 시간
  var M = {
    breath: function () { var w = 1.9 * K; DR.spot('mouth', b); var L = aimLine(b.x, b.z, 40, 4.2); DR.act('inhale', w); say('inhale'); blast(mix(L, { a: 0, b: w, fx: function () { DR.act('breath', 1.35); X.breathe(L); say('breath'); } })); A.end = w + 1.2; A.hint = '숨결의 길에서 비켜서세요'; },
    rift: function () { var w = 1.8 * K; DR.spot('footL', b); var L = aimLine(b.x, b.z, 40, 3.8); DR.act('rear', w); say('inhale'); blast(mix(L, { a: 0, b: w, fx: function () { DR.act('stomp', 0.7); ground(a.set(L.x, 0, L.z), 0.3); WD.ring(a, 12, 2, 0.8, 0.7); X.jolt(a, 0.9); say('land'); crackLine(L); } })); A.end = w + 0.8; A.hint = '갈라질 땅에서 비켜서세요'; },
    stomp: function () { var w = 1.8 * K, d = dist(); DR.spot('footL', b); DR.spot('footR', c); DR.act('rear', w); say('inhale'); blast({ x: (b.x + c.x) / 2, z: (b.z + c.z) / 2, r: Math.min(24, Math.max(15, d + 3)), jump: 1, a: 0, b: w, fx: function (o) { DR.act('stomp', 0.8); stompFx(o); } }); A.end = w + 0.8; A.hint = '멀어지거나, 닿는 순간 뛰어넘으세요'; },
    storm: function () {
      var w = 1.8 * K, i; DR.act('call', w); A.mark = 'heart'; say('inhale'); function one_(x, z, r, t) { blast({ x: x, z: z, r: r, a: 0, b: t, fx: burstAt }); } one_(PL.pos.x, PL.pos.z, 5.5, w);
      for (i = 0; i < 6; i++) { var g = i / 6 * TAU + Math.random(), r = rnd(9, 21); one_(PL.pos.x + Math.cos(g) * r, PL.pos.z + Math.sin(g) * r, rnd(3.6, 5), w + i * 0.06); } A.end = w + 1; A.hint = '표시된 곳을 벗어나세요';
    },
    sweep: function () { var w = 1.9 * K; DR.spot('hip', b); A.hold = f.phase > 0; DR.act('coil', w); say('inhale'); if (f.phase === 0) D.base = 'stir'; blast({ x: b.x, z: b.z, r: 31, jump: 1, red: 1, a: 0, b: w, fx: function (o) { DR.act('sweep', 0.85); ground(a.set(o.x, 0, o.z), 0.3); WD.ring(a, 33, 2.4, 0.75, 1); WD.puff(a, { n: 40, v: 26, s: 1.8, grow: 5, d: 1.1, a: 0.4, flat: 1, jit: 6 }); say('sweep'); X.jolt(a, 0.8); } }); A.end = w + 0.9; A.hint = '꼬리가 닿는 순간 뛰어넘으세요'; },
    slam: function () { var w = 1.9 * K, p = { x: PL.pos.x, z: PL.pos.z }, l = dist() || 1; X.land({ x: p.x - (p.x - D.pos.x) / l * 19, z: p.z - (p.z - D.pos.z) / l * 19 }); say('inhale'); blast({ x: p.x, z: p.z, r: 11, red: 1, a: 0, b: w, fx: function (o) { o.n = 20; o.h = 3.2; burstAt(o); say('land'); X.jolt(a, 1.1); } }); A.end = w + 0.8; A.hint = '떨어질 자리에서 벗어나세요'; },
    dive: function () { var w = 1.9 * K, L = aimLine(D.pos.x, D.pos.z, 70, 6.5), l = dist(); L.l = l + 45; D.goal = { x: D.pos.x + L.dx * (l + 48), z: D.pos.z + L.dz * (l + 48) }; D.speed = 38; D.high = -1; D.base = 'glide'; D.spin = 3; A.fly = true; say('inhale'); blast(mix(L, { red: 1, a: 0, b: w, fx: rushFx })); A.end = w + 0.6; A.hint = '용이 지나갈 길에서 비켜서세요'; },

    // 추적 서릿발: 가려는 곳을 앞질러 솟는다. 계속 한 방향으로 달리면 맞는다
    chase: function () {
      var n = A.tier > 1 ? 6 : 5, i; if (f.phase) DR.act('call', 1.6); else D.base = 'stir'; for (i = 0; i < n; i++) (function (i) { at(0.15 + i * 0.56, function () { var lead = i % 2 ? 0.55 : 0.1; say('ice'); blast({ x: PL.pos.x + vx * lead, z: PL.pos.z + vz * lead, r: 3.5, red: 1, a: A.t, b: A.t + 0.85 * K, fx: burstAt }); }); })(i);
      A.end = 0.15 + n * 0.56 + 0.85 * K; A.hint = '멈추지 말고 방향을 바꾸며 움직이세요';
    },
    // 회전 숨결: 부채꼴을 쓸고 지나간다. 대시로 뚫거나 용의 턱밑으로 파고든다
    spin: function () {
      var w = 1.5 * K, H = 1.05, T = 2.1, s = Math.random() < 0.5 ? 1 : -1; DR.spot('mouth', b); var L = aimLine(b.x, b.z, 46, 2.3), mid = Math.atan2(L.dx, L.dz), o = { x: b.x, z: b.z }; A.hold = true; DR.act('inhale', w); say('inhale');
      A.sec = { x: o.x, z: o.z, dx: L.dx, dz: L.dz, l: 46, h: H, p: 0, c: 1 }; at(w, function () { DR.act('breath', T); say('breath'); });
      A.tick = function () {
        if (A.t < w) { A.sec.p = A.t / w; A.look = eyeTo(mid - s * H, o); return; } var u = (A.t - w) / T; if (u > 1) { A.sec = null; X.stream(null); return; }
        var g = mid + s * H * (u * 2 - 1); A.sec.p = 0; A.look = eyeTo(g, o); DR.spot('mouth', b); c.set(o.x + Math.sin(g) * 34, 0, o.z + Math.cos(g) * 34); ground(c, 0.2); X.stream(b, c, ss(0, 0.06, u) * (1 - ss(0.94, 1, u))); if (Math.random() < 0.4) { var r = rnd(9, 40); WD.spikes(o.x + Math.sin(g) * r, o.z + Math.cos(g) * r, 1.6, 1, 2.2); }
        var x = PL.pos.x - o.x, z = PL.pos.z - o.z, d = Math.sqrt(x * x + z * z), e = Math.atan2(x, z) - g; e = Math.atan2(Math.sin(e), Math.cos(e)); A.beam = { x: o.x, z: o.z, g: g, w: s * 2 * H / T }; if (d > 9 && d < 46 && Math.abs(e) * d < 2.2 && Math.abs(e) < 1) harm();
      }; A.end = w + T + 0.3; A.hint = '대시로 숨결을 뚫거나 용에게 바짝 붙으세요';
    },
    // 엇박 충격파: 간격이 다른 고리
    pulse: function () {
      var w = 1.5 * K, n = A.tier ? 3 : 2, gap = Math.random() < 0.5 ? [0, 0.95, 2.5] : [0, 1.55, 2.5], i; A.hold = true; DR.spot('footL', b); DR.spot('footR', c); var x = (b.x + c.x) / 2, z = (b.z + c.z) / 2; DR.act('rear', w); say('inhale'); blast({ x: x, z: z, r: 7, red: 1, a: 0, b: w, dmg: 0 });
      for (i = 0; i < n; i++) (function (t, last) { at(t, function () { DR.act('stomp', 0.6); say('land'); ground(a.set(x, 0, z), 0.3); WD.ring(a, 52, 2.6, 52 / 21, 0.9, [1, 0.72, 0.66], true); WD.puff(a, { n: 20, v: 14, s: 1.8, grow: 5, d: 1.2, a: 0.4, flat: 1, jit: 4 }); X.jolt(a, 0.8); if (!last) X.later(0.62, function () { if (A && A.id === 'pulse') DR.act('rear', 0.3); }); }); wave({ x: x, z: z, b: t, v: 21, l: 52 }); })(w + gap[i], i === n - 1);
      A.end = w + gap[n - 1] + 2.5; A.hint = '고리가 닿는 순간마다 뛰어넘으세요';
    },
    // 안팎 뒤집기: 바깥이 먼저, 이어서 안쪽이 터진다
    flip: function () {
      var w = 1.8 * K, g = Math.max(1.25 * K, 1.1), d = dist() || 1, k = Math.min(9, d * 0.4) / d, x = PL.pos.x + (D.pos.x - PL.pos.x) * k, z = PL.pos.z + (D.pos.z - PL.pos.z) * k, R = 10.5; DR.act('call', w); say('inhale');
      blast({ x: x, z: z, r: 80, i: R, red: 1, a: 0, b: w, fx: function () { say('icebreak'); X.jolt(null, 0.8); for (var i = 0; i < 10; i++) { var t = i / 10 * TAU; WD.spikes(x + Math.cos(t) * 15, z + Math.sin(t) * 15, 4, 3, 4.5); } ground(a.set(x, 0, z), 0.3); WD.ring(a, 40, 4, 0.9, 0.8, [1, 0.7, 0.62]); } });
      blast({ x: x, z: z, r: R, red: 1, a: w, b: w + g, fx: function (o) { o.n = 22; o.h = 5; burstAt(o); say('land'); X.jolt(a, 0.9); } }); A.end = w + g + 0.6; A.hint = '원 안으로 들어갔다가, 터지면 바로 빠져나오세요';
    },
    // 속임 돌진: 한 번 멈칫한 뒤, 움직인 쪽으로 다시 겨눈다
    feint: function () {
      var w = 1.15 * K, w2 = 0.55 + 0.5 * K, L = aimLine(D.pos.x, D.pos.z, 60, 5); A.hold = true; DR.act('rear', w * 0.9); say('inhale'); blast(mix(L, { red: 1, a: 0, b: w, dmg: 0, fx: function () { DR.act('bite', 0.4); say('flap'); X.jolt(D.pos, 0.4); } }));
      at(w + 0.12, function () { D.spin = 3; var N = aimLine(D.pos.x, D.pos.z, 60, 5), l = dist(); say('warn'); blast(mix(N, { red: 1, a: A.t, b: A.t + w2, fx: function (o) { A.hold = false; A.fly = true; D.goal = { x: o.x + o.dx * (l + 12), z: o.z + o.dz * (l + 12) }; D.speed = 42; D.base = 'run'; rushFx(o); say('roar'); } })); });
      A.end = w + 0.12 + w2 + 1.1; A.hint = '먼저 움직이지 말고, 다시 겨눌 때 피하세요';
    },
    // 멈춘 얼음창: 공중에 뜬 창이 차례로 날아온다
    lance: function () {
      var n = 6 + (A.tier > 1 ? 2 : 0), lead = 0.62 * Math.max(K, 0.85), t0 = 1.15, i, L = [], y = Math.atan2(D.pos.x - PL.pos.x, D.pos.z - PL.pos.z); DR.act('call', 1.4); say('ice'); A.order = 0;
      for (i = 0; i < n; i++) { var g = y + (i / (n - 1) - 0.5) * 2.6, x = PL.pos.x + Math.sin(g) * 17, z = PL.pos.z + Math.cos(g) * 17; L.push(item({ x: x, y: WD.height(x, z) + 7 + (i % 3) * 1.4, z: z, h: 0, w: 0.34, dir: new T3.Vector3(0, -1, 0) })); }
      var order = L.map(function (_, i) { return i; }).sort(function () { return Math.random() - 0.5; });
      A.tick = function (dt) { L.forEach(function (o) { if (o.gone) return; o.h = o.v ? 3.4 : Math.min(3.4, o.h + dt * 4); if (o.v) { o.x += o.v.x * dt; o.y += o.v.y * dt; o.z += o.v.z * dt; if (o.y < WD.height(o.x, o.z)) { o.gone = 1; shatter(o); o.h = 0; WD.spikes(o.x, o.z, 1.4, 4, 2.4); say('icebreak'); } } else if (!o.lock) { a.copy(PL.eye).sub(b.set(o.x, o.y, o.z)).normalize(); o.dir.lerp(a, Math.min(1, dt * 5)).normalize(); } }); show(); };
      order.forEach(function (k, i) { at(t0 + i * lead, function () { var o = L[k]; o.lock = 1; o.dir.copy(PL.eye).sub(b.set(o.x, o.y, o.z)).normalize(); var Z = aimLine(o.x, o.z, 20, 1.25), d = Math.sqrt((PL.pos.x - o.x) * (PL.pos.x - o.x) + (PL.pos.z - o.z) * (PL.pos.z - o.z)); Z.l = d + 5; blast(mix(Z, { red: 1, a: A.t, b: A.t + lead, fx: function () { o.v = o.dir.clone().multiplyScalar(95); say('lance'); } })); }); });
      A.end = t0 + n * lead + 0.5; A.hint = '붉은 줄이 그어지면 옆으로 비키세요';
    },
    // 얼음 감옥: 둘러싸고 좁혀 온다. 빛나는 기둥을 벤다
    cage: function () {
      var T = 4.6 * Math.max(K, 0.8), n = 15, i, x = PL.pos.x, z = PL.pos.z, key = Math.floor(Math.random() * n), P = []; DR.act('call', 1.5); say('ice'); f.ice.until = f.clock + T; A.hold = true;
      for (i = 0; i < n; i++) P.push(item({ g: i / n * TAU, h: 0, w: 1.15, r: 1.15, x: 999, y: 0, z: 999 })); A.markAt = new T3.Vector3();
      A.tick = function () { var R = 6.4 - 3.2 * ss(0.9, T, A.t); P.forEach(function (o, i) { o.x = x + Math.cos(o.g) * R; o.z = z + Math.sin(o.g) * R; o.y = WD.height(o.x, o.z) - 0.4; o.h = (i === key ? 5.4 : 4.4) * ss(0, 0.45, A.t); if (Math.random() < 0.02) WD.puff(a.set(o.x, o.y + 0.5, o.z), { n: 2, v: 2, s: 0.6, grow: 2, d: 0.7, a: 0.3 }); }); var o = P[key]; A.markAt.set(o.x, o.y + 2.3, o.z); show(); };
      blast({ x: x, z: z, r: 7.5, a: T * 0.55, b: T, sure: 1, red: 1, fx: function (o) { P.forEach(shatter); clear(); o.n = 16; o.h = 4; burstAt(o); } }); A.broke = function () { P.forEach(shatter); }; A.end = T + 0.6; A.hint = '빛나는 기둥을 찾아 베고 나오세요';
    },
    // 거울 용: 같은 몸짓을 하는 분신 셋. 진짜만 눈이 금색이다
    clone: function () {
      var T = 7.4 * Math.max(K, 0.85), l = Math.sqrt(PL.pos.x * PL.pos.x + PL.pos.z * PL.pos.z), k = l > 12 ? 12 / l : 1, x = PL.pos.x * k, z = PL.pos.z * k; A.hold = true; f.ice.until = f.clock + T; DR.act('roar', 0.8); say('roar'); a.copy(D.pos); WD.flash(ground(a, 2), 2.5); WD.puff(a, { n: 60, v: 26, s: 3, grow: 9, d: 1.8, a: 0.6, jit: 9 }); X.white(1);
      at(0.45, function () { var g = Math.random() * TAU; DR.warp(x + Math.sin(g) * 30, z + Math.cos(g) * 30, Math.atan2(-Math.sin(g), -Math.cos(g))); A.mir = DR.mirrors({ x: x, z: z }); A.real = true; });
      A.look = null; blast({ x: x, z: z, r: 15, red: 1, a: T - 2.1, b: T, fx: function (o) { DR.mirrors(null); A.mir = null; A.real = false; DR.act('breath', 1.1); say('breath'); o.n = 24; o.h = 5; burstAt(o); } }); A.end = T + 0.8; A.hint = '눈이 금색인 진짜를 베세요';
    },
    // 눈보라 암전: 앞이 보이지 않는 동안 세 번 덮친다. 눈빛과 소리로 방향을 안다
    veil: function () {
      var w = 1.35 * Math.max(K, 0.85), i; WD.veil(1); say('roar'); DR.act('roar', 1.2); A.hold = true;
      for (i = 0; i < 3; i++) (function (t) {
        at(t, function () { A.hold = true; D.goal = null; D.spin = 3; var L = aimLine(D.pos.x, D.pos.z, 60, 5), l = dist(); A.eyes = 1; pan(); say('roar'); DR.act('rear', w); blast(mix(L, { red: 1, a: A.t, b: A.t + w, fx: function (o) { A.hold = false; A.fly = true; D.goal = { x: o.x + o.dx * (l + 15), z: o.z + o.dz * (l + 15) }; D.speed = 40; D.base = D.air ? 'glide' : 'run'; rushFx(o); } })); });
      })(1.5 + i * (w + 1.15)); A.off = function () { WD.veil(0); }; A.end = 1.5 + 3 * (w + 1.15); A.hint = '금빛 눈과 소리가 나는 쪽을 살피세요';
    },
    // 절대영도: 전장이 통째로 얼어붙는다. 솟아난 기둥 뒤만 안전하다
    zero: function () {
      var T = 5.4 * Math.max(K, 0.8), i, S = [], P = [], y = Math.atan2(PL.pos.x - D.pos.x, PL.pos.z - D.pos.z), ox = D.pos.x, oz = D.pos.z, s = Math.random() * TAU; A.hold = true; f.ice.until = f.clock + T; DR.act('curl', T); WD.lift(1); say('heal'); A.off = function () { WD.lift(0); };
      for (i = 0; i < 3; i++) { var g = s + i * 2.09, r = 9 + i * 2.5, p = free(PL.pos.x + Math.sin(g) * r, PL.pos.z + Math.cos(g) * r, 2.6), l = Math.sqrt((p.x - ox) * (p.x - ox) + (p.z - oz) * (p.z - oz)) || 1, sx = p.x + (p.x - ox) / l * 3.9, sz = p.z + (p.z - oz) / l * 3.9; S.push({ x: sx, z: sz, r: 2.7 }); P.push(item({ x: p.x, z: p.z, y: WD.height(p.x, p.z) - 0.6, h: 0, w: 2.0, r: 1.8 })); }
      at(0.35, function () { say('icebreak'); P.forEach(function (o) { WD.chunks(a.set(o.x, o.y + 1, o.z), 8, 7, 0.4, 0.5); }); }); A.tick = function () { P.forEach(function (o) { o.h = 9 * ss(0.35, 0.8, A.t); }); show(); };
      blast({ x: ox, z: oz, r: 150, red: 1, safe: S, sure: 1, a: 0.3, b: T, fx: function () { DR.act('roar', 1.6); say('roar'); say('phase'); WD.lift(0); DR.spot('heart', a); WD.flash(a, 4); ground(a.set(ox, 0, oz), 0.4); WD.ring(a, 95, 9, 1.5, 1.4, [0.9, 0.96, 1]); WD.ring(a, 95, 4, 1.1, 1.2, [0.9, 0.96, 1]); X.white(0.8); X.jolt(null, 1.6); } });
      at(T + 0.7, function () { P.forEach(shatter); clear(); A.tick = null; }); A.end = T + 1; A.hint = '얼음 기둥 뒤 초록 자리에 숨으세요';
    }
  };
  function eyeTo(g, o) { return new T3.Vector3(o.x + Math.sin(g) * 30, PL.eye.y, o.z + Math.cos(g) * 30); }
  function pan() { if (!AU || !AU.from) return; var x = D.pos.x - PL.pos.x, z = D.pos.z - PL.pos.z, l = Math.sqrt(x * x + z * z) || 1; AU.from((x * Math.cos(PL.yaw) - z * Math.sin(PL.yaw)) / l); }

  // ---------------------------------------------------------------- 바깥에서 부르는 것
  api.begin = function (fight, tools) { f = fight; X = tools; props(); api.stop(); px = PL.pos.x; pz = PL.pos.z; };
  api.on = function () { return !!A; }; api.id = function () { return A ? A.id : ''; }; api.hold = function () { return !!A && A.hold; }; api.flying = function () { return !!A && !!A.fly; };
  api.hint = function () { return A ? A.hint : ''; }; api.look = function () { return A && A.look; }; api.mark = function (out) { return !A || !f.ice || !f.ice.cut ? null : A.markAt ? out.copy(A.markAt) : DR.spot(A.mark, out); };
  api.start = function (id) { api.stop(); K = f.warnMul(); A = { id: id, t: 0, ev: [], bl: [], end: 3, hit: 0, dmg: window.NV.RULES.moves[id].dmg, mark: 'mouth', hint: '', hold: false, tier: window.NV.RULES.tiers.indexOf(f.tier), sec: null, look: null }; f.ice.cut = f.ice.cut && id === (f.ice.move) && !!window.NV.RULES.moves[id].cut; D.goal = null; M[id](); if (id !== 'cage' && id !== 'clone' && id !== 'zero') f.ice.until = f.clock + Math.max.apply(null, A.bl.length ? A.bl.map(function (o) { return o.b; }) : [A.end]); if (A.hold) D.spin = 0; };
  api.stop = function () { var o = A; A = null; if (o && o.off) o.off(); if (o && o.fly) D.goal = null; if (o && o.mir) DR.mirrors(null); D.spin = 1; if (X) X.stream(null); WD.marks(null); clear(); };
  // 끊겼다 (베어서 끊기 · 페이즈가 끝남)
  api.cancel = function () { if (!A) return; if (A.broke) A.broke(); else { DR.spot(A.mark, a); WD.chunks(a, 24, 9, 0.35, 0.4); WD.puff(a, { n: 16, v: 9, s: 0.9, grow: 3, d: 0.8, a: 0.6 }); WD.flash(a, 1.4); } if (A.id !== 'slam' && A.id !== 'dive') DR.act('', 0); api.stop(); };
  // 거울 용: 진짜를 베었는가. 분신을 베면 부서지고 한기가 튄다
  api.mirrors = function () { return A && A.mir ? A.mir : null; };
  api.struck = function (n) {
    if (!A || A.id !== 'clone' || !A.real) return; if (n < 0) { A.real = false; A.won = true; var l = A.mir || []; l.forEach(function (o, i) { if (!o.gone) puffMirror(i); }); DR.mirrors(null); A.mir = null; A.bl = []; say('icebreak'); X.white(0.4); A.end = A.t; return; }
    puffMirror(n); A.mir[n].gone = true; DR.unmirror(n); say('icebreak'); harm(10, true);
  };
  function puffMirror(i) { var o = A.mir[i]; DR.spot('neck', a).applyMatrix4(o.m); WD.chunks(a, 20, 10, 0.4, 0.3); WD.puff(a, { n: 24, v: 12, s: 2, grow: 6, d: 1.4, a: 0.5, jit: 5 }); }
  api.danger = function () { return !!A && A.bl.some(function (o) { return !o.wave && A.t >= o.a && inside(o); }); };
  api.info = function () { return A; };                    // 확인용
  api.update = function (dt) {
    vx += ((PL.pos.x - px) / dt - vx) * Math.min(1, dt * 8); vz += ((PL.pos.z - pz) / dt - vz) * Math.min(1, dt * 8); px = PL.pos.x; pz = PL.pos.z; if (!A) return;
    var me = A, i, o, m = { discs: [], line: null, sec: null, safe: null }; A.t += dt;
    for (i = 0; i < A.ev.length; i++) { o = A.ev[i]; if (!o.done && A.t >= o.t) { o.done = 1; o.f(); if (A !== me) return; } }
    if (A.tick) A.tick(dt); if (A !== me || f.over) return;
    for (i = 0; i < A.bl.length; i++) {
      o = A.bl[i]; if (o.done) continue;
      if (o.wave) { if (A.t < o.b) continue; var R = (A.t - o.b) * o.v; if (R > o.l) { o.done = 1; continue; } m.discs.push({ x: o.x, z: o.z, r: R + 0.9, i: Math.max(0, R - 0.9), p: 1, c: 1 }); var x = PL.pos.x - o.x, z = PL.pos.z - o.z; if (Math.abs(Math.sqrt(x * x + z * z) - R) < 0.9 && !PL.airborne()) harm(o.dmg); if (A !== me || f.over) return; continue; }
      if (A.t >= o.b) { o.done = 1; resolve(o); if (A !== me || f.over) return; continue; } if (A.t < o.a) continue; var p = clamp((A.t - o.a) / (o.b - o.a)), red = o.red ? 1 : 0;
      if (o.line) m.line = { x: o.x, z: o.z, dx: o.dx, dz: o.dz, l: o.l, w: o.w, p: p, c: red }; else m.discs.push({ x: o.x, z: o.z, r: o.r, i: o.i, p: p, c: red }); if (o.safe) m.safe = o.safe;
    }
    m.sec = A.sec; WD.marks(m);
    if (A.eyes && glow) ['eyeL', 'eyeR'].forEach(function (n, k) { DR.spot(n, glow[k].position); glow[k].visible = true; });
    if (A.t >= A.end) { var ok = A.hit === 0; api.stop(); if (me.id === 'clone') f.endAttack(ok, !!me.won); else f.endAttack(ok); }
  };
})();
