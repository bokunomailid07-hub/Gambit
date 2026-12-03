"""Void Gambit - Batch 3b (Western Sunset): White Pawn (Hooded Elf Archer) and Black Pawn (Living Wooden Mobster Dummy, drum SMG).
Same skeleton / skinning contract and helper library as the other ten (wg_kings / wg_queens / wg_rooks / wg_bishops / wg_knights). Weapons are NOT baked in: the game hangs the
bow riser + arrow / the drum SMG from weapons.glb; build() only attaches temporary preview copies that are excluded from the export. Cloth and hair use the standard wind-sway
chain names (cape_, hair_, tail_, skirt_, fall_, scarf_) so the arena wind drives them with no extra wiring."""
import math
from wg_common import *
from wg_common import clamp
import wg_kings as K
import wg_queens as Q
import wg_rooks as RK
import wg_bishops as WB
import wg_knights as WK

ROOT = K.ROOT
smoothstep = K.smoothstep
PTORSO = [(-.03, .086, .064), (0, .094, .068), (.055, .07, .052), (.12, .082, .058), (.19, .104, .066), (.26, .114, .064), (.30, .09, .056), (.322, .046, .042)]


# ------------------------------------------------------------------ white pawn: hooded elf archer
def elf_ears(R, M, y0, S):
    """Long pointed elf ears sweeping out and back from under the hood."""
    hd = ('rigid', 'head')
    for sd in (-1, 1):
        base = V(sd * S(.0555), y0 + S(.066), -S(.006)); d = V(sd * .78, .5, -.38).normalized(); up = V(0, 0, 1); side = d.cross(up).normalized(); L = S(.052)
        def f(a, b, base=base, d=d, side=side, up=up, sd=sd):
            c = base + d * (L * b) + V(0, S(.006) * b * b, 0); w = S(.0105) * (1 - b) ** .75 + S(.0006); th = a * 2 * PI
            return c + side * (math.cos(th) * w * .45) + V(0, 0, 1) * (math.sin(th) * w * 1.1)
        M.add(grid(f, 8, 5, lambda q, base=base: q - base, wrap=True), 'skin', hd)


def archer_hood(R, M, y0, S, F):
    """A fitted cloth hood that hugs the skull, an oval face opening framed by a gold-piped rim, ripples in the cloth, and a pointed tail on a spring chain that the wind drives."""
    hd = ('rigid', 'head'); cy = y0 + S(.079); cz = -S(.022); rx, ry, rz = S(.067), S(.082), S(.084)
    ax, ayc, ayb = S(.05), y0 + S(.066), S(.069)   # the face opening (an oval on the front)
    def ripple(q):
        ang = math.atan2(q.x, q.z - cz); lo = clamp((y0 + S(.1) - q.y) / S(.1), 0, 1)
        k = 1 + .045 * math.sin(ang * 4.0 + 1.0) * lo * lo + .02 * math.sin(q.y / S(.012)) * lo
        return V(q.x * k, q.y, cz + (q.z - cz) * k)
    def cut(q): return (q.z > S(.012) and (q.x / ax) ** 2 + ((q.y - ayc) / ayb) ** 2 < 1) or q.y < y0 + S(.012)
    M.add(sculpt(ellipsoid((0, cy, cz), (rx, ry, rz), 26, 13), ripple), 'hood_g', hd, cull=cut)
    # rim piping around the opening
    pts = []
    for k in range(25):
        t = PI * (.5 + 2 * k / 24.0); x = ax * 1.0 * math.cos(t); y = ayc + ayb * math.sin(t); w = 1 - (x / rx) ** 2 - ((y - cy) / ry) ** 2
        if w > 0.02: pts.append(V(x, y, cz + rz * math.sqrt(w) * 1.045 + S(.002)))
    # (no free-floating rim: the cut edge of the cloth is the opening)
    Hs = R.Hs; u = R.u
    M.add(loft([(0, y0 + S(.022), -S(.02), S(.064), S(.076)), (0, (y0 + Hs) / 2 + S(.02), -S(.012), S(.054), S(.062)), (0, Hs + u(.046), -u(.004), u(.057), u(.054))], 16, pw=2.0, caps=False), 'hood_g', ('d', ['head', 'neck', 'chest'], 3, .03), cull=lambda q: q.z > u(.012))
    # the hood tail (point) on a short chain: wind-driven
    root = V(0, y0 + S(.1), -S(.092)); names = R.chain('tail', 'head', root, 3, S(.042), 'H')
    def f(a, b):
        s_ = lerp(-1, 1, a); w = S(.03) * ((1 - b) ** .8 + .03)
        return root + V(s_ * w, -b * S(.13) - S(.004), -S(.012) * math.sin(b * PI * .8) - S(.02) * b + S(.004) * math.sin(b * 7 + s_) * b - S(.004) * s_ * s_)
    M.add(grid(f, 3, 10, V(0, 0, -1)), 'hood_g', ('d', names + ['head'], 3, .03))
    return names


