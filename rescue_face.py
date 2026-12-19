"""Get the watch out of a boot loop caused by a bad face: the moment it connects,
switch to a known-good face (cmd 81) and delete the bad one (cmd 82)."""
import asyncio
import sys

from bleak import BleakClient, BleakScanner

import mac_remote as m

GOOD, BAD = sys.argv[1], sys.argv[2]


def face_cmd(cmd, fid):
    return m.pb_int(1, cmd) + m.pb_bytes(7, m.pb_bytes(2, fid.encode()))


async def attempt():
    dev = await BleakScanner.find_device_by_filter(
        lambda d, a: "colorfit" in (a.local_name or d.name or "").lower(), timeout=30)
    if not dev:
        print("scanning..."); return False
    try:
        async with BleakClient(dev, timeout=25) as c:
            r = m.Remote(c)
            await c.start_notify(m.CH2, lambda _, d: r.ch2.put_nowait(bytes(d)))
            await c.start_notify(m.CH1, lambda _, d: None)
            print("connected - sending set-current", GOOD)
            await r.send(face_cmd(81, GOOD))
            print("sending delete", BAD)
            await r.send(face_cmd(82, BAD))
            await asyncio.sleep(2)
            print("sent both")
            return True
    except Exception as e:  # noqa: BLE001
        print("lost connection:", type(e).__name__, e)
        return False


async def main():
    ok = 0
    while ok < 3:            # repeat a few times to be sure it landed
        if await attempt():
            ok += 1
        await asyncio.sleep(1)
    print("done")

asyncio.run(main())
