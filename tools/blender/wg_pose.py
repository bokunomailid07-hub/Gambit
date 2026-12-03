"""Void Gambit - pose a Western-set rig in Blender for previews, using the SAME maths as the game's driver (play/js/western_rigs.js):
two-bone IK with shortest-arc limb rotations, a yawed / pitched spine chain, weapon hands oriented by a look-rotation, cloth chains swung about their hinges.
The exported .glb keeps its neutral bind pose (the game poses it live); this only sets pose bones for the viewport / renders."""
import bpy, math
from mathutils import Vector, Matrix
from wg_common import B, V

C3 = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0))); C3i = C3.transposed(); DOWN = Vector((0, -1, 0))
Rx = lambda a: Matrix.Rotation(a, 3, 'X'); Ry = lambda a: Matrix.Rotation(a, 3, 'Y'); Rz = lambda a: Matrix.Rotation(a, 3, 'Z')


def arc(a, b): return a.rotation_difference(b).to_matrix()


def look(d, roll=0.0):
    d = Vector(d).normalized(); up = Vector((0, 1, 0)) if abs(d.y) < .97 else Vector((0, 0, 1)); x = up.cross(d).normalized(); y = d.cross(x)
    return Matrix((x, y, d)).transposed() @ Rz(roll)


def ik2(s, tgt, pole, L1, L2):
    d = tgt - s; r = d.length; rm = (L1 + L2) * .997
    if r > rm: d = d * (rm / r); r = rm
    if r < 1e-4: d = Vector((0, -1e-4, 0)); r = 1e-4
    dn = d.normalized(); a = (L1 * L1 - L2 * L2 + r * r) / (2 * r); h = math.sqrt(max(0.0, L1 * L1 - a * a))
    pole = Vector(pole); pp = pole - dn * pole.dot(dn)
    if pp.length < 1e-6: pp = Vector((0, 0, 1))
    pp.normalize(); return s + dn * a + pp * h, s + d


def solve(R, P):
    H0 = {nm: R.bones[nm][1] for nm in R.order}; W = {}; X = {}
    def at(nm, par): return X[par] + W[par] @ (H0[nm] - H0[par])
    W['hips'] = Ry(P.get('hips_yaw', 0)) @ Rx(P.get('hips_pitch', 0)); X['hips'] = Vector(P['hips_pos'])
    W['spine'] = W['hips'] @ Ry(P.get('spine_yaw', 0)) @ Rx(P.get('spine_pitch', 0)); X['spine'] = at('spine', 'hips')
    W['chest'] = W['spine'] @ Ry(P.get('chest_yaw', 0)) @ Rx(P.get('chest_pitch', 0)); X['chest'] = at('chest', 'spine')
    W['neck'] = W['chest']; X['neck'] = at('neck', 'chest')
    W['head'] = W['neck'] @ Ry(P.get('head_yaw', 0)) @ Rx(P.get('head_pitch', 0)) @ Rz(P.get('head_roll', 0)); X['head'] = at('head', 'neck')
    for S, (tgt, pole, fyaw) in P['feet'].items():
        th, sh, fo = 'thigh_' + S, 'shin_' + S, 'foot_' + S; X[th] = at(th, 'hips'); el, end = ik2(X[th], Vector(tgt), pole, R.L1, R.L2)
        W[th] = W['hips'] @ arc(DOWN, (W['hips'].transposed() @ (el - X[th])).normalized()); X[sh] = el
        W[sh] = W[th] @ arc(DOWN, (W[th].transposed() @ (end - el)).normalized()); X[fo] = end; W[fo] = Ry(fyaw)
    for S, (tgt, pole, hand) in P['hands'].items():
        ua, fa, hd = 'upper_arm_' + S, 'forearm_' + S, 'hand_' + S; X[ua] = at(ua, 'chest')
        t = X[ua] + Vector(tgt[1]) if tgt[0] == 'sh' else X['chest'] + W['chest'] @ Vector(tgt[1])
        el, end = ik2(X[ua], t, pole, R.AL1, R.AL2)
        W[ua] = W['chest'] @ arc(DOWN, (W['chest'].transposed() @ (el - X[ua])).normalized()); X[fa] = el
        W[fa] = W[ua] @ arc(DOWN, (W[ua].transposed() @ (end - el)).normalized()); X[hd] = end
        W[hd] = W[fa] if hand is None else (look(hand[1], hand[2]) if hand[0] == 'world' else W['chest'] @ look(hand[1], hand[2]))
    cl = P.get('cloth', {})
    for nm in R.order:
        if nm in W: continue
        par = R.bones[nm][0]; X[nm] = at(nm, par); sw = cl.get(nm.split('_')[0], (0, 0)); W[nm] = W[par] @ Rx(sw[0]) @ Rz(sw[1])
    return W, X


