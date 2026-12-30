import { useState } from "react";
import { allPlayers, getPlayer } from "../../services/playerService";
import { update, useSave } from "../../services/saveService";
import type { Player } from "../../types";
import { Button, Page, Panel, PlayerCard, type Go } from "../common";

const BOXES = [
  { id: "std", name: "Scout Spin", cost: 500, odds: [2, 18, 80] },
  { id: "elite", name: "Elite Spin", cost: 1500, odds: [10, 45, 45] },
];

export default function Recruit({ go }: { go: Go }) {
  const save = useSave();
  const [result, setResult] = useState<{ player: Player; dup: boolean } | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [reel, setReel] = useState("");

  const spin = (box: (typeof BOXES)[number]) => {
    if (save.coins < box.cost || spinning) return;
    const all = allPlayers();
    const roll = Math.random() * 100;
    const pool = all.filter((p) => (roll < box.odds[0] ? p.overall >= 87 : roll < box.odds[0] + box.odds[1] ? p.overall >= 82 && p.overall < 87 : p.overall < 82));
    const player = pool[Math.floor(Math.random() * pool.length)];
    const dup = save.owned.includes(player.id);
    update((s) => ({ coins: s.coins - box.cost, owned: dup ? s.owned : [...s.owned, player.id], points: s.points + (dup ? 8 : 0) }));
    setResult(null);
    setSpinning(true);
    let n = 0;
    const tick = () => {
      setReel(all[Math.floor(Math.random() * all.length)].name);
      if (++n < 18) setTimeout(tick, 60 + n * 7);
      else { setSpinning(false); setResult({ player, dup }); }
    };
    tick();
  };

  return (
    <Page title="Recruitment" go={go}>
      <Panel className="flex min-h-80 flex-col items-center justify-center text-center">
        {spinning ? <div className="animate-pulse text-2xl font-black uppercase italic text-lime-300">{reel}</div>
          : result ? (
            <div className="w-52">
              <PlayerCard player={getPlayer(result.player.id)!} onClick={() => go({ name: "profile", id: result.player.id, from: { name: "recruit" } })} />
              <div className="mt-2 text-sm font-bold">{result.dup ? "Already owned · +8 training points" : "New signing! Tap for 3D view"}</div>
            </div>
          ) : <div className="text-sm text-white/60">Spend match coins to scout players from the database.<br />Coins are earned by playing. No real money is used.</div>}
      </Panel>
      {BOXES.map((b) => (
        <Panel key={b.id}>
          <div className="flex items-center justify-between">
            <div>
              <div className="font-black uppercase italic">{b.name}</div>
              <div className="text-[11px] text-white/55">Odds: 87+ {b.odds[0]}% · 82–86 {b.odds[1]}% · under 82 {b.odds[2]}%</div>
            </div>
            <Button disabled={save.coins < b.cost || spinning} onClick={() => spin(b)}>🪙 {b.cost}</Button>
          </div>
        </Panel>
      ))}
    </Page>
  );
}
