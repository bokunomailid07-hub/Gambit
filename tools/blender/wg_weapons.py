"""Void Gambit - detailed, readable weapon meshes for the Western set (Blender side).

Every builder takes (M, W, R): M = MeshBuilder (unskinned weapon node), R = Rig (R.u scales to the piece), and returns its sockets.
Local frame (three space, converted by B() in MeshBuilder.finish): origin = the closed fist, +z = blade / barrel direction, +y = up, x = across.
Hard-surface parts are flat shaded so every bevel catches the sunset key light; metals / wood / ivory / leather are separate materials for contrast.
"""
import math
from mathutils import Vector
from wg_common import V, PI, lerp, clamp, mat, loft, ellipsoid, box, pipe, grid, Part, _fix


# ---------------------------------------------------------------- materials
def weapon_mats(team):
    if team == 'white':
        mat('steel', '#dfe5ee', .2, .9); mat('steel_edge', '#fbfcff', .1, .95); mat('steel_dark', '#8f99a9', .32, .9)
        mat('gilt', '#d6b060', .3, .85); mat('grip_wrap', '#2b1d17', .78); mat('grip_cord', '#8a0e22', .6); mat('gem', '#c0172f', .15, .3, e='#c0172f', ei=.35)
    else:
        mat('steel', '#cfd5df', .18, .95); mat('blued', '#2f3542', .3, .85); mat('brass', '#d6a23c', .28, .85); mat('ivory', '#ece2c8', .45)
        mat('bore', '#060608', .9); mat('screw', '#d6a23c', .3, .85)


# ---------------------------------------------------------------- generic hard-surface helpers
def rings(rows, caps=True, smooth=False):
    """Closed part from a stack of closed loops (each a list of Vectors, same length)."""
    n = len(rows[0]); v = [p for r in rows for p in r]; f = []
    for i in range(len(rows) - 1):
        for j in range(n):
            j2 = (j + 1) % n; f.append([i * n + j, (i + 1) * n + j, (i + 1) * n + j2, i * n + j2])
    if caps: f.append(list(range(n))); f.append([(len(rows) - 1) * n + j for j in range(n)])
    v, f = _fix(v, f); return Part(v, f, smooth)


def strip(rows, cols, outward, smooth=False):
    """Open strip taken from the given columns of a stack of loops (to give each band of a section its own material)."""
    nu, nv = len(cols) - 1, len(rows) - 1
    return grid(lambda a, b: rows[int(round(b * nv))][cols[int(round(a * nu))]].copy(), nu, nv, outward, smooth=smooth)


def slab(outline, hx, bev, x0=0.0, smooth=False):
    """Beveled side-profile plate: outline = [(z, y), ...] (convex-ish), extruded across x to +-hx with a chamfer of bev on both faces."""
    cz = sum(p[0] for p in outline) / len(outline); cy = sum(p[1] for p in outline) / len(outline)
    def inset(p):
        d = Vector((cz - p[0], cy - p[1])); L = d.length
        return (p[0] + d.x / L * bev, p[1] + d.y / L * bev) if L > bev * 1.5 else p
    ins = [inset(p) for p in outline]
    rows = [[V(x0 + x, p[1], p[0]) for p in pts] for x, pts in ((-hx, ins), (-hx + bev, outline), (hx - bev, outline), (hx, ins))]
    return rings(rows, True, smooth)


def ring_loop(c, rx, ry, n, ax='z', rot=0.0, fn=None):
    """One closed loop of n points around centre c; fn(theta) -> radius scale (for flutes / scallops)."""
    out = []
    for j in range(n):
        t = 2 * PI * j / n + rot; s = fn(t) if fn else 1.0; a, b = math.cos(t) * rx * s, math.sin(t) * ry * s
        out.append(V(c[0] + a, c[1] + b, c[2]) if ax == 'z' else (V(c[0], c[1] + b, c[2] + a) if ax == 'x' else V(c[0] + a, c[1], c[2] + b)))
    return out


