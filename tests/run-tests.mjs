// Testes automatizados do Fernanda Care (node, módulos reais).
// Rodar: node tests/run-tests.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { BUILD_ID, BUILD_LABEL, GAME } from "../src/config/gameConfig.js";
import { SAVE_VERSION, BUILDING_TYPES, normalizeSave, looksLikeSave } from "../src/save/SaveSchema.js";
import { SaveManager } from "../src/save/SaveManager.js";
import {
  ProductionSystem, BUILDING_CATALOG, ORDER_SIZE, ORDER_REWARD,
  COMPONENT_LOT, COMPONENT_LOT_COST, COMPONENT_UNIT_COST, SURPLUS_PRICE,
  orderSizeFor, productNameForOrder, PRODUCT_NAMES
} from "../src/gameplay/ProductionSystem.js";
import {
  MISSION_DEFS, MISSION_IDS, evaluateMissions, currentMission,
  totalMissionRewardValue
} from "../src/gameplay/Missions.js";
import {
  Fernanda, FERNANDA_POS, isNearFernanda, fernandaLine
} from "../src/characters/Fernanda.js";
import { componentCapacity } from "../src/save/SaveSchema.js";
import {
  DEPOT_POINT, SHIPPING_POINT, nearestStockPoint, crateCountFor
} from "../src/world/StockPoints.js";
import { clampOrderDisplay } from "../src/ui/UIManager.js";
import {
  CollisionWorld, STATIC_COLLIDERS, stationCollider, collides,
  moveCircle, resolveOverlap, findSafeSpawn, normalizeInput, PLAYER_RADIUS
} from "../src/world/Collision.js";
import {
  MaintainerAgents, faultTypeFor, partsCostFor, specialtyOf,
  CONDITION_WARN, CONDITION_FAULT, AGENT_RADIUS
} from "../src/gameplay/MaintenanceSystem.js";
import {
  generateOffers, CONTRACT_PROFILES, contractFee, contractPenalty
} from "../src/gameplay/Contracts.js";
import {
  StaffAgents, staffRoleOf, sanitizeAutomationConfig
} from "../src/gameplay/StaffSystem.js";
import {
  RESEARCH_COSTS, EXPANSION_COSTS, sanitizeResearch, sanitizeExpansion,
  efficiencyMultiplier, componentLotFor, qualityBonusPerUnit,
  baysForExpansion, expansionNeededFor
} from "../src/gameplay/Research.js";
import { STATION_GRID, bayPosition } from "../src/world/Collision.js";
import {
  CAMPAIGNS, REPUTATION_LEVELS, REPUTATION_MAX, REPUTATION_POINTS,
  CONTRACT_BONUS_CAP, campaignOf, reputationLevel,
  reputationContractBonus, combinedContractBonus,
  campaignBreakEvenBaseRevenue, sanitizeCampaign, reputationFromFacts
} from "../src/gameplay/Reputation.js";
import { priceContract } from "../src/gameplay/Contracts.js";
import { objectiveTarget } from "../src/gameplay/Objective.js";
import { isFreshState } from "../src/save/SaveSchema.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let passed = 0;
const pending = [];
function test(name, fn) {
  const run = async () => {
    try {
      await fn();
      passed++;
      console.log(`ok - ${name}`);
    } catch (error) {
      console.error(`FALHOU - ${name}`);
      throw error;
    }
  };
  pending.push(run());
}

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    failNextSet: false,
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem(k, v) {
      if (this.failNextSet) { this.failNextSet = false; throw new Error("quota"); }
      map.set(k, String(v));
    },
    removeItem: k => map.delete(k)
  };
}
const uiStub = { refresh() {} };

// ---------- identidade / BUILD_ID ----------
test("BUILD_ID formato e label", () => {
  assert.match(BUILD_ID, /^VS06-v33-\d{8}$/);
  assert.equal(BUILD_LABEL, "VS06 · v33");
  assert.equal(GAME.buildId, BUILD_ID);
  assert.equal(GAME.version, undefined);
});

test("index.html e sw.js derivam do BUILD_ID", () => {
  const index = readFileSync(join(root, "index.html"), "utf8");
  const sw = readFileSync(join(root, "sw.js"), "utf8");
  assert.ok(index.includes(`?v=${BUILD_ID}`), "assets com ?v=BUILD_ID");
  assert.ok(!index.includes("v32") && !index.includes("v31") && !index.includes("v30") && !index.includes("v25") && !index.includes("v24") && !index.includes("v23") && !index.includes("v22") && !index.includes("v21") && !index.includes("v20") && !index.includes("VS05"), "sem strings velhas no index");
  assert.ok(index.includes('id="components"') && index.includes('id="finished"'), "chips de estoque no HUD");
  assert.ok(index.includes('id="ctx-buy"') && index.includes('id="ctx-deliver"') && index.includes('id="ctx-sell"'), "botões contextuais depósito/expedição");
  assert.ok(index.includes('id="ctx-fernanda"') && index.includes('id="fernanda-bubble"'), "interação/balão da Fernanda");
  assert.ok(index.includes('data-panel="missions"'), "painel de missões no menu");
  assert.ok(index.includes('data-panel="team"'), "painel Equipe no menu (VS08)");
  assert.ok(index.includes('id="ctx-repair"'), "botão contextual de reparo (VS08)");
  assert.ok(index.includes(BUILD_LABEL), "chip com label atual");
  assert.ok(sw.includes(`"${BUILD_ID}"`), "SW com BUILD_ID literal");
  assert.ok(sw.includes('"fernanda-care-" + BUILD_ID'), "cache derivado do BUILD_ID");
  assert.ok(!sw.includes("skipWaiting()") || sw.includes("SKIP_WAITING"), "SW sem skipWaiting automático");
});

