# Bluetooth protocol notes

These notes were observed on a ColorFit Loop (240×284 screen, Bluetooth 5.3, firmware 2.0.4). They come from Bluetooth captures of the author's own watch and from studying how the phone app talks to it, for interoperability only.

## Service

The custom service is `16186f00-…`. All of its characteristics support notify, read and write-without-response.

| Char | Direction | Use |
|---|---|---|
| `6f01` | watch → Mac | protobuf messages from the watch |
| `6f02` | Mac → watch | protobuf messages to the watch |
| `6f04` | both | big-file stream (watch faces) |

## Message framing on 6f01 / 6f02

Messages are sent in four steps:

1. The sender writes the header `00 00 00 00 <n> 00`, where n is the number of chunks.
2. The receiver answers `00 00 01 01` (ready).
3. The sender writes the chunks, each as `<index LE16><data>`.
4. The receiver answers `00 00 01 00` (done).

The payload is a protobuf `SEWear` message. Field 1 is the command id.

## Installing a watch face

### 1. Prepare (command 83)

The Mac sends:

```
SEWear { 1: 83, 7: SEWatchFace { 4: PrepareInfo {
    1: id (string), 2: target size, 3: transfer size, 4: replaceable = true } } }
```

The watch replies with command 83 and `7 { 5 { 1: status } }`. The status values are:

| Value | Meaning |
|---|---|
| 0 | READY |
| 1 | BUSY |
| 2 | DUPLICATED |
| 3 | LOW_STORAGE |
| 4 | LOW_BATTERY |
| 5 | DOWNGRADE |
| 6 | LOW_STORAGE_TO_ASK_DELETE |

### 2. Stream on 6f04

**Data.** The stream is a header, the face file, then a checksum:

```
header (22 bytes) = 00 10 <16 × 00> <file length LE32>
data              = header + file + CRC32(header + file) as LE32   (standard zlib CRC32)
```

**Splitting into pieces and packets.**
- Let `M = MTU − 3`. On macOS this is 509.
- The data is split into pieces of `M × (4000 // M)` bytes at most.
- Each piece is sent as packets:
  - Packet 1 is `01 00 <pieces LE16> <piece index LE16>` + (M−6) data bytes.
  - Packet k ≥ 2 is `<k> 00` + (M−2) data bytes.

**Per piece:**
1. Write `00 00 00 00 <packets> 00` and wait for `00 00 01 01`.
2. Send the packets.
3. Wait for `00 00 01 00`.

If the watch answers `00 00 01 05 <k LE16>`, resend packet k. If no ack comes, resend the whole piece.

## Commands Loop Studio uses

"Tried" means it has run on the author's watch, on firmware 2.0.4.

| Id | Use | Tried |
|---|---|---|
| 32 / 33 | device info / battery | yes |
| 49 | set the clock | no |
| 112 / 113 | list stored health records / read one | yes |
| 162 / 163 | open the photo screen / a tap on it | yes |
| 164 / 165 | turn live readings on / a live reading | yes |
| 178, 180, 181, 182, 183 | show a notification, end a call, read replies, write replies, a reply was chosen | yes |
| 214, 217, 220, 226, 474 | read heart rate, sedentary, alarm, drink and wash settings | yes |
| 215, 218, 221, 227, 475 | write those settings | no |
| 4109 → 4097 | read the watch's own log file | yes |

**Command 115 is never sent.** It tells the watch its health records have been collected, and the phone app would then miss them.

**The log file.** Send `SEWear { 1: 4109 }`. The watch answers with several 4097 messages, `16 { 1 { 1: file name, 2: data, 3: state } }`, where state is 0 start, 1 sending, 2 end. On this watch it is a short text file about sleep detection, with each line padded with zeros. It is a one-time file, not a live log.
