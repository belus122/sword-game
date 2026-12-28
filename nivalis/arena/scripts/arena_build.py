# NIVALIS 전장의 유적과 얼음을 만든다.
#   blender -b --factory-startup --python arena_build.py -- <저장소 폴더>
#   결과: nivalis/arena/NIVALIS_ARENA.blend, magma-sword/js/nivalis/nv-arena-data.js (위치 · 법선 · 구석 그늘을 양자화해 담는다)
# 좌표는 게임과 같은 m 단위. Blender 의 Z 가 게임의 Y 가 된다. 수정(crystal)은 높이 1 로 가운데가 원점, 나머지는 바닥이 원점이다.
import bpy, bmesh, sys, os, math, random, base64, json, struct
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

ROOT = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
OUT = {}


def new(name, bm, bevel=0.0, seg=1, angle=35, weld=1e-4):
    if weld: bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    if bevel:
        m = ob.modifiers.new('b', 'BEVEL'); m.width = bevel; m.segments = seg; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(angle); m.harden_normals = False
    OUT[name] = ob
    return ob


def box(bm, sx, sy, sz, loc=(0, 0, 0), rot=None, taper=1.0, jit=0.0, rnd=None):
    vs = bmesh.ops.create_cube(bm, size=1)['verts']
    for v in vs:
        k = taper if v.co.z > 0 else 1.0
        v.co = Vector((v.co.x * sx * k, v.co.y * sy * k, v.co.z * sz))
        if jit: v.co += Vector((rnd.uniform(-jit, jit), rnd.uniform(-jit, jit), rnd.uniform(-jit, jit)))
    m = Matrix.Translation(loc) @ (rot or Matrix.Identity(4))
    for v in vs: v.co = m @ v.co
    return vs


def lathe(bm, prof, n, flute=None):
    rings = []
    for r, z in prof:
        ring = []
        for i in range(n):
            a = i / n * math.tau
            k = flute(i, z) if flute else 1.0
            ring.append(bm.verts.new((math.cos(a) * r * k, math.sin(a) * r * k, z)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[-1])
    return rings


def cut(bm, co, no):                      # 평면으로 잘라 내고 단면을 메운다
    r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_outer=True)
    e = [x for x in r['geom_cut'] if isinstance(x, bmesh.types.BMEdge)]
    if e: bmesh.ops.contextual_create(bm, geom=e)


# ---------------------------------------------------------------- 수정: 여러 방향의 결정면으로 깎는다
def crystal(name, seed, sides, tips, chips):
    R = random.Random(seed); bm = bmesh.new()
    lathe(bm, [(0.17, -0.5), (0.205, -0.12), (0.175, 0.28), (0.13, 0.5)], sides)
    for v in bm.verts: v.co.x *= 1.0 + R.uniform(-.10, .10); v.co.y *= 0.82 + R.uniform(-.10, .10)
    a0 = R.uniform(0, 6.28)
    for i in range(tips):                 # 뾰족한 끝을 이루는 비탈면들
        a = a0 + i / tips * math.tau + R.uniform(-.25, .25); s = R.uniform(.24, .48)
        n = Vector((math.cos(a), math.sin(a), s)).normalized(); cut(bm, Vector((0, 0, R.uniform(.44, .53))) + Vector((R.uniform(-.018, .018), R.uniform(-.018, .018), 0)), n)
    for i in range(chips):                # 옆면이 떨어져 나간 자리
        a = R.uniform(0, 6.28); z = R.uniform(-.3, .25); n = Vector((math.cos(a), math.sin(a), R.uniform(-.25, .35))).normalized(); cut(bm, Vector((0, 0, z)) + n * R.uniform(.135, .165), n)
    return new(name, bm, bevel=0.0055, seg=1, angle=12)


crystal('crystalA', 3, 6, 5, 3); crystal('crystalB', 11, 7, 4, 4); crystal('crystalC', 29, 5, 4, 5)


