import type { Club, Kit, KitPattern, League } from "../../types";

export const LEAGUES: League[] = [
  { id: "eng", name: "Premier League", country: "England" },
  { id: "esp", name: "La Liga", country: "Spain" },
  { id: "ger", name: "Bundesliga", country: "Germany" },
  { id: "ita", name: "Serie A", country: "Italy" },
  { id: "fra", name: "Ligue 1", country: "France" },
];

const k = (pattern: KitPattern, primary: string, secondary: string, shorts: string, socks: string, text: string): Kit => ({ pattern, primary, secondary, shorts, socks, text });
const club = (id: string, name: string, short: string, leagueId: string, stars: number, home: Kit, away: Kit, third: Kit, gk: Kit): Club => ({
  id, name, short, leagueId, country: LEAGUES.find((l) => l.id === leagueId)!.country, stars, kits: { home, away, third, gk },
});
const gkGreen = k("band", "#1fbf6a", "#0d6b3b", "#0f1d16", "#1fbf6a", "#ffffff");
const gkOrange = k("plain", "#ff7a1a", "#7a3200", "#1a1a1a", "#ff7a1a", "#111111");
const gkPurple = k("pinstripe", "#6b3fd6", "#b79bff", "#24124f", "#6b3fd6", "#ffffff");

/**
 * Kit designs are ORIGINAL PES Ultimate artwork in traditional club colours.
 * They are not official replicas and carry no club crest or sponsor.
 */
export const CLUBS: Club[] = [
  club("rma", "Real Madrid", "RMA", "esp", 5, k("plain", "#f6f6f4", "#c9a227", "#f6f6f4", "#f6f6f4", "#14213d"), k("pinstripe", "#1b1f4b", "#3b4285", "#1b1f4b", "#1b1f4b", "#ffffff"), k("band", "#f57f29", "#1d1d1d", "#1d1d1d", "#f57f29", "#ffffff"), gkGreen),
  club("bar", "Barcelona", "BAR", "esp", 5, k("stripes", "#0a2a6e", "#9b0f3c", "#0a2a6e", "#0a2a6e", "#ffd34d"), k("plain", "#f2d44a", "#9b0f3c", "#f2d44a", "#f2d44a", "#0a2a6e"), k("sash", "#101820", "#e83e8c", "#101820", "#101820", "#ffffff"), gkOrange),
  club("mci", "Manchester City", "MCI", "eng", 5, k("plain", "#7cc0ea", "#ffffff", "#ffffff", "#7cc0ea", "#12264a"), k("band", "#141726", "#c8102e", "#141726", "#141726", "#ffffff"), k("hoops", "#f2f0e6", "#2e6f5e", "#2e6f5e", "#f2f0e6", "#111111"), gkPurple),
  club("mun", "Manchester United", "MUN", "eng", 4, k("plain", "#c70d20", "#ffffff", "#ffffff", "#111111", "#ffffff"), k("pinstripe", "#ece8de", "#9a1b28", "#161616", "#ece8de", "#7a0c17"), k("plain", "#111111", "#d4af37", "#111111", "#111111", "#d4af37"), gkGreen),
  club("liv", "Liverpool", "LIV", "eng", 5, k("plain", "#b80a24", "#f4d35e", "#b80a24", "#b80a24", "#ffffff"), k("band", "#efe9dc", "#0f5c4a", "#0f5c4a", "#efe9dc", "#111111"), k("plain", "#1d2a30", "#4de0c2", "#1d2a30", "#1d2a30", "#4de0c2"), gkPurple),
  club("ars", "Arsenal", "ARS", "eng", 5, k("sleeves", "#d60d1f", "#ffffff", "#ffffff", "#d60d1f", "#ffffff"), k("plain", "#f4d128", "#10234d", "#10234d", "#f4d128", "#10234d"), k("sash", "#0f1b3d", "#8fd3ff", "#0f1b3d", "#0f1b3d", "#ffffff"), gkGreen),
  club("che", "Chelsea", "CHE", "eng", 4, k("plain", "#0b3fa8", "#ffffff", "#0b3fa8", "#ffffff", "#ffffff"), k("pinstripe", "#e8e4d8", "#0b3fa8", "#e8e4d8", "#e8e4d8", "#0b2457"), k("plain", "#15151c", "#ffb23f", "#15151c", "#15151c", "#ffb23f"), gkOrange),
  club("bay", "Bayern Munich", "FCB", "ger", 5, k("band", "#d0102f", "#ffffff", "#d0102f", "#d0102f", "#ffffff"), k("plain", "#f3f3f3", "#d0102f", "#15181f", "#f3f3f3", "#15181f"), k("hoops", "#171a22", "#8c1127", "#171a22", "#171a22", "#ffffff"), gkGreen),
  club("bvb", "Borussia Dortmund", "BVB", "ger", 4, k("plain", "#fdd90a", "#111111", "#111111", "#fdd90a", "#111111"), k("stripes", "#141414", "#2b2b2b", "#141414", "#141414", "#fdd90a"), k("sash", "#f2f2f2", "#fdd90a", "#f2f2f2", "#f2f2f2", "#111111"), gkPurple),
  club("psg", "Paris Saint-Germain", "PSG", "fra", 5, k("band", "#0b1e4d", "#cf1232", "#0b1e4d", "#0b1e4d", "#ffffff"), k("plain", "#f4f4f4", "#cf1232", "#f4f4f4", "#f4f4f4", "#0b1e4d"), k("plain", "#3b3f46", "#ff8fb1", "#3b3f46", "#3b3f46", "#ff8fb1"), gkOrange),
  club("juv", "Juventus", "JUV", "ita", 4, k("stripes", "#f4f4f4", "#111111", "#111111", "#f4f4f4", "#d9b44a"), k("plain", "#f08bb4", "#111111", "#111111", "#f08bb4", "#111111"), k("plain", "#13294b", "#e8d27a", "#13294b", "#13294b", "#e8d27a"), gkGreen),
  club("int", "Inter", "INT", "ita", 5, k("stripes", "#0057b8", "#0a0a0a", "#0a0a0a", "#0a0a0a", "#ffffff"), k("plain", "#f5f5f2", "#0057b8", "#f5f5f2", "#f5f5f2", "#0a1d45"), k("band", "#f6c800", "#0a1d45", "#0a1d45", "#f6c800", "#0a1d45"), gkOrange),
  club("mil", "AC Milan", "MIL", "ita", 4, k("stripes", "#d0021b", "#0a0a0a", "#f4f4f4", "#0a0a0a", "#ffffff"), k("plain", "#f4f4f0", "#d0021b", "#f4f4f0", "#f4f4f0", "#111111"), k("hoops", "#1f3a34", "#c7b27a", "#1f3a34", "#1f3a34", "#ffffff"), gkPurple),
];
export const clubById = (id: string) => CLUBS.find((c) => c.id === id) ?? CLUBS[0];
export const leagueById = (id: string) => LEAGUES.find((l) => l.id === id)!;
