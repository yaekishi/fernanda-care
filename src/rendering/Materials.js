// Paleta v21 (VS07): cartoon premium vibrante e harmonizada — teal/coral/
// amarelo como trio principal, azul/marinho de apoio, grama viva. Materiais
// compartilhados (1 instância por cor) para o merge por material funcionar
// e manter draw calls baixos. flatShading dá a faceta estilizada nas
// primitivas sem custo extra de geometria.
export const PALETTE = {
  navy: 0x173a5e,
  blue: 0x2fb3e8,
  teal: 0x1fc8a9,
  coral: 0xff7a59,
  yellow: 0xffc93c,
  grass: 0x6fce62,
  grassDark: 0x53b84e,
  concrete: 0xd8d2bd,
  floor: 0xb9c4c9,
  white: 0xfff6e8,
  dark: 0x2e3d4d,
  red: 0xe83a3a,
  pink: 0xed70ae,
  purple: 0x8170ef,
  orange: 0xf39a29,
  skin: 0xf2b183,
  outline: 0x1d2b3a
};

export function makeMaterials(T) {
  const m = (color, opts = {}) => new T.MeshStandardMaterial({
    color, roughness: 0.72, metalness: 0.03, flatShading: true, ...opts
  });
  return {
    navy: m(PALETTE.navy),
    blue: m(PALETTE.blue),
    teal: m(PALETTE.teal),
    coral: m(PALETTE.coral),
    yellow: m(PALETTE.yellow),
    grass: m(PALETTE.grass, { roughness: 0.95 }),
    grassDark: m(PALETTE.grassDark, { roughness: 0.95 }),
    concrete: m(PALETTE.concrete, { roughness: 0.9 }),
    floor: m(PALETTE.floor, { roughness: 0.85 }),
    white: m(PALETTE.white),
    dark: m(PALETTE.dark),
    red: m(PALETTE.red, { emissive: 0x7a0d0d, emissiveIntensity: 0.55 }),
    pink: m(PALETTE.pink),
    purple: m(PALETTE.purple),
    orange: m(PALETTE.orange),
    glass: new T.MeshStandardMaterial({
      color: 0x8fe3f2, roughness: 0.18, metalness: 0.12,
      transparent: true, opacity: 0.62
    }),
    // Lâmpada de estação acesa: emissivo leve para ler de longe.
    lampOn: m(0x2ee6b8, { emissive: 0x0d8a68, emissiveIntensity: 0.7 }),
    lampWarn: m(0xffd23c, { emissive: 0xa87400, emissiveIntensity: 0.7 })
  };
}
