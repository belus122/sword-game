"""Export the light version of the cutscene for the browser game from LUNARIA_Cutscene.blend.
blender -b LUNARIA_Cutscene.blend --python export_realtime.py
Writes realtime/LUNARIA_Realtime.glb (geometry), realtime/LUNARIA_FlowerBloom.glb (one flower with its bloom animation), realtime/moon.jpg, realtime/lunaria_realtime.json,
and packs them into magma-sword/js/lunaria/lu-cut-data.js. The film project is only read, never saved."""
import base64, json, math, os, sys
import bpy, numpy as np
from mathutils import Vector as V, Matrix
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import LUNARIA_Environment as env
OUT = os.path.join(HERE, 'realtime'); os.makedirs(OUT, exist_ok=True); GAME = os.path.join(os.path.dirname(env.ROOT), 'magma-sword', 'js', 'lunaria'); S = bpy.context.scene; T = json.load(open(os.path.join(HERE, 'lunaria_timeline.json')))
rt = bpy.data.collections.new('RT'); S.collection.children.link(rt); mats = {}


def mat(n):
    if n not in mats: mats[n] = bpy.data.materials.new('RT_'+n)
    return mats[n]


def merge(name, items, matname, attrs=None, uv=True):
    """Join (mesh, matrix, extra) into one object; attrs: {name: (kind, fn(extra, world coords) -> array)}."""
    P, F, U, SM, SH, X, o = [], [], [], [], [], {k: [] for k in attrs or {}}, 0
    for me, M, ex in items:
        n = len(me.vertices); co = np.empty(n*3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3) @ np.array(M.to_3x3()).T+np.array(M.translation); P.append(co); F += [[o+i for i in p.vertices] for p in me.polygons]; SM += [p.use_smooth for p in me.polygons]; o += n
        if uv: u = np.empty(len(me.loops)*2); me.uv_layers[0].data.foreach_get('uv', u); U.append(u)
        a = me.attributes.get('sharp_edge'); sh = {e.key for e in me.edges if a and a.data[e.index].value}; SH += [(o-n+i, o-n+j) for i, j in sh]
        for k, (_, fn) in (attrs or {}).items(): X[k].append(fn(ex, co))
    me = bpy.data.meshes.new(name); me.from_pydata(np.concatenate(P).tolist(), [], F); me.polygons.foreach_set('use_smooth', SM); me.materials.append(mat(matname))
    if uv: me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.concatenate(U))
    if SH: s = {tuple(sorted(k)) for k in SH}; me.attributes.new('sharp_edge', 'BOOLEAN', 'EDGE').data.foreach_set('value', [tuple(sorted(e.vertices)) in s for e in me.edges])
    for k, (kind, _) in (attrs or {}).items(): me.attributes.new(k, kind, 'POINT').data.foreach_set('value' if kind == 'FLOAT' else 'vector', np.concatenate(X[k]).astype(np.float32).ravel())
    me.update(); ob = bpy.data.objects.new(name, me); rt.objects.link(ob); return ob


S.frame_set(1); obs = list(S.objects)
# --- sword: one mesh per material; every vertex knows when it is born and how it unfolds
def coord(kind, co): return co[:, 2] if kind == 'height' else -co[:, 2] if kind == 'down' else np.arctan2(np.abs(co[:, 0]), .98-co[:, 2])/math.radians(112)
def birth(o, co):
    w = o.get('rt_write'); return np.interp(coord(w['coord'], co), list(w['v']), list(w['t'])) if w else np.full(len(co), o['rt'][0])
three = lambda v: np.array((v[0], v[2], -v[1]))
groups = {}
for o in obs:
    if o.name.startswith('SWORD_') and o.type == 'MESH': groups.setdefault(o.data.materials[0].name.split('_')[1].split('.')[0], []).append(o)
for k, g in groups.items():
    merge('Sword_'+k, [(o.data, Matrix.Translation(o.location), o) for o in g], k, {
        '_BIRTH': ('FLOAT', birth), '_DUR': ('FLOAT', lambda o, co: np.full(len(co), 0. if 'rt_write' in o else o['rt'][1])),
        '_PIVOT': ('FLOAT_VECTOR', lambda o, co: np.tile(three(o.location), (len(co), 1))), '_FOLD': ('FLOAT_VECTOR', lambda o, co: np.tile(three(list(o['rt'])[2:5]) if 'rt' in o else np.zeros(3), (len(co), 1)))})
