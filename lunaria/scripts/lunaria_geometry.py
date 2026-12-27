"""LUNARIA geometry. Every part is a closed loft (rings of points), so meshes stay watertight.
Axes (Blender): blade +Z, front -Y. Origin = guard centre. glTF export turns this into blade +Y, front +Z,
which is what the game viewer expects. 1 unit = 1 game unit."""
import math, random
import bpy
from mathutils import Vector as V, Matrix

TAU = math.tau
BLADE_Z0, BLADE_L = 0.12, 4.05


def curve(pts, t):
    """Smooth monotone interpolation through (t, value) control points."""
    if t <= pts[0][0]: return pts[0][1]
    for i in range(1, len(pts)):
        if t <= pts[i][0]:
            (x0, y0), (x1, y1) = pts[i-1], pts[i]
            h = x1-x0; d = (y1-y0)/h
            def slope(k):
                if k == 0 or k == len(pts)-1:
                    a, b = (pts[0], pts[1]) if k == 0 else (pts[-2], pts[-1])
                    return (b[1]-a[1])/(b[0]-a[0])
                p, q, r = pts[k-1], pts[k], pts[k+1]
                a, b = (q[1]-p[1])/(q[0]-p[0]), (r[1]-q[1])/(r[0]-q[0])
                return 0 if a*b <= 0 else 2*a*b/(a+b)
            m0, m1 = slope(i-1), slope(i); s = (t-x0)/h
            return (y0*(1+2*s)*(1-s)**2 + h*m0*s*(1-s)**2 + y1*s*s*(3-2*s) + h*m1*s*s*(s-1))
    return pts[-1][1]


