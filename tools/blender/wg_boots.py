"""Void Gambit - Western Sunset: one shared boot builder for all twelve characters. wg_kings.legs() hands every foot to boots() when the rig's name has a style here, so each
piece gets tall, slim, full-ankle boots with a pointed toe and a defined heel, tailored to its outfit:
  western   black king / queen / rook / bishop / knight : tall slim riding boot, scalloped collar, tooled stitching, ankle strap + buckle, angled heel, back spur
  dress     black pawn  : 1920s pointed dress boot, spat upper with buttons, low clean heel
  cavalier  white king / queen / bishop : calf-high (king: over-the-knee) officer riding boot, flared trim-edged cuff, gold line, heel
  frontier  white rook  : full-calf rugged boot, two buckle straps, heel, tapered toe
  shinobi   white knight: slim ankle-to-calf combat boot, silver wraps + trim, low heel, tapered toe
  ranger    white pawn  : soft brown woodsman boot, folded cuff, front lacing, pointed toe"""
import math
from wg_common import *

STYLE = {'black_king': 'western', 'black_queen': 'western', 'black_rook': 'western', 'black_bishop': 'western', 'black_knight': 'western', 'black_pawn': 'dress',
         'white_king': 'cavalier', 'white_queen': 'cavalier', 'white_bishop': 'cavalier', 'white_rook': 'frontier', 'white_knight': 'shinobi', 'white_pawn': 'ranger'}

# a=ankle, b=above-ankle, c=mid-shaft, t=top radii (head units of u); top = fraction of ankle->knee; scal = collar scallop; tip = toe pointedness; heel = heel height
P = {
    'western':  dict(a=(.038, .042), b=(.040, .045), c=(.043, .048), t=(.050, .052), top=.72, scal=.022, cuff=None, toe=.17, tip=.92, heel=.042, strap=1, spur=1, stitch='scroll', scuff=1, lift=.046),
    'dress':    dict(a=(.036, .040), b=(.038, .043), c=(.040, .045), t=(.042, .046), topu=.14, scal=.0, cuff=None, toe=.168, tip=.9, heel=.016, strap=0, spur=0, stitch='buttons', scuff=0, spat=1, lift=.018),
    'cavalier': dict(a=(.038, .042), b=(.040, .045), c=(.044, .048), t=(.048, .050), top=.86, scal=.008, cuff='flare', toe=.162, tip=.8, heel=.03, strap=0, spur=0, stitch='gold', scuff=0, lift=.03),
    'frontier': dict(a=(.039, .043), b=(.041, .046), c=(.045, .050), t=(.050, .052), top=.86, scal=.012, cuff=None, toe=.152, tip=.55, heel=.032, strap=0, spur=0, stitch='straps', scuff=1, lift=.03),
    'shinobi':  dict(a=(.036, .040), b=(.037, .042), c=(.039, .043), t=(.042, .045), top=.70, scal=0.0, cuff=None, toe=.166, tip=.85, heel=.014, strap=0, spur=0, stitch='wraps', scuff=0, lift=.022),
    'ranger':   dict(a=(.038, .042), b=(.039, .044), c=(.042, .046), t=(.044, .048), top=.78, scal=0.0, cuff='fold', toe=.162, tip=.75, heel=.016, strap=0, spur=0, stitch='laces', scuff=0, lift=.04),
}


def style_for(name):
    return STYLE.get(name)


def _mats(white):
    mat('bt_stitch', '#e0cc94' if white else '#b9915c', .8); mat('bt_heel', '#2a1d14' if white else '#120d0a', .6); mat('bt_strap', '#6a4a2c' if white else '#4a3322', .7)
    mat('bt_dust', '#9a8466' if white else '#6f5c47', .95); mat('bt_steel', '#cfd5df', .28, .9); mat('bt_gold', '#d9b25a', .3, .85); mat('bt_in', '#17151a', .7, two=True)
    mat('bt_fold', '#9a6c3e', .72, two=True); mat('bt_lace', '#e6dcc0', .8); mat('bt_btn', '#bfc5cf', .3, .9)


