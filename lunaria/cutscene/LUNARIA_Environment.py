"""LUNARIA cutscene - the celestial garden: still water, islands, ruins, crystal lotus flowers, violet moon, light, air.
Everything here is real geometry. Blender axes: Z up, the moon stands far away on +Y, the dais is the origin. 1 unit = 1 sword unit.
Animated values that other files key live in one node group, LUN_Control (see Control)."""
import math, os, random, sys
import bpy, numpy as np
from mathutils import Vector as V, Matrix, noise as mnoise
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); sys.path.insert(0, os.path.join(ROOT, 'scripts'))
from lunaria_geometry import Builder, TAU

FPS = 60
MOON_AT, MOON_R = V((0, 150, 47)), 40.0
DAIS_R, DAIS_Z = 5.2, .62


def ss(a, b, x): t = np.clip((np.asarray(x, float)-a)/(b-a), 0, 1); return t*t*(3-2*t)
def frame(t): return t*FPS+1


# ------------------------------------------------------------------ keyframes
def curves(idb):
    """Channel bag of the datablock's own action (Blender 5 layered actions)."""
    ad = idb.animation_data or idb.animation_data_create()
    if not ad.action:
        a = bpy.data.actions.new(idb.name); s = a.slots.new(id_type=idb.id_type, name=idb.name); ad.action = a; ad.action_slot = s
        a.layers.new('Base').strips.new(type='KEYFRAME')
    return ad.action.layers[0].strips[0].channelbag(ad.action_slot, ensure=True)


def key(idb, path, t, v, index=0, flat=False, cuts=()):
    """Bezier keys at times t (seconds). flat: ease in/out at every key; otherwise a smooth curve through the keys.
    cuts: key numbers after which the value jumps (camera cuts)."""
    t, v = np.asarray(t, float), np.asarray(v, float); x = frame(t); n = len(x); fc = curves(idb).fcurves.new(path, index=index)
    if n == 1: x = np.append(x, x[0]+1); v = np.append(v, v[0]); n = 2
    d = np.diff(x); s = np.diff(v)/d; m = np.zeros(n)
    if not flat:
        m[1:-1] = (s[:-1]*d[1:]+s[1:]*d[:-1])/(d[:-1]+d[1:]); m[0], m[-1] = s[0], s[-1]
        for c in cuts:
            m[c] = s[c-1] if c else 0; m[c+1] = s[c+1] if c+1 < n-1 else 0
    dl, dr = np.append(d[:1], d), np.append(d, d[-1:]); k = fc.keyframe_points; k.add(n)
    co = np.empty(2*n); co[::2], co[1::2] = x, v; k.foreach_set('co', co)
    k.foreach_set('handle_left_type', [0]*n); k.foreach_set('handle_right_type', [0]*n); ip = [2]*n
    for c in cuts: ip[c] = 0
    k.foreach_set('interpolation', ip); co[::2], co[1::2] = x-dl/3, v-m*dl/3; k.foreach_set('handle_left', co); co[::2], co[1::2] = x+dr/3, v+m*dr/3; k.foreach_set('handle_right', co); fc.update(); return fc


# ------------------------------------------------------------------ shared animated controls
class Control:
    """One node group whose Value nodes are keyed once and read by every material."""
    NAMES = ('Wave1', 'Wave2', 'Moon', 'Ritual', 'Core', 'Lines', 'Time')
    def __init__(self):
        g = bpy.data.node_groups.get('LUN_Control')
        if not g:
            g = bpy.data.node_groups.new('LUN_Control', 'ShaderNodeTree'); out = g.nodes.new('NodeGroupOutput')
            for i, n in enumerate(self.NAMES):
                g.interface.new_socket(n, in_out='OUTPUT', socket_type='NodeSocketFloat'); v = g.nodes.new('ShaderNodeValue'); v.name = v.label = n; v.location = (-200, -100*i); g.links.new(v.outputs[0], out.inputs[n])
        self.g = g
    def node(self, nt): n = nt.nodes.new('ShaderNodeGroup'); n.node_tree = self.g; return n
    def key(self, name, t, v, **k): return key(self.g, f'nodes["{name}"].outputs[0].default_value', t, v, **k)
    def set(self, name, v): self.g.nodes[name].outputs[0].default_value = v


class NT:
    """Small helper for writing node trees as expressions."""
    def __init__(self, m): self.m, self.t = m, m.node_tree; self.N, self.L = self.t.nodes, self.t.links
    def new(self, kind, **k):
        n = self.N.new('ShaderNode'+kind)
        for a, b in k.items(): setattr(n, a, b)
        return n
    def put(self, sock, v):
        if hasattr(v, 'is_output'): self.L.new(v, sock)
        elif v is not None: sock.default_value = v
    def math(self, op, a, b=None, c=None, clamp=False):
        n = self.new('Math', operation=op, use_clamp=clamp)
        for i, x in enumerate((a, b, c)): self.put(n.inputs[i], x)
        return n.outputs[0]
    def smooth(self, x, a, b, lo=0., hi=1.):
        n = self.new('MapRange', interpolation_type='SMOOTHSTEP')
        for i, y in enumerate((x, a, b, lo, hi)): self.put(n.inputs[i], y)
        return n.outputs[0]
    def vec(self, op, a, b=None): n = self.new('VectorMath', operation=op); self.put(n.inputs[0], a); self.put(n.inputs[1], b); return n
    def mix(self, f, a, b, mode='MIX'):
        n = self.new('Mix', data_type='RGBA', blend_type=mode); self.put(n.inputs[0], f); self.put(n.inputs[6], a); self.put(n.inputs[7], b); return n.outputs[2]
    def noise(self, vec, scale, detail=4, rough=.55, dist=0.):
        n = self.new('TexNoise'); self.put(n.inputs['Vector'], vec)
        for k, v in (('Scale', scale), ('Detail', detail), ('Roughness', rough), ('Distortion', dist)): n.inputs[k].default_value = v
        return n.outputs[0]
    @property
    def out(self): return next(n for n in self.N if n.type == 'OUTPUT_MATERIAL')
    @property
    def bsdf(self): return next(n for n in self.N if n.type == 'BSDF_PRINCIPLED')


