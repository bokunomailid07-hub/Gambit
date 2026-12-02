"""Void Gambit - Batch 1: White Queen (Masked Cape Vigilante) and Black Queen (Cold-Precision Marksman). Same skeleton / skinning contract and the same helper
library as the two kings (wg_kings.py); the queens get their own head (mask / monocle), hair, headwear, cloak and costume. Weapons are NOT baked in: the game
hangs them from weapons.glb (saber + parrying dagger / marksman rifle); build() only attaches a temporary preview copy that is excluded from the export."""
import math
from wg_common import *
import wg_kings as K
hair_lock = K.hair_lock

ROOT = K.ROOT
smoothstep = K.smoothstep
QTORSO = [(-.03, .1, .068), (0, .108, .07), (.055, .046, .043), (.12, .055, .047), (.19, .079, .058), (.26, .088, .055), (.30, .07, .047), (.322, .038, .036)]   # slimmer waist and shoulders than the kings


# ------------------------------------------------------------------ white queen pieces
def domino_mask(R, M, y0, S, F):
    """Crimson-black domino mask that hugs the skin (ray-cast), with almond eye holes, a bridge notch, swept wing corners, a side strap and two ribbon tails."""
    u = R.u; hd = ('rigid', 'head')
    def f(a, b):
        x = lerp(-1, 1, a) * S(.0525); ax = abs(x)
        bot = y0 + S(.043) + S(.006) * (1 - math.exp(-(ax / S(.02)) ** 2)) + S(.014) * max(0.0, (ax - S(.036)) / S(.0165)) ** 1.5; top = y0 + S(.09) + S(.008) * (ax / S(.054)) ** 2
        y = lerp(bot, top, b); nb = S(.0095) * clamp((y0 + S(.077) - y) / S(.027), 0, 1) ** 1.3 * math.exp(-(x / S(.011)) ** 2)   # lifted over the nose bridge
        return F.at(x, y, u(.0028) + nb)
    hole = lambda c: any(((c.x - sd * S(.0225)) / S(.0185)) ** 2 + ((c.y - (y0 + S(.0668))) / S(.0085)) ** 2 < 1 for sd in (-1, 1))
    M.add(grid(f, 48, 12, V(0, 0, 1)), 'mask', hd, cull=hole)
    M.add(grid(lambda a, b: f(a, .94 + .06 * b), 48, 1, V(0, 0, 1)), 'metal', hd, cull=hole)   # silver top piping
    for sd in (-1, 1):   # silver almond rim hugging each eye hole
        ex, ey = sd * S(.0225), y0 + S(.0668)
        M.add(grid(lambda a, b, ex=ex, ey=ey: F.at(ex + (S(.0185) + S(.0032) * b) * math.cos(2 * PI * a), ey + (S(.0085) + S(.0028) * b) * math.sin(2 * PI * a), u(.0034)), 20, 1, V(0, 0, 1), wrap=True), 'metal', hd)
    M.add(loft([(0, y0 + S(.0715) + S(dy), -S(.002), S(.0585), S(.0595)) for dy in (-.0085, .0085)], 20, caps=False), 'mask', hd, cull=lambda c: c.z > S(.015))
    root = V(0, y0 + S(.072), -S(.062)); names = R.chain('mask', 'head', root, 2, S(.055)); wm = ('d', names + ['head'], 3, .02)
    M.add(ellipsoid(tuple(root + V(0, 0, -S(.004))), (S(.014), S(.011), S(.01)), 8, 4), 'mask', hd)
    for dx in (-1, 1):
        M.add(grid(lambda a, b, dx=dx: root + V(dx * S(.008) + lerp(-1, 1, a) * S(.011 * (1 - .4 * b)), -b * S(.11), -S(.01) - S(.012) * b + dx * S(.004)), 2, 4, V(0, 0, -1)), 'mask', wm)


def queen_hair(R, M, y0, S, tail_len=.3, hair='hair', sweep=1.0):
    """Layered anime hair: an asymmetric swept fringe, framing locks, a nape layer, a crown and a high ponytail with a ribbon on a spring chain."""
    c = V(0, y0 + S(.082), -S(.004)); hd = ('rigid', 'head')
    def sph(yaw, el, r=1.0):
        a, e = math.radians(yaw), math.radians(el); return c + V(math.sin(a) * math.cos(e) * S(.058), math.sin(e) * S(.062), math.cos(a) * math.cos(e) * S(.06)) * r
    for yaw, tip_el, sw, w in ((-40, -4, 14, .012), (-22, -10, 15, .013), (-6, -20, 14, .013), (10, -26, 12, .012), (26, -12, 14, .012), (44, -2, 10, .011)):
        hair_lock(M, sph(yaw, 36, .98), sph(yaw + sw * sweep * .4, 16, 1.2), sph(yaw + sw * sweep, tip_el, 1.1), S(w), S(.0042), c, hd, hair)
    for sd in (-1, 1):
        for yaw, el, tw in ((58, -62, 20), (74, -54, 14), (90, -46, 8)):
            hair_lock(M, sph(sd * yaw, 28, .98), sph(sd * (yaw - 6), -14, 1.15), sph(sd * (yaw - tw), el, 1.06), S(.012), S(.0045), c, hd, hair)
    for yaw in (130, 180, 230): hair_lock(M, sph(yaw, 12, .97), sph(yaw, -20, 1.1), sph(yaw, -46, 1.14), S(.02), S(.005), c, hd, hair)
    for yaw in (108, 144, 180, 216, 252): hair_lock(M, sph(yaw, 38, .98), sph(yaw, 8, 1.1), sph(yaw + (10 if yaw < 180 else -10), -22, 1.16), S(.021), S(.005), c, hd, hair)
    root = sph(180, 26, .96); names = R.chain('hair', 'head', root, 3, S(.075)); wt = ('d', names + ['head'], 3, .02)
    for dx, ln in ((-S(.013), .8), (0, 1.0), (S(.013), .78)):
        hair_lock(M, root + V(dx, 0, 0), root + V(dx * 1.4, -S(.1), -S(.06)), root + V(dx * 2.2 + S(.015), -S(tail_len) * ln, -S(.04)), S(.014), S(.0065), root + V(0, 0, S(.06)), wt, hair, n=5)
    M.add(ellipsoid(tuple(root + V(0, 0, -S(.006))), (S(.017), S(.012), S(.011)), 8, 4), 'accent', hd)


