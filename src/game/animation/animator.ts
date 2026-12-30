import * as THREE from "three";
import type { Rig } from "../player/humanBuilder";

export type AnimMode = "idle" | "move" | "dribble" | "kick" | "pass" | "tackle" | "header" | "celebrate" | "slideCelebrate" | "gkReady" | "dive" | "hold" | "throw";
export interface AnimInput {
  mode: AnimMode;
  speed: number; // m/s
  phase: number; // stride phase (radians), advanced by distance travelled
  t: number; // action progress 0..1
  time: number;
  side?: number; // dive direction
}

type R = [number, number, number];
export const ACTION_DURATION: Partial<Record<AnimMode, number>> = { kick: 0.55, pass: 0.4, tackle: 0.9, header: 0.8, dive: 1.1, throw: 0.7 };

const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), pos = new THREE.Vector3();
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Stride length grows with speed; used by callers to advance the phase. */
export const strideRate = (speed: number) => (speed < 0.2 ? 0 : (speed * Math.PI * 2) / (1.5 + Math.min(speed, 8) * 0.28));

export class Animator {
  private pose: Record<string, R> = {};
  private lift = 0;
  private grounded = true;
  private hipsShift = 0;
  constructor(private rig: Rig) {}

  private set(name: string, x = 0, y = 0, z = 0) { this.pose[name] = [x, y, z]; }

  private locomotion(i: AnimInput, dribble: boolean) {
    const k = clamp01(i.speed / 7.2);
    const p = i.phase;
    const A = 0.22 + 0.72 * k;
    const lean = 0.05 + 0.25 * k + (dribble ? 0.1 : 0);
    for (const [s, off, sign] of [["L", 0, 1], ["R", Math.PI, -1]] as const) {
      const f = p + off;
      const swing = Math.max(0, Math.cos(f));
      this.set("thigh" + s, -A * Math.sin(f) - 0.12 * k - (dribble ? 0.12 : 0));
      this.set("shin" + s, 0.12 + (0.45 + 1.55 * k) * swing * swing + 0.3 * k * Math.max(0, -Math.sin(f)) + (dribble ? 0.2 : 0));
      this.set("foot" + s, 0.3 * Math.cos(f + 0.8) * k - 0.05);
      this.set("toe" + s, -0.3 * Math.max(0, -Math.sin(f)) * k);
      this.set("upperArm" + s, (0.25 + 0.75 * k) * Math.sin(f) + 0.05, 0, sign * (dribble ? 0.4 : 0.1));
      this.set("foreArm" + s, -0.2 - 1.3 * k - 0.25 * k * -Math.sin(f));
      this.set("fingers" + s, -0.6);
      this.set("hand" + s, 0);
      this.set("clav" + s);
    }
    this.set("hips", lean * 0.25, -0.12 * Math.sin(p) * k, 0.04 * Math.cos(p));
    this.set("spine", lean * 0.45, 0.08 * Math.sin(p) * k);
    this.set("spine2", lean * 0.25, 0.1 * Math.sin(p) * k);
    this.set("chest", lean * 0.15, 0.06 * Math.sin(p) * k);
    this.set("neck", -lean * 0.35 + (dribble ? 0.2 : 0));
    this.set("head", -lean * 0.3 + (dribble ? 0.16 : 0));
    this.lift = k * 0.06 * Math.abs(Math.cos(p));
  }

  private idle(time: number) {
    const b = Math.sin(time * 1.7);
    for (const [s, sign] of [["L", 1], ["R", -1]] as const) {
      this.set("thigh" + s, -0.02, sign * 0.1, sign * 0.035);
      this.set("shin" + s, 0.05);
      this.set("foot" + s, 0);
      this.set("toe" + s);
      this.set("upperArm" + s, 0.04 + b * 0.015, 0, sign * (0.05 + b * 0.008));
      this.set("foreArm" + s, -0.2);
      this.set("hand" + s);
      this.set("fingers" + s, -0.35);
      this.set("clav" + s, 0, 0, sign * b * 0.012);
    }
    this.set("hips", 0, 0, Math.sin(time * 0.6) * 0.012);
    this.set("spine", 0.01);
    this.set("spine2", -0.015 + b * 0.008);
    this.set("chest", b * 0.012);
    this.set("neck", 0.02);
    this.set("head", -0.02, Math.sin(time * 0.43) * 0.12);
    this.lift = 0;
  }

