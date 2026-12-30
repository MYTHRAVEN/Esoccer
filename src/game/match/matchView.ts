import * as THREE from "three";
import { clubById } from "../../data/clubs/clubs";
import { disposeSharedTextures, disposeTree, loadAssets } from "../../services/assetService";
import { clank, crowdLevel, startAudio, stopAudio, thump, whistle } from "../../services/audioService";
import { createGovernor, createRenderer, pixelRatio } from "../../services/graphicsService";
import { getAppearance, getPlayer, shortName } from "../../services/playerService";
import type { GraphicsSettings, KitSlot, Player, StadiumDef, TimeOfDay } from "../../types";
import { Animator, type AnimInput, type AnimMode } from "../animation/animator";
import { createBall } from "../ball/ball";
import { CAMERA_MODES, createCameraRig, type CameraMode } from "../camera/cameraRig";
import { createLighting, createSky } from "../lighting/lighting";
import { buildPlayer, type BuiltPlayer } from "../player/humanBuilder";
import { createPitch } from "../stadium/pitch";
import { createStadium } from "../stadium/stadium";
import { HALF_X, HALF_Z, Simulation, type SimPlayer, type Stats } from "./simulation";

export interface MatchSetup {
  home: { clubId: string; ids: string[] };
  away: { clubId: string; ids: string[] };
  stadium: StadiumDef; tod: TimeOfDay; halfSeconds: number; difficulty: 0 | 1 | 2; sound: boolean;
}
export type Stage = "intro" | "live" | "celebrate" | "replay" | "sub" | "halftime" | "fulltime";
export interface Hud {
  stage: Stage; score: [number, number]; minute: number; second: number; half: 1 | 2;
  name: string; number: number | null; stamina: number; hasBall: boolean; banner: string; sub: string;
  camera: CameraMode; radar: { x: number; z: number; t: number; me: boolean }[]; ball: { x: number; z: number };
  stats: [Stats, Stats]; scorers: Simulation["scorers"]; fps: number; lineup: string[];
  kitColors: [string, string]; onPitch: string[];
}
export interface Controls { jx: number; jy: number; sprint: boolean; pass: boolean; through: boolean; shoot: number | null }

interface Snap { t: number; b: [number, number, number]; p: { x: number; z: number; f: number; a: AnimInput }[] }

function pickAwayKit(homeColor: string, awayClub: string): KitSlot {
  const a = new THREE.Color(homeColor);
  const dist = (hex: string) => { const b = new THREE.Color(hex); return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b); };
  const kits = clubById(awayClub).kits;
  if (dist(kits.home.primary) > 0.55) return "home";
  return dist(kits.away.primary) >= dist(kits.third.primary) ? "away" : "third";
}

const nextFrame = () => new Promise<void>((r) => setTimeout(r, 0));

