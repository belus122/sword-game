"""Optional effects. Everything hangs under LUNARIA_FX in its own collection and is exported to its own GLB."""
import math, random
import bpy
from mathutils import Vector as V, Matrix
from lunaria_geometry import Builder, TAU

FRAMES = 240            # one seamless loop, 10 s at 24 fps


def empty(name, coll, parent=None, at=(0, 0, 0)):
    o = bpy.data.objects.new(name, None); o.empty_display_size = .1; o.location = at; o.parent = parent; coll.objects.link(o); return o


def spin(o, turns, axis=2):
    for f, a in ((1, 0), (FRAMES+1, turns*TAU)):
        r = list(o.rotation_euler); base = o.get('_r0', r[axis]); o['_r0'] = base; r[axis] = base+a; o.rotation_euler = r; o.keyframe_insert('rotation_euler', index=axis, frame=f)
    del o['_r0']


def make_effects(mats, coll):
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'; rnd = random.Random(12)
    root = empty('LUNARIA_FX', coll)
    b = Builder(); b.petal(Matrix.Translation((-.07, 0, 0)), .17, .040, 'FrostCrystal', elev=.25, curl=-.6, thick=.008, nu=4, nv=6)
    petal = b.build('FX_Petal', mats, coll).data; bpy.data.objects.remove(bpy.data.objects['FX_Petal'])
    b = Builder()                                                # six-armed snowflake, real geometry
    for i in range(6):
        d = V((math.cos(TAU*i/6), 0, math.sin(TAU*i/6))); b.tube([d*.006, d*.075], .0042, 'FrostCrystal', 4)
        for r, L in ((.030, .020), (.050, .015)):
            for s in (-1, 1): b.tube([d*r, d*r+Matrix.Rotation(s*TAU/6, 3, 'Y') @ d*L], .0032, 'FrostCrystal', 4)
    b.gem((0, 0, 0), .013, .008, 'Energy', 6, 'Y'); flake = b.build('FX_Snowflake', mats, coll).data; bpy.data.objects.remove(bpy.data.objects['FX_Snowflake'])
    for kind, me, cnt, turns in (('Petal', petal, 8, 1), ('Snowflake', flake, 8, -1)):
        orb = empty('FX_Orbit_'+kind, coll, root); spin(orb, turns)
        for i in range(cnt):
            a = TAU*(i+.37*rnd.random())/cnt; r = rnd.uniform(.72, 1.25); o = bpy.data.objects.new(f'FX_{kind}_{i}', me); coll.objects.link(o); o.parent = orb
            o.location = (math.cos(a)*r, math.sin(a)*r, -.5+4.1*((i*.618+(.3 if turns < 0 else 0)) % 1)); o.rotation_euler = [rnd.uniform(-.6, .6) for _ in range(3)]; s = rnd.uniform(.75, 1.45); o.scale = (s, s, s)
            spin(o, rnd.choice((-1, 1)), 1 if kind == 'Snowflake' else 0)
    b = Builder()                                                # light motes: one mesh, one draw call
    for i in range(72):
        a, z = rnd.random()*TAU, rnd.uniform(-1.2, 3.9); r = rnd.uniform(.38, 1.15); q = rnd.uniform(.004, .0115); c = V((math.cos(a)*r, math.sin(a)*r, z))
        b.loft([[c+V((math.cos(TAU*j/4)*q, math.sin(TAU*j/4)*q, 0)) for j in range(4)]], 'Energy', c-V((0, 0, q)), c+V((0, 0, q)), smooth=False)
    o = b.build('FX_Motes', mats, coll); o.parent = root; spin(o, 1)
    b = Builder()                                                # trails: two thin light threads climbing the blade
    for k in range(2):
        b.tube([(math.cos(a)*r, math.sin(a)*r*.8, z) for a, r, z in ((k*math.pi+q*TAU*1.6, .52-.30*q, .5+2.9*q) for q in (i/90 for i in range(91)))], lambda q: .0026*math.sin(math.pi*min(1, max(0, q)))+.0003, 'Energy', 4, up=(0, 0, 1))
    o = b.build('FX_Trails', mats, coll); o.parent = root; spin(o, -1)
    for k in range(2):                                           # aurora ribbons
        b = Builder(); rows = 48; me = bpy.data.meshes.new(f'FX_Aurora_{k}'); vs, fs, uv = [], [], []
        for i in range(rows+1):
            q = i/rows; a = k*math.pi+q*TAU*.62; r = .95+.12*math.sin(q*9+k); z = -.35+2.6*q
            for j, w in enumerate((-.24, .24)): vs.append((math.cos(a)*(r+w*.25), math.sin(a)*(r+w*.25), z+w)); uv.append((j, q))
        for i in range(rows): fs.append((2*i, 2*i+1, 2*i+3, 2*i+2))
        me.from_pydata(vs, [], fs); me.materials.append(mats['Ribbon']); L = me.uv_layers.new(name='UVMap')
        for lp in me.loops: L.data[lp.index].uv = uv[lp.vertex_index]
        me.polygons.foreach_set('use_smooth', [True]*len(fs)); o = bpy.data.objects.new(f'FX_Aurora_{k}', me); coll.objects.link(o); o.parent = root; spin(o, 1)
    me = bpy.data.meshes.new('FX_Pulse'); K = 48                    # soft halo that breathes behind the bloom
    me.from_pydata([(math.cos(TAU*i/K)*r, 0, math.sin(TAU*i/K)*r) for i in range(K) for r in (.52, .72)], [], [(2*i, 2*i+1, (2*i+3) % (2*K), (2*i+2) % (2*K)) for i in range(K)])
    me.materials.append(mats['Ribbon']); L = me.uv_layers.new(name='UVMap')
    for lp in me.loops: L.data[lp.index].uv = (lp.vertex_index % 2, .5)
    o = bpy.data.objects.new('FX_Pulse', me); coll.objects.link(o); o.parent = root; o.location = (0, 0, .10)       # gentle pulse around the bloom
    for f, s in ((1, 1.0), (61, 1.35), (121, 1.0), (181, 1.35), (241, 1.0)): o.scale = (s, s, s); o.keyframe_insert('scale', frame=f)
    return root
