"""Void Gambit - Batch 2: White Rook (Bronze Crest Champion) and Black Rook (Tactical Shotgun Enforcer). Same skeleton / skinning contract and helper library as
the kings (wg_kings.py) and queens (wg_queens.py). Weapons are NOT baked in: the game hangs them from weapons.glb (xiphos + aspis / pump shotgun); build() only
attaches a temporary preview copy that is excluded from the export. Cloth / plume chains use the standard wind-sway names (cape_, plume_, tail_, skirt_, fall_)."""
import math
from wg_common import *
import wg_kings as K
import wg_queens as Q

ROOT = K.ROOT
smoothstep = K.smoothstep
RTORSO = [(-.03, .092, .068), (0, .1, .072), (.055, .084, .062), (.12, .1, .07), (.19, .126, .078), (.26, .138, .074), (.30, .11, .062), (.322, .054, .046)]   # broad, deep-chested heavies


# ------------------------------------------------------------------ white rook: bronze hoplite champion
def greaves(R, M, mat_='bronze', trim='gold'):
    """Sculpted bronze greaves: a shell over the front of each shin from the knee to the ankle, with a knee boss and a rolled rim."""
    u = R.u
    for sd, S in ((-1, 'R'), (1, 'L')):
        x0 = sd * R.hw; top = R.Hh - R.L1 + u(.03); bot = R.ank + u(.05); sw = ('rigid', 'shin_' + S)
        def f(a, b, x0=x0):
            y = lerp(top, bot, b); calf = math.sin(min(1, b * 1.6) * PI * .75); r = u(.05) + u(.012) * calf - u(.01) * b; ph = lerp(-2.0, 2.0, a)
            return V(x0 + r * math.sin(ph), y, r * math.cos(ph) * 1.06 + u(.004))
        M.add(grid(f, 12, 6, lambda c, x0=x0: V(c.x - x0, 0, c.z)), mat_, sw)
        M.add(grid(lambda a, b, f=f, x0=x0: f(a, b * .06) + V(0, u(.004), 0), 12, 1, lambda c, x0=x0: V(c.x - x0, 0, c.z)), trim, sw)
        M.add(ellipsoid((x0, R.Hh - R.L1 + u(.004), u(.046)), (u(.032), u(.034), u(.022)), 10, 5), mat_, ('d', ['thigh_' + S, 'shin_' + S], 3, .02))


def cuirass(R, M, mat_='bronze', trim='gold'):
    """Bronze muscle cuirass over the tunic: sculpted pectorals and abdominal ridges, a flared waist rim, a neck rim and shoulder straps."""
    u = R.u; Hh, Hs = R.Hh, R.Hs
    keys = [(Hh - u(.04), {'hips': 1}), (Hh + u(.045), {'hips': .55, 'spine': .45}), (Hh + u(.11), {'spine': 1}), (Hs - u(.09), {'spine': 1}), (Hs - u(.02), {'spine': .5, 'chest': .5}), (Hs + u(.012), {'chest': 1})]; wy = ('y', keys)
    def f(a, b):
        t = lerp(.035, .315, b); rx, rz = K.prof_at(K.TORSO, t); ph = a * 2 * PI; s, c = math.sin(ph), math.cos(ph); fr = max(0.0, c)
        pec = math.exp(-((t - .225) / .035) ** 2) * math.exp(-((abs(s) - .45) / .3) ** 2) * fr * .012   # pectoral domes
        ab = (math.exp(-((t - .1) / .06) ** 2) * .005 * (.5 + .5 * math.cos(t * 95))) * fr ** 3 * math.exp(-(s / .4) ** 2)   # stacked abdominal ridges
        flare = .01 * max(0.0, (.07 - t) / .035) ** 2
        k = 1.1 + flare / max(rx, .01); return V(u(rx) * k * s, Hh + u(t), u(rz) * k * c + u(pec + ab) + u(.004))
    M.add(grid(f, 24, 10, lambda q: V(q.x, 0, q.z), wrap=True), mat_, wy)
    for t0 in (.035, .3):
        M.add(grid(lambda a, b, t0=t0: f(a, (t0 - .035) / .28 + b * .025) * 1.0 + V(0, 0, 0), 24, 1, lambda q: V(q.x, 0, q.z), wrap=True), trim, wy)
    for sd in (-1, 1):   # strap rivets on the chest plate
        M.add(ellipsoid((sd * u(.075), Hs - u(.022), u(.08)), (u(.011), u(.011), u(.006)), 8, 4), trim, ('rigid', 'chest'))


