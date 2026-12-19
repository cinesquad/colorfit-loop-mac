# colorfit-loop-mac

Use a **Noise ColorFit Loop** smartwatch with a Mac, with no phone app needed:

- **Custom watch faces.** Design them in Python, then install them over Bluetooth straight from the Mac.
- **Mac remote.** The watch's music screen controls play/pause, next/previous and volume on the Mac. The Find Phone screen switches the +/- buttons between volume and screen brightness.

![Original faces](docs/images/gallery.png)

> **Unofficial.** This project is not made, endorsed or supported by Noise (Nexxbase Marketing Pvt. Ltd.). "Noise" and "ColorFit" are their trademarks, used here only to say which device this works with. It was built through independent interoperability research on a watch the author owns, and it contains no code, firmware, artwork or faces from the vendor. It does not unlock or bypass any paid feature. Use it at your own risk: sending malformed files to a watch can make it misbehave until you restart it.

## How it works

![Pipeline](docs/images/pipeline.png)

1. A face is drawn in Python with Pillow: background, digit images, weekday names and so on.
2. `dial_format.py` packs the pieces into the watch's binary **.dial** format.
3. The Mac connects over Bluetooth LE, asks the watch to prepare for a face (command 83), and then streams the file in acknowledged pieces.
4. The watch installs the face and switches to it.

![Anatomy of a dial file](docs/images/anatomy.png)

Every element (hours, minutes, seconds, date, weekday, AM/PM) is a set of small images plus a position. The watch picks the image that matches the current value. The details are in [docs/DIAL_FORMAT.md](docs/DIAL_FORMAT.md) and [docs/PROTOCOL.md](docs/PROTOCOL.md).

## Setup (macOS)

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
swiftc mediakey.swift -o mediakey     # only needed for the remote
```

- **Phone.** Turn the phone's Bluetooth off, or unpair the watch in the phone app, because the watch talks to one device at a time.
- **Permissions.** The terminal you run this from needs **Bluetooth** permission, and **Accessibility** permission for the media keys.
- **Several watches.** If more than one watch is nearby, pin yours with `export WATCH_ADDRESS=<the address macOS shows for it>`.

## Use

Start the daemon. It keeps one connection to the watch open and does both jobs:

```bash
.venv/bin/python -u watch_daemon.py
```

In another terminal, build a face and queue it for the daemon:

```bash
.venv/bin/python build_classic.py --ticks            # writes faces/classic_ticks.dial
.venv/bin/python build_classic.py --seconds          # writes faces/classic_teal.dial
FACE_NAME=ALEX .venv/bin/python build_classic.py --seconds   # your own name under the time
./send_face.sh faces/classic_ticks.dial
```

The daemon uploads the file (about 40-50 seconds for ~120 KB) and the watch switches to the new face. With the daemon running there is no need to restart the watch between faces.

Without the daemon, a one-off upload is:

```bash
.venv/bin/python -u upload_face.py faces/classic_teal.dial
```

## Faces included

| File | Script | Look |
|---|---|---|
| `faces/classic_ticks.dial` | `build_classic.py --ticks` | Centred layout; seconds as two 9-slot tick meters (tens and ones) |
| `faces/classic_teal.dial` | `build_classic.py --seconds` | Thin one-line time, teal-to-black gradient, seconds, your name |
| `faces/classic.dial` | `build_classic.py` | Pure black, thin time, orange colon |
| `faces/aurora_stack.dial` | `make_faces.py`, then `build_face.py` | Stacked hour/minute over an aurora glow |
| `faces/nebula.dial` | `build_nebula.py` | Full-screen gradient digits on a nebula |

## Lessons learned

- **Align images.** Every image blob must be padded to a multiple of 4 bytes. Without that, the watch silently skips images: the first faces showed only one or two digits.
- **Transparent pixels.** Fully transparent pixels must be stored as `00 00 00`.
- **Never give an element more images than it expects.** A seconds element (type 11) with 60 frames put the watch in a boot loop. What fixed it: on the charger the loop stopped, and installing any normal face from the phone app replaced the bad one. `rescue_face.py <good-id> <bad-id>` is an experimental Mac-side attempt (switch face with command 81, delete with 82). It connected after a boot but got no reply, so don't count on it.
- **A seconds ring is not possible this way.** Both cells of a two-digit element use the same 10 images, so one image can't be the correct ring segment in two places. The tick meters work because each image just means "k", wherever it is drawn.
- **Be patient with acks.** Some pieces take the watch more than 10 seconds to acknowledge. Resending a piece before the late ack arrives confused the watch and left its screen blank, so the uploader now waits up to 30 seconds.
- **One connection.** Opening a second Bluetooth connection while another one is open confused the watch until it was restarted. Keeping one connection in `watch_daemon.py` fixed that.

## Files

| File | What it does |
|---|---|
| `watch_daemon.py` | Persistent connection: remote plus the `faces/inbox/` installer |
| `mac_remote.py` | Watch buttons to Mac media keys, volume and brightness |
| `upload_face.py` | Prepare (command 83) and big-file stream on characteristic 6f04 |
| `dial_format.py` | Reads and writes the .dial format, including the RLE image codec |
| `build_*.py`, `make_faces.py` | Face designs |
| `rescue_face.py` | Experimental boot-loop recovery attempt (unverified) |
| `query_watch.py` | Read-only queries of watch settings and info |
| `mediakey.swift` | Tiny helper that presses Mac media keys |

## License

MIT. See [LICENSE](LICENSE).