# ---------------------------------------------------------------- 기둥
FL = 40
def flute(i, z): return 1.0 if i % 2 == 0 else 0.915

def crack(ob, k, f):                      # 닳은 돌: 노이즈만큼 안으로 깎는다
    for v in ob.data.vertices:
        n = noise.fractal(v.co * f, 1.0, 2.0, 4); d = max(0.0, n) * k
        c = v.co.copy(); c.z = 0
        if c.length > .05: v.co -= c.normalized() * d


def column(name, h, broken, seed):
    R = random.Random(seed); bm = bmesh.new()
    box(bm, 2.9, 2.9, .34, (0, 0, -.05)); box(bm, 2.55, 2.55, .22, (0, 0, .23))
    lathe(bm, [(1.22, .34), (1.33, .42), (1.33, .52), (1.18, .60), (1.09, .66), (1.10, .74), (1.17, .80), (1.17, .88), (1.02, .95)], 32)
    n = 7 if broken else 9; pr = []
    for i in range(n):
        t = i / (n - 1); pr.append((1.0 - .15 * t ** 1.6, .95 + h * t))
    rings = lathe(bm, pr, FL, flute)
    if broken:
        for v in rings[-1]: v.co.z += -1.3 + 2.1 * noise.noise(Vector((v.co.x * 1.1 + seed, v.co.y * 1.1, 0))) + v.co.x * .75
    else:
        t = .95 + h
        lathe(bm, [(.86, t), (.97, t + .05), (.97, t + .13), (.87, t + .18), (.90, t + .42), (1.10, t + .74), (1.42, t + .92), (1.42, t + 1.0)], 32)
        for i in range(12):               # 머리를 감싸는 얼음 깃 모양의 조각
            a = i / 12 * math.tau; m = Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation((.98, 0, t + .56)) @ Matrix.Rotation(.42, 4, 'Y')
            for w, z0, z1 in ((.17, -.36, .10), (.12, .10, .42)): box(bm, .13, w * 2, z1 - z0, rot=m @ Matrix.Translation((0, 0, (z0 + z1) / 2)), taper=.62)
        box(bm, 3.0, 3.0, .26, (0, 0, t + 1.13)); box(bm, 3.3, 3.3, .22, (0, 0, t + 1.37))
        for s in (-1, 1):
            for u in (-1, 1): box(bm, .34, .34, .42, (s * 1.36, u * 1.36, t + .92), taper=1.35)
    ob = new(name, bm, bevel=.035, seg=1, angle=40, weld=0); crack(ob, .11, .9); return ob


column('columnA', 12, False, 1); column('columnB', 7.5, True, 5)


# ---------------------------------------------------------------- 아치: 뾰족한 고딕 아치, 쐐기돌을 하나씩 쌓는다
def arch():
    R = random.Random(8); bm = bmesh.new(); w, h = 4.5, 8.0
    for s in (-1, 1):
        box(bm, 2.5, 2.9, .5, (s * w, 0, .2)); z = .45
        while z < h - .1:
            hh = R.uniform(.9, 1.35); hh = min(hh, h - z)
            box(bm, 1.62 + R.uniform(-.05, .09), 1.95 + R.uniform(-.05, .09), hh - .035, (s * w + R.uniform(-.03, .03), R.uniform(-.03, .03), z + hh / 2), jit=.02, rnd=R); z += hh
        for u in (-1, 1): lathe_at(bm, [(.24, .5), (.2, .7), (.2, h - .55), (.32, h - .2), (.32, h)], 10, (s * (w - .88), u * .72, 0))
        box(bm, 2.35, 2.6, .42, (s * w, 0, h + .16))
    rad = 9.0; n = 9                       # 두 원호가 만나 꼭대기를 이룬다
    for s in (-1, 1):
        cx = -s * (rad - w); amax = math.acos((rad - w) / rad)
        for i in range(n):
            if s > 0 and i == 6: continue  # 빠진 돌
            a = (i + .5) / n * amax; m = Matrix.Translation((cx + s * math.cos(a) * rad, 0, h + .37 + math.sin(a) * rad)) @ Matrix.Rotation(-s * a, 4, 'Y')
            box(bm, 1.55 + R.uniform(-.06, .08), 1.85 + R.uniform(-.06, .08), rad * amax / n - .03, rot=m, jit=.025, rnd=R)
            box(bm, .30, 2.2, rad * amax / n - .05, rot=m @ Matrix.Translation((s * .84, 0, 0)))
    top = h + .37 + math.sin(math.acos((rad - w) / rad)) * rad
    box(bm, 1.25, 2.3, 1.9, (0, 0, top + .15), taper=.72); box(bm, .5, .5, 1.6, (0, 0, top + 1.7), taper=.12)
    ob = new('arch', bm, bevel=.05, seg=1, angle=40, weld=0); return ob