def mantle(R, M):
    """A layered shoulder mantle that drapes over both shoulders and rounds them off: an upper cowl layer, a shorter pale lining layer under a gold hem, open at the throat."""
    u = R.u; Hs = R.Hs; wm = ('d', ['chest', 'neck', 'upper_arm_L', 'upper_arm_R'], 3, .03)
    def drape(rings, mat_, hem=None, k=0.0, vopen=True, vk=.62):
        def ripple(q):
            ang = math.atan2(q.x, q.z); lo = clamp((Hs - u(.0) - q.y) / u(.07), 0, 1); f = 1 + k * math.sin(ang * 6.0) * lo * lo
            return V(q.x * f, q.y, q.z * f)
        cut = (lambda q: q.z > 0 and abs(q.x) < max(0.0, (Hs + u(.034) - q.y)) * vk) if vopen else None
        M.add(sculpt(loft(rings, 20, pw=2.0, caps=False), ripple), mat_, wm, cull=cut)
        if hem: M.add(loft(rings[-1:] + [(rings[-1][0], rings[-1][1] - u(.006), rings[-1][2], rings[-1][3] * 1.01, rings[-1][4] * 1.01)], 20, pw=2.0, caps=False), hem, wm)
    drape([(0, Hs + u(.03), -u(.004), u(.062), u(.056)), (0, Hs + u(.02), -u(.004), u(.092), u(.07)), (0, Hs + u(.006), -u(.004), u(.14), u(.084)), (0, Hs - u(.012), -u(.003), u(.186), u(.094)), (0, Hs - u(.04), -u(.003), u(.2), u(.098)), (0, Hs - u(.07), -u(.003), u(.2), u(.098))], 'lining_g', None, .04, vopen=True, vk=1.6)
    drape([(0, Hs + u(.044), -u(.004), u(.056), u(.052)), (0, Hs + u(.034), -u(.004), u(.086), u(.066)), (0, Hs + u(.021), -u(.004), u(.134), u(.08)), (0, Hs + u(.003), -u(.003), u(.186), u(.092)), (0, Hs - u(.026), -u(.003), u(.208), u(.101)), (0, Hs - u(.052), -u(.003), u(.208), u(.101))], 'cape_g', 'gold', .03)


def cloak(R, M):
    """Short green cloak hung from the mantle: it falls to the hips, spring bones (cape_*) let the wind lift the hem."""
    u = R.u; Hs = R.Hs; names = []
    for tag, x in (('L', u(.1)), ('', 0), ('R', -u(.1))): names += R.chain('cape', 'chest', (x, Hs - u(.02), -u(.09)), 3, u(.1), tag)
    def mk(zoff, shrink):
        def f(a, b):
            hw = lerp(u(.12), u(.215), b ** .8) - shrink; x = lerp(-hw, hw, a) + u(.015) * b ** 1.5; L = u(.3) + u(.07) * (1 - abs(2 * a - 1))
            fold = u(.02) * min(1, b * 2.5) * math.sin(a * PI * 5 + b * 1.6 + .3) * (.4 + .6 * b)
            return V(x, Hs - u(.04) - b * L, -(u(.09) + u(.05) * b ** 1.2) - fold + zoff - u(.016) * math.sin(b * PI))
        return f
    w = ('d', names + ['chest'], 3, .035)
    M.add(subd(grid(mk(0, 0), 10, 5, V(0, 0, -1)), 1), 'cape_g', w); M.add(subd(grid(mk(u(.006), u(.003)), 10, 5, V(0, 0, 1)), 1), 'lining_g', w)
    M.add(grid(lambda a, b: mk(0, 0)(a, .955 + .045 * b) - V(0, 0, u(.0012)), 18, 1, V(0, 0, -1)), 'gold', w)
    return names


