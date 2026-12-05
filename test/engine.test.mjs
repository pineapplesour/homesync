import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseLevel, step, run, isWin, solve, moveCell, mergePair, encodeLevel, decodeLevel, DIR_KEYS } from "../site/engine.js";
import { playtest } from "../site/bots.js";
import { generateSolved } from "../site/gen.js";

const L = (grid, mode) => parseLevel({ id: "t", grid, mode });

test("walls stop one possibility so two merge", () => {
  const lv = L(["#######", "#o...H#", "#o....#", "#######"]);
  assert.equal(lv.starts.length, 2);
  const s = step(lv, lv.starts, "U");
  assert.equal(s.length, 1);
  assert.ok(isWin(lv, run(lv, s, "RRRR")));
});

test("ice slides until it leaves the ice or hits a wall", () => {
  const lv = L(["#######", "#o~~~H#", "#######"]);
  assert.equal(moveCell(lv, lv.starts[0], "R").to, lv.home);
});

test("belt pushes one tile after landing", () => {
  const lv = L(["######", "#o>.H#", "######"]);
  const m = moveCell(lv, lv.starts[0], "R");
  assert.deepEqual(m.path.length, 3); // step onto belt, pushed one more
});

test("tilt slides everyone to the wall", () => {
  const lv = L(["######", "#o..o#", "#....#", "#o..H#", "######"], "tilt");
  assert.ok(isWin(lv, run(lv, lv.starts, "DR")));
  assert.equal(solve(lv).word.length, 2);
});

test("solver returns a shortest word and it actually wins", () => {
  const lv = L(["#####", "#o.o#", "#.H.#", "#o.o#", "#####"]);
  const r = solve(lv);
  assert.equal(r.word.length, 6);
  assert.ok(isWin(lv, run(lv, lv.starts, r.word)));
  // no shorter word exists: brute force all words of length 5
  const words = (n) => (n === 0 ? [""] : words(n - 1).flatMap((w) => DIR_KEYS.map((d) => w + d)));
  assert.ok(!words(5).some((w) => isWin(lv, run(lv, lv.starts, w))));
});

test("separate corridors are unsolvable and the pair test proves it", () => {
  const lv = L(["#######", "#o...H#", "#######", "#o....#", "#######"]);
  assert.equal(solve(lv).word, null);
  assert.equal(mergePair(lv, lv.starts[0], lv.starts[1]), null);
});

test("every campaign level is solvable at its stated par", () => {
  const levels = JSON.parse(readFileSync(new URL("../site/data/levels.json", import.meta.url)));
  assert.equal(levels.length, 26);
  for (const d of levels) {
    const lv = parseLevel(d), r = solve(lv);
    assert.equal(r.word.length, d.par, d.id);
    assert.ok(isWin(lv, run(lv, lv.starts, r.word)), d.id);
  }
});

test("share links round-trip", () => {
  const def = { name: "Mine", mode: "tilt", grid: ["####", "#oH#", "####"] };
  const back = decodeLevel(encodeLevel(def));
  assert.deepEqual(back.grid, def.grid);
  assert.equal(back.mode, "tilt");
  assert.throws(() => decodeLevel("not-a-level"));
});

test("daily generator is deterministic and solver-checked", () => {
  const a = generateSolved(4242, { minPar: 9, maxPar: 18 }), b = generateSolved(4242, { minPar: 9, maxPar: 18 });
  assert.deepEqual(a.def.grid, b.def.grid);
  const lv = parseLevel(a.def);
  assert.ok(isWin(lv, run(lv, lv.starts, a.solution)));
  assert.equal(solve(lv).word.length, a.par);
});

test("playtest report is reproducible with a seed", () => {
  const lv = L(["########", "#o....o#", "#..##..#", "#......#", "#..H...#", "#o....o#", "########"]);
  assert.deepEqual(playtest(lv, { runs: 10, seed: 3 }), playtest(lv, { runs: 10, seed: 3 }));
});
