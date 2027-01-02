import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js";
import { GAME, BUILD_ID, DEBUG_PERF } from "../config/gameConfig.js";
import { QUALITY } from "../config/qualityConfig.js";
import { SceneManager } from "./SceneManager.js";
import { GameLoop } from "./GameLoop.js";
import { Renderer } from "../rendering/Renderer.js";
import { Lighting } from "../rendering/Lighting.js";
import { Environment } from "../rendering/Environment.js";
import { Effects } from "../rendering/Effects.js";
import { World } from "../world/World.js";
import { Buildings } from "../world/Buildings.js";
import { makeMaterials } from "../rendering/Materials.js";
import { Player } from "../characters/Player.js";
import { Ravena } from "../characters/Ravena.js";
import { Fernanda, FERNANDA_POS, fernandaLine, isNearFernanda } from "../characters/Fernanda.js";
import { CameraController } from "../camera/CameraController.js";
import { ProductionSystem } from "../gameplay/ProductionSystem.js";
import { CollisionWorld, PLAYER_RADIUS } from "../world/Collision.js";
import { StockPoints, DEPOT_POINT, SHIPPING_POINT } from "../world/StockPoints.js";
import { stationPosition } from "../world/Buildings.js";
import { MaintainerAgents } from "../gameplay/MaintenanceSystem.js";
import { StaffAgents } from "../gameplay/StaffSystem.js";
import { TeamVisuals } from "../characters/TeamVisuals.js";
import { objectiveTarget } from "../gameplay/Objective.js";
import { isFreshState } from "../save/SaveSchema.js";
import { buildDemoState, isDemoRequest } from "../save/DemoSave.js";
import { AdaptiveQuality } from "../rendering/AdaptiveQuality.js";

