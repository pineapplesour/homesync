// Simulated playtesters. They are not people; they are three cheap stand-ins that bracket how a person plays:
//   random  - presses arrows at random (how often can you win by mashing?)
//   greedy  - each turn picks the move that leaves the fewest possible yous, then the shortest total distance home
//             (a "looks good right now" player; it backtracks to a random move when it sees a repeat)
//   pairs   - merges two possible yous at a time with the shortest merging moves, then walks home
//             (the classic Eppstein-style strategy: always finishes, but rarely optimally)
// The optimal length comes from the exact solver.
import { DIR_KEYS, step, isWin, solve, distToHome, mergePair, pathHome, rng } from "./engine.js";

export function randomBot(lv, seed, limit) {
  const r = rng(seed);
  let s = lv.starts;
  for (let i = 1; i <= limit; i++) {
    s = step(lv, s, DIR_KEYS[(r() * 4) | 0]);
    if (isWin(lv, s)) return i;
  }
  return null;
}

export function greedyBot(lv, seed, limit, dist = distToHome(lv)) {
  const r = rng(seed);
  let s = lv.starts;
  const seen = new Set([s.join(",")]);
  const score = (set) => set.length * 1000 + set.reduce((a, c) => a + (dist[c] < 0 ? 500 : dist[c]), 0);
  for (let i = 1; i <= limit; i++) {
    let best = null, bestScore = Infinity;
    for (const d of DIR_KEYS) {
      const n = step(lv, s, d);
      const sc = score(n) + r() * 0.5 + (seen.has(n.join(",")) ? 1e6 : 0);
      if (sc < bestScore) { bestScore = sc; best = n; }
    }
    if (bestScore >= 1e6) best = step(lv, s, DIR_KEYS[(r() * 4) | 0]);
    s = best;
    seen.add(s.join(","));
    if (isWin(lv, s)) return i;
  }
  return null;
}

export function pairsBot(lv) {
  let s = lv.starts, word = "";
  while (s.length > 1) {
    let bestW = null;
    for (let i = 0; i < s.length; i++)
      for (let j = i + 1; j < s.length; j++) {
        const w = mergePair(lv, s[i], s[j]);
        if (w !== null && (bestW === null || w.length < bestW.length)) bestW = w;
      }
    if (bestW === null) return null;
    for (const d of bestW) s = step(lv, s, d);
    word += bestW;
    if (word.length > 2000) return null;
  }
  const home = pathHome(lv, s[0]);
  if (home === null) return null;
  return (word + home).length;
}

// One playtest report for a level. runs = number of seeded runs for the random and greedy bots.
export function playtest(lv, { runs = 40, seed = 1 } = {}) {
  const sol = solve(lv);
  const par = sol.word ? sol.word.length : null;
  const limit = Math.max(30, (par || 10) * 4);
  const dist = distToHome(lv);
  const rand = [], greedy = [];
  for (let k = 0; k < runs; k++) {
    rand.push(randomBot(lv, seed * 7919 + k, limit));
    greedy.push(greedyBot(lv, seed * 104729 + k, limit, dist));
  }
  const rate = (a, cap = Infinity) => a.filter((x) => x !== null && x <= cap).length / a.length;
  const good = par ? Math.ceil(par * 1.5) : 0;
  const med = (a) => { const b = a.filter((x) => x !== null).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };
  const pairs = pairsBot(lv);
  return {
    id: lv.id, par, solution: sol.word, nodes: sol.nodes, starts: lv.starts.length, limit,
    random: { rate: rate(rand), median: med(rand) },
    greedy: { rate: rate(greedy), good: rate(greedy, good), median: med(greedy) },
    pairs, pairsOverPar: pairs && par ? +(pairs / par).toFixed(2) : null,
    difficulty: difficulty(par, rate(rand), rate(greedy, good), pairs),
  };
}

// 0-100. greedyRate here = share of greedy runs that finish within 1.5x par (the 2-star line in the game).
// Long optimal words, low bot success and a big gap between the merge-two-at-a-time plan and the optimum
// all make a level harder for people too (that is the assumption the Lab page states and tests).
export function difficulty(par, randRate, greedyRate, pairs) {
  if (!par) return null;
  const len = Math.min(1, par / 30);
  const gap = pairs ? Math.min(1, (pairs / par - 1) / 1.5) : 1;
  return Math.round(100 * (0.35 * len + 0.25 * (1 - randRate) + 0.25 * (1 - greedyRate) + 0.15 * gap));
}
