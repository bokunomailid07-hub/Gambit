"""Void Gambit - Level 5, the White Knight (rust-and-ivory mech, burning crown) and the Black Knight (obsidian plate, deer-skull helm, frost claws). Loaded by l5_pipeline.py after l5_da.py (exec'd into its globals:
   every helper of both files is available).

   run('white_knight') / run('black_knight')  ->  play/assets/l5/<id>_full.glb and <id>_mobile.glb

   Input : tools/raw_glb/level5_raw/<id>_raw.glb (Hunyuan3D-2mini, single image: the front view of tools/raw_glb/concepts/l5_<team>_knight_turnaround.png cut out on white, with the thin parts removed first)
           and that crop, tools/raw_glb/inputs/level5/crops/<id>_front_clean.png (the colours are projected from it).
   The sculpt carries the body, the armour plates and the helmet. What image-to-3D would fuse or break is built here as props (same approach as the Devil's wings and the Angel's halo):
     White Knight : the crown's five spikes (the sculpt's crown top is cut flat in the crop), two upper back exhaust stacks and two lower thrusters with emissive orange throats, emissive eye slits.
                    Fx anchors (empties): crown_fire (above the crown: the flame), exhaust_L / exhaust_R (upper stack mouths: smoke), exhaustB_L / exhaustB_R (lower thrusters: heat), eye_L / eye_R (the beams start here).
     Black Knight : two branching antlers with icicles on the skull, emissive ice-blue eyes. Fx anchors: eye_L / eye_R, antler_L / antler_R (tips). The frost wisps on the claws are an effect in play/js/l5_kn.js (the rig's hand_grab anchors).
   Every head prop is weighted 1.0 to head; the exhausts to chest. Hard edges (> 35 degrees) are split and props are flat shaded, so the inverted-hull ink stays crisp (as l5_da.py)."""
KN_H = {'white_knight': 1.86, 'black_knight': 1.80}; BODY_H.update(KN_H)                                     # sculpt top: the White's flat crown rim, the Black's skull (the antlers stand on top, about +.34 m)
TRIS_KN = {'white_knight': {'full': dict(body=14400), 'mobile': dict(body=4400)}, 'black_knight': {'full': dict(body=14200), 'mobile': dict(body=4300)}}
CFG.update({'white_knight': dict(raw='white_knight', crop='white_knight_front_clean.png', tris=None), 'black_knight': dict(raw='black_knight', crop='black_knight_front_clean.png', tris=None)})
DA_LIFT.update({'white_knight': (.72, 1.22), 'black_knight': (.82, 1.28)})                                # (gamma, gain): the sheet's white plates carry heavy painted shading (figure median .37 sRGB), the lift brings the ceramic back to white
DA_COL.update(eye_white_knight='#ff7a1a', eye_black_knight='#b8f3ff')
KN_EYE = {'white_knight': dict(dz=.235, x=.040, hw=.026, hh=.0095), 'black_knight': dict(dz=.105, x=.050, hw=.016, hh=.0110)}      # eye centre below the sculpt top, half spacing, slit half width / height (measured on the crops)
KN_COL = dict(spike='#d9d5cc', spike_dark='#3b342e', stack='#5c564f', throat='#ff6a10', antler='#262a31', ice='#bfe6ff')


def kn_fix_colours(body, col, who):
    """the crop is the figure cut out on WHITE paper: a vertex whose projection lands off the figure (a spike tip, a gauntlet edge, the painted-out flame / antler zones) takes pure white.
       Those vertices take the median colour of their own height band instead (a white armour plate stays light grey, never paper white)."""
    co = np.array([v.co for v in body.data.vertices]); lin = col[:, :3]; bad = lin.min(1) > .90; ok = ~bad; z = co[:, 2]; out = col.copy(); band = np.floor(z / .08).astype(int); allm = np.median(lin[ok], 0)
    for b in np.unique(band[bad]):
        m = ok & (np.abs(band - b) <= 1); out[bad & (band == b), :3] = np.median(lin[m], 0) if m.sum() > 20 else allm
    log(who, 'paper-coloured vertices repaired:', int(bad.sum()), 'of', len(co))
    ca = body.data.color_attributes['Col']; ca.data.foreach_set('color', np.concatenate([out, np.ones((len(out), 1))], 1).astype(np.float32).ravel()); body.data.update(); return out