export class Game {
  constructor({ canvas, save, ui, input }) {
    this.canvas = canvas;
    this.save = save;
    this.ui = ui;
    this.input = input;
    this.THREE = THREE;
    this.manager = new SceneManager(THREE);
    this.renderer = new Renderer(THREE, canvas, QUALITY);
    this.lighting = new Lighting(THREE, this.manager.scene, QUALITY);
    this.environment = new Environment(THREE, this.manager);
    this.effects = new Effects(THREE, this.manager);
    this.world = new World(THREE, this.manager);
    this.worldMaterials = makeMaterials(THREE);
    this.buildings3D = new Buildings(THREE, this.manager, this.worldMaterials);
    this.stockPoints = new StockPoints(THREE, this.manager, this.worldMaterials);
    this.collision = new CollisionWorld();
    this.player = new Player(THREE, this.manager, this.collision);
    this.ravena = new Ravena(THREE, this.manager);
    this.fernanda = new Fernanda(THREE, this.manager, this.worldMaterials);
    this.camera = new CameraController(THREE, this.renderer.camera, this.player.root, canvas, GAME.camera);
    this.production = new ProductionSystem(save, ui);
    this.production.onBuildingBuilt = () => this.syncStations();
    // VS08: agentes + rigs dos manutentores (lógica pura + visual).
    this.maintainerAgents = new MaintainerAgents();
    // VS09: operador logístico + expedidor (agentes).
    this.staffAgents = new StaffAgents();
    // v28: visual da equipe unificado (painel conta = mundo mostra).
    this.teamVisuals = new TeamVisuals(THREE, this.manager, this.worldMaterials);
    this.maintainerVisuals = this.teamVisuals.maintainers;
    this.staffVisuals = this.teamVisuals.staff;
    // Qualidade adaptativa v31 (começa na alta, pixelRatio até 2).
    this.adaptiveQuality = new AdaptiveQuality({
      devicePixelRatio: typeof devicePixelRatio !== "undefined"
        ? devicePixelRatio : 2
    });
    this._applyQualityLevel();
    this.debugColliderGroup = null;
    this.debugPlayerCircle = null;
    this.loop = new GameLoop(dt => this.update(dt), () => this.render());

    this.resize = this.resize.bind(this);
    this.resizeQueued = false;
    this.scheduleResize = () => {
      if (this.resizeQueued) return;
      this.resizeQueued = true;
      // iOS Safari can dispatch orientationchange before the layout viewport
      // has its final dimensions. Wait two frames before measuring the root.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        this.resizeQueued = false;
        this.resize();
      }));
    };
    window.addEventListener("resize", this.scheduleResize, { passive: true });
    window.addEventListener("orientationchange", this.scheduleResize, { passive: true });
    window.addEventListener("pageshow", this.scheduleResize, { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", this.scheduleResize, { passive: true });
    }
    if (window.ResizeObserver) {
      this.viewportObserver = new ResizeObserver(this.scheduleResize);
      this.viewportObserver.observe(document.querySelector("#game-root"));
    }

    this.input.attach(this.player, this.camera);
    this.ui.bind(this);
    // v28: clicar/tocar na Fernanda perto dela abre as missões
    // (antes o clique no corpo não fazia nada). Longe, só orienta.
    this.canvas.addEventListener("pointerdown", event => {
      if (this.ui.titleOpen || !this.ui.panel.classList.contains("hidden")) return;
      const rect = this.canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, this.camera.camera);
      const hits = ray.intersectObject(this.fernanda.root, true);
      if (!hits.length) return;
      if (isNearFernanda(this.player.root.position)) {
        this.ui.open("missions");
      } else {
        this.ui.toast("A Fernanda está no escritório, no canto noroeste do galpão. Chegue perto para falar com ela.");
      }
    });
  }

  start() {
    this.save.load();
    // Modo demo (?demo=completo): vitrine em memória, save real
    // guardado intacto e escrita bloqueada (SaveManager.enterDemo).
    const demoRequested = typeof location !== "undefined" &&
      isDemoRequest(location.search);
    if (demoRequested) this.save.enterDemo(buildDemoState());
    this.save.startAutosave();
    this.save.attachLifecycle();
    this.environment.build();
    this.world.build();
    this.stockPoints.build();
    this.syncStations();
    this.teamVisuals.sync(this.save.state);
    this.player.build(this.collision.findSpawn());
    this.ravena.build();
    this.fernanda.build();
    this.camera.update(0);
    this.world.update(0, this.player.root.position, this.camera.camera.position);
    this.resize();
    // Offline C2: processa e persiste antes do toast resumo.
    // Na demo não há offline (vitrine nasce pronta, sem tocar no real).
    const offline = this.save.demo
      ? { units: 0, faults: [] }
      : this.production.applyOffline(Date.now());
    // VS09: contrato só expira em tempo de jogo; ao reabrir, processa
    // uma vez se o gameTime salvo já passou do prazo (ausência não
    // avança o prazo, então normalmente não expira aqui).
    this.production.checkContractExpiry();
    // VS11: campanha também anda em gameTime; fim processado uma vez.
    this.production.checkCampaignExpiry();
    this.ui.refresh(this.save.state);
    this.stockPoints.setLevels(
      this.save.state.components, this.save.state.finished,
      this.production.getComponentCapacity()
    );
    this.loop.start();
    document.querySelector("#loading").classList.add("hidden");
    // VS11 primeira sessão: tela inicial só em save novo (quem tem
    // progresso entra direto; tela inicial volta pelo Configurações).
    // Boas-vindas da Fernanda uma única vez, após o Continuar.
    if (this.save.demo) {
      this.ui.showDemoBanner(() => this.exitDemo());
      this.ui.toast("Modo demo: fábrica completa de vitrine. Seu progresso real está guardado.");
    } else if (isFreshState(this.save.state)) {
      this.ui.showTitleScreen();
    } else {
      this.ui.showWelcomeIfNeeded();
    }
    if (offline.units > 0) {
      this.ui.toast(
        `Enquanto você estava fora, as estações automatizadas produziram ` +
        `${offline.units.toLocaleString("pt-BR")} produtos acabados.` +
        (offline.faults?.length
          ? ` ${offline.faults.length} estação(ões) falhou(aram) e parou(aram).`
          : "")
      );
    } else if (offline.faults?.length) {
      this.ui.toast("Uma estação falhou enquanto você estava fora e está parada.");
    }
  }

  // Entra na demo a partir do jogo (Configurações): troca o estado em
  // memória e ressincroniza estações/equipe/UI. Save real intacto.
  enterDemo() {
    if (this.save.demo) return false;
    if (!this.save.enterDemo(buildDemoState())) return false;
    this._afterStateSwap();
    this.ui.showDemoBanner(() => this.exitDemo());
    this.ui.toast("Modo demo: fábrica completa de vitrine. Seu progresso real está guardado.");
    return true;
  }

  exitDemo() {
    if (!this.save.exitDemo()) return false;
    this._afterStateSwap();
    this.ui.hideDemoBanner();
    this.ui.toast("Você voltou ao seu progresso real.");
    return true;
  }

  _afterStateSwap() {
    this.production.acc = 0;
    this.maintainerAgents.agents.clear();
    this.staffAgents.agents.clear();
    this.syncStations();
    this.teamVisuals.sync(this.save.state);
    this.ui.refresh(this.save.state);
    this.stockPoints.setLevels(
      this.save.state.components, this.save.state.finished,
      this.production.getComponentCapacity());
  }

  _applyQualityLevel() {
    const level = this.adaptiveQuality.level;
    this.renderer.setPixelRatio(this.adaptiveQuality.pixelRatio);
    this.lighting.setShadowQuality(level);
    this.effects.setDensity(level.effectsDensity);
  }

  // Estações 3D + colliders dinâmicos sempre em sincronia; jogador é
  // empurrado para fora se uma estação nascer onde ele estava.
  syncStations() {
    this.buildings3D.sync(
      this.save.state.buildings, this.save.state.expansion || 0);
    this.collision.setStations(this.save.state.buildings);
    this.player.resolveOverlap();
    if (DEBUG_PERF) this.refreshDebugColliders();
  }

  // Contornos dos colliders só com ?debug=perf (nunca no jogo normal).
  refreshDebugColliders() {
    const T = THREE;
    if (!this.debugColliderGroup) {
      this.debugColliderGroup = new T.Group();
      this.manager.add(this.debugColliderGroup);
      const circlePoints = [];
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        circlePoints.push(new T.Vector3(Math.cos(a) * PLAYER_RADIUS, 0.07, Math.sin(a) * PLAYER_RADIUS));
      }
      const circleGeo = new T.BufferGeometry().setFromPoints(circlePoints);
      this.debugPlayerCircle = new T.LineLoop(circleGeo,
        new T.LineBasicMaterial({ color: 0x00ffcc, depthTest: false, transparent: true, opacity: 0.95 }));
      this.debugPlayerCircle.renderOrder = 999;
      this.manager.add(this.debugPlayerCircle);
    }
    for (const child of [...this.debugColliderGroup.children]) {
      this.debugColliderGroup.remove(child);
      child.geometry?.dispose();
      child.material?.dispose();
    }
    const material = new T.LineBasicMaterial({ color: 0xff2fd6, depthTest: false, transparent: true, opacity: 0.9 });
    for (const box of this.collision.all) {
      const y = 0.07;
      const points = [
        new T.Vector3(box.minX, y, box.minZ), new T.Vector3(box.maxX, y, box.minZ),
        new T.Vector3(box.maxX, y, box.maxZ), new T.Vector3(box.minX, y, box.maxZ)
      ];
      const line = new T.LineLoop(new T.BufferGeometry().setFromPoints(points), material);
      line.renderOrder = 999;
      this.debugColliderGroup.add(line);
    }
  }

  update(dt) {
    // Tela inicial aberta pausa o mundo (produção/prazos/salários não
    // andam atrás dela); render continua para o fundo vivo.
    if (this.ui.titleOpen) {
      this.ui.updateFernandaBubble(null, "");
      this.ui.updateObjectiveIndicator(null, 0, "", null);
      this.camera.update(dt);
      this.world.update(dt, this.player.root.position, this.camera.camera.position);
      return;
    }
    this.player.update(dt, this.input.vector);
    if (this.debugPlayerCircle) {
      this.debugPlayerCircle.position.set(this.player.root.position.x, 0, this.player.root.position.z);
    }
    this.ravena.update(dt, this.player.root.position, this.player.root.rotation.y, this.collision);
    this.fernanda.update(dt, this.player.root.position);
    this.environment.update(dt);
    this.effects.update(dt);
    this._updateFernandaBubble();
    this.camera.update(dt);
    this.world.update(dt, this.player.root.position, this.camera.camera.position);
    this.production.update(dt);
    this.maintainerAgents.update(dt, this.production, this.collision);
    this.staffAgents.update(dt, this.production, this.collision);
    this.teamVisuals.sync(this.save.state);
    this.teamVisuals.update(
      dt, this.maintainerAgents.agents, this.staffAgents.agents);
    this.buildings3D.update(dt, this.production.isStarved(),
      this.save.state.buildings.map(b => ({
        condition: b.condition, faultType: b.faultType
      })));
    this.stockPoints.setLevels(
      this.save.state.components, this.save.state.finished,
      this.production.getComponentCapacity()
    );
    this.ui.updateContextAction(this.player.root.position);
    this._updateObjectiveIndicator();
  }

  // Indicador discreto de objetivo (VS11): projeta o alvo atual
  // (Objective.js) e gira a setinha na direção dele a partir do centro
  // da tela. Some quando perto do alvo, sem alvo ou com painel aberto.
  _updateObjectiveIndicator() {
    const s = this.save.state;
    const p = this.production;
    const faulted = p.getFaultedBuildings()[0];
    const target = objectiveTarget({
      machineBuilt: s.machineBuilt,
      faultedIndex: faulted ? s.buildings.indexOf(faulted) : -1,
      canDeliverOrder: p.canDeliverOrder(),
      canDeliverContract: p.canDeliverContract(),
      starved: p.isStarved(),
      components: s.components || 0,
      missionId: p.getCurrentMission()?.id || null,
      buildingsCount: (s.buildings || []).length
    });
    if (!target) {
      this.ui.updateObjectiveIndicator(null, 0, "", null);
      return;
    }
    const playerPos = this.player.root.position;
    const distance = Math.hypot(target.x - playerPos.x, target.z - playerPos.z);
    if (distance < 3.2) {
      this.ui.updateObjectiveIndicator(null, 0, "", null);
      return;
    }
    const v = new THREE.Vector3(target.x, 1.6, target.z);
    v.project(this.camera.camera);
    const screen = {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight
    };
    // Ângulo da seta: 0 = para cima na tela, sentido horário.
    const angle = Math.atan2(
      screen.x - window.innerWidth / 2,
      -(screen.y - window.innerHeight / 2)) * 180 / Math.PI;
    this.ui.updateObjectiveIndicator(screen, angle, target.label, distance);
  }

  // Feedback visual v21: partículas no ponto da ação + "+R$" flutuante
  // na expedição. Só apresentação — economia/save intactos.
  feedback(kind, data = {}) {
    const points = {
      buy: { x: DEPOT_POINT.x, y: 1.8, z: DEPOT_POINT.z },
      deliver: { x: SHIPPING_POINT.x, y: 2, z: SHIPPING_POINT.z },
      sell: { x: SHIPPING_POINT.x, y: 2, z: SHIPPING_POINT.z },
      build: stationPosition(Math.max(0, this.save.state.buildings.length - 1)),
      repair: data.buildingIndex != null
        ? stationPosition(data.buildingIndex)
        : stationPosition(0)
    };
    const pos = points[kind];
    if (!pos) return;
    this.effects.burst(pos, {
      count: kind === "deliver" ? 42 : 26
    });
    if ((kind === "deliver" || kind === "sell") && data.amount) {
      const v = new THREE.Vector3(pos.x, pos.y + 1.2, pos.z);
      v.project(this.camera.camera);
      if (v.z <= 1) {
        this.ui.floater?.(`+R$ ${Math.floor(data.amount).toLocaleString("pt-BR")}`, {
          x: (v.x * 0.5 + 0.5) * window.innerWidth,
          y: (-v.y * 0.5 + 0.5) * window.innerHeight
        });
      }
    }
  }

  // Balão da Fernanda só quando perto: projeta a cabeça dela para a tela
  // e entrega ao UIManager (que clampa abaixo do HUD).
  _updateFernandaBubble() {
    const playerPos = this.player.root.position;
    if (!isNearFernanda(playerPos)) {
      this.ui.updateFernandaBubble(null, "");
      return;
    }
    const v = new THREE.Vector3(FERNANDA_POS.x, 3.1, FERNANDA_POS.z);
    v.project(this.camera.camera);
    if (v.z > 1) {
      this.ui.updateFernandaBubble(null, "");
      return;
    }
    const screen = {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight
    };
    const mission = this.production.getCurrentMission();
    const text = fernandaLine(mission, this.save.state, this.production.getOrderProduct());
    this.ui.updateFernandaBubble(screen, text);
  }

  render() {
    this.renderer.render(this.manager.scene, this.camera.camera);
    // Qualidade adaptativa: alimenta o frame medido e aplica a troca
    // de nível (pixelRatio/sombras/efeitos) quando a histerese decide.
    if (this.renderer.frameTimeMs > 0) {
      this.adaptiveQuality.feed(this.renderer.frameTimeMs, performance.now());
      if (this.adaptiveQuality.changed) this._applyQualityLevel();
    }
  }

  resize() {
    const root = document.querySelector("#game-root");
    const rect = root.getBoundingClientRect();
    // The root's CSS layout box is the source of truth. visualViewport can
    // report stale portrait dimensions for a moment after iPhone rotation.
    const w = Math.max(1, Math.round(rect.width || root.clientWidth || window.innerWidth));
    const h = Math.max(1, Math.round(rect.height || root.clientHeight || window.innerHeight));
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.renderer.resize(w, h);
    this.camera.resize(w / h);
  }

  diagnostics() {
    return {
      build: BUILD_ID,
      cache: this.activeCache || null,
      fps: this.renderer.fps,
      fpsInstant: this.renderer.fpsInstant,
      frameTimeMs: this.renderer.frameTimeMs,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      dpr: this.renderer.getPixelRatio(),
      webgl: this.renderer.webglState(),
      saveDirty: !!this.save.dirty,
      lastSavedAt: this.save.state.lastSavedAt || 0,
      components: this.save.state.components,
      finished: this.save.state.finished,
      starved: this.production.isStarved(),
      orderSize: this.production.getOrderSize(),
      orderProduct: this.production.getOrderProduct(),
      mission: this.production.getCurrentMission()?.id || null,
      missionsDone: (this.save.state.missionsDone || []).length,
      // VS08: condição/falhas/equipe no diagnóstico.
      conditions: this.save.state.buildings.map(b =>
        Math.round(b.condition ?? 100)),
      faults: this.production.getFaultedBuildings().map(b => b.faultType),
      maintainers: (this.save.state.maintainers || []).length,
      maintainersUnpaid: (this.save.state.maintainers || [])
        .filter(m => m.unpaid).length,
      salaryPerMinute: this.production.salaryPerMinuteTotal(),
      // VS09: contratos/equipe logística/config no diagnóstico.
      gameTime: Math.floor(this.save.state.gameTime || 0),
      contractActive: !!this.production.getActiveContract(),
      contractSecondsLeft: this.production.contractSecondsLeft(),
      staff: (this.save.state.staff || []).map(m => m.role),
      automationConfig: this.production.getAutomationConfig(),
      reservedFinished: this.production.getTotalReserve(),
      surplus: this.production.getSurplus(),
      // VS10: P&D/expansão no diagnóstico.
      research: this.production.getResearch(),
      expansion: this.production.getExpansionLevel(),
      stationLimit: this.production.getStationLimit(),
      componentLot: this.production.getComponentLot(),
      efficiencyMultiplier: this.production.getEfficiencyMultiplier(),
      orderRewardPerUnit: this.production.getOrderRewardPerUnit(),
      // VS11: reputação/campanha/primeira sessão no diagnóstico.
      reputation: this.production.getReputation(),
      reputationLevel: this.production.getReputationLevel().id,
      contractBonusRatio: this.production.getContractBonusBreakdown().bonusRatio,
      campaign: this.production.getActiveCampaign()?.id || null,
      campaignSecondsLeft: this.production.campaignSecondsLeft(),
      tutorialWelcomeSeen: this.save.state.tutorialWelcomeSeen === true,
      // v31: qualidade adaptativa, cutaway e demo no diagnóstico.
      qualityLevel: this.adaptiveQuality.level.id,
      qualityLabel: this.adaptiveQuality.level.label,
      qualityWindowFps: Math.round(this.adaptiveQuality.lastWindowFps),
      cutawayInside: this.world.cutaway?.inside ?? null,
      southWallOpacity: this.world.cutaway
        ? Math.round(this.world.cutaway.southOpacity * 100) / 100 : null,
      demo: this.save.demo === true
    };
  }
}
