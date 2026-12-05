"""Record the demo video by driving the real app, narration timed per scene.
usage: python video/record.py BASE_URL OUT_DIR
1. edge-tts narrates each scene of video/scenes.json
2. Playwright drives the app and records the screen (1280x800), waiting out each narration
3. ffmpeg lays the narration under the recording -> OUT_DIR/demo.mp4 (+ demo.srt)
Captions are burned in from demo.srt, so the video and the .srt say the same thing."""
import sys, os, json, time, subprocess, re, glob, shutil
from playwright.sync_api import sync_playwright

BASE, OUT = sys.argv[1].rstrip("/") + "/", os.path.abspath(sys.argv[2])
HERE = os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)
W, H = 1280, 800
EDGE = os.path.expanduser("~/miniconda3/bin/edge-tts")
VOICE = "en-US-AndrewNeural"
CHROME = os.path.expanduser("~/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome")
# resolves when the game has finished animating (polling inside the page is much faster than wait_for_function)
IDLE_JS = """() => new Promise((res, rej) => { const t0 = performance.now(); const f = () => { const g = window.__game;
  if (g && !g.anim && !g.queue.length) return res(true); if (performance.now() - t0 > 10000) return rej(new Error('not idle')); setTimeout(f, 16); }; f(); })"""
KEY = {"U": "ArrowUp", "D": "ArrowDown", "L": "ArrowLeft", "R": "ArrowRight"}
scenes = json.load(open(os.path.join(HERE, "scenes.json")))
for s in scenes:
    mp3 = os.path.join(OUT, f"tts_{s['id']}.mp3")
    said = mp3[:-4] + ".txt"  # regenerate when the narration text changed
    if not os.path.exists(mp3) or not os.path.exists(said) or open(said).read() != s["say"]:
        subprocess.run([EDGE, "--voice", VOICE, "--rate=+2%", "--text", s["say"], "--write-media", mp3], check=True, capture_output=True)
        open(said, "w").write(s["say"])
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
# scene markers: a 10x10 px square in the bottom-right corner changes color at every scene start. Playwright's video
# clock drifts from wall time, so scene boundaries are found from these colors in the video itself, and the square
# is painted over in the final cut.
MARK = [(255, 0, 0), (0, 200, 0), (0, 0, 255), (255, 200, 0), (200, 0, 200), (0, 200, 200)]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME if os.path.exists(CHROME) else None, args=["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"])
    ctx = b.new_context(viewport={"width": W, "height": H}, record_video_dir=os.path.join(OUT, "raw"), record_video_size={"width": W, "height": H})
    pg = ctx.new_page()
    T0 = [None]
    def now(): return time.monotonic() - T0[0]
    def cap(t): pass  # captions are burned in afterwards from the final timeline
    def idle(): pg.evaluate(IDLE_JS)
    def keys(word, gap=0.42):
        for d in word:
            idle(); pg.keyboard.press(KEY[d]); pg.wait_for_timeout(int(gap * 1000))
        idle()
    def go(h, wait=900):
        pg.evaluate("h => location.hash = h", h); pg.wait_for_timeout(wait)
    def mark(k):
        c = MARK[k % len(MARK)]
        pg.evaluate("""c => { let d = document.getElementById('sync-mark'); if (!d) { d = document.createElement('div'); d.id = 'sync-mark';
          d.style.cssText = 'position:fixed;right:0;bottom:0;width:10px;height:10px;z-index:2147483647;pointer-events:none'; document.documentElement.appendChild(d); }
          d.style.background = `rgb(${c[0]},${c[1]},${c[2]})`; }""", list(c))
    def scene(sid, actions):
        s = next(x for x in scenes if x["id"] == sid)
        mark(len(timeline))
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
        timeline[-1]["end"] = now()
    # patch keys/go/waits to update captions while acting
    _wait = pg.wait_for_timeout
    def wait(ms):
        end = time.monotonic() + ms / 1000
        while time.monotonic() < end:
            if hasattr(pg, "on_tick"): pg.on_tick()
            rem = end - time.monotonic()
            if rem <= 0: break
            time.sleep(min(0.1, rem))  # Playwright's wait_for_timeout sometimes blocks ~5 s here; the browser records on its own
    pg.wait_for_timeout = wait

    pg.goto(BASE + "#/"); pg.wait_for_function("() => document.documentElement.dataset.ready === '1'")
    pg.evaluate("() => localStorage.clear()"); pg.reload(); pg.wait_for_function("() => document.documentElement.dataset.ready === '1'")
    # sync marker: a black screen until T0, found later with blackdetect
    pg.evaluate("() => { const d = document.createElement('div'); d.id = 'sync-black'; d.style.cssText = 'position:fixed;inset:0;background:#000;z-index:2147483647'; document.body.appendChild(d); }")
    pg.wait_for_timeout(1500)
    pg.evaluate("() => document.getElementById('sync-black').remove()")
    T0[0] = time.monotonic()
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
        pg.evaluate("() => { const e = document.getElementById('lab-l2'); window.scrollTo({top: e.getBoundingClientRect().top + scrollY - 70, behavior: 'smooth'}) }"); pg.wait_for_timeout(10500)
        pg.evaluate("() => window.scrollTo({top: 260, behavior: 'smooth'})")
    scene("lab2", [lab2])
    def ai():
        pg.evaluate("() => { const e = document.getElementById('lab-ai'); window.scrollTo({top: e.getBoundingClientRect().top + scrollY - 70, behavior: 'smooth'}) }"); pg.wait_for_timeout(9000)
        pg.evaluate("() => window.scrollBy({top: 260, behavior: 'smooth'})")
    scene("ai", [ai])
    def make():
        pg.evaluate("() => localStorage.setItem('homesync.editor', JSON.stringify({grid:['########','#o....H#','########','#o.....#','########'], tilt:false}))")
        go("#/make", 2500)
    scene("make", [make])
    def make2():
        pg.wait_for_timeout(600)
        pg.click(".palette button[data-t='.']"); pg.wait_for_timeout(500)
        box = pg.locator("#mboard").bounding_box(); cw = box["width"] / 8; ch = box["height"] / 5
        pg.mouse.click(box["x"] + cw * 6.5, box["y"] + ch * 2.5); pg.wait_for_timeout(4800)
        pg.click("#m-play"); pg.wait_for_timeout(900)
        w = pg.evaluate("() => window.__solve(window.__game.lv, window.__game.lv.starts).word"); keys(w, 0.3)
    scene("make2", [make2])
    def daily():
        pg.evaluate("() => document.getElementById('win')?.remove()")
        go("#/daily", 2500); pg.click("#d-status a.btn"); pg.wait_for_timeout(1500); keys("LUR", 0.6)
    scene("daily", [daily])
    def close():
        go("#/", 600); pg.evaluate("() => localStorage.clear()"); pg.wait_for_timeout(300)
    scene("close", [close])
    _wait(800)
    END = now()
    ctx.close(); b.close()

