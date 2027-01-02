// v28: representação visual UNIFICADA da equipe. O painel Equipe
// conta manutentores (maintainers) + automação humana (staff) como
// um time só; o mundo agora também: um único sync(state) garante
// N contados no painel = N rigs visíveis, cada um no seu posto
// aberto com anel colorido no chão (fácil de achar na câmera sul).
// Economia/salários intactos — aqui só apresentação.
import { MaintainerVisuals } from "./Maintainers.js";
import { StaffVisuals } from "./Staff.js";
import { maintainerPost, specialtyOf } from "../gameplay/MaintenanceSystem.js";
import { staffPost, staffRoleOf } from "../gameplay/StaffSystem.js";

// Lista única do time a partir do save (mesma conta do painel).
export function teamRoster(state = {}) {
  const roster = [];
  (state.maintainers || []).forEach((m, index) => {
    roster.push({
      id: m.id, kind: "maintainer", role: m.specialty,
      post: maintainerPost(index),
      color: specialtyOf(m.specialty)?.color ?? 0xf39a29
    });
  });
  for (const m of state.staff || []) {
    roster.push({
      id: m.id, kind: "staff", role: m.role,
      post: staffPost(m.role),
      color: staffRoleOf(m.role)?.color ?? 0x1fa37a
    });
  }
  return roster;
}

export class TeamVisuals {
  constructor(T, manager, materials) {
    this.T = T;
    this.manager = manager;
    this.maintainers = new MaintainerVisuals(T, manager, materials);
    this.staff = new StaffVisuals(T, manager, materials);
    this._rings = null;
    this.count = 0;
  }

  // Anéis de posto instanciados (1 draw call para o time todo).
  _syncRings(roster) {
    const T = this.T;
    if (!T.InstancedMesh) return;
    if (this._rings) {
      this._rings.parent?.remove?.(this._rings);
      this.manager.scene?.remove?.(this._rings);
      this._rings = null;
    }
    if (!roster.length) return;
    const geo = new T.CylinderGeometry(0.72, 0.72, 0.07, 20);
    const mat = T.MeshBasicMaterial
      ? new T.MeshBasicMaterial({ color: 0xffffff })
      : null;
    const rings = new T.InstancedMesh(geo, mat, roster.length);
    rings.frustumCulled = false;
    rings.name = "team-post-rings";
    roster.forEach((member, i) => {
      const matrix = new T.Matrix4();
      const quat = new T.Quaternion();
      if (matrix.compose) {
        matrix.compose(
          new T.Vector3(member.post.x, 0.05, member.post.z),
          quat, new T.Vector3(1, 1, 1));
      }
      rings.setMatrixAt(i, matrix);
      if (rings.setColorAt && T.Color) {
        rings.setColorAt(i, new T.Color(member.color));
      }
    });
    if (rings.instanceMatrix) rings.instanceMatrix.needsUpdate = true;
    if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
    this.manager.add(rings);
    this._rings = rings;
  }

  // sync(state) -> nº de rigs visíveis (== contagem do painel).
  sync(state = {}) {
    const roster = teamRoster(state);
    this.maintainers.sync(state.maintainers || []);
    this.staff.sync(state.staff || []);
    this.count = this.maintainers.rigs.size + this.staff.rigs.size;
    const signature = roster.map(m => `${m.id}:${m.role}`).join("|");
    if (signature !== this._ringSignature) {
      this._ringSignature = signature;
      this._syncRings(roster);
    }
    return this.count;
  }

  update(dt, maintainerAgents, staffAgents) {
    this.maintainers.update(dt, maintainerAgents);
    this.staff.update(dt, staffAgents);
  }
}
