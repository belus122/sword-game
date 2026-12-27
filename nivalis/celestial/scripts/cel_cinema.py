"""cel_cinema.py — 얼어붙은 산맥을 나는 용의 미리보기 영상과 정지 그림 (Blender EEVEE).
   blender -b nivalis/celestial/NIVALIS_CELESTIAL.blend --python nivalis/celestial/scripts/cel_cinema.py -- still 40,150,…       정지 그림
                                                                                                              -- frames 0 60    프레임 구간 (여러 개를 나눠 돌릴 수 있다)
                                                                                                              -- movie          모인 프레임을 mp4 로"""
import bpy, sys, os, math
import numpy as np
from mathutils import Vector, Matrix, noise
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); sys.path[:0] = [HERE, os.path.join(os.path.dirname(ROOT), 'scripts')]; A = sys.argv[sys.argv.index('--') + 1:]; OUT = os.path.join(ROOT, 'renders'); FR = os.path.join(OUT, 'frames'); os.makedirs(FR, exist_ok=True); FPS = 24; TOT = 432
if A[0] == 'movie':
    bpy.ops.wm.read_factory_settings(use_empty=True); SC = bpy.context.scene; SC.sequence_editor_create(); fs = sorted(f for f in os.listdir(FR) if f.endswith('.jpg')); st = SC.sequence_editor.strips.new_image('s', os.path.join(FR, fs[0]), 1, 1)
    for f in fs[1:]: st.elements.append(f)
    SC.frame_start, SC.frame_end = 1, len(fs); st.frame_final_duration = len(fs); SC.render.resolution_x, SC.render.resolution_y, SC.render.fps = 1280, 720, FPS; SC.view_settings.view_transform = 'Standard'; r = SC.render; r.image_settings.media_type = 'VIDEO'; r.image_settings.file_format = 'FFMPEG'; r.ffmpeg.format = 'MPEG4'; r.ffmpeg.codec = 'H264'; r.ffmpeg.constant_rate_factor = 'HIGH'; r.filepath = os.path.join(OUT, 'NIVALIS_CELESTIAL_preview.mp4'); r.use_file_extension = False
    bpy.ops.render.render(animation=True); print('CEL', len(fs), os.path.getsize(r.filepath)); sys.exit()
import cel_anim as AN, cel_rig as RG
from cel_head import lin
SC = bpy.context.scene; ar = bpy.data.objects['Rig']; ss = AN.ss
for o in list(bpy.data.objects):
    if o.type == 'MESH' and not o.name.endswith('_L0'): bpy.data.objects.remove(o)
# ---------------------------------------------------------------- 동작: 날다가 몸을 세워 포효하고 다시 난다. 몸은 휘어진 길을 따라간다
SPD = 15.0
def heading(t): return .42 * math.sin(t * .42 + .3) + .16 * math.sin(t * .9)
def climb(t): return .16 * math.sin(t * .55 + .8)
ts = np.arange(-40, TOT / FPS + 1, 1 / 60); hd = np.array([heading(t) for t in ts]); cl = np.array([climb(t) for t in ts]); vel = np.stack([np.sin(hd) * np.cos(cl), -np.cos(hd) * np.cos(cl), np.sin(cl)], 1) * SPD; path = np.cumsum(vel, 0) / 60; path -= path[np.argmin(abs(ts))]; path[:, 2] += 62
def at(t): return Vector([np.interp(t, ts, path[:, i]) for i in range(3)])
def shot(t): f = AN.fly(t); k = float(ss(9.6, 10.6, t) * (1 - ss(13.6, 15.0, t))); r = AN.roar(min(3.4, max(0, (t - 10.0) * .95))) if k else None; return f, k, r
def film(t):
    f, k, r = shot(t); f = dict(f)
    if k:
        q = AN.mix(f, r, k * .75); q['root'] = f['root']; q['pitch'] = np.where(AN.isn, q['pitch'], f['pitch'] + (r['pitch'] - f['pitch']) * k * .35 * (1 - AN.B)); q['yaw'] = f['yaw'] * (1 - .3 * k) + .3 * k * r['yaw'] * 0; q['air'] = 15.0; f = q
    lag = t - np.maximum(0, -AN.S) / SPD; lead = t + np.maximum(0, AN.S) / SPD * .5; u = np.where(AN.isn, lead, lag); f['yaw'] = f['yaw'] + np.array([heading(x) for x in u]); f['pitch'] = f['pitch'] + np.array([climb(x) for x in u]); f['head'] = f['head'] + [heading(t + .6), climb(t + .6), 0]; f['root'] = np.array(at(t)) + [0, 0, .7 * math.sin(t * 1.57)]; f['eye'] = (.12 * math.sin(t), 0); f['open'] = f['open'] + .18; return f
