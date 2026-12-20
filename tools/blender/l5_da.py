"""Void Gambit - Level 5, the Devil and the Angel ("no-face" hard-surface characters). Loaded by l5_pipeline.py (exec'd into its globals, so every helper there is available).

   run('devil') / run('angel')  ->  play/assets/l5/<id>_full.glb and <id>_mobile.glb

   Input : tools/raw_glb/level5_raw/<id>_raw.glb (Hunyuan3D from the front crop of the turnaround, wings / halo / sword painted out; floating islands removed) and the crop tools/raw_glb/inputs/level5/crops/<id>_front_clean.png
   The sculpt carries the body, the armour relief, the horns (Devil) and the helmet. Everything thin that image-to-3D fuses is a separate prop built here:
     Devil : bat-skeletal wings (arm + 4 finger spines + torn membrane), two emissive crimson eye slits
     Angel : five carbon blade-feathers per wing with cyan edge strips, a fractured gold halo, the plasma greatsword in the RIGHT hand (bone handR, weight 1.0), emissive cyan visor slits and armour lights
   Extra bones (on top of the 17 of l5_rigs.js): wing_L / wing_R (parent chest), wingB_L / wingB_R (outer wing, child of wing_L), and for the Angel halo (child of head).
   Every head prop (eye slits, helmet, horns, halo) is weighted 1.0 to head (the halo to its own bone, a child of head, so the game can bob and spin it). Hard edges (> 35 degrees) are split on the body and every prop is flat shaded, so the inverted-hull outline stays crisp."""
DA_H = {'devil': 1.95, 'angel': 1.90}; BODY_H.update(DA_H)
TRIS_DA = {'devil': {'full': dict(body=14200, wing=1800), 'mobile': dict(body=4350, wing=650)}, 'angel': {'full': dict(body=12900, wing=1500), 'mobile': dict(body=3600, wing=520)}}
CFG.update({'devil': dict(raw='devil', crop='devil_front_clean.png', tris=None), 'angel': dict(raw='angel', crop='angel_front_clean.png', tris=None)})
DA_SHARP = 35.0                                                                                   # degrees: edges sharper than this are split (hard normals)
DA_HEM = .28                                                                                      # the coat's lowest hem (x scale) the skirt mask reaches down to
DA_COL = dict(eye_devil='#ff1a2a', eye_angel='#4ce8ff', cyan='#38d9ff', gold='#e6be58')


class PartsW(Parts):
    """Parts whose `bone` may be a callable (vertex -> bone name or {bone: weight}): thin props that follow two bones (the wings) blend by position"""
    def add(s, verts, tris, mat, bone):
        b = len(s.V); s.V += [tuple(v) for v in verts]; s.G += [bone(np.array(v, float)) if callable(bone) else bone for v in verts]; s.T += [(a + b, c + b, d + b) for a, c, d in tris]; s.M += [mat] * len(tris)


def parts_object(P, name, mats, ao, uv=None, smooth_mats=()):                                     # same as l5_pipeline's, plus per-vertex {bone: weight} dicts
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in P.V], [], P.T); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    for m in mats: me.materials.append(m)
    me.polygons.foreach_set('material_index', P.M); me.polygons.foreach_set('use_smooth', [m_ in smooth_mats for m_ in P.M]); me.update()
    if uv is not None:
        ul = me.uv_layers.new(name='UVMap')
        for li, lp in enumerate(me.loops): ul.data[li].uv = uv[lp.vertex_index]
    names = set()
    for g in P.G: names |= set(g.keys()) if isinstance(g, dict) else {g}
    for b in sorted(names): o.vertex_groups.new(name=b)
    for i, g in enumerate(P.G):
        for b, w in (g.items() if isinstance(g, dict) else [(g, 1.0)]):
            if w > 1e-4: o.vertex_groups[b].add([i], float(w), 'REPLACE')
    m = o.modifiers.new('Armature', 'ARMATURE'); m.object = ao; o.parent = ao; return o


def unit(v): v = np.asarray(v, float); return v / (np.linalg.norm(v) + 1e-12)
def bez(p0, c, p1, n): return [(1 - t) ** 2 * p0 + 2 * t * (1 - t) * c + t * t * p1 for t in np.linspace(0, 1, n)]


def prism_blade(P, pts, widths, thick, nrm, mat, wf, cap=True):
    """a flat plate along the polyline pts: width[i] across (perpendicular to the line and to nrm), `thick` along nrm. 4 vertices per station (a closed hard-edged prism), pointed when the last width is ~0"""
    V, T = [], []; nrm = unit(nrm)
    for i, p in enumerate(pts):
        t = unit(pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]); a = unit(np.cross(t, nrm)); w = widths[i] / 2; h = thick / 2
        V += [p - a * w + nrm * h, p + a * w + nrm * h, p + a * w - nrm * h, p - a * w - nrm * h]
    for i in range(len(pts) - 1):
        for k in range(4): a, b, c, d = 4 * i + k, 4 * i + (k + 1) % 4, 4 * (i + 1) + (k + 1) % 4, 4 * (i + 1) + k; T += [(a, b, c), (a, c, d)]
    if cap: T += [(0, 1, 2), (0, 2, 3)]; n = 4 * (len(pts) - 1); T += [(n, n + 2, n + 1), (n, n + 3, n + 2)]
    P.add(V, T, mat, wf)