def material(name, color=(1, 1, 1), rough=.5, metal=0., spec=.5):
    m = bpy.data.materials.new(name); m.use_nodes = True; q = NT(m); I = q.bsdf.inputs
    I['Base Color'].default_value = (*color, 1); I['Roughness'].default_value = rough; I['Metallic'].default_value = metal; I['Specular IOR Level'].default_value = spec; return m, q


def additive(name, color, strength):
    """Light that only adds: emission over transparency. strength may be built from nodes by the caller."""
    m = bpy.data.materials.new(name); m.use_nodes = True; q = NT(m); q.N.remove(q.bsdf); e = q.new('Emission'); q.put(e.inputs[0], color if hasattr(color, 'is_output') else (*color, 1)); q.put(e.inputs[1], strength)
    a = q.new('AddShader'); q.L.new(e.outputs[0], a.inputs[0]); q.L.new(q.new('BsdfTransparent').outputs[0], a.inputs[1]); q.L.new(a.outputs[0], q.out.inputs[0])
    m.surface_render_method = 'BLENDED'; m.use_transparency_overlap = True; m.use_backface_culling = False; return m, q, e


def radius(q): p = q.new('NewGeometry').outputs['Position']; c = q.new('CombineXYZ'); s = q.new('SeparateXYZ'); q.L.new(p, s.inputs[0]); q.L.new(s.outputs[0], c.inputs[0]); q.L.new(s.outputs[1], c.inputs[1]); return q.vec('LENGTH', c.outputs[0]).outputs['Value'], s.outputs[2], p


def awake(q, ctl, soft=3.):
    """(first wave, second wave) 0..1 at this point: the garden wakes outward from the dais."""
    c = ctl.node(q.t); r, _, _ = radius(q); f = lambda n: q.smooth(q.math('SUBTRACT', c.outputs[n], r), 0, soft); return f('Wave1'), f('Wave2'), c


