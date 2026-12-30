import { useEffect, useRef, useState, type ReactNode } from "react";
import { clubById } from "../data/clubs/clubs";
import { cachedPortrait, requestPortrait } from "../services/portraitService";
import { useSave } from "../services/saveService";
import type { Player } from "../types";
import { cn } from "../utils/cn";

export type Route =
  | { name: "home" | "match-centre" | "team" | "collection" | "recruit" | "training" | "competitions" | "stadium" | "rewards" | "settings" }
  | { name: "profile"; id: string; from: Route };
export type Go = (r: Route) => void;

export function Portrait({ player, className }: { player: Player; className?: string }) {
  const [url, setUrl] = useState(() => cachedPortrait(player));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setUrl(cachedPortrait(player));
    let cancel = () => {};
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) cancel = requestPortrait(player, setUrl);
      else cancel();
    }, { rootMargin: "120px" });
    io.observe(ref.current!);
    return () => { io.disconnect(); cancel(); };
  }, [player.id, player.clubId, player.shirtNumber]);
  return (
    <div ref={ref} className={cn("relative overflow-hidden", className)}>
      {url ? <img src={url} alt={player.name} className="h-full w-full object-cover object-top" />
        : <div className="flex h-full w-full animate-pulse items-center justify-center text-2xl font-black text-white/30">{player.shirtNumber ?? "–"}</div>}
    </div>
  );
}

export const tier = (ovr: number) => (ovr >= 88 ? "from-fuchsia-500 via-violet-700 to-indigo-950" : ovr >= 83 ? "from-amber-300 via-amber-600 to-stone-950" : ovr >= 76 ? "from-sky-400 via-blue-800 to-slate-950" : "from-slate-400 via-slate-600 to-slate-950");

export function PlayerCard({ player, onClick, small, badge }: { player: Player; onClick?: () => void; small?: boolean; badge?: ReactNode }) {
  const club = clubById(player.clubId);
  return (
    <button onClick={onClick} className={cn("relative w-full overflow-hidden rounded-2xl bg-gradient-to-b p-[2px] text-left shadow-lg shadow-black/40 active:scale-[0.97] transition-transform", tier(player.overall))}>
      <div className="rounded-[14px] bg-gradient-to-b from-white/15 to-black/60">
        <Portrait player={player} className="aspect-[10/11] w-full" />
        <div className="absolute left-2 top-1.5 leading-none drop-shadow-[0_2px_2px_rgba(0,0,0,.9)]">
          <div className={cn("font-black italic", small ? "text-lg" : "text-2xl")}>{player.overall}</div>
          <div className="text-[10px] font-bold text-lime-300">{player.position}</div>
        </div>
        <div className="border-t border-white/15 bg-black/55 px-1.5 py-1 text-center">
          <div className={cn("truncate font-extrabold uppercase", small ? "text-[10px]" : "text-[12px]")}>{player.name}</div>
          {!small && <div className="truncate text-[10px] text-white/60">{club.name} · {player.nationality}{!player.rosterVerified && " · unverified"}</div>}
        </div>
      </div>
      {badge && <div className="absolute right-1.5 top-1.5">{badge}</div>}
    </button>
  );
}

export function Page({ title, go, back, children, right }: { title: string; go: Go; back?: Route; children: ReactNode; right?: ReactNode }) {
  const save = useSave();
  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-lg flex-col pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-white/10 bg-[#050a18]/90 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur">
        <button aria-label="Back" onClick={() => go(back ?? { name: "home" })} className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-xl active:bg-white/20">‹</button>
        <h1 className="flex-1 truncate text-lg font-black uppercase italic tracking-wide">{title}</h1>
        {right ?? <div className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold">🪙 {save.coins.toLocaleString()}</div>}
      </header>
      <main className="flex-1 px-4 pt-4">{children}</main>
    </div>
  );
}

export function Button({ children, onClick, kind = "primary", disabled, className }: { children: ReactNode; onClick?: () => void; kind?: "primary" | "ghost" | "danger"; disabled?: boolean; className?: string }) {
  return (
    <button disabled={disabled} onClick={onClick} className={cn(
      "min-h-11 rounded-xl px-4 py-2 text-sm font-extrabold uppercase tracking-wide transition active:scale-[0.97] disabled:opacity-40",
      kind === "primary" && "bg-lime-300 text-slate-950", kind === "ghost" && "bg-white/10 text-white", kind === "danger" && "bg-rose-600 text-white", className)}>
      {children}
    </button>
  );
}

export function Chips<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="no-scrollbar flex gap-2 overflow-x-auto py-1">
      {options.map(([v, label]) => (
        <button key={v} onClick={() => onChange(v)} className={cn("shrink-0 rounded-full border px-3.5 py-2 text-xs font-bold", v === value ? "border-lime-300 bg-lime-300 text-slate-950" : "border-white/15 bg-white/5 text-white/80")}>{label}</button>
      ))}
    </div>
  );
}

export const Panel = ({ children, className }: { children: ReactNode; className?: string }) => (
  <section className={cn("mb-4 rounded-2xl border border-white/10 bg-white/[0.05] p-4", className)}>{children}</section>
);
export const Label = ({ children }: { children: ReactNode }) => <div className="mb-1 mt-3 text-[11px] font-bold uppercase tracking-widest text-white/50 first:mt-0">{children}</div>;
