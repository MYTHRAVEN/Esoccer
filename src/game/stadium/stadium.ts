import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { canvas, canvasTexture } from "../../services/assetService";
import type { StadiumDef, TimeOfDay } from "../../types";

export interface StadiumView {
  group: THREE.Group;
  update: (time: number, excitement: number) => void;
}

/** Atlas of 16 spectators drawn front-on. */
function crowdAtlas() {
  const [c, g] = canvas(512, 512);
  const skins = ["#f1c6a5", "#d9a078", "#a86e48", "#6f432b", "#e7b28c"];
  const hairs = ["#17110d", "#3a2517", "#7a5a32", "#111", "#b3884c"];
  const shirts = ["#c9ced6", "#20242c", "#a9adb3", "#b79a48", "#3f7259", "#55446f", "#9a6a48", "#62748c"];
  for (let i = 0; i < 16; i++) {
    const x = (i % 4) * 128, y = Math.floor(i / 4) * 128, up = i % 5 === 0;
    const skin = skins[(i * 3) % 5], shirt = shirts[(i * 5) % 8];
    g.fillStyle = "#1c2230"; g.fillRect(x + 42, y + 100, 44, 28);
    g.fillStyle = shirt;
    g.beginPath(); g.roundRect(x + 32, y + 56, 64, 56, 20); g.fill();
    g.strokeStyle = shirt; g.lineWidth = 15; g.lineCap = "round";
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(x + 64 + s * 27, y + 66);
      if (up) g.lineTo(x + 64 + s * 46, y + 22); else g.lineTo(x + 64 + s * 36, y + 100);
      g.stroke();
      g.fillStyle = skin;
      g.beginPath(); g.arc(x + 64 + s * (up ? 46 : 36), y + (up ? 18 : 104), 7, 0, 7); g.fill();
    }
    g.fillStyle = skin;
    g.fillRect(x + 57, y + 46, 14, 14);
    g.beginPath(); g.ellipse(x + 64, y + 36, 15, 18, 0, 0, 7); g.fill();
    g.fillStyle = hairs[(i * 7) % 5];
    g.beginPath(); g.ellipse(x + 64, y + 27, 17, 12, 0, Math.PI, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(0,0,0,0.5)";
    g.fillRect(x + 57, y + 35, 4, 3); g.fillRect(x + 67, y + 35, 4, 3);
    if (i % 3 === 0) { g.fillStyle = "#fff"; g.fillRect(x + 40, y + 62, 48, 9); }
  }
  // shade each figure so the stand reads with depth instead of flat cut-outs
  g.globalCompositeOperation = "source-atop";
  for (let row = 0; row < 4; row++) {
    const grad = g.createLinearGradient(0, row * 128, 0, row * 128 + 128);
    grad.addColorStop(0, "rgba(255,240,220,0.08)");
    grad.addColorStop(0.45, "rgba(0,0,0,0.05)");
    grad.addColorStop(1, "rgba(0,0,10,0.6)");
    g.fillStyle = grad;
    g.fillRect(0, row * 128, 512, 128);
  }
  return canvasTexture(c);
}

