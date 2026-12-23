"""Theme 3 (Multiverse Cosmos) surface pass for the Rooks: baked 1024 normal + packed ORM maps in the file's own UV atlas.

Headless:  blender -b --factory-startup -P tools/blender/cx_surface_rook.py -- black_rook   (or white_rook)
Then:      python -I tools/cx_pack_surface.py black_rook full                              (writes play/assets/cosmos/<model>.glb)

Input   tools/raw_glb/cosmos_raw/<model>_clean.glb   the Layer 1 cleaned body (fin triangles removed); <model>_base.glb is the pristine original and is never read here
Output  tools/raw_glb/cosmos_raw/surface/<pre>_full_nrm.png   tangent-space normal map
        tools/raw_glb/cosmos_raw/surface/<pre>_full_orm.png   R = ambient occlusion (floor .64, applied at half strength by the shader), G = roughness, B = metal

No albedo is baked (the game recolours the mask per faction), so there is no AO in the colour.

Why not cx_surface.py: the Rook atlases are hundreds of small Smart-UV islands, and a height field differentiated in TEXTURE space breaks at every island edge.
Here the relief is a function of the 3D position only. Its surface gradient is taken in 3D (finite differences of jittered 3D noise) and written into the exact tangent frame the
shader rebuilds from the UVs (cosmos_rigs.js SURF_N: the derivative / cotangent frame, T ~ grad u, B ~ grad v, scaled by 1 / max(|T|, |B|)). Both sides of a UV seam therefore
decode to the same normal. AO, crest curvature and the glow-inlay band are computed on a WELDED copy (UV-split vertices merged by position), so they are continuous across seams too.
Normals are the file's own (custom split normals), which is what the game shades with.

Material classes (slot 0 Armor_Mat, slot 1 Rubber_Mat; the file's mask: R undersuit, G glow; there is no groove channel in the Rook masks):
    White Rook (alabaster / ivory monolith)   armour stone .68-.82 (chiselled grain), undersuit / rubber .74-.82, trim .24-.42 metal .80, glow .50
    Black Rook (obsidian / slate monolith)    armour slate .58-.72 (deep carved relief), undersuit / rubber .62-.72, inlay .22-.38 metal .85, glow .50
    trim / inlay = the band one ring of vertices around the glow lines (inlay frame) + the most convex crests of the armour (bevel edges)
"""
import bpy, bmesh, numpy as np, os, sys, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = 'C:/Users/bokun/Documents/Gambit'
sys.path.insert(0, ROOT + '/tools/blender')
from cx_surface import vnoise, fbm, dilate, check_weights, uv_stats    # noqa: E402  (shared helpers; cx_surface has no top-level side effects)

RAW = ROOT + '/tools/raw_glb/cosmos_raw'; OUT = RAW + '/surface'
N = 1024
CFG = {
    'white_rook': dict(pre='wr', seed=3,
                       slope={'armor': .24, 'suit': .12, 'trim': .07},
                       rough={'armor': (.75, .07), 'suit': (.78, .04), 'trim': (.33, .09), 'glow': (.50, 0)},
                       metal={'trim': .80}, carve=None, crest_q=93),
    'black_rook': dict(pre='br', seed=11,
                       slope={'armor': .34, 'suit': .14, 'trim': .08},
                       rough={'armor': (.65, .07), 'suit': (.67, .05), 'trim': (.30, .08), 'glow': (.50, 0)},
                       metal={'trim': .85}, carve=True, crest_q=93),
}


def load(model):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.import_scene.gltf(filepath=f'{RAW}/{model}_clean.glb')
    body = max((o for o in bpy.data.objects if o.type == 'MESH' and o.vertex_groups), key=lambda o: len(o.data.polygons))
    return body