def corinthian_helm(R, M, y0, S, F, mat_='bronze', crest='plume_red', trim='gold'):
    """Corinthian helmet: a full bronze bowl with a T-shaped face opening (eye band + mouth slot) and a nose guard, cheek plates to the chin, a flared nape guard,
    and a front-to-back horsehair crest on a holder whose tail streams on a plume_ spring chain."""
    u = R.u; hd = ('rigid', 'head'); c = V(0, y0 + S(.072), -S(.004))
    def opening(q):
        if q.z < S(.015): return False
        eye = y0 + S(.056) < q.y < y0 + S(.082) and S(.0065) < abs(q.x) < S(.05)
        mouth = q.y < y0 + S(.058) and abs(q.x) < S(.017)
        return eye or mouth
    def bowl(a, b, grow=0.0):
        ph = a * 2 * PI; el = lerp(-.95, 1.5, b); r = 1 + grow
        nape = max(0.0, -math.cos(ph)) * max(0.0, -el) * .25   # back flares out over the neck
        return c + V(math.sin(ph) * math.cos(el) * S(.069) * r * (1 + nape), math.sin(el) * S(.088) * r, math.cos(ph) * math.cos(el) * S(.074) * r * (1 + nape))
    M.add(grid(bowl, 28, 10, lambda q: q - c, wrap=True), mat_, hd, cull=lambda q: opening(q))
    M.add(grid(lambda a, b: bowl(a, b * .04, .015), 28, 1, lambda q: q - c, wrap=True), trim, hd)   # rolled rim
    M.add(grid(lambda a, b: bowl(a, .66 + b * .03, .02), 28, 1, lambda q: q - c, wrap=True), trim, hd, cull=lambda q: q.z > S(.03))   # brow band
    # crest holder + horsehair crest running front to back
    hold = lambda t: c + V(0, S(.093) + S(.012) * math.sin(t * PI), S(.06) - t * S(.13))
    M.add(pipe([hold(k / 6) for k in range(7)], S(.006), 6), trim, hd)
    def cr(a, b):
        t = a; p = hold(t); h = S(.085) * math.sin(min(1, t * 1.15 + .08) * PI) ** .6
        return p + V(0, h * b, -S(.012) * b * b)
    M.add(grid(cr, 14, 3, V(1, 0, 0)), crest, hd); M.add(grid(lambda a, b: cr(a, b) + V(-S(.004), 0, 0), 14, 3, V(-1, 0, 0)), crest, hd)
    root = hold(1) + V(0, S(.02), -S(.01)); names = R.chain('plume', 'head', root, 3, S(.06)); wt = ('d', names + ['head'], 3, .02)
    M.add(grid(lambda a, b: root + V(lerp(-1, 1, a) * S(.012 * (1 - .4 * b)), -b * S(.19), -S(.02) * b - S(.02) * math.sin(b * PI)), 3, 6, V(0, 0, -1)), crest, wt)


# ------------------------------------------------------------------ black rook: tactical shotgun enforcer
def fur_collar(R, M):
    """Thick shaggy fur collar ringing the neck and shoulders of the heavy coat."""
    u = R.u; Hs = R.Hs; wm = ('d', ['chest', 'neck'], 3, .03)
    def f(a, b):
        ph = a * 2 * PI; tuft = 1 + .12 * math.sin(ph * 13) * math.sin(b * PI) + .06 * math.sin(ph * 29 + 1)
        rx = lerp(u(.045), u(.17), b) * tuft; rz = lerp(u(.042), u(.11), b) * tuft; return V(rx * math.sin(ph), Hs + u(.065) - u(.07) * b ** 1.2 + u(.03) * math.sin(b * PI), rz * math.cos(ph) - u(.01))
    M.add(grid(f, 30, 4, lambda q: V(q.x, 0, q.z), wrap=True), 'fur', wm)


