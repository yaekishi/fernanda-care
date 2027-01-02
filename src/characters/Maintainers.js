// Rigs visuais dos manutentores (VS08; rig fundido v23): corpo cartoon com cor
// por especialidade (mecânico laranja, eletricista amarelo, programador
// azul), capacete da mesma cor e caixa de ferramentas na mão. A lógica
// de deslocamento/serviço vive em gameplay/MaintenanceSystem.js
// (MaintainerAgents); aqui só apresentação: posição/rumo do agente,
// balanço de braços ao andar e agachamento leve ao reparar.
import { specialtyOf, maintainerPost } from "../gameplay/MaintenanceSystem.js";
import { buildWorkerRig } from "./Staff.js";

export class MaintainerVisuals {
  constructor(T, manager, materials) {
    this.T = T;
    this.manager = manager;
    this.m = materials;
    this.rigs = new Map(); // maintainerId -> {root, armL, armR, phase}
    this._signature = "";
  }

  _buildRig(specialty) {
    const spec = specialtyOf(specialty);
    // Rig fundido compartilhado (v23): 3 meshes por manutentor.
    return buildWorkerRig(this.T, {
      color: spec ? spec.color : 0xf39a29,
      prop: "toolbox", propColor: 0xd94f4f
    });
  }

  // Cria/remove rigs conforme a lista contratada (assinatura barata).
  sync(maintainers = []) {
    const signature = maintainers.map(m => `${m.id}:${m.specialty}`).join("|");
    if (signature === this._signature &&
        this.rigs.size === maintainers.length) return; // v27: N = N rigs
    this._signature = signature;
    const alive = new Set(maintainers.map(m => m.id));
    for (const [id, rig] of [...this.rigs]) {
      if (!alive.has(id)) {
        this.manager.scene?.remove?.(rig.root);
        rig.root.parent?.remove?.(rig.root);
        this.rigs.delete(id);
      }
    }
    maintainers.forEach((maintainer, index) => {
      if (!this.rigs.has(maintainer.id)) {
        const rig = this._buildRig(maintainer.specialty);
        rig.root.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
        const post = maintainerPost(index);
        rig.root.position.set(post.x, 0, post.z);
        this.manager.add(rig.root);
        this.rigs.set(maintainer.id, rig);
      }
    });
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
        if (rig.legR) rig.legR.rotation.x = swing; // mão da caixa balança menos
        rig.root.position.y = Math.abs(Math.sin(rig.phase)) * 0.06;
      } else if (agent.state === "repairing") {
        rig.phase += dt * 7;
        // Braços trabalhando na estação + agachamento leve ritmado.
        rig.armL.rotation.x = -0.9 + Math.sin(rig.phase) * 0.25;
        rig.armR.rotation.x = -0.9 + Math.cos(rig.phase) * 0.25;
        rig.root.position.y = -0.05 + Math.sin(rig.phase * 2) * 0.02;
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
