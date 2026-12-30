import { useSyncExternalStore } from "react";
import type { GraphicsSettings, TimeOfDay } from "../types";
import { deviceInfo, PRESETS } from "./graphicsService";
import { bestEleven, clubPlayers, getPlayer, setTraining } from "./playerService";

export interface Fixture { home: string; away: string; hs: number | null; as: number | null }
export interface Competition { kind: "cup" | "league"; club: string; round: number; teams: string[]; rounds: Fixture[][]; done: boolean; champion: string | null }

export interface Save {
  version: 1;
  coins: number;
  points: number; // training points
  club: string; // team identity (kits) of My Team
  owned: string[];
  lineup: string[];
  training: Record<string, number>;
  stadium: string;
  tod: TimeOfDay;
  seatColor: string | null;
  graphics: GraphicsSettings;
  sound: boolean;
  halfSeconds: number;
  difficulty: 0 | 1 | 2;
  daily: string;
  claimed: string[];
  record: { played: number; won: number; drawn: number; lost: number; goals: number };
  competition: Competition | null;
}

const KEY = "pesu.save.v1";

function fresh(club = "rma"): Save {
  const owned = clubPlayers(club).map((p) => p.id);
  return {
    version: 1, coins: 3000, points: 20, club, owned, lineup: bestEleven(owned), training: {},
    stadium: "aurora", tod: "night", seatColor: null,
    graphics: { ...PRESETS[deviceInfo().recommended] },
    sound: true, halfSeconds: 120, difficulty: 1, daily: "", claimed: [],
    record: { played: 0, won: 0, drawn: 0, lost: 0, goals: 0 }, competition: null,
  };
}

/** Drops ids that left the squads after a roster update and refills the XI. */
function repair(s: Save): Save {
  const owned = s.owned.filter((id) => getPlayer(id));
  if (owned.length < 11) owned.push(...clubPlayers(s.club).map((p) => p.id).filter((id) => !owned.includes(id)));
  const ok = s.lineup.length === 11 && new Set(s.lineup).size === 11 && s.lineup.every((id) => owned.includes(id));
  return { ...s, owned, lineup: ok ? s.lineup : bestEleven(owned) };
}

let state: Save;
const listeners = new Set<() => void>();

export function getSave(): Save {
  if (!state) {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || "null");
      state = raw?.version === 1 ? repair({ ...fresh(), ...raw }) : fresh();
    } catch {
      state = fresh();
    }
    setTraining(state.training);
  }
  return state;
}

export function update(patch: Partial<Save> | ((s: Save) => Partial<Save>)) {
  const s = getSave();
  state = { ...s, ...(typeof patch === "function" ? patch(s) : patch) };
  setTraining(state.training);
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ }
  listeners.forEach((l) => l());
}

export const revalidate = () => update((s) => repair(s));
export const chooseClub = (club: string) => update((s) => {
  const squad = clubPlayers(club).map((p) => p.id);
  const owned = [...new Set([...s.owned, ...squad])];
  return { club, owned, lineup: bestEleven(squad) };
});

export function useSave() {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, getSave);
}
