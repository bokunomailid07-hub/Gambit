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
BODY_H = {'violinist': 1.66, 'guitarist': 1.66, 'vampire': 1.75}                      # total height incl. hair; the rig stands 1.63 m before hair
TRIS = {'full': dict(body=14000, prop=3000), 'mobile': dict(body=4500, prop=1000)}
TRIS_V = {'full': dict(body=16600, prop=0), 'mobile': dict(body=5200, prop=0)}      # the Vampire carries no prop: the whole budget goes to the body (decals and fangs add a few hundred)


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


def keep_islands(o, min_frac=.01):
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
    bmesh.ops.delete(bm, geom=kill, context='FACES_ONLY'); bm.to_mesh(o.data); bm.free(); o.data.update(); return len(isl)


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


def fit_arms(o, J):
    """the sculpts hold their arms away from the body (A-pose, the sleeves flare out), the game's skeleton hangs them straight down at |x| = .205, right through the hip and thigh. Bind weights against that
    skeleton would let the arm bones claim the jacket flank and the outer thigh. So the elbow and wrist joints are moved sideways (x only, the heights stay the rig's) onto the sculpt's own arm: the arm's
    outer surface at that height, minus the arm radius. The shoulder stays where the rig has it."""
    co = np.array([v.co for v in o.data.vertices]); J = dict(J)
    for s, sd in (('L', 1), ('R', -1)):
        for b, rad in (('fA', .05), ('hand', .042)):
            x0, y0, z0 = J[b + s]; m = (np.abs(co[:, 2] - z0) < .045) & (co[:, 0] * sd > .15)
            if m.sum() > 20: x = float(np.clip(np.percentile(co[m][:, 0] * sd, 92) - rad, .20, .40)) * sd; J[b + s] = (x, y0, z0)
    return J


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
    feat = {'red': blobs((r_ > .60) & (g_ < .32) & (b_ < .32) & top_rows), 'green': blobs((g_ > r_ + .12) & (g_ > b_ + .04) & (g_ > .42) & top_rows)}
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
        ym = (yp + yi) / 2; sp = max(.0170, span * .24)                                              # finger pitch: at least 1.35 cm so the tubes stay separate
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


def skin(o, ao, J, arm_clamp=True, leg_ramp=None, torso_passes=10, parent=None, tips=None, fing=None, skirt=None, skirt_leg=.30, skirt_keep2=.30, skirt_wid=.30, arm_block=None, arm_radius=None, fixed=None, write=True):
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
        if isarm[i]: sd = side_of(b); d[:, i] += np.where((co[:, 0] * sd < .12) & (co[:, 2] > J['hips'][2] - .05), .25, 0)
    W = 1 / (d + .02) ** 3
    ax, az = np.abs(co[:, 0]), co[:, 2]
    if arm_clamp:
        xin = .17 - .05 * smooth_step((az - 1.25) / .08); f = smooth_step((ax - xin) / .06)
        for i, b in enumerate(names):
            if isarm[i]: W[:, i] *= np.maximum(f, 1e-4)
    if leg_ramp:
        f = 1 - smooth_step((az - leg_ramp[0]) / (leg_ramp[1] - leg_ramp[0]))
        for i, b in enumerate(names):
            if LEG_RE.match(b): W[:, i] *= np.maximum(f, 1e-4)
    if arm_block is not None:
        for i, b in enumerate(names):
            if isarm[i]: W[:, i] *= np.maximum(1 - arm_block, 1e-4)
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
        lt = M[:, Ls + Rs].sum(1); lw = M[:, Ls].sum(1); rw = M[:, Rs].sum(1); sL = smooth_step(co[:, 0] / skirt_wid * .5 + .5)
        tgt = (1 - kk) * (lw / np.maximum(lt, 1e-6)) + kk * sL
        Ls.sort(key=lambda i: names[i][:2]); Rs.sort(key=lambda i: names[i][:2])                # th / sh / ft in the same order on both sides
        fk = smooth_step(kk / .15); ty = M[:, Ls] + M[:, Rs]; ty = np.stack([ty[:, 0] + fk * (ty[:, 1] + ty[:, 2]), ty[:, 1] * (1 - fk), ty[:, 2] * (1 - fk)], 1)   # the same split on both sides; a coat hem hangs from the thighs, so on the skirt the shin / foot share folds into the thigh
        M[:, Ls] = ty * tgt[:, None]; M[:, Rs] = ty * (1 - tgt)[:, None]; M /= np.maximum(M.sum(1, keepdims=True), 1e-6)     # (glTF keeps 4 influences: hips + thL + thR is 3, so no side is dropped at the middle)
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


