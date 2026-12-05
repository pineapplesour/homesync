import { parseLevel, step, moveCell, isWin, solve, distToHome, mergePair, DIR_KEYS, encodeLevel, decodeLevel, hashString, rng } from "./engine.js";
import { playtest } from "./bots.js";
import { generateSolved, generate } from "./gen.js";

const $ = (s, el = document) => el.querySelector(s);
const view = $("#view");
const ARROW = { U: "↑", D: "↓", L: "←", R: "→" };
const C = {
  g50: "#f9fafb", g100: "#f2f4f6", g200: "#e5e8eb", g300: "#d1d6db", g400: "#b0b8c1", g500: "#8b95a1", g600: "#6b7684", g800: "#333d4b",
  b50: "#e8f3ff", b100: "#c9e2ff", b200: "#90c2ff", b500: "#3182f6", b600: "#2272eb", ice: "#e2f1ff", red: "#f04452",
};

let LEVELS = [], PT = null, AI = null;
const store = {
  get() { try { return JSON.parse(localStorage.getItem("homesync.v1") || "{}"); } catch { return {}; } },
  set(id, rec) {
    const all = this.get(), old = all[id];
    if (!old || rec.stars > old.stars || (rec.stars === old.stars && rec.moves < old.moves)) all[id] = rec;
    localStorage.setItem("homesync.v1", JSON.stringify(all));
  },
};

