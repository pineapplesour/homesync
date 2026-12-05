"""Record the demo video by driving the real app, narration timed per scene.
usage: python video/record.py BASE_URL OUT_DIR
1. edge-tts narrates each scene of video/scenes.json
2. Playwright drives the app and records the screen (1280x800), waiting out each narration
3. ffmpeg lays the narration under the recording -> OUT_DIR/demo.mp4 (+ demo.srt)
Captions are drawn on the page (bottom bar), so the video and the .srt say the same thing."""
import sys, os, json, time, subprocess, re, glob, shutil
from playwright.sync_api import sync_playwright

BASE, OUT = sys.argv[1].rstrip("/") + "/", os.path.abspath(sys.argv[2])
HERE = os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)
W, H = 1280, 800
EDGE = os.path.expanduser("~/miniconda3/bin/edge-tts")
VOICE = "en-US-AndrewNeural"
CHROME = os.path.expanduser("~/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome")
KEY = {"U": "ArrowUp", "D": "ArrowDown", "L": "ArrowLeft", "R": "ArrowRight"}
scenes = json.load(open(os.path.join(HERE, "scenes.json")))
for s in scenes:
    mp3 = os.path.join(OUT, f"tts_{s['id']}.mp3")
    if not os.path.exists(mp3):
        subprocess.run([EDGE, "--voice", VOICE, "--rate=+2%", "--text", s["say"], "--write-media", mp3], check=True, capture_output=True)
    s["dur"] = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3], capture_output=True, text=True).stdout)
    print(s["id"], round(s["dur"], 1), flush=True)

OVERLAY = """(() => { if (document.getElementById('demo-cap')) return;
 const st = document.createElement('style');
 st.textContent = `#demo-cap{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);max-width:1060px;width:max-content;background:rgba(25,31,40,.88);color:#fff;font:600 21px/1.4 'Pretendard Variable',sans-serif;padding:11px 22px;border-radius:14px;z-index:2147483646;text-align:center;pointer-events:none}#demo-cap:empty{display:none}`;
 document.documentElement.appendChild(st); const c = document.createElement('div'); c.id = 'demo-cap'; document.documentElement.appendChild(c); })()"""

def chunks(text):
    parts, out, cur = re.split(r"(?<=[.!?:])\s+", text), [], ""
    for p in parts:
        if len(cur) + len(p) > 95 and cur: out.append(cur); cur = p
        else: cur = (cur + " " + p).strip()
    if cur: out.append(cur)
    return out

