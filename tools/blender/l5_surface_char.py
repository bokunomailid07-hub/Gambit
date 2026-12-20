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