def fringe(R, M, y0, S, F):
    """Layered silver-white bangs combed across the forehead and tucked into the hood opening, with two longer side locks."""
    hd = ('rigid', 'head')
    for i in range(9):
        x = (i - 4) * S(.0105); top = y0 + S(.106) - abs(x) * .2; ln = S(.026) + S(.01) * (i % 2) + S(.003) * (4 - abs(i - 4)); sw = -math.copysign(1, x or 1) * S(.004)
        pts = []
        for k in range(6):
            t = k / 5.0; xx = x + (sw * 2.2 * t if i != 4 else S(.002) * t); yy = top - ln * t
            try: pts.append(F.at(xx, yy, S(.004 + .003 * (1 - t))))
            except Exception: pts.append(V(xx, yy, S(.056)))
        M.add(pipe(pts, lambda t, i=i: S(.0092 * (1 - t) ** .8 + .0007), 5), 'hair', hd)
    for sd in ():
        pts = []
        for k in range(6):
            t = k / 5.0; xx = sd * (S(.048) - S(.006) * t); yy = y0 + S(.1) - S(.092) * t
            try: pts.append(F.at(xx, yy, S(.006 + .005 * (1 - t))))
            except Exception: pts.append(V(xx, yy, S(.04)))
        M.add(pipe(pts, lambda t: S(.0072 * (1 - t) ** .7 + .0008), 5), 'hair', hd)


def quiver(R, M):
    """Leather quiver riding OVER the cloak on a diagonal baldric, sitting well clear of the cloth: gold rim, five fletched arrows and a strap that crosses the chest to the belt."""
    u = R.u; Hs = R.Hs; qw = ('rigid', 'chest')
    a0 = V(u(.03), Hs - u(.21), -u(.19)); a1 = V(-u(.07), Hs - u(.0), -u(.15)); d = (a1 - a0).normalized()
    M.add(pipe([a0, a0 + d * u(.1), a1], lambda t: u(.03 - .004 * t), 10), 'leather', qw)
    M.add(pipe([a1 - d * u(.006), a1 + d * u(.006)], u(.0335), 10), 'gold', qw)
    M.add(pipe([a0 - d * u(.004), a0 + d * u(.006)], u(.0315), 10), 'gold', qw)
    for i, (dx, dz) in enumerate(((-.014, 0), (.01, .009), (.018, -.008), (-.004, .016), (.004, -.016))):
        p0 = a1 + V(u(dx), 0, u(dz)); p1 = p0 + d * u(.07 + .008 * (i % 3))
        M.add(pipe([p0 - d * u(.04), p1], u(.0024), 4), 'wood', qw)
        for k in (-1, 1):
            M.add(grid(lambda a, b, p1=p1, k=k: p1 - d * u(.022 * a) + V(u(.0075) * k * b, 0, u(.004) * k * b), 2, 2, V(1, 0, 0)), 'feather', qw)
    sp = [a1 + V(u(.0), u(.0), u(.026)), V(-u(.1), Hs + u(.04), -u(.055)), V(-u(.092), Hs + u(.026), u(.062)), V(-u(.03), Hs - u(.09), u(.074)), V(u(.04), Hs - u(.19), u(.074)), V(u(.075), R.Hh + u(.05), u(.07))]
    M.add(pipe(sp, u(.0085), 5), 'leather', qw)
    M.add(pipe([a0 + V(0, u(.012), u(.02)), V(u(.03), R.Hh + u(.05), -u(.09))], u(.0075), 5), 'leather', qw)   # short tie down to the belt