def hexdisc(P, c, n, r, mat, bone, lift=.004):
    n = unit(n); u = unit(np.cross(n, (0, 0, 1) if abs(n[2]) < .9 else (1, 0, 0))); w = np.cross(n, u); c = np.asarray(c, float) + n * lift
    V = [c] + [c + r * (math.cos(2 * math.pi * k / 6) * u + math.sin(2 * math.pi * k / 6) * w) for k in range(6)]; T = [(0, 1 + k, 1 + (k + 1) % 6) for k in range(6)]; P.add(V, T, mat, bone)


def surf(body, x, z, y0=-1.2):                                                                   # the body's front surface at (x, z): (point, normal) or (None, None)
    return ray(body, (x, y0, z), (0, 1, 0), 2.4)


# ------------------------------------------------------------------------------------------------ eye slits (emissive planes on the visor)
def eye_slits(body, ao, who, feat, ztop, q, hw=None, hh=.0085, face=False):
    """two narrow emissive slits seated on the helmet's front: the sheet's eye glow centroids (red for the Devil, cyan for the Angel) projected on the sculpt; each slit is a 7 x 2 strip that follows the surface"""
    key = 'red' if who == 'devil' else 'cyan'; hexc = DA_COL['eye_' + who]; mat = flat_mat('im_eye_' + who, hexc, .4, hexc, 2.2 if who == 'devil' else 2.0); mat.use_backface_culling = False
    P = PartsW(); ctr = {}
    for sd in (1, -1):
        f = feat.get(key, {}).get(sd)
        ctr[sd] = (f[0], f[1]) if f else (sd * .052, ztop - (.15 if who == 'devil' else (.145 if face else .12)))
    xs = [abs(ctr[1][0]), abs(ctr[-1][0])]; xm = (xs[0] + xs[1]) / 2; zc = (ctr[1][1] + ctr[-1][1]) / 2                                   # symmetric about the helmet: the mean of the two measured blobs
    hw = hw or (.030 if who == 'devil' else .026); xm = float(np.clip(xm, .052 if who == 'angel' else .045, .075)); log(who, 'eye slits: x', round(xm, 3), 'z', round(zc, 3), 'blobs', {k: (round(v[0], 3), round(v[1], 3)) for k, v in ctr.items()})
    NS = 7 if q == 'full' else 4
    zs_ = np.array([v.co[2] for v in body.data.vertices]); xs_ = np.array([v.co[0] for v in body.data.vertices]); hm = (np.abs(zs_ - zc) < .03) & (np.abs(xs_) < .16); xc = float((xs_[hm].min() + xs_[hm].max()) / 2) if hm.sum() > 20 else 0.0     # the sculpt's helmet is not centred on x = 0: the slits mirror about ITS midline
    if face:                                                                                                  # the wizards (hooded): the midline of the FACE (the front-most surface at eye height), not of the hood; the right slit is the exact mirror of the left one
        ys_ = np.array([v.co[1] for v in body.data.vertices]); bd = (np.abs(zs_ - zc) < .03) & (np.abs(xs_) < .22)
        if bd.sum() > 20: fm = bd & (ys_ < ys_[bd].min() + .04); xc = float((xs_[fm].min() + xs_[fm].max()) / 2)
    log(who, 'visor midline x', round(xc, 4)); saved = None; yface = None
    if face:                                                                                                  # one depth for BOTH slits: the front-most face surface over the whole eye band (+ a 1 cm standoff), so each slit is a clean straight strip, not a trace of the sculpt's noise
        ysamp = [surf(body, xc + sx * (xm + u_ * hw), zc + dz_)[0] for sx in (1, -1) for u_ in np.linspace(-1, 1, 5) for dz_ in (-.012, 0, .012)]; ysamp = [h[1] for h in ysamp if h is not None]; yface = (min(ysamp) - .010) if ysamp else None
    for sd in (1, -1):
        rows = []
        for j in (0, 1):
            row = []
            for i in range(NS):
                u = i / (NS - 1) * 2 - 1; x = xc + sd * (xm + u * hw); slant = (u * sd) * (.0035 if who == 'devil' else .0)         # the Devil's slits slant down toward the nose (menacing); the Angel's are level
                z = zc + slant + (j - .5) * hh * 2 * (1 - .55 * abs(u)) * (1.0 if who == 'devil' else .8); hits = [surf(body, x + dx, z + dz_) for dx in (-.005, 0, .005) for dz_ in (-.005, 0, .005)]; hits = [h for h in hits if h[0] is not None]
                if hits: loc, nrm = min(hits, key=lambda h: h[0][1])                                                         # the front-most point of a 1 cm patch: the helmet's ridges never poke through the strip
                else: loc, nrm = np.array([x, -.1, z]), np.array([0, -1, 0])
                row.append((np.array([loc[0], yface, loc[2]]) if yface is not None else loc + unit(nrm) * .0075))
            rows.append(row)
        if face:
            if sd == 1: saved = [[np.array(p, float) for p in rw] for rw in rows]
            else: rows = [[np.array([2 * xc - p[0], p[1], p[2]]) for p in rw] for rw in saved]
        V = rows[0] + rows[1]; T = []
        for i in range(NS - 1): T += [(i, i + 1, NS + i + 1), (i, NS + i + 1, NS + i)]
        P.add(V, T, 0, 'head')
    o = parts_object(P, 'eye_slits', [mat], ao); em = [empty('eye_L', (xm, -.1, zc), ao, 'head', True), empty('eye_R', (-xm, -.1, zc), ao, 'head', True)]
    for e, sd in zip(em, (1, -1)):                                                                          # the fx anchor sits ON the surface in front of the slit centre
        loc, nrm = surf(body, sd * xm, zc); e.matrix_world = Matrix.Translation(Vector(loc if loc is not None else (sd * xm, -.1, zc)))
    return [o] + em


