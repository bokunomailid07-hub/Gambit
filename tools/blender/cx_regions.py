"""Void Gambit - Theme 3: symmetric zone-based material slots for a sculpted humanoid (used by cx_pipeline.py --regions).

A generated mesh (Hunyuan3D, Tripo, ...) carries no panel lines, so the armour / undersuit / glow / cloth / metal / rubber / leather split cannot be read off the sculpt. It is *painted* here from
  - the body part each face belongs to (dominant skin-weight bone, side letter dropped), which gives a clean limb / torso / head segmentation that respects the geometry,
  - the face's height and its distance from the midline (|x|),
  - its normal: `inner` is the normal component pointing at the body's midline, so one rule serves both arms and both legs,
and finally mirrored: the +x half is authoritative and every -x face takes the label of its mirrored partner, so the two sides are identical face for face.

Coordinates are the pipeline's normalised Blender frame: x = the character's left, -y = front, z up, feet on z = 0, height = the rig's H (1.4 for the Theme 3 humanoids).
Landmarks (from the game skeleton): hips .728, waist .84, chest 1.022, neck 1.218, head 1.288, shoulder 1.162, elbow .938, wrist .728, knee .371, ankle .063.
"""
import numpy as np

ARM, SUIT, EMI, METAL, CLOTH, RUBBER, LEATHER = range(7)
SLOTS = (('Armor_Mat', '#eae7e1', .55, None), ('Undersuit_Mat', '#1b2830', .75, None), ('Emissive_Energy_Mat', '#00f5d4', .4, '#00f5d4'),
         ('Metal_Mat', '#b7c4cc', .30, None), ('Cloth_Mat', '#cfeee6', .85, None), ('Rubber_Mat', '#243942', .90, None), ('Leather_Mat', '#6b8288', .65, None))


def part_names(bone):
    """Skin-weight bone name -> body part: uL -> u, scfR_0 -> scf, chest -> chest."""
    if bone.startswith('scf'): return 'scf'
    if bone.startswith('tail'): return 'tail'
    if bone.startswith('hair'): return 'hair'
    if bone.startswith('cape'): return 'cape'
    if bone[:2] in ('lg', 'lk', 'lf') and len(bone) == 4: return bone[:3]                       # Void Mite legs: lg1L -> lg1 (root), lk1L (knee), lf1L (foot)
    if bone.startswith('jaw'): return 'jaw'
    return bone[:-1] if len(bone) in (2, 3) and bone[-1] in 'LR' else bone


PARTS = ('head', 'neck', 'scf', 'chest', 'spine', 'hips', 'u', 'f', 'h', 't', 'k', 'a', 'm', 'sy', 'sz', 'sw', 'tail', 'hair', 'cape', 'um', 'fm', 'hm', 'ul', 'fl', 'hl', 'lg1', 'lg2', 'lg3', 'lk1', 'lk2', 'lk3', 'lf1', 'lf2', 'lf3', 'jaw')      # the Void Mite adds three leg pairs (root lg, knee lk, foot lf) and the jaws; Eclipse Empress adds the mantle (cape) and the middle (um fm hm) and lower (ul fl hl) arm pairs; Rift Stalker adds the metatarsal (m), the scythe arm (sy upper arm, sz forearm, sw blade) and the tail; Nova Sovereign the hair chain


def strider(cen, nrm, part, P=None, mirrored=True):
    """Phase Strider zones. cen / nrm: (n,3) face centres and normals; part: (n,) body-part strings. Returns int labels (n,). P overrides the tunables."""
    p = dict(HEAD_Z=1.262, FIN_Z=1.335, FIN_AX=.074, JAW_Z0=1.256, JAW_Z=1.276, VIS_ZC=1.302, VIS_H=.0085, VIS_AX=.062, VIS_V=.015, COL_Z0=1.19, COL_Z1=1.262, COL_FRONT_Z=1.222, COL_R=.115, TRIM_Z=1.246,
             ELB=(.905, .985), SHOULDER_Z=1.10, IN_T=.012, BACK_T=.022, BLADE_AX=.238, EDGE_AX=.262, HILT_Z=.80, HAND_Z=.74, SOLE_Z=.032, KNEE=(.30, .45), DEV_LIN=0)
    if P: p.update(P)
    z = cen[:, 2]; ax = np.abs(cen[:, 0]); sg = np.where(cen[:, 0] >= 0, 1, -1); ni = -nrm[:, 0] * sg; nf = -nrm[:, 1]; nb = nrm[:, 1]; nu = nrm[:, 2]
    r = np.sqrt(cen[:, 0] ** 2 + (cen[:, 1] + .01) ** 2)

    def dev(sel, bin_=.03):
        """Per-face offset from the limb's own centre line (median over z bins of the selected faces): inward (toward the midline) and backward, both in metres. Position based, so the zone edges
        are smooth lines instead of following the noise in the face normals."""
        zi = np.clip((z / bin_).astype(int), 0, int(1.45 / bin_)); n = zi.max() + 1; ax_c = np.full(n, np.nan); y_c = np.full(n, np.nan)
        for b in np.unique(zi[sel]): m = sel & (zi == b); ax_c[b] = np.median(ax[m]); y_c[b] = np.median(cen[m, 1])
        ok = np.isfinite(ax_c); ii = np.where(ok)[0]; ax_c = np.interp(np.arange(n), ii, ax_c[ii]); y_c = np.interp(np.arange(n), ii, y_c[ii])
        if p['DEV_LIN']:                                                           # per-texel baking: interpolate between the bin centres so the zone edge is a smooth curve, not a staircase
            zf = np.clip(z / bin_ - .5, 0, n - 1); return np.interp(zf, np.arange(n), ax_c) - ax, cen[:, 1] - np.interp(zf, np.arange(n), y_c)
        return ax_c[zi] - ax, cen[:, 1] - y_c[zi]
    lab = np.full(len(cen), ARM, np.int8)
    if np.asarray(part).dtype.kind in 'iu': is_ = lambda *ns: np.isin(part, [PARTS.index(n) for n in ns])      # integer part codes (per-texel baking)
    else: is_ = lambda *ns: np.isin(part, ns)

    # ---- torso: dark flex bands at the waist with a light centre plate, dark groin, armour elsewhere
    waist = is_('spine') & (z < .985); lab[waist] = SUIT; lab[waist & (ax < .045) & (nf > .30)] = ARM
    hips = is_('hips'); lab[hips & (z < .765) & (ax < .08)] = SUIT; lab[hips & (z < .86) & (z > .70) & (nb > .35) & (ax < .05)] = SUIT
    # ---- legs: inner thigh and the back of the knee are suit; the boot sole is rubber
    leg = is_('t', 'k')
    tin, tback = dev(leg); lab[is_('t') & (tin > p['IN_T'])] = SUIT
    lab[leg & (z > p['KNEE'][0]) & (z < p['KNEE'][1]) & (tback > p['BACK_T'])] = SUIT
    sole = is_('a') & ((z < p['SOLE_Z']) | (nu < -.45)); lab[sole] = RUBBER
    # ---- arms: pauldron armour, suit on the inner side and at the elbow, blade on the outside of the forearm, gloves
    arm = is_('u', 'f', 'h')
    ain, _ = dev(is_('u', 'f') & (ax < p['BLADE_AX']))
    lab[is_('u') & (z < p['SHOULDER_Z']) & (ain > p['IN_T'])] = SUIT
    lab[is_('f') & (ain > p['IN_T'])] = SUIT
    lab[arm & (z > p['ELB'][0]) & (z < p['ELB'][1])] = SUIT
    blade = is_('f', 'h') & (ax > p['BLADE_AX']) & (z < .93)
    lab[blade] = ARM; lab[blade & (ax > p['EDGE_AX'])] = EMI; lab[blade & (z > p['HILT_Z'])] = METAL
    lab[is_('h') & (z < p['HAND_Z']) & ~blade] = LEATHER
    # ---- neck: cloth scarf collar with an energy trim on its upper rim, suit recess at the nape
    col = (z > p['COL_Z0']) & (z < np.where(nf > .15, p['COL_FRONT_Z'], p['COL_Z1'])) & (r < p['COL_R']) & ~is_('u')       # at the front the collar stops under the chin
    lab[col] = CLOTH; lab[col & (z > p['TRIM_Z'] - (p['COL_Z1'] - p['COL_FRONT_Z']) * (nf > .15)) & (nu > .20)] = EMI; lab[col & (nb > .30) & (ax < .035)] = SUIT
    lab[is_('neck') & (z < p['COL_Z0'])] = SUIT
    # ---- helmet: armour shell, metal fins and jaw, glowing V visor
    head = z >= p['HEAD_Z']
    lab[head] = ARM; lab[head & (z > p['FIN_Z']) & (ax > p['FIN_AX'])] = METAL; lab[head & (z > p['JAW_Z0']) & (z < p['JAW_Z']) & (nf > .25)] = METAL
    vis = head & (nf > .30) & (ax < p['VIS_AX']) & (np.abs(z - (p['VIS_ZC'] + p['VIS_V'] * ax / p['VIS_AX'])) < p['VIS_H'])        # thin V slit: lowest at the centre line
    lab[vis] = EMI
    return mirror(cen, lab) if mirrored else lab


