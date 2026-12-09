"""Drop thin dangling features (tendrils, loose ribbons) from the RGBA cut-outs of cut_views.py so a generator sees a solid tapered silhouette.
usage: python simplify_cut.py INDIR OUTDIR RADIUS YMIN
The alpha below row YMIN (canvas px, 1024 frame) is morphologically opened with a disc of RADIUS px (anything thinner than 2R+1 goes); above YMIN (antlers, raised hands) it is left alone. The colour channels are kept."""
import sys, os, numpy as np
from PIL import Image
from scipy import ndimage as ndi
src, dst, R, Y0 = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); os.makedirs(dst, exist_ok=True)
yy, xx = np.mgrid[-R:R + 1, -R:R + 1]; disc = (xx * xx + yy * yy) <= R * R
for nm in ('front', 'left', 'back'):
    im = Image.open(os.path.join(src, nm + '.png')).convert('RGBA'); a = np.asarray(im.split()[3]) > 127
    o = ndi.binary_opening(a, structure=disc); o[:Y0] = a[:Y0]
    lab, n = ndi.label(o); sz = np.bincount(lab.ravel()); keep = np.zeros_like(sz, bool); keep[1:] = sz[1:] == sz[1:].max(); o = keep[lab]   # largest blob only: detached remnants of a removed tendril go too
    A = Image.fromarray((o * 255).astype(np.uint8)).filter(__import__('PIL.ImageFilter', fromlist=['x']).GaussianBlur(.8)); im.putalpha(A); im.save(os.path.join(dst, nm + '.png')); print(nm, 'removed', int(a.sum() - o.sum()), 'px')
