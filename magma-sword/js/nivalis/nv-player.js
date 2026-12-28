/* nv-player.js — 1인칭 플레이어. 이동 · 점프 · 충돌 · 시점과, 오른손에 쥔 검(지금 장착한 검 그대로)의 움직임을 맡는다.
 *   NVPlayer.init(손 모델) · equip(강화 단계, 테마) · update(dt, 상태) · swing(종류) · hand 렌더할 장면 · bind(조작을 받을지 묻는 함수)
 *   PC: WASD · 마우스 · Shift 달리기 · Space 점프 · Q 또는 E 대시 / 터치: 왼쪽 스틱 · 오른쪽 드래그 · 공격 · 점프 · 대시 버튼
 *   대시: 움직이던 쪽(멈춰 있으면 뒤)으로 미끄러지며 DODGE 초 동안 공격이 통하지 않는다 */
(function () {
  'use strict';
  var T3 = window.THREE, WD = window.NVWorld, api = window.NVPlayer = { ready: false };
  if (!T3 || !WD) return;
  function $(id) { return document.getElementById(id); }
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function ss(a, b, x) { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }
  function near(a, b, dt, r) { return a + (b - a) * (1 - Math.exp(-dt * r)); }
  var EYE = 1.72, WALK = 7.5, RUN = 12, JUMP = 7.4, GRAV = 18, SENS = 0.0022, cv = $('stage'), can = function () { return false; };
  var pos = api.pos = new T3.Vector3(0, 0, 24), eye = api.eye = new T3.Vector3(), dir = api.dir = new T3.Vector3(), vx = 0, vz = 0, vy = 0, onG = true, air = 0, bob = 0, land = 0, swayX = 0, swayY = 0, sens = 1;
  api.yaw = 0; api.pitch = 0.12; api.fire = false; api.locked = false; api.touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); api.fov = 66;
  try { sens = Math.max(0.3, Math.min(2.5, Number(localStorage.getItem('nivalisSens')) || 1)); } catch (e) {}

  // ---------------------------------------------------------------- 입력
  var K = {}, look = null, stick = null, sx = 0, sz = 0, fireId = null, mouse = false;
  function turn(dx, dy, k) { api.yaw -= dx * SENS * sens * k; api.pitch = Math.max(-1.35, Math.min(1.35, api.pitch - dy * SENS * sens * k)); swayX += dx * 0.00035 * k; swayY += dy * 0.00035 * k; }
  function lock() { if (api.touch || !cv.requestPointerLock) return; try { var r = cv.requestPointerLock(); if (r && r.catch) r.catch(function () {}); } catch (e) {} }
  api.lock = lock; api.unlock = function () { if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); };
  api.bind = function (f) { can = f; }; api.release = function () { K = {}; mouse = false; fireId = null; api.fire = false; look = stick = null; sx = sz = 0; knob(); };
  api.sens = function (v) { if (v) { sens = v; try { localStorage.setItem('nivalisSens', String(v)); } catch (e) {} } return sens; };
  document.addEventListener('pointerlockchange', function () { var was = api.locked; api.locked = document.pointerLockElement === cv; if (was && !api.locked && api.onunlock) api.onunlock(); });
  window.addEventListener('keydown', function (e) { if (!can() || e.ctrlKey || e.metaKey) return; K[e.code] = 1; if ((e.code === 'KeyQ' || e.code === 'KeyE') && !e.repeat) want = 1; if (/^(Space|Arrow|Tab)/.test(e.code)) e.preventDefault(); });
  window.addEventListener('keyup', function (e) { delete K[e.code]; });
  document.addEventListener('mousemove', function (e) { if (api.locked && can() && Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) turn(e.movementX, e.movementY, 1); });
  cv.addEventListener('pointerdown', function (e) {
    if (!WD.ready || !can()) return; e.preventDefault();
    if (e.pointerType === 'touch') { touchOn(); look = { id: e.pointerId, x: e.clientX, y: e.clientY }; return; }
    if (e.button === 2) { if (api.onburst) api.onburst(); return; } if (e.button) return;
    if (!api.locked) { lock(); look = { id: e.pointerId, x: e.clientX, y: e.clientY, m: 1 }; } mouse = true;      // 마우스가 잠기지 않는 환경에서는 끌어서 본다
  });
  window.addEventListener('pointermove', function (e) { if (!can()) return; if (look && e.pointerId === look.id && !api.locked) { turn(e.clientX - look.x, e.clientY - look.y, look.m ? 1.6 : 2.4); look.x = e.clientX; look.y = e.clientY; } if (stick && e.pointerId === stick.id) push(e); });
  function up(e) { if (look && e.pointerId === look.id) look = null; if (stick && e.pointerId === stick.id) { stick = null; sx = sz = 0; knob(); } if (e.pointerId === fireId) fireId = null; if (e.pointerType !== 'touch') mouse = false; }
  window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  function touchOn() { if (api.touch) return; api.touch = true; document.body.classList.add('touch'); }
  if (api.touch) document.body.classList.add('touch');
  function push(e) { var r = $('stick').getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1, l = Math.sqrt(x * x + y * y); if (l > 1) { x /= l; y /= l; } sx = Math.abs(x) < 0.12 ? 0 : x; sz = Math.abs(y) < 0.12 ? 0 : y; knob(); }
  function knob() { var k = $('stick').firstElementChild; k.style.transform = 'translate(' + sx * 40 + 'px,' + sz * 40 + 'px)'; }
  $('stick').addEventListener('pointerdown', function (e) { if (!can()) return; e.preventDefault(); touchOn(); stick = { id: e.pointerId }; push(e); });
  $('t-atk').addEventListener('pointerdown', function (e) { if (!can()) return; e.preventDefault(); touchOn(); fireId = e.pointerId; look = { id: e.pointerId, x: e.clientX, y: e.clientY }; });      // 공격 버튼을 누른 채 끌면 시점도 돈다
  $('t-jump').addEventListener('pointerdown', function (e) { if (!can()) return; e.preventDefault(); touchOn(); K.Space = 1; setTimeout(function () { delete K.Space; }, 120); });

  $('t-dash').addEventListener('pointerdown', function (e) { if (!can()) return; e.preventDefault(); touchOn(); want = 1; });

  // ---------------------------------------------------------------- 이동
  var DASH = 25, DASH_T = 0.24, DODGE = 0.32, DASH_CD = 2.5, want = 0, dashT = 0, dodgeT = 0, dashCd = 0, dx = 0, dz = 0;
  api.dodging = function () { return dodgeT > 0; }; api.dashReady = function () { return 1 - Math.max(0, dashCd) / DASH_CD; };
  api.reset = function () { pos.set(0, 0, 24); pos.y = WD.height(0, 24); api.yaw = 0; api.pitch = 0.10; vx = vz = vy = 0; onG = true; air = 0; bob = 0; anim = null; low = 0; want = dashT = dodgeT = dashCd = 0; };
  api.airborne = function () { return !onG && pos.y - WD.height(pos.x, pos.z) > 0.25; };
  api.push = function (x, z, y) { vx += x; vz += z; if (y) { vy = y; onG = false; } };
  function walk(dt, free) {
    var x = 0, z = 0; if (free) { x = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0) + sx; z = (K.KeyS || K.ArrowDown ? 1 : 0) - (K.KeyW || K.ArrowUp ? 1 : 0) + sz; }
    var l = Math.sqrt(x * x + z * z); if (l > 1) { x /= l; z /= l; l = 1; } var run = l > 0.1 && z < 0.2 && (K.ShiftLeft || K.ShiftRight || (stick && l > 0.94)), sp = run ? RUN : WALK, s = Math.sin(api.yaw), c = Math.cos(api.yaw), wx = (x * c + z * s) * sp, wz = (z * c - x * s) * sp, k = onG ? 11 : 3;
    dashCd -= dt; dodgeT -= dt; if (want && free && dashCd <= 0) { if (l > 0.1) { dx = x * c + z * s; dz = z * c - x * s; } else { dx = s; dz = c; } var dl = Math.sqrt(dx * dx + dz * dz) || 1; dx /= dl; dz /= dl; dashT = DASH_T; dodgeT = DODGE; dashCd = DASH_CD; if (window.NVAudio) window.NVAudio.play('dash'); WD.puff(tmp.set(pos.x, pos.y + 0.4, pos.z), { n: 12, v: 5, s: 0.7, grow: 2.4, d: 0.7, a: 0.4, flat: 1 }); } want = 0;
    vx = near(vx, wx, dt, k); vz = near(vz, wz, dt, k); if (dashT > 0) { dashT -= dt; vx = dx * DASH; vz = dz * DASH; if (dashT <= 0) { vx *= 0.35; vz *= 0.35; } } pos.x += vx * dt; pos.z += vz * dt; WD.collide(pos, 0.45); if (window.NVDragon && window.NVDragon.ready) { window.NVDragon.block(pos, 0.45); WD.collide(pos, 0.45); }
    var g = WD.height(pos.x, pos.z);
    if (free && K.Space && onG) { vy = JUMP; onG = false; if (window.NVAudio) window.NVAudio.play('jump'); }
    if (!onG) { vy -= GRAV * dt; pos.y += vy * dt; air += dt; if (pos.y <= g) { pos.y = g; onG = true; land = Math.min(1, -vy / 9); vy = 0; air = 0; if (window.NVAudio) window.NVAudio.play('step'); } } else pos.y = near(pos.y, g, dt, 22);      // 땅 아래로는 절대 내려가지 않는다
    if (pos.y < g) pos.y = g;
    var v = Math.sqrt(vx * vx + vz * vz), was = Math.floor(bob / Math.PI); if (onG && v > 0.6) bob += dt * (3.2 + v * 0.82); if (onG && Math.floor(bob / Math.PI) !== was) { if (window.NVAudio) window.NVAudio.play('step'); if (v > 5) WD.puff(tmp.set(pos.x, pos.y + 0.05, pos.z), { n: 3, v: 0.9, s: 0.18, grow: 0.5, d: 0.6, a: 0.35, flat: 1, up: 0.4 }); }
    land = near(land, 0, dt, 9); api.speed = v; api.running = !!run;
  }
  var tmp = new T3.Vector3();

  // ---------------------------------------------------------------- 손과 검
  var HS = new T3.Scene(), HC = new T3.PerspectiveCamera(50, 1, 0.01, 12), arm = new T3.Group(), hold = new T3.Group(), slot = new T3.Group(), sword = null, tip = new T3.Vector3(), mid = new T3.Vector3(), level = -1, wantLv = -1, low = 0, time = 0, kl, rl;
  HS.add(arm); arm.add(hold); hold.add(slot); api.hand = { scene: HS, cam: HC };
  api.init = function (hand) {
    HS.environment = WD.env; kl = new T3.DirectionalLight(0xffffff, 1.6); kl.position.set(-3, 5, 4); HS.add(kl); rl = new T3.DirectionalLight(0x6fc8ff, 1.0); rl.position.set(4, 1, -5); HS.add(rl); HS.add(new T3.HemisphereLight(0xa8cdf2, 0x303a48, 0.55));
    if (hand) {
      var M = { Leather: { color: 0x3a2a22, roughness: 0.62, metalness: 0 }, Metal: { color: 0x9fb2c4, roughness: 0.30, metalness: 0.92, envMapIntensity: 1.15 }, Trim: { color: 0xe0b25c, roughness: 0.26, metalness: 1, envMapIntensity: 1.2 }, Cloth: { color: 0x22324a, roughness: 0.95, metalness: 0 }, Gem: { color: 0x3fb8ff, roughness: 0.05, metalness: 0.1, emissive: 0x0a5cff, emissiveIntensity: 0.7, flatShading: true } };
      hand.traverse(function (o) { if (o.isMesh) { var m = M[o.material.name] || M.Leather; m.vertexColors = true; o.material = new T3.MeshStandardMaterial(m); o.material.color.convertSRGBToLinear(); if (m.emissive) o.material.emissive.convertSRGBToLinear(); wrist(o.material); o.frustumCulled = false; } }); hold.add(hand);
    }
    trailInit(); api.ready = true; if (wantLv >= 0) api.equip(wantLv, wantTh);
  };
  // 손목 관절: 검을 휘둘러도 팔뚝은 언제나 화면 오른쪽 아래의 팔꿈치로 이어진다 (모자라면 그만큼 늘인다)
  var WR = new T3.Vector3(2.9, -1.6, 4.6), AX = new T3.Vector3(4.1, -11.9, 26.4), LEN = AX.length(), ELBOW = new T3.Vector3(0.50, -0.62, -0.06), UA = { uArm: { value: new T3.Matrix3() }, uLong: { value: 1 } }, qa = new T3.Quaternion(), pa = new T3.Vector3(), m4 = new T3.Matrix4(); AX.normalize();
  function wrist(m) {
    m.onBeforeCompile = function (s) {
      s.uniforms.uArm = UA.uArm; s.uniforms.uLong = UA.uLong; var c = function (v) { return 'vec3(' + v.x.toFixed(4) + ',' + v.y.toFixed(4) + ',' + v.z.toFixed(4) + ')'; };
      s.vertexShader = 'uniform mat3 uArm;uniform float uLong;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 hq=position-' + c(WR) + ';float ha=dot(hq,' + c(AX) + '),hw=smoothstep(-2.2,3.5,ha);objectNormal=normalize(mix(objectNormal,uArm*objectNormal,hw));')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed=mix(transformed,' + c(WR) + '+uArm*(hq+' + c(AX) + '*max(0.,ha-12.)*(uLong-1.)),hw);');
    }; m.customProgramCacheKey = function () { return 'nv-arm'; };
  }
  function reach() {
    pa.copy(WR).applyMatrix4(hold.matrixWorld); arm.getWorldQuaternion(qa); pa.sub(ELBOW).negate(); var l = pa.length() * 100; pa.normalize().applyQuaternion(qa.invert()); UA.uArm.value.setFromMatrix4(m4.makeRotationFromQuaternion(qa.setFromUnitVectors(AX, pa))); UA.uLong.value = Math.max(1, (l - 12) / (LEN - 12));
  }
  var wantTh = 'fire', job = 0;
  // 강화 화면과 같은 모델을 만들어 손잡이 굵기에 맞춰 쥐여 준다
  api.equip = function (lv, theme) {
    wantLv = lv; wantTh = theme || 'fire'; if (!api.ready || level === lv + wantTh || !window.SwordModel) return; level = lv + wantTh; var me = ++job;
    var made = lv === 26 && window.LunariaSword ? window.LunariaSword.load().catch(function () { return window.SwordModel.createSword(25, wantTh); }) : Promise.resolve(window.SwordModel.createSword(lv, wantTh));
    made.then(function (h) { if (me === job) wear(h, lv); }, function (e) { console.warn('검 모델을 불러오지 못했습니다', e); });
  };
  function box(o) { var b = new T3.Box3(), g = new T3.Box3(), any = false; if (!o) return null; o.updateWorldMatrix(true, true); o.traverse(function (m) { if (m.isMesh && !m.userData.noShadow) { m.geometry.computeBoundingBox(); g.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld); b.union(g); any = true; } }); return any ? b : null; }
  // 빛만 더하는 재질이 손 그림의 투명도를 바꾸면 뒤의 전장을 가리는 띠가 생긴다. 알파는 건드리지 않게 한다
  function glowOnly(m) { m.blending = T3.CustomBlending; m.blendSrc = T3.SrcAlphaFactor; m.blendDst = T3.OneFactor; m.blendSrcAlpha = T3.ZeroFactor; m.blendDstAlpha = T3.OneFactor; }
  function wear(h, lv) {
    if (sword) { slot.remove(sword.group); if (sword.dispose) sword.dispose(); } slot.position.set(0, 0, 0); slot.scale.set(1, 1, 1); slot.rotation.set(0, 0, 0); sword = h; h.group.position.set(0, 0, 0); h.group.rotation.set(0, 0, 0); h.update(0.01, 0);
    var inv = h.group; inv.removeFromParent(); inv.updateMatrixWorld(true); var gb = box(h.parts.grip) || (lv === 24 && box(h.parts.guard)) || new T3.Box3(new T3.Vector3(-0.08, -1, -0.08), new T3.Vector3(0.08, 0, 0.08)), bb = box(h.parts.blade) || gb, r = Math.max(0.03, Math.min(gb.max.x - gb.min.x, gb.max.z - gb.min.z) / 2), len = gb.max.y - gb.min.y;
    var full = Math.max(bb.max.y - gb.max.y, 0.5), k = Math.min(1.55 / r, 82 / full), y = lv === 24 ? (gb.min.y + gb.max.y) / 2 : gb.max.y - Math.min(len * 0.5, 5.4 / k);      // 양날검은 가운데를 쥔다
    k = Math.max(k, 62 / full); slot.scale.set(k, k, k); slot.position.set(0, -y * k, 0); slot.add(inv); slot.rotation.y = 0.5; api.reach = full * k;
    tip.set(0, (bb.max.y - y) * k * 0.98, 0); mid.set(0, (bb.max.y - y) * k * 0.38, 0); api.info = { k: k, grip: r, full: full };
    // 화면을 가리는 큰 장식(후광 · 날개 · 빛기둥)은 1인칭에서만 숨긴다
    inv.traverse(function (o) {
      if (o.isLight || o.isSprite || o.isPoints) { o.visible = false; return; } if (!o.isMesh) return; o.frustumCulled = false;
      [].concat(o.material).forEach(function (mt) { if (mt.blending === T3.AdditiveBlending) glowOnly(mt); });
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); var b = new T3.Box3().copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld), x = Math.max(-b.min.x, b.max.x), z = Math.max(-b.min.z, b.max.z), low_ = b.min.y < gb.max.y + 0.45 && b.max.y < gb.max.y + 1.6, off_ = o.userData.noShadow || /^FX_/.test(o.name); if (o.isInstancedMesh) return;
      if (x > (low_ && !off_ ? 1.3 : 0.62) || z > (off_ ? 0.32 : 0.5) || (off_ && b.min.y > gb.max.y && b.min.x * b.max.x > 0 && x > 0.45)) o.visible = false;
    });
    hue = lv >= 26 ? 0xb9a4ff : lv === 25 ? 0xffc48a : lv === 24 ? 0xc79bff : lv === 23 ? 0x5fa8ff : lv === 22 ? 0xff4a5e : lv === 21 ? 0xffd97a : lv >= 15 ? 0xffb347 : 0xff7a28;
  }
  var hue = 0xff7a28; api.hue = function (frost) { return frost ? 0x4fc3ff : hue; };

  // 자세: [시각, x, y, z(m), rx, ry, rz]. 카메라 앞에 검을 비스듬히 세워 든다
  var REST = [0.262, -0.205, -0.52, -0.62, 0.16, 0.20];
  var SWING = {
    a: { d: 0.46, k: [[0, 0, 0, 0, 0, 0, 0], [0.10, 0.10, 0.12, 0.06, 0.35, -0.35, -0.75], [0.17, -0.06, 0.05, -0.16, -0.75, 0.10, 0.45], [0.24, -0.34, -0.03, -0.10, -1.05, 0.45, 1.45], [0.30, -0.40, -0.06, -0.02, -0.95, 0.55, 1.65], [0.46, 0, 0, 0, 0, 0, 0]] },
    b: { d: 0.46, k: [[0, 0, 0, 0, 0, 0, 0], [0.10, -0.26, 0.05, 0.04, -0.15, 0.55, 1.35], [0.17, -0.10, 0.02, -0.18, -0.95, 0.10, 0.30], [0.24, 0.00, 0.01, -0.12, -1.00, -0.40, -0.85], [0.30, 0.03, -0.02, -0.08, -0.80, -0.42, -1.00], [0.46, 0, 0, 0, 0, 0, 0]] },
    crit: { d: 0.5, k: [[0, 0, 0, 0, 0, 0, 0], [0.11, -0.10, 0.27, 0.10, 0.75, 0, 0.05], [0.18, -0.14, 0.10, -0.22, -1.10, 0.05, 0.12], [0.24, -0.15, -0.12, -0.20, -1.65, 0.05, 0.15], [0.32, -0.15, -0.16, -0.12, -1.70, 0.05, 0.15], [0.5, 0, 0, 0, 0, 0, 0]] },
    burst: { d: 1.0, k: [[0, 0, 0, 0, 0, 0, 0], [0.20, 0.02, 0.24, 0.10, 0.70, -0.30, -0.55], [0.30, 0.05, 0.30, 0.10, 0.85, -0.35, -0.70], [0.37, -0.10, 0.10, -0.26, -1.00, 0.10, 0.60], [0.44, -0.40, -0.02, -0.14, -1.35, 0.55, 1.75], [0.62, -0.44, -0.06, -0.08, -1.30, 0.60, 1.85], [1.0, 0, 0, 0, 0, 0, 0]] }
  }, anim = null, flip = false, cur = [0, 0, 0, 0, 0, 0];
  api.swing = function (kind) { var n = kind === 'crit' || kind === 'burst' ? kind : (flip = !flip) ? 'a' : 'b'; anim = { s: SWING[n], t: 0, from: cur.slice(), n: n }; };
  function sample(an) {                                    // 이전 동작의 끝에서 끊김 없이 이어지도록 처음 자세를 바꿔 끼운다
    var k = an.s.k, t = an.t, i = 1; while (i < k.length - 1 && k[i][0] < t) i++; var a = i === 1 ? [0].concat(an.from) : k[i - 1], b = k[i], u = clamp((t - a[0]) / (b[0] - a[0])), e = i === k.length - 1 ? ss(0, 1, u) : i === 1 ? 1 - (1 - u) * (1 - u) : u, o = []; for (var j = 1; j < 7; j++) o.push(a[j] + (b[j] - a[j]) * e); return o;
  }
  // 칼끝이 지나간 빛의 띠
  var TN = 14, trail, tp = [], tm = [], heat = 0;
  function trailInit() { var g = new T3.BufferGeometry(), id = [], u = []; g.setAttribute('position', new T3.BufferAttribute(new Float32Array(TN * 6), 3)); for (var i = 0; i < TN; i++) { u.push(i / (TN - 1), 0, i / (TN - 1), 1); if (i < TN - 1) id.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); tp.push(new T3.Vector3()); tm.push(new T3.Vector3()); } g.setAttribute('uv', new T3.Float32BufferAttribute(u, 2)); g.setIndex(id);
    trail = new T3.Mesh(g, new T3.ShaderMaterial({ transparent: true, depthWrite: false, side: T3.DoubleSide, blending: T3.CustomBlending, blendSrc: T3.SrcAlphaFactor, blendDst: T3.OneFactor, blendSrcAlpha: T3.ZeroFactor, blendDstAlpha: T3.OneFactor, uniforms: { a: { value: 0 }, c: { value: new T3.Color() } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform float a;uniform vec3 c;void main(){float e=pow(1.-u.y,7.),s=.5+.5*sin(u.y*61.+sin(u.y*23.)*3.);e=e+.10*s*s*pow(1.-u.y,3.);gl_FragColor=vec4(mix(c,vec3(1.),e*.6)*(1.6+4.*e),a*pow(1.-u.x,1.4)*smoothstep(.0,.10,u.x)*e);}' })); trail.frustumCulled = false; HS.add(trail); }

  var breath = 0, froze = 0;
  api.update = function (dt, o) {                          // o: { free 조작 가능 · hide 손 내리기 · frozen · mood · frost }
    time += dt; api.fire = o.free && (mouse || fireId !== null); walk(dt, o.free && !o.frozen); breath += dt;
    var v = api.speed, m = clamp(v / RUN), cb = WD.calm ? 0.25 : 1; api.pitch = Math.max(-1.35, Math.min(1.35, api.pitch));
    eye.set(pos.x, pos.y + EYE + (Math.sin(bob * 2) * 0.028 * m - land * 0.16) * cb, pos.z); dir.set(-Math.sin(api.yaw) * Math.cos(api.pitch), Math.sin(api.pitch), -Math.cos(api.yaw) * Math.cos(api.pitch));
    if (dt > 0 && breath > 3.4 && o.free) { breath = 0; WD.puff(tmp.copy(eye).addScaledVector(dir, 0.7).setY(eye.y - 0.22), { n: 5, v: 0.5, dir: dir, spread: 0.3, s: 0.10, grow: 0.5, d: 1.1, a: 0.16, up: 0.1 }); }
    if (!api.ready || dt <= 0) return;
    if (anim) { anim.t += dt; if (anim.t >= anim.s.d) anim = null; } cur = anim ? sample(anim) : cur.map(function (x) { return near(x, 0, dt, 14); });
    swayX = near(swayX, 0, dt, 9); swayY = near(swayY, 0, dt, 9); low = near(low, o.hide ? 1 : 0, dt, o.hide ? 9 : 6); froze = near(froze, o.frozen ? 1 : 0, dt, 8);
    var idle = Math.sin(time * 1.5), sx_ = Math.max(-0.07, Math.min(0.07, swayX)), sy_ = Math.max(-0.05, Math.min(0.05, swayY)), run = api.running ? ss(8, 11, v) * (anim ? 0 : 1) : 0, tall = window.innerWidth < window.innerHeight, sh = froze * Math.sin(time * 47) * 0.003;
    runK = near(runK, run, dt, 7);
    arm.position.set(REST[0] + cur[0] - sx_ + Math.cos(bob) * 0.016 * m + runK * 0.03 + sh - (tall ? 0.085 : 0), REST[1] + cur[1] + sy_ - Math.abs(Math.sin(bob)) * 0.018 * m + idle * 0.004 - land * 0.05 - low * 0.55 - runK * 0.05 - (onG ? 0 : -0.02) + (tall ? 0.02 : 0), REST[2] + cur[2] + runK * 0.04 - (tall ? 0.20 : 0));
    arm.rotation.set(REST[3] + cur[3] + sy_ * 1.6 + idle * 0.012 + Math.sin(bob * 2) * 0.015 * m - runK * 0.45, REST[4] + cur[4] - sx_ * 1.6 + runK * 0.25, REST[5] + cur[5] + sx_ * 2.2 + Math.cos(bob) * 0.025 * m + runK * 0.35, 'YXZ'); hold.scale.set(0.01, 0.01, 0.01);
    HC.aspect = window.innerWidth / window.innerHeight; HC.updateProjectionMatrix(); if (sword) sword.update(time, 0); if (o.key) { kl.color.copy(o.key); kl.intensity = o.ki; }
    kl.position.copy(WD.sun).applyAxisAngle(tmp.set(0, 1, 0), -api.yaw); arm.updateMatrixWorld(true); reach();
    heat = near(heat, anim && anim.t > 0.09 && anim.t < anim.s.d * 0.62 ? (anim.n === 'burst' ? 1 : anim.n === 'crit' ? 0.85 : 0.6) : 0, dt, 22); var l = tp.pop(), n = tm.pop(); tp.unshift(l.copy(tip).applyMatrix4(hold.matrixWorld)); tm.unshift(n.copy(mid).applyMatrix4(hold.matrixWorld));
    trail.visible = heat > 0.02; if (trail.visible) { var a = trail.geometry.attributes.position; for (var i = 0; i < TN; i++) { a.setXYZ(i * 2, tp[i].x, tp[i].y, tp[i].z); a.setXYZ(i * 2 + 1, tm[i].x, tm[i].y, tm[i].z); } a.needsUpdate = true; trail.material.uniforms.a.value = heat; trail.material.uniforms.c.value.set(api.hue(o.frost)).convertSRGBToLinear(); }
  };
  var runK = 0;
  api.view = function (cam) { cam.position.copy(eye); cam.rotation.set(api.pitch, api.yaw, 0, 'YXZ'); };
})();
