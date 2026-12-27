"""LUNARIA materials. Textures are painted with numpy, saved as PNG and used by Principled BSDF only,
so what Blender renders is also what glTF can carry."""
import os
import bpy, numpy as np

TEX = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures')


def ss(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)
def mix(a, b, t): return np.asarray(a)*(1-t[..., None])+np.asarray(b)*t[..., None]


def noise(h, w, cells, seed, octaves=4):
    """Tileable value noise, 0..1."""
    r = np.random.default_rng(seed); out = np.zeros((h, w)); amp = 1; tot = 0
    for o in range(octaves):
        cy, cx = cells[0]*2**o, cells[1]*2**o; g = r.random((cy, cx))
        y, x = np.arange(h)/h*cy, np.arange(w)/w*cx; yi, xi = y.astype(int), x.astype(int); fy, fx = y-yi, x-xi
        fy, fx = (fy*fy*(3-2*fy))[:, None], (fx*fx*(3-2*fx))[None]
        a, b = g[yi % cy][:, xi % cx], g[yi % cy][:, (xi+1) % cx]; c, d = g[(yi+1) % cy][:, xi % cx], g[(yi+1) % cy][:, (xi+1) % cx]
        out += amp*((a*(1-fx)+b*fx)*(1-fy)+(c*(1-fx)+d*fx)*fy); tot += amp; amp *= .5
    return out/tot


def cells(h, w, n, seed):
    """Tileable Voronoi: (distance to the border, id value) — reads as fractures inside a crystal."""
    r = np.random.default_rng(seed); p = r.random((n, 2)); val = r.random(n); y, x = np.mgrid[0:h, 0:w]; y, x = y/h, x/w
    d1 = np.full((h, w), 9.); d2 = d1.copy(); idv = np.zeros((h, w))
    for (py, px), v in zip(p, val):
        dy, dx = np.abs(y-py), np.abs(x-px); d = np.hypot(np.minimum(dy, 1-dy)*2.2, np.minimum(dx, 1-dx))
        near = d < d1; d2 = np.where(near, d1, np.minimum(d2, d)); idv = np.where(near, v, idv); d1 = np.where(near, d, d1)
    return d2-d1, idv


def normal(hm, k):
    gx = (np.roll(hm, -1, 1)-np.roll(hm, 1, 1))*k; gy = (np.roll(hm, -1, 0)-np.roll(hm, 1, 0))*k
    n = np.dstack([-gx, -gy, np.ones_like(hm)]); n /= np.linalg.norm(n, axis=2, keepdims=True); return n*.5+.5


def save(name, rgb, data=False):
    h, w = rgb.shape[:2]; a = np.ones((h, w, 4), np.float32); a[..., :rgb.shape[2]] = np.clip(rgb, 0, 1)
    im = bpy.data.images.new(name, w, h, alpha=rgb.shape[2] == 4); im.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    im.pixels.foreach_set(a.ravel()); im.filepath_raw = os.path.join(TEX, name+'.png'); im.file_format = 'PNG'; im.save(); im.pack(); return im


def orm(rough, metal=None): return np.dstack([np.ones_like(rough), rough, np.zeros_like(rough) if metal is None else metal])


