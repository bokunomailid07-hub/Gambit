import bpy, bmesh, sys
from mathutils import Vector
src, out = sys.argv[-2], sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
ob=[o for o in bpy.data.objects if o.type=='MESH'][0]; me=ob.data
S,LO,CX,CY=.9657285031620373,-0.9980825781822205,-0.002665966749191284,0.017722874879837036
bm=bmesh.new(); bm.from_mesh(me); bm.transform(ob.matrix_world)
def N(v): return ((v.x-CX)*S,(v.y-CY)*S,(v.z-LO)*S)
BOXES=[((.24,.50),(-9,-.08),(1.0,1.42))]    # raised forearms / fists (both sides, |x|), the staff ghost at the character's left hip
kill=[]
for f in bm.faces:
    x,y,z=N(f.calc_center_median()); ax=abs(x)
    for (x0,x1),(y0,y1),(z0,z1) in BOXES:
        if x0<=ax<=x1 and y0<=y<=y1 and z0<=z<=z1:
            if (x0,x1)==(.20,.31) and x<0: continue          # the second box is the +x side only
            kill.append(f); break
print('KILL',len(kill),'of',len(bm.faces))
bmesh.ops.delete(bm,geom=kill,context='FACES')
bm.to_mesh(me); bm.free()
ob.matrix_world.identity(); ob.parent=None
bpy.context.view_layer.objects.active=ob; ob.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.mesh.fill_holes(sides=64); bpy.ops.object.mode_set(mode='OBJECT')
print('TRIS',len(me.polygons))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB')
