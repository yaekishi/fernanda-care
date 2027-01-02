// VS06-C2: depósito (componentes) e expedição (produto acabado) como
// pontos físicos no mapa. Constantes e proximidade são lógica pura
// (testável em node); a classe só monta a cena com o THREE injetado.
// Posições livres da grade de estações (x -4.8..4.95) e do spawn (0,5.6):
// depósito a oeste, expedição a leste, ambos ao sul do galpão.
export const DEPOT_POINT = { id: "depot", label: "Depósito", x: -9.5, z: 4.2, radius: 4.4, halfWidth: 1.85, halfDepth: 1.4 };
export const SHIPPING_POINT = { id: "shipping", label: "Expedição", x: 9.5, z: 5.2, radius: 4.4, halfWidth: 1.85, halfDepth: 1.4 };
// v28: alcance medido da BORDA da plataforma (retângulo), não do
// centro — playtest: botão só pelo leste/sudeste, não pelo
// sul/sudoeste junto às pilhas. Agora todos os lados alcançam igual.
export const STOCK_REACH = 3.4;
export function stockPointDistance(pos, point) {
  if (!pos) return Infinity;
  const dx = Math.max(0, Math.abs(pos.x - point.x) - (point.halfWidth || 0));
  const dz = Math.max(0, Math.abs(pos.z - point.z) - (point.halfDepth || 0));
  return Math.hypot(dx, dz);
}
export const STOCK_POINTS = [DEPOT_POINT, SHIPPING_POINT];

// Qual ponto está ao alcance do jogador (ou null). Se os dois estivessem
// ao alcance, vence o mais perto.
export function nearestStockPoint(pos) {
  if (!pos) return null;
  let best = null;
  let bestDist = Infinity;
  for (const point of STOCK_POINTS) {
    const dist = stockPointDistance(pos, point);
    if (dist <= STOCK_REACH && dist < bestDist) {
      best = point;
      bestDist = dist;
    }
  }
  return best;
}

const MAX_CRATES = 20;

// Pilha visual proporcional ao estoque, com teto: depósito mostra a
// fração da capacidade; expedição satura em 200 acabados (2 pedidos).
export function crateCountFor(kind, amount, capacity = 1000) {
  const value = Number.isFinite(amount) ? amount : 0;
  if (value <= 0) return 0;
  const full = kind === "depot" ? Math.max(1, capacity) : 200;
  return Math.max(1, Math.min(MAX_CRATES, Math.ceil((value / full) * MAX_CRATES)));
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
  ctx.font = "900 64px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  const texture = new T.CanvasTexture(canvas);
  if (T.SRGBColorSpace) texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

import { mergeByMaterial } from "../rendering/mergeStatic.js";

export class StockPoints {
  constructor(T, manager, materials) {
    this.T = T;
    this.manager = manager;
    this.m = materials;
    this.root = new T.Group();
    this.manager.add(this.root);
    this._crates = { depot: [], shipping: [] };
    this._shown = { depot: -1, shipping: -1 };
  }

  build() {
    this._buildPoint(DEPOT_POINT, {
      pad: this.m.blue, crate: this.m.coral, crateAlt: this.m.yellow,
      sign: "DEPÓSITO", signBg: "#1d6f9c"
    });
    this._buildPoint(SHIPPING_POINT, {
      pad: this.m.teal, crate: this.m.yellow, crateAlt: this.m.coral,
      sign: "EXPEDIÇÃO", signBg: "#12836f"
    });
  }

  _buildPoint(point, style) {
    const T = this.T, m = this.m;
    const g = new T.Group();
    g.position.set(point.x, 0, point.z);
    const add = (geo, mat, x, y, z) => {
      const o = new T.Mesh(geo, mat);
      o.position.set(x, y, z);
      g.add(o);
      return o;
    };
    // Plataforma marcada + borda de segurança.
    add(new T.BoxGeometry(3.6, 0.14, 2.7), m.concrete, 0, 0.07, 0);
    add(new T.BoxGeometry(3.7, 0.1, 0.18), style.pad, 0, 0.16, 1.32);
    add(new T.BoxGeometry(3.7, 0.1, 0.18), style.pad, 0, 0.16, -1.32);
    // Placa com nome em postes (legível de longe, sem depender de HUD).
    add(new T.BoxGeometry(0.14, 2.6, 0.14), m.navy, -1.5, 1.3, -1.05);
    add(new T.BoxGeometry(0.14, 2.6, 0.14), m.navy, 1.5, 1.3, -1.05);
    const signTexture = makeSignTexture(T, point.label.toUpperCase(), style.signBg);
    const signMaterial = signTexture
      ? new T.MeshStandardMaterial({ map: signTexture, roughness: 0.7 })
      : style.pad;
    add(new T.BoxGeometry(3.3, 0.85, 0.12), signMaterial, 0, 2.75, -1.05);
    // Caixas da pilha (v21): InstancedMesh por cor — 2 draw calls por
    // ponto em vez de 20 meshes; visibilidade vira `count` da instância.
    const crateGeo = new T.BoxGeometry(0.58, 0.52, 0.58);
    const meshes = [style.crate, style.crateAlt].map(mat => {
      const inst = new T.InstancedMesh(crateGeo, mat, MAX_CRATES);
      inst.castShadow = true;
      inst.receiveShadow = true;
      (inst.userData ??= {}).noMerge = true;
      inst.count = 0;
      g.add(inst);
      return inst;
    });
    const matrix = new T.Matrix4();
    const quat = new T.Quaternion();
    const scale = new T.Vector3(1, 1, 1);
    const perMesh = [0, 0];
    for (let i = 0; i < MAX_CRATES; i++) {
      const col = i % 5;
      const row = Math.floor(i / 5) % 2;
      const layer = Math.floor(i / 10);
      const pos = new T.Vector3(
        -1.25 + col * 0.63, 0.42 + layer * 0.55, -0.35 + row * 0.68);
      const which = (col + row + layer) % 2;
      matrix.compose(pos, quat, scale);
      meshes[which].setMatrixAt(perMesh[which]++, matrix);
    }
    for (const inst of meshes) {
      if (inst.instanceMatrix) inst.instanceMatrix.needsUpdate = true;
    }
    this._crates[point.id] = meshes;
    // Plataforma/placa/postes estáticos fundidos por material.
    mergeByMaterial(T, g, { castShadow: false, receiveShadow: true });
    this.root.add(g);
  }

  // Atualiza as pilhas só quando o nível visível muda (chamado por frame).
  // count por InstancedMesh reparte o total entre as duas cores.
  setLevels(components, finished, capacity) {
    const apply = (id, total) => {
      const meshes = this._crates[id] || [];
      meshes.forEach((inst, i) => {
        inst.count = Math.max(0, Math.min(MAX_CRATES,
          Math.ceil((total - i) / 2)));
      });
    };
    const depot = crateCountFor("depot", components, capacity);
    if (depot !== this._shown.depot) {
      this._shown.depot = depot;
      apply("depot", depot);
    }
    const shipping = crateCountFor("shipping", finished, capacity);
    if (shipping !== this._shown.shipping) {
      this._shown.shipping = shipping;
      apply("shipping", shipping);
    }
  }
}
