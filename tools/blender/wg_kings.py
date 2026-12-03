"""Void Gambit - pilot characters: White King (Gothic Noble Duelist) and Black King (Twin-Revolver Gunslinger). Run inside Blender 5.x (see wg_common.py).
King / Queen are the 1.00x baseline of the chess-piece height hierarchy (H = 1.6 world units, ~7.75 heads tall)."""
import math
from mathutils.bvhtree import BVHTree
import wg_common
from wg_common import *

ROOT = r'C:\Users\bokun\workspaces\gambit-repo'
smoothstep = smooth01


def prof_at(prof, t):
    if t <= prof[0][0]: return prof[0][1:]
    for a, b in zip(prof, prof[1:]):
        if a[0] <= t <= b[0]: k = (t - a[0]) / (b[0] - a[0]); return lerp(a[1], b[1], k), lerp(a[2], b[2], k)
    return prof[-1][1:]


BUST = 0.0; NECKK = 1.0; CAPK = 1.0
TORSO = [(-.03, .086, .064), (0, .094, .068), (.055, .074, .056), (.12, .09, .064), (.19, .114, .07), (.26, .126, .068), (.30, .1, .058), (.322, .05, .044)]   # (y above hips, half-width, half-depth) in H


# ------------------------------------------------------------------ shared body pieces
LEGK = 1.0; HIPK = 1.0; CUFFK = 1.0   # CUFFK scales only the over-the-knee boot cuff funnel; <1 slims the legs/boots (queens); HIPK widens the hips


def legs(R, M, C):
    u = R.u; Hh = R.Hh
    csl = lambda p, x0, yt: sculpt(p, lambda q: (lambda s: V(x0 + (q.x - x0) * s, q.y, q.z * s))(LEGK * (1 + (CUFFK - 1) * clamp((q.y - (yt - u(.012))) / u(.05), 0, 1)))) if (LEGK != 1.0 or CUFFK != 1.0) else p
    lsl = lambda p, x0, kk=1.0: sculpt(p, lambda q: V(x0 + (q.x - x0) * LEGK * kk, q.y, q.z * LEGK * kk)) if LEGK * kk != 1.0 else p
    for sd, S in ((-1, 'R'), (1, 'L')):
        x0 = sd * R.hw; hi = C.get('boot_hi'); ytop = Hh - R.L1 + u(.05) if hi else Hh - R.L1 - u(.03)
        M.add(lsl(loft([(x0, Hh + u(.012), 0, u(.074), u(.068)), (x0, Hh - .22 * R.L1, 0, u(.064), u(.059)), (x0, Hh - .7 * R.L1, 0, u(.052), u(.05)), (x0, Hh - R.L1, 0, u(.045), u(.045)), (x0, Hh - R.L1 - .4 * R.L2, 0, u(.047), u(.047)), (x0, R.ank + u(.03), 0, u(.034), u(.036))], 10), x0), C['pants'], ('d', ['hips', 'thigh_' + S, 'shin_' + S, 'foot_' + S], 3, .03))
        import wg_boots as _wbt
        if _wbt.style_for(R.name): _wbt.boots(R, M, C, sd, S, x0, _wbt.style_for(R.name)); continue   # the shared Western Sunset boots (wg_boots.py)
        bw = ('d', ['thigh_' + S, 'shin_' + S, 'foot_' + S], 3, .02) if hi else ('d', ['shin_' + S, 'foot_' + S], 3, .02)
        if hi:   # cavalier over-the-knee boot: slim ankle, shaped calf, then a wide folded funnel cuff above the knee
            M.add(lsl(loft([(x0, R.ank - u(.012), u(.002), u(.04), u(.044)), (x0, R.ank + u(.04), 0, u(.039), u(.042)), (x0, R.ank + u(.13), 0, u(.05), u(.051)), (x0, Hh - R.L1 - u(.03), 0, u(.05), u(.05)), (x0, Hh - R.L1 + u(.01), 0, u(.054), u(.054)), (x0, ytop, 0, u(.058), u(.057))], 10), x0), C['boot'], bw)
            cw = ('d', ['thigh_' + S, 'shin_' + S], 3, .02)
            M.add(csl(loft([(x0, ytop - u(.012), 0, u(.06), u(.059)), (x0, ytop + u(.01), 0, u(.07), u(.068)), (x0, ytop + u(.034), 0, u(.079), u(.076))], 12, caps=False), x0, ytop), C['boot'], cw)   # flared cuff outer
            M.add(csl(loft([(x0, ytop + u(.032), 0, u(.0795), u(.0765)), (x0, ytop + u(.038), 0, u(.0805), u(.0775))], 12, caps=False), x0, ytop), C['cuff'], cw)   # silver rim
            M.add(csl(loft([(x0, ytop + u(.036), 0, u(.074), u(.071)), (x0, ytop - u(.006), 0, u(.058), u(.057))], 12, caps=False), x0, ytop), 'leather_in', cw)   # cuff inside (two-sided)
        else:
            M.add(lsl(loft([(x0, R.ank - u(.012), u(.002), u(.04), u(.044)), (x0, R.ank + u(.05), 0, u(.044), u(.047)), (x0, R.ank + .5 * (ytop - R.ank), 0, u(.05), u(.05)), (x0, ytop - u(.02), 0, u(.054), u(.052)), (x0, ytop, 0, u(.058), u(.055))], 12), x0), C['boot'], bw)
            M.add(loft([(x0, ytop - u(.016), 0, u(.0605), u(.058)), (x0, ytop + u(.006), 0, u(.0635), u(.061))], 12), C['cuff'], ('rigid', 'shin_' + S))
        M.add(loft([(x0, u(.04), -u(.036), u(.034), u(.034)), (x0, u(.042), u(.0), u(.039), u(.038)), (x0, u(.036), u(.05), u(.043), u(.034)), (x0, u(.028), u(.1), u(.04), u(.026)), (x0, u(.02), u(.13), u(.026), u(.018))], 8, ax='z'), C['boot'], ('rigid', 'foot_' + S))
        # thin lens-shaped sole that follows the boot outline (no plank / box heel)
        M.add(loft([(x0, u(.014), z, u(rx), u(.011)) for z, rx in ((-.042, .02), (-.012, .036), (.04, .042), (.11, .032), (.138, .006))], 8, ax='z', pw=2.6), C['sole'], ('rigid', 'foot_' + S))
        if C.get('spur'):
            M.add(loft([(x0, u(.05), -u(.058), u(.02), u(.02)), (x0, u(.05), -u(.052), u(.02), u(.02))], 10, ax='z'), 'gold', ('rigid', 'foot_' + S)); M.add(box((x0, u(.046), -u(.05)), (u(.01), u(.012), u(.03))), 'gold', ('rigid', 'foot_' + S))
    M.add(ellipsoid((0, Hh - u(.012), 0), (u(.092 * HIPK), u(.05), u(.068 * HIPK)), 10, 4), C['pants'], ('rigid', 'hips'))


def torso(R, M, C, a_lo, a_trim=.14):
    u = R.u; Hh, Hs = R.Hh, R.Hs
    keys = [(Hh - u(.04), {'hips': 1}), (Hh + u(.045), {'hips': .55, 'spine': .45}), (Hh + u(.11), {'spine': 1}), (Hs - u(.09), {'spine': 1}), (Hs - u(.02), {'spine': .5, 'chest': .5}), (Hs + u(.012), {'chest': 1})]
    wy = ('y', keys)
    def bump(q):   # subtle bust: a soft rise on the chest front just below the shoulders (queens only)
        if BUST and q.z > 0: ty = (q.y - Hh) / u(1); q.z += u(BUST) * math.exp(-((ty - .205) / .03) ** 2) * math.exp(-((abs(q.x) - u(.034)) / u(.032)) ** 2)
        return q
    M.add(sculpt(loft([(0, Hh + u(t), u(.003), u(rx), u(rz)) for t, rx, rz in TORSO], 12), bump), C['inner'], wy)
    def fn(p0, p1, k=1.07):
        def f(a, b):
            t = lerp(-.03, .322, b); rx, rz = prof_at(TORSO, t); a0 = a_lo(t); phi = lerp(p0(a0), p1(a0), a); return bump(V(u(rx * k) * math.sin(phi), Hh + u(t), u(rz * k) * math.cos(phi) + u(.003) + (u(.004 * BUST / .014) if BUST else 0)))
        return f
    rad = lambda c: V(c.x, 0, c.z)
    M.add(grid(fn(lambda a: a + a_trim, lambda a: 2 * PI - a - a_trim), 16, 7, rad), C['coat'], wy)
    M.add(grid(fn(lambda a: a, lambda a: a + a_trim), 1, 7, rad), C['coat_trim'], wy); M.add(grid(fn(lambda a: 2 * PI - a - a_trim, lambda a: 2 * PI - a), 1, 7, rad), C['coat_trim'], wy)
    M.add(loft([(0, Hh + u(.043), 0, u(.094), u(.073)), (0, Hh + u(.07), 0, u(.09), u(.071))], 16), 'leather_dark', wy)   # belt
    M.add(box((0, Hh + u(.056), u(.074)), (u(.034), u(.03), u(.012))), C.get('buckle', 'metal'), ('rigid', 'spine'))
    M.add(loft([(0, R.Hs + u(.008), 0, u(.027 * NECKK), u(.027 * NECKK)), (0, R.Hhd + u(.012), 0, u(.025 * NECKK), u(.025 * NECKK))], 10), 'skin', ('rigid', 'neck'))   # neck


ARMK = 1.0   # >1 / <1 scales the arm thickness (the queens are slimmer)


