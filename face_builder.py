"""Turn a face designed in the browser into a .dial file.

Only element shapes that have already run on this watch are allowed. A wrong
shape (60 images in the seconds element) once put the watch in a boot loop, so
anything outside this list is refused here, whatever the page sends.
"""
import base64
import io

from PIL import Image, ImageDraw

import dial_format as F

W, H = 240, 284
MAX_BYTES = 224_176                      # size of the vendor face that is known to work
# type: (name, number of images, cells drawn side by side)
SHAPES = {2: ("background", 1, 1), 9: ("hour", 10, 2), 10: ("minute", 10, 2), 11: ("seconds", 10, 2),
          8: ("date", 10, 2), 13: ("weekday", 7, 1), 12: ("AM/PM", 2, 1),
          14: ("steps", 10, 5), 15: ("heart rate", 10, 3), 24: ("battery", 6, 1),
          3: ("hour hand", 1, 1), 4: ("minute hand", 1, 1), 5: ("second hand", 1, 1)}
HANDS, PIVOT = (3, 4, 5), (120, 142)      # hands have run on the watch only with the pivot mid-screen
CENTRED = {14, 15}                       # x is the middle of the number (anchor 10)
MAX_CELL = {9: (110, 113), 10: (110, 113), 11: (60, 60), 8: (60, 60), 13: (120, 60), 12: (80, 60), 14: (40, 60), 15: (40, 60), 24: (120, 60)}


class FaceError(ValueError):
    pass


def png(data_url):
    try:
        im = Image.open(io.BytesIO(base64.b64decode(data_url.split(",", 1)[1])))
        if im.width > W or im.height > H:
            raise FaceError("an image is larger than the screen")
        return im.convert("RGBA")
    except FaceError:
        raise
    except Exception as e:  # noqa: BLE001
        raise FaceError("an image could not be read") from e


def check(els):
    seen = [e["type"] for e in els]
    if len(set(seen)) != len(seen):
        raise FaceError("each element can be used only once")
    if 2 not in seen:
        raise FaceError("the face needs a background")
    if not ({9, 10} <= set(seen) or {3, 4} <= set(seen)):
        raise FaceError("the face needs hours and minutes, as digits or as hands")
    if 5 in seen and not {3, 4} <= set(seen):
        raise FaceError("a second hand needs the hour and minute hands")
    for e in els:
        name, count, cells = SHAPES[e["type"]]
        if len(e["images"]) != count:
            raise FaceError(f"{name} must have exactly {count} images")
        sizes = {im.size for im in e["images"]}
        if len(sizes) != 1:
            raise FaceError(f"all {name} images must be the same size")
        w, h = sizes.pop()
        if e["type"] == 2 and ((w, h) != (W, H) or e["x"] or e["y"]):
            raise FaceError("the background must fill the screen")
        if e["type"] in MAX_CELL and (w > MAX_CELL[e["type"]][0] or h > MAX_CELL[e["type"]][1]):
            raise FaceError(f"{name} is too large")
        if e["type"] in HANDS:
            up = h - e["bottom"]
            if (e["x"], e["y"]) != PIVOT or w % 2 or not 4 <= w <= 20 or e["left"] != w // 2 or not 0 <= e["bottom"] <= 40 or not 20 <= up <= 118:
                raise FaceError(f"{name} has a shape that has not been tested on this watch")
            continue
        left = e["x"] - (w * cells + 1) // 2 if e["type"] in CENTRED else e["x"]
        if w < 2 or h < 2 or left < 0 or e["y"] < 0 or left + w * cells > W or e["y"] + h > H:
            raise FaceError(f"{name} does not fit on the screen")


def flatten(im, colors):
    """Fewer colours -> longer runs -> smaller file."""
    rgb = im.convert("RGB")
    if colors:
        rgb = rgb.quantize(colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
    return rgb.convert("RGBA")


def build(elements, preview):
    """elements: [{type, x, y, images:[data url]}], preview: data url of the whole face.
    Returns (dial bytes, info)."""
    els = []
    for e in elements:
        t = e.get("type")
        if t not in SHAPES:
            raise FaceError(f"element type {t} has not been tested on this watch")
        if not isinstance(e.get("images"), list) or len(e["images"]) > 10:
            raise FaceError(f"{SHAPES[t][0]} has too many images")
        els.append(dict(type=t, x=int(e["x"]), y=int(e["y"]), anchor=10 if t in CENTRED else 9, images=[png(i) for i in e["images"]],
                        bottom=int(e.get("bottom", 0)) if t in HANDS else 0, left=int(e.get("left", 0)) if t in HANDS else 0))
    check(els)
    order = [2, 9, 10, 8, 13, 12, 11, 14, 15, 24, 3, 4, 5]   # hands last: they lie on top
    els.sort(key=lambda e: order.index(e["type"]))
    bg = els[0]["images"][0]
    small = png(preview).resize((164, 191), Image.LANCZOS)
    mask = Image.new("L", small.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, 163, 190], 12, fill=255)

    for colors, pcolors in ((0, 0), (0, 32), (128, 24), (64, 16), (40, 12), (24, 10), (14, 8), (8, 6)):
        els[0]["images"] = [flatten(bg, colors)]
        prev = flatten(small, pcolors)
        prev.putalpha(mask)
        data = F.build([dict(type=1, x=0, y=0, anchor=0, images=[prev])] + els)
        if len(data) <= MAX_BYTES:
            break
    else:
        raise FaceError("this picture is too detailed for the watch, try a simpler one or more blur")
    ver, parsed, sizes = F.parse(data)
    if ver != 2 or any(s % 4 for s in sizes) or any(e["off"] % 4 for e in parsed):
        raise FaceError("internal check failed: images are not aligned")
    return data, dict(bytes=len(data), max=MAX_BYTES, colors=colors, elements=[SHAPES[e["type"]][0] for e in els])
