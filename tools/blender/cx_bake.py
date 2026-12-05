"""Void Gambit - Theme 3: UV unwrap + mask-texture bake for a zoned humanoid (used by cx_pipeline.py --bake).

The game recolours every slot into the faction palette, so the texture carries MASKS, not colours (one 1024 x 1024 RGB PNG, linear data):
    R  undersuit coverage   (the body shader mixes the faction suit colour over the armour colour)
    G  glow coverage        (the shader adds the faction glow colour as emission: visor slit, energy lines, nodes, blade edges)
    B  panel groove         (the shader darkens the armour: plate seams, helmet seams, abdominal segments)
Sources, per texel on the unwrapped mesh:
  - the zone rules of cx_regions.py evaluated at the texel's 3D position / normal / body part (so zone borders are exact lines, not triangle edges), at 2 x 2 supersampling for anti-aliased edges
  - the front / back / side concept views projected through the same silhouette-warp as the --views option, occlusion-tested with a BVH ray per texel and mirrored so both sides carry the same lines:
    thin dark outlines of the art -> grooves, cyan / mint line-work and nodes -> glow
Faces that keep a face-level material kind (metal, cloth, rubber, leather) get no suit / groove: their colour comes from the kind, as before.
"""
import bpy, bmesh, math, os, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageFilter
import cx_regions as RG


def unwrap(ob, margin=0.004):
    """Smart UV project onto the active UV map (created if missing). Islands are packed into 0..1."""
    for o in bpy.context.scene.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=margin, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')


def raster(me, S):
    """Rasterise every (triangle) face of the active UV map on an S x S grid (texel centres). Returns px, py (image x, y with y up = v), tri (face index) and barycentric weights (n,3)."""
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2) * S
    me.calc_loop_triangles(); T = len(me.loop_triangles); tl = np.empty(T * 3, np.int32); me.loop_triangles.foreach_get('loops', tl); tl = tl.reshape(-1, 3)
    tp = np.empty(T, np.int32); me.loop_triangles.foreach_get('polygon_index', tp)
    PX, PY, TR, BW = [], [], [], []
    for t in range(T):
        a, b, c = uv[tl[t, 0]], uv[tl[t, 1]], uv[tl[t, 2]]
        x0, x1 = int(max(math.floor(min(a[0], b[0], c[0]) - 1), 0)), int(min(math.ceil(max(a[0], b[0], c[0]) + 1), S - 1)); y0, y1 = int(max(math.floor(min(a[1], b[1], c[1]) - 1), 0)), int(min(math.ceil(max(a[1], b[1], c[1]) + 1), S - 1))
        if x1 < x0 or y1 < y0: continue
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-9: continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); fx, fy = xs.ravel() + .5, ys.ravel() + .5
        w0 = ((b[1] - c[1]) * (fx - c[0]) + (c[0] - b[0]) * (fy - c[1])) / d; w1 = ((c[1] - a[1]) * (fx - c[0]) + (a[0] - c[0]) * (fy - c[1])) / d; w2 = 1 - w0 - w1
        ok = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
        if ok.any(): PX.append(xs.ravel()[ok]); PY.append(ys.ravel()[ok]); TR.append(np.full(ok.sum(), tp[t], np.int32)); BW.append(np.stack([w0[ok], w1[ok], w2[ok]], 1))
    tri_verts = np.empty(T * 3, np.int32); me.loop_triangles.foreach_get('vertices', tri_verts); tri_verts = tri_verts.reshape(-1, 3)
    assert T == len(me.polygons), 'bake needs an all-triangle mesh'                      # polygon index == loop-triangle index
    return np.concatenate(PX).astype(np.int32), np.concatenate(PY).astype(np.int32), np.concatenate(TR), np.concatenate(BW).astype(np.float32), tri_verts


def _blur(a, r):
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)); return np.asarray(im.filter(ImageFilter.GaussianBlur(r)), np.float32) / 255