# ------------------------------------------------------------------------------------------------ White Knight props
def wk_props(body, ao, ctx, q):
    """the crown's five spikes on the helmet rim, two upper back exhaust stacks above the shoulder blades and two lower thrusters on the backpack, each with an emissive throat; the fx empties"""
    full = q == 'full'; P = PartsW(); SEG = 8 if full else 6
    mats = [metal_mat('vm_kn_spike', KN_COL['spike'], .55, .25), metal_mat('vm_kn_stack', KN_COL['stack'], .45, .55), flat_mat('im_pulse_kn_throat', KN_COL['throat'], .5, KN_COL['throat'], 2.6)]
    SPIKE, STACK, THROAT = 0, 1, 2; zt, cx, cy = ctx['ztop'], ctx['cx'], ctx['cy']
    hc = np.array([v.co for v in body.data.vertices]); rim = hc[hc[:, 2] > zt - .05]; rx = float(np.percentile(np.abs(rim[:, 0] - cx), 92)); ry = float(np.percentile(np.abs(rim[:, 1] - cy), 92))
    for ang, h, w in ((0, .17, .040), (.62, .13, .034), (-.62, .13, .034), (1.22, .10, .030), (-1.22, .10, .030)):   # angle from the front (radians, + = the character's left), height, base width
        base = np.array([cx + math.sin(ang) * rx * .92, cy - math.cos(ang) * ry * .92, zt - .025]); out = unit([math.sin(ang), -math.cos(ang), 0]); up = unit(np.array([0, 0, 1]) + out * .32)
        pts = [base, base + up * h * .55, base + up * h]; prism_blade(P, pts, [w, w * .55, .002], w * .55, out, SPIKE, 'head')
    for sd in (1, -1):
        S = 'L' if sd > 0 else 'R'; yb = ctx['yb']; sh = ctx['sh']
        a = np.array([sd * .135, yb + .05, sh - .02]); d = unit([sd * .10, .42, 1.0]); b = a + d * .17                       # upper stacks: from the shoulder blades, up and back
        tube_poly(P, [a, a + d * .05, b - d * .02, b], [.040, .043, .043, .047], STACK, 'chest', SEG)
        P.add(*disc(b - d * .004, d, .036, SEG), THROAT, 'chest'); ctx['ex_' + S] = b + d * .02
        c = np.array([sd * .105, yb + .09, sh - .30]); e = unit([sd * .35, .75, -.55]); f = c + e * .10                           # lower thrusters: out of the backpack, down and back
        tube_poly(P, [c, c + e * .03, f], [.034, .036, .040], STACK, 'chest', SEG)
        P.add(*disc(f - e * .003, e, .031, SEG), THROAT, 'chest'); ctx['exB_' + S] = f + e * .02
    o = parts_object(P, 'kn_props_' + q, mats, ao); log('white_knight props', q, len(P.T), 'triangles')
    em = [empty('crown_fire', (cx, cy, zt + .06), ao, 'head', True)]
    for S in 'LR': em += [empty('exhaust_' + S, tuple(ctx['ex_' + S]), ao, 'chest', True), empty('exhaustB_' + S, tuple(ctx['exB_' + S]), ao, 'chest', True)]
    return [o] + em


def disc(c, n, r, seg):
    n = unit(n); u = unit(np.cross(n, (0, 0, 1) if abs(n[2]) < .9 else (1, 0, 0))); w = np.cross(n, u); c = np.asarray(c, float)
    V = [c] + [c + r * (math.cos(2 * math.pi * k / seg) * u + math.sin(2 * math.pi * k / seg) * w) for k in range(seg)]; T = [(0, 1 + k, 1 + (k + 1) % seg) for k in range(seg)]; return V, T