def apply(rig, R, W, X):
    for nm in R.order:
        pb = rig.pose.bones[nm]; rest = rig.data.bones[nm].matrix_local.to_3x3(); M = (C3 @ W[nm] @ C3i @ rest).to_4x4(); M.translation = B(X[nm]); pb.matrix = M
        bpy.context.view_layer.update()


def reset(rig):
    for pb in rig.pose.bones: pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()


def attach(obj, rig, bone, world_pos):
    """Parent a weapon to a hand bone (rest pose) so its grip sits in the closed fist; it then follows every pose."""
    reset(rig); obj.parent = rig; obj.parent_type = 'BONE'; obj.parent_bone = bone; bpy.context.view_layer.update()
    pb = rig.pose.bones[bone]; Mb = rig.matrix_world @ pb.matrix @ Matrix.Translation((0, pb.bone.length, 0))
    obj.matrix_parent_inverse = Mb.inverted(); obj.matrix_basis = Matrix.Translation(B(world_pos)); bpy.context.view_layer.update()


def lunge_white_king(R):
    """En-garde fencer lunge: low wide stance (lead foot forward), torso turned ~30 degrees, rapier arm extended at the opponent, off hand raised behind."""
    u = R.u
    return dict(hips_pos=V(0, R.Hh - u(.074), -u(.02)), hips_yaw=.3, spine_yaw=.12, spine_pitch=.3, chest_yaw=.1, chest_pitch=.04, head_yaw=-.45, head_pitch=-.17, head_roll=.04,
                feet={'R': (V(-u(.08), R.ank, u(.2)), V(-.2, 0, 1), .1), 'L': (V(u(.16), R.ank, -u(.18)), V(.85, 0, .5), 1.15)},
                hands={'R': (('sh', V(u(.02), -u(.05), u(.29))), V(-.5, -.7, -.2), ('world', V(.02, .16, 1), 0)), 'L': (('sh', V(u(.12), -u(.04), -u(.17))), V(.5, -.7, -.3), None)},
                cloth={'cape': (.17, .04), 'tail': (.12, 0), 'skirt': (.07, 0), 'fall': (.05, 0), 'hair': (.12, 0)})


def akimbo_black_king(R):
    """Twin-revolver showdown: wide planted stance, right gun extended at the target, left gun drawn across low, chest turned to the gun side, head counter-turned, hat brim low."""
    u = R.u
    return dict(hips_pos=V(0, R.Hh - u(.074), -u(.01)), hips_yaw=-.26, spine_yaw=-.1, spine_pitch=.26, chest_yaw=-.12, chest_pitch=.04, head_yaw=.42, head_pitch=-.12, head_roll=-.05,
                feet={'R': (V(-u(.2), R.ank, u(.13)), V(-.8, 0, .6), -.5), 'L': (V(u(.15), R.ank, -u(.16)), V(.5, 0, .8), .35)},
                hands={'R': (('sh', V(-u(.03), -u(.03), u(.3))), V(-.6, -.6, -.2), ('world', V(-.08, .05, 1), 0)), 'L': (('sh', V(-u(.1), -u(.13), u(.2))), V(.6, -.7, .1), ('world', V(-.35, -.05, 1), .25))},
                cloth={'cape': (.1, 0), 'tail': (.16, 0), 'skirt': (.1, 0), 'fall': (.06, 0), 'hair': (.08, 0), 'bandana': (.25, .1)})


def relaxed(R, weapon_dir=(0, -.92, .38), cloth=None):
    """Calm standing pose for the showcase sheets: arms hang, the weapon hand rests on the thigh with the blade angled down along the leg (never thrust forward)."""
    u = R.u; L = R.AL1 + R.AL2
    return dict(hips_pos=V(0, R.Hh, 0),
                feet={'R': (V(-R.hw, R.ank, 0), V(0, 0, 1), 0), 'L': (V(R.hw, R.ank, 0), V(0, 0, 1), 0)},
                hands={'R': (('sh', V(-u(.012), -L * .955, u(.05))), V(-.3, -.2, -1), ('world', V(*weapon_dir), 0)), 'L': (('sh', V(u(.012), -L * .96, u(.01))), V(.3, -.2, -1), None)},
                cloth=cloth or {'cape': (.05, 0), 'tail': (.05, 0), 'hair': (.06, 0)})


def pose_relaxed(rig, R, **kw):
    P = relaxed(R, **kw); W, X = solve(R, P); apply(rig, R, W, X)
