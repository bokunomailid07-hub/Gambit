"""Void Gambit - Batch 3 (Western Sunset): White Knight (Silver-Hood Stealth Shinobi) and Black Knight (Weathered Desert Outlaw, bazooka launcher).
Same skeleton / skinning contract and helper library as the kings, queens, rooks and bishops. Weapons are NOT baked in (the game hangs the shinobi blades / launcher from
weapons.glb); build() only attaches temporary preview copies that are excluded from the export. Cloth and hair use the standard wind-sway chain names (scarf_, hair_, sash_,
tail_, skirt_, fall_, bandana_) so the arena wind drives them with no extra wiring."""
import math
from wg_common import *
import wg_kings as K
import wg_queens as Q
import wg_rooks as RK
import wg_bishops as WB

ROOT = K.ROOT
smoothstep = K.smoothstep
NTORSO = [(-.03, .084, .062), (0, .092, .066), (.055, .066, .05), (.12, .078, .056), (.19, .1, .064), (.26, .11, .062), (.30, .088, .054), (.322, .046, .042)]    # lean shinobi
DTORSO = [(-.03, .09, .066), (0, .098, .07), (.055, .078, .056), (.12, .092, .062), (.19, .114, .07), (.26, .124, .068), (.30, .098, .058), (.322, .05, .044)]      # wiry outlaw
FACE_HW = [(0, .007), (.012, .022), (.028, .035), (.045, .046), (.062, .052), (.086, .055)]   # half-width of the head loft by height (head units), for the mask ray-cast


def _hw(t):
    for (t0, w0), (t1, w1) in zip(FACE_HW, FACE_HW[1:]):
        if t <= t1: return lerp(w0, w1, clamp((t - t0) / (t1 - t0), 0, 1))
    return FACE_HW[-1][1]


def sharp_brows(R, M, y0, S, F):
    """Heavy, angled anime brows laid over the eyes: the inner end sits low and the outer end sweeps up, which narrows the eyes into a hard, focused stare."""
    hd = ('rigid', 'head')
    for sd in (-1, 1):
        bx = lambda s: sd * lerp(S(.0065), S(.044), s); by = lambda s: y0 + S(.0752) + S(.0125) * s ** .9
        M.add(grid(lambda a, b: F.at(bx(a), by(a) + b * (S(.0052) * (1 - a) ** .5 + S(.0012)), S(.0032)), 8, 1, V(0, 0, 1)), 'brow', hd)


# ------------------------------------------------------------------ white knight: silver-hood stealth shinobi
def shinobi_hood(R, M, y0, S, F, C):
    """Pointed white shinobi hood with a V-shaped silver brow-plate, a contoured woven mask moulded over the nose bridge and jaw, a thick layered blue cowl scarf and two tapered blue tails knotted at the back of the neck."""
    hd = ('rigid', 'head'); c = V(0, y0 + S(.082), -S(.004)); u = R.u; Hs = R.Hs
    M.add(ellipsoid(tuple(c + V(0, S(.004), -S(.005))), (S(.0695), S(.0775), S(.074)), 18, 9), 'cloth_hood', hd,
          cull=lambda q: (q.z > S(.02) and abs(q.x) < S(.052) and q.y < y0 + S(.108)) or q.y < y0 + S(.012))
    # pointed peak sweeping up and back from the crown
    M.add(loft([(0, y0 + S(.12), -S(.012), S(.06), S(.062)), (0, y0 + S(.145), -S(.03), S(.047), S(.05)), (0, y0 + S(.168), -S(.054), S(.03), S(.033)), (0, y0 + S(.186), -S(.082), S(.012), S(.013)), (0, y0 + S(.192), -S(.098), S(.0015), S(.0015))], 14, pw=1.9), 'cloth_hood', hd)
    # V-shaped silver brow-plate: low at the nose bridge, sweeping up and out over the brows
    def vplate(a, b):
        x = lerp(-S(.049), S(.049), a); yb = y0 + S(.0885) + S(.017) * abs(x / S(.049)) ** 1.15; return F.at(x, yb + b * S(.0225), S(.0042) + S(.002) * b)
    M.add(grid(vplate, 14, 2, V(0, 0, 1)), 'armor', hd)
    M.add(grid(lambda a, b: vplate(a, 1) + V(0, S(.0012) * b, S(.0008)), 14, 1, V(0, 0, 1)), 'metal', hd)
    M.add(grid(lambda a, b: vplate(a, 0) - V(0, S(.0013) * b, 0), 14, 1, V(0, 0, 1)), 'metal', hd)
    M.add(pipe([vplate(.5, .3), vplate(.5, 1.0)], S(.0034), 4), 'metal', hd); M.add(ellipsoid(tuple(vplate(.5, .5) + V(0, 0, S(.003))), (S(.006), S(.007), S(.003)), 8, 4), 'metal', hd)
    for sd in (-1, 1):
        pts = [vplate(.5 + sd * (.1 + .27 * i / 6) * .98, .3 + .5 * math.sin(i * 1.15)) + V(0, 0, S(.0012)) for i in range(7)]; M.add(pipe(pts, S(.0016), 3), 'metal', hd)   # scroll engraving
    # woven mask moulded onto the face: nose-bridge tent, cheeks and under the jaw (ray-cast, so it hugs the head)
    def veil(a, b):
        t = lerp(.008, .06, b); hw = _hw(t) * .985; x = lerp(-1, 1, a) * hw * S(1)
        nose = math.exp(-(x / S(.0125)) ** 2) * smoothstep(clamp((t - .036) / .03, 0, 1)) * S(.0112)
        return F.at(x, y0 + S(t), S(.0035) + nose)
    M.add(grid(veil, 16, 5, V(0, 0, 1)), 'mesh', hd)
    for k in (1, 2, 3):   # woven cross-lines
        M.add(pipe([veil(i / 12, k / 4) + V(0, 0, S(.0006)) for i in range(13)], S(.0009), 3), 'mesh_edge', hd)
    M.add(grid(lambda a, b: veil(a, 1) + V(0, S(.0016) * b, S(.0007)), 16, 1, V(0, 0, 1)), 'mesh_edge', hd)
    sharp_brows(R, M, y0, S, F)
    # neck: hood cloth over the collar bones, then a thick layered royal-blue cowl
    hn = ('d', ['neck', 'chest'], 3, .02)
    M.add(loft([(0, Hs + u(.026), -u(.004), u(.054), u(.052)), (0, Hs + u(.004), -u(.005), u(.092), u(.074)), (0, Hs - u(.018), -u(.004), u(.128), u(.092))], 14), 'cloth_hood', hn)
    cowl(R, M, 'blue', 1, rolls=3)
    # two long tapered tails anchored to a knot at the BACK OF THE NECK (not the skull), on a spring chain that the arena wind drives
    root = V(0, Hs + u(.03), -u(.07)); names = R.chain('scarf', 'chest', root, 5, u(.12), 'N'); wm = ('d', names + ['chest'], 3, .03)
    for dx, ln, wd in ((-1, .66, .034), (1, .5, .029)):
        def f(a, b, dx=dx, ln=ln, wd=wd):
            s = lerp(-1, 1, a); fold = math.sin(b * PI * 2.4 + a * 2.6 + dx) * u(.007) * (.3 + b)
            return root + V(dx * u(.02) * (1 + b * .7) + dx * u(.042) * math.sin(b * PI * .85) + s * u(wd) * ((1 - b) ** .85 + .06), -b * u(ln), -u(.01) - u(.034) * b - u(.012) * math.sin(b * PI) + fold - u(.004) * s * s)
        M.add(grid(f, 3, 12, V(0, 0, -1)), 'blue', wm)
    M.add(ellipsoid(tuple(root + V(0, 0, -u(.004))), (u(.024), u(.02), u(.017)), 8, 4), 'blue', ('d', names[:1] + ['chest'], 3, .03))
    return names