def lathe_at(bm, prof, n, loc):
    for ring in lathe(bm, prof, n):
        for v in ring: v.co += Vector(loc)


arch()


# ---------------------------------------------------------------- 무너진 벽: 가운데에 뾰족창이 남아 있다
def wall():
    R = random.Random(21); bm = bmesh.new(); top = lambda x: 6.4 * (.42 + .62 * (.5 + .5 * noise.noise(Vector((x * .22 + 3.1, 0, 0))) * 1.9))
    z = 0.0; row = 0
    while z < 7:
        hh = .92; x = -9 - (row % 2) * .9
        while x < 9:
            ww = R.uniform(1.5, 2.3); cx = x + ww / 2; hole = abs(cx - 1.2) < 1.35 and 1.6 < z < 4.9 - abs(cx - 1.2) * .6
            if z + hh * .5 < top(cx) + R.uniform(-.4, .4) and not hole: box(bm, ww - .05, 1.35 + R.uniform(-.09, .12), hh - .05, (cx, R.uniform(-.05, .05), z + hh / 2), rot=None, jit=.03, rnd=R)
            x += ww
        z += hh; row += 1
    for s in (-1, 1): box(bm, .3, 1.75, 3.2, (1.2 + s * 1.45, 0, 3.1))
    box(bm, 3.5, 1.85, .3, (1.2, 0, 1.45))
    for x in (-7.2, 6.6): box(bm, 1.4, 2.6, 4.2, (x, 0, 2.0), taper=.72, jit=.05, rnd=R)
    new('wall', bm, bevel=.055, seg=1, angle=40, weld=0)


wall()


# ---------------------------------------------------------------- 멀리 보이는 성: 첨탑 · 버팀벽 · 총안
def castle():
    bm = bmesh.new(); R = random.Random(4)
    def spire(x, y, r, h, n=8):
        lathe_at(bm, [(r * 1.18, 0), (r * 1.02, h * .10), (r * .86, h * .72), (r * .84, h * .90), (r * 1.10, h * .96), (r * 1.10, h), (r * .92, h * 1.005), (r * .50, h * 1.26), (r * .16, h * 1.58), (r * .02, h * 1.80)], n, (x, y, 0))
        for i in range(n):
            a = (i + .5) / n * math.tau; c, s = math.cos(a), math.sin(a)
            box(bm, r * .20, r * .24, h * .80, (x + c * r * .98, y + s * r * .98, h * .40), rot=Matrix.Rotation(a, 4, 'Z'), taper=.6)
            box(bm, r * .16, r * .16, h * .22, (x + c * r * 1.05, y + s * r * 1.05, h * 1.05), rot=Matrix.Rotation(a, 4, 'Z'), taper=.05)
    for t in [(0, 0, 8.5, 92), (-15, -5, 5, 58), (15, -5, 5, 63), (-28, -8, 4.4, 42), (29, -8, 4.4, 47), (-42, -13, 4, 30), (44, -12, 4, 33), (-7, 10, 4, 74), (9, 10, 4, 79), (-58, -16, 3.6, 24), (60, -16, 3.6, 22), (-21, 8, 3, 52), (22, 8, 3, 56)]: spire(*t)
    def curtain(x0, x1, y, h, d):
        box(bm, x1 - x0, d, h, ((x0 + x1) / 2, y, h / 2)); n = int((x1 - x0) / 3)
        for i in range(n): box(bm, 1.7, d + .8, 2.0, (x0 + (i + .5) * (x1 - x0) / n, y, h + 1))
    curtain(-42, 42, -9, 21, 7); curtain(-61, 61, -15, 12, 6); curtain(-17, 17, -3, 40, 11)
    for x in (-9, 9): box(bm, 7, 9, 26, (x, -4, 52), taper=.25)
    new('castle', bm, weld=0)