def welded(me):
    """welded copy: id per vertex (positions rounded to .01 mm), averaged corner normals, adjacency"""
    nv = len(me.vertices); co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    key = np.round(co * 1e5).astype(np.int64); _, wid, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); nw = len(wid)
    lv = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv)
    cn = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', cn); cn = cn.reshape(-1, 3)
    wn = np.zeros((nw, 3), np.float32); np.add.at(wn, inv[lv], cn); wn /= np.maximum(np.linalg.norm(wn, axis=1, keepdims=True), 1e-9)
    wco = co[wid]
    ev = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', ev); ev = inv[ev.reshape(-1, 2)]; ev = ev[ev[:, 0] != ev[:, 1]]
    ev = np.unique(np.sort(ev, 1), axis=0)
    return inv, wco, wn, ev, cn


def ao_welded(o, wco, wn, nray=48, dist=.35, seed=5):
    me = o.data; bm = bmesh.new(); bm.from_mesh(me); bvh = BVHTree.FromBMesh(bm); rng = np.random.default_rng(seed)
    d = rng.normal(size=(nray, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); ao = np.zeros(len(wco), np.float32)
    for i in range(len(wco)):
        n = wn[i]; dd = np.where((d @ n)[:, None] < 0, -d, d); o0 = Vector(wco[i] + n * 1.5e-3); hit = 0.
        for k in range(nray):
            r = bvh.ray_cast(o0, Vector(dd[k]), dist)
            if r[0] is not None: hit += 1. - r[3] / dist * .6
        ao[i] = 1. - hit / nray
    bm.free(); return ao


def curvature(wco, wn, ev):
    """mean normal curvature estimate per welded vertex: > 0 concave, < 0 convex"""
    nw = len(wco); acc = np.zeros(nw, np.float32); cnt = np.zeros(nw, np.float32)
    for a, b in ((0, 1), (1, 0)):
        i, j = ev[:, a], ev[:, b]; dv = wco[j] - wco[i]; l2 = np.maximum((dv * dv).sum(1), 1e-10)
        k = (wn[i] * dv).sum(1) / l2; np.add.at(acc, i, k); np.add.at(cnt, i, 1)
    c = acc / np.maximum(cnt, 1)
    for _ in range(2):                                    # two smoothing passes over the 1-ring
        s = np.zeros(nw, np.float32); np.add.at(s, ev[:, 0], c[ev[:, 1]]); np.add.at(s, ev[:, 1], c[ev[:, 0]]); c = .5 * c + .5 * s / np.maximum(cnt, 1)
    return c


def rasterize(o, cn, fields):
    """per texel: position, interpolated file normal, slot, the per-triangle UV gradients (grad u, grad v, Blender UV space), the interpolated vertex fields and the triangle id"""
    me = o.data; me.calc_loop_triangles(); lt = me.loop_triangles; nt = len(lt)
    tv = np.empty(nt * 3, np.int32); lt.foreach_get('vertices', tv); tv = tv.reshape(-1, 3)
    tl = np.empty(nt * 3, np.int32); lt.foreach_get('loops', tl); tl = tl.reshape(-1, 3)
    pi = np.empty(nt, np.int32); lt.foreach_get('polygon_index', pi)
    sl = np.array([p.material_index for p in me.polygons], np.int32)[pi]
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    nv = len(me.vertices); co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    F = np.stack(fields, 1).astype(np.float32); nf = F.shape[1]
    buf = np.zeros((N, N, 13 + nf), np.float32); cov = np.zeros((N, N), bool); tid = np.full((N, N), -1, np.int32)
    for t in range(nt):
        P = co[tv[t]]; U = uv[tl[t]]
        e1, e2 = P[1] - P[0], P[2] - P[0]; G = np.array([[e1 @ e1, e1 @ e2], [e1 @ e2, e2 @ e2]]); dg = G[0, 0] * G[1, 1] - G[0, 1] ** 2
        if dg < 1e-16: continue
        Gi = np.array([[G[1, 1], -G[0, 1]], [-G[0, 1], G[0, 0]]]) / dg
        du = np.array([U[1, 0] - U[0, 0], U[2, 0] - U[0, 0]]); dv = np.array([U[1, 1] - U[0, 1], U[2, 1] - U[0, 1]])
        a = Gi @ du; gu = a[0] * e1 + a[1] * e2; b = Gi @ dv; gv = b[0] * e1 + b[1] * e2
        A, B, C = U[0] * N, U[1] * N, U[2] * N
        x0 = max(int(math.floor(min(A[0], B[0], C[0]))) - 1, 0); x1 = min(int(math.ceil(max(A[0], B[0], C[0]))) + 1, N - 1); y0 = max(int(math.floor(min(A[1], B[1], C[1]))) - 1, 0); y1 = min(int(math.ceil(max(A[1], B[1], C[1]))) + 1, N - 1)
        if x1 < x0 or y1 < y0: continue
        d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1])
        if abs(d) < 1e-9: continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        w0 = ((B[1] - C[1]) * (xs - C[0]) + (C[0] - B[0]) * (ys - C[1])) / d; w1 = ((C[1] - A[1]) * (xs - C[0]) + (A[0] - C[0]) * (ys - C[1])) / d; w2 = 1 - w0 - w1
        m = (w0 >= -.02) & (w1 >= -.02) & (w2 >= -.02)
        if not m.any(): continue
        W = np.clip(np.stack([w0[m], w1[m], w2[m]], 1), 0, 1); W /= W.sum(1, keepdims=True)
        k = len(W); vals = np.concatenate([W @ P, W @ cn[tl[t]], np.full((k, 1), sl[t], np.float32), np.tile(gu, (k, 1)), np.tile(gv, (k, 1)), W @ F[tv[t]]], 1)
        yy = (ys[m] - .5).astype(int); xx = (xs[m] - .5).astype(int)
        inside = (w0[m] >= 0) & (w1[m] >= 0) & (w2[m] >= 0)            # a texel inside a triangle wins over a neighbour's conservative edge texel
        for sel in (~inside, inside):
            buf[yy[sel], xx[sel]] = vals[sel]; cov[yy[sel], xx[sel]] = True; tid[yy[sel], xx[sel]] = t
    return buf, cov, tid, tv, sl


