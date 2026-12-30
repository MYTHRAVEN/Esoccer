/**
 * Match simulation: rules, ball physics and AI. No rendering code, so it can be
 * unit-tested headlessly. Coordinates in metres; x = goal to goal, z = touchline
 * to touchline, y = up.
 */
import { FORMATION_SLOTS } from "../../services/playerService";
import type { Player } from "../../types";
import { ACTION_DURATION, strideRate, type AnimMode } from "../animation/animator";

export const HALF_X = 52.5, HALF_Z = 34, GOAL_Z = 3.66, GOAL_H = 2.44;
const G = 9.81, ROLL = 3.2, R = 0.11;

export interface SimPlayer {
  i: number; team: 0 | 1; slot: number; data: Player;
  x: number; z: number; vx: number; vz: number; facing: number;
  action: AnimMode | null; actionT: number; actionDur: number; side: number;
  phase: number; speed: number; stun: number; cooldown: number; stamina: number;
  kickPending: null | (() => void);
}
export interface SimBall { x: number; y: number; z: number; vx: number; vy: number; vz: number; curve: number }
export type Phase = "kickoff" | "play" | "restart" | "goal" | "halftime" | "fulltime";
export interface Input { x: number; z: number; sprint: boolean; pass: boolean; through: boolean; shoot: number | null }
export interface SimEvent { type: "goal" | "whistle" | "kick" | "save" | "tackle" | "post" | "out"; team?: 0 | 1; text?: string; player?: number }
export interface Stats { shots: number; onTarget: number; passes: number; tackles: number; saves: number; possession: number; corners: number }

export interface MatchOptions { halfSeconds: number; difficulty: 0 | 1 | 2; seed?: number }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const hyp = Math.hypot;

export class Simulation {
  players: SimPlayer[] = [];
  ball: SimBall = { x: 0, y: R, z: 0, vx: 0, vy: 0, vz: 0, curve: 0 };
  owner: SimPlayer | null = null;
  lastTouch: SimPlayer | null = null;
  controlled = 9;
  phase: Phase = "kickoff";
  half: 1 | 2 = 1;
  clock = 0; // match seconds 0..5400
  score: [number, number] = [0, 0];
  stats: [Stats, Stats] = [emptyStats(), emptyStats()];
  scorers: { name: string; minute: number; team: 0 | 1 }[] = [];
  events: SimEvent[] = [];
  scorer: SimPlayer | null = null;
  private timer = 0;
  private kickoffTeam: 0 | 1 = 0;
  private restartTaker: SimPlayer | null = null;
  private restartKind = "";
  private passTarget: SimPlayer | null = null;
  private holdTime = 0;
  private rnd: () => number;

  constructor(home: Player[], away: Player[], public opts: MatchOptions) {
    let s = opts.seed ?? Math.floor(Math.random() * 1e9) + 1;
    this.rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    [home, away].forEach((list, team) =>
      list.forEach((data, slot) => {
        this.players.push({
          i: this.players.length, team: team as 0 | 1, slot, data, x: 0, z: 0, vx: 0, vz: 0, facing: 0,
          action: null, actionT: 0, actionDur: 1, side: 1, phase: this.rnd() * 6, speed: 0, stun: 0, cooldown: 0, stamina: 1, kickPending: null,
        });
      }),
    );
    this.setupKickoff(0);
  }

  /** +1 / -1: the x direction a team attacks. The user starts attacking screen-right (-x). */
  dir(team: number) { return (team === 0 ? -1 : 1) * (this.half === 1 ? 1 : -1); }

  get restartLabel() { return this.restartKind; }
  get userHasBall() { return this.owner?.team === 0 || (this.phase !== "play" && this.restartTaker?.team === 0); }

  substitute(slotIndex: number, data: Player) {
    const p = this.players[slotIndex];
    p.data = data;
    p.stamina = 1;
    p.x = 0;
    p.z = HALF_Z + 1; // runs on from the technical area
  }

  private formationPos(p: SimPlayer, attacking: boolean, ballX: number, ballZ: number): [number, number] {
    const slot = FORMATION_SLOTS[p.slot];
    const d = this.dir(p.team);
    if (slot.pos === "GK") return [-d * (HALF_X - 2.5), clamp(ballZ * 0.12, -2.5, 2.5)];
    const bx = ballX * d; // ball progress in the team's frame
    const push = attacking ? 9 : -5;
    let x = slot.x * 36 + bx * 0.62 + push;
    const limits: Record<string, [number, number]> = { DF: [-44, 14], MF: [-34, 32], FW: [-20, 43] };
    x = clamp(x, ...limits[slot.pos]);
    const z = clamp(slot.z * (attacking ? 31 : 23) * d + ballZ * 0.32, -32, 32);
    return [x * d, z];
  }

