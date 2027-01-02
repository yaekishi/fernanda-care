// VS09 (v23): automação humana — operador logístico + expedidor.
// Núcleo puro/testável (sem Three.js): definições, config saneada e
// agentes que caminham até o posto e agem com intervalo (nunca em loop
// instantâneo). A economia mora no ProductionSystem (operatorBuyRound/
// shipperAct); aqui só deslocamento, cadência e avisos com throttle.
//
// - Operador logístico (R$ 15/min): visível caminhando ao depósito.
//   Quando components < estoque mínimo definido pelo jogador, compra
//   lotes de 100 respeitando capacidade, dinheiro e o orçamento máximo
//   POR RODADA de compra. Se o orçamento da rodada acabar antes de
//   atingir o mínimo, ele AGUARDA (não gasta de novo) até o jogador
//   mudar a config ou repor manualmente — nunca gasta além do
//   orçamento definido. Sem dinheiro/espaço também aguarda e avisa
//   (toast discreto com throttle de 60 s).
// - Expedidor (R$ 15/min): visível na expedição. A cada ação (intervalo
//   de 4 s) entrega o pedido normal quando finished atinge o tamanho,
//   depois o contrato (ou antes, se o jogador priorizar o contrato no
//   toggle persistido), depois vende o excedente acima das reservas.
//   Uma ação por intervalo, sem duplicar, respeitando as reservas.
// - Salários enquanto contratado/ativo, inclusive esperando; sem
//   salário offline; sem saldo aguarda sem negativar (mesma regra dos
//   manutentores, cobrança unificada no ProductionSystem).
import { DEPOT_POINT, SHIPPING_POINT } from "../world/StockPoints.js";
import { AGENT_SPEED, AGENT_RADIUS } from "./MaintenanceSystem.js";
import { findPath } from "../world/Collision.js";

export const STAFF_ROLES = [
  { id: "logistics", name: "Operador logístico", salaryPerMinute: 15,
    color: 0x1fa37a,
    desc: "Compra componentes no depósito quando o estoque cai abaixo do mínimo que você definir." },
  { id: "shipper", name: "Expedidor", salaryPerMinute: 15,
    color: 0x8b5cf6,
    desc: "Entrega pedidos e contratos e vende o excedente na expedição, respeitando as reservas." }
];
export const STAFF_ROLE_IDS = STAFF_ROLES.map(r => r.id);
export function staffRoleOf(id) {
  return STAFF_ROLES.find(r => r.id === id) || null;
}

export const OPERATOR_ACTION_INTERVAL_SECONDS = 3;
export const SHIPPER_ACTION_INTERVAL_SECONDS = 4;
export const OPERATOR_WARN_THROTTLE_SECONDS = 60;

export const DEFAULT_AUTOMATION_CONFIG = {
  minComponents: 200,
  maxBudgetPerBuy: 900,
  contractPriority: false
};

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

// Config do jogador saneada/persistida (schema v8): mínimo 0–10.000,
// orçamento por rodada 0–1.000.000, prioridade do contrato booleana.
export function sanitizeAutomationConfig(raw) {
  const cfg = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return {
    minComponents: clamp(
      Math.floor(Number.isFinite(cfg.minComponents)
        ? cfg.minComponents : DEFAULT_AUTOMATION_CONFIG.minComponents),
      0, 10000),
    maxBudgetPerBuy: clamp(
      Math.floor(Number.isFinite(cfg.maxBudgetPerBuy)
        ? cfg.maxBudgetPerBuy : DEFAULT_AUTOMATION_CONFIG.maxBudgetPerBuy),
      0, 1000000),
    contractPriority: cfg.contractPriority === true
  };
}

// Posto de cada funcionário (ao lado do ponto, fora do collider do
// pad): operador a oeste do depósito, expedidor a leste da expedição.
export function staffPost(role) {
  // v31: pontas do corredor norte dentro do galpão (perto do depósito/expedição e
  // das estações, no caminho natural do jogador). Os postos v28
  // (sudoeste/sudeste, z~7) ficavam fora do quadro retrato do spawn.
  return role === "logistics"
    ? { x: -7.8, z: -1.4 }
    : { x: 7.8, z: -1.4 };
}
// Ponto de trabalho (borda do pad, alcançável sem atravessar o collider).
export function staffWorkPoint(role) {
  return role === "logistics"
    ? { x: DEPOT_POINT.x, z: DEPOT_POINT.z + 2.6 }
    : { x: SHIPPING_POINT.x, z: SHIPPING_POINT.z + 2.6 };
}

