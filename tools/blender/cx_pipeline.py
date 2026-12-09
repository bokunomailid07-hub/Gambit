"""Void Gambit - Theme 3 production pipeline: raw image-to-3D mesh (.glb / .obj / .ply) -> game-ready rigged character.

    python tools/blender/cx_pipeline.py RAW.glb OUT.glb   (bpy wheel)   or   blender -b --python tools/blender/cx_pipeline.py -- RAW.glb OUT.glb   (installed Blender) [--skel data/cx_skel_white_knight.json] [--tris 10000] [--preview DIR] [--rx DEG] [--rz DEG] [--weights auto|heat|prox] [--views DIR] [--regions [--zone-passes N]] [--center-legs] [--min-island FRAC]

SCENE MODE (a character modelled in an open Blender, e.g. through the Blender MCP): `--scene` makes the first argument the NAME of the mesh object in the current scene instead of a file; the file import,
stray / decimate passes and the texture classification are skipped (the mesh keeps its own Armor_Mat / Undersuit_Mat / Emissive_Energy_Mat slots), and the live scene is used, not a fresh one:
    sys.argv = ['x', '--', '--scene', 'phase_strider', 'C:/path/white_knight.glb', '--preview', 'C:/path/prev']; exec(open('tools/blender/cx_pipeline.py').read(), {'__file__': 'C:/repo/tools/blender/cx_pipeline.py', '__name__': '__main__'})
Runs headless on the `bpy` wheel (Blender 5.x). Steps: import and clean -> normalise (upright, facing -Y, feet on z = 0, height = rig H) -> weld / drop strays / hole-fill / decimate to the triangle target
-> smooth + weighted normals -> classify faces into the faction slots (Armor_Mat / Undersuit_Mat / Emissive_Energy_Mat) from the texture -> armature from the game's skeleton dump
-> skin weights (bone heat, falling back to proximity if heat fails) -> looping Idle clip -> glTF export. The slot names are what the game's loader keys on (play/js/cosmos_rigs.js, "sculpted .glb slot").
"""
import bpy, bmesh, math, os, sys, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cx_common import SRig, key_clip, export, preview, lin, B, V, rot3, PI
import cx_regions as RG
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]      # under `blender -b --python cx_pipeline.py -- RAW OUT ...` the script's arguments come after --
def opt(n, d=None): return argv[argv.index(n) + 1] if n in argv else d
VAL = ('--archetype', '--ctr-y', '--tex-size', '--skel', '--tris', '--preview', '--rx', '--rz', '--weights', '--views', '--min-island', '--zone-passes', '--taubin', '--height', '--ctr-x')                          # options that take a value; every other --flag is boolean
pos = [a for i, a in enumerate(argv) if not a.startswith('--') and (i == 0 or argv[i - 1] not in VAL)]
RAW, OUT = pos[0], pos[1]
SKEL = opt('--skel', os.path.join(HERE, 'data', 'cx_skel_white_knight.json')); TRIS = int(opt('--tris', 10000)); PREV = opt('--preview'); WMODE = opt('--weights', 'auto')
RX, RZ = float(opt('--rx', 0)), float(opt('--rz', 0)); SCENE = '--scene' in argv; VIEWS = opt('--views'); REGIONS = '--regions' in argv; BAKE = '--bake' in argv; ARCHETYPE = opt('--archetype', 'strider'); CTR_Y = opt('--ctr-y'); TEXS = int(opt('--tex-size', 1024)); CENTER_LEGS = '--center-legs' in argv; MIN_ISLAND = float(opt('--min-island', .0008)); REGIONS_PASSES = int(opt('--zone-passes', 1))   # --min-island FRAC: islands smaller than FRAC of all faces are stray (a floating ring or orb is legitimate: lower it); --center-legs: centre x on the leg midline instead of the bounding box (blades or a cape skew the box); --regions: symmetric zone slots (cx_regions.py) instead of colour projection; --views DIR: front.png / left.png / back.png (RGBA cut-outs) to project colours from when the mesh has no texture (shape-only generators such as Hunyuan3D-2mv)


def log(*a): print('[cx]', *a, flush=True)


# ------------------------------------------------------------------------------------------------ 1. import + clean
if not SCENE:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ext = os.path.splitext(RAW)[1].lower()
    if ext in ('.glb', '.gltf'): bpy.ops.import_scene.gltf(filepath=RAW)
    elif ext == '.obj': bpy.ops.wm.obj_import(filepath=RAW)
    elif ext == '.ply': bpy.ops.wm.ply_import(filepath=RAW)
    else: raise SystemExit('unsupported input ' + ext)
scn = bpy.context.scene
if SCENE:
    ob = bpy.data.objects[RAW]; ob.name = 'phase_strider' if ob.name != 'phase_strider' else ob.name
    for o in list(scn.objects):                                   # drop a previous rig of ours; keep the mesh (and anything the artist parked) untouched
        if o.type == 'ARMATURE' and o.name.startswith('rig'): bpy.data.objects.remove(o, do_unlink=True)
    for m_ in list(ob.modifiers):
        if m_.type == 'ARMATURE': ob.modifiers.remove(m_)
    ob.vertex_groups.clear(); mw = ob.matrix_world.copy(); ob.parent = None; ob.matrix_world = mw
    for o in scn.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
else:
    meshes = [o for o in scn.objects if o.type == 'MESH']
    for o in meshes:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
        for m in list(o.modifiers): o.modifiers.remove(m)
        o.vertex_groups.clear()
    for o in list(scn.objects):
        if o.type != 'MESH': bpy.data.objects.remove(o, do_unlink=True)
    for o in scn.objects: o.select_set(False)
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1: bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active; ob.name = 'phase_strider'
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
me = ob.data
log('imported', len(me.vertices), 'verts', sum(len(p.vertices) - 2 for p in me.polygons), 'tris', 'materials', [m.name for m in me.materials if m])

# ------------------------------------------------------------------------------------------------ 2. normalise: upright, facing -Y (the game's +Z), feet on z = 0, height = rig H
rig_data = json.load(open(SKEL)); H = rig_data['H']
def bbox():
    v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3); return v, v.min(0), v.max(0)
v, lo, hi = bbox(); dims = hi - lo
if dims[1] > dims[2] * 1.2 and RX == 0:          # lying on its side along Y (some exporters): stand it up
    RX = 90; log('tall axis is Y: rotating +90 about X')
if RX or RZ:
    ob.rotation_euler = (math.radians(RX), 0, math.radians(RZ)); bpy.ops.object.transform_apply(rotation=True)
v, lo, hi = bbox(); s = float(opt('--height', H)) / (hi[2] - lo[2])          # --height M: full height incl. horns / crests, when the rig's H is the body alone
me.transform(Matrix.Scale(s, 4)); v, lo, hi = bbox()
cx0 = (lo[0] + hi[0]) / 2
if CENTER_LEGS:                                                  # generators centre the sculpt on its bounding box: wide blades / capes then push the body off the skeleton's midline
    leg = v[(v[:, 2] > lo[2] + .10 * H) & (v[:, 2] < lo[2] + .32 * H)]; cx0 = (leg[:, 0].min() + leg[:, 0].max()) / 2; log('centring x on the leg midline, shift %.3f' % (cx0 - (lo[0] + hi[0]) / 2))
CTR_X = opt('--ctr-x')
if CTR_X:                                                        # --ctr-x Z0,Z1 (fractions of the full height): centre x on that slice (a symmetric torso / waist slice), not on the legs or the bounding box
    zx0_, zx1_ = [float(q) for q in CTR_X.split(',')]; sx_ = v[(v[:, 2] > lo[2] + zx0_ * (hi[2] - lo[2])) & (v[:, 2] < lo[2] + zx1_ * (hi[2] - lo[2]))]; cx0 = (sx_[:, 0].min() + sx_[:, 0].max()) / 2; log('centring x on the %s slice, shift %.3f' % (CTR_X, cx0 - (lo[0] + hi[0]) / 2))
