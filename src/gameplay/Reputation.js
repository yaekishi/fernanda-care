// VS11 (v25): marketing + reputação — núcleo puro/testável.
// Consenso Muse × ChatGPT (marketing adiado para esta fase, com limites):
// - Reputação 0–1000 pontos, progressão própria: sobe com entregas de
//   pedido e contratos concluídos no prazo, cai com contrato expirado/
//   cancelado (valores pequenos e documentados abaixo). Níveis nomeados
//   dão bônus percentual SÓ em contratos (teto +20% no nível máximo) —
//   pedido normal não recebe bônus de reputação para não duplicar com a
//   trilha Qualidade do P&D (VS10), e excedente também não.
// - Campanhas: custo antecipado, duração em tempo de jogo (gameTime,
//   ausência offline não consome), 1 ativa por vez, benefício limitado e
//   não acumulável entre campanhas. O bônus vale só para contratos
//   ACEITOS durante a campanha (travado na aceitação, em Contracts/
//   ProductionSystem) — esperar a campanha para entregar não vira
//   estratégia, porque o que conta é o aceite, não a entrega.
// - Teto combinado reputação + campanha: +50% sobre a recompensa-base
//   do contrato, sempre. Sem bônus que se acumule indefinidamente.
// - Custos/durações calibrados por simulação (relatório v25): com os
//   valores de exemplo do consenso (10k/40k/120k por 10 min) nenhuma
//   campanha se pagava nem na fábrica madura com contratos contínuos
//   (receita de contrato ≈ R$ 3,9k/min no teto de produção). Os valores
//   abaixo exigem fluxo sustentado de contratos para payback — sem
//   contratos, campanha é custo puro (decisão/sumidouro, não inflação).

export const REPUTATION_MAX = 1000;

// Níveis: bônus de contrato por nível (teto +20% em Premium).
export const REPUTATION_LEVELS = [
  { id: "iniciante", name: "Iniciante", minPoints: 0, contractBonus: 0 },
  { id: "conhecida", name: "Conhecida", minPoints: 100, contractBonus: 0.05 },
  { id: "respeitada", name: "Respeitada", minPoints: 300, contractBonus: 0.10 },
  { id: "referencia", name: "Referência", minPoints: 550, contractBonus: 0.15 },
  { id: "premium", name: "Premium", minPoints: 800, contractBonus: 0.20 }
];

// Pontos por fato (pequenos de propósito: reputação é progressão longa,
// não um medidor que oscila a cada entrega).
export const REPUTATION_POINTS = {
  orderDelivered: 2,
  contractCompleted: { short: 8, standard: 12, large: 16 },
  contractExpired: -15,
  contractCancelled: -5
};

// Campanhas de marketing: custo antecipado, duração em minutos DE JOGO,
// bônus de contrato e reputação mínima para comprar. 1 ativa por vez.
export const CAMPAIGNS = [
  {
    id: "local", name: "Campanha local", cost: 5000, bonus: 0.10,
    durationMinutes: 20, minReputation: 0,
    desc: "Divulgação na região: contratos aceitos pagam +10% por 20 min de jogo."
  },
  {
    id: "regional", name: "Campanha regional", cost: 15000, bonus: 0.20,
    durationMinutes: 30, minReputation: 100,
    desc: "Feiras e mídia regional: contratos aceitos pagam +20% por 30 min de jogo. Exige reputação Conhecida."
  },
  {
    id: "national", name: "Campanha nacional", cost: 40000, bonus: 0.30,
    durationMinutes: 45, minReputation: 300,
    desc: "Campanha nacional: contratos aceitos pagam +30% por 45 min de jogo. Exige reputação Respeitada."
  }
];
export const CAMPAIGN_IDS = CAMPAIGNS.map(c => c.id);

// Teto combinado reputação + campanha sobre a recompensa-base.
export const CONTRACT_BONUS_CAP = 0.50;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export function campaignOf(id) {
  return CAMPAIGNS.find(c => c.id === id) || null;
}

export function sanitizeReputation(raw) {
  const n = Number.isFinite(raw) ? Math.floor(raw) : 0;
  return clamp(n, 0, REPUTATION_MAX);
}