class Builder:
    """Collects lofts that share one object; one material slot per material name."""
    def __init__(self): self.v, self.f, self.uv, self.m, self.s, self.ang, self.mats = [], [], [], [], [], [], []

    def slot(self, name):
        if name not in self.mats: self.mats.append(name)
        return self.mats.index(name)

    def loft(self, rings, mat, tip0=None, tip1=None, uv=None, smooth=True, closed=False, uvscale=(1, 1), angle=38):
        """rings: equal-length point loops. tip0/tip1: end points; otherwise ends are capped.
        uv(i, j): i ring, j 0..K (K = seam copy). closed: join last ring to the first."""
        n, K, base, k = len(rings), len(rings[0]), len(self.v), self.slot(mat)
        c = sum((V(p) for r in rings for p in r), V())/(n*K)
        for r in rings: self.v.extend(V(p) for p in r)
        uv = uv or (lambda i, j: (j/K*uvscale[0], i/max(1, n-1)*uvscale[1]))
        start = len(self.f)
        def face(ids, uvs):
            self.f.append(ids); self.uv.append(uvs); self.m.append(k); self.s.append(smooth); self.ang.append(math.radians(angle))
        for i in range(n if closed else n-1):
            a, b = base+i*K, base+((i+1) % n)*K
            for j in range(K):
                j2 = (j+1) % K
                face([a+j, a+j2, b+j2, b+j], [uv(i, j), uv(i, j+1), uv(i+1, j+1), uv(i+1, j)])
        if not closed:
            for tip, i, rev in ((tip0, 0, True), (tip1, n-1, False)):
                r = [base+i*K+j for j in range(K)]
                if tip is None:
                    face(r[::-1] if rev else r, [uv(i, j) for j in (range(K-1, -1, -1) if rev else range(K))])
                else:
                    self.v.append(V(tip)); q = len(self.v)-1
                    for j in range(K):
                        ids = [r[(j+1) % K], r[j], q] if rev else [r[j], r[(j+1) % K], q]
                        us = [uv(i, j+1), uv(i, j)] if rev else [uv(i, j), uv(i, j+1)]
                        face(ids, us+[(sum(u[0] for u in us)/2, 0.0 if rev else uv(n-1, 0)[1]+1e-3)])
        # outward orientation: signed volume must be positive
        vol = 0.0
        for ids in self.f[start:]:
            p0 = self.v[ids[0]]-c
            for x in range(1, len(ids)-1): vol += p0.dot((self.v[ids[x]]-c).cross(self.v[ids[x+1]]-c))
        if vol < 0:
            for x in range(start, len(self.f)): self.f[x].reverse(); self.uv[x].reverse()

    def tube(self, pts, r, mat, seg=6, tips=True, closed=False, ry=None, up=(0, 1, 0)):
        """Tube along pts; r is a number or function of 0..1."""
        pts = [V(p) for p in pts]; n = len(pts); up = V(up); rings = []
        for i, p in enumerate(pts):
            t = (pts[(i+1) % n]-pts[i-1]) if closed or 0 < i < n-1 else (pts[1]-pts[0] if i == 0 else pts[-1]-pts[-2])
            t.normalize(); a = up.cross(t)
            a = a.normalized() if a.length > 1e-4 else V((1, 0, 0)); b = t.cross(a)
            q = i/(n-1); rr = r(q) if callable(r) else r; r2 = rr if ry is None else (ry(q) if callable(ry) else ry)
            rings.append([p+a*math.cos(TAU*j/seg)*rr+b*math.sin(TAU*j/seg)*r2 for j in range(seg)])
        self.loft(rings, mat, None if closed or not tips else pts[0], None if closed or not tips else pts[-1], closed=closed, uvscale=(1, n/4), angle=80)

    def lathe(self, prof, mat, seg=20, oval=1.0, smooth=True, axis=None, uvscale=(2, 2)):
        """Revolve (radius, z) pairs about Z; radius 0 at an end closes to a point."""
        M = axis or Matrix(); p = list(prof); t0 = t1 = None
        if p[0][0] == 0: t0 = M @ V((0, 0, p.pop(0)[1]))
        if p[-1][0] == 0: t1 = M @ V((0, 0, p.pop()[1]))
        self.loft([[M @ V((r*math.cos(TAU*j/seg), r*oval*math.sin(TAU*j/seg), z)) for j in range(seg)] for r, z in p],
                  mat, t0, t1, smooth=smooth, uvscale=uvscale)

    def petal(self, M, length, width, mat, elev=0.0, curl=-0.6, cup=0.35, thick=0.035, nu=6, nv=10, twist=0.0, tipcurl=0.0, prof=None):
        """Solid lens-section petal. Local frame of M: +X grows outward, +Z is the inner face, Y is width."""
        prof = prof or [(0, .30), (.14, .56), (.34, .95), (.46, 1), (.62, .76), (.78, .40), (.92, .12), (1, 0)]
        x = z = 0.0; rings = []; cs = []; W = []
        for i in range(nv+1):
            t = i/nv; a = elev+curl*t+tipcurl*max(0, t-.6)**2*6; W.append(curve(prof, t)*width)
            cs.append((x, z, a)); x += math.cos(a)*length/nv; z += math.sin(a)*length/nv
        for i in range(nv):
            cx, cz, a = cs[i]; t = i/nv; w = W[i]; tw = twist*t; ring = []; th = thick*(1-.75*t)*(.55+.45*min(1, t*6))
            def pt(u, side):
                h = cup*w*u*u - .16*w*(1-abs(u))**2 + side*th*(1-u*u)      # cupped edges, folded midrib, lens thickness
                y, h = u*w*math.cos(tw)-h*math.sin(tw), u*w*math.sin(tw)+h*math.cos(tw)
                return M @ V((cx-math.sin(a)*h, y, cz+math.cos(a)*h))
            us = [2*j/nu-1 for j in range(nu+1)]
            ring = [pt(u, 1) for u in us]+[pt(u, -1) for u in us[::-1][1:-1]]
            rings.append(ring)
        cols = [j/nu for j in range(nu+1)]+[1-j/nu for j in range(1, nu)]; cols.append(cols[0])
        self.loft(rings, mat, None, M @ V((cs[-1][0], 0, cs[-1][1])), uv=lambda i, j: (cols[j], .02+.96*i/nv))

    def gem(self, at, r, h, mat, seg=8, axis='Z', oval=1.0):
        R = {'Z': Matrix(), 'Y': Matrix.Rotation(math.pi/2, 4, 'X'), '-Y': Matrix.Rotation(-math.pi/2, 4, 'X')}[axis]
        self.lathe([(0, -h), (r*.62, -h*.62), (r, -h*.08), (r, h*.08), (r*.62, h*.62), (0, h)], mat, seg, oval, False, Matrix.Translation(at) @ R, uvscale=(3, 1.3) if mat == 'Gem' else (2, 2))

    def crescent(self, at, r, phase, depth, mat, seg=14, mirror=1):
        """Solid moon-phase plate in the XZ plane. phase -1..1: how far the inner arc is pushed."""
        out = [(mirror*math.sin(a)*r, math.cos(a)*r) for a in (math.pi*i/seg for i in range(1, seg))]
        rings = []
        for x, z in out:
            xi = x*phase; rings.append([V(at)+V(p) for p in ((x, -depth, z), (x, depth, z), (xi, depth, z), (xi, -depth, z))])
        self.loft(rings, mat, V(at)+V((0, 0, r)), V(at)+V((0, 0, -r)), uv=lambda i, j: (.10, .5), smooth=False)

    def build(self, name, materials, coll):
        me = bpy.data.meshes.new(name); me.from_pydata(self.v, [], self.f)
        for n in self.mats: me.materials.append(materials[n])
        me.polygons.foreach_set('material_index', self.m); me.polygons.foreach_set('use_smooth', self.s)
        lay = me.uv_layers.new(name='UVMap'); i = 0
        for us in self.uv:
            for u in us: lay.data[i].uv = u; i += 1
        me.update(); seen = {}; sharp = [False]*len(me.edges)           # crease angle is chosen per loft
        for p in me.polygons:
            for e in p.edge_keys: seen.setdefault(e, []).append(p.index)
        for e in me.edges:
            q = seen.get(e.key, ())
            if len(q) == 2 and me.polygons[q[0]].normal.dot(me.polygons[q[1]].normal) < math.cos(min(self.ang[q[0]], self.ang[q[1]])): sharp[e.index] = True
        me.attributes.new('sharp_edge', 'BOOLEAN', 'EDGE').data.foreach_set('value', sharp); me.update()
        ob = bpy.data.objects.new(name, me); coll.objects.link(ob); return ob


