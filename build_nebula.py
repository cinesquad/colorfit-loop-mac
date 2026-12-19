"""'Nebula' - an original full-screen face for the ColorFit Loop (240x284).
Huge two-line time that spans the whole width, gradient-filled digits,
a soft nebula background, and a date/AM-PM bar along the bottom.
Writes faces/nebula.dial and faces/nebula_preview.png."""
import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

import dial_format as F

W, H, S = 240, 284, 4
OUT = Path(__file__).with_name("faces")
FONT = "/System/Library/Fonts/HelveticaNeue.ttc"
BOLD, MED, LIGHT = 1, 10, 7


def background():
    w, h = W * S, H * S
    yy = np.linspace(0, 1, h)[:, None]
    base = np.zeros((h, w, 3), np.float32)
    top, bot = np.array([4, 5, 14]), np.array([16, 8, 34])
    base[:] = (top * (1 - yy) + bot * yy)[:, None, :].reshape(h, 1, 3)
    glow = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(glow)
    for x, y, r, c in [(0.05, 0.30, 0.42, (70, 40, 190)), (0.95, 0.55, 0.45, (200, 40, 140)),
                       (0.30, 0.98, 0.50, (0, 150, 220)), (0.80, 0.05, 0.30, (40, 90, 220)),
                       (0.55, 0.62, 0.22, (120, 60, 230))]:
        cx, cy, rr = x * w, y * h, r * w
        d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=c)
    glow = np.asarray(glow.filter(ImageFilter.GaussianBlur(w * 0.18)), np.float32) * 0.85
    img = np.clip(base + glow, 0, 255)
    # stars
    rnd = random.Random(7)
    im = Image.fromarray(img.astype(np.uint8))
    d = ImageDraw.Draw(im)
    for _ in range(70):
        x, y = rnd.uniform(0, w), rnd.uniform(0, h)
        r = rnd.choice([1.2, 1.6, 2.2]) * S / 2
        a = rnd.randint(90, 230)
        d.ellipse([x - r, y - r, x + r, y + r], fill=(a, a, min(255, a + 20)))
    # thin rounded edge highlight
    d.rounded_rectangle([3 * S, 3 * S, w - 3 * S, h - 3 * S], radius=36 * S,
                        outline=(255, 255, 255, 40), width=S)
    return im.resize((W, H), Image.LANCZOS).convert("RGBA")


def gradient(size, c1, c2):
    w, h = size
    t = np.linspace(0, 1, h)[:, None, None]
    g = np.array(c1, np.float32) * (1 - t) + np.array(c2, np.float32) * t
    return np.repeat(g, w, axis=1)


def glyphs(chars, size, idx, c1, c2=None, cell_w=None, pad=2):
    f = ImageFont.truetype(FONT, size * S, index=idx)
    boxes = [f.getbbox(c) for c in chars]
    top = min(b[1] for b in boxes); bot = max(b[3] for b in boxes)
    cw = (cell_w * S) if cell_w else max(b[2] - b[0] for b in boxes) + 2 * pad * S
    ch = (bot - top) + 2 * pad * S
    out = []
    for c, b in zip(chars, boxes):
        mask = Image.new("L", (cw, ch), 0)
        ImageDraw.Draw(mask).text(((cw - (b[2] - b[0])) // 2 - b[0], pad * S - top), c, font=f, fill=255)
        mask = mask.resize((cw // S, ch // S), Image.LANCZOS)
        col = gradient(mask.size, c1, c2 or c1)
        rgba = np.dstack([col, np.asarray(mask, np.float32)]).astype(np.uint8)
        out.append(Image.fromarray(rgba, "RGBA"))
    return out


def make():
    bg = background()
    d10 = [str(i) for i in range(10)]
    hour = glyphs(d10, 150, BOLD, (255, 255, 255), (200, 210, 255), cell_w=110)
    minute = glyphs(d10, 150, LIGHT, (120, 230, 255), (215, 140, 255), cell_w=110)
    small = glyphs(d10, 19, MED, (255, 255, 255), cell_w=12)
    week = glyphs(["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"], 19, BOLD, (255, 170, 80))
    ampm = glyphs(["AM", "PM"], 17, MED, (190, 190, 210))

    hx = (W - 2 * hour[0].width) // 2
    hy = 12
    my = hy + hour[0].height - 2
    by = H - 30
    L = {"hour": (hx, hy), "minute": (hx, my), "week": (22, by),
         "small": (22 + week[0].width + 3, by), "ampm": (W - ampm[0].width - 22, by + 1)}

    def compose(h, m, wd, day, pm):
        im = bg.copy()
        for imgs, k, v in [(hour, "hour", h), (minute, "minute", m), (small, "small", day)]:
            x, y = L[k]
            for i, ch in enumerate(f"{v:02d}"):
                im.alpha_composite(imgs[int(ch)], (x + i * imgs[0].width, y))
        im.alpha_composite(week[wd], L["week"]); im.alpha_composite(ampm[pm], L["ampm"])
        return im

    sample = compose(10, 52, 6, 19, 1)
    sample.save(OUT / "nebula_preview.png")
    prev = sample.resize((164, 191), Image.LANCZOS)
    mask = Image.new("L", prev.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, prev.width - 1, prev.height - 1], 12, fill=255)
    prev.putalpha(mask)
    els = [dict(type=1, x=0, y=0, anchor=0, images=[prev]),
           dict(type=2, x=0, y=0, images=[bg]),
           dict(type=9, x=L["hour"][0], y=L["hour"][1], images=hour),
           dict(type=10, x=L["minute"][0], y=L["minute"][1], images=minute),
           dict(type=8, x=L["small"][0], y=L["small"][1], images=small),
           dict(type=13, x=L["week"][0], y=L["week"][1], images=week),
           dict(type=12, x=L["ampm"][0], y=L["ampm"][1], images=ampm)]
    data = F.build(els)
    (OUT / "nebula.dial").write_bytes(data)
    for e in F.parse(data)[1]:
        print(e["type"], e["w"], e["h"], e["x"], e["y"])
    print("bytes", len(data))


if __name__ == "__main__":
    make()
