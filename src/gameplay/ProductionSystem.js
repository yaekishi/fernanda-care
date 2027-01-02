// VS11 (v25): marketing/reputação — reputação sobe com entregas e
// contratos no prazo, cai com expirado/cancelado; bônus de contrato
// (reputação ≤20% + campanha ≤30%, teto combinado +50%) trava na
// aceitação; campanha custa antecipado, dura em gameTime, 1 ativa por
// vez. Pedido normal/excedente sem bônus de reputação/campanha (não
// duplica com Qualidade). Detalhes em Reputation.js.
// VS10 (v24): P&D (eficiência/logística/qualidade) + expansão de
// baias — ver Research.js. Eficiência multiplica a taxa-base
// (aditivo), qualidade só no pedido normal, lote/capacidade de
// logística valem para compra manual e operador, limite de estações
// explícito (8/12/16 baias).
// VS09 (v23): contratos + automação humana sobre o loop C2/C3 —
// reservas explícitas de finished (pedido normal × contrato, com
// prioridade do jogador), prazo de contrato em gameTime acumulado,
// operador logístico (orçamento por rodada) e expedidor (uma ação por
// intervalo). Detalhes em Contracts.js/StaffSystem.js.
// VS06-C2/C3: loop de estoque + rebalanceamento. Estações consomem
// 1 componente por unidade e produzem produto acabado (finished); sem
// componentes, param (estado faminto). Não há receita passiva: dinheiro
// só entra na entrega de pedido (expedição) e na venda do excedente.
// Componentes são comprados em lotes no depósito. Armazém só aumenta a
// capacidade de componentes (sem bônus de preço).
//
// Rebalanceamento C3 (consenso Muse × ChatGPT, simulações no relatório
// v20): taxas pela metade da v19; componente R$ 3/un (lote 100 = R$ 300);
// pedido começa em 100 un, cresce +25 por entrega até o teto de 400;
// recompensa R$ 12/un do pedido; excedente R$ 7/un. O reservado ao
// pedido é o tamanho do pedido ATUAL (não fixo 100). Custos das estações
// superiores subiram (molding/pcb/calibration/warehouse) porque, com os
// custos da v19, a simulação comprava a fábrica toda em ~18 min; taxas
// NÃO foram mexidas além do /2 do consenso. "Automatizar" custa 40% do
// custo da estação — é custo de upgrade, não eficiência (offline rende
// 50% da taxa, teto 2h, só estações automatizadas).
import { componentCapacity } from "../save/SaveSchema.js";
import { evaluateMissions, currentMission } from "./Missions.js";
import {
  CONDITION_WARN, CONDITION_FAULT, WEAR_SECONDS_PER_POINT,
  MANUAL_REPAIR_POINTS, MAX_MAINTAINERS_PER_SPECIALTY,
  faultTypeFor, specialtyOf, partsCostFor, conditionOf, isFaulted
} from "./MaintenanceSystem.js";
import { generateOffers, priceContract } from "./Contracts.js";
import {
  REPUTATION_POINTS, campaignOf, sanitizeReputation,
  reputationLevel, reputationContractBonus, isCampaignActiveAt,
  emptyReputationStats
} from "./Reputation.js";
import {
  staffRoleOf, sanitizeAutomationConfig
} from "./StaffSystem.js";
import {
  RESEARCH_TRACKS, sanitizeResearch, sanitizeExpansion,
  researchCostForLevel, expansionCostForLevel, baysForExpansion,
  efficiencyMultiplier, componentLotFor, qualityBonusPerUnit,
  emptyResearchStats
} from "./Research.js";

export const ORDER_BASE_SIZE = 100;
export const ORDER_SIZE_STEP = 25;
export const ORDER_SIZE_CAP = 400;
export const ORDER_REWARD_PER_UNIT = 12;
export const COMPONENT_LOT = 100;
export const COMPONENT_UNIT_COST = 3;
export const COMPONENT_LOT_COST = COMPONENT_LOT * COMPONENT_UNIT_COST; // R$ 300
export const SURPLUS_PRICE = 7;
export const AUTOMATION_COST_RATIO = 0.4;
export const OFFLINE_CAP_MINUTES = 120;
// Lote mínimo para o expedidor vender excedente por conta própria:
// abaixo disso o excedente vira o próximo pedido (R$ 12/un) em vez de
// vender a R$ 7/un — vender miúdo automático destruiria margem.
export const SHIPPER_SURPLUS_BATCH = 200;
export const OFFLINE_EFFICIENCY = 0.5;

// Compatibilidade com código/testes antigos: tamanho/recompensa do
// PRIMEIRO pedido. O pedido atual é dinâmico (getOrderSize/getOrderReward).
export const ORDER_SIZE = ORDER_BASE_SIZE;
export const ORDER_REWARD = ORDER_BASE_SIZE * ORDER_REWARD_PER_UNIT;

// Produtos nomeados, alternando a cada pedido (pedido/estoque/expedição/
// missões usam o mesmo nome do pedido atual). Frases curtas, sem aula.
export const PRODUCT_NAMES = [
  "Kit de biofeedback muscular",
  "Kit de eletrodos para estimulação"
];
export function productNameForOrder(ordersDelivered = 0) {
  const n = Number.isFinite(ordersDelivered) ? Math.max(0, Math.floor(ordersDelivered)) : 0;
  return PRODUCT_NAMES[n % PRODUCT_NAMES.length];
}
export function orderSizeFor(ordersDelivered = 0) {
  const n = Number.isFinite(ordersDelivered) ? Math.max(0, Math.floor(ordersDelivered)) : 0;
  return Math.min(ORDER_SIZE_CAP, ORDER_BASE_SIZE + ORDER_SIZE_STEP * n);
}

export const BUILDING_CATALOG = [
  { type: "starter", name: "Montagem manual", cost: 5000, rate: 90, tier: 1, desc: "Linha inicial para cumprir pedidos. Consome 1 componente por unidade." },
  { type: "molding", name: "Injeção de silicone", cost: 14000, rate: 150, tier: 2, desc: "Aumenta o volume de produção. Consome 1 componente por unidade." },
  { type: "pcb", name: "Soldagem de placas", cost: 30000, rate: 240, tier: 3, desc: "Célula de maior rendimento. Consome 1 componente por unidade." },
  { type: "calibration", name: "Teste e calibração", cost: 75000, rate: 360, tier: 4, desc: "Estação avançada de produção premium. Consome 1 componente por unidade." },
  { type: "warehouse", name: "Armazém inteligente", cost: 24000, rate: 0, tier: 3, desc: "+1.000 de capacidade de componentes no depósito." }
];