def sleeves(R, M, C, flare=1.0):
    u = R.u; Hs = R.Hs; wr = Hs - R.AL1 - R.AL2
    for sd, S in ((-1, 'R'), (1, 'L')):
        x0 = sd * R.sw
        dd = ('d', ['chest', 'upper_arm_' + S, 'forearm_' + S, 'hand_' + S], 3, .03)
        slim = lambda p, x0=x0: sculpt(p, lambda q: V(x0 + (q.x - x0) * ARMK, q.y, q.z * ARMK))
        M.add(slim(loft([(x0, Hs + u(.012), 0, u(.05), u(.048)), (x0, Hs - u(.004), 0, u(.06), u(.057)), (x0, Hs - .35 * R.AL1, 0, u(.05), u(.048)), (x0, Hs - .8 * R.AL1, 0, u(.042), u(.041)), (x0, Hs - R.AL1 + u(.012), 0, u(.04), u(.04)),
                    (x0, Hs - R.AL1 - u(.012), 0, u(.043), u(.041)), (x0, Hs - R.AL1 - .3 * R.AL2, 0, u(.04), u(.038)), (x0, Hs - R.AL1 - .7 * R.AL2, 0, u(.0335), u(.032)), (x0, wr + u(.012), 0, u(.03), u(.03))], 12)), C['sleeve'], dd)
        M.add(ellipsoid((x0, Hs - R.AL1 + u(.002), -u(.02)), (u(.03), u(.032), u(.026)), 8, 4), C['sleeve'], ('d', ['upper_arm_' + S, 'forearm_' + S], 3, .02))   # elbow point
        M.add(loft([(x0, wr + u(.05), 0, u(.032), u(.032)), (x0, wr + u(.012), 0, u(.038 * flare), u(.038 * flare)), (x0, wr - u(.01), 0, u(.046 * flare), u(.046 * flare))], 12), C['sleeve'], ('rigid', 'forearm_' + S))
        M.add(loft([(x0, wr - u(.008), 0, u(.0465 * flare), u(.0465 * flare)), (x0, wr - u(.016), 0, u(.0465 * flare), u(.0465 * flare))], 12), C['cuff_trim'], ('rigid', 'forearm_' + S))
        hd = ('rigid', 'hand_' + S)
        if C.get('gauntlet'):   # flared leather gauntlet cuff with a silver edge
            M.add(loft([(x0, wr + u(.03), 0, u(.031), u(.031)), (x0, wr + u(.008), 0, u(.036), u(.036)), (x0, wr - u(.004), 0, u(.028), u(.028))], 10), C['glove'], ('d', ['forearm_' + S, 'hand_' + S], 3, .02))
            M.add(loft([(x0, wr + u(.03), 0, u(.0315), u(.0315)), (x0, wr + u(.036), 0, u(.0315), u(.0315))], 10), 'metal', ('rigid', 'forearm_' + S))
        if S == 'L' and C.get('open_hand'):
            # open gloved off-hand: flat palm, four slightly curled fingers and a thumb (the palm faces the body)
            M.add(loft([(x0, wr + u(.002), 0, u(.017), u(.026), 3), (x0, wr - u(.02), 0, u(.016), u(.03), 3), (x0, wr - u(.042), 0, u(.014), u(.029), 3), (x0, wr - u(.047), 0, u(.011), u(.025), 3)], 10), C['glove'], hd)
            for zf, ln in ((-u(.019), .036), (-u(.0065), .043), (u(.0065), .045), (u(.019), .038)):
                p0 = V(x0, wr - u(.043), zf); M.add(pipe([p0, p0 + V(-sd * u(.004), -u(ln * .55), zf * .08), p0 + V(-sd * u(.013), -u(ln), zf * .12)], lambda t: u(.0072 - .0022 * t), 5), C['glove'], hd)
            p0 = V(x0 - sd * u(.006), wr - u(.012), u(.024)); M.add(pipe([p0, p0 + V(-sd * u(.006), -u(.02), u(.016)), p0 + V(-sd * u(.014), -u(.04), u(.02))], lambda t: u(.0078 - .0024 * t), 5), C['glove'], hd)
        else:
            fist(R, M, C, sd, S, x0, wr)


def fist(R, M, C, sd, S, x0, wr):
    """Gloved closed fist around a horizontal grip (the weapon axis is +z): backhand, knuckle block, four curled fingers wrapping the outside, a thumb over the top and a cuff."""
    u = R.u; hd = ('rigid', 'hand_' + S); g = C['glove']; gy = wr - u(.03)
    M.add(loft([(x0, wr + u(.004), 0, u(.025), u(.024)), (x0, wr - u(.012), -u(.002), u(.028), u(.027)), (x0, gy, -u(.004), u(.03), u(.03))], 10, pw=2.4), g, hd)             # backhand / wrist taper
    M.add(loft([(x0, gy, z, u(rx), u(ry), 2.6) for z, rx, ry in ((-.034, .021, .022), (-.026, .027, .029), (0, .029, .033), (.03, .028, .031), (.045, .02, .022))], 10, ax='z'), g, hd)   # fist block
    for k in range(4):   # curled fingers stacked along the grip, wrapping the outer face
        z = u(-.02 + k * .0135 + (.002 if k == 3 else 0)); ln = 1 - .1 * (k == 3)
        M.add(pipe([V(x0 - sd * u(.01), gy + u(.03 * ln), z), V(x0 + sd * u(.026), gy + u(.017), z), V(x0 + sd * u(.034), gy - u(.006), z), V(x0 + sd * u(.021), gy - u(.027 * ln), z), V(x0 + sd * u(.0), gy - u(.03 * ln), z)], u(.0072), 5), g, hd)
    M.add(pipe([V(x0 - sd * u(.022), gy + u(.012), -u(.03)), V(x0 - sd * u(.024), gy + u(.03), -u(.004)), V(x0 - sd * u(.014), gy + u(.036), u(.026)), V(x0 - sd * u(.004), gy + u(.03), u(.036))], lambda t: u(.0095 - .0035 * t), 5), g, hd)   # thumb
    M.add(loft([(x0, wr + u(.014), 0, u(.034), u(.034)), (x0, wr - u(.004), 0, u(.032), u(.032))], 10), g, ('rigid', 'forearm_' + S))                                 # glove cuff


def shoulder_yoke(R, M, C, mat_=None):
    """A rounded shoulder yoke that joins the neckline to both sleeve heads, so shoulder pieces always sit on cloth (no floating gaps)."""
    u = R.u; Hs = R.Hs; wm = ('d', ['chest', 'upper_arm_L', 'upper_arm_R'], 3, .03); mt = mat_ or C['sleeve']
    rings = []
    for i in range(9):
        t = i / 8; x = lerp(-R.sw, R.sw, t); e = abs(2 * t - 1); rings.append((x, Hs + u(.012) - u(.018) * e ** 2, -u(.002), u(.052 - .004 * e), u(.036 + .012 * e)))
    M.add(loft(rings, 12, ax='x'), mt, wm)


class Face:
    """Ray-casts onto the sculpted head so eyes, lids, lashes, brows and mouth sit exactly on (or just proud of) the skin."""
    def __init__(s, part): s.bvh = BVHTree.FromPolygons([tuple(v) for v in part.v], [list(f) for f in part.f])

    def at(s, x, y, off=0.0):
        loc, nrm, _, _ = s.bvh.ray_cast(Vector((x, y, 2.0)), Vector((0, 0, -1)))
        if loc is None: return V(x, y, 0)
        if nrm.z < 0: nrm = -nrm
        return loc + nrm * off