def bow_full(M, R, grip_y, x0, z0=0.0):
    """PREVIEW ONLY: a full-length recurve bow (wooden riser, 5-section curved limbs, string) held low at the side - riser at the grip, limbs running up toward the shoulder and down toward the knee."""
    u = R.u; sdr = 1; ell = u(.05); bd = [.13, .12, .1, .02, -.3]
    M.add(loft([(x0, grip_y + u(t), z0 + u(zz), u(rx), u(rz)) for t, zz, rx, rz in ((-.078, -.006, .009, .009), (-.056, -.002, .0105, .0125), (-.03, 0, .0135, .0175), (0, .003, .0158, .021), (.03, 0, .0135, .0175), (.056, -.002, .0105, .0125), (.078, -.006, .008, .009))], 12, pw=2.2), 'wood_b')
    M.add(loft([(x0, grip_y + u(t), z0 + u(.003), u(.0166), u(.0225)) for t in (-.034, -.012, .012, .02)], 12, pw=2.2), 'grip_wrap')
    tips = []
    for sd in (1, -1):
        th = 0.0; y = grip_y + sd * u(.055); z = z0; pts = [V(x0, y, z)]
        for i, b in enumerate(bd):
            th += b; y += sd * ell * math.cos(th); z -= ell * math.sin(th); pts.append(V(x0, y, z))
        M.add(pipe(pts, lambda t: u(.0175 * (1 - t) + .006), 6), 'wood_b'); tips.append(pts[-1])
    M.add(pipe([tips[0], V(x0, grip_y, z0 - u(.052)), tips[1]], u(.0024), 4), 'string')


def tunic_belt(R, M):
    """Wide leather belt with a gold buckle and a belt pouch."""
    u = R.u; Hh = R.Hh; hb = ('rigid', 'hips')
    M.add(loft([(0, Hh - u(.01), 0, u(.104), u(.082)), (0, Hh + u(.022), 0, u(.1), u(.08))], 18), 'leather', hb); M.add(box((0, Hh + u(.006), u(.084)), (u(.022), u(.026), u(.01))), 'gold', hb)
    M.add(box((u(.09), Hh - u(.03), u(.03)), (u(.024), u(.032), u(.022))), 'leather', ('d', ['hips', 'thigh_L'], 3, .02))


def leg_wraps(R, M):
    """Leather lacing wraps up each shin over the boot and a gold-rimmed cuff."""
    u = R.u
    for sd, S in ((-1, 'R'), (1, 'L')):
        x0 = sd * R.hw; bw = ('rigid', 'shin_' + S)
        for k in range(5):
            y = R.ank + u(.05 + .042 * k); r = .047 + .0016 * k
            M.add(loft([(x0, y - u(.007), 0, u(r + .003), u(r + .003)), (x0, y + u(.007), 0, u(r + .003), u(r + .003))], 12), 'leather_dark', bw)


# ------------------------------------------------------------------ black pawn: living wooden mobster dummy
def fedora(R, M, y0, S):
    """Snap-brim fedora: a pinched crown with a centre dent, a brim snapped down at the front and turned up at the back, a blue band with a small feather."""
    yb = y0 + S(.112); rot = rotx(.04) @ rotz(-.05); piv = V(0, yb, 0); hd = ('rigid', 'head')
    def P(p): return xf(p, rot, piv)
    ro = lambda th: S(.132) - S(.012) * math.cos(2 * th)
    def surf(th, v, yoff=0.0):
        r = lerp(S(.063), ro(th), v); dip = S(.026) * max(0.0, math.cos(th)) ** 2 * v ** 1.6; up = S(.018) * max(0.0, -math.cos(th)) ** 2 * v ** 2; side = S(.006) * abs(math.sin(th)) * v
        return V(r * math.sin(th), yb - dip + up + side + yoff, r * math.cos(th))
    M.add(P(grid(lambda a, b: surf(2 * PI * a, b), 26, 3, V(0, 1, 0), wrap=True)), 'hat_f', hd)
    M.add(P(grid(lambda a, b: surf(2 * PI * a, b, -S(.005)), 26, 3, V(0, -1, 0), wrap=True)), 'hat_f_d', hd)
    M.add(P(grid(lambda a, b: surf(2 * PI * a, 1, -S(.005) * b), 26, 1, lambda c: V(c.x, 0, c.z), wrap=True)), 'hat_f_d', hd)
    def dent(q):
        h = (q.y - yb) / S(1)
        if h > .05: k = (h - .05) / .06; q.y -= S(.016) * k * math.exp(-(q.x / S(.022)) ** 2); q.x *= 1 - .12 * k * (abs(q.z) / S(.06)) ** 2
        return q
    M.add(P(sculpt(loft([(0, yb - S(.004), 0, S(.067), S(.071)), (0, yb + S(.05), 0, S(.062), S(.067)), (0, yb + S(.085), 0, S(.057), S(.063)), (0, yb + S(.098), 0, S(.05), S(.057)), (0, yb + S(.103), 0, S(.008), S(.008))], 12, pw=2.2), dent)), 'hat_f', hd)
    M.add(P(loft([(0, yb + S(.002), 0, S(.0685), S(.0725)), (0, yb + S(.022), 0, S(.0675), S(.0715))], 12, pw=2.2)), 'band_b', hd)
    M.add(P(grid(lambda a, b: V(S(.055) + S(.004) * b, yb + S(.012) + S(.02) * a - S(.01) * b, S(.03) * (1 - a) - S(.02) * b - S(.005)), 2, 3, V(1, 0, 0))), 'feather', hd)


