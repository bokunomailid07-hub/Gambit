"""Void Gambit - Theme 3: "Phase Strider" (White Knight, Astral Symbionts) built the Theme 2 way (wg_common kit): ring-table lofts for the dark undersuit, armour as bevelled panels fitted
onto those surfaces (grid + roll-off), emissive channel lines traced on the plates, many small parts, per-part skin weights on the game's own skeleton.

    python tools/blender/cx_strider.py OUT.glb [--preview DIR] [--no-anim]        (bpy wheel, Blender 5.x, headless)

Three-space like wg_common: x right, y up, z forward, the character faces +z and its LEFT side is +x. Skeleton: data/cx_skel_white_knight.json (= VG.CX.skeleton('knight','white')).
Slots: Armor_Mat, Undersuit_Mat, Emissive_Energy_Mat (the names the game's .glb loader keys on).
"""
import bpy, bmesh, math, os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cx_common import *            # noqa
from cx_common import _fix
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
OUT = [a for a in argv if not a.startswith('--') and (argv.index(a) == 0 or argv[argv.index(a) - 1] != '--preview')][0]
PREV = argv[argv.index('--preview') + 1] if '--preview' in argv else None
ANIM = '--no-anim' not in argv

ARM, SUIT, EMI = 'Armor_Mat', 'Undersuit_Mat', 'Emissive_Energy_Mat'
METAL, CLOTH, RUBBER, LEATHER = 'Metal_Mat', 'Cloth_Mat', 'Rubber_Mat', 'Leather_Mat'      # extra slots: the game binds each to its own toon ramp / highlight / rim (cosmos_rigs.js, material kinds)
rig = SRig(os.path.join(HERE, 'data', 'cx_skel_white_knight.json'))
mb = MeshBuilder('phase_strider', rig)


# ============================================================================ surfaces: a vertical body whose cross-section is a superellipse that varies with height
class Body:
    """rows = [(y, cx, cz, rx, rz[, pw]), ...] bottom -> top. pos(phi, y): phi = 0 front (+z), +90deg = +x. Used for the dark base AND as the surface armour panels are fitted to."""

    def __init__(s, rows, pw=2.4): s.rows = sorted(rows, key=lambda r: r[0]); s.pw = pw

    def at(s, y):
        R = s.rows
        if y <= R[0][0]: r = R[0]
        elif y >= R[-1][0]: r = R[-1]
        else:
            for a, b in zip(R, R[1:]):
                if a[0] <= y <= b[0]:
                    t = smooth01((y - a[0]) / (b[0] - a[0])); r = [lerp(a[i], b[i], t) for i in range(1, 5)]; r = (y,) + tuple(r) + ((lerp(a[5] if len(a) > 5 else s.pw, b[5] if len(b) > 5 else s.pw, t),))
                    break
        return r

    def pos(s, phi, y, off=0.0):
        r = s.at(y); p = r[5] if len(r) > 5 else s.pw; sn, cs = math.sin(phi), math.cos(phi)
        x = math.copysign(abs(sn) ** (2 / p), sn) * r[3]; z = math.copysign(abs(cs) ** (2 / p), cs) * r[4]
        q = V(r[1] + x, y, r[2] + z)
        if off:
            n = s.nrm(phi, y); q = q + n * off
        return q

    def nrm(s, phi, y):
        e = 1e-3; a = s.pos(phi + e, y) - s.pos(phi - e, y); b = s.pos(phi, y + e) - s.pos(phi, y - e); n = a.cross(b)
        if n.length < 1e-12: return V(math.sin(phi), 0, math.cos(phi))
        n = n.normalized(); c = s.pos(phi, y) - V(s.at(y)[1], y, s.at(y)[2])
        return n if n.dot(c) > 0 else -n

    def mesh(s, y0=None, y1=None, seg=14, n=None, caps=True):
        ys = sorted({r[0] for r in s.rows}) if n is None else [lerp(s.rows[0][0], s.rows[-1][0], i / n) for i in range(n + 1)]
        rings = [(r[1], r[0], r[2], r[3], r[4], r[5] if len(r) > 5 else s.pw) for r in (s.at(y) for y in ys)]
        return loft(rings, seg, 'y', caps=caps)