# ------------------------------------------------------------------------------------------------ Black Knight antlers
def bk_antlers(body, ao, ctx, q):
    """two antlers on the skull: a main beam that sweeps out, back and up, four tines rising off its front / top, a brow tine forward, small icicles hanging under the beam. Tapered tubes, weighted to head."""
    full = q == 'full'; P = PartsW(); SEG = 6 if full else 4; NB = 9 if full else 6
    mats = [metal_mat('vm_kn_antler', KN_COL['antler'], .62, .15), flat_mat('kn_ice', KN_COL['ice'], .25, '#4fb8ff', .35)]
    ANT, ICE = 0, 1; zt, cx, cy = ctx['ztop'], ctx['cx'], ctx['cy']; tips = {}
    for sd in (1, -1):
        r0 = np.array([cx + sd * .040, cy + .015, zt - .018])
        beam = bez(r0, r0 + np.array([sd * .17, .05, .10]), r0 + np.array([sd * .23, .08, .30]), NB)
        tube_poly(P, beam, list(np.linspace(.020, .006, NB)), ANT, 'head', SEG)
        for t_, ln, lean in ((.18, .085, (sd * -.25, -.85, .45)), (.42, .12, (sd * .10, -.20, 1.0)), (.62, .11, (sd * .35, -.10, 1.0)), (.80, .09, (sd * .55, .10, .9))):   # brow tine forward, then three rising
            i = int(t_ * (NB - 1)); p = beam[i]; d = unit(lean); m = p + d * ln * .55 + np.array([sd * .015, 0, .01]); tip = p + d * ln
            tube_poly(P, [p, m, tip], [.012 - .004 * t_, .007, .0015], ANT, 'head', SEG)
        if full:
            for t_ in (.25, .48, .70):                                                                                       # icicles under the beam
                i = int(t_ * (NB - 1)); p = beam[i] - np.array([0, 0, .006]); tube_poly(P, [p, p + np.array([0, 0, -.035]), p + np.array([0, 0, -.06])], [.0065, .004, .0008], ICE, 'head', 4)
        tips[sd] = beam[-1]
    o = parts_object(P, 'kn_antlers_' + q, mats, ao); log('black_knight antlers', q, len(P.T), 'triangles')
    return [o, empty('antler_L', tuple(tips[1]), ao, 'head', True), empty('antler_R', tuple(tips[-1]), ao, 'head', True)]   # fx anchors: the cold vapour pours off the antler tips


