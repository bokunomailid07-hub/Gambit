"""Void Gambit - Batch 2 (Western Sunset): White Bishop (Silver-Filigree Officer Duelist) and Black Bishop (Weathered Cowboy Heavy Enforcer).
Same skeleton / skinning contract and helper library as the kings, queens and rooks (wg_kings.py / wg_queens.py / wg_rooks.py). Weapons are NOT baked in: the game hangs them
from weapons.glb (officer_saber / pump_gun); build() only attaches a temporary preview copy that is excluded from the export. Cloth and hair chains use the standard
wind-sway names (cape_, hair_, sash_, tail_, skirt_, fall_) so the arena wind drives them with no extra wiring."""
import math
from wg_common import *
import wg_kings as K
import wg_queens as Q
import wg_rooks as RK

ROOT = K.ROOT
smoothstep = K.smoothstep
WTORSO = [(-.03, .088, .064), (0, .096, .068), (.055, .068, .052), (.12, .08, .058), (.19, .104, .066), (.26, .114, .064), (.30, .09, .056), (.322, .046, .042)]    # slim officer
BTORSO = [(-.03, .094, .07), (0, .102, .074), (.055, .086, .062), (.12, .102, .07), (.19, .126, .078), (.26, .136, .074), (.30, .108, .062), (.322, .052, .046)]   # heavy enforcer


# ------------------------------------------------------------------ white bishop: silver-filigree officer duelist
def officer_cap(R, M, y0, S, C):
    """Structured peaked officer's cap: a straight band, a flared dished crown with silver piping, a glossy black visor, a cord and a silver badge. Sits above the brows so the eyes stay clear."""
    hd = ('rigid', 'head'); yb = y0 + S(.113); rot = rotx(.05); piv = V(0, yb, 0)
    def P(p): return xf(p, rot, piv)
    M.add(P(loft([(0, yb - S(.006), S(.001), S(.0635), S(.0675)), (0, yb + S(.014), 0, S(.0645), S(.0685)), (0, yb + S(.03), 0, S(.0715), S(.0755)), (0, yb + S(.047), 0, S(.08), S(.0845)), (0, yb + S(.054), 0, S(.0815), S(.086))], 18, pw=2.2)), 'cap_white', hd)   # flared crown + flat top
    M.add(P(loft([(0, yb - S(.007), S(.001), S(.0642), S(.0682)), (0, yb + S(.017), 0, S(.0652), S(.0692))], 18, pw=2.2)), 'metal', hd)                                                      # band
    M.add(P(loft([(0, yb + S(.049), 0, S(.0822), S(.0866)), (0, yb + S(.056), 0, S(.0822), S(.0866))], 18, pw=2.2)), 'metal', hd)                                                         # piping round the crown top
    M.add(P(loft([(0, yb + S(.0215), 0, S(.0693), S(.0733)), (0, yb + S(.0235), 0, S(.0693), S(.0733))], 18, pw=2.2)), 'accent', hd)                                                      # crimson piping line
    def vis(th, v, dy=0.0):
        r = lerp(S(.0685), S(.0685) + S(.046) * (1 - .5 * (th / .85) ** 2), v)
        return V(r * math.sin(th) * 1.03, yb - S(.004) - S(.011) * v ** 1.4 + dy, r * math.cos(th) * 1.02 + S(.003))
    M.add(P(grid(lambda a, b: vis(lerp(-.85, .85, a), b), 12, 2, V(0, 1, 0))), 'cap_visor', hd)
    M.add(P(grid(lambda a, b: vis(lerp(-.85, .85, a), b, -S(.002)), 12, 2, V(0, -1, 0))), 'leather_dark', hd)
    M.add(P(grid(lambda a, b: vis(lerp(-.85, .85, a), .95 + .05 * b, S(.0006)), 12, 1, V(0, 1, 0))), 'metal', hd)                                                                       # silver visor edge
    M.add(P(pipe([V(S(.0695) * math.sin(t), yb + S(.004), S(.0705) * math.cos(t)) for t in [lerp(-1.2, 1.2, i / 12) for i in range(13)]], S(.0028), 4)), 'steel', hd)                  # cord over the visor
    M.add(P(ellipsoid((0, yb + S(.034), S(.0775)), (S(.0145), S(.019), S(.0045)), 10, 5)), 'steel', hd); M.add(P(ellipsoid((0, yb + S(.034), S(.0805)), (S(.007), S(.0105), S(.003)), 8, 4)), 'accent', hd)   # badge