# ------------------------------------------------------------------------------------------------ Devil wings
def devil_wings(ao, ctx, q):
    full = q == 'full'; P = PartsW(); yb = ctx['yb']; dz = ctx['sh'] - 1.50; SEG = 5 if full else 4; NP = 6 if full else 4
    mem = flat_mat('wing_membrane', '#2b1216', .9, '#5a0f18', .35); mem.use_backface_culling = False; bone = metal_mat('vm_wing_bone', '#1b191d', .5, .55)
    for sd in (1, -1):
        S = 'L' if sd > 0 else 'R'
        def wf(p, S=S): t = float(smooth_step((abs(p[0]) - .20) / .14)); return {'wing_' + S: 1 - t, 'wingB_' + S: t}
        def pt(x, dy, z): return np.array([sd * x, yb + dy, z + dz])
        R0, E, Wr, B = pt(.13, .03, 1.46), pt(.27, .10, 1.72), pt(.36, .15, 1.87), pt(.15, .06, 1.16)
        tips = [pt(.56, .30, 1.62), pt(.64, .34, 1.30), pt(.58, .34, 1.02), pt(.41, .27, .94)]
        tube_poly(P, bez(R0, (R0 + E) / 2 + np.array([sd * .02, 0, 0]), E, 3) + bez(E, (E + Wr) / 2 + np.array([sd * .03, .01, -.02]), Wr, 3)[1:], [.021, .02, .018, .015, .012], 0, wf, SEG)              # the arm: shoulder blade -> elbow -> wrist
        tube_poly(P, [Wr, Wr + np.array([-sd * .05, .01, .11])], [.011, .0025], 0, wf, SEG)                                                                                                  # the thumb-claw: a spike above the wrist
        fingers = []
        for tp in tips:
            mid = (Wr + tp) / 2; bow = np.array([sd * .03, .03, .05]) * (1 if tp[2] > 1.2 else .3); fp = bez(Wr, mid + bow, tp, NP); fingers.append(fp)
            tube_poly(P, fp + [tp + unit(tp - fp[-2]) * .07], [.0115 - .0012 * i for i in range(NP)] + [.002], 0, wf, SEG)
        fingers.append(bez(Wr, (Wr + B) / 2 + np.array([sd * .02, .04, 0]), B, NP))                                                              # the inner edge runs back to the ribs
        for a, b in zip(fingers[:-1], fingers[1:]):                                                                                              # membrane panels between neighbouring fingers, a scalloped torn trailing edge
            V, T = [], []; last = len(a) - 1
            for j in range(len(a)):
                for s_ in (0, .5, 1):
                    jj = j if s_ != .5 else (j if j < last else max(0, last - 1)); k_ = (a[jj] * (1 - s_) + b[jj] * s_); k_ = k_ + (np.array([0, -.01, 0]) if s_ == .5 else 0); V.append(k_ - (k_ - Wr) * (.15 if (s_ == .5 and j == last) else 0))
            for j in range(len(a) - 1):
                for s_ in (0, 1): c0 = 3 * j + s_; T += [(c0, c0 + 1, c0 + 4), (c0, c0 + 4, c0 + 3)]
            P.add(V, T, 1, wf)
    o = parts_object(P, 'wings_' + q, [bone, mem], ao); log('devil wings', q, len(P.T), 'triangles'); return o


# ------------------------------------------------------------------------------------------------ Angel blade-wings, halo, sword, armour lights
def angel_wings(ao, ctx, q):
    full = q == 'full'; P = PartsW(); yb = ctx['yb']; dz = ctx['sh'] - 1.58; carbon = metal_mat('vm_wing_carbon', '#3a4048', .38, .55); gun = metal_mat('vm_wing_pod', '#5a606b', .4, .7); cy = flat_mat('im_pulse_wing', DA_COL['cyan'], .4, DA_COL['cyan'], 2.0); cy.use_backface_culling = False
    NS = 4 if full else 3
    for sd in (1, -1):
        S = 'L' if sd > 0 else 'R'
        def wf(p, S=S): t = float(smooth_step((np.linalg.norm(p[[0, 2]] - np.array([sd * .12, 1.58 + dz])) - .16) / .45)); return {'wing_' + S: 1 - t, 'wingB_' + S: t}
        R0 = np.array([sd * .12, yb + .06, 1.58 + dz])
        tips = [(.30, .16, 2.00), (.43, .22, 1.78), (.54, .26, 1.47), (.60, .28, 1.14), (.58, .27, .84)]                         # tips of the five blades, fanned from the shoulder blade (the sheet's wing: the longest blades sweep down and out)
        for i, tp in enumerate(tips):
            tp = np.array([sd * tp[0], yb + tp[1], tp[2] + dz]); base = R0 + np.array([sd * .015 * i, .0, -.045 * i * .8 + .02]); ln = np.linalg.norm(tp - base); out = unit(np.array([sd, 0, 0]))
            line = [base + (tp - base) * t + out * .035 * math.sin(math.pi * t) * (1 if i < 3 else -.4) for t in np.linspace(0, 1, NS + 1)]
            w = [.115 - .008 * i, .125 - .008 * i, .105 - .008 * i, .060, .006][:NS + 1] if full else [.112, .10, .055, .006][:NS + 1]
            prism_blade(P, line, w, .016, np.array([0, 1, 0]), 0, wf)
            edge = [(line[j] + unit(np.cross(unit(line[min(j + 1, NS)] - line[max(j - 1, 0)]), (0, 1, 0))) * (w[j] / 2 * sd * -1) * .98 + np.array([0, -.0095, 0])) for j in range(NS + 1)]    # the outer edge strip (emissive cyan), on the front face
            V, T = [], []
            for j, e in enumerate(edge): d = unit(np.cross(unit(line[min(j + 1, NS)] - line[max(j - 1, 0)]), (0, 1, 0))) * .0065; V += [e - d, e + d]
            for j in range(NS): a = 2 * j; T += [(a, a + 1, a + 3), (a, a + 3, a + 2)]
            P.add(V, T, 2, wf)
        for k in range(10):                                                                                                  # the mount pod: a flat gunmetal 10-gon on the shoulder blade
            a0, a1 = 2 * math.pi * k / 10, 2 * math.pi * (k + 1) / 10; c = R0 + np.array([sd * .02, .02, 0]); pa = c + np.array([math.cos(a0) * .055, 0, math.sin(a0) * .055]); pb = c + np.array([math.cos(a1) * .055, 0, math.sin(a1) * .055])
            P.add([c + np.array([0, -.012, 0]), pa + np.array([0, -.012, 0]), pb + np.array([0, -.012, 0]), c + np.array([0, .012, 0]), pa + np.array([0, .012, 0]), pb + np.array([0, .012, 0])], [(0, 2, 1), (3, 4, 5), (1, 2, 5), (1, 5, 4)], 1, wf)
    o = parts_object(P, 'wings_' + q, [carbon, gun, cy], ao); log('angel wings', q, len(P.T), 'triangles'); return o


