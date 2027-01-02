// VS06-C3: Fernanda (CEO) no escritório — rig próprio de primitivas
// estilizadas: cabelo castanho ondulado com mechas loiras, óculos,
// kimono floral sobre top vermelho, calça cargo bege. Idle animado
// (respiração, cabeça, braços, postura) e reação à proximidade: vira
// para o jogador e acena. O balão de fala é DOM (UIManager), projetado
// pelo Game, posicionado para não cobrir o HUD. Interação contextual
// (botão "Falar com a Fernanda") abre o painel de missões.
import {
  mergeByMaterial, addOutline, getVertexColorMaterial, paintGeometry
} from "../rendering/mergeStatic.js";
import { kimonoMaterial, faceMaterial } from "../rendering/canvasTextures.js";

export const FERNANDA_BOUNDS = { width: 1.3, height: 2.78, depth: 0.95 };

// v31: escritório dentro do galpão (canto NO), Fernanda em frente à
// divisória de vidro, no corredor norte — corpo inteiro em área livre,
// rota direta pela entrada/corredores e raio generoso: aproximar
// mostra balão + botão, afastar some (mesma condição nos dois).
export const FERNANDA_POS = { x: -17.5, z: -3.6 }; // corredor norte, sem selar a porta do escritório
export const FERNANDA_INTERACT_RADIUS = 5.4;
export const OFFICE_POS = { x: -17.5, z: -8.6 };

export function distanceToFernanda(pos) {
  if (!pos) return Infinity;
  return Math.hypot(pos.x - FERNANDA_POS.x, pos.z - FERNANDA_POS.z);
}
export function isNearFernanda(pos) {
  return distanceToFernanda(pos) <= FERNANDA_INTERACT_RADIUS;
}

// Frase curta do balão: a da missão atual; sem missão, incentivo genérico
// alternando pelo nº de entregas. Sem aula médica, produto nomeado quando
// a missão é de produção/entrega (quem chama passa o nome do pedido).
export function fernandaLine(mission, state = {}, productName = "") {
  if (mission) {
    if ((mission.id === "produce-units" || mission.id === "first-delivery") && productName) {
      return mission.id === "produce-units"
        ? `Quero ver os primeiros ${productName} saindo da linha.`
        : `O pedido de ${productName} está esperando na expedição.`;
    }
    return mission.fernanda;
  }
  const lines = [
    "Fábrica rodando, equipe feliz. Continue assim!",
    "Qualidade em cada kit — é assim que a Fernanda Care cresce.",
    "Se precisar de mim, estou aqui no escritório."
  ];
  return lines[Math.abs(state.ordersDelivered || 0) % lines.length];
}

