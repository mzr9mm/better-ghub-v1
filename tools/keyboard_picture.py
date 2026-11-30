"""Builds the keyboard picture used by the app from two official top-down product photos.

usage: keyboard_picture.py <uk.png> <us.png> <output folder>
The owner's layout is the US board with the UK Enter block. Output: base.webp (lights off) and
legend.png (white where light shines through), both cropped to the keyboard.
"""
import sys
import numpy as np
from PIL import Image

uk, us, out = sys.argv[1:4]
load = lambda p: np.asarray(Image.open(p).convert("RGBA")).astype(np.float32)
A, B = load(us), load(uk)
Y0, Y1 = 310, 738
img = A.copy()
# Enter block: # and the tall Enter come from the UK photo.
img[510:565, 797:930] = B[510:565, 797:930]
img[565:622, 800:930] = B[565:622, 800:930]
# The key beside Enter carries a backslash here: borrow that legend.
cx_uk, cx_us = 828, 886
patch = A[515:552, cx_us - 12:cx_us + 13]
img[570:607, cx_uk - 12:cx_uk + 13] = patch
img = img[Y0:Y1]
rgb, alpha = img[..., :3], img[..., 3:] / 255
rgb = rgb * alpha
mx, mn = rgb.max(-1), rgb.min(-1)
chroma = mx - mn
step = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1))
legend = step(mx, 105, 190) * step(chroma, 60, 110)
yy, xx = np.mgrid[0:img.shape[0], 0:img.shape[1]]
for x in (228, 280, 332, 383):
    disc = (xx - x) ** 2 + (yy - 38) ** 2 < 15 ** 2
    legend = np.where(disc, np.maximum(legend, step(mx, 45, 95)), legend)
# Battery light stays part of the picture.
legend[(xx - 844) ** 2 + (yy - 47) ** 2 < 64] = 0
grey = mn[..., None] * np.array([1.0, 1.02, 1.05])
grey = grey * 1.12 + 2
base = grey * (1 - legend[..., None]) + np.array([64, 65, 68]) * legend[..., None]
for x in (228, 280, 332, 383):
    disc = ((xx - x) ** 2 + (yy - 38) ** 2 < 14 ** 2)[..., None]
    base = np.where(disc, base * (1 - legend[..., None]) + 60 * legend[..., None], base)
a8 = (alpha[..., 0] * 255).clip(0, 255)
Image.fromarray(np.dstack([base.clip(0, 255), a8]).astype(np.uint8), "RGBA").save(f"{out}/base.webp", quality=92, method=6)
Image.fromarray((legend * 255).astype(np.uint8), "L").save(f"{out}/legend.png", optimize=True)
print(img.shape, "opaque columns", np.where(alpha[200, :, 0] > 0.5)[0][[0, -1]])