def head(R, M, hs, C, brow=True, mouth='smirk', ek=1.0, ear=1.0):
    """Anime duelist head: V-jaw and pointed chin, brow ridge, nose bridge, almond eyes under lid ridges with lashes / iris / pupil / catchlights, sharp brows."""
    u = R.u; y0 = R.Hhd - u(.004 * hs); S = lambda n: u(n * hs)
    prof = [(0.0, .03, .007, .009, 1.7), (.012, .022, .02, .024, 1.75), (.028, .012, .035, .039, 1.9), (.045, .005, .046, .048, 2), (.062, 0, .052, .053, 2), (.086, -.002, .055, .057, 2), (.11, -.004, .051, .053, 2), (.13, -.004, .034, .036, 2), (.142, -.004, .004, .004, 2)]
    hp = loft([(0, y0 + S(t), S(z), S(rx), S(rz), pw) for t, z, rx, rz, pw in prof], 12)
    def sc(q):
        ty = (q.y - y0) / S(1)
        if q.z > 0:
            k = math.exp(-((ty - .08) / .008) ** 2) * max(0.0, 1 - (q.x / S(.045)) ** 2); q.z += S(.005) * k                        # brow ridge shelf
            e = math.exp(-((ty - .066) / .007) ** 2) * math.exp(-((abs(q.x) - S(.021)) / S(.011)) ** 2); q.z -= S(.003) * e      # shallow eye sockets
        return q
    hp = subd(sculpt(hp, sc), 1); M.add(hp, 'skin', ('rigid', 'head')); F = Face(hp); hd = ('rigid', 'head'); Z = V(0, 0, 1)
    # nose: a crisp bridge that grows proud of the face toward a small tip
    rings = []
    for i in range(6):
        t = i / 5; y = lerp(y0 + S(.077), y0 + S(.05), t); zs = F.at(0, y).z; pr = S(.0015 + .011 * t ** 1.4); rings.append((0, y, zs - S(.002) + pr * .5, S(.0028 + .0035 * t), pr * .5 + S(.002), 1.5))
    rings.append((0, y0 + S(.047), F.at(0, y0 + S(.047)).z + S(.003), S(.005), S(.003), 2))
    M.add(loft(rings, 6), 'skin', hd)
    for sd in (-1, 1):
        cx = sd * S(.0215); cy = y0 + S(.066); w = S(.026 * ek)
        X = lambda a: cx + sd * (a - .5) * w; tilt = lambda a: S(.0032 * ek) * (a - .5)
        top = lambda a: cy + tilt(a) + S(.0078 * ek) * math.sin(PI * clamp(a, 0, 1)) ** .6
        bot = lambda a: cy + tilt(a) - S(.0040 * ek) * math.sin(PI * clamp(a, 0, 1)) ** 1.1
        ainv = lambda x: clamp((x - cx) * sd / w + .5, 0, 1)
        def clip(x, y): a = ainv(x); return clamp(y, bot(a) + S(.0002), top(a) - S(.0002))
        P = lambda x, y, off: F.at(x, y, u(off))
        M.add(grid(lambda a, b: P(X(a), lerp(bot(a), top(a), b), .0007), 8, 2, Z), 'eye_white', hd)
        ic = (cx - sd * S(.0012), cy + S(.0008))
        def oval(rx, ry, off, ox=0, oy=0):
            return lambda a, b: (lambda th: (lambda x: P(x, clip(x, ic[1] + oy + ry * b * math.sin(th)), off))(ic[0] + ox + rx * b * math.cos(th)))(2 * PI * a)
        M.add(grid(oval(S(.0062 * ek), S(.0074 * ek), .0012), 12, 2, Z, wrap=True), 'iris', hd)
        M.add(grid(oval(S(.0028 * ek), S(.0045 * ek), .0016), 10, 1, Z, wrap=True), 'pupil', hd)
        M.add(grid(oval(S(.0019), S(.0019), .0021, sd * S(.0022), S(.0026)), 6, 1, Z, wrap=True), 'catch', hd)
        M.add(grid(oval(S(.0009), S(.0009), .0021, -sd * S(.0024), -S(.0028)), 5, 1, Z, wrap=True), 'catch', hd)
        sA = lambda a: lerp(-.04, 1.14, a)
        def lth(s): return S(.0011 + .0034 * clamp(s, 0, 1) ** 1.4) * (1 if s <= 1 else max(0.0, (1.14 - s) / .14))
        def lbase(s): return top(s) if s <= 1 else top(1) + (s - 1) * S(.05)
        M.add(grid(lambda a, b: (lambda s: P(X(s), lbase(s) - S(.0004) + b * lth(s), .0017))(sA(a)), 12, 1, Z), 'lash', hd)                 # upper lash line with an outer flick
        M.add(grid(lambda a, b: (lambda s: P(X(s), bot(s) - b * S(.0011) * math.sin(PI * (s - .5) / .55), .0012))(lerp(.5, 1.03, a)), 5, 1, Z), 'lash', hd)
        M.add(grid(lambda a, b: (lambda s: P(X(s), lbase(min(s, 1)) + lth(min(s, 1)) + b * S(.0055), .0026 * math.sin(PI * clamp(s, 0, 1)) ** .5 * (1 - b)))(lerp(0, 1, a)), 8, 2, Z), 'skin', hd)   # lid ridge
        if brow:
            bx = lambda s: sd * lerp(S(.0065), S(.041), s); by = lambda s: cy + S(.0145) + S(.0045) * s - S(.0025) * (s - .45) ** 2 / .3
            M.add(grid(lambda a, b: P(bx(a), by(a) + b * (S(.0045) * (1 - a) ** .6 + S(.0005)), .0022), 8, 1, Z), 'brow', hd)
        M.add(xf(ellipsoid((sd * S(.054), y0 + S(.064), -S(.004)), (S(.008 * ear), S(.02 * ear), S(.012 * ear)), 6, 3), rotx(.3), V(sd * S(.054), y0 + S(.064), -S(.004))), 'skin', hd)   # ears
    if mouth == 'smirk':
        mx = lambda s: lerp(-S(.0115), S(.0135), s); my = lambda s: y0 + S(.029) + S(.0048) * s ** 2.2 - S(.0012) * math.sin(PI * s)
        M.add(grid(lambda a, b: F.at(mx(a), my(a) + b * (S(.0012) * math.sin(PI * a) ** .35 + S(.0003)), u(.0009)), 10, 1, Z), 'mouth', hd)
        M.add(grid(lambda a, b: F.at(mx(1) - S(.001) + b * S(.0016), my(1) - S(.0045) * a, u(.0009)), 1, 2, Z), 'mouth', hd)   # dimple tick at the raised corner
    globals()['LAST_FACE'] = F   # exposed for the queens' masks / monocle (they sit on the skin through the same ray-cast)
    return y0, S


def hair_lock(M, p0, p1, p2, w0, th0, c, mode, mat_='hair', n=5, wide=2.1):
    """One ribbon clump of anime hair: broad at the root, a crescent cross-section (centre raised, edges wrapped toward the head) that tapers to a sharp point.
    (quadratic Bezier spine; the old thin diamond 'spaghetti' tube is gone - every caller now gets a flat, volumetric ribbon)"""
    p0, p1, p2 = Vector(p0), Vector(p1), Vector(p2); c = Vector(c)
    def f(a, b):
        P = p0 * (1 - b) ** 2 + p1 * 2 * b * (1 - b) + p2 * b * b; T = ((p1 - p0) * 2 * (1 - b) + (p2 - p1) * 2 * b).normalized()
        N = P - c; N = N - T * N.dot(T)
        N = N.normalized() if N.length > 1e-6 else V(0, 0, 1)
        Bn = T.cross(N).normalized(); w = w0 * wide * (1 - b) ** .72 + w0 * .05; s = a * 2 - 1
        return P + Bn * (w * s) - N * (w * .42 * s * s) + N * (th0 * 1.6 * (1 - s * s) * (1 - .5 * b))
    M.add(grid(f, 2, n, lambda q: q - c), mat_, mode, smooth=True)


def hair_volume(R, M, y0, S, style='short', mat_='hair', hi=None, length=None, part=0.0, hat=False):
    """Layered anime hair, shared by every character. A soft crown shell sits off the scalp, then 2-3 overlapping tiers of ribbon clumps (crown -> mid -> outer),
    layered bangs across the forehead, tapered cheek locks past the jaw, and an outer layer whose tips hang on 'hair' spring chains so the whole mane follows the arena wind.
    style: 'long' (flowing, past the shoulders) | 'bob' (asymmetric wind-swept bob: longer, swept left side + long side fringe) | 'short' (cropped layers) | 'crop' (bare-headed crew cut).
    hi: optional accent material for one streak lock."""
    c = V(0, y0 + S(.082), -S(.004)); hd = ('rigid', 'head')
    L = length if length is not None else {'long': .34, 'bob': .15, 'short': .07, 'crop': 0.0}[style]
    def sph(yaw, el, r=1.0):
        a, e = math.radians(yaw), math.radians(el); return c + V(math.sin(a) * math.cos(e) * S(.058), math.sin(e) * S(.062), math.cos(a) * math.cos(e) * S(.06)) * r
    # crown volume: a matte shell lifted off the scalp (front hairline and nape left open for the bangs / neck)
    M.add(ellipsoid(tuple(c + V(0, S(.006), -S(.003))), (S(.0655), S(.0715), S(.068)), 16, 8), mat_, hd, cull=lambda q: (q.z > S(.028) and q.y < c.y + S(.05)) or q.y < c.y - S(.004))
    # spring chains for the outer layers: left / back / right (2-3 bones each; the game sways them with the shared wind)
    nb = 3 if L > .1 else 2; chains = {}
    if L > 0:
        for tag, yaw in (('L', 128), ('', 180), ('R', 232)):
            root = sph(yaw, 6, .97); chains[tag] = R.chain('hair', 'head', root, nb, S(max(L, .06) / nb), tag)
    grp = lambda yaw: 'L' if yaw % 360 < 150 else ('R' if yaw % 360 > 210 else '')
    W = lambda tag: ('d', chains[tag] + ['head'], 3, .03) if tag in chains else hd
    # tier 1 - crown ribbons, root at the parting, sweeping down over the crown
    for i in range(12):
        yaw = i * 30 + 8; K_ = i % 2
        hair_lock(M, sph(yaw, 66, .99), sph(yaw + 4, 56, 1.1), sph(yaw + 10, 30 + 4 * K_, 1.12), S(.021), S(.0036), c, hd, mat_)
    # tier 2 - mid layer, ends around ear level (shorter styles stop at the nape)
    for i in range(12):
        yaw = i * 30 + 22; low = -6 if L > .05 else 12
        hair_lock(M, sph(yaw, 42, .99), sph(yaw + 3, 18, 1.14), sph(yaw + 8 * (1 if yaw < 180 else -1), low, 1.15), S(.024), S(.0042), c, hd, mat_)
    if style == 'crop': return
    # bangs - layered, swept across the forehead without covering the eyes
    sw = {'bob': 20, 'long': 12, 'short': 10}[style]
    for k, (yaw, tip_el, ex) in enumerate(((-42, 8, -10), (-26, 4, -8), (-10, 6, 0), (6, 3, 8), (22, 5, 14), (40, 8, 12))):
        hair_lock(M, sph(yaw, 48, .99), sph(yaw + ex * .4, 26, 1.2), sph(yaw + ex + sw * (k - 2) * .3, tip_el + (2 if style == 'bob' and k > 3 else 0), 1.1), S(.0125), S(.0034), c, hd, hi if (hi and k == 4) else mat_)
    if style == 'bob':   # long side-swept fringe that falls across the left eye
        hair_lock(M, sph(8, 52, .99), sph(30, 24, 1.22), sph(44, -4, 1.1), S(.014), S(.0036), c, hd, mat_)
    # cheek locks: tapered, down past the cheeks / jaw (never into the eye or the collar)
    for sd in (1, -1):
        extra = {'bob': (.05 if sd > 0 else 0), 'long': .07, 'short': 0}[style]
        for yaw, el, tw, wd in ((56, 30, 6, .0135), (74, 22, 3, .0145)):
            tag = 'L' if sd > 0 else 'R'
            tip = sph(sd * (yaw - tw), -52 - extra * 120, 1.08) + V(0, -S(extra) - S(.012 if style != 'short' else 0), 0)
            hair_lock(M, sph(sd * yaw, el, .99), sph(sd * (yaw - 4), -12, 1.16), tip, S(wd), S(.0042), c, W(tag) if L > 0 else hd, mat_, n=6)
    if L <= 0: return
    # tier 3 - outer layer that carries the wind: overlapping long clumps on the back / sides, weighted to the spring chains
    n3 = 15 if style == 'long' else 8
    zo = S(.11) if style == 'long' else S(.05)   # tips lie outside any cape / collar so the mane is never swallowed by the cloth
    for i in range(n3):
        k = i / (n3 - 1); yaw = 95 + k * 170; ln = L * (.7 + .3 * ((i * 5) % 7) / 6); root = sph(yaw, 32, .985)
        sway = S(.022) * math.sin(i * 1.7) * (1 if style != 'bob' else .6); dx = S(.46 if style == 'long' else .16) * (k - .5) * (.7 + .3 * ln / L)
        tip = root + V(dx + sway, -S(ln), -zo)
        mid = root + V(dx * .45, -S(ln) * .42, -zo * .75)
        hair_lock(M, root, mid, tip, S(.024), S(.005), c, W(grp(yaw)), mat_, n=6 if style == 'long' else 5, wide=2.8 if style == 'long' else 2.3)
    if style == 'long':   # inner under-layer, shorter, fills the gaps between the long clumps
        for i in range(9):
            k = i / 8; yaw = 108 + k * 144; root = sph(yaw, 24, .98); ln = L * .62
            tip = root + V(S(.3) * (k - .5), -S(ln), -zo * .6); mid = root + V(S(.12) * (k - .5), -S(ln) * .42, -zo * .45)
            hair_lock(M, root, mid, tip, S(.026), S(.005), c, W(grp(yaw)), mat_, n=5, wide=2.6)
    if style == 'bob':   # the wind-swept side: extra long left-side clumps flicked forward
        for j, yaw in enumerate((70, 92, 112)):
            root = sph(yaw, 24, .985); tip = root + V(S(.03), -S(L * 1.3), S(.045)); mid = root + V(S(.012), -S(L * .55), S(.02))
            hair_lock(M, root, mid, tip, S(.019), S(.0045), c, W('L'), mat_, n=5, wide=2.2)


