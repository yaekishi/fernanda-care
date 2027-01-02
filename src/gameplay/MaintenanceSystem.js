// VS08 (v22): manutenção + manutentores — núcleo puro/testável.
//
// Regras do consenso Muse × ChatGPT:
// - Condição por estação 0–100; desgaste de 1 ponto a cada 1,5 min
//   PRODUZINDO (parada/faminta/falhada não desgasta). Aviso aos 40 sem
//   parar; falha/parada aos 20 com lâmpada vermelha + sinal de alerta
//   sobre a estação e condição no painel Fábrica.
// - Grace period: desgaste só começa depois da 1ª entrega de pedido
//   (tutorial inicial nunca quebra). Condição inicial/migração = 100.
// - Tipo de falha determinístico e testável: base por tipo de estação
//   + contador de falhas da estação, girando mecânica → elétrica →
//   programação. Sem aleatoriedade: mesmo save, mesma sequência.
// - Reparo manual do Sidney: perto da estação, segurar 15 s (cancelável
//   ao soltar/sair do raio), +35 pontos, peças = 5% do custo da estação
//   cobradas atomicamente na conclusão (sem saldo = não repara, nunca
//   saldo negativo).
// - Manutentores: mecânico R$ 12/min, eletricista R$ 18/min, programador
//   R$ 24/min de jogo, máx. 2 por especialidade. Salário cobrado por
//   segundo de jogo enquanto contratado; sem saldo, o salário fica em
//   aberto, o funcionário AGUARDA sem trabalhar (não sai, não negativiza
//   o saldo) e retoma quando houver saldo. Reparo do manutentor: caminha
//   até a estação falhada da SUA especialidade (especialidade errada não
//   repara), 10 s de serviço, +50 pontos, mesmo custo de peças do manual
//   (cobrado atomicamente na conclusão; sem saldo para peças, aguarda
//   junto à estação).
// - Offline: estação automatizada desgasta proporcional às unidades que
//   produziu offline (mesma relação online: 1 ponto a cada 1,5 min de
//   produção efetiva); a produção offline de cada estação é limitada
//   pelo tempo até falhar — nunca produz além da falha nem desgasta
//   abaixo de 20. Ver ProductionSystem.applyOffline.
import { stationPosition } from "../world/Buildings.js";
import { findPath } from "../world/Collision.js";

export const CONDITION_MAX = 100;
export const CONDITION_WARN = 40;
export const CONDITION_FAULT = 20;
export const WEAR_SECONDS_PER_POINT = 90; // 1 ponto / 1,5 min produzindo
export const MANUAL_REPAIR_SECONDS = 15;
export const MANUAL_REPAIR_POINTS = 35;
export const MAINTAINER_REPAIR_SECONDS = 10;
export const MAINTAINER_REPAIR_POINTS = 50;
export const PARTS_COST_RATIO = 0.05;
export const MAX_MAINTAINERS_PER_SPECIALTY = 2;
export const REPAIR_RADIUS = 3.4; // Sidney perto da estação (centro)
export const AGENT_SPEED = 3.4; // unidades/s (Sidney anda a 6)
export const AGENT_RADIUS = 0.4;
export const AGENT_ARRIVE_RADIUS = 2.6; // distância do centro da estação

export const FAULT_TYPES = ["mechanical", "electrical", "programming"];
export const FAULT_LABELS = {
  mechanical: "mecânica",
  electrical: "elétrica",
  programming: "de programação"
};

// Base determinística por tipo de estação: a 1ª falha da Montagem é
// mecânica, da Injeção elétrica, da Soldagem de programação, da
// Calibração mecânica; as seguintes giram pelo contador de falhas.
const FAULT_BASE_BY_STATION = {
  starter: 0, molding: 1, pcb: 2, calibration: 0, warehouse: 0
};
export function faultTypeFor(stationType, faultCount = 0) {
  const base = FAULT_BASE_BY_STATION[stationType] ?? 0;
  const n = Number.isFinite(faultCount) ? Math.max(0, Math.floor(faultCount)) : 0;
  return FAULT_TYPES[(base + n) % FAULT_TYPES.length];
}

export const SPECIALTIES = [
  { id: "mechanical", name: "Mecânico", salaryPerMinute: 12, color: 0xf39a29,
    desc: "Repara falhas mecânicas." },
  { id: "electrical", name: "Eletricista", salaryPerMinute: 18, color: 0xffc93c,
    desc: "Repara falhas elétricas." },
  { id: "programming", name: "Programador", salaryPerMinute: 24, color: 0x2fb3e8,
    desc: "Repara falhas de programação." }
];
export const SPECIALTY_IDS = SPECIALTIES.map(s => s.id);
export function specialtyOf(id) {
  return SPECIALTIES.find(s => s.id === id) || null;
}

