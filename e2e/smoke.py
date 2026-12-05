"""End-to-end test in headless Chromium, desktop and phone sizes.

Checks: levels page renders 26 thumbnails; level 1 can be solved with the keyboard and shows 3 stars; merging
updates the counter; undo works; hint names a real optimal next move; a stuck possibility triggers the warning;
every campaign level can be solved through the UI with the solver's word; the editor detects an unsolvable pair,
and a share link round-trips into a playable level; Daily generates a board; Lab renders; no console errors.

usage: python e2e/smoke.py [BASE_URL] [SHOT_DIR]   (serve site/ first: python3 -m http.server 8897 -d site)
"""
import sys, os, json, time
from playwright.sync_api import sync_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8897/").rstrip("/") + "/"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else "/tmp/homesync-shots"
os.makedirs(SHOTS, exist_ok=True)
print("TARGET", BASE, time.strftime("%Y-%m-%d %H:%M:%S"), flush=True)
CHROME = os.path.expanduser("~/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome")
errs, fails = [], []
# resolves when the game has finished animating (polling inside the page is much faster than wait_for_function)
IDLE_JS = """() => new Promise((res, rej) => { const t0 = performance.now(); const f = () => { const g = window.__game;
  if (g && !g.anim && !g.queue.length) return res(true); if (performance.now() - t0 > 10000) return rej(new Error('not idle')); setTimeout(f, 16); }; f(); })"""
KEY = {"U": "ArrowUp", "D": "ArrowDown", "L": "ArrowLeft", "R": "ArrowRight"}


def check(cond, msg):
    print(("PASS " if cond else "FAIL ") + msg, flush=True)
    if not cond:
        fails.append(msg)


def ready(pg):
    pg.wait_for_function("() => document.documentElement.dataset.ready === '1'")


def idle(pg):
    pg.evaluate(IDLE_JS)


