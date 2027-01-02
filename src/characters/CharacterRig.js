// Rig do Sidney v21 (VS07): proporções cartoon (cabeça grande), rosto
// expressivo simples (olhos/sorriso/bochechas), capacete amarelo com
// aba, camiseta teal com colete de segurança laranja, calça marinho.
// Braços/pernas com pivô no ombro/quadril para andar de verdade
// (CharacterAnimation). Contorno sutil só tronco/cabeça. Peças
// principais projetam sombra.
import {
  addOutline, mergeByMaterial, getVertexColorMaterial, paintGeometry
} from "../rendering/mergeStatic.js";

export function createRig(T) {
  const g = new T.Group();
  const mat = (color, roughness = 0.75) =>
    new T.MeshStandardMaterial({ color, roughness, metalness: 0.03, flatShading: true });
  const skin = mat(0xf2b183, 0.8);
  const shirt = mat(0x1fc8a9);
  const add = (geo, material, x, y, z, parent = g) => {
    const o = new T.Mesh(geo, material);
    o.position.set(x, y, z);
    o.castShadow = true;
    parent.add(o);
    return o;
  };

  const vc = getVertexColorMaterial(T);
  // Tronco com colete (faixas refletivas prateadas).
  const torso = new T.Group();
  torso.position.set(0, 1.12, 0);
  g.add(torso);
  const chest = add(new T.CapsuleGeometry(0.46, 0.62, 4, 10), shirt, 0, 0.42, 0, torso);
  (chest.userData ??= {}).noMerge = true;
  addOutline(T, chest, 1.05);
  add(paintGeometry(T, new T.BoxGeometry(0.78, 0.5, 0.62), 0xf39a29), vc, 0, 0.34, 0, torso);
  add(paintGeometry(T, new T.BoxGeometry(0.8, 0.09, 0.64), 0xe8f2f5), vc, 0, 0.42, 0, torso);
  add(paintGeometry(T, new T.BoxGeometry(0.8, 0.09, 0.64), 0xe8f2f5), vc, 0, 0.18, 0, torso);

  // Cabeça grande cartoon + rosto + capacete com aba.
  const head = new T.Group();
  head.position.set(0, 2.06, 0);
  g.add(head);
  const skull = add(new T.SphereGeometry(0.42, 14, 11), skin, 0, 0.14, 0, head);
  (skull.userData ??= {}).noMerge = true;
  addOutline(T, skull, 1.04);
  for (const sx of [-1, 1]) {
    add(paintGeometry(T, new T.SphereGeometry(0.055, 8, 6), 0x263344), vc, sx * 0.15, 0.18, 0.39, head);
    add(paintGeometry(T, new T.SphereGeometry(0.075, 8, 6), 0xf2a0a0), vc, sx * 0.26, 0.02, 0.34, head);
    add(paintGeometry(T, new T.BoxGeometry(0.13, 0.035, 0.03), 0x263344), vc, sx * 0.15, 0.3, 0.4, head);
  }
  add(paintGeometry(T, new T.BoxGeometry(0.16, 0.045, 0.03), 0xb84a3a), vc, 0, -0.02, 0.41, head);
  const helmet = add(
    paintGeometry(T, new T.SphereGeometry(0.47, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.52), 0xffc93c),
    vc, 0, 0.24, 0, head);
  helmet.castShadow = true;
  add(paintGeometry(T, new T.BoxGeometry(0.62, 0.06, 0.34), 0xffc93c), vc, 0, 0.3, 0.42, head);

  // Braços com pivô no ombro (manga + antebraço + mão).
  const arms = [];
  for (const sx of [-1, 1]) {
    const shoulder = new T.Group();
    shoulder.position.set(sx * 0.5, 0.78, 0); // v27: dentro do raio 0,56
    torso.add(shoulder);
    add(paintGeometry(T, new T.CapsuleGeometry(0.15, 0.3, 3, 8), 0x1fc8a9), vc, sx * 0.05, -0.2, 0, shoulder);
    const forearm = add(paintGeometry(T, new T.CapsuleGeometry(0.12, 0.55, 3, 8), 0xf2b183), vc, sx * 0.08, -0.68, 0, shoulder);
    forearm.castShadow = false;
    // Manga+antebraço fundidos (vertex colors); pivô continua animando.
    mergeByMaterial(T, shoulder, { castShadow: true, receiveShadow: false });
    shoulder.rotation.z = sx * 0.14;
    arms.push(shoulder);
  }

  // Pernas com pivô no quadril (calça + bota).
  const legs = [];
  for (const sx of [-1, 1]) {
    const hip = new T.Group();
    hip.position.set(sx * 0.23, 1.06, 0);
    g.add(hip);
    add(paintGeometry(T, new T.CapsuleGeometry(0.18, 0.62, 3, 8), 0x274b73), vc, 0, -0.42, 0, hip);
    const shoe = add(paintGeometry(T, new T.BoxGeometry(0.32, 0.18, 0.52), 0x2e3d4d), vc, 0, -0.95, 0.1, hip);
    shoe.castShadow = false;
    mergeByMaterial(T, hip, { castShadow: true, receiveShadow: false });
    legs.push(hip);
  }

  (g.userData ??= {}).parts = { torso, head, arms, legs };
  // Detalhes estáticos (colete, rosto, capacete) fundidos por material;
  // membros animados e peças com contorno ficam fora do merge.
  mergeByMaterial(T, torso, { castShadow: false, receiveShadow: false });
  mergeByMaterial(T, head, { castShadow: false, receiveShadow: false });
  return g;
}
