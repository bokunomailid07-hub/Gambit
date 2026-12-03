"""Void Gambit - the roster weapon library (play/models/western/weapons.glb), built with the hard-surface helpers of wg_weapons.py.

Authored at unit height (u(n) = n); the game scales each weapon by its piece height H. Frame (three space): +z = blade / barrel, +y = up, x = across.
Origin = the pivot the game's pose tables move; a 'grip' empty marks where the right hand closes (and 'gripL' the support hand).
Sub-nodes the game animates: shotgun 'pump', katana 'blade' / 'saya'. Materials 'accent' / 'accent_two' / 'glow' are recoloured per character in the game.
"""
import math
from mathutils import Vector
from wg_common import V, PI, lerp, clamp, mat, loft, ellipsoid, box, pipe, grid, Part, rotz
from wg_weapons import rings, strip, slab, ring_loop


def lib_mats():
    mat('steel', '#d9dee7', .2, .9); mat('steel_edge', '#f6f8fc', .1, .95); mat('steel_dark', '#8d96a6', .32, .9); mat('hamon', '#f2efe6', .32, .5)
    mat('blued', '#2c323d', .32, .85); mat('parker', '#4a4e52', .55, .7); mat('brass', '#d6a23c', .28, .85); mat('gilt', '#d2ad5c', .3, .85); mat('bronze', '#b8803a', .32, .85)
    mat('iron', '#2e2b29', .45, .7); mat('wood', '#6e4326', .55); mat('wood_b', '#8a5a2e', .5); mat('polymer', '#30332d', .72); mat('rubber', '#141414', .9)
    mat('grip_wrap', '#241a15', .78); mat('ito', '#17131c', .7); mat('same', '#e6dfcd', .6); mat('lacquer', '#141015', .15, .1)
    mat('horn', '#e9e2d0', .35); mat('bore', '#060608', .9); mat('lens', '#13324a', .05, .6, e='#4fd0ff', ei=.25); mat('shell', '#a3221b', .5); mat('leather', '#5a3b24', .65)
    mat('carbon', '#1b1c20', .35, .4); mat('string', '#efe8d0', .5, two=True); mat('accent', '#8a8a8a', .55); mat('accent_two', '#8a8a8a', .6, two=True); mat('glow', '#8a8a8a', .3, e='#8a8a8a', ei=1.2)


class _Unit:
    u = staticmethod(lambda n: n)


def tube(M, m, z0, z1, r0, r1=None, y=0.0, x=0.0, seg=12, smooth=True):
    r1 = r0 if r1 is None else r1; M.add(loft([(x, y, z0, r0, r0), (x, y, z1, r1, r1)], seg, ax='z', smooth=smooth), m)


def rod_x(M, m, c, r, hx, seg=8):
    M.add(loft([(c[0] - hx, c[1], c[2], r, r), (c[0] + hx, c[1], c[2], r, r)], seg, ax='x'), m)


def trigger(M, z, y, guard='blued', trig='steel', s=1.0):
    """Trigger guard loop below the receiver (front at z, top at y) and a curved trigger blade inside it."""
    g = [V(0, y, z), V(0, y - .018 * s, z - .002 * s), V(0, y - .026 * s, z - .014 * s), V(0, y - .026 * s, z - .03 * s), V(0, y - .016 * s, z - .042 * s), V(0, y, z - .044 * s)]
    M.add(pipe(g, .0028 * s, 6), guard); M.add(pipe([V(0, y, z - .016 * s), V(0, y - .01 * s, z - .014 * s), V(0, y - .017 * s, z - .019 * s)], .0019 * s, 5), trig)


def pgrip(M, m, hx=.0135, dy=0.0):
    """Pistol grip centred on the hand (origin), raked back."""
    M.add(slab([(-.022, .03 + dy), (.014, .03 + dy), (.006, -.012 + dy), (-.004, -.052 + dy), (-.03, -.052 + dy), (-.03, -.012 + dy)], hx, .003), m)


def blade_strips(M, rows, groups, outward=None):
    out = outward or (lambda c: V(c.x, c.y, 0))
    for cols, m in groups: M.add(strip(rows, cols, out), m)


def diamond_wrap(M, z0, z1, rx, ry, turns, m='ito', r=.0026):
    """Tsuka-ito: two opposite helices pairs over the ray-skin core, crossing into the classic diamond pattern."""
    for hand in (1, -1):
        for ph in (0, PI):
            pts = []
            for i in range(25):
                a = i / 24; th = ph + hand * a * 2 * PI * turns; pts.append(V(math.cos(th) * rx, math.sin(th) * ry, lerp(z0, z1, a)))
            M.add(pipe(pts, r, 3), m)


