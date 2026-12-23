"""ZH/JieLi 'version 2' watch-face (dial) file reader/writer, as used by ColorFit Loop.
Layout: <u16 image_count><u8 element_count><u8 2>
        element_count * 20-byte records:
          <u32 offset><u16 first_image_index><u16 w><u16 h><u16 x><u16 y>
          <u8 image_count><u8 type|0x80(alpha)><u8 anchor><u8 flags(4=RLE)><u8 0><u8 0>
        image_count * <u32 size>
        image data. RLE image: h * <u32 rowoff | rowlen<<21> then rows of
          ctrl>=0x80: repeat next pixel (ctrl&0x7f) times; ctrl<0x80: ctrl literal pixels
          pixel = <alpha><rgb565 big-endian>
"""
import struct
from PIL import Image


HANDS = (3, 4, 5)   # hour, minute, second hand: x,y is the pivot on screen; bottom/left the pivot in the image


def unpack565(a, hi, lo):
    v = (hi << 8) | lo
    r, g, b = (v >> 11) & 31, (v >> 5) & 63, v & 31
    return (r * 255 // 31, g * 255 // 63, b * 255 // 31, a)


def decode_rle(buf, h):
    rows = [struct.unpack_from('<I', buf, 4 * r)[0] for r in range(h)]
    out = []
    for rv in rows:
        o, L = rv & 0x1FFFFF, rv >> 21
        row, p, end = [], o, o + L
        while p < end:
            c = buf[p]; p += 1
            if c & 0x80:
                px = unpack565(*buf[p:p + 3]); p += 3
                row += [px] * (c & 0x7F)
            else:
                for _ in range(c):
                    row.append(unpack565(*buf[p:p + 3])); p += 3
        out.append(row)
    w = max(len(r) for r in out)
    img = Image.new('RGBA', (w, h))
    img.putdata([px for r in out for px in (r + [(0, 0, 0, 0)] * (w - len(r)))])
    return img


def pack_px(r, g, b, a):
    if a == 0:
        return b"\x00\x00\x00"  # fully transparent = black, like the vendor files
    v = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)
    return bytes((a, v >> 8, v & 255))


def encode_rle(img):
    img = img.convert('RGBA')
    w, h = img.size
    px = list(img.getdata())
    rows = []
    for y in range(h):
        line = [pack_px(*px[y * w + x]) for x in range(w)]
        out = bytearray(); i = 0; lit = []
        def flush():
            while lit:
                n = min(len(lit), 0x7F)
                out.append(n); out.extend(b''.join(lit[:n])); del lit[:n]
        while i < w:
            j = i
            while j < w and line[j] == line[i] and j - i < 0x7F:
                j += 1
            if j - i >= 3:
                flush(); out.append(0x80 | (j - i)); out.extend(line[i]); i = j
            else:
                lit.append(line[i]); i += 1
        flush()
        rows.append(bytes(out))
    table = bytearray(); data = bytearray(); off = 4 * h
    for r in rows:
        table += struct.pack('<I', off | (len(r) << 21)); data += r; off += len(r)
    blob = bytes(table + data)
    return blob + bytes(-len(blob) % 4)  # firmware needs 4-byte aligned images


def parse(d):
    n, ne, ver = struct.unpack_from('<HBB', d, 0)
    els = []
    for i in range(ne):
        f = struct.unpack_from('<IHHHHHBBBBBB', d, 4 + i * 20)
        els.append(dict(off=f[0], idx=f[1], w=f[2], h=f[3], x=f[4], y=f[5], cnt=f[6],
                        type=f[7] & 0x7F, alpha=f[7] >> 7, anchor=f[8], flags=f[9], b18=f[10], b19=f[11]))
    sizes = struct.unpack_from('<%dI' % n, d, 4 + ne * 20)
    return ver, els, sizes


def encode_raw(img):
    """Uncompressed alpha + RGB565 rows padded to 4 bytes: how every official face stores its hands."""
    img = img.convert('RGBA')
    w, h = img.size
    px = list(img.getdata())
    pad = bytes(-(w * 3) % 4)
    return b''.join(b''.join(pack_px(*p) for p in px[y * w:(y + 1) * w]) + pad for y in range(h))


def build(elements):
    """elements: list of dict(type, x, y, anchor, images=[PIL RGBA...]) in file order."""
    n = sum(len(e['images']) for e in elements)
    ne = len(elements)
    head = struct.pack('<HBB', n, ne, 2)
    blobs = [[(encode_raw if e['type'] in HANDS else encode_rle)(im) for im in e['images']] for e in elements]
    off = 4 + ne * 20 + n * 4; idx = 0; recs = b''; sizes = []
    for e, bl in zip(elements, blobs):
        w, h = e['images'][0].size
        recs += struct.pack('<IHHHHHBBBBBB', off, idx, w, h, e['x'], e['y'], len(bl),
                            e['type'] | 0x80, e.get('anchor', 9), 0 if e['type'] in HANDS else 4, e.get('bottom', 0), e.get('left', 0))
        for b in bl:
            sizes.append(len(b)); off += len(b)
        idx += len(bl)
    return head + recs + struct.pack('<%dI' % n, *sizes) + b''.join(b for bl in blobs for b in bl)
