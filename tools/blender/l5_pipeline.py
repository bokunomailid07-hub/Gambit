"""Void Gambit - Level 5 (Violinist / Metal Guitarist / Vampire) production pipeline: raw image-to-3D meshes -> rigged, decimated .glb (Full and Mobile).

Runs inside Blender 5.x (live through the MCP:  exec(open('.../l5_pipeline.py').read(), {'__file__': '.../l5_pipeline.py'})  and then  run('violinist') / run('guitarist')).
Input : tools/raw_glb/level5_raw/<violinist|guitarist|violin|guitar>_raw.glb  (Hunyuan3D-2mini, single image, no texture) and the cut-out views in tools/raw_glb/inputs/level5/crops/
Output: play/assets/l5/<id>_full.glb and <id>_mobile.glb. Each file holds: the skinned body (armature named like play/js/l5_rigs.js: hips, spine, chest, neck, head, uA/fA/hand/th/sh/ft + L/R),
        the props as separate unskinned meshes (violinist: violin + bow; guitarist: guitar), each with its anchor empties (the names l5_rigs.js uses: neckGrip, chin, bridge, scroll, tail / frogGrip, contact, tip /
        neckGrip, strumGrip, strapTop, strapTail, jack), and vertex colours (COLOR_0) projected from the reference view.
Conventions: Blender Z up, character faces -Y (glTF +Z, as l5_rigs.js), its LEFT hand is +X, feet on z = 0, 1 unit = 1 m. Joint positions are the DIM table of l5_rigs.js (the game's own rig).
"""
import bpy, bmesh, math, os, json, re
import numpy as np
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(globals().get('__file__', 'C:/Users/bokun/Documents/Gambit/tools/blender/l5_pipeline.py')), '..', '..'))
RAW = os.path.join(ROOT, 'tools', 'raw_glb', 'level5_raw'); CROPS = os.path.join(ROOT, 'tools', 'raw_glb', 'inputs', 'level5', 'crops'); OUT = os.path.join(ROOT, 'play', 'assets', 'l5')
DIM = dict(hips=.93, spine=.08, chest=.22, neck=.16, head=.07, shW=.205, shY=.11, upper=.29, fore=.27, hipW=.09, hipY=-.035, thigh=.42, shin=.40, ankle=.075)
BODY_H = {'violinist': 1.66, 'guitarist': 1.66, 'vampire': 1.75, 'white_queen_human': 1.80, 'white_queen_werewolf': 2.30, 'white_king': 1.90, 'white_pawn': 1.30}                      # total height incl. hair; the rig stands 1.63 m before hair
TRIS = {'full': dict(body=14000, prop=3000), 'mobile': dict(body=4500, prop=1000)}
TRIS_V = {'full': dict(body=13300, prop=0, pre=2900), 'mobile': dict(body=4150, prop=0, pre=900)}      # `pre`: what the hands, the face patch and the seam patches add after decimation, so the first attempt starts near the target      # the Vampire carries no prop: the whole budget goes to the body (decals and fangs add a few hundred)


def log(*a): print('[l5]', *a, flush=True)
def objs(): return bpy.data.objects
def sel_only(o):
    bpy.context.view_layer.update()
    for x in list(bpy.context.view_layer.objects):
        if x is not None: x.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active = o


# ------------------------------------------------------------------------------------------------ mesh helpers
def import_raw(name, new):
    before = set(objs()); bpy.ops.import_scene.gltf(filepath=os.path.join(RAW, name + '_raw.glb'))
    for o in set(objs()) - before:
        if o.type == 'MESH': o.name = new; o.parent = None; mw = o.matrix_world.copy(); o.matrix_world = mw; sel_only(o); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); ob = o
        else: objs().remove(o, do_unlink=True)
    return ob


def keep_islands(o, min_frac=.01, purge=False):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); seen = set(); isl = []
    for f in bm.faces:
        if f.index in seen: continue
        st = [f]; seen.add(f.index); cur = []
        while st:
            c = st.pop(); cur.append(c)
            for e in c.edges:
                for g in e.link_faces:
                    if g.index not in seen: seen.add(g.index); st.append(g)
        isl.append(cur)
    big = max(len(i) for i in isl); kill = [f for i in isl if len(i) < big * min_frac for f in i]
    bmesh.ops.delete(bm, geom=kill, context='FACES' if purge else 'FACES_ONLY'); bm.to_mesh(o.data); bm.free(); o.data.update(); return len(isl)          # purge: also drop the vertices the dropped islands leave behind (they would stretch the bounding box that normalise() scales by)


def cut_box(o, pred):
    """delete every vertex whose co (object space) satisfies pred(co) -- used for the sheet's guide-line rod and the smoke curl"""
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if pred(v.co)], context='VERTS'); bm.to_mesh(o.data); bm.free(); o.data.update()


def bbox(o):
    a = np.array([o.matrix_world @ v.co for v in o.data.vertices]); return a.min(0), a.max(0)


def normalise(o, height, front='-Y'):
    """uniform scale to `height`, feet on z = 0, centred on x / y of the torso (median of the vertices, so a held prop or a cape does not skew it), then apply"""
    lo, hi = bbox(o); s = height / (hi[2] - lo[2]); o.scale = (s, s, s); sel_only(o); bpy.ops.object.transform_apply(scale=True)
    a = np.array([v.co for v in o.data.vertices]); lo = a.min(0); sel = a[(a[:, 2] > lo[2] + .35) & (a[:, 2] < lo[2] + 1.1)]; cx, cy = np.median(sel[:, 0]), np.median(sel[:, 1])
    for v in o.data.vertices: v.co.x -= cx; v.co.y -= cy; v.co.z -= lo[2]
    o.data.update()


def decimate(o, target):
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    n = len(o.data.polygons)
    if n > target:
        m = o.modifiers.new('dec', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = target / n; m.use_collapse_triangulate = True; sel_only(o); bpy.ops.object.modifier_apply(modifier=m.name)
    o.data.update(); return len(o.data.polygons)


def smooth_shade(o):
    for p in o.data.polygons: p.use_smooth = True


# ------------------------------------------------------------------------------------------------ armature
def joint_table(k=1.0):
    """world positions (x, y, z) of every bone head of l5_rigs.js skeleton() in Blender axes (x = three x, y = -three z, z = three y); the rig is symmetric about x = 0.
    k scales every DIM length (the Vampire is 1.75 m, the others 1.66 m: k = 1.75 / 1.66)."""
    D = {n: v * k for n, v in DIM.items()}; hips = D['hips']; spine = hips + D['spine']; chest = spine + D['chest']; neck = chest + D['neck']; head = neck + D['head']; J = {'hips': (0, 0, hips), 'spine': (0, 0, spine), 'chest': (0, 0, chest), 'neck': (0, 0, neck), 'head': (0, 0, head)}
    for s, sd in (('L', 1), ('R', -1)):
        ua = (sd * D['shW'], 0, chest + D['shY']); fa = (ua[0], 0, ua[2] - D['upper']); hd = (ua[0], 0, fa[2] - D['fore'])
        th = (sd * D['hipW'], 0, hips + D['hipY']); sh = (th[0], 0, th[2] - D['thigh']); ft = (th[0], 0, sh[2] - D['shin'])
        J.update({'uA' + s: ua, 'fA' + s: fa, 'hand' + s: hd, 'th' + s: th, 'sh' + s: sh, 'ft' + s: ft})
    return J


def fit_arms(o, J, fit_y=False):
    """the sculpts hold their arms away from the body (A-pose, the sleeves flare out), the game's skeleton hangs them straight down at |x| = .205, right through the hip and thigh. Bind weights against that
    skeleton would let the arm bones claim the jacket flank and the outer thigh. So the elbow and wrist joints are moved sideways (x only, the heights stay the rig's) onto the sculpt's own arm: the arm's
    outer surface at that height, minus the arm radius. The shoulder stays where the rig has it."""
    co = np.array([v.co for v in o.data.vertices]); J = dict(J)
    for s, sd in (('L', 1), ('R', -1)):
        for b, rad in (('fA', .05), ('hand', .042)):
            x0, y0, z0 = J[b + s]; m = (np.abs(co[:, 2] - z0) < .045) & (co[:, 0] * sd > .15)
            if m.sum() > 20:
                x = float(np.clip(np.percentile(co[m][:, 0] * sd, 92) - rad, .20, .40)) * sd; y1 = y0
                if fit_y:                                                                         # the King's arms hang forward of the rig's axis: the elbow / wrist also take the sculpt's own depth
                    m2 = (np.abs(co[:, 2] - z0) < .06) & (np.abs(co[:, 0] * sd - abs(x)) < .09)
                    if m2.sum() > 20: y1 = float(np.clip(np.median(co[m2][:, 1]), -.14, .04))
                J[b + s] = (x, y1, z0)
    return J


KING_ADD = (7.0, 1.5)                                                                       # degrees the sculpt's upper arm / forearm are rotated inward about the shoulder (upper arm: from 17 to 10 off vertical) and the forearm's TOTAL inward turn (it hung 3 degrees outward: it now hangs straight)
KING_J0 = None                                                                              # the fitted joints BEFORE the adduction (the deformation is defined against them)


def _rot_xz(co, pivot, deg, sd):
    r = math.radians(deg) * sd; dx = co[:, 0] - pivot[0]; dz = co[:, 2] - pivot[2]; out = co.copy(); out[:, 0] = pivot[0] + dx * math.cos(r) + dz * math.sin(r); out[:, 2] = pivot[2] - dx * math.sin(r) + dz * math.cos(r); return out


def _king_arm_chain(J0, s_, sd):
    au, af = KING_ADD; sh = np.array(J0['uA' + s_]); el = np.array(J0['fA' + s_]); hd = np.array(J0['hand' + s_]); el2 = _rot_xz(el[None, :], sh, au, sd)[0]
    hd2 = _rot_xz(_rot_xz(hd[None, :], sh, au, sd), el2, af - au, sd)[0]; return sh, el, hd, el2, hd2


def king_adduct_J(J0):
    """the joints after the adduction: the elbow and wrist turn about the shoulder / elbow like the mesh does"""
    J = dict(J0)
    for s_, sd in (('L', 1), ('R', -1)): _, _, _, el2, hd2 = _king_arm_chain(J0, s_, sd); J['fA' + s_] = tuple(el2); J['hand' + s_] = tuple(hd2)
    return J


def king_adduct(co, J0):
    """bake the adduction into the rest geometry: every vertex of the sleeve / pauldron / glove (near the arm's axis and outboard of the torso flank) is rotated inward about the shoulder, the forearm and glove then by a further turn about the elbow, blended over the elbow.
    Vertices of the torso and coat are not touched, so the arm sinks into the flank at the armpit instead of tearing it."""
    out = co.copy(); a = np.zeros(len(co))
    for s_, sd in (('L', 1), ('R', -1)):
        sh, el, hd, el2, hd2 = _king_arm_chain(J0, s_, sd); au, af = KING_ADD
        d = np.minimum(np.minimum(seg_dist(co, sh, el), seg_dist(co, el, hd)), seg_dist(co, hd, hd + np.array((0, 0, -.12))))
        w = smooth_step((.13 - d) / .05) * smooth_step((co[:, 0] * sd - .205) / .035) * (co[:, 0] * sd > 0)
        U = _rot_xz(co, sh, au, sd); F = _rot_xz(U, el2, af - au, sd); wf = smooth_step((el[2] + .06 - co[:, 2]) / .12)[:, None]
        out += w[:, None] * ((1 - wf) * (U - co) + wf * (F - co)); a = np.maximum(a, w)
    return out


def king_adduct_inv(P, J0):
    p0 = P.copy()
    for _ in range(8): p0 = P - (king_adduct(p0, J0) - p0)
    return p0


def king_arm_warp(view, P, px, py, sc):
    """the texture sheets show the ORIGINAL arms: sample them where each texel of the adducted arm came from"""
    P0 = king_adduct_inv(P, KING_J0)
    if view == 'front': px = px + (P0[:, 0] - P[:, 0]) / sc
    elif view == 'back': px = px - (P0[:, 0] - P[:, 0]) / sc
    return px, py - (P0[:, 2] - P[:, 2]) / sc


PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
for _s in 'LR': PARENT.update({'uA' + _s: 'chest', 'fA' + _s: 'uA' + _s, 'hand' + _s: 'fA' + _s, 'th' + _s: 'hips', 'sh' + _s: 'th' + _s, 'ft' + _s: 'sh' + _s})


def build_armature(J, name='L5rig', parent=None, tips=None):
    arm = bpy.data.armatures.new(name); ao = bpy.data.objects.new(name, arm); bpy.context.scene.collection.objects.link(ao); bpy.context.view_layer.update(); sel_only(ao); bpy.ops.object.mode_set(mode='EDIT')
    PAR = parent or PARENT; tips = tips or {}; kids = {}
    for b, p in PAR.items():
        if p: kids.setdefault(p, []).append(b)
    eb = {}
    for b in PAR:
        e = arm.edit_bones.new(b); e.head = Vector(J[b]); k = kids.get(b)
        if b in tips: tail = Vector(tips[b])
        elif k: tail = Vector(J[k[0]])
        elif b == 'head': tail = Vector(J[b]) + Vector((0, 0, .17))
        elif b.startswith('hand'): tail = Vector(J[b]) + Vector((0, 0, -.09))
        elif b.startswith('ft'): tail = Vector(J[b]) + Vector((0, -.12, -.075))
        else: tail = Vector(J[b]) + Vector((0, 0, -.05))
        if (tail - e.head).length < 1e-4: tail = e.head + Vector((0, 0, -.05))
        e.tail = tail; eb[b] = e
    for b, p in PAR.items():
        if p: eb[b].parent = eb[p]; eb[b].use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT'); return ao


# ------------------------------------------------------------------------------------------------ colours projected from the reference view
def project_colours(o, crop, face_dir=-1, head_z=None, lift=(.78, 1.25), feat_rows=.16, glove_fix=False):
    """Orthographic projection of the crop onto the mesh along Y: the crop's figure bounding box is mapped onto the mesh's x / z extent (the generator built the mesh from this very view).
    Only surfaces that FACE the camera take the image. The back and the sides are not in the picture, so they get a colour from what is known: the median front colour of the same height band
    (jacket, coat, trousers), and in the head region the hair colour (so the face - red shades, eyes, beard - can never be smeared over the back of the head or the bun). Finally a gamma / gain lift
    (col ** g * k) so leather folds and hair read instead of crushing to black. Written as the COLOR_0 attribute `Col`."""
    img = bpy.data.images.load(os.path.join(CROPS, crop), check_existing=False); W, H = img.size                          # Blender has no PIL: read the pixels through bpy (rows run bottom-up)
    im = np.array(img.pixels[:], np.float32).reshape(H, W, 4)[::-1, :, :3]; bpy.data.images.remove(img)
    bg = im[4, 4]; fig = np.abs(im - bg).max(2) > .12; fig[:, :int(W * .30)] = False; fig[:, int(W * .72):] = False     # the sheet's guide lines sit in the margins
    ys, xs = np.where(fig); x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    im0 = im.copy(); fm = fig.copy(); im = im.copy()                                                                 # the mesh silhouette is a few px wider than the line art: grow the figure colours outwards so the paper colour never bleeds in
    for _ in range(4): fm = fm & np.roll(fm, 1, 0) & np.roll(fm, -1, 0) & np.roll(fm, 1, 1) & np.roll(fm, -1, 1)               # erode: the figure's edge pixels are anti-aliased blends with the paper, they must not seed the growth
    for _ in range(56):
        acc = np.zeros_like(im); cnt = np.zeros(fm.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)): acc += np.roll(im, (dy, dx), (0, 1)) * np.roll(fm, (dy, dx), (0, 1))[..., None]; cnt += np.roll(fm, (dy, dx), (0, 1))
        grow = (~fm) & (cnt > 0); im[grow] = acc[grow] / cnt[grow][:, None]; fm |= grow
    me = o.data; me.update(); co = np.array([v.co for v in me.vertices]); nrm = np.array([v.normal for v in me.vertices]); lo, hi = co.min(0), co.max(0)
    # ONE uniform scale from the figure's height (the width is unreliable: sleeves, a held prop and the sheet's guide-line stubs change the bounding box), x centred on the torso (median of the figure's pixels over the chest rows)
    sc = (hi[2] - lo[2]) / (y1 - y0); band = fig[y0 + int((y1 - y0) * .28):y0 + int((y1 - y0) * .48)]; xc = float(np.median(np.where(band)[1]))
    v = 1 - (co[:, 2] - lo[2]) / (hi[2] - lo[2]); px = np.clip((xc + co[:, 0] / sc).astype(int), 0, W - 1); py = np.clip((y0 + v * (y1 - y0)).astype(int), 0, H - 1)
    img_col = np.zeros((len(co), 3), np.float32)
    for dy in (-2, 0, 2):                                                                           # a small neighbourhood: the line art is thin, one pixel would pick the ink
        for dx in (-2, 0, 2): img_col += im[np.clip(py + dy, 0, H - 1), np.clip(px + dx, 0, W - 1)]
    img_col /= 9                                                                                    # nf > 0: the surface faces the camera (face_dir = -1: the front looks toward -Y, so a normal with y < 0 faces it)
    nf = -nrm[:, 1] if face_dir < 0 else nrm[:, 1]
    zrel = co[:, 2]; head0 = (hi[2] - .24) if head_z is None else head_z
    w = smooth_step((nf - .15) / .55); w = np.where(zrel > head0, smooth_step((nf - .30) / .40), w)       # the head turns away sooner: the sides of the skull are hair, not face
    if glove_fix:                                                                                   # the Vampire's black gloves hang at the sides of the red coat: their surfaces face sideways, so the front-facing rule would give them the coat's red; a dark picture colour outboard of the torso takes the image whatever the normal
        gl = (img_col.max(1) < .24) & (np.abs(co[:, 0]) > .19) & (zrel > .50) & (zrel < .95); w = np.where(gl, 1.0, w)
    # per-height-band median of the colours that were seen from the front
    seen = nf > .5; band = np.floor((zrel - lo[2]) / .05).astype(int); bandcol = np.zeros_like(img_col); allmed = np.median(img_col[seen & (zrel < head0)], 0)
    for b in np.unique(band):
        m = seen & (np.abs(band - b) <= 1) & (zrel < head0)
        bandcol[band == b] = np.median(img_col[m], 0) if m.sum() > 25 else allmed
    sat = img_col.max(1) - img_col.min(1); lum = img_col.mean(1); hair = seen & (zrel > head0) & (lum > .45) & (sat < .16)                         # silver / white hair seen from the front of the head
    haircol = np.median(img_col[hair], 0) if hair.sum() > 20 else np.array([.78, .79, .82], np.float32)
    bandcol[zrel > head0] = haircol
    col = w[:, None] * img_col + (1 - w[:, None]) * bandcol * .92
    # face: the line art's shading / hatching at head scale turns into blotches on a 4-14k triangle head. Skin-coloured vertices of the front of the head go to the head's median skin tone (soft blend), hair and the dark features keep their colour.
    hs = (zrel > head0) & (nf > .35); sk_lum = col.mean(1); sk_sat = col.max(1) - col.min(1); skin_like = hs & (col[:, 0] >= col[:, 1] - .02) & (col[:, 1] >= col[:, 2] - .02) & (sk_lum > .40) & (sk_lum < .90) & (sk_sat > .06) & (sk_sat < .40)
    if skin_like.sum() > 30: skin_med = np.median(col[skin_like], 0); col[skin_like] = .35 * col[skin_like] + .65 * skin_med
    col = np.clip(col, 0, 1) ** lift[0] * lift[1]; col = (np.clip(col, 0, 1) ** 2.2).astype(np.float32)        # the image is sRGB-encoded; COLOR_0 in glTF is LINEAR, so convert after the lift (storing the encoded values as they are washes everything out)
    if 'Col' in me.color_attributes: me.color_attributes.remove(me.color_attributes['Col'])
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.concatenate([col, np.ones((len(co), 1), np.float32)], 1).ravel())
    mat = bpy.data.materials.new(o.name + '_mat'); mat.use_nodes = True; nt = mat.node_tree; bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    cn = nt.nodes.new('ShaderNodeVertexColor'); cn.layer_name = 'Col'; nt.links.new(cn.outputs[0], bsdf.inputs['Base Color']); bsdf.inputs['Roughness'].default_value = 1.0
    for k in ('Specular IOR Level', 'Specular'):                                                   # no Fresnel sheen: the white rims on every silhouette in the preview were the specular, not the colours
        if k in bsdf.inputs: bsdf.inputs[k].default_value = 0.0
    me.materials.clear(); me.materials.append(mat)
    def blobs(mask):                                                                                # centroids (mesh x, z) and radius (m) of the left / right halves of a colour mask in the crop
        out = {}; yy, xx = np.where(mask & fig)
        if len(xx) < 6: return out
        mid = xc
        # for a front view the image LEFT is the character's RIGHT (-X)
        for sd, sel in ((-1, xx < mid), (1, xx >= mid)):
            if sel.sum() < 3: continue
            cx, cy = xx[sel].mean(), yy[sel].mean(); r_px = max(2.0, math.sqrt(sel.sum() / math.pi))
            out[sd] = ((cx - xc) * sc, lo[2] + (1 - (cy - y0) / (y1 - y0)) * (hi[2] - lo[2]), r_px * sc)
        return out
    r_, g_, b_ = im0[..., 0], im0[..., 1], im0[..., 2]; top_rows = np.zeros_like(fig); top_rows[y0:y0 + int((y1 - y0) * feat_rows)] = True                        # the face is in the top 16 % of the figure (12.5 % for the Vampire, whose red collar starts at 13.5 %)
    feat = {'red': blobs((r_ > .60) & (g_ < .32) & (b_ < .32) & top_rows), 'green': blobs((g_ > r_ + .12) & (g_ > b_ + .04) & (g_ > .42) & top_rows), 'cyan': blobs((b_ > .70) & (g_ > .62) & (r_ < .55) & top_rows)}
    return col, feat


# ------------------------------------------------------------------------------------------------ skinning
def seg_dist(p, a, b):
    ab = b - a; t = np.clip(((p - a) @ ab) / (ab @ ab + 1e-9), 0, 1); q = a + t[:, None] * ab; return np.linalg.norm(p - q, axis=1)


def smooth_step(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)


ARM_RE = re.compile(r'^(uA|fA|hand)[LR]$'); LEG_RE = re.compile(r'^(th|sh|ft)[LR]$'); FING_RE = re.compile(r'^(fg[LR]\d_[abc]|thumb[LR]_[ab])$')
def side_of(b): return 1 if re.search(r'([LR])(?=\d|_|$)', b).group(1) == 'L' else -1


def finger_joints(o, J, k=1.0, glove=None, ext=.03):
    """NEW (Vampire): finger bones fgL0..3_a/b/c (0 = little finger, 3 = index, as the 'fg' pivots of l5_rigs.js hand()) and thumbL_a/b, parented to handL / handR. The sculpt's hand is measured, not assumed: the vertices
    around the fitted wrist joint (outboard of the torso, from just above the wrist down to the claw tips) give the hand's length, thickness and centre. The palm is the upper ~42 % of that length (the hand bone keeps it), the four
    fingers share the rest (segments .40 / .33 / .27), the claw is the last bone's tip. The arms hang palm-in, so the fingers are spread along Y (front-back): index in front, little finger behind; the thumb sits in front and a little
    medial, two bones. Returns (joint heads, tips of the last bones, parents, per-hand info for the weights and anchors)."""
    co = np.array([v.co for v in o.data.vertices]); head, tip, par, info = {}, {}, {}, {}
    for s, sd in (('L', 1), ('R', -1)):
        hx, hy, hz = J['hand' + s]
        m = (np.abs(co[:, 0] - hx) < .085) & (np.abs(co[:, 1] - hy) < .085) & (co[:, 2] < hz + .03) & (co[:, 2] > hz - .30) & (co[:, 0] * sd > .17)
        if glove is not None: m &= glove                                                                      # the coat skirt hangs right beside the hand: only the glove-coloured (black) vertices count
        zmin = float(np.percentile(co[m][:, 2], 1)) if m.sum() > 20 else hz - .20; Lh = max(.10, hz - zmin); zb = hz - .42 * Lh; Lf = zb - zmin + ext                                  # ext: the new fingers are ~3 cm longer than the sculpt's mitten
        low = m & (co[:, 2] < zb + .02); ys = co[low][:, 1] if low.sum() > 10 else np.array([hy - .03, hy + .03]); y0, y1 = float(np.percentile(ys, 4)), float(np.percentile(ys, 96)); span = max(.04, y1 - y0)
        xf = float(np.median(co[low][:, 0])) if low.sum() > 10 else hx
        seg = (.40, .33, .27); yp, yi = y1 - .12 * span, y0 + .34 * span                                  # little finger (back) .. index (front)
        ym = (yp + yi) / 2; sp = max(.0188, span * .25)                                              # finger pitch: at least 1.35 cm so the tubes stay separate
        for i in range(4):
            fy = ym + (i - 1.5) * sp; z = zb; ln = Lf * (1.0 - .06 * abs(i - 1.5) / 1.5)               # the middle fingers are a little longer
            for n, sg in zip('abc', seg):
                nm = 'fg%s%d_%s' % (s, i, n); head[nm] = (xf, fy, z); par[nm] = 'hand' + s if n == 'a' else 'fg%s%d_%s' % (s, i, 'abc'[('abc'.index(n)) - 1]); z -= ln * sg
            tip['fg%s%d_c' % (s, i)] = (xf, fy, zb - ln)
        tz = hz - .22 * Lh; tx = hx - sd * .012; ty = y0 + .10 * span; tl = .36 * Lh + .02
        head['thumb%s_a' % s] = (tx, ty, tz); par['thumb%s_a' % s] = 'hand' + s; head['thumb%s_b' % s] = (tx, ty - .008, tz - tl * .55); par['thumb%s_b' % s] = 'thumb%s_a' % s; tip['thumb%s_b' % s] = (tx, ty - .014, tz - tl)
        tip['hand' + s] = (hx, (y0 + y1) / 2, zb + .005)                                                    # the hand bone runs from the wrist to the knuckle line
        info[s] = dict(zb=zb, zmin=zmin, centre=(xf, (y0 + y1) / 2, hz - .24 * Lh), n=int(m.sum()), Lh=Lh, span=span)
        log('hand', s, 'verts', int(m.sum()), 'length', round(Lh, 3), 'finger base z', round(zb, 3), 'y span', round(span, 3))
    return head, tip, par, info


def skin(o, ao, J, arm_clamp=True, leg_ramp=None, torso_passes=10, parent=None, tips=None, fing=None, skirt=None, skirt_leg=.30, skirt_keep2=.30, skirt_wid=.30, arm_block=None, arm_radius=None, fixed=None, write=True, foot_cap=False, bone_mask=None, sc=1.0, arm_ramp=.06, coat=None):
    """proximity weights: each vertex follows the bones whose segment is nearest (inverse-distance^3, 3 strongest bones, normalised) and the weights are smoothed over the mesh edges. Bone heat is not used:
    generator meshes are not manifold, so heat fails or leaves ungrouped vertices.
    arm_clamp: the arm bones (uA / fA / hand, and the finger bones) only influence vertices OUTSIDE the torso: the influence ramps in from |x| = .17 to .23 (the torso half width; at the shoulder the edge moves in to |x| = .12 so the
      shoulder cap still follows the arm), so lifting an arm to hold the guitar never drags the jacket flank, skirt or hips with it.
    leg_ramp = (z_full, z_zero): the leg bones (th / sh / ft) fade out between those heights, so the jacket skirt and the waist follow the hips, not the thighs (the Guitarist's jacket ends at the hips).
    torso_passes: extra smoothing of the hips / spine / chest columns only, so the pelvis and spine bend as one skin, not in steps.
    parent / tips / fing (Vampire): the armature with the finger bones. A finger bone only claims vertices within 3.2 cm of its segment and below the knuckle line (the palm stays on the hand bone); the smoothing
      never washes a finger out (the finger columns keep at least 75 % of their raw weight); the claw (everything below the last bone's head) is the last bone's, fully.
    arm_block (Vampire): per-vertex 0..1; the arm and finger bones lose that share of their weight (the coat skirt flares right under the hanging hand, so by proximity it would be dragged along with every raised arm).
    skirt (Vampire): per-vertex 0..1 coat-skirt mask. On the skirt the leg bones keep only `skirt_leg` of their weight at the hem and the rest goes to the hips, so the billow does not drag the legs along."""
    PAR = parent or PARENT; tips = tips or {}; co = np.array([v.co for v in o.data.vertices]); names = list(PAR); kids = {}
    for b, p in PAR.items():
        if p: kids.setdefault(p, []).append(b)
    seg = {}
    for b in names:
        a = np.array(J[b], float); k = kids.get(b)
        if b in tips: t = np.array(tips[b], float)
        elif k: t = np.array(J[k[0]], float)
        else: t = a + (np.array([0, 0, .17]) if b == 'head' else np.array([0, 0, -.09]) if b.startswith('hand') else np.array([0, -.1, -.07]) if b.startswith('ft') else np.array([0, 0, -.05]))
        seg[b] = (a, t)
    d = np.stack([seg_dist(co, *seg[b]) for b in names], 1)
    isarm = [bool(ARM_RE.match(b) or FING_RE.match(b)) for b in names]
    for i, b in enumerate(names):                                                           # limbs do not claim the central column of the torso / head
        if isarm[i]: sd = side_of(b); d[:, i] += np.where((co[:, 0] * sd < .12 * sc) & (co[:, 2] > J['hips'][2] - .05), .25, 0)
    W = 1 / (d + .02) ** 3
    ax, az = np.abs(co[:, 0]), co[:, 2]
    if arm_clamp:
        xin = (.17 - .05 * smooth_step((az - 1.25 * sc) / (.08 * sc))) * sc; f = smooth_step((ax - xin) / (arm_ramp * sc))      # sc: the character's scale against the 1.66 m rig (the King is 1.9 m)
        for i, b in enumerate(names):
            if isarm[i]: W[:, i] *= np.maximum(f, 1e-4)
    if leg_ramp:
        f = 1 - smooth_step((az - leg_ramp[0]) / (leg_ramp[1] - leg_ramp[0]))
        for i, b in enumerate(names):
            if LEG_RE.match(b): W[:, i] *= np.maximum(f, 1e-4)
    if foot_cap:                                                                             # a foot bone never claims anything above the shin (a hand hanging beside the thigh would otherwise take foot weight once the arm bones are blocked)
        for i, b in enumerate(names):
            if b.startswith('ft'): W[:, i] *= np.maximum(1 - smooth_step((az - .30 * sc) / (.15 * sc)), 1e-4)
            if b.startswith('sh'): W[:, i] *= np.maximum(1 - smooth_step((az - .62 * sc) / (.15 * sc)), 1e-4)
    if arm_block is not None:
        for i, b in enumerate(names):
            if isarm[i]: W[:, i] *= np.maximum(1 - arm_block, 1e-4)
    if bone_mask:                                                                            # per-bone vertex multipliers (the werewolf's jaw, ears and tail only claim their own region)
        for b_, m_ in bone_mask.items():
            if b_ in names: W[:, names.index(b_)] *= np.maximum(m_, 1e-4)
    if arm_radius:                                                                           # an arm bone only moves what is close to it (a sleeve is ~5 cm thick): the coat skirt flaring beside a raised arm stays out
        for i, b in enumerate(names):
            if ARM_RE.match(b) and not b.startswith('uA'): W[:, i] *= np.maximum(1 - smooth_step((d[:, i] - arm_radius) / .035), 1e-4)
    fcols = [i for i, b in enumerate(names) if FING_RE.match(b)]
    if fing: W[:, fcols] = 0                                                                 # the finger bones only ever weight the finger tubes (`fixed` rows below); the palm is the hand bone's
    ktop = 3
    keep = np.argsort(-W, 1)[:, :ktop]; M = np.zeros_like(W); np.put_along_axis(M, keep, np.take_along_axis(W, keep, 1), 1); M /= M.sum(1, keepdims=True); M0 = M.copy()
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); nb = [[e.other_vert(v).index for e in v.link_edges] for v in bm.verts]; bm.free()
    for _ in range(6):                                                                      # Laplacian smoothing of the weights over the surface
        N = np.array([M[n].mean(0) if n else M[i] for i, n in enumerate(nb)]); M = .5 * M + .5 * N
    tcols = [names.index(b) for b in ('hips', 'spine', 'chest')]
    for _ in range(torso_passes):                                                           # extra smoothing of the pelvis / spine / chest columns only
        N = np.array([M[n].mean(0) if n else M[i] for i, n in enumerate(nb)]); M[:, tcols] = .4 * M[:, tcols] + .6 * N[:, tcols]; M /= M.sum(1, keepdims=True)
    if skirt is not None:                                                                    # coat skirt: the legs keep a little (skirt_leg at the hem), the rest of their weight goes to the hips
        lcols = [i for i, b in enumerate(names) if LEG_RE.match(b)]; cut = (1 - skirt_leg) * np.clip(skirt, 0, 1); lost = M[:, lcols].sum(1) * cut; M[:, lcols] *= (1 - cut)[:, None]; M[:, names.index('hips')] += lost
        # deep step: the front / back panel spans both legs, and by proximity every hem vertex follows ONE leg, so the hem tears into shards where the neighbours pick different legs. The legs' share is shared between the two sides across
        # the middle (smooth over |x| < wid/2: left at x > 0), so the panel follows the pair, and the hem keeps `skirt_keep2` of the (already reduced) leg share. Pose-B edge stretch on the skirt: 10.8x -> 2.9x, none above 3x.
        Ls = [names.index(b) for b in names if LEG_RE.match(b) and side_of(b) > 0]; Rs = [names.index(b) for b in names if LEG_RE.match(b) and side_of(b) < 0]; kk = np.clip(skirt, 0, 1)
        lt = M[:, Ls + Rs].sum(1); c2 = (1 - skirt_keep2) * kk; M[:, Ls + Rs] *= (1 - c2)[:, None]; M[:, names.index('hips')] += lt * c2
        lt = M[:, Ls + Rs].sum(1); lw = M[:, Ls].sum(1); rw = M[:, Rs].sum(1); sL = smooth_step(co[:, 0] / (skirt_wid * sc) * .5 + .5)
        tgt = (1 - kk) * (lw / np.maximum(lt, 1e-6)) + kk * sL
        Ls.sort(key=lambda i: ('th', 'sh', 'ft').index(names[i][:2])); Rs.sort(key=lambda i: ('th', 'sh', 'ft').index(names[i][:2]))                # th / sh / ft in the same order on both sides
        fk = smooth_step(kk / .15); ty = M[:, Ls] + M[:, Rs]; ty = np.stack([ty[:, 0] + fk * (ty[:, 1] + ty[:, 2]), ty[:, 1] * (1 - fk), ty[:, 2] * (1 - fk)], 1)   # the same split on both sides; a coat hem hangs from the thighs, so on the skirt the shin / foot share folds into the thigh
        M[:, Ls] = ty * tgt[:, None]; M[:, Rs] = ty * (1 - tgt)[:, None]; M /= np.maximum(M.sum(1, keepdims=True), 1e-6)     # (glTF keeps 4 influences: hips + thL + thR is 3, so no side is dropped at the middle)
    if coat is not None:                                                                     # a long coat (the King): the leg share changes over a few centimetres where the coat leaves the legs, and in a deep step the legs move half a metre, so the hem tears there. coat = (mask 0..1, passes): the weights of the coat are smoothed over the surface (every neighbour moves alike) and the shin / foot share folds into the thigh (a coat hangs from the thighs)
        cm_, passes_ = coat; cm_ = np.clip(cm_, 0, 1)
        for _ in range(passes_):
            N = np.array([M[n].mean(0) if n else M[i] for i, n in enumerate(nb)]); M = (1 - cm_)[:, None] * M + cm_[:, None] * N
        for sd_ in ('L', 'R'):
            th_, sh_, ft_ = (names.index(b + sd_) for b in ('th', 'sh', 'ft')); M[:, th_] += cm_ * (M[:, sh_] + M[:, ft_]); M[:, sh_] *= (1 - cm_); M[:, ft_] *= (1 - cm_)
        M /= np.maximum(M.sum(1, keepdims=True), 1e-6)
    if fixed:                                                                                # explicit rows (finger tubes): each ring of a finger shares between its own two bones, nothing else
        for idx, wd in fixed.items():
            M[idx] = 0
            for b, w in wd.items(): M[idx, names.index(b)] = w
    k4 = np.argsort(-M, 1)[:, :4]; M4 = np.zeros_like(M); np.put_along_axis(M4, k4, np.take_along_axis(M, k4, 1), 1); M = M4; M[M < .02] = 0; M /= M.sum(1, keepdims=True)
    if not write: return M, names
    o.vertex_groups.clear(); vg = {b: o.vertex_groups.new(name=b) for b in names}
    for i in range(len(co)):
        for j in np.nonzero(M[i])[0]: vg[names[j]].add([i], float(M[i, j]), 'REPLACE')
    for m in list(o.modifiers): o.modifiers.remove(m)
    mod = o.modifiers.new('Armature', 'ARMATURE'); mod.object = ao; o.parent = ao
    return M


def write_skin(o, ao, names, M):
    o.vertex_groups.clear(); vg = {b: o.vertex_groups.new(name=b) for b in names}
    for i in range(len(M)):
        for j in np.nonzero(M[i])[0]: vg[names[j]].add([i], float(M[i, j]), 'REPLACE')
    for m in list(o.modifiers): o.modifiers.remove(m)
    mod = o.modifiers.new('Armature', 'ARMATURE'); mod.object = ao; o.parent = ao


# ------------------------------------------------------------------------------------------------ mesh surgery (Vampire)
def mesh_arrays(o):
    me = o.data; n = len(me.vertices); co = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', co)
    F = np.empty(len(me.polygons) * 3, np.int64); me.polygons.foreach_get('vertices', F)
    col = np.empty(n * 4, np.float32); me.color_attributes['Col'].data.foreach_get('color', col); att = {}
    for nm in ('_SKIRT', '_HAIR'):
        a = np.empty(n, np.float32); me.attributes[nm].data.foreach_get('value', a); att[nm] = a
    return co.reshape(-1, 3).astype(float), F.reshape(-1, 3), col.reshape(-1, 4).astype(float), att


def set_mesh(o, co, F, col, att, flat=None):
    me = o.data; me.clear_geometry()
    for nm in list(me.color_attributes.keys()): me.color_attributes.remove(me.color_attributes[nm])
    for nm in ('_SKIRT', '_HAIR'):
        if nm in me.attributes: me.attributes.remove(me.attributes[nm])
    me.from_pydata(co.tolist(), [], F.tolist()); me.update()
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', col.astype(np.float32).ravel())
    for nm, a in att.items(): at = me.attributes.new(nm, 'FLOAT', 'POINT'); at.data.foreach_set('value', a.astype(np.float32))
    sm = np.ones(len(F), bool)
    if flat is not None and len(flat): sm[flat] = False
    me.polygons.foreach_set('use_smooth', sm); me.update()


def edge_counts(F):
    E = np.sort(F[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2), 1); key = E[:, 0].astype(np.int64) * (F.max() + 1) + E[:, 1]; u, inv, cnt = np.unique(key, return_inverse=True, return_counts=True)
    return E, cnt[inv]


def tube(rings, apex, seg, base):
    """rings: [(centre, rx, ry, {bone: w})] top to bottom, apex: (point, {bone: w}); a tube hanging down, outward normals, closed by a cone. Returns verts, weights, tris (indices from `base`)."""
    V, Wt, T = [], [], []
    for c, rx, ry, w in rings:
        for j in range(seg): a = 2 * math.pi * j / seg; V.append((c[0] + rx * math.cos(a), c[1] + ry * math.sin(a), c[2])); Wt.append(w)
    for r in range(len(rings) - 1):
        for j in range(seg):
            a, b, c, d = base + r * seg + j, base + r * seg + (j + 1) % seg, base + (r + 1) * seg + j, base + (r + 1) * seg + (j + 1) % seg; T += [(a, c, b), (b, c, d)]
    V.append(apex[0]); Wt.append(apex[1]); ai = base + len(V) - 1; last = base + (len(rings) - 1) * seg
    for j in range(seg): T.append((last + j, ai, last + (j + 1) % seg))
    return V, Wt, T


def hand_surgery(co, F, col, att, FJ, tips, finfo, glove, mobile, radii=None):
    """Replaces each sculpt mitten's finger half with real fingers. The faces of the glove below the knuckle line are deleted, the palm's cut loop is closed with a fan, and four finger tubes + a thumb (rings at every joint, a pointed claw cone at the tip, glove colour) are added, each ring weighted
    explicitly to its own two bones (`fixed`): the palm keeps the hand bone. Returns the new arrays and the fixed weight rows."""
    n0 = len(co); gc = np.median(col[glove][:, :3], 0) if glove.sum() else np.array([.01, .01, .012]); tri = co[F]; delete = np.zeros(len(F), bool)
    def inbox(P, s, sd):                                                                     # the hand's own box (the coat has dark folds too): +-7.5 cm around the measured hand centre
        cx, cy, _ = finfo[s]['centre']; return (np.abs(P[..., 0] - cx) < .075) & (np.abs(P[..., 1] - cy) < .075) & (P[..., 0] * sd > .17)
    for s, sd in (('L', 1), ('R', -1)): delete |= glove[F].all(1) & (tri[:, :, 2].max(1) < finfo[s]['zb'] + .004) & inbox(tri.mean(1), s, sd)
    Fk = F[~delete]; E, cnt = edge_counts(Fk); bnd = np.unique(E[cnt == 1], axis=0); new_F = []; cap_c = []
    for s, sd in (('L', 1), ('R', -1)):
        zb = finfo[s]['zb']; ok = glove[bnd[:, 0]] & glove[bnd[:, 1]] & (np.abs(co[bnd[:, 0], 2] - zb) < .02) & (np.abs(co[bnd[:, 1], 2] - zb) < .02) & inbox(co[bnd[:, 0]], s, sd) & inbox(co[bnd[:, 1]], s, sd); lp = bnd[ok]
        if not len(lp): log('no cut loop for hand', s); continue
        c = co[np.unique(lp)].mean(0); c[2] = co[np.unique(lp), 2].min() - .004; cap_c.append((s, c, lp))
    used = np.zeros(n0, bool); used[Fk.ravel()] = True; remap = np.cumsum(used) - 1; co2 = co[used]; col2 = col[used]; att2 = {k_: v[used] for k_, v in att.items()}; F2 = remap[Fk]
    V, C, Wt, T = [], [], [], []; base = len(co2)
    def add(vs, ws, ts, tint):
        nonlocal base
        V.extend(vs); Wt.extend(ws); T.extend(ts); base += len(vs)
    for s, c, lp in cap_c:                                                                       # cap fan (normals down)
        ci = base; add([tuple(c)], [{}], [], None)
        for a, b in lp:
            ra, rb = remap[a], remap[b]; n_ = np.cross(co2[rb] - co2[ra], c - co2[ra])
            T.append((ra, rb, ci) if n_[2] < 0 else (rb, ra, ci))
    seg = 5 if mobile else 8; fx = {}
    def digit(heads, bones, tp, hd, r0, r1, dr):
        """rings: the palm end, every joint (blend of the two bones around it) and, on Full, the middle of every segment (pure); closed by a rounded tip (the claw is a separate mesh)"""
        H = [np.array(h) for h in heads] + [np.array(tp)]; pts = [(H[0] - dr * .009, {hd: 1.0}), (H[0], {hd: .5, bones[0]: .5})]
        for j in range(1, len(H) - 1): pts += [((H[j - 1] + H[j]) / 2, {bones[j - 1]: 1.0}), (H[j], {bones[j - 1]: .5, bones[j]: .5})]
        pts += [((H[-2] + H[-1]) / 2, {bones[-1]: 1.0}), (H[-1], {bones[-1]: 1.0})]
        if mobile: pts = [pts[1]] + [p_ for k_, p_ in enumerate(pts) if k_ >= 2 and k_ % 2 == 1]
        n = len(pts); rad = [r0 + (r1 - r0) * q / (n - 1) for q in range(n)]
        return tube([(p_, r, r, w) for (p_, w), r in zip(pts, rad)], (tuple(np.array(tp) + dr * .006), {bones[-1]: 1.0}), seg, base)
    for s in 'LR':
        for i in range(4):
            heads = [FJ['fg%s%d_%s' % (s, i, n)] for n in 'abc']; bn = ['fg%s%d_%s' % (s, i, n) for n in 'abc']
            vs, ws, ts = digit(heads, bn, tips['fg%s%d_c' % (s, i)], 'hand' + s, *(radii['f'] if radii else (.0056, .0040)), np.array([0, 0, -1.0])); add(vs, ws, ts, None)
        ha, hb = np.array(FJ['thumb%s_a' % s]), np.array(FJ['thumb%s_b' % s]); dr = (hb - ha) / np.linalg.norm(hb - ha)
        vs, ws, ts = digit([ha, hb], ['thumb%s_a' % s, 'thumb%s_b' % s], tips['thumb%s_b' % s], 'hand' + s, *(radii['t'] if radii else (.0072, .0048)), dr); add(vs, ws, ts, None)
    nv = len(V); co2 = np.concatenate([co2, np.array(V)]) if nv else co2; ccol = np.tile(np.append(gc, 1.0), (nv, 1)); col2 = np.concatenate([col2, ccol])
    for k_ in att2: att2[k_] = np.concatenate([att2[k_], np.zeros(nv, np.float32)])
    F2 = np.concatenate([F2, np.array(T, np.int64)]); start = len(co2) - nv; fixed = {start + q: w for q, w in enumerate(Wt) if w}
    log('hands: deleted', int(delete.sum()), 'mitten faces, added', len(T), 'triangles')
    return co2, F2, col2, att2, fixed


def classify_sleeve(co, F, aw, crease_k=40.0, min_island=300, seeds=None):
    """Which faces are sleeve (arm) and which are coat. The arm weights alone are ambiguous where the forearm rests on the coat (both sides have a high arm weight), so the border is found on the surface: a multi-source Dijkstra from sleeve seeds
    (arm weight > .8) and coat seeds (< .2), where an edge costs its length times (1 + crease_k * concave angle): the two labels meet at the concave creases between sleeve and flank. Small islands are then absorbed (the finger tubes stay)."""
    import heapq
    n = len(co); fn = np.cross(co[F[:, 1]] - co[F[:, 0]], co[F[:, 2]] - co[F[:, 0]]); fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12
    he = F[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2); opp = F[:, [2, 2, 0, 0, 1, 1]].reshape(-1); fid = np.repeat(np.arange(len(F)), 3); key = np.sort(he, 1); key = key[:, 0].astype(np.int64) * n + key[:, 1]; order = np.argsort(key, kind='stable'); ks = key[order]
    cost = {}; pairs = np.nonzero(ks[1:] == ks[:-1])[0]
    ang = {}
    for i in pairs:
        e1, e2 = order[i], order[i + 1]; f1, f2 = fid[e1], fid[e2]; cosv = float(np.clip(fn[f1] @ fn[f2], -1, 1)); a_ = math.acos(cosv); conc = float((co[opp[e2]] - co[he[e1][0]]) @ fn[f1]) > 1e-5
        ang[int(ks[i])] = a_ if conc else 0.0
    adj = [[] for _ in range(n)]
    for kk in np.unique(key):
        u, v = int(kk // n), int(kk % n); w = float(np.linalg.norm(co[u] - co[v])) * (1 + crease_k * ang.get(int(kk), 0.0)); adj[u].append((v, w)); adj[v].append((u, w))
    dist = np.full(n, np.inf); lab = np.full(n, -1); h = []
    sl = aw > .8
    if seeds is not None: sl = sl | seeds
    for v in np.nonzero(sl)[0]: dist[v] = 0; lab[v] = 1; h.append((0.0, int(v)))
    for v in np.nonzero((aw < .2) & ~sl)[0]: dist[v] = 0; lab[v] = 0; h.append((0.0, int(v)))
    heapq.heapify(h)
    while h:
        d, u = heapq.heappop(h)
        if d > dist[u]: continue
        for v, w in adj[u]:
            if d + w < dist[v]: dist[v] = d + w; lab[v] = lab[u]; heapq.heappush(h, (d + w, v))
    lab[lab < 0] = (aw[lab < 0] > .5).astype(int); sleeve = lab[F].sum(1) >= 2
    fk = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); fk = fk[:, 0].astype(np.int64) * n + fk[:, 1]; fi = np.tile(np.arange(len(F)), 3); o2 = np.argsort(fk, kind='stable'); k2 = fk[o2]; same = np.nonzero(k2[1:] == k2[:-1])[0]
    nb = [[] for _ in range(len(F))]
    for i in same: a_, b_ = fi[o2[i]], fi[o2[i + 1]]; nb[a_].append(b_); nb[b_].append(a_)
    fully_arm = (aw[F] > .97).all(1)
    NB = np.full((len(F), 3), -1, np.int64)
    for f_, l_ in enumerate(nb): NB[f_, :len(l_)] = l_[:3]
    for _ in range(6):                                                                        # majority filter: a face whose neighbours (at least 2 of 3) disagree flips, which removes the saw-tooth along the class border (and so the thin spikes of the patches)
        nbs = np.where(NB >= 0, sleeve[np.maximum(NB, 0)], sleeve[:, None]); agree = (nbs == sleeve[:, None]).sum(1); flip = (agree <= 1) & ~fully_arm
        if not flip.any(): break
        sleeve = np.where(flip, ~sleeve, sleeve)
    for want in (True, False):                                                                # absorb small islands of either class
        seen = np.zeros(len(F), bool)
        for f0 in range(len(F)):
            if seen[f0] or sleeve[f0] != want: continue
            comp = [f0]; seen[f0] = True; q = 0
            while q < len(comp):
                for g in nb[comp[q]]:
                    if not seen[g] and sleeve[g] == want: seen[g] = True; comp.append(g)
                q += 1
            if len(comp) < (min_island if want else min_island // 3) and not fully_arm[comp].mean() > .5: sleeve[comp] = not want
    return sleeve


def split_seam(co, F, col, att, M, names, z0=1.32, h=.08, seeds=None, cuffs=None, min_island=300):
    """Separates sleeve and coat. A face is sleeve when most of its vertices follow the arm bones; the mesh is split along the sleeve / coat border (every shared vertex becomes two coincident copies), so the arm can swing free of the flank:
    the sleeve copies follow ONLY the arm bones, the coat copies ONLY chest / spine / hips / legs, blended back to the original smooth weights above the armpit (z0) so the shoulder stays one skin. Each side's open border is then
    closed with its own patch (triangle fill; flat shaded, so the crease does not smear the normals): the coat gets the flank under the arm, the sleeve gets its inner wall."""
    ac = [i for i, b in enumerate(names) if ARM_RE.match(b) or FING_RE.match(b)]; nc = [i for i in range(len(names)) if i not in ac]; aw = M[:, ac].sum(1); t = smooth_step((z0 - co[:, 2]) / h)[:, None]
    Ma = M.copy(); Ma[:, nc] = 0; sa = Ma.sum(1, keepdims=True); Ma = np.where(sa > 1e-6, Ma / np.maximum(sa, 1e-9), M)
    Mc = M.copy(); Mc[:, ac] = 0; sc = Mc.sum(1, keepdims=True); Mc = np.where(sc > 1e-6, Mc / np.maximum(sc, 1e-9), M); ch = names.index('chest'); bad = (sc[:, 0] <= 1e-6); Mc[bad] = 0; Mc[bad, ch] = 1
    Ms = (1 - t) * M + t * Ma; Mcc = (1 - t) * M + t * Mc
    sleeve = classify_sleeve(co, F, aw, seeds=seeds, min_island=min_island); n = len(co); useS = np.zeros(n, bool); useC = np.zeros(n, bool); useS[F[sleeve].ravel()] = True; useC[F[~sleeve].ravel()] = True
    mixed = useS & useC; mi = np.nonzero(mixed)[0]; nidx = np.full(n, -1, np.int64); nidx[mi] = n + np.arange(len(mi)); F2 = F.copy(); Fs = F[sleeve]; F2[sleeve] = np.where(mixed[Fs], nidx[Fs], Fs)
    co2 = np.concatenate([co, co[mi]]); col2 = np.concatenate([col, col[mi]]); att2 = {k_: np.concatenate([v, v[mi]]) for k_, v in att.items()}
    if cuffs:                                                                                  # strapped cuffs: the sleeve's flare around the wrist is pulled in toward the forearm axis (the glove is excluded by its colour)
        vs_ = np.unique(F2[sleeve].ravel()); blk = (col2[vs_, :3] ** (1 / 2.2)).max(1) < .15
        for a_, b_, sd_, zw_, rc_ in cuffs:
            ab_ = b_ - a_; t_ = ((co2[vs_] - a_) @ ab_) / (ab_ @ ab_); P_ = a_ + t_[:, None] * ab_; d_ = co2[vs_] - P_; r_ = np.linalg.norm(d_[:, [0, 1]], axis=1); z_ = co2[vs_, 2]
            lim = rc_ + (.115 - rc_) * smooth_step((z_ - (zw_ + .05)) / .15); m_ = (~blk) & (co2[vs_, 0] * sd_ > .15) & (z_ < zw_ + .22) & (z_ > zw_ - .06) & (r_ > lim) & (r_ < .2)
            co2[vs_[m_], 0] = P_[m_, 0] + d_[m_, 0] * (lim[m_] / r_[m_]); co2[vs_[m_], 1] = P_[m_, 1] + d_[m_, 1] * (lim[m_] / r_[m_]); log('cuff', 'L' if sd_ > 0 else 'R', int(m_.sum()), 'sleeve vertices pulled in to r <=', round(rc_, 3))
    Mo = np.concatenate([np.where(useC[:, None], Mcc, Ms), Ms[mi]]); seam = np.zeros(len(co2), bool); seam[mi] = True; seam[n:] = True
    Eu, _c = edge_counts(F2); Eu = np.unique(Eu, axis=0); iC = mi; iS = n + np.arange(len(mi))
    for _ in range(4):                                                                        # relax the border: the two copies of a split vertex move together (no gap at rest) to the mean of both sides' neighbours, so the saw-tooth of the class border does not become spikes in the patches
        acc = np.zeros_like(co2); cn = np.zeros(len(co2)); np.add.at(acc, Eu[:, 0], co2[Eu[:, 1]]); np.add.at(acc, Eu[:, 1], co2[Eu[:, 0]]); np.add.at(cn, Eu[:, 0], 1); np.add.at(cn, Eu[:, 1], 1); tg = acc / np.maximum(cn, 1)[:, None]
        tm = .5 * (tg[iC] + tg[iS]); co2[iC] = co2[iC] + .5 * (tm - co2[iC]); co2[iS] = co2[iC]
    E, cnt = edge_counts(F2); keyF = F2[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2); fcls = np.repeat(np.arange(len(F2)), 3); flat = []; extra = []; log('seam: sleeve faces', int(sleeve.sum()), 'coat faces', int((~sleeve).sum()), 'split verts', len(mi))
    addV, addC, addA, addM = [], [], [], []
    def border(Fx):
        Ex, cx = edge_counts(Fx); bb = np.unique(Ex[cx == 1], axis=0); return bb[seam[bb[:, 0]] & seam[bb[:, 1]]]
    for cls_s in (True, False):
        fm = np.nonzero(sleeve == cls_s)[0]; Fc = F2[fm]; b = border(Fc)
        if not len(b): continue
        par_ = {}
        def fnd(x):
            while par_.setdefault(x, x) != x: par_[x] = par_[par_[x]]; x = par_[x]
            return x
        for u, v in b.tolist(): par_[fnd(u)] = fnd(v)
        groups = {}
        for u, v in b.tolist(): groups.setdefault(fnd(u), []).append((u, v))
        tl = []; nfan = 0; nloops = len(groups)
        for edges in groups.values():                                                           # one border loop at a time (fed together, triangle_fill bridges separate loops with a sheet)
            bm = bmesh.new(); vs = {}
            def gv(i):
                if i not in vs: vs[i] = bm.verts.new(co2[i]); vs[i].index = len(vs) - 1
                return vs[i]
            ed = [bm.edges.new((gv(int(a)), gv(int(c)))) for a, c in edges]; inv = {v: i for i, v in vs.items()}; got = []
            try: res = bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=ed)['geom']; got = [tuple(inv[v] for v in f.verts) for f in res if isinstance(f, bmesh.types.BMFace)]
            except Exception as ex: pass
            bm.free()
            if len(got) >= len(edges) - 2 and len(got) > 0: tl += got; continue                  # a closed loop of n edges gives n - 2 triangles
            vsx = sorted({x for e in edges for x in e}); ci = len(co2) + len(addV); addV.append(co2[vsx].mean(0)); addC.append(col2[vsx].mean(0)); addA.append({k_: v[vsx].mean() for k_, v in att2.items()}); addM.append(Mo[vsx].mean(0)); nfan += len(edges)
            tl += [(u, v, ci) for u, v in edges]                                                 # pinched or self-touching loop: fan it from its centre
        T = np.array(tl, np.int64).reshape(-1, 3)
        cox = np.concatenate([co2, np.array(addV).reshape(-1, 3)]) if addV else co2
        bm2 = bmesh.new(); vv = {}                                                              # orient the patch consistently with the surface it closes: recalc normals over (class faces + patch)
        def g2(i):
            if i not in vv: vv[i] = bm2.verts.new(cox[i]); vv[i].index = len(vv) - 1
            return vv[i]
        for f in Fc.tolist():
            try: bm2.faces.new([g2(i) for i in f])
            except ValueError: pass
        newf = []
        for f in T.tolist():
            try: newf.append(bm2.faces.new([g2(i) for i in f]))
            except ValueError: newf.append(None)
        bmesh.ops.recalc_face_normals(bm2, faces=list(bm2.faces)); inv2 = {v: i for i, v in vv.items()}
        T = np.array([[inv2[v] for v in f.verts] if f is not None else list(t3) for f, t3 in zip(newf, T.tolist())], np.int64); bm2.free()
        extra.append(T); log('seam fill', 'sleeve' if cls_s else 'coat', len(T), 'triangles from', len(b), 'border edges in', nloops, 'loops', '(fan fallback %d edges)' % nfan if nfan else '')
    if addV:
        co2 = np.concatenate([co2, np.array(addV)]); col2 = np.concatenate([col2, np.array(addC)]); att2 = {k_: np.concatenate([v, np.array([a[k_] for a in addA], np.float32)]) for k_, v in att2.items()}; Mo = np.concatenate([Mo, np.array(addM)]); seam = np.concatenate([seam, np.ones(len(addV), bool)])
    if extra: T = np.concatenate(extra); flat = np.arange(len(F2), len(F2) + len(T)); F2 = np.concatenate([F2, T])
    E3, c3 = edge_counts(F2); b3 = np.unique(E3[c3 == 1], axis=0); op = seam[b3[:, 0]] & seam[b3[:, 1]]; log('seam: border edges left open', int(op.sum()))
    return co2, F2, col2, att2, Mo, np.array(flat, np.int64)


def add_masks(o, who, col, hipz=None):
    """vertex masks the in-engine vertex shader reads (glTF custom attributes _SKIRT / _HAIR, 0..1, PER VERTEX, so they survive decimation):
       _SKIRT  the coat skirt (Violinist: everything between the waist and the hem) / the leather jacket skirt (Guitarist: only the dark leather below the waist, not the blue jeans), 0 at the waist, 1 at the hem
       _HAIR   silver hair: 0 at the roots, rising to 1 at the tips (and 1 over the whole bun), so the sway grows toward the ends"""
    co = np.array([v.co for v in o.data.vertices]); z = co[:, 2]; hi = co.max(0); col = col ** (1 / 2.2)                       # masks read the colour in the perceptual space the thresholds were tuned in
    if who == 'violinist': sk = smooth_step((.93 - z) / .40) * (z > .50)
    elif who == 'white_king': kk = hipz / DIM['hips']; sk = smooth_step((hipz - z) / (hipz - .25 * kk)) * (z < hipz) * (col.mean(1) > .28) * ~((np.abs(co[:, 0]) > .22 * kk) & (z > .62 * kk))      # the silver coat from the hip line down (0 at the hip, 1 at the hem); not the black trousers / boots inside, not the sleeves
    elif who == 'white_pawn': sk = np.zeros(len(co))
    elif who.startswith('white_queen'): sk = np.zeros(len(co))                                # jeans and fur: no coat skirt, the hem sways through the cloth / fur strips of the rig
    elif who == 'vampire':                                                                  # the blood-red coat from the hip line down (0 at the hip, 1 at the hem at z .22); not the sleeves, not the black trousers inside the open front
        red = (col[:, 0] > col[:, 1] + .12) & (col[:, 0] > col[:, 2] + .12); sk = smooth_step((hipz - z) / (hipz - .22)) * (z < hipz) * red * ~((np.abs(co[:, 0]) > .20) & (z > .60))
    else:
        leather = (col.mean(1) < .30) & (col[:, 2] - col[:, 0] < .06); sk = smooth_step((.98 - z) / .14) * (z > .76) * leather
    head0 = hi[2] - .24; lum = col.mean(1); sat = col.max(1) - col.min(1); hair = (z > head0 - .10) & (lum > .38) & (sat < .20) | (z > head0 + .12)
    hm = smooth_step((hi[2] - .06 - z) / .24) * hair
    if who == 'white_king':
        hm = hm * (z > hi[2] - .24)                                                        # the silver coat collar reads as hair by colour: only the head's own hair sways
        t_ = np.clip((hi[2] - .24 - z) / .32, 0, 1); gate = (z < hi[2] - .22) & (z > hi[2] - .60) & (np.abs(co[:, 0]) < .115) & (co[:, 1] > .03)       # ...and the long hair behind the neck down to the shoulder blades: 0 where it leaves the head, 1 at the tips
        bh = t_ * gate * smooth_step((.115 - np.abs(co[:, 0])) / .04) * smooth_step((co[:, 1] - .03) / .03); hm = np.maximum(hm, bh)
    if who == 'violinist': hm = np.maximum(hm, ((co[:, 1] > .035) & (z > hi[2] - .20) & hair).astype(float))      # the bun
    if who == 'vampire':                                                                    # pale skin reads as 'hair' by colour: the front of the face (below the fringe) does not sway
        hz = co[z > head0]; fy = hz[:, 1].min(); hm = hm * (1 - ((co[:, 1] < fy + .05) & (np.abs(co[:, 0]) < .075) & (z < hi[2] - .085) & (z > hi[2] - .24)))
    if who == 'white_queen_werewolf':                                                       # the mane and shoulder ruff: 0 at the neck axis, rising outward; the snout and the chest front do not sway
        r_ = np.hypot(co[:, 0], co[:, 1] + .02); hm = smooth_step((z - 1.48) / .12) * smooth_step((2.10 - z) / .10) * smooth_step((r_ - .26) / .22) * smooth_step((co[:, 1] + .20) / .10)
    for name, arr in (('_SKIRT', sk), ('_HAIR', hm)):
        if name in o.data.attributes: o.data.attributes.remove(o.data.attributes[name])
        a = o.data.attributes.new(name, 'FLOAT', 'POINT'); a.data.foreach_set('value', arr.astype(np.float32))
    return sk


# ------------------------------------------------------------------------------------------------ props
def empty(name, loc, parent, bone=None, world=False):
    e = bpy.data.objects.new(name, None); e.empty_display_type = 'PLAIN_AXES'; e.empty_display_size = .02; bpy.context.scene.collection.objects.link(e); e.parent = parent
    if bone: e.parent_type = 'BONE'; e.parent_bone = bone
    bpy.context.view_layer.update()
    if world: e.matrix_world = Matrix.Translation(Vector(loc))
    else: e.location = loc
    return e


def prop_from_raw(raw, name, length, bottom):
    """the prop mesh in the SAME frame as the l5_rigs.js prop (so its anchor table applies unchanged): long axis +Z in Blender (= +Y in three), face toward -Y (= +Z in three), the tail / bottom end at z = `bottom`, centred on x = 0
    and on the body's thickness. `length` is the l5_rigs.js total length of the prop (violin -.17 .. .50, guitar -.38 .. .83)."""
    o = import_raw(raw, name); keep_islands(o, .05); lo, hi = bbox(o); s = length / (hi[2] - lo[2]); o.scale = (s, s, s); sel_only(o); bpy.ops.object.transform_apply(scale=True)
    lo, hi = bbox(o); off = Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2] - bottom))
    for v in o.data.vertices: v.co -= off
    o.data.update(); return o


def make_bow(length=.72):
    """the bow: a slender dark stick (tapered), an ebony frog with a dark-metal ferrule, a tip block, and the taut pale hair ribbon running from the frog to the tip block, JOINED to both (it overlaps each by 6 mm), matching bow() in l5_rigs.js. Long axis +Z, frog at z = 0. Three materials: stick, ebony / metal, hair."""
    bm = bmesh.new(); L = length; ST, FR, HR = 0, 1, 2; parts = []
    def cyl(r1, r2, h, z, mat, seg=8):
        b = bmesh.new(); bmesh.ops.create_cone(b, cap_ends=True, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=h)
        for v in b.verts: v.co.z += z
        parts.append((b, mat))
    def box(w, d, h, y, z, mat):
        b = bmesh.new(); bmesh.ops.create_cube(b, size=1)
        for v in b.verts: v.co = Vector((v.co.x * w, v.co.y * d + y, v.co.z * h + z))
        parts.append((b, mat))
    cyl(.0048, .0034, L, L / 2, ST); box(.015, .022, .052, -.004, .030, FR); box(.0185, .020, .012, -.004, .060, FR); box(.0075, .020, .060, -.012, .020, FR)      # stick, frog (ebony), ferrule, the frog's heel carrying the hair
    box(.012, .020, .026, -.010, L - .012, FR); box(.016, .014, .016, -.0035, L - .004, ST)                                                                  # tip block + head
    box(.0070, .0014, L - .060 + .012, -.0135, .044 + (L - .060 + .012) / 2 - .006, HR)                                                                       # the hair ribbon: from inside the frog's heel to inside the tip block
    me = bpy.data.meshes.new('bow'); verts, tris, mats = [], [], []
    for b, mat in parts:
        base = len(verts); verts += [tuple(v.co) for v in b.verts]; b.faces.ensure_lookup_table()
        for f in b.faces:
            idx = [v.index + base for v in f.verts]; tris += [(idx[0], idx[i], idx[i + 1]) for i in range(1, len(idx) - 1)]; mats += [mat] * (len(idx) - 2)
        b.free()
    me.from_pydata(verts, [], tris); me.update(); o = bpy.data.objects.new('bow', me); bpy.context.scene.collection.objects.link(o)
    for m in (flat_mat('bow_stick', '#2a160e', .45), flat_mat('bow_ebony', '#17100d', .35), flat_mat('bow_hair', '#ebe5d3', .85)): o.data.materials.append(m)
    me.polygons.foreach_set('material_index', mats); me.polygons.foreach_set('use_smooth', [False] * len(tris)); me.update(); return o


def flat_mat(name, hexcol, rough=.8, emit=None, strength=1.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes = True; b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); c = Vector([int(hexcol[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    lin = [x ** 2.2 for x in c]; b.inputs['Base Color'].default_value = (*lin, 1); b.inputs['Roughness'].default_value = rough
    if emit: e = Vector([int(emit[i:i + 2], 16) / 255 for i in (1, 3, 5)]); b.inputs['Emission Color'].default_value = (*[x ** 2.2 for x in e], 1); b.inputs['Emission Strength'].default_value = strength
    return m


# ------------------------------------------------------------------------------------------------ face decals and the cigarette
def surface_hit(body, p, d=Vector((0, 1, 0))):
    """ray from p along d (default: from in front of the face toward +Y) onto the body mesh -> (point, normal) or (None, None)"""
    ok, loc, nrm, idx = body.ray_cast(Vector(p), d, distance=2.0); return (loc, nrm) if ok else (None, None)


def disc(name, centre, normal, radius, mat, sx=1.0, sz=1.0, seg=28, lift=.0035, parent=None, head_bone_group=True):
    bm = bmesh.new(); bmesh.ops.create_circle(bm, cap_ends=True, segments=seg, radius=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * radius * sx, 0, v.co.y * radius * sz))                # a disc in the XZ plane, facing -Y
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    q = Vector((0, -1, 0)).rotation_difference(Vector(normal).normalized()); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = q; o.location = Vector(centre) + Vector(normal).normalized() * lift
    o.data.materials.append(mat); sel_only(o); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); return o


def bind_to_head(o, ao):
    vg = o.vertex_groups.new(name='head'); vg.add(list(range(len(o.data.vertices))), 1.0, 'REPLACE'); m = o.modifiers.new('Armature', 'ARMATURE'); m.object = ao; o.parent = ao


def face_decals(who, body, ao, feat):
    """crisp face detail as separate emissive discs skinned 100 % to the head bone: Guitarist = round red shades (lens + dark rim + bridge), Violinist = emerald irises on white eye whites.
    The centres come from the reference view itself (the red lenses / green irises found in the crop, mapped through the same projection as the colours) so they do not depend on decimation, and are snapped onto
    the face surface by a ray; when the crop has no usable blob the rig's own eye positions are used."""
    co = np.array([v.co for v in body.data.vertices]); top = co[:, 2].max(); out = []
    key = 'red' if who in ('guitarist', 'vampire') else 'none' if who == 'white_king' else 'green'; bl = feat.get(key, {})
    if len(bl) == 2 and abs(bl[1][0] - bl[-1][0]) > .04 and abs(bl[1][1] - bl[-1][1]) < .02: xs = (abs(bl[1][0]) + abs(bl[-1][0])) / 2; zc = (bl[1][1] + bl[-1][1]) / 2; src = 'crop'
    else: xs, zc, src = (.040 if who == 'white_king' else .037), top - (.173 if who == 'white_queen_human' else KING_EYE if who == 'white_king' else .12), 'rig fallback'          # the human White Queen: the eyes sit 17 cm under the top of the hair, as drawn
    xs = float(np.clip(xs, .03, .045)); log(who, 'eye line z', round(zc, 3), 'half spacing', round(xs, 3), '(' + src + ')')
    FACE_XS[who] = xs
    if MASK_ON and who in ('vampire', 'violinist'): return [], zc                                           # the mask builders draw the shades / eyes
    if who in ('guitarist', 'vampire', 'white_king'):
        if who == 'white_king': lens = metal_mat('lens_black', '#0c0d10', .10, .9); rim = metal_mat('shade_rim_k', '#2b2e35', .3, .8)           # jet-black glossy round lenses
        else:
            lens = flat_mat('lens_red', '#d4222e', .12 if who == 'vampire' else .2, '#ff2a38', 1.6 if who == 'vampire' else 1.4); rim = flat_mat('shade_rim', '#2a2a30' if who == 'vampire' else '#14090b', .35 if who == 'vampire' else .5)
        if who == 'white_king':                                                                          # rigid and perfectly symmetrical: both lenses share one depth (the forward-most of the two surface hits, so neither sinks into the cheek), one flat plane facing -Y, one eye line
            hits = [surface_hit(body, (sd * xs, -.5, zc))[0] for sd in (1, -1)]; hb = surface_hit(body, (0, -.5, zc + .004))[0]; ys_ = [h.y for h in hits + [hb] if h is not None]
            if len(hits) == 2 and all(h is not None for h in hits):
                yface = min(ys_); n0 = Vector((0, -1, 0)); lens = metal_mat('lens_black', '#08090c', .08, .9); rim = metal_mat('shade_rim_k', '#aab2c0', .22, 1.0)       # jet-black lenses, thin silver wire
                for sd in (1, -1):
                    c0 = Vector((sd * xs, yface, zc)); out.append(disc('shade_rim' + ('L' if sd > 0 else 'R'), c0, n0, .0292, rim, lift=.0100)); out.append(disc('shade_lens' + ('L' if sd > 0 else 'R'), c0, n0, .0250, lens, lift=.0112))
                gap = xs - .0292; out.append(disc('shade_bridge', Vector((0, yface, zc + .0075)), n0, max(gap, .004), rim, sx=1.0, sz=.0019 / max(gap, .004), lift=.0106))      # a thin straight wire bridge between the rims, just above the mask's nose
            for o in out: bind_to_head(o, ao)
            return out, zc
        for sd in (1, -1):
            loc, nrm = surface_hit(body, (sd * xs, -.5, zc))
            if loc is None: continue
            nrm = Vector((nrm.x * .4, -abs(nrm.y), nrm.z * .4)).normalized()
            lr, ll = (.0085, .0100) if who in ('vampire', 'white_king') else (.0048, .0066) if who == 'guitarist' else (.0030, .0046)       # the Vampire's shades stand off the brow / cheek so the curved face never swallows part of a lens
            rr_, lz_ = (.0198, .0166) if who == 'guitarist' else (.0285, .0240) if who == 'white_king' else (.0305, .0255)                   # the Guitarist's lenses are about 3.3 cm
            out.append(disc('shade_rim' + ('L' if sd > 0 else 'R'), loc, nrm, rr_, rim, lift=lr)); out.append(disc('shade_lens' + ('L' if sd > 0 else 'R'), loc, nrm, lz_, lens, lift=ll))
        loc, nrm = surface_hit(body, (0, -.5, zc + .006))
        if loc is not None: out.append(disc('shade_bridge', loc, Vector((0, -1, 0)), .0085 if who != 'guitarist' else .0074, rim, sx=1.6, sz=.36 if who == 'guitarist' else .28, lift=.0090 if who in ('vampire', 'white_king') else .0062 if who == 'guitarist' else .0040))
    else:
        white = flat_mat('eye_white', '#e9e7df', .4); ic = '#38b6ff' if who == 'white_queen_human' else '#1fa85a'; iris = flat_mat('eye_emerald', ic, .2, ic, .9)          # the human White Queen: bright blue pupils
        for sd in (1, -1):
            loc, nrm = surface_hit(body, (sd * xs, -.5, zc))
            if loc is None: continue
            nrm = Vector((nrm.x * .4, -abs(nrm.y), nrm.z * .4)).normalized()
            out.append(disc('eye_white' + ('L' if sd > 0 else 'R'), loc, nrm, .0100, white, sx=1.25, sz=.55, lift=.0030)); out.append(disc('eye_emerald' + ('L' if sd > 0 else 'R'), loc, nrm, .0058, iris, lift=.0046))
    for o in out: bind_to_head(o, ao)
    return out, zc


def cigarette(body, ao, zc):
    """the cigarette as its own prop (paper + filter + a glowing ember tip), at the left corner of the mouth, tilted up and out. Anchors: cigarette_lip (the filter end, the mouth grip) and cigarette_ember (the tip)."""
    loc, nrm = surface_hit(body, (.028, -.5, zc - .062))
    if loc is None: loc = Vector((.028, -.09, zc - .062))
    L = .075; bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=.0045, radius2=.0045, depth=L)
    for v in bm.verts: v.co.z += L / 2                                                         # the lip end at the origin, the ember end at +Z
    me = bpy.data.meshes.new('cig'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('cigarette', me); bpy.context.scene.collection.objects.link(o)
    me.materials.append(flat_mat('cig_paper', '#efe9dc', .9)); me.materials.append(flat_mat('cig_ember', '#ff6a2a', .5, '#ff5a1c', 4.0)); me.materials.append(flat_mat('cig_filter', '#8a6a4c', .9))
    for p in me.polygons:
        zc_ = sum(me.vertices[i].co.z for i in p.vertices) / len(p.vertices); p.material_index = 1 if zc_ > L - .004 else (2 if zc_ < .02 else 0)
    # lie it along the direction forward / up / outward (+X) from the lip
    d = Vector((.30, -.78, .38)).normalized(); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d); o.location = Vector(loc) + Vector((0, -.004, 0))
    sel_only(o); bpy.ops.object.transform_apply(rotation=True); o.location = o.location                                           # keep the origin at the lip
    ex = [empty('cigarette_lip', (0, 0, 0), o), empty('cigarette_ember', tuple(d * L), o)]; return o, ex                  # the rotation is baked into the mesh, so the ember end is d * L, not +Z


def strap_anchors(body, ao):
    """body-side strap anchors, parented to the chest bone so they follow the torso: strap_shoulder = the top of the left (+X) shoulder, strap_back = the middle of the back between the shoulder blades
    (both snapped to the mesh surface: ray down onto the shoulder, ray from behind onto the back). l5_rigs.js updateStrap() runs the strap guitar-pin -> shoulder -> back -> guitar tail-pin through these."""
    top, _ = surface_hit(body, (.15, 0, 1.9), Vector((0, 0, -1))); back, _ = surface_hit(body, (0, .6, 1.22), Vector((0, -1, 0)))
    a = Vector(top) + Vector((0, 0, .004)) if top is not None else Vector((.15, 0, 1.36)); b = Vector(back) + Vector((0, .004, 0)) if back is not None else Vector((0, .14, 1.22))
    return [empty('strap_shoulder', a, ao, 'chest', True), empty('strap_back', b, ao, 'chest', True)]


def fangs(body, ao, zc):
    """two small white fangs on the upper lip, skinned to the head (separate meshes `fang_L` / `fang_R`): a 5-sided cone, base on the lip, point down. They sit just below the shades' eye line, on the face surface, so they show in the grin."""
    mat = flat_mat('fang_white', '#fffdf6', .22); out = []
    for sd, nm in ((1, 'fang_L'), (-1, 'fang_R')):
        loc, nrm = surface_hit(body, (sd * .016, -.5, zc - .0605))
        if loc is None: continue
        bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=5, radius1=0.0, radius2=.0044, depth=.0165)
        for v in bm.verts: v.co.z -= .00825                                                 # the base (radius2) at the origin, the point down
        me = bpy.data.meshes.new(nm); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(nm, me); bpy.context.scene.collection.objects.link(o); me.materials.append(mat)
        o.location = Vector(loc) + Vector((0, -.004, -.002)); bind_to_head(o, ao); out.append(o)
    return out


def vampire_anchors(body, ao, finfo, zc):
    """hand_grabL / hand_grabR at the centre of each palm (parented to the hand bone) and head_biteL at the left corner of the mouth (parented to the head bone, snapped to the face surface)"""
    ex = [empty('hand_grab' + s, finfo[s]['centre'], ao, 'hand' + s, True) for s in 'LR']
    loc, _ = surface_hit(body, (.034, -.5, zc - .068)); loc = Vector(loc) + Vector((0, -.004, 0)) if loc is not None else Vector((.034, -.09, zc - .068))
    ex.append(empty('head_biteL', loc, ao, 'head', True)); return ex


def export(objects, path, tex=False, uv=False):
    for x in bpy.context.view_layer.objects: x.select_set(False)
    for x in objects: x.select_set(True)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_apply=False, export_skins=True, export_yup=True, export_attributes=True, export_vertex_color='ACTIVE', export_animations=False, export_texcoords=bool(tex or uv), export_image_format='JPEG', export_jpeg_quality=85)
    log('exported', path, round(os.path.getsize(path) / 1024), 'KB')


# ------------------------------------------------------------------------------------------------ White Queen: the werewolf (hunched, digitigrade, tail, jaw, ears)
def ww_core():
    """joint heads measured on the cleaned, normalised sculpt (2.3 m with the ears): the torso leans forward (-Y), the legs are digitigrade (hip, knee, hock, ball of the foot), the arms hang forward. x = 0 is the body centre."""
    J = {'hips': (0, .14, 1.02), 'spine': (0, .11, 1.24), 'chest': (0, .06, 1.47), 'neck': (0, -.01, 1.74), 'head': (0, -.04, 1.90), 'jaw': (0, -.06, 1.93),
         'tail_a': (0, .38, .96), 'tail_b': (-.02, .62, .74), 'tail_c': (.08, .84, .42), 'tail_d': (.28, .97, .22)}
    for s, sd in (('L', 1), ('R', -1)):
        J.update({'uA' + s: (sd * .50, .06, 1.56), 'fA' + s: (sd * .72, .00, 1.06), 'hand' + s: (sd * .70, -.14, .72),
                  'th' + s: (sd * .24, .12, 1.00), 'sh' + s: (sd * .33, -.03, .56), 'hock' + s: (sd * .28, .17, .30), 'ft' + s: (sd * .39, -.12, .07),
                  'ear' + s + '_a': (sd * .17, .02, 2.10), 'ear' + s + '_b': (sd * .19, .00, 2.20)})
    return J


WW_TIPS = {'head': (0, -.12, 2.22), 'jaw': (0, -.40, 1.82), 'tail_d': (.50, 1.04, .12)}
for _sd, _s in ((1, 'L'), (-1, 'R')): WW_TIPS.update({'ft' + _s: (_sd * .39, -.30, .03), 'ear' + _s + '_b': (_sd * .20, -.02, 2.30)})
WW_PARENT = dict(PARENT)
WW_PARENT.update({'jaw': 'head', 'tail_a': 'hips', 'tail_b': 'tail_a', 'tail_c': 'tail_b', 'tail_d': 'tail_c'})
for _s in 'LR': WW_PARENT.update({'hock' + _s: 'sh' + _s, 'ft' + _s: 'hock' + _s, 'ear' + _s + '_a': 'head', 'ear' + _s + '_b': 'ear' + _s + '_a'})


def ww_fingers(o, J):
    """finger and thumb bones on the clawed hands. The sculpt's fingers are partly fused (two or three merge into one mass), so these are bones inside a soft mitten: the weights are by proximity, no mesh surgery.
    Per hand: a row axis across the hand from the lowest (claw) vertices, four fingers spread along it, three bones each from the knuckle line to the claw tip, and a thumb of two bones on the body side."""
    co = np.array([v.co for v in o.data.vertices]); FJ = {}; FPAR = {}; tips = {}; info = {}
    for s, sd in (('L', 1), ('R', -1)):
        W = np.array(J['hand' + s]); m = (co[:, 0] * sd > .56) & (co[:, 2] < W[2] + .03) & (co[:, 2] > .30) & (co[:, 1] < .12) & (co[:, 1] > -.45); h = co[m]
        zmin = float(h[:, 2].min()); low = h[h[:, 2] < zmin + .07]; cen = low.mean(0)
        xy = low[:, :2] - low[:, :2].mean(0); u2 = np.linalg.svd(xy, full_matrices=False)[2][0]; u = np.array([u2[0], u2[1], 0.0])
        if u[0] * sd < 0: u = -u                                                                       # u points outward (away from the body)
        pr = (low[:, :3] - cen) @ u; lo_, hi_ = float(pr.min()), float(pr.max()); span = max(hi_ - lo_, .04)
        kz = zmin + .55 * (W[2] - zmin); info[s] = dict(zmin=zmin, cen=cen, u=u, span=span)
        for i in range(4):
            off = lo_ + span * (.12 + .76 * i / 3.0); tip = np.array([cen[0] + u[0] * off, cen[1] + u[1] * off, zmin + .01])
            root = np.array([W[0] * .0 + cen[0] + u[0] * off * .8, cen[1] + .4 * (W[1] - cen[1]) + u[1] * off * .8, kz])
            pts = [root + (tip - root) * f for f in (0, 1 / 3., 2 / 3.)]
            for k, p in zip('abc', pts): FJ['fg%s%d_%s' % (s, i, k)] = tuple(p)
            tips['fg%s%d_c' % (s, i)] = tuple(tip)
            FPAR['fg%s%d_a' % (s, i)] = 'hand' + s; FPAR['fg%s%d_b' % (s, i)] = 'fg%s%d_a' % (s, i); FPAR['fg%s%d_c' % (s, i)] = 'fg%s%d_b' % (s, i)
        off = lo_ - .03; troot = np.array([cen[0] + u[0] * off, cen[1] + u[1] * off - .02, W[2] - .07]); ttip = np.array([cen[0] + u[0] * (off - .015), cen[1] + u[1] * (off - .015) - .05, zmin + .10])
        FJ['thumb%s_a' % s] = tuple(troot); FJ['thumb%s_b' % s] = tuple(troot + (ttip - troot) * .5); tips['thumb%s_b' % s] = tuple(ttip)
        FPAR['thumb%s_a' % s] = 'hand' + s; FPAR['thumb%s_b' % s] = 'thumb%s_a' % s
    return FJ, FPAR, tips, info


def ww_masks(o, J):
    """per-bone vertex multipliers for skin(): the jaw owns the lower jaw / tongue / chin only, the ears the ear blades only, the tail bones the tail only (nothing leaks into the neck, the mane or the hips)"""
    co = np.array([v.co for v in o.data.vertices]); x, y, z = co[:, 0], co[:, 1], co[:, 2]; M = {}
    M['jaw'] = smooth_step((2.00 - z) / .05) * smooth_step((-y - .02) / .06) * (z > 1.66)
    for s, sd in (('L', 1), ('R', -1)):
        em = smooth_step((z - 2.02) / .04) * smooth_step((x * sd - .06) / .05); M['ear' + s + '_a'] = em; M['ear' + s + '_b'] = em
    for b, y0 in (('tail_a', .30), ('tail_b', .38), ('tail_c', .38), ('tail_d', .50)): M[b] = smooth_step((y - y0) / .08)
    # arm vs thigh vs flank: the hands hang right beside the thighs and the arms lie against the ribs, so by proximity a vertex there takes both an arm and a leg / chest weight and the skin webs when an arm is raised.
    # The thigh reaches |x| .49 at the knee and .55 at the hip; the hand lives outside .50; above the elbow the arm bones only own what is outside the ribs.
    ax = np.abs(x); t_arm = .50 + (.40 - .50) * smooth_step((z - .85) / .25); mA = smooth_step((ax - t_arm) / .05); t_leg = .50 + .07 * smooth_step((z - .65) / .15); mL = 1 - smooth_step((ax - t_leg) / .04) * smooth_step((.95 - z) / .08) * smooth_step((z - .28) / .05)
    for s_ in 'LR':
        for b in ('uA', 'fA', 'hand'): M[b + s_] = mA
        for i in range(4):
            for k in 'abc': M['fg%s%d_%s' % (s_, i, k)] = mA
        M['thumb%s_a' % s_] = mA; M['thumb%s_b' % s_] = mA
        for b in ('th', 'sh', 'hock', 'ft'): M[b + s_] = mL
    return M


def ww_eyes(body, ao):
    """small emissive amber slit eyes (decals skinned to the head), snapped onto the face by a ray"""
    amber = flat_mat('eye_amber', '#ffaa1d', .25, '#ffaa1d', 2.2); out = []
    for sd in (1, -1):
        loc, nrm = surface_hit(body, (sd * .108, -.9, 2.0))
        if loc is None: continue
        nrm = Vector((nrm.x * .4, -abs(nrm.y), nrm.z * .4)).normalized(); out.append(disc('eye_amber' + ('L' if sd > 0 else 'R'), loc, nrm, .020, amber, sx=1.5, sz=.55, lift=.004))
    for o in out: bind_to_head(o, ao)
    return out


def ww_anchors(body, ao, info, J):
    """head_bite (mouth centre between the fangs), hand_grabL / R (palm centre), rip_L / rip_R (base of the palm where the claws close on a wrist), drool (front of the lower jaw), mouth_dir (forward at the snout)"""
    ex = []
    for s in 'LR':
        c = info[s]['cen']; W = np.array(J['hand' + s]); palm = (W + np.array([c[0], c[1], info[s]['zmin'] + .30])) * .5
        ex.append(empty('hand_grab' + s, tuple(palm), ao, 'hand' + s, True)); ex.append(empty('rip_' + s, tuple(W + np.array([0, -.02, -.04])), ao, 'hand' + s, True))
    ex += [empty('head_bite', (0, -.34, 1.95), ao, 'jaw', True), empty('drool', (0, -.38, 1.80), ao, 'jaw', True), empty('mouth_dir', (0, -.62, 1.98), ao, 'head', True)]
    return ex


WW_SCALE = .85                                                                                    # the sculpt is built at 2.30 m; the files are WW_SCALE of that (1.955 m), feet at y = 0 (l5_rigs.js WW_K / l5_werewolf.js WS must match)


def ww_rescale(ao, parts, ws):
    """uniform scale about the origin (the feet) of the FINISHED rig, so every measured constant above stays in the 2.30 m frame: bones, skinned meshes (vertices) and the bone-parented empties (re-placed in world space)"""
    emp = [(e, e.matrix_world.translation.copy()) for e in parts if e.type == 'EMPTY']; sel_only(ao); bpy.ops.object.mode_set(mode='EDIT')
    for b in ao.data.edit_bones: b.head = b.head * ws; b.tail = b.tail * ws
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in parts:
        if o.type == 'MESH': o.data.transform(Matrix.Scale(ws, 4)); o.data.update()
    bpy.context.view_layer.update()
    for e, p_ in emp: e.matrix_world = Matrix.Translation(p_ * ws)
    bpy.context.view_layer.update(); log('rescaled by', ws, '->', round(max((o.matrix_world @ v.co).z for o in parts if o.type == 'MESH' and o.name.startswith('white_queen') for v in o.data.vertices), 3), 'm')


def run_ww(sizes=('full', 'mobile')):
    who = 'white_queen_werewolf'; cfg = CFG[who]
    for o in list(objs()): objs().remove(o, do_unlink=True)
    body0 = import_raw('white_queen_werewolf', who + '_hi'); keep_islands(body0, .02, True); normalise(body0, BODY_H[who]); res = {}
    J = ww_core(); FJ, FPAR, ftips, info = ww_fingers(body0, J); Jq = dict(J); Jq.update(FJ); parent = dict(WW_PARENT); parent.update(FPAR); tips = dict(WW_TIPS); tips.update(ftips)
    for q in sizes:
        t = cfg['tris'][q]; body = body0.copy(); body.data = body0.data.copy(); body.name = who + '_' + q; bpy.context.scene.collection.objects.link(body); bpy.context.view_layer.update()
        n = decimate(body, t['body']); smooth_shade(body); col, feat = project_colours(body, cfg['crop'], feat_rows=.16); add_masks(body, who, col, J['hips'][2])
        ao = build_armature(Jq, 'L5rig_' + q, parent, tips); M, names = skin(body, ao, Jq, False, None, parent=parent, tips=tips, fing=None, bone_mask=ww_masks(body, J), write=False)
        co_, F_, col_, att_ = mesh_arrays(body); co_, F_, col_, att_, M, flat = split_seam(co_, F_, col_, att_, M, names, z0=1.50, h=.10); set_mesh(body, co_, F_, col_, att_, flat); write_skin(body, ao, names, M)   # the hands rest against the thighs and the arms against the ribs: cut the arm class from the body class
        exp = [ao, body] + ww_eyes(body, ao) + ww_anchors(body, ao, info, J)
        if cfg.get('tex') and TEXON: cut_wqw_views(); bake_tex(who, q, body, 2048 if q == 'full' else 1024)
        ww_rescale(ao, exp, WW_SCALE)
        export(exp, os.path.join(OUT, who + '_' + q + TEXSUF + '.glb'), tex=bool(cfg.get('tex') and TEXON)); res[q] = n
        for e in exp: objs().remove(e, do_unlink=True)
    return res


# ------------------------------------------------------------------------------------------------ driver
# ------------------------------------------------------------------------------------------------ Vampire detail: painted face, coat colours, hem, cuffs, hardware, claws
def hexlin(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]) ** 2.2


def vnormals(co, F):
    n = np.cross(co[F[:, 1]] - co[F[:, 0]], co[F[:, 2]] - co[F[:, 0]]); vn = np.zeros_like(co)
    for k_ in range(3): np.add.at(vn, F[:, k_], n)
    return vn / np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-12)


def uedges(F): return np.unique(np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0)


def laplace(co, F, w, iters=4, lam=.5):
    E = uedges(F)
    for _ in range(iters):
        s = np.zeros_like(co); c = np.zeros(len(co)); np.add.at(s, E[:, 0], co[E[:, 1]]); np.add.at(s, E[:, 1], co[E[:, 0]]); np.add.at(c, E[:, 0], 1); np.add.at(c, E[:, 1], 1)
        co = co + (s / np.maximum(c, 1)[:, None] - co) * (lam * w)[:, None]
    return co


def refine(co, F, col, att, selF):
    """red-green refinement: every edge of the selected triangles gets a midpoint; selected triangles become 4, their neighbours 2 or 3 (no cracks). Appends vertices (old indices stay valid); colours and attributes are averaged."""
    sp = set()
    for f in F[selF].tolist():
        for a, b in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])): sp.add((min(a, b), max(a, b)))
    es = sorted(sp); n0 = len(co); mid = {e: n0 + i for i, e in enumerate(es)}; ea = np.array([e[0] for e in es]); eb = np.array([e[1] for e in es])
    co2 = np.concatenate([co, (co[ea] + co[eb]) / 2]); col2 = np.concatenate([col, (col[ea] + col[eb]) / 2]); att2 = {k_: np.concatenate([v, (v[ea] + v[eb]) / 2]) for k_, v in att.items()}; T = []
    for f in F.tolist():
        m = [mid.get((min(f[i], f[(i + 1) % 3]), max(f[i], f[(i + 1) % 3]))) for i in range(3)]; c = sum(x is not None for x in m)
        if c == 0: T.append(f); continue
        for r in range(3):                                                                  # rotate so the pattern is canonical
            a, b, cc = f[r], f[(r + 1) % 3], f[(r + 2) % 3]; mab, mbc, mca = m[r], m[(r + 1) % 3], m[(r + 2) % 3]
            if c == 3: T += [[a, mab, mca], [mab, b, mbc], [mca, mbc, cc], [mab, mbc, mca]]; break
            if c == 1 and mab is not None: T += [[a, mab, cc], [mab, b, cc]]; break
            if c == 2 and mab is not None and mbc is not None:
                T.append([mab, b, mbc])
                if np.linalg.norm(co2[a] - co2[mbc]) < np.linalg.norm(co2[mab] - co2[cc]): T += [[a, mab, mbc], [a, mbc, cc]]
                else: T += [[a, mab, cc], [mab, mbc, cc]]
                break
    return co2, np.array(T, np.int64), col2, att2


def eye_line(feat, top):
    """the same eye line / half spacing face_decals() uses (red lenses found in the crop)"""
    bl = feat.get('red', {})
    if len(bl) == 2 and abs(bl[1][0] - bl[-1][0]) > .04 and abs(bl[1][1] - bl[-1][1]) < .02: xs = (abs(bl[1][0]) + abs(bl[-1][0])) / 2; zc = (bl[1][1] + bl[-1][1]) / 2
    else: xs, zc = .037, top - .12
    return float(zc), float(np.clip(xs, .03, .045))


def eye_line_g(feat, top):
    bl = feat.get('green', {})
    if len(bl) == 2 and abs(bl[1][0] - bl[-1][0]) > .04 and abs(bl[1][1] - bl[-1][1]) < .02: return float((bl[1][1] + bl[-1][1]) / 2)
    return float(top - .12)


def mouth_curve(x, zm, half=.036, lift=.011): return zm + lift * (x / half) ** 2


def face_detail(co, F, col, att, zc, mobile):
    """denser face (about 1500 triangles Full / 500 Mobile: one refinement over the whole face patch, a second over the mouth), a little smoothing of the sculpt's lumps, and the face PAINTED in vertex colours: porcelain skin, soft shade under the cheekbones, brows,
    a grin with lips, white teeth and a dark mouth line. The grin is geometry-free (the fangs are separate meshes), so it follows the head bone and cannot z-fight."""
    zm = zc - .068
    def box(c, x, zlo, zhi, ylim): return (np.abs(c[:, 0]) < x) & (c[:, 2] > zlo) & (c[:, 2] < zhi) & (c[:, 1] < ylim)
    cen = co[F].mean(1); sel = box(cen, .095, zc - .115, zc + .06, -.085)
    co, F, col, att = refine(co, F, col, att, sel)
    cen = co[F].mean(1); co, F, col, att = refine(co, F, col, att, box(cen, .052 if not mobile else .044, zm - (.030 if not mobile else .020), zm + (.026 if not mobile else .018), -.085))
    if not mobile: cen = co[F].mean(1); co, F, col, att = refine(co, F, col, att, box(cen, .042, zm - .016, zm + .016, -.085))                          # Full: a third pass over the grin itself                 # the mouth gets a second pass (a narrower one on Mobile)
    pc0 = col[:, :3] ** (1 / 2.2); red0 = (pc0[:, 0] > pc0[:, 1] + .12) & (pc0[:, 0] > pc0[:, 2] + .12)                                      # the red collar rises beside the jaw: it keeps its colour
    fx = (np.abs(co[:, 0]) < .125) & (co[:, 2] > zc - .128) & (co[:, 2] < zc + .075) & (co[:, 1] < -.06) & ~(red0 & (co[:, 2] < zc - .112))
    soft = smooth_step((.125 - np.abs(co[:, 0])) / .03) * smooth_step((co[:, 2] - (zc - .135)) / .02) * smooth_step(((zc + .075) - co[:, 2]) / .02) * fx
    co = laplace(co, F, soft, 12 if not mobile else 6, .5)                                                                     # the sculpt's face is lumpy: round it off
    x, z = co[:, 0], co[:, 2]; skin = hexlin('#e8d3cc'); c = col[:, :3].copy()
    sk_w = soft * smooth_step(((zc + .042) - z) / .016)                                                                       # skin below the fringe; hair above it keeps its own colour
    cheek = np.exp(-(((np.abs(x) - .052) / .030) ** 2 + ((z - (zc - .034)) / .026) ** 2)); nose = np.exp(-((x / .016) ** 2 + ((z - (zc - .028)) / .022) ** 2)) * .5
    base = skin[None, :] * (1 - .13 * np.maximum(cheek, nose))[:, None] * np.array([1, .96, .97])[None, :]
    jaw = smooth_step((zm - .018 - z) / .030); base = base * (1 - .10 * jaw)[:, None]                                         # a little shade under the mouth / chin
    c = c * (1 - sk_w)[:, None] + base * sk_w[:, None]
    for sd in (1, -1):                                                                                                        # brows: a thin dark line above each lens, rising to the outside
        t = np.clip((np.abs(x) - .014) / .046, 0, 1); bz = zc + .031 + .010 * t; d = np.where(x * sd > 0, np.abs(z - bz), 1.0); w = (1 - smooth_step((d - .0022) / .0030)) * (np.abs(x) > .012) * (np.abs(x) < .062)
        c = c * (1 - .85 * w * soft)[:, None] + hexlin('#463f4a')[None, :] * (.85 * w * soft)[:, None]
    half = .034; u = np.clip(x / half, -1.2, 1.2); cz = mouth_curve(x, zm, half); hh = .0070 * np.sqrt(np.clip(1 - u ** 2, 0, 1)) + .0008                    # the grin: corners high, a lens-shaped opening
    dz = z - cz; inw = 1 - smooth_step((np.abs(x) - half) / .004); sdz = np.abs(dz)
    def paint(wt, hexc):
        nonlocal c; w = np.clip(wt * inw * soft, 0, 1)[:, None]; c = c * (1 - w) + hexlin(hexc)[None, :] * w
    paint(1 - smooth_step((np.abs(dz - (hh + .0036)) - .0018) / .0022), '#b8444f')                                              # upper lip
    paint(1 - smooth_step((np.abs(dz + (hh + .0046)) - .0026) / .0022), '#a83c4a')                                              # lower lip, a little fuller
    paint(np.exp(-((sdz - hh) / .0011) ** 2) * 1.0, '#2a0e14')                                                                   # the mouth line around the teeth
    paint(1 - smooth_step((sdz - (hh - .0008)) / .0011), '#fbf7ee')                                                              # teeth
    paint(np.exp(-(((np.abs(x) - half) / .0022) ** 2 + ((dz - .0015) / .0035) ** 2)) * .9, '#34141a')                           # corners of the mouth
    Ef = uedges(F)
    for _ in range(0):                                                                                                         # (no colour blur: it washed the grin out)
        sm_ = np.zeros_like(c); cn_ = np.zeros(len(c)); np.add.at(sm_, Ef[:, 0], c[Ef[:, 1]]); np.add.at(sm_, Ef[:, 1], c[Ef[:, 0]]); np.add.at(cn_, Ef[:, 0], 1); np.add.at(cn_, Ef[:, 1], 1)
        c = c + (sm_ / np.maximum(cn_, 1)[:, None] - c) * (.25 * soft)[:, None]
    col2 = col.copy(); col2[:, :3] = np.clip(c, 0, 1)
    lu = att['_HAIR'] > 0.05; lum = col2[:, :3].mean(1)                                                                       # keep the hair silver-white (the lift left it grey)
    hm = (lu | ((z > zc + .03) & (lum > .12) & (lum < .75))) & (soft < .3); col2[hm, :3] = np.clip(col2[hm, :3] * np.array([1.18, 1.18, 1.22]), 0, 1)
    log('face: %d triangles in the face patch region' % int(((co[F].mean(1)[:, 1] < -.085) & (np.abs(co[F].mean(1)[:, 0]) < .1) & (co[F].mean(1)[:, 2] > zc - .12) & (co[F].mean(1)[:, 2] < zc + .06)).sum()))
    return co, F, col2, att


def coat_detail(co, F, col, att, hands=(), hem_z=.245):
    """coat colours (deeper matte leather red with the folds kept but the dark mottling smoothed out, lighter red seams on the back, a purple lining on the inside of the front opening) and a straight hem (every hem vertex is lifted to one height)"""
    vn = vnormals(co, F); pc = col[:, :3] ** (1 / 2.2); lum = pc.mean(1)
    red = (pc[:, 0] > pc[:, 1] + .05) & (pc[:, 0] > pc[:, 2] + .05) & (pc[:, 0] > .14) & (co[:, 2] > .20) & (co[:, 2] < 1.5)
    z = co[:, 2]; blackish = pc.max(1) < .12                                                              # the black gloves / boots / trousers / shirt stay as they are
    boots = (np.abs(co[:, 0]) < .17) & (z < .46) & (co[:, 1] < .09); hand_zone = np.zeros(len(co), bool)                                    # boots are black (the coat's back hem sits behind them, y > .09)
    for a_, b_ in hands: hand_zone |= seg_dist(co, np.array(a_), np.array(b_)) < .068                                           # the gloves hang beside the coat: keep their own colours
    back_coat = (co[:, 1] > .03) & (z > .20) & (z < 1.42) & (np.abs(co[:, 0]) < .34) & ~blackish & ~boots & ~hand_zone                   # the whole back is coat, whatever colour the projection left on it
    side_coat = (np.abs(co[:, 0]) > .175) & (z > .20) & (z < 1.0) & ~blackish & ~hand_zone
    dark_red = (pc[:, 0] > pc[:, 1] + .025) & (pc[:, 0] > pc[:, 2] + .012) & (z > .20) & (z < .85) & ~boots & ~hand_zone & ~blackish        # the dark reddish blotches on the lower skirt (the black trousers are neutral grey)
    red = (red & ~hand_zone) | back_coat | side_coat | dark_red
    m0 = float(np.median(lum[red])) if red.sum() else .3; L = np.clip(lum / m0, .55, 1.35); L[~red] = 1.0; E = uedges(F)
    for it in range(8):                                                                                   # smooth the brightness over the surface (more on the back, where the projection left dark patches)
        s = np.zeros_like(L); cn = np.zeros(len(L)); np.add.at(s, E[:, 0], L[E[:, 1]]); np.add.at(s, E[:, 1], L[E[:, 0]]); np.add.at(cn, E[:, 0], 1); np.add.at(cn, E[:, 1], 1)
        a = (.5 if it < 3 else .35) + .3 * (vn[:, 1] > 0); L = L + (s / np.maximum(cn, 1) - L) * a * red
    base = hexlin('#8c1520'); seam = hexlin('#b3303a'); lining = hexlin('#4a1a3e')
    newc = base[None, :] * (.62 + .55 * np.clip(L, .6, 1.3))[:, None] ** 1.6
    back = vn[:, 1] > .1; z = co[:, 2]
    sm = np.zeros(len(co)); 
    for xs in (0, -.088, .088): sm = np.maximum(sm, (1 - smooth_step((np.abs(co[:, 0] - xs) - .003) / .004)) * back * (z > .30) * (z < 1.10))                # back centre seam and the two side seams
    sm = np.maximum(sm, (1 - smooth_step((np.abs(z - 1.18) - .004) / .004)) * back * (np.abs(co[:, 0]) < .17))                                           # the yoke line
    newc = newc * (1 - .55 * sm)[:, None] + seam[None, :] * (.55 * sm)[:, None]
    sgn = np.sign(co[:, 0]); inner = (-vn[:, 0] * sgn > .30) & (np.abs(co[:, 0]) < .30) & (z < 1.36) & (co[:, 1] < .06) & (np.abs(co[:, 0]) > .02)
    lw = smooth_step((-vn[:, 0] * sgn - .22) / .25) * inner
    newc = newc * (1 - .9 * lw)[:, None] + lining[None, :] * (.9 * lw)[:, None]
    c2 = col.copy(); w = (red & (lw >= 0)).astype(float)[:, None]; c2[:, :3] = col[:, :3] * (1 - w) + newc * w
    for a_, b_ in hands:                                                                                  # the sculpt's sleeve flare hangs over the back of the hand: below the wrist it is glove
        gw = (seg_dist(co, np.array(a_), np.array(b_)) < .058) & (np.abs(co[:, 0]) > .185) & (np.abs(co[:, 0]) < .30); gw = gw * smooth_step(((a_[2] - .035) - co[:, 2]) / .014); c2[:, :3] = c2[:, :3] * (1 - gw)[:, None] + hexlin('#15131a')[None, :] * gw[:, None]
    c2[:, :3] = np.clip(c2[:, :3], 0, 1)
    hem = (red | (att['_SKIRT'] > .5)) & (co[:, 2] < hem_z) & ((np.abs(co[:, 0]) > .175) | (co[:, 1] > .09) | (co[:, 1] < -.115)); co2 = co.copy(); co2[hem, 2] = hem_z; band = ((red | (att['_SKIRT'] > .3)) & (co[:, 2] < hem_z + .08) & ((np.abs(co[:, 0]) > .175) | (co[:, 1] > .09) | (co[:, 1] < -.115))).astype(float); co2 = laplace(co2, F, band, 3, .5); co2[hem, 2] = np.maximum(co2[hem, 2], hem_z); log('coat: %d hem vertices lifted to z %.3f, %d lining vertices' % (int(hem.sum()), hem_z, int((lw > .3).sum())))
    return co2, c2


class Parts:
    """a bag of small skinned parts merged into ONE mesh: vertices, triangles, a material index per triangle and one bone per vertex (every part follows a single bone)"""
    def __init__(s): s.V, s.T, s.M, s.G = [], [], [], []
    def add(s, verts, tris, mat, bone):
        b = len(s.V); s.V += [tuple(v) for v in verts]; s.G += [bone] * len(verts); s.T += [(a + b, c + b, d + b) for a, c, d in tris]; s.M += [mat] * len(tris)
    def box(s, c, ax, ay, az, hx, hy, hz, mat, bone):                    # centre, three unit axes, half sizes
        c, ax, ay, az = (np.array(v, float) for v in (c, ax, ay, az)); V = [c + sx * hx * ax + sy * hy * ay + sz * hz * az for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
        Q = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]; T = []
        for q in Q: T += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
        s.add(V, T, mat, bone)
    def strip(s, pts, nrm, width, thick, mat, bone, axis):                # width: a number, or one width per point (a taper)               # a leather strip along a polyline, `width` across (along `axis`), raised by `thick` along nrm (double sided material)
        V, T = [], []
        W_ = list(width) if hasattr(width, '__len__') else [width] * len(pts)
        for p, n, w_ in zip(pts, nrm, W_): n = np.array(n, float) / (np.linalg.norm(n) + 1e-9); q = np.array(p, float) + n * thick; V += [q - axis * w_ / 2, q + axis * w_ / 2]
        for i in range(len(pts) - 1): a = 2 * i; T += [(a, a + 1, a + 3), (a, a + 3, a + 2)]
        s.add(V, T, mat, bone)
    def ring(s, c, axis, radii, hh, mat, bone, seg, off=.0035):          # a band around a limb: centre on the axis, radii[i] per direction
        axis = np.array(axis, float) / np.linalg.norm(axis); u = np.cross(axis, (1, 0, 0) if abs(axis[0]) < .9 else (0, 1, 0)); u /= np.linalg.norm(u); w = np.cross(axis, u); V, T = [], []
        for i in range(seg):
            a = 2 * math.pi * i / seg; d = math.cos(a) * u + math.sin(a) * w; r = radii[i] + off; V += [np.array(c) + d * r + axis * hh / 2, np.array(c) + d * r - axis * hh / 2]
        for i in range(seg): j = (i + 1) % seg; T += [(2 * i, 2 * i + 1, 2 * j + 1), (2 * i, 2 * j + 1, 2 * j)]
        s.add(V, T, mat, bone); return u, w
    def chain_ring(s, c, axis, radii, hh, mat, bone, n, nm=6, nt=4, r=.0074):          # a band of n oval links around a limb, alternating flat (short axis along the limb) and edge-on (short axis radial), each overlapping the next
        axis = np.array(axis, float) / np.linalg.norm(axis); u = np.cross(axis, (1, 0, 0) if abs(axis[0]) < .9 else (0, 1, 0)); u /= np.linalg.norm(u); w = np.cross(axis, u); R0 = float(np.mean(radii))
        A = min(math.pi * R0 / n * 1.05, .036)
        for i in range(n):
            a = 2 * math.pi * i / n; d = math.cos(a) * u + math.sin(a) * w; t = -math.sin(a) * u + math.cos(a) * w; ri = radii[int(round(i * len(radii) / n)) % len(radii)] + r + .0015
            flat = i % 2 == 0; s.link(np.array(c, float) + d * ri, t, axis if flat else d, A, hh * .34 if flat else .0105, r, mat, bone, nm, nt)
        return u, w
    def link(s, c, ax, q, A, B, r, mat, bone, nm=8, nt=4):               # one chain link: an oval torus. Centre c, long axis ax, short axis q, centre-line half sizes A x B, tube radius r (nt sides: a faceted tube catches a bright ridge per facet)
        c, ax, q = (np.array(v, float) for v in (c, ax, q)); ax /= np.linalg.norm(ax) + 1e-9; q = q - ax * float(np.dot(q, ax)); q /= np.linalg.norm(q) + 1e-9; bn = np.cross(ax, q); V, T = [], []
        for i in range(nm):
            th = 2 * math.pi * i / nm; p = c + ax * A * math.cos(th) + q * B * math.sin(th); tg = -ax * A * math.sin(th) + q * B * math.cos(th); tg /= np.linalg.norm(tg) + 1e-9; rad = np.cross(tg, bn); rad /= np.linalg.norm(rad) + 1e-9
            for j in range(nt): ph = 2 * math.pi * j / nt + math.pi / 4; V.append(p + r * (rad * math.cos(ph) + bn * math.sin(ph)))
        for i in range(nm):
            i2 = (i + 1) % nm
            for j in range(nt): j2 = (j + 1) % nt; a, b, c2, d = i * nt + j, i2 * nt + j, i2 * nt + j2, i * nt + j2; T += [(a, b, c2), (a, c2, d)]
        s.add(V, T, mat, bone)
    def rivet(s, p, n, r, mat, bone):                                    # a flat 4-sided stud
        n = np.array(n, float) / (np.linalg.norm(n) + 1e-9); u = np.cross(n, (0, 0, 1)); u = u / (np.linalg.norm(u) + 1e-9) if np.linalg.norm(u) > 1e-6 else np.array([1., 0, 0]); w = np.cross(n, u)
        V = [np.array(p) + r * (u * np.cos(a) + w * np.sin(a)) for a in (0, math.pi / 2, math.pi, 1.5 * math.pi)] + [np.array(p) + n * r * .9]; s.add(V, [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], mat, bone)


def ray(body, o, d, dist=1.5):
    ok, loc, n, _ = body.ray_cast(Vector(o), Vector(d).normalized(), distance=dist); return (np.array(loc), np.array(n)) if ok else (None, None)


def limb_ring(body, c, axis, seg):
    """centre and radii of the limb's cross-section at c: rays out from the axis, the centre re-fitted to the mean hit (the bone line is not the middle of a sleeve), the radii clipped to +-20 % of the median so a ray that skims the neighbouring coat cannot make a spike"""
    axis = np.array(axis, float) / np.linalg.norm(axis); u = np.cross(axis, (1, 0, 0) if abs(axis[0]) < .9 else (0, 1, 0)); u /= np.linalg.norm(u); w = np.cross(axis, u); c0 = np.array(c, float); c = c0.copy()
    for it in range(2):
        H = []
        for i in range(seg):
            a = 2 * math.pi * i / seg; d = math.cos(a) * u + math.sin(a) * w; loc, _ = ray(body, c, d, .35); H.append(loc if loc is not None else c + d * .06)
        H = np.array(H); c = H.mean(0); c = c - axis * ((c - c0) @ axis)                                  # re-centre on the mean hit, at the same height along the axis
    R = np.linalg.norm(H - c, axis=1); rm = float(np.median(R)); return c, list(np.clip(R, .8 * rm, 1.2 * rm))


def make_hardware(body, ao, J, q):
    """silver buckles + dark leather straps and a few rivets as ONE skinned mesh (two materials: `metal_silver`, `strap_leather`), every part on a single bone: both arm straps (upper arm + two cuffs), the coat-front belts, the back yoke straps, the belt buckle, the left thigh strap, the boot straps.
    Positions are found by ray casts onto the finished body, so the parts sit on the surface of THIS sculpt; the metal/leather material are shared by all parts."""
    full = q == 'full'; seg = 12 if full else 6; P = Parts(); MET, LEA, CHN = 0, 1, 2; A = lambda *v: np.array(v, float); chain_on = True
    def buckle(c, tang, ax, nrm, bone, w=.022, h=.020):
        P.box(c, tang, nrm, ax, w / 2, .0035, h / 2, MET, bone)
    for s_, sd in (('L', 1), ('R', -1)):
        eb, wr, sh = A(*J['fA' + s_]), A(*J['hand' + s_]), A(*J['uA' + s_]); ua = eb - sh; ua /= np.linalg.norm(ua); fa = wr - eb; fa /= np.linalg.norm(fa)
        for (a0, a1, tfrac, bone, hh) in ((sh, eb, .52, 'uA' + s_, .036), (eb, wr, .70, 'fA' + s_, .026), (eb, wr, .88, 'fA' + s_, .026)):
            ax = (a1 - a0) / np.linalg.norm(a1 - a0); c = a0 + (a1 - a0) * tfrac; c, R = limb_ring(body, c, ax, seg)
            if chain_on and (tfrac > .8 or (full and tfrac < .6)): u, w = P.chain_ring(c, ax, R, hh, CHN, bone, 8 if full else 6, 6, 4 if full else 3)      # the forearm bands are bevelled oval chain links, not a flat ribbon
            else: u, w = P.ring(c, ax, R, hh, MET, bone, seg)                                    # the other band stays a plain silver ring
            d = A(sd * .55, -.85, 0); d /= np.linalg.norm(d); loc, nrm = ray(body, c, d, .3)
            if loc is not None:
                nrm = nrm / (np.linalg.norm(nrm) + 1e-9); t = np.cross(ax, nrm); t /= np.linalg.norm(t) + 1e-9; buckle(loc + nrm * .0065, t, ax, nrm, bone, .020, hh * .72)
                if full:
                    for k_ in (-1, 1): P.rivet(loc + nrm * .0035 + t * k_ * .022, nrm, .0032, MET, bone)
        for zr in ((1.405,) if full else ()):                                                  # shoulder rivets
            loc, nrm = ray(body, (sd * .20, -.02, 1.55), (0, 0, -1), .5)
            if loc is not None: P.rivet(loc + A(0, 0, .002), (0, 0, 1), .0032, MET, 'chest')
    for sd in (1, -1):                                                                          # coat-front belts: a leather tab with a buckle on each side, three heights
        for z in ((1.20, 1.08, .96) if full else (1.17, 1.00)):
            loc, nrm = ray(body, (sd * .165, -.7, z), (0, 1, 0), 1.0)
            if loc is None: continue
            nrm = nrm / (np.linalg.norm(nrm) + 1e-9)
            if nrm[1] > -.5: continue                                                           # only where the coat front really faces forward (not the arm or the skirt flank)
            ax = A(0, 0, 1); t = np.cross(ax, nrm); t /= np.linalg.norm(t) + 1e-9; bone = 'chest' if z > 1.12 else 'spine'
            P.box(loc + nrm * .004 + A(sd * .015, 0, 0), t, nrm, ax, .030, .0028, .0085, LEA, bone); buckle(loc + nrm * .0065 + A(-sd * .014, 0, 0), t, ax, nrm, bone, .016, .018)
    for sd in (1, -1):                                                                          # back yoke straps: from the collar over the shoulder blades, with a buckle
        pts, nr = [], []
        for z in np.linspace(1.46, 1.18, 7 if full else 4):
            loc, nrm = ray(body, (sd * .075, .6, z), (0, -1, 0), 1.0)
            if loc is not None: pts.append(loc); nr.append(nrm / (np.linalg.norm(nrm) + 1e-9))
        if len(pts) > 2:
            P.strip(pts, nr, list(np.linspace(.018, .010, len(pts))), .0035, LEA, 'chest', A(1, 0, 0))                          # tapered: wide at the collar, narrow at the buckle end
            i = len(pts) * 2 // 3; buckle(pts[i] + nr[i] * .0065, A(1, 0, 0), A(0, 0, 1), nr[i], 'chest', .016, .016)
    for front in ((True, False) if full else (True,)):                                          # waist belt: a strip across the front opening and across the back, buckle at the front centre
        pts, nr = [], []
        for x in np.linspace(-.115, .115, 9 if full else 5):
            loc, nrm = ray(body, (x, -.7 if front else .7, 1.0), (0, 1, 0) if front else (0, -1, 0), 1.2)
            if loc is not None: pts.append(loc); nr.append(nrm / (np.linalg.norm(nrm) + 1e-9))
        if len(pts) > 2:
            P.strip(pts, nr, .024, .0035, LEA, 'hips', A(0, 0, 1))
            if front: i = len(pts) // 2; buckle(pts[i] + nr[i] * .0068, A(1, 0, 0), A(0, 0, 1), nr[i], 'hips', .034, .028)
    ax = A(0, 0, -1)                                                                            # left thigh strap (two bands) and the boot straps
    for z, bone, sd in (((.66, 'thL', 1), (.58, 'thL', 1)) if full else ((.62, 'thL', 1),)) + tuple((zz, b_, sdd) for sdd, b_ in ((1, 'shL'), (-1, 'shR')) for zz in ((.30, .17) if full else (.24,))):
        c = A(sd * .095, 0, z); c, R = limb_ring(body, c, ax, seg); P.ring(c, ax, R, .022 if z > .4 else .026, LEA, bone, seg)
        loc, nrm = ray(body, c, A(sd * .9, -.45, 0), .3)
        if loc is not None:
            nrm = nrm / (np.linalg.norm(nrm) + 1e-9); t = np.cross(ax, nrm); t /= np.linalg.norm(t) + 1e-9; buckle(loc + nrm * .0065, t, ax, nrm, bone, .018, .017)
    me = bpy.data.meshes.new('vampire_hw_' + q); me.from_pydata([tuple(v) for v in P.V], [], P.T); me.update(); o = bpy.data.objects.new('vampire_hw_' + q, me); bpy.context.scene.collection.objects.link(o)
    met = flat_mat('vm_hw_metal', '#5a5f68', .38, '#5a5f68', .25); lea = flat_mat('strap_leather', '#6f131b', .6); met.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = .8; met.use_backface_culling = False; lea.use_backface_culling = False       # a little emission so the metal never renders black without an environment map
    chn = flat_mat('vm_hw_chain', '#7b818d', .30, '#7b818d', .20); chn.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = .85; chn.use_backface_culling = False      # the chain links: gunmetal-silver, darker than the buckles so they separate from the glove / coat
    me.materials.append(met); me.materials.append(lea); me.materials.append(chn); me.polygons.foreach_set('material_index', P.M); me.polygons.foreach_set('use_smooth', [False] * len(P.T)); me.update()
    # the arm bands take the COAT's skin weights (nearest body vertices): the sleeve is blended with the chest, so a band weighted 100 % to the arm bone swings away from the coat when the arm is raised
    from mathutils import kdtree
    kd = kdtree.KDTree(len(body.data.vertices)); [kd.insert(body.matrix_world @ v.co, i) for i, v in enumerate(body.data.vertices)]; kd.balance(); gn = {g.index: g.name for g in body.vertex_groups}; armb = {'uAL', 'uAR', 'fAL', 'fAR'}; WT = []
    for i, b in enumerate(P.G):
        if b not in armb: WT.append({b: 1.0}); continue
        acc = {}
        for co_, bi, d_ in kd.find_n(Vector(P.V[i]), 4):
            for g in body.data.vertices[bi].groups:
                if gn.get(g.group) in ao.data.bones: acc[gn[g.group]] = acc.get(gn[g.group], 0.0) + g.weight
        top = sorted(acc.items(), key=lambda kv: -kv[1])[:4]; tot = sum(w_ for _, w_ in top); WT.append({k_: w_ / tot for k_, w_ in top} if tot > 1e-6 else {b: 1.0})
    for b in sorted({k_ for d_ in WT for k_ in d_}): o.vertex_groups.new(name=b)
    for i, d_ in enumerate(WT):
        for b, w_ in d_.items(): o.vertex_groups[b].add([i], w_, 'REPLACE')
    m = o.modifiers.new('Armature', 'ARMATURE'); m.object = ao; o.parent = ao; log('hardware', q, len(P.T), 'triangles,', len(P.V), 'vertices, bones', sorted(set(P.G))); return o


def make_claws(ao, FJ, tips, q, mat):
    """ten curved, pointed claws (black glossy) as ONE skinned mesh, each 100 % on its finger's last bone: a tapered tube whose axis bends toward the palm (toward the body: the hands hang palm-in)"""
    full = q == 'full'; seg = 6 if full else 4; S = (0, .33, .66, .9) if full else (0, .5, .9); L = .030; V, T, G = [], [], []
    for s_, sd in (('L', 1), ('R', -1)):
        digs = [('fg%s%d_c' % (s_, i), np.array(tips['fg%s%d_c' % (s_, i)])) for i in range(4)] + [('thumb%s_b' % s_, np.array(tips['thumb%s_b' % s_]))]
        for bone, tp in digs:
            down = np.array([0, 0, -1.0]); med = np.array([-sd * .9, -.25, 0]); med /= np.linalg.norm(med); p = tp + down * (-.004); pts = [p.copy()]; ang = []
            for k_ in range(1, 41):
                s = k_ / 40; phi = 1.05 * s; dr = math.cos(phi) * down + math.sin(phi) * med; p = p + dr * L / 40; pts.append(p.copy())
            def at(s): i = int(round(s * 40)); return pts[min(i, 40)], (pts[min(i + 1, 40)] - pts[max(i - 1, 0)]) / (np.linalg.norm(pts[min(i + 1, 40)] - pts[max(i - 1, 0)]) + 1e-9)
            b0 = len(V)
            for s in S:
                c, d = at(s); u = np.cross(d, (0, 1, 0)); u /= np.linalg.norm(u) + 1e-9; w = np.cross(d, u); r = .0047 * (1 - s) ** .9 + .0005
                for j in range(seg): a = 2 * math.pi * j / seg; V.append(c + r * (math.cos(a) * u + math.sin(a) * w)); G.append(bone)
            for r_ in range(len(S) - 1):
                for j in range(seg): a, b, c_, d_ = b0 + r_ * seg + j, b0 + r_ * seg + (j + 1) % seg, b0 + (r_ + 1) * seg + j, b0 + (r_ + 1) * seg + (j + 1) % seg; T += [(a, c_, b), (b, c_, d_)]
            V.append(pts[-1]); G.append(bone); ai = len(V) - 1; last = b0 + (len(S) - 1) * seg
            for j in range(seg): T.append((last + j, ai, last + (j + 1) % seg))
    me = bpy.data.meshes.new('vampire_claws_' + q); me.from_pydata([tuple(v) for v in V], [], T); me.update(); o = bpy.data.objects.new('vampire_claws_' + q, me); bpy.context.scene.collection.objects.link(o); me.materials.append(mat)
    me.polygons.foreach_set('use_smooth', [True] * len(T)); me.update()
    for b in sorted(set(G)): o.vertex_groups.new(name=b)
    for i, b in enumerate(G): o.vertex_groups[b].add([i], 1.0, 'REPLACE')
    m = o.modifiers.new('Armature', 'ARMATURE'); m.object = ao; o.parent = ao; log('claws', q, len(T), 'triangles'); return o


# ------------------------------------------------------------------------------------------------ Violinist detail: silver hair + low bun, tanned face with a heavy brow, full beard relief, black leather coat, damask vest, scarf, hardware
TRIS_VI = {'full': dict(body=11600, prop=1800), 'mobile': dict(body=3700, prop=700)}
SILVER = '#d8dbe0'


def mk_colour_mesh(name, V, T, cols, hair=0.0, smooth=True):
    """a small extra mesh that carries the same attributes as the body (Col, _SKIRT, _HAIR) so the loader gives it the body's toon material; skinned 100 % to the head by the caller"""
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], [tuple(t) for t in T]); me.update()
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.concatenate([np.clip(cols, 0, 1), np.ones((len(V), 1))], 1).astype(np.float32).ravel())
    for nm, val in (('_SKIRT', 0.0), ('_HAIR', hair)):
        a = me.attributes.new(nm, 'FLOAT', 'POINT'); a.data.foreach_set('value', np.full(len(V), val, np.float32) if np.isscalar(val) else np.asarray(val, np.float32))
    me.polygons.foreach_set('use_smooth', [smooth] * len(T)); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def violinist_detail(co, F, col, att, zc, mobile):
    """face (refined, tanned, brow ridge pushed forward, eye sockets), silver hair (smoothed at the back), the black leather coat, the damask vest and the layered scarf are painted / shaped on the body in vertex colours (written linear, like every material here);
    returns the new arrays plus `extra`: the beard triangles (a relief shell) and the bun (centre, radius) to be built as separate head-bound meshes."""
    def box(c, x, zlo, zhi, ylim): return (np.abs(c[:, 0]) < x) & (c[:, 2] > zlo) & (c[:, 2] < zhi) & (c[:, 1] < ylim)
    cen = co[F].mean(1); co, F, col, att = refine(co, F, col, att, box(cen, .095, zc - .165, zc + .06, -.06))
    x, y, z = co[:, 0], co[:, 1], co[:, 2]; top = z.max()
    pc = col[:, :3] ** (1 / 2.2); lum0 = pc.mean(1); hairm = ((z > zc + .062) | (np.abs(x) > .105) | (y > .0)) & (z > zc - .20) & (lum0 > .26)
    fx = (np.abs(x) < .105) & (z > zc - .165) & (z < zc + .075) & (y < -.05)
    soft = smooth_step((.105 - np.abs(x)) / .03) * smooth_step((z - (zc - .17)) / .02) * smooth_step(((zc + .075) - z) / .02) * fx
    co = laplace(co, F, soft, 10 if not mobile else 5, .5); x, y, z = co[:, 0], co[:, 1], co[:, 2]
    # brow ridge: the band above the eyes stands out, the sockets sink a little
    brow = np.exp(-(((z - (zc + .020)) / .011) ** 2)) * smooth_step((.08 - np.abs(x)) / .03) * soft; sock = np.exp(-(((z - (zc - .004)) / .008) ** 2 + ((np.abs(x) - .037) / .020) ** 2)) * soft
    co = co.copy(); co[:, 1] += -.0065 * brow + .0020 * sock
    c = col[:, :3].copy(); skin = hexlin('#cfa282'); sk_w = soft * smooth_step(((zc + .062) - z) / .016) * np.where(z > zc - .03, smooth_step((.090 - np.abs(x)) / .014), 1.0)          # skin fades into the sideburns at the temples
    cheek = np.exp(-(((np.abs(x) - .056) / .030) ** 2 + ((z - (zc - .034)) / .026) ** 2)); nose = np.exp(-((x / .018) ** 2 + ((z - (zc - .030)) / .024) ** 2)) * .5
    base = skin[None, :] * (1 - .16 * np.maximum(cheek, nose) - .22 * sock - .12 * brow)[:, None]
    c = c * (1 - sk_w)[:, None] + base * sk_w[:, None]
    for sd in (1, -1):                                                                          # heavy silver-grey brows, a furrow line between them
        t = np.clip((np.abs(x) - .012) / .045, 0, 1); bz = zc + .026 + .006 * t; d = np.where(x * sd > 0, np.abs(z - bz), 1.0); w = (1 - smooth_step((d - .0040) / .0030)) * (np.abs(x) > .010) * (np.abs(x) < .060)
        c = c * (1 - .9 * w * soft)[:, None] + hexlin('#8f949b')[None, :] * (.9 * w * soft)[:, None]
    fur = np.exp(-((x / .004) ** 2 + ((z - (zc + .028)) / .010) ** 2)) * soft; c = c * (1 - .35 * fur)[:, None]
    # beard + moustache: silver over the lower face, darker at the roots (where it meets the skin), tapering to a point at the chin
    btop = zc - .064 + .034 * smooth_step((np.abs(x) - .028) / .040); beard = smooth_step((btop - z) / .010) * smooth_step((.085 - np.abs(x) * (1 + .6 * np.clip(((zc - .06) - z) / .09, 0, 1))) / .018) * smooth_step((z - (zc - .185)) / .012) * (y < -.05) * soft
    must = np.exp(-(((np.abs(x) - .016) / .020) ** 2 + ((z - (zc - .052)) / .008) ** 2)) * (y < -.05) * soft
    bw = np.clip(np.maximum(beard, must), 0, 1); rootk = np.clip(1 - smooth_step((bw - .1) / .6), 0, 1) * .35
    silver = hexlin(SILVER)[None, :] * (1 - rootk)[:, None] * (.92 + .08 * np.sin(x * 420 + z * 310))[:, None]
    c = c * (1 - bw)[:, None] + silver * bw[:, None]
    mouth = np.exp(-(((x / .020) ** 2) + ((z - (zc - .074)) / .0028) ** 2)) * (y < -.05) * soft; c = c * (1 - .55 * mouth)[:, None] + hexlin('#5a3a34')[None, :] * (.55 * mouth)[:, None]   # the lip line under the moustache
    # hair: silver-white, strands kept as brightness variation, the back smoothed
    lum = c.mean(1); hm = hairm & (soft < .3); k_ = np.clip(.95 + .55 * (lum0 - np.median(lum0[hm])) / max(float(lum0[hm].std()), 1e-3) * .10, .8, 1.15)
    strand = .90 + .10 * np.sin(x * 210 + z * 70 + np.sin(z * 130) * 2.0) + .05 * np.sin(x * 520 - z * 160); c[hm] = (hexlin(SILVER)[None, :] * (k_ * strand)[hm][:, None]); back = hm & (y > .0)
    co = laplace(co, F, back.astype(float), 8, .6)
    # the black leather coat (matte, with the folds kept as brightness), the vest and the scarf
    x, y, z = co[:, 0], co[:, 1], co[:, 2]; head = (z > zc - .20) & (np.abs(x) < .16)
    vest = (np.abs(x) < .085) & (z > .86) & (z < 1.31) & (y < -.06); scarf = (z > 1.285) & (z < 1.47) & (np.abs(x) < .13) & (y < .06) & ~head
    others = ~(hm | (soft > .05) | vest | scarf | head) & (z < 1.50); base_l = lum0[others]; med = float(np.median(base_l)) if others.any() else .2
    kk = np.clip(lum0 / max(med, 1e-3), .55, 1.6); leather = hexlin('#16171a')[None, :] * kk[:, None] ** 1.4; c[others] = leather[others]
    vw = vest.astype(float); pat = (np.sin((x + z * .4) * 330) * np.sin((x - z * .4) * 330) > 0).astype(float); damask = hexlin('#1d1b19')[None, :] * (1 - pat)[:, None] + hexlin('#3a342b')[None, :] * pat[:, None]
    c = c * (1 - vw)[:, None] + damask * vw[:, None] * np.clip(kk, .8, 1.25)[:, None]
    sw = scarf.astype(float); fold = .5 + .5 * np.sin(z * 210 + x * 70 + np.sin(x * 90) * 2); grey = hexlin('#24262b')[None, :] * (1 - fold)[:, None] + hexlin('#55585f')[None, :] * fold[:, None]
    c = c * (1 - sw)[:, None] + grey * sw[:, None]
    seam = np.exp(-(((z - (1.34 - .05 * (np.abs(x) / .2) ** 1.5 * 0 - .035 * np.clip(np.abs(x) / .18, 0, 1))) / .004) ** 2)) * (y > .02) * others * (np.abs(x) < .20)      # a yoke seam across the shoulder blades, a little lighter
    vent = np.exp(-((x / .003) ** 2)) * (y > .02) * (z < .60) * (z > .22) * others                                                       # the centre vent: a dark line
    c = c * (1 - .5 * seam)[:, None] + hexlin('#3a3c42')[None, :] * (.5 * seam)[:, None]; c = c * (1 - .7 * vent)[:, None] + hexlin('#08080a')[None, :] * (.7 * vent)[:, None]
    col2 = col.copy(); col2[:, :3] = np.clip(c, 0, 1)
    # the bun: low, at the back of the head, a little above the nape; the beard shell: the triangles under the nose, pushed out along the normals and drawn down to a point at the chin
    hv = hm & (z > zc - .10); yb = float(y[hv].max()) if hv.any() else .09; bun = (np.array([0, yb + .004, zc - .050]), .048 if not mobile else .045)
    vn = vnormals(co, F); fb = (bw[F].mean(1) > .45); Fb = F[fb]; used = np.unique(Fb); remap = -np.ones(len(co), int); remap[used] = np.arange(len(used))
    bv = co[used] + vn[used] * .0055; lowk = smooth_step(((zc - .115) - bv[:, 2]) / .05); bv[:, 2] -= .026 * lowk; bv[:, 1] -= .010 * lowk; bv[:, 0] *= (1 - .35 * lowk)
    bcol = silver[used] * (.96 + .08 * np.sin(bv[:, 0] * 520 + bv[:, 2] * 380))[:, None] * (1 - .25 * rootk[used])[:, None]
    log('violinist face: %d beard triangles, bun centre %s' % (len(Fb), np.round(bun[0], 3)))
    return co, F, col2, att, dict(beard=(bv, remap[Fb], bcol), bun=bun, zc=zc)


def make_beard_and_bun(extra, ao, mobile):
    out = []; bv, bt, bcol = extra['beard']
    if len(bt) and not MASK_ON: o = mk_colour_mesh('beard', bv, bt, bcol, 0.0); bind_to_head(o, ao); out.append(o)
    ce, r = extra['bun']; bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1 if mobile else 2, radius=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * r * 1.0, v.co.y * r * .92, v.co.z * r * .86)) + Vector(ce)
    V = np.array([tuple(v.co) for v in bm.verts]); T = [tuple(v.index for v in f.verts) for f in bm.faces]; bm.free()
    rng = np.random.RandomState(4); cb = hexlin(SILVER)[None, :] * (.85 + .15 * np.sin(V[:, 0] * 260 + V[:, 2] * 210))[:, None]
    o = mk_colour_mesh('bun', V, T, cb, 1.0); bind_to_head(o, ao); out.append(o); return out


def make_hw_violinist(body, ao, J, q):
    """dark-metal buttons (two columns of six), cuff belts with buckles and epaulettes, as ONE skinned mesh with two materials (`metal_dark`, `leather_black`); hard normals on every part"""
    full = q == 'full'; seg = 12 if full else 6; P = Parts(); MET, LEA = 0, 1; A = lambda *v: np.array(v, float)
    def stud(p, n, r, bone):                                                                     # a flat button: a ring of 6 / 8 around a raised centre
        n = A(*n) / (np.linalg.norm(n) + 1e-9); u = np.cross(n, (0, 0, 1)); u = u / (np.linalg.norm(u) + 1e-9); w = np.cross(n, u); m = 8 if full else 6
        V = [np.array(p) + r * (u * math.cos(2 * math.pi * i / m) + w * math.sin(2 * math.pi * i / m)) for i in range(m)] + [np.array(p) + n * r * .55]; P.add(V, [(i, (i + 1) % m, m) for i in range(m)], MET, bone)
    for sd in (1, -1):                                                                           # double-breasted: two columns of six
        for i, zb in enumerate(np.linspace(1.22, .80, 6)):
            loc, nrm = ray(body, (sd * .082, -.7, zb), (0, 1, 0), 1.0)
            if loc is None: continue
            nrm = nrm / (np.linalg.norm(nrm) + 1e-9)
            if nrm[1] > -.35: continue
            stud(loc + nrm * .002, nrm, .0105 if full else .012, 'chest' if zb > 1.10 else 'spine')
    for s_, sd in (('L', 1), ('R', -1)):
        eb, wr = A(*J['fA' + s_]), A(*J['hand' + s_]); ax = (wr - eb) / np.linalg.norm(wr - eb); c = eb + (wr - eb) * .82; c, R = limb_ring(body, c, ax, seg)
        u, w = P.ring(c, ax, R, .030, LEA, 'fA' + s_, seg, .0045)                                 # the cuff belt
        d = A(sd * .5, -.85, 0); d /= np.linalg.norm(d); loc, nrm = ray(body, c, d, .3)
        if loc is not None:
            nrm = nrm / (np.linalg.norm(nrm) + 1e-9); t = np.cross(ax, nrm); t /= np.linalg.norm(t) + 1e-9; P.box(loc + nrm * .0075, t, nrm, ax, .0095, .0035, .0155, MET, 'fA' + s_)
        pts, nr = [], []                                                                         # the epaulette: a strap over the top of the shoulder, with a stud at the outer end
        for xx in np.linspace(.125, .215, 5 if full else 3):
            loc, nrm = ray(body, (sd * xx, -.01, 1.50), (0, 0, -1), .6)
            if loc is not None and nrm[2] > .35: pts.append(loc); nr.append(nrm / (np.linalg.norm(nrm) + 1e-9))
        if len(pts) > 2:
            P.strip(pts, nr, .034, .0045, LEA, 'chest', A(0, 1, 0)); stud(pts[-2] + nr[-2] * .0075, nr[-2], .0085, 'chest')
    pts, nr = [], []                                                                             # the waist belt across the back of the coat
    for xx in np.linspace(-.19, .19, 11 if full else 6):
        loc, nrm = ray(body, (xx, .7, .98), (0, -1, 0), 1.2)
        if loc is not None: pts.append(loc); nr.append(nrm / (np.linalg.norm(nrm) + 1e-9))
    if len(pts) > 3: P.strip(pts, nr, .030, .0045, LEA, 'spine', A(0, 0, 1))
    me = bpy.data.meshes.new('violinist_hw_' + q); me.from_pydata([tuple(v) for v in P.V], [], P.T); me.update(); o = bpy.data.objects.new('violinist_hw_' + q, me); bpy.context.scene.collection.objects.link(o)
    met = flat_mat('metal_dark', '#3c3e44', .30); met.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = .85; lea = flat_mat('leather_black', '#202125', .5); lea.use_backface_culling = False
    me.materials.append(met); me.materials.append(lea); me.polygons.foreach_set('material_index', P.M); me.polygons.foreach_set('use_smooth', [False] * len(P.T)); me.update()
    for b in sorted(set(P.G)): o.vertex_groups.new(name=b)
    for i, b in enumerate(P.G): o.vertex_groups[b].add([i], 1.0, 'REPLACE')
    m = o.modifiers.new('Armature', 'ARMATURE'); m.object = ao; o.parent = ao; log('violinist hardware', q, len(P.T), 'triangles, bones', sorted(set(P.G))); return o


def violin_recolour(o):
    """dark polished mahogany body (#3a1f12) with the carved detail kept as brightness, ebony-dark neck / fingerboard / scroll (#1e100a); written linear, so Three.js does not shift it orange"""
    me = o.data; n = len(me.vertices); co = np.array([v.co for v in me.vertices]); col = np.empty(n * 4, np.float32); me.color_attributes['Col'].data.foreach_get('color', col); col = col.reshape(-1, 4).astype(float)
    lum = (col[:, :3] ** (1 / 2.2)).mean(1); k = np.clip(.55 + 1.3 * (lum - np.median(lum)) / max(float(lum.std()), 1e-3) * .22, .45, 1.9)
    neck = smooth_step((co[:, 2] - .125) / .03); base = hexlin('#3a1f12')[None, :] * (1 - neck)[:, None] + hexlin('#1e100a')[None, :] * neck[:, None]
    col[:, :3] = np.clip(base * k[:, None], 0, 1); me.color_attributes['Col'].data.foreach_set('color', col.astype(np.float32).ravel())


# ------------------------------------------------------------------------------------------------ Guitarist detail: silver hair, stubble, black studded jacket, torn tee, denim with rips, chains, devil guitar
TRIS_GI = {'full': dict(body=11200, prop=0), 'mobile': dict(body=3300, prop=0)}
G_SILVER = '#cfd3d8'


def guitarist_detail(co, F, col, att, zc, mobile):
    """face (refined, pale warm skin, slimmer nose, jaw stubble, thin brows, a lip line), silver hair with strands, the leather jacket (black, folds kept), the torn tee with a faint graphic, the denim (dark blue-grey, frayed knee rips with pale
    threads and skin underneath, NO orange), boots and bare hands -- all vertex colours, written linear"""
    def box(c, x, zlo, zhi, ylim): return (np.abs(c[:, 0]) < x) & (c[:, 2] > zlo) & (c[:, 2] < zhi) & (c[:, 1] < ylim)
    cen = co[F].mean(1); co, F, col, att = refine(co, F, col, att, box(cen, .095, zc - .165, zc + .06, -.06))
    x, y, z = co[:, 0], co[:, 1], co[:, 2]
    pc = col[:, :3] ** (1 / 2.2); lum0 = pc.mean(1); sat0 = pc.max(1) - pc.min(1)
    facebox = (np.abs(x) < .105) & (z > zc - .17) & (z < zc + .075) & (y < -.05)
    soft = smooth_step((.105 - np.abs(x)) / .03) * smooth_step((z - (zc - .17)) / .02) * smooth_step(((zc + .075) - z) / .02) * facebox
    nose = (np.abs(x) < .034) & (z > zc - .07) & (z < zc - .005) & (y < -.07); co = co.copy(); co[nose, 0] *= .80                     # a slimmer nose
    co = laplace(co, F, soft, 8 if not mobile else 4, .5); x, y, z = co[:, 0], co[:, 1], co[:, 2]
    c = col[:, :3].copy(); skin = hexlin('#dcbba3')
    hairm = ((att['_HAIR'] > .02) | (z > zc + .06)) & (z > zc - .55) & ~(facebox & (z < zc + .06)) & (lum0 > .30) & (sat0 < .09)
    cheek = np.exp(-(((np.abs(x) - .052) / .030) ** 2 + ((z - (zc - .036)) / .026) ** 2)); nz = np.exp(-((x / .016) ** 2 + ((z - (zc - .032)) / .024) ** 2)) * .5
    base = skin[None, :] * (1 - .14 * np.maximum(cheek, nz))[:, None]; sk_w = soft * smooth_step(((zc + .06) - z) / .014)
    c = c * (1 - sk_w)[:, None] + base * sk_w[:, None]
    for sd in (1, -1):                                                                                                       # thin dark brows
        t = np.clip((np.abs(x) - .012) / .045, 0, 1); bz = zc + .034 + .005 * t; d = np.where(x * sd > 0, np.abs(z - bz), 1.0); w = (1 - smooth_step((d - .0016) / .0022)) * (np.abs(x) > .010) * (np.abs(x) < .060)
        c = c * (1 - .8 * w * soft)[:, None] + hexlin('#4a4a52')[None, :] * (.8 * w * soft)[:, None]
    stub = smooth_step(((zc - .052) - z) / .014) * smooth_step((.075 - np.abs(x) * (1 + .5 * np.clip(((zc - .06) - z) / .09, 0, 1))) / .02) * smooth_step((z - (zc - .17)) / .014) * (y < -.05) * soft * (1 - np.exp(-(((np.abs(x)) / .022) ** 2 + ((z - (zc - .074)) / .010) ** 2)))
    sp = .5 + .5 * np.sin(x * 900) * np.sin(z * 820 + x * 300); c = c * (1 - .42 * stub * sp)[:, None]                         # jaw stubble: dark speckle
    lip = np.exp(-(((x / .020) ** 2) + ((z - (zc - .079)) / .0030) ** 2)) * (y < -.05) * soft; c = c * (1 - .6 * lip)[:, None] + hexlin('#7a4540')[None, :] * (.6 * lip)[:, None]
    hm = hairm & (soft < .3); strand = .93 + .09 * np.sin(x * 210 + z * 60 + np.sin(z * 120) * 2) + .05 * np.sin(x * 520 - z * 150)
    kh = np.clip(.97 + .55 * (lum0 - np.median(lum0[hm])) / max(float(lum0[hm].std()), 1e-3) * .08, .82, 1.15); c[hm] = hexlin(G_SILVER)[None, :] * (kh * strand)[hm][:, None]      # silver, the pale blotch on top and the front-projection bleed on the back are replaced by one hair colour
    # clothes (by position and the sculpt's own hue classes)
    blue = pc[:, 2] > pc[:, 0] + .022; boots = (z < .30) & (np.abs(x) < .24); hands = (np.abs(x) > .20) & (z > .60) & (z < .88) & (lum0 > .355) & ~hm                    # the sculpt's hands are neutral pale grey (lum .37 to .44) between the black sleeve cuff and the thigh
    jeans = (z < .83) & ~boots & ~hands & ~hm; tee = (np.abs(x) < .09) & (y < -.045) & (z > .86) & (z < 1.31) & ~blue & ~hm; jacket = ~(hm | (soft > .05) | boots | hands | jeans | tee) & (z < 1.55) & (z > .70)
    k = np.clip(lum0 / max(float(np.median(lum0[jacket])), 1e-3), .55, 1.7); c[jacket] = (hexlin('#17181b')[None, :] * (k ** 1.3)[:, None])[jacket]
    kj = np.clip(lum0 / max(float(np.median(lum0[jeans])), 1e-3), .5, 1.6); den = hexlin('#232a3b')[None, :] * (kj ** 1.1)[:, None]; c[jeans] = den[jeans]
    for sd in (1, -1):                                                                                                       # frayed knee rips: a skin patch with pale threads across it, a darker frayed rim
        for kz, kx, ky in ((.505, .095, -.085), (.575, .090, -.090)):
            r = ((x - sd * kx) / .030) ** 2 + ((z - kz) / .020) ** 2; rip = (r < 1) & (y < -.02) & jeans; rim = (r < 2.2) & ~rip & (y < -.02) & jeans
            thr = (np.abs(np.sin(x * 600 + z * 40)) > .86) & rip; c[rim] = c[rim] * .55; c[rip] = hexlin('#b98a73')[None, :]; c[thr] = hexlin('#aab0b9')[None, :]
    kb = np.clip(lum0 / max(float(np.median(lum0[boots])), 1e-3), .5, 1.6); c[boots] = (hexlin('#2b241f')[None, :] * kb[:, None])[boots]
    c[hands] = hexlin('#dcbba3')[None, :] * (.9 + .15 * np.clip(lum0[hands] - np.median(lum0[hands]), -.3, .3) * 3)[:, None]
    gx = np.exp(-((x / .045) ** 2 + ((z - 1.07) / .12) ** 2)); gp = (np.sin(np.arctan2(z - 1.07, x) * 7 + np.hypot(x, z - 1.07) * 90) > .55).astype(float) * gx      # a faint distressed graphic on the tee
    c[tee] = (hexlin('#1d1a1d')[None, :] * (1 - gp)[:, None] + hexlin('#4a3f40')[None, :] * gp[:, None])[tee]
    col2 = col.copy(); col2[:, :3] = np.clip(c, 0, 1)
    return co, F, col2, att, dict(zc=zc, hands=hands & (np.abs(x) > .19))


def make_hw_guitarist(body, ao, J, q):
    """silver cone spikes on the shoulders (6 / 4 per side) and studs down the outer upper arm, two draped chains across the chest, cuff and chest-pocket zippers, a wallet chain on the right hip: ONE skinned mesh, materials `metal_silver` and `leather_dark`"""
    full = q == 'full'; P = Parts(); MET, LEA = 0, 1; A = lambda *v: np.array(v, float)
    def spike(p, n, h, r, bone, m=5):
        n = A(*n) / (np.linalg.norm(n) + 1e-9); u = np.cross(n, (0, 1, 0)); u = u / (np.linalg.norm(u) + 1e-9) if np.linalg.norm(u) > 1e-6 else A(1, 0, 0); w = np.cross(n, u)
        V = [np.array(p) + r * (u * math.cos(2 * math.pi * i / m) + w * math.sin(2 * math.pi * i / m)) for i in range(m)] + [np.array(p) + n * h]; P.add(V, [(i, (i + 1) % m, m) for i in range(m)], MET, bone)
    def chain(pts, nrm, bone, link=.011):
        for i in range(len(pts) - 1):                                                       # alternating flat links
            a, b = np.array(pts[i]), np.array(pts[i + 1]); d = b - a; L = np.linalg.norm(d); d /= L + 1e-9; n = np.array(nrm[i], float); n /= np.linalg.norm(n) + 1e-9; t = np.cross(d, n); t /= np.linalg.norm(t) + 1e-9
            c = (a + b) / 2 + n * .005; flat = n if i % 2 == 0 else t; wide = t if i % 2 == 0 else n
            P.box(c, d, wide, flat, min(L * .62, link), .0042, .0016, MET, bone)
    for s_, sd in (('L', 1), ('R', -1)):
        n_sp = 6 if full else 4
        for xx in np.linspace(.105, .225, n_sp):                                          # shoulder spikes along the top of the shoulder
            loc, nrm = ray(body, (sd * xx, -.005, 1.60), (0, 0, -1), .6)
            if loc is not None and nrm[2] > .30: spike(loc + nrm * .001, nrm, .030, .0085, 'chest')
        if full:
            for zz in (1.30, 1.23, 1.16):                                                  # studs down the outer upper arm
                loc, nrm = ray(body, (sd * .5, -.0, zz), (-sd, 0, 0), .5)
                if loc is not None: spike(loc, nrm, .013, .0060, 'uA' + s_)
        eb, wr = A(*J['fA' + s_]), A(*J['hand' + s_]); ax = (wr - eb) / np.linalg.norm(wr - eb); c = eb + (wr - eb) * .86; c, R = limb_ring(body, c, ax, 12 if full else 6)
        P.ring(c, ax, R, .018, MET, 'fA' + s_, 12 if full else 6, .003)                   # the cuff zipper: a thin silver band + a pull
        loc, nrm = ray(body, c, A(sd * .5, -.85, 0), .3)
        if loc is not None: nrm = nrm / (np.linalg.norm(nrm) + 1e-9); t = np.cross(ax, nrm); t /= np.linalg.norm(t) + 1e-9; P.box(loc + nrm * .006, t, nrm, ax, .004, .0025, .016, MET, 'fA' + s_)
    for sd in (1, -1):                                                                    # two draped chains across the chest panels (collar edge to the pocket line)
        pts, nr = [], []
        for t_ in np.linspace(0, 1, 9 if full else 5):
            xx = sd * (.150 - .090 * t_); zz = 1.36 - .26 * t_ - .035 * math.sin(math.pi * t_)
            loc, nrm = ray(body, (xx, -.7, zz), (0, 1, 0), 1.2)
            if loc is not None and nrm[1] < -.25: pts.append(loc + nrm * .004); nr.append(nrm / (np.linalg.norm(nrm) + 1e-9))
        if len(pts) > 2: chain(pts, nr, 'chest')
    loc, nrm = ray(body, (-.075, -.7, 1.12), (0, 1, 0), 1.2)                                # the chest-pocket zipper: a diagonal silver strip
    pts, nr = [], []
    for t_ in np.linspace(0, 1, 6 if full else 3):
        l2, n2 = ray(body, (-.150 + .085 * t_, -.7, 1.16 - .06 * t_), (0, 1, 0), 1.2)
        if l2 is not None and n2[1] < -.25: pts.append(l2 + n2 * .003); nr.append(n2 / (np.linalg.norm(n2) + 1e-9))
    if len(pts) > 2: P.strip(pts, nr, .007, .003, MET, 'chest', A(0, 0, 1))
    pts, nr = [], []                                                                      # the wallet chain on the right hip (the character's right = -X): belt loop to thigh pocket
    for t_ in np.linspace(0, 1, 10 if full else 6):
        zz = .88 - .20 * t_; xx = -(.155 + .040 * math.sin(math.pi * t_)); loc, nrm = ray(body, (xx, -.7, zz), (0, 1, 0), 1.2)
        if loc is None: loc, nrm = ray(body, (-.5, -.05, zz), (1, 0, 0), 1.0)
        if loc is not None: pts.append(loc + nrm * .004); nr.append(nrm / (np.linalg.norm(nrm) + 1e-9))
    if len(pts) > 2: chain(pts, nr, 'hips')
    me = bpy.data.meshes.new('guitarist_hw_' + q); me.from_pydata([tuple(v) for v in P.V], [], P.T); me.update(); o = bpy.data.objects.new('guitarist_hw_' + q, me); bpy.context.scene.collection.objects.link(o)
    met = flat_mat('metal_silver', '#cfd6df', .30, '#cfd6df', .25); met.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = .8; met.use_backface_culling = False; lea = flat_mat('leather_dark', '#222226', .5)
    me.materials.append(met); me.materials.append(lea); me.polygons.foreach_set('material_index', P.M); me.polygons.foreach_set('use_smooth', [False] * len(P.T)); me.update()
    for b in sorted(set(P.G)): o.vertex_groups.new(name=b)
    for i, b in enumerate(P.G): o.vertex_groups[b].add([i], 1.0, 'REPLACE')
    m = o.modifiers.new('Armature', 'ARMATURE'); m.object = ao; o.parent = ao; log('guitarist hardware', q, len(P.T), 'triangles, bones', sorted(set(P.G))); return o


def guitar_outline(q):
    """the body outline traced from the sheet's upright guitar (tools/blender/trace_guitar.py); None falls back to the procedural batwing"""
    p = os.path.join(ROOT, 'tools', 'blender', 'data', 'guitar_outline.json')
    if not os.path.exists(p): return None
    import json; return [tuple(v) for v in json.load(open(p))[q]]


def make_devil_guitar(q):
    """a carved solid-body devil guitar built from scratch in the l5_rigs.js prop frame (neck along +Z, face toward -Y, bottom tip at z = -.385): a ~5 cm thick bevelled batwing body with jagged horns, a fretted neck, a pointed headstock with six
    tuning pegs, a bridge, two knobs, six strings and TWO glowing red pickups. Materials only (no vertex colours): guitar_body, fretboard, silver (frets / pegs / bridge), strings, pickup_red (emissive #ff1e2d)."""
    full = q == 'full'; sc = .86
    Rh = [(.024, .150), (.070, .152), (.150, .228), (.132, .122), (.108, .066), (.210, -.020), (.262, -.112), (.190, -.118), (.152, -.196), (.086, -.292), (.030, -.372)]
    Lh = [(.024, .150), (.060, .160), (.082, .272), (.098, .132), (.120, .070), (.190, -.024), (.236, -.100), (.170, -.126), (.138, -.200), (.080, -.288), (.026, -.372)]
    pts = [(x * sc, z) for x, z in Rh] + [(0, -.385)] + [(-x * sc * .94, z) for x, z in reversed(Lh)]
    ol = guitar_outline(q)
    if ol: pts = ol
    bm = bmesh.new(); vs = [bm.verts.new((x, 0, z)) for x, z in pts]; f = bm.faces.new(vs[::-1]); ret = bmesh.ops.extrude_face_region(bm, geom=[f]); mv = [e for e in ret['geom'] if isinstance(e, bmesh.types.BMVert)]
    for v in [e for e in ret['geom'] if isinstance(e, bmesh.types.BMVert)]: v.co.y += .050
    for v in bm.verts: v.co.y -= .025                                                       # centred on y = 0: the front surface at y = -.025
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if full:
        edges = [e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) < 1e-6]; bmesh.ops.bevel(bm, geom=edges, offset=.0045, segments=1, affect='EDGES')
    bmesh.ops.triangulate(bm, faces=bm.faces[:]); bme = bpy.data.meshes.new('guitar_body'); bm.to_mesh(bme); bm.free()
    parts = [(bme, 0)]
    def add_box(w, d, h, x, y, z, mat, rx=0):
        b = bmesh.new(); bmesh.ops.create_cube(b, size=1)
        for v in b.verts: v.co = Vector((v.co.x * w + x, v.co.y * d + y, v.co.z * h + z))
        for ff in b.faces: pass
        me = bpy.data.meshes.new('p'); b.to_mesh(me); b.free(); parts.append((me, mat))
    def add_cyl(r, h, x, y, z, mat, axis='x', seg=8):
        b = bmesh.new(); bmesh.ops.create_cone(b, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=r, depth=h)
        rot = {'x': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'y': Matrix.Rotation(math.pi / 2, 4, 'X'), 'z': Matrix.Identity(4)}[axis]
        for v in b.verts: v.co = rot @ v.co + Vector((x, y, z))
        me = bpy.data.meshes.new('p'); b.to_mesh(me); b.free(); parts.append((me, mat))
    BODY, FRET, SIL, STR, PICK, NECK = 0, 1, 2, 3, 4, 5
    add_box(.040, .022, .66, 0, -.003, .395, NECK)                                       # neck (wood)
    add_box(.036, .005, .60, 0, -.0165, .430, FRET)                                       # fingerboard
    nf = 19 if full else 9
    for n in range(1, nf + 1): add_box(.037, .0024, .0030, 0, -.0200, .70 - .83 * (1 - 2 ** (-n / 12 * (19 / nf if not full else 1))), SIL)          # frets from the nut
    # headstock: a pointed slab with six pegs (three each side)
    hb = bmesh.new(); hv = [hb.verts.new(p) for p in ((-.019, -.007, .70), (.019, -.007, .70), (.030, -.007, .765), (.012, -.007, .835), (-.012, -.007, .845), (-.030, -.007, .775))]; hf = hb.faces.new(hv)
    r2 = bmesh.ops.extrude_face_region(hb, geom=[hf])
    for v in [e for e in r2['geom'] if isinstance(e, bmesh.types.BMVert)]: v.co.y += .014
    bmesh.ops.triangulate(hb, faces=hb.faces[:]); hm_ = bpy.data.meshes.new('head'); hb.to_mesh(hm_); hb.free(); parts.append((hm_, BODY))
    for i, zz in enumerate((.725, .765, .805)):
        add_cyl(.0055, .022, .037, 0, zz, SIL, 'x', 6); add_cyl(.0055, .022, -.037, 0, zz + .004, SIL, 'x', 6)
    add_box(.012, .004, .012, 0, -.0215, .700, SIL)                                       # nut
    add_box(.090, .014, .016, 0, -.028, -.100, SIL)                                       # bridge (where the sheet draws it)
    add_box(.040, .010, .020, 0, -.028, -.330, SIL)                                       # tailpiece
    for zz, w_ in ((.070, .088), (-.034, .088)):                                          # two large glowing red pickups in dark frames
        add_box(w_ + .008, .008, .034, 0, -.0285, zz, BODY); add_box(w_, .006, .026, 0, -.0335, zz, PICK)
    for kx, kz in ((.118, -.075), (.135, -.135)): add_cyl(.0125, .016, kx, -.033, kz, SIL, 'y', 10)
    add_cyl(.0075, .012, -.070, .008, .280, SIL, 'y', 8); add_cyl(.0075, .012, .040, .008, -.365, SIL, 'y', 8)          # the strap pins at the anchors
    for i in range(6):                                                                    # six thin strings from the bridge to the nut
        xs = (-.0125 + i * .005, -.0200 + i * .008); b = bmesh.new(); vv = [b.verts.new(p) for p in ((xs[0] - .0006, -.0235, .700), (xs[0] + .0006, -.0235, .700), (xs[1] + .0006, -.0300, -.100), (xs[1] - .0006, -.0300, -.100))]; b.faces.new(vv); bmesh.ops.triangulate(b, faces=b.faces[:])
        me = bpy.data.meshes.new('s'); b.to_mesh(me); b.free(); parts.append((me, STR))
    verts, tris, mats = [], [], []
    for me, mat in parts:
        base = len(verts); verts += [tuple(v.co) for v in me.vertices]
        for p in me.polygons: idx = [i + base for i in p.vertices]; tris += [(idx[0], idx[i], idx[i + 1]) for i in range(1, len(idx) - 1)]; mats += [mat] * (len(idx) - 2)
        bpy.data.meshes.remove(me)
    mesh = bpy.data.meshes.new('guitar'); mesh.from_pydata(verts, [], tris); mesh.update(); o = bpy.data.objects.new('guitar', mesh); bpy.context.scene.collection.objects.link(o)
    for m in (flat_mat('guitar_body', '#242428', .38), flat_mat('fretboard', '#140d0b', .5), flat_mat('guitar_silver', '#cfd6df', .28), flat_mat('guitar_strings', '#b9bec6', .35), flat_mat('pickup_red', '#ff1e2d', .35, '#ff1e2d', 2.2), flat_mat('guitar_neck', '#2a1b14', .55)): o.data.materials.append(m)
    o.data.materials[2].node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = .85; o.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = .55
    for mm in o.data.materials: mm.use_backface_culling = False
    mesh.polygons.foreach_set('material_index', mats); mesh.polygons.foreach_set('use_smooth', [False] * len(tris)); mesh.update(); return o



# ------------------------------------------------------------------------------------------------ baked colour texture (projected from the turnaround sheets)
INPUTS = os.path.join(ROOT, 'tools', 'raw_glb', 'inputs', 'level5'); TEXSRC = os.path.join(RAW, 'tex')
TEXON = True; TEXSUF = ''; TEXWARP = {}; TEXDBG = None                                                         # TEXSUF = '_tex' writes <id>_<tier>_tex.glb next to the old files
def cut_sheet(src, box, out, width=560, pad=14, fill=None, paint=None, ell=None, unblue=None):
    """one view of a multi-view turnaround sheet -> its own file in level5_raw/tex/ (the figure centred in a canvas of the paper colour: load_sheet wants the figure between 30 % and 72 % of the width). box = (x0, y0, x1, y1) in sheet pixels, y down."""
    os.makedirs(TEXSRC, exist_ok=True); dst = os.path.join(TEXSRC, out)
    if os.path.exists(dst): return dst
    img = bpy.data.images.load(os.path.join(INPUTS, src), check_existing=False); W, H = img.size; im = np.array(img.pixels[:], np.float32).reshape(H, W, 4)[::-1, :, :3].copy(); bpy.data.images.remove(img)
    bg = np.median(im[2:14, 2:14].reshape(-1, 3), 0)
    for fx0, fy0, fx1, fy1, fc in (fill or []): im[fy0:fy1, fx0:fx1] = fc                                      # paint a prop held in front of the figure over with the coat colour
    for cx_, cy_, rx_, ry_, fc_ in (ell or []):                                                                  # filled ellipses (cx, cy, rx, ry, colour): the hair cap that takes the King's hat's place, the redrawn lenses
        yy_, xx_ = np.ogrid[:im.shape[0], :im.shape[1]]; im[((xx_ - cx_) / rx_) ** 2 + ((yy_ - cy_) / ry_) ** 2 <= 1] = fc_
    for ux0, uy0, ux1, uy1 in (unblue or []):                                                                    # the drawn lightning (blue-white glow) inside the rectangles is taken out: the game animates its own
        sub_ = im[uy0:uy1, ux0:ux1]; m_ = np.zeros(im.shape[:2], bool); m_[uy0:uy1, ux0:ux1] = (sub_[..., 2] - sub_[..., 0] > .06) & (sub_[..., 2] > .70)
        for _ in range(3): m_ = m_ | np.roll(m_, 1, 0) | np.roll(m_, -1, 0) | np.roll(m_, 1, 1) | np.roll(m_, -1, 1)
        if m_.any(): im = inpaint(im, m_, blur=4)
    if paint:                                                                                                   # a held prop (the violin's brown wood, the bow's pale stick) taken out of the drawing: its pixels inside the rectangles are filled in from the coat around them
        m = np.zeros(im.shape[:2], bool)
        for px0, py0, px1, py1 in paint:
            r_, g_, b_ = im[py0:py1, px0:px1, 0], im[py0:py1, px0:px1, 1], im[py0:py1, px0:px1, 2]
            m[py0:py1, px0:px1] = ((r_ > g_ + .045) & (r_ > .20)) | (np.minimum(np.minimum(r_, g_), b_) > .55)
        for _ in range(3): m = m | np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)
        if m.any(): im = inpaint(im, m, blur=4)
    x0, y0, x1, y1 = box; c = im[y0:y1, x0:x1]; h, w = c.shape[:2]
    cv = np.tile(bg, (h + 2 * pad, max(width, w + 2 * pad), 1)).astype(np.float32); ox = (cv.shape[1] - w) // 2; cv[pad:pad + h, ox:ox + w] = c
    o = bpy.data.images.new('cut', cv.shape[1], cv.shape[0], alpha=False); o.colorspace_settings.name = 'sRGB'; o.pixels.foreach_set(np.concatenate([cv[::-1], np.ones(cv.shape[:2] + (1,), np.float32)], 2).ravel()); o.filepath_raw = dst; o.file_format = 'PNG'; o.save(); bpy.data.images.remove(o); return dst


def pull_shoulders(co, drop=.010):
    """small mesh edit (Guitarist): the jacket's shoulders balloon; the shoulder cap (|x| .14 and out, z 1.18 - 1.45) moves in by about 1 cm"""
    w = smooth_step((np.abs(co[:, 0]) - .14) / .05) * smooth_step((co[:, 2] - 1.18) / .05) * smooth_step((1.45 - co[:, 2]) / .05); co = co.copy(); co[:, 0] -= np.sign(co[:, 0]) * drop * w; return co


def merge_beard(body, exp):
    """the beard shell is joined into the body mesh (same head weights) so the bake paints it with the sheet's silver beard instead of one flat grey"""
    bs = [e for e in exp if e.name == 'beard']
    if not bs: return exp
    exp = [e for e in exp if e.name != 'beard']; sel_only(body)
    for b in bs: b.select_set(True)
    bpy.context.view_layer.objects.active = body; bpy.ops.object.join()
    for poly in body.data.polygons: poly.material_index = 0
    return exp


def inpaint(im, mask, blur=8):
    """fill the masked pixels from the unmasked ones around them (diffusion), then soften the fill: used to take a strap / a held prop out of a drawing"""
    im = im.copy(); known = ~mask
    for _ in range(600):
        if known.all(): break
        acc = np.zeros_like(im); cnt = np.zeros(mask.shape, np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy or dx: acc += np.roll(im * known[..., None], (dy, dx), (0, 1)); cnt += np.roll(known, (dy, dx), (0, 1))
        nw = (~known) & (cnt > 0); im[nw] = acc[nw] / cnt[nw][:, None]; known |= nw
    for _ in range(blur):
        acc = (np.roll(im, 1, 0) + np.roll(im, -1, 0) + np.roll(im, 1, 1) + np.roll(im, -1, 1)) / 4; im[mask] = acc[mask]
    return im


def save_png(arr, dst):
    h, w = arr.shape[:2]; o = bpy.data.images.new('save', w, h, alpha=False); o.colorspace_settings.name = 'sRGB'; o.pixels.foreach_set(np.concatenate([arr[::-1], np.ones((h, w, 1), np.float32)], 2).ravel()); o.filepath_raw = dst; o.file_format = 'PNG'; o.save(); bpy.data.images.remove(o)


def prep_view(src, out, lines=(), polys=(), bright=()):
    """a full-size drawing from the inputs folder with straps (`lines` = (x0, y0, x1, y1, width)) and held props (`polys` = rectangles x0, y0, x1, y1) painted out, saved under a new name in level5_raw/tex/"""
    os.makedirs(TEXSRC, exist_ok=True); dst = os.path.join(TEXSRC, out)
    if os.path.exists(dst): return dst
    img = bpy.data.images.load(os.path.join(INPUTS, src), check_existing=False); W, H = img.size; im = np.array(img.pixels[:], np.float32).reshape(H, W, 4)[::-1, :, :3].copy(); bpy.data.images.remove(img)
    yy, xx = np.mgrid[0:H, 0:W]; mask = np.zeros((H, W), bool)
    for x0, y0, x1, y1, wd in lines:
        v = np.array([x1 - x0, y1 - y0], float); t = np.clip(((xx - x0) * v[0] + (yy - y0) * v[1]) / (v @ v), 0, 1); mask |= np.hypot(xx - (x0 + t * v[0]), yy - (y0 + t * v[1])) < wd / 2
    for x0, y0, x1, y1 in polys: mask[y0:y1, x0:x1] = True
    for x0, y0, x1, y1 in bright:                                                                          # only the white / very light pixels in the box (a cigarette: the game has its own mesh), dilated a little
        b = np.zeros((H, W), bool); sub = im[y0:y1, x0:x1]; b[y0:y1, x0:x1] = (sub.min(2) > .74) | ((sub[..., 0] > .85) & (sub[..., 1] < .65) & (sub[..., 2] < .45))
        for _ in range(2): b = b | np.roll(b, 1, 0) | np.roll(b, -1, 0) | np.roll(b, 1, 1) | np.roll(b, -1, 1)
        mask |= b
    if mask.any(): im = inpaint(im, mask)
    save_png(im, dst); return dst


def zone_new_front(P, N):
    """the larger front drawing holds the guitar across the body and the neck in the left hand: only the head, chest and shoulders (above the guitar's horn) and the legs below its tip are used"""
    z = P[:, 2]; x = P[:, 0]; up = smooth_step((z - 1.10) / .03) * (1 - smooth_step((x - .12) / .03) * smooth_step((1.36 - z) / .03)); return np.maximum(up, smooth_step((.50 - z) / .03))


def zone_vface(P, N):
    """the Violinist's larger front drawing: the face and the beard only (the body comes from the clean turnaround crops)"""
    return smooth_step((.105 - np.abs(P[:, 0])) / .02) * smooth_step((P[:, 2] - 1.385) / .02) * smooth_step((1.70 - P[:, 2]) / .03)


def zone_gface(P, N):
    """the Guitarist's larger front drawing: the face only (chin to hairline)"""
    return smooth_step((.118 - np.abs(P[:, 0])) / .02) * smooth_step((P[:, 2] - 1.37) / .02) * smooth_step((1.70 - P[:, 2]) / .03)


def zone_new_back(P, N):
    """the back drawing is clean along the spine: everything between the arms, plus the shoulder caps (the arms are bent in the drawing, the mesh's hang straight)"""
    return np.maximum(smooth_step((.17 - np.abs(P[:, 0])) / .03), smooth_step((P[:, 2] - 1.30) / .03))


def zone_new_side(P, N):
    """the profile drawing: legs, the back half of the body, and the upper arm / shoulder / head; not what the guitar covers in front of the body or the bent forearm"""
    z = P[:, 2]; y = P[:, 1]; legs = smooth_step((.56 - z) / .03); bh = smooth_step((y + .02) / .03) * smooth_step((z - .53) / .03) * smooth_step((1.14 - z) / .03)
    up = smooth_step((z - 1.14) / .03) * (1 - smooth_step((-.09 - y) / .02) * smooth_step((1.30 - z) / .03)); return np.maximum(np.maximum(legs, bh), up)


def cut_violinist_views():
    prep_view('violinist_front.png', 'violinist_nf.png')
    cut_sheet('violinist_turnaround.png', (64, 38, 322, 584), 'violinist_front.png', width=700, paint=[(150, 270, 330, 470)]); cut_sheet('violinist_turnaround.png', (366, 46, 506, 584), 'violinist_side.png'); cut_sheet('violinist_turnaround.png', (330, 606, 538, 1128), 'violinist_back.png')


def cut_guitarist_views():
    prep_view('guitarist_front.png', 'guitarist_nf.png', bright=[(438, 190, 486, 232)]); prep_view('guitarist_side.png', 'guitarist_ns.png')
    prep_view('guitarist_back.png', 'guitarist_nb.png', lines=[(350, 246, 594, 604, 36)])                                   # the strap across the back: the game builds its own
    cut_sheet('guitarist_turnaround.png', (78, 586, 312, 1126), 'guitarist_front.png'); cut_sheet('guitarist_turnaround.png', (328, 586, 552, 1126), 'guitarist_back.png'); cut_sheet('guitarist_turnaround.png', (406, 30, 548, 568), 'guitarist_side.png')


def cut_wqh_views():
    """the human White Queen's turnaround sheet (864 x 1152: front, side facing left, back, 3/4): one view per file; the 3/4 is a cross-check only"""
    for nm, box in (('front', (34, 296, 258, 928)), ('side', (268, 296, 408, 928)), ('back', (418, 296, 634, 928))): cut_sheet('white_queen_human_turnaround.png', box, 'wqh_%s.png' % nm)


def cut_king_views():
    """the King's turnaround sheet (864 x 1152: front, left profile, back, 3/4): one view per file. The HAT is painted out of every view (it is its own prop; a flat silver hair cap takes its place, so the figure keeps its height), the face inset is taken out, the front's lenses are
    redrawn over the cap (the landmarks for the head alignment) and the drawn lightning on the chest is inpainted (the game animates its own). The 3/4 view is not used."""
    bg = (.961, .953, .902); hair = (.80, .82, .86); lens = (.063, .067, .078); sh = 'white_king_turnaround.png'
    cut_sheet(sh, (20, 276, 272, 878), 'wk_front.png', fill=[(15, 274, 97, 360, bg), (20, 274, 262, 328, bg)], ell=[(148, 314, 26, 22, hair), (135, 333.5, 9, 8, lens), (157, 333.5, 9, 8, lens)], unblue=[(70, 380, 232, 560)])
    cut_sheet(sh, (16, 276, 98, 362), 'wk_inset.png', fill=[(80, 306, 98, 332, (.80, .80, .77))])                  # the sheet's face inset (the mask, the nose cavity, the teeth): the front figure's hat brim pokes into it from the right
    cut_sheet(sh, (276, 276, 424, 878), 'wk_side.png', fill=[(262, 274, 422, 330, bg)], ell=[(312, 318, 30, 26, hair)])
    cut_sheet(sh, (414, 276, 652, 878), 'wk_back.png', fill=[(440, 274, 626, 333, bg)], ell=[(532, 322, 28, 22, hair)], unblue=[(440, 380, 625, 560)])


def cut_wqw_views():
    """the werewolf turnaround sheet (864 x 1152: front and left profile on top, back and 3/4 below): front, side (faces left) and back, one per file"""
    for nm, box in (('front', (50, 60, 420, 552)), ('side', (440, 60, 830, 552)), ('back', (50, 606, 420, 1100))): cut_sheet('white_queen_werewolf_turnaround.png', box, 'wqw_%s.png' % nm)


TEX = {'violinist': dict(views=dict(front='violinist_front.png', side='violinist_side.png', back='violinist_back.png'), side_front='left', head=.24, share=.38, layers=[dict(file='violinist_front.png', kind='front'), dict(file='violinist_back.png', kind='back'), dict(file='violinist_side.png', kind='side'),
        dict(file='violinist_nf.png', kind='front', cols=(0, 1), y0=42, y1=1117, xc=435.0, gain=2.2, zone=zone_vface, noforce=True, lm=dict(px=(430.0, 131.0, 45.0), x=.038, z=1.54))]), 'guitarist': dict(views=dict(front='guitarist_front.png', side='guitarist_side.png', back='guitarist_back.png'), side_front='left', head=.24, share=.38, stubble=dict(cheek=(.035, .068, 1.405, 1.470), mouth=(1.418, 1.462), mw=.046, jaw=(1.388, 1.432), hair=dict(z0=1.375, lm=.70, k=.33, rgb=(.80, .82, .85))), layers=[dict(file='guitarist_front.png', kind='front', lm=dict(color='red', rows=(40, 105), cols=(200, 340), x=.0319, z=1.4981)), dict(file='guitarist_back.png', kind='back'), dict(file='guitarist_side.png', kind='side', mir=.6),
        dict(file='guitarist_nf.png', kind='front', cols=(0, 1), y0=64, y1=1115, xc=435.0, gain=1.5, zone=zone_new_front, lm=dict(color='red', rows=(120, 230), cols=(380, 520), x=.0319, z=1.4981), noforce=True),
        dict(file='guitarist_nf.png', kind='front', cols=(0, 1), y0=64, y1=1115, xc=435.0, gain=3.2, force=.8, zone=zone_gface, noforce=True, lm=dict(color='red', rows=(120, 230), cols=(380, 520), x=.0319, z=1.4981)),
        dict(file='guitarist_nb.png', kind='back', cols=(0, 1), y0=67, y1=1116, xc=434.5, gain=1.5, zone=zone_new_back),
        dict(file='guitarist_ns.png', kind='side', cols=(0, 1), y0=69, y1=1115, xc=404.0, yc=-.105, gain=1.5, zone=zone_new_side, mir=.6, lm=dict(color='red', rows=(120, 200), cols=(380, 440), x=.0319, z=1.4981))]), 'white_queen_werewolf': dict(views=dict(front='wqw_front.png', side='wqw_side.png', back='wqw_back.png'), side_front='left', head=.50, share=.38, fur=dict(mix=.8, contrast=1.10, soft=.88, r=7, passes=4, strands=.085), layers=[dict(file='wqw_front.png', kind='front', lm=dict(px=(274.5, 84.0, 45.0), x=.108, z=2.0)), dict(file='wqw_back.png', kind='back'), dict(file='wqw_side.png', kind='side', gain=.45)]), 'white_queen_human': dict(views=dict(front='wqh_front.png', side='wqh_side.png', back='wqh_back.png'), side_front='left', head=.24, share=.38, beard=(1.502, 1.590, .082, (.80, .79, .78), .7, (1.545, .005)), layers=[dict(file='wqh_front.png', kind='front', lm=dict(px=(281.1, 76.3, 24.2), x=.037, z=1.627)), dict(file='wqh_back.png', kind='back'), dict(file='wqh_side.png', kind='side')]), 'vampire': dict(views=dict(front='vampire_pawn_front.png', side='vampire_pawn_side.png', back='vampire_pawn_back.png'), side_front='right', head=.24, share=.38, force=(.34, .255, .10), keep=(1.452, 1.705, .086, .12))}


def _dil(a, k):   # grey dilation / erosion by 3x3 rolls (k = +1 max, -1 min)
    f = np.maximum if k > 0 else np.minimum; o = a
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1): o = f(o, np.roll(a, (dy, dx), (0, 1)))
    return o


def load_sheet(name, head_frac=.16, cols=(.30, .72)):
    """a turnaround view -> dict(im = colours with the figure grown outward over the paper, bbox, xc, sc-free fig mask). Thin dark line art is closed away (the game draws its own ink line); the head keeps most of it (brows, grin)."""
    os.makedirs(TEXSRC, exist_ok=True); dst = os.path.join(TEXSRC, name)
    if not os.path.exists(dst):
        import shutil; shutil.copyfile(os.path.join(INPUTS, name), dst)
    img = bpy.data.images.load(dst, check_existing=False); W, H = img.size; im = np.array(img.pixels[:], np.float32).reshape(H, W, 4)[::-1, :, :3].copy(); bpy.data.images.remove(img)
    bg = np.median(im[2:14, 2:14].reshape(-1, 3), 0); fig = np.abs(im - bg).max(2) > .12; fig[:, :int(W * cols[0])] = False; fig[:, int(W * cols[1]):] = False
    fo = fig.copy()
    for k in range(1, 4): fo &= np.roll(fig, k, 0) & np.roll(fig, -k, 0)                                      # a vertical opening removes the sheet's thin horizontal guide lines
    ys, xs = np.where(fo); y0, y1 = int(ys.min()), int(ys.max()); x0, x1 = int(xs.min()), int(xs.max())
    closed = _dil(_dil(im, 1), -1); wgt = np.full((H, 1, 1), .78, np.float32); wgt[:y0 + int((y1 - y0) * head_frac)] = .30; im = im * (1 - wgt) + closed * wgt
    fm = fig.copy()
    for _ in range(3): fm = fm & np.roll(fm, 1, 0) & np.roll(fm, -1, 0) & np.roll(fm, 1, 1) & np.roll(fm, -1, 1)
    for _ in range(40):                                                                                    # grow the figure's colours outwards so the paper never bleeds in at the silhouette
        acc = np.zeros_like(im); cnt = np.zeros(fm.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)): acc += np.roll(im, (dy, dx), (0, 1)) * np.roll(fm, (dy, dx), (0, 1))[..., None]; cnt += np.roll(fm, (dy, dx), (0, 1))
        g = (~fm) & (cnt > 0); im[g] = acc[g] / cnt[g][:, None]; fm |= g
    band = fo[y0 + int((y1 - y0) * .28):y0 + int((y1 - y0) * .48)]; xc = float(np.median(np.where(band)[1]))
    return dict(im=im, W=W, H=H, y0=y0, y1=y1, xc=xc, name=name)


def sample(sh, px, py):
    """bilinear sample of a sheet at float pixel coordinates"""
    px = np.clip(px, 0, sh['W'] - 1.001); py = np.clip(py, 0, sh['H'] - 1.001); x0 = px.astype(int); y0 = py.astype(int); fx = (px - x0)[:, None]; fy = (py - y0)[:, None]; im = sh['im']
    return (im[y0, x0] * (1 - fx) * (1 - fy) + im[y0, x0 + 1] * fx * (1 - fy) + im[y0 + 1, x0] * (1 - fx) * fy + im[y0 + 1, x0 + 1] * fx * fy)


def uv_unwrap(body, head_z, share, margin):
    """Smart-UV the head (z above head_z) and the rest separately, scale the head's islands so they hold `share` of the used UV area, then pack everything into one 0..1 atlas"""
    sel_only(body); bpy.ops.object.mode_set(mode='EDIT'); me = body.data; ts = bpy.context.scene.tool_settings; ts.use_uv_select_sync = True
    bm = bmesh.from_edit_mesh(me); bm.faces.ensure_lookup_table()
    if not bm.loops.layers.uv: bm.loops.layers.uv.new('UVMap')
    uvl = bm.loops.layers.uv.active; isHead = np.array([f.calc_center_median().z > head_z for f in bm.faces])
    def select(mask):
        bpy.ops.mesh.select_all(action='DESELECT'); bm_ = bmesh.from_edit_mesh(me); bm_.faces.ensure_lookup_table()
        for f, m in zip(bm_.faces, mask): f.select_set(bool(m))
        bm_.select_flush(True); bmesh.update_edit_mesh(me)
    for m in (isHead, ~isHead): select(m); bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.004, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bm = bmesh.from_edit_mesh(me); bm.faces.ensure_lookup_table(); uvl = bm.loops.layers.uv.active
    def area(faces):
        a = 0.0
        for f in faces:
            u = [l[uvl].uv for l in f.loops]; a += abs((u[1].x - u[0].x) * (u[2].y - u[0].y) - (u[2].x - u[0].x) * (u[1].y - u[0].y)) / 2 if len(u) == 3 else 0
        return a
    hf = [f for f, m in zip(bm.faces, isHead) if m]; rf = [f for f, m in zip(bm.faces, isHead) if not m]; ah, ar = area(hf), area(rf); k = math.sqrt(share / (1 - share) * ar / max(ah, 1e-9))
    cu = np.mean([[l[uvl].uv.x, l[uvl].uv.y] for f in hf for l in f.loops], 0)
    for f in hf:
        for l in f.loops: l[uvl].uv.x = cu[0] + (l[uvl].uv.x - cu[0]) * k; l[uvl].uv.y = cu[1] + (l[uvl].uv.y - cu[1]) * k
    bmesh.update_edit_mesh(me); select(np.ones(len(isHead), bool)); bpy.ops.uv.pack_islands(rotate=False, margin=margin, scale=True)
    bpy.ops.object.mode_set(mode='OBJECT'); uv = me.uv_layers.active; log('uv: head area x', round(k * k, 1), 'head share target', share, 'faces', len(me.polygons), 'uv layer', uv.name)
    return isHead


def raster(body, S):
    """per-texel 3D position, normal and vertex colour (sRGB) of the atlas: the mesh's triangles rasterised in UV space"""
    me = body.data; me.calc_loop_triangles(); uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3).astype(np.float64)
    lt = me.loop_triangles; nt = len(lt); tv = np.empty(nt * 3, np.int64); lt.foreach_get('vertices', tv); tv = tv.reshape(-1, 3); tl = np.empty(nt * 3, np.int64); lt.foreach_get('loops', tl); tl = tl.reshape(-1, 3)
    vn = vnormals(co, tv); cl = np.empty(len(me.vertices) * 4, np.float32); me.color_attributes['Col'].data.foreach_get('color', cl); cl = np.clip(cl.reshape(-1, 4)[:, :3], 0, 1) ** (1 / 2.2)
    pos = np.zeros((S, S, 3), np.float32); nrm = np.zeros((S, S, 3), np.float32); col = np.zeros((S, S, 3), np.float32); mask = np.zeros((S, S), bool); tid = np.full((S, S), -1, np.int32)
    for t in range(nt):
        p = uv[tl[t]] * S; x0, x1 = int(max(0, math.floor(p[:, 0].min() - .5))), int(min(S - 1, math.ceil(p[:, 0].max() - .5))); y0, y1 = int(max(0, math.floor(p[:, 1].min() - .5))), int(min(S - 1, math.ceil(p[:, 1].max() - .5)))
        if x1 < x0 or y1 < y0: continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5); d = (p[1, 1] - p[2, 1]) * (p[0, 0] - p[2, 0]) + (p[2, 0] - p[1, 0]) * (p[0, 1] - p[2, 1])
        if abs(d) < 1e-12: continue
        l0 = ((p[1, 1] - p[2, 1]) * (gx - p[2, 0]) + (p[2, 0] - p[1, 0]) * (gy - p[2, 1])) / d; l1 = ((p[2, 1] - p[0, 1]) * (gx - p[2, 0]) + (p[0, 0] - p[2, 0]) * (gy - p[2, 1])) / d; l2 = 1 - l0 - l1
        ins = (l0 >= -.02) & (l1 >= -.02) & (l2 >= -.02)
        if not ins.any(): continue
        a, b, c = tv[t]; W3 = np.stack([l0[ins], l1[ins], l2[ins]], 1); ys_, xs_ = np.nonzero(ins); ys_ = ys_ + y0; xs_ = xs_ + x0
        pos[ys_, xs_] = W3 @ co[[a, b, c]]; nrm[ys_, xs_] = W3 @ vn[[a, b, c]]; col[ys_, xs_] = W3 @ cl[[a, b, c]]; mask[ys_, xs_] = True; tid[ys_, xs_] = t
    nrm /= np.maximum(np.linalg.norm(nrm, axis=2, keepdims=True), 1e-9)
    return pos, nrm, col, mask


def lower_collar(co, col, zc, drop=.022):
    """small mesh edit (Vampire): the sculpt's coat collar rises to the chin and reads as a red band under the mouth. The coat-red vertices of the collar's front ring are lowered by `drop`, fading in over the chin's height, so the jaw is clean."""
    pc = col[:, :3] ** (1 / 2.2); red = pc[:, 0] > pc[:, 1] * 1.8 + .05
    w = smooth_step((co[:, 2] - (zc - .20)) / .05) * smooth_step(((zc - .090) - co[:, 2]) / .012) * smooth_step((.115 - np.abs(co[:, 0])) / .03) * (co[:, 1] < -.015) * red       # below the chin only: the red lips and teeth painted on the face are not collar
    co = co.copy(); co[:, 2] -= drop * w; log('collar: lowered', int((w > .05).sum()), 'vertices by up to', drop); return co


def find_lm(im, color, rows, cols):
    """centroid of the drawn lens (red) / eye (green) pixels in a window: (mid x, mean y, separation of the two blobs, 0 for one blob)"""
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    m = ((r > .55) & (g < .45) & (b < .45) & (r - g > .25)) if color == 'red' else ((g > r + .10) & (g > b + .04) & (g > .30))
    z = np.zeros_like(m); z[rows[0]:rows[1], cols[0]:cols[1]] = m[rows[0]:rows[1], cols[0]:cols[1]]; ys_, xs_ = np.nonzero(z)
    if len(xs_) < 4: return float(im.shape[1] / 2), float((rows[0] + rows[1]) / 2), 0.0
    xm = xs_.mean(); Lm = xs_ < xm
    if Lm.all() or (~Lm).all() or (xs_[~Lm].mean() - xs_[Lm].mean()) < 6: return float(xm), float(ys_.mean()), 0.0
    return float(.5 * (xs_[Lm].mean() + xs_[~Lm].mean())), float(ys_.mean()), float(xs_[~Lm].mean() - xs_[Lm].mean())


def clean_mouth(P, N, out, sb):
    """the drawn mouth / stubble strokes turn into muddy brown blotches on the sculpt's lips: inside the mouth zone the colour goes back to the skin tone (median of the cheeks), a thin darker line is kept at the mouth line (the darkest row of the zone), and a fine, sparse stubble is added along the jaw and chin"""
    x, z = P[:, 0], P[:, 2]; fr = (N[:, 1] < -.15); lum = out.mean(1)
    sk = fr & (np.abs(x) > sb['cheek'][0]) & (np.abs(x) < sb['cheek'][1]) & (z > sb['cheek'][2]) & (z < sb['cheek'][3]) & (lum > .42) & (out[:, 0] - out[:, 2] > .10) & (out.max(1) - out.min(1) > .12); skin = np.median(out[sk], 0) if sk.sum() > 50 else np.array([.74, .60, .52], np.float32)
    zm0, zm1 = sb['mouth']; mz = fr & (np.abs(x) < sb['mw']) & (z > zm0) & (z < zm1)
    bins = np.arange(zm0, zm1, .002); ml = [lum[mz & (z >= b) & (z < b + .002)].mean() if (mz & (z >= b) & (z < b + .002)).sum() > 20 else 9 for b in bins]; zline = bins[int(np.argmin(ml))] + .001
    wz = smooth_step((sb['mw'] - np.abs(x)) / .012) * smooth_step((z - zm0) / .016) * smooth_step((zm1 - z) / .008) * fr
    line = np.exp(-((z - zline) / .0022) ** 2) * smooth_step((.022 - np.abs(x)) / .008)
    tgt = skin[None, :] * (1 - .62 * line)[:, None]; out = out * (1 - .85 * wz)[:, None] + tgt * (.85 * wz)[:, None]
    jz0, jz1 = sb['jaw']; zj = fr & (np.abs(x) < .072) & (z > jz0 - .004) & (z < jz1 + .004); wj = smooth_step((.072 - np.abs(x)) / .015) * smooth_step((z - jz0) / .006) * smooth_step((jz1 - z) / .006) * fr
    wj = wj * (1 - wz)
    cx = np.floor(x * 2600).astype(np.int64); cz = np.floor(z * 2600).astype(np.int64); h = np.sin(cx * 127.1 + cz * 311.7) * 43758.5453; h = h - np.floor(h); sp = np.clip((h - .50) / .30, 0, 1)
    out = out * (1 - (.40 * sp * wj))[:, None] + np.array([.30, .27, .26], np.float32)[None, :] * (.40 * sp * wj)[:, None]
    if sb.get('hair'):                                                                                    # silver hair: the drawing's light / dark strands become horizontal streaks when stretched over the sculpt's hair shell, so on grey, low-saturation head texels the contrast is cut to a third and the tone goes to the silver of the sheet
        hz = sb['hair']; hr = (z > hz['z0']) & ((out.max(1) - out.min(1)) < .115) & (lum > .28); Lm = hz['lm']; Ln = Lm + hz['k'] * (lum - Lm); silver = np.array(hz['rgb'], np.float32)
        tgt = silver[None, :] * (Ln / max(float(silver.mean()), 1e-3))[:, None]; wh = hr * (1 - smooth_step((np.abs(x) - 0.0) / 1.0) * 0)
        wface = smooth_step((.07 - np.abs(x)) / .01) * smooth_step((z - 1.40) / .01) * smooth_step((1.60 - z) / .02) * fr; wh = hr.astype(np.float32) * (1 - wface)
        out = out * (1 - .85 * wh)[:, None] + np.clip(tgt, 0, 1) * (.85 * wh)[:, None]
    return out.astype(np.float32)


def srgb(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def fur_tone(P, N, out, fc):
    """layered silver fur from the blotchy projection (all colours sRGB, texel-wise): the cream / beige and pink-grey patches of the drawing are re-toned along luminance from cool slate (#7c8594, the crevices) to frost silver (#eef3fa);
    scars and the amber / gum hues (saturated) and the dark features (eyes, claws, mouth shadow) keep their own colour. Down-facing surfaces (under the mane, the ribcage, the belly) take slate ambient occlusion, up-facing upper back and
    mane ridges lift toward frost, a little contrast; the mouth interior goes to a dark wet red-brown."""
    slate, frost = srgb(fc.get('slate', '#7c8594')), srgb(fc.get('frost', '#eef3fa')); lum = out @ np.array([.30, .59, .11]); sat = out.max(1) - out.min(1)
    t = smooth_step((lum - .42) / .45); cool = slate[None, :] * (1 - t)[:, None] + frost[None, :] * t[:, None]
    k = fc.get('mix', .8) * (1 - np.clip((sat - .14) / .20, 0, 1)) * (1 - np.clip((.20 - lum) / .12, 0, 1)); out = out * (1 - k)[:, None] + cool * k[:, None]
    up = N[:, 2]; z = P[:, 2]; occ = np.clip(-up * 1.2, 0, 1) * .42 + smooth_step((P[:, 1] - .05) / .25) * .0
    mane = smooth_step((z - 1.40) / .10) * smooth_step((1.95 - z) / .10) * np.clip(-N[:, 1] * .8 - up * .3, 0, 1) * .30                       # under the mane / the chest-neck crease
    hi = smooth_step((up - .25) / .5) * smooth_step((z - 1.30) / .30) * .42
    out = out * (1 - (occ + mane))[:, None] + slate[None, :] * .78 * (occ + mane)[:, None]; out = out * (1 - hi)[:, None] + frost[None, :] * hi[:, None]; out = np.clip((out - .5) * fc.get('contrast', 1.10) + .5, 0, 1)
    mc = np.array(fc.get('mouth', (0, -.31, 1.95))); d = np.linalg.norm(P - mc[None, :], axis=1); mz = smooth_step((.085 - d) / .03); out = out * (1 - .62 * mz)[:, None] + srgb('#3a1a20')[None, :] * (.62 * mz)[:, None]
    log('fur tone: texels', len(P), 'mean lum', round(float(lum.mean()), 3), '->', round(float((out @ np.array([.30, .59, .11])).mean()), 3)); return out


def king_coat_clean(P, N, out, idx, mask, S, ztop, hex_='#c8cdd6'):
    """the silver coat as sleek metallic-silver leather instead of smudgy grey blotches: the projected luminance is blurred in the ATLAS (masked, so it never bleeds across island borders or into the black trousers / gloves), re-centred on one silver (#c8cdd6, sRGB), gets a gentle
    vertical fold shading (long soft folds from the waist to the hem) and thin dark seam lines (front placket, two panel seams). Everything outside the coat (face, boots, gloves, hair) is untouched. Runs BEFORE the back-detail pass, so the back seams stay crisp."""
    x, z = P[:, 0], P[:, 2]; lum = out @ np.array([.30, .59, .11]); sat = out.max(1) - out.min(1)
    face = (np.abs(x) < .085) & (z > ztop - .08) & (N[:, 1] < -.15)                                       # the neck / chin skin in front of the collar stays as drawn
    cw = ((lum > .16) & (sat < .20) & (z < ztop) & (z > .20) & ~face).astype(np.float32)
    A = np.zeros((S, S), np.float32); W = np.zeros((S, S), np.float32); A[idx] = lum * cw; W[idx] = cw; r = max(2, S // 170)
    for _ in range(4):                                                                                  # masked box blur: sum(lum*w) / sum(w) over a (2r+1)^2 window, repeated
        a2 = np.zeros_like(A); w2 = np.zeros_like(W)
        for dy in range(-r, r + 1, max(1, r // 2)):
            for dx in range(-r, r + 1, max(1, r // 2)): a2 += np.roll(A, (dy, dx), (0, 1)); w2 += np.roll(W, (dy, dx), (0, 1))
        keep = W > 0; Lb = np.where(w2 > 0, a2 / np.maximum(w2, 1e-6), 0); A = np.where(keep, Lb * W, 0); W = np.where(keep, W, 0)
    Ls = np.where(W[idx] > 0, A[idx] / np.maximum(W[idx], 1e-6), lum); sel = cw > 0; Lm = float(np.median(Ls[sel])) if sel.any() else .7
    silver = np.array([int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32); rel = np.clip(1 + .9 * (Ls - Lm), .70, 1.08)
    fold = 1 + .045 * np.sin(2 * math.pi * x / .052 + 1.4 * np.sin(z * 9.0)) * smooth_step((.98 - z) / .25) * smooth_step((z - .22) / .08)                  # soft vertical folds below the waist
    wk = 2048.0 / S; seam = np.zeros(len(P), np.float32); fr = np.clip((-N[:, 1] - .25) / .4, 0, 1)
    for xs_, w_ in ((0.0, .0013), (.115, .0011), (-.115, .0011)): seam = np.maximum(seam, (1 - smooth_step((np.abs(x - xs_) - w_ * wk) / (.0007 * wk))) * fr * smooth_step((.90 - z) / .06) * smooth_step((z - .24) / .04))
    col = silver[None, :] * (rel * fold)[:, None]; col = col * (1 - .32 * seam)[:, None]; w = (cw * .92)[:, None]
    log('king coat clean: coat texels', int(sel.sum()), 'median lum', round(Lm, 3)); return out * (1 - w) + np.clip(col, 0, 1) * w


def masked_blur(A, W, r, passes):
    """separable box blur of an (S, S, c) atlas that only averages texels with W > 0 (normalised by the weight), `passes` times. Cumulative sums, so it is fast at 2048 x 2048."""
    def box(X, ax):
        Xp = np.pad(X, [(r + 1, r) if a == ax else (0, 0) for a in range(X.ndim)], mode='edge'); cs = np.cumsum(Xp, axis=ax, dtype=np.float64); n = X.shape[ax]
        hi = np.take(cs, np.arange(2 * r + 1, 2 * r + 1 + n), axis=ax); lo = np.take(cs, np.arange(0, n), axis=ax); return (hi - lo).astype(np.float32)
    for _ in range(passes):
        Aw = A * W[..., None]; Ab = box(box(Aw, 0), 1); Wb = box(box(W, 0), 1); A = np.where(W[..., None] > 0, Ab / np.maximum(Wb, 1e-6)[..., None], A)
    return A


def fur_soften(P, N, out, idx, mask, S, fc):
    """the werewolf's projected colours come from a ~10 mm-per-pixel drawing and a hard best-view choice, so the coat breaks into hard-edged rectangular blocks. Blur the colours in the ATLAS (masked: only real texels count), keep a share of the original for scars and
    markings, then (after the fur toning) add fine strand noise: short vertical strands (the fur lies down the body) 5 mm wide, so the surface reads as fur and not as a smooth stone."""
    r = max(2, int(fc.get('r', 7) * S / 2048)); A = np.zeros((S, S, 3), np.float32); W = np.zeros((S, S), np.float32); A[idx] = out; W[idx] = 1.0
    B = masked_blur(A, W, r, fc.get('passes', 4))[idx]; k = fc.get('soft', .85); return out * (1 - k) + B * k


def fur_strands(P, out, amp=.085):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    def cell(sx, sy, sz): c = np.floor(np.stack([x * sx, y * sy, z * sz], 1)); h = np.sin(c @ np.array([12.9898, 78.233, 37.719])) * 43758.5453; return h - np.floor(h)
    n = .6 * cell(190, 190, 38) + .4 * cell(95, 95, 20); return np.clip(out * (1 + amp * 2 * (n - .5))[:, None], 0, 1)


KING_ZS = {}                                                                                   # rig heights the back-detail pass needs (set by run: hips, spine, chest)


def king_back_texels(P, N, out, S):
    """procedural panel definition on the BACK of the silver coat (the drawn back view is a flat silver sheet): a centre seam with a vent slit below the hip, a curved yoke seam across the shoulder blades, a waist belt with stitching, side panel seams, pleat shading below the belt and a stitched hem line.
    All lines are per texel and sRGB; widths scale with the atlas so Mobile (1024) keeps them visible."""
    zh, zs_, zc_ = KING_ZS.get('hips', .95), KING_ZS.get('spine', 1.15), KING_ZS.get('chest', 1.3); x, z = P[:, 0], P[:, 2]; ax = np.abs(x); wk = 2048.0 / S
    bk = np.clip((N[:, 1] - .30) / .35, 0, 1) * smooth_step((.24 - ax) / .03) * smooth_step((zc_ + .08 - z) / .02) * smooth_step((z - .20) / .02) * (1 - ((ax > .20) & (z > .62)))
    c = out.copy(); dk = np.array([.30, .33, .38]); lt = np.array([.88, .90, .93]); wb = zh + .12
    def line(d, w, col, al, ext=1.0):
        nonlocal c; a = (1 - smooth_step((np.abs(d) - w * wk) / (.0007 * wk))) * al * bk * ext; c = c * (1 - a)[:, None] + np.array(col)[None, :] * a[:, None]
    line(x, .0016, dk, .75)                                                                            # centre back seam
    line(x, .0075, (.16, .17, .20), .85, (z < zh - .20).astype(float))                                            # the vent: a dark slit from the hem up to just under the hip
    yoke = zc_ - .02 + .028 * (x / .2) ** 2; line(z - yoke, .0017, dk, .7)                             # yoke seam
    bz = z - wb; belt = (1 - smooth_step((np.abs(bz) - .026) / (.0012 * wk))) * smooth_step((.215 - ax) / .01) * bk; c = c * (1 - .78 * belt)[:, None] + np.array([.36, .38, .43])[None, :] * (.78 * belt)[:, None]
    for sg in (-1, 1): line(z - (wb + sg * .0215), .0007, lt, .55, smooth_step((.215 - ax) / .01))     # belt stitching
    line(ax - .125, .0016, dk, .55, (z < wb - .03).astype(float))                                      # side panel seams
    pl = (z < wb - .03) * (np.abs(np.sin(np.pi * x / .0475)) < .13) * smooth_step((z - .26) / .05); c = c * (1 - .20 * pl * bk)[:, None] + dk[None, :] * (.20 * pl * bk)[:, None]       # pleats under the belt
    line(z - .30, .0012, lt, .6); line(z - .23, .0030, (.22, .24, .28), .6)                            # stitched hem line, darker hem edge
    return np.clip(c, 0, 1)


def king_mask_texels(P, N, out, zc):
    """the King's bone-white half-mask painted PER TEXEL (crisp at any atlas size; the vertex-colour version is as coarse as the mesh): the same layout as king_face (nose bridge to chin, nose cavity, a toothy grin with two long fangs, a thin dark edge line, pale skin beside it). Colours are sRGB."""
    hx = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]); zm = zc - .078; head = P[P[:, 2] > zc - .14]; ylim = float(head[:, 1].min()) + .040
    x, z, y = P[:, 0], P[:, 2], P[:, 1]; fx = (np.abs(x) < .11) & (z > zc - .14) & (z < zc + .04) & (y < ylim) & (N[:, 1] < -.10)
    soft = smooth_step((.11 - np.abs(x)) / .03) * smooth_step((z - (zc - .15)) / .02) * smooth_step(((zc + .04) - z) / .02) * fx; c = out.copy()
    w_s = soft * smooth_step(((zc + .02) - z) / .012); c = c * (1 - .7 * w_s)[:, None] + hx('#d9d6d6')[None, :] * (.7 * w_s)[:, None]
    hw = .058 - .020 * np.clip((zm - z) / .05, 0, 1); inside = smooth_step((hw - np.abs(x)) / .003) * smooth_step(((zc - .020) - z) / .003) * smooth_step((z - (zc - .128)) / .003) * soft
    c = c * (1 - inside)[:, None] + hx('#e9ecf1')[None, :] * inside[:, None]
    def paint(wt, h):
        nonlocal c; w = np.clip(wt * inside, 0, 1)[:, None]; c = c * (1 - w) + hx(h)[None, :] * w
    paint(np.exp(-(((np.abs(x) - hw) / .0013) ** 2)) * .9, '#3b4048'); paint(np.exp(-((x / .007) ** 2 + ((z - (zc - .040)) / .011) ** 2)) * 1.0, '#16171b')
    half = .036; hh = .0075 * np.sqrt(np.clip(1 - (x / half) ** 2, 0, 1)) + .0008; dz = z - zm; inw = 1 - smooth_step((np.abs(x) - half) / .0025)
    paint((1 - smooth_step((np.abs(dz) - hh) / .0009)) * inw, '#101114'); paint((1 - smooth_step((np.abs(dz) - (hh - .0010)) / .0009)) * inw * (np.abs(np.sin(np.pi * x / .0052)) > .22), '#f6f7f9')
    for sd in (1, -1): paint(inw * (np.abs(x - sd * .014) < .0036 * np.clip(1 - (zm - hh - z) / .016, 0, 1)) * ((z < zm - hh + .0010) & (z > zm - hh - .016)), '#fbfbfd')
    return np.clip(c, 0, 1)


def bake_tex(who, q, body, S, extra_warp=None):
    """Project the sheet views onto the unwrapped body (front / side / back, weighted by how squarely a texel faces each camera, occlusion-tested with a BVH), blend over the vertex-colour rasterisation (what no view sees keeps its painted colour),
    pad the islands, and attach the result to the body as a plain Principled BSDF image material. Returns the image."""
    from mathutils.bvhtree import BVHTree
    cfg = TEX[who]; margin = (8 if q == 'full' else 4) / S; co0 = np.array([v.co for v in body.data.vertices]); lo, hi = co0.min(0), co0.max(0)
    uv_unwrap(body, hi[2] - cfg['head'], cfg['share'], margin); pos, nrm, vcol, mask = raster(body, S)
    idx = np.nonzero(mask); P = pos[idx].astype(np.float64); N = nrm[idx].astype(np.float64); base = vcol[idx]; log('bake: texels', len(P), 'of', S * S, round(100 * len(P) / S / S), '%')
    dg = bpy.context.evaluated_depsgraph_get(); bvh = BVHTree.FromObject(body, dg); layers = []; torso = (np.abs(co0[:, 0]) < .15) & (co0[:, 2] > lo[2] + .60 * (hi[2] - lo[2])) & (co0[:, 2] < lo[2] + .80 * (hi[2] - lo[2])); yc = float(np.median(co0[torso, 1]))
    LAY = cfg.get('layers') or [dict(file=cfg['views'][v], kind=v) for v in ('front', 'back', 'side')]
    for L in LAY:
        view = L['kind']; sh = load_sheet(L['file'], cols=L.get('cols', (.30, .72)))
        y0_ = L.get('y0', sh['y0']); y1_ = L.get('y1', sh['y1']); xc_ = L.get('xc', sh['xc']); sc = (hi[2] - lo[2]) / (y1_ - y0_); ycL = L.get('yc', yc)
        if view == 'front': d = np.tile((0, -1.0, 0), (len(P), 1)); px = xc_ + P[:, 0] / sc
        elif view == 'back': d = np.tile((0, 1.0, 0), (len(P), 1)); px = xc_ - P[:, 0] / sc
        else: d = np.zeros((len(P), 3)); d[:, 0] = np.where(N[:, 0] >= 0, 1.0, -1.0); px = xc_ + (-1.0 if cfg['side_front'] == 'right' else 1.0) * (P[:, 1] - ycL) / sc
        py = y0_ + (1 - (P[:, 2] - lo[2]) / (hi[2] - lo[2])) * (y1_ - y0_)
        lm = L.get('lm')
        if lm:                                                                                           # two-landmark head alignment: the drawn lenses / eyes against the decals on the sculpt (height, and for the front the width about the lens mid-point)
            lmx, lmy, lsep = lm['px'] if 'px' in lm else find_lm(sh['im'], lm['color'], lm['rows'], lm['cols']); pm = y0_ + (1 - (lm['z'] - lo[2]) / (hi[2] - lo[2])) * (y1_ - y0_)
            hw_ = smooth_step((P[:, 2] - (lm['z'] - .14)) / .05) * smooth_step(((lm['z'] + .20) - P[:, 2]) / .06); py = py + hw_ * (lmy - pm)
            if view == 'front' and lsep > 0:
                k_ = lsep / (2 * lm['x'] / sc); px = xc_ + (px - xc_) * (1 + hw_ * (k_ - 1)) + hw_ * (lmx - xc_)
            log('bake', L['file'], 'landmark px', round(lmx, 1), round(lmy, 1), 'sep', round(lsep, 1), 'head shift z cm', round(100 * (lmy - pm) * sc * -1, 2))
        elif extra_warp and view in ('front', 'back', 'side') and not L.get('nowarp'): px, py = extra_warp(view, P, px, py, sc, sh)
        if cfg.get('arm_warp') and not L.get('nowarp') and 'inset' not in L['file']: px, py = king_arm_warp(view, P, px, py, sc)
        cosv = (N * d).sum(1); thr = np.where(P[:, 2] > hi[2] - .30, .25, .5)                              # faces beyond 60 degrees are dropped on the body; the head (which turns away faster) accepts 75 degrees so the sculpt's face is not left to the painted vertex colours
        w = np.clip((cosv - thr) / (1 - thr), 0, 1) ** 1.2
        if L.get('zone'):
            zv = L['zone'](P, N); w = w * zv
            if L.get('force'): w = np.maximum(w, L['force'] * zv * ((cosv > .22) | (N[:, 2] > .55)))                              # a face zone where the drawing wins even on surfaces that tilt away from the camera (the top of the head, the fringe)                                                         # where the drawing is usable (a guitar held in front of the body, a bent arm: not usable for the straight-armed mesh)
        if view == 'side' and L.get('mir') is not None: w = w * np.where(N[:, 0] * (1.0 if cfg['side_front'] == 'left' else -1.0) > 0, 1.0, L['mir'])      # the drawing shows one flank: the other one gets it mirrored, at a lower weight
        w = w * L.get('gain', 1.0)
        if view == 'front' and cfg.get('force') and not L.get('noforce'):                                  # the under-chin / neck zone faces down: the drawn neck colour is taken whatever the angle (the sculpt's collar rises higher than the drawn one)
            a_, b_, xm_ = cfg['force']; zone = ((np.abs(P[:, 0]) < xm_) & (cosv > -.45)).astype(float) * smooth_step((P[:, 2] - (hi[2] - a_)) / .01) * smooth_step(((hi[2] - b_) - P[:, 2]) / .02); w = np.maximum(w, .9 * zone)
        head = P[:, 2] > hi[2] - .30; cand = np.nonzero((w > .01) & ~head)[0]; vis = np.zeros(len(P), bool); vis[head] = True                    # no occlusion test on the head: the sculpt's hair strands hang in front of the face and would hand it to the side views
        for i in cand:
            h = bvh.ray_cast(Vector(P[i] + N[i] * .003), Vector(d[i]), 6.0); vis[i] = h[0] is None
        w = np.where(vis, w, 0.0); layers.append((w, sample(sh, px, py))); log('bake', L['file'], 'texels used', int((w > .01).sum()), 'of', len(cand), 'body candidates')
    wt = np.max([l[0] for l in layers], 0); sw = [l[0] ** 3 for l in layers]; tot = np.maximum(np.sum(sw, 0), 1e-9)      # the best-facing view dominates (cubed weights), so two misaligned views never ghost each other
    proj = sum(c * (x / tot)[:, None] for x, (_, c) in zip(sw, layers)); al = np.clip(wt * 3.0, 0, 1)[:, None]
    if cfg.get('keep'):                                                                                    # a zone where the painted vertex colours win over the sheet (the Vampire's grin: the sheet's head is ~60 px wide, the painted mouth is crisper)
        zl, zh, xm, fr = cfg['keep']; zone = smooth_step((xm - np.abs(P[:, 0])) / .015) * smooth_step((P[:, 2] - zl) / .01) * smooth_step((zh - P[:, 2]) / .01) * (N[:, 1] < -.15); al = al * (1 - (1 - fr) * zone)[:, None]
    out = base * (1 - al) + proj * al
    if cfg.get('face'):                                                                                    # a sharper face from a larger drawing of the same character: scale and place it by the two drawn lenses against the two lens decals
        fc = cfg['face']; fs = load_sheet(fc['src'], head_frac=1.0)['im']; fr_, fg_, fb_ = fs[..., 0], fs[..., 1], fs[..., 2]; red = (fr_ > .55) & (fg_ < .45) & (fb_ < .45) & (fr_ - fg_ > .25); red[fc['rows'][1]:] = False; red[:fc['rows'][0]] = False
        ys_, xs_ = np.nonzero(red); xm_ = xs_.mean(); L = xs_ < xm_; R = ~L; lx = (xs_[L].mean(), xs_[R].mean()); ly = float(ys_.mean()); sep = lx[1] - lx[0]; msep = 2 * fc['lens_x']; s_ = msep / sep; mid = .5 * (lx[0] + lx[1])
        fpx = mid + P[:, 0] / s_; fpy = ly + (fc['lens_z'] - P[:, 2]) / s_; cosf = -N[:, 1]
        z_ = smooth_step((fc['xm'] - np.abs(P[:, 0])) / .02) * smooth_step((P[:, 2] - (fc['lens_z'] - fc['below'])) / .02) * smooth_step(((fc['lens_z'] + fc['above']) - P[:, 2]) / .02) * np.clip((cosf - .35) / .4, 0, 1)
        out = out * (1 - fc['mix'] * z_)[:, None] + sample(dict(im=fs, W=fs.shape[1], H=fs.shape[0]), fpx, fpy) * (fc['mix'] * z_)[:, None]; log('face layer: lens sep px', round(sep, 1), 'scale mm/px', round(s_ * 1000, 2), 'texels', int((z_ > .05).sum()))
    if cfg.get('beard'):                                                                                   # the drawing's silver beard does not land on the sculpt's jaw (the head is ~60 px wide): tint the jaw / chin / moustache zone silver, keep the drawn luminance, and draw a thin mouth line
        bz0, bz1, xm_, rgb_, k_, ml = cfg['beard']; fz = np.clip((-N[:, 1] - .05) / .3, 0, 1); zone = smooth_step((P[:, 2] - bz0) / .02) * smooth_step((bz1 - P[:, 2]) / .03) * smooth_step((xm_ - np.abs(P[:, 0])) / .012) * fz
        lum_ = np.clip(out.mean(1, keepdims=True), .25, .8); out = out * (1 - k_ * zone)[:, None] + np.array(rgb_)[None, :] * (.86 + .3 * (lum_ - .25)) * (k_ * zone)[:, None]
        lz_, lh_ = ml; line = smooth_step(1 - np.abs(P[:, 2] - lz_) / lh_) * smooth_step((.024 - np.abs(P[:, 0])) / .006) * fz; out = out * (1 - .75 * line)[:, None] + np.array([.40, .26, .24])[None, :] * (.75 * line)[:, None]
    if cfg.get('fur'):
        if cfg['fur'].get('soft', 0) > 0: out = fur_soften(P, N, out, idx, mask, S, cfg['fur'])
        out = fur_tone(P, N, out, cfg['fur'])
        if cfg['fur'].get('strands', 0) > 0: out = fur_strands(P, out, cfg['fur']['strands'])
    if cfg.get('coat_clean'): out = king_coat_clean(P, N, out, idx, mask, S, hi[2] - .20)
    if cfg.get('king_mask') and cfg['king_mask'].get('back', True): out = king_back_texels(P, N, out, S)
    if cfg.get('king_mask') and cfg['king_mask'].get('mix', 1.0) > 0: km = king_mask_texels(P, N, out, cfg['king_mask']['z']); out = out * (1 - cfg['king_mask']['mix']) + km * cfg['king_mask']['mix']
    # lighten the sheet's drawn shadows a little (the game applies its own toon shading)
    if cfg.get('stubble'):
        out = clean_mouth(P, N, out, cfg['stubble'])
    out = np.clip(out ** .92 * 1.02 + .012, 0, 1)
    if cfg.get('hair_zone'): out = hair_zone_texels(P, N, out, cfg['hair_zone'])
    if cfg.get('skin_zone'): out = skin_zone_texels(P, N, out, cfg['skin_zone'])                                              # the Vampire's exposed forehead / brow: one even pale skin tone
    atlas = np.zeros((S, S, 3), np.float32); atlas[idx] = out; m = mask.copy()
    for _ in range(int(margin * S) + 6):                                                                  # pad every island so bilinear filtering and mips never pull in empty texels
        acc2 = np.zeros_like(atlas); cnt = np.zeros(m.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)): acc2 += np.roll(atlas, (dy, dx), (0, 1)) * np.roll(m, (dy, dx), (0, 1))[..., None]; cnt += np.roll(m, (dy, dx), (0, 1))
        g = (~m) & (cnt > 0); atlas[g] = acc2[g] / cnt[g][:, None]; m |= g
    atlas[~m] = atlas[m].mean(0) if m.any() else .5
    log('bake: out mean', round(float(out.mean()), 3), 'base mean', round(float(base.mean()), 3), 'proj mean', round(float(proj.mean()), 3), 'atlas mean', round(float(atlas.mean()), 3), 'nan', int(np.isnan(atlas).sum()))
    img = bpy.data.images.new('l5_%s_%s_tex' % (who, q), S, S, alpha=False); img.colorspace_settings.name = 'sRGB'; img.pixels.foreach_set(np.concatenate([atlas, np.ones((S, S, 1), np.float32)], 2).ravel()); img.update()          # (setting the colour space AFTER the pixels wipes a generated image)
    if TEXDBG:
        img.filepath_raw = os.path.join(TEXDBG, '%s_%s_atlas.png' % (who, q)); img.file_format = 'PNG'; img.save()
    mat = bpy.data.materials.new('%s_body_tex' % who); mat.use_nodes = True; nt = mat.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = img; nt.links.new(tx.outputs['Color'], bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = cfg.get('rough', .8); bs.inputs['Metallic'].default_value = 0.0
    body.data.materials.clear(); body.data.materials.append(mat); return img


def bake_prop(p, q, view, S):
    """a prop's own UV set and texture: Smart-UV the whole prop, paint every texel from the prop's flat materials (what the front sheet does not see keeps them), then project the sheet's orthographic front view of the prop onto the faces that look toward -Y.
    The prop keeps its geometry; its materials are replaced by one plain image material (no emission: the red pickups are painted red)."""
    sel_only(p); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.004, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(rotate=False, margin=(6 if q == 'full' else 3) / S, scale=True); bpy.ops.object.mode_set(mode='OBJECT'); me = p.data
    mc = []
    for m in me.materials:
        b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); mc.append(np.array(b.inputs['Base Color'].default_value[:3]))
    vc = np.zeros((len(me.vertices), 3)); cn = np.zeros(len(me.vertices))
    for poly in me.polygons:
        for v in poly.vertices: vc[v] += mc[poly.material_index] if poly.material_index < len(mc) else .1; cn[v] += 1
    vc /= np.maximum(cn, 1)[:, None]
    had = 'Col' in me.color_attributes                                                                    # a generated prop (the violin) keeps its own vertex colours as the base
    if not had: ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.concatenate([vc, np.ones((len(vc), 1))], 1).ravel())
    pos, nrm, vcol, mask = raster(p, S); idx = np.nonzero(mask); P = pos[idx].astype(np.float64); N = nrm[idx].astype(np.float64); base = vcol[idx]
    co0 = np.array([v.co for v in me.vertices]); lo, hi = co0.min(0), co0.max(0); sh = load_sheet(view, head_frac=.0); sc = (hi[2] - lo[2]) / (sh['y1'] - sh['y0'])
    px = sh['xc'] + P[:, 0] / sc; py = sh['y0'] + (1 - (P[:, 2] - lo[2]) / (hi[2] - lo[2])) * (sh['y1'] - sh['y0']); cosv = -N[:, 1]; w = np.clip((cosv - .35) / .65, 0, 1) ** 1.2
    al = np.clip(w * 2.5, 0, 1)[:, None]; out = base * (1 - al) + sample(sh, px, py) * al; out = np.clip(out ** .92 * 1.02 + .012, 0, 1)
    atlas = np.zeros((S, S, 3), np.float32); atlas[idx] = out; m = mask.copy()
    for _ in range(int(6) + 4):
        acc2 = np.zeros_like(atlas); cnt = np.zeros(m.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)): acc2 += np.roll(atlas, (dy, dx), (0, 1)) * np.roll(m, (dy, dx), (0, 1))[..., None]; cnt += np.roll(m, (dy, dx), (0, 1))
        g = (~m) & (cnt > 0); atlas[g] = acc2[g] / cnt[g][:, None]; m |= g
    atlas[~m] = atlas[m].mean(0) if m.any() else .5
    img = bpy.data.images.new('l5_%s_tex' % p.name, S, S, alpha=False); img.colorspace_settings.name = 'sRGB'; img.pixels.foreach_set(np.concatenate([atlas, np.ones((S, S, 1), np.float32)], 2).ravel()); img.update()
    mat = bpy.data.materials.new('%s_tex' % p.name); mat.use_nodes = True; nt = mat.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = img; nt.links.new(tx.outputs['Color'], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = .6; bs.inputs['Metallic'].default_value = 0.0
    me.materials.clear(); me.materials.append(mat)
    for poly in me.polygons: poly.material_index = 0
    (None if had else me.color_attributes.remove(me.color_attributes['Col'])); log('prop bake', p.name, S, 'texels', int(mask.sum())); return img


def guitarist_warp(view, P, px, py, sc, sh):
    """the drawn lenses sit 1.3 cm above the sculpt's lens decals under the straight height fit: the head samples 1.3 cm higher"""
    z = P[:, 2]; dz = .013 * smooth_step((z - 1.40) / .06) * smooth_step((1.66 - z) / .12); return px, py - dz / sc


def vampire_warp(view, P, px, py, sc, sh):
    """local warp of the sheet sampling around the Vampire's head: measured on the front view, the drawn red lenses land 1.8 cm above the sculpt's lens decals under the straight height fit (the drawn hair cowlick stretches the figure), so the head samples 1.8 cm higher in the sheet,
    fading out toward the neck and toward the top of the hair. (A full lattice would also fix the width; this is the vertical part, which is the one that put the drawn grin on the collar.)"""
    z = P[:, 2]; dz = .018 * smooth_step((z - 1.44) / .06) * smooth_step((1.72 - z) / .14); return px, py - dz / sc


TEXWARP['vampire'] = vampire_warp
KING_MASK_MIX = 0.0                                                                          # how much of the procedural mask (king_mask_texels) goes over the sheet's face inset layer
TEX['white_king'] = dict(views=dict(front='wk_front.png', side='wk_side.png', back='wk_back.png'), side_front='left', head=.24, share=.38, layers=[dict(file='wk_front.png', kind='front', lm=dict(px=(280.0, 71.5, 22.0), x=.040, z=1.793)), dict(file='wk_back.png', kind='back'), dict(file='wk_side.png', kind='side', mir=.6),
        dict(file='wk_inset.png', kind='front', y0=35.1, y1=450.8, xc=278.55, gain=3.0, force=.8, noforce=True, zone=lambda P, N: smooth_step((.075 - np.abs(P[:, 0])) / .012) * smooth_step((P[:, 2] - 1.69) / .012) * smooth_step((1.865 - P[:, 2]) / .012) * np.clip((-N[:, 1] - .2) / .4, 0, 1))], king_mask=dict(z=1.793, mix=KING_MASK_MIX), coat_clean=True, rough=.26, arm_warp=True)
# ------------------------------------------------------------------------------------------------ White King (Alucard-inspired gothic royal): silver coat, wide hat, bone half-mask, spiked pauldrons, electrified chain
KING_SK = .12                                                                                 # the hem keeps this share of the leg weights (the Violinist and Vampire use .12): the King's coat is wide and a deep step stretched it harder
KING_HEM = .56                                                                                # below this height (x scale) the coat follows the legs like the boots; above it the hem is skirt
KING_CUFF = .052                                                                              # radius (x scale) round the forearm / hand that counts as sleeve and mitten in the seam split
KING_RAMP = .10                                                                                # how far (x scale) outboard of the torso edge the arm bones fade in (the others use .06): a wider band spreads the armpit stretch
KING_EYE = .107                                                                              # the sunglasses' centre line under the top of the hair (the hat is a separate prop, the crop has it painted out)
TRIS_K = {'full': dict(body=9300, prop=0), 'mobile': dict(body=3050, prop=0)}


def metal_mat(name, hexcol, rough, metallic):
    m = flat_mat(name, hexcol, rough); next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Metallic'].default_value = metallic; m.use_backface_culling = False; return m


def parts_object(P, name, mats, ao, uv=None, smooth_mats=()):
    """one skinned mesh from a Parts bag (every vertex on the single bone its part named); uv = one (u, v) per vertex, written as the first UV map (the exporter keeps it only when export(..., uv=True))"""
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in P.V], [], P.T); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    for m in mats: me.materials.append(m)
    me.polygons.foreach_set('material_index', P.M); me.polygons.foreach_set('use_smooth', [m_ in smooth_mats for m_ in P.M]); me.update()
    if uv is not None:
        ul = me.uv_layers.new(name='UVMap')
        for li, lp in enumerate(me.loops): ul.data[li].uv = uv[lp.vertex_index]
    for b in sorted(set(P.G)): o.vertex_groups.new(name=b)
    for i, b in enumerate(P.G): o.vertex_groups[b].add([i], 1.0, 'REPLACE')
    m = o.modifiers.new('Armature', 'ARMATURE'); m.object = ao; o.parent = ao; return o


def make_hat(ao, zc, q, body=None):
    """the wide-brimmed gothic hat as its OWN prop on the head bone: a flared brim whose side wings sweep up to points (front and back droop a little), a creased crown, a dark studded band. Materials: hat_silver, hat_band, hat_stud."""
    full = q == 'full'; P = Parts(); HAT, BAND, STUD = 0, 1, 2; seg = 28 if full else 18; zb = zc + .033; cy = .006; inner = (.100, .110); Rx, Ry = .335, .300
    if body is not None:                                                                                    # the crown is sized to the MEASURED head at the band height, so the sculpt's forehead / hair cap can never poke through the front and hide the band and the emblem
        zq = zb + .02; yf = ray(body, (0, -.7, zq), (0, 1, 0), 1.4)[0]; yb = ray(body, (0, .7, zq), (0, -1, 0), 1.4)[0]; xl = ray(body, (-.5, .0, zq), (1, 0, 0), 1.0)[0]; xr = ray(body, (.5, .0, zq), (-1, 0, 0), 1.0)[0]
        if yf is not None and yb is not None: cy = (float(yf[1]) + float(yb[1])) / 2; inner = (inner[0], max(inner[1], (float(yb[1]) - float(yf[1])) / 2 + .014))
        if xl is not None and xr is not None: inner = (max(inner[0], (float(xr[0]) - float(xl[0])) / 2 + .012), inner[1])
        log('white_king hat crown', 'cy', round(cy, 3), 'half sizes', tuple(round(v, 3) for v in inner))
    ang = [2 * math.pi * i / seg for i in range(seg)]
    def brim(a, f):
        wing = abs(math.cos(a)) ** 6; ox, oy = Rx * (1 + .10 * wing), Ry; x = (inner[0] + (ox - inner[0]) * f) * math.cos(a); y = cy + (inner[1] + (oy - inner[1]) * f) * math.sin(a)
        z = zb + .006 * f + .052 * wing * f ** 1.6 - .020 * (1 - wing) * f ** 2; return np.array([x, y, z])
    F_ = (0, .35, .70, 1.0) if full else (0, .55, 1.0); rings = [[brim(a, f) for a in ang] for f in F_]
    for r in range(len(rings) - 1):
        b = len(P.V); P.add([v for ring in (rings[r], rings[r + 1]) for v in ring], [(i, (i + 1) % seg, seg + (i + 1) % seg) for i in range(seg)] + [(i, seg + (i + 1) % seg, seg + i) for i in range(seg)], HAT, 'head')
    # real thickness: the brim gets an underside 1.5 cm below the top (1.2 at the crown, 1.8 at the rim) and a rolled gothic edge: the top surface turns over a 3-step round (out, down, back under) into the underside
    QS = [(i, (i + 1) % seg, seg + (i + 1) % seg) for i in range(seg)] + [(i, seg + (i + 1) % seg, seg + i) for i in range(seg)]
    edge = rings[-1]; prof = [(.0045, -.0025), (.0058, -.0075), (.0035, -.0122), (-.0005, -.0150)]                  # rolled edge: (outward, down) steps, the last one tucks under the brim
    prev = edge
    for dd, dz in prof:
        nxt = [v + np.array([dd * math.cos(a_), dd * math.sin(a_), dz]) for v, a_ in zip(edge, ang)]; P.add(prev + nxt, QS, HAT, 'head'); prev = nxt
    u_rings = [[v - np.array([0, 0, .015]) for v in rings[r]] for r in range(len(rings))]; u_rings[-1] = prev                  # the underside: 1.2 cm under the crown, 1.8 cm at the rim, meeting the rolled edge
    for r in range(len(rings) - 1): P.add(u_rings[r + 1] + u_rings[r], QS, HAT, 'head')
    H = .140; js = (0, .25, .5, .75, 1.0); cr = []
    for t in js:
        ring = []
        for a in ang:
            s_ = abs(math.sin(a)); x0 = inner[0] * (1 - .20 * t ** 2) * (1 - .10 * t) * math.cos(a); y0 = inner[1] * (1 - .12 * t ** 1.5) * math.sin(a)
            pinch = .17 * t ** 1.6 * max(0.0, -math.sin(a)) * math.exp(-((abs(x0) - .050) / .024) ** 2)                      # the two front pinches of a styled hat: the crown's front corners draw in toward the top
            x = x0 * (1 - pinch); y = y0 * (1 - .6 * pinch); crease = .020 * t ** 2 * math.exp(-(x / .026) ** 2)               # the centre crease: a dent running front to back along the top
            ring.append(np.array([x, cy + y, zb + H * t - .016 * t ** 2 * s_ ** 3 - crease]))
        cr.append(ring)
    for r in range(len(cr) - 1): P.add(cr[r] + cr[r + 1], [(i, (i + 1) % seg, seg + (i + 1) % seg) for i in range(seg)] + [(i, seg + (i + 1) % seg, seg + i) for i in range(seg)], HAT, 'head')
    cap = [np.array([v[0] * .5, cy + (v[1] - cy) * .5, zb + H - .012 - .026 * math.exp(-((v[0] * .5) / .026) ** 2)]) for v in cr[-1]]; P.add(cr[-1] + cap, [(i, (i + 1) % seg, seg + (i + 1) % seg) for i in range(seg)] + [(i, seg + (i + 1) % seg, seg + i) for i in range(seg)], HAT, 'head')
    top = np.array([0, cy, zb + H - .038]); P.add(cap + [top], [(i, (i + 1) % seg, seg) for i in range(seg)], HAT, 'head')
    for z0, z1 in ((.002, .038),):                                                              # the hatband: a thin ring hugging the lower crown
        rr = []
        for zz in (z0, z1):
            t = zz / H; rr.append([np.array([inner[0] * (1 - .20 * t ** 2) * (1 - .10 * t) * 1.035 * math.cos(a), cy + inner[1] * (1 - .12 * t ** 1.5) * 1.035 * math.sin(a), zb + zz]) for a in ang])
        P.add(rr[0] + rr[1], [(i, (i + 1) % seg, seg + (i + 1) % seg) for i in range(seg)] + [(i, seg + (i + 1) % seg, seg + i) for i in range(seg)], BAND, 'head')
        if full:
            for i in range(0, seg, 2): p = (rr[0][i] + rr[1][i]) / 2; n = np.array([p[0], p[1] - cy, 0]); P.rivet(p, n, .0055, STUD, 'head')
    t_ = .020 / H; yf = cy - inner[1] * (1 - .12 * t_ ** 1.5) * 1.035 - .0012; ne = 14                                           # the round silver emblem on the front of the band: a bevelled disc with a domed centre
    ring_ = lambda r_, dy: [np.array([r_ * math.cos(2 * math.pi * k / ne), yf + dy, zb + .020 + r_ * math.sin(2 * math.pi * k / ne)]) for k in range(ne)]
    em = ring_(.0165, .0) + ring_(.0110, -.0022) + [np.array([0, yf - .0045, zb + .020])]
    P.add(em, [(k, (k + 1) % ne, ne + (k + 1) % ne) for k in range(ne)] + [(k, ne + (k + 1) % ne, ne + k) for k in range(ne)] + [(ne + k, ne + (k + 1) % ne, 2 * ne) for k in range(ne)], STUD, 'head')
    mats = [metal_mat('hat_silver', '#d8dee9', .25, .85), flat_mat('hat_band', '#25282e', .5), metal_mat('hat_stud', '#cfd6df', .3, .8)]
    o = parts_object(P, 'hat_' + q, mats, ao); log('white_king hat', q, len(P.T), 'triangles'); return o


def chain_path(body, p0, p1, n, sag=0.0, front=True, off=.010):
    pts, nr = [], []
    for t in np.linspace(0, 1, n):
        x = p0[0] + (p1[0] - p0[0]) * t; z = p0[2] + (p1[2] - p0[2]) * t - sag * math.sin(math.pi * t)
        loc, nrm = ray(body, (x, -.8 if front else .8, z), (0, 1, 0) if front else (0, -1, 0), 1.6)
        if loc is not None and ((nrm[1] < -.15) if front else (nrm[1] > .15)): pts.append(loc + nrm * off); nr.append(nrm / (np.linalg.norm(nrm) + 1e-9))
    return pts, nr


def make_king_hw(body, ao, J, q):
    """gunmetal pauldron spikes (6 per shoulder), layered plate bands down each upper arm and the heavy silver chain (a diagonal X over the chest, a loop round the ribs, an X over the upper back), as ONE skinned mesh on chest / upper-arm bones: materials gunmetal, chain_silver.
    Returns (object, the chain paths) so the lightning ribbons and the anchors can follow the same links."""
    full = q == 'full'; P = Parts(); GUN, CH = 0, 1; A = lambda *v: np.array(v, float); k = body.get('k', 1.0); chz = J['chest'][2]; shz = J['uAL'][2]; paths = {}
    def spike(p, n, h, r, bone, m):
        n = A(*n) / (np.linalg.norm(n) + 1e-9); u = np.cross(n, (0, 1, 0)); u = u / (np.linalg.norm(u) + 1e-9) if np.linalg.norm(u) > 1e-6 else A(1, 0, 0); w = np.cross(n, u)
        V = [np.array(p) + r * (u * math.cos(2 * math.pi * i / m) + w * math.sin(2 * math.pi * i / m)) for i in range(m)] + [np.array(p) + n * h]; P.add(V, [(i, (i + 1) % m, m) for i in range(m)], GUN, bone)
    def chain(pts, nrm, bone, half, wide, flat):
        for i in range(len(pts) - 1):
            a, b = np.array(pts[i]), np.array(pts[i + 1]); d = b - a; L = np.linalg.norm(d); d /= L + 1e-9; n = np.array(nrm[i], float); n /= np.linalg.norm(n) + 1e-9; t = np.cross(d, n); t /= np.linalg.norm(t) + 1e-9
            c = (a + b) / 2 + n * .003; q_ = t if i % 2 == 0 else n                                                       # alternate links lie flat to the coat and stand edge-on: the interlocked look
            rt = .0032 if full else .0048; Aa = min(L * .66, half) - rt * .4; Bb = (wide if i % 2 == 0 else wide * .8) - rt * .3; P.link(c, d, q_, Aa, max(Bb, rt * 1.3), rt, CH, bone, 6 if full else 5, 4)
    for s_, sd in (('L', 1), ('R', -1)):
        spk = 0
        for j, xx in enumerate(np.linspace(.13, .31, 6)):                                       # spikes along the crest of the pauldron, alternating front and back of the crest line
            loc, nrm = ray(body, (sd * xx, (-.025, .025)[j % 2], shz + .40), (0, 0, -1), .8)
            if loc is not None and nrm[2] > .25: spike(loc + nrm * .001, nrm, .062 - .004 * j, .013, 'chest', 6 if full else 4); spk += 1
        for kk, f in enumerate((.10, .30, .50)):                                               # the layered plates over the upper arm: three stacked bands
            sh_, el_ = A(*J['uA' + s_]), A(*J['fA' + s_]); ax = (el_ - sh_) / np.linalg.norm(el_ - sh_); c, R = limb_ring(body, sh_ + (el_ - sh_) * f, ax, 12 if full else 6)
            P.ring(c, ax, [r_ * (1 + .02 * (2 - kk)) for r_ in R], .040, GUN, 'uA' + s_, 12 if full else 6, .009)
        log('white_king pauldron', s_, 'spikes', spk)
    sp = .026 if full else .046; half, wide, flat = (.0145, .0085, .0034) if full else (.024, .0120, .0050); top = shz + .03; low = chz - .18
    def n_for(p0, p1): return max(4, int(np.linalg.norm(np.array(p1) - np.array(p0)) / sp) + 1)
    specs = [('xfront_a', (.20, 0, top), (-.11, 0, low), 0, True), ('xfront_b', (-.20, 0, top), (.11, 0, low), 0, True), ('loop', (-.17, 0, low - .01), (.17, 0, low - .01), .03, True)]
    if full: specs += [('xback_a', (.20, 0, top), (-.11, 0, chz - .12), 0, False), ('xback_b', (-.20, 0, top), (.11, 0, chz - .12), 0, False)]
    for nm, p0, p1, sag, fr in specs:
        pts, nr = chain_path(body, p0, p1, n_for(p0, p1), sag, fr)
        if len(pts) > 3: chain(pts, nr, 'chest', half, wide, flat); paths[nm] = (pts, nr)
    mats = [metal_mat('gunmetal', '#4a4f58', .35, .9), metal_mat('chain_silver', '#9aa3b2', .18, 1.0)]
    o = parts_object(P, 'king_hw_' + q, mats, ao); log('white_king hardware', q, len(P.T), 'triangles'); return o, paths


def king_plate_tex(S, zc, z0, z1, xw):
    """the half-mask's painted pattern, per texel in the plate's planar UV space (u = (x + xw) / (2 xw), v = (z - z0) / (z1 - z0); image row 0 = v 0): ivory base, a bold black edge line, a nose cavity, cheekbone lines, a wide grin with white teeth,
    two long upper fangs and two short lower ones, jaw lines from the mouth corners to the chin. The 3D plate stays completely solid, so nothing fragile is modelled. Returns (S, S, 3) sRGB."""
    u = (np.arange(S) / (S - 1.0))[None, :] * np.ones((S, 1)); v = (np.arange(S) / (S - 1.0))[:, None] * np.ones((1, S))
    x = -xw + 2 * xw * u; z = z0 + (z1 - z0) * v; ax = np.abs(x); aa = 2 * xw / S * 1.2; zm = zc - .078; zn = zc - .052
    ivory = np.array([.949, .933, .886]); black = np.array([.045, .047, .055]); c = np.ones((S, S, 3)) * ivory
    def put(w, col):
        nonlocal c; w = np.clip(w, 0, 1)[..., None]; c = c * (1 - w) + np.array(col) * w
    def band(d, w): return 1 - smooth_step((np.abs(d) - w) / aa)                                                           # a line of half width w around d = 0
    hw = (.058 - .020 * np.clip((zm - z) / .05, 0, 1)) * (1 - .55 * smooth_step((z0 + .035 - z) / .035)) * (1 - .22 * smooth_step((z - (z1 - .016)) / .016))
    ed = np.minimum(np.minimum(hw - ax, z1 - z), z - z0); put(1 - smooth_step((ed - .0022) / aa), black)                         # the bold outline of the plate
    put(band(z - (zn - .004 - .020 * (ax / .058) ** 2), .0011) * (ax > .012) * (ax < .054), black)                             # cheekbone lines from the nose outward and down
    put(band(x, .0009) * (z > zn + .010), black)                                                                               # the nasal bridge line
    nc = (x / .0068) ** 2 + ((z - (zn + .001)) / .0108) ** 2; put(1 - smooth_step((nc - 1) / (aa * 150)), black)               # the nose cavity (a solid painted shape)
    for sd in (1, -1):                                                                                                          # jaw lines: from the mouth corners down and in to the chin
        s_ = np.clip((zm - .004 - z) / (zm - .004 - (z0 + .008)), 0, 1); jx = sd * (.039 - .016 * s_ ** 1.2); put(band(x - jx, .0016) * (z < zm - .004) * (z > z0 + .008), black)
    put(band(x, .0011) * (z > z0 + .008) * (z < z0 + .024), black)                                                              # chin line
    half = .039; zmc = zm + .007 * (ax / half) ** 2; hh = .0105 * np.sqrt(np.clip(1 - (x / half) ** 2, 0, 1)) + .0016; inm = np.clip((half - ax) / aa, 0, 1)
    put((1 - smooth_step((np.abs(z - zmc) - hh) / aa)) * inm, black)                                                           # the open grin: a solid black patch
    tz = np.abs(z - (zmc + .0040)) < .0050; tooth = (np.abs(np.sin(np.pi * x / .0060)) > .20) & tz & (ax < half - .003); put(tooth.astype(float) * inm, (.97, .96, .93))                        # upper teeth, black gaps
    bz = np.abs(z - (zmc - .0050)) < .0042; tl = (np.abs(np.sin(np.pi * (x + .003) / .0060)) > .20) & bz & (ax < half - .006); put(tl.astype(float) * inm, (.97, .96, .93))                # lower teeth
    for sd in (1, -1):
        cx = sd * .0200; zt, tip = zmc + .0090, zm - .0185; k = np.clip((z - tip) / (zt - tip), 0, 1); w_ = .0040 * k * (z <= zt) * (z >= tip); dx = np.abs(x - cx)
        put((dx < w_ + .0012) * (z <= zt + .0012) * (z >= tip - .0012), black); put((dx < w_ - .0002) * (z <= zt) * (z >= tip), (.99, .985, .97))                         # long upper fangs, outlined
        cx2 = sd * .0105; zt2, tip2 = zm - .0090, zm + .0040; k2 = np.clip((tip2 - z) / (tip2 - zt2), 0, 1); w2 = .0030 * k2 * (z >= zt2) * (z <= tip2); d2 = np.abs(x - cx2)
        put((d2 < w2 + .0008) * (z >= zt2 - .0008) * (z <= tip2 + .0008), black); put((d2 < w2 - .0002) * (z >= zt2) * (z <= tip2), (.99, .985, .97))                              # short lower fangs
    return np.clip(c, 0, 1)


def make_king_mask(body, ao, zc, q):
    """ONE solid, watertight, angular ivory half-mask plate (`head` bone, weight 1.0): a contoured outer surface over the nose bridge, cheeks and chin, an inner surface a few mm under it and a rim joining the two. About 180 triangles Full, 76 Mobile, smooth shaded.
    No cavities, teeth or fangs are modelled: the whole black gothic skull / jaw / fang pattern is painted on the plate's flat planar UV island (king_plate_tex), so decimation and rigging cannot turn it into smudges. Material mask_plate (#f2eee2 base, roughness .26)."""
    full = q == 'full'; nx, nz = (9, 5) if full else (5, 4); zm = zc - .078; z0, z1 = zc - .128, zc - .032; XW = .058; A = lambda *v: np.array(v, float); P = Parts(); zn = zc - .052
    def face_y(x, z):
        loc, _ = ray(body, (x, -.7, z), (0, 1, 0), 1.4); return None if loc is None else float(loc[1])
    def hwf(z): return (.058 - .020 * float(np.clip((zm - z) / .05, 0, 1))) * (1 - .55 * float(smooth_step((z0 + .035 - z) / .035))) * (1 - .22 * float(smooth_step((z - (z1 - .016)) / .016)))
    g2 = lambda u, s: math.exp(-(u / s) ** 2)
    def relief(x, z):                                                                                                                                                          # -y = toward the camera: 4 mm base, a clear nasal ridge, cheekbones, a soft chin
        dy = -.0125 - .0085 * g2(x, .0105) * float(smooth_step((z - (zc - .084)) / .014) * smooth_step(((zc - .030) - z) / .014)); dy -= .0042 * g2(abs(x) - .040, .012) * g2(z - (zc - .066), .014); return dy
    Y = [[None] * nx for _ in range(nz)]; X = [[0.0] * nx for _ in range(nz)]; Z = [0.0] * nz
    for j in range(nz):
        Z[j] = z0 + (z1 - z0) * j / (nz - 1); hw = hwf(Z[j])
        for i in range(nx):
            X[j][i] = -hw + 2 * hw * i / (nx - 1); dxs, dzs = 2 * hw / (nx - 1), (z1 - z0) / (nz - 1)                        # the forward-most face point within a cell around the vertex: the plate can then never sink into a bulge (the nose) between its coarse vertices
            ys_ = [face_y(X[j][i] + a * dxs * .7, Z[j] + b * dzs * .7) for a in (-1, -.5, 0, .5, 1) for b in (-1, 0, 1)]; ys_ = [y for y in ys_ if y is not None]; Y[j][i] = min(ys_) if ys_ else None
    med = float(np.median([y for r in Y for y in r if y is not None])); Y = [[med if y is None else y for y in r] for r in Y]
    for _ in range(6):
        Y2 = [r[:] for r in Y]
        for j in range(nz):
            for i in range(nx): nb = [Y[jj][ii] for jj in range(max(0, j - 1), min(nz, j + 2)) for ii in range(max(0, i - 1), min(nx, i + 2))]; Y2[j][i] = min(Y[j][i], .5 * Y[j][i] + .5 * sum(nb) / len(nb))
        Y = Y2
    dep = .0100; out_ = [[A(X[j][i], Y[j][i] + relief(X[j][i], Z[j]), Z[j]) for i in range(nx)] for j in range(nz)]; in_ = [[A(X[j][i] * .96, Y[j][i] + dep, Z[j]) for i in range(nx)] for j in range(nz)]
    V = [v for r in out_ for v in r] + [v for r in in_ for v in r]; n0 = nx * nz; T = []; idx = lambda j, i: j * nx + i
    for j in range(nz - 1):
        for i in range(nx - 1):
            a, b, c_, d = idx(j, i), idx(j, i + 1), idx(j + 1, i + 1), idx(j + 1, i); T += [(a, b, c_), (a, c_, d)]; T += [(n0 + a, n0 + c_, n0 + b), (n0 + a, n0 + d, n0 + c_)]
    loop = [(0, i) for i in range(nx)] + [(j, nx - 1) for j in range(1, nz)] + [(nz - 1, i) for i in range(nx - 2, -1, -1)] + [(j, 0) for j in range(nz - 2, 0, -1)]            # the boundary, once round
    for k in range(len(loop)):
        a, b = idx(*loop[k]), idx(*loop[(k + 1) % len(loop)]); T += [(a, n0 + a, n0 + b), (a, n0 + b, b)]
    cl = 0; zs_ = np.array(Z)                                                                                                                                                # hair (or anything else of the sculpt) forward of the plate's base surface goes back behind it: the grin and fangs stay clear from every angle
    for v in body.data.vertices:
        co = v.co
        if abs(co.x) > .082 or co.z < z0 - .075 or co.z > z1 + .004: continue
        j = int(np.argmin(np.abs(zs_ - co.z))); xr = np.array([X[j][i] for i in range(nx)]); i = int(np.argmin(np.abs(xr - float(np.clip(co.x, xr[0], xr[-1])))))
        lim = Y[j][i] + (.0020 if co.z >= z0 - .012 else .0060)                                                                                           # below the plate (jaw, chin, throat) the sculpt's hair mass goes back behind the chin's depth too
        if co.y < lim: v.co.y = lim; cl += 1
    body.data.update(); log('white_king mask: hair / face vertices pushed behind the plate:', cl)
    U = [((v[0] + XW) / (2 * XW), (v[2] - z0) / (z1 - z0)) for v in V]; P.add(V, T, 0, 'head')
    S = 512 if full else 256; img = bpy.data.images.new('l5_king_plate_' + q, S, S, alpha=False); img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(np.concatenate([king_plate_tex(S, zc, z0, z1, XW).astype(np.float32), np.ones((S, S, 1), np.float32)], 2).ravel()); img.update()
    mat = bpy.data.materials.new('mask_plate_' + q); mat.use_nodes = True; nt = mat.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = img; nt.links.new(tx.outputs['Color'], bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = .26; bs.inputs['Metallic'].default_value = 0.0; mat.use_backface_culling = False
    o = parts_object(P, 'king_mask_' + q, [mat], ao, uv=U, smooth_mats=(0,)); log('white_king mask plate', q, len(T), 'triangles, watertight rim of', len(loop), 'edges'); return o


# ------------------------------------------------------------------------------------------------ hard-surface face masks: the Vampire's half-mask + rigid shades, the Violinist's full filigree mask + green flame eyes
# The sculpt's own faces are lumpy (a generator artefact), so the lower face (Vampire) / the whole face (Violinist) is covered by a clean shell instead: sampled from the sculpt's front surface (the forward-most of five rays per sample, then blurred), 4.5 mm proud of
# whatever is forward-most, with designed relief on top; flat shaded, bound 100 % to `head`. MASK_ON = False restores the old painted faces / decals.
MASK_ON = True; FACE_XS = {}


def _blur_nan(G, passes=2):
    G = G.copy()
    for _ in range(passes):
        Pd = np.pad(G, 1, mode='edge'); acc = np.zeros_like(G); cnt = np.zeros_like(G)
        for dj in (0, 1, 2):
            for di in (0, 1, 2):
                S = Pd[dj:dj + G.shape[0], di:di + G.shape[1]]; ok = ~np.isnan(S); acc += np.where(ok, S, 0.0); cnt += ok
        G = np.where(cnt > 0, acc / np.maximum(cnt, 1), np.nan)
    return G


def face_shell(body, z0, z1, hw, nx, nz, relief, thick=.0045):
    """a grid shell over the front of the face: rows z1 (top) -> z0 (bottom), half width hw(z), `relief(x, z)` extra metres proud. Returns X, Z, Y (nz x nx) and valid, plus surf(x, z) -> y (the shell's own height at a point)"""
    X = np.zeros((nz, nx)); Z = np.zeros((nz, nx)); R = np.full((nz, nx), np.nan)
    for j in range(nz):
        z = z1 + (z0 - z1) * j / (nz - 1); h = hw(z); cell = 2 * h / (nx - 1)
        for i in range(nx):
            x = -h + 2 * h * i / (nx - 1); X[j, i] = x; Z[j, i] = z; best = None
            for dx, dz in ((0, 0), (cell, 0), (-cell, 0), (0, cell), (0, -cell)):
                loc, _ = ray(body, (x + dx * .5, -.7, z + dz * .5), (0, 1, 0), 1.4)
                if loc is not None and (best is None or loc[1] < best): best = float(loc[1])
            if best is not None: R[j, i] = best
    S = _blur_nan(R, 2); Y = np.where(np.isnan(R), np.nan, np.minimum(S, R)); valid = ~np.isnan(Y)
    for j in range(nz):
        for i in range(nx):
            if valid[j, i]: Y[j, i] = Y[j, i] - thick - relief(X[j, i], Z[j, i])
    def surf(x, z):
        j = int(np.argmin(np.abs(Z[:, 0] - z))); row = Y[j]; ok = ~np.isnan(row)
        return float(np.interp(x, X[j][ok], row[ok])) if ok.sum() > 1 else float(np.nanmedian(Y))
    return X, Z, Y, valid, surf


def shell_tris(P, X, Z, Y, valid, mat_of, bone='head', hole=None):
    nz, nx = X.shape
    for j in range(nz - 1):
        for i in range(nx - 1):
            c = [(j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i)]
            if not all(valid[a, b] for a, b in c): continue
            if hole is not None and hole((X[j, i] + X[j + 1, i + 1]) / 2, (Z[j, i] + Z[j + 1, i + 1]) / 2): continue
            P.add([(X[a, b], Y[a, b], Z[a, b]) for a, b in c], [(0, 1, 2), (0, 2, 3)], mat_of(j, i, nz, nx), bone)


def shell_closed(P, X, Z, Y, valid, mat_of, dep=.0090, bone='head'):
    """a WATERTIGHT plate from a face_shell grid: one shared vertex per grid node on the outer surface, an inner copy `dep` behind it (tucked in 4 % so the rim hides inside the head), the outer and inner quads, and a rim joining the two along every boundary edge.
    Shared vertices, so it shades smooth. The rim and the inner surface use the material of the last outer cell. Returns the triangle count."""
    nz, nx = X.shape; vid = {}; V = []
    for j in range(nz):
        for i in range(nx):
            if valid[j, i]: vid[(j, i)] = len(V); V.append(np.array((X[j, i], Y[j, i], Z[j, i])))
    n0 = len(V); V += [np.array((v[0] * .96, v[1] + dep, v[2])) for v in V[:n0]]; T = []; M = []; ec = {}
    for j in range(nz - 1):
        for i in range(nx - 1):
            ks = [(j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i)]
            if not all(k in vid for k in ks): continue
            a, b, c, d = (vid[k] for k in ks); m = mat_of(j, i, nz, nx); T += [(a, b, c), (a, c, d), (n0 + a, n0 + c, n0 + b), (n0 + a, n0 + d, n0 + c)]; M += [m] * 4
            for e in ((a, b), (b, c), (c, d), (d, a)): k = (min(e), max(e)); ec[k] = ec.get(k, 0) + 1; ec.setdefault(('o', k), e)
    for k, cnt in list(ec.items()):
        if isinstance(k[0], str) or cnt != 1: continue
        a, b = ec[('o', k)]; T += [(a, n0 + a, n0 + b), (a, n0 + b, b)]; M += [M[-1] if M else 0] * 2
    b0 = len(P.V); P.V += [tuple(v) for v in V]; P.G += [bone] * len(V); P.T += [(a + b0, b + b0, c + b0) for a, b, c in T]; P.M += M; return len(T)


def tri_fill(img, p0, p1, p2, col, a=1.0):
    """fill a triangle (pixel coordinates) into an (S, S, 3) image with a one-pixel soft edge"""
    H, W, _ = img.shape; xs = [p0[0], p1[0], p2[0]]; ys = [p0[1], p1[1], p2[1]]; x0 = int(max(min(xs) - 2, 0)); x1 = int(min(max(xs) + 2, W - 1)); y0 = int(max(min(ys) - 2, 0)); y1 = int(min(max(ys) + 2, H - 1))
    if x1 < x0 or y1 < y0: return
    yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1].astype(float); P_ = [np.array(p, float) for p in (p0, p1, p2)]; cov = np.ones(xx.shape)
    area = (P_[1][0] - P_[0][0]) * (P_[2][1] - P_[0][1]) - (P_[2][0] - P_[0][0]) * (P_[1][1] - P_[0][1]); sg = 1.0 if area > 0 else -1.0
    for k in range(3):
        A_, B_ = P_[k], P_[(k + 1) % 3]; e = ((B_[0] - A_[0]) * (yy - A_[1]) - (B_[1] - A_[1]) * (xx - A_[0])) * sg / (np.hypot(B_[0] - A_[0], B_[1] - A_[1]) + 1e-9); cov = np.minimum(cov, np.clip(e + .5, 0, 1))
    cv = (cov * a)[..., None]; img[y0:y1 + 1, x0:x1 + 1] = img[y0:y1 + 1, x0:x1 + 1] * (1 - cv) + np.asarray(col, float) * cv


def recess_face(body, zlo, zhi, xm, depth, passes=8):
    """smooth the raw sculpt's face between zlo and zhi (|x| < xm, front-facing vertices only: relax over the surface) and push it `depth` back into the head, so a mask shell built on it stands clear of every lump and no nose / lip geometry can poke through"""
    me = body.data; n = len(me.vertices); co = np.array([v.co[:] for v in me.vertices]); nrm = np.array([v.normal[:] for v in me.vertices]); nb = [[] for _ in range(n)]
    for e in me.edges: a, b = e.vertices; nb[a].append(b); nb[b].append(a)
    yf = ray(body, (0, -.7, (zlo + zhi) / 2), (0, 1, 0), 1.4)[0]; yfront = float(yf[1]) if yf is not None else -.14
    w = smooth_step((xm - np.abs(co[:, 0])) / .014) * smooth_step((co[:, 2] - zlo) / .012) * smooth_step((zhi - co[:, 2]) / .012) * (co[:, 1] < yfront + .06) * (nrm[:, 1] < -.10)
    sel = np.nonzero(w > .02)[0]
    for _ in range(passes):
        new = co.copy()
        for i in sel:
            if nb[i]: new[i] = co[i] * (1 - .5 * w[i]) + co[nb[i]].mean(0) * (.5 * w[i])
        co = new
    co[sel, 1] += depth * w[sel]
    for i in sel: me.vertices[i].co = co[i]
    me.update(); log('face recessed:', len(sel), 'vertices, depth', depth); return len(sel)


def tooth(P, x, ys, ztop, ztip, w, mat, d=.0030):
    """a 3-sided pyramid: base on the lip line (z = ztop), point at ztip, standing `d` proud of the surface at ys"""
    V = [np.array((x - w / 2, ys, ztop)), np.array((x + w / 2, ys, ztop)), np.array((x, ys - d * .6, ztop)), np.array((x, ys - d, ztip))]
    P.add(V, [(0, 1, 3), (1, 2, 3), (2, 0, 3)], mat, 'head')


def ribbon_xz(P, pts, w, mat, bone='head'):
    """a flat ribbon through (x, y, z) points, `w` wide in the XZ plane, perpendicular to the path"""
    V = []
    for i, p in enumerate(pts):
        a, b = pts[max(i - 1, 0)], pts[min(i + 1, len(pts) - 1)]; d = np.array((b[0] - a[0], 0, b[2] - a[2]), float); d = d / (np.linalg.norm(d) + 1e-9); pr = np.array((-d[2], 0, d[0]))
        V += [np.array(p, float) - pr * w / 2, np.array(p, float) + pr * w / 2]
    T = []
    for i in range(len(pts) - 1): a = 2 * i; T += [(a, a + 1, a + 3), (a, a + 3, a + 2)]
    P.add(V, T, mat, bone)


def head_lock(body, zc):
    """the sculpt's face carries only ~44 % head weight (the rest leaks to the neck / chest), so when the head turns it slides under a mask that is rigid on `head`. Every vertex inside the head ellipsoid (hair, face, ears) goes to head = 1.0 (nothing else);
    a 30 % wider shell blends back to the old weights, so the neck and the collar still bend."""
    yf = ray(body, (0, -.7, zc), (0, 1, 0), 1.4)[0]; yb = ray(body, (0, .7, zc), (0, -1, 0), 1.4)[0]; yc = (float(yf[1]) + float(yb[1])) / 2 if yf is not None and yb is not None else -.04
    hg = body.vertex_groups['head']; names = {g.index: g.name for g in body.vertex_groups}; n1 = n2 = 0
    for v in body.data.vertices:
        co = v.co; r = math.sqrt((co.x / .115) ** 2 + ((co.y - yc) / .135) ** 2 + ((co.z - (zc - .02)) / .165) ** 2)
        if r >= 1.3: continue
        k = 1.0 if r <= 1.0 else float(smooth_step((1.3 - r) / .3)); cur = {names[g.group]: g.weight for g in v.groups}
        for nm, w in cur.items():
            if nm != 'head': body.vertex_groups[nm].add([v.index], w * (1 - k), 'REPLACE') if w * (1 - k) > 1e-4 else body.vertex_groups[nm].remove([v.index])
        hg.add([v.index], cur.get('head', 0.0) * (1 - k) + k, 'REPLACE'); n1 += r <= 1.0; n2 += 1
    log('head lock', n1, 'vertices fully on head,', n2 - n1, 'blended')


# ---- painted mask textures: the fine detail (relief shading, edge highlights, vents, filigree) is painted into a small texture on the shell's own planar UVs instead of being modelled ----
def _srgb(h): return np.array([int(h[i:i + 2], 16) / 255.0 for i in (1, 3, 5)])


def _up(A, S):
    h, w = A.shape; xs = np.linspace(0, w - 1, S); ys = np.linspace(0, h - 1, S); i0 = np.clip(np.floor(xs).astype(int), 0, w - 2); j0 = np.clip(np.floor(ys).astype(int), 0, h - 2); fx = (xs - i0)[None, :]; fy = (ys - j0)[:, None]
    return (A[j0][:, i0] * (1 - fx) + A[j0][:, i0 + 1] * fx) * (1 - fy) + (A[j0 + 1][:, i0] * (1 - fx) + A[j0 + 1][:, i0 + 1] * fx) * fy


def _box(A, n):
    for _ in range(n):
        A = (A + np.roll(A, 1, 0) + np.roll(A, -1, 0) + np.roll(A, 1, 1) + np.roll(A, -1, 1)) / 5.0
    return A


def _stroke(img, pts, w, col, a=1.0):
    H, W, _ = img.shape; pts = np.asarray(pts, float); col = np.asarray(col, float)
    for p0, p1 in zip(pts[:-1], pts[1:]):
        x0 = int(max(min(p0[0], p1[0]) - w - 2, 0)); x1 = int(min(max(p0[0], p1[0]) + w + 2, W - 1)); y0 = int(max(min(p0[1], p1[1]) - w - 2, 0)); y1 = int(min(max(p0[1], p1[1]) + w + 2, H - 1))
        if x1 < x0 or y1 < y0: continue
        yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1]; d = p1 - p0; L2 = float(d @ d) + 1e-9; t = np.clip(((xx - p0[0]) * d[0] + (yy - p0[1]) * d[1]) / L2, 0, 1)
        dist = np.hypot(xx - (p0[0] + t * d[0]), yy - (p0[1] + t * d[1])); cov = (np.clip(w / 2 + .5 - dist, 0, 1) * a)[..., None]; img[y0:y1 + 1, x0:x1 + 1] = img[y0:y1 + 1, x0:x1 + 1] * (1 - cov) + col * cov


def _spiral(cx, cz, r0, T, dirn, ph, n):
    return [(cx + r0 * (1 - .84 * k / (n - 1)) * math.cos(dirn * T * k / (n - 1) + ph), cz + r0 * (1 - .84 * k / (n - 1)) * math.sin(dirn * T * k / (n - 1) + ph)) for k in range(n)]


def _relief_maps(relief, ext, S):
    x0, x1, z0, z1 = ext; G = 128; R = np.zeros((G, G))
    for j in range(G):
        for i in range(G): R[j, i] = relief(x0 + (x1 - x0) * i / (G - 1), z0 + (z1 - z0) * j / (G - 1))
    R = _up(R, S); hz, hx = np.gradient(R, (z1 - z0) / (S - 1), (x1 - x0) / (S - 1)); return R, hx, hz


def _light(hx, hz, gain=1.0):
    n = np.sqrt(hx * hx + hz * hz + 1.0); l = np.array([-.40, .60, .70]); l /= np.linalg.norm(l); return ((-hx * l[0] - hz * l[1] + l[2]) / n - l[2] / 1.0) * gain


def paint_vampire_mask(S, relief, hw, zc, ext):
    """the Vampire's half-mask texture (planar UVs): obsidian lacquer (#15171c) with relief shading and gunmetal edge catches, a crimson (#7c141d) outline and jaw-line motif, breathing vents, nostril slits and a PAINTED snarl: a black grin with bone-white fangs outlined in crimson.
    Nothing of the mouth is modelled, so the plate stays one clean solid."""
    x0, x1, z0, z1 = ext; A = np.tile(_srgb('#15171c'), (S, S, 1)); gun = _srgb('#7b828e'); crim = _srgb('#7c141d'); bone = _srgb('#f1ece2'); R, hx, hz = _relief_maps(relief, ext, S)
    lit = np.clip(_light(hx, hz, 1.0) * 2.6, -1, 1); xs = np.linspace(x0, x1, S)[None, :]; zs = np.linspace(z0, z1, S)[:, None]
    A = A + np.clip(lit, 0, 1)[..., None] ** 1.4 * .60 * (gun - A) + np.clip(-lit, 0, 1)[..., None] * .55 * (0 - A)                            # facets that face the light catch a gunmetal edge, the ones that face away fall to black
    crest = np.clip((R - .55 * R.max()) / (.45 * R.max() + 1e-9), 0, 1)[..., None]; A = A + crest * .28 * (gun - A)                              # the nasal ridge's crest
    bridge = np.exp(-((np.abs(xs) - .0125) / .0055) ** 2) * np.clip((zs - (zc - .062)) / .01, 0, 1) * np.clip(((zc - .030) - zs) / .01, 0, 1); A = A * (1 - .45 * bridge)[..., None]
    hwm = np.vectorize(hw)(zs[:, 0])[:, None]; inside = hwm - np.abs(xs); edge = np.clip(1 - inside / .0042, 0, 1) * (inside > -.001); top = np.clip(1 - (zc - .030 - zs) / .0036, 0, 1) * (zs < zc - .030 + .0005)
    band = np.clip(np.maximum(edge, top), 0, 1)[..., None]; A = A * (1 - band * .9) + crim * band * .9 * (.85 + .45 * np.clip(lit, 0, 1)[..., None])                 # the crimson trim along the outline
    px = lambda x, z: ((x - x0) / (x1 - x0) * (S - 1), (z - z0) / (z1 - z0) * (S - 1)); wpx = lambda m: max(m / (x1 - x0) * (S - 1), 1.5); zm = zc - .072
    for sd in (-1, 1):
        for k in range(3):                                                                                                                       # breathing vents: dark slots with a gunmetal lower lip
            vx, vz = sd * .047, zc - .042 - .0080 * k
            _stroke(A, [px(vx - .010, vz), px(vx + .010, vz)], wpx(.0034), (.012, .012, .02)); _stroke(A, [px(vx - .009, vz - .0020), px(vx + .009, vz - .0020)], wpx(.0010), gun * .85)
        nx_, nz_ = sd * .0065, zc - .0585; _stroke(A, [px(nx_ - .0030, nz_), px(nx_ + .0030, nz_)], wpx(.0034), (.01, .01, .015))               # nostril slits
        _stroke(A, [px(sd * .0385, zm + .0055), px(sd * .0470, zm - .0085), px(sd * .0420, zm - .0300), px(sd * .0270, zm - .0470), px(sd * .0090, zm - .0520)], wpx(.0017), crim)    # the jaw line: from the mouth corner, round the cheek plate to the chin
        _stroke(A, [px(sd * .0300, zc - .0640), px(sd * .0420, zc - .0560), px(sd * .0540, zc - .0600)], wpx(.0013), crim * 1.1)                                                  # a cheek-plate accent
    chin = [(0, zm - .046), (.0085, zm - .0345), (0, zm - .0230), (-.0085, zm - .0345), (0, zm - .046)]; _stroke(A, [px(*p) for p in chin], wpx(.0015), crim)               # a diamond on the chin
    half = .036; zmc = lambda x: zm + .0045 * (x / half) ** 2; hh = lambda x: .0095 * math.sqrt(max(0.0, 1 - (x / half) ** 2)) + .0012
    for xv in np.linspace(-half, half, 60):                                                                                                       # the snarl: a wide black grin whose corners curve up
        _stroke(A, [px(xv, zmc(xv) - hh(xv)), px(xv, zmc(xv) + hh(xv))], wpx(2 * half / 58 + .0004), (.006, .006, .008))
    xk = [-.0305 + .0087 * k for k in range(8)]
    for x in xk:                                                                                                                                 # small upper and lower teeth
        if abs(abs(x) - .0175) > .0045: tri_fill(A, px(x - .0031, zmc(x) + .0070), px(x + .0031, zmc(x) + .0070), px(x, zmc(x) - .0035), bone * .96)
    for x in [-.0250 + .0100 * k for k in range(6)]:
        if abs(abs(x) - .0110) > .003: tri_fill(A, px(x - .0029, zmc(x) - .0070), px(x + .0029, zmc(x) - .0070), px(x, zmc(x) + .0018), bone * .9)
    for sd in (-1, 1):                                                                                                                           # long upper fangs and short lower ones, outlined in crimson
        xf = sd * .0175; tri_fill(A, px(xf - .0046, zmc(xf) + .0080), px(xf + .0046, zmc(xf) + .0080), px(xf, zm - .0225), crim); tri_fill(A, px(xf - .0036, zmc(xf) + .0080), px(xf + .0036, zmc(xf) + .0080), px(xf, zm - .0200), bone)
        xl = sd * .0110; tri_fill(A, px(xl - .0040, zmc(xl) - .0080), px(xl + .0040, zmc(xl) - .0080), px(xl, zm + .0105), crim); tri_fill(A, px(xl - .0030, zmc(xl) - .0080), px(xl + .0030, zmc(xl) - .0080), px(xl, zm + .0085), bone)
    return np.clip(A, 0, 1)


def paint_violinist_mask(S, relief, hw, zc, xs_e, ext):
    """the Violinist's full mask texture (planar UVs): antique ivory-silver (#d8d2c5) with soft contour shading and BOLD dark pewter (#36332e) filigree: big cheek and temple spirals, brow and forehead scrollwork, nose-flank S-curves, jaw vines, a dotted border, almond eye surrounds with wings."""
    x0, x1, z0, z1 = ext; ivory = _srgb('#d8d2c5'); pew = _srgb('#36332e'); A = np.tile(ivory, (S, S, 1)); R, hx, hz = _relief_maps(relief, ext, S)
    lit = _light(hx, hz, 1.0) * 3.0; A = A * (1 + .18 * np.clip(lit, -1, 1))[..., None]                                                           # a quiet contour so the filigree is the contrast
    ao = np.clip((_box(R.copy(), 14) - R) / .005, -1, 1); A = A * (1 - .10 * np.clip(ao, 0, 1))[..., None]
    xs = np.linspace(x0, x1, S)[None, :]; zs = np.linspace(z0, z1, S)[:, None]; g = lambda v: np.exp(-v * v)
    lips = g((zs - (zc - .079)) / .0070) * g(xs / .024); A = A * (1 - lips)[..., None] + _srgb('#b6a595') * lips[..., None]
    px = lambda x, z: ((x - x0) / (x1 - x0) * (S - 1), (z - z0) / (z1 - z0) * (S - 1)); wpx = lambda m: max(m / (x1 - x0) * (S - 1), 2.0); P_ = lambda pts: [px(x, z) for x, z in pts]
    wb, wm, wn = wpx(.0034), wpx(.0026), wpx(.0017)
    def arc(xa, za, xb, zb, bulge, n=10): return [(xa + (xb - xa) * t, za + (zb - za) * t + bulge * math.sin(math.pi * t)) for t in np.linspace(0, 1, n)]
    for sd in (-1, 1):
        _stroke(A, P_(_spiral(sd * .047, zc - .052, .022, 7.0, sd, .4, 26)), wb, pew)                                                              # the big cheek spiral
        _stroke(A, P_(arc(sd * .061, zc - .030, sd * .043, zc - .106, sd * .007, 14)), wm, pew); _stroke(A, P_(arc(sd * .056, zc - .046, sd * .040, zc - .098, sd * .005, 14)), wn, pew)    # twin vines from it to the jaw
        _stroke(A, P_(_spiral(sd * .036, zc - .092, .010, 5.6, -sd, 1.2, 16)), wm, pew)                                                           # a jaw curl
        _stroke(A, P_(_spiral(sd * .053, zc + .033, .014, 6.4, -sd, 1.0, 20)), wb, pew); _stroke(A, P_(arc(sd * .040, zc + .038, sd * .063, zc + .048, sd * .005, 10)), wm, pew)             # temple spiral + tendril
        _stroke(A, P_(arc(sd * .012, zc + .033, sd * .058, zc + .027, sd * .006, 14)), wb, pew); _stroke(A, P_(arc(sd * .014, zc + .042, sd * .054, zc + .038, sd * .005, 14)), wm, pew)       # the double brow line
        _stroke(A, P_(_spiral(sd * .024, zc + .047, .010, 5.6, sd, 2.0, 16)), wm, pew); _stroke(A, P_(arc(sd * .004, zc + .050, sd * .040, zc + .046, sd * .004, 10)), wn, pew)             # forehead scrolls
        _stroke(A, P_(_spiral(sd * .016, zc - .110, .0100, 5.4, -sd, .5, 14)), wm, pew)                                                           # chin scrolls
        _stroke(A, P_([(sd * .0190, zc - .028), (sd * .0260, zc - .044), (sd * .0150, zc - .060), (sd * .0230, zc - .072)]), wm, pew)               # S-curves down the nose flanks
        up_ = [(sd * xs_e + .0225 * u, zc + .30 * .0225 * u * sd + .0118 * (1 - u * u)) for u in np.linspace(-1, 1, 14)]; lo_ = [(sd * xs_e + .0225 * u, zc + .30 * .0225 * u * sd - .0088 * (1 - u * u)) for u in np.linspace(1, -1, 14)]
        _stroke(A, P_(up_ + lo_ + up_[:1]), wm, pew); _stroke(A, P_([(sd * (xs_e + .0225), zc + .30 * .0225), (sd * (xs_e + .036), zc + .30 * .036 + .009), (sd * (xs_e + .050), zc + .30 * .050 + .004)]), wn, pew)   # the eye surround with an outer wing
        _stroke(A, P_([(sd * .0070, zc - .0545), (sd * .0045, zc - .0585)]), wm, pew)                                                              # nostril
        for zz in np.linspace(zc - .105, zc + .040, 13):                                                                                         # a dotted border just inside the mask's edge
            _stroke(A, P_([(sd * (hw(zz) - .0042), zz), (sd * (hw(zz) - .0042), zz + .0004)]), wpx(.0023), pew)
    _stroke(A, P_(arc(-.0225, zc - .0815, .0225, zc - .0815, -.0016, 14)), wm * 1.2, pew)                                                         # the closed-lip line
    _stroke(A, P_([(0, zc + .058), (0, zc + .044), (-.005, zc + .036), (0, zc + .026), (.005, zc + .036), (0, zc + .044)]), wm, pew)                # a fleur-de-lis on the brow's centre
    for k in range(-3, 4): _stroke(A, P_([(k * .0085, zc + .0505), (k * .0085, zc + .051)]), wpx(.0030), pew)                                       # a row of studs along the forehead's top edge
    return np.clip(A, 0, 1)


def tex_material(name, A, rough=.45, metal=0.0):
    S = A.shape[0]; img = bpy.data.images.new(name + '_tex', S, S, alpha=False); img.colorspace_settings.name = 'sRGB'; img.pixels.foreach_set(np.concatenate([A.astype(np.float32), np.ones((S, S, 1), np.float32)], 2).ravel()); img.update()
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = img; nt.links.new(tx.outputs['Color'], bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = rough; bs.inputs['Metallic'].default_value = metal; m.use_backface_culling = False; return m


def find_eye_sockets(body, zc0, xs0, drawn):
    """the sculpt's own eye sockets: the front-surface depth over the upper face minus its blurred self (a recess = positive); per side the strongest recess near the expected spot. Returns (z, half spacing, found); falls back to the given values when a side is not plausible"""
    xs_ = np.arange(-.066, .0661, .003); zs_ = np.arange(zc0 - .040, zc0 + .0501, .003); D = np.full((len(zs_), len(xs_)), np.nan)
    for j, z in enumerate(zs_):
        for i, x in enumerate(xs_):
            loc, _ = ray(body, (x, -.7, z), (0, 1, 0), 1.4)
            if loc is not None: D[j, i] = float(loc[1])
    if np.isnan(D).mean() > .25: return drawn[0], float(np.clip(drawn[1], .030, .045)), False
    D = np.where(np.isnan(D), np.nanmedian(D), D); Rr = _box(D - _box(D.copy(), 9), 2); found = []
    for sd in (-1, 1):
        sel = (np.abs(xs_ * sd - .036)[None, :] < .016) & (np.abs(zs_ - zc0)[:, None] < .022); M = np.where(sel, Rr, -9); j, i = np.unravel_index(int(np.argmax(M)), M.shape); found.append((float(zs_[j]), abs(float(xs_[i])), float(M[j, i])))
    log('eye sockets (depth residual): left z %.3f x %.3f (%.4f), right z %.3f x %.3f (%.4f); fallback z %.3f x %.3f' % (found[0][0], found[0][1], found[0][2], found[1][0], found[1][1], found[1][2], zc0, xs0))
    zf = (found[0][0] + found[1][0]) / 2; xf = float(np.clip(drawn[1], .030, .045)); zd = drawn[0]
    dep_ok = abs(found[0][0] - found[1][0]) < .025 and abs(zf - zc0) < .02 and max(found[0][2], found[1][2]) > 4e-4
    z = .5 * (zf + zd) if dep_ok else zd; log('eye line: depth residual says z %.3f (%s), the drawing mapped onto the sculpt says z %.3f, half spacing %.3f -> using z %.3f (rig fallback was %.3f)' % (zf, 'weak, sides differ %.1f cm' % (100 * abs(found[0][0] - found[1][0])) if dep_ok else 'rejected', zd, xf, z, zc0))
    return z, xf, True


def drawn_eyes(body, who):
    """where the drawing's own eyes land on THIS sculpt: the bake's two-landmark alignment (the drawn eye line and eye spacing, in sheet pixels) mapped through the body's height -> (z, half spacing)"""
    L = next(l for l in TEX[who]['layers'] if l.get('lm')); lm = L['lm']; co0 = np.array([v.co[:] for v in body.data.vertices]); lo, hi = co0.min(0), co0.max(0); y0_, y1_ = L['y0'], L['y1']
    sc = (hi[2] - lo[2]) / (y1_ - y0_); lmx, lmy, lsep = lm['px']; pm = y0_ + (1 - (lm['z'] - lo[2]) / (hi[2] - lo[2])) * (y1_ - y0_); return lm['z'] - (lmy - pm) * sc, lsep * sc / 2


def smooth_forehead(body, zc):
    """Laplacian-relax the exposed upper forehead / brow above the shades (the sculpt's lumps), a few iterations, front-facing vertices only"""
    me = body.data; n = len(me.vertices); co = np.array([v.co[:] for v in me.vertices]); nb = [[] for _ in range(n)]
    for e in me.edges: a, b = e.vertices; nb[a].append(b); nb[b].append(a)
    yf = ray(body, (0, -.7, zc + .03), (0, 1, 0), 1.4)[0]; yfront = float(yf[1]) if yf is not None else -.14
    sel = [i for i in range(n) if abs(co[i, 0]) < .070 and zc + .018 < co[i, 2] < zc + .056 and co[i, 1] < yfront + .035]
    for _ in range(8):
        new = co.copy()
        for i in sel:
            if nb[i]: new[i] = co[i] * .5 + co[nb[i]].mean(0) * .5
        co = new
    for i in sel: me.vertices[i].co = co[i]
    me.update(); log('forehead smoothed:', len(sel), 'vertices'); return len(sel)


def hair_zone_texels(P, N, out, hz):
    """the Vampire's white hair blows out under the moon: repaint every hair-coloured texel above the face as a darker silver-grey, keeping the strands' own brightness variation"""
    z = P[:, 2]; ztop = float(z.max()); lum = out.mean(1); sat = out.max(1) - out.min(1)
    hz_ = P[z > ztop - .24]; fy = float(hz_[:, 1].min()) if len(hz_) else 0.0
    hair = (z > ztop - .30) & (lum > hz['lum']) & (sat < .22); face = (P[:, 1] < fy + .05) & (np.abs(P[:, 0]) < .075) & (z < ztop - .085) & (z > ztop - .24)
    k = smooth_step((lum - hz['lum']) / .08) * hair * ~face * smooth_step((z - (ztop - .30)) / .03)
    col = np.array(hz['col'])[None, :] * np.clip(.62 + 1.1 * (lum[:, None] - .6), .40, 1.12)
    log('hair repaint: %d of %d texels' % (int((k > .5).sum()), len(k)))
    return out * (1 - hz['mix'] * k)[:, None] + col * (hz['mix'] * k)[:, None]


def skin_zone_texels(P, N, out, sz):
    z0, z1 = sz['z']; zone = smooth_step((P[:, 2] - z0) / .008) * smooth_step((z1 - P[:, 2]) / .008) * smooth_step((sz['xm'] - np.abs(P[:, 0])) / .012) * smooth_step((-N[:, 1] - .15) / .25)
    lum = np.clip(out.mean(1, keepdims=True), .3, .9); col = np.array(sz['col'])[None, :] * (.94 + .12 * (lum - .3))                                   # an even pale skin tone with a whisper of the old shading
    return out * (1 - sz['mix'] * zone)[:, None] + col * (sz['mix'] * zone)[:, None]


def uv_planar(P, ext):
    x0, x1, z0, z1 = ext; return [((v[0] - x0) / (x1 - x0), (v[2] - z0) / (z1 - z0)) for v in P.V]


def make_vampire_mask(body, ao, zc, q):
    """the Vampire's lacquered gothic half-mask as ONE solid watertight plate on `head` (weight 1.0): a contoured outer surface over the nose bridge, cheek plates and jaw (a raised nasal ridge, cheek plates, a chin), an inner surface behind it and a rim, built on the RECESSED face so it stands
    clear of every lump. No teeth, fangs or mouth are modelled: the obsidian #15171c base, crimson #7c141d trim and jaw-line motif, vents, nostrils and the snarl with bone-white fangs are all PAINTED into its planar-UV texture (512 px Full, 256 px Mobile; metallic .75, roughness .28).
    About 300 triangles on Full, 110 on Mobile."""
    full = q == 'full'; P = Parts(); nx, nz = (11, 7) if full else (6, 5); zt, zb = zc - .030, zc - .128; ss = lambda v: float(smooth_step(v))
    hw = lambda z: .060 * (1 - .66 * ss((zc - .080 - z) / .048))
    def relief(x, z):
        ridge = .0085 * math.exp(-(x / .0085) ** 2) * ss((z - (zc - .062)) / .010) * ss(((zc - .030) - z) / .010)
        cheek = .0045 * ss((abs(x) - .020) / .012) * ss((z - (zc - .095)) / .010) * ss(((zc - .040) - z) / .010)
        chin = .0040 * ss(((zc - .098) - z) / .012)
        return ridge + cheek + chin
    X, Z, Y, valid, surf = face_shell(body, zb, zt, hw, nx, nz, relief, thick=.0055)
    nt = shell_closed(P, X, Z, Y, valid, lambda j, i, nz_, nx_: 0, dep=.0100)
    ext = (-.066, .066, zb - .004, zt + .004); S = 512 if full else 256; m0 = tex_material('vm_mask', paint_vampire_mask(S, relief, hw, zc, ext), .28, .75)
    o = parts_object(P, 'vampire_mask_' + q, [m0], ao, uv=uv_planar(P, ext), smooth_mats=(0,)); log('vampire mask plate', q, nt, 'triangles'); return o


def make_vampire_shades(body, ao, zc, xs, q):
    """perfectly symmetrical rigid round shades: two flat annular rims (gunmetal, #4a4d55) with a glossy crimson-black lens each, a double nose bridge (single on Mobile), nose pads (Full) and straight temple arms that end inside the hair, plus two dark brow bars. ONE rigid mesh, every vertex
    on `head` (weight 1.0). On Mobile the bridge, arms and brows are single flat quads and the rims have no outer wall (about 58 triangles; Full about 236). The frame plane stands 5 mm in front of the forward-most brow / cheek point under the lenses. Materials vs_frame / vs_lens / vs_brow."""
    full = q == 'full'; P = Parts(); A = lambda *v: np.array(v, float); rl, rr = .0255, .0285; seg = 14 if full else 8
    pts = [(sx * xs + r * math.cos(a * math.pi / 4), zc + r * math.sin(a * math.pi / 4)) for sx in (-1, 1) for a in range(8) for r in (0.0, rr * .8)]
    ys = [float(l[1]) for l in (ray(body, (x, -.7, z), (0, 1, 0), 1.4)[0] for x, z in pts) if l is not None]; yp = min(ys) - .0050
    yb_ = ray(body, (0, .6, zc), (0, -1, 0), 1.2)[0]; yback = float(yb_[1]) if yb_ is not None else yp + .2; ye = .5 * (yp + .0050 + yback) + .005
    def annulus(cx, cz, r0, r1, y, depth, mat):
        V = [A(cx + r0 * math.cos(2 * math.pi * k / seg), y, cz + r0 * math.sin(2 * math.pi * k / seg)) for k in range(seg)] + [A(cx + r1 * math.cos(2 * math.pi * k / seg), y, cz + r1 * math.sin(2 * math.pi * k / seg)) for k in range(seg)]
        T = []
        for k in range(seg): j = (k + 1) % seg; T += [(k, seg + k, seg + j), (k, seg + j, j)]
        if depth > 0:
            V += [A(v[0], y + depth, v[2]) for v in V[seg:]]
            for k in range(seg): j = (k + 1) % seg; T += [(seg + k, 2 * seg + k, 2 * seg + j), (seg + k, 2 * seg + j, seg + j)]
        P.add(V, T, mat, 'head')
    def quad(c, ax, az, hx, hz, mat):
        c, ax, az = A(*c), A(*ax), A(*az); P.add([c - hx * ax - hz * az, c + hx * ax - hz * az, c + hx * ax + hz * az, c - hx * ax + hz * az], [(0, 1, 2), (0, 2, 3)], mat, 'head')
    for sd in (-1, 1):
        cx = sd * xs; annulus(cx, zc, rl, rr, yp, .0030 if full else 0.0, 0)
        V = [A(cx, yp + .0008, zc)] + [A(cx + rl * math.cos(2 * math.pi * k / seg), yp + .0008, zc + rl * math.sin(2 * math.pi * k / seg)) for k in range(seg)]; P.add(V, [(0, 1 + k, 1 + (k + 1) % seg) for k in range(seg)], 1, 'head')
        loc, _ = ray(body, (sd * .30, yp, zc), (-sd, 0, 0), .5); xe = abs(float(loc[0])) * .985 if loc is not None else .072                  # the temple arm: from the outer rim straight back into the hair at ear height
        p0 = A(sd * (xs + rr), yp + .0015, zc + .004); p1 = A(sd * xe, ye, zc + .006); d = p1 - p0; L = np.linalg.norm(d); d /= L; ay = np.cross((0, 0, 1), d); ay /= np.linalg.norm(ay); az = np.cross(d, ay)
        if full: P.box((p0 + p1) / 2, d, ay, az, L / 2, .0012, .0016, 0, 'head')
        else: quad((p0 + p1) / 2, d, (0, 0, 1), L / 2, .0016, 0)
        t = .30 * sd; loc, _ = ray(body, (sd * xs, -.7, zc + .0345), (0, 1, 0), 1.4); yb = (float(loc[1]) if loc is not None else yp + .006) - .0018
        if full: P.box(A(sd * xs, yb, zc + .0345), A(math.cos(t), 0, math.sin(t)), A(0, 1, 0), A(-math.sin(t), 0, math.cos(t)), .0165, .0013, .0016, 2, 'head')           # the brow bar
        else: quad((sd * xs, yb, zc + .0345), (math.cos(t), 0, math.sin(t)), (-math.sin(t), 0, math.cos(t)), .0165, .0016, 2)
        if full:
            yf, _n = ray(body, (sd * .009, -.7, zc - .002), (0, 1, 0), 1.4); yfv = float(yf[1]) if yf is not None else yp + .008                    # a nose pad from the frame back to the nose
            P.box(A(sd * .009, .5 * (yp + yfv), zc - .002), A(1, 0, 0), A(0, 1, 0), A(0, 0, 1), .0022, max(.5 * abs(yfv - yp), .001), .0042, 0, 'head')
    hb = xs - rr + .0008
    for zo in ((.012, .004) if full else (.008,)):
        if full: P.box(A(0, yp, zc + zo), A(1, 0, 0), A(0, 1, 0), A(0, 0, 1), hb, .0013, .0012, 0, 'head')                                      # the (double) bridge
        else: quad((0, yp, zc + zo), (1, 0, 0), (0, 0, 1), hb, .0013, 0)
    m0 = metal_mat('vs_frame', '#4a4d55', .30, .85); m1 = metal_mat('vs_lens', '#2b060a', .08, .90); m2 = flat_mat('vs_brow', '#1d1618', .8)
    nm = next(n for n in m1.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); nm.inputs['Emission Color'].default_value = (.20, .01, .02, 1); nm.inputs['Emission Strength'].default_value = .8                            # a faint crimson read in the game's toon light
    o = parts_object(P, 'vampire_shades_' + q, [m0, m1, m2], ao); log('vampire shades', q, len(P.T), 'triangles, frame plane y', round(yp, 4)); return o


def make_violinist_mask(body, ao, zc, xs, q):
    """the Violinist's full porcelain-silver masquerade mask (+ the green flame eyes + a velvet neck wrap), as three meshes bound to `head` / `neck`:
    violinist_mask_<q>: ivory-silver shell with a straight nose, a brow ridge, cheekbones, closed lips and a chin, and dark almond eye sockets; the filigree scrollwork (#3b3834), the brow and cheekbone shading, the eye surrounds and the lip line are PAINTED into its own texture
    (planar UVs, ivory #d6d0c4; 512 px Full, 256 px Mobile). `zc` and `xs` are the eye line and half spacing measured on the sculpt's eye sockets.
    violinist_flames_<q>: per eye an emerald almond (#00c853 wisp, #2aff7b core, emissive 3.5) with flame tongues up and out (l5_rigs.js flickers them). violinist_velvet_<q>: a dark ring under the chin."""
    full = q == 'full'; P = Parts(); F = Parts(); nx, nz = (15, 13) if full else (7, 7); zt, zb = zc + .052, zc - .122; ss = lambda v: float(smooth_step(v)); A = lambda *v: np.array(v, float); g = lambda v: math.exp(-v * v)
    hw = lambda z: .060 * (1 - .62 * ss((zc - .045 - z) / .075)) * (1 - .40 * ss((z - (zc + .022)) / .030))
    def relief(x, z):
        nose = .0150 * g(x / .0075) * ss((z - (zc - .048)) / .014) * ss(((zc + .012) - z) / .016) + .0070 * g(x / .010) * g((z - (zc - .050)) / .008)
        brow = .0070 * g((z - (zc + .020)) / .0075) * (.6 + .4 * ss(abs(x) / .02)); cheek = .0060 * g((abs(x) - .043) / .014) * g((z - (zc - .032)) / .016)
        sock = -.0035 * g((abs(x) - xs) / .022) * g((z - zc) / .014)
        lips = .0048 * g((z - (zc - .078)) / .0040) * g(x / .022) + .0055 * g((z - (zc - .090)) / .0050) * g(x / .018); chin = .0035 * g(x / .016) * g((z - (zc - .112)) / .012)
        return nose + brow + cheek + sock + lips + chin
    X, Z, Y, valid, surf = face_shell(body, zb, zt, hw, nx, nz, relief, thick=.0050)
    shell_closed(P, X, Z, Y, valid, lambda j, i, nz_, nx_: 0, dep=.0090)                                                                       # one solid, watertight, smooth-shaded plate
    def almond(cx, cz, a, b, s, n, tilt=.30):
        up = [(cx + a * u, cz + tilt * a * u * s + b * (1 - u * u)) for u in np.linspace(-1, 1, n)]; lo = [(cx + a * u, cz + tilt * a * u * s - .75 * b * (1 - u * u)) for u in np.linspace(-1, 1, n)][1:-1][::-1]
        return up + lo
    def fan(Pp, poly, y, mat, bone='head'):
        c = (sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly)); V = [A(c[0], y, c[1])] + [A(p[0], y, p[1]) for p in poly]; m = len(poly); Pp.add(V, [(0, 1 + k, 1 + (k + 1) % m) for k in range(m)], mat, bone)
    n = 6 if full else 4
    for sd in (-1, 1):
        cx = sd * xs; cy = surf(cx, zc)
        fan(P, almond(cx, zc, .0200, .0095, sd, n), cy - .0016, 1)                                                                                # the dark socket
        fan(F, almond(cx, zc, .0176, .0078, sd, n), cy - .0030, 1); fan(F, almond(cx, zc, .0118, .0046, sd, n), cy - .0036, 0)                    # the flame: a green almond with a brighter core
        for u, h in ((.35, .010), (.62, .013), (.85, .009)) if full else ((.45, .011), (.80, .009)):
            bx, bz = cx + sd * .0176 * u, zc + .30 * .0176 * u + .0078 * (1 - u * u); F.add([A(bx - .0035, cy - .0030, bz - .0008), A(bx + .0035, cy - .0030, bz - .0008), A(bx + sd * (.004 + .002 * u), cy - .0034, bz + h)], [(0, 1, 2)], 1, 'head')    # tongues up and out
    ext = (-.066, .066, zb - .004, zt + .004); S = 512 if full else 256; m0 = tex_material('im_mask', paint_violinist_mask(S, relief, hw, zc, xs, ext), .28, .35)
    m2 = flat_mat('im_socket', '#070709', .8); fc = flat_mat('im_flame_core', '#2aff7b', .4, '#2aff7b', 3.5); fw = flat_mat('im_flame_wisp', '#00c853', .4, '#00c853', 3.5)
    om = parts_object(P, 'violinist_mask_' + q, [m0, m2], ao, uv=uv_planar(P, ext), smooth_mats=(0,)); of = parts_object(F, 'violinist_flames_' + q, [fc, fw], ao)
    yb_ = ray(body, (0, .6, zc), (0, -1, 0), 1.2)[0]; yc = (surf(0, zc) + (float(yb_[1]) if yb_ is not None else surf(0, zc) + .2)) / 2 + .01                    # the velvet neck wrap under the chin
    c, radii = limb_ring(body, (0, yc, zc - .165), (0, 0, 1), 12 if full else 8); V_ = Parts(); V_.ring(c, (0, 0, 1), [float(np.median(radii))] * len(radii), .045, 0, 'neck', len(radii), off=.0045)
    ov = parts_object(V_, 'violinist_velvet_' + q, [flat_mat('im_velvet', '#1a1015', .9)], ao)
    log('violinist mask', q, len(P.T), 'mask +', len(F.T), 'flame +', len(V_.T), 'velvet triangles'); return [om, of, ov]


def make_king_lightning(ao, paths, q):
    """jagged emissive ribbons along the front chain links, as their own mesh `lightning_strips` with a UV map (u along the length, v across) so the game can scroll an emissive shader over them; material lightning_emissive (#80c5ff, strength 4)"""
    full = q == 'full'; P = Parts(); U = []; rng = np.random.RandomState(7); A = lambda *v: np.array(v, float)
    def ribbon(pts, nrm, w0, amp, phase):
        n = len(pts); V, T_, uu = [], [], 0.0; prev = None
        for i, (p, nn) in enumerate(zip(pts, nrm)):
            d = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]); d = d / (np.linalg.norm(d) + 1e-9); nn = nn / (np.linalg.norm(nn) + 1e-9); sdir = np.cross(nn, d); sdir /= np.linalg.norm(sdir) + 1e-9
            jig = amp * (1 if (i + phase) % 2 == 0 else -1) * (.6 + .4 * rng.rand()) * math.sin(math.pi * (i + .5) / n) ** .5; c = p + sdir * jig + nn * .012
            w = w0 * (.55 + .45 * math.sin(math.pi * (i + .5) / n)); V += [c - sdir * w / 2, c + sdir * w / 2]
            if prev is not None: uu += np.linalg.norm(c - prev) / .06
            prev = c; U.extend([(uu, 0.0), (uu, 1.0)])
        for i in range(n - 1): a = 2 * i; T_ += [(a, a + 1, a + 3), (a, a + 3, a + 2)]
        P.add(V, T_, 0, 'chest')
    for ph, nm in enumerate(('xfront_a', 'xfront_b')):
        if nm in paths: ribbon(paths[nm][0], paths[nm][1], .016 if full else .024, .018, ph)
    if 'loop' in paths and full: ribbon(paths['loop'][0], paths['loop'][1], .012, .014, 0)
    if 'xback_a' in paths and full: ribbon(paths['xback_a'][0], paths['xback_a'][1], .012, .016, 1)
    mat = flat_mat('lightning_emissive', '#80c5ff', .3, '#80c5ff', 4.0); mat.use_backface_culling = False
    o = parts_object(P, 'lightning_strips', [mat], ao, uv=U); log('white_king lightning', q, len(P.T), 'triangles'); return o


def king_anchors(body, ao, J, paths):
    """chain_x (the crossing point of the front X), chain_shoulderL / R (where the chain leaves the shoulders), lightning_core (just off the crossing), hand_grabL / hand_grabR (palm centres, parented to the hand bones; the hands are plain mittens, no finger bones)"""
    ex = []; loc, nrm = surface_hit(body, (0, -.8, J['chest'][2] - .05)); ex.append(empty('chain_x', Vector(loc) + Vector((0, -.012, 0)) if loc is not None else (0, -.14, J['chest'][2] - .05), ao, 'chest', True))
    ex.append(empty('lightning_core', Vector(loc) + Vector((0, -.04, 0)) if loc is not None else (0, -.17, J['chest'][2] - .05), ao, 'chest', True))
    for s_, sd in (('L', 1), ('R', -1)):
        l2, n2 = ray(body, (sd * .20, 0, J['uA' + s_][2] + .40), (0, 0, -1), .8); ex.append(empty('chain_shoulder' + s_, (l2 if l2 is not None else np.array([sd * .20, 0, J['uA' + s_][2] + .03])) + np.array([0, 0, .012]), ao, 'chest', True))
        ex.append(empty('hand_grab' + s_, np.array(J['hand' + s_]) + np.array([0, 0, -.045]), ao, 'hand' + s_, True))
    return ex


KING_CREST = (8, .5)                                                                              # (passes, factor) of smoothing over the sculpt's soft shoulder bumps, so the gunmetal cone spikes are the only spikes (0 passes = off)
KING_COAT_LO = (.18, .30)                                                                        # the smoothing fades in from this height (x scale) over this span
KING_COAT_PASSES = 40                                                                          # weight smoothing passes over the coat (0 = off)


def king_flatten_crest(body, J, k):
    """the generator's own pauldron spikes are soft lumps; smooth the crest of each shoulder so the separate gunmetal cones read as the spikes"""
    import bmesh
    if not KING_CREST[0]: return
    shz = float(J['uAL'][2]); bm = bmesh.new(); bm.from_mesh(body.data); bm.verts.ensure_lookup_table()
    reg = [v for v in bm.verts if .12 * k < abs(v.co.x) < .40 * k and shz - .02 < v.co.z < shz + .34]
    for _ in range(KING_CREST[0]): bmesh.ops.smooth_vert(bm, verts=reg, factor=KING_CREST[1], use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(body.data); bm.free(); body.data.update(); log('white_king crest smoothed', len(reg), 'vertices')


def king_coat(co, col, k):
    """the silver coat from the hip line down (1 on the coat, 0 on the black trousers / boots / sleeves / above the hips), as the mask the coat weights are smoothed with"""
    pc = np.clip(np.asarray(col)[:, :3], 0, 1) ** (1 / 2.2); z = co[:, 2]; hz = DIM['hips'] * k
    return smooth_step((hz - z) / .06) * (pc.mean(1) > .28) * smooth_step((z - KING_COAT_LO[0] * k) / (KING_COAT_LO[1] * k)) * ~((np.abs(co[:, 0]) > .22 * k) & (z > .62 * k))      # the lowest part of the coat, beside the boots, keeps following the legs


def king_glove(co, col, k):
    """the King's fingerless black gloves (dark vertices outboard of the torso between the knee and the hip): the sculpt holds the fists in FRONT of the thigh (y -.14), off the rig's arm axis, so the distance rules would call them coat; this marks them (plus everything within 3 cm) so they follow the arm"""
    pc = col[:, :3] ** (1 / 2.2); g = (pc.max(1) < .25) & (np.abs(co[:, 0]) > .20 * k) & (co[:, 2] > .50 * k) & (co[:, 2] < .98 * k); idx = np.nonzero(g)[0]; out = g.copy()
    if len(idx) == 0: return out.astype(float)
    for lo in range(0, len(co), 2000): out[lo:lo + 2000] |= np.linalg.norm(co[lo:lo + 2000, None, :] - co[None, idx, :], axis=2).min(1) < .03
    return out.astype(float)


def king_face(co, F, col, att, zc, mobile):
    """denser face patch with the bone-white half-mask PAINTED in vertex colours: the mask covers the nose bridge, lips and chin (dark nose cavity, a toothy grin with two longer fangs, a thin dark edge line), pale skin beside it. The lenses are separate decals; the hat is a separate prop."""
    zm = zc - .078; head = co[co[:, 2] > zc - .14]; ylim = float(head[:, 1].min()) + .040
    def box(c, x, zlo, zhi): return (np.abs(c[:, 0]) < x) & (c[:, 2] > zlo) & (c[:, 2] < zhi) & (c[:, 1] < ylim)
    cen = co[F].mean(1); co, F, col, att = refine(co, F, col, att, box(cen, .095, zc - .135, zc + .04))
    cen = co[F].mean(1); co, F, col, att = refine(co, F, col, att, box(cen, .056 if not mobile else .048, zm - (.034 if not mobile else .026), zm + (.030 if not mobile else .022)))
    if not mobile: cen = co[F].mean(1); co, F, col, att = refine(co, F, col, att, box(cen, .044, zm - .018, zm + .018))
    x, z, y = co[:, 0], co[:, 2], co[:, 1]; fx = (np.abs(x) < .11) & (z > zc - .14) & (z < zc + .04) & (y < ylim)
    soft = smooth_step((.11 - np.abs(x)) / .03) * smooth_step((z - (zc - .15)) / .02) * smooth_step(((zc + .04) - z) / .02) * fx
    co = laplace(co, F, soft, 10 if not mobile else 5, .5); x, z = co[:, 0], co[:, 2]; c = col[:, :3].copy()
    skin = hexlin('#d9d6d6'); bone = hexlin('#e9ecf1'); w_s = soft * smooth_step(((zc + .02) - z) / .012); c = c * (1 - .7 * w_s)[:, None] + skin[None, :] * (.7 * w_s)[:, None]
    hw = .058 - .020 * np.clip((zm - z) / .05, 0, 1)
    inside = smooth_step((hw - np.abs(x)) / .004) * smooth_step(((zc - .020) - z) / .004) * smooth_step((z - (zc - .128)) / .004) * soft
    c = c * (1 - inside)[:, None] + bone[None, :] * inside[:, None]
    def paint(wt, hexc):
        nonlocal c; w = np.clip(wt * inside, 0, 1)[:, None]; c = c * (1 - w) + hexlin(hexc)[None, :] * w
    paint(np.exp(-(((np.abs(x) - hw) / .0016) ** 2)) * .9, '#3b4048')                                                                  # the mask's edge line
    paint(np.exp(-((x / .007) ** 2 + ((z - (zc - .040)) / .011) ** 2)) * 1.0, '#16171b')                                              # the nose cavity
    half = .036; hh = .0075 * np.sqrt(np.clip(1 - (x / half) ** 2, 0, 1)) + .0008; dz = z - zm; inw = 1 - smooth_step((np.abs(x) - half) / .003)
    paint((1 - smooth_step((np.abs(dz) - hh) / .0012)) * inw, '#101114')                                                                  # the open mouth
    paint((1 - smooth_step((np.abs(dz) - (hh - .0012)) / .0012)) * inw * (np.abs(np.sin(np.pi * x / .0052)) > .22), '#f6f7f9')           # teeth with dark gaps
    for sd in (1, -1): paint(inw * (np.abs(x - sd * .014) < .0036 * np.clip(1 - (zm - hh - z) / .016, 0, 1)) * ((z < zm - hh + .0012) & (z > zm - hh - .016)), '#fbfbfd')   # the two long fangs
    col2 = col.copy(); col2[:, :3] = np.clip(c, 0, 1); log('white_king face: patch refined, mask painted'); return co, F, col2, att


# ------------------------------------------------------------------------------------------------ White Pawn (Evil Fire Mage)
WP_STAFF = (np.array([-.65, -.39, 0.]), np.array([-.139, -.178, 1.]))                                # the sculpt's staff: a line through the raw sculpt (units of the raw 1.94 m mesh), measured on a front depth map; the character's right hand (-x) holds it
WP_SLAB = -.975                                                                                      # the generator turned the ground-fire ring into a slab under the boots (z below this); the hover offset is the game's job
def wp_clean(o):
    """raw-sculpt units (z up, facing -y): drop the slab, the fused staff (rod below and above the fist, the cross bar), loose specks; the staff is rebuilt by hand as a prop on scepter_anchor"""
    bm = bmesh.new(); bm.from_mesh(o.data); p0, d = WP_STAFF[0], WP_STAFF[1] / np.linalg.norm(WP_STAFF[1]); kill = set()
    for v in bm.verts:
        c = np.array(v.co[:]); z = c[2]
        if z < WP_SLAB: kill.add(v); continue
        if (z < -.34 or z > .03) and z < .30:
            t = (c - p0) @ d
            if np.linalg.norm(c - (p0 + t * d)) < .085: kill.add(v); continue
        if .0 < z < .14 and c[0] < -.70: kill.add(v)
    bmesh.ops.delete(bm, geom=list(kill), context='VERTS'); bm.to_mesh(o.data); bm.free(); o.data.update()
    n = keep_islands(o, .01, purge=True); log('white_pawn clean: islands', n, 'faces', len(o.data.polygons))


TRIS_WP = {'full': dict(body=14700, prop=1700), 'mobile': dict(body=4500, prop=600)}
WP_GRIP = np.array([-.389, -.235, .755]); WP_DIR = np.array([-.139, -.178, 1.0]); WP_DIR = WP_DIR / np.linalg.norm(WP_DIR)      # the right fist's centre (measured on the cleaned, normalised sculpt) and the staff's lean (outward and forward)
WP_STAFF_LEN = 1.95; WP_STAFF_BELOW = .78                                                              # the staff is about 1.5 x the pawn's height; .78 of it is under the grip (its foot reaches the floor)
WP_VOID = '#050507'
WP_SK = .03                                                                                          # the share of the leg weights the robe / cape hem keeps (the rest follows the hips)
WP_SLEEVE = .06                                                                                      # radius of the sleeve seeds round the arm bones
WP_ARMPIT = .93                                                                                      # below this height the sleeve and the cloak are separate skins; above it (shoulders, pauldrons) one skin
WP_COAT = 30                                                                                         # smoothing passes of the robe / cape weights over the surface
def wp_core():
    """joint heads measured on the cleaned, normalised sculpt (1.30 m): a stocky robed mage whose forearms are held out in front (the left one up, palm open; the right one around the staff). x = 0 is the body centre."""
    J = {'hips': (0, .02, .58), 'spine': (0, .02, .68), 'chest': (0, 0, .80), 'neck': (0, -.06, 1.00), 'head': (0, -.09, 1.07)}
    J.update({'uAL': (.24, -.04, .97), 'fAL': (.29, -.04, .60), 'handL': (.40, -.25, .86), 'uAR': (-.24, -.04, .97), 'fAR': (-.29, -.04, .60), 'handR': (-.39, -.235, .755)})
    for s, sd in (('L', 1), ('R', -1)): J.update({'th' + s: (sd * .09, .02, .56), 'sh' + s: (sd * .09, -.01, .30), 'ft' + s: (sd * .09, .0, .09)})
    return J
WP_TIPS = {'head': (0, -.09, 1.31), 'handL': (.44, -.33, .93), 'handR': (-.43, -.31, .80), 'ftL': (.09, -.13, .03), 'ftR': (-.09, -.13, .03)}


def wp_masks(co, z):
    """_SKIRT: the robe below the belt and the cape behind (0 at the belt / shoulders, 1 at the ragged hem); boots, sleeves and the head do not sway. _HAIR stays zero (a hood, no hair)"""
    boots = (np.abs(co[:, 0]) < .17) & (co[:, 1] > -.14) & (co[:, 1] < .08) & (z < .20)                                  # the boots stand under the robe: they follow the legs (the hem tips beside them are skirt)
    robe = smooth_step((.60 - z) / .40) * (z < .60) * ~boots * (np.abs(co[:, 0]) < .34)
    cape = smooth_step((.98 - z) / .62) * (co[:, 1] > .05) * (z < .98) * ~boots
    sleeve = (np.abs(co[:, 0]) > .31) & (z > .55) & (co[:, 1] < .0)
    return np.clip(np.maximum(robe, cape), 0, 1) * ~sleeve


def wp_recolour(body):
    """paint the hood's inside pitch black (the sculpt's smooth mask-like face sits inside the hood: a flat black void, no sculpted nose or mouth shows) and scorch the ragged hem tips with ember orange"""
    me = body.data; me.update(); co = np.array([v.co for v in me.vertices]); nrm = np.array([v.normal for v in me.vertices]); n = len(co); buf = np.empty(n * 4, np.float32); me.color_attributes['Col'].data.foreach_get('color', buf); col = buf.reshape(n, 4)
    pale = (col[:, :3].min(1) > .22) & ((col[:, :3].max(1) - col[:, :3].min(1)) < .18) & (co[:, 2] < 1.28); col[pale, :3] = hexlin('#1d1f25')                                      # paper-white that the projection grew past the figure's edge (cape tips, hood top) -> the robe's charcoal
    ex = (co[:, 0] / .090) ** 2 + ((co[:, 2] - 1.145) / (np.where(co[:, 2] < 1.145, .095, .088))) ** 2; face = (ex < 1.0) & (nrm[:, 1] < -.15) & (co[:, 1] < -.14); w = smooth_step((1.12 - ex) / .30) * face
    col[:, :3] = col[:, :3] * (1 - w[:, None]) + hexlin(WP_VOID) * w[:, None]
    hem = smooth_step((.22 - co[:, 2]) / .22) * ((np.abs(co[:, 0]) > .15) | (co[:, 1] > .08)) * (co[:, 2] > .02); ember = hexlin('#ff5a10')
    col[:, :3] = col[:, :3] * (1 - .55 * hem[:, None]) + ember * (.55 * hem[:, None])
    me.color_attributes['Col'].data.foreach_set('color', col.ravel()); me.update(); log('white_pawn void', int((w > .5).sum()), 'vertices, ember hem', int((hem > .3).sum()))


def wp_eyes(body, ao):
    """two crisp, narrow, angled glowing eye slits suspended at the front opening of the hood's dark void: base #ff4500, emission #ff4a00 at strength 4.0 (glTF caps the factor at 1 and three r147 ignores the strength extension: the rig's 1.4 floor on emissiveIntensity gives orange-red; #ff8800 came out yellow), skinned 100 % to the head. They float 3.2 cm in front of the face, in the open mouth of the hood (the brim hid them from a high camera
    at 4 mm and at 1 cm) and their plane is tipped 17 degrees upward so it faces a high gameplay camera."""
    mat = flat_mat('eye_ember', '#ff4500', .3, '#ff4a00', 4.0); out = []
    for sd in (1, -1):
        loc, nrm = surface_hit(body, (sd * .040, -.9, 1.122))
        if loc is None: continue
        nrm = Vector(nrm).normalized()
        if nrm.y > -.2: nrm = Vector((nrm.x * .3, -.95, nrm.z * .3)).normalized()
        nrm = (nrm * math.cos(.30) + Vector((0, 0, 1)) * math.sin(.30)).normalized()                                                  # the slit's plane faces a little upward, toward a high camera
        u = Vector((sd, 0, 0)) - nrm * Vector((sd, 0, 0)).dot(nrm); u.normalize(); v = nrm.cross(u).normalized()
        if v.z < 0: v = -v
        pts = [(-.024, -.0075), (-.002, .0025), (.026, .0125), (.003, -.0015)]                                                     # inner end low, outer end raised: an angry slit
        V = [Vector(loc) + Vector((0, -1, 0)) * .032 + u * a + v * b for a, b in pts]; me = bpy.data.meshes.new('eye_' + str(sd)); me.from_pydata([tuple(x) for x in V], [], [(0, 1, 2), (0, 2, 3)] if sd > 0 else [(0, 2, 1), (0, 3, 2)]); me.update()
        o = bpy.data.objects.new('eye_slit' + ('L' if sd > 0 else 'R'), me); bpy.context.scene.collection.objects.link(o); o.data.materials.append(mat); out.append(o)
    for o in out: bind_to_head(o, ao)
    return out


def tube_poly(P, pts, radii, mat, bone, seg=6):
    pts = [np.array(p, float) for p in pts]; V, T = [], []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]); t /= np.linalg.norm(t) + 1e-9; u = np.cross(t, (1, 0, 0) if abs(t[0]) < .9 else (0, 1, 0)); u /= np.linalg.norm(u); w = np.cross(t, u)
        for k in range(seg): a = 2 * math.pi * k / seg; V.append(p + (math.cos(a) * u + math.sin(a) * w) * radii[i])
    for i in range(len(pts) - 1):
        for k in range(seg): a, b = i * seg + k, i * seg + (k + 1) % seg; T += [(a, b, b + seg), (a, b + seg, a + seg)]
    P.add(V, T, mat, bone)


def make_wp_staff(ao, q):
    """the gnarled fire scepter as a prop on the right hand: a twisted dark-wood shaft with leather wraps under the fist, a cage of crooked branches cradling an emissive fire orb, trailing cloth ribbons. Built about the fist's centre WP_GRIP along WP_DIR; bone handR. Materials: staff_wood, staff_wrap, staff_orb, staff_ribbon."""
    full = q == 'full'; P = Parts(); WOOD, WRAP, ORB, RIB = 0, 1, 2, 3; d = WP_DIR; g = WP_GRIP; u = np.cross(d, (0, 1, 0)); u /= np.linalg.norm(u); w = np.cross(d, u); top = WP_STAFF_LEN - WP_STAFF_BELOW; bot = -WP_STAFF_BELOW
    n = 28 if full else 14; ts = np.linspace(bot, top - .16, n); sh = [g + d * t + (u * math.sin(t * 9.0) + w * math.cos(t * 7.0)) * .006 for t in ts]; rad = [.016 + .004 * math.sin(t * 13.0) - .004 * (t - bot) / (top - bot) for t in ts]
    tube_poly(P, sh, rad, WOOD, 'handR', 7 if full else 5)
    for z0 in (-.14, -.09, -.04, .02, .07, .12) if full else (-.12, -.04, .06):                                        # the leather wrap under and over the fist
        c = g + d * z0; P.ring(c, d, [.0205] * 8, .035, WRAP, 'handR', 8, off=.0)
    c0 = g + d * (top - .17); orb = g + d * (top - .02)                                                                 # the cage: five branches rise from the shaft's head, curl out and close over the orb
    for k in range(5 if full else 4):
        a = 2 * math.pi * k / (5 if full else 4) + .3; side = math.cos(a) * u + math.sin(a) * w; pts = []
        for t in np.linspace(0, 1, 7 if full else 5): pts.append(c0 + d * (.17 * t + .04 * math.sin(t * 5 + k)) + side * (.062 * math.sin(math.pi * t * .92) + .012 * math.sin(t * 9 + k)))
        tube_poly(P, pts, list(np.linspace(.0105, .0045, len(pts))), WOOD, 'handR', 5)
    r = .042; seg = 12 if full else 7; rings = 7 if full else 4; V, T = [], []                                            # the orb: a small UV sphere
    for i in range(rings + 1):
        th = math.pi * i / rings
        for k in range(seg): ph = 2 * math.pi * k / seg; V.append(orb + r * (math.sin(th) * math.cos(ph) * u + math.sin(th) * math.sin(ph) * w + math.cos(th) * d))
    for i in range(rings):
        for k in range(seg): a, b = i * seg + k, i * seg + (k + 1) % seg; T += [(a, b, b + seg), (a, b + seg, a + seg)]
    P.add(V, T, ORB, 'handR')
    for k, sd_ in enumerate((1, -1)):                                                                                   # two ribbons tied below the cage, trailing in the wind
        pts = [c0 - d * .02 * j + (u * sd_ * .03 + w * .01) * math.sin(j * .9) + np.array([0, 0, -.045 * j * j * .12]) for j in range(6)]; nrm = [w] * len(pts)
        P.strip(pts, nrm, list(np.linspace(.026, .012, len(pts))), .0, RIB, 'handR', u)
    mats = [flat_mat('staff_wood', '#3a2314', .85), flat_mat('staff_wrap', '#241209', .9), flat_mat('staff_orb', '#ff8c1a', .3, '#ff6a00', 3.0), flat_mat('staff_ribbon', '#7a1a10', .9)]
    for m in mats: m.use_backface_culling = False
    o = parts_object(P, 'scepter_' + q, mats, ao); log('white_pawn staff', q, len(P.T), 'triangles'); return o, orb


def wp_anchors(ao, orb):
    return [empty('scepter_anchor', tuple(WP_GRIP), ao, 'handR', True), empty('scepter_orb', tuple(orb), ao, 'handR', True), empty('left_palm_anchor', (.405, -.265, .935), ao, 'handL', True), empty('ground_ring', (0, 0, 0), ao, 'hips', True)]


def run_wp(sizes=('full', 'mobile')):
    who = 'white_pawn'; cfg = CFG[who]
    for o in list(objs()): objs().remove(o, do_unlink=True)
    body0 = import_raw('white_pawn', who + '_hi'); wp_clean(body0); normalise(body0, BODY_H[who]); res = {}; J = wp_core(); tips = dict(WP_TIPS); log(who, 'height', round(bbox(body0)[1][2], 3))
    for q in sizes:
        t = cfg['tris'][q]; body = body0.copy(); body.data = body0.data.copy(); body.name = who + '_' + q; bpy.context.scene.collection.objects.link(body); bpy.context.view_layer.update()
        n = decimate(body, t['body']); smooth_shade(body); col, feat = project_colours(body, cfg['crop'], head_z=9.0, lift=(.85, 1.15)); co = np.array([v.co for v in body.data.vertices]); sk = wp_masks(co, co[:, 2]); add_masks(body, who, col, J['hips'][2]); wp_recolour(body)
        for nm, arr in (('_SKIRT', sk), ('_HAIR', np.zeros(len(co)))):
            if nm in body.data.attributes: body.data.attributes.remove(body.data.attributes[nm])
            a = body.data.attributes.new(nm, 'FLOAT', 'POINT'); a.data.foreach_set('value', arr.astype(np.float32))
        ao = build_armature(J, 'L5rig_' + q, None, tips); M_, names_ = skin(body, ao, J, True, None, tips=tips, skirt=sk, skirt_leg=WP_SK, skirt_keep2=WP_SK, sc=1.5, arm_radius=.08, foot_cap=True, coat=(sk, WP_COAT), write=False)
        co_, F_, col_, att_ = mesh_arrays(body); cuff = np.zeros(len(co_), bool)
        for s_, sd_ in (('L', 1), ('R', -1)):                                                          # the sleeves lie against the cloak's flanks: seed the sleeve class along each forearm and hand, then split the mesh along the sleeve / cloak border so an arm swings free of the flank
            e_, w_, u_ = np.array(J['fA' + s_]), np.array(J['hand' + s_]), np.array(J['uA' + s_]); cuff |= ((seg_dist(co_, e_, w_) < WP_SLEEVE) | (seg_dist(co_, w_, np.array(WP_TIPS['hand' + s_])) < WP_SLEEVE) | (seg_dist(co_, u_, e_) < WP_SLEEVE * .8)) & (co_[:, 0] * sd_ > .26)
        co_, F_, col_, att_, M_, flat = split_seam(co_, F_, col_, att_, M_, names_, z0=WP_ARMPIT, h=.06, seeds=cuff); set_mesh(body, co_, F_, col_, att_, flat); write_skin(body, ao, names_, M_); log(who, q, 'body triangles', len(body.data.polygons))
        staff, orb = make_wp_staff(ao, q); exp = [ao, body, staff] + wp_eyes(body, ao) + wp_anchors(ao, orb)
        export(exp, os.path.join(OUT, who + '_' + q + TEXSUF + '.glb'), tex=False); res[q] = n
        for e in exp: objs().remove(e, do_unlink=True)
    return res


CFG = {'violinist': dict(raw='violinist', crop='violinist_body.png', arm_clamp=True, leg_ramp=None, tris=TRIS_VI, props=[('violin', 'violin', .67, -.17, 'violin_prop.png'), ('bow', None, .72, 0, None)], tex=True),
       'guitarist': dict(raw='guitarist', crop='guitarist_body.png', arm_clamp=True, leg_ramp=(.76, .90), tris=TRIS_GI, props=[('guitar', 'guitar', 1.21, -.38, 'guitar_prop.png')], tex=True),
       'white_queen_werewolf': dict(raw='white_queen_werewolf', crop='white_queen_werewolf_front.png', tex=True, tris={'full': dict(body=16300, prop=0), 'mobile': dict(body=5200, prop=0)}),
       'white_queen_human': dict(raw='white_queen_human', crop='white_queen_human_front.png', arm_clamp=True, leg_ramp=None, props=[], tex=True, tris={'full': dict(body=16200, prop=0), 'mobile': dict(body=5100, prop=0)}),
       'white_pawn': dict(raw='white_pawn', crop='white_pawn_front.png', props=[], tex=False, tris=TRIS_WP),
       'white_king': dict(raw='white_king', crop='white_king_front.png', arm_clamp=True, leg_ramp=None, props=[], tris=TRIS_K, tex=True),
       'vampire': dict(raw='vampire', crop='vampire_front.png', arm_clamp=True, leg_ramp=None, props=[], fingers=True, tris=TRIS_V, feat_rows=.125, tex=True)}
# anchor tables = play/js/l5_rigs.js (three x, y, z) -> Blender (x, -z, y)
ANCH = {'violin': {'neckGrip': (0, 0, .30), 'chin': (-.07, .02, -.11), 'bridge': (0, -.05, -.02), 'scroll': (0, 0, .49), 'tail': (0, 0, -.17)},
        'bow': {'frogGrip': (0, 0, .05), 'contact': (0, -.012, .34), 'tip': (0, 0, .72)},
        'guitar': {'neckGrip': (0, .002, .30), 'strumGrip': (0, -.03, -.035), 'strapTop': (-.07, .01, .28), 'strapTail': (.04, .01, -.36), 'jack': (.18, 0, -.12)}}


def clean_character(who, o):                                                                # NB: runs AFTER normalise() (height 1.66 m), the thresholds are in metres
    if who == 'guitarist':                                                                  # the sheet's horizontal guide line (a thin rod across the shoulders at z 1.34 - 1.42, outboard of |x| = .22; the jacket's own shoulder line stays below 1.36) and the cigarette smoke curl (above the brow, beyond |x| = .14)
        cut_box(o, lambda c: (c.z > 1.36 and abs(c.x) > .22) or (c.z > 1.52 and abs(c.x) > .14))
    keep_islands(o, .02)


def run(who, sizes=('full', 'mobile')):
    if who == 'white_queen_werewolf': return run_ww(sizes)
    if who == 'white_pawn': return run_wp(sizes)
    if who in ('wizard_light', 'wizard_dark'): return run_wiz(who, sizes)                    # l5_wiz.py (loaded at the end of this file)
    if who in ('devil', 'angel'): return run_da(who, sizes)                                  # l5_da.py (loaded at the end of this file)
    if who in ('white_knight', 'black_knight'): return run_kn(who, sizes)                    # l5_kn.py (loaded at the end of this file)
    cfg = CFG[who]; k = BODY_H[who] / 1.66
    for o in list(objs()): objs().remove(o, do_unlink=True)
    body0 = import_raw(cfg['raw'], who + '_hi'); normalise(body0, BODY_H[who]); clean_character(who, body0)
    J = fit_arms(body0, joint_table(k), fit_y=(who == 'white_king')); res = {}; global KING_J0
    if who == 'white_king': KING_J0 = J; J = king_adduct_J(KING_J0)
    log(who, 'elbow / wrist x', round(J['fAL'][0], 3), round(J['handL'][0], 3), round(J['fAR'][0], 3), round(J['handR'][0], 3))
    for q in sizes:
        t = cfg.get('tris', TRIS)[q]; tgt = t['body'] - t.get('pre', 0)
        for attempt in range(3):                                                                # the Vampire's hands and seam patches add triangles: re-decimate until the body lands on the budget
            body = body0.copy(); body.data = body0.data.copy(); body.name = who + '_' + q; bpy.context.scene.collection.objects.link(body); bpy.context.view_layer.update()
            n = decimate(body, tgt); smooth_shade(body); col, feat = project_colours(body, cfg['crop'], feat_rows=cfg.get('feat_rows', .16), glove_fix=bool(cfg.get('fingers'))); sk = add_masks(body, who, col, DIM['hips'] * k)
            Jq, parent, tips, finfo = J, None, None, None; armblk = None; fixed = None; flat = None; extra = None
            if who == 'white_king':
                co_, F_, col_, att_ = mesh_arrays(body); co_, F_, col_, att_ = king_face(co_, F_, col_, att_, float(co_[:, 2].max()) - KING_EYE, q == 'mobile'); co_ = king_adduct(co_, KING_J0); set_mesh(body, co_, F_, col_, att_); sk = att_['_SKIRT']
            if who in ('violinist', 'guitarist'):
                co_, F_, col_, att_ = mesh_arrays(body)
                if who == 'violinist': co_, F_, col_, att_, extra = violinist_detail(co_, F_, col_, att_, eye_line_g(feat, float(co_[:, 2].max())), q == 'mobile')
                else:
                    co_, F_, col_, att_, extra = guitarist_detail(co_, F_, col_, att_, eye_line(feat, float(co_[:, 2].max()))[0], q == 'mobile')
                    if TEXON: co_ = pull_shoulders(co_)
                set_mesh(body, co_, F_, col_, att_); sk = att_['_SKIRT']
            if who == 'guitarist':                                                              # bare hands: the sculpt's mittens (skin coloured) get four real fingers and a thumb, no claws
                FJ, tips, FPAR, finfo = finger_joints(body, J, k, glove=extra['hands'], ext=.045); Jq = dict(J); Jq.update(FJ); parent = dict(PARENT); parent.update(FPAR)
                co_, F_, col_, att_ = mesh_arrays(body); co_, F_, col_, att_, fixed = hand_surgery(co_, F_, col_, att_, FJ, tips, finfo, extra['hands'], q == 'mobile', radii=dict(f=(.0086, .0064), t=(.0108, .0074))); set_mesh(body, co_, F_, col_, att_); sk = att_['_SKIRT']
            if cfg.get('fingers'):                                                              # measured on this size's own mesh and colours (the glove = the black vertices outboard of the torso)
                gl = (col.max(1) < (.07)) & (np.abs(np.array([v.co.x for v in body.data.vertices])) > .19)
                FJ, tips, FPAR, finfo = finger_joints(body, J, k, glove=gl); Jq = dict(J); Jq.update(FJ); parent = dict(PARENT); parent.update(FPAR)
                co_, F_, col_, att_ = mesh_arrays(body); co_, F_, col_, att_, fixed = hand_surgery(co_, F_, col_, att_, FJ, tips, finfo, gl, q == 'mobile')
                hseg = [(np.array([finfo[s_]['centre'][0], finfo[s_]['centre'][1], J['hand' + s_][2] + .03]), np.array([finfo[s_]['centre'][0], finfo[s_]['centre'][1], finfo[s_]['zmin'] - .02])) for s_ in 'LR']          # each glove's axis, from the wrist to below the fingertips (measured on the sculpt)
                zc_, xs_ = eye_line(feat, float(co_[:, 2].max())); co_, F_, col_, att_ = face_detail(co_, F_, col_, att_, zc_, q == 'mobile'); co_, col_ = coat_detail(co_, F_, col_, att_, hands=hseg); co_ = lower_collar(co_, col_, zc_) if TEXON else co_; set_mesh(body, co_, F_, col_, att_)
                pc = col_[:, :3] ** (1 / 2.2); armblk = (((pc[:, 0] > pc[:, 1] + .12) & (pc[:, 0] > pc[:, 2] + .12) | (pc[:, 0] > pc[:, 1] + .10) & (pc[:, 2] > pc[:, 1] + .06)) & (co_[:, 2] < .80) & (co_[:, 2] > .12)).astype(float); sk = att_['_SKIRT']
                for a_, b_ in hseg: armblk[seg_dist(co_, a_, b_) < .07] = 0                                       # the glove itself is never blocked from its own arm bones
            ao = build_armature(Jq, 'L5rig_' + q, parent, tips)
            if who == 'vampire':
                M_, names_ = skin(body, ao, Jq, cfg['arm_clamp'], cfg['leg_ramp'], parent=parent, tips=tips, fing=finfo, skirt=sk, arm_block=armblk, arm_radius=.060, fixed=fixed, write=False)
                cuff = np.zeros(len(co_), bool)
                for s_, sd_ in (('L', 1), ('R', -1)):                                          # the sleeve's cuff (a flared ring at the wrist): seed it as sleeve, or it stays behind on the skirt when the hand leaves
                    e_, w_ = np.array(J['fA' + s_]), np.array(J['hand' + s_]); a_ = e_ + .7 * (w_ - e_); b_ = w_ + np.array([0, 0, -.025]); cuff |= (seg_dist(co_, a_, b_) < .046) & (co_[:, 0] * sd_ > .19)
                cuffs_ = [(np.array(J['fA' + s_]), np.array(J['hand' + s_]), sd_, J['hand' + s_][2], .062) for s_, sd_ in (('L', 1), ('R', -1))]
                co_, F_, col_, att_, M_, flat = split_seam(co_, F_, col_, att_, M_, names_, seeds=cuff, cuffs=cuffs_); set_mesh(body, co_, F_, col_, att_, flat); write_skin(body, ao, names_, M_)
                tot = len(body.data.polygons); log(who, q, 'body triangles', tot, 'target', t['body'], 'attempt', attempt)
                if abs(tot - t['body']) < .04 * t['body'] or attempt == 2: break
                tgt = int(tgt - (tot - t['body'])); objs().remove(body, do_unlink=True); objs().remove(ao, do_unlink=True)
            elif who in ('violinist', 'guitarist', 'white_king'):                              # the sleeves are fused to the coat flank in the sculpt: the same seam split as the Vampire (a sleeve class and a coat class, separate weights)
                if who == 'white_king': king_flatten_crest(body, J, k)
                co_, F_, col_, att_ = mesh_arrays(body); zz = co_[:, 2]; near = np.full(len(co_), 9.0); legd = np.full(len(co_), 9.0)
                for s_ in 'LR':
                    hd = np.array(J['hand' + s_]); near = np.minimum(near, np.minimum(seg_dist(co_, np.array(J['fA' + s_]), hd), seg_dist(co_, hd, hd + (0, 0, -.10 if who in ('violinist', 'white_king') else -.24))))
                    legd = np.minimum(legd, np.minimum(seg_dist(co_, np.array(J['th' + s_]), np.array(J['sh' + s_])), seg_dist(co_, np.array(J['sh' + s_]), np.array(J['ft' + s_]))))
                kz = k if who == 'white_king' else 1.0; armblk = smooth_step((.90 * kz - zz) / .04) * (near > .085)
                glv = king_glove(co_, col_, kz) if who == 'white_king' else None
                if glv is not None: armblk = armblk * (1 - glv); log('white_king gloves', int(glv.sum()), 'vertices')                              # below the cuffs only the hand and the sleeve's own end follow the arm bones: the coat flank beside a raised arm does not
                skw = smooth_step((legd - .095) / .03) * smooth_step((.93 - zz) / .40) * smooth_step((zz - .22) / .08) if who == 'violinist' else (smooth_step((legd - .095) / .03) * smooth_step((DIM['hips'] * k - zz) / (.43 * k)) * smooth_step((zz - KING_HEM * k) / .08) if who == 'white_king' else sk)      # the coat skirt = what stands off the legs (the trousers inside the coat are not skirt), so the hem follows the hips and both legs, not one leg
                M_, names_ = skin(body, ao, Jq, cfg['arm_clamp'], cfg['leg_ramp'], parent=parent, tips=tips, fing=finfo if who == 'guitarist' else None, skirt=skw, skirt_leg=KING_SK if who == 'white_king' else .12, skirt_keep2=KING_SK if who == 'white_king' else .12, coat=(king_coat(co_, col_, kz), KING_COAT_PASSES) if who == 'white_king' and KING_COAT_PASSES else None, arm_block=armblk, arm_radius=.070 * kz, write=False, foot_cap=True, fixed=fixed, sc=kz, arm_ramp=KING_RAMP if who == 'white_king' else .06)
                cuff = np.zeros(len(co_), bool)
                for s_, sd_ in (('L', 1), ('R', -1)):
                    e_, w_ = np.array(J['fA' + s_]), np.array(J['hand' + s_]); a_ = e_ + .7 * (w_ - e_); b_ = w_ + np.array([0, 0, -.13 if who in ('violinist', 'white_king') else -.26]); cuff |= (seg_dist(co_, a_, b_) < (KING_CUFF if who == 'white_king' else .052) * kz) & (co_[:, 0] * sd_ > .19 * kz)
                    if glv is not None: cuff |= (glv > .5) & (co_[:, 0] * sd_ > .19 * kz)          # the cuff AND the whole mitten (it hangs beside the coat skirt and must leave with the arm)
                co_, F_, col_, att_, M_, flat = split_seam(co_, F_, col_, att_, M_, names_, seeds=cuff); set_mesh(body, co_, F_, col_, att_, flat); write_skin(body, ao, names_, M_); break
            else:
                skin(body, ao, Jq, cfg['arm_clamp'], cfg['leg_ramp'], parent=parent, tips=tips, fing=finfo, skirt=None, arm_block=armblk); break
        exp = [ao, body]
        decals, zc = face_decals(who, body, ao, feat); exp += decals
        if MASK_ON and who in ('vampire', 'violinist'): head_lock(body, zc)
        if MASK_ON and who == 'vampire': smooth_forehead(body, zc); smooth_forehead(body, zc); recess_face(body, zc - .134, zc - .026, .074, .0060); TEX['vampire']['hair_zone'] = dict(lum=.50, col=tuple(_srgb('#7f858f')), mix=.92); TEX['vampire']['skin_zone'] = dict(z=(zc - .034, zc + .058), xm=.072, col=tuple(_srgb('#d8d2cc')), mix=.95)
        if MASK_ON and who == 'violinist': zc, FACE_XS[who], _ok = find_eye_sockets(body, zc, FACE_XS[who], drawn_eyes(body, who)); recess_face(body, zc - .128, zc + .056, .072, .0060)
        if MASK_ON and who == 'vampire': exp += [make_vampire_mask(body, ao, zc, q), make_vampire_shades(body, ao, zc, FACE_XS[who], q)]
        if MASK_ON and who == 'violinist': exp += make_violinist_mask(body, ao, zc, FACE_XS[who], q)
        if who == 'violinist': exp += make_beard_and_bun(extra, ao, q == 'mobile') + [make_hw_violinist(body, ao, Jq, q)]
        if who == 'guitarist': exp += [make_hw_guitarist(body, ao, Jq, q)]
        if who == 'white_king':
            smooth_forehead(body, zc); TEX['white_king']['skin_zone'] = dict(z=(zc - .205, zc + .075), xm=.080, col=tuple(_srgb('#d8d2cc')), mix=.96); KING_ZS.update(hips=float(Jq['hips'][2]), spine=float(Jq['spine'][2]), chest=float(Jq['chest'][2])); hw_, paths_ = make_king_hw(body, ao, Jq, q); exp += [hw_, make_king_lightning(ao, paths_, q), make_hat(ao, zc, q, body), make_king_mask(body, ao, zc, q)] + king_anchors(body, ao, Jq, paths_)
        if who == 'guitarist':
            cg, ex = cigarette(body, ao, zc); exp += [cg] + ex; exp += strap_anchors(body, ao)
        if who == 'vampire': exp += ([] if MASK_ON else fangs(body, ao, zc)) + vampire_anchors(body, ao, finfo, zc) + [make_hardware(body, ao, Jq, q), make_claws(ao, FJ, tips, q, flat_mat('claw_black', '#0a0a0e', .16))]
        for pname, raw, length, bottom, crop in cfg['props']:
            p = make_devil_guitar(q) if pname == 'guitar' else (make_bow(length) if raw is None else prop_from_raw(raw, pname, length, bottom)); p.name = pname + '_' + q
            if raw is not None and pname != 'guitar': decimate(p, t['prop']); smooth_shade(p); project_colours(p, crop, lift=(.85, 1.12))
            if pname == 'violin': violin_recolour(p)
            if cfg.get('tex') and TEXON and pname == 'violin': cut_sheet('violinist_turnaround.png', (503, 44, 604, 296), 'violinist_violin.png'); bake_prop(p, q, 'violinist_violin.png', 512 if q == 'full' else 256)
            if cfg.get('tex') and TEXON and pname == 'guitar': cut_sheet('guitarist_turnaround.png', (536, 34, 710, 542), 'guitarist_guitar.png'); bake_prop(p, q, 'guitarist_guitar.png', 512 if q == 'full' else 256)
            for an, loc in ANCH[pname].items(): exp.append(empty(pname + '_' + an, loc, p))                        # '_' not '.': three.js strips dots from node names on load
            p.location = (0, 0, 0); exp.append(p)
        if cfg.get('tex') and TEXON:
            if who == 'guitarist': cut_guitarist_views()
            if who == 'violinist': cut_violinist_views(); exp = merge_beard(body, exp)
            if who == 'white_queen_human': cut_wqh_views()
            if who == 'white_king': cut_king_views()
            bake_tex(who, q, body, 2048 if q == 'full' else 1024, extra_warp=TEXWARP.get(who))
        export(exp, os.path.join(OUT, who + '_' + q + TEXSUF + '.glb'), tex=bool(cfg.get('tex') and TEXON), uv=(who == 'white_king')); res[q] = n
        for e in exp: objs().remove(e, do_unlink=True)
    return res


_DA = os.path.join(os.path.dirname(globals().get('__file__', os.path.join(ROOT, 'tools', 'blender', 'l5_pipeline.py'))), 'l5_da.py')                          # the Devil and the Angel (no-face hard-surface characters)
if os.path.exists(_DA): exec(compile(open(_DA, encoding='utf-8').read(), _DA, 'exec'), globals())
_WZ = os.path.join(os.path.dirname(globals().get('__file__', os.path.join(ROOT, 'tools', 'blender', 'l5_pipeline.py'))), 'l5_wiz.py')                          # the Light and Dark Wizards
if os.path.exists(_WZ): exec(compile(open(_WZ, encoding='utf-8').read(), _WZ, 'exec'), globals())
_KN = os.path.join(os.path.dirname(globals().get('__file__', os.path.join(ROOT, 'tools', 'blender', 'l5_pipeline.py'))), 'l5_kn.py')                          # the White and Black Knights (after l5_da.py: it uses its helpers)
if os.path.exists(_KN): exec(compile(open(_KN, encoding='utf-8').read(), _KN, 'exec'), globals())