export function specOf(type) {
  return BUILDING_CATALOG.find(x => x.type === type) || null;
}

export class ProductionSystem {
  // now injetável para testes (guarda de clique duplo na entrega).
  constructor(save, ui, options = {}) {
    this.save = save;
    this.ui = ui;
    this.now = options.now || (() => Date.now());
    this.acc = 0; // fração de unidade acumulada entre frames
    this._refreshAcc = 0;
    this._lastDeliverAt = -Infinity;
    this._lastContractDeliverAt = -Infinity;
    this._wasStarved = false;
  }

  get state() { return this.save.state; }
  getBuildings() { return this.state.buildings || []; }
  getBuildingCount(type) { return this.getBuildings().filter(b => b.type === type).length; }
  getProducingBuildings() { return this.getBuildings().filter(b => (specOf(b.type)?.rate || 0) > 0); }

  // Pedido atual (dinâmico): tamanho, recompensa e produto nomeado.
  getOrderSize() { return orderSizeFor(this.state.ordersDelivered); }
  // Qualidade (VS10): +R$ 2/un/nível SÓ no pedido normal. Contrato e
  // excedente nunca recebem o bônus (anti duplicação do consenso).
  getQualityBonusPerUnit() { return qualityBonusPerUnit(this.getResearch()); }
  getOrderRewardPerUnit() {
    return ORDER_REWARD_PER_UNIT + this.getQualityBonusPerUnit();
  }
  getOrderReward() { return this.getOrderSize() * this.getOrderRewardPerUnit(); }
  getOrderProduct() { return productNameForOrder(this.state.ordersDelivered); }
  get orderSize() { return this.getOrderSize(); }
  get orderReward() { return this.getOrderReward(); }

  // Estações produtoras que não estão falhadas (VS08): falhada para e
  // sai da taxa até ser reparada.
  getActiveBuildings() {
    return this.getProducingBuildings().filter(b => !isFaulted(b));
  }
  getFaultedBuildings() {
    return this.getProducingBuildings().filter(b => isFaulted(b));
  }
  // P&D/expansão (VS10): estado saneado mesmo se o save vier cru.
  getResearch() { return sanitizeResearch(this.state.research); }
  getExpansionLevel() { return sanitizeExpansion(this.state.expansion); }
  getStationLimit() { return baysForExpansion(this.getExpansionLevel()); }
  getFreeBays() {
    return Math.max(0, this.getStationLimit() - this.getBuildings().length);
  }
  getEfficiencyMultiplier() { return efficiencyMultiplier(this.getResearch()); }
  // Taxa-base instalada ativa (sem P&D), para painel/simulação.
  getBaseProductionRate() {
    return this.getActiveBuildings().reduce((n, b) => n + specOf(b.type).rate, 0);
  }
  // Taxa atual (un/min): estações ativas × eficiência do P&D (aditivo
  // sobre a base). Consumo acompanha: 1 componente por unidade.
  getProductionRate() {
    return this.getBaseProductionRate() * this.getEfficiencyMultiplier();
  }
  // Taxa nominal instalada (inclui falhadas, com eficiência).
  getNominalRate() {
    return this.getProducingBuildings().reduce((n, b) => n + specOf(b.type).rate, 0) *
      this.getEfficiencyMultiplier();
  }
  getBaseNominalRate() {
    return this.getProducingBuildings().reduce((n, b) => n + specOf(b.type).rate, 0);
  }
  // Consumo de componentes/min: igual à produção (1 por unidade);
  // faminto (sem componentes) o consumo real é zero.
  getConsumptionRate() {
    return this.isStarved() ? 0 : this.getProductionRate();
  }
  getAutomatedRate() {
    return this.getActiveBuildings()
      .filter(b => b.automated)
      .reduce((n, b) => n + specOf(b.type).rate, 0) *
      this.getEfficiencyMultiplier();
  }
  getComponentCapacity() {
    return componentCapacity(this.getBuildings(), this.getResearch());
  }
  // Lote de compra vigente (logística): 100/200/300/500, R$ 3/un sempre.
  getComponentLot() { return componentLotFor(this.getResearch()); }
  getComponentLotCost() { return this.getComponentLot() * COMPONENT_UNIT_COST; }
  isStarved() {
    // Faminto é falta de componentes com estação ativa; estação falhada
    // parada por manutenção não é fome (feedback próprio, VS08).
    return this.getActiveBuildings().length > 0 && this.state.components <= 0;
  }
  getOrderProgress() {
    return Math.max(0, Math.min(this.getOrderSize(), Math.floor(this.state.finished || 0)));
  }
  // --- Reservas de finished (VS09) ---
  // Reserva explícita e consistente: o pedido normal reserva
  // getOrderSize() unidades e o contrato ativo reserva a quantidade
  // dele. A venda de excedente só consome ACIMA das duas reservas.
  // Entre pedido e contrato, quem o jogador prioriza (toggle
  // contractPriority, padrão = pedido normal) pode consumir primeiro;
  // a entrega NÃO priorizada só acontece se sobrar a reserva da
  // priorizada — unidades reservadas de um nunca são consumidas pelo
  // outro contra a prioridade definida.
  getActiveContract() { return this.state.contracts?.active || null; }
  getContractOffers() { return this.state.contracts?.offers || []; }
  getAutomationConfig() {
    return sanitizeAutomationConfig(this.state.automationConfig);
  }
  isContractPrioritized() {
    return this.getAutomationConfig().contractPriority;
  }
  getOrderReserve() { return this.getOrderSize(); }
  getContractReserve() { return this.getActiveContract()?.qty || 0; }
  getTotalReserve() { return this.getOrderReserve() + this.getContractReserve(); }
  canDeliverOrder() {
    const contract = this.getActiveContract();
    const protectedReserve = contract && this.isContractPrioritized()
      ? contract.qty : 0;
    return (this.state.finished || 0) >= this.getOrderSize() + protectedReserve;
  }
  canDeliverContract() {
    const contract = this.getActiveContract();
    if (!contract) return false;
    if ((this.state.gameTime || 0) > contract.deadlineGameTime) return false;
    const protectedReserve = this.isContractPrioritized()
      ? 0 : this.getOrderSize();
    return (this.state.finished || 0) >= contract.qty + protectedReserve;
  }
  contractSecondsLeft() {
    const contract = this.getActiveContract();
    if (!contract) return null;
    return Math.max(0, contract.deadlineGameTime - (this.state.gameTime || 0));
  }
  // Excedente = acima das reservas (pedido atual + contrato ativo).
  getSurplus() {
    return Math.max(0, Math.floor(this.state.finished || 0) - this.getTotalReserve());
  }
  getCurrentMission() {
    return currentMission(this.state, { surplus: this.getSurplus() });
  }