def smooth(lab, adj, iters=4, groups=((ARM, SUIT), (LEATHER, ARM), (CLOTH, ARM), (CLOTH, SUIT))):
    """Remove ragged spurs along the zone borders: a face flips to a neighbouring class when at least 2/3 of its neighbours in the same pair of classes are that class. Glow, metal and rubber are small
    by design (visor, fins, blade edge, soles) and are never touched. adj: list of neighbour index lists (shared-edge faces)."""
    lab = lab.copy()
    for _ in range(iters):
        new = lab.copy()
        for i, nb in enumerate(adj):
            for pair in groups:
                if lab[i] not in pair: continue
                c = [lab[j] for j in nb if lab[j] in pair]; other = pair[0] if lab[i] == pair[1] else pair[1]
                if len(c) >= 2 and sum(1 for k in c if k == other) * 3 >= len(c) * 2: new[i] = other; break
        lab = new
    return lab


def mirror(cen, lab):
    """+x half is authoritative: each -x face copies the label of the +x face nearest to its mirror image; faces on the midline keep their own."""
    src = np.where(cen[:, 0] > .004)[0]; dst = np.where(cen[:, 0] < -.004)[0]; out = lab.copy()
    A = cen[src]; B = cen[dst] * np.array([-1, 1, 1])
    for i in range(0, len(dst), 512):
        d = ((B[i:i + 512, None, :] - A[None, :, :]) ** 2).sum(-1); out[dst[i:i + 512]] = lab[src[d.argmin(1)]]
    return out


def stalker(cen, nrm, part, P=None, mirrored=True):
    """Rift Stalker (black knight) zones. Same frame as strider(): x = character's left, -y = front, z up, H = 1.42, tail towards +y. Obsidian armour everywhere, with
    METAL for the talons, the scythe blades and the tail blade, SUIT (deep violet) for the neck, pelvis and inner thighs, EMI for the eye slits and the chest fracture.
    The magenta vein work is not placed here: the bake takes it from the turnaround art."""
    p = dict(EYE_Z=1.19, EYE_AXC=.043, EYE_L=.026, EYE_T=.0105, EYE_SL=.5, CORE_Z=1.0, CORE_H=.04, CORE_AX=.028, CLAW_Z=.585, TOE_Z=.05, TAIL_TIP_Y=.58, THIGH_IN=.058, PELVIS_Z=.76)
    if P: p.update(P)
    z = cen[:, 2]; ax = np.abs(cen[:, 0]); nf = -nrm[:, 1]
    lab = np.full(len(cen), ARM, np.int8)
    is_ = (lambda *ns: np.isin(part, [PARTS.index(n) for n in ns])) if np.asarray(part).dtype.kind in 'iu' else (lambda *ns: np.isin(part, ns))
    lab[is_('neck')] = SUIT
    lab[is_('hips') & (z < p['PELVIS_Z']) & (ax < .09)] = SUIT; lab[is_('t') & (ax < p['THIGH_IN']) & (z > .45)] = SUIT
    lab[is_('h') & (z < p['CLAW_Z'])] = METAL; lab[is_('a', 'm') & (z < p['TOE_Z'])] = METAL; lab[is_('sw')] = METAL; lab[is_('tail') & (cen[:, 1] > p['TAIL_TIP_Y'])] = METAL
    head = is_('head')
    u = ax - p['EYE_AXC']                                           # almond slits (sheet front view): centred .043 off the midline, tilted so the inner end sits lower, pointed at both ends
    half = p['EYE_T'] * np.sqrt(np.clip(1 - (u / p['EYE_L']) ** 2, 0, 1)) + .0012
    lab[head & (nf > .30) & (np.abs(u) < p['EYE_L']) & (np.abs(z - (p['EYE_Z'] + p['EYE_SL'] * u)) < half)] = EMI
    lab[is_('chest') & (nf > .45) & (ax < p['CORE_AX']) & (np.abs(z - p['CORE_Z']) < p['CORE_H'])] = EMI
    return mirror(cen, lab) if mirrored else lab


