"""Level 5 Werewolf surface pass (Three-Layer Surface Audit, pilot): bakes a 1024 x 1024 tangent-space normal map and a packed
ORM map (R = ambient occlusion, G = roughness, B = metal) for the Werewolf's single UV atlas, with no change to the mesh.

Run inside Blender (Blender MCP):
    exec(open('C:/.../tools/blender/l5_surface.py').read()); run('full'); run('mobile')
It imports tools/raw_glb/level5_raw/white_queen_werewolf_<tier>_base.glb (the file before any surface pass), bakes, and writes <out>/ww_<tier>_nrm.png, ww_<tier>_orm.png and ww_<tier>_alb.png (the repainted colour atlas).
tools/l5_pack_surface.py then compresses them and writes them into the GLB (normalTexture, occlusionTexture, metallicRoughnessTexture).

What is baked (everything is procedural from the mesh, in the atlas the file already has):
  normal   fur strands + tufts + clumps (line-integral convolution of noise along a per-triangle fur-flow direction: down the body,
           back along the head, outward along the fingers), coarse muscle striations (chest / arms / legs), snarl wrinkles on the muzzle,
           forehead creases (3D stripes, so they cross UV seams), lengthwise ridges on the claws
  rough    fur .72-.88, skin (inner ears, nose, gums, red-tinted texels) .48-.62, claws / teeth .18-.32
  AO       64-ray hemisphere occlusion per vertex (BVH, 0.45 m), interpolated over the triangles: under the jaw, armpits, ribs, crotch
"""
import bpy, bmesh, numpy as np, os, re, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree

N = 1024
ROOT = 'C:/Users/bokun/Documents/Gambit'
OUT = ROOT + '/tools/raw_glb/level5_raw/surface'


def blur(img, sigma):
    """gaussian blur by FFT (wraps at the edges, fine for a texture atlas with a 0 border)"""
    if sigma <= 0: return img
    f = np.fft.fftfreq(img.shape[0])[:, None] ** 2 + np.fft.fftfreq(img.shape[1])[None, :] ** 2
    k = np.exp(-2 * (math.pi * sigma) ** 2 * f)
    if img.ndim == 2: return np.real(np.fft.ifft2(np.fft.fft2(img) * k))
    return np.stack([np.real(np.fft.ifft2(np.fft.fft2(img[..., c]) * k)) for c in range(img.shape[2])], -1)


def lic(noise, flow, length, step=.9):
    """line-integral convolution: average the noise along the flow (both ways) so it streaks along the fur direction"""
    h, w = noise.shape; ys, xs = np.mgrid[0:h, 0:w].astype(np.float32); acc = noise.copy(); cnt = 1
    for sgn in (1, -1):
        x, y = xs.copy(), ys.copy()
        for _ in range(length):
            xi = np.clip(np.rint(x).astype(np.int32), 0, w - 1); yi = np.clip(np.rint(y).astype(np.int32), 0, h - 1)
            fx = flow[yi, xi, 0]; fy = flow[yi, xi, 1]
            x = x + sgn * fx * step; y = y + sgn * fy * step
            xi = np.clip(np.rint(x).astype(np.int32), 0, w - 1); yi = np.clip(np.rint(y).astype(np.int32), 0, h - 1)
            acc += noise[yi, xi]; cnt += 1
    return acc / cnt


def norm01(a, mask=None):
    m = a[mask].mean() if mask is not None and mask.any() else a.mean(); s = a[mask].std() if mask is not None and mask.any() else a.std()
    return (a - m) / max(s, 1e-6)


