import * as THREE from "three";
import { clubById } from "../../data/clubs/clubs";
import { stadiumById } from "../../data/stadiums/stadiums";
import { disposeSharedTextures, disposeTree, loadAssets } from "../../services/assetService";
import { createGovernor, createRenderer, pixelRatio } from "../../services/graphicsService";
import { getAppearance, shortName } from "../../services/playerService";
import type { GraphicsSettings, KitSlot, Player, TimeOfDay } from "../../types";
import { Animator, strideRate, type AnimMode, ACTION_DURATION } from "../animation/animator";
import { createBall } from "../ball/ball";
import { createLighting, createSky } from "../lighting/lighting";
import { buildPlayer, type BuiltPlayer } from "../player/humanBuilder";
import { createPitch } from "../stadium/pitch";
import { createStadium } from "../stadium/stadium";

export type StudioView = "full" | "face" | "boots";
export type StudioAnim = "idle" | "run" | "dribble" | "kick" | "celebrate" | "dive" | "header";

export interface StudioState { player: Player; kit: KitSlot; tod: TimeOfDay; stadium: string; view: StudioView; anim: StudioAnim; yaw: number; zoom: number; auto: boolean }

/** Close-up player viewer used by the profile screen and the graphics benchmark. */
export async function createStudio(canvas: HTMLCanvasElement, settings: GraphicsSettings, initial: StudioState) {
  await loadAssets();
  const renderer = createRenderer(canvas, settings);
  renderer.setPixelRatio(pixelRatio({ ...settings, resolution: Math.max(settings.resolution, 0.75) }));
  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 600);
  const resize = () => {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  let state = { ...initial };
  let scene = new THREE.Scene();
  let stadium: ReturnType<typeof createStadium>;
  let sceneKey = "", playerKey = "";
  let built: BuiltPlayer | null = null;
  let animator: Animator;
  const holder = new THREE.Group();
  holder.position.set(0, 0, -8);
  let ball = createBall(settings.textures);

  const buildScene = () => {
    scene.remove(holder);
    disposeTree(scene);
    scene = new THREE.Scene();
    const club = clubById(state.player.clubId);
    const lights = createLighting(state.tod, settings.shadows, 3.2);
    lights.focus(holder.position.x, holder.position.z);
    lights.sun.shadow.radius = 2;
    renderer.toneMappingExposure = lights.exposure;
    stadium = createStadium(stadiumById(state.stadium), state.tod, settings.crowd, club.kits.home.primary, "#dddddd");
    ball = createBall(settings.textures);
    scene.add(createSky(state.tod), lights.group, createPitch(settings.textures, state.tod === "night").group, stadium.group, holder, ball.mesh);
    // soft key light from the camera side keeps the face readable at any time of day
    const key = new THREE.DirectionalLight("#fff0e2", state.tod === "day" ? 0.45 : 0.85);
    key.position.set(3, 3, 8);
    key.target = holder;
    scene.add(key);
    scene.fog = new THREE.Fog(state.tod === "day" ? "#cfe0ee" : "#0a1022", 90, 300);
  };
  const buildModel = () => {
    if (built) { holder.remove(built.root); disposeTree(built.root); }
    const p = state.player;
    const club = clubById(p.clubId);
    const gk = p.position === "GK";
    built = buildPlayer(
      getAppearance(p),
      { kit: club.kits[gk ? "gk" : state.kit], print: { name: shortName(p), number: p.shirtNumber, short: club.short }, gk },
      { lod: 0, textureSize: settings.textures, shadows: settings.shadows > 0 },
    );
    holder.add(built.root);
    animator = new Animator(built.rig);
    animator.update({ mode: "idle", speed: 0, phase: 0, t: 0, time: 0 }, 1);
  };
  const sync = () => {
    const sk = `${state.tod}|${state.stadium}|${state.player.clubId}`;
    if (sk !== sceneKey) { sceneKey = sk; buildScene(); }
    const pk = `${state.player.id}|${state.kit}|${state.player.shirtNumber}`;
    if (pk !== playerKey) { playerKey = pk; buildModel(); }
  };
  sync();

  const gov = createGovernor(renderer, { ...settings, adaptive: false });
  let raf = 0, phase = 0, actionT = 0, time = 0, spin = 0;
  const camPos = new THREE.Vector3(0, 1.4, -2), look = new THREE.Vector3(0, 1, -8);
  let first = true;

  const frame = (dt: number) => {
    time += dt;
    if (state.auto) spin += dt * 0.35;
    const yaw = state.yaw + spin;
    holder.rotation.y = yaw;
    const a = state.anim;
    const speed = a === "run" ? 6.2 : a === "dribble" ? 3.4 : 0;
    phase += strideRate(speed) * dt;
    const mode: AnimMode = a === "run" ? "move" : a === "celebrate" ? "celebrate" : (a as AnimMode);
    const dur = ACTION_DURATION[mode] ?? 1;
    actionT = (actionT + dt / (dur * 1.5)) % 1;
    animator.update({ mode, speed, phase, t: actionT, time, side: 1 }, dt);

    const showBall = a === "dribble" || a === "kick" || a === "idle";
    ball.mesh.visible = showBall && state.view !== "face";
    if (showBall) {
      const fwd = a === "dribble" ? 0.62 + 0.28 * Math.abs(Math.sin(phase * 0.5)) : a === "kick" ? (actionT > 0.45 ? 0.45 + (actionT - 0.45) * 7 : 0.45) : 0.38;
      const side = a === "idle" ? -0.3 : -0.1;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      ball.mesh.position.set(holder.position.x + s * fwd + c * side, 0.11, holder.position.z + c * fwd - s * side);
      if (a === "dribble") ball.roll(s * speed, c * speed, dt);
    }

    const h = built!.height;
    const aspect = camera.aspect;
    const fit = Math.max(1, 0.75 / aspect);
    const v = state.view;
    const dist = (v === "face" ? 1.05 : v === "boots" ? 1.9 : 4.9 * fit) / state.zoom;
    const ty = v === "face" ? built!.eyeY - 0.045 : v === "boots" ? 0.22 : h * 0.52;
    const target = new THREE.Vector3(holder.position.x, ty, holder.position.z);
    const want = new THREE.Vector3(holder.position.x, ty + (v === "face" ? 0.015 : v === "boots" ? 0.5 : 0.42), holder.position.z + dist);
    const k = first ? 1 : 1 - Math.exp(-dt * 7);
    first = false;
    camPos.lerp(want, k);
    look.lerp(target, k);
    camera.position.copy(camPos);
    camera.lookAt(look);
    stadium.update(time, a === "celebrate" ? 1 : 0.1);
    renderer.render(scene, camera);
  };
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (document.hidden) return;
    const dt = gov.tick(now, resize);
    if (dt !== null) frame(dt);
  };
  raf = requestAnimationFrame(loop);

  return {
    set(next: StudioState) {
      if (next.anim !== state.anim) actionT = 0;
      if (next.auto === false && state.auto) spin = 0;
      if (next.player.id !== state.player.id) spin = 0;
      state = { ...next };
      sync();
    },
    stats: () => ({ fps: gov.fps, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, playerTris: built?.triangles ?? 0 }),
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      disposeTree(scene);
      disposeSharedTextures();
      renderer.dispose();
    },
  };
}