raw0 = glob.glob(os.path.join(OUT, "raw", "*.webm"))[0]
raw = os.path.join(OUT, "raw", "fixed.mkv")  # Playwright's webm can lack a duration header; remux to get one
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", raw0, "-c", "copy", raw], check=True)
dur_raw = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", raw], capture_output=True, text=True).stdout)
bd = subprocess.run(["ffmpeg", "-hide_banner", "-i", raw, "-vf", "blackdetect=d=0.5:pix_th=0.05", "-an", "-f", "null", "-"], capture_output=True, text=True).stderr
ends = [float(x) for x in re.findall(r"black_end:([\d.]+)", bd)]
st0 = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=start_time", "-of", "csv=p=0", raw], capture_output=True, text=True).stdout.strip()
st0 = float(st0) if st0 not in ("", "N/A") else 0.0
# T0 = the moment the black sync screen disappears. blackdetect reports absolute timestamps, while -ss before -i is
# relative to the file start, so subtract the stream's start_time.
lead = (ends[-1] - st0) if ends else max(0.0, dur_raw - END)
print("start_time", st0, "black_ends", ends, flush=True)
print("lead", round(lead, 2), "(fallback", round(dur_raw - END, 2), ")", flush=True)
import numpy as np
probe = subprocess.run(["ffmpeg", "-hide_banner", "-i", raw, "-vf", f"crop=6:6:{W-8}:{H-8},scale=1:1,showinfo", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True)
pts = [float(x) for x in re.findall(rb"pts_time:([\d.]+)", probe.stderr)]
rgb = np.frombuffer(probe.stdout, dtype=np.uint8).reshape(-1, 3).astype(int)
n = min(len(pts), len(rgb)); pts, rgb = pts[:n], rgb[:n]
bounds_v, i = [], 0
for k in range(len(timeline)):
    c = np.array(MARK[k % len(MARK)])
    while i < n and np.abs(rgb[i] - c).max() > 70: i += 1
    if i >= n: raise SystemExit(f"marker for scene {k} not found")
    bounds_v.append(pts[i]); 
bounds_v.append(pts[-1])
print("scene starts in video", [round(x, 2) for x in bounds_v], flush=True)
# Each scene is fitted to its narration: frozen frames (the page waiting, or the machine stalling) are dropped with
# mpdecimate (only for scenes that ran longer than their narration), then the clip is padded with its last frame or gently sped up (at most 1.6x) to the narration length.
# This keeps the video honest (every frame is the real app) while making it independent of machine load.
clips, t_new = [], 0.0
for k, s in enumerate(timeline):
    a = bounds_v[k]; e = bounds_v[k + 1] if k + 1 < len(timeline) else bounds_v[k] + (s["end"] - s["start"])
    tmp = os.path.join(OUT, f"seg{k:02}.mp4")
    overran = (e - a) > s["dur"] + 1.5
    vf0 = "fps=30"
    if overran:  # find frozen stretches and shrink them all by the same factor so actions keep their place in the narration
        fd = subprocess.run(["ffmpeg", "-hide_banner", "-ss", f"{a:.3f}", "-to", f"{e:.3f}", "-i", raw, "-vf", "fps=30,freezedetect=n=0.002:d=0.6", "-an", "-f", "null", "-"],
                            capture_output=True, text=True).stderr
        st = [float(x) for x in re.findall(r"freeze_start: ([\d.]+)", fd)]
        en = [float(x) for x in re.findall(r"freeze_end: ([\d.]+)", fd)]
        en += [e - a] * (len(st) - len(en))
        fr = [(x, y) for x, y in zip(st, en) if y - x > 0.6]
        frozen = sum(y - x for x, y in fr); motion = (e - a) - frozen
        r = max(0.0, (s["dur"] + 0.7 - motion)) / frozen if frozen else 1
        cuts = [(x + max(0.15, (y - x) * min(1, r)), y) for x, y in fr]
        cuts = [(x, y) for x, y in cuts if y - x > 0.05]
        if cuts:
            vf0 += ",select='not(" + "+".join(f"between(t,{x:.3f},{y:.3f})" for x, y in cuts) + ")',setpts=N/30/TB"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{a:.3f}", "-to", f"{e:.3f}", "-i", raw, "-vf", vf0,
                    "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", tmp], check=True)
    ld = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", tmp], capture_output=True, text=True).stdout)
    target = s["dur"] + 0.7
    if ld > target:
        f = min(1.6, ld / target); vf = f"setpts=PTS/{f:.4f}"; out_len = ld / f
        if out_len < target: vf += f",tpad=stop_mode=clone:stop_duration={target - out_len:.3f}"; out_len = target
    else:
        vf = f"tpad=stop_mode=clone:stop_duration={target - ld:.3f}"; out_len = target
    fit = os.path.join(OUT, f"fit{k:02}.mp4")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp, "-vf", vf + f",fps=30,drawbox=x={W-12}:y={H-12}:w=12:h=12:color=0xf2f4f6:t=fill", "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", fit], check=True)
    os.remove(tmp)
    s["new_start"], s["new_len"] = t_new, out_len
    print("fit", s["id"], "real", round(s["end"] - s["start"], 1), "kept", round(ld, 1), "->", round(out_len, 1), flush=True)
    t_new += out_len; clips.append(fit)
    sc = next(x for x in scenes if x["id"] == s["id"]); cs = chunks(sc["say"]); tot = sum(len(c) for c in cs); acc = t_new - out_len
    for c in cs:
        d = s["dur"] * len(c) / tot; srt.append((acc, acc + d, c)); acc += d
