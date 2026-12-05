// Offline level search: generate many seeded levels, keep the solvable ones, playtest them with the bots.
// usage: node tools/gen.mjs N_SEEDS OUT.json
import { writeFileSync } from "node:fs";
import { parseLevel, solve, distToHome } from "../site/engine.js";
import { generate } from "../site/gen.js";
import { playtest } from "../site/bots.js";
const N = +process.argv[2] || 2000, out = process.argv[3] || "tools/out/candidates.json", TYPE = process.argv[4], OFF = TYPE ? 100000 : 0;
const res = [];
for (let s = OFF + 1; s <= OFF + N; s++) {
  const def = generate(s, { type: TYPE });
  if (!def) continue;
  const lv = parseLevel(def);
  const dist = distToHome(lv);
  if (lv.starts.some((c) => dist[c] < 0)) continue;
  const sol = solve(lv, lv.starts, { maxNodes: 80000 });
  if (!sol.word || sol.word.length < 6 || sol.word.length > 28) continue;
  const p = playtest(lv, { runs: 30 });
  res.push({ ...def, report: p });
}
writeFileSync(out, JSON.stringify(res));
const by = {};
for (const r of res) (by[r.type] ||= []).push(r);
for (const [t, a] of Object.entries(by)) console.log(t, a.length, "par", Math.min(...a.map((x) => x.report.par)), "-", Math.max(...a.map((x) => x.report.par)));
console.log("kept", res.length, "of", N);
