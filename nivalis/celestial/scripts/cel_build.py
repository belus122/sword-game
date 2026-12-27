"""cel_build.py — NIVALIS 천상의 얼음 용(뱀형)을 만든다: 형상 3단계(LOD) · 텍스처 · 뼈대 · 동작 → .blend 와 .glb
   blender -b --python nivalis/celestial/scripts/cel_build.py -- [fast] [noanim] [nobake]      fast: 머리를 거칠게, 굽기 없이 (모양 확인용)   nobake: 머리가 그대로일 때 이미 구운 텍스처를 쓴다"""
import sys, os, math, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); sys.path[:0] = [HERE, os.path.join(os.path.dirname(ROOT), 'scripts')]
import bpy, numpy as np
from mathutils import Vector
import cel_head as HD, cel_rig as RG
from cel_head import lin, ss
from nv_geo import *
FAST = 'fast' in sys.argv; BAKE = not FAST and 'nobake' not in sys.argv; T0 = time.time(); TEX = os.path.join(ROOT, 'textures')
def log(*a): print('CEL', round(time.time() - T0, 1), *a, flush=True)
bpy.ops.wm.read_factory_settings(use_empty=True); SC = bpy.context.scene; MATS = {}
def mat(n):
    if n not in MATS: MATS[n] = bpy.data.materials.new(n); MATS[n].use_nodes = True
    return MATS[n]
def norm(v): v = np.asarray(v, float); return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)
SEGL, NN, NS, HS, HY = RG.SEGL, RG.NN, RG.NS, RG.HS, RG.HY
def hs(p): return np.asarray(p, float) * HS + np.array([0, HY, 0])
rad, spine_w = RG.rad, RG.spine_w

class Part:
    """정점 · 면 · 뼈 가중치 · 색 · UV 두 벌(둘째: 난수, 몸을 따라간 위치) · 늘어난 모양을 모아 하나의 메시로 만든다"""
    def __init__(s, name, material, smooth): s.name, s.m, s.smooth, s.V, s.F, s.W, s.C, s.U, s.S, s.X = name, material, smooth, [], [], [], [], [], [], []
    def add(s, V, F, W, col, uv=None, seed=0.0, along=0.0, ext=None):
        n = len(s.V); V = np.asarray(V, float); k = len(V); s.V += list(V); s.F += [tuple(int(i) + n for i in f) for f in F]; s.W += W if isinstance(W, list) else [W] * k; col = np.asarray(col, float)
        s.C += list(col if col.ndim == 2 else np.repeat(col[None], k, 0)); s.U += list(uv) if uv is not None else [(0, 0)] * k; s.S += [(seed, along)] * k; s.X += list(V if ext is None else ext)
    def build(s):
        ob = mesh(s.name, s.V, s.F, s.smooth); me = ob.data; me.materials.append(mat(s.m)); groups = {}
        for i, w in enumerate(s.W):
            for b, x in w.items():
                if x > .004: groups.setdefault(b, {}).setdefault(round(x, 3), []).append(i)
        for b, g in groups.items():
            vg = ob.vertex_groups.new(name=b)
            for x, ids in g.items(): vg.add(ids, x, 'REPLACE')
        li = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', li)
        for n, a in (('UVMap', s.U), ('Seed', s.S)): uv = me.uv_layers.new(name=n); a = np.array(a, float); a[:, 1] = 1 - a[:, 1]; uv.data.foreach_set('uv', a[li].ravel())      # glTF 는 v 를 뒤집는다
        c = me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER'); a = np.c_[np.clip(np.array(s.C), 0, 1), np.ones(len(s.C))]; c.data.foreach_set('color', a[li].astype(np.float32).ravel())
        if s.m == 'Crystal':
            ob.shape_key_add(name='Basis'); k = ob.shape_key_add(name='Extend'); k.data.foreach_set('co', np.array(s.X, float).ravel())
        return ob
def grid(nu, nv): return [(i * nv + j, i * nv + j + 1, (i + 1) * nv + j + 1, (i + 1) * nv + j) for i in range(nu - 1) for j in range(nv - 1)]
def path_frames(P, up): T = norm(np.gradient(P, axis=0)); X = norm(np.cross(T, up)); return T, X, np.cross(X, T)
def curve(p, d, up, L, bend, n, side=0.0):
    """p 에서 d 로 뻗어 up 쪽(음수면 반대쪽)으로 휘는 곡선"""
    d, up = norm(d), norm(np.asarray(up) - np.dot(up, norm(d)) * norm(d)); x = np.cross(d, up); t = np.linspace(0, 1, n)[:, None]; return p + d * t * L + up * (bend * L * t**2) + x * (side * L * t**2)
def chain_w(names, base, t, start=.12):
    """길이 비율 t 의 가중치: 뿌리는 몸, 그다음부터 사슬 뼈를 차례로"""
    if t <= start: return dict(base)
    k = (t - start) / (1 - start) * len(names); i = min(int(k), len(names) - 1); f = k - i; w = {}
    if i == 0: f = min(1, f * 1.6); w = {b: x * (1 - f) for b, x in base.items()}; w[names[0]] = w.get(names[0], 0) + f; return w
    f = min(1, f * 1.6 + .2); return {names[i - 1]: 1 - f, names[i]: f}