# ---------------------------------------------------------------- Black Queen: tactical marksman rifle
def sniper(M, S, R):
    u = R.u; yb = u(.056)
    pgrip(M, 'polymer')
    M.add(slab([(-u(.04), u(.03)), (u(.125), u(.03)), (u(.125), u(.07)), (u(.11), u(.076)), (-u(.03), u(.077)), (-u(.04), u(.07))], u(.0165), u(.0035)), 'blued')   # receiver
    M.add(slab([(-u(.04), u(.012)), (-u(.04), u(.07)), (-u(.12), u(.06)), (-u(.2), u(.064)), (-u(.262), u(.06)), (-u(.262), -u(.07)), (-u(.215), -u(.07)), (-u(.12), -u(.012))], u(.016), u(.004)), 'polymer')   # stock
    M.add(slab([(-u(.205), u(.062)), (-u(.11), u(.058)), (-u(.11), u(.076)), (-u(.2), u(.08))], u(.012), u(.003)), 'polymer')   # cheek riser
    M.add(slab([(-u(.274), -u(.072)), (-u(.262), -u(.072)), (-u(.262), u(.062)), (-u(.274), u(.06))], u(.0175), u(.003)), 'rubber')   # butt pad
    M.add(slab([(u(.048), u(.03)), (u(.088), u(.03)), (u(.093), -u(.036)), (u(.056), -u(.04))], u(.012), u(.002)), 'blued')
    M.add(slab([(u(.054), -u(.036)), (u(.096), -u(.033)), (u(.095), -u(.044)), (u(.052), -u(.047))], u(.0135), u(.002)), 'parker')   # magazine + floor plate
    trigger(M, u(.04), u(.03))
    M.add(slab([(u(.105), u(.024)), (u(.31), u(.03)), (u(.31), u(.074)), (u(.105), u(.078))], u(.021), u(.005)), 'polymer')   # forend / chassis
    M.add(slab([(-u(.03), u(.077)), (u(.3), u(.077)), (u(.3), u(.084)), (-u(.03), u(.084))], u(.009), u(.0015)), 'blued')     # top rail
    for k in range(13): M.add(box((0, u(.0855), u(.0 + k * .022)), (u(.02), u(.004), u(.008))), 'blued')
    M.add(loft([(0, yb, u(.12), u(.0125), u(.0125)), (0, yb, u(.3), u(.0115), u(.0115)), (0, yb, u(.47), u(.0098), u(.0098))], 12, ax='z'), 'blued')   # heavy barrel
    M.add(slab([(u(.468), yb - u(.014)), (u(.508), yb - u(.014)), (u(.508), yb + u(.014)), (u(.468), yb + u(.014))], u(.015), u(.003)), 'parker')   # muzzle brake
    for z in (u(.478), u(.494)): M.add(box((0, yb, z), (u(.034), u(.016), u(.007))), 'bore')
    tube(M, 'bore', u(.506), u(.5095), u(.006), y=yb, seg=8)
    M.add(pipe([V(-u(.017), u(.06), u(.012)), V(-u(.038), u(.052), u(.004)), V(-u(.046), u(.044), -u(.004))], u(.004), 6), 'steel')
    M.add(ellipsoid((-u(.048), u(.042), -u(.006)), (u(.009), u(.009), u(.009)), 8, 5), 'polymer')   # bolt + knob
    ys = u(.118)   # scope
    M.add(loft([(0, ys, -u(.072), u(.019), u(.019)), (0, ys, -u(.045), u(.019), u(.019)), (0, ys, -u(.03), u(.0145), u(.0145)), (0, ys, u(.12), u(.0145), u(.0145)), (0, ys, u(.145), u(.025), u(.025)), (0, ys, u(.175), u(.025), u(.025))], 16, ax='z'), 'blued')
    tube(M, 'lens', u(.174), u(.177), u(.021), y=ys, seg=14); tube(M, 'lens', -u(.074), -u(.071), u(.015), y=ys, seg=12)
    M.add(loft([(0, ys + u(.012), u(.04), u(.009), u(.009)), (0, ys + u(.032), u(.04), u(.009), u(.009))], 10, ax='y'), 'parker')
    M.add(loft([(-u(.012), ys, u(.04), u(.008), u(.008)), (-u(.03), ys, u(.04), u(.008), u(.008))], 10, ax='x'), 'parker')   # turrets
    for z in (u(.0), u(.09)):
        tube(M, 'parker', z - u(.007), z + u(.007), u(.018), y=ys, seg=12); M.add(box((0, (ys + u(.084)) / 2, z), (u(.014), ys - u(.084), u(.012))), 'parker')
    for sd in (-1, 1): M.add(pipe([V(sd * u(.012), u(.026), u(.29)), V(sd * u(.014), u(.022), u(.2)), V(sd * u(.016), u(.02), u(.15))], u(.0035), 5), 'blued')   # folded bipod
    return {'grip': (0, 0, 0), 'gripL': (0, u(.026), u(.2)), 'muzzle': (0, yb, u(.51)), 'tip': (0, yb, u(.51)), 'base': (0, yb, u(.12)), 'eject': (-u(.02), u(.06), u(.04))}


# ---------------------------------------------------------------- Black Rook: pump-action tactical shotgun (heat-shielded barrel, side-saddle shells)
def shotgun(M, S, R):
    u = R.u; yb = u(.072); ym = u(.042)
    pgrip(M, 'polymer', .0145)
    M.add(slab([(-u(.035), u(.03)), (u(.135), u(.03)), (u(.135), u(.088)), (u(.12), u(.094)), (-u(.025), u(.094)), (-u(.035), u(.085))], u(.019), u(.004)), 'blued')   # receiver
    M.add(box((-u(.0195), u(.07), u(.06)), (u(.002), u(.02), u(.05))), 'bore')   # ejection port
    M.add(slab([(u(.0), u(.04)), (u(.08), u(.04)), (u(.08), u(.088)), (u(.0), u(.088))], u(.003), u(.001), x0=u(.022)), 'polymer')   # side-saddle
    for k in range(3):
        y = u(.05 + .015 * k)
        M.add(loft([(u(.026), y, u(.008), u(.0068), u(.0068)), (u(.026), y, u(.066), u(.0068), u(.0068))], 8, ax='z'), 'shell')
        M.add(loft([(u(.026), y, u(.002), u(.0072), u(.0072)), (u(.026), y, u(.01), u(.0072), u(.0072))], 8, ax='z'), 'brass')
    trigger(M, u(.042), u(.03), s=1.1)
    tube(M, 'blued', -u(.175), -u(.035), u(.013), y=u(.072), seg=10)   # buffer tube
    M.add(slab([(-u(.12), u(.09)), (-u(.12), u(.05)), (-u(.25), -u(.035)), (-u(.262), -u(.035)), (-u(.262), u(.098)), (-u(.2), u(.098))], u(.018), u(.004)), 'polymer')   # stock
    M.add(slab([(-u(.274), -u(.037)), (-u(.262), -u(.037)), (-u(.262), u(.1)), (-u(.274), u(.098))], u(.019), u(.003)), 'rubber')
    tube(M, 'blued', u(.13), u(.485), u(.0125), y=yb, seg=12)   # barrel
    M.add(loft([(0, yb, u(.13), u(.0185), u(.0185)), (0, yb, u(.15), u(.019), u(.019)), (0, yb, u(.36), u(.019), u(.019)), (0, yb, u(.375), u(.0165), u(.0165))], 10, ax='z', smooth=False), 'parker')   # heat shield
    for k in range(6):
        z = u(.17 + .032 * k)
        for a in (-.9, 0, .9): M.add(box((math.sin(a) * u(.0192), yb + math.cos(a) * u(.0192), z), (u(.008), u(.008), u(.014)), rotz(-a)), 'bore')   # vent holes
    tube(M, 'blued', u(.13), u(.43), u(.0115), y=ym, seg=10); tube(M, 'steel', u(.43), u(.448), u(.0128), y=ym, seg=10)   # magazine tube + cap
    M.add(box((0, (yb + ym) / 2, u(.44)), (u(.012), yb - ym, u(.014))), 'blued')   # barrel clamp
    tube(M, 'bore', u(.484), u(.4865), u(.0095), y=yb, seg=10); M.add(ellipsoid((0, yb + u(.014), u(.478)), (u(.003), u(.003), u(.003)), 6, 4), 'brass')
    M.add(slab([(u(.0), u(.094)), (u(.02), u(.094)), (u(.018), u(.11)), (u(.004), u(.11))], u(.012), u(.002)), 'blued')   # ghost-ring rear sight
    P = S('pump'); rws = []
    for k in range(13):
        z = lerp(-u(.055), u(.055), k / 12); r = u(.0235) if k % 2 == 0 else u(.0205)
        if k in (0, 12): r = u(.019)
        rws.append((0, 0, z, r, r * .9))
    P.add(loft(rws, 10, ax='z', smooth=False), 'polymer')
    return {'grip': (0, 0, 0), 'gripL': (0, ym, u(.22)), 'muzzle': (0, yb, u(.488)), 'tip': (0, yb, u(.488)), 'base': (0, yb, u(.13)), 'eject': (-u(.022), u(.07), u(.06))}


