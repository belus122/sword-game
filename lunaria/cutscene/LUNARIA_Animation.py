"""LUNARIA cutscene - timeline, blooming, sword reconstruction, light and camera. Run this file to build LUNARIA_Cutscene.blend.
blender -b --factory-startup --python LUNARIA_Animation.py"""
import json, math, os, random, sys
import bpy, numpy as np
from mathutils import Vector as V, Matrix, Quaternion
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import LUNARIA_Environment as env, LUNARIA_VFX as vfx
from LUNARIA_Environment import NT, FPS, TAU, collection, key, link, ss, frame
from lunaria_geometry import curve, WIDTH, BLADE_Z0, BLADE_L

END = 100.0
T = dict(garden=0, moon=1.0, glide=8.5, lines=18.5, bloom=23.5, crane=31.5, ritual=38, streams=47, forge=56, ornament=63.2, guard=69, core=75, awake=78.6, orbit=85, finale=92, title=93.2, fade=98.0, end=END)
SCENES = (('SCENE_01_SilentGarden', 0, 18), ('SCENE_02_FirstBloom', 18, 38), ('SCENE_03_CelestialRitual', 38, 56), ('SCENE_04_Reconstruction', 56, 78), ('SCENE_05_FinalAwakening', 78, 100))
CUES = (   # (time, cue, what is seen) - the sound designer's list; no audio is shipped
    (0.0, 'ambience_in', 'black; night air fades in'), (1.0, 'moon_reveal', 'the moon emerges'), (8.5, 'garden_glide', 'camera enters the garden'), (18.5, 'energy_ground', 'first line lights in the dais'),
    (24.3, 'bloom_hero', 'petals of the first flower open one by one'), (31.5, 'bloom_wave', 'flowers open outward across the garden'), (39.5, 'ring_1', 'inner ring is drawn'), (40.6, 'ring_2', 'outer ring is drawn'), (43.0, 'ring_3', 'armillary rings rise'),
    (44.5, 'streams', 'light leaves the flowers'), (47.0, 'orchestra_build', 'streams converge, music grows'), (56.0, 'seed_ignite', 'rings collapse into a seed of light'), (57.0, 'blade_form', 'the blade is written upward, crystal chimes rise in pitch'), (62.6, 'blade_tip', 'the tip closes'),
    (63.4, 'silver_vines', 'silver grows along the channel'), (65.2, 'moon_phases', 'five phases lock in, one every 0.45 s'), (69.2, 'guard_moon', 'silver crescent sweeps out'), (70.6, 'guard_bloom', 'the guard flower blooms layer by layer'), (75.6, 'core_rise', 'the heart ignites and climbs the blade'),
    (77.9, 'breath', 'everything holds its breath: near silence'), (78.6, 'awakening_impact', 'deep impact, shockwave, moon flares'), (80.0, 'garden_bloom', 'every flower opens'), (85.0, 'theme', 'full theme, orbit'), (92.0, 'resolution', 'music resolves'), (93.2, 'title', 'title appears'), (98.0, 'fade_out', 'fade to black'), (100.0, 'end', 'end'))
WAVE1 = ((0, 20, 22, 24.3, 31, 37), (-3, 0, 6, 15.5, 22, 62)); WAVE2 = ((0, 78.6, 79.6, 81, 83, 86), (-3, 0, 16, 34, 52, 66))
Z_GUARD, Z_RISE = 2.55, 1.35                                   # sword floats here while forming, then lifts before the moon
BLADE_FRONT = ((56.9, 58.4, 60.2, 61.8, 62.7), (.05, .95, 2.30, 3.55, 4.25))     # writing edge of the blade in sword space


def ease_out_back(u, k=1.25): u = np.clip(u, 0, 1)-1; return 1+u*u*((k+1)*u+k)


