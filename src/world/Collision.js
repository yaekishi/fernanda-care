// Colisão C1: AABBs no plano XZ + jogador como círculo (r≈0.45),
// resolução por eixo com deslize ao longo das paredes. Lógica pura,
// sem Three.js, testável em node. Coordenadas espelham Factory.js,
// Props.js e a grade de estações de Buildings.js — se o cenário mudar,
// atualizar aqui junto (testes cobrem spawn/corredores principais).

// v27: raio = largura visual do Sidney (tronco/braços ~0,56); com 0,45
// metade do corpo clipava dentro da parede ao encostar.
export const PLAYER_RADIUS = 0.56;
export const WORLD_BOUND = 29;

// Cerca perimetral v26: a cerca VISUAL (Props.js) e a colisão usam as
// MESMAS constantes — retângulo fechado, sem portão e sem abertura
// invisível (antes só o lado sul tinha cerca; nos outros lados o
// jogador saía para a rua/void batendo só no limite invisível de 29).
export const FENCE = { minX: -28, maxX: 28, minZ: -28, maxZ: 24 };

// Árvores fora dos prédios (galpão recuado p/ norte na v26, escritório
// a oeste): fonte única para visual (Props) e collider de tronco.
// Paletes decorativos (fonte única visual+colisão, v27).
export const PALLET_SPOTS = [[-24, 8.5], [-19.4, 8.5]];
// Carros estacionados (v29): longe do poste leste x=24 — o carro em
// 23.4 nascia EM CIMA do poste e lia como "poste inclinado".
export const CAR_SPOTS = [13.8, 17.6, 21.4];
export const POLE_SPOTS = [-24, -8, 8, 24];

export const TREE_SPOTS = [
  [-25, -24], [-14, -25], [24, -25], [26, -14], [-26, -14],
  [-25, 14], [25, 12], [-26, 20], [24, -4], [-24, -3]
];

// Grade das estações compradas (mesma fórmula de Buildings.sync).
// VS10: 4 colunas × 4 fileiras = 16 baias no total. Base = 2 fileiras
// (8 baias, z 2,1/5,45); expansão 1 libera a fileira z 8,8 (+4) e a
// expansão 2 a z 12,15 (+4). Collider da estação é o corpo/esteira
// (2,4×2,2), menor que a plataforma da baia (2,85×2,65, pisável na
// borda): sobra corredor de 1,15 entre fileiras (passo 3,35 − 2,2) e
// 0,85 entre colunas — Sidney (r 0,45) e manutentores (r 0,4) alcançam
// qualquer estação, inclusive as internas da grade cheia, para reparo.
// Depósito (oeste), expedição (leste) e spawn (0, 5,6, com
// findSafeSpawn) preservados. Pallets e cones foram realocados na v24
// para fora das fileiras de expansão.
export const STATION_GRID = {
  originX: -4.8, originZ: 2.1, stepX: 3.25, stepZ: 3.35, cols: 4,
  halfWidth: 1.2, halfDepth: 1.1, baseRows: 2, maxRows: 4
};

export function bayPosition(index) {
  const col = index % STATION_GRID.cols;
  const row = Math.floor(index / STATION_GRID.cols);
  return {
    x: STATION_GRID.originX + col * STATION_GRID.stepX,
    z: STATION_GRID.originZ + row * STATION_GRID.stepZ,
    col, row
  };
}

export function aabb(cx, cz, halfWidth, halfDepth, label = "") {
  return {
    cx, cz, halfWidth, halfDepth, label,
    minX: cx - halfWidth, maxX: cx + halfWidth,
    minZ: cz - halfDepth, maxZ: cz + halfDepth
  };
}

