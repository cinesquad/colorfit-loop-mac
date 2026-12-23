"""Watch studio: a local web page for the ColorFit Loop.

One process holds the single Bluetooth connection and serves http://127.0.0.1:8765
  * reads live steps / heart rate / battery and the stored daily history
  * installs faces designed on the page (checked by face_builder.py)
  * reminders, alarms and clock; the Mac remote keeps working
  * shows what the watch reports as it happens, and can save the watch's own log file

It never sends the "confirm" command (115): the watch would mark the data as
synced and the phone app would miss it.

  .venv/bin/python -u watch_app.py            run in a terminal with Bluetooth permission
  .venv/bin/python -u watch_app.py --no-watch page only, for working on the design
"""
import asyncio
import json
import os
import re
import subprocess
import sys
import threading
import time
from datetime import date, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import face_builder
import mac_remote as m

HERE = Path(__file__).parent
WEB, FACES = HERE / "web", HERE / "faces" / "collection"
DATA = Path(os.environ.get("STUDIO_DATA", HERE / "data"))
PORT = int(os.environ.get("STUDIO_PORT", 8765))
WATCH_ADDRESS = os.environ.get("WATCH_ADDRESS", "").upper()
HISTORY = DATA / "health.json"
LOGS = DATA / "device_logs"                            # may name private ids: stays on this Mac
LOG_LIMIT = 4_000_000
FIT = {0: "daily", 1: "sleep", 2: "heart", 3: "heart_spot", 4: "spo2", 5: "spo2_spot", 6: "stress", 7: "stress_spot"}
REMINDERS = {"sedentary": (217, 218, 4), "drink": (226, 227, 7), "wash": (474, 475, 22)}  # get, set, field

state = dict(connected=False, status="Starting", info={}, battery=None, live=None, live_at=None, synced_at=None,
             syncing=False, reminders={}, heart=None, alarms=None, alarm_max=5, job=None, activity=[],
             devlog=dict(stage="idle", bytes=0, file=None, error=None),
             touch=dict(open=False, action="count", shortcut="", count=0, last=None, error=None),
             panel=dict(buttons=[], on_watch=[], last=None, last_at=None, count=0, options=[], again=False))
history = json.loads(HISTORY.read_text()) if HISTORY.exists() else {}
loop = asyncio.new_event_loop()
watch = None


def note(kind, text):
    """Newest first. Live readings arrive often, so a run of them stays one line."""
    old = state["activity"]
    if kind == "live" and old and old[0]["kind"] == "live":
        old = old[1:]
    state["activity"] = [dict(at=time.time(), kind=kind, text=text)] + old[:39]


def save_private(path, data):
    """Health data and logs: readable by this user only."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    os.fchmod(fd, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(data)


def shortcuts():
    r = subprocess.run(["shortcuts", "list"], capture_output=True, text=True, timeout=20)
    return [x for x in r.stdout.splitlines() if x.strip()]


def do_touch():
    """One tap on the watch's photo screen -> the chosen Mac action."""
    t = state["touch"]
    t.update(count=t["count"] + 1, last=time.time(), error=None)
    try:
        if t["action"] == "play":
            m.key("play")
        elif t["action"] == "slide":
            r = subprocess.run(["osascript", "-e", 'tell application "System Events" to key code 124'],
                               capture_output=True, text=True, timeout=10)
            t["error"] = "Allow Accessibility for Claude in System Settings" if r.returncode else None
        elif t["action"] == "screenshot":
            out = HERE / "screenshots"
            out.mkdir(exist_ok=True)
            r = subprocess.run(["screencapture", "-x", str(out / f"{datetime.now():%Y%m%d-%H%M%S}.png")], timeout=15)
            t["error"] = "Allow Screen Recording for Claude in System Settings" if r.returncode else None
        elif t["action"] == "shortcut":
            r = subprocess.run(["shortcuts", "run", t["shortcut"]], capture_output=True, text=True, timeout=60)
            t["error"] = "The shortcut failed" if r.returncode else None
    except Exception as e:  # noqa: BLE001
        t["error"] = str(e)
    log("touch", t["count"], t["action"], t["error"] or "ok")
    note("touch", f"Tap {t['count']} on the photo screen")


