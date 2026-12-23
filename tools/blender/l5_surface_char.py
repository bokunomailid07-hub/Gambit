"""Level 5 surface pass for the clothed characters (Three-Layer Surface Audit, batch 1: Vampire and White King).
The same pipeline as the Werewolf (tools/blender/l5_surface.py, which this file loads for its helpers), with no change to the mesh:

Run inside Blender (Blender MCP):
    exec(open('C:/.../tools/blender/l5_surface_char.py').read()); run('vampire', 'full'); run('white_king', 'mobile')
Input   tools/raw_glb/level5_raw/<id>_<tier>_base.glb   (the file before any surface pass)
Output  tools/raw_glb/level5_raw/surface/<pre>_<tier>_{alb,nrm,orm}.png   (pre: vp = Vampire, wk = King), packed into the GLB by tools/l5_pack_surface.py

Albedo   The sheet-projected atlas is a patchwork of hard-edged cells (grey and white cells inside a red coat, black splotches on a white one).
         Each body texel is classified from its old colour (coat / lining / dark cloth / skin / neutral), the classes are VOTED in 3D (a voxel grid over the surface positions, so
         a stray cell is out-voted by its neighbours and the result is continuous over uv seams), and the surface is re-coloured from a per-class palette driven by 3D value
         noise (patches, long vertical folds, wear). The head (face, hair, the forehead and chin skin painted earlier) keeps its colour. No AO is baked into the colour.
Normal   cloth: twill weave with a warped frequency, long vertical folds, leather grain (Vampire coat); hair strands along the flow; the face stays smooth. Amplitudes are jittered by 3D noise so no regular stripes show.
Rough    Vampire: coat leather .64-.80, dark cloth .74-.86, skin .48-.62, hair .60-.76.  King: coat fabric .72-.88, dark cloth .74-.88, skin .48-.62, hair .60-.76.
         (Buckles, chain, claws and shades are separate meshes with their own metal / glossy materials; the atlas carries no metal.)
AO       64-ray (48 on Mobile) per-vertex occlusion, half-strength in the game.
"""
import bpy, numpy as np, os, math, colorsys
ROOT = 'C:/Users/bokun/Documents/Gambit'
exec(open(ROOT + '/tools/blender/l5_surface.py').read())   # blur, lic, norm01, dilate, vertex_data, vertex_ao, rasterize, vnoise, hexc, ramp
OUT = ROOT + '/tools/raw_glb/level5_raw/surface'

CH = {
    'vampire':    dict(pre='vp', glb='vampire',    classes=['red', 'plum', 'dark', 'skin', 'neutral'], reliable=[1, 1, 1, 0, 0]),
    'white_king': dict(pre='wk', glb='white_king', classes=['light', 'dark', 'skin', 'mid'],          reliable=[1, 1, 1, 0]),
    'guitarist':  dict(pre='gt', glb='guitarist',  classes=['light', 'dark', 'denim', 'leather', 'skin', 'mid'], reliable=[1, 1, 1, 1, 1, 0]),
    'violinist':  dict(pre='vl', glb='violinist',  classes=['light', 'dark', 'cloth', 'skin', 'mid'],            reliable=[1, 1, 1, 1, 0]),
}


