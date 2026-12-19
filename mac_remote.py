"""Use a Noise ColorFit Loop as a remote for the Mac.

Watch button (Music screen / Find Phone)  ->  Mac action
  Play / Pause                            ->  play/pause media key
  Next / Previous                         ->  next / previous track
  Volume + / -                            ->  Mac volume + / -   (or brightness, see below)
  Find Phone (start)                      ->  switch the +/- buttons between VOLUME and BRIGHTNESS

The current mode is shown on the watch's music screen as the song title.

Protocol (read from the NoiseFit app, com.zhapp.ble):
  watch->Mac on 16186f01: header 00 00 00 00 <n LE16>, Mac acks 00 00 01 01 00 00,
      n chunks <idx LE16><data>, Mac acks 00 00 01 00 00 00; data = SEWear protobuf.
  Mac->watch on 16186f02: header 00 00 00 00 <n LE16>, watch acks 00 00 01 01 00 00,
      Mac sends n chunks <idx LE16><data>, watch replies 00 00 01 03 00 00.
  SEWear: 1=id, 12=microFunction, 14=music.  Ids: 160 find phone, 192 watch asks
  for music info, 193 music button, 195 Mac sends music info.

Usage: .venv/bin/python mac_remote.py [name-or-address]
Needs: phone Bluetooth off (the watch talks to one device at a time), and
Accessibility permission for the app running it (for media/brightness keys).
"""
import asyncio
import subprocess
import sys
from datetime import datetime
from pathlib import Path

from bleak import BleakClient, BleakScanner

CH1 = "16186f01-0000-1000-8000-00807f9b34fb"   # watch -> Mac
CH2 = "16186f02-0000-1000-8000-00807f9b34fb"   # Mac -> watch
READY = bytes([0, 0, 1, 1, 0, 0])
DONE_RX = bytes([0, 0, 1, 0, 0, 0])
MEDIAKEY = str(Path(__file__).with_name("mediakey"))
DEBUG = "--debug" in sys.argv
MUSIC = {1: "PLAY", 2: "PAUSE", 3: "PREV", 4: "NEXT", 5: "VOLUME_UP", 6: "VOLUME_DOWN"}


# ---------- tiny protobuf helpers ----------
def varint_dec(b, i):
    n = s = 0
    while True:
        c = b[i]; i += 1
        n |= (c & 0x7F) << s; s += 7
        if c < 0x80:
            return n, i


def pb_fields(b):
    out, i = {}, 0
    while i < len(b):
        key, i = varint_dec(b, i)
        num, wt = key >> 3, key & 7
        if wt == 0:
            v, i = varint_dec(b, i)
        elif wt == 2:
            ln, i = varint_dec(b, i); v = b[i:i + ln]; i += ln
        elif wt == 5:
            v = b[i:i + 4]; i += 4
        elif wt == 1:
            v = b[i:i + 8]; i += 8
        else:
            break
        out.setdefault(num, []).append(v)
    return out


def varint_enc(n):
    out = bytearray()
    while True:
        b = n & 0x7F; n >>= 7
        out.append(b | (0x80 if n else 0))
        if not n:
            return bytes(out)


def pb_int(field, v):
    return varint_enc(field << 3) + varint_enc(v)


def pb_bytes(field, v: bytes):
    return varint_enc(field << 3 | 2) + varint_enc(len(v)) + v


def music_info(title: str, playing: bool, volume: int) -> bytes:
    info = (pb_int(1, 2 if playing else 3) + pb_bytes(2, title.encode())
            + pb_int(5, volume) + pb_int(6, 100))
    return pb_int(1, 195) + pb_bytes(14, pb_bytes(1, info))


# ---------- Mac actions ----------
def key(name):
    subprocess.run([MEDIAKEY, name], check=False)


def mac_volume() -> int:
    r = subprocess.run(["osascript", "-e", "output volume of (get volume settings)"],
                       capture_output=True, text=True)
    try:
        return int(r.stdout.strip())
    except ValueError:
        return 50