def flow_hair(R, M, y0, S, hair='hair', length=.34):
    """Long layered hair that streams in the wind: a back mass of tapered locks on three four-bone spring chains plus face-framing strands."""
    c = V(0, y0 + S(.082), -S(.004)); hd = ('rigid', 'head')
    def sph(yaw, el, r=1.0):
        a, e = math.radians(yaw), math.radians(el); return c + V(math.sin(a) * math.cos(e) * S(.058), math.sin(e) * S(.062), math.cos(a) * math.cos(e) * S(.06)) * r
    for yaw, tip_el, sw, w in ((-42, -4, 14, .012), (-24, -12, 15, .013), (-8, -22, 14, .013), (8, -28, 12, .012), (24, -14, 14, .012), (42, -4, 10, .011)):
        hair_lock(M, sph(yaw, 36, .98), sph(yaw + sw * .4, 16, 1.2), sph(yaw + sw, tip_el, 1.1), S(w), S(.0042), c, hd, hair)
    for sd in (-1, 1):
        for yaw, ln in ((60, .2), (76, .17)):
            hair_lock(M, sph(sd * yaw, 30, .98), sph(sd * (yaw - 4), -20, 1.15), sph(sd * (yaw - 10), -64, 1.12) + V(0, -S(ln * .4), 0), S(.012), S(.0045), c, hd, hair)
    for yaw in (108, 144, 180, 216, 252): hair_lock(M, sph(yaw, 40, .98), sph(yaw, 10, 1.1), sph(yaw, -20, 1.16), S(.021), S(.005), c, hd, hair)
    for tag, dx in (('L', S(.04)), ('', 0), ('R', -S(.04))):
        root = sph(180, 6, .97) + V(dx, 0, 0); names = R.chain('hair', 'head', root, 4, S(length / 4), tag); wt = ('d', names + ['head'], 3, .02)
        for k in range(7):   # tapered, overlapping locks of different length and depth: a layered mane with pointed tips
            off = (k - 3) * S(.0135) + dx * .3; ln = length * (.72 + .28 * ((k * 5) % 7) / 6); wl = S(.013 + .004 * (k % 2)); zl = -S(.02) - S(.012) * (k % 3)
            def lock(a, b, off=off, ln=ln, wl=wl, zl=zl, dx=dx, k=k, root=root):
                w = wl * (1 - b) ** .8 + S(.0008); sway = S(.018) * math.sin(b * 5 + k * 1.3) * b
                return root + V(off + dx * .5 * b + sway + lerp(-1, 1, a) * w, -S(ln) * b, zl - S(.05) * math.sin(b * PI * .8) - S(.01) * b)
            M.add(grid(lock, 2, 7, V(0, 0, -1)), hair, wt)