def gunslinger_hair(R, M, y0, S):
    """Shaggy dark locks for the gunslinger: a choppy fringe under the hat, long uneven side locks over the bandana knot and a ragged nape."""
    c = V(0, y0 + S(.082), -S(.004)); hd = ('rigid', 'head')
    def sph(yaw, el, r=1.0):
        a, e = math.radians(yaw), math.radians(el); return c + V(math.sin(a) * math.cos(e) * S(.058), math.sin(e) * S(.062), math.cos(a) * math.cos(e) * S(.06)) * r
    for yaw, tip_el, sweep, w in ((-40, -6, 14, .013), (-20, -16, 10, .014), (0, -10, 12, .013), (18, -20, 8, .013), (38, -4, 12, .012)):
        hair_lock(M, sph(yaw, 36, .98), sph(yaw + sweep * .4, 16, 1.18), sph(yaw + sweep, tip_el, 1.1), S(w), S(.0045), c, hd)
    for sd in (-1, 1):
        for yaw, el, tw in ((62, -60, 14), (80, -54, 6), (98, -48, -4)):
            hair_lock(M, sph(sd * yaw, 28, .98), sph(sd * (yaw - 2), -14, 1.16), sph(sd * (yaw - tw), el, 1.1), S(.013), S(.0048), c, hd)
    for yaw in (125, 155, 180, 205, 235):
        hair_lock(M, sph(yaw, 30, .97), sph(yaw, -10, 1.14), sph(yaw + (8 if yaw < 180 else -8), -58, 1.2), S(.02), S(.0055), c, hd)


def cattleman_hat(R, M, y0, S, C):
    """Wide gunslinger hat: brim rolled up at both sides and dipped low over the eyes in front, pinched cattleman crown, gold band with a concho."""
    yb = y0 + S(.11); rot = rotz(.04) @ rotx(.06); piv = V(0, yb, 0); hd = ('rigid', 'head')
    def P(p): return xf(p, rot, piv)
    ro = lambda th: S(.172) - S(.016) * math.cos(2 * th)
    def surf(th, v, yoff=0.0):
        r = lerp(S(.062), ro(th), v); side = abs(math.sin(th)) ** 2.4; dip = S(.014) * max(0.0, math.cos(th)) ** 2 * v ** 2 + S(.012) * max(0.0, -math.cos(th)) ** 2 * v ** 2
        return V(r * math.sin(th), yb + S(.075) * side * v ** 2.2 - dip + yoff, r * math.cos(th))
    M.add(P(grid(lambda a, b: surf(2 * PI * a, b), 26, 3, V(0, 1, 0), wrap=True)), C['hat'], hd)
    M.add(P(grid(lambda a, b: surf(2 * PI * a, b, -S(.006)), 26, 3, V(0, -1, 0), wrap=True)), C['hat_under'], hd)
    M.add(P(grid(lambda a, b: surf(2 * PI * a, 1, -S(.006) * b), 26, 1, lambda c: V(c.x, 0, c.z), wrap=True)), C['hat_edge'], hd)
    def crease(q):
        h = (q.y - yb) / S(1)
        if h > .06: k = (h - .06) / .05; q.y -= S(.016) * k * math.exp(-(q.x / S(.02)) ** 2); q.y -= S(.012) * k * max(0.0, q.z / S(.06)) ** 2   # centre crease + front pinch
        return q
    M.add(P(sculpt(loft([(0, yb - S(.004), 0, S(.066), S(.07)), (0, yb + S(.05), 0, S(.062), S(.066)), (0, yb + S(.09), 0, S(.056), S(.06)), (0, yb + S(.11), 0, S(.042), S(.048)), (0, yb + S(.116), 0, S(.006), S(.006))], 12, pw=2.3), crease)), C['hat'], hd)
    M.add(P(loft([(0, yb + S(.002), 0, S(.0675), S(.0715)), (0, yb + S(.02), 0, S(.0665), S(.0705))], 12, pw=2.3)), 'gold', hd)
    M.add(P(ellipsoid((S(.05), yb + S(.011), S(.05)), (S(.011), S(.011), S(.004)), 8, 3, rot=roty(.78))), 'metal', hd)   # concho


def bandana_mask(R, M, y0, S):
    """Crimson outlaw bandana: tied high over the nose bridge, tented off the nose and chin and hanging in a point below the jaw; knot + two tails on a spring chain."""
    hd = ('rigid', 'head')
    def bd(a, b):
        ph = lerp(-PI, PI, a); fr = max(0.0, math.cos(ph)); yt = y0 + S(.054) - S(.004) * (1 - fr); drop = S(.026) + S(.05) * fr ** 3   # rides just under the eyes
        y = yt - b * drop; r = S(.057) + S(.011) * fr ** 2.5 * (1 - .3 * b) + S(.008) * fr ** 2 * b
        return V(r * math.sin(ph), y, r * math.cos(ph) + S(.004) * fr)
    M.add(grid(bd, 26, 3, lambda c: V(c.x, 0, c.z), wrap=True), 'accent', hd)
    M.add(grid(lambda a, b: bd(a, 0) + V(0, S(.002) * b, 0) + (bd(a, 0) - V(0, y0 + S(.054), 0)).normalized() * S(.0015) * b, 26, 1, lambda c: V(c.x, 0, c.z), wrap=True), 'accent', hd)
    root = V(0, y0 + S(.05), -S(.06)); bn = R.chain('bandana', 'head', root, 2, S(.06))
    M.add(ellipsoid(tuple(root + V(0, 0, -S(.004))), (S(.016), S(.013), S(.012)), 8, 4), 'accent', hd)
    for dx in (-1, 1):
        M.add(grid(lambda a, b, dx=dx: root + V(dx * S(.006) + lerp(-1, 1, a) * S(.01 + .008 * b), -b * S(.12), -S(.008) - S(.012) * b + dx * S(.003)), 2, 4, V(0, 0, -1)), 'accent', ('d', bn + ['head'], 3, .02))


def duster_capelet(R, M, C):
    """Short shoulder capelet of the duster (one draped tier) plus a turned-up collar, open at the throat."""
    u = R.u; Hs = R.Hs; op = .66; wm = ('d', ['chest', 'neck'], 3, .03); rad = lambda c: V(c.x, 0, c.z)
    def f(a, b):
        phi = lerp(op, 2 * PI - op, a); wv = math.sin(phi * 6 + .4); k = 1 + .09 * b ** 1.3 * wv
        return V(lerp(u(.07), u(.235 * CAPK), b) * k * math.sin(phi), Hs + u(.062) - u(.085) * b ** 1.1 + u(.008) * b * math.cos(phi * 6 + .4), lerp(u(.062), u(.118 * CAPK), b) * k * math.cos(phi) - u(.006))
    M.add(subd(grid(f, 18, 3, rad), 1), 'drape', wm)
    M.add(grid(lambda a, b: f(a, .9 + .1 * b) + V(0, -u(.001), 0), 18, 1, rad), C['coat_trim'], wm)
    def sc(inset):
        def g(a, b):
            phi = lerp(.8, 2 * PI - .8, a); hgt = u(.018 + .026 * ((1 - math.cos(phi)) / 2)); r = lerp(u(.062), u(.076), b ** 1.3) - inset
            return V(r * math.sin(phi) * 1.05, Hs + u(.066) + b * hgt, r * math.cos(phi) * .95 - u(.012))
        return g
    M.add(grid(sc(0), 12, 2, rad), 'cloth_main', ('d', ['neck', 'chest'], 3, .02)); M.add(grid(sc(u(.003)), 12, 2, lambda c: V(-c.x, 0, -c.z)), 'lining', ('d', ['neck', 'chest'], 3, .02))