# ------------------------------------------------------------------------------------------------ build
def run_kn(who, sizes=('full', 'mobile')):
    for o in list(objs()): objs().remove(o, do_unlink=True)
    cfg = CFG[who]; body0 = import_raw(cfg['raw'], who + '_hi'); keep_islands(body0, .02, purge=True); normalise(body0, BODY_H[who]); co0, ztop, k = da_core(body0)
    J0 = fit_arms(body0, joint_table(k)); J = king_adduct_J(J0); res = {}; log(who, 'sculpt top', round(ztop, 3), 'k', round(k, 3), 'elbow / wrist x', round(J['fAL'][0], 3), round(J['handL'][0], 3), round(J['fAR'][0], 3), round(J['handR'][0], 3))
    for q in sizes:
        tb = TRIS_KN[who][q]['body']; tgt = tb
        for attempt in range(3):
            body = body0.copy(); body.data = body0.data.copy(); body.name = who + '_' + q; bpy.context.scene.collection.objects.link(body); bpy.context.view_layer.update()
            globals()['_DA_J'] = J; n = decimate(body, tgt); smooth_shade(body); col, feat = project_colours(body, cfg['crop'], head_z=9.0, lift=DA_LIFT[who], feat_rows=.20); col = kn_fix_colours(body, col, who)
            for nm in ('_SKIRT', '_HAIR'):                                                                                   # mesh_arrays carries these masks through set_mesh: seed them (the real values are written below)
                if nm not in body.data.attributes: body.data.attributes.new(nm, 'FLOAT', 'POINT')
            co_, F_, col_, att_ = mesh_arrays(body); co_ = king_adduct(co_, J0); set_mesh(body, co_, F_, col_, att_)
            co = np.array([v.co for v in body.data.vertices]); zz = co[:, 2]; legd = np.full(len(co), 9.0); near = np.full(len(co), 9.0)
            for s_ in 'LR':
                hd = np.array(J['hand' + s_]); near = np.minimum(near, np.minimum(seg_dist(co, np.array(J['fA' + s_]), hd), seg_dist(co, hd, hd + (0, 0, -.12))))
                legd = np.minimum(legd, np.minimum(seg_dist(co, np.array(J['th' + s_]), np.array(J['sh' + s_])), seg_dist(co, np.array(J['sh' + s_]), np.array(J['ft' + s_]))))
            hipz = DIM['hips'] * k
            if who == 'black_knight':                                                                                        # the long torn coat: what stands off the legs from the hips down (as the Devil's)
                skw = smooth_step((legd - .095) / .03) * smooth_step((hipz - zz) / (.43 * k)) * smooth_step((zz - .16 * k) / .08) * ~((np.abs(co[:, 0]) > .24 * k) & (zz > .62 * k))
            else:                                                                                                            # the White's loincloth: the dark cloth strip between the legs, front and back
                lum = (col_[:, :3] ** (1 / 2.2)).mean(1) if len(col_) == len(co) else np.zeros(len(co))
                skw = smooth_step((hipz - .05 * k - zz) / (.30 * k)) * (zz > .38 * k) * (np.abs(co[:, 0]) < .075 * k) * (lum < .42)
            for nm, arr in (('_SKIRT', skw), ('_HAIR', np.zeros(len(co)))):
                if nm in body.data.attributes: body.data.attributes.remove(body.data.attributes[nm])
                a = body.data.attributes.new(nm, 'FLOAT', 'POINT'); a.data.foreach_set('value', arr.astype(np.float32))
            ao = build_armature(J, 'L5rig_' + q, dict(PARENT), {})
            co_, F_, col_, att_ = mesh_arrays(body); zz = co_[:, 2]; armblk = smooth_step((.90 * k - zz) / .04) * (near > .085)
            M_, names_ = skin(body, ao, J, True, None, skirt=skw, skirt_leg=KING_SK, skirt_keep2=KING_SK, coat=(skw, KING_COAT_PASSES), arm_block=armblk, arm_radius=.070 * k, write=False, foot_cap=True, sc=k, arm_ramp=KING_RAMP)
            hz = J['neck'][2] + .01; tt = smooth_step((zz - hz) / .05)[:, None]; one = np.zeros_like(M_); one[:, names_.index('head')] = 1.0; M_ = (1 - tt) * M_ + tt * one                       # the helmet / skull and everything above the neck: head, weight 1.0
            cuff = np.zeros(len(co_), bool)
            for s_, sd_ in (('L', 1), ('R', -1)):
                e_, w_ = np.array(J['fA' + s_]), np.array(J['hand' + s_]); a_ = e_ + .7 * (w_ - e_); b_ = w_ + np.array([0, 0, -.13]); cuff |= (seg_dist(co_, a_, b_) < KING_CUFF * k) & (co_[:, 0] * sd_ > .19 * k)
            co_, F_, col_, att_, M_, flat = split_seam(co_, F_, col_, att_, M_, names_, z0=J['uAL'][2] - .20 * k, seeds=cuff, min_island=max(60, int(300 * len(F_) / 14000))); set_mesh(body, co_, F_, col_, att_, flat); write_skin(body, ao, names_, M_)   # min_island scaled to the tier: the Black's thin arms under the coat are < 300 faces on Mobile
            tot = len(body.data.polygons); log(who, q, 'body triangles', tot, 'target', tb, 'attempt', attempt)
            if abs(tot - tb) < .035 * tb or attempt == 2: break
            tgt = int(tgt - (tot - tb)); objs().remove(body, do_unlink=True); objs().remove(ao, do_unlink=True)
        log(who, q, 'sharp edges', da_sharpen(body))
        h_ = ray(body, (0, 1.2, J['uAL'][2]), (0, -1, 0), 2.4)[0]; yb = float(h_[1]) if h_ is not None else .13
        hc = np.array([v.co for v in body.data.vertices]); hm = hc[hc[:, 2] > ztop - .10]; ctx = dict(yb=yb, sh=float(J['uAL'][2]), ztop=ztop, cx=float(np.median(hm[:, 0])), cy=float(np.median(hm[:, 1])))
        e = KN_EYE[who]; key = 'cyan'; fe = {key: {1: (ctx['cx'] + e['x'], ztop - e['dz']), -1: (ctx['cx'] - e['x'], ztop - e['dz'])}}
        exp = [ao, body] + eye_slits(body, ao, who, fe, ztop, q, hw=e['hw'], hh=e['hh'])
        exp += wk_props(body, ao, ctx, q) if who == 'white_knight' else bk_antlers(body, ao, ctx, q)
        log(who, q, 'ctx', {k_: (round(v, 3) if isinstance(v, float) else v) for k_, v in ctx.items() if not k_.startswith('ex')})
        export(exp, os.path.join(OUT, who + '_' + q + TEXSUF + '.glb'), tex=False); res[q] = n
        for x_ in exp: objs().remove(x_, do_unlink=True)
    return res