def officer_collar(R, M, C):
    """Tall stiff standing collar, open at the throat, silver-edged with a crimson lining; the points sweep up at the front."""
    u = R.u; Hs = R.Hs; wm = ('d', ['neck', 'chest'], 3, .02); rad = lambda c: V(c.x, 0, c.z)
    def sc(inset, top=1.0):
        def g(a, b):
            phi = lerp(.6, 2 * PI - .6, a); pt = math.exp(-((phi - .6) / .3) ** 2) + math.exp(-((phi - (2 * PI - .6)) / .3) ** 2)
            hgt = u(.034 + .044 * ((1 - math.cos(phi)) / 2) ** 1.1 + .03 * pt); r = lerp(u(.05), u(.07), b ** 1.3) - inset
            return V(r * math.sin(phi) * 1.04, Hs + u(.05) + b * hgt * top, r * math.cos(phi) * .95 - u(.01))
        return g
    M.add(grid(sc(0), 16, 3, rad), 'cloth_main', wm); M.add(grid(sc(u(.003)), 16, 3, lambda c: V(-c.x, 0, -c.z)), 'lining', wm)
    M.add(grid(lambda a, b: sc(-u(.0012))(a, .93 + .07 * b), 16, 1, rad), 'metal', wm)
    M.add(pipe([V(-u(.03), Hs + u(.046), u(.07)), V(0, Hs + u(.038), u(.082)), V(u(.03), Hs + u(.046), u(.07))], u(.0022), 5), 'steel', ('d', ['chest', 'neck'], 3, .02))   # throat chain
    M.add(ellipsoid((0, Hs + u(.036), u(.0835)), (u(.0075), u(.0075), u(.004)), 8, 4), 'accent', ('rigid', 'chest'))


def filigree(R, M, C):
    """Raised silver scrollwork down the waistcoat front: paired curls and an S-tail at three heights, plus a stitched seam line."""
    u = R.u; Hs, Hh = R.Hs, R.Hh; wc = ('d', ['chest', 'spine'], 3, .03)
    def sf(x, y):
        rx, rz = K.prof_at(K.TORSO, (y - Hh) / u(1)); s = max(0.0, 1 - (x / u(rx)) ** 2); return V(x, y, u(rz) * math.sqrt(s) + u(.007))
    for sd in (-1, 1):
        for y in (Hs - u(.06), Hs - u(.125), Hs - u(.19)):
            cx = sd * u(.036); pts = []
            for i in range(8):
                t = i / 7; th = t * 2 * PI * 1.05; r = u(.0125) * (1 - .5 * t); pts.append(sf(cx + sd * r * math.cos(th), y + r * math.sin(th)))
            tail = [sf(cx + sd * u(.0125), y), sf(cx + sd * u(.022), y - u(.012)), sf(cx + sd * u(.0165), y - u(.026))]
            M.add(pipe(pts, u(.0016), 3), 'metal', wc); M.add(pipe(tail, u(.0016), 3), 'metal', wc)
        pass