def mask_rg(model):
    im = next(i for i in bpy.data.images if i.name.startswith(model + '_mask')); w, h = im.size
    a = np.array(im.pixels[:], np.float32).reshape(h, w, 4)
    assert (w, h) == (N, N), f'mask is {w}x{h}'
    return a[..., 0], a[..., 1]


def warp(p, seed):
    return p + .004 * (np.stack([vnoise(p, 40., seed + 1), vnoise(p, 40., seed + 2), vnoise(p, 40., seed + 3)], -1) - .5)


def heights(cls, p, seed, carve):
    """relief shape per class (metres; only the SHAPE matters, each class is then normalised to a target slope). p: (k, 3) positions."""
    q = warp(p, seed)
    if cls == 'armor':
        ch = 1 - np.abs(2 * vnoise(q, 14. if carve else 18., seed + 5) - 1); ch = ch * ch                     # chisel facets: ridged cells, no regular period
        grain = fbm(q, 35., 2, seed + 9)                                                               # 35 + 70 per metre: the atlas has about 3.8 mm per texel, so nothing finer than ~4 texels
        if carve:                                                                                      # obsidian slate: carved cleavage, layered along a warped height
            strata = fbm(q * np.array([5., 5., 19.], np.float32), 1., 3, seed + 13)
            return .45 * ch + .30 * strata + .25 * grain
        return .58 * ch + .42 * grain
    if cls == 'suit':
        return fbm(q, 40., 2, seed + 21)                                                               # fine pebbled rubber / undersuit
    if cls == 'trim':
        return fbm(q, 30., 2, seed + 31)                                                               # trim / inlay: nearly smooth, a long soft ripple
    return np.zeros(len(p), np.float32)


