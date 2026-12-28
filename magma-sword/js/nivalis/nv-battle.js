/* nv-battle.js — 1인칭 3D 전투의 연출가. 규칙(nv-rules.js)이 정한 페이즈 · 약점 · 얼음 공격을 용의 이동과 공격, 카메라로 옮긴다.
 *   NVBattle.begin(f) · update(f, dt, look, heal) · onEvent(e, f) · busy() 규칙을 멈출 연출 중인지 · skip()
 *   aim() 십자선이 가리키는 것('ice' | 'weak' | 'body' | null). 규칙이 검이 닿는 순간 부른다. 공격의 동작과 판정은 nv-attacks.js 에 있다.
 *   HP · 피해 · 시간은 여기서 바꾸지 않는다. */
(function () {
  'use strict';
  var T3 = window.THREE, WD = window.NVWorld, DR = window.NVDragon, PL = window.NVPlayer, AU = window.NVAudio, AT = window.NVAttacks, api = window.NVBattle = { ready: false };
  if (!T3 || !WD || !DR || !PL || !AT) return;
  var D = DR.body, V = function (x, y, z) { return new T3.Vector3(x || 0, y || 0, z || 0); }, a = V(), b = V(), c = V(), eyeP = V(), lookP = V(), time = 0, shake = 0, cine = null, back = 1, brk = null, weak = null, next = 0, state = '', st = 0, ang = 0, breathT = 0, breathD = 1, bFrom = V(), bTo = V(), bDir = V(), queue = [], step = 0, last = -1, tour = 0, over = 0, act = 0;
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ss(p, q, x) { x = clamp((x - p) / (q - p)); return x * x * (3 - 2 * x); }
  function rnd(p, q) { return p + Math.random() * (q - p); }
  function say(n) { if (AU) AU.play(n); }
  function later(t, f) { queue.push({ t: t, f: f }); }
  function far() { var x = PL.pos.x - D.pos.x, z = PL.pos.z - D.pos.z; return Math.sqrt(x * x + z * z); }
  function ground(p, y) { p.y = WD.height(p.x, p.z) + (y || 0); return p; }
  function jolt(p, k) { var d = p ? p.distanceTo(PL.pos) : 0; shake = Math.max(shake, k * (1 - 0.7 * clamp(d / 70))); }

  // ---------------------------------------------------------------- 카메라 연출. 끝나면 플레이어의 눈으로 부드럽게 돌아온다
  function film(d, f, hold) { cine = { t: 0, d: d, f: f, hold: !!hold }; back = 0; }
  function orbit(off, dist, high, toward) {                // 용을 중심으로 한 자리
    var y = D.yaw + off; dist *= 1.38; c.set(D.pos.x + Math.sin(y) * dist, 0, D.pos.z + Math.cos(y) * dist); WD.collide(c, 1.5); eyeP.set(c.x, Math.max(WD.height(c.x, c.z) + 1.2, high), c.z); DR.spot(toward || 'neck', lookP);
  }
  api.busy = function () { return !!(cine && cine.hold); }; api.filming = function () { return !!cine; };
  api.skip = function () { if (cine && cine.hold && cine.t > 0.4) { cine = null; back = 0.6; return true; } return false; };
  function camera(dt) {
    var cam = WD.cam, fov = 58; PL.view(cam);
    if (cine) { cine.t += dt; if (cine.t >= cine.d) cine = null; else { cine.f(cine.t, cine.t / cine.d); b.copy(cam.position); a.copy(PL.dir).multiplyScalar(20).add(b); var k = cine.hold ? 1 - ss(cine.d - 1.1, cine.d, cine.t) : ss(0, 0.45, cine.t) * (1 - ss(cine.d - 0.7, cine.d, cine.t)); if (WD.calm) k = 0; cam.position.lerpVectors(b, eyeP, k); cam.position.y = Math.max(cam.position.y, WD.height(cam.position.x, cam.position.z) + 1); a.lerp(lookP, k); cam.lookAt(a); fov = 58 - 10 * k; back = 1 - k; } }
    if (!cine) back = Math.min(1, back + dt * 3);
    if (PL.running && !cine) fov = 63; var tall = cam.aspect < 1; if (tall) fov += 12; cam.fov += (fov - cam.fov) * Math.min(1, dt * 5); cam.updateProjectionMatrix();
    WD.film(cine ? cine.hold ? 1 - ss(cine.d - 1.1, cine.d, cine.t) : ss(0, 0.45, cine.t) * (1 - ss(cine.d - 0.7, cine.d, cine.t)) : 0, cine ? cam.position.distanceTo(DR.spot('neck', b)) : 30);      // 연출 중에는 용에게 초점을 맞춘다
    if (shake > 0.85) WD.punch(shake * 0.45);
    shake *= Math.pow(0.02, dt); if (shake > 0.004 && !WD.calm) { cam.position.x += (Math.random() - 0.5) * shake * 0.14; cam.position.y += (Math.random() - 0.5) * shake * 0.14; cam.rotation.z += (Math.random() - 0.5) * shake * 0.012; }
    cam.updateMatrixWorld(true);
  }

  // ---------------------------------------------------------------- 용의 이동
  function to(n) { state = n; st = 0; }
  function stand() { return last <= 1 ? 'wake' : last === 2 ? 'fury' : 'queen'; }
  function spotNear(min, max) {                            // 플레이어 둘레의 빈 자리. 몸길이만큼 안쪽을 고른다
    for (var i = 0; i < 12; i++) { var t = Math.random() * 6.283, r = rnd(min, max), x = PL.pos.x + Math.cos(t) * r, z = PL.pos.z + Math.sin(t) * r; if (x * x + z * z < 38 * 38 && Math.abs(x - D.pos.x) + Math.abs(z - D.pos.z) > 12) return { x: x, z: z }; } return { x: -PL.pos.x * 0.4, z: -PL.pos.z * 0.4 };
  }
  function rise(high, base) { D.air = true; D.high = high; D.base = base; D.speed = 18; DR.spot('hip', a); ground(a, 0.3); WD.ring(a, 30, 2.5, 1.2, 0.5); WD.puff(a, { n: 26, v: 15, s: 2, grow: 6, d: 1.6, a: 0.4, flat: 1, jit: 5 }); say('flap'); jolt(a, 0.5); }
  function landed(big) {
    D.air = false; D.high = D.alt = 0; D.goal = null; D.base = stand(); a.copy(D.pos); ground(a, 0.2); WD.ring(a, big ? 34 : 24, 3, 1.1, 0.8); WD.puff(a, { n: 34, v: 17, s: 2.2, grow: 7, d: 1.8, a: 0.45, flat: 1, jit: 6 }); WD.chunks(a, 26, 13, 0.55, 0.5); say('land'); jolt(a, big ? 1.4 : 1); to('ground'); next = rnd(2.5, 4);
  }
  function leap(p, high) { to('crouch'); D.goal = null; D.base = 'crouch'; tour = 0; leapTo = p; leapH = high || 10; }
  var leapTo = null, leapH = 10;
  var stunned = false;
  function fly(dt) {                                       // 웅크림 → 도약 → 내려앉기
    st += dt;
    if (state === 'crouch') { if (st > 0.55) { to('leap'); rise(leapH, 'leap'); D.goal = leapTo; D.speed = 24; } return true; }
    if (state === 'leap') { var dx = leapTo.x - D.pos.x, dz = leapTo.z - D.pos.z, d = Math.sqrt(dx * dx + dz * dz); if (st > 0.9) D.base = d > 16 ? 'fly' : 'flare'; D.goal = leapTo; if (d < 13 && st > 1.1) { D.high = -1; D.speed = 13; } if ((D.high < 0 && D.alt < 0.5) || st > 7) landed(AT.id() === 'slam'); return true; }
    return false;
  }
  function brain(f, dt) {
    var ph = f.phase, busy = AT.on() || breathT > 0; next -= dt;
    if (f.stun > 0) { D.goal = null; if (D.air) { D.high = 0; D.base = 'flare'; if (D.alt < 0.6) landed(true); } else D.base = 'stir'; stunned = true; return; } if (stunned) { stunned = false; if (ph) { DR.act('roar', 1); say('roar'); } next = 1; }
    if (AT.flying()) return; if (AT.hold()) { D.goal = null; if (D.air) D.base = 'zero'; else if (ph) D.base = stand(); return; }
    if (ph === 0) { D.base = f.hp / f.max < 0.955 ? 'stir' : 'sleep'; return; }
    if (fly(dt)) return;
    if (ph === 1 || ph === 2 || (ph === 4 && state === 'ground')) {
      var run = ph !== 1; if (busy) { D.goal = null; D.base = stand(); return; }
      if (D.goal) { D.base = DR.pace > (run ? 5 : 1.5) ? (run ? 'run' : 'stalk') : stand(); var x = D.goal.x - D.pos.x, z = D.goal.z - D.pos.z; if (x * x + z * z < 9 || next < -7) { D.goal = null; next = rnd(1.8, 3.6); } }
      else if (next <= 0) {
        step++; if (ph === 4 && step % 3 === 0) { to('tour'); tour = 0; rise(14, 'leap'); return; }
        if (ph === 2 && step % 2 === 0) { leap(spotNear(26, 36)); return; }
        D.goal = spotNear(ph === 1 ? 28 : 24, ph === 1 ? 38 : 34); D.speed = run ? 12.5 : 5; next = 0;
      } else if (!DR.acting() && far() < 17 && Math.random() < dt * 0.4) DR.act('bite', 0.55);
      return;
    }
    if (ph === 3) {                                        // 공중에 떠서 플레이어 둘레를 천천히 돈다
      if (!D.air) rise(1.5, 'zero'); D.base = 'zero'; D.goal = null; D.high = 1.5 + Math.sin(time * 0.35) * 1.5; ang += dt * 0.13; a.set(PL.pos.x * 0.6 + Math.cos(ang) * 40, 0, PL.pos.z * 0.6 + Math.sin(ang) * 40).sub(D.pos).setY(0); var l = a.length(), sp = Math.min(6.5, l * 0.5); if (l > 0.5) { a.multiplyScalar(sp / l * dt); D.pos.x += a.x; D.pos.z += a.z; } return;
    }
    // 5페이즈: 전장을 크게 돌며 날다가 내려앉는다
    if (state !== 'tour') { to('tour'); tour = 0; if (!D.air) rise(14, 'leap'); }
    tour += dt; var t = Math.atan2(D.pos.z, D.pos.x) + 0.62; D.goal = { x: Math.cos(t) * 46, z: Math.sin(t) * 46 }; D.speed = 25; D.high = 13 + 4 * Math.sin(tour * 0.7); D.base = tour < 1 ? 'leap' : Math.sin(tour * 0.9) > 0.35 ? 'glide' : 'fly'; if (tour > 11 && !busy) { to('leap'); leapTo = spotNear(28, 36); st = 1; }
  }

  // ---------------------------------------------------------------- 공격. 동작과 판정은 nv-attacks.js, 여기서는 지금 할 수 있는 공격으로 바꿔 넘긴다
  var breathL = null, sky = 0, whiteK = 0, stream = null;
  var tools = { jolt: jolt, later: later, breathe: function (L) { breathD = breathT = 1.25; breathL = L; }, stream: function (p, q, k) { if (!p) { if (stream) WD.breath(a, b, 0); stream = null; return; } stream = 1; WD.breath(p, q, k); }, white: function (k) { whiteK = k; }, land: function (p) { leapTo = p; } };
  function cast(f) {
    if (!f.ice) return;                                    // 공격을 고른 바로 그 순간에 페이즈가 끝났다
    var id = f.ice.move, big = window.NV.RULES.moves[id].big; if (!big) { if (state === 'leap' || state === 'crouch') id = 'slam'; else if (D.air && f.phase === 4) id = ['dive', 'storm', 'lance', 'chase'][sky++ % (f.tier.chain > 1 ? 4 : 2)]; }
    f.ice.move = id; breathT = 0; AT.start(id);
  }
  function cancel() { AT.cancel(); }
  api.white = function () { return whiteK; };              // 화면을 덮는 눈빛 (nv-stage.js 가 그린다)
  api.hint = function () { return AT.hint(); }; api.danger = function () { return AT.danger(); };

  // ---------------------------------------------------------------- 조준
  api.point = V();
  function off(p, r, slack, e, u) { a.copy(p).sub(e || PL.eye); var d = a.length(); return Math.acos(Math.max(-1, Math.min(1, a.dot(u || PL.dir) / d))) - Math.atan(r / d) - slack; }
  function ray() {                                         // 시선에 가장 먼저 닿는 몸의 지점
    var h = DR.hits(), best = null, bd = 1e9, sl = PL.touch ? 0.055 : 0.02; h.forEach(function (o) { var d = o.p.distanceTo(PL.eye); if (d - o.r < bd && off(o.p, o.r, sl) < 0) { best = o; bd = d - o.r; } });
    if (!best) return null; a.copy(best.p).sub(PL.eye); var t = Math.max(1, a.dot(PL.dir)); api.point.copy(PL.eye).addScaledVector(PL.dir, t); var m = api.point.distanceTo(best.p); if (m > best.r * 0.8) api.point.lerp(best.p, 1 - best.r * 0.8 / m); api.point.addScaledVector(PL.dir, -Math.min(best.r * 0.6, t * 0.4)); return best;
  }
  var e2 = V(), u2 = V(), m2 = new T3.Matrix4();
  function mirror() {                                      // 분신이 진짜보다 앞에서 맞는가. 시선을 거꾸로 돌려 진짜 몸에 대어 본다. 돌려주는 것: 분신 번호 또는 -1(진짜) · null(빗나감)
    var l = AT.mirrors(), h = DR.hits(), best = null, bd = 1e9; if (!l) return null; [{ gone: false }].concat(l).forEach(function (o, i) { if (o.gone) return; e2.copy(PL.eye); u2.copy(PL.dir); if (i) { m2.copy(o.m).invert(); e2.applyMatrix4(m2); u2.transformDirection(m2); } h.forEach(function (q) { var d = q.p.distanceTo(e2) - q.r; if (d < bd && off(q.p, q.r, PL.touch ? 0.055 : 0.02, e2, u2) < 0) { bd = d; best = i - 1; } }); }); return best;
  }
  api.weakSpot = function (f, out) { return weak ? DR.spot(weak, out) : null; };
  api.iceSpot = function (f, out) { return AT.mark(out); };
  api.aim = function () {
    var f = fight, sl = PL.touch ? 0.075 : 0.04, mk = AT.mark(c), i = mk ? off(c, 1.5, sl) : 9, w = f.weak && weak ? off(DR.spot(weak, b), 1.5, sl) : 9;
    if (AT.mirrors()) { var n = mirror(); if (n === null) return null; if (n >= 0) { AT.struck(n); return null; } ray(); AT.struck(-1); return 'body'; }
    if (i < 0 && i <= w) { api.point.copy(AT.mark(c)); return 'ice'; } if (w < 0) { api.point.copy(DR.spot(weak, b)); return 'weak'; } return ray() ? 'body' : null;
  };
  api.onTarget = function () { return AT.mirrors() ? mirror() !== null : !!ray(); };
  function pickWeak() {                                    // 지금 보이는 곳 가운데 하나를 고른다
    var list = ['heart', 'brow', 'throat', 'wingL', 'mouth', 'neck', 'wingR', 'back', 'tail'].sort(function () { return Math.random() - 0.5; }), h = DR.hits(), eye = PL.eye, pick = null;
    list.some(function (n) { DR.spot(n, b); var d = b.distanceTo(eye); if (b.y < WD.height(b.x, b.z) + 0.6) return false; a.copy(b).sub(eye).divideScalar(d); var clear = h.every(function (o) { c.copy(o.p).sub(eye); var t = c.dot(a); if (t > d - o.r * 1.3 || t < 0) return true; return c.addScaledVector(a, -t).length() > o.r * 0.8; }); if (clear) pick = n; return clear; }); weak = pick || 'heart';
  }

  // ---------------------------------------------------------------- 규칙이 알려 온 일
  var fight = null;
  api.begin = function (f) {
    fight = f; f.aim = api.aim; f.looking = api.onTarget; DR.reset(); PL.reset(); AT.begin(f, tools); weak = null; whiteK = 0; stunned = false; WD.veil(0, true); breathT = 0; queue = []; last = 0; over = 0; act = 0; step = 0; ang = 1.2; D.spin = 1; to('ground'); next = 3; WD.breath(a, b, 0); WD.mood(0, true); WD.lift(0);
    // 등장: 눈에 덮인 산등성이로 보이던 것이 숨을 쉰다
    var p0 = V(25, 2.4, -4), p1 = V(9, 1.7, 9); if (!WD.calm) film(5.2, function (t, k) { eyeP.lerpVectors(p0, p1, ss(0, 0.85, k)); ground(eyeP, 1.5 + 1.2 * k); DR.spot('head', lookP); lookP.y += 1.2 + 2.2 * (1 - k); }, true);
  };
  api.leave = function () { fight = null; AT.stop(); WD.veil(0, true); cine = null; queue = []; weak = null; breathT = 0; WD.breath(a, b, 0); DR.reset(); PL.reset(); WD.mood(0); WD.lift(0); to('ground'); last = 0; };
  function change(e) {                                     // 페이즈가 끝났다: 전환 연출
    cancel(); breathT = 0; WD.breath(a, b, 0); queue = []; weak = null; D.goal = null; var n = last = e.from + 1; DR.spot('heart', a); WD.chunks(a, 44, 16, 0.32, 0.3); WD.puff(a, { n: 40, v: 18, s: 1.6, grow: 6, d: 1.6, a: 0.5 }); WD.flash(a, 2);
    if (n === 1) { D.base = 'stir'; WD.mood(1); later(0.35, function () { D.base = 'wake'; }); later(0.8, function () { DR.act('roar', 1.7); say('roar'); ground(a.copy(D.pos), 0.4); WD.ring(a, 46, 3, 1.5, 0.7); WD.puff(a, { n: 50, v: 24, s: 2.4, grow: 7, d: 1.8, a: 0.4, flat: 1, jit: 8 }); jolt(null, 0.8); }); film(2.7, function (t, k) { orbit(-0.55 + 0.35 * k, 25, 3 + 1.5 * k, 'throat'); }); }
    else if (n === 2) { if (D.air) landed(); D.base = 'fury'; WD.mood(2); later(0.4, function () { DR.act('roar', 1.7); say('roar'); jolt(null, 0.8); }); for (var i = 0; i < 5; i++) later(0.3 + i * 0.22, function () { DR.spot(['neck', 'heart', 'back', 'wingL', 'wingR'][Math.random() * 5 | 0], a); WD.chunks(a, 12, 12, 0.3, 0.3); }); film(2.7, function (t, k) { orbit(0.75 - 0.4 * k, 22 + 4 * k, 2.4, 'neck'); }); }
    else if (n === 3) {                                    // 부서진 얼음이 다시 자라난다
      if (D.air) landed(); D.base = 'fury'; DR.act('curl', 4.4); WD.lift(1); later(1.7, function () { say('ice'); }); later(3.0, function () { WD.mood(3); });
      later(4.55, function () { WD.lift(0); DR.act('roar', 1.6); say('roar'); D.base = 'leap'; rise(9, 'leap'); DR.spot('heart', a); WD.flash(a, 3); WD.chunks(a, 60, 22, 0.35, 0.3); WD.ring(ground(a, 0.4), 60, 5, 1.8, 1.1, [0.9, 0.96, 1]); jolt(null, 1.2); }); later(5.7, function () { D.base = 'zero'; });
      film(6.1, function (t, k) { orbit(-0.9 + 0.95 * k, t < 4.5 ? 21 - 3 * k : 21 + (t - 4.5) * 7, 2.2 + 3 * k, t < 4.5 ? 'heart' : 'throat'); });
    } else { D.base = 'leap'; D.high = 17; WD.mood(4); later(0.7, function () { DR.act('roar', 1.8); say('roar'); DR.spot('heart', a); WD.flash(a, 3); WD.ring(a, 40, 4, 1.4, 1, [0.4, 1, 0.9]); jolt(null, 0.8); }); film(3.2, function (t, k) { orbit(0.6 - 0.8 * k, 32, 3, 'heart'); }); }
  }
  api.onEvent = function (e, f) {
    var hue = PL.hue(f.frostblade), t = e.type;
    if (t === 'swing') {
      PL.swing(e.kind); say(e.kind === 'burst' ? 'phaseup' : 'swing'); var big = e.kind === 'burst', roll = big ? 0.5 : e.kind === 'crit' ? Math.PI / 2 : (rollS = -rollS) * 0.55;
      later(big ? 0.28 : 0.09, function () { var hit = ray(); a.copy(PL.eye).addScaledVector(PL.dir, 3.2); a.y -= 0.35; if (hit) c.copy(api.point); else c.copy(PL.eye).addScaledVector(PL.dir, 42); var n = big ? 3 : 1; for (var i = 0; i < n; i++) WD.wave(a, c, big ? 5 : e.kind === 'crit' ? 2.1 : 1.3, roll + i * 0.75, hit ? Math.max(0.1, Math.min(0.24, a.distanceTo(c) / 220)) : 0.5, new T3.Color(hue).convertSRGBToLinear()); });
    } else if (t === 'hit') {
      var k = e.kind === 'burst' ? 3 : e.kind === 'weak' ? 1.7 : e.kind === 'crit' ? 1.3 : 0.7, col = new T3.Color(hue).convertSRGBToLinear(); e.point = api.point.clone(); e.pos = WD.screen(e.point, {}); if (!e.pos.front) e.pos = null;
      WD.sparks(e.point, { n: 9 + 20 * k, v: 11 + 7 * k, up: 2, c: [col.r + 0.08, col.g + 0.08, col.b + 0.08], d: 0.55 + 0.15 * k }); WD.light(e.point, hue, 7 + 7 * k, 18 + 6 * k, 0.24 + 0.08 * k); if (e.kind !== 'normal') WD.blow(e.point, 0.28 * k);
      WD.chunks(e.point, 5 * k + 2, 5 + 4 * k, 0.10 + 0.13 * k, 0.3); WD.puff(e.point, { n: 6 * k, v: 4 * k + 2, s: 0.35 * k + 0.2, grow: 1.4 * k, d: 0.5, a: 0.85, c: [col.r + 0.25, col.g + 0.25, col.b + 0.25] }); WD.puff(e.point, { n: 5 * k, v: 5 * k, s: 0.4, grow: 1.6, d: 0.8, a: 0.5, g: 4 }); if (e.kind !== 'normal') { WD.flash(e.point, 0.4 * k); WD.ring(e.point, 2.6 * k, 0.8 * k, 0.45, 0.8, [col.r + 0.2, col.g + 0.2, col.b + 0.2]); } if (k > 1.5) jolt(null, 0.25 * k);
    } else if (t === 'weak') pickWeak(); else if (t === 'ice') cast(f); else if (t === 'icebreak') { api.point.copy(iceP); e.pos = WD.screen(api.point, {}); cancel(); }
    else if (t === 'stun') { DR.act('land', 1.2); say('stun'); DR.spot('hip', a); ground(a, 0.3); WD.ring(a, 26, 3, 1, 0.8); WD.puff(a, { n: 34, v: 15, s: 2, grow: 6, d: 1.5, a: 0.45, flat: 1, jit: 6 }); jolt(a, 1.1); }
    else if (t === 'phase') change(e);
    else if (t === 'start') { last = e.phase; next = 1.6; D.goal = null; if (e.phase === 3) { to('hover'); ang = Math.atan2(D.pos.z, D.pos.x); } else if (e.phase === 4) { leapTo = spotNear(28, 34); to('leap'); st = 1; D.speed = 24; } else to('ground'); }
    else if (t === 'win') { cancel(); queue = []; weak = null; breathT = 0; WD.breath(a, b, 0); D.goal = null; over = 0.001; D.high = 0; D.base = D.air ? 'flare' : 'dead'; DR.act('roar', 1); say('roar'); DR.spot('heart', a); WD.flash(a, 3); WD.chunks(a, 60, 20, 0.35, 0.3); jolt(null, 1); film(7, function (t, k) { orbit(0.7 - 0.7 * k, 26 + 6 * k, 3.5 + 5 * k, t < 3 ? 'neck' : 'hip'); lookP.y += 1 + 9 * ss(0.5, 1, k); }); later(2.2, function () { WD.mood('dawn'); }); }
    else if (t === 'lose') { cancel(); queue = []; weak = null; D.goal = null; over = 0.001; D.high = 0; film(6, function (t, k) { orbit(0.9 - 0.4 * k, 27, 4, 'head'); }); }
  };
  var rollS = 1, iceP = V();

  api.update = function (f, dt, L, heal) {
    time += dt; D.face.copy(AT.look() || PL.eye); var i;
    if (dt > 0) {
      for (i = queue.length - 1; i >= 0; i--) { var q = queue[i]; q.t -= dt; if (q.t <= 0) { queue.splice(i, 1); q.f(); } }
      if (f.on && f.over) { over += dt; if (D.air && D.alt < 0.6) landed(true); if (!D.air) D.base = f.over === 'win' ? 'dead' : over > 2.4 ? 'sleep' : 'stir'; D.goal = null; }
      else if (f.on && f.trans <= 0 && !api.busy()) { brain(f, dt); AT.update(dt); var mk = AT.mark(c); if (mk) iceP.copy(c); } else if (!f.on) { D.base = 'sleep'; }
      whiteK = Math.max(0, whiteK - dt * 1.1);
      if (breathT > 0) {                                   // 얼음 숨결: 입에서 나와 땅을 훑는다
        breathT -= dt; var u = 1 - breathT / breathD; DR.spot('mouth', bFrom); bTo.set(breathL.x + breathL.dx * breathL.l * (0.25 + 0.75 * ss(0, 0.55, u)), 0, breathL.z + breathL.dz * breathL.l * (0.25 + 0.75 * ss(0, 0.55, u))); ground(bTo, 0.2); WD.breath(bFrom, bTo, ss(0, 0.12, u) * (1 - ss(0.75, 1, u))); if (Math.random() < dt * 16) WD.spikes(bTo.x, bTo.z, 2.6, 2, 2.2); if (breathT <= 0) WD.breath(bFrom, bTo, 0);
      }
      puffT -= dt; if (puffT <= 0 && f.on && !f.over) { puffT = f.phase === 0 ? 2.6 : 1.5; DR.spot('mouth', a); b.set(Math.sin(D.yaw), 0.1, Math.cos(D.yaw)); WD.puff(a, { n: 9, v: 3, dir: b, spread: 0.35, s: 0.7, grow: 3, d: 1.7, a: 0.20, up: 0.4, wind: 1 }); }
    }
    DR.update(f, dt, L, heal);
    PL.update(dt, { free: f.on && !f.over && !cine, hide: !f.on || !!f.over || !!cine, frozen: f.frozen > 0, frost: f.frostblade });
    camera(dt); WD.update(dt, a.set((PL.pos.x + D.pos.x) / 2, 0, (PL.pos.z + D.pos.z) / 2)); if (!f.on) menu(dt);
    WD.render(back > 0.25 && f.on ? PL.hand : null);
  };
  var puffT = 1, menuT = 0;
  function menu(dt) { menuT += dt; var y = 0.5 + Math.sin(menuT * 0.06) * 0.35, cam = WD.cam; cam.position.set(Math.sin(y) * 27, 0, D.pos.z + 10 + Math.cos(y) * 27); cam.position.y = WD.height(cam.position.x, cam.position.z) + 2.6; DR.spot('head', a); a.y += 3; cam.lookAt(a); WD.film(0.55, cam.position.distanceTo(a)); cam.fov = cam.aspect < 1 ? 70 : 52; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); }
  // 용의 발걸음과 날갯짓이 전장을 흔든다
  DR.onstep = function () { DR.spot(Math.random() < 0.5 ? 'footL' : 'footR', a); ground(a, 0.2); WD.puff(a, { n: 6, v: 5, s: 1, grow: 3, d: 1, a: 0.35, flat: 1 }); jolt(a, 0.35); say('stomp'); };
  DR.onflap = function () { if (D.alt > 16) { say('flap'); return; } ground(a.copy(D.pos), 0.4); WD.puff(a, { n: 16, v: 20, s: 1.6, grow: 6, d: 1.3, a: 0.28, flat: 1, jit: 9 }); say('flap'); };
  api.load = function () {                                 // 전장 → 용과 손 순서로 준비한다
    if (!WD.init()) return Promise.reject(new Error('webgl')); WD.mood(0, true); PL.reset();
    return DR.load().then(function (hand) { PL.init(hand); api.ready = true; });
  };
})();
