// Estimador de cena (VS07/v21): monta a cena com um THREE falso que
// registra meshes/geometrias, sem browser/WebGL. Draw calls estimados =
// meshes visíveis (1 por mesh; InstancedMesh = 1; Points = 1) +
// casters de sombra (passe de sombra). Triângulos estimados pela
// geometria declarada (fórmulas aproximadas por tipo). É uma estimativa
// de código, NÃO medição de FPS/draw calls reais no aparelho — o
// diagnóstico ?debug=perf continua sendo a fonte real no iPhone.
import { pathToFileURL } from "node:url";
import { join } from "node:path";

export function geometryTriangles(type, args = []) {
  const n = (i, d) => (Number.isFinite(args[i]) ? args[i] : d);
  switch (type) {
    case "BoxGeometry": return 12;
    case "PlaneGeometry": return 2 * n(2, 1) * n(3, 1);
    case "SphereGeometry": return 2 * n(1, 12) * n(2, 8);
    case "CylinderGeometry": return 4 * n(4, 12);
    case "ConeGeometry": return 3 * n(2, 12);
    case "CapsuleGeometry": return n(3, 8) * (4 * n(2, 4) + 2);
    case "TorusGeometry": return 2 * n(2, 8) * n(3, 16);
    case "CircleGeometry": return n(1, 16);
    case "RingGeometry": return 2 * n(2, 16);
    default: return 12;
  }
}

class Vec {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  clone() { return new Vec(this.x, this.y, this.z); }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; }
  divideScalar(s) { this.x /= s; this.y /= s; this.z /= s; return this; }
  lerp(v, a) { this.x += (v.x - this.x) * a; this.y += (v.y - this.y) * a; this.z += (v.z - this.z) * a; return this; }
  length() { return Math.hypot(this.x, this.y, this.z); }
  normalize() { const l = this.length() || 1; return this.divideScalar(l); }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  project() { return this; }
}

class Obj {
  constructor() {
    this.children = []; this.userData = {}; this.name = "";
    this.position = new Vec(); this.rotation = new Vec();
    this.scale = new Vec(1, 1, 1);
    this.visible = true; this.castShadow = false; this.receiveShadow = false;
    this.matrixWorld = { elements: new Array(16).fill(0) };
    this.parent = null;
  }
  add(...cs) { for (const c of cs) { c.parent = this; this.children.push(c); } return this; }
  remove(c) { this.children = this.children.filter(x => x !== c); }
  traverse(fn) { fn(this); for (const c of this.children) c.traverse(fn); }
  updateMatrixWorld() { for (const c of this.children) c.updateMatrixWorld(); }
  lookAt() {}
}

class Geometry {
  constructor(type, args) {
    this.type = type; this.args = args;
    this.triangles = geometryTriangles(type, args);
    this.attributes = {};
    this._makeAttributes(this.triangles);
  }
  _makeAttributes(tris) {
    this.attributes.position = { array: new Float32Array(tris * 9), itemSize: 3, count: tris * 3 };
    this.attributes.normal = { array: new Float32Array(tris * 9), itemSize: 3, count: tris * 3 };
    this.attributes.uv = { array: new Float32Array(tris * 6), itemSize: 2, count: tris * 3 };
  }
  setAttribute(name, attr) {
    this.attributes[name] = attr;
    if (name === "position") this.triangles = Math.floor(attr.count / 3);
    return this;
  }
  setFromPoints(points) {
    this.attributes.position = { array: new Float32Array(points.length * 3), itemSize: 3, count: points.length };
    this.triangles = 0;
    return this;
  }
  toNonIndexed() { const g = this.clone(); return g; }
  clone() {
    const g = new Geometry(this.type, this.args);
    g.triangles = this.triangles;
    g._makeAttributes(this.triangles);
    for (const [k, v] of Object.entries(this.attributes)) {
      if (!g.attributes[k]) g.attributes[k] = { array: v.array.slice(), itemSize: v.itemSize, count: v.count };
    }
    return g;
  }
  applyMatrix4() { return this; }
  dispose() {}
}