def queen(cen, nrm, part, P=None, mirrored=True):
    """Nova Sovereign (white queen) zones. Same frame as strider(); H = 1.62. Ivory armour everywhere, with dark SUIT bands where the sheet shows the under-suit (neck, inner arms and elbows, midriff,
    hip flex, inner thighs and knees), CLOTH for the hair chain (the front locks are added from the art's mint colour in cx_pipeline) and EMI for the visor band and hand-placed gems (GEMS).
    Everything is a function of |x|, height, part and normal, so both sides match; the bake evaluates it per texel with mirrored=False (her right forearm is raised, so a mirrored copy of the left arm would not fit)."""
    p = dict(VIS_Z=1.447, VIS_H=.011, VIS_AX=.055, ELBOW=(.17, 0.0, 1.03), ELBOW_R=.05)
    if P: p.update(P)
    z = cen[:, 2]; ax = np.abs(cen[:, 0]); nf = -nrm[:, 1]; nb = nrm[:, 1]; sg = np.where(cen[:, 0] >= 0, 1, -1); ni = -nrm[:, 0] * sg
    lab = np.full(len(cen), ARM, np.int8)
    is_ = (lambda *ns: np.isin(part, [PARTS.index(n) for n in ns])) if np.asarray(part).dtype.kind in 'iu' else (lambda *ns: np.isin(part, ns))
    lab[is_('neck')] = SUIT
    lab[is_('u', 'f') & (ni > .5) & (z < 1.2)] = SUIT                                                                       # inner side of the arms
    ex, ey, ez = p['ELBOW']; lab[is_('u', 'f') & ((ax - ex) ** 2 + (cen[:, 1] - ey) ** 2 + (z - ez) ** 2 < p['ELBOW_R'] ** 2)] = SUIT      # elbow joint
    lab[is_('spine', 'chest', 'hips') & (z > 1.04) & (z < 1.10) & (ax < .12)] = SUIT                                           # midriff flex band
    lab[is_('hips', 't') & (np.abs(z - .835) < .014) & (ax < .12)] = SUIT                                                      # hip flex band
    lab[is_('t') & (ni > .5) & (z < .78)] = SUIT; lab[is_('k') & (ni > .5) & (z > .34)] = SUIT                                 # inner thigh, inner knee
    lab[is_('t', 'k') & (nb > .45) & (np.abs(z - .50) < .035)] = SUIT                                                           # back of the knee
    lab[is_('hair')] = CLOTH
    lab[is_('head') & (nf > .30) & (ax < p['VIS_AX']) & (np.abs(z - p['VIS_Z']) < p['VIS_H'])] = EMI
    for gx, gz, rx, rz, fmin in GEMS:                                                  # the sheet's cyan gems and strips, placed by hand (the sculpt is too soft for the art projection to land on them)
        lab[(((ax - gx) / rx) ** 2 + ((z - gz) / rz) ** 2 < 1) & (nf > fmin) & ~is_('hair')] = EMI
    return mirror(cen, lab) if mirrored else lab


def empress(cen, nrm, part, P=None, mirrored=True):
    """Eclipse Empress (black queen) zones. Same frame as strider(); the sculpt is symmetric (one half mirrored in cx_pipeline), so the labels are a function of |x|, height, part and normal. Obsidian armour
    everywhere, RUBBER (matte) for the mantle, SUIT (deep violet) on the neck, the waist, the joints and the underside of the six arms, EMI for the eye slits and hand-placed gems (GEMS_E). The magenta vein work along
    the plates is taken from the turnaround art by the bake. H = 1.66 body, 1.9 with the horns."""
    p = dict(EYE_Z=1.592, EYE_AXC=.052, EYE_L=.03, EYE_T=.0075, EYE_SL=.45, ELBOWS=((.37, 1.33), (.31, 1.17), (.30, 1.00)), ELBOW_R=.04, VEIN_W=.0028)
    if P: p.update(P)
    z = cen[:, 2]; ax = np.abs(cen[:, 0]); nf = -nrm[:, 1]; nu = nrm[:, 2]
    lab = np.full(len(cen), ARM, np.int8)
    is_ = (lambda *ns: np.isin(part, [PARTS.index(n) for n in ns])) if np.asarray(part).dtype.kind in 'iu' else (lambda *ns: np.isin(part, ns))
    arms = ('u', 'f', 'um', 'fm', 'ul', 'fl')
    lab[is_('neck')] = SUIT
    lab[is_(*arms) & (nu < -.55)] = SUIT                                                                                   # underside of every arm
    for ex, ez in p['ELBOWS']: lab[is_(*arms) & ((ax - ex) ** 2 + (z - ez) ** 2 < p['ELBOW_R'] ** 2)] = SUIT                # elbow joints
    lab[is_('spine', 'hips') & (z > .84) & (z < .90) & (ax < .12)] = SUIT                                                   # waist flex band
    lab[is_('cape')] = RUBBER                                                                                              # the mantle: matte deep violet (the cloth kind's rim light would turn the whole cape hot pink)
    head = is_('head'); u = ax - p['EYE_AXC']                                                                              # almond eye slits, the inner end lower, pointed at both ends
    half = p['EYE_T'] * np.sqrt(np.clip(1 - (u / p['EYE_L']) ** 2, 0, 1)) + .001
    lab[head & (nf > .25) & (np.abs(u) < p['EYE_L']) & (np.abs(z - (p['EYE_Z'] + p['EYE_SL'] * u)) < half)] = EMI
    seg = lambda x0, z0, x1, z1, w: (lambda dx, dz, L2: np.hypot(ax - (x0 + dx * np.clip(((ax - x0) * dx + (z - z0) * dz) / L2, 0, 1)), z - (z0 + dz * np.clip(((ax - x0) * dx + (z - z0) * dz) / L2, 0, 1))) < w)(x1 - x0, z1 - z0, (x1 - x0) ** 2 + (z1 - z0) ** 2 + 1e-9)     # points within w of the segment (|x|, z)
    vein = np.zeros(len(cen), bool); W = p['VEIN_W']; front = nf > .2; tor = is_('chest', 'spine', 'hips')
    vein |= tor & (ax < W * .8) & (z > 1.10) & (z < 1.26) & front                                                            # sternum
    for z0 in (1.265, 1.215): vein |= tor & seg(.0, z0 - .045, .085, z0, W) & front                                          # bust chevrons
    for z0 in (1.09, 1.03, .97): vein |= tor & seg(.0, z0 - .04, .075, z0, W) & front                                        # abdomen chevrons
    vein |= tor & seg(.10, 1.07, .13, .90, W) & front; vein |= tor & seg(.085, 1.28, .13, 1.34, W) & front                    # flank line, collar line
    vein |= is_('u') & (seg(.22, 1.37, .30, 1.46, W) | seg(.25, 1.30, .36, 1.40, W))                                          # pauldron spikes' edges
    vein |= is_('f') & (ax > .355) & (ax < .385) & (z > 1.40) & (z < 1.56) & front                                           # main forearm
    vein |= is_('um', 'fm') & (np.abs(z - 1.21) < W) & front; vein |= is_('ul', 'fl') & (np.abs(z - 1.0) < W) & front          # middle / lower arm lines
    thigh = is_('t', 'k', 'hips') & front
    for x0 in (.07, .12): vein |= thigh & (np.abs(ax - x0) < W) & (z > .45) & (z < .80)                                       # thigh streaks down the robe's front
    vein |= is_('k', 'a') & front & ((np.abs(ax - .06) < W) & (z > .12) & (z < .40))                                          # shin streak
    vein |= head & (z > 1.72) & (ax > .045) & (-nrm[:, 0] * np.where(cen[:, 0] >= 0, 1, -1) > .35)                           # inner edge of the horns
    lab[vein & ~is_('cape')] = EMI
    for gx, gz, rx, rz, fmin in GEMS_E: lab[(((ax - gx) / rx) ** 2 + ((z - gz) / rz) ** 2 < 1) & (nf > fmin) & ~is_('cape')] = EMI
    return mirror(cen, lab) if mirrored else lab


