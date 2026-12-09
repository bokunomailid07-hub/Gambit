"""Paint a thin object (a held staff, a pole) out of a turnaround sheet before cut_views.py.
usage: python paint_out.py IN OUT x0,y0,x1,y1,hw[,x2,y2,...] [more polylines]
Every pixel within hw (sheet px) of a polyline is replaced by the nearest pixel outside the union of all the strips, so a pole that crosses a cape or a leg is filled with the cloth next to it, and a pole over the ground vanishes into the ground."""
import sys, numpy as np
from PIL import Image
from scipy import ndimage as ndi
im = np.asarray(Image.open(sys.argv[1]).convert('RGB')); H, W, _ = im.shape; yy, xx = np.mgrid[0:H, 0:W]; m = np.zeros((H, W), bool)
for a in sys.argv[3:]:
    v = [float(t) for t in a.split(',')]; hw = v[4]; pts = [(v[i], v[i + 1]) for i in range(0, len(v), 2) if i + 1 < len(v) and i != 4 and i + 1 != 4]
    pts = [(v[0], v[1]), (v[2], v[3])] + [(v[i], v[i + 1]) for i in range(5, len(v) - 1, 2)]
    for (ax, ay), (bx, by) in zip(pts[:-1], pts[1:]):
        dx, dy = bx - ax, by - ay; L2 = dx * dx + dy * dy or 1; t = np.clip(((xx - ax) * dx + (yy - ay) * dy) / L2, 0, 1); m |= np.hypot(xx - (ax + t * dx), yy - (ay + t * dy)) <= hw
idx = ndi.distance_transform_edt(m, return_distances=False, return_indices=True); out = im[idx[0], idx[1]]
Image.fromarray(np.where(m[..., None], out, im).astype(np.uint8)).save(sys.argv[2]); print('painted', int(m.sum()), 'px')
