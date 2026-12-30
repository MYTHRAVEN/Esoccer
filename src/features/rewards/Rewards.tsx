import { update, useSave } from "../../services/saveService";
import { Button, Page, Panel, type Go } from "../common";

export default function Rewards({ go }: { go: Go }) {
  const save = useSave();
  const today = new Date().toDateString();
  const goals = [
    { id: "play1", name: "Play your first match", have: save.record.played, need: 1, coins: 500 },
    { id: "win1", name: "Win a match", have: save.record.won, need: 1, coins: 800 },
    { id: "goals5", name: "Score 5 goals", have: save.record.goals, need: 5, coins: 1000 },
    { id: "win5", name: "Win 5 matches", have: save.record.won, need: 5, coins: 2500 },
    { id: "squad35", name: "Own 35 players", have: save.owned.length, need: 35, coins: 1200 },
  ];
  return (
    <Page title="Rewards" go={go}>
      <Panel className="flex items-center justify-between">
        <div>
          <div className="font-black uppercase italic">Daily bonus</div>
          <div className="text-xs text-white/55">🪙 400 + ⚡ 6 TP</div>
        </div>
        <Button disabled={save.daily === today} onClick={() => update((s) => ({ daily: today, coins: s.coins + 400, points: s.points + 6 }))}>{save.daily === today ? "Claimed" : "Claim"}</Button>
      </Panel>
      {goals.map((g) => {
        const done = g.have >= g.need, claimed = save.claimed.includes(g.id);
        return (
          <Panel key={g.id} className="flex items-center justify-between gap-3">
            <div className="flex-1">
              <div className="text-sm font-bold">{g.name}</div>
              <div className="mt-1 h-1.5 rounded bg-white/10"><div className="h-full rounded bg-lime-300" style={{ width: `${Math.min(100, (g.have / g.need) * 100)}%` }} /></div>
              <div className="mt-1 text-[11px] text-white/50">{Math.min(g.have, g.need)}/{g.need} · 🪙 {g.coins}</div>
            </div>
            <Button disabled={!done || claimed} onClick={() => update((s) => ({ claimed: [...s.claimed, g.id], coins: s.coins + g.coins }))}>{claimed ? "✓" : "Claim"}</Button>
          </Panel>
        );
      })}
    </Page>
  );
}
