"""LUNARIA cutscene - magic: snow, motes, drifting petals, ritual rings, light streams, seed of light, crystal shards, shockwave.
Every path is a pure function of time, so any frame can be rendered on its own."""
import math, random
import bpy, numpy as np
from mathutils import Vector as V, Matrix
from LUNARIA_Environment import Builder, NT, TAU, additive, collection, key, link, mesh, radius, ss, petal_mesh, flower_plan, FPS


# ------------------------------------------------------------------ dissolve: any material can be written in along a coordinate
def dissolve(mat, name, coord, edge=(.62, .48, 1), width=.10, glow=9.):
    """Copy of mat that only exists where coord(q) < front. Returns (material, data path of the front value)."""
    m = mat.copy(); m.name = name; q = NT(m); v = q.new('Value'); v.name = 'Front'; v.outputs[0].default_value = 99
    c = coord(q); p = q.new('NewGeometry').outputs['Position']; n = q.math('MULTIPLY', q.math('SUBTRACT', q.noise(p, 7, 3), .5), width*2.4); d = q.math('SUBTRACT', v.outputs[0], q.math('ADD', c, n))
    src = q.out.inputs[0].links[0].from_socket; em = q.new('Emission'); em.inputs[0].default_value = (*edge, 1); em.inputs[1].default_value = glow
    hot = q.new('MixShader'); q.put(hot.inputs[0], q.smooth(d, width, 0)); q.L.new(src, hot.inputs[1]); q.L.new(em.outputs[0], hot.inputs[2])
    cut = q.new('MixShader'); q.put(cut.inputs[0], q.math('GREATER_THAN', d, 0)); q.L.new(q.new('BsdfTransparent').outputs[0], cut.inputs[1]); q.L.new(hot.outputs[0], cut.inputs[2]); q.L.new(cut.outputs[0], q.out.inputs[0]); return m


def key_front(m, t, v, **k): key(m.node_tree, 'nodes["Front"].outputs[0].default_value', t, v, **k)