  setupKickoff(team: 0 | 1) {
    this.kickoffTeam = team;
    this.phase = "kickoff";
    this.timer = 1.4;
    this.ball = { x: 0, y: R, z: 0, vx: 0, vy: 0, vz: 0, curve: 0 };
    this.passTarget = null;
    this.scorer = null;
    for (const p of this.players) {
      const d = this.dir(p.team);
      const slot = FORMATION_SLOTS[p.slot];
      p.x = slot.pos === "GK" ? -d * (HALF_X - 2) : d * Math.min(-1.5, slot.x * 34 - 12);
      p.z = slot.z * 27 * d;
      p.vx = p.vz = p.speed = 0;
      p.action = null;
      p.kickPending = null;
      p.stun = 0;
      p.facing = Math.atan2(d, 0);
    }
    const st = this.players.filter((p) => p.team === team);
    const taker = st[9], mate = st[6];
    taker.x = -this.dir(team) * 0.45; taker.z = 0;
    mate.x = -this.dir(team) * 6; mate.z = 4;
    for (const p of this.players) if (p.team !== team && hyp(p.x, p.z) < 10) { p.x = -this.dir(p.team) * 10.5; }
    this.owner = taker;
    this.lastTouch = taker;
    this.restartTaker = taker;
    this.restartKind = "Kick-off";
    if (team === 0) this.controlled = taker.i;
    this.placeBallAtFeet(taker);
  }

  private placeBallAtFeet(p: SimPlayer, reach = 0.55) {
    this.ball.x = p.x + Math.sin(p.facing) * reach;
    this.ball.z = p.z + Math.cos(p.facing) * reach;
    this.ball.y = R;
    this.ball.vx = p.vx;
    this.ball.vz = p.vz;
    this.ball.vy = 0;
  }

  private startAction(p: SimPlayer, mode: AnimMode, onContact?: () => void, side = 1) {
    p.action = mode;
    p.actionT = 0;
    p.actionDur = ACTION_DURATION[mode] ?? 1;
    p.side = side;
    p.kickPending = onContact ?? null;
  }

  private release(p: SimPlayer, vx: number, vy: number, vz: number, curve = 0) {
    this.placeBallAtFeet(p, 0.65);
    Object.assign(this.ball, { vx, vy, vz, curve });
    this.owner = null;
    this.lastTouch = p;
    p.cooldown = 0.45;
    this.events.push({ type: "kick", player: p.i });
    if (this.phase !== "play") { this.phase = "play"; this.restartTaker = null; }
  }

  private nearestOpponentDist(x: number, z: number, team: number) {
    let best = 99;
    for (const o of this.players) if (o.team !== team) best = Math.min(best, hyp(o.x - x, o.z - z));
    return best;
  }

  private pickPassTarget(p: SimPlayer, aimX: number, aimZ: number, through: boolean) {
    const d = this.dir(p.team);
    const aimLen = hyp(aimX, aimZ);
    let best: SimPlayer | null = null, bs = -1e9;
    for (const m of this.players) {
      if (m.team !== p.team || m === p) continue;
      const dx = m.x - p.x, dz = m.z - p.z, dist = hyp(dx, dz);
      if (dist < 3 || dist > 45) continue;
      const align = aimLen > 0.2 ? (dx * aimX + dz * aimZ) / (dist * aimLen) : (dx * d) / dist * 0.5;
      // openness along the passing lane
      let lane = 6;
      for (const o of this.players) {
        if (o.team === p.team) continue;
        const t = clamp(((o.x - p.x) * dx + (o.z - p.z) * dz) / (dist * dist), 0.1, 1);
        lane = Math.min(lane, hyp(o.x - p.x - dx * t, o.z - p.z - dz * t));
      }
      let s = align * (aimLen > 0.2 ? 22 : 8) + lane * 1.6 - Math.abs(dist - 15) * 0.18 + (dx * d) * (through ? 0.35 : 0.08);
      if (FORMATION_SLOTS[m.slot].pos === "GK") s -= 14;
      if (s > bs) { bs = s; best = m; }
    }
    return best;
  }

  private doPass(p: SimPlayer, aimX: number, aimZ: number, through: boolean) {
    const m = this.pickPassTarget(p, aimX, aimZ, through);
    if (!m) return;
    const d = this.dir(p.team);
    const lead = through ? 1.1 : 0.45;
    const tx = clamp(m.x + m.vx * lead + (through ? d * 7 : 0), -HALF_X + 1, HALF_X - 1);
    const tz = clamp(m.z + m.vz * lead, -HALF_Z + 1, HALF_Z - 1);
    p.facing = Math.atan2(tx - p.x, tz - p.z);
    this.startAction(p, "pass", () => {
      const dx = tx - p.x, dz = tz - p.z, dist = hyp(dx, dz);
      const skill = p.data.attributes.passing;
      const err = (this.rnd() - 0.5) * (100 - skill) * 0.0045;
      const a = Math.atan2(dx, dz) + err;
      const lofted = dist > 27;
      const speed = lofted ? Math.sqrt(dist * G * 1.05) : Math.min(26, Math.sqrt(2 * ROLL * dist + 40) * 1.08);
      this.release(p, Math.sin(a) * speed * (lofted ? 0.86 : 1), lofted ? speed * 0.45 : 0.3, Math.cos(a) * speed * (lofted ? 0.86 : 1));
      this.passTarget = m;
      this.stats[p.team].passes++;
      if (p.team === 0) this.controlled = m.i;
    });
  }