def load_char(cid, tier):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    for im in list(bpy.data.images): bpy.data.images.remove(im)
    bpy.ops.import_scene.gltf(filepath=f"{ROOT}/tools/raw_glb/level5_raw/{CH[cid]['glb']}_{tier}_base.glb")
    return max((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: len(o.data.polygons))


def atlas_pixels(m):
    """the body's own colour atlas as display-space rgb, (n, n, 3), row 0 = v 0"""
    mat = m.data.materials[0]; tex = next(n.image for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and n.image.size[0] >= 1024)
    w, h = tex.size; px = np.array(tex.pixels[:], np.float32).reshape(h, w, 4)[..., :3]
    return np.clip(px, 0, 1), w   # a byte image: the pixels are the stored (display-space) values already


def classify(rgb, cid):
    """class index per texel from the old colour (display space)"""
    mx = rgb.max(-1); mn = rgb.min(-1); S = np.where(mx > 1e-4, (mx - mn) / np.maximum(mx, 1e-4), 0); V = mx
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    hue = np.degrees(np.arctan2(np.sqrt(3) * (g - b), 2 * r - g - b)) % 360
    out = np.zeros(rgb.shape[:2], np.int32)
    if cid == 'vampire':   # red 0, plum 1, dark 2, skin 3, neutral 4
        red = (S > .38) & ((hue < 25) | (hue > 335)) & (V > .22); plum = (S > .28) & (hue > 255) & (hue <= 335) & (V > .12)
        dark = V < .24; skin = (S >= .08) & (S < .42) & (V > .55) & (hue > 5) & (hue < 60)
        out[:] = 4; out[skin] = 3; out[(V < .46) & (S < .30)] = 2; out[dark] = 2; out[plum] = 1; out[red] = 0   # dark greys are the black shirt, belt and trousers seen through the projection; only bright greys are artefacts
    elif cid == 'guitarist':   # light 0, dark 1, denim 2, leather 3, skin 4, mid 5
        out[:] = 5; out[(V > .62) & (S < .2)] = 0; out[(S > .12) & (hue > 5) & (hue < 55) & (V < .5) & (V >= .2)] = 3; out[(S > .15) & (S < .55) & (V > .5) & (hue > 5) & (hue < 45)] = 4
        out[(S > .14) & (hue > 195) & (hue < 260) & (V >= .2)] = 2; out[V < .26] = 1
    elif cid == 'violinist':   # light 0, dark 1, cloth 2, skin 3, mid 4
        out[:] = 4; out[(V >= .24) & (V <= .6) & (S < .3)] = 2; out[(V > .6) & (S < .22)] = 0; out[(S > .15) & (S < .55) & (V > .5) & (hue > 5) & (hue < 45)] = 3; out[V < .24] = 1
    else:                  # light 0, dark 1, skin 2, mid 3
        dark = V < .30; light = (V > .66) & (S < .22); skin = (S > .10) & (S < .45) & (V > .45) & (hue > 5) & (hue < 60)
        out[:] = 3; out[light] = 0; out[skin] = 2; out[dark] = 1
    return out


def vote(pos, cov, cls, nc, reliable, vs=.02, s1=1.0, s2=3.0, sharp=1.6, src=None):
    """class probabilities per texel from a 3D vote of the reliable texels (voxel grid over the surface, gaussian blurred)"""
    P = pos[cov]; mn = P.min(0) - 4 * vs; sz = np.ceil((P.max(0) + 4 * vs - mn) / vs).astype(int) + 1
    idx = np.floor((P - mn) / vs).astype(int); G = np.zeros((nc,) + tuple(sz), np.float32); c = cls[cov]; ok = np.ones(len(c), bool) if src is None else src[cov]   # src: the texels that may vote (the head's greys are hair and skin, not garments)
    for k in range(nc):
        if reliable[k]: np.add.at(G[k], (idx[(c == k) & ok, 0], idx[(c == k) & ok, 1], idx[(c == k) & ok, 2]), 1.)
    def gb(a, s):
        f = np.fft.fftfreq(a.shape[0])[:, None, None] ** 2 + np.fft.fftfreq(a.shape[1])[None, :, None] ** 2 + np.fft.fftfreq(a.shape[2])[None, None, :] ** 2
        return np.real(np.fft.ifftn(np.fft.fftn(a) * np.exp(-2 * (math.pi * s) ** 2 * f)))
    B1 = np.stack([gb(G[k], s1) for k in range(nc)]); B2 = np.stack([gb(G[k], s2) for k in range(nc)])
    s1v = B1.sum(0); B = np.where(s1v > .05, B1, B2); B = np.maximum(B, 0)
    pr = B[:, idx[:, 0], idx[:, 1], idx[:, 2]].T; pr = np.power(pr / np.maximum(pr.sum(1, keepdims=True), 1e-6), sharp); pr = pr / np.maximum(pr.sum(1, keepdims=True), 1e-6)   # sharpened: a cluster of a few cm survives, single stray cells do not
    out = np.zeros(cov.shape + (nc,), np.float32); out[cov] = pr; return out


def smoothstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def paint(cid, ctx):
    """returns albedo (n, n, 3), roughness (n, n), height (n, n) from the class probabilities and 3D noise"""
    pos, nr, cov, pr, headT, hairT, fl, n, s = ctx['pos'], ctx['nr'], ctx['cov'], ctx['pr'], ctx['head'], ctx['hair'], ctx['flow'], ctx['n'], ctx['n'] / 1024.
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]; nx, ny, nz = nr[..., 0], nr[..., 1], nr[..., 2]
    low = vnoise(pos, 2.4, 1); mid = vnoise(pos, 7., 2); hi = vnoise(pos, 26., 3)
    st = pos * np.array([5., 5., 1.4], np.float32); fold = vnoise(st, 1., 4) * .6 + vnoise(st * 2.1, 1., 5) * .4          # long vertical folds (stretched along z)
    ridge = 1 - np.abs(2 * vnoise(st * 1.3, 1., 6) - 1)                                                                     # crease lines
    wear = vnoise(pos, 4.2, 7)
    r = np.random.default_rng(9); w0 = r.standard_normal((n, n)).astype(np.float32)
    strand = norm01(lic(blur(w0, .7 * s), fl, int(9 * s)), cov); jit = .75 + .5 * vnoise(pos, 9., 8)                          # jitter so the streaks have no regular period
    light = .10 * np.clip(-ny, 0, 1) + .08 * np.clip(nz, 0, 1) - .05 * np.clip(-nz, 0, 1)
    if cid == 'vampire':
        t = .52 + .34 * (fold - .5) * 2 * .55 + .22 * (low - .5) + .10 * (mid - .5) + light + .10 * (wear - .5)
        red = ramp(t, [(0., '#3a0a11'), (.40, '#6e121b'), (.68, '#99192a'), (1., '#c23a46')])   # deep gothic crimson, mid-tones lifted so the coat separates from the dark board
        red = red * (1 - .16 * np.clip(ridge - .55, 0, 1) * 2.2)[..., None]                                                   # darker creases in the leather
        plum = ramp(.5 + .6 * (fold - .5) + light * 1.6 + .2 * (low - .5), [(0., '#32122f'), (.5, '#552451'), (1., '#7a3a74')])   # the lining: a rich, muted violet
        dark = ramp(.45 + .45 * (fold - .5) + .3 * (low - .5) + light * 1.3, [(0., '#0d0d10'), (1., '#2b2b31')])
        skin = ramp(.5 + .5 * (mid - .5), [(0., '#8e7f78'), (1., '#b6a59c')])
        neu = dark
        cols = [red, plum, dark, skin, neu]
        rough_c = [.66 + .14 * (wear - .5) + .06 * (hi - .5), .78 + .08 * (mid - .5), .80 + .06 * (mid - .5), .55 + .06 * (mid - .5), .8 + 0 * mid]
    elif cid == 'white_king':
        t = .58 + .30 * (fold - .5) * 2 * .6 + .16 * (low - .5) + .08 * (mid - .5) + light * 1.4 + .06 * (wear - .5)
        coat = ramp(t, [(0., '#767c86'), (.45, '#a9aeb7'), (.8, '#cdd1d8'), (1., '#e2e5ea')])
        coat = coat * (1 - .10 * np.clip(ridge - .55, 0, 1) * 2.2)[..., None]
        dark = ramp(.45 + .45 * (fold - .5) + .3 * (low - .5) + light, [(0., '#121318'), (1., '#2d2f36')])
        skin = ramp(.5 + .5 * (mid - .5), [(0., '#9d8b7f'), (1., '#c4b3a5')])
        trou = ramp(.5 + .5 * (fold - .5) + .3 * (low - .5) + light, [(0., '#1f2230'), (.5, '#2f3445'), (1., '#454b60')])   # charcoal-slate / dark indigo
        cols = [coat, dark, skin, coat, trou]
        rough_c = [.80 + .10 * (fold - .5) + .05 * (hi - .5), .81 + .06 * (mid - .5), .55 + .06 * (mid - .5), .80 + 0 * mid, .79 + .07 * (mid - .5)]
    elif cid == 'guitarist':   # light 0 (shirt), dark 1 (leather jacket, boots), denim 2, leather 3 (straps, brown boots), skin 4, mid 5
        lt = ramp(.55 + .30 * (fold - .5) + .16 * (low - .5) + light * 1.4, [(0., '#7a7f88'), (.5, '#aeb2ba'), (1., '#d6d9de')])
        jk = ramp(.45 + .45 * (fold - .5) + .3 * (low - .5) + light * 1.3 + .1 * (wear - .5), [(0., '#0c0c0f'), (1., '#2b2b31')])
        jk = jk * (1 + .22 * np.clip(ridge - .6, 0, 1) * 2.5)[..., None]                                                      # worn creases catch a little light
        dn = ramp(.5 + .5 * (fold - .5) + .35 * (low - .5) + .25 * (wear - .5) + light, [(0., '#1b2434'), (.5, '#2f4160'), (1., '#4d6488')])
        lea = ramp(.5 + .5 * (fold - .5) + light, [(0., '#22170f'), (1., '#4a3524')])
        skin = ramp(.5 + .5 * (mid - .5), [(0., '#9a7f6e'), (1., '#c9ab98')])
        cols = [lt, jk, dn, lea, skin, jk]
        rough_c = [.78 + .08 * (fold - .5), .55 + .07 * (wear - .5) + .04 * (hi - .5), .80 + .06 * (mid - .5), .55 + .06 * (mid - .5), .55 + .06 * (mid - .5), .55 + 0 * mid]
    elif cid == 'violinist':   # light 0 (shirt, vest), dark 1 (coat), cloth 2 (trousers, grey panels), skin 3, mid 4
        lt = ramp(.55 + .30 * (fold - .5) + .16 * (low - .5) + light * 1.4, [(0., '#8f8a80'), (.5, '#bdb8ad'), (1., '#e0dbd0')])
        co = ramp(.45 + .50 * (fold - .5) + .3 * (low - .5) + light * 1.5, [(0., '#16161b'), (1., '#3b3b43')])   # lifted: the coat has to read against the dark board
        cl = ramp(.45 + .5 * (fold - .5) + .3 * (low - .5) + light * 1.3, [(0., '#2e2d30'), (.5, '#4c4b4d'), (1., '#706f6f')])
        skin = ramp(.5 + .5 * (mid - .5), [(0., '#9d8b7f'), (1., '#c9b6a6')])
        cols = [lt, co, cl, skin, co]
        rough_c = [.76 + .08 * (fold - .5), .80 + .06 * (mid - .5), .80 + .06 * (mid - .5), .55 + .06 * (mid - .5), .80 + 0 * mid]
    alb = sum(pr[..., k:k + 1] * cols[k] for k in range(len(cols))); rough = sum(pr[..., k] * rough_c[k] for k in range(len(cols)))
    # ---- height: cloth twill weave (warped period), long folds, leather grain, hair strands; the face stays smooth ----
    gx, gy = np.meshgrid(np.arange(n, dtype=np.float32), np.arange(n, dtype=np.float32)); wf = 1.6 / s * (1 + .35 * (vnoise(pos, 5., 11) - .5))
    weave = np.sin((gx + 3 * mid) * wf * 3.1) * np.sin((gy + 3 * low) * wf * 3.1) + .5 * np.sin((gx + gy) * wf * 2.2 + 4 * hi)
    grain = norm01(blur(r.standard_normal((n, n)).astype(np.float32), .9 * s), cov)
    folds = (fold - .5) * 2 + .8 * ridge
    WV, GR, FD, SP, PL = {'vampire': (.35, 1, 1.1, .65, pr[..., 0]), 'white_king': (.60, 0, 2.1, 0., pr[..., 0] + pr[..., 3]), 'guitarist': (.40, 1, 1.5, .55, pr[..., 1]), 'violinist': (.55, 0, 1.7, 0., pr[..., 1])}[cid]   # weave amplitude, leather grain on / off, fold amplitude, how much the grain class suppresses the weave, the grain class probability
    twill = np.sin((gx + gy) * wf * 2.7 + 3 * mid + 2 * hi) * .9                                                        # denim: a diagonal twill
    H = (WV * weave * jit * (1 - PL * SP) + .55 * GR * grain * PL + FD * folds * (1 + .4 * (low - .5)) + .30 * strand * jit)
    if cid == 'guitarist': H = H + .55 * twill * pr[..., 2] * jit
    H = H * (1 - headT) + (1.0 * strand * jit) * hairT * headT          # the head: smooth skin, strands only on the hair
    H = H * np.where(headT > .55, np.where(hairT > .3, 1., .12), 1.)
    return alb, rough, H


