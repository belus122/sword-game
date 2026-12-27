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
  var LUNARIA = window.LunariaSword;                      // +26 은 Blender 모델이라 따로 불러온다
  function provideSword(theme, level) {
    if (level === LUNARIA.LEVEL) return LUNARIA.load().catch(function (err) {      // 못 불러와도 강화로 얻은 단계는 지킨다 (기본 형상으로 대신한다)
      console.error(err); return SwordModel.createSword(level, theme);
    });
    if (SWORD_SOURCE.mode === 'glb') return SwordModel.loadGLB(SWORD_SOURCE.glbUrl(theme, level), level, theme);
    return Promise.resolve(SwordModel.createSword(level, theme));
  }

  // ------------------------------------------------------------------
  // 렌더러 / 씬 / 카메라
  // ------------------------------------------------------------------
  var canvas = document.getElementById('viewer');
  var PERF = window.PERF || { low: false, pr: function (m) { return Math.min(window.devicePixelRatio || 1, m); } };
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
  var BASE_PR = PERF.pr(2), prScale = 1;                 // prScale: 프레임이 밀리면 해상도를 낮춘다 (아래 adaptRes)
  renderer.setPixelRatio(BASE_PR);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PERF.low ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;      // 부드러운 그림자는 모바일에서 비싸다
  if (PERF.low) renderer.shadowMap.autoUpdate = false;  // 저사양: 그림자 지도는 두 프레임에 한 번만 다시 그린다 (frame 참고)

  var scene = new THREE.Scene();
  var SKY_HORIZON = 0xc9dcea, SKY_ZENITH = 0x4f8ad4;
  scene.background = new THREE.Color(SKY_HORIZON);
  scene.fog = new THREE.Fog(SKY_HORIZON, 60, 480);

  // ------------------------------------------------------------------
  // 1인칭 시점 — 서 있는 유저의 눈높이에서 앞에 떠 있는 검을 내려다본다 (손은 그리지 않는다)
  //   카메라 위치는 고정, 드래그로 고개만 돌린다
  // ------------------------------------------------------------------
  var camera = new THREE.PerspectiveCamera(50, 1, 0.1, 600);
  var EYE = new THREE.Vector3(0, 4.0, 9.6);            // 눈높이 (바닥에서 약 5.4)
  var LOOK_AT = new THREE.Vector3(0, 1.0, 0);         // 검보다 조금 아래를 봐서 검이 아래쪽 버튼 위로 오게 한다
  camera.rotation.order = 'YXZ';
  camera.position.copy(EYE);
  var BASE_PITCH = Math.atan2(LOOK_AT.y - EYE.y, EYE.z - LOOK_AT.z);
  var look = { yaw: 0, pitch: 0, ty: 0, tp: 0, drag: null };
  canvas.addEventListener('pointerdown', function (e) {
    look.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', function (e) {
    var d = look.drag; if (!d || d.id !== e.pointerId) return;
    var k = 2.2 / Math.max(320, canvas.clientHeight);                 // 화면 높이만큼 끌면 약 126°
    look.ty = Math.max(-0.9, Math.min(0.9, look.ty - (e.clientX - d.x) * k));
    look.tp = Math.max(-0.5, Math.min(0.75, look.tp - (e.clientY - d.y) * k));
    d.x = e.clientX; d.y = e.clientY;
  });
  function endLook(e) { if (look.drag && look.drag.id === e.pointerId) { look.drag = null; canvas.style.cursor = ''; } }
  canvas.addEventListener('pointerup', endLook);
  canvas.addEventListener('pointercancel', endLook);
  canvas.addEventListener('dblclick', function () { look.ty = 0; look.tp = 0; });     // 더블클릭: 시선 되돌리기
  function updateLook(t, dt) {
    var a = Math.min(1, dt * 10);
    look.yaw += (look.ty - look.yaw) * a; look.pitch += (look.tp - look.pitch) * a;
    camera.position.set(EYE.x, EYE.y + Math.sin(t * 1.1) * 0.02, EYE.z);    // 아주 작은 숨쉬기 흔들림
    camera.rotation.set(BASE_PITCH + look.pitch, look.yaw, 0);
  }

  // 금속/얼음 반사용 환경맵 (코드로 만든 작은 스튜디오, 테마별)
  var ENV_PANELS = {
    fire: { bg: 0x0a0504, panels: [[1.5, 1.25, 1.05, 0, 9, 2, 8, 8], [1.2, 0.45, 0.12, 9, 1, 3, 5, 9], [0.8, 0.1, 0.05, -9, 2, -3, 5, 9], [0.55, 0.55, 0.75, -2, 1, 10, 4, 6]] },
    radiance: { bg: 0x05080f, panels: [[1.3, 1.5, 1.8, 0, 9, 2, 8, 8], [1.5, 1.15, 0.5, 9, 1, 3, 5, 9], [0.3, 0.6, 1.2, -9, 2, -3, 5, 9], [0.7, 0.85, 1.1, -2, 1, 10, 4, 6]] },    // +21 신검
    apostolos: { bg: 0x04090d, panels: [[0.9, 1.5, 1.5, 0, 9, 2, 8, 8], [0.5, 0.9, 1.7, 9, 1, 3, 5, 9], [1.5, 0.3, 0.35, -9, 2, -3, 5, 9], [1.2, 1.0, 0.6, -2, 1, 10, 4, 6]] },    // +22 사도검 (청록 천장 · 푸른 판 · 붉은 판 · 금빛 판)
    illusionary: { bg: 0x02030a, panels: [[1.6, 1.7, 1.9, 0, 9, 2, 8, 8], [0.1, 0.4, 1.8, 9, 1, 3, 5, 9], [0.06, 0.25, 1.2, -9, 2, -3, 5, 9], [1.3, 1.4, 1.6, -2, 1, 10, 4, 6]] },   // +23 환상검 (흰 천장 · 파란 판 둘 · 흰 판)
    lucid: { bg: 0x07051a, panels: [[1.5, 1.5, 1.8, 0, 9, 2, 8, 8], [0.7, 0.3, 1.5, 9, 1, 3, 5, 9], [1.3, 0.4, 0.95, -9, 2, -3, 5, 9], [1.1, 1.05, 1.4, -2, 1, 10, 4, 6]] },   // +24 자각몽의 양날검 (흰 천장 · 보라 판 · 분홍 판 · 라벤더 판)
    singularity: { bg: 0x010102, panels: [[0.8, 0.85, 0.95, 0, 9, 2, 8, 8], [1.4, 0.7, 0.25, 9, 1, 3, 5, 9], [0.25, 0.28, 0.36, -9, 2, -3, 5, 9], [0.5, 0.5, 0.55, -2, 1, 10, 4, 6]] }   // +25 특이점검 (희미한 흰 천장 · 주황 판 · 어두운 회청색 판)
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
  // 평원 배경 — 하늘 · 풀밭 · 먼 언덕 · 풀 포기 · 구름 (전부 코드로 만든다)
  // ------------------------------------------------------------------
  var plains = new THREE.Group(); scene.add(plains);      // 평원의 모든 것 — 바이옴이 바뀌면(js/biome) 통째로 숨긴다
  function buildPlains() {
    var sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(SKY_ZENITH) }, bottom: { value: new THREE.Color(SKY_HORIZON) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(vP.y, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.55)), 1.0); }'
    }));
    sky.renderOrder = -1; plains.add(sky);

    var gc = document.createElement('canvas'); gc.width = gc.height = 256;      // 풀밭 결 (얼룩진 초록 + 짧은 풀잎 선)
    var g = gc.getContext('2d'), i;
    g.fillStyle = '#5f8a3a'; g.fillRect(0, 0, 256, 256);
    for (i = 0; i < 60; i++) {
      g.fillStyle = 'rgba(' + (Math.random() < 0.5 ? '70,110,40' : '120,150,60') + ',0.25)';
      g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, 10 + Math.random() * 30, 0, Math.PI * 2); g.fill();
    }
    for (i = 0; i < 1400; i++) {
      var x = Math.random() * 256, y = Math.random() * 256;
      g.strokeStyle = Math.random() < 0.5 ? 'rgba(45,80,25,0.55)' : 'rgba(150,180,80,0.45)';
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 3, y - 3 - Math.random() * 4); g.stroke();
    }
    var gTex = new THREE.CanvasTexture(gc);
    gTex.wrapS = gTex.wrapT = THREE.RepeatWrapping; gTex.repeat.set(90, 90); gTex.encoding = THREE.sRGBEncoding;
    gTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    var mat = new THREE.MeshStandardMaterial({ map: gTex, color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0.05 });
    var ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), mat);
    ground.rotation.x = -Math.PI / 2; ground.position.y = GROUND_Y; ground.receiveShadow = true;
    plains.add(ground);

    var hillMat = new THREE.MeshStandardMaterial({ color: 0x55803a, roughness: 1, metalness: 0, flatShading: true });
    var hillGeo = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    for (i = 0; i < 22; i++) {                                               // 지평선을 두르는 낮은 언덕
      var a = i / 22 * Math.PI * 2 + Math.random() * 0.2, r = 150 + Math.random() * 90;
      var hill = new THREE.Mesh(hillGeo, hillMat);
      hill.scale.set(40 + Math.random() * 50, 8 + Math.random() * 16, 30 + Math.random() * 30);
      hill.position.set(Math.cos(a) * r, GROUND_Y - 1, Math.sin(a) * r); hill.rotation.y = Math.random() * Math.PI;
      plains.add(hill);
    }

    var tufts = PERF.low ? 500 : 1400;                                       // 가까운 풀 포기
    var bladeGeo = new THREE.ConeGeometry(0.04, 0.32, 3); bladeGeo.translate(0, 0.16, 0);
    var blades = new THREE.InstancedMesh(bladeGeo, new THREE.MeshStandardMaterial({ color: 0x5d8f34, roughness: 0.9, flatShading: true }), tufts);
    var m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
    for (i = 0; i < tufts; i++) {
      var ang = Math.random() * Math.PI * 2, rad = 2.8 + Math.pow(Math.random(), 0.7) * 34;
      p.set(Math.cos(ang) * rad, GROUND_Y, Math.sin(ang) * rad);
      e.set((Math.random() - 0.5) * 0.5, Math.random() * Math.PI, (Math.random() - 0.5) * 0.5); q.setFromEuler(e);
      var s = 0.6 + Math.random() * 0.9; sc.set(s, s * (0.7 + Math.random() * 0.8), s);
      blades.setMatrixAt(i, m4.compose(p, q, sc));
      blades.setColorAt(i, col.setHSL(0.24 + Math.random() * 0.06, 0.5, 0.28 + Math.random() * 0.14));
    }
    plains.add(blades);

    var cc = document.createElement('canvas'); cc.width = 128; cc.height = 64;   // 구름
    var cg2 = cc.getContext('2d');
    for (i = 0; i < 9; i++) {
      var gx = 20 + Math.random() * 88, gy = 26 + Math.random() * 14, gr = 14 + Math.random() * 12;
      var rg = cg2.createRadialGradient(gx, gy, 0, gx, gy, gr);
      rg.addColorStop(0, 'rgba(255,255,255,0.9)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
      cg2.fillStyle = rg; cg2.fillRect(0, 0, 128, 64);
    }
    var cloudMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cc), fog: false, depthWrite: false, transparent: true, opacity: 0.85 });
    for (i = 0; i < 9; i++) {
      var ca = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, cr = 220 + Math.random() * 100;
      var cloud = new THREE.Sprite(cloudMat);
      cloud.position.set(Math.cos(ca) * cr, 45 + Math.random() * 50, Math.sin(ca) * cr);
      var cs = 60 + Math.random() * 60; cloud.scale.set(cs, cs * 0.4, 1);
      plains.add(cloud);
    }
    return mat;
  }

  // ------------------------------------------------------------------
  // 조명 + 그림자
  // ------------------------------------------------------------------
  var hemi = new THREE.HemisphereLight(0xbcd8ff, 0x4d6b2c, 0.75);      // 낮 하늘 / 풀밭 반사
  scene.add(hemi);

  var key = new THREE.DirectionalLight(0xfff1d8, 1.5);                 // 햇빛
  key.position.set(3.5, 9, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(PERF.low ? 1024 : 2048, PERF.low ? 1024 : 2048);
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
  var groundMat = buildPlains();

  var pedestalMat = new THREE.MeshStandardMaterial({ color: 0x2a2723, roughness: 0.9, metalness: 0, flatShading: true, envMapIntensity: 0.08 });      // 풀밭 위의 돌 받침대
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
    scene.environment = envMaps[(c && c.env) || theme];        // 배경(평원)·바닥·받침대 색은 테마와 상관없이 고정
    rim.color.set(s.rim); burst.color.set(s.burst);
    fill.color.set(s.fill || 0x7f95c8); fill.intensity = s.fill ? 0.8 : 0.25;      // +22: 보조광이 붉다 (윤곽광은 푸르다)
    document.body.className = 'theme-' + theme + (c && c.lunaria ? ' lunaria' : c && c.singularity ? ' singularity' : c && c.lucid ? ' lucid' : c && c.illusionary ? ' illusionary' : (c && c.apostolos ? ' apostolos' : (c && c.radiance ? ' radiance' : '')));
  }

  // ------------------------------------------------------------------
  // 검 배치: holder(자전·부유) > tilt(기울기) > sword
  // ------------------------------------------------------------------
  var HOLD_Y = 2.2;
  var holder = new THREE.Group(); holder.position.y = HOLD_Y; scene.add(holder);
  var tilt = new THREE.Group(); tilt.rotation.z = -0.42; holder.add(tilt);

  var current = null, level = 0, theme = 'fire', requestId = 0;
  var state = { autoRotate: true, explode: false, explodeT: 0, pop: 0 };

  var pendingUp = false;        // +26 을 얻었지만 모델을 불러오는 중 — 그동안 강화 · 판매 · 단계 변경을 막는다
  function mount(handle, c) {
    if (current) { tilt.remove(current.group); current.dispose(); }
    current = handle;
    handle.group.position.y = -1.0;           // 검의 중심이 회전축에 오도록
    tilt.add(handle.group);
    if (PERF.low) trimShadows(handle.group);
    applySceneTheme(theme, c);
    runeMat.color.copy(c.glowColor).multiplyScalar(Math.min(1, c.glow));
    buildStage(c);
  }

  function show(nextTheme, nextLevel, withFx) {
    nextLevel = Math.max(0, Math.min(SwordModel.MAX_LEVEL, nextLevel));
    if (window.Shop) window.Shop.saveLevel(nextLevel);      // 새로고침해도 검이 그대로 남는다
    var id = ++requestId;
    pendingUp = nextLevel === LUNARIA.LEVEL;
    provideSword(nextTheme, nextLevel).then(function (handle) {
      if (id !== requestId) { handle.dispose(); return; }
      pendingUp = false;
      level = nextLevel; theme = nextTheme;
      mount(handle, SwordModel.getConfig(theme, level));
      if (withFx) { state.pop = 1; flash(); }
      if (level === LUNARIA.LEVEL - 1) LUNARIA.load().catch(function () {});      // 다음 단계 모델을 미리 받아 둔다
      // 컷신 미리 불러오기는 하지 않는다: 숨은 iframe 이 WebGL 을 초기화하며 +19 등에서 심한 랙을 일으켰다.
      // 대신 강화 순간(암전 중)에 불러온다 — playHell() 이 불러올 때까지 검은 화면으로 기다린다.
      renderUI();
    }).catch(function (err) {
      pendingUp = false;
      console.error(err);
      document.getElementById('desc').textContent = '모델을 불러오지 못했습니다: ' + err.message;
    });
  }
  // 저사양: 작은 장식 조각은 그림자를 드리우지 않는다 (+19 검은 조각 130여 개가 그림자 패스에서 한 번씩 더 그려진다)
  var _sphere = new THREE.Sphere(), _scl = new THREE.Vector3();
  function trimShadows(root) {
    root.updateMatrixWorld(true);
    root.traverse(function (o) {
      if (!o.isMesh || !o.castShadow || !o.geometry) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      _sphere.copy(o.geometry.boundingSphere); o.getWorldScale(_scl);
      if (_sphere.radius * Math.max(_scl.x, _scl.y, _scl.z) < 0.12) o.castShadow = false;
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
    var pr = PERF.pr(2), g = cg, i;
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
  //   강화하는 순간 불러오고(암전 중 대기), 불러오지 못하면 기존 별빛 연출로 대신한다. Esc / 건너뛰기로 넘긴다.
  // ------------------------------------------------------------------
  //   +21 은 같은 방식으로 radiance.html (THE ABSOLUTE RADIANCE, 약 93초)을 재생한다.
  //   +22 는 apostolos.html (APOSTOLOS · THE FORGOTTEN SANCTUARY, 90초). 건너뛰어도 +22 검이 지급된다.
  //   +23 은 illusionary.html (ILLUSIONARY, 120초). 건너뛰어도 +23 검이 지급된다.
  //   +24 는 lucid.html (LUCID DREAM, 300초). 건너뛰어도 +24 검이 지급된다.
  //   +25 는 singularity.html (SINGULARITY, 60초). 건너뛰어도 +25 검이 지급된다.
  //   +26 은 lunaria.html (LUNARIA, 100초). 건너뛰어도 +26 검이 지급된다.
  var HELL_WAIT = 40000;
  var CUTS = { 20: 'sovereign.html?embed=1', 21: 'radiance.html?embed=1', 22: 'apostolos.html?embed=1', 23: 'illusionary.html?embed=1', 24: 'lucid.html?embed=1', 25: 'singularity.html?embed=1', 26: 'lunaria.html?embed=1' };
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
    if (window.Shop) window.Shop.saveLevel(next);           // 결과는 연출이 끝날 때가 아니라 지금 저장한다 (컷신 도중 새로고침 대비)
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
    tier: document.getElementById('tier'),
    up: document.getElementById('btn-up'), down: document.getElementById('btn-down'), test26: document.getElementById('btn-test26'), guard: document.getElementById('btn-guard'),
    rot: document.getElementById('btn-rot'), exp: document.getElementById('btn-exp'), flash: document.getElementById('flash')
  };

  // 강화 확률 — RATES[n] = +(n-1) → +n 성공 확률(%). 실패하면 +0 으로 돌아간다.
  var RATES = [0, 100, 100, 99, 97, 95, 92, 88, 84, 80, 75, 70, 65, 60, 55, 50, 45, 40, 35, 30, 25, 20, 15, 10, 2.5, 1, 0.5];
  el.rates = document.getElementById('rates'); el.hint = document.getElementById('hint');
  el.ratesBtn = document.getElementById('btn-rates'); el.sell = document.getElementById('btn-sell');
  var HINT_DEFAULT = el.hint.textContent;
  // 건틀릿 행운은 확률에 곱한다 (행운 +10% → 확률 ×1.1). 더하면 낮은 확률 구간이 몇 배씩 쉬워져 +24(1억분의 1)가 무너진다.
  function luck() { return window.Shop ? window.Shop.getLuck() : 0; }
  // 모든 행운 배율은 Luck(js/luck.js) 한곳에서 곱해진다. 강화 확률은 반드시 이 함수로만 구한다 (일반 강화 · WARPER · 확률표 · 버튼 표시 공용).
  window.Luck.set('gauntlet', function () { return 1 + luck() / 100; });
  function rateOf(n) { return RATES[n] === undefined ? 0 : Math.min(100, Math.round(RATES[n] * window.Luck.mult() * 100) / 100); }
  function renderRates() {
    el.rates.innerHTML = '';
    for (var n = 1; n <= SwordModel.MAX_LEVEL; n++) {
      var s = document.createElement('span');
      s.className = n === level + 1 ? 'cur' : '';
      s.innerHTML = '+' + (n - 1) + '→+' + n + ' <b>' + rateOf(n) + '%</b>';
      el.rates.appendChild(s);
    }
  }
  function say(text, cls) { el.hint.textContent = text; el.hint.className = 'hint ' + (cls || ''); }
  // 경제 (밸런스 기준은 시도 1회 ≈ 1클릭)
  //   강화를 시도할 때마다 reward 코인. 실패하면 검이 소멸(+0)하고, 방지권 NEED[현재 단계] 장이 있으면 그만큼 써서 막는다.
  //   NEED 가 단계마다 커지는 까닭: 1장으로 늘 막을 수 있으면 판매 코인으로 방지권을 무한히 사서 +24 까지 약 100번 만에 간다.
  //   판매가 SELL 은 +11 부터 '그 단계까지 쓴 방지권 값'보다 낮게 잡아, 높은 단계일수록 판매로 본전을 다 찾지 못한다.
  //   +6 부터 판매가가 방지권 1장 값(1000)을 넘는다 → +5 이하로 파는 건 손해, +6 이상부터 이익.
  var NEED = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 4, 5, 6, 8, 12, 30, 80, 200, 1000, 5000, 10000];
  var SELL = [0, 50, 100, 200, 400, 700, 1500, 2300, 3400, 5000, 7000, 8400, 10000, 12000, 14000, 17000, 20000, 24000, 29000, 35000, 42000, 62000, 160000, 540000, 8800000, 350000000, 1600000000];
  function reward(n) { return n * 10; }
  var busy = false;               // 포션 연출 · WARPER 진행 중에는 강화 · 판매 · 단계 변경을 모두 막는다
  function idle() { return !busy && !pendingUp && !cine.on && !hell.on; }
  function validLevel(lv) { return lv === Math.floor(lv) && lv >= 0 && lv <= SwordModel.MAX_LEVEL; }
  // 강화 1회의 결과 계산 — 화면 · 저장과 분리해 일반 강화와 WARPER 가 같은 규칙을 쓴다.
  //   lv 현재 단계 · tickets 보유 방지권 · sure ABSOLUTE 효과(확률을 무시하고 성공)
  //   소멸의 재 ASH — 이 단계의 검이 소멸하면 나온다. 방지권으로 지키면 나오지 않는다 (지킬지 태울지 고르게 한다)
  var ASH = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 5, 10, 25, 80, 300, 300, 300, 300];
  function ashOf(lv) {                       // SOLAR FORGE 를 끼면 30% 더 — 소수점은 확률로 올려 적은 양에서도 평균이 맞는다
    var a = ASH[lv]; return a && window.Shop && window.Shop.getGauntlet() === 'solar' ? a + Math.floor(a * 0.3 + Math.random()) : a;
  }
  function guarding() { return !window.Shop || window.Shop.isGuard(); }
  //   moon LUNAR EMPRESS 의 상태 { n 센 횟수, sure 남은 확정 횟수 } — 여기서 1회만큼 진행시킨다. 확정이 남아 있으면 ABSOLUTE 보다 먼저 쓴다.
  var MOON_EVERY = 100, MOON_CHANCE = 0.5, MOON_SURE = 2;
  function resolve(lv, tickets, sure, moon) {
    var bless = !!moon && moon.sure > 0, omen = null; if (bless) sure = false;
    var rate = sure || bless ? 100 : rateOf(lv + 1), need = NEED[lv], ok = sure || bless || Math.random() * 100 < rate;
    if (moon) {
      if (bless) moon.sure--;
      if (++moon.n >= MOON_EVERY) { moon.n = 0; omen = Math.random() < MOON_CHANCE ? 'yes' : 'no'; if (omen === 'yes') moon.sure = MOON_SURE; }
    }
    var back = !ok && !!window.Shop && window.Shop.getGauntlet() === 'chrono' && Math.random() < 0.1;      // CHRONO ARBITER: 실패를 되감아 단계를 지키고 방지권도 쓰지 않는다
    var kept = !ok && !back && guarding() && tickets >= need;
    return { from: lv, to: ok ? lv + 1 : (kept || back ? lv : 0), ok: ok, kept: kept, back: back, bless: bless, omen: omen, rate: rate, gain: reward(lv + 1), need: need, tickets: kept ? need : 0, ash: ok || kept || back ? 0 : ashOf(lv), sure: !!sure };
  }
  function dropText(drops) {
    return drops && drops.length ? ' · 포션 획득: ' + drops.map(function (id) { return Shop.potion(id).name; }).join(', ') : '';
  }
  function tryEnhance() {
    if (level >= SwordModel.MAX_LEVEL || !idle()) return;
    var moon = Shop.getMoon(), r = resolve(level, Shop.getTickets(), Shop.isArmed(), moon);
    var drops = Shop.settle({ coins: r.gain, tickets: r.tickets, ash: r.ash, absolute: r.sure, attempts: 1, moon: moon });      // 코인 · 방지권 · ABSOLUTE 소모를 한 번에 반영
    if (!drops) return;
    if (drops.length && window.GauntletForge && Shop.getGauntlet() === 'mono') window.GauntletForge.pulse();      // 가면이 열려 ○ 로 답한다
    var tail = ' · +' + r.gain + ' 코인' + dropText(drops);
    if (r.omen) { tail += r.omen === 'yes' ? ' · 만월! 다음 ' + MOON_SURE + '번의 강화가 반드시 성공합니다' : ' · 만월이 축복 없이 기울었습니다'; if (window.GauntletForge) window.GauntletForge.pulse(r.omen); }
    if (r.ok) {
      say((r.sure ? 'ABSOLUTE — 반드시 성공!' : r.bless ? '월화의 축복 — 반드시 성공!' : '강화 성공! (확률 ' + r.rate + '%)') + tail, 'ok');
      if (r.sure && window.Potions) window.Potions.absoluteHit();
      enhance(r.to);
    }
    else if (r.back) { say('되감기! 실패가 없던 일이 되었습니다 (+' + r.from + ' 유지 · 방지권 소모 없음)' + tail, 'ok'); state.pop = 0.6; if (window.GauntletForge) window.GauntletForge.pulse(); }
    else if (r.kept) { say('강화 실패! 방지권 ' + r.need + '장으로 소멸을 막았습니다 (남은 ' + Shop.getTickets() + '장)' + tail, 'ok'); state.pop = 0.4; }
    else {
      var short = r.ash ? ' · 소멸의 재 +' + r.ash : guarding() && Shop.getTickets() > 0 ? ' (방지권 ' + r.need + '장 필요 · 보유 ' + Shop.getTickets() + '장)' : '';
      say('강화 실패… 검이 소멸했습니다' + short + tail, 'fail'); setLevel(0, true);
    }
  }
  // 검을 팔면 코인과 함께 원석 GEMS[n] 을 받는다 (건틀릿 제작 재료). +6 부터 나오고, 높은 단계로 팔수록 시도 1회당 원석이 많다.
  var GEMS = [0, 0, 0, 0, 0, 0, 9, 14, 19, 26, 34, 44, 57, 74, 96, 120, 160, 210, 270, 350, 520, 1900, 6600, 27000, 470000, 20000000, 90000000];
  function gemsOf(lv) { return Math.round(GEMS[lv] * (window.Shop && window.Shop.getGauntlet() === 'abyss' ? 1.1 : 1)); }      // ABYSS LEVIATHAN 을 끼면 원석 +10%
  var selling = false;            // 판매 후 검이 +0 으로 바뀔 때까지 다시 팔 수 없다 (코인 · 원석 중복 지급 방지)
  function sellSword() {
    if (selling || level < 1 || !idle()) return;
    var price = SELL[level], gems = gemsOf(level);
    selling = true;
    Shop.addCoins(price); Shop.addGems(gems);
    say('+' + level + ' 검 판매 · ' + price.toLocaleString('ko-KR') + ' 코인' + (gems ? ' · 원석 ' + gems.toLocaleString('ko-KR') : ''), 'ok');
    setLevel(0, true);
  }

  // 제단에 바치기 (gauntlet-ui.js 가 부른다): 지금 검을 소모하고 건틀릿의 제물 수를 하나 올린다
  function offerSword(id) {
    if (selling || level < 1 || !idle() || !Shop.addOffer(id, level)) return false;
    selling = true; say('+' + level + ' 검을 제단에 바쳤습니다', 'ok'); setLevel(0, true); return true;
  }

  function renderUI() {
    var c = SwordModel.getConfig(theme, level);
    el.lv.textContent = '+' + c.level;
    el.name.textContent = c.name;
    el.desc.textContent = c.desc;
    el.tier.textContent = c.tier;
    el.tier.className = c.level >= 20 ? 'myth' : (level > 10 ? 'hi' : '');
    var moon = window.Shop && window.Shop.getMoon(), bless = moon ? moon.sure : 0, armed = !!(window.Shop && window.Shop.isArmed()) || bless > 0;
    el.up.disabled = busy || level >= SwordModel.MAX_LEVEL;
    el.up.classList.toggle('sure', armed && level < SwordModel.MAX_LEVEL);
    el.up.textContent = level >= SwordModel.MAX_LEVEL ? '최대 강화' : (armed ? '강화하기 (100% · ' + (bless ? '월화의 축복 ' + bless + '회' : 'ABSOLUTE') + ')'
      : '강화하기 (' + rateOf(level + 1) + '%)' + (level >= 10 && guarding() ? ' · 방지 ' + NEED[level] + '장' : ''));
    el.guard.textContent = guarding() ? '방지권 켬' : '방지권 끔'; el.guard.classList.toggle('active', guarding()); el.guard.disabled = busy;
    renderRates();
    if (level < 1) selling = false;
    el.sell.disabled = busy || level < 1;
    el.sell.textContent = level < 1 ? '검 판매' : '검 판매 (' + SELL[level].toLocaleString('ko-KR') + (GEMS[level] ? ' · 원석 ' + gemsOf(level).toLocaleString('ko-KR') : '') + ')';
    el.test26.disabled = busy || level >= LUNARIA.LEVEL;
    el.down.disabled = busy || level <= 0;
    el.rot.classList.toggle('active', state.autoRotate);
    el.exp.classList.toggle('active', state.explode);
  }
  function flash() {
    el.flash.classList.remove('go'); void el.flash.offsetWidth; el.flash.classList.add('go');
  }
  el.up.addEventListener('click', tryEnhance);
  // 테스트용: 확률 · 코인 · 방지권을 거치지 않고 바로 +26 으로 (컷신은 재생된다). 정식 공개 전에 이 버튼을 뺀다.
  el.test26.addEventListener('click', function () { if (idle() && level < LUNARIA.LEVEL) { say('테스트 · 바로 +26'); enhance(LUNARIA.LEVEL); } });
  el.sell.addEventListener('click', sellSword);
  el.guard.addEventListener('click', function () { if (!idle()) return; Shop.setGuard(!Shop.isGuard()); renderUI(); say(Shop.isGuard() ? '방지권 켬 · 실패해도 방지권으로 검을 지킵니다' : '방지권 끔 · 실패하면 소멸합니다 (+16 이상은 소멸의 재 획득)'); });
  el.down.addEventListener('click', function () { if (busy || pendingUp) return; setLevel(level - 1, false); say(HINT_DEFAULT); });
  el.ratesBtn.addEventListener('click', function () { el.rates.hidden = !el.rates.hidden; el.ratesBtn.classList.toggle('active', !el.rates.hidden); });
  el.rot.addEventListener('click', function () { state.autoRotate = !state.autoRotate; renderUI(); });
  el.exp.addEventListener('click', function () { state.explode = !state.explode; renderUI(); });

  // ------------------------------------------------------------------
  // 루프
  // ------------------------------------------------------------------
  // 해상도 자동 조절: 최근 프레임이 느리면 배율을 15%씩 낮추고(최저 0.55), 여유가 생기면 천천히 되돌린다
  var frameMs = [], lastAdapt = 0, frameNo = 0;
  function adaptRes(ms, now) {
    frameMs.push(ms); if (frameMs.length > 40) frameMs.shift();
    if (frameMs.length < 40 || now - lastAdapt < 1500) return;
    var avg = 0; for (var i = 0; i < frameMs.length; i++) avg += frameMs[i]; avg /= frameMs.length;
    var next = prScale;
    if (avg > 22 && prScale > 0.55) next = Math.max(0.55, prScale * 0.85);
    else if (avg < 14 && prScale < 1) next = Math.min(1, prScale * 1.1);
    if (next !== prScale) { prScale = next; renderer.setPixelRatio(BASE_PR * prScale); lastAdapt = now; frameMs.length = 0; }
  }
  function resize() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    var pr = renderer.getPixelRatio();
    if (canvas.width !== Math.floor(w * pr) || canvas.height !== Math.floor(h * pr)) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
  }
  var world = { renderer: renderer, plains: plains, hemi: hemi, key: key, groundY: GROUND_Y, after: null };      // 바이옴(js/biome)이 배경을 바꿀 때 쓴다. after: 장면을 그린 뒤의 화면 효과
  var clock = new THREE.Clock(), frameHooks = [];
  function frame() {
    var raw = clock.getDelta(), dt = Math.min(raw, 0.05), t = clock.elapsedTime;
    if (!hell.on && !state.hold) adaptRes(raw * 1000, t * 1000);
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
    for (var fi = 0; fi < frameHooks.length; fi++) frameHooks[fi](t, dt);     // 건틀릿 등 외부 모듈의 프레임 갱신
    cineFrame();
    updateLook(t, dt);
    if (PERF.low && (frameNo++ & 1) === 0) renderer.shadowMap.needsUpdate = true;
    if (!(hell.on && hell.ready) && !state.hold) { renderer.render(scene, camera); if (world.after) world.after(t); }    // 컷신 중 · 화면을 가리는 창이 떠 있을 때는 뷰어를 그리지 않는다
    requestAnimationFrame(frame);
  }

  // 디버그/연동용
  window.SwordViewer = {
    setLevel: setLevel, setTheme: setTheme, show: show, enhance: enhance, refresh: renderUI,
    getLevel: function () { return level; }, getTheme: function () { return theme; },
    offer: offerSword, idle: idle, state: state, holder: holder, source: SWORD_SOURCE, rates: RATES,
    scene: scene, camera: camera, world: world, covered: function () { return hell.on || !!state.hold; }, onFrame: function (fn) { frameHooks.push(fn); },
    // 포션(potion.js) 연동 — 잠금 · 강화 계산 · 단계 올리기. 단계는 절대 낮추지 않는다.
    potion: {
      max: SwordModel.MAX_LEVEL, idle: idle, validLevel: validLevel, resolve: resolve, say: say,
      lock: function (v) { busy = !!v; renderUI(); },
      raise: function (target, fx) { if (!validLevel(target) || target <= level) return false; show(theme, target, fx !== false); return true; },
      set: function (target) { if (validLevel(target) && target !== level) show(theme, target, true); }       // WARPER 결과 반영 (실패로 내려간 단계 포함)
    }
  };

  show('fire', 5, false);
  frame();
})();