function buildStaticColliders() {
  const list = [];
  // Galpão (casca 24.5×19 em 7,-13.5; v26 recuado p/ norte: a frente
  // fica em z=-4 e a 1ª fileira de baias, z=2.1, NÃO nasce mais dentro
  // da caixa sólida do prédio — era por isso que as estações compradas
  // ficavam invisíveis). Apron frontal livre p/ estações e spawn.
  list.push(aabb(7, -13.5, 12.25, 9.5, "galpao"));
  // v28: a antiga "linha fixa" decorativa (4 caixas iguais sem
  // lâmpada/animação) foi REMOVIDA — parecia estação de produção e
  // confundia com as estações reais das baias. Apron livre.
  // Bancada + armário de ferramentas.
  list.push(aabb(-13, -1.4, 1.6, 1.65, "bancada"));
  // Depósito (oeste) e expedição (leste) do C2 — espelham StockPoints.js;
  // o raio de interação (3.4) alcança bem antes da pilha bloquear.
  list.push(aabb(-9.5, 4.2, 1.85, 1.4, "deposito"));
  list.push(aabb(9.5, 5.2, 1.85, 1.4, "expedicao"));
  // Escritório da Fernanda (C3, oeste): parede do fundo, laterais e mesa.
  // Frente (sul) aberta; raio de interação alcança antes da mesa.
  // Espelha Fernanda.js (OFFICE_POS -17.5,-8.6; mesa em z local +1.1).
  list.push(aabb(-17.5, -10.65, 3.8, 0.25, "escritorio-fundo"));
  // Laterais só na metade norte (v28, espelha o visual aberto).
  list.push(aabb(-21.15, -9.65, 0.25, 1.15, "escritorio-oeste"));
  list.push(aabb(-13.85, -9.65, 0.25, 1.15, "escritorio-leste"));
  list.push(aabb(-17.5, -7.5, 1.7, 0.55, "mesa-fernanda"));
  // Fernanda na praça aberta ao sul (v28): corpo sólido, sem atravessar.
  list.push(aabb(-17.5, -4.2, 0.45, 0.45, "fernanda"));
  // Pallets de estoque (v27: só os dois do extremo oeste; os do leste
  // bloqueavam o caminho pátio→escritório e escondiam os manutentores).
  for (const [x, z] of PALLET_SPOTS) list.push(aabb(x, z, 1.6, 1.1, "pallet"));
  // Tambores industriais (individuais: corredor entre eles continua aberto).
  for (let i = 0; i < 6; i++) {
    list.push(aabb(10 + (i % 3) * 2.1, 10 + Math.floor(i / 3) * 2.2, 0.48, 0.48, "tambor"));
  }
  // Cones de segurança (v24: z 15,4, ao sul da última fileira de baias).
  for (let i = 0; i < 8; i++) list.push(aabb(-20 + i * 3, 15.4, 0.42, 0.42, "cone"));
  // Troncos das árvores (posições de TREE_SPOTS, fora dos prédios).
  for (const [x, z] of TREE_SPOTS) {
    list.push(aabb(x, z, 0.45, 0.45, "arvore"));
  }
  // Carros estacionados.
  for (const x of CAR_SPOTS) list.push(aabb(x, 20, 1.1, 1.9, "carro"));
  // Postes de luz.
  for (const x of POLE_SPOTS) list.push(aabb(x, 19, 0.2, 0.2, "poste"));
  // Cerca perimetral fechada (4 lados, espelha o visual de Props.js a
  // partir de FENCE): sem portão, sem abertura invisível, sem parede
  // invisível — onde há cerca desenhada, há colisão, e vice-versa.
  const fenceMidX = (FENCE.minX + FENCE.maxX) / 2;
  const fenceMidZ = (FENCE.minZ + FENCE.maxZ) / 2;
  const fenceHalfX = (FENCE.maxX - FENCE.minX) / 2;
  const fenceHalfZ = (FENCE.maxZ - FENCE.minZ) / 2;
  list.push(aabb(fenceMidX, FENCE.maxZ, fenceHalfX, 0.15, "cerca-sul"));
  list.push(aabb(fenceMidX, FENCE.minZ, fenceHalfX, 0.15, "cerca-norte"));
  list.push(aabb(FENCE.minX, fenceMidZ, 0.15, fenceHalfZ, "cerca-oeste"));
  list.push(aabb(FENCE.maxX, fenceMidZ, 0.15, fenceHalfZ, "cerca-leste"));
  return list;
}

export const STATIC_COLLIDERS = buildStaticColliders();

export function stationCollider(index) {
  const col = index % STATION_GRID.cols;
  const row = Math.floor(index / STATION_GRID.cols);
  return aabb(
    STATION_GRID.originX + col * STATION_GRID.stepX,
    STATION_GRID.originZ + row * STATION_GRID.stepZ,
    STATION_GRID.halfWidth,
    STATION_GRID.halfDepth,
    `estacao-${index}`
  );
}

export function stationColliders(buildings = []) {
  return buildings.map((_, index) => stationCollider(index));
}

