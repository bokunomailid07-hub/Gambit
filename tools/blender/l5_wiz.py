"""Void Gambit - Level 5, the Light Wizard (wizard_light) and the Dark Wizard (wizard_dark): "no-face" leather-mask casters. Loaded by l5_pipeline.py (exec'd into its globals, like l5_da.py).

   run_wiz('wizard_light') / run_wiz('wizard_dark')  ->  play/assets/l5/<id>_full.glb and <id>_mobile.glb

   Input : tools/raw_glb/level5_raw/<id>_raw.glb (Hunyuan3D from the front crop, wand painted out) and tools/raw_glb/inputs/level5/crops/<id>_front_clean.png
   What the sculpt gives: the hooded blank head, the robe / cloak, the belt and pouches. What the pipeline does to it (stage by stage, see run_wiz):
     1 clean     : floating islands deleted, the sculpt's wand stub and fused hands cut off at the wrist and the holes closed
     2 pose      : the arms are re-posed BEFORE skinning (as the King's elbow tuck, but larger): both forearms come in near the chest, the elbows close to the flank; the sculpt's extended arm is the CAST pose of the game
     3 hood      : the invented wide flare at the back of the hood / collar is pulled in
     4 hem (Dark): the thin hanging strips of the hem are thickened (voxel remesh of the lower robe) into one solid tapered mass with thick pointed tongues, _SKIRT weighted; he hovers, there are no legs
     5 hands     : a parametric hand (palm + four fingers + thumb, finger bones fgS0..3_a/b/c and thumbS_a/b as the Vampire's) per side, skinned to the finger bones; the wand is a separate prop on the right hand (bone handR, weight 1.0)
     6 mask      : leather colours projected from the sheet (matte), two emissive eye slits on the head bone (weight 1.0)
   Rest pose: forearms held at the chest. play/js/l5_wiz.js writes the cast / idle / walk poses as ROTATIONS of the joints about world axes (glbSync applies them on top of the file's rest)."""
WIZ_H = {'wizard_light': 1.92, 'wizard_dark': 1.95}; BODY_H.update(WIZ_H)
TRIS_WIZ = {'wizard_light': {'full': dict(body=15200, hand=900, wand=300), 'mobile': dict(body=4750, hand=300, wand=120)},
            'wizard_dark': {'full': dict(body=15200, hand=900, wand=300), 'mobile': dict(body=4750, hand=300, wand=120)}}
CFG.update({'wizard_light': dict(raw='wizard_light', crop='wizard_light_front_clean.png', tris=None), 'wizard_dark': dict(raw='wizard_dark', crop='wizard_dark_front_clean.png', tris=None)})
WIZ_COL = dict(eye_wizard_light='#bff6ff', eye_wizard_dark='#ff1a2a', wand_light='#3a2a1e', wand_dark='#d9d5c3')
# hand centres of the sculpt (x, z) read off its front view, per side (+x = the character's LEFT); the depth is measured from the mesh
WIZ_HANDS = {'wizard_light': {'L': (.38, .95), 'R': (-.35, 1.42)}, 'wizard_dark': {'L': (.37, 1.36), 'R': (-.27, 1.28)}}
WIZ_REST = {'L': dict(el=(.04, .02, -1.0), fo=(-.30, -.75, .60)), 'R': dict(el=(-.04, .02, -1.0), fo=(.30, -.75, .60))}   # (elbow direction from the shoulder, forearm direction from the elbow) of the chest-held rest pose, as (x, y, z) with +x = the character's left


def _unit(v): v = np.asarray(v, float); return v / (np.linalg.norm(v) + 1e-12)


def _rot_axis(co, o, ax, ang):
    """rotate points co about the axis (unit ax through o) by ang radians (Rodrigues)"""
    ax = _unit(ax); p = co - o; c, s = math.cos(ang), math.sin(ang)
    return o + p * c + np.cross(ax, p) * s + ax * (p @ ax)[:, None] * (1 - c)


def _rot_between(co, o, a, b, w=None):
    """rotate points about o by the rotation taking direction a to direction b; w (per point, 0..1) blends it in"""
    a, b = _unit(a), _unit(b); ax = np.cross(a, b); n = np.linalg.norm(ax)
    if n < 1e-6: return co.copy()
    ang = math.atan2(n, float(a @ b)); R = _rot_axis(co, o, ax / n, ang)
    return R if w is None else co + (R - co) * w[:, None]


