import * as THREE from "three";
import { canvas, canvasTexture } from "../../services/assetService";

export const BALL_R = 0.11;

/** Panel pattern computed per texel on the sphere: 12 pentagon-like patches plus seams. */
function ballTexture(size: number) {
  const [c, g] = canvas(size, size / 2);
  const img = g.createImageData(size, size / 2);
  const phi = (1 + Math.sqrt(5)) / 2;
  const centres = [[0, 1, phi], [0, -1, phi], [0, 1, -phi], [0, -1, -phi], [1, phi, 0], [-1, phi, 0], [1, -phi, 0], [-1, -phi, 0], [phi, 0, 1], [phi, 0, -1], [-phi, 0, 1], [-phi, 0, -1]]
    .map((v) => new THREE.Vector3(...(v as [number, number, number])).normalize());
  const d = new THREE.Vector3();
  for (let y = 0; y < size / 2; y++) {
    const th = (y / (size / 2)) * Math.PI;
    for (let x = 0; x < size; x++) {
      const ph = (x / size) * Math.PI * 2;
      d.set(-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th));
      let a = -2, b = -2;
      for (const k of centres) { const v = d.dot(k); if (v > a) { b = a; a = v; } else if (v > b) b = v; }
      let r = 245, gr = 246, bl = 248;
      if (a > 0.957) { r = 14; gr = 24; bl = 62; }
      else if (a > 0.945) { r = 190; gr = 240; bl = 30; }
      if (a - b < 0.006) { r = gr = bl = 130; }
      const i = (y * size + x) * 4;
      img.data[i] = r; img.data[i + 1] = gr; img.data[i + 2] = bl; img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return canvasTexture(c);
}

export function createBall(textureSize: number) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_R, 32, 24),
    new THREE.MeshStandardMaterial({ map: ballTexture(Math.min(1024, textureSize)), roughness: 0.28, metalness: 0.02 }),
  );
  mesh.castShadow = true;
  const axis = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  return {
    mesh,
    /** rotate according to the distance rolled so spin matches motion */
    roll: (vx: number, vz: number, dt: number) => {
      const s = Math.hypot(vx, vz);
      if (s < 0.05) return;
      axis.set(vx, 0, vz).normalize();
      axis.crossVectors(up, axis);
      q.setFromAxisAngle(axis, (s * dt) / BALL_R);
      mesh.quaternion.premultiply(q);
    },
  };
}
