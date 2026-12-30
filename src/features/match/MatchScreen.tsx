import { useEffect, useRef, useState, type ReactNode } from "react";
import { clubById } from "../../data/clubs/clubs";
import { stadiumById } from "../../data/stadiums/stadiums";
import { createMatch, type Hud, type MatchHandle } from "../../game/match/matchView";
import { setMuted } from "../../services/audioService";
import { bestEleven, clubPlayers, getPlayer, shortName } from "../../services/playerService";
import { holdPortraits } from "../../services/portraitService";
import { getSave, update } from "../../services/saveService";
import { Button } from "../common";
import { recordResult, userFixture } from "../competitions/logic";
import TouchControls from "./TouchControls";

function usePortrait() {
  const get = () => window.innerHeight > window.innerWidth;
  const [portrait, set] = useState(get);
  useEffect(() => {
    const f = () => set(get());
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  return portrait;
}

export default function MatchScreen({ opponent, competition, exit }: { opponent: string; competition: boolean; exit: () => void }) {
  const [save] = useState(getSave);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const match = useRef<MatchHandle | null>(null);
  const [load, setLoad] = useState<{ p: number; label: string }>({ p: 0, label: "Preparing" });
  const [hud, setHud] = useState<Hud | null>(null);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState<"none" | "pause" | "subs">("none");
  const [subOut, setSubOut] = useState<number | null>(null);
  const [subsUsed, setSubsUsed] = useState(0);
  const [used, setUsed] = useState<string[]>(save.lineup);
  const [muted, setMute] = useState(false);
  const [forced, setForced] = useState(false);
  const rewarded = useRef(false);
  const portrait = usePortrait();
  const rotated = forced && portrait;
  const needRotate = portrait && !forced;
  const home = clubById(save.club), away = clubById(opponent);
  const awayIds = useRef(bestEleven(clubPlayers(opponent).map((p) => p.id).filter((id) => !save.lineup.includes(id))));

  useEffect(() => {
    let dead = false;
    holdPortraits(true);
    const stadium = stadiumById(save.stadium);
    createMatch(
      canvasRef.current!,
      { home: { clubId: save.club, ids: save.lineup }, away: { clubId: opponent, ids: awayIds.current }, stadium: save.seatColor ? { ...stadium, seat: save.seatColor } : stadium, tod: save.tod, halfSeconds: save.halfSeconds, difficulty: save.difficulty, sound: save.sound },
      save.graphics,
      (h) => !dead && setHud(h),
      (p, label) => !dead && setLoad({ p, label }),
    ).then((m) => {
      if (dead) return m.dispose();
      match.current = m;
      (window as unknown as Record<string, unknown>).match = m;
    }).catch((e) => { console.error(e); setError(String(e?.message ?? e)); });
    let lock: { release: () => Promise<void> } | null = null;
    (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<typeof lock> } }).wakeLock?.request("screen").then((l) => (lock = l)).catch(() => {});
    const hidden = () => document.hidden && setMenu("pause");
    document.addEventListener("visibilitychange", hidden);
    const canvas = canvasRef.current!;
    const lost = () => !dead && setError("the phone reclaimed graphics memory. Try a lower preset in Settings");
    canvas.addEventListener("webglcontextlost", lost);
    return () => {
      dead = true;
      document.removeEventListener("visibilitychange", hidden);
      canvas.removeEventListener("webglcontextlost", lost);
      lock?.release().catch(() => {});
      match.current?.dispose();
      match.current = null;
      holdPortraits(false);
    };
  }, []);

  useEffect(() => { match.current?.pause(menu !== "none" || needRotate); }, [menu, needRotate, hud === null]);

  // rewards are granted once, at the final whistle
  useEffect(() => {
    if (hud?.stage !== "fulltime" || rewarded.current) return;
    rewarded.current = true;
    const [us, them] = hud.score;
    update((s) => ({
      coins: s.coins + 300 + (us > them ? 600 : us === them ? 250 : 0) + us * 50,
      points: s.points + (us > them ? 8 : 4),
      record: { played: s.record.played + 1, won: s.record.won + +(us > them), drawn: s.record.drawn + +(us === them), lost: s.record.lost + +(us < them), goals: s.record.goals + us },
    }));
    const c = getSave().competition;
    const f = c && userFixture(c);
    if (competition && c && f && [f.home, f.away].includes(opponent)) recordResult(us, them);
  }, [hud?.stage]);

  const landscape = async () => {
    try {
      await document.documentElement.requestFullscreen?.();
      await (screen.orientation as unknown as { lock: (o: string) => Promise<void> }).lock("landscape");
    } catch { /* iOS Safari: the user rotates the phone instead */ }
  };
  const leave = () => {
    try { (screen.orientation as unknown as { unlock: () => void }).unlock(); } catch { /* unsupported */ }
    if (document.fullscreenElement) void document.exitFullscreen();
    exit();
  };

  const stage = hud?.stage;
  const clock = hud ? `${String(hud.minute).padStart(2, "0")}:${String(hud.second).padStart(2, "0")}` : "00:00";
  const possession = hud ? Math.round((hud.stats[0].possession / Math.max(1, hud.stats[0].possession + hud.stats[1].possession)) * 100) : 50;

  return (
    <div className="fixed inset-0 overflow-hidden bg-black">
      <div
        className="select-none"
        style={rotated ? { position: "absolute", width: "100dvh", height: "100dvw", left: "100dvw", top: 0, transform: "rotate(90deg)", transformOrigin: "0 0" } : { position: "absolute", inset: 0 }}
      >
        <canvas ref={canvasRef} className="h-full w-full touch-none" />

        {(load.p < 1 || !!error) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-[#0a1a44] to-black px-10 text-center">
            <div className="text-2xl font-black uppercase italic">{home.name} <span className="text-lime-300">vs</span> {away.name}</div>
            {error ? <><p className="mt-4 text-sm text-rose-300">3D match could not start: {error}</p><Button className="mt-4" onClick={leave}>Back</Button></> : <>
              <div className="mt-6 h-2 w-full max-w-sm overflow-hidden rounded bg-white/15"><div className="h-full bg-lime-300 transition-all" style={{ width: `${load.p * 100}%` }} /></div>
              <div className="mt-2 text-xs text-white/60">{load.label}</div>
            </>}
          </div>
        )}

        {hud && load.p >= 1 && (
          <>
            {stage !== "intro" && (
              <div className="absolute left-[max(0.5rem,env(safe-area-inset-left))] top-2 flex items-stretch overflow-hidden rounded-lg text-sm font-black shadow-lg">
                <div className="flex items-center gap-1.5 bg-[#08102b]/90 px-2.5 py-1.5"><i className="h-3.5 w-1.5 rounded" style={{ background: hud.kitColors[0] }} />{home.short}</div>
                <div className="bg-lime-300 px-2.5 py-1.5 text-slate-950">{hud.score[0]} - {hud.score[1]}</div>
                <div className="flex items-center gap-1.5 bg-[#08102b]/90 px-2.5 py-1.5">{away.short}<i className="h-3.5 w-1.5 rounded" style={{ background: hud.kitColors[1] }} /></div>
                <div className="bg-black/75 px-2.5 py-1.5 tabular-nums">{clock}</div>
              </div>
            )}
            {stage === "live" && (
              <>
                <div className="pointer-events-none absolute left-1/2 top-2 h-[4.4rem] w-28 -translate-x-1/2 rounded-md border border-white/30 bg-black/45">
                  <div className="absolute inset-y-0 left-1/2 border-l border-white/20" />
                  {hud.radar.map((r, i) => <i key={i} className="absolute rounded-full" style={{ left: `${50 - r.x * 47}%`, top: `${50 - r.z * 46}%`, width: r.me ? 7 : 5, height: r.me ? 7 : 5, transform: "translate(-50%,-50%)", background: r.me ? "#d9ff2f" : hud.kitColors[r.t], outline: "1px solid rgba(255,255,255,.75)" }} />)}
                  <i className="absolute h-1.5 w-1.5 rounded-full bg-white ring-1 ring-black" style={{ left: `${50 - hud.ball.x * 47}%`, top: `${50 - hud.ball.z * 46}%`, transform: "translate(-50%,-50%)" }} />
                </div>
                <div className="pointer-events-none absolute bottom-2 left-1/2 w-40 -translate-x-1/2 text-center">
                  <div className="truncate rounded bg-black/60 px-2 py-0.5 text-xs font-black">{hud.number} {hud.name}</div>
                  <div className="mx-auto mt-0.5 h-1 w-24 rounded bg-white/20"><div className="h-full rounded bg-lime-300" style={{ width: `${hud.stamina * 100}%` }} /></div>
                </div>
                {match.current && <TouchControls controls={match.current.controls} rotated={rotated} hasBall={hud.hasBall} />}
              </>
            )}
            <div className="absolute right-[max(0.5rem,env(safe-area-inset-right))] top-2 flex gap-2">
              <button onClick={() => match.current?.cycleCamera()} className="h-10 rounded-lg bg-black/60 px-3 text-[11px] font-black">📷 {hud.camera}</button>
              <button aria-label="Pause" onClick={() => setMenu("pause")} className="h-10 w-11 rounded-lg bg-black/60 text-sm font-black">❚❚</button>
            </div>
            {hud.banner && <div className="pointer-events-none absolute inset-x-0 top-[22%] text-center"><span className="inline-block -skew-x-12 bg-gradient-to-r from-lime-300 to-emerald-300 px-8 py-2 text-xl font-black uppercase italic text-slate-950 shadow-2xl">{hud.banner}</span></div>}
            {stage === "intro" && <Intro home={home.name} away={away.name} venue={stadiumById(save.stadium).name} lineups={[save.lineup, awayIds.current]} onSkip={() => match.current?.skip()} />}
            {(stage === "replay" || stage === "celebrate") && (
              <>
                {stage === "replay" && <div className="absolute left-3 top-14 animate-pulse rounded bg-rose-600 px-3 py-1 text-xs font-black">● REPLAY</div>}
                <button onClick={() => match.current?.skip()} className="absolute bottom-4 right-4 rounded-full bg-black/70 px-5 py-3 text-xs font-black">SKIP ››</button>
              </>
            )}
            {stage === "sub" && <div className="absolute inset-x-0 bottom-5 text-center"><span className="rounded-lg bg-black/75 px-4 py-2 text-sm font-black">SUBSTITUTION · {hud.sub}</span></div>}

            {(stage === "halftime" || stage === "fulltime") && menu === "none" && (
              <Overlay>
                <div className="text-center text-xs font-black tracking-[0.3em] text-lime-300">{stage === "halftime" ? "HALF-TIME" : "FULL-TIME"}</div>
                <div className="my-1 text-center text-2xl font-black italic">{home.short} {hud.score[0]} – {hud.score[1]} {away.short}</div>
                <div className="text-center text-[11px] text-white/60">{hud.scorers.map((s) => `${s.name} ${s.minute}'`).join(" · ")}</div>
                <div className="my-2 text-xs">
                  {([["Possession %", possession, 100 - possession], ["Shots", hud.stats[0].shots, hud.stats[1].shots], ["On target", hud.stats[0].onTarget, hud.stats[1].onTarget], ["Passes", hud.stats[0].passes, hud.stats[1].passes], ["Tackles won", hud.stats[0].tackles, hud.stats[1].tackles], ["Saves", hud.stats[0].saves, hud.stats[1].saves]] as const).map(([l, a, b]) => (
                    <div key={l} className="flex justify-between border-b border-white/10 py-0.5"><b>{a}</b><span className="text-white/60">{l}</span><b>{b}</b></div>
                  ))}
                </div>
                {stage === "halftime" ? (
                  <div className="flex gap-2">
                    <Button kind="ghost" className="flex-1" onClick={() => setMenu("subs")}>Subs</Button>
                    <Button className="flex-1" onClick={() => match.current?.startSecondHalf()}>Second half</Button>
                  </div>
                ) : <Button className="w-full" onClick={leave}>Collect rewards & exit</Button>}
              </Overlay>
            )}
          </>
        )}

        {menu === "pause" && (
          <Overlay>
            <div className="mb-3 text-center text-lg font-black uppercase italic">Paused</div>
            <div className="grid gap-2">
              <Button onClick={() => setMenu("none")}>Resume</Button>
              <Button kind="ghost" onClick={() => setMenu("subs")}>Substitutions ({subsUsed}/5)</Button>
              <Button kind="ghost" onClick={() => { setMuted(!muted); setMute(!muted); }}>{muted ? "Sound: off" : "Sound: on"}</Button>
              <Button kind="danger" onClick={leave}>Leave match</Button>
            </div>
            {hud && <div className="mt-2 text-center text-[10px] text-white/45">{hud.fps || "…"} fps · {save.graphics.preset.toUpperCase()}</div>}
          </Overlay>
        )}
        {menu === "subs" && hud && (
          <Overlay>
            <div className="mb-2 flex items-center justify-between">
              <div className="text-sm font-black uppercase">{subOut === null ? "Who comes off?" : "Who comes on?"}</div>
              <Button kind="ghost" onClick={() => { setSubOut(null); setMenu(stage === "halftime" ? "none" : "pause"); }}>Back</Button>
            </div>
            <div className="max-h-[60dvh] overflow-y-auto" style={rotated ? { maxHeight: "60dvw" } : undefined}>
              {(subOut === null ? hud.onPitch.map((id, i) => ({ id, i })) : save.owned.filter((id) => !used.includes(id)).map((id) => ({ id, i: -1 }))
                .filter(({ id }) => (getPlayer(id)!.position === "GK") === (subOut === 0)).sort((a, b) => getPlayer(b.id)!.overall - getPlayer(a.id)!.overall))
                .map(({ id, i }) => {
                  const p = getPlayer(id)!;
                  return (
                    <button key={id} disabled={subsUsed >= 5} onClick={() => {
                      if (subOut === null) return setSubOut(i);
                      match.current?.substitute(subOut, id);
                      setUsed([...used, id]);
                      setSubsUsed(subsUsed + 1);
                      setSubOut(null);
                      setMenu("none");
                    }} className="flex w-full justify-between border-b border-white/10 py-2.5 text-left text-sm disabled:opacity-40">
                      <span>{p.shirtNumber} {shortName(p)} <span className="text-white/50">{p.position}</span></span><b>{p.overall}</b>
                    </button>
                  );
                })}
            </div>
          </Overlay>
        )}
      </div>

      {needRotate && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#050a18]/95 p-8 text-center">
          <div className="animate-pulse text-6xl">📱↻</div>
          <div className="text-xl font-black uppercase italic">Rotate your phone</div>
          <p className="text-sm text-white/60">Matches are played in landscape.</p>
          <Button onClick={landscape}>Go fullscreen landscape</Button>
          <Button kind="ghost" onClick={() => setForced(true)}>Rotation locked? Rotate for me</Button>
          <Button kind="ghost" onClick={leave}>Back to menu</Button>
        </div>
      )}
    </div>
  );
}