def wiz_arm_chain(co, who, k):
    """per side: shoulder S (the rig's), hand centre H (from the sheet position + the mesh's own depth), wrist Wr and the elbow E by two-bone IK (pole: down and back). Returns {side: dict(S, E, Wr, H, L1, L2)}."""
    J = joint_table(k); out = {}
    for s_, sd in (('L', 1), ('R', -1)):
        S = np.array(J['uA' + s_], float); hx, hz = WIZ_HANDS[who][s_]
        m = (np.abs(co[:, 0] - hx) < .09) & (np.abs(co[:, 2] - hz) < .09) & (co[:, 1] < .0)
        ys = co[m][:, 1]; hy = float(np.percentile(ys, 8)) + .05 if m.sum() > 50 else -.12                      # the hand is a lump about 10 cm deep: take its centre from the front-most skin
        H = np.array([hx, hy, hz]); Wr = H - _unit(H - S) * .075                                                 # the sculpt's arms are shorter than the rig's (stocky Hunyuan proportions): the elbow is taken from the MEASURED shoulder -> wrist span
        E = S + (Wr - S) * .52 + np.array([0, 0, -.018]); L1 = float(np.linalg.norm(E - S)); L2 = float(np.linalg.norm(Wr - E))
        out[s_] = dict(S=S, E=E, Wr=Wr, H=H, L1=L1, L2=L2)
    return out


def wiz_cut_hands(o, ch, free=.16):
    """delete the sculpt's hand (and the fused wand stub) beyond each wrist: vertices within `free` of the hand centre and past the wrist plane; the boundary loops that remain are closed with a fan"""
    co = np.array([v.co for v in o.data.vertices]); kill = np.zeros(len(co), bool)
    for s_ in 'LR':
        c = ch[s_]; fd = _unit(c['H'] - c['E']); kill |= (np.linalg.norm(co - c['H'], axis=1) < free) & (((co - c['Wr']) @ fd) > -.012)
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.nonzero(kill)[0]], context='VERTS')
    nb = len([e for e in bm.edges if e.is_boundary]); bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=64); bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(o.data); bm.free(); o.data.update(); log('wizard hands cut:', int(kill.sum()), 'vertices, boundary edges', nb)


def wiz_repose(co, ch, who):
    """bake the chest-held rest pose into the geometry (rotate the sleeve about the shoulder, then the forearm about the elbow, blended over the elbow); the torso and the cloak are not touched. Returns the new points and the posed chain."""
    out = co.copy(); pose = {}
    for s_, sd in (('L', 1), ('R', -1)):
        c = ch[s_]; S, E, Wr = c['S'], c['E'], c['Wr']; R = WIZ_REST[s_]
        fl = float(np.linalg.norm(Wr - E)); E1 = S + _unit(R['el']) * c['L1']; W1 = E1 + _unit(R['fo']) * fl
        d = np.minimum(seg_dist(co, S, E), seg_dist(co, E, Wr + _unit(Wr - E) * .05)); w = smooth_step((.105 - d) / .04)
        w = w * np.maximum(smooth_step((co[:, 0] * sd - .19) / .035), smooth_step(((co - E) @ _unit(Wr - E) + .02) / .06))     # the upper arm only outboard of the torso flank, the forearm wherever it is
        U = _rot_between(co, S, E - S, E1 - S); fd0 = _unit(Wr - E); fd_u = _unit(_rot_between(np.array([E + fd0]), S, E - S, E1 - S)[0] - E1)
        t = (co - E) @ fd0; wf = smooth_step((t + .05) / .10)[:, None]
        F = _rot_between(U, E1, fd_u, W1 - E1); out += w[:, None] * ((1 - wf) * (U - co) + wf * (F - co))
        pose[s_] = dict(S=S, E=E1, Wr=W1, H=W1 + _unit(R['fo']) * .075, L1=c['L1'], L2=c['L2'])
    return out, pose


