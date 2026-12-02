"""Void Gambit - Western Sunset toon prep, run just before every character GLB export (called from the six wg_*.py builders).

  1. fix_normals    - every CLOSED island is re-oriented outward (open cloth / hair sheets keep the winding the builder gave them)
  2. ink_hull       - an inverted-hull outline object 'ink' (Solidify, flip normals, ~5 mm, dark ink material with backface culling), skinned to the same rig, so it exports to .glb
                      and follows every pose / wind bone for free. Built only from CLOSED islands of the silhouette materials, decimated, so the cost stays small:
                      a single-sided sheet (coat panel, hair ribbon) inflated and flipped goes black when seen from behind, so sheets are left to the cel shading + rim.
  3. smooth_by_angle- Smooth by Angle (40 deg): curves read round, hard edges (lapels, belts, bevels) stay crisp
  4. face_normals   - Data Transfer (custom normals, face-corner nearest) from an ellipsoid proxy onto the head's skin / eye faces, so the sunset sweeps across the face in one clean
                      gradient (no nose / cheek / socket shadow breakup) - the classic anime face-normal trick; applied (baked) so it travels in the .glb as normals
"""
import bpy, bmesh, math
from mathutils import Vector

INK_HEX = '#15100f'
FACE_MATS = {'skin', 'eye_white', 'iris', 'pupil', 'catch', 'lash', 'brow', 'mouth'}
TINY_MATS = {'eye_white', 'iris', 'pupil', 'catch', 'lash', 'brow', 'mouth', 'cigar', 'ember', 'pin', 'bt_btn', 'glow', 'spur', 'gold', 'steel', 'brass', 'wood', 'wood_d'}


def _sel(ob):
    for o in bpy.data.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob


def _islands(bm):
    seen = set(); out = []
    for f in bm.faces:
        if f.index in seen: continue
        st = [f]; seen.add(f.index); fs = []
        while st:
            c = st.pop(); fs.append(c)
            for e in c.edges:
                for g in e.link_faces:
                    if g.index not in seen: seen.add(g.index); st.append(g)
        out.append((all(len(e.link_faces) == 2 for fc in fs for e in fc.edges), fs))
    return out


def fix_normals(ob):
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table(); n = 0
    for closed, fs in _islands(bm):
        if closed: bmesh.ops.recalc_face_normals(bm, faces=fs); n += 1
    bm.to_mesh(ob.data); bm.free(); ob.data.update(); return n


def ink_material():
    import wg_common as C
    mt = C.mat('ink', INK_HEX, r=1.0, m=0.0); mt.use_backface_culling = True; return mt


def ink_hull(ob, rig, thick=.0055, ratio=.32, name='ink'):
    old = bpy.data.objects.get(name)
    if old: bpy.data.objects.remove(old, do_unlink=True)
    mt = ink_material()
    hull = ob.copy(); hull.data = ob.data.copy(); hull.name = name; hull.data.name = name
    for c in ob.users_collection: c.objects.link(hull)
    for m in list(hull.modifiers): hull.modifiers.remove(m)
    me = hull.data; mats = [m.name if m else '' for m in me.materials]
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    kill = []
    for closed, fs in _islands(bm):
        if (not closed) or mats[fs[0].material_index] in TINY_MATS: kill += fs
    bmesh.ops.delete(bm, geom=kill, context='FACES'); bm.to_mesh(me); bm.free()
    me.materials.clear(); me.materials.append(mt); me.materials.append(mt)
    for p in me.polygons: p.material_index = 0; p.use_smooth = True
    _sel(hull)
    md = hull.modifiers.new('hull_dec', 'DECIMATE'); md.ratio = ratio; md.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=md.name)
    md = hull.modifiers.new('hull_solid', 'SOLIDIFY'); md.thickness = thick; md.offset = 1.0; md.use_flip_normals = True; md.use_rim = False; md.use_even_offset = False; md.use_thickness_angle_clamp = True; md.thickness_clamp = 1.0; md.material_offset = 1   # (even-offset mitres sharp corners into long spikes)
    bpy.ops.object.modifier_apply(modifier=md.name)
    bm = bmesh.new(); bm.from_mesh(hull.data); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == 0], context='FACES')   # the original surface goes; only the inflated, inside-out shell stays
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges[:]); bm.to_mesh(hull.data); bm.free(); hull.data.validate(verbose=False); hull.data.update()
    hull.data.materials.clear(); hull.data.materials.append(mt)
    for p in hull.data.polygons: p.material_index = 0
    # decimate / solidify leave some hull verts with missing or blended weights (they shoot out as black spikes in a pose), so re-skin the shell from the nearest body vertex
    hull.vertex_groups.clear()
    for g in ob.vertex_groups: hull.vertex_groups.new(name=g.name)   # the transfer writes into existing, same-named groups
    _sel(hull)
    dt = hull.modifiers.new('hull_skin', 'DATA_TRANSFER'); dt.object = ob; dt.use_vert_data = True; dt.data_types_verts = {'VGROUP_WEIGHTS'}; dt.vert_mapping = 'NEAREST'
    dt.layers_vgroup_select_src = 'ALL'; dt.layers_vgroup_select_dst = 'NAME'
    bpy.ops.object.modifier_apply(modifier=dt.name)
    am = hull.modifiers.new('Armature', 'ARMATURE'); am.object = rig
    hull.parent = ob.parent; hull.matrix_parent_inverse = ob.matrix_parent_inverse.copy()
    hull['ink'] = 1; return sum(len(p.vertices) - 2 for p in hull.data.polygons)


