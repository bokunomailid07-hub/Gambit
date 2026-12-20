"""Theme 3 (Multiverse Cosmos) surface pass for one sculpted body: baked normal + packed ORM maps (and a decimated Mobile mesh).

Run inside Blender (Blender MCP):  exec(open('C:/Users/bokun/Documents/Gambit/tools/blender/cx_surface.py').read()); run('full')  /  run('mobile')

Input   tools/raw_glb/cosmos_raw/<model>_base.glb     the file before any surface pass (never modified)
Output  tools/raw_glb/cosmos_raw/surface/<pre>_<tier>_nrm.png   tangent-space normal map (OpenGL / glTF convention: +Y up, the slope is taken in texture space)
        tools/raw_glb/cosmos_raw/surface/<pre>_<tier>_orm.png   R = ambient occlusion (floor .62, used at half strength by the shader), G = roughness, B = metal
        tools/raw_glb/cosmos_raw/<model>_mobile_base.glb        (Mobile only) the decimated body, exported with its skeleton, idle clip and extras
Then:   python -I tools/cx_pack_surface.py white_bishop         writes the maps into play/assets/cosmos/<model>.glb and <model>_mobile.glb

The albedo is NOT baked: the game recolours the file's mask per faction, so the maps carry relief and roughness only (no AO in the colour).
The model reuses the file's own UV atlas (Smart UV from cx_pipeline --bake, one layer shared by both material slots), so the mask, the maps and the mesh stay in one layout.

White Bishop (Mycelial Oracle) material separation, all from the slot, the file's mask (R undersuit, G glow, B panel groove) and the head weight:
    Cloth_Mat (robes, sleeves, mantle)   alabaster woven cloth, .66-.78   jittered 3D weave + vertical folds
    Armor_Mat, head weight > .5          hood, mask, antlers: strictly matte, .78-.85
    Armor_Mat, mask R (undersuit)        cloth under the trim, .72-.78
    Armor_Mat, the rest                  trim / collar / miter accents: satin, .38-.52, panel grooves cut into the relief by the mask's B channel
    mask G (glow seams)                  .50
"""
import bpy, bmesh, numpy as np, os, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = 'C:/Users/bokun/Documents/Gambit'
RAW = ROOT + '/tools/raw_glb/cosmos_raw'
OUT = RAW + '/surface'
MODEL = 'white_bishop'; PRE = 'wb'


def purge():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.armatures, bpy.data.actions, bpy.data.textures):
        for x in list(coll): coll.remove(x)


def load():
    purge(); bpy.ops.import_scene.gltf(filepath=f'{RAW}/{MODEL}_base.glb')
    body = max((o for o in bpy.data.objects if o.type == 'MESH' and len(o.data.polygons) > 1000), key=lambda o: len(o.data.polygons))
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    return body, arm


# ------------------------------------------------------------------------------------------------ mobile mesh
MOB_DELIMIT = {'MATERIAL'}; MOB_TARGET = 5300


def make_mobile(o, arm, target=None):
    """welds the UV-split vertices (the importer leaves every UV seam as a crack in the topology, so a collapse decimate would tear them open), decimates to about `target`
    triangles keeping material borders, and tidies the skin weights (top 4, summing to 1)."""
    target = target or MOB_TARGET; me = o.data; bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    n0 = len(me.polygons); am = [m for m in o.modifiers if m.type == 'ARMATURE']
    for m in am: o.modifiers.remove(m)
    bpy.context.view_layer.objects.active = o
    for b in bpy.context.view_layer.objects: b.select_set(False)
    o.select_set(True)
    md = o.modifiers.new('dec', 'DECIMATE'); md.decimate_type = 'COLLAPSE'; md.ratio = target / n0; md.use_collapse_triangulate = True; md.delimit = set(MOB_DELIMIT); md.vertex_group_factor = 1.0
    bpy.ops.object.modifier_apply(modifier='dec')
    nm = o.modifiers.new('Armature', 'ARMATURE'); nm.object = arm
    me = o.data; names = {g.index: g.name for g in o.vertex_groups}; vgs = {g.name: g for g in o.vertex_groups}
    bad = 0
    for v in me.vertices:
        ws = sorted(((g.weight, g.group) for g in v.groups), reverse=True)[:4]; s = sum(w for w, _ in ws)
        if s <= 1e-9: bad += 1; continue
        for g in list(v.groups): vgs[names[g.group]].remove([v.index])
        for w, gi in ws: vgs[names[gi]].add([v.index], w / s, 'REPLACE')
    print('mobile: triangles', len(me.polygons), 'from', n0, '| vertices with no weight', bad)
    return o


