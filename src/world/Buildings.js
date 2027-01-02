// Persistent 3D factory stations generated from the saved building catalog.
// VS10 (v24): camada de estações instanciada/fundida globalmente para a
// expansão (até 16 estações) caber no guardrail de cena com a equipe
// completa: corpos/bases/contornos/molduras de baia fundem por material
// (mergeStatic) e roletes/produtos/lâmpadas/alertas são 1 InstancedMesh
// cada para TODAS as estações (antes ~9 meshes por estação). O pulso de
// produção saiu do corpo (fundido) e ficou na lâmpada/produtos.
// Baias: livre liberada = moldura teal sólida no chão; bloqueada por
// expansão = moldura âmbar segmentada com cantos (visível antes de
// comprar); ocupada = base da estação cobre a moldura.
import { STATION_GRID, bayPosition } from "./Collision.js";
import { mergeByMaterial } from "../rendering/mergeStatic.js";
import {
  machinePlateMaterial, atlasUv, MACHINE_PLATES
} from "../rendering/canvasTextures.js";

// Posição mundial da estação de índice i (feedback/partículas).
export function stationPosition(index) {
  const { x, z } = bayPosition(index);
  return { x, y: 1.6, z };
}

const LAMP_COLORS = {
  on: 0x2ee6b8, warn: 0xffd23c, red: 0xe83a3a, dark: 0x2e3d4d
};
const MAX_BAYS = STATION_GRID.cols * STATION_GRID.maxRows; // 16

export class Buildings {
  constructor(T, manager, materials) {
    this.T = T; this.manager = manager; this.m = materials;
    this.root = new T.Group(); this.manager.add(this.root);
    this.stations = []; // {type,x,z,phase}
    this.lampStates = []; // "on" | "warn" | "red" | "dark"
    this.alertVisible = [];
    this._dynamic = null;
    this._lampMaterial = null;
  }

  clear() {
    for (const child of [...this.root.children]) {
      this.root.remove(child);
      child.traverse?.(o => { o.geometry?.dispose?.(); });
    }
    this.stations = [];
    this.lampStates = [];
    this.alertVisible = [];
    this._dynamic = null;
  }

  getLampState(index) { return this.lampStates[index] || "dark"; }
  isAlertVisible(index) { return !!this.alertVisible[index]; }