def panel(S, p0, p1, y0, y1, d=.008, nu=7, nv=6, bev=.22, edge=-.0015, taper=None, sharp=False):
    """Bevelled armour plate fitted onto surface S: angle range p0..p1 (radians), height y0..y1, thickness d, edges roll down onto the body.
    taper(v) -> (a, b) shrinks the angle range along v; sharp=True keeps a flatter top with a harder edge."""
    def roll(t):
        e = min(t, 1 - t) / bev
        if e >= 1: return 1.0
        return (smooth01(clamp(e, 0, 1)) ** (0.55 if sharp else 1.0))

    def fn(u, v):
        a0, a1 = (taper(v) if taper else (p0, p1)); phi = lerp(a0, a1, u); y = lerp(y0, y1, v)
        off = lerp(edge, d, roll(u) * roll(v)); return S.pos(phi, y, off)
    return grid(fn, nu, nv, outward=lambda c: V(c.x - S.at(c.y)[1], 0, c.z - S.at(c.y)[2]), smooth=True)


def trace(S, pts, r=.0026, off=.011, seg=4):
    """Emissive channel line: pipe through (phi, y) points on S, floating `off` above the base surface (sits on top of the plates)."""
    P = [S.pos(a, y, off) for a, y in pts]; return pipe(P, r, seg, smooth=True, caps=True)


def add(p, mat, mode, **k): mb.add(p, mat, mode, **k)


def rivets(S, pts, off, w, r=.0040):
    """Small domed rivet heads (METAL) seated on surface S at (phi, y) points: panel hardware that reads as a different material."""
    for a, y in pts: add(ellipsoid(tuple(S.pos(a, y, off)), (r, r, r * .8), 5, 3), METAL, w)


def cloth_ring(y0, y1, cx, cz, rx, rz, mat_w, folds=7, amp=.006, hem=.006, rows=6, seg=28, flare=0.0, back_open=False):
    """Fabric band with folds (vertical ripples whose depth grows towards the hem), a thick rolled hem top and bottom, and a stitched seam line (returned separately)."""
    rings = []; nz = rows + 1
    for j in range(nz + 2):
        t = clamp((j - 1) / rows, 0, 1); y = lerp(y0, y1, t); ext = hem if j in (0, nz + 1) else 0.0
        inset = 0.0 if j not in (0, nz + 1) else .004
        ring = []
        for i in range(seg):
            a = 2 * PI * i / seg; rip = amp * (0.35 + 0.65 * (1 - t)) * math.sin(folds * a + t * 1.4)
            q = 1.0 + flare * (1 - t)
            ring.append(V(cx + (rx * q + rip + ext) * math.sin(a), y - (0 if j not in (0, nz + 1) else 0), cz + (rz * q + rip + ext) * math.cos(a)))
        rings.append(ring)
    return path_tube(rings, caps=False, smooth=True)


def lim(*names):                      # proximity-seg weighting among named bones
    return ('prox', list(names), 3.0, .02)


def ygrad(*keys): return ('y', [(y, w) for y, w in keys])


# ============================================================================ proportions (metres, H = 1.4)
SX = .160                              # arm axis x (the art is narrower than the game rig's .182 shoulder joints; skinning absorbs the 2 cm)
HX = .0868                             # hip joint x
D = math.radians

# --- torso (undersuit base): hip -> waist -> chest -> shoulder yoke -> neck base
torso = Body([(.66, 0, -.004, .096, .068, 2.4), (.74, 0, -.002, .098, .070, 2.4), (.80, 0, 0, .074, .060, 2.3), (.88, 0, .002, .060, .052, 2.2), (.95, 0, 0, .070, .058, 2.2),
              (1.03, 0, .002, .100, .070, 2.3), (1.10, 0, 0, .122, .078, 2.4), (1.16, 0, -.004, .112, .072, 2.5), (1.195, 0, -.006, .064, .056, 2.3), (1.222, 0, -.004, .040, .040, 2.2)])
tw = ygrad((.70, {'hips': 1}), (.78, {'hips': .55, 'spine': .45}), (.92, {'spine': 1}), (1.02, {'spine': .45, 'chest': .55}), (1.12, {'chest': 1}), (1.2, {'chest': .5, 'neck': .5}), (1.23, {'neck': 1}))
add(torso.mesh(seg=14), SUIT, tw)

# --- neck + head base
neck = Body([(1.17, 0, -.004, .054, .050), (1.24, 0, -.006, .044, .044), (1.292, 0, -.004, .042, .044)])
add(neck.mesh(seg=10), SUIT, ygrad((1.17, {'chest': .5, 'neck': .5}), (1.23, {'neck': 1}), (1.29, {'head': .5, 'neck': .5})))

# --- limb weight functions (shared by the dark base and the plates sitting on it)
def W_thigh(s):
    T, K = ('tL', 'kL') if s > 0 else ('tR', 'kR'); return ygrad((.37, {T: .5, K: .5}), (.45, {T: 1}), (.70, {T: 1}), (.76, {T: .75, 'hips': .25}))