def bishop(cen, nrm, part, P=None, mirrored=True):
    """Entropy Weaver (black bishop) zones. Same frame as strider(); body H = 1.7, 1.9 with the mitre and horns. The sculpt is symmetric (one half mirrored in cx_pipeline), so labels are a function of |x|, height,
    part and normal. Obsidian armour; RUBBER (matte deep violet) for the cape and the robe's front panel; SUIT on the neck and the underside of the arms; EMI (kept dim: the bake / material gain does the rest) for
    the mitre's eye slit, the two visor eyes and a few analytic magenta edge lines (scarf, sternum, robe piping, forearm vambraces, pauldron edges). Measured on the front view: 1 px = 2.16 mm."""
    p = dict(SLIT_Z0=1.60, SLIT_Z1=1.80, SLIT_W=.0055, EYE_Z=1.52, EYE_AXC=.034, EYE_L=.024, EYE_T=.0055, EYE_SL=.4, ELBOW=(.30, 1.13), ELBOW_R=.04, VEIN_W=.0026)
    if P: p.update(P)
    z = cen[:, 2]; ax = np.abs(cen[:, 0]); nf = -nrm[:, 1]; nu = nrm[:, 2]
    lab = np.full(len(cen), ARM, np.int8)
    is_ = (lambda *ns: np.isin(part, [PARTS.index(n) for n in ns])) if np.asarray(part).dtype.kind in 'iu' else (lambda *ns: np.isin(part, ns))
    arms = ('u', 'f')
    lab[is_('neck')] = SUIT
    lab[is_(*arms) & (nu < -.55)] = SUIT                                                                                   # underside of the arms
    ex, ez = p['ELBOW']; lab[is_(*arms) & ((ax - ex) ** 2 + (z - ez) ** 2 < p['ELBOW_R'] ** 2)] = SUIT                      # elbow joints
    lab[is_('cape')] = RUBBER                                                                                              # the mantle: matte deep violet
    lab[is_('hips', 't', 'k') & (nf > .2) & (ax < .11) & (z > .22) & (z < .80)] = RUBBER                                    # the robe's front panel
    head = is_('head')
    lab[head & (nf > .15) & (ax < p['SLIT_W']) & (z > p['SLIT_Z0']) & (z < p['SLIT_Z1'])] = EMI                              # the mitre's vertical eye slit
    u = ax - p['EYE_AXC']; half = p['EYE_T'] * np.sqrt(np.clip(1 - (u / p['EYE_L']) ** 2, 0, 1)) + .001
    lab[head & (nf > .25) & (np.abs(u) < p['EYE_L']) & (np.abs(z - (p['EYE_Z'] + p['EYE_SL'] * u)) < half)] = EMI           # visor eyes
    seg = lambda x0, z0, x1, z1, w: (lambda dx, dz, L2: np.hypot(ax - (x0 + dx * np.clip(((ax - x0) * dx + (z - z0) * dz) / L2, 0, 1)), z - (z0 + dz * np.clip(((ax - x0) * dx + (z - z0) * dz) / L2, 0, 1))) < w)(x1 - x0, z1 - z0, (x1 - x0) ** 2 + (z1 - z0) ** 2)
    vein = np.zeros(len(cen), bool); W = p['VEIN_W']; front = nf > .2; tor = is_('chest', 'spine', 'hips')
    vein |= tor & (ax < W * .8) & (z > 1.00) & (z < 1.16) & front                                                            # sternum line
    vein |= tor & seg(.0, 1.26, .10, 1.36, W) & front; vein |= tor & seg(.0, 1.20, .12, 1.30, W * 1.2) & front              # scarf edges across the chest
    vein |= tor & seg(.0, .96, .06, 1.00, W) & front; vein |= tor & seg(.0, .90, .06, .94, W) & front                        # abdomen chevrons
    vein |= is_('hips', 't', 'k') & front & seg(.075, .78, .095, .12, W * 1.4)                                       # robe piping, front panel edge
    vein |= is_('f') & front & seg(.31, 1.12, .37, 1.02, W * 1.2); vein |= is_('u') & front & seg(.17, 1.33, .26, 1.27, W)    # vambrace and pauldron edge lines
    lab[vein & ~(head)] = EMI
    return mirror(cen, lab) if mirrored else lab


def oracle(cen, nrm, part, P=None, mirrored=True):
    """Mycelial Oracle (white bishop) zones. Same frame as strider(); body H = 1.68, 1.8 with the antlers. Alabaster plate (ARM) on pauldrons, bodice and belt; CLOTH (soft, pale mint-ivory) for the hood, sleeves and robe; SUIT
    (pale grey-teal skin, set by suitCol) on the neck, the forearms and the hands; EMI, kept thin and dim, for the almond eyes, the three gems (brow, chest, belt) and a few pale-cyan vein lines on the bodice, the robe's front panel
    and the hood. Measured on the front view: 1 px = 2.1 mm."""
    p = dict(EYE_Z=1.546, EYE_AXC=.034, EYE_L=.032, EYE_T=.009, EYE_SL=.5, VEIN_W=.0042)
    if P: p.update(P)
    z = cen[:, 2]; ax = np.abs(cen[:, 0]); nf = -nrm[:, 1]; nu = nrm[:, 2]
    lab = np.full(len(cen), ARM, np.int8)
    is_ = (lambda *ns: np.isin(part, [PARTS.index(n) for n in ns])) if np.asarray(part).dtype.kind in 'iu' else (lambda *ns: np.isin(part, ns))
    lab[is_('cape')] = CLOTH
    lab[is_('hips', 't', 'k', 'a') & (z < .90)] = CLOTH                                                                    # the robe skirt
    lab[is_('u') & (z < 1.30) & (ax < .27)] = CLOTH                                                                         # the wide sleeves hanging from the shoulders
    lab[is_('neck')] = SUIT; lab[is_('f', 'h') & (z > 1.12)] = SUIT                                                         # bare neck, forearms and hands (above the elbow line; the sleeve and tendrils hang below it)
    lab[is_('u', 'f', 'h') & (z < 1.12) & (ax > .17)] = CLOTH                                                               # sleeves and trailing tendrils
    head = is_('head'); lab[head & (z < 1.60) & (nf > -.2)] = CLOTH                                                         # the hood (the face stays plate-coloured: the mask reads as carved bone)
    u = ax - p['EYE_AXC']; half = p['EYE_T'] * np.sqrt(np.clip(1 - (u / p['EYE_L']) ** 2, 0, 1)) + .001
    lab[head & (nf > .25) & (np.abs(u) < p['EYE_L']) & (np.abs(z - (p['EYE_Z'] + p['EYE_SL'] * u)) < half)] = EMI           # almond eyes, the outer end raised
    for gx, gz, rx, rz in ORACLE_GEMS: lab[(((ax - gx) / rx) ** 2 + ((z - gz) / rz) ** 2 < 1) & (nf > .1)] = EMI
    seg = lambda x0, z0, x1, z1, w: (lambda dx, dz, L2: np.hypot(ax - (x0 + dx * np.clip(((ax - x0) * dx + (z - z0) * dz) / L2, 0, 1)), z - (z0 + dz * np.clip(((ax - x0) * dx + (z - z0) * dz) / L2, 0, 1))) < w)(x1 - x0, z1 - z0, (x1 - x0) ** 2 + (z1 - z0) ** 2)
    vein = np.zeros(len(cen), bool); W = p['VEIN_W']; front = nf > .2; tor = is_('chest', 'spine', 'hips')
    vein |= tor & seg(.035, 1.10, .045, 1.22, W) & front; vein |= tor & seg(.07, 1.08, .085, 1.20, W) & front              # bodice filigree
    vein |= is_('hips', 't', 'k', 'cape') & front & seg(.05, .86, .06, .40, W * 1.2); vein |= is_('hips', 't', 'k', 'cape') & front & seg(.085, .80, .105, .32, W * 1.2)      # robe panel lines
    vein |= head & front & seg(.03, 1.50, .045, 1.40, W)                                                                    # hood trim beside the face
    lab[vein & ~(head & (z > 1.56))] = EMI
    return mirror(cen, lab) if mirrored else lab


