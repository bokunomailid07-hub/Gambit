Derived meshes are not committed (they are large). Rebuild them from the raw Hunyuan sculpts:
  white_king: blender -b -P tools/blender/wk_trim.py -- ... (raw forearm cut, see the header), then cx_pipeline.py --archetype regent --mirror right
  black_pawn: bpy python tools/blender/slab_cut.py -- black_pawn_hunyuan_raw.glb OUT.glb .07 0   (removes the thin frame slabs), then cx_pipeline.py --archetype mite --mirror right
