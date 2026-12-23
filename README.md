# colorfit-loop-mac

Use a **Noise ColorFit Loop** smartwatch with a Mac, with no phone app needed:

- **Custom watch faces.** Design them in the browser or in Python, then install them over Bluetooth straight from the Mac.
- **Loop Studio.** A local web page to design faces (analog, digital and live data), see your steps, heart rate and sleep, and use the watch as a remote for the Mac.
- **Mac remote.** The watch's music screen controls play/pause, next/previous and volume on the Mac. The Find Phone screen switches the +/- buttons between volume and screen brightness.

![Loop Studio, the Watchfaces page](docs/images/studio_library.png)

> **Unofficial.** This project is not made, endorsed or supported by Noise (Nexxbase Marketing Pvt. Ltd.). "Noise" and "ColorFit" are their trademarks, used here only to say which device this works with. It was built through independent interoperability research on a watch the author owns, and it contains no code, firmware, artwork or faces from the vendor. It does not unlock or bypass any paid feature.

## Safety notice

**An experiment for learning, used at your own risk.** There is no warranty, and using it may affect yours.

- **Your own watch only.** Do not connect to a watch that is not yours.
- **It can go wrong.** A malformed face can blank the screen or put the watch in a boot loop. Loop Studio refuses any face element that has not already run on the author's watch. The separate Python scripts do not check this, so take care with them.
- **One model, one firmware.** Tested on a single ColorFit Loop with firmware 2.0.4. Other models and versions may behave differently.
- **No firmware flashing.** This project does not modify, patch or install firmware, and will not. A bad flash could ruin the watch for good, and there is no known way to recover it.
- **Not a medical device.** Health numbers are what the watch reports. Do not make health decisions from them.
- **Your data stays with you.** Loop Studio answers only on `127.0.0.1` and uploads nothing. Health history and watch logs are saved unencrypted in `data/`, which git ignores. Do not share that folder: it holds personal health data, and logs may name your device.

## How it works

![Pipeline](docs/images/pipeline.png)

1. A face is drawn in Loop Studio, or in Python with Pillow: background, hands or digit images, weekday names and so on.
2. `dial_format.py` packs the pieces into the watch's binary **.dial** format.
3. The Mac connects over Bluetooth LE, asks the watch to prepare for a face (command 83), and then streams the file in acknowledged pieces.
4. The watch installs the face and switches to it.

![Anatomy of a dial file](docs/images/anatomy.png)

Every element (time, date, steps, heart rate, battery) is a set of small images plus a position. The watch picks the image that matches the current value, or turns the image if it is a hand. The details are in [docs/DIAL_FORMAT.md](docs/DIAL_FORMAT.md) and [docs/PROTOCOL.md](docs/PROTOCOL.md).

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
./send_face.sh faces/vitals.dial
```

The daemon uploads the file (usually 10 to 50 seconds) and the watch switches to the new face. With the daemon running there is no need to restart the watch between faces.

Without the daemon, a one-off upload is:

```bash
.venv/bin/python -u upload_face.py faces/loop_classic.dial
```

## Loop Studio

```bash
.venv/bin/python -u watch_app.py              # then open http://127.0.0.1:8765
.venv/bin/python -u watch_app.py --no-watch   # design faces without a watch
```

Stop `watch_daemon.py` first, because only one program can hold the connection.

![Making an analog face in the studio](docs/images/studio_editor.png)

| Tab | What it does |
|---|---|
| Home, Fitness, Challenges | Steps, heart rate, blood oxygen, stress and sleep, read from the watch |
| Watchfaces | A library of ready faces, and a studio to make your own from a dial, hands, data and photos |
| Device | Live activity, watch details, a one-click copy of the watch's own log, a panel of Mac buttons on the watch, reminders and alarms |

Setting the clock and saving heart rate, reminder or alarm settings have **not been tried on a real watch yet**.

## The face library

Loop Studio comes with 28 faces. The numbers shown are samples; on the watch they are your own.

![The 28 faces in the library](docs/images/gallery.png)

Eight of them are also here as ready files, to install without the page:

| File | Look |
|---|---|
| `faces/loop_classic.dial` | Teal sunray dial with hands and a date window |
| `faces/three_register.dial` | Graphite dial with steps, heart rate and battery in small registers |
| `faces/full_frame.dial` | Black edge-to-edge dial with hands and live data |
| `faces/salon.dial` | Cream enamel dial with Roman numerals |
| `faces/deep_forty.dial` | Blue diver-style dial |
| `faces/vitals.dial` | Digital time over steps and heart rate cards |
| `faces/orbit.dial` | Heart rate inside a glowing ring |
| `faces/quiet.dial` | Only the time and date, on black |

All of them pass Loop Studio's checks and use only element types that have run on the watch, but not every design has been installed on one yet.

The first faces of this project can still be built with `build_classic.py`, `build_nebula.py`, and `make_faces.py` followed by `build_face.py`.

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
| `watch_app.py`, `web/` | Loop Studio: the local server and its page |
| `face_builder.py` | Checks a face from the page and builds the .dial file |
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