def plate_carrier(R, M):
    """Tactical plate carrier over the chest: front plate with cummerbund, three shell pouches, a radio pouch and a shell rack of red 12-gauge shells."""
    u = R.u; Hs, Hh = R.Hs, R.Hh; cw = ('d', ['chest', 'spine'], 3, .03)
    def plate(a, b, back=False):
        t = lerp(.12, .3, b); rx, rz = K.prof_at(K.TORSO, t); ph = lerp(-.95, .95, a) + (PI if back else 0); return V(u(rx) * 1.17 * math.sin(ph), Hh + u(t), u(rz) * 1.17 * math.cos(ph))
    M.add(grid(plate, 10, 4, lambda q: V(q.x, 0, q.z)), 'polymer', cw); M.add(grid(lambda a, b: plate(a, b, True), 10, 4, lambda q: V(q.x, 0, q.z)), 'polymer', cw)
    for i, x in enumerate((-u(.06), 0, u(.06))):
        y = Hh + u(.155); M.add(box((x, y, u(.098)), (u(.05), u(.06), u(.028))), 'polymer', cw); M.add(box((x, y + u(.026), u(.112)), (u(.052), u(.014), u(.006))), 'leather_dark', cw)
    M.add(box((u(.07), Hs - u(.04), u(.095)), (u(.03), u(.05), u(.022))), 'leather_dark', cw); M.add(pipe([V(u(.075), Hs - u(.015), u(.1)), V(u(.078), Hs + u(.04), u(.1))], u(.003), 4), 'steel', cw)   # radio + antenna
    for k in range(6):   # shell rack across the upper plate
        x = -u(.075) + k * u(.022); y = Hs - u(.055); M.add(loft([(x, y - u(.016), u(.106), u(.0075), u(.0075)), (x, y + u(.008), u(.106), u(.0075), u(.0075))], 6), 'shell', cw); M.add(loft([(x, y - u(.022), u(.106), u(.0078), u(.0078)), (x, y - u(.014), u(.106), u(.0078), u(.0078))], 6), 'brass', cw)


def shell_bandolier(R, M):
    """Diagonal bandolier of red shotgun shells with brass heads, left shoulder to right hip, over the coat."""
    u = R.u; Hs, Hh = R.Hs, R.Hh; cw = ('d', ['spine', 'chest'], 3, .03)
    def at(b): x = lerp(u(.1), -u(.1), b); y = lerp(Hs - u(.01), Hh + u(.04), b); rx, rz = K.prof_at(K.TORSO, (y - Hh) / u(1)); return x, y, u(rz * 1.2) * math.sqrt(max(0, 1 - (x / u(rx * 1.2)) ** 2)) + u(.012)
    def bnd(a, b):
        x, y, z = at(b); n = V(-.6, .8, 0).normalized(); return V(x, y, z) + V(n.y, -n.x, 0) * (u(.018) * (a * 2 - 1))
    M.add(grid(bnd, 2, 9, V(0, 0, 1)), 'leather', cw)
    for k in range(9):
        x, y, z = at((k + .5) / 9); M.add(loft([(x, y - u(.014), z + u(.006), u(.007), u(.007)), (x, y + u(.012), z + u(.006), u(.007), u(.007))], 6), 'shell', cw); M.add(loft([(x, y - u(.02), z + u(.006), u(.0074), u(.0074)), (x, y - u(.013), z + u(.006), u(.0074), u(.0074))], 6), 'brass', cw)


def enforcer_head(R, M, y0, S, F):
    """Cropped flat-top hair, a full short beard on the jaw, and wraparound tactical shades ray-cast onto the face."""
    hd = ('rigid', 'head'); K.hair_cap(R, M, y0, S, None, front_cull=True)
    c = V(0, y0 + S(.082), -S(.004))
    def sph(yaw, el, r=1.0):
        a, e = math.radians(yaw), math.radians(el); return c + V(math.sin(a) * math.cos(e) * S(.058), math.sin(e) * S(.062), math.cos(a) * math.cos(e) * S(.06)) * r
    for yaw in range(-50, 60, 20): K.hair_lock(M, sph(yaw, 40, .99), sph(yaw, 56, 1.08), sph(yaw * .8, 66, 1.1), S(.022), S(.006), c, hd)   # flat-top bristle
    def beard(a, b):   # short beard wrapping the jaw from ear to ear, under the mouth
        x = lerp(-S(.05), S(.05), a); y = y0 + S(.042) - b * S(.045) * (1 - .35 * (2 * a - 1) ** 2); return F.at(x * (1 - .25 * b), y, S(.004) + S(.007) * b)
    M.add(grid(beard, 14, 4, V(0, 0, 1)), 'hair', hd, cull=lambda q: abs(q.x) < S(.013) and q.y > y0 + S(.022))   # leaves the mouth clear
    def shades(a, b):
        x = lerp(-S(.058), S(.058), a); y = y0 + S(.061) + b * S(.022) - S(.004) * (abs(x) / S(.06)) ** 2; return F.at(x, y, S(.0045))
    M.add(grid(shades, 24, 2, V(0, 0, 1)), 'lens', hd); M.add(grid(lambda a, b: shades(a, 1) + V(0, S(.002) * b, S(.0006)), 24, 1, V(0, 0, 1)), 'steel', hd)


