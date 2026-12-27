"""nv_geo.py — NIVALIS 모델용 형상 도구: 거리장(SDF)을 메시로 바꾸기, 곡선, 결정, 비늘 돋을새김."""
import numpy as np, bpy, math
from mathutils.kdtree import KDTree

def spline(xs, ys):
    """단조 구간 큐빅(에르미트) 보간 함수"""
    xs, ys = np.asarray(xs, float), np.asarray(ys, float)
    if xs[0] > xs[-1]: xs, ys = xs[::-1], ys[::-1]
    h = np.diff(xs); d = np.diff(ys, axis=0) / (h if ys.ndim == 1 else h[:, None]); m = np.zeros_like(ys); m[1:-1] = (d[:-1] + d[1:]) / 2; m[0], m[-1] = d[0], d[-1]
    if ys.ndim == 1:
        flat = np.r_[False, d[:-1] * d[1:] <= 0, False]; m[flat] = 0
    def f(x):
        x = np.clip(np.asarray(x, float), xs[0], xs[-1]); i = np.clip(np.searchsorted(xs, x) - 1, 0, len(h) - 1); hh = h[i]; t = (x - xs[i]) / hh
        if ys.ndim > 1: t, hh = t[..., None], hh[..., None]
        return (2*t**3 - 3*t**2 + 1) * ys[i] + (t**3 - 2*t**2 + t) * hh * m[i] + (-2*t**3 + 3*t**2) * ys[i+1] + (t**3 - t**2) * hh * m[i+1]
    return f

def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def ellipsoid(P, c, r):
    q = (P - np.array(c)) / np.array(r); k0 = np.sqrt((q**2).sum(-1)); k1 = np.sqrt((q**2 / np.array(r)**2).sum(-1)) + 1e-9; k0 = np.maximum(k0, 1e-6)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
def cone(P, a, b, ra, rb):
    a, b = np.array(a, float), np.array(b, float); ab = b - a; t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1); return np.sqrt(((P - a - t[..., None] * ab)**2).sum(-1)) - (ra + (rb - ra) * t)
def chain(P, pts, rs, k=0.05, n=14, flat=None):
    """매끈한 곡선 관. flat=(x,y,z 배율) 로 납작하게 누를 수 있다"""
    t = np.linspace(0, 1, len(pts)); u = np.linspace(0, 1, n); A = spline(t, np.array(pts, float))(u); r = spline(t, np.array(rs, float))(u); d = None
    if flat is not None: P, A = P * np.array(flat), A * np.array(flat)
    for i in range(n - 1):
        e = cone(P, A[i], A[i+1], r[i], r[i+1]); d = e if d is None else np.minimum(d, e)
    return d

