// Ravena v21 (VS07): American Bully cinza de peito branco — orelhas,
// focinho, olhos, cauda animada (abana sempre, mais rápido perto do
// Sidney) e trote com pernas balançando ao seguir o jogador. Vira na
// direção do movimento. Projeta sombra; contorno sutil no corpo.
import {
  addOutline, mergeByMaterial, getVertexColorMaterial, paintGeometry
} from "../rendering/mergeStatic.js";

export class Ravena {
  constructor(T, M) {
    this.T = T;
    this.M = M;
    this.root = new T.Group();
    this.time = 0;
    this.parts = {};
  }

  build() {
    const T = this.T;
    const mat = (color, roughness = 0.85) =>
      new T.MeshStandardMaterial({ color, roughness, metalness: 0.02, flatShading: true });
    const gray = mat(0x8b93a1);
    const grayDark = mat(0x6e7684);
    const add = (geo, material, x, y, z, parent = this.root) => {
      const o = new T.Mesh(geo, material);
      o.position.set(x, y, z);
      o.castShadow = true;
      parent.add(o);
      return o;
    };

    // Corpo musculoso + peito branco.
    const body = add(new T.SphereGeometry(0.8, 14, 10), gray, 0, 0.88, 0);
    body.scale.set(1.05, 0.78, 1.35);
    (body.userData ??= {}).noMerge = true;
    addOutline(T, body, 1.04);
    const vc = getVertexColorMaterial(T);
    const chest = add(paintGeometry(T, new T.SphereGeometry(0.42, 12, 9), 0xf6f3ea), vc, 0, 0.72, 0.78);
    chest.scale.set(0.9, 1, 0.7);

    // Cabeça larga de bully: focinho, nariz, olhos, orelhas caídas.
    const head = new T.Group();
    head.position.set(0, 1.18, 1.02);
    this.root.add(head);
    this.parts.head = head;
    const skull = add(paintGeometry(T, new T.SphereGeometry(0.52, 14, 11), 0x8b93a1), vc, 0, 0, 0, head);
    skull.scale.set(1.08, 0.95, 1);
    add(paintGeometry(T, new T.BoxGeometry(0.52, 0.36, 0.42), 0x6e7684), vc, 0, -0.16, 0.42, head);
    add(paintGeometry(T, new T.SphereGeometry(0.14, 10, 8), 0x33363f), vc, 0, -0.05, 0.64, head);
    add(paintGeometry(T, new T.BoxGeometry(0.2, 0.05, 0.3), 0xed8aa5), vc, 0, -0.36, 0.48, head); // língua
    for (const sx of [-1, 1]) {
      add(paintGeometry(T, new T.SphereGeometry(0.07, 8, 7), 0x33363f), vc, sx * 0.24, 0.16, 0.44, head);
      const ear = add(paintGeometry(T, new T.ConeGeometry(0.17, 0.42, 8), 0x6e7684), vc, sx * 0.38, 0.42, -0.05, head);
      ear.rotation.z = sx * 0.5;
      ear.rotation.x = -0.25;
    }
    // Coleira coral com plaquinha.
    const collar = add(paintGeometry(T, new T.TorusGeometry(0.44, 0.07, 8, 18), 0xff7a59), vc, 0, 1.02, 0.82);
    collar.rotation.x = Math.PI / 2.4;

    // Pernas com pivô (trote) + patas brancas.
    this.parts.legs = [];
    for (const [x, z] of [[-0.42, 0.55], [0.42, 0.55], [-0.42, -0.62], [0.42, -0.62]]) {
      const hip = new T.Group();
      hip.position.set(x, 0.62, z);
      this.root.add(hip);
      add(paintGeometry(T, new T.CapsuleGeometry(0.17, 0.34, 3, 8), 0x8b93a1), vc, 0, -0.26, 0, hip);
      const paw = add(paintGeometry(T, new T.BoxGeometry(0.3, 0.14, 0.4), 0xf6f3ea), vc, 0, -0.55, 0.06, hip);
      paw.castShadow = false;
      // Perna+pata fundidas (vertex colors): trote continua no pivô.
      mergeByMaterial(T, hip, { castShadow: true, receiveShadow: false });
      this.parts.legs.push(hip);
    }

    // Cauda com pivô na base (abana no update).
    const tail = new T.Group();
    tail.position.set(0, 1.05, -1.02);
    this.root.add(tail);
    const tailMesh = add(new T.CapsuleGeometry(0.1, 0.5, 3, 7), grayDark, 0, 0.22, -0.18, tail);
    tailMesh.rotation.x = 0.7;
    (tailMesh.userData ??= {}).noMerge = true;
    tailMesh.castShadow = false;
    this.parts.tail = tail;

    // Cabeça/peito/coleira fundidos (vertex colors, v23).
    mergeByMaterial(T, head, { castShadow: false, receiveShadow: false });
    mergeByMaterial(T, this.root, { castShadow: false, receiveShadow: false });
    this.root.position.set(-3, 0, 5);
    this.M.add(this.root);
    return this;
  }

  update(dt, pos) {
    this.time += dt;
    const dx = pos.x - this.root.position.x;
    const dz = pos.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);
    const moving = dist > 1.6;
    if (moving) {
      const step = Math.min(dt * 2.6, dist - 1.4);
      this.root.position.x += (dx / dist) * step;
      this.root.position.z += (dz / dist) * step;
      const targetYaw = Math.atan2(dx, dz);
      let delta = targetYaw - this.root.rotation.y;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      this.root.rotation.y += delta * Math.min(1, dt * 6);
    }
    // Trote + bob quando segue; respiração quando parada.
    const t = this.time;
    const trot = moving ? Math.sin(t * 11) * 0.55 : 0;
    if (this.parts.legs) {
      this.parts.legs[0].rotation.x = trot;
      this.parts.legs[3].rotation.x = trot;
      this.parts.legs[1].rotation.x = -trot;
      this.parts.legs[2].rotation.x = -trot;
    }
    this.root.position.y = moving
      ? Math.abs(Math.sin(t * 11)) * 0.05
      : Math.sin(t * 2.2) * 0.012;
    if (this.parts.tail) {
      const wagSpeed = dist < 3 ? 13 : 7;
      this.parts.tail.rotation.y = Math.sin(t * wagSpeed) * 0.55;
    }
    if (this.parts.head) {
      this.parts.head.rotation.x = moving ? 0.08 : Math.sin(t * 1.4) * 0.05;
    }
    return moving;
  }
}