def leaf(part, p, d, up, L, W, bend, names, base, cols, seed, along, seg, side=0.0, fold=.22, thick=0.0, jag=0.0, rg=None):
    """깃털 잎: 가운데 잎맥이 솟은 길고 뾰족한 잎. thick 이면 아래 면까지 닫아 두께를 준다"""
    P = curve(np.asarray(p, float), d, up, L, bend, seg + 2, side); T, X, U = path_frames(P, norm(up)); t = np.linspace(0, 1, seg + 2); w = W * (t**.55) * (1 - t)**.62 * 1.55; w[0] = W * .28
    if jag: w = w * (1 + jag * rg.uniform(-1, 1, len(w)))
    w[-1] = 0; V, uv, c, ws = [], [], [], []; c0, c1, c2 = cols
    for i in range(seg + 2):
        k = t[i]; m = P[i] + U[i] * w[i] * fold; q = c0 * (1 - k * 2) + c1 * k * 2 if k < .5 else c1 * (2 - k * 2) + c2 * (k * 2 - 1); wt = chain_w(names, base, k)
        for j, (o, s) in enumerate(((-1, 0), (0, 1), (1, 0))): V.append(m if s else P[i] + X[i] * w[i] * o); uv.append(((o + 1) / 2, k)); c.append(q); ws.append(wt)
    F = grid(seg + 2, 3)[:-2]; n = 3 * (seg + 1); F += [(n - 3, n - 2, n + 1), (n - 2, n - 1, n + 1)]; V = np.array(V)
    if thick:
        lo = V.copy(); lo[1::3] -= U * (w * fold + thick * np.sin(np.pi * np.clip(t, .05, 1)))[:, None]; k = len(V); V = np.r_[V, lo]; F = F + [tuple(i + k for i in f[::-1]) for f in F]; uv *= 2; c = c + [q * .62 for q in c]; ws = ws + ws
    part.add(V, F, ws, np.array(c), uv, seed, along)
def shard(part, P, R, w, cols, seed, n=5, along=0.0, ext=1.0, up=(0, 0, 1), jag=0.0, rg=None, flat=1.0, uvk=1.0):
    """각진 얼음 결정: 곡선 P 를 따라 n각 단면, 끝은 뾰족하다"""
    P = np.asarray(P, float); R = np.asarray(R, float); T, X, U = path_frames(P, norm(up)); m = len(P); V, c, uv, ws = [], [], [], []; ang = np.arange(n) / n * 6.283 + seed * 6; j = 1 + jag * (rg.uniform(-1, 1, (m, n)) if jag else 0) * np.ones((m, n))
    for i in range(m - 1):
        k = i / (m - 1); q = cols[0] * (1 - k) + cols[1] * k
        for a in range(n): V.append(P[i] + (X[i] * np.cos(ang[a]) + U[i] * np.sin(ang[a]) * flat) * R[i] * j[i, a]); c.append(q); uv.append((a / n, k * uvk)); ws.append(w[i] if isinstance(w, list) else w)
    V.append(P[-1]); c.append(cols[1]); uv.append((.5, uvk)); ws.append(w[-1] if isinstance(w, list) else w)
    F = [(i * n + a, i * n + (a + 1) % n, (i + 1) * n + (a + 1) % n, (i + 1) * n + a) for i in range(m - 2) for a in range(n)] + [((m - 2) * n + a, (m - 2) * n + (a + 1) % n, len(V) - 1) for a in range(n)]
    V = np.array(V); F = [f[::-1] for f in F]; part.add(V, F, ws, np.array(c), uv, seed, along, P[0] + (V - P[0]) * ext if ext != 1 else None)
def tube(part, P, R, w, col, n, uvs=1.0, flat=1.0, along=0.0):
    P = np.asarray(P, float); T, X, U = path_frames(P, np.array([0, .3, 1.])); R = np.asarray(R, float); l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; A = np.linspace(0, 6.2832, n + 1); V = [P[i] + (X[i] * np.sin(a) + U[i] * np.cos(a) * flat) * R[i] for i in range(len(P)) for a in A]
    part.add(V, grid(len(P), n + 1), [w[i] for i in range(len(P)) for _ in A], np.repeat(np.asarray(col, float), n + 1, 0) if np.ndim(col) == 2 else col, [(a / 6.2832, l[i] / (6.2832 * max(R.mean(), .01)) * uvs) for i in range(len(P)) for a in A], .5, along)

SAGE, PALE, MINT, TURQ, CYAN, ICE = map(lin, ('a9c49a', 'cfe0bd', '86d3b0', '35c3c0', '6ff0ee', 'c4f6ff')); LIL, VIO, BLUE, DEEP = map(lin, ('a7abe4', '6d62b8', '86b7dc', '25406a'))
def body_pt(s, a, k=1.0): rw, rh = rad(np.ravel(s)[0]); return np.stack([np.sin(a) * rw * k, -np.asarray(s, float) * np.ones_like(a), np.cos(a) * rh * k * (1 + .06 * np.exp(-(((a + np.pi) % (2 * np.pi) - np.pi) / .35)**2))], -1)