  sync(savedBuildings = [], expansionLevel = 0) {
    this.clear();
    const T = this.T, m = this.m;
    const limit = Math.min(
      MAX_BAYS, STATION_GRID.cols * STATION_GRID.baseRows +
        Math.max(0, Math.min(2, Math.floor(expansionLevel) || 0)) * STATION_GRID.cols);
    const staticGroup = new T.Group();
    const box = (geo, mat, x, y, z) => {
      const o = new T.Mesh(geo, mat);
      o.position.set(x, y, z);
      staticGroup.add(o);
      return o;
    };
    const palette = {
      starter: m.coral, molding: m.blue, pcb: m.yellow,
      calibration: m.teal, warehouse: m.concrete
    };
    const plateMaterial = machinePlateMaterial(T);

    // Molduras de baia (livres liberadas × bloqueadas por expansão).
    for (let i = 0; i < MAX_BAYS; i++) {
      if (i < savedBuildings.length) continue; // ocupada: base cobre
      const { x, z } = bayPosition(i);
      const hw = 1.5, hd = 1.4, t = 0.14, y = 0.05;
      if (i < limit) {
        // Liberada e livre: moldura teal sólida.
        box(new T.BoxGeometry(hw * 2, 0.06, t), m.teal, x, y, z - hd);
        box(new T.BoxGeometry(hw * 2, 0.06, t), m.teal, x, y, z + hd);
        box(new T.BoxGeometry(t, 0.06, hd * 2), m.teal, x - hw, y, z);
        box(new T.BoxGeometry(t, 0.06, hd * 2), m.teal, x + hw, y, z);
      } else {
        // Bloqueada: cantos âmbar segmentados + postes baixos nos
        // cantos — lê como "terreno reservado para expansão".
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            box(new T.BoxGeometry(0.85, 0.07, t), m.orange,
              x + sx * (hw - 0.42), y, z + sz * hd);
            box(new T.BoxGeometry(t, 0.07, 0.85), m.orange,
              x + sx * hw, y, z + sz * (hd - 0.42));
            box(new T.BoxGeometry(0.16, 0.55, 0.16), m.orange,
              x + sx * hw, 0.28, z + sz * hd);
          }
        }
      }
    }

    savedBuildings.forEach((data, index) => {
      const type = data.type || "starter";
      const { x: gx, z: gz } = bayPosition(index);
      this.stations.push({ type, x: gx, z: gz, phase: index * 0.7 });
      this.lampStates.push("on");
      this.alertVisible.push(false);
      const B = (geo, mat, x, y, z) => box(geo, mat, gx + x, y, gz + z);
      const cyl = (r, h, mat, x, y, z, segments = 12) =>
        B(new T.CylinderGeometry(r, r, h, segments), mat, x, y, z);
      // Marked bay base + powered conveyor with yellow safety edges
      // (roletes são instanciados, ver _buildDynamic).
      B(new T.BoxGeometry(2.85, 0.12, 2.65), m.dark, 0, 0.08, 0);
      B(new T.BoxGeometry(2.35, 0.18, 1.05), m.dark, 0, 0.62, 0.65);
      B(new T.BoxGeometry(2.55, 0.1, 0.12), m.yellow, 0, 0.78, 1.2);
      B(new T.BoxGeometry(2.35, 0.1, 0.12), m.yellow, 0, 0.78, 0.1);
      // Machine body differs by station type.
      if (type === "starter") {
        B(new T.BoxGeometry(1.25, 1.25, 1.05), m.coral, -0.48, 1.32, -0.45);
        B(new T.BoxGeometry(0.72, 0.65, 0.72), m.yellow, 0.38, 1.03, -0.42);
        B(new T.BoxGeometry(0.12, 0.95, 0.12), m.navy, 0.38, 1.72, -0.42);
      } else if (type === "molding") {
        B(new T.BoxGeometry(1.5, 1.55, 1.35), m.blue, -0.25, 1.45, -0.45);
        B(new T.BoxGeometry(0.72, 0.95, 0.8), m.dark, 0.62, 1.2, -0.45);
        cyl(0.42, 0.2, m.yellow, -0.25, 2.25, -0.45);
        B(new T.BoxGeometry(0.16, 0.8, 0.16), m.navy, -0.25, 1.95, -0.45);
      } else if (type === "pcb") {
        B(new T.BoxGeometry(1.6, 1.35, 1.35), m.navy, -0.25, 1.35, -0.45);
        B(new T.BoxGeometry(1.25, 0.16, 1.05), m.teal, -0.25, 2.08, -0.45);
        for (let x = -0.65; x <= 0.2; x += 0.42) {
          B(new T.BoxGeometry(0.12, 0.55, 0.12), m.yellow, x, 2.38, -0.45);
        }
        B(new T.BoxGeometry(0.45, 0.45, 0.45), m.coral, 0.65, 1.15, -0.45);
      } else if (type === "calibration") {
        B(new T.BoxGeometry(1.55, 1.55, 1.35), m.teal, -0.25, 1.45, -0.45);
        B(new T.BoxGeometry(0.9, 0.95, 0.12), m.dark, -0.25, 1.48, 0.25);
        B(new T.BoxGeometry(0.65, 0.42, 0.08), m.blue, -0.25, 1.75, 0.34);
        for (let x = -0.72; x <= 0.2; x += 0.46) {
          cyl(0.12, 0.16, m.yellow, x, 2.28, -0.45, 10);
        }
      } else if (type === "warehouse") {
        B(new T.BoxGeometry(1.8, 1.65, 1.5), m.concrete, -0.25, 1.42, -0.45);
        for (let y = 1; y <= 2.05; y += 0.52) {
          B(new T.BoxGeometry(1.55, 0.08, 1.25), m.navy, -0.25, y, -0.45);
          for (let x = -0.8; x <= 0.25; x += 0.52) {
            B(new T.BoxGeometry(0.42, 0.38, 0.38),
              Math.round(x * 10) % 2 ? m.yellow : m.coral, x, y + 0.22, -0.45);
          }
        }
      }
      // Entrada de material (caixas de componentes a oeste da esteira)
      // e saída (rampa/chute a leste): fluxo legível sem HUD.
      B(new T.BoxGeometry(0.5, 0.42, 0.5), m.blue, -1.18, 0.35, 0.65);
      B(new T.BoxGeometry(0.42, 0.36, 0.42), m.coral, -1.18, 0.74, 0.65);
      const chute = B(new T.BoxGeometry(0.62, 0.1, 0.8), m.concrete, 1.22, 0.55, 0.65);
      chute.rotation.z = -0.42;
      // Poste da lâmpada de status (a lâmpada instanciada senta nele).
      B(new T.BoxGeometry(0.14, 2.3, 0.14), m.navy, 0.98, 1.65, -0.75); // poste da lâmpada (v28: alto)
      // Plaqueta da máquina (atlas canvas por tipo, fundida num mesh):
      // nome + faixa de segurança na frente da estação.
      if (plateMaterial && T.PlaneGeometry) {
        const plateIndex = Math.max(0,
          MACHINE_PLATES.findIndex(p => p.type === type));
        const plate = B(
          atlasUv(new T.PlaneGeometry(1.35, 0.34), plateIndex, MACHINE_PLATES.length),
          plateMaterial, -0.25, 1.02, 0.32);
        plate.name = `machine-plate-${type}`;
      }
      // Detalhes de silhueta por tipo (v26): prensa, funil, pórtico,
      // painel de calibração — máquina reconhecível, não caixa genérica.
      if (type === "starter") {
        B(new T.BoxGeometry(0.16, 1.5, 0.16), m.navy, -0.95, 1.35, -0.45);
        B(new T.BoxGeometry(0.95, 0.18, 0.5), m.navy, -0.55, 2.12, -0.45);
      } else if (type === "molding") {
        const hopper = cyl(0.55, 0.7, m.coral, -0.25, 2.75, -0.45, 10);
        hopper.scale.set(1, 1, 1);
        B(new T.BoxGeometry(0.3, 0.35, 0.3), m.dark, -0.25, 2.32, -0.45);
      } else if (type === "pcb") {
        B(new T.BoxGeometry(0.14, 1.15, 0.14), m.coral, -1.05, 1.65, 0.65);
        B(new T.BoxGeometry(0.14, 1.15, 0.14), m.coral, 0.55, 1.65, 0.65);
        B(new T.BoxGeometry(1.75, 0.16, 0.2), m.coral, -0.25, 2.28, 0.65);
      } else if (type === "calibration") {
        B(new T.BoxGeometry(0.1, 0.9, 0.1), m.navy, 0.72, 1.7, -0.1);
        B(new T.BoxGeometry(0.62, 0.48, 0.08), m.dark, 0.72, 2.3, -0.1);
        B(new T.BoxGeometry(0.5, 0.36, 0.04), m.teal, 0.72, 2.3, -0.05);
      } else if (type === "warehouse") {
        B(new T.BoxGeometry(0.14, 2.3, 0.14), m.orange, -1.15, 1.35, 0.55);
        B(new T.BoxGeometry(0.14, 2.3, 0.14), m.orange, 0.65, 1.35, 0.55);
        B(new T.BoxGeometry(1.95, 0.16, 0.16), m.orange, -0.25, 2.52, 0.55);
      }
      // Silhueta física própria por tipo (v27): prensa/molde, bancada
      // eletrônica, medição, braço montador, prateleira — não é só cor.
      if (type === "starter") {
        // Braço montador articulado sobre a esteira.
        const armA = B(new T.BoxGeometry(0.18, 1.1, 0.18), m.orange, -0.95, 1.5, 0.65);
        armA.rotation.z = 0.5;
        const armB = B(new T.BoxGeometry(0.15, 0.9, 0.15), m.orange, -0.45, 2.0, 0.65);
        armB.rotation.z = -0.9;
        B(new T.SphereGeometry(0.17, 10, 8), m.navy, -0.95, 1.05, 0.65);
        B(new T.ConeGeometry(0.16, 0.34, 8), m.dark, -0.05, 1.78, 0.65);
      } else if (type === "molding") {
        // Prensa vertical: colunas + travessa + molde bipartido + funil cônico.
        for (const sx of [-1, 1]) {
          B(new T.CylinderGeometry(0.11, 0.11, 2.2, 8), m.navy, -0.25 + sx * 0.62, 1.55, -0.45);
        }
        B(new T.BoxGeometry(1.55, 0.34, 1.15), m.navy, -0.25, 2.68, -0.45);
        B(new T.BoxGeometry(0.95, 0.42, 0.85), m.concrete, -0.25, 1.02, -0.45);
        const funnel = B(new T.CylinderGeometry(0.52, 0.16, 0.62, 12), m.yellow, 0.62, 2.15, -0.45);
        funnel.rotation.z = 0.0;
      } else if (type === "pcb") {
        // Bancada eletrônica: placa verde inclinada com chips + lupa.
        const board = B(new T.BoxGeometry(1.35, 0.08, 0.95), m.grass, -0.25, 1.62, 0.28);
        board.rotation.x = -0.42;
        for (let i = 0; i < 4; i++) {
          B(new T.BoxGeometry(0.24, 0.1, 0.18), m.dark, -0.72 + i * 0.32, 1.78, 0.2);
        }
        B(new T.TorusGeometry(0.3, 0.05, 8, 18), m.navy, 0.55, 2.05, 0.3);
        const lampArm = B(new T.BoxGeometry(0.09, 0.85, 0.09), m.navy, 0.78, 1.65, 0.05);
        lampArm.rotation.z = 0.35;
      } else if (type === "calibration") {
        // Medição: anel de calibração + mostrador redondo + sonda.
        const ring = B(new T.TorusGeometry(0.52, 0.09, 10, 22), m.orange, -0.25, 1.95, 0.32);
        ring.rotation.x = 0.15;
        B(new T.CylinderGeometry(0.3, 0.3, 0.12, 16), m.white, 0.62, 2.0, 0.18)
          .rotation.x = Math.PI / 2;
        B(new T.BoxGeometry(0.05, 0.24, 0.05), m.red, 0.62, 2.08, 0.27);
        const probe = B(new T.CylinderGeometry(0.05, 0.02, 0.7, 8), m.navy, -0.85, 1.7, 0.35);
        probe.rotation.z = 0.45;
      } else if (type === "warehouse") {
        // Prateleira alta com caixas em 3 níveis (sem esteira produtiva).
        for (const sx of [-1, 1]) {
          B(new T.BoxGeometry(0.16, 2.7, 0.16), m.orange, -0.25 + sx * 0.85, 1.5, -0.95);
          B(new T.BoxGeometry(0.16, 2.7, 0.16), m.orange, -0.25 + sx * 0.85, 1.5, 0.05);
        }
        B(new T.BoxGeometry(1.95, 0.14, 1.2), m.orange, -0.25, 2.88, -0.45);
      }
      // v28: SEM caixa de contorno igual em toda estação — a casca
      // 1,78³ de costas dominava a silhueta e todas liam como a mesma
      // caixa. A identidade vem do corpo/peças próprias de cada tipo.
    });

    mergeByMaterial(T, staticGroup, {
      receiveShadow: true,
      castOnlyMaterials: Object.values(palette)
    });
    this.root.add(staticGroup);
    this._buildDynamic();
    this.update(0, false, []);
  }

  // Parte dinâmica instanciada: 4 InstancedMesh no total, qualquer
  // que seja o número de estações (0 = nenhum).
  _buildDynamic() {
    const T = this.T, m = this.m;
    const n = this.stations.length;
    if (!n || !T.InstancedMesh) { this._dynamic = null; return; }
    const make = (geo, mat, count) => {
      const mesh = new T.InstancedMesh(geo, mat, count);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.userData.noMerge = true;
      // Instâncias espalhadas pela fábrica: sem frustum culling por
      // bounding sphere da geometria base (sumiria ao girar a câmera).
      mesh.frustumCulled = false;
      this.root.add(mesh);
      return mesh;
    };
    if (!this._lampMaterial && T.MeshBasicMaterial) {
      this._lampMaterial = new T.MeshBasicMaterial({ color: 0xffffff });
    }
    const rollers = make(
      new T.CylinderGeometry(0.105, 0.105, 1.02, 8), m.concrete, n * 2);
    const products = make(
      new T.BoxGeometry(0.28, 0.22, 0.28), m.yellow, n * 3);
    const lamps = make(
      new T.SphereGeometry(0.31, 12, 10),
      this._lampMaterial || m.teal, n); // esfera grande em TODA estação (v28)
    const alerts = make(new T.ConeGeometry(0.42, 0.85, 4), m.red, n);
    // Peça móvel por estação (prensa/cabeçote/pórtico): sobe-desce ou
    // desliza produzindo; congela faminta/quebrada (v26).
    const movers = make(new T.BoxGeometry(0.55, 0.4, 0.55), m.orange, n);
    if (products.setColorAt && T.Color) {
      for (let i = 0; i < n * 3; i++) {
        products.setColorAt(i, new T.Color(i % 2 ? 0xf3c64f : 0xf07c65));
      }
      if (products.instanceColor) products.instanceColor.needsUpdate = true;
    }
    this._dynamic = { rollers, products, lamps, alerts, movers };
  }

  _setInstance(mesh, index, x, y, z, euler, scale = 1) {
    const T = this.T;
    const matrix = new T.Matrix4();
    const quat = new T.Quaternion();
    if (quat.setFromEuler && T.Euler) {
      quat.setFromEuler(new T.Euler(euler.x || 0, euler.y || 0, euler.z || 0));
    }
    const s = typeof scale === "number"
      ? new T.Vector3(scale, scale, scale)
      : new T.Vector3(scale.x, scale.y, scale.z);
    if (matrix.compose) matrix.compose(new T.Vector3(x, y, z), quat, s);
    mesh.setMatrixAt(index, matrix);
  }

  // starved (C2): sem componentes, estações produtoras param — esteira
  // e roletes congelam e a lâmpada fica vermelha até repor no depósito.
  // Armazém não produz, então nunca entra em estado faminto.
  // VS08: states[i] = {condition, faultType} — falhada para, lâmpada
  // vermelha piscando e alerta visível balançando; aviso (≤40) âmbar.
  update(dt, starved = false, states = []) {
    const dyn = this._dynamic;
    this.stations.forEach((station, index) => {
      const state = states[index] || {};
      const faulted = !!state.faultType && (state.condition ?? 100) <= 20;
      const warning = !faulted && (state.condition ?? 100) <= 40;
      const warehouse = station.type === "warehouse";
      const active = !warehouse && !starved && !faulted;
      if (active || warehouse || faulted) station.phase += dt;
      const phase = station.phase;

      let lampState;
      let lampScale = 1;
      if (faulted) {
        lampState = Math.floor(phase * 4) % 2 ? "red" : "dark";
        lampScale = 1.35 + Math.sin(phase * 10) * 0.25;
      } else if (warning) {
        lampState = "warn";
        lampScale = 1.2;
      } else if (starved && !warehouse) {
        lampState = "red";
      } else {
        lampState = Math.floor(phase * 2) % 2 ? "on" : "warn";
        lampScale = 1 + Math.sin(phase * 6) * 0.22;
      }
      this.lampStates[index] = lampState;
      this.alertVisible[index] = faulted;
      if (!dyn) return;

      const { x: gx, z: gz } = station;
      // Lâmpada de status (cor por instância + pulso de escala).
      this._setInstance(dyn.lamps, index, gx + 0.98, 2.95, gz - 0.75, {},
        { x: lampScale, y: faulted ? 1.2 : 1, z: lampScale });
      if (dyn.lamps.setColorAt && this.T.Color) {
        dyn.lamps.setColorAt(index, new this.T.Color(LAMP_COLORS[lampState]));
      }
      // Alerta de falha (escala 0 = invisível, sem draw call extra).
      this._setInstance(dyn.alerts, index,
        gx, 3.35 + (faulted ? Math.sin(phase * 5) * 0.16 : 0), gz - 0.45,
        { x: Math.PI, y: Math.PI / 4 + (faulted ? Math.sin(phase * 5) * 0.35 : 0) },
        faulted ? 1 : 0);
      // Roletes girando (congelam faminto/falhada).
      for (let r = 0; r < 2; r++) {
        this._setInstance(dyn.rollers, index * 2 + r,
          gx + (r ? 0.9 : -0.9), 0.53, gz + 0.65,
          { x: phase * 2.8, z: Math.PI / 2 });
      }
      // Peça móvel: prensa (starter/molding/calibration) sobe-desce
      // sobre o corpo; pórtico (pcb) desliza sobre a esteira; armazém
      // tem garfo parado. Faminta/quebrada congela (phase não anda).
      if (dyn.movers) {
        if (station.type === "pcb") {
          this._setInstance(dyn.movers, index,
            gx - 0.25 + Math.sin(phase * 2.2) * 0.62, 2.02, gz + 0.65, {},
            { x: 0.7, y: 0.55, z: 0.7 });
        } else if (warehouse) {
          this._setInstance(dyn.movers, index, gx - 0.25, 2.3, gz + 0.55, {},
            { x: 1.5, y: 0.3, z: 0.5 });
        } else if (station.type === "molding") {
          // Prensa: bloco largo descendo sobre o molde.
          this._setInstance(dyn.movers, index,
            gx - 0.25, 1.95 + Math.abs(Math.sin(phase * 3.2)) * 0.42,
            gz - 0.45, {}, { x: 1.7, y: 0.8, z: 1.4 });
        } else if (station.type === "calibration") {
          this._setInstance(dyn.movers, index,
            gx - 0.25, 2.35 + Math.sin(phase * 4.4) * 0.14,
            gz - 0.1, {}, { x: 0.45, y: 0.45, z: 0.45 });
        } else {
          this._setInstance(dyn.movers, index,
            gx - 0.35, 2.05 + Math.abs(Math.sin(phase * 3.2)) * 0.34,
            gz - 0.45, {});
        }
      }
      // Produtos viajando na esteira.
      for (let i = 0; i < 3; i++) {
        const travel = ((phase * 0.72 + i * 0.78) % 2.05) - 1.025;
        this._setInstance(dyn.products, index * 3 + i,
          gx + travel, 0.82 + Math.sin(phase * 4 + i) * 0.025, gz + 0.65, {});
      }
    });
    if (dyn) {
      for (const mesh of Object.values(dyn)) {
        if (mesh.instanceMatrix) mesh.instanceMatrix.needsUpdate = true;
      }
      if (dyn.lamps.instanceColor) dyn.lamps.instanceColor.needsUpdate = true;
    }
  }
}