# ------------------------------------------------------------------ geometry-node particle fields
def particle_field(name, n, box, speed, sway, size, inst, coll, seed, fade=None):
    """n points inside box ((x0,y0,z0),(x1,y1,z1)); pos = wrap(p0 + speed*t) + sway*sin(). 'Amount' (0..1) sets how many exist."""
    r = np.random.default_rng(seed); lo, hi = np.array(box[0], float), np.array(box[1], float); P = lo+(hi-lo)*r.random((n, 3)); me = bpy.data.meshes.new(name); me.from_pydata(P.tolist(), [], [])
    vel = np.array(speed)*(.6+.8*r.random((n, 1)))+np.array(sway)*.25*(r.random((n, 3))-.5)
    for k, a in (('vel', vel), ('seed', r.random((n, 3)))): me.attributes.new(k, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', a.astype(np.float32).ravel())
    o = link(bpy.data.objects.new(name, me), coll); g = bpy.data.node_groups.new(name, 'GeometryNodeTree'); I = g.interface; I.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry'); am = I.new_socket('Amount', in_out='INPUT', socket_type='NodeSocketFloat'); am.default_value = 1.; I.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N, L = g.nodes, g.links; gi, go = N.new('NodeGroupInput'), N.new('NodeGroupOutput'); tm = N.new('GeometryNodeInputSceneTime').outputs['Seconds']
    def attr(k): a = N.new('GeometryNodeInputNamedAttribute'); a.data_type = 'FLOAT_VECTOR'; a.inputs[0].default_value = k; return a.outputs[0]
    def vm(op, *a):
        m = N.new('ShaderNodeVectorMath'); m.operation = op
        for i, x in enumerate(a):
            s = m.inputs['Scale'] if op == 'SCALE' and i == 1 else m.inputs[i]
            if hasattr(x, 'is_output'): L.new(x, s)
            else: s.default_value = x
        return m.outputs[0]
    def fm(op, *a, clamp=False):
        m = N.new('ShaderNodeMath'); m.operation = op; m.use_clamp = clamp
        for i, x in enumerate(a):
            if hasattr(x, 'is_output'): L.new(x, m.inputs[i])
            else: m.inputs[i].default_value = x
        return m.outputs[0]
    sd = attr('seed'); sp = N.new('ShaderNodeSeparateXYZ'); L.new(sd, sp.inputs[0]); w = vm('WRAP', vm('ADD', N.new('GeometryNodeInputPosition').outputs[0], vm('SCALE', attr('vel'), tm)), tuple(hi), tuple(lo))
    ph = vm('ADD', vm('SCALE', sd, TAU), vm('SCALE', vm('ADD', vm('SCALE', sd, .5), (.35, .28, .31)), tm)); pos = vm('ADD', w, vm('MULTIPLY', vm('SINE', ph), sway)); sx = N.new('ShaderNodeSeparateXYZ'); L.new(w, sx.inputs[0]); H = hi[2]-lo[2]
    edge = fm('MULTIPLY', fm('DIVIDE', fm('SUBTRACT', sx.outputs[2], lo[2]), H*.08, clamp=True), fm('DIVIDE', fm('SUBTRACT', hi[2], sx.outputs[2]), H*.08, clamp=True))     # no popping where the field wraps
    amt = fm('MULTIPLY', fm('SUBTRACT', gi.outputs['Amount'], sp.outputs[0]), 6., clamp=True); tw = fm('MULTIPLY_ADD', fm('SINE', fm('MULTIPLY_ADD', tm, 1.7, fm('MULTIPLY', sp.outputs[2], 40.))), .3, .7) if fade else 1.
    co = N.new('GeometryNodeObjectInfo'); co.transform_space = 'RELATIVE'; co.inputs[0].default_value = bpy.data.objects.get('CAM_Cinematic'); ds = N.new('ShaderNodeVectorMath'); ds.operation = 'DISTANCE'; L.new(pos, ds.inputs[0]); L.new(co.outputs['Location'], ds.inputs[1])
    edge = fm('MULTIPLY', edge, fm('SUBTRACT', fm('MULTIPLY', ds.outputs['Value'], .9), 1.6, clamp=True))      # nothing drifts into the lens
    sc = fm('MULTIPLY', fm('MULTIPLY', fm('MULTIPLY', edge, amt), tw), fm('MULTIPLY_ADD', fm('POWER', sp.outputs[1], 2.5), size[1]-size[0], size[0]))
    st = N.new('GeometryNodeSetPosition'); L.new(gi.outputs[0], st.inputs[0]); L.new(pos, st.inputs['Position']); ob = N.new('GeometryNodeObjectInfo'); ob.inputs[0].default_value = inst; ii = N.new('GeometryNodeInstanceOnPoints'); L.new(st.outputs[0], ii.inputs['Points']); L.new(ob.outputs['Geometry'], ii.inputs['Instance']); L.new(vm('SCALE', vm('ADD', ph, vm('SCALE', sd, 9.)), 1.3), ii.inputs['Rotation']); L.new(sc, ii.inputs['Scale']); L.new(ii.outputs[0], go.inputs[0])
    m = o.modifiers.new('Field', 'NODES'); m.node_group = g; o['amount_path'] = f'modifiers["Field"]["{am.identifier}"]'; o.visible_shadow = False; return o


def key_amount(o, t, v): m = o.modifiers['Field']; p = o['amount_path'].split('"]["')[1][:-2]; m[p] = 0.; key(o, o['amount_path'], t, v)


def make_fields(M, coll, T):
    hid = collection('VFX_Sources', coll)
    m, q, e = additive('VFX_Mote', (.60, .46, 1), 3.2); lw = q.new('LayerWeight'); lw.inputs[0].default_value = .5; q.put(e.inputs[1], q.math('MULTIPLY', q.smooth(lw.outputs[1], .9, 0), 3.4)); M['Mote'] = m
    b = Builder()
    for k in range(3):                                          # six-armed snowflake with side branches
        R = Matrix.Rotation(k*math.pi/3, 4, 'Z'); b.tube([R @ V((x, 0, 0)) for x in (-1, -.5, 0, .5, 1)], .045, 'Silver', 4, up=(0, 0, 1))
        for s in (-1, 1):
            for x, l in ((.45, .36), (.72, .22)):
                for y in (-1, 1): b.tube([R @ V((s*(x+l*.62*t), y*l*t, 0)) for t in (0, .5, 1)], .032, 'Silver', 4, up=(0, 0, 1))
    fm = M['Silver'].copy(); fm.name = 'VFX_Flake'; P = NT(fm).bsdf.inputs; P['Emission Color'].default_value = (.72, .72, 1, 1); P['Emission Strength'].default_value = .55; flake = b.build('SRC_Flake', {'Silver': fm}, hid)
    me = bpy.data.meshes.new('SRC_Mote'); import bmesh; bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1); bm.to_mesh(me); bm.free(); me.materials.append(m); me.polygons.foreach_set('use_smooth', [True]*len(me.polygons)); mote = link(bpy.data.objects.new('SRC_Mote', me), hid)
    for o in (flake, mote): o.location = (0, 0, -60); o.hide_render = True
    snow = particle_field('VFX_Snow', 1100, ((-17, -24, 0), (17, 14, 13)), (.07, .03, -.34), (.35, .35, .10), (.010, .032), flake, coll, 1)
    motes = particle_field('VFX_Motes', 1000, ((-15, -20, .05), (15, 15, 8)), (0, 0, .24), (.45, .45, .15), (.006, .026), mote, coll, 2, True)
    dust = particle_field('VFX_RitualDust', 420, ((-3.6, -3.6, .4), (3.6, 3.6, 8.5)), (0, 0, .62), (.30, .30, .1), (.006, .024), mote, coll, 3, True)
    key_amount(snow, (0, 3, 12, 60, 78, 86, 100), (.30, .35, .62, .55, .5, 1, 1)); key_amount(motes, (0, 18, 24, 36, 56, 78, 82, 100), (0, 0, .28, .62, .5, .4, 1, .9)); key_amount(dust, (0, 38.5, 46, 56, 76, 78, 81, 86, 100), (0, 0, .5, .8, .45, .9, 1, .35, .25))