def cowl(R, M, mat_, sub=1, rolls=2):
    """Thick layered neck cowl."""
    u = R.u; Hs = R.Hs; hn = ('d', ['neck', 'chest'], 3, .02)
    spec = ((Hs + u(.03), .068, .02), (Hs + u(.05), .062, .019), (Hs + u(.068), .054, .017))[:rolls]
    for y, r, h in spec:
        M.add(subd(loft([(0, y - u(h), -u(.004), u(r * .9), u(r * .86)), (0, y - u(h * .2), -u(.004), u(r), u(r * .95)), (0, y + u(h), -u(.004), u(r * .93), u(r * .88))], 14), sub), mat_, hn)


def shinobi_vest(R, M):
    """Fitted white-and-silver shinobi vest: crossed silver chest straps with a centre clasp and stitched centre-front trim over the tunic."""
    u = R.u; Hs, Hh = R.Hs, R.Hh; wc = ('d', ['chest', 'spine'], 3, .03)
    def sz(x, y):
        rx, rz = K.prof_at(K.TORSO, (y - Hh) / u(1)); s = max(0.0, 1 - (x / u(rx)) ** 2); return u(rz) * math.sqrt(s)
    for sd in (-1, 1):
        P = lambda t, sd=sd: (sd * lerp(-u(.078), u(.078), t) * -1, lerp(Hs - u(.012), Hh + u(.065), t))
        def band(a, b, P=P):
            x, y = P(a); nx, ny = -(P(1)[1] - P(0)[1]), (P(1)[0] - P(0)[0]); l = math.hypot(nx, ny); x += nx / l * u(.012) * (b * 2 - 1); y += ny / l * u(.012) * (b * 2 - 1)
            return V(x, y, sz(x, y) + u(.012))
        M.add(grid(band, 10, 1, V(0, 0, 1)), 'metal', wc)
        M.add(grid(lambda a, b, band=band: band(a, b * .2) + V(0, 0, u(.0012)), 10, 1, V(0, 0, 1)), 'leather_dark', wc); M.add(grid(lambda a, b, band=band: band(a, .8 + b * .2) + V(0, 0, u(.0012)), 10, 1, V(0, 0, 1)), 'leather_dark', wc)
    M.add(ellipsoid((0, Hs - u(.07), sz(0, Hs - u(.07)) + u(.018)), (u(.016), u(.016), u(.007)), 10, 5), 'metal', wc); M.add(ellipsoid((0, Hs - u(.07), sz(0, Hs - u(.07)) + u(.0225)), (u(.007), u(.007), u(.004)), 8, 4), 'blue', wc)
    for sd in (-1, 1):   # centre-front trim
        x = sd * u(.03)
        M.add(pipe([V(x, Hs - u(.01 + .028 * k), sz(x, Hs - u(.01 + .028 * k)) + u(.007)) for k in range(5)], u(.0016), 3), 'metal', wc)


def hip_flaps(R, M):
    """Clean angled hip flaps hanging from the belt: front, side and back panels, white cloth with a silver edge, angled out over the trousers."""
    u = R.u; Hh = R.Hh
    for phi_d, ln, side in ((22, .15, 'L'), (-22, .15, 'R'), (68, .17, 'L'), (-68, .17, 'R'), (118, .16, 'L'), (-118, .16, 'R'), (160, .15, 'L'), (-160, .15, 'R')):
        phi = math.radians(phi_d); wm = ('d', ['hips', 'thigh_' + side], 3, .03); r0 = u(.1)
        def f(a, b, phi=phi, ln=ln):
            w = u(.04) + u(.022) * b; ph2 = phi + lerp(-1, 1, a) * w / r0; r = r0 + u(.036) * b ** 1.2 + u(.004) * math.sin(a * 3 + b * 4)
            return V(r * math.sin(ph2), Hh - u(.006) - b * u(ln), r * math.cos(ph2) * .85)
        M.add(grid(f, 2, 4, lambda c: V(c.x, 0, c.z)), 'mail', wm)
        M.add(grid(lambda a, b, f=f: f(a, .93 + .07 * b) + V(0, -u(.001), 0), 2, 1, lambda c: V(c.x, 0, c.z)), 'metal', wm)
        M.add(grid(lambda a, b, f=f: f(a, b * .07), 2, 1, lambda c: V(c.x, 0, c.z)), 'metal', wm)