# ------------------------------------------------------------------------------------------------ cleaning
def wiz_islands(o, minv=1500):
    """delete every connected piece of fewer than minv vertices (the hand cut leaves a few fragments, the Dark sculpt floats 34 hem shreds)"""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); seen = set(); kill = []
    for v in bm.verts:
        if v.index in seen: continue
        st = [v]; seen.add(v.index); comp = []
        while st:
            a = st.pop(); comp.append(a)
            for e in a.link_edges:
                w = e.other_vert(a)
                if w.index not in seen: seen.add(w.index); st.append(w)
        if len(comp) < minv: kill += comp
    bmesh.ops.delete(bm, geom=kill, context='VERTS'); bm.to_mesh(o.data); bm.free(); o.data.update(); log('wizard islands removed:', len(kill), 'vertices')


def wiz_hood_trim(co, who):
    """the invented brim-like flare at the back of the hood / collar: behind the head axis, between the shoulders and the crown, the surface is pulled forward toward the head (smooth falloff)"""
    z = co[:, 2]; out = co.copy(); top = float(co[np.abs(co[:, 0]) < .12][:, 2].max())
    hm = (z > top - .45) & (np.abs(co[:, 0]) < .30); cy = float(np.median(co[(z > top - .20) & (np.abs(co[:, 0]) < .12)][:, 1]))
    back = cy + .10                                                                                  # the head's own back surface is about 10 cm behind its centre
    wz = smooth_step((z - (top - .42)) / .06) * smooth_step((top - .03 - z) / .08); wx = smooth_step((.28 - np.abs(co[:, 0])) / .08)
    over = np.maximum(co[:, 1] - back, 0.0) * wz * wx * hm; out[:, 1] -= over * .72
    log('wizard hood trim: moved', int((over > .004).sum()), 'vertices, max', round(float(over.max()), 3)); return out


def wiz_lean(co, J, k):
    """the Dark sculpt leans forward: the torso / head joints follow the mesh's own centre line (median depth of the central slab at the joint's height)"""
    J = dict(J)
    for b in ('hips', 'spine', 'chest', 'neck', 'head'):
        x, y, z = J[b]; m = (np.abs(co[:, 2] - z) < .05) & (np.abs(co[:, 0]) < .14) & (co[:, 1] < .12)
        if m.sum() > 30: J[b] = (x, float(np.percentile(co[m][:, 1], 40)), z)
    return J


# ------------------------------------------------------------------------------------------------ the Dark Wizard's hem: one solid tapered mass with pointed tongues
def sm3(u): u = min(max(u, 0.0), 1.0); return u * u * (3 - 2 * u)