  private doShot(p: SimPlayer, power: number, aimZ: number) {
    const d = this.dir(p.team);
    const gx = d * HALF_X;
    const dist = hyp(gx - p.x, p.z);
    const gk = this.players.find((o) => o.team !== p.team && FORMATION_SLOTS[o.slot].pos === "GK")!;
    const corner = Math.abs(aimZ) > 0.25 ? Math.sign(aimZ) : gk.z > 0 ? -1 : 1;
    p.facing = Math.atan2(gx - p.x, corner * 2.6 - p.z);
    this.startAction(p, "kick", () => {
      const skill = p.data.attributes.shooting;
      const spread = ((110 - skill) / 100) * (1.1 + dist * 0.13) * (0.6 + power);
      const tz = corner * (2.9 - this.rnd() * 0.8) + (this.rnd() - 0.5) * spread * 2.2;
      const ty = 0.3 + power * power * 1.7 + (this.rnd() - 0.4) * spread * 0.8;
      const speed = 18 + power * 14 + (skill - 70) * 0.1;
      const dx = gx - p.x, dz = tz - p.z, flat = hyp(dx, dz);
      const t = flat / (speed * 0.93);
      const vy = clamp((ty - R) / t + 0.5 * G * t, 0.3, 13);
      const curve = -corner * d * this.rnd() * 1.6;
      this.release(p, (dx / flat) * speed, vy, (dz / flat) * speed, curve);
      this.passTarget = null;
      this.stats[p.team].shots++;
      if (Math.abs(tz) < GOAL_Z && ty < GOAL_H) this.stats[p.team].onTarget++;
    });
  }

  private tackle(p: SimPlayer) {
    if (p.action || p.cooldown > 0 || p.stun > 0) return;
    const b = this.ball;
    if (hyp(b.x - p.x, b.z - p.z) < 6) p.facing = Math.atan2(b.x - p.x, b.z - p.z);
    this.startAction(p, "tackle");
    p.vx = Math.sin(p.facing) * 8.2;
    p.vz = Math.cos(p.facing) * 8.2;
    p.cooldown = 1.5;
  }

  private win(p: SimPlayer) {
    const o = this.owner;
    this.owner = null;
    if (o) { o.stun = 0.9; o.cooldown = 0.9; o.action = null; o.kickPending = null; }
    this.lastTouch = p;
    const a = p.facing + (this.rnd() - 0.5) * 0.8;
    Object.assign(this.ball, { vx: Math.sin(a) * 6, vz: Math.cos(a) * 6, vy: 1, curve: 0 });
    this.passTarget = null;
    this.stats[p.team].tackles++;
    this.events.push({ type: "tackle", player: p.i });
  }

  private move(p: SimPlayer, tx: number, tz: number, speed: number, dt: number) {
    const dx = tx - p.x, dz = tz - p.z, d = hyp(dx, dz);
    const v = d < 0.4 ? 0 : Math.min(speed, d * 2.2);
    this.steer(p, d ? (dx / d) * v : 0, d ? (dz / d) * v : 0, dt);
  }
  private steer(p: SimPlayer, vx: number, vz: number, dt: number) {
    const k = 1 - Math.exp(-dt * 6.5);
    p.vx += (vx - p.vx) * k;
    p.vz += (vz - p.vz) * k;
  }
  private maxSpeed(p: SimPlayer, sprint: boolean) {
    const base = 4.6 + p.data.attributes.pace * 0.022; // ~6.6 m/s at pace 90
    const s = sprint && p.stamina > 0.08 ? base * 1.22 : base * 0.86;
    return p.team === 1 ? s * [0.9, 0.96, 1.0][this.opts.difficulty] : s;
  }

  private updateControlled() {
    if (this.owner?.team === 0) { this.controlled = this.owner.i; return; }
    const cur = this.players[this.controlled];
    const b = this.ball;
    if (this.passTarget?.team === 0 && !this.owner) { this.controlled = this.passTarget.i; return; }
    let best = cur, bd = hyp(cur.x - b.x, cur.z - b.z) - 7;
    for (const p of this.players) {
      if (p.team !== 0 || p.slot === 0) continue;
      const d = hyp(p.x - b.x, p.z - b.z);
      if (d < bd) { bd = d; best = p; }
    }
    this.controlled = best.i;
  }

  switchPlayer() {
    const b = this.ball;
    const list = this.players.filter((p) => p.team === 0 && p.slot !== 0 && p.i !== this.controlled);
    list.sort((a, c) => hyp(a.x - b.x, a.z - b.z) - hyp(c.x - b.x, c.z - b.z));
    this.controlled = list[0].i;
  }