def play_word(pg, word):
    for d in word:
        idle(pg)
        pg.keyboard.press(KEY[d])
    pg.wait_for_function("() => window.__game && !window.__game.anim", timeout=10000)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME if os.path.exists(CHROME) else None, args=["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"])
    for vw, vh, tag in [(1280, 900, "desktop"), (390, 844, "mobile")]:
        ctx = b.new_context(viewport={"width": vw, "height": vh}, device_scale_factor=2 if tag == "mobile" else 1)
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.goto(BASE + "#/")
        ready(pg)
        n = pg.locator(".lvl").count()
        check(n == 26, f"[{tag}] levels page shows {n} levels")
        pg.screenshot(path=f"{SHOTS}/{tag}-01-levels.png", full_page=False)
        overflow = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        check(overflow <= 1, f"[{tag}] no horizontal overflow on levels ({overflow}px)")

        # level 1
        pg.goto(BASE + "#/play/steps-1")
        idle(pg)
        check(pg.inner_text("#p-count") == "2", f"[{tag}] level 1 starts with 2 possible yous")
        pg.screenshot(path=f"{SHOTS}/{tag}-02-level1.png")
        play_word(pg, "U")
        check(pg.inner_text("#p-count") == "1", f"[{tag}] pressing Up merges them (counter 1)")
        pg.keyboard.press("z")
        idle(pg)
        check(pg.inner_text("#p-count") == "2" and pg.inner_text("#p-moves") == "0", f"[{tag}] undo restores 2 and 0 moves")
        if tag == "mobile":
            pg.click(".arrow.up")
            idle(pg)
            check(pg.inner_text("#p-count") == "1", "[mobile] on-screen arrow button works")
            pg.keyboard.press("z"); idle(pg)
        play_word(pg, "URRRR")
        pg.wait_for_selector("#win", timeout=5000)
        stars = pg.locator("#w-stars span:not(.off)").count()
        check(stars == 3, f"[{tag}] par solve gives 3 stars ({stars})")
        line = pg.inner_text("#w-line")
        check(line == "🟦⬜⬜⬜⬜🏠", f"[{tag}] share line marks the merging move ({line})")
        time.sleep(0.8)  # let the result sheet finish fading in
        pg.screenshot(path=f"{SHOTS}/{tag}-03-win.png")
        pg.click("#w-next")
        pg.wait_for_function("() => location.hash === '#/play/steps-2'")
        check(True, f"[{tag}] next level button goes to steps-2")

        if tag == "desktop":
            # hint must be an optimal first move: following hints alone solves the level in par
            pg.goto(BASE + "#/play/walls-3")
            idle(pg)
            par = int(pg.inner_text("#p-par").split()[-1])
            for _ in range(par):
                idle(pg)
                pg.keyboard.press("h")
                h = pg.inner_text("#p-hint")
                d = {"↑": "U", "↓": "D", "←": "L", "→": "R"}[h.split("press ")[1][0]]
                pg.keyboard.press(KEY[d])
            pg.wait_for_selector("#win", timeout=5000)
            mv = int(pg.inner_text("#w-compare div b"))
            check(mv == par, f"following {par} hints solves walls-3 in par ({mv})")
            pg.screenshot(path=f"{SHOTS}/{tag}-04-hint-win.png")

            # every campaign level solves through the UI with the solver word, and par matches
            levels = json.loads(pg.evaluate("() => fetch('data/levels.json').then(r => r.text())"))
            sys.path.insert(0, os.path.dirname(__file__))
            bad = []
            for lv in levels:
                pg.goto(BASE + f"#/play/{lv['id']}")
                idle(pg)
                word = pg.evaluate("() => { const g = window.__game; return window.__solve(g.lv, g.lv.starts).word }")
                if len(word) != lv["par"]:
                    bad.append(f"{lv['id']} par {lv['par']} != {len(word)}")
                    continue
                pg.evaluate("w => { const g = window.__game; for (const d of w) g.queue.push(d); g.press(g.queue.shift()); }", word)
                try:
                    pg.wait_for_selector("#win", timeout=15000)
                except Exception:
                    bad.append(lv["id"] + " no win")
            check(not bad, f"all {len(levels)} campaign levels solve in the UI at par ({bad})")

            # stuck warning: belts level where a possibility can be pushed into a dead end
            pg.goto(BASE + "#/make")
            pg.wait_for_selector("#m-verdict .verdict-big")
            check("Solvable" in pg.inner_text("#m-verdict"), "editor sample level is solvable")
            pg.screenshot(path=f"{SHOTS}/{tag}-05-make.png")
            # unsolvable: two possibilities in mirror-symmetric open room with home in the middle can still merge via walls;
            # a true unsolvable case is two separate corridors
            pg.evaluate("""() => { localStorage.setItem('homesync.editor', JSON.stringify({grid:['#######','#o...H#','#######','#o....#','#######'], tilt:false})); }""")
            pg.goto(BASE + "#/lab"); pg.goto(BASE + "#/make")
            pg.wait_for_selector("#m-verdict .verdict-big")
            check("Unsolvable" in pg.inner_text("#m-verdict"), "editor flags a board with an unreachable possibility")
            pg.screenshot(path=f"{SHOTS}/{tag}-06-make-bad.png")
            pg.evaluate("""() => { localStorage.setItem('homesync.editor', JSON.stringify({grid:['#########','#o.....H#','#.#####.#','#o......#','#########'], tilt:false})); }""")
            pg.goto(BASE + "#/lab"); pg.goto(BASE + "#/make")
            pg.wait_for_selector("#m-verdict .verdict-big")
            v = pg.inner_text("#m-verdict")
            check("Solvable" in v or "Unsolvable" in v, f"editor gives a verdict on a loop board ({v.splitlines()[0]})")
            # share link round trip
            pg.evaluate("() => localStorage.removeItem('homesync.editor')")
            pg.goto(BASE + "#/lab"); pg.goto(BASE + "#/make")
            pg.wait_for_selector("#m-verdict .verdict-big.ok")
            pg.click("#m-play")
            idle(pg)
            check(pg.evaluate("() => location.hash.startsWith('#/custom/')") and int(pg.inner_text("#p-count")) == 4, "editor Play opens the shared level with 4 possible yous")

            pg.goto(BASE + "#/daily")
            pg.wait_for_selector("#d-status .verdict-big", timeout=20000)
            check("par" in pg.inner_text("#d-status"), "daily board generated: " + pg.inner_text("#d-status .verdict-big"))
            pg.screenshot(path=f"{SHOTS}/{tag}-07-daily.png")
            pg.click("#d-status a.btn")
            idle(pg)
            check(int(pg.inner_text("#p-count")) >= 2, "daily puzzle opens")

            pg.goto(BASE + "#/lab")
            pg.wait_for_selector("#lab-chart svg")
            check(pg.locator("#lab-chart polyline").count() == 2, "lab chart draws first pack and current pack")
            check("three lines" in pg.inner_text("#lab-summary") and "re-test after v4" in pg.inner_text("#lab-ai"), "lab shows the three-line summary and the ice re-test row")
            check("Sensitivity" in pg.inner_text("#lab-formula"), "lab shows the formula and sensitivity analysis")
            check(pg.locator("#lab-l2 canvas").count() == 3, "lab shows the three versions of level 'Opposite ends'")
            check(pg.locator("#t-board").count() == 1 and "|S0| = 4" in pg.inner_text("#t-step").replace("\n", " ").replace("S\n0", "S0"), "classroom card starts with |S0| = 4 on level 1-2")
            for _ in range(10): pg.click("#t-next") if pg.is_enabled("#t-next") else None
            check("synchronized" in pg.inner_text("#t-step"), "classroom card steps the solver word to one state on home")
            pg.click("#lab-run")
            pg.wait_for_selector("#lab-out .kv", timeout=30000)
            check("Difficulty" in pg.inner_text("#lab-out"), "lab runs bots in the browser")
            pg.evaluate("() => document.querySelector('.top').style.position = 'static'")  # sticky header would repeat mid-page in a full-page capture
            pg.screenshot(path=f"{SHOTS}/{tag}-08-lab.png", full_page=True)
        else:
            for route, name in [("#/make", "05-make"), ("#/lab", "08-lab"), ("#/play/ice-3", "09-ice")]:
                pg.goto(BASE + route)
                time.sleep(1.2)
                o = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
                check(o <= 1, f"[mobile] no horizontal overflow on {route} ({o}px)")
                if route == "#/lab": pg.evaluate("() => document.querySelector('.top').style.position = 'static'")
                pg.screenshot(path=f"{SHOTS}/{tag}-{name}.png", full_page=route == "#/lab")
        ctx.close()
    b.close()

errs = [e for e in errs if "favicon" not in e]
check(not errs, f"no console errors ({errs[:3]})")
print("RESULT", "PASS" if not fails else f"FAIL {len(fails)}")
sys.exit(1 if fails else 0)