test("toast acima do painel (z-index)", () => {
  const css = readFileSync(join(root, "styles/game.css"), "utf8");
  const panel = Number(css.match(/#panel\{z-index:(\d+)\}/)[1]);
  const toast = Number(css.match(/#toast\{z-index:(\d+)/)[1]);
  assert.ok(toast > panel, `toast ${toast} > panel ${panel}`);
});

test("tipos do schema batem com o catálogo", () => {
  assert.deepEqual([...BUILDING_TYPES].sort(), BUILDING_CATALOG.map(b => b.type).sort());
});

// ---------- schema / migração / saneamento ----------
test("save vazio vira padrão v10 com 50 componentes e missões zeradas", () => {
  const s = normalizeSave(null);
  assert.equal(s.version, 10);
  assert.equal(SAVE_VERSION, 10);
  assert.equal(s.missionIndex, 0);
  assert.deepEqual(s.missionsDone, []);
  assert.equal(s.componentsBoughtTotal, 0);
  assert.equal(s.surplusSoldTotal, 0);
  assert.equal(s.money, 12500);
  assert.equal(s.lastSavedAt, 0);
  assert.equal(s.components, 50, "jogo novo: 50 componentes");
  assert.equal(s.finished, 0);
  assert.deepEqual(s.buildings, []);
});

test("migração v3/v4 → v10 preserva progresso + cortesia + excedente + missões pelos fatos", () => {
  const v4 = { version: 4, money: 9102, machineBuilt: true, produced: 265, ordersDelivered: 1,
    buildings: [{ id: "starter-1", type: "starter", level: 1 }], unlockedTier: 1, experience: 13.25, lastSavedAt: 123 };
  const s = normalizeSave(v4);
  assert.equal(s.version, 10);
  assert.equal(s.money, 9102, "dinheiro preservado (sem recompensa retroativa de missão)");
  assert.equal(s.produced, 265);
  assert.equal(s.ordersDelivered, 1, "pedidos preservados");
  assert.equal(s.buildings.length, 1, "estações preservadas");
  assert.equal(s.components, 100, "cortesia única de 100 componentes");
  assert.equal(s.finished, 165, "excedente real 265-100 preservado (>100)");
  assert.equal(s.lastSavedAt, 123);
  assert.deepEqual(s.missionsDone,
    ["build-first-station", "buy-components", "produce-units", "first-delivery"],
    "missões cumpridas pelos fatos, sem recompensa");
  assert.equal(s.missionIndex, 4);
  assert.equal(s.components, 100, "componentes só a cortesia, sem recompensa de missão");
});

test("save legado machineBuilt sem estações migra com starter", () => {
  const s = normalizeSave({ machineBuilt: true, money: 7000 });
  assert.equal(s.buildings.length, 1);
  assert.equal(s.buildings[0].type, "starter");
  assert.equal(s.machineBuilt, true);
  assert.equal(s.components, 100, "legado também recebe a cortesia da migração");
  assert.equal(s.finished, 0);
  assert.deepEqual(s.missionsDone, ["build-first-station"]);
  assert.equal(s.missionIndex, 1);
});

test("saneamento: saldo negativo, tipo inválido, ids duplicados, campos lixo", () => {
  const s = normalizeSave({
    version: 3, money: -500, produced: "abc", ordersDelivered: 2.7, unlockedTier: 99,
    experience: -3, lastSavedAt: "ontem", hacker: "x",
    buildings: [
      { id: "a", type: "hacked", level: 99 },
      { id: "a", type: "starter", level: 0 },
      { id: "a", type: "molding", level: 2 },
      { type: "pcb" },
      null, "lixo"
    ]
  });
  assert.equal(s.money, 0);
  assert.equal(s.produced, 0);
  assert.equal(s.ordersDelivered, 2);
  assert.equal(s.unlockedTier, 4);
  assert.equal(s.experience, 0);
  assert.equal(s.lastSavedAt, 0);
  assert.equal(s.hacker, undefined);
  assert.deepEqual(s.buildings.map(b => b.type), ["starter", "molding", "pcb"]);
  assert.equal(new Set(s.buildings.map(b => b.id)).size, 3);
  assert.equal(s.buildings[0].level, 1);
  assert.equal(s.components, 100, "migração concede cortesia mesmo com lixo");
  assert.equal(s.finished, 0, "excedente negativo clampado em 0");
});

test("looksLikeSave rejeita lixo", () => {
  for (const bad of [null, 42, "x", [], {}, { foo: 1 }]) assert.equal(looksLikeSave(bad), false);
  assert.equal(looksLikeSave({ version: 3 }), true);
  assert.equal(looksLikeSave({ money: 1 }), true);
});

// ---------- SaveManager: dirty/autosave/backup ----------
test("não grava parado; grava sujo; limpa flag e avança lastSavedAt", () => {
  const storage = fakeStorage();
  let clock = 1000;
  const save = new SaveManager({ storage, now: () => clock });
  save.load();
  assert.equal(save.write(), true);
  assert.equal(storage.map.size, 0, "sem dirty não escreve");
  save.state.money = 8000;
  save.markDirty();
  clock = 2000;
  assert.equal(save.write(), true);
  assert.equal(save.dirty, false);
  assert.equal(save.state.lastSavedAt, 2000);
  const stored = JSON.parse(storage.map.get(GAME.saveKey));
  assert.equal(stored.money, 8000);
  assert.equal(stored.version, 10);
  assert.equal(stored.lastSavedAt, 2000);
});

test("falha de escrita mantém dirty e não avança lastSavedAt; retry funciona", () => {
  const storage = fakeStorage();
  let errors = 0;
  const save = new SaveManager({ storage, now: () => 5000, onError: () => errors++ });
  save.load();
  save.state.money = 1;
  save.markDirty();
  storage.failNextSet = true;
  assert.equal(save.write(), false);
  assert.equal(save.dirty, true);
  assert.equal(save.state.lastSavedAt, 0);
  assert.equal(errors, 1);
  assert.equal(save.write(), true);
  assert.equal(save.dirty, false);
  assert.equal(save.state.lastSavedAt, 5000);
});

test("backup guarda snapshot anterior válido; principal corrompido recupera do backup", () => {
  const storage = fakeStorage();
  const save = new SaveManager({ storage, now: () => 100 });
  save.load();
  save.state.money = 1111; save.markDirty(); save.write();
  save.state.money = 2222; save.markDirty(); save.write();
  const backup = JSON.parse(storage.map.get(GAME.saveBackupKey));
  assert.equal(backup.money, 1111, "backup = snapshot anterior");
  // corrompe o principal
  storage.map.set(GAME.saveKey, "{json quebrado");
  const save2 = new SaveManager({ storage, now: () => 200 });
  save2.load();
  assert.equal(save2.recoveredFrom, "backup");
  assert.equal(save2.state.money, 1111);
  assert.equal(save2.dirty, true, "restaura principal no próximo ciclo");
  save2.write();
  assert.equal(JSON.parse(storage.map.get(GAME.saveKey)).money, 1111);
});

test("principal e backup corrompidos → padrão, sem quebrar", () => {
  const storage = fakeStorage({ [GAME.saveKey]: "42", [GAME.saveBackupKey]: "[]" });
  const save = new SaveManager({ storage });
  save.load();
  assert.equal(save.recoveredFrom, "default");
  assert.equal(save.state.money, 12500);
});

test("migração v4 no load marca dirty para regravar em v9 uma vez só", () => {
  const v3 = JSON.stringify({ version: 4, money: 3000, machineBuilt: true, produced: 350, ordersDelivered: 1, buildings: [{ id: "s1", type: "starter", level: 1 }], unlockedTier: 1, experience: 0, lastSavedAt: 10 });
  const storage = fakeStorage({ [GAME.saveKey]: v3 });
  const save = new SaveManager({ storage, now: () => 777 });
  save.load();
  assert.equal(save.state.version, 10);
  assert.equal(save.dirty, true);
  save.flush();
  const stored = JSON.parse(storage.map.get(GAME.saveKey));
  assert.equal(stored.version, 10);
  assert.equal(stored.lastSavedAt, 777);
  assert.equal(stored.money, 3000);
  assert.equal(stored.components, 100, "cortesia gravada na migração");
  assert.equal(stored.finished, 250, "excedente 350-100 preservado");
  // Segunda leitura (já v8): cortesia/recompensa NÃO se repetem.
  const save2 = new SaveManager({ storage, now: () => 888 });
  save2.load();
  assert.equal(save2.state.components, 100);
  save2.state.components = 30; save2.markDirty(); save2.write();
  const save3 = new SaveManager({ storage, now: () => 999 });
  save3.load();
  assert.equal(save3.state.components, 30, "sem cortesia repetida em v9");
  assert.equal(save3.dirty, false);
});

test("autosave grava sujo no intervalo e ignora limpo", () => {
  const storage = fakeStorage();
  const save = new SaveManager({ storage, now: () => 42 });
  save.load();
  let tick = null;
  const timers = {
    setInterval: (fn) => { tick = fn; return 1; },
    clearInterval: () => {}
  };
  save.startAutosave(2000, timers);
  tick();
  assert.equal(storage.map.size, 0, "limpo não grava");
  save.state.money = 999; save.markDirty();
  tick();
  assert.equal(JSON.parse(storage.map.get(GAME.saveKey)).money, 999);
  save.stopAutosave(timers);
});

test("lifecycle: visibilitychange hidden e pagehide fazem flush", () => {
  const storage = fakeStorage();
  const save = new SaveManager({ storage, now: () => 42 });
  save.load();
  const listeners = {};
  const doc = { visibilityState: "visible", addEventListener: (n, fn) => listeners[n] = fn, removeEventListener: () => {} };
  const win = { addEventListener: (n, fn) => listeners[n] = fn, removeEventListener: () => {} };
  save.attachLifecycle(doc, win);
  save.state.money = 555; save.markDirty();
  listeners.visibilitychange();
  assert.equal(storage.map.size, 0, "visible não grava");
  doc.visibilityState = "hidden";
  listeners.visibilitychange();
  assert.equal(JSON.parse(storage.map.get(GAME.saveKey)).money, 555);
  save.state.money = 666; save.markDirty();
  listeners.pagehide();
  assert.equal(JSON.parse(storage.map.get(GAME.saveKey)).money, 666);
});

test("reset apaga principal+backup e grava padrão", () => {
  const storage = fakeStorage();
  const save = new SaveManager({ storage, now: () => 42 });
  save.load();
  save.state.money = 1; save.markDirty(); save.write();
  save.state.money = 2; save.markDirty(); save.write();
  assert.ok(storage.map.has(GAME.saveBackupKey));
  save.reset();
  assert.equal(save.state.money, 12500);
  assert.equal(save.state.components, 50, "reset volta ao jogo novo (50)");
  assert.equal(save.state.finished, 0);
  assert.equal(storage.map.has(GAME.saveBackupKey), false);
  assert.equal(JSON.parse(storage.map.get(GAME.saveKey)).money, 12500);
});

// ---------- C2: loop de estoque ----------
function freshGame(now = () => 1000) {
  const storage = fakeStorage();
  const save = new SaveManager({ storage, now });
  save.load();
  const production = new ProductionSystem(save, uiStub, { now });
  return { storage, save, production };
}

test("produção consome componentes, sem receita passiva; faminto para e retoma", () => {
  const { storage, save, production: p } = freshGame();
  assert.equal(save.state.components, 50);
  assert.equal(p.buildBuilding("starter"), true);
  assert.equal(save.state.money, 7500);
  assert.equal(save.state.components, 80, "50 iniciais + 30 da missão 1");
  assert.equal(JSON.parse(storage.map.get(GAME.saveKey)).money, 7500, "build persiste na hora");
  // 60s a 1,5 un/s pediria 90, mas só há 80 componentes.
  for (let s = 0; s < 60; s++) p.update(1);
  assert.equal(save.state.components, 0, "consumiu todos os componentes");
  assert.equal(save.state.finished, 80, "produziu só o que tinha componente");
  assert.equal(save.state.produced, 80);
  assert.equal(save.state.money, 7500, "sem receita passiva por segundo");
  assert.equal(p.isStarved(), true, "estado faminto");
  assert.equal(p.getConsumptionRate(), 0, "faminto não consome");
  assert.equal(save.dirty, true, "produção suja o save (autosave persiste)");
  // Faminto não banca produção: mais 60s parado não gera nada.
  for (let s = 0; s < 60; s++) p.update(1);
  assert.equal(save.state.finished, 80);
  // Repor no depósito retoma na hora.
  const buy = p.buyComponents(); // lote R$ 300; missões 2 (+R$100) e 3 (+30 comp)
  assert.equal(buy.ok, true);
  assert.equal(save.state.components, 130);
  assert.equal(save.state.money, 7300);
  assert.equal(p.isStarved(), false);
  for (let s = 0; s < 14; s++) p.update(1); // +21 unidades
  assert.equal(save.state.finished, 101);
  assert.equal(save.state.components, 109);
  assert.equal(save.state.money, 7300, "dinheiro só na entrega/venda/missão");
  // Reload: estado idêntico, nada duplicado.
  save.flush();
  const save2 = new SaveManager({ storage, now: () => 2000 });
  save2.load();
  assert.equal(save2.state.finished, 101);
  assert.equal(save2.state.components, 109);
  assert.equal(save2.state.money, 7300);
  assert.deepEqual(save2.state.missionsDone,
    ["build-first-station", "buy-components", "produce-units"]);
});

test("entrega atômica: consome o pedido atual, paga R$12/un, clique duplo não duplica", () => {
  let clock = 10000;
  const { storage, save, production: p } = freshGame(() => clock);
  p.buildBuilding("starter");
  save.state.finished = 100;
  assert.equal(p.canDeliverOrder(), true);
  assert.equal(p.deliverOrder(), true);
  assert.equal(p.deliverOrder(), false, "segundo toque imediato ignorado");
  assert.equal(save.state.finished, 0, "consumiu exatamente 100");
  assert.equal(save.state.ordersDelivered, 1);
  assert.equal(ORDER_REWARD, 1200);
  assert.equal(save.state.money, 7500 + ORDER_REWARD, "pagou uma vez só (missão 4 aguarda 2/3)");
  assert.equal(JSON.parse(storage.map.get(GAME.saveKey)).ordersDelivered, 1, "entrega persiste na hora");
  // Pedido 2 é de 125 un / R$ 1.500; com 250 acabados entrega de novo.
  assert.equal(p.getOrderSize(), 125);
  assert.equal(p.getOrderReward(), 1500);
  save.state.finished = 250;
  clock += 1000;
  assert.equal(p.deliverOrder(), true);
  assert.equal(save.state.finished, 125, "consumiu 125 do pedido 2");
  assert.equal(save.state.ordersDelivered, 2);
  assert.equal(save.state.money, 7500 + 1200 + 1500);
  // Pedido 3 é de 150: 124 acabados não entregam.
  assert.equal(p.getOrderSize(), 150);
  save.state.finished = 124;
  clock += 1000;
  assert.equal(p.deliverOrder(), false);
  assert.equal(save.state.finished, 124);
});

test("venda de excedente não consome o reservado ao pedido atual", () => {
  const { save, production: p } = freshGame();
  save.state.finished = 250;
  const sale = p.sellSurplus();
  assert.deepEqual(sale, { ok: true, sold: 150, earned: 150 * SURPLUS_PRICE });
  assert.equal(save.state.finished, 100, "reservado do pedido intacto");
  assert.equal(save.state.money, 12500 + 1050, "150 un x R$7");
  assert.deepEqual(p.sellSurplus(), { ok: false, sold: 0, earned: 0 }, "nada acima do reservado");
  save.state.finished = 80;
  assert.equal(p.sellSurplus().ok, false);
  assert.equal(save.state.finished, 80);
});

test("compra de lote respeita dinheiro e capacidade; armazém amplia", () => {
  const { save, production: p } = freshGame();
  assert.equal(p.getComponentCapacity(), 1000);
  save.state.components = 950;
  const full = p.buyComponents();
  assert.equal(full.ok, false);
  assert.equal(full.reason, "capacity", "lote de 100 não cabe em 950/1000");
  assert.equal(save.state.components, 950, "sem compra parcial silenciosa");
  assert.equal(save.state.money, 12500);
  save.state.components = 900;
  assert.equal(p.buyComponents().ok, true, "900+100 cabe exato");
  assert.equal(save.state.components, 1000);
  assert.equal(save.state.money, 12500 - COMPONENT_LOT_COST);
  // Sem dinheiro não compra.
  save.state.components = 0;
  save.state.money = COMPONENT_LOT_COST - 1;
  const broke = p.buyComponents();
  assert.equal(broke.ok, false);
  assert.equal(broke.reason, "money");
  // Armazém: +1000 de capacidade, sem bônus de preço/receita.
  const warehouse = BUILDING_CATALOG.find(b => b.type === "warehouse");
  assert.match(warehouse.desc, /capacidade/);
  assert.doesNotMatch(warehouse.desc, /20%|receita|bônus de preço/);
  assert.equal(p.getRevenueRate, undefined, "receita passiva removida");
  save.state.buildings.push({ id: "w1", type: "warehouse", level: 1, automated: false });
  assert.equal(p.getComponentCapacity(), 2000);
  assert.equal(componentCapacity(save.state.buildings), 2000);
  save.state.money = 1000;
  save.state.components = 1900;
  assert.equal(p.buyComponents().ok, true, "capacidade ampliada aceita o lote");
});

test("saneamento v7: estoques nunca negativos/NaN/acima da capacidade", () => {
  const s = normalizeSave({
    version: 6, money: 100, produced: 10, ordersDelivered: 0,
    components: 99999, finished: -5,
    buildings: [{ id: "w", type: "warehouse", level: 1 }]
  });
  assert.equal(s.components, 2000, "clampado na capacidade com armazém");
  assert.equal(s.finished, 0);
  const nan = normalizeSave({ version: 6, money: 100, components: NaN, finished: "x", buildings: [] });
  assert.equal(nan.components, 0, "NaN vira 0 em v7 (sem regalar cortesia)");
  assert.equal(nan.finished, 0);
  const frac = normalizeSave({ version: 6, money: 100, components: 10.9, finished: 3.7, buildings: [] });
  assert.equal(frac.components, 10, "estoque inteiro");
  assert.equal(frac.finished, 3);
  // Excedente da migração clampado em 1000 mesmo se produced for enorme.
  const big = normalizeSave({ version: 4, money: 0, produced: 99999, ordersDelivered: 2, buildings: [] });
  assert.equal(big.finished, 1000);
  assert.equal(big.components, 100);
});

test("automatizar: 40% do custo, flag salva, sem repetir, armazém não", () => {
  const { storage, save, production: p } = freshGame();
  p.buildBuilding("starter"); // saldo 7500
  const starter = save.state.buildings[0];
  assert.equal(p.automationCost(starter), 2000, "40% de 5000");
  const result = p.automateBuilding(starter.id);
  assert.deepEqual(result, { ok: true, cost: 2000 });
  assert.equal(save.state.money, 5500);
  assert.equal(starter.automated, true);
  assert.equal(JSON.parse(storage.map.get(GAME.saveKey)).buildings[0].automated, true, "flag persistida");
  assert.equal(p.automateBuilding(starter.id).reason, "already");
  assert.equal(save.state.money, 5500, "não cobra de novo");
  save.state.buildings.push({ id: "w1", type: "warehouse", level: 1, automated: false });
  assert.equal(p.automateBuilding("w1").reason, "not-producer");
  assert.equal(p.automateBuilding("inexistente").reason, "not-found");
  // Sem dinheiro: molding custa 5600 para automatizar (40% de 14000).
  save.state.buildings.push({ id: "m1", type: "molding", level: 1, automated: false });
  save.state.money = 100;
  assert.equal(p.automationCost(save.state.buildings.find(b => b.id === "m1")), 5600);
  assert.equal(p.automateBuilding("m1").reason, "money");
  assert.equal(save.state.buildings.find(b => b.id === "m1").automated, false);
});

test("offline: só automatizada, 50%, teto 2h, inteiro, persiste, sem duplicar", () => {
  let clock = 1_000_000;
  const { storage, save, production: p } = freshGame(() => clock);
  p.buildBuilding("starter");
  p.automateBuilding(save.state.buildings[0].id);
  save.state.components = 1000;
  save.state.finished = 0;
  save.markDirty(); save.write(true); // lastSavedAt = clock
  assert.equal(save.state.lastSavedAt, clock);

  // 10 min fora: 90/min * 10 * 50% = 450 unidades, consumo igual.
  clock += 10 * 60000;
  const off = p.applyOffline(clock);
  assert.equal(off.units, 450);
  assert.equal(save.state.components, 550);
  assert.equal(save.state.finished, 450);
  assert.equal(save.state.money, 5500, "offline não gera dinheiro");
  // Persistiu antes do toast: storage já tem o ganho e o novo lastSavedAt.
  const stored = JSON.parse(storage.map.get(GAME.saveKey));
  assert.equal(stored.finished, 450);
  assert.equal(stored.lastSavedAt, clock);
  // Sem duplicar: processar de novo no mesmo instante rende zero.
  assert.equal(p.applyOffline(clock).units, 0);
  assert.equal(save.state.finished, 450);

  // Teto de 2h: 10h fora contam como 120 min (limitado por componentes).
  save.state.components = 1000;
  save.markDirty(); save.write(true);
  clock += 10 * 3600000;
  const capped = p.applyOffline(clock);
  assert.equal(capped.capped, true);
  assert.equal(capped.minutes, 120);
  assert.equal(capped.units, 1000, "min(componentes, 90*120*0.5=5400)");

  // Unidades inteiras: 61s => floor(90 * 61/60 * 0.5) = 45.
  save.state.components = 1000;
  save.markDirty(); save.write(true);
  clock += 61000;
  assert.equal(p.applyOffline(clock).units, 45);
  assert.equal(save.state.components, 955, "consumo igual às unidades");
});

test("offline zero: sem automatizada, sem componentes, relógio para trás", () => {
  let clock = 5_000_000;
  const { save, production: p } = freshGame(() => clock);
  p.buildBuilding("starter"); // NÃO automatizada
  save.state.components = 1000;
  save.markDirty(); save.write(true);
  clock += 3600000;
  assert.equal(p.applyOffline(clock).units, 0, "sem estação automatizada = zero");
  assert.equal(save.state.components, 1000);
  // Janela consumida: automatizar depois não rende retroativo.
  p.automateBuilding(save.state.buildings[0].id);
  assert.equal(p.applyOffline(clock).units, 0, "janela antiga não rende depois");
  // Sem componentes = zero mesmo automatizada.
  save.state.components = 0;
  save.markDirty(); save.write(true);
  clock += 3600000;
  assert.equal(p.applyOffline(clock).units, 0);
  // Relógio para trás = zero e lastSavedAt não regride.
  const last = save.state.lastSavedAt;
  save.state.components = 1000;
  assert.equal(p.applyOffline(clock - 7200000).units, 0);
  assert.equal(save.state.lastSavedAt, last);
});

test("pontos físicos: proximidade depósito/expedição e pilha proporcional", () => {
  assert.equal(nearestStockPoint({ x: DEPOT_POINT.x, z: DEPOT_POINT.z })?.id, "depot");
  assert.equal(nearestStockPoint({ x: SHIPPING_POINT.x, z: SHIPPING_POINT.z })?.id, "shipping");
  assert.equal(nearestStockPoint({ x: 0, z: 5.6 }), null, "spawn fora de alcance");
  assert.equal(nearestStockPoint(null), null);
  assert.equal(crateCountFor("depot", 0, 1000), 0);
  assert.equal(crateCountFor("depot", 50, 1000), 1, "estoque >0 mostra ao menos 1 caixa");
  assert.equal(crateCountFor("depot", 500, 1000), 10);
  assert.equal(crateCountFor("depot", 1000, 1000), 20, "teto visual");
  assert.equal(crateCountFor("depot", 5000, 1000), 20, "nunca passa do teto");
  assert.equal(crateCountFor("shipping", 100), 10);
  assert.equal(crateCountFor("shipping", 9999), 20);
});

test("lâmpada faminta: vermelha sem componentes, volta ao repor", async () => {
  const { fakeTHREE } = await import("./scene-estimate.mjs");
  const { Buildings } = await import("../src/world/Buildings.js");
  const { makeMaterials } = await import("../src/rendering/Materials.js");
  const T = fakeTHREE();
  const scene = new T.Group();
  const manager = { scene, add: o => scene.add(o) };
  const buildings = new Buildings(T, manager, makeMaterials(T));
  buildings.sync([{ id: "s1", type: "starter", level: 1, automated: false }]);
  buildings.update(0.1, true);
  assert.equal(buildings.getLampState(0), "red", "faminto = lâmpada vermelha");
  buildings.update(0.6, false);
  assert.notEqual(buildings.getLampState(0), "red", "reposto = lâmpada normal");
});

test("clamp de exibição do pedido", () => {
  assert.equal(clampOrderDisplay(165), 100);
  assert.equal(clampOrderDisplay(-5), 0);
  assert.equal(clampOrderDisplay(65.9), 65);
  assert.equal(clampOrderDisplay(NaN), 0);
  const { save, production: p } = freshGame();
  save.state.finished = 165;
  assert.equal(p.getOrderProgress(), 100);
  assert.equal(p.getSurplus(), 65);
});

// ---------- C3: economia nova ----------
test("economia C3: taxas /2, preços, pedido escalando com teto, produto alternando", () => {
  const byType = Object.fromEntries(BUILDING_CATALOG.map(b => [b.type, b]));
  assert.equal(byType.starter.rate, 90);
  assert.equal(byType.molding.rate, 150);
  assert.equal(byType.pcb.rate, 240);
  assert.equal(byType.calibration.rate, 360);
  assert.equal(COMPONENT_UNIT_COST, 3);
  assert.equal(COMPONENT_LOT_COST, 300, "lote de 100 = R$ 300");
  assert.equal(SURPLUS_PRICE, 7);
  assert.deepEqual([0, 1, 2, 3, 11, 12, 50].map(orderSizeFor),
    [100, 125, 150, 175, 375, 400, 400], "+25/entrega, teto 400");
  assert.equal(productNameForOrder(0), "Kit de biofeedback muscular");
  assert.equal(productNameForOrder(1), "Kit de eletrodos para estimulação");
  assert.equal(productNameForOrder(2), PRODUCT_NAMES[0]);
  const { save, production: p } = freshGame();
  save.state.ordersDelivered = 4; // pedido atual: 200 un
  assert.equal(p.getOrderSize(), 200);
  assert.equal(p.getOrderReward(), 2400, "R$12/un");
  assert.equal(p.getOrderProduct(), PRODUCT_NAMES[0]);
  // Reserva dinâmica: excedente é acima de 200, não de 100.
  save.state.finished = 250;
  assert.equal(p.getSurplus(), 50);
  assert.deepEqual(p.sellSurplus(), { ok: true, sold: 50, earned: 350 });
  assert.equal(save.state.finished, 200, "reservado dinâmico intacto");
  assert.equal(p.deliverOrder(), true);
  assert.equal(save.state.finished, 0);
  assert.equal(p.getOrderSize(), 225);
  assert.equal(p.getOrderProduct(), PRODUCT_NAMES[1], "produto alterna no próximo pedido");
});

// ---------- C3: missões da Fernanda ----------
test("missões: recompensas pequenas, total ≤10% da 2ª estação", () => {
  assert.equal(MISSION_DEFS.length, 8);
  assert.equal(new Set(MISSION_IDS).size, 8, "ids únicos");
  const molding = BUILDING_CATALOG.find(b => b.type === "molding");
  const total = totalMissionRewardValue(COMPONENT_UNIT_COST);
  assert.equal(total, 770, "R$500 + 90 componentes x R$3");
  assert.ok(total <= 900, "abaixo do teto de R$900 do consenso");
  assert.ok(total <= molding.cost * 0.1, "≤10% do custo da molding");
});

test("missões: sequência completa concede uma vez só, reload não duplica", () => {
  let clock = 0;
  const { storage, save, production: p } = freshGame(() => clock);
  const completedLog = [];
  // uiStub não tem onMissionsCompleted; ProductionSystem usa ?. — ok.
  p.buildBuilding("starter");                       // missão 1 (+30 comp)
  assert.deepEqual(save.state.missionsDone, ["build-first-station"]);
  assert.equal(save.state.components, 80);
  p.buyComponents();                                 // missão 2 (+R$100)
  assert.equal(save.state.money, 7300);
  for (let t = 0; t < 80; t++) { clock += 1000; p.update(1); } // 120 un
  assert.ok(save.state.missionsDone.includes("produce-units"));
  assert.equal(p.deliverOrder(), true);              // missão 4 (+R$150)
  assert.ok(save.state.missionsDone.includes("first-delivery"));
  const starter = save.state.buildings[0];
  assert.equal(p.automateBuilding(starter.id).ok, true); // missão 5 (+R$100)
  assert.ok(save.state.missionsDone.includes("automate-station"));
  // Segunda estação: injeta saldo (simula entregas) e constrói molding.
  save.state.money = 20000;
  save.state.ordersDelivered = Math.max(save.state.ordersDelivered, 1);
  assert.equal(p.buildBuilding("molding"), true);    // missão 6 (+30 comp)
  assert.ok(save.state.missionsDone.includes("second-station"));
  // Excedente: pedido atual 125; finished 200 => vende 75 (missão 7 +R$50).
  save.state.finished = 200;
  assert.equal(p.sellSurplus().ok, true);
  assert.ok(save.state.missionsDone.includes("sell-surplus"));
  // Meta de saldo (missão 8 +R$100): força fato e avalia.
  save.state.money = 16000;
  evaluateMissions(save, { surplus: p.getSurplus(), componentCapacity: p.getComponentCapacity() });
  assert.equal(save.state.missionsDone.length, 8);
  assert.equal(save.state.missionIndex, 8);
  assert.equal(save.state.money, 16100, "recompensa da meta uma vez");
  // Reload: nada duplica, avaliar de novo não concede.
  save.flush();
  const save2 = new SaveManager({ storage, now: () => clock });
  save2.load();
  assert.deepEqual(save2.state.missionsDone, save.state.missionsDone);
  assert.equal(save2.state.money, 16100);
  const again = evaluateMissions(save2, { surplus: 0, componentCapacity: 1000 });
  assert.deepEqual(again, []);
  assert.equal(save2.state.money, 16100);
  void completedLog;
});

test("missões: excedente só aparece quando possível e não trava a seguinte", () => {
  const { save, production: p } = freshGame();
  save.state.missionsDone = MISSION_IDS.slice(0, 6);
  save.state.missionIndex = 6;
  save.state.finished = p.getOrderSize(); // sem excedente
  save.state.money = 16000;               // meta de saldo já cumprida
  assert.equal(currentMission(save.state, { surplus: 0 }).id, "balance-goal",
    "excedente impossível é pulado na exibição");
  assert.equal(p.getCurrentMission().id, "balance-goal");
  const done = evaluateMissions(save, { surplus: 0, componentCapacity: 1000 });
  assert.deepEqual(done.map(d => d.id), ["balance-goal"], "seguinte conclui sem travar");
  assert.equal(save.state.missionIndex, 6, "excedente continua pendente");
  assert.equal(currentMission(save.state, { surplus: 0 }).id, "sell-surplus",
    "só resta a que aguarda");
  // Quando o excedente aparece, ela vira atual e conclui ao vender.
  save.state.finished = p.getOrderSize() + 10;
  assert.equal(p.getCurrentMission().id, "sell-surplus");
  const moneyBefore = save.state.money;
  assert.equal(p.sellSurplus().ok, true);
  assert.ok(save.state.missionsDone.includes("sell-surplus"));
  assert.equal(save.state.money, moneyBefore + 70 + 50, "venda R$7/un + recompensa R$50");
  assert.equal(save.state.missionIndex, 8);
});

test("missões: ignorar não bloqueia; fatos fora de ordem são reconhecidos", () => {
  let clock = 0;
  const { save, production: p } = freshGame(() => clock);
  // Entrega antes de qualquer missão (fato fora de ordem).
  save.state.finished = 100;
  assert.equal(p.deliverOrder(), true);
  assert.deepEqual(save.state.missionsDone, [], "sequencial aguarda a missão 1");
  // Joga normalmente sem abrir painel: construir → comprar → produzir.
  p.buildBuilding("starter");
  p.buyComponents();
  for (let t = 0; t < 40; t++) { clock += 1000; p.update(1); } // 60 un
  assert.deepEqual(save.state.missionsDone,
    ["build-first-station", "buy-components", "produce-units", "first-delivery"],
    "entrega antiga reconhecida quando a sequência chegou nela");
});

test("migração v5→v8: fatos marcados sem recompensa; saneamento de ids", () => {
  const v5 = { version: 5, money: 20000, machineBuilt: true, produced: 900,
    ordersDelivered: 3, components: 400, finished: 150, lastSavedAt: 42,
    buildings: [
      { id: "s1", type: "starter", level: 1, automated: true },
      { id: "m1", type: "molding", level: 1, automated: false }
    ], unlockedTier: 2, experience: 10 };
  const s = normalizeSave(v5);
  assert.equal(s.version, 10);
  assert.equal(s.money, 20000, "sem recompensa retroativa em dinheiro");
  assert.equal(s.components, 400, "sem recompensa retroativa em componentes");
  assert.deepEqual(s.missionsDone, [
    "build-first-station", "buy-components", "produce-units",
    "first-delivery", "automate-station", "second-station", "balance-goal"
  ], "tudo pelos fatos, exceto vender excedente (sem fato no save antigo)");
  assert.equal(s.missionIndex, 6);
  // Jogador antigo no começo: só a estação.
  const early = normalizeSave({ version: 5, money: 7500, produced: 30, ordersDelivered: 0,
    components: 20, finished: 30, buildings: [{ id: "s", type: "starter", level: 1 }] });
  assert.deepEqual(early.missionsDone, ["build-first-station"]);
  assert.equal(early.missionIndex, 1);
  // Saneamento v6: ids inválidos/duplicados fora, índice recalculado.
  const dirty = normalizeSave({ version: 6, money: 100, buildings: [], components: 0, finished: 0,
    missionsDone: ["build-first-station", "build-first-station", "hacked", 42],
    missionIndex: 99, componentsBoughtTotal: -5, surplusSoldTotal: "x" });
  assert.deepEqual(dirty.missionsDone, ["build-first-station"]);
  assert.equal(dirty.missionIndex, 1);
  assert.equal(dirty.componentsBoughtTotal, 0);
  assert.equal(dirty.surplusSoldTotal, 0);
});

// ---------- C3: Fernanda ----------
test("Fernanda: proximidade, frase da missão com produto, rig e idle/aceno", async () => {
  assert.equal(isNearFernanda(FERNANDA_POS), true);
  assert.equal(isNearFernanda({ x: 0, z: 5.6 }), false, "spawn longe do escritório");
  const mission = MISSION_DEFS.find(m => m.id === "first-delivery");
  assert.match(fernandaLine(mission, {}, PRODUCT_NAMES[1]), /Kit de eletrodos/);
  assert.ok(fernandaLine(null, { ordersDelivered: 2 }).length > 0);

  const { fakeTHREE } = await import("./scene-estimate.mjs");
  const T = fakeTHREE();
  const materials = new Proxy({}, { get: (_, name) => ({ name }) });
  const manager = { added: [], add(o) { this.added.push(o); } };
  const fernanda = new Fernanda(T, manager, materials);
  fernanda.build();
  assert.equal(manager.added.length, 2, "escritório + personagem na cena");
  // v21: detalhe contado antes do merge por material; rig fundido tem
  // menos meshes (draw calls) sem perder peças.
  assert.ok(fernanda.detailMeshCount >= 35,
    `rig detalhado: ${fernanda.detailMeshCount} peças`);
  assert.equal(fernanda.glassesCount, 2, "óculos com duas lentes");
  let meshes = 0;
  fernanda.root.traverse(o => { if (o.geometry) meshes++; });
  assert.ok(meshes < fernanda.detailMeshCount,
    `merge reduziu meshes do rig: ${meshes} < ${fernanda.detailMeshCount}`);
  // Idle longe: sem aceno; perto: acena e encara o jogador.
  fernanda.update(0.5, { x: 0, z: 5.6 });
  assert.equal(fernanda.near, false);
  const armFar = fernanda.parts.arms[1].rotation.z;
  for (let i = 0; i < 20; i++) fernanda.update(0.1, { x: FERNANDA_POS.x + 1, z: FERNANDA_POS.z + 2.5 });
  assert.equal(fernanda.near, true);
  assert.ok(fernanda.parts.arms[1].rotation.z > armFar + 1, "braço levanta para acenar");
  assert.ok(Math.abs(fernanda.root.rotation.y - Math.atan2(1, 2.5)) < 0.2, "encara o jogador");
});

test("escritório da Fernanda: mesa/paredes colidem, frente aberta", () => {
  const world = new CollisionWorld();
  // Andando para o norte em direção à mesa: para antes dela.
  const pos = { x: FERNANDA_POS.x, z: -2.8 };
  for (let i = 0; i < 120; i++) world.move(pos, 0, -0.05);
  assert.ok(pos.z >= FERNANDA_POS.z + 0.45 + PLAYER_RADIUS - 1e-6,
    `parou na Fernanda sem atravessar: z=${pos.z}`);
  assert.equal(isNearFernanda(pos), true, "interação alcança da frente da mesa");
  // Lateral do escritório bloqueia.
  const side = { x: -11, z: -9.6 };
  for (let i = 0; i < 120; i++) world.move(side, -0.05, 0);
  assert.ok(side.x >= -13.85 + 0.25 + PLAYER_RADIUS - 1e-6, `parou na lateral: x=${side.x}`);
});

// ---------- simulações de economia (C3) ----------
// Política de jogador otimista (sem deslocamento): repõe componentes
// antes de faltar, entrega assim que dá, vende excedente ≥200, compra a
// próxima estação quando desbloqueada e com folga de R$900 para lotes.
// Deslocamento real (depósito/expedição) torna tudo mais lento/faminto.
function simulate(minutes, { maxStations = 99, buyNext = true } = {}) {
  let clock = 0;
  const { save, production: p } = freshGame(() => clock);
  p.buildBuilding("starter");
  const bought = [{ type: "starter", atMin: 0 }];
  const deliveryTimes = [];
  let starvedSeconds = 0;
  const rows = [];
  const order = ["molding", "pcb", "calibration"];
  for (let t = 1; t <= minutes * 60; t++) {
    clock = t * 1000;
    while (save.state.components < 300 && save.state.money >= COMPONENT_LOT_COST &&
           save.state.components + COMPONENT_LOT <= p.getComponentCapacity()) {
      if (!p.buyComponents().ok) break;
    }
    p.update(1);
    if (p.isStarved()) starvedSeconds++;
    if (p.canDeliverOrder() && p.deliverOrder()) deliveryTimes.push(t / 60);
    if (p.getSurplus() >= 200) p.sellSurplus();
    if (buyNext && p.getProducingBuildings().length < maxStations) {
      for (const type of order) {
        if (p.getBuildingCount(type) > 0) continue;
        const spec = BUILDING_CATALOG.find(b => b.type === type);
        if (save.state.ordersDelivered + 1 >= spec.tier &&
            save.state.money >= spec.cost + 900 && p.buildBuilding(type)) {
          bought.push({ type, atMin: Math.round(t / 6) / 10 });
        }
        break;
      }
    }
    assert.ok(save.state.components >= 0 && save.state.finished >= 0 && save.state.money >= 0,
      `estoque/saldo negativo em t=${t}`);
    if (t % 300 === 0) {
      rows.push({
        min: t / 60, money: Math.floor(save.state.money),
        components: save.state.components, finished: save.state.finished,
        orders: save.state.ordersDelivered,
        stations: p.getProducingBuildings().length
      });
    }
  }
  const gaps = deliveryTimes.slice(1).map((v, i) => v - deliveryTimes[i]);
  return { rows, bought, deliveries: deliveryTimes.length,
    firstDeliveryMin: deliveryTimes[0] ?? null,
    avgGapMin: gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null,
    starvedSeconds, state: save.state };
}
const simLine = r =>
  `  ${String(r.min).padStart(3)}min saldo=R$ ${r.money} comp=${r.components} acab=${r.finished} pedidos=${r.orders} estações=${r.stations}`;

test("simulação primeira sessão: tempo até a 1ª entrega", () => {
  const sim = simulate(10, { buyNext: false });
  console.log(`  primeira sessão: 1ª entrega aos ${Math.round(sim.firstDeliveryMin * 60)}s de produção (sem deslocamento)`);
  assert.ok(sim.firstDeliveryMin * 60 <= 90, "primeira entrega no primeiro minuto e meio");
  assert.ok(sim.rows.at(-1).money > 7500, "progresso de saldo em 10min");
});

test("simulações C3: starter isolada 10/30/120min", () => {
  for (const minutes of [10, 30, 120]) {
    const sim = simulate(minutes, { buyNext: false });
    console.log(`  [starter isolada ${minutes}min] entregas=${sim.deliveries} intervalo médio=${sim.avgGapMin?.toFixed(2)}min faminto=${sim.starvedSeconds}s`);
    sim.rows.filter((_, i) => minutes <= 30 || i % 4 === 3).forEach(r => console.log(simLine(r)));
    assert.equal(sim.bought.length, 1);
    assert.equal(sim.starvedSeconds, 0, "política repõe antes de faltar (sem deslocamento)");
  }
});

test("simulações C3: starter + 2ª estação e progressão livre 10/30/120min", () => {
  const two = simulate(30, { maxStations: 2 });
  console.log(`  [starter+2ª 30min] compras=${JSON.stringify(two.bought)} entregas=${two.deliveries}`);
  two.rows.forEach(r => console.log(simLine(r)));
  assert.equal(two.bought.length, 2);
  assert.ok(two.bought[1].atMin <= 15, `molding aos ${two.bought[1].atMin}min`);
  for (const minutes of [10, 30, 120]) {
    const sim = simulate(minutes);
    console.log(`  [progressão livre ${minutes}min] compras=${JSON.stringify(sim.bought)} entregas=${sim.deliveries} faminto=${sim.starvedSeconds}s`);
    sim.rows.filter((_, i) => minutes <= 30 || i % 4 === 3).forEach(r => console.log(simLine(r)));
    if (minutes === 30) {
      assert.ok(sim.bought.length < 4, "não compra a fábrica toda numa sessão de 30min");
      assert.ok(!sim.bought.some(b => b.type === "calibration"), "calibration fora da sessão de 30min");
    }
  }
});

test("simulação C3: automatizadas + offline 2h", () => {
  let clock = 1_000_000;
  const { save, production: p } = freshGame(() => clock);
  p.buildBuilding("starter");
  save.state.money = 50000;
  save.state.ordersDelivered = 1;
  p.buildBuilding("molding");
  p.automateBuilding(save.state.buildings.find(b => b.type === "starter").id);
  p.automateBuilding(save.state.buildings.find(b => b.type === "molding").id);
  assert.equal(p.getAutomatedRate(), 240, "90+150 automatizados");
  save.state.components = 1000; // depósito cheio antes de sair
  save.state.finished = 0;
  save.markDirty(); save.write(true);
  clock += 2 * 3600000; // 2h fora (teto)
  const off = p.applyOffline(clock);
  console.log(`  [offline 2h] taxa automatizada=240/min potencial=${240 * 120 * 0.5} unidades=${off.units} (limitado pelos 1000 componentes)`);
  assert.equal(off.units, 1000, "offline limitado pelo estoque de componentes");
  assert.equal(save.state.components, 0);
  // Volta, entrega o que dá e vende o excedente.
  let delivered = 0;
  while (p.canDeliverOrder()) { clock += 1000; if (!p.deliverOrder()) break; delivered++; }
  const sale = p.sellSurplus();
  console.log(`  [offline 2h] entregas na volta=${delivered} venda excedente=${sale.sold}un saldo=R$ ${Math.floor(save.state.money)} acabados=${save.state.finished}`);
  assert.ok(delivered >= 4);
});

// ---------- C1: colisão ----------
test("diagonal normalizada, analógico preservado", () => {
  const d = normalizeInput({ x: 1, y: 1 });
  assert.ok(Math.abs(Math.hypot(d.x, d.y) - 1) < 1e-9);
  assert.equal(d.len, 1);
  const a = normalizeInput({ x: 0.3, y: 0.4 });
  assert.equal(a.x, 0.3);
  assert.ok(Math.abs(a.len - 0.5) < 1e-9);
});

test("parede do galpão bloqueia e desliza (v31 dentro do galpão)", () => {
  const world = new CollisionWorld();
  // Dentro do galpão, andando para o norte e leste: para na parede
  // norte (z=-13) e desliza para leste sem atravessar/clipar.
  const pos = { x: -12, z: -9 };
  for (let i = 0; i < 160; i++) world.move(pos, 0.05, -0.05);
  assert.ok(pos.z >= -13 + 0.175 + PLAYER_RADIUS - 1e-6, `z parou na parede: ${pos.z}`);
  assert.ok(pos.x > -8, `deslizou para leste: x=${pos.x}`);
  assert.equal(collides(pos.x, pos.z, PLAYER_RADIUS, world.all), false);
});

test("não atravessa estação comprada nem bancada/pallet/carro/cerca", () => {
  const world = new CollisionWorld();
  world.setStations([{ type: "starter" }]);
  const station = stationCollider(0);
  const pos = { x: station.cx, z: station.maxZ + 2 };
  for (let i = 0; i < 120; i++) world.move(pos, 0, -0.05);
  assert.ok(pos.z >= station.maxZ + PLAYER_RADIUS - 1e-6, `estação bloqueia: z=${pos.z}`);

  const bench = { x: 0, z: -8 };
  for (let i = 0; i < 160; i++) world.move(bench, 0, -0.05);
  assert.ok(bench.z > -11.7 + 0.75 + PLAYER_RADIUS - 0.1, `bancada bloqueia: z=${bench.z}`);

  const fence = { x: -24, z: 21 };
  for (let i = 0; i < 160; i++) world.move(fence, 0, 0.05);
  assert.ok(fence.z <= 24 - 0.15 - PLAYER_RADIUS + 1e-6, `cerca bloqueia: z=${fence.z}`);
});

test("deslizar encostado na cerca não teleporta nem atravessa", () => {
  const world = new CollisionWorld();
  const pos = { x: -24, z: 23.4 }; // encostado na cerca (minZ 23.85 - r)
  for (let i = 0; i < 100; i++) world.move(pos, 0.05, 0.02);
  assert.ok(pos.x > -19.5, `deslizou para leste: x=${pos.x}`);
  assert.ok(pos.z <= 23.4 + 1e-6, `não atravessou a cerca: z=${pos.z}`);
});

test("corredores preservados: contornar estações e passar entre tambores", () => {
  const world = new CollisionWorld();
  world.setStations([{ type: "starter" }, { type: "molding" }, { type: "pcb" }, { type: "calibration" }]);
  // Do spawn, andar para oeste contornando a fileira de estações
  const pos = world.findSpawn();
  assert.equal(collides(pos.x, pos.z, PLAYER_RADIUS, world.all), false, "spawn livre");
  for (let i = 0; i < 200; i++) world.move(pos, -0.05, 0);
  assert.ok(pos.x < -6.5, `contornou para oeste: x=${pos.x}`);
  // Entre tambores da expedição (x=10,9 e 13,2): vão de 1,34 > diâmetro
  const drums = { x: 12.05, z: 7 };
  for (let i = 0; i < 100; i++) world.move(drums, 0, 0.05);
  assert.ok(drums.z > 11, `passou entre tambores: z=${drums.z}`);
});

test("spawn seguro mesmo com muitas estações", () => {
  const world = new CollisionWorld();
  world.setStations(Array.from({ length: 12 }, () => ({ type: "starter" })));
  const spawn = world.findSpawn();
  assert.equal(collides(spawn.x, spawn.z, PLAYER_RADIUS, world.all), false,
    `spawn fora de obstáculo: ${JSON.stringify(spawn)}`);
  const empty = new CollisionWorld();
  assert.deepEqual(empty.findSpawn(), { x: 0, z: 14.4 }, "spawn na entrada do galpão");
});

test("resolveOverlap empurra para fora pelo caminho curto", () => {
  const world = new CollisionWorld();
  world.setStations([{ type: "starter" }]);
  const station = stationCollider(0);
  const pos = { x: station.cx, z: station.cz };
  resolveOverlap(pos, PLAYER_RADIUS, world.all);
  assert.equal(collides(pos.x, pos.z, PLAYER_RADIUS, world.all), false);
});

test("limite do mundo mantido e velocidade diagonal = velocidade reta", () => {
  const pos = { x: 28, z: -28 };
  moveCircle(pos, 5, -5, PLAYER_RADIUS, []);
  assert.equal(pos.x, 29);
  assert.equal(pos.z, -29);
  // 1s a 6 u/s em diagonal normalizada percorre 6 unidades
  const d = normalizeInput({ x: 1, y: 1 });
  const p2 = { x: 0, z: 16 };
  for (let i = 0; i < 60; i++) moveCircle(p2, d.x * 6 / 60, d.y * 6 / 60, PLAYER_RADIUS, []);
  assert.ok(Math.abs(Math.hypot(p2.x, p2.z - 16) - 6) < 0.01);
});

test("colliders estáticos cobrem os props principais", () => {
  const labels = new Set(STATIC_COLLIDERS.map(c => c.label));
  assert.ok(!labels.has("linha-fixa"), "linha fixa decorativa removida (v28)");
  for (const label of ["galpao-norte", "galpao-oeste", "galpao-leste", "galpao-sul-0", "bancada", "deposito", "expedicao", "pallet", "tambor", "cone", "arvore", "carro", "poste", "cerca-sul", "cerca-norte", "cerca-oeste", "cerca-leste"]) {
    assert.ok(labels.has(label), `falta collider ${label}`);
  }
});

test("Player usa colisão, spawn seguro e diagonal normalizada", async () => {
  const { Player } = await import("../src/characters/Player.js");
  const { fakeTHREE } = await import("./scene-estimate.mjs");
  const T = fakeTHREE();
  const manager = { added: [], add(o) { this.added.push(o); } };
  const world = new CollisionWorld();
  world.setStations([{ type: "starter" }]);
  const player = new Player(T, manager, world);
  player.build(world.findSpawn());
  assert.deepEqual(
    { x: player.root.position.x, z: player.root.position.z }, { x: 0, z: 14.4 });
  // 2s para o norte dentro do galpão: corredor entre colunas livre.
  for (let i = 0; i < 120; i++) player.update(1 / 60, { x: 0, y: -1 });
  assert.ok(player.root.position.z < 4 && player.root.position.z > 0,
    `z=${player.root.position.z}`);
  assert.equal(collides(player.root.position.x, player.root.position.z, PLAYER_RADIUS, world.all), false);
  // diagonal 1s em área livre percorre ~6 unidades
  player.root.position.set(-20, 0, 18);
  const start = { x: -20, z: 18 };
  for (let i = 0; i < 60; i++) player.update(1 / 60, { x: 1, y: 1 });
  const dist = Math.hypot(player.root.position.x - start.x, player.root.position.z - start.z);
  assert.ok(Math.abs(dist - 6) < 0.05, `distância diagonal ${dist}`);
});

// ---------- VS07/v21: visual + som ----------
test("v31 qualidade: adaptativa até pixelRatio 2, guardrails", async () => {
  const { QUALITY, QUALITY_LEVELS, SCENE_GUARDRAILS } = await import("../src/config/qualityConfig.js");
  assert.equal(QUALITY.shadows, true);
  assert.equal(QUALITY.shadowMapSize, 1024);
  assert.equal(QUALITY.pixelRatioMax, 2, "alta com pixelRatio até 2 (v31)");
  assert.deepEqual(QUALITY_LEVELS.map(l => l.pixelRatio), [2, 1.5, 1.25, 1]);
  assert.deepEqual(SCENE_GUARDRAILS, { maxDrawCalls: 150, maxTriangles: 150000 });
});

test("v21 cena estimada dentro do guardrail (1 e 5 estações)", async () => {
  const { estimateScene } = await import("./scene-estimate.mjs");
  const { SCENE_GUARDRAILS } = await import("../src/config/qualityConfig.js");
  for (const stations of [1, 5]) {
    const { total } = await estimateScene(root, { stations });
    console.log(`  [cena v21 ${stations} estações] meshes=${total.meshes} tri=${total.triangles} shadowCasters=${total.shadowCasters}`);
    assert.ok(total.meshes < SCENE_GUARDRAILS.maxDrawCalls,
      `meshes ${total.meshes} < ${SCENE_GUARDRAILS.maxDrawCalls}`);
    assert.ok(total.triangles < SCENE_GUARDRAILS.maxTriangles,
      `triângulos ${total.triangles} < ${SCENE_GUARDRAILS.maxTriangles}`);
  }
});

test("v21 merge por material reduz meshes preservando triângulos", async () => {
  const { fakeTHREE, countScene } = await import("./scene-estimate.mjs");
  const { mergeByMaterial } = await import("../src/rendering/mergeStatic.js");
  const T = fakeTHREE();
  const group = new T.Group();
  const matA = new T.MeshStandardMaterial({ color: 1 });
  const matB = new T.MeshStandardMaterial({ color: 2 });
  for (let i = 0; i < 10; i++) {
    const mesh = new T.Mesh(new T.BoxGeometry(1, 1, 1), i % 2 ? matA : matB);
    mesh.position.set(i, 0, 0);
    group.add(mesh);
  }
  const before = countScene(group);
  mergeByMaterial(T, group);
  const after = countScene(group);
  assert.equal(before.meshes, 10);
  assert.equal(after.meshes, 2, "10 meshes de 2 materiais viram 2");
  assert.equal(after.triangles, before.triangles, "triângulos preservados");
});

test("v21 som: mudo persiste, contexto só após gesto, sons respeitam mudo", async () => {
  const { SoundManager, MUTE_KEY } = await import("../src/audio/Sound.js");
  const storage = fakeStorage();
  let contexts = 0;
  let oscillators = 0;
  class FakeAudioContext {
    constructor() {
      contexts++;
      this.currentTime = 0;
      this.state = "running";
      this.destination = {};
    }
    createGain() {
      return { gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
    }
    createBiquadFilter() { return { type: "", frequency: { value: 0 }, connect() {} }; }
    createOscillator() {
      oscillators++;
      return {
        type: "", frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {}, start() {}, stop() {}
      };
    }
    resume() {}
  }
  const sound = new SoundManager({ storage, audioContextFactory: FakeAudioContext });
  assert.equal(contexts, 0, "sem AudioContext antes do gesto");
  assert.equal(sound.click(), false, "sem contexto, sem som");
  assert.equal(sound.unlock(), true);
  assert.equal(contexts, 1, "contexto criado no gesto (unlock)");
  assert.equal(sound.click(), true);
  assert.equal(sound.build(), true);
  assert.equal(sound.deliver(), true);
  const played = oscillators;
  assert.ok(played >= 7, `notas sintetizadas: ${played}`);
  sound.setMuted(true);
  assert.equal(storage.map.get(MUTE_KEY), "1", "mudo persistido");
  assert.equal(sound.click(), false, "mudo respeitado no clique");
  assert.equal(sound.deliver(), false, "mudo respeitado na entrega");
  assert.equal(oscillators, played, "nenhuma nota nova com mudo");
  const reopened = new SoundManager({ storage, audioContextFactory: FakeAudioContext });
  assert.equal(reopened.isMuted(), true, "mudo sobrevive a reabrir");
  reopened.setMuted(false);
  assert.equal(new SoundManager({ storage }).isMuted(), false);
});

test("v21 ícones SVG presentes e nenhum emoji nos botões", async () => {
  const { icon, iconLabel, ICON_NAMES } = await import("../src/ui/icons.js");
  for (const name of ["build", "factory", "missions", "settings", "reset",
    "zoomIn", "zoomOut", "soundOn", "soundOff", "money", "box", "truck", "chat"]) {
    assert.ok(ICON_NAMES.includes(name), `ícone ${name} existe`);
    assert.match(icon(name), /^<svg /, `ícone ${name} é SVG inline`);
  }
  assert.match(iconLabel("build", "Construir"), /<svg[\s\S]*Construir/);
  const index = readFileSync(join(root, "index.html"), "utf8");
  assert.ok(index.includes('id="mute-button"'), "botão de mudo visível");
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const match of index.matchAll(/<button[^>]*>([^<]*)<\/button>/g)) {
    assert.ok(!emoji.test(match[1]), `botão sem emoji: "${match[1]}"`);
  }
  const ui = readFileSync(join(root, "src/ui/UIManager.js"), "utf8");
  assert.ok(ui.includes("iconLabel("), "UI usa ícones SVG nos botões");
  assert.ok(!emoji.test(ui), "UIManager sem emoji-ícone");
});

test("v21 andar do Sidney e trote/cauda da Ravena animam", async () => {
  const { fakeTHREE } = await import("./scene-estimate.mjs");
  const T = fakeTHREE();
  const manager = { added: [], add(o) { this.added.push(o); } };
  const { Player } = await import("../src/characters/Player.js");
  const player = new Player(T, manager, null);
  player.build({ x: 0, z: 5.6 });
  let maxSwing = 0;
  for (let i = 0; i < 90; i++) {
    player.update(1 / 60, { x: 0, y: 1 });
    const { arms, legs } = player.rig.userData.parts;
    maxSwing = Math.max(maxSwing, Math.abs(legs[0].rotation.x));
    assert.ok(Math.sign(legs[0].rotation.x) !== Math.sign(legs[1].rotation.x) ||
      Math.abs(legs[0].rotation.x) < 0.05, "pernas em oposição");
    assert.ok(Math.abs(arms[0].rotation.x) > 0.01 || i < 20, "braços balançam");
  }
  assert.ok(maxSwing > 0.4, `balanço de perna real: ${maxSwing.toFixed(2)} rad`);
  const { Ravena } = await import("../src/characters/Ravena.js");
  const ravena = new Ravena(T, manager);
  ravena.build();
  let maxWag = 0;
  for (let i = 0; i < 90; i++) {
    ravena.update(1 / 60, { x: 8, z: 5 });
    maxWag = Math.max(maxWag, Math.abs(ravena.parts.tail.rotation.y));
  }
  assert.ok(maxWag > 0.3, `cauda abana: ${maxWag.toFixed(2)} rad`);
  assert.ok(ravena.root.position.x > -2.2, "Ravena segue o jogador");
});

test("v21 partículas de feedback nascem e expiram", async () => {
  const { fakeTHREE } = await import("./scene-estimate.mjs");
  const { Effects } = await import("../src/rendering/Effects.js");
  const T = fakeTHREE();
  const manager = { added: [], add(o) { this.added.push(o); } };
  const effects = new Effects(T, manager);
  assert.equal(effects.aliveCount(), 0);
  effects.burst({ x: 9.5, y: 2, z: 5.2 }, { count: 42 });
  assert.equal(effects.aliveCount(), 42);
  for (let i = 0; i < 180; i++) effects.update(1 / 60);
  assert.equal(effects.aliveCount(), 0, "partículas expiram sem vazar");
});


// ---------- VS08/v22: manutenção + manutentores ----------
function maintenanceGame() {
  const events = [];
  const storage = fakeStorage();
  const save = new SaveManager({ storage, now: () => 1000 });
  save.load();
  const ui = { refresh() {}, onMaintenanceEvent: e => events.push(e) };
  const production = new ProductionSystem(save, ui, { now: () => 1000 });
  return { storage, save, production, events };
}
function runSeconds(p, seconds) {
  for (let t = 0; t < seconds; t++) p.update(1);
}

test("v22 desgaste só produzindo e grace até a 1ª entrega", () => {
  const { save, production: p } = maintenanceGame();
  p.buildBuilding("starter");
  const b = save.state.buildings[0];
  assert.equal(b.condition, 100);
  assert.equal(b.faultType, null);
  save.state.components = 1000;
  runSeconds(p, 600); // 10 min produzindo, sem entrega ainda
  assert.equal(b.condition, 100, "grace: tutorial não desgasta");
  save.state.ordersDelivered = 1;
  save.state.components = 0; // faminto: parada não desgasta
  runSeconds(p, 600);
  assert.equal(b.condition, 100, "faminta não desgasta");
  save.state.components = 1000;
  runSeconds(p, 90); // 1,5 min produzindo = 1 ponto
  assert.ok(Math.abs(b.condition - 99) < 1e-6, `condição ${b.condition}`);
  runSeconds(p, 90);
  assert.ok(Math.abs(b.condition - 98) < 1e-6);
});

test("v22 aviso aos 40 sem parar, falha aos 20 determinística e para", () => {
  assert.equal(faultTypeFor("starter", 0), "mechanical");
  assert.equal(faultTypeFor("starter", 1), "electrical");
  assert.equal(faultTypeFor("starter", 2), "programming");
  assert.equal(faultTypeFor("molding", 0), "electrical");
  assert.equal(faultTypeFor("pcb", 0), "programming");
  assert.equal(faultTypeFor("calibration", 0), "mechanical");
  assert.equal(partsCostFor(5000), 250);
  assert.equal(partsCostFor(14000), 700);
  assert.equal(partsCostFor(30000), 1500);
  assert.equal(partsCostFor(75000), 3750);

  const { save, production: p, events } = maintenanceGame();
  p.buildBuilding("starter");
  const b = save.state.buildings[0];
  save.state.ordersDelivered = 1;
  save.state.components = 1000;
  b.condition = CONDITION_WARN + 0.5;
  runSeconds(p, 90);
  assert.ok(b.condition <= CONDITION_WARN && b.condition > CONDITION_FAULT);
  assert.equal(events.filter(e => e.kind === "warning").length, 1, "avisou uma vez");
  assert.equal(p.getProductionRate(), 90, "aviso não para a estação");

  b.condition = CONDITION_FAULT + 0.5;
  runSeconds(p, 90);
  assert.equal(b.condition, CONDITION_FAULT, "clampa em 20, não desce mais");
  assert.equal(b.faultType, "mechanical", "1ª falha da Montagem é mecânica");
  assert.equal(b.faultCount, 1);
  assert.equal(p.getProductionRate(), 0, "falhada sai da taxa");
  assert.equal(p.getNominalRate(), 90);
  assert.equal(events.filter(e => e.kind === "fault").length, 1);
  runSeconds(p, 300); // falhada não desgasta nem re-falha
  assert.equal(b.condition, CONDITION_FAULT);
  assert.equal(events.filter(e => e.kind === "fault").length, 1);
  assert.ok(save.state.maintenanceStats.downtimeSeconds >= 300, "tempo parado acumula");

  // Repara e falha de novo: o tipo gira deterministicamente.
  save.state.money = 10000;
  assert.equal(p.manualRepair(b.id).ok, true);
  const repaired = save.state.buildings[0]; // write() normaliza objetos
  assert.equal(repaired.condition, 55, "+35 do reparo manual");
  assert.equal(repaired.faultType, null);
  save.state.components = 1000;
  repaired.condition = CONDITION_FAULT + 0.5;
  runSeconds(p, 90);
  assert.equal(save.state.buildings[0].faultType, "electrical", "2ª falha gira para elétrica");
});

test("v22 reparo manual atômico: sem saldo não cobra, saudável recusa", () => {
  const { save, production: p } = maintenanceGame();
  p.buildBuilding("starter");
  const b = save.state.buildings[0];
  save.state.money = 10000;
  const healthy = p.manualRepair(b.id);
  assert.equal(healthy.ok, false);
  assert.equal(healthy.reason, "healthy", "condição 100 não gasta peças à toa");
  assert.equal(save.state.money, 10000);

  b.condition = 35; // em aviso: preventiva permitida
  save.state.money = 100; // peças custam 250
  const broke = p.manualRepair(b.id);
  assert.equal(broke.ok, false);
  assert.equal(broke.reason, "money");
  assert.equal(save.state.money, 100, "nada cobrado, saldo nunca negativo");
  assert.equal(b.condition, 35, "nada reparado");

  save.state.money = 250;
  const ok = p.manualRepair(b.id);
  assert.equal(ok.ok, true);
  assert.equal(ok.cost, 250);
  assert.equal(save.state.money, 0);
  assert.equal(b.condition, 70, "35 + 35");
  assert.equal(save.state.maintenanceStats.partsSpentTotal, 250);
  assert.equal(save.state.maintenanceStats.repairsTotal, 1);
});

test("v22 especialidade errada não repara; certa restaura +50", () => {
  const { save, production: p } = maintenanceGame();
  p.buildBuilding("starter");
  const b = save.state.buildings[0];
  b.condition = 20; b.faultType = "electrical"; b.faultCount = 1;
  save.state.money = 10000;
  const wrong = p.applyRepair(b.id, { points: 50, source: "maintainer", specialty: "mechanical" });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.reason, "specialty");
  assert.equal(save.state.money, 10000, "especialidade errada não cobra peças");
  assert.equal(b.condition, 20);
  const right = p.applyRepair(b.id, { points: 50, source: "maintainer", specialty: "electrical" });
  assert.equal(right.ok, true);
  assert.equal(b.condition, 70, "20 + 50 do manutentor");
  assert.equal(b.faultType, null);
  assert.equal(save.state.money, 9750);
});

test("v22 contratar limite 2/especialidade, demitir encerra salário", () => {
  const { save, production: p } = maintenanceGame();
  assert.equal(p.hireMaintainer("chef").ok, false);
  assert.equal(p.hireMaintainer("mechanical").ok, true);
  assert.equal(p.hireMaintainer("mechanical").ok, true);
  const third = p.hireMaintainer("mechanical");
  assert.equal(third.ok, false);
  assert.equal(third.reason, "limit");
  assert.equal(p.hireMaintainer("electrical").ok, true);
  assert.equal(p.salaryPerMinuteTotal(), 12 + 12 + 18);
  const id = save.state.maintainers[0].id;
  assert.equal(p.fireMaintainer(id).ok, true);
  assert.equal(p.salaryPerMinuteTotal(), 12 + 18);
  assert.equal(p.fireMaintainer(id).ok, false, "demitir duas vezes não quebra");
  assert.equal(specialtyOf("programming").salaryPerMinute, 24);
});

test("v22 salário por minuto, sem saldo aguarda sem negativar e retoma", () => {
  const { save, production: p, events } = maintenanceGame();
  save.state.money = 1000;
  p.hireMaintainer("mechanical"); // R$ 12/min
  runSeconds(p, 60);
  assert.ok(Math.abs(save.state.money - 988) < 0.01, `saldo ${save.state.money}`);
  assert.ok(Math.abs(save.state.maintenanceStats.salariesPaidTotal - 12) < 0.01);

  save.state.money = 6; // só metade do próximo minuto
  runSeconds(p, 60);
  assert.equal(save.state.money, 0, "saldo vai a zero, nunca negativo");
  assert.equal(save.state.maintainers[0].unpaid, true, "aguardando salário");
  assert.equal(events.filter(e => e.kind === "unpaid").length, 1, "avisou uma vez");
  runSeconds(p, 120);
  assert.equal(save.state.money, 0, "continua sem negativar");
  assert.equal(events.filter(e => e.kind === "unpaid").length, 1, "sem spam de aviso");

  save.state.money = 500; // entrou dinheiro (entrega/venda)
  runSeconds(p, 5);
  assert.equal(save.state.maintainers[0].unpaid, false, "retomou ao pagar o aberto");
  assert.equal(events.filter(e => e.kind === "salary-resumed").length, 1);
});

test("v22 manutentor caminha sem atravessar, repara em 10s, peças cobradas", () => {
  const { save, production: p } = maintenanceGame();
  p.buildBuilding("starter");
  const b = save.state.buildings[0];
  b.condition = 20; b.faultType = "mechanical"; b.faultCount = 1;
  save.state.money = 10000;
  save.state.ordersDelivered = 1;
  p.hireMaintainer("mechanical");
  const collision = new CollisionWorld();
  collision.setStations(save.state.buildings);
  const agents = new MaintainerAgents();
  const seen = new Set();
  let repairedAt = null;
  for (let t = 0; t < 240; t++) { // até 120 s simulados (dt=0,5)
    p.update(0.5);
    agents.update(0.5, p, collision);
    const agent = [...agents.agents.values()][0];
    seen.add(agent.state);
    assert.equal(collides(agent.pos.x, agent.pos.z, AGENT_RADIUS - 0.02, collision.all), false, // encostar na borda ok, penetrar não
      `agente dentro de collider em t=${t * 0.5}s pos=${JSON.stringify(agent.pos)}`);
    if (save.state.buildings[0].faultType === null) { repairedAt = t * 0.5; break; }
  }
  assert.ok(repairedAt !== null, "reparou dentro do tempo simulado");
  assert.ok(seen.has("walking") && seen.has("repairing"), `estados: ${[...seen]}`);
  assert.equal(save.state.buildings[0].condition, 70, "20 + 50");
  assert.equal(save.state.maintenanceStats.partsSpentTotal, 250);
  console.log(`  [agente] reparo concluído aos ${repairedAt}s simulados (caminhada + 10s de serviço)`);
});

test("v22 manutentor sem salário não trabalha; especialidade errada ignora", () => {
  const { save, production: p } = maintenanceGame();
  p.buildBuilding("starter");
  const b = save.state.buildings[0];
  b.condition = 20; b.faultType = "electrical"; b.faultCount = 1;
  save.state.money = 10000;
  p.hireMaintainer("mechanical"); // especialidade errada para esta falha
  const collision = new CollisionWorld();
  collision.setStations(save.state.buildings);
  const agents = new MaintainerAgents();
  for (let t = 0; t < 120; t++) { p.update(0.5); agents.update(0.5, p, collision); }
  assert.equal(b.faultType, "electrical", "mecânico não repara falha elétrica");
  const agent = [...agents.agents.values()][0];
  assert.equal(agent.state, "idle");

  // Sem salário: mesmo o eletricista certo aguarda.
  p.hireMaintainer("electrical");
  save.state.money = 0;
  runSeconds(p, 30); // salário vence e não há saldo
  assert.ok(save.state.maintainers.every(m => m.unpaid));
  const before = [...agents.agents.values()].map(a => ({ ...a.pos }));
  for (let t = 0; t < 60; t++) agents.update(0.5, p, collision);
  assert.equal(b.faultType, "electrical", "sem salário ninguém repara");
  [...agents.agents.values()].forEach((a, i) => {
    if (before[i]) assert.deepEqual(a.pos, before[i], "aguardando no lugar");
  });
});

test("v22 migração v6→v7 segura e idempotente; saneamento v7", () => {
  const v6 = {
    version: 6, money: 9102, machineBuilt: true, produced: 265,
    ordersDelivered: 1, unlockedTier: 2, experience: 13, lastSavedAt: 123,
    buildings: [{ id: "s1", type: "starter", level: 1, automated: true }],
    components: 300, finished: 40, missionsDone: ["build-first"],
    componentsBoughtTotal: 200, surplusSoldTotal: 0
  };
  const s = normalizeSave(v6);
  assert.equal(s.version, 10);
  assert.equal(s.money, 9102, "dinheiro preservado");
  assert.equal(s.buildings[0].condition, 100, "migração entra com condição cheia");
  assert.equal(s.buildings[0].faultType, null);
  assert.deepEqual(s.maintainers, [], "sem funcionários na migração");
  assert.deepEqual(normalizeSave(s), s, "idempotente: normalizar de novo não muda");

  const v7 = normalizeSave({
    version: 7, money: 5000, components: 0, finished: 0, missionsDone: [],
    buildings: [
      { id: "a", type: "pcb", level: 1, condition: 12, faultType: "lixo", faultCount: 2 },
      { id: "b", type: "starter", level: 1, condition: 80, faultType: "mechanical" },
      { id: "c", type: "warehouse", level: 1, condition: 5, faultType: "mechanical" }
    ],
    maintainers: [
      { id: "m1", specialty: "mechanical" }, { id: "m2", specialty: "mechanical" },
      { id: "m3", specialty: "mechanical" }, { id: "m4", specialty: "chef" },
      { id: "m5", specialty: "electrical", unpaid: true }
    ],
    salaryAcc: 3.5,
    maintenanceStats: { partsSpentTotal: 250, salariesPaidTotal: 36, faultsTotal: 1, repairsTotal: 1, downtimeSeconds: 60 }
  });
  assert.equal(v7.buildings[0].condition, 20, "condição de falhada clampa em 20");
  assert.equal(v7.buildings[0].faultType, "electrical", "tipo inválido vira o determinístico (pcb, 3ª falha)");
  assert.equal(v7.buildings[1].faultType, null, "condição >20 limpa faultType");
  assert.equal(v7.buildings[2].condition, 100, "armazém nunca desgasta");
  assert.equal(v7.maintainers.length, 3, "limite 2/especialidade + especialidade inválida fora");
  assert.equal(v7.maintainers[2].unpaid, true);
  assert.equal(v7.salaryAcc, 3.5);
  assert.equal(v7.maintenanceStats.partsSpentTotal, 250);
});

test("v22 offline desgasta proporcional, para na falha, sem duplicar", () => {
  let clock = 1_000_000;
  const storage = fakeStorage();
  const save = new SaveManager({ storage, now: () => clock });
  save.load();
  const p = new ProductionSystem(save, uiStub, { now: () => clock });
  p.buildBuilding("starter");
  p.automateBuilding(save.state.buildings[0].id);
  save.state.ordersDelivered = 1;
  let b = save.state.buildings[0];

  // Condição 30, 1000 componentes, 2h fora: produz 1000 (teto do
  // estoque), desgaste = 1000/(90×1,5) ≈ 7,41 pontos, sem falhar.
  b.condition = 30;
  save.state.components = 1000;
  save.markDirty(); save.write(true);
  clock += 2 * 3600000;
  let off = p.applyOffline(clock);
  b = save.state.buildings[0];
  assert.equal(off.units, 1000);
  assert.equal(off.faults.length, 0);
  assert.ok(Math.abs(b.condition - (30 - 1000 / 135)) < 1e-6, `condição ${b.condition}`);

  // Estoque farto: produção limitada pelo tempo até falhar
  // (30→20 = 10 pontos = 1350 unidades), falha e para.
  b = save.state.buildings[0];
  b.condition = 30; b.faultType = null;
  // Armazém eleva a capacidade para 2000 (senão o estoque limita antes).
  save.state.buildings.push({
    id: "w1", type: "warehouse", level: 1, automated: false,
    condition: 100, faultType: null, faultCount: 0
  });
  save.state.components = 2000;
  save.markDirty(); save.write(true);
  clock += 2 * 3600000;
  off = p.applyOffline(clock);
  assert.equal(off.units, 1350, "não produz além da falha");
  b = save.state.buildings[0];
  assert.equal(b.condition, 20, "nunca abaixo de 20");
  assert.equal(b.faultType, "mechanical");
  assert.equal(off.faults.length, 1);
  assert.ok(save.state.maintenanceStats.downtimeSeconds > 0, "tempo parado offline estimado");
  // Sem duplicar: mesma janela de novo rende zero e não re-desgasta.
  assert.equal(p.applyOffline(clock).units, 0);
  assert.equal(save.state.buildings[0].condition, 20);
  // Janela nova com estação falhada: zero produção offline.
  save.state.components = 1000;
  save.markDirty(); save.write(true);
  clock += 2 * 3600000;
  assert.equal(p.applyOffline(clock).units, 0, "falhada não produz offline");
  assert.equal(save.state.buildings[0].condition, 20);
});

test("v22 sinal de alerta e lâmpada por estado da estação", async () => {
  const { fakeTHREE } = await import("./scene-estimate.mjs");
  const { Buildings } = await import("../src/world/Buildings.js");
  const { makeMaterials } = await import("../src/rendering/Materials.js");
  const T = fakeTHREE();
  const scene = new T.Group();
  const manager = { scene, add: o => scene.add(o) };
  const buildings = new Buildings(T, manager, makeMaterials(T));
  buildings.sync([{ id: "s1", type: "starter", level: 1 }]);
  assert.equal(buildings.isAlertVisible(0), false, "alerta escondido saudável");
  buildings.update(0.1, false, [{ condition: 35, faultType: null }]);
  assert.equal(buildings.getLampState(0), "warn", "aviso = lâmpada âmbar");
  assert.equal(buildings.isAlertVisible(0), false);
  buildings.update(0.1, false, [{ condition: 20, faultType: "mechanical" }]);
  assert.equal(buildings.isAlertVisible(0), true, "falha = sinal de alerta visível");
  assert.ok(["red", "dark"].includes(buildings.getLampState(0)),
    "falha = lâmpada vermelha piscando");
});

test("v22 UI: painel Equipe, barra de condição, segurar para reparar", () => {
  const ui = readFileSync(join(root, "src/ui/UIManager.js"), "utf8");
  assert.ok(ui.includes("renderTeam"), "painel Equipe");
  assert.ok(ui.includes("condition-bar"), "barra de condição no painel Fábrica");
  assert.ok(ui.includes("_startRepairHold") && ui.includes("_cancelRepairHold"),
    "reparo segurar/cancelar");
  assert.ok(ui.includes("onMaintenanceEvent"), "toasts de manutenção");
  const css = readFileSync(join(root, "styles/game.css"), "utf8");
  assert.ok(css.includes(".condition-bar") && css.includes("#ctx-repair"), "CSS VS08");
});

// Simulação VS08: fábrica madura (3 estações já desgastadas) com três
// estratégias — sem manutenção, reparo manual atento (15 s após a
// falha) e equipe completa (1 de cada especialidade, agentes reais
// caminhando). Mede custo (peças+salários), tempo parado e produção.
function simulateMaintenance(minutes, strategy) {
  const { save, production: p } = maintenanceGame();
  save.state.money = 80000;
  save.state.ordersDelivered = 6;
  for (const type of ["starter", "molding", "pcb"]) p.buildBuilding(type);
  save.state.buildings[0].condition = 30;
  save.state.buildings[1].condition = 35;
  save.state.buildings[2].condition = 40;
  save.state.components = 1000;
  const collision = new CollisionWorld();
  collision.setStations(save.state.buildings);
  const agents = new MaintainerAgents();
  if (strategy === "team") {
    p.hireMaintainer("mechanical");
    p.hireMaintainer("electrical");
    p.hireMaintainer("programming");
  }
  const manualQueue = new Map(); // buildingId -> segundo em que Sidney repara
  const producedStart = save.state.produced;
  for (let t = 1; t <= minutes * 60; t++) {
    while (save.state.components < 600 && save.state.money >= COMPONENT_LOT_COST &&
           save.state.components + COMPONENT_LOT <= p.getComponentCapacity()) {
      if (!p.buyComponents().ok) break;
    }
    p.update(1);
    if (strategy === "team") agents.update(1, p, collision);
    if (strategy === "manual") {
      for (const b of p.getFaultedBuildings()) {
        if (!manualQueue.has(b.id)) manualQueue.set(b.id, t + 15);
      }
      for (const [id, at] of [...manualQueue]) {
        if (t >= at) { p.manualRepair(id); manualQueue.delete(id); }
      }
    }
    if (p.canDeliverOrder()) p.deliverOrder();
    if (p.getSurplus() >= 200) p.sellSurplus();
    assert.ok(save.state.money >= 0, `saldo negativo em t=${t} (${strategy})`);
  }
  const stats = save.state.maintenanceStats;
  return {
    strategy, minutes,
    money: Math.floor(save.state.money),
    produced: save.state.produced - producedStart,
    faults: stats.faultsTotal, repairs: stats.repairsTotal,
    parts: Math.round(stats.partsSpentTotal),
    salaries: Math.round(stats.salariesPaidTotal),
    downtimeMin: Math.round(stats.downtimeSeconds / 60 * 10) / 10
  };
}

test("v22 simulações 30min/2h: sem manutenção × manual × equipe", () => {
  for (const minutes of [30, 120]) {
    const rows = ["none", "manual", "team"].map(s => simulateMaintenance(minutes, s));
    for (const r of rows) {
      console.log(`  [VS08 ${minutes}min ${r.strategy}] saldo=R$ ${r.money} produzidas=${r.produced} ` +
        `falhas=${r.faults} reparos=${r.repairs} peças=R$ ${r.parts} salários=R$ ${r.salaries} ` +
        `parado=${r.downtimeMin}min-estação`);
    }
    const [none, manual, team] = rows;
    assert.ok(none.faults >= 2, "sem manutenção as estações falham");
    assert.equal(none.repairs, 0);
    assert.ok(manual.downtimeMin < none.downtimeMin, "manual reduz tempo parado");
    assert.ok(team.downtimeMin < none.downtimeMin, "equipe reduz tempo parado");
    assert.ok(team.produced > none.produced, "equipe produz mais que abandono");
    assert.ok(Math.abs(team.salaries - 54 * minutes) <= 2,
      `salários equipe ≈ 54/min × ${minutes} = ${54 * minutes}, foi ${team.salaries}`);
    assert.ok(manual.parts > 0 && team.parts > 0, "peças cobradas nas duas estratégias");
    if (minutes === 120) {
      assert.ok(team.money > none.money, "em 2h a equipe se paga vs abandono");
    }
  }
});

test("v22 reset limpa equipe, condição e stats", () => {
  const { save, production: p } = maintenanceGame();
  p.buildBuilding("starter");
  p.hireMaintainer("mechanical");
  save.state.buildings[0].condition = 20;
  save.state.buildings[0].faultType = "mechanical";
  save.reset();
  assert.deepEqual(save.state.buildings, []);
  assert.deepEqual(save.state.maintainers, []);
  assert.equal(save.state.maintenanceStats.faultsTotal, 0);
  assert.equal(save.state.version, 10);
});

// ---------- VS09/v23: contratos + automação humana ----------
function automationGame() {
  let clockMs = 1_000_000;
  const events = [];
  const storage = fakeStorage();
  const save = new SaveManager({ storage, now: () => clockMs });
  save.load();
  const ui = {
    refresh() {},
    onMaintenanceEvent: e => events.push(e),
    onContractEvent: e => events.push(e),
    onAutomationEvent: e => events.push(e)
  };
  const production = new ProductionSystem(save, ui, { now: () => clockMs });
  return {
    storage, save, production, events,
    advanceClock: seconds => { clockMs += seconds * 1000; }
  };
}

test("v23 ofertas determinísticas: 3 perfis nas faixas do consenso", () => {
  const a = generateOffers(0);
  const b = generateOffers(0);
  assert.deepEqual(a, b, "mesmo ciclo, mesmas ofertas");
  assert.notDeepEqual(generateOffers(1), a, "ciclo novo, ofertas novas");
  assert.deepEqual(a.map(o => o.profile), ["short", "standard", "large"]);
  for (let cycle = 0; cycle < 50; cycle++) {
    for (const offer of generateOffers(cycle)) {
      const profile = CONTRACT_PROFILES.find(p => p.id === offer.profile);
      assert.ok(offer.qty >= 150 && offer.qty <= 600, `qty ${offer.qty}`);
      assert.ok(offer.qty >= profile.qtyMin && offer.qty <= profile.qtyMax);
      assert.ok(offer.deadlineMinutes >= 5 && offer.deadlineMinutes <= 15);
      assert.ok(offer.deadlineMinutes >= profile.deadlineMin &&
        offer.deadlineMinutes <= profile.deadlineMax);
      assert.ok(offer.pricePerUnit >= 16 && offer.pricePerUnit <= 22);
      assert.equal(offer.reward, offer.qty * offer.pricePerUnit);
      assert.equal(offer.fee, contractFee(offer.reward), "taxa 5%");
      assert.equal(offer.penalty, contractPenalty(offer.reward), "penalidade 15%");
      assert.ok(offer.product.length > 3, "produto nomeado");
    }
  }
  const [short, standard, large] = a;
  assert.ok(short.qty < standard.qty && standard.qty <= large.qty,
    "perfis distintos de volume");
  assert.ok(short.deadlineMinutes < large.deadlineMinutes, "curto = prazo apertado");
});

test("v23 aceitar cobra taxa 5%, um ativo por vez, sem saldo recusa", () => {
  const { save, production: p } = automationGame();
  save.state.money = 10000;
  const offer = p.getContractOffers()[1];
  const result = p.acceptContract(offer.id);
  assert.equal(result.ok, true);
  assert.equal(save.state.money, 10000 - offer.fee);
  assert.equal(p.getActiveContract().id, offer.id);
  assert.equal(p.getContractOffers().length, 0, "quadro vazio com contrato ativo");
  assert.equal(p.acceptContract(offer.id).ok, false, "segundo contrato recusado");
  assert.equal(p.contractSecondsLeft(), offer.deadlineMinutes * 60,
    "prazo conta da aceitação em tempo de jogo");
  // Sem saldo para a taxa: nada muda.
  const g2 = automationGame();
  g2.save.state.money = 10;
  const offer2 = g2.production.getContractOffers()[0];
  assert.equal(g2.production.acceptContract(offer2.id).reason, "money");
  assert.equal(g2.save.state.money, 10);
  assert.equal(g2.production.getActiveContract(), null);
});

test("v23 cancelar perde só a taxa e renova o quadro (ciclo+1)", () => {
  const { save, production: p } = automationGame();
  save.state.money = 10000;
  const offer = p.getContractOffers()[0];
  p.acceptContract(offer.id);
  const moneyAfterFee = save.state.money;
  const result = p.cancelContract();
  assert.equal(result.ok, true);
  assert.equal(save.state.money, moneyAfterFee, "sem penalidade no cancelamento");
  assert.equal(result.feeLost, offer.fee);
  assert.equal(p.getActiveContract(), null);
  assert.equal(save.state.contracts.cycle, 1);
  assert.deepEqual(p.getContractOffers(), generateOffers(1));
  assert.equal(save.state.automationStats.contractsCancelledTotal, 1);
  assert.equal(p.cancelContract().ok, false, "cancelar sem contrato não duplica");
});

test("v23 expirar: penalidade 15% limitada ao saldo, uma vez, prazo em gameTime", () => {
  const { save, production: p, advanceClock } = automationGame();
  save.state.money = 10000;
  const offer = p.getContractOffers()[2]; // grande
  p.acceptContract(offer.id);
  // Offline NÃO avança o prazo (gameTime parado): ausência não pune.
  save.state.buildings.push({
    id: "s1", type: "starter", level: 1, automated: true,
    condition: 100, faultType: null, faultCount: 0
  });
  save.state.components = 500;
  save.markDirty(); save.write(true);
  advanceClock(2 * 3600);
  p.applyOffline(1_000_000 + 2 * 3600000);
  assert.ok(p.getActiveContract(), "contrato sobrevive à ausência (offline)");
  assert.equal(save.state.gameTime, 0, "gameTime não anda offline");
  // Saldo menor que a penalidade: cobra só o que há, nunca negativo.
  save.state.money = 100;
  save.state.gameTime = p.getActiveContract().deadlineGameTime + 1;
  const expired = p.checkContractExpiry();
  assert.equal(expired.penalty, 100, "penalidade limitada ao saldo");
  assert.equal(save.state.money, 0);
  assert.equal(p.getActiveContract(), null);
  assert.equal(save.state.contracts.cycle, 1, "quadro renovado após expirar");
  assert.equal(p.checkContractExpiry(), null, "expirar processado uma vez só");
  assert.equal(save.state.automationStats.contractsExpiredTotal, 1);
  assert.equal(save.state.automationStats.contractPenaltiesTotal, 100);
  // Expirar também acontece no update quando o prazo vence jogando.
  save.state.money = 10000;
  const offer2 = p.getContractOffers()[0];
  p.acceptContract(offer2.id);
  const moneyBefore = save.state.money;
  for (let t = 0; t < offer2.deadlineMinutes * 60 + 2; t++) p.update(1);
  assert.equal(p.getActiveContract(), null, "expirou durante o jogo");
  assert.equal(save.state.money, moneyBefore - offer2.penalty);
});

test("v23 entregar contrato atômico, clique duplo não duplica, reserva do pedido", () => {
  const { save, production: p, advanceClock } = automationGame();
  save.state.money = 10000;
  save.state.ordersDelivered = 0; // pedido normal de 100
  const offer = p.getContractOffers()[0];
  p.acceptContract(offer.id);
  // finished = só a quantidade do contrato: reserva do pedido (100)
  // protege — prioridade padrão é o pedido normal.
  save.state.finished = offer.qty;
  assert.equal(p.canDeliverContract(), false, "não consome a reserva do pedido");
  assert.equal(p.deliverContract().ok, false);
  save.state.finished = offer.qty + 100;
  assert.equal(p.canDeliverContract(), true);
  const moneyBefore = save.state.money;
  const result = p.deliverContract();
  assert.equal(result.ok, true);
  assert.equal(save.state.finished, 100, "consumiu exatamente o contrato");
  assert.equal(save.state.money, moneyBefore + offer.reward);
  assert.equal(p.getActiveContract(), null);
  assert.equal(save.state.contracts.cycle, 1);
  assert.equal(p.deliverContract().ok, false, "segunda entrega não duplica");
  advanceClock(1);
  assert.equal(save.state.automationStats.contractsCompletedTotal, 1);
  assert.equal(save.state.automationStats.contractRevenueTotal, offer.reward);
});

test("v23 reserva com prioridade do contrato + excedente só acima das reservas", () => {
  const { save, production: p } = automationGame();
  save.state.money = 10000;
  const offer = p.getContractOffers()[0];
  p.acceptContract(offer.id);
  p.setAutomationConfig({ contractPriority: true });
  save.state.finished = offer.qty + 50;
  // Prioridade contrato: contrato entrega, pedido espera a reserva.
  assert.equal(p.canDeliverContract(), true);
  assert.equal(p.canDeliverOrder(), false, "pedido não consome reserva do contrato");
  // Excedente = acima de pedido(100)+contrato: aqui é negativo -> 0.
  assert.equal(p.getSurplus(), 0);
  assert.equal(p.sellSurplus().ok, false, "venda não toca nas reservas");
  save.state.finished = 100 + offer.qty + 30;
  assert.equal(p.getSurplus(), 30);
  const sold = p.sellSurplus();
  assert.equal(sold.sold, 30);
  assert.equal(save.state.finished, 100 + offer.qty, "reservas intactas após vender");
  // Sem prioridade: pedido entrega primeiro mesmo com contrato ativo.
  p.setAutomationConfig({ contractPriority: false });
  save.state.finished = 100;
  assert.equal(p.canDeliverOrder(), true);
  assert.equal(p.canDeliverContract(), false);
});

test("v23 operador: orçamento por rodada, capacidade, sem dinheiro, mínimo", () => {
  const { save, production: p } = automationGame();
  save.state.money = 10000;
  save.state.components = 0;
  p.setAutomationConfig({ minComponents: 1000, maxBudgetPerBuy: 900 });
  let result = p.operatorBuyRound();
  assert.equal(result.ok, true);
  assert.equal(result.lots, 3, "orçamento 900 = 3 lotes de R$ 300");
  assert.equal(result.spent, 900, "nunca além do orçamento");
  assert.equal(save.state.components, 300);
  assert.equal(result.budgetExhausted, true);
  // Já no mínimo: não compra.
  p.setAutomationConfig({ minComponents: 300 });
  assert.equal(p.operatorBuyRound().reason, "stock-ok");
  // Orçamento menor que um lote: não gasta nada.
  p.setAutomationConfig({ minComponents: 1000, maxBudgetPerBuy: 200 });
  result = p.operatorBuyRound();
  assert.equal(result.ok, false);
  assert.equal(result.reason, "budget");
  assert.equal(save.state.components, 300);
  // Sem dinheiro.
  p.setAutomationConfig({ maxBudgetPerBuy: 9000 });
  save.state.money = 100;
  assert.equal(p.operatorBuyRound().reason, "money");
  // Capacidade: depósito cheio (1000) com mínimo acima da capacidade.
  save.state.money = 10000;
  save.state.components = 1000;
  p.setAutomationConfig({ minComponents: 2000 });
  assert.equal(p.operatorBuyRound().reason, "capacity");
  assert.equal(save.state.components, 1000);
  assert.equal(save.state.automationStats.autoBuyLotsTotal, 3);
  assert.equal(save.state.automationStats.autoBuySpentTotal, 900);
});

test("v23 operador agente caminha ao depósito, compra e aguarda no orçamento", () => {
  const { save, production: p, events } = automationGame();
  save.state.money = 10000;
  save.state.components = 0;
  p.setAutomationConfig({ minComponents: 1000, maxBudgetPerBuy: 600 });
  p.hireStaff("logistics");
  const collision = new CollisionWorld();
  const agents = new StaffAgents();
  for (let t = 0; t < 30; t++) { p.update(1); agents.update(1, p, collision); }
  assert.equal(save.state.components, 200, "comprou 2 lotes (orçamento 600)");
  const agent = [...agents.agents.values()][0];
  assert.ok(Math.hypot(agent.pos.x - (-10.8), agent.pos.z - 4.2) < 3.4,
    "operador visível junto ao depósito");
  const buys = events.filter(e => e.kind === "operator-buy");
  assert.equal(buys.length, 1, "uma rodada de compra");
  const warns = events.filter(e => e.kind === "operator-blocked");
  assert.ok(warns.length >= 1 && warns.length <= 2,
    `aviso com throttle (foi ${warns.length})`);
  // Mudar a config destrava: nova rodada compra até o mínimo.
  p.setAutomationConfig({ maxBudgetPerBuy: 10000 });
  for (let t = 0; t < 10; t++) { p.update(1); agents.update(1, p, collision); }
  assert.ok(save.state.components >= 1000, "retomou após aumentar o orçamento");
});

test("v23 expedidor: prioridade, reserva, uma ação por intervalo, sem duplicar", () => {
  const { save, production: p, advanceClock } = automationGame();
  save.state.money = 10000;
  save.state.ordersDelivered = 0; // pedido 100
  const offer = p.getContractOffers()[0];
  p.acceptContract(offer.id);
  save.state.finished = 100 + 125 + offer.qty + 40; // pedido atual + próximo + contrato + excedente
  // Prioridade padrão: pedido primeiro.
  let action = p.shipperAct();
  assert.equal(action.kind, "order");
  assert.equal(save.state.ordersDelivered, 1);
  advanceClock(1);
  action = p.shipperAct();
  assert.equal(action.kind, "contract", "depois o contrato");
  assert.equal(p.getActiveContract(), null);
  advanceClock(1);
  action = p.shipperAct();
  assert.equal(action.kind, "order", "pedido seguinte antes do excedente miúdo");
  // Excedente em lote (>=200 acima das reservas) o expedidor vende.
  save.state.finished = p.getTotalReserve() + 250;
  advanceClock(1);
  action = p.shipperAct();
  assert.equal(action.kind, "surplus", "vende excedente em lote");
  assert.equal(action.sold, 250);
  save.state.finished = 0;
  assert.equal(p.shipperAct(), null, "nada a fazer não inventa ação");
  // Prioridade do contrato: contrato primeiro.
  const offer2 = p.getContractOffers()[0];
  p.acceptContract(offer2.id);
  p.setAutomationConfig({ contractPriority: true });
  save.state.finished = 125 + offer2.qty; // pedido atual agora é 125
  advanceClock(1);
  action = p.shipperAct();
  assert.equal(action.kind, "contract");
  // Agente: intervalo de 4s entre ações (não instantâneo em loop).
  p.hireStaff("shipper");
  save.state.finished = 500;
  const collision = new CollisionWorld();
  const agents = new StaffAgents();
  const deliveredBefore = save.state.ordersDelivered;
  for (let t = 0; t < 20; t++) {
    advanceClock(1); p.update(1); agents.update(1, p, collision);
  }
  const delivered = save.state.ordersDelivered - deliveredBefore;
  assert.ok(delivered >= 1 && delivered <= 5,
    `entregas com intervalo em 20s: ${delivered}`);
  const agent = [...agents.agents.values()][0];
  assert.ok(Math.hypot(agent.pos.x - 10.8, agent.pos.z - 5.2) < 3.4,
    "expedidor visível junto à expedição");
});

test("v23 contratar/demitir staff, salário R$15+15, sem saldo aguarda sem negativar", () => {
  const { save, production: p } = automationGame();
  assert.equal(staffRoleOf("logistics").salaryPerMinute, 15);
  assert.equal(staffRoleOf("shipper").salaryPerMinute, 15);
  assert.equal(p.hireStaff("logistics").ok, true);
  assert.equal(p.hireStaff("logistics").ok, false, "máx. 1 por função");
  assert.equal(p.hireStaff("shipper").ok, true);
  assert.equal(p.hireStaff("chef").ok, false);
  assert.equal(p.salaryPerMinuteTotal(), 30);
  save.state.money = 1000;
  for (let t = 0; t < 60; t++) p.update(1);
  assert.ok(Math.abs(save.state.money - 970) < 0.01,
    `salário 30/min por 1min: saldo ${save.state.money}`);
  // Sem saldo: aguarda sem negativar, retoma quando entra dinheiro.
  save.state.money = 5;
  for (let t = 0; t < 60; t++) p.update(1);
  assert.equal(save.state.money, 0, "nunca negativo");
  assert.ok(save.state.staff.every(m => m.unpaid), "equipe aguardando salário");
  const agents = new StaffAgents();
  const collision = new CollisionWorld();
  save.state.components = 0;
  agents.update(1, p, collision);
  assert.ok([...agents.agents.values()].every(a => a.state === "unpaid"),
    "sem salário não trabalha");
  save.state.money = 500;
  p.update(1);
  assert.ok(save.state.staff.every(m => !m.unpaid), "retomou ao entrar dinheiro");
  // Demitir encerra o salário.
  assert.equal(p.fireStaff("logistics-1").ok, true);
  assert.equal(p.salaryPerMinuteTotal(), 15);
  assert.equal(p.fireStaff("logistics-1").ok, false);
});

test("v23 config de automação persistida e saneada", () => {
  const { save, production: p } = automationGame();
  p.setAutomationConfig({ minComponents: 450, maxBudgetPerBuy: 1500, contractPriority: true });
  save.markDirty(); save.write(true);
  const reloaded = normalizeSave(JSON.parse(JSON.stringify(save.state)));
  assert.deepEqual(reloaded.automationConfig,
    { minComponents: 450, maxBudgetPerBuy: 1500, contractPriority: true });
  assert.deepEqual(sanitizeAutomationConfig(
    { minComponents: -5, maxBudgetPerBuy: NaN, contractPriority: "sim" }),
    { minComponents: 0, maxBudgetPerBuy: 900, contractPriority: false });
  assert.equal(sanitizeAutomationConfig({ minComponents: 999999 }).minComponents, 10000);
});

test("v23 migração v7→v9 segura/idempotente; saneamento v8/v9", () => {
  const v7 = {
    version: 7, money: 9102, machineBuilt: true, produced: 265,
    ordersDelivered: 1, unlockedTier: 2, experience: 13, lastSavedAt: 123,
    buildings: [{ id: "s1", type: "starter", level: 1, automated: true,
      condition: 55, faultType: null, faultCount: 0 }],
    components: 300, finished: 40, missionsDone: ["build-first"],
    componentsBoughtTotal: 200, surplusSoldTotal: 0,
    maintainers: [{ id: "m1", specialty: "mechanical", unpaid: false }],
    salaryAcc: 0,
    maintenanceStats: { partsSpentTotal: 0, salariesPaidTotal: 0,
      faultsTotal: 0, repairsTotal: 0, downtimeSeconds: 0 }
  };
  const s = normalizeSave(v7);
  assert.equal(s.version, 10);
  assert.equal(s.money, 9102, "dinheiro preservado");
  assert.equal(s.buildings[0].condition, 55, "manutenção preservada");
  assert.equal(s.maintainers.length, 1);
  assert.equal(s.gameTime, 0);
  assert.equal(s.contracts.active, null);
  assert.deepEqual(s.contracts.offers, generateOffers(0), "quadro determinístico");
  assert.deepEqual(s.staff, []);
  assert.deepEqual(s.automationConfig,
    { minComponents: 200, maxBudgetPerBuy: 900, contractPriority: false });
  assert.deepEqual(normalizeSave(s), s, "idempotente");
  // Saneamento v8: staff duplicado/inválido fora, contrato adulterado
  // tem reward/fee/penalty recalculados, config clampada.
  const dirty = normalizeSave({
    ...s, version: 8, gameTime: 5000,
    staff: [
      { id: "a", role: "logistics" }, { id: "b", role: "logistics" },
      { id: "c", role: "chef" }, { id: "d", role: "shipper", unpaid: true }
    ],
    automationConfig: { minComponents: -1, maxBudgetPerBuy: 1e12, contractPriority: true },
    contracts: {
      cycle: 3, offers: [],
      active: { id: "x", profile: "large", product: "lixo", qty: 9999,
        deadlineMinutes: 99, pricePerUnit: 99, reward: 999999, fee: 1,
        penalty: 1, cycle: 3, index: 2,
        acceptedAtGameTime: 4000, deadlineGameTime: 999999 }
    }
  });
  assert.equal(dirty.staff.length, 2, "1 por função, papel inválido fora");
  assert.equal(dirty.automationConfig.minComponents, 0);
  assert.equal(dirty.automationConfig.maxBudgetPerBuy, 1000000);
  const active = dirty.contracts.active;
  assert.equal(active.qty, 600, "qty clampada");
  assert.equal(active.pricePerUnit, 22, "preço clampado");
  assert.equal(active.reward, 600 * 22, "reward recalculado");
  assert.equal(active.fee, contractFee(active.reward));
  assert.equal(active.penalty, contractPenalty(active.reward));
  assert.ok(active.deadlineGameTime <= 4000 + 15 * 60, "prazo clampado ao contratado");
  assert.deepEqual(normalizeSave(dirty), dirty, "saneado é idempotente");
});

test("v23 UI: quadro de contratos, equipe logística, config, botão na expedição", () => {
  const ui = readFileSync(join(root, "src/ui/UIManager.js"), "utf8");
  assert.ok(ui.includes("renderContracts"), "painel Contratos");
  assert.ok(ui.includes("onContractEvent") && ui.includes("onAutomationEvent"),
    "toasts de contrato/automação");
  assert.ok(ui.includes("Estoque mínimo de componentes") &&
    ui.includes("Orçamento máximo por rodada"), "config do operador");
  assert.ok(ui.includes("Contrato primeiro"), "toggle de prioridade");
  const index = readFileSync(join(root, "index.html"), "utf8");
  assert.ok(index.includes('data-panel="contracts"'), "Contratos no menu");
  assert.ok(index.includes('id="ctx-contract"'), "entregar contrato na expedição");
  const css = readFileSync(join(root, "styles/game.css"), "utf8");
  assert.ok(css.includes(".contract-card") && css.includes(".config-row"),
    "CSS VS09");
});

test("v26 rigs de equipe: 5 meshes por funcionário (corpo+2 braços+2 pernas)", async () => {
  const { fakeTHREE, countScene } = await import("./scene-estimate.mjs");
  const { makeMaterials } = await import("../src/rendering/Materials.js");
  const { StaffVisuals } = await import("../src/characters/Staff.js");
  const { MaintainerVisuals } = await import("../src/characters/Maintainers.js");
  const T = fakeTHREE();
  const materials = makeMaterials(T);
  const scene = new T.Group();
  const manager = { scene, add: o => scene.add(o) };
  new StaffVisuals(T, manager, materials).sync([
    { id: "logistics-1", role: "logistics" },
    { id: "shipper-1", role: "shipper" }
  ]);
  new MaintainerVisuals(T, manager, materials).sync(
    ["mechanical", "mechanical", "electrical", "electrical",
     "programming", "programming"].map((specialty, i) =>
      ({ id: `m${i}`, specialty })));
  const count = countScene(scene);
  assert.equal(count.meshes, 8 * 5, `8 funcionários × 5 meshes = ${count.meshes}`);
});

test("v23 reset limpa contratos, staff, config e gameTime", () => {
  const { save, production: p } = automationGame();
  p.acceptContract(p.getContractOffers()[0].id);
  p.hireStaff("logistics");
  p.setAutomationConfig({ minComponents: 777, contractPriority: true });
  save.state.gameTime = 1234;
  save.reset();
  assert.equal(save.state.version, 10);
  assert.equal(save.state.contracts.active, null);
  assert.deepEqual(save.state.contracts.offers, generateOffers(0));
  assert.deepEqual(save.state.staff, []);
  assert.equal(save.state.automationConfig.minComponents, 200);
  assert.equal(save.state.gameTime, 0);
});

// Simulações VS09: fábrica madura (starter+molding+pcb automatizadas +
// armazém, 480 un/min nominal, pedido de 250) em 6 estágios de
// automação + cenário de contrato expirado. Política do jogador
// declarada por estágio; relógio falso avança com o tempo de jogo
// (guarda de clique duplo não interfere). Sem deslocamento do jogador
// (reparo manual entra 15 s após a falha, como na simulação VS08).
function simulateAutomation(minutes, stage) {
  const { save, production: p, advanceClock } = automationGame();
  save.state.money = 200000;
  save.state.ordersDelivered = 6;
  for (const type of ["starter", "molding", "pcb", "warehouse"]) {
    p.buildBuilding(type);
  }
  for (const b of save.state.buildings) {
    if (b.type !== "warehouse") p.automateBuilding(b.id);
  }
  save.state.buildings[0].condition = 70;
  save.state.buildings[1].condition = 75;
  save.state.buildings[2].condition = 80;
  save.state.money = 60000;
  save.state.components = 1000;
  save.state.finished = 0;
  p.setAutomationConfig({ minComponents: 600, maxBudgetPerBuy: 3000,
    contractPriority: stage === "contracts" || stage === "contracts-expired" });
  const collision = new CollisionWorld();
  collision.setStations(save.state.buildings);
  const maintainerAgents = new MaintainerAgents();
  const staffAgents = new StaffAgents();
  const hasOperator = ["operator", "full", "contracts", "contracts-expired"].includes(stage);
  const hasShipper = ["shipper", "full", "contracts", "contracts-expired"].includes(stage);
  const hasMaintainers = ["full", "contracts", "contracts-expired"].includes(stage);
  if (hasOperator) p.hireStaff("logistics");
  if (hasShipper) p.hireStaff("shipper");
  if (hasMaintainers) {
    p.hireMaintainer("mechanical");
    p.hireMaintainer("electrical");
    p.hireMaintainer("programming");
  }
  if (stage === "contracts-expired") {
    // Sabotagem declarada: sem componentes e orçamento zerado, o
    // contrato grande expira; depois o jogador restaura a config.
    save.state.components = 0;
    p.setAutomationConfig({ minComponents: 600, maxBudgetPerBuy: 0,
      contractPriority: true });
    const large = p.getContractOffers().find(o => o.profile === "large");
    p.acceptContract(large.id);
  }
  const moneyStart = save.state.money;
  const inventoryStart = save.state.components * 3;
  const producedStart = save.state.produced;
  const ordersStart = save.state.ordersDelivered;
  const manualQueue = new Map();
  let starvedSeconds = 0;
  const playerAct = () => {
    if (!hasOperator) {
      while (save.state.components < 600 &&
             save.state.money >= COMPONENT_LOT_COST &&
             save.state.components + COMPONENT_LOT <= p.getComponentCapacity()) {
        if (!p.buyComponents().ok) break;
      }
    }
    if (!hasShipper) {
      if (p.canDeliverOrder()) p.deliverOrder();
      if (p.getSurplus() >= 200) p.sellSurplus();
    }
    if (!hasMaintainers) {
      for (const b of p.getFaultedBuildings()) {
        if (!manualQueue.has(b.id)) manualQueue.set(b.id, 15);
      }
    }
  };
  for (let t = 1; t <= minutes * 60; t++) {
    advanceClock(1);
    p.update(1);
    if (hasMaintainers) maintainerAgents.update(1, p, collision);
    if (hasOperator || hasShipper) staffAgents.update(1, p, collision);
    if (p.isStarved()) starvedSeconds += 1;
    // Reparo manual atento: 15 s após a falha (sem deslocamento).
    for (const [id, left] of [...manualQueue]) {
      if (left <= 1) { p.manualRepair(id); manualQueue.delete(id); }
      else manualQueue.set(id, left - 1);
    }
    if (stage === "manual" || stage === "operator" || stage === "shipper") {
      playerAct();
    } else if (stage === "automated") {
      // Estações automatizadas sem funcionários: jogador só confere a
      // cada 5 min (comprar/entregar/vender/reparar em lote).
      if (t % 300 === 0) playerAct();
    } else if (stage === "contracts" && t % 60 === 0 && !p.getActiveContract()) {
      // Jogador ocioso só aceita contrato viável (melhor preço cuja
      // quantidade cabe na taxa nominal dentro do prazo, folga 10%).
      const rate = p.getNominalRate();
      const feasible = p.getContractOffers()
        .filter(o => o.qty <= rate * o.deadlineMinutes * 0.9)
        .sort((a, b) => b.pricePerUnit - a.pricePerUnit);
      if (feasible.length) p.acceptContract(feasible[0].id);
    } else if (stage === "contracts-expired" &&
               save.state.automationStats.contractsExpiredTotal > 0 &&
               p.getAutomationConfig().maxBudgetPerBuy === 0) {
      p.setAutomationConfig({ minComponents: 600, maxBudgetPerBuy: 3000,
        contractPriority: true });
    }
    assert.ok(save.state.money >= 0, `saldo negativo t=${t} (${stage})`);
    assert.ok(save.state.components >= 0 && save.state.finished >= 0,
      `estoque negativo t=${t} (${stage})`);
  }
  const auto = save.state.automationStats;
  const maint = save.state.maintenanceStats;
  const inventoryEnd = save.state.components * 3 + save.state.finished * 7;
  return {
    stage, minutes,
    money: Math.floor(save.state.money),
    profitPerHour: Math.round(
      (save.state.money + inventoryEnd - moneyStart - inventoryStart) /
      (minutes / 60)),
    salaries: Math.round(maint.salariesPaidTotal),
    autoBuyLots: auto.autoBuyLotsTotal,
    autoBuySpent: Math.round(auto.autoBuySpentTotal),
    components: save.state.components,
    finished: save.state.finished,
    produced: save.state.produced - producedStart,
    orders: save.state.ordersDelivered - ordersStart,
    contractsOk: auto.contractsCompletedTotal,
    contractsExpired: auto.contractsExpiredTotal,
    contractRevenue: Math.round(auto.contractRevenueTotal),
    contractFees: Math.round(auto.contractFeesTotal),
    contractPenalties: Math.round(auto.contractPenaltiesTotal),
    downtimeMin: Math.round(maint.downtimeSeconds / 60 * 10) / 10,
    starvedMin: Math.round(starvedSeconds / 60 * 10) / 10
  };
}

test("v23 simulações 30min/2h: manual × automatizadas × operador × expedidor × equipe × contratos", () => {
  const stages = ["manual", "automated", "operator", "shipper", "full", "contracts"];
  for (const minutes of [30, 120]) {
    const rows = stages.map(stage => simulateAutomation(minutes, stage));
    for (const r of rows) {
      console.log(`  [VS09 ${minutes}min ${r.stage}] saldo=R$ ${r.money} lucro/h=R$ ${r.profitPerHour} ` +
        `salários=R$ ${r.salaries} comprasAuto=${r.autoBuyLots}lotes/R$ ${r.autoBuySpent} ` +
        `comp=${r.components} acab=${r.finished} produzidas=${r.produced} pedidos=${r.orders} ` +
        `contratos ok=${r.contractsOk} exp=${r.contractsExpired} receitaContrato=R$ ${r.contractRevenue} ` +
        `taxas=R$ ${r.contractFees} parado=${r.downtimeMin}min-estação faminto=${r.starvedMin}min`);
    }
    const byStage = Object.fromEntries(rows.map(r => [r.stage, r]));
    assert.ok(byStage.automated.produced < byStage.manual.produced,
      "automatizadas sem funcionários (jogador a cada 5min) produzem menos");
    assert.ok(byStage.operator.autoBuyLots > 0, "operador comprou sozinho");
    assert.equal(byStage.manual.autoBuyLots, 0);
    assert.ok(byStage.full.produced >= byStage.automated.produced * 1.5,
      "equipe completa sustenta a produção sem o jogador");
    assert.ok(byStage.contracts.contractsOk >= 1, "contratos concluídos pela equipe");
    assert.ok(byStage.contracts.contractRevenue > 0);
    assert.equal(byStage.contracts.contractsExpired, 0,
      "contrato viável não expira com equipe completa");
    assert.ok(byStage.full.salaries > byStage.manual.salaries,
      "equipe custa salários (conveniência, não inflação)");
    if (minutes === 120) {
      assert.ok(Math.abs(byStage.full.salaries - 84 * 120) <= 5,
        `salários equipe completa ≈ 84/min × 120, foi ${byStage.full.salaries}`);
    }
  }
  const expired = simulateAutomation(30, "contracts-expired");
  console.log(`  [VS09 30min contracts-expired] saldo=R$ ${expired.money} lucro/h=R$ ${expired.profitPerHour} ` +
    `salários=R$ ${expired.salaries} comprasAuto=${expired.autoBuyLots}lotes/R$ ${expired.autoBuySpent} ` +
    `comp=${expired.components} acab=${expired.finished} produzidas=${expired.produced} pedidos=${expired.orders} ` +
    `contratos ok=${expired.contractsOk} exp=${expired.contractsExpired} penalidades=R$ ${expired.contractPenalties} ` +
    `parado=${expired.downtimeMin}min-estação faminto=${expired.starvedMin}min`);
  assert.equal(expired.contractsExpired, 1, "contrato sem suprimento expira");
  assert.ok(expired.contractPenalties > 0, "penalidade cobrada");
  assert.ok(expired.produced > 0, "fábrica se recupera após restaurar o orçamento");
});


// ---------- VS10/v24: P&D + expansão ----------
function researchGame() {
  let clockMs = 2_000_000;
  const events = [];
  const storage = fakeStorage();
  const save = new SaveManager({ storage, now: () => clockMs });
  save.load();
  const ui = { refresh() {}, onResearchEvent: e => events.push(e) };
  const production = new ProductionSystem(save, ui, { now: () => clockMs });
  return {
    storage, save, production, events,
    advanceClock: seconds => { clockMs += seconds * 1000; }
  };
}

test("v24 P&D custos/níveis e helpers puros (aditivo, lote, qualidade, baias)", () => {
  assert.deepEqual(RESEARCH_COSTS, [25000, 75000, 200000]);
  assert.deepEqual(EXPANSION_COSTS, [150000, 400000]);
  assert.equal(RESEARCH_COSTS.reduce((a, b) => a + b, 0) * 3, 900000,
    "total das 3 trilhas = R$ 900k");
  // Eficiência aditiva sobre a base: nível 3 = ×1,30 (não 1,1³=1,331).
  assert.equal(efficiencyMultiplier({ efficiency: 0 }), 1);
  assert.ok(Math.abs(efficiencyMultiplier({ efficiency: 3 }) - 1.3) < 1e-9);
  assert.deepEqual([0, 1, 2, 3].map(l => componentLotFor({ logistics: l })),
    [100, 200, 300, 500]);
  assert.deepEqual([0, 1, 2, 3].map(l => qualityBonusPerUnit({ quality: l })),
    [0, 2, 4, 6], "teto +R$6");
  assert.deepEqual([0, 1, 2].map(baysForExpansion), [8, 12, 16]);
  assert.deepEqual([0, 8, 9, 12, 13, 16, 99].map(expansionNeededFor),
    [0, 0, 1, 1, 2, 2, 2]);
  assert.deepEqual(sanitizeResearch({ efficiency: 9, logistics: -1, quality: 2.7 }),
    { efficiency: 3, logistics: 0, quality: 2 });
  assert.equal(sanitizeExpansion(99), 2);
  assert.equal(sanitizeExpansion("x"), 0);
});

test("v24 comprar P&D atômico: sem saldo/teto/trilha não muda nada; persiste", () => {
  const { storage, save, production: p, events } = researchGame();
  save.state.money = 24999;
  assert.deepEqual(p.buyResearch("efficiency"),
    { ok: false, reason: "money", cost: 25000, level: 0 });
  assert.equal(save.state.money, 24999, "sem saldo: nada cobrado");
  assert.equal(save.state.research.efficiency, 0);
  assert.equal(p.buyResearch("warp").ok, false, "trilha inválida");
  save.state.money = 1000000;
  assert.deepEqual(p.buyResearch("efficiency"),
    { ok: true, track: "efficiency", level: 1, cost: 25000 });
  assert.equal(save.state.money, 975000);
  assert.equal(JSON.parse(storage.map.get(GAME.saveKey)).research.efficiency, 1,
    "persistido na mesma transação");
  p.buyResearch("efficiency");
  p.buyResearch("efficiency");
  assert.equal(save.state.research.efficiency, 3);
  const moneyBefore = save.state.money;
  assert.equal(p.buyResearch("efficiency").reason, "max", "teto nível 3");
  assert.equal(save.state.money, moneyBefore, "teto não cobra");
  assert.ok(save.state.money >= 0);
  assert.equal(save.state.researchStats.spentTotal, 300000);
  assert.equal(save.state.researchStats.purchasesTotal, 3);
  assert.equal(events.filter(e => e.kind === "research").length, 3);
});

test("v24 eficiência: taxa/consumo proporcionais online e offline", () => {
  const { save, production: p, advanceClock } = researchGame();
  save.state.money = 1000000;
  save.state.ordersDelivered = 12;
  p.buildBuilding("starter"); // base 90/min
  p.buildBuilding("molding"); // base 150/min
  assert.equal(p.getBaseProductionRate(), 240);
  assert.equal(p.getProductionRate(), 240);
  p.buyResearch("efficiency");
  assert.equal(p.getProductionRate(), 264, "+10% sobre a base");
  p.buyResearch("efficiency");
  p.buyResearch("efficiency");
  assert.equal(p.getProductionRate(), 312, "nível 3 = base ×1,30 aditivo");
  assert.equal(p.getNominalRate(), 312);
  // Consumo acompanha: 60 s a 312/min consome/produz 312.
  save.state.components = 1000;
  save.state.finished = 0;
  const producedBefore = save.state.produced;
  for (let t = 0; t < 60; t++) p.update(1);
  assert.equal(save.state.produced - producedBefore, 312);
  assert.equal(save.state.components, 1000 - 312);
  // Offline: automatizadas a 50% com eficiência (240 base ×1,3×0,5).
  for (const b of save.state.buildings) p.automateBuilding(b.id);
  assert.equal(p.getAutomatedRate(), 312);
  save.state.components = 1000;
  save.state.finished = 0;
  save.markDirty(); save.write(true);
  advanceClock(3600); // 1 h fora
  const off = p.applyOffline(2_000_000 + 3600 * 1000 + 60 * 1000);
  assert.equal(off.units, 9360 > 1000 ? 1000 : off.units, "limitado por componentes");
  assert.equal(off.units, 1000, "consumiu todos os componentes offline");
  // Sem limite de componentes, a taxa offline é a efetiva ×50%.
  save.state.components = 1000; // teto da capacidade sem armazém/logística
  save.state.buildings.forEach(b => { b.condition = 100; b.faultType = null; });
  save.markDirty(); save.write(true);
  const t0 = save.state.lastSavedAt;
  const off2 = p.applyOffline(t0 + 5 * 60000); // 5 min
  // Piso por estação: starter floor(90×1,3×5×0,5)=292 +
  // molding floor(150×1,3×5×0,5)=487 → 779.
  assert.equal(off2.units, 779, "offline = base × eficiência × 50%");
});

test("v24 logística: capacidade +1000/nível, lote maior, operador respeita", () => {
  const { save, production: p } = researchGame();
  save.state.money = 1000000;
  save.state.ordersDelivered = 12;
  assert.equal(p.getComponentCapacity(), 1000);
  assert.equal(p.getComponentLot(), 100);
  p.buyResearch("logistics");
  assert.equal(p.getComponentCapacity(), 2000, "+1000 capacidade");
  assert.equal(p.getComponentLot(), 200);
  assert.equal(p.getComponentLotCost(), 600, "R$3/un sempre, sem grátis");
  // Compra manual usa o lote novo e respeita capacidade/dinheiro.
  save.state.components = 1900;
  assert.equal(p.buyComponents().reason, "capacity", "lote de 200 não cabe");
  save.state.components = 1800;
  const buy = p.buyComponents();
  assert.deepEqual([buy.ok, buy.bought, buy.cost, buy.components],
    [true, 200, 600, 2000]);
  p.buyResearch("logistics");
  p.buyResearch("logistics");
  assert.equal(p.getComponentCapacity(), 4000);
  assert.equal(p.getComponentLot(), 500);
  // Operador: lote de 500, orçamento e capacidade novos.
  save.state.components = 0;
  save.state.money = 100000;
  p.setAutomationConfig({ minComponents: 1200, maxBudgetPerBuy: 3000 });
  const round = p.operatorBuyRound();
  assert.equal(round.ok, true);
  assert.equal(round.lot, 500);
  assert.equal(round.lots, 2, "orçamento 3000 = 2 lotes de 500 (R$1500)");
  assert.equal(round.spent, 3000, "nunca passa do orçamento");
  assert.equal(save.state.components, 1000);
  // Orçamento menor que um lote novo: aguarda sem gastar.
  p.setAutomationConfig({ minComponents: 2000, maxBudgetPerBuy: 1000 });
  const blocked = p.operatorBuyRound();
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "budget");
  assert.equal(save.state.components, 1000, "nada comprado além do orçamento");
});

test("v24 qualidade: bônus só no pedido normal (contrato/excedente sem bônus)", () => {
  const { save, production: p, advanceClock } = researchGame();
  save.state.money = 1000000;
  save.state.ordersDelivered = 12; // pedido 400
  assert.equal(p.getOrderRewardPerUnit(), 12);
  assert.equal(p.getOrderReward(), 4800);
  p.buyResearch("quality");
  p.buyResearch("quality");
  p.buyResearch("quality");
  assert.equal(p.getQualityBonusPerUnit(), 6, "teto +R$6");
  assert.equal(p.getOrderRewardPerUnit(), 18);
  assert.equal(p.getOrderReward(), 7200);
  // Entrega do pedido paga com bônus.
  save.state.finished = 400;
  const moneyBefore = save.state.money;
  advanceClock(1);
  assert.equal(p.deliverOrder(), true);
  assert.equal(save.state.money - moneyBefore, 7200);
  // Excedente continua R$7/un, sem bônus.
  save.state.finished = p.getOrderSize() + 100;
  const surplus = p.sellSurplus();
  assert.deepEqual([surplus.sold, surplus.earned], [100, 700],
    "excedente sem bônus de qualidade");
  // Contrato paga exatamente qty×preço da oferta, sem bônus.
  const offer = p.getContractOffers()[0];
  p.setAutomationConfig({ contractPriority: true });
  assert.equal(p.acceptContract(offer.id).ok, true);
  save.state.finished = offer.qty;
  const beforeContract = save.state.money;
  advanceClock(1);
  const delivered = p.deliverContract();
  assert.equal(delivered.ok, true);
  assert.equal(delivered.reward, offer.qty * offer.pricePerUnit,
    "contrato sem bônus de qualidade (anti duplicação)");
  assert.equal(save.state.money - beforeContract, delivered.reward);
});

test("v24 expansão: limite 8 explícito, compra atômica, 12/16 baias", () => {
  const { storage, save, production: p, events } = researchGame();
  save.state.money = 10000000;
  save.state.ordersDelivered = 12;
  assert.equal(p.getStationLimit(), 8);
  for (let i = 0; i < 8; i++) {
    assert.equal(p.buildBuilding("starter"), true, `estação ${i + 1} cabe`);
  }
  assert.equal(p.getFreeBays(), 0);
  assert.equal(p.buildBlockReason("starter"), "bays");
  const moneyBefore = save.state.money;
  assert.equal(p.buildBuilding("starter"), false, "9ª bloqueia sem expansão");
  assert.equal(save.state.money, moneyBefore, "bloqueio não cobra");
  assert.equal(save.state.buildings.length, 8);
  // Sem saldo para expandir: nada muda.
  save.state.money = 149999;
  assert.deepEqual(p.buyExpansion(),
    { ok: false, reason: "money", cost: 150000, level: 0 });
  assert.equal(save.state.expansion, 0);
  assert.equal(save.state.money, 149999);
  // Expansão 1: +4 baias, persistida, construir volta a funcionar.
  save.state.money = 10000000;
  assert.deepEqual(p.buyExpansion(),
    { ok: true, level: 1, cost: 150000, bays: 12 });
  assert.equal(JSON.parse(storage.map.get(GAME.saveKey)).expansion, 1);
  for (let i = 0; i < 4; i++) assert.equal(p.buildBuilding("molding"), true);
  assert.equal(p.buildBuilding("starter"), false, "13ª bloqueia na expansão 1");
  // Expansão 2: total 16, depois teto.
  assert.deepEqual(p.buyExpansion(),
    { ok: true, level: 2, cost: 400000, bays: 16 });
  for (let i = 0; i < 4; i++) assert.equal(p.buildBuilding("pcb"), true);
  assert.equal(save.state.buildings.length, 16);
  assert.equal(p.buildBlockReason("starter"), "bays");
  assert.equal(p.buyExpansion().reason, "max");
  assert.equal(save.state.researchStats.expansionSpentTotal, 550000);
  assert.equal(events.filter(e => e.kind === "expansion").length, 2);
  assert.ok(save.state.money >= 0);
});

test("v24 geometria das baias: fileiras sul, colliders, corredores e spawn", () => {
  assert.equal(STATION_GRID.cols * STATION_GRID.maxRows, 16);
  assert.deepEqual([0, 4, 8, 12].map(i => bayPosition(i).z),
    [0.9, 4.8, 8.7, 12.6], "fileiras base + expansão dentro do galpão");
  const world = new CollisionWorld();
  world.setStations(Array.from({ length: 16 }, () => ({ type: "starter" })));
  // Nenhum collider de estação sobrepõe depósito/expedição/escritório.
  const protectedLabels = ["deposito", "expedicao", "escritorio-fundo", "mesa-fernanda"];
  for (const station of world.stationColliderList) {
    for (const box of world.staticColliders) {
      if (!protectedLabels.includes(box.label)) continue;
      const overlap = station.minX < box.maxX && station.maxX > box.minX &&
        station.minZ < box.maxZ && station.maxZ > box.minZ;
      assert.equal(overlap, false, `${station.label} × ${box.label}`);
    }
  }
  // Spawn seguro com 16 estações e circulação pelas bordas até o sul.
  const spawn = world.findSpawn();
  assert.equal(collides(spawn.x, spawn.z, PLAYER_RADIUS, world.all), false);
  // Corredores laterais: entre a grade (x −6,25…6,4) e o depósito
  // (maxX −7,65) / expedição (minX 7,65) — vãos de 1,4/1,25 > 0,9.
  const pos = { x: -8.0, z: 0 };
  for (let i = 0; i < 400; i++) world.move(pos, 0, 0.05);
  assert.ok(pos.z > 14, `corredor oeste até o sul livre: z=${pos.z}`);
  const east = { x: 8.0, z: 0 };
  for (let i = 0; i < 400; i++) world.move(east, 0, 0.05);
  assert.ok(east.z > 14, `corredor leste até o sul livre: z=${east.z}`);
  // Sul da última fileira é alcançável (manutenção/reparo por trás).
  const south = { x: 0, z: 17 };
  for (let i = 0; i < 200; i++) world.move(south, 0, -0.05);
  assert.ok(south.z < 14.5, `chega atrás da última fileira: z=${south.z}`);
  assert.equal(collides(south.x, south.z, PLAYER_RADIUS, world.all), false);
});

test("v24 migração v8→v9 segura/idempotente; saneamento; reset limpa", () => {
  const v8 = {
    version: 8, money: 50000, machineBuilt: true, produced: 5000,
    ordersDelivered: 12, unlockedTier: 4, components: 800, finished: 100,
    buildings: Array.from({ length: 10 }, (_, i) => ({
      id: `s${i}`, type: "starter", level: 1, automated: true,
      condition: 90, faultType: null, faultCount: 0
    })),
    missionsDone: [], maintainers: [], staff: []
  };
  const s = normalizeSave(v8);
  assert.equal(s.version, 10);
  assert.deepEqual(s.research, { efficiency: 0, logistics: 0, quality: 0 });
  assert.equal(s.expansion, 1,
    "10 estações antigas inferem expansão 1 (ninguém perde estação)");
  assert.equal(s.buildings.length, 10);
  assert.equal(s.money, 50000);
  assert.deepEqual(normalizeSave(s), s, "idempotente");
  // Saneamento v9 adulterado.
  const bad = normalizeSave({
    ...s, version: 9,
    research: { efficiency: 99, logistics: -3, quality: "x" },
    expansion: 99,
    researchStats: { spentTotal: -5, purchasesTotal: 2, expansionSpentTotal: "y" },
    components: 999999
  });
  assert.deepEqual(bad.research, { efficiency: 3, logistics: 0, quality: 0 });
  assert.equal(bad.expansion, 2);
  assert.equal(bad.researchStats.spentTotal, 0);
  assert.ok(bad.components <= componentCapacity(bad.buildings, bad.research));
  // Capacidade com logística no saneamento: estoque acima da base fica.
  const stocked = normalizeSave({
    version: 9, money: 0, buildings: [], components: 3500,
    research: { efficiency: 0, logistics: 3, quality: 0 }, expansion: 0
  });
  assert.equal(stocked.components, 3500, "capacidade 4000 com logística 3");
  // Reset limpa P&D/expansão/stats.
  const { save, production: p } = researchGame();
  save.state.money = 1000000;
  p.buyResearch("quality");
  p.buyExpansion();
  save.reset();
  assert.equal(save.state.version, 10);
  assert.deepEqual(save.state.research, { efficiency: 0, logistics: 0, quality: 0 });
  assert.equal(save.state.expansion, 0);
  assert.equal(save.state.researchStats.spentTotal, 0);
});

test("v24 UI: sub-abas P&D/Expansão na Fábrica, baias no Construir, ícones", () => {
  const ui = readFileSync(join(root, "src/ui/UIManager.js"), "utf8");
  assert.ok(ui.includes("renderResearch") && ui.includes("renderExpansion"),
    "painéis P&D e Expansão");
  assert.ok(ui.includes("sub-tabs") && ui.includes('"P&D"'),
    "sub-abas sem espremer o menu de 6 botões");
  assert.ok(ui.includes("Sem baias livres"), "mensagem clara de limite");
  assert.ok(ui.includes("contrato não recebe esse bônus"),
    "regra de qualidade explícita na UI de contratos");
  const css = readFileSync(join(root, "styles/game.css"), "utf8");
  assert.ok(css.includes(".sub-tabs") && css.includes(".research-card"),
    "CSS VS10");
  const index = readFileSync(join(root, "index.html"), "utf8");
  assert.equal((index.match(/data-panel=/g) || []).length, 6,
    "menu inferior continua com 6 botões");
});

test("v24 cena estimada com expansão e equipe completa dentro do guardrail", async () => {
  const { estimateScene } = await import("./scene-estimate.mjs");
  const { SCENE_GUARDRAILS } = await import("../src/config/qualityConfig.js");
  for (const stations of [8, 12, 16]) {
    const { total } = await estimateScene(root, { stations });
    console.log(`  [cena v24 ${stations} estações + equipe completa] meshes=${total.meshes} tri=${total.triangles} shadowCasters=${total.shadowCasters}`);
    assert.ok(total.meshes < SCENE_GUARDRAILS.maxDrawCalls,
      `meshes ${total.meshes} < ${SCENE_GUARDRAILS.maxDrawCalls} com ${stations} estações`);
    assert.ok(total.triangles < SCENE_GUARDRAILS.maxTriangles,
      `triângulos ${total.triangles} < ${SCENE_GUARDRAILS.maxTriangles}`);
  }
});

// Simulações VS10: fábrica madura da v23 (starter+molding+pcb+armazém,
// 480 un/min base, pedido no teto de 400) com jogador manual atento
// (compra/entrega/vende/repara 15 s após falha, sem deslocamento).
// P&D/expansão são concedidos no cenário (custo NÃO deduzido do saldo
// inicial) para medir o lucro incremental e o payback de cada trilha.
function simulateResearch(minutes, {
  research = { efficiency: 0, logistics: 0, quality: 0 },
  expansion = 0, extraCalibration = 0, minStock = 600
} = {}) {
  const { save, production: p, advanceClock } = researchGame();
  save.state.money = 10000000;
  save.state.ordersDelivered = 12;
  save.state.research = { ...research };
  save.state.expansion = expansion;
  for (const type of ["starter", "molding", "pcb", "warehouse"]) {
    p.buildBuilding(type);
  }
  for (let i = 0; i < extraCalibration; i++) p.buildBuilding("calibration");
  save.state.money = 60000;
  save.state.components = Math.min(1000, p.getComponentCapacity());
  save.state.finished = 0;
  const moneyStart = save.state.money;
  const inventoryStart = save.state.components * 3;
  const producedStart = save.state.produced;
  const ordersStart = save.state.ordersDelivered;
  const manualQueue = new Map();
  let buys = 0, starvedSeconds = 0;
  for (let t = 1; t <= minutes * 60; t++) {
    advanceClock(1);
    p.update(1);
    if (p.isStarved()) starvedSeconds += 1;
    while (save.state.components < minStock) {
      if (!p.buyComponents().ok) break;
      buys += 1;
    }
    if (p.canDeliverOrder()) p.deliverOrder();
    if (p.getSurplus() >= 200) p.sellSurplus();
    for (const b of p.getFaultedBuildings()) {
      if (!manualQueue.has(b.id)) manualQueue.set(b.id, 15);
    }
    for (const [id, left] of [...manualQueue]) {
      if (left <= 1) { p.manualRepair(id); manualQueue.delete(id); }
      else manualQueue.set(id, left - 1);
    }
    assert.ok(save.state.money >= 0, `saldo negativo t=${t}`);
    assert.ok(save.state.components >= 0 && save.state.finished >= 0);
  }
  const inventoryEnd = save.state.components * 3 + save.state.finished * 7;
  return {
    money: Math.floor(save.state.money),
    profitPerHour: Math.round(
      (save.state.money + inventoryEnd - moneyStart - inventoryStart) /
      (minutes / 60)),
    produced: save.state.produced - producedStart,
    orders: save.state.ordersDelivered - ordersStart,
    buys, starvedMin: Math.round(starvedSeconds / 60 * 10) / 10,
    components: save.state.components, finished: save.state.finished,
    rate: p.getProductionRate(), stations: save.state.buildings.length
  };
}

test("v24 simulações 30min/2h: payback do P&D e da expansão, qualidade sem máquina de dinheiro", () => {
  const scenarios = {
    base: {},
    eff1: { research: { efficiency: 1, logistics: 0, quality: 0 } },
    eff3: { research: { efficiency: 3, logistics: 0, quality: 0 } },
    qual1: { research: { efficiency: 0, logistics: 0, quality: 1 } },
    qual3: { research: { efficiency: 0, logistics: 0, quality: 3 } },
    log3: { research: { efficiency: 0, logistics: 3, quality: 0 } },
    allMax: { research: { efficiency: 3, logistics: 3, quality: 3 } }
  };
  for (const minutes of [30, 120]) {
    const rows = {};
    for (const [name, opts] of Object.entries(scenarios)) {
      rows[name] = simulateResearch(minutes, opts);
      console.log(`  [VS10 ${minutes}min ${name}] saldo=R$ ${rows[name].money} lucro/h=R$ ${rows[name].profitPerHour} ` +
        `taxa=${rows[name].rate}/min produzidas=${rows[name].produced} pedidos=${rows[name].orders} ` +
        `compras=${rows[name].buys} faminto=${rows[name].starvedMin}min comp=${rows[name].components} acab=${rows[name].finished}`);
    }
    const paybackMin = (name, cost) =>
      cost / ((rows[name].profitPerHour - rows.base.profitPerHour) / 60);
    const paybacks = {
      eff1: paybackMin("eff1", 25000),
      eff3: paybackMin("eff3", 300000),
      qual1: paybackMin("qual1", 25000),
      qual3: paybackMin("qual3", 300000),
      allMax: paybackMin("allMax", 900000)
    };
    console.log(`  [VS10 ${minutes}min payback] ` +
      Object.entries(paybacks).map(([k, v]) => `${k}=${Math.round(v)}min`).join(" ") +
      ` log3=sem retorno direto (compras ${rows.base.buys}→${rows.log3.buys})`);
    // Regra do consenso: nenhum payback < 15 min na fábrica madura
    // (senão os custos teriam sido ajustados).
    for (const [name, value] of Object.entries(paybacks)) {
      assert.ok(value >= 15, `payback ${name} ${value.toFixed(1)}min >= 15min`);
    }
    assert.equal(rows.log3.profitPerHour, rows.base.profitPerHour,
      "logística não gera lucro direto (conveniência/capacidade)");
    assert.ok(rows.log3.buys < rows.base.buys / 3,
      "logística corta o número de compras (lote 500)");
    // Qualidade não é máquina de dinheiro: mesmas unidades produzidas,
    // lucro/h sobe no máximo na proporção do bônus sobre o preço
    // (12→18 = +50% de receita do pedido; margem sobe menos que isso
    // em termos absolutos limitados pela produção).
    assert.equal(rows.qual3.produced, rows.base.produced,
      "qualidade não produz unidade extra");
    assert.ok(rows.qual3.profitPerHour < rows.base.profitPerHour * 1.75,
      `qualidade3 lucro/h ${rows.qual3.profitPerHour} < 1,75× base ${rows.base.profitPerHour}`);
    assert.ok(rows.allMax.produced > rows.base.produced,
      "eficiência produz mais (teto continua sendo componentes)");
    assert.equal(rows.base.starvedMin, 0);
  }

  // Expansão: baias cheias de calibration extra (logística 3 para o
  // suprimento acompanhar), com/sem expansão.
  const log3 = { efficiency: 0, logistics: 3, quality: 0 };
  for (const minutes of [30, 120]) {
    const s8 = simulateResearch(minutes,
      { research: log3, expansion: 0, extraCalibration: 4, minStock: 3000 });
    const s12 = simulateResearch(minutes,
      { research: log3, expansion: 1, extraCalibration: 8, minStock: 3000 });
    const s16 = simulateResearch(minutes,
      { research: log3, expansion: 2, extraCalibration: 12, minStock: 3000 });
    for (const [label, r] of [["8baias", s8], ["12baias", s12], ["16baias", s16]]) {
      console.log(`  [VS10 ${minutes}min ${label}] saldo=R$ ${r.money} lucro/h=R$ ${r.profitPerHour} ` +
        `estações=${r.stations} taxa=${r.rate}/min produzidas=${r.produced} pedidos=${r.orders} faminto=${r.starvedMin}min`);
    }
    assert.equal(s8.stations, 8);
    assert.equal(s12.stations, 12);
    assert.equal(s16.stations, 16);
    const payback1 = 450000 / ((s12.profitPerHour - s8.profitPerHour) / 60);
    const payback2 = 700000 / ((s16.profitPerHour - s12.profitPerHour) / 60);
    console.log(`  [VS10 ${minutes}min payback expansão] exp1+4cal=${Math.round(payback1)}min exp2+4cal=${Math.round(payback2)}min`);
    assert.ok(payback1 >= 15 && payback2 >= 15,
      "payback da expansão (com estações) acima de 15 min");
    assert.ok(s16.profitPerHour > s12.profitPerHour &&
      s12.profitPerHour > s8.profitPerHour,
      "expansão escala lucro com estações novas (teto: componentes)");
  }
});


test("v24 manutentor alcança estação interna da grade cheia (A*) e Sidney circula entre fileiras", () => {
  const { save, production: p, advanceClock } = researchGame();
  save.state.money = 100000000;
  save.state.ordersDelivered = 12;
  save.state.expansion = 2;
  for (let i = 0; i < 16; i++) p.buildBuilding("starter");
  save.state.components = 5000;
  const target = save.state.buildings[10]; // interna (col 2, fileira 2)
  target.condition = 20;
  target.faultType = "mechanical";
  p.hireMaintainer("mechanical");
  const collision = new CollisionWorld();
  collision.setStations(save.state.buildings);
  const agents = new MaintainerAgents();
  let repairedAt = null;
  for (let t = 1; t <= 300; t++) {
    advanceClock(1);
    p.update(1);
    agents.update(1, p, collision);
    if (save.state.buildings[10].condition > 20) { repairedAt = t; break; }
  }
  assert.ok(repairedAt, "manutentor reparou a estação interna");
  assert.ok(repairedAt <= 180, `reparo em ${repairedAt}s (rota + 10s de serviço)`);
  // Sidney (r 0,45) anda pelo corredor entre fileiras até uma interna.
  const pos = { x: -8.0, z: 6.75 }; // corredor entre fileiras 1 e 2 (v31)
  for (let i = 0; i < 300; i++) collision.move(pos, 0.05, 0);
  assert.ok(pos.x > 1, `circulou entre fileiras: x=${pos.x}`);
  assert.equal(collides(pos.x, pos.z, PLAYER_RADIUS, collision.all), false);
});


// ---------- VS11/v25: marketing + reputação + primeira sessão ----------
function marketingGame() {
  let clockMs = 3_000_000;
  const events = [];
  const storage = fakeStorage();
  const save = new SaveManager({ storage, now: () => clockMs });
  save.load();
  const ui = {
    refresh() {},
    onContractEvent: e => events.push(e),
    onReputationEvent: e => events.push(e)
  };
  const production = new ProductionSystem(save, ui, { now: () => clockMs });
  return {
    storage, save, production, events,
    advanceClock: seconds => { clockMs += seconds * 1000; }
  };
}

test("v25 reputação/campanhas: níveis, bônus, teto combinado e break-even", () => {
  assert.equal(REPUTATION_MAX, 1000);
  assert.deepEqual(REPUTATION_LEVELS.map(l => l.name),
    ["Iniciante", "Conhecida", "Respeitada", "Referência", "Premium"]);
  assert.deepEqual(REPUTATION_LEVELS.map(l => l.contractBonus),
    [0, 0.05, 0.10, 0.15, 0.20], "bônus de reputação teto +20%");
  assert.equal(reputationLevel(0).id, "iniciante");
  assert.equal(reputationLevel(99).id, "iniciante");
  assert.equal(reputationLevel(100).id, "conhecida");
  assert.equal(reputationLevel(300).id, "respeitada");
  assert.equal(reputationLevel(550).id, "referencia");
  assert.equal(reputationLevel(800).id, "premium");
  assert.equal(reputationLevel(5000).points, 1000, "clamp no teto");
  assert.equal(reputationLevel(-50).points, 0, "clamp no piso");
  assert.equal(reputationLevel(800).next, null);
  assert.equal(reputationContractBonus(300), 0.10);
  // Teto combinado +50% sempre, mesmo com valores adulterados.
  assert.equal(CONTRACT_BONUS_CAP, 0.5);
  assert.equal(combinedContractBonus(800, 0.30), 0.5);
  assert.equal(combinedContractBonus(800, 0.99), 0.5);
  assert.equal(combinedContractBonus(0, 0.10), 0.10);
  assert.deepEqual(CAMPAIGNS.map(c => [c.id, c.cost, c.bonus, c.durationMinutes, c.minReputation]), [
    ["local", 5000, 0.10, 20, 0],
    ["regional", 15000, 0.20, 30, 100],
    ["national", 40000, 0.30, 45, 300]
  ]);
  // Break-even: receita-base de contratos a aceitar durante a campanha.
  assert.equal(campaignBreakEvenBaseRevenue("local", 0), 50000);
  assert.equal(campaignBreakEvenBaseRevenue("regional", 100), 75000);
  assert.equal(campaignBreakEvenBaseRevenue("national", 800),
    Math.ceil(40000 / 0.30), "incremental nacional sobre Premium");
  assert.equal(campaignBreakEvenBaseRevenue("inexistente", 0), Infinity);
  // priceContract: base + bônus clampado, taxa/penalidade sobre o total.
  const priced = priceContract(400, 20, {
    reputationBonusRatio: 0.99, campaignBonusRatio: 0.99
  });
  assert.equal(priced.baseReward, 8000);
  assert.equal(priced.bonusRatio, 0.5, "teto combinado no preço");
  assert.equal(priced.reward, 12000);
  assert.equal(priced.fee, 600);
  assert.equal(priced.penalty, 1800);
  assert.equal(priceContract(400, 20).reward, 8000, "sem bônus = base exata");
});

test("v25 reputação sobe/cai pelos fatos, clamp e evento de nível", () => {
  const { save, production: p, events, advanceClock } = marketingGame();
  save.state.money = 100000;
  save.state.finished = 1000;
  // Pedido normal: +2.
  advanceClock(1);
  assert.equal(p.deliverOrder(), true);
  assert.equal(save.state.reputation, REPUTATION_POINTS.orderDelivered);
  // Contrato concluído: +12 (padrão) ou conforme perfil.
  const offer = p.getContractOffers().find(o => o.profile === "standard");
  assert.equal(p.acceptContract(offer.id).ok, true);
  advanceClock(1);
  assert.equal(p.deliverContract().ok, true);
  assert.equal(save.state.reputation, 2 + 12);
  // Cancelar: -5. Expirar: -15.
  const offer2 = p.getContractOffers()[0];
  p.acceptContract(offer2.id);
  p.cancelContract();
  assert.equal(save.state.reputation, 14 - 5);
  const offer3 = p.getContractOffers()[0];
  p.acceptContract(offer3.id);
  save.state.gameTime = save.state.contracts.active.deadlineGameTime + 1;
  assert.ok(p.checkContractExpiry(), "expirou");
  assert.equal(save.state.reputation, 9 - 15 < 0 ? 0 : 9 - 15,
    "clamp no piso zero");
  assert.equal(save.state.reputationStats.pointsLostTotal, 5 + 9,
    "perda registrada é a aplicada (clamp)");
  // Subida de nível emite evento uma vez.
  save.state.reputation = 98;
  save.state.finished = 1000;
  advanceClock(1);
  p.deliverOrder();
  assert.equal(save.state.reputation, 100);
  assert.ok(events.some(e => e.kind === "level-up" && e.level.id === "conhecida"),
    "evento de nível Conhecida");
  // Teto: não passa de 1000.
  save.state.reputation = 999;
  save.state.finished = 1000;
  advanceClock(1);
  p.deliverOrder();
  assert.equal(save.state.reputation, 1000);
});

test("v25 campanha: compra atômica, 1 ativa, reputação mínima, fim em gameTime uma vez", () => {
  const { save, production: p, events } = marketingGame();
  save.state.money = 4000;
  assert.deepEqual(p.buyCampaign("local").reason, "money");
  assert.equal(save.state.money, 4000, "sem saldo nada muda");
  assert.equal(save.state.campaign, null);
  save.state.money = 100000;
  assert.equal(p.buyCampaign("regional").reason, "reputation",
    "regional exige 100 pontos");
  assert.equal(p.buyCampaign("inexistente").reason, "campaign");
  const bought = p.buyCampaign("local");
  assert.equal(bought.ok, true);
  assert.equal(save.state.money, 95000, "custo antecipado");
  assert.equal(p.isCampaignActive(), true);
  assert.equal(p.campaignSecondsLeft(), 20 * 60);
  assert.equal(p.buyCampaign("local").reason, "active", "1 ativa por vez");
  assert.equal(save.state.money, 95000, "recusa não cobra");
  // Offline não consome: sem update, gameTime parado = campanha intacta.
  assert.equal(p.checkCampaignExpiry(), null);
  assert.equal(p.isCampaignActive(), true);
  // Fim em gameTime processado uma única vez.
  p.update(20 * 60);
  assert.equal(save.state.campaign, null);
  assert.equal(save.state.reputationStats.campaignsCompletedTotal, 1);
  assert.equal(p.checkCampaignExpiry(), null, "não processa de novo");
  assert.equal(save.state.reputationStats.campaignsCompletedTotal, 1);
  assert.ok(events.some(e => e.kind === "campaign-started"));
  assert.ok(events.some(e => e.kind === "campaign-ended"));
  // Depois do fim pode comprar outra (com reputação para a regional).
  save.state.reputation = 150;
  assert.equal(p.buyCampaign("regional").ok, true);
  assert.equal(p.getActiveCampaign().id, "regional");
  assert.equal(save.state.reputationStats.campaignsSpentTotal, 5000 + 15000);
});

test("v25 bônus trava no aceite: campanha depois não retroage, fim da campanha não tira", () => {
  const { save, production: p, advanceClock } = marketingGame();
  save.state.money = 200000;
  save.state.reputation = 300; // Respeitada +10%
  // Aceite sem campanha: só reputação.
  const offer = p.getContractOffers().find(o => o.profile === "standard");
  const pricing = p.contractPricing(offer);
  assert.equal(pricing.bonusRatio, 0.10);
  assert.equal(pricing.reward, pricing.baseReward + pricing.bonusAmount);
  const accepted = p.acceptContract(offer.id);
  assert.equal(accepted.contract.reward, pricing.reward,
    "aceite paga a projeção exibida");
  assert.equal(accepted.fee, pricing.fee, "taxa sobre o total");
  // Comprar campanha depois NÃO muda o contrato já aceito.
  assert.equal(p.buyCampaign("national").ok, true);
  assert.equal(p.getActiveContract().bonusRatio, 0.10);
  save.state.finished = 2000;
  advanceClock(1);
  const moneyBefore = save.state.money;
  const delivered = p.deliverContract();
  assert.equal(delivered.reward, pricing.reward);
  assert.equal(save.state.money, moneyBefore + pricing.reward);
  assert.equal(save.state.reputationStats.contractBonusEarnedTotal,
    pricing.bonusAmount);
  // Novo aceite durante a campanha: 10% + 30% = 40%; campanha acabar
  // antes da entrega não tira o bônus travado.
  const offer2 = p.getContractOffers().find(o => o.profile === "standard");
  const accepted2 = p.acceptContract(offer2.id);
  assert.equal(accepted2.contract.bonusRatio, 0.40);
  assert.equal(accepted2.contract.campaignId, "national");
  p.update(46 * 60); // campanha acaba (contrato também expiraria...)
  // ...então refaz com prazo válido: aceite novo já sem campanha = só rep.
  assert.equal(p.isCampaignActive(), false);
  save.state.reputation = 300; // desfaz a queda do contrato expirado acima
  const offer3 = p.getContractOffers()[0];
  assert.equal(p.contractPricing(offer3).bonusRatio, 0.10,
    "sem campanha, projeção volta à reputação");
});

test("v25 bônus travado sobrevive ao fim da campanha dentro do prazo", () => {
  const { save, production: p, advanceClock } = marketingGame();
  save.state.money = 200000;
  save.state.reputation = 800; // Premium +20%
  p.buyCampaign("national"); // +30% => teto combinado +50%
  const offer = p.getContractOffers().find(o => o.profile === "short");
  const accepted = p.acceptContract(offer.id);
  assert.equal(accepted.contract.bonusRatio, 0.5, "teto combinado no aceite");
  // Campanha "acaba" (gameTime além do fim) mas dentro do prazo do
  // contrato: encurta a campanha no estado para simular sem expirar o
  // contrato (prazo curto de 5–7 min < campanha de 45 min).
  save.state.campaign.endsAtGameTime = save.state.gameTime + 1;
  p.update(2);
  assert.equal(p.isCampaignActive(), false);
  assert.equal(p.getActiveContract().bonusRatio, 0.5,
    "bônus travado não cai com o fim da campanha");
  save.state.finished = 2000;
  advanceClock(1);
  const delivered = p.deliverContract();
  assert.equal(delivered.ok, true);
  assert.equal(delivered.reward, accepted.contract.reward);
  assert.equal(delivered.reward,
    accepted.contract.baseReward + accepted.contract.bonusAmount);
});

test("v25 pedido normal e excedente sem bônus de reputação/campanha", () => {
  const { save, production: p, advanceClock } = marketingGame();
  save.state.money = 200000;
  save.state.reputation = 800;
  p.buyCampaign("national");
  save.state.finished = 1000;
  const orderReward = p.getOrderReward();
  assert.equal(orderReward, p.getOrderSize() * 12,
    "pedido normal sem qualidade/reputação/campanha = R$ 12/un");
  advanceClock(1);
  const before = save.state.money;
  assert.equal(p.deliverOrder(), true);
  assert.equal(save.state.money, before + orderReward);
  const surplus = p.getSurplus();
  assert.ok(surplus > 0);
  const sold = p.sellSurplus();
  assert.equal(sold.earned, surplus * SURPLUS_PRICE,
    "excedente segue R$ 7/un sem bônus");
});

test("v25 migração v9→v10: reputação dos fatos, veterano sem tutorial, idempotente", () => {
  const v9 = {
    version: 9, money: 50000, buildings: [{ id: "a", type: "starter", level: 1 }],
    ordersDelivered: 10, components: 100, finished: 0, gameTime: 3600,
    automationStats: {
      contractsCompletedTotal: 5, contractsExpiredTotal: 1,
      contractsCancelledTotal: 2
    },
    research: { efficiency: 1, logistics: 0, quality: 0 }, expansion: 0
  };
  const s = normalizeSave(v9);
  assert.equal(s.version, 10);
  assert.equal(s.reputation, reputationFromFacts({
    ordersDelivered: 10, contractsCompletedTotal: 5,
    contractsExpiredTotal: 1, contractsCancelledTotal: 2
  }));
  assert.equal(s.reputation, 10 * 2 + 5 * 12 - 15 - 2 * 5);
  assert.equal(s.campaign, null, "migração sem campanha");
  assert.equal(s.tutorialWelcomeSeen, true, "veterano não recebe boas-vindas");
  assert.equal(s.money, 50000, "sem dinheiro novo na migração");
  assert.deepEqual(normalizeSave(s), s, "idempotente");
  // Jogo novo: reputação zero, boas-vindas pendentes.
  const fresh = normalizeSave(null);
  assert.equal(fresh.reputation, 0);
  assert.equal(fresh.campaign, null);
  assert.equal(fresh.tutorialWelcomeSeen, false);
  // Contrato ativo de save antigo migra com bônus zero (recompensa intacta).
  const withContract = normalizeSave({
    version: 9, money: 1000, gameTime: 100,
    contracts: {
      cycle: 0, offers: [],
      active: {
        id: "contract-0-short", profile: "short", product: "Kit de biofeedback muscular",
        qty: 200, deadlineMinutes: 6, pricePerUnit: 21, reward: 999999,
        acceptedAtGameTime: 0, deadlineGameTime: 360
      }
    }
  });
  assert.equal(withContract.contracts.active.reward, 4200,
    "recompensa recalculada da base, sem bônus retroativo");
  assert.equal(withContract.contracts.active.bonusAmount, 0);
});

test("v25 saneamento v10: reputação clamp, campanha do catálogo, reset limpa", () => {
  const s = normalizeSave({
    version: 10, money: 1000, reputation: 99999, tutorialWelcomeSeen: "sim",
    campaign: {
      id: "local", startedAtGameTime: 100,
      endsAtGameTime: 100 + 999999, bonusRatio: 0.99, costPaid: 1
    },
    reputationStats: { campaignsSpentTotal: -5, contractBonusEarnedTotal: 123 }
  });
  assert.equal(s.reputation, 1000);
  assert.equal(s.tutorialWelcomeSeen, false, "só boolean true conta");
  assert.equal(s.campaign.bonusRatio, 0.10, "bônus sempre do catálogo");
  assert.equal(s.campaign.costPaid, 5000, "custo sempre do catálogo");
  assert.equal(s.campaign.endsAtGameTime, 100 + 20 * 60,
    "duração clampada à contratada");
  assert.equal(sanitizeCampaign({ id: "hacked" }), null);
  assert.equal(s.reputationStats.campaignsSpentTotal, 0);
  assert.equal(s.reputationStats.contractBonusEarnedTotal, 123);
  // Reset limpa reputação/campanha/tutorial.
  const { save, production: p } = marketingGame();
  save.state.money = 100000;
  save.state.reputation = 500;
  p.buyCampaign("local");
  p.markWelcomeSeen();
  save.reset();
  assert.equal(save.state.version, 10);
  assert.equal(save.state.reputation, 0);
  assert.equal(save.state.campaign, null);
  assert.equal(save.state.tutorialWelcomeSeen, false);
});

test("v25 primeira sessão: save novo, boas-vindas uma vez, alvo do indicador", () => {
  const { save, production: p, storage } = marketingGame();
  assert.equal(isFreshState(save.state), true);
  assert.equal(save.state.tutorialWelcomeSeen, false);
  assert.equal(p.markWelcomeSeen(), true);
  assert.equal(p.markWelcomeSeen(), false, "uma única vez");
  const stored = JSON.parse(storage.map.get(GAME.saveKey));
  assert.equal(stored.tutorialWelcomeSeen, true, "persistido");
  assert.equal(isFreshState(save.state), false);
  // Veterano nunca é "novo" (tela inicial não trava).
  assert.equal(isFreshState(normalizeSave({
    version: 9, buildings: [{ id: "a", type: "starter", level: 1 }]
  })), false);
  // Alvos do indicador por contexto.
  assert.equal(objectiveTarget({ machineBuilt: false }).id, "build");
  assert.equal(objectiveTarget({
    machineBuilt: true, faultedIndex: 2, canDeliverOrder: true
  }).id, "repair", "falha tem prioridade");
  assert.equal(objectiveTarget({
    machineBuilt: true, canDeliverContract: true, canDeliverOrder: true
  }).label, "Entregar contrato");
  assert.equal(objectiveTarget({
    machineBuilt: true, canDeliverOrder: true
  }).id, "shipping");
  assert.equal(objectiveTarget({
    machineBuilt: true, starved: true, components: 0
  }).id, "depot");
  assert.equal(objectiveTarget({
    machineBuilt: true, components: 500, missionId: "buy-components"
  }).id, "depot");
  assert.equal(objectiveTarget({
    machineBuilt: true, components: 500, missionId: "produce-units"
  }), null, "produzindo sem urgência = sem seta (tela limpa)");
  assert.equal(objectiveTarget({
    machineBuilt: true, components: 500, missionId: null
  }), null, "missões feitas e fábrica rodando = sem seta");
});

test("v25 UI: tela inicial, boas-vindas, indicador, créditos, reputação/campanhas", () => {
  const index = readFileSync(join(root, "index.html"), "utf8");
  for (const id of ["title-screen", "title-continue", "title-new",
    "welcome-banner", "welcome-ok", "objective-indicator",
    "objective-arrow", "objective-label"]) {
    assert.ok(index.includes(`id="${id}"`), `index tem #${id}`);
  }
  assert.ok(index.includes("Fernanda Care"), "título do jogo");
  assert.ok(index.includes("Ravena"), "créditos com a Ravena");
  assert.ok(!index.includes("v32") && !index.includes("v31") && !index.includes("v30") && !index.includes("v25") && !index.includes("v24"), "sem string de versão velha");
  const ui = readFileSync(join(root, "src/ui/UIManager.js"), "utf8");
  assert.ok(ui.includes("renderReputationSection"), "seção reputação/campanhas");
  assert.ok(ui.includes("campaignBreakEvenBaseRevenue"), "break-even exibido");
  assert.ok(ui.includes("showTitleScreen"), "tela inicial sob demanda");
  assert.ok(ui.includes("Créditos: Fernanda, CEO"), "créditos em Configurações");
  assert.ok(ui.includes("onReputationEvent"), "eventos de reputação");
  const game = readFileSync(join(root, "src/core/Game.js"), "utf8");
  assert.ok(game.includes("isFreshState"), "tela inicial só em save novo");
  assert.ok(game.includes("objectiveTarget"), "indicador de objetivo");
  const icons = readFileSync(join(root, "src/ui/icons.js"), "utf8");
  assert.ok(icons.includes("star:") && icons.includes("megaphone:"),
    "ícones SVG de reputação/campanha (sem emoji)");
});

test("v25 cena estimada segue dentro do guardrail (sem geometria nova)", async () => {
  const { estimateScene } = await import("./scene-estimate.mjs");
  const { SCENE_GUARDRAILS } = await import("../src/config/qualityConfig.js");
  const { total } = await estimateScene(root, { stations: 16 });
  console.log(`  [cena v25 16 estações + equipe completa] meshes=${total.meshes} tri=${total.triangles} shadowCasters=${total.shadowCasters}`);
  assert.ok(total.meshes < SCENE_GUARDRAILS.maxDrawCalls);
  assert.ok(total.triangles < SCENE_GUARDRAILS.maxTriangles);
});

// Simulações VS11: mesma fábrica madura da v23/v24 (starter+molding+pcb
// automatizadas + armazém, 480 un/min, equipe completa, contratos
// viáveis aceitos a cada minuto). Cenários comparam reputação/campanha
// contra a base de MESMA reputação inicial: bônus não cria unidades
// (produção idêntica), só redireciona margem; campanha sem contratos é
// custo puro; payback exige fluxo sustentado de contratos.
function simulateMarketing(minutes, {
  reputation = 0, campaign = null, contracts = true, renewCampaign = false
} = {}) {
  const { save, production: p, advanceClock } = marketingGame();
  save.state.money = 200000;
  save.state.ordersDelivered = 6;
  for (const type of ["starter", "molding", "pcb", "warehouse"]) {
    p.buildBuilding(type);
  }
  for (const b of save.state.buildings) {
    if (b.type !== "warehouse") p.automateBuilding(b.id);
  }
  save.state.buildings[0].condition = 70;
  save.state.buildings[1].condition = 75;
  save.state.buildings[2].condition = 80;
  save.state.money = 200000;
  save.state.components = 1000;
  save.state.finished = 0;
  save.state.reputation = reputation;
  p.setAutomationConfig({ minComponents: 600, maxBudgetPerBuy: 3000,
    contractPriority: true });
  const collision = new CollisionWorld();
  collision.setStations(save.state.buildings);
  const maintainerAgents = new MaintainerAgents();
  const staffAgents = new StaffAgents();
  p.hireStaff("logistics");
  p.hireStaff("shipper");
  p.hireMaintainer("mechanical");
  p.hireMaintainer("electrical");
  p.hireMaintainer("programming");
  if (campaign) assert.equal(p.buyCampaign(campaign).ok, true);
  const moneyStart = save.state.money;
  const inventoryStart = save.state.components * 3;
  const producedStart = save.state.produced;
  for (let t = 1; t <= minutes * 60; t++) {
    advanceClock(1);
    p.update(1);
    maintainerAgents.update(1, p, collision);
    staffAgents.update(1, p, collision);
    if (renewCampaign && campaign && !p.isCampaignActive()) {
      p.buyCampaign(campaign);
    }
    if (contracts && t % 60 === 0 && !p.getActiveContract()) {
      const rate = p.getNominalRate();
      const feasible = p.getContractOffers()
        .filter(o => o.qty <= rate * o.deadlineMinutes * 0.9)
        .sort((a, b) => b.pricePerUnit - a.pricePerUnit);
      if (feasible.length) p.acceptContract(feasible[0].id);
    }
    assert.ok(save.state.money >= 0, `saldo negativo t=${t}`);
    assert.ok(save.state.reputation <= REPUTATION_MAX, "reputação no teto");
  }
  const auto = save.state.automationStats;
  const rep = save.state.reputationStats;
  const inventoryEnd = save.state.components * 3 + save.state.finished * 7;
  return {
    minutes, reputation, campaign, contracts, renewCampaign,
    money: Math.floor(save.state.money),
    profitPerHour: Math.round(
      (save.state.money + inventoryEnd - moneyStart - inventoryStart) /
      (minutes / 60)),
    produced: save.state.produced - producedStart,
    contractsOk: auto.contractsCompletedTotal,
    contractsExpired: auto.contractsExpiredTotal,
    contractRevenue: Math.round(auto.contractRevenueTotal),
    bonusEarned: Math.round(rep.contractBonusEarnedTotal),
    campaignSpent: rep.campaignsSpentTotal,
    campaignsBought: rep.campaignsBoughtTotal,
    reputationEnd: save.state.reputation
  };
}

test("v25 simulações 30min/2h: reputação/campanha sem inflação, payback exige contratos", () => {
  const scenarios30 = [
    ["base", {}],
    ["premium", { reputation: 800 }],
    ["local", { campaign: "local" }],
    ["rep100", { reputation: 100 }],
    ["regional", { reputation: 100, campaign: "regional" }],
    ["rep300", { reputation: 300 }],
    ["national", { reputation: 300, campaign: "national" }],
    ["combinado-max", { reputation: 800, campaign: "national" }],
    ["local-sem-contratos", { campaign: "local", contracts: false }],
    ["base-sem-contratos", { contracts: false }]
  ];
  const rows30 = {};
  for (const [name, opts] of scenarios30) {
    rows30[name] = simulateMarketing(30, opts);
    const r = rows30[name];
    console.log(`  [VS11 30min ${name}] saldo=R$ ${r.money} lucro/h=R$ ${r.profitPerHour} ` +
      `produzidas=${r.produced} contratos=${r.contractsOk}/${r.contractsExpired} ` +
      `receitaContrato=R$ ${r.contractRevenue} bônus=R$ ${r.bonusEarned} ` +
      `campanha=R$ ${r.campaignSpent} repFim=${r.reputationEnd}`);
  }
  // Bônus não cria unidades: produção idêntica em todos os cenários.
  for (const name of Object.keys(rows30)) {
    assert.equal(rows30[name].produced, rows30.base.produced,
      `produção idêntica (${name})`);
    assert.equal(rows30[name].contractsExpired, 0);
  }
  // Payback com fluxo sustentado de contratos (fábrica madura).
  assert.ok(rows30.local.bonusEarned - rows30.base.bonusEarned > 5000,
    "local: bônus incremental cobre os R$ 5 mil");
  assert.ok(rows30.local.money > rows30.base.money);
  assert.ok(rows30.regional.bonusEarned - rows30.rep100.bonusEarned > 15000,
    "regional: bônus incremental cobre os R$ 15 mil");
  // Nacional é marginal: em 30 min (campanha de 45) ainda não se pagou.
  assert.ok(rows30.national.bonusEarned - rows30.rep300.bonusEarned < 40000,
    "nacional exige quase toda a duração de fluxo para payback");
  // Sem contratos: custo puro, exatamente o preço da campanha.
  assert.equal(rows30["local-sem-contratos"].bonusEarned, 0);
  assert.equal(
    rows30["base-sem-contratos"].money - rows30["local-sem-contratos"].money,
    5000, "campanha sem contratos = -R$ 5 mil exatos");
  // Teto combinado não vira máquina de dinheiro.
  assert.ok(rows30["combinado-max"].profitPerHour <
    rows30.base.profitPerHour * 1.35,
    "combinado máx. < 1,35× o lucro/h da base em 30 min");

  const scenarios120 = [
    ["base", {}],
    ["rep300", { reputation: 300 }],
    ["national", { reputation: 300, campaign: "national" }],
    ["combinado-max", { reputation: 800, campaign: "national" }],
    ["local-renovando", { campaign: "local", renewCampaign: true }],
    ["national-renovando", { reputation: 300, campaign: "national", renewCampaign: true }],
    ["local-sem-contratos", { campaign: "local", contracts: false }],
    ["base-sem-contratos", { contracts: false }]
  ];
  const rows120 = {};
  for (const [name, opts] of scenarios120) {
    rows120[name] = simulateMarketing(120, opts);
    const r = rows120[name];
    console.log(`  [VS11 120min ${name}] saldo=R$ ${r.money} lucro/h=R$ ${r.profitPerHour} ` +
      `produzidas=${r.produced} contratos=${r.contractsOk}/${r.contractsExpired} ` +
      `receitaContrato=R$ ${r.contractRevenue} bônus=R$ ${r.bonusEarned} ` +
      `campanha=R$ ${r.campaignSpent} (x${r.campaignsBought}) repFim=${r.reputationEnd}`);
  }
  for (const name of Object.keys(rows120)) {
    assert.equal(rows120[name].produced, rows120.base.produced,
      `produção idêntica 2h (${name})`);
  }
  assert.ok(rows120.national.money > rows120.rep300.money,
    "nacional se paga ao longo das 2h com contratos contínuos");
  assert.ok(rows120["combinado-max"].profitPerHour <
    rows120.base.profitPerHour * 1.2,
    "combinado máx. (1 compra) < 1,2× o lucro/h da base em 2h");
  assert.ok(rows120["national-renovando"].campaignSpent >= 80000,
    "renovar nacional é sumidouro real (≥2 compras em 2h)");
  assert.ok(rows120["national-renovando"].profitPerHour <
    rows120.base.profitPerHour * 1.2,
    "nacional renovando segue < 1,2× a base");
  assert.equal(
    rows120["base-sem-contratos"].money -
      rows120["local-sem-contratos"].money,
    5000, "sem contratos, 2h depois continua -R$ 5 mil exatos");
  assert.equal(rows120.base.reputationEnd, REPUTATION_MAX,
    "fábrica madura com contratos chega ao teto de reputação em 2h");
});


// ---------- consolidação v18–v25 ----------
test("consolidação: migração encadeada v3→v10, cada versão sintética, idempotente", () => {
  const base = {
    money: 43210, machineBuilt: true, produced: 1234, ordersDelivered: 5,
    buildings: [{ id: "starter-0", type: "starter", level: 1, automated: true }],
    unlockedTier: 2, experience: 77, lastSavedAt: 1700000000000
  };
  const v7 = { ...base, version: 7, components: 321, finished: 654,
    missionsDone: ["build-first-station", "buy-components"],
    componentsBoughtTotal: 500, surplusSoldTotal: 40,
    buildings: [{ id: "starter-0", type: "starter", level: 1, automated: true,
      condition: 55, faultType: null, faultCount: 2 }],
    maintainers: [{ id: "m1", specialty: "mechanical" }], salaryAcc: 3.5,
    maintenanceStats: { partsSpentTotal: 250, salariesPaidTotal: 120,
      faultsTotal: 2, repairsTotal: 2, downtimeSeconds: 30 } };
  const v8 = { ...v7, version: 8, gameTime: 3600,
    contracts: { cycle: 4, offers: [], active: null },
    staff: [{ id: "op-1", role: "logistics" }],
    automationConfig: { minComponents: 200, maxBudgetPerBuy: 900, contractPriority: true },
    automationStats: { contractsCompletedTotal: 3, contractsExpiredTotal: 1,
      contractsCancelledTotal: 0 } };
  const v9 = { ...v8, version: 9, research: { efficiency: 1, logistics: 2, quality: 0 },
    expansion: 1, researchStats: { spentTotal: 100000 } };
  const saves = {
    3: { ...base, version: 3 }, 4: { ...base, version: 4 },
    5: { ...base, version: 5, components: 321, finished: 654 },
    6: { ...base, version: 6, components: 321, finished: 654,
      missionsDone: ["build-first-station", "buy-components"],
      componentsBoughtTotal: 500, surplusSoldTotal: 40 },
    7: v7, 8: v8, 9: v9,
    10: { ...v9, version: 10, reputation: 250, campaign: null,
      reputationStats: {}, tutorialWelcomeSeen: true }
  };
  const scan = (o, path = "") => {
    if (o && typeof o === "object")
      return Object.entries(o).flatMap(([k, v]) => scan(v, path + "." + k));
    return typeof o === "number" && !Number.isFinite(o) ? [path] : [];
  };
  for (const [v, data] of Object.entries(saves)) {
    const s = normalizeSave(structuredClone(data));
    assert.equal(s.version, SAVE_VERSION, `v${v} sobe para v${SAVE_VERSION}`);
    assert.equal(s.money, 43210, `v${v}: dinheiro preservado`);
    assert.equal(s.ordersDelivered, 5, `v${v}: pedidos preservados`);
    assert.equal(s.buildings[0].automated, true, `v${v}: automação preservada`);
    assert.deepEqual(scan(s), [], `v${v}: sem NaN/Infinity`);
    assert.deepEqual(normalizeSave(structuredClone(s)), s, `v${v}: idempotente`);
    if (Number(v) < 5) assert.equal(s.components, 100, `v${v}: cortesia única`);
    else assert.equal(s.components, 321, `v${v}: componentes preservados`);
  }
});

test("consolidação: jornada ponta a ponta novo jogo → equipe/contrato/P&D, reload no meio", () => {
  let clock = 0;
  const { storage, save, production: p } = freshGame(() => clock);
  const milestones = { firstDelivery: false, automated: false, staff: false,
    contract: false, research: false, reputation: false };
  assert.equal(p.buildBuilding("starter"), true);
  for (let t = 1; t <= 90 * 60; t++) {
    clock = t * 1000;
    const st = save.state;
    while (st.components < 400 && st.money >= p.getComponentLotCost() &&
           st.components + p.getComponentLot() <= p.getComponentCapacity()) {
      if (!p.buyComponents().ok) break;
    }
    p.update(1);
    if (p.canDeliverOrder() && p.deliverOrder()) milestones.firstDelivery = true;
    if (p.canDeliverContract() && p.deliverContract()) milestones.contract = true;
    if (p.getSurplus() >= 200) p.sellSurplus();
    // Progressão oportunista conforme o saldo permite.
    const starter = st.buildings.find(b => b.type === "starter");
    if (starter && !starter.automated && st.money > 6000 &&
        p.automateBuilding(starter.id)) milestones.automated = true;
    for (const type of ["molding", "pcb", "calibration"]) {
      const spec = BUILDING_CATALOG.find(b => b.type === type);
      if (p.getBuildingCount(type) === 0 && st.ordersDelivered + 1 >= spec.tier &&
          st.money >= spec.cost + 3000) p.buildBuilding(type);
    }
    if (st.money > 20000 && st.staff.length < 2) {
      p.hireStaff("logistics"); p.hireStaff("shipper");
      if (st.staff.length === 2) milestones.staff = true;
    }
    if (st.money > 30000 && !p.getActiveContract()) {
      const offer = p.getContractOffers()[0];
      if (offer && p.acceptContract(offer.id).ok) milestones.contract = true;
    }
    if (st.money > 60000 && st.research.efficiency === 0 &&
        p.buyResearch("efficiency")) milestones.research = true;
    if (st.reputation > 0) milestones.reputation = true;
    assert.ok(st.money >= 0 && st.components >= 0 && st.finished >= 0,
      `invariante econômica em t=${t}`);
    assert.ok(Number.isFinite(st.money), `saldo finito em t=${t}`);
    if (t === 45 * 60) {
      // Reload no meio da jornada: grava, relê do storage, estado bate.
      save.markDirty(); save.flush();
      const before = structuredClone(save.state);
      const save2 = new SaveManager({ storage, now: () => clock });
      save2.load();
      assert.equal(save2.state.money, before.money, "reload preserva saldo");
      assert.equal(save2.state.buildings.length, before.buildings.length);
      assert.equal(save2.state.ordersDelivered, before.ordersDelivered);
    }
  }
  console.log(`  [jornada 90min] saldo=R$ ${Math.floor(save.state.money)} ` +
    `pedidos=${save.state.ordersDelivered} estações=${save.state.buildings.length} ` +
    `reputação=${save.state.reputation} marcos=${JSON.stringify(milestones)}`);
  assert.ok(milestones.firstDelivery, "primeira entrega aconteceu");
  assert.ok(milestones.automated, "estação automatizada");
  assert.ok(milestones.staff, "operador + expedidor contratados");
  assert.ok(milestones.contract, "contrato aceito/entregue");
  assert.ok(milestones.research, "P&D comprado");
  assert.ok(milestones.reputation, "reputação subiu");
  assert.ok(save.state.ordersDelivered >= 10, "progressão real de pedidos");
});


// ---------- v26 corretiva (playtest): hierarquia/escala/cerca/estações ----------
test("v26 merge assa RELATIVO à raiz (sem transformação duplicada)", async () => {
  const { mergeByMaterial } = await import("../src/rendering/mergeStatic.js");
  const { fakeTHREE } = await import("./scene-estimate.mjs");
  const T = fakeTHREE();
  // Matrix4 só de translação, suficiente para provar a relatividade.
  T.Matrix4 = class {
    constructor(tx = 0, ty = 0, tz = 0) { this.tx = tx; this.ty = ty; this.tz = tz; }
    copy(m) { this.tx = m.tx; this.ty = m.ty; this.tz = m.tz; return this; }
    invert() { this.tx = -this.tx; this.ty = -this.ty; this.tz = -this.tz; return this; }
    multiplyMatrices(a, b) {
      this.tx = a.tx + b.tx; this.ty = a.ty + b.ty; this.tz = a.tz + b.tz;
      return this;
    }
  };
  const root = new T.Group();
  root.matrixWorld = new T.Matrix4(-17.5, 0, -8.6); // escritório deslocado
  const applied = [];
  const mesh = new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({}));
  mesh.matrixWorld = new T.Matrix4(-17.5, 1.02, -7.5); // mesa (mundo)
  const origClone = mesh.geometry.clone.bind(mesh.geometry);
  mesh.geometry.toNonIndexed = () => {
    const g = origClone();
    g.applyMatrix4 = m => { applied.push(m); return g; };
    return g;
  };
  root.add(mesh);
  mergeByMaterial(T, root, {});
  assert.equal(applied.length, 1);
  assert.ok(Math.abs(applied[0].tx) < 1e-9, `x local 0, não duplicado: ${applied[0].tx}`);
  assert.ok(Math.abs(applied[0].ty - 1.02) < 1e-9, "y local da mesa");
  assert.ok(Math.abs(applied[0].tz - 1.1) < 1e-9, `z local 1.1, não -16.1: ${applied[0].tz}`);
});

test("v26 Ravena: escala de cachorro, partes no grupo, offset lateral e descanso", async () => {
  const { fakeTHREE } = await import("./scene-estimate.mjs");
  const { Ravena, RAVENA_SIZE, RAVENA_BED } = await import("../src/characters/Ravena.js");
  const T = fakeTHREE();
  const scene = new T.Group();
  const ravena = new Ravena(T, { scene, add: o => scene.add(o) });
  ravena.build();
  assert.ok(RAVENA_SIZE.height < 1.1 && RAVENA_SIZE.length < 1.7,
    "menor que o Sidney (~2,6 de altura)");
  // Todas as partes dentro do grupo raiz e perto da origem local.
  assert.equal(ravena.parts.head.parent, ravena.root);
  assert.ok(Math.abs(ravena.parts.head.position.z) < 0.8, "cabeça junto ao corpo");
  for (const leg of ravena.parts.legs) {
    assert.equal(leg.parent, ravena.root);
    assert.ok(Math.abs(leg.position.x) < 0.4 && leg.position.y < 0.5,
      "patas sob o corpo, pés no chão");
  }
  assert.equal(ravena.parts.tail.parent, ravena.root);
  // Offset lateral: alvo ao lado do Sidney, não no centro.
  const target = ravena.followTarget({ x: 0, z: 5 }, 0);
  assert.ok(Math.abs(target.x) > 1.2, `alvo lateral x=${target.x}`);
  // Sidney parado 20s → vai para a caminha do escritório e deita.
  ravena.root.position.set(RAVENA_BED.x, 0, RAVENA_BED.z);
  for (let i = 0; i < 60 * 32; i++) ravena.update(1 / 60, { x: 0, z: 5 }, 0); // idle 18s + deslocamento
  assert.ok(ravena.resting, "descansando no escritório com Sidney parado");
  assert.ok(ravena.root.position.y < 0, "corpo baixo deitada");
});

test("v26 cerca perimetral: colisão nos 4 lados, sem sair do pátio", () => {
  const { FENCE } = { FENCE: null };
  const world = new CollisionWorld();
  const tries = [
    { from: { x: 0, z: 20 }, d: [0, 30], check: p => p.z < 24 },
    { from: { x: 0, z: -20 }, d: [0, -30], check: p => p.z > -28 },
    { from: { x: -24, z: 0 }, d: [-30, 0], check: p => p.x > -28 },
    { from: { x: 24, z: 0 }, d: [30, 0], check: p => p.x < 28 }
  ];
  for (const t of tries) {
    const pos = { ...t.from };
    for (let i = 0; i < 120; i++) world.move(pos, t.d[0] / 120, t.d[1] / 120, PLAYER_RADIUS);
    assert.ok(t.check(pos), `cerca bloqueia: ${JSON.stringify(pos)}`);
  }
  // Caminho até a Fernanda (frente sul do escritório) livre.
  assert.ok(!collides(-17.5, -2.4, PLAYER_RADIUS, world.all),
    "chega na frente do escritório sem parede invisível");
  assert.ok(isNearFernanda({ x: -17.5, z: -2.4 }), "raio de interação alcança");
});

test("v31 estações nas baias DENTRO do galpão, com peça móvel animada", async () => {
  const { fakeTHREE, countScene } = await import("./scene-estimate.mjs");
  const { makeMaterials } = await import("../src/rendering/Materials.js");
  const { Buildings } = await import("../src/world/Buildings.js");
  const T = fakeTHREE();
  const scene = new T.Group();
  const buildings = new Buildings(T, { scene, add: o => scene.add(o) }, makeMaterials(T));
  const types = ["starter", "molding", "pcb", "calibration", "warehouse"];
  buildings.sync(types.map((type, i) => ({ id: `s${i}`, type })), 0);
  const { HALL } = await import("../src/world/Collision.js");
  for (const st of buildings.stations) {
    assert.ok(st.x > HALL.minX && st.x < HALL.maxX &&
      st.z > HALL.minZ && st.z < HALL.maxZ,
      `estação ${st.type} dentro do galpão (${st.x},${st.z})`);
  }
  assert.ok(buildings._dynamic?.movers, "peça móvel instanciada existe");
  assert.ok(countScene(scene).meshes > 0);
});

test("v26 UI: rótulos quebram linha e banner de atualização não reaparece", () => {
  const css = readFileSync(join(root, "styles/game.css"), "utf8");
  assert.ok(css.includes(".fc-btn-label{white-space:normal"),
    "rótulo de botão quebra linha (não vaza dos lados)");
  assert.ok(css.includes("#panel{overflow-x:hidden"), "painel sem corte à direita");
  const ui = readFileSync(join(root, "src/ui/UIManager.js"), "utf8");
  assert.ok(ui.includes("fernanda-care-update-dismissed"),
    "dismiss do banner lembrado na sessão");
});

// ---------- v27 corretiva (playtest v26) ----------
test("v27 Fernanda visível na frente da mesa, caminho livre, sem clipping", async () => {
  const world = new CollisionWorld();
  // Fora da projeção do telhado do escritório (z local do telhado até -6.15).
  assert.ok(FERNANDA_POS.z > -6.15, "Fernanda fora de baixo do telhado");
  assert.ok(!collides(FERNANDA_POS.x, FERNANDA_POS.z, 0.3,
    world.all.filter(c => c.label !== "fernanda")),
    "posição dela não está dentro de geometria sólida");
  // Rota pátio (spawn) -> frente do escritório via A* sem colisão.
  const { findPath } = await import("../src/world/Collision.js");
  const goal = { x: FERNANDA_POS.x, z: FERNANDA_POS.z + 1.6 };
  const path = findPath(world.all, { x: 0, z: 5.6 }, goal, PLAYER_RADIUS);
  assert.ok(path.length > 0, "rota até a Fernanda existe");
  for (const pt of path) {
    assert.ok(!collides(pt.x, pt.z, PLAYER_RADIUS - 0.02, world.all),
      `waypoint livre: ${JSON.stringify(pt)}`);
  }
  assert.ok(isNearFernanda(goal), "botão contextual no raio ao chegar");
  assert.ok(!isNearFernanda({ x: 0, z: 5.6 }), "afastar some");
  // Clipping: encostando na parede lateral, o corpo (raio) não penetra.
  const side = { x: -11, z: -8.6 };
  for (let i = 0; i < 200; i++) world.move(side, -0.05, 0);
  const wall = world.all.find(c => c.label === "escritorio-leste");
  assert.ok(side.x - PLAYER_RADIUS >= wall.maxX - 1e-6,
    `corpo fora da parede: x=${side.x}`);
  // Rig sem frustum culling e com meshes.
  const { fakeTHREE } = await import("./scene-estimate.mjs");
  const T = fakeTHREE();
  const materials = new Proxy({}, { get: (_, name) => ({ name }) });
  const manager = { added: [], add(o) { this.added.push(o); } };
  const fernanda = new Fernanda(T, manager, materials);
  fernanda.build();
  let meshes = 0;
  fernanda.root.traverse(o => {
    if (o.geometry) { meshes++; assert.equal(o.frustumCulled, false); }
  });
  assert.ok(meshes >= 10, `rig presente: ${meshes} meshes`);
  assert.deepEqual(
    { x: fernanda.root.position.x, z: fernanda.root.position.z },
    FERNANDA_POS);
});

test("v27 funcionários: N contratados = N rigs visíveis nos postos livres", async () => {
  const { fakeTHREE } = await import("./scene-estimate.mjs");
  const { MaintainerVisuals } = await import("../src/characters/Maintainers.js");
  const { StaffVisuals } = await import("../src/characters/Staff.js");
  const { maintainerPost } = await import("../src/gameplay/MaintenanceSystem.js");
  const { staffPost } = await import("../src/gameplay/StaffSystem.js");
  const T = fakeTHREE();
  const world = new CollisionWorld();
  const mkManager = () => {
    const scene = new T.Group();
    return { scene, add: o => scene.add(o) };
  };
  const maintainers = ["mechanical", "electrical", "programming",
    "mechanical", "electrical", "programming"]
    .map((specialty, i) => ({ id: `m${i}`, specialty }));
  const mv = new MaintainerVisuals(T, mkManager(), {});
  mv.sync(maintainers);
  assert.equal(mv.rigs.size, 6, "6 manutentores = 6 rigs");
  maintainers.forEach((m, i) => {
    const rig = mv.rigs.get(m.id);
    const post = maintainerPost(i);
    assert.deepEqual(
      { x: rig.root.position.x, z: rig.root.position.z }, post,
      "nasce no posto, não na origem");
    assert.ok(!collides(post.x, post.z, 0.4, world.all),
      `posto livre de geometria: ${JSON.stringify(post)}`);
    let meshes = 0;
    rig.root.traverse(o => {
      if (o.geometry) { meshes++; assert.equal(o.frustumCulled, false); }
    });
    assert.ok(meshes >= 5, `corpo inteiro: ${meshes} meshes`);
  });
  mv.sync(maintainers.slice(0, 3));
  assert.equal(mv.rigs.size, 3, "demitir remove rig");
  mv.sync(maintainers);
  assert.equal(mv.rigs.size, 6, "reconstrói ao recontratar");

  const staff = [{ id: "logistics-1", role: "logistics" },
    { id: "shipper-1", role: "shipper" }];
  const sv = new StaffVisuals(T, mkManager(), {});
  sv.sync(staff);
  assert.equal(sv.rigs.size, 2, "2 funcionários = 2 rigs");
  for (const member of staff) {
    const rig = sv.rigs.get(member.id);
    const post = staffPost(member.role);
    assert.deepEqual(
      { x: rig.root.position.x, z: rig.root.position.z }, post);
    assert.ok(!collides(post.x, post.z, 0.4, world.all),
      `posto livre: ${member.role}`);
  }
});

test("v27 estações: silhueta própria, lâmpada em todas, animação congela", async () => {
  const { fakeTHREE } = await import("./scene-estimate.mjs");
  const { makeMaterials } = await import("../src/rendering/Materials.js");
  const { Buildings } = await import("../src/world/Buildings.js");
  const types = ["starter", "molding", "pcb", "calibration", "warehouse"];
  const signatures = new Map();
  for (const type of types) {
    const T = fakeTHREE();
    const scene = new T.Group();
    const b = new Buildings(T, { scene, add: o => scene.add(o) }, makeMaterials(T));
    b.sync([{ id: "s0", type }], 0);
    // Assinatura geométrica do estático fundido (triângulos por material).
    const parts = [];
    scene.traverse(o => {
      if (o.geometry) parts.push(`${o.geometry.type}:${o.geometry.triangles}`);
    });
    signatures.set(type, parts.sort().join("|"));
    assert.ok(b._dynamic?.lamps, `${type}: lâmpada instanciada`);
    assert.equal(b._dynamic.lamps.count, 1, `${type}: 1 lâmpada`);
    assert.ok(b._dynamic?.movers, `${type}: peça móvel`);
  }
  assert.equal(new Set(signatures.values()).size, types.length,
    "silhuetas geométricas distintas por tipo");
  // Lâmpada em todas + fase congela faminta, anda produzindo.
  const T = fakeTHREE();
  const scene = new T.Group();
  const b = new Buildings(T, { scene, add: o => scene.add(o) }, makeMaterials(T));
  b.sync(types.map((type, i) => ({ id: `s${i}`, type })), 0);
  assert.equal(b._dynamic.lamps.count, types.length, "lâmpada em todas");
  b.update(1, false, types.map(() => ({ condition: 100 })));
  const phaseOn = b.stations[0].phase;
  assert.ok(phaseOn > 0, "produzindo anima");
  b.update(1, true, types.map(() => ({ condition: 100 })));
  assert.equal(b.stations[0].phase, phaseOn, "faminta congela a animação");
  assert.equal(b.getLampState(0), "red", "faminta: lâmpada vermelha");
  b.update(0.1, false, types.map(() => ({ condition: 100 })));
  assert.ok(b.stations[0].phase > phaseOn, "repor componentes retoma");
});

test("v27 P2: comprar de todos os lados, indicador fora dos botões", () => {
  const world = new CollisionWorld();
  const sides = [
    { x: DEPOT_POINT.x, z: DEPOT_POINT.z + 2.6 },
    { x: DEPOT_POINT.x, z: DEPOT_POINT.z - 2.6 },
    { x: DEPOT_POINT.x - 2.8, z: DEPOT_POINT.z },
    { x: DEPOT_POINT.x + 2.8, z: DEPOT_POINT.z }
  ];
  for (const pt of sides) {
    assert.ok(!collides(pt.x, pt.z, PLAYER_RADIUS, world.all),
      `lado livre: ${JSON.stringify(pt)}`);
    assert.equal(nearestStockPoint(pt)?.id, "depot",
      `botão comprar alcança: ${JSON.stringify(pt)}`);
  }
  const ui = readFileSync(join(root, "src/ui/UIManager.js"), "utf8");
  assert.ok(ui.includes("clampObjectivePosition"),
    "indicador clampado na faixa central (v28)");
});


test("zoom landscape: botões laterais sem sobreposição e dentro do viewport", () => {
  // Simula a cascata das regras landscape de mobile.css (mesma especificidade:
  // a última declaração vence) e o posicionamento explícito no grid.
  const css = readFileSync(join(root, "styles/mobile.css"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [];
  const mediaRe = /@media[^{]*landscape[^{]*\{/g;
  let m;
  while ((m = mediaRe.exec(css))) {
    let depth = 1, i = mediaRe.lastIndex;
    while (depth > 0 && i < css.length) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
      i++;
    }
    const body = css.slice(mediaRe.lastIndex, i - 1);
    for (const r of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const decls = {};
      for (const d of r[2].split(";")) {
        const [k, ...v] = d.split(":");
        if (k && v.length) decls[k.trim()] = v.join(":").trim();
      }
      for (const sel of r[1].split(",")) rules.push({ sel: sel.trim(), decls });
    }
  }
  const cascade = sel => Object.assign({}, ...rules.filter(r => r.sel === sel).map(r => r.decls));
  const box = cascade("#action-buttons");
  const btn = cascade("#action-buttons button");
  const colW = parseFloat(box["grid-template-columns"]);
  const gap = parseFloat(box.gap);
  const size = parseFloat(btn.width);
  assert.ok(size >= 44, `alvo de toque >= 44px (é ${size})`);
  const bottom = parseFloat(box.bottom.match(/calc\((\d+)px/)[1]);
  const ids = ["mute-button", "reset-button", "zoom-in", "zoom-out", "build-button"];
  const cells = new Map();
  let maxRow = 0;
  for (const id of ids) {
    const d = cascade(`#action-buttons #${id}`);
    assert.ok(d["grid-column"] && d["grid-row"],
      `${id} precisa de célula explícita no grid landscape (sem auto-placement)`);
    const col = parseInt(d["grid-column"]);
    const span = /span\s+(\d+)/.exec(d["grid-column"]) ? parseInt(RegExp.$1) : 1;
    const row = parseInt(d["grid-row"]);
    maxRow = Math.max(maxRow, row);
    for (let c = col; c < col + span; c++) {
      const key = `${row}:${c}`;
      assert.ok(!cells.has(key),
        `${id} sobrepõe ${cells.get(key)} na célula linha ${row} coluna ${c}`);
      cells.set(key, id);
    }
  }
  const gridH = maxRow * size + (maxRow - 1) * gap;
  for (const h of [393, 430]) { // alturas landscape iPhone (852x393, 932x430)
    assert.ok(bottom + gridH <= h,
      `grupo de ações (${gridH}px + bottom ${bottom}px) cabe em ${h}px de altura`);
  }
  assert.ok(2 * colW + gap <= 200, "grupo não invade o HUD em landscape");
  // Portrait: coluna flexível em game.css, botões >= 44px, cabe em 393x852.
  const game = readFileSync(join(root, "styles/game.css"), "utf8");
  const pBtn = /#action-buttons button\{[^}]*height:(\d+)px/.exec(game);
  const pBottom = /#action-buttons\{[^}]*bottom:calc\((\d+)px/.exec(game);
  assert.ok(pBtn && parseInt(pBtn[1]) >= 44, "portrait: botão >= 44px");
  assert.ok(pBottom && 5 * parseInt(pBtn[1]) + 4 * 9 + parseInt(pBottom[1]) <= 852,
    "portrait: 5 botões cabem em 852px de altura");
});


// ---------- v28 corretiva (playtest v27, save real) ----------
// Save do playtest: R$ 8.565, pedido de 125 pronto, componentes 0,
// equipe de 3 no painel. Os testes v27 passavam porque só provavam
// lógica pura/geometria com THREE falso — nunca o ciclo DOM
// (botão/balão), nunca Factory (as 4 caixas) e nunca a conta
// painel × mundo. Estes reproduzem esse estado.
function playtestState() {
  return normalizeSave({
    version: 10, money: 8565, components: 0, finished: 125,
    ordersDelivered: 1, produced: 400, machineBuilt: true,
    buildings: [{ id: "b0", type: "starter", automated: true, condition: 100 }],
    maintainers: [
      { id: "mec-1", specialty: "mechanical" },
      { id: "mec-2", specialty: "mechanical" },
      { id: "prog-1", specialty: "programming" }
    ],
    staff: [], missionsDone: ["build-first", "buy-components",
      "produce-units", "first-delivery", "automate-station"],
    tutorialWelcomeSeen: true, lastSavedAt: 1
  });
}
function fakeDom() {
  class El {
    constructor() {
      this.children = []; this.style = { setProperty() {} };
      this.dataset = {}; this.textContent = ""; this.innerHTML = "";
      this.disabled = false; this.onclick = null;
      const set = new Set(["hidden"]);
      this.classList = {
        add: c => set.add(c), remove: c => set.delete(c),
        contains: c => set.has(c),
        toggle: (c, force) => { force ? set.add(c) : set.delete(c); }
      };
      this._set = set;
    }
    addEventListener() {}
    append(...cs) { this.children.push(...cs); }
    appendChild(c) { this.children.push(c); return c; }
    setAttribute() {}
    querySelector() { return null; }
    querySelectorAll() { return []; }
    insertAdjacentHTML() {}
    getContext() {
      return new Proxy({}, { get: () => () => {}, set: () => true });
    }
  }
  const els = new Map();
  const documentStub = {
    querySelector(sel) {
      if (!els.has(sel)) els.set(sel, new El());
      return els.get(sel);
    },
    querySelectorAll() { return []; },
    createElement() { return new El(); }
  };
  return { els, documentStub, El };
}

test("v28 playtest: Fernanda balão+botão aparecem perto, somem longe, clique abre missão", async () => {
  const { UIManager } = await import("../src/ui/UIManager.js");
  const { els, documentStub } = fakeDom();
  const prevDoc = globalThis.document, prevWin = globalThis.window;
  globalThis.document = documentStub;
  globalThis.window = { innerWidth: 393, innerHeight: 852 };
  try {
    const state = playtestState();
    assert.equal(state.money, 8565);
    assert.equal(state.components, 0);
    const save = { state, markDirty() {}, write() {} };
    const sound = { unlock() {}, click() {}, isMuted: () => false,
      toggleMuted: () => false };
    const ui = new UIManager(save, sound);
    const production = new ProductionSystem(save, uiStub);
    assert.equal(production.getOrderSize(), 125, "pedido 125 do playtest");
    assert.equal(production.canDeliverOrder(), true, "pedido pronto");
    assert.equal(production.isStarved(), true, "componentes 0 = faminto");
    ui.game = { production };
    ui.building = { catalog: () => BUILDING_CATALOG };
    els.get("#panel").classList.add("hidden");
    const talk = els.get("#ctx-fernanda");
    const container = documentStub.querySelector("#context-actions");
    const bubble = documentStub.querySelector("#fernanda-bubble");
    // Longe: nada.
    ui.updateContextAction({ x: 0, z: 5.6 });
    ui.updateFernandaBubble(null, "");
    assert.ok(talk.classList.contains("hidden"), "longe: sem botão");
    assert.ok(bubble.classList.contains("hidden"), "longe: sem balão");
    // Colado nela (sul, rota livre): botão + balão.
    const near = { x: FERNANDA_POS.x, z: FERNANDA_POS.z + 1.8 };
    assert.ok(isNearFernanda(near));
    ui._contextKey = "";
    ui.updateContextAction(near);
    assert.ok(!container.classList.contains("hidden"), "perto: container visível");
    assert.ok(!talk.classList.contains("hidden"),
      "perto: botão Falar com a Fernanda visível");
    assert.match(talk.innerHTML, /Fernanda/);
    ui.updateFernandaBubble({ x: 196, y: 300 }, "Oi, Sidney!");
    assert.ok(!bubble.classList.contains("hidden"), "perto: balão visível");
    assert.equal(bubble.textContent, "Oi, Sidney!");
    // Clique no botão abre missões.
    let opened = null;
    ui.open = name => { opened = name; };
    talk.onclick();
    assert.equal(opened, "missions", "clique abre o painel de missões");
    // Afastar some de novo.
    ui._contextKey = "";
    ui.updateContextAction({ x: 0, z: 5.6 });
    ui.updateFernandaBubble(null, "");
    assert.ok(talk.classList.contains("hidden"), "afastou: botão some");
    assert.ok(bubble.classList.contains("hidden"), "afastou: balão some");
    // Rota do spawn até ela livre (A*) e sem oclusão de parede alta.
    const world = new CollisionWorld();
    const { findPath } = await import("../src/world/Collision.js");
    const path = findPath(world.all, { x: 0, z: 5.6 }, near, PLAYER_RADIUS);
    assert.ok(path.length > 0, "rota livre até a Fernanda");
    for (const pt of path) {
      assert.ok(!collides(pt.x, pt.z, PLAYER_RADIUS - 0.02, world.all));
    }
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test("v28 playtest: equipe do painel = rigs no mundo (3 + staff)", async () => {
  const { fakeTHREE } = await import("./scene-estimate.mjs");
  const { TeamVisuals, teamRoster } = await import(
    "../src/characters/TeamVisuals.js");
  const state = playtestState();
  const roster = teamRoster(state);
  assert.equal(roster.length, 3, "painel conta 3");
  const T = fakeTHREE();
  const scene = new T.Group();
  const team = new TeamVisuals(T, { scene, add: o => scene.add(o) }, {});
  assert.equal(team.sync(state), 3, "mundo mostra 3 rigs");
  const world = new CollisionWorld();
  for (const member of roster) {
    const rig = team.maintainers.rigs.get(member.id);
    assert.ok(rig, `rig visível: ${member.id}`);
    assert.deepEqual(
      { x: rig.root.position.x, z: rig.root.position.z }, member.post,
      "no posto aberto, não na origem/escondido");
    assert.equal(rig.root.position.y, 0, "pés no chão");
    assert.ok(!collides(member.post.x, member.post.z, 0.45, world.all),
      `posto livre: ${JSON.stringify(member.post)}`);
    let meshes = 0;
    rig.root.traverse(o => { if (o.geometry) meshes++; });
    assert.ok(meshes >= 5, "corpo inteiro");
  }
  assert.ok(team._rings, "anéis de posto presentes");
  assert.equal(team._rings.count, 3, "1 anel por funcionário");
  // Com operador+expedidor: 5 contados = 5 rigs.
  state.staff = [{ id: "logistics-1", role: "logistics" },
    { id: "shipper-1", role: "shipper" }];
  assert.equal(teamRoster(state).length, 5);
  assert.equal(team.sync(state), 5, "5 contados = 5 rigs");
  for (const member of teamRoster(state).filter(m => m.kind === "staff")) {
    assert.ok(team.staff.rigs.get(member.id), `rig staff: ${member.id}`);
    assert.ok(!collides(member.post.x, member.post.z, 0.45, world.all),
      `posto staff livre: ${member.role}`);
  }
  // Demitir todos: 0 rigs, sem resíduo.
  state.maintainers = []; state.staff = [];
  assert.equal(team.sync(state), 0);
});

test("v28 estações: sem as 4 caixas, lâmpada+animação em toda estação", async () => {
  const factory = readFileSync(join(root, "src/world/Factory.js"), "utf8");
  assert.ok(!factory.includes("3.1,2.25,2.8"),
    "caixas decorativas removidas do Factory");
  const { fakeTHREE } = await import("./scene-estimate.mjs");
  const { makeMaterials } = await import("../src/rendering/Materials.js");
  const { Buildings } = await import("../src/world/Buildings.js");
  const types = ["starter", "molding", "pcb", "calibration", "warehouse"];
  const T = fakeTHREE();
  const scene = new T.Group();
  const b = new Buildings(T, { scene, add: o => scene.add(o) }, makeMaterials(T));
  b.sync(types.map((type, i) => ({ id: `s${i}`, type })), 0);
  assert.equal(b._dynamic.lamps.count, types.length,
    "lâmpada individual em TODA estação visível");
  assert.equal(b._dynamic.movers.count, types.length,
    "peça móvel em toda estação");
  // Faminto (componentes 0 do playtest): lâmpada vermelha, congela.
  b.update(1, true, types.map(() => ({ condition: 100 })));
  for (let i = 0; i < 4; i++) {
    assert.equal(b.getLampState(i), "red", `${types[i]} faminta vermelha`);
  }
  const frozen = b.stations.map(s => s.phase);
  b.update(1, true, types.map(() => ({ condition: 100 })));
  assert.deepEqual(b.stations.slice(0, 4).map(s => s.phase),
    frozen.slice(0, 4), "faminta não anima");
  // Com componentes: anima e lâmpada sai do vermelho.
  b.update(0.6, false, types.map(() => ({ condition: 100 })));
  assert.ok(b.stations[0].phase > frozen[0], "produzindo anima");
  assert.notEqual(b.getLampState(0), "red");
  // Sem caixa de contorno igual dominando a silhueta.
  const buildingsSrc = readFileSync(join(root, "src/world/Buildings.js"), "utf8");
  assert.ok(!buildingsSrc.includes("BoxGeometry(1.78, 1.78, 1.58)"),
    "sem casca igual em toda estação");
});

test("v28 depósito/expedição: botão dos 4 lados e cantos", () => {
  const world = new CollisionWorld();
  for (const point of [DEPOT_POINT, SHIPPING_POINT]) {
    const spots = [
      { x: point.x, z: point.z + 3.6 }, { x: point.x, z: point.z - 3.6 },
      { x: point.x - 4.2, z: point.z }, { x: point.x + 4.2, z: point.z },
      { x: point.x - 3.4, z: point.z + 3.2 },
      { x: point.x + 3.4, z: point.z + 3.2 },
      { x: point.x - 3.4, z: point.z - 3.2 },
      { x: point.x + 3.4, z: point.z - 3.2 }
    ];
    for (const pt of spots) {
      if (collides(pt.x, pt.z, PLAYER_RADIUS, world.all)) continue;
      assert.equal(nearestStockPoint(pt)?.id, point.id,
        `${point.id} alcança de ${JSON.stringify(pt)}`);
    }
    // Sul/sudoeste junto às pilhas (falha do playtest) explicitamente.
    assert.equal(nearestStockPoint(
      { x: point.x - 2.5, z: point.z + 3.4 })?.id, point.id);
    assert.equal(nearestStockPoint(
      { x: point.x, z: point.z + 4.4 })?.id, point.id);
  }
});

test("v28 marcador fora do reset e poste vertical", async () => {
  const { clampObjectivePosition } = await import("../src/ui/UIManager.js");
  // Portrait 393x852: pill (~180px) nunca sob a coluna de botões
  // da direita (x >= 393-68) nem sob o menu inferior.
  for (const screen of [{ x: 393, y: 852 }, { x: 0, y: 852 },
      { x: 393, y: 0 }, { x: 200, y: 500 }]) {
    const { x, y } = clampObjectivePosition(screen, 393, 852);
    assert.ok(x + 90 <= 393 - 68 + 1, `pill fora do reset: x=${x}`);
    assert.ok(x - 90 >= 68 - 1, `pill fora do joystick: x=${x}`);
    assert.ok(y <= 852 - 430 + 1, `pill acima dos botões: y=${y}`);
    assert.ok(y >= 150, "pill abaixo do HUD");
  }
  // Landscape 852x393.
  const land = clampObjectivePosition({ x: 852, y: 393 }, 852, 393);
  assert.ok(land.x + 90 <= 852 - 68, "landscape fora dos botões");
  assert.ok(land.y <= 393 - 190 + 1, "landscape acima do menu");
  // Poste leste/sul: geometria vertical (sem rotação) e base larga.
  const props = readFileSync(join(root, "src/world/Props.js"), "utf8");
  assert.ok(props.includes("CylinderGeometry(.14,.18,3.6,10)"),
    "poste grosso vertical");
  assert.ok(!/poste[^;]*rotation/.test(props), "poste sem inclinação");
});

test("v29 equipe visível no quadro retrato + poste livre do carro", async () => {
  // Regressão do defeito v26-v28: rigs existiam mas os postos sudoeste
  // ficavam fora do quadro. Projeção pura replicando a câmera real
  // (retrato fov 40, zoom 27*0.88, offset y/z do CameraController).
  const { maintainerPost } = await import("../src/gameplay/MaintenanceSystem.js");
  const { staffPost, StaffAgents } = await import("../src/gameplay/StaffSystem.js");
  const { CAR_SPOTS, POLE_SPOTS } = await import("../src/world/Collision.js");
  const project = (player, pt) => {
    const zoom = 27 * 0.88;
    const cam = { x: player.x, y: zoom * 0.72, z: player.z + zoom * 0.82 };
    const fwd = norm3(player.x - cam.x, 1 - cam.y, player.z - cam.z);
    const right = norm3(fwd.z, 0, -fwd.x); // cross(fwd, up) normalizado (y=0)
    const up = cross3(right, fwd);
    const d = { x: pt.x - cam.x, y: 1.2 - cam.y, z: pt.z - cam.z };
    const cz = dot3(d, fwd), cx = dot3(d, right), cy = dot3(d, up);
    const tanF = Math.tan(40 * Math.PI / 360), aspect = 390 / 844;
    return { x: cx / (cz * tanF * aspect), y: cy / (cz * tanF), cz };
  };
  const norm3 = (x, y, z) => { const l = Math.hypot(x, y, z); return { x: x / l, y: y / l, z: z / l }; };
  const cross3 = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  const dot3 = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const inFrame = ndc => ndc.cz > 0 && Math.abs(ndc.x) <= 0.95 && Math.abs(ndc.y) <= 0.95;
  const world = new CollisionWorld();
  // Os 3 manutentores no quadro do corredor de produção (dentro do galpão).
  for (let i = 0; i < 3; i++) {
    const post = maintainerPost(i);
    assert.ok(Math.abs(post.x) <= 6.25 && post.z === -1.6, "posto central norte");
    assert.ok(inFrame(project({ x: 0, z: 7 }, post)),
      `manutentor ${i} no quadro da produção: ${JSON.stringify(project({ x: 0, z: 7 }, post))}`);
    assert.ok(!collides(post.x, post.z, 0.45, world.all), "posto livre");
  }
  // Staff visível de onde o jogador trabalha (sul do depósito/expedição).
  assert.ok(inFrame(project({ x: -10.8, z: 7.5 }, staffPost("logistics"))), "operador no quadro do depósito");
  assert.ok(inFrame(project({ x: 10.8, z: 8.5 }, staffPost("shipper"))), "expedidor no quadro da expedição");
  for (const role of ["logistics", "shipper"]) {
    const post = staffPost(role);
    assert.ok(!collides(post.x, post.z, 0.45, world.all), `posto ${role} livre`);
  }
  // Operador sai do posto novo, chega ao depósito e compra (caminho real).
  const agents = new StaffAgents();
  let bought = 0;
  const production = {
    state: { staff: [{ id: "logistics-1", role: "logistics" }], components: 0 },
    getAutomationConfig: () => ({ minComponents: 200, maxBudgetPerBuy: 900, contractPriority: false }),
    operatorBuyRound: () => { bought++; production.state.components = 300; return { ok: true, lots: 3, spent: 900 }; },
    ui: {}
  };
  for (let i = 0; i < 60 * 20 && !bought; i++) agents.update(1 / 60, production, world);
  assert.equal(bought, 1, "operador chegou e comprou a partir do posto central");
  // Poste leste livre: nenhum carro sobreposto a poste.
  for (const poleX of POLE_SPOTS) for (const carX of CAR_SPOTS) {
    assert.ok(Math.abs(poleX - carX) > 2.2, `poste ${poleX} longe do carro ${carX}`);
  }
});

// ---------- v30: operador não drena (histerese + rota A*) ----------
test("v30 operador cenário ao vivo: mínimo 200/orçamento 900 não compra acima do mínimo nem drena", () => {
  const { save, production: p, events } = automationGame();
  save.state.buildings = [{ id: "starter-1", type: "starter", level: 1, automated: true, condition: 100 }];
  save.state.money = 100000;
  save.state.components = 0;
  save.state.finished = 0;
  p.setAutomationConfig({ minComponents: 200, maxBudgetPerBuy: 900 });
  p.hireStaff("logistics");
  const collision = new CollisionWorld();
  const agents = new StaffAgents();
  const buySnapshots = [];
  let seenBuys = 0;
  let maxComponents = 0;
  // 5 min de jogo a 60 fps, produção consumindo (starter 90/min).
  for (let i = 0; i < 60 * 300; i++) {
    const before = save.state.components;
    p.update(1 / 60);
    agents.update(1 / 60, p, collision);
    maxComponents = Math.max(maxComponents, save.state.components);
    const buys = events.filter(e => e.kind === "operator-buy");
    if (buys.length > seenBuys) {
      seenBuys = buys.length;
      const agent = [...agents.agents.values()][0];
      buySnapshots.push({
        before, after: save.state.components,
        lots: buys[buys.length - 1].lots,
        spent: buys[buys.length - 1].spent,
        agentPos: { ...agent.pos }
      });
    }
  }
  assert.ok(buySnapshots.length >= 2, `operador repôs mais de uma vez (${buySnapshots.length})`);
  for (const b of buySnapshots) {
    assert.ok(b.before < 200, `só compra abaixo do mínimo (antes=${Math.floor(b.before)})`);
    assert.ok(b.spent <= 900, "rodada dentro do orçamento");
    // Compra só ao chegar ao depósito (ponto de trabalho -10.8, 6.8).
    assert.ok(Math.hypot(b.agentPos.x - (-10.8), b.agentPos.z - 6.8) <= 0.7,
      `compra junto ao depósito: ${JSON.stringify(b.agentPos)}`);
  }
  assert.ok(maxComponents < 400, `estoque não dispara (máx ${Math.floor(maxComponents)})`);
  // Gasto total limitado ao consumo + estoque final (sem dreno):
  // produzido em 5 min ~450 un; compras ≤ produzido + mínimo + lote.
  const spentTotal = save.state.automationStats.autoBuySpentTotal;
  assert.ok(spentTotal <= (save.state.finished + 300) * 3 + 900,
    `gasto ${spentTotal} compatível com consumo (finished=${Math.floor(save.state.finished)})`);
  assert.ok(save.state.components > 0, "estoque não zerou: operador chegou nas reposições seguintes");
});

test("v30 histerese: atingiu o mínimo, não recompra ao cair 1 unidade; só abaixo de mínimo-lote", () => {
  const { save, production: p, events } = automationGame();
  save.state.money = 100000;
  save.state.components = 0;
  p.setAutomationConfig({ minComponents: 200, maxBudgetPerBuy: 900 });
  p.hireStaff("logistics");
  const collision = new CollisionWorld();
  const agents = new StaffAgents();
  const run = seconds => {
    for (let i = 0; i < 60 * seconds; i++) agents.update(1 / 60, p, collision);
  };
  run(30);
  assert.ok(save.state.components >= 200, "primeira rodada atingiu o mínimo");
  const buysAfterFirst = events.filter(e => e.kind === "operator-buy").length;
  // Cai para 150 (abaixo do mínimo, acima do rearme 100): NÃO compra.
  save.state.components = 150;
  run(30);
  assert.equal(events.filter(e => e.kind === "operator-buy").length, buysAfterFirst,
    "sem recompra entre rearme e mínimo");
  assert.equal(save.state.components, 150, "estoque intacto sem compra");
  // Cai abaixo do rearme: nova rodada compra até o mínimo.
  save.state.components = 90;
  run(30);
  assert.ok(events.filter(e => e.kind === "operator-buy").length > buysAfterFirst,
    "nova rodada abaixo do rearme");
  assert.ok(save.state.components >= 200, "repôs até o mínimo de novo");
});

test("v30 orçamento esgotado aguarda sem gastar de novo até mudar a config", () => {
  const { save, production: p, events } = automationGame();
  save.state.money = 100000;
  save.state.components = 0;
  // Mínimo 1000, orçamento 300 = 1 lote por rodada.
  p.setAutomationConfig({ minComponents: 1000, maxBudgetPerBuy: 300 });
  p.hireStaff("logistics");
  const collision = new CollisionWorld();
  const agents = new StaffAgents();
  for (let i = 0; i < 60 * 120; i++) agents.update(1 / 60, p, collision);
  assert.equal(save.state.components, 100, "só 1 lote: orçamento da rodada respeitado");
  assert.equal(save.state.automationStats.autoBuySpentTotal, 300, "não drenou em rodadas repetidas");
  assert.equal(events.filter(e => e.kind === "operator-buy").length, 1, "uma única rodada");
  // Mudar a config destrava uma nova rodada.
  p.setAutomationConfig({ maxBudgetPerBuy: 900 });
  for (let i = 0; i < 60 * 60; i++) agents.update(1 / 60, p, collision);
  assert.ok(save.state.components > 100, "retomou após mudar o orçamento");
});


// ---------- v31: galpão completo + cutaway + personagens + qualidade + demo ----------
test("v31 A layout: tudo dentro do galpão, pátio só entrada/estacionamento", async () => {
  const { HALL, SPAWN_POINT, isInsideHall, CAR_SPOTS } =
    await import("../src/world/Collision.js");
  const { maintainerPost } = await import("../src/gameplay/MaintenanceSystem.js");
  const { staffPost, staffWorkPoint } = await import("../src/gameplay/StaffSystem.js");
  // 16 baias (base + expansão máxima) dentro do galpão.
  for (let i = 0; i < 16; i++) {
    const bay = bayPosition(i);
    assert.ok(isInsideHall(bay, 1.2), `baia ${i} dentro: ${JSON.stringify(bay)}`);
  }
  for (const [label, pt] of [
    ["spawn", SPAWN_POINT], ["depósito", DEPOT_POINT],
    ["expedição", SHIPPING_POINT], ["Fernanda", FERNANDA_POS],
    ["operador posto", staffPost("logistics")],
    ["expedidor posto", staffPost("shipper")],
    ["operador trabalho", staffWorkPoint("logistics")],
    ["expedidor trabalho", staffWorkPoint("shipper")]
  ]) {
    assert.ok(isInsideHall(pt), `${label} dentro do galpão`);
  }
  for (let i = 0; i < 6; i++) {
    assert.ok(isInsideHall(maintainerPost(i)), `manutentor ${i} dentro`);
  }
  // Pátio externo: carros fora do galpão (sul).
  for (const x of CAR_SPOTS) {
    assert.ok(!isInsideHall({ x, z: 20 }), "carro no pátio externo");
  }
});

test("v31 A rotas A*: spawn→estações/depósito/expedição/Fernanda/pátio sem colisão", async () => {
  const { SPAWN_POINT, findPath } = await import("../src/world/Collision.js");
  const { maintainerPost } = await import("../src/gameplay/MaintenanceSystem.js");
  const { staffPost, staffWorkPoint } = await import("../src/gameplay/StaffSystem.js");
  const world = new CollisionWorld();
  world.setStations(Array.from({ length: 16 }, () => ({ type: "starter" })));
  const assertRoute = (from, to, radius, label) => {
    const path = findPath(world.all, from, to, radius);
    assert.ok(path.length > 0, `rota ${label} existe`);
    for (const pt of path) {
      assert.ok(!collides(pt.x, pt.z, radius - 0.02, world.all),
        `waypoint livre ${label}: ${JSON.stringify(pt)}`);
    }
    return path;
  };
  // Spawn (entrada) até um ponto de reparo de cada estação (mesmos
  // 4 candidatos N/S/L/O que os manutentores usam).
  for (let i = 0; i < 16; i++) {
    const bay = bayPosition(i);
    const candidates = [
      { x: bay.x, z: bay.z + 1.9 }, { x: bay.x, z: bay.z - 1.9 },
      { x: bay.x + 1.9, z: bay.z }, { x: bay.x - 1.9, z: bay.z }
    ];
    const reachable = candidates.some(goal =>
      findPath(world.all, SPAWN_POINT, goal, PLAYER_RADIUS).length > 0);
    assert.ok(reachable, `spawn alcança a estação ${i} para reparo`);
  }
  assertRoute(SPAWN_POINT, { x: DEPOT_POINT.x, z: DEPOT_POINT.z + 2.6 },
    PLAYER_RADIUS, "spawn→depósito");
  assertRoute(SPAWN_POINT, { x: SHIPPING_POINT.x, z: SHIPPING_POINT.z + 2.6 },
    PLAYER_RADIUS, "spawn→expedição");
  assertRoute(SPAWN_POINT, { x: FERNANDA_POS.x, z: FERNANDA_POS.z + 1.8 },
    PLAYER_RADIUS, "spawn→Fernanda");
  assert.ok(isNearFernanda({ x: FERNANDA_POS.x, z: FERNANDA_POS.z + 1.8 }),
    "Fernanda alcançável com balão/botão");
  assertRoute(SPAWN_POINT, { x: 0, z: 19.5 }, PLAYER_RADIUS, "spawn→pátio (porta)");
  // Funcionários: postos livres e rotas de trabalho no novo layout.
  for (const role of ["logistics", "shipper"]) {
    const post = staffPost(role);
    assert.ok(!collides(post.x, post.z, 0.45, world.all), `posto ${role} livre`);
    assertRoute(post, staffWorkPoint(role), 0.55, `${role} posto→trabalho`);
  }
  for (let i = 0; i < 6; i++) {
    const post = maintainerPost(i);
    assert.ok(!collides(post.x, post.z, 0.45, world.all), `posto manutentor ${i} livre`);
    const bay = bayPosition(15 - i);
    const candidates = [
      { x: bay.x, z: bay.z + 1.9 }, { x: bay.x, z: bay.z - 1.9 },
      { x: bay.x + 1.9, z: bay.z }, { x: bay.x - 1.9, z: bay.z }
    ];
    assert.ok(candidates.some(goal =>
      findPath(world.all, post, goal, 0.4).length > 0),
      `manutentor ${i} alcança estação para reparo`);
  }
  // Corredores principais transitáveis em linha reta (sul e norte).
  // v32: x=-20/z=14,35 é a folha de vidro aberta da porta de
  // pedestres (obstáculo visual real, ganhou collider) — a passagem
  // do corredor é a leste da folha (x=-19,4) ou ao norte da ponta.
  assert.ok(!collides(-19.4, 14.35, PLAYER_RADIUS, world.all),
    "corredor sul livre a leste da folha da porta");
  for (let x = -18; x <= 12; x += 2) {
    assert.ok(!collides(x, 14.35, PLAYER_RADIUS, world.all),
      `corredor sul livre em x=${x}`);
    assert.ok(!collides(x, -5.15, PLAYER_RADIUS, world.all) ||
      Math.abs(x - FERNANDA_POS.x) < 1.2,
      `corredor norte livre em x=${x}`);
  }
});

test("v31 B cutaway: estados por posição, histerese e transição suave", async () => {
  const { cutawayTarget, fadeToward, initialCutawayInside, CUTAWAY } =
    await import("../src/world/Cutaway.js");
  const { HALL, SPAWN_POINT } = await import("../src/world/Collision.js");
  assert.equal(initialCutawayInside(SPAWN_POINT), true, "spawn dentro");
  // Dentro: teto oculto, parede sul translúcida, luz interna acesa.
  const inside = cutawayTarget(SPAWN_POINT, { x: 0, z: 33 }, true);
  assert.equal(inside.active, true);
  assert.equal(inside.roofOpacity, 0);
  assert.equal(inside.southOpacity, CUTAWAY.insideSouthOpacity);
  assert.equal(inside.interiorLights, 1);
  // Fora (pátio): fachada e teto inteiros.
  const outside = cutawayTarget({ x: 0, z: 19.5 }, { x: 0, z: 38 }, false);
  assert.equal(outside.active, false);
  assert.equal(outside.roofOpacity, 1);
  assert.equal(outside.southOpacity, 1);
  // Histerese na soleira: estado anterior se mantém (sem piscar).
  const soleira = { x: 0, z: HALL.maxZ + 0.3 };
  assert.equal(cutawayTarget(soleira, null, true).inside, true);
  assert.equal(cutawayTarget(soleira, null, false).inside, false);
  // Câmera dentro do galpão também ativa o cutaway.
  assert.equal(
    cutawayTarget({ x: 0, z: 14.8 }, { x: 0, z: 10 }, false).active, true);
  // Transição suave: monotônica, sem ultrapassar o alvo.
  let opacity = 1;
  for (let i = 0; i < 30; i++) {
    const next = fadeToward(opacity, CUTAWAY.insideSouthOpacity, 1 / 60);
    assert.ok(next <= opacity && next >= CUTAWAY.insideSouthOpacity);
    opacity = next;
  }
  assert.ok(Math.abs(opacity - CUTAWAY.insideSouthOpacity) < 0.05,
    "converge sem salto");
});

test("v31 B paredes/portas: colisão = visual, sem parede nem abertura invisível", async () => {
  const { HALL, HALL_DOORS, hallSouthWallSegments } =
    await import("../src/world/Collision.js");
  const world = new CollisionWorld();
  // Cada porta: atravessa do pátio para dentro pelo centro do vão.
  for (const door of HALL_DOORS) {
    const pos = { x: door.x, z: HALL.maxZ + 2.2 };
    for (let i = 0; i < 100; i++) world.move(pos, 0, -0.05);
    assert.ok(pos.z < HALL.maxZ - 1,
      `porta ${door.id} transitável: z=${pos.z}`);
    assert.equal(collides(pos.x, pos.z, PLAYER_RADIUS, world.all), false);
  }
  // Segmento sólido da parede sul bloqueia (não atravessa nem clipa).
  for (const seg of hallSouthWallSegments()) {
    const midX = (seg.minX + seg.maxX) / 2;
    if (seg.maxX - seg.minX < 1.6) continue;
    const pos = { x: midX, z: HALL.maxZ + 2.2 };
    for (let i = 0; i < 100; i++) world.move(pos, 0, -0.05);
    assert.ok(pos.z >= HALL.maxZ + PLAYER_RADIUS - 1e-6,
      `segmento sul bloqueia em x=${midX}: z=${pos.z}`);
  }
  // Amostragem da linha da parede sul: todo ponto é segmento sólido
  // OU vão de porta (nada invisível dos dois lados).
  for (let x = HALL.minX + 0.3; x < HALL.maxX; x += 0.37) {
    const inDoor = HALL_DOORS.some(d => Math.abs(x - d.x) <= d.width / 2);
    const inWall = hallSouthWallSegments()
      .some(seg => x >= seg.minX && x <= seg.maxX);
    assert.ok(inDoor !== inWall,
      `parede sul coerente em x=${x.toFixed(2)}`);
  }
  // Divisória do escritório: bloqueia fora da porta, passa pela porta.
  const blocked = { x: -20, z: -5.2 };
  for (let i = 0; i < 80; i++) world.move(blocked, 0, -0.05);
  assert.ok(blocked.z > -6.0, `divisória bloqueia: z=${blocked.z}`);
  // Rota A* do corredor para dentro do escritório pela porta da
  // divisória (contornando a Fernanda, corpo sólido em -17.5,-4.2).
  const { findPath } = await import("../src/world/Collision.js");
  const officePath = findPath(world.all, { x: -14, z: -5 },
    { x: -20, z: -7.9 }, PLAYER_RADIUS);
  assert.ok(officePath.length > 0, "porta do escritório transitável (A*)");
  assert.ok(officePath.some(pt => pt.z < -6.2 && pt.x > -18.6 && pt.x < -16.4),
    "rota cruza o vão da porta, não a divisória");
  for (const pt of officePath) {
    assert.ok(!collides(pt.x, pt.z, PLAYER_RADIUS - 0.02, world.all),
      `waypoint escritório livre: ${JSON.stringify(pt)}`);
  }
});

test("v31 C personagens premium: geometria, texturas canvas e bounds", async () => {
  const { fakeTHREE } = await import("./scene-estimate.mjs");
  const { makeMaterials } = await import("../src/rendering/Materials.js");
  const { createRig, SIDNEY_BOUNDS } = await import("../src/characters/CharacterRig.js");
  const { Ravena, RAVENA_SIZE } = await import("../src/characters/Ravena.js");
  const { buildWorkerRig, WORKER_BOUNDS } = await import("../src/characters/Staff.js");
  // Canvas falso: registra que as texturas são desenhadas de verdade.
  let drawCalls = 0;
  const ctx = new Proxy({}, {
    get: (_, prop) => {
      if (prop === "canvas") return {};
      return (...args) => { drawCalls++; void args; };
    },
    set: () => true
  });
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      width: 0, height: 0, getContext: () => ctx
    })
  };
  try {
    const T = fakeTHREE();
    const countMeshes = root => {
      let n = 0;
      root.traverse(o => { if (o.geometry) n++; });
      return n;
    };
    // Sidney: rosto/capacete/colete/mãos/botas + textura.
    const sidney = createRig(T);
    for (const name of ["rosto-textura", "capacete-casco", "capacete-aba",
      "colete-painel", "colete-faixa-refletiva", "cabelo-volume",
      "nariz", "mao-dedo", "bota-solado", "camisa-colete-textura"]) {
      assert.ok(sidney.userData.detailNames.includes(name),
        `Sidney tem ${name}`);
    }
    assert.ok(sidney.userData.detailCount >= 55,
      `Sidney detalhado: ${sidney.userData.detailCount} peças`);
    assert.ok(countMeshes(sidney) <= 12,
      `Sidney fundido: ${countMeshes(sidney)} meshes`);
    assert.deepEqual(sidney.userData.bounds, SIDNEY_BOUNDS);
    let textured = 0;
    sidney.traverse(o => { if (o.material?.map) textured++; });
    assert.ok(textured >= 2, "Sidney com texturas canvas (rosto+camisa)");

    // Fernanda: kimono floral texturizado, óculos com lentes, cabelo.
    const scene = new T.Group();
    const fernanda = new Fernanda(T,
      { scene, add: o => scene.add(o) }, makeMaterials(T));
    fernanda.build();
    for (const name of ["kimono-painel-floral", "kimono-manga-floral",
      "rosto-textura", "oculos-armacao", "cabelo-onda",
      "mecha-loira-frontal", "top-vermelho", "cargo-bolso", "mao-dedo"]) {
      assert.ok(fernanda.detailNames.includes(name), `Fernanda tem ${name}`);
    }
    assert.equal(fernanda.glassesCount, 2, "duas lentes");
    let kimonoTextured = 0, lenses = 0;
    fernanda.root.traverse(o => {
      if (o.material?.map) kimonoTextured++;
      if (o.name === "glasses") {
        lenses++;
        assert.ok(o.material.transparent && o.material.opacity < 0.5,
          "lente translúcida");
      }
    });
    assert.ok(kimonoTextured >= 2, "kimono/rosto com textura canvas");
    assert.equal(lenses, 2);
    assert.ok(fernanda.detailMeshCount >= 55,
      `Fernanda detalhada: ${fernanda.detailMeshCount} peças`);

    // Ravena musculosa com focinho/orelhas/patas/cauda/peito branco.
    const ravena = new Ravena(T, { scene, add: o => scene.add(o) }).build();
    for (const name of ["peito-branco", "ombro-musculoso", "anca-musculosa",
      "mandibula-branca", "orelha-interna", "pata-dedo",
      "cauda-ponta-branca", "narina"]) {
      assert.ok(ravena.detailNames.includes(name), `Ravena tem ${name}`);
    }
    assert.ok(RAVENA_SIZE.height < 1.1 && RAVENA_SIZE.length < 1.75,
      "escala de cachorro mantida");
    assert.ok(countMeshes(ravena.root) <= 10,
      `Ravena fundida: ${countMeshes(ravena.root)} meshes`);

    // Funcionário: rosto/crachá/capacete/mãos/bota, 5 meshes fundidos.
    const worker = buildWorkerRig(T, { color: 0x1fa37a, prop: "toolbox" });
    for (const name of ["olho", "sobrancelha", "nariz", "boca", "cracha",
      "capacete-casco", "capacete-aba", "faixa-refletiva", "mao",
      "bota", "caixa-ferramentas"]) {
      assert.ok(worker.root.userData.detailNames.includes(name),
        `funcionário tem ${name}`);
    }
    assert.equal(countMeshes(worker.root), 5, "funcionário em 5 meshes");
    assert.deepEqual(worker.root.userData.bounds, WORKER_BOUNDS);
    assert.ok(drawCalls > 40, `canvas desenhado de verdade: ${drawCalls} chamadas`);
  } finally {
    globalThis.document = prevDoc;
  }
});

test("v31 D qualidade adaptativa: histerese, sem oscilar, piso e teto", async () => {
  const { AdaptiveQuality } = await import("../src/rendering/AdaptiveQuality.js");
  const run = (aq, fps, seconds, startAt) => {
    const frameMs = 1000 / fps;
    let now = startAt;
    const changes = [];
    for (let t = 0; t < seconds * 1000; t += frameMs) {
      now += frameMs;
      aq.feed(frameMs, now);
      if (aq.changed) changes.push({ at: now, level: aq.level.id });
    }
    return { now, changes };
  };
  // Alta estável a 60 FPS: nunca reduz; pixelRatio limitado pelo aparelho.
  const aq = new AdaptiveQuality({ devicePixelRatio: 3 });
  assert.equal(aq.level.id, "alta");
  assert.equal(aq.pixelRatio, 2);
  let r = run(aq, 60, 12, 0);
  assert.equal(aq.level.id, "alta");
  assert.equal(r.changes.length, 0);
  // Queda isolada (poucos frames ruins numa janela boa): não reduz.
  for (let i = 0; i < 3; i++) aq.feed(120, r.now += 120);
  r = run(aq, 60, 6, r.now);
  assert.equal(aq.level.id, "alta", "queda isolada não reduz");
  // Queda sustentada a 40 FPS: reduz um degrau por vez, com cooldown.
  r = run(aq, 40, 16, r.now);
  assert.ok(["media", "baixa"].includes(aq.level.id),
    `reduziu sob carga sustentada: ${aq.level.id}`);
  assert.ok(r.changes.length <= 2, "sem oscilar: poucas trocas");
  for (let i = 1; i < r.changes.length; i++) {
    assert.ok(r.changes[i].at - r.changes[i - 1].at >= 7000,
      "cooldown entre trocas");
  }
  // Alternando janela ruim/boa: histerese segura o nível.
  const levelBefore = aq.level.id;
  let now = r.now;
  for (let i = 0; i < 4; i++) {
    now = run(aq, 40, 2.1, now).now;
    now = run(aq, 60, 2.1, now).now;
  }
  assert.equal(aq.level.id, levelBefore, "alternância não oscila");
  // Recuperação sustentada a 60: sobe de volta, um degrau por vez.
  r = run(aq, 60, 40, now);
  assert.equal(aq.level.id, "alta", "recupera para a alta com folga");
  // Piso severo (<30 FPS sustentado): chega à contingência e para nela.
  const aq2 = new AdaptiveQuality({ devicePixelRatio: 2 });
  run(aq2, 24, 60, 0);
  assert.equal(aq2.level.id, "contingencia");
  assert.equal(aq2.pixelRatio, 1);
  assert.equal(aq2.level.shadows, false,
    "contingência desliga sombra antes de destruir personagens");
  // Aparelho com DPR 1.5 nunca passa de 1.5 nem na alta.
  const aq3 = new AdaptiveQuality({ devicePixelRatio: 1.5 });
  assert.equal(aq3.pixelRatio, 1.5);
});

test("v31 demo: save completo de vitrine (16 estações, equipe, P&D, tudo)", async () => {
  const { buildDemoState, isDemoRequest } = await import("../src/save/DemoSave.js");
  assert.equal(isDemoRequest("?demo=completo"), true);
  assert.equal(isDemoRequest("?debug=perf"), false);
  assert.equal(isDemoRequest(""), false);
  const demo = buildDemoState(1700000000000);
  assert.equal(demo.version, 10, "schema v10, sem campo novo");
  assert.equal(demo.buildings.length, 16, "todas as baias construídas");
  assert.ok(demo.buildings.every(b => b.automated), "todas automatizadas");
  assert.equal(demo.expansion, 2, "expansão máxima");
  assert.deepEqual(demo.research, { efficiency: 3, logistics: 3, quality: 3 },
    "P&D no máximo");
  assert.equal(demo.maintainers.length, 6, "manutentores das 3 especialidades ×2");
  assert.deepEqual(
    [...new Set(demo.maintainers.map(m => m.specialty))].sort(),
    ["electrical", "mechanical", "programming"]);
  assert.deepEqual(demo.staff.map(s => s.role).sort(),
    ["logistics", "shipper"], "operador + expedidor");
  assert.ok(demo.money >= 1000000, "saldo alto");
  assert.equal(demo.components, 7000, "componentes cheios (capacidade máxima)");
  assert.ok(demo.finished >= 2000, "acabados cheios");
  assert.ok(demo.reputation >= 800, "reputação alta");
  assert.equal(demo.campaign?.id, "national", "campanha nacional ativa");
  assert.ok(demo.contracts.active, "contrato ativo");
  assert.equal(demo.missionsDone.length, 8, "missões concluídas");
  assert.equal(demo.tutorialWelcomeSeen, true, "sem tutorial na vitrine");
  // Idempotente no schema (demo é um save válido).
  assert.deepEqual(normalizeSave(demo), demo);
});

test("v31 demo segura: nunca grava por cima e sair restaura byte a byte", async () => {
  const { buildDemoState } = await import("../src/save/DemoSave.js");
  const storage = fakeStorage();
  // Save real pré-existente (principal + backup).
  const real = normalizeSave({
    version: 10, money: 8565, machineBuilt: true, produced: 400,
    ordersDelivered: 1, components: 0, finished: 125,
    buildings: [{ id: "starter-1", type: "starter", level: 1, automated: true, condition: 90, faultType: null, faultCount: 0 }],
    missionsDone: ["build-first-station"], tutorialWelcomeSeen: true
  });
  const realRaw = JSON.stringify(real);
  const backupRaw = JSON.stringify({ ...real, money: 8000 });
  storage.setItem("fernanda-care-save-v1", realRaw);
  storage.setItem("fernanda-care-save-v1-backup", backupRaw);
  const save = new SaveManager({ storage, now: () => 1700000000000 });
  save.load();
  const stateBefore = structuredClone(save.state);
  save.markDirty(); // progresso real sujo pendente ao entrar na demo
  assert.equal(save.enterDemo(buildDemoState(1700000000000)), true);
  assert.equal(save.demo, true);
  assert.equal(save.state.buildings.length, 16, "vitrine carregada");
  // Mexe na demo de todos os jeitos que normalmente persistem.
  save.state.money = 1;
  save.state.buildings = [];
  save.markDirty();
  save.write(true);
  save.flush();
  save.reset();
  let autosaveCb = null;
  save.startAutosave(1000, {
    setInterval: cb => { autosaveCb = cb; return 1; },
    clearInterval: () => {}
  });
  save.markDirty();
  autosaveCb?.();
  save.stopAutosave({ clearInterval: () => {} });
  // Storage intocado, byte a byte.
  assert.equal(storage.getItem("fernanda-care-save-v1"), realRaw,
    "save principal byte a byte intacto");
  assert.equal(storage.getItem("fernanda-care-save-v1-backup"), backupRaw,
    "backup byte a byte intacto");
  // Sair restaura o estado real exato (inclusive o dirty pendente).
  assert.equal(save.exitDemo(), true);
  assert.equal(save.demo, false);
  assert.deepEqual(save.state, stateBefore, "estado real restaurado");
  assert.equal(save.dirty, true, "dirty real preservado");
  // E o autosave volta a gravar o progresso real normalmente.
  save.flush();
  assert.notEqual(storage.getItem("fernanda-care-save-v1"), realRaw);
  assert.equal(JSON.parse(storage.getItem("fernanda-care-save-v1")).money, 8565);
  // UI/Game ligam a demo (botão em Configurações + banner + link).
  const ui = readFileSync(join(root, "src/ui/UIManager.js"), "utf8");
  assert.ok(ui.includes("Ver fábrica completa (demo)"), "botão em Configurações");
  assert.ok(ui.includes("Modo demo — seu progresso real está guardado"),
    "banner da demo");
  assert.ok(ui.includes("Sair da demo"), "botão sair da demo");
  const game = readFileSync(join(root, "src/core/Game.js"), "utf8");
  assert.ok(game.includes("isDemoRequest") && game.includes("enterDemo"),
    "link ?demo=completo ligado no Game");
});

test("v31 cena estimada: galpão + personagens premium dentro do guardrail", async () => {
  const { estimateScene } = await import("./scene-estimate.mjs");
  const { SCENE_GUARDRAILS } = await import("../src/config/qualityConfig.js");
  const { total, layers } = await estimateScene(root, { stations: 16 });
  console.log(`  [cena v31 16 estações + equipe completa] meshes=${total.meshes} tri=${total.triangles} shadowCasters=${total.shadowCasters}`);
  for (const [name, layer] of Object.entries(layers)) {
    console.log(`    ${name}: meshes=${layer.meshes} tri=${layer.triangles}`);
  }
  assert.ok(total.meshes < SCENE_GUARDRAILS.maxDrawCalls,
    `meshes ${total.meshes} < ${SCENE_GUARDRAILS.maxDrawCalls}`);
  assert.ok(total.triangles < SCENE_GUARDRAILS.maxTriangles,
    `triângulos ${total.triangles} < ${SCENE_GUARDRAILS.maxTriangles}`);
});

// ---------- v32 corretiva: clip na parede + banner demo sobre painel ----------
test("v32 P0 paredes: corpo visual (0,68) nunca atravessa a geometria", async () => {
  const { PLAYER_VISUAL_RADIUS, WALL_CLEARANCE } =
    await import("../src/world/Collision.js");
  assert.ok(PLAYER_VISUAL_RADIUS > PLAYER_RADIUS,
    "rig premium maior que o raio de colisão (causa raiz v31)");
  assert.ok(Math.abs(WALL_CLEARANCE -
    (PLAYER_VISUAL_RADIUS - PLAYER_RADIUS)) < 1e-9);
  const world = new CollisionWorld();
  // Caixas VISUAIS abaixo da cabeça (Factory.js/Fernanda.js/Props.js):
  // painel + pilastra + rodapé + faixa/vidro. O centro nunca pode
  // chegar a menos de PLAYER_VISUAL_RADIUS delas, em nenhum frame.
  const VIS = [
    ["galpao-oeste", -22.275, -21.67, -13.25, 15.75],
    ["galpao-leste", 13.67, 14.275, -13.25, 15.75],
    ["galpao-norte", -22.25, 14.25, -13.275, -12.67],
    ["galpao-sul", -22, 14, 15.305, 15.855],
    ["esc-oeste", -21.3, -20.98, -10.85, -5.95],
    ["esc-leste", -14.08, -13.7, -10.85, -5.95],
    ["esc-fundo", -21.3, -13.7, -10.8, -10.38],
    ["esc-divisoria-oeste", -21.3, -18.4, -6.11, -5.89],
    ["esc-divisoria-leste", -16.6, -13.7, -6.11, -5.89],
    ["cerca-sul", -28, 28, 23.9, 24.1],
    ["cerca-oeste", -28.1, -27.9, -28, 24]
  ];
  const distTo = (p, b) => Math.hypot(
    Math.max(b[1] - p.x, 0, p.x - b[2]),
    Math.max(b[3] - p.z, 0, p.z - b[4]));
  // Frontal, lateral (deslize encostado) e diagonal, dentro e fora,
  // cantos inclusive — especialmente a parede oeste do playtest.
  const cases = [
    ["oeste frontal", { x: -19, z: 0 }, [-0.05, 0]],
    ["oeste diagonal NO", { x: -19, z: 2 }, [-0.035, -0.035]],
    ["oeste diagonal SO", { x: -20.5, z: -2 }, [-0.035, 0.035]],
    ["oeste por fora", { x: -25, z: 0 }, [0.05, 0]],
    ["norte frontal", { x: -8, z: -9 }, [0, -0.05]],
    ["norte diagonal NE", { x: -8, z: -9 }, [0.035, -0.035]],
    ["norte por fora", { x: -8, z: -16 }, [0, 0.05]],
    ["leste frontal", { x: 11, z: 0 }, [0.05, 0]],
    ["leste diagonal SE", { x: 11, z: -2 }, [0.035, 0.035]],
    ["sul por dentro", { x: -8, z: 12 }, [0, 0.05]],
    ["sul fachada", { x: -8, z: 18 }, [0, -0.05]],
    ["sul fachada diagonal", { x: -9, z: 18 }, [0.035, -0.035]],
    ["escritorio oeste", { x: -19, z: -8.4 }, [-0.05, 0]],
    ["escritorio leste", { x: -16, z: -8.4 }, [0.05, 0]],
    ["escritorio fundo", { x: -20, z: -7 }, [0, -0.05]],
    ["divisoria sul->norte", { x: -20, z: -4 }, [0, -0.05]],
    ["divisoria norte->sul", { x: -20, z: -7.5 }, [0, 0.05]],
    ["canto NO escritorio", { x: -19, z: -10 }, [-0.035, -0.035]],
    ["canto SO galpao", { x: -19, z: 12 }, [-0.035, 0.035]],
    ["cerca sul", { x: -24, z: 21 }, [0, 0.05]],
    ["cerca oeste", { x: -25, z: 20 }, [-0.05, 0]]
  ];
  for (const [name, start, d] of cases) {
    const pos = { ...start };
    for (let i = 0; i < 300; i++) {
      world.move(pos, d[0], d[1]);
      for (const box of VIS) {
        // Sul do galpão tem vãos de porta: caixa visual contínua só
        // vale fora dos vãos (casos sul usam x de segmento sólido).
        assert.ok(distTo(pos, box) >= PLAYER_VISUAL_RADIUS - 0.011,
          `${name}: clip em ${box[0]} pos=${pos.x.toFixed(2)},${pos.z.toFixed(2)} dist=${distTo(pos, box).toFixed(3)}`);
      }
    }
  }
  // Portas continuam transitáveis pelo centro (guias/batentes/folha
  // novos não fecham o vão) e o spawn segue livre.
  const { HALL, HALL_DOORS, SPAWN_POINT } =
    await import("../src/world/Collision.js");
  for (const door of HALL_DOORS) {
    const pos = { x: door.x, z: HALL.maxZ + 2.2 };
    for (let i = 0; i < 100; i++) world.move(pos, 0, -0.05);
    assert.ok(pos.z < HALL.maxZ - 1, `porta ${door.id} transitável`);
  }
  assert.equal(collides(SPAWN_POINT.x, SPAWN_POINT.z, PLAYER_RADIUS,
    world.all), false, "spawn livre");
  // Colliders de parede existem para todos os lados (galpão+escritório).
  const labels = new Set(STATIC_COLLIDERS.map(c2 => c2.label));
  for (const label of ["galpao-norte", "galpao-oeste", "galpao-leste",
    "escritorio-fundo", "escritorio-oeste", "escritorio-leste",
    "escritorio-divisoria-oeste", "escritorio-divisoria-leste",
    "porta-guia", "porta-batente", "porta-folha"]) {
    assert.ok(labels.has(label), `collider ${label}`);
  }
});

test("v32 P1 banner demo abaixo do painel (retrato e paisagem)", () => {
  const css = readFileSync(join(root, "styles/game.css"), "utf8");
  const mobile = readFileSync(join(root, "styles/mobile.css"), "utf8");
  const zOf = (src, sel) =>
    Number(src.match(new RegExp(`#${sel}\\{[^}]*z-index:(\\d+)`))[1]);
  const panel = zOf(css, "panel");
  const demo = zOf(css, "demo-banner");
  const hud = zOf(css, "hud");
  const bottom = zOf(css, "bottom-menu");
  const toast = zOf(css, "toast");
  assert.ok(panel > demo,
    `painel ${panel} acima do banner demo ${demo} (título legível)`);
  assert.ok(demo > hud && demo > bottom,
    `banner demo ${demo} visível acima de hud/menu`);
  assert.ok(toast > panel, "toast segue acima do painel");
  // Paisagem não re-ergue o banner sobre o painel.
  assert.ok(!/#demo-banner\{[^}]*z-index/.test(mobile),
    "mobile.css sem z-index próprio do banner demo");
  // Banner continua existindo/visível na demo (não foi escondido).
  assert.ok(css.includes("#demo-banner{") &&
    !/#demo-banner\{[^}]*display:none/.test(css),
    "banner demo visível, só mudou de camada");
});

// ---------- v33: luminárias somem no cutaway, luz interna fica ----------
test("v33 luminárias: ocultas dentro, intactas fora, luzes preservadas", async () => {
  const { fakeTHREE, countScene } = await import("./scene-estimate.mjs");
  const { World } = await import("../src/world/World.js");
  const { HALL } = await import("../src/world/Collision.js");
  const T = fakeTHREE();
  const scene = new T.Group();
  const world = new World(T, { add: o => scene.add(o) }).build();
  const roof = world.factory.roof;
  assert.ok(roof, "grupo do teto existe");
  // Corpos das luminárias (disco emissivo) vivem SÓ no grupo do teto:
  // 25 discos fundidos num mesh (draw calls iguais aos de antes fora).
  const emissiveMeshes = [];
  world.root.traverse(o => {
    if (o.isMesh && o.material?.emissive === 0xffedb5) emissiveMeshes.push(o);
  });
  assert.equal(emissiveMeshes.length, 1, "discos fundidos num mesh só");
  assert.equal(emissiveMeshes[0].geometry.triangles, 25 * 48,
    "25 luminárias preservadas (apresentação de fora intacta)");
  let ancestor = emissiveMeshes[0];
  while (ancestor && ancestor !== roof) ancestor = ancestor.parent;
  assert.equal(ancestor, roof, "luminárias dentro do grupo do teto");
  // Fontes de luz interna são objetos separados dos corpos.
  assert.equal(world.interiorLights.length, 2, "2 PointLights internas");
  const run = (player, camera, frames = 180) => {
    for (let i = 0; i < frames; i++) world.update(1 / 60, player, camera);
  };
  // Dentro: teto+luminárias OCULTOS (visible=false, não translúcido),
  // luz interna acesa no nível de antes, menos draw calls que fora.
  run({ x: 0, z: 5 }, { x: 0, z: 20 });
  assert.equal(world.cutaway.active, true, "cutaway ativo dentro");
  assert.equal(roof.visible, false, "teto+luminárias ocultos dentro");
  assert.equal(world.cutaway.roofOpacity, 0, "opacidade final zero");
  for (const light of world.interiorLights) {
    assert.equal(light.intensity, 55, "luz interna preservada dentro");
    assert.equal(light.visible, true, "fonte de luz não foi ocultada");
  }
  const insideDraw = countScene(world.root).drawCalls;
  // Soleira (histerese): vindo de dentro, continua oculto sem piscar.
  run({ x: 0, z: HALL.maxZ + 0.3 }, { x: 0, z: 24 }, 60);
  assert.equal(roof.visible, false, "soleira mantém estado de dentro");
  // Fora: fachada/teto/luminárias inteiros de volta, luz interna apaga
  // como antes (comportamento v31 preservado).
  run({ x: 0, z: 19.5 }, { x: 0, z: 38 });
  assert.equal(world.cutaway.active, false, "cutaway inativo fora");
  assert.equal(roof.visible, true, "teto+luminárias visíveis fora");
  assert.equal(world.cutaway.roofOpacity, 1, "opacidade cheia fora");
  for (const light of world.interiorLights) {
    assert.equal(light.intensity, 0, "luz interna apaga fora (v31)");
  }
  const outsideDraw = countScene(world.root).drawCalls;
  assert.ok(insideDraw < outsideDraw,
    `draw calls dentro ${insideDraw} < fora ${outsideDraw} (sem piora)`);
  // Soleira vindo de fora: continua visível (mesma histerese).
  run({ x: 0, z: HALL.maxZ + 0.3 }, { x: 0, z: 24 }, 60);
  assert.equal(roof.visible, true, "soleira mantém estado de fora");
  // Transição suave: opacidade monotônica ao entrar, sem salto/piscar.
  let prev = world.cutaway.roofOpacity;
  for (let i = 0; i < 90; i++) {
    world.update(1 / 60, { x: 0, z: 5 }, { x: 0, z: 20 });
    assert.ok(world.cutaway.roofOpacity <= prev + 1e-9,
      "fade monotônico ao entrar");
    prev = world.cutaway.roofOpacity;
  }
  assert.equal(roof.visible, false, "oculto ao fim da transição");
});

await Promise.all(pending);
console.log(`\n${passed} testes passaram`);