  step(dt: number, input: Input) {
    if (this.phase === "halftime" || this.phase === "fulltime") return;
    const b = this.ball;
    if (this.phase === "goal") {
      // celebration: scorer runs to the corner, team-mates follow
      const s = this.scorer!;
      this.timer += dt;
      for (const p of this.players) {
        if (p === s) {
          const cz = s.z >= 0 ? 26 : -26;
          if (this.timer < 2.4) { this.move(p, this.dir(s.team) * 46, cz, 6.2, dt); p.action = null; }
          else { p.vx *= 0.9; p.vz *= 0.9; if (!p.action) this.startAction(p, this.rnd() > 0.5 ? "celebrate" : "slideCelebrate"); }
        } else if (p.team === s.team && p.slot !== 0) this.move(p, s.x - this.dir(s.team) * (2 + (p.slot % 4)), s.z + ((p.slot % 5) - 2) * 1.5, 5.4, dt);
        else this.move(p, p.x, p.z, 0, dt);
      }
      this.integrate(dt);
      this.ballPhysics(dt);
      return;
    }

    if (this.phase === "play") {
      this.clock += (dt * 2700) / this.opts.halfSeconds;
      if (this.owner) this.stats[this.owner.team].possession += dt;
      const end = this.half * 2700;
      // let an attack finish before blowing the whistle
      if (this.clock >= end && (Math.abs(b.x) < 30 || this.clock > end + 200)) {
        this.clock = end;
        this.phase = this.half === 1 ? "halftime" : "fulltime";
        this.events.push({ type: "whistle", text: this.half === 1 ? "Half-time" : "Full-time" });
        return;
      }
    } else {
      this.timer -= dt;
      const t = this.restartTaker!;
      const userTaker = t.team === 0;
      if (this.timer <= 0 && (!userTaker || input.pass || input.through || input.shoot !== null || this.timer < -5)) {
        this.phase = "play";
        this.events.push({ type: "whistle" });
        const ix = userTaker ? input.x : 0, iz = userTaker ? input.z : 0;
        if (input.shoot !== null && userTaker && Math.abs(t.x - this.dir(0) * HALF_X) < 35) this.doShot(t, input.shoot, input.z);
        else if (this.restartKind === "Throw-in") {
          const m = this.pickPassTarget(t, ix, iz, false)!;
          this.startAction(t, "throw", () => {
            const dx = m.x - t.x, dz = m.z - t.z, d = hyp(dx, dz) || 1, v = clamp(Math.sqrt(d * G), 7, 15);
            this.release(t, (dx / d) * v * 0.9, v * 0.4, (dz / d) * v * 0.9);
            this.ball.y = 1.9;
            this.passTarget = m;
          });
        } else this.doPass(t, ix, iz, this.restartKind === "Corner");
        this.restartTaker = null;
        input = { ...input, pass: false, through: false, shoot: null };
      }
    }

    this.updateControlled();
    const me = this.players[this.controlled];
    const active = this.phase === "play";

    // --- user actions
    if (active && me.stun <= 0) {
      if (this.owner === me && !me.action) {
        if (input.shoot !== null) this.doShot(me, input.shoot, input.z);
        else if (input.pass) this.doPass(me, input.x, input.z, false);
        else if (input.through) this.doPass(me, input.x, input.z, true);
      } else if (this.owner !== me) {
        if (input.shoot !== null) this.tackle(me);
        else if (input.pass) this.switchPlayer();
      }
    }

    // --- movement and AI
    const attackingTeam = this.owner?.team ?? this.lastTouch?.team ?? 0;
    const pressers: SimPlayer[][] = [0, 1].map((team) =>
      this.players
        .filter((p) => p.team === team && p.slot !== 0 && p.stun <= 0)
        .sort((a, c) => hyp(a.x - b.x, a.z - b.z) - hyp(c.x - b.x, c.z - b.z))
        .slice(0, this.owner?.team === team ? 0 : team === 1 && this.opts.difficulty === 0 ? 1 : 2),
    );

    for (const p of this.players) {
      p.cooldown = Math.max(0, p.cooldown - dt);
      p.stun = Math.max(0, p.stun - dt);
      const isUser = p.team === 0 && p.i === this.controlled;
      const isGK = p.slot === 0;
      if (p.action) continue;
      if (p.stun > 0) { this.steer(p, 0, 0, dt); continue; }
      if (!active && p === this.restartTaker) { p.vx = p.vz = 0; continue; }

      if (isUser) {
        const mag = Math.min(1, hyp(input.x, input.z));
        const sp = this.maxSpeed(p, input.sprint) * mag * (this.owner === p ? 0.9 : 1);
        if (mag > 0.1) this.steer(p, (input.x / mag) * sp, (input.z / mag) * sp, dt);
        else if (!this.owner && this.passTarget === p) this.move(p, b.x + b.vx * 0.3, b.z + b.vz * 0.3, this.maxSpeed(p, false), dt);
        else this.steer(p, 0, 0, dt);
        if (!active) { p.vx *= 0.8; p.vz *= 0.8; }
        // a keeper may not hold on for ever
        if (isGK && this.owner === p && active && !p.action && (this.holdTime += dt) > 6) this.doPass(p, this.dir(0), 0, false);
        continue;
      }

      if (isGK) { this.keeper(p, dt); continue; }

      if (this.owner === p) { this.aiOnBall(p, dt); continue; }

      const attacking = attackingTeam === p.team;
      let [tx, tz] = this.formationPos(p, attacking, b.x, b.z);
      let speed = 4.4;
      const press = pressers[p.team].indexOf(p);
      if (!this.owner && this.passTarget === p) {
        tx = b.x + b.vx * 0.35; tz = b.z + b.vz * 0.35;
        speed = this.maxSpeed(p, true);
      } else if (press === 0 && active) {
        const o = this.owner;
        tx = o ? o.x + o.vx * 0.25 : b.x + b.vx * 0.3;
        tz = o ? o.z + o.vz * 0.25 : b.z + b.vz * 0.3;
        speed = this.maxSpeed(p, hyp(tx - p.x, tz - p.z) > 6);
        if (o) {
          const d = hyp(o.x - p.x, o.z - p.z);
          const aggression = p.team === 1 ? [0.45, 0.8, 1.25][this.opts.difficulty] : 0.45;
          if (d < 1.15 && p.cooldown <= 0 && this.rnd() < dt * aggression * (p.data.attributes.defending / 75) * (110 - o.data.attributes.dribbling) / 22) {
            p.facing = Math.atan2(o.x - p.x, o.z - p.z);
            this.win(p);
          } else if (p.team === 1 && d < 3.2 && d > 1.6 && this.rnd() < dt * 0.12 * this.opts.difficulty) this.tackle(p);
        }
      } else if (press === 1 && active) {
        const d = this.dir(p.team);
        tx = (b.x + -d * HALF_X) / 2 * 0.35 + b.x * 0.65;
        tz = b.z * 0.8;
        speed = 5.2;
      } else {
        // attackers make forward runs now and then
        if (attacking && FORMATION_SLOTS[p.slot].pos === "FW" && Math.sin(this.clock * 0.02 + p.i) > 0.4) { tx += this.dir(p.team) * 8; speed = 6; }
        if (Math.abs(tx - p.x) + Math.abs(tz - p.z) > 12) speed = 5.8;
      }
      if (!active) speed = Math.min(speed, 4);
      this.move(p, tx, tz, speed, dt);
    }

    this.integrate(dt);
    this.possession(dt);
    this.ballPhysics(dt);
    this.rules();
  }

