import * as THREE from "three";

export const CAMERA_MODES = ["Broadcast", "Wide", "Stadium", "Player"] as const;
export type CameraMode = (typeof CAMERA_MODES)[number];

export interface CameraFocus { bx: number; bz: number; px: number; pz: number; attackDir: number }

export function createCameraRig(camera: THREE.PerspectiveCamera) {
  const pos = new THREE.Vector3(0, 30, -60), look = new THREE.Vector3();
  const wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
  const set = (k: number, fov: number) => {
    pos.lerp(wantPos, k);
    look.lerp(wantLook, k);
    camera.position.copy(pos);
    camera.lookAt(look);
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * k;
      camera.updateProjectionMatrix();
    }
  };
  const clamp = THREE.MathUtils.clamp;
  return {
    live(mode: CameraMode, f: CameraFocus, dt: number) {
      const k = 1 - Math.exp(-dt * 3.6);
      if (mode === "Broadcast") {
        // closes in near the goals so finishing stays readable
        const near = THREE.MathUtils.smoothstep(Math.abs(f.bx), 22, 45);
        wantPos.set(clamp(f.bx * 0.9, -42, 42), 11.5 - near, f.bz * 0.6 - 23 + near * 1.5);
        wantLook.set(clamp(f.bx, -45, 45), 0, f.bz * 0.72 + 1.5);
        set(k, 26);
      } else if (mode === "Wide") {
        wantPos.set(f.bx * 0.6, 29, -54);
        wantLook.set(f.bx * 0.7, 0, f.bz * 0.3);
        set(k, 30);
      } else if (mode === "Stadium") {
        const s = f.attackDir;
        wantPos.set(-s * 62, 30, -48);
        wantLook.set(f.bx * 0.8, 0, f.bz * 0.6);
        set(k, 30);
      } else {
        wantPos.set(f.px - f.attackDir * 9, 4.2, f.pz);
        wantLook.set(f.px + f.attackDir * 7, 0.8, f.pz * 0.85 + f.bz * 0.15);
        set(k, 46);
      }
    },
    cine(p: THREE.Vector3Like, l: THREE.Vector3Like, fov: number, dt: number, cut = false) {
      wantPos.copy(p as THREE.Vector3);
      wantLook.copy(l as THREE.Vector3);
      set(cut ? 1 : 1 - Math.exp(-dt * 5), fov);
      if (cut) { camera.fov = fov; camera.updateProjectionMatrix(); }
    },
    /** ground-plane basis used to make the joystick camera-relative */
    basis(out: { fx: number; fz: number; rx: number; rz: number }) {
      let fx = look.x - pos.x, fz = look.z - pos.z;
      const l = Math.hypot(fx, fz) || 1;
      fx /= l; fz /= l;
      // broadcast views snap to pitch axes so "right" always means along the touchline
      if (Math.abs(fz) > 0.8) { fx = 0; fz = Math.sign(fz); }
      out.fx = fx; out.fz = fz; out.rx = -fz; out.rz = fx;
      return out;
    },
  };
}