// ---------------------------------------------------------------- drawing
function drawBoard(cv, lv, opts = {}) {
  const { groups = [], t = 1, starts = true, maxW = 600, maxH = 520, pop = new Map(), bad = new Set(), eyes = "D", cellOverride } = opts;
  const dpr = window.devicePixelRatio || 1;
  const s = cellOverride || Math.max(14, Math.floor(Math.min(maxW / lv.w, maxH / lv.h)));
  const W = s * lv.w, H = s * lv.h;
  if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px"; }
  const g = cv.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const pad = Math.max(1, s * 0.05), rad = s * 0.18;
  for (let i = 0; i < lv.cells.length; i++) {
    const x = (i % lv.w) * s, y = ((i / lv.w) | 0) * s, c = lv.cells[i];
    if (c === "#") { g.fillStyle = C.g300; rr(x + pad * 0.4, y + pad * 0.4, s - pad * 0.8, s - pad * 0.8, rad); g.fill(); continue; }
    g.fillStyle = c === "~" ? C.ice : C.g50;
    rr(x + pad, y + pad, s - 2 * pad, s - 2 * pad, rad); g.fill();
    if (c === "~") {
      g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = Math.max(1.5, s * 0.06); g.lineCap = "round";
      g.beginPath(); g.moveTo(x + s * 0.3, y + s * 0.62); g.lineTo(x + s * 0.55, y + s * 0.37); g.stroke();
      g.beginPath(); g.moveTo(x + s * 0.5, y + s * 0.72); g.lineTo(x + s * 0.68, y + s * 0.54); g.stroke();
    }
    if (">^<v".includes(c)) {
      g.save(); g.translate(x + s / 2, y + s / 2); g.rotate({ ">": 0, v: Math.PI / 2, "<": Math.PI, "^": -Math.PI / 2 }[c]);
      g.strokeStyle = C.g400; g.lineWidth = Math.max(1.5, s * 0.08); g.lineCap = "round"; g.lineJoin = "round";
      for (const off of [-0.16, 0.12]) { g.beginPath(); g.moveTo(s * (off - 0.08), -s * 0.18); g.lineTo(s * (off + 0.1), 0); g.lineTo(s * (off - 0.08), s * 0.18); g.stroke(); }
      g.restore();
    }
    if (bad.has(i)) { g.strokeStyle = C.red; g.lineWidth = Math.max(2, s * 0.07); rr(x + pad * 2, y + pad * 2, s - 4 * pad, s - 4 * pad, rad); g.stroke(); }
  }
  // home
  if (lv.home >= 0) {
    const x = (lv.home % lv.w) * s, y = ((lv.home / lv.w) | 0) * s;
    g.fillStyle = C.b50; rr(x + pad, y + pad, s - 2 * pad, s - 2 * pad, rad); g.fill();
    g.strokeStyle = C.b500; g.lineWidth = Math.max(2, s * 0.07); rr(x + pad * 2, y + pad * 2, s - 4 * pad, s - 4 * pad, rad * 0.8); g.stroke();
    g.fillStyle = C.b500; g.beginPath();
    const cx = x + s / 2, cy = y + s / 2, k = s * 0.2;
    g.moveTo(cx, cy - k * 1.1); g.lineTo(cx + k, cy - k * 0.1); g.lineTo(cx + k * 0.72, cy - k * 0.1); g.lineTo(cx + k * 0.72, cy + k * 0.9);
    g.lineTo(cx - k * 0.72, cy + k * 0.9); g.lineTo(cx - k * 0.72, cy - k * 0.1); g.lineTo(cx - k, cy - k * 0.1); g.closePath(); g.fill();
  }
  // starting tiles (faint rings) so you can always see where uncertainty began
  if (starts) {
    g.strokeStyle = C.b100; g.lineWidth = Math.max(1.5, s * 0.05);
    for (const st of lv.starts) { const x = (st % lv.w) * s + s / 2, y = ((st / lv.w) | 0) * s + s / 2; g.beginPath(); g.arc(x, y, s * 0.3, 0, 7); g.stroke(); }
  }
  // possible yous
  for (const gr of groups) {
    const p = pathPoint(gr.path, Math.min(1, t));
    const x = (p.x + 0.5) * s, y = (p.y + 0.5) * s, w = lv.w;
    void w;
    const sc = pop.has(gr.id) ? 1 + 0.28 * Math.sin(Math.PI * Math.min(1, pop.get(gr.id))) : 1;
    const r = s * 0.31 * sc;
    g.fillStyle = "rgba(49,130,246,.16)"; g.beginPath(); g.arc(x, y + s * 0.05, r * 1.08, 0, 7); g.fill();
    g.fillStyle = C.b500; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    const [ex, ey] = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] }[gr.look || eyes];
    g.fillStyle = "#fff";
    for (const side of [-1, 1]) {
      const ox = ey !== 0 ? side * r * 0.36 : ex * r * 0.25, oy = ex !== 0 ? side * r * 0.3 : ey * r * 0.22;
      g.beginPath(); g.arc(x + ox + ex * r * 0.12, y + oy + ey * r * 0.12 - r * 0.08, r * 0.17, 0, 7); g.fill();
    }
    if (gr.n > 1) {
      const bx = x + r * 0.8, by = y - r * 0.8, br = Math.max(7, s * 0.17);
      g.fillStyle = "#fff"; g.beginPath(); g.arc(bx, by, br, 0, 7); g.fill();
      g.strokeStyle = C.b500; g.lineWidth = Math.max(1.2, s * 0.03); g.stroke();
      g.fillStyle = C.b600; g.font = `800 ${Math.round(br * 1.15)}px Pretendard Variable, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(String(gr.n), bx, by + 0.5);
    }
  }
  return s;
}

function pathPoint(path, t) {
  t = Math.max(0, t);
  if (path.length === 1 || t >= 1) { const c = path[path.length - 1]; return { x: c.x, y: c.y }; }
  const segs = path.length - 1, f = t * segs, i = Math.min(segs - 1, Math.floor(f)), u = f - i;
  const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  return { x: path[i].x + (path[i + 1].x - path[i].x) * e, y: path[i].y + (path[i + 1].y - path[i].y) * e };
}

function thumb(cv, def) {
  const lv = parseLevel(def);
  const s = Math.floor(Math.min(240 / lv.w, 180 / lv.h));
  drawBoard(cv, lv, { groups: lv.starts.map((c, i) => ({ id: i, n: 1, path: [xy(lv, c)] })), starts: false, cellOverride: s });
  cv.style.width = cv.style.height = ""; // let CSS size the thumbnail
}
// Same shape as parseLevel() but without validation, so the editor can draw half-finished boards.
function rawLevel(def) {
  const h = def.grid.length, w = def.grid[0].length, cells = [], starts = [];
  let home = -1;
  def.grid.forEach((r, y) => [...r].forEach((c, x) => { cells.push(c === "o" || c === "H" ? "." : c); if (c === "o") starts.push(y * w + x); if (c === "H") home = y * w + x; }));
  return { w, h, cells, starts, home };
}
const xy = (lv, c) => ({ x: c % lv.w, y: (c / lv.w) | 0 });

// ---------------------------------------------------------------- game
let game = null;

class Game {
  constructor(def, ctx) {
    this.def = def; this.ctx = ctx; // ctx: {kind:'level'|'daily'|'custom', par, next, key, title}
    this.lv = parseLevel(def);
    this.dist = distToHome(this.lv);
    this.cv = $("#board"); this.wrap = $("#board-wrap");
    this.queue = []; this.anim = null; this.hints = 0; this.over = false;
    this.reset();
    this.bind();
  }
  reset() {
    this.groups = this.lv.starts.map((c, i) => ({ id: i, cell: c, n: 1, path: [xy(this.lv, c)], look: "D" }));
    this.hist = []; this.word = ""; this.over = false; this.queue = []; this.hintUsedNow = false;
    this.counts = [this.groups.length]; // possible yous after each move, for the share line
    this.hud(); this.draw(1);
  }
  get cells() { return [...new Set(this.groups.map((g) => g.cell))].sort((a, b) => a - b); }
  size() {
    const r = this.wrap.getBoundingClientRect();
    const maxW = Math.max(200, Math.min(612, r.width - 28)), maxH = Math.max(220, Math.min(560, window.innerHeight - 330));
    return { maxW, maxH };
  }
  draw(t, pop) { drawBoard(this.cv, this.lv, { groups: this.groups, t, pop, ...this.size() }); }
  hud() {
    const n = this.groups.length;
    $("#p-count").textContent = n;
    $("#p-moves").textContent = this.word.length;
    $("#p-par").textContent = this.ctx.par ? ` / par ${this.ctx.par}` : "";
    const tr = $("#trail");
    tr.innerHTML = [...this.word].map((d, i) => `<span class="${this.hintAt?.has(i) ? "h" : ""}">${ARROW[d]}</span>`).join("");
    $("#b-undo").disabled = !this.hist.length;
  }
  press(d) {
    if (this.over) return;
    if (this.anim) { if (this.queue.length < 3) this.queue.push(d); return; }
    const btn = $(`.arrow[data-dir="${d}"]`); if (btn) { btn.classList.add("press"); setTimeout(() => btn.classList.remove("press"), 110); }
    this.hist.push({ groups: this.groups.map((g) => ({ ...g, path: [xy(this.lv, g.cell)] })), word: this.word });
    const before = this.groups.length;
    const moved = this.groups.map((g) => {
      const m = moveCell(this.lv, g.cell, d);
      return { ...g, to: m.to, path: m.path.map((c) => xy(this.lv, c)), look: d };
    });
    const byCell = new Map();
    for (const g of moved) {
      if (!byCell.has(g.to)) byCell.set(g.to, { ...g, cell: g.to, merged: [] });
      else { const k = byCell.get(g.to); k.n += g.n; k.merged.push(g); }
    }
    // keep merged-away groups for the animation, then drop them
    const animGroups = moved.map((g) => ({ ...g, cell: g.to }));
    const next = [...byCell.values()].map(({ merged, ...g }) => g);
    const pop = new Map(); for (const g of byCell.values()) if (g.merged.length) pop.set(g.id, 0);
    this.word += d;
    const longest = Math.max(...moved.map((g) => g.path.length - 1));
    const dur = longest === 0 ? 90 : Math.min(420, 120 + 70 * (longest - 1));
    const t0 = performance.now();
    this.groups = animGroups;
    this.anim = true;
    const tick = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      if (t < 1) { this.draw(t); requestAnimationFrame(tick); return; }
      this.groups = next.map((g) => ({ ...g, path: [xy(this.lv, g.cell)] }));
      this.counts.push(next.length);
      this.hud();
      if (next.length < before) { this.toast(next.length === 1 ? "Now you know exactly where you are" : `${before - next.length + 0} possibilit${before - next.length === 1 ? "y" : "ies"} merged`); $("#p-count").parentElement.parentElement.classList.remove("pulse"); void $("#p-count").offsetWidth; $("#p-count").parentElement.parentElement.classList.add("pulse"); }
      const p0 = performance.now();
      const popTick = (n2) => {
        const u = Math.max(0, (n2 - p0) / 260);
        for (const k of pop.keys()) pop.set(k, Math.min(1, u));
        this.draw(1, pop);
        if (u < 1 && pop.size) requestAnimationFrame(popTick);
        else this.after();
      };
      requestAnimationFrame(popTick);
    };
    requestAnimationFrame(tick);
  }
  after() {
    this.anim = null;
    const cells = this.cells;
    if (isWin(this.lv, cells)) return this.win();
    const lost = cells.filter((c) => this.dist[c] < 0);
    if (lost.length) $("#p-hint").innerHTML = `<b style="color:#f04452">A possible you is stuck where home can't be reached.</b> Undo (Z) or restart (R).`;
    else if (this.ctx.hint && this.word.length < 2) $("#p-hint").textContent = this.ctx.hint;
    else if (!this.over) $("#p-hint").textContent = this.groups.length === 1 ? "Only one possibility left. Walk it home." : "";
    if (this.queue.length) this.press(this.queue.shift());
  }
  undo() {
    if (this.anim || !this.hist.length) return;
    const h = this.hist.pop(); this.groups = h.groups; this.word = h.word; this.over = false; this.counts.pop();
    this.hud(); this.draw(1); $("#p-hint").textContent = "";
  }
  hint() {
    if (this.anim || this.over) return;
    const r = solve(this.lv, this.cells, { maxNodes: 250000 });
    if (!r.word) { $("#p-hint").innerHTML = r.budget ? "This one is too big for a quick hint. Try merging the two closest possibilities first." : `<b style="color:#f04452">No sequence works from here.</b> Undo a few moves.`; return; }
    this.hints++; this.hintUsedNow = true;
    (this.hintAt ||= new Set()).add(this.word.length);
    $("#p-hint").innerHTML = `Hint: press <b>${ARROW[r.word[0]]}</b>. From here the best finish is ${r.word.length} more move${r.word.length === 1 ? "" : "s"}.`;
    const b = $(`.arrow[data-dir="${r.word[0]}"]`); b.classList.add("press"); setTimeout(() => b.classList.remove("press"), 700);
  }
  toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.remove("on"), 1300); }
  win() {
    this.over = true;
    const moves = this.word.length, par = this.ctx.par;
    let stars = par ? (moves <= par ? 3 : moves <= Math.ceil(par * 1.5) ? 2 : 1) : 3;
    if (this.hints && stars === 3) stars = 2;
    if (this.ctx.key) store.set(this.ctx.key, { stars, moves, hints: this.hints, word: this.word });
    const el = $("#tpl-win").content.cloneNode(true); document.body.appendChild(el);
    $("#w-stars").innerHTML = [1, 2, 3].map((i) => `<span class="${i <= stars ? "" : "off"}">★</span>`).join("");
    $("#w-title").textContent = stars === 3 ? "Perfect. Home in par." : moves < (par || 0) ? "Shorter than the solver?!" : "Home, for certain.";
    const under = par && moves > par ? ` The solver's best is ${par}.` : "";
    $("#w-text").textContent = `${this.lv.starts.length} possible yous became one in ${moves} moves.${under}${this.hints ? ` You used ${this.hints} hint${this.hints > 1 ? "s" : ""}.` : ""}`;
    const line = shareLine(this.counts);
    $("#w-line").textContent = line;
    if (this.ctx.kind === "daily") { const st = dailyStreak(); $("#w-text").textContent += ` Daily streak: ${st} day${st === 1 ? "" : "s"}.`; }
    const rep = PT?.v3?.find((r) => r.id === this.def.id);
    $("#w-compare").innerHTML = `<div><b>${moves}</b><span>your moves</span></div>` + (par ? `<div><b>${par}</b><span>solver (par)</span></div>` : "") +
      (rep?.pairs ? `<div><b>${rep.pairs}</b><span>merge-two-at-a-time bot</span></div>` : "") +
      (rep ? `<div><b>${Math.round(rep.greedy * 100)}%</b><span>greedy bot runs within 1.5x par</span></div>` : "");
    const next = this.ctx.next;
    const nb = $("#w-next");
    if (next) nb.href = next; else { nb.href = "#/"; nb.textContent = "All levels"; }
    $("#w-again").onclick = () => { $("#win").remove(); this.hintAt = null; this.hints = 0; this.reset(); };
    $("#w-share").onclick = async () => {
      const txt = `Homesync ${this.ctx.title}\n${"★".repeat(stars)}${"☆".repeat(3 - stars)} ${moves} moves${par ? ` (par ${par})` : ""}\n${line}\n${location.href}`;
      try { await navigator.clipboard.writeText(txt); $("#w-share").textContent = "Copied"; } catch { prompt("Copy this:", txt); }
    };
    nb.addEventListener("click", () => $("#win")?.remove());
  }
  bind() {
    $$(".arrow").forEach((b) => b.addEventListener("click", () => this.press(b.dataset.dir)));
    $("#b-undo").onclick = () => this.undo();
    $("#b-reset").onclick = () => { if (!this.anim) { this.hints = 0; this.hintAt = null; this.reset(); $("#p-hint").textContent = this.ctx.hint || ""; } };
    $("#b-hint").onclick = () => this.hint();
    $("#b-legend").onclick = () => { const l = $("#legend"); l.hidden = !l.hidden; };
    let sx = 0, sy = 0, st = 0;
    this.wrap.addEventListener("pointerdown", (e) => { sx = e.clientX; sy = e.clientY; st = 1; });
    this.wrap.addEventListener("pointerup", (e) => {
      if (!st) return; st = 0;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      this.press(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "R" : "L") : dy > 0 ? "D" : "U");
    });
    this.onResize = () => this.draw(1);
    window.addEventListener("resize", this.onResize);
  }
  destroy() { window.removeEventListener("resize", this.onResize); }
}
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

