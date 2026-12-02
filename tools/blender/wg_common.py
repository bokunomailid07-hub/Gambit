"""Void Gambit - Blender helpers for the Western set character pipeline (Blender 5.x).

Everything is authored in "three space" (x right, y up, z forward, metres) and converted on the way in with B(): Blender (x, -z, y). A character therefore faces Blender -Y,
its right hand is on -X (the standard Blender ".R" side), and the glTF exporter turns that into Three.js +Z / +X / +Y again.

Skeleton contract (see play/js/western_rigs.js, "GLB bodies"): the bone chain and the joint offsets reproduce the procedural rig exactly, so the game keeps driving every
character with the same IK / stride / cloth code:
    hips > spine > chest > neck > head ; chest > upper_arm_[LR] > forearm_[LR] > hand_[LR] ; hips > thigh_[LR] > shin_[LR] > foot_[LR]
    cloth chains: <kind>[_L|_R]_NN (cape, tail, skirt, fall, hair, bandana ...), each bone hanging straight down from its parent, 1 bone = 1 spring-driven hinge.
Weapons are separate unskinned nodes (weapon_R / weapon_L) whose origin is the grip and whose +Z (Blender -Y) is the barrel / blade direction, with empties
muzzle, tip, base, eject, grip2 as children. Materials are named palette slots; the intended sRGB hex / roughness / metalness travel as material custom properties.
"""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix

PI = math.pi
# chess-piece height hierarchy (King / Queen = 6 ft adult baseline): every piece reads by height and build from any camera angle
H_KING = 1.6
TIER = {'king': 1.0, 'queen': 1.0, 'bishop': .93, 'knight': .93, 'rook': .87, 'pawn': .70}
HEADS = {'king': 7.75, 'queen': 7.75, 'bishop': 7.5, 'knight': 7.5, 'rook': 7.25, 'pawn': 5.75}   # figure height in head-heights
piece_height = lambda t: round(H_KING * TIER[t], 3)
V = lambda x=0.0, y=0.0, z=0.0: Vector((x, y, z))
B = lambda p: Vector((p[0], -p[2], p[1]))
clamp = lambda v, a, b: max(a, min(b, v))
lerp = lambda a, b, t: a + (b - a) * t
smooth01 = lambda t: t * t * (3 - 2 * t)


def rotx(a): return Matrix.Rotation(a, 3, 'X')
def roty(a): return Matrix.Rotation(a, 3, 'Y')
def rotz(a): return Matrix.Rotation(a, 3, 'Z')


# ---------------------------------------------------------------- materials
def lin(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c]


def mat(name, hexcol, r=.7, m=0.0, e=None, ei=1.0, two=False):
    if name in ('hair', 'hair_hi', 'stubble'): r = max(r, .92); m = 0.0   # HAIR_MATTE: soft matte fibres, no plastic shine
    mt = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mt.use_nodes = True
    b = mt.node_tree.nodes.get('Principled BSDF'); c = lin(hexcol)
    b.inputs['Base Color'].default_value = (c[0], c[1], c[2], 1)
    b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = m
    for sn in ('Specular IOR Level', 'Specular'):
        if sn in b.inputs and name in ('hair', 'hair_hi', 'stubble'): b.inputs[sn].default_value = .06
    if e:
        ec = lin(e); b.inputs['Emission Color'].default_value = (ec[0], ec[1], ec[2], 1); b.inputs['Emission Strength'].default_value = ei
    mt.diffuse_color = (c[0], c[1], c[2], 1); mt.roughness = r; mt.metallic = m; mt.use_backface_culling = not two
    for k in ('hex', 'r', 'm', 'two', 'e', 'ei'):
        if k in mt.keys(): del mt[k]
    mt['hex'] = hexcol; mt['r'] = r; mt['m'] = m; mt['two'] = 1 if two else 0
    if e: mt['e'] = e; mt['ei'] = ei
    return mt


# ---------------------------------------------------------------- geometry parts (three space)
class Part:
    def __init__(s, v, f, smooth=True): s.v, s.f, s.smooth = v, f, smooth