function adTexture() {
  const [c, g] = canvas(2048, 64);
  const ads: [string, string, string][] = [
    ["PES ULTIMATE FOOTBALL", "#06102a", "#d9ff2f"], ["VOLTA ENERGY", "#d9ff2f", "#06102a"],
    ["NORTHWIND AIR", "#0b63ce", "#fff"], ["KINETIC BOOTS", "#111", "#ff5a36"],
  ];
  ads.forEach(([t, bg, fg], i) => {
    g.fillStyle = bg; g.fillRect(i * 512, 0, 512, 64);
    g.fillStyle = fg; g.font = "900 italic 36px Arial Narrow, Arial"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(t, i * 512 + 256, 34, 480);
  });
  const t = canvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export function createStadium(def: StadiumDef, tod: TimeOfDay, crowdLevel: 0 | 1 | 2, home: string, away: string): StadiumView {
  const group = new THREE.Group();
  const night = tod !== "day";
  const tiers = def.style === "classic" ? 1 : 2;
  const rows = def.style === "classic" ? 13 : def.style === "bowl" ? 12 : 10;
  const rake = def.style === "bowl" ? 0.48 : def.style === "arena" ? 0.62 : 0.56;

  const concrete = new THREE.MeshStandardMaterial({ color: "#434853", roughness: 0.9 });
  const seatMats = [def.seat, def.seatAlt].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }));
  const roofMat = new THREE.MeshStandardMaterial({ color: def.roof, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide });
  const steps: THREE.BufferGeometry[][] = [[], []];
  const boxes: THREE.BufferGeometry[] = [];
  const solid: THREE.BufferGeometry[] = [], roofs: THREE.BufferGeometry[] = [];
  const people: { p: THREE.Vector3; yaw: number; home: number }[] = [];

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Matrix4) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    g.applyMatrix4(m);
    return g;
  };

  // four stands; local +z runs away from the pitch
  const sides = [
    { pos: [0, -41], yaw: Math.PI, len: 118 },
    { pos: [0, 41], yaw: 0, len: 118 },
    { pos: [-61, 0], yaw: -Math.PI / 2, len: 80 },
    { pos: [61, 0], yaw: Math.PI / 2, len: 80 },
  ];
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  sides.forEach((s, si) => {
    const m = new THREE.Matrix4().makeRotationY(s.yaw).setPosition(s.pos[0], 0, s.pos[1]);
    let y = 1.3, z = 0;
    solid.push(box(s.len, 1.3, 0.3, 0, 0.65, -0.15, m));
    for (let tier = 0; tier < tiers; tier++) {
      for (let row = 0; row < rows; row++) {
        const extra = def.style === "classic" ? 0 : row * 0.85 * 2 * 0.5 + tier * 6;
        const len = s.len + extra;
        const block = 14;
        const n = Math.ceil(len / block);
        const w = len / n;
        for (let b = 0; b < n; b++) {
          const cx = -len / 2 + w * (b + 0.5);
          steps[(b + tier) % 2].push(box(w - 1.1, 0.35, 0.82, cx, y, z + 0.42, m));
          if (crowdLevel) {
            const gap = crowdLevel === 2 ? 0.62 : 1.05;
            for (let x = -w / 2 + 1; x < w / 2 - 0.8; x += gap) {
              if (rnd() > 0.9) continue;
              const p = new THREE.Vector3(cx + x + rnd() * 0.12, y + 0.17, z + 0.36).applyMatrix4(m);
              people.push({ p, yaw: s.yaw + Math.PI, home: si === 3 ? 0 : 1 });
            }
          }
        }
        solid.push(box(len, rake, 0.85, 0, y - rake / 2 - 0.17, z + 0.42, m));
        y += rake;
        z += 0.85;
      }
      if (tier < tiers - 1) {
        solid.push(box(s.len + 16, 2.6, 0.4, 0, y + 0.8, z + 0.5, m));
        boxes.push(box(s.len + 16, 0.5, 0.1, 0, y + 1.75, z + 0.27, m));
        for (let x = -s.len / 2 + 3; x < s.len / 2; x += 6) boxes.push(box(3.4, 0.95, 0.08, x, y + 0.6, z + 0.28, m));
        y += 2.6;
        z += 0.6;
      }
    }
    const extraLen = def.style === "classic" ? 0 : 20;
    solid.push(box(s.len + extraLen, y + 3, 0.8, 0, (y + 3) / 2, z + 0.6, m));
    const roofed = def.style !== "bowl" || si < 2;
    if (roofed) {
      const depth = z * (def.style === "arena" ? 0.82 : 0.66) + 2;
      const g = new THREE.BoxGeometry(s.len + extraLen, 0.35, depth);
      g.rotateX(def.style === "classic" ? -0.16 : -0.05);
      g.translate(0, y + 3.6, z + 1 - depth / 2);
      g.applyMatrix4(m);
      roofs.push(g);
      for (let x = -s.len / 2; x <= s.len / 2; x += 19.5) roofs.push(box(0.3, 5, 0.3, x, y + 1.4, z + 0.2, m));
    }
  });
  const merged = (list: THREE.BufferGeometry[], mat: THREE.Material) => {
    if (!list.length) return;
    const mesh = new THREE.Mesh(mergeGeometries(list)!, mat);
    list.forEach((g) => g.dispose());
    group.add(mesh);
  };
  merged(steps[0], seatMats[0]);
  merged(steps[1], seatMats[1]);
  merged(solid, concrete);
  merged(roofs, roofMat);
  merged(boxes, new THREE.MeshStandardMaterial({ color: "#0a0f1c", emissive: def.seat, emissiveIntensity: night ? 0.7 : 0.25, roughness: 0.3, metalness: 0.4 }));

  // crowd: one instanced billboard per supporter, animated on the GPU
  const uniforms = { uTime: { value: 0 }, uHype: { value: 0 } };
  if (people.length) {
    const geo = new THREE.PlaneGeometry(0.86, 1.02);
    geo.translate(0, 0.51, 0);
    const tile = new Float32Array(people.length), phase = new Float32Array(people.length);
    const mat = new THREE.MeshBasicMaterial({ map: crowdAtlas(), alphaTest: 0.5, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aTile; attribute float aPhase; uniform float uTime, uHype;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\nvMapUv = (vMapUv + vec2(mod(aTile,4.0), floor(aTile/4.0))) * 0.25;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat w = sin(uTime*(2.0+aPhase) + aPhase*40.0);\ntransformed.y += max(0.0, w) * (0.015 + uHype*0.4);\ntransformed.x += sin(uTime*1.3+aPhase*20.0)*0.03*uv.y;");
    };
    const inst = new THREE.InstancedMesh(geo, mat, people.length);
    const d = new THREE.Object3D(), col = new THREE.Color();
    const dim = tod === "day" ? 0.6 : tod === "evening" ? 0.46 : 0.42;
    people.forEach((p, i) => {
      d.position.copy(p.p);
      d.rotation.y = p.yaw;
      d.scale.setScalar(0.92 + rnd() * 0.14);
      d.updateMatrix();
      inst.setMatrixAt(i, d.matrix);
      const r = rnd();
      col.set(r < 0.55 ? (p.home ? home : away) : "#ffffff");
      col.lerp(new THREE.Color("#ffffff"), 0.32).multiplyScalar(dim * (0.8 + rnd() * 0.3));
      inst.setColorAt(i, col);
      tile[i] = Math.floor(rnd() * 16);
      phase[i] = rnd();
    });
    geo.setAttribute("aTile", new THREE.InstancedBufferAttribute(tile, 1));
    geo.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phase, 1));
    inst.frustumCulled = false;
    group.add(inst);
  }

  // LED boards
  const ads = adTexture();
  const board = (len: number, x: number, z: number, yaw: number) => {
    const t = ads.clone();
    t.repeat.x = len / 32;
    t.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.95), new THREE.MeshBasicMaterial({ map: t, color: night ? "#ffffff" : "#c9ccd2" }));
    m.position.set(x, 0.55, z);
    m.rotation.y = yaw;
    group.add(m);
    return t;
  };
  const boards = [board(100, 0, -38.4, 0), board(64, -57.2, 0, Math.PI / 2), board(64, 57.2, 0, -Math.PI / 2)];

  // dugouts, technical area, tunnel and officials' bench on the far touchline
  const glass = new THREE.MeshStandardMaterial({ color: "#8fb7ff", transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: "#0b0d12", roughness: 0.8 });
  for (const x of [-12, 12]) {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(9, 0.12, 1.8), glass);
    roof.position.set(x, 2.05, 39.4);
    const back = new THREE.Mesh(new THREE.BoxGeometry(9, 1.9, 0.1), glass);
    back.position.set(x, 1.05, 40.3);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.5, 0.6), seatMats[0]);
    bench.position.set(x, 0.4, 39.7);
    group.add(roof, back, bench);
  }
  const tunnel = new THREE.Mesh(new THREE.BoxGeometry(4, 2.7, 3), dark);
  tunnel.position.set(0, 1.35, 41.8);
  const arch = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.45, 3.2), roofMat);
  arch.position.set(0, 2.9, 41.7);
  const officials = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.8, 0.7), concrete);
  officials.position.set(0, 0.4, 37.6);
  officials.scale.set(0.8, 1, 1);
  officials.position.x = -5;
  group.add(tunnel, arch, officials);
  {
    const [c, g] = canvas(256, 192);
    const glow = g.createRadialGradient(128, 130, 10, 128, 130, 150);
    glow.addColorStop(0, "#c9d8f5"); glow.addColorStop(0.45, "#3a4a70"); glow.addColorStop(1, "#0b0f1c");
    g.fillStyle = glow; g.fillRect(0, 0, 256, 192);
    g.fillStyle = "#1c2438"; g.fillRect(0, 168, 256, 24);
    g.fillStyle = "#d9ff2f"; g.fillRect(0, 0, 256, 30);
    g.fillStyle = "#06102a"; g.font = "900 italic 20px Arial Narrow, Arial"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("PES ULTIMATE", 128, 16);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.6), new THREE.MeshBasicMaterial({ map: canvasTexture(c) }));
    door.position.set(0, 1.3, 40.28);
    door.rotation.y = Math.PI;
    group.add(door);
  }

  // team banners behind the goals
  const banner = (text: string, bg: string, x: number, yaw: number) => {
    const [c, g] = canvas(1024, 128);
    g.fillStyle = bg; g.fillRect(0, 0, 1024, 128);
    g.strokeStyle = "#fff"; g.lineWidth = 8; g.strokeRect(10, 10, 1004, 108);
    g.fillStyle = "#fff"; g.font = "900 68px Arial Narrow, Arial"; g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = "#000"; g.shadowBlur = 8;
    g.fillText(text, 512, 68, 960);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(22, 2.7), new THREE.MeshBasicMaterial({ map: canvasTexture(c) }));
    m.position.set(x, 1.9, 0);
    m.rotation.y = yaw;
    group.add(m);
  };
  banner("WE ARE ONE • ONE CLUB", home, -60.8, Math.PI / 2);
  banner("AWAY DAYS • ALWAYS WITH YOU", away, 60.8, -Math.PI / 2);

  // floodlights
  const lampMat = new THREE.MeshBasicMaterial({ color: night ? "#f8fbff" : "#9aa0ab" });
  const [gc, gg] = canvas(128, 128);
  const grad = gg.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.2, "rgba(200,220,255,0.5)"); grad.addColorStop(1, "rgba(160,190,255,0)");
  gg.fillStyle = grad; gg.fillRect(0, 0, 128, 128);
  const glow = new THREE.SpriteMaterial({ map: canvasTexture(gc), blending: THREE.AdditiveBlending, depthWrite: false, opacity: tod === "night" ? 0.95 : 0.6 });
  for (const x of [-68, 68]) for (const z of [-52, 52]) {
    const h = def.style === "classic" ? 25 : 31;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, h, 8), concrete);
    mast.position.set(x, h / 2, z);
    const head = new THREE.Group();
    head.position.set(x, h + 0.5, z);
    head.lookAt(0, 0, 0);
    for (let i = 0; i < 15; i++) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.3), lampMat);
      lamp.position.set((i % 5) - 2, Math.floor(i / 5) * 0.75 - 0.75, 0);
      head.add(lamp);
    }
    group.add(mast, head);
    if (night) {
      const s = new THREE.Sprite(glow);
      s.position.set(x * 0.99, h + 0.5, z * 0.99);
      s.scale.setScalar(17);
      group.add(s);
    }
  }
  // surrounding apron
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(260, 220), new THREE.MeshStandardMaterial({ color: "#1a3a1d", roughness: 1 }));
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.03;
  group.add(apron);

  let hype = 0;
  return {
    group,
    update: (time, excitement) => {
      hype += (excitement - hype) * 0.05;
      uniforms.uTime.value = time;
      uniforms.uHype.value = hype;
      for (const t of boards) t.offset.x = (time * 0.025) % 1;
    },
  };
}
