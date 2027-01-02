// Schema v10 (VS11/v25): marketing/reputação + primeira sessão —
// reputation (0–1000), campaign ativa (id/tempos em gameTime, bônus do
// catálogo), reputationStats e tutorialWelcomeSeen (boas-vindas da
// Fernanda uma única vez). Migração v9→v10 segura/idempotente:
// reputação inferida dos fatos (pedidos/contratos já resolvidos, sem
// dinheiro novo e sem bônus retroativo em contrato ativo), sem
// campanha, stats zeradas, boas-vindas marcadas como vistas para quem
// já tem progresso (veterano não recebe tutorial de novo).
// Schema v9 (VS10/v24): P&D + expansão — research {efficiency,
// logistics, quality} (0–3 cada), expansion (0–2, baias 8→12→16) e
// researchStats. Migração v8→v9 segura/idempotente: P&D zerado,
// expansão inferida das estações já construídas (save antigo sem
// limite explícito não perde estação), stats zeradas. Capacidade de
// componentes passa a somar o bônus de logística.
// Schema v8 (VS09/v23): contratos + automação humana — gameTime
// (tempo de jogo acumulado em segundos, base dos prazos de contrato;
// offline não avança), contracts {cycle, offers, active}, staff
// (operador logístico/expedidor, máx. 1 por função), automationConfig
// {minComponents, maxBudgetPerBuy, contractPriority} e
// automationStats. Migração v7→v8 segura/idempotente: quadro de
// ofertas determinístico do ciclo 0, sem contrato ativo, sem
// funcionários, config padrão, stats zeradas. Saneamento em
// Contracts.js/StaffSystem.js (reward/fee/penalty recalculados).
// Schema v7 (VS08/v22): manutenção — condition/faultType/faultCount por
// estação, maintainers contratados, salaryAcc (fração de salário do
// minuto corrente) e maintenanceStats (peças/salários/falhas/reparos/
// tempo parado, para simulação e diagnóstico). Migração v6→v7 segura:
// condição 100, sem falha, sem funcionários, stats zeradas. Saneamento:
// condição clamp 0–100; faultType válido só com condição ≤20 (senão é
// limpo; condição ≤20 sem tipo válido recebe o tipo determinístico);
// manutentores com especialidade válida, máx. 2 por especialidade.
// Schema v6 (VS06-C3): missões da Fernanda — missionIndex +
// missionsDone (ids únicos) + contadores componentsBoughtTotal /
// surplusSoldTotal (fatos das missões de compra/venda). Migração
// v5→v6: missões já cumpridas pelos fatos são marcadas SEM recompensa
// retroativa (ver missionsDoneFromFacts em gameplay/Missions.js).
// Schema v5 (VS06-C2): loop de estoque — components (matéria-prima) e
// finished (produto acabado). Jogo novo começa com 50 componentes.
// Migração v4→v5 (uma única vez, na primeira leitura do save antigo):
// 100 componentes de cortesia e finished = excedente real já produzido
// além dos pedidos entregues, clamp(produced - ordersDelivered*100,
// 0, 1000) — produced é contador acumulado e nunca decresce, então o
// excedente pode passar de 100 e é preservado. Dinheiro, estações e
// pedidos são preservados. Save já em v5 nunca recebe a cortesia de novo.
// Saneamento: estoques inteiros, nunca negativos/NaN/acima da capacidade.
import { MISSION_IDS, firstPendingIndex, missionsDoneFromFacts } from "../gameplay/Missions.js";
import {
  CONDITION_FAULT, FAULT_TYPES, SPECIALTY_IDS,
  MAX_MAINTAINERS_PER_SPECIALTY, faultTypeFor
} from "../gameplay/MaintenanceSystem.js";
import {
  emptyContractState, sanitizeContractState
} from "../gameplay/Contracts.js";
import {
  STAFF_ROLE_IDS, DEFAULT_AUTOMATION_CONFIG, sanitizeAutomationConfig
} from "../gameplay/StaffSystem.js";
import {
  emptyResearch, sanitizeResearch, sanitizeExpansion,
  expansionNeededFor, logisticsCapacityBonus,
  emptyResearchStats, sanitizeResearchStats
} from "../gameplay/Research.js";
import {
  sanitizeReputation, sanitizeCampaign, reputationFromFacts,
  emptyReputationStats, sanitizeReputationStats
} from "../gameplay/Reputation.js";

export const SAVE_VERSION = 10;

// Espelha os tipos de BUILDING_CATALOG (ProductionSystem.js); teste
// automatizado confere que as duas listas continuam iguais.
export const BUILDING_TYPES = ["starter", "molding", "pcb", "calibration", "warehouse"];