def _fix(v, f):
    """Orient every face outward (closed parts) and return plain lists."""
    bm = bmesh.new(); vs = [bm.verts.new(p) for p in v]; bm.verts.ensure_lookup_table()
    for fi in f:
        try: bm.faces.new([vs[i] for i in fi])
        except ValueError: pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.verts.index_update()
    out = [[lp.vert.index for lp in fc.loops] for fc in bm.faces]; vv = [x.co.copy() for x in bm.verts]; bm.free(); return vv, out


_AX = {'y': (V(1, 0, 0), V(0, 0, 1)), 'z': (V(1, 0, 0), V(0, 1, 0)), 'x': (V(0, 0, 1), V(0, 1, 0))}


def loft(rings, seg=12, ax='y', pw=2.0, rot=0.0, smooth=True, caps=True):
    """rings = [(cx, cy, cz, r1, r2[, pw]), ...] stacked along the chosen axis; superellipse cross-sections."""
    a1, a2 = _AX[ax]; v = []
    for r in rings:
        c = V(r[0], r[1], r[2]); p = r[5] if len(r) > 5 else pw
        for j in range(seg):
            t = 2 * PI * j / seg + rot; ct, st = math.cos(t), math.sin(t)
            x = math.copysign(abs(ct) ** (2 / p), ct); y = math.copysign(abs(st) ** (2 / p), st)
            v.append(c + a1 * (r[3] * x) + a2 * (r[4] * y))
    f = []; n = len(rings)
    for i in range(n - 1):
        for j in range(seg):
            j2 = (j + 1) % seg; f.append([i * seg + j, (i + 1) * seg + j, (i + 1) * seg + j2, i * seg + j2])
    if caps: f.append(list(range(seg))); f.append([(n - 1) * seg + j for j in range(seg)])
    v, f = _fix(v, f); return Part(v, f, smooth)


def ellipsoid(c, r, seg=12, rings=7, smooth=True, rot=None):
    cx, cy, cz = c; rx, ry, rz = r; rs = []
    for i in range(rings + 1):
        a = PI * i / rings; rs.append((cx, cy + ry * math.cos(a), cz, max(1e-4, rx * math.sin(a)), max(1e-4, rz * math.sin(a))))
    p = loft(rs, seg, 'y', smooth=smooth, caps=False)
    if rot is not None: p = xf(p, rot, V(*c))
    return p


def box(c, size, rot=None, smooth=False):
    hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
    v = [V(c[0] + sx * hx, c[1] + sy * hy, c[2] + sz * hz) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    f = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]
    v, f = _fix(v, f); p = Part(v, f, smooth)
    return xf(p, rot, V(*c)) if rot is not None else p


def pipe(points, radius, seg=6, smooth=True, caps=True):
    pts = [Vector(p) for p in points]; v = []; n = len(pts)
    for i, c in enumerate(pts):
        t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized(); ref = V(0, 1, 0) if abs(t.y) < .9 else V(1, 0, 0)
        nn = t.cross(ref).normalized(); bb = t.cross(nn); r = radius(i / max(1, n - 1)) if callable(radius) else radius
        for j in range(seg):
            a = 2 * PI * j / seg; v.append(c + nn * (r * math.cos(a)) + bb * (r * math.sin(a)))
    f = []
    for i in range(n - 1):
        for j in range(seg):
            j2 = (j + 1) % seg; f.append([i * seg + j, (i + 1) * seg + j, (i + 1) * seg + j2, i * seg + j2])
    if caps: f.append(list(range(seg))); f.append([(n - 1) * seg + j for j in range(seg)])
    v, f = _fix(v, f); return Part(v, f, smooth)


def grid(fn, nu, nv, outward=None, wrap=False, smooth=True):
    """Open surface from fn(u, v) -> Vector, u across (0..1), v along (0..1). wrap=True closes u (a ring). outward = a direction (or fn(point)) the faces should look toward."""
    cols = nu if wrap else nu + 1; v = [fn(i / nu, j / nv) for j in range(nv + 1) for i in range(cols)]; f = []
    for j in range(nv):
        for i in range(nu):
            i2 = (i + 1) % cols; f.append([j * cols + i, j * cols + i2, (j + 1) * cols + i2, (j + 1) * cols + i])
    if f and outward is not None:
        pts = [sum((v[k] for k in fc), V()) / 4 for fc in f]; fl = 0
        for fc, ctr in zip(f, pts):
            nrm = (v[fc[2]] - v[fc[0]]).cross(v[fc[3]] - v[fc[1]])   # diagonal cross: robust for faces with a collapsed edge (polar grids)
            if nrm.length_squared < 1e-20: continue
            o = outward(ctr) if callable(outward) else outward; fl += 1 if nrm.dot(o) < 0 else -1
        if fl > 0: f = [list(reversed(fc)) for fc in f]
    return Part(v, f, smooth)