# ---------------------------------------------------------------- White King: Gothic bastard sword
def bastard_sword(M, W, R):
    """Hand-and-a-half Gothic sword: wide beveled blade with a central fuller and bright edge bevels, sculpted gilt crossguard with forward-swept finials
    and langets, crimson-corded leather grip, heavy wheel pommel with a crimson gem boss. Blade width along x (the guard's plane), flats face +-y."""
    u = R.u
    # blade: 16-point section [edge, bevel, flat, fuller lip, fuller floor, ...] x 2 sides, distal taper + ogival point
    z0, z1 = u(.05), u(.66); rows = []
    for s in (0, .08, .2, .34, .48, .58, .66, .74, .81, .87, .92, .96, .985, 1.0):
        w = u(lerp(.031, .025, min(1, s / .76)))
        if s > .76: q = (s - .76) / .24; w *= max(.025, math.sqrt(max(0, 1 - q * q)) * (1 - .25 * q))
        t = u(lerp(.0078, .0042, s)) * (1 if s < .9 else max(.15, (1 - s) / .1)); fd = clamp((.66 - s) / .14, 0, 1)
        z = lerp(z0, z1, s); fl = t * (1 - .62 * fd)
        half = [(w, 0), (.6 * w, .76 * t), (.3 * w, t), (.15 * w, t), (0, fl)]
        top = half + [(-x, y) for x, y in reversed(half[:-1])]
        loop = top + [(x, -y) for x, y in reversed(top[1:-1])]
        rows.append([V(x, y, z) for x, y in loop])
    out = lambda c: V(c.x, c.y, 0)
    for cols, m in (([15, 0, 1], 'steel_edge'), ([7, 8, 9], 'steel_edge'), ([1, 2, 3], 'steel'), ([5, 6, 7], 'steel'), ([9, 10, 11], 'steel'), ([13, 14, 15], 'steel'),
                    ([3, 4, 5], 'steel_dark'), ([11, 12, 13], 'steel_dark')):
        M.add(strip(rows, cols, out), m)
    # langets / ecusson: a diamond block clasping the blade root
    M.add(loft([(0, 0, u(.026), u(.024), u(.017)), (0, 0, u(.04), u(.034), u(.019)), (0, 0, u(.058), u(.018), u(.012)), (0, 0, u(.078), u(.003), u(.0092))], 8, ax='z', pw=1.25, rot=PI / 8, smooth=False), 'gilt')
    # crossguard: square-ish quillons tapering out, sweeping toward the blade, ending in drooped flared finials
    gr = []
    for k in range(-8, 9):
        a = k / 8; ax_ = abs(a); x = u(.125) * a
        r1 = u(lerp(.0115, .0065, ax_ ** .8)); r2 = u(lerp(.0095, .0055, ax_ ** .8))
        if ax_ > .8: f = (ax_ - .8) / .2; r1 *= 1 + 1.3 * math.sin(f * PI * .85); r2 *= 1 + 1.1 * math.sin(f * PI * .85)
        gr.append((x, -u(.006) * ax_ ** 3, u(.032) + u(.026) * ax_ ** 2.3, r1, r2))
    gr = [(gr[0][0] - u(.004),) + gr[0][1:3] + (u(.003), u(.003))] + gr + [(gr[-1][0] + u(.004),) + gr[-1][1:3] + (u(.003), u(.003))]
    M.add(loft(gr, 8, ax='x', pw=1.5, rot=PI / 8, smooth=True), 'gilt')
    # grip: swelled octagonal core with gilt ferrules and a spiral crimson cord over dark leather
    M.add(loft([(0, 0, u(.024), u(.0125), u(.0105)), (0, 0, -u(.01), u(.0138), u(.0118)), (0, 0, -u(.06), u(.0146), u(.0124)), (0, 0, -u(.11), u(.0128), u(.0108)), (0, 0, -u(.124), u(.012), u(.0102))], 8, ax='z', smooth=False), 'grip_wrap')
    for z, r in ((u(.024), u(.0145)), (-u(.118), u(.0142))):
        M.add(loft([(0, 0, z - u(.007), r, r * .88), (0, 0, z + u(.007), r, r * .88)], 10, ax='z', smooth=False), 'gilt')
    hel = []
    for i in range(23):
        a = i / 22; z = lerp(u(.014), -u(.108), a); th = a * 2 * PI * 3.2; rr = 1 + .08 * math.sin(a * PI)
        hel.append(V(math.cos(th) * u(.0138) * rr, math.sin(th) * u(.0117) * rr, z))
    M.add(pipe(hel, u(.0024), 4), 'grip_cord')
    # heavy wheel pommel (disc in the blade plane) with a beveled rim, a raised boss and a crimson gem, plus the peen button
    pz = -u(.152)
    M.add(loft([(0, -u(.015), pz, u(.022), u(.022)), (0, -u(.012), pz, u(.031), u(.031)), (0, u(.012), pz, u(.031), u(.031)), (0, u(.015), pz, u(.022), u(.022))], 16, ax='y', smooth=False), 'gilt')
    for sd in (-1, 1):
        M.add(loft([(0, sd * u(.0145), pz, u(.015), u(.015)), (0, sd * u(.0185), pz, u(.0105), u(.0105))], 10, ax='y', smooth=False), 'gilt')
        M.add(ellipsoid((0, sd * u(.0185), pz), (u(.0075), u(.004), u(.0075)), 8, 3, smooth=True), 'gem')
    M.add(loft([(0, 0, -u(.124), u(.008), u(.008)), (0, 0, -u(.124) - u(.01), u(.011), u(.009))], 8, ax='z', smooth=False), 'gilt')
    M.add(loft([(0, 0, pz - u(.03), u(.006), u(.006)), (0, 0, pz - u(.04), u(.004), u(.004))], 8, ax='z', smooth=True), 'gilt')
    return {'grip': (0, 0, -u(.04)), 'tip': (0, 0, z1), 'base': (0, 0, u(.06)), 'muzzle': (0, 0, z1), 'grip2': (0, 0, -u(.1))}


