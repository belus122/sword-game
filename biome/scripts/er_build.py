# ERROR BIOME 지형 에셋 — blender -b --python biome/scripts/er_build.py
#   만드는 것: biome/ERROR_BIOME.blend · ERROR_BIOME.glb · magma-sword/js/biome/er-data.js (GLB 를 스크립트로 감싼 것)
#   좌표: 받침대가 원점, 지면 z = 0, 화면 안쪽이 +Y (three 에서는 -Z)
#   정점 색: R 주변 차폐(AO) · G 붉은 발광 · B 보라 발광 · A 0 기본 / 0.5 남은 풀밭 / 1 빠진 텍스처(체크무늬)
import bpy, bmesh, os, sys, math, base64
import numpy as np
from mathutils import noise, Vector
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rng = np.random.default_rng(404)
bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene
U = lambda a, b: float(rng.uniform(a, b))

class Geo:
    def __init__(s): s.v = []; s.f = []; s.c = []
    def box(s, c, d, col=(0, 0, 0), rz=0, skip='', top=None):
        """가운데 c, 크기 d. col = (붉은 발광, 보라 발광, 표식). skip 은 안 보이는 면(d 아래 · u 위)"""
        n = len(s.v); cs, sn = math.cos(rz), math.sin(rz)
        for z in (-.5, .5):
            for x, y in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)):
                X, Y = x * d[0], y * d[1]; s.v.append((c[0] + X * cs - Y * sn, c[1] + X * sn + Y * cs, c[2] + z * d[2]))
        for k, q in (('d', (3, 2, 1, 0)), ('u', (4, 5, 6, 7)), ('s', (0, 1, 5, 4)), ('s', (1, 2, 6, 5)), ('s', (2, 3, 7, 6)), ('s', (3, 0, 4, 7))):
            if k in skip: continue
            s.f.append([n + i for i in q]); s.c.append([top if k == 'u' and top else col] * 4)
    def make(s, name, mat):
        me = bpy.data.meshes.new(name); me.from_pydata(s.v, [], s.f); me.materials.append(mat)
        a = me.color_attributes.new('Mask', 'FLOAT_COLOR', 'CORNER'); a.data.foreach_set('color', np.array([(1, *c) for q in s.c for c in q], 'f').ravel())
        me.color_attributes.new('AO', 'FLOAT_COLOR', 'CORNER'); o = bpy.data.objects.new(name, me); SC.collection.objects.link(o); return o

