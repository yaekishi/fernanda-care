// Iluminação v21 (VS07): hemisférica (céu/grama) + 1 direcional com
// sombras (mapa 1024, câmera ortográfica cobrindo a área jogável).
// Sem segunda direcional de preenchimento: a hemisférica faz esse papel
// com custo menor. Casters seletivos: personagens e estações.
export class Lighting {
  constructor(T, scene, quality = {}) {
    scene.add(new T.HemisphereLight(0xcfefff, 0x6fae57, 1.05));
    const sun = new T.DirectionalLight(0xfff1d6, 2.4);
    sun.position.set(-26, 40, 20);
    sun.castShadow = quality.shadows !== false;
    const size = quality.shadowMapSize || 1024;
    if (sun.shadow?.mapSize?.set) sun.shadow.mapSize.set(size, size);
    if (sun.shadow?.camera) {
      Object.assign(sun.shadow.camera, {
        left: -34, right: 34, top: 34, bottom: -34, near: 4, far: 110
      });
    }
    if (sun.shadow) {
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.03;
    }
    scene.add(sun);
    if (sun.target) scene.add(sun.target);
    this.sun = sun;
  }

  // Qualidade adaptativa v31: reduz/desliga sombras antes de qualquer
  // geometria. Trocar o tamanho do mapa exige descartar o mapa atual.
  setShadowQuality({ shadows = true, shadowMapSize = 1024 } = {}) {
    const sun = this.sun;
    if (!sun) return;
    sun.castShadow = shadows !== false;
    if (sun.shadow?.mapSize?.set &&
        sun.shadow.mapSize.x !== shadowMapSize) {
      sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
      if (sun.shadow.map) {
        sun.shadow.map.dispose?.();
        sun.shadow.map = null;
      }
    }
  }
}