  private aiOnBall(p: SimPlayer, dt: number) {
    const d = this.dir(p.team);
    const gx = d * HALF_X;
    const goalDist = hyp(gx - p.x, p.z);
    const pressure = this.nearestOpponentDist(p.x, p.z, p.team);
    this.holdTime += dt;
    const range = 17 + (p.data.attributes.shooting - 70) * 0.25;
    if (this.phase === "play") {
      if (goalDist < range && Math.abs(p.z) < 18 && this.rnd() < dt * (goalDist < 13 ? 5 : 1.6)) { this.doShot(p, 0.35 + this.rnd() * 0.45, 0); return; }
      if (this.holdTime > 0.7 && ((pressure < 3 && this.rnd() < dt * 3.2) || this.rnd() < dt * 0.55)) { this.doPass(p, d, 0, this.rnd() < 0.3); return; }
    }
    // dribble towards goal, veering away from the closest opponent
    let ax = gx - p.x, az = -p.z * 0.5;
    const l = hyp(ax, az) || 1;
    ax /= l; az /= l;
    for (const o of this.players) {
      if (o.team === p.team) continue;
      const dx = p.x - o.x, dz = p.z - o.z, q = hyp(dx, dz);
      if (q < 6 && q > 0.1) { ax += (dx / q) * ((6 - q) / 6) * 0.9; az += (dz / q) * ((6 - q) / 6) * 1.3; }
    }
    if (Math.abs(p.z) > 30) az -= Math.sign(p.z);
    const n = hyp(ax, az) || 1;
    const sp = this.maxSpeed(p, pressure > 6) * 0.82;
    this.steer(p, (ax / n) * sp, (az / n) * sp, dt);
  }