def officer_sash(R, M, C):
    """Crimson waist sash with a silver clasp; two tails hang from the left hip on a spring chain."""
    u = R.u; Hh = R.Hh
    M.add(loft([(0, Hh + u(.008), 0, u(.1), u(.079)), (0, Hh + u(.058), 0, u(.0975), u(.0765))], 18), 'accent', ('d', ['hips', 'spine'], 3, .03))
    M.add(box((0, Hh + u(.034), u(.082)), (u(.03), u(.04), u(.012))), 'metal', ('rigid', 'spine')); M.add(ellipsoid((0, Hh + u(.034), u(.09)), (u(.011), u(.011), u(.004)), 8, 4), 'accent', ('rigid', 'spine'))
    root = V(u(.096), Hh + u(.03), u(.02)); names = R.chain('sash', 'hips', root, 3, u(.095)); wm = ('d', names + ['hips'], 3, .03)
    for dz, ln in ((-1, 1.0), (1, .8)):
        M.add(grid(lambda a, b, dz=dz, ln=ln: root + V(u(.01) * b + lerp(-1, 1, a) * u(.014 * (1 - .2 * b)), -b * u(.285) * ln, u(.012) * dz + u(.006) * math.sin(a * PI) * b), 2, 6, V(1, 0, 0)), 'accent', wm)
    return names


def officer_cape(R, M, C):
    """Billowing silver-white cape lined in crimson: fitted across both shoulders, flaring toward a long hem that sweeps out longer on his left, silver hem piping; nine spring bones."""
    u = R.u; Hs = R.Hs; names = []
    for tag, x in (('L', u(.11)), ('', 0), ('R', -u(.11))): names += R.chain('cape', 'chest', (x, Hs + u(.01), -u(.075)), 3, u(.2), tag)
    def mk(zoff, shrink):
        def f(a, b):
            hw = lerp(u(.105), u(.31), b ** .8) - shrink; x = lerp(-hw, hw, a) + u(.04) * b ** 1.5; L = u(.5) + u(.15) * a
            fold = u(.026) * min(1, b * 2.5) * math.sin(a * PI * 4 + b * 2.0 + .3) * (.5 + .7 * b)
            return V(x, Hs + u(.012) - b * L, -(u(.082) + u(.115) * b ** 1.3) - fold + zoff - u(.02) * math.sin(b * PI))
        return f
    w = ('d', names + ['chest'], 3, .035)
    M.add(subd(grid(mk(0, 0), 8, 5, V(0, 0, -1)), 1), 'cape_out', w); M.add(subd(grid(mk(u(.006), u(.003)), 8, 5, V(0, 0, 1)), 1), 'lining', w)
    M.add(grid(lambda a, b: mk(0, 0)(a, .955 + .045 * b) - V(0, 0, u(.0012)), 16, 1, V(0, 0, -1)), 'metal', w)   # silver hem piping
    return names


# ------------------------------------------------------------------ black bishop: weathered cowboy heavy enforcer
def weathered_stetson(R, M, y0, S, C):
    """Battered wide-brim cowboy hat: a deeply creased, pinched crown, a brim curled up at the sides and drooped at the back, frayed edge, a worn band with a copper buckle."""
    yb = y0 + S(.108); rot = rotz(-.07) @ rotx(.09); piv = V(0, yb, 0); hd = ('rigid', 'head')
    def P(p): return xf(p, rot, piv)
    ro = lambda th: S(.18) - S(.02) * math.cos(2 * th) + S(.006) * math.sin(th * 13 + 1.1)
    def surf(th, v, yoff=0.0):
        r = lerp(S(.063), ro(th), v); side = abs(math.sin(th)) ** 2.2; dip = S(.016) * max(0.0, math.cos(th)) ** 2 * v ** 2 + S(.02) * max(0.0, -math.cos(th)) ** 2 * v ** 2
        return V(r * math.sin(th), yb + S(.062) * side * v ** 2.2 - dip + yoff, r * math.cos(th))
    M.add(P(grid(lambda a, b: surf(2 * PI * a, b), 28, 3, V(0, 1, 0), wrap=True)), 'hat_felt', hd)
    M.add(P(grid(lambda a, b: surf(2 * PI * a, b, -S(.006)), 28, 3, V(0, -1, 0), wrap=True)), 'hat_under', hd)
    M.add(P(grid(lambda a, b: surf(2 * PI * a, 1, -S(.006) * b), 28, 1, lambda c: V(c.x, 0, c.z), wrap=True)), 'leather_dark', hd)
    def crease(q):
        h = (q.y - yb) / S(1)
        if h > .05: k = (h - .05) / .06; q.y -= S(.02) * k * math.exp(-(q.x / S(.02)) ** 2); q.y -= S(.014) * k * max(0.0, q.z / S(.06)) ** 2; q.x += S(.006) * k * math.sin(q.z / S(.02))
        return q
    M.add(P(sculpt(loft([(0, yb - S(.004), 0, S(.0665), S(.0705)), (0, yb + S(.05), 0, S(.063), S(.067)), (0, yb + S(.09), 0, S(.057), S(.061)), (0, yb + S(.118), 0, S(.042), S(.049)), (0, yb + S(.126), 0, S(.006), S(.006))], 12, pw=2.3), crease)), 'hat_felt', hd)
    M.add(P(loft([(0, yb + S(.002), 0, S(.0678), S(.0718)), (0, yb + S(.02), 0, S(.0668), S(.0708))], 12, pw=2.3)), 'hat_band', hd)
    M.add(P(box((S(.0), yb + S(.011), S(.071)), (S(.014), S(.012), S(.004)))), 'brass', hd)   # buckle