document.addEventListener("keydown", (e) => {
  if (!game || $("#win") || e.metaKey || e.ctrlKey || e.altKey) return;
  if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
  const k = e.key.toLowerCase();
  const d = { arrowup: "U", w: "U", arrowdown: "D", s: "D", arrowleft: "L", a: "L", arrowright: "R", d: "R" }[k];
  if (d) { e.preventDefault(); game.press(d); }
  else if (k === "z" || k === "backspace") { e.preventDefault(); game.undo(); }
  else if (k === "r") { $("#b-reset").click(); }
  else if (k === "h") { game.hint(); }
});

function startGame(def, ctx) {
  view.innerHTML = ""; view.appendChild($("#tpl-play").content.cloneNode(true));
  $("#p-chapter").textContent = ctx.eyebrow || "";
  $("#p-name").textContent = ctx.title;
  $("#p-hint").textContent = ctx.hint || "";
  if (ctx.showLegend) $("#legend").hidden = false;
  game = new Game(def, ctx);
  window.__game = game; window.__solve = solve; // used by the end-to-end test
}

// ---------------------------------------------------------------- views
function chapterOf(id) { return LEVELS.find((l) => l.id === id); }

// One idea per chapter, for players who want to know why it works.
const LEARN = {
  steps: "<b>The idea.</b> You are not moving one robot, you are moving a set of guesses. A command shrinks the set only when it treats two guesses differently, and a wall is the simplest way to do that.",
  walls: "<b>Merging two at a time.</b> If every pair of possibilities can be made to meet (and home can be reached), you can always finish: merge one pair, then merge the result with the next one. Merged guesses never split again, because the rules are deterministic. Doing it in few moves is the puzzle.",
  belts: "<b>Forced moves.</b> After each press, belts carry some guesses further than others. That can line them up, or carry one into a corner where home can no longer be reached.",
  tilt: "<b>Sensorless parts feeders.</b> Tilting a tray until everything hits a wall is how some factories orient parts without cameras. Fewer stopping points means guesses collapse fast.",
  ice: "<b>Long jumps.</b> On ice, one press can move two guesses very different distances. That makes outcomes hard to picture, which is why this chapter comes last.",
};

