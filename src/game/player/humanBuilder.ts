import * as THREE from "three";
import { canvas, humanData, image, scaledImage, sharedTexture } from "../../services/assetService";
import type { Appearance, Kit, SkinId } from "../../types";
import { kitTexture, type KitPrint } from "./kit";

export interface Outfit { kit: Kit; print: KitPrint; gk: boolean }
export interface BuildOpts { lod: 0 | 1 | 2; textureSize: number; shadows: boolean; kitSize?: number }

export interface Rig {
  bones: THREE.Bone[];
  index: Record<string, number>;
  parent: number[];
  offset: THREE.Vector3[];
  /** normalisation: rotates the A-pose rest limb into the neutral "arms down" pose */
  norm: THREE.Quaternion[];
  normInv: THREE.Quaternion[];
  restFootY: number;
  hipsRest: THREE.Vector3;
}
export interface BuiltPlayer { root: THREE.Group; rig: Rig; height: number; eyeY: number; triangles: number }

const SKINS: Record<SkinId, [string, number, number, number]> = {
  light: ["skin_light.jpg", 1, 1, 1],
  light2: ["skin_light2.jpg", 1, 1, 1],
  olive: ["skin_light2.jpg", 0.84, 0.75, 0.66],
  tan: ["skin_light.jpg", 0.68, 0.53, 0.43],
  brown: ["skin_dark.jpg", 1.55, 1.45, 1.35],
  dark: ["skin_dark.jpg", 1, 1, 1],
  asian: ["skin_asian.jpg", 0.97, 0.95, 0.93],
};

type V3 = [number, number, number];
interface Vert {
  p: V3; n: V3; s: V3; // position, normal, smoothed position
  uv: [number, number];
  bw: Float32Array; // weight per bone
  f: number;
  band?: boolean; // hem band keeps its own normals
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const noise = (x: number, y: number, z: number) =>
  Math.sin(x * 61 + Math.sin(y * 47) * 2) * 0.5 + Math.sin(y * 83 + z * 37) * 0.3 + Math.sin(z * 71 + x * 29 + y * 19) * 0.2;

/* ---------------------------------------------------------------- morphing */
function morph(app: Appearance) {
  const h = humanData();
  const raw = h.arr<Int16Array>("basePos");
  const k = 1 / h.meta.posScale;
  const p = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) p[i] = raw[i] * k;
  const apply = (name: string, w: number) => {
    if (!w) return;
    const ids = h.arr<Uint16Array>(`t_${name}_i`);
    const d = h.arr<Int16Array>(`t_${name}_d`);
    for (let i = 0; i < ids.length; i++)
      for (let c = 0; c < 3; c++) p[ids[i] * 3 + c] += d[i * 3 + c] * k * w;
  };
  const eth = app.skin === "dark" || app.skin === "brown" ? "african" : app.skin === "asian" ? "asian" : "caucasian";
  apply(eth, app.skin === "brown" ? 0.6 : 1);
  if (app.skin === "brown") apply("caucasian", 0.4);
  apply("muscle", app.muscle);
  apply("lean", 0.2);
  for (const [name, w] of Object.entries(app.morphs)) if (h.meta.targets.includes(name)) apply(name, w);
  return p;
}

