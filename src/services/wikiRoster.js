// Shared by tools/update-rosters.mjs (build time) and rosterService.ts (in-app refresh).
// Source: Wikipedia "current squad" templates, text licensed CC BY-SA 4.0.

export const CLUB_PAGES = {
  rma: "Real Madrid CF", bar: "FC Barcelona", mci: "Manchester City F.C.", mun: "Manchester United F.C.",
  liv: "Liverpool F.C.", ars: "Arsenal F.C.", che: "Chelsea F.C.", bay: "FC Bayern Munich", bvb: "Borussia Dortmund",
  psg: "Paris Saint-Germain FC", juv: "Juventus FC", int: "Inter Milan", mil: "AC Milan",
};

export function apiUrl(titles) {
  return (
    "https://en.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content|timestamp|ids&rvslots=main" +
    "&format=json&formatversion=2&redirects=1&origin=*&titles=" + encodeURIComponent(titles.join("|"))
  );
}

export function playerId(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return "player_" + (h >>> 0).toString(36);
}

/** Splits template parameters on top-level pipes only. */
function params(body) {
  const out = {};
  let depth = 0, cur = "";
  const parts = [];
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === "[[" || two === "{{") { depth++; cur += two; i++; continue; }
    if (two === "]]" || two === "}}") { depth--; cur += two; i++; continue; }
    if (body[i] === "|" && depth === 0) { parts.push(cur); cur = ""; } else cur += body[i];
  }
  parts.push(cur);
  for (const p of parts) {
    const eq = p.indexOf("=");
    if (eq > 0) out[p.slice(0, eq).trim().toLowerCase()] = p.slice(eq + 1).trim();
  }
  return out;
}

export function parseSquad(wikitext) {
  const text = wikitext.replace(/<!--[\s\S]*?-->/g, "").replace(/<ref[^>]*\/>/g, "").replace(/<ref[\s\S]*?<\/ref>/g, "");
  const start = text.search(/\{\{\s*(fs|football squad) start/i);
  if (start < 0) return [];
  const rest = text.slice(start);
  const end = rest.search(/\{\{\s*(fs|football squad) end/i);
  const block = end > 0 ? rest.slice(0, end) : rest.slice(0, 8000);
  const players = [];
  const re = /\{\{\s*(?:fs|football squad) player\s*\|/gi;
  let m;
  while ((m = re.exec(block))) {
    let depth = 1, i = re.lastIndex;
    for (; i < block.length && depth; i++) {
      if (block.startsWith("{{", i)) { depth++; i++; } else if (block.startsWith("}}", i)) { depth--; i++; }
    }
    const p = params(block.slice(re.lastIndex, i - 2));
    const link = (p.name || "").match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);
    const sortname = (p.name || "").match(/\{\{\s*sortname\s*\|([^|}]+)\|([^|}]+)/i);
    const name = link ? link[2] || link[1] : sortname ? `${sortname[1]} ${sortname[2]}` : (p.name || "").replace(/[[\]{}']/g, "");
    if (!name) continue;
    const wikiTitle = link ? link[1] : name;
    const no = parseInt(p.no, 10);
    players.push({
      id: playerId(wikiTitle),
      name: name.trim(),
      shirtNumber: Number.isFinite(no) ? no : null,
      pos: (p.pos || "MF").toUpperCase().slice(0, 2),
      nationality: (p.nat || "").toUpperCase().slice(0, 3),
      captain: /\|captain\]\]|^captain$/i.test(p.other || ""),
    });
  }
  return players;
}

export function parseResponse(json, retrieved) {
  const redirects = Object.fromEntries((json.query.redirects || []).map((r) => [r.from, r.to]));
  const clubs = [];
  for (const [clubId, title] of Object.entries(CLUB_PAGES)) {
    const page = json.query.pages.find((p) => p.title === (redirects[title] || title));
    const rev = page?.revisions?.[0];
    if (!rev) continue;
    const players = parseSquad(rev.slots.main.content);
    clubs.push({
      clubId, page: page.title, revisionId: rev.revid, revisionDate: rev.timestamp,
      verified: players.length >= 18 && players.length <= 45, players,
    });
  }
  return { retrieved, source: "Wikipedia current-squad tables", license: "CC BY-SA 4.0", clubs };
}