  // --- Reputação + campanhas (VS11) ---
  getReputation() { return sanitizeReputation(this.state.reputation); }
  getReputationLevel() { return reputationLevel(this.getReputation()); }
  // Campanha guardada no save (pode estar vencida aguardando o
  // processamento de fim); ativa = dentro da duração em gameTime.
  getStoredCampaign() { return this.state.campaign || null; }
  isCampaignActive() {
    return isCampaignActiveAt(this.getStoredCampaign(), this.state.gameTime || 0);
  }
  getActiveCampaign() {
    return this.isCampaignActive() ? this.getStoredCampaign() : null;
  }
  campaignSecondsLeft() {
    const campaign = this.getStoredCampaign();
    if (!campaign) return null;
    return Math.max(0, campaign.endsAtGameTime - (this.state.gameTime || 0));
  }
  // Bônus que travaria num contrato aceito AGORA (projeção das ofertas).
  getContractBonusBreakdown() {
    const reputationBonusRatio = reputationContractBonus(this.getReputation());
    const campaign = this.getActiveCampaign();
    const campaignBonusRatio = campaign ? campaign.bonusRatio : 0;
    return {
      reputationBonusRatio,
      campaignBonusRatio,
      campaignId: campaign ? campaign.id : null,
      bonusRatio: Math.min(0.5, reputationBonusRatio + campaignBonusRatio)
    };
  }
  // Preço projetado de uma oferta com o bônus atual (base + bônus, taxa
  // e penalidade sobre o total). No aceite, estes valores travam.
  contractPricing(offer) {
    if (!offer) return null;
    const breakdown = this.getContractBonusBreakdown();
    return {
      ...priceContract(offer.qty, offer.pricePerUnit, breakdown),
      campaignId: breakdown.campaignId
    };
  }

  _reputationStats() {
    if (!this.state.reputationStats) {
      this.state.reputationStats = emptyReputationStats();
    }
    return this.state.reputationStats;
  }

  // Aplica pontos de reputação (clamp 0–1000), registra ganho/perda
  // reais nas stats e avisa a UI só em mudança de nível (sem toast a
  // cada entrega). Quem chama persiste na mesma transação do fato.
  _addReputation(delta, reason) {
    if (!delta) return 0;
    const before = this.getReputation();
    const after = sanitizeReputation(before + delta);
    const applied = after - before;
    if (!applied) return 0;
    this.state.reputation = after;
    const stats = this._reputationStats();
    if (applied > 0) stats.pointsGainedTotal += applied;
    else stats.pointsLostTotal += -applied;
    const levelBefore = reputationLevel(before);
    const levelAfter = reputationLevel(after);
    if (levelAfter.id !== levelBefore.id) {
      this.ui.onReputationEvent?.({
        kind: applied > 0 ? "level-up" : "level-down",
        level: levelAfter, points: after, reason
      });
    }
    return applied;
  }

  // Comprar campanha (VS11): atômico — valida catálogo, campanha ativa,
  // reputação mínima e saldo antes de tocar em qualquer coisa. Custo
  // antecipado, duração em gameTime (offline não consome), 1 por vez.
  buyCampaign(campaignId) {
    const spec = campaignOf(campaignId);
    if (!spec) return { ok: false, reason: "campaign", cost: 0 };
    this.checkCampaignExpiry();
    if (this.isCampaignActive()) {
      return { ok: false, reason: "active", cost: spec.cost };
    }
    if (this.getReputation() < spec.minReputation) {
      return {
        ok: false, reason: "reputation", cost: spec.cost,
        minReputation: spec.minReputation, reputation: this.getReputation()
      };
    }
    if (this.state.money < spec.cost) {
      return { ok: false, reason: "money", cost: spec.cost };
    }
    this.state.money -= spec.cost;
    const gameTime = this.state.gameTime || 0;
    this.state.campaign = {
      id: spec.id,
      startedAtGameTime: gameTime,
      endsAtGameTime: gameTime + spec.durationMinutes * 60,
      bonusRatio: spec.bonus,
      costPaid: spec.cost
    };
    const stats = this._reputationStats();
    stats.campaignsBoughtTotal += 1;
    stats.campaignsSpentTotal += spec.cost;
    this._persistAndRefresh();
    this._checkMissions();
    this.ui.refresh(this.state);
    this.ui.onReputationEvent?.({
      kind: "campaign-started", campaign: this.state.campaign, spec
    });
    return { ok: true, campaign: this.state.campaign, spec, cost: spec.cost };
  }

  // Fim da campanha processado uma única vez (sai do estado na mesma
  // transação das stats). Prazo em gameTime: fechar o app não consome
  // a campanha nem a encerra por ausência.
  checkCampaignExpiry() {
    const campaign = this.getStoredCampaign();
    if (!campaign) return null;
    if ((this.state.gameTime || 0) < campaign.endsAtGameTime) return null;
    this.state.campaign = null;
    this._reputationStats().campaignsCompletedTotal += 1;
    this._persistAndRefresh();
    this.ui.onReputationEvent?.({ kind: "campaign-ended", campaign });
    return campaign;
  }

  // Boas-vindas da Fernanda (primeira sessão): marca vista uma única
  // vez, persistido na mesma transação.
  markWelcomeSeen() {
    if (this.state.tutorialWelcomeSeen === true) return false;
    this.state.tutorialWelcomeSeen = true;
    this._persistAndRefresh();
    return true;
  }

  // Missões C3: avalia após cada fato relevante; concessão+marcação+
  // persistência na mesma transação (Missions.js). A UI é avisada para
  // toast/balão só depois de persistido.
  _checkMissions() {
    const completed = evaluateMissions(this.save, {
      surplus: this.getSurplus(),
      componentCapacity: this.getComponentCapacity()
    });
    if (completed.length > 0) this.ui.onMissionsCompleted?.(completed);
    return completed;
  }

  _persistAndRefresh() {
    this.save.markDirty?.();
    this.save.write();
    this.ui.refresh(this.state);
  }