cache = os.path.join(FR, 'cinema_pose.npz')
if os.path.exists(cache): z = np.load(cache); L, loc, glow = z['L'], z['loc'], z['glow']
else:
    AN.FPS = FPS; solve = AN.solve; rad = RG.rad; RG.rad = lambda s: (rad(s)[0], -999.0)            # 하늘이라 땅 계산은 끈다
    Q, root, ext, grow, glow, pos = solve(film, TOT / FPS, False); M = np.array([tuple(ar.data.bones[n].matrix_local.to_quaternion()) for n in AN.NAME]); L = Q.copy(); w = AN.PAR >= 0; L[:, w] = AN.qm(AN.qc(Q[:, AN.PAR[w]]), Q[:, w]); L = AN.qm(AN.qm(np.broadcast_to(AN.qc(M), L.shape), L), np.broadcast_to(M, L.shape)); loc = root @ np.array(ar.data.bones['root'].matrix_local.to_3x3()); np.savez(cache, L=L, loc=loc, glow=glow)
ar.animation_data_clear(); pbs = [ar.pose.bones[n] for n in AN.NAME]
def pose(f):
    for b, q in zip(pbs, L[f]): b.rotation_quaternion = q; b.scale = (1, 1, 1)
    pbs[0].location = loc[f]; bpy.context.view_layer.update()
def bone(n): return ar.matrix_world @ ar.pose.bones[n].matrix
# ---------------------------------------------------------------- 재질: 잎과 깃은 빛이 비치고, 결정은 안쪽 색이 겹쳐 보인다
def rich(n, f): m = bpy.data.materials[n]; nt = m.node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); f(m, nt, b, nt.links)
def tinted(nt, b, L_, col):
    s = b.inputs['Base Color'].links[0].from_socket; x = nt.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; x.inputs[7].default_value = (*col, 1); L_.new(s, x.inputs[6]); L_.new(x.outputs[2], b.inputs['Base Color']); return x.outputs[2]
def glowing(nt, b, L_, base, rim, amt):                         # 가장자리 빛 = 구운 발광 + 비스듬히 볼수록 밝은 테
    lw = nt.nodes.new('ShaderNodeLayerWeight'); lw.inputs[0].default_value = .35; e = b.inputs['Emission Color'].links[0].from_socket if b.inputs['Emission Color'].links else None; mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'ADD'; mx.inputs[7].default_value = (*rim, 1); mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = amt; L_.new(lw.outputs['Facing'], mul.inputs[0]); L_.new(mul.outputs[0], mx.inputs[0]); 
    if e: L_.new(e, mx.inputs[6])
    else: mx.inputs[6].default_value = (*base, 1)
    L_.new(mx.outputs[2], b.inputs['Emission Color'])
def leafy(m, nt, b, L_):
    p = m.name == 'Plume'; c = tinted(nt, b, L_, (.42, .86, .92) if p else (.66, .96, .80)); glowing(nt, b, L_, (0, 0, 0), lin('2fb9c4'), .30 if p else .10); b.inputs['Emission Strength'].default_value = 2.0 if p else 1.5; tr = nt.nodes.new('ShaderNodeBsdfTranslucent'); ad = nt.nodes.new('ShaderNodeMixShader'); ad.inputs[0].default_value = .45 if p else .30; L_.new(c, tr.inputs[0]); o = next(x for x in nt.nodes if x.type == 'OUTPUT_MATERIAL'); L_.new(b.outputs[0], ad.inputs[1]); L_.new(tr.outputs[0], ad.inputs[2]); L_.new(ad.outputs[0], o.inputs[0]); b.inputs['Alpha'].default_value = .86 if p else 1