export class StaffAgents {
  constructor() {
    this.agents = new Map(); // staffId -> agente
  }

  _agentFor(member) {
    let agent = this.agents.get(member.id);
    if (!agent) {
      const post = staffPost(member.role);
      agent = {
        id: member.id, role: member.role,
        pos: { ...post }, post, heading: 0, moving: false,
        state: "idle", cooldown: 0, warnCooldown: 0,
        budgetBlockKey: null, detour: null, detourTime: 0, blockedTime: 0,
        // v30: histerese da reposição — depois de atingir o mínimo, só
        // uma nova rodada quando o estoque cair abaixo do limiar de
        // rearme (mínimo − lote). Sem isso, cada mergulho de 1 unidade
        // abaixo do mínimo abria rodada nova com orçamento cheio e o
        // operador comprava lote atrás de lote (estoque ~295 com
        // mínimo 200, drenando o saldo no playtest).
        restockArmed: true, path: null, pathGoalKey: null, repathTimer: 0
      };
      this.agents.set(member.id, agent);
    }
    agent.role = member.role;
    return agent;
  }

  // production: ProductionSystem. collision: CollisionWorld.
  update(dt, production, collision) {
    if (!(dt > 0)) return;
    const staff = production.state.staff || [];
    const alive = new Set(staff.map(m => m.id));
    for (const id of [...this.agents.keys()]) {
      if (!alive.has(id)) this.agents.delete(id);
    }
    for (const member of staff) {
      const agent = this._agentFor(member);
      agent.moving = false;
      agent.cooldown = Math.max(0, agent.cooldown - dt);
      agent.warnCooldown = Math.max(0, agent.warnCooldown - dt);

      // Sem salário pago: aguarda no lugar, sem trabalhar.
      if (member.unpaid) {
        agent.state = "unpaid";
        continue;
      }
      if (member.role === "logistics") {
        this._updateLogistics(agent, dt, production, collision);
      } else if (member.role === "shipper") {
        this._updateShipper(agent, dt, production, collision);
      }
    }
  }

  _updateLogistics(agent, dt, production, collision) {
    const config = production.getAutomationConfig();
    const components = production.state.components;
    const lot = production.getComponentLot?.() || 100;
    // Rearme da histerese: nova rodada só abaixo de (mínimo − lote);
    // com mínimo ≤ lote, o rearme é o próprio mínimo.
    const rearmBelow = config.minComponents > lot
      ? config.minComponents - lot
      : config.minComponents;
    if (components < rearmBelow) agent.restockArmed = true;
    if (components >= config.minComponents) agent.restockArmed = false;
    const needsBuy = agent.restockArmed &&
      components < config.minComponents;
    if (!needsBuy) {
      agent.state = "idle";
      if (components >= config.minComponents) agent.budgetBlockKey = null;
      this._walkPath(agent, agent.post, "post", dt, collision, 0.25);
      return;
    }
    const work = staffWorkPoint("logistics");
    const dist = Math.hypot(work.x - agent.pos.x, work.z - agent.pos.z);
    if (dist > 0.6) {
      agent.state = "walking";
      this._walkPath(agent, work, "depot", dt, collision, 0.35);
      return;
    }
    agent.state = "working";
    agent.heading = Math.atan2(
      DEPOT_POINT.x - agent.pos.x, DEPOT_POINT.z - agent.pos.z);
    if (agent.cooldown > 0) return;
    agent.cooldown = OPERATOR_ACTION_INTERVAL_SECONDS;

    // Orçamento da rodada esgotado antes do mínimo: aguarda até a
    // config mudar (chave diferente) ou o estoque atingir o mínimo
    // por reposição manual. Não gasta além do orçamento definido.
    const blockKey = `${config.minComponents}|${config.maxBudgetPerBuy}`;
    if (agent.budgetBlockKey === blockKey) {
      this._warn(agent, production, "budget");
      return;
    }
    const result = production.operatorBuyRound();
    if (result.ok) {
      agent.budgetBlockKey = null;
      production.ui?.onAutomationEvent?.({
        kind: "operator-buy", lots: result.lots, spent: result.spent,
        components: production.state.components
      });
      if (result.budgetExhausted &&
          production.state.components < config.minComponents) {
        agent.budgetBlockKey = blockKey;
        this._warn(agent, production, "budget");
      }
    } else {
      if (result.reason === "budget") agent.budgetBlockKey = blockKey;
      this._warn(agent, production, result.reason);
    }
  }

