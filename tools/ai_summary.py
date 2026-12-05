"""Summarise the AI think-aloud playtest (tools/ai_playtest.sh) into site/data/ai_playtest.json.
usage: python3 tools/ai_summary.py"""
import json, re, os, math
HERE = os.path.dirname(os.path.abspath(__file__))
levels = json.load(open(os.path.join(HERE, "..", "site", "data", "levels.json")))
log = [json.loads(l) for l in open(os.path.join(HERE, "ai_playtest", "playlog.jsonl"))]
rows = []
for lv in levels:
    path = os.path.join(HERE, "ai_playtest", lv["id"] + ".jsonl")
    if not os.path.exists(path): continue
    tries = [x for x in log if x["id"] == lv["id"] and x["moves"]]
    win = next((x for x in tries if x["won"]), None)
    says, result = [], ""
    for line in open(path):
        try: o = json.loads(line)
        except Exception: continue
        if o.get("type") == "assistant":
            for c in o["message"]["content"]:
                if c.get("type") == "text":
                    says += [m.strip() for m in re.findall(r"SAY:\s*(.+)", c["text"])]
        if o.get("type") == "result": result = o.get("result", "")
    m = re.search(r"RESULT:.*?SAY:\s*(.+)", result)
    final_say = m.group(1).strip() if m else (says[-1] if says else "")
    if says and final_say == says[-1]: says = says[:-1]
    rows.append({"id": lv["id"], "name": lv.get("name", ""), "par": lv["par"], "difficulty": lv["difficulty"], "tries": len(tries),
                 "solved": bool(win), "moves": len(win["moves"]) if win else None, "say": final_say, "comments": says})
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
# effort = tries, with giving up counted as 13 (one more than the limit)
eff = [r["tries"] if r["solved"] else 13 for r in rows]
rho = corr(rank([r["difficulty"] for r in rows]), rank(eff))
rho_par = corr(rank([r["par"] for r in rows]), rank(eff))
out = {"model": "claude-haiku-5-5", "levels": rows, "spearman_difficulty_vs_tries": round(rho, 2), "spearman_par_vs_tries": round(rho_par, 2)}
json.dump(out, open(os.path.join(HERE, "ai_playtest_raw.json"), "w"), indent=1, ensure_ascii=False)
print(json.dumps({k: v for k, v in out.items() if k != "levels"}))
for r in rows: print(r["id"], r["par"], r["difficulty"], r["tries"], r["solved"], r["moves"], "|", r["say"][:110])