# ------------------------------------------------------------------ flowers
def animate_flowers(E):
    rnd = random.Random(9)
    for kind, root, petals in E['flowers']:
        r = root.location.xy.length; t0 = float(np.interp(r, WAVE1[1], WAVE1[0]))+rnd.uniform(0, .5); t2 = float(np.interp(r, WAVE2[1], WAVE2[0]))
        if kind == 'hero' and root.name.endswith('_00'): t0 = T['bloom']+.8
        st = bpy.data.objects.get(root.name+'_Stamens')
        if st: [key(st, 'scale', (0, t0+1.6, t0+5), (.25, .25, 1), a, True) for a in range(3)]
        slow = {'hero': 1.5, 'mid': 1.1, 'far': .9}[kind]; last = max(p[1] for p in petals)
        for o, li, i, eo, ec in petals:
            s = t0+li*.55*slow+rnd.uniform(0, .75)*slow; d = rnd.uniform(1.9, 2.6)*slow; half = ec+(eo-ec)*(.80-.06*li); s2 = t2+li*.10+rnd.uniform(0, .25); full = eo-.07; o['rt'] = [s, d, ec, half, s2, full]
            t = [0, s, s+d*.45, s+d, s+d+1.6, s2, s2+1.1, s2+2.6, END]; v = [ec, ec, ec+(half-ec)*.62, half-.05, half, half+.05, full-.10, full, full-.02]
            key(o, 'rotation_euler', t, -np.array(v), 1, True)
            if kind == 'hero':
                sk = o.data.shape_keys; key(sk, 'key_blocks["Closed"].value', [0, s, s+d*.9, s2, s2+1.2], [1, 1, .10, .10, 0], flat=True)


# ------------------------------------------------------------------ the sword, taken from LUNARIA.blend and split into its own shells
def append_sword(coll):
    src = os.path.join(env.ROOT, 'LUNARIA.blend')
    with bpy.data.libraries.load(src, link=False) as (a, b): b.objects = [n for n in a.objects if n in ('LUNARIA', 'Blade', 'Guard', 'Grip', 'Pommel')]
    obs = {o.name.split('.')[0]: o for o in b.objects}
    for o in obs.values(): link(o, coll)
    return obs


def shells(ob):
    """Connected pieces of a mesh in their original vertex order: [(vertex ids, face ids)]."""
    me = ob.data; n = len(me.vertices); par = list(range(n))
    def f(x):
        while par[x] != x: par[x] = par[par[x]]; x = par[x]
        return x
    for e in me.edges:
        a, b = f(e.vertices[0]), f(e.vertices[1])
        if a != b: par[max(a, b)] = min(a, b)
    g = {}
    for i in range(n): g.setdefault(f(i), ([], []))[0].append(i)
    for p in me.polygons: g[f(p.vertices[0])][1].append(p.index)
    return [g[k] for k in sorted(g)]


def split(ob, coll, root):
    """One object per shell; geometry, UVs, creases and materials are the originals. Returns [(object, material, size, base, centre)]."""
    import bmesh
    me = ob.data; out = []; sh = shells(ob); uv = me.uv_layers[0].data; sharp = me.attributes.get('sharp_edge'); es = {e.key: (sharp.data[e.index].value if sharp else False) for e in me.edges}
    for n, (vs, fs) in enumerate(sh):
        co = [me.vertices[i].co.copy() for i in vs]; lo = V([min(c[a] for c in co) for a in range(3)]); hi = V([max(c[a] for c in co) for a in range(3)]); cen = (lo+hi)/2; base = sum(co[:6], V())/min(6, len(co)); mi = me.polygons[fs[0]].material_index; mat = me.materials[mi]
        ix = {v: k for k, v in enumerate(vs)}; m = bpy.data.meshes.new(f'{ob.name}_{n:03d}'); piv = base if mat.name[4:].startswith(('FrostCrystal', 'Iridescent')) else cen; m.from_pydata([c-piv for c in co], [], [[ix[v] for v in me.polygons[f].vertices] for f in fs]); m.materials.append(mat)
        m.polygons.foreach_set('use_smooth', [me.polygons[f].use_smooth for f in fs]); L = m.uv_layers.new(name='UVMap'); k = 0
        for f in fs:
            for li in me.polygons[f].loop_indices: L.data[k].uv = uv[li].uv; k += 1
        m.attributes.new('sharp_edge', 'BOOLEAN', 'EDGE').data.foreach_set('value', [es[tuple(sorted((vs[e.vertices[0]], vs[e.vertices[1]])))] for e in m.edges]); m.update()
        o = link(bpy.data.objects.new(f'SWORD_{ob.name}_{n:03d}', m), coll); o.parent = root; o.location = piv; out.append((o, mat.name.split('.')[0][4:], hi-lo, base, cen))
    bpy.data.objects.remove(ob); return out