json.dump(timeline, open(os.path.join(OUT, "timeline.json"), "w"), indent=1)
lst = os.path.join(OUT, "clips.txt")
open(lst, "w").write("".join(f"file '{c}'\n" for c in clips))
def ts(t): return f"{int(t//3600):02}:{int(t%3600//60):02}:{int(t%60):02},{int(round(t*1000))%1000:03}"
srt_path = os.path.join(OUT, "demo.srt")
with open(srt_path, "w") as f:
    for i, (a, e, c) in enumerate(srt, 1): f.write(f"{i}\n{ts(a)} --> {ts(e)}\n{c}\n\n")
inputs, filt = ["-f", "concat", "-safe", "0", "-i", lst], []
for k, s in enumerate(timeline):
    inputs += ["-i", os.path.join(OUT, f"tts_{s['id']}.mp3")]
    ms = int(s["new_start"] * 1000); filt.append(f"[{k+1}]adelay={ms}|{ms}[a{k}]")
filt.append("".join(f"[a{k}]" for k in range(len(timeline))) + f"amix=inputs={len(timeline)}:normalize=0[a]")
style = "FontName=Pretendard SemiBold,FontSize=17,PrimaryColour=&H00FFFFFF,BackColour=&H28281F19,BorderStyle=4,Outline=10,Shadow=0,MarginV=22"
filt.append(f"[0:v]subtitles={srt_path}:force_style='{style}'[v]")
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *inputs, "-filter_complex", ";".join(filt), "-map", "[v]", "-map", "[a]",
                "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "160k", os.path.join(OUT, "demo.mp4")], check=True)
for c in clips: os.remove(c)
os.remove(lst)
shutil.rmtree(os.path.join(OUT, "raw"), ignore_errors=True)
print("done", round(t_new, 1), "s")
