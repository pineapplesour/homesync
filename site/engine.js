// Homesync engine: pure functions shared by the browser game, the solver, the bots and the tests.
//
// A level is a grid of characters:
//   '#' wall   '.' floor   'o' floor where you might be (a "possible you")   'H' home
//   '~' ice (you keep sliding while on ice)   '>' '<' '^' 'v' conveyor (pushes you one cell after you land)
// Every command moves *every* possible you the same way. Possibilities never block each other: they are
// not clones, they are your uncertainty. When two land on the same cell they become one. You win when the
// only cell left is home. Mathematically this is a synchronizing ("reset") word of a deterministic automaton.

export const DIRS = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
export const DIR_KEYS = ["U", "R", "D", "L"];
const CONVEYOR = { ">": "R", "<": "L", "^": "U", v: "D" };

export function parseLevel(def) {
  const rows = def.grid;
  const h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const cells = [];
  let home = -1;
  const starts = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = rows[y][x] ?? "#";
      cells.push(c === "o" || c === "H" ? "." : c);
      if (c === "o") starts.push(y * w + x);
      if (c === "H") { if (home >= 0) throw new Error(`level ${def.id}: two homes`); home = y * w + x; }
    }
  }
  if (home < 0) throw new Error(`level ${def.id}: no home`);
  if (!starts.length) throw new Error(`level ${def.id}: no starting cells`);
  const lv = { ...def, w, h, cells, home, starts: [...new Set(starts)].sort((a, b) => a - b), tilt: def.mode === "tilt" };
  lv.next = buildTransitions(lv);
  return lv;
}

function walkable(lv, x, y) {
  return x >= 0 && y >= 0 && x < lv.w && y < lv.h && lv.cells[y * lv.w + x] !== "#";
}

// Move one cell in direction d; returns the destination cell and the path (for animation).
export function moveCell(lv, cell, d) {
  const [dx, dy] = DIRS[d];
  let x = cell % lv.w, y = (cell / lv.w) | 0;
  const path = [cell];
  const push = () => path.push(y * lv.w + x);
  // 1. the step itself (tilt levels slide until a wall)
  let guard = 0;
  do {
    if (!walkable(lv, x + dx, y + dy)) break;
    x += dx; y += dy; push();
    if (++guard > 400) break;
  } while (lv.tilt || lv.cells[y * lv.w + x] === "~");
  // 2. conveyors push one cell at a time, and can chain (also into ice)
  let seen = 0;
  for (;;) {
    const c = lv.cells[y * lv.w + x];
    const cd = CONVEYOR[c];
    if (!cd || ++seen > 64) break;
    const [cx, cy] = DIRS[cd];
    if (!walkable(lv, x + cx, y + cy)) break;
    x += cx; y += cy; push();
    while (lv.cells[y * lv.w + x] === "~" && walkable(lv, x + cx, y + cy)) { x += cx; y += cy; push(); }
  }
  return { to: y * lv.w + x, path };
}

function buildTransitions(lv) {
  const next = {};
  for (const d of DIR_KEYS) {
    next[d] = new Int32Array(lv.cells.length).fill(-1);
    for (let i = 0; i < lv.cells.length; i++) if (lv.cells[i] !== "#") next[d][i] = moveCell(lv, i, d).to;
  }
  return next;
}

// Apply one command to a set of cells (sorted unique array).
export function step(lv, set, d) {
  const t = lv.next[d];
  const out = new Set();
  for (const c of set) out.add(t[c]);
  return [...out].sort((a, b) => a - b);
}

export function run(lv, set, word) {
  for (const d of word) set = step(lv, set, d);
  return set;
}

export const isWin = (lv, set) => set.length === 1 && set[0] === lv.home;
const key = (set) => set.join(",");

// Shortest command word from `set` to {home}. Breadth-first search over sets of cells.
// Returns {word, nodes} or {word:null} if unsolvable / over the node budget.
export function solve(lv, set = lv.starts, { maxNodes = 300000 } = {}) {
  if (isWin(lv, set)) return { word: "", nodes: 1 };
  const prev = new Map([[key(set), null]]);
  let frontier = [set], nodes = 1;
  while (frontier.length) {
    const nf = [];
    for (const s of frontier) {
      for (const d of DIR_KEYS) {
        const n = step(lv, s, d), k = key(n);
        if (prev.has(k)) continue;
        prev.set(k, [key(s), d]);
        nodes++;
        if (isWin(lv, n)) {
          let word = "", cur = k;
          while (prev.get(cur)) { const [p, dd] = prev.get(cur); word = dd + word; cur = p; }
          return { word, nodes };
        }
        nf.push(n);
      }
      if (nodes > maxNodes) return { word: null, nodes, budget: true };
    }
    frontier = nf;
  }
  return { word: null, nodes };
}

// Distances from every single cell to home (BFS over single cells, reversed graph).
export function distToHome(lv) {
  const n = lv.cells.length, rev = Array.from({ length: n }, () => []);
  for (const d of DIR_KEYS) for (let i = 0; i < n; i++) if (lv.next[d][i] >= 0) rev[lv.next[d][i]].push(i);
  const dist = new Int32Array(n).fill(-1);
  dist[lv.home] = 0;
  const q = [lv.home];
  for (let qi = 0; qi < q.length; qi++) for (const p of rev[q[qi]]) if (dist[p] < 0) { dist[p] = dist[q[qi]] + 1; q.push(p); }
  return dist;
}

// Shortest word that merges two cells (BFS over pairs). Used by the "merge two at a time" bot.
export function mergePair(lv, a, b, maxNodes = 200000) {
  const k = (x, y) => (x < y ? x * 65536 + y : y * 65536 + x);
  const prev = new Map([[k(a, b), null]]);
  let frontier = [[a, b]];
  while (frontier.length) {
    const nf = [];
    for (const [x, y] of frontier) {
      for (const d of DIR_KEYS) {
        const nx = lv.next[d][x], ny = lv.next[d][y], kk = k(nx, ny);
        if (prev.has(kk)) continue;
        prev.set(kk, [k(x, y), d]);
        if (nx === ny) {
          let word = "", cur = kk;
          while (prev.get(cur)) { const [p, dd] = prev.get(cur); word = dd + word; cur = p; }
          return word;
        }
        if (prev.size > maxNodes) return null;
        nf.push([nx, ny]);
      }
    }
    frontier = nf;
  }
  return null;
}

// Shortest path for one cell to home.
export function pathHome(lv, a) {
  const dist = distToHome(lv);
  if (dist[a] < 0) return null;
  let word = "", c = a;
  while (c !== lv.home) {
    const d = DIR_KEYS.find((dd) => dist[lv.next[dd][c]] === dist[c] - 1);
    word += d; c = lv.next[d][c];
  }
  return word;
}

// Seeded RNG (mulberry32) so daily puzzles and bot runs are reproducible.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

// Compact level encoding for share links: "w.h.mode.grid" in URL-safe base64.
export function encodeLevel(def) {
  const raw = JSON.stringify({ n: def.name || "Custom", m: def.mode || "step", g: def.grid });
  return btoa(unescape(encodeURIComponent(raw))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function decodeLevel(code) {
  const raw = decodeURIComponent(escape(atob(code.replace(/-/g, "+").replace(/_/g, "/"))));
  const o = JSON.parse(raw);
  if (!Array.isArray(o.g) || o.g.length > 16 || o.g.some((r) => typeof r !== "string" || r.length > 16)) throw new Error("bad level");
  return { id: "shared", name: String(o.n || "Custom").slice(0, 40), mode: o.m === "tilt" ? "tilt" : "step", grid: o.g };
}