# ------------------------------------------------------------------ BLADE
WIDTH = [(0, .15), (.05, .19), (.14, .33), (.22, .285), (.33, .185), (.46, .20), (.62, .262), (.75, .205), (.88, .105), (1, 0)]
THICK = [(0, .062), (.3, .058), (.7, .042), (.92, .022), (1, .004)]
GAP = [(0, .040), (.15, .066), (.35, .046), (.67, .050), (.86, .018), (1, .0)]


def bz(t): return BLADE_Z0+BLADE_L*t


def make_blade(mats, coll):
    b = Builder(); rnd = random.Random(7)
    N = 44; ts = [i/N for i in range(N)]
    for s in (-1, 1):                                             # pearl cutting edges: hollow-ground bevel, raised spine
        rings = []
        for t in ts:
            w, h = curve(WIDTH, t), curve(THICK, t); k = max(0, 1-max(0, t-.80)/.155); q = .66*k
            f = [(1, 0), (q+(1-q)*.58, .62), (q+(1-q)*.46, .98), (q+(1-q)*.14, 1.06), (q, .55)]
            pr = [(s*w*x, h*y) for x, y in f]+[(s*w*x, -h*y) for x, y in f[:0:-1]]
            rings.append([V((x, y, bz(t))) for x, y in pr])
        b.loft(rings, 'Pearl', None, V((0, 0, bz(1))), uv=lambda i, j: ((0, .44, .53, .94, 1, 1, .94, .53, .44, 0)[j], i/N*7), angle=5)
    M = 24                                                       # crystal body: hand-cut looking facets, open centre channel
    for s in (-1, 1):
        rings = []
        for i in range(M+1):
            t = .015+.90*i/M; w, h, g = curve(WIDTH, t), curve(THICK, t), curve(GAP, t)
            k = max(0, 1-max(0, t-.80)/.155); xo = max(g+.004, w*(.66*k+.05)); xm = g+(xo-g)*(.5+rnd.uniform(-.2, .2)); a, c = rnd.uniform(.74, 1.12), rnd.uniform(.74, 1.12)
            rings.append([V((s*x, y, bz(t))) for x, y in ((g, h*.30), (xm, h*a), (xo, h*.45), (xo, -h*.45), (xm, -h*c), (g, -h*.30))])
        b.loft(rings, 'VioletCrystal', smooth=False, uv=lambda i, j: ((0, .5, 1, 1, .5, 0, 0)[j], i/M*3))
    rings = []                                                   # luminous channel with slow swelling nodes
    for i in range(49):
        t = .01+.89*i/48; g = curve(GAP, t)*(.46+.20*math.sin(t*TAU*7)); h = curve(THICK, t)*.62
        rings.append([V((x, y, bz(t))) for x, y in ((g, 0), (0, h), (-g, 0), (0, -h))])
    b.loft(rings, 'Energy', V((0, 0, bz(0))), V((0, 0, bz(.93))))
    for y in (-1, 1):
        for s in (-1, 1):                                        # silver rails that line the channel
            b.tube([(s*(curve(GAP, t)+.004), y*curve(THICK, t)*.55, bz(t)) for t in (.01+.885*i/40 for i in range(41))],
                   lambda q: .0115*(1-.55*q), 'Silver', 5)
            pts = []                                             # climbing vine: relief engraving over the crystal
            for i in range(49):
                t = .11+.52*i/48; w, g = curve(WIDTH, t)*.60, curve(GAP, t)+.014
                pts.append((s*(g+(w-g)*(.5-.5*math.cos(t*TAU*6.2))), y*(curve(THICK, t)*1.06+.004), bz(t)))
            b.tube(pts, lambda q: .0088*(1-.6*q), 'Silver', 5)
            for i in range(5, 46, 5):                            # its leaves
                p, d = V(pts[i]), V(pts[i+1])-V(pts[i-1]); d.y = 0; d.normalize()
                for side in (-1, 1):
                    r = (Matrix.Rotation(side*.75, 3, 'Y') @ d); n = V((0, y, 0))
                    F = Matrix((r, n.cross(r), n)).transposed().to_4x4(); F.translation = p
                    b.petal(F, .085-.0008*i, .017, 'Silver', elev=.10, curl=-.25, cup=.1, thick=.006, nu=2, nv=4)
    for n, (t, ph) in enumerate(((.335, (.55, 1)), (.43, (0, 1)), (.53, (-1, 1)), (.63, (0, -1)), (.72, (.55, -1)))):   # moon phases
        r = .062-.004*abs(n-2)
        for y in (-1, 1):
            c = V((0, y*(curve(THICK, t)+.010), bz(t)))
            b.tube([c+V((math.cos(TAU*i/24)*r*1.22, 0, math.sin(TAU*i/24)*r*1.22)) for i in range(24)], .0095, 'Silver', 6, closed=True)
            b.crescent(c+V((0, y*.006, 0)), r*.96, ph[0], .008, 'Pearl', mirror=ph[1])
            b.lathe([(0, -.008), (r*1.15, -.008), (r*1.15, .004), (0, .004)], 'DeepGem', 20, axis=Matrix.Translation(c) @ Matrix.Rotation(math.pi/2, 4, 'X'))
    for y in (-1, 1):                                            # petals that sheathe the root of the blade, in layers
        for z, L, W, tilt, off, e in ((.40, 1.18, .092, .15, .040, .075), (.36, .90, .100, .36, .054, .12), (.30, .62, .092, .66, .070, .19)):
            for s in (-1, 1):
                r = V((s*math.sin(tilt), 0, math.cos(tilt))); n = V((0, y, 0)); F = Matrix((r, n.cross(r), n)).transposed().to_4x4()
                F.translation = V((s*(.075+tilt*.07), y*off, z))
                b.petal(F, L, W, 'FrostCrystal', elev=e, curl=-.10, cup=.22, thick=.022, nv=10, tipcurl=.55)
    for s in (-1, 1):                                            # thorn petals that break the edge silhouette
        for t, L, W, a in ((.115, .50, .085, .62), (.20, .44, .070, .50), (.275, .34, .055, .42)):
            r = V((s*math.sin(a), 0, math.cos(a))); n = V((-s*math.cos(a), 0, math.sin(a))); F = Matrix((r, n.cross(r), n)).transposed().to_4x4()
            F.translation = V((s*(curve(WIDTH, t)-.035), 0, bz(t)))
            b.petal(F, L, W, 'FrostCrystal', elev=-.10, curl=.42, cup=.3, thick=.020, nu=4, nv=9)
    return b.build('Blade', mats, coll)