def vigil_hat(R, M, y0, S, C):
    """Pale wide-brim vigilante hat: brim dipped over the brow and kicked up on the left, pinched crown, crimson band with a silver pin, a short swept feather."""
    yb = y0 + S(.1); rot = rotz(.07) @ rotx(.1); piv = V(0, yb, 0); hd = ('rigid', 'head')
    P = lambda p: xf(p, rot, piv)
    ro = lambda th: S(.158) - S(.012) * math.cos(2 * th)
    def surf(th, v, yoff=0.0):
        r = lerp(S(.06), ro(th), v); up = max(0.0, math.sin(th)) ** 3 * .75; dip = S(.016) * max(0.0, math.cos(th)) ** 2 * v ** 2
        return V(r * math.sin(th), yb + S(.07) * up * v ** 1.6 - dip + S(.012) * v ** 3 * (1 - up) + yoff, r * math.cos(th))
    M.add(P(grid(lambda a, b: surf(2 * PI * a, b), 30, 3, V(0, 1, 0), wrap=True)), C['hat'], hd)
    M.add(P(grid(lambda a, b: surf(2 * PI * a, b, -S(.006)), 30, 3, V(0, -1, 0), wrap=True)), C['hat_under'], hd)
    M.add(P(grid(lambda a, b: surf(2 * PI * a, 1, -S(.006) * b), 30, 1, lambda c: V(c.x, 0, c.z), wrap=True)), 'metal', hd)
    def crease(q):
        h = (q.y - yb) / S(1)
        if h > .05: k = (h - .05) / .05; q.y -= S(.014) * k * math.exp(-(q.x / S(.022)) ** 2); q.y -= S(.01) * k * max(0.0, q.z / S(.06)) ** 2
        return q
    M.add(P(sculpt(loft([(0, yb - S(.004), 0, S(.066), S(.07)), (0, yb + S(.045), 0, S(.062), S(.066)), (0, yb + S(.082), 0, S(.056), S(.06)), (0, yb + S(.102), 0, S(.042), S(.047)), (0, yb + S(.108), 0, S(.006), S(.006))], 12, pw=2.3), crease)), C['hat'], hd)
    M.add(P(loft([(0, yb + S(.002), 0, S(.0675), S(.0715)), (0, yb + S(.022), 0, S(.0665), S(.0705))], 12, pw=2.3)), 'accent', hd)
    M.add(P(ellipsoid((S(.062), yb + S(.012), S(.034)), (S(.007), S(.011), S(.011)), 8, 4)), 'metal', hd)
    def plume(p0, p1, p2, wmax):
        p0, p1, p2 = Vector(p0), Vector(p1), Vector(p2)
        def f(a, b):
            Pt = p0 * (1 - b) ** 2 + p1 * 2 * b * (1 - b) + p2 * b * b; T = ((p1 - p0) * 2 * (1 - b) + (p2 - p1) * 2 * b).normalized()
            sd = T.cross(V(1, 0, 0)); sd = (sd if sd.length > 1e-4 else V(0, 0, 1)).normalized(); up = T.cross(sd).normalized()
            w = wmax * math.sin(PI * min(1, b ** .7 + .03)) * (1 - .2 * b); s_ = a * 2 - 1
            return Pt + sd * (w * s_) + up * (w * .4 * s_ * s_)
        return f
    bro = V(S(.064), yb + S(.016), S(.01))
    M.add(P(grid(plume(bro, bro + V(S(.07), S(.16), -S(.05)), bro + V(S(.0), S(.12), -S(.27)), S(.05)), 4, 12, V(1, 0, 0))), 'feather', hd)
    M.add(P(grid(plume(bro, bro + V(S(.05), S(.09), -S(.04)), bro + V(S(.0), S(.02), -S(.2)), S(.03)), 4, 9, V(1, 0, 0))), 'accent', hd)


def vigil_cape(R, M, C):
    """Long crimson back-cape lined in alabaster: fitted to the shoulders, flaring toward a diagonal hem with deep folds, on a nine-bone spring chain."""
    u = R.u; Hs = R.Hs; names = []
    for tag, x in (('L', u(.11)), ('', 0), ('R', -u(.11))): names += R.chain('cape', 'chest', (x, Hs + u(.01), -u(.08)), 3, u(.24), tag)
    def mk(zoff, shrink):
        def f(a, b):
            hw = lerp(u(.115), u(.36), b ** .8) - shrink; x = lerp(-hw, hw, a) + u(.05) * b ** 2; L = u(.72) + u(.07) * a
            fold = u(.016) * min(1, b * 2.5) * math.sin(a * PI * 5 + b * 2.2 + .4) * (.5 + .7 * b)
            return V(x, Hs + u(.014) - b * L, -(u(.085) + u(.12) * b ** 1.3) - fold + zoff - u(.02) * math.sin(b * PI))
        return f
    w = ('d', names + ['chest'], 3, .035)
    M.add(subd(grid(mk(0, 0), 10, 6, V(0, 0, -1)), 1), 'cape_out', w); M.add(subd(grid(mk(u(.006), u(.003)), 10, 6, V(0, 0, 1)), 1), 'lining', w)
    return names