def angel_halo(ao, ctx, q):
    full = q == 'full'; P = PartsW(); gold = metal_mat('vm_halo_gold', '#f0cf7a', .22, .9); c0 = np.array([ctx['cx'], ctx['cy'] + .02, ctx['ztop'] + .11]); R = .185; arcs = [(0, 38), (46, 92), (101, 130), (140, 205), (213, 262), (270, 300), (309, 352)] if full else [(0, 80), (100, 170), (190, 255), (275, 345)]
    for a0, a1 in arcs:
        n = max(3, int((a1 - a0) / (7 if full else 22))); ring = [c0 + R * np.array([math.cos(math.radians(a)), math.sin(math.radians(a)), 0]) for a in np.linspace(a0, a1, n + 1)]
        prism_blade(P, ring, [.013] * (n + 1), .007, np.array([0, 0, 1]), 0, 'halo')
    for ang, dz_, dr in ((20, .045, 1.10), (150, -.04, .90), (235, .05, 1.07)) if full else ((20, .045, 1.10),):                  # floating shards
        c = c0 + (R * dr) * np.array([math.cos(math.radians(ang)), math.sin(math.radians(ang)), 0]) + np.array([0, 0, dz_]); tdir = np.array([-math.sin(math.radians(ang)), math.cos(math.radians(ang)), 0])
        P.box(c, tdir, (0, 0, 1), np.cross(tdir, (0, 0, 1)), .014, .0045, .004, 0, 'halo')
    o = parts_object(P, 'halo', [gold], ao); log('angel halo', q, len(P.T), 'triangles'); return o


def angel_sword(ao, ctx, q):
    """the plasma / rail-edge greatsword in the right fist: dark-titanium hilt, a swept crossguard, a long blade with a glowing ice-blue core and edge lines. Point-down (the sheet's carry), tilted out and forward. Every vertex is handR's, weight 1.0."""
    full = q == 'full'; P = PartsW(); g = np.array(ctx['grip']); d = unit(np.array([-.30, -.34, -1.0])); u = unit(np.cross(d, (0, 1, 0))); w = unit(np.cross(d, u))                                        # d: hilt -> tip, u: across the blade (x-ish), w: blade thickness
    ti = metal_mat('vm_sword_ti', '#2a2e37', .4, .75); blade = metal_mat('vm_sword_blade', '#3b414c', .3, .8); cy = flat_mat('im_pulse_blade', DA_COL['cyan'], .3, DA_COL['cyan'], 2.0); cy.use_backface_culling = False
    B = 'handR'
    P.box(g - d * .105, u, w, d, .020, .020, .02, 0, B)                                                                            # pommel
    prism_blade(P, [g - d * .095, g + d * .095], [.036, .036], .036, w, 0, B)                                                       # grip (square section, hard edges)
    guard = g + d * .105
    for sg in (1, -1): prism_blade(P, [guard, guard + u * sg * .09 + d * .012, guard + u * sg * .115 - d * .03], [.034, .03, .012], .03, w, 0, B)       # the swept crossguard
    top = guard + d * .02; L = .78 if full else .74; ptsb = [top + d * t for t in np.linspace(0, L, 5 if full else 4)]; wd = [.082, .088, .074, .046, .004][:len(ptsb)] if full else [.082, .08, .045, .004]
    prism_blade(P, ptsb, wd, .018, w, 1, B)
    for sgn in (1, -1):                                                                                                              # glowing core: a thin strip down each face (fuller) and a rail line along each edge
        for j in range(len(ptsb) - 1):
            pa, pb_ = ptsb[j] + sgn * w * .0095, ptsb[j + 1] + sgn * w * .0095; ha, hb = .008 * (1 - j / len(ptsb)) + .003, .008 * (1 - (j + 1) / len(ptsb)) + .003
            P.add([pa - u * ha, pa + u * ha, pb_ + u * hb, pb_ - u * hb], [(0, 1, 2), (0, 2, 3)], 2, B)
        for sg in (1, -1):
            for j in range(0, len(ptsb) - 1):
                if full or j < 2:
                    pa, pb_ = ptsb[j] + sgn * w * .0095 + u * sg * (wd[j] / 2 - .006), ptsb[j + 1] + sgn * w * .0095 + u * sg * (wd[j + 1] / 2 - .006); P.add([pa - u * .0025, pa + u * .0025, pb_ + u * .0025, pb_ - u * .0025], [(0, 1, 2), (0, 2, 3)], 2, B)
    o = parts_object(P, 'sword_' + q, [ti, blade, cy], ao); log('angel sword', q, len(P.T), 'triangles'); return o