def check_weights(o):
    me = o.data; s = np.array([sum(g.weight for g in v.groups) for v in me.vertices]); n4 = max(len(v.groups) for v in me.vertices)
    print('weights: sum min/max', round(float(s.min()), 4), round(float(s.max()), 4), '| max influences', n4, '| unweighted', int((s < 1e-6).sum()))


def uv_stats(o, tag):
    me = o.data; uv = me.uv_layers[0].data; vs = me.vertices; r = []; flipped = 0
    for p in me.polygons:
        a, b, c = [np.array(uv[l].uv[:]) for l in p.loop_indices[:3]]; A = ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2
        P = [np.array(vs[v].co[:]) for v in p.vertices[:3]]; A3 = np.linalg.norm(np.cross(P[1] - P[0], P[2] - P[0])) / 2
        if A < 0: flipped += 1
        r.append(abs(A) / max(A3, 1e-12))
    r = np.array(r); print(tag, 'uv/3d area ratio p5/p50/p95', np.percentile(r, [5, 50, 95]).round(3), '| flipped uv triangles', flipped, 'of', len(r))


# ------------------------------------------------------------------------------------------------ noise
def vnoise(p, f, seed=0):
    q = p * f; i = np.floor(q).astype(np.int64); u = q - i; u = u * u * (3 - 2 * u)
    def h(dx, dy, dz): return (((i[..., 0] + dx) * 73856093) ^ ((i[..., 1] + dy) * 19349663) ^ ((i[..., 2] + dz) * 83492791) ^ (seed * 1013904223)) & 0xFFFF
    c = lambda dx, dy, dz: h(dx, dy, dz) / 65535.
    x0 = c(0, 0, 0) * (1 - u[..., 0]) + c(1, 0, 0) * u[..., 0]; x1 = c(0, 1, 0) * (1 - u[..., 0]) + c(1, 1, 0) * u[..., 0]; x2 = c(0, 0, 1) * (1 - u[..., 0]) + c(1, 0, 1) * u[..., 0]; x3 = c(0, 1, 1) * (1 - u[..., 0]) + c(1, 1, 1) * u[..., 0]
    y0 = x0 * (1 - u[..., 1]) + x1 * u[..., 1]; y1 = x2 * (1 - u[..., 1]) + x3 * u[..., 1]
    return y0 * (1 - u[..., 2]) + y1 * u[..., 2]


def fbm(p, f, o=3, seed=0):
    t = np.zeros(p.shape[:-1], np.float32); a = 1.; s = 0.
    for k in range(o): t += a * vnoise(p, f * 2 ** k, seed + k); s += a; a *= .5
    return t / s


def blur(a, s):
    if s <= 0: return a
    r = max(1, int(math.ceil(s * 3))); k = np.exp(-.5 * (np.arange(-r, r + 1) / s) ** 2); k /= k.sum(); out = a
    for ax in (0, 1): out = sum(k[i] * np.roll(out, i - r, axis=ax) for i in range(len(k)))
    return out