def smooth_by_angle(ob, deg=40.0):
    _sel(ob)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(deg))


def face_normals(ob, bone='head', mix=1.0):
    if ob.data.users > 1: ob.data.use_fake_user = False
    if ob.data.users > 1: ob.data = ob.data.copy()   # modifiers can't be applied to shared mesh data
    me = ob.data; mats = [m.name if m else '' for m in me.materials]; vg = ob.vertex_groups.get(bone)
    if vg is None: return 0
    wv = {}
    for v in me.vertices:
        for g in v.groups:
            if g.group == vg.index: wv[v.index] = g.weight
    sel = set()
    for p in me.polygons:
        if mats[p.material_index] in FACE_MATS and all(wv.get(i, 0) >= .6 for i in p.vertices): sel.update(p.vertices)
    skin = [me.vertices[i].co for p in me.polygons if mats[p.material_index] == 'skin' and all(i in sel for i in p.vertices) for i in p.vertices]
    if not skin: return 0
    lo = Vector((min(c.x for c in skin), min(c.y for c in skin), min(c.z for c in skin))); hi = Vector((max(c.x for c in skin), max(c.y for c in skin), max(c.z for c in skin)))
    pb = bmesh.new(); bmesh.ops.create_uvsphere(pb, u_segments=24, v_segments=16, radius=.5)
    pm = bpy.data.meshes.new('face_proxy'); pb.to_mesh(pm); pb.free()
    for p in pm.polygons: p.use_smooth = True
    prox = bpy.data.objects.new('face_proxy', pm); bpy.context.scene.collection.objects.link(prox)
    prox.location = ob.matrix_world @ ((lo + hi) / 2); prox.scale = (hi - lo) * 1.02
    fg = ob.vertex_groups.new(name='face_nrm'); fg.add(sorted(sel), 1.0, 'REPLACE')
    _sel(ob)
    md = ob.modifiers.new('FaceNormals', 'DATA_TRANSFER'); md.object = prox; md.use_loop_data = True; md.data_types_loops = {'CUSTOM_NORMAL'}; md.loop_mapping = 'POLYINTERP_NEAREST'
    md.vertex_group = 'face_nrm'; md.mix_mode = 'REPLACE'; md.mix_factor = mix
    bpy.ops.object.modifier_move_to_index(modifier=md.name, index=0)
    bpy.ops.object.modifier_apply(modifier=md.name)
    g2 = ob.vertex_groups.get('face_nrm')
    if g2: ob.vertex_groups.remove(g2)
    bpy.data.objects.remove(prox, do_unlink=True); bpy.data.meshes.remove(pm)
    return len(sel)


def prepare(rig, body='body', hull=True, thick=.0055):
    """Run once on the finished character (after build, before export). Returns the numbers for the report."""
    ob = bpy.data.objects[body]; info = {'closed_fixed': fix_normals(ob)}
    if hull: info['ink_tris'] = ink_hull(ob, rig, thick=thick)
    smooth_by_angle(ob, 40.0); info['face_verts'] = face_normals(ob)
    return info