def angel_lights(body, ao, J, q):
    """the recessed cyan emissive seam lights of the sheet: three on the sternum, a pair on each knee and shin, small ones on the belt. Hex discs seated on the sculpt's surface (weight 1.0 to the bone under them)."""
    P = PartsW(); cy = flat_mat('im_pulse_seam', DA_COL['cyan'], .4, DA_COL['cyan'], 2.0); cy.use_backface_culling = False; sh = J['uAL'][2]; full = q == 'full'
    spots = [(0, sh - .12, .016, 'chest'), (0, sh - .20, .013, 'chest'), (0, sh - .28, .013, 'spine'), (.115, sh - .22, .010, 'chest'), (-.115, sh - .22, .010, 'chest')]
    for s_, sd in (('L', 1), ('R', -1)):
        kx = J['th' + s_][0]; kz = J['sh' + s_][2]; fz = J['ft' + s_][2]; spots += [(kx, kz + .01, .026, 'sh' + s_), (kx, kz - .30 * (1 if full else 1), .018, 'sh' + s_), (kx, fz + .07, .020, 'ft' + s_)]
    for x, z, r, b in spots:
        loc, nrm = surf(body, x, z)
        if loc is not None: hexdisc(P, loc, nrm, r, 0, b)
    o = parts_object(P, 'seam_lights', [cy], ao); log('angel lights', q, len(P.T), 'triangles'); return o


# ------------------------------------------------------------------------------------------------ build
DA_LIFT = {'devil': (.80, 1.30), 'angel': (.92, 1.08)}                                           # (gamma, gain) of the projected colours: the sheets are nearly black, a lift keeps the relief readable in the moonlit scene


def _hex_lin(h): return np.array([int(h[i:i + 2], 16) / 255. for i in (1, 3, 5)], np.float32) ** 2.2


DA_PAL = {'angel': dict(lo='#8b9098', hi='#aab0b8', cloth='#1e2126', helm='#c2c7cf', visor='#d6dae0', seam='#1b1e24'),
          'devil': dict(lo='#4a4f5a', hi='#747a86', cloth='#2e2528', helm='#3c3f49', visor='#1a1b21', seam='#0b0c0f')}                # the Devil: lifted gunmetal plates, dried-blood charcoal trench, obsidian helm, a crimson trim round the mask