class Remote:
    def __init__(self, client: BleakClient):
        self.c = client
        self.mode = "VOLUME"
        self.playing = False
        self.rx = {"count": 0, "chunks": {}}
        self.events: asyncio.Queue = asyncio.Queue()
        self.ch2: asyncio.Queue = asyncio.Queue()
        self.send_lock = asyncio.Lock()

    async def send(self, msg: bytes):
        """Send one SEWear message to the watch on 16186f02."""
        async with self.send_lock:
            chunk = max(20, (self.c.mtu_size or 23) - 3 - 2)
            parts = [msg[i:i + chunk] for i in range(0, len(msg), chunk)]
            while not self.ch2.empty():
                self.ch2.get_nowait()
            await self.c.write_gatt_char(CH2, bytes([0, 0, 0, 0, len(parts), 0]), response=False)
            try:
                while (await asyncio.wait_for(self.ch2.get(), 3)) != READY:
                    pass
            except asyncio.TimeoutError:
                print("   (watch did not say ready)")
                return
            for i, p in enumerate(parts, 1):
                await self.c.write_gatt_char(CH2, i.to_bytes(2, "little") + p, response=False)
            try:
                await asyncio.wait_for(self.ch2.get(), 3)
            except asyncio.TimeoutError:
                pass

    async def show(self):
        await self.send(music_info(f"Mac: {self.mode}", self.playing, mac_volume()))

    async def handle(self, msg: bytes):
        f = pb_fields(msg)
        mid = f.get(1, [None])[0]
        ts = datetime.now().strftime("%H:%M:%S")
        if mid == 192:
            print(f"{ts}  watch opened Music screen")
            await self.show()
        elif mid == 193 and 14 in f:
            cmd = MUSIC.get(pb_fields(f[14][0]).get(2, [0])[0])
            if cmd in ("PLAY", "PAUSE"):
                key("play"); self.playing = cmd == "PLAY"
            elif cmd == "NEXT":
                key("next")
            elif cmd == "PREV":
                key("prev")
            elif cmd in ("VOLUME_UP", "VOLUME_DOWN"):
                up = cmd == "VOLUME_UP"
                if self.mode == "VOLUME":
                    key("volup" if up else "voldown")
                else:
                    key("brightup" if up else "brightdown")
            print(f"{ts}  {cmd:12} -> {self.mode if cmd and cmd.startswith('VOLUME') else 'media key'}")
            await self.show()
        elif mid == 160 and 12 in f:
            if pb_fields(f[12][0]).get(1, [0])[0] == 0:  # find-phone started
                self.mode = "BRIGHTNESS" if self.mode == "VOLUME" else "VOLUME"
                print(f"{ts}  Find Phone -> +/- now controls {self.mode}")
                await self.show()
        elif mid != 195:  # 195 = watch's reply to our music info
            print(f"{ts}  id={mid} (ignored)")

    def on_ch1(self, _, data: bytearray):
        if DEBUG:
            print(f"   [rx 6f01] {bytes(data).hex(' ')}")
        self.events.put_nowait(bytes(data))

    def on_ch2(self, _, data: bytearray):
        if DEBUG:
            print(f"   [rx 6f02] {bytes(data).hex(' ')}")
        self.ch2.put_nowait(bytes(data))

    async def run(self):
        await self.c.start_notify(CH1, self.on_ch1)
        await self.c.start_notify(CH2, self.on_ch2)
        print("Ready. Music screen: play/pause, next/prev, +/-.  Find Phone: switch VOLUME/BRIGHTNESS.\n")
        await self.show()
        while self.c.is_connected:
            data = await self.events.get()
            if data[:4] == b"\x00\x00\x00\x00" and len(data) >= 6:
                self.rx = {"count": int.from_bytes(data[4:6], "little"), "chunks": {}}
                await self.c.write_gatt_char(CH1, READY, response=False)
                continue
            if not self.rx["count"]:
                continue
            self.rx["chunks"][int.from_bytes(data[:2], "little")] = data[2:]
            if len(self.rx["chunks"]) >= self.rx["count"]:
                await self.c.write_gatt_char(CH1, DONE_RX, response=False)
                msg = b"".join(self.rx["chunks"][k] for k in sorted(self.rx["chunks"]))
                self.rx["count"] = 0
                asyncio.create_task(self.handle(msg))


async def main(target: str):
    while True:
        dev = await BleakScanner.find_device_by_filter(
            lambda d, a: target.lower() in (a.local_name or d.name or "").lower()
            or d.address.lower() == target.lower(), timeout=15)
        if not dev:
            print("watch not found (is the phone's Bluetooth off?) - retrying")
            continue
        print(f"Connecting to {dev.name} ...")
        try:
            async with BleakClient(dev) as c:
                await Remote(c).run()
        except Exception as e:  # noqa: BLE001
            print(f"disconnected: {e} - reconnecting")
        await asyncio.sleep(2)


if __name__ == "__main__":
    try:
        args = [a for a in sys.argv[1:] if a != "--debug"]
        asyncio.run(main(args[0] if args else "ColorFit Loop"))
    except KeyboardInterrupt:
        pass
