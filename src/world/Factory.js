// Galpão completo jogável v31 (pacotes A+B): edifício industrial único
// englobando escritório/recebimento/produção/expedição/manutenção.
// Paredes norte/oeste/leste + interior (colunas, treliças, placas de
// zona, bancada) fundem no estático do World; parede sul e teto são
// grupos separados com materiais próprios para o cutaway. v33: os
// CORPOS das luminárias penduradas vivem no grupo do teto — dentro do
// galpão (cutaway ativo) somem junto com ele, sem flutuar diante da
// câmera; fora, a apresentação é a mesma de antes. As FONTES de luz
// interna são PointLights do World, independentes dos corpos: a
// iluminação ambiente do interior não muda.
// (World.update interpola opacidade: dentro = teto oculto + parede sul
// translúcida; fora = fachada inteira com placa e portas de enrolar).
// Geometria das paredes/portas deriva de HALL/HALL_DOORS (Collision.js)
// — o desenho espelha exatamente os colliders.
import { HALL, HALL_DOORS, hallSouthWallSegments, BENCH_POS } from "./Collision.js";
import { zoneSignMaterial, atlasUv, ZONE_SIGNS } from "../rendering/canvasTextures.js";

export class Factory {
  constructor(T, M, m) {
    this.T = T; this.M = M; this.m = m;
    this.southWall = null;  // grupo cutaway (parede sul + portas + placa)
    this.roof = null;       // grupo cutaway (teto + claraboias + exaustores
                            // + corpos das luminárias penduradas, v33)
    this.southMaterials = [];
    this.roofMaterials = [];
  }

  // Material clonado e transparente p/ grupos do cutaway (o merge por
  // material continua valendo dentro de cada grupo).
  _fadeMaterial(base, registry) {
    const mat = base.clone ? base.clone() : base;
    mat.transparent = true;
    mat.userData = { ...(mat.userData || {}),
      baseOpacity: Number.isFinite(mat.opacity) ? mat.opacity : 1 };
    mat.opacity = mat.userData.baseOpacity;
    if (mat.depthWrite !== undefined) mat.depthWrite = true;
    registry.push(mat);
    return mat;
  }

