// Ravena v26 (corretiva): American Bully cinza de peito branco em
// proporção de cachorro (corpo ~1,5 de comprimento, ~0,95 de altura —
// bem menor que o Sidney, ~2,6). Cabeça/tronco/patas/cauda/orelhas
// num ÚNICO grupo raiz; o merge relativo ao grupo (mergeStatic v26)
// mantém cada parte no lugar. Segue o Sidney com offset LATERAL (não
// cobre o centro da câmera); se ele ficar parado, vai descansar na
// caminha do escritório da Fernanda e volta quando ele se move.
import {
  addOutline, mergeByMaterial, getVertexColorMaterial, paintGeometry
} from "../rendering/mergeStatic.js";

// Caminha no escritório (sul da mesa, área acessível — ver Fernanda.js).
export const RAVENA_BED = { x: -20.2, z: -5.6 };
export const RAVENA_IDLE_REST_SECONDS = 18;
// Dimensões declaradas para o teste de escala/hierarquia.
export const RAVENA_SIZE = { length: 1.55, height: 0.98, width: 0.78 };

export class Ravena {
  constructor(T, M) {
    this.T = T;
    this.M = M;
    this.root = new T.Group();
    this.root.name = "ravena";
    this.time = 0;
    this.parts = {};
    this._lastPlayerPos = null;
    this._playerIdleTime = 0;
    this.resting = false;
  }

  build() {
    const T = this.T;
    const mat = (color, roughness = 0.85) =>
      new T.MeshStandardMaterial({ color, roughness, metalness: 0.02, flatShading: true });
    const gray = mat(0x8b93a1);
    const grayDark = mat(0x6e7684);
    const vc = getVertexColorMaterial(T);
    const add = (geo, material, x, y, z, parent = this.root) => {
      const o = new T.Mesh(geo, material);
      o.position.set(x, y, z);
      o.castShadow = true;
      parent.add(o);
      return o;
    };

    // Corpo musculoso compacto + peito branco.
    const body = add(new T.SphereGeometry(0.46, 14, 10), gray, 0, 0.55, -0.05);
    body.scale.set(0.85, 0.72, 1.35);
    (body.userData ??= {}).noMerge = true;
    body.name = "ravena-body";
    addOutline(T, body, 1.04);
    const chest = add(paintGeometry(T, new T.SphereGeometry(0.27, 12, 9), 0xf6f3ea), vc, 0, 0.46, 0.42);
    chest.scale.set(0.85, 0.95, 0.7);

    // Cabeça larga de bully: focinho, nariz, olhos, orelhas caídas.
    const head = new T.Group();
    head.position.set(0, 0.74, 0.62);
    head.name = "ravena-head";
    this.root.add(head);
    this.parts.head = head;
    const skull = add(paintGeometry(T, new T.SphereGeometry(0.31, 14, 11), 0x8b93a1), vc, 0, 0, 0, head);
    skull.scale.set(1.08, 0.95, 1);
    add(paintGeometry(T, new T.BoxGeometry(0.32, 0.22, 0.26), 0x6e7684), vc, 0, -0.1, 0.26, head);
    add(paintGeometry(T, new T.SphereGeometry(0.085, 10, 8), 0x33363f), vc, 0, -0.03, 0.4, head);
    add(paintGeometry(T, new T.BoxGeometry(0.12, 0.03, 0.18), 0xed8aa5), vc, 0, -0.22, 0.3, head);
    for (const sx of [-1, 1]) {
      add(paintGeometry(T, new T.SphereGeometry(0.045, 8, 7), 0x33363f), vc, sx * 0.15, 0.1, 0.27, head);
      const ear = add(paintGeometry(T, new T.ConeGeometry(0.1, 0.26, 8), 0x6e7684), vc, sx * 0.23, 0.26, -0.03, head);
      ear.rotation.z = sx * 0.5;
      ear.rotation.x = -0.25;
    }
    const collar = add(paintGeometry(T, new T.TorusGeometry(0.27, 0.045, 8, 18), 0xff7a59), vc, 0, 0.64, 0.5);
    collar.rotation.x = Math.PI / 2.4;

    // Pernas curtas com pivô (trote) + patas brancas no chão.
    this.parts.legs = [];
    for (const [x, z] of [[-0.26, 0.34], [0.26, 0.34], [-0.26, -0.4], [0.26, -0.4]]) {
      const hip = new T.Group();
      hip.position.set(x, 0.4, z);
      this.root.add(hip);
      add(paintGeometry(T, new T.CapsuleGeometry(0.1, 0.2, 3, 8), 0x8b93a1), vc, 0, -0.16, 0, hip);
      const paw = add(paintGeometry(T, new T.BoxGeometry(0.18, 0.09, 0.24), 0xf6f3ea), vc, 0, -0.36, 0.04, hip);
      paw.castShadow = false;
      mergeByMaterial(T, hip, { castShadow: true, receiveShadow: false });
      this.parts.legs.push(hip);
    }

    // Cauda com pivô na base (abana no update).
    const tail = new T.Group();
    tail.position.set(0, 0.66, -0.62);
    this.root.add(tail);
    const tailMesh = add(new T.CapsuleGeometry(0.06, 0.3, 3, 7), grayDark, 0, 0.14, -0.11, tail);
    tailMesh.rotation.x = 0.7;
    (tailMesh.userData ??= {}).noMerge = true;
    tailMesh.castShadow = false;
    this.parts.tail = tail;

    mergeByMaterial(T, head, { castShadow: false, receiveShadow: false });
    mergeByMaterial(T, this.root, { castShadow: false, receiveShadow: false });
    this.root.position.set(-2.2, 0, 5);
    this.M.add(this.root);
    return this;
  }

