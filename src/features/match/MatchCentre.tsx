import { useState } from "react";
import { CLUBS, clubById, leagueById } from "../../data/clubs/clubs";
import { STADIUMS } from "../../data/stadiums/stadiums";
import { bestEleven, clubPlayers, getPlayer } from "../../services/playerService";
import { update, useSave } from "../../services/saveService";
import type { TimeOfDay } from "../../types";
import { drawBadge } from "../../game/player/kit";
import { Button, Chips, Label, Page, Panel, type Go } from "../common";

function Badge({ clubId }: { clubId: string }) {
  const c = clubById(clubId);
  return <canvas width={72} height={80} className="mx-auto h-16 w-14" ref={(el) => { const g = el?.getContext("2d"); if (g) { g.clearRect(0, 0, 72, 80); drawBadge(g, 36, 34, 56, c.short, c.kits.home.primary, c.kits.home.secondary); } }} />;
}

export default function MatchCentre({ go, play }: { go: Go; play: (opponent: string) => void }) {
  const save = useSave();
  const [opp, setOpp] = useState(save.club === "bar" ? "rma" : "bar");
  const rating = (ids: string[]) => Math.round(ids.reduce((a, i) => a + getPlayer(i)!.overall, 0) / ids.length);
  return (
    <Page title="Match Centre" go={go}>
      <Panel className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
        <div><Badge clubId={save.club} /><div className="text-sm font-black">{clubById(save.club).name}</div><div className="text-xs text-lime-300">{rating(save.lineup)}</div></div>
        <div className="text-2xl font-black italic text-white/40">VS</div>
        <div><Badge clubId={opp} /><div className="text-sm font-black">{clubById(opp).name}</div><div className="text-xs text-lime-300">{rating(bestEleven(clubPlayers(opp).map((p) => p.id)))}</div></div>
      </Panel>
      <Label>Opponent</Label>
      <Chips<string> value={opp} onChange={setOpp} options={CLUBS.filter((c) => c.id !== save.club).map((c) => [c.id, `${c.name}`])} />
      <div className="text-[11px] text-white/45">{leagueById(clubById(opp).leagueId).name}</div>
      <Label>Stadium</Label>
      <Chips<string> value={save.stadium} onChange={(stadium) => update({ stadium })} options={STADIUMS.map((s) => [s.id, s.name])} />
      <Label>Time</Label>
      <Chips<TimeOfDay> value={save.tod} onChange={(tod) => update({ tod })} options={[["day", "Day"], ["evening", "Evening"], ["night", "Night"]]} />
      <Label>Half length</Label>
      <Chips<number> value={save.halfSeconds} onChange={(halfSeconds) => update({ halfSeconds })} options={[[60, "1 min"], [120, "2 min"], [240, "4 min"], [360, "6 min"]]} />
      <Label>Difficulty</Label>
      <Chips<0 | 1 | 2> value={save.difficulty} onChange={(difficulty) => update({ difficulty })} options={[[0, "Amateur"], [1, "Professional"], [2, "World class"]]} />
      <Button className="mt-5 w-full py-4 text-base" onClick={() => play(opp)}>Kick off ›</Button>
      <p className="mt-2 text-center text-[11px] text-white/45">Matches are played in landscape.</p>
    </Page>
  );
}