function viewLevels() {
  view.appendChild($("#tpl-levels").content.cloneNode(true));
  const prog = store.get();
  const chapters = [];
  for (const l of LEVELS) { let c = chapters.find((c) => c.id === l.chapter); if (!c) chapters.push((c = { id: l.chapter, title: l.chapterTitle, levels: [] })); c.levels.push(l); }
  const box = $("#chapters");
  let firstOpen = null;
  chapters.forEach((ch, ci) => {
    const done = ch.levels.filter((l) => prog[l.id]).length;
    const sec = document.createElement("div"); sec.className = "chapter";
    sec.innerHTML = `<div class="chapter-head"><h3>${ci + 1}. ${ch.title}</h3><span>${done} / ${ch.levels.length} solved</span></div><p class="learn">${LEARN[ch.id] || ""}</p><div class="lvl-grid"></div>`;
    const grid = $(".lvl-grid", sec);
    ch.levels.forEach((l, i) => {
      const p = prog[l.id];
      if (!p && !firstOpen) firstOpen = l.id;
      const a = document.createElement("a"); a.className = "lvl"; a.href = `#/play/${l.id}`; a.dataset.id = l.id;
      a.innerHTML = `<canvas></canvas><div class="meta"><span>${ci + 1}-${i + 1}</span><span class="st ${p ? "" : "none"}">${"★".repeat(p?.stars || 0)}${"☆".repeat(3 - (p?.stars || 0))}</span></div><div class="nm">${l.name || `par ${l.par}`}</div>`;
      grid.appendChild(a);
      thumb($("canvas", a), l);
    });
    box.appendChild(sec);
  });
  const cta = $("#cta-continue");
  if (firstOpen && firstOpen !== LEVELS[0].id) { cta.href = `#/play/${firstOpen}`; cta.textContent = "Continue"; }
}

// Shown under the title of a level that has no hint of its own, so every screen restates its chapter's rule.
const TIP = {
  steps: "Walls stop some guesses and not others. That is how they merge.",
  walls: "Pick two guesses, make them meet, then bring the next one in.",
  belts: "Belts push a guess one more tile after it lands. Watch where they send each one.",
  tilt: "Tilt level: every press slides everyone until they hit a wall.",
  ice: "Ice: a guess keeps sliding until it leaves the ice or hits a wall.",
};
function levelCtx(l) {
  const i = LEVELS.indexOf(l), chIdx = [...new Set(LEVELS.map((x) => x.chapter))].indexOf(l.chapter);
  const inCh = LEVELS.filter((x) => x.chapter === l.chapter).indexOf(l);
  const next = LEVELS[i + 1];
  return { kind: "level", key: l.id, par: l.par, hint: l.hint || TIP[l.chapter] || "", title: `${chIdx + 1}-${inCh + 1}${l.name ? " " + l.name : ""}`, eyebrow: `Chapter ${chIdx + 1}: ${l.chapterTitle}`, next: next ? `#/play/${next.id}` : null, showLegend: i === 0 };
}