def pop(o, t0, d, spin=None):
    """A piece grows out of its own pivot with a soft overshoot."""
    ax = [0., 0., 0.]
    if spin: ax[spin[0]] = spin[1]
    o['rt'] = [t0, d, *ax]                                    # start, duration, folded rotation (axis * angle)
    u = np.linspace(0, 1, 9); s = np.maximum(.001, ease_out_back(u))
    for a in range(3): key(o, 'scale', t0+u*d, s, a)
    if spin: key(o, 'rotation_euler', (t0, t0+d*1.3), (spin[1], 0), spin[0], True)
    vfx.hide(o, t0, END+1)


def unfold(o, d, n, t0, dur, angle):
    """A sword petal opens: from folded against the flower axis n to its modelled place."""
    ax = d.cross(n); ax = ax.normalized() if ax.length > 1e-3 else V((1, 0, 0)); o.rotation_mode = 'QUATERNION'; o['rt'] = [t0, dur, *(ax*angle)]; u = np.linspace(0, 1, 13); e = ease_out_back(u, .9)
    q = [Quaternion(ax, angle*(1-x)) for x in e]; s = .12+.88*ss(0, .7, u)
    for a in range(4): key(o, 'rotation_quaternion', t0+u*dur, [x[a] for x in q], a)
    for a in range(3): key(o, 'scale', t0+u*dur, s, a)
    vfx.hide(o, t0, END+1)