// Peças: 5% do custo da estação, arredondado (starter 250, molding 700,
// pcb 1.500, calibration 3.750).
export function partsCostFor(stationCost) {
  return Math.round((Number.isFinite(stationCost) ? stationCost : 0) * PARTS_COST_RATIO);
}

export function conditionOf(building) {
  const c = building?.condition;
  return Number.isFinite(c) ? Math.max(0, Math.min(CONDITION_MAX, c)) : CONDITION_MAX;
}
export function isFaulted(building) {
  return !!building?.faultType && conditionOf(building) <= CONDITION_FAULT;
}
export function isWarning(building) {
  return !isFaulted(building) && conditionOf(building) <= CONDITION_WARN;
}

// Posto de espera de cada manutentor (perto do depósito, fora dos
// colliders): índice global 0..5 espalha sem sobrepor.
export function maintainerPost(index) {
  // v29: fileira central no apron norte, em frente ao galpão e atrás
  // das estações (z=-1.6), do centro para fora. Causa raiz do playtest
  // v26-v28 (3 contratados, 0 vistos): os postos sudoeste
  // (-14.6..-10.8, z=10.6) ficavam FORA do quadro retrato a partir do
  // spawn/estações/expedição (NDC x -3 a -6, harness com THREE real) —
  // os rigs existiam, íntegros, mas ninguém passava por lá. Aqui os 3
  // primeiros nascem no quadro do spawn e todos no pátio central.
  const offsets = [-1.25, 1.25, -3.75, 3.75, -6.25, 6.25];
  return { x: offsets[index % offsets.length], z: -1.6 };
}

// Agentes dos manutentores: lógica pura de deslocamento/serviço, sem
// Three.js. Posições/progresso NÃO são salvos (ao carregar, cada um
// volta ao posto e reavalia as falhas). O visual (rigs) lê `agents`.
// Movimento usa a colisão existente (CollisionWorld.move, resolução por
// eixo) com rota A* (Collision.findPath) até um ponto de reparo ao lado
// da estação — necessário para alcançar estações internas da grade
// cheia (VS10/expansão); o desvio perpendicular antigo travava na
// fileira. Sem rota, cai para o caminho direto com desvio.
export class MaintainerAgents {
  constructor() {
    this.agents = new Map(); // maintainerId -> agente
  }

  _agentFor(maintainer, index) {
    let agent = this.agents.get(maintainer.id);
    if (!agent) {
      const post = maintainerPost(index);
      agent = {
        id: maintainer.id, specialty: maintainer.specialty,
        pos: { ...post }, post, heading: 0, moving: false,
        state: "idle", targetId: null, repairProgress: 0,
        detour: null, detourTime: 0, blockedTime: 0, waitNotified: false,
        path: null, pathTargetId: null, repathTimer: 0
      };
      this.agents.set(maintainer.id, agent);
    }
    agent.specialty = maintainer.specialty;
    return agent;
  }

  // production: ProductionSystem (estado + applyRepair + eventos).
  // collision: CollisionWorld (move com deslize por eixo).
  update(dt, production, collision) {
    if (!(dt > 0)) return;
    const maintainers = production.state.maintainers || [];
    const alive = new Set(maintainers.map(m => m.id));
    for (const id of [...this.agents.keys()]) {
      if (!alive.has(id)) this.agents.delete(id);
    }
    const claimed = new Set();
    maintainers.forEach((maintainer, index) => {
      const agent = this._agentFor(maintainer, index);
      agent.moving = false;

      // Sem salário pago: aguarda no lugar, sem trabalhar.
      if (maintainer.unpaid) {
        agent.state = "unpaid";
        agent.targetId = null;
        agent.path = null; agent.pathTargetId = null;
        agent.repairProgress = 0;
        return;
      }

      // Alvo: estação falhada da especialidade, ainda não reivindicada
      // por outro manutentor neste frame (ordem da lista = prioridade).
      let target = null;
      let targetIndex = -1;
      production.getBuildings().forEach((building, i) => {
        if (target || claimed.has(building.id)) return;
        if (isFaulted(building) && building.faultType === maintainer.specialty) {
          target = building; targetIndex = i;
        }
      });

      if (!target) {
        agent.state = "idle";
        agent.targetId = null;
        agent.path = null; agent.pathTargetId = null;
        agent.repairProgress = 0;
        agent.waitNotified = false;
        this._walkToward(agent, agent.post, dt, collision, 0.25);
        return;
      }
      claimed.add(target.id);
      agent.targetId = target.id;
      const center = stationPosition(targetIndex);
      const dist = Math.hypot(center.x - agent.pos.x, center.z - agent.pos.z);

      if (dist > AGENT_ARRIVE_RADIUS) {
        agent.state = "walking";
        agent.repairProgress = 0;
        this._walkToStation(agent, center, target.id, dt, collision);
        return;
      }

      // No local: serviço de 10 s. Peças cobradas atomicamente no fim
      // (applyRepair); sem saldo, aguarda junto à estação e tenta de
      // novo a cada segundo, avisando uma vez.
      agent.state = "repairing";
      agent.heading = Math.atan2(center.x - agent.pos.x, center.z - agent.pos.z);
      agent.repairProgress += dt / MAINTAINER_REPAIR_SECONDS;
      if (agent.repairProgress >= 1) {
        const result = production.applyRepair(target.id, {
          points: MAINTAINER_REPAIR_POINTS, source: "maintainer",
          specialty: maintainer.specialty
        });
        if (result.ok) {
          agent.state = "idle";
          agent.targetId = null;
          agent.repairProgress = 0;
          agent.waitNotified = false;
        } else if (result.reason === "money") {
          agent.repairProgress = 1 - 1 / MAINTAINER_REPAIR_SECONDS;
          if (!agent.waitNotified) {
            agent.waitNotified = true;
            production.ui?.onMaintenanceEvent?.({
              kind: "parts-wait", building: target, cost: result.cost,
              specialty: maintainer.specialty
            });
          }
        } else {
          agent.state = "idle";
          agent.targetId = null;
          agent.repairProgress = 0;
        }
      }
    });
  }