  build() {
    const T = this.T, m = this.m;
    const W = HALL.maxX - HALL.minX;       // 36
    const D = HALL.maxZ - HALL.minZ;       // 28,5
    const cx = (HALL.minX + HALL.maxX) / 2; // -4
    const cz = (HALL.minZ + HALL.maxZ) / 2; // 1,25
    const H = HALL.wallHeight;              // 6
    const add = (geo, mat, x, y, z, parent = this.M) => {
      const o = new T.Mesh(geo, mat);
      o.position.set(x, y, z);
      parent.add(o);
      return o;
    };
    const box = (w, h, d, mat, x, y, z, parent) =>
      add(new T.BoxGeometry(w, h, d), mat, x, y, z, parent);

    // ---- Fundação + faixa de proteção perimetral ----
    box(W + 1.2, 0.5, D + 1.2, m.concrete, cx, 0.05, cz);
    box(W + 0.5, 0.7, 0.55, m.navy, cx, 0.35, HALL.minZ);
    box(0.55, 0.7, D + 0.5, m.navy, HALL.minX, 0.35, cz);
    box(0.55, 0.7, D + 0.5, m.navy, HALL.maxX, 0.35, cz);

    // ---- Paredes norte/oeste/leste (sempre visíveis: "estou dentro") ----
    // Painéis industriais teal com pilastras azuis e janelas altas.
    box(W, H, HALL.wallThickness, m.teal, cx, H / 2, HALL.minZ);
    box(HALL.wallThickness, H, D, m.teal, HALL.minX, H / 2, cz);
    box(HALL.wallThickness, H, D, m.teal, HALL.maxX, H / 2, cz);
    // Costelas verticais dos painéis (ritmo industrial, fundidas).
    for (let x = HALL.minX + 2; x < HALL.maxX; x += 3) {
      box(0.32, H, 0.5, m.blue, x, H / 2, HALL.minZ + 0.08);
    }
    for (let z = HALL.minZ + 2.5; z < HALL.maxZ; z += 3.55) {
      box(0.5, H, 0.32, m.blue, HALL.minX + 0.08, H / 2, z);
      box(0.5, H, 0.32, m.blue, HALL.maxX - 0.08, H / 2, z);
    }
    // Janelas altas com caixilho (norte: luz sobre manutenção/escritório;
    // leste/oeste: faixas de vidro).
    for (let x = -18; x <= 11; x += 5.8) {
      box(3.6, 1.7, 0.14, m.dark, x, 4.55, HALL.minZ + 0.2);
      box(3.35, 1.45, 0.1, m.glass, x, 4.55, HALL.minZ + 0.26);
      box(0.12, 1.5, 0.12, m.navy, x, 4.55, HALL.minZ + 0.3);
    }
    for (const sx of [HALL.minX, HALL.maxX]) {
      const inward = sx === HALL.minX ? 0.2 : -0.2;
      for (let z = -8; z <= 11; z += 6.3) {
        box(0.14, 1.7, 3.8, m.dark, sx + inward, 4.55, z);
        box(0.1, 1.45, 3.55, m.glass, sx + inward * 1.3, 4.55, z);
      }
    }
    // Faixa amarela de segurança na base interna das paredes.
    box(W - 0.6, 0.28, 0.1, m.yellow, cx, 0.85, HALL.minZ + 0.24);
    box(0.1, 0.28, D - 0.6, m.yellow, HALL.minX + 0.24, 0.85, cz);
    box(0.1, 0.28, D - 0.6, m.yellow, HALL.maxX - 0.24, 0.85, cz);

    // ---- Interior: treliças (definem o teto no cutaway) ----
    const beamMat = m.navy;
    for (let z = -10.5; z <= 13.5; z += 6) {
      box(W - 0.8, 0.34, 0.3, beamMat, cx, 5.72, z);
      box(W - 0.8, 0.16, 0.16, beamMat, cx, 5.18, z);
      for (let x = HALL.minX + 3; x < HALL.maxX; x += 4.5) {
        const diag = box(0.12, 0.72, 0.12, beamMat, x, 5.45, z);
        diag.rotation.z = 0.6;
      }
    }
    // Luminárias penduradas: construídas no grupo do teto (abaixo,
    // v33) para sumirem no cutaway junto com ele.
    // Duto de ventilação ao longo do teto (norte).
    const duct = add(new T.CylinderGeometry(0.42, 0.42, W - 4, 12),
      m.concrete, cx, 5.35, -11.8);
    duct.rotation.z = Math.PI / 2;

    // ---- Placas suspensas das zonas (atlas canvas, 1 mesh fundido) ----
    const signMat = zoneSignMaterial(T);
    if (signMat && T.PlaneGeometry) {
      const spots = [
        ["recebimento", -12.5, 0.2], ["producao", 0, -1.2],
        ["expedicao", 10.5, 1.4], ["manutencao", 0, -9.6],
        ["escritorio", -17.5, -5.2]
      ];
      for (const [id, x, z] of spots) {
        const index = ZONE_SIGNS.findIndex(s => s.id === id);
        const geo = atlasUv(new T.PlaneGeometry(4.6, 1.15), index, ZONE_SIGNS.length);
        const sign = add(geo, signMat, x, 4.35, z);
        sign.name = `zone-sign-${id}`;
        box(0.07, 0.85, 0.07, m.dark, x - 1.9, 5.3, z);
        box(0.07, 0.85, 0.07, m.dark, x + 1.9, 5.3, z);
      }
    }

    // ---- Zona de manutenção (parede norte): bancada + armários ----
    const bench = new T.Group();
    bench.position.set(BENCH_POS.x, 0, BENCH_POS.z);
    box(3.4, 0.18, 1.3, m.coral, 0, 1.08, 0, bench);
    for (const sx of [-1.45, 1.45]) {
      box(0.18, 1.05, 1.1, m.navy, sx, 0.53, 0, bench);
    }
    box(1.5, 0.75, 0.1, m.dark, -0.6, 1.62, -0.45, bench); // painel de ferramentas
    for (let i = 0; i < 4; i++) {
      box(0.12, 0.42, 0.08, i % 2 ? m.yellow : m.blue,
        -1.15 + i * 0.36, 1.6, -0.38, bench);
    }
    box(0.85, 0.5, 0.6, m.blue, 0.95, 1.42, 0, bench);      // caixa de ferramentas
    box(0.9, 0.12, 0.65, m.navy, 0.95, 1.72, 0, bench);
    this.M.add(bench);
    for (const ax of [-4.6, 4.6]) {
      box(2.2, 2.3, 1.0, m.blue, ax, 1.15, -12.2);
      box(2.3, 0.16, 1.1, m.navy, ax, 2.38, -12.2);
      for (let i = 0; i < 3; i++) {
        box(1.9, 0.1, 0.06, m.yellow, ax, 0.65 + i * 0.65, -11.68);
      }
    }

    // ---- Parede sul (grupo cutaway): segmentos sólidos + portas ----
    this.southWall = new T.Group();
    this.southWall.name = "hall-south-wall";
    const sTeal = this._fadeMaterial(m.teal, this.southMaterials);
    const sBlue = this._fadeMaterial(m.blue, this.southMaterials);
    const sNavy = this._fadeMaterial(m.navy, this.southMaterials);
    const sDark = this._fadeMaterial(m.dark, this.southMaterials);
    const sYellow = this._fadeMaterial(m.yellow, this.southMaterials);
    const sGlass = this._fadeMaterial(m.glass, this.southMaterials);
    const sConcrete = this._fadeMaterial(m.concrete, this.southMaterials);
    for (const seg of hallSouthWallSegments()) {
      const w = seg.maxX - seg.minX;
      box(w, H, HALL.wallThickness, sTeal,
        (seg.minX + seg.maxX) / 2, H / 2, HALL.maxZ, this.southWall);
    }
    // Verga contínua acima das portas + pilastras da fachada.
    box(W, H - 4.2, HALL.wallThickness + 0.06, sTeal,
      cx, 4.2 + (H - 4.2) / 2, HALL.maxZ, this.southWall);
    for (let x = HALL.minX + 1.6; x < HALL.maxX; x += 3.6) {
      const inDoor = HALL_DOORS.some(d => Math.abs(x - d.x) < d.width / 2 + 0.3);
      if (!inDoor) box(0.38, H, 0.55, sBlue, x, H / 2, HALL.maxZ + 0.08, this.southWall);
    }
    // Janelas da fachada sobre os segmentos sólidos.
    for (const wx of [-19.5, -8, 5.5, 12.8]) {
      box(2.6, 1.35, 0.14, sDark, wx, 5.05, HALL.maxZ + 0.22, this.southWall);
      box(2.38, 1.14, 0.1, sGlass, wx, 5.05, HALL.maxZ + 0.28, this.southWall);
    }
    // Portas de enrolar ABERTAS: guias laterais, rolo de lâminas acima
    // do vão e faixa amarela — vão livre de verdade (sem collider).
    for (const door of HALL_DOORS) {
      if (door.kind === "roller") {
        for (const sx of [-1, 1]) {
          box(0.3, door.height + 0.5, 0.5, sNavy,
            door.x + sx * (door.width / 2 + 0.12),
            (door.height + 0.5) / 2, HALL.maxZ, this.southWall);
        }
        const roll = add(
          new T.CylinderGeometry(0.42, 0.42, door.width, 14),
          sConcrete, door.x, door.height + 0.42, HALL.maxZ, this.southWall);
        roll.rotation.z = Math.PI / 2;
        for (let i = 0; i < 3; i++) {
          box(door.width, 0.16, 0.12, sDark,
            door.x, door.height - 0.12 - i * 0.2, HALL.maxZ + 0.18,
            this.southWall);
        }
        box(door.width + 0.7, 0.24, 0.4, sYellow,
          door.x, door.height + 0.95, HALL.maxZ + 0.1, this.southWall);
        // Batentes de proteção (bollards) fora do vão, no pátio.
        for (const sx of [-1, 1]) {
          add(new T.CylinderGeometry(0.17, 0.19, 0.95, 10), sYellow,
            door.x + sx * (door.width / 2 + 0.55), 0.48,
            HALL.maxZ + 0.85, this.southWall);
        }
      } else {
        // Porta de pedestres aberta (folha encostada na parede interna).
        box(door.width + 0.3, 0.24, 0.45, sYellow,
          door.x, door.height + 0.14, HALL.maxZ, this.southWall);
        const leaf = box(0.09, door.height - 0.1, door.width - 0.25, sGlass,
          door.x - door.width / 2 + 0.12, door.height / 2,
          HALL.maxZ - (door.width - 0.25) / 2, this.southWall);
        leaf.name = "pedestrian-door-leaf";
        box(0.14, door.height, 0.14, sNavy,
          door.x - door.width / 2, door.height / 2, HALL.maxZ, this.southWall);
        box(0.14, door.height, 0.14, sNavy,
          door.x + door.width / 2, door.height / 2, HALL.maxZ, this.southWall);
      }
    }
    // Placa da empresa na fachada (some junto no cutaway).
    const signMatFacade = this._fadeMaterial(
      makeFactorySignMaterial(T, m), this.southMaterials);
    box(11, 1.35, 0.32, signMatFacade, cx, 5.15, HALL.maxZ + 0.42, this.southWall);
    box(10.2, 0.14, 0.36, sYellow, cx, 4.42, HALL.maxZ + 0.42, this.southWall);
    this.M.add(this.southWall);

    // ---- Teto (grupo cutaway): laje, claraboias, exaustores ----
    this.roof = new T.Group();
    this.roof.name = "hall-roof";
    const rCoral = this._fadeMaterial(m.coral, this.roofMaterials);
    const rNavy = this._fadeMaterial(m.navy, this.roofMaterials);
    const rDark = this._fadeMaterial(m.dark, this.roofMaterials);
    const rGlass = this._fadeMaterial(m.glass, this.roofMaterials);
    const rConcrete = this._fadeMaterial(m.concrete, this.roofMaterials);
    box(W + 1.0, 0.5, D + 1.0, rCoral, cx, H + 0.28, cz, this.roof);
    box(W + 0.4, 0.22, D + 0.4, rNavy, cx, H + 0.02, cz, this.roof);
    for (let x = -17; x <= 10; x += 9) {
      for (let z = -8; z <= 9; z += 8.5) {
        box(4.6, 0.22, 3.4, rDark, x, H + 0.62, z, this.roof);
        box(4.2, 0.18, 3.0, rGlass, x, H + 0.76, z, this.roof);
      }
    }
    for (let x = -14; x <= 8; x += 11) {
      add(new T.CylinderGeometry(0.55, 0.72, 2.2, 10), rDark,
        x, H + 1.5, -10.5, this.roof);
      add(new T.CylinderGeometry(0.74, 0.74, 0.26, 10), rCoral,
        x, H + 2.68, -10.5, this.roof);
      box(2.7, 1.0, 2.3, rConcrete, x + 4.5, H + 1.0, 11.5, this.roof);
      box(2.9, 0.18, 2.5, rNavy, x + 4.5, H + 1.58, 11.5, this.roof);
    }
    // Luminárias industriais pendentes (v33): mesmos corpos/posições
    // de antes, mas no grupo do teto — fundem por material dentro do
    // grupo (haste/cúpula no rDark já existente, disco emissivo num
    // mesh próprio: draw calls iguais aos de antes fora, e o grupo
    // inteiro deixa de desenhar dentro). A transição é a do teto:
    // mesma histerese/interpolação do cutaway, sem piscar, e o estado
    // final dentro é oculto (visible=false), não só translúcido.
    // As PointLights internas do World não dependem destes corpos.
    const lampMat = this._fadeMaterial(new T.MeshStandardMaterial({
      color: 0xfff6d8, emissive: 0xffedb5, emissiveIntensity: 0.95,
      roughness: 0.4
    }), this.roofMaterials);
    for (let z = -10.5; z <= 13.5; z += 6) {
      for (let x = -18; x <= 11; x += 7.25) {
        box(0.08, 0.55, 0.08, rDark, x, 5.35, z, this.roof);
        add(new T.CylinderGeometry(0.42, 0.58, 0.34, 12),
          rDark, x, 5.02, z, this.roof);
        add(new T.CylinderGeometry(0.46, 0.46, 0.1, 12),
          lampMat, x, 4.86, z, this.roof);
      }
    }
    this.M.add(this.roof);
    return this;
  }