def wood_joints(R, M):
    """Visible ball joints of the wooden mannequin: shoulders, elbows, wrists-in-sleeve and knees."""
    u = R.u; Hs = R.Hs
    for sd, S in ((-1, 'R'), (1, 'L')):
        M.add(ellipsoid((sd * R.sw, Hs - R.AL1 + u(.002), -u(.004)), (u(.04), u(.04), u(.036)), 8, 4), 'wood_d', ('d', ['upper_arm_' + S, 'forearm_' + S], 3, .02))
        M.add(ellipsoid((sd * R.hw, R.Hh - R.L1 + u(.004), u(.01)), (u(.036), u(.036), u(.034)), 8, 4), 'wood_d', ('d', ['thigh_' + S, 'shin_' + S], 3, .02))


def suit_details(R, M):
    """Pinstripes down the jacket front, notched lapels, a blue tie and a pocket square."""
    u = R.u; Hs, Hh = R.Hs, R.Hh; wc = ('d', ['chest', 'spine'], 3, .03)
    def sz(x, y):
        rx, rz = K.prof_at(K.TORSO, (y - Hh) / u(1)); s = max(0.0, 1 - (x / u(rx)) ** 2); return u(rz) * math.sqrt(s)
    for x in (.02, .045, .07, -.02, -.045, -.07):
        pts = [V(u(x), Hs - u(.012) - u(.19) * k / 6, sz(u(x), Hs - u(.012) - u(.19) * k / 6) + u(.0145)) for k in range(7)]; M.add(pipe(pts, u(.0011), 3), 'pin', wc)
    for sd in (-1, 1):
        top = (sd * u(.024), Hs - u(.004)); bot = (sd * u(.003), Hs - u(.115)); out = (sd * u(.066), Hs - u(.034))
        def lap(a, b, top=top, bot=bot, out=out):
            x = lerp(lerp(top[0], out[0], a), bot[0], b); y = lerp(lerp(top[1], out[1], a), bot[1], b); return V(x, y, sz(x, y) + u(.016))
        M.add(grid(lap, 3, 3, V(0, 0, 1)), 'suit_l', wc)
    M.add(grid(lambda a, b: V(lerp(-1, 1, a) * u(.0085 + .007 * b), Hs - u(.012) - b * u(.115), sz(0, Hs - u(.012) - b * u(.115)) + u(.0175)), 2, 4, V(0, 0, 1)), 'tie', wc)
    M.add(box((u(.056), Hs - u(.07), sz(u(.056), Hs - u(.07)) + u(.018)), (u(.012), u(.006), u(.003))), 'shirt', wc)


def cigar(R, M, y0, S, F):
    """A fat cigar clamped in the corner of the grin with a glowing ember."""
    hd = ('rigid', 'head'); p0 = F.at(S(.011), y0 + S(.028), S(.002)); d = V(.26, -.1, 1).normalized()
    M.add(pipe([p0, p0 + d * S(.03), p0 + d * S(.068)], S(.0062), 6), 'cigar', hd); M.add(ellipsoid(tuple(p0 + d * S(.071)), (S(.0066), S(.0066), S(.004)), 8, 3), 'ember', hd)


