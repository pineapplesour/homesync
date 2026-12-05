// Build a level pack from hand-made intro levels + generated candidates, then playtest every level.
// usage: node tools/build_pack.mjs v1|v2 OUT.json
//   v1 = my first design rule: spread each chapter across optimal length (par) and order by par.
//   v2/v3 = rule after the first playtest (v3 = same rule, after the second playtest showed the redesigned
//        tutorial level was now mashable; the tutorial order also changed): order by measured difficulty, drop "mashable" levels (random bot wins
//        >= 20% of runs; the candidate filter uses < 12% on 30 runs to leave a margin), drop levels where the merge-two-at-a-time bot gets trapped, and avoid
//        difficulty drops inside a chapter. See LAB.md.
import { readFileSync, writeFileSync } from "node:fs";
import { parseLevel } from "../site/engine.js";
import { playtest } from "../site/bots.js";
const ver = process.argv[2] || "v1", out = process.argv[3] || `tools/out/pack-${ver}.json`;
const cand = [...JSON.parse(readFileSync("tools/out/candidates.json", "utf8")), ...JSON.parse(readFileSync("tools/out/candidates-tilt.json", "utf8"))];
const intro = JSON.parse(readFileSync("tools/intro_levels.json", "utf8"));
const CH = [
  { id: "steps", title: "First steps", type: "step", introN: 4, n: 2 },
  { id: "walls", title: "Walls are friends", type: "step", introN: 0, n: 5 },
  { id: "ice", title: "Ice", type: "ice", introN: 1, n: 4 },
  { id: "belts", title: "Conveyors", type: "conveyor", introN: 1, n: 4 },
  { id: "tilt", title: "Tilt the tray", type: "tilt", introN: 1, n: 4 },
];
const used = new Set();
// v2 difficulty band per chapter: each new mechanic restarts a little lower, and the ceiling rises slowly.
const RAMP = { steps: [22, 40], walls: [30, 55], ice: [30, 60], belts: [34, 64], tilt: [36, 70] };
function spread(a, n) { // n items evenly spaced through a sorted array
  if (a.length <= n) return a.slice();
  return Array.from({ length: n }, (_, i) => a[Math.round((i * (a.length - 1)) / (n - 1))]);
}
const pack = [];
for (const ch of CH) {
  const intros = intro.filter((l) => l.chapter === ch.id).slice(0, ch.introN);
  let pool = cand.filter((c) => c.type === ch.type && !used.has(c.seed) && c.grid.length <= 8 && c.grid[0].length <= 9);
  let picks;
  if (ver === "v1") { // note: v1 used the first version of "Opposite ends" (v1_grid in intro_levels.json) as level 1-2
    pool = pool.filter((c) => (ch.id === "steps" ? c.report.par <= 9 : true));
    pool.sort((a, b) => a.report.par - b.report.par || a.seed - b.seed);
    picks = spread(pool, ch.n);
    picks.sort((a, b) => a.report.par - b.report.par);
  } else {
    pool = pool.filter((c) => c.report.random.rate < 0.12 && c.report.pairs !== null && c.report.starts <= 24);
    const [lo, hi] = RAMP[ch.id];
    pool = pool.filter((c) => c.report.difficulty >= lo && c.report.difficulty <= hi);
    pool.sort((a, b) => a.report.difficulty - b.report.difficulty || a.seed - b.seed);
    picks = spread(pool, ch.n);
    picks.sort((a, b) => a.report.difficulty - b.report.difficulty);
  }
  picks.forEach((p) => used.add(p.seed));
  const lv = [...intros, ...picks.map((p) => ({ grid: p.grid, mode: p.mode, seed: p.seed, fog: p.fog }))];
  lv.forEach((l, i) => pack.push({ id: `${ch.id}-${i + 1}`, chapter: ch.id, chapterTitle: ch.title, name: l.name || "", mode: l.mode || "step", grid: l.grid, seed: l.seed ?? null, hint: l.hint || "" }));
}
for (const l of pack) l.report = playtest(parseLevel(l), { runs: 60, seed: 7 });
writeFileSync(out, JSON.stringify(pack, null, 1));
for (const l of pack) { const r = l.report; console.log(l.id.padEnd(9), "par", String(r.par).padStart(2), "diff", String(r.difficulty).padStart(3), "rand", r.random.rate.toFixed(2), "greedy<=1.5par", r.greedy.good.toFixed(2), "pairs", r.pairs, "starts", r.starts); }
