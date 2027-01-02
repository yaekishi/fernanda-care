// Qualidade adaptativa v31 (pacote D): começa na alta (pixelRatio até
// 2 — personagens nítidos no iPhone) e só reduz se o FPS medido em
// janelas estáveis ficar abaixo do limiar com histerese
// (AdaptiveQuality.js). Ordem de redução: pixelRatio -> efeitos ->
// sombras; geometria dos personagens nunca é destruída. Meta 60 FPS,
// piso 30. Guardrails de cena (estimativa por código em
// tests/scene-estimate.mjs): <150 meshes e <150k triângulos.
export const QUALITY_LEVELS = [
  { id: "alta", label: "Alta", pixelRatio: 2, shadowMapSize: 1024,
    shadows: true, effectsDensity: 1 },
  { id: "media", label: "Média", pixelRatio: 1.5, shadowMapSize: 1024,
    shadows: true, effectsDensity: 0.7 },
  { id: "baixa", label: "Baixa", pixelRatio: 1.25, shadowMapSize: 512,
    shadows: true, effectsDensity: 0.4 },
  { id: "contingencia", label: "Contingência", pixelRatio: 1,
    shadowMapSize: 512, shadows: false, effectsDensity: 0.25 }
];

export const QUALITY = {
  pixelRatioMax: 2,
  shadows: true,
  shadowMapSize: 1024,
  antialias: true,
  fog: true,
  diagnostics: true
};

export const SCENE_GUARDRAILS = { maxDrawCalls: 150, maxTriangles: 150000 };