def gun_belt(R, M, C):
    """Low-slung gun belt with two empty holsters (the revolvers are in his hands) and a gold buckle."""
    u = R.u; Hh = R.Hh; hb = ('rigid', 'hips')
    M.add(loft([(0, Hh - u(.006), 0, u(.104), u(.082)), (0, Hh + u(.016), 0, u(.1), u(.08))], 14), 'leather', hb)
    for sd, S in ((-1, 'R'), (1, 'L')):
        x = sd * u(.112); M.add(loft([(x, Hh - u(.01), u(.008), u(.022), u(.03)), (x, Hh - u(.07), u(.012), u(.02), u(.026)), (x, Hh - u(.105), u(.018), u(.012), u(.016))], 8, pw=2.6), 'leather', ('d', ['hips', 'thigh_' + S], 3, .02))
        M.add(loft([(x, Hh - u(.06), u(.012), u(.0245), u(.0305)), (x, Hh - u(.052), u(.012), u(.0245), u(.0305))], 8), 'gold', ('d', ['hips', 'thigh_' + S], 3, .02))


def vest_detail(R, M, C):
    """Crimson waistcoat panels with gold buttons inside the open duster."""
    u = R.u; Hs, Hh = R.Hs, R.Hh; wc = ('d', ['chest', 'spine'], 3, .03)
    for k in range(4):
        y = Hs - u(.065) - k * u(.04); rx, rz = prof_at(TORSO, (y - Hh) / u(1)); M.add(ellipsoid((u(.012), y, u(rz) + u(.004)), (u(.0065), u(.0065), u(.004)), 6, 3), 'gold', wc)
    M.add(loft([(0, Hs + u(.03), u(.02), u(.03), u(.04)), (0, Hs + u(.06), u(.0), u(.028), u(.035))], 10, caps=False), 'shirt', ('rigid', 'neck'), cull=lambda c: c.z < -u(.01))   # shirt collar points


def anime_hair(R, M, y0, S):
    """Layered locks: a swept fringe under the hat brim, temple locks framing the jaw, flicked-out back locks and a ribboned tail on a spring chain."""
    c = V(0, y0 + S(.082), -S(.004)); hd = ('rigid', 'head')
    def sph(yaw, el, r=1.0):
        a, e = math.radians(yaw), math.radians(el); return c + V(math.sin(a) * math.cos(e) * S(.058), math.sin(e) * S(.062), math.cos(a) * math.cos(e) * S(.06)) * r
    for yaw, tip_el, sweep, w in ((-44, -2, -10, .012), (-26, -8, -12, .013), (-9, -14, -9, .013), (7, -22, -6, .011), (22, -6, -12, .013), (40, 0, -10, .012)):
        hair_lock(M, sph(yaw, 36, .98), sph(yaw + sweep * .4, 16, 1.2), sph(yaw + sweep, tip_el, 1.1), S(w), S(.0042), c, hd)
    for sd in (-1, 1):
        for yaw, el, tw in ((58, -66, 24), (74, -58, 18), (90, -50, 10)):   # long locks framing the jaw, tips curling toward the chin
            hair_lock(M, sph(sd * yaw, 28, .98), sph(sd * (yaw - 6), -14, 1.15), sph(sd * (yaw - tw), el, 1.06), S(.012), S(.0045), c, hd)
    for yaw in (130, 180, 230):   # nape layer so no scalp shows under the brim
        hair_lock(M, sph(yaw, 12, .97), sph(yaw, -20, 1.1), sph(yaw, -50, 1.16), S(.02), S(.005), c, hd)
    for yaw in (108, 144, 180, 216, 252):
        k = (yaw - 108) / 144; hair_lock(M, sph(yaw, 32, .98), sph(yaw, -6, 1.13), sph(yaw + (12 if yaw < 180 else -12), -44 + 8 * math.sin(k * PI), 1.24), S(.021), S(.005), c, hd)
    root = sph(180, -14, .95); names = R.chain('hair', 'head', root, 3, S(.075)); wt = ('d', names + ['head'], 3, .02)
    for dx, ln in ((-S(.012), .25), (S(.0), .29), (S(.013), .24)):
        hair_lock(M, root + V(dx, 0, 0), root + V(dx * 1.6, -S(.1), -S(.05)), root + V(dx * 2.5 + S(.02), -S(ln), -S(.035)), S(.013), S(.006), root + V(0, 0, S(.06)), wt, n=5)
    M.add(ellipsoid(tuple(root + V(0, 0, -S(.004))), (S(.016), S(.011), S(.01)), 8, 4), 'accent', hd)


def high_collar_drape(R, M, C):
    """Castlevania collar: two draped, multi-fold shoulder tiers (no armour discs) under a tall flared standing collar that is open at the throat."""
    u = R.u; Hs = R.Hs; op = .72; wm = ('d', ['chest', 'neck'], 3, .03); rad = lambda c: V(c.x, 0, c.z)   # drape rides the chest, not the raised arms
    def tier(r0x, r1x, r0z, r1z, ytop, drop, nf, amp, inset=0.0, ph=.7):
        def f(a, b):
            phi = lerp(op, 2 * PI - op, a); wv = math.sin(phi * nf + ph); k = 1 + amp * b ** 1.3 * wv
            rx = lerp(r0x, r1x, b) * k - inset; rz = lerp(r0z, r1z, b) * k - inset
            return V(rx * math.sin(phi), ytop - drop * b ** 1.15 + u(.009) * b * math.cos(phi * nf + ph) - inset * .6, rz * math.cos(phi) - u(.006))
        return f
    for (r0x, r1x, r0z, r1z, yt, dr, nf, amp, ph), trim in (((u(.07), u(.2), u(.062), u(.118), Hs + u(.064), u(.07), 9, .045, .7), None), ((u(.066), u(.16), u(.058), u(.1), Hs + u(.08), u(.05), 7, .05, 2.1), 'metal')):   # drape stops at the shoulder; the armour plates own the deltoid
        M.add(grid(tier(r0x, r1x, r0z, r1z, yt, dr, nf, amp, 0, ph), 18, 3, rad), 'drape', wm)   # single two-sided sheet: no lining z-fighting through the folds
        if trim: M.add(grid(lambda a, b: tier(r0x, r1x, r0z, r1z, yt, dr, nf, amp, -u(.001), ph)(a, .92 + .08 * b), 18, 1, rad), trim, wm)
    def sc(inset):
        def f(a, b):
            phi = lerp(.78, 2 * PI - .78, a); hgt = u(.026 + .045 * ((1 - math.cos(phi)) / 2) ** 1.4); r = lerp(u(.06), u(.084), b ** 1.4) - inset
            return V(r * math.sin(phi) * 1.05, Hs + u(.07) + b * hgt, r * math.cos(phi) * .95 - u(.01))
        return f
    M.add(grid(sc(0), 14, 3, rad), 'cloth_main', ('d', ['neck', 'chest'], 3, .02)); M.add(grid(sc(u(.003)), 14, 3, lambda c: V(-c.x, 0, -c.z)), 'lining', ('d', ['neck', 'chest'], 3, .02))


def cavalier_hat(R, M, y0, S, C):
    """Wide swept cavalier hat: round brim pinned up on the left with a silver brooch, drooping front tipped over the brow, tall crown, dramatic double plume."""
    yb = y0 + S(.108); rot = rotz(-.05) @ rotx(.07); piv = V(0, yb, 0); hd = ('rigid', 'head')
    def P(p): return xf(p, rot, piv)
    ro = lambda th: S(.168) - S(.012) * math.cos(2 * th)
    def surf(th, v, yoff=0.0):
        r = lerp(S(.062), ro(th), v); up = max(0.0, math.sin(th)) ** 3; droop = S(.014) * (1 - up) * v ** 2
        return V(r * math.sin(th), yb + S(.12) * up * v ** 1.5 - droop + yoff, r * math.cos(th))
    M.add(P(grid(lambda a, b: surf(2 * PI * a, b), 26, 3, V(0, 1, 0), wrap=True)), C['hat'], hd)
    M.add(P(grid(lambda a, b: surf(2 * PI * a, b, -S(.006)), 26, 3, V(0, -1, 0), wrap=True)), C['hat_under'], hd)
    M.add(P(grid(lambda a, b: surf(2 * PI * a, 1, -S(.006) * b), 26, 1, lambda c: V(c.x, 0, c.z), wrap=True)), 'metal', hd)   # silver edge piping
    M.add(P(loft([(0, yb - S(.004), 0, S(.066), S(.07)), (0, yb + S(.05), 0, S(.063), S(.067)), (0, yb + S(.085), 0, S(.057), S(.061)), (0, yb + S(.1), 0, S(.044), S(.048)), (0, yb + S(.106), 0, S(.008), S(.008))], 12, pw=2.2)), C['hat'], hd)
    M.add(P(loft([(0, yb + S(.002), 0, S(.0675), S(.0715)), (0, yb + S(.024), 0, S(.0665), S(.0705))], 12, pw=2.2)), C['hat_under'], hd)   # charcoal band
    bro = V(S(.068), yb + S(.03), S(.01)); M.add(P(ellipsoid(tuple(bro), (S(.006), S(.014), S(.014)), 8, 4)), 'metal', hd)
    def plume(p0, p1, p2, wmax, matn, n=14):
        p0, p1, p2 = Vector(p0), Vector(p1), Vector(p2)
        def f(a, b):
            t = b; Pt = p0 * (1 - t) ** 2 + p1 * 2 * t * (1 - t) + p2 * t * t; T = ((p1 - p0) * 2 * (1 - t) + (p2 - p1) * 2 * t).normalized()
            sd = T.cross(V(1, 0, 0)); sd = (sd if sd.length > 1e-4 else V(0, 0, 1)).normalized(); up = T.cross(sd).normalized()
            w = wmax * math.sin(PI * min(1, t ** .75 + .02)) * (1 - .25 * t) * (1 + .18 * math.sin(t * 46)); s = a * 2 - 1
            return Pt + sd * (w * s) + up * (w * .45 * s * s)   # cupped vane with a serrated (frond) edge
        M.add(P(grid(f, 4, n, V(1, 0, 0))), matn, hd)
    plume(bro, bro + V(S(.09), S(.2), -S(.02)), bro + V(-S(.03), S(.17), -S(.3)), S(.052), 'feather', 13)
    plume(bro + V(0, -S(.004), -S(.006)), bro + V(S(.08), S(.1), -S(.08)), bro + V(S(.02), S(.03), -S(.26)), S(.032), 'plume2', 9)


