"""cel_anim.py — 동작을 만든다. 몸은 '몸을 따라 잰 위치 s 와 시간 t 에서의 방향(yaw, pitch)' 함수로 그리고,
   갈기 · 깃 · 띠 · 수염은 뼈마다 용수철을 계산해 늦게 따라오게 한 뒤 그대로 키프레임으로 굽는다."""
import numpy as np
import cel_rig as RG
from nv_geo import spline
NB = RG.NS + RG.NN; S = RG.CENT[:-1]; X = np.clip(S / RG.NECK, 0, 1); B = np.clip(-S / RG.TAIL, 0, 1); FPS = 30; TAU = 2 * np.pi
def ss(a, b, x): t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def bump(a, b, c, d, t): return ss(a, b, t) * (1 - ss(c, d, t))
nk = lambda *v: spline(np.linspace(0, 1, len(v)), v)(X); bd = lambda xs, ys: spline(xs, ys)(B); isn = S > 0
def P(root, yaw, pitch, roll, head, **k): return dict(dict(root=np.array(root, float), yaw=yaw, pitch=pitch, roll=roll, head=np.array(head, float), jaw=0.0, open=0.0, ext=0.0, glow=1.0, grow=1.0, air=0.0, legs=(.15, .1, .1), hind=(.35, .2, .2), eye=(0, 0)), **k)
def mix(a, b, k):
    r = {}
    for n in a:
        x, y = a[n], b[n]; r[n] = tuple(p + (q - p) * k for p, q in zip(x, y)) if isinstance(x, tuple) else x + (y - x) * k
    return r
def idle(t, d=8.0):
    w = TAU / d; br = np.sin(w * 2 * t); neck = nk(.60, .98, .88, .36, -.04) + .030 * br * (1 - X) + .045 * np.sin(w * t - 2.4 * X)
    body = bd([0, .05, .12, .22, .5, .8, 1], [.60, .42, .16, .0, .03, -.04, -.02]) + .20 * ss(.10, .3, B) * np.sin(TAU * 1.7 * B - w * t + 1); A = 1.50 * ss(.02, .24, B) * (1 - .25 * ss(.7, 1, B))
    yaw = np.where(isn, .16 * np.sin(w * t - 2.6 * X) * X, A * np.sin(TAU * 1.95 * B - w * t)); sw = np.sin(w * t)
    return P((0, 0, 6.8 + .35 * np.sin(w * t + .6)), yaw, np.where(isn, neck, body), .10 * np.sin(TAU * B - w * t), (.10 * np.sin(w * t - 2.4), -.06 + .04 * np.sin(w * 2 * t - 1), .05 * sw), jaw=.03 + .02 * br, legs=(.15 + .08 * sw, .15 + .06 * np.sin(w * t - 1), .1), hind=(.45 + .1 * np.sin(w * t - 2), .3, .2), eye=(.10 * np.sin(w * 2 * t), 0))
def fly(t, d=4.0):
    w = TAU / d; ph = w * t; amp = .10 + .30 * ss(-.2, .5, -S / RG.TAIL)
    return P((0, 0, 6 + .7 * np.sin(ph)), .75 * amp * np.sin(TAU * 1.15 * -S / RG.TAIL - ph + .8), amp * np.sin(TAU * 1.55 * -S / RG.TAIL - ph) + np.where(isn, nk(.05, .18, .16, .05, -.02), 0), .16 * np.sin(TAU * -S / RG.TAIL - ph), (.05 * np.sin(ph + 1), -.03 + .05 * np.sin(ph + .4), .05 * np.sin(ph)), jaw=.05, air=17.0, legs=(1.0 + .10 * np.sin(ph), .55, .9), hind=(1.05 + .1 * np.sin(ph - 1.5), .5, .8))
