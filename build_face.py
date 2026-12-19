"""Build an original 'Aurora Stack' watch face file for the ColorFit Loop (240x284).
Writes faces/aurora_stack.dial (+ preview PNGs). Uses dial_format.build()."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

import dial_format as F

W, H = 240, 284
HERE = Path(__file__).parent
OUT = HERE / "faces"
FONT = "/System/Library/Fonts/HelveticaNeue.ttc"
MED, BOLD, LIGHT = 10, 1, 7

WHITE = (255, 255, 255)
LAVENDER = (196, 176, 255)
ORANGE = (255, 159, 64)
GREY = (150, 150, 160)


def glyph_set(chars, size, idx, color, cell_w=None, cell_h=None, pad=2):
    """Render each string in `chars` into same-size RGBA cells (centered, common baseline)."""
    f = ImageFont.truetype(FONT, size, index=idx)
    boxes = [f.getbbox(c) for c in chars]
    top = min(b[1] for b in boxes); bot = max(b[3] for b in boxes)
    cw = cell_w or max(b[2] - b[0] for b in boxes) + 2 * pad
    ch = cell_h or (bot - top) + 2 * pad
    out = []
    for c, b in zip(chars, boxes):
        im = Image.new("RGBA", (cw, ch), color + (0,))
        d = ImageDraw.Draw(im)
        gx = (cw - (b[2] - b[0])) // 2 - b[0]
        gy = (ch - (bot - top)) // 2 - top
        d.text((gx, gy), c, font=f, fill=color + (255,))
        out.append(im)
    return out


def make():
    bg = Image.open(OUT / "aurora_240x284.png").convert("RGBA")
    digits = [str(i) for i in range(10)]
    hour = glyph_set(digits, 104, MED, WHITE, cell_w=72)
    minute = glyph_set(digits, 104, MED, LAVENDER, cell_w=72)
    small = glyph_set(digits, 18, MED, WHITE, cell_w=12)
    week = glyph_set(["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"], 18, BOLD, ORANGE)
    ampm = glyph_set(["AM", "PM"], 15, MED, GREY)

    hx = (W - 2 * hour[0].width) // 2
    layout = {
        "hour": (hx, 44), "minute": (hx, 44 + hour[0].height + 2),
        "week": (20, 14), "small": (20 + week[0].width + 2, 14),
        "ampm": (W - ampm[0].width - 18, 16),
    }

    def compose(h, m, wd, day, pm):
        im = bg.copy()
        for imgs, key, vals in [(hour, "hour", h), (minute, "minute", m), (small, "small", day)]:
            x, y = layout[key]
            for k, ch in enumerate(f"{vals:02d}"):
                im.alpha_composite(imgs[int(ch)], (x + k * imgs[0].width, y))
        im.alpha_composite(week[wd], layout["week"])
        im.alpha_composite(ampm[pm], layout["ampm"])
        return im

    sample = compose(10, 9, 6, 20, 0)
    sample.save(OUT / "aurora_stack_preview.png")
    prev = sample.resize((164, 191), Image.LANCZOS)
    mask = Image.new("L", prev.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, prev.width - 1, prev.height - 1], 12, fill=255)
    prev.putalpha(mask)

    els = [
        dict(type=1, x=0, y=0, anchor=0, images=[prev]),
        dict(type=2, x=0, y=0, images=[bg]),
        dict(type=9, x=layout["hour"][0], y=layout["hour"][1], images=hour),
        dict(type=10, x=layout["minute"][0], y=layout["minute"][1], images=minute),
        dict(type=8, x=layout["small"][0], y=layout["small"][1], images=small),
        dict(type=13, x=layout["week"][0], y=layout["week"][1], images=week),
        dict(type=12, x=layout["ampm"][0], y=layout["ampm"][1], images=ampm),
    ]
    data = F.build(els)
    (OUT / "aurora_stack.dial").write_bytes(data)
    # self-check: parse + decode round trip
    ver, parsed, sizes = F.parse(data)
    assert ver == 2 and len(parsed) == 7 and sum(sizes) + 4 + 7 * 20 + len(sizes) * 4 == len(data)
    for e in parsed:
        print(e["type"], e["w"], e["h"], e["x"], e["y"], e["cnt"])
    print("dial bytes:", len(data))


if __name__ == "__main__":
    make()