# ------------------------------------------------------------------ petals that leave the flowers, circle the ritual, feed the sword, and return
def petal_state(i, t, T, r):
    """Position (n,3), scale (n) of petal i at times t. r: its random numbers."""
    src, t0, R0, h0, a0, feeds = r['src'], r['t0'], r['R'], r['h'], r['a'], r['feeds']; k = np.maximum(0, t-t0); w = ss(t0+1.2, t0+9.5, t)
    fx = src[0]+.55*np.sin(k*.45+a0)*np.minimum(1, k)+.10*k; fy = src[1]+.55*np.cos(k*.38+a0*2)*np.minimum(1, k); fz = src[2]+.52*k**.9+.12*np.sin(k*1.1+a0)
    ang = a0+.20*(t-38)+.16*np.maximum(0, t-46)*ss(46, 52, t); sq = 1-.42*ss(56, 70, t)*(.5+.5*r['q']); R = R0*sq+.25*np.sin(t*.5+a0*3); z = h0+.35*np.sin(t*.42+a0*5)+.6*ss(56, 74, t)*r['q']
    b = np.maximum(0, t-T['awake']); ex = 1-np.exp(-b*.75); R = R+ex*r['burst']; z = z+ex*r['lift']-.10*b*ss(2, 8, b); ang = ang+ex*.35
    p = np.stack([fx*(1-w)+np.cos(ang)*R*w, fy*(1-w)+np.sin(ang)*R*w, fz*(1-w)+z*w], 1); sc = r['size']*ss(t0, t0+.8, t)
    if feeds is not None:                                       # drawn into the forming sword, released again at the awakening
        u = ss(feeds-2.6, feeds, t)*(t < T['awake']); g = np.array((0, 0, r['to'])); s = 1-u**1.6; p = g+(p-g)*s[:, None]; sc = sc*np.where(t < T['awake'], 1-ss(feeds-.5, feeds, t), ss(0, .5, b))
    return p, sc