cy0 = (lo[1] + hi[1]) / 2
if CTR_Y:                                                        # --ctr-y Z0,Z1 (fractions of H): centre depth on the torso slice instead of the bounding box (a long tail or cape would push the body off the skeleton)
    z0_, z1_ = [float(q) for q in CTR_Y.split(',')]; sl = v[(v[:, 2] > lo[2] + z0_ * H) & (v[:, 2] < lo[2] + z1_ * H)]; cy0 = (sl[:, 1].min() + sl[:, 1].max()) / 2; log('centring depth on the torso slice, shift %.3f' % (cy0 - (lo[1] + hi[1]) / 2))
me.transform(Matrix.Translation(Vector((-cx0, -cy0, -lo[2])))); v, lo, hi = bbox()
MIRROR = opt('--mirror')
if MIRROR:                                                       # --mirror right|left: keep one half (x < 0 is the character's right) and mirror it, for a sculpt whose other side is damaged (a mask artefact) or lopsided
    bm = bmesh.new(); bm.from_mesh(me); sgn_ = 1 if MIRROR == 'right' else -1
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(sgn_, 0, 0), clear_outer=True, clear_inner=False)
    half_ = bm.faces[:]; mg_ = bmesh.ops.mirror(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], axis='X', merge_dist=H * 1e-4)
    bm.to_mesh(me); bm.free(); me.update(); v, lo, hi = bbox(); log('mirrored the %s half: %d verts' % (MIRROR, len(me.vertices)))
log('normalised: scale %.4f, size %s' % (s, np.round(hi - lo, 3)))

# ------------------------------------------------------------------------------------------------ 3. weld, strays, holes, decimate
if not SCENE:
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=H * 2e-4)
    bmesh.ops.dissolve_degenerate(bm, dist=H * 1e-5, edges=bm.edges[:])
    loose = [x for x in bm.verts if not x.link_faces]; bmesh.ops.delete(bm, geom=loose, context='VERTS')
    seen = set(); islands = []
    for f in bm.faces:
        if f.index in seen: continue
        st = [f]; seen.add(f.index); isl = []
        while st:
            a = st.pop(); isl.append(a)
            for e in a.edges:
                for b in e.link_faces:
                    if b.index not in seen: seen.add(b.index); st.append(b)
        islands.append(isl)
    bm.faces.ensure_lookup_table()
    tot = len(bm.faces); drop = [f for isl in islands if len(isl) < max(24, MIN_ISLAND * tot) for f in isl]
    bmesh.ops.delete(bm, geom=drop, context='FACES'); bmesh.ops.delete(bm, geom=[x for x in bm.verts if not x.link_faces], context='VERTS')
    log('islands', len(islands), '-> dropped', len(drop), 'stray faces')
    bm.to_mesh(me); bm.free(); me.update()

    ntri = sum(len(p.vertices) - 2 for p in me.polygons)
    for it in range(4):                                         # collapse towards the target; re-aim until the count sits in the 8k-12k band
        ntri = sum(len(p.vertices) - 2 for p in me.polygons)
        if TRIS * .9 <= ntri <= TRIS * 1.1 or ntri < TRIS * .9: break
        md = ob.modifiers.new('dec', 'DECIMATE'); md.decimate_type = 'COLLAPSE'; md.ratio = min(.98, TRIS / ntri); md.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier='dec')
    bm = bmesh.new(); bm.from_mesh(me)
    bnd = [e for e in bm.edges if e.is_boundary]
    if bnd:
        try: bmesh.ops.holes_fill(bm, edges=bnd, sides=12)
        except Exception as e: log('holes_fill skipped', e)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(me); bm.free(); me.update()
    bm = bmesh.new(); bm.from_mesh(me)
    nm = sum(1 for e in bm.edges if not e.is_manifold); log('after decimate: %d tris, %d non-manifold edges' % (sum(len(f.verts) - 2 for f in bm.faces), nm)); bm.free()
    TAUBIN = int(opt('--taubin', 0))
    if TAUBIN:                                                  # soft sculpts (image-to-3D from a 768 px sheet) are lumpy: volume-preserving Taubin smoothing (lambda .5 / mu -.53) takes the lumps out without shrinking the figure
        E_ = np.array([e.vertices[:] for e in me.edges]); P_ = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', P_); P_ = P_.reshape(-1, 3); deg = np.bincount(E_.ravel(), minlength=len(P_)).astype(float)[:, None]
        for it in range(TAUBIN):
            for lam in (.5, -.53):
                acc = np.zeros_like(P_); np.add.at(acc, E_[:, 0], P_[E_[:, 1]]); np.add.at(acc, E_[:, 1], P_[E_[:, 0]]); P_ = P_ + lam * (acc / np.maximum(deg, 1) - P_)
        me.vertices.foreach_set('co', P_.ravel()); me.update(); log('taubin smoothing, %d passes' % TAUBIN)

def heat_skin(o, a):
    """Bone-heat skin `o` to armature `a` (ARMATURE_AUTO). Returns True when it ran."""
    for x in scn.objects: x.select_set(False)
    o.select_set(True); a.select_set(True); bpy.context.view_layer.objects.active = a
    try: bpy.ops.object.parent_set(type='ARMATURE_AUTO'); return True
    except Exception as e: log('heat weights raised', e); return False


def dominant_parts(o):
    """Per-face body part index (cx_regions.PARTS) from the dominant skin-weight bone of each vertex."""
    names = [g.name for g in o.vertex_groups]; pm = [RG.part_names(n) for n in names]; d = o.data
    dom = np.array([max(v.groups, key=lambda g: g.weight).group if v.groups else 0 for v in d.vertices])
    return np.array([RG.PARTS.index(pm[np.bincount(dom[list(q.vertices)]).argmax()]) if pm[np.bincount(dom[list(q.vertices)]).argmax()] in RG.PARTS else 0 for q in d.polygons])


def face_arrays(bm_, partv):
    cen = np.array([f.calc_center_median()[:] for f in bm_.faces]); nrm = np.array([f.normal[:] for f in bm_.faces]); return cen, nrm, np.array([RG.PARTS[i] for i in partv])