# ---------------------------------------------------------------- Black Bishop: brass-and-steel precision lever carbine
def carbine(M, S, R):
    u = R.u; yb = u(.026); ym = u(.006)
    M.add(slab([(u(.0), -u(.022)), (u(.104), -u(.018)), (u(.104), u(.042)), (u(.012), u(.046)), (-u(.004), u(.036))], u(.0145), u(.0035)), 'brass')   # receiver
    for z, y in ((u(.03), u(.02)), (u(.075), u(.02)), (u(.05), -u(.006))): rod_x(M, 'steel', (0, y, z), u(.0035), u(.0158))
    M.add(slab([(-u(.003), u(.036)), (u(.01), u(.04)), (u(.004), u(.058)), (-u(.012), u(.06)), (-u(.008), u(.05))], u(.0042), u(.0012)), 'blued')   # hammer
    M.add(pipe([V(0, -u(.02), u(.075)), V(0, -u(.042), u(.07)), V(0, -u(.058), u(.045)), V(0, -u(.055), u(.0)), V(0, -u(.04), -u(.035)), V(0, -u(.03), -u(.048)), V(0, -u(.018), -u(.04))], u(.0034), 6), 'blued')   # lever loop
    M.add(pipe([V(0, -u(.018), u(.03)), V(0, -u(.03), u(.028)), V(0, -u(.034), u(.022))], u(.002), 5), 'steel')
    M.add(slab([(-u(.004), u(.036)), (-u(.004), -u(.02)), (-u(.06), -u(.034)), (-u(.15), -u(.06)), (-u(.255), -u(.09)), (-u(.255), u(.04)), (-u(.15), u(.04)), (-u(.05), u(.036))], u(.0155), u(.004)), 'wood')   # buttstock
    M.add(slab([(-u(.266), -u(.092)), (-u(.255), -u(.092)), (-u(.255), u(.042)), (-u(.266), u(.04))], u(.0165), u(.003)), 'brass')   # buttplate
    M.add(loft([(0, yb, u(.104), u(.0118), u(.0118)), (0, yb, u(.46), u(.0104), u(.0104))], 8, ax='z', pw=2.6, rot=PI / 8, smooth=False), 'blued')   # octagon barrel
    tube(M, 'blued', u(.104), u(.42), u(.0085), y=ym, seg=8); tube(M, 'bore', u(.459), u(.4615), u(.0058), y=yb, seg=8)
    M.add(slab([(u(.104), -u(.006)), (u(.29), -u(.004)), (u(.3), u(.012)), (u(.29), u(.032)), (u(.104), u(.034))], u(.0135), u(.0035)), 'wood')   # forend
    for z in (u(.29), u(.4)): M.add(loft([(0, (yb + ym) / 2, z - u(.007), u(.0145), u(.024)), (0, (yb + ym) / 2, z + u(.007), u(.0145), u(.024))], 12, ax='z', smooth=False), 'brass')   # barrel bands
    M.add(slab([(u(.444), yb + u(.008)), (u(.456), yb + u(.008)), (u(.454), yb + u(.018)), (u(.447), yb + u(.018))], u(.0015), u(.0005)), 'brass')
    yt = u(.068)   # long brass telescopic sight on steel mounts
    M.add(loft([(0, yt, -u(.06), u(.0105), u(.0105)), (0, yt, -u(.035), u(.0075), u(.0075)), (0, yt, u(.27), u(.0075), u(.0075)), (0, yt, u(.3), u(.011), u(.011))], 12, ax='z'), 'brass')
    tube(M, 'lens', u(.299), u(.301), u(.0095), y=yt, seg=10)
    for z in (u(.02), u(.2)): M.add(box((0, (yt + yb) / 2, z), (u(.008), yt - yb, u(.01))), 'steel'); tube(M, 'steel', z - u(.006), z + u(.006), u(.0098), y=yt, seg=10)
    return {'grip': (0, 0, 0), 'gripL': (0, u(.006), u(.2)), 'muzzle': (0, yb, u(.462)), 'tip': (0, yb, u(.462)), 'base': (0, yb, u(.104)), 'eject': (-u(.02), u(.03), u(.05))}


# ---------------------------------------------------------------- Black Knight: rotary drum launcher (pivot = tube axis on the shoulder, hand .16 below)
def launcher(M, S, R):
    u = R.u; yc = -u(.048); Rc = u(.072); rc = u(.047)
    M.add(loft([(0, 0, u(.105), u(.03), u(.03)), (0, 0, u(.37), u(.03), u(.03)), (0, 0, u(.38), u(.034), u(.034)), (0, 0, u(.42), u(.034), u(.034))], 14, ax='z'), 'blued')   # tube
    for k in range(7): z = u(.14 + .03 * k); tube(M, 'polymer', z, z + u(.016), u(.034), seg=14, smooth=False)   # ribbed sleeve
    tube(M, 'bore', u(.419), u(.4215), u(.023), seg=12)
    def flute(t): return 1 - .12 * max(0.0, math.cos(6 * (t - PI / 2) - PI)) ** 4
    rws = [ring_loop((0, yc, z), Rc * s, Rc * s, 24, fn=flute if fl else None) for z, s, fl in ((-u(.012), .9, 0), (-u(.004), 1, 0), (u(.012), 1, 1), (u(.085), 1, 1), (u(.1), 1, 0), (u(.108), .9, 0))]
    M.add(rings(rws, True), 'blued')
    for k in range(6):
        t = PI / 2 + k * PI / 3; cx, cy = math.cos(t) * rc, yc + math.sin(t) * rc
        M.add(loft([(cx, cy, u(.107), u(.019), u(.019)), (cx, cy, u(.112), u(.017), u(.017))], 10, ax='z'), 'brass'); M.add(ellipsoid((cx, cy, u(.112)), (u(.0125), u(.0125), u(.008)), 8, 4), 'accent')
    M.add(slab([(-u(.03), -u(.13)), (-u(.012), -u(.13)), (-u(.012), u(.035)), (-u(.03), u(.035))], u(.028), u(.004)), 'parker')   # rear plate
    M.add(slab([(u(.11), -u(.06)), (u(.125), -u(.06)), (u(.125), u(.035)), (u(.11), u(.035))], u(.026), u(.004)), 'parker')    # front plate
    rod_x(M, 'steel', (0, yc, u(.117)), u(.009), u(.004)); tube(M, 'steel', -u(.012), u(.11), u(.007), y=yc, seg=8)   # axle
    M.add(slab([(-u(.03), u(.035)), (u(.3), u(.035)), (u(.3), u(.044)), (-u(.03), u(.044))], u(.01), u(.002)), 'blued')     # top rail
    M.add(slab([(u(.02), u(.044)), (u(.075), u(.044)), (u(.072), u(.078)), (u(.03), u(.082))], u(.016), u(.003)), 'polymer'); tube(M, 'lens', u(.074), u(.076), u(.012), y=u(.063), seg=10)   # reflex sight
    M.add(slab([(-u(.012), -u(.112)), (u(.02), -u(.112)), (u(.014), -u(.15)), (u(.004), -u(.2)), (-u(.024), -u(.2)), (-u(.02), -u(.15))], u(.015), u(.003)), 'polymer')   # pistol grip (hand at y -.16)
    trigger(M, u(.04), -u(.112), s=1.2)
    M.add(slab([(u(.155), -u(.03)), (u(.19), -u(.03)), (u(.188), -u(.15)), (u(.158), -u(.15))], u(.014), u(.003)), 'polymer')   # vertical foregrip
    M.add(pipe([V(0, -u(.02), -u(.03)), V(0, -u(.035), -u(.16)), V(0, -u(.05), -u(.27))], u(.009), 6), 'blued'); M.add(pipe([V(0, -u(.12), -u(.03)), V(0, -u(.1), -u(.27))], u(.007), 6), 'blued')   # skeleton stock
    M.add(slab([(-u(.282), -u(.13)), (-u(.268), -u(.13)), (-u(.268), u(.0)), (-u(.282), u(.0))], u(.022), u(.004)), 'rubber')
    return {'grip': (0, -u(.16), 0), 'gripL': (0, -u(.11), u(.172)), 'muzzle': (0, 0, u(.425)), 'tip': (0, 0, u(.425)), 'base': (0, 0, u(.11)), 'back': (0, 0, -u(.28)), 'eject': (0, yc, u(.05))}


