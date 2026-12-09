"""Paint floating glow rings out of a turnaround sheet before cut_views.py.
usage: python clean_rings.py IN OUT x0,x1,y0,y1 [x0,x1,y0,y1 ...]
Inside each box (sheet px) every bright cyan / mint pixel (plus a 3 px halo) is replaced by the nearest pixel outside the painted set, so a ring that floats beside the body vanishes into the ground and one that crosses the body leaves stone colour behind.
Pixels outside the boxes are untouched, so chest glyphs and vein lines stay."""
import sys, numpy as np
from PIL import Image
from scipy import ndimage as ndi
im = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(np.int32); H, W, _ = im.shape
r, g, b = im[..., 0], im[..., 1], im[..., 2]; import os
cy = (g > r + 35) & (b > r + 25) & (g > 110)
if os.environ.get('CR_HUE') == 'pink': cy = (r > 170) & (b > 140) & (np.minimum(r, b) - g > 30)      # CR_HUE=pink: bright magenta / plasma-pink instead of cyan
box = np.zeros((H, W), bool)
for a in sys.argv[3:]: x0, x1, y0, y1 = [int(v) for v in a.split(',')]; box[y0:y1, x0:x1] = True
m = ndi.binary_dilation(cy & box, iterations=3) & box
idx = ndi.distance_transform_edt(m, return_distances=False, return_indices=True)
out = im[idx[0], idx[1]]; res = np.where(m[..., None], out, im).astype(np.uint8)
Image.fromarray(res).save(sys.argv[2]); print('painted', int(m.sum()), 'px')