  // Produção online: unidades inteiras, consumo = unidades produzidas.
  // Sem componentes, nada é produzido nem "bancado" para depois — só a
  // fração sub-unidade é preservada, então repor retoma na hora.
  // VS08: desgaste só em estação ativa produzindo (componentes > 0) e
  // só depois da 1ª entrega (grace do tutorial); salário dos
  // manutentores corre sempre enquanto contratados; tempo parado de
  // estação falhada acumula nas stats.
  update(dt) {
    if (!(dt > 0)) return;
    // Tempo de jogo acumulado (VS09): base dos prazos de contrato.
    // Só anda com o jogo aberto — offline não pune ausência.
    this.state.gameTime = (this.state.gameTime || 0) + dt;
    this.save.markDirty?.();
    this.checkContractExpiry();
    this.checkCampaignExpiry();
    this._chargeSalaries(dt);
    const faulted = this.getFaultedBuildings().length;
    if (faulted > 0) {
      this._stats().downtimeSeconds += faulted * dt;
      this.save.markDirty?.();
    }
    const rate = this.getProductionRate();
    let made = 0;
    if (rate > 0) {
      const producing = this.state.components > 0;
      if (producing) this._applyWear(dt);
      this.acc += (rate / 60) * dt;
      const wanted = Math.floor(this.acc);
      if (wanted > 0) {
        made = Math.min(wanted, Math.max(0, Math.floor(this.state.components || 0)));
        this.acc -= wanted; // descarta o que não pôde produzir (faminto)
        if (made > 0) {
          this.state.components -= made;
          this.state.finished += made;
          this.state.produced += made;
          this.state.experience += made * 0.05;
          this.save.markDirty?.();
          this._checkMissions(); // missão de produzir / saldo / excedente
        }
      }
    }
    const starved = this.isStarved();
    this._refreshAcc += dt;
    if (made > 0 || starved !== this._wasStarved || this._refreshAcc >= 0.5) {
      this._refreshAcc = 0;
      this.ui.refresh(this.state);
    }
    this._wasStarved = starved;
  }

  _stats() {
    if (!this.state.maintenanceStats) {
      this.state.maintenanceStats = {
        partsSpentTotal: 0, salariesPaidTotal: 0,
        faultsTotal: 0, repairsTotal: 0, downtimeSeconds: 0
      };
    }
    return this.state.maintenanceStats;
  }

  _autoStats() {
    if (!this.state.automationStats) {
      this.state.automationStats = {
        autoBuyLotsTotal: 0, autoBuySpentTotal: 0,
        shipperDeliveriesTotal: 0, shipperContractDeliveriesTotal: 0,
        shipperSurplusSoldTotal: 0, shipperSurplusEarnedTotal: 0,
        staffSalariesPaidTotal: 0,
        contractsCompletedTotal: 0, contractsExpiredTotal: 0,
        contractsCancelledTotal: 0, contractRevenueTotal: 0,
        contractFeesTotal: 0, contractPenaltiesTotal: 0
      };
    }
    return this.state.automationStats;
  }

  _researchStats() {
    if (!this.state.researchStats) {
      this.state.researchStats = emptyResearchStats();
    }
    return this.state.researchStats;
  }

  // Comprar nível de P&D (VS10): atômico — valida trilha/teto/saldo
  // antes de tocar em qualquer coisa; sem saldo nada muda e o saldo
  // nunca negativa. Efeito imediato (taxas/capacidade/lote/preço leem
  // o estado) e persistido na mesma transação.
  buyResearch(trackId) {
    const track = RESEARCH_TRACKS.find(t => t.id === trackId);
    if (!track) return { ok: false, reason: "track", cost: 0 };
    const research = this.getResearch();
    const level = research[trackId];
    const cost = researchCostForLevel(level);
    if (cost == null) return { ok: false, reason: "max", cost: 0, level };
    if (this.state.money < cost) {
      return { ok: false, reason: "money", cost, level };
    }
    this.state.money -= cost;
    this.state.research = { ...research, [trackId]: level + 1 };
    const stats = this._researchStats();
    stats.spentTotal += cost;
    stats.purchasesTotal += 1;
    this._persistAndRefresh();
    this._checkMissions();
    this.ui.refresh(this.state);
    this.ui.onResearchEvent?.({
      kind: "research", track: trackId, level: level + 1, cost
    });
    return { ok: true, track: trackId, level: level + 1, cost };
  }

  // Comprar expansão (VS10): +4 baias por nível (8→12→16), atômico.
  // As baias novas aparecem marcadas no chão via onBuildingBuilt
  // (Game ressincroniza estações/baias/colliders).
  buyExpansion() {
    const level = this.getExpansionLevel();
    const cost = expansionCostForLevel(level);
    if (cost == null) return { ok: false, reason: "max", cost: 0, level };
    if (this.state.money < cost) {
      return { ok: false, reason: "money", cost, level };
    }
    this.state.money -= cost;
    this.state.expansion = level + 1;
    this._researchStats().expansionSpentTotal += cost;
    this._persistAndRefresh();
    this.onBuildingBuilt?.(this.state.buildings);
    this._checkMissions();
    this.ui.refresh(this.state);
    this.ui.onResearchEvent?.({
      kind: "expansion", level: level + 1, cost,
      bays: this.getStationLimit()
    });
    return { ok: true, level: level + 1, cost, bays: this.getStationLimit() };
  }

  // Desgaste online (VS08): 1 ponto a cada 90 s produzindo, por estação
  // ativa. Cruzar 40 avisa (sem parar); cruzar 20 falha e para, com
  // tipo determinístico. Grace: nada desgasta antes da 1ª entrega.
  _applyWear(dt) {
    if ((this.state.ordersDelivered || 0) < 1) return;
    // Aplica todo o desgaste antes de persistir/emitir: save.write()
    // normaliza e substitui os objetos do estado, então escrever no
    // meio do loop deixaria as estações seguintes com referências velhas.
    const events = [];
    for (const building of this.getActiveBuildings()) {
      const before = conditionOf(building);
      let after = before - dt / WEAR_SECONDS_PER_POINT;
      if (after <= CONDITION_FAULT) {
        after = CONDITION_FAULT;
        building.condition = after;
        building.faultType = faultTypeFor(building.type, building.faultCount || 0);
        building.faultCount = (building.faultCount || 0) + 1;
        this._stats().faultsTotal += 1;
        events.push({ kind: "fault", building });
      } else {
        building.condition = after;
        if (before > CONDITION_WARN && after <= CONDITION_WARN) {
          events.push({ kind: "warning", building });
        }
      }
    }
    this.save.markDirty?.();
    if (events.some(e => e.kind === "fault")) this.save.write();
    for (const event of events) this.ui.onMaintenanceEvent?.(event);
  }