def run(cid, tier):
    m = load_char(cid, tier); rng = np.random.default_rng(21); cfg = CH[cid]
    D = vertex_data(m, rng); nv = D['nv']; n = 2048 if tier == 'full' else 1024; print(cid, tier, 'verts', nv, 'tris', len(D['tv']))
    ao = vertex_ao(m, D, 64 if tier == 'full' else 48); print('ao min/mean', float(ao.min()), float(ao.mean()))
    grp = D['grp']; head = np.clip(sum((grp[k] for k in grp if k in ('head', 'neck_head', 'jaw')), np.zeros(nv, np.float32)), 0, 1)
    me = m.data; hair = np.zeros(nv, np.float32)
    if '_HAIR' in me.attributes:
        a = np.empty(nv, np.float32); me.attributes['_HAIR'].data.foreach_get('value', a); hair = a
    hand = np.zeros(nv, np.float32)
    for k in grp:
        if k.startswith(('hand', 'fg', 'thumb')): hand = np.maximum(hand, grp[k])
    R = dict(head=head, skin=np.zeros(nv, np.float32), claw=np.zeros(nv, np.float32), musc=np.zeros(nv, np.float32), mouth=np.zeros(nv, np.float32))
    flow = np.tile(np.array([0, .1, -1.], np.float32), (nv, 1))
    buf, cov = rasterize(D, R, ao, flow, n, np.stack([hair, hand], 1)); print('coverage', round(float(cov.mean()) * 100, 1), '%')
    pos = buf[..., 0:3]; nr = buf[..., 3:6]; aoT = buf[..., 6]; headT = buf[..., 10]; fl = buf[..., 12:14].copy(); fl[~cov] = (0, 1); hairT = buf[..., 14]; handT = buf[..., 15]
    old, w = atlas_pixels(m); assert w == n, (w, n)
    cls = classify(old, cid); zt = pos[..., 2]
    if cid == 'vampire': cls[(zt < .27) & np.isin(cls, (3, 4))] = 2; cls[(handT > .5) & (headT < .5)] = 2        # boots and gloves are black: the grey cells there are projection artefacts
    elif cid == 'guitarist':   # the grey 'mid' cells follow the garment layout by height: boots, jeans, jacket, shirt
        cls[(cls == 5) & (zt < .25)] = 1; cls[(cls == 5) & (zt >= .25) & (zt < .8)] = 2; cls[(cls == 5) & (zt >= .8) & (zt < 1.25)] = 1; cls[(cls == 5) & (zt >= 1.25)] = 1
        cls[(cls == 0) & (headT < .5) & (hairT < .3) & (old.max(-1) < .78)] = 1   # below the head (the long hair is brighter and carries the hair mask, so it is spared) the 'light' cells are projection smears: the shirt reads black in the game, so only the hair (kept by the head blend) stays pale
    elif cid == 'violinist': cls[cls == 4] = 1
    else: cls[(cls == 1) & (zt >= .24)] = 0; cls[zt < .24] = 1;   # dark cells above the boots are projection smears (they read as stains on the coat and trousers): only the boots stay black
    if cid == 'white_king': cls[(handT > .5) & (headT < .5) & (cls == 3)] = 0                                      # the King's boots are black; mid-grey on the hands reads as the coat sleeve
    nc = len(cfg['classes']); print('old classes', {cfg['classes'][k]: round(float((cls[cov] == k).mean()) * 100, 1) for k in range(nc)})
    pr = vote(pos, cov, cls, nc, cfg['reliable'], .02 if tier == 'full' else .025, src=headT < .5); print('voted', {cfg['classes'][k]: round(float(pr[cov][:, k].mean()) * 100, 1) for k in range(nc)})
    if cid == 'vampire':   # the lining: the coat's inward-facing surfaces (inner lapels, collar interior, the inside of the skirt), found from the surface normals against the torso axis
        band = cov & (zt > .9) & (zt < 1.25) & (headT < .5); xc, yc = pos[band][:, 0].mean(), pos[band][:, 1].mean()
        rx = pos[..., 0] - xc; ry = pos[..., 1] - yc; rr = np.hypot(rx, ry) + 1e-6; inward = -(nr[..., 0] * rx + nr[..., 1] * ry) / rr
        lin = smoothstep(.25, .60, inward) * smoothstep(.07, .13, rr) * smoothstep(.30, .45, zt) * (1 - smoothstep(1.35, 1.5, zt)) * (headT < .5)
        take = np.clip(lin, 0, 1) * pr[..., 0]; pr[..., 1] += take; pr[..., 0] -= take; print('lining share of the body', round(float(pr[cov][:, 1].mean()) * 100, 1), '%')
    elif cid == 'white_king':   # the King's trousers: seen through the front opening of the coat, below the waist, near the centre line and behind the coat's front plane (position and height, not colour)
        xc = pos[cov & (zt > .5) & (zt < 1.0)][:, 0].mean()
        tr = smoothstep(.20, .15, np.abs(pos[..., 0] - xc)) * smoothstep(-.17, -.12, pos[..., 1]) * smoothstep(.22, .30, zt) * (1 - smoothstep(.82, .95, zt)) * (headT < .5)
        tr = np.clip(tr, 0, 1)[..., None]; pr = np.concatenate([pr * (1 - tr), tr], -1); print('trouser share of the body', round(float(pr[cov][:, 4].mean()) * 100, 1), '%')
    ctx = dict(pos=pos, nr=nr, cov=cov, pr=pr, head=headT, hair=hairT, flow=fl, n=n)
    alb, rough, H = paint(cid, ctx)
    # the head keeps its colour (face, hair, forehead / chin skin painted earlier); a soft edge to the body repaint
    wh = smoothstep(.35, .75, headT)[..., None]; alb = alb * (1 - wh) + old * wh
    hs = ((old.max(-1) - old.min(-1)) / np.maximum(old.max(-1), 1e-4)); skinish = (hs < .35) & (old.max(-1) > .5) & (hairT < .3)
    rough = np.where(headT > .55, np.where(skinish, .48 + .14 * vnoise(pos, 30., 3), .60 + .16 * vnoise(pos, 18., 4)), rough)
    s = n / 1024.; H[~cov] = 0; H = dilate(H[..., None], cov, 12)[..., 0]; Hs = blur(H, .5 * s)
    gy, gx = np.gradient(Hs); k = .42 * (1.0 if tier == 'full' else 1.15) * {'white_king': 1.75, 'vampire': 1.25, 'guitarist': 1.3, 'violinist': 1.5}[cid]   # the features scale with the atlas size, so the per-pixel slope is multiplied back by s below (the same relief on both tiers)
    nxy = np.stack([-gx * k * s * 1.0, -gy * k * s * 1.0], -1); nrm = np.concatenate([nxy, np.ones((n, n, 1), np.float32)], -1); nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True); nrm_img = nrm * .5 + .5
    print('normal slope p50/p95', float(np.percentile(np.hypot(nxy[..., 0], nxy[..., 1])[cov], 50)), float(np.percentile(np.hypot(nxy[..., 0], nxy[..., 1])[cov], 95)))
    aoO = np.clip(.45 + .55 * np.clip((aoT - .35) / .65, 0, 1), 0, 1); aoO = blur(aoO, 1.0 * s)
    orm = np.stack([aoO, np.clip(rough, .05, 1), np.zeros_like(rough)], -1)
    alb = np.clip(alb, 0, 1); alb[~cov] = 0; alb = dilate(alb, cov, 12); alb[~cov] = alb[cov].mean(0)
    nrm_img[~cov] = (.5, .5, 1.); nrm_img = dilate(nrm_img, cov, 12); orm[~cov] = 0; orm = dilate(orm, cov, 12); orm[~cov] = (1, .8, 0)
    os.makedirs(OUT, exist_ok=True); pre = cfg['pre']
    for nm, arr, size in (('alb', alb, n), ('nrm', nrm_img, n), ('orm', orm, n)):
        img = bpy.data.images.new(f'{pre}_{tier}_{nm}', size, size, alpha=False, float_buffer=False); img.colorspace_settings.name = 'Non-Color'
        px = np.concatenate([np.clip(arr, 0, 1), np.ones((size, size, 1), np.float32)], -1); img.pixels.foreach_set(px.astype(np.float32).ravel()); img.filepath_raw = f'{OUT}/{pre}_{tier}_{nm}.png'; img.file_format = 'PNG'; img.save()
    print('albedo mean', np.round(alb[cov].mean(0), 3), 'rough p5/p95', np.round(np.percentile(rough[cov], [5, 95]), 3), 'done', cid, tier)


