// Texturas canvas v31 (pacote C): detalhe de superfície desenhado em
// canvas 2D (sem sprites, sem arquivos externos) — kimono floral da
// Fernanda, colete/camisa do Sidney, rosto (overlay curvo), pelo da
// Ravena, atlas de placas de zona e plaquetas das máquinas. Tamanhos
// proporcionais ao tamanho da peça na tela (rosto/kimono 256, placas
// 1024 só onde o texto precisa ser lido de longe). Sem document ou sem
// CanvasTexture (node/testes), retorna null e quem chama usa a cor
// sólida equivalente — o jogo nunca quebra por falta de textura.

export function makeCanvasTexture(T, width, height, draw) {
  if (typeof document === "undefined" || !T?.CanvasTexture) return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    draw(ctx, width, height);
    const texture = new T.CanvasTexture(canvas);
    if (T.SRGBColorSpace) texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  } catch {
    return null;
  }
}

function texturedMaterial(T, texture, fallbackColor, opts = {}) {
  if (!texture) return null;
  return new T.MeshStandardMaterial({
    map: texture, roughness: 0.8, metalness: 0.02, ...opts
  });
}

// Kimono floral: fundo teal profundo, flores rosa/amarelas com miolo,
// folhas e faixa de borda — desenhado, não foto.
export function kimonoMaterial(T) {
  const texture = makeCanvasTexture(T, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#1e7a6e";
    ctx.fillRect(0, 0, w, h);
    // Trama sutil diagonal.
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 2;
    for (let i = -h; i < w; i += 14) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke();
    }
    const flower = (x, y, r, petal, center) => {
      ctx.fillStyle = "#2e9e6b";
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * r * 1.15, y + Math.sin(a) * r * 1.15,
          r * 0.55, r * 0.28, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = petal;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62,
          r * 0.52, r * 0.34, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = center;
      ctx.beginPath(); ctx.arc(x, y, r * 0.34, 0, Math.PI * 2); ctx.fill();
    };
    const spots = [
      [42, 48, 17, "#f28bb4", "#ffd23c"], [128, 34, 13, "#ffd23c", "#e85d75"],
      [214, 58, 18, "#f6a5c0", "#fff3d6"], [82, 118, 14, "#ffd23c", "#e85d75"],
      [176, 128, 17, "#f28bb4", "#ffd23c"], [40, 198, 15, "#f6a5c0", "#ffd23c"],
      [130, 212, 18, "#f28bb4", "#fff3d6"], [222, 196, 13, "#ffd23c", "#e85d75"],
      [128, 128, 10, "#ffffff", "#ffd23c"]
    ];
    for (const [x, y, r, p, c] of spots) flower(x, y, r, p, c);
  });
  return texturedMaterial(T, texture, 0x2e8f86);
}

// Camisa/colete do Sidney: teal com faixas refletivas prateadas,
// costuras e logo discreto — lê como uniforme industrial.
export function sidneyShirtMaterial(T) {
  const texture = makeCanvasTexture(T, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#17b39a";
    ctx.fillRect(0, 0, w, h);
    // Dobras suaves verticais.
    for (let x = 0; x < w; x += 32) {
      ctx.fillStyle = "rgba(0,0,0,0.07)";
      ctx.fillRect(x, 0, 7, h);
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fillRect(x + 9, 0, 5, h);
    }
    // Faixas refletivas do colete (duas horizontais + verticais).
    ctx.fillStyle = "#f39a29";
    ctx.fillRect(0, 62, w, 52);
    ctx.fillRect(0, 168, w, 52);
    ctx.fillStyle = "#eef6f8";
    ctx.fillRect(0, 80, w, 16);
    ctx.fillRect(0, 186, w, 16);
    ctx.fillStyle = "rgba(243,154,41,0.9)";
    ctx.fillRect(52, 0, 26, h);
    ctx.fillRect(178, 0, 26, h);
    ctx.fillStyle = "#eef6f8";
    ctx.fillRect(60, 0, 10, h);
    ctx.fillRect(186, 0, 10, h);
    // Bolso + logo.
    ctx.strokeStyle = "rgba(10,40,50,0.55)";
    ctx.lineWidth = 3;
    ctx.strokeRect(104, 118, 48, 40);
    ctx.fillStyle = "#173a5e";
    ctx.font = "900 19px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("FC", 128, 145);
  });
  return texturedMaterial(T, texture, 0x1fc8a9);
}