def dilate(a, cov, it=14):
    a = a.copy(); c = cov.copy()
    for _ in range(it):
        acc = np.zeros_like(a); cnt = np.zeros(c.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            sh = np.roll(np.roll(c, dy, 0), dx, 1); v = np.roll(np.roll(a, dy, 0), dx, 1); m = sh & ~c
            acc += np.where(m[..., None], v, 0); cnt += m
        new = (cnt > 0)
        a = np.where(new[..., None], acc / np.maximum(cnt, 1)[..., None], a); c = c | new
    return a


# ------------------------------------------------------------------------------------------------ raster + per-vertex fields
def vertex_ao(o, nray, dist):
    me = o.data; bm = bmesh.new(); bm.from_mesh(me); bvh = BVHTree.FromBMesh(bm); rng = np.random.default_rng(5)
    nv = len(me.vertices); co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    nr = np.empty(nv * 3, np.float32); me.vertices.foreach_get('normal', nr); nr = nr.reshape(-1, 3)
    d = rng.normal(size=(nray, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); ao = np.zeros(nv, np.float32)
    for i in range(nv):
        n = nr[i]; dd = np.where((d @ n)[:, None] < 0, -d, d); o0 = Vector(co[i] + n * 1e-3); hit = 0.
        for k in range(nray):
            r = bvh.ray_cast(o0, Vector(dd[k]), dist)
            if r[0] is not None: hit += 1. - r[3] / dist * .6
        ao[i] = 1. - hit / nray
    bm.free(); return ao


def rasterize(o, n, fields):
    """per-texel position, normal, slot and the interpolated vertex fields; the uv layout is the file's own"""
    me = o.data; me.calc_loop_triangles(); lt = me.loop_triangles; nt = len(lt)
    tv = np.empty(nt * 3, np.int32); lt.foreach_get('vertices', tv); tv = tv.reshape(-1, 3)
    tl = np.empty(nt * 3, np.int32); lt.foreach_get('loops', tl); tl = tl.reshape(-1, 3)
    pi = np.empty(nt, np.int32); lt.foreach_get('polygon_index', pi)
    sl = np.array([p.material_index for p in me.polygons], np.int32)[pi]
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    nv = len(me.vertices); co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    nr = np.empty(nv * 3, np.float32); me.vertices.foreach_get('normal', nr); nr = nr.reshape(-1, 3)
    F = np.stack(fields, 1).astype(np.float32); nf = F.shape[1]
    buf = np.zeros((n, n, 7 + nf), np.float32); cov = np.zeros((n, n), bool)
    for t in range(nt):
        a, b, c = uv[tl[t, 0]] * n, uv[tl[t, 1]] * n, uv[tl[t, 2]] * n
        x0 = max(int(math.floor(min(a[0], b[0], c[0]))) - 1, 0); x1 = min(int(math.ceil(max(a[0], b[0], c[0]))) + 1, n - 1); y0 = max(int(math.floor(min(a[1], b[1], c[1]))) - 1, 0); y1 = min(int(math.ceil(max(a[1], b[1], c[1]))) + 1, n - 1)
        if x1 < x0 or y1 < y0: continue
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-9: continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        w0 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / d; w1 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / d; w2 = 1 - w0 - w1
        m = (w0 >= -.02) & (w1 >= -.02) & (w2 >= -.02)
        if not m.any(): continue
        W = np.stack([w0[m], w1[m], w2[m]], 1); P = co[tv[t]]; N = nr[tv[t]]; Fv = F[tv[t]]
        vals = np.concatenate([W @ P, W @ N, np.full((len(W), 1), sl[t], np.float32), W @ Fv], 1)
        yy = (ys[m] - .5).astype(int); xx = (xs[m] - .5).astype(int); buf[yy, xx] = vals; cov[yy, xx] = True
    return buf, cov


def mask_pixels():
    im = bpy.data.images['white_bishop_mask']; w, h = im.size; a = np.array(im.pixels[:], np.float32).reshape(h, w, 4)[..., :3]
    return a


def resample(a, n):
    h = a.shape[0]
    if h == n: return a
    k = h // n; return a.reshape(n, k, n, k, -1).mean((1, 3))


# ------------------------------------------------------------------------------------------------ the pass
def run(tier):
    full = tier == 'full'; n = 1024 if full else 512
    o, arm = load(); print('loaded', o.name, 'tris', len(o.data.polygons))
    if not full: make_mobile(o, arm)
    check_weights(o); uv_stats(o, tier)
    nv = len(o.data.vertices); vh = np.zeros(nv, np.float32); gi = {g.name: g.index for g in o.vertex_groups}
    for v in o.data.vertices:
        for g in v.groups:
            if o.vertex_groups[g.group].name in ('head', 'neck'): vh[v.index] += g.weight
    vh = np.clip(vh, 0, 1)
    ao_v = vertex_ao(o, 40 if full else 28, .35); print('ao vertex min/mean', round(float(ao_v.min()), 3), round(float(ao_v.mean()), 3))
    buf, cov = rasterize(o, n, [ao_v, vh]); print('coverage', round(float(cov.mean()) * 100, 1), '%')
    pos = buf[..., 0:3]; nrm_s = buf[..., 3:6]; slot = buf[..., 6]; aoT = buf[..., 7]; headT = buf[..., 8]
    mk = resample(mask_pixels(), n); mR, mG, mB = mk[..., 0], mk[..., 1], mk[..., 2]
    cloth = (slot > .5); armor = ~cloth
    texel = math.sqrt(4.5 / (.361 * n * n))        # metres per texel (the atlas covers .361 of the unit square for 4.5 m2 of surface)
    P = 0.0065 if full else 0.0120                  # weave period, metres (a coarser weave on the 512 map so it does not alias)
    ps = pos.astype(np.float32)
    w = (vnoise(ps, 38., 3) - .5) * .9 * P; w2 = (vnoise(ps, 41., 7) - .5) * .9 * P            # jitter: the weave never lines up into stripes
    s = np.arctan2(ps[..., 1], ps[..., 0]) * np.hypot(ps[..., 0], ps[..., 1])
    weave = np.sin(2 * np.pi * (ps[..., 2] + w) / P) * np.sin(2 * np.pi * (s + w2) / P) + .5 * np.sin(2 * np.pi * (ps[..., 2] * .7 + s * .7 + w) / (P * 1.7))
    stretch = ps * np.array([16., 16., 2.6], np.float32)                                          # vertical drape: noise stretched along z
    folds = (np.abs(fbm(stretch, 1.0, 3, 11) - .5) * 2 + .4 * fbm(stretch * 2.3, 1.0, 2, 17))
    grain = fbm(ps, 85., 2, 23) - .5
    H = np.zeros((n, n), np.float32)
    H += np.where(cloth, .00018 * weave + .0042 * folds + .0006 * grain, 0)                         # robes: weave + folds
    H += np.where(armor & (headT <= .5), .00008 * weave + .0011 * folds + .0003 * grain, 0)         # trim: smooth, shallow folds
    H += np.where(armor & (headT > .5), .0004 * folds + .0002 * grain, 0)                           # hood / mask: nearly smooth
    H -= .0022 * np.clip(mB * 1.4, 0, 1) * armor                                                   # panel grooves from the file's own mask
    H[~cov] = 0; H = dilate(H[..., None], cov, 14)[..., 0]; Hs = blur(H, .55 if full else .45)
    gy, gx = np.gradient(Hs); k = 1. / texel
    nxy = np.stack([-gx * k, -gy * k], -1); sl0 = np.hypot(nxy[..., 0], nxy[..., 1])
    # the heights above only set the SHAPE of the relief: each material class is then scaled to a fixed slope (95th percentile), so the strength does not depend on guessed amplitudes
    cls = [(cloth & cov, .42 if full else .34), (armor & (headT <= .5) & cov, .20), (armor & (headT > .5) & cov, .08)]
    gain = np.zeros((n, n), np.float32); wsum = np.zeros((n, n), np.float32)
    for sel, target in cls:
        if sel.sum() < 50: continue
        g = target / max(float(np.percentile(sl0[sel], 95)), 1e-6); wsel = blur(sel.astype(np.float32), 2.0); gain += wsel * g; wsum += wsel
    gain = np.where(wsum > 1e-3, gain / np.maximum(wsum, 1e-3), 1.0); nxy = nxy * gain[..., None]
    nrm = np.concatenate([nxy, np.ones((n, n, 1), np.float32)], -1); nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    sl = np.hypot(nxy[..., 0], nxy[..., 1]); print('normal slope p50/p95/max', np.round(np.percentile(sl[cov], [50, 95]), 3), round(float(sl[cov].max()), 3))
    for nm, sel, _ in (('cloth', cls[0][0], 0), ('trim', cls[1][0], 0), ('hood', cls[2][0], 0)): print('   slope p95', nm, round(float(np.percentile(sl[sel], 95)), 3))
    rn = vnoise(ps, 30., 5) - .5; rn2 = fbm(ps, 9., 3, 9) - .5
    rough = np.where(cloth, .72 + .10 * rn + .04 * rn2, 0)                                           # .66-.78 robe cloth
    rough = np.where(armor & (headT <= .5), .45 + .10 * rn + .04 * rn2, rough)                       # .38-.52 satin trim
    rough = np.where(armor & (mR > .5) & (headT <= .5), .75 + .06 * rn, rough)                       # undersuit cloth under the trim
    rough = np.where(armor & (headT > .5), .815 + .05 * rn, rough)                                   # hood / mask / antlers: matte .78-.85
    rough = np.where(armor & (mG > .3), .50, rough)
    metal = np.where(armor & (headT <= .5) & (mR <= .5), .30, 0.)                                    # the satin trim reads a little metallic (data only: the toon shader uses roughness)
    aoO = np.clip(.62 + .38 * np.clip(aoT, 0, 1), 0, 1); aoO = blur(aoO, .8 if full else .6)
    orm = np.stack([aoO, np.clip(rough, .05, 1), metal], -1)
    nrm_img = nrm * .5 + .5
    nrm_img[~cov] = (.5, .5, 1.); nrm_img = dilate(nrm_img, cov, 14); orm[~cov] = 0; orm = dilate(orm, cov, 14); orm[~cov] = (1, .75, 0)
    for nm, sel in (('robe cloth', cloth), ('trim', armor & (headT <= .5) & (mR <= .5) & (mG <= .3)), ('undersuit', armor & (mR > .5) & (headT <= .5)), ('hood/mask', armor & (headT > .5))):
        m = sel & cov; print('  %-10s share %5.1f%%  rough p5/p50/p95 %s' % (nm, float(m.mean()) * 100, np.round(np.percentile(rough[m], [5, 50, 95]), 3) if m.any() else '-'))
    print('ao p5/p50/p95', np.round(np.percentile(aoO[cov], [5, 50, 95]), 3))
    os.makedirs(OUT, exist_ok=True)
    for nm, arr in (('nrm', nrm_img), ('orm', orm)):
        img = bpy.data.images.new(f'{PRE}_{tier}_{nm}', n, n, alpha=False, float_buffer=False); img.colorspace_settings.name = 'Non-Color'
        px = np.concatenate([np.clip(arr, 0, 1), np.ones((n, n, 1), np.float32)], -1); img.pixels.foreach_set(px.astype(np.float32).ravel()); img.filepath_raw = f'{OUT}/{PRE}_{tier}_{nm}.png'; img.file_format = 'PNG'; img.save()
    if not full:
        bpy.ops.export_scene.gltf(filepath=f'{RAW}/{MODEL}_mobile_base.glb', export_format='GLB', export_extras=True, export_skins=True, export_animations=True, export_yup=True, use_selection=False)
        print('exported', f'{MODEL}_mobile_base.glb')
    print('done', tier)