def wiz_dark_hem(o, zc=.84, N=10, NT=80, full=True):
    """everything of the sculpt below zc (the paper-thin hanging strips) is replaced by a double-shelled, watertight skirt: its top ring follows the sculpt's own outline, it tapers to ~55 % radius and ends in N thick pointed tongues"""
    co = np.array([v.co for v in o.data.vertices]); z = co[:, 2]; slab = (z >= zc) & (z < zc + .08); P = co[slab]
    cx, cy = (P[:, 0].min() + P[:, 0].max()) / 2, (P[:, 1].min() + P[:, 1].max()) / 2; ang = np.arctan2(P[:, 1] - cy, P[:, 0] - cx); rad = np.hypot(P[:, 0] - cx, P[:, 1] - cy)
    B = 48; rb = np.zeros(B)
    for i in range(B):
        a0 = -math.pi + 2 * math.pi * i / B; m = (ang >= a0) & (ang < a0 + 2 * math.pi / B); rb[i] = np.percentile(rad[m], 88) if m.sum() > 4 else np.nan
    ok = ~np.isnan(rb); rb = np.interp(np.arange(B), np.arange(B)[ok], rb[ok], period=B)
    up = (z >= zc + .06) & (z < zc + .26); Pu = co[up]; au = np.arctan2(Pu[:, 1] - cy, Pu[:, 0] - cx); ru = np.hypot(Pu[:, 0] - cx, Pu[:, 1] - cy); rbu = np.full(B, np.nan)
    for i in range(B):
        a0 = -math.pi + 2 * math.pi * i / B; m = (au >= a0) & (au < a0 + 2 * math.pi / B)
        if m.sum() > 4: rbu[i] = np.percentile(ru[m], 62)
    oku = ~np.isnan(rbu); rbu = np.interp(np.arange(B), np.arange(B)[oku], rbu[oku], period=B); rtop = np.minimum(rbu * 1.04, rb)          # the ring STARTS at the torso's own outline (flush with the belt: no step at the waist) ...
    for _ in range(3): rb = (np.roll(rb, 1) + 2 * rb + np.roll(rb, -1)) / 4; rtop = (np.roll(rtop, 1) + 2 * rtop + np.roll(rtop, -1)) / 4
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.nonzero(z < zc)[0]], context='VERTS')
    rs = np.random.RandomState(7); tipz = .10 + .13 * rs.rand(N); NS = 6 if full else 4; zt = zc + .05; thick = .024
    def R(th): return np.interp(th, np.linspace(-math.pi, math.pi, B, endpoint=False), rb, period=2 * math.pi)
    def RT(th): return np.interp(th, np.linspace(-math.pi, math.pi, B, endpoint=False), rtop, period=2 * math.pi)
    def H(th):
        ph = ((th + math.pi) / (2 * math.pi) * N) % N; i = int(ph) % N; fr = ph - int(ph); tri = 1 - abs(2 * fr - 1); return .50 + (tipz[i] - .50) * tri ** .85
    rows = {0: [], 1: []}
    for sh in (0, 1):
        for i in range(NS + 1):
            t = i / NS; r_ = []
            for j in range(NT):
                th = -math.pi + 2 * math.pi * j / NT; h = H(th); zz = zt - (zt - h) * t; u0 = sm3(t / .30); rr = ((RT(th) * (1 - u0) + R(th) * u0) + .02) * (1 - .45 * max(0.0, (t - .30) / .70) ** 1.15) - sh * thick * (0.55 + .45 * t)     # ... flares out to the full width over the first third, then tapers to the tongues
                r_.append(bm.verts.new((cx + math.cos(th) * rr, cy + math.sin(th) * rr, zz)))
            rows[sh].append(r_)
    for sh in (0, 1):
        for i in range(NS):
            for j in range(NT):
                a, b, c, d = rows[sh][i][j], rows[sh][i][(j + 1) % NT], rows[sh][i + 1][(j + 1) % NT], rows[sh][i + 1][j]
                try: bm.faces.new((a, b, c, d) if sh == 0 else (a, d, c, b))
                except ValueError: pass
    for j in range(NT):
        a, b, c, d = rows[0][NS][j], rows[0][NS][(j + 1) % NT], rows[1][NS][(j + 1) % NT], rows[1][NS][j]
        try: bm.faces.new((a, d, c, b))
        except ValueError: pass
    bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.to_mesh(o.data); bm.free(); o.data.update(); log('wizard hem: ring', round(float(rb.mean()), 3), 'centre', round(cx, 3), round(cy, 3), 'tongues', N, 'tip z', np.round(tipz, 2).tolist())


# ------------------------------------------------------------------------------------------------ hands (parametric, skinned to finger bones) and wands
def _tube_w(P, pts, radii, mat, wfun, seg):
    tube_poly(P, pts, radii, mat, 'x', seg); n = len(pts) * seg
    for i in range(len(P.G) - n, len(P.G)): P.G[i] = wfun(np.array(P.V[i], float))


def wiz_hand_frame(who, s_, pose):
    """(wrist, d, l, n, wand axis): d along the forearm, l the knuckle line, n the palm normal. The right hand holds the wand: its knuckle line IS the wand axis (four fingers side by side along the shaft)"""
    c = pose[s_]; Wr = np.array(c['Wr']); d = _unit(WIZ_REST[s_]['fo']); up = np.array([0, 0, 1.0]); a = _unit((0, -.80, .60))
    if s_ == 'R':
        l = a - d * float(a @ d); l = _unit(l)
        n = np.cross(l, d)
        if n @ np.array([.7, 0, .3]) < 0: n = -n                         # the palm faces the body's centre
    else:
        l = _unit(np.cross(d, up)); n = np.cross(l, d)
        if n @ np.array([0, -1.0, .35]) < 0: n = -n; l = -l              # the open palm faces forward / up
    return Wr, d, l, n, a