def hand_surgery(co, F, col, att, FJ, tips, finfo, glove, mobile):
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
    seg = 4 if mobile else 6; fx = {}
    for s in 'LR':
        for i in range(4):
            ha, hb, hc = (np.array(FJ['fg%s%d_%s' % (s, i, n)]) for n in 'abc'); tp = np.array(tips['fg%s%d_c' % (s, i)]); bn = ['fg%s%d_%s' % (s, i, n) for n in 'abc']; hd = 'hand' + s
            pts = [(ha + (0, 0, .009), {hd: 1.0}), (ha, {hd: .5, bn[0]: .5}), (hb, {bn[0]: .5, bn[1]: .5}), (hc, {bn[1]: .5, bn[2]: .5}), (tp, {bn[2]: 1.0})]
            if mobile: pts = pts[1:]
            rad = [(.0066 - .0022 * q / (len(pts) - 1), .0074 - .0024 * q / (len(pts) - 1)) for q in range(len(pts))]
            vs, ws, ts = tube([(p, rx, ry, w) for (p, w), (rx, ry) in zip(pts, rad)], (tuple(tp + (0, 0, -.019)), {bn[2]: 1.0}), seg, base); add(vs, ws, ts, None)
        ha, hb = np.array(FJ['thumb%s_a' % s]), np.array(FJ['thumb%s_b' % s]); tp = np.array(tips['thumb%s_b' % s]); bn = ['thumb%s_a' % s, 'thumb%s_b' % s]; dr = (hb - ha) / np.linalg.norm(hb - ha); hd = 'hand' + s
        pts = [(ha - dr * .010, {hd: 1.0}), (ha, {hd: .5, bn[0]: .5}), (hb, {bn[0]: .5, bn[1]: .5}), (tp, {bn[1]: 1.0})]
        if mobile: pts = pts[1:]
        rad = [(.0080 - .0026 * q / (len(pts) - 1), .0084 - .0028 * q / (len(pts) - 1)) for q in range(len(pts))]
        vs, ws, ts = tube([(p, rx, ry, w) for (p, w), (rx, ry) in zip(pts, rad)], (tuple(tp + dr * .019), {bn[1]: 1.0}), seg, base); add(vs, ws, ts, None)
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


