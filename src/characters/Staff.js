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
export function buildWorkerRig(T, { color, prop = "toolbox", propColor = 0xd94f4f }) {
  const material = getVertexColorMaterial(T);
  const root = new T.Group();
  const body = new T.Group();
  const addPart = (geo, hex, x, y, z, parent = body) => {
    const mesh = new T.Mesh(paintGeometry(T, geo, hex), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  // Tronco + cabeça + capacete fundidos em 1 mesh; pernas articuladas
  // abaixo (pés no chão, balanço ao andar — v26).
  addPart(new T.BoxGeometry(0.54, 0.3, 0.38), 0x22365c, 0, 0.92, 0);
  addPart(new T.CapsuleGeometry(0.42, 0.62, 4, 8), color, 0, 1.28, 0);
  addPart(new T.SphereGeometry(0.34, 12, 10), 0xf2b183, 0, 2.02, 0);
  const helmet = addPart(
    new T.SphereGeometry(0.38, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    color, 0, 2.14, 0);
  helmet.scale.y = 0.85;
  root.add(body);
  mergeByMaterial(T, body, { castShadow: true, receiveShadow: false });

  // Braços articulados no ombro (balanço ao andar); prop fundido no
  // braço direito.
  const mkArm = (side, withProp) => {
    const pivot = new T.Group();
    pivot.position.set(0.5 * side, 1.58, 0);
    const arm = new T.Mesh(
      paintGeometry(T, new T.CapsuleGeometry(0.13, 0.52, 3, 7), color), material);
    arm.position.y = -0.34;
    pivot.add(arm);
    if (withProp) {
      const geo = prop === "clipboard"
        ? new T.BoxGeometry(0.36, 0.48, 0.05)
        : new T.BoxGeometry(0.42, 0.26, 0.24);
      const propMesh = new T.Mesh(paintGeometry(T, geo, propColor), material);
      propMesh.position.set(0, -0.78, 0.1);
      if (prop === "clipboard") propMesh.rotation.x = -0.5;
      pivot.add(propMesh);
    }
    root.add(pivot);
    mergeByMaterial(T, pivot, { castShadow: false, receiveShadow: false });
    return pivot;
  };
  const armL = mkArm(-1, false);
  const armR = mkArm(1, true);
  // Pernas com pivô no quadril (calça + bota fundidas por perna).
  const mkLeg = side => {
    const pivot = new T.Group();
    pivot.position.set(0.17 * side, 0.92, 0);
    const leg = new T.Mesh(
      paintGeometry(T, new T.CapsuleGeometry(0.15, 0.52, 3, 7), 0x22365c), material);
    leg.position.y = -0.42;
    pivot.add(leg);
    const boot = new T.Mesh(
      paintGeometry(T, new T.BoxGeometry(0.26, 0.14, 0.42), 0x263344), material);
    boot.position.set(0, -0.85, 0.06);
    pivot.add(boot);
    root.add(pivot);
    mergeByMaterial(T, pivot, { castShadow: false, receiveShadow: false });
    return pivot;
  };
  const legL = mkLeg(-1);
  const legR = mkLeg(1);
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