if REGIONS and not SCENE:
    # Zone slots need a body-part map and fine faces along the zone edges. 1) a throw-away heat skin gives each face its body part; 2) faces that straddle a zone edge are split once (the visor patch twice),
    # children keep the parent's part in material_index; 3) cx_regions labels the finer mesh (step 4); 4) the real skin is made on the final mesh (step 5).
    col = scn.collection; rig = SRig(SKEL); arm = rig.armature(col)
    dup = ob.copy(); dup.data = me.copy(); col.objects.link(dup); dup.parent = None
    if heat_skin(dup, arm): part_f = dominant_parts(dup)
    else: part_f = np.zeros(len(me.polygons), int)
    bpy.data.objects.remove(dup, do_unlink=True)
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    adj0 = [[b.index for e in f.edges for b in e.link_faces if b is not f] for f in bm.faces]
    for _ in range(4):                                         # majority filter: smooth body-part borders (a heat skin leaves ragged ones where limbs touch)
        nw = part_f.copy()
        for i, nb in enumerate(adj0):
            if nb: nw[i] = np.bincount([part_f[j] for j in nb] + [part_f[i]], minlength=len(RG.PARTS)).argmax()
        part_f = nw
    if ARCHETYPE in ('queen', 'empress', 'bishop', 'oracle', 'monarch', 'regent', 'scout'):   # her helm hangs over a very short neck bone: the heat skin gives it to `neck` too. Above the head joint (inside the helm's width) it is head.
        hy_ = next(b['head'][1] for b in rig_data['bones'] if b['n'] == 'head')
        for i_, f in enumerate(bm.faces):
            c_ = f.calc_center_median()
            if RG.PARTS[part_f[i_]] == 'neck' and c_.z > hy_ + .005 and abs(c_.x) < (.17 if ARCHETYPE == 'scout' else .13): part_f[i_] = RG.PARTS.index('head')
    for f, pi in zip(bm.faces, part_f): f.material_index = int(pi)
    zc_ = np.array([f.calc_center_median().z for f in bm.faces]); log('body parts (faces, z range):', {RG.PARTS[i]: (int((part_f == i).sum()), round(float(zc_[part_f == i].min()), 2), round(float(zc_[part_f == i].max()), 2)) for i in range(len(RG.PARTS)) if (part_f == i).any()})
    # The sculpt fuses the hands to the thighs / hips (arms hang flush). Any pose that lifts an arm would stretch that bridge into a web, so cut the contact seam and cap the openings: each limb stays a closed shell.
    FAMILY = {'u': 'arm', 'f': 'arm', 'h': 'arm', 't': 'leg', 'k': 'leg', 'a': 'leg', 'hips': 'hips'}
    if ARCHETYPE == 'empress': FAMILY.update({'um': 'arm', 'fm': 'arm', 'hm': 'arm', 'ul': 'arm', 'fl': 'arm', 'hl': 'arm'})        # the middle and lower arm pairs are arms too
    if ARCHETYPE == 'stalker': FAMILY.update({'sy': 'leg', 'sz': 'leg', 'sw': 'leg'})        # the pauldron touches the scythe forearm: cut that contact like the hand / thigh one (the scythe counts as the 'other' shell)
    STK_ = ARCHETYPE == 'stalker'
    def fam_face(f):                                           # 1 arm, 2 legs / hips / scythes (the 'other' shell), 0 the rest; Stalker: 3 right leg, 4 hips (its legs are fused at the inner thigh: cut left from right, keep the hip joints)
        F_ = FAMILY.get(RG.PARTS[f.material_index])
        if F_ == 'arm': return 1
        if STK_ and F_ == 'leg' and RG.PARTS[f.material_index] in ('t', 'k', 'a'): return 3 if sum(v.co.x for v in f.verts) < 0 else 2
        if STK_ and F_ == 'hips': return 4
        return 2 if F_ in ('leg', 'hips') else 0
    famf = np.array([fam_face(f) for f in bm.faces])
    vf = {}
    for f, fm in zip(bm.faces, famf):
        for v in f.verts: vf.setdefault(v.index, set()).add(fm)
    pinch = {i for i, fs_ in vf.items() if 1 in fs_ and (fs_ & {2, 3, 4})}
    pinch3 = {i for i, fs_ in vf.items() if 3 in fs_ and 2 in fs_} if STK_ else set()          # right-leg faces get their own copy of every vertex they share with a left-leg face
    if pinch or pinch3:                                                  # arm faces get their own copy of every vertex they share with a leg / pelvis face; the sculpt's fused contact patch becomes two shells
        bm.verts.ensure_lookup_table(); bm2 = bmesh.new(); nv = [bm2.verts.new(v.co) for v in bm.verts]; cp = {i: bm2.verts.new(bm.verts[i].co) for i in pinch}; cp3 = {i: bm2.verts.new(bm.verts[i].co) for i in pinch3}; mi = []
        for f, fm in zip(bm.faces, famf):
            vs = [cp[v.index] if (fm == 1 and v.index in pinch) else cp3[v.index] if (fm == 3 and v.index in pinch3) else nv[v.index] for v in f.verts]
            try: nf_ = bm2.faces.new(vs); nf_.material_index = f.material_index
            except ValueError: pass
        bm.free(); bm = bm2; bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
        fam_of = fam_face
        bnd = [e for e in bm.edges if e.is_boundary]; comps = []
        for grp in (1, 3, 0):                                  # arm-side loops, right-leg loops, then everything else: they share no vertex, so no loop can bridge them
            left = {e for e in bnd if ((fam_of(e.link_faces[0]) == grp) if grp else (fam_of(e.link_faces[0]) not in (1, 3)))}
            bdeg = {}
            for e in left:
                for v in e.verts: bdeg[v] = bdeg.get(v, 0) + 1
            while left:
                st = [left.pop()]; comp = list(st)
                while st:
                    e = st.pop()
                    for v in e.verts:
                        if bdeg[v] != 2: continue                  # a pinch vertex (4 boundary edges) separates the lobes of a figure-eight loop: each lobe closes on itself through it
                        for e2 in v.link_edges:
                            if e2 in left: left.discard(e2); st.append(e2); comp.append(e2)
                comps.append(comp)
        made = 0
        def ordered(comp):                                     # walk a closed edge loop into an ordered vertex list (None when it is not a simple loop)
            nxt = {}
            for e in comp:
                for v in e.verts: nxt.setdefault(v, []).append(e)
            if any(len(x) != 2 for x in nxt.values()): return None
            e0 = comp[0]; v0 = e0.verts[0]; seq = [v0]; v = e0.verts[1]; e = e0
            while v is not v0 and len(seq) <= len(comp):
                seq.append(v); e = [x for x in nxt[v] if x is not e][0]; v = e.other_vert(v)
            return seq if len(seq) == len(comp) else None
        for comp in comps:
            seq = ordered(comp) if len(comp) >= 3 else None
            if not seq:
                if len(comp) >= 3:
                    dg = {}
                    for e in comp:
                        for v in e.verts: dg[v] = dg.get(v, 0) + 1
                    log('cap loop not simple:', len(comp), 'edges, vertex degree histogram', {k: list(dg.values()).count(k) for k in set(dg.values())})
                continue
            try:
                f = bm.faces.new(seq); f.material_index = int(np.bincount([x.material_index for e in comp for x in e.link_faces if x is not f]).argmax())
                bmesh.ops.poke(bm, faces=[f], offset=0.0); made += len(seq)          # fan to the loop centre: works for non-planar loops where a triangulation of the n-gon would fold over
            except ValueError as ex: log('seam cap skipped for a loop of', len(comp), 'edges:', ex)
        bm.faces.ensure_lookup_table(); bm.edges.ensure_lookup_table()
        log('open boundary edges left after capping:', sum(1 for e in bm.edges if e.is_boundary))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.faces.ensure_lookup_table()
        log('hand / thigh contact: duplicated', len(pinch), 'vertices; capped', len(comps), 'loops, sizes', sorted(len(c) for c in comps), '->', made, 'cap faces')
    def split(sel_faces, cuts):
        eds = list({e for f in sel_faces for e in f.edges})
        if eds: bmesh.ops.subdivide_edges(bm, edges=eds, cuts=cuts, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.faces.ensure_lookup_table()
    def virtual(bm_):                                          # 4 sub-triangle centres per triangle, same normal and part: where their labels differ the zone edge crosses the face
        cs, ns, ps = [], [], []
        for f in bm_.faces:
            a_, b_, c_ = [v.co.copy() for v in f.verts]; m = ((a_ + b_) / 2, (b_ + c_) / 2, (c_ + a_) / 2)
            for t in ((a_, m[0], m[2]), (b_, m[1], m[0]), (c_, m[2], m[1]), (m[0], m[1], m[2])): cs.append(((t[0] + t[1] + t[2]) / 3)[:]); ns.append(f.normal[:]); ps.append(RG.PARTS[f.material_index])
        return np.array(cs), np.array(ns), np.array(ps)
    for rnd in range(0 if ARCHETYPE in ('stalker', 'queen', 'empress', 'bishop', 'oracle', 'golem', 'juggernaut', 'monarch', 'regent', 'mite', 'scout') else 1 + (REGIONS_PASSES - 1)):                     # the stalker's zones are drawn by the baked mask: no zone-edge subdivision
        cs, ns, ps = virtual(bm); lv = RG.strider(cs, ns, ps, mirrored=False).reshape(-1, 4); strad = [f for f, row in zip(bm.faces, lv) if len(set(row)) > 1]
        log('zone edge faces split (pass %d):' % (rnd + 1), len(strad), 'of', len(bm.faces)); split(strad, 1)
    hz = [] if ARCHETYPE in ('stalker', 'queen', 'empress', 'bishop', 'oracle', 'golem', 'juggernaut', 'monarch', 'regent', 'mite', 'scout') else [f for f in bm.faces if 1.284 < f.calc_center_median().z < 1.322 and f.normal.y < -.25 and abs(f.calc_center_median().x) < .07]
    log('visor patch faces:', len(hz)); split(hz, 3)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(me); bm.free(); me.update(); log('zone mesh:', sum(len(q.vertices) - 2 for q in me.polygons), 'tris')
for p in me.polygons: p.use_smooth = True
wn = ob.modifiers.new('wn', 'WEIGHTED_NORMAL'); wn.keep_sharp = True; wn.weight = 50
bpy.ops.object.modifier_apply(modifier='wn')
if 'color' in me.color_attributes or me.color_attributes:
    for ca in list(me.color_attributes): me.color_attributes.remove(ca)           # slots carry the colour; vertex colours would multiply into the toon material

# ------------------------------------------------------------------------------------------------ 4. faction slots from the texture
def rgb2hsv(c):
    r, g, b = c[..., 0], c[..., 1], c[..., 2]; mx = c.max(-1); mn = c.min(-1); d = mx - mn + 1e-9
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6.0
    return h, np.where(mx > 1e-6, d / (mx + 1e-9), 0), mx


def classify(c):
    """c: (n,3) sRGB 0..1  ->  0 armor, 1 undersuit, 2 emissive. Thresholds follow the Astral Symbiont art: cyan / mint energy, near-black teal undersuit, ivory armour."""
    h, s, vv = rgb2hsv(c); cl = np.zeros(len(c), np.int8)
    cl[(vv < .34)] = 1
    cl[(vv > .55) & (s > .30) & (h > .36) & (h < .56)] = 2
    return cl


HAVE_SLOTS = SCENE and all(any(k in (m.name if m else '') for m in me.materials) for k in ('Armor', 'Undersuit', 'Emissive'))
if REGIONS and not SCENE:
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    cen_, nrm_, part_ = face_arrays(bm, np.array([f.material_index for f in bm.faces]))
    lab = ({'stalker': RG.stalker, 'queen': RG.queen, 'empress': RG.empress, 'bishop': RG.bishop, 'oracle': RG.oracle, 'golem': RG.golem, 'juggernaut': RG.juggernaut, 'monarch': RG.monarch, 'regent': RG.regent, 'mite': RG.mite, 'scout': RG.scout}.get(ARCHETYPE, RG.strider))(cen_, nrm_, part_)
    if ARCHETYPE == 'queen' and VIEWS:                          # the hair that falls over the shoulders belongs to no hair bone: take it from the mint blob in the turnaround art (front / back / side by facing)
        import cx_bake
        V3_ = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', V3_); art_ = cx_bake.Art(VIEWS, V3_.reshape(-1, 3), cx_bake.PROFILES['queen']); hv_ = np.zeros(len(cen_), np.float32)
        for nm_, m_ in (('front', nrm_[:, 1] < -.30), ('back', nrm_[:, 1] > .30), ('left', (np.abs(nrm_[:, 0]) > .5) & (np.abs(nrm_[:, 1]) <= .30))):
            if m_.any(): hv_[m_] = art_.sample(nm_, cen_[m_], 2)
        hair_ = (hv_ > .5) & (lab == RG.ARM); lab[hair_] = RG.CLOTH; log('hair faces from the art:', int(hair_.sum()))
    adj = [[b.index for e in f.edges for b in e.link_faces if b is not f] for f in bm.faces]; bm.free()
    lab = RG.smooth(lab, adj, 2)
    me.materials.clear()
    for nm_, hx_, ro_, em_ in RG.SLOTS:
        m = bpy.data.materials.new(nm_); m.use_nodes = True; b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); c = lin(hx_)
        b.inputs['Base Color'].default_value = (c[0], c[1], c[2], 1); b.inputs['Roughness'].default_value = ro_; b.inputs['Metallic'].default_value = 1.0 if nm_ == 'Metal_Mat' else 0.0
        if em_: e = lin(em_); b.inputs['Emission Color'].default_value = (e[0], e[1], e[2], 1); b.inputs['Emission Strength'].default_value = 4.0
        m.diffuse_color = (c[0], c[1], c[2], 1); m['hex'] = hx_; me.materials.append(m)
    me.polygons.foreach_set('material_index', lab.astype(np.int32)); me.update()
    log('zone faces per slot', {n[0].replace('_Mat', ''): int((lab == i).sum()) for i, n in enumerate(RG.SLOTS)})