PAULK = 1.0   # queens wear smaller shoulder lames


def pauldrons(R, M, C):
    """Layered silver shoulder lames (overlapping like scales) over each sleeve head - no bare ball joints."""
    u = R.u; Hs = R.Hs
    for sd, S in ((-1, 'R'), (1, 'L')):
        c = V(sd * (R.sw - u(.004)), Hs - u(.006), 0); A = V(sd * .55, 1, 0).normalized(); E1 = V(sd * 1, -.55, 0).normalized(); E2 = V(0, 0, 1)
        wm = ('rigid', 'upper_arm_' + S)   # rigid plates pivot about the shoulder joint like real armour, so they never shear or spike
        for i, (t0, t1, r) in enumerate(((0, .62, .071), (.5, 1.0, .074), (.88, 1.32, .077))):
            def f(a, b, t0=t0, t1=t1, r=r):
                th = lerp(t0, t1, b); ph = lerp(-1.75, 1.75, a); return c + (A * math.cos(th) + E1 * (math.sin(th) * math.cos(ph)) + E2 * (math.sin(th) * math.sin(ph))) * u(r * PAULK)
            M.add(grid(f, 7, 2, lambda q, c=c: q - c), 'armor', wm)
            M.add(grid(lambda a, b, f=f: f(a, .88 + .12 * b) + (f(a, 1) - c).normalized() * u(.0015), 7, 1, lambda q, c=c: q - c), C['armor_edge'], wm)


def chest_detail(R, M, C):
    """Frilled white jabot cascading over a charcoal vest with a row of silver buttons (replaces the flat cravat block)."""
    u = R.u; Hs, Hh = R.Hs, R.Hh; wc = ('d', ['chest', 'spine'], 3, .03)
    for i, (y, w, ln) in enumerate(((Hs + u(.03), .026, .05), (Hs + u(.008), .03, .055), (Hs - u(.016), .033, .055))):
        z0 = u(.074 - .002 * i)
        def f(a, b, y=y, w=w, ln=ln, z0=z0):
            s = a * 2 - 1; ww = u(w) * (.55 + .45 * b); return V(s * ww, y - b * u(ln), z0 + u(.006) * b + u(.006) * math.sin(a * PI * 5) * b + u(.006) * (1 - s * s))
        M.add(grid(f, 10, 2, V(0, 0, 1)), 'shirt_two', wc)
    for k in range(4):
        y = Hs - u(.07) - k * u(.04); rx, rz = prof_at(TORSO, (y - Hh) / u(1)); M.add(ellipsoid((0, y, u(rz) + u(.004)), (u(.007), u(.007), u(.004)), 6, 3), 'metal', wc)


def wind_cape(R, M, C):
    """Wide, flaring, wind-swept cape: S-curve body, diagonal folds that deepen toward the hem, one corner lifted and blown out to the side."""
    u = R.u; Hs = R.Hs; names = []
    for tag, x in (('L', u(.13)), ('', 0), ('R', -u(.13))): names += R.chain('cape', 'chest', (x, Hs + u(.02), -u(.085)), 3, u(.24), tag)
    def mk(zoff):
        def f(a, b):
            hw = lerp(u(.12), u(.46), b ** .8); x = lerp(-hw, hw, a) + u(.11) * b ** 2; L = u(.76) + u(.06) * (1 - a)
            y = Hs + u(.03) - b * L + u(.09) * b ** 2.2 * a ** 2.5
            fold = (u(.018) + u(.036) * b) * math.sin(a * PI * 4.5 + b * 2.6 + .5) * min(1, b * 3)
            z = -(u(.085) + u(.15) * b ** 1.35) - u(.035) * math.sin(b * PI) - fold + zoff
            return V(x, y, z)
        return f
    w = ('d', names + ['chest'], 3, .035)
    # coarse cage + one Catmull-Clark level = clean rounded folds and a smooth, un-stepped hem
    M.add(subd(grid(mk(0), 10, 6, V(0, 0, -1)), 1), C.get('cape', 'cloth_main'), w); M.add(subd(grid(mk(u(.007)), 10, 6, V(0, 0, 1)), 1), 'lining', w)
    return names


def hair_cap(R, M, y0, S, C, front_cull=True):
    rings = [(0, y0 + S(t), S(z - .002), S(rx + .004), S(rz + .005)) for t, z, rx, rz in [(.07, 0, .055, .056), (.09, -.002, .058, .06), (.115, -.004, .052, .054), (.134, -.004, .032, .036), (.143, -.004, .004, .004)]]
    cull = (lambda c: c.z > S(.026) and c.y < y0 + S(.108)) if front_cull else None
    M.add(loft(rings, 14, caps=False), 'hair', ('rigid', 'head'), cull=cull)


def skirt(R, M, name_inner, spec, lenfn, mat_out, mat_in, flare, folds, opening, hem_mat=None, nu=26, vent=0.0, rscale=1.0, crease=0.0):
    """Wrap-around coat skirt hung from the hips on spring chains. spec = [(kind, tag, phi_centre, n_bones), ...]; phi measured from the front (+z), the front stays open."""
    u = R.u; Hh = R.Hh; rx0, rz0 = u(.098 * rscale), u(.075 * rscale); names = []
    for kind, tag, phic, n in spec:
        L = lenfn(phic); names += R.chain(kind, 'hips', (rx0 * math.sin(phic), Hh - u(.012), rz0 * math.cos(phic)), n, L / n, tag)
    def mk(inset, ylift):
        def f(a, b):
            phi = lerp(opening, 2 * PI - opening, a); L = lenfn(phi); v = b; r = 1 + flare * v ** 1.2 + folds * v * math.sin(phi * 7 + .6) * (.4 + .6 * v) - crease * v ** 1.15 * math.exp(-((phi - PI) / .17) ** 2); r -= inset   # crease: a soft inward V at the back centre (a folded vent, no gap)
            return V(rx0 * r * math.sin(phi), Hh - u(.012) - L * v + ylift, rz0 * r * math.cos(phi) * 1.05)
        return f
    wmode = ('d', names + ['hips'], 3, .03); rad = lambda c: V(c.x, 0, c.z)
    vc = (lambda c: c.z < 0 and abs(c.x) < u(vent) * clamp((Hh - u(.03) - c.y) / u(.3), 0, 1) ** .6) if vent else None   # back vent: a wedge opening toward the hem
    M.add(grid(mk(0, 0), nu, 6, rad), mat_out, wmode, cull=vc)
    M.add(grid(mk(.045 if rscale == 1.0 else .07, u(.004)), nu, 6, lambda c: V(-c.x, 0, -c.z)), mat_in, wmode, cull=vc)
    if hem_mat:
        hi_ = -.008 if rscale != 1.0 else 0
        M.add(grid(lambda a, b: mk(hi_, 0)(a, .93 + .07 * b), nu, 1, rad), hem_mat, wmode, cull=vc)
    return names


def tricorn(R, M, y0, S, C):
    yb = y0 + S(.104); rot = rotz(.05) @ rotx(.08); piv = V(0, yb, 0)   # front corner tipped down over the brow
    def P(p): return xf(p, rot, piv)
    ro = lambda th: S(.12) + S(.06) * (1 + math.cos(3 * th)) / 2; lift = lambda th: S(.085) * (1 - math.cos(3 * th)) / 2
    def top(v0, v1, nv, yoff=0):
        return lambda a, b: (lambda th, v: V(lerp(S(.06), ro(th), v) * math.sin(th), yb + lift(th) * v ** 1.8 + yoff, lerp(S(.06), ro(th), v) * math.cos(th)))(2 * PI * a, lerp(v0, v1, b))
    M.add(P(grid(top(0, .93, 2), 28, 2, V(0, 1, 0), wrap=True)), 'cloth_main', ('rigid', 'head')); M.add(P(grid(top(.93, 1, 1), 28, 1, V(0, 1, 0), wrap=True)), 'metal', ('rigid', 'head'))
    M.add(P(grid(top(0, 1, 3, -S(.005)), 28, 3, V(0, -1, 0), wrap=True)), 'cloth_under', ('rigid', 'head'))
    M.add(P(loft([(0, yb - S(.004), 0, S(.064), S(.068)), (0, yb + S(.034), 0, S(.058), S(.062)), (0, yb + S(.062), 0, S(.052), S(.056)), (0, yb + S(.068), 0, S(.05), S(.054))], 16, pw=2.3)), 'cloth_main', ('rigid', 'head'))
    M.add(P(loft([(0, yb + S(.002), 0, S(.0655), S(.0695)), (0, yb + S(.016), 0, S(.0655), S(.0695))], 16)), 'cloth_dark', ('rigid', 'head'))
    # feather plume curling up and back from the left-hand corner
    def fe(a, b):
        t = b; cx = S(.095) + S(.02) * t; cy = yb + S(.03) + S(.15) * math.sin(t * PI * .55); cz = S(.05) - S(.2) * t; w = S(.034) * math.sin(PI * min(1, t ** .8 + .02)) * (1 - .35 * t); d = V(.35, .9, 0).normalized(); return V(cx, cy, cz) + d * (w * (a * 2 - 1))
    M.add(P(grid(fe, 3, 8, V(1, 0, 0))), 'feather', ('rigid', 'head'), smooth=True)