def W_shin(s):
    K, A = ('kL', 'aL') if s > 0 else ('kR', 'aR'); T = 'tL' if s > 0 else 'tR'; return ygrad((.05, {A: .7, K: .3}), (.12, {K: 1}), (.34, {K: 1}), (.41, {K: .5, T: .5}))


def W_uarm(s):
    U, F = ('uL', 'fL') if s > 0 else ('uR', 'fR'); return ygrad((.95, {U: .5, F: .5}), (1.04, {U: 1}), (1.18, {U: .7, 'chest': .3}))


def W_farm(s):
    F, Hh, U = ('fL', 'hL', 'uL') if s > 0 else ('fR', 'hR', 'uR'); return ygrad((.74, {F: .7, Hh: .3}), (.82, {F: 1}), (.93, {F: .75, U: .25}))


def rigid(b): return ('rigid', b)


sd = lambda s: ('L' if s > 0 else 'R')
pr = lambda s, a, b: (s * D(a), s * D(b))          # angle range mirrored for the right side

BODY = {}
for s in (1, -1):
    X = s * HX
    th = Body([(.72, X, 0, .072, .076), (.66, X, .002, .069, .076), (.58, X, .004, .060, .070), (.49, X, .002, .049, .058), (.40, X, 0, .041, .048), (.372, X, 0, .038, .043)], 2.0)
    sh = Body([(.372, X, -.002, .038, .043), (.31, X, -.004, .043, .054), (.24, X, -.006, .041, .054), (.14, X, 0, .033, .040), (.08, X, .002, .028, .034), (.06, X, 0, .027, .031)], 2.0)
    add(th.mesh(seg=12), SUIT, W_thigh(s)); add(sh.mesh(seg=12), SUIT, W_shin(s))
    XA = s * SX
    ua = Body([(1.17, XA, 0, .040, .040), (1.10, XA, 0, .041, .043), (1.02, XA, 0, .036, .038), (.945, XA, 0, .032, .034)], 2.1)
    fa = Body([(.945, XA, 0, .032, .034), (.88, XA, .002, .035, .037), (.80, XA, .002, .031, .033), (.74, XA, 0, .025, .027)], 2.1)
    add(ua.mesh(seg=12), SUIT, W_uarm(s)); add(fa.mesh(seg=12), SUIT, W_farm(s))
    BODY[s] = dict(th=th, sh=sh, ua=ua, fa=fa)

# ============================================================================ torso armour
for s in (1, -1):
    # pectoral plates (two big bevelled shells with an inward chevron), sternum ridge, ab plates
    add(panel(torso, 0, 0, 1.050, 1.168, d=.014, nu=8, nv=6, bev=.18, taper=lambda v, s=s: (s * D(2 + 6 * v), s * D(84 - 22 * v)), sharp=True), ARM, ygrad((1.0, {'spine': .5, 'chest': .5}), (1.1, {'chest': 1})))
    add(panel(torso, 0, 0, .965, 1.045, d=.011, nu=5, nv=4, bev=.3, taper=lambda v, s=s: (s * D(6), s * D(44 - 12 * v))), ARM, ygrad((.94, {'spine': 1}), (1.04, {'chest': .6, 'spine': .4})))
    add(panel(torso, 0, 0, 1.12, 1.19, d=.012, nu=6, nv=4, bev=.3, taper=lambda v, s=s: (s * D(88), s * D(168))), ARM, rigid('chest'))      # back yoke plate (rear half)
    # lateral waist guard and hip plate (white) with a dark seam between
    add(panel(torso, 0, 0, .73, .80, d=.012, nu=6, nv=4, bev=.3, taper=lambda v, s=s: (s * D(38), s * D(150))), ARM, ygrad((.70, {'hips': 1}), (.80, {'hips': .6, 'spine': .4})))
    # shoulder (pauldron dome, lower lip, node), collar plate
    XA = s * SX
    dome = Body([(1.100, XA + s * .018, 0, .046, .050, 2.6), (1.135, XA + s * .026, 0, .056, .062, 2.6), (1.178, XA + s * .026, 0, .062, .066, 2.7), (1.212, XA + s * .018, 0, .046, .050, 2.5), (1.226, XA + s * .010, 0, .022, .024, 2.2)])
    add(dome.mesh(seg=14), ARM, rigid('uL' if s > 0 else 'uR'))
    lip = Body([(1.062, XA + s * .012, 0, .040, .044), (1.09, XA + s * .014, 0, .048, .052), (1.118, XA + s * .014, 0, .044, .050)])
    add(lip.mesh(seg=12), ARM, rigid('uL' if s > 0 else 'uR'))
    add(trace(dome, [(D(10), 1.205), (D(40), 1.195), (D(80), 1.180)], r=.0022, off=.004), EMI, rigid('uL' if s > 0 else 'uR'))
    add(ellipsoid((XA + s * .030, 1.170, .064), (.012, .012, .007), 8, 4), EMI, rigid('uL' if s > 0 else 'uR'))

