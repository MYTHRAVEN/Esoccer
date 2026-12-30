// Refreshes src/data/players/rosters.json. Usage: node tools/update-rosters.mjs
import fs from "node:fs";
import { CLUB_PAGES, apiUrl, parseResponse } from "../src/services/wikiRoster.js";

const res = await fetch(apiUrl(Object.values(CLUB_PAGES)), { headers: { "user-agent": "pes-ultimate-roster/1.0" } });
if (!res.ok) throw new Error("HTTP " + res.status);
const data = parseResponse(await res.json(), new Date().toISOString());
for (const c of data.clubs) console.log(c.clubId, c.players.length, c.verified ? "ok" : "UNVERIFIED", c.revisionDate);
if (data.clubs.length < Object.keys(CLUB_PAGES).length) console.warn("Some clubs missing; they will show as unverified.");
fs.writeFileSync("src/data/players/rosters.json", JSON.stringify(data));