def link(ob, coll): coll.objects.link(ob); return ob
def mesh(name, v, f, mat, coll, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.materials.append(mat); me.polygons.foreach_set('use_smooth', [smooth]*len(f)); me.update(); return link(bpy.data.objects.new(name, me), coll)


# ------------------------------------------------------------------ materials of the garden
def garden_materials(ctl):
    import lunaria_materials as lm
    M = lm.all_materials()                       # the sword's own material set, so flowers and sword are the same crystal
    for name in ('FrostCrystal', 'Iridescent'):     # garden copy: dark while dormant, lit by the two waves
        m = M[name].copy(); m.name = 'GARDEN_'+name; q = NT(m); I = q.bsdf.inputs; w1, w2, _ = awake(q, ctl); rnd = q.new('ObjectInfo').outputs['Random']
        amt = q.math('ADD', q.math('MULTIPLY', w1, q.math('MULTIPLY_ADD', rnd, .25, .56)), q.math('MULTIPLY', w2, .62)); q.put(I['Emission Strength'], q.math('ADD', amt, .035))
        src = I['Base Color'].links[0].from_socket; q.L.new(q.mix(q.math('MULTIPLY_ADD', w1, .55, .45), (.05, .045, .12, 1), src), I['Base Color']); I['Coat Weight'].default_value = .12
        I['Subsurface Weight'].default_value = 0; M['G_'+name] = m
    # wet stone: dark slate, frost on the upward faces, energy in the seams once awake
    m, q = material('GARDEN_Stone', rough=.6); p = q.new('NewGeometry'); n1 = q.noise(p.outputs['Position'], 1.3, 8, .62); n2 = q.noise(p.outputs['Position'], 9, 6, .6); nz = q.new('SeparateXYZ'); q.L.new(p.outputs['Normal'], nz.inputs[0])
    frost = q.math('MULTIPLY', q.smooth(nz.outputs[2], .35, .95), q.smooth(n1, .42, .66)); col = q.mix(q.smooth(n2, .3, .7), (.040, .036, .072, 1), (.105, .098, .165, 1)); q.put(q.bsdf.inputs['Base Color'], q.mix(q.math('MULTIPLY', frost, .7), col, (.42, .42, .62, 1)))
    q.put(q.bsdf.inputs['Roughness'], q.math('MULTIPLY_ADD', n2, .45, .22)); b = q.new('Bump'); b.inputs['Strength'].default_value = .55; b.inputs['Distance'].default_value = .05; q.L.new(q.math('ADD', n2, q.math('MULTIPLY', n1, 1.5)), b.inputs['Height']); q.L.new(b.outputs[0], q.bsdf.inputs['Normal']); M['Stone'] = m
    # islands: frozen moss - frost sparkle on violet earth
    m, q = material('GARDEN_Earth', rough=.85); p = q.new('NewGeometry').outputs['Position']; n1 = q.noise(p, .8, 8, .65); n2 = q.noise(p, 14, 5, .7); _, z, _ = radius(q); w1, w2, _ = awake(q, ctl, 5.)
    col = q.mix(q.smooth(n1, .38, .66), (.020, .020, .050, 1), (.20, .20, .34, 1)); q.put(q.bsdf.inputs['Base Color'], q.mix(q.smooth(z, .02, .22), (.008, .007, .02, 1), col)); b = q.new('Bump'); b.inputs['Strength'].default_value = .9; b.inputs['Distance'].default_value = .08
    q.L.new(q.math('ADD', n2, n1), b.inputs['Height']); q.L.new(b.outputs[0], q.bsdf.inputs['Normal']); vein = q.math('MULTIPLY', q.smooth(q.math('ABSOLUTE', q.math('SUBTRACT', q.noise(p, .16, 2, .4, .3), .5)), .007, 0), q.math('ADD', q.math('MULTIPLY', w1, .30), q.math('MULTIPLY', w2, .35)))
    q.put(q.bsdf.inputs['Emission Color'], (.34, .20, 1, 1)); q.put(q.bsdf.inputs['Emission Strength'], vein); M['Earth'] = m
    # water: black mirror with slow ripples
    m, q = material('GARDEN_Water', (.004, .004, .014), .045); p = q.new('NewGeometry').outputs['Position']; mp = q.new('Mapping'); q.L.new(p, mp.inputs[0]); mp.name = 'Drift'
    b = q.new('Bump'); b.inputs['Strength'].default_value = .16; b.inputs['Distance'].default_value = .05; q.L.new(q.math('ADD', q.noise(mp.outputs[0], .9, 3, .5, .4), q.math('MULTIPLY', q.noise(mp.outputs[0], 5, 2), .25)), b.inputs['Height']); q.L.new(b.outputs[0], q.bsdf.inputs['Normal']); M['Water'] = m
    # energy channels cut in the ground: the front runs outward
    m, q = material('GARDEN_Lines', (.03, .02, .10), .3); c = ctl.node(q.t); r, _, p = radius(q); d = q.math('SUBTRACT', c.outputs['Lines'], r); head = q.math('MULTIPLY', q.smooth(d, 0, .5), q.smooth(d, 7, .5)); body = q.smooth(d, 0, 1.5)
    q.put(q.bsdf.inputs['Emission Color'], (.36, .22, 1, 1)); q.put(q.bsdf.inputs['Emission Strength'], q.math('ADD', q.math('MULTIPLY', head, 5.), q.math('MULTIPLY', body, q.math('MULTIPLY_ADD', c.outputs['Ritual'], 1.8, .9)))); M['Lines'] = m
    # crystal spires and grass: dormant grey-violet, waking from the root
    m, q = material('GARDEN_Spire', (.16, .12, .36), .12); w1, w2, _ = awake(q, ctl, 5.); lw = q.new('LayerWeight'); lw.inputs[0].default_value = .35; g = q.new('TexCoord').outputs['Generated']; s = q.new('SeparateXYZ'); q.L.new(g, s.inputs[0])
    q.put(q.bsdf.inputs['Emission Color'], (.38, .24, 1, 1)); q.put(q.bsdf.inputs['Emission Strength'], q.math('MULTIPLY', q.math('ADD', q.math('MULTIPLY_ADD', w1, .16, .01), q.math('MULTIPLY', w2, .22)), q.math('ADD', q.smooth(s.outputs[2], 1, 0), lw.outputs[1]))); q.bsdf.inputs['Coat Weight'].default_value = .6; M['Spire'] = m
    return M


# ------------------------------------------------------------------ ground
def ground_height(x, y):
    """Islands rising out of the water; flat water around the dais and on the camera's approach (-Y)."""
    r = math.hypot(x, y); h = 1.5*mnoise.fractal(V((x*.085+3.1, y*.085-1.7, 0)), .9, 2.1, 5)+.45*mnoise.noise(V((x*.33, y*.33, 5)))
    lane = math.exp(-(x/3.6)**2)*(1 if y < 0 else .75); h -= 1.9*lane+2.2*max(0, 1-r/11)**.7; h += .9*max(0, abs(x)-13)/16+max(0, r-42)*.10
    return max(-.8, h-.05)


def make_ground(M, coll):
    n = 170; S = 78; xs = np.linspace(-1, 1, n); xs = np.sign(xs)*np.abs(xs)**1.5*S; v = [(x, y, ground_height(x, y)) for y in xs for x in xs]
    mesh('ENV_Islands', v, [(j*n+i, j*n+i+1, (j+1)*n+i+1, (j+1)*n+i) for j in range(n-1) for i in range(n-1)], M['Earth'], coll)
    s = 220; mesh('ENV_Water', [(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [(0, 1, 2, 3)], M['Water'], coll, False)
    rnd = random.Random(3); K = 90                              # far ridge that closes the horizon
    for k, (R, H) in enumerate(((95, 9), (125, 17))):
        v = []
        for i in range(K+1):
            a = TAU*i/K; h = H*(.35+.9*abs(mnoise.fractal(V((math.cos(a)*2.2+k*7, math.sin(a)*2.2, 0)), .8, 2.2, 5))); h *= .42 if abs(math.atan2(math.cos(a), math.sin(a))) < .42 else 1     # lower under the moon
            v += [(math.cos(a)*R, math.sin(a)*R, -2), (math.cos(a)*(R+6), math.sin(a)*(R+6), h)]
        mesh(f'ENV_Ridge_{k}', v, [(2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(K)], M['Earth'], coll, False)


def ring_slab(b, r0, r1, z0, z1, seg, mat, gap=0., bevel=.03, a0=0., n=6):
    """Annulus cut into stones."""
    for i in range(seg):
        A, B = a0+TAU*i/seg+gap/2/r1, a0+TAU*(i+1)/seg-gap/2/r1; rings = []
        for j in range(n+1):
            a = A+(B-A)*j/n; d = V((math.cos(a), math.sin(a), 0)); rings.append([d*r+V((0, 0, z)) for r, z in ((r0, z0), (r1, z0), (r1, z1-bevel), (r1-bevel, z1), (r0+bevel, z1), (r0, z1-bevel))])
        b.loft(rings, mat, smooth=False)


def make_dais(M, coll):
    b = Builder()
    for r0, r1, z, seg, a0 in ((3.9, 5.2, .30, 24, 0), (2.75, 3.86, .46, 18, .1), (1.45, 2.71, .54, 12, .05)): ring_slab(b, r0, r1, -.6, z, seg, 'Stone', .05, .035, a0)
    b.lathe([(0, -.6), (1.40, -.6), (1.40, .58), (1.36, .62), (0, .62)], 'Stone', 48, smooth=False)
    for i in range(12):                                         # stepping stones in the water lane toward the camera
        a = V((.35*math.sin(i*2.1), -6.2-i*1.42, 0)); r = .52+.10*math.sin(i*3.7); b.lathe([(0, -.4), (r, -.4), (r, .03), (r-.05, .07), (0, .07)], 'Stone', 9, smooth=False, axis=Matrix.Translation(a) @ Matrix.Rotation(i*1.3, 4, 'Z'))
    b.build('ENV_Dais', M, coll)
    b = Builder()                                               # channels: circles, spokes and moon phases, sitting in the stone joints
    def band(r, z, w=.022, seg=96): b.loft([[V((math.cos(a)*q, math.sin(a)*q, h)) for q, h in ((r-w, z-.03), (r+w, z-.03), (r+w, z+.012), (r-w, z+.012))] for a in (TAU*i/seg for i in range(seg))], 'Lines', closed=True, smooth=False)
    for r, z in ((1.30, .62), (1.43, .55), (2.05, .54), (2.73, .47), (3.88, .32), (4.55, .30), (5.05, .30)): band(r, z)
    for i in range(24):
        a = TAU*i/24; d, s = V((math.cos(a), math.sin(a), 0)), V((-math.sin(a), math.cos(a), 0)); r0, r1, z = (4.62, 4.98, .30) if i % 2 else (3.0, 3.75, .46)
        b.loft([[d*r+s*x*w+V((0, 0, z+h)) for x, h in ((-1, -.03), (1, -.03), (1, .010), (-1, .010))] for r, w in ((r0, .008), ((r0+r1)/2, .035), (r1, .008))], 'Lines', smooth=False)
    for i in range(8):                                          # eight phases around the middle ring
        a = TAU*i/8+math.pi/8; at = V((math.cos(a)*2.38, math.sin(a)*2.38, .54)); ph = (1-abs(i-4)/2) if i else 1.; F = Matrix.Translation(at) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Rotation(math.pi/2, 4, 'X'); c = Builder(); c.crescent((0, 0, 0), .17, max(-1, min(.7, ph if i < 5 else -1+(i-4)*.5)), .012, 'Lines', mirror=1 if i < 5 else -1)
        o = len(b.v); b.v += [F @ p for p in c.v]; k = b.slot('Lines'); b.f += [[o+x for x in f] for f in c.f]; b.uv += c.uv; b.m += [k]*len(c.f); b.s += c.s; b.ang += c.ang
    b.build('ENV_Lines', M, coll)


# ------------------------------------------------------------------ ruins, spires, grass
def make_ruins(M, coll):
    rnd = random.Random(5)
    def column(at, h, r, broken):
        b = Builder(); K = 24; flute = lambda j: 1-.075*(j % 2); prof = [(1.35, 0), (1.35, .16), (1.12, .22), (1.18, .34), (1.0, .42)]
        rings = [[V((math.cos(TAU*j/K)*r*q, math.sin(TAU*j/K)*r*q, z*r*2)) for j in range(K)] for q, z in prof]
        for i in range(9):
            z = r*.9+(h-r*.9)*i/8; q = 1-.14*i/8; rings.append([V((math.cos(TAU*j/K)*r*q*flute(j), math.sin(TAU*j/K)*r*q*flute(j), z+(broken*(math.sin(TAU*j/K+at[0])*.55+rnd.uniform(-.25, .25))*r if i == 8 else 0))) for j in range(K)])
        if not broken: rings += [[V((math.cos(TAU*j/K)*r*q, math.sin(TAU*j/K)*r*q, h+z*r)) for j in range(K)] for q, z in ((1.0, .1), (1.30, .35), (1.42, .42), (1.42, .75))]
        b.loft(rings, 'Stone', angle=25); o = b.build('ENV_Column', M, coll); o.location = (*at, ground_height(*at)-.35 if ground_height(*at) > 0 else -.4); o.rotation_euler[2] = rnd.random()*6
        if broken: o.rotation_euler[0] = rnd.uniform(-.05, .05); o.rotation_euler[1] = rnd.uniform(-.05, .05)
        return o
    for i, (a, h, br) in enumerate(((22, 8.6, 0), (44, 5.2, 1), (68, 8.6, 0), (112, 8.6, 0), (136, 3.4, 1), (158, 8.6, 0), (200, 4.4, 1), (226, 7.6, 0), (314, 7.6, 0), (338, 2.6, 1))):
        a = math.radians(a); R = 15.5+(i % 3)*.5; column((math.cos(a)*R, math.sin(a)*R), h, .55, br)
    def arch(a0, a1, R=15.8, z=8.7):                            # arcs that still span two columns
        a0, a1 = math.radians(a0), math.radians(a1); b = Builder(); p0, p1 = V((math.cos(a0)*R, math.sin(a0)*R, z)), V((math.cos(a1)*R, math.sin(a1)*R, z)); d = p1-p0; n = V((-d.y, d.x, 0)).normalized(); rings = []
        for i in range(25):
            t = i/24; c = p0+d*t; u = math.pi*t; s = d.length/2; q = p0+d/2+d.normalized()*(-math.cos(u)*s)+V((0, 0, math.sin(u)*s*.62)); o = (d.normalized()*(-math.cos(u))+V((0, 0, math.sin(u)))).normalized(); rings.append([q+o*x+n*y for x, y in ((-.28, -.3), (-.28, .3), (.22, .38), (.34, .26), (.34, -.26), (.22, -.38))])
        b.loft(rings, 'Stone', smooth=False); b.build('ENV_Arch', M, coll)
    arch(22, 68); arch(112, 158)
    def spire(name, h, r, k):
        b = Builder(); rr = random.Random(k)
        for i in range(k):
            a = TAU*i/k+rr.random(); t = 0 if i == 0 else rr.uniform(.18, .55); H = h*(1 if i == 0 else rr.uniform(.35, .75)); w = r*(1 if i == 0 else rr.uniform(.45, .8)); X = Matrix.Translation(V((math.cos(a), math.sin(a), 0))*(0 if i == 0 else r*.8)) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Rotation(t, 4, 'Y')
            b.lathe([(0, -.4), (w*.8, -.4), (w, H*.25), (w*.86, H*.74), (0, H)], 'Spire', 6, 1, False, X)
        return b.build(name, M, coll)
    kinds = [spire(f'ENV_Spire_{k}', h, r, n) for k, (h, r, n) in enumerate(((3.4, .42, 7), (2.0, .30, 5), (5.6, .62, 8)))]
    pts = []
    for i in range(420):
        a, r = rnd.random()*TAU, 13+rnd.random()**.8*44; x, y = math.cos(a)*r, math.sin(a)*r
        if ground_height(x, y) > .25 and not (abs(x) < 7 and y < 0) and all((x-p[0])**2+(y-p[1])**2 > 20 for p in pts): pts.append((x, y))
    for i, (x, y) in enumerate(pts[:46]):
        src = kinds[i % 3]; o = src if i < 3 else link(bpy.data.objects.new(src.name, src.data), coll); s = rnd.uniform(.7, 1.3); o.location = (x, y, ground_height(x, y)-.1); o.scale = (s,)*3; o.rotation_euler = (rnd.uniform(-.1, .1), rnd.uniform(-.1, .1), rnd.random()*6)
    b = Builder(); rr = random.Random(8)                        # tuft of crystal grass
    for i in range(11):
        a = rr.random()*TAU; h, l, w = rr.uniform(.22, .60), rr.uniform(.05, .28), .016; d, s = V((math.cos(a), math.sin(a), 0)), V((-math.sin(a), math.cos(a), 0)); o = d*rr.uniform(0, .12)
        b.loft([[o+d*l*t*t+V((0, 0, h*t-.05))+q for q in (s*w*(1-t), d*w*.5*(1-t), -s*w*(1-t))] for t in (0, .4, .75)], 'Spire', None, o+d*l+V((0, 0, h-.05)))
    tuft = b.build('ENV_Grass', M, coll); k = 0
    for i in range(5000):
        a, r = rnd.random()*TAU, 6+rnd.random()**.7*28; x, y = math.cos(a)*r, math.sin(a)*r; h = ground_height(x, y)
        if h < .06 or k >= 620: continue
        o = tuft if k == 0 else link(bpy.data.objects.new('ENV_Grass', tuft.data), coll); s = rnd.uniform(.6, 1.35); o.location = (x, y, h-.02); o.scale = (s, s, s*rnd.uniform(.8, 1.3)); o.rotation_euler[2] = rnd.random()*6; k += 1


# ------------------------------------------------------------------ crystal lotus: every petal is its own object
LAYERS = {   # (petals, base radius, length, width, open elevation, closed elevation, height, phase, material)
    'hero': ((9, .10, 1.05, .25, .10, 1.24, 0, 0, 0), (9, .09, .92, .23, .42, 1.29, .03, .5, 0), (8, .075, .74, .19, .78, 1.34, .05, 0, 0), (7, .06, .56, .145, 1.08, 1.40, .07, .5, 1), (5, .04, .40, .10, 1.32, 1.48, .08, 0, 1)),
    'mid': ((8, .10, 1.0, .27, .18, 1.27, 0, 0, 0), (7, .08, .80, .23, .62, 1.34, .04, .5, 0), (5, .05, .55, .16, 1.10, 1.50, .07, 0, 1)),
    'far': ((6, .08, 1.0, .33, .28, 1.38, 0, 0, 0), (5, .05, .70, .25, .85, 1.46, .05, .5, 0)),
}
_petals = {}


def petal_mesh(kind, L, W, mat, M):
    k = (kind, L, W, mat)
    if k not in _petals:
        nu, nv = {'hero': (8, 16), 'mid': (4, 9), 'far': (2, 6)}[kind]; b = Builder(); b.petal(Matrix(), L, W, ('G_FrostCrystal', 'G_Iridescent')[mat], elev=.10, curl=.30, cup=.42, thick=.022, nu=nu, nv=nv, tipcurl=-.30, prof=[(0, .26), (.12, .50), (.32, .90), (.50, 1), (.68, .86), (.84, .52), (.95, .20), (1, 0)])
        o = b.build('PETAL_'+kind, M, bpy.context.scene.collection); _petals[k] = o.data; bpy.data.objects.remove(o)
    return _petals[k]


def bud_shape(me, L, li, i):
    """Shape key 'Closed': the petal arches inward around the bud (hero flowers only)."""
    ob = bpy.data.objects.new('tmp', me); bpy.context.scene.collection.objects.link(ob); ob.shape_key_add(name='Open'); k = ob.shape_key_add(name='Closed')
    for n, v in enumerate(me.vertices):
        t = max(0, v.co.x/L); k.data[n].co = V((v.co.x*(1-(.08+.07*li)*t), v.co.y*(1-.20*min(li, 2)-.12*t), v.co.z*(1-.35*math.sin(math.pi*min(1, t)))+L*((.045*min(li, 2)+.034*(i % 3))*math.sin(math.pi*min(1, t))**.7+.10*t**2.4-.13*t*math.sin(math.pi*min(1, t))*1.2)))
    bpy.data.objects.remove(ob)


def make_flower(name, kind, at, size, tilt, M, coll, stem=True, seed=0):
    """Returns (root empty, [(petal object, layer, index, open, closed)]). Petals pivot at their own root around their tangent."""
    rnd = random.Random(seed); root = link(bpy.data.objects.new(name, None), coll); root.location = at; root.scale = (size,)*3; root.rotation_euler = (*tilt, rnd.random()*TAU); root.empty_display_size = .2; out = []
    for li, (cnt, r0, L, W, eo, ec, h, ph, mt) in enumerate(LAYERS[kind]):
        base = petal_mesh(kind, L, W, mt, M)
        for i in range(cnt):
            me = base
            if kind == 'hero': me = base.copy(); bud_shape(me, L, li, i)
            o = link(bpy.data.objects.new(f'{name}_P{li}{i}', me), coll); o.parent = root; a = TAU*(i+ph)/cnt+rnd.uniform(-.05, .05); o.location = (math.cos(a)*r0, math.sin(a)*r0, h); s = rnd.uniform(.93, 1.05); o.scale = (s, s, s)
            o.rotation_mode = 'ZYX' if False else 'XYZ'; e0, e1 = eo+rnd.uniform(-.06, .06), ec+rnd.uniform(-.03, .03); o.rotation_euler = (0, -e0, a); out.append((o, li, i, e0, e1))
    if kind != 'far':
        b = Builder(); b.gem((0, 0, .16), .055, .10, 'Gem', 8)
        for i in range(12):                                     # stamens
            a = TAU*i/12; d = V((math.cos(a), math.sin(a), 0)); b.tube([d*r+V((0, 0, z)) for r, z in ((.03, .05), (.05, .17), (.085, .27))], .005, 'Silver', 4, up=d); b.gem(d*.088+V((0, 0, .285)), .012, .022, 'G_Iridescent', 5)
        s = b.build(name+'_Stamens', M, coll); s.parent = root           # folded small inside the bud, grows with the bloom
    b = Builder()
    if stem: b.tube([V((.05*math.sin(q*3), 0, -q)) for q in (0, .25, .5, .8, 1.2)], lambda q: .035+.02*q, 'Spire', 6, up=(0, 1, 0)); b.lathe([(0, -.10), (.07, -.09), (.13, -.02), (.09, .06), (0, .07)], 'Silver', 12)
    h = b.build(name+'_Heart', M, coll); h.parent = root; return root, out


def flower_plan():
    """Positions only: shared by Blender and the real-time version. (kind, x, y, z, size, tilt x, tilt y)"""
    rnd = random.Random(21); P = [('hero', -3.3, -13.2, .62, 1.25, .18, .16), ('hero', 3.9, -10.4, .55, 1.1, .16, -.16), ('hero', -5.6, -6.8, .60, 1.35, .10, .20), ('hero', 6.4, -4.2, .66, 1.3, .05, -.2)]
    for i in range(6): a = TAU*i/6+math.pi/6+.12; P.append(('mid', math.cos(a)*7.2, math.sin(a)*7.2, .16, 1.15, 0, 0))      # lotuses floating around the dais
    n = 0
    while n < 34:
        a, r = rnd.random()*TAU, 8.5+rnd.random()**.8*16; x, y = math.cos(a)*r, math.sin(a)*r; h = ground_height(x, y)
        if (h < .05 and rnd.random() > .30) or (abs(x) < 2.6 and y < 0) or any((x-p[1])**2+(y-p[2])**2 < 5.5 for p in P): continue
        s = rnd.uniform(.75, 1.5); P.append(('mid', x, y, max(.10, h+.55*s) if h > .05 else .12, s, rnd.uniform(-.3, .3), rnd.uniform(-.3, .3))); n += 1
    n = 0
    while n < 46:
        a, r = rnd.random()*TAU, 22+rnd.random()*26; x, y = math.cos(a)*r, math.sin(a)*r; h = ground_height(x, y)
        if h < .15 or any((x-p[1])**2+(y-p[2])**2 < 7 for p in P): continue
        s = rnd.uniform(1.4, 3.0); P.append(('far', x, y, h+.5*s, s, rnd.uniform(-.25, .25), rnd.uniform(-.25, .25))); n += 1
    return P


def make_flowers(M, coll):
    out = []
    for i, (kind, x, y, z, s, tx, ty) in enumerate(flower_plan()): out.append((kind, *make_flower(f'FLOWER_{kind}_{i:02d}', kind, (x, y, z), s, (tx, ty), M, coll, seed=100+i)))
    return out


# ------------------------------------------------------------------ sky, moon, air, light
def make_sky(ctl, coll):
    w = bpy.data.worlds.new('LUN_Night'); bpy.context.scene.world = w; w.use_nodes = True; nt = w.node_tree; q = NT.__new__(NT); q.m, q.t, q.N, q.L = w, nt, nt.nodes, nt.links; bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
    d = q.new('TexCoord').outputs['Generated']; s = q.new('SeparateXYZ'); q.L.new(d, s.inputs[0]); up = q.smooth(s.outputs[2], -.02, .7); c = ctl.node(nt)
    col = q.mix(up, (.036, .024, .130, 1), (.0025, .0025, .016, 1)); neb = q.math('MULTIPLY', q.smooth(q.noise(d, 2.1, 7, .6, .8), .50, .78), q.smooth(s.outputs[2], .05, .4)); col = q.mix(q.math('MULTIPLY', neb, .55), col, (.055, .030, .19, 1))
    vo = q.new('TexVoronoi'); vo.inputs['Scale'].default_value = 170; q.L.new(d, vo.inputs['Vector']); pick = q.new('SeparateColor'); q.L.new(vo.outputs['Color'], pick.inputs[0]); star = q.math('MULTIPLY', q.smooth(vo.outputs['Distance'], .13, .02), q.math('POWER', pick.outputs[0], 14.)); q.put(bg.inputs[0], q.mix(q.math('MULTIPLY', star, q.smooth(s.outputs[2], .06, .3)), col, (3.2, 3.0, 4.2, 1)))
    q.put(bg.inputs[1], q.math('MULTIPLY_ADD', c.outputs['Moon'], .48, .10))
    # the moon: cratered sphere lit from within
    bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, radius=MOON_R, location=MOON_AT); o = bpy.context.object; o.name = 'ENV_Moon'
    for x in o.users_collection: x.objects.unlink(o)
    coll.objects.link(o); o.data.polygons.foreach_set('use_smooth', [True]*len(o.data.polygons)); m, q = material('ENV_Moon', (0, 0, 0), 1, spec=0); c = ctl.node(q.t); p = q.vec('SCALE', q.new('TexCoord').outputs['Object']); p.inputs['Scale'].default_value = 1/MOON_R; p = p.outputs[0]
    mare = q.smooth(q.noise(p, 1.5, 12, .60, .25), .40, .62); fine = q.noise(p, 9, 10, .68); col = q.mix(mare, (.150, .070, .400, 1), (.70, .64, .96, 1)); shade = q.math('MULTIPLY_ADD', fine, .75, .62)
    for sc, k in ((3.2, .34), (7., .26), (15., .18)):           # craters in three sizes: bright rim, dark floor
        v = q.new('TexVoronoi'); v.inputs['Scale'].default_value = sc; v.inputs['Randomness'].default_value = .95; q.L.new(q.vec('ADD', p, q.vec('SCALE', q.vec('SUBTRACT', q.new('TexNoise').outputs[1], (.5, .5, .5)).outputs[0]).outputs[0]).outputs[0] if False else p, v.inputs['Vector']); dd = v.outputs['Distance']; pk = q.new('SeparateColor'); q.L.new(v.outputs['Color'], pk.inputs[0]); r = q.math('MULTIPLY_ADD', pk.outputs[0], .26, .05); x = q.math('DIVIDE', dd, r)
        shade = q.math('MULTIPLY', shade, q.math('ADD', 1., q.math('SUBTRACT', q.math('MULTIPLY', q.math('MULTIPLY', q.smooth(x, .70, .98), q.smooth(x, 1.35, 1.0)), k*1.2), q.math('MULTIPLY', q.smooth(x, .95, .55), k))))
    lw = q.new('LayerWeight'); lw.inputs[0].default_value = .5; limb = q.smooth(lw.outputs[1], 1.0, .25, .42, 1.); q.put(q.bsdf.inputs['Emission Color'], col); q.put(q.bsdf.inputs['Emission Strength'], q.math('MULTIPLY', q.math('MULTIPLY', shade, limb), q.math('MULTIPLY', c.outputs['Moon'], 1.05))); o.data.materials.append(m)
    # its glow in the high air: a camera-facing disc of additive light behind the sphere
    r = MOON_R*3; h = mesh('ENV_MoonGlow', [(-r, 0, -r), (r, 0, -r), (r, 0, r), (-r, 0, r)], [(0, 1, 2, 3)], None or additive('ENV_MoonGlow', (.30, .16, 1), 0)[0], coll, False); h.location = MOON_AT+V((0, 25, 6)); q = NT(h.data.materials[0]); e = next(n for n in q.N if n.type == 'EMISSION'); c = ctl.node(q.t)
    d = q.math('DIVIDE', q.vec('LENGTH', q.new('TexCoord').outputs['Object']).outputs['Value'], r); f = q.math('MULTIPLY', q.math('POWER', q.math('SUBTRACT', 1., d, clamp=True), 3.2), 1.15); q.put(e.inputs[1], q.math('MULTIPLY', f, q.math('POWER', c.outputs['Moon'], 1.4)))
    o.rotation_euler[2] = 1.047; [setattr(x, 'visible_shadow', False) for x in (o, h)]
    # air: thin violet haze, heavier near the water
    S, H = 60, 26; b = mesh('ENV_Haze', [(x*S, y*S, z) for z in (.0, H) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], bpy.data.materials.new('ENV_Haze'), coll, False)
    m = b.data.materials[0]; m.use_nodes = True; q = NT(m); q.N.remove(q.bsdf); _, z, p = radius(q); v = q.new('VolumePrincipled'); v.inputs['Color'].default_value = (.50, .46, 1, 1); v.inputs['Anisotropy'].default_value = .45
    q.put(v.inputs['Density'], q.math('MULTIPLY', q.math('ADD', q.math('MULTIPLY', q.math('EXPONENT', q.math('MULTIPLY', z, -.55)), .016), .0009), q.math('MULTIPLY_ADD', q.noise(p, .13, 2), 1.4, .3))); q.L.new(v.outputs[0], q.out.inputs['Volume']); b.visible_shadow = False; b.display_type = 'WIRE'


def light(name, kind, at, energy, color, coll, to=None, **k):
    d = bpy.data.lights.new(name, kind); d.energy = energy; d.color = color
    for a, b in k.items(): setattr(d, a, b)
    o = link(bpy.data.objects.new(name, d), coll); o.location = at
    if to is not None: o.rotation_euler = (V(to)-V(at)).to_track_quat('-Z', 'Y').to_euler()
    return o


def make_lights(coll):
    d = MOON_AT.normalized()*60
    return {'moon': light('LIGHT_Moon', 'SUN', d, 1.8, (.70, .66, 1), coll, (0, 0, 0), angle=.02, specular_factor=.35, volume_factor=.6),
            'front': light('LIGHT_Front', 'AREA', (-7, -13, 9), 300, (.66, .74, 1), coll, (0, 0, 3), size=9, volume_factor=0.),
            'beam': light('LIGHT_Beam', 'SPOT', (0, 9, 24), 0, (.62, .46, 1), coll, (0, 0, 2.5), spot_size=.40, spot_blend=1., shadow_soft_size=.6, volume_factor=.30, specular_factor=.1),
            'heart': light('LIGHT_Heart', 'POINT', (0, 0, 2.6), 0, (.55, .40, 1), coll, shadow_soft_size=.5, volume_factor=.25, specular_factor=.3),
            'hero': light('LIGHT_FirstFlower', 'POINT', (-3.25, -13.45, 1.55), 0, (.62, .46, 1), coll, shadow_soft_size=.15, volume_factor=0.),
            'silver': light('LIGHT_SwordSilver', 'AREA', (-4.6, -5.2, 6.4), 0, (.86, .90, 1), coll, (0, 0, 4.2), size=4.5, volume_factor=0.),
            'rim': light('LIGHT_SwordRim', 'AREA', (3.8, 3.6, 6.6), 0, (.66, .60, 1), coll, (0, 0, 4.2), size=3.5, volume_factor=0.)}


def setup_eevee(samples=16):
    s = bpy.context.scene; s.render.engine = 'BLENDER_EEVEE'; e = s.eevee; r = s.render; r.resolution_x, r.resolution_y, r.resolution_percentage, r.fps = 1920, 1080, 100, FPS
    e.taa_render_samples = samples; e.use_raytracing = True; e.ray_tracing_method = 'SCREEN'; o = e.ray_tracing_options; o.resolution_scale = '2'; o.trace_max_roughness = .25; o.screen_trace_quality = .35
    e.use_shadows = True; e.shadow_ray_count = 1; e.shadow_step_count = 4; e.shadow_resolution_scale = .7; e.volumetric_tile_size = '8'; e.volumetric_samples = 48; e.volumetric_start = .5; e.volumetric_end = 90; e.use_volumetric_shadows = False; e.use_fast_gi = False
    s.view_settings.view_transform = 'Khronos PBR Neutral'; s.view_settings.look = 'None'; r.dither_intensity = 1.2; r.use_persistent_data = True; r.use_motion_blur = False; r.compositor_device = 'GPU'
    g = bpy.data.node_groups.new('LUN_Grade', 'CompositorNodeTree'); s.compositing_node_group = g; g.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor'); rl, gl, out = g.nodes.new('CompositorNodeRLayers'), g.nodes.new('CompositorNodeGlare'), g.nodes.new('NodeGroupOutput')
    for k, v in (('Type', 'Bloom'), ('Threshold', .85), ('Smoothness', .4), ('Strength', .42), ('Size', .6), ('Saturation', 1.), ('Quality', 'Medium')):
        if k in gl.inputs: gl.inputs[k].default_value = v
    g.links.new(rl.outputs['Image'], gl.inputs['Image']); g.links.new(gl.outputs['Image'], out.inputs[0])


def collection(n, parent=None): c = bpy.data.collections.new(n); (parent or bpy.context.scene.collection).children.link(c); return c


def clear():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    for c in list(bpy.data.collections): bpy.data.collections.remove(c)


def build():
    """Build the whole garden; returns everything the animation needs."""
    clear(); bpy.context.scene.name = 'LUNARIA_Garden'; ctl = Control(); M = garden_materials(ctl); C = {n: collection('GARDEN_'+n) for n in ('Ground', 'Ruins', 'Flowers', 'Sky', 'Lights')}
    make_ground(M, C['Ground']); make_dais(M, C['Ground']); make_ruins(M, C['Ruins']); F = make_flowers(M, C['Flowers']); make_sky(ctl, C['Sky']); L = make_lights(C['Lights'])
    for n, v in (('Moon', 1), ('Wave1', 60), ('Lines', 60), ('Wave2', 0), ('Ritual', 0), ('Core', 0)): ctl.set(n, v)
    dry = bpy.data.collections.new('LIGHT_NotOnWater'); dry.objects.link(bpy.data.objects['ENV_Water']); dry.collection_objects[0].light_linking.link_state = 'EXCLUDE'
    for n in ('moon', 'front'): L[n].light_linking.receiver_collection = dry      # the water mirrors the moon itself, not the lamps
    for n in ('front', 'beam', 'heart', 'hero', 'silver', 'rim'): L[n].data.use_shadow = False        # only the moon casts shadows
    for o in bpy.data.objects:
        if o.name.startswith(('ENV_Grass', 'FLOWER_far', 'FLOWER_mid')): o.visible_shadow = False
    setup_eevee(); return {'ctl': ctl, 'M': M, 'C': C, 'flowers': F, 'lights': L}


if __name__ == '__main__':          # blender -b --factory-startup --python LUNARIA_Environment.py   -> LUNARIA_Environment.blend (garden awake)
    sys.dont_write_bytecode = True; build(); d = bpy.data.cameras.new('CAM_Garden'); d.lens = 28; o = link(bpy.data.objects.new('CAM_Garden', d), bpy.context.scene.collection); o.location = (.6, -21, 2.2); o.rotation_euler = (V((0, 0, 4.6))-o.location).to_track_quat('-Z', 'Y').to_euler(); bpy.context.scene.camera = o
    bpy.context.preferences.filepaths.save_version = 0; bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'LUNARIA_Environment.blend'), compress=True); print('SAVED LUNARIA_Environment.blend', len(bpy.data.objects), 'objects')
