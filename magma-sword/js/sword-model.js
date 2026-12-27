/*
 * sword-model.js — 검 모델 모듈
 * ------------------------------------------------------------------
 * 검의 모든 형상은 이 파일 안에서 Three.js 메시로 직접 만든다.
 * (외부 이미지 / 2D 스프라이트로 검을 표현하지 않는다)
 *
 * 공개 API (window.SwordModel)
 *   MAX_LEVEL                    최대 강화 단계 (26)
 *   THEMES                       테마 정의 { fire }
 *   getConfig(theme, level)      해당 단계의 설정 (이름, 색, 재질, 형상 파라미터)
 *   createSword(level, theme)    절차적(코드) 검 생성  -> handle
 *   loadGLB(url, level, theme)   Blender 등에서 만든 GLB 로드 -> Promise<handle>
 *
 * handle = {
 *   group,                                   씬에 추가할 THREE.Group
 *   parts: { blade, guard, grip, pommel },   각 부위의 독립 메시
 *   update(time, explode),                   매 프레임 호출 (explode: 0~1 분해 보기)
 *   dispose()                                GPU 자원 해제
 * }
 *
 * GLB 로 교체할 때는 Blender 에서 오브젝트 이름을
 * Blade / Guard / Grip / Pommel 로 맞춰서 내보내면 된다.
 */
