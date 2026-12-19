"""Ask the watch for its device info, app list and widget lists (read-only
queries, the same ones the NoiseFit app sends) and dump the decoded replies.

Usage: .venv/bin/python query_watch.py   (phone Bluetooth off)
Output also saved to watch_info.txt
"""
import asyncio
import sys

from bleak import BleakClient, BleakScanner

import mac_remote as m

QUERIES = {32: "DEVICE_INFO", 167: "WIDGET_LIST", 169: "APPLICATION_LIST", 172: "QUICK_WIDGET_LIST"}
PROBE = {25: "ClassicBleConnectStatus", 33: "DeviceBattery", 34: "DisconnectReason", 50: "WorldClockList",
         65: "LanguageList", 70: "UserProfile", 96: "SportStatus", 174: "SportTypeIconList",
         181: "ShortReplyData", 184: "ContactList", 186: "CollectContactList", 188: "EmergencyContacts",
         208: "WristScreen", 211: "EventInfoList", 214: "HeartRateMonitor", 217: "SedentaryReminder",
         220: "ClockInfoList", 223: "MedicationReminder", 226: "DrinkWaterReminder", 229: "DoNotDisturb",
         232: "VibrationIntensity", 235: "PowerSaving", 238: "OverlayScreen", 241: "ScreenDisplay",
         244: "PhysiologicalCycle", 247: "ScreenSetting", 250: "SimpleSetting", 251: "RapidEyeMovement",
         254: "MotionRecognition", 416: "SportTypeOtherList", 418: "SportWidgetSortList",
         469: "StockSymbolList", 471: "HaveMealsReminder", 474: "WashHandReminder",
         477: "ContinuousTemperature", 480: "ClassicBluetoothState", 483: "SchoolMode",
         486: "ScheduleReminder", 489: "SleepMode", 492: "PressureMode", 495: "NotificationSettings",
         498: "ContinuousSpO2", 501: "FindWearSettings", 504: "ExamReminder", 507: "CallModeSettings",
         510: "SleepReminder", 724: "CustomizeSet", 727: "VibrationDuration", 730: "RealTimeHRConfig",
         734: "BreathingLight", 752: "SPO2Monitor", 755: "StressMonitor", 758: "BRMonitor",
         762: "HRMonitor", 766: "LowPowerReminder", 768: "DataMeasureFrequency", 772: "SportHRMonitor",
         779: "SleepState", 780: "SleepConfig"}
if "--probe" in sys.argv:
    QUERIES = PROBE
APPS = ("SPORT_WORKOUTS SPORT_RECORD ACTIVITY HEART_RATE SLEEP SPO2 ALARM REMINDERS STOPWATCH TIMER "
        "MUSIC WEATHER BREATHE NOTIFICATION FIND_PHONE SETTINGS MENSTRUAL_CYCLE STRESS WORLD_CLOCK "
        "STOCKS AIR_PRESSURE COMPASS ECG TEMPERATURE PHONE CONTACTS FREQUENT_CONTACTS PHOTOGRAPH "
        "DIALPAD CALL_RECORDS FLASHLIGHT").split()
out_lines = []


LOGFILE = "watch_probe.txt" if "--probe" in sys.argv else "watch_info.txt"
open(LOGFILE, "w").close()


def log(s=""):
    print(s)
    out_lines.append(s)
    with open(LOGFILE, "a") as fh:
        fh.write(s + "\n")


def dump(b: bytes, depth=0):
    pad = "  " * depth
    try:
        f = m.pb_fields(b)
    except Exception:  # noqa: BLE001
        log(f"{pad}<raw {b.hex(' ')}>")
        return
    for num, vals in f.items():
        for v in vals:
            if isinstance(v, int):
                log(f"{pad}{num}: {v}")
            elif isinstance(v, (bytes, bytearray)):
                txt = v.decode("utf-8", "ignore")
                nested_ok = False
                if v and not (txt.isprintable() and len(txt) == len(v)):
                    try:
                        m.pb_fields(v); nested_ok = True
                    except Exception:  # noqa: BLE001
                        pass
                if nested_ok:
                    log(f"{pad}{num}: {{")
                    dump(v, depth + 1)
                    log(f"{pad}}}")
                else:
                    log(f"{pad}{num}: '{txt}'" if txt.isprintable() and v else f"{pad}{num}: {v.hex(' ')}")


async def main():
    dev = await BleakScanner.find_device_by_filter(
        lambda d, a: "colorfit loop" in (a.local_name or d.name or "").lower(), timeout=20)
    if not dev:
        sys.exit("watch not found (phone Bluetooth off?)")
    async with BleakClient(dev) as c:
        r = m.Remote(c)
        replies: asyncio.Queue = asyncio.Queue()

        async def handle(msg):
            await replies.put(msg)
        r.handle = handle
        await c.start_notify(m.CH1, r.on_ch1)
        await c.start_notify(m.CH2, r.on_ch2)

        async def pump():
            while True:
                data = await r.events.get()
                if data[:4] == b"\x00\x00\x00\x00" and len(data) >= 6:
                    r.rx = {"count": int.from_bytes(data[4:6], "little"), "chunks": {}}
                    await c.write_gatt_char(m.CH1, m.READY, response=False)
                    continue
                if not r.rx["count"]:
                    continue
                r.rx["chunks"][int.from_bytes(data[:2], "little")] = data[2:]
                if len(r.rx["chunks"]) >= r.rx["count"]:
                    await c.write_gatt_char(m.CH1, m.DONE_RX, response=False)
                    msg = b"".join(r.rx["chunks"][k] for k in sorted(r.rx["chunks"]))
                    r.rx["count"] = 0
                    await replies.put(msg)
        pump_task = asyncio.create_task(pump())

        for qid, name in QUERIES.items():
            log(f"\n===== {name} (id {qid}) =====")
            try:
                await asyncio.wait_for(r.send(m.pb_int(1, qid)), 5)
            except asyncio.TimeoutError:
                log("   (send timed out)")
                r.send_lock = asyncio.Lock()
                continue
            end = asyncio.get_running_loop().time() + (3 if "--probe" in sys.argv else 6)
            while True:
                left = end - asyncio.get_running_loop().time()
                if left <= 0:
                    break
                try:
                    msg = await asyncio.wait_for(replies.get(), left)
                except asyncio.TimeoutError:
                    break
                mid = m.pb_fields(msg).get(1, [None])[0]
                log(f"--- reply id={mid}, {len(msg)} bytes")
                dump(msg)
        pump_task.cancel()
    log("\nApp/function numbers: " + ", ".join(f"{i}={n}" for i, n in enumerate(APPS)))



if __name__ == "__main__":
    asyncio.run(main())