def angel_repaint(body, col, co, who='angel'):
    """the sheet's plates (chest, pauldrons, forearm / shin guards, knee plates, helmet) are light silver-grey and the coat, trousers, straps and under-armour are charcoal; the projected colours blur the two together and the moonlit scene then crushes them. Repaint: a PLATE weight from the projected luminance (smoothed over the mesh, and diffused from the front-facing vertices onto the sides and back so a pauldron stays a plate all the way round), plates -> silver #8b9098 .. #aab0b8 with the sheet's own luminance as the variation, cloth -> charcoal #1e2126 (a little variation), the helmet -> a lighter silver #c2c7cf (the visor face lighter still)."""
    n = len(co); me = body.data; ed = np.array([e.vertices[:] for e in me.edges]); a_, b_ = ed[:, 0], ed[:, 1]; nrm = np.array([v.normal for v in me.vertices]); front = -nrm[:, 1] > .25
    ls = (np.clip(col, 0, 1) ** (1 / 2.2)).mean(1); deg = np.bincount(np.concatenate([a_, b_]), minlength=n).astype(np.float32) + 1e-6
    def blur(x, it):
        for _ in range(it):
            acc = np.zeros(x.shape, np.float32); np.add.at(acc, a_, x[b_]); np.add.at(acc, b_, x[a_]); x = (x + acc) / ((deg + 1) if x.ndim == 1 else (deg + 1)[:, None])
        return x
    ZJ = globals().get('_DA_J') or {}
    def seg(p, a, b):
        a = np.array(a, np.float32); b = np.array(b, np.float32); ab = b - a; t = np.clip(((p - a) @ ab) / float(ab @ ab), 0, 1); return np.linalg.norm(p - (a + t[:, None] * ab), axis=1)
    zone = np.zeros(n, np.float32); zt0 = co[:, 2].max()
    if ZJ:
        for S in 'LR':
            sd = 1 if S == 'L' else -1; out_ = (co[:, 0] * sd > .06)
            sho = np.array(ZJ['uA' + S]); zone = np.maximum(zone, smooth_step((.15 - np.linalg.norm(co - sho + (0, 0, .02), axis=1)) / .05) * (co[:, 2] > sho[2] - .16))                       # pauldron
            zone = np.maximum(zone, smooth_step((.085 - seg(co, ZJ['fA' + S], ZJ['hand' + S])) / .03) * (co[:, 2] < ZJ['fA' + S][2] + .02) * (co[:, 2] > ZJ['hand' + S][2] + .07))                  # forearm guard
            zone = np.maximum(zone, smooth_step((.095 - seg(co, ZJ['sh' + S], ZJ['ft' + S])) / .03) * (co[:, 2] > ZJ['ft' + S][2] + .10) * (-nrm[:, 1] > -.1))                                   # shin guard
            zone = np.maximum(zone, smooth_step((.085 - np.linalg.norm(co - np.array(ZJ['sh' + S]) + (0, .07, 0), axis=1)) / .03) * (-nrm[:, 1] > .2))                                         # knee plate
        ch = ZJ['chest'][2]; zone = np.maximum(zone, smooth_step((.115 - np.abs(co[:, 0] - ZJ['chest'][0])) / .03) * smooth_step((co[:, 2] - (ch - .27)) / .03) * smooth_step(((ch + .02) - co[:, 2]) / .03) * smooth_step((-nrm[:, 1] - .2) / .3))   # chest plate
    ls_s = blur(ls.astype(np.float32), 3); lo_ = float(np.percentile(ls_s[front], 64)); log('angel', 'plate luminance threshold', round(lo_, 3), 'p90', round(float(np.percentile(ls_s[front], 90)), 3)); wp = np.maximum(smooth_step((ls_s - lo_) / .07), zone).astype(np.float32)                                      # plate weight: the sheet's cloth is dark (< .30), its plates light (> .46)
    known = front.copy(); wk = np.where(known, wp, 0.0).astype(np.float32)
    for _ in range(60):                                                                                                            # diffuse onto the sides and back
        acc = np.zeros(n, np.float32); cn = np.zeros(n, np.float32)
        for u, v in ((a_, b_), (b_, a_)): np.add.at(acc, u, np.where(known[v], wk[v], 0)); np.add.at(cn, u, known[v].astype(np.float32))
        new = ~known & (cn > 0); wk[new] = acc[new] / cn[new]; known = known | new
        if known.all(): break
    wp = np.where(front, wp, np.maximum(wk, zone)); wp = blur(wp.astype(np.float32), 1); wp = smooth_step((wp - .38) / .14).astype(np.float32)      # a crisp plate / cloth boundary: the plates read as plates, not a gradient
    zt = float(co[np.abs(co[:, 0]) < .045][:, 2].max()); helm = smooth_step((co[:, 2] - (zt - .235)) / .03); visor = helm * smooth_step((-nrm[:, 1] - .35) / .3) * smooth_step(((zt - .17) - co[:, 2]) / .03 + 1)
    t = np.clip((ls_s - lo_) / .25, 0, 1)[:, None]; PL = DA_PAL[who]; silver = _hex_lin(PL['lo']) * (1 - t) + _hex_lin(PL['hi']) * t
    vr = (.88 + .24 * np.clip((ls - ls_s) * 3 + .5, 0, 1))[:, None]; silver = silver * vr
    cl = _hex_lin(PL['cloth']) * (.80 + .55 * np.clip(ls_s / max(lo_, .1), 0, 1))[:, None]
    out = wp[:, None] * silver + (1 - wp[:, None]) * cl
    hel = _hex_lin(PL['helm']) * (.92 + .16 * np.clip(ls_s, 0, 1))[:, None]; out = helm[:, None] * hel + (1 - helm[:, None]) * out
    out = np.where((visor > .5)[:, None], _hex_lin(PL['visor']) * np.ones((n, 1)), out)
    if who == 'devil':
        rr = col[:, 0] / (col[:, 1] + col[:, 2] + 1e-4); blood = smooth_step((rr - 1.1) / .8) * (1 - helm) * (col[:, 0] > .012); out = out * (1 - .75 * blood[:, None]) + _hex_lin('#7a1c27') * (.75 * blood[:, None])           # dried-blood accents where the sheet is red
        horn = smooth_step(((co[:, 2] - (zt - .02)) + 4 * np.maximum(np.abs(co[:, 0]) - .06, 0)) / .03) * (co[:, 2] > zt - .12); out = out * (1 - horn[:, None]) + np.clip(col * 1.5, 0, 1) * horn[:, None]   # the horns keep their sheet colour (a red-brown), lifted
    seam = np.zeros(n, np.float32)                                                                                                     # crisp dark seams (vertex colour, zero triangles): plate / cloth boundaries, the visor perimeter, the brow line, the chest centre line and the pauldron edge
    def edge_seam(m):
        d = m[a_] != m[b_]; seam[a_[d]] = 1; seam[b_[d]] = 1
    vm_ = (visor > .5) & front; ring = np.zeros(n, bool); d_ = vm_[a_] != vm_[b_]; ring[a_[d_]] = True; ring[b_[d_]] = True; seam[ring & ~vm_ & (co[:, 2] > zt - .30)] = 1      # the visor perimeter only (a one-vertex ring)
    log('angel', 'visor verts', int(vm_.sum()), 'ring', int(ring.sum()))
    xc_ = float(np.median(co[(helm > .5) & front][:, 0])) if ((helm > .5) & front).sum() > 10 else 0.0
    brow = (helm > .5) & front & (np.abs(co[:, 2] - (zt - .135)) < .007) & (np.abs(co[:, 0] - xc_) < .10); seam[brow] = 1
    if ZJ:
        cl_ = (np.abs(co[:, 0] - ZJ['chest'][0]) < .009) & front & (co[:, 2] > ZJ['chest'][2] - .27) & (co[:, 2] < ZJ['chest'][2] + .02); seam[cl_] = 1
    out = out * (1 - seam[:, None]) + _hex_lin(PL['seam']) * seam[:, None]
    log('angel', 'seam vertices', int(seam.sum()))
    log('angel', 'repaint: plate weight mean', round(float(wp.mean()), 3), 'plates >.5:', int((wp > .5).sum()), 'of', n, 'helmet verts', int((helm > .5).sum()))
    return np.clip(out, 0, 1).astype(np.float32)