def baldric_and_scabbard(R, M, C):
    """Diagonal leather baldric from the right shoulder to the left hip carrying an empty scabbard (the saber is drawn), two buckles and chest lacing."""
    u = R.u; Hs, Hh = R.Hs, R.Hh; cw = ('d', ['spine', 'chest'], 3, .03)
    def bld(a, b):
        x = lerp(-u(.09), u(.1), b); y = lerp(Hs - u(.02), Hh + u(.04), b); rx, rz = K.prof_at(K.TORSO, (y - Hh) / u(1)); z = u(rz * 1.1) * math.sqrt(max(0, 1 - (x / u(rx * 1.1)) ** 2)) + u(.009); n = V(.55, .83, 0).normalized()
        return V(x, y, z) + V(n.y, -n.x, 0) * (u(.0125) * (a * 2 - 1))
    M.add(grid(bld, 2, 8, V(0, 0, 1)), 'leather', cw); M.add(box((u(.1), Hh + u(.036), u(.078)), (u(.022), u(.02), u(.01))), 'metal', cw)
    ps = [V(u(.1), Hh + u(.03), u(.07)), V(u(.112), Hh - u(.005), u(.05)), V(u(.12), Hh - u(.03), u(.012))]; M.add(pipe(ps, u(.006), 5), 'leather', ('rigid', 'hips'))
    sc = [(u(.118), Hh - u(.03), u(.0)), (u(.124), Hh - u(.1), -u(.03)), (u(.13), Hh - u(.2), -u(.07)), (u(.134), Hh - u(.29), -u(.1))]
    M.add(pipe(sc, lambda t: u(.017 - .005 * t), 8), 'leather_dark', ('rigid', 'hips')); M.add(loft([(sc[0][0], sc[0][1] + u(.006), sc[0][2] + u(.004), u(.021), u(.021)), (sc[0][0], sc[0][1] - u(.01), sc[0][2] - u(.01), u(.02), u(.02))], 8), 'metal', ('rigid', 'hips'))   # throat + chape
    for k in range(3):
        y = Hs - u(.062) - k * u(.034); rx, rz = K.prof_at(K.TORSO, (y - Hh) / u(1)); M.add(loft([(-u(.02), y, u(rz) + u(.004), u(.003), u(.003)), (u(.02), y - u(.012), u(rz) + u(.004), u(.003), u(.003))], 5, ax='x'), 'metal', cw)


def bust(R, M, C):
    """A subtle feminine bust under the open coat (waistcoat colour) so the silhouette reads as female from every angle."""
    u = R.u; y = R.Hh + u(.205); rz = K.prof_at(K.TORSO, .205)[1]
    for sd in (-1, 1):
        M.add(ellipsoid((sd * u(.034), y, u(rz) + u(.003)), (u(.03), u(.028), u(.026)), 10, 5), C['inner'], ('d', ['chest', 'spine'], 3, .03))


def left_pauldron(R, M, C):
    """Layered silver shoulder lames on the left shoulder only (asymmetric), over the sleeve head."""
    u = R.u; Hs = R.Hs; sd = 1; c = V(sd * (R.sw - u(.004)), Hs - u(.006), 0); A = V(sd * .55, 1, 0).normalized(); E1 = V(sd * 1, -.55, 0).normalized(); E2 = V(0, 0, 1); wm = ('rigid', 'upper_arm_L')
    for t0, t1, r in ((0, .62, .071), (.5, 1.0, .074), (.88, 1.32, .077)):
        def f(a, b, t0=t0, t1=t1, r=r): th = lerp(t0, t1, b); ph = lerp(-1.75, 1.75, a); return c + (A * math.cos(th) + E1 * (math.sin(th) * math.cos(ph)) + E2 * (math.sin(th) * math.sin(ph))) * u(r)
        M.add(grid(f, 7, 2, lambda q, c=c: q - c), 'metal', wm); M.add(grid(lambda a, b, f=f: f(a, .88 + .12 * b) + (f(a, 1) - c).normalized() * u(.0015), 7, 1, lambda q, c=c: q - c), 'accent', wm)


def bracers(R, M, C):
    u = R.u; wr = R.Hs - R.AL1 - R.AL2
    for sd, S in ((-1, 'R'), (1, 'L')):
        x0 = sd * R.sw; fw = ('rigid', 'forearm_' + S)
        M.add(loft([(x0, wr + u(.075), 0, u(.0375), u(.0375)), (x0, wr + u(.028), 0, u(.0405), u(.0405))], 12), 'metal', fw); M.add(loft([(x0, wr + u(.058), 0, u(.0395), u(.0395)), (x0, wr + u(.064), 0, u(.0395), u(.0395))], 12), 'accent', fw)


# ------------------------------------------------------------------ black queen pieces
def monocle(R, M, y0, S, F):
    """Right-eye ranging monocle: a steel rim with a cyan emissive lens, a temple arm to the ear and a small side dial."""
    u = R.u; hd = ('rigid', 'head'); sd = -1; cx = sd * S(.0215); cy = y0 + S(.0665); z = F.at(cx, cy, 0).z + u(.009)
    M.add(loft([(cx, cy, z, S(.019), S(.019)), (cx, cy, z + u(.005), S(.019), S(.019))], 18, ax='z'), 'steel', hd, cull=lambda c: ((c.x - cx) ** 2 + (c.y - cy) ** 2) < (S(.0155)) ** 2)
    M.add(loft([(cx, cy, z + u(.001), S(.0155), S(.0155)), (cx, cy, z + u(.002), S(.0155), S(.0155))], 18, ax='z'), 'lens', hd)
    M.add(pipe([V(cx + sd * S(.024), cy, z - u(.002)), V(sd * S(.052), cy + S(.004), F.at(sd * S(.052), cy).z + u(.004)), V(sd * S(.058), cy + S(.002), -S(.012))], u(.0022), 5), 'steel', hd)
    M.add(loft([(cx + sd * S(.024), cy - S(.006), z, u(.007), u(.007)), (cx + sd * S(.031), cy - S(.006), z - u(.003), u(.007), u(.007))], 8, ax='x'), 'steel', hd)


