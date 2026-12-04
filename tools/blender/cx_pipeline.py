"""Void Gambit - Theme 3 production pipeline: raw image-to-3D mesh (.glb / .obj / .ply) -> game-ready rigged character.

    python tools/blender/cx_pipeline.py RAW.glb OUT.glb   (bpy wheel)   or   blender -b --python tools/blender/cx_pipeline.py -- RAW.glb OUT.glb   (installed Blender) [--skel data/cx_skel_white_knight.json] [--tris 10000] [--preview DIR] [--rx DEG] [--rz DEG] [--weights auto|heat|prox] [--views DIR]

SCENE MODE (a character modelled in an open Blender, e.g. through the Blender MCP): `--scene` makes the first argument the NAME of the mesh object in the current scene instead of a file; the file import,
stray / decimate passes and the texture classification are skipped (the mesh keeps its own Armor_Mat / Undersuit_Mat / Emissive_Energy_Mat slots), and the live scene is used, not a fresh one:
    sys.argv = ['x', '--', '--scene', 'phase_strider', 'C:/path/white_knight.glb', '--preview', 'C:/path/prev']; exec(open('tools/blender/cx_pipeline.py').read(), {'__file__': 'C:/repo/tools/blender/cx_pipeline.py', '__name__': '__main__'})
Runs headless on the `bpy` wheel (Blender 5.x). Steps: import and clean -> normalise (upright, facing -Y, feet on z = 0, height = rig H) -> weld / drop strays / hole-fill / decimate to the triangle target
-> smooth + weighted normals -> classify faces into the faction slots (Armor_Mat / Undersuit_Mat / Emissive_Energy_Mat) from the texture -> armature from the game's skeleton dump
-> skin weights (bone heat, falling back to proximity if heat fails) -> looping Idle clip -> glTF export. The slot names are what the game's loader keys on (play/js/cosmos_rigs.js, "sculpted .glb slot").
"""
import bpy, bmesh, math, os, sys, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cx_common import SRig, key_clip, export, preview, lin, B, V, rot3, PI
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]      # under `blender -b --python cx_pipeline.py -- RAW OUT ...` the script's arguments come after --
def opt(n, d=None): return argv[argv.index(n) + 1] if n in argv else d
VAL = ('--skel', '--tris', '--preview', '--rx', '--rz', '--weights', '--views')                          # options that take a value; every other --flag is boolean
pos = [a for i, a in enumerate(argv) if not a.startswith('--') and (i == 0 or argv[i - 1] not in VAL)]
RAW, OUT = pos[0], pos[1]
SKEL = opt('--skel', os.path.join(HERE, 'data', 'cx_skel_white_knight.json')); TRIS = int(opt('--tris', 10000)); PREV = opt('--preview'); WMODE = opt('--weights', 'auto')
RX, RZ = float(opt('--rx', 0)), float(opt('--rz', 0)); SCENE = '--scene' in argv; VIEWS = opt('--views')   # --views DIR: front.png / left.png / back.png (RGBA cut-outs) to project colours from when the mesh has no texture (shape-only generators such as Hunyuan3D-2mv)


def log(*a): print('[cx]', *a, flush=True)


# ------------------------------------------------------------------------------------------------ 1. import + clean
if not SCENE:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ext = os.path.splitext(RAW)[1].lower()
    if ext in ('.glb', '.gltf'): bpy.ops.import_scene.gltf(filepath=RAW)
    elif ext == '.obj': bpy.ops.wm.obj_import(filepath=RAW)
    elif ext == '.ply': bpy.ops.wm.ply_import(filepath=RAW)
    else: raise SystemExit('unsupported input ' + ext)
