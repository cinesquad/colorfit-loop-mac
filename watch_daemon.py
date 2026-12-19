"""One always-on connection to the ColorFit Loop:
  * Mac remote (music screen -> media keys, volume/brightness) from mac_remote.py
  * watch-face installer: drop a .dial file into faces/inbox/ and it is uploaded
    over the same connection (no reconnect, no watch restart).

  .venv/bin/python -u watch_daemon.py
  ./send_face.sh faces/classic.dial
"""
import asyncio
import os
import shutil
from datetime import datetime
from pathlib import Path

from bleak import BleakClient, BleakScanner

WATCH_ADDRESS = os.environ.get("WATCH_ADDRESS", "").upper()  # optional: pin one watch

import mac_remote as m
from upload_face import CH4, Uploader

HERE = Path(__file__).parent
INBOX = HERE / "faces" / "inbox"
DONE = HERE / "faces" / "installed"


class Daemon(Uploader):
    async def handle(self, msg):
        mid = m.pb_fields(msg).get(1, [None])[0]
        if mid == 83:                      # watch-face replies go to the installer
            self.msgs.put_nowait(msg)
        else:
            await m.Remote.handle(self, msg)

    async def inbox(self):
        INBOX.mkdir(parents=True, exist_ok=True); DONE.mkdir(parents=True, exist_ok=True)
        while self.c.is_connected:
            for f in sorted(INBOX.glob("*.dial")):
                ts = datetime.now().strftime("%H:%M:%S")
                print(f"\n{ts}  new face: {f.name}")
                try:
                    ok = await self.install(f.read_bytes())
                except Exception as e:  # noqa: BLE001
                    ok = False
                    print(f"   upload failed: {e}")
                dest = DONE / f"{datetime.now():%m%d-%H%M%S}-{f.name}"
                shutil.move(str(f), dest) if ok else f.rename(f.with_suffix(".failed"))
                print(f"   {'installed' if ok else 'FAILED (renamed .failed)'}\n")
            await asyncio.sleep(2)

    async def run(self):
        await self.c.start_notify(m.CH1, self.on_ch1)
        await self.c.start_notify(m.CH2, self.on_ch2)
        await self.c.start_notify(CH4, self.on_ch4)
        print("Ready. Remote is on; drop .dial files into faces/inbox/ to install them.\n")
        tasks = [asyncio.create_task(self.pump()), asyncio.create_task(self.inbox())]
        await self.show()
        while self.c.is_connected:
            await asyncio.sleep(1)
        for t in tasks:
            t.cancel()


async def main():
    while True:
        dev = await BleakScanner.find_device_by_filter(
            lambda d, a: "colorfit" in (a.local_name or d.name or "").lower()
            or (WATCH_ADDRESS and d.address.upper() == WATCH_ADDRESS), timeout=15)
        if not dev:
            print("watch not found (phone Bluetooth off? if it stays like this, restart the watch once)")
            continue
        print(f"Connecting to {dev.name} ...")
        try:
            async with BleakClient(dev) as c:
                await Daemon(c).run()
        except Exception as e:  # noqa: BLE001
            print(f"disconnected: {e} - reconnecting")
        await asyncio.sleep(1)


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