def wide_hat(R, M, y0, S, C):
    yb = y0 + S(.098); rot = rotz(-.05) @ rotx(-.06); piv = V(0, yb, 0)
    def P(p): return xf(p, rot, piv)
    ro = lambda th: S(.15) - S(.012) * math.cos(2 * th); lift = lambda th: S(.05) * math.sin(th) ** 2 - S(.012) * math.cos(th) ** 2
    def top(v0, v1, yoff=0):
        return lambda a, b: (lambda th, v: V(lerp(S(.06), ro(th), v) * math.sin(th), yb + lift(th) * v ** 1.6 + yoff, lerp(S(.06), ro(th), v) * math.cos(th)))(2 * PI * a, lerp(v0, v1, b))
    M.add(P(grid(top(0, 1, 0), 36, 3, V(0, 1, 0), wrap=True)), 'cloth_dark', ('rigid', 'head')); M.add(P(grid(top(0, 1, -S(.005)), 36, 3, V(0, -1, 0), wrap=True)), 'cloth_dark', ('rigid', 'head'))
    M.add(P(loft([(0, yb - S(.004), 0, S(.064), S(.068)), (0, yb + S(.03), 0, S(.057), S(.061)), (0, yb + S(.062), 0, S(.05), S(.055)), (0, yb + S(.07), 0, S(.044), S(.05))], 16, pw=2.5)), 'cloth_dark', ('rigid', 'head'))
    M.add(P(loft([(0, yb + S(.002), 0, S(.0665), S(.0705)), (0, yb + S(.018), 0, S(.0665), S(.0705))], 16)), 'gold', ('rigid', 'head'))
    M.add(P(ellipsoid((0, yb + S(.01), S(.07)), (S(.012), S(.012), S(.005)), 8, 4)), 'metal', ('rigid', 'head'))


def mantle(R, M, C):
    u = R.u; Hs = R.Hs
    wm = ('d', ['chest', 'upper_arm_L', 'upper_arm_R', 'spine'], 3, .03)
    M.add(loft([(0, Hs + u(.062), 0, u(.054), u(.05)), (0, Hs + u(.05), 0, u(.09), u(.064)), (0, Hs + u(.034), 0, u(.13), u(.076)), (0, Hs + u(.02), 0, u(.17), u(.084)), (0, Hs + u(.004), 0, u(.212), u(.09)), (0, Hs - u(.02), 0, u(.243), u(.094)), (0, Hs - u(.044), 0, u(.254), u(.096))], 20, pw=2.2), 'cloth_main', wm)
    M.add(loft([(0, Hs - u(.044), 0, u(.2545), u(.0965)), (0, Hs - u(.058), 0, u(.255), u(.097))], 20, pw=2.2), 'lining', wm)
    for sd, S in ((-1, 'R'), (1, 'L')):
        M.add(ellipsoid((sd * (R.sw + u(.012)), Hs + u(.026), 0), (u(.058), u(.017), u(.056)), 10, 4, rot=rotz(-sd * .22)), 'metal', ('d', ['chest', 'upper_arm_' + S], 3, .03))
    M.add(loft([(0, Hs + u(.01), -u(.006), u(.058), u(.054)), (0, Hs + u(.05), -u(.008), u(.052), u(.048))], 14), 'cloth_main', ('rigid', 'neck'), cull=lambda c: c.z > u(.02) and abs(c.x) < u(.035))   # standing collar


def cape(R, M, C):
    u = R.u; Hs = R.Hs; names = []
    for tag, x in (('L', u(.1)), ('', 0), ('R', -u(.1))): names += R.chain('cape', 'chest', (x, Hs + u(.005), -u(.078)), 3, u(.22), tag)
    def mk(zoff, shrink):
        def f(a, b):
            hw = lerp(u(.11), u(.3), b ** .85) - shrink; x = lerp(-hw, hw, a); fold = u(.014) * min(1, b * 2) * math.sin(a * PI * 7 + .4) * (.5 + .5 * b)
            return V(x, Hs + u(.012) - b * u(.66), -(u(.082) + u(.07) * b ** 1.3) - fold + zoff)
        return f
    w = ('d', names + ['chest'], 3, .035)
    M.add(grid(mk(0, 0), 14, 12, V(0, 0, -1)), 'cloth_main', w); M.add(grid(mk(u(.006), u(.003)), 14, 12, V(0, 0, 1)), 'lining', w)
    return names


def long_hair(R, M, y0, S):
    names = R.chain('hair', 'head', (0, y0 + S(.1), -S(.05)), 3, S(.075))
    def f(a, b): return V(lerp(-1, 1, a) * S(.062 + .02 * b), y0 + S(.1) - b * S(.225), -(S(.052) + S(.02) * b) - u_(R, .01) * b)
    M.add(grid(f, 4, 8, V(0, 0, -1)), 'hair', ('d', names + ['head'], 3, .03), smooth=True)


u_ = lambda R, n: R.u(n)


def rapier(M, W, R):
    """Silver rapier-sabre; origin = grip centre, +Z = blade direction (Blender -Y)."""
    u = R.u; steel = 'steel'
    M.add(loft([(0, 0, -u(.08), u(.0115), u(.0115)), (0, 0, u(.02), u(.0125), u(.0125))], 8, ax='z'), 'leather_dark')
    M.add(ellipsoid((0, 0, -u(.092)), (u(.02), u(.02), u(.018)), 10, 5), 'metal')
    M.add(loft([(0, 0, u(.018), u(.014), u(.014)), (0, 0, u(.03), u(.048), u(.048)), (0, 0, u(.036), u(.052), u(.052))], 12, ax='z'), 'metal')
    M.add(box((0, 0, u(.04)), (u(.17), u(.009), u(.009))), 'metal')
    M.add(pipe([(0, u(.03), u(.04)), (0, u(.046), u(.0)), (0, u(.04), -u(.06)), (0, u(.016), -u(.09))], u(.0045), 6), 'metal')
    L = u(.62); rings = []
    for z, w, t in [(.045, .0095, .0035), (.3, .008, .003), (.6, .0058, .0026), (.9, .0036, .0018), (1.0, .0008, .0008)]:
        zz = u(.045) + (L - u(.045)) * (z - .045) / .955; cv = -u(.012) * ((zz - u(.045)) / L) ** 2; rings.append((0, cv, zz, u(w * 1.6), u(t * 1.6)))
    M.add(loft(rings, 6, ax='z', pw=1.6), steel)
    return {'grip': (0, u(.03), -u(.03)), 'tip': (0, rings[-1][1], L), 'base': (0, 0, u(.05)), 'muzzle': (0, rings[-1][1], L)}


def revolver(M, W, R):
    u = R.u; st = 'steel'
    M.add(loft([(0, u(.03), u(.04), u(.0125), u(.0125)), (0, u(.03), u(.1), u(.011), u(.011)), (0, u(.03), u(.17), u(.0095), u(.0095))], 8, ax='z'), st)
    M.add(box((0, u(.012), u(.115)), (u(.018), u(.016), u(.13))), st); M.add(box((0, u(.016), u(.002)), (u(.034), u(.058), u(.11))), st)
    M.add(loft([(0, u(.024), u(.036), u(.03), u(.03)), (0, u(.024), u(.062), u(.032), u(.032)), (0, u(.024), u(.092), u(.03), u(.03))], 10, ax='z'), st); M.add(loft([(0, u(.024), u(.064), u(.0335), u(.0335)), (0, u(.024), u(.07), u(.0335), u(.0335))], 10, ax='z'), 'gold')
    M.add(box((0, u(.056), -u(.042)), (u(.008), u(.022), u(.014)), rotx(.4)), st); M.add(box((0, u(.052), u(.17)), (u(.004), u(.008), u(.008))), st)
    M.add(box((0, -u(.05), -u(.052)), (u(.032), u(.1), u(.036)), rotx(.32)), 'wood')
    for sd in (-1, 1): M.add(loft([(sd * u(.0175), -u(.044), -u(.05), u(.012), u(.012)), (sd * u(.0195), -u(.044), -u(.05), u(.012), u(.012))], 10, ax='x'), 'gold')
    M.add(pipe([(0, -u(.004), u(.016)), (0, -u(.034), u(.026)), (0, -u(.048), u(.0)), (0, -u(.022), -u(.012))], u(.0032), 6), st)
    return {'grip': (0, -u(.02), -u(.052)), 'muzzle': (0, u(.03), u(.172)), 'tip': (0, u(.03), u(.172)), 'base': (0, u(.03), u(.04)), 'eject': (u(.02), u(.03), u(.03))}


def weapon_node(name, col, rig_obj, fn, R, matpool, loc):
    wb = MeshBuilder(name + '_mesh'); sock = fn(wb, None, R)
    w = bpy.data.objects.new(name, None); w.empty_display_type = 'ARROWS'; w.empty_display_size = .05; w.location = B(loc); col.objects.link(w); w.parent = rig_obj
    wb.finish(col, w)
    for k, p in sock.items(): empty(k, p, w, col, .02)
    return w, wb


