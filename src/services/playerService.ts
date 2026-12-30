import { appearanceFor, seeded } from "../data/appearances/profiles";
import { clubById } from "../data/clubs/clubs";
import { RATING_OVERRIDES } from "../data/players/ratings";
import type { Appearance, Attributes, Player, Position } from "../types";
import { roster } from "./rosterService";

/** The single source of player truth: cards, squad screen and 3D match all read from here. */
let players = new Map<string, Player>();
let appearances = new Map<string, Appearance>();
let builtFrom = "";
const training = new Map<string, number>();

const POS: Record<string, Position> = { GK: "GK", DF: "DF", MF: "MF", FW: "FW" };
const SHAPE: Record<Position, Attributes> = {
  GK: { pace: -28, shooting: -55, passing: -14, dribbling: -34, defending: 3, physical: -3 },
  DF: { pace: -4, shooting: -28, passing: -9, dribbling: -11, defending: 3, physical: 2 },
  MF: { pace: -3, shooting: -8, passing: 3, dribbling: 2, defending: -13, physical: -6 },
  FW: { pace: 4, shooting: 2, passing: -8, dribbling: 2, defending: -45, physical: -5 },
};

function build() {
  if (builtFrom === roster().retrieved) return;
  builtFrom = roster().retrieved;
  players = new Map();
  appearances = new Map();
  for (const c of roster().clubs) {
    const club = clubById(c.clubId);
    for (const e of c.players) {
      const r = seeded(e.id + "attr");
      const position = POS[e.pos] ?? "MF";
      const squadBase = club.stars === 5 ? 79 : 77;
      const youth = (e.shirtNumber ?? 50) > 33 ? -9 : (e.shirtNumber ?? 50) > 24 ? -3 : 0;
      const overall = RATING_OVERRIDES.get(e.name) ?? Math.min(82, Math.round(squadBase + youth + r() * 6 - 2));
      const attr = {} as Attributes;
      (Object.keys(SHAPE[position]) as (keyof Attributes)[]).forEach((k) => {
        attr[k] = Math.max(20, Math.min(97, Math.round(overall + SHAPE[position][k] + r() * 8 - 4)));
      });
      const app = appearanceFor(e.id, e.name, e.nationality, position);
      appearances.set(app.id, app);
      players.set(e.id, {
        id: e.id, name: e.name, clubId: c.clubId, leagueId: club.leagueId, nationality: e.nationality,
        position, shirtNumber: e.shirtNumber, overall, appearanceId: app.id, attributes: attr, rosterVerified: c.verified,
      });
    }
  }
}

export function setTraining(levels: Record<string, number>) {
  training.clear();
  for (const [k, v] of Object.entries(levels)) training.set(k, v);
}

/** Player including training boosts. */
export function getPlayer(id: string): Player | undefined {
  build();
  const p = players.get(id);
  const boost = training.get(id);
  if (!p || !boost) return p;
  const attributes = { ...p.attributes };
  (Object.keys(attributes) as (keyof Attributes)[]).forEach((k) => (attributes[k] = Math.min(99, attributes[k] + boost)));
  return { ...p, overall: Math.min(99, p.overall + boost), attributes };
}
export function allPlayers(): Player[] {
  build();
  return [...players.keys()].map((id) => getPlayer(id)!);
}
export const clubPlayers = (clubId: string) => allPlayers().filter((p) => p.clubId === clubId);
export function getAppearance(p: Player): Appearance {
  build();
  return appearances.get(p.appearanceId)!;
}
export const shortName = (p: Player) => {
  const parts = p.name.split(" ");
  if (parts.length > 1 && /^(júnior|junior|jr\.?|neto|filho)$/i.test(parts[parts.length - 1]) && parts.length === 2) return parts[0] + (/neto/i.test(parts[1]) ? " Neto" : " Jr");
  return parts.length > 2 ? parts.slice(1).join(" ") : parts[parts.length - 1];
};

export const FORMATION_SLOTS: { pos: Position; label: string; x: number; z: number }[] = [
  // x: -1 own goal .. +1 opponent goal, z: -1 .. 1 across
  { pos: "GK", label: "GK", x: -0.95, z: 0 },
  { pos: "DF", label: "LB", x: -0.55, z: -0.72 },
  { pos: "DF", label: "CB", x: -0.66, z: -0.25 },
  { pos: "DF", label: "CB", x: -0.66, z: 0.25 },
  { pos: "DF", label: "RB", x: -0.55, z: 0.72 },
  { pos: "MF", label: "CM", x: -0.18, z: -0.42 },
  { pos: "MF", label: "DM", x: -0.32, z: 0 },
  { pos: "MF", label: "CM", x: -0.18, z: 0.42 },
  { pos: "FW", label: "LW", x: 0.25, z: -0.66 },
  { pos: "FW", label: "CF", x: 0.34, z: 0 },
  { pos: "FW", label: "RW", x: 0.25, z: 0.66 },
];

/** Strongest XI in 4-3-3 from a pool of player ids. */
export function bestEleven(ids: string[]): string[] {
  build();
  const pool = ids.map((i) => getPlayer(i)!).filter(Boolean).sort((a, b) => b.overall - a.overall);
  const used = new Set<string>();
  return FORMATION_SLOTS.map((slot) => {
    const pick = pool.find((p) => !used.has(p.id) && p.position === slot.pos)
      ?? pool.find((p) => !used.has(p.id) && p.position !== "GK" && slot.pos !== "GK")
      ?? pool.find((p) => !used.has(p.id));
    if (!pick) return "";
    used.add(pick.id);
    return pick.id;
  });
}
