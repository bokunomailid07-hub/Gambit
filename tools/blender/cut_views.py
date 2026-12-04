"""Cut a 3-view turnaround sheet (front | side | back on a flat grey ground) into 1024^2 RGBA cut-outs for hunyuan_mv.py.
usage: python cut_views.py SHEET OUTDIR [x1 x2]   (x1, x2 = the two column boundaries in px; default thirds)
The ground is keyed from the sheet's own colour (a smooth low-order fit of the border), tiny blobs (watermarks, sparks) are dropped, every view is scaled by the SAME factor (the tallest figure fits 86 % of the frame) and
placed on a shared baseline, so the three views stay consistent. The generator re-centres each view on its own bounding box."""
import sys, os, numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi
src, out = sys.argv[1], sys.argv[2]; im = np.asarray(Image.open(src).convert('RGB'), np.float32); H, W, _ = im.shape
xs = [0, int(sys.argv[3]) if len(sys.argv) > 3 else W // 3, int(sys.argv[4]) if len(sys.argv) > 4 else 2 * W // 3, W]
# ground model: quadratic fit to pixels that are not figure (iterated)
yy, xx = np.mgrid[0:H, 0:W]; A = np.stack([np.ones(H * W), xx.ravel() / W, yy.ravel() / H, (xx.ravel() / W) ** 2, (yy.ravel() / H) ** 2, xx.ravel() * yy.ravel() / (W * H)], 1)
use = np.ones(H * W, bool); 
for _ in range(4):
    bg = np.zeros((H * W, 3), np.float32)
    for c in range(3): coef = np.linalg.lstsq(A[use][::7], im.reshape(-1, 3)[use][::7, c], rcond=None)[0]; bg[:, c] = A @ coef
    d = np.abs(im.reshape(-1, 3) - bg).max(1); use = d < 14
d = np.abs(im - bg.reshape(H, W, 3)).max(2); mask = d > 22
mask &= ~(im.min(2) > 140)                      # pale watermark sparkles; the figure itself has no near-white pixels
mask = ndi.binary_closing(mask, iterations=2); mask = ndi.binary_fill_holes(mask)
lab, n = ndi.label(mask); sz = np.bincount(lab.ravel()); keep = sz >= 900; keep[0] = False; mask = keep[lab]
crops = []
for i, nm in enumerate(('front', 'left', 'back')):
    m = mask[:, xs[i]:xs[i + 1]]; ys_, xs_ = np.where(m); crops.append((nm, im[:, xs[i]:xs[i + 1]], m, ys_.min(), ys_.max(), xs_.min(), xs_.max()))
    print(nm, 'bbox x', xs_.min() + xs[i], xs_.max() + xs[i], 'y', ys_.min(), ys_.max())
top = min(c[3] for c in crops); bot = max(c[4] for c in crops); sc = 1024 * .86 / (bot - top + 1); os.makedirs(out, exist_ok=True)
for nm, rgb, m, y0, y1, x0, x1 in crops:
    a = Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.8)); pic = Image.fromarray(rgb.astype(np.uint8)); pic.putalpha(a)
    w = x1 - x0 + 1; box = pic.crop((x0, top, x1 + 1, bot + 1)); box = box.resize((max(1, round(box.width * sc)), round(box.height * sc)), Image.LANCZOS)
    canvas = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0)); canvas.paste(box, ((1024 - box.width) // 2, (1024 - box.height) // 2)); canvas.save(os.path.join(out, nm + '.png')); print(nm, canvas.size, box.size)