def parts(lod):
    """LOD 0 데스크톱 · 1 태블릿 · 2 먼 거리. 같은 난수로 만들어 단계가 달라도 같은 자리에 같은 깃털이 있다"""
    N = lambda *a: a[lod]; P = {n: Part('%s_L%d' % (n, lod), m, sm) for n, m, sm in (('Body', 'Body', True), ('Belly', 'Belly', True), ('Leaf', 'Leaf', True), ('Plume', 'Plume', True), ('Crystal', 'Crystal', False), ('Eye', 'Eye', True))}; rg = np.random.default_rng(11); keep = N(1, .68, .36); grow = N(1, 1.18, 1.55)
    # ---- 몸통: 비늘 텍스처가 늘어나지 않도록 v 를 둘레로 나눠 적분한다
    B = P['Body']; S = np.r_[np.linspace(18.1, -30, N(66, 36, 20)), np.linspace(-30, -RG.TAIL, N(66, 34, 18))[1:]]; K = N(22, 14, 9); A = np.linspace(-np.pi, np.pi, K + 1); rr = np.array([rad(s)[0] for s in S]); vv = np.r_[0, np.cumsum(-np.diff(S) / (6.283 * (rr[1:] + rr[:-1]) / 2))]
    for_col = []
    for s in S:
        up = np.clip(np.cos(A) * .5 + .5, 0, 1); t = np.clip((s + 5) / -70, 0, 1); top = SAGE * (1 - t) + (BLUE * .8 + MINT * .35) * t; low = LIL * (1 - .35 * t) + VIO * .35 * t; k = ss(.22, .62, up)[:, None]; for_col.append(low * (1 - k) + top * k)
    B.add(np.concatenate([body_pt(np.full(K + 1, s), A) for s in S]), grid(len(S), K + 1), [w for s in S for w in [spine_w(s)] * (K + 1)], np.concatenate(for_col), [(j / K, v) for v in vv for j in range(K + 1)])
    B.S = [(.5, np.clip((18 - s) / 100, 0, 1)) for s in S for _ in range(K + 1)]
    # ---- 배: 넓은 판이 뱀처럼 겹친다
    E = P['Belly']; s = 16.5; i = 0
    while s > -70:
        r = rad(s)[0]; st = N(.42, .62, 1.2) * r + .12; m = N(9, 7, 5); a = np.linspace(-1.02, 1.02, m) + np.pi; a = np.clip(a, 0, 6.3); u = np.linspace(0, 1, m); f0, f1, f2 = body_pt(np.full(m, s + st * .35), a, 1.005), body_pt(np.full(m, s - st), a, 1.0 + .085 * N(1, 1, .6)), body_pt(np.full(m, s - st * .93), a, .97); c = LIL * (.80 + .2 * ((i * 7919) % 10) / 10) * (1 - .25 * np.clip(-s / 70, 0, 1)); q = np.r_[np.repeat((c * .50)[None], m, 0), np.repeat((c * 1.1)[None], m, 0), np.repeat((VIO * .5)[None], m, 0)]
        E.add(np.r_[f0, f1, f2], grid(3, m), [spine_w(s + st * .35)] * m + [spine_w(s - st)] * m + [spine_w(s - st * .93)] * m, q, [(x, y) for y in (0, .85, 1) for x in u], ((i * 37) % 100) / 100, np.clip((18 - s) / 100, 0, 1)); s -= st; i += 1
    # ---- 갈기: 겹겹의 수정 잎. 목에서 가슴까지 크고, 옆구리를 따라 비늘만 하게 잦아든다
    Lf, Pl = P['Leaf'], P['Plume']; Lw = spline([-36, -26, -15, -8, 0, 7, 13, 18], [.8, 1.15, 1.9, 3.1, 4.5, 5.0, 4.2, 2.6]); s = 18.7; row = 0
    while s > -36:
        big = s > -13; n = int(round(np.interp(s, [-36, -14, -4, 18], [5, 8, 13, 11]))); step = np.interp(s, [-36, -14, 0, 18], [1.55, 1.05, .92, .80])
        for j in range(n):
            j1, j2, j3, sd, pr = rg.uniform(-1, 1), rg.uniform(-1, 1), rg.random(), rg.random(), rg.random(); a = (j + .5 * (row % 2) + j1 * .22) / n * 6.2832; low = np.cos(a) < -.72
            if not big: a = ((j + .5 * (row % 2)) / n * 2 - 1) * 1.75 + j1 * .12; low = False
            if pr > keep: continue
            s_ = s + j2 * .3; o = np.array([np.sin(a), 0, np.cos(a)]); ln = float(Lw(s_)) * (.72 + .55 * j3) * (1.12 if abs(np.sin(a)) > .6 else 1) * (.85 if low else 1); tilt = (.47 + .20 * j3 + .10 * j1) if big else .16; d = np.array([0, np.cos(tilt), 0]) + o * np.sin(tilt); p = body_pt(s_, np.array(a), .96); fin = big and j3 > .87
            names = RG.clump(s_, a) if s_ > -14 else []; k = (sd * .6 + .4 * (.5 + .5 * np.cos(a))); c0, c1, c2 = SAGE * .62 * (1 - .25 * k) + TURQ * .05, SAGE * (1 - k) + PALE * k * 1.05, PALE * .65 + MINT * .40
            if fin: leaf(Pl, p, d, o, ln * 1.35, ln * .19 * grow, -.10 + .10 * j1, names, spine_w(s_), (TURQ * .7, TURQ * .5 + MINT * .6, CYAN), sd, np.clip((18 - s) / 100, 0, 1), N(6, 4, 2), side=j2 * .10, fold=.35, thick=.07, jag=.22, rg=rg)
            else:
                rg.random(9); base = spine_w(s_); w = ln * (.265 if big else .33) * (.9 + .3 * sd) * grow
                if names: leaf(Lf, p, d, o, ln, w, -.16 + .10 * j1, names, base, (c0, c1, c2), sd, np.clip((18 - s) / 100, 0, 1), N(5, 3, 2), side=j2 * .07, thick=N(.05, 0, 0) if j3 > .45 else 0)
                else: leaf(Lf, p, d, o, ln, w, -.08, ['s%d' % min(NS - 1, int(max(0, -s_ - ln * .6) / SEGL[1]))], base, (c0, c1, c2 * .8 + TURQ * .2), sd, np.clip((18 - s) / 100, 0, 1), N(3, 2, 2))
        s -= step; row += 1
    # ---- 정수리에서 뒤로 흐르는 긴 수정 깃 · 꼬리 부채 · 빛의 띠 · 수염
    for c, (nm, org, dr) in enumerate(RG.CROWN):
        for j in range(5):
            j1, j2, j3, sd = rg.uniform(-1, 1), rg.uniform(-1, 1), rg.random(), rg.random(); o = np.array(org) + np.array([j1 * .35, j * .25 - .3, j2 * .25]); d = norm(np.array(dr) + np.array([j1 * .16, 0, j2 * .16])); L = (4.6 + 4.6 * j3) * (1.15 if c == 2 else 1)
            if j >= N(5, 4, 2): rg.random(12); continue
            leaf(Pl, o, d, (0, 0, 1), L, (.62 + .40 * sd) * grow, .06 + .12 * j2, nm, {'head': 1.0}, (DEEP * .5 + TURQ * .5, TURQ, CYAN * .7 + ICE * .3), sd, .02, N(9, 6, 3), side=j1 * .10, fold=.38, thick=.22, jag=.42, rg=rg)
    for c, (nm, org, dr) in enumerate(RG.TAILF):
        for j in range(4):
            j1, j2, j3, sd = rg.uniform(-1, 1), rg.uniform(-1, 1), rg.random(), rg.random(); leaf(Pl if j % 2 else Lf, np.array(org) + [j1 * .1, -j * 1.1, 0], norm(np.array(dr) + [j1 * .25, 0, j2 * .25]), (0, 0, 1), 3.2 + 3.4 * j3, .42 * grow, .05 * j1, nm, {'s%d' % (NS - 1): 1.0}, (SAGE * .6, MINT, CYAN), sd, .97, N(6, 4, 2), fold=.35, thick=.08, jag=.15, rg=rg)
    for nm, org, dr, L, W in RG.STREAM:
        leaf(Pl, org, dr, (0, 0, 1), L, W * grow**.5, 0, nm, {'head': 1.0} if org[1] < HY + 1 else spine_w(-org[1]), (TURQ * .8, CYAN * .8, ICE), .5, .05, N(20, 12, 6), fold=.12)
    # ---- 결정: 가지 뿔, 등줄기, 턱수염, 발톱, 심장
    C = P['Crystal']; hw = {'head': 1.0}; sg = N(7, 5, 3); nn = N(6, 5, 4)
    for sx in (-1, 1):
        m = np.array([sx, 1, 1]); q = lambda pts, k: spline(np.linspace(0, 1, len(pts)), np.array([hs(np.array(x) * m) for x in pts]))(np.linspace(0, 1, k)); H = [(.36, -.72, .55), (.52, -.25, .98), (.70, .35, 1.42), (.78, 1.05, 1.72), (.66, 1.75, 2.10)]
        shard(C, q(H, sg + 2), np.linspace(.36, .06, sg + 2)**.9, hw, (DEEP * .4 + TURQ * .6, ICE), .31, nn, ext=1.22, flat=.8)
        for a_, b_, c_ in (((.60, .05, 1.20), (.95, .30, 1.62), (1.12, .72, 2.02)), ((.75, .75, 1.60), (.72, .98, 2.02), (.60, 1.35, 2.46)), ((.45, -.45, .80), (.40, -.42, 1.12), (.34, -.20, 1.45))): shard(C, q((a_, b_, c_), N(4, 3, 2) + 1), np.linspace(.20, .04, N(4, 3, 2) + 1), hw, (TURQ * .7, ICE), .57, nn - 1, ext=1.35)
        for y, z, L in ((-.62, -.62, 1.0), (-.95, -.66, .8), (-1.35, -.62, .55)): shard(C, q(((.44, y, z), (.56, y + L * .45, z - L * .20), (.60, y + L, z - L * .22)), N(4, 3, 2) + 1), np.linspace(.16, .03, N(4, 3, 2) + 1), {'jaw': 1.0}, (TURQ * .6, CYAN), .73, 4, ext=1.2)
        for y, z, x, L in ((-.30, .28, .60, 1.25), (-.12, -.02, .66, 1.5), (-.05, -.34, .62, 1.3)): shard(C, q(((x, y, z), (x + .28, y + L * .5, z + .10), (x + .36, y + L, z + .16)), N(5, 4, 2) + 1), np.array([.16, .20, .15, .10, .06, .02])[:N(5, 4, 2) + 1], hw, (TURQ * .7, ICE), .41, 4, ext=1.25, flat=.35)
        for k in range(N(16, 12, 8)):                           # 눈을 두른 보라 비늘
            a = k / N(16, 12, 8) * 6.283 + .2; e = HD.EYE; o = np.array([.10 + .02 * np.cos(a * 2), np.cos(a) * .30, np.sin(a) * .225 + .10 * np.cos(a)]); x0 = e + o; d = np.array([.055 - .13 * max(0, -np.cos(a)) * .4, np.cos(a) * .23 + .07, np.sin(a) * .17]); shard(C, [hs(x0 * m), hs((x0 + d * .55 + [.03, 0, 0]) * m), hs((x0 + d) * m)], [.115, .085, 0], hw, (VIO * .45, LIL * .7), .9, 4, flat=.6)
    s = 11.0; i = 0
    while s > -74:
        r = rad(s)[0]
        for j in range(N(4, 3, 2)):
            j1, j2, j3 = rg.uniform(-1, 1), rg.uniform(-1, 1), rg.random(); L = (1.25 + .5 * j3) * (r * .55 + .42) * (1 if j == 0 else .62); a0 = j1 * .22 + (0 if j == 0 else (.24 if j % 2 else -.24)); p = body_pt(s - j * .32 * r + .3 * j2, np.array(a0), .90); d = norm(np.array([np.sin(a0) * 1.6, .85 + .3 * j3, 1.0])); shard(C, [p, p + d * L * .5, p + d * L * .78, p + d * L], [.27 * r * .8 + .06, .24 * r * .8 + .05, .13 * r * .8 + .03, 0], spine_w(s), (TURQ * .45 + DEEP * .3, CYAN * .8 + ICE * .2), rg.random(), nn - 1, np.clip((18 - s) / 100, 0, 1), 1.75)
        s -= 1.5 + r * .72; i += 1
    p = body_pt(2.2, np.array(np.pi), 1.0); shard(C, [p + [0, 0, .5], p + [0, 0, -.1], p + [0, 0, -.55], p + [0, 0, -.95]], [.5, .92, .55, 0], spine_w(2.2), (CYAN, ICE), .995, 6, .155, 1.15, up=(0, 1, 0))
    for sx in (-1, 1):                                          # 이빨
        for y in np.arange(-3.45, -1.25, N(.20, .28, .6)):
            f = 1.7 if abs(y + 3.25) < .12 or abs(y + 2.45) < .12 else 1; x = float(spline([-3.6, -3.4, -3.0, -2.5, -2.0, -1.2], [.11, .17, .215, .25, .30, .44])(y)); z = float(spline([-3.6, -3.4, -3.0, -2.5, -2.0, -1.2], [-.44, -.40, -.33, -.30, -.27, -.31])(y)); shard(C, [hs((sx * x, y, z + .02)), hs((sx * x * .98, y + .02, z - .09 * f)), hs((sx * x * .95, y + .06, z - .17 * f))], [.055 * f**.5, .038 * f**.5, 0], hw, (PALE, ICE), .985, 4)
            if y > -3.2: shard(C, [hs((sx * x * .84, y + .1, -.40)), hs((sx * x * .83, y + .11, -.31)), hs((sx * x * .80, y + .13, -.25))], [.045, .03, 0], {'jaw': 1.0}, (PALE, ICE), .985, 4)
    T = [hs(p) for p in ((0, -.7, -.42), (0, -1.5, -.43), (0, -2.3, -.40), (0, -2.9, -.40))]; tube(B, T, [.32, .30, .22, .05], [{'jaw': 1.0}] * 4, lin('8a4a92') * .8, N(8, 6, 4), flat=.4)
    # ---- 앞발과 뒷발: 가늘고 길며 결정 발톱이 달렸다
    for nm, pts, sb in RG.LIMBS:
        sh, el, wr, tip = map(np.array, pts); sx = np.sign(sh[0]); k = .85 if nm[0][0] == 'h' else 1; b = spine_w(sb); Q = np.array([sh * [.4, 1, .6], sh, sh * .5 + el * .5 + [sx * .15, 0, 0], el, el * .55 + wr * .45, wr, wr * .5 + tip * .5]); wt = [b, {nm[0]: .6, **{x: y * .4 for x, y in b.items()}}, {nm[0]: 1.}, {nm[0]: .5, nm[1]: .5}, {nm[1]: 1.}, {nm[1]: .5, nm[2]: .5}, {nm[2]: 1.}]
        cc = np.array([SAGE, SAGE, SAGE, SAGE * .8 + BLUE * .2, BLUE, LIL, LIL]); u = np.linspace(0, 1, 7); Q2 = spline(u, Q); n = N(13, 9, 7); uu = np.linspace(0, 1, n); near = [int(round(x * 6)) for x in uu]; tube(B, Q2(uu), spline(u, np.array([1.15, .95, .66, .50, .40, .33, .30]) * k)(uu), [wt[i] for i in near], np.stack([np.interp(uu, u, cc[:, i]) for i in range(3)], 1), N(12, 8, 6))
        f = norm(tip - wr)
        for g, (yaw, L) in enumerate(((-.62, 1.0), (0, 1.2), (.62, 1.0), (3.1, .75))):
            z = np.array([0, 0, 1.]); h = norm(np.array([0, -1, 0]) * np.cos(yaw) + np.array([sx, 0, 0]) * np.sin(yaw) - z * .35); p0 = tip * .7 + wr * .3; p1 = p0 + h * .75 * L * k; p2 = p1 + (h * .55 - z * .22) * L * k; p3 = p2 + (h * .55 - z * .75) * L * k; w = {nm[2]: 1.0}; tube(B, [p0, p1, p2], [.24 * k, .17 * k, .13 * k], [w] * 3, LIL, N(7, 5, 4)); shard(C, [p2 - h * .1, p2 * .5 + p3 * .5 + h * .12, p3], [.17 * k, .11 * k, 0], w, (TURQ * .8, ICE), .98, 5)
        for g in range(N(5, 4, 2)): a_ = rg.uniform(-1, 1); leaf(Lf, el + np.array([0, .1, .1]) + (sh - el) * g * .14, norm(np.array([sx * (.35 + .2 * a_), 1, .25 + .2 * a_])), (0, 0, 1), 1.9 + .5 * a_, .36 * grow, -.08, [nm[1]], {nm[0]: 1.0}, (SAGE * .6, PALE, MINT), rg.random(), .2, N(4, 3, 2), fold=.3)
    # ---- 눈
    for sx, nm in ((-1, 'eye_R'), (1, 'eye_L')):
        nu, nv = N(13, 9, 6), N(20, 14, 8); e = HD.EYE * [sx, 1, 1]; out = norm(np.array([sx, -.30, .12])); X = norm(np.cross(np.array([0, 0, 1.]), out)); U = np.cross(out, X); V, uv = [], []
        for i in range(nu):
            f = i / (nu - 1) * 1.9
            for j in range(nv + 1): a = j / nv * 6.2832; V.append(hs(e + (out * np.cos(f) + (X * np.cos(a) + U * np.sin(a)) * np.sin(f)) * HD.EYE_R)); uv.append((.5 + np.cos(a) * f / 1.9 * .5, .5 + np.sin(a) * f / 1.9 * .5))
        P['Eye'].add(V, [f[::-1] for f in grid(nu, nv + 1)], {nm: 1.0}, (1, 1, 1), uv)
    return P

