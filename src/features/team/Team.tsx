import { useState } from "react";
import { CLUBS, clubById } from "../../data/clubs/clubs";
import { bestEleven, FORMATION_SLOTS, getPlayer, shortName } from "../../services/playerService";
import { chooseClub, update, useSave } from "../../services/saveService";
import { Button, Chips, Page, Panel, PlayerCard, Portrait, type Go } from "../common";

export default function Team({ go }: { go: Go }) {
  const save = useSave();
  const [slot, setSlot] = useState<number | null>(null);
  const eleven = save.lineup.map((id) => getPlayer(id)!);
  const rating = Math.round(eleven.reduce((a, p) => a + p.overall, 0) / 11);
  const options = slot === null ? [] : save.owned.map((id) => getPlayer(id)!)
    .filter((p) => (FORMATION_SLOTS[slot].pos === "GK") === (p.position === "GK"))
    .sort((a, b) => Number(b.position === FORMATION_SLOTS[slot].pos) - Number(a.position === FORMATION_SLOTS[slot].pos) || b.overall - a.overall);

  const place = (id: string) => {
    const lineup = [...save.lineup];
    const at = lineup.indexOf(id);
    if (at >= 0) lineup[at] = lineup[slot!];
    lineup[slot!] = id;
    update({ lineup });
    setSlot(null);
  };

  return (
    <Page title="My Team" go={go}>
      <Chips<string> value={save.club} onChange={(c) => { chooseClub(c); setSlot(null); }} options={CLUBS.map((c) => [c.id, c.name])} />
      <p className="mb-3 text-[11px] text-white/50">Choosing a club sets your kits and starting XI. Recruited players from other clubs wear your team kit in matches.</p>
      <div className="relative mb-3 aspect-[3/4] overflow-hidden rounded-3xl border border-white/15 bg-[repeating-linear-gradient(0deg,#14532d_0_10%,#166534_10%_20%)]">
        <div className="absolute inset-3 rounded border border-white/40" />
        <div className="absolute inset-x-3 top-1/2 border-t border-white/40" />
        <div className="absolute left-1/2 top-1/2 h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/40" />
        {eleven.map((p, i) => {
          const s = FORMATION_SLOTS[i];
          return (
            <button key={i} onClick={() => setSlot(i)} className="absolute w-[21%] -translate-x-1/2 -translate-y-1/2 text-center" style={{ left: `${50 + s.z * 38}%`, top: `${((0.34 - s.x) / 1.29) * 80 + 4}%`, marginTop: "8%" }}>
              <div className={`mx-auto h-14 w-14 overflow-hidden rounded-full border-2 ${slot === i ? "border-lime-300" : "border-white/70"}`} style={{ background: clubById(save.club).kits.home.primary + "55" }}>
                <Portrait player={p} className="h-full w-full" />
              </div>
              <div className="mx-auto -mt-1 w-full truncate rounded bg-black/70 px-1 text-[10px] font-bold">{shortName(p)}</div>
              <div className="text-[9px] font-black text-lime-300">{s.label} {p.overall}</div>
            </button>
          );
        })}
      </div>
      <div className="mb-4 flex items-center gap-3">
        <div className="flex-1 text-sm font-black">Team rating {rating}</div>
        <Button kind="ghost" onClick={() => update({ lineup: bestEleven(save.owned) })}>Best XI</Button>
        <Button onClick={() => go({ name: "match-centre" })}>Play</Button>
      </div>
      {slot !== null && (
        <Panel>
          <div className="mb-2 flex items-center justify-between">
            <div className="text-sm font-black uppercase">Choose {FORMATION_SLOTS[slot].label}</div>
            <div className="flex gap-2">
              <Button kind="ghost" onClick={() => go({ name: "profile", id: save.lineup[slot], from: { name: "team" } })}>3D view</Button>
              <Button kind="ghost" onClick={() => setSlot(null)}>Close</Button>
            </div>
          </div>
          <div className="grid max-h-96 grid-cols-3 gap-2 overflow-y-auto">
            {options.map((p) => <PlayerCard key={p.id} small player={p} onClick={() => place(p.id)} badge={save.lineup.includes(p.id) && <span className="rounded bg-lime-300 px-1 text-[9px] font-black text-black">XI</span>} />)}
          </div>
        </Panel>
      )}
    </Page>
  );
}
