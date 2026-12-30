import * as THREE from "three";
import type { TimeOfDay } from "../../types";

export interface LightRig {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  exposure: number;
  /** recentre the shadow frustum around the action */
  focus: (x: number, z: number) => void;
}

const SKY: Record<TimeOfDay, [string, string, string]> = {
  day: ["#3d7fd0", "#a9cdf0", "#dfeaf3"],
  evening: ["#1d2554", "#8a4a72", "#f6a35f"],
  night: ["#02040b", "#0a1430", "#1d2b4d"],
};

export function createSky(tod: TimeOfDay) {
  const [top, mid, low] = SKY[tod].map((c) => new THREE.Color(c));
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { top: { value: top }, mid: { value: mid }, low: { value: low } },
    vertexShader: `varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top, mid, low; varying vec3 p;
      void main(){ float h = max(normalize(p).y, 0.0);
        vec3 c = mix(low, mid, smoothstep(0.0, 0.18, h)); c = mix(c, top, smoothstep(0.18, 0.7, h));
        gl_FragColor = vec4(c, 1.0); #include <colorspace_fragment>
      }`.replace("#include", "\n#include"),
  });
  return new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), mat);
}

/** `front` = which side of the pitch (z) the main camera sits on, so faces are lit. */
export function createLighting(tod: TimeOfDay, shadows: 0 | 1 | 2, extent = 20, front: 1 | -1 = 1): LightRig {
  const group = new THREE.Group();
  const cfg = {
    day: { sky: "#cfe3ff", ground: "#4d5f38", hemi: 1.15, sun: "#fff1da", sunI: 2.5, dir: [28, 42, 22], fill: "#a9c8ff", fillI: 0.55, exp: 1.0 },
    evening: { sky: "#b8a4d8", ground: "#3f3a2c", hemi: 0.9, sun: "#ffb36b", sunI: 2.6, dir: [40, 20, 18], fill: "#7f8cff", fillI: 0.7, exp: 1.05 },
    night: { sky: "#b4c6f0", ground: "#34452e", hemi: 1.1, sun: "#eef4ff", sunI: 2.5, dir: [18, 38, 26], fill: "#cfe0ff", fillI: 1.1, exp: 1.05 },
  }[tod];
  group.add(new THREE.HemisphereLight(cfg.sky, cfg.ground, cfg.hemi));
  const sun = new THREE.DirectionalLight(cfg.sun, cfg.sunI);
  const dir = new THREE.Vector3(...(cfg.dir as [number, number, number])).normalize().multiplyScalar(60);
  dir.z *= front;
  sun.position.copy(dir);
  if (shadows) {
    sun.castShadow = true;
    const res = shadows === 2 ? 2048 : 1024;
    sun.shadow.mapSize.set(res, res);
    const c = sun.shadow.camera;
    c.left = c.bottom = -extent;
    c.right = c.top = extent;
    c.near = 20;
    c.far = 110;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 3;
  }
  group.add(sun, sun.target);
  // opposite rim light gives player silhouettes their broadcast edge
  const rim = new THREE.DirectionalLight(cfg.fill, cfg.fillI);
  rim.position.set(-30, 25, -35 * front);
  group.add(rim);
  return {
    group,
    sun,
    exposure: cfg.exp,
    focus: (x, z) => {
      sun.position.set(x + dir.x, dir.y, z + dir.z);
      sun.target.position.set(x, 0, z);
    },
  };
}
