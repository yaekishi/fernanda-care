// VS06-C3: Fernanda (CEO) no escritório — rig próprio de primitivas
// estilizadas: cabelo castanho ondulado com mechas loiras, óculos,
// kimono floral sobre top vermelho, calça cargo bege. Idle animado
// (respiração, cabeça, braços, postura) e reação à proximidade: vira
// para o jogador e acena. O balão de fala é DOM (UIManager), projetado
// pelo Game, posicionado para não cobrir o HUD. Interação contextual
// (botão "Falar com a Fernanda") abre o painel de missões.
import { mergeByMaterial, addOutline } from "../rendering/mergeStatic.js";

// v28: praça aberta ao SUL do escritório (playtest v27: colado nela
// não aparecia balão/botão — mesa/paredes bloqueavam a rota e o raio
// de 3,6 era curto para a câmera afastada). Agora corpo inteiro em
// área livre, rota direta do pátio e raio generoso: aproximar mostra
// balão + botão, afastar some (mesma condição nos dois).
export const FERNANDA_POS = { x: -17.5, z: -4.2 };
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
    add(new T.BoxGeometry(7.6, 0.16, 4.4), m.concrete, 0, 0.08, 0);
    add(new T.BoxGeometry(4.6, 0.06, 2.6), m.teal, 0, 0.19, 0.7);
    // Parede do fundo com janela e laterais baixas de vidro.
    add(new T.BoxGeometry(7.6, 3.4, 0.3), wall, 0, 1.7, -2.05);
    add(new T.BoxGeometry(3.4, 1.5, 0.12), m.glass, -1.4, 2.0, -1.88);
    add(new T.BoxGeometry(3.6, 0.14, 0.16), trim, -1.4, 2.8, -1.86);
    add(new T.BoxGeometry(3.6, 0.14, 0.16), trim, -1.4, 1.2, -1.86);
    for (const sx of [-1, 1]) {
      // Laterais só na metade norte e baixas na frente (v28): sem
      // parede alta escondendo Sidney/Fernanda da câmera sul.
      add(new T.BoxGeometry(0.3, 3.4, 2.3), wall, sx * 3.65, 1.7, -1.05);
      add(new T.BoxGeometry(0.12, 1.3, 2.0), m.glass, sx * 3.48, 2.0, -1.0);
      add(new T.BoxGeometry(0.3, 0.85, 2.1), wall, sx * 3.65, 0.42, 1.15);
    }
    // Telhado recuado (não projeta sobre a praça da Fernanda) + placa.
    add(new T.BoxGeometry(8.1, 0.35, 3.6), m.coral, 0, 3.58, -0.65);
    add(new T.BoxGeometry(8.1, 0.5, 0.3), m.navy, 0, 3.2, 2.25);
    const signTex = makeSignTexture(T, "ESCRITÓRIO", "#18324e");
    const sign = add(
      new T.BoxGeometry(3.6, 0.85, 0.12),
      signTex ? new T.MeshStandardMaterial({ map: signTex, roughness: 0.6 }) : m.navy,
      0, 3.2, 2.42
    );
    sign.name = "office-sign";
    // Mesa da Fernanda (collider espelhado em Collision.js), monitor,
    // cadeira, planta e prateleira com kits.
    const deskMat = m.orange;
    add(new T.BoxGeometry(3.4, 0.18, 1.1), deskMat, 0, 1.02, 1.1);
    for (const sx of [-1, 1]) add(new T.BoxGeometry(0.18, 0.95, 0.95), deskMat, sx * 1.55, 0.5, 1.1);
    add(new T.BoxGeometry(0.95, 0.62, 0.08), m.dark, -0.7, 1.5, 0.95);
    add(new T.BoxGeometry(0.85, 0.52, 0.04), m.blue, -0.7, 1.5, 1.0);
    add(new T.BoxGeometry(0.7, 0.06, 0.3), m.white, 0.55, 1.14, 1.25);
    add(new T.CylinderGeometry(0.16, 0.2, 0.3, 10), m.coral, 1.25, 1.26, 1.0);
    add(new T.SphereGeometry(0.3, 10, 8), m.grass, 1.25, 1.62, 1.0);
    add(new T.BoxGeometry(0.85, 0.12, 0.85), m.purple, 0, 0.62, 0.05);
    add(new T.BoxGeometry(0.85, 1.0, 0.12), m.purple, 0, 1.15, -0.38);
    for (let i = 0; i < 3; i++) {
      add(new T.BoxGeometry(0.55, 0.45, 0.55), i % 2 ? m.yellow : m.coral, 2.9, 0.45 + i * 0.5, -1.5);
    }
    // Caminha da Ravena (v26): almofada coral no canto sudoeste do
    // escritório, onde ela descansa quando o Sidney fica parado.
    add(new T.BoxGeometry(1.7, 0.16, 1.15), m.coral, -2.7, 0.24, 3.0);
    add(new T.BoxGeometry(1.45, 0.14, 0.9), m.pink, -2.7, 0.36, 3.0);
    add(new T.CylinderGeometry(0.34, 0.42, 0.6, 12), m.teal, -3.0, 0.3, 1.5);
    add(new T.SphereGeometry(0.62, 12, 9), m.grass, -3.0, 1.05, 1.5);
    add(new T.SphereGeometry(0.45, 10, 8), m.grass, -2.65, 1.45, 1.35);
  }

  _buildRig() {
    const T = this.T, g = this.root;
    const skin = this._mat(0xf0b98e, 0.8);
    const hair = this._mat(0x5a3a22, 0.85);       // castanho
    const streak = this._mat(0xe8c877, 0.8);      // mechas loiras
    const kimono = this._mat(0x2e8f86, 0.85);     // kimono floral (base)
    const flowerPink = this._mat(0xed70ae, 0.8);
    const flowerYellow = this._mat(0xf3c64f, 0.8);
    const top = this._mat(0xd63a2f, 0.8);         // top vermelho
    const cargo = this._mat(0xd9c7a5, 0.9);       // calça cargo bege
    const shoe = this._mat(0xffffff, 0.7);
    const add = (geo, mat, x, y, z, parent = g) => {
      const o = new T.Mesh(geo, mat);
      o.position.set(x, y, z);
      o.castShadow = true;
      parent.add(o);
      return o;
    };

    // Pernas cargo + bolsos laterais + tênis.
    this.parts.legs = [];
    for (const sx of [-1, 1]) {
      const leg = add(new T.CapsuleGeometry(0.17, 0.72, 3, 8), cargo, sx * 0.22, 0.58, 0);
      add(new T.BoxGeometry(0.1, 0.28, 0.3), cargo, sx * 0.42, 0.72, 0.02); // bolso cargo
      add(new T.BoxGeometry(0.3, 0.16, 0.48), shoe, sx * 0.22, 0.08, 0.1);
      this.parts.legs.push(leg);
    }

    // Tronco: top vermelho + painéis abertos do kimono com flores.
    const torso = new T.Group();
    torso.position.y = 1.08;
    g.add(torso);
    this.parts.torso = torso;
    const topMesh = add(new T.CapsuleGeometry(0.42, 0.62, 4, 10), top, 0, 0.48, 0, torso);
    (topMesh.userData ??= {}).noMerge = true;
    addOutline(T, topMesh, 1.05);
    for (const sx of [-1, 1]) {
      const panel = add(new T.BoxGeometry(0.34, 1.05, 0.1), kimono, sx * 0.34, 0.42, 0.34, torso);
      panel.rotation.y = sx * -0.35;
      const back = add(new T.BoxGeometry(0.4, 1.1, 0.1), kimono, sx * 0.3, 0.42, -0.36, torso);
      back.rotation.y = sx * 0.2;
      // Flores do kimono (pontos estilizados).
      for (let i = 0; i < 4; i++) {
        add(new T.SphereGeometry(0.07, 8, 6), i % 2 ? flowerPink : flowerYellow,
          sx * (0.3 + (i % 2) * 0.12), 0.85 - i * 0.26, 0.42, torso);
      }
    }
    add(new T.BoxGeometry(0.95, 0.16, 0.7), kimono, 0, 0.02, 0, torso); // faixa

    // Braços com manga larga do kimono; pivô no ombro para idle/aceno.
    this.parts.arms = [];
    for (const sx of [-1, 1]) {
      const shoulder = new T.Group();
      shoulder.position.set(sx * 0.55, 0.82, 0);
      torso.add(shoulder);
      const sleeve = add(new T.CylinderGeometry(0.17, 0.26, 0.62, 10), kimono, sx * 0.08, -0.3, 0, shoulder);
      sleeve.rotation.z = sx * 0.25;
      (sleeve.userData ??= {}).noMerge = true;
      const forearm = add(new T.CapsuleGeometry(0.11, 0.42, 3, 7), skin, sx * 0.16, -0.72, 0, shoulder);
      (forearm.userData ??= {}).noMerge = true;
      shoulder.rotation.z = sx * 0.18;
      this.parts.arms.push(shoulder);
    }

    // Cabeça: rosto, cabelo ondulado castanho com mechas, óculos.
    const headGroup = new T.Group();
    headGroup.position.y = 2.18;
    g.add(headGroup);
    this.parts.head = headGroup;
    const faceMesh = add(new T.SphereGeometry(0.37, 14, 11), skin, 0, 0.12, 0, headGroup);
    (faceMesh.userData ??= {}).noMerge = true;
    addOutline(T, faceMesh, 1.04);
    // Volume do cabelo: topo + laterais onduladas até os ombros + costas.
    const hairTop = add(new T.SphereGeometry(0.42, 14, 11), hair, 0, 0.26, -0.07, headGroup);
    hairTop.scale.set(1, 0.92, 1);
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        add(new T.SphereGeometry(0.2 - i * 0.02, 10, 8), hair,
          sx * (0.36 + (i % 2) * 0.05), 0.05 - i * 0.3, -0.05, headGroup);
      }
      // Mecha loira na frente, de cada lado.
      const streakMesh = add(new T.CapsuleGeometry(0.07, 0.55, 3, 7), streak,
        sx * 0.3, -0.12, 0.24, headGroup);
      streakMesh.rotation.z = sx * 0.12;
    }
    add(new T.SphereGeometry(0.36, 12, 9), hair, 0, -0.18, -0.3, headGroup);
    add(new T.CapsuleGeometry(0.09, 0.5, 3, 7), streak, 0.14, -0.3, -0.42, headGroup);
    // Olhos, sorriso e óculos (armação escura).
    const dark = this._mat(0x263344, 0.5);
    for (const sx of [-1, 1]) {
      add(new T.SphereGeometry(0.045, 8, 6), dark, sx * 0.14, 0.14, 0.35, headGroup);
      const lens = add(new T.TorusGeometry(0.13, 0.022, 8, 20), dark, sx * 0.15, 0.14, 0.37, headGroup);
      lens.name = "glasses";
      (lens.userData ??= {}).noMerge = true;
      lens.castShadow = false;
      const temple = add(new T.BoxGeometry(0.04, 0.04, 0.34), dark, sx * 0.3, 0.18, 0.18, headGroup);
      temple.rotation.y = sx * 0.15;
    }
    add(new T.BoxGeometry(0.12, 0.035, 0.04), dark, 0, 0.16, 0.38, headGroup);
    const smile = add(new T.TorusGeometry(0.11, 0.025, 8, 16, Math.PI), this._mat(0xb84a3a, 0.7), 0, -0.04, 0.34, headGroup);
    smile.rotation.z = Math.PI;
    for (const sx of [-1, 1]) {
      add(new T.SphereGeometry(0.07, 8, 6), this._mat(0xf2a0a0, 0.9), sx * 0.24, -0.02, 0.3, headGroup);
    }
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
