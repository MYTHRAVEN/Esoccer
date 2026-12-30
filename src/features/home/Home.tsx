import { clubById } from "../../data/clubs/clubs";
import { getPlayer } from "../../services/playerService";
import { useSave } from "../../services/saveService";
import { Portrait, type Go, type Route } from "../common";

const TILES: [Route["name"], string, string, string][] = [
  ["team", "My Team", "Line-up & kits", "👕"],
  ["collection", "Collection", "Player cards", "🃏"],
  ["recruit", "Recruit", "Player spins", "🎰"],
  ["training", "Training", "Boost players", "🏋️"],
  ["competitions", "Competitions", "Cup & league", "🏆"],
  ["stadium", "Stadium", "Venue & lights", "🏟️"],
  ["rewards", "Rewards", "Daily & goals", "🎁"],
  ["settings", "Settings", "Graphics & data", "⚙️"],
];

export default function Home({ go }: { go: Go }) {
  const save = useSave();
  const club = clubById(save.club);
  const eleven = save.lineup.map((id) => getPlayer(id)!);
  const star = [...eleven].sort((a, b) => b.overall - a.overall)[0];
  const rating = Math.round(eleven.reduce((a, p) => a + p.overall, 0) / 11);
  return (
    <div className="mx-auto min-h-[100dvh] w-full max-w-lg px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
      <header className="mb-4 flex items-center justify-between">
        <div>
          <div className="text-[11px] font-black tracking-[0.35em] text-lime-300">PES ULTIMATE</div>
          <div className="-mt-1 text-2xl font-black italic">FOOTBALL</div>
        </div>
        <div className="text-right text-xs font-bold">
          <div>🪙 {save.coins.toLocaleString()}</div>
          <div className="text-white/60">⚡ {save.points} TP</div>
        </div>
      </header>

      <button onClick={() => go({ name: "match-centre" })} className="relative mb-4 block w-full overflow-hidden rounded-3xl border border-white/10 text-left active:scale-[0.99]">
        <div className="absolute inset-0" style={{ background: `linear-gradient(120deg, ${club.kits.home.secondary}55, #0a1a44 45%, #02040c)` }} />
        <div className="absolute inset-0 bg-[repeating-linear-gradient(105deg,transparent_0_38px,rgba(255,255,255,.035)_38px_76px)]" />
        <Portrait player={star} className="absolute -bottom-2 right-0 h-[108%] w-[58%] [mask-image:linear-gradient(to_right,transparent,black_35%)]" />
        <div className="relative p-5">
          <div className="text-[11px] font-bold uppercase tracking-widest text-white/60">Match centre</div>
          <div className="mt-6 text-4xl font-black uppercase italic leading-none">Play<br />Match</div>
          <div className="mt-3 inline-block rounded-full bg-lime-300 px-4 py-1.5 text-xs font-black uppercase text-slate-950">Kick off ›</div>
          <div className="mt-4 text-xs font-bold text-white/80">{club.name} · Team rating {rating}</div>
          <div className="text-[11px] text-white/50">P{save.record.played} W{save.record.won} D{save.record.drawn} L{save.record.lost}</div>
        </div>
      </button>

      <div className="grid grid-cols-2 gap-3">
        {TILES.map(([name, title, sub, icon]) => (
          <button key={name} onClick={() => go({ name } as Route)} className="rounded-2xl border border-white/10 bg-gradient-to-br from-white/10 to-white/[0.02] p-4 text-left active:scale-[0.97]">
            <div className="text-2xl">{icon}</div>
            <div className="mt-2 text-sm font-black uppercase italic">{title}</div>
            <div className="text-[11px] text-white/55">{sub}</div>
          </button>
        ))}
      </div>
      <button onClick={() => go({ name: "profile", id: star.id, from: { name: "home" } })} className="mt-3 w-full rounded-2xl border border-lime-300/40 bg-lime-300/10 p-4 text-left">
        <div className="text-sm font-black uppercase italic text-lime-200">3D Player Studio ›</div>
        <div className="text-[11px] text-white/60">Inspect {star.name}: face, kit, boots, animations and lighting</div>
      </button>
    </div>
  );
}