# ---------------------------------------------------------------- Black Pawn: Thompson SMG with a 50-round drum
def tommy(M, S, R):
    u = R.u; yb = u(.058)
    M.add(slab([(-u(.02), u(.032)), (u(.014), u(.032)), (u(.008), -u(.01)), (-u(.002), -u(.05)), (-u(.028), -u(.05)), (-u(.03), -u(.01))], u(.0135), u(.0035)), 'wood')   # rear pistol grip
    M.add(slab([(-u(.04), u(.032)), (u(.15), u(.032)), (u(.15), u(.074)), (u(.13), u(.082)), (-u(.03), u(.082)), (-u(.04), u(.074))], u(.0158), u(.004)), 'blued')   # receiver
    M.add(ellipsoid((0, u(.086), u(.06)), (u(.006), u(.006), u(.006)), 8, 4), 'steel'); M.add(box((-u(.016), u(.064), u(.06)), (u(.002), u(.014), u(.04))), 'bore')
    trigger(M, u(.04), u(.032), s=1.05)
    tube(M, 'blued', u(.15), u(.3), u(.0095), y=yb, seg=10)
    for k in range(11): z = u(.158 + .012 * k); M.add(loft([(0, yb, z, u(.0165), u(.0165)), (0, yb, z + u(.0045), u(.0165), u(.0165))], 12, ax='z', smooth=False), 'blued')   # cooling fins
    M.add(slab([(u(.296), yb - u(.012)), (u(.342), yb - u(.012)), (u(.342), yb + u(.013)), (u(.296), yb + u(.013))], u(.0125), u(.003)), 'parker')   # Cutts compensator
    for z in (u(.308), u(.32), u(.332)): M.add(box((0, yb + u(.0125), z), (u(.016), u(.003), u(.004))), 'bore')
    tube(M, 'bore', u(.341), u(.3435), u(.0055), y=yb, seg=8)
    M.add(slab([(u(.326), yb + u(.012)), (u(.336), yb + u(.012)), (u(.334), yb + u(.022)), (u(.328), yb + u(.022))], u(.0016), u(.0005)), 'steel')
    fg = [(u(.16), u(.03)), (u(.188), u(.03)), (u(.192), u(.012)), (u(.186), u(.0)), (u(.192), -u(.014)), (u(.186), -u(.026)), (u(.19), -u(.04)), (u(.182), -u(.054)), (u(.162), -u(.054)), (u(.158), -u(.01))]
    M.add(slab(fg, u(.013), u(.0035)), 'wood')   # finger-grooved foregrip
    dz, dy = u(.09), -u(.032)   # drum magazine
    M.add(loft([(-u(.017), dy, dz, u(.056), u(.056)), (-u(.014), dy, dz, u(.062), u(.062)), (u(.014), dy, dz, u(.062), u(.062)), (u(.017), dy, dz, u(.056), u(.056))], 24, ax='x', smooth=False), 'blued')
    for sd in (-1, 1): M.add(loft([(sd * u(.017), dy, dz, u(.03), u(.03)), (sd * u(.021), dy, dz, u(.022), u(.022))], 14, ax='x', smooth=False), 'parker')
    rod_x(M, 'brass', (u(.024), dy, dz), u(.008), u(.004)); M.add(box((u(.028), dy, dz), (u(.004), u(.026), u(.006))), 'brass')   # winding key
    M.add(slab([(-u(.04), u(.074)), (-u(.04), u(.03)), (-u(.12), u(.008)), (-u(.25), -u(.03)), (-u(.258), -u(.03)), (-u(.258), u(.07)), (-u(.12), u(.074))], u(.0155), u(.004)), 'wood')   # buttstock
    M.add(slab([(-u(.268), -u(.032)), (-u(.258), -u(.032)), (-u(.258), u(.072)), (-u(.268), u(.07))], u(.0165), u(.003)), 'parker')
    return {'grip': (0, 0, 0), 'gripL': (0, -u(.012), u(.175)), 'muzzle': (0, yb, u(.345)), 'tip': (0, yb, u(.345)), 'base': (0, yb, u(.15)), 'eject': (-u(.02), u(.064), u(.06))}


# ---------------------------------------------------------------- blades
def curved_blade(M, L, z0, w0, t0, curve, tip=.14, hamon=False, flat_tip=False):
    """Single-edged blade (saber / katana / wakizashi / ninjato): width along y (edge -y), thickness along x; the spine is concave so the tip rises.
    Section: edge, hamon line, shinogi, spine shoulder, spine ridge (mirrored). Returns the tip position."""
    rows = []; N = 16
    for i in range(N + 1):
        s = i / N; z = z0 + L * s; yc = curve * L * s * s; w = w0 * lerp(1, .78, s); t = t0 * lerp(1, .55, s)
        if s > 1 - tip:
            q = (s - (1 - tip)) / tip; w *= max(.03, 1 - q ** (1.0 if flat_tip else 1.6)); yc += w0 * .3 * q; t *= max(.2, 1 - q * .8)
        hy = -.22 * w + (.06 * w * math.sin(s * 47) if hamon else 0)
        R_ = [(0, -.56 * w), (.5 * t, hy), (.95 * t, .05 * w), (.72 * t, .36 * w), (0, .44 * w)]
        loop = R_ + [(-x, y) for x, y in reversed(R_[1:-1])]
        rows.append([V(x, yc + y, z) for x, y in loop])
    out = lambda c: V(c.x, 0, 0) if abs(c.x) > 1e-6 else V(0, 1, 0)
    blade_strips(M, rows, [([7, 0, 1], 'hamon' if hamon else 'steel_edge'), ([1, 2], 'steel'), ([6, 7], 'steel'), ([2, 3], 'steel_dark' if hamon else 'steel'), ([5, 6], 'steel_dark' if hamon else 'steel'), ([3, 4, 5], 'steel')], out)
    return (0, curve * L + w0 * .3, z0 + L)


