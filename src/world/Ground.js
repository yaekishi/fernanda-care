// Chão v31: piso industrial do galpão inteiro numa textura canvas
// zonada (recebimento/produção/expedição/escritório/manutenção,
// corredores de pedestres, faixas de segurança, setas de fluxo) =
// 1 draw call; fora, grama + pátio de concreto ao sul (entrada/
// estacionamento) + estrada. Canvas topo = norte, esquerda = oeste.
import { HALL, HALL_DOORS } from "./Collision.js";

function makeHallFloorTexture(T) {
  if (typeof document === "undefined" || !T.CanvasTexture) return null;
  const W = HALL.maxX - HALL.minX, D = HALL.maxZ - HALL.minZ;
  const canvas = document.createElement("canvas");
  canvas.width = 1152;
  canvas.height = Math.round(1152 * D / W);
  const ctx = canvas.getContext("2d");
  const px = x => (x - HALL.minX) / W * canvas.width;
  const pz = z => (z - HALL.minZ) / D * canvas.height;
  const sx = v => v / W * canvas.width;
  const sz = v => v / D * canvas.height;
  // Base de concreto industrial + grade de placas.
  ctx.fillStyle = "#a7b4ba";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "rgba(46,61,77,0.32)";
  ctx.lineWidth = 3;
  for (let x = HALL.minX; x <= HALL.maxX; x += 3) {
    ctx.beginPath(); ctx.moveTo(px(x), 0); ctx.lineTo(px(x), canvas.height); ctx.stroke();
  }
  for (let z = HALL.minZ; z <= HALL.maxZ; z += 3) {
    ctx.beginPath(); ctx.moveTo(0, pz(z)); ctx.lineTo(canvas.width, pz(z)); ctx.stroke();
  }
  // Zonas pintadas no piso (translúcidas sobre o concreto).
  const zone = (x0, z0, x1, z1, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(px(x0), pz(z0), sx(x1 - x0), sz(z1 - z0));
  };
  zone(-21.8, -12.8, -13.6, -6.2, "rgba(91,74,158,0.30)");   // escritório
  zone(-21.8, -6.2, -8.8, 13.6, "rgba(29,111,156,0.26)");    // recebimento
  zone(-8.8, -1.2, 8.8, 13.6, "rgba(23,58,94,0.20)");        // produção
  zone(8.8, -1.2, 13.8, 13.6, "rgba(18,131,111,0.28)");      // expedição
  zone(-13.6, -12.8, 13.8, -6.2, "rgba(185,106,18,0.20)");   // manutenção/norte
  // Corredores de pedestres: faixa verde com bordas brancas (sul, norte
  // e laterais da grade de produção).
  const walkway = (x0, z0, x1, z1) => {
    ctx.fillStyle = "rgba(46,160,90,0.55)";
    ctx.fillRect(px(x0), pz(z0), sx(x1 - x0), sz(z1 - z0));
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 5;
    ctx.strokeRect(px(x0), pz(z0), sx(x1 - x0), sz(z1 - z0));
  };
  walkway(-21.6, 13.7, 13.6, 15.1);   // corredor sul (entrada)
  walkway(-21.6, -5.9, 13.6, -4.4);   // corredor norte
  walkway(-8.7, -4.4, -7.3, 13.7);    // lateral oeste da produção
  walkway(7.3, -4.4, 8.7, 13.7);      // lateral leste da produção
  // Faixas amarelas de demarcação das fileiras de baias.
  ctx.strokeStyle = "rgba(255,201,60,0.85)";
  ctx.lineWidth = 6;
  for (const z of [-0.65, 2.85, 6.75, 10.65, 14.15]) {
    ctx.beginPath(); ctx.moveTo(px(-7.6), pz(z)); ctx.lineTo(px(7.6), pz(z)); ctx.stroke();
  }
  // Setas de fluxo recebimento -> produção -> expedição.
  const arrow = (x, z, dir = 1) => {
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath();
    ctx.moveTo(px(x + dir * 1.1), pz(z));
    ctx.lineTo(px(x - dir * 0.5), pz(z - 0.75));
    ctx.lineTo(px(x - dir * 0.5), pz(z - 0.3));
    ctx.lineTo(px(x - dir * 1.3), pz(z - 0.3));
    ctx.lineTo(px(x - dir * 1.3), pz(z + 0.3));
    ctx.lineTo(px(x - dir * 0.5), pz(z + 0.3));
    ctx.lineTo(px(x - dir * 0.5), pz(z + 0.75));
    ctx.closePath(); ctx.fill();
  };
  arrow(-9.2, 4.2); arrow(9.2, 5.2); arrow(0, -2.2);
  // Hazard stripes em frente às portas de enrolar.
  for (const door of HALL_DOORS) {
    if (door.kind !== "roller") continue;
    const x0 = px(door.x - door.width / 2), x1 = px(door.x + door.width / 2);
    const y0 = pz(15.1), y1 = pz(15.5);
    for (let x = x0 - 30; x < x1; x += 42) {
      ctx.fillStyle = "#ffc93c";
      ctx.beginPath();
      ctx.moveTo(x, y1); ctx.lineTo(x + 21, y0); ctx.lineTo(x + 42, y0);
      ctx.lineTo(x + 21, y1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#2e3d4d";
      ctx.beginPath();
      ctx.moveTo(x + 21, y1); ctx.lineTo(x + 42, y0); ctx.lineTo(x + 63, y0);
      ctx.lineTo(x + 42, y1); ctx.closePath(); ctx.fill();
    }
  }
  // Nomes das zonas pintados no piso.
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = "900 44px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("RECEBIMENTO", px(-14.5), pz(12.6));
  ctx.fillText("PRODUÇÃO", px(0), pz(-0.1));
  ctx.fillText("EXPEDIÇÃO", px(10.5), pz(0.4));
  const texture = new T.CanvasTexture(canvas);
  if (T.SRGBColorSpace) texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export class Ground {
  constructor(T, M, m) { this.T = T; this.M = M; this.m = m; }

  build() {
    const T = this.T, m = this.m;
    const add = (geo, mat, x, y, z) => {
      const o = new T.Mesh(geo, mat);
      o.position.set(x, y, z);
      o.receiveShadow = true;
      this.M.add(o);
      return o;
    };
    // Grama base + manchas (fundidas depois).
    const grass = add(new T.PlaneGeometry(140, 140), m.grass, 0, -0.04, 0);
    grass.rotation.x = -Math.PI / 2;
    const patches = [
      [-24, -18, 7], [22, -20, 8], [-26, 12, 6], [26, 8, 7],
      [-16, -26, 6], [14, 14, 5], [-28, -4, 5], [28, -12, 6]
    ];
    for (const [x, z, r] of patches) {
      const patch = add(new T.CircleGeometry(r, 18), m.grassDark, x, -0.02, z);
      patch.rotation.x = -Math.PI / 2;
    }
    // Piso industrial do galpão (textura zonada).
    const W = HALL.maxX - HALL.minX, D = HALL.maxZ - HALL.minZ;
    const floorTexture = makeHallFloorTexture(T);
    const floorMaterial = floorTexture
      ? new T.MeshStandardMaterial({ map: floorTexture, roughness: 0.85 })
      : m.floor;
    const floor = add(new T.PlaneGeometry(W, D), floorMaterial,
      (HALL.minX + HALL.maxX) / 2, 0.02, (HALL.minZ + HALL.maxZ) / 2);
    floor.rotation.x = -Math.PI / 2;
    // Pátio de concreto ao sul (entrada/estacionamento) + faixa de
    // pedestres da porta principal até a cerca.
    const yard = add(new T.PlaneGeometry(56, 9), m.concrete, 0, 0.01, 19.8);
    yard.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 6; i++) {
      add(new T.BoxGeometry(2.6, 0.05, 0.55), m.white, 0, 0.05, 16.6 + i * 1.25);
    }
    // Estrada ao sul, FORA da cerca (z=24).
    const road = add(new T.PlaneGeometry(140, 9), m.navy, 0, 0.005, 29);
    road.rotation.x = -Math.PI / 2;
    for (let i = -48; i < 49; i += 4) {
      add(new T.BoxGeometry(2.2, 0.025, 0.18), m.yellow, i, 0.04, 29);
    }
  }
}