def _morph(a, k, op):
    im = Image.fromarray((a * 255).astype(np.uint8)); f = ImageFilter.MaxFilter(k) if op == 'dilate' else ImageFilter.MinFilter(k); return np.asarray(im.filter(f), np.float32) / 255


def _hsv(c):
    r, g, b = c[..., 0], c[..., 1], c[..., 2]; mx = c.max(-1); mn = c.min(-1); d = mx - mn + 1e-9
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6.0
    return h, np.where(mx > 1e-6, d / (mx + 1e-9), 0), mx


ARM_IT = 5
TRIM_W, TRIM_K = .07, .5          # energy trim along suit borders: half-width in field units (about 2 mm) and peak glow
SMOOTH_R, SMOOTH_IT = .016, 2     # suit-field smoothing: neighbourhood radius in metres (sigma = R / 2.2, about 7 mm) and passes


PROFILES = {      # per-archetype bake rules: zone function, hue window / thresholds of the glow veins in the art, the height above which no art veins are taken, parts that get the border trim, panel grooves from the art
    'strider': dict(zones=RG.strider, hue=(.39, .56), sat=.32, val=.55, vein_zmax=1.25, trim_parts=('chest', 'spine', 'hips', 't', 'k', 'a'), groove=True),
    'stalker': dict(zones=RG.stalker, hue=(.72, .90), sat=.30, val=.50, vein_zmax=9.0, trim_parts=(), groove=False),
    # Eclipse Empress: magenta / violet vein work (hue .72-.92) from the art on the plates; eyes and gems placed by hand (cx_regions.GEMS_E). The mantle's dim star-field falls under the value threshold.
    'empress': dict(zones=RG.empress, hue=(.70, .94), sat=.22, val=.42, grow=3, vein_zmax=9.0, trim_parts=(), groove=False, vein_arm_only=True, no_art_glow=True),      # the vein work is analytic (cx_regions.empress): the 768 px art gives blobs
    # Entropy Weaver: magenta edge lines on obsidian (hue .70-.94); the glow itself is analytic (cx_regions.bishop), like the Empress
    'bishop': dict(zones=RG.bishop, hue=(.70, .94), sat=.22, val=.42, grow=3, vein_zmax=9.0, trim_parts=(), groove=False, vein_arm_only=True, no_art_glow=True),
    # Mycelial Oracle: pale-cyan vein work (hue .43-.56) on alabaster; the glow is analytic (cx_regions.oracle)
    'golem': dict(zones=RG.golem, hue=(.43, .56), sat=.25, val=.50, grow=3, vein_zmax=9.0, trim_parts=(), groove=False, vein_arm_only=True, no_art_glow=True),
    'juggernaut': dict(zones=RG.juggernaut, hue=(.72, .90), sat=.30, val=.50, grow=3, vein_zmax=9.0, trim_parts=(), groove=False, vein_arm_only=True, no_art_glow=True),
    'monarch': dict(zones=RG.monarch, hue=(.72, .92), sat=.28, val=.50, grow=3, vein_zmax=9.0, trim_parts=(), groove=False, vein_arm_only=True, no_art_glow=True),
    'regent': dict(zones=RG.regent, hue=(.43, .56), sat=.25, val=.50, grow=3, vein_zmax=9.0, trim_parts=(), groove=False, vein_arm_only=True, no_art_glow=True),
    'scout': dict(zones=RG.scout, hue=(.43, .56), sat=.25, val=.50, grow=3, vein_zmax=9.0, trim_parts=(), groove=False, vein_arm_only=True, no_art_glow=True),
    'mite': dict(zones=RG.mite, hue=(.72, .92), sat=.28, val=.50, grow=3, vein_zmax=9.0, trim_parts=(), groove=False, vein_arm_only=True, no_art_glow=True),
    'oracle': dict(zones=RG.oracle, hue=(.43, .56), sat=.25, val=.50, grow=3, vein_zmax=9.0, trim_parts=(), groove=False, vein_arm_only=True, no_art_glow=True),
    # Nova Sovereign: cyan gems / line-work are saturated (hue .45-.55); the mint hair has the same hue at a lower saturation, so it is cut out by an opening (the gem rims are thin) and gets no glow
    'queen': dict(zones=RG.queen, hue=(.43, .56), sat=.25, val=.50, vein_zmax=9.0, trim_parts=(), groove=False, groove_fn=RG.queen_grooves, vein_arm_only=True, no_art_glow=True, close=9, hair=dict(hue=(.44, .56), sat=(.12, .62), val=.5, open=5))}