# ---------------------------------------------------------------------------------------------------------------------------------------------------
# Batch 3: the Devil and the Angel.  Their bodies carry vertex colours only (no uv, no atlas), so the pass first unwraps the body (Smart UV Project), bakes the
# vertex colours into a colour atlas (with 3D-noise modulation so the flat painted zones gain patches, folds and wear), and bakes the normal and ORM maps from the
# same classes.  The per-triangle uv is saved next to the maps; tools/l5_pack_surface.py splits the body's vertices on it (the triangles stay the same), drops
# COLOR_0 (the colours now live in the atlas) and writes the three maps.
#   Devil : crimson leather .48-.64, gunmetal plates satin .44-.56, charcoal trench cloth .72-.86, helmet / horns kept as painted.
#   Angel : silver plates and ivory visor satin .48-.62, charcoal cloth .72-.88; the albedo keeps its restrained values (no lift).
# ---------------------------------------------------------------------------------------------------------------------------------------------------
CH['devil'] = dict(pre='dv', glb='devil'); CH['angel'] = dict(pre='an', glb='angel')
CH['wizard_light'] = dict(pre='wl', glb='wizard_light'); CH['wizard_dark'] = dict(pre='wd', glb='wizard_dark'); CH['white_pawn'] = dict(pre='wp', glb='white_pawn')   # batch 4: vertex colours only, like the Devil and the Angel
DA_TH = {'angel': (.34, .48), 'wizard_light': (.55, .68), 'wizard_dark': (.50, .62), 'white_pawn': (.52, .66)}   # (display-space values) the band that separates the trim / hardware (the 'plate' class) from the cloth
DA_RC = {'devil': .66, 'angel': .66, 'wizard_light': .60, 'wizard_dark': .64, 'white_pawn': .60}   # the cloth roughness (a surface-map material has no satin sheen, so the dark cloth needs a roughness the lobe still catches)
DA_RH = {'devil': .50, 'angel': .50, 'wizard_light': .80, 'wizard_dark': .80, 'white_pawn': .52}   # the head: the wizards' leather mask and hood are strictly matte (.68-.92)