def fur_collar(R, M):
    """Thick upright fur collar: it rises round the neck, rolls over at the top and drapes only a little onto the shoulders (open at the throat, no shoulder shelf)."""
    u = R.u; Hs = R.Hs; wm = ('d', ['chest', 'neck'], 3, .03)
    rings = [(0, Hs + u(.07), -u(.01), u(.047), u(.045)), (0, Hs + u(.066), -u(.012), u(.06), u(.056)), (0, Hs + u(.04), -u(.014), u(.078), u(.066)), (0, Hs + u(.012), -u(.014), u(.094), u(.076)), (0, Hs - u(.004), -u(.014), u(.1), u(.08))]
    def tuft(q):
        th = math.atan2(q.x, q.z + u(.012)); k = 1 + .06 * math.sin(th * 13) + .04 * math.sin(th * 27 + q.y * 90); q.x *= k; q.z = (q.z + u(.012)) * k - u(.012); return q
    M.add(sculpt(loft(rings, 22, caps=False, pw=2.2), tuft), 'fur', wm, cull=lambda c: c.z > u(.034) and abs(c.x) < u(.026) and c.y > Hs + u(.02))


def tac_vest(R, M, C):
    """Belted tactical vest under the duster: two broad armour plates with a raised edge, and a row of ammo pouches below."""
    u = R.u; Hs, Hh = R.Hs, R.Hh; wc = ('d', ['chest', 'spine'], 3, .03)
    def sz(x, y):
        rx, rz = K.prof_at(K.TORSO, (y - Hh) / u(1)); s = max(0.0, 1 - (x / u(rx)) ** 2); return u(rz) * math.sqrt(s)
    for sd in (-1, 1):
        x = sd * u(.036); y = Hs - u(.095)
        M.add(box((x, y, sz(x, y) + u(.008)), (u(.038), u(.09), u(.01))), 'vest_plate', wc); M.add(box((x, y, sz(x, y) + u(.0125)), (u(.03), u(.078), u(.003))), 'leather_dark', wc)
        M.add(box((x, Hs - u(.17), sz(x, Hs - u(.17)) + u(.01)), (u(.03), u(.028), u(.016))), 'leather', wc); M.add(box((x, Hs - u(.157), sz(x, Hs - u(.157)) + u(.012)), (u(.032), u(.006), u(.018))), 'leather_dark', wc)


