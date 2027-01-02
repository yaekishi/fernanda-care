// Colisão C1: AABBs no plano XZ + jogador como círculo (r≈0.45),
// resolução por eixo com deslize ao longo das paredes. Lógica pura,
// sem Three.js, testável em node. Coordenadas espelham Factory.js,
// Props.js e a grade de estações de Buildings.js — se o cenário mudar,
// atualizar aqui junto (testes cobrem spawn/corredores principais).

// v27: raio = largura visual do Sidney (tronco/braços ~0,56); com 0,45
// metade do corpo clipava dentro da parede ao encostar.
export const PLAYER_RADIUS = 0.56;
// v32: o rig premium (v31) é maior que o raio de colisão — aba frontal
// do capacete alcança 0,67 à frente do centro, cabelo/nuca 0,64 atrás
// e ombros/mãos ~0,62 dos lados (SIDNEY_BOUNDS largura 1,24). Com o
// centro parando a PLAYER_RADIUS da face do collider, o corpo penetrava
// ~0,11 na parede (playtest v31: clip na parede oeste). A correção NÃO
// aumenta PLAYER_RADIUS (corredores/A*/portas dependem dele): os
// colliders de PAREDE (galpão/escritório/cerca) cobrem as saliências
// visuais (pilastras, rodapé, faixa, vidro) + WALL_CLEARANCE, de modo
// que o centro para a PLAYER_VISUAL_RADIUS da geometria desenhada e o
// corpo encosta sem atravessar.
export const PLAYER_VISUAL_RADIUS = 0.68;
export const WALL_CLEARANCE = PLAYER_VISUAL_RADIUS - PLAYER_RADIUS; // 0,12
export const WORLD_BOUND = 29;

// Cerca perimetral v26: a cerca VISUAL (Props.js) e a colisão usam as
// MESMAS constantes — retângulo fechado, sem portão e sem abertura
// invisível (antes só o lado sul tinha cerca; nos outros lados o
// jogador saía para a rua/void batendo só no limite invisível de 29).
export const FENCE = { minX: -28, maxX: 28, minZ: -28, maxZ: 24 };

// v31 GALPÃO COMPLETO jogável: um único edifício industrial engloba
// escritório (NO), recebimento/depósito (oeste), fileiras de produção
// (centro, incl. baias de expansão), expedição (leste) e manutenção
// (norte). Pátio externo (sul) = estacionamento/entrada/decorativo.
// HALL/HALL_DOORS são a fonte única: Factory.js desenha paredes/portas
// a partir daqui e os colliders abaixo espelham os mesmos segmentos —
// abertura visual = abertura de colisão, parede visual = parede sólida.
export const HALL = {
  minX: -22, maxX: 14, minZ: -13, maxZ: 15.5,
  wallThickness: 0.35, wallHeight: 6
};
// Portas reais na parede sul (z = HALL.maxZ): 3 portas de enrolar
// ABERTAS (recebimento/produção/expedição) + 1 porta de pedestres
// (escritório). Rollo aberto = lâminas enroladas acima do vão, sem
// collider no vão.
export const HALL_DOORS = [
  { id: "pedestres", x: -19.5, width: 1.6, height: 2.6, kind: "pedestrian" },
  { id: "recebimento", x: -14, width: 4.6, height: 4.2, kind: "roller" },
  { id: "principal", x: 0, width: 4.6, height: 4.2, kind: "roller" },
  { id: "expedicao", x: 10, width: 4.6, height: 4.2, kind: "roller" }
];
// Segmentos sólidos da parede sul entre os vãos das portas.
export function hallSouthWallSegments() {
  const segments = [];
  let cursor = HALL.minX;
  for (const door of [...HALL_DOORS].sort((a, b) => a.x - b.x)) {
    const start = door.x - door.width / 2;
    const end = door.x + door.width / 2;
    if (start > cursor) segments.push({ minX: cursor, maxX: start });
    cursor = Math.max(cursor, end);
  }
  if (cursor < HALL.maxX) segments.push({ minX: cursor, maxX: HALL.maxX });
  return segments;
}
export function isInsideHall(pos, margin = 0) {
  return !!pos &&
    pos.x > HALL.minX + margin && pos.x < HALL.maxX - margin &&
    pos.z > HALL.minZ + margin && pos.z < HALL.maxZ - margin;
}
// Spawn na entrada principal, já dentro do galpão (corredor sul).
export const SPAWN_POINT = { x: 0, z: 14.4 };

