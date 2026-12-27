"""hand.py — 1인칭 화면에서 검을 쥐는 오른손과 팔. blender -b --python nivalis/scripts/hand.py → nivalis/HAND.glb
   단위는 cm. 검의 손잡이가 z 축(칼날이 +z), 플레이어는 -y 쪽에서 +y 를 바라본다. 재질은 Leather · Metal · Trim · Cloth 네 가지다."""
import sys, os, math
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); sys.path.insert(0, HERE)
import bpy, numpy as np
from nv_geo import *
bpy.ops.wm.read_factory_settings(use_empty=True); SC = bpy.context.scene
A = lambda *p: np.array(p, float); norm = lambda v: v / np.linalg.norm(v)
FZ = [3.15, 1.05, -1.05, -3.0]; FR = [1.02, 1.08, 1.02, .90]
def finger(i): z = FZ[i]; k = [1, 1.04, 1, .93][i]; return [A(3.5, 1.2, z * .96), A(2.7 * k, 2.9 * k, z), A(-.5, 3.05 * k, z), A(-2.65 * k, 1.3, z - .05), A(-2.55 * k, -.75, z - .1), A(-1.7, -1.9, z - .1)]
THUMB = [A(2.6, -3.3, .2), A(.9, -3.6, 2.2), A(-1.2, -3.0, 3.5), A(-2.9, -1.4, 3.9), A(-3.3, .2, 3.9)]
W0, W1, W2 = A(2.9, -4.6, -1.6), A(3.9, -11, -4.6), A(7.0, -31, -13.5); AX = norm(W2 - W1); SIDE = norm(np.cross(AX, [0, 0, 1])); UP = np.cross(SIDE, AX)
def arm(P):                                                 # 팔을 따라간 거리와 둘레
    q = P - W1; t = q @ AX; r = np.sqrt((q @ SIDE)**2 + ((q @ UP) * 1.12)**2); return t, r, np.arctan2(q @ UP, q @ SIDE)
def armR(t): return np.interp(t, [-7, -3, 2, 10, 22], [2.5, 2.7, 3.2, 4.1, 4.9])
def leather(P):
    d = ellipsoid(P, (3.0, -1.1, -.1), (1.75, 3.5, 4.35)); d = smin(d, ellipsoid(P, (2.0, -3.0, .4), (1.9, 1.9, 2.8)), .9)          # 손바닥 · 엄지 두덩
    for i in range(4):
        pts = finger(i); f = chain(P, pts, [FR[i] * k for k in (1.10, 1.12, 1.0, .98, .92, .80)], n=20)
        for k in (2, 3): c = pts[k] if k == 3 else (pts[1] + pts[2]) / 2; f = f + .09 * np.exp(-((np.linalg.norm(P - c, axis=-1) - FR[i]) / .5)**2) * np.exp(-(((P - c) @ norm(pts[k + 1] - pts[k - 1])) / .16)**2)      # 마디 주름
        d = smin(d, f, .28 if i else .3)
    d = smin(d, chain(P, THUMB, [1.75, 1.45, 1.15, 1.08, .85], n=18), .5)
    d = smin(d, chain(P, [A(3.0, -2.2, -.6), W0, W0 * .4 + W1 * .6, W1], [2.7, 2.35, 2.45, 2.9], n=12), .9)
    t, r, a = arm(P); d = smin(d, np.maximum(r - armR(t) + .15, np.maximum(-3 - t, t - 14)), .4); d = d + .05 * np.sin(t * 3.1 + np.sin(a * 2) * .8) * np.exp(-((t + 4.5) / 1.6)**2)
    return smax(d, 1.50 - np.sqrt(P[..., 0]**2 + P[..., 1]**2), .12)      # 손잡이가 지나갈 자리