def knee_pads(R, M):
    """Flat dark-iron knee plates with a burnt-orange rim, strapped over the boot top."""
    u = R.u
    for sd, S in ((-1, 'R'), (1, 'L')):
        x0 = sd * R.hw; tw = ('d', ['thigh_' + S, 'shin_' + S], 3, .02); y = R.Hh - R.L1 + u(.004)
        M.add(ellipsoid((x0, y, u(.043)), (u(.035), u(.04), u(.013)), 10, 5), 'armor', tw)
        M.add(loft([(x0, y - u(.004), u(.044), u(.0345), u(.0125)), (x0, y + u(.004), u(.044), u(.0345), u(.0125))], 12, ax='z'), 'armor_edge', tw)
        M.add(loft([(x0, R.Hh - R.L1 - u(.04), 0, u(.0545), u(.053)), (x0, R.Hh - R.L1 - u(.058), 0, u(.0535), u(.052))], 12), 'leather_dark', ('rigid', 'shin_' + S))


def boot_straps(R, M):
    """Two buckled leather straps round each boot shaft."""
    u = R.u
    for sd, S in ((-1, 'R'), (1, 'L')):
        x0 = sd * R.hw; bw = ('rigid', 'shin_' + S)
        for dy in (.1, .185):
            y = R.ank + u(dy); r = .048 + .0015 * dy * 10
            M.add(loft([(x0, y - u(.009), 0, u(r + .0035), u(r + .0035)), (x0, y + u(.009), 0, u(r + .0035), u(r + .0035))], 12), 'leather_dark', bw)
            M.add(box((x0 + sd * u(r + .0065), y, u(.012)), (u(.007), u(.016), u(.014))), 'steel', bw)


def heavy_belt(R, M):
    """Wide gun belt with a steel buckle and drop-leg ammo pouches strapped round each thigh."""
    u = R.u; Hh = R.Hh; hb = ('rigid', 'hips')
    M.add(loft([(0, Hh - u(.008), 0, u(.105), u(.083)), (0, Hh + u(.022), 0, u(.102), u(.081))], 18), 'leather_dark', hb); M.add(box((0, Hh + u(.007), u(.085)), (u(.03), u(.03), u(.012))), 'steel', hb)
    for sd, S in ((-1, 'R'), (1, 'L')):
        x0 = sd * R.hw; tw = ('d', ['hips', 'thigh_' + S], 3, .02)
        M.add(loft([(x0, Hh - u(.088), 0, u(.0675), u(.065)), (x0, Hh - u(.074), 0, u(.0675), u(.065))], 12), 'leather_dark', tw)
        M.add(box((x0 + sd * u(.066), Hh - u(.08), u(.01)), (u(.018), u(.05), u(.034))), 'leather', tw); M.add(box((x0 + sd * u(.066), Hh - u(.056), u(.01)), (u(.02), u(.012), u(.036))), 'leather_dark', tw)
        M.add(pipe([V(x0 + sd * u(.058), Hh - u(.015), u(.01)), V(x0 + sd * u(.07), Hh - u(.04), u(.012))], u(.0028), 4), 'leather_dark', tw)


