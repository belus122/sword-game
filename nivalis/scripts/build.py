"""build.py — NIVALIS 모델 전체를 만들어 GLB 로 내보낸다.
   blender -b --python nivalis/scripts/build.py -- [fast]      fast: 머리를 거칠게 만들고 굽기를 건너뛴다 (모양 확인용)"""
import sys, os, math, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); sys.path.insert(0, HERE)
import bpy, numpy as np
from mathutils import Vector
import nv_head as HD
from nv_geo import *
FAST = 'fast' in sys.argv; T0 = time.time(); rng = np.random.default_rng(7)
def log(*a): print('NV', round(time.time() - T0, 1), *a, flush=True)
bpy.ops.wm.read_factory_settings(use_empty=True); SC = bpy.context.scene
MATS = {}
def mat(n):
    if n not in MATS: MATS[n] = bpy.data.materials.new(n); MATS[n].use_nodes = True
    return MATS[n]
def norm(v): return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)

class Part:
    """정점 · 면 · 뼈 가중치 · 부가 값을 모아 하나의 메시로 만든다"""
    def __init__(s, name, material, smooth): s.name, s.m, s.smooth, s.V, s.F, s.W, s.C, s.S, s.UV = name, material, smooth, [], [], [], [], [], []
    def add(s, V, F, W, uv=None, center=None, seed=0.0):
        n = len(s.V); V = np.asarray(V, float); s.V += list(V); s.F += [tuple(int(i) + n for i in f) for f in F]; s.W += W if isinstance(W, list) else [W] * len(V)
        s.UV += list(uv) if uv is not None else [(0, 0)] * len(V); c = V.mean(0) if center is None else center; s.C += [c] * len(V); s.S += [seed] * len(V) if np.isscalar(seed) else list(seed)
    def build(s, extra=True):
        ob = mesh(s.name, s.V, s.F, True); me = ob.data; me.materials.append(mat(s.m)); groups = {}
        for i, w in enumerate(s.W):
            for b, x in w.items(): groups.setdefault(b, {}).setdefault(round(x, 3), []).append(i)
        for b, g in groups.items():
            vg = ob.vertex_groups.new(name=b)
            for x, ids in g.items(): vg.add(ids, x, 'REPLACE')
        uv = me.uv_layers.new(name='UVMap'); li = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', li); uv.data.foreach_set('uv', np.array(s.UV, float)[li].ravel())
        if extra:                                           # 비늘이 떨어질 때 쓸 중심과 난수. glTF 좌표(x, z, -y)로 적는다
            c = np.array(s.C); a = me.attributes.new('_CENTER', 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', np.stack([c[:, 0], c[:, 2], -c[:, 1]], 1).ravel())
            a = me.attributes.new('_SEED', 'FLOAT', 'POINT'); a.data.foreach_set('value', np.array(s.S, float))
        return ob

# ---------------------------------------------------------------- 목과 몸통의 중심선
CP = np.array([(0, .22, -.02), (0, .95, -.03), (0, 1.85, -.55), (0, 2.28, -1.75), (0, 1.95, -3.15), (0, 1.30, -4.45), (0, 1.02, -5.65), (0, 1.55, -7.0), (0, 3.1, -8.0), (0, 5.4, -8.0), (0, 7.8, -7.7), (0, 9.6, -7.9), (0, 12.0, -8.7), (0, 15.0, -9.9), (0, 18.5, -10.7), (0, 22.5, -10.9), (0, 26.5, -10.6)], float)      # 머리 · 목 · 가슴 · 등 · 골반 · 꼬리
_t = np.linspace(0, 1, 1800); _c = spline(np.linspace(0, 1, len(CP)), CP)(_t); _l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(_c, axis=0), axis=1))]; LEN = _l[-1]
def center(l): return np.stack([np.interp(l, _l, _c[:, i]) for i in range(3)], -1)
RL = [0, .7, 1.7, 3.0, 4.4, 5.7, 6.7, 8.0, 9.6, 11.5, 13.2, 15.0, 17.6, 20.8, 24.4, 28.4, LEN]
RW = spline(RL, [.52, .46, .45, .51, .68, 1.05, 1.34, 1.55, 1.62, 1.50, 1.44, 1.20, .86, .60, .40, .24, .05]); RD = spline(RL, [.50, .46, .47, .55, .76, 1.12, 1.30, 1.42, 1.50, 1.36, 1.32, 1.10, .80, .56, .38, .22, .05])       # 좌우 · 앞뒤 반지름
def frame(l):
    T = norm(center(np.minimum(l + .02, LEN)) - center(np.maximum(l - .02, 0))); X = np.zeros_like(T); X[..., 0] = 1; return T, X, np.cross(T, X)          # 진행 · 오른쪽 · 배쪽