def back_scabbard(R, M):
    """Black lacquered ninja scabbard slung at an angle across the lower back, with an iron end cap, blue cord wraps and a ring-pommel hilt over the right hip."""
    u = R.u; Hh = R.Hh; sw = ('rigid', 'spine')
    a0 = V(u(.098), Hh + u(.012), -u(.086)); a1 = V(-u(.082), Hh + u(.138), -u(.092)); d = (a1 - a0).normalized()
    M.add(pipe([a0, a0 + d * u(.16), a1], u(.0125), 8), 'lacquer', sw)
    M.add(pipe([a0 - d * u(.006), a0 + d * u(.008)], u(.0145), 8), 'iron', sw)
    for k in (.7, .78):
        p = a0 + (a1 - a0) * k; M.add(pipe([p - d * u(.004), p + d * u(.004)], u(.0145), 8), 'blue', sw)
    M.add(pipe([a1, a1 + d * u(.04)], u(.0105), 8), 'iron', sw)
    ring = [a1 + d * (u(.05) + u(.014) * math.cos(t)) + V(0, 0, 1) * (math.sin(t) * u(.014)) for t in [i * 2 * PI / 12 for i in range(13)]]
    M.add(pipe(ring, u(.003), 5), 'iron', sw)


def vambraces(R, M):
    """Long silver forearm vambraces with a flared elbow rim and an engraved scroll line, plus a chain-mail band on each upper arm."""
    u = R.u; wr = R.Hs - R.AL1 - R.AL2; Hs = R.Hs
    for sd, S in ((-1, 'R'), (1, 'L')):
        x0 = sd * R.sw; fw = ('rigid', 'forearm_' + S)
        M.add(loft([(x0, wr + u(.1), 0, u(.0405), u(.04)), (x0, wr + u(.06), 0, u(.0385), u(.037)), (x0, wr + u(.012), 0, u(.0375), u(.037)), (x0, wr + u(.004), 0, u(.0385), u(.0385))], 12), 'armor', fw)
        M.add(loft([(x0, wr + u(.1), 0, u(.0415), u(.0405)), (x0, wr + u(.108), 0, u(.0415), u(.0405))], 12), 'metal', fw); M.add(loft([(x0, wr + u(.004), 0, u(.039), u(.039)), (x0, wr - u(.002), 0, u(.039), u(.039))], 12), 'metal', fw)
        M.add(pipe([V(x0, wr + u(.03) + u(.007) * i, u(.0408) + u(.0015)) for i in range(9)], u(.0014), 3), 'metal', fw)
        aw = ('d', ['upper_arm_' + S, 'forearm_' + S], 3, .02)
        M.add(loft([(x0, Hs - .26 * R.AL1, 0, u(.0545), u(.052)), (x0, Hs - .55 * R.AL1, 0, u(.0505), u(.0485)), (x0, Hs - .82 * R.AL1, 0, u(.0455), u(.044))], 12), 'mail', aw)


def instep_plates(R, M):
    """Silver instep plate over each sandalled foot with a wrapped ankle strap."""
    u = R.u
    for sd, S in ((-1, 'R'), (1, 'L')):
        x0 = sd * R.hw; fw = ('rigid', 'foot_' + S)
        M.add(ellipsoid((x0, u(.052), u(.05)), (u(.028), u(.011), u(.048)), 10, 5), 'armor', fw)
        M.add(loft([(x0, R.ank + u(.006), 0, u(.046), u(.048)), (x0, R.ank + u(.02), 0, u(.0465), u(.0485))], 12), 'leather_dark', ('rigid', 'shin_' + S))


def blue_sash(R, M, C):
    """Wrapped royal-blue waist sash: two layered wraps over the belt, a silver clasp and two tails on a spring chain at the left hip."""
    u = R.u; Hh = R.Hh; wm = ('d', ['hips', 'spine'], 3, .03)
    M.add(loft([(0, Hh - u(.004), 0, u(.112), u(.09)), (0, Hh + u(.05), 0, u(.108), u(.087))], 18), 'blue', wm)
    M.add(loft([(0, Hh + u(.046), 0, u(.108), u(.087)), (0, Hh + u(.092), 0, u(.1), u(.08))], 18), 'blue', wm)
    M.add(box((0, Hh + u(.05), u(.092)), (u(.03), u(.04), u(.012))), 'metal', ('rigid', 'spine')); M.add(ellipsoid((0, Hh + u(.05), u(.1)), (u(.011), u(.011), u(.004)), 8, 4), 'blue', ('rigid', 'spine'))
    root = V(u(.104), Hh + u(.04), u(.02)); names = R.chain('sash', 'hips', root, 3, u(.095)); sm = ('d', names + ['hips'], 3, .03)
    for dz, ln in ((-1, 1.0), (1, .8)):
        M.add(grid(lambda a, b, dz=dz, ln=ln: root + V(u(.01) * b + lerp(-1, 1, a) * u(.014 * (1 - .2 * b)), -b * u(.285) * ln, u(.012) * dz + u(.006) * math.sin(a * PI) * b), 2, 6, V(1, 0, 0)), 'blue', sm)
    return names


# ------------------------------------------------------------------ black knight: weathered desert outlaw
def steam_goggles(R, M, y0, S):
    """Brass steampunk goggles pushed up on the brow: a dark strap round the head and two ringed, glowing green lenses with a bridge between them."""
    hd = ('rigid', 'head'); yc = y0 + S(.112)
    M.add(loft([(0, yc - S(.012), -S(.004), S(.0745), S(.0725)), (0, yc + S(.012), -S(.004), S(.0735), S(.0715))], 20), 'leather_dark', hd)
    for sd in (-1, 1):
        x = sd * S(.031); z0 = S(.062)
        M.add(loft([(x, yc, z0 - S(.002), S(.0235), S(.0235)), (x, yc, z0 + S(.009), S(.0255), S(.0255)), (x, yc, z0 + S(.016), S(.0235), S(.0235))], 14, ax='z'), 'brass', hd)
        M.add(ellipsoid((x, yc, z0 + S(.0165)), (S(.0185), S(.0185), S(.0055)), 12, 5), 'lens', hd)
        M.add(loft([(x, yc, z0 + S(.0155), S(.0255), S(.0255)), (x, yc, z0 + S(.0185), S(.0225), S(.0225))], 14, ax='z'), 'brass', hd)
    M.add(pipe([V(-S(.012), yc, S(.075)), V(0, yc + S(.003), S(.078)), V(S(.012), yc, S(.075))], S(.0045), 5), 'brass', hd)