# ------------------------------------------------------------------ materials + build
def b_mats(white):
    from wg_common import mat
    for k, v in dict(eye_white=('#f3efe8', .45), pupil=('#0b0a12', .4), lash=('#141018', .6), mouth=('#6e3436', .6), cloth_under=('#a4a8b3', .85)).items(): mat(k, *v)
    mat('catch', '#ffffff', .2, e='#ffffff', ei=1.5); mat('leather_in', '#17151a', .7, two=True); mat('wood', '#5a3a22', .6)
    if white:
        mat('cloth_main', '#eef0f4', .6); mat('cape_out', '#f4f5f8', .62, two=True); mat('lining', '#7c1d36', .65, two=True); mat('vest', '#aeb6c6', .5, .25); mat('drape', '#eef0f4', .7, two=True)
        mat('metal', '#d3d9e6', .24, .92); mat('steel', '#eef1f8', .2, .92); mat('gold', '#c9a65a', .35, .8); mat('accent', '#8c1f3e', .55, two=True); mat('pants_w', '#eceef2', .62); mat('boot_w', '#e6e8ee', .5)
        mat('glove_w', '#f1f2f5', .6); mat('leather_dark', '#17151a', .6); mat('leather', '#3b2a24', .6); mat('cap_white', '#eceef3', .65); mat('cap_visor', '#101014', .22, .1); mat('armor', '#dbe0ec', .24, .9, two=True)
        mat('skin', '#e2c7ac', .66); mat('hair', '#2a2230', .7, two=True); mat('iris', '#5f78c8', .35, e='#5f78c8', ei=.2); mat('brow', '#241c2c', .7); mat('armor_edge', '#8c1f3e', .55)
    else:
        mat('coat', '#2e3035', .85); mat('lining', '#15161a', .85, two=True); mat('vest', '#1d1e22', .75); mat('vest_plate', '#33363c', .45, .35); mat('cloth_dark', '#232428', .85); mat('leather', '#4a3424', .6); mat('leather_dark', '#1d1611', .7)
        mat('metal', '#6c727c', .3, .85); mat('steel', '#a0a8b4', .26, .9); mat('brass', '#c89a3c', .3, .85); mat('gold', '#c89a3c', .3, .85); mat('armor', '#3b3f47', .35, .85, two=True); mat('armor_edge', '#c4561c', .5, .3)
        mat('accent', '#c4561c', .5, .3, two=True); mat('fur', '#5a4636', 1.0, two=True); mat('hat_felt', '#4b4034', .9, two=True); mat('hat_under', '#2a221b', .9, two=True); mat('hat_band', '#8a3b14', .8)
        mat('skin', '#c9a583', .66); mat('hair', '#1a1820', .7, two=True); mat('stubble', '#2a2420', .9, two=True); mat('iris', '#5a6a8a', .35); mat('brow', '#14121a', .7); mat('polymer', '#2c2f2c', .7)