elif HAVE_SLOTS: log('scene mode: keeping the mesh\'s own slots', [m.name for m in me.materials])
else:
    img = None
    for m in me.materials:
        if m and m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type == 'TEX_IMAGE' and n.image: img = n.image; break
        if img: break
    nf = len(me.polygons); cls = np.zeros(nf, np.int8)
    if VIEWS and not (img and me.uv_layers.active):
        # Orthographic projection of the three turnaround views onto the normalised mesh (Blender: x = character's left, -y = front, z up, feet on 0, height H).
        # Each view's figure bounding box is scaled to the mesh height and centred on the mesh bounding box; a face samples the view its normal points at (front / back / left; the
        # character's right side reuses the left view mirrored). Faces whose view pixel is transparent fall back to the armour class.
        from PIL import Image
        V3 = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', V3); V3 = V3.reshape(-1, 3); vmin, vmax = V3.min(0), V3.max(0); ctr = (vmin + vmax) / 2
        ims = {}
        for nm in ('front', 'left', 'back'):
            a = np.asarray(Image.open(os.path.join(VIEWS, nm + '.png')).convert('RGBA'), np.float32) / 255; al = a[..., 3] > .5
            ys, xs = np.where(al); ims[nm] = (a, xs.min(), xs.max(), ys.min(), ys.max())
        NB = 160; zb = lambda z: np.clip(((z - vmin[2]) / (vmax[2] - vmin[2]) * (NB - 1)).astype(int), 0, NB - 1)
        def smooth_ext(lo, hi):                # per-row [lo, hi] -> median over +-3 rows; empty rows borrow the nearest filled row
            ok = np.isfinite(lo); idx = np.where(ok)[0]
            lo = np.interp(np.arange(len(lo)), idx, lo[idx]); hi = np.interp(np.arange(len(hi)), idx, hi[idx]); k = np.ones(7) / 7
            return np.convolve(np.pad(lo, 3, mode='edge'), k, 'valid'), np.convolve(np.pad(hi, 3, mode='edge'), k, 'valid')
        mext = {}                              # mesh silhouette per z row, in each view's own horizontal coordinate
        for nm, uv_ in (('front', V3[:, 0] - ctr[0]), ('back', -(V3[:, 0] - ctr[0])), ('left', V3[:, 1] - ctr[1])):
            lo = np.full(NB, np.inf); hi = np.full(NB, -np.inf); np.minimum.at(lo, zb(V3[:, 2]), uv_); np.maximum.at(hi, zb(V3[:, 2]), uv_)
            lo[~np.isfinite(lo)] = np.nan; mext[nm] = smooth_ext(lo, hi)
        iext = {}                              # image silhouette per image row, resampled to the same NB z rows
        for nm in ims:
            a, x0, x1, y0, y1 = ims[nm]; lo = np.full(NB, np.nan); hi = np.full(NB, np.nan)
            for r in range(NB):
                y = int(round(y1 - (r + .5) / NB * (y1 - y0))); xs_ = np.where(a[max(y - 1, 0):y + 2, :, 3].max(0) > .5)[0]
                if len(xs_): lo[r], hi[r] = xs_.min(), xs_.max()
            iext[nm] = smooth_ext(lo, hi)
        def sample(nm, u_m, z_m):             # u_m: horizontal metres from the mesh centre (image right = +), z_m: metres above the feet
            a, x0, x1, y0, y1 = ims[nm]; r = zb(z_m); ml, mr = mext[nm]; il, ir = iext[nm]
            t = (u_m - ml[r]) / np.maximum(mr[r] - ml[r], 1e-3); px = np.clip((il[r] + t * (ir[r] - il[r])).astype(int), 0, a.shape[1] - 1)
            py = np.clip((y1 - (z_m - vmin[2]) / (vmax[2] - vmin[2]) * (y1 - y0)).astype(int), 0, a.shape[0] - 1)
            return a[py, px]
        cen = np.empty((nf, 3)); nrm = np.empty((nf, 3))
        for p in me.polygons: cen[p.index] = p.center; nrm[p.index] = p.normal
        rgba = np.ones((nf, 4), np.float32); rgba[:, 3] = 0; use = {}
        m_f = nrm[:, 1] < -.35; m_b = nrm[:, 1] > .35; m_s = (np.abs(nrm[:, 0]) > .35) & ~m_f & ~m_b
        c0 = cen - ctr
        for nm, m, uu in (('front', m_f, c0[:, 0]), ('back', m_b, -c0[:, 0]), ('left', m_s, c0[:, 1])):
            if m.any(): rgba[m] = sample(nm, uu[m], cen[m, 2])
        rest = rgba[:, 3] < .5                # faces facing up / down or off the silhouette: take the front, else back
        for nm, uu in (('front', c0[:, 0]), ('back', -c0[:, 0])):
            if rest.any(): rgba[rest] = sample(nm, uu[rest], cen[rest, 2]); rest = rgba[:, 3] < .5
        cls = classify(rgba[:, :3]); cls[rgba[:, 3] < .5] = 0
        log('projected colours from', VIEWS, '| armor / undersuit / emissive faces', [int((cls == i).sum()) for i in range(3)])
    elif img and me.uv_layers.active:
        W, Hh = img.size; px = np.empty(W * Hh * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(Hh, W, 4)[..., :3]
        px = np.where(px <= .0031308, px * 12.92, 1.055 * np.power(np.clip(px, 1e-6, 1), 1 / 2.4) - .055) if img.colorspace_settings.name.lower().startswith('non') is False else px   # to sRGB for the thresholds
        uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        for p in me.polygons:
            u, vq = uv[p.loop_start:p.loop_start + p.loop_total].mean(0); cls[p.index] = 0
            cols = px[int(np.clip(vq, 0, .9999) * Hh), int(np.clip(u, 0, .9999) * W)][None]; cls[p.index] = classify(cols)[0]
        log('classified from texture', img.name, img.size[:])
    else:                                                      # no texture: classify by each material's own colour / emission
        mcls = []
        for m in me.materials:
            b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if m and m.use_nodes else None
            if b is None: mcls.append(0); continue
            em = b.inputs['Emission Strength'].default_value > .5 if 'Emission Strength' in b.inputs else False
            c = np.array(b.inputs['Base Color'].default_value[:3]); c = np.where(c <= .0031308, c * 12.92, 1.055 * np.power(np.clip(c, 1e-6, 1), 1 / 2.4) - .055)
            mcls.append(2 if em else int(classify(c[None])[0]))
        for p in me.polygons: cls[p.index] = mcls[p.material_index] if p.material_index < len(mcls) else 0
        log('no texture: classified by material colour', mcls)
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    for _ in range(9):                                         # majority filter over face neighbours: no speckle on the plate / suit borders
        new = cls.copy()
        for f in bm.faces:
            nb = [cls[b.index] for e in f.edges for b in e.link_faces if b is not f]
            if nb: new[f.index] = np.bincount(nb + [cls[f.index]], minlength=3).argmax()
        cls = new
    bm.free()
    me.materials.clear()
    def slot(name, hexc, rough, emit=None):
        m = bpy.data.materials.new(name); m.use_nodes = True; b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        c = lin(hexc); b.inputs['Base Color'].default_value = (c[0], c[1], c[2], 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = 0
        if emit: e = lin(emit); b.inputs['Emission Color'].default_value = (e[0], e[1], e[2], 1); b.inputs['Emission Strength'].default_value = 4.0
        m.diffuse_color = (c[0], c[1], c[2], 1); m['hex'] = hexc; return m
    for m in (slot('Armor_Mat', '#eae7e1', .55), slot('Undersuit_Mat', '#1b2830', .75), slot('Emissive_Energy_Mat', '#00f5d4', .4, '#00f5d4')): me.materials.append(m)
    me.polygons.foreach_set('material_index', cls.astype(np.int32)); me.update()
    log('faces per slot', {n: int((cls == i).sum()) for i, n in enumerate(('Armor', 'Undersuit', 'Emissive'))})

# ------------------------------------------------------------------------------------------------ 5. armature + skin weights
col = scn.collection
if not (REGIONS and not SCENE): rig = SRig(SKEL); arm = rig.armature(col)             # regions mode built it earlier (for the part map)
for o in scn.objects: o.select_set(False)
ob.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active = arm
bones_with = lambda: {g.name for g in ob.vertex_groups}
if WMODE in ('auto', 'heat'):
    try: bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    except Exception as e: log('heat weights raised', e)
def weight_report():
    vg = {g.index: g.name for g in ob.vertex_groups}; none = sum(1 for v in me.vertices if not any(g.weight > 1e-3 for g in v.groups))
    return none, len(vg)
none, ngr = weight_report() if ob.vertex_groups else (len(me.vertices), 0)
need = [b for b in rig.order if not b.startswith('scf')]; missing = [b for b in need if b not in bones_with()]
log('heat weights: %d unweighted verts, %d groups, missing %s' % (none, ngr, missing))
if none and WMODE != 'prox' and none <= .05 * len(me.vertices) and len(missing) <= 3:      # a few loose vertices (stray fragments): copy the weights of the nearest weighted vertex, keep the heat weights everywhere else
    Pv = np.array([v.co[:] for v in me.vertices]); has = np.array([any(g.weight > 1e-3 for g in v.groups) for v in me.vertices]); gi = {g.index: g for g in ob.vertex_groups}
    for i in np.where(~has)[0]:
        j = np.where(has)[0][((Pv[has] - Pv[i]) ** 2).sum(1).argmin()]
        for g in me.vertices[j].groups: gi[g.group].add([int(i)], g.weight, 'REPLACE')
    log('filled', none, 'unweighted vertices from their nearest weighted neighbour'); none = 0
if WMODE == 'prox' or (WMODE == 'auto' and (none > 0.05 * len(me.vertices) or len(missing) > 3)):
    log('using proximity weights')
    ob.parent = None
    for m_ in list(ob.modifiers): ob.modifiers.remove(m_)
    ob.vertex_groups.clear(); ob.parent = arm; ob.matrix_parent_inverse = arm.matrix_world.inverted()
    segs = {n: (B(rig.bones[n][1]), B(rig.bones[n][2])) for n in rig.order if not n.startswith('scf')}
    gmap = {n: ob.vertex_groups.new(name=n) for n in rig.order}
    P = np.array([v.co[:] for v in me.vertices]); names = list(segs)
    D = np.empty((len(P), len(names)))
    for j, n in enumerate(names):
        a, b = np.array(segs[n][0][:]), np.array(segs[n][1][:]); ab = b - a; t = np.clip(((P - a) @ ab) / (ab @ ab + 1e-9), 0, 1); D[:, j] = np.linalg.norm(P - (a + ab[None] * t[:, None]), axis=1)
    side = np.where(P[:, 0] >= 0, 1, -1)        # Blender x == three x
    for j, n in enumerate(names):               # a limb bone only influences its own side of the body
        if n[-1] in 'LR' and n not in ('hips',): D[:, j] = np.where(side == (1 if n[-1] == 'L' else -1), D[:, j], 9)
    W = 1.0 / (D + .02) ** 3; idx = np.argsort(-W, axis=1)[:, :4]
    for i in range(len(P)):
        ws = W[i, idx[i]]; ws = ws / ws.sum()
        for k in range(4):
            if ws[k] > .01: gmap[names[idx[i, k]]].add([i], float(ws[k]), 'REPLACE')
    md = ob.modifiers.new('Armature', 'ARMATURE'); md.object = arm
    bpy.context.view_layer.objects.active = ob; bpy.ops.object.mode_set(mode='OBJECT')
def fix_weights():
    """The helmet is one rigid shell and the collar is part of the shoulders: a heat skin splits the helmet between the neck and head bones (the chin would lag a head turn) and hangs the collar on the
    scarf-chain bones (it would flutter loose). Everything above the neck is weighted fully to `head`, blended in over the neck; scarf-chain weights are folded into `neck` and the groups dropped."""
    G = {g.name: g for g in ob.vertex_groups}
    fam = lambda n: ('arm' + n[-1]) if (len(n) == 2 and n[0] in 'ufh' and n[-1] in 'LR') or (len(n) == 3 and n[:2] in ('um', 'fm', 'hm', 'ul', 'fl', 'hl') and n[-1] in 'LR') else ('leg' + n[-1]) if len(n) == 2 and n[0] in 'tka' and n[-1] in 'LR' else ('scy' + n[-1]) if len(n) == 3 and n[:2] in ('sy', 'sz', 'sw') else None
    gf = {g.index: fam(g.name) for g in ob.vertex_groups}
    for v in me.vertices:                                      # a vertex on a limb may not follow the other side's limb, nor an arm follow a leg (heat bleeds across touching hands and thighs)
        fs = [(g.weight, gf[g.group]) for g in v.groups if gf[g.group]]
        if not fs: continue
        mine = max(fs)[1]; bad = [g.group for g in v.groups if gf[g.group] and gf[g.group] != mine]
        for gi in bad: ob.vertex_groups[gi].remove([v.index])
    QN = ARCHETYPE == 'queen'
    if QN:                                                     # Nova Sovereign: the arm hugs the torso and the crystal shoulder wings rise behind the pauldrons; heat weights hand both to the arm / head
        ssm = lambda t: 0.0 if t <= 0 else 1.0 if t >= 1 else t * t * (3 - 2 * t)
        armg = {g.index for g in ob.vertex_groups if len(g.name) == 2 and g.name[0] in 'ufh' and g.name[-1] in 'LR'}
        hd_ = {G[n].index for n in ('head', 'neck') if n in G}; ch_ = G['chest']; nq = 0
        for v in me.vertices:
            x, z = abs(v.co.x), v.co.z; ws = {g.group: g.weight for g in v.groups}
            if not ws: continue
            ka = ssm((x - .105) / .05) if z < 1.26 else 1.0                                   # torso (inner x): the arm bones lose their influence
            if z > 1.26 and x >= .12: ka = 1.0 - ssm((z - 1.26) / .08)                        # crystal wings above the pauldron: rigid on the chest
            kh = 0.0 if (x >= .13 and z < 1.5) else 1.0                                       # head / neck weight only inside the helm's width
            if ka >= .999 and kh >= .999: continue
            new = {gi: w * (ka if gi in armg else kh if gi in hd_ else 1.0) for gi, w in ws.items()}; lost = sum(ws.values()) - sum(new.values())
            if lost <= 1e-6: continue
            new[ch_.index] = new.get(ch_.index, 0.0) + lost; tot = sum(new.values())
            for gi in ws: ob.vertex_groups[gi].remove([v.index])
            for gi, w in new.items():
                if w / tot > 1e-3: ob.vertex_groups[gi].add([v.index], w / tot, 'REPLACE')
            nq += 1
        log('queen: %d vertices re-weighted (torso off the arms, wings on the chest, head limited to the helm width)' % nq)
    if ARCHETYPE in ('empress', 'bishop', 'oracle', 'monarch', 'regent', 'scout'):          # Sporeling Scout (a 1.05 m humanoid, arms hanging: only the torso / head above z .62 is cleaned; the hood is head weight out to x .17) / Eclipse Empress / Entropy Weaver: six arms and a mantle on a robed body. The torso (|x| < .13) loses every arm bone's influence (the arms spring from the pauldrons), the head / neck weight stays inside the helm width
        ssm = lambda t: 0.0 if t <= 0 else 1.0 if t >= 1 else t * t * (3 - 2 * t)
        armg = {g.index for g in ob.vertex_groups if (len(g.name) == 2 and g.name[0] in 'ufh' and g.name[-1] in 'LR') or (len(g.name) == 3 and g.name[:2] in ('um', 'fm', 'hm', 'ul', 'fl', 'hl') and g.name[-1] in 'LR')}
        hd_ = {G[n].index for n in ('head', 'neck') if n in G}; ch_ = G['chest']; nq = 0
        for v in me.vertices:
            x, z = abs(v.co.x), v.co.z; ws = {g.group: g.weight for g in v.groups}
            if not ws: continue
            BSH = ARCHETYPE in ('bishop', 'oracle')                                                   # the bishop: arms in an A-pose (hands end at z .80, x .38), a robe to the floor that no arm bone may own
            ka = ssm((x - (.14 if BSH else .17 if ARCHETYPE in ('monarch', 'regent') else .12)) / .06) if z > .85 else ssm((x - (.30 if BSH else .20)) / .05)                   # torso: the arm bones lose their influence; below the waist the robe keeps none, only the hands hanging out at x > .22 do
            SCT = ARCHETYPE == 'scout'
            if SCT: ka = ssm((x - .105) / .04) if z > .64 else 1.0
            elif z < (.62 if BSH else .74): ka = 0.0                                                          # the lower hands end at z .76: the tattered mantle strands hanging beside the legs are cloth, not hand
            kh = (0.0 if (x >= .105 and z < .80) else 1.0) if SCT else 0.0 if (x >= .13 and z < 1.62) else 1.0
            if ka >= .999 and kh >= .999: continue
            new = {gi: w * (ka if gi in armg else kh if gi in hd_ else 1.0) for gi, w in ws.items()}; lost = sum(ws.values()) - sum(new.values())
            if lost <= 1e-6: continue
            tgt = ch_.index if z > .85 else G['cape%d' % (1 if z > .92 else 2 if z > .72 else 3)].index if all(('cape%d' % i) in G for i in range(4)) else ch_.index      # lost weight: the chest above the waist, the mantle chain below it
            new[tgt] = new.get(tgt, 0.0) + lost; tot = sum(new.values())
            for gi in ws: ob.vertex_groups[gi].remove([v.index])
            for gi, w in new.items():
                if w / tot > 1e-3: ob.vertex_groups[gi].add([v.index], w / tot, 'REPLACE')
            nq += 1
        log('empress / bishop: %d vertices re-weighted (torso off the arms, head limited to the helm width)' % nq)
    if ARCHETYPE == 'oracle' and all(('cape%d' % i) in G for i in range(4)):     # Mycelial Oracle: a levitating figure in a floor-length robe. Below the waist (z .86-.98 blend) every vertex (skirt, sleeve ends, tendrils) is owned by the robe chain alone, by height:
        ssm = lambda t: 0.0 if t <= 0 else 1.0 if t >= 1 else t * t * (3 - 2 * t)      # no leg or arm bone may tear the skirt (the legs never move under it)
        cz = [1.40, 1.16, .93, .70]; cg = [G['cape%d' % i].index for i in range(4)]; nq = 0
        for v in me.vertices:
            z = v.co.z; s_ = ssm((z - .86) / .12)
            if s_ >= .999: continue
            ws = {g.group: g.weight for g in v.groups}
            if not ws: continue
            cw = {}
            if z >= cz[2]: cw[cg[2]] = 1.0
            elif z <= cz[3]: cw[cg[3]] = 1.0
            else: t = (cz[2] - z) / (cz[2] - cz[3]); cw[cg[2]] = 1 - t; cw[cg[3]] = t
            tot = sum(ws.values()) or 1.0; new = {gi: w / tot * s_ for gi, w in ws.items()}
            for gi, w in cw.items(): new[gi] = new.get(gi, 0.0) + w * (1 - s_)
            for gi in ws: ob.vertex_groups[gi].remove([v.index])
            for gi, w in new.items():
                if w > 1e-3: ob.vertex_groups[gi].add([v.index], w, 'REPLACE')
            nq += 1
        log('oracle: %d robe vertices handed to the cape chain' % nq)
    if 'head' in G and 'neck' in G:
        bh = {b['n']: b['head'][1] for b in rig_data['bones']}; z0, z1 = (bh['neck'] - .035, bh['head'] + .01) if ARCHETYPE in ('stalker', 'queen', 'empress', 'bishop', 'oracle', 'monarch', 'regent') else (bh['neck'] - .003, bh['head'] - .018); hi_, ni_ = G['head'].index, G['neck'].index        # blend from just under the neck joint to just under the head joint (strider: 1.215 .. 1.27)
        STK = ARCHETYPE == 'stalker'
        if STK:                                                    # the head is about 0.2 m wide: heat skinning leaks head / neck weight onto the pauldrons and scythe roots, which then ride the head turn
            hn_ = [G['head'], G['neck']]; far = 0
            for v in me.vertices:
                if abs(v.co.x) < .14: continue
                ws = {g.group: g.weight for g in v.groups}; lost = ws.get(hi_, 0) + ws.get(ni_, 0)
                if lost <= 0: continue
                rest_ = sum(w for gi, w in ws.items() if gi not in (hi_, ni_))
                for g in hn_:
                    try: g.remove([v.index])
                    except RuntimeError: pass
                if rest_ <= 1e-4: G['chest'].add([v.index], 1.0, 'REPLACE')
                else:
                    for gi, w in ws.items():
                        if gi not in (hi_, ni_): ob.vertex_groups[gi].add([v.index], w / rest_, 'REPLACE')
                far += 1
            log('head / neck weight removed from %d vertices beyond |x| .14' % far)
        for v in me.vertices:
            z = v.co.z
            tf = 0.0
            if STK and z > 1.02:                                   # the panther muzzle hangs 30 cm in front of the head joint and its underside is below the joint's height: weight it by how far FORWARD it is as well
                f_ = min(1.0, max(0.0, (-v.co.y - .22) / .07)); tf = f_ * f_ * (3 - 2 * f_) * min(1.0, max(0.0, (.15 - abs(v.co.x)) / .04))          # ... but only within the face's width: the pauldrons are just as far forward
            if z <= z0 and tf <= 0: continue
            if QN and abs(v.co.x) >= .13 and z < 1.5: continue                      # wings / pauldrons beside the helm keep their own weights
            if z >= z1 or tf >= 1:
                if STK and tf < 1 and sum(g.weight for g in v.groups if g.group in (hi_, ni_)) < .5: continue          # the pauldrons and dorsal scythes rise above the head joint: they keep their own skin weights
                for g in list(v.groups):
                    if g.group != hi_: ob.vertex_groups[g.group].remove([v.index])
                G['head'].add([v.index], 1.0, 'REPLACE'); continue
            tz = 0.0 if z <= z0 else (z - z0) / (z1 - z0); tz = tz * tz * (3 - 2 * tz)
            if tf > 0:                                             # front of the muzzle: blend whatever the heat skin gave toward the head alone
                old = {g.group: g.weight for g in v.groups}; t = max(tz, tf)
                for gi, w in old.items():
                    if gi != hi_: ob.vertex_groups[gi].add([v.index], w * (1 - t), 'REPLACE')
                G['head'].add([v.index], t + (1 - t) * old.get(hi_, 0.0), 'REPLACE'); continue
            wh = sum(g.weight for g in v.groups if g.group == hi_); wn = sum(g.weight for g in v.groups if g.group == ni_); T = wh + wn
            if T <= 0: continue
            G['head'].add([v.index], T * tz, 'REPLACE'); G['neck'].add([v.index], T * (1 - tz), 'REPLACE')
    if 'neck' in G:
        sc_ = [g for g in ob.vertex_groups if g.name.startswith('scf')]
        for v in me.vertices:
            ws = sum(g.weight for g in v.groups if ob.vertex_groups[g.group].name.startswith('scf'))
            if ws > 0:
                wn = sum(g.weight for g in v.groups if g.group == G['neck'].index)
                for g in sc_: 
                    try: g.remove([v.index])
                    except RuntimeError: pass
                G['neck'].add([v.index], wn + ws, 'REPLACE')
        for g in sc_: ob.vertex_groups.remove(g)
if ob.vertex_groups: fix_weights()
log('skin ok; groups', len(ob.vertex_groups))

# ------------------------------------------------------------------------------------------------ 5b. mask texture (--bake): crisp panel lines / suit / glow edges instead of per-face zone borders
if BAKE and REGIONS and not SCENE:
    import cx_bake
    tex_path = os.path.splitext(os.path.abspath(OUT))[0] + '_mask.png'
    cx_bake.bake(ob, me, VIEWS, tex_path, size=TEXS, log=log, archetype=ARCHETYPE)
    mi = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mi); mi[(mi == 1) | (mi == 2)] = 0      # suit / glow faces become armour: the texture draws them (anti-aliased)
    me.polygons.foreach_set('material_index', mi); me.update()
    im_ = bpy.data.images.load(tex_path); im_.colorspace_settings.name = 'Non-Color'; im_.pack(); im_.name = 'cx_mask'
    m_ = next(m for m in me.materials if m and m.name.startswith('Armor_Mat'))      # the Armor_Mat slot carries the mask on Base Color so the exporter writes the image once; the game reads it as data (R suit, G glow, B groove), not as a colour
    nt = m_.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); t = nt.nodes.new('ShaderNodeTexImage'); t.image = im_; t.interpolation = 'Linear'; nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    log('mask texture', tex_path, 'packed into Armor_Mat')