def run(model):
    c = CFG[model]; pre = c['pre']; seed = c['seed']
    o = load(model); me = o.data; print('loaded', model, o.name, 'tris', len(me.polygons))
    check_weights(o); uv_stats(o, 'full')
    inv, wco, wn, ev, cn = welded(me); print('welded vertices', len(wco), 'of', len(me.vertices))
    aoW = ao_welded(o, wco, wn); print('ao welded min/mean', round(float(aoW.min()), 3), round(float(aoW.mean()), 3))
    cvW = curvature(wco, wn, ev)
    mR, mG = mask_rg(model)
    # glow per welded vertex: max mask G over the texels of its triangles (the glow lines are thinner than a triangle), then one ring of graph dilation = the inlay frame
    buf, cov, tid, tv, sl = rasterize(o, cn, [aoW[inv], cvW[inv]])
    print('coverage', round(float(cov.mean()) * 100, 1), '%')
    nt = len(tv); tg = np.zeros(nt, np.float32); m = cov & (mG > .3); np.maximum.at(tg, tid[m], 1.)
    gW = np.zeros(len(wco), np.float32)
    for k in range(3): np.maximum.at(gW, inv[tv[:, k]], tg)
    ring = gW.copy(); np.maximum.at(ring, ev[:, 0], gW[ev[:, 1]]); np.maximum.at(ring, ev[:, 1], gW[ev[:, 0]])
    crestW = (cvW < np.percentile(cvW, 100 - c['crest_q'])).astype(np.float32)                       # most convex crests (bevel edges)
    trimW = np.clip(np.maximum(ring, crestW), 0, 1)
    # interpolate the welded trim field per texel by re-rasterising the per-vertex value (nearest triangle corner weights are already in buf: use barycentric = recompute cheaply)
    buf2, _, _, _, _ = rasterize(o, cn, [trimW[inv]]); trimT = buf2[..., 13]
    pos = buf[..., 0:3]; nrm = buf[..., 3:6]; slot = buf[..., 6]; gu = buf[..., 7:10]; gv = buf[..., 10:13]; aoT = buf[..., 13]
    nrm = nrm / np.maximum(np.linalg.norm(nrm, axis=-1, keepdims=True), 1e-9)
    glow = cov & (mG > .3)
    suit = cov & ~glow & ((slot > .5) | (mR > .5))
    trim = cov & ~glow & ~suit & (trimT > .5)
    armor = cov & ~glow & ~suit & ~trim
    tot = cov.sum()
    for nm, s in (('armor', armor), ('suit/rubber', suit), ('trim/inlay', trim), ('glow', glow)): print('  %-12s share %5.1f%%' % (nm, 100. * s.sum() / tot))
    # 3D surface gradient of the height, per class, normalised to the class's target slope (95th percentile), then written into the shader's tangent frame
    g3 = np.zeros((N, N, 3), np.float32); eps = 8e-4
    for nm, sel in (('armor', armor), ('suit', suit), ('trim', trim)):
        if sel.sum() < 50: continue
        p = pos[sel].astype(np.float32); h0 = heights(nm, p, seed, c['carve'])
        gr = np.stack([(heights(nm, p + np.array(e, np.float32) * eps, seed, c['carve']) - h0) / eps for e in ((1, 0, 0), (0, 1, 0), (0, 0, 1))], -1)
        n_ = nrm[sel]; gs = gr - (gr * n_).sum(1, keepdims=True) * n_
        mag = np.linalg.norm(gs, axis=1); gs *= c['slope'][nm] / max(float(np.percentile(mag, 95)), 1e-9)
        g3[sel] = gs
    npert = nrm - g3; npert /= np.maximum(np.linalg.norm(npert, axis=-1, keepdims=True), 1e-9)
    s = np.maximum(np.linalg.norm(gu, axis=-1), np.linalg.norm(gv, axis=-1))[..., None]; s = np.maximum(s, 1e-12)
    M = np.stack([gu / s, gv / s, nrm], -1)                                                         # columns T', B', N (Blender UV space: the shader's v flip and y flip cancel)
    M[~cov] = np.eye(3); rhs = npert.copy(); rhs[~cov] = (0, 0, 1)
    try: tsn = np.linalg.solve(M, rhs[..., None])[..., 0]
    except np.linalg.LinAlgError:
        Mi = np.linalg.pinv(M); tsn = (Mi @ rhs[..., None])[..., 0]
    bad = ~np.isfinite(tsn).all(-1); tsn[bad] = (0, 0, 1)
    tsn[..., 2] = np.maximum(tsn[..., 2], .2); tsn /= np.linalg.norm(tsn, axis=-1, keepdims=True)
    # round trip: decode as the shader does and compare with the 3D target
    dec = (M @ tsn[..., None])[..., 0]; dec /= np.maximum(np.linalg.norm(dec, axis=-1, keepdims=True), 1e-9)
    err = np.degrees(np.arccos(np.clip((dec * npert).sum(-1), -1, 1)))[cov]
    tilt = np.degrees(np.arccos(np.clip((npert * nrm).sum(-1), -1, 1)))[cov]
    print('normal: tilt p50/p95/max deg', np.round(np.percentile(tilt, [50, 95]), 2), round(float(tilt.max()), 2), '| decode error p99/max deg', round(float(np.percentile(err, 99)), 3), round(float(err.max()), 3), '| degenerate frames', int(bad[cov].sum()))
    # roughness / metal / AO
    rn = vnoise(pos.astype(np.float32), 26., seed + 41) - .5; rn2 = fbm(pos.astype(np.float32), 7., 3, seed + 43) - .5
    rough = np.full((N, N), .75, np.float32); metal = np.zeros((N, N), np.float32)
    for nm, sel in (('armor', armor), ('suit', suit), ('trim', trim), ('glow', glow)):
        mu, sp = c['rough'][nm]; rough[sel] = (mu + sp * (1.4 * rn + .6 * rn2))[sel]
        if nm in c['metal']: metal[sel] = c['metal'][nm]
    rough = np.clip(rough, .05, 1)
    aoO = np.clip(.64 + .36 * np.clip(aoT, 0, 1), 0, 1)
    for nm, sel in (('armor', armor), ('suit/rubber', suit), ('trim/inlay', trim), ('glow', glow)):
        if sel.any(): print('  %-12s rough p5/p50/p95 %s metal %.2f' % (nm, np.round(np.percentile(rough[sel], [5, 50, 95]), 3), float(metal[sel].mean())))
    print('ao p1/p50/p95', np.round(np.percentile(aoO[cov], [1, 50, 95]), 3))
    nimg = tsn * .5 + .5; nimg[~cov] = (.5, .5, 1.); nimg = dilate(nimg, cov, 14); nimg[~cov] = (.5, .5, 1.)
    orm = np.stack([aoO, rough, metal], -1); orm[~cov] = 0; orm = dilate(orm, cov, 14); orm[~cov] = (1, .75, 0)
    os.makedirs(OUT, exist_ok=True)
    for nm, arr in (('nrm', nimg), ('orm', orm)):
        img = bpy.data.images.new(f'{pre}_full_{nm}', N, N, alpha=False, float_buffer=False); img.colorspace_settings.name = 'Non-Color'
        px = np.concatenate([np.clip(arr, 0, 1), np.ones((N, N, 1), np.float32)], -1); img.pixels.foreach_set(px.astype(np.float32).ravel())
        img.filepath_raw = f'{OUT}/{pre}_full_{nm}.png'; img.file_format = 'PNG'; img.save(); print('wrote', img.filepath_raw)
    print('done', model)


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for mdl in (a or ['white_rook', 'black_rook']): run(mdl)
