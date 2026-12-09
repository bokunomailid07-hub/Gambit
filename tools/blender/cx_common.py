"""Void Gambit - Blender helpers for the Theme 3 (Multiverse Cosmos) sculpted characters (Blender 5.x, headless: `python cx_<piece>.py`).

Same three-space conventions and geometry kit as wg_common.py (x right, y up, z forward; character faces +z, its LEFT hand is +x). The skeleton is NOT invented here: it is read from
tools/blender/data/cx_skel_<team>_<type>.json, which is `VG.CX.skeleton(type, team)` dumped from the game, so bone names and rest joints match the procedural rig exactly and the
game can bind the sculpt to its own bones by name (see "sculpted .glb slot" in play/js/cosmos_rigs.js).

Material slot names drive the game's auto-binding: names with glow / core / emis go to the additive glow mesh; names with suit / dark / joint / inner take the faction suit colour;
everything else takes the faction armour colour.
"""
import bpy, bmesh, math, os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wg_common import *          # noqa: F401,F403  (V, B, Part, loft, ellipsoid, box, pipe, grid, subd, sculpt, xf, merge, Rig, MeshBuilder, mat, clean, stats, lerp, clamp, smooth01, PI)
from wg_common import _fix


class SRig(Rig):
    """Rig whose bones come from the game's skeleton dump instead of the Western proportions."""

    def __init__(s, path):
        d = json.load(open(path)); s.name, s.H = d['key'], d['H']; s.bones = {}; s.order = []; s.wseg = {}; s.chains = d['chains']
        d['bones'] = [b for b in d['bones'] if b['n'] != 'wR' and b['n'] != 'halo' and not b['n'].startswith('ring') and not b['n'].startswith('orb') and not b['n'].startswith('flm')]       # `wR` is the game's weapon mount (a prop the sculpt does not carry): the sculpt's fist weights to the hand bone. The halo and the spinning rings stay procedural props: they are not skinned
        heads = {b['n']: V(*b['head']) for b in d['bones']}; kids = {}
        for b in d['bones']:
            if b['parent']: kids.setdefault(b['parent'], []).append(b['n'])
        for b in d['bones']:
            n, p, h = b['n'], b['parent'], heads[b['n']]
            if n in kids: t = heads[kids[n][0]]
            elif n.startswith('h') and len(n) == 2:                                   # hands: continue the forearm (straight down for a hanging arm; a raised forearm points the hand along it)
                d = h - heads[p]
                t = h + (d.normalized() * .09 if d.length > 1e-4 and abs(d.x) + abs(d.z) > .2 * d.length else V(0, -.09, 0))
            elif n.startswith('a') and len(n) == 2: t = h + V(0, 0, .12)             # ankles point along the foot
            elif n == 'head': t = h + V(0, .14, 0)
            else:                                                                  # chain tips continue the last segment
                pr = heads[p]; t = h + (h - pr).normalized() * max(.06, (h - pr).length)
            if (t - h).length < 1e-4: t = h + V(0, -.05, 0)
            s.bones[n] = (p, h, t); s.order.append(n); s.wseg[n] = (h, t)


def mirror(p):
    return Part([V(-q.x, q.y, q.z) for q in p.v], [list(reversed(f)) for f in p.f], p.smooth)


def sidename(x, S):
    if isinstance(x, str): return x.replace('*', S)
    if isinstance(x, (list, tuple)): return type(x)(sidename(i, S) for i in x)
    if isinstance(x, dict): return {sidename(k, S): v for k, v in x.items()}
    return x


def path_tube(rings, caps=True, smooth=True):
    """rings = list of rings, each a list of 3D points (same count). Closed tube through them, faces fixed outward."""
    n = len(rings[0]); v = [V(*p) for r in rings for p in r]; f = []
    for i in range(len(rings) - 1):
        for j in range(n):
            j2 = (j + 1) % n; f.append([i * n + j, (i + 1) * n + j, (i + 1) * n + j2, i * n + j2])
    if caps: f.append(list(range(n))); f.append([(len(rings) - 1) * n + j for j in range(n)])
    v, f = _fix(v, f); return Part(v, f, smooth)


def ribbon(centres, widths, side=V(1, 0, 0), nu=2, wave=None):
    """Flat double-sided strip along a polyline (the scarf tails): u across, v along."""
    def fn(u, vv):
        t = vv * (len(centres) - 1); i = min(int(t), len(centres) - 2); f = t - i; c = centres[i] * (1 - f) + centres[i + 1] * f
        w = widths[i] * (1 - f) + widths[i + 1] * f; off = (u - .5) * w
        ruffle = (wave(vv, u) if wave else 0.0)
        return c + side * off + V(0, 0, 0) + V(0, ruffle, 0)
    return grid(fn, nu, len(centres) - 1, smooth=True)