def da_fix_colours(body, col, who):
    """the painted-out wing / halo / sword areas of the crop are paper-coloured: a vertex whose projection landed there (spikes, gauntlet edges) would take the paper colour. Those vertices take the median body colour of their own height band instead (the Devil: anything light that is not red; the Angel: a vertex within a hair of the paper colour)."""
    co = np.array([v.co for v in body.data.vertices]); lin = col[:, :3]; lum = lin.mean(1); sat = lin.max(1) - lin.min(1)
    if who == 'devil': bad = (lum > .20) & (sat < .12)
    else: bad = (np.abs(lin - (.855 ** 2.2)).max(1) < .045)
    ok = ~bad; z = co[:, 2]; out = col.copy(); band = np.floor(z / .08).astype(int); allm = np.median(lin[ok], 0)
    for b in np.unique(band[bad]):
        m = ok & (np.abs(band - b) <= 1); out[bad & (band == b), :3] = np.median(lin[m], 0) if m.sum() > 20 else allm
    log(who, 'paper-coloured vertices repaired:', int(bad.sum()))
    out = angel_repaint(body, out, co, who)
    ca = body.data.color_attributes['Col']; ca.data.foreach_set('color', np.concatenate([out, np.ones((len(out), 1))], 1).astype(np.float32).ravel()); body.data.update(); return out


def da_sharpen(o, deg=DA_SHARP):
    bm = bmesh.new(); bm.from_mesh(o.data); lim = math.radians(deg); n = 0
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.link_faces[0].normal.angle(e.link_faces[1].normal) > lim: e.smooth = False; n += 1
    bm.to_mesh(o.data); bm.free(); o.data.update(); return n


def da_core(body0):
    co = np.array([v.co for v in body0.data.vertices]); ztop = float(co[np.abs(co[:, 0]) < .045][:, 2].max()); k = ztop / 1.63; return co, ztop, k