# ------------------------------------------------------------------ GUARD
def flower(b, c, n, layers, up=V((0, 0, 1))):
    """Layered bloom around c, opening toward n. layers: (count, r0, length, width, elev, curl, offset, phase, mat)."""
    n = V(n).normalized(); X = up.cross(n).normalized(); Y = n.cross(X)
    for cnt, r0, L, W, e, cu, off, ph, mat in layers:
        for i in range(cnt):
            a = TAU*(i+ph)/cnt; alt = 1 if i % 2 == 0 else .90
            r = Y*math.cos(a)+X*math.sin(a); F = Matrix((r, n.cross(r), n)).transposed().to_4x4(); F.translation = V(c)+r*r0+n*off
            b.petal(F, L*alt, W, mat, elev=e, curl=cu, cup=.36, thick=.05*W/.15*.6, nu=6, nv=8, tipcurl=-.35 if e < .6 else .2)


def make_guard(mats, coll):
    b = Builder(); C, R, A = V((0, 0, .98)), .98, math.radians(112); N = 40
    P = lambda a, r=R, y=0: C+V((math.sin(a)*r, y, -math.cos(a)*r))
    for inlay in (0, 1):                                         # the cradle moon: a silver crescent holding the bloom
        rings = []
        for i in range(1, N):
            q = -1+2*i/N; a = q*A; th = (1-abs(q)**2.2); ro, ri, d = .092*th, .070*th, .078*th**.7
            if inlay: rings.append([P(a, R+x*th, y) for x, y in ((.030, -d-.012), (.030, d+.012), (-.018, d+.012), (-.018, -d-.012))])
            else: rings.append([P(a, R+x, y) for x, y in ((ro, 0), (ro*.62, d*.72), (.034*th, d), (-.022*th, d), (-ri, d*.35), (-ri, -d*.35), (-.022*th, -d), (.034*th, -d), (ro*.62, -d*.72))])
        b.loft(rings, 'VioletCrystal' if inlay else 'Silver', P(-A), P(A), uv=(None if inlay else (lambda i, j: (j/9*1.5, i/N*9))), smooth=not inlay)
    for s in (-1, 1):
        for k, (q, L, W) in enumerate(((.27, .34, .066), (.42, .32, .060), (.56, .27, .052), (.69, .21, .042), (.81, .15, .032))):   # silver leaves on the outer arc
            a = s*q*A; r = (P(a)-C).normalized(); t = V((-r.z, 0, r.x))*s; t = t if t.dot(P(s*A)-P(a)) > 0 else -t
            d = (r*.62+t*.78).normalized(); n = V((0, -1, 0)); F = Matrix((d, n.cross(d), n)).transposed().to_4x4(); F.translation = P(a, R+.05*(1-q*q))
            b.petal(F, L, W, 'Silver', elev=0, curl=0, cup=0, thick=.030, nu=4, nv=8)
            b.gem(P(a, R, 0)+V((0, 0, 0)), .028*(1-q*.4), .118*(1-q**2.2)**.7, 'FrostCrystal', 6, 'Y')
        b.gem(P(s*A)+V((0, 0, .075)), .030, .080, 'FrostCrystal', 6)
        for z, L, a0 in ((-.03, .44, 1.95), (-.08, .30, 2.35)):   # quillon leaves sweeping down toward the hand
            r = V((s*math.sin(a0), 0, math.cos(a0))); n = V((0, -1, 0)); F = Matrix((r, n.cross(r), n)).transposed().to_4x4(); F.translation = V((s*.07, 0, z))
            b.petal(F, L, .075, 'Silver', elev=0, curl=0, cup=0, thick=.045, nu=4, nv=8)
    b.lathe([(0, -.17), (.10, -.165), (.135, -.10), (.150, 0), (.135, .12), (.11, .22), (0, .23)], 'Silver', 16, .82)      # hub
    for y in (-1, 1):
        c = (0, y*.085, .10)
        flower(b, c, (0, y, 0), (
            (8, .09, .46, .052, .02, -.10, -.020, .5, 'Silver'),            # sepals between the outer petals
            (8, .06, .50, .118, .22, -.34, .000, 0, 'FrostCrystal'),
            (8, .05, .39, .102, .54, -.50, .026, .5, 'FrostCrystal'),
            (7, .045, .29, .080, .88, -.55, .046, 0, 'Iridescent'),
            (5, .045, .20, .062, 1.20, -.25, .058, .5, 'Iridescent')))
        b.gem((0, y*.20, .10), .066, .080, 'Gem', 8, 'Y')
        ring = [(math.cos(TAU*i/24)*.078, y*.165, .10+math.sin(TAU*i/24)*.078) for i in range(24)]
        b.tube(ring, .012, 'Silver', 6, closed=True)
    return b.build('Guard', mats, coll)


