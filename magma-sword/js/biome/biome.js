/* biome.js — 바이옴 관리와 특별 이벤트 ERROR BIOME 의 규칙 (화면은 er-world.js · er-ui.js, 소리는 er-audio.js).
 *   Biome.def(id, { name, enter, leave })  일반 바이옴 등록. enter 는 자기 배경 · 조명 · 안개를 모두 직접 맞춘다
 *   Biome.change(id)   일반 바이옴 변경. 성공했을 때만 1% 로 ERROR BIOME 이 뒤따른다. 이벤트 중에는 바꾸지 않는다(false)
 *   Biome.startError() 바로 발동. 이미 진행 중이면 아무 일도 하지 않는다(false)
 *   ERROR BIOME 은 등록된 바이옴이 아니다. 원래 바이옴은 base 에 그대로 남고, 끝나면 base.enter() 로 되돌린다.
 *   시간은 시작할 때 정한 끝 시각(performance.now)으로만 잰다. 화면이 느려지거나 탭이 가려져도 행운은 정확히 30초에 끊긴다.
 *   서버가 없는 정적 페이지라 시간과 확률의 기준은 이 모듈이다. */
(function (global) {
  'use strict';
  var V = global.SwordViewer; if (!V || !global.Luck) return;
  var CHANCE = 0.01, DURATION = 30000, LUCK = 1.3;
  var defs = {}, base = null, ends = 0, timer = 0, subs = [];
  function now() { return performance.now(); }
  function left() { return ends ? Math.max(0, ends - now()) : 0; }
  function active() { return left() > 0; }
  function tell(type) { subs.forEach(function (f) { try { f(type); } catch (e) { console.error(e); } }); V.refresh(); }      // 화면 쪽 오류가 규칙을 막지 않게 한다
  global.Luck.set('errorBiome', function () { return active() ? LUCK : 1; });

  function startError() {
    if (ends) return false;                                 // 진행 중이면 겹치지도, 시간이 늘지도 않는다
    ends = now() + DURATION; timer = setTimeout(expire, DURATION);
    tell('error-start'); return true;
  }
  function expire() {
    clearTimeout(timer); if (!ends) return;
    if (left() > 0) { timer = setTimeout(expire, Math.ceil(left())); return; }      // 타이머가 조금 일찍 울린 경우
    ends = 0; defs[base].enter(); tell('error-end');
  }
  V.onFrame(function () { if (ends && !active()) expire(); });

  function change(id) {
    if (!defs[id] || id === base || ends) return false;
    if (defs[base].leave) defs[base].leave();
    base = id; defs[id].enter(); tell('change');
    if (Math.random() < CHANCE) startError();
    return true;
  }

  // 기본 바이옴: 평원. 처음 장면의 값을 그대로 기억해 두었다가 되돌린다
  var W = V.world, S = V.scene, init = { bg: S.background.getHex(), fog: S.fog.color.getHex(), near: S.fog.near, far: S.fog.far, hs: W.hemi.color.getHex(), hg: W.hemi.groundColor.getHex(), hi: W.hemi.intensity,
    kc: W.key.color.getHex(), ki: W.key.intensity, ex: W.renderer.toneMappingExposure };
  defs.plains = { name: '평원', enter: function () {
    S.background.setHex(init.bg); S.fog.color.setHex(init.fog); S.fog.near = init.near; S.fog.far = init.far;
    W.hemi.color.setHex(init.hs); W.hemi.groundColor.setHex(init.hg); W.hemi.intensity = init.hi; W.key.color.setHex(init.kc); W.key.intensity = init.ki;
    W.renderer.toneMappingExposure = init.ex; W.plains.visible = true;
  }, leave: function () { W.plains.visible = false; } };
  base = 'plains';

  global.Biome = {
    CHANCE: CHANCE, DURATION: DURATION, LUCK: LUCK,
    def: function (id, d) { if (!defs[id]) defs[id] = d; }, list: function () { return Object.keys(defs); },
    current: function () { return base; }, change: change, startError: startError, isError: active, left: left,
    on: function (fn) { subs.push(fn); }
  };
})(window);