  private action(i: AnimInput) {
    const t = i.t;
    const mode = i.mode;
    if (mode === "kick" || mode === "pass") {
      const power = mode === "kick" ? 1 : 0.55;
      this.locomotion({ ...i, speed: Math.min(i.speed, 3) }, false);
      const wind = ease(t / 0.35), hit = ease((t - 0.32) / 0.26), rec = ease((t - 0.68) / 0.32);
      const thigh = mix(mix(mix(0, 0.85 * power, wind), -1.25 * power, hit), -0.1, rec);
      this.set("thighR", thigh, mode === "pass" ? -0.7 * (1 - rec) : -0.15, -0.08);
      this.set("shinR", mix(mix(mix(0.2, 1.7 * power, wind), 0.15, hit), 0.2, rec));
      this.set("footR", mix(0, 0.45, hit) * (1 - rec));
      this.set("thighL", -0.2, 0, 0.08);
      this.set("shinL", 0.4);
      this.set("upperArmL", -0.3, 0, 1.15 * power * (1 - rec));
      this.set("upperArmR", 0.5 * (1 - rec), 0, -0.55 * power);
      this.set("spine", mix(-0.1, 0.3, hit) * power, 0.2 * wind - 0.4 * hit * power * (1 - rec));
      this.set("head", 0.25);
      this.lift = mode === "kick" ? 0.07 * Math.sin(Math.PI * clamp01((t - 0.4) / 0.4)) : 0;
    } else if (mode === "tackle") {
      this.idle(i.time);
      const d = ease(t / 0.25) * (1 - ease((t - 0.72) / 0.28));
      this.set("hips", -1.05 * d, 0.25 * d, -0.18 * d);
      this.set("thighR", -0.55 * d);
      this.set("shinR", 0.1);
      this.set("thighL", 0.15 * d);
      this.set("shinL", 1.9 * d);
      this.set("spine", 0.35 * d);
      this.set("head", 0.4 * d);
      this.set("upperArmL", 0.3 * d, 0, 1.2 * d);
      this.set("upperArmR", 0.9 * d, 0, -0.7 * d);
      this.hipsShift = -0.72 * d;
      this.grounded = false;
    } else if (mode === "header") {
      this.idle(i.time);
      const air = Math.sin(Math.PI * clamp01((t - 0.12) / 0.7));
      const crouch = Math.sin(Math.PI * clamp01(t / 0.2)) + Math.sin(Math.PI * clamp01((t - 0.8) / 0.2));
      const snap = ease((t - 0.35) / 0.2);
      for (const [s, sign] of [["L", 1], ["R", -1]] as const) {
        this.set("thigh" + s, -0.55 * crouch - 0.1 * air);
        this.set("shin" + s, 1.0 * crouch + 0.7 * air * (s === "R" ? 1 : 0.4));
        this.set("upperArm" + s, -0.6 * air, 0, sign * 0.9 * air);
        this.set("foreArm" + s, -0.9 * air);
      }
      this.set("spine", mix(-0.3, 0.35, snap) * air);
      this.set("neck", mix(-0.2, 0.35, snap) * air);
      this.hipsShift = 0.52 * air;
      this.grounded = air < 0.05;
    } else if (mode === "celebrate") {
      this.idle(i.time);
      const hop = Math.abs(Math.sin(i.time * 4.2));
      for (const [s, sign] of [["L", 1], ["R", -1]] as const) {
        this.set("upperArm" + s, -0.2, 0, sign * (2.45 + 0.25 * Math.sin(i.time * 8)));
        this.set("foreArm" + s, -0.45);
        this.set("fingers" + s, -1.2);
        this.set("thigh" + s, -0.3 * (1 - hop));
        this.set("shin" + s, 0.6 * (1 - hop));
      }
      this.set("spine", -0.12);
      this.set("head", -0.25);
      this.lift = 0.16 * hop;
    } else if (mode === "slideCelebrate") {
      this.idle(i.time);
      for (const [s, sign] of [["L", 1], ["R", -1]] as const) {
        this.set("thigh" + s, -0.15, 0, sign * 0.16);
        this.set("shin" + s, 2.1);
        this.set("foot" + s, 0.6);
        this.set("upperArm" + s, -0.35, 0, sign * 1.55);
        this.set("foreArm" + s, -0.5);
      }
      this.set("spine", -0.3);
      this.set("head", -0.35);
      this.hipsShift = -0.45;
      this.grounded = false;
    } else if (mode === "gkReady") {
      this.idle(i.time);
      for (const [s, sign] of [["L", 1], ["R", -1]] as const) {
        this.set("thigh" + s, -0.55, sign * 0.15, sign * 0.17);
        this.set("shin" + s, 0.95);
        this.set("foot" + s, -0.4);
        this.set("upperArm" + s, -0.55, 0, sign * 0.5);
        this.set("foreArm" + s, -0.95, 0, 0);
        this.set("fingers" + s, 0);
      }
      this.set("spine", 0.34);
      this.set("head", -0.3);
      this.lift = Math.abs(Math.sin(i.time * 6)) * 0.015;
    } else if (mode === "dive") {
      this.idle(i.time);
      const side = i.side ?? 1;
      const d = ease(t / 0.35), up = ease((t - 0.78) / 0.22);
      const k = d * (1 - up);
      this.set("hips", 0, 0, -side * 1.42 * k);
      for (const [s, sign] of [["L", 1], ["R", -1]] as const) {
        this.set("upperArm" + s, -0.25, 0, sign * 2.8 * k);
        this.set("foreArm" + s, -0.2);
        this.set("fingers" + s, 0);
        const lead = sign === side;
        this.set("thigh" + s, lead ? -0.15 : -0.6 * k, 0, sign * 0.2 * k);
        this.set("shin" + s, lead ? 0.15 : 1.0 * k);
      }
      this.hipsShift = -0.55 * ease((t - 0.3) / 0.35) * (1 - up) + 0.18 * Math.sin(Math.PI * clamp01(t / 0.55));
      this.grounded = false;
    } else if (mode === "hold" || mode === "throw") {
      if (i.speed > 0.4) this.locomotion(i, false);
      else this.idle(i.time);
      const th = mode === "throw" ? ease((t - 0.3) / 0.35) : 0;
      for (const [s, sign] of [["L", 1], ["R", -1]] as const) {
        this.set("upperArm" + s, mode === "throw" ? mix(-3.0, -1.3, th) : -0.55, 0, sign * 0.15);
        this.set("foreArm" + s, mode === "throw" ? mix(-1.0, -0.1, th) : -1.25, 0, -sign * 0.2);
      }
      if (mode === "throw") this.set("spine", mix(-0.3, 0.3, th));
    }
  }