export function circleHitsAABB(x, z, radius, box) {
  const closestX = Math.max(box.minX, Math.min(box.maxX, x));
  const closestZ = Math.max(box.minZ, Math.min(box.maxZ, z));
  const dx = x - closestX;
  const dz = z - closestZ;
  return dx * dx + dz * dz < radius * radius;
}

export function collides(x, z, radius, colliders) {
  return colliders.some(box => circleHitsAABB(x, z, radius, box));
}

// Diagonal normalizada: magnitude do input nunca passa de 1 (analógico
// abaixo disso é preservado).
export function normalizeInput(v) {
  const len = Math.hypot(v.x, v.y);
  if (len <= 1) return { x: v.x, y: v.y, len };
  return { x: v.x / len, y: v.y / len, len: 1 };
}

function clampBound(pos, bound) {
  pos.x = Math.max(-bound, Math.min(bound, pos.x));
  pos.z = Math.max(-bound, Math.min(bound, pos.z));
}

// Move o círculo por eixo (X depois Z): o eixo bloqueado para na parede
// e o outro continua — é o deslize. Muta e retorna pos {x,z}.
export function moveCircle(pos, dx, dz, radius, colliders, bound = WORLD_BOUND) {
  // Só resolve um eixo se houve movimento nele e o centro vinha do lado
  // de aproximação; encostar/deslizar ao longo da parede não empurra
  // para o lado (sobreposição prévia é papel de resolveOverlap).
  if (dx !== 0) {
    const prevX = pos.x;
    pos.x += dx;
    for (let pass = 0; pass < 2; pass++) {
      for (const box of colliders) {
        if (!circleHitsAABB(pos.x, pos.z, radius, box)) continue;
        if (dx > 0 && prevX <= box.minX) pos.x = Math.min(pos.x, box.minX - radius);
        else if (dx < 0 && prevX >= box.maxX) pos.x = Math.max(pos.x, box.maxX + radius);
      }
    }
    clampBound(pos, bound);
  }

  if (dz !== 0) {
    const prevZ = pos.z;
    pos.z += dz;
    for (let pass = 0; pass < 2; pass++) {
      for (const box of colliders) {
        if (!circleHitsAABB(pos.x, pos.z, radius, box)) continue;
        if (dz > 0 && prevZ <= box.minZ) pos.z = Math.min(pos.z, box.minZ - radius);
        else if (dz < 0 && prevZ >= box.maxZ) pos.z = Math.max(pos.z, box.maxZ + radius);
      }
    }
    clampBound(pos, bound);
  }
  return pos;
}

// Empurra o círculo para fora de qualquer sobreposição (spawn, estação
// construída onde o jogador estava) pelo caminho mais curto.
export function resolveOverlap(pos, radius, colliders, bound = WORLD_BOUND) {
  for (let i = 0; i < 16; i++) {
    const box = colliders.find(b => circleHitsAABB(pos.x, pos.z, radius, b));
    if (!box) break;
    // +0,01 de folga: sair exatamente no raio religa a colisão por
    // erro de ponto flutuante (canto do prédio prendendo deslizando).
    const r = radius + 0.01;
    const exits = [
      { axis: "x", value: box.minX - r, dist: pos.x - (box.minX - r) },
      { axis: "x", value: box.maxX + r, dist: (box.maxX + r) - pos.x },
      { axis: "z", value: box.minZ - r, dist: pos.z - (box.minZ - r) },
      { axis: "z", value: box.maxZ + r, dist: (box.maxZ + r) - pos.z }
    ].sort((a, b) => a.dist - b.dist);
    pos[exits[0].axis] = exits[0].value;
    clampBound(pos, bound);
  }
  return pos;
}

// Spawn nunca dentro de obstáculo: tenta o ponto preferido e, se estiver
// ocupado (ex.: muitas estações), busca o ponto livre mais próximo.
export function findSafeSpawn(colliders, preferred = { x: 0, z: 5.6 }, radius = PLAYER_RADIUS) {
  if (!collides(preferred.x, preferred.z, radius, colliders)) return { ...preferred };
  const candidates = [];
  for (let x = -27; x <= 27; x += 0.9) {
    for (let z = -27; z <= 27; z += 0.9) {
      candidates.push({ x, z, d: Math.hypot(x - preferred.x, z - preferred.z) });
    }
  }
  candidates.sort((a, b) => a.d - b.d);
  for (const c of candidates) {
    if (!collides(c.x, c.z, radius, colliders)) return { x: c.x, z: c.z };
  }
  return { ...preferred };
}

