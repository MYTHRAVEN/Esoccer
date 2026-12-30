import bundled from "../data/players/rosters.json";
import { CLUB_PAGES, apiUrl, parseResponse } from "./wikiRoster.js";

export interface RosterEntry { id: string; name: string; shirtNumber: number | null; pos: string; nationality: string; captain: boolean }
export interface ClubRoster { clubId: string; page: string; revisionId: number; revisionDate: string; verified: boolean; players: RosterEntry[] }
export interface RosterFile { retrieved: string; source: string; license: string; clubs: ClubRoster[] }

const KEY = "pesu.roster.v1";

function valid(f: unknown): f is RosterFile {
  const r = f as RosterFile;
  return !!r && Array.isArray(r.clubs) && r.clubs.every((c) => typeof c.clubId === "string" && Array.isArray(c.players) && c.players.every((p) => p.id && p.name));
}

function load(): RosterFile {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) || "null");
    if (valid(stored) && stored.retrieved > (bundled as RosterFile).retrieved) return stored;
  } catch { /* ignore corrupt cache */ }
  return bundled as RosterFile;
}

let current = load();
export const roster = () => current;
export const clubRoster = (clubId: string) => current.clubs.find((c) => c.clubId === clubId);

/** Pulls fresh squads. Unverifiable clubs keep their previous list, flagged unverified. */
export async function refreshRosters(): Promise<{ updated: number; failed: string[] }> {
  const res = await fetch(apiUrl(Object.values(CLUB_PAGES)));
  if (!res.ok) throw new Error("Roster source returned " + res.status);
  const next = parseResponse(await res.json(), new Date().toISOString()) as RosterFile;
  const failed: string[] = [];
  const clubs = current.clubs.map((old) => {
    const fresh = next.clubs.find((c) => c.clubId === old.clubId);
    if (fresh?.verified) return fresh;
    failed.push(old.clubId);
    return { ...old, verified: false };
  });
  current = { ...next, clubs };
  localStorage.setItem(KEY, JSON.stringify(current));
  return { updated: clubs.length - failed.length, failed };
}
