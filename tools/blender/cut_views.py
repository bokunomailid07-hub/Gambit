"""Cut a 3-view turnaround sheet (front | side | back on a flat grey ground) into 1024^2 RGBA cut-outs for hunyuan_mv.py.
usage: python cut_views.py SHEET OUTDIR [x1 x2 [xmax]] [--erase VIEW:x0,x1,y0,y1 ...]   (x1, x2 = the two column boundaries in px, default thirds; xmax = right edge of the last view, to leave out detail insets;
--erase blanks a pixel box of the sheet before keying, e.g. a held weapon that is modelled separately: VIEW is front | left | back, the box is in sheet pixels)
The ground is keyed from the sheet's own colour (a smooth low-order fit of the border), tiny blobs (watermarks, sparks) are dropped, every view is scaled by the SAME factor (the tallest figure fits 86 % of the frame) and
placed on a shared baseline, so the three views stay consistent. The generator re-centres each view on its own bounding box."""
import sys, os, numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as ndi
raw = sys.argv[1:]; ER = [a for a in raw if ':' in a and a[0].isalpha()]; BR = [int(a.split('=')[1]) for a in raw if a.startswith('--bright=')]; OP = [int(a.split('=')[1]) for a in raw if a.startswith('--open=')]; IK = [int(v) for a in raw if a.startswith('--ink=') for v in a.split('=')[1].split(',')]; pa = [a for a in raw if a not in ER and a != '--erase' and not a.startswith('--bright=') and not a.startswith('--open=') and not a.startswith('--ink=')]
src, out = pa[0], pa[1]; im = np.asarray(Image.open(src).convert('RGB'), np.float32); H, W, _ = im.shape
xs = [0, int(pa[2]) if len(pa) > 2 else W // 3, int(pa[3]) if len(pa) > 3 else 2 * W // 3, int(pa[4]) if len(pa) > 4 else W]
# ground model: quadratic fit to pixels that are not figure (iterated)
yy, xx = np.mgrid[0:H, 0:W]; A = np.stack([np.ones(H * W), xx.ravel() / W, yy.ravel() / H, (xx.ravel() / W) ** 2, (yy.ravel() / H) ** 2, xx.ravel() * yy.ravel() / (W * H)], 1)
use = np.ones(H * W, bool); 
for _ in range(4):
    bg = np.zeros((H * W, 3), np.float32)
    for c in range(3): coef = np.linalg.lstsq(A[use][::7], im.reshape(-1, 3)[use][::7, c], rcond=None)[0]; bg[:, c] = A @ coef
    d = np.abs(im.reshape(-1, 3) - bg).max(1); use = d < 14
d = np.abs(im - bg.reshape(H, W, 3)).max(2); TH = [int(a.split('=')[1]) for a in raw if a.startswith('--thr=')]; mask = d > (TH[0] if TH else 22)      # --thr=N: figure-vs-ground colour distance (default 22; lower for a dark suit on a dark ground)
if IK:                                                                                    # --ink=LUM: for a DARK figure on a mid-grey ground: the ink outline, dark armour and saturated glow are barriers (lum < LUM or channel spread > 28), the ground is flooded from the sheet edge / erased boxes, everything the flood cannot reach is figure
    lum = im.mean(2); spread = im.max(2) - im.min(2); near = (lum >= IK[0]) & (spread <= 28); near = ndi.binary_erosion(ndi.binary_opening(near, iterations=1), iterations=IK[1] if len(IK) > 1 else 3)   # erosion seals ink gaps up to 2x its width, the flooded ground is grown back afterwards
    for e in ER: _, b = e.split(':'); x0, x1, y0, y1 = [int(v) for v in b.split(',')]; near[y0:y1, x0:x1] = True
    gl, gn = ndi.label(near); edge = set(np.unique(np.concatenate([gl[0], gl[-1], gl[:, 0], gl[:, -1]]))) - {0}
    for e in ER: _, b = e.split(':'); x0, x1, y0, y1 = [int(v) for v in b.split(',')]; edge |= set(np.unique(gl[y0:y1, x0:x1])) - {0}
    gnd = ndi.binary_dilation(np.isin(gl, list(edge)), iterations=IK[1] if len(IK) > 1 else 3); mask = ~gnd; mask = ndi.binary_fill_holes(ndi.binary_opening(mask, iterations=1))
    if len(IK) > 2:                                                                       # --ink=LUM,ERODE,HOLE: enclosed patches of plain ground colour (the gap between an arm and the torso that the hole fill closed) are NOT figure: a generator would model them as a slab. Size >= HOLE px.
        gcol = (lum >= 45) & (lum <= 115) & (spread <= 20); gcol = ndi.binary_opening(gcol, iterations=2); hl, hn = ndi.label(gcol); hs = np.bincount(hl.ravel()); ok = hs >= IK[2]; ok[0] = False
        hole = ok[hl] & mask; print('ground-coloured holes removed from the mask:', int(hole.sum()), 'px'); mask &= ~hole
elif BR:                                                                                    # --bright=TOL: figure = whatever the ground cannot reach: flood the pixels within TOL of the ground model from the sheet edge and the erased boxes (the figures carry a dark ink outline, so the flood stops at it; leg gaps stay open to the ground, enclosed hollows stay figure)
    near = ndi.binary_closing(d <= BR[0], iterations=1)                                    # the sheet's 1-2 px grid lines would otherwise wall off the gaps between the legs
    for e in ER: _, b = e.split(':'); x0, x1, y0, y1 = [int(v) for v in b.split(',')]; near[y0:y1, x0:x1] = True
    gl, gn = ndi.label(near); edge = set(np.unique(np.concatenate([gl[0], gl[-1], gl[:, 0], gl[:, -1]]))) - {0}
    for e in ER: _, b = e.split(':'); x0, x1, y0, y1 = [int(v) for v in b.split(',')]; edge |= set(np.unique(gl[y0:y1, x0:x1])) - {0}
    mask = ~np.isin(gl, list(edge)); mask = ndi.binary_fill_holes(ndi.binary_opening(mask, iterations=1))
LU = [[int(v) for v in a.split('=')[1].split(',')] for a in raw if a.startswith('--lum=')]
if LU:                                                                                      # --lum=LIGHT[,CLOSE[,INK]]: pale suit + black outline on a mid-dark busy ground: figure = pixels brighter than LIGHT or darker than INK (default 28), closed by CLOSE px and filled
    lm = im.mean(2); base = (lm > LU[0][0]) | (lm < (LU[0][2] if len(LU[0]) > 2 else 28)); base = ndi.binary_opening(base, iterations=1); mask = ndi.binary_fill_holes(ndi.binary_closing(base, iterations=LU[0][1] if len(LU[0]) > 1 else 6))
RG = [[int(v) for v in a.split('=')[1].split(',')] for a in raw if a.startswith('--rg=')]
if RG:                                                                                      # --rg=T[,LOW[,CLOSE]]: a purple-black figure on a blue-green ground: figure = red minus green above T (purple tint), or darker than LOW (ink)
    r_ = RG[0]; rg = im[..., 0] - im[..., 1]; base = (rg > r_[0]) | (im.mean(2) < (r_[1] if len(r_) > 1 else 28)); base = ndi.binary_opening(base, iterations=1); mask = ndi.binary_fill_holes(ndi.binary_closing(base, iterations=r_[2] if len(r_) > 2 else 3))
ED = [[int(v) for v in a.split('=')[1].split(',')] for a in raw if a.startswith('--edge=')]
if ED:                                                                                      # --edge=T[,CLOSE[,OPEN]]: a dark figure on a similar dark ground: edges (luminance gradient above T) closed by CLOSE px, filled, then OPEN px of opening drops the thin blueprint lines
    e_ = ED[0]; lm = ndi.gaussian_filter(im.mean(2), 1.0); gm = np.hypot(ndi.sobel(lm, 0), ndi.sobel(lm, 1)) / 8; base = gm > e_[0]; lines = ndi.binary_opening(base, structure=np.ones((1, 61))) | ndi.binary_opening(base, structure=np.ones((61, 1))); base &= ~ndi.binary_dilation(lines, iterations=2); mask = ndi.binary_fill_holes(ndi.binary_closing(base, iterations=e_[1] if len(e_) > 1 else 4)); mask = ndi.binary_opening(mask, iterations=e_[2] if len(e_) > 2 else 3)
OL = [int(a.split('=')[1].split(',')[0]) for a in raw if a.startswith('--outline=')]
if OL:                                                                                      # --outline=LUM[,CLOSE]: figures drawn with a black ink outline on a busy ground: the figure is everything the outline encloses
    CL = [int(a.split('=')[1].split(',')[1]) for a in raw if a.startswith('--outline=') and ',' in a] or [3]
    ink = im.mean(2) < OL[0]; ink = ndi.binary_closing(ink, iterations=CL[0]); mask = ndi.binary_fill_holes(ink)
for e in ER: _, b = e.split(':'); x0, x1, y0, y1 = [int(v) for v in b.split(',')]; mask[y0:y1, x0:x1] = False      # erased boxes (the sheet's own ground colour is kept: only the figure mask changes)
if not BR and not LU and not RG and not ED: mask &= ~(im.min(2) > 140)                      # pale watermark sparkles; the figure itself has no near-white pixels
mask = ndi.binary_closing(mask, iterations=2); mask = ndi.binary_fill_holes(mask)
if OP: mask = ndi.binary_opening(mask, iterations=OP[0])          # --open=N: drop 1-2 px grid / tick lines that touch nothing (thin horns and claws lose N px)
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