/* ---------------------------------------------------------------- geometry helpers */
function geometry(verts: Vert[], idx: number[], colors?: number[]) {
  const n = verts.length;
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  verts.forEach((v, i) => {
    pos.set(v.p, i * 3);
    uv.set(v.uv, i * 2);
    // top four bone influences
    let total = 0;
    const used: number[] = [];
    for (let k = 0; k < 4; k++) {
      let best = -1, bv = 0;
      for (let b = 0; b < v.bw.length; b++) if (v.bw[b] > bv && !used.includes(b)) { bv = v.bw[b]; best = b; }
      if (best < 0) break;
      used.push(best);
      si[i * 4 + k] = best;
      sw[i * 4 + k] = bv;
      total += bv;
    }
    if (!total) { sw[i * 4] = 1; total = 1; }
    for (let k = 0; k < 4; k++) sw[i * 4 + k] /= total;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
  if (colors) g.setAttribute("color", new THREE.Float32BufferAttribute(colors, colors.length / n));
  g.setIndex(idx);
  g.computeVertexNormals();
  // smooth normals across UV seams
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const sum = new Map<string, THREE.Vector3>();
  const keys = verts.map((v) => `${v.band ? "b" : ""}${v.p[0].toFixed(4)},${v.p[1].toFixed(4)},${v.p[2].toFixed(4)}`);
  keys.forEach((key, i) => {
    let s = sum.get(key);
    if (!s) sum.set(key, (s = new THREE.Vector3()));
    s.x += nor.getX(i); s.y += nor.getY(i); s.z += nor.getZ(i);
  });
  keys.forEach((key, i) => {
    const s = sum.get(key)!;
    const l = s.length() || 1;
    nor.setXYZ(i, s.x / l, s.y / l, s.z / l);
  });
  return g;
}

function lerpVert(a: Vert, b: Vert, t: number): Vert {
  const m = (x: V3, y: V3): V3 => [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t];
  const bw = new Float32Array(a.bw.length);
  for (let i = 0; i < bw.length; i++) bw[i] = a.bw[i] + (b.bw[i] - a.bw[i]) * t;
  return { p: m(a.p, b.p), n: m(a.n, b.n), s: m(a.s, b.s), uv: [a.uv[0] + (b.uv[0] - a.uv[0]) * t, a.uv[1] + (b.uv[1] - a.uv[1]) * t], bw, f: 0 };
}

/** Keeps the part of the mesh where field > 0, cutting triangles exactly on the hem. */
function clip(verts: Vert[], tris: ArrayLike<number>, field: (v: Vert, i: number) => number) {
  const f = verts.map(field);
  const out: Vert[] = [], idx: number[] = [], cuts: [number, number][] = [];
  const map = new Map<number, number>(), edges = new Map<number, number>();
  const keep = (i: number) => {
    let r = map.get(i);
    if (r === undefined) { r = out.push({ ...verts[i], f: f[i] }) - 1; map.set(i, r); }
    return r;
  };
  const cut = (i: number, j: number) => {
    const a = Math.min(i, j), b = Math.max(i, j), key = a * 65536 + b;
    let r = edges.get(key);
    if (r === undefined) { r = out.push(lerpVert(verts[a], verts[b], f[a] / (f[a] - f[b]))) - 1; edges.set(key, r); }
    return r;
  };
  for (let t = 0; t < tris.length; t += 3) {
    const tri = [tris[t], tris[t + 1], tris[t + 2]];
    const inside = tri.map((i) => f[i] > 0);
    if (!inside[0] && !inside[1] && !inside[2]) continue;
    const poly: number[] = [], made: number[] = [];
    for (let k = 0; k < 3; k++) {
      const a = tri[k], b = tri[(k + 1) % 3];
      if (inside[k]) poly.push(keep(a));
      if (inside[k] !== inside[(k + 1) % 3]) { const c = cut(a, b); poly.push(c); made.push(c); }
    }
    for (let k = 1; k < poly.length - 1; k++) idx.push(poly[0], poly[k], poly[k + 1]);
    if (made.length === 2) cuts.push([made[0], made[1]]);
  }
  return { verts: out, idx, cuts };
}

let adjCache: { verts: Uint16Array; start: Uint32Array; list: Uint16Array } | null = null;
function adjacency(nBase: number) {
  if (adjCache) return adjCache;
  const h = humanData();
  const src = h.arr<Uint16Array>("bodySrc"), idx = h.arr<Uint16Array>("bodyIdx0");
  const sets: (Set<number> | undefined)[] = new Array(nBase);
  for (let t = 0; t < idx.length; t += 3) {
    const s = [src[idx[t]], src[idx[t + 1]], src[idx[t + 2]]];
    for (let k = 0; k < 3; k++) (sets[s[k]] ||= new Set()).add(s[(k + 1) % 3]).add(s[(k + 2) % 3]);
  }
  const verts: number[] = [], start: number[] = [0], list: number[] = [];
  sets.forEach((set, v) => {
    if (!set) return;
    verts.push(v);
    set.forEach((u) => list.push(u));
    start.push(list.length);
  });
  adjCache = { verts: Uint16Array.from(verts), start: Uint32Array.from(start), list: Uint16Array.from(list) };
  return adjCache;
}

/* ---------------------------------------------------------------- textures */
function hairTexture(file: string, color: string, size: number) {
  return sharedTexture(`hair:${file}:${color}:${size}`, () => {
    const img = image(file);
    const s = Math.min(size, img.width);
    const [c, g] = canvas(s, s);
    g.drawImage(img, 0, 0, s, s);
    const d = g.getImageData(0, 0, s, s);
    let sum = 0, n = 0;
    for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] > 128) { sum += d.data[i] + d.data[i + 1] + d.data[i + 2]; n++; }
    const mean = sum / (3 * n || 1) || 40;
    const col = new THREE.Color(color).convertLinearToSRGB();
    for (let i = 0; i < d.data.length; i += 4) {
      const l = (d.data[i] + d.data[i + 1] + d.data[i + 2]) / 3 / mean;
      const k = 0.35 + l * 0.65;
      d.data[i] = Math.min(255, col.r * 255 * k);
      d.data[i + 1] = Math.min(255, col.g * 255 * k);
      d.data[i + 2] = Math.min(255, col.b * 255 * k);
    }
    g.putImageData(d, 0, 0);
    return c;
  });
}

/** Recolours the unbranded upper: laces, mesh and stitching come from the CC0 photo texture. */
function bootTexture(color: string, size: number) {
  return sharedTexture(`boot:${color}:${size}`, () => {
    const [c, g] = canvas(size, size);
    g.drawImage(image("boot.webp"), 0, 0, size, size);
    const d = g.getImageData(0, 0, size, size);
    const col = new THREE.Color(color).convertLinearToSRGB();
    const soleRows = size * 0.245;
    for (let i = 0; i < d.data.length; i += 4) {
      const y = Math.floor(i / 4 / size);
      const l = (d.data[i] * 0.3 + d.data[i + 1] * 0.59 + d.data[i + 2] * 0.11) / 255;
      if (y < soleRows) { d.data[i] = d.data[i + 1] = d.data[i + 2] = l * 150; continue; }
      if (l > 0.55) { d.data[i] = d.data[i + 1] = d.data[i + 2] = 90 + l * 160; continue; } // pale side panels
      const k = 0.35 + l * 2.6;
      d.data[i] = Math.min(255, col.r * 255 * k + l * 30);
      d.data[i + 1] = Math.min(255, col.g * 255 * k + l * 30);
      d.data[i + 2] = Math.min(255, col.b * 255 * k + l * 30);
    }
    g.putImageData(d, 0, 0);
    return c;
  });
}