def metal(P):
    d = np.full(P.shape[:-1], 9.0)
    for i in range(4):                                      # 손가락 등의 판갑
        p = finger(i); fg = chain(P, p, [FR[i] * k for k in (1.10, 1.12, 1.0, .98, .92, .80)], n=20)
        for a, b, w in ((p[0] * .5 + p[1] * .5, p[1] * .45 + p[2] * .55, 1.0), (p[1] * .25 + p[2] * .75, p[3] * .85 + p[2] * .15, .95), (p[3] * .8 + p[4] * .2, p[4] * .75 + p[5] * .25, .85)):
            m = (a + b) / 2; out = norm(m * [1, 1, 0]); ax = norm(b - a); q = P - m; L = np.linalg.norm(b - a) * .52; side = q @ np.cross(ax, out)
            d = np.minimum(d, smax(fg - .17 - .07 * np.exp(-(side / .12)**2), np.maximum(np.abs(q @ ax) - L, .10 * FR[i] - q @ out), .06))
    q = P - A(3.0, -1.1, 0); u, v = q[..., 1], q[..., 2]; hand = ellipsoid(P, (3.0, -1.1, -.1), (1.75, 3.5, 4.35)); d = np.minimum(d, smax(hand - .46 - .12 * np.exp(-((np.abs(v) - 1.3 - .2 * u) / .16)**2), np.maximum(np.maximum(np.abs(v) - 3.3 + .10 * u * u, .35 - q[..., 0]), np.abs(u + .5) - 2.5), .08))       # 손등판
    for k in range(3): e = np.maximum(np.abs(ellipsoid(P, W0 * (1 - k * .3) + W1 * (k * .3) + A(.45, 0, .35), (2.75 + .16 * k, 1.2, 2.75 + .16 * k))) - .11, -(P - W0) @ norm(A(1, 0, .7)) - .2); d = np.minimum(d, e)                     # 손목 미늘
    t, r, a = arm(P); R0 = armR(t) + .30 + .55 * np.exp(-((t + .4) / .8)**2) + .30 * np.exp(-((t - 13.2) / .9)**2) + .22 * np.maximum(0, np.cos(a - 1.2))**8 * np.exp(-((t - 6) / 5)**2)
    d = np.minimum(d, np.maximum(np.maximum(np.abs(r - R0) - .17, -.7 - t), t - 13.6 - .8 * np.cos(a - 1.2)) + .07 * np.exp(-((np.abs(((t - 1.5) / 3.4) % 1 - .5) * 3.4) / .12)**2)); return d
def trim(P):
    t, r, a = arm(P); g = np.full(P.shape[:-1], 9.0)
    for c, w in ((-.55, .55), (13.4, .30)): g = np.minimum(g, np.sqrt((r - armR(c) - .36 - w)**2 + (t - c - (.8 * np.cos(a - 1.2) if c > 5 else 0))**2) - .24)
    lines = np.maximum(np.abs(r - armR(t) - .50 - .22 * np.maximum(0, np.cos(a - 1.2))**8 * np.exp(-((t - 6) / 5)**2)) - .10, np.minimum(np.abs(np.abs((a - 1.2 + math.pi) % 6.2832 - math.pi) - .42 * np.abs(np.sin(t * .47 + .3)) - .08) * r - .13, 9)); g = np.minimum(g, np.maximum(np.maximum(lines, .6 - t), t - 12.6)); return g
def cloth(P):
    t, r, a = arm(P); f = .34 * np.sin(t * 1.35 + 1.1 * np.sin(a + .6)) + .16 * np.sin(t * 2.9 + 2 * np.cos(a * 2)) + .10 * np.sin(a * 5 + t * .5); return np.maximum(np.maximum(r - armR(t) - .35 - f * .8, 12.5 - t), t - 21.5)
GEM = W1 + AX * 6 + (SIDE * math.cos(1.2) + UP * math.sin(1.2) / 1.12) * (armR(6.0) + .75)
def gem(P): q = P - GEM; n = norm(SIDE * math.cos(1.2) + UP * math.sin(1.2)); u, v, w = q @ AX, q @ np.cross(n, AX), np.abs(q @ n); return np.maximum(np.maximum(np.abs(v), np.abs(v) * .5 + np.abs(u) * .62), 0) - .95 + w * .85
tri = 0
for name, f, h, faces in (('Leather', leather, .15, 7000), ('Metal', metal, .115, 9000), ('Trim', trim, .10, 3600), ('Cloth', cloth, .22, 1400), ('Gem', gem, .09, 260)):
    lo, hi = (A(-5, -27, -14), A(12, 6.5, 6.5)) if name != 'Cloth' else (A(-2, -36, -22), A(14, -15, 1)); lo, hi = (GEM - 2.2, GEM + 2.2) if name == 'Gem' else (lo, hi)
    V, F = surface_nets(f, lo, hi, h); N = normals(V, F); ao = np.ones(len(V))
    for k in (.35, .8, 1.6): ao -= np.clip(1 - np.minimum(np.minimum(leather(V + N * k), metal(V + N * k)), 9) / k, 0, 1) * .24        # 오목한 곳을 어둡게
    ob = mesh(name, V, F); c = ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); g = np.clip(ao, .2, 1) if name in ('Leather', 'Metal') else np.ones(len(V)); c.data.foreach_set('color', np.stack([g, g, g, np.ones_like(g)], 1).astype(np.float32).ravel())
    m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, faces / (2 * len(F))); bpy.context.view_layer.objects.active = ob; ob.select_set(True); bpy.ops.object.modifier_apply(modifier='d'); ob.data.materials.append(bpy.data.materials.new(name)); ob.data.shade_smooth(); n = sum(len(p.vertices) - 2 for p in ob.data.polygons); tri += n; print('HAND', name, len(F), n, flush=True)
print('HAND 삼각형', tri); bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'HAND.glb'), export_format='GLB', export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_materials='EXPORT', export_texcoords=False); print('HAND', os.path.getsize(os.path.join(ROOT, 'HAND.glb')))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'HAND.blend'))