// Rosto desenhado para overlay curvo (cilindro parcial) sobre a esfera
// da cabeça: sobrancelhas, olhos com brilho, nariz, boca e bochechas
// em fundo transparente — a geometria (nariz/orelhas) continua por cima.
export function faceMaterial(T, { skin = "#f2b183", brow = "#3a2a1c",
  lip = "#b84a3a", blush = "rgba(242,120,120,0.55)", lashes = false } = {}) {
  const texture = makeCanvasTexture(T, 256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const eye = (cx) => {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.ellipse(cx, 108, 21, 15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#263344";
      ctx.beginPath(); ctx.arc(cx, 109, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(cx + 4, 104, 3.6, 0, Math.PI * 2); ctx.fill();
      if (lashes) {
        ctx.strokeStyle = "#263344";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(cx - 20, 102); ctx.quadraticCurveTo(cx, 88, cx + 21, 100);
        ctx.stroke();
      }
    };
    eye(82); eye(174);
    // Sobrancelhas.
    ctx.strokeStyle = brow;
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(58, 76); ctx.quadraticCurveTo(82, 64, 108, 74); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(148, 74); ctx.quadraticCurveTo(174, 64, 198, 76); ctx.stroke();
    // Nariz (sombra suave; a geometria dá o volume).
    ctx.strokeStyle = "rgba(160,90,50,0.65)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(128, 118); ctx.quadraticCurveTo(136, 146, 124, 154);
    ctx.stroke();
    // Boca sorrindo.
    ctx.strokeStyle = lip;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(128, 168, 34, Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();
    // Bochechas.
    ctx.fillStyle = blush;
    for (const cx of [48, 208]) {
      ctx.beginPath(); ctx.ellipse(cx, 152, 20, 12, 0, 0, Math.PI * 2); ctx.fill();
    }
    void skin;
  });
  if (!texture) return null;
  return new T.MeshStandardMaterial({
    map: texture, transparent: true, roughness: 0.85,
    metalness: 0, depthWrite: false,
    ...(T.DoubleSide ? { side: T.DoubleSide } : {})
  });
}

// Pelo curto da Ravena: cinza com mechas mais escuras/claras.
export function ravenaFurMaterial(T) {
  const texture = makeCanvasTexture(T, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#8b93a1";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const x = (i * 67) % w, y = (i * 41) % h;
      ctx.strokeStyle = i % 3 ? "rgba(90,98,112,0.5)" : "rgba(190,198,210,0.5)";
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 7, y + 16); ctx.stroke();
    }
  });
  return texturedMaterial(T, texture, 0x8b93a1, { roughness: 0.92 });
}

// Atlas de placas suspensas das zonas do galpão (1 textura, 1 material,
// geometrias com UV deslocado fundem num mesh só).
export const ZONE_SIGNS = [
  { id: "recebimento", text: "RECEBIMENTO", bg: "#1d6f9c" },
  { id: "producao", text: "PRODUÇÃO", bg: "#173a5e" },
  { id: "expedicao", text: "EXPEDIÇÃO", bg: "#12836f" },
  { id: "manutencao", text: "MANUTENÇÃO", bg: "#b96a12" },
  { id: "escritorio", text: "ESCRITÓRIO", bg: "#5b4a9e" }
];
export function zoneSignMaterial(T) {
  const cellW = 512, cellH = 128;
  const texture = makeCanvasTexture(
    T, cellW, cellH * ZONE_SIGNS.length, (ctx, w) => {
      ZONE_SIGNS.forEach((sign, i) => {
        const y = i * cellH;
        ctx.fillStyle = sign.bg;
        ctx.fillRect(0, y, w, cellH);
        ctx.fillStyle = "#ffc93c";
        ctx.fillRect(0, y + cellH - 12, w, 12);
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 62px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(sign.text, w / 2, y + cellH / 2 - 4);
      });
    });
  if (!texture) return null;
  return new T.MeshStandardMaterial({
    map: texture, roughness: 0.65,
    ...(T.DoubleSide ? { side: T.DoubleSide } : {})
  });
}
// Desloca o UV de uma geometria para a célula i do atlas vertical.
export function atlasUv(geometry, index, count) {
  const uv = geometry?.attributes?.uv;
  if (!uv?.array) return geometry;
  for (let i = 0; i < uv.count; i++) {
    uv.array[i * 2 + 1] = (uv.array[i * 2 + 1] + (count - 1 - index)) / count;
  }
  return geometry;
}

// Plaquetas das estações (nome + faixa de segurança) em atlas por tipo.
export const MACHINE_PLATES = [
  { type: "starter", text: "MONTAGEM", bg: "#c94f38" },
  { type: "molding", text: "INJEÇÃO", bg: "#1d6f9c" },
  { type: "pcb", text: "SOLDAGEM", bg: "#173a5e" },
  { type: "calibration", text: "CALIBRAÇÃO", bg: "#12836f" },
  { type: "warehouse", text: "ARMAZÉM", bg: "#5d6b7a" }
];
export function machinePlateMaterial(T) {
  const cellW = 384, cellH = 96;
  const texture = makeCanvasTexture(
    T, cellW, cellH * MACHINE_PLATES.length, (ctx, w) => {
      MACHINE_PLATES.forEach((plate, i) => {
        const y = i * cellH;
        ctx.fillStyle = plate.bg;
        ctx.fillRect(0, y, w, cellH);
        ctx.fillStyle = "#ffc93c";
        for (let x = -20; x < w; x += 44) {
          ctx.beginPath();
          ctx.moveTo(x, y + cellH); ctx.lineTo(x + 22, y + cellH - 16);
          ctx.lineTo(x + 44, y + cellH); ctx.closePath(); ctx.fill();
        }
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 46px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(plate.text, w / 2, y + cellH / 2 - 6);
      });
    });
  if (!texture) return null;
  return new T.MeshStandardMaterial({ map: texture, roughness: 0.6 });
}