def subd(p, levels=1):
    """Catmull-Clark subdivision of a part (Blender's Subdivision Surface modifier, evaluated and read back)."""
    me = bpy.data.meshes.new('_tmp'); me.from_pydata([tuple(v) for v in p.v], [], p.f); me.update(); ob = bpy.data.objects.new('_tmp', me); bpy.context.scene.collection.objects.link(ob)
    md = ob.modifiers.new('s', 'SUBSURF'); md.levels = levels; md.render_levels = levels
    dg = bpy.context.evaluated_depsgraph_get(); ev = ob.evaluated_get(dg); m2 = ev.to_mesh()
    v = [x.co.copy() for x in m2.vertices]; f = [list(q.vertices) for q in m2.polygons]; ev.to_mesh_clear(); bpy.data.objects.remove(ob, do_unlink=True); bpy.data.meshes.remove(me)
    return Part(v, f, p.smooth)


def sculpt(p, fn):
    return Part([fn(q.copy()) for q in p.v], [list(fc) for fc in p.f], p.smooth)


def xf(p, rot=None, pivot=V(), move=V()):
    """Rotate a part (3x3 matrix) about a pivot, then translate."""
    v = [((rot @ (q - pivot)) + pivot if rot is not None else q.copy()) + move for q in p.v]; return Part(v, [list(fc) for fc in p.f], p.smooth)


def merge(*parts):
    v = []; f = []; sm = parts[0].smooth
    for p in parts: b = len(v); v += p.v; f += [[b + i for i in fc] for fc in p.f]
    return Part(v, f, sm)


