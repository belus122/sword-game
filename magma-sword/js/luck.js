/* luck.js — 강화 확률에 곱하는 행운 배율을 모으는 곳.
 *   Luck.set(이름, 함수)  배율을 돌려주는 함수를 등록한다. 이름이 같으면 바꿔 끼우므로 같은 효과가 두 번 곱해지지 않는다
 *   Luck.mult()           등록된 배율을 모두 곱한 값 (행운이 없으면 1)
 *   강화 확률만 이 값을 쓴다. 코인 · 원석 · 방지권 소모 · 드롭 · 보스 치명타에는 쓰지 않는다. */
(function (global) {
  'use strict';
  var src = {};
  global.Luck = {
    set: function (id, fn) { src[id] = fn; },
    get: function (id) { var v = src[id] ? Number(src[id]()) : 1; return isFinite(v) && v > 0 ? v : 1; },
    mult: function () { return Object.keys(src).reduce(function (m, id) { return m * global.Luck.get(id); }, 1); }
  };
})(window);
