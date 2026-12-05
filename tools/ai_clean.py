"""Turn raw stream-json transcripts (not committed: they contain local session metadata) into readable
tools/ai_playtest/transcripts/<level>.md with only the model's text, its commands and the game's replies."""
import json, os, glob
HERE = os.path.dirname(os.path.abspath(__file__))
for run in ("ai_playtest", "ai_playtest_v4"):
 out = os.path.join(HERE, run, "transcripts"); os.makedirs(out, exist_ok=True)
 for p in sorted(glob.glob(os.path.join(HERE, run, "*.jsonl"))):
     lid = os.path.basename(p)[:-6]
     if lid == "playlog": continue
     lines = [f"# AI first-timer transcript: {lid}" + (" (re-test after v4)" if run.endswith("v4") else ""), "", "Model: Claude Haiku 5.5. The model wrote its notes in Korean (machine language setting); kept as written.", ""]
     for line in open(p):
         try: o = json.loads(line)
         except Exception: continue
         if o.get("type") == "assistant":
             for c in o["message"]["content"]:
                 if c.get("type") == "text" and c["text"].strip(): lines += ["**Model:** " + c["text"].strip(), ""]
                 if c.get("type") == "tool_use": lines += ["```", "$ " + c["input"].get("command", ""), "```"]
         if o.get("type") == "user":
             for c in o["message"].get("content", []):
                 if isinstance(c, dict) and c.get("type") == "tool_result":
                     t = c.get("content"); t = t if isinstance(t, str) else "\n".join(x.get("text", "") for x in t if isinstance(x, dict))
                     lines += ["```", t.strip(), "```", ""]
     open(os.path.join(out, lid + ".md"), "w").write("\n".join(lines))
print("ok")