def golem(cen, nrm, part, P=None, mirrored=True):
    """Monolith Warden (white rook) zones. Same frame as strider(); body H = 1.45 (head spikes included). Weathered ivory stone (ARM) everywhere; SUIT (dark slate recesses) at the neck, waist band, groin, elbows, back of the knees
    and ankles; RUBBER for the soles; EMI (thin, dim: the bake gain does the rest) for the visor eyes, the sternum spine, chest and pauldron glyph rings, the abdomen chevrons, the forearm teardrop glyphs, thigh streaks, knee bands
    and the zig-zag down the back. Measured on the sheet: 1 px = 3.4 mm, ground at y 807."""
    p = dict(EYE_Z=1.375, EYE_AXC=.04, EYE_L=.034, EYE_T=.008, EYE_SL=.3, VEIN_W=.0058, ELBOW=(.26, .99), ELBOW_R=.06)
    if P: p.update(P)
    z = cen[:, 2]; ax = np.abs(cen[:, 0]); nf = -nrm[:, 1]; nb = nrm[:, 1]; nu = nrm[:, 2]
    lab = np.full(len(cen), ARM, np.int8)
    is_ = (lambda *ns: np.isin(part, [PARTS.index(n) for n in ns])) if np.asarray(part).dtype.kind in 'iu' else (lambda *ns: np.isin(part, ns))
    lab[is_('neck')] = SUIT
    waist = is_('spine') & (z < .95); lab[waist] = SUIT; lab[waist & (ax < .07) & (nf > .30)] = ARM                              # dark abdomen plates, the centre plate stays stone
    lab[is_('hips') & (z < .70) & (ax < .09) & (nf > -.2)] = SUIT                                                               # groin (a small dark gusset)
    ex, ez = p['ELBOW']; lab[is_('u', 'f') & ((ax - ex) ** 2 + (z - ez) ** 2 < p['ELBOW_R'] ** 2)] = SUIT                       # elbow joints
    lab[is_('k') & (z > .34) & (z < .43) & (nb > .35)] = SUIT                                                                   # back of the knee
    lab[is_('a') & (z > .09) & (z < .15)] = SUIT                                                                                # ankle gap
    lab[is_('a') & (z < .05)] = RUBBER                                                                                          # soles
    head = is_('head'); u = ax - p['EYE_AXC']; half = p['EYE_T'] * np.sqrt(np.clip(1 - (u / p['EYE_L']) ** 2, 0, 1)) + .001
    lab[head & (nf > .25) & (np.abs(u) < p['EYE_L']) & (np.abs(z - (p['EYE_Z'] + p['EYE_SL'] * u)) < half)] = EMI                 # visor eyes
    seg = lambda x0, z0, x1, z1, w: (lambda dx, dz, L2: np.hypot(ax - (x0 + dx * np.clip(((ax - x0) * dx + (z - z0) * dz) / L2, 0, 1)), z - (z0 + dz * np.clip(((ax - x0) * dx + (z - z0) * dz) / L2, 0, 1))) < w)(x1 - x0, z1 - z0, (x1 - x0) ** 2 + (z1 - z0) ** 2)
    ring = lambda x0, z0, r, w: np.abs(np.hypot(ax - x0, z - z0) - r) < w
    vein = np.zeros(len(cen), bool); W = p['VEIN_W']; front = nf > .2; back = nb > .2; tor = is_('chest', 'spine', 'hips')
    vein |= tor & front & (ax < W * .8) & (z > 1.02) & (z < 1.22)                                                               # sternum line
    vein |= tor & front & ring(.12, 1.14, .035, W) ; vein |= tor & front & ((ax - .12) ** 2 + (z - 1.14) ** 2 < .008 ** 2)        # chest glyph ring + dot
    vein |= is_('u', 'chest') & front & ring(.25, 1.17, .036, W); vein |= is_('u', 'chest') & front & ((ax - .25) ** 2 + (z - 1.17) ** 2 < .009 ** 2)   # pauldron glyph
    vein |= tor & front & seg(.0, 1.00, .07, .96, W) ; vein |= tor & front & seg(.0, .94, .07, .90, W)                          # abdomen chevrons
    vein |= is_('f') & front & seg(.34, .93, .36, .78, W * 1.5)                                                                 # forearm teardrop glyph
    vein |= is_('t') & front & seg(.19, .66, .24, .52, W)                                                                       # thigh streak
    vein |= is_('k') & front & seg(.13, .40, .27, .40, W)                                                                       # knee band
    vein |= tor & back & (ax < W * .9) & (z > 1.0) & (z < 1.30); vein |= tor & back & seg(.0, 1.18, .07, 1.10, W); vein |= tor & back & seg(.0, 1.08, .07, 1.0, W)   # back zig-zag spine
    lab[vein & ~head] = EMI
    return mirror(cen, lab) if mirrored else lab