// Árvores fora dos prédios (galpão recuado p/ norte na v26, escritório
// a oeste): fonte única para visual (Props) e collider de tronco.
// v31: paletes do RECEBIMENTO dentro do galpão, a oeste do depósito,
// flanqueando a zona de descarga sem fechar o corredor oeste.
export const PALLET_SPOTS = [[-15.6, 1.2], [-15.6, 8.6]];
// Tambores da expedição (parede leste interna) e cones do pátio sul
// (fora das portas): fonte única visual+colisão.
export const DRUM_SPOTS = [
  [10.9, 9.4], [13.2, 9.4], [10.9, 11.4], [13.2, 11.4],
  [10.9, 13.4], [13.2, 13.4]
];
export const CONE_SPOTS = [-15, -12, -9, -6, 6, 9, 12, 15].map(x => [x, 17.8]);
// Bancada de manutenção (parede norte, zona de manutenção).
export const BENCH_POS = { x: 0, z: -11.7 };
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
// v31: a grade inteira (base + expansão) fica DENTRO do galpão
// (HALL z até 15,5 = corredor sul atrás da última fileira), com
// depósito/recebimento a oeste, expedição a leste e spawn na entrada
// principal (SPAWN_POINT).
export const STATION_GRID = {
  // v31: passo largo o bastante para corredores reais entre fileiras
  // (1,7) e colunas (1,5) — Sidney (r 0,56), funcionários e A* passam
  // entre estações internas, não só pelas bordas.
  originX: -5.85, originZ: 0.9, stepX: 3.9, stepZ: 3.9, cols: 4,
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

// AABB a partir dos limites (colliders de parede v32 são assimétricos:
// cobrem saliência visual de um lado e folga do corpo do outro).
function boundsAabb(minX, maxX, minZ, maxZ, label) {
  return aabb((minX + maxX) / 2, (minZ + maxZ) / 2,
    (maxX - minX) / 2, (maxZ - minZ) / 2, label);
}

function buildStaticColliders() {
  const list = [];
  // v31: paredes do galpão como segmentos reais (não mais a caixa
  // sólida do prédio decorativo). Norte/oeste/leste sólidos; sul com
  // os vãos das portas de HALL_DOORS (visual = colisão, sem parede
  // invisível nem abertura invisível).
  // v32: cada collider de parede = extensão VISUAL completa da parede
  // (Factory.js: painel 0,35 + pilastras 0,5 + rodapé 0,55 + faixa
  // amarela interna, tudo abaixo da altura da cabeça) expandida de
  // WALL_CLEARANCE dos dois lados. Antes o collider era só o painel:
  // pilastra oeste sobressaía 0,155 para dentro e o corpo (0,68) ainda
  // passava 0,12 do raio — clip de até ~0,27 na parede oeste.
  const c = WALL_CLEARANCE;
  // Norte: visual z de -13,275 (rodapé) a -12,67 (pilastra).
  list.push(boundsAabb(HALL.minX - 0.25, HALL.maxX + 0.25,
    HALL.minZ - 0.275 - c, HALL.minZ + 0.33 + c, "galpao-norte"));
  // Oeste: visual x de -22,275 (rodapé) a -21,67 (pilastra).
  list.push(boundsAabb(HALL.minX - 0.275 - c, HALL.minX + 0.33 + c,
    HALL.minZ - 0.25, HALL.maxZ + 0.25, "galpao-oeste"));
  // Leste: espelho do oeste.
  list.push(boundsAabb(HALL.maxX - 0.33 - c, HALL.maxX + 0.275 + c,
    HALL.minZ - 0.25, HALL.maxZ + 0.25, "galpao-leste"));
  // Sul: visual z de 15,305 (pilastra interna) a 15,855 (pilastra da
  // fachada); segmentos entre os vãos das portas, como antes.
  hallSouthWallSegments().forEach((seg, i) => {
    list.push(boundsAabb(seg.minX, seg.maxX,
      HALL.maxZ - 0.195 - c, HALL.maxZ + 0.355 + c, `galpao-sul-${i}`));
  });
  // Guias e batentes das portas de enrolar (Factory.js): sólidos
  // visíveis sem collider na v31 — andar encostado no batente da porta
  // atravessava a guia/bollard. Guia expandida de WALL_CLEARANCE;
  // bollard (cilindro r≈0,19 no pátio) com collider exato.
  for (const door of HALL_DOORS) {
    if (door.kind === "roller") {
      for (const sx of [-1, 1]) {
        const gx = door.x + sx * (door.width / 2 + 0.12);
        list.push(boundsAabb(gx - 0.15 - c, gx + 0.15 + c,
          HALL.maxZ - 0.25 - c, HALL.maxZ + 0.25 + c, "porta-guia"));
        list.push(aabb(door.x + sx * (door.width / 2 + 0.55),
          HALL.maxZ + 0.85, 0.19, 0.19, "porta-batente"));
      }
    } else {
      // Folha aberta da porta de pedestres (vidro perpendicular à
      // parede, lado oeste do vão): collider exato da folha — expandir
      // fecharia a passagem pelo centro da porta (vão útil continua
      // ~1,35 a leste da folha).
      list.push(boundsAabb(
        door.x - door.width / 2 + 0.075, door.x - door.width / 2 + 0.165,
        HALL.maxZ - (door.width - 0.25), HALL.maxZ, "porta-folha"));
    }
  }
  // Bancada + armário da zona de manutenção (parede norte).
  list.push(aabb(BENCH_POS.x, BENCH_POS.z, 1.7, 0.75, "bancada"));
  list.push(aabb(-4.6, -12.2, 1.1, 0.55, "armario-manutencao"));
  list.push(aabb(4.6, -12.2, 1.1, 0.55, "armario-manutencao"));
  // Depósito/recebimento (oeste) e expedição (leste) DENTRO do galpão;
  // raio de interação alcança antes da pilha bloquear.
  list.push(aabb(-10.8, 4.2, 1.85, 1.4, "deposito"));
  list.push(aabb(10.8, 5.2, 1.85, 1.4, "expedicao"));
  // Escritório da Fernanda (NO, dentro do galpão): parede do fundo,
  // laterais, divisória de vidro ao sul com porta real (vão x
  // -18,4..-16,6) e mesa. Espelha Fernanda.js (OFFICE_POS -17.5,-8.6).
  // v32: limites = visual (parede 0,3 + vidro/moldura sobressaindo)
  // + WALL_CLEARANCE, igual ao galpão — encostar em qualquer parede
  // do escritório não clipa mais o corpo.
  list.push(boundsAabb(-21.3, -13.7, -10.8 - c, -10.38 + c,
    "escritorio-fundo"));
  list.push(boundsAabb(-21.3 - c, -20.98 + c, -10.85, -5.95,
    "escritorio-oeste"));
  list.push(boundsAabb(-14.08 - c, -13.7 + c, -10.85, -5.95,
    "escritorio-leste"));
  list.push(boundsAabb(-21.3, -18.4, -6.11 - c, -5.89 + c,
    "escritorio-divisoria-oeste"));
  list.push(boundsAabb(-16.6, -13.7, -6.11 - c, -5.89 + c,
    "escritorio-divisoria-leste"));
  list.push(aabb(-17.5, -8.25, 1.7, 0.55, "mesa-fernanda")); // corredor porta↔mesa ≥1,12
  // Fernanda em frente ao escritório, dentro do galpão: corpo sólido.
  list.push(aabb(-17.5, -3.6, 0.45, 0.45, "fernanda"));
  // Paletes do recebimento (oeste do depósito).
  for (const [x, z] of PALLET_SPOTS) list.push(aabb(x, z, 1.6, 1.1, "pallet"));
  // Tambores da expedição (parede leste interna; corredor entre as
  // duas colunas continua aberto).
  for (const [x, z] of DRUM_SPOTS) {
    list.push(aabb(x, z, 0.48, 0.48, "tambor"));
  }
  // Cones do pátio sul, fora das portas (não bloqueiam a entrada).
  for (const [x, z] of CONE_SPOTS) list.push(aabb(x, z, 0.42, 0.42, "cone"));
  // Troncos das árvores (fora do galpão, no pátio).
  for (const [x, z] of TREE_SPOTS) {
    list.push(aabb(x, z, 0.45, 0.45, "arvore"));
  }
  // Carros estacionados (pátio sul).
  for (const x of CAR_SPOTS) list.push(aabb(x, 20, 1.1, 1.9, "carro"));
  // Postes de luz (pátio sul).
  for (const x of POLE_SPOTS) list.push(aabb(x, 19, 0.2, 0.2, "poste"));
  // Cerca perimetral fechada (4 lados, espelha o visual de Props.js a
  // partir de FENCE): sem portão, sem abertura invisível, sem parede
  // invisível — onde há cerca desenhada, há colisão, e vice-versa.
  const fenceMidX = (FENCE.minX + FENCE.maxX) / 2;
  const fenceMidZ = (FENCE.minZ + FENCE.maxZ) / 2;
  const fenceHalfX = (FENCE.maxX - FENCE.minX) / 2;
  const fenceHalfZ = (FENCE.maxZ - FENCE.minZ) / 2;
  // v32: poste/travessa da cerca têm 0,2 de espessura (face a 0,1 da
  // linha); collider 0,1 + WALL_CLEARANCE p/ o corpo não clipar.
  const fenceHalfThick = 0.1 + WALL_CLEARANCE;
  list.push(aabb(fenceMidX, FENCE.maxZ, fenceHalfX, fenceHalfThick, "cerca-sul"));
  list.push(aabb(fenceMidX, FENCE.minZ, fenceHalfX, fenceHalfThick, "cerca-norte"));
  list.push(aabb(FENCE.minX, fenceMidZ, fenceHalfThick, fenceHalfZ, "cerca-oeste"));
  list.push(aabb(FENCE.maxX, fenceMidZ, fenceHalfThick, fenceHalfZ, "cerca-leste"));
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
export function findSafeSpawn(colliders, preferred = SPAWN_POINT, radius = PLAYER_RADIUS) {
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
const _blockedCache = new WeakMap();
export function findPath(colliders, start, goal, radius = PLAYER_RADIUS) {
  const STEP = 0.5;
  // v31: grade cobre o galpão inteiro + pátio sul (rotas spawn/portas
  // -> estações/depósito/expedição/Fernanda e funcionários).
  const MIN_X = -23, MAX_X = 15, MIN_Z = -14, MAX_Z = 24;
  const cols = Math.floor((MAX_X - MIN_X) / STEP) + 1;
  const rows = Math.floor((MAX_Z - MIN_Z) / STEP) + 1;
  const toCell = p => ({
    cx: Math.max(0, Math.min(cols - 1, Math.round((p.x - MIN_X) / STEP))),
    cz: Math.max(0, Math.min(rows - 1, Math.round((p.z - MIN_Z) / STEP)))
  });
  const toPoint = c => ({ x: MIN_X + c.cx * STEP, z: MIN_Z + c.cz * STEP });
  // Grade de bloqueio cacheada por (lista de colliders, raio): a lista
  // só muda quando estações são construídas (CollisionWorld.setStations
  // cria array novo), então manutentores/operador não recalculam a
  // grade inteira a cada repath.
  let byRadius = _blockedCache.get(colliders);
  if (!byRadius) { byRadius = new Map(); _blockedCache.set(colliders, byRadius); }
  const cacheKey = Math.round(radius * 100);
  let cached = byRadius.get(cacheKey);
  if (!cached || cached.cols !== cols || cached.rows !== rows) {
    const grid = new Uint8Array(cols * rows);
    for (let cz = 0; cz < rows; cz++) {
      for (let cx = 0; cx < cols; cx++) {
        const p = toPoint({ cx, cz });
        if (collides(p.x, p.z, radius, colliders)) grid[cz * cols + cx] = 1;
      }
    }
    cached = { cols, rows, grid };
    byRadius.set(cacheKey, cached);
  }
  const blocked = cached.grid.slice();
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