# ------------------------------------------------------------------------------------------------ 6. posed stress test (never exported) + idle clip + export
def pose_test(tag, k=1.0):                                        # k scales every angle: 1 = the stress pose, .5 = about the largest pose the game's tables use
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='POSE')
    sets = {'uL': [('z', -.9)], 'fL': [('x', -1.0)], 'uR': [('x', -.8)], 'tL': [('x', -.9)], 'kL': [('x', 1.2)], 'tR': [('z', .4)], 'chest': [('y', .4)], 'head': [('y', .5)]}
    if ARCHETYPE == 'stalker': sets.update({'neck': [('x', .25), ('y', .25)], 'head': [('y', .5), ('x', .3)]})
    if ARCHETYPE == 'stalker': sets.update({'syL': [('x', .7)], 'szL': [('x', .8)], 'swL': [('x', 1.0)], 'syR': [('z', .5)], 'tail1': [('z', .6)], 'tail3': [('z', .6)], 'tail5': [('z', .6)]})
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = (1, 0, 0, 0)
        if pb.name in sets:
            R = Matrix.Identity(3)
            for ax, ang in sets[pb.name]: R = rot3(ax, ang * k) @ R
            rest = pb.bone.matrix_local.to_3x3(); pb.rotation_quaternion = (rest.inverted() @ R @ rest).to_quaternion()
    bpy.context.view_layer.update()
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); m_ = ev.to_mesh(); P1 = np.array([v.co[:] for v in m_.vertices]); ev.to_mesh_clear(); P0 = np.array([v.co[:] for v in me.vertices])
    E_ = np.array([e.vertices[:] for e in me.edges]); l0 = np.linalg.norm(P0[E_[:, 0]] - P0[E_[:, 1]], axis=1); r_ = np.where(l0 > .002, np.linalg.norm(P1[E_[:, 0]] - P1[E_[:, 1]], axis=1) / np.maximum(l0, 1e-5), 1.0)
    wi = int(r_.argmax()); log('stress pose edge stretch: max x%.2f, p99.9 x%.2f, edges over x1.5: %d of %d, worst at z=%.2f x=%.2f' % (r_.max(), np.percentile(r_, 99.9), int((r_ > 1.5).sum()), len(r_), P0[E_[wi, 0], 2], P0[E_[wi, 0], 0]))
    if ARCHETYPE in ('oracle', 'bishop') and tag == 'posed':    # which bone pairs own the worst edges (a skin-weight seam shows up as a pair of different dominant bones)
        dom = np.empty(len(me.vertices), object)
        for v in me.vertices: dom[v.index] = ob.vertex_groups[max(v.groups, key=lambda g: g.weight).group].name if v.groups else ''
        top = np.argsort(-r_)[:600]; pairs = {}
        for i in top: pairs.setdefault(tuple(sorted((dom[E_[i, 0]], dom[E_[i, 1]]))), []).append(r_[i])
        log('worst edges by dominant bone pair:', ['%s/%s n%d max x%.1f' % (a_, b_, len(v_), max(v_)) for (a_, b_), v_ in sorted(pairs.items(), key=lambda kv: -len(kv[1]))[:8]])
    if ARCHETYPE == 'stalker':                                   # stretch by region: the head / neck, and the scythes
        dom = np.empty(len(me.vertices), object)
        for v in me.vertices: dom[v.index] = ob.vertex_groups[max(v.groups, key=lambda g: g.weight).group].name if v.groups else ''
        if tag == 'posed':                                       # which bones own the worst edges overall (a skin-weight seam shows up as a pair of different dominant bones)
            top = np.argsort(-r_)[:400]; pairs = {}
            for i in top:
                k_ = tuple(sorted((dom[E_[i, 0]], dom[E_[i, 1]]))); pairs.setdefault(k_, []).append(r_[i])
            seen_ = set()
            for i in top:
                k_ = tuple(sorted((dom[E_[i, 0]], dom[E_[i, 1]])))
                if k_ in seen_ or len(seen_) >= 4: continue
                seen_.add(k_); log('   %s/%s edge x%.1f len %.3f: %s(%s) -> %s(%s)' % (k_[0], k_[1], r_[i], l0[i], np.round(P0[E_[i, 0]], 3), dom[E_[i, 0]], np.round(P0[E_[i, 1]], 3), dom[E_[i, 1]]))
            log('worst edges by dominant bone pair:', ['%s/%s n%d max x%.1f' % (a_, b_, len(v_), max(v_)) for (a_, b_), v_ in sorted(pairs.items(), key=lambda kv: -max(kv[1]))[:8]])
        for nm, sel in (('head/neck', np.isin(dom, ['head', 'neck'])), ('scythes', np.array([d[:2] in ('sy', 'sz', 'sw') and len(d) == 3 for d in dom]))):
            ee = sel[E_[:, 0]] & sel[E_[:, 1]]; log('stretch %-9s edges %5d  max x%.2f  p99 x%.2f  over x1.5: %d' % (nm, ee.sum(), r_[ee].max() if ee.any() else 0, np.percentile(r_[ee], 99) if ee.any() else 0, int((r_[ee] > 1.5).sum())))
            if ee.any():
                ii = np.where(ee)[0][np.argsort(-r_[ee])[:4]]; log('   worst:', ['x%.1f@(%.2f,%.2f,%.2f)' % (r_[i], *P0[E_[i, 0]]) for i in ii])
        preview(os.path.join(PREV, tag + '_head.png'), target=(0, 1.2, 0), az=35, el=8, dist=1.6, res=(520, 520), samples=16)
        preview(os.path.join(PREV, tag + '_back.png'), target=(0, 1.1, 0), az=150, el=10, dist=2.6, res=(520, 520), samples=16)
    preview(os.path.join(PREV, tag + '.png'), az=35, el=8, dist=4.4, res=(520, 760), samples=16)
    for pb in arm.pose.bones: pb.rotation_quaternion = (1, 0, 0, 0)
    bpy.ops.object.mode_set(mode='OBJECT')
