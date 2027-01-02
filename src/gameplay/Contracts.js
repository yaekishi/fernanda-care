// VS09 (v23): contratos — núcleo puro/testável.
//
// Quadro com 3 ofertas de perfis distintos, geradas de forma
// DETERMINÍSTICA a partir do ciclo de ofertas (seed = ciclo): mesmo
// ciclo, mesmas ofertas, em qualquer aparelho/reload. Sem
// aleatoriedade de relógio. O quadro só renova quando um contrato é
// resolvido (entregue/cancelado/expirado) — sem renovação automática
// de contrato ativo e sem "reroll" gratuito de ofertas.
//
// Perfis (consenso Muse × ChatGPT):
// - curto: quantidade menor, prazo apertado, preço premium;
// - padrão: equilíbrio quantidade/prazo/preço;
// - grande: mais unidades, prazo maior, preço menor (risco de volume).
// Faixas globais: 150–600 unidades, prazo de 5–15 min DE JOGO contando
// da aceitação, recompensa de R$ 16–22/unidade. Taxa de preparação de
// 5% da recompensa ao aceitar; penalidade de 15% ao expirar (limitada
// ao saldo — nunca saldo negativo); cancelar perde só a taxa já paga.
// Um contrato ativo por vez.
//
// Prazo em tempo de jogo acumulado (gameTime persistido no save), NÃO
// em relógio real: fechar o app não pune ausência — o prazo só anda
// com o jogo aberto. Expirar é processado uma única vez (o contrato
// sai do estado ativo na mesma transação da penalidade).
//
// VS11 (v25): bônus de reputação/campanha (Reputation.js) trava na
// ACEITAÇÃO: o contrato ativo guarda reputationBonusRatio (≤20%) +
// campaignBonusRatio (≤30%), soma clampada ao teto combinado de +50%.
// reward = base (qty×preço) + bônus; taxa/penalidade incidem sobre o
// total. Ofertas do quadro continuam só com a base — a projeção com
// bônus é calculada na exibição/aceite (ProductionSystem.contractPricing).
// Contrato ativo de save antigo (sem os campos) migra com bônus zero.

export const CONTRACT_PROFILES = [
  { id: "short", name: "Curto", qtyMin: 150, qtyMax: 250,
    deadlineMin: 5, deadlineMax: 7, priceMin: 20, priceMax: 22,
    desc: "Poucas unidades, prazo apertado, preço premium." },
  { id: "standard", name: "Padrão", qtyMin: 250, qtyMax: 400,
    deadlineMin: 8, deadlineMax: 11, priceMin: 18, priceMax: 20,
    desc: "Equilíbrio entre volume, prazo e preço." },
  { id: "large", name: "Grande", qtyMin: 400, qtyMax: 600,
    deadlineMin: 12, deadlineMax: 15, priceMin: 16, priceMax: 18,
    desc: "Volume alto e preço menor: o risco é não dar conta." }
];
export const CONTRACT_PROFILE_IDS = CONTRACT_PROFILES.map(p => p.id);
export const CONTRACT_QTY_MIN = 150;
export const CONTRACT_QTY_MAX = 600;
export const CONTRACT_DEADLINE_MIN_MINUTES = 5;
export const CONTRACT_DEADLINE_MAX_MINUTES = 15;
export const CONTRACT_PRICE_MIN = 16;
export const CONTRACT_PRICE_MAX = 22;
export const CONTRACT_FEE_RATIO = 0.05; // taxa de preparação ao aceitar
export const CONTRACT_PENALTY_RATIO = 0.15; // penalidade ao expirar

// Produtos nomeados dos contratos (mesma família dos pedidos normais,
// frases curtas, sem aula médica).
export const CONTRACT_PRODUCTS = [
  "Kit de biofeedback muscular",
  "Kit de eletrodos para estimulação",
  "Kit de sensores de pressão pélvica",
  "Kit de biofeedback com aplicativo"
];

export function contractReward(qty, pricePerUnit) {
  return Math.round(qty * pricePerUnit);
}
export function contractFee(reward) {
  return Math.round(reward * CONTRACT_FEE_RATIO);
}
export function contractPenalty(reward) {
  return Math.round(reward * CONTRACT_PENALTY_RATIO);
}