// One square per move: blue when that move merged possibilities, white when it did not, then a house.
// Shows the shape of a solve without giving the moves away.
export function shareLine(counts) {
  let out = "";
  for (let i = 1; i < counts.length; i++) out += counts[i] < counts[i - 1] ? "🟦" : "⬜";
  return out + "🏠";
}
function dailyStreak(from = today()) {
  const all = store.get();
  let n = 0;
  const d = new Date(from + "T12:00:00");
  if (!all["daily-" + from]) d.setDate(d.getDate() - 1); // today not solved yet: count up to yesterday
  for (;;) {
    const k = `daily-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (!all[k]) break;
    n++; d.setDate(d.getDate() - 1);
  }
  return n;
}

function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
function dailyDef(date) {
  const types = ["step", "ice", "conveyor", "tilt", "step", "ice", "conveyor"];
  const wd = new Date(date + "T12:00:00").getDay();
  const r = generateSolved(hashString("homesync-daily-" + date) % 100000, { type: types[wd], minPar: 9, maxPar: 18 });
  return r ? { def: { ...r.def, id: "daily-" + date, name: "Daily " + date }, par: r.par } : null;
}

function viewDaily(date) {
  date = date || today();
  view.appendChild($("#tpl-daily").content.cloneNode(true));
  $("#d-date").textContent = date;
  setTimeout(() => {
    const t0 = performance.now();
    const d = dailyDef(date);
    if (!d) { $("#d-status").textContent = "Could not generate a board for this date."; return; }
    const ms = Math.round(performance.now() - t0);
    const prev = store.get()["daily-" + date];
    const st = $("#d-status");
    st.innerHTML = `<div class="row" style="justify-content:space-between"><div><div class="verdict-big">${d.def.mode === "tilt" ? "Tilt" : { ice: "Ice", conveyor: "Conveyor", step: "Classic" }[d.def.type] || "Classic"} board, par ${d.par}</div><div class="note">Generated and solved in your browser in ${ms} ms. ${prev ? `You solved it in ${prev.moves} moves.` : ""}</div><div class="streak">Daily streak: <b>${dailyStreak()}</b> day${dailyStreak() === 1 ? "" : "s"}</div></div><canvas id="d-thumb"></canvas></div><div class="row" style="margin-top:14px"><a class="btn primary" href="#/daily-play/${date}">${prev ? "Play again" : "Play today's puzzle"}</a></div>`;
    thumb($("#d-thumb"), d.def);
  }, 30);
}

function viewDailyPlay(date) {
  const d = dailyDef(date);
  startGame(d.def, { kind: "daily", key: "daily-" + date, par: d.par, title: `Daily ${date}`, eyebrow: "Today's puzzle", next: "#/", hint: d.def.mode === "tilt" ? "Tilt board: everyone slides until a wall." : "" });
}

function viewCustom(code) {
  let def;
  try { def = decodeLevel(code); parseLevel(def); } catch { view.innerHTML = `<div class="card">This share link is broken. <a href="#/make">Make a level</a></div>`; return; }
  const lv = parseLevel(def);
  const r = solve(lv, lv.starts, { maxNodes: 250000 });
  startGame({ ...def, id: "custom" }, { kind: "custom", key: null, par: r.word ? r.word.length : null, title: def.name, eyebrow: "Shared level", next: "#/make", hint: r.word ? "" : "The solver could not find a solution for this one." });
}

// ---------------------------------------------------------------- editor
const TOOLS = [
  ["#", "Wall", C.g300], [".", "Floor", C.g50], ["o", "Possible you", C.b500], ["H", "Home", C.b50],
  ["~", "Ice", C.ice], [">", "Belt →", C.g200], ["<", "Belt ←", C.g200], ["^", "Belt ↑", C.g200], ["v", "Belt ↓", C.g200],
];
function viewMake() {
  view.appendChild($("#tpl-make").content.cloneNode(true));
  let saved = null; try { saved = JSON.parse(localStorage.getItem("homesync.editor")); } catch {}
  let grid = saved?.grid || ["########", "#o....o#", "#..##..#", "#......#", "#..H...#", "#o....o#", "########"];
  grid = grid.map((r) => [...r]);
  let tilt = !!saved?.tilt, tool = "#";
  const pal = $("#palette");
  pal.innerHTML = TOOLS.map(([k, n, c]) => `<button data-t="${k}" class="${k === tool ? "on" : ""}"><i style="background:${c};${k === "o" ? "border-radius:50%" : ""}${k === "H" ? ";box-shadow:inset 0 0 0 2px #3182f6" : ""}"></i>${n}</button>`).join("");
  pal.onclick = (e) => { const b = e.target.closest("button"); if (!b) return; tool = b.dataset.t; $$("button", pal).forEach((x) => x.classList.toggle("on", x === b)); };
  const cv = $("#mboard");
  $("#m-tilt").checked = tilt;
  const resize = (w, h) => {
    const ng = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? "#" : grid[y]?.[x] && grid[y][x] !== "#" ? grid[y][x] : y < grid.length - 1 && x < grid[0].length - 1 && grid[y]?.[x] ? grid[y][x] : ".")));
    grid = ng;
  };
  $("#m-w").value = grid[0].length; $("#m-h").value = grid.length; $("#m-wv").textContent = grid[0].length; $("#m-hv").textContent = grid.length;
  $("#m-w").oninput = (e) => { $("#m-wv").textContent = e.target.value; resize(+e.target.value, grid.length); render(); };
  $("#m-h").oninput = (e) => { $("#m-hv").textContent = e.target.value; resize(grid[0].length, +e.target.value); render(); };
  $("#m-tilt").onchange = (e) => { tilt = e.target.checked; render(); };
  $("#m-clear").onclick = () => { const w = grid[0].length, h = grid.length; grid = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? "#" : "."))); render(); };
  $("#m-random").onclick = () => {
    const r = generateSolved((Math.random() * 1e5) | 0, { type: tilt ? "tilt" : undefined, minPar: 7, maxPar: 16 });
    if (r) { grid = r.def.grid.map((row) => [...row]); tilt = r.def.mode === "tilt"; $("#m-tilt").checked = tilt; $("#m-w").value = grid[0].length; $("#m-h").value = grid.length; $("#m-wv").textContent = grid[0].length; $("#m-hv").textContent = grid.length; render(); }
  };
  let cell = 0, painting = false;
  const at = (e) => { const r = cv.getBoundingClientRect(); const x = Math.floor(((e.clientX - r.left) / r.width) * grid[0].length), y = Math.floor(((e.clientY - r.top) / r.height) * grid.length); return [x, y]; };
  const paint = (e) => {
    const [x, y] = at(e); if (x < 0 || y < 0 || y >= grid.length || x >= grid[0].length) return;
    if (tool === "H") for (const row of grid) for (let i = 0; i < row.length; i++) if (row[i] === "H") row[i] = ".";
    if (grid[y][x] === tool && !painting) grid[y][x] = "."; else grid[y][x] = tool;
    render();
  };
  cv.addEventListener("pointerdown", (e) => { painting = false; paint(e); painting = tool !== "H"; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener("pointermove", (e) => { if (!painting) return; const [x, y] = at(e); const k = y * 100 + x; if (k !== cell) { cell = k; paint(e); } });
  cv.addEventListener("pointerup", () => { painting = false; cell = -1; });
  let timer = 0;
  const def = () => ({ id: "custom", name: "Custom level", mode: tilt ? "tilt" : "step", grid: grid.map((r) => r.join("")) });
  function render() {
    localStorage.setItem("homesync.editor", JSON.stringify({ grid: grid.map((r) => r.join("")), tilt }));
    const d = def();
    let lv = null;
    const bad = new Set();
    try { lv = parseLevel(d); } catch { lv = null; }
    const maxW = Math.min(560, cv.parentElement.getBoundingClientRect().width || 560);
    const raw = rawLevel(d);
    drawBoard(cv, raw, { groups: raw.starts.map((c, i) => ({ id: i, n: 1, path: [xy(raw, c)] })), maxW, maxH: 460, bad });
    clearTimeout(timer);
    timer = setTimeout(() => analyse(d, lv, maxW), 120);
  }
  function analyse(d, lv, maxW) {
    const V = $("#m-verdict"), B = $("#m-bots");
    B.innerHTML = "";
    if (!lv) {
      const hasH = d.grid.some((r) => r.includes("H")), hasO = d.grid.some((r) => r.includes("o"));
      V.innerHTML = `<div class="verdict-big warn">Not playable yet</div><p class="note">${!hasH ? "Place a <b>Home</b> tile. " : ""}${!hasO ? "Place at least one <b>Possible you</b>." : ""}</p>`;
      $("#m-play").disabled = $("#m-share").disabled = true; return;
    }
    $("#m-play").disabled = $("#m-share").disabled = false;
    const dist = distToHome(lv);
    const stuck = lv.starts.filter((c) => dist[c] < 0);
    if (stuck.length) {
      drawBoard(cv, lv, { groups: lv.starts.map((c, i) => ({ id: i, n: 1, path: [xy(lv, c)] })), maxW, maxH: 460, bad: new Set(stuck) });
      V.innerHTML = `<div class="verdict-big bad">Unsolvable</div><p>${stuck.length} possible you${stuck.length > 1 ? "s" : ""} (red) can never reach home, whatever you press.</p>`; return;
    }
    // a pair that can never meet proves no single sequence exists
    let pair = null;
    for (let i = 0; i < lv.starts.length && !pair; i++) for (let j = i + 1; j < lv.starts.length && !pair; j++) if (mergePair(lv, lv.starts[i], lv.starts[j], 60000) === null) pair = [lv.starts[i], lv.starts[j]];
    if (pair) {
      drawBoard(cv, lv, { groups: lv.starts.map((c, i) => ({ id: i, n: 1, path: [xy(lv, c)] })), maxW, maxH: 460, bad: new Set(pair) });
      V.innerHTML = `<div class="verdict-big bad">Unsolvable</div><p>The two possibilities marked in red can never end up on the same tile: every command keeps them apart. So no single sequence can bring everyone home. Add a wall, ice or a belt that lets one catch up.</p>`; return;
    }
    const t0 = performance.now();
    const r = solve(lv, lv.starts, { maxNodes: 250000 });
    const ms = Math.round(performance.now() - t0);
    if (!r.word) { V.innerHTML = `<div class="verdict-big warn">${r.budget ? "Too big to check" : "Unsolvable"}</div><p class="note">${r.budget ? `The solver gave up after ${r.nodes.toLocaleString()} states. Try fewer possible yous.` : "Every pair can meet, but no sequence brings all of them home at once."}</p>`; return; }
    V.innerHTML = `<div class="verdict-big ok">Solvable in ${r.word.length} moves</div><div class="sol">${[...r.word].map((x) => ARROW[x]).join(" ")}</div><div class="kv"><span>Possible yous</span><span>${lv.starts.length}</span><span>States the solver explored</span><span>${r.nodes.toLocaleString()} in ${ms} ms</span></div>`;
    B.innerHTML = `<h3>Bot playtest</h3><p class="note">Running&hellip;</p>`;
    setTimeout(() => {
      const p = playtest(lv, { runs: 30 });
      B.innerHTML = `<h3>Bot playtest <span class="note">(30 runs each)</span></h3>${bars(p)}<p class="note">Difficulty ${p.difficulty}/100. The campaign levels range from ${Math.min(...LEVELS.map((l) => l.difficulty))} to ${Math.max(...LEVELS.map((l) => l.difficulty))}.</p>`;
    }, 20);
  }
  $("#m-play").onclick = () => { location.hash = "#/custom/" + encodeLevel(def()); };
  $("#m-share").onclick = async () => {
    const url = location.origin + location.pathname + "#/custom/" + encodeLevel(def());
    try { await navigator.clipboard.writeText(url); $("#m-share").textContent = "Link copied"; } catch { prompt("Share link:", url); }
    setTimeout(() => ($("#m-share").textContent = "Copy share link"), 1600);
  };
  render();
}

function bars(p) {
  const row = (k, v, label) => `<div class="bar"><span>${k}</span><div class="t"><i style="width:${Math.round(v * 100)}%"></i></div><b>${label}</b></div>`;
  return `<div class="bars">${row("Random wins", p.random.rate, Math.round(p.random.rate * 100) + "%")}${row("Greedy ≤ 1.5x par", p.greedy.good, Math.round(p.greedy.good * 100) + "%")}${row("Pairs bot", p.pairs ? Math.min(1, p.par / p.pairs) : 0, p.pairs ? `${p.pairs} mv` : "trapped")}</div>`;
}

// ---------------------------------------------------------------- lab
function corr(a, b) {
  const n = a.length, ma = a.reduce((x, y) => x + y, 0) / n, mb = b.reduce((x, y) => x + y, 0) / n;
  let s = 0, sa = 0, sb = 0; for (let i = 0; i < n; i++) { s += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; }
  return s / Math.sqrt(sa * sb);
}
export function packStats(pack) {
  let biggest = { d: 0 }, drops = 0, pairs = 0;
  for (let i = 1; i < pack.length; i++) {
    if (pack[i].chapter !== pack[i - 1].chapter) continue;
    pairs++;
    const d = pack[i].difficulty - pack[i - 1].difficulty;
    if (Math.abs(d) > Math.abs(biggest.d)) biggest = { d, a: pack[i - 1].id, b: pack[i].id };
    if (d < 0) drops++;
  }
  const mashable = pack.filter((l) => !l.hand && l.random >= 0.2).map((l) => l.id);
  const trapped = pack.filter((l) => l.pairs === null).map((l) => l.id);
  return { biggest, drops, pairs, mashable, trapped };
}
function sameParSpread(packs, par) {
  const d = packs.flat().filter((l) => l.par === par).map((l) => l.difficulty);
  return { n: d.length, lo: Math.min(...d), hi: Math.max(...d) };
}

// Spearman rank correlation
function spearman(a, b) {
  const rank = (x) => { const idx = x.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]); const r = new Array(x.length); let i = 0;
    while (i < idx.length) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2; i = j + 1; } return r; };
  return corr(rank(a), rank(b));
}
const W0 = [0.35, 0.25, 0.25, 0.15];
function diffW(l, w) {
  const len = Math.min(1, l.par / 30), gap = l.pairs ? Math.min(1, (l.pairs / l.par - 1) / 1.5) : 1;
  return 100 * (w[0] * len + w[1] * (1 - l.random) + w[2] * (1 - l.greedy) + w[3] * gap);
}
// How much does the level order depend on my weights? Perturb each weight by up to +-50% (renormalised) 500 times
// and measure how often two neighbouring generated levels in a chapter would swap order.
export function sensitivity(pack, trials = 500) {
  const r = rng(12345), pairs = [];
  for (let i = 1; i < pack.length; i++) if (pack[i].chapter === pack[i - 1].chapter && !pack[i].hand && !pack[i - 1].hand) pairs.push([pack[i - 1], pack[i]]);
  let swaps = 0, worst = 0;
  for (let t = 0; t < trials; t++) {
    let w = W0.map((x) => x * (0.5 + r())); const sum = w.reduce((p, q) => p + q, 0); w = w.map((x) => x / sum);
    let s = 0; for (const [p, q] of pairs) if (diffW(q, w) < diffW(p, w)) s++;
    swaps += s; worst = Math.max(worst, s);
  }
  return { pairs: pairs.length, meanSwaps: swaps / trials, worst };
}