def rest(t, d=8.0):
    w = TAU / d; br = np.sin(w * t); L = -S; R = 6.6 + 5.4 * B; turn = np.cumsum((RG.SEGL[1] / R)[::-1])[::-1]; turn = np.where(isn, 0, turn - turn[RG.NS - 1]); y0 = -1.35     # 바깥으로 풀리는 똬리
    nyaw = y0 - np.cumsum(np.where(isn, [0] * RG.NS + [.10, .30, .42, .42, .36, .22, .10, 0], 0)) * -1.0
    return P((-3.4, 1.5, 2.25 + .10 * br), np.where(isn, nyaw, y0 + turn), np.where(isn, nk(.10, .42, .22, -.22, -.42) + .02 * br * (1 - X), bd([0, .1, .3, 1], [.02, .0, 0, 0])), 0 * S, (.35, -.12 + .015 * br, .06), open=-.45 + .03 * br, glow=.35, legs=(.9, -.9, .5), hind=(.9, -.6, .5))
def lift(a, neck=0, n0=0, head=0, **k):
    q = dict(a); q['pitch'] = a['pitch'] + np.where(isn, neck * X + n0 * (1 - X), 0); q['head'] = a['head'] + [0, head, 0]; q.update(k); return q
def roar(t):
    a = idle(t * 8 / 3.4); an, on = bump(0, .45, .55, .85, t), bump(.60, .95, 2.35, 3.2, t); sh = on * np.sin(t * 47) * .018; q = lift(a, -.35 * an + .40 * on, -.10 * an + .18 * on, -.30 * an + .50 * on + sh)
    q['pitch'] = q['pitch'] + np.where(isn, sh * X, .10 * on * np.sin(9 * B - t * 5) * B); q['root'] = a['root'] + [0, .6 * an - .8 * on, -1.0 * an + 1.3 * on]; q.update(jaw=.05 + .82 * on, open=-.2 * an + 1.0 * on + sh * 3, glow=1 + 1.4 * on, legs=(.15 - .5 * on, .1 + .5 * on, .1 - .4 * on), ext=.25 * on); return q
def attack(t):                                                 # 0~1.9 준비 · 1.9 내지름 · 3.2 까지 물고 뿜음 · 3.8 복귀
    a = idle(t * 8 / 3.8); an, on = bump(0, 1.3, 1.82, 2.02, t), bump(1.86, 2.10, 3.10, 3.8, t); q = dict(a); base = a['pitch']
    pull = nk(1.20, 1.55, 1.30, .35, -.35); hit = nk(.45, .35, .10, -.15, -.30) + .02 * np.sin(t * 38) * X * on; q['pitch'] = np.where(isn, base * (1 - an - on * (1 - an)) + pull * an + hit * on * (1 - an), base + (.10 * an - .12 * on) * (1 - B) * ss(0, .06, B)); q['yaw'] = a['yaw'] + np.where(isn, .28 * an * np.sin(np.pi * X), .22 * bump(1.9, 2.3, 2.7, 3.7, t - .5 * B) * np.sin(8 * B))
    q['root'] = a['root'] + [0, 2.2 * an - 3.4 * on, .8 * an - 2.0 * on]; q['head'] = a['head'] * (1 - max(an, on)) + np.array([0, -.10 * an - .16 * on, .10 * an]); q.update(jaw=.03 + .22 * an + .72 * on, open=-.30 * an + .65 * on, glow=1 + .6 * an + 1.2 * on, legs=(.15 + .5 * an - .7 * on, .1 + .3 * an, .1), ext=.15 * on); return q
def slam(t):                                                   # 0~1.9 치솟음 · 1.9 내려찍음 · 3.0 복귀
    a = idle(t * 8 / 3.2); an, on = bump(0, 1.35, 1.72, 1.94, t), bump(1.80, 1.96, 2.35, 3.15, t); q = dict(a); base = a['pitch']; up = nk(1.45, 1.50, 1.20, .45, -.35); dn = nk(.35, .55, .45, .10, -.25)
    q['pitch'] = np.where(isn, base * (1 - an) * (1 - on) + up * an + dn * on * (1 - an), base + an * .75 * (1 - ss(0, .22, B)) - on * .55 * (1 - ss(0, .2, B))); q['root'] = a['root'] + [0, 1.5 * an - 3 * on, 5.0 * an - 4.2 * on]; q['head'] = a['head'] + [0, -.2 * an, 0]; q.update(jaw=.05 + .35 * an + .5 * on, open=.35 * an + .8 * on, glow=1 + 1.0 * on, legs=(.15 - 1.9 * an - .5 * on, .1 + .7 * an, .1 - .5 * an + .3 * on), hind=(.45 - .4 * an, .3, .2)); return q
