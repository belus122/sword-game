"""cel_export.py — NIVALIS_CELESTIAL.blend → GLB. LOD 별 단독 파일 3개(재질 · 텍스처 · 동작 포함)와 게임용 원본 하나(LOD 3단계가 한 뼈대를 쓴다)
   blender -b nivalis/celestial/NIVALIS_CELESTIAL.blend --python nivalis/celestial/scripts/cel_export.py -- 0|1|2|game"""
import bpy, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); which = sys.argv[-1]; ar = bpy.data.objects['Rig']; ar.animation_data.action = None
for o in bpy.data.objects: o.hide_set(False); o.hide_render = False; o.select_set(o is ar or (o.type == 'MESH' and (which == 'game' or o.name.endswith('_L' + which))))
for o in list(bpy.data.objects):
    if o.type == 'MESH' and not o.select_get(): bpy.data.objects.remove(o)
for t in ar.animation_data.nla_tracks: t.mute = False
for k in bpy.data.shape_keys:
    for t in (k.animation_data.nla_tracks if k.animation_data else []): t.mute = False
game = which == 'game'; out = os.path.join(ROOT, 'NIVALIS_CELESTIAL_%s.glb' % ('raw' if game else 'LOD' + which)); want = dict(filepath=out, export_format='GLB', use_selection=True, export_skins=True, export_yup=True, export_animations=True, export_animation_mode='NLA_TRACKS', export_frame_step=2, export_force_sampling=True, export_optimize_animation_size=True, export_anim_slide_to_zero=True, export_def_bones=False, export_morph=True, export_morph_normal=False, export_morph_animation=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_materials='EXPORT', export_image_format='NONE' if game else 'WEBP', export_image_quality=88, export_texcoords=True, export_normals=True, export_influence_nb=4)
ok = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}; print('CEL 없는 옵션', [k for k in want if k not in ok]); bpy.ops.export_scene.gltf(**{k: v for k, v in want.items() if k in ok}); print('CEL', out, os.path.getsize(out))
