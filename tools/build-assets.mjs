/**
 * Offline asset pipeline: converts CC0 MakeHuman source data into the compact
 * runtime package used by the game (src/assets/generated).
 *
 * Usage: node tools/build-assets.mjs <sourceDir>
 *   <sourceDir> must contain base.obj, default.mhskel, weights.mhw and the
 *   unzipped "makehuman_system_assets_cc0" pack in ./mh  (see docs/ASSETS.md)
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { MeshoptSimplifier } from "meshoptimizer";

const SRC = process.argv[2] || "/tmp";
const OUT = path.resolve("src/assets/generated");
fs.mkdirSync(OUT, { recursive: true });
const RAW = "https://raw.githubusercontent.com/makehumancommunity/makehuman/master/makehuman/data";
const read = (p) => fs.readFileSync(path.join(SRC, p), "utf8");

/* ---------------- OBJ ---------------- */
function parseObj(text) {
  const v = [], vt = [], faces = [];
  let group = "";
  for (const line of text.split("\n")) {
    const p = line.trim().split(/\s+/);
    if (p[0] === "v") v.push([+p[1], +p[2], +p[3]]);
    else if (p[0] === "vt") vt.push([+p[1], +p[2]]);
    else if (p[0] === "g") group = p[1];
    else if (p[0] === "f")
      faces.push({ group, c: p.slice(1).map((s) => { const [a, b] = s.split("/"); return [+a - 1, b ? +b - 1 : 0]; }) });
  }
  return { v, vt, faces };
}

/** Triangulate and weld (position,uv) pairs into render vertices. */
function toRender(obj, keep = () => true) {
  const map = new Map(), src = [], uv = [], idx = [];
  const get = ([vi, ti]) => {
    const k = vi + "/" + ti;
    let r = map.get(k);
    if (r === undefined) {
      r = src.length;
      map.set(k, r);
      src.push(vi);
      const t = obj.vt[ti] || [0, 0];
      uv.push(t[0], t[1]);
    }
    return r;
  };
  for (const f of obj.faces) {
    if (!keep(f)) continue;
    const c = f.c.map(get);
    for (let i = 1; i < c.length - 1; i++) idx.push(c[0], c[i], c[i + 1]);
  }
  return { src, uv, idx };
}

/* ---------------- binary package ---------------- */
const chunks = [];
const header = { arrays: {}, meta: {} };
let offset = 0;
function put(name, arr) {
  const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
  const pad = (4 - (buf.length % 4)) % 4;
  header.arrays[name] = { type: arr.constructor.name, offset, length: arr.length };
  chunks.push(buf, Buffer.alloc(pad));
  offset += buf.length + pad;
}
const uvQ = (uv) => Uint16Array.from(uv, (x) => Math.round(Math.min(1, Math.max(0, x)) * 65535));
const POS_SCALE = 2500; // decimetres -> int16

const base = parseObj(read("base.obj"));
put("basePos", Int16Array.from(base.v.flat(), (x) => Math.round(x * POS_SCALE)));
header.meta.posScale = POS_SCALE;

const body = toRender(base, (f) => f.group === "body");
put("bodySrc", Uint16Array.from(body.src));
put("bodyUv", uvQ(body.uv));
put("bodyIdx0", Uint16Array.from(body.idx));

/* LODs: meshoptimizer keeps original vertices, so skinning/morphs still apply. */
await MeshoptSimplifier.ready;
const positions = new Float32Array(body.src.flatMap((i) => base.v[i]));
for (const [lod, ratio, err] of [[1, 0.3, 0.02], [2, 0.11, 0.05]]) {
  const [ind] = MeshoptSimplifier.simplify(Uint32Array.from(body.idx), positions, 3, Math.floor((body.idx.length * ratio) / 3) * 3, err);
  put("bodyIdx" + lod, Uint16Array.from(ind));
  header.meta["lod" + lod + "Tris"] = ind.length / 3;
}