def skinpt(l, a, k=1.0):                                    # a: 배쪽이 0, 등쪽이 π
    T, X, B = frame(l); w, d = RW(l), RD(l); keel = 1 + .10 * np.exp(-((np.abs(a) / .5)**2)) * np.clip((l - 4.1) / 2, 0, 1)
    return center(l) + (X * (np.sin(a) * w)[..., None] + B * (np.cos(a) * d * keel)[..., None]) * k
NB = 8; CHEST = 6.3; PELVIS, TAIL, NT = 11.0, 14.6, 8                                         # 목뼈 8개: n0(가슴) … n7(머리 밑)
JL = np.linspace(CHEST, .0, NB + 1)
def neckw(l):
    s = (CHEST - l) / CHEST * NB - .5
    if l > PELVIS:                                          # 골반 → 꼬리뼈 8개
        t = (l - TAIL) / (LEN - TAIL) * NT - .5
        if t <= -1: x = min(1, (l - PELVIS) / 2); return {'root': 1 - x, 'hip': x}
        if t < 0: return {'hip': float(-t), 't0': 1 + float(t)}
        i = min(NT - 1, int(t)); f = float(t - i); return {'t%d' % i: 1.0} if i == NT - 1 else {'t%d' % i: 1 - f, 't%d' % (i + 1): f}
    if s < 0: x = min(1, float(-s) * CHEST / NB / 1.4); x = x * x * (3 - 2 * x); return {'root': x, 'n0': 1 - x}
    i = int(s); f = s - i
    if i >= NB - 1: return {'n%d' % (NB - 1): 1 - min(1, f * 2) * .5, 'head': min(1, f * 2) * .5}
    return {'n%d' % i: 1 - f, 'n%d' % (i + 1): f}

skin = Part('Skin', 'Skin', True); plate = Part('Plates', 'Plate', False); crystal = Part('Crystals', 'Crystal', False); memb = Part('Membrane', 'Membrane', True); bone = Part('WingBones', 'Bone', True)
def grid(nu, nv, wrap): return [(i * nv + j, i * nv + (j + 1) % nv, (i + 1) * nv + (j + 1) % nv, (i + 1) * nv + j) for i in range(nu - 1) for j in range(nv if wrap else nv - 1)]
NL = 132; L = np.linspace(0, LEN, NL); A = np.linspace(-math.pi, math.pi, 29)
V = np.concatenate([skinpt(np.full(29, l), A) for l in L]); skin.add(V, [f[::-1] for f in grid(NL, 29, False)], [w for l in L for w in [neckw(l)] * 29], uv=[(a / 6.283 + .5, l / 4) for l in L for a in A])

def shield(base, lie, side, up, ln, wd, th, curl=0.0):      # 가운데 능선이 솟은 방패 모양 비늘. lie: 눕는 방향
    p = lambda a, b, c: base + lie * a * ln + side * b * wd + up * c * th
    return np.array([p(-.25, -.62, -.6), p(-.25, .62, -.6), p(.38, -.78, .35), p(.38, .78, .35), p(1.0 + curl, 0, .75), p(-.25, 0, .15), p(.42, 0, 1.25)]), [(5, 0, 2, 6), (1, 5, 6, 3), (2, 4, 6), (4, 3, 6)]
def add_shield(part, *a, w, seed=None, **k):
    V, F = shield(*a, **k); e = np.cross(V[2] - V[0], V[6] - V[0]); F = F if e @ a[3] > 0 else [f[::-1] for f in F]
    part.add(V, F, w, uv=[(0, 0), (0, 0), (.6, 0), (.6, 0), (1, 0), (.15, 1), (.75, 1)], seed=float(rng.random()) if seed is None else seed)      # uv.x: 뿌리 0 → 끝 1, uv.y: 능선
