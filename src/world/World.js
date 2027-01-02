// Mundo estático v21: chão + galpão + props montados num grupo e
// fundidos por material (mergeStatic) — de ~330 meshes para ~15 draw
// calls, mesmo visual. Recebe sombra; não projeta (casters são só
// personagens/estações, conforme o consenso VS07).
import { makeMaterials } from "../rendering/Materials.js";
import { mergeByMaterial } from "../rendering/mergeStatic.js";
import { Ground } from "./Ground.js";
import { Factory } from "./Factory.js";
import { Props } from "./Props.js";

export class World {
  constructor(T, manager) {
    this.T = T;
    this.manager = manager;
    this.m = makeMaterials(T);
    this.root = new T.Group();
    this.root.name = "world-static";
  }

  build() {
    new Ground(this.T, this.root, this.m).build();
    new Factory(this.T, this.root, this.m).build();
    new Props(this.T, this.root, this.m).build();
    mergeByMaterial(this.T, this.root, { castShadow: false, receiveShadow: true });
    this.manager.add(this.root);
    return this;
  }
}
