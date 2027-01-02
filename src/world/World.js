// Mundo v31: chão/pátio + galpão completo + props externos fundidos
// por material; parede sul e teto do galpão ficam em grupos próprios
// (cutaway por opacidade) e luzes internas acendem dentro do galpão.
import { makeMaterials } from "../rendering/Materials.js";
import { mergeByMaterial } from "../rendering/mergeStatic.js";
import { Ground } from "./Ground.js";
import { Factory } from "./Factory.js";
import { Props } from "./Props.js";
import { cutawayTarget, fadeToward, initialCutawayInside } from "./Cutaway.js";

export class World {
  constructor(T, manager) {
    this.T = T;
    this.manager = manager;
    this.m = makeMaterials(T);
    this.root = new T.Group();
    this.root.name = "world-static";
    this.factory = null;
    this.interiorLights = [];
    this._cutawayInside = true; // spawn já dentro do galpão
    this._southOpacity = 1;
    this._roofOpacity = 1;
    this._lightLevel = 0;
    this.cutaway = null;
  }

  build() {
    new Ground(this.T, this.root, this.m).build();
    this.factory = new Factory(this.T, this.root, this.m).build();
    // Cutaway: parede sul/teto fundem por material DENTRO do próprio
    // grupo (poucos meshes) e ficam fora do merge estático geral,
    // para a opacidade continuar viva por frame.
    if (this.factory.southWall) {
      mergeByMaterial(this.T, this.factory.southWall,
        { castShadow: false, receiveShadow: true });
      (this.factory.southWall.userData ??= {}).noMerge = true;
    }
    if (this.factory.roof) {
      mergeByMaterial(this.T, this.factory.roof,
        { castShadow: false, receiveShadow: false });
      (this.factory.roof.userData ??= {}).noMerge = true;
    }
    new Props(this.T, this.root, this.m).build();
    mergeByMaterial(this.T, this.root, { castShadow: false, receiveShadow: true });
    // Luz interna quente (2 pontos, sem sombra): acende no cutaway
    // para o interior ler como galpão iluminado, não caixa escura.
    if (this.T.PointLight) {
      for (const x of [-13, 5]) {
        const light = new this.T.PointLight(0xffe6bd, 0, 34, 1.6);
        light.position.set(x, 4.9, 2);
        light.name = "hall-interior-light";
        this.root.add(light);
        this.interiorLights.push(light);
      }
    }
    this.manager.add(this.root);
    return this;
  }

  // Cutaway por frame: estado com histerese + opacidades interpoladas
  // (transição suave, sem piscar na soleira da porta).
  update(dt, playerPos, cameraPos) {
    if (!this.factory) return null;
    if (this.cutaway === null && playerPos) {
      this._cutawayInside = initialCutawayInside(playerPos);
    }
    const target = cutawayTarget(playerPos, cameraPos, this._cutawayInside);
    this._cutawayInside = target.inside;
    this._southOpacity = fadeToward(this._southOpacity, target.southOpacity, dt);
    this._roofOpacity = fadeToward(this._roofOpacity, target.roofOpacity, dt);
    this._lightLevel = fadeToward(this._lightLevel, target.interiorLights, dt);
    this.factory.setCutawayOpacity(this._southOpacity, this._roofOpacity);
    for (const light of this.interiorLights) {
      light.intensity = this._lightLevel * 55;
    }
    this.cutaway = {
      ...target,
      southOpacity: this._southOpacity,
      roofOpacity: this._roofOpacity
    };
    return this.cutaway;
  }
}
