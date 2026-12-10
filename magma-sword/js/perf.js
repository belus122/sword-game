/* perf.js — 기기 성능 판단 (뷰어 · 컷신 페이지가 함께 쓴다). 다른 스크립트보다 먼저 불러온다.
 *   PERF.mobile : 휴대폰 · 태블릿 (터치 위주이거나 화면이 작다)
 *   PERF.low    : 저사양 (모바일이거나 코어 · 메모리가 적다)
 *   PERF.pr(max): 화면 배율 상한 — 모바일은 배율 3 화면을 그대로 그리면 픽셀이 9배라 가장 크게 느려진다
 *   주소에 ?perf=high | ?perf=low 를 붙이면 판단을 덮어쓴다 (확인용).
 */
(function (global) {
  'use strict';
  var nav = global.navigator || {}, mm = global.matchMedia ? function (q) { return global.matchMedia(q).matches; } : function () { return false; };
  var ua = nav.userAgent || '';
  var mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (nav.maxTouchPoints > 1 && /Macintosh/.test(ua)) ||
    (mm('(pointer: coarse)') && Math.min(global.screen ? global.screen.width : 9999, global.screen ? global.screen.height : 9999) < 900);
  var weak = (nav.hardwareConcurrency && nav.hardwareConcurrency <= 4) || (nav.deviceMemory && nav.deviceMemory <= 4);
  var force = (/[?&]perf=(high|low)/.exec(global.location.search) || [])[1];
  var low = force ? force === 'low' : (mobile || !!weak);
  if (force) mobile = force === 'low';
  var dpr = global.devicePixelRatio || 1;
  global.PERF = {
    mobile: mobile, low: low,
    pr: function (max) { return Math.min(dpr, low ? Math.min(max, 1.25) : max); }
  };
  if (low && global.document) global.document.documentElement.classList.add('perf-low');   // CSS: 비싼 배경 흐림을 끈다
})(window);