// Tetos do bônus travado no aceite (VS11): reputação ≤ +20%, campanha
// ≤ +30%, combinado ≤ +50% (espelha Reputation.js; teste confere).
export const CONTRACT_REPUTATION_BONUS_CAP = 0.20;
export const CONTRACT_CAMPAIGN_BONUS_CAP = 0.30;
export const CONTRACT_TOTAL_BONUS_CAP = 0.50;

// Preço completo de um contrato com bônus: base + bônus travado, taxa e
// penalidade sobre o total. Função pura usada no aceite, na projeção
// das ofertas e no saneamento do contrato ativo.
export function priceContract(qty, pricePerUnit, {
  reputationBonusRatio = 0, campaignBonusRatio = 0
} = {}) {
  const baseReward = contractReward(qty, pricePerUnit);
  const rep = Number.isFinite(reputationBonusRatio)
    ? clamp(reputationBonusRatio, 0, CONTRACT_REPUTATION_BONUS_CAP) : 0;
  const camp = Number.isFinite(campaignBonusRatio)
    ? clamp(campaignBonusRatio, 0, CONTRACT_CAMPAIGN_BONUS_CAP) : 0;
  const bonusRatio = Math.min(CONTRACT_TOTAL_BONUS_CAP, rep + camp);
  const bonusAmount = Math.round(baseReward * bonusRatio);
  const reward = baseReward + bonusAmount;
  return {
    baseReward,
    reputationBonusRatio: rep,
    campaignBonusRatio: camp,
    bonusRatio,
    bonusAmount,
    reward,
    fee: contractFee(reward),
    penalty: contractPenalty(reward)
  };
}