# ------------------------------------------------------------------ frontier rebuild (Western Sunset: no medieval / Roman / hoplite pieces)
def chaps(R, M, mat_='chap', trim='leather_dark'):
    """Contoured riding chaps over the trousers: full at the hip, easing in over the knee, a gentle bell over the boot top, a flared outer wing with a tassel fringe, soft leather folds, and a waist edge that rides higher at the sides than the front."""
    u = R.u
    for sd, S in ((-1, 'R'), (1, 'L')):
        x0 = sd * R.hw; top = R.Hh + u(.026); bot = R.ank + u(.09); cw = ('d', ['hips', 'thigh_' + S, 'shin_' + S], 3, .03)
        def f(a, b, x0=x0, sd=sd):
            ph = lerp(-2.15, 2.15, a) + sd * .3; r = .056 + .032 * (1 - b) ** 2.4 + .017 * b ** 4 + .003 * math.sin(ph * 4 + b * 6) * b
            wing = max(0.0, sd * math.sin(ph)) ** 2 * .028 * b ** .6
            y = lerp(top, bot, b) - u(.022) * ((1 + math.cos(ph)) / 2) * (1 - b) ** 3
            return V(x0 + u(r) * math.sin(ph) + sd * u(wing), y, u(r) * math.cos(ph) * 1.04 + u(.004))
        M.add(grid(f, 12, 9, lambda c, x0=x0: V(c.x - x0, 0, c.z)), mat_, cw)
        M.add(grid(lambda a, b, f=f: f(a, b * .05), 12, 1, lambda c, x0=x0: V(c.x - x0, 0, c.z)), trim, cw)
        for k in range(6):   # tassel fringe along the flared outer edge
            b = .14 + k * .13; p = f(1.0, b); M.add(pipe([p, p + V(sd * u(.004), -u(.03), 0)], u(.0035), 4), trim, cw)


def serape(R, M):
    """Striped serape poncho draped over the shoulders: a V-neck, a front droop and four woven bands (rust / cream / ochre / rust) with a fringed hem."""
    u = R.u; Hs = R.Hs; op = .5; wm = ('d', ['chest', 'neck'], 3, .03); rad = lambda c: V(c.x, 0, c.z)
    def f(a, b):
        phi = lerp(op, 2 * PI - op, a); k = 1 + .045 * b * math.sin(phi * 9 + .4); fr = max(0.0, math.cos(phi))
        return V(lerp(u(.06), u(.255), b) * k * math.sin(phi), Hs + u(.05) - u(.17) * b ** 1.1 - u(.09) * fr ** 2 * b, lerp(u(.056), u(.125), b) * k * math.cos(phi) - u(.006))
    bands = ((0, .38, 'serape_a'), (.38, .52, 'serape_b'), (.52, .78, 'serape_c'), (.78, 1.0, 'serape_a'))
    for b0, b1, m in bands: M.add(grid(lambda a, b, b0=b0, b1=b1: f(a, lerp(b0, b1, b)), 20, 2, rad), m, wm)
    for k in range(18):   # fringe
        a = (k + .5) / 18; p = f(a, 1.0); M.add(pipe([p, p + V(0, -u(.03), 0)], u(.0028), 4), 'serape_b', wm)