  // Aplica opacidades do cutaway (World interpola e chama por frame).
  setCutawayOpacity(southOpacity, roofOpacity) {
    for (const mat of this.southMaterials) {
      mat.opacity = Math.min(mat.userData?.baseOpacity ?? 1, southOpacity);
      mat.depthWrite = southOpacity > 0.5;
    }
    for (const mat of this.roofMaterials) {
      mat.opacity = Math.min(mat.userData?.baseOpacity ?? 1, roofOpacity);
      mat.depthWrite = roofOpacity > 0.5;
    }
    if (this.southWall) this.southWall.visible = southOpacity > 0.02;
    if (this.roof) this.roof.visible = roofOpacity > 0.02;
  }
}

function makeFactorySignMaterial(T, m) {
  if (typeof document === "undefined" || !T.CanvasTexture) return m.navy;
  const canvas = document.createElement("canvas");
  canvas.width = 1024; canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#173a5e";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#ffc93c";
  ctx.fillRect(0, canvas.height - 14, canvas.width, 14);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 72px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("FERNANDA CARE", canvas.width / 2, canvas.height / 2 - 4);
  const texture = new T.CanvasTexture(canvas);
  if (T.SRGBColorSpace) texture.colorSpace = T.SRGBColorSpace;
  return new T.MeshStandardMaterial({ map: texture, roughness: 0.6 });
}