# --- garden, merged by material; a coarser island mesh
n = 84; S0 = 78; xs = np.linspace(-1, 1, n); xs = np.sign(xs)*np.abs(xs)**1.5*S0; me = bpy.data.meshes.new('i'); me.from_pydata([(x, y, env.ground_height(x, y)) for y in xs for x in xs], [], [(j*n+i, j*n+i+1, (j+1)*n+i+1, (j+1)*n+i) for j in range(n-1) for i in range(n-1)]); me.polygons.foreach_set('use_smooth', [True]*len(me.polygons))
I = Matrix(); named = lambda *p: [(o.data, o.matrix_world.copy(), None) for o in obs if o.type == 'MESH' and o.name.startswith(p)]
merge('Env_Earth', [(me, I, None)]+named('ENV_Ridge'), 'Earth', uv=False); merge('Env_Stone', named('ENV_Dais', 'ENV_Column', 'ENV_Arch'), 'Stone', uv=False); merge('Env_Lines', named('ENV_Lines'), 'Lines', uv=False)
merge('Env_Spire', named('ENV_Spire'), 'Spire', uv=False); gr = [o for o in obs if o.name.startswith('ENV_Grass')]; merge('Env_Grass', [(gr[0].data, I, None)], 'Spire', uv=False); AX = Matrix.Rotation(-math.pi/2, 4, 'X'); grass = [[(AX @ o.matrix_world @ AX.inverted())[r][c] for r in range(3) for c in range(4)] for o in gr[::2]]
hearts = [o for o in obs if o.name.startswith('FLOWER_') and o.name.endswith('_Heart') and '_far_' not in o.name]; merge('Env_Stem', [(o.data, o.matrix_world.copy(), None) for o in hearts], 'Stem', uv=False)
# --- petals: a few shared meshes; every instance is 12 matrix numbers + 6 timing numbers
kinds, inst = [], []
for o in obs:
    if o.name.startswith('FLOWER_') and 'rt' in o.keys() and o.type == 'MESH':
        kind = o.name.split('_')[1]; sz = (kind, round(o.data.vertices[-1].co.x, 2), o.data.materials[0].name)
        if sz not in kinds:
            kinds.append(sz); m = o.data.copy()
            if m.shape_keys: tmp = bpy.data.objects.new('t', m); tmp.shape_key_clear()
            merge(f'Petal_{len(kinds)-1}', [(m, I, None)], 'Petal')
        s = o.scale[0]; M = o.parent.matrix_world @ Matrix.Translation(o.location) @ Matrix.Rotation(o.rotation_euler[2], 4, 'Z') @ Matrix.Scale(s, 4); A = Matrix.Rotation(-math.pi/2, 4, 'X'); M3 = A @ M @ A.inverted(); inst.append([kinds.index(sz)]+[M3[r][c] for r in range(3) for c in range(4)]+list(o['rt']))
inst.sort(key=lambda x: x[0]); print('PETAL kinds', len(kinds), 'instances', len(inst))
# --- ritual rings, shard, flake
for o in obs:
    if o.name.startswith('VFX_Ring_'):
        for mi, m in enumerate(o.data.materials):
            fs = [p for p in o.data.polygons if p.material_index == mi]; vs = sorted({v for p in fs for v in p.vertices}); ix = {v: i for i, v in enumerate(vs)}; q = bpy.data.meshes.new('q'); q.from_pydata([o.data.vertices[v].co for v in vs], [], [[ix[v] for v in p.vertices] for p in fs]); merge(f'{o.name[4:]}_{m.name.split("_")[-1]}', [(q, I, None)], 'Ring', uv=False)
src = bpy.data.objects['VFX_Shard_000'].data; merge('Shard', [(src, I, None)], 'Shard', uv=False)
for o in S.objects: o.select_set(False)
for o in rt.objects: o.select_set(True)
glb = os.path.join(OUT, 'LUNARIA_Realtime.glb'); bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_yup=True, export_animations=False, export_attributes=True, export_image_format='NONE', export_extras=False)
def small_normals(path):
    """Store normals as signed bytes (KHR_mesh_quantization, read by three.js)."""
    import struct; d = open(path, 'rb').read(); n = struct.unpack_from('<I', d, 12)[0]; j = json.loads(d[20:20+n]); b = d[28+n:]; nr = {p['attributes']['NORMAL'] for m in j['meshes'] for p in m['primitives']}; out = bytearray(); view = {a['bufferView']: i for i, a in enumerate(j['accessors'])}
    for i, v in enumerate(j['bufferViews']):
        raw = b[v.get('byteOffset', 0):v.get('byteOffset', 0)+v['byteLength']]; a = view.get(i)
        if a in nr: x = np.frombuffer(raw, np.float32).reshape(-1, 3); q = np.zeros((len(x), 4), np.int8); q[:, :3] = np.round(np.clip(x, -1, 1)*127); raw = q.tobytes(); j['accessors'][a].update(componentType=5120, normalized=True); v['byteStride'] = 4
        out += b'\0'*(-len(out) % 4); v['byteOffset'] = len(out); v['byteLength'] = len(raw); out += raw
    out += b'\0'*(-len(out) % 4); j['buffers'][0]['byteLength'] = len(out)
    for k in ('extensionsUsed', 'extensionsRequired'): j[k] = sorted(set(j.get(k, []))|{'KHR_mesh_quantization'})
    s = json.dumps(j, separators=(',', ':')).encode(); s += b' '*(-len(s) % 4); open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28+len(s)+len(out))+struct.pack('<I4s', len(s), b'JSON')+s+struct.pack('<I4s', len(out), b'BIN\0')+out)
