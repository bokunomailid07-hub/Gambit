"""Void Gambit - Theme 3: procedural model of the White Knight "Phase Strider" for a live Blender scene.

Run inside Blender (Blender MCP execute_blender_code, or Scripting tab):
    exec(open(r'C:/Users/bokun/Documents/Gambit/tools/blender/build_phase_strider.py').read())
Builds ONE mesh object `phase_strider` (feet on z = 0, 1.4 m tall, facing -Y, shoulders x = +/-0.182, hips x = +/-0.087, arms straight down)
with exactly three slots: Armor_Mat (#EAE7E1), Undersuit_Mat (#1B2830), Emissive_Energy_Mat (#00F5D4).
Then run tools/blender/cx_pipeline.py in --scene mode. Tune the QUALITY dict to move the triangle count.
"""
import bpy, bmesh, math
from mathutils import Vector, Matrix

QUALITY = dict(sph=(14, 9), tube=14, blade=4)
ARM, SUIT, EMI = 0, 1, 2
NAME = 'phase_strider'


def lin(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def make_mats():
    out = []
    for name, hx, emi in (('Armor_Mat', 'EAE7E1', 0), ('Undersuit_Mat', '1B2830', 0), ('Emissive_Energy_Mat', '00F5D4', 1)):
        m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        m.use_nodes = True
        col = tuple(lin(int(hx[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1,)
        bs = m.node_tree.nodes.get('Principled BSDF')
        bs.inputs['Base Color'].default_value = col
        bs.inputs['Emission Color'].default_value = col if emi else (0, 0, 0, 1)
        bs.inputs['Emission Strength'].default_value = 3.0 if emi else 0.0
        bs.inputs['Roughness'].default_value = 0.45
        m.diffuse_color = col
        out.append(m)
    return out


bm = bmesh.new()


def _tag(faces, mat):
    for f in faces: f.material_index = mat


def ell(c, r, mat, rot=(0, 0, 0)):
    """Ellipsoid: centre c, radii r (x, y, z), Euler rotation in degrees."""
    u, v = QUALITY['sph']
    try: g = bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1.0)
    except TypeError: g = bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, diameter=2.0)
    vs = g['verts']
    R = Matrix.Rotation(math.radians(rot[2]), 4, 'Z') @ Matrix.Rotation(math.radians(rot[1]), 4, 'Y') @ Matrix.Rotation(math.radians(rot[0]), 4, 'X')
    S = Matrix.Diagonal((r[0], r[1], r[2], 1))
    bmesh.ops.transform(bm, matrix=Matrix.Translation(c) @ R @ S, verts=vs)
    _tag({f for v_ in vs for f in v_.link_faces}, mat)


def loft(p0, p1, prof, mat, seg=None, hint=(1, 0, 0), caps=True):
    """Tube from p0 to p1. prof = [(t, rx, ry), ...], rx along `hint`, ry across it."""
    seg = seg or QUALITY['tube']
    p0, p1 = Vector(p0), Vector(p1)
    d = (p1 - p0); L = d.length; d.normalize()
    h = Vector(hint); u = (h - h.dot(d) * d).normalized(); w = d.cross(u)
    rings = []
    for t, rx, ry in prof:
        c = p0 + d * (L * t)
        rings.append([bm.verts.new(c + u * rx * math.cos(2 * math.pi * k / seg) + w * ry * math.sin(2 * math.pi * k / seg)) for k in range(seg)])
    fs = []
    for i in range(len(rings) - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            fs.append(bm.faces.new((rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k])))
    if caps:
        fs.append(bm.faces.new(rings[0][::-1])); fs.append(bm.faces.new(rings[-1]))
    _tag(fs, mat)


def blade(pts, widths, th, mat, side=(1, 0, 0)):
    """Closed diamond-section sweep along a path (a thin razor crescent): width in the path plane, thickness along `side`."""
    S = Vector(side)
    rings = []
    n = len(pts)
    for i, p in enumerate(pts):
        p = Vector(p)
        T = (Vector(pts[min(i + 1, n - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
        W = T.cross(S).normalized()
        w = max(widths[i], 0.0015); t = th * (0.35 if i in (0, n - 1) else 1.0)
        rings.append([bm.verts.new(p + W * w), bm.verts.new(p + S * t), bm.verts.new(p - W * w * 0.15), bm.verts.new(p - S * t)])
    fs = []
    for i in range(n - 1):
        for k in range(4):
            k2 = (k + 1) % 4
            fs.append(bm.faces.new((rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k])))
    fs.append(bm.faces.new(rings[0][::-1])); fs.append(bm.faces.new(rings[-1]))
    _tag(fs, mat)


def torus(c, R, r, mat, sy=1.0, seg=28, seg2=10):
    vs = [[bm.verts.new((c[0] + (R + r * math.cos(b)) * math.cos(a), c[1] + (R + r * math.cos(b)) * math.sin(a) * sy, c[2] + r * math.sin(b)))
           for b in [2 * math.pi * j / seg2 for j in range(seg2)]] for a in [2 * math.pi * i / seg for i in range(seg)]]
    fs = []
    for i in range(seg):
        for j in range(seg2):
            fs.append(bm.faces.new((vs[i][j], vs[(i + 1) % seg][j], vs[(i + 1) % seg][(j + 1) % seg2], vs[i][(j + 1) % seg2])))
    _tag(fs, mat)


def P(*a): return a


# ------------------------------------------------------------------------------------------------ centre line
# head: helmet shell, jaw, visor slit, twin swept fins, neck
ell((0, 0.0, 1.322), (0.071, 0.084, 0.078), ARM)
ell((0, -0.03, 1.272), (0.046, 0.05, 0.042), ARM)
ell((0, -0.074, 1.322), (0.052, 0.013, 0.012), EMI, rot=(-8, 0, 0))                     # visor slit
ell((0, -0.064, 1.318), (0.05, 0.02, 0.03), SUIT)                                               # dark faceplate
loft((0, 0, 1.19), (0, 0, 1.275), [(0, 0.036, 0.036), (0.5, 0.032, 0.032), (1, 0.036, 0.036)], SUIT)  # neck
torus((0, 0.005, 1.232), 0.078, 0.016, EMI, sy=0.85)                                        # scarf collar
# scarf trails (flowing, emissive)
blade([(0.04, 0.06, 1.245), (0.07, 0.13, 1.26), (0.10, 0.21, 1.285), (0.13, 0.28, 1.31), (0.17, 0.34, 1.33)], [0.03, 0.034, 0.03, 0.022, 0.006], 0.003, EMI, side=(1, 0, 0))
blade([(-0.03, 0.06, 1.235), (-0.05, 0.14, 1.245), (-0.08, 0.22, 1.265), (-0.11, 0.29, 1.28), (-0.15, 0.35, 1.30)], [0.026, 0.03, 0.026, 0.018, 0.005], 0.003, EMI, side=(1, 0, 0))

# torso: dark undersuit core, chest armour, back plate, abdominal plates, pelvis
loft((0, 0, 0.72), (0, 0, 1.16), [(0, 0.105, 0.075), (0.3, 0.078, 0.062), (0.6, 0.088, 0.066), (1, 0.12, 0.08)], SUIT)
ell((0, -0.004, 1.10), (0.128, 0.088, 0.115), ARM)                                           # chest
ell((0, 0.058, 1.10), (0.115, 0.034, 0.108), ARM)                                               # back plate
ell((0, -0.085, 1.12), (0.019, 0.012, 0.019), EMI)                                           # core node
for z, rx in ((0.9, 0.066), (0.945, 0.07), (0.99, 0.074)):                                  # abdominal plates
    ell((0, -0.043, z), (rx, 0.03, 0.024), ARM)
ell((0, 0.0, 0.768), (0.125, 0.086, 0.072), ARM)                                              # pelvis armour
ell((0, -0.07, 0.72), (0.04, 0.02, 0.03), EMI)                                               # belt node

# ------------------------------------------------------------------------------------------------ the two sides
for s in (1, -1):
    X = lambda x: s * x
    # shoulder: bulky pauldron, node, undersuit upper arm, elbow, white bracer, hand
    ell((X(0.205), 0.0, 1.172), (0.075, 0.074, 0.066), ARM, rot=(0, 0, 0))
    ell((X(0.215), -0.068, 1.178), (0.013, 0.011, 0.013), EMI)
    ell((X(0.19), 0.0, 1.118), (0.052, 0.058, 0.052), ARM)                                    # lower pauldron lip
    loft((X(0.182), 0, 1.15), (X(0.182), 0, 0.945), [(0, 0.045, 0.045), (0.3, 0.042, 0.042), (0.7, 0.037, 0.038), (1, 0.035, 0.036)], SUIT)
    ell((X(0.182), 0, 0.94), (0.036, 0.036, 0.036), SUIT)                                     # elbow
    loft((X(0.182), 0, 0.945), (X(0.182), 0, 0.745), [(0, 0.046, 0.046), (0.2, 0.05, 0.05), (0.6, 0.042, 0.042), (1, 0.033, 0.033)], ARM)
    ell((X(0.182), -0.045, 0.88), (0.012, 0.01, 0.025), EMI, rot=(0, 0, 0))                    # bracer node
    ell((X(0.182), -0.003, 0.69), (0.03, 0.024, 0.056), SUIT)                                  # hand
    ell((X(0.182), -0.022, 0.655), (0.026, 0.014, 0.034), SUIT)                                # fingers
    # mantis-arc forearm blade: outside the forearm, from the elbow sweeping forward and down past the hand
    pts, wd = [], []
    N = QUALITY['blade'] * 3 + 3
    for i in range(N):
        t = i / (N - 1)
        pts.append((X(0.250), 0.035 - 0.21 * t ** 1.8, 0.985 - 0.465 * t))
        wd.append(0.004 + 0.038 * math.sin(math.pi * min(1.0, t * 1.06)) ** 0.8)
    blade(pts, wd, 0.0042, EMI, side=(0.6 * s, 0.8, 0))
    loft((X(0.232), 0.03, 0.98), (X(0.25), 0.03, 0.92), [(0, 0.012, 0.016), (1, 0.01, 0.014)], ARM, seg=8)   # blade mount
    # leg: dark thigh, white thigh shell, knee, shin, ankle, boot
    loft((X(0.087), 0, 0.73), (X(0.087), 0, 0.385), [(0, 0.064, 0.064), (0.25, 0.056, 0.056), (0.65, 0.044, 0.044), (1, 0.042, 0.043)], SUIT)
    ell((X(0.100), -0.016, 0.565), (0.05, 0.062, 0.168), ARM)                                  # thigh shell
    ell((X(0.147), 0.0, 0.60), (0.008, 0.02, 0.03), EMI)                                       # thigh node
    ell((X(0.087), -0.036, 0.37), (0.05, 0.04, 0.052), ARM)                                    # knee cap
    ell((X(0.087), -0.073, 0.37), (0.016, 0.012, 0.022), EMI)                                  # knee node
    loft((X(0.087), 0, 0.35), (X(0.087), 0, 0.078), [(0, 0.047, 0.049), (0.12, 0.05, 0.052), (0.35, 0.05, 0.055), (0.75, 0.036, 0.04), (1, 0.03, 0.032)], ARM)
    ell((X(0.087), 0.045, 0.2), (0.012, 0.012, 0.03), EMI)                                     # calf node (visible from behind)
    ell((X(0.087), 0, 0.075), (0.03, 0.03, 0.03), SUIT)                                        # ankle
    ell((X(0.087), -0.05, 0.04), (0.05, 0.118, 0.04), ARM)                                 # boot
    ell((X(0.087), -0.066, 0.068), (0.012, 0.012, 0.007), EMI)                                 # boot node

# helmet fins and ear discs (per side)
for s in (1, -1):
    blade([(s * 0.050, 0.020, 1.350), (s * 0.068, 0.050, 1.372), (s * 0.084, 0.085, 1.392), (s * 0.098, 0.115, 1.400)], [0.022, 0.024, 0.016, 0.004], 0.006, ARM, side=(1, 0, 0))
    ell((s * 0.073, 0.0, 1.318), (0.009, 0.024, 0.024), EMI)

# ------------------------------------------------------------------------------------------------ finalise
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
bmesh.ops.triangulate(bm, faces=bm.faces[:])
for old in [o for o in bpy.data.objects if o.name.startswith(NAME) or o.name == 'Cube']: bpy.data.objects.remove(old, do_unlink=True)
me = bpy.data.meshes.new(NAME)
bm.to_mesh(me); bm.free()
for p in me.polygons: p.use_smooth = True
for m in make_mats(): me.materials.append(m)
ob = bpy.data.objects.new(NAME, me)
bpy.context.scene.collection.objects.link(ob)
bpy.context.view_layer.objects.active = ob
zs = [v.co.z for v in me.vertices]
print('phase_strider: tris', len(me.polygons), 'verts', len(me.vertices), 'z', round(min(zs), 3), round(max(zs), 3),
      'x', round(min(v.co.x for v in me.vertices), 3), round(max(v.co.x for v in me.vertices), 3), 'slots', [m.name for m in me.materials])