def textures():
    os.makedirs(TEX, exist_ok=True); T = {}
    # --- petal: u across (0.5 = midrib), v from base to tip. Violet heart -> lavender -> pearl tip
    H, W = 512, 256; v, u = np.mgrid[0:H, 0:W]; v, u = v/(H-1), u/(W-1); e = np.abs(u-.5)*2; n = noise(H, W, (8, 4), 3)
    k = np.clip(ss(.02, .80, v+(n-.5)*.16)+.42*ss(.45, 1, e), 0, 1)
    c = mix((.21, .10, .52), (.50, .36, .93), ss(0, .55, k)); c = c*(1-ss(.50, 1.05, k)[..., None])+np.array((.95, .94, 1.))*ss(.50, 1.05, k)[..., None]
    vein = np.zeros((H, W))
    for s in range(1, 8): vein = np.maximum(vein, np.exp(-((e-(v-.09*s)*1.7)/.030)**2)*(v > .09*s)*(1-ss(.55, 1, e)))
    rib = np.exp(-(e/.045)**2)*(1-ss(.7, 1, v)); vein = np.maximum(vein*.6, rib); fr = noise(H, W, (48, 24), 5, 3)
    c = c*(1-.16*vein[..., None])+np.array((.80, .74, 1.))*.16*vein[..., None]+(fr[..., None]-.5)*.07
    T['petal'] = save('petal_basecolor', c)
    glow = .10+.45*np.exp(-((v-.10)/.22)**2)+.22*ss(.55, 1, e)*ss(.12, .6, v)+.95*ss(.86, .99, e)*ss(.06, .4, v)+.30*vein+.30*ss(.72, 1, v)
    T['petal_e'] = save('petal_emission', mix((.34, .14, .98), (.72, .62, 1.), ss(.20, .95, v))*glow[..., None])
    T['petal_n'] = save('petal_normal', normal(fr*.5+vein*.9+noise(H, W, (10, 5), 9)*1.4, 3.0), True)
    # --- blade crystal: internal fractures, brighter toward the channel (u=0)
    H, W = 512, 256; v, u = np.mgrid[0:H, 0:W]; u = u/(W-1); d, idv = cells(H, W, 26, 11); crack = np.exp(-(d/.012)**2); n = noise(H, W, (6, 3), 12)
    c = mix((.20, .09, .50), (.50, .36, .92), np.clip(idv*.65+n*.45, 0, 1)); c += crack[..., None]*np.array((.22, .20, .16)); T['crystal'] = save('crystal_basecolor', c)
    T['crystal_e'] = save('crystal_emission', np.array((.42, .24, 1.))*(.10+.55*(1-u)**2.2+.20*idv*n+.30*crack)[..., None])
    # --- silver: scroll engraving (tileable), tarnish in the recesses
    S = 512; y, x = np.mgrid[0:S, 0:S]/S; hm = np.zeros((S, S)); w = .028
    for o in (0, .5):
        cx = .25+o; sway = cx+.13*np.sin(2*np.pi*(y+o)); hm = np.maximum(hm, np.exp(-((x-sway)/w)**2))
        for q, sg in ((.25, 1), (.75, -1)):
            yy = (q-o) % 1; dx, dy = (x-(cx-sg*.02)+.5) % 1-.5, (y-yy+.5) % 1-.5; r = np.hypot(dx, dy); a = np.arctan2(dy, dx)
            hm = np.maximum(hm, np.exp(-((r-(.035+.013*(a+np.pi)))/.013)**2)*(r < .13)); hm = np.maximum(hm, np.exp(-(r/.022)**2))
    fine = noise(S, S, (64, 64), 21, 3); wear = noise(S, S, (5, 5), 22, 5)
    c = np.array((.93, .93, .98))*(1-.42*hm[..., None])+(wear[..., None]-.5)*.10; T['silver'] = save('silver_basecolor', c)
    T['silver_o'] = save('silver_orm', orm(.24+.20*hm+.16*wear+.05*fine, np.full((S, S), .88)), True); T['silver_n'] = save('silver_normal', normal(-hm*2.2+fine*.10, 2.0), True)
    # --- pearl edge: petal chain engraved on the flat (u .55-.9), clean bevel outside
    H, W = 512, 256; v, u = np.mgrid[0:H, 0:W]; v, u = v/H, u/(W-1); band = ss(.50, .55, u)*(1-ss(.93, .97, u)); ph = (v*2) % 1
    leaf = np.abs((u-.74)/.15)-np.sin(np.pi*ph)**.8*(1-.35*ph); g = np.exp(-(leaf/.13)**2)*band+np.exp(-((u-.52)/.012)**2)+.7*np.exp(-((u-.74)/.012)**2)*band*(ph > .2)
    g = np.clip(g, 0, 1); n = noise(H, W, (6, 4), 31, 5); brush = noise(H, W, (4, 128), 32, 2)
    c = mix((.93, .91, .98), (.80, .76, .97), n); c = c*(1-.45*g[..., None])+np.array((.42, .30, .80))*.45*g[..., None]; T['pearl'] = save('pearl_basecolor', c)
    T['pearl_o'] = save('pearl_orm', orm(.20+.16*g+.10*n+.05*brush, .42-.2*g), True); T['pearl_n'] = save('pearl_normal', normal(-g*1.8+brush*.12, 1.8), True)
    # --- ribbon (aurora / trails): RGBA, soft on every side
    H, W = 256, 64; v, u = np.mgrid[0:H, 0:W]; v, u = v/(H-1), u/(W-1); st = noise(H, W, (12, 3), 41); a = np.sin(np.pi*v)**1.5*np.sin(np.pi*u)**2*(.25+.75*st)
    T['ribbon'] = save('ribbon', np.dstack([mix((.20, .07, .85), (.25, .38, .95), u), a*.55]))
    return T