  _warn(agent, production, reason) {
    if (agent.warnCooldown > 0) return;
    agent.warnCooldown = OPERATOR_WARN_THROTTLE_SECONDS;
    production.ui?.onAutomationEvent?.({ kind: "operator-blocked", reason });
  }

  _updateShipper(agent, dt, production, collision) {
    const work = staffWorkPoint("shipper");
    const dist = Math.hypot(work.x - agent.pos.x, work.z - agent.pos.z);
    if (dist > 0.6) {
      agent.state = "walking";
      this._walkPath(agent, work, "shipping", dt, collision, 0.35);
      return;
    }
    agent.heading = Math.atan2(
      SHIPPING_POINT.x - agent.pos.x, SHIPPING_POINT.z - agent.pos.z);
    if (agent.cooldown > 0) {
      agent.state = "working";
      return;
    }
    // Uma ação por intervalo: entregar/vender nunca em loop instantâneo.
    const action = production.shipperAct();
    agent.state = action ? "working" : "idle";
    agent.cooldown = SHIPPER_ACTION_INTERVAL_SECONDS;
    if (action) {
      production.ui?.onAutomationEvent?.({ kind: "shipper-action", action });
    }
  }

  // v30: rota A* (mesma dos manutentores) até o posto/ponto de
  // trabalho. O desvio perpendicular simples travava o operador em
  // oscilação no caminho posto→depósito (harness: parado em
  // (-7,4; 2,4) por >3 min sem nunca chegar/comprar) — por isso o
  // playtest não via o operador andar/comprar de forma consistente.
  _walkPath(agent, goal, goalKey, dt, collision, arriveDist) {
    agent.repathTimer = Math.max(0, (agent.repathTimer || 0) - dt);
    const dist = Math.hypot(goal.x - agent.pos.x, goal.z - agent.pos.z);
    if (dist <= arriveDist) { agent.path = null; agent.pathGoalKey = null; return; }
    const needPath = agent.pathGoalKey !== goalKey ||
      (!agent.path?.length && agent.repathTimer <= 0);
    if (needPath) {
      agent.pathGoalKey = goalKey;
      agent.repathTimer = 2;
      agent.path = findPath(collision.all, agent.pos, goal, AGENT_RADIUS + 0.15);
      agent.detour = null;
      agent.detourTime = 0;
    }
    if (agent.path?.length) {
      // Consome vários waypoints por tick (grade de 0,5): sem isso, um
      // dt grande andaria só 0,5 por atualização.
      let budget = AGENT_SPEED * dt;
      while (budget > 0 && agent.path.length) {
        const wp = agent.path[0];
        const dx = wp.x - agent.pos.x;
        const dz = wp.z - agent.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.05) { agent.path.shift(); continue; }
        const step = Math.min(budget, d);
        const beforeX = agent.pos.x;
        const beforeZ = agent.pos.z;
        collision.move(agent.pos, dx / d * step, dz / d * step, AGENT_RADIUS);
        const moved = Math.hypot(agent.pos.x - beforeX, agent.pos.z - beforeZ);
        agent.moving = moved > 0.001;
        if (agent.moving) agent.heading = Math.atan2(dx, dz);
        budget -= step;
        if (moved < step * 0.3) break; // travado: repath no próximo ciclo
        if (step >= d - 0.001) agent.path.shift();
      }
      if (agent.path.length) return;
      if (Math.hypot(goal.x - agent.pos.x, goal.z - agent.pos.z) <= arriveDist) return;
    }
    this._walkToward(agent, goal, dt, collision, arriveDist);
  }

  // Mesmo deslocamento com colisão/desvio dos manutentores.
  _walkToward(agent, goal, dt, collision, arriveDist) {
    const dx = goal.x - agent.pos.x;
    const dz = goal.z - agent.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= arriveDist) { agent.detour = null; return; }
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