def outlaw_hat(R, M, y0, S, C):
    """Wide cattleman hat pushed back a little: the brim is raised and barely dips in front so the eyes read under it, rolled up at both sides, pinched crown, gold band with a concho."""
    yb = y0 + S(.118); rot = rotz(.04) @ rotx(-.07); piv = V(0, yb, 0); hd = ('rigid', 'head')
    def P(p): return xf(p, rot, piv)
    ro = lambda th: S(.172) - S(.016) * math.cos(2 * th)
    def surf(th, v, yoff=0.0):
        r = lerp(S(.062), ro(th), v); side = abs(math.sin(th)) ** 2.4; dip = S(.004) * max(0.0, math.cos(th)) ** 2 * v ** 2 + S(.014) * max(0.0, -math.cos(th)) ** 2 * v ** 2
        return V(r * math.sin(th), yb + S(.075) * side * v ** 2.2 - dip + yoff, r * math.cos(th))
    M.add(P(grid(lambda a, b: surf(2 * PI * a, b), 26, 3, V(0, 1, 0), wrap=True)), C['hat'], hd)
    M.add(P(grid(lambda a, b: surf(2 * PI * a, b, -S(.006)), 26, 3, V(0, -1, 0), wrap=True)), C['hat_under'], hd)
    M.add(P(grid(lambda a, b: surf(2 * PI * a, 1, -S(.006) * b), 26, 1, lambda c: V(c.x, 0, c.z), wrap=True)), C['hat_edge'], hd)
    def crease(q):
        h = (q.y - yb) / S(1)
        if h > .06: k = (h - .06) / .05; q.y -= S(.016) * k * math.exp(-(q.x / S(.02)) ** 2); q.y -= S(.012) * k * max(0.0, q.z / S(.06)) ** 2
        return q
    M.add(P(sculpt(loft([(0, yb - S(.004), 0, S(.066), S(.07)), (0, yb + S(.05), 0, S(.062), S(.066)), (0, yb + S(.09), 0, S(.056), S(.06)), (0, yb + S(.11), 0, S(.042), S(.048)), (0, yb + S(.116), 0, S(.006), S(.006))], 12, pw=2.3), crease)), C['hat'], hd)
    M.add(P(loft([(0, yb + S(.002), 0, S(.0675), S(.0715)), (0, yb + S(.02), 0, S(.0665), S(.0705))], 12, pw=2.3)), 'gold', hd)
    M.add(P(ellipsoid((S(.05), yb + S(.011), S(.05)), (S(.011), S(.011), S(.004)), 8, 3, rot=roty(.78))), 'metal', hd)


def bandana_layers(R, M, y0, S):
    """Deep-crimson bandana tented over the nose and chin with a folded top roll and two short knot tails at the nape (spring chain 'bandana')."""
    hd = ('rigid', 'head')
    def bm(a, b):
        ph = lerp(-PI, PI, a); fr = max(0.0, math.cos(ph)); yt = y0 + S(.0505) - S(.004) * (1 - fr); drop = S(.026) + S(.05) * fr ** 3
        y = yt - b * drop; r = S(.057) + S(.011) * fr ** 2.5 * (1 - .3 * b) + S(.008) * fr ** 2 * b
        return V(r * math.sin(ph), y, r * math.cos(ph) + S(.004) * fr)
    M.add(grid(bm, 26, 3, lambda c: V(c.x, 0, c.z), wrap=True), 'accent_d', hd)
    root = V(0, y0 + S(.022), -S(.062)); bn = R.chain('bandana', 'head', root, 2, S(.05))
    M.add(ellipsoid(tuple(root + V(0, 0, -S(.004))), (S(.016), S(.013), S(.012)), 8, 4), 'accent_d', hd)
    for dx in (-1, 1):
        M.add(grid(lambda a, b, dx=dx: root + V(dx * S(.006) + lerp(-1, 1, a) * S(.01 + .006 * b), -b * S(.1), -S(.008) - S(.012) * b + dx * S(.003)), 2, 4, V(0, 0, -1)), 'accent_d', ('d', bn + ['head'], 3, .02))
    def bd(a, b):
        ph = lerp(-PI, PI, a); fr = max(0.0, math.cos(ph)); yt = y0 + S(.058) - S(.004) * (1 - fr); y = yt - b * S(.014); r = S(.0605) + S(.011) * fr ** 2.5 + S(.0024) * fr ** 2
        return V(r * math.sin(ph), y, r * math.cos(ph) + S(.004) * fr)
    M.add(grid(bd, 26, 2, lambda c: V(c.x, 0, c.z), wrap=True), 'accent_d', hd)


def leather_vest(R, M, C):
    """Textured dark-brown buttoned leather vest worn open under the duster: two panels with stitched seams, brass buttons down the placket and a flap pocket."""
    u = R.u; Hs, Hh = R.Hs, R.Hh; wc = ('d', ['chest', 'spine'], 3, .03)
    def sz(x, y):
        rx, rz = K.prof_at(K.TORSO, (y - Hh) / u(1)); s = max(0.0, 1 - (x / u(rx)) ** 2); return u(rz) * math.sqrt(s)
    for sd in (-1, 1):
        def pan(a, b, sd=sd):
            y = lerp(Hs - u(.005), Hh + u(.07), b); rx, rz = K.prof_at(K.TORSO, (y - Hh) / u(1)); x = sd * lerp(u(.012), u(rx) * .96, a)
            return V(x, y, sz(x, y) + u(.015) + u(.0014) * math.sin(a * 13 + b * 17) * math.sin(b * 9))
        M.add(grid(pan, 6, 7, V(0, 0, 1)), 'vest_leather', wc)
        M.add(grid(lambda a, b, pan=pan, sd=sd: pan(0, b) + V(sd * u(.0015), 0, u(.0018)) + V(sd * u(.009) * a, 0, 0), 2, 6, V(0, 0, 1)), 'leather_dark', wc)
        M.add(pipe([pan(.5, .02 + .96 * k / 6) + V(0, 0, u(.0016)) for k in range(7)], u(.0012), 3), 'leather_dark', wc)   # stitched seam
        x = sd * u(.052); yy = Hh + u(.11)
        M.add(box((x, yy, sz(x, yy) + u(.0215)), (u(.026), u(.022), u(.007))), 'leather', wc); M.add(box((x, yy + u(.011), sz(x, yy + u(.011)) + u(.0222)), (u(.028), u(.005), u(.0075))), 'leather_dark', wc)
    for k in range(5):
        y = Hs - u(.032) - k * u(.04); M.add(ellipsoid((0, y, sz(0, y) + u(.0175)), (u(.0072), u(.0072), u(.0035)), 8, 3), 'brass', wc)