const Overlay = ({ children }: { children: ReactNode }) => (
  <div className="absolute inset-0 flex items-center justify-center bg-black/55 p-3">
    <div className="max-h-full w-full max-w-sm overflow-y-auto rounded-2xl border border-white/15 bg-[#08102b]/95 p-4">{children}</div>
  </div>
);

function Intro({ home, away, venue, lineups, onSkip }: { home: string; away: string; venue: string; lineups: [string[], string[]]; onSkip: () => void }) {
  const [side, setSide] = useState(0);
  useEffect(() => { const t = setTimeout(() => setSide(1), 5000); return () => clearTimeout(t); }, []);
  return (
    <>
      <div className="absolute inset-x-0 top-3 text-center">
        <div className="text-[10px] font-black tracking-[0.3em] text-lime-300">{venue.toUpperCase()} · TEAM PRESENTATION</div>
        <div className="text-xl font-black uppercase italic drop-shadow">{home} v {away}</div>
      </div>
      <div className="absolute inset-x-4 bottom-3 rounded-xl bg-black/70 p-2.5">
        <div className="mb-1 text-xs font-black text-lime-300">{side ? away : home}</div>
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 pr-20 text-[11px]">{lineups[side].map((id) => { const p = getPlayer(id)!; return <span key={id}><b>{p.shirtNumber}</b> {shortName(p)}</span>; })}</div>
        <button onClick={onSkip} className="absolute bottom-2 right-2 rounded-full bg-lime-300 px-4 py-2 text-xs font-black text-black">SKIP ››</button>
      </div>
    </>
  );
}