def wiz_hands(who, pose, k, ao, q, mats):
    """per hand: palm block + four three-segment fingers + a two-segment thumb, skinned 1.0 to handS / fgSi_a|b|c / thumbS_a|b. Returns (Parts, head, tip, par) for the finger bones"""
    full = q == 'full'; P = PartsW(); head, tip, par = {}, {}, {}; seg = 6 if full else 4; dark = who == 'wizard_dark'
    Lp = .082 * k; Lf = (.092 if dark else .075) * k; sp = .0215 * k; rf = (.0085 if dark else .0105) * k; frac = (.40, .33, .27)
    for s_, sd in (('L', 1), ('R', -1)):
        Wr, d, l, n, a = wiz_hand_frame(who, s_, pose); curl = .62 if s_ == 'R' else (.12 if not dark else .22)            # R: a fist round the wand; L: a relaxed open palm (the Dark's is clawed: a little more)
        kn = Wr + d * Lp; head['hand' + s_] = tuple(Wr); tip['hand' + s_] = tuple(kn)
        # palm: a flattened block from the wrist to the knuckles
        pw = 1.5 * sp * 2.1; P.box(Wr + d * Lp * .5, l, n, d, pw / 2 * (1.0 if full else 1.0), .0145 * k, Lp / 2 + .004, 0, 'hand' + s_)
        for i in range(4):
            off = (i - 1.5) * sp; ln = Lf * (1 - .06 * abs(i - 1.5) / 1.5); b0 = kn + l * off; dirv = d.copy(); pts = [b0]; hd = [b0]; bn = []
            for j, sg in enumerate(frac):
                cj = curl * (.6 + .3 * j); dirv = _unit(dirv * math.cos(cj) + n * math.sin(cj) * (1.0 if s_ == 'R' else -.5)); pts.append(pts[-1] + dirv * ln * sg)
            for j, nm in enumerate('abc'):
                bn_ = 'fg%s%d_%s' % (s_, i, nm); head[bn_] = tuple(pts[j]); par[bn_] = 'hand' + s_ if j == 0 else 'fg%s%d_%s' % (s_, i, 'abc'[j - 1])
            tip['fg%s%d_c' % (s_, i)] = tuple(pts[3]); names = ['fg%s%d_%s' % (s_, i, nm) for nm in 'abc']; pp = [np.array(p) for p in pts]
            def wf(p, pp=pp, names=names, s_=s_):
                dd = [float(np.linalg.norm(p - m_)) for m_ in ((pp[0] + pp[1]) / 2, (pp[1] + pp[2]) / 2, (pp[2] + pp[3]) / 2)]; w = np.array([1.0 / (x + .004) ** 3 for x in dd]); w /= w.sum()
                return {names[m_]: float(w[m_]) for m_ in range(3) if w[m_] > .02}
            rr = [rf, rf * .9, rf * .8, rf * (.55 if not dark else .25)]
            _tube_w(P, pts, rr, 0, wf, seg)
        # thumb
        tb = Wr + d * Lp * .30 + l * (2.2 * sp) * (-1 if s_ == 'R' else 1)
        t0 = tb; td = _unit(d * .75 + l * (-.55 if s_ == 'R' else .55) + n * .25); t1 = t0 + td * .036 * k; td2 = _unit(td + n * (.35 if s_ == 'R' else -.2)); t2 = t1 + td2 * .034 * k
        head['thumb%s_a' % s_] = tuple(t0); head['thumb%s_b' % s_] = tuple(t1); par['thumb%s_a' % s_] = 'hand' + s_; par['thumb%s_b' % s_] = 'thumb%s_a' % s_; tip['thumb%s_b' % s_] = tuple(t2)
        pp = [t0, t1, t2]
        def wt(p, pp=pp, s_=s_):
            d0 = float(np.linalg.norm(p - (pp[0] + pp[1]) / 2)); d1 = float(np.linalg.norm(p - (pp[1] + pp[2]) / 2)); w0 = 1 / (d0 + .004) ** 3; w1 = 1 / (d1 + .004) ** 3; t = w0 + w1
            return {'thumb%s_a' % s_: w0 / t, 'thumb%s_b' % s_: w1 / t}
        _tube_w(P, pp, [rf * 1.25, rf * 1.1, rf * .8], 0, wt, seg)
    return P, head, tip, par


