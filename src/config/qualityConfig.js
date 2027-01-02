// Qualidade visual v21 (VS07): sombras ligadas com mapa pequeno (1024) e
// casters seletivos (personagens/estações); pixelRatio NÃO sobe (teto 1.5
// mantido da v20 para proteger FPS no iPhone). Guardrails provisórios de
// cena (estimativa por código em tests/scene-estimate.mjs): <150 draw
// calls e <150k triângulos visíveis no pior caso (5 estações).
export const QUALITY = {
  pixelRatioMax: 1.5,
  shadows: true,
  shadowMapSize: 1024,
  antialias: true,
  fog: true,
  diagnostics: true
};

export const SCENE_GUARDRAILS = { maxDrawCalls: 150, maxTriangles: 150000 };