def star_badge(R, M, mat_='bronze'):
    """Five-point marshal's star on the left chest, with a pin dot at every tip."""
    u = R.u; Hs = R.Hs; cx, cy = u(.06), Hs - u(.06); rz = K.prof_at(K.TORSO, (cy - R.Hh) / u(1))[1]; z = u(rz) + u(.012); cw = ('d', ['chest', 'spine'], 3, .03)
    ring = [V(cx + math.sin(t * PI / 5) * u(.032 if t % 2 == 0 else .014), cy + math.cos(t * PI / 5) * u(.032 if t % 2 == 0 else .014), z) for t in range(10)]
    v = ring + [V(cx, cy, z + u(.004))]; fcs = [[i, (i + 1) % 10, 10] for i in range(10)]
    M.add(Part(v, fcs, False), mat_, cw)
    for t in range(0, 10, 2): M.add(ellipsoid(tuple(ring[t] + V(0, 0, u(.002))), (u(.004), u(.004), u(.003)), 6, 3), 'gold', cw)


def fur_shawl(R, M):
    """Rolled shearling collar: it rises round the neck, rolls over and drapes onto the shoulders as one soft tufted mass (not a flat shelf)."""
    u = R.u; Hs = R.Hs; wm = ('d', ['chest', 'neck'], 3, .03)
    rings = [(0, Hs + u(.066), -u(.006), u(.042), u(.04)), (0, Hs + u(.07), -u(.006), u(.056), u(.052)), (0, Hs + u(.054), -u(.008), u(.08), u(.066)), (0, Hs + u(.028), -u(.01), u(.108), u(.082)), (0, Hs + u(.004), -u(.012), u(.136), u(.094)), (0, Hs - u(.012), -u(.012), u(.14), u(.096))]
    p = loft(rings, 22, caps=False, pw=2.2)
    def tuft(q):
        th = math.atan2(q.x, q.z + u(.01)); k = 1 + .06 * math.sin(th * 11) + .035 * math.sin(th * 23 + q.y * 90); q.x *= k; q.z = (q.z + u(.01)) * k - u(.01); return q
    M.add(sculpt(p, tuft), 'fur', wm)


def holster_pair(R, M, with_guns=True):
    """Thigh holsters seated on the belt: leather scabbards with a drop strap and a revolver grip that sits inside the mouth (no floating pieces)."""
    u = R.u; Hh = R.Hh
    for sd, S in ((-1, 'R'), (1, 'L')):
        x = sd * u(.108); tw = ('d', ['hips', 'thigh_' + S], 3, .02)
        M.add(loft([(x, Hh - u(.012), u(.014), u(.021), u(.03)), (x, Hh - u(.075), u(.018), u(.02), u(.028)), (x, Hh - u(.125), u(.024), u(.011), u(.016))], 8, pw=2.6), 'leather_dark', tw)
        M.add(loft([(x, Hh - u(.115), u(.022), u(.02), u(.027)), (x, Hh - u(.107), u(.022), u(.02), u(.027))], 8), 'steel', tw)
        if with_guns: M.add(box((x, Hh + u(.008), u(.009)), (u(.016), u(.05), u(.026)), rotx(-.18 * sd)), 'wood', tw)
        M.add(loft([(sd * u(.1), Hh - u(.07), 0, u(.0285), u(.036)), (sd * u(.1), Hh - u(.062), 0, u(.0285), u(.036))], 8), 'leather', tw)   # drop strap round the thigh


def stubble_head(R, M, y0, S, F):
    """Slicked, cropped hair and a faint jaw shadow; the eyes stay bare so the anime face reads cleanly."""
    hd = ('rigid', 'head'); K.hair_volume(R, M, y0, S, 'crop')
    def beard(a, b):
        x = lerp(-S(.05), S(.05), a); y = y0 + S(.04) - b * S(.04) * (1 - .35 * (2 * a - 1) ** 2); return F.at(x * (1 - .25 * b), y, S(.003) + S(.004) * b)
    M.add(grid(beard, 14, 3, V(0, 0, 1)), 'stubble', hd, cull=lambda q: abs(q.x) < S(.02) and q.y > y0 + S(.02))


