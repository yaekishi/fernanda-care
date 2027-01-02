import { BuildingSystem } from "../gameplay/BuildingSystem.js";
import { SURPLUS_PRICE } from "../gameplay/ProductionSystem.js";
import {
  RESEARCH_TRACKS, RESEARCH_COSTS, RESEARCH_MAX_LEVEL,
  EXPANSION_COSTS, EXPANSION_MAX_LEVEL, BAYS_PER_EXPANSION
} from "../gameplay/Research.js";
import { MISSION_DEFS } from "../gameplay/Missions.js";
import { isNearFernanda, fernandaLine } from "../characters/Fernanda.js";
import { nearestStockPoint } from "../world/StockPoints.js";
import { preventGameTextSelection } from "../input/TouchControls.js";
import { BUILD_ID, BUILD_LABEL, DEBUG_PERF } from "../config/gameConfig.js";
import { icon, iconLabel } from "./icons.js";
import { SoundManager } from "../audio/Sound.js";
import {
  SPECIALTIES, FAULT_LABELS, MANUAL_REPAIR_SECONDS, MANUAL_REPAIR_POINTS,
  MAINTAINER_REPAIR_POINTS, MAX_MAINTAINERS_PER_SPECIALTY, REPAIR_RADIUS,
  conditionOf, isFaulted, isWarning
} from "../gameplay/MaintenanceSystem.js";
import { stationPosition } from "../world/Buildings.js";
import { profileOf } from "../gameplay/Contracts.js";
import { STAFF_ROLES } from "../gameplay/StaffSystem.js";
import {
  CAMPAIGNS, REPUTATION_MAX, campaignBreakEvenBaseRevenue
} from "../gameplay/Reputation.js";

// Exibição do pedido sempre clampada (nunca "165/100"): o excedente fica
// em finished para vender/entregar depois, só a exibição limita.
export function clampOrderDisplay(progress, orderSize = 100) {
  const value = Number.isFinite(progress) ? progress : 0;
  return Math.max(0, Math.min(orderSize, Math.floor(value)));
}

const fmt = n => Math.floor(n).toLocaleString("pt-BR");