# ---------------------------------------------------------------- skeleton + skinning
class Rig:
    """Body skeleton with the procedural rig's exact joint offsets (all in metres for the given height H)."""

    def __init__(s, name, H, bulk=1.0, shoulder=1.0, dims=None):
        s.name, s.H = name, H; u = lambda n: n * H; s.u = u
        d = dict(L1=.245, L2=.235, AL1=.165, AL2=.15, ank=.04, torso=.045, chest=.255, neck=.015, head=.04); d.update(dims or {}); s.dims = d   # fractions of H; the game measures them back from the file
        s.hw = u(.062) * bulk; s.sw = u(.152) * bulk * shoulder
        s.L1, s.L2, s.AL1, s.AL2, s.ank = u(d['L1']), u(d['L2']), u(d['AL1']), u(d['AL2']), u(d['ank'])
        s.Hh = s.L1 + s.L2 + s.ank; s.Ht = s.Hh + u(d['torso']); s.Hs = s.Ht + u(d['chest']); s.Hn = s.Hs + u(d['neck']); s.Hhd = s.Hn + u(d['head'])
        s.bones = {}; s.order = []
        hw, sw, Hh, Ht, Hs, Hn, Hhd = s.hw, s.sw, s.Hh, s.Ht, s.Hs, s.Hn, s.Hhd
        s.bone('hips', None, V(0, Hh, 0), V(0, Ht, 0)); s.bone('spine', 'hips', V(0, Ht, 0), V(0, Hs, 0)); s.bone('chest', 'spine', V(0, Hs, 0), V(0, Hn, 0))
        s.bone('neck', 'chest', V(0, Hn, 0), V(0, Hhd, 0)); s.bone('head', 'neck', V(0, Hhd, 0), V(0, Hhd + u(.15), 0))
        for sd, S in ((-1, 'R'), (1, 'L')):
            s.bone('upper_arm_' + S, 'chest', V(sd * sw, Hs, 0), V(sd * sw, Hs - s.AL1, 0)); s.bone('forearm_' + S, 'upper_arm_' + S, V(sd * sw, Hs - s.AL1, 0), V(sd * sw, Hs - s.AL1 - s.AL2, 0))
            s.bone('hand_' + S, 'forearm_' + S, V(sd * sw, Hs - s.AL1 - s.AL2, 0), V(sd * sw, Hs - s.AL1 - s.AL2 - u(.07), 0))
            s.bone('thigh_' + S, 'hips', V(sd * hw, Hh, 0), V(sd * hw, Hh - s.L1, 0)); s.bone('shin_' + S, 'thigh_' + S, V(sd * hw, Hh - s.L1, 0), V(sd * hw, Hh - s.L1 - s.L2, 0))
            s.bone('foot_' + S, 'shin_' + S, V(sd * hw, s.ank, 0), V(sd * hw, s.ank, u(.12)))
        # skinning proxies: the torso/chest are weighted against horizontal bars so the shoulder yoke blends into the upper arms
        s.wseg = {k: (b[1], b[2]) for k, b in s.bones.items()}
        s.wseg['hips'] = (V(-hw, Hh, 0), V(hw, Hh, 0)); s.wseg['spine'] = (V(0, Ht, 0), V(0, Hs - u(.06), 0)); s.wseg['chest'] = (V(-sw * .8, Hs, 0), V(sw * .8, Hs, 0))
        s.wseg['neck'] = (V(0, Hn, 0), V(0, Hhd, 0)); s.wseg['head'] = (V(0, Hhd, 0), V(0, Hhd + u(.1), 0))

    def bone(s, name, parent, head, tail):
        s.bones[name] = (parent, head, tail); s.order.append(name)
        if hasattr(s, 'wseg'): s.wseg[name] = (head, tail)

    def chain(s, kind, parent, root, n, seglen, tag='', down=V(0, -1, 0)):
        """n bones hanging from `parent` at `root` (absolute); names kind[_tag]_NN. Returns the names."""
        names = []; p = parent; h = Vector(root)
        for i in range(n):
            nm = '%s%s_%02d' % (kind, ('_' + tag) if tag else '', i + 1); t = h + down * seglen; s.bone(nm, p, h.copy(), t.copy()); names.append(nm); p = nm; h = t
        return names

    def weights(s, q, mode):
        k = mode[0]
        if k == 'rigid': return {mode[1]: 1.0}
        if k == 'y':
            keys = mode[1]
            if q.y <= keys[0][0]: return dict(keys[0][1])
            if q.y >= keys[-1][0]: return dict(keys[-1][1])
            for (y0, w0), (y1, w1) in zip(keys, keys[1:]):
                if y0 <= q.y <= y1:
                    t = (q.y - y0) / (y1 - y0); t = smooth01(t); out = {}
                    for n in set(w0) | set(w1): out[n] = w0.get(n, 0) * (1 - t) + w1.get(n, 0) * t
                    return out
        pw = mode[2] if len(mode) > 2 else 3.0; eps = mode[3] if len(mode) > 3 else .03; ws = []
        for nm in mode[1]:
            a, b = s.wseg[nm]; ab = b - a; t = clamp((q - a).dot(ab) / max(1e-9, ab.length_squared), 0, 1); d = (q - (a + ab * t)).length; ws.append((1.0 / (d + eps) ** pw, nm))
        ws.sort(reverse=True); ws = ws[:4]; tot = sum(w for w, _ in ws); return {nm: w / tot for w, nm in ws}

    def armature(s, col):
        arm = bpy.data.armatures.new('rig'); ob = bpy.data.objects.new('rig', arm); col.objects.link(ob)
        bpy.context.view_layer.objects.active = ob; ob.select_set(True); bpy.ops.object.mode_set(mode='EDIT')
        for nm in s.order:
            par, h, t = s.bones[nm]; eb = arm.edit_bones.new(nm); eb.head = B(h); eb.tail = B(t)
            if par: eb.parent = arm.edit_bones[par]
        bpy.ops.object.mode_set(mode='OBJECT'); arm.display_type = 'STICK'; ob['H'] = s.H; s.arm_obj = ob; return ob


