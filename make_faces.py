"""Generate original, minimal watch-face backgrounds for a 240x284 screen
(ColorFit Loop). Drawn at 4x and downscaled for smooth edges.
Time/hands are drawn by the watch itself on a NoiseFit photo/DIY face, so these
backgrounds leave room for them and show no fake data.

Output: faces/<name>_240x284.png (+ _480x568 for the app's cropper)
"""
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

W, H, S = 240, 284, 4
OUT = Path(__file__).with_name("faces")
OUT.mkdir(exist_ok=True)


def save(img: Image.Image, name: str):
    img.resize((W * 2, H * 2), Image.LANCZOS).save(OUT / f"{name}_480x568.png")
    img.resize((W, H), Image.LANCZOS).save(OUT / f"{name}_240x284.png")


def aurora():
    """Black, with soft colour glows rising from the bottom."""
    w, h = W * S, H * S
    img = Image.new("RGB", (w, h), (0, 0, 0))
    glow = Image.new("RGB", (w, h), (0, 0, 0))
    d = ImageDraw.Draw(glow)
    blobs = [  # x, y, r, colour
        (0.15, 1.02, 0.55, (40, 90, 255)),
        (0.55, 1.10, 0.60, (150, 60, 255)),
        (0.95, 0.98, 0.50, (255, 70, 150)),
        (0.40, 0.88, 0.30, (0, 200, 255)),
    ]
    for x, y, r, c in blobs:
        cx, cy, rr = x * w, y * h, r * w
        d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=c)
    glow = glow.filter(ImageFilter.GaussianBlur(w * 0.16))
    a = np.asarray(glow).astype(np.float32)
    yy = np.linspace(0, 1, h)[:, None, None]
    a *= np.clip((yy - 0.35) / 0.65, 0, 1) ** 1.3        # fade out toward the top
    img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    save(img, "aurora")


def edge_glow():
    """Black, with a thin gradient ring hugging the rounded screen edge."""
    w, h = W * S, H * S
    pad, rad, thick = 7 * S, 38 * S, 3 * S
    ring = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(ring)
    d.rounded_rectangle([pad, pad, w - pad, h - pad], radius=rad, outline=255, width=thick)
    soft = ring.filter(ImageFilter.GaussianBlur(5 * S))
    # angular rainbow-ish gradient: teal -> blue -> violet -> coral
    yy, xx = np.mgrid[0:h, 0:w]
    ang = (np.arctan2(yy - h / 2, xx - w / 2) + math.pi) / (2 * math.pi)
    stops = np.array([[0, 210, 200], [40, 110, 255], [160, 80, 255], [255, 110, 120], [0, 210, 200]], np.float32)
    pos = ang * (len(stops) - 1)
    i = np.clip(pos.astype(int), 0, len(stops) - 2)
    t = (pos - i)[..., None]
    col = stops[i] * (1 - t) + stops[i + 1] * t
    m = (np.asarray(ring, np.float32) + 0.8 * np.asarray(soft, np.float32))[..., None] / 255
    img = Image.fromarray(np.clip(col * np.clip(m, 0, 1), 0, 255).astype(np.uint8))
    save(img, "edge_glow")


def analog_ticks():
    """Black dial with minute ticks along the rounded-rect edge and an orange 12."""
    w, h = W * S, H * S
    img = Image.new("RGB", (w, h), (0, 0, 0))
    d = ImageDraw.Draw(img)
    cx, cy = w / 2, h / 2
    inset = 10 * S
    for k in range(60):
        a = math.radians(k * 6 - 90)
        dx, dy = math.cos(a), math.sin(a)
        # distance from centre to the screen edge (rectangle) along this angle
        tx = (w / 2 - inset) / abs(dx) if dx else 1e9
        ty = (h / 2 - inset) / abs(dy) if dy else 1e9
        r_out = min(tx, ty)
        major = k % 5 == 0
        ln = (16 if major else 7) * S
        wd = (4 if major else 2) * S
        colr = (255, 149, 0) if k == 0 else ((235, 235, 235) if major else (110, 110, 110))
        d.line([(cx + dx * r_out, cy + dy * r_out), (cx + dx * (r_out - ln), cy + dy * (r_out - ln))],
               fill=colr, width=wd)
    r = 4 * S
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 149, 0))
    save(img, "analog_ticks")


if __name__ == "__main__":
    aurora(); edge_glow(); analog_ticks()
    # contact sheet for preview
    names = ["aurora", "edge_glow", "analog_ticks"]
    sheet = Image.new("RGB", (W * 2 * 3 + 80, H * 2 + 40), (40, 40, 44))
    for n, name in enumerate(names):
        im = Image.open(OUT / f"{name}_480x568.png")
        mask = Image.new("L", im.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, *im.size], radius=80, fill=255)
        sheet.paste(im, (20 + n * (W * 2 + 20), 20), mask)
    sheet.save(OUT / "preview.png")
    print("saved", sorted(p.name for p in OUT.iterdir()))
