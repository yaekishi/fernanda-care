// Efeitos de feedback v21 (VS07): partículas leves (1 Points, pool fixo)
// ao construir/comprar/entregar. Sem alocação por frame: buffers
// pré-alocados, partículas mortas ficam invisíveis (posição y=-100).
const MAX_PARTICLES = 240;

export class Effects {
  constructor(T, manager) {
    this.T = T;
    this.time = 0;
    this.particles = Array.from({ length: MAX_PARTICLES }, () => ({
      life: 0, maxLife: 1, x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0
    }));
    this.cursor = 0;
    this.density = 1; // qualidade adaptativa v31
    const geometry = new T.BufferGeometry();
    this.positions = new Float32Array(MAX_PARTICLES * 3);
    this.colors = new Float32Array(MAX_PARTICLES * 3);
    for (let i = 0; i < MAX_PARTICLES; i++) this.positions[i * 3 + 1] = -100;
    geometry.setAttribute("position", new T.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new T.Float32BufferAttribute(this.colors, 3));
    const material = new T.PointsMaterial({
      size: 0.22, vertexColors: true, transparent: true, opacity: 0.95,
      depthWrite: false
    });
    this.points = new T.Points(geometry, material);
    this.points.name = "feedback-particles";
    (this.points.userData ??= {}).noMerge = true;
    if (this.points.frustumCulled !== undefined) this.points.frustumCulled = false;
    manager.add(this.points);
  }

  // Explosão curta de confete industrial nas cores da paleta.
  setDensity(density) {
    this.density = Math.max(0.1, Math.min(1, density || 1));
  }

  burst(pos, { count = 26, colors = [0xffc93c, 0x1fc8a9, 0xff7a59, 0x2fb3e8] } = {}) {
    if (!pos) return 0;
    count = Math.max(4, Math.round(count * this.density));
    let spawned = 0;
    for (let n = 0; n < count; n++) {
      const p = this.particles[this.cursor];
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.2 + Math.random() * 2.2;
      p.x = pos.x; p.y = pos.y ?? 1.5; p.z = pos.z;
      p.vx = Math.cos(angle) * speed;
      p.vz = Math.sin(angle) * speed;
      p.vy = 2.6 + Math.random() * 2.4;
      p.maxLife = 0.7 + Math.random() * 0.5;
      p.life = p.maxLife;
      const c = colors[n % colors.length];
      this.colors[i * 3] = ((c >> 16) & 255) / 255;
      this.colors[i * 3 + 1] = ((c >> 8) & 255) / 255;
      this.colors[i * 3 + 2] = (c & 255) / 255;
      spawned++;
    }
    if (this.points.geometry.attributes.color) {
      this.points.geometry.attributes.color.needsUpdate = true;
    }
    return spawned;
  }

  update(dt) {
    this.time += dt;
    let anyAlive = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (p.life > 0) {
        anyAlive = true;
        p.life -= dt;
        p.vy -= 7.5 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.life <= 0) p.y = -100;
      }
      this.positions[i * 3] = p.x;
      this.positions[i * 3 + 1] = p.y;
      this.positions[i * 3 + 2] = p.z;
    }
    if (this.points.geometry.attributes.position) {
      this.points.geometry.attributes.position.needsUpdate = true;
    }
    return anyAlive;
  }

  aliveCount() {
    return this.particles.filter(p => p.life > 0).length;
  }
}