def wiz_wand(who, pose, k, q):
    """the wand: a prop on bone handR (weight 1.0), the shaft along the right hand's knuckle line. Light = an Elder-style dark wood wand (bulbous knuckled handle, knot rings), Dark = a twisted pale bone wand with a hooked tip. Returns (Parts, tip point, base point)"""
    Wr, d, l, n, a = wiz_hand_frame(who, 'R', pose); full = q == 'full'; P = Parts(); kn = Wr + d * .082 * k + l * 0; centre = kn + n * .0 + d * .0; seg = 8 if full else 5
    l = a                                                                                              # the shaft lies along the wand axis (the fist's knuckle line is within a few degrees of it)
    base = centre - l * .085 * k; tipp = centre + l * .30 * k; ns = 14 if full else 8; pts = []; rad = []
    for i in range(ns + 1):
        t = i / ns; p = base + (tipp - base) * t
        if who == 'wizard_light': r = .0105 * k * (1.0 + .0 * t); knob = [.04, .22, .50, .70, .86]; r += sum(.0075 * k * math.exp(-((t - c) / .018) ** 2) for c in knob); r *= (1.0 + .55 * math.exp(-((t - .08) / .07) ** 2)); r *= (1 - .45 * t ** 3)   # a bulbous handle, knuckles along the shaft, a tapering end
        else: r = .0085 * k * (1 - .5 * t ** 2) * (1 + .22 * math.sin(t * 40)); p = p + (n * math.sin(t * 9) * .006 + d * math.cos(t * 9) * .006) * k * min(1, t * 2)   # twisted bone
        pts.append(p); rad.append(max(r, .003 * k))
    if who == 'wizard_dark': pts[-1] = pts[-1] + n * .02 * k; pts[-2] = pts[-2] + n * .008 * k
    tube_poly(P, pts, rad, 0, 'handR', seg); return P, tuple(pts[-1]), tuple(pts[0])


# ------------------------------------------------------------------------------------------------ the build
WIZ_LIFT = {'wizard_light': (.84, 1.22), 'wizard_dark': (.80, 1.30)}
WIZ_HAND = {'wizard_light': '#2a2220', 'wizard_dark': '#b9b4a6'}; WIZ_WAND = {'wizard_light': '#3a2a1e', 'wizard_dark': '#d9d5c3'}