def marksman_hair(R, M, y0, S):
    """Sharp short layers with a long side-swept fringe over the left eye, an undercut nape and one electric-cyan streak lock."""
    c = V(0, y0 + S(.082), -S(.004)); hd = ('rigid', 'head')
    def sph(yaw, el, r=1.0):
        a, e = math.radians(yaw), math.radians(el); return c + V(math.sin(a) * math.cos(e) * S(.058), math.sin(e) * S(.062), math.cos(a) * math.cos(e) * S(.06)) * r
    for yaw, tip_el, sw, w, m in ((-34, 4, 8, .012, 'hair'), (-16, -2, 20, .013, 'hair'), (2, -14, 30, .015, 'hair'), (16, -30, 22, .015, 'hair_hi'), (30, -38, 14, .014, 'hair'), (46, -26, 8, .012, 'hair')):
        hair_lock(M, sph(yaw, 38, .98), sph(yaw + sw * .5, 22, 1.2), sph(yaw + sw, tip_el, 1.12), S(w), S(.0042), c, hd, m)
    for sd in (-1, 1):
        for yaw, el, tw in ((60, -30, 6), (78, -26, 3), (96, -22, 0)): hair_lock(M, sph(sd * yaw, 30, .98), sph(sd * (yaw - 2), -4, 1.1), sph(sd * (yaw - tw), el, 1.06), S(.012), S(.0045), c, hd)
    for yaw in (120, 150, 180, 210, 240): hair_lock(M, sph(yaw, 36, .98), sph(yaw, 6, 1.1), sph(yaw + (6 if yaw < 180 else -6), -26, 1.12), S(.02), S(.005), c, hd)
    for yaw in (-70, 70, 0): hair_lock(M, sph(yaw, 60, .97), sph(yaw * .7, 70, 1.12), sph(yaw * .4, 52, 1.2), S(.018), S(.005), c, hd)
    for tag, yaw0 in (('L', 150), ('R', 210), ('', 180)):   # loose nape + temple wisps that stream in the wind
        root = sph(yaw0, 8, .97); names = R.chain('hair', 'head', root, 3, S(.06), tag); wt = ('d', names + ['head'], 3, .02)
        for dx, ln in ((-S(.012), .8), (S(.012), 1.0)):
            hair_lock(M, root + V(dx, 0, 0), root + V(dx * 1.3, -S(.08), -S(.04)), root + V(dx * 2 + S(.015), -S(.2) * ln, -S(.04)), S(.015), S(.006), root + V(0, 0, S(.06)), wt, 'hair', n=5)
    M.add(ellipsoid(tuple(c + V(0, S(.002), -S(.002))), (S(.0625), S(.066), S(.0645)), 16, 8), 'hair', hd, cull=lambda q: q.y < c.y + S(.012) or (q.z > S(.03) and q.y < c.y + S(.04)))   # scalp cap so the crown never shows skin


def sniper_cloak(R, M, C):
    """Draped half-cape over the left shoulder: it wraps the shoulder and upper back as a rounded capelet (no straight board edge), longest at the back, soft radial folds,
    cyan-piped scalloped hem, hanging on a six-bone spring chain, with a steel clasp."""
    u = R.u; Hs = R.Hs; names = []
    for tag, x in (('L', u(.2)), ('', u(.11)), ('R', u(.02))): names += R.chain('cape', 'chest', (x, Hs + u(.012), -u(.05)), 2, u(.2), tag)
    def mk(zoff, shrink):
        def f(a, b):
            phi = lerp(.15, PI + .75, a); back = (1 - math.cos(phi)) / 2; edge = .38 + .62 * math.sin(PI * clamp(a, 0, 1)) ** .6   # rounded, shorter at both ends
            k = 1 + .075 * b * math.sin(phi * 7 + .5) + .03 * b * math.sin(phi * 13)
            rx = lerp(u(.075), u(.245), b ** .85) * k; rz = lerp(u(.066), u(.135), b ** .85) * k
            hem = u(.05) * b * max(0.0, math.sin(phi * 9)) ** 2                                              # scalloped hem
            y = Hs + u(.052) - u(.4) * b ** 1.1 * (.5 + .5 * back) * edge - hem - u(.02) * b * math.cos(phi * 5 + 1)
            return V(u(.07) + rx * math.sin(phi) + zoff * .0, y, rz * math.cos(phi) - u(.012) - zoff)
        return f
    w = ('d', names + ['chest', 'neck'], 3, .035)
    M.add(subd(grid(mk(0, 0), 14, 5, lambda c: V(c.x - u(.07), 0, c.z)), 1), 'cloth_main', w)
    M.add(subd(grid(mk(u(.006), 0), 14, 5, lambda c: V(-(c.x - u(.07)), 0, -c.z)), 1), 'lining', w)
    M.add(grid(lambda a, b: mk(0, 0)(a, .95 + .05 * b), 14, 1, lambda c: V(c.x - u(.07), 0, c.z)), 'accent', w)
    M.add(ellipsoid((u(.13), Hs + u(.012), u(.085)), (u(.014), u(.014), u(.006)), 8, 4), 'steel', ('rigid', 'chest'))
    return names