function boardCard(cv, grid, mode) { thumb(cv, { id: "x", grid, mode }); }

function viewLab() {
  view.appendChild($("#tpl-lab").content.cloneNode(true));
  const v1 = PT.v1, v2 = PT.v2, now = PT.v3;
  const W = 900, H = 300, L = 40, B = 30, T = 14, n = Math.max(v1.length, now.length);
  const X = (i) => L + (i * (W - L - 12)) / (n - 1), Y = (d) => T + (1 - d / 100) * (H - T - B);
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Difficulty per level, first pack and current pack">`;
  for (const d of [0, 25, 50, 75, 100]) svg += `<line x1="${L}" x2="${W - 12}" y1="${Y(d)}" y2="${Y(d)}" stroke="#e5e8eb"/><text x="${L - 8}" y="${Y(d) + 4}" font-size="11" text-anchor="end" fill="#8b95a1">${d}</text>`;
  let prev = null;
  const cur = PT.v4 || now; // chart shows the order players get today (v4: ice moved last after the AI test)
  cur.forEach((l, i) => { if (l.chapter !== prev && i) svg += `<line x1="${X(i - 0.5)}" x2="${X(i - 0.5)}" y1="${T}" y2="${H - B}" stroke="#d1d6db" stroke-dasharray="3 4"/>`; if (l.chapter !== prev) svg += `<text x="${X(i)}" y="${H - 10}" font-size="11" fill="#6b7684">${{ steps: "First steps", walls: "Walls", ice: "Ice", belts: "Belts", tilt: "Tilt" }[l.chapter]}</text>`; prev = l.chapter; });
  const line = (p, col, dash) => `<polyline fill="none" stroke="${col}" stroke-width="2.5" ${dash ? 'stroke-dasharray="6 5"' : ""} points="${p.map((l, i) => `${X(i)},${Y(l.difficulty)}`).join(" ")}"/>` + p.map((l, i) => `<circle cx="${X(i)}" cy="${Y(l.difficulty)}" r="3.5" fill="${col}"><title>${l.id}: difficulty ${l.difficulty}, par ${l.par}</title></circle>`).join("");
  svg += line(v1, "#b0b8c1", true) + line(cur, "#3182f6", false);
  svg += `<g font-size="12" font-weight="700"><rect x="${W - 330}" y="${T + 6}" width="12" height="4" fill="#b0b8c1"/><text x="${W - 312}" y="${T + 12}" fill="#6b7684">v1: first pack, ordered by par</text><rect x="${W - 330}" y="${T + 24}" width="12" height="4" fill="#3182f6"/><text x="${W - 312}" y="${T + 30}" fill="#3182f6">v4 (now): bot-score order, ice moved last</text></g></svg>`;
  $("#lab-chart").innerHTML = svg;
  const sens = sensitivity(now);
  $("#lab-formula").innerHTML = `<b>Difficulty (0-100)</b> = 100 &times; (0.35 &middot; min(1, par/30) + 0.25 &middot; (1 &minus; random win rate) + 0.25 &middot; (1 &minus; share of greedy runs within 1.5&times; par) + 0.15 &middot; min(1, (pairs moves / par &minus; 1) / 1.5)), from 60 seeded runs per bot. The weights are my assumption. <b>Sensitivity:</b> changing every weight by up to &plusmn;50% (500 random draws) swaps on average ${sens.meanSwaps.toFixed(1)} of the ${sens.pairs} neighbouring generated-level pairs (worst draw: ${sens.worst}), so the ordering does not hinge on the exact weights. That shows the order is stable, not that it is right (see the AI test below). It is a model of difficulty, not a measurement of people.`;
  // level 2 across tests
  const l2 = [["First pack", v1[1]], ["Fix 1", v2[1]], ["Now", now.find((l) => l.name === "Opposite ends")]];
  $("#lab-l2").innerHTML = `<h3>One level, three tests: "Opposite ends"</h3><div class="l2">${l2.map(([t, l], i) => `<div><div class="eyebrow">${t}</div><canvas id="l2c${i}"></canvas><div class="kv"><span>Par</span><span>${l.par}</span><span>Difficulty</span><span>${l.difficulty}</span><span>Random wins</span><span>${Math.round(l.random * 100)}%</span><span>Greedy &le; 1.5&times; par</span><span>${Math.round(l.greedy * 100)}%</span></div></div>`).join("")}</div>
  <p class="note">The first version was a wall for a tutorial (the greedy bot never finished within 1.5&times; par). My first fix overshot: random mashing won ${Math.round(v2[1].random * 100)}% of the time, so it taught nothing. The current version uses two pillars so one possibility has to wait for the other, and random mashing wins only ${Math.round(l2[2][1].random * 100)}%. It is now the third tutorial level, after "Four corners".</p>`;
  l2.forEach(([, l], i) => boardCard($(`#l2c${i}`), l.grid, "step"));
  const s1 = packStats(v1), s3 = packStats(now);
  const sp = sameParSpread([v1, now], 6);
  $("#lab-findings").innerHTML = `<h3>What each test found, and what changed</h3><ul class="findings">
  <li><b>Test 1: level 2 was a wall.</b> "Opposite ends" scored ${v1[1].difficulty}/100 while the level after it scored ${v1[2].difficulty}. Redesigned (see above).</li>
  <li><b>Test 1: optimal length alone did not predict difficulty.</b> I first ordered each chapter by par, but levels with the same par of 6 range from ${sp.lo} to ${sp.hi} in difficulty (${sp.n} levels). Chapters are now ordered by the bot difficulty score, with a band per chapter so each new mechanic restarts a little lower.</li>
  <li><b>Steps backwards inside a chapter</b> (a level easier than the one before it): ${s1.drops} of ${s1.pairs} in the first pack, ${s3.drops} of ${s3.pairs} now, all in chapter 1, where the hand-made tutorial levels come in teaching order rather than difficulty order. Biggest jump between neighbours: ${s1.biggest.d > 0 ? "+" : ""}${s1.biggest.d} (${s1.biggest.a} &rarr; ${s1.biggest.b}) then, ${s3.biggest.d > 0 ? "+" : ""}${s3.biggest.d} now.</li>
  <li><b>Mashable puzzles</b> (generated levels where random arrows win in 20%+ of runs): ${s1.mashable.length} then (${s1.mashable.join(", ") || "none"}), ${s3.mashable.length} now. Hand-made tutorial and chapter-opening levels are allowed to be easy.</li>
  <li><b>Test 2: my first fix was too easy</b> (random wins ${Math.round(v2[1].random * 100)}%), so the mashable check now applies to my own hand-made levels too.</li>
  <li><b>Dead ends.</b> 6 of the 1,816 generated candidates (belt and tilt levels) trap the merge-two-at-a-time strategy. The build rule keeps them out, and the game warns you the moment a possibility can no longer reach home.</li>
  </ul>`;
  renderAI();
  renderTeach();
  const re = AI?.retest?.chapters?.[0];
  $("#lab-summary").innerHTML = `<h3>What changed after testing, in three lines</h3><ol>
  <li>Level 2 was harder than the next four levels (difficulty ${v1[1].difficulty}), so I redesigned it twice (now ${l2[2][1].difficulty}).</li>
  <li>Chapters are ordered by the bots' difficulty score instead of by solution length.</li>
  <li>The AI tester struggled on ice, so ice moved to the last chapter and the home rule was rewritten${re ? `; a re-test on ice went from ${AI.chapters.find((c) => c.chapter === "ice").movesOverPar.toFixed(2)}&times; to ${re.movesOverPar.toFixed(2)}&times; par` : ""}.</li></ol>
  <p class="note">The details, numbers and scripts are below.</p>`;
  const sel = $("#lab-level");
  sel.innerHTML = LEVELS.map((l) => `<option value="${l.id}">${l.id}${l.name ? " " + l.name : ""}</option>`).join("");
  sel.value = "walls-4";
  $("#lab-run").onclick = () => {
    const l = LEVELS.find((x) => x.id === sel.value);
    $("#lab-out").innerHTML = `<p class="note">Running&hellip;</p>`;
    setTimeout(() => {
      const t0 = performance.now();
      const p = playtest(parseLevel(l), { runs: 60, seed: (Math.random() * 1e6) | 0 });
      $("#lab-out").innerHTML = `<div class="kv"><span>Solver par</span><span>${p.par} (${p.nodes.toLocaleString()} states)</span><span>Difficulty</span><span>${p.difficulty}/100</span><span>Time</span><span>${Math.round(performance.now() - t0)} ms</span></div>${bars(p)}<p class="sol">Solver: ${[...p.solution].map((x) => ARROW[x]).join(" ")}</p>`;
    }, 20);
  };
}