def unwrap_if_needed(m):
    """Smart UV Project on a COPY with welded vertices (the file splits vertices at every hard edge, which leaves ~1000 tiny islands of 1-4 triangles whose tangent
    frames are unusable); the unwrapped uv is copied back to the original corners (same polygons, same loop order)."""
    me = m.data
    if len(me.uv_layers): return False
    dup = m.copy(); dup.data = me.copy(); bpy.context.collection.objects.link(dup)
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = dup; dup.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.uv.smart_project(angle_limit=math.radians(100), island_margin=.003, scale_to_bounds=True); bpy.ops.object.mode_set(mode='OBJECT')
    def corner_pos(mm):   # (polygons, 3, 3): the position of every corner, rounded to 1 mm, in loop order (the file is a plain triangle list)
        lv_ = np.empty(len(mm.loops), np.int32); mm.loops.foreach_get('vertex_index', lv_); co_ = np.empty(len(mm.vertices) * 3, np.float32); mm.vertices.foreach_get('co', co_)
        return np.round(co_.reshape(-1, 3)[lv_].reshape(-1, 3, 3), 3)
    pd = corner_pos(dup.data); po = corner_pos(me); uvd = np.empty(len(dup.data.loops) * 2, np.float32); dup.data.uv_layers[0].data.foreach_get('uv', uvd); uvd = uvd.reshape(-1, 3, 2)
    tab = {}   # (the welded copy lost its degenerate and duplicate faces, so the polygons are matched by their corner positions)
    for i in range(len(pd)):
        for k in range(3): tab[(tuple(pd[i, (k + 1) % 3]), tuple(pd[i, (k + 2) % 3]), tuple(pd[i, k]))] = uvd[i, k]
    uvo = np.zeros((len(po), 3, 2), np.float32); miss = 0
    for i in range(len(po)):
        for k in range(3):
            u = tab.get((tuple(po[i, (k + 1) % 3]), tuple(po[i, (k + 2) % 3]), tuple(po[i, k])))
            if u is None: miss += 1
            else: uvo[i, k] = u
    print('welded polygons', len(pd), 'of', len(po), '; corners without a uv', miss)
    L = me.uv_layers.new(name='UVMap'); L.data.foreach_set('uv', uvo.reshape(-1))
    print('unwrapped copy: vertices', len(me.vertices), '-> welded', len(dup.data.vertices))
    bpy.data.objects.remove(dup, do_unlink=True); return True