  private keeper(p: SimPlayer, dt: number) {
    const b = this.ball, d = this.dir(p.team);
    const line = -d * HALF_X;
    if (this.owner === p) {
      this.holdTime += dt;
      this.steer(p, 0, 0, dt);
      p.facing = Math.atan2(d, 0);
      if (this.holdTime > 1.6) this.doPass(p, d, this.rnd() - 0.5, false);
      return;
    }
    // incoming shot?
    const toward = b.vx * -d;
    if (!this.owner && toward > 9) {
      const t = (line + d * 1.2 - b.x) / b.vx;
      if (t > 0 && t < 0.9 && this.lastTouch?.team !== p.team) {
        const z = b.z + b.vz * t, y = b.y + b.vy * t - 0.5 * G * t * t;
        const gap = z - p.z;
        if (Math.abs(z) < GOAL_Z + 1 && y < GOAL_H + 0.6 && t < 0.7 && p.cooldown <= 0) {
          if (Math.abs(gap) > 0.8) {
            // dive: direction expressed in the keeper's own left/right
            const side = -Math.sign(gap) * Math.sign(Math.sin(p.facing)) || 1;
            this.startAction(p, "dive", undefined, side);
            const reach = 3.2 + p.data.overall * 0.018;
            p.vz = Math.sign(gap) * Math.min(reach, Math.abs(gap) / Math.max(0.2, t));
            p.vx = 0;
            // beaten by pace or placement: the dive happens but arrives short
            const beaten = 0.42 - (p.data.overall - 80) * 0.012 + (hyp(b.vx, b.vz) - 24) * 0.02 + (Math.abs(gap) - 1.8) * 0.16;
            if (this.rnd() < beaten) { p.cooldown = 1; p.vz *= 0.6; }
            return;
          }
        }
        this.move(p, line + d * 1.2, clamp(z, -GOAL_Z, GOAL_Z), 4.5, dt);
        return;
      }
    }
    const loose = !this.owner && hyp(b.x - line, b.z) < 15 && hyp(b.vx, b.vz) < 9 && b.y < 2;
    if (loose) { this.move(p, b.x, b.z, 6, dt); return; }
    const k = clamp(hyp(b.x - line, b.z) * 0.07, 0.8, 4.5);
    const len = hyp(b.x - line, b.z) || 1;
    this.move(p, line + ((b.x - line) / len) * k, clamp((b.z / len) * k, -3.2, 3.2), 4, dt);
    p.facing = Math.atan2(b.x - p.x, b.z - p.z);
  }

  private integrate(dt: number) {
    for (const p of this.players) {
      if (p.action) {
        p.actionT += dt / p.actionDur;
        if (p.kickPending && p.actionT >= (p.action === "throw" ? 0.55 : 0.42)) { const k = p.kickPending; p.kickPending = null; if (this.owner === p) k(); }
        if (p.action === "tackle") { const f = Math.exp(-dt * 3); p.vx *= f; p.vz *= f; }
        else if (p.action === "dive") { if (p.actionT > 0.6) { p.vx *= 0.85; p.vz *= 0.85; } }
        else if (p.action !== "header") { p.vx *= 0.92; p.vz *= 0.92; }
        const looping = p.action === "celebrate" || p.action === "slideCelebrate";
        if (p.actionT >= 1) { if (looping) p.actionT = 1; else { p.action = null; p.actionT = 0; } }
      }
      p.x = clamp(p.x + p.vx * dt, -HALF_X - 3, HALF_X + 3);
      p.z = clamp(p.z + p.vz * dt, -HALF_Z - 3, HALF_Z + 3);
      p.speed = hyp(p.vx, p.vz);
      p.phase += strideRate(p.speed) * dt;
      p.stamina = clamp(p.stamina + dt * (p.speed > 6.4 ? -0.07 : 0.035), 0, 1);
      if (p.speed > 0.5 && !p.action && !(p.slot === 0 && this.phase === "play")) {
        const want = Math.atan2(p.vx, p.vz);
        let diff = want - p.facing;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        p.facing += diff * Math.min(1, dt * 11);
      } else if (p.speed <= 0.5 && !p.action && this.owner !== p) {
        let diff = Math.atan2(this.ball.x - p.x, this.ball.z - p.z) - p.facing;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        p.facing += diff * Math.min(1, dt * 4);
      }
    }
    // keep bodies apart
    for (let i = 0; i < this.players.length; i++)
      for (let j = i + 1; j < this.players.length; j++) {
        const a = this.players[i], c = this.players[j];
        const dx = c.x - a.x, dz = c.z - a.z, d = hyp(dx, dz);
        if (d < 0.75 && d > 0.001) {
          const push = (0.75 - d) / 2;
          a.x -= (dx / d) * push; a.z -= (dz / d) * push; c.x += (dx / d) * push; c.z += (dz / d) * push;
        }
      }
  }