castle()


# ---------------------------------------------------------------- 도전자들의 검: 눈밭에 꽂혀 얼어붙었다 (칼끝이 아래, 원점이 땅)
def relic(name, L, w, guard, seed):
    R = random.Random(seed); bm = bmesh.new(); th = .085
    def ring(z, hw, t): return [bm.verts.new(p) for p in ((-hw, 0, z), (-hw * .30, -t, z), (hw * .30, -t, z), (hw, 0, z), (hw * .30, t, z), (-hw * .30, t, z))]
    rs = []; N = 13
    for i in range(N):
        t = i / (N - 1); z = -1.0 + (L + 1.0) * t; hw = w * (.80 + .20 * t + (.10 * math.sin(t * 9) if guard == 2 else 0)); hw -= .10 * w * (R.random() < .35)
        rs.append(ring(z, hw, th * (.7 + .3 * t)))
    for a, b in zip(rs, rs[1:]):
        for i in range(6): bm.faces.new((a[i], a[(i + 1) % 6], b[(i + 1) % 6], b[i]))
    bm.faces.new(list(reversed(rs[0]))); bm.faces.new(rs[-1]); z = L
    if guard == 0:
        for s in (-1, 1):
            box(bm, 1.0, .24, .24, (s * .55, 0, z + .04), rot=None, taper=1); box(bm, .30, .32, .46, (s * 1.08, 0, z + .02), taper=.7)
    elif guard == 1:
        for s in (-1, 1):
            for i in range(5): a = i / 4; box(bm, .34, .22 - .02 * i, .24 - .03 * i, (s * (.25 + .27 * i), 0, z - .30 * a * a * 1.6), rot=None)
    else:
        for s in (-1, 1):
            for i in range(6): a = i / 5; m = Matrix.Translation((s * (.2 + .62 * math.sin(a * 1.9)), 0, z - .72 * (1 - math.cos(a * 1.9)) * .8)) @ Matrix.Rotation(s * a * 1.7, 4, 'Y'); box(bm, .30, .20, .22 - .025 * i, rot=m)
    lathe_at(bm, [(.10, z), (.115, z + .35), (.10, z + 1.15), (.15, z + 1.2), (.15, z + 1.28)], 10, (0, 0, 0))
    for i in range(6): lathe_at(bm, [(.10, 0), (.135, .03), (.135, .07), (.10, .10)], 10, (0, 0, z + .20 + i * .15))
    g = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=.21)['verts']
    for v in g: v.co = Vector((v.co.x, v.co.y * .8, v.co.z * 1.1 + z + 1.45))
    core = [bm.verts.new(p) for p in ((-.20, -.17, z), (.20, -.17, z), (.20, .17, z), (-.20, .17, z), (0, -.20, z - .32), (0, .20, z - .32), (0, -.2, z + .3), (0, .2, z + .3))]
    bmesh.ops.convex_hull(bm, input=core)
    new(name, bm, bevel=.012, seg=1, angle=40, weld=0)


relic('swordA', 3.1, .30, 0, 2); relic('swordB', 3.8, .24, 1, 7); relic('swordC', 3.4, .38, 2, 13)