def lin2srgb(c): c = np.clip(c, 0, 1); return np.where(c <= .0031308, 12.92 * c, 1.055 * np.power(np.maximum(c, 1e-9), 1 / 2.4) - .055)


def head_of(D, nv): g = D['grp']; return np.clip(sum((g[k] for k in g if k in ('head', 'neck_head', 'jaw')), np.zeros(nv, np.float32)), 0, 1)


def da_fields(pos):
    low = vnoise(pos, 2.4, 1); mid = vnoise(pos, 7., 2); hi = vnoise(pos, 26., 3)
    st = pos * np.array([5., 5., 1.4], np.float32); fold = vnoise(st, 1., 4) * .6 + vnoise(st * 2.1, 1., 5) * .4; ridge = 1 - np.abs(2 * vnoise(st * 1.3, 1., 6) - 1); wear = vnoise(pos, 4.2, 7)
    return low, mid, hi, fold, ridge, wear


def da_weights(cid, old):
    mx = old.max(-1); mn = old.min(-1); S = np.where(mx > 1e-4, (mx - mn) / np.maximum(mx, 1e-4), 0); V = mx
    r_, g_, b_ = old[..., 0], old[..., 1], old[..., 2]; hue = np.degrees(np.arctan2(np.sqrt(3) * (g_ - b_), 2 * r_ - g_ - b_)) % 360
    if cid == 'devil':
        redh = 1 - smoothstep(18., 34., np.minimum(hue, 360 - hue)); cr = smoothstep(.26, .42, S) * redh * smoothstep(.10, .20, V); pl = smoothstep(.22, .31, V) * (1 - cr)
    else:
        cr = np.zeros_like(V); pl = smoothstep(*DA_TH[cid], V)
    return pl, cr, np.clip(1 - pl - cr, 0, 1)


DA_AMP = {'devil': dict(pl=(.10, .08, .24, .0), cr=(.14, .16, .10, .22), cl=(.12, .22, .10, .18)), 'angel': dict(pl=(.06, .05, .12, .0), cl=(.10, .18, .06, .15), cr=(0, 0, 0, 0)),
         'wizard_light': dict(pl=(.06, .05, .10, .0), cl=(.10, .20, .06, .16), cr=(0, 0, 0, 0)), 'wizard_dark': dict(pl=(.06, .05, .10, .0), cl=(.10, .22, .06, .18), cr=(0, 0, 0, 0)),
         'white_pawn': dict(pl=(.08, .06, .14, .0), cl=(.12, .20, .08, .16), cr=(0, 0, 0, 0))}


def da_vertex_albedo(cid, D, vc, vcs, headv):
    """the painted colours with patches, long folds, crease darkening and wear (3D noise, so no seams and no regular period); the helmet / mask / horns keep their colour"""
    pos = D['P']; low, mid, hi, fold, ridge, wear = da_fields(pos); pl, cr, cl = da_weights(cid, vcs); A = DA_AMP[cid]
    def mod(a): return 1 + a[0] * (low - .5) * 2 + a[1] * (fold - .5) * 2 + a[2] * (wear - .5) * 2 + a[2] * .4 * (hi - .5) * 2 - a[3] * np.clip(ridge - .55, 0, 1) * 2.2
    mm = pl * mod(A['pl']) + cr * mod(A['cr']) + cl * mod(A['cl']); wh = smoothstep(.35, .75, headv); mm = mm / max(float(mm.mean()), .5); mm = mm * (1 - wh) + wh   # the gain is normalised: the modulation redistributes the brightness, it does not darken the figure
    print('vertex albedo: mean gain', round(float(mm.mean()), 3), 'plate/crimson/cloth vertices', [int((x > .5).sum()) for x in (pl, cr, cl)])
    return np.clip(vc * mm[:, None], 0, 1)