scn = bpy.context.scene
if SCENE:
    ob = bpy.data.objects[RAW]; ob.name = 'phase_strider' if ob.name != 'phase_strider' else ob.name
    for o in list(scn.objects):                                   # drop a previous rig of ours; keep the mesh (and anything the artist parked) untouched
        if o.type == 'ARMATURE' and o.name.startswith('rig'): bpy.data.objects.remove(o, do_unlink=True)
    for m_ in list(ob.modifiers):
        if m_.type == 'ARMATURE': ob.modifiers.remove(m_)
    ob.vertex_groups.clear(); mw = ob.matrix_world.copy(); ob.parent = None; ob.matrix_world = mw
    for o in scn.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
else:
    meshes = [o for o in scn.objects if o.type == 'MESH']
    for o in meshes:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
        for m in list(o.modifiers): o.modifiers.remove(m)
        o.vertex_groups.clear()
    for o in list(scn.objects):
        if o.type != 'MESH': bpy.data.objects.remove(o, do_unlink=True)
    for o in scn.objects: o.select_set(False)
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1: bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active; ob.name = 'phase_strider'
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
me = ob.data
log('imported', len(me.vertices), 'verts', sum(len(p.vertices) - 2 for p in me.polygons), 'tris', 'materials', [m.name for m in me.materials if m])

# ------------------------------------------------------------------------------------------------ 2. normalise: upright, facing -Y (the game's +Z), feet on z = 0, height = rig H
rig_data = json.load(open(SKEL)); H = rig_data['H']
def bbox():
    v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3); return v, v.min(0), v.max(0)
v, lo, hi = bbox(); dims = hi - lo
if dims[1] > dims[2] * 1.2 and RX == 0:          # lying on its side along Y (some exporters): stand it up
    RX = 90; log('tall axis is Y: rotating +90 about X')
if RX or RZ:
    ob.rotation_euler = (math.radians(RX), 0, math.radians(RZ)); bpy.ops.object.transform_apply(rotation=True)
v, lo, hi = bbox(); s = H / (hi[2] - lo[2])
me.transform(Matrix.Scale(s, 4)); v, lo, hi = bbox()
me.transform(Matrix.Translation(Vector((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))); v, lo, hi = bbox()
log('normalised: scale %.4f, size %s' % (s, np.round(hi - lo, 3)))

# ------------------------------------------------------------------------------------------------ 3. weld, strays, holes, decimate
if not SCENE:
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=H * 2e-4)
    bmesh.ops.dissolve_degenerate(bm, dist=H * 1e-5, edges=bm.edges[:])
    loose = [x for x in bm.verts if not x.link_faces]; bmesh.ops.delete(bm, geom=loose, context='VERTS')
    seen = set(); islands = []
    for f in bm.faces:
        if f.index in seen: continue
        st = [f]; seen.add(f.index); isl = []
        while st:
            a = st.pop(); isl.append(a)
            for e in a.edges:
                for b in e.link_faces:
                    if b.index not in seen: seen.add(b.index); st.append(b)
        islands.append(isl)
    bm.faces.ensure_lookup_table()
    tot = len(bm.faces); drop = [f for isl in islands if len(isl) < max(24, .0008 * tot) for f in isl]
    bmesh.ops.delete(bm, geom=drop, context='FACES'); bmesh.ops.delete(bm, geom=[x for x in bm.verts if not x.link_faces], context='VERTS')
    log('islands', len(islands), '-> dropped', len(drop), 'stray faces')
    bm.to_mesh(me); bm.free(); me.update()

    ntri = sum(len(p.vertices) - 2 for p in me.polygons)
    for it in range(4):                                         # collapse towards the target; re-aim until the count sits in the 8k-12k band
        ntri = sum(len(p.vertices) - 2 for p in me.polygons)
        if TRIS * .9 <= ntri <= TRIS * 1.1 or ntri < TRIS * .9: break
        md = ob.modifiers.new('dec', 'DECIMATE'); md.decimate_type = 'COLLAPSE'; md.ratio = min(.98, TRIS / ntri); md.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier='dec')
    bm = bmesh.new(); bm.from_mesh(me)
    bnd = [e for e in bm.edges if e.is_boundary]
    if bnd:
        try: bmesh.ops.holes_fill(bm, edges=bnd, sides=12)
        except Exception as e: log('holes_fill skipped', e)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(me); bm.free(); me.update()
    bm = bmesh.new(); bm.from_mesh(me)
    nm = sum(1 for e in bm.edges if not e.is_manifold); log('after decimate: %d tris, %d non-manifold edges' % (sum(len(f.verts) - 2 for f in bm.faces), nm)); bm.free()