  update(i: AnimInput, dt: number) {
    const rig = this.rig;
    this.grounded = true;
    this.hipsShift = 0;
    if (i.mode === "idle" || (i.mode === "move" && i.speed < 0.35)) this.idle(i.time);
    else if (i.mode === "move") this.locomotion(i, false);
    else if (i.mode === "dribble") this.locomotion(i, true);
    else this.action(i);

    const a = dt >= 1 ? 1 : 1 - Math.exp(-dt * 20);
    for (const name in this.pose) {
      const n = rig.index[name];
      if (n === undefined) continue;
      const p = this.pose[name];
      e.set(p[0], p[1], p[2], "ZYX");
      q.setFromEuler(e);
      const parent = rig.parent[n];
      // local = Rparent^-1 * pose * R
      if (parent >= 0) q2.copy(rig.normInv[parent]).multiply(q);
      else q2.copy(q);
      q2.multiply(rig.norm[n]);
      rig.bones[n].quaternion.slerp(q2, a);
    }

    // keep the lowest foot planted
    const hips = rig.bones[0];
    let y = rig.hipsRest.y + this.hipsShift;
    if (this.grounded) {
      let low = Infinity;
      for (const s of ["L", "R"]) {
        pos.set(0, 0, 0);
        q.copy(hips.quaternion);
        for (const b of ["thigh" + s, "shin" + s, "foot" + s]) {
          const n = rig.index[b];
          pos.add(v.copy(rig.offset[n]).applyQuaternion(q));
          q.multiply(rig.bones[n].quaternion);
        }
        low = Math.min(low, pos.y);
      }
      y = rig.restFootY - low + this.lift + this.hipsShift;
    }
    hips.position.y += (y - hips.position.y) * Math.min(1, a * 1.5);
  }
}