def run_da(cid, tier):
    m = load_char(cid, tier); cfg = CH[cid]; pre = cfg['pre']; rng = np.random.default_rng(31)
    print(cid, tier, 'unwrapped' if unwrap_if_needed(m) else 'has uv')
    me = m.data; me.calc_loop_triangles(); nv = len(me.vertices); nl = len(me.loops); npoly = len(me.polygons)
    ls = np.empty(npoly, np.int32); me.polygons.foreach_get('loop_start', ls); tot = np.empty(npoly, np.int32); me.polygons.foreach_get('loop_total', tot)
    assert (tot == 3).all() and (ls == np.arange(npoly) * 3).all(), 'the body is not a plain triangle list'
    lv = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', lv); uvl = np.empty(nl * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uvl)
    os.makedirs(OUT, exist_ok=True); np.savez(f'{OUT}/{pre}_{tier}_uv.npz', tri_v=lv.reshape(-1, 3), tri_uv=uvl.reshape(-1, 3, 2))
    ca = me.color_attributes[0]; arr = np.empty(len(ca.data) * 4, np.float32); ca.data.foreach_get('color', arr); arr = arr.reshape(-1, 4)[:, :3]
    if ca.domain == 'CORNER': vc = np.zeros((nv, 3), np.float32); vc[lv] = arr
    else: vc = arr.copy()
    vcs = lin2srgb(vc).astype(np.float32)                    # the game reads COLOR_0 as linear: the atlas stores its sRGB encoding, which the texture decode undoes
    D = vertex_data(m, rng); n = 2048 if tier == 'full' else 1024; print('verts', nv, 'tris', len(D['tv']), 'colour attribute', ca.name, ca.domain)
    vc_mod = da_vertex_albedo(cid, D, vc, vcs, head_of(D, nv))   # the albedo stays in the vertex colours (an atlas of this unwrap bleeds into its many islands); the noise is baked per vertex
    np.savez(f'{OUT}/{pre}_{tier}_uv.npz', tri_v=lv.reshape(-1, 3), tri_uv=uvl.reshape(-1, 3, 2), vc_new=vc_mod.astype(np.float32))
    ao = vertex_ao(m, D, 64 if tier == 'full' else 48); grp = D['grp']; print('groups', sorted(grp)[:40])
    head = np.clip(sum((grp[k] for k in grp if k in ('head', 'neck_head', 'jaw')), np.zeros(nv, np.float32)), 0, 1)
    R = dict(head=head, skin=np.zeros(nv, np.float32), claw=np.zeros(nv, np.float32), musc=np.zeros(nv, np.float32), mouth=np.zeros(nv, np.float32))
    flow = np.tile(np.array([0, .1, -1.], np.float32), (nv, 1)); zero = np.zeros(nv, np.float32)
    buf, cov = rasterize(D, R, ao, flow, n, np.stack([zero, zero, vcs[:, 0], vcs[:, 1], vcs[:, 2]], 1)); print('coverage', round(float(cov.mean()) * 100, 1), '%')
    pos = buf[..., 0:3]; nr = buf[..., 3:6]; aoT = buf[..., 6]; headT = buf[..., 10]; old = np.clip(buf[..., 16:19], 0, 1)
    pl, cr, cl = da_weights(cid, old); low, mid, hi, fold, ridge, wear = da_fields(pos); s = n / 1024.   # (the colours stay in the vertex colours; the atlas pixels only read the classes back)
    rough = (pl * (.48 + .10 * (wear - .5) + .04 * (hi - .5)) if cid == 'devil' else pl * (.50 + .08 * (wear - .5) + .03 * (hi - .5))) + cr * (.56 + .07 * (wear - .5) + .04 * (hi - .5)) + cl * (DA_RC[cid] + .06 * (mid - .5))   # looser than the .72-.86 asked for: the old satin sheen is gone for a surface-map material, and at .80 the cloth of these two dark figures goes pure black in the moonlight
    rough = np.where(headT > .55, DA_RH[cid] + .06 * (mid - .5), rough)
    gx_, gy_ = np.meshgrid(np.arange(n, dtype=np.float32), np.arange(n, dtype=np.float32)); wf = 1.6 / s * (1 + .35 * (vnoise(pos, 5., 11) - .5))
    weave = np.sin((gx_ + 3 * mid) * wf * 3.1) * np.sin((gy_ + 3 * low) * wf * 3.1) + .5 * np.sin((gx_ + gy_) * wf * 2.2 + 4 * hi)
    r9 = np.random.default_rng(9); grain = norm01(blur(r9.standard_normal((n, n)).astype(np.float32), .9 * s), cov); jit = .75 + .5 * vnoise(pos, 9., 8)
    folds = (fold - .5) * 2 + .8 * ridge
    H = cl * (.50 * weave * jit + 1.8 * folds * (1 + .4 * (low - .5))) + cr * (.60 * grain + 1.5 * folds) + pl * (.45 * (hi - .5) * 2 + .5 * folds + .35 * (wear - .5) * 2)
    H = H * (1 - .85 * headT)
    H[~cov] = 0; H = dilate(H[..., None], cov, 12)[..., 0]; Hs = blur(H, .5 * s)
    gy, gx = np.gradient(Hs); k = .42 * (1.0 if tier == 'full' else 1.15) * 1.3
    nxy = np.stack([-gx * k * s, -gy * k * s], -1); nrm = np.concatenate([nxy, np.ones((n, n, 1), np.float32)], -1); nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True); nrm_img = nrm * .5 + .5
    print('normal slope p50/p95', float(np.percentile(np.hypot(nxy[..., 0], nxy[..., 1])[cov], 50)), float(np.percentile(np.hypot(nxy[..., 0], nxy[..., 1])[cov], 95)))
    aoF = KN_AO.get(cid, .68); aoO = blur(np.clip(aoF + (1 - aoF) * np.clip((aoT - .35) / .65, 0, 1), 0, 1), 1.0 * s)   # softer than the other characters (the AO floor per character: KN_AO for the Knights, .68 otherwise): the dark figures are crushed by the moonlit board
    metal = np.zeros_like(rough)
    if cid in KN_AO: rough, metal = kn_rough_metal(cid, old, rough, headT, low, mid, hi, wear, ridge)
    orm = np.stack([aoO, np.clip(rough, .05, 1), np.clip(metal, 0, 1)], -1)
    nrm_img[~cov] = (.5, .5, 1.); nrm_img = dilate(nrm_img, cov, 12); orm[~cov] = 0; orm = dilate(orm, cov, 12); orm[~cov] = (1, .8, 0)
    for nm, a2, size in (('nrm', nrm_img, n), ('orm', orm, n)):
        img = bpy.data.images.new(f'{pre}_{tier}_{nm}', size, size, alpha=False, float_buffer=False); img.colorspace_settings.name = 'Non-Color'
        px = np.concatenate([np.clip(a2, 0, 1), np.ones((size, size, 1), np.float32)], -1); img.pixels.foreach_set(px.astype(np.float32).ravel()); img.filepath_raw = f'{OUT}/{pre}_{tier}_{nm}.png'; img.file_format = 'PNG'; img.save()
    print('class shares plate/crimson/cloth', [round(float(x[cov].mean()) * 100, 1) for x in (pl, cr, cl)], 'rough p5/p95', np.round(np.percentile(rough[cov], [5, 95]), 3), 'done', cid, tier)