const geoClass = type => class extends Geometry {
  constructor(...args) { super(type, args); }
};

class Mesh extends Obj {
  constructor(geometry, material) {
    super(); this.isMesh = true; this.geometry = geometry; this.material = material;
  }
  clone() {
    const m = new Mesh(this.geometry, this.material);
    m.position.copy(this.position); m.rotation.copy(this.rotation); m.scale.copy(this.scale);
    m.name = this.name; m.castShadow = this.castShadow; m.receiveShadow = this.receiveShadow;
    for (const c of this.children) m.add(c.clone());
    return m;
  }
}

class InstancedMesh extends Mesh {
  constructor(geometry, material, count) {
    super(geometry, material); this.isInstancedMesh = true;
    this.count = count; this.instanceMatrix = { needsUpdate: false };
  }
  setMatrixAt() {}
}

class Points extends Obj {
  constructor(geometry, material) { super(); this.isPoints = true; this.geometry = geometry; this.material = material; }
}

class Line extends Obj {
  constructor(geometry, material) { super(); this.isLine = true; this.geometry = geometry; this.material = material; }
}

class Material {
  constructor(opts = {}) { Object.assign(this, opts); this.userData = {}; }
  clone() { const m = new Material({ ...this }); m.userData = {}; return m; }
  dispose() {}
}

export function fakeTHREE() {
  return {
    Group: class extends Obj {},
    Mesh, InstancedMesh, Points, Line, LineLoop: Line,
    BoxGeometry: geoClass("BoxGeometry"),
    PlaneGeometry: geoClass("PlaneGeometry"),
    SphereGeometry: geoClass("SphereGeometry"),
    CylinderGeometry: geoClass("CylinderGeometry"),
    ConeGeometry: geoClass("ConeGeometry"),
    CapsuleGeometry: geoClass("CapsuleGeometry"),
    TorusGeometry: geoClass("TorusGeometry"),
    CircleGeometry: geoClass("CircleGeometry"),
    RingGeometry: geoClass("RingGeometry"),
    BufferGeometry: class extends Geometry { constructor() { super("BufferGeometry", []); this.triangles = 0; this.attributes = {}; } },
    Float32BufferAttribute: class { constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; } },
    MeshStandardMaterial: Material,
    MeshBasicMaterial: Material,
    MeshLambertMaterial: Material,
    ShaderMaterial: Material,
    PointsMaterial: Material,
    LineBasicMaterial: Material,
    Color: class { constructor(c) { this.value = c; } },
    Fog: class { constructor(color, near, far) { Object.assign(this, { color, near, far }); } },
    HemisphereLight: class extends Obj { constructor(sky, ground, i) { super(); Object.assign(this, { sky, ground, i }); } },
    PointLight: class extends Obj { constructor(color, i, distance, decay) { super(); Object.assign(this, { color, i, distance, decay, intensity: i }); } },
    DirectionalLight: class extends Obj {
      constructor(color, i) {
        super(); Object.assign(this, { color, i });
        this.shadow = { mapSize: { set() {} }, camera: {}, bias: 0, normalBias: 0 };
        this.target = new Obj();
      }
    },
    Vector3: Vec,
    Matrix4: class { compose() { return this; } makeRotationY() { return this; } setPosition() { return this; } },
    Quaternion: class { setFromEuler() { return this; } },
    Euler: class { constructor(x, y, z) { Object.assign(this, { x, y, z }); } },
    Scene: class extends Obj {},
    BackSide: 1, DoubleSide: 2, FrontSide: 0,
    AdditiveBlending: 2, SRGBColorSpace: "srgb",
    // Sem document em node: makeCanvasTexture retorna null e os
    // materiais caem para cor sólida (mesma contagem de meshes).
    CanvasTexture: class { constructor(canvas) { this.canvas = canvas; } }
  };
}