def outlaw_holsters(R, M):
    """Dual thigh holsters worn outside the chaps, seated on the belt with a drop strap and a wooden revolver grip."""
    u = R.u; Hh = R.Hh
    for sd, S in ((-1, 'R'), (1, 'L')):
        x = sd * u(.128); tw = ('d', ['hips', 'thigh_' + S], 3, .02)
        M.add(loft([(x, Hh - u(.012), u(.02), u(.021), u(.03)), (x, Hh - u(.075), u(.024), u(.02), u(.028)), (x, Hh - u(.125), u(.03), u(.011), u(.016))], 8, pw=2.6), 'leather_dark', tw)
        M.add(loft([(x, Hh - u(.115), u(.028), u(.02), u(.027)), (x, Hh - u(.107), u(.028), u(.02), u(.027))], 8), 'steel', tw)
        M.add(box((x, Hh + u(.008), u(.015)), (u(.016), u(.05), u(.026)), rotx(-.18 * sd)), 'wood', tw)
        M.add(loft([(sd * u(.112), Hh - u(.07), 0, u(.0285), u(.036)), (sd * u(.112), Hh - u(.062), 0, u(.0285), u(.036))], 8), 'leather', tw)


def outlaw_belt(R, M):
    """Wide gun belt with a brass concho buckle (the holsters are added separately)."""
    u = R.u; Hh = R.Hh; hb = ('rigid', 'hips')
    M.add(loft([(0, Hh - u(.01), 0, u(.106), u(.084)), (0, Hh + u(.02), 0, u(.103), u(.082))], 18), 'leather', hb)
    M.add(ellipsoid((0, Hh + u(.005), u(.087)), (u(.017), u(.017), u(.006)), 10, 4), 'brass', hb)


# ------------------------------------------------------------------ materials + build
def mature_face(R, M, y0, S, F):
    """A clean-shaven, seasoned gunslinger's face laid over the shared head: grounded open eyes under a strong furrowed brow, crow's feet and nasolabial folds.
    No beard, moustache or sideburns, and no cheek / jaw pads (the shared head's own V-jaw reads clean); the eyes are enlarged in K.head (ek)."""
    hd = ('rigid', 'head'); Z = V(0, 0, 1)
    for sd in (-1, 1):
        cx = sd * S(.0215); cy = y0 + S(.066); w = S(.026 * EK)
        X = lambda a: cx + sd * (a - .5) * w; tilt = lambda a: S(.0032 * EK) * (a - .5)
        top = lambda a: cy + tilt(a) + S(.0078 * EK) * math.sin(PI * clamp(a, 0, 1)) ** .6
        bx = lambda s_: sd * lerp(S(.004), S(.047), s_); by = lambda s_: y0 + S(.0785) + S(.0028) * s_ + S(.0085) * s_ ** 1.5
        M.add(grid(lambda a, b: F.at(bx(a), by(a) + b * (S(.0068) * (1 - a) ** .35 + S(.0016)), S(.0046)), 9, 1, Z), 'brow', hd)                    # thick furrowed brow
        M.add(grid(lambda a, b: F.at(X(a), top(a) + S(.0006) + b * S(.0011), S(.0032)), 8, 1, Z), 'lash', hd)                                      # a crisp upper lid line
        for k in range(3):   # crow's feet
            p0 = F.at(sd * S(.037), y0 + S(.066), S(.0026)); ang = (k - 1) * .5
            M.add(pipe([p0, F.at(sd * S(.0425), y0 + S(.066) + S(.0075) * math.sin(ang) - S(.0003), S(.0027)), F.at(sd * S(.0475), y0 + S(.066) + S(.0165) * math.sin(ang), S(.0027))], S(.0006), 3), 'wrinkle', hd)
        M.add(pipe([F.at(sd * S(.0125), y0 + S(.0485), S(.0027)), F.at(sd * S(.0165), y0 + S(.0405), S(.0028)), F.at(sd * S(.0185), y0 + S(.033), S(.0028)), F.at(sd * S(.0172), y0 + S(.026), S(.0028))], S(.0007), 3), 'wrinkle', hd)   # nasolabial fold
        M.add(pipe([F.at(sd * S(.0035), y0 + S(.0785), S(.0052)), F.at(sd * S(.0042), y0 + S(.0855), S(.0052)), F.at(sd * S(.0048), y0 + S(.0915), S(.0048))], S(.0007), 3), 'wrinkle', hd)                         # glabella furrow


EK = 1.14


def cigar(R, M, y0, S, F):
    """A fat cigar clamped in the corner of the mouth with a grey ash tip and a glowing ember."""
    hd = ('rigid', 'head'); p0 = F.at(S(.011), y0 + S(.0275), S(.004)); d = V(.24, -.09, 1).normalized()
    M.add(pipe([p0, p0 + d * S(.022), p0 + d * S(.044)], S(.0068), 6), 'cigar', hd)
    M.add(pipe([p0 + d * S(.044), p0 + d * S(.052)], S(.0070), 6), 'ash', hd)
    M.add(ellipsoid(tuple(p0 + d * S(.054)), (S(.0070), S(.0070), S(.0036)), 8, 3), 'ember', hd)