def material(name, rift=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (.02, .012, .025, 1); b.inputs['Roughness'].default_value = .5
    if rift: b.inputs['Emission Color'].default_value = (.35, .02, .8, 1); b.inputs['Emission Strength'].default_value = 2; return m
    at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'Mask'; sp = nt.nodes.new('ShaderNodeSeparateColor'); cb = nt.nodes.new('ShaderNodeCombineColor')
    ad = nt.nodes.new('ShaderNodeMath'); ad.inputs[1].default_value = .35; ad.operation = 'MULTIPLY'; ax = nt.nodes.new('ShaderNodeMath')
    L = nt.links.new; L(at.outputs['Color'], sp.inputs[0]); L(sp.outputs[2], ad.inputs[0]); L(sp.outputs[1], ax.inputs[0]); L(ad.outputs[0], ax.inputs[1])
    L(ax.outputs[0], cb.inputs[0]); L(sp.outputs[2], cb.inputs[2]); L(cb.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 3
    return m
CORR, RIFT = material('Corrupt'), material('Rift', True)
RED, PUR, OFF, CHK, GRS = (1, 0, 0), (0, 1, 0), (0, 0, 0), (0, 0, 1), (0, 0, .5)

# 1. 바닥 — 높이가 어긋난 타일. 틈으로 아래의 발광면이 새어 나온다. 멀수록 타일이 커진다
g = Geo()
for size, r0, r1 in ((1.6, 2.0, 17), (4.8, 17, 62)):
    n = int(r1 / size) + 1
    for i in range(-n, n + 1):
        for j in range(-n, n + 1):
            x, y = i * size, j * size; d = max(abs(x), abs(y))
            if d >= r1 or (r0 > 5 and d < r0 - .1) or math.hypot(x, y) > r1 or (size > 2 and y < -20): continue
            calm = min(1, max(0, (math.hypot(x, y) - 3.2) / 16)); w = noise.noise(Vector((x * .06, y * .06, 3)))
            h = -.1 + calm * (round((w * 3 + U(-.5, .5)) * 3) / 3 * .75)
            if rng.random() < .07 * calm: h += U(1, 3.2) * (1 if size < 2 else 2)
            if rng.random() < .06 * calm: continue                                  # 빠진 타일
            k = rng.random(); top = CHK if k < .05 else OFF; col = RED if k > .975 and calm > .2 else OFF
            g.box((x, y, h - 1.2), (size * .955, size * .955, 2.4), col, skip='d', top=top)
g.v += [(-70, -26, -1.7), (70, -26, -1.7), (70, 66, -1.7), (-70, 66, -1.7)]; g.f.append([len(g.v) - 4 + i for i in range(4)]); g.c.append([(.55, .1, 0)] * 4)
ground = g.make('Ground', CORR)

# 2. 기둥 — 층마다 옆으로 밀린 판. 가로로 늘어난 픽셀 줄, 위쪽은 정육면체로 부서져 흩어진다
g = Geo()
spots = [(-13, 13, 3.4, 13), (15, 17, 4, 17), (-24, 24, 6, 27), (25, 31, 6.5, 33), (-12, 37, 5, 21), (13, 44, 6, 25), (-40, 38, 8, 40), (44, 48, 9, 46), (-23, 56, 8, 34), (-24, 2, 4.5, 15), (26, 5, 5, 19), (-34, -12, 7, 24), (36, -13, 7, 26), (58, 24, 9, 38), (-58, 18, 9, 36)]
for x, y, w, H in spots:
    z, rz = -1.5, U(-.25, .25)
    while z < H:
        t = min(U(.12, .42) * w, 3.2); f = max(0, z / H); sh = U(-.55, .55) * w if rng.random() < .3 else U(-.04, .04) * w; q = w * (1 - .25 * f) * U(.9, 1.04)
        g.box((x + sh, y + U(-.06, .06) * w, z + t / 2), (q, q, t), OFF, rz, top=CHK if rng.random() < .12 else None)
        for _ in range(2):                                                           # 판에 파인 듯한 작은 블록
            s = U(.12, .3) * w; g.box((x + sh + U(-.4, .4) * q, y - q * .5, z + t * .5), (s, .22 * w, t * U(.3, .8)), OFF, rz)
        if rng.random() < .2: L = U(1.2, 3) * w; g.box((x + sh + math.copysign(L / 2, sh or 1), y - q * .3, z + t * U(.3, .7)), (L, .1 * w, .05 * w), PUR if rng.random() < .6 else RED, rz)
        z += t; gap = .035 * w; g.box((x + sh * .5, y, z + gap / 2), (q * .86, q * .86, gap), RED if rng.random() < .62 else PUR, rz, skip='du'); z += gap
    for i in range(26):
        f = rng.random() ** 1.6; s = w * U(.06, .26) * (1 - .6 * f); sp = .35 + .9 * f
        g.box((x + U(-sp, sp) * w, y + U(-sp, sp) * w, H + f * H * .5 + s), (s, s, s), PUR if rng.random() < .14 else OFF, rz)
towers = g.make('Monoliths', CORR)

# 3. 산 — 지평선의 언덕이 깨져 정점 몇 개가 하늘로 터져 나갔다
g = Geo()
for i in range(17):
    a = i / 17 * math.tau + U(-.1, .1); rr = U(95, 175); cx, cy = math.sin(a) * rr, math.cos(a) * rr; W, H, N = U(38, 60), U(8, 18), 11; base = len(g.v); hot = {}
    for r in range(N + 1):
        for c in range(N + 1):
            u, v = c / N * 2 - 1, r / N * 2 - 1; q = max(0, 1 - u * u) * max(0, 1 - v * v); x, y = cx + u * W + U(-1, 1) * 2, cy + v * W * .7 + U(-1, 1) * 2
            z = H * q * (.75 + .6 * noise.noise(Vector((x * .05, y * .05, i)))) - 2
            if q > .25 and rng.random() < .085: k = U(1.6, 4.4); z = z * k + 6; x += U(-14, 14); y += U(-6, 6); hot[len(g.v)] = 1 if rng.random() < .55 else 2
            g.v.append((x, y, z))
    for r in range(N):
        for c in range(N):
            p = base + r * (N + 1) + c
            for t in ((p, p + 1, p + N + 2), (p, p + N + 2, p + N + 1)):
                g.f.append(list(t)); g.c.append([(1, 0, 0) if hot.get(k) == 1 else (0, 1, 0) if hot.get(k) == 2 else OFF for k in t])
hills = g.make('Hills', CORR)

# 4. 균열 — 하늘이 픽셀 계단 모양으로 찢어졌다. 안쪽 면은 게임에서 셰이더로 칠한다
g, rf = Geo(), Geo(); Y, px, rows = 78, 1.5, 44
for r in range(rows):
    t = r / (rows - 1); half = (math.sin(math.pi * t) ** .8) * 8 * (1 + .55 * noise.noise(Vector((r * .35, 1, 0)))); mid = 9 * noise.noise(Vector((r * .11, 7, 0)))
    if rng.random() < .16: mid += U(-6, 6)
    a, b = round((mid - half) / px) * px, round((mid + half) / px) * px + px; z = 1 + r * px
    rf.v += [(a, Y, z), (b, Y, z), (b, Y, z + px), (a, Y, z + px)]; n = len(rf.v); rf.f.append([n - 4, n - 3, n - 2, n - 1]); rf.c.append([OFF] * 4)
    for e, sd in ((a, -1), (b, 1)):
        g.box((e + sd * .3, Y, z + px / 2), (.5, 2.2, px), PUR, skip='')
        for k in range(rng.integers(1, 4)): s = px * U(.4, 1.1); g.box((e + sd * U(1.4, 9) , Y + U(-5, 3), z + U(-.5, .5) * px), (s * U(1, 3.5), s, s), OFF if rng.random() < .75 else RED)
rim = g.make('RiftRim', CORR); rift = rf.make('Rift', RIFT)

# 5. 떠오른 평원 조각 — 원래 풀밭이 뜯겨 올라간 것. 조각마다 따로 움직인다
isl = []
for i, (x, y, z, rad) in enumerate(((-9, 9, 6.2, 2.6), (9.5, 11, 7.6, 3), (-17, 27, 14, 5), (18, 26, 13, 4.4), (4, 33, 19, 3.6), (-6, 22, 11.5, 1.9))):
    g = Geo(); c = rad / 5; n = 6; H = {}
    for a in range(-n, n + 1):
        for b in range(-n, n + 1):
            d = math.hypot(a, b) / 5.2 + .3 * noise.noise(Vector((a * .4, b * .4, i * 9)))
            if d < 1: H[a, b] = max(1, round((1 - d) * 6 * U(.6, 1.35)))
    for (a, b), h in H.items():
        t = .16 * c * rng.integers(0, 3); g.box((a * c, b * c, t / 2 - .2 * c), (c, c, .4 * c + t), GRS, skip='d')
        g.box((a * c, b * c, -.4 * c - h * c / 2), (c, c, h * c), CHK if rng.random() < .16 else OFF, skip='u')
        if rng.random() < .3: s = c * U(.2, .5); g.box((a * c, b * c, -.4 * c - h * c - U(.6, 3) * c), (s, s, s), PUR if rng.random() < .4 else OFF)
    o = g.make('Island%d' % i, CORR); o.location = (x, y, z); isl.append(o)

# AO 를 정점 색에 굽고 R 채널에 넣는다
SC.render.engine = 'CYCLES'; SC.cycles.samples = 24; SC.world = bpy.data.worlds.new('W'); SC.world.light_settings.distance = 6
objs = [ground, towers, hills, rim] + isl
for o in objs:
    me = o.data; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    me.color_attributes.active_color = me.color_attributes['AO']; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    n = len(me.loops) * 4; ao, mk = np.empty(n, 'f'), np.empty(n, 'f'); me.color_attributes['AO'].data.foreach_get('color', ao); me.color_attributes['Mask'].data.foreach_get('color', mk)
    ao, mk = ao.reshape(-1, 4), mk.reshape(-1, 4); mk[:, 0] = np.round(np.clip(ao[:, 0], .03, 1) * 24) / 24; me.color_attributes['Mask'].data.foreach_set('color', mk.ravel())
    me.color_attributes.remove(me.color_attributes['AO']); me.color_attributes.active_color = me.color_attributes['Mask']; me.color_attributes.render_color_index = 0
    bm = bmesh.new(); bm.from_mesh(me); cl = bm.loops.layers.float_color['Mask']                       # 다른 조각에 완전히 묻혀 보이지 않는 면은 지운다
    dead = [f for f in bm.faces if max(l[cl][0] for l in f.loops) < .05 and max(l[cl][1] + l[cl][2] for l in f.loops) < .5]; bmesh.ops.delete(bm, geom=dead, context='FACES'); bm.to_mesh(me); bm.free()
    print('ER', o.name, '지운 면', len(dead), 'AO %.2f~%.2f 평균 %.2f' % (ao[:, 0].min(), ao[:, 0].max(), ao[:, 0].mean()), '삼각형', sum(len(p.vertices) - 2 for p in me.polygons))
rift.data.color_attributes.remove(rift.data.color_attributes['AO'])

# 확인용 카메라 (게임과 같은 자리) · 조명
cam = bpy.data.objects.new('GameCam', bpy.data.cameras.new('GameCam')); SC.collection.objects.link(cam); cam.location = (0, -9.6, 5.35); cam.rotation_euler = (math.pi / 2 - math.atan2(3, 9.6) + .22, 0, 0)
cam.data.sensor_fit = 'VERTICAL'; cam.data.angle = math.radians(50); SC.camera = cam
sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN')); SC.collection.objects.link(sun); sun.rotation_euler = (.7, .3, 0); sun.data.energy = 2.5; sun.data.color = (1, .45, .4)
SC.world.use_nodes = True; SC.world.node_tree.nodes['Background'].inputs[0].default_value = (.10, .006, .012, 1)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(R, 'ERROR_BIOME.blend'))
bpy.ops.object.select_all(action='DESELECT')
for o in objs + [rift]: o.select_set(True)
glb = os.path.join(R, 'ERROR_BIOME.glb')
bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_normals=False, export_texcoords=False, export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_yup=True)
raw = open(glb, 'rb').read(); js = os.path.join(os.path.dirname(R), 'magma-sword', 'js', 'biome', 'er-data.js')
open(js, 'w', encoding='utf8', newline='\n').write('/* biome/scripts/er_build.py 가 만든 파일. 직접 고치지 않는다. */\nwindow.ERROR_BIOME_DATA="' + base64.b64encode(raw).decode() + '";\n')
print('ER glb', len(raw), 'js', os.path.getsize(js))
if 'check' in sys.argv: SC.cycles.samples = 24; SC.render.resolution_x, SC.render.resolution_y = 1280, 800; SC.render.image_settings.file_format = 'JPEG'; SC.render.filepath = os.path.join(R, 'renders', 'ERROR_BIOME_check.jpg'); bpy.ops.render.render(write_still=True)
