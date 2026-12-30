import { getPlayer } from "../../services/playerService";
import { update, useSave } from "../../services/saveService";
import { Button, Page, Portrait, type Go } from "../common";

export default function Training({ go }: { go: Go }) {
  const save = useSave();
  const list = [...save.lineup, ...save.owned.filter((id) => !save.lineup.includes(id))];
  return (
    <Page title="Training" go={go} right={<div className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold">⚡ {save.points} TP</div>}>
      <p className="mb-3 text-xs text-white/55">Each level gives +1 overall and attributes (max 5). Boosts apply to cards and in matches.</p>
      {list.map((id) => {
        const p = getPlayer(id)!;
        const level = save.training[id] ?? 0;
        const cost = 3 + level * 2;
        return (
          <div key={id} className="mb-2 flex items-center gap-3 rounded-2xl bg-white/5 p-2">
            <button onClick={() => go({ name: "profile", id, from: { name: "training" } })}><Portrait player={p} className="h-14 w-14 rounded-xl bg-white/10" /></button>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-black">{p.name}</div>
              <div className="text-[11px] text-white/55">{p.position} · OVR {p.overall} · Level {level}/5</div>
              <div className="mt-1 flex gap-1">{[0, 1, 2, 3, 4].map((i) => <span key={i} className={`h-1.5 flex-1 rounded ${i < level ? "bg-lime-300" : "bg-white/15"}`} />)}</div>
            </div>
            <Button disabled={level >= 5 || save.points < cost} onClick={() => update((s) => ({ points: s.points - cost, training: { ...s.training, [id]: level + 1 } }))}>{level >= 5 ? "Max" : `${cost} TP`}</Button>
          </div>
        );
      })}
    </Page>
  );
}