  // Salários (VS08): cobrado por segundo de jogo (salaryPerMinute/60),
  // acumulado em salaryAcc para não perder fração no save. Sem saldo
  // para o total do frame, paga o que há (saldo vai a zero, nunca
  // negativo), marca TODOS como unpaid (aguardam sem trabalhar) e avisa
  // uma vez; quando o saldo volta a cobrir, desmarca e avisa a retomada.
  // Regra simples e previsível em vez de pagar uns e não outros.
  _chargeSalaries(dt) {
    const maintainers = this.state.maintainers || [];
    const staff = this.state.staff || [];
    const employees = [...maintainers, ...staff];
    if (!employees.length) return;
    const maintainerDue = maintainers.reduce(
      (n, m) => n + (specialtyOf(m.specialty)?.salaryPerMinute || 0), 0) * dt / 60;
    const staffDue = staff.reduce(
      (n, m) => n + (staffRoleOf(m.role)?.salaryPerMinute || 0), 0) * dt / 60;
    const due = maintainerDue + staffDue;
    if (!(due > 0)) return;
    this.state.salaryAcc = (this.state.salaryAcc || 0) + due;
    const payable = Math.min(this.state.salaryAcc, Math.max(0, this.state.money));
    if (payable > 0) {
      this.state.money -= payable;
      this.state.salaryAcc -= payable;
      this._stats().salariesPaidTotal += payable;
      // Parcela da equipe logística/expedição nas stats de automação
      // (proporcional ao devido do frame).
      if (staffDue > 0) {
        this._autoStats().staffSalariesPaidTotal += payable * staffDue / due;
      }
      this.save.markDirty?.();
    }
    const unpaidNow = this.state.salaryAcc > 1e-9;
    const wasUnpaid = employees.some(m => m.unpaid);
    if (unpaidNow !== wasUnpaid) {
      for (const employee of employees) employee.unpaid = unpaidNow;
      this.save.markDirty?.();
      this.save.write();
      this.ui.onMaintenanceEvent?.({
        kind: unpaidNow ? "unpaid" : "salary-resumed", maintainers
      });
    }
  }

  salaryPerMinuteTotal() {
    const maintainers = (this.state.maintainers || []).reduce(
      (n, m) => n + (specialtyOf(m.specialty)?.salaryPerMinute || 0), 0);
    const staff = (this.state.staff || []).reduce(
      (n, m) => n + (staffRoleOf(m.role)?.salaryPerMinute || 0), 0);
    return maintainers + staff;
  }

  // Contratar/demitir (VS08): sem taxa de contratação nem multa; salário
  // começa a correr no próximo update. Limite 2 por especialidade.
  hireMaintainer(specialty) {
    const spec = specialtyOf(specialty);
    if (!spec) return { ok: false, reason: "specialty" };
    this.state.maintainers = this.state.maintainers || [];
    const count = this.state.maintainers.filter(m => m.specialty === specialty).length;
    if (count >= MAX_MAINTAINERS_PER_SPECIALTY) return { ok: false, reason: "limit" };
    const maintainer = {
      id: `${specialty}-${Date.now()}-${this.state.maintainers.length}`,
      specialty, unpaid: this.state.maintainers.some(m => m.unpaid)
    };
    this.state.maintainers.push(maintainer);
    this._persistAndRefresh();
    return { ok: true, maintainer };
  }

  fireMaintainer(id) {
    const list = this.state.maintainers || [];
    const index = list.findIndex(m => m.id === id);
    if (index < 0) return { ok: false, reason: "not-found" };
    const [removed] = list.splice(index, 1);
    this._persistAndRefresh();
    return { ok: true, maintainer: removed };
  }

  // Contratar/demitir operador logístico/expedidor (VS09): máx. 1 por
  // função, sem taxa/multa, salário de R$ 15/min enquanto contratado
  // (inclusive esperando; sem salário offline).
  hireStaff(role) {
    const spec = staffRoleOf(role);
    if (!spec) return { ok: false, reason: "role" };
    this.state.staff = this.state.staff || [];
    if (this.state.staff.some(m => m.role === role)) {
      return { ok: false, reason: "limit" };
    }
    const member = {
      id: `${role}-1`, role,
      unpaid: [...(this.state.maintainers || []), ...this.state.staff]
        .some(m => m.unpaid)
    };
    this.state.staff.push(member);
    this._persistAndRefresh();
    return { ok: true, member };
  }

  fireStaff(id) {
    const list = this.state.staff || [];
    const index = list.findIndex(m => m.id === id);
    if (index < 0) return { ok: false, reason: "not-found" };
    const [removed] = list.splice(index, 1);
    this._persistAndRefresh();
    return { ok: true, member: removed };
  }

  hasStaff(role) {
    return (this.state.staff || []).some(m => m.role === role);
  }

  // Config de automação do jogador (persistida): estoque mínimo,
  // orçamento máximo por rodada de compra e prioridade do contrato.
  setAutomationConfig(partial = {}) {
    this.state.automationConfig = sanitizeAutomationConfig({
      ...this.getAutomationConfig(), ...partial
    });
    this._persistAndRefresh();
    return this.state.automationConfig;
  }

  // --- Contratos (VS09) ---
  _ensureContracts() {
    if (!this.state.contracts || typeof this.state.contracts !== "object") {
      this.state.contracts = { cycle: 0, offers: generateOffers(0), active: null };
    }
    return this.state.contracts;
  }

  // Resolve o contrato ativo (entregue/cancelado/expirado): sai do
  // estado na mesma transação e o quadro renova com o próximo ciclo
  // determinístico. Sem renovação automática de contrato.
  _resolveContract() {
    const contracts = this._ensureContracts();
    contracts.active = null;
    contracts.cycle = (contracts.cycle || 0) + 1;
    contracts.offers = generateOffers(contracts.cycle);
  }

  acceptContract(offerId) {
    const contracts = this._ensureContracts();
    if (contracts.active) return { ok: false, reason: "active" };
    const offer = (contracts.offers || []).find(o => o.id === offerId);
    if (!offer) return { ok: false, reason: "not-found" };
    // Bônus de reputação/campanha trava no aceite (VS11): taxa de 5%
    // incide sobre o total (base + bônus), igual à projeção exibida.
    const pricing = this.contractPricing(offer);
    if (this.state.money < pricing.fee) {
      return { ok: false, reason: "money", fee: pricing.fee };
    }
    this.state.money -= pricing.fee;
    const gameTime = this.state.gameTime || 0;
    contracts.active = {
      ...offer,
      baseReward: pricing.baseReward,
      reputationBonusRatio: pricing.reputationBonusRatio,
      campaignBonusRatio: pricing.campaignBonusRatio,
      bonusRatio: pricing.bonusRatio,
      bonusAmount: pricing.bonusAmount,
      campaignId: pricing.campaignId,
      reward: pricing.reward,
      fee: pricing.fee,
      penalty: pricing.penalty,
      acceptedAtGameTime: gameTime,
      deadlineGameTime: gameTime + offer.deadlineMinutes * 60,
      feePaid: pricing.fee
    };
    contracts.offers = [];
    const stats = this._autoStats();
    stats.contractFeesTotal += pricing.fee;
    this._persistAndRefresh();
    this.ui.onContractEvent?.({ kind: "accepted", contract: contracts.active });
    return { ok: true, contract: contracts.active, fee: pricing.fee, pricing };
  }