def dilate(arr, cov, iters=10):
    arr = arr.copy(); cov = cov.copy()
    for _ in range(iters):
        if cov.all(): break
        acc = np.zeros_like(arr); n = np.zeros(cov.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            c = np.roll(cov, (dy, dx), (0, 1)); a = np.roll(arr, (dy, dx), (0, 1))
            acc += a * c[..., None] if arr.ndim == 3 else a * c; n += c
        fill = (~cov) & (n > 0)
        if arr.ndim == 3: arr[fill] = acc[fill] / n[fill][:, None]
        else: arr[fill] = acc[fill] / n[fill]
        cov = cov | fill
    return arr


def load_scene(tier):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.import_scene.gltf(filepath=f'{ROOT}/tools/raw_glb/level5_raw/white_queen_werewolf_{tier}_base.glb')   # the file as it was before any surface pass, so the bake is repeatable
    m = max((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: len(o.data.polygons))
    return m


def vertex_data(m, rng):
    me = m.data; me.calc_loop_triangles(); nv = len(me.vertices); W = np.array(m.matrix_world)
    co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    P = (co @ W[:3, :3].T + W[:3, 3]).astype(np.float32)
    nn = np.empty(nv * 3, np.float32); me.vertex_normals.foreach_get('vector', nn); Nv = nn.reshape(-1, 3) @ W[:3, :3].T; Nv /= np.linalg.norm(Nv, axis=1, keepdims=True) + 1e-9
    names = [g.name for g in m.vertex_groups]
    dom = np.empty(nv, object); wmax = np.zeros(nv, np.float32); wsum = {}
    grp = {n: np.zeros(nv, np.float32) for n in names}
    for v in me.vertices:
        best = ''; bw = 0.
        for g in v.groups:
            gn = names[g.group]; grp[gn][v.index] = g.weight
            if g.weight > bw: bw, best = g.weight, gn
        dom[v.index] = best; wmax[v.index] = bw
    ntri = len(me.loop_triangles); tv = np.empty(ntri * 3, np.int32); tl = np.empty(ntri * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', tv); me.loop_triangles.foreach_get('loops', tl)
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    lv = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv); vuv = np.zeros((nv, 2), np.float32); vuv[lv] = uv
    lum = np.full(nv, .4, np.float32)
    tex = next((n for n in bpy.data.images if n.size[0] >= 1024 and not n.name.startswith('ww_')), None)   # the base file's own colour map (its only image)
    if tex is not None:
        W_, H_ = tex.size; px = np.array(tex.pixels[:], np.float32).reshape(H_, W_, 4); ix = np.clip((vuv[:, 0] * W_).astype(int), 0, W_ - 1); iy = np.clip((vuv[:, 1] * H_).astype(int), 0, H_ - 1); lum = px[iy, ix, :3].mean(1)
    return dict(P=P, N=Nv, dom=dom, grp=grp, tv=tv.reshape(-1, 3), tl=tl.reshape(-1, 3), uv=uv, nv=nv, lum=lum)


def vertex_ao(m, D, rays=64, maxd=.45):
    P, Nv = D['P'], D['N']; dg = bpy.context.evaluated_depsgraph_get(); bvh = BVHTree.FromObject(m, dg)
    rng = np.random.default_rng(7); ao = np.ones(D['nv'], np.float32)
    u = rng.random((rays, 1)); v = rng.random((rays, 1)); r = np.sqrt(u); phi = 2 * math.pi * v
    loc = np.concatenate([r * np.cos(phi), r * np.sin(phi), np.sqrt(1 - u)], 1)   # cosine-weighted hemisphere in the tangent frame (z = normal)
    for i in range(D['nv']):
        n = Nv[i]; a = np.array([1., 0, 0]) if abs(n[0]) < .9 else np.array([0., 1, 0]); t = np.cross(a, n); t /= np.linalg.norm(t); b = np.cross(n, t)
        dirs = loc[:, :1] * t + loc[:, 1:2] * b + loc[:, 2:] * n; o = Vector(P[i] + n * .004); occ = 0.
        for d in dirs:
            hit = bvh.ray_cast(o, Vector(d), maxd)
            if hit[0] is not None: occ += 1. - hit[3] / maxd * .55
        ao[i] = 1. - occ / rays
    return ao


def region_masks(D, ao):
    P, Nv, dom, grp = D['P'], D['N'], D['dom'], D['grp']; nv = D['nv']
    g = lambda *ns: sum((grp[n] for n in ns if n in grp), np.zeros(nv, np.float32))
    head = np.clip(g('head', 'jaw'), 0, 1)
    musc = np.clip(g('chest', 'spine', 'uAL', 'uAR', 'fAL', 'fAR', 'thL', 'thR', 'shL', 'shR'), 0, 1)
    claw = np.zeros(nv, np.float32); skin = np.zeros(nv, np.float32); tooth = np.zeros(nv, np.float32)
    for side, hp in (('L', np.array([.595, -.119, .612])), ('R', np.array([-.595, -.119, .612]))):   # fingers: the farthest quarter of the finger vertices from the wrist (the claws are modelled on the tips of the 'a' / 'b' segments too, so bone names alone miss them)
        fm = np.zeros(nv, np.float32)
        for n in grp:
            if re.match(r'^(fg|thumb)' + side, n): fm = np.maximum(fm, grp[n])
        d = np.linalg.norm(P - hp, axis=1); fing = (fm > .35) & (np.sign(P[:, 0]) == (1 if side == 'L' else -1)) & (P[:, 2] < .60)
        if fing.any():
            dm = np.percentile(d[fing], 98); claw = np.maximum(claw, fing * np.clip((d - (dm - .055)) / .03, 0, 1))
    for n, hs in (('ftL', 1), ('ftR', -1)):   # toe claws: the front end of the foot
        if n in grp:
            fm = (grp[n] > .5) & (np.sign(P[:, 0]) == hs) & (P[:, 2] < .14)
            if fm.any(): ym = P[fm, 1].min(); claw = np.maximum(claw, fm * np.clip((ym + .075 - P[:, 1]) / .03, 0, 1))
    ear = np.clip(g('earL_a', 'earL_b', 'earR_a', 'earR_b'), 0, 1)
    skin = np.maximum(skin, ear * np.clip((-Nv[:, 1] - .15) * 3, 0, 1))   # the inner (front-facing) side of the ear
    nose = (P[:, 1] < -.40) & (P[:, 2] > 1.55) & (P[:, 2] < 1.76) & (np.abs(P[:, 0]) < .09) & (Nv[:, 1] < -.3)
    skin = np.maximum(skin, nose.astype(np.float32))
    mouth = (P[:, 1] < -.27) & (P[:, 2] > 1.48) & (P[:, 2] < 1.72) & (np.abs(P[:, 0]) < .15)
    lum = D['lum']; tooth = (mouth & (lum > .55) & (np.abs(P[:, 0]) < .11)).astype(np.float32)
    skin = np.maximum(skin, (mouth & (lum < .30)).astype(np.float32) * .7)   # the dark inside of the mouth: gums / tongue
    return dict(head=head, musc=musc, claw=np.maximum(claw, tooth), skin=skin, ear=ear, nose=nose.astype(np.float32), mouth=mouth.astype(np.float32), tooth=tooth, claws_only=claw)


def flow_vectors(D, R):
    """3D fur flow per vertex: down the body, back along the head, outward along the fingers"""
    P, Nv, nv = D['P'], D['N'], D['nv']; grp = D['grp']
    f = np.tile(np.array([0, .12, -1.], np.float32), (nv, 1))
    h = R['head'][:, None]; f = f * (1 - h) + np.array([0, .9, -.3], np.float32) * h
    for side, hp in (('L', np.array([.595, -.12, .61])), ('R', np.array([-.595, -.12, .61]))):   # fingers: radiate from the wrist
        m = np.zeros(nv, np.float32)
        for n in grp:
            if re.match(r'^(fg|thumb)' + side, n): m = np.maximum(m, grp[n])
        rad = P - hp; rad /= np.linalg.norm(rad, axis=1, keepdims=True) + 1e-9; f = f * (1 - m[:, None]) + rad * m[:, None]
    return f


def rasterize(D, R, ao, flow, res_=N, extra=None):
    tv, tl, uvl, P, Nv = D['tv'], D['tl'], D['uv'], D['P'], D['N']
    nx_ = 0 if extra is None else extra.shape[1]; ch = 3 + 3 + 6 + 2 + nx_   # pos, normal, [ao, skin, claw, musc, head, mouth], uvdir, extras
    buf = np.zeros((res_, res_, ch), np.float32); cov = np.zeros((res_, res_), bool)
    vattr = np.stack([ao, R['skin'], R['claw'], R['musc'], R['head'], R['mouth']], 1).astype(np.float32)
    for t in range(len(tv)):
        a, b, c = tv[t]; uv = uvl[tl[t]] * res_   # pixel space (v up)
        p0, p1, p2 = P[a], P[b], P[c]; e1, e2 = p1 - p0, p2 - p0; n = np.cross(e1, e2); nl = np.linalg.norm(n)
        if nl < 1e-12: continue
        n = n / nl; d1, d2 = uv[1] - uv[0], uv[2] - uv[0]
        den = d1[0] * d2[1] - d1[1] * d2[0]
        if abs(den) < 1e-9: continue
        x0, x1 = int(np.floor(uv[:, 0].min() - .5)), int(np.ceil(uv[:, 0].max() + .5)); y0, y1 = int(np.floor(uv[:, 1].min() - .5)), int(np.ceil(uv[:, 1].max() + .5))
        x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, res_ - 1), min(y1, res_ - 1)
        if x1 < x0 or y1 < y0: continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        q = np.stack([gx - uv[0, 0], gy - uv[0, 1]], -1)
        l1 = (q[..., 0] * d2[1] - q[..., 1] * d2[0]) / den; l2 = (q[..., 1] * d1[0] - q[..., 0] * d1[1]) / den; l0 = 1 - l1 - l2
        ins = (l0 >= -.03) & (l1 >= -.03) & (l2 >= -.03)
        if not ins.any(): continue
        L = np.stack([l0, l1, l2], -1)[ins]   # (k,3)
        # per-corner fur-flow, projected on this triangle's plane, converted to uv-pixel direction through the triangle's jacobian
        fc = []
        for vi in (a, b, c):
            ff = flow[vi] - n * np.dot(flow[vi], n); ll = np.linalg.norm(ff); ff = ff / ll if ll > 1e-6 else (e1 / (np.linalg.norm(e1) + 1e-9))
            M = np.stack([e1, e2], 1); sol = np.linalg.lstsq(M, ff, rcond=None)[0]; du = sol[0] * d1 + sol[1] * d2; dl = np.linalg.norm(du); fc.append(du / dl if dl > 1e-9 else np.array([0, 1.]))
        fc = np.array(fc)
        parts = [L @ P[[a, b, c]], L @ Nv[[a, b, c]], L @ vattr[[a, b, c]], L @ fc]
        if extra is not None: parts.append(L @ extra[[a, b, c]])
        vals = np.concatenate(parts, 1)
        yy, xx = np.nonzero(ins); buf[y0 + yy, x0 + xx] = vals; cov[y0 + yy, x0 + xx] = True
    return buf, cov


def bake(tier):
    m = load_scene(tier); rng = np.random.default_rng(11 if tier == 'full' else 12)
    D = vertex_data(m, rng); print('verts', D['nv'], 'tris', len(D['tv']))
    ao = vertex_ao(m, D, 64 if tier == 'full' else 48); print('ao min/mean', ao.min(), ao.mean())
    R = region_masks(D, ao); flow = flow_vectors(D, R)
    for k in ('head', 'musc', 'claw', 'skin', 'ear', 'nose', 'mouth'): print(' mask', k, int((R[k] > .5).sum()))
    buf, cov = rasterize(D, R, ao, flow); print('coverage', round(float(cov.mean()) * 100, 1), '%')
    pos = buf[..., 0:3]; aoT, skinT, clawT, muscT, headT, mouthT = [buf[..., 6 + i] for i in range(6)]; fl = buf[..., 12:14].copy(); fl[~cov] = (0, 1)
    # ---- height field ----
    r = np.random.default_rng(3)
    w0 = r.standard_normal((N, N)).astype(np.float32)
    fine = norm01(lic(blur(w0, .6), fl, 7), cov)                        # single strands (about 1 cm long)
    clump = norm01(lic(blur(r.standard_normal((N, N)).astype(np.float32), 2.6), fl, 28), cov)   # tufts / clumps (long streaks, not round blobs)
    stri = norm01(lic(blur(r.standard_normal((N, N)).astype(np.float32), 4.5), fl, 30), cov)    # muscle striations
    sharp = norm01(lic((blur(r.standard_normal((N, N)).astype(np.float32), .8) > .5).astype(np.float32), fl, 12), cov)   # crisp ridges for claws
    furK = (1 - np.clip(skinT * .75 + clawT, 0, 1))
    H = (.5 * fine + .55 * clump) * furK + .8 * stri * np.clip(muscT, 0, 1) * (1 - headT) * furK + 1.3 * sharp * np.clip(clawT, 0, 1) + .2 * fine * skinT
    # creases in 3D so they cross uv seams: concentric snarl wrinkles on the muzzle, horizontal creases on the forehead
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
    nz = blur(r.standard_normal((N, N)).astype(np.float32), 5); nz = nz / (nz.std() + 1e-6)
    nose_d = np.sqrt(x ** 2 + (y + .50) ** 2 + (z - 1.66) ** 2)
    snarl = np.clip(1 - np.abs(nose_d - .13) / .13, 0, 1) * (y < -.28) * (z > 1.60)
    H += 2.0 * snarl * np.abs(np.sin(nose_d * 150 + 1.4 * nz)) ** .7 * headT
    fore = np.clip((z - 1.70) / .05, 0, 1) * (y > -.30) * (y < -.02) * headT * np.clip((.17 - np.abs(x)) / .05, 0, 1)
    H += 1.4 * fore * np.abs(np.sin(z * 95 + 1.2 * nz)) ** .8
    H[~cov] = 0; H = dilate(H[..., None], cov, 12)[..., 0]; Hs = blur(H, .5)
    gy, gx = np.gradient(Hs)   # axis0 = v (up), axis1 = u
    k = .55; nxy = np.stack([-gx * k, -gy * k], -1); nrm = np.concatenate([nxy, np.ones((N, N, 1), np.float32)], -1); nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    nrm_img = nrm * .5 + .5
    print('normal slope p50/p95', float(np.percentile(np.hypot(nxy[..., 0], nxy[..., 1])[cov], 50)), float(np.percentile(np.hypot(nxy[..., 0], nxy[..., 1])[cov], 95)))
    # ---- roughness ----
    gl = norm01(blur(r.standard_normal((N, N)).astype(np.float32), 1.2), cov); gl = np.clip(.5 + .22 * gl, 0, 1)
    rf = .72 + .16 * gl                                   # fur: matte to soft
    rs = .48 + .14 * gl                                   # skin: slight satin
    rc = .18 + .14 * gl                                   # claws / teeth: crisp
    sk = np.clip(skinT + (mouthT * .6), 0, 1); cl = np.clip(clawT, 0, 1)
    rough = rf * (1 - sk) + rs * sk; rough = rough * (1 - cl) + rc * cl
    # ---- AO (subtle: remap so the deepest crevices reach ~.45) ----
    aoO = np.clip(.45 + .55 * np.clip((aoT - .35) / .65, 0, 1), 0, 1); aoO = blur(aoO, 1.0)
    orm = np.stack([aoO, rough, np.zeros_like(rough)], -1)
    nrm_img[~cov] = (.5, .5, 1.); nrm_img = dilate(nrm_img, cov, 12); orm[~cov] = 0; orm = dilate(orm, cov, 12); orm[~cov] = (1, .8, 0)
    os.makedirs(OUT, exist_ok=True)
    for nm, arr in (('nrm', nrm_img), ('orm', orm)):
        img = bpy.data.images.new(f'ww_{tier}_{nm}', N, N, alpha=False, float_buffer=False); img.colorspace_settings.name = 'Non-Color'
        px = np.concatenate([np.clip(arr, 0, 1), np.ones((N, N, 1), np.float32)], -1); img.pixels.foreach_set(px.astype(np.float32).ravel()); img.filepath_raw = f'{OUT}/ww_{tier}_{nm}.png'; img.file_format = 'PNG'; img.save()
    # debug: the masks, for a visual check on the model
    me = m.data; col = me.color_attributes.new('dbg', 'FLOAT_COLOR', 'POINT'); dbg = np.stack([R['claw'], R['skin'], R['head'] * .25 + R['musc'] * .25, np.ones(D['nv'])], 1).astype(np.float32); col.data.foreach_set('color', dbg.ravel())
    return dict(m=m, D=D, R=R, ao=ao, cov=cov, flow=flow)


def vnoise(p, f, seed=0):
    """3D value noise in [0, 1] at points p (..., 3), lattice frequency f (trilinear, smoothstep): continuous across uv seams"""
    q = p * f; i = np.floor(q); fr = q - i; fr = fr * fr * (3 - 2 * fr); out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                v = np.sin((i[..., 0] + dx) * 127.1 + (i[..., 1] + dy) * 311.7 + (i[..., 2] + dz) * 74.7 + seed * 17.3) * 43758.5453; v = v - np.floor(v)
                w = (fr[..., 0] if dx else 1 - fr[..., 0]) * (fr[..., 1] if dy else 1 - fr[..., 1]) * (fr[..., 2] if dz else 1 - fr[..., 2]); out = out + w * v
    return out


def hexc(h): return np.array([int(h[i:i + 2], 16) / 255. for i in (1, 3, 5)], np.float32)


def ramp(t, stops):
    """piecewise-linear colour ramp: stops = [(t, '#rrggbb'), ...]"""
    t = np.clip(t, 0, 1); out = np.zeros(t.shape + (3,), np.float32)
    for (t0, c0), (t1, c1) in zip(stops[:-1], stops[1:]):
        m = (t >= t0) & (t <= t1); k = ((t - t0) / (t1 - t0))[..., None]; out = np.where(m[..., None], hexc(c0) * (1 - k) + hexc(c1) * k, out)
    return out


def albedo(tier, D, R, flow):
    """Replaces the patchwork colour atlas with a continuous stylised fur colour that is a function of the 3D position and normal (so it flows over uv seams):
       deep charcoal-slate on the spine, shoulders, outer limbs and paws, ash grey / silver-brown on the chest, under the muzzle and the inner thighs,
       painted strand streaks along the fur flow, a dark wet nose pad, warm muted inner ears and mouth, ivory claws and teeth. No AO is baked in (the game applies the AO map)."""
    n = 2048 if tier == 'full' else 1024; s = n / 1024.
    ex = np.stack([R['nose'], R['ear'] * np.clip((-D['N'][:, 1] - .15) * 3, 0, 1), (R['mouth'] * (D['lum'] < .30)).astype(np.float32), R['tooth'], R['claws_only']], 1).astype(np.float32)
    buf, cov = rasterize(D, R, np.ones(D['nv'], np.float32), flow, n, ex); print('albedo raster', n, 'coverage', round(float(cov.mean()) * 100, 1), '%')
    pos = buf[..., 0:3]; nr = buf[..., 3:6]; skinT, clawT, muscT, headT, mouthT = [buf[..., 7 + i] for i in range(5)]; fl = buf[..., 12:14].copy(); fl[~cov] = (0, 1)
    nose, ear, mdark, tooth, claws = [buf[..., 14 + i] for i in range(5)]
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]; nx, ny, nz = nr[..., 0], nr[..., 1], nr[..., 2]
    # --- value: 0 = deep charcoal-slate, 1 = ash grey / silver-brown ---
    inner = np.clip(-np.sign(x) * nx, 0, 1) * np.clip((z - .25) / .2, 0, 1) * (z < 1.1)                       # inner thighs and arms face the body centre line
    light = .50 * np.clip(-ny, 0, 1) + .60 * np.clip(-nz, 0, 1) - .38 * np.clip(nz, 0, 1) - .30 * np.clip(ny, 0, 1) + .26 + .55 * inner
    light += .22 * headT * np.clip(-nz, 0, 1)                                                                     # the under-muzzle / throat
    paws = np.clip((.16 - z) / .08, 0, 1) + np.clip((np.abs(x) - .48) / .06, 0, 1) * np.clip((.60 - z) / .10, 0, 1)   # feet and hands stay dark
    low = vnoise(pos, 2.2, 1); mid = vnoise(pos, 7., 2); hi = vnoise(pos, 22., 3)
    t = light + .30 * (low - .5) + .20 * (mid - .5) + .07 * (hi - .5) - .55 * np.clip(paws, 0, 1)
    t = np.clip(t, 0, 1)
    # painted strands along the fur flow (the same direction field as the normal map)
    r = np.random.default_rng(5); w0 = blur(r.standard_normal((n, n)).astype(np.float32), .7 * s)
    strand = norm01(lic(w0, fl, int(10 * s)), cov); strand2 = norm01(lic(blur(r.standard_normal((n, n)).astype(np.float32), 2.4 * s), fl, int(24 * s)), cov)
    t = np.clip(t + .07 * strand * (1 - .6 * clawT) + .035 * strand2, 0, 1)
    col = ramp(t, [(0., '#363c44'), (.45, '#5d6168'), (.75, '#8e8d8b'), (1., '#b3aa9a')])
    # --- material zones, each with a soft edge ---
    def zone(c, m, sig):
        nonlocal col; w = np.clip(blur(np.clip(m, 0, 1), sig * s), 0, 1)[..., None]; col = col * (1 - w) + c * w
    zone(hexc('#6e5048') , ear, 1.6)                                                                              # inner ears: warm, muted
    zone(hexc('#4d2c2d'), mdark, 1.4)                                                                             # the inside of the mouth
    zone(hexc('#d4cbb4'), claws, .9)                                                                              # claws: bone
    zone(hexc('#e8e1cb'), tooth, .7)                                                                              # teeth: ivory
    zone(hexc('#17120f'), nose, 1.6)                                                                              # the nose pad: dark, wet
    col = col * (1 + .05 * (vnoise(pos, 40., 4) - .5))[..., None]                                                 # a little tooth in the colour
    col[~cov] = 0; col = dilate(col, cov, 12); col[~cov] = hexc('#5d6168')
    img = bpy.data.images.new(f'ww_{tier}_alb', n, n, alpha=False, float_buffer=False); img.colorspace_settings.name = 'Non-Color'
    px = np.concatenate([np.clip(col, 0, 1), np.ones((n, n, 1), np.float32)], -1).astype(np.float32); img.pixels.foreach_set(px.ravel()); img.filepath_raw = f'{OUT}/ww_{tier}_alb.png'; img.file_format = 'PNG'; img.save()
    print('albedo mean colour', np.round(col[cov].mean(0), 3), 'value p5/p95', np.round(np.percentile(col[cov].mean(1), [5, 95]), 3))


def run(tier, with_albedo=True):
    res = bake(tier)
    if with_albedo: albedo(tier, res['D'], res['R'], res['flow'])
    print('done', tier); return res