def make_petals(M, coll, T, n=190):
    rnd = random.Random(77); fl = [f for f in flower_plan() if f[0] != 'far' and math.hypot(f[1], f[2]) < 17]; data = []; ms = [petal_mesh('mid', 1.0, .27, 0, M).copy(), petal_mesh('mid', .55, .16, 1, M).copy()]
    for me, k in zip(ms, ('FrostCrystal', 'Iridescent')): m = M[k].copy(); m.name = 'VFX_Petal_'+k; NT(m).bsdf.inputs['Emission Strength'].default_value = 1.25; me.materials[0] = m
    for i in range(n):
        f = fl[i % len(fl)]; ring = i % 3
        data.append(dict(src=(f[1], f[2], f[3]+.35*f[5 if False else 4]), t0=rnd.uniform(31.5, 43), R=(3.5, 4.7, 6.2)[ring]+rnd.uniform(-.35, .35), h=(1.2, 2.6, 1.8)[ring]+rnd.uniform(-.7, 2.6), a=rnd.random()*TAU, q=rnd.random(), burst=rnd.uniform(2.5, 13), lift=rnd.uniform(.3, 5.5), size=rnd.uniform(.12, .27), feeds=rnd.uniform(58, 74) if i % 5 < 3 else None, to=rnd.uniform(2.2, 6.4), rot=[rnd.uniform(-1.1, 1.1) for _ in range(3)], r0=[rnd.random()*TAU for _ in range(3)]))
    for i, r in enumerate(data):
        o = link(bpy.data.objects.new(f'VFX_Petal_{i:03d}', ms[i % 4 == 3]), coll); t = np.arange(r['t0']-.2, 100.3, .25); p, sc = petal_state(i, t, T, r)
        for a in range(3): key(o, 'location', t, p[:, a], a); key(o, 'rotation_euler', t[::4], r['r0'][a]+r['rot'][a]*(t[::4]-r['t0'])+.5*np.sin(t[::4]*.7+i), a)
        for a in range(3): key(o, 'scale', t, sc, a)
    bpy.context.scene['rt_petals'] = [dict(r, feeds=r['feeds'] or 0.) for r in data]; return data


# ------------------------------------------------------------------ ritual rings
def make_rings(M, coll, T):
    ang = lambda q: q.math('DIVIDE', q.math('ADD', q.math('ARCTAN2', *(lambda s: (s.outputs[1], s.outputs[0]))((lambda s: (q.L.new(q.new('TexCoord').outputs['Object'], s.inputs[0]), s)[1])(q.new('SeparateXYZ')))), math.pi), TAU)
    out = []
    e = M['Energy'].copy(); e.name = 'VFX_RingEnergy'; NT(e).bsdf.inputs['Emission Strength'].default_value = 3.0
    #        name  radius  z    tilt       spin  start  end
    for n, R, z, tilt, spin, t0, t1 in (('Inner', 2.25, .95, (0, 0), -.22, 39.5, 78.4), ('Outer', 3.35, .80, (0, 0), .13, 40.6, 78.4), ('GyroA', 2.85, 3.75, (1.32, .22), .16, 43.0, 57.2), ('GyroB', 3.15, 3.75, (1.05, -.55), -.12, 44.4, 57.6)):
        gy = 'Gyro' in n; mats = {k: dissolve(m, f'VFX_{n}_{k}', ang, width=.012, glow=6) for k, m in (('Silver', M['Silver']), ('Energy', e), ('FrostCrystal', M['FrostCrystal']))}; b = Builder(); S = 96
        for r, w, h, mt in ((R, .030, .055, 'Silver'), (R-.10, .010, .014, 'Energy'), (R-.34 if not gy else R+.10, .012 if not gy else .009, .030, 'Silver' if not gy else 'Energy')): b.loft([[V((math.cos(a)*(r+x), math.sin(a)*(r+x), y)) for x, y in ((w, 0), (0, h), (-w, 0), (0, -h))] for a in (TAU*i/S for i in range(S))], mt, closed=True, smooth=False)
        k = 16 if not gy else 24
        for i in range(k):                                      # crystal points and engraved phases between the bands
            a = TAU*i/k; d, s = V((math.cos(a), math.sin(a), 0)), V((-math.sin(a), math.cos(a), 0))
            if not gy and i % 2: b.lathe([(0, -.10), (.030, -.02), (.030, .02), (0, .10)], 'Energy', 4, smooth=False, axis=Matrix.Translation(d*(R-.22)) @ Matrix.Rotation(a+math.pi/2, 4, 'Z') @ Matrix.Rotation(math.pi/2, 4, 'Y'))
            else: F = Matrix((d, s, V((0, 0, 1)))).transposed().to_4x4(); F.translation = d*(R+.02); b.petal(F, .30 if not gy else .20, .055 if not gy else .035, 'FrostCrystal', elev=.25 if not gy else 0, curl=0, cup=.1, thick=.02, nu=2, nv=5)
        o = b.build('VFX_Ring_'+n, mats, coll); o.location = (0, 0, z); o.rotation_euler = (*tilt, 0); o.rotation_mode = 'XYZ'
        for m in mats.values(): key_front(m, (t0, t0+3.6), (-.05, 1.08), flat=True)
        t = np.arange(t0-.1, t1+.4, .5); key(o, 'rotation_euler', t, spin*(t-t0)*(1+.02*(t-t0)), 2)
        if gy: key(o, 'rotation_euler', t, tilt[0]+.05*(t-t0), 0); key(o, 'scale', (t1-2.2, t1), (1, .001), 0, True); key(o, 'scale', (t1-2.2, t1), (1, .001), 1, True); key(o, 'scale', (t1-2.2, t1), (1, .001), 2, True)     # the gyro rings close into the seed of light
        else:
            for a in (0, 1): key(o, 'scale', (T['awake']-.1, T['awake']+2.8), (1, 7), a, True)
            key(o, 'scale', (T['awake']-.1, T['awake']+2.6), (1, .02), 2, True); key(o, 'location', (t0, t0+4, 74, T['awake'], T['awake']+2.8), (z-.4, z, z, z, z+.3), 2, True)
        hide(o, t0-.05, T['awake']+2.8 if not gy else t1); out.append(o)
    return out