def run_wiz(who, sizes=('full', 'mobile')):
    for o in list(objs()): objs().remove(o, do_unlink=True)
    cfg = CFG[who]; body0 = import_raw(cfg['raw'], who + '_hi'); keep_islands(body0, .02); normalise(body0, BODY_H[who]); co0, ztop, k = da_core(body0)
    ch = wiz_arm_chain(co0, who, k); wiz_cut_hands(body0, ch); wiz_islands(body0, 1500)
    if who == 'wizard_dark': wiz_dark_hem(body0)
    _, pose = wiz_repose(np.array([v.co for v in body0.data.vertices]), ch, who)
    J = joint_table(k); co_all = np.array([v.co for v in body0.data.vertices])
    if who == 'wizard_dark': J = wiz_lean(co_all, J, k)
    for s_ in 'LR': J['uA' + s_] = tuple(ch[s_]['S']); J['fA' + s_] = tuple(pose[s_]['E']); J['hand' + s_] = tuple(pose[s_]['Wr'])
    res = {}; hem = -.10 if who == 'wizard_dark' else DA_HEM
    log(who, 'helmet top', round(ztop, 3), 'k', round(k, 3), 'posed wrist', np.round(J['handL'], 3).tolist(), np.round(J['handR'], 3).tolist())
    for q in sizes:
        t = TRIS_WIZ[who][q]; tgt = t['body']
        mh = flat_mat('wz_hand', WIZ_HAND[who], .85); mw = flat_mat('wz_wand', WIZ_WAND[who], .8)
        HP, fh, ft, fp = wiz_hands(who, pose, k, None, q, [mh]); WP, wtip, wbase = wiz_wand(who, pose, k, q)
        JJ = dict(J); JJ.update(fh); PAR = da_parent('devil'); [PAR.pop(b, None) for b in list(PAR) if b.startswith('wing')]; PAR.update(fp); TIPS = dict(ft)
        for attempt in range(3):
            body = body0.copy(); body.data = body0.data.copy(); body.name = who + '_' + q; bpy.context.scene.collection.objects.link(body); bpy.context.view_layer.update()
            n = decimate(body, tgt); smooth_shade(body); col, feat = project_colours(body, cfg['crop'], head_z=9.0, lift=WIZ_LIFT[who], feat_rows=.20)
            for nm in ('_SKIRT', '_HAIR'):                                                                # placeholders: mesh_arrays carries them through the repose, the real masks are written below
                if nm not in body.data.attributes: body.data.attributes.new(nm, 'FLOAT', 'POINT')
            co_, F_, col_, att_ = mesh_arrays(body); co_ = wiz_hood_trim(wiz_repose(co_, ch, who)[0], who); set_mesh(body, co_, F_, col_, att_)
            co = np.array([v.co for v in body.data.vertices]); zz = co[:, 2]; legd = np.full(len(co), 9.0); near = np.full(len(co), 9.0)
            for s_ in 'LR':
                e_, w_ = np.array(J['fA' + s_]), np.array(J['hand' + s_]); near = np.minimum(near, np.minimum(seg_dist(co, e_, w_), seg_dist(co, w_, w_ + _unit(w_ - e_) * .13)))
                legd = np.minimum(legd, np.minimum(seg_dist(co, np.array(J['th' + s_]), np.array(J['sh' + s_])), seg_dist(co, np.array(J['sh' + s_]), np.array(J['ft' + s_]))))
            skw = smooth_step((legd - .095) / .03) * smooth_step((DIM['hips'] * k - zz) / (.43 * k)) * smooth_step((zz - hem * k) / .08) * ~((np.abs(co[:, 0]) > .22 * k) & (zz > .62 * k))
            for nm, arr in (('_SKIRT', skw), ('_HAIR', np.zeros(len(co)))):
                if nm in body.data.attributes: body.data.attributes.remove(body.data.attributes[nm])
                a = body.data.attributes.new(nm, 'FLOAT', 'POINT'); a.data.foreach_set('value', arr.astype(np.float32))
            ao = build_armature(JJ, 'L5rig_' + q, PAR, TIPS)
            co_, F_, col_, att_ = mesh_arrays(body); zz = co_[:, 2]; armblk = smooth_step((.90 * k - zz) / .04) * (near > .085)
            M_, names_ = skin(body, ao, J, True, None, skirt=skw, skirt_leg=KING_SK, skirt_keep2=KING_SK, coat=(skw, KING_COAT_PASSES), arm_block=armblk, arm_radius=.070 * k, write=False, foot_cap=True, sc=k, arm_ramp=KING_RAMP)
            hz = J['neck'][2] + .01; tt = smooth_step((zz - hz) / .05)[:, None]; one = np.zeros_like(M_); one[:, names_.index('head')] = 1.0; M_ = (1 - tt) * M_ + tt * one
            set_mesh(body, co_, F_, col_, att_); write_skin(body, ao, names_, M_)                                   # no cuff seam split: the hands are separate meshes
            tot = len(body.data.polygons); log(who, q, 'body triangles', tot, 'target', t['body'], 'attempt', attempt)
            if abs(tot - t['body']) < .035 * t['body'] or attempt == 2: break
            tgt = int(tgt - (tot - t['body'])); objs().remove(body, do_unlink=True); objs().remove(ao, do_unlink=True)
        log(who, q, 'sharp edges', da_sharpen(body))
        exp = [ao, body] + eye_slits(body, ao, 'angel' if who == 'wizard_light' else 'devil', feat, ztop, q, face=True)
        exp += [parts_object(HP, 'hands', [mh], ao), parts_object(WP, 'wand', [mw], ao), empty('wand_tip', wtip, ao, 'handR', True), empty('wand_base', wbase, ao, 'handR', True)]
        log(who, q, 'hands tris', len(HP.T), 'wand tris', len(WP.T))
        export(exp, os.path.join(OUT, who + '_' + q + TEXSUF + '.glb'), tex=False); res[q] = n
        for e in exp: objs().remove(e, do_unlink=True)
    return res