def ammo_bandolier(R, M, C):
    u = R.u; Hs, Hh = R.Hs, R.Hh; cw = ('d', ['spine', 'chest'], 3, .03)
    def bnd(a, b):
        x = lerp(-u(.085), u(.1), b); y = lerp(Hs - u(.03), Hh + u(.045), b); rx, rz = K.prof_at(K.TORSO, (y - Hh) / u(1)); z = u(rz * 1.1) * math.sqrt(max(0, 1 - (x / u(rx * 1.1)) ** 2)) + u(.008); n = V(.55, .83, 0).normalized(); return V(x, y, z) + V(n.y, -n.x, 0) * (u(.016) * (a * 2 - 1))
    M.add(grid(bnd, 2, 8, V(0, 0, 1)), 'leather', cw)
    for k in range(8):
        b = (k + .5) / 8; x = lerp(-u(.085), u(.1), b); y = lerp(Hs - u(.03), Hh + u(.045), b); rx, rz = K.prof_at(K.TORSO, (y - Hh) / u(1)); z = u(rz * 1.1) * math.sqrt(max(0, 1 - (x / u(rx * 1.1)) ** 2)) + u(.012)
        M.add(loft([(x, y - u(.012), z, u(.0062), u(.0062)), (x, y + u(.006), z, u(.0062), u(.0062)), (x, y + u(.014), z, u(.004), u(.004))], 6), 'brass', cw); M.add(loft([(x, y + u(.012), z, u(.0042), u(.0042)), (x, y + u(.0175), z, u(.003), u(.003))], 6), 'accent', cw)


def utility_belt(R, M, C):
    """Wide belt with a steel buckle, two cartridge pouches, a rear dump pouch, and a thigh holster with a drop strap and a sidearm grip."""
    u = R.u; Hh = R.Hh; hb = ('rigid', 'hips')
    M.add(loft([(0, Hh - u(.008), 0, u(.103), u(.082)), (0, Hh + u(.02), 0, u(.1), u(.08))], 16), 'leather_dark', hb); M.add(box((0, Hh + u(.006), u(.083)), (u(.034), u(.026), u(.012))), 'steel', hb)
    for x, z in ((-u(.045), u(.074)), (u(.045), u(.074))): M.add(box((x, Hh - u(.008), z), (u(.036), u(.04), u(.026))), 'leather', hb); M.add(box((x, Hh + u(.008), z + u(.01)), (u(.038), u(.012), u(.008))), 'steel', hb)
    M.add(box((0, Hh - u(.01), -u(.088)), (u(.07), u(.046), u(.03))), 'leather', hb)
    x = -u(.112); tw = ('d', ['hips', 'thigh_R'], 3, .02)
    M.add(loft([(x, Hh - u(.01), u(.008), u(.024), u(.032)), (x, Hh - u(.08), u(.012), u(.022), u(.03)), (x, Hh - u(.14), u(.022), u(.012), u(.018))], 8, pw=2.6), 'leather_dark', tw)
    M.add(pipe([V(x, Hh - u(.04), u(.03)), V(x, Hh - u(.07), u(.04)), V(x, Hh - u(.07), u(.06))], u(.004), 5), 'steel', tw); M.add(box((x - u(.002), Hh + u(.008), -u(.012)), (u(.024), u(.06), u(.03)), rotx(-.3)), 'polymer', tw)
    M.add(loft([(x, Hh - u(.06), u(.012), u(.0255), u(.0325)), (x, Hh - u(.052), u(.012), u(.0255), u(.0325))], 8), 'steel', tw)


def scarf(R, M, C, rich=True, k=1.0):
    """Chunky neck wrap in the accent colour: a thick two-roll cowl with a knot at the throat, and two long wide tails (folded ribbons, one shorter) that stream on spring chains."""
    u = R.u; Hs = R.Hs; hd = ('d', ['neck', 'chest'], 3, .02)
    for y, r, h in ((Hs + u(.022), .043 * k, .018 * k), (Hs + u(.043 + .012 * (k - 1)), .039 * k, .016 * k)):
        M.add(subd(loft([(0, y - u(h), -u(.004), u(r * .9), u(r * .86)), (0, y - u(h * .2), -u(.004), u(r), u(r * .95)), (0, y + u(h), -u(.004), u(r * .93), u(r * .88))], 14), 1 if rich else 0), 'scarf', hd)
    root = V(u(.04), Hs + u(.026), u(.058)); names = R.chain('scarf', 'chest', root, 4, u(.1)); wm = ('d', names + ['chest'], 3, .03)
    M.add(ellipsoid((u(.04), Hs + u(.026), u(.058)), (u(.02), u(.018), u(.014)), 8, 4), 'scarf', ('d', names[:1] + ['chest'], 3, .03))   # knot
    for dx, ln, wd in ((-1, .42, .026), (1, .3, .022)):
        def f(a, b, dx=dx, ln=ln, wd=wd):
            s = lerp(-1, 1, a); fold = math.sin(b * PI * 2.2 + a * 3.0 + dx) * u(.007) * (.3 + b)
            return root + V(dx * u(.016) * (1 + b * .4) + s * u(wd) * (1 - .22 * b) , -b * u(ln), u(.008) + u(.014) * b + dx * u(.006) * b + fold - u(.006) * s * s)
        M.add(subd(grid(f, 4, 8, V(0, 0, 1)), 1 if rich else 0), 'scarf', wm)
    return names