  private possession(dt: number) {
    const b = this.ball;
    // slide tackle contact
    for (const p of this.players) {
      if (p.action === "tackle" && p.actionT > 0.1 && p.actionT < 0.7 && p !== this.owner && this.lastTouch !== p) {
        if (hyp(b.x - p.x - Math.sin(p.facing) * 0.6, b.z - p.z - Math.cos(p.facing) * 0.6) < 1.0 && b.y < 0.8 && this.owner?.team !== p.team) this.win(p);
      }
    }
    if (this.owner) {
      const p = this.owner;
      if (p.slot === 0 && this.phase === "play") {
        b.x = p.x + Math.sin(p.facing) * 0.35; b.z = p.z + Math.cos(p.facing) * 0.35; b.y = 1.1;
        b.vx = b.vy = b.vz = 0;
        return;
      }
      if (this.phase !== "play") {
        if (this.restartKind === "Throw-in") { b.x = p.x; b.z = p.z; b.y = 2.05; } else this.placeBallAtFeet(p);
        return;
      }
      const reach = 0.5 + (p.speed > 1 ? 0.35 * Math.abs(Math.sin(p.phase * 0.5)) : 0);
      const tx = p.x + Math.sin(p.facing) * reach, tz = p.z + Math.cos(p.facing) * reach;
      const k = 1 - Math.exp(-dt * 18);
      b.x += (tx - b.x) * k; b.z += (tz - b.z) * k; b.y = R;
      b.vx = p.vx; b.vz = p.vz; b.vy = 0;
      return;
    }
    if (this.phase !== "play") return;
    let best: SimPlayer | null = null, bd = 1e9;
    for (const p of this.players) {
      if (p.cooldown > 0 || p.stun > 0 || (p.action && p.action !== "dive" && p.action !== "header")) continue;
      const gk = p.slot === 0 && Math.abs(p.x + this.dir(p.team) * HALF_X) < 17 && Math.abs(p.z) < 20;
      const reach = gk ? (p.action === "dive" ? 1.45 : 1.05) : 0.95;
      const top = gk ? 2.55 : 1.45;
      const d = hyp(b.x - p.x, b.z - p.z);
      if (d < reach && b.y < top && d < bd) { bd = d; best = p; }
      // headers
      else if (!gk && !p.action && d < 0.9 && b.y >= top && b.y < 2.5 && b.vy < 1) this.header(p);
    }
    if (!best) return;
    const speed = hyp(b.vx, b.vy, b.vz);
    const gk = best.slot === 0;
    const isShot = gk && speed > 14 && this.lastTouch !== null && this.lastTouch.team !== best.team;
    if (isShot) {
      this.stats[best.team].saves++;
      this.events.push({ type: "save", player: best.i });
      const catchP = clamp((best.data.overall - 60) / 40 - (speed - 20) * 0.04, 0.1, 0.85);
      if (this.rnd() > catchP) {
        // parry wide
        const d = this.dir(best.team);
        b.vx = d * (4 + this.rnd() * 6); b.vz = (b.z >= 0 ? 1 : -1) * (6 + this.rnd() * 6); b.vy = 3 + this.rnd() * 3;
        this.lastTouch = best; best.cooldown = 0.6;
        return;
      }
    } else if (speed > 17 && !gk) {
      // deflection off the body
      b.vx *= -0.25; b.vz *= -0.25; b.vy = 2; this.lastTouch = best; best.cooldown = 0.3;
      return;
    }
    this.owner = best;
    this.lastTouch = best;
    this.passTarget = null;
    this.holdTime = 0;
  }

  private header(p: SimPlayer) {
    const d = this.dir(p.team);
    this.startAction(p, "header");
    const b = this.ball;
    const goalDist = hyp(d * HALF_X - p.x, p.z);
    const tx = goalDist < 16 ? d * HALF_X : p.x + d * 12, tz = goalDist < 16 ? (this.rnd() - 0.5) * 6 : p.z + (this.rnd() - 0.5) * 10;
    const dx = tx - b.x, dz = tz - b.z, l = hyp(dx, dz) || 1;
    const v = goalDist < 16 ? 15 : 10;
    Object.assign(b, { vx: (dx / l) * v, vz: (dz / l) * v, vy: goalDist < 16 ? -1 : 3, curve: 0 });
    this.lastTouch = p;
    p.cooldown = 0.7;
    if (goalDist < 16) this.stats[p.team].shots++;
    this.events.push({ type: "kick", player: p.i });
  }

  private ballPhysics(dt: number) {
    const b = this.ball;
    if (this.owner) return;
    const px = b.x;
    const speed = hyp(b.vx, b.vz);
    if (b.y > R + 0.01 || b.vy > 0.1) {
      b.vy -= G * dt;
      const drag = Math.exp(-dt * 0.12);
      b.vx *= drag; b.vz *= drag;
      if (speed > 1 && b.curve) { const ax = -b.vz / speed, az = b.vx / speed; b.vx += ax * b.curve * dt * 3; b.vz += az * b.curve * dt * 3; }
    } else if (speed > 0) {
      const ns = Math.max(0, speed - (ROLL + speed * 0.12) * dt);
      b.vx *= ns / speed; b.vz *= ns / speed;
      b.curve = 0;
    }
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    if (b.y < R) {
      b.y = R;
      if (b.vy < -1.2) { b.vy *= -0.55; b.vx *= 0.82; b.vz *= 0.82; } else b.vy = 0;
    }
    // woodwork
    if (Math.abs(b.x) >= HALF_X - 0.1 && Math.abs(px) < HALF_X - 0.1) {
      const post = Math.abs(Math.abs(b.z) - GOAL_Z) < 0.17 && b.y < GOAL_H + 0.1;
      const bar = Math.abs(b.y - GOAL_H) < 0.16 && Math.abs(b.z) < GOAL_Z;
      if (post || bar) {
        b.vx *= -0.5;
        if (post) b.vz += (Math.abs(b.z) < GOAL_Z ? -1 : 1) * Math.sign(b.z) * 4;
        else b.vy = b.y < GOAL_H ? -3 : 3;
        b.x = px;
        this.events.push({ type: "post" });
      }
    }
    // the net stops the ball
    if (Math.abs(b.x) > HALF_X + 0.1 && Math.abs(b.z) < GOAL_Z && b.y < GOAL_H && Math.abs(b.x) > HALF_X + 1.8) {
      b.x = Math.sign(b.x) * (HALF_X + 1.8); b.vx *= -0.1; b.vz *= 0.3;
    }
  }