// Nível atual + próximo nível (null no máximo) para a barra de progresso.
export function reputationLevel(points) {
  const p = sanitizeReputation(points);
  let current = REPUTATION_LEVELS[0];
  let next = null;
  for (let i = 0; i < REPUTATION_LEVELS.length; i++) {
    if (p >= REPUTATION_LEVELS[i].minPoints) {
      current = REPUTATION_LEVELS[i];
      next = REPUTATION_LEVELS[i + 1] || null;
    }
  }
  return { ...current, points: p, next };
}

export function reputationContractBonus(points) {
  return reputationLevel(points).contractBonus;
}

// Bônus combinado (reputação + campanha ativa), sempre ≤ teto de +50%.
export function combinedContractBonus(points, campaignBonus = 0) {
  const campaign = Number.isFinite(campaignBonus)
    ? clamp(campaignBonus, 0, CONTRACT_BONUS_CAP) : 0;
  return Math.min(
    CONTRACT_BONUS_CAP, reputationContractBonus(points) + campaign);
}

// Receita-base de contratos que precisa ser ACEITA durante a campanha
// para o bônus incremental cobrir o custo (transparência na UI: campanha
// sem contratos não se paga). Infinity se o bônus incremental é zero
// (ex.: já no teto combinado).
export function campaignBreakEvenBaseRevenue(campaign, points) {
  const spec = typeof campaign === "string" ? campaignOf(campaign) : campaign;
  if (!spec) return Infinity;
  const incremental = combinedContractBonus(points, spec.bonus) -
    combinedContractBonus(points, 0);
  if (incremental <= 0) return Infinity;
  return Math.ceil(spec.cost / incremental);
}

// Campanha ativa salva: {id, startedAtGameTime, endsAtGameTime,
// bonusRatio, costPaid}. Saneamento: id válido, tempos finitos, duração
// nunca além da contratada a partir do início, bônus/custo SEMPRE do
// catálogo (save adulterado não inventa bônus). Campanha já vencida em
// gameTime é mantida para o ProductionSystem processar o fim uma única
// vez (stats/evento); ela não dá bônus depois do fim.
export function sanitizeCampaign(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const spec = campaignOf(raw.id);
  if (!spec) return null;
  const startedAt = Number.isFinite(raw.startedAtGameTime)
    ? Math.max(0, raw.startedAtGameTime) : 0;
  const maxEnd = startedAt + spec.durationMinutes * 60;
  let endsAt = Number.isFinite(raw.endsAtGameTime)
    ? raw.endsAtGameTime : maxEnd;
  endsAt = clamp(endsAt, startedAt, maxEnd);
  return {
    id: spec.id,
    startedAtGameTime: startedAt,
    endsAtGameTime: endsAt,
    bonusRatio: spec.bonus,
    costPaid: spec.cost
  };
}

export function isCampaignActiveAt(campaign, gameTime) {
  return !!campaign && Number.isFinite(gameTime) &&
    gameTime < campaign.endsAtGameTime;
}

export function emptyReputationStats() {
  return {
    pointsGainedTotal: 0, pointsLostTotal: 0,
    campaignsBoughtTotal: 0, campaignsSpentTotal: 0,
    campaignsCompletedTotal: 0, contractBonusEarnedTotal: 0
  };
}

export function sanitizeReputationStats(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const stats = emptyReputationStats();
  for (const key of Object.keys(stats)) {
    const value = Number.isFinite(source[key]) ? source[key] : 0;
    stats[key] = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, value));
  }
  return stats;
}

// Migração v9→v10: reputação inferida dos fatos já registrados (pedidos
// entregues e contratos resolvidos), sem dinheiro novo — veterano não
// recomeça do zero nem ganha bônus retroativo em contrato já aceito
// (bônus só trava em aceite futuro).
export function reputationFromFacts({
  ordersDelivered = 0, contractsCompletedTotal = 0,
  contractsExpiredTotal = 0, contractsCancelledTotal = 0
} = {}) {
  const n = v => Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
  return sanitizeReputation(
    n(ordersDelivered) * REPUTATION_POINTS.orderDelivered +
    n(contractsCompletedTotal) * REPUTATION_POINTS.contractCompleted.standard +
    n(contractsExpiredTotal) * REPUTATION_POINTS.contractExpired +
    n(contractsCancelledTotal) * REPUTATION_POINTS.contractCancelled);
}
