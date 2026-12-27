"""cel_rig.py — 뼈대의 치수. 모델(cel_build)과 동작(cel_anim), 게임(nv-dragon.js)이 같은 값을 쓴다. 단위 m, 앞 -Y, 위 +Z.
   s: 가슴을 0 으로 몸을 따라 잰 거리. 앞(머리 쪽)이 + 다."""
import numpy as np
from nv_geo import spline
NN, NS, SEGL, HS = 8, 28, (2.2, 2.8), 1.75; NECK = NN * SEGL[0]; HY = -NECK; TAIL = NS * SEGL[1]
_s = [-TAIL, -74, -66, -54, -40, -26, -12, -3, 3, 9, 14, 17.6, 19]
_w = spline(_s, [.08, .24, .55, .98, 1.42, 1.78, 1.98, 1.95, 1.72, 1.32, 1.05, .92, .80]); _h = spline(_s, [.08, .27, .62, 1.08, 1.56, 1.94, 2.16, 2.12, 1.86, 1.42, 1.12, .94, .78])
def rad(s): return float(_w(s)), float(_h(s))
ORDER = ['s%d' % i for i in range(NS - 1, -1, -1)] + ['n%d' % i for i in range(NN)] + ['head']; CENT = np.array([-(i + .5) * SEGL[1] for i in range(NS - 1, -1, -1)] + [(i + .5) * SEGL[0] for i in range(NN)] + [NECK + 1.6])
def spine_w(s):
    f = float(np.interp(s, CENT, np.arange(len(CENT)))); i = int(f); f -= i; f = f * f * (3 - 2 * f); w = {ORDER[i]: 1 - f}
    if f > .004: w[ORDER[i + 1]] = f
    return w
RINGS = [16.3, 13.2, 9.8, 6.2, 2.4, -2.0, -7.0]; NSEC = 6
def clump(s, a): r = int(np.argmin([abs(s - x) for x in RINGS])); k = int(round((a % 6.2832) / 6.2832 * NSEC)) % NSEC; return ['m%d%da' % (r, k), 'm%d%db' % (r, k)]
CROWN = [(['c%d%s' % (i, x) for x in 'abc'], (np.sin(a) * .85, HY + .3, .25 + np.cos(a) * .75), (np.sin(a) * .55, 1, .10 + np.cos(a) * .36)) for i, a in enumerate((-1.45, -.7, 0, .7, 1.45))]
TAILF = [(['f%d%s' % (i, x) for x in 'ab'], (0, TAIL - .4, 0), (dx, 1, dz)) for i, (dx, dz) in enumerate(((0, .75), (.65, -.25), (-.65, -.25)))]
STREAM = [(['w%s%d' % (n, i) for i in range(k)], o, d, L, W) for n, k, o, d, L, W in (
    ('L', 4, (.34, HY - 5.9, .02), (.75, .75, -.10), 8.5, .24), ('R', 4, (-.34, HY - 5.9, .02), (-.75, .75, -.10), 8.5, .24),
    ('A', 5, (.55, HY + 2.0, .85), (.16, 1, .28), 17, .42), ('B', 5, (-.55, HY + 2.0, .85), (-.16, 1, .28), 17, .42), ('C', 5, (1.55, -5, .9), (.24, 1, .14), 15, .40), ('D', 5, (-1.55, -5, .9), (-.24, 1, .14), 15, .40))]
def _limb(p, s, y, k): return [(['%s%d%s' % (p, i, s) for i in range(3)], tuple(np.array(q) * [1 if s == 'L' else -1, 1, 1] * [1, 1, 1] + [0, y, 0] for q in ((1.45 * k, 0, -.75 * k), (3.05 * k, 1.5, -1.9 * k), (2.75 * k, -.7, -4.0 * k), (2.75 * k, -1.35, -4.7 * k))), -y)]
LIMBS = _limb('a', 'L', -1.0, 1) + _limb('a', 'R', -1.0, 1) + _limb('h', 'L', 31, .85) + _limb('h', 'R', 31, .85)

def bones():
    """[(이름, 머리, 꼬리, 부모)]"""
    B = [('root', (0, 0, 0), (0, 0, 1.5), None)]; y = lambda s: np.array([0, -s, 0.])
    for i in range(NN): B.append(('n%d' % i, y(i * SEGL[0]), y((i + 1) * SEGL[0]), 'root' if i == 0 else 'n%d' % (i - 1)))
    from cel_head import HINGE, EYE
    h = lambda p: np.array(p) * HS + [0, HY, 0]; B += [('head', y(NECK), y(NECK + 2), 'n%d' % (NN - 1)), ('jaw', h(HINGE), h(HINGE + [0, -1.6, -.05]), 'head'), ('eye_L', h(EYE), h(EYE) + [.5, 0, 0], 'head'), ('eye_R', h(EYE * [-1, 1, 1]), h(EYE * [-1, 1, 1]) - [.5, 0, 0], 'head')]
    for i in range(NS): B.append(('s%d' % i, y(-i * SEGL[1]), y(-(i + 1) * SEGL[1]), 'root' if i == 0 else 's%d' % (i - 1)))
    def host(s): return max(spine_w(s).items(), key=lambda x: x[1])[0]
    def run(names, o, d, L, par):
        o, d = np.array(o, float), np.array(d, float) / np.linalg.norm(d)
        for i, n in enumerate(names): B.append((n, o + d * L * i / len(names), o + d * L * (i + 1) / len(names), par if i == 0 else names[i - 1]))
    for r, s in enumerate(RINGS):
        for k in range(NSEC): a = k / NSEC * 6.2832; o = np.array([np.sin(a), 0, np.cos(a)]); w, hh = rad(s); L = [3.2, 4.0, 4.6, 4.9, 4.6, 4.0, 3.0][r]; run(['m%d%d%s' % (r, k, x) for x in 'ab'], np.array([o[0] * w, -s + .2, o[2] * hh]), np.array([0, .85, 0]) + o * .5, L, host(s))
    for nm, o, d in CROWN: run(nm, o, d, 7, 'head')
    for nm, o, d in TAILF: run(nm, o, d, 5, 's%d' % (NS - 1))
    for nm, o, d, L, W in STREAM: run(nm, o, d, L, 'head' if o[1] < HY + 1 else host(-o[1]))
    for nm, p, s in LIMBS: B += [(nm[0], p[0], p[1], host(s)), (nm[1], p[1], p[2], nm[0]), (nm[2], p[2], p[3], nm[1])]
    return B
def build_rig(bpy, SC):
    ar = bpy.data.objects.new('Rig', bpy.data.armatures.new('Rig')); SC.collection.objects.link(ar); bpy.context.view_layer.objects.active = ar; bpy.ops.object.mode_set(mode='EDIT'); eb = ar.data.edit_bones
    for n, a, b, p in bones(): e = eb.new(n); e.head, e.tail = a, b; e.parent = eb[p] if p else None; e.roll = 0
    bpy.ops.object.mode_set(mode='OBJECT')
    for name, pre, col in (('몸통', ('root', 'n', 's', 'head', 'jaw', 'eye'), 'THEME09'), ('갈기', ('m',), 'THEME04'), ('정수리 깃 · 띠 · 꼬리 부채', ('c', 'w', 'f'), 'THEME03'), ('발', ('a', 'h'), 'THEME01')):
        c = ar.data.collections.new(name)
        for b in ar.data.bones:
            if b.name.startswith(pre) and not (b.name in ('head',) and pre[0] == 'a'): c.assign(b); b.color.palette = col
    return ar