  private rules() {
    if (this.phase !== "play") return;
    const b = this.ball;
    if (Math.abs(b.x) > HALF_X + R) {
      const endSign = Math.sign(b.x);
      const attacking: 0 | 1 = this.dir(0) === endSign ? 0 : 1;
      if (Math.abs(b.z) < GOAL_Z && b.y < GOAL_H) return this.goal(attacking);
      const defending = (1 - attacking) as 0 | 1;
      if (this.lastTouch?.team === defending) {
        this.stats[attacking].corners++;
        this.restart("Corner", attacking, endSign * (HALF_X - 0.3), Math.sign(b.z || 1) * (HALF_Z - 0.3));
      } else this.restart("Goal kick", defending, endSign * (HALF_X - 5.5), Math.sign(b.z || 1) * 6);
    } else if (Math.abs(b.z) > HALF_Z + R) {
      this.restart("Throw-in", ((this.lastTouch?.team ?? 0) ^ 1) as 0 | 1, clamp(b.x, -HALF_X + 1, HALF_X - 1), Math.sign(b.z) * HALF_Z);
    }
  }

  private restart(kind: string, team: 0 | 1, x: number, z: number) {
    const mine = this.players.filter((p) => p.team === team && p.stun <= 0 && !p.action);
    let taker = kind === "Goal kick" ? this.players.find((p) => p.team === team && p.slot === 0)! : null;
    if (!taker) taker = mine.filter((p) => p.slot !== 0).sort((a, c) => hyp(a.x - x, a.z - z) - hyp(c.x - x, c.z - z))[0] ?? this.players.find((p) => p.team === team)!;
    this.phase = "restart";
    this.timer = 1.3;
    this.restartKind = kind;
    this.restartTaker = taker;
    taker.action = null;
    taker.x = x; taker.z = z;
    taker.vx = taker.vz = 0;
    taker.facing = Math.atan2(-x, kind === "Throw-in" ? -z * 3 : -z);
    this.owner = taker;
    this.lastTouch = taker;
    this.passTarget = null;
    if (team === 0) this.controlled = taker.i;
    if (kind === "Corner") {
      // load the box
      const d = this.dir(team);
      this.players.forEach((p) => {
        if (p === taker || p.slot === 0 || p.slot === 1 || p.slot === 4) return;
        p.x = d * (HALF_X - 7 - (p.slot % 4) * 2.2) + (p.team === team ? 0 : d * 1);
        p.z = ((p.slot % 5) - 2) * 3.2 + (p.team === team ? 0 : 0.9);
      });
    }
    for (const p of this.players) if (p.team !== team && hyp(p.x - x, p.z - z) < 6) { p.x += (-x - p.x) * 0.15; p.z += (-z - p.z) * 0.2; }
    this.possession(0);
    this.events.push({ type: "out", text: kind, team });
  }

  private goal(team: 0 | 1) {
    this.score[team]++;
    let s = this.lastTouch!;
    const own = s.team !== team;
    if (own) s = this.players.filter((p) => p.team === team && p.slot !== 0)[8];
    this.scorer = s;
    this.scorers.push({ name: own ? this.lastTouch!.data.name + " (OG)" : s.data.name, minute: Math.min(90, Math.floor(this.clock / 60) + 1), team });
    this.phase = "goal";
    this.kickoffTeam = (1 - team) as 0 | 1;
    this.timer = 0;
    this.owner = null;
    for (const p of this.players) { p.action = null; p.kickPending = null; p.stun = 0; }
    this.events.push({ type: "goal", team, player: s.i, text: s.data.name });
  }

  /** Called by the view once celebration and replay are over. */
  resumeAfterGoal() {
    this.setupKickoff(this.kickoffTeam);
  }

  startSecondHalf() {
    this.half = 2;
    this.clock = 2700;
    this.setupKickoff(1);
  }
}

function emptyStats(): Stats {
  return { shots: 0, onTarget: 0, passes: 0, tackles: 0, saves: 0, possession: 0, corners: 0 };
}
