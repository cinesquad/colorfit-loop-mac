"""Upload a watch-face (.dial) file from the Mac to the ColorFit Loop.

  .venv/bin/python -u upload_face.py faces/aurora_stack.dial

Flow (from the NoiseFit / zhapp SDK):
  1. SEWear{1:83, 7:{4:{1:id, 2:size, 3:size, 4:true}}} on 6f02 -> watch answers id 83 with status (0 = READY)
  2. big-data stream on 6f04: 22-byte header (type 16 = watch face, LE32 size) + file + CRC32,
     sent in ~4000-byte pieces; per piece: write 00 00 00 00 <n> 00, wait 00 00 01 01,
     send n packets, wait 00 00 01 00 (00 00 01 05 <k> = resend packet k).
"""
import asyncio
import os
import sys
import time
import zlib

from bleak import BleakClient, BleakScanner

WATCH_ADDRESS = os.environ.get("WATCH_ADDRESS", "").upper()  # optional: pin one watch

import mac_remote as m

CH4 = "16186f04-0000-1000-8000-00807f9b34fb"
STATUS = {0: "READY", 1: "BUSY", 2: "DUPLICATED", 3: "LOW_STORAGE", 4: "LOW_BATTERY",
          5: "DOWNGRADE", 6: "LOW_STORAGE_TO_ASK_DELETE"}


def dump(b, ind="  "):
    out = []
    for k, vs in m.pb_fields(b).items():
        for v in vs:
            if isinstance(v, bytes):
                try:
                    sub = m.pb_fields(v)
                    if sub and len(v) > 1:
                        out.append(f"{ind}{k}: {{"); out += dump(v, ind + "  "); out.append(f"{ind}}}"); continue
                except Exception:  # noqa: BLE001
                    pass
                out.append(f"{ind}{k}: {v!r}")
            else:
                out.append(f"{ind}{k}: {v}")
    return out