# ---------------------------------------------------------------- 텍스처
def save(n, a, size=None):
    h, w = a.shape[:2]; im = bpy.data.images.new(n, w, h, alpha=True); im.colorspace_settings.name = 'sRGB' if n.endswith(('color', 'glow')) else 'Non-Color'; b = np.ones((h, w, 4), np.float32); b[..., :a.shape[2]] = a; im.pixels.foreach_set(b[::-1].ravel()); im.filepath_raw = os.path.join(TEX, n + '.png'); im.file_format = 'PNG'; im.save(); im.source = 'FILE'; return im
def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * c**(1 / 2.4) - .055)
def nrm_of(H, k, wrap=True):
    dx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) * k; dy = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) * k; n = np.stack([-dx, dy, np.ones_like(H)], -1); return norm(n) * .5 + .5      # 행은 아래로 갈수록 v 가 커진다(glTF)
def textures():
    n = 1024; nx, ny = 16, 16; g = np.random.default_rng(3); y, x = np.mgrid[0:n, 0:n] / n; H = np.zeros((n, n)); ID = np.zeros((n, n)); G = np.zeros((n, n)); rnd = g.random((ny, nx)); best = np.full((n, n), -1e9)
    for dr in range(-2, 2):                                     # 한 줄이 다음 줄을 덮는 잎 모양 비늘. 앞줄(작은 v)이 뒤로 겹친다
        r = np.floor(y * ny) + dr; off = (r % 2) * .5; cx = np.floor(x * nx - off); u = (x * nx - off - cx - .5) * 2; v = y * ny - r; half = np.clip(1.10 * np.clip(1 - (v / 1.95), 0, 1)**.62, 1e-4, 1.02); e = np.abs(u) / half; ok = (v >= 0) & (v < 1.95) & (e < 1); lay = -r
        q = (rnd[(r % ny).astype(int), (cx % nx).astype(int)]); edge = np.clip((1 - e) * half / .30, 0, 1) * np.clip((1.95 - v) / .5, 0, 1); h = (1 - (1 - edge)**2) * (.50 + .28 * v) + .20 * np.exp(-(u / .13)**2) * np.clip(v, 0, 1) * edge; t = ok & (lay > best)
        H[t], ID[t], G[t], best[t] = h[t], q[t], ((1 - edge)**2 * np.clip(v - .55, 0, 1))[t], lay[t]
    # best 는 앞줄 우선: r 이 작을수록 위
    save('body_normal', nrm_of(H, 9)); save('body_color', srgb(np.repeat(((.30 + .70 * np.clip(H * 1.25, 0, 1)) * (.78 + .3 * ID))[..., None], 3, 2))); save('body_mask', np.stack([H, ID, G], -1))
    n = 256; v, u = np.mgrid[0:512, 0:n]; v = v / 511; u = u / (n - 1) * 2 - 1; au = np.abs(u); g1 = np.random.default_rng(5); barb = .5 + .5 * np.sin((v * 96 + au * 13) * 6.283 / 2); rib = np.exp(-(u / .05)**2); edge = ss(.72, 1.0, au); tip = ss(.55, 1.0, v); base = ss(.0, .25, v)
    H = rib * .8 + barb * .07 * (1 - rib) + .4 * (1 - au); save('leaf_normal', nrm_of(H, 6)); col = (.78 + .13 * barb * (1 - rib) + .22 * rib) * (.55 + .45 * base); save('leaf_color', srgb(np.repeat(col[..., None], 3, 2)))
    glow = np.clip(edge * (.35 + .65 * base) + rib * .22 * base + tip * edge * .4 + barb * .06 * tip, 0, 1); save('leaf_glow', srgb(glow[..., None] * lin('4ff2e2')))
    n = 256; y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1; r = np.hypot(x, y); a = np.arctan2(y, x); f = .5 + .5 * np.sin(a * 38 + np.sin(a * 11) * 2); iris = ss(.50, .44, r); slit = ss(.060, .030, np.abs(x) * (1 + r * .6)) * ss(.44, .34, np.abs(y)); c = np.where((r < .5)[..., None], (lin('ff9a12') * (1 - ss(.10, .42, r))[..., None] * 0 + lin('ffd23a') * (1 - ss(.12, .46, r))[..., None] + lin('f08a10') * ss(.12, .46, r)[..., None]) * (.70 + .45 * f)[..., None], lin('3a2170') * (.6 + .5 * f)[..., None] * (1 - ss(.62, 1, r) * .7)[..., None]); ring = (ss(.40, .46, r) * ss(.56, .50, r))[..., None]; c = c * (1 - ring) + lin('2a0f52') * ring; c = c * (1 - slit[..., None]); save('eye_color', srgb(c)); save('eye_glow', srgb(c * (iris * .9 + .18 * ss(.8, .5, r))[..., None]))