PANEL = {"Play / Pause": lambda: m.key("play"), "Next": lambda: m.key("next"), "Previous": lambda: m.key("prev"),
         "Volume +": lambda: [m.key("volup") for _ in range(2)], "Volume -": lambda: [m.key("voldown") for _ in range(2)],
         "Brightness +": lambda: [m.key("brightup") for _ in range(2)], "Brightness -": lambda: [m.key("brightdown") for _ in range(2)],
         "Screen off": lambda: subprocess.run(["pmset", "displaysleepnow"], check=False, timeout=5)}
REPLIES = DATA / "quick_replies_backup.json"           # the user's own replies, written once


def do_panel(text):
    p = state["panel"]
    p.update(last=text, last_at=time.time(), count=p["count"] + 1)
    log("panel:", text, "" if text in PANEL else "(no action)")
    note("panel", f"Panel button: {text}")
    if text in PANEL:
        PANEL[text]()


def log(*a):
    print(datetime.now().strftime("%H:%M:%S"), *a, flush=True)


def sub(f, n):
    return m.pb_fields(f[n][0]) if n in f else {}


def num(f, n, default=0):
    v = f.get(n, [default])[0]
    return v if isinstance(v, int) else default


def be16(b):
    return [int.from_bytes(b[i:i + 2], "big") for i in range(0, len(b) - 1, 2)]


def raw(f, n):
    v = f.get(n, [b""])[0]
    return v if isinstance(v, (bytes, bytearray)) else b""


def spots(f):
    return [dict(t=num(s, 1), v=num(s, 2)) for s in (m.pb_fields(x) for x in sub(f, 2).get(1, []))]


def decode_fitness(fit):
    """SEFitness -> (kind, day, values)"""
    kinds = {4: "daily", 5: "sleep", 6: "heart", 7: "heart_spot", 8: "spo2", 9: "spo2_spot", 10: "stress", 11: "stress_spot"}
    for field, kind in kinds.items():
        if field not in fit:
            continue
        f = sub(fit, field)
        t = sub(sub(f, 1), 1)
        if num(t, 1) < 2000:                       # some protos wrap the date once more
            t = sub(t, 1) or t
        day = f"{num(t, 1):04d}-{num(t, 2):02d}-{num(t, 3):02d}"
        if kind == "daily":
            v = dict(steps=be16(raw(f, 3)), steps_every=num(f, 2), distance=be16(raw(f, 5)), distance_every=num(f, 4),
                     calories=be16(raw(f, 7)), calories_every=num(f, 6))
        elif kind == "sleep":
            v = dict(start=num(f, 2), end=num(f, 3), minutes=num(f, 4), score=num(f, 5), awake=num(f, 6), light=num(f, 8),
                     deep=num(f, 10), rem=num(f, 12), night=num(f, 15) == 1,
                     stages=[dict(t=num(s, 1), min=num(s, 2), type=num(s, 3))
                             for s in (m.pb_fields(x) for x in sub(f, 14).get(1, []))])
        elif kind == "heart":
            v = dict(every=num(f, 2), values=list(raw(f, 3)), max=num(f, 4), min=num(f, 5), rest=num(f, 6), version=num(f, 9))
        elif kind == "spo2":
            v = dict(every=num(f, 2), values=list(raw(f, 3)), max=num(f, 4), min=num(f, 5))
        elif kind == "stress":
            v = dict(every=num(f, 2), values=list(raw(f, 3)), max=num(f, 4), min=num(f, 5))
        else:
            v = spots(f)
        return kind, day, v
    return None, None, None


def decode_live(b):
    keys = {1: "steps", 2: "calories", 3: "distance", 4: "heart", 5: "spo2", 8: "stand_hours", 9: "sleep", 12: "active", 13: "stress"}
    f = m.pb_fields(b)
    out = {k: num(f, n, None) for n, k in keys.items()}
    if 7 in f:
        bat = sub(f, 7)
        state["battery"] = dict(level=num(bat, 1), charging=num(bat, 2))
    return out


def pb_dump(f):
    """Fields back to bytes, so settings we do not know about are kept as they were."""
    return b"".join(m.pb_int(k, v) if isinstance(v, int) else m.pb_bytes(k, bytes(v)) for k in sorted(f) for v in f[k])