def p_mats(white):
    WB.b_mats(white)
    from wg_common import mat
    mat('feather', '#f3f0e4', .7, two=True)
    if white:
        # reference: forest-green hooded elf - deep green hood + cloak (silver leaf trim), green tunic, brown leather belt / bracers / boots, silver greaves, cyan-fletched arrows
        mat('hood_g', '#24402a', .8, two=True); mat('cape_g', '#2a4a30', .75, two=True); mat('lining_g', '#1c2f21', .8, two=True); mat('tunic', '#3b7a33', .75); mat('pants_p', '#5a3b24', .8)
        mat('boot_p', '#5a3a22', .75); mat('leather', '#6a4328', .7); mat('leather_dark', '#3b2a1c', .75); mat('gold', '#c7ccd4', .3, .22); mat('metal', '#c7ccd4', .3, .22); mat('armor', '#b9bfc9', .35, .22, two=True)
        mat('accent', '#35e0c8', .6, two=True); mat('glove_p', '#5a3a22', .75); mat('wood', '#7a5a38', .7); mat('sole', '#2a1f16', .8); mat('skin', '#efd8be', .66); mat('hair', '#4a3526', .7, two=True)
        mat('iris', '#3fd0c0', .3, e='#3fd0c0', ei=.5); mat('brow', '#3a2a1e', .7); mat('feather', '#3fe6ff', .4, e='#3fe6ff', ei=1.3, two=True)
    else:
        mat('skin', '#c08a4c', .6); mat('wood_d', '#8a5a2a', .65); mat('wood', '#7a4f26', .65); mat('suit', '#2a2b31', .85); mat('suit_l', '#34353d', .8); mat('lining', '#16226a', .8, two=True)
        mat('pin', '#6d86ff', .6); mat('shirt', '#ecece6', .7); mat('tie', '#2f5bff', .55, two=True); mat('hat_f', '#1c1c22', .9, two=True); mat('hat_f_d', '#101014', .9, two=True); mat('band_b', '#2f5bff', .7)
        mat('shoe', '#0f0e10', .35, .1); mat('spat', '#d8d4c8', .7); mat('cigar', '#6a4a2a', .8); mat('ember', '#ff6a2a', .3, e='#ff6a2a', ei=2.2); mat('hair', '#2a1c10', .7, two=True)
        mat('iris', '#4a5a8a', .35); mat('brow', '#2a1c10', .7); mat('sole', '#0a0a0c', .5)


