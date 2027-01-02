// VS06-C3: missões sequenciais da Fernanda (guia, sem travar gameplay).
// Lógica pura/testável: este módulo não importa save nem UI. A concessão
// da recompensa + marcação em missionsDone + persistência acontecem na
// mesma transação dentro de evaluateMissions (quem chama passa o save;
// a escrita é feita aqui antes de retornar, então reload nunca duplica).
//
// Recompensas pequenas e idempotentes: total das 8 = R$ 500 em dinheiro
// + 90 componentes (avaliados a R$ 3/un = R$ 270) = R$ 770 de valor,
// abaixo do teto de 10% do custo da 2ª estação (molding).
export const BALANCE_GOAL = 15000;
export const PRODUCE_GOAL = 50;

const producingCount = s =>
  (s.buildings || []).filter(b => b.type !== "warehouse").length;

export const MISSION_DEFS = [
  {
    id: "build-first-station",
    title: "Construir a primeira estação",
    desc: "Monte a Montagem manual para começar a produzir.",
    fernanda: "Vamos começar? Construa a primeira estação e a fábrica ganha vida.",
    reward: { money: 0, components: 30 },
    isDone: s => producingCount(s) >= 1
  },
  {
    id: "buy-components",
    title: "Comprar componentes",
    desc: "Compre um lote de componentes no depósito (oeste).",
    fernanda: "Sem componente a linha para. Passe no depósito e traga um lote.",
    reward: { money: 100, components: 0 },
    isDone: s => (s.componentsBoughtTotal || 0) > 0
  },
  {
    id: "produce-units",
    title: `Produzir ${PRODUCE_GOAL} unidades`,
    desc: `Produza ${PRODUCE_GOAL} kits no total.`,
    fernanda: "Linha rodando é o que importa. Quero ver os primeiros kits saindo.",
    reward: { money: 0, components: 30 },
    isDone: s => (s.produced || 0) >= PRODUCE_GOAL
  },
  {
    id: "first-delivery",
    title: "Primeira entrega",
    desc: "Entregue o primeiro pedido na expedição (leste).",
    fernanda: "Pedido pronto? Entrega na expedição e o cliente fica feliz.",
    reward: { money: 150, components: 0 },
    isDone: s => (s.ordersDelivered || 0) >= 1
  },
  {
    id: "automate-station",
    title: "Automatizar uma estação",
    desc: "Automatize uma estação no painel Fábrica (produz offline).",
    fernanda: "Automatiza uma estação: ela trabalha mesmo com você fora.",
    reward: { money: 100, components: 0 },
    isDone: s => (s.buildings || []).some(b => b.automated)
  },
  {
    id: "second-station",
    title: "Segunda estação",
    desc: "Construa uma segunda estação produtora.",
    fernanda: "Uma estação é começo. Duas já é fábrica de verdade.",
    reward: { money: 0, components: 30 },
    isDone: s => producingCount(s) >= 2
  },
  {
    id: "sell-surplus",
    title: "Vender excedente",
    desc: "Venda kits acima do reservado ao pedido na expedição.",
    fernanda: "Sobrou kit além do pedido? Vende o excedente, não deixa parado.",
    reward: { money: 50, components: 0 },
    isDone: s => (s.surplusSoldTotal || 0) > 0,
    // Só "aparece" quando vender é possível (há excedente) ou já vendeu;
    // antes disso fica aguardando sem travar a missão seguinte.
    isAvailable: (s, ctx) => (s.surplusSoldTotal || 0) > 0 || (ctx?.surplus || 0) > 0
  },
  {
    id: "balance-goal",
    title: `Meta de saldo: R$ ${BALANCE_GOAL.toLocaleString("pt-BR")}`,
    desc: `Alcance R$ ${BALANCE_GOAL.toLocaleString("pt-BR")} de saldo.`,
    fernanda: "Meta de caixa: juntar uma reserva boa para o próximo passo.",
    reward: { money: 100, components: 0 },
    isDone: s => (s.money || 0) >= BALANCE_GOAL
  }
];

export const MISSION_IDS = MISSION_DEFS.map(m => m.id);

export function missionRewardValue(def, componentUnitCost = 3) {
  return (def.reward.money || 0) + (def.reward.components || 0) * componentUnitCost;
}
export function totalMissionRewardValue(componentUnitCost = 3) {
  return MISSION_DEFS.reduce((n, d) => n + missionRewardValue(d, componentUnitCost), 0);
}