def boots(R, M, C, sd, S_, x0, style):
    p = P[style]; u = R.u; Hh = R.Hh; ank = R.ank; kn = Hh - R.L1; white = R.name.startswith('white'); _mats(white)
    hi = bool(C.get('boot_hi')) and style == 'cavalier'
    ytop = (kn + u(.05)) if hi else (ank + u(p['topu']) if 'topu' in p else ank + p['top'] * (kn - ank))
    ytop = max(ytop, ank + u(.11))
    tall = ytop > kn - u(.03)
    sh = ('d', ['thigh_' + S_, 'shin_' + S_, 'foot_' + S_], 3, .02) if tall else ('d', ['shin_' + S_, 'foot_' + S_], 3, .02)
    rg = ('rigid', 'foot_' + S_); main = C['boot']
    t_ = p['t']
    if hi: t_ = (.054, .056)
    keys = [(ank - u(.012), p['a'][0], p['a'][1]), (ank + u(.05), p['b'][0], p['b'][1]), (ank + .5 * (ytop - ank), p['c'][0], p['c'][1]), (ytop, t_[0], t_[1])]
    def rad(y):
        for (ya, a0, b0), (yb, a1, b1) in zip(keys, keys[1:]):
            if y <= yb: t = clamp((y - ya) / (yb - ya), 0, 1); return u(lerp(a0, a1, t)), u(lerp(b0, b1, t))
        return u(keys[-1][1]), u(keys[-1][2])
    topf = lambda phi: ytop + u(p['scal']) * (math.sin(phi) ** 2 * .85 + .1) - u(p['scal']) * .3
    outn = lambda c: V(c.x - x0, 0, c.z)
    def f(a, b, grow=0.0, ph0=0.0):
        phi = 2 * PI * a; y = lerp(keys[0][0], topf(phi), b); rx, rz = rad(y)
        return V(x0 + (rx + u(grow)) * math.sin(phi), y, (rz + u(grow)) * math.cos(phi) + (u(.002) if y < ank + u(.06) else 0))
    M.add(grid(f, 16, 4, outn, wrap=True), main, sh)
    # --- top: collar welt / flared trim cuff / folded cuff
    if p['cuff'] == 'flare':
        r1 = rad(ytop)
        M.add(loft([(x0, ytop - u(.014), 0, r1[0], r1[1]), (x0, ytop + u(.012), 0, r1[0] * 1.2, r1[1] * 1.2), (x0, ytop + u(.036), 0, r1[0] * 1.36, r1[1] * 1.34)], 14, caps=False), main, sh)
        M.add(loft([(x0, ytop + u(.034), 0, r1[0] * 1.365, r1[1] * 1.345), (x0, ytop + u(.042), 0, r1[0] * 1.37, r1[1] * 1.35)], 14, caps=False), C['cuff'], sh)
        M.add(loft([(x0, ytop + u(.04), 0, r1[0] * 1.3, r1[1] * 1.28), (x0, ytop - u(.008), 0, r1[0] * .98, r1[1] * .98)], 14, caps=False), 'bt_in', sh)
    elif p['cuff'] == 'fold':
        r1 = rad(ytop)
        M.add(loft([(x0, ytop - u(.05), 0, r1[0] * 1.0, r1[1] * 1.0), (x0, ytop - u(.034), 0, r1[0] * 1.13, r1[1] * 1.13), (x0, ytop - u(.006), 0, r1[0] * 1.2, r1[1] * 1.19), (x0, ytop + u(.012), 0, r1[0] * 1.17, r1[1] * 1.16)], 14, caps=False), 'bt_fold', sh)   # folded-over cuff
        M.add(loft([(x0, ytop + u(.012), 0, r1[0] * 1.15, r1[1] * 1.14), (x0, ytop - u(.012), 0, r1[0] * .95, r1[1] * .95)], 14, caps=False), 'bt_in', sh)
    else:
        M.add(grid(lambda a, b: f(a, .93 + .07 * b, grow=.0016), 16, 1, outn, wrap=True), 'bt_heel' if style != 'dress' else C['cuff'], sh)
    # --- surface detail
    if p['stitch'] == 'scroll':
        # tooled leather: a flowing vine up the front with curling tendrils and a leaf-scroll on each side, all lying flush on the shaft (offset a hair above the faceted surface)
        sf = lambda y, ph, off=.0016: V(x0 + (rad(y)[0] + u(off)) * math.sin(ph), y, (rad(y)[1] + u(off)) * math.cos(ph))
        yA = ytop - u(.03); yB = ank + u(.075); span = yA - yB
        M.add(pipe([sf(yA - span * s_ / 7.0, .16 * math.sin(s_ * 1.05)) for s_ in range(8)], u(.0017), 3), 'bt_stitch', sh)   # central vine
        for kk in (-1, 1):
            for s0 in (.12, .38, .64):   # curling tendrils that peel off the vine and end in a spiral
                y0_ = yA - span * s0; ph0 = .16 * math.sin(s0 * 7.35); pts = []
                for j in range(7):
                    t_ = j / 6.0; ang = t_ * 4.2; pts.append(sf(y0_ - u(.012) * t_ - u(.011) * (1 - math.cos(ang)) * .5, ph0 + kk * (.07 + .2 * t_ + .05 * math.sin(ang))))
                M.add(pipe(pts, u(.0015), 3), 'bt_stitch', sh)
            pts = [sf(yA + u(.004) - u(.0035) * abs(math.sin(j * 1.3)), kk * (.35 + j * .24)) for j in range(5)]   # scalloped edge line just under the collar
            M.add(pipe(pts, u(.0012), 3), 'bt_stitch', sh)
        for ph in (PI / 2, -PI / 2):   # side seams
            M.add(pipe([sf(y, ph, .0012) for y in (ytop + u(.004), ytop - .5 * (ytop - ank), ank + u(.05))], u(.0013), 3), 'bt_stitch', sh)
    elif p['stitch'] == 'buttons':   # spat upper with a row of buttons up the outer side
        r1 = rad(ytop)
        M.add(loft([(x0, ank + u(.05), 0, rad(ank + u(.05))[0] + u(.0016), rad(ank + u(.05))[1] + u(.0016)), (x0, ank + .55 * (ytop - ank), 0, rad(ank + .55 * (ytop - ank))[0] + u(.0016), rad(ank + .55 * (ytop - ank))[1] + u(.0016)), (x0, ytop + u(.002), 0, r1[0] + u(.0016), r1[1] + u(.0016))], 14, caps=False), C['cuff'], sh)
        for j in range(5):
            y = ank + u(.06) + j * (ytop - ank - u(.075)) / 4.0; rx, rz = rad(y); ph = sd * 1.18
            M.add(ellipsoid((x0 + (rx + u(.002)) * math.sin(ph), y, (rz + u(.002)) * math.cos(ph)), (u(.0034), u(.0034), u(.0026)), 5, 3), 'bt_btn', sh)
    elif p['stitch'] == 'gold':
        M.add(loft([(x0, ank + u(.034), 0, rad(ank + u(.034))[0] + u(.0014), rad(ank + u(.034))[1] + u(.0014)), (x0, ank + u(.042), 0, rad(ank + u(.042))[0] + u(.0014), rad(ank + u(.042))[1] + u(.0014))], 12, caps=False), C['cuff'], sh)
        M.add(loft([(x0, ytop - u(.06), 0, rad(ytop - u(.06))[0] + u(.0014), rad(ytop - u(.06))[1] + u(.0014)), (x0, ytop - u(.054), 0, rad(ytop - u(.054))[0] + u(.0014), rad(ytop - u(.054))[1] + u(.0014))], 12, caps=False), C['cuff'], sh)
    elif p['stitch'] == 'straps':   # two buckled straps around the shaft
        for fr in (.38, .7):
            y = ank + fr * (ytop - ank); rx, rz = rad(y)
            M.add(loft([(x0, y - u(.009), 0, rx + u(.0018), rz + u(.0018)), (x0, y + u(.009), 0, rx + u(.0018), rz + u(.0018))], 12, caps=False), 'bt_strap', sh)
            M.add(box((x0 + sd * (rx + u(.004)), y, u(.006)), (u(.004), u(.0105), u(.0085))), 'bt_steel', sh)
    elif p['stitch'] == 'wraps':   # silver wrap bands spiralling up the shin + a silver collar
        for off in (0.0, PI):
            pts = []
            for j in range(8):
                s_ = j / 7.0; y = ank + u(.03) + s_ * (ytop - ank - u(.05)); rx, rz = rad(y); ph = off + s_ * PI * 1.7
                pts.append(V(x0 + (rx + u(.0013)) * math.sin(ph), y, (rz + u(.0013)) * math.cos(ph)))
            M.add(pipe(pts, u(.0028), 3), 'bt_steel', sh)
        M.add(loft([(x0, ytop - u(.012), 0, rad(ytop)[0] + u(.0012), rad(ytop)[1] + u(.0012)), (x0, ytop, 0, rad(ytop)[0] + u(.0012), rad(ytop)[1] + u(.0012))], 12, caps=False), 'bt_steel', sh)
    elif p['stitch'] == 'laces':   # front lacing in a zig-zag
        pts = []
        for j in range(7):
            y = ank + u(.04) + j * (ytop - ank - u(.1)) / 6.0; rx, rz = rad(y); ph = (.22 if j % 2 else -.22)
            pts.append(V(x0 + (rx + u(.0014)) * math.sin(ph), y, (rz + u(.0014)) * math.cos(ph)))
        M.add(pipe(pts, u(.0017), 3), 'bt_lace', sh)
    # --- foot: a tapered, pointed toe and a defined riding heel
    T = p['toe'] / .158; k = p['tip']; tz = p['toe']; LF = p['lift']
    lf = lambda z: LF * clamp((z - .06) / (tz - .06), 0, 1) ** 1.9   # the toe curls UP: the lift grows toward the tip
    base = [(-.04, .04, .033, .034), (-.004, .042, .038, .039), (.05, .038, .04, .034), (.095 * T, .031, lerp(.034, .02, k), lerp(.026, .02, k)), (tz - .02, .025, lerp(.016, .005, k), lerp(.013, .007, k)), (tz, .022, .002, .004)]
    def fk(z):
        for (za, ya, xa, ra), (zb, yb, xb, rb) in zip(base, base[1:]):
            if z <= zb: t = clamp((z - za) / (zb - za), 0, 1); return lerp(ya, yb, t), lerp(xa, xb, t), lerp(ra, rb, t)
        return base[-1][1:]
    zr = [-.04, -.004, .05, .085, .11, .13, tz - .035, tz - .016, tz - .004, tz]
    rings = []
    for z in zr:
        yc, rx, ry = fk(z); rings.append((x0, u(yc + lf(z)), u(z), u(rx), u(ry)))
    M.add(loft(rings, 8, ax='z'), main, rg)
    if p['scuff']:   # scuffed / capped toe
        M.add(loft([(x0, u(.027 + lf(z)), u(z), u(rx), u(ry)) for z, rx, ry in ((tz - .05, lerp(.0285, .018, k), lerp(.0225, .017, k)), (tz - .028, lerp(.02, .012, k), lerp(.018, .0145, k)), (tz - .012, lerp(.0135, .007, k), lerp(.0135, .011, k)))], 8, ax='z'), 'bt_dust', rg)
    M.add(loft([(x0, u(.012 + lf(zz)), u(zz), u(rx), u(.0085)) for zz, rx in ((-.046, .02), (-.012, .034), (.04, .037), (.095 * T, lerp(.03, .018, k)), (tz - .05, lerp(.017, .009, k)), (tz - .028, lerp(.011, .006, k)), (tz - .014, .004), (tz - .008, .0015))], 8, ax='z', pw=2.6), C['sole'], rg)
    hh = p['heel']   # an angled, waisted riding heel that kicks slightly forward at the base
    M.add(loft([(x0, u(.001), -u(.026), u(.0215), u(.019)), (x0, u(hh * .42), -u(.032), u(.0185), u(.0185)), (x0, u(hh * .72), -u(.037), u(.0235), u(.0235)), (x0, u(hh), -u(.04), u(.0285), u(.027))], 8, pw=2.4), 'bt_heel', rg)
    # --- ankle strap + buckle, back spur with a rowel (western)
    if p['strap']:
        M.add(loft([(x0, ank + u(.014), 0, u(.0476), u(.0518)), (x0, ank + u(.031), 0, u(.0486), u(.0528))], 12), 'bt_strap', sh)
        M.add(box((x0 + sd * u(.0495), ank + u(.0225), u(.012)), (u(.004), u(.0105), u(.0105))), 'bt_steel', sh)
    if p['spur']:
        yS = ank + u(.014); zS = -u(.052)
        for ee in (-1, 1): M.add(pipe([V(x0 + ee * u(.049), yS + u(.004), -u(.012)), V(x0 + ee * u(.047), yS, -u(.04)), V(x0 + ee * u(.006), yS - u(.002), zS - u(.018))], u(.0032), 4), 'bt_steel', rg)
        M.add(pipe([V(x0, yS - u(.002), zS - u(.016)), V(x0, yS - u(.007), zS - u(.04))], u(.0042), 4), 'bt_steel', rg)
        M.add(loft([(x0 - u(.004), yS - u(.008), zS - u(.05), u(.0125), u(.0125)), (x0 + u(.004), yS - u(.008), zS - u(.05), u(.0125), u(.0125))], 10, ax='x'), 'bt_steel', rg)
        for kk in range(6):
            a_ = kk * PI / 3; M.add(box((x0, yS - u(.008) + u(.0145) * math.cos(a_), zS - u(.05) + u(.0145) * math.sin(a_)), (u(.0016), u(.0034), u(.0034))), 'bt_steel', rg)