export function countScene(root) {
  let meshes = 0, triangles = 0, shadowCasters = 0, points = 0;
  const walk = (o, parentVisible) => {
    const visible = parentVisible && o.visible !== false;
    if (visible && (o.isMesh || o.isPoints || o.isLine)) {
      meshes++;
      const tris = o.geometry?.triangles || 0;
      triangles += o.isInstancedMesh ? tris * (o.count || 0) : tris;
      if (o.isPoints) points++;
      if (o.castShadow) shadowCasters++;
    }
    for (const c of o.children || []) walk(c, visible);
  };
  walk(root, true);
  return { meshes, triangles, shadowCasters, points, drawCalls: meshes + shadowCasters };
}

// Monta a cena completa a partir dos módulos reais de `baseDir`
// (permite medir a v20 de uma cópia e a v21 atual com o mesmo método).
export async function estimateScene(baseDir, { stations = 5 } = {}) {
  const imp = p => import(pathToFileURL(join(baseDir, p)).href);
  const T = fakeTHREE();
  const scene = new T.Group();
  const manager = { scene, add: o => scene.add(o) };
  const layers = {};
  const snap = name => { layers[name] = countScene(scene); };

  const { makeMaterials } = await imp("src/rendering/Materials.js");
  const materials = makeMaterials(T);

  try {
    const env = await imp("src/rendering/Environment.js");
    if (env.Environment) {
      const e = new env.Environment(T, manager);
      e.build?.();
    } else if (env.makeSky) {
      env.makeSky(T, scene);
    }
  } catch { /* camada ausente na versão medida */ }
  snap("ceu/nuvens");

  const { World } = await imp("src/world/World.js");
  new World(T, manager).build();
  snap("mundo (chao+galpao+props)");

  const { StockPoints } = await imp("src/world/StockPoints.js");
  const stock = new StockPoints(T, manager, materials);
  stock.build();
  stock.setLevels(1000, 400, 1000); // pilhas cheias (pior caso visual)
  snap("+deposito/expedicao");

  const types = ["starter", "molding", "pcb", "calibration", "warehouse"];
  const { Buildings } = await imp("src/world/Buildings.js");
  const buildings = new Buildings(T, manager, materials);
  // VS10: até 16 estações (expansão 2); tipos ciclam no pior caso.
  const expansion = stations > 12 ? 2 : stations > 8 ? 1 : 0;
  buildings.sync(
    Array.from({ length: stations }, (_, i) => ({
      id: `s${i}`, type: types[i % types.length], level: 1
    })), expansion);
  snap(`+${stations} estacoes`);

  const { Player } = await imp("src/characters/Player.js");
  const player = new Player(T, manager, null);
  player.build({ x: 0, z: 5.6 });
  const { Ravena } = await imp("src/characters/Ravena.js");
  new Ravena(T, manager).build();
  const { Fernanda } = await imp("src/characters/Fernanda.js");
  new Fernanda(T, manager, materials).build();
  snap("+personagens (Sidney/Ravena/Fernanda+escritorio)");

  // Equipe (v22/v23): pior caso = 6 manutentores + operador +
  // expedidor, rigs fundidos de 3 meshes cada.
  // v28: equipe unificada (rigs + anéis de posto instanciados).
  const { TeamVisuals } = await imp("src/characters/TeamVisuals.js");
  const team = new TeamVisuals(T, manager, materials);
  team.sync({
    maintainers: ["mechanical", "mechanical", "electrical", "electrical",
      "programming", "programming"].map((specialty, i) =>
      ({ id: `m${i}`, specialty })),
    staff: [{ id: "logistics-1", role: "logistics" },
      { id: "shipper-1", role: "shipper" }]
  });
  snap("+equipe completa (8 rigs + aneis)");

  try {
    const fx = await imp("src/rendering/Effects.js");
    if (fx.Effects) {
      const effects = new fx.Effects(T, manager);
      effects.burst?.({ x: 0, y: 1.5, z: 0 });
      snap("+efeitos (particulas)");
    }
  } catch { /* sem efeitos na versão medida */ }

  return { layers, total: countScene(scene) };
}