def run_da(who, sizes=('full', 'mobile')):
    for o in list(objs()): objs().remove(o, do_unlink=True)
    cfg = CFG[who]; body0 = import_raw(cfg['raw'], who + '_hi'); keep_islands(body0, .02); normalise(body0, BODY_H[who]); co0, ztop, k = da_core(body0)
    J0 = fit_arms(body0, joint_table(k)); J = king_adduct_J(J0); res = {}; log(who, 'helmet top', round(ztop, 3), 'k', round(k, 3), 'elbow / wrist x', round(J['fAL'][0], 3), round(J['handL'][0], 3), round(J['fAR'][0], 3), round(J['handR'][0], 3))
    for q in sizes:
        t = TRIS_DA[who][q]; tgt = t['body']
        for attempt in range(3):
            body = body0.copy(); body.data = body0.data.copy(); body.name = who + '_' + q; bpy.context.scene.collection.objects.link(body); bpy.context.view_layer.update()
            globals()['_DA_J'] = J; n = decimate(body, tgt); smooth_shade(body); col, feat = project_colours(body, cfg['crop'], head_z=9.0, lift=DA_LIFT[who], feat_rows=.20); col = da_fix_colours(body, col, who); co = np.array([v.co for v in body.data.vertices]); zz = co[:, 2]
            add_masks(body, who, col, DIM['hips'] * k)
            co_, F_, col_, att_ = mesh_arrays(body); co_ = king_adduct(co_, J0); set_mesh(body, co_, F_, col_, att_)                                            # the arms hang closer to the coat (the King's baked adduction: 7 degrees about the shoulder), before skinning
            co = np.array([v.co for v in body.data.vertices]); zz = co[:, 2]; legd = np.full(len(co), 9.0); near = np.full(len(co), 9.0)
            for s_ in 'LR':
                hd = np.array(J['hand' + s_]); near = np.minimum(near, np.minimum(seg_dist(co, np.array(J['fA' + s_]), hd), seg_dist(co, hd, hd + (0, 0, -.12))))
                legd = np.minimum(legd, np.minimum(seg_dist(co, np.array(J['th' + s_]), np.array(J['sh' + s_])), seg_dist(co, np.array(J['sh' + s_]), np.array(J['ft' + s_]))))
            skw = smooth_step((legd - .095) / .03) * smooth_step((DIM['hips'] * k - zz) / (.43 * k)) * smooth_step((zz - DA_HEM * k) / .08) * ~((np.abs(co[:, 0]) > .22 * k) & (zz > .62 * k))      # the coat = what stands off the legs, from the hips down
            for nm, arr in (('_SKIRT', skw), ('_HAIR', np.zeros(len(co)))):
                if nm in body.data.attributes: body.data.attributes.remove(body.data.attributes[nm])
                a = body.data.attributes.new(nm, 'FLOAT', 'POINT'); a.data.foreach_set('value', arr.astype(np.float32))
            ao = build_armature(da_joints(who, body, J, ztop, k), 'L5rig_' + q, da_parent(who), da_tips(who, J))
            co_, F_, col_, att_ = mesh_arrays(body); zz = co_[:, 2]; armblk = smooth_step((.90 * k - zz) / .04) * (near > .085)
            M_, names_ = skin(body, ao, J, True, None, skirt=skw, skirt_leg=KING_SK, skirt_keep2=KING_SK, coat=(skw, KING_COAT_PASSES), arm_block=armblk, arm_radius=.070 * k, write=False, foot_cap=True, sc=k, arm_ramp=KING_RAMP)
            hz = J['neck'][2] + .01; tt = smooth_step((zz - hz) / .05)[:, None]; one = np.zeros_like(M_); one[:, names_.index('head')] = 1.0; M_ = (1 - tt) * M_ + tt * one                       # everything from the neck up (helmet, horns, collar top) is head, weight 1.0
            cuff = np.zeros(len(co_), bool)
            for s_, sd_ in (('L', 1), ('R', -1)):
                e_, w_ = np.array(J['fA' + s_]), np.array(J['hand' + s_]); a_ = e_ + .7 * (w_ - e_); b_ = w_ + np.array([0, 0, -.13]); cuff |= (seg_dist(co_, a_, b_) < KING_CUFF * k) & (co_[:, 0] * sd_ > .19 * k)
            co_, F_, col_, att_, M_, flat = split_seam(co_, F_, col_, att_, M_, names_, z0=J['uAL'][2] - .20 * k, seeds=cuff); set_mesh(body, co_, F_, col_, att_, flat); write_skin(body, ao, names_, M_)
            tot = len(body.data.polygons); log(who, q, 'body triangles', tot, 'target', t['body'], 'attempt', attempt)
            if abs(tot - t['body']) < .035 * t['body'] or attempt == 2: break
            tgt = int(tgt - (tot - t['body'])); objs().remove(body, do_unlink=True); objs().remove(ao, do_unlink=True)
        log(who, q, 'sharp edges', da_sharpen(body))
        yb = float(ray(body, (0, 1.2, J['uAL'][2]), (0, -1, 0), 2.4)[0][1]) if ray(body, (0, 1.2, J['uAL'][2]), (0, -1, 0), 2.4)[0] is not None else .13
        hc = np.array([v.co for v in body.data.vertices]); hm = hc[hc[:, 2] > ztop - .10]; ctx = dict(yb=yb, sh=float(J['uAL'][2]), ztop=ztop, cx=float(np.median(hm[:, 0])), cy=float(np.median(hm[:, 1])))
        ctx['grip'] = tuple(np.median(hc[np.linalg.norm(hc - (np.array(J['handR']) + (0, 0, -.04)), axis=1) < .07], 0)) if who == 'angel' else None
        exp = [ao, body] + eye_slits(body, ao, who, feat, ztop, q)
        if who == 'devil': exp += [devil_wings(ao, ctx, q)]
        else: exp += [angel_wings(ao, ctx, q), angel_halo(ao, ctx, q), angel_sword(ao, ctx, q), angel_lights(body, ao, J, q)]
        log(who, q, 'ctx', {k_: (round(v, 3) if isinstance(v, float) else v) for k_, v in ctx.items() if k_ != 'grip'}, 'grip', ctx['grip'])
        export(exp, os.path.join(OUT, who + '_' + q + TEXSUF + '.glb'), tex=False); res[q] = n
        for e in exp: objs().remove(e, do_unlink=True)
    return res


def da_joints(who, body, J, ztop, k):
    """the 17 fitted joints plus the extra bones: wing_L/R (at the shoulder blades, behind the chest), wingB_L/R (the outer wing), and the Angel's halo (above the head)"""
    Jx = dict(J); sh = J['uAL'][2]; hit = ray(body, (0, 1.2, sh), (0, -1, 0), 2.4)[0]; yb = float(hit[1]) if hit is not None else .13
    hm = np.array([v.co for v in body.data.vertices]); hm = hm[hm[:, 2] > ztop - .10]; cx, cy = float(np.median(hm[:, 0])), float(np.median(hm[:, 1]))
    for S, sd in (('L', 1), ('R', -1)):
        if who == 'devil': Jx['wing_' + S] = (sd * .13, yb + .03, sh - .04); Jx['wingB_' + S] = (sd * .27, yb + .10, sh + .22)
        else: Jx['wing_' + S] = (sd * .12, yb + .06, sh - .02); Jx['wingB_' + S] = (sd * .22, yb + .10, sh + .08)
    if who == 'angel': Jx['halo'] = (cx, cy + .02, ztop + .11)
    return Jx


def da_parent(who):
    P_ = dict(PARENT)
    for S in 'LR': P_['wing_' + S] = 'chest'; P_['wingB_' + S] = 'wing_' + S
    if who == 'angel': P_['halo'] = 'head'
    return P_


def da_tips(who, J):
    sh = J['uAL'][2]; t = {}
    for S, sd in (('L', 1), ('R', -1)):
        if who == 'devil': t['wing_' + S] = (sd * .27, .23, sh + .22); t['wingB_' + S] = (sd * .36, .30, sh + .37)
        else: t['wing_' + S] = (sd * .22, .16, sh + .08); t['wingB_' + S] = (sd * .42, .30, sh + .35)
    if who == 'angel': t['halo'] = (0, 0, 0)
    return {k_: v for k_, v in t.items() if k_ != 'halo'}
