import { useState } from "react";
import { clubById } from "../../data/clubs/clubs";
import { deviceInfo, PRESETS } from "../../services/graphicsService";
import { refreshRosters, roster } from "../../services/rosterService";
import { revalidate, update, useSave } from "../../services/saveService";
import type { GraphicsSettings, Preset } from "../../types";
import { Button, Chips, Label, Page, Panel, type Go } from "../common";

export default function Settings({ go }: { go: Go }) {
  const save = useSave();
  const g = save.graphics;
  const device = deviceInfo();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<GraphicsSettings>) => update({ graphics: { ...g, ...p } });

  const refresh = async () => {
    setBusy(true);
    setStatus("Checking Wikipedia squad tables…");
    try {
      const r = await refreshRosters();
      revalidate();
      setStatus(`Updated ${r.updated} clubs.` + (r.failed.length ? ` Unverified: ${r.failed.map((c) => clubById(c).name).join(", ")}.` : ""));
    } catch (e) {
      setStatus(`Update failed (${(e as Error).message}). Existing rosters kept.`);
    }
    setBusy(false);
  };

  return (
    <Page title="Settings" go={go}>
      <Panel>
        <Label>Graphics preset</Label>
        <Chips<Preset> value={g.preset} onChange={(p) => update({ graphics: { ...PRESETS[p] } })} options={[["low", "Low"], ["high", "High"], ["ultra", "Ultra"]]} />
        <div className="text-[11px] text-white/50">Recommended for this device: <b className="text-lime-300">{device.recommended.toUpperCase()}</b> ({device.cores} cores · {device.gpu.slice(0, 40)})</div>
        <Label>Frame rate</Label>
        <Chips<GraphicsSettings["fps"]> value={g.fps} onChange={(fps) => set({ fps })} options={[[30, "30"], [60, "60"], [120, "120 (if supported)"]]} />
        <Label>Resolution</Label>
        <Chips<number> value={g.resolution} onChange={(resolution) => set({ resolution })} options={[[0.6, "Performance"], [0.75, "Balanced"], [1, "Native"]]} />
        <Label>Crowd</Label>
        <Chips<GraphicsSettings["crowd"]> value={g.crowd} onChange={(crowd) => set({ crowd })} options={[[0, "Off"], [1, "Standard"], [2, "Packed"]]} />
        <Label>Shadows</Label>
        <Chips<GraphicsSettings["shadows"]> value={g.shadows} onChange={(shadows) => set({ shadows })} options={[[0, "Contact only"], [1, "Medium"], [2, "High"]]} />
        <Label>Textures</Label>
        <Chips<GraphicsSettings["textures"]> value={g.textures} onChange={(textures) => set({ textures })} options={[[512, "512"], [1024, "1K"], [2048, "2K"]]} />
        <Label>Anti-aliasing</Label>
        <Chips<number> value={+g.antialias} onChange={(v) => set({ antialias: !!v })} options={[[0, "Off"], [1, "MSAA"]]} />
        <Label>Effects (filmic tone mapping)</Label>
        <Chips<number> value={+g.effects} onChange={(v) => set({ effects: !!v })} options={[[0, "Off"], [1, "On"]]} />
        <Label>Adaptive resolution (protects against heat throttling)</Label>
        <Chips<number> value={+g.adaptive} onChange={(v) => set({ adaptive: !!v })} options={[[0, "Off"], [1, "On"]]} />
      </Panel>
      <Panel>
        <Label>Sound</Label>
        <Chips<number> value={+save.sound} onChange={(v) => update({ sound: !!v })} options={[[0, "Off"], [1, "On"]]} />
      </Panel>
      <Panel>
        <Label>Club rosters</Label>
        <p className="text-xs text-white/60">Last retrieved {roster().retrieved.slice(0, 10)} from {roster().source} ({roster().license}). Community-maintained, not an official licensed feed.</p>
        <Button className="mt-3 w-full" disabled={busy} onClick={refresh}>{busy ? "Updating…" : "Check for roster updates"}</Button>
        {status && <p className="mt-2 text-xs text-lime-300">{status}</p>}
      </Panel>
      <Panel>
        <Label>Credits & licensing</Label>
        <p className="text-xs leading-relaxed text-white/55">
          Human mesh, rig, skins, hair, eyes and footwear shape: MakeHuman Community assets (CC0). Squad facts: Wikipedia contributors (CC BY-SA 4.0).
          Kits, badges, stadiums and sponsors are original PES Ultimate designs. No official crests, league logos, kits or player likenesses are used.
          Not affiliated with any club, league, player or publisher.
        </p>
      </Panel>
    </Page>
  );
}