def straight_blade(M, L, z0, w_fn, t0):
    """Double-edged straight blade (xiphos / dagger): width along x, a raised midrib, bright edge bevels."""
    rows = []
    for i in range(17):
        s = i / 16; w = w_fn(s); t = t0 * lerp(1, .5, s) * (1 if s < .9 else max(.15, (1 - s) / .1))
        R_ = [(w, 0), (.55 * w, .55 * t), (.15 * w, .85 * t), (0, t)]
        top = R_ + [(-x, y) for x, y in reversed(R_[:-1])]; loop = top + [(x, -y) for x, y in reversed(top[1:-1])]
        rows.append([V(x, y, z0 + L * s) for x, y in loop])
    blade_strips(M, rows, [([11, 0, 1], 'steel_edge'), ([5, 6, 7], 'steel_edge'), ([1, 2, 3, 4, 5], 'steel'), ([7, 8, 9, 10, 11], 'steel')])
    return (0, 0, z0 + L)


def saber(M, S, R):
    """Toledo saber / cutlass: broad curved single-edged blade, brass swept guard with knuckle bow and shell, wire-wrapped grip, backstrap pommel."""
    u = R.u; tip = curved_blade(M, u(.56), u(.03), u(.034), u(.0062), .1, tip=.16)
    M.add(loft([(0, 0, -u(.088), u(.0105), u(.0125)), (0, 0, -u(.04), u(.0125), u(.014)), (0, 0, u(.012), u(.011), u(.0125))], 8, ax='z', smooth=False), 'grip_wrap')
    hel = [V(math.cos(a / 30 * 2 * PI * 5) * u(.0122), math.sin(a / 30 * 2 * PI * 5) * u(.0138), lerp(u(.008), -u(.084), a / 30)) for a in range(31)]; M.add(pipe(hel, u(.0016), 3), 'brass')
    M.add(box((0, 0, u(.022)), (u(.024), u(.05), u(.014))), 'brass')                                                   # quillon block
    M.add(pipe([V(0, u(.022), u(.022)), V(0, u(.038), u(.026)), V(0, u(.046), u(.012)), V(0, u(.04), u(.002))], u(.0038), 6), 'brass')   # rear quillon curl
    M.add(pipe([V(0, -u(.024), u(.024)), V(0, -u(.05), u(.012)), V(0, -u(.056), -u(.03)), V(0, -u(.042), -u(.075)), V(0, -u(.014), -u(.096))], u(.0042), 6), 'brass')   # knuckle bow
    M.add(ellipsoid((0, -u(.018), u(.03)), (u(.036), u(.032), u(.006)), 14, 5), 'brass')                                 # shell plate
    M.add(ellipsoid((0, -u(.002), -u(.095)), (u(.012), u(.016), u(.012)), 10, 5), 'brass')                              # backstrap pommel cap
    return {'grip': (0, 0, 0), 'tip': tip, 'muzzle': tip, 'base': (0, 0, u(.04))}


def parry_dagger(M, S, R):
    u = R.u; tip = straight_blade(M, u(.17), u(.016), lambda s: u(.015) * (1 - .45 * s) if s < .86 else u(.015) * .55 * (1 - (s - .86) / .14), u(.0045))
    tube(M, 'grip_wrap', -u(.068), u(.006), u(.0095), seg=8, smooth=False)
    M.add(loft([(-u(.058), 0, u(.012), u(.004), u(.004)), (u(.058), 0, u(.012), u(.004), u(.004))], 8, ax='x'), 'brass')
    for sd in (-1, 1): M.add(ellipsoid((sd * u(.06), 0, u(.012)), (u(.007), u(.007), u(.007)), 8, 4), 'brass')
    M.add(pipe([V(0, u(.006), u(.012)), V(0, u(.022), u(.012)), V(0, u(.026), u(.0)), V(0, u(.014), -u(.004))], u(.0026), 5), 'brass')   # side ring
    M.add(ellipsoid((0, 0, -u(.076)), (u(.013), u(.013), u(.013)), 10, 5), 'brass')
    return {'grip': (0, 0, 0), 'tip': tip, 'muzzle': tip, 'base': (0, 0, u(.02))}


def xiphos(M, S, R):
    """Leaf-blade hoplite short sword: steel blade with a raised midrib that narrows then swells before the point, bronze hilt."""
    u = R.u
    def wf(s):
        sw = lambda q: .021 - .005 * math.sin(min(1, q / .35) * PI / 2) + .012 * math.sin(clamp((q - .2) / .55, 0, 1) * PI)
        if s <= .74: return u(sw(s))
        q = (s - .74) / .26; return u(sw(.74) * max(.03, math.sqrt(max(0, 1 - q * q)) * (1 - .3 * q)))
    tip = straight_blade(M, u(.42), u(.03), wf, u(.0065))
    M.add(loft([(-u(.05), 0, u(.022), u(.006), u(.009)), (-u(.03), 0, u(.028), u(.008), u(.011)), (u(.03), 0, u(.028), u(.008), u(.011)), (u(.05), 0, u(.022), u(.006), u(.009))], 10, ax='x'), 'bronze')   # curved guard
    M.add(loft([(0, 0, -u(.075), u(.0105), u(.0115)), (0, 0, -u(.035), u(.0128), u(.0135)), (0, 0, u(.018), u(.0105), u(.0115))], 10, ax='z'), 'leather')
    for z in (-u(.02), -u(.05)): tube(M, 'bronze', z - u(.003), z + u(.003), u(.0138), seg=10)
    M.add(loft([(0, -u(.006), -u(.086), u(.02), u(.02)), (0, u(.006), -u(.086), u(.02), u(.02))], 14, ax='y'), 'bronze')   # disc pommel
    return {'grip': (0, 0, 0), 'tip': tip, 'muzzle': tip, 'base': (0, 0, u(.045))}


def aspis(M, S, R):
    """Hoplite aspis: a painted dome with a flat bronze offset rim and rolled lip, a raised bronze boss and a leather porpax armband behind."""
    u = R.u; Rr = u(.175); Rd = u(.14)
    zf = lambda r: u(.045) * max(0.0, 1 - (r / Rd) ** 2)
    M.add(grid(lambda a, b: V(math.cos(a * 2 * PI) * Rd * max(b, 1e-3), math.sin(a * 2 * PI) * Rd * max(b, 1e-3), u(.02) + zf(Rd * b)), 24, 6, V(0, 0, 1), wrap=True), 'accent')
    M.add(grid(lambda a, b: V(math.cos(a * 2 * PI) * lerp(Rd, Rr, b), math.sin(a * 2 * PI) * lerp(Rd, Rr, b), u(.02) - u(.004) * b), 24, 2, V(0, 0, 1), wrap=True, smooth=False), 'bronze')
    M.add(grid(lambda a, b: V(math.cos(a * 2 * PI) * Rr * max(b, 1e-3), math.sin(a * 2 * PI) * Rr * max(b, 1e-3), u(.008) + zf(min(Rd, Rr * b)) * .9), 24, 4, V(0, 0, -1), wrap=True), 'bronze')
    M.add(pipe([V(math.cos(k / 24 * 2 * PI) * Rr, math.sin(k / 24 * 2 * PI) * Rr, u(.014)) for k in range(25)], u(.007), 6), 'bronze')
    M.add(loft([(0, 0, u(.06), u(.034), u(.034)), (0, 0, u(.072), u(.026), u(.026)), (0, 0, u(.078), u(.012), u(.012))], 14, ax='z'), 'bronze')   # boss
    for k in range(8): a = k / 8 * 2 * PI; M.add(ellipsoid((math.cos(a) * u(.157), math.sin(a) * u(.157), u(.019)), (u(.005), u(.005), u(.003)), 6, 3), 'bronze')   # rim rivets
    M.add(box((0, 0, -u(.004)), (u(.03), u(.09), u(.012))), 'leather')   # porpax
    return {'grip': (0, 0, 0), 'tip': (0, 0, u(.08)), 'base': (0, 0, u(.04))}