def sweep(t):                                                  # 0~1.9 감음 · 1.9~2.6 꼬리 휩쓸기 (뒤로 갈수록 늦게 돈다)
    a = idle(t * 8 / 3.4); an = bump(0, 1.3, 1.85, 2.1, t); q = dict(a); u = t - .42 * B; k = bump(1.75, 2.15, 2.75, 3.4, u); str_ = bump(1.2, 1.9, 2.8, 3.4, t); yaw = a['yaw'] * (1 - .85 * str_ * (~isn)); q['yaw'] = yaw + np.where(isn, -.15 * an + .25 * k, 1.1 * an * ss(0, .5, B) + (-2.9 * ss(1.75, 2.55, u) + 2.9 * ss(2.75, 3.4, u) * 1) * ss(.0, .45, B))
    q['pitch'] = a['pitch'] + np.where(isn, -.25 * an * X, str_ * (.18 * ss(.05, .2, B) - .05)); q['root'] = a['root'] + [0, 0, -1.5 * str_]; q['roll'] = a['roll'] + .35 * k * (1 - B); q.update(jaw=.05 + .4 * k[-1], open=.2 * an + .4 * k[-1]); return q
def landing(t):                                                # 활공해 내려와 상체를 세우고, 충격이 꼬리까지 흘러간다
    a, f = idle(max(0, t - 1.0) * 8 / 2.6), fly(t); k = ss(.35, 1.35, t); u = t - 1.45 - .55 * B; ring = np.where(u > 0, np.exp(-np.maximum(u, 0) * 2.6) * np.sin(np.maximum(u, 0) * 8.5), 0) * ss(0, .3, 3.6 - t); fl = bump(.25, .85, 1.1, 1.7, t); q = mix(f, a, k); z = 8 * (1 - ss(0, 1.45, t)); q['pitch'] = q['pitch'] + np.where(isn, .35 * fl * (1 - X) - .22 * ring * X, -.30 * (1 - ss(.2, 1.4, t)) * ss(0, .1, B) * (1 - B) + .34 * ring + .45 * fl * (1 - ss(0, .15, B)))
    im = np.where(t > 1.45, np.exp(-max(0, t - 1.45) * 3.2) * np.sin(max(0, t - 1.45) * 7), 0); q['root'] = q['root'] + [0, 5 * (1 - ss(0, 1.45, t)), z - 2.4 * im]; q.update(jaw=.05 + .3 * fl, open=.55 * fl + .35 * im, legs=tuple(np.array(q['legs']) - np.array([1.5, -.5, .6]) * fl), glow=1 + .4 * fl); return q
def transform(t):                                              # 0~4.3 몸을 말아 빛을 모으고, 4.45 에 터지듯 펼친다. 끝에서는 결정이 자란 채 남는다
    a = idle(t * 8 / 7.0 + 1); cu, on = bump(0, 1.6, 4.25, 4.55, t), bump(4.35, 4.75, 6.0, 7.0, t); q = dict(a); base = a['pitch']; tuck = nk(1.05, 1.15, .35, -.75, -1.15); hum = cu * ss(1.2, 4.2, t) * np.sin(t * 41) * .012
    q['pitch'] = np.where(isn, base * (1 - cu) + tuck * cu + (.28 + .2 * X) * on + hum, base + .10 * on * np.sin(9 * B - 5 * t)); q['yaw'] = a['yaw'] * np.where(isn, 1, 1 + .22 * cu - .25 * on) + np.where(isn, .35 * cu * X, 0); q['head'] = a['head'] * (1 - cu) + np.array([.55, -1.05, .15]) * cu + np.array([0, .62, 0]) * on; q['root'] = a['root'] + [0, 0, -2.6 * cu + 3.2 * on]; g = ss(1.4, 4.4, t)
    q.update(jaw=.03 + .85 * on, open=-.75 * cu + 1.15 * on, ext=g, grow=1 - .04 * cu + .16 * ss(4.3, 4.8, t), glow=1 + 1.8 * g + 1.6 * on, legs=(.15 + 1.0 * cu - .7 * on, .1 - .6 * cu + .5 * on, .1), hind=(.45 + .6 * cu, .3 - .5 * cu, .2)); return q