/* ---------------- skeleton & weights ---------------- */
const skel = JSON.parse(read("default.mhskel"));
const BONES = [
  ["hips", null], ["spine", "hips"], ["spine2", "spine"], ["chest", "spine2"], ["neck", "chest"], ["head", "neck"],
  ...["L", "R"].flatMap((s) => [
    ["clav" + s, "chest"], ["upperArm" + s, "clav" + s], ["foreArm" + s, "upperArm" + s], ["hand" + s, "foreArm" + s], ["fingers" + s, "hand" + s],
    ["thigh" + s, "hips"], ["shin" + s, "thigh" + s], ["foot" + s, "shin" + s], ["toe" + s, "foot" + s],
  ]),
];
const headOf = {
  hips: "root", spine: "spine04", spine2: "spine02", chest: "spine01", neck: "neck01", head: "head",
};
for (const s of ["L", "R"]) Object.assign(headOf, {
  ["clav" + s]: "clavicle." + s, ["upperArm" + s]: "upperarm01." + s, ["foreArm" + s]: "lowerarm01." + s,
  ["hand" + s]: "wrist." + s, ["fingers" + s]: "finger3-1." + s,
  ["thigh" + s]: "upperleg01." + s, ["shin" + s]: "lowerleg01." + s, ["foot" + s]: "foot." + s, ["toe" + s]: "toe1-1." + s,
});
header.meta.bones = BONES.map(([name, parent]) => ({
  name,
  parent: BONES.findIndex((b) => b[0] === parent),
  joint: skel.joints[skel.bones[headOf[name]].head],
}));
header.meta.landmarks = {};
for (const n of ["mouth", "l-eye", "r-eye", "head", "head-2", "ground", "jaw"])
  header.meta.landmarks[n] = [...new Set(base.faces.filter((f) => f.group === "joint-" + n).flatMap((f) => f.c.map((c) => c[0])))];

function classify(n) {
  const s = n.endsWith(".L") ? "L" : n.endsWith(".R") ? "R" : "";
  const b = n.replace(/\.[LR]$/, "");
  if (b === "root" || b === "pelvis" || b === "spine05") return "hips";
  if (b === "spine04" || b === "spine03") return "spine";
  if (b === "spine02") return "spine2";
  if (b === "spine01" || b === "breast") return "chest";
  if (/^neck/.test(b)) return "neck";
  if (b === "head" || b === "jaw") return "head";
  if (b === "clavicle" || b === "shoulder01") return "clav" + s;
  if (/^upperarm/.test(b)) return "upperArm" + s;
  if (/^lowerarm/.test(b)) return "foreArm" + s;
  if (/^finger[2-5]/.test(b)) return "fingers" + s;
  if (b === "wrist" || /^metacarpal|^finger1/.test(b)) return "hand" + s;
  if (/^upperleg/.test(b)) return "thigh" + s;
  if (/^lowerleg/.test(b)) return "shin" + s;
  if (b === "foot") return "foot" + s;
  if (/^toe/.test(b)) return "toe" + s;
  const parent = skel.bones[n]?.parent;
  return parent ? classify(parent) : "hips";
}
const weights = JSON.parse(read("weights.mhw")).weights;
const acc = base.v.map(() => new Map());
for (const [bone, list] of Object.entries(weights)) {
  const bi = BONES.findIndex((b) => b[0] === classify(bone));
  for (const [vi, w] of list) acc[vi]?.set(bi, (acc[vi].get(bi) || 0) + w);
}
const skinI = new Uint8Array(base.v.length * 4), skinW = new Uint8Array(base.v.length * 4);
acc.forEach((m, vi) => {
  const top = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = top.reduce((a, b) => a + b[1], 0) || 1;
  if (!top.length) { skinW[vi * 4] = 255; return; }
  top.forEach(([b, w], k) => { skinI[vi * 4 + k] = b; skinW[vi * 4 + k] = Math.round((w / sum) * 255); });
});
put("skinIndex", skinI);
put("skinWeight", skinW);