def _tsuka(M, z0, z1, rx, ry, turns, fit='iron'):
    M.add(loft([(0, 0, z0, rx * .92, ry * .92), (0, 0, (z0 + z1) / 2, rx, ry), (0, 0, z1, rx * .95, ry * .95)], 10, ax='z'), 'same')
    diamond_wrap(M, z1 - .004, z0 + .006, rx * 1.02, ry * 1.02, turns)
    M.add(loft([(0, 0, z0 - .012, rx * .85, ry * .85), (0, 0, z0 - .004, rx * 1.02, ry * 1.02), (0, 0, z0 + .006, rx * 1.02, ry * 1.02)], 10, ax='z', smooth=False), fit)   # kashira
    M.add(loft([(0, 0, z1 - .008, rx * 1.05, ry * 1.05), (0, 0, z1, rx * 1.08, ry * 1.08)], 10, ax='z', smooth=False), fit)                                    # fuchi
    for sd in (-1, 1): M.add(ellipsoid((sd * rx * 1.05, 0, (z0 + z1) / 2), (.003, .007, .012), 6, 3), 'gilt')   # menuki


def katana(M, S, R):
    """Uchigatana: diamond-wrapped tsuka, iron tsuba with gilt seppa, gilt habaki, curved shinogi-zukuri blade with a wavy hamon ('blade' node); black-lacquered
    saya with horn fittings and a sageo cord ('saya' node, shown while sheathed)."""
    u = R.u; L = u(.55); cv = .16
    _tsuka(M, -u(.16), -u(.006), u(.0125), u(.0158), 4)
    M.add(loft([(0, 0, -u(.006), u(.034), u(.038)), (0, 0, u(.004), u(.034), u(.038))], 16, ax='z', smooth=False), 'iron')   # tsuba
    for sd in (-1, 1): M.add(ellipsoid((0, sd * u(.024), -u(.001)), (u(.004), u(.007), u(.006)), 6, 3), 'bore')
    for z in (-u(.009), u(.007)): M.add(loft([(0, 0, z - u(.0015), u(.016), u(.02)), (0, 0, z + u(.0015), u(.016), u(.02))], 12, ax='z'), 'gilt')
    Bl = S('blade'); Bl.add(loft([(0, 0, u(.009), u(.0072), u(.016)), (0, 0, u(.035), u(.0062), u(.0145))], 8, ax='z', smooth=False), 'gilt')   # habaki
    tip = curved_blade(Bl, L, u(.02), u(.0285), u(.0068), cv, tip=.1, hamon=True)
    Sy = S('saya'); rws = []
    for i in range(13):
        s = i / 12; z = u(.009) + (L + u(.03)) * s; yc = cv * L * s * s * .95
        rws.append(ring_loop((0, yc, z), u(.0118) * (1 - .15 * s), u(.021) * (1 - .1 * s), 10))
    Sy.add(rings(rws, True, smooth=True), 'lacquer')
    Sy.add(loft([(0, 0, u(.009), u(.0135), u(.0235)), (0, 0, u(.026), u(.0135), u(.0235))], 10, ax='z', smooth=False), 'horn')   # koiguchi
    ze = u(.009) + L + u(.03); Sy.add(loft([(0, cv * L * .95, ze - u(.016), u(.011), u(.0195)), (0, cv * L * .95, ze + u(.002), u(.0095), u(.017))], 10, ax='z', smooth=False), 'horn')   # kojiri
    Sy.add(ellipsoid((0, -u(.024), u(.07)), (u(.005), u(.007), u(.01)), 6, 3), 'horn')   # kurikata
    Sy.add(pipe([V(0, -u(.03), u(.07)), V(u(.01), -u(.05), u(.09)), V(u(.012), -u(.06), u(.15)), V(u(.006), -u(.05), u(.2))], u(.0032), 4), 'accent')   # sageo
    return {'grip': (0, 0, 0), 'gripL': (0, 0, -u(.11)), 'tip': tip, 'muzzle': tip, 'base': (0, 0, u(.035))}


def ninjato(M, S, R):
    u = R.u; _tsuka(M, -u(.11), -u(.006), u(.0118), u(.0145), 3)
    M.add(box((0, 0, -u(.001)), (u(.05), u(.05), u(.008))), 'iron'); M.add(box((0, 0, -u(.001)), (u(.044), u(.044), u(.0085))), 'bore')
    M.add(loft([(0, 0, u(.003), u(.0068), u(.0145)), (0, 0, u(.022), u(.006), u(.0135))], 8, ax='z', smooth=False), 'iron')
    tip = curved_blade(M, u(.3), u(.012), u(.026), u(.0065), .0, tip=.12, hamon=True, flat_tip=True)
    return {'grip': (0, 0, 0), 'tip': tip, 'muzzle': tip, 'base': (0, 0, u(.03))}


def wakizashi(M, S, R):
    u = R.u; _tsuka(M, -u(.09), -u(.005), u(.011), u(.0138), 3)
    M.add(loft([(0, 0, -u(.005), u(.026), u(.03)), (0, 0, u(.003), u(.026), u(.03))], 14, ax='z', smooth=False), 'iron')
    M.add(loft([(0, 0, u(.003), u(.0062), u(.0135)), (0, 0, u(.02), u(.0055), u(.0125))], 8, ax='z', smooth=False), 'gilt')
    tip = curved_blade(M, u(.26), u(.012), u(.025), u(.0062), .1, tip=.12, hamon=True)
    return {'grip': (0, 0, 0), 'tip': tip, 'muzzle': tip, 'base': (0, 0, u(.03))}