// PRNG determinístico (mulberry32): seed inteira -> sequência estável.
export function seededRandom(seed) {
  let a = (Math.floor(Math.abs(seed)) || 1) >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function intIn(rand, min, max, step = 1) {
  const steps = Math.floor((max - min) / step);
  return min + Math.floor(rand() * (steps + 1)) * step;
}

// Gera as 3 ofertas do ciclo. Quantidades em múltiplos de 10, preço e
// prazo inteiros — tudo saneável/idempotente no save.
export function generateOffers(cycle = 0) {
  const c = Number.isFinite(cycle) ? Math.max(0, Math.floor(cycle)) : 0;
  const rand = seededRandom(0x9E3779B9 ^ Math.imul(c + 1, 2654435761));
  return CONTRACT_PROFILES.map((profile, index) => {
    const qty = intIn(rand, profile.qtyMin, profile.qtyMax, 10);
    const deadlineMinutes = intIn(rand, profile.deadlineMin, profile.deadlineMax);
    const pricePerUnit = intIn(rand, profile.priceMin, profile.priceMax);
    const product = CONTRACT_PRODUCTS[
      Math.floor(rand() * CONTRACT_PRODUCTS.length)];
    const reward = contractReward(qty, pricePerUnit);
    return {
      id: `contract-${c}-${profile.id}`,
      profile: profile.id,
      product,
      qty,
      deadlineMinutes,
      pricePerUnit,
      reward,
      fee: contractFee(reward),
      penalty: contractPenalty(reward),
      cycle: c,
      index
    };
  });
}

export function profileOf(id) {
  return CONTRACT_PROFILES.find(p => p.id === id) || null;
}

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

// Saneamento de uma oferta/contrato vindo do save: valores clampados às
// faixas do consenso e reward/fee/penalty SEMPRE recalculados de
// qty×preço (save adulterado não inventa recompensa). Retorna null se
// não tiver cara de contrato.
export function sanitizeContract(raw, { active = false } = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (!CONTRACT_PROFILE_IDS.includes(raw.profile)) return null;
  if (!Number.isFinite(raw.qty) || !Number.isFinite(raw.pricePerUnit)) return null;
  const qty = clamp(Math.round(raw.qty / 10) * 10, CONTRACT_QTY_MIN, CONTRACT_QTY_MAX);
  const pricePerUnit = clamp(Math.round(raw.pricePerUnit),
    CONTRACT_PRICE_MIN, CONTRACT_PRICE_MAX);
  const deadlineMinutes = clamp(
    Math.round(Number.isFinite(raw.deadlineMinutes) ? raw.deadlineMinutes : 10),
    CONTRACT_DEADLINE_MIN_MINUTES, CONTRACT_DEADLINE_MAX_MINUTES);
  const reward = contractReward(qty, pricePerUnit);
  const cycle = Number.isFinite(raw.cycle)
    ? clamp(Math.floor(raw.cycle), 0, 1e9) : 0;
  const contract = {
    id: typeof raw.id === "string" && raw.id
      ? raw.id : `contract-${cycle}-${raw.profile}`,
    profile: raw.profile,
    product: CONTRACT_PRODUCTS.includes(raw.product)
      ? raw.product : CONTRACT_PRODUCTS[0],
    qty,
    deadlineMinutes,
    pricePerUnit,
    reward,
    fee: contractFee(reward),
    penalty: contractPenalty(reward),
    cycle,
    index: clamp(Math.floor(Number.isFinite(raw.index) ? raw.index : 0), 0, 2)
  };
  if (active) {
    const acceptedAt = Number.isFinite(raw.acceptedAtGameTime)
      ? Math.max(0, raw.acceptedAtGameTime) : 0;
    let deadline = Number.isFinite(raw.deadlineGameTime)
      ? raw.deadlineGameTime : acceptedAt + deadlineMinutes * 60;
    // Prazo nunca além do contratado a partir da aceitação.
    deadline = clamp(deadline, acceptedAt, acceptedAt + deadlineMinutes * 60);
    contract.acceptedAtGameTime = acceptedAt;
    contract.deadlineGameTime = deadline;
    // Bônus VS11 travado no aceite, recalculado dos ratios clampados
    // (save antigo sem os campos = bônus zero, recompensa intacta).
    const priced = priceContract(qty, pricePerUnit, {
      reputationBonusRatio: raw.reputationBonusRatio,
      campaignBonusRatio: raw.campaignBonusRatio
    });
    contract.baseReward = priced.baseReward;
    contract.reputationBonusRatio = priced.reputationBonusRatio;
    contract.campaignBonusRatio = priced.campaignBonusRatio;
    contract.bonusRatio = priced.bonusRatio;
    contract.bonusAmount = priced.bonusAmount;
    contract.campaignId = typeof raw.campaignId === "string" && raw.campaignId
      ? raw.campaignId : null;
    contract.reward = priced.reward;
    contract.fee = priced.fee;
    contract.penalty = priced.penalty;
    contract.feePaid = contract.fee;
  }
  return contract;
}

export function emptyContractState() {
  return { cycle: 0, offers: generateOffers(0), active: null };
}

// Saneamento do bloco de contratos do save (schema v8). Ofertas
// inválidas/ausentes sem contrato ativo são regeneradas do ciclo
// (determinístico); com contrato ativo o quadro fica vazio até a
// resolução. Idempotente.
export function sanitizeContractState(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return emptyContractState();
  }
  const cycle = Number.isFinite(raw.cycle)
    ? clamp(Math.floor(raw.cycle), 0, 1e9) : 0;
  const active = sanitizeContract(raw.active, { active: true });
  let offers = [];
  if (!active) {
    const seenProfiles = new Set();
    for (const entry of Array.isArray(raw.offers) ? raw.offers : []) {
      const offer = sanitizeContract(entry);
      if (!offer || seenProfiles.has(offer.profile)) continue;
      seenProfiles.add(offer.profile);
      offers.push(offer);
    }
    // Quadro incompleto (save antigo/adulterado): regenera do ciclo.
    if (offers.length !== CONTRACT_PROFILES.length) {
      offers = generateOffers(cycle);
    } else {
      offers.sort((a, b) =>
        CONTRACT_PROFILE_IDS.indexOf(a.profile) -
        CONTRACT_PROFILE_IDS.indexOf(b.profile));
    }
  }
  return { cycle, offers, active };
}