// Capacidade de componentes: base + bônus por armazém (warehouse) +
// bônus de logística do P&D (VS10, +1.000/nível).
// ProductionSystem usa as mesmas constantes.
export const COMPONENT_CAPACITY_BASE = 1000;
export const WAREHOUSE_CAPACITY_BONUS = 1000;
export const MAX_FINISHED = 100000;

export const SAVE_SCHEMA = {
  version: SAVE_VERSION,
  lastSavedAt: 0,
  money: 12500,
  machineBuilt: false,
  produced: 0,
  ordersDelivered: 0,
  buildings: [],
  unlockedTier: 1,
  experience: 0,
  components: 50,
  finished: 0,
  missionIndex: 0,
  missionsDone: [],
  componentsBoughtTotal: 0,
  surplusSoldTotal: 0,
  maintainers: [],
  salaryAcc: 0,
  maintenanceStats: {
    partsSpentTotal: 0, salariesPaidTotal: 0,
    faultsTotal: 0, repairsTotal: 0, downtimeSeconds: 0
  },
  gameTime: 0,
  contracts: null, // preenchido com emptyContractState() no normalize
  staff: [],
  automationConfig: { ...DEFAULT_AUTOMATION_CONFIG },
  automationStats: {
    autoBuyLotsTotal: 0, autoBuySpentTotal: 0,
    shipperDeliveriesTotal: 0, shipperContractDeliveriesTotal: 0,
    shipperSurplusSoldTotal: 0, shipperSurplusEarnedTotal: 0,
    staffSalariesPaidTotal: 0,
    contractsCompletedTotal: 0, contractsExpiredTotal: 0,
    contractsCancelledTotal: 0, contractRevenueTotal: 0,
    contractFeesTotal: 0, contractPenaltiesTotal: 0
  },
  research: emptyResearch(),
  expansion: 0,
  researchStats: emptyResearchStats(),
  reputation: 0,
  campaign: null,
  reputationStats: emptyReputationStats(),
  tutorialWelcomeSeen: false
};

const MAX_BUILDINGS = 200;
const MAX_MONEY = 1e12;

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function componentCapacity(buildings = [], research = null) {
  const warehouses = buildings.filter(b => b && b.type === "warehouse").length;
  return COMPONENT_CAPACITY_BASE + warehouses * WAREHOUSE_CAPACITY_BONUS +
    logisticsCapacityBonus(research);
}

// Um dado só conta como save se for objeto simples com cara de save;
// qualquer outra coisa (JSON corrompido, número, array) faz o SaveManager
// tentar o backup em vez de normalizar lixo para um estado inventado.
export function looksLikeSave(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  return (
    Number.isFinite(data.version) ||
    Number.isFinite(data.money) ||
    Array.isArray(data.buildings) ||
    typeof data.machineBuilt === "boolean"
  );
}

function sanitizeBuildings(raw, oldVersion = 0) {
  const list = Array.isArray(raw) ? raw : [];
  const seenIds = new Set();
  const buildings = [];
  for (const entry of list) {
    if (buildings.length >= MAX_BUILDINGS) break;
    if (!entry || typeof entry !== "object") continue;
    if (!BUILDING_TYPES.includes(entry.type)) continue;
    let id = typeof entry.id === "string" && entry.id ? entry.id : `${entry.type}-${buildings.length}`;
    while (seenIds.has(id)) id = `${id}-x`;
    seenIds.add(id);
    const level = clamp(Math.floor(finiteOr(entry.level, 1)), 1, 99);
    // Manutenção (v7): save antigo migra com condição cheia e sem falha.
    const faultCount = oldVersion >= 7
      ? clamp(Math.floor(finiteOr(entry.faultCount, 0)), 0, 1e9) : 0;
    let condition = oldVersion >= 7
      ? clamp(finiteOr(entry.condition, 100), 0, 100) : 100;
    let faultType = null;
    if (entry.type === "warehouse") condition = 100; // armazém não produz nem desgasta
    if (oldVersion >= 7 && entry.type !== "warehouse" && condition <= CONDITION_FAULT) {
      condition = Math.max(condition, CONDITION_FAULT);
      faultType = FAULT_TYPES.includes(entry.faultType)
        ? entry.faultType : faultTypeFor(entry.type, faultCount);
    }
    buildings.push({
      id, type: entry.type, level, automated: entry.automated === true,
      condition, faultType, faultCount
    });
  }
  return buildings;
}