def juggernaut(cen, nrm, part, P=None, mirrored=True):
    """Singularity Juggernaut (black rook) zones. Same frame as strider(); body H = 1.5 (dorsal vents included). Obsidian plate (ARM) everywhere; SUIT (void chitin, a shade lighter) at the neck, abdomen band, groin,
    elbows, back of the knee and ankle; RUBBER soles; EMI (kept thin: the bake gain does the rest) for the visor slit, the cracked-energy network on the shoulders and gauntlets, thigh slits, knee dots, the violet shin
    lenses and the two big back thruster lenses. (The chest micro-black-hole is a kept prop bone, not a zone.) Measured on the sheet: 1 px = 3.5 mm, ground at y 807."""
    p = dict(EYE_Z=1.395, EYE_AXC=.034, EYE_L=.03, EYE_T=.006, EYE_SL=.3, VEIN_W=.0052, ELBOW=(.34, 1.0), ELBOW_R=.06)
    if P: p.update(P)
    z = cen[:, 2]; ax = np.abs(cen[:, 0]); nf = -nrm[:, 1]; nb = nrm[:, 1]; nu = nrm[:, 2]
    lab = np.full(len(cen), ARM, np.int8)
    is_ = (lambda *ns: np.isin(part, [PARTS.index(n) for n in ns])) if np.asarray(part).dtype.kind in 'iu' else (lambda *ns: np.isin(part, ns))
    lab[is_('neck')] = SUIT
    waist = is_('spine') & (z < .93); lab[waist] = SUIT; lab[waist & (ax < .06) & (nf > .30)] = ARM
    lab[is_('hips') & (z < .70) & (ax < .09) & (nf > -.2)] = SUIT
    ex, ez = p['ELBOW']; lab[is_('u', 'f') & ((ax - ex) ** 2 + (z - ez) ** 2 < p['ELBOW_R'] ** 2)] = SUIT
    lab[is_('k') & (z > .34) & (z < .45) & (nb > .35)] = SUIT
    lab[is_('a') & (z > .10) & (z < .16)] = SUIT
    lab[is_('a') & (z < .05)] = RUBBER
    head = is_('head'); u = ax - p['EYE_AXC']; half = p['EYE_T'] * np.sqrt(np.clip(1 - (u / p['EYE_L']) ** 2, 0, 1)) + .001
    lab[head & (nf > .25) & (np.abs(u) < p['EYE_L']) & (np.abs(z - (p['EYE_Z'] + p['EYE_SL'] * u)) < half)] = EMI                 # visor slits
    seg = lambda x0, z0, x1, z1, w: (lambda dx, dz, L2: np.hypot(ax - (x0 + dx * np.clip(((ax - x0) * dx + (z - z0) * dz) / L2, 0, 1)), z - (z0 + dz * np.clip(((ax - x0) * dx + (z - z0) * dz) / L2, 0, 1))) < w)(x1 - x0, z1 - z0, (x1 - x0) ** 2 + (z1 - z0) ** 2)
    vein = np.zeros(len(cen), bool); W = p['VEIN_W']; front = nf > .2; back = nb > .2; tor = is_('chest', 'spine', 'hips')
    vein |= is_('u', 'chest') & front & seg(.20, 1.30, .30, 1.20, W)   # shoulder crack
    vein |= tor & front & seg(.06, 1.08, .17, 1.02, W) ; vein |= tor & front & seg(.06, 1.18, .16, 1.24, W)                      # chest cracks off the core
    vein |= is_('f') & front & seg(.37, .93, .39, .78, W * 1.2)   # gauntlet crackwork
    vein |= is_('t') & front & seg(.19, .66, .23, .52, W * 1.3)                                                                  # thigh slit
    vein |= is_('k') & front & ((ax - .17) ** 2 + (z - .43) ** 2 < .012 ** 2)                                                    # knee dots
    vein |= is_('k', 'a') & back & ((ax - .17) ** 2 + (z - .23) ** 2 < .03 ** 2)                                                 # violet shin lenses (back of the shin)
    vein |= is_('chest', 'spine', 'u') & back & ((ax - .14) ** 2 + (z - 1.14) ** 2 < .05 ** 2)                                   # the two back thruster lenses
    lab[vein & ~head] = EMI
    return mirror(cen, lab) if mirrored else lab


def monarch(cen, nrm, part, P=None, mirrored=True):
    """Oblivion Monarch (black king) zones. Same frame as strider(); full height 1.98 (crown spikes included, the rig's body H is 1.76). Obsidian plate (ARM) everywhere; RUBBER (matte deep violet) for the star-field
    cape and the hanging tabard; SUIT at the neck and the back of the knee; RUBBER soles; EMI (kept thin: the bake gain does the rest) for the visor eyes, the brow gem, the chest star, the belt gem and a few
    hairline magenta cracks on the pauldrons, the sternum, the gauntlets and the thighs. The sculpt's own scepter is not part of the mesh (erased from the views): the scepter is a kept prop bone. Measured on the sheet:
    1 px = 2.26 mm, ground at y 950."""
    p = dict(EYE_Z=1.69, EYE_AXC=.034, EYE_L=.028, EYE_T=.006, EYE_SL=.3, VEIN_W=.0048)
    if P: p.update(P)
    z = cen[:, 2]; ax = np.abs(cen[:, 0]); nf = -nrm[:, 1]; nb = nrm[:, 1]; nu = nrm[:, 2]
    lab = np.full(len(cen), ARM, np.int8)
    is_ = (lambda *ns: np.isin(part, [PARTS.index(n) for n in ns])) if np.asarray(part).dtype.kind in 'iu' else (lambda *ns: np.isin(part, ns))
    lab[is_('neck')] = SUIT
    lab[is_('cape')] = RUBBER
    lab[is_('hips', 't') & (z < .98) & (z > .30) & (nf > .35) & (ax < .09)] = RUBBER                                             # the tabard hanging between the thighs
    lab[is_('k') & (z > .42) & (z < .50) & (nb > .45)] = SUIT
    lab[is_('a') & (z < .05)] = RUBBER
    head = is_('head'); u = ax - p['EYE_AXC']; half = p['EYE_T'] * np.sqrt(np.clip(1 - (u / p['EYE_L']) ** 2, 0, 1)) + .001
    lab[head & (nf > .25) & (np.abs(u) < p['EYE_L']) & (np.abs(z - (p['EYE_Z'] + p['EYE_SL'] * u)) < half)] = EMI                 # visor eyes
    for gx, gz, rx, rz in MONARCH_GEMS: lab[(((ax - gx) / rx) ** 2 + ((z - gz) / rz) ** 2 < 1) & (nf > .1)] = EMI
    seg = lambda x0, z0, x1, z1, w: (lambda dx, dz, L2: np.hypot(ax - (x0 + dx * np.clip(((ax - x0) * dx + (z - z0) * dz) / L2, 0, 1)), z - (z0 + dz * np.clip(((ax - x0) * dx + (z - z0) * dz) / L2, 0, 1))) < w)(x1 - x0, z1 - z0, (x1 - x0) ** 2 + (z1 - z0) ** 2)
    vein = np.zeros(len(cen), bool); W = p['VEIN_W']; front = nf > .2; tor = is_('chest', 'spine', 'hips')
    vein |= is_('u', 'chest') & front & seg(.20, 1.50, .31, 1.42, W)                                                              # pauldron crack
    vein |= tor & front & seg(.03, 1.34, .08, 1.26, W) ; vein |= tor & front & seg(.08, 1.26, .07, 1.14, W)                      # sternum cracks off the star
    vein |= tor & front & seg(.03, 1.44, .12, 1.50, W)                                                                            # collar crack
    vein |= is_('f') & front & seg(.37, 1.04, .38, .90, W * 1.2)                                                                  # gauntlet crackwork
    vein |= is_('t') & front & seg(.17, .84, .20, .66, W * 1.3)                                                                   # thigh crack
    lab[vein & ~head] = EMI
    return mirror(cen, lab) if mirrored else lab


