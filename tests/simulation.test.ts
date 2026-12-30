// Headless rules/AI test: `npm exec vite-node tests/simulation.test.ts`
import assert from "node:assert/strict";
import { Simulation, HALF_X, HALF_Z } from "../src/game/match/simulation";
import { allPlayers, bestEleven, clubPlayers, getPlayer } from "../src/services/playerService";
import { CLUBS } from "../src/data/clubs/clubs";

(globalThis as any).localStorage ??= { getItem: () => null, setItem: () => {} };

for (const c of CLUBS) {
  const xi = bestEleven(clubPlayers(c.id).map((p) => p.id));
  assert.equal(new Set(xi).size, 11, c.name + " needs 11 distinct players");
  assert.equal(getPlayer(xi[0])!.position, "GK", c.name + " keeper");
}
assert.equal(new Set(allPlayers().map((p) => p.id)).size, allPlayers().length, "unique player ids");

const team = (id: string) => bestEleven(clubPlayers(id).map((p) => p.id)).map((i) => getPlayer(i)!);
let goals = 0, shots = 0, saves = 0, passes = 0, outs: Record<string, number> = {};
const N = 20;
for (let m = 0; m < N; m++) {
  const sim = new Simulation(team("rma"), team("bar"), { halfSeconds: 120, difficulty: 1, seed: 100 + m * 7 });
  let steps = 0;
  while (sim.phase !== "fulltime" && steps++ < 200000) {
    // a simple scripted "user": run at goal, pass now and then, shoot when close
    const me = sim.players[sim.controlled];
    const d = sim.dir(0);
    const has = sim.owner === me;
    const tx = has ? d * HALF_X : sim.ball.x, tz = has ? 0 : sim.ball.z;
    const l = Math.hypot(tx - me.x, tz - me.z) || 1;
    const close = has && Math.hypot(d * HALF_X - me.x, me.z) < 20;
    sim.step(1 / 60, { x: (tx - me.x) / l, z: (tz - me.z) / l, sprint: true, pass: (has && steps % 150 === 0) || (sim.phase === "restart" && steps % 60 === 0), through: false, shoot: close && steps % 20 === 0 ? 0.6 : null });
    assert.ok(Number.isFinite(sim.ball.x + sim.ball.y + sim.ball.z), "ball stays finite");
    for (const p of sim.players) assert.ok(Math.abs(p.x) <= HALF_X + 3.1 && Math.abs(p.z) <= HALF_Z + 3.1, "players stay in bounds");
    for (const e of sim.events) if (e.type === "out") outs[e.text!] = (outs[e.text!] ?? 0) + 1;
    sim.events.length = 0;
    if (sim.phase === "goal" && steps % 200 === 0) sim.resumeAfterGoal();
    if (sim.phase === "halftime") sim.startSecondHalf();
  }
  assert.equal(sim.phase, "fulltime", "match finishes");
  assert.equal(sim.score[0] + sim.score[1], sim.scorers.length);
  goals += sim.scorers.length;
  for (const s of sim.stats) { shots += s.shots; saves += s.saves; passes += s.passes; }
}
console.log(`OK ${N} matches | per match: goals ${(goals / N).toFixed(1)}, shots ${(shots / N).toFixed(1)}, saves ${(saves / N).toFixed(1)}, passes ${(passes / N).toFixed(1)}`, outs);