def split_seam(co, F, col, att, M, names, z0=1.32, h=.08, seeds=None):
    """Separates sleeve and coat. A face is sleeve when most of its vertices follow the arm bones; the mesh is split along the sleeve / coat border (every shared vertex becomes two coincident copies), so the arm can swing free of the flank:
    the sleeve copies follow ONLY the arm bones, the coat copies ONLY chest / spine / hips / legs, blended back to the original smooth weights above the armpit (z0) so the shoulder stays one skin. Each side's open border is then
    closed with its own patch (triangle fill; flat shaded, so the crease does not smear the normals): the coat gets the flank under the arm, the sleeve gets its inner wall."""
    ac = [i for i, b in enumerate(names) if ARM_RE.match(b) or FING_RE.match(b)]; nc = [i for i in range(len(names)) if i not in ac]; aw = M[:, ac].sum(1); t = smooth_step((z0 - co[:, 2]) / h)[:, None]
    Ma = M.copy(); Ma[:, nc] = 0; sa = Ma.sum(1, keepdims=True); Ma = np.where(sa > 1e-6, Ma / np.maximum(sa, 1e-9), M)
    Mc = M.copy(); Mc[:, ac] = 0; sc = Mc.sum(1, keepdims=True); Mc = np.where(sc > 1e-6, Mc / np.maximum(sc, 1e-9), M); ch = names.index('chest'); bad = (sc[:, 0] <= 1e-6); Mc[bad] = 0; Mc[bad, ch] = 1
    Ms = (1 - t) * M + t * Ma; Mcc = (1 - t) * M + t * Mc
    sleeve = classify_sleeve(co, F, aw, seeds=seeds); n = len(co); useS = np.zeros(n, bool); useC = np.zeros(n, bool); useS[F[sleeve].ravel()] = True; useC[F[~sleeve].ravel()] = True
    mixed = useS & useC; mi = np.nonzero(mixed)[0]; nidx = np.full(n, -1, np.int64); nidx[mi] = n + np.arange(len(mi)); F2 = F.copy(); Fs = F[sleeve]; F2[sleeve] = np.where(mixed[Fs], nidx[Fs], Fs)
    co2 = np.concatenate([co, co[mi]]); col2 = np.concatenate([col, col[mi]]); att2 = {k_: np.concatenate([v, v[mi]]) for k_, v in att.items()}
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
    elif who == 'vampire':                                                                  # the blood-red coat from the hip line down (0 at the hip, 1 at the hem at z .22); not the sleeves, not the black trousers inside the open front
        red = (col[:, 0] > col[:, 1] + .12) & (col[:, 0] > col[:, 2] + .12); sk = smooth_step((hipz - z) / (hipz - .22)) * (z < hipz) * red * ~((np.abs(co[:, 0]) > .20) & (z > .60))
    else:
        leather = (col.mean(1) < .30) & (col[:, 2] - col[:, 0] < .06); sk = smooth_step((.98 - z) / .14) * (z > .76) * leather
    head0 = hi[2] - .24; lum = col.mean(1); sat = col.max(1) - col.min(1); hair = (z > head0 - .10) & (lum > .38) & (sat < .20) | (z > head0 + .12)
    hm = smooth_step((hi[2] - .06 - z) / .24) * hair
    if who == 'violinist': hm = np.maximum(hm, ((co[:, 1] > .035) & (z > hi[2] - .20) & hair).astype(float))      # the bun
    if who == 'vampire':                                                                    # pale skin reads as 'hair' by colour: the front of the face (below the fringe) does not sway
        hz = co[z > head0]; fy = hz[:, 1].min(); hm = hm * (1 - ((co[:, 1] < fy + .05) & (np.abs(co[:, 0]) < .075) & (z < hi[2] - .085) & (z > hi[2] - .24)))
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
    """the bow is too thin for image-to-3D (it comes out a flat slab): a stick (tapered cylinder), frog, tip and the hair ribbon, matching bow() in l5_rigs.js. Long axis +Z (Blender), frog at z = 0."""
    def cyl(r1, r2, h, z, seg=8):
        bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=h)
        for v in bm.verts: v.co.z += z
        me = bpy.data.meshes.new('b'); bm.to_mesh(me); bm.free(); return me
    def box(w, d, h, y, z):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); [setattr(v, 'co', Vector((v.co.x * w, v.co.y * d + y, v.co.z * h + z))) for v in bm.verts]; me = bpy.data.meshes.new('b'); bm.to_mesh(me); bm.free(); return me
    bm = bmesh.new()
    for me in (cyl(.0052, .0075, length, length / 2), box(.016, .022, .05, 0, .022), box(.02, .02, .02, 0, .06), box(.0035, .02, length * .9, -.012, length * .5)):
        bm.from_mesh(me); bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new('bow'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('bow', me); bpy.context.scene.collection.objects.link(o)
    m = flat_mat('bow_mat', '#4a2616', .7); o.data.materials.append(m); return o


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
    key = 'red' if who in ('guitarist', 'vampire') else 'green'; bl = feat.get(key, {})
    if len(bl) == 2 and abs(bl[1][0] - bl[-1][0]) > .04 and abs(bl[1][1] - bl[-1][1]) < .02: xs = (abs(bl[1][0]) + abs(bl[-1][0])) / 2; zc = (bl[1][1] + bl[-1][1]) / 2; src = 'crop'
    else: xs, zc, src = .037, top - .12, 'rig fallback'
    xs = float(np.clip(xs, .03, .045)); log(who, 'eye line z', round(zc, 3), 'half spacing', round(xs, 3), '(' + src + ')')
    if who in ('guitarist', 'vampire'):
        lens = flat_mat('lens_red', '#d4222e', .12 if who == 'vampire' else .2, '#ff2a38', 1.6 if who == 'vampire' else 1.4); rim = flat_mat('shade_rim', '#2a2a30' if who == 'vampire' else '#14090b', .35 if who == 'vampire' else .5)
        for sd in (1, -1):
            loc, nrm = surface_hit(body, (sd * xs, -.5, zc))
            if loc is None: continue
            nrm = Vector((nrm.x * .4, -abs(nrm.y), nrm.z * .4)).normalized()
            lr, ll = (.0085, .0100) if who == 'vampire' else (.0030, .0046)                           # the Vampire's shades stand off the brow / cheek so the curved face never swallows part of a lens
            out.append(disc('shade_rim' + ('L' if sd > 0 else 'R'), loc, nrm, .0305, rim, lift=lr)); out.append(disc('shade_lens' + ('L' if sd > 0 else 'R'), loc, nrm, .0255, lens, lift=ll))
        loc, nrm = surface_hit(body, (0, -.5, zc + .006))
        if loc is not None: out.append(disc('shade_bridge', loc, Vector((0, -1, 0)), .0085, rim, sx=1.6, sz=.28, lift=.0090 if who == 'vampire' else .0040))
    else:
        white = flat_mat('eye_white', '#e9e7df', .4); iris = flat_mat('eye_emerald', '#25e07c', .2, '#25e07c', 1.6)
        for sd in (1, -1):
            loc, nrm = surface_hit(body, (sd * xs, -.5, zc))
            if loc is None: continue
            nrm = Vector((nrm.x * .4, -abs(nrm.y), nrm.z * .4)).normalized()
            out.append(disc('eye_white' + ('L' if sd > 0 else 'R'), loc, nrm, .0125, white, sx=1.25, sz=.62, lift=.0030)); out.append(disc('eye_emerald' + ('L' if sd > 0 else 'R'), loc, nrm, .0078, iris, lift=.0046))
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
    mat = flat_mat('fang_white', '#f4f1e8', .3); out = []
    for sd, nm in ((1, 'fang_L'), (-1, 'fang_R')):
        loc, nrm = surface_hit(body, (sd * .016, -.5, zc - .062))
        if loc is None: continue
        bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=5, radius1=0.0, radius2=.0042, depth=.017)
        for v in bm.verts: v.co.z -= .0085                                                  # the base (radius2) at the origin, the point down
        me = bpy.data.meshes.new(nm); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(nm, me); bpy.context.scene.collection.objects.link(o); me.materials.append(mat)
        o.location = Vector(loc) + Vector((0, -.004, -.002)); bind_to_head(o, ao); out.append(o)
    return out


