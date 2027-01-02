// Chão v21 (VS07): grama viva fora, piso industrial dentro da área da
// fábrica (grade de placas, faixas de segurança amarelas, marcações de
// baia e corredor) numa textura canvas única = 1 draw call. Estrada ao
// sul mantida. Tudo estático: entra no merge por material do World.
function makeFloorTexture(T) {
  if (typeof document === "undefined" || !T.CanvasTexture) return null;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 796; // v24: piso estendido ao sul (baias de expansão)
  const ctx = canvas.getContext("2d");
  // Base de concreto azulado + grade de placas.
  ctx.fillStyle = "#aebbc2";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "rgba(46,61,77,0.35)";
  ctx.lineWidth = 3;
  for (let x = 0; x <= canvas.width; x += 86) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
  }
  for (let y = 0; y <= canvas.height; y += 86) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
  }
  // Faixas de segurança (amarelo/preto) nas bordas norte e sul.
  const stripe = y => {
    for (let x = -40; x < canvas.width + 40; x += 56) {
      ctx.fillStyle = "#ffc93c";
      ctx.beginPath();
      ctx.moveTo(x, y + 26); ctx.lineTo(x + 28, y); ctx.lineTo(x + 56, y);
      ctx.lineTo(x + 28, y + 26); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#2e3d4d";
      ctx.beginPath();
      ctx.moveTo(x + 28, y + 26); ctx.lineTo(x + 56, y); ctx.lineTo(x + 84, y);
      ctx.lineTo(x + 56, y + 26); ctx.closePath(); ctx.fill();
    }
  };
  stripe(0);
  stripe(canvas.height - 26);
  // Marcações de baia: v24 são geometria dinâmica em Buildings.js
  // (livre = teal sólido, bloqueada por expansão = âmbar segmentado),
  // então a textura não desenha mais baias fixas 4×2.
  // Corredor de pedestres tracejado.
  ctx.strokeStyle = "rgba(255,255,255,0.8)";
  ctx.lineWidth = 6;
  ctx.setLineDash([26, 20]);
  ctx.beginPath();
  ctx.moveTo(30, canvas.height - 70);
  ctx.lineTo(canvas.width - 30, canvas.height - 70);
  ctx.stroke();
  ctx.setLineDash([]);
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
    // Grama base + manchas de tom mais escuro (fundidas depois).
    const grass = add(new T.PlaneGeometry(140, 140), m.grass, 0, -0.04, 0); // v26: sem void nas bordas
    grass.rotation.x = -Math.PI / 2;
    const patches = [
      [-24, -18, 7], [22, -20, 8], [-26, 12, 6], [26, 8, 7],
      [-16, -26, 6], [14, 14, 5], [-28, -4, 5], [28, -12, 6]
    ];
    for (const [x, z, r] of patches) {
      const patch = add(new T.CircleGeometry(r, 18), m.grassDark, x, -0.02, z);
      patch.rotation.x = -Math.PI / 2;
    }
    // Piso industrial da área produtiva (depósito→expedição, estações
    // e fileiras de expansão ao sul: z −4,5…16,5).
    const floorTexture = makeFloorTexture(T);
    const floorMaterial = floorTexture
      ? new T.MeshStandardMaterial({ map: floorTexture, roughness: 0.85 })
      : m.floor;
    const floor = add(new T.PlaneGeometry(27, 21), floorMaterial, 0, 0.01, 6);
    floor.rotation.x = -Math.PI / 2;
    // Estrada ao sul, FORA da cerca (z=24): asfalto + faixas.
    const road = add(new T.PlaneGeometry(140, 9), m.navy, 0, 0.005, 29);
    road.rotation.x = -Math.PI / 2;
    for (let i = -48; i < 49; i += 4) {
      add(new T.BoxGeometry(2.2, 0.025, 0.18), m.yellow, i, 0.04, 29);
    }
  }
}