def defeat(t):                                                 # 고개를 한 번 들었다가 무너져 길게 눕는다
    a = idle(min(t, 1.2)); up, k = bump(0, .5, .8, 1.5, t), ss(.8, 2.9, t); w = ss(.9, 3.1, t - .35 * B); lie = P((0, 0, 2.05), np.where(isn, .55 * np.sin(np.pi * X) + .1, .95 * ss(.02, .2, B) * np.sin(TAU * 1.5 * B)), np.where(isn, nk(.02, .06, .0, -.10, -.10), .0), .25 * (1 - B), (.35, -.10, .35), jaw=.22, open=-.5, glow=.2, legs=(.9, -.5, .5), hind=(.9, -.4, .5)); q = mix(a, lie, k); q['pitch'] = a['pitch'] * (1 - w) + lie['pitch'] * w + np.where(isn, .35 * up * X, 0); q['yaw'] = a['yaw'] * (1 - w) + lie['yaw'] * w; q['head'] = q['head'] + [0, .5 * up, 0]; q['jaw'] = q['jaw'] + .5 * up; q['open'] = q['open'] + .5 * up; return q
#        이름        함수       길이  반복   설명
CLIPS = [('Idle', idle, 8.0, True), ('Fly', fly, 4.0, True), ('Rest', rest, 8.0, True), ('Roar', roar, 3.4, False), ('Attack', attack, 3.8, False), ('Slam', slam, 3.2, False), ('TailSweep', sweep, 3.4, False), ('Landing', landing, 3.6, False), ('Transform', transform, 7.0, False), ('Defeat', defeat, 4.4, False)]

# ---------------------------------------------------------------- 사원수 묶음 연산 (w, x, y, z)
def qm(a, b): aw, ax, ay, az = np.moveaxis(a, -1, 0); bw, bx, by, bz = np.moveaxis(b, -1, 0); return np.stack([aw*bw-ax*bx-ay*by-az*bz, aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx, aw*bz+ax*by-ay*bx+az*bw], -1)
def qc(a): return a * np.array([1, -1, -1, -1.])
def qr(q, v): u = q[..., 1:]; t = 2 * np.cross(u, v); return v + q[..., :1] * t + np.cross(u, t)
def ax(i, a): a = np.asarray(a, float); q = np.zeros(a.shape + (4,)); q[..., 0] = np.cos(a / 2); q[..., 1 + i] = np.sin(a / 2); return q
def ypr(y, p, r): return qm(qm(ax(2, y), ax(0, -np.asarray(p, float))), ax(1, r))
def arc(a, b): w = 1 + (a * b).sum(-1, keepdims=True); q = np.concatenate([np.maximum(w, 1e-4), np.cross(a, b)], -1); return q / np.linalg.norm(q, axis=-1, keepdims=True)
def nz(v): return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)
BONES = RG.bones(); NAME = [b[0] for b in BONES]; IX = {n: i for i, n in enumerate(NAME)}; HEAD = np.array([b[1] for b in BONES], float); DIR = nz(np.array([b[2] for b in BONES], float) - HEAD); PAR = np.array([IX[b[3]] if b[3] else -1 for b in BONES])
SPR = {'m': (70, 7.5, .012), 'c': (42, 5.5, .016), 'w': (13, 3.6, .060), 'f': (34, 5.0, .020)}      # 갈래: 되돌리는 힘 · 감쇠 · 공기 저항
SEC = [i for i, n in enumerate(NAME) if n[0] in SPR]; LEV = {}
for i in SEC: d, j = 0, PAR[i]; 
def level(i): return 1 + level(PAR[i]) if PAR[i] in SECS else 0
SECS = set(SEC)
for i in SEC: LEV.setdefault(level(i), []).append(i)