srt, timeline = [], []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME if os.path.exists(CHROME) else None)
    ctx = b.new_context(viewport={"width": W, "height": H}, record_video_dir=os.path.join(OUT, "raw"), record_video_size={"width": W, "height": H})
    pg = ctx.new_page()
    T0 = [None]
    def now(): return time.time() - T0[0]
    def cap(t): pg.evaluate(OVERLAY); pg.evaluate("t => document.getElementById('demo-cap').textContent = t", t)
    def idle(): pg.wait_for_function("() => window.__game && !window.__game.anim && !window.__game.queue.length", timeout=10000)
    def keys(word, gap=0.42):
        for d in word:
            idle(); pg.keyboard.press(KEY[d]); pg.wait_for_timeout(int(gap * 1000))
        idle()
    def go(h, wait=900):
        pg.evaluate("h => location.hash = h", h); pg.wait_for_timeout(wait)
    def scene(sid, actions):
        s = next(x for x in scenes if x["id"] == sid)
        start = now(); timeline.append({"id": sid, "start": start, "dur": s["dur"]})
        cs = chunks(s["say"]); total = sum(len(c) for c in cs); acc = start
        bounds = []
        for c in cs:
            d = s["dur"] * len(c) / total; bounds.append((acc, acc + d, c)); acc += d
        state = {"i": -1}
        def tick():
            t = now()
            for i, (a, e, c) in enumerate(bounds):
                if a <= t < e and state["i"] != i: state["i"] = i; cap(c)
        pg.on_tick = tick
        tick()
        for a in actions:
            a(); tick()
        while now() < start + s["dur"] + 0.5:
            tick(); pg.wait_for_timeout(100)
        for a, e, c in bounds: srt.append((a, e, c))
    # patch keys/go/waits to update captions while acting
    _wait = pg.wait_for_timeout
    def wait(ms):
        end = time.time() + ms / 1000
        while time.time() < end:
            if hasattr(pg, "on_tick"): pg.on_tick()
            _wait(min(100, max(1, int((end - time.time()) * 1000))))
    pg.wait_for_timeout = wait

    pg.goto(BASE + "#/"); pg.wait_for_function("() => document.documentElement.dataset.ready === '1'")
    pg.evaluate("() => localStorage.clear()"); pg.reload(); pg.wait_for_function("() => document.documentElement.dataset.ready === '1'")
    pg.wait_for_timeout(600)
    T0[0] = time.time()
    scene("title", [lambda: pg.wait_for_timeout(5500), lambda: pg.mouse.wheel(0, 420), lambda: pg.wait_for_timeout(1500)])
    def merge():
        go("#/play/steps-1", 1500); pg.evaluate("() => document.getElementById('legend').hidden = true"); pg.wait_for_timeout(2200)
        keys("U", 0.2); pg.wait_for_timeout(2600); keys("RRRR", 0.35); pg.wait_for_timeout(1200)
    scene("merge", [merge])
    def fog():
        pg.evaluate("() => document.getElementById('win')?.remove()")
        go("#/play/steps-4", 2500); keys("RRR", 0.55); pg.wait_for_timeout(500); keys("DDD", 0.55); pg.wait_for_timeout(400); keys("L", 0.4)
    scene("fog", [fog])
    def mech():
        pg.evaluate("() => document.getElementById('win')?.remove()")
        go("#/play/ice-1", 1600); keys("R", 0.3); pg.wait_for_timeout(1500)
        pg.evaluate("() => document.getElementById('win')?.remove()")
        go("#/play/belts-1", 1400); keys("RR", 0.5); pg.wait_for_timeout(900)
        pg.evaluate("() => document.getElementById('win')?.remove()")
        go("#/play/tilt-3", 1600); w = pg.evaluate("() => window.__solve(window.__game.lv, window.__game.lv.starts).word"); keys(w, 0.6)
    scene("mechanics", [mech])
    def hint():
        pg.evaluate("() => document.getElementById('win')?.remove()")
        go("#/play/walls-4", 1500)
        for _ in range(4):
            idle(); pg.click("#b-hint"); pg.wait_for_timeout(1300)
            h = pg.inner_text("#p-hint"); d = {"↑": "U", "↓": "D", "←": "L", "→": "R"}[h.split("press ")[1][0]]
            keys(d, 0.4)
    scene("hint", [hint])
    def lab():
        go("#/lab", 1200); pg.wait_for_timeout(3000); pg.evaluate("() => window.scrollTo({top: 260, behavior: 'smooth'})"); pg.wait_for_timeout(2500)
    scene("lab", [lab])
    def lab2():
        pg.wait_for_timeout(5000); pg.evaluate("() => document.getElementById('lab-findings').scrollIntoView({behavior:'smooth', block:'start'})"); pg.wait_for_timeout(6000)
        pg.evaluate("() => window.scrollTo({top: 260, behavior: 'smooth'})")
    scene("lab2", [lab2])
    def make():
        pg.evaluate("() => localStorage.setItem('homesync.editor', JSON.stringify({grid:['########','#o....H#','########','#o.....#','########'], tilt:false}))")
        go("#/make", 2500)
    scene("make", [make])
    def make2():
        pg.wait_for_timeout(600)
        pg.click(".palette button[data-t='.']"); pg.wait_for_timeout(600)
        box = pg.locator("#mboard").bounding_box(); cw = box["width"] / 8; ch = box["height"] / 5
        pg.mouse.click(box["x"] + cw * 6.5, box["y"] + ch * 2.5); pg.wait_for_timeout(2500)
        pg.click("#m-play"); pg.wait_for_timeout(1500)
        w = pg.evaluate("() => window.__solve(window.__game.lv, window.__game.lv.starts).word"); keys(w, 0.3)
    scene("make2", [make2])
    def daily():
        pg.evaluate("() => document.getElementById('win')?.remove()")
        go("#/daily", 2500); pg.click("#d-status a.btn"); pg.wait_for_timeout(1500); keys("LUR", 0.6)
    scene("daily", [daily])
    def close():
        go("#/", 600); pg.evaluate("() => localStorage.clear()"); pg.wait_for_timeout(300)
    scene("close", [close])
    pg.evaluate("() => document.getElementById('demo-cap').textContent = ''"); _wait(800)
    END = now()
    ctx.close(); b.close()

raw = glob.glob(os.path.join(OUT, "raw", "*.webm"))[0]
dur_raw = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", raw], capture_output=True, text=True).stdout)
lead = max(0.0, dur_raw - END)   # recording starts before T0 (page load); trim it
json.dump(timeline, open(os.path.join(OUT, "timeline.json"), "w"), indent=1)
inputs, filt = ["-ss", f"{lead:.2f}", "-i", raw], []
for k, s in enumerate(timeline):
    inputs += ["-i", os.path.join(OUT, f"tts_{s['id']}.mp3")]
    ms = int(s["start"] * 1000); filt.append(f"[{k+1}]adelay={ms}|{ms}[a{k}]")
filt.append("".join(f"[a{k}]" for k in range(len(timeline))) + f"amix=inputs={len(timeline)}:normalize=0[a]")
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *inputs, "-filter_complex", ";".join(filt), "-map", "0:v", "-map", "[a]",
                "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "160k", "-shortest", os.path.join(OUT, "demo.mp4")], check=True)
def ts(t): return f"{int(t//3600):02}:{int(t%3600//60):02}:{int(t%60):02},{int(t*1000)%1000:03}"
with open(os.path.join(OUT, "demo.srt"), "w") as f:
    for i, (a, e, c) in enumerate(srt, 1): f.write(f"{i}\n{ts(a)} --> {ts(e)}\n{c}\n\n")
shutil.rmtree(os.path.join(OUT, "raw"))
print("done", round(END, 1), "s")