/* ---------------- morph targets ---------------- */
const TARGETS = {
  caucasian: "macrodetails/caucasian-male-young",
  african: "macrodetails/african-male-young",
  asian: "macrodetails/asian-male-young",
  muscle: "macrodetails/universal-male-young-maxmuscle-averageweight",
  lean: "macrodetails/universal-male-young-averagemuscle-minweight",
  headOval: "head/head-oval", headSquare: "head/head-square", headRound: "head/head-round", headRect: "head/head-rectangular",
  headDiamond: "head/head-diamond", headLean: "head/head-fat-decr",
  noseWide: "nose/nose-scale-horiz-incr", noseNarrow: "nose/nose-scale-horiz-decr", noseHump: "nose/nose-hump-incr",
  noseLong: "nose/nose-scale-vert-incr", noseUp: "nose/nose-point-up",
  mouthWide: "mouth/mouth-scale-horiz-incr", lipsFull: "mouth/mouth-lowerlip-volume-incr", lipsThin: "mouth/mouth-upperlip-volume-decr",
  chinWide: "chin/chin-width-incr", chinNarrow: "chin/chin-width-decr", chinOut: "chin/chin-prominent-incr", chinLong: "chin/chin-height-incr",
  jaw: "chin/chin-bones-incr", cheekL: "cheek/l-cheek-bones-incr", cheekR: "cheek/r-cheek-bones-incr",
  brow: "forehead/forehead-temple-incr", foreheadTall: "forehead/forehead-scale-vert-incr", neckThick: "neck/neck-scale-horiz-incr",
};
header.meta.targets = [];
for (const [name, rel] of Object.entries(TARGETS)) {
  const cache = path.join(SRC, "targets", rel.replace("/", "_") + ".target");
  if (!fs.existsSync(cache)) {
    fs.mkdirSync(path.dirname(cache), { recursive: true });
    const res = await fetch(`${RAW}/targets/${rel}.target`);
    if (!res.ok) throw new Error("missing target " + rel);
    fs.writeFileSync(cache, await res.text());
  }
  const ids = [], d = [];
  for (const line of fs.readFileSync(cache, "utf8").split("\n")) {
    const p = line.trim().split(/\s+/);
    if (p.length !== 4 || p[0] === "#") continue;
    ids.push(+p[0]);
    d.push(+p[1], +p[2], +p[3]);
  }
  put("t_" + name + "_i", Uint16Array.from(ids));
  put("t_" + name + "_d", Int16Array.from(d, (x) => Math.round(x * POS_SCALE)));
  header.meta.targets.push(name);
}

/* ---------------- fitted proxies (hair, brows, eyes, shoes) ---------------- */
const PROXIES = {
  hair_short01: "hair/short01/short01", hair_short02: "hair/short02/short02", hair_short03: "hair/short03/short03",
  hair_short04: "hair/short04/short04", hair_afro: "hair/afro01/afro01", hair_long: "hair/long01/long01",
  hair_pony: "hair/ponytail01/ponytail01",
  brow1: "eyebrows/eyebrow001/eyebrow001", brow2: "eyebrows/eyebrow009/eyebrow009",
  lashes: "eyelashes/eyelashes01/eyelashes01", eyes: "eyes/high-poly/high-poly", shoes: "clothes/shoes06/shoes06",
};
header.meta.proxies = {};
for (const [name, rel] of Object.entries(PROXIES)) {
  const clo = fs.readFileSync(path.join(SRC, "mh", rel + ".mhclo"), "utf8").split("\n");
  const obj = parseObj(fs.readFileSync(path.join(SRC, "mh", rel + ".obj"), "utf8"));
  const scales = {}, binds = [];
  let inVerts = false;
  for (const line of clo) {
    const p = line.trim().split(/\s+/);
    if (/^[xyz]_scale$/.test(p[0])) scales[p[0][0]] = [+p[1], +p[2], +p[3]];
    else if (p[0] === "verts") inVerts = true;
    else if (inVerts) {
      if (p.length === 1 && /^\d+$/.test(p[0])) binds.push([+p[0], +p[0], +p[0], 1, 0, 0, 0, 0, 0]);
      else if (p.length >= 6 && /^\d+$/.test(p[0])) binds.push([...p.slice(0, 6).map(Number), ...(p.length >= 9 ? p.slice(6, 9).map(Number) : [0, 0, 0])]);
      else if (p[0] === "delete_verts") inVerts = false;
    }
  }
  if (binds.length !== obj.v.length) throw new Error(`${name}: binds ${binds.length} != verts ${obj.v.length}`);
  const r = toRender(obj);
  put(name + "_bi", Uint16Array.from(binds.flatMap((b) => b.slice(0, 3))));
  put(name + "_bw", Float32Array.from(binds.flatMap((b) => b.slice(3, 9))));
  put(name + "_src", Uint16Array.from(r.src));
  put(name + "_uv", uvQ(r.uv));
  put(name + "_idx", Uint16Array.from(r.idx));
  header.meta.proxies[name] = { scales };
}

