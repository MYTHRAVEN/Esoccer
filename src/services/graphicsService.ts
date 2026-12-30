import * as THREE from "three";
import type { GraphicsSettings, Preset } from "../types";

export const PRESETS: Record<Preset, GraphicsSettings> = {
  low: { preset: "low", fps: 30, resolution: 0.6, crowd: 1, shadows: 0, textures: 512, antialias: false, effects: false, adaptive: true },
  high: { preset: "high", fps: 60, resolution: 0.75, crowd: 1, shadows: 1, textures: 1024, antialias: true, effects: true, adaptive: true },
  ultra: { preset: "ultra", fps: 60, resolution: 1, crowd: 2, shadows: 2, textures: 2048, antialias: true, effects: true, adaptive: true },
};

export interface DeviceInfo { gpu: string; memory: number; cores: number; recommended: Preset; maxTexture: number }

let info: DeviceInfo | null = null;
export function deviceInfo(): DeviceInfo {
  if (info) return info;
  const gl = document.createElement("canvas").getContext("webgl2");
  let gpu = "unknown", maxTexture = 2048;
  if (gl) {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 4; // not exposed on iOS
  const cores = navigator.hardwareConcurrency || 4;
  let recommended: Preset = "high";
  if (memory <= 3 || cores <= 4 || maxTexture < 4096 || /mali-[g4]5|adreno \(tm\) [3-5]0|swiftshader/i.test(gpu)) recommended = "low";
  else if ((memory >= 8 && cores >= 8) || /apple gpu|adreno \(tm\) [78]\d\d|immortalis/i.test(gpu)) recommended = "ultra";
  info = { gpu, memory, cores, recommended, maxTexture };
  return info;
}

export function createRenderer(canvas: HTMLCanvasElement, g: GraphicsSettings) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: g.antialias, powerPreference: "high-performance" });
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = g.effects ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
  r.shadowMap.enabled = g.shadows > 0;
  r.shadowMap.type = THREE.PCFShadowMap;
  return r;
}

export const pixelRatio = (g: GraphicsSettings) => Math.max(0.7, Math.min(window.devicePixelRatio || 1, 3) * g.resolution);

/**
 * Frame limiter plus adaptive resolution. Browsers expose no temperature sensor,
 * so sustained frame-time growth is used as the thermal-throttling signal.
 */
export function createGovernor(renderer: THREE.WebGLRenderer, g: GraphicsSettings) {
  let last = 0, acc = 0, frames = 0, scale = 1, calm = 0, fps = 0;
  const step = 1000 / g.fps;
  return {
    get fps() { return fps; },
    get scale() { return scale; },
    /** returns dt in seconds, or null if this animation frame should be skipped */
    tick(now: number, onResize: () => void): number | null {
      if (!last) { last = now; return 0.016; }
      const el = now - last;
      if (el < step - 2) return null;
      last = now;
      acc += el;
      frames++;
      if (acc > 2000) {
        fps = Math.round((frames * 1000) / acc);
        acc = frames = 0;
        if (g.adaptive) {
          const target = Math.min(g.fps, 60);
          if (fps < target * 0.8 && scale > 0.55) { scale -= 0.12; calm = 0; renderer.setPixelRatio(pixelRatio(g) * scale); onResize(); }
          else if (fps >= target * 0.95 && scale < 1 && ++calm > 4) { scale = Math.min(1, scale + 0.06); calm = 0; renderer.setPixelRatio(pixelRatio(g) * scale); onResize(); }
        }
      }
      return Math.min(el / 1000, 0.05);
    },
  };
}