# ------------------------------------------------------------------ authored clip (armature space -> bone basis)
def rot3(axis, ang):
    """Rotation about a three-space axis ('x'|'y'|'z') as a Blender-space 3x3 matrix (B() is a proper rotation, so axes map straight through)."""
    a = {'x': V(1, 0, 0), 'y': V(0, 1, 0), 'z': V(0, 0, 1)}[axis]; return Matrix.Rotation(ang, 3, B(a))


def key_clip(rig_obj, name, frames, fps, motion):
    """motion(bone_name, t01) -> list of (axis, angle) three-space rotations applied in armature space at the bone head (parents at rest), or None.
    Written as per-bone quaternion keys; the game converts them into its own bone frames (convertClips)."""
    scn = bpy.context.scene; scn.render.fps = fps; scn.frame_start = 1; scn.frame_end = frames + 1
    bpy.context.view_layer.objects.active = rig_obj; bpy.ops.object.mode_set(mode='POSE')
    for pb in rig_obj.pose.bones: pb.rotation_mode = 'QUATERNION'
    for f in range(frames + 1):
        t = (f % frames) / frames
        for pb in rig_obj.pose.bones:
            m = motion(pb.name, t)
            if not m: continue
            R = Matrix.Identity(3)
            for ax, ang in m: R = rot3(ax, ang) @ R
            rest = pb.bone.matrix_local.to_3x3(); pb.rotation_quaternion = (rest.inverted() @ R @ rest).to_quaternion()
            pb.keyframe_insert('rotation_quaternion', frame=f + 1)
    bpy.ops.object.mode_set(mode='OBJECT')
    ad = rig_obj.animation_data
    if ad and ad.action: ad.action.name = name
    for pb in rig_obj.pose.bones: pb.rotation_quaternion = (1, 0, 0, 0)


def export(path, rig_obj, objs, with_anim=True):
    for o in bpy.data.objects: o.select_set(False)
    for o in [rig_obj] + list(objs): o.select_set(True)
    bpy.context.view_layer.objects.active = rig_obj
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=False, export_yup=True, export_skins=True, export_animations=with_anim, export_extras=True,
              export_cameras=False, export_lights=False, export_all_influences=False)
    if with_anim: kw.update(export_animation_mode='ACTIVE_ACTIONS', export_force_sampling=True)
    bpy.ops.export_scene.gltf(**kw); return round(os.path.getsize(path) / 1024, 1)


# ------------------------------------------------------------------ preview (Cycles CPU: no GL in the sandbox)
def preview(path, target=(0, .72, 0), az=30, el=8, dist=4.2, res=(520, 760), lens=70, samples=20):
    scn = bpy.context.scene; scn.render.engine = 'CYCLES'; scn.cycles.samples = samples; scn.cycles.device = 'CPU'; scn.cycles.use_denoising = True
    scn.render.resolution_x, scn.render.resolution_y = res; scn.render.image_settings.file_format = 'PNG'
    if scn.world is None: scn.world = bpy.data.worlds.new('w')
    scn.world.use_nodes = True; bg = scn.world.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (.16, .18, .22, 1); bg.inputs['Strength'].default_value = 1.0
    for nm, loc, en, col in (('key', (2.5, -3.5, 3.5), 900, (1, .95, .88)), ('fill', (-3.5, -2.0, 1.6), 380, (.7, .85, 1)), ('rim', (0, 3.5, 3), 600, (.75, .95, 1))):
        L = bpy.data.objects.get('cx_' + nm)
        if L is None: L = bpy.data.objects.new('cx_' + nm, bpy.data.lights.new('cx_' + nm, 'AREA')); scn.collection.objects.link(L)
        L.location = loc; L.data.energy = en; L.data.color = col; L.data.size = 3.0
        L.rotation_euler = (Vector((0, 0, .8)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.objects.get('cx_cam')
    if cam is None: cam = bpy.data.objects.new('cx_cam', bpy.data.cameras.new('cx_cam')); scn.collection.objects.link(cam)
    cam.data.lens = lens; a, e = math.radians(az), math.radians(el); tg = Vector(target)
    d3 = V(math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)) * dist; cam.location = B(tg + d3)
    cam.rotation_euler = (B(tg) - cam.location).to_track_quat('-Z', 'Y').to_euler(); scn.camera = cam
    scn.render.filepath = path; bpy.ops.render.render(write_still=True); return path