def animate_sword(E, coll):
    obs = append_sword(coll); old = obs['LUNARIA']; root = link(bpy.data.objects.new('SWORD_Root', None), coll); root.empty_display_size = .5
    ref = link(bpy.data.objects.new('SWORD_Space', None), coll); ref.parent = root           # dissolve coordinates are measured in sword space
    P = {n: split(obs[n], coll, root) for n in ('Blade', 'Guard', 'Grip', 'Pommel')}; bpy.data.objects.remove(old); log = {n: len(p) for n, p in P.items()}; print('SHELLS', log); cache = {}
    def sp(q, ax):
        t = q.new('TexCoord'); t.object = ref; s = q.new('SeparateXYZ'); q.L.new(t.outputs['Object'], s.inputs[0]); return s.outputs[ax] if ax < 3 else s
    def dis(o, group, coord, t, v, **k):
        m = o.data.materials[0]; c = cache.get((m.name, group))
        if not c: c = cache[(m.name, group)] = vfx.dissolve(m, m.name+'_'+group, coord, **k); vfx.key_front(c, t, v)
        o['rt_write'] = {'coord': coord.__name__, 't': [float(x) for x in t], 'v': [float(x) for x in v]}; o.data.materials[0] = c; vfx.hide(o, t[0]-.05, END+1)
    def height(q): return sp(q, 2)
    def down(q): return q.math('MULTIPLY', sp(q, 2), -1.)
    def arc(q): s = sp(q, 3); return q.math('DIVIDE', q.math('ARCTAN2', q.math('ABSOLUTE', s.outputs[0]), q.math('SUBTRACT', .98, s.outputs[2])), math.radians(112))     # 0 at the hand, 1 at the horns
    ft, fv = BLADE_FRONT
    # --- blade: crystal and pearl are written upward; then silver; then the phases
    for o, mat, size, base, cen in P['Blade']:
        z = cen.z
        if mat == 'Energy': dis(o, 'channel', height, np.array(ft)+.15, fv, width=.10)
        elif mat in ('Pearl', 'VioletCrystal') and size.z > 1: dis(o, 'write', height, ft, fv, width=.14)
        elif mat == 'Silver' and size.z > 1: dis(o, 'vine', height, (63.4, 65.0, 67.2), (.05, 1.9, 4.1), width=.05, glow=5)
        elif mat in ('FrostCrystal', 'Iridescent'):              # root sheath and thorns belong to the bloom of the guard
            tip = max((v.co for v in o.data.vertices), key=lambda c: c.length).normalized(); thorn = abs(base.y) < .01; unfold(o, tip, V((0, 0, 1)), (66.2+(base.z-.5)*.8+.1*(base.x > 0)) if thorn else 72.4+(.40-base.z)*4+.08*(base.x > 0), 1.5 if thorn else 1.9, .5 if thorn else .38)
        elif mat == 'Silver' and size.length < .12 or (mat == 'Silver' and size.z < .11): pop(o, 63.7+(z-.45)*1.15+random.Random(int(z*999)).uniform(0, .15), .7)
        else:                                                   # the five phases lock in from the root to the tip
            k = int(round((z-(BLADE_Z0+BLADE_L*.335))/(BLADE_L*.0965))); pop(o, 65.2+max(0, k)*.45+(0 if mat == 'Silver' else .22 if mat == 'DeepGem' else .36), .8, (1, 2.4) if mat != 'DeepGem' else None)
    # --- guard: silver crescent sweeps out from the hand, leaves follow, flower opens in layers
    for o, mat, size, base, cen in P['Guard']:
        a = math.degrees(math.atan2(abs(cen.x), .98-cen.z))/112
        if size.x > 1.2: dis(o, 'cradle', arc, (69.2, 71.8), (-.05, 1.12), width=.05, glow=6)
        elif mat in ('FrostCrystal', 'Iridescent') and abs(base.y) > .06 and abs(cen.x) < .75 and size.length > .15 and len(o.data.vertices) > 60:
            y = math.copysign(1, base.y); off = abs(base.y)-.085; layer = {0: 0, 1: .55, 2: 1.05, 3: 1.45}[min(3, int(round(off/.019)))]; d = max((v.co for v in o.data.vertices), key=lambda c: c.length).normalized(); unfold(o, d, V((0, y, 0)), 70.6+layer+.35*((math.atan2(cen.x, cen.z-.1)/TAU) % 1), 1.9, 1.15)
        elif mat == 'Gem': pop(o, 73.6, 1.0, (1, 3))
        elif abs(cen.x) < .02 and size.z > .3: dis(o, 'hub', height, (69.0, 70.2), (-.3, .4), width=.05, glow=6)
        else: pop(o, 69.5+2.1*max(0, a) if abs(cen.x) > .5 or mat != 'Silver' else 70.3+.4*abs(cen.x), .8)
    for o, mat, size, base, cen in P['Grip']: dis(o, 'grip', down, (69.4, 71.6), (.05, 1.30), width=.05, glow=6)
    for o, mat, size, base, cen in P['Pommel']:
        if mat in ('FrostCrystal', 'Iridescent') or (mat == 'Silver' and size.length > .15 and abs(cen.xy.length) > .08 and len(o.data.vertices) > 60): d = max((v.co for v in o.data.vertices), key=lambda c: c.length).normalized(); unfold(o, d, V((0, 0, -1)), 71.9+(mat == 'Iridescent')*.4, 1.7, .9)
        elif mat == 'Gem': pop(o, 73.2, .9)
        else: dis(o, 'pommel', down, (71.4, 72.6), (1.1, 1.65), width=.05, glow=6)
    # --- the heart: energy channel stays dark until the last moment, then light climbs it
    for m in {o.data.materials[0] for o, mat, *_ in P['Blade']+P['Guard']+P['Pommel'] if mat in ('Energy', 'Gem', 'DeepGem', 'VioletCrystal', 'Pearl')}:
        q = NT(m); I = q.bsdf.inputs['Emission Strength']; base = I.default_value; s = q.new('Value'); s.name = 'Charge'; z = sp(q, 2); lit = q.smooth(q.math('SUBTRACT', s.outputs[0], z), 0, .5); head = q.math('MULTIPLY', lit, q.smooth(q.math('SUBTRACT', s.outputs[0], z), 1.3, .3)); g = E['ctl'].node(q.t).outputs['Core']; en = 'Energy' in m.name
        q.put(I, q.math('ADD', q.math('MULTIPLY', q.math('MULTIPLY_ADD', lit, .85, .15), base*(1.6 if en else 1.)), q.math('MULTIPLY', q.math('ADD', head, q.math('MULTIPLY', lit, q.math('MULTIPLY', g, .35))), 7. if en else .9 if 'Pearl' in m.name else 1.6)))
        key(m.node_tree, 'nodes["Charge"].outputs[0].default_value', (0, 75.5, 76.2, 77.8, 78.6, 79.5), (-2.2, -2.2, .3, 3.6, 5.2, 7.), flat=False)
    t = np.arange(0, END+.6, .5); z = Z_GUARD+Z_RISE*ss(79.2, 85.5, t)+.045*np.sin(t*.9)*ss(74, 80, t); key(root, 'location', t, z, 2); key(root, 'rotation_euler', t, .10*np.sin((t-56)*.22)*(1-ss(86, 93, t)), 2); return root, P


