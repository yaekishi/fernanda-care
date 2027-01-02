export class Renderer {
  constructor(T, canvas, Q) {
    this.T = T;
    this.r = new T.WebGLRenderer({ canvas, antialias: Q.antialias, alpha: false, powerPreference: "high-performance" });
    this.r.setPixelRatio(Math.min(devicePixelRatio || 1, Q.pixelRatioMax));
    const rect = canvas.getBoundingClientRect();
    const initialWidth = Math.max(1, rect.width || innerWidth);
    const initialHeight = Math.max(1, rect.height || innerHeight);
    this.r.setSize(initialWidth, initialHeight);
    this.r.outputColorSpace = T.SRGBColorSpace;
    this.r.toneMapping = T.ACESFilmicToneMapping;
    this.r.toneMappingExposure = 1.05;
    this.r.shadowMap.enabled = Q.shadows;
    if (Q.shadows && T.PCFSoftShadowMap !== undefined) this.r.shadowMap.type = T.PCFSoftShadowMap;
    this.info = this.r.info;
    // Diagnóstico de performance (VS06-B): FPS médio em janela de 1s,
    // FPS instantâneo e frame time do último frame.
    this.fps = 0;
    this.fpsInstant = 0;
    this.frameTimeMs = 0;
    this.n = 0;
    this.t = performance.now();
    this.lastFrameAt = 0;
    this.camera = new T.PerspectiveCamera(38, initialWidth / initialHeight, .1, 250);
  }

  render(scene, camera) {
    this.r.render(scene, camera);
    const now = performance.now();
    if (this.lastFrameAt > 0) {
      this.frameTimeMs = now - this.lastFrameAt;
      this.fpsInstant = this.frameTimeMs > 0 ? 1000 / this.frameTimeMs : 0;
    }
    this.lastFrameAt = now;
    this.n++;
    if (now - this.t > 1000) {
      this.fps = this.n * 1000 / (now - this.t);
      this.n = 0;
      this.t = now;
    }
  }

  resize(w, h) {
    this.r.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  getPixelRatio() { return this.r.getPixelRatio(); }

  // Qualidade adaptativa v31: troca o pixelRatio e reaplica o tamanho
  // (sem recriar o contexto WebGL).
  setPixelRatio(value) {
    const next = Math.max(1, Math.min(2, value || 1));
    if (Math.abs(next - this.r.getPixelRatio()) < 0.01) return next;
    this.r.setPixelRatio(next);
    const rect = this.r.domElement?.getBoundingClientRect?.();
    const w = Math.max(1, Math.round(rect?.width || innerWidth));
    const h = Math.max(1, Math.round(rect?.height || innerHeight));
    this.r.setSize(w, h);
    return next;
  }

  webglState() {
    try {
      const gl = this.r.getContext();
      return gl && !gl.isContextLost() ? "ok" : "lost";
    } catch {
      return "unknown";
    }
  }
}