  // Cancelar perde só a taxa de preparação já paga (sem penalidade).
  cancelContract() {
    const contract = this.getActiveContract();
    if (!contract) return { ok: false, reason: "none" };
    this._autoStats().contractsCancelledTotal += 1;
    this._addReputation(REPUTATION_POINTS.contractCancelled, "contract-cancelled");
    this._resolveContract();
    this._persistAndRefresh();
    this.ui.onContractEvent?.({ kind: "cancelled", contract });
    return { ok: true, contract, feeLost: contract.feePaid ?? contract.fee };
  }

  // Expirar: penalidade de 15% limitada ao saldo (nunca negativo),
  // processado uma única vez — inclusive ao reabrir, se o gameTime
  // salvo já passou do prazo. Offline o gameTime não anda, então
  // ausência não expira contrato.
  checkContractExpiry() {
    const contract = this.getActiveContract();
    if (!contract) return null;
    if ((this.state.gameTime || 0) <= contract.deadlineGameTime) return null;
    const penalty = Math.min(contract.penalty, Math.max(0, this.state.money));
    this.state.money -= penalty;
    const stats = this._autoStats();
    stats.contractsExpiredTotal += 1;
    stats.contractPenaltiesTotal += penalty;
    this._addReputation(REPUTATION_POINTS.contractExpired, "contract-expired");
    this._resolveContract();
    this._persistAndRefresh();
    this.ui.onContractEvent?.({ kind: "expired", contract, penalty });
    return { contract, penalty };
  }

  // Entrega do contrato na expedição: atômica (consome exatamente a
  // quantidade, paga a recompensa, resolve e renova o quadro na mesma
  // transação), com guarda anti clique duplo e respeito à reserva do
  // pedido normal conforme a prioridade.
  deliverContract() {
    const now = this.now();
    if (now - this._lastContractDeliverAt < 250) {
      return { ok: false, reason: "double-click" };
    }
    if (this.checkContractExpiry()) return { ok: false, reason: "expired" };
    const contract = this.getActiveContract();
    if (!contract) return { ok: false, reason: "none" };
    if (!this.canDeliverContract()) return { ok: false, reason: "reserve" };
    this.state.finished -= contract.qty;
    this.state.money += contract.reward;
    const stats = this._autoStats();
    stats.contractsCompletedTotal += 1;
    stats.contractRevenueTotal += contract.reward;
    if (contract.bonusAmount) {
      this._reputationStats().contractBonusEarnedTotal += contract.bonusAmount;
    }
    this._addReputation(
      REPUTATION_POINTS.contractCompleted[contract.profile] ??
        REPUTATION_POINTS.contractCompleted.standard,
      "contract-completed");
    this._lastContractDeliverAt = now;
    this._resolveContract();
    this._persistAndRefresh();
    this._checkMissions();
    this.ui.refresh(this.state);
    this.ui.onContractEvent?.({ kind: "delivered", contract, reward: contract.reward });
    return { ok: true, contract, reward: contract.reward };
  }

  // Rodada de compra do operador logístico: lotes do tamanho vigente
  // (logística: 100/200/300/500) enquanto components < mínimo, sem
  // passar do orçamento da rodada, do saldo nem da capacidade (que
  // também soma o bônus de logística). Nunca gasta além do orçamento.
  operatorBuyRound() {
    const config = this.getAutomationConfig();
    const s = this.state;
    const lot = this.getComponentLot();
    const lotCost = this.getComponentLotCost();
    if (s.components >= config.minComponents) {
      return { ok: false, reason: "stock-ok", lots: 0, spent: 0, lot, lotCost };
    }
    if (config.maxBudgetPerBuy < lotCost) {
      return { ok: false, reason: "budget", lots: 0, spent: 0, lot, lotCost };
    }
    const capacity = this.getComponentCapacity();
    let lots = 0;
    let spent = 0;
    let reason = null;
    while (s.components < config.minComponents) {
      if (spent + lotCost > config.maxBudgetPerBuy) {
        reason = "budget";
        break;
      }
      if (s.money < lotCost) { reason = "money"; break; }
      if (s.components + lot > capacity) {
        reason = "capacity";
        break;
      }
      s.money -= lotCost;
      s.components += lot;
      s.componentsBoughtTotal = (s.componentsBoughtTotal || 0) + lot;
      lots += 1;
      spent += lotCost;
    }
    if (lots === 0) return { ok: false, reason: reason || "budget", lots, spent, lot, lotCost };
    const stats = this._autoStats();
    stats.autoBuyLotsTotal += lots;
    stats.autoBuySpentTotal += spent;
    this._persistAndRefresh();
    this._checkMissions();
    this.ui.refresh(this.state);
    return {
      ok: true, lots, spent, lot, lotCost,
      budgetExhausted: reason === "budget",
      components: s.components
    };
  }