def knee_guards(R, M, C):
    u = R.u
    for sd, S in ((-1, 'R'), (1, 'L')):
        x0 = sd * R.hw; M.add(ellipsoid((x0, R.Hh - R.L1 + u(.004), u(.04)), (u(.036), u(.038), u(.026)), 10, 5), 'steel', ('d', ['thigh_' + S, 'shin_' + S], 3, .02))
        M.add(loft([(x0, R.Hh - R.L1 - u(.04), 0, u(.0545), u(.053)), (x0, R.Hh - R.L1 - u(.06), 0, u(.0535), u(.052))], 12), 'accent', ('rigid', 'shin_' + S))


# ------------------------------------------------------------------ materials + build
def q_mats(white):
    from wg_common import mat
    for k, v in dict(eye_white=('#f3efe8', .45), pupil=('#0b0a12', .4), lash=('#141018', .6), mouth=('#6e3436', .6), cloth_under=('#a4a8b3', .85)).items(): mat(k, *v)
    mat('catch', '#ffffff', .2, e='#ffffff', ei=1.5); mat('leather_in', '#17151a', .7, two=True); mat('shirt', '#f1efe9', .7)
    if white:
        mat('cloth_main', '#eeece6', .7); mat('cloth_dark', '#23252b', .8); mat('vest', '#cfae62', .55); mat('lining', '#7c1d36', .65, two=True); mat('shirt_two', '#f6f3ea', .7, two=True); mat('cape_out', '#f1ede2', .7, two=True); mat('leather', '#3b2a24', .6); mat('leather_dark', '#17151a', .7)
        mat('metal', '#e2e6ee', .25, .85); mat('gold', '#d4b25e', .4, .25); mat('skin', '#e3c9b0', .66); mat('hair', '#1c1620', .62, two=True); mat('accent', '#8c1f3e', .55, two=True); mat('mask', '#3a1030', .4); mat('feather', '#f3f0e6', .6, two=True)
        mat('hat_pale', '#f2eee4', .75); mat('pants_ivory', '#ebe6da', .75); mat('armor', '#e2e6ee', .25, .85, two=True); mat('boot_tan', '#85766a', .6); mat('glove_white', '#efe9dc', .7); mat('hat_under', '#7c1d36', .8); mat('drape', '#eeece6', .75, two=True); mat('iris', '#8a5ad0', .35, e='#8a5ad0', ei=.2); mat('brow', '#2a1f30', .7)
    else:
        mat('cloth_main', '#26272d', .82); mat('cloth_dark', '#17181c', .85); mat('vest', '#1c1d22', .7); mat('lining', '#1a1c22', .7, two=True); mat('leather', '#4a3326', .6); mat('leather_dark', '#1a1411', .7); mat('polymer', '#2c2f2c', .7)
        mat('metal', '#8d95a2', .3, .85); mat('steel', '#c3cad6', .26, .92); mat('brass', '#d2a23c', .3, .85); mat('skin', '#dcc0a4', .66); mat('hair', '#2a1f1c', .62, two=True); mat('hair_hi', '#2a1f1c', .62, two=True)
        mat('accent', '#aab3c2', .42, .2, two=True); mat('scarf', '#4f9fd0', .8, two=True); mat('lens', '#0b3a52', .05, .6, e='#4fd0ff', ei=1.2); mat('drape', '#33353d', .75, two=True); mat('iris', '#35a6c8', .35, e='#35a6c8', ei=.25); mat('brow', '#1c1818', .7)