const head = Buffer.from(JSON.stringify(header));
const pad = (4 - (head.length % 4)) % 4;
const len = Buffer.alloc(4);
len.writeUInt32LE(head.length + pad);
const out = Buffer.concat([len, head, Buffer.from(" ".repeat(pad)), ...chunks]);
fs.writeFileSync(path.join(OUT, "human.bin"), out);
console.log("human.bin", (out.length / 1024).toFixed(0), "KB", "body tris", body.idx.length / 3, header.meta.lod1Tris, header.meta.lod2Tris);

/* ---------------- textures ---------------- */
const tex = async (rel, name, size, opts) => {
  const img = sharp(path.join(SRC, "mh", rel)).resize(size, size);
  const file = path.join(OUT, name);
  await (name.endsWith(".jpg") ? img.removeAlpha().jpeg({ quality: opts?.q ?? 80, mozjpeg: true }) : img.webp({ quality: opts?.q ?? 78, alphaQuality: 90 })).toFile(file);
  console.log(name, (fs.statSync(file).size / 1024).toFixed(0), "KB");
};
await tex("skins/young_caucasian_male/young_lightskinned_male_diffuse.png", "skin_light.jpg", 2048);
await tex("skins/young_caucasian_male2/young_lightskinned_male_diffuse2.png", "skin_light2.jpg", 2048);
await tex("skins/young_african_male/young_darkskinned_male_diffuse.png", "skin_dark.jpg", 2048);
await tex("skins/young_asian_male/young_lightskinned_male_diffuse3.png", "skin_asian.jpg", 2048);
for (const [n, f] of [["short01", "short01_diffuse"], ["short02", "short02_diffuse"], ["short03", "short03_diffuse"], ["short04", "short04_diffuse"]])
  await tex(`hair/${n}/${f}.png`, `hair_${n}.webp`, 1024);
await tex("hair/afro01/afro_diffuse.png", "hair_afro.webp", 1024);
await tex("hair/long01/long01_diffuse.png", "hair_long.webp", 1024);
await tex("hair/ponytail01/ponytail01_diffuse.png", "hair_pony.webp", 1024);
await tex("eyebrows/eyebrow001/eyebrow001.png", "brow1.webp", 512, { q: 90 });
await tex("eyebrows/eyebrow009/eyebrow009.png", "brow2.webp", 512, { q: 90 });
await tex("eyelashes/eyelashes01/eyelashes01.png", "lashes.webp", 256, { q: 90 });
await tex("eyes/materials/brown_eye.png", "eye_brown.webp", 512, { q: 90 });
await tex("eyes/materials/bluegreen_eye.png", "eye_blue.webp", 512, { q: 90 });

/* Boot upper detail: brand mark and printed label are cloned out before export. */
{
  const src = sharp(path.join(SRC, "mh", "clothes/shoes06/shoes06_diffuse.png")).resize(1024, 1024).removeAlpha();
  const base = await src.png().toBuffer();
  const patch = async (left, top, width, height, toLeft, toTop) => ({ input: await sharp(base).extract({ left, top, width, height }).toBuffer(), left: toLeft, top: toTop });
  const cleaned = await sharp(base)
    .composite([await patch(468, 846, 74, 34, 468, 810), await patch(300, 330, 140, 90, 455, 402)])
    .png().toBuffer();
  await sharp(cleaned).webp({ quality: 80 }).toFile(path.join(OUT, "boot.webp"));
}