def hide(o, t0, t1):
    for p in ('hide_render', 'hide_viewport'):
        fc = key(o, p, (0, t0, t1), (1, 0, 1), flat=True)
        for k in fc.keyframe_points: k.interpolation = 'CONSTANT'


# ------------------------------------------------------------------ streams of light that converge above the dais
def make_streams(M, coll, T, ctl, heart=3.2):
    rnd = random.Random(4); fl = [f for f in flower_plan() if f[0] == 'mid'][:6]+[f for f in flower_plan() if f[0] == 'hero']+[f for f in flower_plan() if f[0] == 'mid'][8:14]
    for i, f in enumerate(fl):
        p0 = V((f[1], f[2], f[3]+.45)); a0 = math.atan2(p0.y, p0.x); R = p0.xy.length; pts = []; tw = 1.1+.5*rnd.random(); top = heart+rnd.uniform(1.0, 2.6)
        for j in range(49):
            u = j/48; r = R*(1-u)**1.25*(1-.12*math.sin(math.pi*u)); a = a0+tw*u*u; z = p0.z+(top-p0.z)*math.sin(min(1, u*1.35)*math.pi/2)*(1-ss(.62, 1, u))+(heart-p0.z)*float(ss(.62, 1, u)); pts.append((math.cos(a)*r, math.sin(a)*r, z))
        SC = bpy.context.scene; SC['rt_streams'] = (list(SC['rt_streams']) if 'rt_streams' in SC else [])+[round(float(c), 3) for p in pts for c in p]
        for w, st in ((.012, 5.5), (.075, .55)):                 # bright thread inside a soft sheath
            m, q, e = additive(f'VFX_Stream_{i}_{w}', (.50, .34, 1), 0); uv = q.new('SeparateXYZ'); q.L.new(q.new('TexCoord').outputs['UV'], uv.inputs[0]); v = q.math('DIVIDE', uv.outputs[1], 49/4)
            fr = q.new('Value'); fr.name = 'Front'; tl = q.new('Value'); tl.name = 'Tail'; tm = ctl.node(q.t).outputs['Time']; lw = q.new('LayerWeight'); lw.inputs[0].default_value = .5
            puls = q.math('MULTIPLY_ADD', q.math('POWER', q.math('MULTIPLY_ADD', q.math('SINE', q.math('MULTIPLY_ADD', v, 26., q.math('MULTIPLY_ADD', tm, -3.2, i*1.7))), .5, .5), 3.), .85, .22)
            env = q.math('MULTIPLY', q.smooth(q.math('SUBTRACT', fr.outputs[0], v), 0, .12), q.smooth(q.math('SUBTRACT', v, tl.outputs[0]), 0, .2)); q.put(e.inputs[1], q.math('MULTIPLY', q.math('MULTIPLY', env, puls), q.math('MULTIPLY', q.smooth(lw.outputs[1], 1., .1), st)))
            t0 = 44.5+i*.28; key(m.node_tree, 'nodes["Front"].outputs[0].default_value', (t0, t0+4.2), (0, 1.15), flat=True); key(m.node_tree, 'nodes["Tail"].outputs[0].default_value', (0, 55.5+i*.12, 59.5+i*.12), (-.25, -.25, 1.05), flat=True)
            b = Builder(); b.tube(pts, w, 'S', 6 if w < .05 else 10, up=(0, 0, 1)); o = b.build(f'VFX_Stream_{i}', {'S': m}, coll); o.visible_shadow = False; hide(o, t0, 60+i*.12)