# centre plates
add(panel(torso, -D(17), D(17), .95, 1.12, d=.016, nu=6, nv=8, bev=.3, taper=lambda v: (-D(15 - 9 * v), D(15 - 9 * v)), sharp=True), ARM, ygrad((.92, {'spine': 1}), (1.04, {'spine': .4, 'chest': .6})))
for i, (y0, a) in enumerate(((.905, 38), (.862, 33), (.822, 28))):
    add(panel(torso, -D(a), D(a), y0, y0 + .038, d=.010, nu=6, nv=3, bev=.3), ARM, rigid('spine'))
add(ellipsoid((0, 1.118, .088), (.018, .018, .010), 8, 4), EMI, rigid('chest'))
for s_ in (1, -1):
    rivets(torso, [(s_ * D(a), 1.066) for a in (22, 42, 62)], .012, rigid('chest'))
    rivets(torso, [(s_ * D(a), .706) for a in (34, 46)], .017, rigid('hips'))                             # sternum core
add(trace(torso, [(-D(9), 1.075), (-D(9), 1.045), (-D(14), 1.00)], r=.0020, off=.022), EMI, rigid('chest'))
add(trace(torso, [(D(9), 1.075), (D(9), 1.045), (D(14), 1.00)], r=.0020, off=.022), EMI, rigid('chest'))
for s in (1, -1):
    add(trace(torso, [(s * D(62), 1.10), (s * D(38), 1.065), (s * D(20), 1.075)], r=.0022, off=.016), EMI, rigid('chest'))     # pec channel
    add(trace(torso, [(s * D(56), .98), (s * D(48), .92), (s * D(40), .86)], r=.0020, off=.008), EMI, rigid('spine'))      # side channel
# belt / pelvis plate
belt = Body([(.79, 0, 0, .092, .070), (.815, 0, 0, .097, .074), (.84, 0, 0, .090, .068)])
add(belt.mesh(seg=14), LEATHER, ygrad((.78, {'hips': 1}), (.85, {'hips': .5, 'spine': .5})))
add(box((0, .815, .077), (.040, .032, .010), smooth=False), METAL, rigid('hips')); add(box((0, .815, .083), (.022, .016, .006), smooth=False), EMI, rigid('hips'))
for xx in (-.05, .05): add(box((xx, .815, .074), (.012, .036, .004)), METAL, rigid('hips'))
add(panel(torso, -D(50), D(50), .655, .792, d=.018, nu=8, nv=8, bev=.16, taper=lambda v: (-D(10 + 40 * v ** .8), D(10 + 40 * v ** .8)), sharp=True), ARM, rigid('hips'))      # V-front pelvis plate
for s_ in (1, -1):
    add(panel(torso, 0, 0, .675, .79, d=.014, nu=6, nv=5, bev=.16, taper=lambda v, s_=s_: (s_ * D(52), s_ * D(128 - 10 * v)), sharp=True), ARM, rigid('hips'))             # iliac flare
add(ellipsoid((0, .775, .082), (.022, .016, .010), 8, 4), EMI, rigid('hips'))
# back: shoulder-blade plates, spine ridge, lumbar plate
for s in (1, -1):
    add(panel(torso, 0, 0, 1.03, 1.17, d=.016, nu=7, nv=6, bev=.28, taper=lambda v, s=s: (s * D(180 - 12), s * D(180 - 78 + 10 * v)), sharp=True), ARM, ygrad((1.0, {'spine': .6, 'chest': .4}), (1.1, {'chest': 1})))
add(panel(torso, D(180 - 14), D(180 + 14), .80, 1.13, d=.020, nu=5, nv=10, bev=.3, taper=lambda v: (D(180 - 16 + 6 * v), D(180 + 16 - 6 * v)), sharp=True), ARM, ygrad((.78, {'hips': .5, 'spine': .5}), (.95, {'spine': 1}), (1.1, {'chest': 1})))
add(panel(torso, D(180 - 44), D(180 + 44), .68, .79, d=.014, nu=7, nv=4, bev=.28), ARM, rigid('hips'))
add(trace(torso, [(D(180), .80), (D(180), .95), (D(180), 1.12)], r=.0022, off=.026), EMI, ygrad((.78, {'hips': .5, 'spine': .5}), (.95, {'spine': 1}), (1.1, {'chest': 1})))
# gorget / collar plates
gor = Body([(1.180, 0, -.004, .088, .066), (1.20, 0, -.004, .090, .068), (1.226, 0, -.004, .056, .052)])
add(gor.mesh(seg=12), ARM, ygrad((1.17, {'chest': 1}), (1.23, {'neck': 1})))