class Art:
    """The three turnaround views, their per-row silhouette warp onto the normalised mesh, and the feature maps cut from them (cyan line-work, thin dark outlines)."""
    NB = 160

    def __init__(s, views_dir, V3, prof):
        s.vmin, s.vmax = V3.min(0), V3.max(0); s.H = s.vmax[2] - s.vmin[2]; s.ims = {}; s.feat = {}
        zb = s.zb
        for nm in ('front', 'left', 'back'):
            a = np.asarray(Image.open(os.path.join(views_dir, nm + '.png')).convert('RGBA'), np.float32) / 255; al = a[..., 3] > .5; ys, xs = np.where(al)
            s.ims[nm] = (a, xs.min(), xs.max(), ys.min(), ys.max())
            rgb = a[..., :3] * a[..., 3:4] + (1 - a[..., 3:4]); h, sa, v = _hsv(rgb)
            cy = np.clip((sa - prof['sat']) / .2, 0, 1) * np.clip((v - prof['val']) / .2, 0, 1) * ((h > prof['hue'][0]) & (h < prof['hue'][1])); cy = _blur(cy * _morph(al.astype(np.float32), 9, 'erode'), .7)        # bright cyan only, not the soft halo hugging the art's silhouette
            vi = Image.fromarray((np.clip(v * al, 0, 1) * 255).astype(np.uint8)); clo = np.asarray(vi.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.MinFilter(7)), np.float32) / 255          # closing: thin dark lines fill in
            thin = np.clip((clo - v * al - .07) / .16, 0, 1) * al                                                                  # black top-hat: how much darker than its surroundings (a panel line), whatever its absolute darkness
            light = ((v > .5) & (sa < .30) & al).astype(np.float32); lb = _blur(light, 5); thin = thin * np.clip((lb - .40) / .2, 0, 1)      # a panel line has plate on both sides; a plate / suit border has it on one side only
            thin = _blur(thin, .7)
            if prof.get('grow'): cy = _morph(cy, prof['grow'], 'dilate')                                  # thin hot veins in a 768 px sheet: fatten them a little
            if prof.get('close'): cy = _morph(_morph(cy, prof['close'], 'dilate'), prof['close'], 'erode')      # glow gems have a white-hot core inside their cyan rim: close the ring
            hr = np.zeros_like(cy)
            if prof.get('hair'):                                                               # mint hair: a wide blob of the hair hue (the thin glow rims fall to the opening)
                hp = prof['hair']; hm = ((h > hp['hue'][0]) & (h < hp['hue'][1]) & (sa > hp['sat'][0]) & (sa < hp['sat'][1]) & (v > hp['val']) & al).astype(np.float32)
                k = hp['open']; hr = _blur(_morph(_morph(hm, k, 'erode'), k, 'dilate'), 1.2)
            s.feat[nm] = (cy.astype(np.float32), np.clip(thin * 1.5, 0, 1).astype(np.float32), hr.astype(np.float32))
        # mesh silhouette per z row: half width (front / back, symmetric about x = 0) and y extent (side)
        zi = zb(V3[:, 2]); hw = np.zeros(s.NB); lo = np.full(s.NB, np.inf); hi = np.full(s.NB, -np.inf)
        np.maximum.at(hw, zi, np.abs(V3[:, 0])); np.minimum.at(lo, zi, V3[:, 1]); np.maximum.at(hi, zi, V3[:, 1]); lo[~np.isfinite(lo)] = np.nan; hi[~np.isfinite(hi)] = np.nan
        s.hw = s._fill(np.where(hw > 0, hw, np.nan), np.full(s.NB, np.nan))[0]; s.ylo, s.yhi = s._fill(lo, hi)
        s.iext = {}
        for nm in s.ims:
            a, x0, x1, y0, y1 = s.ims[nm]; l = np.full(s.NB, np.nan); r = np.full(s.NB, np.nan)
            for k in range(s.NB):
                y = int(round(y1 - (k + .5) / s.NB * (y1 - y0))); xs_ = np.where(a[max(y - 1, 0):y + 2, :, 3].max(0) > .5)[0]
                if len(xs_): l[k], r[k] = xs_.min(), xs_.max()
            s.iext[nm] = s._fill(l, r)

    def zb(s, z): return np.clip(((z - s.vmin[2]) / s.H * (s.NB - 1)).astype(int), 0, s.NB - 1)

    @staticmethod
    def _fill(lo, hi):
        out = []
        for arr in (lo, hi):
            ok = np.isfinite(arr)
            if not ok.any(): out.append(np.zeros_like(arr)); continue
            ii = np.where(ok)[0]; f = np.interp(np.arange(len(arr)), ii, arr[ii]); out.append(np.convolve(np.pad(f, 3, mode='edge'), np.ones(7) / 7, 'valid'))
        return out

    def sample(s, nm, P, which):
        """Feature value (0 cyan, 1 outline) of view `nm` at 3D points P (n,3). Front / back use |x| (the +x half of the art lands on both sides, so the two sides carry identical lines)."""
        a, x0, x1, y0, y1 = s.ims[nm]; rf = np.clip((P[:, 2] - s.vmin[2]) / s.H * (s.NB - 1), 0, s.NB - 1); ri = np.arange(s.NB); L = lambda arr: np.interp(rf, ri, arr)      # continuous in z: a per-row constant would stair-step the lines
        il, ir, ylo, yhi, hw = L(s.iext[nm][0]), L(s.iext[nm][1]), L(s.ylo), L(s.yhi), L(s.hw)
        if nm == 'left': t = (P[:, 1] - ylo) / np.maximum(yhi - ylo, 1e-3); px = il + t * (ir - il)
        else: c = (il + ir) / 2; px = c + np.abs(P[:, 0]) / np.maximum(hw, 1e-3) * (ir - c)
        py = y1 - (P[:, 2] - s.vmin[2]) / s.H * (y1 - y0); m = s.feat[nm][which]; h, w = m.shape
        px = np.clip(px, 0, w - 1.001); py = np.clip(py, 0, h - 1.001); xi = px.astype(int); yi = py.astype(int); fx = px - xi; fy = py - yi
        return (m[yi, xi] * (1 - fx) * (1 - fy) + m[yi, xi + 1] * fx * (1 - fy) + m[yi + 1, xi] * (1 - fx) * fy + m[yi + 1, xi + 1] * fx * fy).astype(np.float32)


