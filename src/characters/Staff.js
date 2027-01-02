// Rigs visuais da equipe (VS09/v23): operador logístico (uniforme
// verde-azulado + caixa de componentes) e expedidor (uniforme roxo +
// prancheta), visíveis caminhando aos postos de depósito/expedição.
// A lógica vive em gameplay/StaffSystem.js (StaffAgents); aqui só
// apresentação: posição/rumo do agente e balanço de braços ao andar.
//
// buildWorkerRig é compartilhado com os manutentores (VS08): corpo
// fundido em 1 mesh com vertex colors + 2 braços articulados = 3
// meshes por funcionário (antes 8), para a cena estimada ficar dentro
// do guardrail mesmo com equipe completa.
import {
  mergeByMaterial, getVertexColorMaterial, paintGeometry
} from "../rendering/mergeStatic.js";
import { staffRoleOf, staffPost } from "../gameplay/StaffSystem.js";

// Rig de funcionário: uniforme da cor dada, capacete/boné da mesma
// cor, pele, calça azul-marinho, botas escuras e prop na mão direita
// (caixa de ferramentas/componentes ou prancheta).
export const WORKER_BOUNDS = { width: 1.15, height: 2.5, depth: 0.85 };

export function buildWorkerRig(T, { color, prop = "toolbox", propColor = 0xd94f4f }) {
  const material = getVertexColorMaterial(T);
  const root = new T.Group();
  const body = new T.Group();
  const detailNames = [];
  const addPart = (geo, hex, x, y, z, parent = body, name = "") => {
    const mesh = new T.Mesh(paintGeometry(T, geo, hex), material);
    mesh.position.set(x, y, z);
    if (name) { mesh.name = name; detailNames.push(name); }
    parent.add(mesh);
    return mesh;
  };
  const skin = 0xf2b183;
  // Tronco/cabeça/capacete detalhados fundidos em 1 mesh (vertex
  // colors); pernas/braços articulados abaixo.
  addPart(new T.BoxGeometry(0.54, 0.3, 0.38), 0x22365c, 0, 0.92, 0, body, "quadril");
  addPart(new T.CapsuleGeometry(0.42, 0.6, 3, 9), color, 0, 1.3, 0, body, "uniforme-tronco");
  // Colete/faixas refletivas + cinto + crachá + bolsos.
  addPart(new T.CylinderGeometry(0.44, 0.45, 0.13, 14), 0xe8f2f5, 0, 1.42, 0, body, "faixa-refletiva");
  addPart(new T.CylinderGeometry(0.44, 0.45, 0.13, 14), 0xe8f2f5, 0, 1.14, 0, body, "faixa-refletiva");
  addPart(new T.CylinderGeometry(0.43, 0.44, 0.14, 14), 0x263344, 0, 0.98, 0, body, "cinto");
  addPart(new T.BoxGeometry(0.16, 0.22, 0.05), 0xffffff, 0.2, 1.58, 0.4, body, "cracha");
  addPart(new T.BoxGeometry(0.16, 0.07, 0.055), 0x2fb3e8, 0.2, 1.66, 0.4, body, "cracha-foto");
  for (const sx of [-1, 1]) {
    addPart(new T.BoxGeometry(0.2, 0.24, 0.07), color, sx * 0.24, 1.02, 0.38, body, "bolso-uniforme");
    const fold = addPart(new T.BoxGeometry(0.05, 0.5, 0.05), 0x263344, sx * 0.4, 1.3, 0.16, body, "dobra-uniforme");
    fold.rotation.z = sx * 0.1;
  }
  // Cabeça: rosto completo em geometria (olhos/sobrancelhas/nariz/boca/
  // orelhas), cabelo sob o capacete.
  const skull = addPart(new T.SphereGeometry(0.34, 13, 9), skin, 0, 2.02, 0, body, "cabeca");
  skull.scale.set(0.96, 1.02, 0.98);
  for (const sx of [-1, 1]) {
    addPart(new T.SphereGeometry(0.05, 10, 8), 0xffffff, sx * 0.13, 2.06, 0.31, body, "olho-branco");
    addPart(new T.SphereGeometry(0.032, 9, 7), 0x263344, sx * 0.13, 2.06, 0.35, body, "olho");
    const brow = addPart(new T.BoxGeometry(0.13, 0.04, 0.03), 0x3a2a1c, sx * 0.13, 2.18, 0.32, body, "sobrancelha");
    brow.rotation.z = sx * -0.12;
    addPart(new T.SphereGeometry(0.065, 10, 8), 0xf2a0a0, sx * 0.22, 1.94, 0.27, body, "bochecha");
    const ear = addPart(new T.SphereGeometry(0.085, 10, 8), skin, sx * 0.33, 2.0, 0, body, "orelha");
    ear.scale.set(0.45, 0.8, 0.65);
    const sideHair = addPart(new T.CapsuleGeometry(0.09, 0.22, 4, 9), 0x3a2a1c,
      sx * 0.3, 1.94, -0.1, body, "cabelo-lateral");
    sideHair.rotation.z = sx * 0.12;
  }
  const nose = addPart(new T.SphereGeometry(0.06, 10, 8), 0xe89a6b, 0, 1.97, 0.34, body, "nariz");
  nose.scale.set(0.8, 1.15, 0.9);
  const mouth = addPart(new T.TorusGeometry(0.09, 0.022, 8, 14, Math.PI), 0xb84a3a,
    0, 1.88, 0.31, body, "boca");
  mouth.rotation.z = Math.PI;
  addPart(new T.CapsuleGeometry(0.24, 0.18, 3, 9), 0x3a2a1c, 0, 1.9, -0.27, body, "cabelo-nuca");
  // Capacete da cor da função: casco, crista, aba e alça.
  const helmet = addPart(
    new T.SphereGeometry(0.39, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    color, 0, 2.16, 0, body, "capacete-casco");
  helmet.scale.y = 0.9;
  addPart(new T.BoxGeometry(0.12, 0.11, 0.62), color, 0, 2.46, -0.02, body, "capacete-crista");
  addPart(new T.CylinderGeometry(0.45, 0.47, 0.06, 18), color, 0, 2.2, 0, body, "capacete-aba");
  addPart(new T.BoxGeometry(0.52, 0.05, 0.24), color, 0, 2.18, 0.44, body, "capacete-aba-frontal");
  root.add(body);
  mergeByMaterial(T, body, { castShadow: true, receiveShadow: false });

  // Braços articulados: manga com faixa, antebraço, mão com dedos;
  // prop detalhado fundido no braço direito.
  const mkArm = (side, withProp) => {
    const pivot = new T.Group();
    pivot.position.set(0.5 * side, 1.58, 0);
    const arm = new T.Mesh(
      paintGeometry(T, new T.CapsuleGeometry(0.14, 0.5, 3, 9), color), material);
    arm.position.y = -0.32;
    arm.name = "braco-manga";
    detailNames.push(arm.name);
    pivot.add(arm);
    const band = new T.Mesh(
      paintGeometry(T, new T.CylinderGeometry(0.15, 0.16, 0.12, 11), 0xe8f2f5), material);
    band.position.y = -0.52;
    pivot.add(band);
    const hand = new T.Mesh(
      paintGeometry(T, new T.SphereGeometry(0.11, 11, 9), skin), material);
    hand.position.set(0, -0.72, 0.02);
    hand.scale.set(0.85, 1.1, 0.6);
    hand.name = "mao";
    detailNames.push(hand.name);
    pivot.add(hand);
    for (let f = 0; f < 4; f++) {
      const finger = new T.Mesh(
        paintGeometry(T, new T.CapsuleGeometry(0.028, 0.07, 3, 7), skin), material);
      finger.position.set((f - 1.5) * 0.048, -0.86, 0.03);
      pivot.add(finger);
    }
    if (withProp) {
      if (prop === "clipboard") {
        const board = new T.Mesh(
          paintGeometry(T, new T.BoxGeometry(0.38, 0.5, 0.05), 0x8a6f4d), material);
        board.position.set(0, -0.82, 0.14);
        board.rotation.x = -0.5;
        board.name = "prancheta";
        detailNames.push(board.name);
        pivot.add(board);
        const paper = new T.Mesh(
          paintGeometry(T, new T.BoxGeometry(0.32, 0.42, 0.02), propColor), material);
        paper.position.set(0, -0.8, 0.19);
        paper.rotation.x = -0.5;
        pivot.add(paper);
        const clip = new T.Mesh(
          paintGeometry(T, new T.BoxGeometry(0.16, 0.07, 0.04), 0x263344), material);
        clip.position.set(0, -0.6, 0.24);
        clip.rotation.x = -0.5;
        pivot.add(clip);
      } else {
        const boxMesh = new T.Mesh(
          paintGeometry(T, new T.BoxGeometry(0.44, 0.28, 0.26), propColor), material);
        boxMesh.position.set(0, -0.86, 0.1);
        boxMesh.name = prop === "crate" ? "caixa-componentes" : "caixa-ferramentas";
        detailNames.push(boxMesh.name);
        pivot.add(boxMesh);
        const lid = new T.Mesh(
          paintGeometry(T, new T.BoxGeometry(0.47, 0.08, 0.29), 0x263344), material);
        lid.position.set(0, -0.7, 0.1);
        pivot.add(lid);
        const handle = new T.Mesh(
          paintGeometry(T, new T.TorusGeometry(0.13, 0.03, 8, 14, Math.PI), 0x263344), material);
        handle.position.set(0, -0.66, 0.1);
        pivot.add(handle);
      }
    }
    root.add(pivot);
    mergeByMaterial(T, pivot, { castShadow: false, receiveShadow: false });
    return pivot;
  };
  const armL = mkArm(-1, false);
  const armR = mkArm(1, true);
  // Pernas: calça com bolso/faixa + bota com solado/biqueira.
  const mkLeg = side => {
    const pivot = new T.Group();
    pivot.position.set(0.17 * side, 0.92, 0);
    const leg = new T.Mesh(
      paintGeometry(T, new T.CapsuleGeometry(0.16, 0.5, 3, 9), 0x22365c), material);
    leg.position.y = -0.42;
    leg.name = "calca";
    detailNames.push(leg.name);
    pivot.add(leg);
    const pocket = new T.Mesh(
      paintGeometry(T, new T.BoxGeometry(0.07, 0.24, 0.28), 0x1a2c4a), material);
    pocket.position.set(0.17 * side, -0.36, 0.02);
    pivot.add(pocket);
    const stripe = new T.Mesh(
      paintGeometry(T, new T.CylinderGeometry(0.17, 0.18, 0.11, 11), 0xe8f2f5), material);
    stripe.position.y = -0.72;
    pivot.add(stripe);
    const boot = new T.Mesh(
      paintGeometry(T, new T.SphereGeometry(0.17, 11, 9), 0x263344), material);
    boot.position.set(0, -0.88, 0.08);
    boot.scale.set(0.9, 0.6, 1.3);
    boot.name = "bota";
    detailNames.push(boot.name);
    pivot.add(boot);
    const sole = new T.Mesh(
      paintGeometry(T, new T.BoxGeometry(0.32, 0.09, 0.5), 0x141e2a), material);
    sole.position.set(0, -0.95, 0.07);
    pivot.add(sole);
    root.add(pivot);
    mergeByMaterial(T, pivot, { castShadow: false, receiveShadow: false });
    return pivot;
  };
  const legL = mkLeg(-1);
  const legR = mkLeg(1);
  (root.userData ??= {}).detailNames = detailNames;
  root.userData.detailCount = detailNames.length;
  root.userData.bounds = { ...WORKER_BOUNDS };
  return { root, armL, armR, legL, legR, phase: Math.random() * 6 };
}

export class StaffVisuals {
  constructor(T, manager, materials) {
    this.T = T;
    this.manager = manager;
    this.m = materials;
    this.rigs = new Map(); // staffId -> rig
    this._signature = "";
  }

  sync(staff = []) {
    const signature = staff.map(m => `${m.id}:${m.role}`).join("|");
    // v27: assinatura igual mas contagem divergente = reconstrói
    // (N contratados tem que ser N rigs, sempre).
    if (signature === this._signature && this.rigs.size === staff.length) return;
    this._signature = signature;
    const alive = new Set(staff.map(m => m.id));
    for (const [id, rig] of [...this.rigs]) {
      if (!alive.has(id)) {
        this.manager.scene?.remove?.(rig.root);
        rig.root.parent?.remove?.(rig.root);
        this.rigs.delete(id);
      }
    }
    for (const member of staff) {
      if (this.rigs.has(member.id)) continue;
      const spec = staffRoleOf(member.role);
      const rig = buildWorkerRig(this.T, {
        color: spec ? spec.color : 0x1fa37a,
        prop: member.role === "shipper" ? "clipboard" : "crate",
        propColor: member.role === "shipper" ? 0xf2f0e5 : 0xf3c64f
      });
      rig.root.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
      const post = staffPost(member.role);
      rig.root.position.set(post.x, 0, post.z);
      this.manager.add(rig.root);
      this.rigs.set(member.id, rig);
    }
  }

  update(dt, agents) {
    for (const [id, rig] of this.rigs) {
      const agent = agents.get(id);
      if (!agent) continue;
      rig.root.position.set(agent.pos.x, 0, agent.pos.z);
      rig.root.rotation.y = agent.heading;
      if (agent.moving) {
        rig.phase += dt * 9;
        const swing = Math.sin(rig.phase) * 0.55;
        rig.armL.rotation.x = swing;
        rig.armR.rotation.x = -swing * 0.7;
        if (rig.legL) rig.legL.rotation.x = -swing;
        if (rig.legR) rig.legR.rotation.x = swing;
        rig.root.position.y = Math.abs(Math.sin(rig.phase)) * 0.06;
      } else if (agent.state === "working") {
        rig.phase += dt * 6;
        rig.armL.rotation.x = -0.7 + Math.sin(rig.phase) * 0.2;
        rig.armR.rotation.x = -0.7 + Math.cos(rig.phase) * 0.2;
        rig.root.position.y = 0;
      } else {
        // Idle vivo (v29): balanço suave de braços/respiração no posto,
        // para ler como pessoa esperando, não estátua.
        rig.phase += dt * 2.2;
        rig.armL.rotation.x = Math.sin(rig.phase) * 0.12;
        rig.armR.rotation.x = Math.sin(rig.phase + Math.PI) * 0.12;
        if (rig.legL) rig.legL.rotation.x *= 0.85;
        if (rig.legR) rig.legR.rotation.x *= 0.85;
        rig.root.position.y = Math.abs(Math.sin(rig.phase)) * 0.02;
      }
    }
  }
}