class MeshBuilder:
    def __init__(s, name, rig=None):
        s.name, s.rig = name, rig; s.V = []; s.W = []; s.F = []; s.FM = []; s.FS = []; s.mats = []

    def add(s, p, matname, mode=None, smooth=None, cull=None):
        f = p.f
        if cull: f = [fc for fc in f if not cull(sum((p.v[i] for i in fc), V()) / len(fc))]
        b = len(s.V); s.V += p.v
        if s.rig is not None: s.W += [s.rig.weights(q, mode) for q in p.v]
        if matname not in s.mats: s.mats.append(matname)
        mi = s.mats.index(matname); sm = p.smooth if smooth is None else smooth
        for fc in f: s.F.append([b + i for i in fc]); s.FM.append(mi); s.FS.append(sm)

    def tris(s): return sum(len(f) - 2 for f in s.F)

    def finish(s, col, parent=None, rig_obj=None):
        used = sorted({i for f in s.F for i in f}); remap = {o: n for n, o in enumerate(used)}
        verts = [B(s.V[i]) for i in used]; faces = [[remap[i] for i in f] for f in s.F]
        me = bpy.data.meshes.new(s.name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
        for nm in s.mats: me.materials.append(bpy.data.materials[nm])
        me.polygons.foreach_set('material_index', s.FM); me.polygons.foreach_set('use_smooth', s.FS)
        ob = bpy.data.objects.new(s.name, me); col.objects.link(ob)
        if s.rig is not None:
            vg = {}
            for n, i in enumerate(used):
                for bn, w in s.W[i].items():
                    if w < 1e-3: continue
                    g = vg.get(bn) or vg.setdefault(bn, ob.vertex_groups.new(name=bn)); g.add([n], w, 'REPLACE')
            md = ob.modifiers.new('Armature', 'ARMATURE'); md.object = rig_obj
        if parent is not None: ob.parent = parent
        return ob


# ---------------------------------------------------------------- scene helpers
def clean(colname='WG'):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    for d in (bpy.data.meshes, bpy.data.armatures):
        for x in list(d):
            if x.users == 0: d.remove(x)
    col = bpy.data.collections.get(colname) or bpy.data.collections.new(colname)
    if col.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(col)
    return col


def empty(name, pos, parent, col, size=.02):
    e = bpy.data.objects.new(name, None); e.empty_display_type = 'PLAIN_AXES'; e.empty_display_size = size; e.location = B(pos); col.objects.link(e); e.parent = parent; return e


def stats(objs):
    t = 0; v = 0
    for o in objs:
        if o.type == 'MESH': t += sum(len(p.vertices) - 2 for p in o.data.polygons); v += len(o.data.vertices)
    return {'tris': t, 'verts': v}


def render(path, target=(0, .85, 0), az=35, el=10, dist=4.4, res=(900, 1100), lens=70, light='STUDIO'):
    scn = bpy.context.scene; scn.render.engine = 'BLENDER_WORKBENCH'; scn.render.resolution_x, scn.render.resolution_y = res; scn.render.image_settings.file_format = 'PNG'
    sh = scn.display.shading; sh.light = light; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sh.show_shadows = True; sh.show_object_outline = False; sh.show_backface_culling = True   # holes = flipped faces, exactly what the game would show
    if scn.world is None: scn.world = bpy.data.worlds.new('w')
    scn.world.color = (.36, .38, .42)
    cam = bpy.data.objects.get('wg_cam')
    if cam is None: cam = bpy.data.objects.new('wg_cam', bpy.data.cameras.new('wg_cam')); scn.collection.objects.link(cam)
    cam.data.lens = lens; a, e = math.radians(az), math.radians(el); tg = Vector(target)
    # three-space direction (az measured from the character's front, +z) -> blender
    d3 = V(math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)) * dist; cam.location = B(tg + d3)
    look = B(tg) - cam.location; cam.rotation_euler = look.to_track_quat('-Z', 'Y').to_euler(); scn.camera = cam
    scn.render.filepath = path; bpy.ops.render.render(write_still=True); return path


def sheet(out, azs=(30, 150, 270), target=(0, .85, 0), el=8, dist=4.6, res=(600, 900), lens=70):
    """Render several azimuths and tile them side by side into one PNG."""
    import numpy as np
    ps = []; arrs = []
    for i, az in enumerate(azs):
        p = out.replace('.png', '_%d.png' % i); render(p, target, az, el, dist, res, lens); ps.append(p)
    for p in ps:
        im = bpy.data.images.load(p); w, h = im.size; arrs.append(np.array(im.pixels[:]).reshape(h, w, 4)); bpy.data.images.remove(im); os.remove(p)
    A = np.concatenate(arrs, axis=1); h, w = A.shape[:2]; im = bpy.data.images.new('sheet', w, h); im.pixels = A.ravel().tolist(); im.filepath_raw = out; im.file_format = 'PNG'; im.save(); bpy.data.images.remove(im); return out