def vampire_anchors(body, ao, finfo, zc):
    """hand_grabL / hand_grabR at the centre of each palm (parented to the hand bone) and head_biteL at the left corner of the mouth (parented to the head bone, snapped to the face surface)"""
    ex = [empty('hand_grab' + s, finfo[s]['centre'], ao, 'hand' + s, True) for s in 'LR']
    loc, _ = surface_hit(body, (.034, -.5, zc - .068)); loc = Vector(loc) + Vector((0, -.004, 0)) if loc is not None else Vector((.034, -.09, zc - .068))
    ex.append(empty('head_biteL', loc, ao, 'head', True)); return ex


def export(objects, path):
    for x in bpy.context.view_layer.objects: x.select_set(False)
    for x in objects: x.select_set(True)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_apply=False, export_skins=True, export_yup=True, export_attributes=True, export_vertex_color='ACTIVE', export_animations=False, export_texcoords=False)
    log('exported', path, round(os.path.getsize(path) / 1024), 'KB')


# ------------------------------------------------------------------------------------------------ driver
CFG = {'violinist': dict(raw='violinist', crop='violinist_body.png', arm_clamp=True, leg_ramp=None, props=[('violin', 'violin', .67, -.17, 'violin_prop.png'), ('bow', None, .72, 0, None)]),
       'guitarist': dict(raw='guitarist', crop='guitarist_body.png', arm_clamp=True, leg_ramp=(.76, .90), props=[('guitar', 'guitar', 1.21, -.38, 'guitar_prop.png')]),
       'vampire': dict(raw='vampire', crop='vampire_front.png', arm_clamp=True, leg_ramp=None, props=[], fingers=True, tris=TRIS_V, feat_rows=.125)}
