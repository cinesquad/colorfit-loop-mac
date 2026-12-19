"""Get the watch out of a boot loop caused by a bad face. The watch still connects
for a few seconds after each boot: list faces (cmd 80), switch to a good face (81)
and delete the bad one (82), printing every reply.
usage: rescue_face.py <good-id> <bad-id>"""
import asyncio
import os
import sys
import time

from bleak import BleakClient, BleakScanner

import mac_remote as m
from upload_face import Uploader

GOOD, BAD = sys.argv[1], sys.argv[2]
T0 = time.time()


def log(*a):
    print(f"{time.time() - T0:6.1f}s", *a, flush=True)


def face_cmd(cmd, fid=None):
    body = m.pb_bytes(2, fid.encode()) if fid else b""
    return m.pb_int(1, cmd) + m.pb_bytes(7, body)


async def attempt():
    dev = await BleakScanner.find_device_by_filter(
        lambda d, a: "colorfit" in (a.local_name or d.name or "").lower() or (os.environ.get("WATCH_ADDRESS", "").upper() == d.address.upper()), timeout=30)
    if not dev:
        log("scanning..."); return False
    try:
        async with BleakClient(dev, timeout=25) as c:
            t = time.time(); log("connected")
            r = Uploader(c)
            await c.start_notify(m.CH1, r.on_ch1)
            await c.start_notify(m.CH2, r.on_ch2)
            asyncio.create_task(r.pump())
            await r.send(face_cmd(82, BAD)); log("delete sent"); await r.wait_msg(82, 4)
            await r.send(face_cmd(81, GOOD)); log("set-current sent"); await r.wait_msg(81, 4)
            await r.send(face_cmd(80)); log("list sent"); await r.wait_msg(80, 5)
            while c.is_connected:
                await asyncio.sleep(0.5)
            log(f"disconnected after {time.time() - t:.1f}s")
    except Exception as e:  # noqa: BLE001
        log("lost connection:", type(e).__name__, e)
    return False


async def main():
    for _ in range(6):
        await attempt()
        await asyncio.sleep(1)

asyncio.run(main())