def shinobi_blade(M, S, R, L=.27):
    """Curved shinobi blade / kunai: a short wrapped grip, a small round guard, a ring pommel that lies in the blade plane (the ring a shinobi hooks a finger or cord through) and a curved single-edged blade."""
    u = R.u; g = .085
    _tsuka(M, -u(g), -u(.006), u(.0105), u(.0128), 3)
    M.add(loft([(0, 0, -u(.006), u(.021), u(.025)), (0, 0, u(.003), u(.021), u(.025))], 12, ax='z', smooth=False), 'iron')
    rr = u(.021); zc = -u(g) - rr + u(.004)
    M.add(pipe([V(0, rr * math.sin(t), zc + rr * math.cos(t)) for t in [i * 2 * PI / 14 for i in range(15)]], u(.0042), 6), 'iron')
    M.add(loft([(0, 0, u(.003), u(.0068), u(.0145)), (0, 0, u(.02), u(.006), u(.0135))], 8, ax='z', smooth=False), 'iron')
    tip = curved_blade(M, u(L), u(.012), u(.0215), u(.0055), .16, tip=.14, hamon=True)
    return {'grip': (0, 0, 0), 'tip': tip, 'muzzle': tip, 'base': (0, 0, u(.03))}


def shinobi_blade_s(M, S, R): return shinobi_blade(M, S, R, .2)


def ninja_saya(M, S, R):
    """Straight black scabbard for the back (the game slings two, crossed): lacquer body, iron end cap, cord wraps near the mouth."""
    u = R.u; rws = [ring_loop((0, 0, z), u(.012), u(.019), 8) for z in (0, u(.02), u(.31), u(.33))]
    M.add(rings(rws, True, smooth=False), 'lacquer'); M.add(loft([(0, 0, u(.31), u(.0128), u(.02)), (0, 0, u(.335), u(.011), u(.017))], 8, ax='z', smooth=False), 'iron')
    for z in (u(.03), u(.045)): tube(M, 'accent', z, z + u(.006), u(.016), seg=8)
    return {'base': (0, 0, 0)}


def bow_riser(M, S, R):
    """Wooden recurve-bow riser (the game flexes the limbs and string): a sculpted laminated-wood handle that swells at the grip, a wrapped leather grip, brass limb sockets and an arrow shelf."""
    u = R.u
    M.add(loft([(0, -u(.078), -u(.006), u(.008), u(.009)), (0, -u(.056), -u(.002), u(.0105), u(.0125)), (0, -u(.03), 0, u(.0135), u(.0175)), (0, 0, u(.003), u(.0158), u(.021)), (0, u(.03), 0, u(.0135), u(.0175)), (0, u(.056), -u(.002), u(.0105), u(.0125)), (0, u(.078), -u(.006), u(.008), u(.009))], 12, pw=2.2), 'wood_b')
    M.add(loft([(0, -u(.034), u(.001), u(.0148), u(.0195)), (0, -u(.012), u(.003), u(.0166), u(.0225)), (0, u(.012), u(.003), u(.0166), u(.0225)), (0, u(.02), u(.001), u(.0152), u(.0198))], 12, pw=2.2), 'grip_wrap')   # leather grip
    for y in (-u(.078), u(.078)): M.add(loft([(0, y - u(.004), -u(.006), u(.0095), u(.0105)), (0, y + u(.004), -u(.006), u(.0095), u(.0105))], 10), 'brass')   # limb sockets
    for y in (-u(.045), u(.045)): M.add(loft([(0, y - u(.002), -u(.0015), u(.0118), u(.0135)), (0, y + u(.002), -u(.0015), u(.0118), u(.0135))], 10), 'brass')   # inlay bands
    M.add(box((u(.012), u(.026), u(.006)), (u(.008), u(.012), u(.007))), 'wood_b')   # arrow shelf
    return {'grip': (0, 0, 0), 'tip': (0, u(.3), 0), 'base': (0, -u(.3), 0)}


def arrow(M, S, R):
    """Carbon arrow: accent nock, three shaped vanes (cock vane white), a steel ferrule with a glowing ring and a three-blade broadhead."""
    u = R.u; tube(M, 'carbon', u(.012), u(.4), u(.0045), seg=6)
    M.add(loft([(0, 0, 0, u(.0055), u(.0055)), (0, 0, u(.014), u(.005), u(.005))], 6, ax='z'), 'accent'); M.add(box((0, 0, u(.001)), (u(.0016), u(.011), u(.004))), 'bore')
    for k in range(3):
        a = k / 3 * 2 * PI + PI / 2; d = V(math.cos(a), math.sin(a), 0)
        pts = [d * u(.004) + V(0, 0, u(.022)), d * u(.004) + V(0, 0, u(.082)), d * u(.017) + V(0, 0, u(.036)), d * u(.014) + V(0, 0, u(.026))]
        M.add(Part([p.copy() for p in pts], [[0, 1, 2, 3]], False), 'accent_two' if k else 'string')
    tube(M, 'steel', u(.4), u(.418), u(.0052), u(.0045), seg=8); tube(M, 'glow', u(.398), u(.403), u(.0058), seg=8)
    for k in range(3):
        a = k / 3 * 2 * PI; d = V(math.cos(a), math.sin(a), 0); n = V(-math.sin(a), math.cos(a), 0) * u(.0009)
        pts = [d * u(.003) + V(0, 0, u(.405)), d * u(.016) + V(0, 0, u(.418)), V(0, 0, u(.462)), d * u(.003) + V(0, 0, u(.455))]
        M.add(Part([p + n for p in pts] + [p - n for p in pts], [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], False), 'steel_edge')
    return {'grip': (0, 0, u(.014)), 'tip': (0, 0, u(.462)), 'muzzle': (0, 0, u(.462)), 'base': (0, 0, 0), 'back': (0, 0, 0)}


# ---------------------------------------------------------------- White Bishop: silver-filigree officer's saber (swept hilt)
def officer_saber(M, S, R):
    """Cavalry officer's saber: a gently curved single-edged blade, a silver swept hilt (shell, knuckle bow, side bars and a quillon curl) and a wire-wound grip with a domed pommel."""
    u = R.u; tip = curved_blade(M, u(.62), u(.034), u(.03), u(.0058), .07, tip=.15)
    M.add(loft([(0, 0, -u(.09), u(.0105), u(.0125)), (0, 0, -u(.04), u(.0125), u(.014)), (0, 0, u(.014), u(.011), u(.0125))], 8, ax='z', smooth=False), 'grip_wrap')
    hel = [V(math.cos(a / 30 * 2 * PI * 6) * u(.0122), math.sin(a / 30 * 2 * PI * 6) * u(.0138), lerp(u(.01), -u(.086), a / 30)) for a in range(31)]; M.add(pipe(hel, u(.0014), 3), 'steel')
    M.add(box((0, 0, u(.024)), (u(.02), u(.046), u(.012))), 'steel')                                                                                   # quillon block
    M.add(pipe([V(0, u(.022), u(.026)), V(0, u(.04), u(.032)), V(0, u(.05), u(.02)), V(0, u(.046), u(.006)), V(0, u(.036), u(.0))], u(.0036), 6), 'steel')   # swept rear quillon curl
    M.add(pipe([V(0, -u(.022), u(.026)), V(0, -u(.05), u(.016)), V(0, -u(.062), -u(.02)), V(0, -u(.05), -u(.066)), V(0, -u(.02), -u(.098))], u(.0042), 6), 'steel')   # knuckle bow sweeping to the pommel
    for sx in (-1, 1): M.add(pipe([V(sx * u(.004), -u(.02), u(.028)), V(sx * u(.03), -u(.03), u(.014)), V(sx * u(.034), -u(.026), -u(.03)), V(sx * u(.012), -u(.012), -u(.07))], u(.0024), 5), 'steel_dark')   # side bars of the basket
    M.add(ellipsoid((0, -u(.016), u(.034)), (u(.034), u(.03), u(.0055)), 14, 5), 'steel')                                                              # shell plate
    M.add(ellipsoid((0, -u(.016), u(.0395)), (u(.026), u(.022), u(.002)), 12, 4), 'steel_edge')                                                      # engraved inner dish
    M.add(ellipsoid((0, -u(.002), -u(.098)), (u(.0125), u(.016), u(.0125)), 10, 5), 'steel'); M.add(ellipsoid((0, -u(.002), -u(.11)), (u(.006), u(.007), u(.005)), 8, 4), 'steel_edge')   # domed pommel + cap
    return {'grip': (0, 0, 0), 'tip': tip, 'muzzle': tip, 'base': (0, 0, u(.04))}