# anchor tables = play/js/l5_rigs.js (three x, y, z) -> Blender (x, -z, y)
ANCH = {'violin': {'neckGrip': (0, 0, .30), 'chin': (-.07, .02, -.11), 'bridge': (0, -.05, -.02), 'scroll': (0, 0, .49), 'tail': (0, 0, -.17)},
        'bow': {'frogGrip': (0, 0, .05), 'contact': (0, -.012, .34), 'tip': (0, 0, .72)},
        'guitar': {'neckGrip': (0, .002, .30), 'strumGrip': (0, -.03, -.035), 'strapTop': (-.07, .01, .28), 'strapTail': (.04, .01, -.36), 'jack': (.18, 0, -.12)}}


def clean_character(who, o):                                                                # NB: runs AFTER normalise() (height 1.66 m), the thresholds are in metres
    if who == 'guitarist':                                                                  # the sheet's horizontal guide line (a thin rod across the shoulders at z 1.34 - 1.42, outboard of |x| = .22; the jacket's own shoulder line stays below 1.36) and the cigarette smoke curl (above the brow, beyond |x| = .14)
        cut_box(o, lambda c: (c.z > 1.36 and abs(c.x) > .22) or (c.z > 1.52 and abs(c.x) > .14))
    keep_islands(o, .02)