// Classroom card: the formal definition, played out one letter at a time on level 1-2.
function renderTeach() {
  const box = $("#lab-teach");
  const l = LEVELS.find((x) => x.id === "steps-2");
  if (!box || !l) return;
  const lv = parseLevel(l), word = solve(lv).word;
  const name = (c) => `(${c % lv.w},${(c / lv.w) | 0})`;
  // track which starting tiles are in each possibility, so merged ones show their count
  const sets = [lv.starts.map((c) => [c, 1])];
  for (const d of word) {
    const m = new Map();
    for (const [c, n] of sets[sets.length - 1]) { const t = step(lv, [c], d)[0]; m.set(t, (m.get(t) || 0) + n); }
    sets.push([...m.entries()].sort((a, b) => a[0] - b[0]));
  }
  let k = 0;
  box.innerHTML = `<h3>For a classroom: the definition, one letter at a time</h3>
  <p class="note">A board is a finite automaton: the states Q are the open tiles, the letters are U, D, L, R, and &delta;(q, a) is where a robot on tile q ends up after command a. A word w is <b>synchronizing</b> if &delta;(Q<sub>0</sub>, w) is a single state. Here Q<sub>0</sub> is the set of lit tiles of level 1-2 and w is the solver's word <b>${word}</b>. Step through it and watch the set shrink.</p>
  <div class="teach"><canvas id="t-board"></canvas><div><div class="t-step" id="t-step"></div><div class="row"><button class="btn soft" id="t-prev">Previous letter</button><button class="btn primary" id="t-next">Next letter</button></div>
  <p class="note">Try in class: ask students to predict |S<sub>k+1</sub>| before pressing. A letter can only keep the set the same size or shrink it (two robots never split), which is why the size can be used as progress.</p></div></div>`;
  const draw = () => {
    const S = sets[k];
    drawBoard($("#t-board"), lv, { groups: S.map(([c, n], i) => ({ id: i, n, path: [xy(lv, c)] })), starts: false, maxW: 300, maxH: 240 });
    $("#t-step").innerHTML = `<div class="eyebrow">S<sub>${k}</sub> = &delta;(Q<sub>0</sub>, ${k ? word.slice(0, k) : "&epsilon;"})</div><b>{ ${S.map(([c]) => name(c)).join(", ")} }</b><span class="t-size">|S<sub>${k}</sub>| = ${S.length}${k === word.length ? " &rarr; synchronized, and on home" : ""}</span>`;
    $("#t-prev").disabled = k === 0; $("#t-next").disabled = k === word.length;
  };
  $("#t-prev").onclick = () => { k = Math.max(0, k - 1); draw(); };
  $("#t-next").onclick = () => { k = Math.min(word.length, k + 1); draw(); };
  draw();
}

