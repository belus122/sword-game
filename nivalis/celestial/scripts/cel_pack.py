"""cel_pack.py — 게임용 묶음을 만든다. cel_export.py 의 raw.glb 에서 갈기 · 깃 · 띠의 동작을 덜어내고(게임은 실시간 용수철로 움직인다) 법선 · 가중치 · 색 · 회전을 작은 정수로 바꾼 뒤
   텍스처, 손 모델과 함께 magma-sword/js/nivalis/nv-dragon-data.js 하나로 쓴다.      python nivalis/celestial/scripts/cel_pack.py"""
import base64, io, json, os, struct
import numpy as np
from PIL import Image
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); NV = os.path.dirname(R); CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}; CODE = {v: k for k, v in CT.items()}
def read(p):
    d = open(p, 'rb').read(); n = struct.unpack('<I', d[12:16])[0]; return json.loads(d[20:20 + n]), d[28 + n:]
def shrink(src, dst):
    J, B = read(src)
    def get(i):
        a = J['accessors'][i]
        if 'sparse' in a:                                       # 바뀐 점만 적힌 자료(결정이 자라는 모양)
            q = a['sparse']; c = NC[a['type']]; x = np.zeros((a['count'], c), np.float32); vi, vv = J['bufferViews'][q['indices']['bufferView']], J['bufferViews'][q['values']['bufferView']]
            k = np.frombuffer(B, CT[q['indices']['componentType']], q['count'], vi.get('byteOffset', 0) + q['indices'].get('byteOffset', 0)); x[k] = np.frombuffer(B, np.float32, q['count'] * c, vv.get('byteOffset', 0) + q['values'].get('byteOffset', 0)).reshape(-1, c); return x, a
        a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; t = CT[a['componentType']]; c = NC[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride', 0)
        if st and st != c * np.dtype(t).itemsize: x = np.stack([np.frombuffer(B, t, c, o + st * k) for k in range(a['count'])])
        else: x = np.frombuffer(B, t, a['count'] * c, o).reshape(a['count'], c)
        if a.get('normalized'): x = x.astype(np.float32) / np.iinfo(t).max
        return x, a
    acc, views, blob, memo = [], [], bytearray(), {}
    def put(x, typ, norm=False, target=None, mm=False):
        while len(blob) % 4: blob.append(0)
        v = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': x.nbytes}
        if target: v['target'] = target
        blob.extend(x.tobytes()); views.append(v); a = {'bufferView': len(views) - 1, 'componentType': CODE[x.dtype.type], 'count': len(x), 'type': typ}
        if norm: a['normalized'] = True
        if mm: a['min'], a['max'] = [float(q) for q in x.min(0)], [float(q) for q in x.max(0)]
        acc.append(a); return len(acc) - 1
    def once(i, f):
        if i not in memo: memo[i] = f(i)
        return memo[i]
    p4 = lambda x, f=0: np.c_[x, np.full((len(x), 4 - x.shape[1]), f, x.dtype)] if x.shape[1] < 4 else x
    def attr(n):
        def f(i):
            x, a = get(i)
            if n == 'POSITION': return put(x.astype(np.float32), 'VEC3', mm=True, target=34962)
            if n == 'NORMAL': q = np.clip(np.round(p4(x) * 127), -127, 127).astype(np.int8); k = put(q, 'VEC3', True, 34962); views[acc[k]['bufferView']]['byteStride'] = 4; return k
            if n.startswith('COLOR'): return put(np.clip(np.round(p4(x[:, :3], 1) * 255), 0, 255).astype(np.uint8), 'VEC4', True, 34962)
            if n.startswith('JOINTS'): return put(x.astype(np.uint8), 'VEC4', target=34962)
            if n.startswith('WEIGHTS'): q = np.round(x / x.sum(1, keepdims=True) * 255).astype(int); q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1); return put(q.astype(np.uint8), 'VEC4', True, 34962)
            return put(x.astype(np.float32), a['type'], target=34962)
        return f
    for m in J['meshes']:
        for p in m['primitives']:
            p['attributes'] = {n: once(i, attr(n)) for n, i in p['attributes'].items() if not n.startswith('TANGENT')}; ix, _ = get(p['indices']); p['indices'] = put(ix.astype(np.uint16 if ix.max() < 65535 else np.uint32), 'SCALAR', target=34963)
            for t in p.get('targets', []):
                for n in list(t): t[n] = once(t[n], attr('POSITION'))
    for s in J['skins']: s['inverseBindMatrices'] = put(get(s['inverseBindMatrices'])[0].astype(np.float32), 'MAT4')
    name = [n.get('name', '') for n in J['nodes']]; tot = 0
    for A in J['animations']:
        ch, sm = [], []
        for c in A['channels']:
            t = c['target']; n = name[t['node']]
            if t['path'] in ('scale', 'weights') or n[0] in 'mcwf' or n.startswith('eye') or (t['path'] == 'translation' and n != 'root'): continue
            s = A['samplers'][c['sampler']]; x, a = get(s['output']); o = once(('o', s['output']), lambda _: put(np.round(x * 32767).astype(np.int16), 'VEC4', True) if t['path'] == 'rotation' else put(x.astype(np.float32), 'VEC3')); i = once(('i', s['input']), lambda _: put(get(s['input'])[0].astype(np.float32), 'SCALAR', mm=True)); sm.append({'input': i, 'output': o, 'interpolation': 'LINEAR'}); ch.append({'sampler': len(sm) - 1, 'target': t}); tot += 1
        A['channels'], A['samplers'] = ch, sm
    J['materials'] = [{'name': m['name']} for m in J['materials']]
    for k in ('textures', 'images', 'samplers', 'extensionsUsed', 'extensionsRequired'): J.pop(k, None)
    J['extensionsUsed'] = J['extensionsRequired'] = ['KHR_mesh_quantization']; J['accessors'], J['bufferViews'], J['buffers'] = acc, views, [{'byteLength': len(blob)}]
    j = json.dumps(J, separators=(',', ':'), ensure_ascii=False).encode(); j += b' ' * (-len(j) % 4); blob.extend(b'\0' * (-len(blob) % 4)); d = struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(blob)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob); open(dst, 'wb').write(d); print('동작 채널', tot, [(a['name'], len(a['channels'])) for a in J['animations']], len(d))