// Pathfinding A* em grade (VS10): agentes (manutentores) precisam
// alcançar estações internas da grade cheia — o desvio perpendicular
// antigo travava na fileira. Grade de 0,5 sobre a área da fábrica,
// 8 direções sem cortar quina, custo octile. Retorna waypoints
// (sem o ponto inicial) ou [] se não houver caminho. Lógica pura.
export function findPath(colliders, start, goal, radius = PLAYER_RADIUS) {
  const STEP = 0.5;
  const MIN_X = -20, MAX_X = 16, MIN_Z = -4, MAX_Z = 20;
  const cols = Math.floor((MAX_X - MIN_X) / STEP) + 1;
  const rows = Math.floor((MAX_Z - MIN_Z) / STEP) + 1;
  const toCell = p => ({
    cx: Math.max(0, Math.min(cols - 1, Math.round((p.x - MIN_X) / STEP))),
    cz: Math.max(0, Math.min(rows - 1, Math.round((p.z - MIN_Z) / STEP)))
  });
  const toPoint = c => ({ x: MIN_X + c.cx * STEP, z: MIN_Z + c.cz * STEP });
  const blocked = new Uint8Array(cols * rows);
  for (let cz = 0; cz < rows; cz++) {
    for (let cx = 0; cx < cols; cx++) {
      const p = toPoint({ cx, cz });
      if (collides(p.x, p.z, radius, colliders)) blocked[cz * cols + cx] = 1;
    }
  }
  const startCell = toCell(start);
  const goalCell = toCell(goal);
  // Início/objetivo dentro de collider (ex.: encostado): libera a célula.
  blocked[startCell.cz * cols + startCell.cx] = 0;
  blocked[goalCell.cz * cols + goalCell.cx] = 0;
  const key = c => c.cz * cols + c.cx;
  const heuristic = c =>
    Math.hypot(c.cx - goalCell.cx, c.cz - goalCell.cz);
  const open = [{ ...startCell, g: 0, f: heuristic(startCell) }];
  const cameFrom = new Map();
  const gScore = new Map([[key(startCell), 0]]);
  const closed = new Set();
  const DIRS = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, Math.SQRT2], [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]
  ];
  while (open.length) {
    let bestIndex = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIndex].f) bestIndex = i;
    }
    const current = open.splice(bestIndex, 1)[0];
    if (current.cx === goalCell.cx && current.cz === goalCell.cz) {
      const path = [];
      let node = current;
      while (node) {
        path.unshift(toPoint(node));
        node = cameFrom.get(key(node));
      }
      path.shift(); // sem o ponto inicial
      if (path.length) path[path.length - 1] = { x: goal.x, z: goal.z };
      return path;
    }
    if (closed.has(key(current))) continue;
    closed.add(key(current));
    for (const [dx, dz, cost] of DIRS) {
      const next = { cx: current.cx + dx, cz: current.cz + dz };
      if (next.cx < 0 || next.cz < 0 || next.cx >= cols || next.cz >= rows) continue;
      if (blocked[key(next)]) continue;
      // Diagonal não corta quina de collider.
      if (dx && dz &&
          (blocked[current.cz * cols + next.cx] ||
           blocked[next.cz * cols + current.cx])) continue;
      const g = current.g + cost;
      if (g >= (gScore.get(key(next)) ?? Infinity)) continue;
      gScore.set(key(next), g);
      cameFrom.set(key(next), current);
      open.push({ ...next, g, f: g + heuristic(next) });
    }
  }
  return [];
}

export class CollisionWorld {
  constructor() {
    this.staticColliders = STATIC_COLLIDERS;
    this.stationColliderList = [];
    this.all = [...this.staticColliders];
  }

  setStations(buildings = []) {
    this.stationColliderList = stationColliders(buildings);
    this.all = [...this.staticColliders, ...this.stationColliderList];
    return this.all;
  }

  move(pos, dx, dz, radius = PLAYER_RADIUS) {
    return moveCircle(pos, dx, dz, radius, this.all);
  }

  resolve(pos, radius = PLAYER_RADIUS) {
    return resolveOverlap(pos, radius, this.all);
  }

  findSpawn(preferred) {
    return findSafeSpawn(this.all, preferred);
  }
}