function makeSignTexture(T, text, background) {
  if (typeof document === "undefined" || !T.CanvasTexture) return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 58px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  const texture = new T.CanvasTexture(canvas);
  if (T.SRGBColorSpace) texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

export class Fernanda {
  constructor(T, manager, materials) {
    this.T = T;
    this.M = manager;
    this.materials = materials;
    this.root = new T.Group(); // personagem
    this.office = new T.Group();
    this.time = 0;
    this.near = false;
    this._wave = 0; // 0..1 intensidade do aceno
    this.parts = {};
  }

  _mat(color, roughness = 0.75) {
    // Cache por cor: materiais repetidos fundem no merge por material.
    this._matCache = this._matCache || new Map();
    const key = `${color}|${roughness}`;
    if (!this._matCache.has(key)) {
      this._matCache.set(key, new this.T.MeshStandardMaterial({
        color, roughness, metalness: 0.03, flatShading: true
      }));
    }
    return this._matCache.get(key);
  }

  build() {
    this._buildOffice();
    // Escritório estático fundido por material (v21); rig fica animado.
    mergeByMaterial(this.T, this.office, { castShadow: false, receiveShadow: true });
    this._buildRig();
    // Detalhe do rig contado antes do merge (teste/relatório v21):
    // peças animadas (braços), óculos, tronco/cabeça com contorno ficam;
    // o resto funde por material (cabelo, flores, pernas, rosto).
    this.detailMeshCount = 0;
    this.glassesCount = 0;
    this.root.traverse(o => {
      if (o.geometry) this.detailMeshCount++;
      if (o.name === "glasses") this.glassesCount++;
    });
    // Merge por subgrupo para o idle continuar valendo: tronco respira,
    // cabeça inclina, braços acenam — cada grupo funde os seus estáticos.
    if (this.parts.torso) mergeByMaterial(this.T, this.parts.torso, { castShadow: false, receiveShadow: false });
    if (this.parts.head) mergeByMaterial(this.T, this.parts.head, { castShadow: false, receiveShadow: false });
    mergeByMaterial(this.T, this.root, { castShadow: false, receiveShadow: false });
    this.root.position.set(FERNANDA_POS.x, 0, FERNANDA_POS.z);
    // Rig pequeno e sempre relevante: sem frustum culling por bounding
    // sphere das peças fundidas (nunca some ao girar/aproximar a câmera).
    this.root.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    this.M.add(this.office);
    this.M.add(this.root);
  }

  _buildOffice() {
    const T = this.T, m = this.materials, g = this.office;
    g.position.set(OFFICE_POS.x, 0, OFFICE_POS.z);
    const add = (geo, mat, x, y, z, parent = g) => {
      const o = new T.Mesh(geo, mat);
      o.position.set(x, y, z);
      parent.add(o);
      return o;
    };
    const wall = m.white;
    const trim = m.teal;
    // Piso/tapete do escritório (anexo aberto para o sul, sem porta).
    add(new T.BoxGeometry(7.6, 0.16, 5.2), m.concrete, 0, 0.08, 0.2);
    add(new T.BoxGeometry(4.6, 0.06, 2.6), m.teal, 0, 0.19, 0.7);
    // Parede do fundo com janela e laterais baixas de vidro.
    add(new T.BoxGeometry(7.6, 3.4, 0.3), wall, 0, 1.7, -2.05);
    add(new T.BoxGeometry(3.4, 1.5, 0.12), m.glass, -1.4, 2.0, -1.88);
    add(new T.BoxGeometry(3.6, 0.14, 0.16), trim, -1.4, 2.8, -1.86);
    add(new T.BoxGeometry(3.6, 0.14, 0.16), trim, -1.4, 1.2, -1.86);
    for (const sx of [-1, 1]) {
      // Laterais inteiras do escritório dentro do galpão (v31).
      add(new T.BoxGeometry(0.3, 3.4, 4.9), wall, sx * 3.65, 1.7, 0.2);
      add(new T.BoxGeometry(0.12, 1.3, 4.2), m.glass, sx * 3.48, 2.0, 0.2);
      add(new T.BoxGeometry(0.34, 0.14, 4.4), trim, sx * 3.65, 2.72, 0.2);
    }
    // Divisória de vidro ao sul com porta real (vão central x local
    // -0,9..0,9; colliders espelhados em Collision.js) — escritório
    // de verdade dentro do galpão, sem telhado próprio.
    for (const sx of [-1, 1]) {
      add(new T.BoxGeometry(2.9, 0.9, 0.18), wall, sx * 2.35, 0.45, 2.6);
      add(new T.BoxGeometry(2.9, 1.9, 0.1), m.glass, sx * 2.35, 1.95, 2.6);
      add(new T.BoxGeometry(2.95, 0.16, 0.22), trim, sx * 2.35, 2.95, 2.6);
      add(new T.BoxGeometry(0.16, 3.0, 0.22), m.navy, sx * 0.92, 1.5, 2.6);
    }
    add(new T.BoxGeometry(2.0, 0.5, 0.22), m.navy, 0, 3.2, 2.6);
    const signTex = makeSignTexture(T, "ESCRITÓRIO", "#18324e");
    const sign = add(
      new T.BoxGeometry(3.6, 0.85, 0.12),
      signTex ? new T.MeshStandardMaterial({ map: signTex, roughness: 0.6 }) : m.navy,
      0, 3.2, 2.82
    );
    sign.scale.set(0.62, 0.62, 1);
    sign.name = "office-sign";
    // Mesa da Fernanda (collider espelhado em Collision.js), monitor,
    // cadeira, planta e prateleira com kits.
    const deskMat = m.orange;
    add(new T.BoxGeometry(3.4, 0.18, 1.1), deskMat, 0, 1.02, 0.35);
    for (const sx of [-1, 1]) add(new T.BoxGeometry(0.18, 0.95, 0.95), deskMat, sx * 1.55, 0.5, 0.35);
    add(new T.BoxGeometry(0.95, 0.62, 0.08), m.dark, -0.7, 1.5, 0.2);
    add(new T.BoxGeometry(0.85, 0.52, 0.04), m.blue, -0.7, 1.5, 0.25);
    add(new T.BoxGeometry(0.7, 0.06, 0.3), m.white, 0.55, 1.14, 0.5);
    add(new T.CylinderGeometry(0.16, 0.2, 0.3, 10), m.coral, 1.25, 1.26, 0.25);
    add(new T.SphereGeometry(0.3, 10, 8), m.grass, 1.25, 1.62, 0.25);
    add(new T.BoxGeometry(0.85, 0.12, 0.85), m.purple, 0, 0.62, -0.7);
    add(new T.BoxGeometry(0.85, 1.0, 0.12), m.purple, 0, 1.15, -1.13);
    for (let i = 0; i < 3; i++) {
      add(new T.BoxGeometry(0.55, 0.45, 0.55), i % 2 ? m.yellow : m.coral, 2.9, 0.45 + i * 0.5, -1.5);
    }
    // Caminha da Ravena dentro do escritório (canto NO, v31): onde ela
    // descansa quando o Sidney fica parado (rota pela porta de vidro).
    add(new T.BoxGeometry(1.7, 0.16, 1.15), m.coral, -2.6, 0.24, -0.8);
    add(new T.BoxGeometry(1.45, 0.14, 0.9), m.pink, -2.6, 0.36, -0.8);
    add(new T.CylinderGeometry(0.34, 0.42, 0.6, 12), m.teal, 3.0, 0.3, 1.5);
    add(new T.SphereGeometry(0.62, 12, 9), m.grass, 3.0, 1.05, 1.5);
    add(new T.SphereGeometry(0.45, 10, 8), m.grass, 2.65, 1.45, 1.35);
  }

  _buildRig() {
    const T = this.T, g = this.root;
    const vc = getVertexColorMaterial(T);
    const P = (geo, hex) => paintGeometry(T, geo, hex);
    const skinHex = 0xf0b98e, hairHex = 0x5a3a22, streakHex = 0xe8c877;
    const kimonoMat = kimonoMaterial(T) || this._mat(0x2e8f86, 0.85);
    const detailNames = [];
    this.detailNames = detailNames;
    const add = (geo, mat, x, y, z, parent = g, name = "") => {
      const o = new T.Mesh(geo, mat);
      o.position.set(x, y, z);
      o.castShadow = true;
      if (name) { o.name = name; detailNames.push(name); }
      parent.add(o);
      return o;
    };

    // Pernas cargo: volume, bolsos com aba, barra e tênis com solado.
    this.parts.legs = [];
    for (const sx of [-1, 1]) {
      const leg = add(P(new T.CapsuleGeometry(0.18, 0.7, 3, 10), 0xd9c7a5),
        vc, sx * 0.22, 0.58, 0, g, "cargo-perna");
      add(P(new T.BoxGeometry(0.1, 0.3, 0.32), 0xc9b28c),
        vc, sx * 0.42, 0.72, 0.02, g, "cargo-bolso");
      add(P(new T.BoxGeometry(0.11, 0.1, 0.34), 0xb89f74),
        vc, sx * 0.42, 0.9, 0.02, g, "cargo-bolso-aba");
      add(P(new T.CylinderGeometry(0.19, 0.2, 0.13, 10), 0xc9b28c),
        vc, sx * 0.22, 0.2, 0, g, "cargo-barra");
      const shoe = add(P(new T.SphereGeometry(0.19, 12, 9), 0xffffff),
        vc, sx * 0.22, 0.11, 0.1, g, "tenis");
      shoe.scale.set(0.9, 0.55, 1.35);
      add(P(new T.BoxGeometry(0.34, 0.08, 0.54), 0xed70ae),
        vc, sx * 0.22, 0.04, 0.1, g, "tenis-solado");
      add(P(new T.BoxGeometry(0.2, 0.05, 0.08), 0x2e8f86),
        vc, sx * 0.22, 0.2, 0.22, g, "tenis-cadarco");
      this.parts.legs.push(leg);
    }
    // Cinto da cargo.
    add(P(new T.CylinderGeometry(0.42, 0.44, 0.15, 16), 0x8a6f4d),
      vc, 0, 1.06, 0, g, "cargo-cinto");

    // Tronco: top vermelho + kimono floral (textura canvas desenhada)
    // em painéis abertos com gola, faixa e caimento atrás.
    const torso = new T.Group();
    torso.position.y = 1.08;
    g.add(torso);
    this.parts.torso = torso;
    const topMesh = add(P(new T.CapsuleGeometry(0.42, 0.6, 3, 10), 0xd63a2f),
      vc, 0, 0.48, 0, torso, "top-vermelho");
    (topMesh.userData ??= {}).noMerge = true;
    addOutline(T, topMesh, 1.045);
    for (const sx of [-1, 1]) {
      const panel = add(new T.BoxGeometry(0.36, 1.12, 0.09), kimonoMat,
        sx * 0.35, 0.4, 0.35, torso, "kimono-painel-floral");
      panel.rotation.y = sx * -0.34;
      panel.rotation.z = sx * 0.06;
      const back = add(new T.BoxGeometry(0.44, 1.22, 0.09), kimonoMat,
        sx * 0.29, 0.36, -0.37, torso, "kimono-costas-floral");
      back.rotation.y = sx * 0.18;
      // Gola cruzada do kimono.
      const collar = add(new T.BoxGeometry(0.13, 0.72, 0.07), kimonoMat,
        sx * 0.17, 0.68, 0.43, torso, "kimono-gola");
      collar.rotation.z = sx * 0.55;
      collar.rotation.y = sx * -0.2;
    }
    add(new T.BoxGeometry(0.98, 0.18, 0.74), kimonoMat, 0, 0.0, 0, torso, "kimono-faixa");
    add(P(new T.BoxGeometry(0.24, 0.2, 0.1), 0xf3c64f),
      vc, 0.3, 0.0, 0.4, torso, "kimono-laco");
    // Colar discreto.
    add(P(new T.TorusGeometry(0.17, 0.025, 8, 18), 0xf3c64f),
      vc, 0, 0.92, 0.3, torso, "colar").rotation.x = Math.PI / 2.6;

    // Braços: manga larga floral do kimono + antebraço + mão com dedos.
    this.parts.arms = [];
    for (const sx of [-1, 1]) {
      const shoulder = new T.Group();
      shoulder.position.set(sx * 0.55, 0.82, 0);
      torso.add(shoulder);
      const sleeve = add(new T.CylinderGeometry(0.18, 0.3, 0.63, 9), kimonoMat,
        sx * 0.08, -0.3, 0, shoulder, "kimono-manga-floral");
      sleeve.rotation.z = sx * 0.25;
      (sleeve.userData ??= {}).noMerge = true;
      add(P(new T.CapsuleGeometry(0.11, 0.42, 3, 10), skinHex),
        vc, sx * 0.17, -0.74, 0, shoulder, "antebraco");
      const palm = add(P(new T.SphereGeometry(0.115, 12, 9), skinHex),
        vc, sx * 0.19, -1.08, 0.02, shoulder, "mao-palma");
      palm.scale.set(0.85, 1.1, 0.6);
      for (let f = 0; f < 4; f++) {
        add(P(new T.CapsuleGeometry(0.028, 0.08, 3, 7), skinHex),
          vc, sx * 0.19 + (f - 1.5) * 0.048, -1.22, 0.03, shoulder, "mao-dedo");
      }
      add(P(new T.TorusGeometry(0.12, 0.03, 8, 16), 0xf3c64f),
        vc, sx * 0.18, -0.96, 0, shoulder, "pulseira").rotation.x = Math.PI / 2;
      mergeByMaterial(T, shoulder, { castShadow: false, receiveShadow: false });
      shoulder.rotation.z = sx * 0.18;
      this.parts.arms.push(shoulder);
    }

    // Cabeça: rosto (overlay canvas + nariz/orelhas), cabelo ondulado
    // castanho com mechas loiras em camadas, óculos armação + lentes.
    const headGroup = new T.Group();
    headGroup.position.y = 2.18;
    g.add(headGroup);
    this.parts.head = headGroup;
    const faceMesh = add(P(new T.SphereGeometry(0.37, 13, 10), skinHex),
      vc, 0, 0.12, 0, headGroup, "cabeca");
    faceMesh.scale.set(0.95, 1.03, 0.97);
    (faceMesh.userData ??= {}).noMerge = true;
    addOutline(T, faceMesh, 1.035);
    const faceMat = faceMaterial(T, {
      brow: "#4a3120", lip: "#c94f5e", lashes: true
    });
    if (faceMat && T.CylinderGeometry) {
      const face = add(
        new T.CylinderGeometry(0.375, 0.375, 0.56, 20, 1, true, -0.78, 1.56),
        faceMat, 0, 0.11, 0, headGroup, "rosto-textura");
      (face.userData ??= {}).noMerge = true;
      face.castShadow = false;
    } else {
      for (const sx of [-1, 1]) {
        add(P(new T.SphereGeometry(0.045, 10, 8), 0x263344),
          vc, sx * 0.14, 0.14, 0.35, headGroup, "olho");
      }
      const smile = add(P(new T.TorusGeometry(0.11, 0.025, 8, 16, Math.PI), 0xb84a3a),
        vc, 0, -0.04, 0.34, headGroup, "boca");
      smile.rotation.z = Math.PI;
    }
    const nose = add(P(new T.SphereGeometry(0.065, 10, 8), 0xe89a6b),
      vc, 0, 0.05, 0.37, headGroup, "nariz");
    nose.scale.set(0.8, 1.15, 0.9);
    for (const sx of [-1, 1]) {
      const ear = add(P(new T.SphereGeometry(0.09, 10, 8), skinHex),
        vc, sx * 0.36, 0.1, 0, headGroup, "orelha");
      ear.scale.set(0.45, 0.8, 0.65);
      add(P(new T.SphereGeometry(0.04, 8, 7), 0xf3c64f),
        vc, sx * 0.38, -0.02, 0, headGroup, "brinco");
    }
    // Cabelo: topo com volume, ondas laterais em camadas até abaixo dos
    // ombros, costas e mechas loiras frontais/traseiras.
    const hairTop = add(P(new T.SphereGeometry(0.42, 13, 9), hairHex),
      vc, 0, 0.27, -0.08, headGroup, "cabelo-topo-volume");
    hairTop.scale.set(1, 0.92, 1);
    const fringe = add(P(new T.SphereGeometry(0.38, 16, 11), hairHex),
      vc, 0, 0.38, 0.12, headGroup, "cabelo-franja");
    fringe.scale.set(1, 0.55, 0.85);
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const wave = add(
          P(new T.SphereGeometry(0.21 - i * 0.015, 12, 9), hairHex),
          vc, sx * (0.37 + (i % 2) * 0.06), 0.08 - i * 0.27, -0.04,
          headGroup, "cabelo-onda");
        wave.scale.set(0.85, 1.1, 0.95);
      }
      const streakMesh = add(P(new T.CapsuleGeometry(0.07, 0.62, 3, 9), streakHex),
        vc, sx * 0.31, -0.16, 0.25, headGroup, "mecha-loira-frontal");
      streakMesh.rotation.z = sx * 0.14;
      const streakSide = add(P(new T.CapsuleGeometry(0.055, 0.5, 4, 9), streakHex),
        vc, sx * 0.43, -0.3, -0.08, headGroup, "mecha-loira-lateral");
      streakSide.rotation.z = sx * -0.1;
    }
    add(P(new T.SphereGeometry(0.37, 12, 9), hairHex),
      vc, 0, -0.2, -0.3, headGroup, "cabelo-costas");
    add(P(new T.CapsuleGeometry(0.3, 0.5, 3, 10), hairHex),
      vc, 0, -0.55, -0.36, headGroup, "cabelo-comprimento");
    add(P(new T.CapsuleGeometry(0.09, 0.55, 4, 9), streakHex),
      vc, 0.15, -0.5, -0.44, headGroup, "mecha-loira-costas");
    // Óculos: armação (aros, ponte, hastes) + lentes translúcidas.
    const lensMat = new T.MeshStandardMaterial({
      color: 0xbfeaf5, transparent: true, opacity: 0.32,
      roughness: 0.15, metalness: 0.1, depthWrite: false
    });
    for (const sx of [-1, 1]) {
      const frame = add(P(new T.TorusGeometry(0.135, 0.024, 8, 22), 0x263344),
        vc, sx * 0.15, 0.14, 0.37, headGroup, "oculos-armacao");
      frame.castShadow = false;
      const lens = add(new T.CircleGeometry(0.125, 22), lensMat,
        sx * 0.15, 0.14, 0.365, headGroup, "oculos-lente");
      lens.name = "glasses";
      (lens.userData ??= {}).noMerge = true;
      lens.castShadow = false;
      const temple = add(P(new T.BoxGeometry(0.04, 0.04, 0.36), 0x263344),
        vc, sx * 0.3, 0.19, 0.18, headGroup, "oculos-haste");
      temple.rotation.y = sx * 0.14;
    }
    add(P(new T.BoxGeometry(0.13, 0.04, 0.04), 0x263344),
      vc, 0, 0.17, 0.38, headGroup, "oculos-ponte");
    (g.userData ??= {}).bounds = { ...FERNANDA_BOUNDS };
    g.userData.detailNames = detailNames;
  }

  // Idle + reação: perto, vira para o jogador e acena; longe, postura
  // relaxada olhando para a fábrica (sul). dt em segundos.
  update(dt, playerPos) {
    this.time += dt;
    const t = this.time;
    this.near = isNearFernanda(playerPos);
    this._wave += ((this.near ? 1 : 0) - this._wave) * Math.min(1, dt * 4);

    // Respiração/postura: tronco sobe-desce leve, peso alterna.
    if (this.parts.torso) {
      this.parts.torso.position.y = 1.08 + Math.sin(t * 1.7) * 0.02;
      this.parts.torso.rotation.z = Math.sin(t * 0.6) * 0.03;
    }
    if (this.parts.head) {
      this.parts.head.rotation.z = Math.sin(t * 0.9) * 0.06;
      this.parts.head.rotation.x = Math.sin(t * 1.3) * 0.04 - this._wave * 0.05;
    }
    if (this.parts.arms) {
      const [left, right] = this.parts.arms;
      left.rotation.x = Math.sin(t * 1.7) * 0.12;
      // Braço direito: balanço idle → aceno levantado quando perto.
      const idleX = Math.sin(t * 1.7 + Math.PI) * 0.12;
      right.rotation.z = 0.18 + this._wave * 2.2;
      right.rotation.x = idleX * (1 - this._wave) + Math.sin(t * 7) * 0.45 * this._wave;
    }

    // Orientação: encara o jogador quando perto; senão olha para o sul.
    let targetYaw = 0;
    if (this.near && playerPos) {
      targetYaw = Math.atan2(playerPos.x - FERNANDA_POS.x, playerPos.z - FERNANDA_POS.z);
    }
    let delta = targetYaw - this.root.rotation.y;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    this.root.rotation.y += delta * Math.min(1, dt * 5);
    return this.near;
  }
}