  // Uma ação do expedidor (cadência controlada pelo agente): pedido
  // normal primeiro, depois contrato — ou contrato primeiro se o
  // jogador priorizar —, depois venda do excedente acima das
  // reservas. Sem prioridade, o contrato com reserva completa não
  // fica atrás de pedidos seguintes para sempre: o pedido só passa na
  // frente se, depois dele, o contrato continuar entregável frente ao
  // próximo tamanho de pedido. Sem duplicar: cada ação consome/paga
  // atomicamente pelos mesmos métodos manuais.
  shipperAct() {
    const prioritized = this.isContractPrioritized();
    const tryContract = () => {
      if (!this.canDeliverContract()) return null;
      const result = this.deliverContract();
      if (!result.ok) return null;
      this._autoStats().shipperContractDeliveriesTotal += 1;
      this.save.markDirty?.();
      return { kind: "contract", reward: result.reward, contract: result.contract };
    };
    const tryOrder = () => {
      if (!this.canDeliverOrder()) return null;
      const reward = this.getOrderReward();
      if (!this.deliverOrder()) return null;
      this._autoStats().shipperDeliveriesTotal += 1;
      this.save.markDirty?.();
      return { kind: "order", reward };
    };
    let action = null;
    const sellBatch = () => {
      if (this.getSurplus() < SHIPPER_SURPLUS_BATCH) return null;
      const result = this.sellSurplus();
      if (!result.ok) return null;
      const stats = this._autoStats();
      stats.shipperSurplusSoldTotal += result.sold;
      stats.shipperSurplusEarnedTotal += result.earned;
      this.save.markDirty?.();
      return { kind: "surplus", sold: result.sold, earned: result.earned };
    };
    if (prioritized && this.canDeliverContract()) {
      action = tryContract();
    }
    if (!action) action = sellBatch();
    if (action) return action;
    if (prioritized) {
      action = tryContract() || tryOrder();
    } else if (this.canDeliverContract()) {
      const contract = this.getActiveContract();
      const nextOrderSize = orderSizeFor(this.state.ordersDelivered + 1);
      const orderKeepsContract =
        (this.state.finished || 0) - this.getOrderSize() >=
        contract.qty + nextOrderSize;
      action = orderKeepsContract
        ? (tryOrder() || tryContract())
        : (tryContract() || tryOrder());
    } else {
      action = tryOrder() || tryContract();
    }
    if (action) return action;
    if (this.getSurplus() > 0) {
      const result = this.sellSurplus();
      if (result.ok) {
        const stats = this._autoStats();
        stats.shipperSurplusSoldTotal += result.sold;
        stats.shipperSurplusEarnedTotal += result.earned;
        this.save.markDirty?.();
        return { kind: "surplus", sold: result.sold, earned: result.earned };
      }
    }
    return null;
  }

  partsCost(building) {
    const spec = building ? specOf(building.type) : null;
    return spec ? partsCostFor(spec.cost) : 0;
  }

  // Reparo atômico (VS08): peças cobradas na conclusão, tudo ou nada.
  // Manual (Sidney): estação falhada ou em aviso (≤40), +35 — sempre
  // possível, qualquer especialidade. Manutentor: só falhada da própria
  // especialidade, +50 (pontos vêm do chamador). Sem saldo = nada muda.
  applyRepair(buildingId, { points, source = "manual", specialty = null } = {}) {
    const building = this.getBuildings().find(b => b.id === buildingId);
    if (!building) return { ok: false, reason: "not-found", cost: 0 };
    const spec = specOf(building.type);
    if (!spec || spec.rate <= 0) return { ok: false, reason: "not-producer", cost: 0 };
    if (source === "maintainer") {
      if (!isFaulted(building)) return { ok: false, reason: "not-faulted", cost: 0 };
      if (building.faultType !== specialty) {
        return { ok: false, reason: "specialty", cost: 0 };
      }
    } else if (!isFaulted(building) && conditionOf(building) > CONDITION_WARN) {
      return { ok: false, reason: "healthy", cost: 0 };
    }
    const cost = this.partsCost(building);
    if (this.state.money < cost) return { ok: false, reason: "money", cost };
    this.state.money -= cost;
    building.condition = Math.min(100, conditionOf(building) + points);
    if (building.condition > CONDITION_FAULT) building.faultType = null;
    const stats = this._stats();
    stats.partsSpentTotal += cost;
    stats.repairsTotal += 1;
    this._persistAndRefresh();
    this.onBuildingBuilt?.(this.state.buildings);
    this.ui.onMaintenanceEvent?.({
      kind: "repaired", building, cost, source, specialty,
      condition: building.condition
    });
    return { ok: true, cost, condition: building.condition, building };
  }

  manualRepair(buildingId) {
    return this.applyRepair(buildingId, {
      points: MANUAL_REPAIR_POINTS, source: "manual"
    });
  }

  buildMachine() { return this.buildBuilding("starter"); }

  // Motivo do bloqueio de construção (para a UI explicar, VS10):
  // "bays" = sem baia livre (comprar expansão), "tier", "money".
  buildBlockReason(type) {
    const spec = specOf(type);
    if (!spec) return "type";
    if (this.getBuildings().length >= this.getStationLimit()) return "bays";
    if (this.state.ordersDelivered + 1 < spec.tier) return "tier";
    if (this.state.money < spec.cost) return "money";
    return null;
  }

  buildBuilding(type) {
    const spec = specOf(type);
    if (!spec) return false;
    const s = this.state;
    this._lastBuildReason = this.buildBlockReason(type);
    if (this._lastBuildReason) return false;
    s.money -= spec.cost;
    s.buildings = s.buildings || [];
    s.buildings.push({
      id: `${type}-${Date.now()}-${s.buildings.length}`, type, level: 1,
      automated: false, condition: 100, faultType: null, faultCount: 0
    });
    s.machineBuilt = true;
    s.unlockedTier = Math.max(s.unlockedTier, spec.tier);
    this._persistAndRefresh();
    this.onBuildingBuilt?.(s.buildings);
    this._checkMissions();
    this.ui.refresh(this.state);
    return true;
  }

  // Depósito: 1 lote de componentes por toque (100/200/300/500 com
  // logística, sempre R$ 3/un). Respeita dinheiro e capacidade; lote
  // que não cabe inteiro é recusado (nada de compra parcial silenciosa
  // nem componente grátis).
  buyComponents() {
    const s = this.state;
    const capacity = this.getComponentCapacity();
    const lot = this.getComponentLot();
    const lotCost = this.getComponentLotCost();
    if (s.money < lotCost) {
      return { ok: false, reason: "money", components: s.components, capacity, lot, cost: lotCost };
    }
    if (s.components + lot > capacity) {
      return { ok: false, reason: "capacity", components: s.components, capacity, lot, cost: lotCost };
    }
    s.money -= lotCost;
    s.components += lot;
    s.componentsBoughtTotal = (s.componentsBoughtTotal || 0) + lot;
    this._persistAndRefresh();
    this._checkMissions();
    this.ui.refresh(this.state);
    return { ok: true, bought: lot, cost: lotCost, components: s.components, capacity };
  }

  // Expedição: entrega consome exatamente o tamanho do pedido atual e
  // paga R$ 12/un + bônus de qualidade do P&D, atômico. Guarda de
  // 250 ms contra clique duplo acidental; o segundo toque imediato
  // não duplica a entrega.
  deliverOrder() {
    const now = this.now();
    if (now - this._lastDeliverAt < 250) return false;
    if (!this.canDeliverOrder()) return false;
    const s = this.state;
    const reward = this.getOrderReward();
    s.finished -= this.getOrderSize();
    s.ordersDelivered += 1;
    s.money += reward;
    this._addReputation(REPUTATION_POINTS.orderDelivered, "order-delivered");
    s.unlockedTier = Math.min(4, 1 + Math.floor(s.ordersDelivered / 2));
    this._lastDeliverAt = now;
    this._persistAndRefresh();
    this._checkMissions();
    this.ui.refresh(this.state);
    return true;
  }

