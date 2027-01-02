// Ambiente v21 (VS07): céu em gradiente (esfera com shader simples,
// 1 draw call), nuvens cartoon de esferas fundidas num único mesh que
// deriva devagar (1 draw call) e névoa leve combinando com o horizonte.
// makeSky mantido por compatibilidade.
import { mergeByMaterial } from "./mergeStatic.js";

export const SKY_TOP = 0x3fa9e0;
export const SKY_HORIZON = 0xcfeef7;

export function makeSky(T, scene) {
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new T.Color(SKY_TOP) },
      horizonColor: { value: new T.Color(SKY_HORIZON) }
    },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      varying vec3 vWorld;
      void main() {
        float h = clamp(normalize(vWorld).y * 1.6 + 0.12, 0.0, 1.0);
        gl_FragColor = vec4(mix(horizonColor, topColor, pow(h, 0.75)), 1.0);
      }`
  });
  const sky = new T.Mesh(new T.SphereGeometry(170, 20, 12), material);
  sky.name = "sky-gradient";
  (sky.userData ??= {}).noMerge = true;
  scene.add(sky);
  return sky;
}

export class Environment {
  constructor(T, manager) {
    this.T = T;
    this.manager = manager;
    this.clouds = null;
    this.time = 0;
  }

  build() {
    const T = this.T;
    makeSky(T, this.manager.scene || this.manager);
    // Nuvens: ~7 nuvens de 3-4 esferas achatadas, fundidas por material
    // num mesh só que deriva no eixo X e dá a volta.
    const group = new T.Group();
    const cloudMat = new T.MeshStandardMaterial({
      color: 0xffffff, roughness: 1, flatShading: true,
      transparent: true, opacity: 0.92
    });
    const spots = [
      [-38, 30, -46], [-12, 34, -58], [18, 29, -50], [42, 33, -40],
      [-48, 32, -18], [52, 30, -8], [4, 36, -70]
    ];
    for (const [x, y, z] of spots) {
      const puffs = 3 + Math.floor(Math.abs(x) % 2);
      for (let i = 0; i < puffs; i++) {
        const puff = new T.Mesh(
          new T.SphereGeometry(2.6 - i * 0.45, 10, 7), cloudMat);
        puff.position.set(x + i * 2.4 - puffs, y + (i % 2) * 0.7, z);
        puff.scale.set(1.25, 0.55, 1);
        group.add(puff);
      }
    }
    mergeByMaterial(T, group, { receiveShadow: false });
    group.name = "clouds";
    this.clouds = group;
    this.manager.add(group);
    return this;
  }

  update(dt) {
    this.time += dt;
    if (this.clouds) {
      this.clouds.position.x = ((this.time * 0.35 + 60) % 120) - 60;
    }
  }
}