for p in me.polygons: p.use_smooth = True
wn = ob.modifiers.new('wn', 'WEIGHTED_NORMAL'); wn.keep_sharp = True; wn.weight = 50
bpy.ops.object.modifier_apply(modifier='wn')
if 'color' in me.color_attributes or me.color_attributes:
    for ca in list(me.color_attributes): me.color_attributes.remove(ca)           # slots carry the colour; vertex colours would multiply into the toon material

# ------------------------------------------------------------------------------------------------ 4. faction slots from the texture
def rgb2hsv(c):
    r, g, b = c[..., 0], c[..., 1], c[..., 2]; mx = c.max(-1); mn = c.min(-1); d = mx - mn + 1e-9
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6.0
    return h, np.where(mx > 1e-6, d / (mx + 1e-9), 0), mx


def classify(c):
    """c: (n,3) sRGB 0..1  ->  0 armor, 1 undersuit, 2 emissive. Thresholds follow the Astral Symbiont art: cyan / mint energy, near-black teal undersuit, ivory armour."""
    h, s, vv = rgb2hsv(c); cl = np.zeros(len(c), np.int8)
    cl[(vv < .34)] = 1
    cl[(vv > .55) & (s > .30) & (h > .36) & (h < .56)] = 2
    return cl


HAVE_SLOTS = SCENE and all(any(k in (m.name if m else '') for m in me.materials) for k in ('Armor', 'Undersuit', 'Emissive'))
if HAVE_SLOTS: log('scene mode: keeping the mesh\'s own slots', [m.name for m in me.materials])
else:
    img = None
    for m in me.materials:
        if m and m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type == 'TEX_IMAGE' and n.image: img = n.image; break
        if img: break
    nf = len(me.polygons); cls = np.zeros(nf, np.int8)
    if VIEWS and not (img and me.uv_layers.active):
        # Orthographic projection of the three turnaround views onto the normalised mesh (Blender: x = character's left, -y = front, z up, feet on 0, height H).
        # Each view's figure bounding box is scaled to the mesh height and centred on the mesh bounding box; a face samples the view its normal points at (front / back / left; the
        # character's right side reuses the left view mirrored). Faces whose view pixel is transparent fall back to the armour class.
        from PIL import Image
        V3 = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', V3); V3 = V3.reshape(-1, 3); vmin, vmax = V3.min(0), V3.max(0); ctr = (vmin + vmax) / 2
        ims = {}
        for nm in ('front', 'left', 'back'):
            a = np.asarray(Image.open(os.path.join(VIEWS, nm + '.png')).convert('RGBA'), np.float32) / 255; al = a[..., 3] > .5
            ys, xs = np.where(al); ims[nm] = (a, xs.min(), xs.max(), ys.min(), ys.max())
        NB = 160; zb = lambda z: np.clip(((z - vmin[2]) / (vmax[2] - vmin[2]) * (NB - 1)).astype(int), 0, NB - 1)
        def smooth_ext(lo, hi):                # per-row [lo, hi] -> median over +-3 rows; empty rows borrow the nearest filled row
            ok = np.isfinite(lo); idx = np.where(ok)[0]
            lo = np.interp(np.arange(len(lo)), idx, lo[idx]); hi = np.interp(np.arange(len(hi)), idx, hi[idx]); k = np.ones(7) / 7
            return np.convolve(np.pad(lo, 3, mode='edge'), k, 'valid'), np.convolve(np.pad(hi, 3, mode='edge'), k, 'valid')
        mext = {}                              # mesh silhouette per z row, in each view's own horizontal coordinate
        for nm, uv_ in (('front', V3[:, 0] - ctr[0]), ('back', -(V3[:, 0] - ctr[0])), ('left', V3[:, 1] - ctr[1])):
            lo = np.full(NB, np.inf); hi = np.full(NB, -np.inf); np.minimum.at(lo, zb(V3[:, 2]), uv_); np.maximum.at(hi, zb(V3[:, 2]), uv_)
            lo[~np.isfinite(lo)] = np.nan; mext[nm] = smooth_ext(lo, hi)
        iext = {}                              # image silhouette per image row, resampled to the same NB z rows
        for nm in ims:
            a, x0, x1, y0, y1 = ims[nm]; lo = np.full(NB, np.nan); hi = np.full(NB, np.nan)
            for r in range(NB):
                y = int(round(y1 - (r + .5) / NB * (y1 - y0))); xs_ = np.where(a[max(y - 1, 0):y + 2, :, 3].max(0) > .5)[0]
                if len(xs_): lo[r], hi[r] = xs_.min(), xs_.max()
            iext[nm] = smooth_ext(lo, hi)
        def sample(nm, u_m, z_m):             # u_m: horizontal metres from the mesh centre (image right = +), z_m: metres above the feet
            a, x0, x1, y0, y1 = ims[nm]; r = zb(z_m); ml, mr = mext[nm]; il, ir = iext[nm]
            t = (u_m - ml[r]) / np.maximum(mr[r] - ml[r], 1e-3); px = np.clip((il[r] + t * (ir[r] - il[r])).astype(int), 0, a.shape[1] - 1)
            py = np.clip((y1 - (z_m - vmin[2]) / (vmax[2] - vmin[2]) * (y1 - y0)).astype(int), 0, a.shape[0] - 1)
            return a[py, px]
        cen = np.empty((nf, 3)); nrm = np.empty((nf, 3))
        for p in me.polygons: cen[p.index] = p.center; nrm[p.index] = p.normal
        rgba = np.ones((nf, 4), np.float32); rgba[:, 3] = 0; use = {}
        m_f = nrm[:, 1] < -.35; m_b = nrm[:, 1] > .35; m_s = (np.abs(nrm[:, 0]) > .35) & ~m_f & ~m_b
        c0 = cen - ctr
        for nm, m, uu in (('front', m_f, c0[:, 0]), ('back', m_b, -c0[:, 0]), ('left', m_s, c0[:, 1])):
            if m.any(): rgba[m] = sample(nm, uu[m], cen[m, 2])
        rest = rgba[:, 3] < .5                # faces facing up / down or off the silhouette: take the front, else back
        for nm, uu in (('front', c0[:, 0]), ('back', -c0[:, 0])):
            if rest.any(): rgba[rest] = sample(nm, uu[rest], cen[rest, 2]); rest = rgba[:, 3] < .5
        cls = classify(rgba[:, :3]); cls[rgba[:, 3] < .5] = 0
        log('projected colours from', VIEWS, '| armor / undersuit / emissive faces', [int((cls == i).sum()) for i in range(3)])
    elif img and me.uv_layers.active:
        W, Hh = img.size; px = np.empty(W * Hh * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(Hh, W, 4)[..., :3]
        px = np.where(px <= .0031308, px * 12.92, 1.055 * np.power(np.clip(px, 1e-6, 1), 1 / 2.4) - .055) if img.colorspace_settings.name.lower().startswith('non') is False else px   # to sRGB for the thresholds
        uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        for p in me.polygons:
            u, vq = uv[p.loop_start:p.loop_start + p.loop_total].mean(0); cls[p.index] = 0
            cols = px[int(np.clip(vq, 0, .9999) * Hh), int(np.clip(u, 0, .9999) * W)][None]; cls[p.index] = classify(cols)[0]
        log('classified from texture', img.name, img.size[:])
    else:                                                      # no texture: classify by each material's own colour / emission
        mcls = []
        for m in me.materials:
            b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if m and m.use_nodes else None
            if b is None: mcls.append(0); continue
            em = b.inputs['Emission Strength'].default_value > .5 if 'Emission Strength' in b.inputs else False
            c = np.array(b.inputs['Base Color'].default_value[:3]); c = np.where(c <= .0031308, c * 12.92, 1.055 * np.power(np.clip(c, 1e-6, 1), 1 / 2.4) - .055)
            mcls.append(2 if em else int(classify(c[None])[0]))
        for p in me.polygons: cls[p.index] = mcls[p.material_index] if p.material_index < len(mcls) else 0
        log('no texture: classified by material colour', mcls)
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    for _ in range(9):                                         # majority filter over face neighbours: no speckle on the plate / suit borders
        new = cls.copy()
        for f in bm.faces:
            nb = [cls[b.index] for e in f.edges for b in e.link_faces if b is not f]
            if nb: new[f.index] = np.bincount(nb + [cls[f.index]], minlength=3).argmax()
        cls = new
    bm.free()
    me.materials.clear()
    def slot(name, hexc, rough, emit=None):
        m = bpy.data.materials.new(name); m.use_nodes = True; b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        c = lin(hexc); b.inputs['Base Color'].default_value = (c[0], c[1], c[2], 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = 0
        if emit: e = lin(emit); b.inputs['Emission Color'].default_value = (e[0], e[1], e[2], 1); b.inputs['Emission Strength'].default_value = 4.0
        m.diffuse_color = (c[0], c[1], c[2], 1); m['hex'] = hexc; return m
    for m in (slot('Armor_Mat', '#eae7e1', .55), slot('Undersuit_Mat', '#1b2830', .75), slot('Emissive_Energy_Mat', '#00f5d4', .4, '#00f5d4')): me.materials.append(m)
    me.polygons.foreach_set('material_index', cls.astype(np.int32)); me.update()
    log('faces per slot', {n: int((cls == i).sum()) for i, n in enumerate(('Armor', 'Undersuit', 'Emissive'))})

# ------------------------------------------------------------------------------------------------ 5. armature + skin weights
col = scn.collection; rig = SRig(SKEL); arm = rig.armature(col)
for o in scn.objects: o.select_set(False)
ob.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active = arm
bones_with = lambda: {g.name for g in ob.vertex_groups}
if WMODE in ('auto', 'heat'):
    try: bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    except Exception as e: log('heat weights raised', e)
def weight_report():
    vg = {g.index: g.name for g in ob.vertex_groups}; none = sum(1 for v in me.vertices if not any(g.weight > 1e-3 for g in v.groups))
    return none, len(vg)
none, ngr = weight_report() if ob.vertex_groups else (len(me.vertices), 0)
need = [b for b in rig.order if not b.startswith('scf')]; missing = [b for b in need if b not in bones_with()]
log('heat weights: %d unweighted verts, %d groups, missing %s' % (none, ngr, missing))
if WMODE == 'prox' or (WMODE == 'auto' and (none > 0.004 * len(me.vertices) or len(missing) > 3)):
    log('using proximity weights')
    ob.parent = None
    for m_ in list(ob.modifiers): ob.modifiers.remove(m_)
    ob.vertex_groups.clear(); ob.parent = arm; ob.matrix_parent_inverse = arm.matrix_world.inverted()
    segs = {n: (B(rig.bones[n][1]), B(rig.bones[n][2])) for n in rig.order if not n.startswith('scf')}
    gmap = {n: ob.vertex_groups.new(name=n) for n in rig.order}
    P = np.array([v.co[:] for v in me.vertices]); names = list(segs)
    D = np.empty((len(P), len(names)))
    for j, n in enumerate(names):
        a, b = np.array(segs[n][0][:]), np.array(segs[n][1][:]); ab = b - a; t = np.clip(((P - a) @ ab) / (ab @ ab + 1e-9), 0, 1); D[:, j] = np.linalg.norm(P - (a + ab[None] * t[:, None]), axis=1)
    side = np.where(P[:, 0] >= 0, 1, -1)        # Blender x == three x
    for j, n in enumerate(names):               # a limb bone only influences its own side of the body
        if n[-1] in 'LR' and n not in ('hips',): D[:, j] = np.where(side == (1 if n[-1] == 'L' else -1), D[:, j], 9)
    W = 1.0 / (D + .02) ** 3; idx = np.argsort(-W, axis=1)[:, :4]
    for i in range(len(P)):
        ws = W[i, idx[i]]; ws = ws / ws.sum()
        for k in range(4):
            if ws[k] > .01: gmap[names[idx[i, k]]].add([i], float(ws[k]), 'REPLACE')
    md = ob.modifiers.new('Armature', 'ARMATURE'); md.object = arm
    bpy.context.view_layer.objects.active = ob; bpy.ops.object.mode_set(mode='OBJECT')
log('skin ok; groups', len(ob.vertex_groups))

# ------------------------------------------------------------------------------------------------ 6. posed stress test (never exported) + idle clip + export
def pose_test(tag):
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='POSE')
    sets = {'uL': [('z', -.9)], 'fL': [('x', -1.0)], 'uR': [('x', -.8)], 'tL': [('x', -.9)], 'kL': [('x', 1.2)], 'tR': [('z', .4)], 'chest': [('y', .4)], 'head': [('y', .5)]}
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = (1, 0, 0, 0)
        if pb.name in sets:
            R = Matrix.Identity(3)
            for ax, ang in sets[pb.name]: R = rot3(ax, ang) @ R
            rest = pb.bone.matrix_local.to_3x3(); pb.rotation_quaternion = (rest.inverted() @ R @ rest).to_quaternion()
    bpy.context.view_layer.update()
    preview(os.path.join(PREV, tag + '.png'), az=35, el=8, dist=4.4, res=(520, 760), samples=16)
    for pb in arm.pose.bones: pb.rotation_quaternion = (1, 0, 0, 0)
    bpy.ops.object.mode_set(mode='OBJECT')
if PREV:
    os.makedirs(PREV, exist_ok=True)
    for i, (az, el) in enumerate(((0, 6), (90, 6), (180, 6))): preview(os.path.join(PREV, 'rest_%d.png' % i), az=az, el=el, samples=16)
    pose_test('posed')


def idle(bn, t):
    w = 2 * PI * t; k = bn[-1] if bn[-1] in 'LR' else ''
    if bn == 'hips': return [('y', .02 * math.sin(w)), ('z', .012 * math.sin(w))]
    if bn == 'spine': return [('x', .020 * math.sin(w + .4)), ('y', -.016 * math.sin(w))]
    if bn == 'chest': return [('x', -.026 * math.sin(w + .9)), ('z', -.008 * math.sin(w))]
    if bn == 'neck': return [('x', .012 * math.sin(w + 1.5))]
    if bn == 'head': return [('y', .07 * math.sin(w * .5 + .4)), ('x', .02 * math.sin(w + 1.8))]
    if bn[:1] == 'u' and len(bn) == 2: s_ = 1 if k == 'L' else -1; return [('x', .05 * math.sin(w + 1.0 + (0 if s_ > 0 else PI * .6))), ('z', s_ * (.05 + .018 * math.sin(w + .4)))]
    if bn[:1] == 'f' and len(bn) == 2: return [('x', -.10 - .035 * math.sin(w + 1.6))]
    if bn[:1] == 'h' and len(bn) == 2: return [('x', .04 * math.sin(w + 2.2))]
    if bn[:3] == 'scf': i = int(bn[-1]); return [('x', .14 * math.sin(w * 2 - i * .9) * (.5 + i * .35)), ('y', (.12 if bn[3] == 'L' else -.12) * math.sin(w * 2 - i * .9 + .8) * (.4 + i * .3))]
    return None
me.validate(verbose=True); me.update()
key_clip(arm, 'idle', 72, 30, idle)
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
for o in scn.objects: o.select_set(False)
log('exported', OUT, export(OUT, arm, [ob]), 'KB', '| tris', sum(len(p.vertices) - 2 for p in me.polygons))