# ------------------------------------------------------------------ GRIP
def make_grip(mats, coll):
    b = Builder(); z0, z1 = -.15, -1.17
    prof = [(0, .092), (.10, .080), (.28, .088), (.50, .098), (.72, .086), (.90, .076), (1, .088)]          # palm swell
    rad = lambda q: curve(prof, q); Z = lambda q: z0+(z1-z0)*q; OV = .80
    b.lathe([(rad(i/24), Z(i/24)) for i in range(25)], 'Silver', 24, OV, uvscale=(2, 5))
    for k in range(4):                                           # two crystal and two silver bands, spiralling
        d = 1 if k < 2 else -1; ph = (k % 2)*math.pi; cr = k < 2; pts = []
        for i in range(73):
            q = .075+.85*i/72; a = ph+d*q*TAU*2.5; r = rad(q)+(.002 if cr else .006); pts.append((math.cos(a)*r, math.sin(a)*r*OV, Z(q)))
        b.tube(pts, .0165 if cr else .0085, 'VioletCrystal' if cr else 'Silver', 6, up=(0, 0, 1))
    for i in range(5):                                           # jewels where the bands cross, front and back
        q = .10+.20*i
        for y in (-1, 1): b.gem((0, y*(rad(q)*OV+.004), Z(q)), .024, .020, 'FrostCrystal', 6, 'Y')
    for q, s in ((.0, 1), (1.0, .95)):                           # ferrules
        z, r = Z(q), rad(q)*s
        b.lathe([(r*.9, z+.055), (r+.022, z+.045), (r+.030, z+.028), (r+.012, z+.016), (r+.012, z-.016), (r+.030, z-.028), (r+.022, z-.045), (r*.9, z-.055)], 'Silver', 24, .84)
        for i in range(14):
            a = TAU*i/14; b.gem((math.cos(a)*(r+.014), math.sin(a)*(r+.014)*.84, z), .012, .013, 'FrostCrystal', 5)
    return b.build('Grip', mats, coll)


