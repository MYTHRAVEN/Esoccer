import * as THREE from "three";
import binUrl from "../assets/generated/human.bin?url";

const images = import.meta.glob("../assets/generated/*.{jpg,webp}", { eager: true, query: "?inline", import: "default" }) as Record<string, string>;

type Typed = Int16Array | Uint16Array | Uint8Array | Float32Array;
const CTORS = { Int16Array, Uint16Array, Uint8Array, Float32Array } as const;

export interface HumanMeta {
  posScale: number;
  bones: { name: string; parent: number; joint: number[] }[];
  landmarks: Record<string, number[]>;
  targets: string[];
  proxies: Record<string, { scales: Record<string, [number, number, number]> }>;
}
export interface HumanData { meta: HumanMeta; arr: <T extends Typed = Typed>(name: string) => T }

let human: HumanData | null = null;
const imgCache = new Map<string, HTMLImageElement>();

function dataUriToBuffer(uri: string): ArrayBuffer {
  const b64 = atob(uri.slice(uri.indexOf(",") + 1));
  const out = new Uint8Array(b64.length);
  for (let i = 0; i < b64.length; i++) out[i] = b64.charCodeAt(i);
  return out.buffer;
}

function loadImage(name: string): Promise<void> {
  const key = Object.keys(images).find((k) => k.endsWith("/" + name));
  if (!key) return Promise.reject(new Error("Missing texture " + name));
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { imgCache.set(name, img); resolve(); };
    img.onerror = () => reject(new Error("Texture failed to decode: " + name));
    img.src = images[key];
  });
}

let loading: Promise<void> | null = null;
export function loadAssets(onProgress?: (p: number) => void): Promise<void> {
  if (loading) return loading;
  loading = (async () => {
    const buf = dataUriToBuffer(binUrl);
    const headLen = new DataView(buf).getUint32(0, true);
    const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, headLen)));
    const start = 4 + headLen;
    const cache = new Map<string, Typed>();
    human = {
      meta: header.meta,
      arr: <T extends Typed>(name: string) => {
        let a = cache.get(name);
        if (!a) {
          const d = header.arrays[name];
          if (!d) throw new Error("Missing array " + name);
          const C = CTORS[d.type as keyof typeof CTORS];
          a = new C(buf, start + d.offset, d.length);
          cache.set(name, a);
        }
        return a as T;
      },
    };
    const names = Object.keys(images).map((k) => k.split("/").pop()!);
    let done = 0;
    await Promise.all(names.map((n) => loadImage(n).then(() => onProgress?.(++done / names.length))));
  })();
  return loading;
}

export function humanData(): HumanData {
  if (!human) throw new Error("Assets not loaded");
  return human;
}
export function image(name: string): HTMLImageElement {
  const i = imgCache.get(name);
  if (!i) throw new Error("Image not loaded " + name);
  return i;
}

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

const texCache = new Map<string, THREE.Texture>();
export function canvasTexture(c: HTMLCanvasElement | HTMLImageElement, flipY = true): THREE.Texture {
  const t = new THREE.Texture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.flipY = flipY;
  t.needsUpdate = true;
  return t;
}

/** Shared, size-limited texture (texture-quality setting = max edge). */
export function sharedTexture(key: string, make: () => HTMLCanvasElement | HTMLImageElement): THREE.Texture {
  let t = texCache.get(key);
  if (!t) {
    t = canvasTexture(make());
    t.userData.shared = true;
    texCache.set(key, t);
  }
  return t;
}
export function scaledImage(name: string, max: number, filter?: string): HTMLCanvasElement | HTMLImageElement {
  const img = image(name);
  const k = Math.min(1, max / img.width);
  if (k === 1 && !filter) return img;
  const [c, g] = canvas(Math.round(img.width * k), Math.round(img.height * k));
  if (filter) g.filter = filter;
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
export function disposeSharedTextures() {
  texCache.forEach((t) => t.dispose());
  texCache.clear();
}

/** Frees GPU memory for a subtree (shared textures are kept). */
export function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry && !m.geometry.userData.shared) m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      if (mat.userData.shared) continue;
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture && !v.userData.shared) v.dispose();
      mat.dispose();
    }
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.dispose();
    if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
  });
}