l, row = .10, 0
while l < LEN - .5:
    r = float(RW(l)); st = (.105 + .105 * r) * (1 if l < 8 else min(1.75, 1 + (l - 8) * .4)); T, X, B = frame(np.array(l)); half = .62                 # half: 배쪽 넓은 비늘의 반각
    a = np.linspace(-half, half, 9); p0, p1 = skinpt(np.full(9, l - st * .5), a, 1.03), skinpt(np.full(9, l + st * .85), a, 1.085); p1[4] += T * st * .22; inn = skinpt(np.full(9, l + st * .7), a, 1.0)
    F = [(j, j + 1, j + 10, j + 9) for j in range(8)] + [(j + 9, j + 10, j + 19, j + 18) for j in range(8)]; plate.add(np.concatenate([p0, p1, inn]), [f[::-1] for f in F], neckw(l), uv=[(0, 0)] * 9 + [(1, .5)] * 9 + [(.5, 0)] * 9, seed=float(rng.random()))
    span = 2 * math.pi - 2 * half; cnt = max(9 if l < 15 else 6, int(span * r / (st * .98))); jit = .5 * (row % 2)
    for j in range(cnt + 1 - row % 2):
        an = half + .02 + (j + jit) / cnt * (span - .04); l2 = l + rng.normal(0, .02) * st; pt = skinpt(np.array([l2]), np.array([an]))[0]; c = center(np.array(l2)); up = norm(pt - c); up = norm(up - T * (up @ T)); sd = np.cross(T, up)
        dor = math.exp(-((an - math.pi) / .55)**2); k = 1 + .35 * dor + rng.normal(0, .07); add_shield(plate, pt + up * .012, norm(T + up * (.16 + .15 * dor)), sd, up, st * 1.45 * k, st * .74 * k, st * (.20 + .14 * dor), w=neckw(l))
    l += st; row += 1
log('목', row, '줄, 비늘', len(set(plate.S)))

