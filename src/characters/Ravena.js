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
import { ravenaFurMaterial } from "../rendering/canvasTextures.js";
import { findPath, collides } from "../world/Collision.js";

// Caminha no escritório (sul da mesa, área acessível — ver Fernanda.js).
export const RAVENA_BED = { x: -20.1, z: -9.4 }; // dentro do escritório (v31)
export const RAVENA_IDLE_REST_SECONDS = 18;
// Dimensões declaradas para o teste de escala/hierarquia.
export const RAVENA_SIZE = { length: 1.62, height: 1.0, width: 0.84 };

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
    this._path = null;
    this._pathGoalKey = null;
    this._repathTimer = 0;
  }

  build() {
    const T = this.T;
    const mat = (color, roughness = 0.85) =>
      new T.MeshStandardMaterial({ color, roughness, metalness: 0.02, flatShading: true });
    const gray = ravenaFurMaterial(T) || mat(0x8b93a1);
    const grayDark = mat(0x6e7684);
    const vc = getVertexColorMaterial(T);
    this.detailNames = [];
    const add = (geo, material, x, y, z, parent = this.root) => {
      const o = new T.Mesh(geo, material);
      o.position.set(x, y, z);
      o.castShadow = true;
      parent.add(o);
      // Registra o nome mesmo se o merge depois fundir a peça.
      let nameValue = "";
      Object.defineProperty(o, "name", {
        get: () => nameValue,
        set: v => { nameValue = v; if (v) this.detailNames.push(v); }
      });
      return o;
    };

    // Corpo musculoso compacto + peito branco.
    const body = add(new T.SphereGeometry(0.46, 13, 10), gray, 0, 0.55, -0.05);
    body.scale.set(0.85, 0.72, 1.35);
    (body.userData ??= {}).noMerge = true;
    body.name = "ravena-body";
    addOutline(T, body, 1.04);
    const chest = add(paintGeometry(T, new T.SphereGeometry(0.27, 12, 9), 0xf6f3ea), vc, 0, 0.46, 0.42);
    chest.scale.set(0.85, 0.95, 0.7);
    chest.name = "peito-branco";
    // Musculatura de bully sem exagero: ombros, pescoço grosso, ancas.
    for (const sx of [-1, 1]) {
      const shoulder = add(paintGeometry(T, new T.SphereGeometry(0.23, 10, 9), 0x848d9c),
        vc, sx * 0.3, 0.58, 0.3);
      shoulder.scale.set(0.75, 1, 1.15);
      shoulder.name = "ombro-musculoso";
      const haunch = add(paintGeometry(T, new T.SphereGeometry(0.26, 12, 9), 0x848d9c),
        vc, sx * 0.3, 0.56, -0.42);
      haunch.scale.set(0.72, 1.05, 1.2);
      haunch.name = "anca-musculosa";
    }
    const neck = add(paintGeometry(T, new T.CylinderGeometry(0.3, 0.36, 0.42, 14), 0x8b93a1),
      vc, 0, 0.66, 0.48);
    neck.rotation.x = 0.7;
    neck.name = "pescoco";
    // Barriga levemente mais clara.
    const belly = add(paintGeometry(T, new T.SphereGeometry(0.36, 12, 9), 0xa7aeb9),
      vc, 0, 0.4, -0.08);
    belly.scale.set(0.8, 0.62, 1.25);

    // Cabeça larga de bully: focinho, nariz, olhos, orelhas caídas.
    const head = new T.Group();
    head.position.set(0, 0.74, 0.62);
    head.name = "ravena-head";
    this.root.add(head);
    this.parts.head = head;
    const skull = add(paintGeometry(T, new T.SphereGeometry(0.31, 12, 9), 0x8b93a1), vc, 0, 0, 0, head);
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
    // Focinho completo: mandíbula, bochechas, narinas, dentes, língua,
    // sobrancelhas e orelhas com parte interna.
    const jaw = add(paintGeometry(T, new T.BoxGeometry(0.3, 0.14, 0.3), 0xf6f3ea), vc, 0, -0.24, 0.24, head);
    jaw.name = "mandibula-branca";
    for (const sx of [-1, 1]) {
      const cheek = add(paintGeometry(T, new T.SphereGeometry(0.13, 10, 9), 0x848d9c),
        vc, sx * 0.24, -0.08, 0.18, head);
      cheek.scale.set(0.8, 0.9, 1);
      add(paintGeometry(T, new T.SphereGeometry(0.032, 8, 7), 0x1d2026),
        vc, sx * 0.05, -0.01, 0.47, head).name = "narina";
      const brow = add(paintGeometry(T, new T.BoxGeometry(0.13, 0.045, 0.05), 0x6e7684),
        vc, sx * 0.15, 0.21, 0.28, head);
      brow.rotation.z = sx * -0.18;
      brow.name = "sobrancelha";
      add(paintGeometry(T, new T.SphereGeometry(0.028, 8, 7), 0xffffff),
        vc, sx * 0.17, 0.13, 0.31, head).name = "olho-brilho";
      const innerEar = add(paintGeometry(T, new T.ConeGeometry(0.06, 0.17, 8), 0xd9a0ae),
        vc, sx * 0.23, 0.27, 0.02, head);
      innerEar.rotation.z = sx * 0.5;
      innerEar.rotation.x = -0.25;
      innerEar.name = "orelha-interna";
      // Presinha inferior aparecendo (charme bully).
      add(paintGeometry(T, new T.ConeGeometry(0.032, 0.1, 7), 0xffffff),
        vc, sx * 0.11, -0.2, 0.38, head).name = "presa";
    }
    const collar = add(paintGeometry(T, new T.TorusGeometry(0.27, 0.045, 8, 18), 0xff7a59), vc, 0, 0.64, 0.5);
    collar.rotation.x = Math.PI / 2.4;
    add(paintGeometry(T, new T.CylinderGeometry(0.07, 0.07, 0.03, 12), 0xf3c64f),
      vc, 0, 0.42, 0.68).rotation.x = Math.PI / 2.4; // medalhinha

    // Pernas curtas com pivô (trote) + patas brancas no chão.
    this.parts.legs = [];
    for (const [x, z] of [[-0.26, 0.34], [0.26, 0.34], [-0.26, -0.4], [0.26, -0.4]]) {
      const hip = new T.Group();
      hip.position.set(x, 0.4, z);
      this.root.add(hip);
      add(paintGeometry(T, new T.CapsuleGeometry(0.1, 0.2, 3, 8), 0x8b93a1), vc, 0, -0.16, 0, hip);
      // Coxa musculosa + canela + pata branca com dedos.
      const thigh = add(paintGeometry(T, new T.SphereGeometry(0.15, 12, 9), 0x848d9c), vc, 0, -0.1, 0, hip);
      thigh.scale.set(0.85, 1.25, 1);
      const paw = add(paintGeometry(T, new T.BoxGeometry(0.18, 0.09, 0.24), 0xf6f3ea), vc, 0, -0.36, 0.04, hip);
      paw.castShadow = false;
      for (let toe = 0; toe < 3; toe++) {
        add(paintGeometry(T, new T.SphereGeometry(0.04, 8, 7), 0xf6f3ea),
          vc, (toe - 1) * 0.06, -0.38, 0.17, hip).name = "pata-dedo";
      }
      mergeByMaterial(T, hip, { castShadow: false, receiveShadow: false });
      this.parts.legs.push(hip);
    }

    // Cauda com pivô na base (abana no update).
    const tail = new T.Group();
    tail.position.set(0, 0.66, -0.62);
    this.root.add(tail);
    const tailMesh = add(new T.CapsuleGeometry(0.065, 0.32, 3, 9), grayDark, 0, 0.14, -0.11, tail);
    const tailTip = add(paintGeometry(T, new T.SphereGeometry(0.075, 10, 8), 0xf6f3ea),
      vc, 0, 0.3, -0.24, tail);
    tailTip.name = "cauda-ponta-branca";
    tailMesh.rotation.x = 0.7;
    (tailMesh.userData ??= {}).noMerge = true;
    tailMesh.castShadow = false;
    this.parts.tail = tail;

    this.root.traverse(o => {
      if (o.name && !this.detailNames.includes(o.name)) {
        this.detailNames.push(o.name);
      }
    });
    (this.root.userData ??= {}).bounds = { ...RAVENA_SIZE };
    this.root.userData.detailNames = this.detailNames;
    mergeByMaterial(T, head, { castShadow: false, receiveShadow: false });
    mergeByMaterial(T, this.root, { castShadow: false, receiveShadow: false });
    this.root.position.set(-1.8, 0, 13.6); // junto à entrada (spawn)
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

  update(dt, pos, heading = 0, collision = null) {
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

    // Rota com colisão (v31): se a linha reta cruza estação/parede/
    // divisória do escritório, segue waypoints A* (portas reais) em
    // vez de atravessar geometria. Sem collision (testes), direto.
    let moveTarget = target;
    const directDist = Math.hypot(
      target.x - this.root.position.x, target.z - this.root.position.z);
    if (collision && directDist > arriveDist) {
      const goalKey = `${Math.round(target.x * 2)}:${Math.round(target.z * 2)}`;
      this._repathTimer = Math.max(0, this._repathTimer - dt);
      const blockedStraight = (() => {
        const steps = Math.max(2, Math.ceil(directDist / 0.4));
        for (let i = 1; i < steps; i++) {
          const t = i / steps;
          if (collides(
            this.root.position.x + (target.x - this.root.position.x) * t,
            this.root.position.z + (target.z - this.root.position.z) * t,
            0.34, collision.all)) return true;
        }
        return false;
      })();
      if (blockedStraight) {
        if (this._pathGoalKey !== goalKey || (!this._path?.length && this._repathTimer <= 0)) {
          this._pathGoalKey = goalKey;
          this._repathTimer = 1.5;
          this._path = findPath(collision.all,
            { x: this.root.position.x, z: this.root.position.z },
            target, 0.34);
        }
        while (this._path?.length &&
               Math.hypot(this._path[0].x - this.root.position.x,
                 this._path[0].z - this.root.position.z) < 0.35) {
          this._path.shift();
        }
        if (this._path?.length) moveTarget = this._path[0];
      } else {
        this._path = null;
        this._pathGoalKey = null;
      }
    }
    const dx = moveTarget.x - this.root.position.x;
    const dz = moveTarget.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);
    const finalDist = Math.hypot(
      target.x - this.root.position.x, target.z - this.root.position.z);
    const moving = finalDist > arriveDist;
    this.resting = wantsRest && !moving;
    if (moving && dist > 0.01) {
      const step = Math.min(
        dt * (finalDist > 8 ? 5.6 : 3.4),
        moveTarget === target ? dist - arriveDist * 0.6 : dist);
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
      const wagSpeed = this.resting ? 3 : finalDist < 3 ? 13 : 7;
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