def neck_bandana(R, M, y0, S):
    """Deep-crimson bandana pulled down into a thick neckerchief (knot at the nape with two wind-driven tails, a pointed flap on the chest)."""
    u = R.u; Hs, Hh = R.Hs, R.Hh; wn = ('d', ['neck', 'chest'], 3, .02)
    M.add(loft([(0, Hs + u(.04), 0, u(.048), u(.046)), (0, Hs + u(.028), -u(.002), u(.06), u(.056)), (0, Hs + u(.012), -u(.002), u(.072), u(.064)), (0, Hs - u(.006), -u(.002), u(.084), u(.07))], 16), 'accent_d', wn)
    M.add(loft([(0, Hs + u(.042), 0, u(.0485), u(.0465)), (0, Hs + u(.037), 0, u(.0485), u(.0465))], 16), 'accent_d', wn)
    def sz(x, y):
        rx, rz = K.prof_at(K.TORSO, (y - Hh) / u(1)); s_ = max(0.0, 1 - (x / u(rx)) ** 2); return u(rz) * math.sqrt(s_)
    def flap(a, b):
        x = lerp(-1, 1, a) * u(.07) * (1 - b) ** .85; y = Hs - u(.004) - b * u(.085); return V(x, y, sz(x, y) + u(.013) + u(.004) * math.sin(a * PI * 3 + b * 2) * b)
    M.add(grid(flap, 5, 4, V(0, 0, 1)), 'accent_d', ('d', ['chest', 'spine'], 3, .03))
    root = V(0, Hs + u(.028), -u(.074)); bn = R.chain('bandana', 'chest', root, 2, u(.055))
    M.add(ellipsoid(tuple(root + V(0, 0, -u(.004))), (u(.018), u(.015), u(.013)), 8, 4), 'accent_d', ('d', bn[:1] + ['chest'], 3, .03))
    for dx in (-1, 1):
        M.add(grid(lambda a, b, dx=dx: root + V(dx * u(.008) + lerp(-1, 1, a) * u(.011 + .006 * b), -b * u(.11), -u(.008) - u(.013) * b + dx * u(.003)), 2, 4, V(0, 0, -1)), 'accent_d', ('d', bn + ['chest'], 3, .02))


def outlaw_legs(R, M, C):
    """Smooth dark riding trousers (the boots are built separately)."""
    u = R.u; Hh = R.Hh
    for sd, S_ in ((-1, 'R'), (1, 'L')):
        x0 = sd * R.hw
        M.add(loft([(x0, Hh + u(.012), 0, u(.074), u(.068)), (x0, Hh - .22 * R.L1, 0, u(.064), u(.059)), (x0, Hh - .7 * R.L1, 0, u(.052), u(.05)), (x0, Hh - R.L1, 0, u(.045), u(.045)), (x0, Hh - R.L1 - .4 * R.L2, 0, u(.047), u(.047)), (x0, R.ank + u(.03), 0, u(.034), u(.036))], 10), C['pants'], ('d', ['hips', 'thigh_' + S_, 'shin_' + S_, 'foot_' + S_], 3, .03))
    M.add(ellipsoid((0, Hh - u(.012), 0), (u(.092 * K.HIPK), u(.05), u(.068 * K.HIPK)), 10, 4), C['pants'], ('rigid', 'hips'))


def cowboy_boots(R, M, C):
    """Tall slim western boots (shared builder in wg_boots.py): scalloped collar, tooled stitching, ankle strap + buckle, tapered toe, angled heel, back spur."""
    import wg_boots
    for sd, S_ in ((-1, 'R'), (1, 'L')): wg_boots.boots(R, M, C, sd, S_, sd * R.hw, 'western')


def rolled_sleeves(R, M, C):
    """Coat sleeves rolled to just below the elbow: a thick rolled cuff, bare tanned forearms with fine dark arm hair, a leather wrist cuff and a gloved fist."""
    u = R.u; Hs = R.Hs; wr = Hs - R.AL1 - R.AL2
    for sd, S_ in ((-1, 'R'), (1, 'L')):
        x0 = sd * R.sw; dd = ('d', ['chest', 'upper_arm_' + S_, 'forearm_' + S_, 'hand_' + S_], 3, .03); yr = Hs - R.AL1 - .36 * R.AL2
        M.add(loft([(x0, Hs + u(.012), 0, u(.05), u(.048)), (x0, Hs - u(.004), 0, u(.06), u(.057)), (x0, Hs - .35 * R.AL1, 0, u(.05), u(.048)), (x0, Hs - .8 * R.AL1, 0, u(.042), u(.041)), (x0, Hs - R.AL1 + u(.012), 0, u(.04), u(.04)), (x0, Hs - R.AL1 - u(.012), 0, u(.043), u(.041)), (x0, yr + u(.014), 0, u(.0425), u(.04))], 12), C['sleeve'], dd)
        M.add(ellipsoid((x0, Hs - R.AL1 + u(.002), -u(.02)), (u(.03), u(.032), u(.026)), 8, 4), C['sleeve'], ('d', ['upper_arm_' + S_, 'forearm_' + S_], 3, .02))
        fb = ('rigid', 'forearm_' + S_)
        M.add(loft([(x0, yr + u(.016), 0, u(.047), u(.045)), (x0, yr + u(.005), 0, u(.0515), u(.0495)), (x0, yr - u(.01), 0, u(.0515), u(.0495)), (x0, yr - u(.021), 0, u(.0455), u(.0435))], 12), C['sleeve'], fb)
        M.add(loft([(x0, yr - u(.012), 0, u(.0375), u(.036)), (x0, yr - .45 * (yr - wr), 0, u(.0335), u(.0325)), (x0, wr + u(.022), 0, u(.028), u(.0275))], 10), 'skin_arm', fb)
        M.add(loft([(x0, wr + u(.036), 0, u(.031), u(.031)), (x0, wr + u(.008), 0, u(.036), u(.036)), (x0, wr - u(.004), 0, u(.028), u(.028))], 10), C['glove'], ('d', ['forearm_' + S_, 'hand_' + S_], 3, .02))
        M.add(loft([(x0, wr + u(.036), 0, u(.0315), u(.0315)), (x0, wr + u(.042), 0, u(.0315), u(.0315))], 10), 'steel', fb)
        K.fist(R, M, C, sd, S_, x0, wr)
        for k in range(34):   # fine dark arm hair: short flat strands lying along the forearm, thicker toward the elbow
            t = ((k * 0.6180339) % 1.0); ph = ((k * 0.7548776) % 1.0) * 2 * PI; y = lerp(yr - u(.018), wr + u(.03), t); r_ = lerp(.0375, .0285, t); rx_, rz_ = u(r_), u(r_ * .97)
            nx, nz = math.sin(ph), math.cos(ph); p0 = V(x0 + rx_ * nx, y, rz_ * nz); tx, tz = math.cos(ph), -math.sin(ph); wdt = u(.0015); ln = u(.011 + .004 * ((k * 3) % 3) / 2)
            M.add(grid(lambda a, b, p0=p0, tx=tx, tz=tz, nx=nx, nz=nz, wdt=wdt, ln=ln: p0 + V(tx * wdt * (a - .5) * 2 * (1 - b * .8) + nx * u(.0035) * b, -ln * b, tz * wdt * (a - .5) * 2 * (1 - b * .8) + nz * u(.0035) * b), 1, 1, V(nx, 0, nz)), 'arm_hair', fb)


