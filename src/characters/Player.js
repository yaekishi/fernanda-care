import { createRig } from "./CharacterRig.js";
import { CharacterAnimation } from "./CharacterAnimation.js";
import { normalizeInput, PLAYER_RADIUS, WORLD_BOUND } from "../world/Collision.js";
import { GAME } from "../config/gameConfig.js";

// Jogador com colisão C1: círculo r≈0.45 contra AABBs XZ, deslize por
// eixo e diagonal normalizada. Sem CollisionWorld (fallback), mantém o
// limite do mundo anterior.
export class Player {
  constructor(T, M, collision = null) {
    this.T = T;
    this.M = M;
    this.collision = collision;
    this.radius = PLAYER_RADIUS;
    this.built = false;
    this.root = new T.Group();
    this.rig = createRig(T);
    this.root.add(this.rig);
    this.anim = new CharacterAnimation(this.rig);
  }

  build(spawn = null) {
    const point = spawn || (this.collision ? this.collision.findSpawn() : { x: 0, z: 3 });
    this.root.position.set(point.x, 0, point.z);
    this.M.add(this.root);
    this.built = true;
  }

  // Estação construída onde o jogador estava: empurra para fora.
  resolveOverlap() {
    if (!this.built || !this.collision) return;
    const pos = { x: this.root.position.x, z: this.root.position.z };
    this.collision.resolve(pos, this.radius);
    this.root.position.x = pos.x;
    this.root.position.z = pos.z;
  }

  update(dt, v) {
    const input = normalizeInput(v);
    const moving = input.len > 0.01;
    if (moving) {
      const dx = input.x * GAME.playerSpeed * dt;
      const dz = input.y * GAME.playerSpeed * dt;
      if (this.collision) {
        const pos = { x: this.root.position.x, z: this.root.position.z };
        this.collision.move(pos, dx, dz, this.radius);
        this.root.position.x = pos.x;
        this.root.position.z = pos.z;
      } else {
        this.root.position.x = Math.max(-WORLD_BOUND, Math.min(WORLD_BOUND, this.root.position.x + dx));
        this.root.position.z = Math.max(-WORLD_BOUND, Math.min(WORLD_BOUND, this.root.position.z + dz));
      }
      this.root.rotation.y = Math.atan2(input.x, input.y);
    }
    this.anim.update(dt, moving);
  }
}
