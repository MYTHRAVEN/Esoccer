import { canvas, canvasTexture } from "../../services/assetService";
import type { Kit } from "../../types";

/** Kit atlas layout in canvas pixels of a 1024 design space: [x, y, w, h]. */
export const ATLAS = {
  front: [0, 0, 512, 512],
  back: [512, 0, 512, 512],
  sleeve: [0, 512, 512, 256],
  shorts: [512, 512, 512, 256],
  socks: [0, 768, 512, 256],
  glove: [512, 768, 256, 256],
} as const;
export type Region = keyof typeof ATLAS;

function rand(seed: number) {
  let s = seed | 1;
  return () => ((s = (Math.imul(s, 48271) % 2147483647) >>> 0), (s % 10000) / 10000);
}

function pattern(g: CanvasRenderingContext2D, kit: Kit, x: number, y: number, w: number, h: number, sleeve = false) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = sleeve && kit.pattern === "sleeves" ? kit.secondary : kit.primary;
  g.fillRect(x, y, w, h);
  g.fillStyle = kit.secondary;
  if (!sleeve) {
    if (kit.pattern === "stripes") for (let i = 0; i < 9; i += 2) g.fillRect(x + 71 + i * 41, y, 41, h);
    if (kit.pattern === "pinstripe") for (let i = 0; i < w; i += 26) g.fillRect(x + i, y, 4, h);
    if (kit.pattern === "hoops") for (let i = 0; i < h; i += 100) g.fillRect(x, y + i + 50, w, 50);
    if (kit.pattern === "halves") g.fillRect(x + w / 2, y, w / 2, h);
    if (kit.pattern === "band") g.fillRect(x + w / 2 - 70, y, 140, h);
    if (kit.pattern === "sash") {
      g.translate(x + w / 2, y + h / 2);
      g.rotate(-0.75);
      g.fillRect(-w, -45, w * 2, 90);
    }
  }
  g.restore();
}

/** Woven fabric grain plus soft fold shading. */
function fabric(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number) {
  const r = rand(seed);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  for (let i = 0; i < h; i += 3) { g.fillStyle = "rgba(0,0,0,0.045)"; g.fillRect(x, y + i, w, 1); }
  for (let i = 0; i < w; i += 3) { g.fillStyle = "rgba(255,255,255,0.03)"; g.fillRect(x + i, y, 1, h); }
  for (let i = 0; i < 26; i++) {
    const cx = x + r() * w, cy = y + h * 0.35 + r() * h * 0.65, len = 30 + r() * 90, a = -0.5 + r();
    g.save();
    g.translate(cx, cy);
    g.rotate(a);
    const grad = g.createLinearGradient(0, -9, 0, 9);
    const dark = r() > 0.45;
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(0.5, dark ? "rgba(0,0,0,0.10)" : "rgba(255,255,255,0.08)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(0, 0, len, 9, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  g.restore();
}

/** Original PES Ultimate club badge placeholder (not an official crest). */
export function drawBadge(g: CanvasRenderingContext2D, x: number, y: number, s: number, short: string, a: string, b: string) {
  g.save();
  g.translate(x, y);
  g.beginPath();
  g.moveTo(-s / 2, -s / 2);
  g.lineTo(s / 2, -s / 2);
  g.lineTo(s / 2, s * 0.1);
  g.quadraticCurveTo(s * 0.4, s * 0.45, 0, s * 0.62);
  g.quadraticCurveTo(-s * 0.4, s * 0.45, -s / 2, s * 0.1);
  g.closePath();
  g.fillStyle = a;
  g.fill();
  g.lineWidth = s * 0.08;
  g.strokeStyle = b;
  g.stroke();
  g.fillStyle = b;
  g.font = `900 ${s * 0.34}px Arial Narrow, Arial`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(short, 0, 0);
  g.restore();
}

export interface KitPrint { name: string; number: number | null; short: string; gloves?: string }

export function kitTexture(kit: Kit, print: KitPrint, size: number) {
  const [c, g] = canvas(size, size);
  g.scale(size / 1024, size / 1024);
  const num = print.number == null ? "" : String(print.number);
  const outline = kit.primary.toLowerCase() === kit.text.toLowerCase() ? "#111" : kit.primary;
  pattern(g, kit, 0, 0, 512, 512);
  pattern(g, kit, 512, 0, 512, 512);
  pattern(g, kit, 0, 512, 512, 256, true);
  // cuffs and collar trim
  g.fillStyle = kit.secondary;
  g.fillRect(0, 744, 512, 24);
  g.fillStyle = kit.shorts;
  g.fillRect(512, 512, 512, 256);
  g.fillStyle = kit.socks;
  g.fillRect(0, 768, 512, 256);
  g.fillStyle = kit.secondary;
  g.fillRect(0, 790, 512, 22);
  g.fillRect(0, 824, 512, 8);
  // shorts side stripes (u = 0 / 1 is the outer seam after mapping)
  g.fillStyle = kit.shorts.toLowerCase() === kit.secondary.toLowerCase() ? kit.primary : kit.secondary;
  g.fillRect(512 + 52, 512, 22, 256);
  g.fillRect(768 + 182, 512, 22, 256);
  g.fillStyle = print.gloves ?? "#d9ff2f";
  g.fillRect(512, 768, 256, 256);
  g.fillStyle = "#15171c";
  for (let i = 0; i < 6; i++) g.fillRect(512, 790 + i * 40, 256, 8);

  fabric(g, 0, 0, 512, 512, 11);
  fabric(g, 512, 0, 512, 512, 23);
  fabric(g, 0, 512, 512, 256, 37);
  fabric(g, 512, 512, 512, 256, 41);
  fabric(g, 0, 768, 512, 256, 53);

  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  const label = (text: string, x: number, y: number, px: number, maxW: number) => {
    g.font = `900 ${px}px "Arial Narrow", "Roboto Condensed", Arial, sans-serif`;
    g.lineWidth = px * 0.09;
    g.strokeStyle = outline;
    g.strokeText(text, x, y, maxW);
    g.fillStyle = kit.text;
    g.fillText(text, x, y, maxW);
  };
  // front: badge (wearer's left), maker mark, number
  drawBadge(g, 318, 168, 50, print.short, kit.secondary, kit.primary);
  label("PU", 196, 166, 30, 60);
  label("ULTIMATE", 256, 262, 46, 180);
  label(num, 256, 325, 62, 100);
  // back: name and number
  const surname = print.name.toUpperCase();
  label(surname, 768, 150, 50, 220);
  label(num, 768, 278, 190, 210);
  // shorts number
  label(num, 512 + 24, 690, 40, 46);

  const t = canvasTexture(c);
  t.anisotropy = 8;
  return t;
}
