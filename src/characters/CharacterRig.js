// Rig premium do Sidney v31 (pacote C): geometria detalhada + texturas
// canvas (camisa/colete e rosto), sem sprites. Rosto com olhos/
// sobrancelhas/nariz/boca (overlay curvo desenhado + nariz/orelhas em
// geometria), cabelo com volume sob o capacete, capacete com aba/
// crista/alça, colete em camadas com faixas refletivas, roupa com
// separação (gola, zíper, bolsos, cinto, dobras), mãos com dedos e
// botas com solado/biqueira. Pivôs de ombro/quadril e animações
// preservados; detalhes fundem por material (vertex colors) para não
// explodir draw calls.
import {
  addOutline, mergeByMaterial, getVertexColorMaterial, paintGeometry
} from "../rendering/mergeStatic.js";
import { sidneyShirtMaterial, faceMaterial } from "../rendering/canvasTextures.js";

export const SIDNEY_BOUNDS = { width: 1.24, height: 2.72, depth: 0.95 };

export function createRig(T) {
  const g = new T.Group();
  const mat = (color, roughness = 0.75) =>
    new T.MeshStandardMaterial({ color, roughness, metalness: 0.03, flatShading: true });
  const skin = mat(0xf2b183, 0.8);
  const vc = getVertexColorMaterial(T);
  const detailNames = [];
  const add = (geo, material, x, y, z, parent = g, name = "") => {
    const o = new T.Mesh(geo, material);
    o.position.set(x, y, z);
    o.castShadow = true;
    if (name) { o.name = name; detailNames.push(name); }
    parent.add(o);
    return o;
  };
  const P = (geo, hex) => paintGeometry(T, geo, hex);

  // ---- Tronco: camisa/colete texturizado + camadas em geometria ----
  const torso = new T.Group();
  torso.position.set(0, 1.12, 0);
  g.add(torso);
  const shirtMat = sidneyShirtMaterial(T) || mat(0x1fc8a9);
  const chest = add(new T.CapsuleGeometry(0.46, 0.62, 3, 10), shirtMat,
    0, 0.42, 0, torso, "camisa-colete-textura");
  (chest.userData ??= {}).noMerge = true;
  addOutline(T, chest, 1.045);
  // Colete aberto em camadas: painéis frontais, ombreiras, gola, zíper.
  for (const sx of [-1, 1]) {
    const panel = add(P(new T.BoxGeometry(0.3, 0.78, 0.09), 0xf39a29),
      vc, sx * 0.27, 0.38, 0.4, torso, "colete-painel");
    panel.rotation.y = sx * -0.28;
    add(P(new T.BoxGeometry(0.31, 0.09, 0.1), 0xe8f2f5),
      vc, sx * 0.27, 0.5, 0.43, torso, "colete-faixa-refletiva");
    add(P(new T.BoxGeometry(0.31, 0.09, 0.1), 0xe8f2f5),
      vc, sx * 0.27, 0.22, 0.43, torso, "colete-faixa-refletiva");
    const shoulderPad = add(P(new T.SphereGeometry(0.21, 12, 9), 0xf39a29),
      vc, sx * 0.47, 0.8, 0, torso, "colete-ombreira");
    shoulderPad.scale.set(1, 0.62, 1);
    // Bolso do colete com aba.
    add(P(new T.BoxGeometry(0.2, 0.22, 0.06), 0xd9821e),
      vc, sx * 0.26, 0.08, 0.46, torso, "colete-bolso");
  }
  add(P(new T.TorusGeometry(0.24, 0.07, 8, 18), 0x12836f),
    vc, 0, 0.86, 0, torso, "gola").rotation.x = Math.PI / 2.25;
  add(P(new T.BoxGeometry(0.07, 0.72, 0.05), 0x263344),
    vc, 0, 0.4, 0.47, torso, "ziper");
  // Cinto + fivela + separação camisa/calça.
  add(P(new T.CylinderGeometry(0.44, 0.46, 0.13, 10), 0x263344),
    vc, 0, -0.04, 0, torso, "cinto");
  add(P(new T.BoxGeometry(0.2, 0.13, 0.06), 0xf3c64f),
    vc, 0, -0.04, 0.45, torso, "fivela");
  // Dobras da roupa (linhas suaves nas laterais).
  for (const sx of [-1, 1]) {
    const fold = add(P(new T.BoxGeometry(0.05, 0.55, 0.05), 0x12836f),
      vc, sx * 0.44, 0.35, 0.18, torso, "dobra-roupa");
    fold.rotation.z = sx * 0.12;
  }

  // ---- Cabeça: rosto detalhado, cabelo com volume, capacete ----
  const head = new T.Group();
  head.position.set(0, 2.06, 0);
  g.add(head);
  const skull = add(new T.SphereGeometry(0.42, 13, 10), skin, 0, 0.14, 0, head, "cabeca");
  skull.scale.set(0.96, 1.02, 0.98);
  (skull.userData ??= {}).noMerge = true;
  addOutline(T, skull, 1.035);
  // Overlay curvo do rosto (canvas): olhos/sobrancelhas/boca/bochechas.
  const faceMat = faceMaterial(T, {});
  if (faceMat && T.CylinderGeometry) {
    const face = add(
      new T.CylinderGeometry(0.425, 0.425, 0.62, 20, 1, true, -0.78, 1.56),
      faceMat, 0, 0.13, 0, head, "rosto-textura");
    (face.userData ??= {}).noMerge = true;
    face.castShadow = false;
  } else {
    // Fallback geometria (sem canvas): olhos/sobrancelhas/boca.
    for (const sx of [-1, 1]) {
      add(P(new T.SphereGeometry(0.055, 10, 8), 0x263344), vc, sx * 0.15, 0.18, 0.39, head, "olho");
      add(P(new T.BoxGeometry(0.14, 0.04, 0.03), 0x3a2a1c), vc, sx * 0.15, 0.31, 0.4, head, "sobrancelha");
    }
    add(P(new T.BoxGeometry(0.16, 0.045, 0.03), 0xb84a3a), vc, 0, -0.02, 0.41, head, "boca");
  }
  // Nariz, orelhas e queixo em geometria.
  const nose = add(P(new T.SphereGeometry(0.075, 10, 8), 0xe89a6b),
    vc, 0, 0.08, 0.42, head, "nariz");
  nose.scale.set(0.8, 1.15, 0.9);
  for (const sx of [-1, 1]) {
    const ear = add(P(new T.SphereGeometry(0.1, 10, 8), 0xf2b183),
      vc, sx * 0.41, 0.12, 0, head, "orelha");
    ear.scale.set(0.45, 0.8, 0.65);
  }
  // Cabelo castanho com volume (laterais/nuca sob o capacete).
  const hair = 0x4a3120;
  const hairBack = add(P(new T.SphereGeometry(0.43, 13, 10), hair),
    vc, 0, 0.22, -0.1, head, "cabelo-volume");
  hairBack.scale.set(0.98, 0.95, 0.95);
  for (const sx of [-1, 1]) {
    const side = add(P(new T.CapsuleGeometry(0.11, 0.3, 3, 9), hair),
      vc, sx * 0.38, 0.02, -0.12, head, "cabelo-lateral");
    side.rotation.z = sx * 0.15;
    // Costeleta.
    add(P(new T.BoxGeometry(0.07, 0.22, 0.1), hair),
      vc, sx * 0.38, 0.08, 0.2, head, "costeleta");
  }
  add(P(new T.CapsuleGeometry(0.3, 0.22, 3, 10), hair),
    vc, 0, -0.08, -0.34, head, "cabelo-nuca");
  // Capacete amarelo: casco, crista, aba frontal/traseira, alça.
  const helmet = add(
    P(new T.SphereGeometry(0.48, 20, 13, 0, Math.PI * 2, 0, Math.PI * 0.54), 0xffc93c),
    vc, 0, 0.27, 0, head, "capacete-casco");
  helmet.castShadow = true;
  const crest = add(P(new T.BoxGeometry(0.14, 0.13, 0.78), 0xf3b41e),
    vc, 0, 0.68, -0.02, head, "capacete-crista");
  crest.rotation.x = -0.06;
  add(P(new T.CylinderGeometry(0.55, 0.57, 0.07, 20), 0xffc93c),
    vc, 0, 0.34, 0, head, "capacete-aba");
  add(P(new T.BoxGeometry(0.64, 0.06, 0.3), 0xf3b41e),
    vc, 0, 0.32, 0.52, head, "capacete-aba-frontal");
  for (const sx of [-1, 1]) {
    const strap = add(P(new T.BoxGeometry(0.06, 0.42, 0.1), 0x263344),
      vc, sx * 0.42, 0.08, 0.08, head, "capacete-alca");
    strap.rotation.z = sx * 0.18;
  }
  // Lanterna do capacete.
  add(P(new T.BoxGeometry(0.16, 0.14, 0.1), 0x263344),
    vc, 0.3, 0.52, 0.42, head, "capacete-lanterna");
  add(P(new T.CylinderGeometry(0.05, 0.05, 0.05, 10), 0xfff3b0),
    vc, 0.3, 0.52, 0.48, head, "capacete-lanterna-lente")
    .rotation.x = Math.PI / 2;

  // ---- Braços: manga, antebraço, mão com dedos ----
  const arms = [];
  for (const sx of [-1, 1]) {
    const shoulder = new T.Group();
    shoulder.position.set(sx * 0.5, 0.78, 0);
    torso.add(shoulder);
    const upper = add(P(new T.CapsuleGeometry(0.16, 0.3, 3, 10), 0x17b39a),
      vc, sx * 0.05, -0.2, 0, shoulder, "manga");
    upper.rotation.z = sx * 0.1;
    add(P(new T.CylinderGeometry(0.17, 0.18, 0.13, 10), 0xf39a29),
      vc, sx * 0.07, -0.42, 0, shoulder, "manga-faixa");
    const forearm = add(P(new T.CapsuleGeometry(0.125, 0.5, 3, 10), 0xf2b183),
      vc, sx * 0.08, -0.7, 0, shoulder, "antebraco");
    forearm.castShadow = false;
    // Mão: palma + 4 dedos + polegar.
    const palm = add(P(new T.SphereGeometry(0.13, 12, 9), 0xf2b183),
      vc, sx * 0.09, -1.08, 0.02, shoulder, "mao-palma");
    palm.scale.set(0.85, 1.1, 0.6);
    for (let f = 0; f < 4; f++) {
      add(P(new T.CapsuleGeometry(0.032, 0.09, 3, 7), 0xf2b183),
        vc, sx * 0.09 + (f - 1.5) * 0.055, -1.24, 0.03, shoulder, "mao-dedo");
    }
    const thumb = add(P(new T.CapsuleGeometry(0.035, 0.08, 3, 7), 0xf2b183),
      vc, sx * 0.02, -1.12, 0.09, shoulder, "mao-polegar");
    thumb.rotation.z = sx * 0.7;
    mergeByMaterial(T, shoulder, { castShadow: true, receiveShadow: false });
    shoulder.rotation.z = sx * 0.14;
    arms.push(shoulder);
  }

  // ---- Pernas: calça com bolsos/dobras + bota completa ----
  const legs = [];
  for (const sx of [-1, 1]) {
    const hip = new T.Group();
    hip.position.set(sx * 0.23, 1.06, 0);
    g.add(hip);
    add(P(new T.CapsuleGeometry(0.19, 0.6, 3, 10), 0x274b73),
      vc, 0, -0.42, 0, hip, "calca");
    // Bolso lateral + faixa refletiva na barra.
    add(P(new T.BoxGeometry(0.08, 0.26, 0.3), 0x1d3a5c),
      vc, sx * 0.19, -0.38, 0.02, hip, "calca-bolso");
    add(P(new T.CylinderGeometry(0.2, 0.21, 0.12, 12), 0xe8f2f5),
      vc, 0, -0.78, 0, hip, "calca-faixa");
    const fold = add(P(new T.BoxGeometry(0.05, 0.5, 0.05), 0x1d3a5c),
      vc, 0.1, -0.45, 0.16, hip, "calca-dobra");
    fold.rotation.z = 0.1;
    // Bota: cano, biqueira, solado.
    add(P(new T.CylinderGeometry(0.17, 0.19, 0.3, 12), 0x2e3d4d),
      vc, 0, -0.88, 0, hip, "bota-cano");
    const toe = add(P(new T.SphereGeometry(0.19, 12, 9), 0x2e3d4d),
      vc, 0, -0.98, 0.14, hip, "bota-biqueira");
    toe.scale.set(0.92, 0.62, 1.25);
    add(P(new T.BoxGeometry(0.36, 0.1, 0.58), 0x1d2b3a),
      vc, 0, -1.05, 0.1, hip, "bota-solado");
    mergeByMaterial(T, hip, { castShadow: false, receiveShadow: false });
    legs.push(hip);
  }

  (g.userData ??= {}).parts = { torso, head, arms, legs };
  g.userData.detailNames = detailNames;
  g.userData.detailCount = detailNames.length;
  g.userData.bounds = { ...SIDNEY_BOUNDS };
  mergeByMaterial(T, torso, { castShadow: false, receiveShadow: false });
  mergeByMaterial(T, head, { castShadow: false, receiveShadow: false });
  return g;
}
