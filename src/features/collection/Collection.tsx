import { useState } from "react";
import { CLUBS, LEAGUES } from "../../data/clubs/clubs";
import { allPlayers } from "../../services/playerService";
import { useSave } from "../../services/saveService";
import { Button, Chips, Page, PlayerCard, type Go } from "../common";

const PAGE = 24;

export default function Collection({ go }: { go: Go }) {
  const save = useSave();
  const [scope, setScope] = useState<"owned" | "all">("owned");
  const [league, setLeague] = useState("any");
  const [club, setClub] = useState("any");
  const [pos, setPos] = useState("any");
  const [q, setQ] = useState("");
  const [count, setCount] = useState(PAGE);
  const owned = new Set(save.owned);
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const list = allPlayers()
    .filter((p) => (scope === "all" || owned.has(p.id)) && (league === "any" || p.leagueId === league) && (club === "any" || p.clubId === club) && (pos === "any" || p.position === pos) && (!q || norm(p.name).includes(norm(q))))
    .sort((a, b) => b.overall - a.overall);
  const reset = () => setCount(PAGE);
  return (
    <Page title="Collection" go={go}>
      <input value={q} onChange={(e) => { setQ(e.target.value); reset(); }} placeholder="Search players" className="mb-2 w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-base outline-none placeholder:text-white/40" />
      <Chips<"owned" | "all"> value={scope} onChange={(v) => { setScope(v); reset(); }} options={[["owned", `Owned (${owned.size})`], ["all", "Full database"]]} />
      <Chips value={league} onChange={(v) => { setLeague(v); setClub("any"); reset(); }} options={[["any", "All leagues"], ...LEAGUES.map((l) => [l.id, l.name] as [string, string])]} />
      <Chips value={club} onChange={(v) => { setClub(v); reset(); }} options={[["any", "All clubs"], ...CLUBS.filter((c) => league === "any" || c.leagueId === league).map((c) => [c.id, c.name] as [string, string])]} />
      <Chips value={pos} onChange={(v) => { setPos(v); reset(); }} options={[["any", "All positions"], ["GK", "GK"], ["DF", "DF"], ["MF", "MF"], ["FW", "FW"]]} />
      <div className="my-2 text-[11px] text-white/50">{list.length} players</div>
      <div className="grid grid-cols-2 gap-3">
        {list.slice(0, count).map((p) => (
          <PlayerCard key={p.id} player={p} onClick={() => go({ name: "profile", id: p.id, from: { name: "collection" } })} badge={scope === "all" && owned.has(p.id) && <span className="rounded bg-lime-300 px-1.5 text-[9px] font-black text-black">OWNED</span>} />
        ))}
      </div>
      {count < list.length && <Button kind="ghost" className="mt-3 w-full" onClick={() => setCount(count + PAGE)}>Show more</Button>}
    </Page>
  );
}
