import { useEffect, useRef, useState } from "react";
import { clubById, leagueById } from "../../data/clubs/clubs";
import { STADIUMS } from "../../data/stadiums/stadiums";
import type { createStudio, StudioAnim, StudioState, StudioView } from "../../game/studio/studioScene";
import { createStudio as makeStudio } from "../../game/studio/studioScene";
import { getPlayer } from "../../services/playerService";
import { holdPortraits } from "../../services/portraitService";
import { clubRoster } from "../../services/rosterService";
import { useSave } from "../../services/saveService";
import type { KitSlot, TimeOfDay } from "../../types";
import { Button, Chips, Label, Page, Panel, type Go, type Route } from "../common";

type Studio = Awaited<ReturnType<typeof createStudio>>;

export default function Profile({ id, from, go }: { id: string; from: Route; go: Go }) {
  const save = useSave();
  const player = getPlayer(id)!;
  const club = clubById(player.clubId);
  const rosterInfo = clubRoster(player.clubId);
  const [ui, setUi] = useState<Omit<StudioState, "player">>({ kit: "home", tod: save.tod, stadium: save.stadium, view: "full", anim: "idle", yaw: 0, zoom: 1, auto: false });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [stats, setStats] = useState<ReturnType<Studio["stats"]> | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const studio = useRef<Studio | null>(null);
  const latest = useRef<StudioState>({ ...ui, player });
  latest.current = { ...ui, player };
  const drag = useRef<number | null>(null);

  useEffect(() => {
    let dead = false;
    holdPortraits(true);
    makeStudio(canvasRef.current!, save.graphics, latest.current)
      .then((s) => {
        if (dead) return s.dispose();
        studio.current = s;
        s.set(latest.current);
        setReady(true);
        document.title = "ready";
        (window as unknown as Record<string, unknown>).studio = s;
      })
      .catch((e) => setError(String(e?.message ?? e)));
    const t = setInterval(() => studio.current && setStats(studio.current.stats()), 1000);
    return () => {
      dead = true;
      clearInterval(t);
      studio.current?.dispose();
      studio.current = null;
      holdPortraits(false);
    };
  }, []);
  useEffect(() => { studio.current?.set({ ...ui, player }); }, [ui, player.id, player.shirtNumber]);

  const patch = (p: Partial<typeof ui>) => setUi((u) => ({ ...u, ...p }));
  return (
    <Page title={player.name} go={go} back={from}>
      <div className="relative -mx-4 -mt-4 h-[58dvh] min-h-80 bg-slate-900">
        <canvas
          ref={canvasRef}
          className="h-full w-full touch-none"
          onPointerDown={(e) => { drag.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => {
            if (drag.current === null) return;
            const dx = e.clientX - drag.current;
            drag.current = e.clientX;
            setUi((u) => ({ ...u, auto: false, yaw: u.yaw + dx * 0.012 }));
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        />
        {!ready && <div className="absolute inset-0 flex items-center justify-center text-sm font-bold text-white/70">{error ? `3D could not start: ${error}` : "Building 3D model…"}</div>}
        <div className="pointer-events-none absolute left-3 top-3">
          <div className="text-4xl font-black italic drop-shadow">{player.overall}</div>
          <div className="text-xs font-black text-lime-300">{player.position} · #{player.shirtNumber ?? "–"}</div>
        </div>
        <div className="absolute right-3 top-3 flex flex-col gap-2">
          {(["full", "face", "boots"] as StudioView[]).map((v) => (
            <button key={v} onClick={() => patch({ view: v })} className={`h-11 w-16 rounded-xl text-[11px] font-black uppercase ${ui.view === v ? "bg-lime-300 text-black" : "bg-black/55"}`}>{v}</button>
          ))}
          <button onClick={() => patch({ auto: !ui.auto })} className={`h-11 w-16 rounded-xl text-[11px] font-black ${ui.auto ? "bg-lime-300 text-black" : "bg-black/55"}`}>360°</button>
          <button onClick={() => patch({ zoom: Math.min(1.8, ui.zoom * 1.25) })} className="h-11 w-16 rounded-xl bg-black/55 text-lg font-black">＋</button>
          <button onClick={() => patch({ zoom: Math.max(0.7, ui.zoom / 1.25) })} className="h-11 w-16 rounded-xl bg-black/55 text-lg font-black">－</button>
        </div>
        <div className="absolute inset-x-0 bottom-2 flex justify-center gap-2">
          {([["Front", 0], ["Left", 1.5708], ["Back", 3.14159], ["Right", -1.5708]] as const).map(([l, y]) => (
            <button key={l} onClick={() => patch({ yaw: y, auto: false })} className="rounded-full bg-black/55 px-3 py-1.5 text-[11px] font-bold">{l}</button>
          ))}
        </div>
      </div>

      <div className="mt-3">
        <Label>Animation</Label>
        <Chips<StudioAnim> value={ui.anim} onChange={(anim) => patch({ anim })} options={[["idle", "Idle"], ["run", "Sprint"], ["dribble", "Dribble"], ["kick", "Shoot"], ["header", "Header"], ["dive", "Dive"], ["celebrate", "Celebrate"]]} />
        <Label>Lighting</Label>
        <Chips<TimeOfDay> value={ui.tod} onChange={(tod) => patch({ tod })} options={[["day", "Day"], ["evening", "Evening"], ["night", "Night"]]} />
        <Label>Stadium</Label>
        <Chips<string> value={ui.stadium} onChange={(stadium) => patch({ stadium })} options={STADIUMS.map((s) => [s.id, s.name])} />
        {player.position !== "GK" && <><Label>Kit (original designs)</Label><Chips<KitSlot> value={ui.kit} onChange={(kit) => patch({ kit })} options={[["home", "Home"], ["away", "Away"], ["third", "Third"]]} /></>}
      </div>

      <Panel className="mt-4">
        <div className="text-sm font-black">{club.name} <span className="font-normal text-white/50">· {leagueById(player.leagueId).name} · {player.nationality}</span></div>
        <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2">
          {Object.entries(player.attributes).map(([k, v]) => (
            <div key={k}>
              <div className="flex justify-between text-[11px] font-bold uppercase text-white/60"><span>{k}</span><span className="text-white">{v}</span></div>
              <div className="h-1.5 rounded bg-white/10"><div className="h-full rounded bg-lime-300" style={{ width: `${v}%` }} /></div>
            </div>
          ))}
        </div>
        <Button className="mt-4 w-full" kind="ghost" onClick={() => go({ name: "training" })}>Train player</Button>
        <p className="mt-3 text-[11px] leading-relaxed text-white/45">
          {player.rosterVerified && rosterInfo ? `Club & number from Wikipedia squad table, revision ${rosterInfo.revisionDate.slice(0, 10)}.` : "Current club UNVERIFIED — last known squad shown."}{" "}
          Ratings are PES Ultimate estimates. Face and hair are original placeholders, not a likeness of this person.
        </p>
      </Panel>
      {stats && (
        <Panel>
          <Label>Live graphics meter (this device)</Label>
          <div className="text-xs text-white/70">{stats.fps || "…"} fps · {Math.round(stats.playerTris / 1000)}k player triangles · {Math.round(stats.tris / 1000)}k on screen · {stats.calls} draw calls · {stats.textures} textures</div>
        </Panel>
      )}
    </Page>
  );
}
