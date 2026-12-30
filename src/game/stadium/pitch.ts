import * as THREE from "three";
import { canvas, canvasTexture } from "../../services/assetService";

export const PITCH = { length: 105, width: 68, goalW: 7.32, goalH: 2.44 };

function markings(size: number) {
  const W = 120, H = 80; // metres covered by the texture
  const [c, g] = canvas(size, Math.round((size * H) / W));
  const k = size / W;
  g.scale(k, k);
  g.translate(W / 2, H / 2);
  g.strokeStyle = g.fillStyle = "#fff";
  g.lineWidth = 0.13;
  const L = 52.5, T = 34;
  g.strokeRect(-L, -T, L * 2, T * 2);
  g.beginPath(); g.moveTo(0, -T); g.lineTo(0, T); g.stroke();
  g.beginPath(); g.arc(0, 0, 9.15, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(0, 0, 0.22, 0, Math.PI * 2); g.fill();
  for (const s of [-1, 1]) {
    g.strokeRect(s < 0 ? -L : L - 16.5, -20.16, 16.5, 40.32);
    g.strokeRect(s < 0 ? -L : L - 5.5, -9.16, 5.5, 18.32);
    g.beginPath(); g.arc(s * (L - 11), 0, 0.2, 0, Math.PI * 2); g.fill();
    const a = Math.acos(5.5 / 9.15);
    g.beginPath();
    if (s < 0) g.arc(-L + 11, 0, 9.15, -a, a);
    else g.arc(L - 11, 0, 9.15, Math.PI - a, Math.PI + a);
    g.stroke();
    for (const t of [-1, 1]) {
      g.beginPath();
      const start = s < 0 ? (t < 0 ? 0 : -Math.PI / 2) : t < 0 ? Math.PI / 2 : Math.PI;
      g.arc(s * L, t * T, 1, start, start + Math.PI / 2);
      g.stroke();
    }
  }
  const t = canvasTexture(c);
  t.anisotropy = 16;
  return t;
}

function grassDetail() {
  const [c, g] = canvas(512, 512);
  g.fillStyle = "#808080";
  g.fillRect(0, 0, 512, 512);
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 16000; i++) {
    const v = 60 + r() * 150;
    g.strokeStyle = `rgb(${v},${v},${v})`;
    g.lineWidth = 1 + r();
    const x = r() * 512, y = r() * 512, dx = (r() - 0.5) * 7, dy = 4 + r() * 10;
    for (const ox of [-512, 0, 512]) for (const oy of [-512, 0]) {
      if (x + ox > -10 && x + ox < 522 && y + oy > -15) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + dx, y + oy + dy); g.stroke(); }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export function createPitch(textureSize: number, night: boolean) {
  const lines = markings(Math.min(4096, textureSize * 2));
  const detail = grassDetail();
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.93, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uLines = { value: lines };
    sh.uniforms.uDetail = { value: detail };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vPitch;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPitch = vec2(position.x, -position.y);");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vPitch; uniform sampler2D uLines, uDetail;
        float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float stripe = step(0.5, fract((vPitch.x + 52.5) / 11.666));
        vec3 grass = mix(vec3(0.045, 0.165, 0.022), vec3(0.075, 0.235, 0.032), stripe);
        grass *= 0.84 + 0.32 * vn(vPitch * 0.22) ;
        grass *= 0.9 + 0.2 * vn(vPitch * 1.7);
        float near = texture2D(uDetail, vPitch / 1.3).r;
        float mid = texture2D(uDetail, vPitch.yx / 5.7).r;
        grass *= (0.45 + 1.1 * near) * (0.75 + 0.5 * mid);
        // worn turf in the goalmouths
        float wear = smoothstep(6.5, 0.0, length(vec2((abs(vPitch.x) - 51.0) * 1.4, vPitch.y * 0.7))) * vn(vPitch * 2.3);
        grass = mix(grass, vec3(0.17, 0.14, 0.06), wear * 0.55);
        float line = texture2D(uLines, vec2(vPitch.x / 120.0 + 0.5, 0.5 - vPitch.y / 80.0)).a;
        grass = mix(grass, vec3(0.74) * (0.75 + 0.5 * near), line);
        diffuseColor.rgb = grass;`,
      );
  };
  mat.addEventListener("dispose", () => { lines.dispose(); detail.dispose(); });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(130, 90), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  if (night) mat.color.setScalar(1.1);

  const group = new THREE.Group();
  group.add(mesh);

  const post = new THREE.MeshStandardMaterial({ color: "#f5f6f8", roughness: 0.35, metalness: 0.2 });
  const [nc, ng] = canvas(64, 64);
  ng.strokeStyle = "rgba(255,255,255,0.95)";
  ng.lineWidth = 4;
  ng.strokeRect(0, 0, 64, 64);
  const netTex = new THREE.CanvasTexture(nc);
  netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping;
  netTex.anisotropy = 4;
  const net = (w: number, h: number) => {
    const t = netTex.clone();
    t.repeat.set(w / 0.14, h / 0.14);
    t.needsUpdate = true;
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h, 8, 6), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.6 }));
  };
  const nets: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const goal = new THREE.Group();
    const cyl = (len: number) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 12), post);
      m.castShadow = true;
      return m;
    };
    for (const z of [-PITCH.goalW / 2, PITCH.goalW / 2]) {
      const p = cyl(PITCH.goalH);
      p.position.set(0, PITCH.goalH / 2, z);
      goal.add(p);
      const stay = cyl(2.95);
      stay.scale.set(0.5, 1, 0.5);
      stay.position.set(s * 1.85, PITCH.goalH / 2, z);
      stay.rotation.z = s * 0.6;
      goal.add(stay);
      const side = net(2.0, PITCH.goalH);
      side.position.set(s * 1.0, PITCH.goalH / 2, z);
      goal.add(side);
    }
    const bar = cyl(PITCH.goalW + 0.12);
    bar.rotation.x = Math.PI / 2;
    bar.position.y = PITCH.goalH;
    goal.add(bar);
    const back = net(PITCH.goalW, PITCH.goalH);
    back.rotation.y = Math.PI / 2;
    back.position.set(s * 2.0, PITCH.goalH / 2, 0);
    goal.add(back);
    nets.push(back);
    const roof = net(2.0, PITCH.goalW);
    roof.rotation.x = -Math.PI / 2;
    roof.position.set(s * 1.0, PITCH.goalH, 0);
    goal.add(roof);
    goal.position.x = (s * PITCH.length) / 2;
    group.add(goal);
  }
  // corner flags
  const flagMat = new THREE.MeshStandardMaterial({ color: "#ffd21f", side: THREE.DoubleSide, roughness: 0.6 });
  for (const x of [-52.5, 52.5]) for (const z of [-34, 34]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 8), post);
    pole.position.set(x, 0.75, z);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.32), flagMat);
    flag.position.set(x - Math.sign(x) * 0.23, 1.32, z);
    group.add(pole, flag);
  }
  let bulge = 0, side = 0;
  return {
    group,
    ripple: (s: number) => { bulge = 1; side = s < 0 ? 0 : 1; },
    update: (dt: number) => {
      if (bulge <= 0) return;
      bulge = Math.max(0, bulge - dt * 0.8);
      const m = nets[side];
      const pos = m.geometry.attributes.position;
      const dir = side === 0 ? -1 : 1;
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) / PITCH.goalW + 0.5, v = pos.getY(i) / PITCH.goalH + 0.5;
        // the back net faces +x locally after its 90° turn
        pos.setZ(i, dir * Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * Math.sin(bulge * 14) * bulge * 0.55);
      }
      pos.needsUpdate = true;
    },
  };
}