# ------------------------------------------------------------------ camera: (time, position, target, lens, f-stop, focus point or None = target)
SHOTS = (
    ((0, (0, -30, 1.7), (10, 150, 66), 62, 11, None), (4.5, (0, -30, 1.7), (3, 150, 52), 46, 11, None), (8.5, (0, -29, 1.9), (0, 150, 33), 32, 11, None)),
    ((8.5, (-4.9, -19.8, 1.15), (.8, 0, 3.4), 34, 2.4, (-3.3, -13.2, 1.1)), (13, (-2.6, -17.0, 1.05), (.9, 0, 3.0), 35, 2.6, (-3.2, -12.5, 1.1)), (18, (-.9, -13.6, 1.20), (.6, 0, 2.5), 36, 2.8, (0, -2, .8))),
    ((18, (4.4, -7.6, 1.55), (-.2, .2, .35), 38, 2.6, (0, 0, .6)), (23.5, (2.7, -8.9, 2.30), (-.1, -.2, .55), 36, 3.2, (0, -2, .5))),
    ((23.5, (-1.15, -15.6, 1.55), (-3.3, -13.2, 1.25), 50, 2.0, (-3.1, -13.5, 1.3)), (28, (-1.9, -16.1, 2.10), (-3.3, -13.2, 1.15), 46, 2.4, (-3.2, -13.5, 1.2)), (31.5, (-2.9, -16.3, 2.55), (-3.3, -13.1, 1.05), 42, 2.8, (-3.3, -13.4, 1.1))),
    ((31.5, (-1.5, -18.6, 1.9), (.2, 0, 2.6), 28, 6, (0, -8, 1)), (38, (.6, -20.5, 7.4), (0, 1.5, 1.6), 27, 8, (0, -4, 1))),
    ((38, (6.4, -8.6, 3.4), (0, 0, 1.3), 32, 4, (0, -2, 1)), (42.5, (3.2, -10.5, 3.7), (0, 0, 2.0), 31, 4.5, (0, -2, 1.5)), (47, (-.6, -11.6, 4.1), (0, 0, 2.6), 30, 5, (0, 0, 2.8))),
    ((47, (-4.4, -8.3, 1.25), (0, 0, 3.0), 28, 4.5, (0, 0, 3.2)), (51.5, (-2.4, -9.4, 1.40), (0, 0, 3.4), 28, 4.5, (0, 0, 3.2)), (56, (.5, -9.6, 1.70), (0, 0, 3.6), 32, 4.5, (0, 0, 3.2))),
    ((56, (-1.5, -5.6, 2.5), (0, 0, 3.1), 40, 3.2, (0, 0, 2.8)), (59.2, (-1.0, -5.3, 3.2), (0, 0, 4.2), 38, 3.2, (0, 0, 4.0)), (63.2, (.3, -6.4, 4.2), (0, 0, 5.1), 36, 4, (0, 0, 5.2))),
    ((63.2, (1.75, -2.7, 4.0), (.02, 0, 4.05), 48, 2.8, (0, -.05, 4.05)), (66.3, (.95, -3.0, 5.0), (.02, 0, 4.85), 50, 2.8, (0, -.05, 4.8)), (69, (-.25, -3.5, 5.35), (0, 0, 4.95), 46, 3.2, (0, -.05, 5.0))),
    ((69, (-1.55, -3.7, 2.15), (0, 0, 2.55), 40, 3.2, (0, -.2, 2.6)), (72, (-.5, -3.5, 2.55), (0, 0, 2.70), 42, 3.2, (0, -.25, 2.65)), (75, (.75, -3.7, 2.95), (0, 0, 2.85), 40, 3.6, (0, -.25, 2.7))),
    ((75, (.55, -5.6, 1.75), (0, 0, 3.5), 40, 4, (0, 0, 3)), (78, (.15, -8.4, 1.95), (0, 0, 4.0), 36, 5, (0, 0, 4)), (78.6, (.1, -8.8, 1.95), (0, 0, 4.05), 36, 5, (0, 0, 4))),
    ((78.6, (.1, -12.8, 1.7), (0, 0, 4.2), 30, 8, (0, 0, 4)), (81.5, (.25, -16.8, 2.1), (0, 0, 5.2), 28, 9, (0, 0, 4)), (85, (.5, -18.6, 2.7), (0, 0, 5.6), 28, 9, (0, 0, 4))),
    ((85, (6.4, -5.4, 2.7), (0, 0, 5.35), 28, 3.6, (0, 0, 5)), (88.5, (3.4, -8.3, 2.3), (0, 0, 5.45), 29, 4, (0, 0, 5)), (92, (-.9, -9.7, 2.1), (0, 0, 5.4), 30, 5, (0, 0, 5))),
    ((92, (-1.2, -13.4, 2.0), (0, 0, 4.2), 30, 9, (0, 0, 5)), (96, (-.45, -12.9, 1.95), (0, 0, 4.0), 30, 9, (0, 0, 5)), (100, (0, -12.6, 1.95), (0, 0, 3.95), 30, 9, (0, 0, 5))),
)


