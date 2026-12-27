"""Presentation: moonlit winter garden, lights, cameras, render settings. None of this is exported."""
import math
import bpy
from mathutils import Vector as V, Matrix
from lunaria_geometry import Builder, flower, TAU

FLOOR = -2.05
CAMERAS = {   # name: (position, target, lens, resolution)
    'CAM_Full': ((1.25, -10.6, 1.35), (.12, 0, 1.27), 58, (1080, 1350)),
    'CAM_Front': ((0, -11, 1.12), (0, 0, 1.27), 60, (800, 1350)),
    'CAM_Side': ((11, 0, 1.12), (0, 0, 1.27), 60, (800, 1350)),
    'CAM_Rear': ((-1.6, 10.8, 1.3), (0, 0, 1.27), 60, (800, 1350)),
    'CAM_Blade': ((1.35, -3.3, 2.75), (0, 0, 2.15), 58, (1000, 1250)),
    'CAM_Guard': ((.95, -3.1, .62), (0, 0, .33), 50, (1250, 1000)),
    'CAM_Pommel': ((.75, -2.2, -1.25), (0, 0, -.98), 60, (1000, 1000)),
}


def nodes(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; return m, m.node_tree, m.node_tree.nodes['Principled BSDF']


def moon(coll):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=2.35, location=(2.15, 11, 3.9)); o = bpy.context.object; o.name = 'STAGE_Moon'
    for c in o.users_collection: c.objects.unlink(o)
    coll.objects.link(o); o.data.polygons.foreach_set('use_smooth', [True]*len(o.data.polygons)); m, nt, P = nodes('STAGE_Moon'); N, L = nt.nodes, nt.links
    co = N.new('ShaderNodeTexCoord'); mix = None
    big = N.new('ShaderNodeTexNoise'); big.inputs['Scale'].default_value = .55; big.inputs['Detail'].default_value = 14; big.inputs['Roughness'].default_value = .62; L.new(co.outputs['Object'], big.inputs['Vector'])
    r = N.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .36; r.color_ramp.elements[0].color = (.20, .11, .46, 1); r.color_ramp.elements[1].position = .64; r.color_ramp.elements[1].color = (.80, .72, 1, 1); L.new(big.outputs[0], r.inputs[0])
    vo = N.new('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 3.4; L.new(co.outputs['Object'], vo.inputs['Vector'])
    cr = N.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].color = (.72, .72, .72, 1); cr.color_ramp.elements[1].color = (1, 1, 1, 1); cr.color_ramp.elements[1].position = .16; e = cr.color_ramp.elements.new(.12); e.color = (1.0, 1, 1, 1); L.new(vo.outputs['Distance'], cr.inputs[0])
    mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1; L.new(r.outputs[0], mx.inputs[6]); L.new(cr.outputs[0], mx.inputs[7])
    L.new(mx.outputs[2], P.inputs['Emission Color']); P.inputs['Emission Strength'].default_value = .95; P.inputs['Base Color'].default_value = (0, 0, 0, 1); P.inputs['Roughness'].default_value = 1; P.inputs['Specular IOR Level'].default_value = 0; o.data.materials.append(m)


def halo(coll):
    me = bpy.data.meshes.new('STAGE_MoonHalo'); r = 6; me.from_pydata([(-r, 0, -r), (r, 0, -r), (r, 0, r), (-r, 0, r)], [], [(0, 1, 2, 3)]); o = bpy.data.objects.new('STAGE_MoonHalo', me); o.location = (2.15, 13.5, 3.9); coll.objects.link(o)
    m, nt, P = nodes('STAGE_MoonHalo'); N, L = nt.nodes, nt.links; co = N.new('ShaderNodeTexCoord'); ln = N.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; L.new(co.outputs['Object'], ln.inputs[0])
    mr = N.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHERSTEP'; [setattr(mr.inputs[i], 'default_value', v) for i, v in ((1, 1.9), (2, 5.6), (3, .42), (4, 0))]; L.new(ln.outputs['Value'], mr.inputs[0])
    em = N.new('ShaderNodeEmission'); em.inputs[0].default_value = (.24, .12, .85, 1); L.new(mr.outputs[0], em.inputs[1]); ad = N.new('ShaderNodeAddShader'); L.new(em.outputs[0], ad.inputs[0]); L.new(N.new('ShaderNodeBsdfTransparent').outputs[0], ad.inputs[1])
    L.new(ad.outputs[0], next(n for n in N if n.type == 'OUTPUT_MATERIAL').inputs[0]); me.materials.append(m)