# ------------------------------------------------------------------ materials + build
def r_mats(white):
    from wg_common import mat
    for k, v in dict(eye_white=('#f3efe8', .45), pupil=('#0b0a12', .4), lash=('#141018', .6), mouth=('#6e3436', .6), cloth_under=('#a4a8b3', .85)).items(): mat(k, *v)
    mat('catch', '#ffffff', .2, e='#ffffff', ei=1.5); mat('leather_in', '#17151a', .7, two=True); mat('wood', '#5a3a22', .6); mat('lining', '#4a2e1a', .8, two=True)
    if white:
        mat('coat', '#b49a74', .85); mat('cloth_dark', '#3a2c22', .85); mat('vest', '#5a3a24', .7); mat('chap', '#7a5230', .75); mat('leather', '#6a4528', .6); mat('leather_dark', '#2b1d14', .7)
        mat('metal', '#c9924a', .3, .9); mat('bronze', '#b8823a', .32, .9); mat('gold', '#e0b66a', .3, .85); mat('steel', '#c3cad6', .26, .92); mat('felt', '#8a6a44', .85); mat('hat_under', '#4a3220', .85)
        mat('serape_a', '#9a3a22', .85, two=True); mat('serape_b', '#efe2c4', .85, two=True); mat('serape_c', '#d49a38', .85, two=True); mat('scarf', '#b8302a', .8, two=True)
        mat('skin', '#d0ae8c', .66); mat('hair', '#4a3020', .7, two=True); mat('accent', '#b8302a', .6); mat('iris', '#7a5a2a', .35, e='#7a5a2a', ei=.2); mat('brow', '#3a2618', .7); mat('drape', '#b49a74', .8, two=True); mat('armor_edge', '#c9924a', .3, .9)
    else:
        mat('coat', '#4e3a2a', .8); mat('cloth_dark', '#1b1c20', .85); mat('vest', '#2c241e', .75); mat('lining', '#5a2a16', .8, two=True); mat('leather', '#5a3d28', .6); mat('leather_dark', '#1a1410', .7); mat('polymer', '#30332e', .75)
        mat('metal', '#7a8088', .3, .85); mat('steel', '#a8b0bc', .28, .9); mat('brass', '#d2a23c', .3, .85); mat('shell', '#b2261e', .5); mat('fur', '#6a5240', 1.0, two=True); mat('chap', '#3a2c22', .8); mat('gold', '#d2a23c', .3, .85)
        mat('skin', '#b48868', .66); mat('hair', '#1c1612', .7, two=True); mat('stubble', '#2a201a', .9, two=True); mat('accent', '#e0701a', .55); mat('iris', '#6a4a2a', .35); mat('brow', '#1c1612', .7)
        mat('drape', '#3a2c24', .8, two=True); mat('armor_edge', '#e0701a', .55); mat('armor', '#4a4e55', .35, .8, two=True)


