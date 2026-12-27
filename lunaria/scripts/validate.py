"""Checks the saved .blend and the exported GLBs. Exit code 1 if anything fails.
blender -b --factory-startup --python scripts/validate.py"""
import json, os, struct, sys
import bpy, bmesh
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); bad = []
def check(ok, text): print('PASS' if ok else 'FAIL', text); ok or bad.append(text)
PARTS = ('Blade', 'Guard', 'Grip', 'Pommel')

bpy.ops.wm.open_mainfile(filepath=os.path.join(ROOT, 'LUNARIA.blend')); O = bpy.data.objects
check(all(p in O for p in PARTS), 'blend: Blade, Guard, Grip, Pommel exist'); check(len([o for o in O if o.type == 'CAMERA']) >= 6, 'blend: at least 6 cameras')
total = 0
for p in PARTS:
    o = O[p]; bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update()
    nm, deg, loose = sum(not e.is_manifold for e in bm.edges), sum(f.calc_area() < 1e-9 for f in bm.faces), sum(not v.link_faces for v in bm.verts)
    total += len(bm.calc_loop_triangles()); check(nm == 0 and deg == 0 and loose == 0, f'{p}: closed mesh (non-manifold {nm}, zero-area {deg}, loose {loose})')
    check(bm.calc_volume(signed=True) > 0, f'{p}: normals face outward'); bm.free()
    check(all(m for m in o.data.materials) and len(o.data.uv_layers) == 1, f'{p}: materials and UVs present')
    check(all(abs(v) < 1e-6 for v in o.location) and all(abs(v-1) < 1e-6 for v in o.scale), f'{p}: origin at guard centre, scale 1')
check(total <= 50000, f'weapon triangles {total} <= 50000')
pts = [v.co for v in O['Blade'].data.vertices]; check(abs(max(v.x for v in pts)+min(v.x for v in pts)) < .02, 'blade is symmetrical left/right')

def glb(f):
    d = open(os.path.join(ROOT, f), 'rb').read(); assert d[:4] == b'glTF' and struct.unpack_from('<I', d, 8)[0] == len(d); return json.loads(d[20:20+struct.unpack_from('<I', d, 12)[0]]), len(d)
for f, mb in (('LUNARIA.glb', 6), ('LUNARIA_FX.glb', 3)):
    j, size = glb(f); names = [n.get('name') for n in j['nodes']]; prim = sum(len(j['meshes'][n['mesh']]['primitives']) for n in j['nodes'] if 'mesh' in n)
    check(size < mb*1e6, f'{f}: {size/1e6:.2f} MB < {mb} MB'); check(all('material' in p for m in j['meshes'] for p in m['primitives']), f'{f}: every primitive has a material'); print('INFO', f, 'draw calls', prim, '| materials', len(j['materials']), '| images', len(j.get('images', [])), '|', j.get('extensionsUsed'))
    if f == 'LUNARIA.glb': check(all(p in names for p in PARTS), f'{f}: part names kept'); check(not any('FX' in (n or '') or 'STAGE' in (n or '') for n in names), f'{f}: no effects or stage objects'); check(prim <= 20, f'{f}: draw calls {prim} <= 20')
    else: check(len(j.get('animations', [])) >= 1, f'{f}: animation exported')
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'LUNARIA.glb'))
co = [o.matrix_world @ v.co for o in bpy.data.objects if o.type == 'MESH' for v in o.data.vertices]; z = [c.z for c in co]
check(4 < max(z) < 4.4 and -1.8 < min(z) < -1.5, f're-import: blade up, height {min(z):.2f} .. {max(z):.2f}'); print('RESULT', 'FAILED '+str(len(bad)) if bad else 'ALL PASSED'); sys.exit(1 if bad else 0)
