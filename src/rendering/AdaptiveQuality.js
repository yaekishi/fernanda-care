// Qualidade adaptativa v31 (pacote D): pixelRatio até 2 na alta,
// 1.5 na média, 1.25/1.0 na contingência; reduz efeitos/sombras antes
// de tocar nos personagens (geometria nunca é destruída). Ajuste por
// FPS medido em janelas estáveis com histerese: queda isolada não
// reduz (janela média + janelas consecutivas), subida exige folga
// sustentada e respeita cooldown — sem oscilar. Meta 60 FPS, piso 30.
//
// Lógica pura/testável: feed(frameMs, nowMs) -> nível atual (e
// `changed` quando troca). Quem aplica (Renderer/Lighting/Effects) é
// o Game.
import { QUALITY_LEVELS } from "../config/qualityConfig.js";

export const ADAPTIVE = {
  windowMs: 2000,          // janela de medição estável
  downgradeFps: 45,        // abaixo disso a janela é "ruim"
  severeFps: 30,           // piso: janela abaixo disso reduz já
  upgradeFps: 57,          // acima disso a janela é "boa" (meta 60)
  badWindowsToDowngrade: 2,
  goodWindowsToUpgrade: 4,
  cooldownMs: 8000,        // tempo mínimo entre trocas
  warmupMs: 3000           // ignora o arranque (carga/compilação)
};

export class AdaptiveQuality {
  constructor({ startLevel = 0, devicePixelRatio = 2 } = {}) {
    this.levels = QUALITY_LEVELS;
    this.levelIndex = Math.max(0, Math.min(this.levels.length - 1, startLevel));
    this.devicePixelRatio = Math.max(1, devicePixelRatio || 1);
    this._windowStart = null;
    this._windowFrames = 0;
    this._windowTimeMs = 0;
    this._badWindows = 0;
    this._goodWindows = 0;
    this._lastChangeAt = -Infinity;
    this._startedAt = null;
    this.lastWindowFps = 0;
    this.changed = false;
  }

  get level() { return this.levels[this.levelIndex]; }
  get pixelRatio() {
    return Math.min(this.devicePixelRatio, this.level.pixelRatio);
  }

  // Alimenta um frame; retorna o nível atual. Troca no máximo 1 degrau
  // por janela/cooldown.
  feed(frameMs, nowMs) {
    this.changed = false;
    if (!(frameMs > 0) || !Number.isFinite(nowMs)) return this.level;
    if (this._startedAt === null) {
      this._startedAt = nowMs;
      this._windowStart = nowMs;
    }
    // Frame absurdo (aba em segundo plano) não conta como queda.
    if (frameMs > 250) {
      this._windowStart = nowMs;
      this._windowFrames = 0;
      this._windowTimeMs = 0;
      return this.level;
    }
    this._windowFrames++;
    this._windowTimeMs += frameMs;
    if (nowMs - this._windowStart < ADAPTIVE.windowMs) return this.level;

    const fps = this._windowFrames * 1000 / Math.max(1, this._windowTimeMs);
    this.lastWindowFps = fps;
    this._windowStart = nowMs;
    this._windowFrames = 0;
    this._windowTimeMs = 0;

    if (nowMs - this._startedAt < ADAPTIVE.warmupMs) return this.level;
    const cooled = nowMs - this._lastChangeAt >= ADAPTIVE.cooldownMs;

    if (fps < ADAPTIVE.downgradeFps) {
      this._badWindows++;
      this._goodWindows = 0;
    } else if (fps > ADAPTIVE.upgradeFps) {
      this._goodWindows++;
      this._badWindows = 0;
    } else {
      // Zona morta da histerese (45..57): mantém o nível.
      this._badWindows = 0;
      this._goodWindows = 0;
    }

    const severe = fps < ADAPTIVE.severeFps;
    if (this.levelIndex < this.levels.length - 1 &&
        (severe || this._badWindows >= ADAPTIVE.badWindowsToDowngrade) &&
        (severe || cooled)) {
      this.levelIndex++;
      this._badWindows = 0;
      this._goodWindows = 0;
      this._lastChangeAt = nowMs;
      this.changed = true;
    } else if (this.levelIndex > 0 &&
               this._goodWindows >= ADAPTIVE.goodWindowsToUpgrade &&
               cooled) {
      this.levelIndex--;
      this._badWindows = 0;
      this._goodWindows = 0;
      this._lastChangeAt = nowMs;
      this.changed = true;
    }
    return this.level;
  }
}