def hm(f):
    return f"{num(f, 1):02d}:{num(f, 2):02d}"


def enc_time(s):
    h, mi = (int(x) for x in s.split(":"))
    if not (0 <= h < 24 and 0 <= mi < 60):
        raise ValueError("bad time")
    return m.pb_int(1, h) + m.pb_int(2, mi) + m.pb_int(3, 0) + m.pb_int(4, 0)


def make_watch_class():
    from upload_face import CH4, Uploader

    class Watch(Uploader):
        def __init__(self, c):
            super().__init__(c)
            self.busy = asyncio.Lock()             # one conversation at a time
            self.waiting = {}
            self.kept = {}                         # settings as the watch sent them
            self.log_parts: asyncio.Queue = asyncio.Queue()

        async def handle(self, msg):
            f = m.pb_fields(msg)
            mid = f.get(1, [None])[0]
            if mid == 83:
                self.msgs.put_nowait(msg)
            elif mid == 165 and 12 in f:
                b = raw(m.pb_fields(f[12][0]), 4)
                if b:
                    new, old = decode_live(b), state["live"]
                    state.update(live=new, live_at=time.time())
                    if new != old:
                        said = [f"{new['steps']:,} steps" if new["steps"] is not None else "", f"{new['heart']} bpm" if new["heart"] else ""]
                        note("live", ", ".join(x for x in said if x) or "Live reading")
            elif mid == 4097 and 16 in f:              # a part of the log file we asked for
                self.log_parts.put_nowait(sub(sub(f, 16), 1))
            elif mid == 163 and 12 in f:
                v = num(m.pb_fields(f[12][0]), 2)
                log("photo screen signal", v)
                if v == 2:
                    asyncio.get_running_loop().run_in_executor(None, do_touch)
                else:
                    state["touch"]["open"] = v == 0
                    note("touch", "Photo screen opened" if v == 0 else "Photo screen closed")
            elif mid == 183 and 13 in f:
                q = sub(sub(f, 13), 6)
                text = raw(q, 2).decode("utf-8", "ignore")
                asyncio.get_running_loop().run_in_executor(None, do_panel, text)
                if state["panel"]["again"] and text in PANEL:
                    async def again():
                        await asyncio.sleep(1.5)
                        await self.show_panel(0)
                    asyncio.create_task(again())
            elif mid in (178, 179, 180, 182):
                log("notification reply", mid, msg.hex(" "))
            elif mid == 162:
                log("photo screen reply", msg.hex(" "))
            elif mid == 84:
                log("watch install report", msg.hex(" "))
                note("face", "The watch reported on a face install")
            elif mid in (160, 192, 193, 195):
                if mid != 195:
                    note("remote", {160: "Find Phone used", 192: "Music screen opened", 193: "Music button pressed"}[mid])
                await m.Remote.handle(self, msg)
            if mid in self.waiting and not self.waiting[mid].done():
                self.waiting[mid].set_result(f)

        async def ask(self, mid, body=b"", timeout=5):
            """Send a command and return the reply with the same id, or None."""
            fut = self.waiting[mid] = asyncio.get_running_loop().create_future()
            await self.send(m.pb_int(1, mid) + body)
            try:
                return await asyncio.wait_for(fut, timeout)
            except asyncio.TimeoutError:
                return None
            finally:
                self.waiting.pop(mid, None)

        async def read_device(self):
            f = await self.ask(32)
            if f:
                d = sub(sub(f, 4), 1)
                state["info"] = dict(firmware=raw(d, 1).decode("utf-8", "ignore"), model="ColorFit Loop",
                                     equipment=raw(d, 2).decode("utf-8", "ignore") or None)   # MAC and serial are left out
            f = await self.ask(33)
            if f:
                b = sub(sub(f, 4), 2)
                state["battery"] = dict(level=num(b, 1), charging=num(b, 2))

        async def read_log(self):
            """Ask for the watch's own log file (4109). It answers with 4097 messages:
            file name, data, state 0 start / 1 sending / 2 end. Nothing is changed on the watch."""
            d = state["devlog"] = dict(stage="reading", bytes=0, file=None, error=None)
            parts, size, ended, stop = [], 0, False, time.time() + 180
            try:
                async with self.busy:
                    while not self.log_parts.empty():
                        self.log_parts.get_nowait()
                    await self.send(m.pb_int(1, 4109))
                    while not ended and size < LOG_LIMIT and time.time() < stop:
                        try:
                            f = await asyncio.wait_for(self.log_parts.get(), 20)
                        except asyncio.TimeoutError:
                            break
                        parts.append(raw(f, 2)); size += len(parts[-1])
                        d["bytes"] = size
                        ended = num(f, 3) == 2
                if size:                               # our own file name, never the one the watch sends
                    out = LOGS / f"{datetime.now():%Y%m%d-%H%M%S}.log"
                    data = b"".join(parts)
                    text = data.replace(b"\0", b"")      # text lines are padded with zeros
                    save_private(out, text if text.isascii() else data)
                    d.update(stage="done" if ended else "partial", file=out.name)
                else:
                    d.update(stage="empty" if ended else "silent")
            except Exception as e:  # noqa: BLE001
                d.update(stage="failed", error=str(e) or type(e).__name__)
            log("watch log:", d["stage"], size, "bytes")
            note("log", f"Watch log: {d['stage']}, {size:,} bytes")

        async def read_settings(self):
            for name, (get, _, field) in REMINDERS.items():
                f = await self.ask(get)
                if f:
                    r = sub(sub(f, 15), field)
                    self.kept[name] = r
                    state["reminders"][name] = dict(on=bool(num(r, 1)), start=hm(sub(r, 2)), end=hm(sub(r, 3)), every=num(r, 4, 60))
            f = await self.ask(214)
            if f:
                r = sub(sub(f, 15), 3)
                self.kept["heart"] = r
                state["heart"] = dict(on=num(r, 1) == 0, every=num(r, 2), warn=bool(num(r, 3)), limit=num(r, 4))
            try:
                await self.read_replies()
            except ConnectionError:
                pass
            f = await self.ask(220)
            if f:
                lst = sub(sub(f, 15), 5)
                state["alarm_max"] = num(lst, 2, 5)
                state["alarms"] = []
                for a in (m.pb_fields(x) for x in lst.get(1, [])):
                    d = sub(a, 2)
                    state["alarms"].append(dict(id=num(a, 1), time=hm(sub(d, 1)), days=num(d, 2), on=bool(num(d, 3)), label=num(d, 5),
                                                name=raw(d, 4).decode("utf-8", "ignore")))

        async def sync(self):
            async with self.busy:
                state["syncing"] = True
                try:
                    await self.read_device()
                    f = await self.ask(112, timeout=8)
                    ids = sub(sub(f, 9), 2).get(1, []) if f else []
                    log(f"history: {len(ids)} records on the watch")
                    for tid in ids:
                        if num(m.pb_fields(tid), 2) not in FIT:
                            continue
                        f = await self.ask(113, m.pb_bytes(9, m.pb_bytes(1, tid)), timeout=8)
                        if not f:
                            log("  no answer for", tid.hex(" ")); continue
                        kind, day, v = decode_fitness(sub(f, 9))
                        if kind and re.fullmatch(r"20\d\d-\d\d-\d\d", day):
                            if kind == "sleep":    # a day can hold a night and naps
                                rest = [s for s in history.setdefault(day, {}).get(kind, []) if s["start"] != v["start"]]
                                v = sorted(rest + [v], key=lambda s: s["start"])
                            history.setdefault(day, {})[kind] = v
                    if ids:
                        save_private(HISTORY, json.dumps(history).encode())
                    state["synced_at"] = time.time()
                    await self.read_settings()
                    note("sync", f"Synced, {len(ids)} records on the watch")
                finally:
                    state["syncing"] = False

        async def set_reminder(self, name, r):
            get, put, field = REMINDERS[name]
            every = int(r["every"])
            if not 15 <= every <= 240:
                raise ValueError("bad interval")
            if name not in self.kept:
                raise ConnectionError("The watch has not sent this setting yet, sync first")
            body = pb_dump({**self.kept[name], 1: [int(bool(r["on"]))], 2: [enc_time(r["start"])],
                            3: [enc_time(r["end"])], 4: [every]})
            async with self.busy:
                await self.ask(put, m.pb_bytes(15, m.pb_bytes(field, body)), 3)
                await self.read_settings()          # show what the watch really stored

        async def set_heart(self, r):
            limit = int(r["limit"])
            if not 100 <= limit <= 200:
                raise ValueError("choose a limit from 100 to 200")
            if "heart" not in self.kept:
                raise ConnectionError("The watch has not sent this setting yet, sync first")
            body = pb_dump({**self.kept["heart"], 1: [0 if r["on"] else 1], 3: [int(bool(r["warn"]))], 4: [limit]})
            async with self.busy:
                await self.ask(215, m.pb_bytes(15, m.pb_bytes(3, body)), 3)
                await self.read_settings()

        async def set_alarms(self, alarms):
            if state["alarms"] is None:            # never overwrite alarms we have not seen
                raise ConnectionError("The watch has not sent its alarms yet, sync first")
            if len(alarms) > state["alarm_max"]:
                raise ValueError(f"the watch holds {state['alarm_max']} alarms")
            lst = b""
            for i, a in enumerate(alarms):
                d = (m.pb_bytes(1, enc_time(a["time"])) + m.pb_int(2, int(a["days"]) & 127) + m.pb_int(3, int(bool(a["on"])))
                     + m.pb_bytes(4, str(a.get("name", ""))[:20].encode()) + m.pb_int(5, int(a.get("label", 0))))
                lst += m.pb_bytes(1, m.pb_int(1, i) + m.pb_bytes(2, d))
            async with self.busy:
                await self.ask(221, m.pb_bytes(15, m.pb_bytes(5, lst)), 3)
                await self.read_settings()

        async def read_replies(self):
            f = await self.ask(181)
            if not f:
                raise ConnectionError("The watch did not send its quick replies")
            got = [raw(m.pb_fields(x), 1).decode("utf-8", "ignore") for x in sub(sub(f, 13), 5).get(1, [])]
            state["panel"]["on_watch"] = got
            return got

        async def set_replies(self, texts):
            async with self.busy:
                if not REPLIES.exists():             # keep the originals before the first change
                    old = await self.read_replies()
                    save_private(REPLIES, json.dumps(old, ensure_ascii=False).encode())
                lst = b"".join(m.pb_bytes(1, m.pb_bytes(1, t.encode())) for t in texts)
                await self.ask(182, m.pb_bytes(13, m.pb_bytes(5, lst)), 5)
                return await self.read_replies()

        async def show_panel(self, kind):
            """kind 0 = call screen, 2 = message; same fields as the phone app sends."""
            n = m.pb_int(1, kind) + m.pb_bytes(2, b"100") + m.pb_bytes(3, b"Computer") + (m.pb_bytes(4, b"Choose an action") if kind else b"")
            async with self.busy:
                await self.ask(178, m.pb_bytes(13, m.pb_bytes(1, n)), 4)

        async def end_call(self):
            async with self.busy:
                await self.ask(180, m.pb_bytes(13, m.pb_int(4, 1)), 3)

        async def touch_screen(self, on):
            async with self.busy:
                f = await self.ask(162, m.pb_bytes(12, m.pb_int(2, 0 if on else 1)), 5)
            state["touch"]["open"] = bool(on)
            return f is not None

        async def set_clock(self):
            now = datetime.now().astimezone()
            quarter = int(now.utcoffset().total_seconds() // 900)
            t = m.pb_int(1, int(time.time())) + m.pb_int(2, quarter & 0xFFFFFFFFFFFFFFFF) + m.pb_int(3, 0)
            async with self.busy:
                await self.ask(49, m.pb_bytes(5, m.pb_bytes(1, t)), 3)

        async def put_face(self, blob, name):
            state["job"] = dict(name=name, stage="waiting", pct=0, bytes=len(blob))
            async with self.busy:
                try:
                    state["job"]["stage"] = "sending"
                    self.on_progress = lambda p, n: state["job"].update(pct=100 * p // n)
                    ok = await self.install(blob)
                    state["job"].update(stage="done" if ok else "refused")
                except Exception as e:  # noqa: BLE001
                    log("face upload failed:", e)
                    state["job"].update(stage="failed", error=str(e))

        async def run(self):
            await self.c.start_notify(m.CH1, self.on_ch1)
            await self.c.start_notify(m.CH2, self.on_ch2)
            await self.c.start_notify(CH4, self.on_ch4)
            tasks = [asyncio.create_task(self.pump())]
            state.update(connected=True, status="Connected")
            state["touch"]["open"] = False
            log("connected"); note("link", "Connected")
            try:
                await self.show()
                await self.send(m.pb_int(1, 164) + m.pb_bytes(12, m.pb_int(3, 0)))   # live data on
                await self.sync()
                last = time.time()
                while self.c.is_connected:
                    await asyncio.sleep(1)
                    if time.time() - last > 900 and not self.busy.locked():
                        await self.sync(); last = time.time()
            finally:
                for t in tasks:
                    t.cancel()

    return Watch


async def bluetooth():
    global watch
    from bleak import BleakClient, BleakScanner
    Watch = make_watch_class()
    while True:
        state.update(connected=False, status="Looking for the watch")
        dev = await BleakScanner.find_device_by_filter(
            lambda d, a: "colorfit" in (a.local_name or d.name or "").lower()
            or (WATCH_ADDRESS and d.address.upper() == WATCH_ADDRESS), timeout=20)
        if dev:
            state["status"] = "Connecting"
            try:
                async with BleakClient(dev) as c:
                    watch = Watch(c)
                    await watch.run()
            except Exception as e:  # noqa: BLE001
                log("connection lost:", type(e).__name__, e)
            watch = None
            note("link", "Disconnected")
            if state["devlog"]["stage"] == "reading":
                state["devlog"].update(stage="failed", error="The watch disconnected")
            if state["job"] and state["job"]["stage"] in ("waiting", "sending"):
                state["job"].update(stage="failed", error="The watch disconnected")
        await asyncio.sleep(1)


# ---------- web ----------
class Api(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def reply(self, code, body, kind="application/json"):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(code)
        for k, v in {"Content-Type": kind, "Content-Length": str(len(body)), "Cache-Control": "no-store",
                     "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY"}.items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def local(self, write=False):
        """Health data stays on this Mac: refuse other host names and other sites."""
        hosts = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}
        if self.headers.get("Host") not in hosts:
            return False
        origin = self.headers.get("Origin")
        if origin and origin.replace("http://", "", 1) not in hosts:
            return False
        return not write or self.headers.get("Content-Type", "").startswith("application/json")

    def do_GET(self):
        if not self.local():
            return self.reply(403, {"error": "local only"})
        path = self.path.split("?")[0]
        if path == "/api/state":
            return self.reply(200, dict(state, now=time.time(), today=date.today().isoformat()))
        if path == "/api/history":
            return self.reply(200, history)
        if path == "/api/shortcuts":
            return self.reply(200, shortcuts())
        if path == "/api/faces":
            files = sorted(FACES.glob("*.json"), key=lambda p: -p.stat().st_mtime)
            return self.reply(200, [json.loads(p.read_text()) for p in files])
        name = "index.html" if path == "/" else path.lstrip("/")
        f = WEB / name
        types = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml"}
        if re.fullmatch(r"[\w.-]+", name) and f.is_file() and f.suffix in types:
            return self.reply(200, f.read_bytes(), types[f.suffix])
        self.reply(404, {"error": "not found"})

    def do_POST(self):
        if not self.local(write=True):
            return self.reply(403, {"error": "local only"})
        size = int(self.headers.get("Content-Length", 0))
        if size > 12_000_000:
            return self.reply(413, {"error": "too large"})
        try:
            self.reply(200, self.act(self.path, json.loads(self.rfile.read(size) or b"{}")))
        except (face_builder.FaceError, ValueError, KeyError, TypeError) as e:
            self.reply(400, {"error": str(e) or "bad request"})
        except ConnectionError as e:
            self.reply(409, {"error": str(e)})
        except Exception as e:  # noqa: BLE001
            log("error:", repr(e))
            self.reply(500, {"error": "something went wrong, see the terminal"})

    @staticmethod
    def on_watch(make, wait=40):
        if not (watch and state["connected"]):
            raise ConnectionError("The watch is not connected")
        fut = asyncio.run_coroutine_threadsafe(make(watch), loop)
        return fut.result(wait) if wait else None

    def act(self, path, b):
        if path == "/api/sync":
            self.on_watch(lambda w: w.sync(), None)
        elif path == "/api/devlog":
            if state["devlog"]["stage"] == "reading" or (state["job"] and state["job"]["stage"] in ("waiting", "sending")):
                raise ConnectionError("The watch is busy, try again in a moment")
            self.on_watch(lambda w: w.read_log(), None)
        elif path == "/api/clock":
            self.on_watch(lambda w: w.set_clock())
        elif path == "/api/reminder":
            if b["name"] not in REMINDERS:
                raise ValueError("unknown reminder")
            self.on_watch(lambda w: w.set_reminder(b["name"], b))
            return state["reminders"][b["name"]]
        elif path == "/api/touch":
            t = state["touch"]
            if "action" in b:
                if b["action"] not in ("count", "play", "slide", "screenshot", "shortcut"):
                    raise ValueError("unknown action")
                if b["action"] == "shortcut" and b.get("shortcut") not in shortcuts():
                    raise ValueError("choose one of your shortcuts")
                t.update(action=b["action"], shortcut=b.get("shortcut", ""), error=None)
            if "open" in b:
                answered = self.on_watch(lambda w: w.touch_screen(b["open"]))
                return dict(t, answered=answered)
            return t
        elif path == "/api/panel":
            if "buttons" in b:
                if not 1 <= len(b["buttons"]) <= 5 or any(x not in PANEL for x in b["buttons"]):
                    raise ValueError("choose 1 to 5 buttons")
                return self.on_watch(lambda w: w.set_replies(b["buttons"]))
            if b.get("restore"):
                if not REPLIES.exists():
                    raise ValueError("nothing to restore, your replies were not changed")
                return self.on_watch(lambda w: w.set_replies(json.loads(REPLIES.read_text())))
            if "again" in b:
                state["panel"]["again"] = bool(b["again"])
            elif b.get("show") in ("call", "message"):
                self.on_watch(lambda w: w.show_panel(0 if b["show"] == "call" else 2))
            elif b.get("close"):
                self.on_watch(lambda w: w.end_call())
            else:
                raise ValueError("unknown action")
        elif path == "/api/heart":
            self.on_watch(lambda w: w.set_heart(b))
            return state["heart"]
        elif path == "/api/alarms":
            self.on_watch(lambda w: w.set_alarms(b["alarms"]))
            return state["alarms"]
        elif path == "/api/face/check":
            return face_builder.build(b["elements"], b["preview"])[1]
        elif path == "/api/face/install":
            if state["job"] and state["job"]["stage"] in ("waiting", "sending"):
                raise ConnectionError("Another face is being sent")
            bat = state["battery"]
            if bat and bat["level"] < 20:
                raise ConnectionError("Charge the watch above 20% first")
            blob, info = face_builder.build(b["elements"], b["preview"])
            name = str(b.get("name") or "Untitled")[:40]
            (HERE / "faces").mkdir(exist_ok=True)
            (HERE / "faces" / "last_sent.dial").write_bytes(blob)
            self.on_watch(lambda w: w.put_face(blob, name), None)
            return info
        elif path == "/api/faces/save":
            fid = b["id"]
            if not re.fullmatch(r"[a-z0-9-]{1,40}", fid):
                raise ValueError("bad id")
            FACES.mkdir(parents=True, exist_ok=True)
            (FACES / f"{fid}.json").write_text(json.dumps(b))
        elif path == "/api/faces/delete":
            if not re.fullmatch(r"[a-z0-9-]{1,40}", b["id"]):
                raise ValueError("bad id")
            (FACES / f"{b['id']}.json").unlink(missing_ok=True)
        else:
            raise ValueError("unknown action")
        return {"ok": True}


def main():
    state["panel"]["options"] = list(PANEL)
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Api)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    log(f"open http://127.0.0.1:{PORT}")
    asyncio.set_event_loop(loop)
    if "--no-watch" in sys.argv:
        state["status"] = "Watch connection is off"
        loop.run_forever()
    loop.run_until_complete(bluetooth())


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
