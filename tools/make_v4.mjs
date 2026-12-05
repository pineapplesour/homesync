// Pack v4 = pack v3 after the AI first-timer test (tools/ai_playtest.sh, summary in site/data/ai_playtest.json):
//  - Ice moves from chapter 3 to the last chapter: the AI reached par on 0 of 5 ice levels (1.85x par on average)
//    but on 5 of 5 tilt levels, while the bot difficulty rated ice the easiest mechanic chapter.
//  - Clearer text where the AI got confused (home is an ordinary tile; merging on the way home is allowed).
// Levels themselves are unchanged, so their bot reports are reused.
import { readFileSync, writeFileSync } from "node:fs";
const v3 = JSON.parse(readFileSync("tools/packs/pack-v3.json", "utf8"));
const ORDER = ["steps", "walls", "belts", "tilt", "ice"];
const HINT = {
  "steps-6": "You don't have to gather everyone first and then walk home. Merging on the way home is shorter.",
  "ice-1": "On ice you keep sliding until you reach a normal tile or a wall. One press can move two possibilities very different distances.",
};
const v4 = ORDER.flatMap((c) => v3.filter((l) => l.chapter === c)).map((l) => ({ ...l, hint: HINT[l.id] ?? l.hint }));
writeFileSync("tools/packs/pack-v4.json", JSON.stringify(v4, null, 1));
console.log(v4.map((l) => l.id).join(" "));