def build(team, export=True, preview_weapon=True):
    import importlib, wg_pose
    col = clean('WG'); H = piece_height('bishop'); hs = (1 / HEADS['bishop']) / .142 * 1.1; white = team == 'white'
    R = Rig(team + '_bishop', H, 1.04 if white else 1.12, .92 if white else 1.04); u = R.u; b_mats(white); saved = list(K.TORSO); K.TORSO[:] = WTORSO if white else BTORSO
    try:
        M = MeshBuilder('body', R)
        if white:   # Silver-Filigree Officer Duelist
            K.LEGK = .94; K.CUFFK = .8; K.PAULK = .6
            C = dict(pants='pants_w', boot='boot_w', cuff='metal', sole='leather_dark', inner='vest', coat='cloth_main', coat_trim='metal', sleeve='cloth_main', cuff_trim='metal', glove='glove_w', gauntlet=True, armor_edge='armor_edge', boot_hi=True, buckle='gold')
            K.legs(R, M, C); K.torso(R, M, C, lambda t: lerp(.36, .9, clamp((t - .0) / .3, 0, 1)), .1); K.ARMK = .9; K.sleeves(R, M, C, 1.1); K.ARMK = 1.0; K.shoulder_yoke(R, M, C)
            y0, S = K.head(R, M, hs, C); F = K.LAST_FACE; K.hair_volume(R, M, y0, S, 'short', length=.1); officer_cap(R, M, y0, S, C)
            officer_collar(R, M, C); K.pauldrons(R, M, C); Q.bracers(R, M, C); filigree(R, M, C); officer_sash(R, M, C); officer_cape(R, M, C)
            L = lambda phi: lerp(u(.22), u(.32), smoothstep((1 - math.cos(phi)) / 2))
            spec = [('tail', 'L', PI - .5, 3), ('tail', 'R', PI + .5, 3), ('skirt', 'L', PI * .5 + .1, 2), ('skirt', 'R', PI * 1.5 - .1, 2), ('fall', 'L', .62, 2), ('fall', 'R', 2 * PI - .62, 2)]
            K.skirt(R, M, None, spec, L, 'cloth_main', 'lining', .3, .09, .5, hem_mat='metal', nu=16, vent=0.0, rscale=1.32, crease=.14)
        else:       # Weathered Cowboy Heavy Enforcer
            K.LEGK = 1.0; K.PAULK = 1.12
            C = dict(pants='cloth_dark', boot='leather_dark', cuff='leather', sole='leather_dark', inner='vest', coat='coat', coat_trim='leather_dark', sleeve='coat', cuff_trim='leather_dark', glove='leather_dark', gauntlet=True, spur=True, buckle='steel', armor_edge='armor_edge')
            K.legs(R, M, C); K.torso(R, M, C, lambda t: lerp(.3, .78, clamp((t - .0) / .3, 0, 1)), .08); K.sleeves(R, M, C, 1.2); K.shoulder_yoke(R, M, C)
            y0, S = K.head(R, M, hs, C, mouth=None); F = K.LAST_FACE; K.hair_volume(R, M, y0, S, 'short', length=.1); RK.stubble_beard(R, M, y0, S, F)
            mx = lambda s: lerp(-S(.011), S(.011), s); M.add(grid(lambda a, b: F.at(mx(a), y0 + S(.029) + b * S(.0012), u(.0009)), 8, 1, V(0, 0, 1)), 'mouth', ('rigid', 'head'))
            weathered_stetson(R, M, y0, S, C); fur_collar(R, M); tac_vest(R, M, C); K.pauldrons(R, M, C); boot_straps(R, M); knee_pads(R, M); heavy_belt(R, M)
            L = lambda phi: lerp(u(.24), u(.34), smoothstep((1 - math.cos(phi)) / 2))
            spec = [('tail', 'L', PI - .45, 3), ('tail', 'R', PI + .45, 3), ('skirt', 'L', PI * .5 + .1, 3), ('skirt', 'R', PI * 1.5 - .1, 3), ('fall', 'L', .7, 2), ('fall', 'R', 2 * PI - .7, 2)]
            K.skirt(R, M, None, spec, L, 'coat', 'lining', .3, .11, .55, hem_mat='leather_dark', nu=24, vent=0.0, rscale=1.22, crease=.16)
        rig = R.armature(col); ob = M.finish(col, rig, rig)
    finally:
        K.TORSO[:] = saved; K.LEGK = 1.0; K.CUFFK = 1.0; K.PAULK = 1.0; K.ARMK = 1.0
    info = {'team': team, 'H': H, 'tris': M.tris(), 'bones': len(R.order), 'preview': None}
    rig['H'] = H; rig['piece'] = 'bishop'; rig['team'] = team; globals()['LAST'] = (R, rig)
    if preview_weapon:
        import wg_weapon_lib as WL; importlib.reload(WL); WL.lib_mats(); wrist = R.Hs - R.AL1 - R.AL2 - u(.03)
        def prev(name, fn, bone, x):
            e = bpy.data.objects.new(name, None); col.objects.link(e); wb = MeshBuilder(name + '_mesh'); fn(wb, lambda k: MeshBuilder('x'), R); wb.finish(col, e)
            wg_pose.attach(e, rig, bone, (x, wrist, 0)); e['preview'] = 1
            for o in e.children: o['preview'] = 1
        prev('preview_weapon_R', WL.officer_saber if white else WL.pump_gun, 'hand_R', -R.sw); info['preview'] = True
    import wg_toon; info.update(wg_toon.prepare(rig))   # smooth-by-angle normals, anime face normals, inverted-hull ink outline (all travel in the .glb)
    if export:
        out = os.path.join(ROOT, 'play', 'models', 'western', '%s_bishop.glb' % team); os.makedirs(os.path.dirname(out), exist_ok=True)
        for o in bpy.data.objects: o.select_set(False)
        for o in bpy.data.objects:
            if o.type in ('ARMATURE', 'MESH', 'EMPTY') and not o.get('preview') and not (o.parent and o.parent.get('preview')): o.select_set(True)
        bpy.context.view_layer.objects.active = rig
        bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_skins=True, export_animations=False, export_extras=True, export_cameras=False, export_lights=False, export_all_influences=False)
        info['glb'] = out; info['kb'] = round(os.path.getsize(out) / 1024, 1)
    return info