def duster_studs_and_frays(R, M, names):
    """Rivet studs along the capelet edge and ragged fray tabs hanging off the duster hem."""
    u = R.u; Hs, Hh = R.Hs, R.Hh; wm = ('d', ['chest', 'neck'], 3, .03); op = .66
    def cf(phi, b):
        wv = math.sin(phi * 6 + .4); k = 1 + .09 * b ** 1.3 * wv
        return V(lerp(u(.07), u(.235 * K.CAPK), b) * k * math.sin(phi), Hs + u(.062) - u(.085) * b ** 1.1 + u(.008) * b * math.cos(phi * 6 + .4), lerp(u(.062), u(.118 * K.CAPK), b) * k * math.cos(phi) - u(.006))
    for i in range(15):
        phi = lerp(op + .16, 2 * PI - op - .16, i / 14.0); M.add(box(tuple(cf(phi, .93) + V(0, 0, 0)), (u(.0045), u(.0045), u(.0045))), 'steel', wm)
    L = lambda phi: lerp(u(.24), u(.36), smoothstep((1 - math.cos(phi)) / 2)); rx0, rz0 = u(.098 * 1.22), u(.075 * 1.22); wmode = ('d', names + ['hips'], 3, .03)
    def hp(phi, v):
        r = 1 + .34 * v ** 1.2 + .16 * v * math.sin(phi * 7 + .6) * (.4 + .6 * v) - .16 * v ** 1.15 * math.exp(-((phi - PI) / .17) ** 2) - .008
        return V(rx0 * r * math.sin(phi), Hh - u(.012) - L(phi) * v, rz0 * r * math.cos(phi) * 1.05)
    n = 40
    for i in range(n):
        phi = lerp(.78, 2 * PI - .78, (i + .5) / n); dph = (2 * PI - 1.56) / n * .5; dr = (i * 0.618) % 1.0
        if dr < .22: continue
        ln = u(.008 + .017 * ((i * 0.37) % 1.0)); a_ = hp(phi - dph, .995); b_ = hp(phi + dph, .995); c_ = hp(phi + (dr - .6) * dph, 1.0) + V(0, -ln, 0)
        M.add(Part([a_, b_, c_], [[0, 1, 2]], False), 'coat_worn', wmode)


def k_mats(white):
    WB.b_mats(white)
    from wg_common import mat
    mat('mouth_in', '#2a0e12', .6); mat('teeth', '#f6f1e6', .35); mat('lacquer', '#15141a', .32, .2)
    if white:
        mat('cloth_hood', '#ebe7db', .7, two=True); mat('blue', '#2a4aa0', .6, two=True); mat('mesh', '#b6a679', .8, two=True); mat('mesh_edge', '#6e6240', .7)
        mat('armor', '#e4e8f2', .38, .2, two=True); mat('metal', '#f4f6fb', .34, .22); mat('mail', '#a4a9b4', .5, .2, two=True)   # armour reads as bright silver-white plate (matches the reference), not dark PBR metal; mat('gamb', '#25262d', .75); mat('vest_w', '#cdd1dc', .6)
        mat('pants_k', '#1e1f26', .75); mat('glove_k', '#18181c', .7); mat('accent', '#2a4aa0', .6, two=True); mat('armor_edge', '#f4f6fb', .34, .22)
        mat('leather_dark', '#19171b', .7); mat('sole', '#2a2420', .8); mat('iron', '#2a2c32', .35, .9)
    else:
        mat('coat', '#27272d', .88, two=True); mat('drape', '#2b2b31', .88, two=True); mat('cloth_main', '#2b2b31', .88, two=True); mat('lining', '#16161a', .85, two=True)
        mat('vest_leather', '#2f6b3a', .72);   # green scaled vest (reference) mat('chap', '#26262c', .8, two=True); mat('leather', '#5a3d28', .65); mat('leather_dark', '#2a1c14', .7); mat('brass', '#c89a3c', .3, .85)
        mat('hat_felt', '#3b3029', .92, two=True); mat('hat_under', '#1f1814', .92, two=True); mat('gold', '#c9983a', .45, .5); mat('wood', '#5a3a22', .6)
        mat('accent', '#8c1e26', .8, two=True); mat('accent_d', '#6b3a8c', .85, two=True)   # purple scarf (reference); mat('coat_worn', '#4a4036', .95, two=True)
        mat('hair', '#1a1420', .7, two=True); mat('skin', '#8a5a3c', .66); mat('lens', '#2fe08a', .2, e='#2fe08a', ei=1.4); mat('cloth_dark', '#1c1c21', .5); mat('boot_b', '#1d1612', .55)
        mat('skin_arm', '#7a4e32', .6); mat('arm_hair', '#2a1d15', .9, two=True); mat('beard', '#1b1511', .95, two=True); mat('beard_g', '#8a857c', .95, two=True); mat('wrinkle', '#7d5a42', .85)
        mat('cigar', '#6a4a2a', .8); mat('ash', '#9a9892', .95); mat('ember', '#ff6a2a', .3, e='#ff6a2a', ei=2.2); mat('boot_trim', '#3a2a1c', .6); mat('stitch', '#b9915c', .8)
        mat('heel', '#120d0a', .6); mat('strap', '#4a3322', .7); mat('dust', '#6f5c47', .95); mat('steel', '#a8b0bc', .28, .9)