def make_stage(mats, coll):
    w = bpy.context.scene.world or bpy.data.worlds.new('World'); bpy.context.scene.world = w; w.use_nodes = True; bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (.004, .003, .018, 1); bg.inputs[1].default_value = 1.0
    moon(coll); halo(coll)
    me = bpy.data.meshes.new('STAGE_Water'); s = 40; me.from_pydata([(-s, -s, FLOOR), (s, -s, FLOOR), (s, s, FLOOR), (-s, s, FLOOR)], [], [(0, 1, 2, 3)]); o = bpy.data.objects.new('STAGE_Water', me); coll.objects.link(o)
    m, nt, P = nodes('STAGE_Water'); P.inputs['Base Color'].default_value = (.006, .005, .022, 1); P.inputs['Roughness'].default_value = .10; N, L = nt.nodes, nt.links
    co = N.new('ShaderNodeTexCoord'); wv = N.new('ShaderNodeTexWave'); wv.wave_type = 'RINGS'; wv.rings_direction = 'SPHERICAL'; wv.inputs['Scale'].default_value = .55; wv.inputs['Distortion'].default_value = 1.6; L.new(co.outputs['Object'], wv.inputs['Vector'])
    bp = N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .10; bp.inputs['Distance'].default_value = .12; L.new(wv.outputs[1], bp.inputs['Height']); L.new(bp.outputs[0], P.inputs['Normal']); me.materials.append(m)
    for i, (x, y, z, sc, tx, ty) in enumerate(((-3.0, 4.2, 1.9, 2.5, -.25, .35), (-2.35, 1.9, -1.35, 1.35, -.55, .22), (2.5, 2.3, -1.45, 1.45, -.6, -.25), (3.9, 5.6, -1.0, 1.9, -.5, -.3), (-4.6, 6.4, -.6, 2.0, -.5, .4))):      # garden blooms
        b = Builder(); flower(b, (0, 0, 0), (0, -1, 0), ((9, .06, .74, .16, .15, -.30, 0, 0, 'FrostCrystal'), (8, .05, .56, .135, .50, -.45, .03, .5, 'FrostCrystal'), (7, .04, .40, .10, .85, -.4, .05, 0, 'FrostCrystal'), (5, .03, .27, .07, 1.2, -.2, .06, .5, 'Iridescent'))); b.gem((0, -.12, 0), .055, .06, 'Gem', 8, '-Y')
        o = b.build(f'STAGE_Bloom_{i}', mats, coll); o.location = (x, y, z); o.scale = (sc,)*3; o.rotation_euler = (tx, 0, ty)
    fog = bpy.data.meshes.new('STAGE_Mist'); q = 9
    fog.from_pydata([(x*q, 5+y*q, FLOOR+.02 if z < 0 else 8) for z in (-1, 1) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    o = bpy.data.objects.new('STAGE_Mist', fog); coll.objects.link(o); m = bpy.data.materials.new('STAGE_Mist'); m.use_nodes = True; nt = m.node_tree; nt.nodes.remove(nt.nodes['Principled BSDF']); v = nt.nodes.new('ShaderNodeVolumePrincipled'); v.inputs['Density'].default_value = .0022; v.inputs['Color'].default_value = (.55, .45, 1, 1)
    nt.links.new(v.outputs[0], next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL').inputs['Volume']); fog.materials.append(m)


def look(o, target): o.rotation_euler = (V(target)-o.location).to_track_quat('-Z', 'Y').to_euler()


def make_lights(coll):
    for name, at, to, size, power, col in (
            ('LIGHT_Key', (-3.6, -5.2, 4.8), (0, 0, 1), 3.4, 250, (.86, .84, 1)), ('LIGHT_MoonRim', (3.6, 4.6, 4.2), (0, 0, 1.2), 2.6, 620, (.58, .42, 1)),
            ('LIGHT_RimLeft', (-3.4, 3.6, 1.0), (0, 0, .8), 1.8, 300, (.40, .52, 1)), ('LIGHT_StripFront', (2.7, -4.6, .6), (0, 0, .9), 1.8, 130, (.80, .72, 1)), ('LIGHT_Garden', (0, .5, 7), (0, 4.5, -1), 3, 520, (.62, .50, 1))):
        d = bpy.data.lights.new(name, 'AREA'); d.shape = 'RECTANGLE'; d.size = size; d.size_y = size*2; d.energy = power; d.color = col; o = bpy.data.objects.new(name, d); o.location = at; look(o, to); o.visible_camera = False; o.visible_volume_scatter = False; o.light_linking.receiver_collection = None if 'Garden' in name else bpy.data.collections['LUNARIA_Weapon']; coll.objects.link(o)


def make_cameras(coll):
    for n, (at, to, lens, res) in CAMERAS.items():
        d = bpy.data.cameras.new(n); d.lens = lens; d.sensor_fit = 'VERTICAL'; d.sensor_height = 36 if n not in () else 24; o = bpy.data.objects.new(n, d); o.location = at; look(o, to); coll.objects.link(o)
        if n in ('CAM_Full', 'CAM_Front', 'CAM_Side', 'CAM_Rear'): d.lens = lens
        if n == 'CAM_Rear': d.clip_start = 8.2      # skip the garden blooms standing between this camera and the sword
    bpy.context.scene.camera = bpy.data.objects['CAM_Full']


def setup_render(samples=128):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences
    try: p.compute_device_type = 'OPTIX'; p.get_devices(); [setattr(d, 'use', d.type == 'OPTIX') for d in p.devices]; s.cycles.device = 'GPU'
    except TypeError: s.cycles.device = 'CPU'
    s.cycles.samples = samples; s.cycles.use_denoising = True; s.cycles.transparent_max_bounces = 16; s.cycles.max_bounces = 8; s.cycles.sample_clamp_indirect = 4
    s.view_settings.view_transform = 'Khronos PBR Neutral'; s.view_settings.look = 'None'; s.frame_end = 240; s.render.fps = 24
    ng = bpy.data.node_groups.new('LUNARIA_Glow', 'CompositorNodeTree'); s.compositing_node_group = ng; ng.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')      # restrained bloom
    rl, gl, out = ng.nodes.new('CompositorNodeRLayers'), ng.nodes.new('CompositorNodeGlare'), ng.nodes.new('NodeGroupOutput')
    for k, v in (('Type', 'Bloom'), ('Threshold', 1.1), ('Strength', .35), ('Size', .45)):
        if k in gl.inputs: gl.inputs[k].default_value = v
    ng.links.new(rl.outputs['Image'], gl.inputs['Image']); ng.links.new(gl.outputs['Image'], out.inputs[0])


def render(cam, path, scale=100, samples=None, frame=1):
    s = bpy.context.scene; s.camera = bpy.data.objects[cam]; s.render.resolution_x, s.render.resolution_y = CAMERAS[cam][3]; s.render.resolution_percentage = scale
    if samples: s.cycles.samples = samples
    s.frame_set(frame); s.render.filepath = path; s.render.image_settings.file_format = 'PNG'; bpy.ops.render.render(write_still=True)
