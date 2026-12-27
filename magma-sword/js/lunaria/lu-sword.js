/*
 * lu-sword.js — +26 LUNARIA · THE FLOWER OF THE ETERNAL MOON (Blender 로 만든 모델)
 *   모델 자료 lu-data.js(약 3.4MB)는 +26 을 처음 볼 때만 불러온다. GLB 를 스크립트로 감싼 것이라 index.html 을 더블클릭해 연 경우에도 동작한다.
 *   lu-data.js 는 lunaria/scripts/lunaria_export.py 가 만든다 (직접 고치지 않는다).
 */
(function (global) {
  'use strict';
  var THREE = global.THREE, SwordModel = global.SwordModel, pending = null;

  function loadData() {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'js/lunaria/lu-data.js';
      s.onload = function () { s.remove(); resolve(); };
      s.onerror = function () { s.remove(); reject(new Error('LUNARIA 모델 파일을 읽을 수 없습니다.')); };
      document.head.appendChild(s);
    });
  }
  function parse(b64) {
    var bin = atob(b64), n = bin.length, a = new Uint8Array(n);
    for (var i = 0; i < n; i++) a[i] = bin.charCodeAt(i);
    return new Promise(function (resolve, reject) { new THREE.GLTFLoader().parse(a.buffer, '', resolve, reject); });
  }
  function build(res) {
    var group = new THREE.Group(), sword = res[0].scene, fx = res[1].scene, parts = {}, last = 0;
    sword.traverse(function (o) { if (o.isMesh && !o.material.transparent) { o.castShadow = true; o.receiveShadow = true; } });
    ['Blade', 'Guard', 'Grip', 'Pommel'].forEach(function (n) { parts[n.toLowerCase()] = sword.getObjectByName(n); });
    group.add(sword); group.add(fx);
    var mixer = new THREE.AnimationMixer(fx);
    res[1].animations.forEach(function (a) { mixer.clipAction(a).play(); });
    var h = SwordModel.makeHandle(group, parts, SwordModel.getConfig('fire', 26), function (t) { mixer.update(Math.min(0.1, Math.max(0, t - last))); last = t; });
    h.dispose = function () {};                 // 한 번 만든 모델을 계속 다시 쓴다
    return h;
  }
  // 처음 한 번만 불러오고 그 뒤로는 같은 모델을 돌려준다. 실패하면 다음에 다시 시도한다.
  function load() {
    if (pending) return pending;
    pending = (THREE.GLTFLoader ? loadData() : Promise.reject(new Error('THREE.GLTFLoader 가 로드되지 않았습니다.'))).then(function () {
      var d = global.LUNARIA_DATA; delete global.LUNARIA_DATA;
      return Promise.all([parse(d.sword), parse(d.fx)]);
    }).then(build);
    pending.catch(function () { pending = null; });
    return pending;
  }

  global.LunariaSword = { LEVEL: 26, load: load };
})(window);
