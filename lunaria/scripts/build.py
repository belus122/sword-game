"""Build LUNARIA from nothing.
blender -b --factory-startup --python scripts/build.py -- [--render CAM_Full,CAM_Guard|all] [--scale 50] [--samples 64] [--no-export]"""
import argparse, os, sys, time
import bpy
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import lunaria_geometry as geo, lunaria_materials as mat, lunaria_effects as fx, lunaria_scene as scn

a = argparse.ArgumentParser(); a.add_argument('--render', default=''); a.add_argument('--scale', type=int, default=100); a.add_argument('--samples', type=int, default=128); a.add_argument('--no-export', action='store_true'); a.add_argument('--out', default=os.path.join(ROOT, 'renders'))
A = a.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
bpy.ops.wm.read_homefile(use_empty=True) if False else [bpy.data.objects.remove(o) for o in list(bpy.data.objects)]
for c in list(bpy.data.collections): bpy.data.collections.remove(c)
def coll(n): c = bpy.data.collections.new(n); bpy.context.scene.collection.children.link(c); return c
bpy.context.scene.name = 'LUNARIA'; C = {n: coll(n) for n in ('LUNARIA_Weapon', 'LUNARIA_FX', 'LUNARIA_Stage', 'LUNARIA_Lights', 'LUNARIA_Cameras')}
M = mat.all_materials(); root, parts = geo.make_weapon(M, C['LUNARIA_Weapon']); fx.make_effects(M, C['LUNARIA_FX'])
scn.make_stage(M, C['LUNARIA_Stage']); scn.make_lights(C['LUNARIA_Lights']); scn.make_cameras(C['LUNARIA_Cameras']); scn.setup_render(A.samples)
for p in parts: p.data.calc_loop_triangles(); print('PART', p.name, len(p.data.loop_triangles), 'tris', len(p.data.materials), 'materials')
if not A.no_export:
    import lunaria_export; lunaria_export.run(ROOT)
for n in (list(scn.CAMERAS) if A.render == 'all' else [x for x in A.render.split(',') if x]):
    t = time.time(); scn.render(n, os.path.join(A.out, n.replace('CAM_', 'LUNARIA_')+'.png'), A.scale); print('RENDERED', n, round(time.time()-t, 1), 's')
