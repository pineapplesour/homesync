// Seeded level generator, shared by tools/gen.mjs (offline level search) and the in-browser Daily puzzle.
// Every generated level is checked by the exact solver; levels it cannot solve within budget are rejected.
import { parseLevel, solve, rng, distToHome } from "./engine.js";

const TYPES = ["step", "step", "ice", "conveyor", "tilt"];

function blank(w, h) {
  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? "#" : ".")));
}

function connected(g) {
  const h = g.length, w = g[0].length;
  const floor = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (g[y][x] !== "#") floor.push([x, y]);
  if (!floor.length) return false;
  const seen = new Set([floor[0].join()]), q = [floor[0]];
  while (q.length) {
    const [x, y] = q.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = [x + dx, y + dy].join();
      if (g[y + dy]?.[x + dx] && g[y + dy][x + dx] !== "#" && !seen.has(k)) { seen.add(k); q.push([x + dx, y + dy]); }
    }
  }
  return seen.size === floor.length;
}

// One attempt. Returns a level def or null.
export function generate(seed, { type, w, h } = {}) {
  const r = rng(seed);
  const pick = (a) => a[(r() * a.length) | 0];
  type = type || pick(TYPES);
  w = w || 6 + ((r() * 4) | 0);
  h = h || 6 + ((r() * 3) | 0);
  const g = blank(w, h);
  const inner = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) inner.push([x, y]);
  const wallRate = type === "tilt" ? 0.16 + r() * 0.1 : 0.12 + r() * 0.14;
  for (const [x, y] of inner) if (r() < wallRate) g[y][x] = "#";
  if (!connected(g)) return null;
  const floor = inner.filter(([x, y]) => g[y][x] === ".");
  if (floor.length < 8) return null;
  if (type === "ice") for (const [x, y] of floor) if (r() < 0.22) g[y][x] = "~";
  if (type === "conveyor") for (const [x, y] of floor) if (r() < 0.1) g[y][x] = pick([">", "<", "^", "v"]);
  const plain = floor.filter(([x, y]) => g[y][x] === ".");
  if (plain.length < 4) return null;
  const walls = ([x, y]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => g[y + dy][x + dx] === "#").length;
  const homeable = type === "tilt" ? plain.filter((c) => walls(c) >= 2) : plain;
  if (!homeable.length) return null;
  const [hx, hy] = pick(homeable);
  g[hy][hx] = "H";
  const rest = plain.filter(([x, y]) => !(x === hx && y === hy));
  const fog = r() < 0.3;
  const k = fog ? rest.length : 3 + ((r() * 4) | 0);
  const shuffled = rest.map((c) => [r(), c]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
  for (const [x, y] of shuffled.slice(0, k)) g[y][x] = "o";
  const def = { id: `g${seed}`, name: "", mode: type === "tilt" ? "tilt" : "step", grid: g.map((row) => row.join("")), seed, type, fog };
  return def;
}

// Generate until a level with par in [minPar, maxPar] is found (used by Daily).
export function generateSolved(seed, { minPar = 8, maxPar = 22, tries = 400, type, maxNodes = 60000 } = {}) {
  for (let t = 0; t < tries; t++) {
    const def = generate(seed * 1000 + t, { type });
    if (!def) continue;
    const lv = parseLevel(def);
    const dist = distToHome(lv);
    if (lv.starts.some((c) => dist[c] < 0)) continue;
    const sol = solve(lv, lv.starts, { maxNodes });
    if (sol.word && sol.word.length >= minPar && sol.word.length <= maxPar) return { def, par: sol.word.length, solution: sol.word };
  }
  return null;
}