// missionIndex = índice da primeira missão não concluída (ou 8 = todas).
export function firstPendingIndex(missionsDone = []) {
  const done = new Set(missionsDone);
  const idx = MISSION_DEFS.findIndex(d => !done.has(d.id));
  return idx === -1 ? MISSION_DEFS.length : idx;
}

// Missão exibida como "atual": a primeira pendente disponível. A de
// excedente, enquanto impossível, é pulada na exibição (aguarda) e a
// seguinte vira a guia — sem marcar nada como concluído.
export function currentMission(state, ctx = {}) {
  const done = new Set(state.missionsDone || []);
  let waiting = null;
  for (const def of MISSION_DEFS) {
    if (done.has(def.id)) continue;
    if (def.isAvailable && !def.isAvailable(state, ctx)) {
      waiting = waiting || def;
      continue;
    }
    return def;
  }
  return waiting; // só restou a que aguarda excedente (ou null = tudo feito)
}

// Migração v5→v6: jogador antigo tem as missões já cumpridas PELOS FATOS
// marcadas, SEM recompensa retroativa (nada de inflar saldo/estoque).
// Fatos usados: estações existentes, produção acumulada, entregas,
// automação, saldo. Comprar componentes é inferido de produced > 50
// (estoque inicial) ou de já ter entregue pedido. Vender excedente não
// tem fato registrado no save antigo — fica pendente para fazer de novo.
export function missionsDoneFromFacts(state) {
  const done = [];
  if (producingCount(state) >= 1) done.push("build-first-station");
  if ((state.produced || 0) > 50 || (state.ordersDelivered || 0) >= 1) done.push("buy-components");
  if ((state.produced || 0) >= PRODUCE_GOAL) done.push("produce-units");
  if ((state.ordersDelivered || 0) >= 1) done.push("first-delivery");
  if ((state.buildings || []).some(b => b.automated)) done.push("automate-station");
  if (producingCount(state) >= 2) done.push("second-station");
  if ((state.money || 0) >= BALANCE_GOAL) done.push("balance-goal");
  return done;
}

// Avalia em ordem a partir da primeira pendente. Ignorar missões não
// bloqueia o jogo: fatos cumpridos fora de ordem são reconhecidos quando
// a sequência chega neles. Única exceção ao bloqueio sequencial: a
// missão de excedente impossível não trava a seguinte.
// ctx: { surplus, componentCapacity }.
// Retorna as missões concluídas NESTA chamada (para toast/balão).
export function evaluateMissions(save, ctx = {}) {
  const s = save.state;
  if (!Array.isArray(s.missionsDone)) s.missionsDone = [];
  const done = new Set(s.missionsDone);
  const completed = [];

  for (const def of MISSION_DEFS) {
    if (done.has(def.id)) continue;
    if (!def.isDone(s)) {
      // Excedente ainda impossível: aguarda sem travar as seguintes.
      if (def.isAvailable && !def.isAvailable(s, ctx)) continue;
      break; // sequencial: a atual pendente guia, as próximas esperam
    }
    // Transação única: recompensa + marcação + índice, persistido abaixo
    // antes de qualquer toast. Componentes respeitam a capacidade (o que
    // não couber é perdido — recompensa pequena, depósito quase nunca cheio
    // neste ponto do jogo; documentado no relatório).
    let grantedComponents = 0;
    if (def.reward.components > 0) {
      const capacity = Number.isFinite(ctx.componentCapacity) ? ctx.componentCapacity : Infinity;
      grantedComponents = Math.max(0, Math.min(def.reward.components, capacity - (s.components || 0)));
      s.components = (s.components || 0) + grantedComponents;
    }
    if (def.reward.money > 0) s.money = (s.money || 0) + def.reward.money;
    done.add(def.id);
    s.missionsDone = MISSION_DEFS.filter(d => done.has(d.id)).map(d => d.id);
    completed.push({ ...def, grantedComponents });
  }

  s.missionIndex = firstPendingIndex(s.missionsDone);
  if (completed.length > 0) {
    save.markDirty?.();
    save.write(true); // persiste concessão+marcação antes de retornar
  }
  return completed;
}