if PREV:
    os.makedirs(PREV, exist_ok=True)
    for i, (az, el) in enumerate(((0, 6), (90, 6), (180, 6))): preview(os.path.join(PREV, 'rest_%d.png' % i), az=az, el=el, samples=16)
    pose_test('posed')
    if ARCHETYPE == 'stalker': pose_test('posed_half', .5)


def idle(bn, t):
    w = 2 * PI * t; k = bn[-1] if bn[-1] in 'LR' else ''
    if bn == 'hips': return [('y', .02 * math.sin(w)), ('z', .012 * math.sin(w))]
    if bn == 'spine': return [('x', .020 * math.sin(w + .4)), ('y', -.016 * math.sin(w))]
    if bn == 'chest': return [('x', -.026 * math.sin(w + .9)), ('z', -.008 * math.sin(w))]
    if bn == 'neck': return [('x', .012 * math.sin(w + 1.5))]
    if bn == 'head': return [('y', .07 * math.sin(w * .5 + .4)), ('x', .02 * math.sin(w + 1.8))]
    if bn[:1] == 'u' and len(bn) == 2: s_ = 1 if k == 'L' else -1; return [('x', .05 * math.sin(w + 1.0 + (0 if s_ > 0 else PI * .6))), ('z', s_ * (.05 + .018 * math.sin(w + .4)))]
    if bn[:1] == 'f' and len(bn) == 2: return [('x', -.10 - .035 * math.sin(w + 1.6))]
    if bn[:1] == 'h' and len(bn) == 2: return [('x', .04 * math.sin(w + 2.2))]
    if bn[:3] == 'scf': i = int(bn[-1]); return [('x', .14 * math.sin(w * 2 - i * .9) * (.5 + i * .35)), ('y', (.12 if bn[3] == 'L' else -.12) * math.sin(w * 2 - i * .9 + .8) * (.4 + i * .3))]
    return None
me.validate(verbose=True); me.update()
key_clip(arm, 'idle', 72, 30, idle)
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
for o in scn.objects: o.select_set(False)
if CTR_Y: ob['cx_origin'] = 1                              # the body is centred on the skeleton already: the game must not re-centre this model on its bounding box (a tail would pull it off the rig)
log('exported', OUT, export(OUT, arm, [ob]), 'KB', '| tris', sum(len(p.vertices) - 2 for p in me.polygons))