def hermite(ts, vs, t, still):
    """Smooth path through a shot's marks; still: ease at the ends of the shot (0..1)."""
    ts, vs = np.array(ts, float), np.array(vs, float); d = np.diff(ts); s = np.diff(vs)/d; m = np.empty(len(ts)); m[0], m[-1] = s[0]*(1-still), s[-1]*(1-still)
    if len(ts) > 2: m[1:-1] = (s[:-1]*d[1:]+s[1:]*d[:-1])/(d[:-1]+d[1:])
    i = np.clip(np.searchsorted(ts, t, 'right')-1, 0, len(d)-1); u = (t-ts[i])/d[i]; h = d[i]; return vs[i]*(1+2*u)*(1-u)**2+h*m[i]*u*(1-u)**2+vs[i+1]*u*u*(3-2*u)+h*m[i+1]*u*u*(u-1)


def camera_track(step=.1):
    """Sampled camera: arrays t, pos, target, lens, fstop, focus and the index of the last sample of every shot."""
    out = {k: [] for k in ('t', 'pos', 'to', 'lens', 'f', 'focus')}; cuts = []
    for n, shot in enumerate(SHOTS):
        ts = [k[0] for k in shot]; end = ts[-1]-(1/FPS if n < len(SHOTS)-1 else 0); t = np.append(np.arange(ts[0], end-step*.5, step), end); H = lambda f, s=.45: hermite(ts, [f(k) for k in shot], t, s); g = .012 if n in (3, 8, 9) else .03
        sway = lambda a: g*(np.sin(t*.53+a)+.6*np.sin(t*.91+a*2.3)); out['t'].append(t); out['pos'].append(np.stack([H(lambda k: k[1][a])+sway(a*2.1+n) for a in range(3)], 1)); out['to'].append(np.stack([H(lambda k: k[2][a]) for a in range(3)], 1)); out['focus'].append(np.stack([H(lambda k: (k[5] or k[2])[a]) for a in range(3)], 1)); out['lens'].append(H(lambda k: k[3])); out['f'].append(H(lambda k: k[4])); cuts.append(sum(len(x) for x in out['t'])-1)
    r = {k: np.concatenate(v) for k, v in out.items()}; r['cuts'] = cuts[:-1]; return r


