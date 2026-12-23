# .dial file format (as used by this watch)

All numbers are little-endian.

## Layout

```
u16 imageCount, u8 elementCount, u8 version (= 2)
elementCount × element (20 bytes)
imageCount × u32 image size
image data
```

## Element (20 bytes)

| Bytes | Field |
|---|---|
| u32 | offset of its first image in the image data |
| u16 | index of its first image |
| u16 w, u16 h | cell size |
| u16 x, u16 y | position on the 240×284 screen |
| u8 | number of images |
| u8 | type, with `0x80` set if the element has alpha |
| u8 | anchor: 9 left, 10 centred on `x`, 0 for the preview |
| u8 | 4 for compressed images, 0 for raw images (hands) |
| u8, u8 | hands only: distance of the pivot from the bottom and from the left of the image; otherwise 0 |

## Element types

| Type | Meaning | Images |
|---|---|---|
| 1 | preview shown in the face list (164×191) | 1 |
| 2 | background (240×284) | 1 |
| 3, 4, 5 | hour, minute and second hand, pointing up; `x`, `y` is the pivot on the screen | 1 |
| 8 | day of month, two digits | 10 |
| 9 | hour, two digits | 10 |
| 10 | minute, two digits | 10 |
| 11 | second, two digits (works on the watch, though the vendor SDK never writes it) | 10 |
| 12 | AM / PM | 2 |
| 13 | weekday, Sunday first | 7 |
| 14 | steps, centred on `x` | 10 |
| 15 | heart rate, centred on `x` | 10 |
| 24 | battery picture: 0, 20, 40, 60, 80, 100% | 6 |

All of these have run on the watch. **Use exactly this many images.** A wrong count can put the watch in a boot loop. The hands have only been tried with the pivot in the middle of the screen (120, 142).

Two-digit elements draw the tens digit at `x` and the ones digit at `x + w`.

## Image encoding

Hands are stored raw: rows of 3-byte pixels, as described below, with each row padded to 4 bytes. Every other image is compressed:

**Row table.** An image starts with `h` row entries, each a u32 equal to `offset | (length << 21)`. The row data follows the table.

**Row data.** Each row is a series of control bytes:
- A byte `c ≥ 0x80` means: repeat the next pixel `c & 0x7F` times.
- A byte `c < 0x80` means: `c` literal pixels follow.

**Pixels.** Each pixel is 3 bytes: alpha, then RGB565 big-endian. Fully transparent pixels are written as `00 00 00`.

**Padding.** Each image blob is padded with zeros to a multiple of 4 bytes. The watch skips images that are not aligned.