export async function createMatch(
  canvas: HTMLCanvasElement,
  setup: MatchSetup,
  settings: GraphicsSettings,
  onHud: (h: Hud) => void,
  onLoad: (p: number, label: string) => void,
) {
  onLoad(0.02, "Unpacking 3D assets");
  await loadAssets((p) => onLoad(0.02 + p * 0.18, "Loading textures"));
  const squads = [setup.home, setup.away].map((s) => s.ids.map((id) => getPlayer(id)!));
  const sim = new Simulation(squads[0], squads[1], { halfSeconds: setup.halfSeconds, difficulty: setup.difficulty });
  const awaySlot = pickAwayKit(clubById(setup.home.clubId).kits.home.primary, setup.away.clubId);
  const clubs = [clubById(setup.home.clubId), clubById(setup.away.clubId)];
  const slots: KitSlot[] = ["home", awaySlot];

  const renderer = createRenderer(canvas, settings);
  renderer.setPixelRatio(pixelRatio(settings));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 2, 0.3, 700);
  const rig = createCameraRig(camera);
  const resize = () => {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  const lights = createLighting(setup.tod, settings.shadows, settings.shadows === 2 ? 19 : 22, -1);
  renderer.toneMappingExposure = lights.exposure;
  const pitch = createPitch(settings.textures, setup.tod === "night");
  const stadium = createStadium(setup.stadium, setup.tod, settings.crowd, clubs[0].kits.home.primary, clubs[1].kits[awaySlot].primary);
  const ball = createBall(settings.textures);
  scene.add(createSky(setup.tod), lights.group, pitch.group, stadium.group, ball.mesh);
  scene.fog = new THREE.Fog(setup.tod === "day" ? "#cfe0ee" : "#0a1022", 130, 340);

  // contact shadows keep every player grounded, even outside the shadow map
  const blobTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, "rgba(0,0,0,0.55)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }), 23);
  blobs.frustumCulled = false;
  scene.add(blobs);

  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 32), new THREE.MeshBasicMaterial({ color: "#d9ff2f", transparent: true, opacity: 0.9, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  const marker = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 3), new THREE.MeshBasicMaterial({ color: "#d9ff2f" }));
  marker.rotation.x = Math.PI;
  scene.add(ring, marker);

  const lod: 1 | 2 = settings.preset === "low" ? 2 : 1;
  // recruited players can share a number with a team-mate: give them a free one
  const numbers = [new Map<string, number>(), new Map<string, number>()];
  const numberFor = (p: Player, team: number) => {
    const taken = numbers[team];
    let n = taken.get(p.id) ?? p.shirtNumber;
    if (n == null || [...taken].some(([id, v]) => id !== p.id && v === n)) { n = 2; while ([...taken.values()].includes(n)) n++; }
    taken.set(p.id, n);
    return n;
  };
  const build = (p: Player, team: number, gk: boolean): BuiltPlayer => {
    const club = clubs[team];
    const kit = club.kits[gk ? "gk" : slots[team]];
    return buildPlayer(
      getAppearance(p),
      { kit: gk && team === 1 && clubs[0].kits.gk.primary === kit.primary ? { ...kit, primary: "#e0217a", socks: "#e0217a" } : kit, print: { name: shortName(p), number: numberFor(p, team), short: club.short }, gk },
      { lod, textureSize: Math.min(settings.textures, settings.preset === "ultra" ? 2048 : 1024), kitSize: settings.preset === "ultra" ? 1024 : 512, shadows: settings.shadows > 0 },
    );
  };
  const models: { built: BuiltPlayer; anim: Animator }[] = [];
  for (const p of sim.players) {
    onLoad(0.2 + (p.i / 22) * 0.75, `Dressing ${p.data.name}`);
    await nextFrame();
    const built = build(p.data, p.team, p.slot === 0);
    scene.add(built.root);
    models.push({ built, anim: new Animator(built.rig) });
  }
  onLoad(0.97, "Warming up");
  renderer.compile(scene, camera);
  startAudio(setup.sound);

  let stage: Stage = "intro";
  let stageT = 0, time = 0, excitement = 0.15, paused = false, raf = 0, hudT = 0, acc = 0;
  let cameraMode: CameraMode = "Broadcast";
  let banner = "", bannerT = 0, subText = "";
  let goalAt = 0, subIndex = -1;
  const controls: Controls = { jx: 0, jy: 0, sprint: false, pass: false, through: false, shoot: null };
  let buffer = 0;
  const history: Snap[] = [];
  let clip: Snap[] = [], clipT = 0;
  const basis = { fx: 0, fz: 1, rx: -1, rz: 0 };
  const dummy = new THREE.Object3D();
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();

  const say = (text: string, secs = 1.8) => { banner = text; bannerT = secs; };

  const animFor = (p: SimPlayer): AnimInput => {
    let mode: AnimMode = p.speed > 0.35 ? "move" : "idle";
    let t = p.actionT;
    if (p.action) mode = p.action;
    else if (sim.phase === "restart" && sim.owner === p && sim.restartLabel === "Throw-in") { mode = "throw"; t = 0; }
    else if (sim.owner === p && p.slot === 0 && sim.phase === "play") mode = "hold";
    else if (sim.owner === p && sim.phase === "play" && p.speed > 0.5) mode = "dribble";
    else if (p.slot === 0 && p.speed < 2 && Math.hypot(sim.ball.x - p.x, sim.ball.z - p.z) < 30) mode = "gkReady";
    return { mode, speed: p.speed, phase: p.phase, t, time: time + p.i, side: p.side };
  };

  const pose = (i: number, x: number, z: number, facing: number, a: AnimInput, dt: number) => {
    const m = models[i];
    m.built.root.position.set(x, 0, z);
    m.built.root.rotation.y = facing;
    m.anim.update(a, dt);
    dummy.position.set(x, 0.012, z);
    dummy.rotation.set(-Math.PI / 2, 0, 0);
    dummy.scale.setScalar(a.mode === "dive" || a.mode === "tackle" ? 1.7 : 1.15);
    dummy.updateMatrix();
    blobs.setMatrixAt(i, dummy.matrix);
  };
  const placeBlobBall = () => {
    dummy.position.set(ball.mesh.position.x, 0.014, ball.mesh.position.z);
    dummy.scale.setScalar(Math.max(0.2, 0.5 - ball.mesh.position.y * 0.05));
    dummy.updateMatrix();
    blobs.setMatrixAt(22, dummy.matrix);
    blobs.instanceMatrix.needsUpdate = true;
  };

  const liveStep = (dt: number) => {
    rig.basis(basis);
    const x = basis.rx * controls.jx + basis.fx * controls.jy;
    const z = basis.rz * controls.jx + basis.fz * controls.jy;
    acc += dt;
    while (acc >= 1 / 60) {
      acc -= 1 / 60;
      sim.step(1 / 60, { x, z, sprint: controls.sprint, pass: controls.pass, through: controls.through, shoot: controls.shoot });
      // buffer button presses briefly while the carrier finishes a touch
      const me = sim.players[sim.controlled];
      const waiting = sim.owner === me && me.action !== null && me.kickPending === null;
      buffer = waiting && (controls.pass || controls.through || controls.shoot !== null) ? buffer + 1 / 60 : 0;
      if (!waiting || buffer > 0.3) { controls.pass = controls.through = false; controls.shoot = null; }
    }
  };

  const handleEvents = () => {
    for (const e of sim.events) {
      if (e.type === "kick") thump();
      else if (e.type === "post") { clank(); say("OFF THE WOODWORK!"); excitement = 0.8; }
      else if (e.type === "save") { say("WHAT A SAVE!"); excitement = 0.75; }
      else if (e.type === "out") { say(e.text!.toUpperCase(), 1.3); if (e.text !== "Throw-in") whistle(); }
      else if (e.type === "whistle") { whistle(e.text ? 3 : 1); if (e.text) say(e.text.toUpperCase(), 3); }
      else if (e.type === "goal") {
        whistle();
        excitement = 1;
        stage = "celebrate";
        stageT = 0;
        goalAt = time;
        pitch.ripple(Math.sign(sim.ball.x));
        say(`GOAL!  ${sim.scorers[sim.scorers.length - 1].name}`, 4);
      }
    }
    sim.events.length = 0;
  };

  const emitHud = () => {
    const me = sim.players[sim.controlled];
    const total = sim.clock;
    onHud({
      stage, score: [...sim.score], minute: Math.floor(total / 60), second: Math.floor(total % 60), half: sim.half,
      name: me.data.name, number: me.data.shirtNumber, stamina: me.stamina, hasBall: sim.userHasBall,
      banner: bannerT > 0 ? banner : "", sub: subText, camera: cameraMode,
      radar: sim.players.map((p) => ({ x: p.x / HALF_X, z: p.z / HALF_Z, t: p.team, me: p.i === sim.controlled })),
      ball: { x: sim.ball.x / HALF_X, z: sim.ball.z / HALF_Z },
      stats: [{ ...sim.stats[0] }, { ...sim.stats[1] }], scorers: [...sim.scorers], fps: gov.fps,
      lineup: [], kitColors: [clubs[0].kits[slots[0]].primary, clubs[1].kits[slots[1]].primary],
      onPitch: sim.players.filter((p) => p.team === 0).map((p) => p.data.id),
    });
  };

  const setStage = (s: Stage) => { stage = s; stageT = 0; };
  let cut = true;

  const update = (dt: number) => {
    time += dt;
    stageT += dt;
    bannerT -= dt;
    excitement += (0.15 - excitement) * dt * 0.35;

    if (stage === "live" || stage === "celebrate") {
      if (stage === "live") liveStep(dt);
      else { let n = dt; while (n > 0) { sim.step(Math.min(n, 1 / 60), { x: 0, z: 0, sprint: false, pass: false, through: false, shoot: null }); n -= 1 / 60; } }
      handleEvents();
      if ((sim.phase as string) === "halftime") setStage("halftime");
      if ((sim.phase as string) === "fulltime") setStage("fulltime");
      if (!sim.owner) { ball.roll(sim.ball.vx, sim.ball.vz, dt); excitement = Math.max(excitement, Math.abs(sim.ball.x) > 36 ? 0.45 : 0); }
      else ball.roll(sim.players[sim.owner.i].vx, sim.players[sim.owner.i].vz, dt);
      ball.mesh.position.set(sim.ball.x, sim.ball.y, sim.ball.z);
      const snap: Snap = { t: time, b: [sim.ball.x, sim.ball.y, sim.ball.z], p: [] };
      for (const p of sim.players) {
        const a = animFor(p);
        pose(p.i, p.x, p.z, p.facing, a, dt);
        snap.p.push({ x: p.x, z: p.z, f: p.facing, a });
      }
      history.push(snap);
      while (history.length && history[0].t < time - 10) history.shift();
    }

    const me = sim.players[sim.controlled];
    ring.visible = marker.visible = stage === "live";
    ring.position.set(me.x, 0.02, me.z);
    marker.position.set(me.x, me.data ? models[me.i].built.height + 0.45 : 2.3, me.z);

    if (stage === "intro") {
      // line-ups face the main camera while it tracks along them
      for (const p of sim.players) {
        const x = (p.team === 0 ? 1 : -1) * (1.4 + p.slot * 0.95);
        pose(p.i, x, 0, Math.PI, { mode: "idle", speed: 0, phase: 0, t: 0, time: time + p.i * 1.7 }, dt);
      }
      ball.mesh.position.set(0, 0.11, -1);
      const first = stageT < 5;
      const k = first ? stageT / 5 : (stageT - 5) / 5;
      const x = first ? 10.5 - k * 8 : -2.5 - k * 8;
      rig.cine(v1.set(x + (first ? 1.2 : -1.2), 1.55, -4.6), v2.set(x, 1.15, 0), 34, dt, cut || Math.abs(stageT - 5) < dt);
      if (stageT > 10) skip();
    } else if (stage === "live") {
      rig.live(cameraMode, { bx: sim.ball.x, bz: sim.ball.z, px: me.x, pz: me.z, attackDir: sim.dir(0) }, cut ? 10 : dt);
    } else if (stage === "celebrate") {
      const s = sim.scorer ?? me;
      const inward = -Math.sign(s.x || 1);
      if (stageT < 1.2) rig.live("Broadcast", { bx: sim.ball.x, bz: sim.ball.z, px: s.x, pz: s.z, attackDir: sim.dir(0) }, dt);
      else rig.cine(v1.set(s.x + Math.sin(s.facing) * 5 + inward, 1.5, s.z + Math.cos(s.facing) * 5), v2.set(s.x, 1.05, s.z), 34, dt, Math.abs(stageT - 1.2) < dt);
      if (stageT > 5) {
        clip = history.filter((h) => h.t > goalAt - 3.6 && h.t < goalAt + 0.7);
        clipT = 0;
        if (clip.length > 5) setStage("replay");
        else endGoal();
      }
    } else if (stage === "replay") {
      const dur = clip[clip.length - 1].t - clip[0].t;
      clipT += dt * 0.55;
      const second = clipT > dur;
      const local = second ? clipT - dur : clipT;
      const t = clip[0].t + Math.min(dur, local);
      let i = 0;
      while (i < clip.length - 2 && clip[i + 1].t < t) i++;
      const a = clip[i], b = clip[i + 1] ?? a;
      const f = THREE.MathUtils.clamp((t - a.t) / (b.t - a.t || 1), 0, 1);
      const L = THREE.MathUtils.lerp;
      ball.mesh.position.set(L(a.b[0], b.b[0], f), L(a.b[1], b.b[1], f), L(a.b[2], b.b[2], f));
      ball.roll((b.b[0] - a.b[0]) / (b.t - a.t || 1), (b.b[2] - a.b[2]) / (b.t - a.t || 1), dt * 0.55);
      a.p.forEach((p, k) => pose(k, L(p.x, b.p[k].x, f), L(p.z, b.p[k].z, f), p.f, p.a, dt * 0.55));
      const side = Math.sign(clip[clip.length - 1].b[0]);
      const bp = ball.mesh.position;
      const cutNow = local < dt * 0.6;
      if (!second) rig.cine(v1.set(side * (HALF_X - 17) + (bp.x - side * (HALF_X - 17)) * 0.25, 2.3, bp.z > 0 ? bp.z - 13 : bp.z + 13), bp, 32, dt, cutNow);
      else rig.cine(v1.set(side * (HALF_X + 6.5), 3.1, bp.z * 0.25 + 2.5), bp, 36, dt, cutNow);
      if (clipT > dur * 2) endGoal();
    } else if (stage === "sub") {
      const p = sim.players[subIndex];
      const z = HALF_Z + 1 - Math.min(1, stageT / 3) * 7;
      p.x = 0; p.z = z;
      pose(p.i, 0, z, Math.PI, { mode: "move", speed: 2.4, phase: stageT * 7, t: 0, time }, dt);
      rig.cine(v1.set(3.2, 1.6, z - 5), v2.set(0, 1.05, z), 34, dt, stageT <= dt);
      if (stageT > 3.2) { subText = ""; setStage("live"); cut = true; }
    } else if (stage === "halftime" || stage === "fulltime") {
      for (const p of sim.players) pose(p.i, p.x, p.z, p.facing, { mode: stage === "fulltime" && sim.score[p.team] > sim.score[1 - p.team] ? "celebrate" : "idle", speed: 0, phase: 0, t: 0, time: time + p.i }, dt);
      const ang = time * 0.06;
      rig.cine(v1.set(Math.sin(ang) * 48, 20, Math.cos(ang) * -40), v2.set(0, 0, 0), 36, dt);
    }
    cut = false;

    placeBlobBall();
    const fx = stage === "intro" ? 0 : ball.mesh.position.x, fz = stage === "intro" ? 0 : ball.mesh.position.z;
    lights.focus(fx, fz);
    stadium.update(time, excitement);
    pitch.update(dt);
    crowdLevel(excitement);
  };

  const endGoal = () => {
    sim.resumeAfterGoal();
    setStage("live");
    history.length = 0;
    acc = 0;
    cut = true;
  };
  const skip = () => {
    if (stage === "intro") { setStage("live"); cut = true; whistle(); say("KICK OFF — tap PASS", 2.5); }
    else if (stage === "celebrate" || stage === "replay") endGoal();
  };

  const gov = createGovernor(renderer, settings);
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (document.hidden) return;
    const dt = gov.tick(now, resize);
    if (dt === null || paused) return;
    update(dt);
    renderer.render(scene, camera);
    hudT += dt;
    if (hudT > 0.09) { hudT = 0; emitHud(); }
  };
  raf = requestAnimationFrame(loop);
  onLoad(1, "Kick off");

  return {
    controls,
    skip,
    /** test hook: run the match forward without rendering */
    advance(seconds: number) { for (let s = 0; s < seconds; s += 1 / 30) update(1 / 30); emitHud(); },
    sim,
    pause(p: boolean) { paused = p; if (p) { controls.jx = controls.jy = 0; controls.sprint = false; crowdLevel(0); } },
    cycleCamera() { cameraMode = CAMERA_MODES[(CAMERA_MODES.indexOf(cameraMode) + 1) % CAMERA_MODES.length]; },
    startSecondHalf() { sim.startSecondHalf(); setStage("live"); cut = true; history.length = 0; whistle(); },
    substitute(slot: number, playerId: string) {
      const data = getPlayer(playerId);
      if (!data) return;
      const p = sim.players[slot];
      const out = p.data.name;
      sim.substitute(slot, data);
      const m = models[slot];
      scene.remove(m.built.root);
      disposeTree(m.built.root);
      const built = build(data, 0, slot === 0);
      scene.add(built.root);
      models[slot] = { built, anim: new Animator(built.rig) };
      subText = `▲ ${data.name}   ▼ ${out}`;
      subIndex = slot;
      setStage("sub");
    },
    result: () => ({ score: [...sim.score] as [number, number], scorers: [...sim.scorers] }),
    stats: () => ({ fps: gov.fps, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries }),
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      stopAudio();
      disposeTree(scene);
      disposeSharedTextures();
      renderer.dispose();
      // only when really leaving the screen (not on a dev-mode effect re-run)
      if (!canvas.isConnected) renderer.forceContextLoss();
    },
  };
}
export type MatchHandle = Awaited<ReturnType<typeof createMatch>>;