# ------------------------------------------------------------------ seed of light, shards, shockwave
def star_mesh(name, mat, coll):
    b = Builder(); b.lathe([(0, -1), (.10, -.16), (.16, 0), (.10, .16), (0, 1)], 'S', 6, smooth=False)
    for ax in ('X', 'Y'): b.lathe([(0, -.55), (.07, -.1), (.07, .1), (0, .55)], 'S', 6, smooth=False, axis=Matrix.Rotation(math.pi/2, 4, ax))
    return b.build(name, {'S': mat}, coll)


def make_seed(M, coll, T, z_guard, front):
    """The seed gathers the streams, then climbs as the blade's writing edge. front: (times, heights) in sword space."""
    m, q, e = additive('VFX_Seed', (.80, .70, 1), 26.); o = star_mesh('VFX_Seed', m, coll); g, q2, e2 = additive('VFX_SeedHalo', (.42, .28, 1), 0); lw = q2.new('LayerWeight'); lw.inputs[0].default_value = .5; q2.put(e2.inputs[1], q2.math('MULTIPLY', q2.math('POWER', q2.math('SUBTRACT', 1., lw.outputs[1]), 4.5), 1.0))
    h = mesh('VFX_SeedHalo', *(lambda b: ([tuple(v) for v in b.v], b.f))((lambda b: (b.lathe([(0, -1)]+[(math.sin(math.pi*i/14), -math.cos(math.pi*i/14)) for i in range(1, 14)]+[(0, 1)], 'S', 24), b)[1])(Builder())), g, coll)
    t = [48, 53, 56, 56.6]+list(front[0])+[front[0][-1]+.6]; z = [3.2]*3+[z_guard+.1]+[z_guard+x for x in front[1]]+[z_guard+front[1][-1]+.15]
    for x, k in ((o, 1.), (h, 1.)): key(x, 'location', t, z, 2, True); x.visible_shadow = False
    ts = [47, 52, 55.6, 56.4, 57.2, front[0][-1]-.4, front[0][-1]+.35, front[0][-1]+1.0]
    for a in range(3): key(o, 'scale', ts, np.array([0, .16, .38, .55, .20, .16, .34, 0])*1., a, True); key(h, 'scale', ts, np.array([0, .35, .85, 1.1, .5, .42, .8, 0]), a, True)
    key(o, 'rotation_euler', (47, 65), (0, 7.), 2); hide(o, 47, front[0][-1]+1.0); hide(h, 47, front[0][-1]+1.0)


