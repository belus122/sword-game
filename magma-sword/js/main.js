/*
 * main.js — 3D 뷰어 (씬, 조명, 그림자, 카메라 조작, 테마/강화 UI)
 * 검 자체의 형상은 sword-model.js 가 담당한다.
 */
(function () {
  'use strict';
  var THREE = window.THREE, SwordModel = window.SwordModel;

  // ------------------------------------------------------------------
  // 검 모델 공급원. GLB 로 교체하려면 mode 를 'glb' 로 바꾸고
  // models/fire_0.glb ~ fire_20.glb 를 준비한다.
  // (GLB 는 로컬 서버에서 열어야 로드된다)
  // ------------------------------------------------------------------
  var SWORD_SOURCE = {
    mode: 'procedural',                                   // 'procedural' | 'glb'
    glbUrl: function (theme, level) { return 'models/' + theme + '_' + level + '.glb'; }
  };
  function provideSword(theme, level) {
    if (SWORD_SOURCE.mode === 'glb') return SwordModel.loadGLB(SWORD_SOURCE.glbUrl(theme, level), level, theme);
    return Promise.resolve(SwordModel.createSword(level, theme));
  }

  // ------------------------------------------------------------------
  // 렌더러 / 씬 / 카메라
  // ------------------------------------------------------------------
  var canvas = document.getElementById('viewer');
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c0706);
  scene.fog = new THREE.Fog(0x0c0706, 14, 32);

  var camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(2.4, 2.6, 11.6);

  var controls = new THREE.OrbitControls(camera, canvas);
  controls.target.set(0, 1.85, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 2.2;      // 확대 한계
  controls.maxDistance = 19;       // 축소 한계
  controls.maxPolarAngle = Math.PI * 0.56;
  controls.update();

  // 금속/얼음 반사용 환경맵 (코드로 만든 작은 스튜디오, 테마별)
  var ENV_PANELS = {
    fire: { bg: 0x0a0504, panels: [[1.5, 1.25, 1.05, 0, 9, 2, 8, 8], [1.2, 0.45, 0.12, 9, 1, 3, 5, 9], [0.8, 0.1, 0.05, -9, 2, -3, 5, 9], [0.55, 0.55, 0.75, -2, 1, 10, 4, 6]] },
    radiance: { bg: 0x05080f, panels: [[1.3, 1.5, 1.8, 0, 9, 2, 8, 8], [1.5, 1.15, 0.5, 9, 1, 3, 5, 9], [0.3, 0.6, 1.2, -9, 2, -3, 5, 9], [0.7, 0.85, 1.1, -2, 1, 10, 4, 6]] },    // +21 신검
    apostolos: { bg: 0x04090d, panels: [[0.9, 1.5, 1.5, 0, 9, 2, 8, 8], [0.5, 0.9, 1.7, 9, 1, 3, 5, 9], [1.5, 0.3, 0.35, -9, 2, -3, 5, 9], [1.2, 1.0, 0.6, -2, 1, 10, 4, 6]] },    // +22 사도검 (청록 천장 · 푸른 판 · 붉은 판 · 금빛 판)
    illusionary: { bg: 0x02030a, panels: [[1.6, 1.7, 1.9, 0, 9, 2, 8, 8], [0.1, 0.4, 1.8, 9, 1, 3, 5, 9], [0.06, 0.25, 1.2, -9, 2, -3, 5, 9], [1.3, 1.4, 1.6, -2, 1, 10, 4, 6]] },   // +23 환상검 (흰 천장 · 파란 판 둘 · 흰 판)
    lucid: { bg: 0x07051a, panels: [[1.5, 1.5, 1.8, 0, 9, 2, 8, 8], [0.7, 0.3, 1.5, 9, 1, 3, 5, 9], [1.3, 0.4, 0.95, -9, 2, -3, 5, 9], [1.1, 1.05, 1.4, -2, 1, 10, 4, 6]] }   // +24 자각몽의 양날검 (흰 천장 · 보라 판 · 분홍 판 · 라벤더 판)
  };
  var envMaps = {};
  (function buildEnvironments() {
    var pmrem = new THREE.PMREMGenerator(renderer);
    Object.keys(ENV_PANELS).forEach(function (id) {
      var def = ENV_PANELS[id], env = new THREE.Scene();
      env.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 8), new THREE.MeshBasicMaterial({ color: def.bg, side: THREE.BackSide })));
      def.panels.forEach(function (p) {
        var m = new THREE.Mesh(new THREE.PlaneGeometry(p[6], p[7]),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(p[0], p[1], p[2]), side: THREE.DoubleSide }));
        m.position.set(p[3], p[4], p[5]); m.lookAt(0, 0, 0); env.add(m);
      });
      envMaps[id] = pmrem.fromScene(env, 0.03).texture;
    });
    pmrem.dispose();
  })();

  // ------------------------------------------------------------------
  // 조명 + 그림자
  // ------------------------------------------------------------------
  var hemi = new THREE.HemisphereLight(0x6a4a40, 0x060404, 0.4);
  scene.add(hemi);

  var key = new THREE.DirectionalLight(0xfff4ea, 1.15);
  key.position.set(3.5, 9, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -6; key.shadow.camera.right = 6;
  key.shadow.camera.top = 7; key.shadow.camera.bottom = -4;
  key.shadow.camera.near = 1; key.shadow.camera.far = 26;
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  scene.add(key);

  var rim = new THREE.DirectionalLight(0xff4a1a, 1.0);     // 뒤쪽 윤곽광 (테마색)
  rim.position.set(-5, 3, -6); scene.add(rim);
  var fill = new THREE.DirectionalLight(0x7f95c8, 0.25);   // 차가운 보조광
  fill.position.set(-4, 2, 6); scene.add(fill);

  var burst = new THREE.PointLight(0xffa040, 0, 12, 2);    // 강화 순간의 섬광
  burst.position.set(0, 2.4, 2); scene.add(burst);

  // ------------------------------------------------------------------
  // 바닥 / 받침대 (그림자를 받는다)
  // ------------------------------------------------------------------
  var GROUND_Y = -1.35;
  var groundMat = new THREE.MeshStandardMaterial({ color: 0x070404, roughness: 0.95, metalness: 0.05, envMapIntensity: 0.12 });
  var ground = new THREE.Mesh(new THREE.CircleGeometry(16, 64), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.y = GROUND_Y; ground.receiveShadow = true;
  scene.add(ground);

  var pedestalMat = new THREE.MeshStandardMaterial({ color: 0x140d0c, roughness: 0.7, metalness: 0.3, flatShading: true, envMapIntensity: 0.35 });
  var pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.1, 0.16, 8), pedestalMat);
  pedestal.position.y = GROUND_Y + 0.08; pedestal.receiveShadow = true; pedestal.castShadow = true;
  scene.add(pedestal);

  var runeMat = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
  var rune = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.025, 6, 8), runeMat);
  rune.rotation.x = Math.PI / 2; rune.rotation.z = Math.PI / 8; rune.position.y = GROUND_Y + 0.17;
  scene.add(rune);

  // ------------------------------------------------------------------
  // 무대 연출 — 초월 단계에서는 받침대 주변도 함께 변한다
  //   +12 받침대 위 별 문양 / +15 받침대를 둘러싼 결정 / +19 빛기둥과 떠오르는 빛알
  // ------------------------------------------------------------------
  var stage = new THREE.Group(); scene.add(stage);
  var stageAnim = [], pillarTex = null;
  function pillarTexture() {
    if (pillarTex) return pillarTex;
    var c = document.createElement('canvas'); c.width = 4; c.height = 256;
    var g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#000'); gr.addColorStop(0.55, '#222'); gr.addColorStop(1, '#fff');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    return (pillarTex = new THREE.CanvasTexture(c));
  }
  function buildStage(c) {
    while (stage.children.length) {
      var old = stage.children[0]; stage.remove(old);
      old.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    }
    stageAnim = [];
    if (!c.stage) return;
    var lineM = new THREE.MeshBasicMaterial({ color: c.accent, toneMapped: false });

    var seg = c.ice ? 3 : (c.bolt ? 5 : 4), starG = new THREE.Group();
    starG.position.y = GROUND_Y + 0.178; starG.rotation.x = -Math.PI / 2; stage.add(starG);
    [0, Math.PI / seg].forEach(function (rot) {
      var m = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.014, 5, seg), lineM); m.rotation.z = rot; starG.add(m);
    });
    starG.add(new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.01, 5, 64), lineM));
    stageAnim.push(function (t) { starG.rotation.z = t * 0.2; });

    if (c.stage >= 2) {
      var spikeM = new THREE.MeshStandardMaterial({
        color: c.guard, metalness: 0.7, roughness: 0.35, emissive: c.def.emissive, emissiveIntensity: 0.3, flatShading: true
      });
      for (var i = 0; i < 10; i++) {
        var h = 0.7 + (i % 2) * 0.55 + (i % 3) * 0.15, a = i / 10 * Math.PI * 2;
        var sp = new THREE.Mesh(new THREE.ConeGeometry(0.16, h, c.ice ? 6 : (c.bolt ? 3 : 4)), spikeM);
        sp.position.set(Math.cos(a) * 2.55, GROUND_Y + h / 2 - 0.02, Math.sin(a) * 2.55);
        sp.rotation.z = -Math.cos(a) * 0.22; sp.rotation.x = Math.sin(a) * 0.22;
        sp.castShadow = true; sp.receiveShadow = true;
        stage.add(sp);
      }
    }

    if (c.stage >= 3) {
      var pm = new THREE.MeshBasicMaterial({
        map: pillarTexture(), color: c.accent, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.BackSide, toneMapped: false        // 뒷면만 그려 검을 가리지 않는다
      });
      [0.55, 0.95, 1.35, 1.75].forEach(function (r) {                     // 겹겹이 쌓아 가장자리가 부드럽게 사라진다
        var pil = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r, 9, 48, 1, true), pm);
        pil.position.y = GROUND_Y + 0.16 + 4.5; stage.add(pil);
      });

      var n = 140, pos = new Float32Array(n * 3), seed = [];
      for (var j = 0; j < n; j++) seed.push([Math.random() * Math.PI * 2, 0.4 + Math.random() * 1.3, 0.05 + Math.random() * 0.12, Math.random()]);
      var mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      var motes = new THREE.Points(mg, new THREE.PointsMaterial({
        map: SwordModel.glowTexture(), color: c.accent, size: 0.09, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      motes.frustumCulled = false; stage.add(motes);
      stageAnim.push(function (t) {
        pm.opacity = 0.07 + 0.02 * Math.sin(t * 1.9);
        for (var j = 0; j < n; j++) {
          var s = seed[j], f = (s[3] + t * s[2]) % 1, ang = s[0] + t * 0.3;
          pos[j * 3] = Math.cos(ang) * s[1]; pos[j * 3 + 1] = GROUND_Y + 0.2 + f * 8; pos[j * 3 + 2] = Math.sin(ang) * s[1];
        }
        mg.attributes.position.needsUpdate = true;
      });
    }
  }

  function applySceneTheme(theme, c) {            // c.scene / c.env 가 있으면(+21) 그것을 쓴다
    var s = (c && c.scene) || SwordModel.THEMES[theme].scene;
    scene.background.set(s.bg); scene.fog.color.set(s.bg);
    scene.environment = envMaps[(c && c.env) || theme];
    groundMat.color.set(s.ground); pedestalMat.color.set(s.pedestal);
    rim.color.set(s.rim); hemi.color.set(s.hemi); burst.color.set(s.burst);
    fill.color.set(s.fill || 0x7f95c8); fill.intensity = s.fill ? 0.8 : 0.25;      // +22: 보조광이 붉다 (윤곽광은 푸르다)
    document.body.className = 'theme-' + theme + (c && c.lucid ? ' lucid' : c && c.illusionary ? ' illusionary' : (c && c.apostolos ? ' apostolos' : (c && c.radiance ? ' radiance' : '')));
  }

  // ------------------------------------------------------------------
  // 검 배치: holder(자전·부유) > tilt(기울기) > sword
  // ------------------------------------------------------------------
  var HOLD_Y = 2.2;
  var holder = new THREE.Group(); holder.position.y = HOLD_Y; scene.add(holder);
  var tilt = new THREE.Group(); tilt.rotation.z = -0.42; holder.add(tilt);

  var current = null, level = 0, theme = 'fire', requestId = 0;
  var state = { autoRotate: true, explode: false, explodeT: 0, pop: 0 };

  function show(nextTheme, nextLevel, withFx) {
    nextLevel = Math.max(0, Math.min(SwordModel.MAX_LEVEL, nextLevel));
    var id = ++requestId;
    provideSword(nextTheme, nextLevel).then(function (handle) {
      if (id !== requestId) { handle.dispose(); return; }
      if (current) { tilt.remove(current.group); current.dispose(); }
      current = handle; level = nextLevel; theme = nextTheme;
      handle.group.position.y = -1.0;           // 검의 중심이 회전축에 오도록
      tilt.add(handle.group);
      var c = SwordModel.getConfig(theme, level);
      applySceneTheme(theme, c);
      runeMat.color.copy(c.glowColor).multiplyScalar(Math.min(1, c.glow));
      buildStage(c);
      if (withFx) { state.pop = 1; flash(); }
      if (CUTS[level + 1]) loadHell(CUTS[level + 1]);          // 다음 단계의 컷신을 미리 준비
      renderUI();
    }).catch(function (err) {
      console.error(err);
      document.getElementById('desc').textContent = '모델을 불러오지 못했습니다: ' + err.message;
    });
  }
  function setLevel(next, withFx) { show(theme, next, withFx); }
  function setTheme(next) { if (SwordModel.THEMES[next]) show(next, level, true); }

  // ------------------------------------------------------------------
  // 강화 연출 (+12 이상) — 화면이 암전되고, 어둠 속에서 별이 떠올랐다가 터지며 새 검이 드러난다 (약 5초)
  //   2D 캔버스(#cine)를 화면 전체에 덮어 그린다. 단계가 높을수록 효과가 더해진다.
  //   +12 별빛 / +14 반짝임 / +16 아래에서 솟는 기운 / +18 퍼지는 파동 / +20 겹별과 빛살
  //   연출 중 화면을 누르면 별이 터지는 장면으로 건너뛴다.
  // ------------------------------------------------------------------
  var CINE_TIME = 5, CINE_MIN_LEVEL = 12;
  var CINE_THEME = {
    fire: { seg: 64, spin: 0.2, mote: [0.3, 0.6], twinkle: function (t) { return 1 + 0.14 * Math.sin(t * 5) + 0.08 * Math.sin(t * 13); } }
  };
  var cine = { cv: document.getElementById('cine'), on: false }, cg = cine.cv.getContext('2d'), flareImg = null;
  function ss(a, b, x) { var v = Math.min(1, Math.max(0, (x - a) / (b - a))); return v * v * (3 - 2 * v); }
  function hash(x) { var v = Math.sin(x * 12.9898) * 43758.5453; return v - Math.floor(v); }

  function flareCanvas() {        // 8갈래 별빛 (긴 십자 + 짧은 대각 + 중심 광채)
    if (flareImg) return flareImg;
    var S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
    var g = cv.getContext('2d');
    g.translate(S / 2, S / 2); g.globalCompositeOperation = 'lighter';
    function ray(angle, len, wid, alpha) {
      g.save(); g.rotate(angle); g.scale(len, wid);
      var gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, 'rgba(255,255,255,' + alpha + ')');
      gr.addColorStop(0.3, 'rgba(255,255,255,' + alpha * 0.35 + ')');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
    }
    ray(0, 252, 9, 1); ray(Math.PI / 2, 252, 9, 1);
    ray(Math.PI / 4, 144, 6, 0.8); ray(-Math.PI / 4, 144, 6, 0.8);
    ray(0, 96, 96, 0.8); ray(0, 30, 30, 1);
    return (flareImg = cv);
  }
  function tinted(color) {        // 별빛에 테마색을 입힌 사본
    var src = flareCanvas(), cv = document.createElement('canvas'); cv.width = cv.height = src.width;
    var g = cv.getContext('2d');
    g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, cv.width, cv.height);
    return cv;
  }
  function drawFlare(img, x, y, size, rot, alpha) {
    if (alpha <= 0.003 || size <= 0.5) return;
    cg.save(); cg.translate(x, y); cg.rotate(rot); cg.globalAlpha = Math.min(1, alpha);
    cg.drawImage(img, -size / 2, -size / 2, size, size); cg.restore();
  }

  function playCinematic(c, onBlack, onReveal) {
    var r = Math.random, k = c.level, i, def = CINE_THEME[c.theme] || CINE_THEME.fire;
    cine.on = true; cine.start = performance.now(); cine.swapped = cine.revealed = false;
    cine.onBlack = onBlack; cine.onReveal = onReveal; cine.level = k; cine.theme = c.theme; cine.def = def;
    cine.color = '#' + c.glowColor.getHexString();
    cine.color2 = '#' + c.accent.clone().lerp(new THREE.Color(0xffffff), 0.25).getHexString();
    cine.deep = '#' + new THREE.Color(c.def.emissive).lerp(c.glowColor, 0.35).getHexString();
    cine.tint = tinted(cine.color); cine.tint2 = tinted(cine.color2);
    cine.sparks = []; cine.motes = [];
    if (k >= 14) for (i = 0; i < 5 + (k - 14); i++) cine.sparks.push([r(), r() * 0.9, 0.9 + r() * 2.2, 0.6 + r() * 0.5, 0.03 + r() * 0.04, i % 3]);
    if (k >= 16) for (i = 0; i < 26 + (k - 16) * 5; i++) cine.motes.push([r(), def.mote[0] + r() * (def.mote[1] - def.mote[0]), r(), 0.8 + r() * 1.1, r() * 6.28]);
    cine.cv.style.display = 'block';
  }
  cine.cv.addEventListener('click', function () {          // 건너뛰기: 별이 터지는 장면으로
    var t = (performance.now() - cine.start) / 1000;
    if (cine.on && t < 3.4) cine.start = performance.now() - 3400;
  });

  function cineFrame() {
    if (!cine.on) return;
    var t = (performance.now() - cine.start) / 1000, cv = cine.cv, w = cv.clientWidth, h = cv.clientHeight;
    var pr = Math.min(window.devicePixelRatio || 1, 2), g = cg, i;
    if (cv.width !== Math.floor(w * pr) || cv.height !== Math.floor(h * pr)) { cv.width = Math.floor(w * pr); cv.height = Math.floor(h * pr); }
    if (!cine.swapped && t >= 0.45) { cine.swapped = true; cine.onBlack(); }        // 암전된 뒤에 검을 바꾼다
    if (!cine.revealed && t >= 4.05) { cine.revealed = true; cine.onReveal(); }
    g.setTransform(pr, 0, 0, pr, 0, 0); g.clearRect(0, 0, w, h);
    if (t >= CINE_TIME) { cine.on = false; cv.style.display = 'none'; return; }

    var k = cine.level, def = cine.def, grow = (k - 12) / 8, cx = w / 2, cy = h * 0.45, S = Math.min(w, h);
    var fxA = ss(0.45, 0.9, t) * (1 - ss(3.9, 4.5, t));                             // 암전 중 효과 전체의 세기

    // 암전
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = ss(0, 0.35, t) * (1 - ss(4.1, 4.9, t)); g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';

    // +16 아래에서 솟아오르는 기운 + 떠오르는 알갱이
    if (k >= 16) {
      var rise = ss(0.8, 2.6, t), ah = h * (0.4 + 0.35 * grow) * rise;
      var flick = 0.9 + 0.1 * Math.sin(t * 7);
      if (ah > 1) {
        var gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);         // 가장자리가 부드럽게 사라지는 반원형 기운
        gr.addColorStop(0, cine.color); gr.addColorStop(0.3, cine.deep); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.save(); g.translate(cx, h); g.scale(w * (0.45 + 0.25 * grow), ah);
        g.globalAlpha = 0.36 * fxA * flick; g.fillStyle = gr;
        g.beginPath(); g.arc(0, 0, 1, Math.PI, Math.PI * 2); g.fill(); g.restore();
      }
      g.fillStyle = cine.color;
      for (i = 0; i < cine.motes.length; i++) {
        var m = cine.motes[i], f = (m[2] + t * m[1]) % 1, mx = cx + (m[0] - 0.5) * w * 0.8 * (1 - 0.35 * f) + Math.sin(t * 1.3 + m[4]) * 12;
        var my = h - f * h * 0.95 * rise, ma = fxA * (1 - f) * rise;
        if (ma <= 0.01) continue;
        g.globalAlpha = Math.min(1, ma) * 0.7;
        g.beginPath(); g.arc(mx, my, m[3], 0, Math.PI * 2); g.fill();
      }
    }

    // +20 별 뒤에서 도는 빛살
    if (k >= 20) {
      var rg = g.createRadialGradient(cx, cy, 0, cx, cy, S * 0.8);       // 끝으로 갈수록 사라지는 빛살
      rg.addColorStop(0, cine.color2); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg;
      for (i = 0; i < 24; i++) {
        var ra = i / 24 * Math.PI * 2 + t * 0.15, rl = S * (i % 2 ? 0.5 : 0.75) * ss(1.0, 2.2, t), rw = 0.007;
        g.globalAlpha = 0.3 * fxA;
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(ra - rw) * rl, cy + Math.sin(ra - rw) * rl);
        g.lineTo(cx + Math.cos(ra + rw) * rl, cy + Math.sin(ra + rw) * rl); g.closePath(); g.fill();
      }
    }

    // +18 별에서 퍼져 나가는 파동 (테마별 다각형)
    if (k >= 18 && t > 1.3) {
      g.strokeStyle = cine.color; g.lineWidth = 1.2;
      for (i = 0; i < 2; i++) {
        var q = ((t - 1.3) / 2.4 + i / 2) % 1, rr = S * (0.06 + 0.5 * q);
        g.globalAlpha = 0.4 * (1 - q) * fxA;
        g.beginPath();
        for (var a = 0; a <= def.seg; a++) {
          var an = a / def.seg * Math.PI * 2 + t * 0.4;
          if (a) g.lineTo(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr); else g.moveTo(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr);
        }
        g.stroke();
      }
    }

    // +12 별 — 작은 점에서 피어나 반짝이다가 터진다
    var appear = ss(0.5, 1.4, t), burst = ss(3.4, 4.05, t), rot = t * 0.4;      // 시계 방향으로 천천히 돈다
    var size = S * (0.5 + 0.4 * grow) * appear * (1 + 4 * burst * burst);      // 크기는 출렁이지 않는다
    var sa = appear * (1 - ss(4.05, 4.7, t));
    if (k >= 20) drawFlare(cine.tint2, cx, cy, size * 1.45, Math.PI / 8 + rot, sa * 0.6);
    drawFlare(cine.tint, cx, cy, size, rot, sa);
    drawFlare(flareCanvas(), cx, cy, size * 0.55, rot, sa);

    // +18 별을 가로지르는 긴 빛줄기 + 별 둘레를 도는 작은 별들 (+20 에서 여덟 개)
    if (k >= 18) {
      var lg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      lg.addColorStop(0, '#fff'); lg.addColorStop(0.25, cine.color); lg.addColorStop(1, 'rgba(0,0,0,0)');
      g.save(); g.translate(cx, cy); g.scale(S * (0.75 + 0.35 * grow) * ss(1.0, 2.0, t) * (1 + 2 * burst), 1.4);
      g.globalAlpha = 0.85 * sa; g.fillStyle = lg; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
      var on = k >= 20 ? 8 : 6, orad = S * 0.3 * ss(1.0, 2.2, t), oa = fxA * ss(1.0, 1.8, t);
      for (i = 0; i < on; i++) {
        var oang = i / on * Math.PI * 2 + rot;
        drawFlare(cine.tint, cx + Math.cos(oang) * orad, cy + Math.sin(oang) * orad, S * 0.085, rot, oa);
      }
    }

    // +14 주변에서 깜빡이는 작은 별
    for (i = 0; i < cine.sparks.length; i++) {
      var s = cine.sparks[i], sq = (t - s[2]) / s[3];
      if (sq <= 0 || sq >= 1) continue;
      var e = Math.sin(Math.PI * sq);
      drawFlare(s[5] ? cine.tint : flareCanvas(), s[0] * w, s[1] * h, S * s[4] * e, sq * 0.6, e * fxA);
    }

    // 별이 터지는 섬광 → 새 검이 드러난다
    g.globalAlpha = 0.7 * ss(3.7, 4.05, t) * (1 - ss(4.05, 4.8, t)); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
  }
  // ------------------------------------------------------------------
  // +20 강화 연출 — 지옥 컷신(sovereign.html)을 뷰어 위에 겹쳐 그 자리에서 재생한다 (약 34초)
  //   iframe + postMessage 로 주고받는다 (index.html 을 더블클릭해 연 경우에도 동작하도록).
  //   +19 가 되면 미리 불러 두고, 불러오지 못하면 기존 별빛 연출로 대신한다. Esc / 건너뛰기로 넘긴다.
  // ------------------------------------------------------------------
  //   +21 은 같은 방식으로 radiance.html (THE ABSOLUTE RADIANCE, 약 93초)을 재생한다.
  //   +22 는 apostolos.html (APOSTOLOS · THE FORGOTTEN SANCTUARY, 90초). 건너뛰어도 +22 검이 지급된다.
  //   +23 은 illusionary.html (ILLUSIONARY, 120초). 건너뛰어도 +23 검이 지급된다.
  //   +24 는 lucid.html (LUCID DREAM, 300초). 건너뛰어도 +24 검이 지급된다.
  var HELL_WAIT = 40000;
  var CUTS = { 20: 'sovereign.html?embed=1', 21: 'radiance.html?embed=1', 22: 'apostolos.html?embed=1', 23: 'illusionary.html?embed=1', 24: 'lucid.html?embed=1' };
  var hell = { box: document.getElementById('hell'), skip: document.getElementById('hell-skip'), frame: null, ready: false, on: false, timer: 0, done: null };
  function loadHell(src) {
    if (hell.frame && hell.src === src) return;
    if (hell.frame) { if (hell.on) return; hell.frame.remove(); hell.frame = null; }
    var f = document.createElement('iframe');
    f.src = src; f.allow = 'autoplay'; f.title = '강화 컷신';
    hell.ready = false; hell.frame = f; hell.src = src; hell.box.insertBefore(f, hell.skip);
  }
  function tellHell(msg) { if (hell.frame && hell.frame.contentWindow) hell.frame.contentWindow.postMessage({ sv: msg }, '*'); }
  function startHell() { clearTimeout(hell.timer); tellHell('play'); hell.frame.focus(); }
  function playHell(src, onBlack, onReveal, onFail) {
    loadHell(src);
    hell.on = true; hell.done = onReveal; hell.box.classList.add('on');
    setTimeout(onBlack, 450);                               // 암전된 뒤에 검을 바꾼다
    hell.timer = setTimeout(function () { closeHell(); onFail(); }, HELL_WAIT);
    if (hell.ready) setTimeout(startHell, 500);
  }
  function closeHell() {
    clearTimeout(hell.timer); hell.on = false; hell.ready = false; hell.box.classList.remove('on');
    if (hell.frame) { hell.frame.remove(); hell.frame = null; }
  }
  function endHell() { if (!hell.on) return; var done = hell.done; closeHell(); done(); }
  window.addEventListener('message', function (e) {
    if (!hell.frame || e.source !== hell.frame.contentWindow || !e.data) return;
    if (e.data.sv === 'ready') { hell.ready = true; if (hell.on) startHell(); }
    else if (e.data.sv === 'done') endHell();
  });
  hell.skip.addEventListener('click', endHell);
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape') endHell(); });

  function enhance(next) {         // 강화: +20 · +21 · +22 · +23 은 컷신, +12~+19 는 암전 연출 후 검을 바꾼다
    next = Math.max(0, Math.min(SwordModel.MAX_LEVEL, next));
    if (cine.on || hell.on) return;
    if (next < CINE_MIN_LEVEL) { setLevel(next, true); return; }
    var th = theme;
    function swap() { show(th, next, false); }
    function reveal() { state.pop = 1; flash(); }
    function stars() { playCinematic(SwordModel.getConfig(th, next), swap, reveal); }
    if (CUTS[next]) playHell(CUTS[next], swap, function () { swap(); reveal(); }, stars);
    else stars();
  }

  // ------------------------------------------------------------------
  // UI
  // ------------------------------------------------------------------
  var el = {
    lv: document.getElementById('lv'), name: document.getElementById('name'), desc: document.getElementById('desc'),
    pips: document.getElementById('pips'), pips2: document.getElementById('pips2'), tier: document.getElementById('tier'),
    up: document.getElementById('btn-up'), down: document.getElementById('btn-down'),
    rot: document.getElementById('btn-rot'), exp: document.getElementById('btn-exp'), flash: document.getElementById('flash')
  };
  var pipEls = [];
  for (var i = 0; i <= SwordModel.MAX_LEVEL; i++) (function (i) {
    var b = document.createElement('button');
    b.className = i > 10 ? 'pip hi' : 'pip'; b.textContent = '+' + i;
    b.addEventListener('click', function () { if (i > level) enhance(i); else setLevel(i, false); });
    (i > 10 ? el.pips2 : el.pips).appendChild(b);       // 윗줄: +0~+10, 아랫줄: 초월 +11~+23
    pipEls.push(b);
  })(i);

  function renderUI() {
    var c = SwordModel.getConfig(theme, level);
    el.lv.textContent = '+' + level;
    el.name.textContent = c.name;
    el.desc.textContent = c.desc;
    el.tier.textContent = c.tier;
    el.tier.className = level >= 20 ? 'myth' : (level > 10 ? 'hi' : '');
    pipEls.forEach(function (p, i) {
      p.classList.toggle('on', i <= level); p.classList.toggle('cur', i === level);
      p.title = SwordModel.getConfig(theme, i).name;
    });
    el.up.disabled = level >= SwordModel.MAX_LEVEL;
    el.up.textContent = level >= SwordModel.MAX_LEVEL ? '최대 강화' : '강화하기';
    el.down.disabled = level <= 0;
    el.rot.classList.toggle('active', state.autoRotate);
    el.exp.classList.toggle('active', state.explode);
  }
  function flash() {
    el.flash.classList.remove('go'); void el.flash.offsetWidth; el.flash.classList.add('go');
  }
  el.up.addEventListener('click', function () { enhance(level + 1); });
  el.down.addEventListener('click', function () { setLevel(level - 1, false); });
  el.rot.addEventListener('click', function () { state.autoRotate = !state.autoRotate; renderUI(); });
  el.exp.addEventListener('click', function () { state.explode = !state.explode; renderUI(); });

  // ------------------------------------------------------------------
  // 루프
  // ------------------------------------------------------------------
  function resize() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    var pr = renderer.getPixelRatio();
    if (canvas.width !== Math.floor(w * pr) || canvas.height !== Math.floor(h * pr)) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
  }
  var clock = new THREE.Clock();
  function frame() {
    var dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    resize();
    if (state.autoRotate) holder.rotation.y += dt * 0.5;
    holder.position.y = HOLD_Y + Math.sin(t * 1.2) * 0.06;
    state.explodeT += ((state.explode ? 1 : 0) - state.explodeT) * Math.min(1, dt * 6);
    state.pop = Math.max(0, state.pop - dt * 1.8);
    var p = state.pop * state.pop;
    holder.scale.setScalar(1 + 0.14 * p);
    burst.intensity = p * 5;
    if (current) current.update(t, state.explodeT);
    for (var si = 0; si < stageAnim.length; si++) stageAnim[si](t);
    cineFrame();
    controls.update();
    if (!(hell.on && hell.ready)) renderer.render(scene, camera);    // 컷신 중에는 뷰어를 그리지 않는다
    requestAnimationFrame(frame);
  }

  // 디버그/연동용
  window.SwordViewer = {
    setLevel: setLevel, setTheme: setTheme, show: show, enhance: enhance,
    getLevel: function () { return level; }, getTheme: function () { return theme; },
    state: state, holder: holder, source: SWORD_SOURCE
  };

  show('fire', 5, false);
  frame();
})();