def shard(part, a, b, r, w, n=6, bend=None, seed=None, tw=0.0, seg=5, flat=.8, prof=None):     # 각진 얼음 뿔. bend: 가운데를 밀어 휘게 한다
    a, b = np.array(a, float), np.array(b, float); bend = np.zeros(3) if bend is None else np.array(bend, float); V = []; ref = np.array([0, 0, 1.0]) if abs(norm(b - a)[2]) < .8 else np.array([0, 1.0, 0]); off = rng.uniform(.82, 1.15, n)
    for i in range(seg):
        t = 0 if i == 0 else .10 + (i - 1) / (seg - 2) * .83; c = a + (b - a) * t + bend * 4 * t * (1 - t); d = norm(b - a + bend * 4 * (1 - 2 * t)); s = norm(np.cross(d, ref)); u = np.cross(s, d); rr = r * (prof(t) if prof else (1 - t)**.8 * (1 + .12 * (i % 2)) * (.55 if i == 0 else 1))
        for j in range(n): an = j / n * 2 * math.pi + tw * t; V.append(c + (s * math.cos(an) * flat + u * math.sin(an)) * rr * off[j])
    V.append(b); F = [f for f in grid(seg, n, True)] + [((seg - 1) * n + j, (seg - 1) * n + (j + 1) % n, seg * n) for j in range(n)]; F = [f[::-1] for f in F]
    V = np.array(V); q = F[0]; nn = np.cross(V[q[1]] - V[q[0]], V[q[2]] - V[q[0]]); F = F if nn @ (V[list(q)].mean(0) - a) > 0 else [f[::-1] for f in F]
    part.add(V, F, w, uv=[(i // n / (seg - 1), 0) for i in range(seg * n)] + [(1, 0)], center=a, seed=float(rng.random()) if seed is None else seed)
S = HD.SQUASH
def hs(p): return (p[0], p[1] * S, p[2])                    # 머리 설계 좌표 → 실제 좌표
# 왕관 뿔 7개: 가운데 하나와 좌우 세 쌍. seed 에 순번을 적어 페이즈마다 바깥부터 부러지게 한다
HW_ = {'head': 1.0}
shard(crystal, hs((0, -.45, .46)), (0, .55, 2.05), .17, HW_, bend=(0, .16, .10), seed=10)
for s in (-1, 1):
    shard(crystal, hs((s * .26, -.42, .44)), (s * .62, .95, 2.25), .20, HW_, bend=(s * .10, .10, .16), seed=11)
    shard(crystal, hs((s * .46, -.40, .42)), (s * 1.28, 1.35, 1.80), .19, HW_, bend=(s * .18, .05, .16), seed=12)
    shard(crystal, hs((s * .62, -.62, .50)), (s * 1.75, 1.45, 1.02), .15, HW_, bend=(s * .20, .0, .10), seed=13)
    shard(crystal, hs((s * .64, -.66, -.06)), (s * 1.50, .95, -.02), .12, HW_, bend=(s * .10, 0, .05))             # 광대 · 턱의 가시
    shard(crystal, hs((s * .66, -.30, -.30)), (s * 1.22, .92, -.42), .10, HW_, bend=(s * .08, 0, 0)); shard(crystal, hs((s * .60, -.35, -.58)), (s * .98, .72, -.88), .085, {'jaw': 1.0}, bend=(s * .06, 0, -.03))
    for i, (y, z) in enumerate([(-1.15, .56), (-.85, .63)]): shard(crystal, hs((s * (.56 + i * .08), y, z - .06)), (s * (.68 + i * .1), y * S + .42, z + .22 + i * .05), .055, HW_, n=5, seg=3)
shard(crystal, hs((0, -3.18, .0)), (0, -2.42, .34), .062, HW_, n=5, seg=4, bend=(0, -.03, 0)); shard(crystal, hs((0, -2.9, -.64)), (0, -2.05, -.98), .06, {'jaw': 1.0}, n=5, seg=3)
l = .30                                                     # 목덜미를 따라 선 등지느러미 수정
while l < LEN - 1:
    r = float(RW(l)); T, X, B = frame(np.array(l)); p = skinpt(np.array([l]), np.array([math.pi]))[0]; h = .52 + .50 * r + .16 * math.sin(l * 2.6); shard(crystal, p + B * .06, p - B * h * .80 + T * h * .72, .075 + .06 * r, neckw(l), bend=-B * h * .10, flat=.45)
    for s in ((-1, 1) if l < 16 else ()): q = skinpt(np.array([l + .15]), np.array([math.pi - s * .42]))[0]; o = norm(q - center(np.array(l + .15))); shard(crystal, q - o * .04, q + o * h * .34 + T * h * .42, .045 + .035 * r, neckw(l), n=5, seg=3)
    l += (.30 + .16 * r) * (1 if l < 9 else 1.5)
e = center(np.array(LEN - .6)); T, X, B = frame(np.array(LEN - .6))      # 꼬리 끝의 수정 칼날
for a, h in ((-1.0, 1.1), (-.5, 1.8), (0, 2.6), (.5, 1.8), (1.0, 1.1)): shard(crystal, e, e + (T * math.cos(a) - B * math.sin(a)) * h, .16, neckw(LEN), n=5, seg=4, flat=.5)
for s in (-1, 1):                                           # 가슴 옆으로 뻗은 갈비 수정
    for i in range(5): l = 5.0 + i * .42; q = skinpt(np.array([l]), np.array([s * (.95 + .07 * i)]))[0]; o = norm(q - center(np.array(l))); T, X, B = frame(np.array(l)); shard(crystal, q - o * .05, q + o * (.42 + .06 * i) + T * .55 + B * .10, .10, neckw(l), n=5, seg=4, bend=o * .05)

# ---------------------------------------------------------------- 가슴의 육각 심장
hl = 5.85; T, X, B = frame(np.array(hl)); hc = skinpt(np.array([hl]), np.array([0.0]))[0]; heart = Part('Heart', 'Heart', False)
ring = lambda r, z: [hc + (X * math.sin(k * math.pi / 3) + T * math.cos(k * math.pi / 3)) * r + B * z for k in range(6)]
V = ring(.42, .02) + ring(.36, .20) + ring(.17, .30) + [hc + B * .31]; F = [(i * 6 + k, i * 6 + (k + 1) % 6, i * 6 + 6 + (k + 1) % 6, i * 6 + 6 + k) for i in range(2) for k in range(6)] + [(12 + k, 12 + (k + 1) % 6, 18) for k in range(6)]
nn = np.cross(V[1] - V[0], V[7] - V[0]); heart.add(V, F if nn @ (V[0] - hc) > 0 else [f[::-1] for f in F], neckw(hl))
for k in range(12):                                         # 심장을 감싼 수정 받침
    an = k * math.pi / 6; d = X * math.sin(an) + T * math.cos(an); shard(crystal, hc + d * .44 - B * .05, hc + d * (.86 if k % 2 == 0 else .68) + B * .20, .085, neckw(hl), n=5, seg=3)

# ---------------------------------------------------------------- 날개
def tube(part, pts, rs, ws, n=8, seg=14):
    t = np.linspace(0, 1, len(pts)); u = np.linspace(0, 1, seg); C = spline(t, np.array(pts, float))(u); R = spline(t, np.array(rs, float))(u); V = []; W = []
    for i in range(seg):
        d = norm(C[min(i + 1, seg - 1)] - C[max(i - 1, 0)]); a = norm(np.cross(d, [0, 1, 0.01])); b = np.cross(d, a); V += [C[i] + (a * math.cos(k / n * 6.283) * 1.15 + b * math.sin(k / n * 6.283) * .85) * R[i] for k in range(n)]; W += [ws(u[i])] * n
    F = grid(seg, n, True); q = F[0]; nn = np.cross(V[q[1]] - V[q[0]], V[q[2]] - V[q[0]]); part.add(V, F if nn @ (V[q[0]] - C[0]) > 0 else [f[::-1] for f in F], W); return C, R
JOINTS = {}
for s, sd in ((-1, 'R'), (1, 'L')):
    M = lambda p: np.array([p[0] * s, p[1], p[2]], float); K = lambda p: M((p[0], p[1] + .25, p[2] - .55))
    sh, el, wr = K((.85, 1.75, -3.95)), K((3.1, 3.0, -1.75)), K((5.7, 2.35, 1.55)); tips = [K((12.6, 3.0, 3.9)), K((13.4, 3.9, -.3)), K((11.4, 4.4, -4.1)), K((7.9, 4.3, -6.5))]; mids = [K((9.2, 2.3, 3.75)), K((9.9, 3.0, 1.5)), K((9.0, 3.3, -.9)), K((7.1, 3.4, -2.6))]; hip = K((1.0, 3.4, -6.7))
    b = lambda n: n + '_' + sd; JOINTS[sd] = (sh, el, wr, mids, tips)
    tube(bone, [sh - M((.5, 0, .2)), (sh + el) / 2 + M((0, .15, .1)), el], [.46, .34, .24], lambda t: {b('arm'): 1.0} if t > .12 else {'root': .5, b('arm'): .5}); tube(bone, [el, (el + wr) / 2 + M((.1, -.12, 0)), wr], [.25, .20, .17], lambda t: {b('fore'): 1.0} if t > .08 else {b('arm'): .5, b('fore'): .5}, seg=12)
    fing = []
    for i in range(4): C, R = tube(bone, [wr, mids[i], tips[i]], [.15 - .012 * i, .085, .018], lambda t, i=i: {b('f%d' % i): 1.0}, n=6, seg=16); fing.append(C)
    for i in range(4): shard(crystal, fing[i][13], tips[i] + norm(tips[i] - mids[i]) * .55, .07, {b('f%d' % i): 1.0}, n=5, seg=3)
    shard(crystal, wr, wr + M((.35, -.75, 1.35)), .15, {b('fore'): 1.0}, bend=M((.15, -.05, 0))); shard(crystal, wr, wr + M((-.35, -.35, .85)), .10, {b('fore'): 1.0})             # 손목의 갈고리
    for (p, q, w, n) in ((sh, el, 'arm', 6), (el, wr, 'fore', 7)):          # 팔 위의 비늘과 앞날의 가시
        d = norm(q - p); up = norm(np.cross(d, [0, 1, 0]) * s); up = up if up[2] > 0 else -up; fr = np.cross(d, up); fr = fr if fr[1] < 0 else -fr; ln = np.linalg.norm(q - p)
        for i in range(n * 3):
            t = (i + .5) / (n * 3); r = (.40 - .16 * t) if w == 'arm' else (.25 - .06 * t); c = p + (q - p) * t
            for a in (-1.2, -.55, .1, .75, 1.4): o = norm(up * math.cos(a + (i % 2) * .3) + fr * math.sin(a + (i % 2) * .3)); add_shield(plate, c + o * r * .86, norm(d + o * .2), np.cross(d, o), o, ln / n / 3 * 1.9, r * .42, .05, w={b(w): 1.0})
        for i in range(n): t = (i + .6) / n; c = p + (q - p) * t; shard(crystal, c + up * .1, c + up * (.62 - .2 * t) + d * .42, .075, {b(w): 1.0}, n=5, seg=3)
    # 피막: 손가락 사이를 잇는 면. 끝선은 안으로 파이고 가운데는 뒤로 부푼다
    def panel(CA, CB, wa, wb, scal, nu=15, nv=9, k=0):
        ia = np.linspace(0, 1, len(CA)); ib = np.linspace(0, 1, len(CB)); V, W, U = [], [], []
        for i in range(nu):
            for j in range(nv):
                v = j / (nv - 1); u = i / (nu - 1) * (1 - scal * math.sin(math.pi * v)**.8); pa = np.array([np.interp(u, ia, CA[:, c]) for c in range(3)]); pb = np.array([np.interp(u, ib, CB[:, c]) for c in range(3)]); p = pa * (1 - v) + pb * v
                p[1] += .38 * math.sin(math.pi * v) * math.sin(math.pi * min(1, u * .8 + .05)); V.append(p); w = {}
                for q, x in ((wa(u), 1 - v), (wb(u), v)):
                    for n_, y in q.items(): w[n_] = w.get(n_, 0) + x * y
                W.append({a: c for a, c in w.items() if c > .004}); U.append((v + k, i / (nu - 1)))
        memb.add(V, grid(nu, nv, False), W, uv=U)
    for i in range(3): panel(fing[i], fing[i + 1], lambda u, i=i: {b('f%d' % i): 1.0}, lambda u, i=i: {b('f%d' % (i + 1)): 1.0}, [.20, .20, .22][i], k=i)
    arm = np.concatenate([np.linspace(wr, el, 8), np.linspace(el, sh, 8)[1:]]); inner = np.linspace(tips[3], hip, 15)                # 넷째 손가락 · 팔 · 옆구리 사이의 넓은 면
    nu, nv = 13, 15; V, W, U = [], [], []
    for j in range(nv):
        v = j / (nv - 1); top = arm[j]; bot = tips[3] * (1 - v) + hip * v + np.array([0, 0, 1.25 * math.sin(math.pi * v)]); wt = {b('fore'): 1.0} if j < 7 else {b('arm'): 1.0}
        for i in range(nu):
            u = i / (nu - 1); p = top * (1 - u) + bot * u
            if j == 0: p = np.array([np.interp(u, np.linspace(0, 1, 16), fing[3][:, c]) for c in range(3)])
            p = p + np.array([0, .45 * math.sin(math.pi * v) * math.sin(math.pi * u), 0]); w = {}
            low = {b('f3'): (1 - v)**1.0, 'root': v}
            for q, x in ((wt if j else {b('f3'): 1.0}, 1 - u), (low if j else {b('f3'): 1.0}, u)):
                for n_, y in q.items(): w[n_] = w.get(n_, 0) + x * y
            V.append(p); W.append({a: c for a, c in w.items() if c > .004}); U.append((v * 2 + 3, u))
    memb.add(V, grid(nv, nu, False), W, uv=U)
# 다리 넷: 어깨(골반) → 팔꿈치(무릎) → 발목 → 발. 뼈는 leg · shin · foot / thigh · calf · paw
GROUND = -11.7; LEGS = {}
def legw(names):
    def f(t):
        x = t * 3; i = min(2, int(x)); k = x - i; near = .22; w = {names[i]: 1.0}
        if k > 1 - near and i < 2: y = (k - 1 + near) / near * .5; w = {names[i]: 1 - y, names[i + 1]: y}
        elif k < near and i > 0: y = (near - k) / near * .5; w = {names[i]: 1 - y, names[i - 1]: y}
        return w
    return f
for s, sd in ((-1, 'R'), (1, 'L')):
    for names, pts, rs in ((('leg', 'shin', 'foot'), ((1.0, 2.0, -7.3), (1.95, 3.35, -8.9), (2.0, 2.0, -10.6), (2.0, 1.45, -11.35)), (.95, .60, .33, .30)), (('thigh', 'calf', 'paw'), ((1.0, 8.5, -7.9), (2.15, 6.85, -9.1), (2.15, 9.2, -10.45), (2.15, 8.55, -11.35)), (1.15, .80, .36, .32))):
        names = [n + '_' + sd for n in names]; pts = [np.array(p) * [s, 1, 1] for p in pts]; LEGS[sd + names[0][0]] = (names, pts); wf = legw(names); C, R = tube(bone, pts, rs, wf, n=10, seg=19); toe = {names[2]: 1.0}
        for i in range(1, 18):
            d = norm(C[i + 1] - C[i - 1]); o0 = norm(np.cross(d, [s, 0, 0.01])); cnt = 9 if R[i] > .45 else 7
            for k in range(cnt): a = (k + .5 * (i % 2)) / cnt * 6.283; o = o0 * math.cos(a) + np.cross(d, o0) * math.sin(a); add_shield(plate, C[i] + o * R[i] * .96, norm(d + o * .2), np.cross(d, o), o, .20 + .34 * R[i], R[i] * .46, .07, w=wf(i / 18))
        for k in range(4):                                  # 발가락과 발톱
            a = (k - 1.5) * .48; f = pts[3]; d = np.array([math.sin(a), -math.cos(a), 0]); m = f + d * .55 + [0, 0, .05]; e = f + d * 1.0 + [0, 0, -.18]; tube(bone, [f, m, e], [.24, .19, .15], lambda t: toe, n=7, seg=6); shard(crystal, e - d * .10, e + d * .62 + [0, 0, -.18], .14, toe, n=5, bend=(0, 0, .10))
        shard(crystal, pts[1], pts[1] + norm(pts[1] - (pts[0] + pts[2]) / 2) * 1.1, .20, {names[0]: .5, names[1]: .5}, n=5, seg=4)      # 팔꿈치 · 무릎의 가시
log('날개')

# ---------------------------------------------------------------- 눈 · 이빨
eye = Part('Eyes', 'Eye', True); tooth = Part('Teeth', 'Tooth', True)
for s in (-1, 1):
    c = np.array(hs(HD.EYE)) - [.02, 0, 0]; c[0] *= s; V, U = [], []
    for i in range(13):
        for j in range(20): th, ph = i / 12 * math.pi, j / 20 * 6.2832; d = np.array([math.cos(th) * s, math.sin(th) * math.cos(ph), math.sin(th) * math.sin(ph)]); V.append(c + d * HD.EYE_R); U.append((d[1] * .5 + .5, d[2] * .5 + .5))
    F = grid(13, 20, True); eye.add(V, F if s < 0 else [f[::-1] for f in F], HW_, uv=U)
    for i in range(9):                                      # 윗니 · 아랫니
        t = i / 8; y = -3.16 + t * 1.75; x = float(spline([-3.2, -2.9, -2.4, -1.9, -1.4], [.15, .265, .30, .345, .43])(y)); big = 1.9 if i in (1, 2) else 1.25 if i == 5 else 1; ln = (.13 - .05 * t) * big * rng.uniform(.85, 1.1); z = float(spline([-3.3, -2.6, -2.0, -1.4], [-.335, -.29, -.26, -.30])(y)); shard(tooth, hs((s * x, y, z + .03)), (s * (x + .01), y * S + .035, z - ln), .040 * big**.5, HW_, n=6, seg=4, flat=1, seed=0)
        if i % 2 == 0 and i: continue
        y2 = y + .07; x = float(spline([-3.2, -2.9, -2.4, -1.9, -1.4], [.09, .20, .245, .30, .39])(y2)); ln = (.11 - .04 * t) * (1.7 if i in (1,) else 1); shard(tooth, hs((s * x, y2, -.41)), (s * (x + .015), y2 * S + .03, -.36 + ln), .036, {'jaw': 1.0}, n=6, seg=4, flat=1, seed=0)

# ---------------------------------------------------------------- 머리: 고해상도 조형 → 저해상도 + 노멀 · 음영 굽기
def carve(name, f, lo, hi, faces, w):
    V, F = surface_nets(f, lo, hi, .026 if FAST else .0115); V[:, 1] *= S; N = normals(V, F); size = HD.size_of(V / [1, S, 1]); hi_ob = None
    if not FAST:
        fl = HD.flow_of(V); fl -= N * (fl * N).sum(1, keepdims=True); R, ID = scale_relief(V, size, norm(fl), 3); y = V[:, 1] / S; keep = np.clip((np.linalg.norm((np.abs(V) * [1, 0, 1] + V * [0, 1, 0] - np.array(hs(HD.EYE))) * [.6, 1, 1.2], axis=1) - .20) / .08, 0, 1); inside = np.clip((np.abs(N[:, 2]) * 0 + 1), 0, 1)
        HV = V + N * ((R - .55) * size * .16 * keep * inside)[:, None]; hi_ob = mesh(name + '_hi', HV, F); c = hi_ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); rnd = np.random.default_rng(5).random(ID.max() + 1)[ID]; c.data.foreach_set('color', np.stack([np.clip(R, 0, 1), rnd, np.zeros_like(R), np.ones_like(R)], 1).astype(np.float32).ravel()); log(name, 'hi', len(F), '비늘', ID.max() + 1)
    lo_ob = mesh(name, V, F); m = lo_ob.modifiers.new('d', 'DECIMATE'); m.ratio = faces / (2 * len(F)); bpy.context.view_layer.objects.active = lo_ob; lo_ob.select_set(True); bpy.ops.object.modifier_apply(modifier='d'); lo_ob.select_set(False); lo_ob.data.materials.append(mat('Head'))
    me = lo_ob.data
    if name == 'Skull':                                     # 두개골 뒤쪽은 목과 함께 움직인다
        a, b_ = lo_ob.vertex_groups.new(name='head'), lo_ob.vertex_groups.new(name='n7')
        for v in me.vertices: x = min(1, max(0, (v.co.y - .12) / .34)) * .5; a.add([v.index], 1 - x, 'REPLACE'); x and b_.add([v.index], x, 'REPLACE')
    else: lo_ob.vertex_groups.new(name=w).add(range(len(me.vertices)), 1, 'REPLACE')
    me.shade_smooth(); return lo_ob, hi_ob
sk, skh = carve('Skull', HD.skull, (-1.2, -3.7, -1.1), (1.2, .6, 1.1), 11000, 'head'); jw, jwh = carve('Jaw', HD.jaw, (-1, -3.5, -1.1), (1, .0, 0), 5000, 'jaw'); log('머리')
for o in bpy.data.objects: o.select_set(o in (sk, jw))
bpy.context.view_layer.objects.active = sk; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=.006, area_weight=.3); bpy.ops.object.mode_set(mode='OBJECT')
TEX = os.path.join(ROOT, 'textures'); os.makedirs(TEX, exist_ok=True); SZ = 2048
if not FAST:
    SC.render.engine = 'CYCLES'; SC.cycles.samples = 24
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
        for d in pr.devices: d.use = True
        SC.cycles.device = 'GPU'
    except Exception as e: log('GPU 없음', e)
    hm = bpy.data.materials.new('hi'); hm.use_nodes = True; nt = hm.node_tree; at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'Col'; em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(at.outputs['Color'], em.inputs['Color']); nt.links.new(em.outputs[0], next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL').inputs[0]); skh.data.materials.append(hm); jwh.data.materials.append(hm)
    imgs = {}; m = mat('Head'); node = m.node_tree.nodes.new('ShaderNodeTexImage'); m.node_tree.nodes.active = node
    for kind in ('NORMAL', 'AO', 'EMIT'):
        im = imgs[kind] = bpy.data.images.new('nv_' + kind, SZ, SZ, float_buffer=False); im.colorspace_settings.name = 'Non-Color'; node.image = im
        for lo_ob, hi_ob in ((sk, skh), (jw, jwh)):
            for o in bpy.data.objects: o.select_set(o in (lo_ob, hi_ob)); o.hide_render = o not in (lo_ob, hi_ob)
            bpy.context.view_layer.objects.active = lo_ob; bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=.045, max_ray_distance=.10, margin=10, use_clear=lo_ob is sk)
        log('굽기', kind)
    g = lambda k: np.array(imgs[k].pixels[:], np.float32).reshape(SZ, SZ, 4)
    ao, em_ = g('AO'), g('EMIT'); pack = np.ones((SZ, SZ, 4), np.float32); pack[..., 0] = ao[..., 0]; pack[..., 1] = em_[..., 0]; pack[..., 2] = em_[..., 1]                # R 음영 · G 비늘 높이 · B 비늘별 난수
    for n_, a in (('head_normal', g('NORMAL')), ('head_mask', pack)):
        im = bpy.data.images.new(n_, SZ, SZ); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(a.ravel()); im.filepath_raw = os.path.join(TEX, n_ + '.png'); im.file_format = 'PNG'; im.save()
    m.node_tree.nodes.remove(node)
    for o in (skh, jwh): bpy.data.objects.remove(o)

# ---------------------------------------------------------------- 뼈대
obs = [sk, jw] + [p.build(p in (plate, crystal)) for p in (skin, plate, crystal, heart, memb, bone, eye, tooth)]
ar = bpy.data.objects.new('Rig', bpy.data.armatures.new('Rig')); SC.collection.objects.link(ar); bpy.context.view_layer.objects.active = ar; bpy.ops.object.mode_set(mode='EDIT'); eb = ar.data.edit_bones
def add_bone(n, a, b, parent): e = eb.new(n); e.head, e.tail = Vector(a), Vector(b); e.parent = eb[parent] if parent else None; e.roll = 0
jp = [center(np.array(x)) for x in JL]; add_bone('root', jp[0] + [0, 1, -1.2], jp[0], None)
for i in range(NB): add_bone('n%d' % i, jp[i], jp[i + 1], 'root' if i == 0 else 'n%d' % (i - 1))
add_bone('head', jp[-1], jp[-1] + [0, -1, 0], 'n7'); h = hs(HD.HINGE); add_bone('jaw', h, (0, h[1] - 1.4, h[2] - .05), 'head')
tl = [center(np.array(x)) for x in np.linspace(TAIL, LEN, NT + 1)]; add_bone('hip', center(np.array(PELVIS + 1)), tl[0], 'root')
for i in range(NT): add_bone('t%d' % i, tl[i], tl[i + 1], 'hip' if i == 0 else 't%d' % (i - 1))
for k, (names, pts) in LEGS.items():
    for i in range(3): add_bone(names[i], pts[i], pts[i + 1], ('root' if k[1] == 'l' else 'hip') if i == 0 else names[i - 1])
for sd, (sh, el, wr, mids, tips) in JOINTS.items():
    add_bone('arm_' + sd, sh, el, 'root'); add_bone('fore_' + sd, el, wr, 'arm_' + sd)
    for i in range(4): add_bone('f%d_%s' % (i, sd), wr, mids[i], 'fore_' + sd)
bpy.ops.object.mode_set(mode='OBJECT')
tri = 0
for o in obs: o.parent = ar; md = o.modifiers.new('Armature', 'ARMATURE'); md.object = ar; o.hide_render = False; tri += sum(len(p.vertices) - 2 for p in o.data.polygons)
log('삼각형', tri, {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in obs})
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'NIVALIS_fast.blend' if FAST else 'NIVALIS.blend'))
if not FAST:
    bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'NIVALIS.glb'), export_format='GLB', export_attributes=True, export_skins=True, export_animations=False, export_yup=True, export_texcoords=True, export_normals=True, export_materials='EXPORT', export_image_format='NONE'); log('GLB', os.path.getsize(os.path.join(ROOT, 'NIVALIS.glb')))