def animate_camera(coll):
    c = camera_track(); d = bpy.data.cameras.new('CAM_Cinematic'); cam = link(bpy.data.objects.new('CAM_Cinematic', d), coll); d.clip_end = 600; d.clip_start = .05; d.sensor_width = 36; d.dof.use_dof = True; d.dof.aperture_blades = 0
    aim, foc = (link(bpy.data.objects.new(n, None), coll) for n in ('RIG_Aim', 'RIG_Focus')); d.dof.focus_object = foc; tr = cam.constraints.new('TRACK_TO'); tr.target = aim; tr.track_axis = 'TRACK_NEGATIVE_Z'; tr.up_axis = 'UP_Y'
    for o, k in ((cam, 'pos'), (aim, 'to'), (foc, 'focus')):
        for a in range(3): key(o, 'location', c['t'], c[k][:, a], a, cuts=c['cuts'])
    key(d, 'lens', c['t'], c['lens'], cuts=c['cuts']); key(d, 'dof.aperture_fstop', c['t'], c['f'], cuts=c['cuts']); bpy.context.scene.camera = cam; return cam, c


def make_title(cam, coll):
    F = 'C:/Windows/Fonts/'; m, q, e = env.additive('TITLE', (.93, .90, 1), 0); g = q.new('Value'); g.name = 'Gain'; q.put(e.inputs[1], g.outputs[0]); key(m.node_tree, 'nodes["Gain"].outputs[0].default_value', (0, T['title'], T['title']+2.0, 97.6, 98.8), (0, 0, 1.25, 1.25, 0), flat=True); m.surface_render_method = 'BLENDED'
    for name, text, font, size, y, sp, t0 in (('TITLE_Name', 'LUNARIA', 'CASTELAR.TTF', .29, -.98, 1.42, 0), ('TITLE_Line', 'THE FLOWER OF THE ETERNAL MOON', 'pala.ttf', .088, -1.18, 1.7, .8)):
        c = bpy.data.curves.new(name, 'FONT'); c.body = text; c.align_x = 'CENTER'; c.size = size; c.space_character = sp; c.extrude = .002
        try: c.font = bpy.data.fonts.load(F+font)
        except RuntimeError: pass
        o = link(bpy.data.objects.new(name, c), coll); bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o); bpy.data.objects.remove(o); me.materials.clear(); me.materials.append(m); o = link(bpy.data.objects.new(name, me), coll); o.parent = cam; o.location = (0, y, -4); o.visible_shadow = False
        t = (T['title'], 98.8); [key(o, 'scale', t, (1, 1.035), a) for a in range(2)]; vfx.hide(o, T['title']-.05, 98.9)
    for f in list(bpy.data.fonts):
        if f.users == 0: bpy.data.fonts.remove(f)