def bake(ob, me, views_dir, out_png, size=1024, log=print, part_of_group=RG.part_names, archetype='strider'):
    """Unwrap `ob`, bake the three masks and write `out_png`. Needs skin weights (for the body part per texel) and the zone rules. Returns (R, G, B) float arrays (size, size)."""
    prof = PROFILES[archetype]; unwrap(ob); S = size * 2                                               # rasterise at 2 x for anti-aliasing, average down
    px, py, poly, bw, tv = raster(me, S); log('bake: %d texels at %d^2 (%.0f%% of the sheet)' % (len(px), S, 100 * len(px) / S / S))
    V = np.array([v.co[:] for v in me.vertices], np.float32); N = np.array([v.normal[:] for v in me.vertices], np.float32)
    E = np.array([e.vertices[:] for e in me.edges]); Ns = N.copy()                                  # the zone rules read normal components: smooth the (noisy) sculpt normals over the surface first, so their thresholds draw smooth borders
    for _ in range(14):
        acc = Ns.copy(); cnt = np.ones(len(V), np.float32); np.add.at(acc, E[:, 0], Ns[E[:, 1]]); np.add.at(acc, E[:, 1], Ns[E[:, 0]]); np.add.at(cnt, E[:, 0], 1); np.add.at(cnt, E[:, 1], 1); Ns = acc / cnt[:, None]
    N = Ns / np.maximum(np.linalg.norm(Ns, axis=1, keepdims=True), 1e-6)
    names = [g.name for g in ob.vertex_groups]; pid = [RG.PARTS.index(part_of_group(n)) if part_of_group(n) in RG.PARTS else 0 for n in names]
    Wp = np.zeros((len(V), len(RG.PARTS)), np.float32)
    for v in me.vertices:
        for g in v.groups: Wp[v.index, pid[g.group]] += g.weight
    for _ in range(30):                                                                      # soft part weights, relaxed over the surface: smooth part borders (a heat skin is jagged from triangle to triangle)
        acc = Wp.copy(); cnt = np.ones(len(V), np.float32); np.add.at(acc, E[:, 0], Wp[E[:, 1]]); np.add.at(acc, E[:, 1], Wp[E[:, 0]]); np.add.at(cnt, E[:, 0], 1); np.add.at(cnt, E[:, 1], 1); Wp = acc / cnt[:, None]
    left = np.where(V[:, 0] > .004)[0]; right = np.where(V[:, 0] < -.004)[0]                  # bilateral: a right-side vertex takes the body part of its mirror image on the left
    for i in range(0, len(right), 256):
        d = ((V[right[i:i + 256], None, :] * np.array([-1, 1, 1]) - V[None, left, :]) ** 2).sum(-1); Wp[right[i:i + 256]] = Wp[left[d.argmin(1)]]
    verts = tv[poly]; Pt = np.einsum('nk,nkc->nc', bw, V[verts]); Nt = np.einsum('nk,nkc->nc', bw, N[verts]); Nt /= np.maximum(np.linalg.norm(Nt, axis=1, keepdims=True), 1e-6)
    part = np.einsum('nk,nkc->nc', bw, Wp[verts]).argmax(1).astype(np.int32)
    # face-level kinds decide where the suit / groove masks may paint (metal, cloth, rubber, leather keep their kind colour)
    kind = np.array([p.material_index for p in me.polygons]); armour_mat = {i for i, m in enumerate(me.materials) if m and m.name.startswith(('Armor_Mat', 'Undersuit_Mat'))}
    arm_face = np.isin(kind, list(armour_mat))[poly]
    lab = np.empty(len(px), np.int8)
    for i in range(0, len(px), 600000): lab[i:i + 600000] = prof['zones'](Pt[i:i + 600000], Nt[i:i + 600000], part[i:i + 600000], P={'DEV_LIN': 1}, mirrored=False)
    if os.environ.get('CX_BAKE_DEBUG') == 'part':                                       # look-dev: paint the body-part id as a colour instead of the masks
        pal = np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [0, 1, 1], [1, 0, 1], [.5, .5, .5], [1, .5, 0], [.5, 0, 1], [0, .5, 0], [.6, .3, .1], [1, 1, 1]], np.float32)[part]
        g = np.zeros((S, S, 3), np.float32); g[py, px] = pal; out = g.reshape(size, 2, size, 2, 3).mean((1, 3)); Image.fromarray((out * 255).astype(np.uint8)).transpose(Image.FLIP_TOP_BOTTOM).save(out_png); return out
    suit = ((lab == RG.SUIT) & arm_face).astype(np.float32); glow = (lab == RG.EMI).astype(np.float32)
    # ---- one representative texel per 1024-grid block: the art projection, the suit field and the trim all live on these points
    blk = (py >> 1) * size + (px >> 1); _, sel = np.unique(blk, return_index=True); art = Art(views_dir, V, prof); n = len(sel); bx, by = px[sel] >> 1, py[sel] >> 1
    P0, N0 = Pt[sel], Nt[sel]
    # ---- suit field: the analytic zone rules are noisy at the centimetre scale (sculpt bumps, jagged part borders). Smooth the indicator over the SURFACE (kNN in 3D with a normal test, so it crosses UV seams
    # and never leaks between touching limbs), then cut it at 0.5: borders become smooth curves and slivers vanish. The smoothed value is also the distance-like field the trim line is drawn from.
    from scipy.spatial import cKDTree
    tree = cKDTree(P0); dd, ii = tree.query(P0, k=48, distance_upper_bound=SMOOTH_R); miss = ii >= n; ii[miss] = 0
    wgt = np.exp(-(dd ** 2) / (2 * (SMOOTH_R / 2.2) ** 2)); wgt[miss] = 0; wgt *= (np.einsum('nc,nkc->nk', N0, N0[ii]) > .35)
    fld = suit[sel].copy()
    for _ in range(SMOOTH_IT): fld = (wgt * fld[ii]).sum(1) / np.maximum(wgt.sum(1), 1e-6)
    armpt = np.isin(part[sel], [RG.PARTS.index(k) for k in ('u', 'f', 'h')]) | ((P0[:, 2] > 1.0) & (P0[:, 2] < 1.22))               # arms and shoulders: the blobby patches; relax them harder
    fa = fld.copy()
    for _ in range(ARM_IT): fa = (wgt * fa[ii]).sum(1) / np.maximum(wgt.sum(1), 1e-6)
    fld = np.where(armpt, fa, fld)
    mirt = cKDTree(P0); _, mi_ = mirt.query(P0 * np.array([-1, 1, 1], np.float32)); fld = .5 * (fld + fld[mi_])                         # X-mirrored: both sides carry the same field
    Rp = np.clip((fld - .5) / .16 + .5, 0, 1); Rp = Rp * Rp * (3 - 2 * Rp)                                # anti-aliased cut (about one texel wide)
    # ---- art: visibility-tested projection (BVH ray per point), front / back / side view by facing
    bvh = BVHTree.FromPolygons([tuple(v) for v in V], [tuple(p.vertices) for p in me.polygons]); best = np.full(n, -1.0, np.float32); view = np.full(n, -1, np.int8); sgn = np.where(P0[:, 0] >= 0, 1.0, -1.0)
    cands = (('front', -N0[:, 1], Vector((0, -1, 0))), ('back', N0[:, 1], Vector((0, 1, 0))), ('left', sgn * N0[:, 0], None))
    for vi, (nm, face, dv) in enumerate(cands):
        for j in np.where(face > .2)[0]:
            d = dv if dv is not None else Vector((sgn[j], 0, 0)); o = Vector((P0[j] + N0[j] * .003).tolist())
            if bvh.ray_cast(o, d)[0] is None and face[j] > best[j]: best[j] = face[j]; view[j] = vi
    cy = np.zeros(n, np.float32); ln = np.zeros(n, np.float32)
    for vi, nm in enumerate(('front', 'back', 'left')):
        m = view == vi
        if m.any(): cy[m] = art.sample(nm, P0[m], 0); ln[m] = art.sample(nm, P0[m], 1)
    log('bake: art visible on %.0f%% of base texels' % (100 * (view >= 0).mean()))
    # ---- energy trim: a thin line along the suit / armour border of the torso and legs, plus the art's bright veins (never on the head)
    ptok = np.isin(part[sel], [RG.PARTS.index(k) for k in prof['trim_parts']]) & (P0[:, 2] < 1.2)
    dP = P0[ii] - P0[:, None, :]; gv = (wgt[..., None] * (fld[ii] - fld[:, None])[..., None] * dP).sum(1) / np.maximum((wgt * (dP ** 2).sum(-1)).sum(1), 1e-9)[:, None]
    gmag = np.linalg.norm(gv, axis=1); gate = np.clip((gmag - 22) / 22, 0, 1)                                            # |grad| of the field: a true border has a steep one; the plateau in a narrow strip has none, so no trim there
    tq = cKDTree(P0); dq, iq = tq.query(Pt, k=6); wq = 1 / (dq + 2e-4); fall = (wq * fld[iq]).sum(1) / wq.sum(1); gall = (wq * gate[iq]).sum(1) / wq.sum(1)                              # the field at every supersampled texel, so the thin line is anti-aliased
    okt = np.isin(part, [RG.PARTS.index(k) for k in prof['trim_parts']]) & (Pt[:, 2] < 1.2)
    tg = np.zeros((S, S), np.float32); tg[py, px] = np.exp(-(((fall - .5) / TRIM_W) ** 2)) * okt * gall; trimg = tg.reshape(size, 2, size, 2).mean((1, 3)); trim = np.zeros(n, np.float32)
    vein = np.clip((cy - .35) / .3, 0, 1) * (P0[:, 2] < prof['vein_zmax']) * (1 - np.clip(Rp * 1.5, 0, 1))
    if prof.get('no_art_glow'): vein = vein * 0                                                         # the glow of this model is placed analytically (cx_regions.GEMS)
    if prof.get('vein_arm_only'): vein = vein * (arm_face[sel] | (kind[poly][sel] == 2))                  # no art glow on cloth / metal / rubber faces (the hair has the gems' hue)
    armp = arm_face[sel].astype(np.float32)
    grid = lambda v: (lambda g: (g.__setitem__((by, bx), v), g)[1])(np.zeros((size, size), np.float32))
    Rg = grid(Rp); veing = grid(vein); lng = grid(ln); armg = grid(armp); valid = grid(np.ones(n, np.float32)) > 0
    # ---- supersampled analytic glow (visor slit, blade edge, collar trim): averaged down 2 x 2 for crisp anti-aliased edges
    gg = np.zeros((S, S), np.float32); gg[py, px] = glow; G = gg.reshape(size, 2, size, 2).mean((1, 3))
    G = np.clip(np.maximum.reduce([G, veing * .9, trimg * TRIM_K]), 0, 1)
    R = Rg * armg; B = np.clip(lng * armg * (1 - Rg) * (1 - G), 0, 1) * (1.0 if prof['groove'] else 0.0)
    if prof.get('groove_fn'):                                                                                  # analytic panel lines, supersampled like the glow
        gv = np.empty(len(px), np.float32)
        for i in range(0, len(px), 600000): gv[i:i + 600000] = prof['groove_fn'](Pt[i:i + 600000], Nt[i:i + 600000], part[i:i + 600000])
        gb = np.zeros((S, S), np.float32); gb[py, px] = gv; Bs = gb.reshape(size, 2, size, 2).mean((1, 3)) * 2.0       # x2: a 1 texel line at 2x supersampling would otherwise halve
        B = np.clip(np.maximum(B, Bs * armg * (1 - Rg) * (1 - G)), 0, 1)
    R = np.where(valid, R, 0); G = np.where(valid | (G > 0), G, 0); B = np.where(valid, B, 0); valid |= (G > 0)
    out = np.stack([R, G, B], -1).astype(np.float32)
    # ---- gutters: grow the islands outwards so mip-mapping and bilinear taps never reach black
    have = valid.copy()
    for _ in range(8):
        grow = ~have; acc = np.zeros_like(out); cnt = np.zeros((size, size), np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sh = np.roll(np.roll(out, dy, 0), dx, 1); sv = np.roll(np.roll(have, dy, 0), dx, 1); acc += sh * sv[..., None]; cnt += sv
        fill = grow & (cnt > 0); out[fill] = acc[fill] / cnt[fill, None]; have |= fill
    img = Image.fromarray((np.clip(out, 0, 1) * 255 + .5).astype(np.uint8), 'RGB').transpose(Image.FLIP_TOP_BOTTOM)           # array row 0 = v 0 (bottom); PNG row 0 = top
    img.save(out_png); log('bake: wrote', out_png, '| coverage suit %.1f%% glow %.2f%% groove %.1f%% of the sheet' % tuple(100 * x[valid].mean() for x in (out[..., 0], out[..., 1], out[..., 2])))
    return out
