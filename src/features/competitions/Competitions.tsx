import { clubById } from "../../data/clubs/clubs";
import { update, useSave } from "../../services/saveService";
import { Button, Label, Page, Panel, type Go } from "../common";
import { newCompetition, table, userFixture } from "./logic";

export default function Competitions({ go, play }: { go: Go; play: (opponent: string) => void }) {
  const save = useSave();
  const c = save.competition;
  const next = c ? userFixture(c) : null;
  return (
    <Page title="Competitions" go={go}>
      {!c && (
        <>
          {([["cup", "Ultimate Cup", "8 clubs · knockout · 3 rounds"], ["league", "Super League", "6 clubs · 5 rounds · table"]] as const).map(([kind, name, sub]) => (
            <Panel key={kind}>
              <div className="text-lg font-black uppercase italic">{name}</div>
              <div className="mb-3 text-xs text-white/55">{sub} · 🪙 3,000 for the champion</div>
              <Button onClick={() => update({ competition: newCompetition(kind, save.club) })}>Enter with {clubById(save.club).name}</Button>
            </Panel>
          ))}
        </>
      )}
      {c && (
        <>
          <Panel>
            <div className="text-lg font-black uppercase italic">{c.kind === "cup" ? "Ultimate Cup" : "Super League"}</div>
            {c.done && <div className="mt-1 text-sm font-bold text-lime-300">{c.champion === c.club ? "🏆 CHAMPIONS!" : c.champion ? `Winner: ${clubById(c.champion).name}` : "Knocked out"}</div>}
            {next && <>
              <div className="mt-2 text-sm">Round {c.round + 1}: <b>{clubById(next.home).name}</b> vs <b>{clubById(next.away).name}</b></div>
              <Button className="mt-3 w-full" onClick={() => play(next.home === c.club ? next.away : next.home)}>Play fixture</Button>
            </>}
            <Button kind="ghost" className="mt-2 w-full" onClick={() => update({ competition: null })}>{c.done ? "New competition" : "Abandon"}</Button>
          </Panel>
          {c.kind === "league" && (
            <Panel>
              <table className="w-full text-xs">
                <thead className="text-white/45"><tr><th className="text-left">Club</th><th>P</th><th>GF</th><th>GA</th><th>Pts</th></tr></thead>
                <tbody>{table(c).map((r) => (
                  <tr key={r.club} className={r.club === c.club ? "font-black text-lime-300" : ""}>
                    <td className="py-1">{clubById(r.club).name}</td><td className="text-center">{r.p}</td><td className="text-center">{r.gf}</td><td className="text-center">{r.ga}</td><td className="text-center">{r.pts}</td>
                  </tr>
                ))}</tbody>
              </table>
            </Panel>
          )}
          <Panel>
            {c.rounds.map((r, i) => (
              <div key={i}>
                <Label>Round {i + 1}</Label>
                {r.map((f, k) => (
                  <div key={k} className="flex justify-between py-0.5 text-xs">
                    <span className="flex-1 truncate">{clubById(f.home).name}</span>
                    <span className="w-14 text-center font-black">{f.hs === null ? "v" : `${f.hs}–${f.as}`}</span>
                    <span className="flex-1 truncate text-right">{clubById(f.away).name}</span>
                  </div>
                ))}
              </div>
            ))}
          </Panel>
        </>
      )}
    </Page>
  );
}