small_normals(glb)
# --- reusable flower with its own bloom clip (0..8 s)
fl = bpy.data.objects['FLOWER_mid_04']; keep = [fl]+list(fl.children); fl.location = (0, 0, 0); fl.rotation_euler = (0, 0, 0)
for o in S.objects: o.select_set(o in keep)
t0 = min(o['rt'][0] for o in keep if 'rt' in o.keys()); S.frame_start, S.frame_end = int(env.frame(t0-.3)), int(env.frame(t0+7)); S.frame_step = 1
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'LUNARIA_FlowerBloom.glb'), export_format='GLB', use_selection=True, export_yup=True, export_animations=True, export_animation_mode='SCENE', export_anim_scene_split_object=False, export_frame_step=6, export_image_format='JPEG')
# --- moon surface baked to one picture
mo = bpy.data.objects['ENV_Moon']; im = bpy.data.images.new('moon', 1024, 512); nt = mo.data.materials[0].node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); lk = bs.inputs['Emission Strength'].links[0]; shade = lk.from_node.inputs[0].links[0].from_node.inputs[0].links[0].from_socket; nt.links.new(shade, bs.inputs['Emission Strength'])
tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = im; nt.nodes.active = tx; S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = 4; S.render.threads_mode = 'FIXED'; S.render.threads = 6
for o in S.objects: o.select_set(o == mo)
bpy.context.view_layer.objects.active = mo; mo.hide_render = False; bpy.ops.object.bake(type='EMIT', margin=4); im.filepath_raw = os.path.join(OUT, 'moon.jpg'); im.file_format = 'JPEG'; im.save()
# --- numbers
R = lambda x: [R(i) for i in list(x)] if hasattr(x, '__iter__') or hasattr(x, 'to_list') and not isinstance(x, (str, dict)) else (round(float(x), 4) if not isinstance(x, str) else x)
P = [{k: R(v) for k, v in dict(p).items()} for p in S['rt_petals']]; st = list(S['rt_streams']); streams = [st[i:i+147] for i in range(0, len(st), 147)]
D = dict(T, petals=P, streams=R(streams), instCounts=[sum(1 for x in inst if x[0] == k) for k in range(len(kinds))], instKinds=[k[0] for k in kinds], moonAt=[env.MOON_AT[0], env.MOON_AT[2], -env.MOON_AT[1]], moonR=env.MOON_R)
json.dump(D, open(os.path.join(OUT, 'lunaria_realtime.json'), 'w'), separators=(',', ':'))
b64 = lambda b: base64.b64encode(b).decode(); rd = lambda f: open(os.path.join(OUT, f), 'rb').read(); pack = dict(glb=b64(rd('LUNARIA_Realtime.glb')), moon=b64(rd('moon.jpg')), grass=b64(np.array(grass, np.float32).tobytes()), inst=b64(np.array([x[1:] for x in inst], np.float32).tobytes()))
with open(os.path.join(GAME, 'lu-cut-data.js'), 'w', encoding='utf-8', newline='\n') as f: f.write('/* generated by lunaria/cutscene/export_realtime.py */\nwindow.LUNARIA_CUT = '+json.dumps(D, separators=(',', ':'))[:-1]+','+json.dumps(pack)[1:]+';\n')
tri = {o.name: sum(len(p.vertices)-2 for p in o.data.polygons) for o in rt.objects}; print('TRIS', tri, 'static', sum(v for k, v in tri.items() if not k.startswith('Petal'))); print('EXPORTED', {f: round(os.path.getsize(os.path.join(OUT, f))/1e6, 2) for f in os.listdir(OUT)}, 'game data', round(os.path.getsize(os.path.join(GAME, 'lu-cut-data.js'))/1e6, 2), 'MB')
