"""Summarise the AI playtest (tools/ai_playtest.sh) into tools/ai_playtest_raw.json (with the model's notes) and the
exact numbers the Lab page shows, site/data/ai_playtest.json. A re-test run in tools/ai_playtest_v4/ (if present)
is added as "retest".   usage: python3 tools/ai_summary.py"""
import json, re, os, math
HERE = os.path.dirname(os.path.abspath(__file__))
levels = json.load(open(os.path.join(HERE, "..", "site", "data", "levels.json")))
def summarise(run):
  log = [json.loads(l) for l in open(os.path.join(HERE, run, "playlog.jsonl"))]
  rows = []
  for lv in levels:
    path = os.path.join(HERE, run, lv["id"] + ".jsonl")
    md = os.path.join(HERE, run, "transcripts", lv["id"] + ".md")
    tries = [x for x in log if x["id"] == lv["id"] and x["moves"]]
    win = next((x for x in tries if x["won"]), None)
    says, result = [], ""
    if not os.path.exists(path):
      # the raw session logs are not committed (they hold local session metadata); the cleaned transcript has the same text
      if not os.path.exists(md): continue
      text = open(md).read()
      notes = [b.strip() for b in re.findall(r"\*\*Model:\*\* (.*?)(?=\n```|\n\*\*Model|\Z)", text, re.S)]
      result = (re.findall(r"RESULT:[^\n]*", text) or [""])[-1]
      notes = [re.sub(r"\n*RESULT:[^\n]*", "", n).strip() for n in notes]
      says = [n for n in notes if n and not n.startswith("RESULT:")]
      m = re.search(r"confusing or fun:\s*(.+)", result)
      rows.append({"id": lv["id"], "name": lv.get("name", ""), "par": lv["par"], "difficulty": lv["difficulty"], "tries": len(tries),
                   "solved": bool(win), "moves": len(win["moves"]) if win else None, "say": m.group(1).strip() if m else "", "comments": says})
      continue
    for line in open(path):
        try: o = json.loads(line)
        except Exception: continue
        if o.get("type") == "assistant":
            for c in o["message"]["content"]:
                if c.get("type") == "text":
                    says.append(c["text"].strip())
        if o.get("type") == "result": result = o.get("result", "")
    m = re.search(r"confusing or fun:\s*(.+)", result)
    final_say = m.group(1).strip() if m else ""
    says = [x for x in says if x and not x.startswith("RESULT:")]
    rows.append({"id": lv["id"], "name": lv.get("name", ""), "par": lv["par"], "difficulty": lv["difficulty"], "tries": len(tries),
                 "solved": bool(win), "moves": len(win["moves"]) if win else None, "say": final_say, "comments": says})
  return rows
def rank(x):
    s = sorted(range(len(x)), key=lambda i: x[i]); r = [0] * len(x); i = 0
    while i < len(s):
        j = i
        while j + 1 < len(s) and x[s[j + 1]] == x[s[i]]: j += 1
        for k in range(i, j + 1): r[s[k]] = (i + j) / 2
        i = j + 1
    return r
def corr(a, b):
    ma, mb = sum(a) / len(a), sum(b) / len(b)
    n = sum((x - ma) * (y - mb) for x, y in zip(a, b)); d = math.sqrt(sum((x - ma) ** 2 for x in a) * sum((y - mb) ** 2 for y in b))
    return n / d if d else float("nan")
# chapters in the campaign order at the time of the first test (v3: ice was chapter 3)
ORDER = ["steps", "walls", "ice", "belts", "tilt"]
def chapters(rows):
    out = []
    for ch in ORDER:
        rs = [r for r in rows if r["id"].split("-")[0] == ch]
        if not rs: continue
        out.append({"chapter": ch, "levels": len(rs), "atPar": sum(1 for r in rs if r["solved"] and r["moves"] == r["par"]),
                    "solved": sum(1 for r in rs if r["solved"]),
                    "movesOverPar": round(sum((r["moves"] if r["solved"] else 2 * r["par"]) / r["par"] for r in rs) / len(rs), 2),
                    "botDifficulty": round(sum(r["difficulty"] for r in rs) / len(rs))})
    return out
slim = lambda rows: [{k: r[k] for k in ("id", "name", "par", "difficulty", "tries", "solved", "moves")} for r in sorted(rows, key=lambda r: (ORDER.index(r["id"].split("-")[0]), int(r["id"].split("-")[1])))]
rows = summarise("ai_playtest")
# effort = moves over par (all 26 were solved in the first run); giving up would count as 2x par
over = [(r["moves"] if r["solved"] else 2 * r["par"]) / r["par"] for r in rows]
rho = corr(rank([r["difficulty"] for r in rows]), rank(over))
rho_par = corr(rank([r["par"] for r in rows]), rank(over))
site = {"model": "Claude Haiku 5.5", "date": "2026-12-05", "rule": "at most 12 tries per level, rules text only, board as text",
        "levels": slim(rows), "chapters": chapters(rows), "spearman_difficulty_vs_overpar": round(rho, 2), "spearman_par_vs_overpar": round(rho_par, 2)}
raw = {"model": "claude-haiku-5-5", "levels": rows}
if os.path.exists(os.path.join(HERE, "ai_playtest_v4", "playlog.jsonl")):
    re_rows = summarise("ai_playtest_v4")
    site["retest"] = {"note": "re-test after v4 (new rules text: home is an ordinary tile), same model and limits, fresh sessions",
                      "levels": slim(re_rows), "chapters": chapters(re_rows)}
    raw["retest"] = re_rows
json.dump(raw, open(os.path.join(HERE, "ai_playtest_raw.json"), "w"), indent=1, ensure_ascii=False)
json.dump(site, open(os.path.join(HERE, "..", "site", "data", "ai_playtest.json"), "w"), indent=1, ensure_ascii=False)
print(json.dumps({k: v for k, v in site.items() if k not in ("levels",)}, ensure_ascii=False))
