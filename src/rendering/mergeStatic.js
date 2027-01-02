// Merge de geometria estática por material (v21/VS07): a cena v20 tinha
// ~580 meshes (1 draw call cada); fundir estáticos que compartilham o
// mesmo material derruba os draw calls para dentro do guardrail (<150)
// sem mudar o visual. Transformações do mundo são "assadas" na geometria
// fundida RELATIVA ao grupo raiz do merge (v26: antes assava a matriz
// MUNDIAL e recolocava sob o grupo — grupo fora da origem = transformação
// duplicada: cabeça/pernas da Ravena soltas, braços de funcionários
// flutuando, escritório/depósito deslocados para fora do lugar).
// Meshes com userData.noMerge (animados, lâmpada, produtos,
// contornos) ficam fora. Sem dependência de addons do Three.
export function mergeByMaterial(T, root, { castShadow = false, receiveShadow = true, castOnlyMaterials = null } = {}) {
  if (!T.BufferGeometry || !T.Float32BufferAttribute) return root;
  root.updateMatrixWorld?.(true);
  // Inversa da matriz mundial da raiz: a geometria fundida vive como
  // filha da raiz, então cada peça é assada no espaço LOCAL da raiz.
  let rootInverse = null;
  if (T.Matrix4 && root.matrixWorld) {
    const m = new T.Matrix4();
    if (m.copy && m.invert) rootInverse = m.copy(root.matrixWorld).invert();
  }
  const byMaterial = new Map();
  const kept = [];
  const collect = (obj, parentMatrix) => {
    for (const child of [...(obj.children || [])]) {
      // Grupo marcado noMerge (ex.: parede sul/teto do cutaway v31):
      // subárvore inteira fica fora do merge estático.
      if (!child.isMesh && child.userData?.noMerge) continue;
      if (child.isMesh && child.geometry && !child.userData?.noMerge) {
        const geo = child.geometry.toNonIndexed
          ? child.geometry.toNonIndexed()
          : child.geometry.clone();
        if (child.matrixWorld && geo.applyMatrix4) {
          if (rootInverse && T.Matrix4) {
            const rel = new T.Matrix4();
            if (rel.multiplyMatrices) {
              rel.multiplyMatrices(rootInverse, child.matrixWorld);
              geo.applyMatrix4(rel);
            } else {
              geo.applyMatrix4(child.matrixWorld);
            }
          } else {
            geo.applyMatrix4(child.matrixWorld);
          }
        }
        const key = child.material;
        if (!byMaterial.has(key)) byMaterial.set(key, []);
        byMaterial.get(key).push(geo);
        obj.remove(child);
      } else {
        collect(child, parentMatrix);
        if (child.children?.length) kept.push(child);
      }
    }
  };
  collect(root);

  const merged = new T.Group();
  merged.name = "merged-static";
  for (const [material, geometries] of byMaterial) {
    const geometry = mergeGeometries(T, geometries);
    if (!geometry) continue;
    const mesh = new T.Mesh(geometry, material);
    mesh.castShadow = castOnlyMaterials ? castOnlyMaterials.includes(material) : castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.name = "merged";
    mesh.userData.noMerge = true;
    merged.add(mesh);
    for (const g of geometries) g.dispose?.();
  }
  root.add(merged);
  return merged;
}

function mergeGeometries(T, geometries) {
  let total = 0;
  for (const g of geometries) total += g.attributes?.position?.count || 0;
  if (!total) return null;
  const position = new Float32Array(total * 3);
  const normal = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  // Vertex colors (v23): se alguma geometria tem cor por vértice, a
  // fundida preserva (quem não tem entra branco) — permite rig de
  // funcionário multicolorido em 1 mesh com material vertexColors.
  const hasColor = geometries.some(g => g.attributes?.color);
  const color = hasColor ? new Float32Array(total * 3) : null;
  let offset = 0;
  for (const g of geometries) {
    const count = g.attributes.position.count;
    position.set(g.attributes.position.array.subarray(0, count * 3), offset * 3);
    if (g.attributes.normal) {
      normal.set(g.attributes.normal.array.subarray(0, count * 3), offset * 3);
    }
    if (g.attributes.uv) {
      uv.set(g.attributes.uv.array.subarray(0, count * 2), offset * 2);
    }
    if (color) {
      if (g.attributes.color) {
        color.set(g.attributes.color.array.subarray(0, count * 3), offset * 3);
      } else {
        color.fill(1, offset * 3, (offset + count) * 3);
      }
    }
    offset += count;
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  if (color) geometry.setAttribute("color", new T.Float32BufferAttribute(color, 3));
  return geometry;
}

// Contorno sutil seletivo (personagens + corpo das estações): casca
// invertida levemente maior, material único compartilhado. Custo: +1 draw
// call e os triângulos da peça por contorno — por isso só nas peças-chave,
// nunca na cena toda.
let outlineMaterial = null;
export function getOutlineMaterial(T) {
  if (!T.MeshBasicMaterial) return null;
  if (!outlineMaterial) {
    outlineMaterial = new T.MeshBasicMaterial({
      color: 0x1d2b3a, side: T.BackSide
    });
  }
  return outlineMaterial;
}
export function addOutline(T, mesh, scale = 1.045) {
  if (!getOutlineMaterial(T) || !mesh.scale?.set) return null;
  const outline = new T.Mesh(mesh.geometry, outlineMaterial);
  outline.scale.set(scale, scale, scale);
  outline.name = "outline";
  outline.userData.noMerge = true;
  mesh.add(outline);
  return outline;
}

// Material único com vertex colors + pintura de geometria (v23):
// peças multicoloridas fundem em 1 mesh via mergeByMaterial.
let vertexColorMaterial = null;
export function getVertexColorMaterial(T) {
  if (!vertexColorMaterial) {
    vertexColorMaterial = new T.MeshStandardMaterial({
      vertexColors: true, roughness: 0.75, metalness: 0.03,
      flatShading: true
    });
  }
  return vertexColorMaterial;
}
export function paintGeometry(T, geometry, hex) {
  const count = geometry.attributes?.position?.count || 0;
  if (!count || !T.Float32BufferAttribute) return geometry;
  let r, g, b;
  const color = T.Color ? new T.Color(hex) : null;
  if (color && Number.isFinite(color.r)) {
    ({ r, g, b } = color);
  } else {
    r = ((hex >> 16) & 255) / 255;
    g = ((hex >> 8) & 255) / 255;
    b = (hex & 255) / 255;
  }
  const array = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    array[i * 3] = r; array[i * 3 + 1] = g; array[i * 3 + 2] = b;
  }
  geometry.setAttribute("color", new T.Float32BufferAttribute(array, 3));
  return geometry;
}