def run(who, sizes=('full', 'mobile')):
    cfg = CFG[who]; k = BODY_H[who] / 1.66
    for o in list(objs()): objs().remove(o, do_unlink=True)
    body0 = import_raw(cfg['raw'], who + '_hi'); normalise(body0, BODY_H[who]); clean_character(who, body0)
    J = fit_arms(body0, joint_table(k)); res = {}; log(who, 'elbow / wrist x', round(J['fAL'][0], 3), round(J['handL'][0], 3), round(J['fAR'][0], 3), round(J['handR'][0], 3))
    for q in sizes:
        t = cfg.get('tris', TRIS)[q]; tgt = t['body']
        for attempt in range(3):                                                                # the Vampire's hands and seam patches add triangles: re-decimate until the body lands on the budget
            body = body0.copy(); body.data = body0.data.copy(); body.name = who + '_' + q; bpy.context.scene.collection.objects.link(body); bpy.context.view_layer.update()
            n = decimate(body, tgt); smooth_shade(body); col, feat = project_colours(body, cfg['crop'], feat_rows=cfg.get('feat_rows', .16), glove_fix=bool(cfg.get('fingers'))); sk = add_masks(body, who, col, DIM['hips'] * k)
            Jq, parent, tips, finfo = J, None, None, None; armblk = None; fixed = None; flat = None
            if cfg.get('fingers'):                                                              # measured on this size's own mesh and colours (the glove = the black vertices outboard of the torso)
                gl = (col.max(1) < .07) & (np.abs(np.array([v.co.x for v in body.data.vertices])) > .19)
                FJ, tips, FPAR, finfo = finger_joints(body, J, k, glove=gl); Jq = dict(J); Jq.update(FJ); parent = dict(PARENT); parent.update(FPAR)
                co_, F_, col_, att_ = mesh_arrays(body); co_, F_, col_, att_, fixed = hand_surgery(co_, F_, col_, att_, FJ, tips, finfo, gl, q == 'mobile'); set_mesh(body, co_, F_, col_, att_)
                pc = col_[:, :3] ** (1 / 2.2); armblk = ((pc[:, 0] > pc[:, 1] + .12) & (pc[:, 0] > pc[:, 2] + .12) & (co_[:, 2] < .80) & (co_[:, 2] > .12)).astype(float); sk = att_['_SKIRT']
            ao = build_armature(Jq, 'L5rig_' + q, parent, tips)
            if who == 'vampire':
                M_, names_ = skin(body, ao, Jq, cfg['arm_clamp'], cfg['leg_ramp'], parent=parent, tips=tips, fing=finfo, skirt=sk, arm_block=armblk, arm_radius=.060, fixed=fixed, write=False)
                cuff = np.zeros(len(co_), bool)
                for s_, sd_ in (('L', 1), ('R', -1)):                                          # the sleeve's cuff (a flared ring at the wrist): seed it as sleeve, or it stays behind on the skirt when the hand leaves
                    e_, w_ = np.array(J['fA' + s_]), np.array(J['hand' + s_]); a_ = e_ + .7 * (w_ - e_); b_ = w_ + np.array([0, 0, -.025]); cuff |= (seg_dist(co_, a_, b_) < .046) & (co_[:, 0] * sd_ > .19)
                co_, F_, col_, att_, M_, flat = split_seam(co_, F_, col_, att_, M_, names_, seeds=cuff); set_mesh(body, co_, F_, col_, att_, flat); write_skin(body, ao, names_, M_)
                tot = len(body.data.polygons); log(who, q, 'body triangles', tot, 'target', t['body'], 'attempt', attempt)
                if abs(tot - t['body']) < .04 * t['body'] or attempt == 2: break
                tgt = int(tgt - (tot - t['body'])); objs().remove(body, do_unlink=True); objs().remove(ao, do_unlink=True)
            else:
                skin(body, ao, Jq, cfg['arm_clamp'], cfg['leg_ramp'], parent=parent, tips=tips, fing=finfo, skirt=None, arm_block=armblk); break
        exp = [ao, body]
        decals, zc = face_decals(who, body, ao, feat); exp += decals
        if who == 'guitarist':
            cg, ex = cigarette(body, ao, zc); exp += [cg] + ex; exp += strap_anchors(body, ao)
        if who == 'vampire': exp += fangs(body, ao, zc) + vampire_anchors(body, ao, finfo, zc)
        for pname, raw, length, bottom, crop in cfg['props']:
            p = make_bow(length) if raw is None else prop_from_raw(raw, pname, length, bottom); p.name = pname + '_' + q
            if raw is not None: decimate(p, t['prop']); smooth_shade(p); project_colours(p, crop, lift=(.85, 1.12))
            for an, loc in ANCH[pname].items(): exp.append(empty(pname + '_' + an, loc, p))                        # '_' not '.': three.js strips dots from node names on load
            p.location = (0, 0, 0); exp.append(p)
        export(exp, os.path.join(OUT, who + '_' + q + '.glb')); res[q] = n
        for e in exp: objs().remove(e, do_unlink=True)
    return res