class Uploader(m.Remote):
    def __init__(self, c):
        super().__init__(c)
        self.ch4: asyncio.Queue = asyncio.Queue()
        self.msgs: asyncio.Queue = asyncio.Queue()

    async def handle(self, msg):  # every complete SEWear message from the watch
        mid = m.pb_fields(msg).get(1, [None])[0]
        print(f"  <- watch message id={mid}")
        for line in dump(msg, "     "):
            print(line)
        self.msgs.put_nowait(msg)

    def on_ch4(self, _, data):
        self.ch4.put_nowait(bytes(data))

    async def pump(self):
        while self.c.is_connected:
            data = await self.events.get()
            if data[:4] == b"\x00\x00\x00\x00" and len(data) >= 6:
                self.rx = {"count": int.from_bytes(data[4:6], "little"), "chunks": {}}
                await self.c.write_gatt_char(m.CH1, m.READY, response=False)
                continue
            if not self.rx["count"]:
                continue
            self.rx["chunks"][int.from_bytes(data[:2], "little")] = data[2:]
            if len(self.rx["chunks"]) >= self.rx["count"]:
                await self.c.write_gatt_char(m.CH1, m.DONE_RX, response=False)
                msg = b"".join(self.rx["chunks"][k] for k in sorted(self.rx["chunks"]))
                self.rx["count"] = 0
                await self.handle(msg)

    async def wait_msg(self, mid, timeout):
        end = asyncio.get_running_loop().time() + timeout
        while True:
            left = end - asyncio.get_running_loop().time()
            if left <= 0:
                return None
            try:
                msg = await asyncio.wait_for(self.msgs.get(), left)
            except asyncio.TimeoutError:
                return None
            if m.pb_fields(msg).get(1, [None])[0] == mid:
                return msg

    async def ch4_wait(self, want, timeout=20):
        """Wait for 00 00 01 <want>; returns ('ok',) or ('lost', k) or None."""
        end = asyncio.get_running_loop().time() + timeout
        while True:
            left = end - asyncio.get_running_loop().time()
            if left <= 0:
                return None
            try:
                d = await asyncio.wait_for(self.ch4.get(), left)
            except asyncio.TimeoutError:
                return None
            if d[:3] == b"\x00\x00\x01":
                if d[3] == want:
                    return ("ok",)
                if d[3] == 5 and len(d) >= 6:
                    return ("lost", int.from_bytes(d[4:6], "little"))
            print(f"   [6f04] {d.hex(' ')}")

    async def upload(self, blob: bytes):
        M = (self.c.mtu_size or 23) - 3          # max ATT write payload
        hdr = bytes([0, 16]) + bytes(16) + len(blob).to_bytes(4, "little")
        data = hdr + blob
        data += zlib.crc32(data).to_bytes(4, "little")
        first = M - 6                             # data bytes in packet 1 of a piece
        other = M - 2                             # data bytes in packets 2..n
        max_pack = 4000 // M
        piece_len = first + (max_pack - 1) * other
        pieces = (len(data) + piece_len - 1) // piece_len
        print(f"  MTU payload {M}, {len(data)} bytes -> {pieces} pieces x {max_pack} packets")
        t0 = time.time()
        for p in range(1, pieces + 1):
            chunk = data[(p - 1) * piece_len: p * piece_len]
            pkts = [bytes([1, 0]) + pieces.to_bytes(2, "little") + p.to_bytes(2, "little") + chunk[:first]]
            rest = chunk[first:]
            for i in range(0, len(rest), other):
                pkts.append(bytes([len(pkts) + 1, 0]) + rest[i:i + other])
            for attempt in range(4):
                while not self.ch4.empty():
                    self.ch4.get_nowait()
                await self.c.write_gatt_char(CH4, bytes([0, 0, 0, 0, len(pkts), 0]), response=False)
                if not await self.ch4_wait(1, 15):
                    print(f"   piece {p}: no READY, retry"); continue
                for pk in pkts:
                    await self.c.write_gatt_char(CH4, pk, response=False)
                    await asyncio.sleep(0.005)
                ok = False
                while True:
                    r = await self.ch4_wait(0, 30)
                    if r is None:
                        break
                    if r[0] == "ok":
                        ok = True; break
                    print(f"   resend packet {r[1]} of piece {p}")
                    await self.c.write_gatt_char(CH4, pkts[r[1] - 1], response=False)
                if ok:
                    break
                print(f"   piece {p}: no ack, resending piece")
            else:
                raise RuntimeError(f"watch stopped answering at piece {p}")
            pct = 100 * p // pieces
            if getattr(self, "on_progress", None):
                self.on_progress(p, pieces)
            print(f"\r  uploading {pct:3d}%  ({p}/{pieces})", end="", flush=True)
        print(f"\n  sent in {time.time() - t0:.1f}s")

    async def go(self, blob: bytes):
        await self.c.start_notify(m.CH1, self.on_ch1)
        await self.c.start_notify(m.CH2, self.on_ch2)
        await self.c.start_notify(CH4, self.on_ch4)
        asyncio.create_task(self.pump())
        await self.install(blob)
        await asyncio.sleep(12)

    async def install(self, blob: bytes) -> bool:
        """Prepare + stream one face over an already-open connection."""
        face_id = str(int(time.time()) % 100000000)
        prep = m.pb_bytes(4, m.pb_bytes(1, face_id.encode()) + m.pb_int(2, len(blob))
                          + m.pb_int(3, len(blob)) + m.pb_int(4, 1))
        print(f"-> prepare watch face id={face_id} size={len(blob)}")
        await self.send(m.pb_int(1, 83) + m.pb_bytes(7, prep))
        reply = await self.wait_msg(83, 10)
        if not reply:
            print("no answer to prepare (83) - stopping, nothing was sent")
            return False
        try:
            wf = m.pb_fields(reply)[7][0]
            res = m.pb_fields(m.pb_fields(wf)[5][0])
            st = res.get(1, [0])[0]
        except (KeyError, IndexError):
            st = None
        print(f"   prepare status: {STATUS.get(st, st)}")
        if st != 0:
            print("watch is not READY - stopping, nothing was sent")
            return False
        await self.upload(blob)
        print("face sent - the watch installs it now")
        return True


async def main(path):
    blob = open(path, "rb").read()
    dev = await BleakScanner.find_device_by_filter(
        lambda d, a: "colorfit" in (a.local_name or d.name or "").lower() or (WATCH_ADDRESS and d.address.upper() == WATCH_ADDRESS), timeout=40)
    if not dev:
        print("watch not found - turn the phone's Bluetooth off and retry")
        return
    print(f"Connecting to {dev.name} ...")
    async with BleakClient(dev) as c:
        print(f"connected, mtu={c.mtu_size}")
        await Uploader(c).go(blob)
    print("done")


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1]))