export function normalizeSave(data) {
  // Sem save (jogo novo): padrão com 50 componentes, sem cortesia.
  if (!looksLikeSave(data)) {
    return {
      ...SAVE_SCHEMA, buildings: [], missionsDone: [], maintainers: [],
      maintenanceStats: { ...SAVE_SCHEMA.maintenanceStats },
      contracts: emptyContractState(), staff: [],
      automationConfig: { ...DEFAULT_AUTOMATION_CONFIG },
      automationStats: { ...SAVE_SCHEMA.automationStats },
      research: emptyResearch(), expansion: 0,
      researchStats: emptyResearchStats(),
      reputation: 0, campaign: null,
      reputationStats: emptyReputationStats(),
      tutorialWelcomeSeen: false
    };
  }

  const old = data;
  const buildings = sanitizeBuildings(old.buildings, finiteOr(old.version, 0));
  const legacyMachine = !!old.machineBuilt;
  if (legacyMachine && !buildings.some(b => b.type === "starter")) {
    buildings.unshift({
      id: "legacy-starter", type: "starter", level: 1, automated: false,
      condition: 100, faultType: null, faultCount: 0
    });
  }

  const produced = clamp(finiteOr(old.produced, 0), 0, Number.MAX_SAFE_INTEGER);
  const ordersDelivered = clamp(Math.floor(finiteOr(old.ordersDelivered, 0)), 0, 1e9);
  const oldVersion = finiteOr(old.version, 0);
  // P&D/expansão (v9): migração entra zerada; expansão nunca abaixo do
  // necessário para as estações já construídas (ninguém perde estação).
  const research = oldVersion >= 9 ? sanitizeResearch(old.research) : emptyResearch();
  const expansion = Math.max(
    oldVersion >= 9 ? sanitizeExpansion(old.expansion) : 0,
    expansionNeededFor(buildings.length));
  const researchStats = oldVersion >= 9
    ? sanitizeResearchStats(old.researchStats) : emptyResearchStats();
  const capacity = componentCapacity(buildings, research);

  let components;
  let finished;
  if (oldVersion >= 5) {
    // Já em v5+: só saneia, nunca concede cortesia de novo.
    components = clamp(Math.floor(finiteOr(old.components, 0)), 0, capacity);
    finished = clamp(Math.floor(finiteOr(old.finished, 0)), 0, MAX_FINISHED);
  } else {
    // Migração v4→v5 (inclui v3/legado): cortesia única + excedente real.
    components = clamp(100, 0, capacity);
    finished = clamp(Math.floor(produced - ordersDelivered * 100), 0, 1000);
  }

  // Missões (v6): saneamento de ids únicos/válidos; migração de save
  // antigo marca pelos fatos, sem recompensa. missionIndex é sempre
  // recalculado (primeira pendente) para nunca divergir de missionsDone.
  let missionsDone;
  let componentsBoughtTotal;
  let surplusSoldTotal;
  if (oldVersion >= 6) {
    const seen = new Set();
    missionsDone = (Array.isArray(old.missionsDone) ? old.missionsDone : [])
      .filter(id => MISSION_IDS.includes(id) && !seen.has(id) && seen.add(id));
    componentsBoughtTotal = clamp(Math.floor(finiteOr(old.componentsBoughtTotal, 0)), 0, Number.MAX_SAFE_INTEGER);
    surplusSoldTotal = clamp(Math.floor(finiteOr(old.surplusSoldTotal, 0)), 0, Number.MAX_SAFE_INTEGER);
  } else {
    missionsDone = missionsDoneFromFacts({
      buildings, produced, ordersDelivered,
      money: clamp(finiteOr(old.money, SAVE_SCHEMA.money), 0, MAX_MONEY)
    });
    componentsBoughtTotal = 0;
    surplusSoldTotal = 0;
  }

  // Manutentores/stats (v7): migração entra vazia/zerada.
  let maintainers = [];
  let salaryAcc = 0;
  const maintenanceStats = {
    partsSpentTotal: 0, salariesPaidTotal: 0,
    faultsTotal: 0, repairsTotal: 0, downtimeSeconds: 0
  };
  if (oldVersion >= 7) {
    const seenIds = new Set();
    const perSpecialty = {};
    for (const entry of Array.isArray(old.maintainers) ? old.maintainers : []) {
      if (!entry || typeof entry !== "object") continue;
      if (!SPECIALTY_IDS.includes(entry.specialty)) continue;
      perSpecialty[entry.specialty] = (perSpecialty[entry.specialty] || 0) + 1;
      if (perSpecialty[entry.specialty] > MAX_MAINTAINERS_PER_SPECIALTY) continue;
      let id = typeof entry.id === "string" && entry.id
        ? entry.id : `${entry.specialty}-${maintainers.length}`;
      while (seenIds.has(id)) id = `${id}-x`;
      seenIds.add(id);
      maintainers.push({ id, specialty: entry.specialty, unpaid: entry.unpaid === true });
    }
    salaryAcc = clamp(finiteOr(old.salaryAcc, 0), 0, 1e6);
    const rawStats = old.maintenanceStats && typeof old.maintenanceStats === "object"
      ? old.maintenanceStats : {};
    for (const key of Object.keys(maintenanceStats)) {
      maintenanceStats[key] = clamp(finiteOr(rawStats[key], 0), 0, Number.MAX_SAFE_INTEGER);
    }
  }

  // Contratos/equipe logística/config (v8): migração entra com quadro
  // determinístico, sem contrato/funcionários e config padrão.
  let gameTime = 0;
  let contracts = emptyContractState();
  let staff = [];
  let automationConfig = { ...DEFAULT_AUTOMATION_CONFIG };
  const automationStats = { ...SAVE_SCHEMA.automationStats };
  if (oldVersion >= 8) {
    gameTime = clamp(finiteOr(old.gameTime, 0), 0, Number.MAX_SAFE_INTEGER);
    contracts = sanitizeContractState(old.contracts);
    const seenRoles = new Set();
    const seenStaffIds = new Set();
    for (const entry of Array.isArray(old.staff) ? old.staff : []) {
      if (!entry || typeof entry !== "object") continue;
      if (!STAFF_ROLE_IDS.includes(entry.role)) continue;
      if (seenRoles.has(entry.role)) continue; // máx. 1 por função
      seenRoles.add(entry.role);
      let id = typeof entry.id === "string" && entry.id
        ? entry.id : `${entry.role}-1`;
      while (seenStaffIds.has(id)) id = `${id}-x`;
      seenStaffIds.add(id);
      staff.push({ id, role: entry.role, unpaid: entry.unpaid === true });
    }
    automationConfig = sanitizeAutomationConfig(old.automationConfig);
    const rawAutoStats = old.automationStats &&
      typeof old.automationStats === "object" ? old.automationStats : {};
    for (const key of Object.keys(automationStats)) {
      automationStats[key] = clamp(
        finiteOr(rawAutoStats[key], 0), 0, Number.MAX_SAFE_INTEGER);
    }
  }

  // Reputação/campanha/primeira sessão (v10): migração infere a
  // reputação dos fatos e marca as boas-vindas como vistas para quem já
  // jogou; save v10 só saneia (idempotente, sem reinferir).
  let reputation;
  let campaign = null;
  let reputationStats = emptyReputationStats();
  let tutorialWelcomeSeen;
  if (oldVersion >= 10) {
    reputation = sanitizeReputation(old.reputation);
    campaign = sanitizeCampaign(old.campaign);
    reputationStats = sanitizeReputationStats(old.reputationStats);
    tutorialWelcomeSeen = old.tutorialWelcomeSeen === true;
  } else {
    reputation = reputationFromFacts({
      ordersDelivered,
      contractsCompletedTotal: automationStats.contractsCompletedTotal,
      contractsExpiredTotal: automationStats.contractsExpiredTotal,
      contractsCancelledTotal: automationStats.contractsCancelledTotal
    });
    tutorialWelcomeSeen = buildings.length > 0 || ordersDelivered > 0 ||
      gameTime > 120 || missionsDone.length > 0;
  }

  return {
    version: SAVE_VERSION,
    lastSavedAt: clamp(finiteOr(old.lastSavedAt, 0), 0, Number.MAX_SAFE_INTEGER),
    money: clamp(finiteOr(old.money, SAVE_SCHEMA.money), 0, MAX_MONEY),
    machineBuilt: buildings.length > 0,
    produced,
    ordersDelivered,
    buildings,
    unlockedTier: clamp(Math.floor(finiteOr(old.unlockedTier, 1)), 1, 4),
    experience: clamp(finiteOr(old.experience, 0), 0, Number.MAX_SAFE_INTEGER),
    components,
    finished,
    missionIndex: firstPendingIndex(missionsDone),
    missionsDone,
    componentsBoughtTotal,
    surplusSoldTotal,
    maintainers,
    salaryAcc,
    maintenanceStats,
    gameTime,
    contracts,
    staff,
    automationConfig,
    automationStats,
    research,
    expansion,
    researchStats,
    reputation,
    campaign,
    reputationStats,
    tutorialWelcomeSeen
  };
}

// Save "novo" para a tela inicial (VS11): sem estações, sem entregas e
// sem tempo de jogo relevante — quem já tem progresso nunca é travado
// pela tela inicial (ela só volta pelo painel Configurações).
export function isFreshState(state) {
  if (!state || typeof state !== "object") return true;
  return (state.buildings || []).length === 0 &&
    (state.ordersDelivered || 0) === 0 &&
    (state.gameTime || 0) < 5 &&
    state.tutorialWelcomeSeen !== true;
}