# ---------------------------------------------------------------- Black King: heavy single-action revolver
def heavy_revolver(M, W, R):
    """Long-barrel single-action revolver: nickel barrel + fluted cylinder, blued frame / hammer / top strap, brass trigger guard and backstrap,
    ivory bird's-head grips with brass screws; dark bores at the muzzle and chamber mouths."""
    u = R.u; yb = u(.028); yc = u(.012); Rc = u(.027); rc = u(.0158)
    # barrel: round, crowned muzzle, front sight blade, dark bore
    zb0, zb1 = u(.07), u(.232)
    M.add(loft([(0, yb, zb0, u(.0112), u(.0112)), (0, yb, u(.09), u(.0106), u(.0106)), (0, yb, zb1 - u(.008), u(.0102), u(.0102)), (0, yb, zb1 - u(.006), u(.0116), u(.0116)), (0, yb, zb1, u(.0116), u(.0116))], 12, ax='z', smooth=True), 'steel')
    M.add(loft([(0, yb, zb1 - u(.002), u(.0058), u(.0058)), (0, yb, zb1 + u(.0006), u(.0058), u(.0058))], 8, ax='z'), 'bore')
    M.add(slab([(zb1 - u(.012), yb + u(.008)), (zb1 - u(.002), yb + u(.008)), (zb1 - u(.004), yb + u(.0165)), (zb1 - u(.009), yb + u(.0165))], u(.0016), u(.0006)), 'blued')
    # ejector rod housing under the barrel (gun's right side) with its knob
    ye = yb - u(.0145); xe = -u(.0055)
    M.add(loft([(xe, ye, u(.078), u(.0058), u(.0058)), (xe, ye, u(.168), u(.0058), u(.0058)), (xe, ye, u(.172), u(.0045), u(.0045))], 8, ax='z'), 'steel')
    M.add(loft([(xe - u(.004), ye - u(.001), u(.15), u(.004), u(.0055)), (xe - u(.004), ye - u(.001), u(.158), u(.004), u(.0055))], 8, ax='z'), 'steel')
    # fluted cylinder: six chambers, flutes between them, beveled faces, chamber mouths + centre pin
    zc0, zc1 = u(.016), u(.066); ang = [PI / 2 + k * PI / 3 for k in range(6)]
    def flute(t): return 1 - .17 * max(0.0, math.cos(6 * (t - PI / 2) - PI)) ** 4
    crow = []
    for z, s, fl in ((zc0, .9, False), (zc0 + u(.004), 1, False), (zc0 + u(.012), 1, True), (zc1 - u(.012), 1, True), (zc1 - u(.004), 1, False), (zc1, .9, False)):
        crow.append(ring_loop((0, yc, z), Rc * s, Rc * s, 24, fn=flute if fl else None))
    M.add(rings(crow, True, smooth=False), 'steel')
    for t in ang:
        cx, cy = math.cos(t) * rc, yc + math.sin(t) * rc
        if t > PI / 2 + .1 or t < PI / 2 - .1: M.add(loft([(cx, cy, zc1 - u(.001), u(.0062), u(.0062)), (cx, cy, zc1 + u(.0007), u(.0062), u(.0062))], 6, ax='z'), 'bore')
    M.add(loft([(0, yc, zc1, u(.0045), u(.0045)), (0, yc, u(.078), u(.0035), u(.0035))], 6, ax='z'), 'steel')
    # blued frame: front block around the barrel threads, top strap over the cylinder, lower water table, recoil shield
    M.add(slab([(u(.064), -u(.012)), (u(.072), -u(.012)), (u(.079), -u(.002)), (u(.079), u(.03)), (u(.075), u(.039)), (u(.064), u(.042))], u(.0105), u(.0024)), 'blued')
    M.add(slab([(zc0, u(.0395)), (u(.066), u(.0395)), (u(.066), u(.045)), (zc0, u(.047))], u(.0065), u(.0018)), 'blued')
    M.add(slab([(zc0, -u(.022)), (u(.066), -u(.019)), (u(.066), -u(.0145)), (zc0, -u(.0145))], u(.012), u(.0022)), 'blued')
    M.add(slab([(-u(.012), -u(.022)), (zc0, -u(.022)), (zc0, u(.044)), (u(.008), u(.05)), (-u(.002), u(.049)), (-u(.01), u(.04)), (-u(.015), u(.012))], u(.0155), u(.003)), 'blued')
    M.add(slab([(u(.004), -u(.002)), (u(.014), -u(.002)), (u(.014), u(.02)), (u(.004), u(.02))], u(.002), u(.0006), x0=-u(.0165)), 'brass')   # loading gate
    for z in (u(.072), -u(.004)):
        M.add(loft([(-u(.0175), u(.006) if z > 0 else u(.032), z, u(.0032), u(.0032)), (u(.0175), u(.006) if z > 0 else u(.032), z, u(.0032), u(.0032))], 8, ax='x'), 'screw')
    # hammer with a curled spur, trigger + brass guard
    M.add(slab([(-u(.004), u(.028)), (-u(.006), u(.05)), (-u(.016), u(.062)), (-u(.032), u(.068)), (-u(.036), u(.062)), (-u(.024), u(.055)), (-u(.016), u(.034))], u(.0048), u(.0014)), 'blued')
    M.add(pipe([V(0, -u(.022), u(.006)), V(0, -u(.031), u(.01)), V(0, -u(.039), u(.007)), V(0, -u(.043), u(.0))], u(.0022), 6), 'steel')
    M.add(pipe([V(0, -u(.021), u(.026)), V(0, -u(.031), u(.025)), V(0, -u(.041), u(.017)), V(0, -u(.045), u(.004)), V(0, -u(.04), -u(.008)), V(0, -u(.029), -u(.013)), V(0, -u(.022), -u(.012))], u(.003), 6), 'brass')
    # bird's-head grip: brass grip frame / backstrap, ivory panels inset from it, brass screw
    go = [(-u(.013), -u(.022)), (-u(.02), -u(.046)), (-u(.03), -u(.07)), (-u(.04), -u(.086)), (-u(.052), -u(.093)), (-u(.064), -u(.089)), (-u(.067), -u(.076)), (-u(.06), -u(.054)), (-u(.049), -u(.03)), (-u(.04), -u(.01)), (-u(.03), u(.01)), (-u(.018), u(.016))]
    M.add(slab(go, u(.011), u(.002)), 'brass')
    cz = sum(p[0] for p in go) / len(go); cy = sum(p[1] for p in go) / len(go)
    gi = [(cz + (p[0] - cz) * .86, cy + (p[1] - cy) * .9 - u(.004)) for p in go]
    M.add(slab(gi, u(.0185), u(.004)), 'ivory')
    M.add(loft([(-u(.02), cy - u(.004), cz, u(.0042), u(.0042)), (u(.02), cy - u(.004), cz, u(.0042), u(.0042))], 8, ax='x'), 'screw')
    return {'grip': (0, -u(.05), -u(.036)), 'muzzle': (0, yb, zb1 + u(.002)), 'tip': (0, yb, zb1 + u(.002)), 'base': (0, yb, zb0), 'eject': (-u(.02), yb, u(.04))}
