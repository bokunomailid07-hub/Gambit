# usage: slab_cut.py IN OUT [THICK=.035] [DRY=0]   remove large flat thin plates (ground / frame slabs left by the turnaround sheet) from a Hunyuan sculpt
import bpy, bmesh, sys, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
argv=[a for a in sys.argv[sys.argv.index('--')+1:]] if '--' in sys.argv else sys.argv[-4:]
src,dst=argv[0],argv[1]; THICK=float(argv[2]) if len(argv)>2 else .035; DRY=int(argv[3]) if len(argv)>3 else 0; MINF=int(argv[4]) if len(argv)>4 else 400
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
ob=[o for o in bpy.data.objects if o.type=='MESH'][0]
bm=bmesh.new(); bm.from_mesh(ob.data); bm.transform(ob.matrix_world); bm.faces.ensure_lookup_table(); bm.normal_update()
bvh=BVHTree.FromBMesh(bm)
n=len(bm.faces); thin=np.zeros(n,bool); dist=np.full(n,9.0)
for f in bm.faces:
    c=f.calc_center_median(); nm=f.normal
    h=bvh.ray_cast(c-nm*1e-4,-nm,.2)
    if h[0] is not None: dist[f.index]=h[3]
    else: dist[f.index]=9.0
thin=dist<THICK
print('thin faces',int(thin.sum()),'of',n)
seen=np.zeros(n,bool); comps=[]
for i in np.nonzero(thin)[0]:
    if seen[i]: continue
    st=[i]; seen[i]=True; cur=[]
    while st:
        j=st.pop(); cur.append(j)
        for e in bm.faces[j].edges:
            for g in e.link_faces:
                k=g.index
                if thin[k] and not seen[k]: seen[k]=True; st.append(k)
    comps.append(cur)
kill=[]
for cur in comps:
    if len(cur)<MINF: continue
    P=np.array([tuple(bm.faces[j].calc_center_median()) for j in cur]); lo=P.min(0); hi=P.max(0); ext=hi-lo
    flat=sorted(ext)
    area=sum(bm.faces[j].calc_area() for j in cur)
    isslab=(flat[0]<.09 and flat[1]>.25 and flat[2]>.25) or (area>.35 and flat[0]<.06) or (flat[1]<.06 and flat[2]>.22)   # a plate, or a long thin strand
    print('comp faces',len(cur),'area %.3f'%area,'ext',np.round(ext,3),'lo',np.round(lo,2),'->','SLAB' if isslab else 'keep')
    if isslab: kill+=cur
print('kill',len(kill))
if not DRY:
    bmesh.ops.delete(bm,geom=[bm.faces[j] for j in kill],context='FACES')
    me=ob.data; ob.matrix_world.identity(); bm.to_mesh(me); bm.free()
    bpy.context.view_layer.objects.active=ob; ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.mesh.delete_loose(use_verts=True,use_edges=True,use_faces=False); bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB')