(function (global) {
  'use strict';
  var THREE = global.THREE;
  var MAX_LEVEL = 26;      // 0~10: 기본 성장, 11~20: 초월 성장 (0~10 의 모습은 그대로 유지된다), 21: 절대 — 신검 THE ABSOLUTE RADIANCE (js/radiance/ar-sword.js),
                           // 22: 사도 — 사도검 APOSTOLOS (js/apostolos/ap-sword.js), 23: 환상 — 환상검 ILLUSIONARY (js/illusionary/il-sword.js),
                           // 24: 자각 — 자각몽의 양날검 LUCID DREAM (js/lucid/ld-sword.js), 25: 특이점 — 특이점검 SINGULARITY (js/singularity/sg-sword.js),
                           // 26: 월화 — LUNARIA (js/lunaria/lu-sword.js, Blender 모델이라 createSword 가 아니라 LunariaSword.load 로 만든다)
  var LUNARIA_SCENE = { bg: 0x07051a, ground: 0x06041a, pedestal: 0x15102e, rim: 0x9a6bff, fill: 0xc9c2ff, hemi: 0x4a3a9a, burst: 0xd9d0ff };                // 보라 윤곽광 · 달빛 보조광
  var RADIANCE_SCENE = { bg: 0x05070d, ground: 0x04060b, pedestal: 0x10151f, rim: 0x91cfff, hemi: 0x4a5f80, burst: 0xffd76a };
  var ILLUSIONARY_SCENE = { bg: 0x02030a, ground: 0x020309, pedestal: 0x0a0e1c, rim: 0x1f6dff, fill: 0xdfeaff, hemi: 0x2a4a9a, burst: 0x6fb4ff };            // 검은 공간 · 전기 파랑의 윤곽광 · 흰 보조광
  var LUCID_SCENE = { bg: 0x07051a, ground: 0x06041a, pedestal: 0x15102e, rim: 0xb48cff, fill: 0xff9ad8, hemi: 0x4a3a9a, burst: 0xd9c8ff };                  // 짙은 남보라 공간 · 라벤더 윤곽광 · 분홍 보조광
  var SINGULARITY_SCENE = { bg: 0x010102, ground: 0x020203, pedestal: 0x08080a, rim: 0xffb070, fill: 0x8f9bb0, hemi: 0x3a3c46, burst: 0xffffff };            // 순흑의 공간 · 주황백색 윤곽광 · 차가운 보조광
  var APOSTOLOS_SCENE = { bg: 0x04090d, ground: 0x03070a, pedestal: 0x0e161c, rim: 0x4f9bff, fill: 0xff1e36, hemi: 0x2a6a70, burst: 0xffd27a };      // 청록 성소 · 푸른 윤곽광 · 붉은 보조광

  // ------------------------------------------------------------------
  // 테마 정의 — 색은 [단계, 색] 구간을 보간해서 쓴다
  // ------------------------------------------------------------------
  var THEMES = {
    fire: {
      label: '화염',
      names: ['식은 흑요석 검', '잿불의 검', '불씨 품은 검', '용암맥의 검', '화염송곳니', '작열의 대검',
        '마그마 군주의 검', '홍염의 심판', '화룡의 숨결', '멸화검 이그니스', '태초의 불꽃 · 프로메테온',
        '겁화의 검', '용심장의 검', '쌍염의 망령검', '삼중 화륜검', '나선 업화검',
        '홍련 만다라', '천검 화신', '불사조의 날개', '일식의 기둥', '태양검 솔 인빅투스', 'THE ABSOLUTE RADIANCE', 'APOSTOLOS', 'ILLUSIONARY', 'LUCID DREAM', 'SINGULARITY', 'LUNARIA'],
      descs: ['불씨가 꺼진 무딘 철검', '칼날 속에서 잿불이 희미하게 살아난다', '가드의 결정에 불씨가 깃든다',
        '칼날 중심에 용암의 맥이 흐르고 가시가 돋는다', '불티가 피어오르기 시작한다', '양날이 불꽃처럼 일렁인다',
        '떠다니는 송곳니 칼날이 검을 호위한다', '불의 고리가 칼날을 감싼다', '불꽃 파편이 궤도를 돌고 칼날이 타오른다',
        '두 쌍의 송곳니, 칼날 전체가 작열한다', '태초의 불꽃 문양이 깨어난 전설의 검',
        '가드가 이중으로 겹치고 금빛 장식이 깃든다', '폼멜 아래로 불꽃 파편이 꼬리처럼 늘어선다',
        '영체의 쌍검이 칼날 양옆에 나타난다', '화륜이 칼날을 따라 층층이 떠오른다',
        '업화의 띠가 칼날을 나선으로 휘감는다', '검 뒤로 홍련의 마법진이 펼쳐진다',
        '네 자루의 소검이 검무를 추며 호위한다', '불사조의 날개가 펼쳐진다',
        '칼끝에 작은 태양이 맺히고 빛기둥이 솟는다', '모든 불꽃이 하나로 — 꺼지지 않는 태양의 검',
        '잊힌 천상의 문명이 봉인한 신검 — 절대의 광휘',
        '잊힌 성소의 두 사도 — 진홍의 심판과 푸른 영원이 한 자루에 깃들었다',
        '첫 별에서 태어난 환상의 검 — 네 개의 세계를 지나 꿈의 끝에서 깨어났다',
        '꿈의 중심에서 찾은 고대의 양날검 — 깨어난 곳조차 누군가의 꿈이었다',
        '모든 검을 삼킨 특이점에서 태어난 검 — 빛조차 이 검신을 떠나지 못한다',
        '영원한 달 아래 단 한 번 피어난 수정 연꽃의 검'],
      emissive: 0xff2a00,
      body: [[0, 0x1b1a1a], [2, 0x241210], [5, 0x1a0706], [10, 0x0d0202], [20, 0x0a0302]],
      edge: [[0, 0x3c3836], [2, 0x5a1a10], [5, 0x86200c], [10, 0xa82c08], [15, 0xc84a0c], [20, 0xe8902a]],
      guard: [[0, 0x262322], [2, 0x331712], [5, 0x42100a], [10, 0x520d07], [20, 0x3a0a06]],
      wrap: [[0, 0x2c2623], [2, 0x4a1810], [5, 0x7a1c0c], [10, 0xb02e08], [20, 0xd89030]],
      glowColor: [[0, 0xff4a12], [5, 0xff5a14], [8, 0xff7a20], [10, 0xffa23a], [15, 0xffc060], [20, 0xffe6a8]],
      trim: [[10, 0xa82c08], [13, 0xd08a28], [20, 0xffcf6a]],          // 초월: 금빛 장식
      accent: [[0, 0xff7a20], [10, 0xff7a20], [20, 0xffc050]], accent2: 0xff3a0c,
      gem: 0xff7a1a, gemDull: 0x2a1210, gemEmissive: 0xff4a00, grip: 0x100c0b,
      vein: ['rgba(255,50,0,0.55)', '#ff7a10', '#ffe9a0', '#ff5a00'],
      scene: { bg: 0x0c0706, ground: 0x070404, pedestal: 0x140d0c, rim: 0xff4a1a, hemi: 0x6a4a40, burst: 0xffa040 }
    }
  };

  // ------------------------------------------------------------------
  // 유틸
  // ------------------------------------------------------------------
  function rng(seed) {            // 결정적 난수 (mulberry32)
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(x) {              // 0~1 의사 난수 (번개의 깜빡임용)
    var v = Math.sin(x * 12.9898) * 43758.5453;
    return v - Math.floor(v);
  }
  function smooth(a, b, x) {
    var t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }
  function ramp(stops, k) {       // [단계, 색] 구간 보간
    for (var i = 1; i < stops.length; i++) {
      if (k <= stops[i][0]) {
        var a = stops[i - 1], b = stops[i];
        return new THREE.Color(a[1]).lerp(new THREE.Color(b[1]), (k - a[0]) / (b[0] - a[0]));
      }
    }
    return new THREE.Color(stops[stops.length - 1][1]);
  }

  // 단계 → 형상/재질 파라미터
  function getConfig(themeId, level) {
    var th = THEMES[themeId] || THEMES.fire, id = THEMES[themeId] ? themeId : 'fire';
    var k = Math.max(0, Math.min(MAX_LEVEL, level | 0)), ice = id === 'ice', bolt = id === 'lightning';
    var kb = Math.min(k, 10), u = kb / 10;          // 0~10강: 기본 성장 (0→1)
    var v = Math.min(1, Math.max(0, k - 10) / 10);  // 11~20강: 초월 성장 (0→1)
    var edge = ramp(th.edge, k);
    var c = {
      theme: id, level: k, kb: kb, u: u, v: v, ice: ice, bolt: bolt, def: th,
      name: th.names[k], desc: th.descs[k],
      tier: k >= 26 ? '월화' : k >= 25 ? '특이점' : k >= 24 ? '자각' : k >= 23 ? '환상' : k >= 22 ? '사도' : k >= 21 ? '절대' : k >= 20 ? '신화' : (k > 10 ? '초월' : (k === 10 ? '전설' : (k >= 5 ? '영웅' : '일반'))),
      body: ramp(th.body, k), edge: edge, guard: ramp(th.guard, k),
      wrap: ramp(th.wrap, k), glowColor: ramp(th.glowColor, k),
      trim: k > 10 ? ramp(th.trim, k) : edge,
      accent: ramp(th.accent, k), accent2: new THREE.Color(th.accent2),
      metal: 0.45 + 0.47 * u, rough: 0.72 - 0.5 * u,
      glow: k === 0 ? 0 : 0.15 + 1.35 * u + 0.5 * v,
      length: 2.8 + 0.7 * u + 0.35 * v,
      swell: 0.35 + 0.75 * u + 0.25 * v,
      wave: Math.max(0, (kb - 4) / 6) + 0.4 * v,
      notch: k >= 3 ? Math.min(1, (k - 2) / 3) : 0,
      lug: v,                                        // 초월: 칼날 밑동의 갈고리 돌기
      // ---- 초월 단계에서 하나씩 열리는 요소 ----
      outerGuard: k >= 11,
      tail: k >= 12 ? Math.min(5, 3 + Math.floor((k - 12) / 3)) : 0,
      spectral: k >= 13,
      rings: k >= 17 ? 3 : (k >= 14 ? 2 : 0),
      ribbons: k >= 18 ? 3 : (k >= 15 ? 2 : 0),
      mandala: k >= 20 ? 2 : (k >= 16 ? 1 : 0),
      miniSwords: k >= 19 ? 6 : (k >= 17 ? 4 : 0),
      wings: k >= 20 ? 9 : (k >= 18 ? 7 : 0),
      star: k >= 20 ? 2 : (k >= 19 ? 1 : 0),
      stage: k >= 19 ? 3 : (k >= 15 ? 2 : (k >= 12 ? 1 : 0)),    // 받침대 주변 연출 (main.js)
      arcs: bolt && k >= 3 ? 1 + Math.floor(k / 3) : 0,        // 번개: 칼날을 타고 튀는 전류
      flat: ice ? 0.22 : (bolt ? 0.3 : 0.42),
      tipStart: ice ? 0.72 : (bolt ? 0.76 : 0.8),
      hornLen: 0.58 + 0.45 * u, hornRise: 0.04 + 0.55 * u,
      spikes: k >= 3, bands: k >= 4,
      pommel: k < 2 ? 0 : (k < 6 ? 1 : 2),
      particles: k >= 4 ? (k - 3) * 28 : 0,
      fangs: k >= 9 ? 2 : (k >= 6 ? 1 : 0),
      halo: k >= 7, orbit: k >= 8 ? (kb - 7) * 3 + Math.floor((k - kb) * 0.6) : 0,
      aura: k >= 8, sigil: k >= 10
    };
    if (k >= 26) {             // +26: 보라 수정 · 은 · 달빛
      c.lunaria = true; c.scene = LUNARIA_SCENE; c.env = 'lucid';
      c.def = Object.assign({}, th, { emissive: 0x6a45ff });
      c.glowColor = new THREE.Color(0xa99aff); c.accent = new THREE.Color(0xe9e4ff); c.accent2 = new THREE.Color(0x7a5cff);
      c.guard = new THREE.Color(0x4a3a8a); c.trim = new THREE.Color(0xdfe2f0);
    } else if (k >= 25) {      // +25: 빛을 반사하지 않는 검정 — 날 가장자리의 광자 고리와 가드의 강착원반만 빛난다
      c.singularity = true; c.scene = SINGULARITY_SCENE; c.env = 'singularity';
      c.def = Object.assign({}, th, { emissive: 0xff9a4a });
      c.glowColor = new THREE.Color(0xffb46a); c.accent = new THREE.Color(0xffffff); c.accent2 = new THREE.Color(0xff9a4a);
      c.guard = new THREE.Color(0x050506); c.trim = new THREE.Color(0xffb46a);
    } else if (k >= 24) {      // +24: 은과 금의 양날검 — 보라 · 분홍 · 라벤더의 꿈
      c.lucid = true; c.scene = LUCID_SCENE; c.env = 'lucid';
      c.def = Object.assign({}, th, { emissive: 0x8f5bff });
      c.glowColor = new THREE.Color(0xc9b6ff); c.accent = new THREE.Color(0xffffff); c.accent2 = new THREE.Color(0xff72d2);
      c.guard = new THREE.Color(0xcfa349); c.trim = new THREE.Color(0xd4d8e2);
    } else if (k >= 23) {      // +23: 색을 모두 버리고 검정 · 흰색 · 전기 파랑만 남긴다
      c.illusionary = true; c.scene = ILLUSIONARY_SCENE; c.env = 'illusionary';
      c.def = Object.assign({}, th, { emissive: 0x1f6dff });
      c.glowColor = new THREE.Color(0x6fb4ff); c.accent = new THREE.Color(0xffffff); c.accent2 = new THREE.Color(0x1f6dff);
      c.guard = new THREE.Color(0x0a1230); c.trim = new THREE.Color(0xdfeaff);
    } else if (k >= 22) {      // +22: 두 사도의 힘 — 진홍 · 얼음빛 · 금
      c.apostolos = true; c.scene = APOSTOLOS_SCENE; c.env = 'apostolos';
      c.def = Object.assign({}, th, { emissive: 0xb0102a });
      c.glowColor = new THREE.Color(0xffe6a8); c.accent = new THREE.Color(0xffd27a); c.accent2 = new THREE.Color(0x9fdcff);
      c.guard = new THREE.Color(0x2a1018); c.trim = new THREE.Color(0xffd27a);
    } else if (k >= 21) {      // +21: 화염의 색을 버리고 천상의 푸른빛 · 금빛으로
      c.radiance = true; c.scene = RADIANCE_SCENE; c.env = 'radiance';
      c.def = Object.assign({}, th, { emissive: 0x2f8fff });
      c.glowColor = new THREE.Color(0x91cfff); c.accent = new THREE.Color(0xffd76a); c.accent2 = new THREE.Color(0xb7e1ff);
      c.guard = new THREE.Color(0x26324a); c.trim = new THREE.Color(0xffd76a);
    }
    return c;
  }

  // ------------------------------------------------------------------
  // 절차적 텍스처 (코드로 생성 — 재질의 질감/발광 무늬용)
  // ------------------------------------------------------------------
  var texCache = {};

  function rockTexture() {        // 거친 표면 질감 (bump / roughness)
    if (texCache.rock) return texCache.rock;
    var c = document.createElement('canvas'); c.width = c.height = 256;
    var g = c.getContext('2d'), r = rng(7);
    g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 2600; i++) {
      var v = 90 + Math.floor(r() * 110);
      g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.35)';
      var s = 2 + r() * 9;
      g.fillRect(r() * 256, r() * 256, s, s * (0.5 + r()));
    }
    g.strokeStyle = 'rgba(30,30,30,0.7)';
    for (var k = 0; k < 26; k++) {
      g.lineWidth = 0.6 + r() * 1.4;
      g.beginPath();
      var x = r() * 256, y = r() * 256; g.moveTo(x, y);
      for (var j = 0; j < 6; j++) { x += (r() - 0.5) * 50; y += (r() - 0.5) * 50; g.lineTo(x, y); }
      g.stroke();
    }
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return (texCache.rock = t);
  }

  function veinTexture(themeId) { // 칼날 중심의 맥: 화염=용암 균열, 얼음=성에 결정
    var key = 'vein_' + themeId;
    if (texCache[key]) return texCache[key];
    var col = THEMES[themeId].vein, ice = themeId === 'ice', bolt = themeId === 'lightning';
    var W = 128, H = 512;
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d'), r = rng(ice ? 55 : (bolt ? 33 : 21));
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    var pts = [], step = ice || bolt ? 32 : 16, n = H / step, jitter = ice ? 14 : (bolt ? 56 : 60);
    for (var i = 0; i <= n; i++) {
      var x = (i === 0 || i === n) ? W / 2 : Math.min(98, Math.max(30, W / 2 + (r() - 0.5) * jitter));
      pts.push([x, i * step]);
    }
    function path() { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); }
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.strokeStyle = col[3];
    for (var b = 1; b < pts.length - 1; b++) {
      if (ice) {                 // 60도로 뻗는 성에 가지 (좌우 대칭) + 잔가지
        for (var s = -1; s <= 1; s += 2) {
          var len = 22 + r() * 22, ex = pts[b][0] + s * len * 0.87, ey = pts[b][1] + len * 0.5;
          g.lineWidth = 2.2; g.beginPath(); g.moveTo(pts[b][0], pts[b][1]); g.lineTo(ex, ey); g.stroke();
          var mx = (pts[b][0] + ex) / 2, my = (pts[b][1] + ey) / 2;
          g.lineWidth = 1.3; g.beginPath(); g.moveTo(mx, my); g.lineTo(mx + s * 3, my + 14); g.stroke();
          g.beginPath(); g.moveTo(mx, my); g.lineTo(mx + s * 13, my - 4); g.stroke();
        }
      } else if (bolt) {         // 꺾이며 갈라지는 잔번개
        if (r() < 0.75) {
          var bd = r() < 0.5 ? -1 : 1, bx = pts[b][0] + bd * (10 + r() * 14), by = pts[b][1] + 6 + r() * 12;
          g.lineWidth = 2; g.beginPath(); g.moveTo(pts[b][0], pts[b][1]); g.lineTo(bx, by);
          g.lineTo(bx - bd * 5, by + 9); g.lineTo(bx + bd * (4 + r() * 12), by + 16 + r() * 12); g.stroke();
        }
      } else if (r() < 0.6) {
        var dir = r() < 0.5 ? -1 : 1;
        g.lineWidth = 2.5; g.beginPath(); g.moveTo(pts[b][0], pts[b][1]);
        g.lineTo(pts[b][0] + dir * (14 + r() * 26), pts[b][1] + (r() - 0.3) * 26); g.stroke();
      }
    }
    g.shadowColor = col[1]; g.shadowBlur = 14;
    g.strokeStyle = col[0]; g.lineWidth = ice || bolt ? 12 : 16; path(); g.stroke();
    g.shadowBlur = 0;
    g.strokeStyle = col[1]; g.lineWidth = ice || bolt ? 5 : 7; path(); g.stroke();
    g.strokeStyle = col[2]; g.lineWidth = 2.5; path(); g.stroke();
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return (texCache[key] = t);
  }

  function glowTexture() {        // 입자 / 후광용 부드러운 원
    if (texCache.glow) return texCache.glow;
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d');
    var gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.45)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return (texCache.glow = new THREE.CanvasTexture(c));
  }

  function streakTexture() {      // 나선 띠용 결 무늬 (가로로 흐른다)
    if (texCache.streak) return texCache.streak;
    var c = document.createElement('canvas'); c.width = 256; c.height = 32;
    var g = c.getContext('2d'), r = rng(88);
    var gr = g.createLinearGradient(0, 0, 0, 32);
    gr.addColorStop(0, '#000'); gr.addColorStop(0.5, '#fff'); gr.addColorStop(1, '#000');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 32);
    for (var x = 0; x < 256; x += 4) {
      g.fillStyle = 'rgba(0,0,0,' + (r() * 0.8).toFixed(2) + ')';
      g.fillRect(x, 0, 4 + r() * 12, 32);
    }
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return (texCache.streak = t);
  }

  // ------------------------------------------------------------------
  // 형상 도우미
  // ------------------------------------------------------------------
  function crystalGeo(r, h) {     // 양끝이 뾰족한 육각 수정
    return new THREE.LatheGeometry([
      new THREE.Vector2(0, -h / 2), new THREE.Vector2(r, -h * 0.22),
      new THREE.Vector2(r, h * 0.22), new THREE.Vector2(0, h / 2)
    ], 6);
  }
  function boltGeo(r, h) {        // 납작한 번개 모양 조각
    var P = [[0.3, 0.5], [-0.5, -0.06], [-0.06, -0.06], [-0.3, -0.5], [0.5, 0.08], [0.06, 0.08]], w = r * 3.2;
    var s = new THREE.Shape();
    s.moveTo(P[0][0] * w, P[0][1] * h);
    for (var i = 1; i < P.length; i++) s.lineTo(P[i][0] * w, P[i][1] * h);
    s.closePath();
    var g = new THREE.ExtrudeGeometry(s, { depth: r * 0.6, bevelEnabled: false, steps: 1 });
    g.translate(0, 0, -r * 0.3);
    return g;
  }
  function shardGeo(c, r, h) {    // 테마별 파편: 얼음=육각 수정, 번개=번개 조각, 화염=납작한 팔면체 칼날
    if (c.ice) return crystalGeo(r, h);
    if (c.bolt) return boltGeo(r, h);
    var g = new THREE.OctahedronGeometry(r, 0);
    g.scale(1, h / (2 * r), 0.55);
    return g;
  }

  // ------------------------------------------------------------------
  // Blade — 양날, 육각 단면 (가운데 평면 + 양쪽 날)
  //   화염: 잎사귀형 윤곽 + 불꽃 물결날
  //   얼음: 곧게 좁아지는 윤곽 + 칼끝을 향한 서릿발 톱니 + 긴 바늘 끝
  //   번개: 폭이 고른 윤곽 + 지그재그로 꺾이는 중심선
  // ------------------------------------------------------------------
  function bladeHalfWidth(t, c) {
    var w, tip;
    if (c.ice) {
      w = 0.13 + 0.075 * c.swell * (1 - t * 0.8);
      if (c.wave > 0) w += 0.06 * c.wave * ((t * 7) % 1) * smooth(0.14, 0.22, t) * (1 - smooth(0.66, 0.72, t));
    } else if (c.bolt) {
      w = 0.15 + 0.07 * c.swell * (1 - t * 0.55);
    } else {
      w = 0.165 + 0.12 * c.swell * Math.exp(-Math.pow((t - 0.58) / 0.26, 2));
      w += 0.024 * c.wave * Math.sin(t * Math.PI * 10) * (1 - smooth(0.7, 0.85, t)) * smooth(0.12, 0.2, t);
    }
    w -= 0.06 * c.notch * Math.exp(-Math.pow((t - 0.09) / 0.035, 2));            // 리카소 홈
    if (c.lug) w += 0.1 * c.lug * Math.exp(-Math.pow((t - 0.17) / 0.022, 2));    // 초월: 갈고리 돌기
    tip = t > c.tipStart ? Math.pow(1 - (t - c.tipStart) / (1 - c.tipStart), 0.85) : 1;
    return Math.max(w * tip, 0.003);
  }
  function bladeShift(t, c) {     // 번개: 칼날 중심선의 좌우 꺾임 (다른 테마는 0)
    if (!c.bolt || !c.wave) return 0;
    var p = (t * 4.5) % 1, tri = p < 0.5 ? p * 4 - 1 : 3 - p * 4;
    return 0.07 * c.wave * tri * smooth(0.1, 0.24, t) * (1 - smooth(0.72, 0.9, t));
  }
  function bladeThickness(t, c) {
    var tip = t > c.tipStart ? Math.max(1 - (t - c.tipStart) / (1 - c.tipStart), 0.12) : 1;
    return (c.ice ? 0.07 : 0.06) * (1 - 0.55 * t) * tip;
  }
  function bladeRing(t, c) {
    var w = bladeHalfWidth(t, c), th = bladeThickness(t, c), f = w * c.flat, y = t * c.length, x = bladeShift(t, c);
    return [[x - w, y, 0], [x - f, y, th], [x + f, y, th], [x + w, y, 0], [x + f, y, -th], [x - f, y, -th]];
  }

  function buildBladeGeometry(c) {
    var N = 168, flat = { p: [], uv: [] }, bevel = { p: [], uv: [] };
    function v(dst, pt, t) { dst.p.push(pt[0], pt[1], pt[2]); dst.uv.push(pt[0] / 0.7 + 0.5, t * 2); }
    for (var i = 0; i < N; i++) {
      var t0 = i / N, t1 = (i + 1) / N, A = bladeRing(t0, c), B = bladeRing(t1, c);
      for (var k = 0; k < 6; k++) {
        var k2 = (k + 1) % 6, dst = (k === 1 || k === 4) ? flat : bevel;
        v(dst, A[k], t0); v(dst, A[k2], t0); v(dst, B[k2], t1);
        v(dst, A[k], t0); v(dst, B[k2], t1); v(dst, B[k], t1);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(flat.p.concat(bevel.p), 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(flat.uv.concat(bevel.uv), 2));
    geo.addGroup(0, flat.p.length / 3, 0);                       // 0: 칼몸
    geo.addGroup(flat.p.length / 3, bevel.p.length / 3, 1);      // 1: 날
    geo.computeVertexNormals();
    return geo;
  }

  function buildCoreGeometry(c) {  // 칼몸 평면 위에 얹는 발광 맥 (앞/뒤)
    var N = 80, p = [], uv = [], t0 = 0.12, t1 = c.ice ? 0.86 : 0.93, fr = c.flat * (c.ice ? 1.6 : (c.bolt ? 1.5 : 0.9));
    for (var s = -1; s <= 1; s += 2) {
      for (var i = 0; i < N; i++) {
        var ta = t0 + (t1 - t0) * i / N, tb = t0 + (t1 - t0) * (i + 1) / N;
        var fa = bladeHalfWidth(ta, c) * fr, fb = bladeHalfWidth(tb, c) * fr;
        var za = s * (bladeThickness(ta, c) + 0.005), zb = s * (bladeThickness(tb, c) + 0.005);
        var ya = ta * c.length, yb = tb * c.length, xa = bladeShift(ta, c), xb = bladeShift(tb, c);
        p.push(xa - fa, ya, za, xa + fa, ya, za, xb + fb, yb, zb, xa - fa, ya, za, xb + fb, yb, zb, xb - fb, yb, zb);
        uv.push(0, ta * 2.5, 1, ta * 2.5, 1, tb * 2.5, 0, ta * 2.5, 1, tb * 2.5, 0, tb * 2.5);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return geo;
  }

  // ------------------------------------------------------------------
  // Guard (Shape 돌출)
  //   화염: 칼끝 쪽으로 휘어 올라간 뿔      얼음: 손잡이 쪽으로 젖혀진 날개
  //   번개: 꺾이며 솟는 번개 모양 뿔
  // ------------------------------------------------------------------
  function buildGuardGeometry(c) {
    var hl = c.hornLen, d = c.hornRise, half;
    if (c.ice) {
      half = [[0, -0.14], [0.16, -0.12], [hl * 0.55, -0.10 - d * 0.45], [hl, -0.05 - d],
        [hl * 0.6, 0.08 - d * 0.2], [0.3, 0.16], [0.17, 0.2], [0.11, 0.34], [0, 0.38]];
    } else if (c.bolt) {
      half = [[0, -0.15], [0.2, -0.13], [hl * 0.5, -0.1 - d * 0.3], [hl * 0.62, d * 0.1], [hl, 0.05 + d * 0.9],
        [hl * 0.55, 0.14 + d * 0.2], [hl * 0.45, 0.05], [0.2, 0.16], [0.13, 0.30], [0, 0.33]];
    } else {
      half = [[0, -0.16], [0.2, -0.13], [hl * 0.62, -0.02 + d * 0.1], [hl, d],
        [hl * 0.68, 0.10 + d * 0.35], [0.36, 0.12], [0.2, 0.16], [0.13, 0.30], [0, 0.33]];
    }
    var shape = new THREE.Shape();
    shape.moveTo(half[0][0], half[0][1]);
    for (var i = 1; i < half.length; i++) shape.lineTo(half[i][0], half[i][1]);
    for (var j = half.length - 2; j >= 1; j--) shape.lineTo(-half[j][0], half[j][1]);
    shape.closePath();
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.12, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 1, steps: 1
    });
    geo.translate(0, 0, -0.06);
    return geo;
  }

  // 초월(+11~): 본 가드 뒤로 겹쳐지는 얇은 바깥 날개 가드
  //   화염: 아래에서 바깥으로 뻗어 오르는 칼날   얼음: 위로 치솟는 긴 가시 (본 가드와 X 자)
  //   번개: 아래로 내리꽂히는 톱니 날개
  function buildOuterGuardGeometry(c) {
    var hl = c.hornLen, v = c.v, half = c.ice
      ? [[0, -0.05], [0.3, -0.02], [hl * 0.9, 0.2], [hl * 1.35, 0.6 + 0.3 * v], [hl * 0.72, 0.36], [0.28, 0.22], [0, 0.2]]
      : (c.bolt
        ? [[0, -0.22], [hl * 0.7, -0.3], [hl * 0.95, -0.12], [hl * 1.6, -0.3 - 0.3 * v], [hl * 1.1, 0.02], [hl * 0.8, -0.08], [0.3, 0], [0, 0.02]]
        : [[0, -0.2], [hl * 0.8, -0.26], [hl * 1.5, 0.35 * v], [hl * 0.98, -0.05], [0.3, 0], [0, 0.02]]);
    var shape = new THREE.Shape();
    shape.moveTo(half[0][0], half[0][1]);
    for (var i = 1; i < half.length; i++) shape.lineTo(half[i][0], half[i][1]);
    for (var j = half.length - 2; j >= 1; j--) shape.lineTo(-half[j][0], half[j][1]);
    shape.closePath();
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1, steps: 1
    });
    geo.translate(0, 0, -0.025);
    return geo;
  }

  // 초월(+15~): 칼날을 나선으로 휘감는 띠 (세로로 선 리본, 양끝은 정점 색으로 사라진다)
  function buildRibbonGeometry(L, phase, turns) {
    var N = 240, p = [], uv = [], col = [], idx = [];
    for (var i = 0; i <= N; i++) {
      var s = i / N, a = phase + s * turns * Math.PI * 2, r = 0.5 * (1 - 0.6 * s) + 0.1;
      var y = 0.15 + s * (L * 1.02 - 0.15), x = Math.cos(a) * r, z = Math.sin(a) * r;
      var w = 0.045 + 0.05 * Math.sin(Math.PI * s), f = Math.pow(Math.sin(Math.PI * s), 0.6);
      p.push(x, y - w, z, x, y + w, z); uv.push(s * 6, 0, s * 6, 1); col.push(f, f, f, f, f, f);
      if (i < N) { var b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    return geo;
  }

  // ------------------------------------------------------------------
  // Grip — 가운데가 살짝 부푼 손잡이 + 나선 감개
  // ------------------------------------------------------------------
  var GRIP_LEN = 1.0;
  function gripRadius(t) { return 0.07 + 0.02 * Math.sin(Math.PI * t); }

  class Helix extends THREE.Curve {
    constructor(dir, phase, turns) { super(); this.dir = dir; this.phase = phase; this.turns = turns; }
    getPoint(t, target) {
      var a = this.dir * t * this.turns * Math.PI * 2 + this.phase, r = gripRadius(t) + 0.006;
      return (target || new THREE.Vector3()).set(Math.cos(a) * r, -t * GRIP_LEN, Math.sin(a) * r);
    }
  }

  // ------------------------------------------------------------------
  // 공통 handle (절차적 검 / GLB 검 모두 같은 인터페이스)
  // ------------------------------------------------------------------
  var EXPLODE = { blade: 0.55, guard: 0, grip: -0.4, pommel: -0.8 };

  function makeHandle(group, parts, config, onUpdate) {
    var base = {};
    Object.keys(parts).forEach(function (k) { if (parts[k]) base[k] = parts[k].position.y; });
    return {
      group: group, parts: parts, level: config.level, theme: config.theme, config: config,
      update: function (time, explode) {
        var e = explode || 0;
        for (var k in base) parts[k].position.y = base[k] + EXPLODE[k] * e;
        if (onUpdate) onUpdate(time);
      },
      dispose: function () {
        group.traverse(function (o) {
          if (o.geometry) o.geometry.dispose();
          if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { m.dispose(); });
        });
      }
    };
  }

  // ------------------------------------------------------------------
  // createSword — 절차적 검 생성
  // ------------------------------------------------------------------
  function createSword(level, themeId) {
    var c = getConfig(themeId || 'fire', level), th = c.def, k = c.level, u = c.u, ice = c.ice, bolt = c.bolt;
    if (c.singularity && global.SingularitySword) { // +25 특이점검: 컷신과 같은 모델을 쓴다
      var sg = global.SingularitySword.build({ scale: 1 });
      sg.set({ form: 1, ring: 1, runes: 1, power: 0.3 });
      sg.group.traverse(function (o) { if (o.isMesh && !o.userData.noShadow && !o.material.transparent) { o.castShadow = true; o.receiveShadow = true; } });
      return makeHandle(sg.group, sg.parts, c, function (t) { sg.update(t); });
    }
    if (c.lucid && global.LucidSword) {             // +24 자각몽의 양날검: 컷신과 같은 모델을 쓴다 (손잡이가 가운데라 뷰어의 회전축에 맞춰 올려 놓는다)
      var ls = global.LucidSword.build({ scale: 1.75 }), lw = new THREE.Group();
      ls.group.position.y = 1.0; lw.add(ls.group); ls.set({ runes: 1, power: 0.7, core: 1 });
      lw.traverse(function (o) { if (o.isMesh && !o.userData.noShadow && !o.material.transparent) { o.castShadow = true; o.receiveShadow = true; } });
      return makeHandle(lw, ls.parts, c, function (t) { ls.update(t); });
    }
    if (c.illusionary && global.IllusionarySword) { // +23 환상검: 컷신과 같은 모델을 쓴다
      var is = global.IllusionarySword.build({ scale: 2.45 });
      is.set({ form: 1, power: 1, glitch: 0.35, core: 1 });
      is.group.traverse(function (o) { if (o.isMesh && !o.userData.noShadow && !o.material.transparent) { o.castShadow = true; o.receiveShadow = true; } });
      return makeHandle(is.group, is.parts, c, function (t) { is.update(t); });
    }
    if (c.apostolos && global.ApostolosSword) {     // +22 사도검: 컷신과 같은 모델을 쓴다
      var as = global.ApostolosSword.build({ scale: 2.45 });
      as.set({ form: 1, red: 1, blue: 1, gold: 1, core: 0.8, pulse: 0 });
      as.group.traverse(function (o) { if (o.isMesh && !o.userData.noShadow && !o.material.transparent) { o.castShadow = true; o.receiveShadow = true; } });
      return makeHandle(as.group, as.parts, c, function (t) { as.update(t); });
    }
    if (c.radiance && global.RadianceSword) {       // +21 신검: 컷신과 같은 모델을 쓴다
      var rs = global.RadianceSword.build({ scale: 2.6 });
      rs.set({ charge: 1, core: 1, power: 1 });
      rs.group.traverse(function (o) { if (o.isMesh && !o.userData.noShadow && !o.material.transparent) { o.castShadow = true; o.receiveShadow = true; } });
      return makeHandle(rs.group, rs.parts, c, function (t) { rs.update(t); });
    }
    var rock = rockTexture(), glowCol = c.glowColor, DS = THREE.DoubleSide;
    var group = new THREE.Group(); group.name = 'Sword';
    var animated = [];   // 프레임마다 호출할 함수들

    // ---- 재질 ----
    var bodyMat = new THREE.MeshStandardMaterial({
      color: c.body, metalness: c.metal, roughness: Math.min(1, c.rough + 0.15),
      roughnessMap: rock, bumpMap: rock, bumpScale: 0.012, side: DS
    });
    var edgeEm = c.glow * (ice ? 0.14 : 0.18), edgeMat;
    if (ice) {                 // 단계가 오를수록 금속 → 투명한 얼음
      var tr = smooth(2, 7, k) * 0.72;
      edgeMat = new THREE.MeshPhysicalMaterial({
        color: c.edge, metalness: c.metal * (1 - tr / 0.72 * 0.9), roughness: Math.max(0.05, c.rough * 0.45),
        transmission: tr, thickness: 0.45, ior: 1.31, attenuationColor: glowCol, attenuationDistance: 1.2,
        clearcoat: u, clearcoatRoughness: 0.12, envMapIntensity: 1.5,
        emissive: th.emissive, emissiveIntensity: edgeEm, flatShading: true, side: DS
      });
    } else {
      edgeMat = new THREE.MeshStandardMaterial({
        color: c.edge, metalness: Math.min(1, c.metal + 0.08), roughness: c.rough * 0.7,
        emissive: th.emissive, emissiveIntensity: edgeEm, flatShading: true, side: DS
      });
    }
    var guardMat = new THREE.MeshStandardMaterial({
      color: c.guard, metalness: c.metal, roughness: c.rough, bumpMap: rock, bumpScale: 0.01, flatShading: true, side: DS
    });
    var trimMat = new THREE.MeshStandardMaterial({
      color: c.trim, metalness: Math.min(1, c.metal + 0.08), roughness: c.rough * 0.8,
      emissive: th.emissive, emissiveIntensity: c.glow * 0.1, flatShading: true, side: DS
    });
    var gemMat = new THREE.MeshStandardMaterial({
      color: k === 0 ? th.gemDull : th.gem, metalness: 0.1, roughness: 0.15,
      emissive: th.gemEmissive, emissiveIntensity: c.glow * 1.3, flatShading: true, side: DS
    });
    var gripMat = new THREE.MeshStandardMaterial({ color: th.grip, metalness: 0.15, roughness: 0.85, bumpMap: rock, bumpScale: 0.02, side: DS });
    var wrapMat = new THREE.MeshStandardMaterial({
      color: c.wrap, metalness: ice ? 0.7 : 0.35, roughness: ice ? 0.3 : 0.55, emissive: th.emissive, emissiveIntensity: c.glow * 0.06
    });
    var lineMat = new THREE.MeshBasicMaterial({ color: glowCol.clone().multiplyScalar(Math.min(1, 0.4 + c.glow * 0.5)), toneMapped: false });
    function glowSprite(opacity, sx, sy) {
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: glowCol, transparent: true, opacity: opacity,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      sp.scale.set(sx, sy, 1);
      return sp;
    }
    function fx(mesh) { mesh.userData.noShadow = true; return mesh; }

    // ================= Blade =================
    var blade = new THREE.Mesh(buildBladeGeometry(c), [bodyMat, edgeMat]);
    blade.name = 'Blade'; blade.position.y = 0.05;
    group.add(blade);
    var L = c.length;

    if (c.glow > 0) {
      var vein = veinTexture(c.theme);
      var coreMat = new THREE.MeshBasicMaterial({
        map: vein, color: glowCol.clone(), transparent: true, blending: THREE.AdditiveBlending,
        depthWrite: false, side: DS, toneMapped: false
      });
      blade.add(fx(new THREE.Mesh(buildCoreGeometry(c), coreMat)));
      animated.push(function (t) {
        var pulse = ice ? 0.88 + 0.12 * Math.sin(t * 1.3) : (bolt
          ? 0.78 + 0.22 * Math.abs(Math.sin(t * 7.3) * Math.sin(t * 4.1)) : 0.8 + 0.2 * Math.sin(t * 2.4));
        coreMat.color.copy(glowCol).multiplyScalar(Math.min(1.6, 0.3 + c.glow) * pulse);
        edgeMat.emissiveIntensity = edgeEm * pulse;
        gemMat.emissiveIntensity = c.glow * 1.3 * (0.85 + 0.15 * Math.sin(t * 3.1));
        vein.offset.y = ice ? Math.sin(t * 0.25) * 0.03 : (bolt ? Math.floor(t * 5) * 0.137 : -t * 0.06);   // 용암은 흐르고, 성에는 일렁이고, 번개는 튄다
      });

      [0.25, 0.5, 0.75].forEach(function (f) {      // 후광
        var sp = glowSprite(0.075 * c.glow, 1.1, 1.5); sp.position.set(0, L * f, 0); blade.add(sp);
      });
      [-1, 1].forEach(function (s) {                 // 칼날이 주변을 실제로 비추는 빛
        var pl = new THREE.PointLight(glowCol, c.glow * 0.5, 5, 2);
        pl.position.set(0, L * 0.5, s * 0.7);
        blade.add(pl);
        animated.push(function (t) { pl.intensity = c.glow * 0.5 * (0.85 + 0.15 * Math.sin(t * 2.4 + s)); });
      });
    }

    if (c.aura) {              // 칼날을 감싸는 기운
      var aura = fx(new THREE.Mesh(blade.geometry, new THREE.MeshBasicMaterial({
        color: glowCol, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.BackSide, toneMapped: false
      })));
      var ak = c.kb - 8, aw = 1.2 + 0.08 * ak;
      aura.scale.set(aw, 1.01, 2.6 + 0.3 * ak);
      blade.add(aura);
      animated.push(function (t) { aura.material.opacity = 0.05 + 0.02 * ak + 0.03 * Math.sin(t * 3.3); });
    }

    if (c.arcs) {              // 번개: 칼날을 타고 튀는 전류 (십자 리본, 수시로 모양이 바뀐다)
      var AN = 9, arcMat = new THREE.MeshBasicMaterial({
        color: glowCol.clone().lerp(new THREE.Color(0xffffff), 0.45), transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false, side: DS, toneMapped: false
      });
      for (var ai = 0; ai < c.arcs; ai++) (function (ai) {
        var ap = new Float32Array(AN * 4 * 3), idx = [];
        for (var s = 0; s < 2; s++) for (var q = 0; q < AN - 1; q++) { var b = (s * AN + q) * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
        var ag = new THREE.BufferGeometry();
        ag.setAttribute('position', new THREE.BufferAttribute(ap, 3)); ag.setIndex(idx);
        var am = fx(new THREE.Mesh(ag, arcMat)); am.frustumCulled = false; am.visible = false;
        blade.add(am);
        var last = -1;
        animated.push(function (t) {
          var tick = Math.floor(t * 11 + ai * 0.37);
          if (tick === last) return;
          last = tick;
          var base = tick * 3.17 + ai * 37.7, h = function (j) { return hash(base + j * 6.13); };
          am.visible = h(0) < 0.62;
          if (!am.visible) return;
          var y0 = L * (0.04 + 0.7 * h(1)), len = 0.5 + 0.9 * h(2), a = h(3) * 6.283, rad = 0.14 + 0.24 * h(4);
          for (var q = 0; q < AN; q++) {
            var f = q / (AN - 1), env = Math.sin(Math.PI * f), ang = a + (h(10 + q) - 0.5) * 1.6;
            var rr = (0.05 + rad * env) * (0.6 + 0.8 * h(30 + q)), w = 0.004 + 0.012 * env;
            var x = Math.cos(ang) * rr, y = Math.min(L * 1.03, y0 + f * len + (h(50 + q) - 0.5) * 0.06), z = Math.sin(ang) * rr;
            var o = q * 6;
            ap[o] = x - w; ap[o + 1] = y; ap[o + 2] = z; ap[o + 3] = x + w; ap[o + 4] = y; ap[o + 5] = z;
            o += AN * 6;
            ap[o] = x; ap[o + 1] = y; ap[o + 2] = z - w; ap[o + 3] = x; ap[o + 4] = y; ap[o + 5] = z + w;
          }
          ag.attributes.position.needsUpdate = true;
        });
      })(ai);
    }

    if (c.particles > 0) {     // 화염: 피어오르는 불티 / 얼음: 내려앉는 눈송이 / 번개: 사방으로 튀는 스파크
      var r = rng(100 + k), n = c.particles, pos = new Float32Array(n * 3), seed = [], spread = ice ? 1.5 : 0.9;
      for (var i = 0; i < n; i++) seed.push([(r() - 0.5) * spread, (r() - 0.5) * spread * 0.6, (ice ? 0.04 : 0.08) + r() * (ice ? 0.07 : 0.16), r()]);
      var pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      var points = new THREE.Points(pg, new THREE.PointsMaterial({
        map: glowTexture(), color: glowCol, size: ice ? 0.07 : 0.085, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
      }));
      points.frustumCulled = false; fx(points);
      blade.add(points);
      var H = L + 0.7;
      animated.push(function (t) {
        for (var i = 0; i < n; i++) {
          var s = seed[i];
          if (bolt) {          // 칼날 위 임의의 지점에서 튀어나와 바깥으로 흩어진다
            var q = s[3] + t * s[2] * 6, cyc = Math.floor(q), e = 1 - Math.pow(1 - (q - cyc), 2);
            var h1 = hash(i * 1.37 + cyc * 7.13), h2 = hash(i * 2.71 + cyc * 3.31);
            var sr = 0.06 + e * (0.25 + 0.55 * h2), sa = h2 * 6.283 * 5;
            pos[i * 3] = Math.cos(sa) * sr; pos[i * 3 + 1] = h1 * H + e * (h2 - 0.5) * 0.3; pos[i * 3 + 2] = Math.sin(sa) * sr;
            continue;
          }
          var f = (s[3] + t * s[2]) % 1, shrink = ice ? 1 : 1 - f * 0.5;
          pos[i * 3] = s[0] * shrink + Math.sin(t * (ice ? 0.9 : 2) + s[3] * 40) * (ice ? 0.1 : 0.05);
          pos[i * 3 + 1] = (ice ? 1 - f : f) * H;
          pos[i * 3 + 2] = s[1] * shrink + Math.cos(t * (ice ? 0.8 : 1.7) + s[3] * 31) * (ice ? 0.1 : 0.05);
        }
        pg.attributes.position.needsUpdate = true;
      });
    }

    if (c.halo) {              // 칼날 밑동을 도는 고리
      var halo = new THREE.Group(); halo.position.y = 0.62; blade.add(halo);
      var hring = fx(new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.011, 6, 64), lineMat));
      hring.rotation.x = Math.PI / 2; halo.add(hring);
      for (var hi = 0; hi < 6; hi++) {
        var hs = new THREE.Mesh(shardGeo(c, 0.028, 0.2), trimMat), ha = hi / 6 * Math.PI * 2;
        hs.position.set(Math.cos(ha) * 0.5, 0, Math.sin(ha) * 0.5);
        halo.add(hs);
      }
      animated.push(function (t) { halo.rotation.y = t * 0.8; halo.rotation.x = 0.12 * Math.sin(t * 0.7); });
    }

    if (c.orbit > 0) {         // 칼날 둘레를 도는 파편
      var ro = rng(300 + k);
      for (var oi = 0; oi < c.orbit; oi++) (function (oi) {
        var m = new THREE.Mesh(shardGeo(c, 0.04 + ro() * 0.025, 0.26 + ro() * 0.2), edgeMat);
        var a0 = oi / c.orbit * Math.PI * 2, rad = 0.52 + ro() * 0.22, y0 = L * (0.3 + 0.55 * ro()), sp = 0.5 + ro() * 0.5, ph = ro() * 6;
        m.rotation.z = (ro() - 0.5) * 0.6;
        blade.add(m);
        animated.push(function (t) {
          var a = a0 + t * sp;
          m.position.set(Math.cos(a) * rad, y0 + Math.sin(t * 1.3 + ph) * 0.12, Math.sin(a) * rad);
          m.rotation.y = -a + t * 0.6;
        });
      })(oi);
    }

    if (c.sigil) {             // +10: 칼날 중단을 감싸는 태초의 문양
      var sigil = new THREE.Group(); sigil.position.y = L * 0.42; blade.add(sigil);
      [0.95, 0.8].forEach(function (rad, idx) {
        var ring = fx(new THREE.Mesh(new THREE.TorusGeometry(rad, idx ? 0.008 : 0.014, 6, ice ? 6 : (bolt ? 4 : 96)), lineMat));
        ring.rotation.x = Math.PI / 2; if (idx) ring.rotation.z = bolt ? Math.PI / 4 : Math.PI / 6;
        sigil.add(ring);
      });
      var sn = ice ? 6 : 8;
      for (var si = 0; si < sn; si++) {
        var pivot = new THREE.Object3D(); pivot.rotation.y = si / sn * Math.PI * 2;
        var spike = new THREE.Mesh(shardGeo(c, 0.035, 0.36), edgeMat);
        spike.position.x = 1.05; spike.rotation.z = Math.PI / 2;
        var dot = new THREE.Mesh(new THREE.OctahedronGeometry(0.035, 0), gemMat);
        dot.position.x = 0.8; pivot.rotation.y += 0;
        pivot.add(spike); pivot.add(dot); sigil.add(pivot);
      }
      animated.push(function (t) { sigil.rotation.y = -t * 0.35; sigil.rotation.z = 0.08 * Math.sin(t * 0.5); });
    }

    // ================= Guard =================
    var guard = new THREE.Mesh(buildGuardGeometry(c), guardMat);
    guard.name = 'Guard';
    group.add(guard);

    var gem = new THREE.Mesh(ice ? crystalGeo(0.13, 0.42) : new THREE.OctahedronGeometry(0.14, 0), gemMat);
    if (ice) gem.scale.set(1, 1, 1.1); else gem.scale.set(0.95, 1.25, 1.05);
    gem.position.y = 0.03;
    guard.add(gem);
    [-1, 1].forEach(function (s) {
      var ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 6, 6), trimMat);
      ring.position.set(0, 0.03, s * 0.095); ring.rotation.z = Math.PI / 6;
      guard.add(ring);
    });
    if (c.glow > 0) {
      var gs = glowSprite(0.22 * Math.min(1.2, c.glow), 0.9, 0.9); gs.position.y = 0.03; guard.add(gs);
    }
    if (c.spikes) {
      [-1, 1].forEach(function (s) {
        if (ice) {             // 가드 위로 자라난 서리 수정
          [[0.5, 0.34, 0.5], [0.72, 0.24, 0.85]].forEach(function (d, di) {
            if (di === 1 && k < 6) return;
            var cr = new THREE.Mesh(crystalGeo(0.04, d[1] + 0.1 * u), edgeMat);
            var gx = c.hornLen * d[0];
            cr.position.set(s * gx, 0.1 - c.hornRise * 0.35 * d[0] + d[1] * 0.3, 0);
            cr.rotation.z = -s * d[2];
            guard.add(cr);
          });
        } else {               // 아래로 뻗은 보조 가시
          var sp = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 4), trimMat);
          sp.position.set(s * c.hornLen * 0.6, -0.13, 0);
          sp.rotation.z = Math.PI + s * 0.55;
          guard.add(sp);
        }
      });
    }
    for (var fi = 0; fi < c.fangs; fi++) (function (fi) {     // 칼날 양옆에 떠 있는 호위 칼날
      [-1, 1].forEach(function (s) {
        var h = fi === 0 ? 0.8 : 0.52;
        var fang = new THREE.Mesh(shardGeo(c, fi === 0 ? 0.075 : 0.055, h), edgeMat);
        var fx0 = fi === 0 ? 0.44 : 0.68, fy0 = fi === 0 ? 0.74 : 0.5;
        fang.position.set(s * fx0, fy0, 0); fang.rotation.z = -s * (fi === 0 ? 0.1 : 0.28);
        guard.add(fang);
        animated.push(function (t) {
          fang.position.y = fy0 + 0.05 * Math.sin(t * 1.6 + s + fi * 2);
          fang.rotation.y = t * (ice ? 0.5 : 0.9) * s;
        });
      });
    })(fi);

    // ================= Grip =================
    var prof = [];
    for (var j = 14; j >= 0; j--) prof.push(new THREE.Vector2(gripRadius(j / 14), -(j / 14) * GRIP_LEN));
    var grip = new THREE.Mesh(new THREE.LatheGeometry(prof, 18), gripMat);
    grip.name = 'Grip'; grip.position.y = -0.15;
    group.add(grip);
    (ice ? [[1, 0, 9]] : [[1, 0, 7], [-1, Math.PI, 7]]).forEach(function (h) {
      grip.add(new THREE.Mesh(new THREE.TubeGeometry(new Helix(h[0], h[1], h[2]), 200, ice ? 0.011 : 0.013, 6, false), wrapMat));
    });
    if (c.bands) {
      (ice ? [-0.05, -0.35, -0.65, -GRIP_LEN + 0.05] : [-0.05, -GRIP_LEN + 0.05]).forEach(function (y) {
        var band = new THREE.Mesh(new THREE.TorusGeometry(gripRadius(-y / GRIP_LEN) + 0.008, 0.022, 6, ice ? 6 : 8), trimMat);
        band.rotation.x = Math.PI / 2; band.position.y = y;
        grip.add(band);
      });
    }

    // ================= Pommel =================
    var pommel;
    if (c.pommel === 0) {
      pommel = new THREE.Mesh(ice ? new THREE.CylinderGeometry(0.12, 0.09, 0.2, 6) : new THREE.IcosahedronGeometry(0.14, 0), guardMat);
    } else {
      pommel = new THREE.Mesh(ice ? crystalGeo(0.13, 0.5) : new THREE.OctahedronGeometry(0.14, 0), guardMat);
      var sy = ice ? 1 : 1.7;
      pommel.scale.set(1, sy, 1);
      var pr = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.026, 6, ice ? 6 : 8), trimMat);
      pr.rotation.x = Math.PI / 2; pr.scale.set(1, 1, 1 / sy);
      pommel.add(pr);
      if (c.pommel === 2) {    // 화염: 발톱 왕관 / 얼음: 수정 다발 + 보석
        var cn = ice ? 3 : 4;
        for (var q = 0; q < cn; q++) {
          var pv = new THREE.Object3D(); pv.rotation.y = q * Math.PI * 2 / cn + Math.PI / 4;
          pv.scale.set(1, 1 / sy, 1);
          var claw = new THREE.Mesh(ice ? crystalGeo(0.035, 0.3) : new THREE.ConeGeometry(0.035, 0.24, 4), ice ? edgeMat : trimMat);
          claw.position.set(0.15, -0.06, 0); claw.rotation.z = Math.PI + 0.6;
          pv.add(claw); pommel.add(pv);
        }
        var ember = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), gemMat);
        ember.position.y = ice ? -0.3 : -0.2; pommel.add(ember);
      }
    }
    pommel.name = 'Pommel'; pommel.position.y = -0.15 - GRIP_LEN - (ice && c.pommel ? 0.14 : 0.1);
    group.add(pommel);

    // ================= 초월 단계 (+11 ~ +20) =================
    // 0~10강의 형상 위에 한 단계마다 새 요소가 하나씩 더해진다.
    if (k > 10) {
      var accentLine = new THREE.MeshBasicMaterial({ color: c.accent, toneMapped: false });
      function energyMat(color, opacity, em) {          // 반투명 기운 재질 (영체 칼날 / 날개)
        return new THREE.MeshStandardMaterial({
          color: new THREE.Color(color).multiplyScalar(0.3), emissive: color, emissiveIntensity: em,
          metalness: 0, roughness: 1, envMapIntensity: 0, toneMapped: false,   // 톤매핑을 빼야 색이 탁해지지 않는다
          transparent: true, opacity: opacity, depthWrite: false, side: DS, flatShading: true
        });
      }

      // +11 이중 가드
      if (c.outerGuard) guard.add(new THREE.Mesh(buildOuterGuardGeometry(c), trimMat));

      // +12 폼멜 아래로 늘어선 파편 꼬리
      if (c.tail) {
        var tailRoot = new THREE.Object3D(); tailRoot.scale.set(1, 1 / pommel.scale.y, 1); pommel.add(tailRoot);
        for (var ti = 0; ti < c.tail; ti++) (function (i) {
          var f = i / c.tail, y0 = -(0.45 + i * 0.17);
          var m = new THREE.Mesh(shardGeo(c, 0.05 * (1 - f * 0.55), 0.2 * (1 - f * 0.4)), i % 2 ? trimMat : edgeMat);
          tailRoot.add(m);
          animated.push(function (t) {
            m.position.set(Math.sin(t * 1.4 - i * 0.7) * 0.03 * (i + 1), y0 + Math.sin(t * 2 + i) * 0.015, Math.cos(t * 1.1 - i * 0.7) * 0.02 * (i + 1));
            m.rotation.y = t * 1.2 + i;
          });
        })(ti);
      }

      // +13 영체의 쌍검 (본 칼날의 형상을 그대로 본뜬 반투명 칼날)
      if (c.spectral) {
        var ghostMat = energyMat(c.accent, 0.4, 1.0);
        [-1, 1].forEach(function (s) {
          var g = fx(new THREE.Mesh(blade.geometry, ghostMat));
          g.scale.set(0.5, 0.56, 0.6);
          guard.add(g);
          animated.push(function (t) {
            g.position.set(s * (0.95 + 0.03 * Math.sin(t * 1.3 + s)), 0.28 + 0.05 * Math.sin(t * 1.1 + s * 2), 0);
            g.rotation.z = -s * (0.3 + 0.03 * Math.sin(t * 0.9));
          });
        });
        animated.push(function (t) { ghostMat.opacity = 0.62 + 0.12 * Math.sin(t * 2.1); });
      }

      // +14 칼날을 따라 층층이 뜬 고리 (+17 에서 세 겹)
      [[0.62, 0.46], [0.8, 0.34], [0.94, 0.2]].slice(0, c.rings).forEach(function (d, i) {
        var rg = new THREE.Group(); rg.position.y = L * d[0]; blade.add(rg);
        var tor = fx(new THREE.Mesh(new THREE.TorusGeometry(d[1], 0.009, 6, 64), accentLine));
        tor.rotation.x = Math.PI / 2; rg.add(tor);
        for (var q = 0; q < 4; q++) {
          var m = new THREE.Mesh(shardGeo(c, 0.02, 0.13), trimMat), a = q * Math.PI / 2;
          m.position.set(Math.cos(a) * d[1], 0, Math.sin(a) * d[1]); rg.add(m);
        }
        var dir = i % 2 ? 1 : -1;
        animated.push(function (t) { rg.rotation.y = dir * t * (1.1 + i * 0.4); rg.rotation.z = 0.1 * Math.sin(t * 0.8 + i * 2); });
      });

      // +15 칼날을 휘감는 나선 띠 (+18 에서 세 가닥)
      if (c.ribbons) {
        var streak = streakTexture(), rib = new THREE.Group(); blade.add(rib);
        for (var ri = 0; ri < c.ribbons; ri++) {
          rib.add(fx(new THREE.Mesh(buildRibbonGeometry(L, ri / c.ribbons * Math.PI * 2, 2.5), new THREE.MeshBasicMaterial({
            map: streak, color: ri % 2 ? c.accent2 : c.accent, vertexColors: true, transparent: true,
            blending: THREE.AdditiveBlending, depthWrite: false, side: DS, toneMapped: false
          }))));
        }
        animated.push(function (t) { rib.rotation.y = t * (ice ? 0.7 : 1.3); streak.offset.x = -t * 0.35; });
      }

      // +16 검 뒤로 펼쳐지는 마법진 (+20 에서 바깥 층 추가)
      if (c.mandala) {
        var man = new THREE.Group(); man.position.y = L * 0.3; blade.add(man);
        var R = 1.3, segs = ice ? 3 : (bolt ? 5 : 4), inner = new THREE.Group(); man.add(inner);
        var ringMesh = function (rad, tube, seg, rotZ) {
          var m = fx(new THREE.Mesh(new THREE.TorusGeometry(rad, tube, 5, seg), accentLine));
          m.rotation.z = rotZ || 0; return m;
        };
        man.add(ringMesh(R, 0.013, 96)); man.add(ringMesh(R * 0.9, 0.006, 96));
        inner.add(ringMesh(R * 0.9, 0.009, segs, 0)); inner.add(ringMesh(R * 0.9, 0.009, segs, Math.PI / segs));
        inner.add(ringMesh(R * 0.5, 0.006, 64));
        var tickGeo = new THREE.BoxGeometry(0.012, 0.09, 0.012);
        for (var tq = 0; tq < 24; tq++) {
          var tk = fx(new THREE.Mesh(tickGeo, accentLine)), ta = tq / 24 * Math.PI * 2;
          tk.position.set(Math.cos(ta) * R * 0.95, Math.sin(ta) * R * 0.95, 0); tk.rotation.z = ta - Math.PI / 2;
          man.add(tk);
        }
        for (var gq = 0; gq < segs * 2; gq++) {
          var mg = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), gemMat), ga = gq / (segs * 2) * Math.PI * 2;
          mg.position.set(Math.cos(ga) * R * 0.9, Math.sin(ga) * R * 0.9, 0); inner.add(mg);
        }
        var outer = null;
        if (c.mandala > 1) {
          outer = new THREE.Group(); man.add(outer);
          outer.add(ringMesh(R * 1.3, 0.01, 96));
          for (var oq = 0; oq < 12; oq++) {
            var ray = new THREE.Mesh(shardGeo(c, 0.035, oq % 2 ? 0.24 : 0.4), trimMat), oa = oq / 12 * Math.PI * 2;
            var od = R * 1.3 + (oq % 2 ? 0.14 : 0.22);
            ray.position.set(Math.cos(oa) * od, Math.sin(oa) * od, 0); ray.rotation.z = oa - Math.PI / 2;
            outer.add(ray);
          }
        }
        animated.push(function (t) {
          man.rotation.z = t * 0.12; inner.rotation.z = -t * 0.32;
          if (outer) outer.rotation.z = -t * 0.3;
        });
      }

      // +17 검무를 추는 소검들 (+19 에서 여섯 자루)
      if (c.miniSwords) {
        var ms = new THREE.Group(); ms.position.y = L * 0.5; blade.add(ms);
        var mgGeo = new THREE.OctahedronGeometry(0.1, 0); mgGeo.scale(2.4, 0.5, 0.7);
        var mhGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6), mpGeo = new THREE.OctahedronGeometry(0.05, 0);
        for (var mi = 0; mi < c.miniSwords; mi++) (function (i) {
          var sw = new THREE.Group();
          var b = new THREE.Mesh(blade.geometry, [bodyMat, edgeMat]); b.scale.setScalar(0.27);
          var h2 = new THREE.Mesh(mhGeo, gripMat); h2.position.y = -0.18;
          var p2 = new THREE.Mesh(mpGeo, gemMat); p2.position.y = -0.36;
          sw.add(b); sw.add(new THREE.Mesh(mgGeo, trimMat)); sw.add(h2); sw.add(p2);
          ms.add(sw);
          var a0 = i / c.miniSwords * Math.PI * 2;
          animated.push(function (t) {
            var a = a0 + t * 0.45;
            sw.position.set(Math.cos(a) * 1.15, -0.45 + Math.sin(t * 1.2 + i * 1.3) * 0.15, Math.sin(a) * 1.15);
            sw.rotation.y = -a + Math.PI / 2;
          });
        })(mi);
      }

      // +18 기운의 날개 (+20 에서 아홉 깃)
      if (c.wings) {
        var wingMat = energyMat(c.accent2, 0.45, 0.5);
        [-1, 1].forEach(function (s) {
          var wing = new THREE.Group(); wing.position.set(s * 0.3, 0.12, -0.14); guard.add(wing);
          for (var wi = 0; wi < c.wings; wi++) {
            var f = wi / (c.wings - 1), a = -0.3 + f * 1.45;
            var len = 0.8 + 1.1 * Math.sin(Math.PI * (0.25 + f * 0.6)), d = 0.3 + len / 2;
            var fe = fx(new THREE.Mesh(shardGeo(c, 0.09, len), wingMat));
            fe.position.set(s * Math.cos(a) * d, Math.sin(a) * d, -f * 0.1);
            fe.rotation.z = -s * (Math.PI / 2 - a);
            wing.add(fe);
          }
          animated.push(function (t) {
            wing.rotation.y = s * (0.45 + 0.2 * Math.sin(t * 1.3));
            wing.rotation.z = s * 0.05 * Math.sin(t * 1.3 + 0.6);
          });
        });
        animated.push(function (t) { wingMat.opacity = 0.42 + 0.08 * Math.sin(t * 1.7); });
      }

      // +19 칼끝의 별 (+20 에서 완전한 모습)
      if (c.star) {
        var big = c.star > 1, star = new THREE.Group(), starY = L + 0.38; blade.add(star);
        star.add(new THREE.Mesh(new THREE.IcosahedronGeometry(big ? 0.11 : 0.075, 0), gemMat));
        var dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
        if (big) [-1, 1].forEach(function (x) { [-1, 1].forEach(function (y) { [-1, 1].forEach(function (z) { dirs.push([x, y, z]); }); }); });
        var up = new THREE.Vector3(0, 1, 0);
        dirs.forEach(function (d, i) {
          var len = i < 6 ? (big ? 0.55 : 0.28) : 0.3, dir = new THREE.Vector3(d[0], d[1], d[2]).normalize();
          var m = new THREE.Mesh(shardGeo(c, 0.03, len), i < 6 ? trimMat : edgeMat);
          m.quaternion.setFromUnitVectors(up, dir);
          m.position.copy(dir).multiplyScalar(len / 2 + (big ? 0.1 : 0.07));
          star.add(m);
        });
        if (big) {
          [0, Math.PI / 2].forEach(function (rx) {
            var sr = fx(new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.007, 5, 64), accentLine)); sr.rotation.x = rx; star.add(sr);
          });
        }
        var ss = glowSprite(big ? 0.7 : 0.4, 1, 1); star.add(ss);
        star.add(new THREE.PointLight(c.accent, big ? 1.2 : 0.6, 5, 2));
        animated.push(function (t) {
          star.rotation.y = t * 0.9; star.rotation.x = t * 0.37;
          star.position.y = starY + 0.04 * Math.sin(t * 1.6);
          var sc = (big ? 1.9 : 1.0) * (1 + 0.12 * Math.sin(t * 2.6)); ss.scale.set(sc, sc, 1);
        });
      }
    }

    // 그림자 설정
    group.traverse(function (o) {
      if (o.isMesh && !o.userData.noShadow) { o.castShadow = true; o.receiveShadow = true; }
    });

    return makeHandle(group, { blade: blade, guard: guard, grip: grip, pommel: pommel }, c, function (t) {
      for (var i = 0; i < animated.length; i++) animated[i](t);
    });
  }

  // ------------------------------------------------------------------
  // loadGLB — Blender 에서 만든 모델로 교체할 때 사용
  //   오브젝트 이름: Blade / Guard / Grip / Pommel
  //   (GLTFLoader 스크립트가 로드되어 있어야 하며, 로컬 서버에서 열어야 한다)
  // ------------------------------------------------------------------
  function loadGLB(url, level, themeId) {
    return new Promise(function (resolve, reject) {
      if (!THREE.GLTFLoader) { reject(new Error('THREE.GLTFLoader 가 로드되지 않았습니다.')); return; }
      new THREE.GLTFLoader().load(url, function (gltf) {
        var group = gltf.scene;
        group.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        resolve(makeHandle(group, {
          blade: group.getObjectByName('Blade') || null,
          guard: group.getObjectByName('Guard') || null,
          grip: group.getObjectByName('Grip') || null,
          pommel: group.getObjectByName('Pommel') || null
        }, getConfig(themeId || 'fire', level || 0), null));
      }, undefined, reject);
    });
  }

  global.SwordModel = {
    MAX_LEVEL: MAX_LEVEL, THEMES: THEMES, getConfig: getConfig, createSword: createSword, loadGLB: loadGLB, makeHandle: makeHandle,
    glowTexture: glowTexture
  };
})(window);