def icy(m, nt, b, L_): tinted(nt, b, L_, (.55, .90, 1)); glowing(nt, b, L_, lin('0d4a5c'), lin('7fe9f0'), .8); b.inputs['Emission Strength'].default_value = .55; b.inputs['Roughness'].default_value = .08; b.inputs['Coat Weight'].default_value = .6
rich('Leaf', leafy); rich('Plume', leafy); rich('Crystal', icy); rich('Head', lambda m, nt, b, L_: (tinted(nt, b, L_, (.82, .86, .95)), b.inputs['Coat Weight'].__setattr__('default_value', .25))); rich('Eye', lambda m, nt, b, L_: b.inputs['Emission Strength'].__setattr__('default_value', 1.5)); EYE = next(x for x in bpy.data.materials['Eye'].node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Emission Strength']
def material(n, col, rough, node=None): m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough; node and node(m.node_tree, b); return m
# ---------------------------------------------------------------- 산맥 · 골짜기 · 빙하 · 하늘 · 눈
def mount(nt, b):                                              # 가파른 곳은 바위와 푸른 얼음, 완만한 곳은 눈
    g = nt.nodes.new('ShaderNodeNewGeometry'); s = nt.nodes.new('ShaderNodeSeparateXYZ'); n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = .05; n.inputs['Detail'].default_value = 9; tc = nt.nodes.new('ShaderNodeTexCoord'); a = nt.nodes.new('ShaderNodeMath'); a.operation = 'MULTIPLY_ADD'; a.inputs[1].default_value = .5; r = nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position, r.color_ramp.elements[1].position = .80, 1.02; r.color_ramp.elements[0].color = (.035, .06, .10, 1); r.color_ramp.elements[1].color = (.40, .52, .66, 1); q = r.color_ramp.elements.new(.93); q.color = (.10, .19, .29, 1); L_ = nt.links; L_.new(g.outputs['Normal'], s.inputs[0]); L_.new(tc.outputs['Object'], n.inputs['Vector']); L_.new(n.outputs[0], a.inputs[0]); L_.new(s.outputs[2], a.inputs[2]); L_.new(a.outputs[0], r.inputs[0]); L_.new(r.outputs[0], b.inputs['Base Color']); bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .7; bp.inputs['Distance'].default_value = 5; L_.new(n.outputs[0], bp.inputs['Height']); L_.new(bp.outputs[0], b.inputs['Normal'])
end = at(TOT / FPS); N = 420; xs = np.linspace(-620, 620, N); ys = np.linspace(170, end.y - 760, int(N * 1.05)); V = []
for y in ys:
    cx = float(np.interp(-y, -path[:, 1], path[:, 0]))
    for x in xs:
        d = abs(x - cx * .8); e = ss(34, 250, d); p = Vector((x * .0062, y * .0062, 3.1)); h = noise.hetero_terrain(p, .9, 2.1, 6, .7); rg = noise.ridged_multi_fractal(p * .8, .95, 2.1, 7, 1.0, 2.0); V.append((x, y, -28 + 9 * h + float(e) * (62 * rg + 22 * h) + 18 * float(ss(260, 620, d))))
F = [(j * N + i, (j + 1) * N + i, (j + 1) * N + i + 1, j * N + i + 1) for j in range(len(ys) - 1) for i in range(N - 1)]; me = bpy.data.meshes.new('Mountains'); me.from_pydata(V, [], F); me.shade_smooth(); mo = bpy.data.objects.new('Mountains', me); SC.collection.objects.link(mo); me.materials.append(material('Mountain', (1, 1, 1), .75, mount))
if me.polygons[0].normal.z < 0: me.flip_normals()
bpy.ops.mesh.primitive_plane_add(size=3000, location=(0, -300, -20)); bpy.context.object.data.materials.append(material('Glacier', (.10, .25, .36), .16))
w = bpy.data.worlds.new('Storm'); SC.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']; tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.4, 1.4, 4.2); ns = nt.nodes.new('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value = 1.7; ns.inputs['Detail'].default_value = 8; ns.inputs['Distortion'].default_value = .5; rp = nt.nodes.new('ShaderNodeValToRGB'); rp.color_ramp.elements[0].position, rp.color_ramp.elements[1].position = .34, .74; rp.color_ramp.elements[0].color = (.022, .045, .062, 1); rp.color_ramp.elements[1].color = (.27, .37, .37, 1); nt.links.new(tc.outputs['Generated'], mp.inputs[0]); nt.links.new(mp.outputs[0], ns.inputs['Vector']); nt.links.new(ns.outputs[0], rp.inputs[0]); sx = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Generated'], sx.inputs[0]); mr = nt.nodes.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'; mr.inputs[1].default_value, mr.inputs[2].default_value = -.01, .22; nt.links.new(sx.outputs[2], mr.inputs[0]); mm = nt.nodes.new('ShaderNodeMix'); mm.data_type = 'RGBA'; mm.inputs[6].default_value = (.10, .176, .206, 1); nt.links.new(mr.outputs[0], mm.inputs[0]); nt.links.new(rp.outputs[0], mm.inputs[7]); nt.links.new(mm.outputs[2], bg.inputs[0]); bg.inputs[1].default_value = .85
def sun(d, e, c, sh=True): l = bpy.data.lights.new('Sun', 'SUN'); l.energy = e; l.color = c; l.angle = .03; l.use_shadow = sh; o = bpy.data.objects.new('Sun', l); SC.collection.objects.link(o); o.rotation_euler = Vector(d).to_track_quat('-Z', 'Y').to_euler()
sun((-.55, .45, -.62), 3.6, (.93, 1, .90)); sun((.7, -.5, -.05), 1.5, (.30, .75, 1), False); sun((0, .1, 1), .5, (.35, .6, .75), False)
def depth_fog():                                               # 거리 안개: 모든 재질 위에 거리만큼 하늘색을 섞는다 (부피 안개보다 훨씬 가볍다)
    for m in bpy.data.materials:
        if not m.use_nodes or m.name == 'Snow': continue
        nt = m.node_tree; o = next((x for x in nt.nodes if x.type == 'OUTPUT_MATERIAL'), None)
        if not o or not o.inputs[0].links: continue
        s = o.inputs[0].links[0].from_socket; cd = nt.nodes.new('ShaderNodeCameraData'); k = nt.nodes.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = -1 / 330; ex = nt.nodes.new('ShaderNodeMath'); ex.operation = 'EXPONENT'; g = nt.nodes.new('ShaderNodeNewGeometry'); sp = nt.nodes.new('ShaderNodeSeparateXYZ'); low = nt.nodes.new('ShaderNodeMapRange'); low.inputs[1].default_value, low.inputs[2].default_value, low.inputs[3].default_value, low.inputs[4].default_value = -28, 45, 2.6, .8; nt.links.new(g.outputs['Position'], sp.inputs[0]); nt.links.new(sp.outputs[2], low.inputs[0]); k2 = nt.nodes.new('ShaderNodeMath'); k2.operation = 'MULTIPLY'; em = nt.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = (.085, .15, .175, 1); mx = nt.nodes.new('ShaderNodeMixShader'); nt.links.new(cd.outputs['View Distance'], k.inputs[0]); nt.links.new(k.outputs[0], k2.inputs[0]); nt.links.new(low.outputs[0], k2.inputs[1]); nt.links.new(k2.outputs[0], ex.inputs[0]); nt.links.new(ex.outputs[0], mx.inputs[0]); nt.links.new(em.outputs[0], mx.inputs[1]); nt.links.new(s, mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs[0])
depth_fog()
rng = np.random.default_rng(4); sn = rng.random((2600, 3)); sm = bpy.data.materials.new('Snow'); sm.use_nodes = True; nt = sm.node_tree; nt.nodes.clear(); e = nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (.75, .9, .95, 1); e.inputs[1].default_value = .8; nt.links.new(e.outputs[0], nt.nodes.new('ShaderNodeOutputMaterial').inputs[0]); O = np.array([(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], float); sme = bpy.data.meshes.new('Snow'); sme.from_pydata([(0, 0, 0)] * (len(sn) * 6), [], [tuple(k * 6 + i for i in f) for k in range(len(sn)) for f in ((0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5))]); sme.materials.append(sm); so = bpy.data.objects.new('Snow', sme); SC.collection.objects.link(so); so.visible_shadow = False; sz = rng.uniform(.010, .030, len(sn))
def snow(t, cam): box = 60; p = sn * box + np.array([6 * t, 9 * t, -4.5 * t]); c = np.array(cam); p = (p - c) % box - box / 2 + c; d = np.linalg.norm(p - c, axis=1); s = np.where(d < 5, 0, sz)[:, None, None]; sme.vertices.foreach_set('co', ((p[:, None] + O[None] * s)).ravel()); sme.update()
# ---------------------------------------------------------------- 카메라 다섯 구간: 온몸 → 갈기 → 머리 → 눈 → 멀리
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); SC.collection.objects.link(cam); SC.camera = cam; cam.data.clip_end = 3000; cam.data.clip_start = .1
def rel(n, p): return bone(n).translation + Vector(p)
def frame_axes(t): h = heading(t); f = Vector((math.sin(h), -math.cos(h), 0)); return f, Vector((0, 0, 1)).cross(f), Vector((0, 0, 1))
def camera(t):
    f, l, u = frame_axes(t); e = lambda a, b: float(ss(a, b, t)); H = bone('head').translation; C = bone('s4').translation; Mn = bone('n2').translation
    if t < 4.2: k = e(-1, 4.6); return C + f * (44 - 14 * k) + l * (70 - 22 * k) + u * (12 + 4 * k), C.lerp(Mn, .25 + k * .55), 30 + 4 * k
    if t < 7.6: k = e(3.8, 7.8); return Mn - f * (12 - 24 * k) + l * (20 - 4 * k) + u * (6.5 - 2 * k), Mn + f * (1 + 6 * k) + u * .4, 34
    if t < 10.2: k = e(7.2, 10.6); return H + f * (9 - 2 * k) + l * (9.5 - 3 * k) - u * (.4 - 1.2 * k), H + f * (1.8 + .2 * k) + u * .1, 42 + 10 * k
    if t < 13.8: k = e(10.2, 13.8); return H + f * (20 + 3 * k) - l * (11 - 5 * k) - u * (4.0 + 1.0 * k), H + u * .9, 31
    k = e(13.6, 18.4); return C + f * (40 + 14 * k) - l * (36 - 10 * k) - u * (12 - 22 * k), H.lerp(C + f * 7 + u * 1, k), 30 - 2 * k
r = SC.render; r.engine = 'BLENDER_EEVEE'; SC.eevee.taa_render_samples = 24; SC.eevee.use_raytracing = False; SC.eevee.use_shadows = True;  r.resolution_x, r.resolution_y = 1280, 720; r.use_motion_blur = False; r.image_settings.file_format = 'JPEG'; r.image_settings.quality = 94; SC.view_settings.view_transform = 'AgX'; SC.view_settings.look = 'AgX - Medium High Contrast'; SC.view_settings.exposure = -.15; r.use_persistent_data = True
# 은은한 번짐
tree = bpy.data.node_groups.new('Glow', 'CompositorNodeTree'); SC.compositing_node_group = tree; tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor'); rl = tree.nodes.new('CompositorNodeRLayers'); gl = tree.nodes.new('CompositorNodeGlare'); go = tree.nodes.new('NodeGroupOutput'); tree.links.new(rl.outputs[0], gl.inputs['Image']); tree.links.new(gl.outputs[0], go.inputs[0])
for k, v in (('Type', 'Bloom'), ('Threshold', .9), ('Strength', .35), ('Size', .5), ('Clamp', True), ('Maximum', 2.5)):
    try: gl.inputs[k].default_value = v
    except Exception as ex: print('CEL glare', k, ex)
fl = [int(x) for x in A[1].split(',')] if A[0] == 'still' else range(int(A[1]), min(TOT, int(A[2])))
for f in fl:
    t = f / FPS; pose(f); p, g, lens = camera(t); p = p + Vector((math.sin(t * 1.3), math.cos(t * 1.1), math.sin(t * 1.7))) * .10; cam.location = p; cam.rotation_euler = (g - p).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens; snow(t, p); EYE.default_value = .8 + .45 * float(glow[f]); r.filepath = os.path.join(OUT, 'still_%03d.jpg' % f) if A[0] == 'still' else os.path.join(FR, 'f%04d.jpg' % f); bpy.ops.render.render(write_still=True)
print('CEL 끝', len(fl))