# ============================================================================ arms: elbow cup, bracer, fin, blade, hand
def hand(s):
    X = s * SX; Hh = 'hL' if s > 0 else 'hR'; g = rigid(Hh)
    add(loft([(X, .712, 0, .028, .016), (X, .690, .002, .031, .019), (X, .664, .004, .033, .020), (X, .648, .006, .030, .017)], 12, 'y'), RUBBER, g)          # palm
    for i, fx in enumerate((-.0225, -.0075, .0075, .0225)):
        L = (.040, .046, .044, .036)[i]; p0 = V(X + fx * s, .650, .008)
        add(pipe([p0, p0 + V(0, -L * .55, .008), p0 + V(0, -L * .95, .022 + .004 * i)], lambda t: .0072 - .0022 * t, 6), RUBBER, g)
    add(pipe([V(X - s * .026, .690, .004), V(X - s * .035, .668, .012), V(X - s * .030, .652, .026)], lambda t: .0085 - .0025 * t, 6), RUBBER, g)               # thumb (inner side)
    add(panel(Body([(.64, X, .005, .031, .022), (.72, X, .0, .031, .020)]), -D(50), D(50), .662, .712, d=.006, nu=5, nv=3, bev=.3), ARM, g)             # back-of-hand plate


for s in (1, -1):
    XA = s * SX; U = 'uL' if s > 0 else 'uR'; F = 'fL' if s > 0 else 'fR'
    ua, fa = BODY[s]['ua'], BODY[s]['fa']
    add(ellipsoid((XA, .940, -.004), (.040, .038, .042), 12, 7), ARM, ygrad((.9, {F: 1}), (.97, {F: .5, U: .5})))                                         # elbow cup
    brc = Body([(.935, XA, .002, .044, .046, 2.5), (.89, XA + s * .004, .004, .050, .050, 2.6), (.82, XA + s * .005, .004, .048, .048, 2.6), (.76, XA + s * .002, .002, .038, .038, 2.5), (.735, XA, 0, .030, .030)])
    add(brc.mesh(seg=12), ARM, rigid(F))                                                                                                                  # bracer shell
    add(trace(brc, [(s * D(80), .92), (s * D(86), .84), (s * D(80), .775)], r=.0022, off=.003), EMI, rigid(F))
    add(ellipsoid((XA + s * .004, .885, .058), (.012, .020, .006), 8, 4), EMI, rigid(F))
    add(panel(ua, 0, 0, 1.01, 1.12, d=.010, nu=5, nv=4, bev=.3, taper=lambda v, s=s: (s * D(-30), s * D(70))), ARM, rigid(U))                                # triceps guard
    hand(s)
    U_ = rigid(U); Fw = rigid(F)
    add(Body([(1.086, XA + s * .012, 0, .049, .053), (1.094, XA + s * .012, 0, .050, .054)]).mesh(seg=14), METAL, U_)                      # pauldron trim band
    rivets(dome, [(s * D(a), 1.112) for a in (-20, 10, 40, 70, 100, 130)], .004, U_)
    add(Body([(.904, XA, .002, .051, .053), (.914, XA, .002, .052, .054)]).mesh(seg=12), METAL, Fw)                                         # elbow trim
    add(cloth_ring(.722, .758, XA, 0, .032, .034, Fw, folds=5, amp=.0035, hem=.0035, rows=4, seg=20), CLOTH, Fw)                            # wrist wrap: folds + rolled hem
    for yy in (.80, .86):                                                                                                                     # leather straps over the bracer
        add(Body([(yy - .008, XA + s * .005, .004, .052, .052), (yy + .008, XA + s * .005, .004, .053, .053)], 2.4).mesh(seg=12), LEATHER, Fw)
        add(box((XA + s * .005, yy, .056), (.014, .020, .006)), METAL, Fw)
    rivets(brc, [(s * D(60), .915), (s * D(60), .835), (s * D(110), .915), (s * D(110), .835)], .004, Fw)
    # mantis-arc blade: bows out from the forearm, sweeps forward and down; bright mint edge on the outer curve, dark spine inside
    pts = []; N = 14
    for i in range(N):
        t = i / (N - 1); pts.append(V(XA + s * (.052 + .034 * math.sin(math.pi * min(1, t * 1.05))), 1.04 - .50 * t, .006 + .20 * t ** 1.8))
    def blade(pts, wfn, th, wside):
        rings = []
        for i, p in enumerate(pts):
            T = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized(); Wd = V(s * .75, 0, .66); Wv = (Wd - T * Wd.dot(T)).normalized(); Sd = T.cross(Wv).normalized(); w = wfn(i / (len(pts) - 1)); t_ = th * (.5 if i in (0, len(pts) - 1) else 1)
            rings.append([p + Wv * w * wside[0], p + Sd * t_, p - Wv * w * wside[1], p - Sd * t_])
        return path_tube(rings, caps=True, smooth=True)
    wf = lambda t: .004 + .040 * math.sin(math.pi * min(1, t * 1.04)) ** .8
    add(blade(pts, wf, .0044, (1, .15)), EMI, rigid(F))
    add(blade([p + V(-s * .0015, 0, -.002) for p in pts], lambda t: wf(t) * .6, .0058, (-.1, .55)), SUIT, rigid(F))
    add(loft([(XA + s * .050, .985, .016, .012, .018), (XA + s * .062, .955, .018, .011, .016), (XA + s * .060, .93, .016, .010, .014)], 8, 'y'), METAL, rigid(F))      # mount

