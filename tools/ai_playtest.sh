#!/bin/bash
# AI think-aloud playtest: a small model (Claude Haiku) plays each campaign level for the first time through the text
# interface tools/play_cli.mjs, thinking aloud before each try. It is NOT a human; it is a cheap, repeatable stand-in
# that reads the same rules text players see. Output: tools/ai_playtest/<level>.jsonl (full transcript),
# tools/ai_playtest/playlog.jsonl (every try).   usage: tools/ai_playtest.sh [level ids...]
cd "$(dirname "$0")/.."
# OUT=tools/ai_playtest_v4 tools/ai_playtest.sh ice-1 ...  writes a separate run (used for the re-test after the v4 changes)
OUT=${OUT:-tools/ai_playtest}; mkdir -p $OUT
export PLAYLOG=$PWD/$OUT/playlog.jsonl
IDS=${@:-$(python3 -c "import json;print(' '.join(l['id'] for l in json.load(open('site/data/levels.json'))))")}
RULES='Homesync rules (same text the game shows): You are on one of the lit tiles but you do not know which. Every command (U, D, L, R) moves EVERY possible you the same way, one tile. Possibilities never block each other; they are your uncertainty, not clones. Moving into a wall means that possibility stays put, and that is how two possibilities catch up and merge. Ice (~): keep sliding in the same direction until you leave the ice or hit a wall. Belt (> < ^ v): after you land on it, it pushes you one tile in its direction. Tilt levels: every command slides everyone until they hit a wall. Home is an ordinary tile you can walk across; you win the instant the only possible you left is on home (H). Board key: # wall, . floor, H home, digits = how many possible yous are on that tile (* = 10 or more), @ = possible yous on home.'
for id in $IDS; do
  [ -s $OUT/$id.jsonl ] && continue
  P="You are a first-time player testing a puzzle game. $RULES

Play level $id. See the board with: node tools/play_cli.mjs $id \"\"   Try a sequence with: node tools/play_cli.mjs $id \"RRUL\" (moves are replayed from the start every time, so always send the full sequence you want).
Before every command, think aloud in one or two short sentences like a player would (what you notice, what you will try). Do not write code or use any other tool, and do not compute the answer with a program: reason about the board yourself. Aim for few moves. You may try at most 12 times. Stop as soon as a try says SOLVED, or give up after 12 tries.
Finish with exactly one line: RESULT: solved|gave_up | final moves: <number> | what was confusing or fun: <one sentence>"
  timeout 420 claude -p --model claude-haiku-5-5 --allowedTools "Bash(node tools/play_cli.mjs:*)" --output-format stream-json --verbose "$P" < /dev/null > $OUT/$id.jsonl 2> $OUT/$id.err
  echo "$id done $(date +%H:%M:%S)"
done