def solve(fn, T, loop):
    """프레임마다 모든 뼈의 전체 회전(모델 축 기준)과 루트 위치"""
    n = int(round(T * FPS)) + 1; ps = [fn(i / FPS) for i in range(n)]; Q = np.zeros((n, len(NAME), 4)); Q[..., 0] = 1; root = np.array([p['root'] for p in ps]); g = lambda k: np.array([p[k] for p in ps], float); y, p, r, h = g('yaw'), g('pitch'), g('roll'), g('head')
    for k, nm in enumerate(RG.ORDER[:-1]): Q[:, IX[nm]] = ypr(y[:, k], p[:, k], r[:, k])
    Q[:, IX['head']] = ypr(h[:, 0], h[:, 1], h[:, 2]); H = Q[:, IX['head']]; Q[:, IX['jaw']] = qm(H, ax(0, g('jaw'))); e = g('eye')
    for s in 'LR': Q[:, IX['eye_' + s]] = qm(H, qm(ax(2, e[:, 0]), ax(0, e[:, 1])))
    for pre, key in (('a', 'legs'), ('h', 'hind')):
        for si, s in enumerate('LR'):
            for k in range(3): b = IX['%s%d%s' % (pre, k, s)]; Q[:, b] = qm(Q[:, PAR[b]], ax(0, g(key)[:, k] + .06 * np.sin(np.arange(n) / FPS * TAU / T * 2 + si * 1.7) * (1 if loop else 0)))
    z = root[:, 2].copy()                                      # 땅(z=0) 밑으로 내려가려는 몸은 땅을 타고 눕는다 (게임의 nv-dragon.js 도 같은 계산을 한다)
    for k in range(RG.NS):
        b, c = IX['s%d' % k], RG.ORDER.index('s%d' % k); rr = RG.rad(-(k + 1) * RG.SEGL[1])[1] + .15; nz_ = z - np.sin(p[:, c]) * RG.SEGL[1]; low = nz_ < rr; p[:, c] = np.where(low, np.arcsin(np.clip((z - rr) / RG.SEGL[1], -.95, .95)), p[:, c]); z = z - np.sin(p[:, c]) * RG.SEGL[1]; Q[:, b] = ypr(y[:, c], p[:, c], r[:, c])
    pos = np.zeros((n, len(NAME), 3)); pos[:, 0] = root
    for i in range(1, len(NAME)): pos[:, i] = pos[:, PAR[i]] + qr(Q[:, PAR[i]], HEAD[i] - HEAD[PAR[i]])
    op, air = g('open'), g('air'); D = np.zeros((len(NAME), 3)); V = np.zeros_like(D); st = np.array([SPR[NAME[i][0]] if i in SECS else (0, 0, 0) for i in range(len(NAME))]); rng = np.random.default_rng(2).random((len(NAME), 3)) * TAU; sub = 3; dt = 1 / FPS / sub; first = True
    out = np.zeros((n, len(NAME), 3)); O = nz(HEAD * [1, 0, 1] + [0, 0, 1e-6])                         # 바깥쪽
    for lap in range(3 if loop else 1):
        for f in range(n):
            for u in range(1 if first else sub):
                q = Q[f].copy(); time = f / FPS
                for lv in sorted(LEV):
                    I = np.array(LEV[lv]); pr = PAR[I]; K = st[I]; d0 = DIR[I]; isM = np.array([NAME[i][0] in 'mc' for i in I])[:, None]; d0 = nz(d0 + O[I] * op[f] * (.42 if lv == 0 else .15) * isM); wv = TAU * (3 if not loop else round(T / 1.35)) / T
                    d0 = nz(d0 + .055 * (1 + lv) * np.stack([np.sin(wv * time + rng[I, 0]), 0 * I, np.sin(wv * time * (2 if loop else 1.37) + rng[I, 1])], -1)); tg = qr(q[pr], d0); fb = min(f + 1, n - 1); vel = (pos[fb, I] - pos[max(f - 1, 0), I]) * FPS / max(1, fb - max(f - 1, 0)); wind = np.array([0, air[f], 0]) - vel; wind = wind * np.minimum(1, 26 / (np.linalg.norm(wind, axis=1, keepdims=True) + 1e-6))
                    if first: D[I] = tg
                    a = K[:, :1] * (tg - D[I]) - K[:, 1:2] * V[I] + K[:, 2:3] * K[:, :1] * (wind - D[I] * (wind * D[I]).sum(1, keepdims=True)) - np.array([0, 0, 1.]) * K[:, :1] * np.where(np.array([NAME[i][0] == 'w' for i in I])[:, None], .26, .03)
                    V[I] += a * dt; V[I] -= D[I] * (V[I] * D[I]).sum(1, keepdims=True); D[I] = nz(D[I] + V[I] * dt); base = qr(q[pr], DIR[I]); q[I] = qm(arc(base, D[I]), q[pr])
                first = False
            Q[f] = q
    if loop: Q[-1] = Q[0]
    return Q, root, g('ext'), g('grow'), g('glow'), pos