# ============================================================================ legs: thigh shell, knee, greave, boot
for s in (1, -1):
    X = s * HX; T = 'tL' if s > 0 else 'tR'; K = 'kL' if s > 0 else 'kR'; A = 'aL' if s > 0 else 'aR'
    th, sh = BODY[s]['th'], BODY[s]['sh']
    add(panel(th, 0, 0, .43, .72, d=.011, nu=8, nv=10, bev=.12, taper=lambda v, s=s: (s * D(-48 + 18 * v), s * D(128 - 10 * v)), sharp=True), ARM, W_thigh(s))   # outer + front shell
    add(panel(th, 0, 0, .46, .68, d=.010, nu=4, nv=6, bev=.3, taper=lambda v, s=s: (s * D(-148), s * D(-92))), ARM, W_thigh(s))                           # inner-back sliver
    add(panel(th, 0, 0, .60, .75, d=.016, nu=6, nv=6, bev=.14, taper=lambda v, s=s: (s * D(-30 + 20 * v), s * D(90 - 20 * v)), sharp=True), ARM, W_thigh(s))
    add(trace(th, [(s * D(112), .66), (s * D(118), .56), (s * D(112), .46)], r=.0024, off=.012), EMI, W_thigh(s))
    add(trace(th, [(s * D(24), .64), (s * D(30), .56), (s * D(22), .48)], r=.0021, off=.012), EMI, W_thigh(s))
    add(ellipsoid((X + s * .046, .600, .020), (.007, .020, .014), 8, 4), EMI, W_thigh(s))
    # knee: guard, cap, dark ring, node
    add(ellipsoid((X, .372, .036), (.052, .054, .036), 14, 8), ARM, ygrad((.34, {K: 1}), (.40, {K: .5, T: .5})))
    add(ellipsoid((X, .372, .072), (.016, .028, .008), 8, 4), EMI, ygrad((.34, {K: 1}), (.40, {K: .5, T: .5})))
    ring = Body([(.345, X, 0, .050, .052), (.372, X, -.002, .054, .054), (.40, X, 0, .050, .052)]); add(ring.mesh(seg=12), RUBBER, rigid(K))
    for yy in (.340, .404): add(Body([(yy - .004, X, 0, .052, .054), (yy + .004, X, 0, .053, .055)]).mesh(seg=12), METAL, rigid(K))
    # greave: plate over the shin, flares toward the ankle, calf plate behind, ankle band
    add(panel(sh, 0, 0, .10, .345, d=.012, nu=8, nv=10, bev=.12, taper=lambda v, s=s: (s * D(-52 + 14 * v), s * D(104)), sharp=True), ARM, W_shin(s))
    add(panel(sh, D(180 - 62), D(180 + 62), .17, .33, d=.014, nu=7, nv=6, bev=.25), ARM, rigid(K))
    add(trace(sh, [(s * D(96), .32), (s * D(100), .22), (s * D(94), .13)], r=.0024, off=.014), EMI, W_shin(s))
    add(trace(sh, [(s * D(8), .30), (s * D(12), .21), (s * D(5), .14)], r=.0021, off=.014), EMI, W_shin(s))
    add(ellipsoid((X, .20, -.044), (.011, .028, .007), 8, 4), EMI, rigid(K))
    for yy in (.455, .575):                                                                                                                  # leather straps round the thigh shell (with buckles)
        add(Body([(yy - .008, X, .003, .060 if yy > .5 else .052, .066 if yy > .5 else .060, 2.2), (yy + .008, X, .003, .061 if yy > .5 else .053, .067 if yy > .5 else .061, 2.2)], 2.2).mesh(seg=14), LEATHER, W_thigh(s))
        add(box((X + s * (.058 if yy > .5 else .050), yy, .008), (.006, .022, .016)), METAL, W_thigh(s))
    rivets(th, [(s * D(-36 + 6 * k), .445 + .075 * j) for j in range(3) for k in (0,)], .0125, W_thigh(s))
    rivets(sh, [(s * D(-40), y_) for y_ in (.15, .23, .31)], .013, W_shin(s))
    ank = Body([(.060, X, 0, .034, .038), (.088, X, 0, .040, .042), (.110, X, 0, .036, .040)]); add(ank.mesh(seg=12), RUBBER, W_shin(s))
    # boot: sleek white shoe, big toe cap, dark sole band, heel, node
    boot = loft([(X, .052, -.044, .030, .034), (X, .056, -.020, .038, .044), (X, .048, .030, .046, .042), (X, .034, .092, .046, .031), (X, .026, .150, .031, .022), (X, .022, .195, .012, .012)], 14, 'z', pw=2.4)
    add(boot, ARM, rigid(A))
    add(loft([(X, .018, -.034, .033, .016), (X, .016, .030, .048, .016), (X, .014, .120, .040, .014), (X, .014, .198, .014, .010)], 12, 'z', pw=2.6), RUBBER, rigid(A))      # sole band
    add(ellipsoid((X, .078, .056), (.034, .020, .040), 10, 6), ARM, rigid(A))                                                                          # instep plate
    add(ellipsoid((X, .066, .112), (.011, .008, .014), 8, 4), EMI, rigid(A))
    add(ellipsoid((X + s * .032, .052, -.012), (.006, .012, .018), 8, 4), EMI, rigid(A))