# ---------------------------------------------------------------------------------------------------------------------------------------------------
# Batch 5: the Knights (vertex colours only, like batch 3 / 4: the run_da path above, plus a metal channel).
#   White Knight (wn): cracked white ceramic plate matte .70-.82, dark titanium joints / trim metal .85 at .28-.38, the orange magma seams .55 (they glow from the vertex colours).
#   Black Knight (bn): carbon-titanium plate .55-.68 with chipped metallic edges .26-.36 (wear noise on the plate's ridges and the light frost-rimmed edges), coat cloth .66-.74.
#   Soft AO floors: .65 White, .68 Black (half strength in the game).
# ---------------------------------------------------------------------------------------------------------------------------------------------------
CH['white_knight'] = dict(pre='wn', glb='white_knight'); CH['black_knight'] = dict(pre='bn', glb='black_knight')
DA_TH.update({'white_knight': (.42, .58), 'black_knight': (.15, .26)}); DA_RC.update({'white_knight': .34, 'black_knight': .70}); DA_RH.update({'white_knight': .74, 'black_knight': .60})
DA_AMP.update({'white_knight': dict(pl=(.06, .03, .16, .0), cl=(.08, .06, .14, .10), cr=(0, 0, 0, 0)), 'black_knight': dict(pl=(.08, .04, .16, .0), cl=(.10, .18, .08, .16), cr=(0, 0, 0, 0))})
KN_AO = {'white_knight': .65, 'black_knight': .68}


def kn_rough_metal(cid, old, rough0, headT, low, mid, hi, wear, ridge):
    mx = old.max(-1); mn = old.min(-1); S = np.where(mx > 1e-4, (mx - mn) / np.maximum(mx, 1e-4), 0); V = mx
    r_, g_, b_ = old[..., 0], old[..., 1], old[..., 2]; hue = np.degrees(np.arctan2(np.sqrt(3) * (g_ - b_), 2 * r_ - g_ - b_)) % 360
    pl = smoothstep(*DA_TH[cid], V)
    if cid == 'white_knight':
        seam = smoothstep(.35, .55, S) * (1 - smoothstep(28., 48., np.abs(hue - 25.))) * smoothstep(.35, .55, V)   # the orange magma seams
        trim = np.clip((1 - pl) * (1 - seam), 0, 1); plate = np.clip(pl * (1 - seam), 0, 1)
        rough = plate * (.76 + .05 * (wear - .5) * 2 + .02 * (hi - .5)) + trim * (.33 + .04 * (wear - .5) * 2) + seam * .55
        metal = trim * .85
    else:
        chip = smoothstep(.62, .80, wear * .6 + ridge * .4) * pl + smoothstep(.30, .42, V) * .8   # worn ridges and the light frost-rimmed edges
        chip = np.clip(chip, 0, 1); plate = np.clip(pl - chip, 0, 1); cloth = np.clip(1 - pl, 0, 1) * (1 - chip)
        rough = plate * (.615 + .055 * (wear - .5) * 2 + .02 * (hi - .5)) + chip * (.31 + .04 * (mid - .5) * 2) + cloth * (.70 + .04 * (mid - .5) * 2)
        metal = chip * .8
    rough = np.where(headT > .55, DA_RH[cid] + .05 * (mid - .5), rough); metal = np.where(headT > .55, metal * (.5 if cid == 'black_knight' else 1), metal)
    return rough.astype(np.float32), metal.astype(np.float32)