os.makedirs(TEX, exist_ok=True)
if not (not BAKE and os.path.exists(os.path.join(TEX, 'eye_glow.png'))): textures(); log('텍스처')

# ---------------------------------------------------------------- 머리: 고해상도 조형 → 저해상도 3단계 + 색 · 노멀 굽기
def cached(name, n, f):                                         # 비늘 배치는 오래 걸려 임시 폴더에 남겨 두고 형상이 같으면 다시 쓴다
    import tempfile; p = os.path.join(tempfile.gettempdir(), 'cel_%s_%d.npz' % (name, n))
    if os.path.exists(p): z = np.load(p); return z['a'], z['b']
    a, b = f(); np.savez(p, a=a, b=b); return a, b
heads = {0: [], 1: [], 2: []}; his = []
def carve(name, f, lo, hi, faces, w, isjaw):
    V, F = cached(name + '_v%g' % (.030 if FAST else .0125), 0, lambda: surface_nets(f, lo, hi, .030 if FAST else .0125)); N = normals(V, F); size = HD.size_of(V); fl = HD.flow_of(V); fl -= N * (fl * N).sum(1, keepdims=True); R, ID = cached(name, len(V), lambda: scale_relief(V, size, norm(fl), 3)); rnd = np.random.default_rng(5).random(ID.max() + 1)[ID]
    e = V * [0, 1, 1] + np.abs(V) * [1, 0, 0] - HD.EYE; keep = np.clip((np.linalg.norm(e * [.6, 1, 1.2], axis=1) - .24) / .08, 0, 1); col, gl = HD.paint(V, N, R, rnd, isjaw); W_ = hs(V)
    if BAKE:
        h = mesh(name + '_hi', hs(V + N * ((R - .55) * size * .17 * keep)[:, None]), F); a = h.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.c_[np.clip(col, 0, 1), np.ones(len(V))].astype(np.float32).ravel()); a = h.data.color_attributes.new('Glow', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.c_[np.repeat(gl[:, None], 3, 1), np.ones(len(V))].astype(np.float32).ravel()); his.append(h)
    src = None
    for l in range(3):
        ob = mesh('%s_L%d' % (name, l), W_, F) if l == 0 else src.copy()
        if l: ob.data = src.data.copy(); ob.name = '%s_L%d' % (name, l); SC.collection.objects.link(ob)
        m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = faces[l] / (2 * len(F) if l == 0 else faces[0]); 
        if l: m.use_symmetry = False
        for o in bpy.data.objects: o.select_set(o is ob)
        bpy.context.view_layer.objects.active = ob; bpy.ops.object.modifier_apply(modifier='d'); 
        if l == 0: src = ob; ob.data.materials.append(mat('Head'))
        heads[l].append(ob)
    log(name, len(F), '비늘', ID.max() + 1)