# ------------------------------------------------------------------ POMMEL
def make_pommel(mats, coll):
    b = Builder(); c = V((0, 0, -1.27))
    b.lathe([(0, -1.17), (.070, -1.175), (.058, -1.215), (.092, -1.25), (.100, -1.285), (.070, -1.33), (0, -1.335)], 'Silver', 18)
    flower(b, c, (0, 0, -1), (
        (6, .070, .22, .058, -.55, .95, -.015, .5, 'Silver'),
        (6, .060, .33, .098, .42, .30, .000, 0, 'FrostCrystal'),
        (6, .050, .26, .074, .85, .20, .030, .5, 'Iridescent')), up=V((0, 1, 0)))
    b.lathe([(0, -1.31), (.052, -1.345), (.078, -1.405), (.060, -1.47), (0, -1.60)], 'Gem', 8, smooth=False, uvscale=(3, 1.3))
    for i in range(4):                                           # claws that hold the gem
        a = TAU*(i+.5)/4; d = V((math.cos(a), math.sin(a), 0))
        b.tube([V((0, 0, z))+d*r for r, z in ((.060, -1.31), (.080, -1.36), (.088, -1.41), (.070, -1.468), (.052, -1.50))], lambda q: .012*(1-.6*q), 'Silver', 6, up=d.cross(V((0, 0, 1))))
    return b.build('Pommel', mats, coll)


def make_weapon(mats, coll):
    root = bpy.data.objects.new('LUNARIA', None); root.empty_display_size = .3; coll.objects.link(root)
    parts = [f(mats, coll) for f in (make_blade, make_guard, make_grip, make_pommel)]
    for p in parts: p.parent = root
    return root, parts
