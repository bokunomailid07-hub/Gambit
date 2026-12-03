"""Builds every app icon from app_icon_source.png (run with Blender's bundled Python, no extra packages):

    "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup --python tools/make_app_icons.py

Crops the inner artwork square (dropping the blurred frame and the corner star), then writes
  play/icons/            PWA + web icons (any / maskable / apple-touch / favicon)
  mobile/android-res/res Android launcher resources, copied over the generated android/ project by the APK workflows
"""
import bpy, numpy as np, os, shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # the repository root (this file lives in tools/)
SRC = os.path.join(ROOT, 'app_icon_source.png')
WEB = os.path.join(ROOT, 'play', 'icons')
RES = os.path.join(ROOT, 'mobile', 'android-res', 'res')
NAVY = np.array([0x0b, 0x0d, 0x1a], np.float32) / 255
CROP = (151, 151, 871, 871)      # x0, y0, x1, y1 of the inner artwork (the art spans ~104..918; the rounded corners start inside that)

im = bpy.data.images.load(SRC)
w, h = im.size
a = np.array(im.pixels[:], np.float32).reshape(h, w, 4)[::-1]          # top-origin RGBA
art = a[CROP[1]:CROP[3], CROP[0]:CROP[2], :3].copy()                    # 720x720 RGB, no alpha

def mat(n_in, n_out):                                                    # area-average resampling matrix (n_out x n_in)
    m = np.zeros((n_out, n_in), np.float32); s = n_in / n_out
    for o in range(n_out):
        lo, hi = o * s, (o + 1) * s; i0, i1 = int(np.floor(lo)), int(np.ceil(hi))
        for i in range(i0, min(i1, n_in)): m[o, i] = max(0, min(hi, i + 1) - max(lo, i))
    return m / m.sum(1, keepdims=True)
def resize(img, n):
    h0, w0 = img.shape[:2]; my, mx = mat(h0, n), mat(w0, n)
    return np.stack([my @ img[..., c] @ mx.T for c in range(img.shape[2])], -1)
def bilinear_up(img, n):                                                 # smooth upscale of a tiny image
    h0 = img.shape[0]; xs = (np.arange(n) + .5) / n * h0 - .5; i0 = np.clip(np.floor(xs).astype(int), 0, h0 - 1); i1 = np.clip(i0 + 1, 0, h0 - 1); f = np.clip(xs - i0, 0, 1)[:, None]
    rows = img[i0] * (1 - f)[..., None] + img[i1] * f[..., None]
    return rows[:, i0] * (1 - f.T)[..., None] + rows[:, i1] * f.T[..., None]

def rr_alpha(n, radius, feather=1.2):                                    # rounded-square coverage mask, n x n, radius in px
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) + .5; c = n / 2; q = np.abs(x - c) - (c - radius), np.abs(y - c) - (c - radius)
    d = np.hypot(np.maximum(q[0], 0), np.maximum(q[1], 0)) + np.minimum(np.maximum(q[0], q[1]), 0) - radius
    return np.clip(.5 - d / feather, 0, 1)
def circle_alpha(n, feather=1.2):
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) + .5; return np.clip(.5 - (np.hypot(x - n / 2, y - n / 2) - n / 2) / feather, 0, 1)

def save(rgba, path):
    n = rgba.shape[0]; os.makedirs(os.path.dirname(path), exist_ok=True)
    img = bpy.data.images.new(os.path.basename(path), n, n, alpha=True); img.pixels.foreach_set(np.ascontiguousarray(rgba[::-1]).ravel().astype(np.float32))
    img.filepath_raw = path; img.file_format = 'PNG'; img.save(); bpy.data.images.remove(img)
def rgba(rgb, alpha=None): return np.dstack([rgb, np.ones(rgb.shape[:2], np.float32) if alpha is None else alpha]).astype(np.float32)
def sharpen(img, amt=.35):                                               # a light unsharp mask after downscaling keeps small icons crisp
    if img.shape[0] > 128: return img
    blur = resize(resize(img, max(4, img.shape[0] // 2)), img.shape[0]); return np.clip(img + (img - blur) * amt, 0, 1)

# ---- web / PWA ----
for n, name in ((192, 'icon-192.png'), (512, 'icon-512.png'), (180, 'apple-touch-icon.png'), (32, 'favicon.png')):
    save(rgba(sharpen(resize(art, n))), os.path.join(WEB, name))
# maskable: the same full-bleed artwork, no padding and no blurred surround (the knight, the sweep and the checker floor all sit inside the central 80% safe zone, so only the outer sparks are masked away)
save(rgba(sharpen(resize(art, 512))), os.path.join(WEB, 'icon-512-maskable.png'))

# ---- Android launcher resources (written over the project Capacitor generates) ----
DENS = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
for d, px in DENS.items():
    base = sharpen(resize(art, px)); ss = rr_alpha(px, px * .2, 1.2); cc = circle_alpha(px)
    save(rgba(base, ss), os.path.join(RES, 'mipmap-' + d, 'ic_launcher.png'))
    save(rgba(base, cc), os.path.join(RES, 'mipmap-' + d, 'ic_launcher_round.png'))
    # adaptive foreground: a 108dp layer; the art fills 80dp so the 72dp window the launcher shows never reaches its edge (the layer behind is the navy colour)
    f = px * 108 // 48; art_px = int(round(f * 80 / 108)); layer = np.zeros((f, f, 4), np.float32); o = (f - art_px) // 2
    layer[o:o + art_px, o:o + art_px, :3] = resize(art, art_px); layer[o:o + art_px, o:o + art_px, 3] = 1
    save(layer, os.path.join(RES, 'mipmap-' + d, 'ic_launcher_foreground.png'))
os.makedirs(os.path.join(RES, 'values'), exist_ok=True)
open(os.path.join(RES, 'values', 'ic_launcher_background.xml'), 'w').write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0B0D1A</color>\n</resources>\n')
os.makedirs(os.path.join(RES, 'mipmap-anydpi-v26'), exist_ok=True)
ad = '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n'
for n in ('ic_launcher.xml', 'ic_launcher_round.xml'): open(os.path.join(RES, 'mipmap-anydpi-v26', n), 'w').write(ad)
print('done')