function renderAI() {
  const box = $("#lab-ai");
  if (!AI) { box.remove(); return; }
  const rows = AI.levels, C = { steps: "First steps", walls: "Walls", ice: "Ice", belts: "Belts", tilt: "Tilt" };
  const solved = rows.filter((r) => r.solved).length, atPar = rows.filter((r) => r.solved && r.moves === r.par).length;
  const ice = AI.chapters.find((c) => c.chapter === "ice"), tilt = AI.chapters.find((c) => c.chapter === "tilt");
  box.innerHTML = `<h3>Test 3, AI first-timer: ${solved} of ${rows.length} levels solved, ${atPar} at par</h3>
  <p class="note">${AI.model}, ${AI.rule}. One fresh session per level, in the campaign order of the time (ice was chapter 3). A text board with replayable tries is easier than a person's first go in the real UI, so read these as relative results. Its notes came out in Korean (my machine's language setting), so they are paraphrased here; full transcripts are in <code>tools/ai_playtest/</code>.</p>
  <div class="ai-table"><table><thead><tr><th>Chapter</th><th>Solved at par</th><th>AI moves / par</th><th>Bot difficulty (mean)</th></tr></thead><tbody>
  ${AI.chapters.map((c) => `<tr${c.chapter === "ice" ? ' class="hl"' : ""}><td>${C[c.chapter]}</td><td>${c.atPar} / ${c.levels}</td><td>${c.movesOverPar.toFixed(2)}&times;</td><td>${c.botDifficulty}</td></tr>`).join("")}
  ${(AI.retest?.chapters || []).map((c) => `<tr class="hl"><td>${C[c.chapter]}, re-test after v4</td><td>${c.atPar} / ${c.levels}</td><td>${c.movesOverPar.toFixed(2)}&times;</td><td>${c.botDifficulty}</td></tr>`).join("")}
  </tbody></table></div>
  <ul class="findings">
  <li><b>The bots and the AI disagree about ice.</b> The bot model rated ice no harder than the other mechanics (mean ${ice.botDifficulty} vs ${AI.chapters.find((c) => c.chapter === "belts").botDifficulty} for belts and ${tilt.botDifficulty} for tilt), but the AI reached par on ${ice.atPar} of ${ice.levels} ice levels and used ${ice.movesOverPar}&times; par on average, against ${tilt.atPar} of ${tilt.levels} at par on tilt. (Belts were 0 of 5 at par too, but four of them only one move over, so they stayed.) Sliding makes outcomes hard to picture, which the bots cannot feel. <b>Change:</b> Ice is now the last chapter, and its first level says that one press can move two possibilities very different distances.</li>
  <li><b>It thought home was a stopping tile</b> (on ice level 3-2 it wrote that it was confused that possibilities did not stay on home when it pressed right or down). <b>Change:</b> the rules now say home is an ordinary tile and you win the instant the last possibility stands on it.</li>
  <li><b>It gathered everyone first, then walked home</b> (level 1-6: 16 moves, par 11). <b>Change:</b> 1-6 now hints that merging on the way home is shorter.</li>
  ${AI.retest ? (() => { const r = AI.retest.chapters[0]; return `<li><b>Re-test after the change.</b> Same model, same limits, fresh sessions, the new rules text, on the 5 ice levels: ${r.atPar} of ${r.levels} at par, ${r.movesOverPar.toFixed(2)}&times; par on average (was ${ice.atPar} of ${ice.levels} and ${ice.movesOverPar.toFixed(2)}&times;). None of its five notes mention home any more; three still say sliding was hard to predict. So the rules fix worked, and ice is still the hardest mechanic for this tester, which is why it stays last. One run of five levels, so this is a small sample. Transcripts: <code>tools/ai_playtest_v4/</code>.</li>`; })() : ""}
  <li><b>Overall agreement is weak.</b> Rank correlation between bot difficulty and the AI's moves over par is only &rho; = ${AI.spearman_difficulty_vs_overpar} (par alone: ${AI.spearman_par_vs_overpar}). So the bot score is a useful filter (walls, traps, mashable levels) but not a validated difficulty measure. Next step: the same table with real people.</li>
  </ul>`;
}
const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------------------------------------------------------------- router
function route() {
  if (game) { game.destroy(); game = null; window.__game = null; }
  $("#win")?.remove();
  view.innerHTML = "";
  const h = location.hash.replace(/^#\/?/, "");
  const [a, b] = h.split("/");
  $$(".top nav a").forEach((x) => x.classList.toggle("on", x.dataset.nav === ({ "": "levels", play: "levels", daily: "daily", "daily-play": "daily", make: "make", custom: "make", lab: "lab" }[a || ""])));
  if (a === "play" && chapterOf(b)) { const l = chapterOf(b); startGame(l, levelCtx(l)); }
  else if (a === "daily") viewDaily(b);
  else if (a === "daily-play") viewDailyPlay(b || today());
  else if (a === "make") viewMake();
  else if (a === "custom" && b) viewCustom(b);
  else if (a === "lab") viewLab();
  else viewLevels();
  window.scrollTo(0, 0);
}

Promise.all([fetch("data/levels.json").then((r) => r.json()), fetch("data/playtest.json").then((r) => r.json()), fetch("data/ai_playtest.json").then((r) => (r.ok ? r.json() : null)).catch(() => null)]).then(([lv, pt, ai]) => {
  LEVELS = lv; PT = pt; AI = ai;
  window.addEventListener("hashchange", route);
  route();
  document.documentElement.dataset.ready = "1";
});
void DIR_KEYS; void step; void generate;