def build(team, export=True, preview_weapon=True):
    import importlib, wg_pose
    col = clean('WG'); H = piece_height('knight'); hs = (1 / HEADS['knight']) / .142 * 1.1; white = team == 'white'
    R = Rig(team + '_knight', H, .98 if white else 1.04, .86 if white else .96); u = R.u; k_mats(white); saved = list(K.TORSO); K.TORSO[:] = NTORSO if white else DTORSO
    try:
        M = MeshBuilder('body', R)
        if white:   # Stealth Shinobi
            K.LEGK = .94; K.CUFFK = .8; K.PAULK = 1.0; K.ARMK = .92
            C = dict(pants='pants_k', boot='gamb', cuff='leather_dark', sole='sole', inner='vest_w', coat='vest_w', coat_trim='metal', sleeve='gamb', cuff_trim='metal', glove='glove_k', gauntlet=True, armor_edge='armor_edge', buckle='metal')
            K.legs(R, M, C); K.torso(R, M, C, lambda t: lerp(.4, .9, clamp(t / .3, 0, 1)), .08); K.sleeves(R, M, C, .9); K.ARMK = 1.0; K.shoulder_yoke(R, M, C, 'vest_w')
            y0, S = K.head(R, M, hs, C, mouth=None); F = K.LAST_FACE
            shinobi_hood(R, M, y0, S, F, C)
            shinobi_vest(R, M); WB.filigree(R, M, C); K.pauldrons(R, M, C); vambraces(R, M); RK.greaves(R, M, 'armor', 'metal'); instep_plates(R, M)
            blue_sash(R, M, C); hip_flaps(R, M); back_scabbard(R, M)
        else:       # Weathered Desert Outlaw
            K.LEGK = 1.0; K.PAULK = 1.0
            C = dict(pants='cloth_dark', boot='boot_b', cuff='leather', sole='leather_dark', inner='vest_leather', coat='coat', coat_trim='leather_dark', sleeve='coat', cuff_trim='leather_dark', glove='leather_dark', gauntlet=True, spur=True, buckle='steel', armor_edge='leather_dark',
                     hat='hat_felt', hat_under='hat_under', hat_edge='leather_dark')
            outlaw_legs(R, M, C); cowboy_boots(R, M, C); K.torso(R, M, C, lambda t: lerp(.3, .78, clamp(t / .3, 0, 1)), .08); rolled_sleeves(R, M, C); K.shoulder_yoke(R, M, C)
            y0, S = K.head(R, M, hs, C, mouth='smirk', ek=EK, ear=.7); F = K.LAST_FACE
            K.hair_volume(R, M, y0, S, 'short', length=.12); sharp_brows(R, M, y0, S, F); steam_goggles(R, M, y0, S)   # reference: young spiky-haired gunslinger, brass goggles on the brow, purple scarf
            neck_bandana(R, M, y0, S)
            leather_vest(R, M, C); K.duster_capelet(R, M, C); outlaw_belt(R, M); RK.chaps(R, M, 'chap', 'leather_dark', bot_u=.06); outlaw_holsters(R, M)
            L = lambda phi: lerp(u(.24), u(.36), smoothstep((1 - math.cos(phi)) / 2))
            spec = [('tail', 'L', PI - .45, 3), ('tail', 'R', PI + .45, 3), ('skirt', 'L', PI * .5 + .1, 3), ('skirt', 'R', PI * 1.5 - .1, 3), ('fall', 'L', .7, 2), ('fall', 'R', 2 * PI - .7, 2)]
            sk = K.skirt(R, M, None, spec, L, 'coat', 'lining', .34, .16, .78, hem_mat='coat_worn', nu=22, vent=0.0, rscale=1.22, crease=.16); duster_studs_and_frays(R, M, sk)
        rig = R.armature(col); ob = M.finish(col, rig, rig)
    finally:
        K.TORSO[:] = saved; K.LEGK = 1.0; K.CUFFK = 1.0; K.PAULK = 1.0; K.ARMK = 1.0
    info = {'team': team, 'H': H, 'tris': M.tris(), 'bones': len(R.order), 'preview': None}
    rig['H'] = H; rig['piece'] = 'knight'; rig['team'] = team; globals()['LAST'] = (R, rig)
    if preview_weapon:
        import wg_weapon_lib as WL; importlib.reload(WL); WL.lib_mats(); wrist = R.Hs - R.AL1 - R.AL2 - u(.03)
        def prev(name, fn, bone, x):
            e = bpy.data.objects.new(name, None); col.objects.link(e); wb = MeshBuilder(name + '_mesh'); fn(wb, lambda k: MeshBuilder('x'), R); wb.finish(col, e)
            wg_pose.attach(e, rig, bone, (x, wrist, 0)); e['preview'] = 1
            for o in e.children: o['preview'] = 1
        if white: prev('preview_weapon_R', WL.shinobi_blade, 'hand_R', -R.sw); prev('preview_weapon_L', WL.shinobi_blade_s, 'hand_L', R.sw)
        else: prev('preview_weapon_R', WL.launcher, 'hand_R', -R.sw)
        info['preview'] = True
    import wg_toon; info.update(wg_toon.prepare(rig))   # smooth-by-angle normals, anime face normals, inverted-hull ink outline (all travel in the .glb)
    if export:
        out = os.path.join(ROOT, 'play', 'models', 'western', '%s_knight.glb' % team); os.makedirs(os.path.dirname(out), exist_ok=True)
        for o in bpy.data.objects: o.select_set(False)
        for o in bpy.data.objects:
            if o.type in ('ARMATURE', 'MESH', 'EMPTY') and not o.get('preview') and not (o.parent and o.parent.get('preview')): o.select_set(True)
        bpy.context.view_layer.objects.active = rig
        bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_skins=True, export_animations=False, export_extras=True, export_cameras=False, export_lights=False, export_all_influences=False)
        info['glb'] = out; info['kb'] = round(os.path.getsize(out) / 1024, 1)
    return info