def finish_head():
    a, b = heads[0]
    for o in bpy.data.objects: o.select_set(o in (a, b))
    bpy.context.view_layer.objects.active = a; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(64), island_margin=.006, area_weight=.3); bpy.ops.object.mode_set(mode='OBJECT')
    if BAKE: bake(heads[0], his)
def bake(low, high):
    SC.render.engine = 'CYCLES'; SC.cycles.samples = 24
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
        for d in pr.devices: d.use = True
        SC.cycles.device = 'GPU'
    except Exception as e: log('GPU 없음', e)
    hm = bpy.data.materials.new('hi'); hm.use_nodes = True; nt = hm.node_tree; at = nt.nodes.new('ShaderNodeAttribute'); em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(at.outputs['Color'], em.inputs['Color']); nt.links.new(em.outputs[0], next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL').inputs[0]); SZ = 2048; got = {}
    for h in high: h.data.materials.append(hm)
    m = mat('Head'); node = m.node_tree.nodes.new('ShaderNodeTexImage'); m.node_tree.nodes.active = node
    for key, kind, attr in (('normal', 'NORMAL', 'Col'), ('ao', 'AO', 'Col'), ('col', 'EMIT', 'Col'), ('glow', 'EMIT', 'Glow')):
        at.attribute_name = attr; im = bpy.data.images.new('b_' + key, SZ, SZ, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; node.image = im
        for l_, h_ in zip(low, high):
            for o in bpy.data.objects: o.select_set(o in (l_, h_)); o.hide_render = o not in (l_, h_)
            bpy.context.view_layer.objects.active = l_; bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=.07, max_ray_distance=.16, margin=10, use_clear=l_ is low[0])
        got[key] = np.array(im.pixels[:], np.float32).reshape(SZ, SZ, 4)[::-1, :, :3]; log('굽기', key)
    save('head_normal', got['normal']); save('head_color', srgb(got['col'] * (.35 + .65 * got['ao']))); save('head_glow', srgb(got['glow'] * lin('4ff2e2'))); m.node_tree.nodes.remove(node)
    for h in high: bpy.data.objects.remove(h)
    for o in bpy.data.objects: o.hide_render = False
carve('Skull', HD.skull, (-1.2, -4.1, -1.1), (1.2, .65, 1.15), (9000, 4200, 1300), 'head', False); carve('Jaw', HD.jaw, (-1.1, -3.7, -1.1), (1.1, .15, 0), (3800, 1700, 600), 'jaw', True)
# 굽기는 LOD0 의 UV 로 하고, 낮은 단계는 그 UV 를 물려받은 채 줄인다
for l in (1, 2):
    for o in heads[l]: bpy.data.objects.remove(o)
    heads[l] = []
finish_head()
for l, ks in ((1, .46), (2, .16)):
    for src in heads[0]:
        ob = src.copy(); ob.data = src.data.copy(); ob.name = src.name[:-1] + str(l); SC.collection.objects.link(ob); m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = ks
        for o in bpy.data.objects: o.select_set(o is ob)
        bpy.context.view_layer.objects.active = ob; bpy.ops.object.modifier_apply(modifier='d'); heads[l].append(ob)
for l in range(3):
    a, b = heads[l]; g, n7 = a.vertex_groups.new(name='head'), a.vertex_groups.new(name='n%d' % (NN - 1))
    for v in a.data.vertices:
        x = min(1, max(0, (v.co.y - (HY + .3)) / 1.0)) * .6; g.add([v.index], 1 - x, 'REPLACE')
        if x: n7.add([v.index], x, 'REPLACE')
    b.vertex_groups.new(name='jaw').add(range(len(b.data.vertices)), 1, 'REPLACE')
    for o in (a, b):
        me = o.data; me.shade_smooth(); uv = me.uv_layers.new(name='Seed'); uv.data.foreach_set('uv', np.tile([.5, 1.0], len(me.loops))); c = me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER'); c.data.foreach_set('color', np.ones(len(me.loops) * 4, np.float32)); me.uv_layers.active_index = 0
    for o in bpy.data.objects: o.select_set(o in (a, b))
    bpy.context.view_layer.objects.active = a; bpy.ops.object.join(); a.name = a.data.name = 'Head_L%d' % l; heads[l] = a
LOD = []
for l in range(3): LOD.append([heads[l]] + [p.build() for p in parts(l).values()]); log('LOD', l, '삼각형', sum(len(p.vertices) - 2 for o in LOD[l] for p in o.data.polygons), {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in LOD[l]})

# ---------------------------------------------------------------- 재질(내보내기용 표준 PBR) · 뼈대
def pbr(n, color=None, normal=None, glow=None, rough=.4, metal=0.0, em=1.0, alpha=1.0, nk=1.0, vcol=True):
    m = mat(n); nt = m.node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Alpha'].default_value = alpha; L = nt.links
    def img(f): t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.get(f) or bpy.data.images.load(os.path.join(TEX, f + '.png')); t.image.colorspace_settings.name = 'sRGB' if f.endswith(('color', 'glow')) else 'Non-Color'; u = nt.nodes.new('ShaderNodeUVMap'); u.uv_map = 'UVMap'; L.new(u.outputs[0], t.inputs[0]); return t.outputs[0]
    c = img(color) if color and os.path.exists(os.path.join(TEX, color + '.png')) else None
    if vcol:
        v = nt.nodes.new('ShaderNodeVertexColor'); v.layer_name = 'Color'
        if c: x = nt.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; L.new(v.outputs[0], x.inputs[6]); L.new(c, x.inputs[7]); c = x.outputs[2]
        else: c = v.outputs[0]
    if c: L.new(c, b.inputs['Base Color'])
    if normal and os.path.exists(os.path.join(TEX, normal + '.png')): q = nt.nodes.new('ShaderNodeNormalMap'); q.uv_map = 'UVMap'; q.inputs[0].default_value = nk; L.new(img(normal), q.inputs[1]); L.new(q.outputs[0], b.inputs['Normal'])
    if glow and isinstance(glow, str) and os.path.exists(os.path.join(TEX, glow + '.png')): L.new(img(glow), b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = em
    elif glow and not isinstance(glow, str): b.inputs['Emission Color'].default_value = (*glow, 1); b.inputs['Emission Strength'].default_value = em
    if alpha < 1: m.surface_render_method = 'DITHERED'
    m.use_backface_culling = n not in ('Leaf', 'Plume'); return m, b
pbr('Head', 'head_color', 'head_normal', 'head_glow', .42, .05, .9, vcol=False); pbr('Body', 'body_color', 'body_normal', None, .45, .05); pbr('Belly', None, None, None, .36, .08); pbr('Leaf', 'leaf_color', 'leaf_normal', 'leaf_glow', .38, 0, .85); pbr('Plume', 'leaf_color', 'leaf_normal', 'leaf_glow', .16, 0, 1.3, .80); pbr('Crystal', None, None, tuple(lin('1f8f9c')), .10, .05, .35); pbr('Eye', 'eye_color', None, 'eye_glow', .10, 0, 2.4, vcol=False)
ar = RG.build_rig(bpy, SC)
for obs in LOD:
    for o in obs: o.parent = ar; md = o.modifiers.new('Armature', 'ARMATURE'); md.object = ar
def show(l):
    for i, obs in enumerate(LOD):
        for o in obs: o.hide_render = i != l; o.hide_set(i != l)
show(0); log('뼈', len(ar.data.bones))
if 'noanim' not in sys.argv:
    import cel_anim; cel_anim.make(bpy, SC, ar, [o for obs in LOD for o in obs if o.name.startswith('Crystal')], log)
for o in (o for obs in LOD for o in obs):                       # 뼈에 묶이지 않은 점은 제자리에 남아 늘어지므로 없어야 한다
    lost = [v.index for v in o.data.vertices if sum(g.weight for g in v.groups if o.vertex_groups[g.group].name in ar.data.bones) < .5]
    if lost: log('묶이지 않은 점', o.name, len(lost), [round(x, 1) for x in o.data.vertices[lost[0]].co], [(o.vertex_groups[g.group].name, round(g.weight, 2)) for g in o.data.vertices[lost[0]].groups])
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'fast.blend' if FAST else 'NIVALIS_CELESTIAL.blend')); log('저장')