let grain: THREE.Texture | null = null;
function grainTexture() {
  if (grain) return grain;
  const [c, g] = canvas(128, 128);
  g.fillStyle = "#222";
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 5200; i++) {
    const v = 150 + ((i * 97) % 105);
    g.strokeStyle = `rgb(${v},${v},${v})`;
    const x = (i * 53.7) % 128, y = (i * 91.3 + (i % 7) * 11) % 128;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + ((i % 5) - 2) * 0.6, y + 1.8);
    g.stroke();
  }
  grain = new THREE.CanvasTexture(c);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.userData.shared = true;
  return grain;
}

/* ---------------------------------------------------------------- builder */
export function buildPlayer(app: Appearance, outfit: Outfit, opts: BuildOpts): BuiltPlayer {
  const h = humanData();
  const meta = h.meta;
  const P = morph(app); // decimetres, full base mesh incl. helpers
  const bodySrc = h.arr<Uint16Array>("bodySrc");
  const bodyUv = h.arr<Uint16Array>("bodyUv");
  const lm = (name: string, arr = P): V3 => {
    const ids = meta.landmarks[name];
    const o: V3 = [0, 0, 0];
    for (const i of ids) for (let c = 0; c < 3; c++) o[c] += arr[i * 3 + c] / ids.length;
    return o;
  };

  // --- fit proxies in source units, then convert everything to metres
  const fitProxy = (name: string) => {
    const bi = h.arr<Uint16Array>(name + "_bi"), bw = h.arr<Float32Array>(name + "_bw");
    const sc = meta.proxies[name].scales;
    const axis = (["x", "y", "z"] as const).map((a, c) => {
      const s = sc[a];
      return s ? Math.abs(P[s[0] * 3 + c] - P[s[1] * 3 + c]) / s[2] : 1;
    });
    const n = bi.length / 3;
    const out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++)
      for (let c = 0; c < 3; c++) {
        let v = bw[i * 6 + 3 + c] * axis[c];
        for (let k = 0; k < 3; k++) v += bw[i * 6 + k] * P[bi[i * 3 + k] * 3 + c];
        out[i * 3 + c] = v;
      }
    return out;
  };
  const shoesRaw = fitProxy("shoes");
  let shoeMin = Infinity, top = -Infinity;
  for (let i = 1; i < shoesRaw.length; i += 3) shoeMin = Math.min(shoeMin, shoesRaw[i]);
  for (let i = 0; i < bodySrc.length; i++) top = Math.max(top, P[bodySrc[i] * 3 + 1]);
  const S = (app.height - 0.008) / (top - shoeMin);
  const toM = (x: number, y: number, z: number): V3 => [x * S, (y - shoeMin) * S + 0.008, z * S];
  const toMv = (v: V3) => toM(v[0], v[1], v[2]);

  // --- skeleton
  const heads = meta.bones.map((b) => {
    const o: V3 = [0, 0, 0];
    for (const i of b.joint) for (let c = 0; c < 3; c++) o[c] += P[i * 3 + c] / b.joint.length;
    return new THREE.Vector3(...toMv(o));
  });
  const index: Record<string, number> = {};
  meta.bones.forEach((b, i) => (index[b.name] = i));
  const NB = meta.bones.length;
  const J = (n: string) => heads[index[n]];

  // --- base vertex data
  const skinI = h.arr<Uint8Array>("skinIndex"), skinW = h.arr<Uint8Array>("skinWeight");
  const nBase = P.length / 3;
  const lod0 = h.arr<Uint16Array>("bodyIdx0");
  const normals = new Float32Array(nBase * 3);
  {
    for (let t = 0; t < lod0.length; t += 3) {
      const i0 = bodySrc[lod0[t]] * 3, i1 = bodySrc[lod0[t + 1]] * 3, i2 = bodySrc[lod0[t + 2]] * 3;
      const ax = P[i0] - P[i1], ay = P[i0 + 1] - P[i1 + 1], az = P[i0 + 2] - P[i1 + 2];
      const cx = P[i2] - P[i1], cy = P[i2 + 1] - P[i1 + 1], cz = P[i2 + 2] - P[i1 + 2];
      const nx = cy * az - cz * ay, ny = cz * ax - cx * az, nz = cx * ay - cy * ax;
      for (const i of [i0, i1, i2]) { normals[i] += nx; normals[i + 1] += ny; normals[i + 2] += nz; }
    }
  }
  // Laplacian-smoothed copy: cloth hangs over muscles instead of shrink-wrapping them.
  const { verts: av, start, list } = adjacency(nBase);
  let sm = Float32Array.from(P), next = Float32Array.from(P);
  for (let it = 0; it < 34; it++) {
    for (let k = 0; k < av.length; k++) {
      const v = av[k] * 3, from = start[k], to = start[k + 1];
      let x = 0, y = 0, z = 0;
      for (let j = from; j < to; j++) { const u = list[j] * 3; x += sm[u]; y += sm[u + 1]; z += sm[u + 2]; }
      const n = to - from;
      next[v] = x / n; next[v + 1] = y / n; next[v + 2] = z / n;
    }
    [sm, next] = [next, sm];
  }

  const lodIdx = h.arr<Uint16Array>("bodyIdx" + opts.lod);
  const remap = new Map<number, number>();
  const verts: Vert[] = [];
  const tris: number[] = [];
  for (let i = 0; i < lodIdx.length; i++) {
    const r = lodIdx[i];
    let v = remap.get(r);
    if (v === undefined) {
      const s = bodySrc[r];
      const bw = new Float32Array(NB);
      for (let k = 0; k < 4; k++) if (skinW[s * 4 + k]) bw[skinI[s * 4 + k]] += skinW[s * 4 + k] / 255;
      const l = Math.hypot(normals[s * 3], normals[s * 3 + 1], normals[s * 3 + 2]) || 1;
      v = verts.push({
        p: toM(P[s * 3], P[s * 3 + 1], P[s * 3 + 2]),
        s: toM(sm[s * 3], sm[s * 3 + 1], sm[s * 3 + 2]),
        n: [normals[s * 3] / l, normals[s * 3 + 1] / l, normals[s * 3 + 2] / l],
        uv: [bodyUv[r * 2] / 65535, bodyUv[r * 2 + 1] / 65535],
        bw,
        f: 0,
      }) - 1;
      remap.set(r, v);
    }
    tris.push(v);
  }

  // --- landmarks in metres
  const mouth = toMv(lm("mouth"));
  const eyeL = toMv(lm("l-eye")), eyeR = toMv(lm("r-eye"));
  const eyeY = (eyeL[1] + eyeR[1]) / 2;
  const headC = toMv(lm("head"));
  const hipY = J("thighL").y, kneeY = J("shinL").y, ankleY = J("footL").y, neck = J("neck");
  const hemY = hipY + 0.0, waistY = hipY + 0.065, shortsBottom = kneeY + 0.085;
  const sockTop = kneeY - 0.05, sockBottom = ankleY - 0.03;

  const sideOf = (v: Vert) => (v.p[0] >= 0 ? "L" : "R");
  const armWeight = (v: Vert) => {
    const s = sideOf(v);
    return v.bw[index["upperArm" + s]] + v.bw[index["foreArm" + s]] + v.bw[index["hand" + s]] + v.bw[index["fingers" + s]];
  };
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
  const armT = (v: Vert) => {
    const s = sideOf(v);
    const a = J("upperArm" + s), b = J("foreArm" + s);
    tmpB.subVectors(b, a);
    return tmpA.fromArray(v.p).sub(a).dot(tmpB) / tmpB.lengthSq();
  };
  const wristDist = (v: Vert) => {
    const s = sideOf(v);
    const e = J("foreArm" + s), w = J("hand" + s);
    tmpB.subVectors(w, e).normalize();
    return tmpA.fromArray(v.p).sub(w).dot(tmpB); // positive beyond the wrist
  };
  const gk = outfit.gk;
  const shirtF = (v: Vert) => {
    if (armWeight(v) > 0.5) {
      if (gk) return -wristDist(v) - 0.005;
      return (0.66 - armT(v)) * J("upperArm" + sideOf(v)).distanceTo(J("foreArm" + sideOf(v)));
    }
    // a tilted plane gives a clean crew-neck line: lower at the front than the nape
    const collar = neck.y + 0.012 - (v.p[2] - neck.z) * 0.36;
    return Math.min(collar - v.p[1], v.p[1] - hemY);
  };
  const shortsF = (v: Vert) => (armWeight(v) > 0.5 ? -1 : Math.min(v.p[1] - shortsBottom, waistY - v.p[1]));
  const socksF = (v: Vert) => (armWeight(v) > 0.5 ? -1 : Math.min(sockTop - v.p[1], v.p[1] - sockBottom));
  const gloveF = (v: Vert) => (armWeight(v) > 0.5 ? wristDist(v) + 0.025 : -1);

  // --- skeleton objects
  const bones = meta.bones.map((b) => {
    const bone = new THREE.Bone();
    bone.name = b.name;
    return bone;
  });
  const offsets = meta.bones.map((b, i) => (b.parent < 0 ? heads[i].clone() : heads[i].clone().sub(heads[b.parent])));
  meta.bones.forEach((b, i) => {
    bones[i].position.copy(offsets[i]);
    if (b.parent >= 0) bones[b.parent].add(bones[i]);
  });
  const root = new THREE.Group();
  root.add(bones[0]);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const bounds = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.2);
  let triangles = 0;
  const add = (g: THREE.BufferGeometry, mat: THREE.Material, cast = true) => {
    const mesh = new THREE.SkinnedMesh(g, mat);
    g.boundingSphere = bounds.clone();
    mesh.boundingSphere = bounds.clone();
    mesh.castShadow = opts.shadows && cast;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = opts.shadows;
    mesh.bind(skeleton, new THREE.Matrix4());
    root.add(mesh);
    triangles += (g.index?.count ?? 0) / 3;
    return mesh;
  };

  /* ---- skin (hidden where fully covered) ---- */
  const covered = verts.map((v) => Math.max(shirtF(v), shortsF(v), socksF(v), v.p[1] < ankleY + 0.005 ? 1 : -1, gk ? gloveF(v) : -1));
  const skinTris: number[] = [];
  for (let t = 0; t < tris.length; t += 3)
    if (!(covered[tris[t]] > 0.018 && covered[tris[t + 1]] > 0.018 && covered[tris[t + 2]] > 0.018)) skinTris.push(tris[t], tris[t + 1], tris[t + 2]);
  const skinDef = SKINS[app.skin];
  const skinSize = Math.min(opts.textureSize, 2048);
  const skinTex = sharedTexture(`skin:${skinDef[0]}:${skinSize}`, () => scaledImage(skinDef[0], skinSize));
  const skinMat = new THREE.MeshStandardMaterial({
    map: skinTex,
    roughness: 0.56,
    metalness: 0,
  });
  skinMat.color.setRGB(skinDef[1], skinDef[2], skinDef[3]);
  add(geometry(verts, skinTris), skinMat);

  /* ---- kit ---- */
  const kitVerts: Vert[] = [], kitIdx: number[] = [];
  type Region = "shirt" | "shorts" | "socks" | "glove";
  const axisOf = (region: Region, v: Vert, arm: boolean): [THREE.Vector3, THREE.Vector3] => {
    const s = sideOf(v);
    if (arm) return [J("upperArm" + s), J("foreArm" + s)];
    if (region === "shorts") return [J("thigh" + s), J("shin" + s)];
    return [J("shin" + s), J("foot" + s)];
  };
  const Z = new THREE.Vector3(0, 0, 1);
  const angleAround = (p: V3, a: THREE.Vector3, b: THREE.Vector3, side: number) => {
    const axis = tmpB.subVectors(b, a).normalize();
    const rel = tmpA.fromArray(p).sub(a);
    rel.addScaledVector(axis, -rel.dot(axis));
    const fwd = Z.clone().addScaledVector(axis, -axis.z).normalize();
    const out = new THREE.Vector3().crossVectors(fwd, axis).normalize();
    if (out.x * side < 0) out.negate();
    const t = Math.atan2(rel.dot(out), rel.dot(fwd)) / (Math.PI * 2);
    return t < 0 ? t + 1 : t;
  };
  const atlasUv = (x: number, y: number): [number, number] => [x / 1024, 1 - y / 1024];

  const cloth = (region: Region, field: (v: Vert) => number) => {
    const c = clip(verts, tris, field);
    const skinPos = c.verts.map((v) => v.p);
    // drape
    const placed = c.verts.map((v): Vert => {
      const arm = armWeight(v) > 0.5;
      let off = 0.009, blend = 0.85;
      if (region === "shirt") {
        if (arm) { off = 0.009 + (gk ? 0 : smooth(0.3, 0.65, armT(v)) * 0.006); blend = 0.6; }
        else off = 0.014 + smooth(neck.y - 0.2, hemY, v.p[1]) * 0.012;
        const edge = smooth(0.0, 0.07, neck.y + 0.012 - (v.p[2] - neck.z) * 0.36 - v.p[1]);
        if (!arm) { blend = 0.96 * edge; off = 0.0075 + (off - 0.0075) * edge; }
      } else if (region === "shorts") off = 0.006 + 0.008 * smooth(waistY, waistY - 0.1, v.p[1]);
      else if (region === "socks") { off = 0.0045; blend = 0.35; }
      else { off = 0.007; blend = 0.2; }
      blend *= smooth(0, 0.05, v.f); // no smoothing at openings, so hems stay straight
      let px = v.p[0] + (v.s[0] - v.p[0]) * blend + v.n[0] * off;
      let py = v.p[1] + (v.s[1] - v.p[1]) * blend + v.n[1] * off;
      let pz = v.p[2] + (v.s[2] - v.p[2]) * blend + v.n[2] * off;
      if (region === "shirt" || region === "shorts") {
        const w = noise(v.p[0], v.p[1] * (arm ? 2.5 : 1.2), v.p[2]) * (region === "shirt" ? 0.0035 : 0.003) * smooth(0, 0.04, v.f);
        px += v.n[0] * w; py += v.n[1] * w; pz += v.n[2] * w;
      }
      if (region === "shorts") {
        const s = sideOf(v) === "L" ? 1 : -1;
        const [a, b] = axisOf("shorts", v, false);
        const k = smooth(hipY - 0.02, shortsBottom, v.p[1]);
        const t = clamp01((a.y - v.p[1]) / (a.y - b.y));
        const cx = a.x + (b.x - a.x) * t, cz = a.z + (b.z - a.z) * t;
        let dx = v.p[0] - cx, dz = v.p[2] - cz;
        const l = Math.hypot(dx, dz) || 1;
        dx /= l; dz /= l;
        const inner = 0.1 + 0.9 * smooth(-0.8, 0.1, dx * s);
        px += dx * 0.02 * k * inner;
        pz += dz * 0.022 * k;
      }
      // never let the cloth sink into the body
      // crotch and navel cavities have inward-facing normals: skip the push-out there
      const hollow = v.n[2] > -0.2 && ((region === "shorts" && Math.abs(v.p[0]) < 0.06) || (region === "shirt" && !arm && Math.abs(v.p[0]) < 0.04 && v.p[1] < hemY + 0.24));
      const d = hollow ? 1 : (px - v.p[0]) * v.n[0] + (py - v.p[1]) * v.n[1] + (pz - v.p[2]) * v.n[2];
      if (region === "shorts" && Math.abs(v.p[0]) < 0.1 && v.p[1] > hipY - 0.12) {
        // hang flat across the front like woven fabric
        const limit = J("thighL").z + 0.098;
        if (pz > limit) pz = limit;
      }
      const min = region === "socks" ? 0.0035 : region === "shirt" ? (arm ? 0.007 : 0.006) : 0.006;
      if (d < min) { px += v.n[0] * (min - d); py += v.n[1] * (min - d); pz += v.n[2] * (min - d); }
      return { ...v, p: [px, py, pz] };
    });

    const map = new Map<string, number>();
    const emit = (i: number, front: boolean, arm: boolean, wrap: number) => {
      const key = `${i}:${front ? 1 : 0}:${arm ? 1 : 0}:${wrap}`;
      let r = map.get(key);
      if (r !== undefined) return r;
      const v = c.verts[i];
      let uv: [number, number];
      const side = sideOf(v) === "L" ? 1 : -1;
      if (region === "shirt" && !arm) {
        const u = clamp01(front ? 0.5 + v.p[0] / 0.46 : 0.5 - v.p[0] / 0.46);
        const t = clamp01((v.p[1] - hemY) / (neck.y + 0.03 - hemY));
        uv = atlasUv((front ? 0 : 512) + u * 512, (1 - t) * 512);
      } else if (region === "glove") {
        uv = atlasUv(512 + 8 + clamp01(v.p[2] * 6 + 0.5) * 240, 768 + 8 + clamp01((wristDist(v) + 0.03) * 4) * 240);
      } else {
        const [a, b] = axisOf(region, v, arm);
        let u = angleAround(v.p, a, b, side);
        if (wrap && u < 0.5) u = 1;
        if (region === "shorts" && side < 0) u = 1 - u; // keep print un-mirrored on the right leg
        if (region === "shirt") uv = atlasUv(u * 512, 512 + clamp01(armT(v) / (gk ? 1.95 : 0.67)) * 255);
        else if (region === "shorts") {
          const t = clamp01((waistY - v.p[1]) / (waistY - shortsBottom));
          uv = atlasUv(512 + (side > 0 ? 0 : 256) + u * 255, 512 + t * 255);
        } else {
          const t = clamp01((sockTop - v.p[1]) / (sockTop - sockBottom));
          uv = atlasUv(u * 511, 769 + t * 254);
        }
      }
      r = kitVerts.push({ ...placed[i], uv }) - 1;
      map.set(key, r);
      return r;
    };
    const triInfo = (ids: number[]) => {
      let nz = 0, arms = 0;
      for (const i of ids) { nz += c.verts[i].n[2]; arms += armWeight(c.verts[i]) > 0.5 ? 1 : 0; }
      const arm = region === "shirt" && arms >= 2;
      let wrap = 0;
      if (region !== "glove" && (arm || region !== "shirt")) {
        const us = ids.map((i) => {
          const v = c.verts[i];
          const [a, b] = axisOf(region, v, arm);
          return angleAround(v.p, a, b, sideOf(v) === "L" ? 1 : -1);
        });
        wrap = Math.max(...us) - Math.min(...us) > 0.5 ? 1 : 0;
      }
      return { front: nz >= 0, arm, wrap };
    };
    for (let t = 0; t < c.idx.length; t += 3) {
      const ids = [c.idx[t], c.idx[t + 1], c.idx[t + 2]];
      const { front, arm, wrap } = triInfo(ids);
      for (const i of ids) kitIdx.push(emit(i, front, arm, wrap));
    }
    // hem band so openings have thickness (separate vertices: a crisp edge, no shading bleed)
    for (const [i, j] of c.cuts) {
      const { front, arm, wrap } = triInfo([i, j, j]);
      const a = emit(i, front, arm, wrap), b = emit(j, front, arm, wrap);
      const copy = (k: number, p: V3) => kitVerts.push({ ...kitVerts[k], p, band: true }) - 1;
      const inner = (k: number, src: number) => {
        const v = c.verts[src], o = kitVerts[k].p;
        const t = 0.6; // turn the edge most of the way back towards the skin
        return copy(k, [0, 1, 2].map((q) => o[q] + (skinPos[src][q] + v.n[q] * 0.0025 - o[q]) * t) as V3);
      };
      const a1 = copy(a, kitVerts[a].p), b1 = copy(b, kitVerts[b].p);
      const a2 = inner(a, i), b2 = inner(b, j);
      kitIdx.push(a1, b1, b2, a1, b2, a2);
    }
  };
  cloth("shirt", shirtF);
  cloth("shorts", shortsF);
  cloth("socks", socksF);
  if (gk) cloth("glove", gloveF);
  const kitSize = opts.kitSize ?? (opts.lod === 0 ? Math.min(2048, Math.max(1024, opts.textureSize)) : opts.lod === 1 ? Math.min(1024, opts.textureSize) : 512);
  const kitMat = new THREE.MeshStandardMaterial({
    map: kitTexture(outfit.kit, outfit.print, kitSize),
    roughness: 0.82,
    side: THREE.DoubleSide,
  });
  add(geometry(kitVerts, kitIdx), kitMat);

  /* ---- generic proxy mesh ---- */
  const proxyMesh = (name: string, mat: THREE.Material, inflate = 0, keepBelow?: number) => {
    const fitted = fitProxy(name);
    const src = h.arr<Uint16Array>(name + "_src"), uv = h.arr<Uint16Array>(name + "_uv");
    const idx = h.arr<Uint16Array>(name + "_idx");
    const bi = h.arr<Uint16Array>(name + "_bi"), bw = h.arr<Float32Array>(name + "_bw");
    const vs: Vert[] = [];
    for (let r = 0; r < src.length; r++) {
      const i = src[r];
      const w = new Float32Array(NB);
      for (let k = 0; k < 3; k++) {
        const b = bi[i * 3 + k], f = Math.abs(bw[i * 6 + k]);
        for (let q = 0; q < 4; q++) if (skinW[b * 4 + q]) w[skinI[b * 4 + q]] += (f * skinW[b * 4 + q]) / 255;
      }
      const p = toM(fitted[i * 3], fitted[i * 3 + 1], fitted[i * 3 + 2]);
      vs.push({ p, n: [0, 0, 0], s: p, uv: [uv[r * 2] / 65535, uv[r * 2 + 1] / 65535], bw: w, f: 0 });
    }
    const cut = keepBelow === undefined ? null : clip(vs, idx, (v) => keepBelow - v.p[1]);
    if (cut) vs.splice(0, vs.length, ...cut.verts);
    const g = geometry(vs, cut ? cut.idx : Array.from(idx));
    if (inflate) {
      const pos = g.attributes.position as THREE.BufferAttribute, nor = g.attributes.normal;
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) + nor.getX(i) * inflate, pos.getY(i) + nor.getY(i) * inflate, pos.getZ(i) + nor.getZ(i) * inflate);
    }
    return add(g, mat);
  };

  /* ---- boots with studs ---- */
  const trim = new THREE.Color("#f4f4f4");
  if (new THREE.Color(app.boots).getHSL({ h: 0, s: 0, l: 0 }).l > 0.8) trim.set("#1b1d22");
  const bootMat = new THREE.MeshStandardMaterial({ map: bootTexture(app.boots, opts.lod === 0 ? 1024 : 256), roughness: 0.36, metalness: 0.12 });
  proxyMesh("shoes", bootMat, 0.002, ankleY + 0.012);
  const studMat = opts.lod === 0 ? new THREE.MeshStandardMaterial({ color: trim, roughness: 0.3, metalness: 0.5 }) : null;
  if (opts.lod === 0) {
    const stud = new THREE.CylinderGeometry(0.006, 0.0045, 0.012, 6);
    const vs: Vert[] = [], idx: number[] = [];
    for (const s of ["L", "R"]) {
      const foot = J("foot" + s), toe = J("toe" + s);
      const spots = [[-0.022, foot.z - 0.035], [0.022, foot.z - 0.035], [-0.03, toe.z - 0.01], [0.03, toe.z - 0.01], [-0.018, toe.z + 0.04], [0.018, toe.z + 0.04]];
      for (const [dx, z] of spots) {
        const base = vs.length;
        const pos = stud.attributes.position;
        const bw = new Float32Array(NB);
        bw[index[(z > foot.z + 0.07 ? "toe" : "foot") + s]] = 1;
        for (let i = 0; i < pos.count; i++) {
          const p: V3 = [pos.getX(i) + toe.x + dx, pos.getY(i) + 0.009, pos.getZ(i) + z];
          vs.push({ p, n: [0, 0, 0], s: p, uv: [0, 0], bw, f: 0 });
        }
        for (let i = 0; i < stud.index!.count; i++) idx.push(base + stud.index!.getX(i));
      }
    }
    stud.dispose();
    const g = geometry(vs, idx);
    add(g, studMat!, false);
  }

  /* ---- face ---- */
  if (opts.lod < 2) {
    const eyeTex = sharedTexture("eye:" + app.eyes, () => image(`eye_${app.eyes}.webp`));
    proxyMesh("eyes", new THREE.MeshStandardMaterial({ map: eyeTex, roughness: 0.12, alphaTest: 0.3, color: 0xd8d4d0 }));
  }
  const browName = "brow" + app.brow;
  const browMat = new THREE.MeshStandardMaterial({
    map: hairTexture(browName + ".webp", app.hairColor === "#d8b56a" ? "#8a6a3c" : "#1d130c", 512),
    transparent: true, depthWrite: false, roughness: 0.9,
  });
  proxyMesh(browName, browMat, 0.0008).castShadow = false;
  if (opts.lod === 0) {
    proxyMesh("lashes", new THREE.MeshStandardMaterial({
      map: sharedTexture("lashes", () => image("lashes.webp")), color: 0x14100e, transparent: true, depthWrite: false, alphaTest: 0.25,
    }));
  }

  /* ---- hair ---- */
  const shell = (field: (v: Vert) => number, soft: number, offset: number, opacity: number, repeat: number) => {
    const c = clip(verts, tris, (v) => (v.bw[index.head] + v.bw[index.neck] > 0.55 ? field(v) : -1));
    const col: number[] = [];
    const color = new THREE.Color(app.hairColor);
    const vs = c.verts.map((v) => {
      col.push(color.r, color.g, color.b, opacity * clamp01(v.f / soft));
      return { ...v, p: [v.p[0] + v.n[0] * offset, v.p[1] + v.n[1] * offset, v.p[2] + v.n[2] * offset] as V3, uv: [v.uv[0] * repeat, v.uv[1] * repeat] as [number, number] };
    });
    if (!c.idx.length) return;
    add(geometry(vs, c.idx, col), new THREE.MeshStandardMaterial({
      vertexColors: true, alphaMap: grainTexture(), transparent: true, depthWrite: false, roughness: 0.95,
    }), false);
  };
  const scalp = (v: Vert) => {
    const dz = v.p[2] - headC[2];
    const front = smooth(0.0, 0.09, dz), back = smooth(0.0, -0.07, dz);
    let line = eyeY + 0.03 + front * 0.038 - back * 0.065;
    // keep the ears clear
    if (Math.abs(v.p[0]) > 0.062 && Math.abs(dz - 0.005) < 0.035) line = Math.max(line, eyeY + 0.038);
    return v.p[1] - line;
  };
  if (app.hair === "buzz") shell(scalp, 0.012, 0.0025, 0.95, 22);
  else if (app.hair === "fade") {
    shell(scalp, 0.075, 0.0022, 0.92, 24);
    shell((v) => v.p[1] - (eyeY + 0.075), 0.02, 0.004, 0.98, 18);
    shell((v) => v.p[1] - (eyeY + 0.092), 0.025, 0.0065, 0.9, 16);
  } else if (app.hair !== "bald") {
    shell(scalp, 0.02, 0.0016, 0.75, 24);
    const name = "hair_" + app.hair;
    const tex = hairTexture(name + ".webp", app.hairColor, opts.lod === 0 ? 1024 : 512);
    proxyMesh(name, new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.62 }), 0.001);
  }
  if (app.beard) {
    const beard = (v: Vert) => {
      const x = Math.abs(v.p[0]), y = v.p[1] - mouth[1];
      const lips = Math.hypot(x / 0.03, y / 0.014);
      const upper = 0.018 + smooth(0.035, 0.07, x) * 0.028; // rises toward sideburns
      return Math.min(upper - y, y + 0.068, (v.p[2] - (headC[2] + 0.012)) * 1.2, (lips - 1) * 0.015);
    };
    if (app.beard === 1) shell(beard, 0.014, 0.0012, 0.55, 30);
    else {
      shell(beard, 0.012, 0.0014, 0.95, 26);
      if (opts.lod === 0) { shell(beard, 0.016, 0.0035, 0.8, 21); shell(beard, 0.022, 0.0055, 0.55, 17); }
      else shell(beard, 0.016, 0.0035, 0.8, 21);
    }
  }

  // --- animation rig data
  const norm = meta.bones.map(() => new THREE.Quaternion());
  const dirFix = (bone: string, from: THREE.Vector3, to: THREE.Vector3, target: V3) => {
    norm[index[bone]].setFromUnitVectors(to.clone().sub(from).normalize(), new THREE.Vector3(...target).normalize());
  };
  for (const s of ["L", "R"]) {
    const k = s === "L" ? 1 : -1;
    dirFix("upperArm" + s, J("upperArm" + s), J("foreArm" + s), [0.13 * k, -1, 0]);
    dirFix("foreArm" + s, J("foreArm" + s), J("hand" + s), [0.09 * k, -1, 0.04]);
    norm[index["hand" + s]].copy(norm[index["foreArm" + s]]);
    norm[index["fingers" + s]].copy(norm[index["foreArm" + s]]);
    dirFix("thigh" + s, J("thigh" + s), J("shin" + s), [0.02 * k, -1, 0]);
    dirFix("shin" + s, J("shin" + s), J("foot" + s), [0.01 * k, -1, -0.02]);
  }
  const rig: Rig = {
    bones,
    index,
    parent: meta.bones.map((b) => b.parent),
    offset: offsets,
    norm,
    normInv: norm.map((q) => q.clone().invert()),
    restFootY: J("footL").y,
    hipsRest: heads[0].clone(),
  };
    return { root, rig, height: app.height, eyeY, triangles };
}
