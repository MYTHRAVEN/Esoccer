import { STADIUMS } from "../../data/stadiums/stadiums";
import { update, useSave } from "../../services/saveService";
import type { TimeOfDay } from "../../types";
import { Button, Chips, Label, Page, Panel, type Go } from "../common";

export default function StadiumScreen({ go }: { go: Go }) {
  const save = useSave();
  return (
    <Page title="Stadium" go={go}>
      {STADIUMS.map((s) => (
        <button key={s.id} onClick={() => update({ stadium: s.id })} className={`mb-3 block w-full overflow-hidden rounded-2xl border text-left ${save.stadium === s.id ? "border-lime-300" : "border-white/10"}`}>
          <div className="h-16" style={{ background: `repeating-linear-gradient(0deg, ${save.seatColor ?? s.seat} 0 6px, ${s.seatAlt} 6px 8px)` }} />
          <div className="p-3">
            <div className="font-black uppercase italic">{s.name} {save.stadium === s.id && <span className="text-lime-300">✓</span>}</div>
            <div className="text-xs text-white/55">{s.blurb} · {s.capacity} seats</div>
          </div>
        </button>
      ))}
      <Panel>
        <Label>Kick-off lighting</Label>
        <Chips<TimeOfDay> value={save.tod} onChange={(tod) => update({ tod })} options={[["day", "Day"], ["evening", "Evening"], ["night", "Night"]]} />
        <Label>Seat colour</Label>
        <div className="flex flex-wrap gap-2">
          {[null, "#1746a2", "#a3162b", "#12704a", "#6d28d9", "#c2410c", "#1f2937"].map((c) => (
            <button key={c ?? "d"} aria-label={c ?? "Default"} onClick={() => update({ seatColor: c })} className={`h-11 w-11 rounded-full border-2 text-[9px] ${save.seatColor === c ? "border-lime-300" : "border-white/20"}`} style={{ background: c ?? "transparent" }}>{c ? "" : "Venue"}</button>
          ))}
        </div>
        <Button className="mt-4 w-full" onClick={() => go({ name: "profile", id: save.lineup[9], from: { name: "stadium" } })}>Preview in 3D</Button>
      </Panel>
    </Page>
  );
}
