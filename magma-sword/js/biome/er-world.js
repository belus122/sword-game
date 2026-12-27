/* er-world.js — ERROR BIOME 의 3D 화면. Biome 의 error-start / error-end 에 맞춰 켜고 끈다.
 *   지형은 Blender 로 만든 er-data.js (biome/scripts/er_build.py). 게임이 뜬 뒤 한가할 때 미리 받아 둔다. 아직 못 받았으면 하늘 · 조명만 먼저 바꾸고 받는 대로 나타난다.
 *   하늘 · 균열 · 떠다니는 오류 창 · 입자 · 화면 효과(RGB 분리, 조각 밀림)는 여기서 만든다.
 *   조명을 새로 추가하지 않는다: 조명 수가 바뀌면 검의 재질까지 모두 다시 컴파일되어 순간 멈춘다. */
(function (global) {
  'use strict';
  var THREE = global.THREE, V = global.SwordViewer, B = global.Biome; if (!V || !B) return;
  var LOW = !!(global.PERF && global.PERF.low), CALM = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var W = V.world, S = V.scene, uT = { value: 0 }, uG = { value: 0 }, root = null, land = null, loading = null, on = false, t0 = 0, islands = [], panels = [], shake = 0, nextHit = 0, tail = 0;
  var HASH = 'float h1(float n){return fract(sin(n*12.9898)*43758.5453);} float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\n';

  // ---- 지형 재질: 정점 색으로 차폐 · 발광 · 표식을 읽고, 층마다 옆으로 밀리는 깨짐을 정점에서 만든다
  function landMat() {
    var m = new THREE.MeshStandardMaterial({ color: 0x080509, roughness: 0.62, metalness: 0.2, flatShading: true, vertexColors: true, envMapIntensity: 0.16 });
    m.onBeforeCompile = function (s) {
      s.uniforms.uT = uT; s.uniforms.uG = uG;
      s.vertexShader = 'uniform float uT,uG;varying vec3 vO,vW;\n' + HASH + s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvO=position;vec4 w0=modelMatrix*vec4(position,1.);vW=w0.xyz;float dd=length(w0.xz);' +
        'float bd=floor(w0.y*.8),tk=floor(uT*6.),cel=floor((w0.x+w0.z*.3)/11.);float hit=step(.955-.12*uG,h2(vec2(bd+cel*7.,tk)))*smoothstep(7.,16.,dd)*step(-1.,w0.y);' +
        'transformed.x+=hit*(h2(vec2(bd,tk+3.))-.5)*(1.4+dd*.045);' +
        'transformed.y+=smoothstep(8.,30.,dd)*(1.-step(-.2,w0.y))*sin(uT*.9+floor(w0.x/4.8)*1.7+floor(w0.z/4.8)*2.3)*.12;');
      s.fragmentShader = 'uniform float uT,uG;varying vec3 vO,vW;\n' + HASH + s.fragmentShader.replace('#include <color_fragment>',
        'vec3 fn=abs(normalize(cross(dFdx(vO),dFdy(vO))));vec2 cu=fn.y>.6?vO.xz:(fn.x>.6?vO.zy:vO.xy);float ao=vColor.r;' +
        'float ck=step(.8,vColor.a),gr=step(.3,vColor.a)*(1.-ck);vec2 ci=floor(cu*1.25);float cb=mod(ci.x+ci.y,2.);' +
        'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.035,.055,.016),gr);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.006,.004,.009),ck);diffuseColor.rgb*=.25+.75*ao;')
        .replace('#include <emissivemap_fragment>', 'float fl=.72+.28*step(.35,h2(vec2(floor(vW.y*1.4)+floor(vW.x*.2),floor(uT*5.))));' +
        'totalEmissiveRadiance+=(vec3(1.25,.045,.03)*vColor.g+vec3(.52,.09,1.45)*vColor.b)*fl*(1.+.6*uG);totalEmissiveRadiance+=vec3(.30,.02,.52)*ck*cb*(.55+.45*fl);');
    };
    return m;
  }
  var riftMat = new THREE.ShaderMaterial({ uniforms: { uT: uT, uG: uG }, side: THREE.DoubleSide, fog: false, toneMapped: false,
    vertexShader: 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float uT,uG;varying vec3 vP;' + HASH + 'void main(){vec2 p=vP.xy;float tk=floor(uT*8.);p.x+=step(.9,h2(vec2(floor(p.y/1.5),tk)))*3.;' +
      'float d=0.;vec3 c=vec3(.03,0.,.07);for(int i=0;i<4;i++){float k=1.+float(i)*.7;vec2 q=floor(p*k*.42+vec2(h1(float(i))*9.,-uT*(.5+float(i)*.55)));float h=h2(q+float(i)*17.);' +
      'c+=step(.80,h)*mix(vec3(.30,.03,.95),vec3(.95,.03,.10),step(.93,h))*(.75-.14*float(i));}' +
      'vec2 g=floor(p/.75);c+=vec3(.35,.12,.62)*step(.965,h2(g+tk));c*=.8+.2*step(.5,fract(p.y*1.4));gl_FragColor=vec4(c*(1.+uG),1.);}' });

  function sky() {
    var m = new THREE.Mesh(new THREE.SphereGeometry(390, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: { uT: uT, uG: uG },
      vertexShader: 'varying vec3 vP;void main(){vP=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform float uT,uG;varying vec3 vP;' + HASH + 'void main(){float a=atan(vP.x,-vP.z),h=vP.y;float row=floor(h*46.),tk=floor(uT*3.);a+=step(.86,h2(vec2(row,tk)))*(h2(vec2(row,tk+9.))-.5)*.5;' +
        'float g=pow(1.-clamp(h,0.,1.),5.);vec3 c=mix(vec3(.006,.002,.010),vec3(.30,.006,.012),g);' +
        'vec2 q=floor(vec2(a*16.,h*46.));float n=h2(q+floor(uT*.7+h2(q)*5.));c+=vec3(.20,.03,.42)*step(.93,n)*smoothstep(.03,.25,h)*(1.-smoothstep(.35,.8,h));' +
        'c+=vec3(.42,.02,.03)*step(.972,n)*g;c*=.86+.14*step(.5,fract(h*150.));gl_FragColor=vec4(c,1.);}' }));
    m.renderOrder = -1; m.frustumCulled = false; return m;
  }

  // ---- 떠다니는 오류 창: 멈춘 창을 끌 때처럼 잔상이 계단으로 겹친다
  var MSG = [['ERROR', '0x0000001F', 'terrain.dat NOT FOUND'], ['WARNING', 'BIOME = null', 'fallback failed'], ['치명적 오류', '세계를 불러올 수 없습니다', 'code 404'], ['ERROR', 'LUCK OVERFLOW', 'x1.3 > x1.0'], ['SYSTEM', 'MEMORY CORRUPTED', '0xDEAD 0xBEEF 0xF00D'], ['ERROR', 'sword.enhance()', 'unexpected SUCCESS'], ['응답 없음', 'reality.exe', '끝내기 · 기다리기'], ['WARNING', 'SKY TEXTURE MISSING', 'using #FF0040']];
  function messages() {
    var cv = document.createElement('canvas'), g = cv.getContext('2d'), cw = 512, ch = 224, grp = new THREE.Group(); cv.width = cw * 2; cv.height = ch * 4;
    MSG.forEach(function (m, i) {
      var x = i % 2 * cw, y = Math.floor(i / 2) * ch, c = i % 3 === 1 ? '#8a3dff' : '#e0122a'; g.fillStyle = '#0c060f'; g.fillRect(x, y, cw, ch); g.fillStyle = c; g.fillRect(x, y, cw, 50); g.strokeStyle = c; g.lineWidth = 8; g.strokeRect(x + 4, y + 4, cw - 8, ch - 8);
      g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.font = '700 28px Consolas,"Malgun Gothic",monospace'; g.fillText(m[0], x + 20, y + 27); g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.moveTo(x + cw - 40, y + 17); g.lineTo(x + cw - 20, y + 37); g.moveTo(x + cw - 20, y + 17); g.lineTo(x + cw - 40, y + 37); g.stroke();
      g.font = '700 38px Consolas,"Malgun Gothic",monospace'; g.fillText(m[1], x + 24, y + 108, cw - 48); g.fillStyle = '#c9a9d6'; g.font = '26px Consolas,"Malgun Gothic",monospace'; g.fillText(m[2], x + 24, y + 164, cw - 48);
    });
    var tx = new THREE.CanvasTexture(cv); tx.encoding = THREE.sRGBEncoding; tx.anisotropy = 4;
    var mat = new THREE.MeshBasicMaterial({ map: tx, toneMapped: false, fog: true, side: THREE.DoubleSide });
    [[-6.4, 5.6, -5, 2.5], [6.6, 4.9, -4, 2.3], [-9.5, 2.6, -8, 2.8], [10.5, 8.2, -11, 3.6], [-4.6, 9.6, -13, 3.4], [5.4, 11.8, -17, 4], [-15, 9.5, -18, 5], [13.5, 2.4, -9, 3]].forEach(function (p, i) {
      var n = LOW ? 3 : 4 + i % 4, w = p[3], h = w * ch / cw, pos = [], uv = [], idx = [], k, sx = i % 2 ? -1 : 1, u = i % 2 / 2, v = 1 - (Math.floor(i / 2) + 1) / 4;
      for (k = 0; k < n; k++) {
        var ox = -sx * k * w * 0.075, oy = -k * h * 0.13, oz = -k * 0.05, b = k * 4;
        pos.push(ox - w / 2, oy - h / 2, oz, ox + w / 2, oy - h / 2, oz, ox + w / 2, oy + h / 2, oz, ox - w / 2, oy + h / 2, oz); uv.push(u, v, u + 0.5, v, u + 0.5, v + 0.25, u, v + 0.25); idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      var gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gm.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); gm.setIndex(idx);
      var me = new THREE.Mesh(gm, mat); me.position.set(p[0], p[1], p[2]); me.rotation.y = -p[0] * 0.035; grp.add(me); panels.push({ m: me, x: p[0], y: p[1], s: i * 1.7 });
    });
    return grp;
  }
  function motes() {                                        // 네모난 입자. 매끄럽게 움직이지 않고 격자 위를 끊겨 오른다
    var n = LOW ? 220 : 620, a = new Float32Array(n * 3), s = new Float32Array(n), g = new THREE.BufferGeometry(), i;
    for (i = 0; i < n; i++) { var r = 3 + Math.random() * 26, q = Math.random() * 6.283; a[i * 3] = Math.cos(q) * r; a[i * 3 + 1] = Math.random() * 16; a[i * 3 + 2] = Math.sin(q) * r - 6; s[i] = Math.random(); }
    g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('seed', new THREE.BufferAttribute(s, 1));
    var p = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uT: uT, uH: { value: 800 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: 'attribute float seed;uniform float uT,uH;varying vec3 vC;' + HASH + 'void main(){vec3 p=position;float tk=floor(uT*9.+seed*9.);p.y=mod(p.y+floor(uT*(3.+seed*5.))*.22,16.)-1.3;p.x+=step(.92,h2(vec2(seed*91.,tk)))*(h1(tk+seed)-.5)*4.;' +
        'vC=seed<.55?vec3(1.,.05,.07):seed<.9?vec3(.5,.1,1.):vec3(.1,.95,.9);vC*=step(.25,h2(vec2(tk,seed*37.)));vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=uH*(.03+.07*seed*seed)/max(1.,-v.z)*1.6;}',
      fragmentShader: 'varying vec3 vC;void main(){gl_FragColor=vec4(vC*.85,1.);}' }));
    p.frustumCulled = false; p.onBeforeRender = function (r) { p.material.uniforms.uH.value = r.domElement.height; }; return p;
  }

  // ---- 화면 효과: 다 그린 화면을 복사해 RGB 를 갈라 다시 그린다
  var post = null;
  function makePost() {
    var u = { tD: { value: null }, uT: uT, uA: { value: 0 }, uR: { value: new THREE.Vector2(1, 1) } };
    var m = new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: 'uniform sampler2D tD;uniform float uT,uA;uniform vec2 uR;varying vec2 vU;' + HASH + 'void main(){vec2 u=vU;float tk=floor(uT*12.);float r1=floor(u.y*(9.+6.*h1(tk))),r2=floor(u.y*54.);' +
        'float sl=step(1.-.42*uA,h2(vec2(r1,tk)))*(h2(vec2(r1,tk+5.))-.5)*.20*uA+step(1.-.25*uA,h2(vec2(r2,tk+2.)))*(h2(vec2(r2,tk+7.))-.5)*.07*uA;u.x=fract(u.x+sl);' +
        'vec2 bk=floor(u*vec2(uR.x/uR.y*11.,11.));float bh=step(1.-.13*uA,h2(bk+tk));u+=bh*(vec2(h2(bk+tk+1.),h2(bk+tk+2.))-.5)*.22;' +
        'vec2 c=vU-.5;float s=.0011+.0055*dot(c,c)+.012*uA+abs(sl)*.25;vec2 o=vec2(s,0.);vec3 k=vec3(texture2D(tD,u+o).r,texture2D(tD,u).g,texture2D(tD,u-o).b);' +
        'k=mix(k,k.brg*vec3(.9,.35,1.25)+vec3(.05,0.,.10),bh*.8);k*=.955+.045*sin(gl_FragCoord.y*1.6);k*=1.-dot(c,c)*.62;gl_FragColor=vec4(k,1.);}' });
    var sc = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; sc.add(q);
    return { u: u, sc: sc, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), tex: null, size: new THREE.Vector2(), at: new THREE.Vector2() };
  }
  function after() {
    var a = amp(); if (LOW && a < 0.02) return;             // 저사양은 알림 · 튐 순간에만 쓴다
    var r = W.renderer; r.getDrawingBufferSize(post.size); var w = Math.floor(post.size.x), h = Math.floor(post.size.y);
    if (!post.tex || post.tex.image.width !== w || post.tex.image.height !== h) { if (post.tex) post.tex.dispose(); post.tex = new THREE.FramebufferTexture(w, h, THREE.RGBAFormat); post.tex.minFilter = post.tex.magFilter = THREE.LinearFilter; post.u.tD.value = post.tex; post.u.uR.value.set(w, h); }
    r.copyFramebufferToTexture(post.at, post.tex); post.u.uA.value = a; var ac = r.autoClear; r.autoClear = false; r.render(post.sc, post.cam); r.autoClear = ac;
  }
  function amp() { return Math.min(1, shake) * (CALM ? 0.12 : 1); }

  // ---- 불러오기 · 켜기 · 끄기
  function load() {
    if (loading) return loading;
    loading = new Promise(function (ok, no) { var s = document.createElement('script'); s.src = 'js/biome/er-data.js'; s.onload = function () { s.remove(); ok(); }; s.onerror = function () { s.remove(); no(new Error('ERROR BIOME 지형 파일을 읽을 수 없습니다.')); }; document.head.appendChild(s); }).then(function () {
      var bin = atob(global.ERROR_BIOME_DATA), a = new Uint8Array(bin.length), i; delete global.ERROR_BIOME_DATA; for (i = 0; i < a.length; i++) a[i] = bin.charCodeAt(i);
      return new Promise(function (ok, no) { new THREE.GLTFLoader().parse(a.buffer, '', ok, no); });
    }).then(function (g) {
      var m = landMat(); land = g.scene; land.position.y = W.groundY;
      land.traverse(function (o) { if (!o.isMesh) return; o.material = o.name === 'Rift' ? riftMat : m; o.frustumCulled = o.name.indexOf('Island') === 0; if (o.name === 'Ground') o.receiveShadow = true; if (o.name.indexOf('Island') === 0) islands.push({ o: o, y: o.position.y, x: o.position.x, s: islands.length * 2.1 }); });
      build(); root.add(land); W.renderer.compile(S, V.camera); if (on) W.plains.visible = false;
    });
    loading.catch(function (e) { console.error(e); loading = null; });
    return loading;
  }
  function build() { if (root) return; root = new THREE.Group(); root.visible = on; root.add(sky()); root.add(messages()); root.add(motes()); S.add(root); post = makePost(); }
  function enter() {
    build(); on = true; t0 = uT.value; shake = 1.5; nextHit = uT.value + 4; root.visible = true; load().catch(function () {});
    S.background.setHex(0x040001); S.fog.color.setHex(0x120102); S.fog.near = 16; S.fog.far = 235;
    W.hemi.color.setHex(0x9a4bd0); W.hemi.groundColor.setHex(0x8a0c14); W.hemi.intensity = 0.62; W.key.color.setHex(0xff6a5a); W.key.intensity = 1.15;
    W.plains.visible = !land; W.after = after;
  }
  function leave() {                                        // 배경 · 조명은 원래 바이옴의 enter() 가 이미 되돌렸다. 여기서는 치우고 짧은 튐만 남긴다
    on = false; root.visible = false; shake = 1.1; tail = uT.value + 0.7;
  }
  V.onFrame(function (t, dt) {
    uT.value = t; if (!on) { if (W.after && post) { shake = Math.max(0, shake - dt * 1.7); if (t > tail) { W.after = null; shake = 0; if (post.tex) { post.tex.dispose(); post.tex = null; post.u.tD.value = null; } } } return; }
    shake = Math.max(0, shake - dt * 1.7);
    if (t > nextHit) { shake = 0.35 + Math.random() * 0.3; nextHit = t + 2.6 + Math.random() * 3; }      // 큰 튐은 2.6초보다 자주 오지 않는다 (번쩍임 방지)
    uG.value = CALM ? 0 : amp();
    islands.forEach(function (i) { i.o.position.y = i.y + Math.sin(t * 0.5 + i.s) * 0.35; i.o.rotation.y = Math.floor(t * 4) / 4 * 0.06 + i.s; });
    panels.forEach(function (p) { var k = Math.floor(t * 7 + p.s * 5), j = CALM || (k * 7919) % 23 !== 0 ? 0 : ((k % 5) - 2) * 0.35; p.m.position.x = p.x + j; p.m.position.y = p.y + Math.sin(t * 0.7 + p.s) * 0.22; });
  });
  B.on(function (e) { if (e === 'error-start') enter(); else if (e === 'error-end') leave(); });
  setTimeout(function () { (global.requestIdleCallback || function (f) { setTimeout(f, 1); })(function () { load().catch(function () {}); }); }, 5000);
  global.ErrorWorld = { load: load, on: function () { return on; }, ready: function () { return !!land; }, hit: function (v) { shake = v; } };
})(window);