def make_shards(M, coll, T, z_guard, front, width, n=170):
    rnd = random.Random(12); b = Builder(); b.lathe([(0, -1), (.20, -.25), (.24, .2), (0, 1)], 'G_FrostCrystal', 5, smooth=False); m = M['FrostCrystal'].copy(); m.name = 'VFX_Shard'; NT(m).bsdf.inputs['Emission Strength'].default_value = 1.8; src = b.build('VFX_Shard_000', {'G_FrostCrystal': m}, coll)
    for i in range(n):
        o = src if i == 0 else link(bpy.data.objects.new(f'VFX_Shard_{i:03d}', src.data), coll); k = (i+rnd.random())/n; z = front[1][0]+(front[1][-1]-front[1][0])*k; t1 = float(np.interp(z, front[1], front[0])); L = rnd.uniform(1.8, 3.2); t = np.linspace(t1-L, t1, 12); u = (t-t[0])/L
        a0 = rnd.random()*TAU; R = rnd.uniform(1.6, 3.6); w = width(z)*rnd.uniform(-.8, .8); s = 1-u**2.2; a = a0+1.5*u*u; P = np.stack([np.cos(a)*R*s+w*(1-s), np.sin(a)*R*s, z_guard+z+rnd.uniform(-1.6, .9)*s], 1); size = rnd.uniform(.05, .13)
        for q in range(3): key(o, 'location', t, P[:, q], q); key(o, 'rotation_euler', (t[0], t1), (rnd.random()*6, rnd.random()*6+3 if q < 2 else 0), q); key(o, 'scale', (t[0], t[0]+.6, t1-.25, t1), np.array((0, 1, 1, .15))*size, q, True)
        o.visible_shadow = False; hide(o, t[0], t1)


def make_shockwave(M, coll, T, z):
    t0 = T['awake']; m, q, e = additive('VFX_Shock', (.52, .38, 1), 0); gn = q.new('Value'); gn.name = 'Gain'; lw = q.new('LayerWeight'); lw.inputs[0].default_value = .5; q.put(e.inputs[1], q.math('MULTIPLY', q.math('POWER', lw.outputs[1], 5.), gn.outputs[0])); gn.outputs[0].default_value = 0
    b = Builder(); b.lathe([(0, -1)]+[(math.sin(math.pi*i/32), -math.cos(math.pi*i/32)) for i in range(1, 32)]+[(0, 1)], 'S', 64); o = b.build('VFX_ShockDome', {'S': m}, coll); o.location = (0, 0, z)
    m2, q, e = additive('VFX_ShockRing', (.56, .42, 1), 0); g2 = q.new('Value'); g2.name = 'Gain'; uv = q.new('SeparateXYZ'); q.L.new(q.new('TexCoord').outputs['UV'], uv.inputs[0]); q.put(e.inputs[1], q.math('MULTIPLY', q.math('POWER', q.math('SINE', q.math('MULTIPLY', uv.outputs[0], math.pi)), 2.), g2.outputs[0]))
    S = 128; me = bpy.data.meshes.new('VFX_ShockRing'); me.from_pydata([(math.cos(TAU*i/S)*r, math.sin(TAU*i/S)*r, zz) for r, zz in ((.80, 0), (1, .035)) for i in range(S)], [], [(i, (i+1) % S, S+(i+1) % S, S+i) for i in range(S)]); uvl = me.uv_layers.new(name='UVMap')
    for i in range(S):
        for j, u in enumerate((0, 0, 1, 1)): uvl.data[i*4+j].uv = (u, i/S)
    me.materials.append(m2); r = link(bpy.data.objects.new('VFX_ShockRing', me), coll); r.location = (0, 0, .35)
    for x, s1, gain, mm in ((o, 34, 1.5, m), (r, 52, 3.4, m2)):
        t = t0+np.array((0, .4, 1, 2, 3.2, 4.6, 6)); f = np.array((.01, .16, .34, .58, .78, .93, 1)); x.visible_shadow = False; hide(x, t0, t0+6)
        for a in range(3): key(x, 'scale', t, f*s1 if a < 2 or x is o else f*18, a)
        key(mm.node_tree, 'nodes["Gain"].outputs[0].default_value', t0+np.array((0, .25, 1.2, 3, 5.8)), np.array((0, 1, .75, .25, 0))*gain, flat=True)


def build(env, coll, T, z_guard, front, width):
    M, ctl = env['M'], env['ctl']; ctl.key('Time', (0, 100), (0, 100)); make_fields(M, coll, T); make_petals(M, coll, T); make_rings(M, coll, T); make_streams(M, coll, T, ctl); make_seed(M, coll, T, z_guard, front); make_shards(M, coll, T, z_guard, front, width); make_shockwave(M, coll, T, z_guard+1)
