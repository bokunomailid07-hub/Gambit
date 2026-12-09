import sys, time, torch
from PIL import Image
from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline
steps, octree, out = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
D = (sys.argv[4] if len(sys.argv) > 4 else '/home/user/Gambit/tools/raw_glb/inputs/phase_strider').rstrip('/') + '/'      # usage: hunyuan_mv.py STEPS OCTREE OUT.glb [VIEWS_DIR]  (front.png / left.png / back.png, 1024^2 RGBA cut-outs; see cut_views.py)
images = {k: Image.open(D + k + '.png').convert('RGBA') for k in ('front', 'left', 'back')}
torch.set_num_threads(4)
t0 = time.time()
pipe = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained('tencent/Hunyuan3D-2mv', subfolder='hunyuan3d-dit-v2-mv', variant='fp16', device='cpu', dtype=torch.float32)
print('loaded in %.0fs' % (time.time() - t0), flush=True); t1 = time.time()
mesh = pipe(image=images, num_inference_steps=steps, octree_resolution=octree, num_chunks=20000, generator=torch.manual_seed(12345), output_type='trimesh')[0]
print('generated in %.0fs' % (time.time() - t1), len(mesh.vertices), len(mesh.faces), flush=True)
mesh.export(out); print('saved', out, flush=True)