  // Rota A* até o ponto de reparo mais alcançável ao lado da estação
  // (N/S/L/O a 1,9 do centro, dentro do raio de chegada 2,6). Recalcula
  // ao trocar de alvo ou se a rota acabar sem chegar (throttle 2 s).
  _walkToStation(agent, center, targetId, dt, collision) {
    agent.repathTimer = Math.max(0, (agent.repathTimer || 0) - dt);
    const needPath = agent.pathTargetId !== targetId ||
      (!agent.path?.length && agent.repathTimer <= 0);
    if (needPath) {
      agent.pathTargetId = targetId;
      agent.repathTimer = 2;
      const candidates = [
        { x: center.x, z: center.z + 1.9 },
        { x: center.x, z: center.z - 1.9 },
        { x: center.x + 1.9, z: center.z },
        { x: center.x - 1.9, z: center.z }
      ];
      let best = null;
      for (const goal of candidates) {
        const path = findPath(collision.all, agent.pos, goal, AGENT_RADIUS);
        if (path.length && (!best || path.length < best.length)) best = path;
      }
      agent.path = best;
      agent.detour = null;
      agent.detourTime = 0;
    }
    if (agent.path?.length) {
      while (agent.path.length &&
             Math.hypot(agent.path[0].x - agent.pos.x,
               agent.path[0].z - agent.pos.z) < 0.3) {
        agent.path.shift();
      }
      if (agent.path.length) {
        this._walkToward(agent, agent.path[0], dt, collision, 0.1);
        return;
      }
    }
    // Sem rota (não deveria acontecer na grade atual): caminho direto.
    this._walkToward(agent, center, dt, collision, AGENT_ARRIVE_RADIUS - 0.15);
  }

  _walkToward(agent, goal, dt, collision, arriveDist) {
    const dx = goal.x - agent.pos.x;
    const dz = goal.z - agent.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= arriveDist) { agent.detour = null; return; }

    // Desvio perpendicular temporário quando o caminho direto trava
    // (ex.: estação no caminho): contorna em vez de atravessar.
    let dirX = dx / dist;
    let dirZ = dz / dist;
    if (agent.detourTime > 0 && agent.detour) {
      agent.detourTime -= dt;
      dirX = agent.detour.x;
      dirZ = agent.detour.z;
    }
    const step = Math.min(AGENT_SPEED * dt, dist);
    const beforeX = agent.pos.x;
    const beforeZ = agent.pos.z;
    collision.move(agent.pos, dirX * step, dirZ * step, AGENT_RADIUS);
    const moved = Math.hypot(agent.pos.x - beforeX, agent.pos.z - beforeZ);
    agent.moving = moved > 0.001;
    if (agent.moving) agent.heading = Math.atan2(dirX, dirZ);

    if (moved < step * 0.3 && agent.detourTime <= 0) {
      agent.blockedTime += dt;
      if (agent.blockedTime > 0.35) {
        const side = (agent.pos.x * dz - agent.pos.z * dx) >= 0 ? 1 : -1;
        agent.detour = { x: -dirZ * side, z: dirX * side };
        agent.detourTime = 0.9;
        agent.blockedTime = 0;
      }
    } else {
      agent.blockedTime = 0;
    }
  }
}