def make(name, T=None, color=(1, 1, 1), rough=.3, metal=0., alpha=1., emit=None, strength=0., base=None, orm_=None, nrm=None, etex=None, film=0., coat=0., nk=1., ior=1.5):
    m = bpy.data.materials.new('LUN_'+name); m.use_nodes = True; nt = m.node_tree; P = nt.nodes['Principled BSDF']; I = P.inputs
    I['Base Color'].default_value = (*color, 1); I['Roughness'].default_value = rough; I['Metallic'].default_value = metal; I['Alpha'].default_value = alpha; I['IOR'].default_value = ior
    I['Coat Weight'].default_value = coat; I['Coat Roughness'].default_value = .08; I['Thin Film Thickness'].default_value = film; I['Thin Film IOR'].default_value = 1.4
    if emit: I['Emission Color'].default_value = (*emit, 1); I['Emission Strength'].default_value = strength
    def tex(key, x, y):
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = T[key]; n.location = (x, y); return n
    if base: t = tex(base, -500, 300); nt.links.new(t.outputs['Color'], I['Base Color'])
    if base == 'ribbon': nt.links.new(t.outputs['Alpha'], I['Alpha']); nt.links.new(t.outputs['Color'], I['Emission Color']); I['Emission Strength'].default_value = strength
    if etex: nt.links.new(tex(etex, -500, -300).outputs['Color'], I['Emission Color']); I['Emission Strength'].default_value = strength
    if orm_:
        s = nt.nodes.new('ShaderNodeSeparateColor'); s.location = (-220, 0); nt.links.new(tex(orm_, -500, 0).outputs['Color'], s.inputs[0])
        nt.links.new(s.outputs['Green'], I['Roughness']); nt.links.new(s.outputs['Blue'], I['Metallic'])
    if nrm:
        q = nt.nodes.new('ShaderNodeNormalMap'); q.location = (-220, -500); q.inputs['Strength'].default_value = nk
        nt.links.new(tex(nrm, -500, -600).outputs['Color'], q.inputs['Color']); nt.links.new(q.outputs['Normal'], I['Normal'])
    if alpha < 1 or base == 'ribbon': m.surface_render_method = 'BLENDED'
    m.use_backface_culling = base != 'ribbon'; return m


def all_materials():
    T = textures()
    return {
        'VioletCrystal': make('VioletCrystal', T, base='crystal', etex='crystal_e', strength=1.0, rough=.17, alpha=.80, coat=.6, ior=1.6),
        'FrostCrystal': make('FrostCrystal', T, base='petal', etex='petal_e', strength=1.05, nrm='petal_n', nk=.45, rough=.20, coat=.8),
        'Silver': make('Silver', T, base='silver', orm_='silver_o', nrm='silver_n', nk=.8, metal=1),
        'Pearl': make('Pearl', T, base='pearl', orm_='pearl_o', nrm='pearl_n', nk=.8, coat=.5, emit=(.55, .45, 1.), strength=.14),
        'Energy': make('Energy', color=(.10, .05, .50), emit=(.24, .15, 1.), strength=1.15, rough=.12, coat=1.),
        'Gem': make('Gem', T, base='crystal', etex='crystal_e', strength=1.5, rough=.06, coat=1., ior=1.7),
        'DeepGem': make('DeepGem', color=(.075, .03, .26), rough=.12, coat=1., emit=(.16, .05, .55), strength=.35),
        'Iridescent': make('Iridescent', T, base='petal', etex='petal_e', strength=.85, rough=.10, film=420., coat=.6, metal=.15),
        'Ribbon': make('Ribbon', T, base='ribbon', strength=1.0, rough=1.),
    }
