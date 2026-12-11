"""Trace the devil guitar's BODY outline from the upright guitar on tools/raw_glb/inputs/level5/guitarist_turnaround.png and write tools/blender/data/guitar_outline.json
(x, z in the l5_rigs.js prop frame, neck along +Z, face toward -Y) for make_devil_guitar() in l5_pipeline.py.
Run:  uv run --with pillow --with numpy --with opencv-python-headless python tools/blender/trace_guitar.py
The body keeps the size of the previous procedural body (x -.1908 .. .2253, z -.385 .. .272) so every anchor (neckGrip, strumGrip, strapTop, strap pins) stays where it was."""
import json, os, numpy as np, cv2
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.join(HERE, '..', 'raw_glb', 'inputs', 'level5', 'guitarist_turnaround.png')
BOX = (536, 34, 710, 542); XR = (-.1908, .2253); ZR = (-.385, .272)
im = np.asarray(Image.open(SRC).convert('RGB'), np.float32)[BOX[1]:BOX[3], BOX[0]:BOX[2]] / 255; bg = np.median(im[2:14, 2:14].reshape(-1, 3), 0)
m = (np.abs(im - bg).max(2) > .14).astype(np.uint8)
m[:240, 126:] = 0                                                                            # the face drawing's hair reaches into the box beside the neck
m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)); H, W = m.shape
ys, xs = np.nonzero(m); y0, y1 = ys.min(), ys.max(); axis = float(np.median(np.nonzero(m[y0 + int(.12 * (y1 - y0)):y0 + int(.20 * (y1 - y0))].any(0))[0]))   # the neck's centre line (rows well above the body)
rows = np.arange(H); nk = 14
for y in range(y0, y1):                                                                       # the body's top edge beside the neck: where the columns 10..18 px off the axis first fill
    side = m[y, int(axis) + nk + 1:int(axis) + nk + 10]
    if side.mean() > .6 and y > y0 + .3 * (y1 - y0): ytop = y; break
mb = m.copy(); mb[:ytop, int(axis) - nk:int(axis) + nk + 1] = 0                                # cut the neck (and everything above the body) out
n, lab, st, _ = cv2.connectedComponentsWithStats(mb); big = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA])); mb = (lab == big).astype(np.uint8)
cs, _ = cv2.findContours(mb, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); c = max(cs, key=cv2.contourArea)
def simplify(c, n):
    lo, hi = .2, 12.0
    for _ in range(30):
        e = (lo + hi) / 2; a = cv2.approxPolyDP(c, e, True)
        if len(a) > n: lo = e
        else: hi = e
    return cv2.approxPolyDP(c, hi, True)[:, 0, :].astype(float)
out = {}
for q, N in (('full', 30), ('mobile', 24)):
    p = simplify(c, N); x0, x1 = p[:, 0].min(), p[:, 0].max(); z0, z1 = p[:, 1].max(), p[:, 1].min()                     # image y grows downward
    # x: the neck axis stays at x = 0; the width is scaled so the left / right extents match the previous body (asymmetric)
    xl, xr = axis - x0, x1 - axis; sl, sr = -XR[0] / xl, XR[1] / xr
    X = np.where(p[:, 0] < axis, (p[:, 0] - axis) * sl, (p[:, 0] - axis) * sr); Z = ZR[0] + (z0 - p[:, 1]) / (z0 - z1) * (ZR[1] - ZR[0])
    out[q] = [[round(float(a), 4), round(float(b), 4)] for a, b in zip(X, Z)]; print(q, len(p), 'points; bbox x', round(float(X.min()), 3), round(float(X.max()), 3), 'z', round(float(Z.min()), 3), round(float(Z.max()), 3))
json.dump(out, open(os.path.join(HERE, 'data', 'guitar_outline.json'), 'w'))
dbg = cv2.cvtColor((im * 255).astype(np.uint8), cv2.COLOR_RGB2BGR); dbg = cv2.resize(dbg, None, fx=2, fy=2)
for q, col in (('full', (0, 200, 0)),):
    p = simplify(c, 30); cv2.polylines(dbg, [(p * 2).astype(np.int32)], True, col, 2); cv2.line(dbg, (int(axis * 2), 0), (int(axis * 2), H * 2), (255, 0, 0), 1); cv2.line(dbg, (0, ytop * 2), (W * 2, ytop * 2), (0, 0, 255), 1)
cv2.imwrite(os.path.join(os.environ.get('TEMP', '.'), 'guitar_trace.png'), dbg)