  // Expedição: vende só o excedente acima do reservado ao pedido atual,
  // a R$ 7/un. Sem excedente não há nada a vender.
  sellSurplus() {
    const surplus = this.getSurplus();
    if (surplus <= 0) return { ok: false, sold: 0, earned: 0 };
    const earned = surplus * SURPLUS_PRICE;
    this.state.finished -= surplus;
    this.state.money += earned;
    this.state.surplusSoldTotal = (this.state.surplusSoldTotal || 0) + surplus;
    this._persistAndRefresh();
    this._checkMissions();
    this.ui.refresh(this.state);
    return { ok: true, sold: surplus, earned };
  }

  automationCost(building) {
    const spec = building ? specOf(building.type) : null;
    return spec ? Math.round(spec.cost * AUTOMATION_COST_RATIO) : 0;
  }

  // Upgrade por estação (painel Fábrica): 40% do custo da estação (custo
  // de upgrade, não eficiência), flag automated salva no building.
  // Armazém não automatiza (rate 0).
  automateBuilding(id) {
    const building = this.getBuildings().find(b => b.id === id);
    if (!building) return { ok: false, reason: "not-found", cost: 0 };
    const spec = specOf(building.type);
    if (!spec || spec.rate <= 0) return { ok: false, reason: "not-producer", cost: 0 };
    if (building.automated) return { ok: false, reason: "already", cost: 0 };
    const cost = this.automationCost(building);
    if (this.state.money < cost) return { ok: false, reason: "money", cost };
    this.state.money -= cost;
    building.automated = true;
    this._persistAndRefresh();
    this.onBuildingBuilt?.(this.state.buildings);
    this._checkMissions();
    this.ui.refresh(this.state);
    return { ok: true, cost };
  }

  // Offline: só estações automatizadas, 50% de eficiência, teto de 2h,
  // unidades inteiras limitadas pelos componentes em estoque. Não gera
  // dinheiro nem componentes. Relógio para trás = zero (e não grava,
  // para não "destravar" ganho futuro). Processa uma única vez a partir
  // de lastSavedAt e persiste ANTES de retornar — quem chama só mostra
  // o toast resumo depois, então fechar o app não duplica o ganho.
  // VS08: desgaste offline proporcional às unidades de cada estação
  // (1 ponto a cada 1,5 min de produção efetiva = rate×1,5 unidades),
  // com a produção de cada estação limitada pelo tempo até falhar:
  // nunca produz além da falha nem desgasta abaixo de 20. Grace vale
  // offline também (sem 1ª entrega, sem desgaste). Estação já falhada
  // não produz offline. Salário de manutentor NÃO corre offline (eles
  // não trabalham fora da sessão) — documentado no relatório v22.
  applyOffline(nowMs = this.now()) {
    const s = this.state;
    const last = s.lastSavedAt || 0;
    const automatedRate = this.getAutomatedRate();
    const empty = { units: 0, minutes: 0, capped: false, automatedRate, faults: [] };
    if (!last || !(nowMs > last)) return empty;

    const elapsedMinutes = (nowMs - last) / 60000;
    const minutes = Math.min(elapsedMinutes, OFFLINE_CAP_MINUTES);
    const grace = (s.ordersDelivered || 0) < 1;
    const stations = this.getActiveBuildings().filter(b => b.automated);
    // Eficiência do P&D vale offline na mesma proporção (VS10).
    const efficiency = this.getEfficiencyMultiplier();
    // Potencial por estação, limitado pela condição (tempo até falhar).
    const plans = stations.map(building => {
      const rate = specOf(building.type).rate * efficiency;
      let potential = Math.floor(rate * minutes * OFFLINE_EFFICIENCY);
      if (!grace) {
        const maxByCondition = Math.floor(
          (conditionOf(building) - CONDITION_FAULT) *
          (WEAR_SECONDS_PER_POINT / 60) * rate);
        potential = Math.min(potential, Math.max(0, maxByCondition));
      }
      return { building, rate, potential, units: 0 };
    });
    // Componentes são o teto compartilhado: distribui proporcional ao
    // potencial (piso), resto vai para as primeiras estações.
    let budget = Math.max(0, Math.floor(s.components || 0));
    const totalPotential = plans.reduce((n, p) => n + p.potential, 0);
    if (totalPotential > 0 && budget > 0) {
      if (totalPotential <= budget) {
        for (const plan of plans) plan.units = plan.potential;
      } else {
        let assigned = 0;
        for (const plan of plans) {
          plan.units = Math.floor(budget * plan.potential / totalPotential);
          assigned += plan.units;
        }
        for (const plan of plans) {
          if (assigned >= budget) break;
          const extra = Math.min(plan.potential - plan.units, budget - assigned);
          plan.units += extra;
          assigned += extra;
        }
      }
    }
    const units = plans.reduce((n, p) => n + p.units, 0);
    const faults = [];
    if (units > 0) {
      s.components -= units;
      s.finished += units;
      s.produced += units;
      s.experience += units * 0.05;
    }
    if (!grace) {
      for (const plan of plans) {
        if (plan.units <= 0) continue;
        const wear = plan.units / (plan.rate * (WEAR_SECONDS_PER_POINT / 60));
        const before = conditionOf(plan.building);
        const after = before - wear;
        if (after <= CONDITION_FAULT + 1e-9) {
          plan.building.condition = CONDITION_FAULT;
          plan.building.faultType = faultTypeFor(
            plan.building.type, plan.building.faultCount || 0);
          plan.building.faultCount = (plan.building.faultCount || 0) + 1;
          this._stats().faultsTotal += 1;
          // Tempo parado offline aproximado: do instante da falha até
          // o fim da janela (teto de 2h), em segundos de estação.
          const minutesToFault = plan.units / (plan.rate * OFFLINE_EFFICIENCY);
          this._stats().downtimeSeconds +=
            Math.max(0, minutes - minutesToFault) * 60;
          faults.push({
            buildingId: plan.building.id, type: plan.building.type,
            faultType: plan.building.faultType
          });
        } else {
          plan.building.condition = after;
        }
      }
    }
    // Persiste sempre que o relógio avançou: consome a janela uma vez só,
    // mesmo com zero unidades (sem automatizada/sem componentes), para a
    // mesma janela não render depois de comprar componentes/automatizar.
    this.save.markDirty?.();
    this.save.write(true);
    this._checkMissions();
    this.ui.refresh(s);
    return {
      units, minutes, capped: elapsedMinutes > OFFLINE_CAP_MINUTES,
      automatedRate, faults
    };
  }
}