def animate_light(E):
    k, L = E['ctl'].key, E['lights']; k('Wave1', *WAVE1); k('Wave2', *WAVE2); k('Lines', (0, 18.5, 20.5, 23.5, 30, 36), (-1, 0, 3.2, 8, 24, 60)); k('Moon', (0, 1, 5, 18, 38, 56, 75, 78.4, 79.3, 82, 90, 100), (0, 0, .62, .66, .74, .85, .70, .58, 1.40, 1.10, .92, .88), flat=True)
    k('Ritual', (0, 39, 47, 56, 60, 75, 78.4, 78.9, 82, 90), (0, 0, .7, 1.2, .7, .5, .4, 2.6, 1.0, .7), flat=True); k('Core', (0, 75.5, 78.4, 78.9, 82, 88, 94, 100), (0, 0, .8, 3.2, 1.3, 1, 1.25, 1), flat=True)
    e = lambda n, t, v: key(L[n].data, 'energy', t, v, flat=True)
    e('moon', (0, 1, 6, 38, 56, 75, 78.4, 79.3, 83, 100), (0, 0, 1.3, 1.5, 1.8, 1.6, 1.2, 3.4, 2.3, 2.1)); e('front', (0, 2, 10, 38, 56, 66, 78.4, 79.6, 86, 100), (0, 0, 130, 170, 230, 230, 200, 420, 340, 320)); e('beam', (0, 42, 55, 58, 76, 78.4, 79.2, 86, 93, 100), (0, 0, 7000, 4200, 2600, 1300, 11000, 4200, 1000, 900)); e('heart', (0, 47, 55.6, 57.2, 63, 69, 75.5, 78.3, 78.8, 82, 90, 100), (0, 0, 420, 110, 60, 30, 30, 120, 1500, 260, 120, 110))
    h = L['heart']; key(h, 'location', (0, 56, 62.7, 64, 75.5, 77.8, 80, 86), (3.2, 3.2, 6.6, 4.2, 2.9, 5, 4.6, 5.0), 2, True); key(h, 'location', (0, 100), (-2.0, -2.0), 1)
    e('hero', (0, 24.2, 27.5, 31.5, 38, 78.6, 80, 100), (0, 0, 26, 18, 9, 8, 22, 18)); e('silver', (0, 57, 62, 69, 78.4, 79.6, 86, 100), (0, 0, 130, 330, 330, 640, 600, 600)); e('rim', (0, 57, 62, 78.4, 79.6, 100), (0, 0, 420, 420, 800, 800))
    for n in ('silver', 'rim'): L[n].light_linking.receiver_collection = bpy.data.collections['CUT_Sword']
    g = bpy.context.scene.compositing_node_group; ex = g.nodes.new('CompositorNodeExposure'); ex.name = 'Fade'; out = next(n for n in g.nodes if n.type == 'GROUP_OUTPUT'); src = out.inputs[0].links[0].from_socket; g.links.new(src, ex.inputs['Image']); g.links.new(ex.outputs[0], out.inputs[0])
    key(g, 'nodes["Fade"].inputs[1].default_value', (0, .8, 3.0, 4.6, 77.6, 78.5, 78.75, 80.6, 97.2, 98.6, 99.6, 100), (-16, -8, -.9, 0, 0, -.8, .55, 0, 0, -2.0, -8, -16), flat=True)


def timeline_json(c):
    """The same timeline for the real-time version. Three.js axes: x, z, -y."""
    f = lambda a: [[round(float(x), 4), round(float(z), 4), round(float(-y), 4)] for x, y, z in a]
    return dict(fps=FPS, duration=END, times=T, scenes=[dict(name=n, start=a, end=b) for n, a, b in SCENES], cues=[dict(t=t, id=i, note=n) for t, i, n in CUES], wave1=WAVE1, wave2=WAVE2, bladeFront=BLADE_FRONT, zGuard=Z_GUARD, zRise=Z_RISE,
                camera=dict(t=[round(float(x), 4) for x in c['t']], pos=f(c['pos']), to=f(c['to']), lens=[round(float(x), 3) for x in c['lens']], cuts=[int(x) for x in c['cuts']]))


def build():
    E = env.build(); s = bpy.context.scene; s.name = 'LUNARIA_Cutscene'; s.frame_start, s.frame_end = 1, int(END*FPS); C = {n: collection('CUT_'+n) for n in ('Sword', 'VFX', 'Camera')}
    animate_flowers(E); root, parts = animate_sword(E, C['Sword']); width = lambda z: curve(WIDTH, min(1, max(0, (z-BLADE_Z0)/BLADE_L)))
    cam, c = animate_camera(C['Camera']); vfx.build(E, C['VFX'], T, Z_GUARD, BLADE_FRONT, width); make_title(cam, C['Camera']); animate_light(E)
    for o in C['VFX'].all_objects: o.visible_shadow = False
    w = E['M']['Water'].node_tree; key(w, 'nodes["Drift"].inputs[1].default_value', (0, END), (0, 9), 1); key(w, 'nodes["Drift"].inputs[1].default_value', (0, END), (0, 22), 2)
    for n, a, b in SCENES: s.timeline_markers.new(n, frame=int(frame(a)))
    for t, i, _ in CUES: s.timeline_markers.new('cue_'+i, frame=min(s.frame_end, int(round(frame(t)))))
    json.dump(timeline_json(c), open(os.path.join(HERE, 'lunaria_timeline.json'), 'w'), separators=(',', ':')); return E


if __name__ == '__main__':
    build(); bpy.data.orphans_purge(do_recursive=True); bpy.context.preferences.filepaths.save_version = 0; bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'LUNARIA_Cutscene.blend'), compress=True); print('SAVED LUNARIA_Cutscene.blend', len(bpy.data.objects), 'objects')