# ---------------------------------------------------------------- 바위: 층이 진 돌
def rock(name, seed):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1); R = random.Random(seed)
    for i in range(9):
        a = R.uniform(0, 6.28); n = Vector((math.cos(a), math.sin(a), R.uniform(-.3, .9))).normalized(); cut(bm, n * R.uniform(.62, .88), n)
    for v in bm.verts: v.co += v.co.normalized() * (noise.fractal(v.co * 1.9 + Vector((seed, 0, 0)), 1, 2, 3) * .10 + .035 * math.sin(v.co.z * 13 + seed))
    bmesh.ops.triangulate(bm, faces=bm.faces); new(name, bm, weld=.03)


rock('rockA', 1); rock('rockB', 6)


# ---------------------------------------------------------------- 구석의 그늘(AO)을 정점에 굽고 내보낸다
def hemi(n):
    out = []
    for i in range(n):
        z = math.sqrt((i + .5) / n); r = math.sqrt(1 - z * z); a = i * 2.399963; out.append(Vector((math.cos(a) * r, math.sin(a) * r, z)))
    return out


HEMI = hemi(40); dg = bpy.context.evaluated_depsgraph_get(); dg.update(); pack = {}; blob = bytearray()
SMOOTH = {'crystalA': 8, 'crystalB': 8, 'crystalC': 8, 'castle': 25, 'rockA': 26, 'rockB': 26}
for name, ob in OUT.items():
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < 1e-8], context='FACES'); bm.normal_update(); bm.faces.ensure_lookup_table()
    lim = math.cos(math.radians(SMOOTH.get(name, 32))); tree = BVHTree.FromBMesh(bm); size = max(max(abs(c) for c in v.co) for v in bm.verts); reach = 0.35 if name.startswith('crystal') else 14.0 if name == 'castle' else 1.8
    verts, idx, seen = [], [], {}
    for f in bm.faces:
        for l in f.loops:
            n = Vector((0, 0, 0))              # 각이 비슷한 이웃 면끼리만 법선을 섞는다 (넓은 면일수록 크게)
            for g in l.vert.link_faces:
                if g.normal.dot(f.normal) > lim: n += g.normal * g.calc_area()
            n = n.normalized() if n.length > 0 else f.normal; c = l.vert.co; key = tuple(round(x, 4) for x in c) + tuple(round(x, 2) for x in n)
            if key not in seen:
                q = n.to_track_quat('Z', 'Y'); occ = 0.0; o = c + f.normal * .002 * size + n * .004 * size
                for h in HEMI:
                    hit = tree.ray_cast(o, q @ h, reach)
                    if hit[0] is not None: occ += 1 - (hit[3] / reach) * .7
                seen[key] = len(verts); verts.append((c.copy(), n.copy(), min(1, occ / len(HEMI))))
            idx.append(seen[key])
    off = len(blob); s = size / 32767
    for c, n, o in verts: blob += struct.pack('<hhhBxbbbx', round(c.x / s), round(c.z / s), round(-c.y / s), round(o * 255), round(n.x * 127), round(n.z * 127), round(-n.y * 127))
    io = len(blob); assert len(verts) < 65536, name; blob += struct.pack('<%dH' % len(idx), *idx)
    while len(blob) % 4: blob += b'\0'
    pack[name] = [off, len(verts), io, len(idx), s]; print('MESH %-9s verts %6d tris %6d' % (name, len(verts), len(idx) // 3)); bm.free()

js = '/* nv-arena-data.js — 전장의 유적과 얼음 (Blender). nivalis/arena/scripts/arena_build.py 가 만든다. 직접 고치지 않는다. */\nwindow.NIVALIS_ARENA=%s;\n' % json.dumps({'m': pack, 'b': base64.b64encode(bytes(blob)).decode()}, separators=(',', ':'))
open(os.path.join(ROOT, 'magma-sword/js/nivalis/nv-arena-data.js'), 'w', encoding='utf-8', newline='\n').write(js); print('PACK', len(js) // 1024, 'KB')
x = 0
for ob in OUT.values(): ob.location.x = x; x += 14 if ob.name != 'castle' else 140
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'nivalis/arena/NIVALIS_ARENA.blend'), compress=True)
