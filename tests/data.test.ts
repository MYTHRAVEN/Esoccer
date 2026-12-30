// Data integrity: `npx vite-node tests/data.test.ts`
import assert from "node:assert/strict";
import fs from "node:fs";
import rosters from "../src/data/players/rosters.json";
import { RATING_OVERRIDES } from "../src/data/players/ratings";
import { parseSquad } from "../src/services/wikiRoster.js";

assert.equal(rosters.clubs.length, 13);
const all = rosters.clubs.flatMap((c) => c.players);
assert.equal(new Set(all.map((p) => p.id)).size, all.length, "a player is listed at two clubs");
for (const c of rosters.clubs) assert.ok(c.verified && c.revisionId && c.players.length >= 18, c.clubId);

const names = new Set(all.map((p) => p.name));
const profiles = [...fs.readFileSync("src/data/appearances/profiles.ts", "utf8").matchAll(/"([^"]+)": "[a-z0-9]+,[a-z0-9]+,[kdmb],/g)].map((m) => m[1]);
const stale = [...new Set([...RATING_OVERRIDES.keys(), ...profiles])].filter((n) => !names.has(n));
if (stale.length) console.log("Overrides without a rostered player (harmless):", stale.join(", "));

const sample = "{{Fs start}}\n{{Fs player|no=9|nat=ENG|pos=FW|name=[[A B (footballer)|A B]]|other={{x|y}}}}\n{{Fs end}}\n{{Fs player|no=1|name=[[Loaned Out]]}}";
assert.deepEqual(parseSquad(sample).map((p: any) => [p.name, p.shirtNumber]), [["A B", 9]]);
console.log(`OK ${all.length} players, ${rosters.clubs.length} verified clubs`);