def surface_nets(f, lo, hi, h, chunk=2_000_000):
    """거리장 f(P)->d 를 사각형 메시로"""
    lo, hi = np.array(lo, float), np.array(hi, float); n = np.ceil((hi - lo) / h).astype(int) + 1
    ax = [lo[i] + h * np.arange(n[i]) for i in range(3)]; D = np.empty(n, np.float32); step = max(1, chunk // (n[1] * n[2]))
    B = 8; bc = [np.arange(0, n[i], B) for i in range(3)]                    # 8칸 묶음의 가운데만 먼저 재고, 표면 근처의 묶음만 자세히 계산한다
    C = f(np.stack(np.meshgrid(*[lo[i] + h * (bc[i] + B / 2 - .5) for i in range(3)], indexing='ij'), -1)); D[:] = np.repeat(np.repeat(np.repeat(np.sign(C), B, 0), B, 1), B, 2)[:n[0], :n[1], :n[2]]
    near = np.argwhere(np.abs(C) < h * B * 1.45); o = np.stack(np.meshgrid(*[np.arange(B)] * 3, indexing='ij'), -1).reshape(-1, 3)
    for i in range(0, len(near), 1500):
        I = (near[i:i+1500, None] * B + o).reshape(-1, 3); I = I[(I < n).all(1)]; D[I[:, 0], I[:, 1], I[:, 2]] = f(lo + I * h)
    S = D < 0; c = np.array(np.meshgrid([0, 1], [0, 1], [0, 1], indexing='ij')).reshape(3, -1).T
    m = np.array(S.shape) - 1; cnt = np.zeros(m, np.int8)
    for a, b, d in c: cnt += S[a:a+m[0], b:b+m[1], d:d+m[2]]
    idx = np.argwhere((cnt > 0) & (cnt < 8)); acc = np.zeros((len(idx), 3)); num = np.zeros(len(idx))
    for p in range(8):
        for q in range(p + 1, 8):
            if abs(c[p] - c[q]).sum() != 1: continue
            i, j = idx + c[p], idx + c[q]; a, b = D[i[:,0], i[:,1], i[:,2]], D[j[:,0], j[:,1], j[:,2]]; w = (a < 0) != (b < 0); t = np.where(w, a / np.where(w, a - b, 1), 0)[:, None]
            acc += np.where(w[:, None], c[p] + t * (c[q] - c[p]), 0); num += w
    V = lo + (idx + acc / num[:, None]) * h; look = np.full(m, -1, np.int64); look[tuple(idx.T)] = np.arange(len(idx)); F = []
    for a in range(3):
        b, d = (a + 1) % 3, (a + 2) % 3; s0 = [slice(None)] * 3; s1 = [slice(None)] * 3; s0[a] = slice(0, -1); s1[a] = slice(1, None); A, B = S[tuple(s0)], S[tuple(s1)]; e = np.argwhere(A != B)
        e = e[(e[:, b] > 0) & (e[:, d] > 0) & (e[:, b] < m[b]) & (e[:, d] < m[d])]; ub, ud = np.eye(3, dtype=int)[b], np.eye(3, dtype=int)[d]
        q = np.stack([look[tuple((e - x).T)] for x in (ub + ud, ud, 0 * ub, ub)], 1); flip = ~A[tuple(e.T)]; q[flip] = q[flip][:, ::-1]; F.append(q)
    F = np.concatenate(F); return V, F[(F >= 0).all(1)]

def mesh(name, V, F, smooth=True, col=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], [tuple(int(i) for i in f) for f in F]); me.update(); me.validate()
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    ob = bpy.data.objects.new(name, me); (col or bpy.context.scene.collection).objects.link(ob); return ob

def normals(V, F):
    F = np.asarray(F); a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]; fn = np.cross(b - a, c - a); N = np.zeros_like(V)
    for i in range(F.shape[1]): np.add.at(N, F[:, i], fn)
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)

def scatter(V, size, seed=1):
    """표면 점에서 size 간격으로 비늘 중심을 고른다 (작은 비늘 구역부터 빽빽하게)"""
    rng = np.random.default_rng(seed); order = rng.permutation(len(V)); cell = {}; keep = []; g = size.max()
    for i in order:
        p, r = V[i], size[i]; k = tuple((p // g).astype(int)); ok = True
        for a in (-1, 0, 1):
            for b in (-1, 0, 1):
                for c in (-1, 0, 1):
                    for j in cell.get((k[0]+a, k[1]+b, k[2]+c), ()):
                        if ((V[j] - p)**2).sum() < (0.5 * (r + size[j]))**2: ok = False; break
                    if not ok: break
                if not ok: break
            if not ok: break
        if ok: keep.append(i); cell.setdefault(k, []).append(i)
    return np.array(keep)

def scale_relief(V, size, flow, seed=1):
    """비늘 돋을새김 높이(0~1)와 각 점이 속한 비늘 번호. flow 는 비늘이 겹쳐 눕는 방향"""
    c = scatter(V, size, seed); kd = KDTree(len(c))
    for i, j in enumerate(c): kd.insert(V[j], i)
    kd.balance(); H = np.zeros(len(V)); ID = np.zeros(len(V), int)
    for i, p in enumerate(V):
        n = kd.find_n(p, 2); d1, d2 = n[0][2], n[1][2]; j = n[0][1]; ID[i] = j; s = size[c[j]]
        edge = min(1, (d2 - d1) / (0.34 * s)); lie = float((p - V[c[j]]) @ flow[c[j]]) / s
        H[i] = (1 - (1 - edge)**2.2) * (0.72 + 0.55 * lie)
    return H, ID