def regent(cen, nrm, part, P=None, mirrored=True):
    """Chronos Regent (white king) zones. Same frame as strider(); full height about 1.92 (crown included, the rig's body H is 1.72). Alabaster plate (ARM) everywhere; CLOTH (soft pale mint-ivory) for the star-field cape; LEATHER recoloured mint for the long hair;
    SUIT (pale grey-teal skin, set by suitCol) on the neck; EMI (kept thin and dim) for the visor band, the brow gem, the chest core, the two shoulder gems, the belt
    gem and a few pale-cyan glyph lines on the tabard, knees and boots. The astrolabe halo and the staff are not part of the mesh (erased from the views): they are kept prop bones. Measured on the sheet: 1 px = 2.2 mm,
    ground at y 948."""
    p = dict(VIS_Z=1.69, VIS_W=.075, VIS_T=.010, VEIN_W=.0042)
    if P: p.update(P)
    z = cen[:, 2]; ax = np.abs(cen[:, 0]); nf = -nrm[:, 1]; nb = nrm[:, 1]; nu = nrm[:, 2]
    lab = np.full(len(cen), ARM, np.int8)
    is_ = (lambda *ns: np.isin(part, [PARTS.index(n) for n in ns])) if np.asarray(part).dtype.kind in 'iu' else (lambda *ns: np.isin(part, ns))
    lab[is_('cape')] = CLOTH
    lab[is_('neck')] = SUIT
    head = is_('head'); lab[(head | is_('neck')) & (z < 1.70) & (z > 1.40) & ((ax > .065) | (nb > .35))] = LEATHER                    # the long hair (LEATHER: recoloured mint by kcol, so the cape's CLOTH stays pale), falling behind and beside the face
    lab[head & (z < 1.62) & (nf > .2) & (ax < .05)] = SUIT                                                                      # the face below the visor
    lab[head & (nf > .25) & (ax < p['VIS_W']) & (np.abs(z - p['VIS_Z']) < p['VIS_T'])] = EMI                                    # visor band
    for gx, gz, rx, rz in REGENT_GEMS: lab[(((ax - gx) / rx) ** 2 + ((z - gz) / rz) ** 2 < 1) & (nf > .1)] = EMI
    seg = lambda x0, z0, x1, z1, w: (lambda dx, dz, L2: np.hypot(ax - (x0 + dx * np.clip(((ax - x0) * dx + (z - z0) * dz) / L2, 0, 1)), z - (z0 + dz * np.clip(((ax - x0) * dx + (z - z0) * dz) / L2, 0, 1))) < w)(x1 - x0, z1 - z0, (x1 - x0) ** 2 + (z1 - z0) ** 2)
    vein = np.zeros(len(cen), bool); W = p['VEIN_W']; front = nf > .2; tor = is_('chest', 'spine', 'hips')
    vein |= tor & front & seg(.0, 1.33, .0, 1.16, W * .9)                                                                         # sternum line below the core
    vein |= tor & front & seg(.0, 1.38, .09, 1.30, W) ; vein |= tor & front & seg(.09, 1.30, .08, 1.18, W)                        # chest filigree
    vein |= is_('hips', 't', 'k') & front & seg(.0, .98, .0, .46, W * .9)                                                          # tabard glyph spine
    vein |= is_('hips', 't', 'k') & front & seg(.035, .85, .035, .62, W) ; vein |= is_('hips', 't', 'k') & front & seg(.0, .66, .045, .66, W)   # tabard glyph branches
    vein |= is_('k') & front & (np.abs(np.hypot(ax - .13, z - .56) - .022) < W)                                                    # knee glyph ring
    vein |= is_('a', 'k') & front & seg(.15, .30, .15, .20, W * 1.4)                                                              # boot trim
    lab[vein & ~head] = EMI
    return mirror(cen, lab) if mirrored else lab


def scout(cen, nrm, part, P=None, mirrored=True):
    """Sporeling Scout (white pawn) zones. Same frame as strider(); full height 1.05 (hood included, the rig's body H is 1.0). Alabaster exo-suit plate (ARM) everywhere; CLOTH (soft translucent pale teal) for the fungal hood
    (the cap and the cowl behind the face); SUIT (dark grey-teal) at the neck, the back of the knee and the inner elbow; RUBBER soles; EMI (thin: the bake gain does the rest) for the visor band, the chest core, the two
    shoulder gems, the belt gem and a few pale-cyan hairlines on the sternum, forearms, thighs and boots. The pulse-dart sidearm is not part of the mesh: it is a kept prop bone. Measured on an orthographic grid of the
    sculpt (1.05 m tall): hood top 1.0, visor .88 to .96, shoulder studs z .78 to .82 at |x| .12 to .20, chest .62 to .78, crotch .50, knee .27, ankle .08."""
    p = dict(VIS_Z=.915, VIS_W=.05, VIS_T=.0085, VEIN_W=.0026)
    if P: p.update(P)
    z = cen[:, 2]; ax = np.abs(cen[:, 0]); nf = -nrm[:, 1]; nb = nrm[:, 1]; nu = nrm[:, 2]
    lab = np.full(len(cen), ARM, np.int8)
    is_ = (lambda *ns: np.isin(part, [PARTS.index(n) for n in ns])) if np.asarray(part).dtype.kind in 'iu' else (lambda *ns: np.isin(part, ns))
    head = is_('head'); lab[is_('neck')] = SUIT
    lab[head & ((z > .945) | ((z > .84) & (nb > .25)) | ((z > .88) & (ax > .085)))] = CLOTH                                  # the hood: cap, back and sides
    lab[head & (z < .88) & (z > .80) & (nf > .2) & (ax < .05)] = SUIT                                                         # the jaw and throat under the visor
    lab[is_('k') & (z > .20) & (z < .28) & (nb > .45)] = SUIT
    lab[is_('f') & (z > .60) & (z < .68) & (nb > .45)] = SUIT                                                                  # inner elbow
    lab[is_('a') & (z < .03)] = RUBBER
    lab[head & (nf > .25) & (ax < p['VIS_W']) & (np.abs(z - p['VIS_Z']) < p['VIS_T'])] = EMI                                  # visor band
    for gx, gz, rx, rz in SCOUT_GEMS: lab[(((ax - gx) / rx) ** 2 + ((z - gz) / rz) ** 2 < 1) & (nf > .1)] = EMI
    seg = lambda x0, z0, x1, z1, w: (lambda dx, dz, L2: np.hypot(ax - (x0 + dx * np.clip(((ax - x0) * dx + (z - z0) * dz) / L2, 0, 1)), z - (z0 + dz * np.clip(((ax - x0) * dx + (z - z0) * dz) / L2, 0, 1))) < w)(x1 - x0, z1 - z0, (x1 - x0) ** 2 + (z1 - z0) ** 2)
    vein = np.zeros(len(cen), bool); W = p['VEIN_W']; front = nf > .2; tor = is_('chest', 'spine', 'hips')
    vein |= tor & front & seg(.0, .685, .0, .60, W)                                                                           # sternum line below the core
    vein |= tor & front & seg(.0, .745, .05, .715, W); vein |= tor & front & seg(.05, .715, .055, .66, W)                     # collar chevrons
    vein |= is_('f') & (nf > .0) & seg(.165, .56, .17, .47, W * 1.2)                                                          # forearm line
    vein |= is_('t', 'k') & front & seg(.075, .44, .08, .33, W)                                                               # thigh streak
    vein |= is_('a', 'k') & front & seg(.09, .13, .09, .075, W * 1.4)                                                         # boot trim
    lab[vein & ~head] = EMI
    return mirror(cen, lab) if mirrored else lab


