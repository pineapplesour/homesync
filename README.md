# Homesync

**You could be on any lit tile. Every command moves every possible you. Find one set of moves that brings them all home.**

Live: https://homesync-10f.pages.dev

Homesync is a browser puzzle game about acting under uncertainty. A robot has lost its position. All it knows is that it is on one of the lit tiles. Each arrow you press moves *every* possible position the same way. A wall stops some of them and not others, so possibilities catch up with each other and merge. You win when the only possibility left is standing on home.

Under the hood this is a real problem: a sequence that sends every state of a machine to one state is a *synchronizing word* (reset sequence). Factories use the same idea to orient parts without sensors, and the Černý conjecture about how long such words must be has been open since the 1960s.

## What is in it

- **26 campaign levels** in 5 chapters: plain walls, ice (keep sliding), conveyor belts (push one tile), and tilt levels (everyone slides to the wall, like a tray of loose parts).
- **Exact solver** in the browser: breadth-first search over *sets* of tiles. It sets each level's par and powers the **Hint** button (the next optimal move from wherever you are).
- **Daily puzzle**: generated from the date with a seeded generator, checked by the solver before you see it. Everyone gets the same board.
- **Level editor** (Make): paint walls, ice, belts, possible yous and home. The solver says instantly whether the level is solvable and how short it can be. If two possibilities can never meet, it marks them red as proof that no single sequence exists. Share the level as a link.
- **Lab**: how the levels were tested with simulated players, and what changed after the first test. You can run the bots on any level in your browser.
- Keyboard (arrows/WASD, Z undo, R restart, H hint), swipe and on-screen arrows on phones. Progress is stored only in your browser.

## How it was tested

| Test | What it checks | Command |
| --- | --- | --- |
| Unit tests (10) | movement rules, solver optimality (brute force to depth 5), unsolvable proof, every campaign level solves at its par, share links, deterministic daily | `npm test` |
| Bot playtests | random, greedy and merge-two-at-a-time bots play every level 60 times; difficulty model; level ordering | `node tools/build_pack.mjs v2` |
| End-to-end (Chromium, desktop + phone) | solve level 1 by keyboard for 3 stars, merge counter, undo, follow hints to par, all 26 levels solve through the UI, editor verdicts, share link, daily, Lab, no console errors, no horizontal overflow on phone | `python e2e/smoke.py http://127.0.0.1:8941/` |

The first level pack (`tools/packs/pack-v1.json`, ordered by optimal length; it used the first version of level 2, kept as `v1_grid` in `tools/intro_levels.json`) had a hand-made level 2 that was much harder than the levels after it, and par turned out to be a poor guide to difficulty. The current pack is ordered by measured difficulty. Details and numbers are on the Lab page. The bots are not people; the difficulty formula is an assumption that has not yet been checked against human solve times.

## Run locally

```sh
python3 -m http.server 8941 -d site   # then open http://127.0.0.1:8941
npm test                               # Node 20+
npm run levels                         # regenerate candidates and the level pack (about a minute)
```

No build step, no dependencies at runtime, no accounts, no tracking.

## Layout

- `site/engine.js` movement rules, solver, pair merging, share-link encoding
- `site/bots.js` simulated players and the difficulty model
- `site/gen.js` seeded level generator (offline search and Daily)
- `site/app.js`, `site/index.html`, `site/style.css` the game, editor and Lab
- `tools/` level search and pack building; `tools/intro_levels.json` hand-made tutorial levels
- `test/` unit tests, `e2e/` browser test, `video/` demo recording script

## Credits and reused parts

Built solo by Hyeongbin Park (Yonsei University student) during the Silicon Valley Buildathon, November-December 2026. All code and levels are original.

- [Pretendard](https://github.com/orioncactus/pretendard) font (SIL Open Font License), loaded from jsDelivr
- Colors follow the public Toss design system palette
- Testing and video: Node.js test runner, [Playwright](https://playwright.dev) (Apache-2.0), ffmpeg, [edge-tts](https://github.com/rany2/edge-tts) for the demo narration voice
- Hosting: Cloudflare Pages
- Ideas from the literature: D. Eppstein, "Reset sequences for monotonic automata", SIAM J. Computing 19(3), 1990 (the merge-two-at-a-time strategy); J. Černý (1964) and M. V. Volkov, "Synchronizing automata and the Černý conjecture", LATA 2008
- AI coding assistance: Claude (Anthropic) was used while writing code and text

## License

MIT
