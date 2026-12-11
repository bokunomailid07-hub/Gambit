"""Stress poses for the White Queen werewolf (exec inside Blender after importing play/assets/l5/white_queen_werewolf_<tier>.glb): pose the armature with world-axis rotations, measure how far every
rest edge of the body stretches (posed length / rest length) and optionally render each pose. Usage:  exec(open('tools/blender/ww_pose_test.py').read()); ww_stress(shots=True)"""
import bpy, numpy as np, math
from mathutils import Matrix, Vector

def _find():
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); body = next(o for o in bpy.data.objects if o.type == 'MESH' and len(o.data.polygons) > 3000); return arm, body

def _rot(arm, bone, axis, deg):
    pb = arm.pose.bones[bone]; pb.rotation_mode = 'QUATERNION'; rest = pb.bone.matrix_local.to_3x3(); R = Matrix.Rotation(math.radians(deg), 3, axis)
    pb.rotation_quaternion = (rest.inverted() @ R @ rest).to_quaternion() @ pb.rotation_quaternion

def _move(arm, bone, v):
    pb = arm.pose.bones[bone]; pb.location = pb.bone.matrix_local.to_3x3().inverted() @ Vector(v)

def _reset(arm):
    for pb in arm.pose.bones: pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)

FING = ['fg%s%d_%s' % (s, i, k) for s in 'LR' for i in range(4) for k in 'abc'] + ['thumb%s_%s' % (s, k) for s in 'LR' for k in 'ab']
POSES = {
    'arms_up': lambda a: [_rot(a, b, 'X', -150) for b in ('uAL', 'uAR')],
    'grab': lambda a: [_rot(a, b, 'X', -85) for b in ('uAL', 'uAR')] + [_rot(a, b, 'X', -35) for b in ('fAL', 'fAR')] + [_rot(a, b, 'X', -55) for b in FING],
    'jaw_open': lambda a: [_rot(a, 'jaw', 'X', 32), _rot(a, 'head', 'X', -8)],
    'lean25': lambda a: [_rot(a, 'hips', 'X', 8), _rot(a, 'spine', 'X', 8), _rot(a, 'chest', 'X', 9), _rot(a, 'neck', 'X', -10)],
    'crouch': lambda a: [_move(a, 'hips', (0, -.12, -.30)), _rot(a, 'hips', 'X', 18)] + [_rot(a, b, 'X', -60) for b in ('thL', 'thR')] + [_rot(a, b, 'X', 85) for b in ('shL', 'shR')] + [_rot(a, b, 'X', -35) for b in ('hockL', 'hockR')] + [_rot(a, b, 'X', 25) for b in ('ftL', 'ftR')],
    'tail_whip': lambda a: [_rot(a, b, 'Z', 25) for b in ('tail_a', 'tail_b', 'tail_c', 'tail_d')],
}

def ww_stress(shots=False, tag='ww'):
    arm, body = _find(); me = body.data; n = len(me.vertices); E = np.array([(e.vertices[0], e.vertices[1]) for e in me.edges]); rest = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', rest); rest = rest.reshape(-1, 3)
    L0 = np.linalg.norm(rest[E[:, 0]] - rest[E[:, 1]], axis=1); keep = L0 > 1e-5; out = {}
    for name, fn in POSES.items():
        _reset(arm); fn(arm); bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); ev = body.evaluated_get(dg); m2 = ev.to_mesh(); p = np.empty(len(m2.vertices) * 3, np.float32); m2.vertices.foreach_get('co', p); ev.to_mesh_clear(); p = p.reshape(-1, 3)
        r = np.linalg.norm(p[E[:, 0]] - p[E[:, 1]], axis=1)[keep] / L0[keep]; out[name] = (float(r.max()), float(np.percentile(r, 99.9)), int((r > 3).sum()), int((r > 2).sum()))
    _reset(arm); bpy.context.view_layer.update(); return out
