"""Render front / left / back orthographic Workbench views of the live scene to OUT_DIR (for comparing against tools/blender/refs/).
    OUT_DIR = 'C:/.../views'; exec(open('.../render_views.py').read())
"""
import bpy, math, os
from mathutils import Vector
OUT_DIR = globals().get('OUT_DIR', os.path.join(os.environ.get('TEMP', '.'), 'ps_views'))
os.makedirs(OUT_DIR, exist_ok=True)
scn = bpy.context.scene
old = (scn.camera, scn.render.engine, scn.render.resolution_x, scn.render.resolution_y, scn.render.filepath)
cam = bpy.data.objects.new('_rv_cam', bpy.data.cameras.new('_rv_cam')); scn.collection.objects.link(cam)
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 1.55; scn.camera = cam
scn.render.engine = 'BLENDER_WORKBENCH'
scn.render.resolution_x, scn.render.resolution_y = 450, 800
sh = scn.display.shading; sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True
scn.render.film_transparent = False
w = scn.world or bpy.data.worlds.new('W'); scn.world = w; w.color = (0.12, 0.15, 0.18)
for name, loc, rot in (('front', (0, -6, 0.7), (90, 0, 0)), ('left', (6, 0, 0.7), (90, 0, 90)), ('back', (0, 6, 0.7), (90, 0, 180))):
    cam.location = loc; cam.rotation_euler = [math.radians(a) for a in rot]
    scn.render.filepath = os.path.join(OUT_DIR, name + '.png')
    bpy.ops.render.render(write_still=True)
bpy.data.objects.remove(cam, do_unlink=True)
scn.camera, scn.render.engine, scn.render.resolution_x, scn.render.resolution_y, scn.render.filepath = old
print('rendered to', OUT_DIR)
