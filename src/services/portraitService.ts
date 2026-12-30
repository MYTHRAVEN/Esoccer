import * as THREE from "three";
import { Animator } from "../game/animation/animator";
import { buildPlayer } from "../game/player/humanBuilder";
import { clubById } from "../data/clubs/clubs";
import type { Player } from "../types";
import { disposeTree, loadAssets } from "./assetService";
import { getAppearance, shortName } from "./playerService";

/** Card portraits are renders of the very same 3D model used in matches. */
const cache = new Map<string, string>();
const queue: { player: Player; key: string; done: ((url: string) => void)[] }[] = [];
let busy = false, held = false;
let renderer: THREE.WebGLRenderer | null = null;

const keyOf = (p: Player) => `${p.id}|${p.clubId}|${p.shirtNumber}`;

async function work() {
  if (busy || held) return;
  busy = true;
  await loadAssets();
  while (queue.length && !held) {
    const job = queue.shift()!;
    if (!job.done.length) continue;
    try {
      if (!renderer) {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        renderer.setSize(200, 220, false);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
      }
      const p = job.player;
      const club = clubById(p.clubId);
      const gk = p.position === "GK";
      const built = buildPlayer(getAppearance(p), { kit: club.kits[gk ? "gk" : "home"], print: { name: shortName(p), number: p.shirtNumber, short: club.short }, gk }, { lod: 0, textureSize: 512, kitSize: 512, shadows: false });
      new Animator(built.rig).update({ mode: "idle", speed: 0, phase: 0, t: 0, time: 0 }, 1);
      built.root.rotation.y = -0.18;
      const scene = new THREE.Scene();
      const key = new THREE.DirectionalLight("#fff1e0", 2.4);
      key.position.set(1.5, 2.6, 3);
      const rim = new THREE.DirectionalLight("#7fb0ff", 2.2);
      rim.position.set(-3, 2.5, -2);
      scene.add(built.root, key, rim, new THREE.HemisphereLight("#dce8ff", "#4a3a30", 1.1));
      const cam = new THREE.PerspectiveCamera(20, 200 / 220, 0.1, 10);
      cam.position.set(0, built.eyeY - 0.07, 1.9);
      cam.lookAt(0, built.eyeY - 0.115, 0);
      renderer.render(scene, cam);
      const url = renderer.domElement.toDataURL("image/webp", 0.85);
      disposeTree(built.root);
      cache.set(job.key, url);
      job.done.forEach((d) => d(url));
    } catch (e) {
      console.warn("Portrait failed", job.player.name, e);
    }
    await new Promise((r) => setTimeout(r, 16));
  }
  busy = false;
}

export function cachedPortrait(p: Player) { return cache.get(keyOf(p)); }

export function requestPortrait(p: Player, done: (url: string) => void) {
  const key = keyOf(p);
  const hit = cache.get(key);
  if (hit) { done(hit); return () => {}; }
  let job = queue.find((j) => j.key === key);
  if (!job) queue.push((job = { player: p, key, done: [] }));
  job.done.push(done);
  void work();
  return () => { job.done = job.done.filter((d) => d !== done); };
}

/** Releases the portrait GPU context while a full 3D scene is on screen. */
export function holdPortraits(hold: boolean) {
  held = hold;
  if (hold) {
    renderer?.dispose();
    renderer?.forceContextLoss();
    renderer = null;
  } else void work();
}