# ------------------------------------------------------------------ the two kings
def build(team, export=True):
    col = clean('WG'); H = piece_height('king'); hs = (1 / HEADS['king']) / .142
    white = team == 'white'
    R = Rig(team + '_king', H, 1.0, 1.08); u = R.u   # the armature is created after the costume, once every cloth / hair chain bone exists
    if white:
        # high value separation: alabaster coat / silver trim against charcoal vest + trousers + near-black boots, deep crimson lining
        # reference: a silver-haired, red-eyed duelist in a black brocade coat with crimson lapels / cuffs and gold trim, white lace jabot, big dark cape, black trousers, brown boots
        mat('cloth_main', '#1c1b22', .8); mat('cloth_dark', '#141318', .8); mat('shirt', '#f4f2ee', .7); mat('shirt_two', '#f4f2ee', .7, two=True); mat('lining', '#8a0e22', .65); mat('leather', '#4a3322', .6); mat('leather_dark', '#3a281b', .7); mat('leather_in', '#3a281b', .7, two=True)
        mat('metal', '#c9a65a', .4, .25); mat('armor', '#c9a65a', .4, .25, two=True); mat('plume2', '#9e1027', .6, two=True); mat('steel', '#c3c8d2', .26, .85); mat('gold', '#c9a65a', .4, .25); mat('skin', '#e6d6c8', .68); mat('hair', '#dcdfe8', .85, two=True); mat('eye', '#1b1820', .5); mat('feather', '#f3f0e6', .6, two=True); mat('accent', '#b01e34', .6); mat('wood', '#5a3a22', .6)
        C = dict(pants='cloth_dark', boot='leather_dark', cuff='lining', sole='leather_dark', inner='cloth_dark', coat='cloth_main', coat_trim='gold', sleeve='cloth_main', cuff_trim='gold', glove='cloth_dark', boot_hi=True, open_hand=True, hat='cloth_main', hat_under='cloth_dark', armor_edge='cloth_dark', cape='zcape')
        mat('zcape', '#2b2a32', .7)   # a sweeping dark-grey cape, crimson lining, gold hem
    else:
        # gunmen: charcoal duster / near-black trousers against a crimson waistcoat + bandana, gunmetal trim, warm saddle leather and gold
        mat('cloth_main', '#42444f', .85); mat('cloth_dark', '#1b1c21', .85); mat('shirt', '#d2cbbb', .75); mat('vest', '#7a161c', .6); mat('lining', '#5e1a1e', .8); mat('leather', '#6b4529', .6); mat('leather_dark', '#1d1510', .7)
        mat('metal', '#9aa1ad', .3, .85); mat('steel', '#c3cad6', .26, .92); mat('gold', '#d4a03a', .35, .8); mat('skin', '#cfae8c', .68); mat('hair', '#241a14', .7, two=True); mat('eye', '#14110f', .5); mat('accent', '#c8262a', .6, two=True); mat('wood', '#6a4226', .6); mat('feather', '#f3f0e6', .6, two=True)
        mat('hat_felt', '#222228', .9); mat('hat_under', '#151519', .9)
        C = dict(pants='cloth_dark', boot='leather_dark', cuff='leather', sole='leather_dark', inner='vest', coat='cloth_main', coat_trim='metal', sleeve='cloth_main', cuff_trim='leather', glove='leather_dark', spur=True, buckle='gold', hat='hat_felt', hat_under='hat_under', hat_edge='leather')
    # anime face slots (shared): eye whites, coloured iris, pupil, bright catchlights, dark lashes, brows, mouth line
    mat('eye_white', '#f3efe8', .45); mat('iris', '#ff3a22' if white else '#b8782c', .35, e='#ff3a22' if white else '#b8782c', ei=1.8 if white else .25); mat('pupil', '#0b0a12', .4)
    mat('catch', '#ffffff', .2, e='#ffffff', ei=1.5); mat('lash', '#141018', .6); mat('brow', '#5a3f2a' if white else '#1e1712', .7); mat('mouth', '#6e3436', .6); mat('cloth_under', '#a4a8b3', .85); mat('drape', '#eeece6' if white else '#42444f', .75, two=True)
    M = MeshBuilder('body', R)
    legs(R, M, C)
    if white:
        torso(R, M, C, lambda t: lerp(.3, .92, clamp((t - .02) / .28, 0, 1)))   # wide V shows the charcoal vest
        sleeves(R, M, C, 1.0); shoulder_yoke(R, M, C); y0, S = head(R, M, hs, C)
        hair_volume(R, M, y0, S, 'long', length=.34); high_collar_drape(R, M, C); chest_detail(R, M, C); wind_cape(R, M, C)   # long silver mane, no hat / mask / pauldrons
        L = lambda phi: lerp(u(.24), u(.38), smoothstep((1 - math.cos(phi)) / 2) ** .8)   # tailcoat drapes well past the hips
        spec = [('tail', 'L', PI - .5, 3), ('tail', 'R', PI + .5, 3), ('skirt', 'L', PI * .5 + .1, 2), ('skirt', 'R', PI * 1.5 - .1, 2), ('fall', 'L', .62, 2), ('fall', 'R', 2 * PI - .62, 2)]
        skirt(R, M, None, spec, L, 'cloth_main', 'lining', .32, .08, .5, hem_mat='gold', nu=24, vent=.03, rscale=1.34)
    else:
        torso(R, M, C, lambda t: lerp(.34, .9, clamp((t - .0) / .3, 0, 1)), .1)   # open duster shows the crimson waistcoat
        sleeves(R, M, C, 1.18); shoulder_yoke(R, M, C); y0, S = head(R, M, hs, C, mouth=None); hair_volume(R, M, y0, S, 'short', length=.09); cattleman_hat(R, M, y0, S, C); bandana_mask(R, M, y0, S)
        duster_capelet(R, M, C); vest_detail(R, M, C); gun_belt(R, M, C)
        # bandolier across the chest: leather strap with gold cartridges
        def bnd(a, b):
            x = lerp(-u(.085), u(.1), b); y = lerp(R.Hs - u(.03), R.Hh + u(.045), b); rx, rz = prof_at(TORSO, (y - R.Hh) / u(1)); z = u(rz * 1.1) * math.sqrt(max(0, 1 - (x / u(rx * 1.1)) ** 2)) + u(.008); n = V(.55, .83, 0).normalized(); return V(x, y, z) + V(n.y, -n.x, 0) * (u(.016) * (a * 2 - 1))
        M.add(grid(bnd, 2, 8, lambda c: V(0, 0, 1)), 'leather', ('d', ['spine', 'chest'], 3, .03))
        for k in range(7):
            b = (k + .5) / 7; x = lerp(-u(.085), u(.1), b); y = lerp(R.Hs - u(.03), R.Hh + u(.045), b); rx, rz = prof_at(TORSO, (y - R.Hh) / u(1)); z = u(rz * 1.1) * math.sqrt(max(0, 1 - (x / u(rx * 1.1)) ** 2)) + u(.012)
            M.add(loft([(x, y - u(.012), z, u(.006), u(.006)), (x, y + u(.012), z, u(.006), u(.006))], 6), 'gold', ('d', ['spine', 'chest'], 3, .03))
        L = lambda phi: lerp(u(.27), u(.38), smoothstep((1 - math.cos(phi)) / 2))   # long duster to mid-calf
        spec = [('tail', 'L', PI - .45, 3), ('tail', 'R', PI + .45, 3), ('skirt', 'L', PI * .5 + .1, 3), ('skirt', 'R', PI * 1.5 - .1, 3), ('fall', 'L', .7, 3), ('fall', 'R', 2 * PI - .7, 3)]
        skirt(R, M, None, spec, L, 'cloth_main', 'lining', .22, .09, .55, hem_mat=C['coat_trim'], nu=24, vent=.03, rscale=1.2)
    rig = R.armature(col); ob = M.finish(col, rig, rig)
    import importlib, wg_weapons as WW; importlib.reload(WW); WW.weapon_mats(team)
    wr, _ = weapon_node('weapon_R', col, rig, WW.bastard_sword if white else WW.heavy_revolver, R, None, (-.55, .8, 0))
    if white:
        # rapier handle centred inside the closed right fist, blade along the hand's forward (+z); it follows hand_R in every pose
        import wg_pose; wg_pose.attach(wr, rig, 'hand_R', (-R.sw, R.Hs - R.AL1 - R.AL2 - u(.03), u(.03)))
    wl = None
    if not white:
        # twin revolvers: each handle sits in its closed fist, barrels along the hand's forward, so both guns follow hand_R / hand_L in every pose
        import wg_pose; wl, _ = weapon_node('weapon_L', col, rig, WW.heavy_revolver, R, None, (.55, .8, 0)); wrist = R.Hs - R.AL1 - R.AL2
        wg_pose.attach(wr, rig, 'hand_R', (-R.sw, wrist + u(.02), u(.052))); wg_pose.attach(wl, rig, 'hand_L', (R.sw, wrist + u(.02), u(.052)))
    globals()['LAST'] = (R, rig, wr, wl)
    info = {'team': team, 'H': H, 'tris': M.tris(), 'bones': len(R.order), 'mats': M.mats, 'weapon_tris': 0}
    rig['H'] = H; rig['piece'] = 'king'; rig['team'] = team
    for o in bpy.data.objects:
        if o.type == 'MESH' and o.name not in ('body', 'ink'): info['weapon_tris'] += sum(len(p.vertices) - 2 for p in o.data.polygons)
    import wg_toon; info.update(wg_toon.prepare(rig))   # smooth-by-angle normals, anime face normals, inverted-hull ink outline (all travel in the .glb)
    if export:
        out = os.path.join(ROOT, 'play', 'models', 'western', '%s_king.glb' % team); os.makedirs(os.path.dirname(out), exist_ok=True)
        for o in bpy.data.objects: o.select_set(False)
        for o in bpy.data.objects: o.select_set(True) if o.type in ('ARMATURE', 'MESH', 'EMPTY') else None
        bpy.context.view_layer.objects.active = rig
        bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_skins=True, export_animations=False, export_extras=True, export_cameras=False, export_lights=False, export_all_influences=False)
        info['glb'] = out; info['kb'] = round(os.path.getsize(out) / 1024, 1)
    return info
