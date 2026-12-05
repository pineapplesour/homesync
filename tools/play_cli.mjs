// Text interface to the real game engine, used by the AI think-aloud playtester (tools/ai_playtest.sh).
// usage: node tools/play_cli.mjs LEVEL_ID MOVES      MOVES = letters U D L R, replayed from the start every time
// Prints the board after the moves. Each call is appended to $PLAYLOG (JSON lines) for measurement.
import { readFileSync, appendFileSync } from "node:fs";
import { parseLevel, step, isWin, distToHome } from "../site/engine.js";
const [id, movesRaw = ""] = process.argv.slice(2);
const levels = JSON.parse(readFileSync(new URL("../site/data/levels.json", import.meta.url)));
const def = levels.find((l) => l.id === id);
if (!def) { console.log("unknown level"); process.exit(1); }
const lv = parseLevel(def);
const moves = movesRaw.toUpperCase().replace(/[^UDLR]/g, "");
let groups = new Map(lv.starts.map((c) => [c, 1]));
for (const d of moves) {
  const next = new Map();
  for (const [c, n] of groups) { const t = step(lv, [c], d)[0]; next.set(t, (next.get(t) || 0) + n); }
  groups = next;
}
const dist = distToHome(lv);
const rows = [];
for (let y = 0; y < lv.h; y++) {
  let r = "";
  for (let x = 0; x < lv.w; x++) {
    const i = y * lv.w + x, n = groups.get(i);
    if (n) r += i === lv.home ? "@" : n > 9 ? "*" : String(n);
    else r += i === lv.home ? "H" : lv.cells[i];
  }
  rows.push(r);
}
const cells = [...groups.keys()].sort((a, b) => a - b);
const won = isWin(lv, cells);
console.log(`Level ${def.id}${def.name ? ` "${def.name}"` : ""}${lv.tilt ? " (TILT level: every command slides everyone until a wall)" : ""}`);
if (def.hint) console.log(`Level text: ${def.hint}`);
console.log(`Moves so far (${moves.length}): ${moves || "(none)"}`);
console.log(rows.join("\n"));
console.log(`Possible yous left: ${groups.size}${won ? "  SOLVED: the only possible you is home." : ""}`);
if (cells.some((c) => dist[c] < 0)) console.log("WARNING: a possible you is stuck where home can't be reached.");
if (process.env.PLAYLOG) appendFileSync(process.env.PLAYLOG, JSON.stringify({ id, moves, left: groups.size, won, t: Date.now() }) + "\n");