# ---------------------------------------------------------------- Black Bishop: weathered pump-action heavy shotgun (ribbed heat-shield barrel)
def pump_gun(M, S, R):
    """Heavy pump-action shotgun: dark-steel receiver, worn walnut stock and slide, a long ribbed heat-shield barrel with a vent rib, tube magazine, ghost-ring sights."""
    u = R.u; yb = u(.072); ym = u(.042)
    M.add(slab([(-u(.04), u(.03)), (u(.14), u(.03)), (u(.14), u(.09)), (u(.12), u(.096)), (-u(.03), u(.096)), (-u(.04), u(.086))], u(.0185), u(.004)), 'blued')   # receiver
    M.add(box((-u(.0195), u(.072), u(.064)), (u(.002), u(.02), u(.05))), 'bore')                                                                              # ejection port
    pgrip(M, 'wood', .0135)   # pistol-grip wrist, hangs from the receiver
    trigger(M, u(.044), u(.03), s=1.1)
    M.add(slab([(-u(.04), u(.094)), (-u(.04), u(.04)), (-u(.14), u(.0)), (-u(.27), -u(.03)), (-u(.272), u(.092)), (-u(.14), u(.1))], u(.0165), u(.004)), 'wood')   # worn stock, bolted to the receiver
    M.add(slab([(-u(.284), -u(.032)), (-u(.272), -u(.032)), (-u(.272), u(.092)), (-u(.284), u(.09))], u(.018), u(.003)), 'rubber')                              # recoil pad
    tube(M, 'blued', u(.14), u(.49), u(.0125), y=yb, seg=12)                                                                                                  # barrel
    for k in range(9):   # ribbed heat-shield sleeve: a stack of raised rings along the barrel
        z = u(.17 + .036 * k); tube(M, 'parker', z, z + u(.024), u(.0185), y=yb, seg=10, smooth=False)
    M.add(slab([(u(.13), yb + u(.012)), (u(.485), yb + u(.012)), (u(.485), yb + u(.02)), (u(.13), yb + u(.02))], u(.0045), u(.001)), 'blued')               # vent rib
    tube(M, 'blued', u(.14), u(.44), u(.0115), y=ym, seg=10); tube(M, 'steel_dark', u(.44), u(.458), u(.0128), y=ym, seg=10)                              # magazine tube + cap
    M.add(box((0, (yb + ym) / 2, u(.45)), (u(.012), yb - ym, u(.014))), 'blued')
    tube(M, 'bore', u(.489), u(.4915), u(.0095), y=yb, seg=10); M.add(ellipsoid((0, yb + u(.021), u(.482)), (u(.003), u(.004), u(.003)), 6, 4), 'brass')       # muzzle + bead
    M.add(slab([(u(.0), u(.096)), (u(.02), u(.096)), (u(.018), u(.112)), (u(.004), u(.112))], u(.012), u(.002)), 'blued')                                     # rear sight
    P = S('pump'); rws = []
    for k in range(13):
        z = lerp(-u(.06), u(.06), k / 12); r = u(.0235) if k % 2 == 0 else u(.0205)
        if k in (0, 12): r = u(.019)
        rws.append((0, 0, z, r, r * .9))
    P.add(loft(rws, 10, ax='z', smooth=False), 'wood')                                                                                                       # grooved wooden slide
    return {'grip': (0, 0, 0), 'gripL': (0, ym, u(.22)), 'muzzle': (0, yb, u(.492)), 'tip': (0, yb, u(.492)), 'base': (0, yb, u(.14)), 'eject': (-u(.022), u(.072), u(.064))}


LIB = [('sniper', sniper, {}), ('shotgun', shotgun, {'pump': (0, .042, .22)}), ('carbine', carbine, {}), ('launcher', launcher, {}), ('tommy', tommy, {}),
       ('saber', saber, {}), ('parry', parry_dagger, {}), ('xiphos', xiphos, {}), ('aspis', aspis, {}), ('katana', katana, {}), ('ninjato', ninjato, {}),
       ('wakizashi', wakizashi, {}), ('ninja_saya', ninja_saya, {}), ('bow_riser', bow_riser, {}), ('arrow', arrow, {}), ('officer_saber', officer_saber, {}), ('shinobi_blade', shinobi_blade, {}), ('shinobi_blade_s', shinobi_blade_s, {}), ('pump_gun', pump_gun, {'pump': (0, .042, .22)})]


def build_lib(export_path=None, spread=True, only=None):
    import bpy, os
    from wg_common import clean, MeshBuilder, empty, B
    col = clean('WGW'); lib_mats(); R = _Unit(); info = {}; roots = []
    for i, (nm, fn, subs) in enumerate(LIB):
        if only and nm not in only: continue
        root = bpy.data.objects.new('W_' + nm, None); root.empty_display_size = .03; col.objects.link(root); roots.append(root)
        M = MeshBuilder('W_%s_mesh' % nm); sb = {}
        def S(k, sb=sb, nm=nm):
            if k not in sb: sb[k] = MeshBuilder('W_%s_%s' % (nm, k))
            return sb[k]
        sock = fn(M, S, R); t = M.tris()
        if M.F: M.finish(col, root)
        for k, b in sb.items():
            e = bpy.data.objects.new(k, None); e.location = B(subs.get(k, (0, 0, 0))); col.objects.link(e); e.parent = root; b.finish(col, e); t += b.tris()
        for k, p in sock.items(): empty(k, p, root, col, .01)
        info[nm] = t
    if export_path:
        for o in bpy.data.objects: o.select_set(False)
        for o in col.all_objects: o.select_set(True)
        bpy.context.view_layer.update(); os.makedirs(os.path.dirname(export_path), exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=export_path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_extras=True, export_cameras=False, export_lights=False, export_animations=False)
        info['_kb'] = round(os.path.getsize(export_path) / 1024, 1)
    if spread:
        for i, r in enumerate(roots): r.location = B((((i % 5) - 2) * .62, 1.1 - (i // 5) * .42, 0))
        bpy.context.view_layer.update()
    return info