def build(team, export=True, preview_weapon=True):
    import importlib, wg_pose
    col = clean('WG'); H = piece_height('queen'); hs = (1 / HEADS['queen']) / .142 * 1.1; white = team == 'white'
    R = Rig(team + '_queen', H, 1.12, .62); u = R.u; q_mats(white); saved = list(K.TORSO); K.TORSO[:] = QTORSO; K.BUST = .014; K.NECKK = .8; K.CAPK = .66; K.LEGK = .82; K.HIPK = 1.1; K.PAULK = .8; K.CUFFK = .74
    try:
        M = MeshBuilder('body', R)
        if white:
            C = dict(pants='pants_ivory', boot='boot_tan', cuff='metal', sole='leather_dark', inner='vest', coat='cloth_main', coat_trim='gold', sleeve='cloth_main', cuff_trim='gold', glove='glove_white', gauntlet=True, armor_edge='gold', hat='hat_pale', hat_under='hat_under', boot_hi=True)
            K.legs(R, M, C); K.torso(R, M, C, lambda t: lerp(.34, .9, clamp((t - .0) / .3, 0, 1)), .12); K.ARMK = .72; K.sleeves(R, M, C, 1.15); K.ARMK = 1.0; K.shoulder_yoke(R, M, C)
            y0, S = K.head(R, M, hs, C); F = K.LAST_FACE; domino_mask(R, M, y0, S, F); K.hair_volume(R, M, y0, S, 'long', length=.22); vigil_hat(R, M, y0, S, C)
            K.duster_capelet(R, M, C); K.chest_detail(R, M, C); vigil_cape(R, M, C); baldric_and_scabbard(R, M, C); K.pauldrons(R, M, C); bracers(R, M, C)
            L = lambda phi: lerp(u(.24), u(.36), smoothstep((1 - math.cos(phi)) / 2) ** .8)
            spec = [('tail', 'L', PI - .5, 3), ('tail', 'R', PI + .5, 3), ('skirt', 'L', PI * .5 + .1, 2), ('skirt', 'R', PI * 1.5 - .1, 2), ('fall', 'L', .62, 2), ('fall', 'R', 2 * PI - .62, 2)]
            K.skirt(R, M, None, spec, L, 'cloth_main', 'lining', .3, .08, .5, hem_mat='gold', nu=18, vent=.03, rscale=1.28)
        else:
            C = dict(pants='cloth_dark', boot='leather_dark', cuff='steel', sole='leather_dark', inner='vest', coat='cloth_main', coat_trim='accent', sleeve='cloth_main', cuff_trim='accent', glove='leather_dark', gauntlet=True, buckle='steel', hat='cloth_main', hat_under='cloth_dark')
            K.legs(R, M, C); K.torso(R, M, C, lambda t: lerp(.14, .6, clamp((t - .0) / .3, 0, 1)), .1); K.ARMK = .72; K.sleeves(R, M, C, 1.05); K.ARMK = 1.0; K.shoulder_yoke(R, M, C)
            y0, S = K.head(R, M, hs, C, mouth=None); F = K.LAST_FACE; K.hair_volume(R, M, y0, S, 'bob', length=.13)
            mx = lambda s: lerp(-S(.0105), S(.0105), s); M.add(grid(lambda a, b: F.at(mx(a), y0 + S(.029) + b * S(.0012), u(.0009)), 8, 1, V(0, 0, 1)), 'mouth', ('rigid', 'head'))
            utility_belt(R, M, C); scarf(R, M, C, k=1.4); knee_guards(R, M, C); bracers(R, M, C)
            L = lambda phi: lerp(u(.27), u(.38), smoothstep((1 - math.cos(phi)) / 2))
            spec = [('tail', 'L', PI - .45, 3), ('tail', 'R', PI + .45, 3), ('skirt', 'L', PI * .5 + .1, 2), ('skirt', 'R', PI * 1.5 - .1, 2), ('fall', 'L', .7, 2), ('fall', 'R', 2 * PI - .7, 2)]
            K.skirt(R, M, None, spec, L, 'cloth_main', 'lining', .22, .08, .5, hem_mat='accent', nu=20, vent=.03, rscale=1.28)
        rig = R.armature(col); ob = M.finish(col, rig, rig)
    finally:
        K.TORSO[:] = saved; K.BUST = 0.0; K.NECKK = 1.0; K.CAPK = 1.0; K.LEGK = 1.0; K.HIPK = 1.0; K.PAULK = 1.0; K.CUFFK = 1.0
    info = {'team': team, 'H': H, 'tris': M.tris(), 'bones': len(R.order), 'mats': M.mats, 'preview': None}
    rig['H'] = H; rig['piece'] = 'queen'; rig['team'] = team; globals()['LAST'] = (R, rig)
    if preview_weapon:
        import wg_weapon_lib as WL; importlib.reload(WL); WL.lib_mats(); wr = bpy.data.objects.new('preview_weapon_R', None); col.objects.link(wr); wb = MeshBuilder('preview_weapon_R_mesh'); fn = WL.saber if white else WL.sniper; fn(wb, lambda k: MeshBuilder('x'), R); wb.finish(col, wr)
        wg_pose.attach(wr, rig, 'hand_R', (-R.sw, R.Hs - R.AL1 - R.AL2 - u(.03), 0)); wr['preview'] = 1
        for o in wr.children: o['preview'] = 1
        if white:
            wl = bpy.data.objects.new('preview_weapon_L', None); col.objects.link(wl); wb2 = MeshBuilder('preview_weapon_L_mesh'); WL.parry_dagger(wb2, lambda k: MeshBuilder('x'), R); wb2.finish(col, wl)
            wg_pose.attach(wl, rig, 'hand_L', (R.sw, R.Hs - R.AL1 - R.AL2 - u(.03), 0)); wl['preview'] = 1
            for o in wl.children: o['preview'] = 1
        info['preview'] = True
    import wg_toon; info.update(wg_toon.prepare(rig))   # smooth-by-angle normals, anime face normals, inverted-hull ink outline (all travel in the .glb)
    if export:
        out = os.path.join(ROOT, 'play', 'models', 'western', '%s_queen.glb' % team); os.makedirs(os.path.dirname(out), exist_ok=True)
        for o in bpy.data.objects: o.select_set(False)
        for o in bpy.data.objects:
            if o.type in ('ARMATURE', 'MESH', 'EMPTY') and not o.get('preview') and not (o.parent and o.parent.get('preview')): o.select_set(True)
        bpy.context.view_layer.objects.active = rig
        bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_skins=True, export_animations=False, export_extras=True, export_cameras=False, export_lights=False, export_all_influences=False)
        info['glb'] = out; info['kb'] = round(os.path.getsize(out) / 1024, 1)
    return info
