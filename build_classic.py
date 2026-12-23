"""'Classic' - a minimal, original face: pure black, one-line light time,
small date line. Writes faces/classic.dial and faces/classic_preview.png."""
from pathlib import Path

from PIL import Image, ImageDraw

import dial_format as F
from build_nebula import glyphs, LIGHT, MED

W, H = 240, 284
OUT = Path(__file__).with_name("faces")
WHITE, GREY, ACCENT = (245, 245, 245), (150, 165, 170), (45, 212, 200)
import os
import sys
SECONDS = "--seconds" in sys.argv
TICKS = "--ticks" in sys.argv
SECONDS = SECONDS or TICKS
NAME = "classic_ticks" if TICKS else ("classic_teal" if SECONDS else "classic")


def make():
    d10 = [str(i) for i in range(10)]
    hour = glyphs(d10, 70, LIGHT, WHITE, cell_w=40)
    minute = glyphs(d10, 70, LIGHT, WHITE, cell_w=40)
    small = glyphs(d10, 17, MED, GREY, cell_w=11)
    week = glyphs(["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"], 17, MED, ACCENT)
    ampm = glyphs(["AM", "PM"], 13, MED, GREY)
    sec = glyphs(d10, 17, MED, ACCENT, cell_w=11)

    dw, dh = hour[0].size
    colon = 16
    total = 4 * dw + colon
    x0 = (W - total) // 2
    ty = 77 if TICKS else 96  # ticks layout: whole block centred vertically on the screen
    date_w = week[0].width + 4 + 2 * small[0].width
    L = {"hour": (x0, ty), "minute": (x0 + 2 * dw + colon, ty),
         "week": ((W - date_w) // 2, ty + dh + 14),
         "small": ((W - date_w) // 2 + week[0].width + 4, ty + dh + 14),
         "ampm": (x0 + total - ampm[0].width, ty - 16),
         "sec": (x0 + total - 2 * 11, ty + dh + 14)}
    if TICKS:  # seconds as two 9-slot tick meters (tens | ones), same 10-image digit element
        sec = []
        for k in range(10):
            im = Image.new("RGBA", (42, 10), (0, 0, 0, 0)); d0 = ImageDraw.Draw(im)
            for i in range(9):
                col = ACCENT + (255,) if i < k else (30, 80, 82, 255)
                d0.rectangle([1 + i * 4, 0, 2 + i * 4, 9], fill=col)
            sec.append(im)
        L["sec"] = ((W - 84) // 2 + 4, ty + dh + 38)
    elif SECONDS:
        L["week"] = (x0, ty + dh + 14); L["small"] = (x0 + week[0].width + 4, ty + dh + 14)

    import numpy as np
    yy, xx = np.mgrid[0:H, 0:W]
    t = np.clip(((yy / H) * 0.75 + (1 - xx / W) * 0.35 - 0.25), 0, 1) ** 1.6  # teal from bottom-left
    teal = np.array([0, 105, 110], np.float32)
    arr = (t[..., None] * teal).astype(np.uint8) if SECONDS else np.zeros((H, W, 3), np.uint8)
    bg = Image.fromarray(np.dstack([arr, np.full((H, W), 255, np.uint8)]))
    d = ImageDraw.Draw(bg)
    cx = x0 + 2 * dw + colon // 2
    for cy in (ty + dh * 0.36, ty + dh * 0.68):  # colon dots baked into the background
        d.ellipse([cx - 3, cy - 3, cx + 3, cy + 3], fill=ACCENT + (255,))
    if SECONDS:  # name in wide-tracked light caps, lower middle
        from PIL import ImageFont
        S = 4
        f = ImageFont.truetype("/System/Library/Fonts/HelveticaNeue.ttc", 22 * S, index=LIGHT)
        word, track = os.environ.get("FACE_NAME", "LOOP").upper(), 9 * S
        ws = [f.getbbox(c)[2] - f.getbbox(c)[0] for c in word]
        tw = sum(ws) + track * (len(word) - 1)
        lay = Image.new("L", (W * S, 40 * S), 0)
        ld = ImageDraw.Draw(lay)
        x = (W * S - tw) // 2
        for c, w_ in zip(word, ws):
            ld.text((x - f.getbbox(c)[0], 6 * S), c, font=f, fill=255); x += w_ + track
        lay = lay.resize((W, 40), Image.LANCZOS)
        col = Image.new("RGBA", (W, 40), (225, 240, 238, 255)); col.putalpha(lay.point(lambda v: v * 0.85))
        bg.alpha_composite(col, (0, ty + 116))
        ld2 = ImageDraw.Draw(bg)
        if not TICKS:
            ld2.line([(W // 2 - 10, ty + 111), (W // 2 + 10, ty + 111)], fill=ACCENT + (255,), width=1)

    def compose(h, m, wd, day, pm):
        im = bg.copy()
        for imgs, k, v in [(hour, "hour", h), (minute, "minute", m), (small, "small", day)]:
            x, y = L[k]
            for i, ch in enumerate(f"{v:02d}"):
                im.alpha_composite(imgs[int(ch)], (x + i * imgs[0].width, y))
        im.alpha_composite(week[wd], L["week"]); im.alpha_composite(ampm[pm], L["ampm"])
        if SECONDS:
            for i, ch in enumerate("37"):
                im.alpha_composite(sec[int(ch)], (L["sec"][0] + i * sec[0].width, L["sec"][1]))
        return im

    sample = compose(10, 52, 6, 19, 1)
    sample.save(OUT / f"{NAME}_preview.png")
    prev = sample.resize((164, 191), Image.LANCZOS)
    m = Image.new("L", prev.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, prev.width - 1, prev.height - 1], 12, fill=255)
    prev.putalpha(m)
    els = [dict(type=1, x=0, y=0, anchor=0, images=[prev]),
           dict(type=2, x=0, y=0, images=[bg]),
           dict(type=9, x=L["hour"][0], y=L["hour"][1], images=hour),
           dict(type=10, x=L["minute"][0], y=L["minute"][1], images=minute),
           dict(type=8, x=L["small"][0], y=L["small"][1], images=small),
           dict(type=13, x=L["week"][0], y=L["week"][1], images=week),
           dict(type=12, x=L["ampm"][0], y=L["ampm"][1], images=ampm)]
    if SECONDS:
        els.append(dict(type=11, x=L["sec"][0], y=L["sec"][1], images=sec))
    data = F.build(els)
    (OUT / f"{NAME}.dial").write_bytes(data)
    print("bytes", len(data))


if __name__ == "__main__":
    make()
