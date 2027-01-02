// VS10 (v24): P&D + expansão da fábrica — núcleo puro/testável.
// Consenso Muse × ChatGPT:
// - 3 trilhas × 3 níveis, custos por nível R$ 25k/75k/200k (total
//   R$ 900k nas três trilhas). Compra atômica no ProductionSystem.
// - Eficiência: +10% sobre a taxa-BASE por nível (aditivo sobre a
//   base, não composto: nível 3 = base × 1,30, nunca 1,1³). Afeta
//   produção online, consumo de componentes (1/un, proporcional) e
//   produção offline das automatizadas na mesma proporção.
// - Logística: +1.000 de capacidade de componentes por nível e lote
//   de compra maior (100 → 200 → 300 → 500). Sem componentes grátis:
//   capacidade e lote só mudam o teto/tamanho da compra paga; o
//   operador logístico respeita o novo lote/capacidade.
// - Qualidade: +R$ 2/un SÓ no pedido normal por nível (teto +R$ 6).
//   Contratos NÃO recebem bônus de qualidade (regra explícita anti
//   duplicação: contrato já paga prêmio de prazo/risco) e a venda de
//   excedente também não.
// - Expansão: a grade atual comporta 8 estações (4×2 baias). 1ª
//   expansão (+4 baias, fileira sul) por R$ 150k; 2ª (+4, total 16)
//   por R$ 400k — geometria conferida em Collision.js/Buildings.js
//   (corredores, depósito/expedição e spawn preservados). Sem
//   expansão, construir além do limite bloqueia com mensagem clara.

export const RESEARCH_MAX_LEVEL = 3;
export const RESEARCH_COSTS = [25000, 75000, 200000];

export const RESEARCH_TRACKS = [
  {
    id: "efficiency",
    name: "Eficiência",
    desc: "+10% de produção por nível (sobre a taxa-base). Consumo de componentes acompanha; vale também offline."
  },
  {
    id: "logistics",
    name: "Logística",
    desc: "+1.000 de capacidade de componentes e lote de compra maior por nível (200/300/500). Sem componentes grátis."
  },
  {
    id: "quality",
    name: "Qualidade",
    desc: "+R$ 2/un no pedido normal por nível (teto +R$ 6). Contratos e excedente não recebem o bônus."
  }
];
export const RESEARCH_TRACK_IDS = RESEARCH_TRACKS.map(t => t.id);

export const EFFICIENCY_PER_LEVEL = 0.10;
export const LOGISTICS_CAPACITY_PER_LEVEL = 1000;
export const COMPONENT_LOT_BY_LOGISTICS = [100, 200, 300, 500];
export const QUALITY_BONUS_PER_LEVEL = 2;

export const BASE_BAYS = 8;
export const EXPANSION_MAX_LEVEL = 2;
export const EXPANSION_COSTS = [150000, 400000];
export const BAYS_PER_EXPANSION = 4;

function clampLevel(value, max) {
  const n = Number.isFinite(value) ? Math.floor(value) : 0;
  return Math.max(0, Math.min(max, n));
}

export function emptyResearch() {
  return { efficiency: 0, logistics: 0, quality: 0 };
}

export function sanitizeResearch(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  return {
    efficiency: clampLevel(source.efficiency, RESEARCH_MAX_LEVEL),
    logistics: clampLevel(source.logistics, RESEARCH_MAX_LEVEL),
    quality: clampLevel(source.quality, RESEARCH_MAX_LEVEL)
  };
}

export function sanitizeExpansion(raw) {
  return clampLevel(raw, EXPANSION_MAX_LEVEL);
}

// Expansão mínima para caber as estações já construídas (migração de
// save anterior ao limite explícito: ninguém perde estação construída).
export function expansionNeededFor(buildingsCount) {
  const n = Number.isFinite(buildingsCount) ? Math.max(0, Math.floor(buildingsCount)) : 0;
  if (n <= BASE_BAYS) return 0;
  return Math.min(
    EXPANSION_MAX_LEVEL,
    Math.ceil((n - BASE_BAYS) / BAYS_PER_EXPANSION));
}

export function baysForExpansion(expansionLevel) {
  return BASE_BAYS + sanitizeExpansion(expansionLevel) * BAYS_PER_EXPANSION;
}

export function researchCostForLevel(currentLevel) {
  const level = clampLevel(currentLevel, RESEARCH_MAX_LEVEL);
  return level >= RESEARCH_MAX_LEVEL ? null : RESEARCH_COSTS[level];
}

export function expansionCostForLevel(currentLevel) {
  const level = sanitizeExpansion(currentLevel);
  return level >= EXPANSION_MAX_LEVEL ? null : EXPANSION_COSTS[level];
}

// Aditivo sobre a base: 1 + 0,10×nível (não composto).
export function efficiencyMultiplier(research) {
  return 1 + EFFICIENCY_PER_LEVEL * sanitizeResearch(research).efficiency;
}

export function logisticsCapacityBonus(research) {
  return LOGISTICS_CAPACITY_PER_LEVEL * sanitizeResearch(research).logistics;
}

export function componentLotFor(research) {
  return COMPONENT_LOT_BY_LOGISTICS[sanitizeResearch(research).logistics];
}

export function qualityBonusPerUnit(research) {
  return QUALITY_BONUS_PER_LEVEL * sanitizeResearch(research).quality;
}

export function emptyResearchStats() {
  return { spentTotal: 0, purchasesTotal: 0, expansionSpentTotal: 0 };
}

export function sanitizeResearchStats(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const stats = emptyResearchStats();
  for (const key of Object.keys(stats)) {
    const value = Number.isFinite(source[key]) ? source[key] : 0;
    stats[key] = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, value));
  }
  return stats;
}