def build(team, export=True, preview_weapon=True):
    import importlib, wg_pose
    col = clean('WG'); H = piece_height('rook'); hs = (1 / HEADS['rook']) / .142 * 1.1; white = team == 'white'
    R = Rig(team + '_rook', H, 1.1 if white else 1.16, 1.0 if white else 1.04); u = R.u; r_mats(white); saved = list(K.TORSO); K.TORSO[:] = RTORSO
    try:
        M = MeshBuilder('body', R)
        if white:   # Frontier Marshal: tan duster, striped serape, leather chaps, tan stetson, bronze marshal's star
            C = dict(pants='cloth_dark', boot='leather_dark', cuff='leather', sole='leather_dark', inner='vest', coat='coat', coat_trim='leather_dark', sleeve='coat', cuff_trim='leather', glove='leather_dark', spur=True, buckle='gold', hat='felt', hat_under='hat_under', hat_edge='leather', armor_edge='armor_edge')
            K.legs(R, M, C); chaps(R, M); K.torso(R, M, C, lambda t: lerp(.3, .8, clamp((t - .0) / .3, 0, 1)), .1); K.sleeves(R, M, C, 1.15); K.shoulder_yoke(R, M, C)
            y0, S = K.head(R, M, hs, C); F = K.LAST_FACE; K.hair_volume(R, M, y0, S, 'short', length=.08); K.cattleman_hat(R, M, y0, S, C)
            serape(R, M); star_badge(R, M); K.gun_belt(R, M, C); Q.scarf(R, M, C, rich=False)
            L = lambda phi: lerp(u(.4), u(.5), smoothstep((1 - math.cos(phi)) / 2))
            spec = [('tail', 'L', PI - .45, 3), ('tail', 'R', PI + .45, 3), ('skirt', 'L', PI * .5 + .1, 3), ('skirt', 'R', PI * 1.5 - .1, 3), ('fall', 'L', .7, 2), ('fall', 'R', 2 * PI - .7, 2)]
            K.skirt(R, M, None, spec, L, 'coat', 'lining', .22, .09, .55, hem_mat='leather_dark', nu=24, vent=0.0, rscale=1.2)
        else:       # Heavy Outlaw Enforcer: shearling-collared duster, crossed shell bandoliers, belt holsters
            C = dict(pants='cloth_dark', boot='leather_dark', cuff='leather', sole='leather_dark', inner='vest', coat='coat', coat_trim='leather_dark', sleeve='coat', cuff_trim='leather_dark', glove='leather_dark', spur=True, buckle='steel', armor_edge='armor_edge')
            K.legs(R, M, C); chaps(R, M); K.torso(R, M, C, lambda t: lerp(.3, .75, clamp((t - .0) / .3, 0, 1)), .08); K.sleeves(R, M, C, 1.2); K.shoulder_yoke(R, M, C)
            y0, S = K.head(R, M, hs, C); F = K.LAST_FACE; stubble_head(R, M, y0, S, F)
            mx = lambda s: lerp(-S(.011), S(.011), s); M.add(grid(lambda a, b: F.at(mx(a), y0 + S(.029) + b * S(.0012), u(.0009)), 8, 1, V(0, 0, 1)), 'mouth', ('rigid', 'head'))
            fur_shawl(R, M); shell_bandolier(R, M); K.gun_belt(R, M, C); holster_pair(R, M, True)
            L = lambda phi: lerp(u(.4), u(.5), smoothstep((1 - math.cos(phi)) / 2))
            spec = [('tail', 'L', PI - .45, 3), ('tail', 'R', PI + .45, 3), ('skirt', 'L', PI * .5 + .1, 3), ('skirt', 'R', PI * 1.5 - .1, 3), ('fall', 'L', .7, 2), ('fall', 'R', 2 * PI - .7, 2)]
            K.skirt(R, M, None, spec, L, 'coat', 'lining', .24, .09, .55, hem_mat='leather_dark', nu=24, vent=0.0, rscale=1.2)
        rig = R.armature(col); ob = M.finish(col, rig, rig)
    finally:
        K.TORSO[:] = saved
    info = {'team': team, 'H': H, 'tris': M.tris(), 'bones': len(R.order), 'preview': None}
    rig['H'] = H; rig['piece'] = 'rook'; rig['team'] = team; globals()['LAST'] = (R, rig)
    if preview_weapon:
        import wg_weapon_lib as WL; importlib.reload(WL); WL.lib_mats(); wrist = R.Hs - R.AL1 - R.AL2 - u(.03)
        def prev(name, fn, bone, x):
            e = bpy.data.objects.new(name, None); col.objects.link(e); wb = MeshBuilder(name + '_mesh'); fn(wb, lambda k: MeshBuilder('x'), R); wb.finish(col, e)
            wg_pose.attach(e, rig, bone, (x, wrist, 0)); e['preview'] = 1
            for o in e.children: o['preview'] = 1
        if white: prev('preview_weapon_R', WL.xiphos, 'hand_R', -R.sw)
        else: prev('preview_weapon_R', WL.shotgun, 'hand_R', -R.sw)
        info['preview'] = True
    if export:
        out = os.path.join(ROOT, 'play', 'models', 'western', '%s_rook.glb' % team); os.makedirs(os.path.dirname(out), exist_ok=True)
        for o in bpy.data.objects: o.select_set(False)
        for o in bpy.data.objects:
            if o.type in ('ARMATURE', 'MESH', 'EMPTY') and not o.get('preview') and not (o.parent and o.parent.get('preview')): o.select_set(True)
        bpy.context.view_layer.objects.active = rig
        bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_skins=True, export_animations=False, export_extras=True, export_cameras=False, export_lights=False, export_all_influences=False)
        info['glb'] = out; info['kb'] = round(os.path.getsize(out) / 1024, 1)
    return info