def build(team, export=True, preview_weapon=True):
    import importlib, wg_pose
    col = clean('WG'); H = piece_height('pawn'); hs = (1 / HEADS['pawn']) / .142 * 1.1; white = team == 'white'
    R = Rig(team + '_pawn', H, .94 if white else 1.06, .88 if white else .96); u = R.u; p_mats(white); saved = list(K.TORSO); K.TORSO[:] = PTORSO
    try:
        M = MeshBuilder('body', R)
        if white:   # Hooded Elf Archer
            K.LEGK = .94; K.CUFFK = .86; K.PAULK = .6; K.ARMK = .92
            C = dict(pants='pants_p', boot='boot_p', cuff='leather', sole='sole', inner='tunic', coat='tunic', coat_trim='gold', sleeve='tunic', cuff_trim='leather', glove='glove_p', gauntlet=False, armor_edge='gold', buckle='gold')
            K.legs(R, M, C); RK.greaves(R, M, 'armor', 'metal'); K.torso(R, M, C, lambda t: lerp(.4, .85, clamp(t / .3, 0, 1)), .08); K.sleeves(R, M, C, .9); K.ARMK = 1.0; K.shoulder_yoke(R, M, C, 'tunic')
            y0, S = K.head(R, M, hs, C); F = K.LAST_FACE
            elf_ears(R, M, y0, S); fringe(R, M, y0, S, F); archer_hood(R, M, y0, S, F)
            Q.bracers(R, M, C); tunic_belt(R, M); mantle(R, M); cloak(R, M); quiver(R, M)
            L = lambda phi: lerp(u(.1), u(.19), smoothstep((1 - math.cos(phi)) / 2))
            spec = [('tail', 'L', PI - .5, 2), ('tail', 'R', PI + .5, 2), ('skirt', 'L', PI * .5 + .1, 2), ('skirt', 'R', PI * 1.5 - .1, 2), ('fall', 'L', .62, 2), ('fall', 'R', 2 * PI - .62, 2)]
            K.skirt(R, M, None, spec, L, 'tunic', 'lining_g', .3, .16, .5, hem_mat='gold', nu=18, vent=0.0, rscale=1.2, crease=.1)
        else:       # Living Wooden Mobster Dummy
            K.LEGK = 1.0; K.PAULK = .5
            C = dict(pants='suit', boot='shoe', cuff='spat', sole='sole', inner='shirt', coat='suit', coat_trim='suit_l', sleeve='suit', cuff_trim='shirt', glove='wood', gauntlet=False, armor_edge='suit_l', buckle='gold')
            K.legs(R, M, C); K.torso(R, M, C, lambda t: lerp(.34, .8, clamp(t / .3, 0, 1)), .08); K.sleeves(R, M, C, 1.05); K.shoulder_yoke(R, M, C)
            y0, S = K.head(R, M, hs, C); F = K.LAST_FACE
            K.hair_volume(R, M, y0, S, 'crop'); fedora(R, M, y0, S); cigar(R, M, y0, S, F)
            suit_details(R, M); wood_joints(R, M)
            L = lambda phi: lerp(u(.16), u(.26), smoothstep((1 - math.cos(phi)) / 2))
            spec = [('tail', 'L', PI - .45, 2), ('tail', 'R', PI + .45, 2), ('skirt', 'L', PI * .5 + .1, 2), ('skirt', 'R', PI * 1.5 - .1, 2)]
            K.skirt(R, M, None, spec, L, 'suit', 'lining', .26, .1, .62, hem_mat='suit_l', nu=16, vent=0.0, rscale=1.2, crease=.08)
        rig = R.armature(col); ob = M.finish(col, rig, rig)
    finally:
        K.TORSO[:] = saved; K.LEGK = 1.0; K.CUFFK = 1.0; K.PAULK = 1.0; K.ARMK = 1.0
    info = {'team': team, 'H': H, 'tris': M.tris(), 'bones': len(R.order), 'preview': None}
    rig['H'] = H; rig['piece'] = 'pawn'; rig['team'] = team; globals()['LAST'] = (R, rig)
    if preview_weapon:
        import wg_weapon_lib as WL; importlib.reload(WL); WL.lib_mats(); wrist = R.Hs - R.AL1 - R.AL2 - u(.03)
        def prev(name, fn, bone, x):
            e = bpy.data.objects.new(name, None); col.objects.link(e); wb = MeshBuilder(name + '_mesh'); fn(wb, lambda k: MeshBuilder('x'), R); wb.finish(col, e)
            wg_pose.attach(e, rig, bone, (x, wrist, 0)); e['preview'] = 1
            for o in e.children: o['preview'] = 1
        if white:
            e = bpy.data.objects.new('preview_weapon_L', None); col.objects.link(e); wb = MeshBuilder('bow_full'); bow_full(wb, R, 0.0, 0.0); wb.finish(col, e)
            wg_pose.attach(e, rig, 'hand_L', (R.sw, wrist + u(.0), 0)); e['preview'] = 1
            for o in e.children: o['preview'] = 1
        else: prev('preview_weapon_R', WL.tommy, 'hand_R', -R.sw)
        info['preview'] = True
    import wg_toon; info.update(wg_toon.prepare(rig))   # smooth-by-angle normals, anime face normals, inverted-hull ink outline (all travel in the .glb)
    if export:
        out = os.path.join(ROOT, 'play', 'models', 'western', '%s_pawn.glb' % team); os.makedirs(os.path.dirname(out), exist_ok=True)
        for o in bpy.data.objects: o.select_set(False)
        for o in bpy.data.objects:
            if o.type in ('ARMATURE', 'MESH', 'EMPTY') and not o.get('preview') and not (o.parent and o.parent.get('preview')): o.select_set(True)
        bpy.context.view_layer.objects.active = rig
        bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_skins=True, export_animations=False, export_extras=True, export_cameras=False, export_lights=False, export_all_influences=False)
        info['glb'] = out; info['kb'] = round(os.path.getsize(out) / 1024, 1)
    return info
