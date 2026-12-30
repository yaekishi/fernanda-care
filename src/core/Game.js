import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js";
import { GAME } from "../config/gameConfig.js";
import { QUALITY } from "../config/qualityConfig.js";
import { SceneManager } from "./SceneManager.js";
import { GameLoop } from "./GameLoop.js";
import { Renderer } from "../rendering/Renderer.js";
import { Lighting } from "../rendering/Lighting.js";
import { World } from "../world/World.js";
import { Buildings } from "../world/Buildings.js";
import { makeMaterials } from "../rendering/Materials.js";
import { Player } from "../characters/Player.js";
import { Ravena } from "../characters/Ravena.js";
import { CameraController } from "../camera/CameraController.js";
import { ProductionSystem } from "../gameplay/ProductionSystem.js";

export class Game {
  constructor({ canvas, save, ui, input }) {
    this.canvas = canvas;
    this.save = save;
    this.ui = ui;
    this.input = input;
    this.THREE = THREE;
    this.manager = new SceneManager(THREE);
    this.renderer = new Renderer(THREE, canvas, QUALITY);
    this.lighting = new Lighting(THREE, this.manager.scene);
    this.world = new World(THREE, this.manager);
    this.worldMaterials = makeMaterials(THREE);
    this.buildings3D = new Buildings(THREE, this.manager, this.worldMaterials);
    this.player = new Player(THREE, this.manager);
    this.ravena = new Ravena(THREE, this.manager);
    this.camera = new CameraController(THREE, this.renderer.camera, this.player.root, canvas, GAME.camera);
    this.production = new ProductionSystem(save, ui);
    this.production.onBuildingBuilt = () => this.buildings3D.sync(this.save.state.buildings);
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
  }

  start() {
    this.save.load();
    this.world.build();
    this.buildings3D.sync(this.save.state.buildings);
    this.player.build();
    this.ravena.build();
    this.camera.update(0);
    this.resize();
    this.ui.refresh(this.save.state);
    this.loop.start();
    document.querySelector("#loading").classList.add("hidden");
  }

  update(dt) {
    this.player.update(dt, this.input.vector);
    this.ravena.update(dt, this.player.root.position);
    this.camera.update(dt);
    this.production.update(dt);
    this.buildings3D.update(dt);
  }

  render() {
    this.renderer.render(this.manager.scene, this.camera.camera);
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
      fps: this.renderer.fps,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      dpr: this.renderer.getPixelRatio()
    };
  }
}