def make(bpy, SC, ar, crystals, log):
    SC.render.fps = FPS; M = np.array([tuple(ar.data.bones[n].matrix_local.to_quaternion()) for n in NAME]); Mc = qc(M); R0 = np.array(ar.data.bones['root'].matrix_local.to_3x3())
    for pb in ar.pose.bones: pb.rotation_mode = 'QUATERNION'
    ar['glow'] = 1.0; step = 2; ar.animation_data_create(); acts = {}
    for name, fn, T, loop in CLIPS:
        Q, root, ext, grow, glow, pos = solve(fn, T, loop); L = Q.copy(); k = np.arange(len(NAME)); w = PAR >= 0; L[:, w] = qm(qc(Q[:, PAR[w]]), Q[:, w]); L = qm(qm(np.broadcast_to(Mc, L.shape), L), np.broadcast_to(M, L.shape))
        for f in range(1, len(L)): L[f] *= np.where((L[f] * L[f - 1]).sum(-1, keepdims=True) < 0, -1, 1)
        fr = np.arange(0, len(L), step); fr = np.r_[fr, len(L) - 1] if fr[-1] != len(L) - 1 else fr; act = bpy.data.actions.new(name); act.use_fake_user = True; act.use_frame_range = True; act.frame_start, act.frame_end = 0, len(L) - 1; act.use_cyclic = loop
        slot = act.slots.new(id_type='OBJECT', name='Rig'); bag = act.layers.new('L').strips.new(type='KEYFRAME').channelbag(slot, ensure=True)
        def curve(path, i, v, grp):
            fc = bag.fcurves.new(path, index=i, group_name=grp); fc.keyframe_points.add(len(fr)); co = np.empty(len(fr) * 2, np.float32); co[::2] = fr; co[1::2] = v[fr]; fc.keyframe_points.foreach_set('co', co); fc.keyframe_points.foreach_set('interpolation', [1] * len(fr)); fc.update()
        for b, n in enumerate(NAME):
            for i in range(4): curve('pose.bones["%s"].rotation_quaternion' % n, i, L[:, b, i], n)
        loc = root @ R0
        for i in range(3): curve('pose.bones["root"].location', i, loc[:, i], 'root')
        if abs(grow - 1).max() > .01:
            for n in NAME:
                if n[0] in 'mc' and n[-1] == 'a':
                    for i in range(3): curve('pose.bones["%s"].scale' % n, i, grow, n)
        curve('["glow"]', 0, glow, 'fx'); acts[name] = act; tr = ar.animation_data.nla_tracks.new(); tr.name = name; st = tr.strips.new(name, 0, act); st.action_slot = slot; tr.mute = True
        if ext.max() > .01:
            for o in crystals:
                sk = o.data.shape_keys; sk.animation_data_create(); a2 = bpy.data.actions.new('%s_%s' % (name, o.name)); a2.use_fake_user = True; s2 = a2.slots.new(id_type='KEY', name='Key'); b2 = a2.layers.new('L').strips.new(type='KEYFRAME').channelbag(s2, ensure=True); fc = b2.fcurves.new('key_blocks["Extend"].value'); fc.keyframe_points.add(len(fr)); co = np.empty(len(fr) * 2, np.float32); co[::2] = fr; co[1::2] = ext[fr]; fc.keyframe_points.foreach_set('co', co); fc.update(); tr = sk.animation_data.nla_tracks.new(); tr.name = name; st = tr.strips.new(name, 0, a2); st.action_slot = s2; tr.mute = True
        lo = pos[:, :, 2].min(); log('동작', name, len(L), '프레임, 가장 낮은 뼈 z', round(float(lo), 2), '이음새', round(float(np.abs(Q[0] - Q[-2]).max()), 3) if loop else '')
    ar.animation_data.action = acts['Idle']; ar.animation_data.action_slot = acts['Idle'].slots[0]; SC.frame_start, SC.frame_end = 0, 240