raw, game = os.path.join(R, 'NIVALIS_CELESTIAL_raw.glb'), os.path.join(R, 'NIVALIS_CELESTIAL_GAME.glb')
if os.path.exists(raw): shrink(raw, game)
b = lambda x: base64.b64encode(x).decode(); f = lambda n: b(open(n, 'rb').read())
def tex(n, size, q): o = io.BytesIO(); Image.open(os.path.join(R, 'textures', n + '.png')).convert('RGB').resize((size, size) if n[:4] != 'leaf' else (size // 2, size), Image.LANCZOS).save(o, 'WEBP', quality=q, method=6); return 'data:image/webp;base64,' + b(o.getvalue())
d = {'glb': f(game), 'hand': f(os.path.join(NV, 'HAND.glb')), 'headN': tex('head_normal', 1024, 90), 'headC': tex('head_color', 1024, 88), 'headG': tex('head_glow', 512, 80), 'bodyN': tex('body_normal', 512, 88), 'bodyM': tex('body_mask', 512, 85), 'leafN': tex('leaf_normal', 256, 85), 'leafC': tex('leaf_color', 256, 85), 'leafG': tex('leaf_glow', 256, 85), 'eyeC': tex('eye_color', 256, 90)}
out = os.path.join(NV, '..', 'magma-sword', 'js', 'nivalis', 'nv-dragon-data.js'); open(out, 'w', encoding='utf8').write('/* generated by nivalis/celestial/scripts/cel_pack.py */\nwindow.NIVALIS_DATA = {' + ', '.join('"%s": "%s"' % x for x in d.items()) + '};\n'); print({k: len(v) for k, v in d.items()}, os.path.getsize(out))
