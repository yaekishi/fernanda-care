// Som v21 (VS07): WebAudio sintetizado, escopo limitado pelo consenso —
// clique de UI suave, feedback curto de construir/comprar e confirmação
// de entrega. SEM hum contínuo, passos ou música. Sons desenhados com
// envelope + filtro passa-baixas (nada de beep genérico alto).
// AudioContext só nasce após gesto do usuário (unlock()). Mudo global
// persistido em chave própria do localStorage (não mexe no save do jogo)
// e respeitado por todos os sons.
export const MUTE_KEY = "fernanda-care-muted-v1";

export class SoundManager {
  constructor({ storage = null, audioContextFactory = null } = {}) {
    this.storage = storage ??
      (typeof localStorage !== "undefined" ? localStorage : null);
    this._factory = audioContextFactory;
    this.ctx = null;
    this.master = null;
    this.muted = this._loadMuted();
  }

  _loadMuted() {
    try {
      return this.storage?.getItem(MUTE_KEY) === "1";
    } catch {
      return false;
    }
  }

  isMuted() { return this.muted; }

  setMuted(muted) {
    this.muted = !!muted;
    try {
      this.storage?.setItem(MUTE_KEY, this.muted ? "1" : "0");
    } catch { /* mudo vale na sessão mesmo sem persistir */ }
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  toggleMuted() { return this.setMuted(!this.muted); }

  // Chamado no primeiro gesto (pointerdown/clique): cria/retoma o
  // contexto. Sem gesto, nenhum som tenta tocar.
  unlock() {
    if (!this.ctx) {
      const Factory = this._factory ||
        (typeof window !== "undefined"
          ? (window.AudioContext || window.webkitAudioContext)
          : null);
      if (!Factory) return false;
      try {
        this.ctx = new Factory();
      } catch {
        return false;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 5200;
      this.master.connect(filter);
      filter.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") this.ctx.resume?.();
    return true;
  }

  // Uma nota desenhada: oscilador + envelope exponencial suave.
  _tone({ freq, freqEnd = null, type = "sine", at = 0, duration = 0.14, gain = 0.12 }) {
    if (this.muted || !this.ctx) return false;
    const t0 = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, t0 + duration);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(env);
    env.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
    return true;
  }

  // Clique de UI: toque curto e macio, quase um "pop" filtrado.
  click() {
    return this._tone({ freq: 740, freqEnd: 520, type: "triangle", duration: 0.07, gain: 0.05 });
  }

  // Construir/comprar: duas notas ascendentes curtas (confirmação física).
  build() {
    const a = this._tone({ freq: 392, type: "triangle", duration: 0.12, gain: 0.1 });
    const b = this._tone({ freq: 587, type: "triangle", at: 0.07, duration: 0.16, gain: 0.1 });
    return a && b;
  }

  buy() {
    const a = this._tone({ freq: 659, type: "sine", duration: 0.1, gain: 0.09 });
    const b = this._tone({ freq: 880, type: "sine", at: 0.06, duration: 0.14, gain: 0.09 });
    return a && b;
  }

  // Entrega de pedido: arpejo maior curto, o som "grande" do jogo.
  deliver() {
    const notes = [523, 659, 784, 1047];
    return notes.map((freq, i) => this._tone({
      freq, type: "triangle", at: i * 0.08, duration: 0.24, gain: 0.11
    })).every(Boolean);
  }

  // Erro/bloqueado: descendente discreto, sem buzina.
  denied() {
    return this._tone({ freq: 300, freqEnd: 210, type: "sine", duration: 0.16, gain: 0.06 });
  }
}