# Sporeling Scout gems (|x|, z, half width, half height): chest core, shoulder gems, belt gem, knee gems
SCOUT_GEMS = ((0.0, .715, .014, .014), (.125, .765, .010, .010), (0.0, .56, .011, .011), (.085, .30, .008, .008))


# Chronos Regent gems (|x|, z, half width, half height): brow, chest core, shoulder gems, belt gem
REGENT_GEMS = ((0.0, 1.80, .011, .019), (0.0, 1.44, .034, .034), (.12, 1.49, .017, .017), (0.0, 1.11, .022, .030))


def mite(cen, nrm, part, P=None, mirrored=True):
    """Void Mite (black pawn) zones. Frame as strider() but the creature faces -y and is .78 m tall (dorsal spikes included), about .95 m long. Obsidian chitin (ARM) everywhere; SUIT (void chitin, a shade lighter)
    on the underside of the body; EMI (kept thin: the bake gain does the rest) for four eyes, a ring round every knee, the abdomen's dorsal bands and two flank cracks on the thorax. The sculpt's head is an
    unreadable spiky mass, so the eyes are placed by hand on its front face. Coordinates are the normalised frame (x = the creature's left, -y = front, z up)."""
    p = dict(W=.0045, RING=.024)
    if P: p.update(P)
    ax = np.abs(cen[:, 0]); y = cen[:, 1]; z = cen[:, 2]; nf = -nrm[:, 1]; nu = nrm[:, 2]
    lab = np.full(len(cen), ARM, np.int8)
    is_ = (lambda *ns: np.isin(part, [PARTS.index(n) for n in ns])) if np.asarray(part).dtype.kind in 'iu' else (lambda *ns: np.isin(part, ns))
    lab[(nu < -.55) & is_('hips', 'chest', 'head', 'jaw')] = SUIT                                                         # the underside of the body
    head = is_('head', 'jaw')
    for ex, ez, r in MITE_EYES: lab[(((ax - ex) ** 2 + (z - ez) ** 2) < r ** 2) & (nf > .2) & (y < -.30)] = EMI           # the four eyes on the front face
    for kx, ky, kz in MITE_KNEES:                                                                                       # a glowing ring round every knee joint
        d = np.sqrt((ax - kx) ** 2 + (y - ky) ** 2 + (z - kz) ** 2); lab[(d < p['RING']) & is_('lg1', 'lg2', 'lg3', 'lk1', 'lk2', 'lk3')] = EMI
    ab = is_('hips') & (y > .18)
    for yb in (.26, .36, .46, .56, .66): lab[ab & (np.abs(y - yb) < p['W']) & (ax < .10) & (nu > .25)] = EMI              # dorsal bands on the abdomen
    ch = is_('chest')
    lab[ch & (ax > .10) & (ax < .115) & (y > -.20) & (y < .12) & (z > .30)] = EMI                                       # flank cracks on the thorax
    return mirror(cen, lab) if mirrored else lab


# Void Mite eyes (|x|, z, radius) on the front face, knee joints (|x|, y, z) in the normalised frame (-y front)
MITE_EYES = ((.050, .445, .022), (.090, .405, .026), (.020, .40, .012), (.120, .46, .014))
MITE_KNEES = ((.31, -.17, .29), (.31, .03, .27), (.23, .24, .17))


# Oblivion Monarch gems (|x|, z, half width, half height): brow, chest star, belt
MONARCH_GEMS = ((0.0, 1.81, .010, .017), (0.0, 1.38, .022, .034), (0.0, 1.05, .016, .022))


# Mycelial Oracle gems (|x|, z, half width, half height): brow, chest, belt
ORACLE_GEMS = ((0.0, 1.600, .011, .016), (0.0, 1.280, .016, .022), (0.0, .968, .016, .020))


def queen_grooves(cen, nrm, part, W=.0016):
    """Subtle panel-line seams (the bake's B channel) as clean symmetric lines: coverage 0..1 per point, lines 2 W wide (about 3 mm). Hand-placed on the chest, pauldrons, hips and leg armour."""
    z = cen[:, 2]; ax = np.abs(cen[:, 0]); nf = -nrm[:, 1]
    is_ = (lambda *ns: np.isin(part, [PARTS.index(n) for n in ns])) if np.asarray(part).dtype.kind in 'iu' else (lambda *ns: np.isin(part, ns))
    ring = lambda z0: np.abs(z - z0) < W; vline = lambda x0: np.abs(ax - x0) < W
    torso = is_('chest', 'spine'); g = np.zeros(len(z), bool)
    g |= torso & (ax < W * 1.2) & (nf > .35) & (z > 1.12) & (z < 1.30)                                                 # sternum
    g |= torso & ring(1.185) & (ax < .11) & (nf > .3)                                                                  # under the bust
    g |= torso & ring(1.33) & (ax < .10)                                                                               # collar
    g |= is_('u') & (ring(1.21) | ring(1.14) | (vline(.2) & (z > 1.12)))                                               # pauldron plates
    g |= is_('hips', 't') & ring(.78) & (ax > .05)                                                                      # hip plate
    g |= is_('t') & vline(.097) & (nf > .3) & (z > .52) & (z < .78)                                                     # thigh plate
    g |= is_('t', 'k') & (ring(.60) | ring(.42))                                                                        # knee guard
    g |= is_('k') & ((vline(.095) & (nf > .3) & (z > .18) & (z < .40)) | ring(.30))                                   # shin plate
    g |= is_('a', 'k') & ring(.19)                                                                                      # ankle
    g |= is_('head') & (ax < W * 1.2) & (nf > .1) & (z > 1.47)                                                           # helm crest
    return g.astype(np.float32) * .8


# (|x|, z, half width, half height, minimum front-facing normal): measured on the front view of the sheet (z = 1.62 x height fraction, x from the figure's midline)
GEMS = ((0.0, 1.521, .013, .022, .1),                                         # helm crest
        (0.0, 1.275, .018, .024, .1), (0.0, 1.160, .015, .020, .1),             # chest, belly
        (.120, 1.273, .018, .020, .0),                                          # pauldron
        (.140, .915, .016, .034, .0),                                           # hip plate
        (.092, .586, .030, .008, .0), (.100, .467, .030, .020, .0),             # knee strip, shin crescent
        (.097, .172, .012, .012, .0),                                           # ankle
        (.217, 1.040, .012, .030, -.3))                                         # forearm vambrace (faces outwards)


# Eclipse Empress gems (|x|, z, half width, half height, minimum front-facing normal), measured on the normalised sculpt: crown jewel, chest core, belly diamond
GEMS_E = ((0.0, 1.672, .012, .02, .1), (0.0, 1.292, .018, .026, .1), (0.0, 1.17, .013, .02, .1))