// v28: marcador de objetivo nunca sob botões laterais (reset/zoom à
// direita, joystick à esquerda) nem sob o menu inferior — reserva
// faixa central com margem maior que a largura da pill.
export function clampObjectivePosition(screen, width, height) {
  const sideReserve = width < 600 ? 160 : 190;
  const portrait = height > width;
  const topReserve = portrait ? 150 : 118;
  const bottomReserve = portrait ? 430 : 190;
  return {
    x: Math.max(sideReserve, Math.min(width - sideReserve, screen.x)),
    y: Math.max(topReserve,
      Math.min(Math.max(topReserve, height - bottomReserve), screen.y))
  };
}
export function fmtCountdown(seconds) {
  const total = Math.max(0, Math.ceil(seconds || 0));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

export class UIManager {
  constructor(save, sound = null) {
    this.save = save;
    this.sound = sound || new SoundManager();
    this.panel = document.querySelector("#panel");
    this.content = document.querySelector("#panel-content");
    preventGameTextSelection(document.querySelector("#game-root"));
    document.querySelectorAll("[data-panel]").forEach(b => b.onclick = () => {
      this.sound.unlock(); this.sound.click(); this.open(b.dataset.panel);
    });
    document.querySelector("#build-button").onclick = () => {
      this.sound.unlock(); this.sound.click(); this.open("build");
    };
    document.querySelector("#panel-close").onclick = () => {
      this.sound.click();
      this.panel.classList.add("hidden");
      this._contextKey = "";
    };
    this._decorateStatic();
    const chip = document.querySelector("#version-chip");
    if (chip) chip.textContent = BUILD_LABEL;
    this._toastTimer = null;
    this._debugEl = null;
    this._debugTimer = null;
    this._contextKey = "";
    this._repairHold = null;
    this.titleOpen = false;
    this.onNewGameRequest = null; // main.js liga ao reset com confirmação
    this._bindContextActions();
    this._bindTitleAndWelcome();
  }

  // Tela inicial (VS11): só aparece em save novo ou pelo painel
  // Configurações — nunca trava quem já tem progresso. Continuar fecha;
  // Novo jogo usa o mesmo reset com confirmação do botão de reset.
  _bindTitleAndWelcome() {
    const build = document.querySelector("#title-build");
    if (build) build.textContent = `${BUILD_LABEL} · build ${BUILD_ID}`;
    const cont = document.querySelector("#title-continue");
    if (cont) cont.onclick = () => {
      this.sound.unlock(); this.sound.click();
      this.hideTitleScreen();
      this._maybeShowWelcome();
    };
    const fresh = document.querySelector("#title-new");
    if (fresh) fresh.onclick = () => {
      this.sound.unlock(); this.sound.click();
      if (this.onNewGameRequest) this.onNewGameRequest();
    };
    const ok = document.querySelector("#welcome-ok");
    if (ok) ok.onclick = () => {
      this.sound.unlock(); this.sound.click();
      this.game?.production?.markWelcomeSeen();
      document.querySelector("#welcome-banner")?.classList.add("hidden");
      this.refresh(this.save.state);
    };
  }

  showTitleScreen() {
    const el = document.querySelector("#title-screen");
    if (!el) return;
    el.classList.remove("hidden");
    this.titleOpen = true;
    this._contextKey = "";
  }

  hideTitleScreen() {
    document.querySelector("#title-screen")?.classList.add("hidden");
    this.titleOpen = false;
    this._contextKey = "";
  }

  // Boas-vindas da Fernanda uma única vez (tutorialWelcomeSeen no save):
  // cartão dispensável abaixo do HUD, sem cobrir os chips nem o objetivo.
  _maybeShowWelcome() {
    if (this.save.state.tutorialWelcomeSeen === true) return;
    const banner = document.querySelector("#welcome-banner");
    const text = document.querySelector("#welcome-text");
    if (!banner || !text) return;
    text.textContent =
      "Fernanda: “Bem-vindo à Fernanda Care, Sidney! Eu cuido da empresa, " +
      "você comanda a fábrica e a Ravena fiscaliza as sonecas. Comece " +
      "construindo a primeira estação — a setinha mostra o caminho e as " +
      "minhas missões guiam o resto.”";
    banner.classList.remove("hidden");
  }

  showWelcomeIfNeeded() {
    if (!this.titleOpen) this._maybeShowWelcome();
  }

  // Indicador discreto de objetivo: pill com seta projetada pelo Game,
  // clampada abaixo do HUD e dentro da tela, sem capturar toque.
  updateObjectiveIndicator(screen, angleDeg, label, distanceM) {
    const el = document.querySelector("#objective-indicator");
    if (!el) return;
    if (!screen || !label || this.titleOpen ||
        !this.panel.classList.contains("hidden")) {
      el.classList.add("hidden");
      return;
    }
    const { x, y } = clampObjectivePosition(
      screen, window.innerWidth, window.innerHeight);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    const arrow = document.querySelector("#objective-arrow");
    if (arrow) arrow.style.transform = `rotate(${Math.round(angleDeg || 0)}deg)`;
    const text = document.querySelector("#objective-label");
    const labelText = distanceM != null
      ? `${label} · ${Math.max(1, Math.round(distanceM))} m` : label;
    if (text && text.textContent !== labelText) text.textContent = labelText;
    el.classList.remove("hidden");
  }

  // Ícones SVG nos botões/chips estáticos (v21): nenhum emoji-ícone.
  _decorateStatic() {
    const labels = {
      build: ["build", "Construir"], factory: ["factory", "Fábrica"],
      missions: ["missions", "Missões"], contracts: ["contract", "Contratos"],
      team: ["team", "Equipe"],
      settings: ["settings", "Config."]
    };
    document.querySelectorAll("[data-panel]").forEach(b => {
      const [name, label] = labels[b.dataset.panel] || ["build", b.dataset.panel];
      b.innerHTML = iconLabel(name, label, 21);
    });
    const set = (sel, html) => {
      const el = document.querySelector(sel);
      if (el) el.innerHTML = html;
    };
    set("#build-button", iconLabel("build", "Construir", 20));
    set("#reset-button", icon("reset", 22));
    set("#zoom-in", icon("zoomIn", 22));
    set("#zoom-out", icon("zoomOut", 22));
    set("#panel-close", icon("close", 20));
    const chipIcons = [
      [".hud-chip.money", "money"], [".hud-chip.production", "gear"],
      [".hud-chip.components", "box"], [".hud-chip.finished", "check"]
    ];
    for (const [sel, name] of chipIcons) {
      const el = document.querySelector(sel);
      if (el && !el.querySelector(".fc-icon")) {
        el.insertAdjacentHTML("afterbegin", icon(name, 17));
      }
    }
    this._refreshMuteButton();
    const mute = document.querySelector("#mute-button");
    if (mute) {
      mute.onclick = () => {
        this.sound.unlock();
        const muted = this.sound.toggleMuted();
        this._refreshMuteButton();
        if (!muted) this.sound.click();
        this.toast(muted ? "Som desligado" : "Som ligado");
      };
    }
  }

  _refreshMuteButton() {
    const mute = document.querySelector("#mute-button");
    if (!mute) return;
    const muted = this.sound.isMuted();
    mute.innerHTML = icon(muted ? "soundOff" : "soundOn", 22);
    mute.setAttribute("aria-pressed", muted ? "true" : "false");
    mute.setAttribute("aria-label", muted ? "Ligar som" : "Silenciar som");
  }

  // Texto flutuante (+R$) projetado pelo Game na expedição/depósito.
  floater(text, screen) {
    const layer = document.querySelector("#floaters");
    if (!layer || !screen) return;
    const el = document.createElement("div");
    el.className = "floater";
    el.textContent = text;
    el.style.left = `${Math.max(70, Math.min(window.innerWidth - 70, screen.x))}px`;
    el.style.top = `${Math.max(120, screen.y)}px`;
    layer.append(el);
    setTimeout(() => el.remove(), 1600);
  }

  bind(game) {
    this.game = game;
    this.building = new BuildingSystem(game.production);
    if (DEBUG_PERF) this.startDebugOverlay();
  }

  refresh(s) {
    const p = this.game?.production;
    document.querySelector("#money").textContent = fmt(s.money);
    document.querySelector("#rate").textContent = fmt(p?.getProductionRate?.() || 0);
    const componentsEl = document.querySelector("#components");
    if (componentsEl) componentsEl.textContent = fmt(s.components || 0);
    const finishedEl = document.querySelector("#finished");
    if (finishedEl) {
      finishedEl.textContent =
        `${clampOrderDisplay(s.finished || 0, p?.getOrderSize?.() || 100)}/${p?.getOrderSize?.() || 100}`;
    }
    document.querySelector("#goal").innerHTML = icon("target", 16) +
      `<span>${this._goalText(s, p)}</span>`;
    for (const b of s.buildings || []) {
      const bar = this.content.querySelector(`[data-condition-for="${b.id}"]`);
      if (!bar) continue;
      const condition = Math.round(conditionOf(b));
      bar.firstChild.style.width = `${condition}%`;
      bar.className = "condition-bar" +
        (isFaulted(b) ? " fault" : isWarning(b) ? " warn" : "");
      const text = this.content.querySelector(`[data-condition-text-for="${b.id}"]`);
      if (text) text.textContent = `Condição ${condition}%`;
    }
    const countdown = this.content.querySelector("[data-contract-countdown]");
    if (countdown && p) {
      const left = p.contractSecondsLeft();
      countdown.textContent = left == null ? "" :
        `Prazo restante: ${fmtCountdown(left)} de jogo`;
    }
    const campaignCountdown =
      this.content.querySelector("[data-campaign-countdown]");
    if (campaignCountdown && p) {
      const left = p.campaignSecondsLeft();
      campaignCountdown.textContent = left == null ? "" :
        `Campanha ativa: restam ${fmtCountdown(left)} de jogo`;
    }
    // Rótulos dos botões contextuais acompanham o estoque.
    this._contextKey = "";
  }

  // Objetivo contextual: missão atual da Fernanda + pedido dinâmico
  // (tamanho/produto do pedido atual) e alertas de estoque.
  _goalText(s, p) {
    const size = p?.getOrderSize?.() || 100;
    const product = p?.getOrderProduct?.() || "";
    const progress = `${clampOrderDisplay(s.finished || 0, size)}/${size}`;
    if (!s.machineBuilt) return "Missão: construa sua primeira estação";
    const faulted = p?.getFaultedBuildings?.() || [];
    if (faulted.length) {
      const b = faulted[0];
      const name = this.building?.catalog().find(x => x.type === b.type)?.name || b.type;
      return `Estação parada: falha ${FAULT_LABELS[b.faultType] || ""} na ${name} — repare nela ou contrate no painel Equipe`;
    }
    const contract = p?.getActiveContract?.();
    if (contract && p.canDeliverContract()) {
      return `Contrato pronto! Entregue ${contract.qty} un de ${contract.product} na expedição (leste)`;
    }
    if (p?.canDeliverOrder?.()) return `Pedido pronto! Entregue ${product} na expedição (leste)`;
    if (contract) {
      const left = p.contractSecondsLeft();
      const have = Math.min(s.finished || 0, p.getTotalReserve());
      return `Contrato ${profileOf(contract.profile)?.name || ""}: ${contract.qty} un em ${fmtCountdown(left)} · reservado ${fmt(have)}/${fmt(p.getTotalReserve())} · pedido ${progress}`;
    }
    if (p?.isStarved?.()) return "Sem componentes! Compre no depósito (oeste)";
    const mission = p?.getCurrentMission?.();
    if ((s.components || 0) < 20) {
      return `Componentes acabando (${fmt(s.components || 0)}) — depósito a oeste · pedido ${progress}`;
    }
    if (mission) return `Missão: ${mission.title} · pedido ${progress} ${product}`;
    return `Produzindo ${product}… pedido ${progress} unidades`;
  }

  // --- Ações contextuais (depósito/expedição) ---
  _bindContextActions() {
    const buy = document.querySelector("#ctx-buy");
    const deliver = document.querySelector("#ctx-deliver");
    const sell = document.querySelector("#ctx-sell");
    if (buy) buy.onclick = () => {
      this.sound.unlock();
      const result = this.game?.production?.buyComponents();
      if (!result) return;
      if (result.ok) {
        this.sound.buy();
        this.game?.feedback?.("buy");
        this.toast(`+${fmt(result.bought)} componentes (estoque ${fmt(result.components)}/${fmt(result.capacity)})`);
      } else {
        this.sound.denied();
        if (result.reason === "capacity") this.toast(`Depósito cheio (${fmt(result.components)}/${fmt(result.capacity)})`);
        else this.toast("Saldo insuficiente para o lote");
      }
      this.refresh(this.save.state);
    };
    if (deliver) deliver.onclick = () => {
      const p = this.game?.production;
      const reward = p?.getOrderReward?.() || 0;
      const product = p?.getOrderProduct?.() || "";
      this.sound.unlock();
      if (p?.deliverOrder()) {
        this.sound.deliver();
        this.game?.feedback?.("deliver", { amount: reward });
        this.toast(`Pedido entregue! +R$ ${fmt(reward)} · ${product}`);
      } else {
        this.sound.denied();
      }
      this.refresh(this.save.state);
    };
    const repair = document.querySelector("#ctx-repair");
    if (repair) {
      const start = e => { e.preventDefault(); this._startRepairHold(); };
      const cancel = () => this._cancelRepairHold("solto");
      repair.addEventListener("pointerdown", start);
      repair.addEventListener("pointerup", cancel);
      repair.addEventListener("pointerleave", cancel);
      repair.addEventListener("pointercancel", cancel);
      repair.addEventListener("contextmenu", e => e.preventDefault());
    }
    const contractBtn = document.querySelector("#ctx-contract");
    if (contractBtn) contractBtn.onclick = () => {
      const p = this.game?.production;
      const contract = p?.getActiveContract?.();
      this.sound.unlock();
      const result = p?.deliverContract();
      if (result?.ok) {
        this.sound.deliver();
        this.game?.feedback?.("deliver", { amount: result.reward });
        this.toast(`Contrato entregue! +R$ ${fmt(result.reward)} · ${contract?.product || ""}`);
      } else {
        this.sound.denied();
        if (result?.reason === "expired") {
          this.toast("Contrato expirado antes da entrega.");
        }
      }
      this.refresh(this.save.state);
    };
    const talk = document.querySelector("#ctx-fernanda");
    if (talk) talk.onclick = () => {
      this.sound.unlock(); this.sound.click(); this.open("missions");
    };
    if (sell) sell.onclick = () => {
      this.sound.unlock();
      const result = this.game?.production?.sellSurplus();
      if (result?.ok) {
        this.sound.buy();
        this.game?.feedback?.("sell", { amount: result.earned });
        this.toast(`Excedente vendido: ${fmt(result.sold)} un · +R$ ${fmt(result.earned)}`);
      } else {
        this.sound.denied();
      }
      this.refresh(this.save.state);
    };
  }

  // Estação reparável mais perto do Sidney (falhada ou em aviso ≤40),
  // dentro do raio de reparo manual (VS08).
  _nearestRepairable(playerPos) {
    const p = this.game?.production;
    if (!p || !playerPos) return null;
    let best = null;
    p.getBuildings().forEach((building, index) => {
      const spec = this.building.catalog().find(x => x.type === building.type);
      if (!spec?.rate) return;
      if (!isFaulted(building) && !isWarning(building)) return;
      const center = stationPosition(index);
      const dist = Math.hypot(center.x - playerPos.x, center.z - playerPos.z);
      if (dist <= REPAIR_RADIUS && (!best || dist < best.dist)) {
        best = { building, index, spec, dist, center };
      }
    });
    return best;
  }

  _startRepairHold() {
    const target = this._repairTarget;
    const p = this.game?.production;
    if (!target || !p || this._repairHold) return;
    this.sound.unlock();
    const cost = p.partsCost(target.building);
    if (this.save.state.money < cost) {
      this.sound.denied();
      this.toast(`Sem saldo para as peças do reparo (R$ ${fmt(cost)}). Venda excedente ou entregue um pedido.`);
      return;
    }
    const button = document.querySelector("#ctx-repair");
    const hold = { id: target.building.id, index: target.index, startedAt: performance.now() };
    this._repairHold = hold;
    const tick = () => {
      if (this._repairHold !== hold) return;
      const elapsed = (performance.now() - hold.startedAt) / 1000;
      const pct = Math.min(100, elapsed / MANUAL_REPAIR_SECONDS * 100);
      if (button) {
        button.style.setProperty("--repair-pct", `${pct}%`);
        const left = Math.max(0, Math.ceil(MANUAL_REPAIR_SECONDS - elapsed));
        button.innerHTML = iconLabel("wrench",
          `Reparando ${target.spec.name}… segure (${left}s)`, 20);
      }
      if (elapsed >= MANUAL_REPAIR_SECONDS) {
        this._repairHold = null;
        if (button) button.style.setProperty("--repair-pct", "0%");
        const result = p.manualRepair(hold.id);
        if (result.ok) {
          this.sound.build();
          this.game?.feedback?.("repair", { buildingIndex: hold.index });
          this.toast(`${target.spec.name} reparada (+${MANUAL_REPAIR_POINTS}) · peças R$ ${fmt(result.cost)} · condição ${Math.round(result.condition)}%`);
        } else if (result.reason === "money") {
          this.sound.denied();
          this.toast(`Sem saldo para as peças do reparo (R$ ${fmt(result.cost)}). Nada foi cobrado.`);
        } else {
          this.sound.denied();
          this.toast("Não foi possível reparar agora.");
        }
        this._contextKey = "";
        this.refresh(this.save.state);
        return;
      }
      hold.timer = setTimeout(tick, 100);
    };
    tick();
  }

  _cancelRepairHold(reason) {
    const hold = this._repairHold;
    if (!hold) return;
    this._repairHold = null;
    clearTimeout(hold.timer);
    const button = document.querySelector("#ctx-repair");
    if (button) button.style.setProperty("--repair-pct", "0%");
    if (reason === "radius") {
      this.toast("Reparo cancelado — você saiu de perto da estação. Nada foi cobrado.");
    }
    this._contextKey = "";
  }

  // Eventos de manutenção (VS08) vindos do ProductionSystem/agentes.
  onMaintenanceEvent(event) {
    const nameOf = b => this.building?.catalog().find(x => x.type === b?.type)?.name || b?.type || "Estação";
    if (event.kind === "warning") {
      this.toast(`${nameOf(event.building)} desgastada (condição 40%) — repare antes de falhar.`);
    } else if (event.kind === "fault") {
      this.sound.denied();
      this.toast(`${nameOf(event.building)} parou: falha ${FAULT_LABELS[event.building.faultType] || ""}. Repare nela ou contrate no painel Equipe.`);
    } else if (event.kind === "unpaid") {
      this.sound.denied();
      this.toast("Sem saldo para os salários: a equipe aguarda sem trabalhar até entrar dinheiro.");
    } else if (event.kind === "salary-resumed") {
      this.toast("Salários em dia: a equipe voltou a trabalhar.");
    } else if (event.kind === "parts-wait") {
      this.toast(`Manutentor aguardando saldo para as peças (R$ ${fmt(event.cost)}) da ${nameOf(event.building)}.`);
    } else if (event.kind === "repaired" && event.source === "maintainer") {
      this.sound.build();
      const index = this.game?.production?.getBuildings()
        .findIndex(b => b.id === event.building.id);
      if (index >= 0) this.game?.feedback?.("repair", { buildingIndex: index });
      this.toast(`${nameOf(event.building)} reparada pela equipe (+${MAINTAINER_REPAIR_POINTS}) · peças R$ ${fmt(event.cost)} · condição ${Math.round(event.condition)}%`);
    }
    this.refresh(this.save.state);
  }

  // Eventos de contrato (VS09) vindos do ProductionSystem.
  onContractEvent(event) {
    const c = event.contract;
    if (event.kind === "accepted") {
      this.toast(`Contrato ${profileOf(c.profile)?.name || ""} aceito: ${c.qty} un de ${c.product} em ${c.deadlineMinutes} min de jogo · taxa R$ ${fmt(c.fee)}` +
        (c.bonusAmount ? ` · bônus travado +R$ ${fmt(c.bonusAmount)}` : ""));
    } else if (event.kind === "cancelled") {
      this.toast(`Contrato cancelado. Taxa de R$ ${fmt(event.feeLost)} perdida, sem penalidade.`);
    } else if (event.kind === "expired") {
      this.sound.denied();
      this.toast(`Contrato expirado! Penalidade de R$ ${fmt(event.penalty)} (limitada ao saldo). Novo quadro disponível.`);
    } else if (event.kind === "delivered") {
      // Toast/feedback da entrega manual já acontecem no botão; o do
      // expedidor chega via onAutomationEvent.
    }
    this.refresh(this.save.state);
  }

  // Eventos de automação humana (VS09): operador/expedidor.
  onAutomationEvent(event) {
    if (event.kind === "operator-buy") {
      const lot = this.game?.production?.getComponentLot?.() || 100;
      this.toast(`Operador comprou ${fmt(event.lots * lot)} componentes (R$ ${fmt(event.spent)}) · estoque ${fmt(event.components)}`);
    } else if (event.kind === "operator-blocked") {
      const reasons = {
        money: "Operador aguardando saldo para comprar componentes.",
        capacity: "Operador aguardando espaço no depósito para comprar.",
        budget: "Operador atingiu o orçamento da rodada. Aumente o orçamento ou reponha manualmente no painel Equipe."
      };
      this.toast(reasons[event.reason] || reasons.budget);
    } else if (event.kind === "shipper-action") {
      const a = event.action;
      if (a.kind === "order") {
        this.sound.deliver();
        this.game?.feedback?.("deliver", { amount: a.reward });
        this.toast(`Expedidor entregou o pedido! +R$ ${fmt(a.reward)}`);
      } else if (a.kind === "contract") {
        this.sound.deliver();
        this.game?.feedback?.("deliver", { amount: a.reward });
        this.toast(`Expedidor entregou o contrato! +R$ ${fmt(a.reward)}`);
      } else if (a.kind === "surplus") {
        const now = Date.now();
        if (!this._lastSurplusToastAt || now - this._lastSurplusToastAt > 30000) {
          this._lastSurplusToastAt = now;
          this.toast(`Expedidor vendeu excedente: ${fmt(a.sold)} un · +R$ ${fmt(a.earned)}`);
        }
      }
    }
    this.refresh(this.save.state);
  }

  // Eventos de P&D/expansão (VS10) vindos do ProductionSystem.
  onResearchEvent(event) {
    if (event.kind === "research") {
      const track = RESEARCH_TRACKS.find(t => t.id === event.track);
      this.toast(`P&D: ${track?.name || event.track} nível ${event.level} ativo!`);
    } else if (event.kind === "expansion") {
      this.toast(`Expansão ${event.level} pronta: agora são ${event.bays} baias (fileira nova marcada no chão).`);
    }
    this.refresh(this.save.state);
  }

  // Eventos de reputação/campanha (VS11) vindos do ProductionSystem.
  onReputationEvent(event) {
    if (event.kind === "level-up") {
      this.sound.build();
      this.toast(
        `Reputação ${event.level.name}! Contratos aceitos agora pagam ` +
        `+${Math.round(event.level.contractBonus * 100)}% de bônus.`);
    } else if (event.kind === "level-down") {
      this.toast(
        `Reputação caiu para ${event.level.name} ` +
        `(+${Math.round(event.level.contractBonus * 100)}% em contratos).`);
    } else if (event.kind === "campaign-started") {
      this.toast(
        `${event.spec.name} no ar! Contratos aceitos nos próximos ` +
        `${event.spec.durationMinutes} min de jogo pagam ` +
        `+${Math.round(event.spec.bonus * 100)}%.`);
    } else if (event.kind === "campaign-ended") {
      this.toast("Campanha encerrada. O bônus valeu só para contratos aceitos durante ela.");
    }
    this.refresh(this.save.state);
  }

  // Chamado a cada frame pelo Game; só mexe no DOM quando algo muda.
  updateContextAction(playerPos) {
    const container = document.querySelector("#context-actions");
    if (!container || !this.game?.production) return;
    // Painel/tela inicial abertos mandam na tela: ação contextual some.
    const panelHidden = this.panel.classList.contains("hidden") && !this.titleOpen;
    const point = panelHidden ? nearestStockPoint(playerPos) : null;
    const nearFernanda = panelHidden && isNearFernanda(playerPos);
    const repairTarget = panelHidden ? this._nearestRepairable(playerPos) : null;
    this._repairTarget = repairTarget;
    // Segurando o reparo e saiu do raio (ou abriu painel): cancela sem cobrar.
    if (this._repairHold && (!repairTarget || repairTarget.building.id !== this._repairHold.id)) {
      this._cancelRepairHold("radius");
    }
    if (this._repairHold) return; // botão mostra o progresso; não re-renderiza
    const s = this.save.state;
    const p = this.game.production;
    const key = [point?.id || "", nearFernanda ? "fernanda" : "",
      repairTarget?.building.id || "",
      repairTarget ? Math.round(conditionOf(repairTarget.building)) : "",
      Math.floor(s.money), s.components, s.finished, s.ordersDelivered,
      p.getActiveContract()?.id || "",
      Math.ceil(p.contractSecondsLeft() || 0),
      p.getComponentCapacity(), (s.missionsDone || []).length,
      p.getComponentLot(), p.getExpansionLevel(),
      JSON.stringify(p.getResearch())].join("|");
    if (key === this._contextKey) return;
    this._contextKey = key;

    const buy = document.querySelector("#ctx-buy");
    const deliver = document.querySelector("#ctx-deliver");
    const contractBtn = document.querySelector("#ctx-contract");
    const sell = document.querySelector("#ctx-sell");
    const repair = document.querySelector("#ctx-repair");
    if (repair) {
      const start = e => { e.preventDefault(); this._startRepairHold(); };
      const cancel = () => this._cancelRepairHold("solto");
      repair.addEventListener("pointerdown", start);
      repair.addEventListener("pointerup", cancel);
      repair.addEventListener("pointerleave", cancel);
      repair.addEventListener("pointercancel", cancel);
      repair.addEventListener("contextmenu", e => e.preventDefault());
    }
    const talk = document.querySelector("#ctx-fernanda");
    const repairBtn = document.querySelector("#ctx-repair");
    container.classList.toggle("hidden", !point && !nearFernanda && !repairTarget);
    buy.classList.add("hidden");
    deliver.classList.add("hidden");
    if (contractBtn) contractBtn.classList.add("hidden");
    sell.classList.add("hidden");
    if (talk) talk.classList.add("hidden");
    if (repairBtn) repairBtn.classList.add("hidden");
    if (repairTarget && repairBtn) {
      const cost = p.partsCost(repairTarget.building);
      const fault = isFaulted(repairTarget.building);
      repairBtn.classList.remove("hidden");
      repairBtn.innerHTML = iconLabel("wrench", fault
        ? `Segurar ${MANUAL_REPAIR_SECONDS}s para reparar ${repairTarget.spec.name} · falha ${FAULT_LABELS[repairTarget.building.faultType] || ""} · peças R$ ${fmt(cost)} · +${MANUAL_REPAIR_POINTS}`
        : `Segurar ${MANUAL_REPAIR_SECONDS}s para manutenção preventiva da ${repairTarget.spec.name} · condição ${Math.round(conditionOf(repairTarget.building))}% · peças R$ ${fmt(cost)} · +${MANUAL_REPAIR_POINTS}`, 20);
    }
    if (nearFernanda && talk) {
      const mission = p.getCurrentMission();
      talk.classList.remove("hidden");
      talk.innerHTML = iconLabel("chat", mission
        ? `Falar com a Fernanda · missão: ${mission.title}`
        : "Falar com a Fernanda", 20);
    }
    if (!point) return;

    if (point.id === "depot") {
      const capacity = p.getComponentCapacity();
      const lot = p.getComponentLot();
      const lotCost = p.getComponentLotCost();
      buy.classList.remove("hidden");
      buy.innerHTML = iconLabel("box",
        `Comprar ${fmt(lot)} componentes · R$ ${fmt(lotCost)} (estoque ${fmt(s.components)}/${fmt(capacity)})`, 20);
      buy.disabled = s.money < lotCost || s.components + lot > capacity;
    } else {
      const surplus = p.getSurplus();
      deliver.classList.remove("hidden");
      const size = p.getOrderSize();
      deliver.innerHTML = iconLabel("truck",
        `Entregar ${p.getOrderProduct()} · +R$ ${fmt(p.getOrderReward())} (${clampOrderDisplay(s.finished, size)}/${size})`, 20);
      deliver.disabled = !p.canDeliverOrder();
      const contract = p.getActiveContract();
      if (contract && contractBtn) {
        contractBtn.classList.remove("hidden");
        contractBtn.innerHTML = iconLabel("contract",
          `Entregar contrato · ${contract.qty} un · +R$ ${fmt(contract.reward)} · prazo ${fmtCountdown(p.contractSecondsLeft())}`, 20);
        contractBtn.disabled = !p.canDeliverContract();
      }
      sell.classList.remove("hidden");
      sell.innerHTML = iconLabel("money", surplus > 0
        ? `Vender excedente · ${fmt(surplus)} un · +R$ ${fmt(surplus * SURPLUS_PRICE)}`
        : `Vender excedente · nada acima das reservas (${fmt(p.getTotalReserve())})`, 20);
      sell.disabled = surplus <= 0;
    }
  }

  open(name) {
    this.panel.classList.remove("hidden");
    const titles = {
      build: ["build", "Construir"], factory: ["factory", "Fábrica"],
      missions: ["missions", "Missões da Fernanda"], contracts: ["contract", "Quadro de contratos"],
      team: ["team", "Equipe"],
      settings: ["settings", "Configurações"]
    };
    const [titleIcon, titleText] = titles[name] || ["settings", "Configurações"];
    document.querySelector("#panel-title").innerHTML = iconLabel(titleIcon, titleText, 24);
    this.content.innerHTML = "";
    if (name === "build") {
      this.renderBuild();
    } else if (name === "factory") {
      this.renderFactory();
    } else if (name === "missions") {
      this.renderMissions();
    } else if (name === "contracts") {
      this.renderContracts();
    } else if (name === "team") {
      this.renderTeam();
    } else if (name === "settings") {
      const d = document.createElement("p");
      d.textContent = `Fernanda Care — ${BUILD_LABEL} (build ${BUILD_ID})`;
      const hint = document.createElement("p");
      hint.textContent = "Progresso salvo automaticamente neste aparelho.";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "sound-toggle";
      const renderToggle = () => {
        const muted = this.sound.isMuted();
        toggle.innerHTML = iconLabel(
          muted ? "soundOff" : "soundOn",
          muted ? "Som: desligado" : "Som: ligado", 22);
        toggle.setAttribute("aria-pressed", muted ? "true" : "false");
      };
      renderToggle();
      toggle.onclick = () => {
        this.sound.unlock();
        const muted = this.sound.toggleMuted();
        renderToggle();
        this._refreshMuteButton();
        if (!muted) this.sound.click();
      };
      // VS11: reputação resumida, tela inicial sob demanda e créditos.
      const p = this.game?.production;
      const rep = document.createElement("p");
      if (p) {
        const level = p.getReputationLevel();
        rep.textContent =
          `Reputação: ${level.name} (${fmt(level.points)}/${fmt(REPUTATION_MAX)} pontos) · ` +
          `bônus em contratos +${Math.round(level.contractBonus * 100)}%` +
          (p.isCampaignActive()
            ? ` · campanha ativa por mais ${fmtCountdown(p.campaignSecondsLeft())} de jogo.`
            : ". Campanhas no painel Contratos.");
      }
      const titleBtn = document.createElement("button");
      titleBtn.type = "button";
      titleBtn.className = "panel-action";
      titleBtn.innerHTML = iconLabel("home", "Ver tela inicial e créditos", 20);
      titleBtn.onclick = () => {
        this.sound.unlock(); this.sound.click();
        this.panel.classList.add("hidden");
        this.showTitleScreen();
      };
      const credits = document.createElement("p");
      credits.className = "credits-line";
      credits.textContent =
        "Créditos: Fernanda, CEO e dona da Fernanda Care · Sidney, gerente " +
        "da fábrica · Ravena, segurança, fiscal de sonecas e moral da equipe.";
      // Modo demo v31: vitrine completa sem tocar no progresso real.
      const demoBtn = document.createElement("button");
      demoBtn.type = "button";
      demoBtn.className = "panel-action";
      demoBtn.id = "demo-toggle";
      const inDemo = this.save.demo === true;
      demoBtn.innerHTML = iconLabel(
        "factory",
        inDemo
          ? "Sair da demo (voltar ao meu progresso)"
          : "Ver fábrica completa (demo)", 20);
      demoBtn.onclick = () => {
        this.sound.unlock(); this.sound.click();
        this.panel.classList.add("hidden");
        if (inDemo) this.game?.exitDemo?.();
        else this.game?.enterDemo?.();
      };
      const demoHint = document.createElement("p");
      demoHint.textContent = inDemo
        ? "Você está na demo: nada aqui é salvo por cima do seu progresso."
        : "Demo de vitrine com a fábrica completa: seu progresso real fica guardado e nada é sobrescrito.";
      this.content.append(d, hint, toggle, rep, demoBtn, demoHint, titleBtn, credits);
    } else {
      const d = document.createElement("p");
      d.textContent = "Sidney — gerente industrial";
      this.content.append(d);
    }
    this._contextKey = "";
  }

  // Painel de missões: atual (guia) + concluídas + aguardando. Ignorar
  // missões não bloqueia nada — são só guia com recompensa pequena.
  renderMissions() {
    const s = this.save.state;
    const p = this.game.production;
    const done = new Set(s.missionsDone || []);
    const current = p.getCurrentMission();
    const intro = document.createElement("p");
    intro.textContent = current
      ? `Fernanda: “${fernandaLine(current, s, p.getOrderProduct())}”`
      : "Fernanda: “Todas as missões concluídas. Orgulho dessa fábrica!”";
    this.content.append(intro);
    for (const def of MISSION_DEFS) {
      const row = document.createElement("div");
      row.className = "mission-row" + (done.has(def.id) ? " done" : current?.id === def.id ? " current" : "");
      const reward = [
        def.reward.money ? `R$ ${fmt(def.reward.money)}` : "",
        def.reward.components ? `${def.reward.components} componentes` : ""
      ].filter(Boolean).join(" + ");
      const status = done.has(def.id) ? "concluída"
        : current?.id === def.id ? "atual" : "aguardando";
      const label = document.createElement("span");
      label.innerHTML = iconLabel(
        done.has(def.id) ? "check" : current?.id === def.id ? "target" : "missions",
        `${def.title} — ${status}`, 17);
      const small = document.createElement("small");
      small.textContent = `${def.desc} Recompensa: ${reward}.`;
      row.append(label, small);
      this.content.append(row);
    }
    const hint = document.createElement("p");
    hint.textContent = "Missões são guia: você pode jogar na sua ordem, os fatos são reconhecidos.";
    this.content.append(hint);
  }


  // Reputação + campanhas (VS11) no topo do painel de contratos:
  // nível/barra, bônus atual detalhado e compra de campanha com
  // break-even explícito (sem contratos, campanha não se paga).
  renderReputationSection() {
    const s = this.save.state, p = this.game.production;
    const level = p.getReputationLevel();
    const breakdown = p.getContractBonusBreakdown();
    const pct = ratio => `+${Math.round(ratio * 100)}%`;
    const card = document.createElement("div");
    card.className = "panel-card reputation-card";
    const title = document.createElement("p");
    title.innerHTML = iconLabel("star",
      `Reputação ${level.name} · ${fmt(level.points)}/${fmt(REPUTATION_MAX)} pontos`, 19);
    const bar = document.createElement("div");
    bar.className = "reputation-bar";
    const fill = document.createElement("span");
    const span = level.next
      ? (level.points - level.minPoints) /
        (level.next.minPoints - level.minPoints)
      : 1;
    fill.style.width = `${Math.round(Math.max(0, Math.min(1, span)) * 100)}%`;
    bar.append(fill);
    const detail = document.createElement("small");
    detail.textContent =
      `Entregas e contratos no prazo sobem a reputação; expirado/cancelado derruba. ` +
      `Bônus em contratos aceitos agora: reputação ${pct(breakdown.reputationBonusRatio)}` +
      (breakdown.campaignBonusRatio
        ? ` + campanha ${pct(breakdown.campaignBonusRatio)}`
        : "") +
      ` = ${pct(breakdown.bonusRatio)} (teto combinado +50%). ` +
      (level.next
        ? `Próximo nível: ${level.next.name} aos ${fmt(level.next.minPoints)} pontos (${pct(level.next.contractBonus)}). `
        : "Nível máximo de reputação. ") +
      "Pedido normal e excedente não recebem bônus de reputação/campanha.";
    card.append(title, bar, detail);
    this.content.append(card);

    const activeCampaign = p.getActiveCampaign();
    for (const spec of CAMPAIGNS) {
      const isActive = activeCampaign?.id === spec.id;
      const campaignCard = document.createElement("div");
      campaignCard.className = "panel-card campaign-card" + (isActive ? " active" : "");
      const cTitle = document.createElement("p");
      cTitle.innerHTML = iconLabel("megaphone",
        `${spec.name} · ${pct(spec.bonus)} em contratos · ${spec.durationMinutes} min de jogo`, 19);
      const breakEven = campaignBreakEvenBaseRevenue(spec, level.points);
      const cDetail = document.createElement("small");
      cDetail.textContent =
        `${spec.desc} Custo antecipado R$ ${fmt(spec.cost)}.` +
        (Number.isFinite(breakEven)
          ? ` Para se pagar, aceite ≈ R$ ${fmt(breakEven)} em contratos (base) durante a campanha.`
          : " No teto combinado atual, ela não adiciona bônus.") +
        (spec.minReputation > level.points
          ? ` Requer ${fmt(spec.minReputation)} pontos de reputação (você tem ${fmt(level.points)}).`
          : "");
      campaignCard.append(cTitle, cDetail);
      if (isActive) {
        const countdown = document.createElement("p");
        countdown.className = "contract-countdown";
        countdown.dataset.campaignCountdown = "1";
        countdown.textContent =
          `Campanha ativa: restam ${fmtCountdown(p.campaignSecondsLeft())} de jogo`;
        campaignCard.append(countdown);
      } else {
        const buy = document.createElement("button");
        buy.type = "button";
        buy.className = "panel-action";
        const blocked = activeCampaign
          ? "Outra campanha ativa (1 por vez)"
          : spec.minReputation > level.points
            ? `Reputação insuficiente (${fmt(level.points)}/${fmt(spec.minReputation)})`
            : s.money < spec.cost
              ? `Sem saldo para a campanha (R$ ${fmt(spec.cost)})`
              : null;
        buy.disabled = !!blocked;
        buy.innerHTML = iconLabel("megaphone",
          blocked || `Lançar ${spec.name.toLowerCase()} · R$ ${fmt(spec.cost)}`, 19);
        buy.onclick = () => {
          this.sound.unlock();
          const result = p.buyCampaign(spec.id);
          if (result.ok) {
            this.sound.build();
            this.open("contracts");
          } else {
            this.sound.denied();
            this.toast(result.reason === "money"
              ? `Saldo insuficiente para a campanha (R$ ${fmt(result.cost)}). Nada foi cobrado.`
              : result.reason === "reputation"
                ? "Reputação insuficiente para esta campanha."
                : "Já há uma campanha ativa.");
          }
        };
        campaignCard.append(buy);
      }
      this.content.append(campaignCard);
    }
  }

  // Quadro de contratos (VS09): 3 ofertas determinísticas por ciclo,
  // 1 ativo por vez, prazo em tempo de jogo (fechar o app não pune).
  renderContracts() {
    const s = this.save.state, p = this.game.production;
    const active = p.getActiveContract();
    const intro = document.createElement("p");
    intro.textContent =
      `Contratos pagam R$ 16–22/un de base (pedido normal: R$ ${fmt(p.getOrderRewardPerUnit())}/un` +
      `${p.getQualityBonusPerUnit() ? `, já com +R$ ${fmt(p.getQualityBonusPerUnit())} de qualidade — contrato não recebe esse bônus` : ""}), ` +
      `mais o bônus de reputação/campanha travado no aceite. Taxa de ` +
      `preparação de 5% ao aceitar; expirar custa 15% (limitado ao ` +
      `saldo); cancelar perde só a taxa. Prazo em tempo de jogo — ` +
      `fechar o app não conta. Saldo: R$ ${fmt(s.money)} · Acabados: ` +
      `${fmt(s.finished || 0)} · Reservado: pedido ${fmt(p.getOrderReserve())}` +
      (active ? ` + contrato ${fmt(p.getContractReserve())}` : "") + ".";
    this.content.append(intro);
    this.renderReputationSection();

    if (active) {
      const card = document.createElement("div");
      card.className = "panel-card contract-card active";
      const title = document.createElement("p");
      title.innerHTML = iconLabel("contract",
        `Contrato ativo (${profileOf(active.profile)?.name || active.profile}): ${active.qty} un de ${active.product}`, 19);
      const detail = document.createElement("small");
      detail.textContent =
        `Recompensa R$ ${fmt(active.reward)} (base R$ ${fmt(active.baseReward ?? active.reward)}` +
        (active.bonusAmount
          ? ` + bônus travado R$ ${fmt(active.bonusAmount)} ` +
            `(reputação +${Math.round((active.reputationBonusRatio || 0) * 100)}%` +
            (active.campaignBonusRatio
              ? `, campanha +${Math.round(active.campaignBonusRatio * 100)}%` : "") + ")"
          : "") +
        `, R$ ${active.pricePerUnit}/un de base) · ` +
        `taxa paga R$ ${fmt(active.feePaid ?? active.fee)} · penalidade se expirar R$ ${fmt(active.penalty)}. ` +
        (p.isContractPrioritized()
          ? "Prioridade: contrato (o pedido normal espera a reserva do contrato)."
          : "Prioridade: pedido normal (o contrato espera a reserva do pedido).") +
        " Entregue na expedição (leste) ou deixe o expedidor entregar.";
      const countdown = document.createElement("p");
      countdown.className = "contract-countdown";
      countdown.dataset.contractCountdown = "1";
      countdown.textContent = `Prazo restante: ${fmtCountdown(p.contractSecondsLeft())} de jogo`;
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "panel-action";
      cancel.innerHTML = iconLabel("close",
        `Cancelar contrato (perde só a taxa de R$ ${fmt(active.feePaid ?? active.fee)})`, 19);
      cancel.onclick = () => {
        this.sound.unlock(); this.sound.click();
        p.cancelContract();
        this.open("contracts");
      };
      card.append(title, detail, countdown, cancel);
      this.content.append(card);
      const hint = document.createElement("p");
      hint.textContent = "Novo quadro de ofertas aparece quando este contrato for entregue, cancelado ou expirar.";
      this.content.append(hint);
      return;
    }

    for (const offer of p.getContractOffers()) {
      const profile = profileOf(offer.profile);
      const pricing = p.contractPricing(offer);
      const card = document.createElement("div");
      card.className = "panel-card contract-card";
      const title = document.createElement("p");
      title.innerHTML = iconLabel("contract",
        `${profile?.name || offer.profile}: ${offer.qty} un de ${offer.product}`, 19);
      const detail = document.createElement("small");
      detail.textContent =
        `${profile?.desc || ""} Prazo ${offer.deadlineMinutes} min de jogo · ` +
        `R$ ${offer.pricePerUnit}/un · base R$ ${fmt(pricing.baseReward)}` +
        (pricing.bonusAmount
          ? ` + bônus +${Math.round(pricing.bonusRatio * 100)}% ` +
            `(R$ ${fmt(pricing.bonusAmount)}) = R$ ${fmt(pricing.reward)}`
          : ` · recompensa R$ ${fmt(pricing.reward)}`) +
        ` · taxa R$ ${fmt(pricing.fee)} · penalidade R$ ${fmt(pricing.penalty)}.`;
      const accept = document.createElement("button");
      accept.type = "button";
      accept.className = "panel-action";
      accept.disabled = s.money < pricing.fee;
      accept.innerHTML = iconLabel("check",
        s.money < pricing.fee
          ? `Sem saldo para a taxa de R$ ${fmt(pricing.fee)}`
          : `Aceitar · taxa R$ ${fmt(pricing.fee)}`, 19);
      accept.onclick = () => {
        this.sound.unlock();
        const result = p.acceptContract(offer.id);
        if (result.ok) {
          this.sound.build();
          this.open("contracts");
        } else {
          this.sound.denied();
          this.toast("Não foi possível aceitar o contrato agora.");
        }
      };
      card.append(title, detail, accept);
      this.content.append(card);
    }
    const hint = document.createElement("p");
    hint.textContent = "As unidades do contrato ficam reservadas: a venda de excedente nunca consome o reservado ao pedido nem ao contrato. Prioridade entre os dois no painel Equipe.";
    this.content.append(hint);
  }

  // Painel Equipe (VS08 + VS09): contratar/demitir por especialidade, salário
  // por minuto de jogo, limite 2 por especialidade. Sem saldo, a equipe
  // aguarda sem trabalhar (saldo nunca negativo).
  renderTeam() {
    const s = this.save.state, p = this.game.production;
    const maintainers = s.maintainers || [];
    const intro = document.createElement("p");
    intro.textContent =
      `Estações desgastam produzindo e falham aos 20% de condição. ` +
      `Manutentores reparam sozinhos as falhas da especialidade deles ` +
      `(+${MAINTAINER_REPAIR_POINTS} de condição, peças = 5% do custo da estação). ` +
      `Salário total atual: R$ ${fmt(p.salaryPerMinuteTotal())}/min · Saldo: R$ ${fmt(s.money)}.`;
    this.content.append(intro);
    if (maintainers.some(m => m.unpaid)) {
      const warn = document.createElement("p");
      warn.className = "factory-warning";
      warn.textContent = "Salários em aberto: a equipe aguarda sem trabalhar até entrar dinheiro (entregue um pedido ou venda excedente).";
      this.content.append(warn);
    }
    const agents = this.game.maintainerAgents?.agents;
    for (const spec of SPECIALTIES) {
      const hired = maintainers.filter(m => m.specialty === spec.id);
      const card = document.createElement("div");
      card.className = "panel-card team-card";
      const title = document.createElement("p");
      title.innerHTML = iconLabel("wrench",
        `${spec.name} — R$ ${spec.salaryPerMinute}/min · ${hired.length}/${MAX_MAINTAINERS_PER_SPECIALTY} contratado(s)`, 19);
      const desc = document.createElement("small");
      desc.textContent = spec.desc;
      card.append(title, desc);
      for (const maintainer of hired) {
        const row = document.createElement("div");
        row.className = "team-row";
        const agent = agents?.get(maintainer.id);
        const status = maintainer.unpaid ? "aguardando salário"
          : agent?.state === "repairing" ? "reparando estação"
          : agent?.state === "walking" ? "a caminho da estação"
          : "de prontidão";
        const label = document.createElement("span");
        label.textContent = `${spec.name} · ${status}`;
        const fire = document.createElement("button");
        fire.type = "button";
        fire.className = "station-action";
        fire.textContent = "Demitir";
        fire.onclick = () => {
          this.sound.unlock(); this.sound.click();
          p.fireMaintainer(maintainer.id);
          this.toast(`${spec.name} demitido. Salário encerrado.`);
          this.open("team");
        };
        row.append(label, fire);
        card.append(row);
      }
      const hire = document.createElement("button");
      hire.type = "button";
      hire.className = "panel-action";
      hire.disabled = hired.length >= MAX_MAINTAINERS_PER_SPECIALTY;
      hire.innerHTML = iconLabel("team",
        hired.length >= MAX_MAINTAINERS_PER_SPECIALTY
          ? `Limite de ${MAX_MAINTAINERS_PER_SPECIALTY} ${spec.name.toLowerCase()}s atingido`
          : `Contratar ${spec.name.toLowerCase()} · R$ ${spec.salaryPerMinute}/min`, 19);
      hire.onclick = () => {
        this.sound.unlock();
        const result = p.hireMaintainer(spec.id);
        if (result.ok) {
          this.sound.build();
          this.toast(`${spec.name} contratado! Salário de R$ ${spec.salaryPerMinute}/min enquanto estiver na equipe.`);
          this.open("team");
        } else {
          this.sound.denied();
          this.toast("Limite de contratados nessa especialidade.");
        }
      };
      card.append(hire);
      this.content.append(card);
    }
    // Automação humana (VS09): operador logístico + expedidor.
    const staffTitle = document.createElement("p");
    staffTitle.innerHTML = iconLabel("team", "Automação humana", 19);
    this.content.append(staffTitle);
    const staffIntro = document.createElement("p");
    staffIntro.textContent =
      "Operador e expedidor ganham R$ 15/min cada enquanto contratados " +
      "(inclusive esperando; sem salário offline). Sem saldo, aguardam " +
      "sem trabalhar e o saldo nunca fica negativo.";
    this.content.append(staffIntro);
    const staffAgents = this.game.staffAgents?.agents;
    for (const role of STAFF_ROLES) {
      const member = (s.staff || []).find(m => m.role === role.id);
      const card = document.createElement("div");
      card.className = "panel-card team-card";
      const title = document.createElement("p");
      title.innerHTML = iconLabel(role.id === "logistics" ? "box" : "truck",
        `${role.name} — R$ ${role.salaryPerMinute}/min · ${member ? "contratado" : "não contratado"}`, 19);
      const desc = document.createElement("small");
      desc.textContent = role.desc;
      card.append(title, desc);
      if (member) {
        const row = document.createElement("div");
        row.className = "team-row";
        const agent = staffAgents?.get(member.id);
        const status = member.unpaid ? "aguardando salário"
          : agent?.state === "working" ? "trabalhando"
          : agent?.state === "walking" ? "a caminho do posto"
          : "de prontidão";
        const label = document.createElement("span");
        label.textContent = `${role.name} · ${status}`;
        const fire = document.createElement("button");
        fire.type = "button";
        fire.className = "station-action";
        fire.textContent = "Demitir";
        fire.onclick = () => {
          this.sound.unlock(); this.sound.click();
          p.fireStaff(member.id);
          this.toast(`${role.name} demitido. Salário encerrado.`);
          this.open("team");
        };
        row.append(label, fire);
        card.append(row);
      } else {
        const hire = document.createElement("button");
        hire.type = "button";
        hire.className = "panel-action";
        hire.innerHTML = iconLabel("team",
          `Contratar ${role.name.toLowerCase()} · R$ ${role.salaryPerMinute}/min`, 19);
        hire.onclick = () => {
          this.sound.unlock();
          const result = p.hireStaff(role.id);
          if (result.ok) {
            this.sound.build();
            this.toast(`${role.name} contratado! Salário de R$ ${role.salaryPerMinute}/min enquanto estiver na equipe.`);
            this.open("team");
          } else {
            this.sound.denied();
          }
        };
        card.append(hire);
      }
      this.content.append(card);
    }

    // Config de automação do jogador (persistida).
    const config = p.getAutomationConfig();
    const configCard = document.createElement("div");
    configCard.className = "panel-card team-card";
    const configTitle = document.createElement("p");
    configTitle.innerHTML = iconLabel("settings", "Configuração da automação", 19);
    const configDesc = document.createElement("small");
    configDesc.textContent =
      "O operador compra lotes de 100 quando os componentes caem abaixo " +
      "do mínimo, sem passar do orçamento por rodada. A prioridade decide " +
      "quem entrega primeiro quando há contrato ativo: pedido normal ou contrato.";
    configCard.append(configTitle, configDesc);
    const mkNumberRow = (labelText, value, step) => {
      const row = document.createElement("label");
      row.className = "config-row";
      const span = document.createElement("span");
      span.textContent = labelText;
      const input = document.createElement("input");
      input.type = "number";
      input.inputMode = "numeric";
      input.min = "0";
      input.step = String(step);
      input.value = String(value);
      row.append(span, input);
      configCard.append(row);
      return input;
    };
    const minInput = mkNumberRow("Estoque mínimo de componentes", config.minComponents, 50);
    const budgetInput = mkNumberRow("Orçamento máximo por rodada (R$)", config.maxBudgetPerBuy, 300);
    const priorityRow = document.createElement("div");
    priorityRow.className = "config-row";
    const priorityLabel = document.createElement("span");
    priorityLabel.textContent = "Prioridade de entrega";
    const priorityBtn = document.createElement("button");
    priorityBtn.type = "button";
    priorityBtn.className = "station-action";
    let contractPriority = config.contractPriority;
    const renderPriority = () => {
      priorityBtn.textContent = contractPriority ? "Contrato primeiro" : "Pedido normal primeiro";
      priorityBtn.setAttribute("aria-pressed", contractPriority ? "true" : "false");
    };
    renderPriority();
    priorityBtn.onclick = () => {
      this.sound.unlock(); this.sound.click();
      contractPriority = !contractPriority;
      renderPriority();
    };
    priorityRow.append(priorityLabel, priorityBtn);
    configCard.append(priorityRow);
    const saveConfig = document.createElement("button");
    saveConfig.type = "button";
    saveConfig.className = "panel-action";
    saveConfig.innerHTML = iconLabel("check", "Salvar configuração", 19);
    saveConfig.onclick = () => {
      this.sound.unlock();
      const saved = p.setAutomationConfig({
        minComponents: Number(minInput.value),
        maxBudgetPerBuy: Number(budgetInput.value),
        contractPriority
      });
      minInput.value = String(saved.minComponents);
      budgetInput.value = String(saved.maxBudgetPerBuy);
      contractPriority = saved.contractPriority;
      renderPriority();
      this.sound.build();
      this.toast(`Automação salva: mínimo ${fmt(saved.minComponents)} · orçamento R$ ${fmt(saved.maxBudgetPerBuy)}/rodada · ${saved.contractPriority ? "contrato" : "pedido"} primeiro.`);
    };
    configCard.append(saveConfig);
    this.content.append(configCard);

    const hint = document.createElement("p");
    hint.textContent = "Você também pode reparar manualmente: chegue perto da estação falhada e segure o botão de reparo. Demitir encerra o salário na hora, sem multa.";
    this.content.append(hint);
  }

  renderBuild() {
    const s = this.save.state;
    const p = this.game.production;
    const limit = p.getStationLimit();
    const used = (s.buildings || []).length;
    const baysFull = used >= limit;
    const intro = document.createElement("p");
    intro.textContent = `Saldo: R$ ${fmt(s.money)} · Estações: ${used}/${limit} baias · Componentes: ${fmt(s.components || 0)}. Estações consomem 1 componente por unidade; compre lotes de ${fmt(p.getComponentLot())} no depósito (oeste). Novas tecnologias desbloqueiam com entregas.`;
    this.content.append(intro);
    if (baysFull) {
      const warn = document.createElement("p");
      warn.className = "factory-warning";
      warn.textContent = p.getExpansionLevel() >= EXPANSION_MAX_LEVEL
        ? `Todas as ${limit} baias ocupadas — expansão máxima atingida.`
        : `Sem baias livres (${used}/${limit}). Compre a expansão em Fábrica › Expansão para liberar +${BAYS_PER_EXPANSION} baias.`;
      this.content.append(warn);
    }
    for (const spec of this.building.catalog()) {
      const unlocked = this.building.isUnlocked(spec);
      const reason = this.building.buildBlockReason(spec.type);
      const card = document.createElement("div");
      card.className = "panel-card";
      const b = document.createElement("button");
      b.type = "button";
      b.className = "panel-action";
      b.disabled = reason !== null;
      const rateText = spec.rate
        ? `${fmt(spec.rate * p.getEfficiencyMultiplier())} un/min`
        : "+1.000 capacidade de componentes";
      const blockText = reason === "bays" ? " · sem baia livre (expansão)"
        : reason === "tier" ? " · desbloqueia após pedido"
        : reason === "money" ? " · saldo insuficiente" : "";
      b.innerHTML = iconLabel("factory",
        `${spec.name} — R$ ${fmt(spec.cost)} · ${rateText}${blockText}`, 20);
      const d = document.createElement("small");
      d.textContent = spec.desc;
      card.append(b, d);
      this.content.append(card);
      b.onclick = () => {
        this.sound.unlock();
        if (this.building.build(spec.type)) {
          this.sound.build();
          this.game?.feedback?.("build");
          this.toast(spec.name + " construída!");
          this.renderBuild();
        } else {
          this.sound.denied();
          const r = this.building.buildBlockReason(spec.type);
          this.toast(r === "bays"
            ? "Sem baias livres — compre a expansão em Fábrica › Expansão."
            : "Saldo insuficiente ou tecnologia bloqueada");
        }
      };
    }
  }

  // Painel Fábrica com sub-abas (VS10): Produção / P&D / Expansão —
  // o menu inferior continua com 6 botões (não espreme o mobile).
  renderFactory() {
    const tab = this._factoryTab || "production";
    const tabs = document.createElement("div");
    tabs.className = "sub-tabs";
    tabs.setAttribute("role", "tablist");
    for (const [id, label, iconName] of [
      ["production", "Produção", "factory"],
      ["research", "P&D", "flask"],
      ["expansion", "Expansão", "expand"]
    ]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "sub-tab" + (tab === id ? " active" : "");
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", tab === id ? "true" : "false");
      b.innerHTML = iconLabel(iconName, label, 18);
      b.onclick = () => {
        this.sound.unlock(); this.sound.click();
        this._factoryTab = id;
        this.content.innerHTML = "";
        this.renderFactory();
      };
      tabs.append(b);
    }
    this.content.append(tabs);
    if (tab === "research") this.renderResearch();
    else if (tab === "expansion") this.renderExpansion();
    else this.renderFactoryProduction();
  }

  // P&D (VS10): 3 trilhas × 3 níveis, compra atômica, efeito imediato.
  renderResearch() {
    const s = this.save.state, p = this.game.production;
    const research = p.getResearch();
    const intro = document.createElement("p");
    intro.textContent =
      `Pesquisa & Desenvolvimento · Saldo: R$ ${fmt(s.money)}. ` +
      `Eficiência atual: ×${p.getEfficiencyMultiplier().toFixed(2)} · ` +
      `lote de componentes: ${fmt(p.getComponentLot())} · ` +
      `capacidade: ${fmt(p.getComponentCapacity())} · ` +
      `pedido normal: R$ ${fmt(p.getOrderRewardPerUnit())}/un.`;
    this.content.append(intro);
    const effectText = (trackId, level) => {
      if (trackId === "efficiency") {
        return `produção ×${(1 + 0.1 * level).toFixed(2)} sobre a base`;
      }
      if (trackId === "logistics") {
        return `capacidade +${fmt(1000 * level)} · lote ${fmt([100, 200, 300, 500][level])}`;
      }
      return `pedido normal +R$ ${2 * level}/un (contrato/excedente sem bônus)`;
    };
    for (const track of RESEARCH_TRACKS) {
      const level = research[track.id];
      const maxed = level >= RESEARCH_MAX_LEVEL;
      const cost = maxed ? null : RESEARCH_COSTS[level];
      const card = document.createElement("div");
      card.className = "panel-card research-card";
      const title = document.createElement("div");
      title.className = "research-title";
      const pips = "●".repeat(level) + "○".repeat(RESEARCH_MAX_LEVEL - level);
      title.innerHTML = iconLabel("flask",
        `${track.name} · nível ${level}/${RESEARCH_MAX_LEVEL} ${pips}`, 19);
      const desc = document.createElement("small");
      desc.textContent = `${track.desc} Agora: ${effectText(track.id, level)}.` +
        (maxed ? "" : ` Próximo nível: ${effectText(track.id, level + 1)}.`);
      const b = document.createElement("button");
      b.type = "button";
      b.className = "panel-action";
      b.disabled = maxed || s.money < cost;
      b.innerHTML = iconLabel("bolt", maxed
        ? `${track.name} no nível máximo`
        : `Pesquisar ${track.name} nível ${level + 1} · R$ ${fmt(cost)}` +
          (s.money < cost ? " · saldo insuficiente" : ""), 19);
      b.onclick = () => {
        this.sound.unlock();
        const result = p.buyResearch(track.id);
        if (result.ok) {
          this.sound.build();
          this.content.innerHTML = "";
          this.renderFactory();
        } else {
          this.sound.denied();
          this.toast(result.reason === "money"
            ? `Saldo insuficiente para o P&D (R$ ${fmt(result.cost)}). Nada foi cobrado.`
            : "Não foi possível pesquisar agora.");
        }
      };
      card.append(title, desc, b);
      this.content.append(card);
    }
    const hint = document.createElement("p");
    hint.textContent = "P&D é permanente e vale na hora: eficiência também offline, logística também para o operador, qualidade só no pedido normal.";
    this.content.append(hint);
  }

  // Expansão (VS10): +4 baias por nível (8→12→16), fileira nova ao sul
  // já marcada no chão (âmbar = bloqueada, teal = livre).
  renderExpansion() {
    const s = this.save.state, p = this.game.production;
    const level = p.getExpansionLevel();
    const limit = p.getStationLimit();
    const used = (s.buildings || []).length;
    const maxed = level >= EXPANSION_MAX_LEVEL;
    const cost = maxed ? null : EXPANSION_COSTS[level];
    const intro = document.createElement("p");
    intro.textContent =
      `Baias de estação: ${used}/${limit} ocupadas · expansão nível ` +
      `${level}/${EXPANSION_MAX_LEVEL} · Saldo: R$ ${fmt(s.money)}. ` +
      `As baias bloqueadas estão marcadas em âmbar no chão, ao sul da ` +
      `fábrica; ao expandir, a fileira nova libera na hora.`;
    this.content.append(intro);
    const card = document.createElement("div");
    card.className = "panel-card research-card";
    const title = document.createElement("div");
    title.className = "research-title";
    title.innerHTML = iconLabel("expand",
      maxed ? `Expansão máxima · ${limit} baias`
        : `Expansão ${level + 1}: ${limit} → ${limit + BAYS_PER_EXPANSION} baias`, 19);
    const desc = document.createElement("small");
    desc.textContent = maxed
      ? "Terreno todo liberado. Novas estações ocupam as baias livres restantes."
      : `Nova fileira de ${BAYS_PER_EXPANSION} baias ao sul, com corredores e acesso ao depósito/expedição preservados. Sem expansão, construir além de ${limit} estações fica bloqueado.`;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "panel-action";
    b.disabled = maxed || s.money < cost;
    b.innerHTML = iconLabel("expand", maxed
      ? "Expansão máxima atingida"
      : `Comprar expansão ${level + 1} · R$ ${fmt(cost)}` +
        (s.money < cost ? " · saldo insuficiente" : ""), 19);
    b.onclick = () => {
      this.sound.unlock();
      const result = p.buyExpansion();
      if (result.ok) {
        this.sound.build();
        this.content.innerHTML = "";
        this.renderFactory();
      } else {
        this.sound.denied();
        this.toast(result.reason === "money"
          ? `Saldo insuficiente para a expansão (R$ ${fmt(result.cost)}). Nada foi cobrado.`
          : "Não foi possível expandir agora.");
      }
    };
    card.append(title, desc, b);
    this.content.append(card);
  }

  renderFactoryProduction() {
    const s = this.save.state, p = this.game.production;
    const capacity = p.getComponentCapacity();
    const starved = p.isStarved();
    const info = document.createElement("p");
    const size = p.getOrderSize();
    info.textContent =
      `Componentes: ${fmt(s.components || 0)}/${fmt(capacity)} · Acabados: ${fmt(s.finished || 0)} ` +
      `(pedido ${s.ordersDelivered + 1} de ${p.getOrderProduct()}: ${clampOrderDisplay(s.finished, size)}/${size}, ` +
      `recompensa R$ ${fmt(p.getOrderReward())} a R$ ${fmt(p.getOrderRewardPerUnit())}/un, excedente ${fmt(p.getSurplus())}). ` +
      `Produção: ${fmt(p.getProductionRate())} un/min (instalada ${fmt(p.getNominalRate())}` +
      `${p.getResearch().efficiency ? `, eficiência ×${p.getEfficiencyMultiplier().toFixed(2)}` : ""}) · Consumo: ${fmt(p.getConsumptionRate())} comp/min · Baias: ${(s.buildings || []).length}/${p.getStationLimit()}.` +
      (p.salaryPerMinuteTotal() ? ` Salários da equipe: R$ ${fmt(p.salaryPerMinuteTotal())}/min.` : "") +
      (p.getActiveContract()
        ? ` Contrato ativo: ${p.getActiveContract().qty} un, prazo ${fmtCountdown(p.contractSecondsLeft())}.`
        : " Sem contrato ativo (quadro no painel Contratos).");
    this.content.append(info);

    if (starved) {
      const warn = document.createElement("p");
      warn.className = "factory-warning";
      warn.textContent = "Estações paradas — sem componentes. Compre um lote no depósito (oeste).";
      this.content.append(warn);
    }

    const hint = document.createElement("p");
    hint.textContent = "Entregue o pedido e venda o excedente na expedição (leste). Estações automatizadas produzem offline (50%, teto de 2h).";
    this.content.append(hint);

    for (const b of p.getBuildings()) {
      const spec = this.building.catalog().find(x => x.type === b.type);
      const row = document.createElement("div");
      row.className = "station-row";
      const label = document.createElement("span");
      const faulted = isFaulted(b);
      label.textContent = `${spec?.name || b.type} · nível ${b.level}` +
        (spec?.rate ? ` · ${fmt(spec.rate * p.getEfficiencyMultiplier())} un/min` : " · +1.000 capacidade") +
        (b.automated ? " · automatizada" : "") +
        (faulted ? ` · PARADA — falha ${FAULT_LABELS[b.faultType] || ""}` : "") +
        (starved && spec?.rate && !faulted ? " · parada (sem componentes)" : "");
      row.append(label);
      if (spec?.rate) {
        // Barra de condição (VS08): verde >40, âmbar ≤40, vermelha em falha.
        const condition = Math.round(conditionOf(b));
        const wrap = document.createElement("div");
        wrap.className = "condition-wrap";
        const bar = document.createElement("div");
        bar.className = "condition-bar" + (faulted ? " fault" : isWarning(b) ? " warn" : "");
        bar.dataset.conditionFor = b.id;
        const fill = document.createElement("span");
        fill.style.width = `${condition}%`;
        bar.append(fill);
        const text = document.createElement("small");
        text.dataset.conditionTextFor = b.id;
        text.textContent = `Condição ${condition}%`;
        wrap.append(bar, text);
        row.append(wrap);
      }
      if (spec?.rate && !b.automated) {
        const cost = this.building.automationCost(b);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "station-action";
        btn.disabled = s.money < cost;
        btn.innerHTML = iconLabel("bolt", `Automatizar · R$ ${fmt(cost)}`, 18);
        btn.onclick = () => {
          this.sound.unlock();
          const result = this.building.automate(b.id);
          if (result.ok) {
            this.sound.build();
            this.game?.feedback?.("build");
            this.toast(`${spec.name} automatizada! Produz offline a 50% (teto 2h).`);
            this.open("factory");
          } else {
            this.sound.denied();
            this.toast("Saldo insuficiente para automatizar");
          }
        };
        row.append(btn);
      }
      this.content.append(row);
    }
  }

  // Chamado pelo ProductionSystem após persistir a concessão.
  onMissionsCompleted(completed) {
    for (const m of completed) {
      const reward = [
        m.reward.money ? `+R$ ${fmt(m.reward.money)}` : "",
        m.grantedComponents ? `+${m.grantedComponents} componentes` : ""
      ].filter(Boolean).join(" · ");
      this.toast(`Missão concluída: ${m.title}${reward ? " · " + reward : ""}`);
    }
    this.refresh(this.save.state);
  }

  // Balão de fala da Fernanda: DOM projetado pelo Game (x/y em px da
  // tela). Nunca cobre o HUD: y é clampado abaixo da faixa dos chips.
  updateFernandaBubble(screen, text) {
    const bubble = document.querySelector("#fernanda-bubble");
    if (!bubble) return;
    if (!screen || !text || !this.panel.classList.contains("hidden")) {
      bubble.classList.add("hidden");
      return;
    }
    if (bubble.textContent !== text) bubble.textContent = text;
    const x = Math.max(110, Math.min(window.innerWidth - 110, screen.x));
    // Abaixo do HUD e acima dos botões contextuais, sem cobrir a Fernanda.
    const y = Math.max(170, Math.min(window.innerHeight - 260, screen.y));
    bubble.style.left = `${x}px`;
    bubble.style.top = `${y}px`;
    bubble.classList.remove("hidden");
  }

  toast(t) {
    const e = document.querySelector("#toast");
    e.textContent = t;
    e.classList.add("show");
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => e.classList.remove("show"), 2200);
  }

  // Banner discreto do modo demo v31 (sempre visível na demo, com
  // saída de um toque de volta ao save real intacto).
  showDemoBanner(onExit) {
    this.hideDemoBanner();
    const bar = document.createElement("div");
    bar.id = "demo-banner";
    const text = document.createElement("span");
    text.textContent = "Modo demo — seu progresso real está guardado";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Sair da demo";
    button.onclick = () => onExit?.();
    bar.append(text, button);
    document.querySelector("#game-root").append(bar);
    this._demoBanner = bar;
  }

  hideDemoBanner() {
    this._demoBanner?.remove?.();
    this._demoBanner = null;
    document.querySelector("#demo-banner")?.remove?.();
  }

  // Aviso de atualização do service worker: nunca troca recursos no meio
  // da sessão; o jogador recarrega quando quiser (autosave protege).
  showUpdateNotice(onReload) {
    if (document.querySelector("#update-notice")) return;
    // "Depois" vale para a sessão inteira (v26: o banner não
    // reaparece a cada updatefound da mesma versão esperando).
    try {
      if (sessionStorage.getItem("fernanda-care-update-dismissed")) return;
    } catch (e) { /* sem sessionStorage: mostra uma vez por chamada */ }
    const bar = document.createElement("div");
    bar.id = "update-notice";
    const text = document.createElement("span");
    text.textContent = "Nova versão disponível.";
    const button = document.createElement("button");
    button.textContent = "Recarregar";
    button.onclick = () => { bar.remove(); onReload?.(); };
    const dismiss = document.createElement("button");
    dismiss.textContent = "Depois";
    dismiss.className = "dismiss";
    dismiss.onclick = () => {
      try { sessionStorage.setItem("fernanda-care-update-dismissed", "1"); } catch (e) {}
      bar.remove();
    };
    bar.append(text, button, dismiss);
    document.querySelector("#game-root").append(bar);
  }

  // Overlay de diagnóstico só com ?debug=perf: discreto, sem cobrir texto
  // do HUD (canto superior direito, abaixo dos chips) e sem capturar toque.
  startDebugOverlay() {
    if (this._debugEl) return;
    const el = document.createElement("div");
    el.id = "debug-perf";
    document.querySelector("#game-root").append(el);
    this._debugEl = el;
    const render = () => {
      const d = this.game?.diagnostics?.() || {};
      const lines = [
        `build ${d.build || BUILD_ID}`,
        `cache ${d.cache || "—"}`,
        `fps ${Math.round(d.fps || 0)} avg · ${Math.round(d.fpsInstant || 0)} inst`,
        `frame ${(d.frameTimeMs || 0).toFixed(1)} ms`,
        `draw ${d.drawCalls ?? "—"} · tri ${d.triangles ?? "—"}`,
        `dpr ${d.dpr ?? "—"} · webgl ${d.webgl || "—"}`,
        `qualidade ${d.qualityLabel || d.qualityLevel || "—"} · janela ${d.qualityWindowFps ?? "—"} fps`,
        `cutaway ${d.cutawayInside ? "dentro" : "fora"} · parede sul ${d.southWallOpacity ?? "—"}${d.demo ? " · DEMO" : ""}`,
        `comp ${d.components ?? "—"} · acab ${d.finished ?? "—"}${d.starved ? " · FAMINTO" : ""}`
      ];
      el.textContent = lines.join("\n");
    };
    render();
    this._debugTimer = setInterval(render, 500);
  }
}