# ============================================================================ head: helmet, faceplate, visor, fins, ear discs, scarf collar
helm = Body([(1.262, 0, .014, .038, .050, 2.4), (1.285, 0, .010, .054, .066, 2.5), (1.315, 0, .004, .064, .078, 2.5), (1.352, 0, 0, .064, .082, 2.5), (1.382, 0, -.008, .052, .068, 2.4), (1.399, 0, -.012, .028, .038, 2.2)])
add(helm.mesh(seg=18), ARM, rigid('head'))
add(ellipsoid((0, 1.272, .040), (.030, .014, .026), 10, 5), ARM, rigid('head'))                                                                              # chin guard
add(panel(helm, D(180 - 55), D(180 + 55), 1.262, 1.31, d=.010, nu=7, nv=4, bev=.2, sharp=True), ARM, rigid('head'))                                          # nape guard
add(Body([(1.262, 0, .002, .047, .056), (1.272, 0, .002, .048, .058)]).mesh(seg=14), METAL, rigid('head'))                                                 # jaw trim ring
face = Body([(1.27, 0, .016, .038, .050, 2.4), (1.30, 0, .012, .056, .068, 2.5), (1.33, 0, .008, .066, .080, 2.5), (1.352, 0, .004, .066, .084, 2.5)])
add(panel(helm, -D(44), D(44), 1.287, 1.352, d=.0045, nu=8, nv=5, bev=.25, taper=lambda v: (-D(30 + 14 * v), D(30 + 14 * v))), SUIT, rigid('head'))         # dark faceplate
add(trace(helm, [(-D(40), 1.338), (-D(24), 1.327), (-D(8), 1.319), (D(8), 1.319), (D(24), 1.327), (D(40), 1.338)], r=.0042, off=.0075, seg=5), EMI, rigid('head'))   # visor slit (shallow V)
add(trace(helm, [(-D(36), 1.300), (-D(26), 1.292)], r=.0020, off=.006), EMI, rigid('head')); add(trace(helm, [(D(36), 1.300), (D(26), 1.292)], r=.0020, off=.006), EMI, rigid('head'))
add(panel(helm, -D(34), D(34), 1.356, 1.395, d=.007, nu=6, nv=4, bev=.3), ARM, rigid('head'))                                                             # brow / crown plate
for s in (1, -1):
    add(loft([(s * .060, 1.318, 0, .026, .026), (s * .074, 1.318, 0, .024, .024)], 14, 'x'), METAL, rigid('head'))                                          # ear disc
    add(loft([(s * .074, 1.318, 0, .014, .014), (s * .077, 1.318, 0, .010, .010)], 10, 'x'), EMI, rigid('head'))
    def fin(pts, ws, th):
        rings = []
        for i, p in enumerate(pts):
            T = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized(); Sd = V(1, 0, 0); Wv = T.cross(Sd).normalized(); w = ws[i]; t_ = th * (.4 if i == len(pts) - 1 else 1)
            rings.append([p + Wv * w, p + Sd * t_, p - Wv * w * .2, p - Sd * t_])
        return path_tube(rings, caps=True, smooth=True)
    add(fin([V(s * .046, 1.346, .052), V(s * .060, 1.368, .030), V(s * .074, 1.390, .000), V(s * .086, 1.404, -.034)], [.020, .022, .016, .003], .005), ARM, rigid('head'))
    add(fin([V(s * .052, 1.336, -.034), V(s * .066, 1.360, -.052), V(s * .078, 1.384, -.074)], [.016, .016, .003], .004), ARM, rigid('head'))