  // Alvo de acompanhamento: ao lado do Sidney (offset lateral pelo
  // rumo dele), nunca no centro onde a câmera mira.
  followTarget(pos, heading = 0) {
    const sideX = Math.cos(heading) * 1.7;
    const sideZ = -Math.sin(heading) * 1.7;
    return { x: pos.x + sideX, z: pos.z + sideZ };
  }

  update(dt, pos, heading = 0) {
    this.time += dt;
    if (this._lastPlayerPos) {
      const moved = Math.hypot(
        pos.x - this._lastPlayerPos.x, pos.z - this._lastPlayerPos.z);
      this._playerIdleTime = moved > 0.02 ? 0 : this._playerIdleTime + dt;
    }
    this._lastPlayerPos = { x: pos.x, z: pos.z };
    const wantsRest = this._playerIdleTime >= RAVENA_IDLE_REST_SECONDS;
    const target = wantsRest ? RAVENA_BED : this.followTarget(pos, heading);
    const arriveDist = wantsRest ? 0.35 : 0.55;

    const dx = target.x - this.root.position.x;
    const dz = target.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);
    const moving = dist > arriveDist;
    this.resting = wantsRest && !moving;
    if (moving) {
      const step = Math.min(dt * (dist > 8 ? 5.6 : 3.4), dist - arriveDist * 0.6); // corre se longe
      this.root.position.x += (dx / dist) * step;
      this.root.position.z += (dz / dist) * step;
      const targetYaw = Math.atan2(dx, dz);
      let delta = targetYaw - this.root.rotation.y;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      this.root.rotation.y += delta * Math.min(1, dt * 6);
    }
    const t = this.time;
    const trot = moving ? Math.sin(t * 11) * 0.55 : 0;
    if (this.parts.legs) {
      const fold = this.resting ? 1.25 : 0;
      this.parts.legs[0].rotation.x = trot + fold;
      this.parts.legs[3].rotation.x = trot - fold * 0.7;
      this.parts.legs[1].rotation.x = -trot + fold;
      this.parts.legs[2].rotation.x = -trot - fold * 0.7;
    }
    this.root.position.y = moving
      ? Math.abs(Math.sin(t * 11)) * 0.04
      : this.resting
        ? -0.22 + Math.sin(t * 1.6) * 0.008
        : Math.sin(t * 2.2) * 0.008;
    if (this.parts.tail) {
      const wagSpeed = this.resting ? 3 : dist < 3 ? 13 : 7;
      this.parts.tail.rotation.y = Math.sin(t * wagSpeed) * (this.resting ? 0.2 : 0.55);
    }
    if (this.parts.head) {
      this.parts.head.rotation.x = this.resting
        ? 0.45
        : moving ? 0.08 : Math.sin(t * 1.4) * 0.05;
    }
    return moving;
  }
}
