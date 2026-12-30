export class CameraController {
  constructor(T, camera, target, canvas, limits) {
    this.T = T;
    this.camera = camera;
    this.target = target;
    this.canvas = canvas;
    this.limits = limits;

    this.zoom = limits.defaultZoom;
    this.aspect = camera.aspect || 1;
    this.isPortrait = this.aspect < 1;

    this.followSpeed = 4.5;
    this.lookAheadDistance = 2.5;
    this.lookAheadSmooth = 3.0;

    this.previousTargetPosition = target.position.clone();
    this.targetVelocity = new T.Vector3();
    this.smoothedVelocity = new T.Vector3();
    this.lookAhead = new T.Vector3();

    this.camera.position.set(0, 20, 24);

    this.applyPreset();
    this.camera.lookAt(0, 0, 0);
  }

  applyPreset() {
    if (this.isPortrait) {
      this.camera.fov = 43;
      this.zoomMultiplier = 1.08;
    } else {
      this.camera.fov = 38;
      this.zoomMultiplier = 0.92;
    }

    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    const p = this.target.position;

    // Evita saltos de câmera quando o frame rate cai.
    const delta = Math.min(Math.max(dt, 0), 0.05);

    // Estima a velocidade real do personagem.
    this.targetVelocity.subVectors(
      p,
      this.previousTargetPosition
    );

    if (delta > 0) {
      this.targetVelocity.divideScalar(delta);
    }

    this.previousTargetPosition.copy(p);

    // Suaviza a velocidade para evitar tremores.
    const velocityAlpha = 1 - Math.exp(-delta * this.lookAheadSmooth);

    this.smoothedVelocity.lerp(
      this.targetVelocity,
      velocityAlpha
    );

    // Antecipação moderada da câmera na direção do movimento.
    this.lookAhead.copy(this.smoothedVelocity);

    if (this.lookAhead.length() > 0.01) {
      this.lookAhead.normalize();
      this.lookAhead.multiplyScalar(this.lookAheadDistance);
    } else {
      this.lookAhead.set(0, 0, 0);
    }

    const effectiveZoom = this.zoom * this.zoomMultiplier;

    const desired = new this.T.Vector3(
      p.x + this.lookAhead.x,
      p.y + effectiveZoom * 0.72,
      p.z + effectiveZoom * 0.82 + this.lookAhead.z
    );

    // Suavização independente do FPS.
    const alpha = 1 - Math.exp(-delta * this.followSpeed);

    this.camera.position.lerp(desired, alpha);

    this.camera.lookAt(
      p.x + this.lookAhead.x,
      p.y + 1,
      p.z + this.lookAhead.z
    );
  }

  resize(aspect) {
    if (!Number.isFinite(aspect) || aspect <= 0) {
      return;
    }

    this.aspect = aspect;
    this.isPortrait = aspect < 1;

    this.camera.aspect = aspect;
    this.applyPreset();
  }

  changeZoom(d) {
    this.zoom = Math.max(
      this.limits.minZoom,
      Math.min(this.limits.maxZoom, this.zoom + d)
    );
  }
}