# scarf collar (translucent mint) + two trailing tails along the game's scf chains
cw = ygrad((1.18, {'chest': 1}), (1.24, {'neck': 1}))
add(cloth_ring(1.176, 1.252, 0, -.004, .086, .074, cw, folds=9, amp=.0075, hem=.007, rows=5, seg=24, flare=.12), CLOTH, cw)
add(pipe([V(0, 1.18, -.092), V(0.001, 1.215, -.089), V(0, 1.250, -.074)], .0018, 5), SUIT, cw)                                                       # back seam
for s in (1, -1):
    names = ['scf%s_%d' % (sd(s), i) for i in range(4)]; hs = [rig.bones[n][1] for n in names]; tip = rig.bones[names[-1]][2]
    pts = hs + [tip]; cen = [V(p.x + s * .006 * i, p.y + .004 * math.sin(i * 1.3), p.z) for i, p in enumerate(pts)]
    wid = [.060, .062, .056, .046, .026]
    add(ribbon(cen, wid, side=V(s * .6, .8, 0), nu=2), EMI, ('prox', names, 4.0, .03))

# ============================================================================ finish: build, rig, clip, preview, export
col_ = clean('CX')
mats = {ARM: mat(ARM, '#EAE7E1', .55), SUIT: mat(SUIT, '#1B2830', .75), EMI: mat(EMI, '#00F5D4', .4, e='#00F5D4', ei=4.0), METAL: mat(METAL, '#B9C4C8', .3, 1.0), CLOTH: mat(CLOTH, '#D9E7E3', .92), RUBBER: mat(RUBBER, '#243942', .85), LEATHER: mat(LEATHER, '#6B8288', .6)}
for m_ in mats.values(): m_.use_backface_culling = False
arm_obj = rig.armature(col_); ob = mb.finish(col_, arm_obj, arm_obj); arm_obj.name = 'rig'
ob.name = 'phase_strider'
print('[cx] tris', mb.tris(), 'verts', len(mb.V), 'mats', mb.mats)
me = ob.data
bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(me); bm.free()
me.validate(verbose=False); me.update()
if PREV:
    os.makedirs(PREV, exist_ok=True)
    for i, (az, el) in enumerate(((0, 6), (90, 6), (180, 6))): preview(os.path.join(PREV, 'rest_%d.png' % i), az=az, el=el, samples=32, dist=3.1, res=(560, 840))

def idle(bn, t):
    w = 2 * PI * t; k = bn[-1] if bn[-1] in 'LR' else ''
    if bn == 'hips': return [('y', .02 * math.sin(w)), ('z', .012 * math.sin(w))]
    if bn == 'spine': return [('x', .020 * math.sin(w + .4)), ('y', -.016 * math.sin(w))]
    if bn == 'chest': return [('x', -.026 * math.sin(w + .9)), ('z', -.008 * math.sin(w))]
    if bn == 'neck': return [('x', .012 * math.sin(w + 1.5))]
    if bn == 'head': return [('y', .07 * math.sin(w * .5 + .4)), ('x', .02 * math.sin(w + 1.8))]
    if bn[:1] == 'u' and len(bn) == 2: s_ = 1 if k == 'L' else -1; return [('x', .05 * math.sin(w + 1.0 + (0 if s_ > 0 else PI * .6))), ('z', s_ * (.05 + .018 * math.sin(w + .4)))]
    if bn[:1] == 'f' and len(bn) == 2: return [('x', -.10 - .035 * math.sin(w + 1.6))]
    if bn[:1] == 'h' and len(bn) == 2: return [('x', .04 * math.sin(w + 2.2))]
    if bn[:3] == 'scf': i = int(bn[-1]); return [('x', .14 * math.sin(w * 2 - i * .9) * (.5 + i * .35)), ('y', (.12 if bn[3] == 'L' else -.12) * math.sin(w * 2 - i * .9 + .8) * (.4 + i * .3))]
    return None
if ANIM: key_clip(arm_obj, 'idle', 72, 30, idle)
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
print('[cx] exported', OUT, export(OUT, arm_obj, [ob], with_anim=ANIM), 'KB')
