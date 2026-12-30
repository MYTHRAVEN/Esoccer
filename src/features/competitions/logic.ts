import { CLUBS, clubById } from "../../data/clubs/clubs";
import { update, type Competition, type Fixture } from "../../services/saveService";

const shuffle = <T,>(a: T[]) => a.map((v) => [Math.random(), v] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

export function newCompetition(kind: "cup" | "league", club: string): Competition {
  const teams = shuffle(CLUBS.map((c) => c.id).filter((id) => id !== club)).slice(0, kind === "cup" ? 7 : 5);
  teams.unshift(club);
  let rounds: Fixture[][];
  const fx = (home: string, away: string): Fixture => ({ home, away, hs: null, as: null });
  if (kind === "cup") rounds = [[0, 2, 4, 6].map((i) => fx(teams[i], teams[i + 1]))];
  else {
    const ring = [...teams];
    rounds = Array.from({ length: teams.length - 1 }, () => {
      const r = [0, 1, 2].map((i) => fx(ring[i], ring[ring.length - 1 - i]));
      ring.splice(1, 0, ring.pop()!);
      return r;
    });
  }
  return { kind, club, round: 0, teams, rounds, done: false, champion: null };
}

export const userFixture = (c: Competition) => (c.done ? null : c.rounds[c.round].find((f) => f.home === c.club || f.away === c.club) ?? null);

function simulate(a: string, b: string): [number, number] {
  const goals = (x: string, y: string) => {
    const mean = 1.3 + (clubById(x).stars - clubById(y).stars) * 0.45;
    let n = 0;
    for (let i = 0; i < 6; i++) if (Math.random() < Math.max(0.05, mean / 6)) n++;
    return n;
  };
  return [goals(a, b), goals(b, a)];
}

export function table(c: Competition) {
  const rows = new Map(c.teams.map((t) => [t, { club: t, p: 0, pts: 0, gf: 0, ga: 0 }]));
  for (const f of c.rounds.flat()) {
    if (f.hs === null || f.as === null) continue;
    const h = rows.get(f.home)!, a = rows.get(f.away)!;
    h.p++; a.p++; h.gf += f.hs; h.ga += f.as; a.gf += f.as; a.ga += f.hs;
    if (f.hs > f.as) h.pts += 3; else if (f.hs < f.as) a.pts += 3; else { h.pts++; a.pts++; }
  }
  return [...rows.values()].sort((x, y) => y.pts - x.pts || y.gf - y.ga - (x.gf - x.ga) || y.gf - x.gf);
}

/** Records the user's result, simulates the rest of the round and advances. */
export function recordResult(userGoals: number, oppGoals: number) {
  update((s) => {
    if (!s.competition) return {};
    const c: Competition = structuredClone(s.competition);
    const mine = userFixture(c);
    if (!mine) return {};
    for (const f of c.rounds[c.round]) {
      if (f === mine) { [f.hs, f.as] = f.home === c.club ? [userGoals, oppGoals] : [oppGoals, userGoals]; }
      else [f.hs, f.as] = simulate(f.home, f.away);
      // knockout ties are settled by a sudden-death shoot-out goal
      if (c.kind === "cup" && f.hs === f.as) Math.random() < 0.5 ? f.hs!++ : f.as!++;
    }
    let bonus = 0;
    if (c.kind === "cup") {
      const winners = c.rounds[c.round].map((f) => (f.hs! > f.as! ? f.home : f.away));
      if (winners.length === 1) { c.done = true; c.champion = winners[0]; }
      else {
        c.rounds.push(Array.from({ length: winners.length / 2 }, (_, i) => ({ home: winners[i * 2], away: winners[i * 2 + 1], hs: null, as: null })));
        c.round++;
        if (!winners.includes(c.club)) { c.done = true; c.champion = null; }
      }
    } else if (c.round === c.rounds.length - 1) { c.done = true; c.champion = table(c)[0].club; }
    else c.round++;
    if (c.champion === c.club) bonus = 3000;
    return { competition: c, coins: s.coins + bonus };
  });
}
