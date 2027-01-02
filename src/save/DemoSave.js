// Modo demo "fábrica completa" v31 (pedido do Sidney: "me de um save
// completo pra eu ver como fica"): save de vitrine em memória — todas
// as 16 baias construídas dentro do galpão (expansão máxima), equipe
// completa nos postos, P&D no máximo, reputação alta com campanha
// nacional ativa, contrato ativo, saldo/estoques cheios e missões
// concluídas. NUNCA persiste: SaveManager.enterDemo guarda o save
// real intacto e bloqueia qualquer escrita enquanto a demo roda;
// sair restaura o progresso real exatamente como estava.
// Acesso: ?demo=completo na URL ou Configurações -> "Ver fábrica
// completa (demo)".
import { normalizeSave, SAVE_VERSION } from "./SaveSchema.js";
import { MISSION_IDS } from "../gameplay/Missions.js";
import { generateOffers } from "../gameplay/Contracts.js";

export function isDemoRequest(search = "") {
  try {
    return new URLSearchParams(search).get("demo") === "completo";
  } catch {
    return false;
  }
}

// Layout das 16 estações (fileiras cheias, tipos variados p/ vitrine).
const DEMO_BUILDINGS = [
  "starter", "molding", "pcb", "calibration",
  "starter", "molding", "pcb", "warehouse",
  "molding", "pcb", "calibration", "warehouse",
  "calibration", "calibration", "pcb", "warehouse"
];

export function buildDemoState(now = Date.now()) {
  const gameTime = 20 * 3600; // 20h de jogo simuladas
  const offer = generateOffers(12)[2]; // contrato grande
  const state = {
    version: SAVE_VERSION,
    lastSavedAt: now,
    money: 2500000,
    machineBuilt: true,
    produced: 85000,
    ordersDelivered: 120,
    buildings: DEMO_BUILDINGS.map((type, i) => ({
      id: `demo-${type}-${i}`,
      type,
      level: 3,
      automated: true,
      condition: type === "warehouse" ? 100 : 82 + (i % 5) * 4,
      faultType: null,
      faultCount: i % 3
    })),
    unlockedTier: 4,
    experience: 42000,
    // Capacidade: 1000 base + 3 armazéns (3000) + logística 3 (3000).
    components: 7000,
    finished: 2500,
    missionIndex: MISSION_IDS.length,
    missionsDone: [...MISSION_IDS],
    componentsBoughtTotal: 90000,
    surplusSoldTotal: 18000,
    maintainers: [
      { id: "demo-mecanico-1", specialty: "mechanical", unpaid: false },
      { id: "demo-mecanico-2", specialty: "mechanical", unpaid: false },
      { id: "demo-eletricista-1", specialty: "electrical", unpaid: false },
      { id: "demo-eletricista-2", specialty: "electrical", unpaid: false },
      { id: "demo-programador-1", specialty: "programming", unpaid: false },
      { id: "demo-programador-2", specialty: "programming", unpaid: false }
    ],
    salaryAcc: 0,
    maintenanceStats: {
      partsSpentTotal: 185000, salariesPaidTotal: 420000,
      faultsTotal: 26, repairsTotal: 26, downtimeSeconds: 900
    },
    gameTime,
    contracts: {
      cycle: 12,
      offers: [],
      active: {
        ...offer,
        acceptedAtGameTime: gameTime,
        deadlineGameTime: gameTime + offer.deadlineMinutes * 60,
        reputationBonusRatio: 0.2,
        campaignBonusRatio: 0.3,
        campaignId: "national"
      }
    },
    staff: [
      { id: "logistics-1", role: "logistics", unpaid: false },
      { id: "shipper-1", role: "shipper", unpaid: false }
    ],
    automationConfig: {
      minComponents: 2000, maxBudgetPerBuy: 20000, contractPriority: true
    },
    automationStats: {
      autoBuyLotsTotal: 640, autoBuySpentTotal: 960000,
      shipperDeliveriesTotal: 96, shipperContractDeliveriesTotal: 31,
      shipperSurplusSoldTotal: 15000, shipperSurplusEarnedTotal: 105000,
      staffSalariesPaidTotal: 180000,
      contractsCompletedTotal: 34, contractsExpiredTotal: 1,
      contractsCancelledTotal: 0, contractRevenueTotal: 1250000,
      contractFeesTotal: 62500, contractPenaltiesTotal: 0
    },
    research: { efficiency: 3, logistics: 3, quality: 3 },
    expansion: 2,
    researchStats: {
      spentTotal: 900000, purchasesTotal: 9, expansionSpentTotal: 550000
    },
    reputation: 850,
    campaign: {
      id: "national",
      startedAtGameTime: gameTime,
      endsAtGameTime: gameTime + 45 * 60,
      bonusRatio: 0.3,
      costPaid: 40000
    },
    reputationStats: {
      pointsGainedTotal: 920, pointsLostTotal: 70,
      campaignsBoughtTotal: 5, campaignsSpentTotal: 120000,
      campaignsCompletedTotal: 4, contractBonusEarnedTotal: 210000
    },
    tutorialWelcomeSeen: true
  };
  // Passa pelo saneamento real do schema (a demo é um save válido v10,
  // sem campo novo e sem atalho).
  return normalizeSave(state);
}
