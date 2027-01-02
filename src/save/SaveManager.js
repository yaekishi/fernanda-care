import { SAVE_SCHEMA, SAVE_VERSION, normalizeSave, looksLikeSave } from "./SaveSchema.js";
import { GAME } from "../config/gameConfig.js";

// Persistência com dirty flag + autosave (VS06-B):
// - mutação marca dirty; autosave grava se sujo a cada GAME.autosaveMs (≤5s);
// - build/entrega chamam write() direto (persistência imediata);
// - visibilitychange(hidden)/pagehide forçam flush;
// - antes de sobrescrever, o último snapshot válido vai para a chave de
//   backup; load tenta principal → backup → padrão;
// - falha de escrita mantém o dirty (tenta de novo no próximo ciclo) e
//   avisa via onError, sem travar o jogo e sem avançar lastSavedAt.
// Storage/relógio/timers injetáveis para teste automatizado em node.
export class SaveManager {
  constructor(options = {}) {
    this.storage = options.storage !== undefined
      ? options.storage
      : (typeof localStorage !== "undefined" ? localStorage : null);
    this.now = options.now || (() => Date.now());
    this.onError = options.onError || null;
    this.key = options.key || GAME.saveKey;
    this.backupKey = options.backupKey || GAME.saveBackupKey;
    this.state = normalizeSave(null);
    this.dirty = false;
    this.lastError = null;
    this.recoveredFrom = null;
    this._autosaveTimer = null;
    this._detachLifecycle = null;
    // Modo demo v31: save de vitrine em memória. Enquanto ativo,
    // NENHUMA escrita chega ao storage (autosave/flush/reset viram
    // no-op) e o save real fica guardado intacto para restaurar.
    this.demo = false;
    this._realState = null;
    this._realDirty = false;
  }

  enterDemo(demoState) {
    if (this.demo) return false;
    this._realState = this.state;
    this._realDirty = this.dirty;
    this.state = normalizeSave(demoState);
    this.demo = true;
    this.dirty = false;
    return true;
  }

  exitDemo() {
    if (!this.demo) return false;
    this.state = this._realState;
    this.dirty = this._realDirty;
    this._realState = null;
    this.demo = false;
    return true;
  }

  _readRaw(key) {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(key);
      if (raw == null) return null;
      const parsed = JSON.parse(raw);
      return looksLikeSave(parsed) ? { raw, parsed } : null;
    } catch {
      return null;
    }
  }

  load() {
    if (this.demo) return this.state; // demo nunca relê por cima
    const main = this._readRaw(this.key);
    if (main) {
      this.state = normalizeSave(main.parsed);
      this.recoveredFrom = "main";
      // Migração de schema antigo: grava já no formato novo no próximo ciclo.
      this.dirty = main.parsed.version !== SAVE_VERSION;
      return this.state;
    }
    const backup = this._readRaw(this.backupKey);
    if (backup) {
      this.state = normalizeSave(backup.parsed);
      this.recoveredFrom = "backup";
      this.dirty = true; // restaura a chave principal a partir do backup
      return this.state;
    }
    this.state = normalizeSave(null);
    this.recoveredFrom = "default";
    this.dirty = false;
    return this.state;
  }

  markDirty() {
    if (this.demo) return; // demo não suja nem persiste
    this.dirty = true;
  }

  // Grava um snapshot consistente. Sem dirty e sem force, não escreve.
  // Retorna true se o estado está persistido ao final da chamada.
  write(force = false) {
    // Demo: autosave/flush/pagehide nunca gravam por cima do save real.
    if (this.demo) { this.dirty = false; return true; }
    if (!this.dirty && !force) return true;
    if (!this.storage) {
      this.lastError = new Error("storage indisponível");
      this.onError?.(this.lastError);
      return false;
    }
    const snapshot = normalizeSave(this.state);
    snapshot.lastSavedAt = this.now();
    const payload = JSON.stringify(snapshot);
    try {
      // Backup = último snapshot válido anterior, antes de sobrescrever.
      const previous = this._readRaw(this.key);
      if (previous && previous.raw !== payload) {
        try { this.storage.setItem(this.backupKey, previous.raw); } catch { /* backup é best-effort */ }
      }
      this.storage.setItem(this.key, payload);
    } catch (error) {
      this.lastError = error;
      this.onError?.(error);
      return false; // dirty continua true: próximo ciclo tenta de novo
    }
    Object.assign(this.state, snapshot);
    this.dirty = false;
    this.lastError = null;
    return true;
  }

  flush() {
    return this.write(false);
  }

  reset() {
    if (this.demo) {
      // Reset na demo só limpa a vitrine em memória; storage intacto.
      this.state = normalizeSave(null);
      this.dirty = false;
      return true;
    }
    this.state = normalizeSave(null);
    this.dirty = true;
    if (this.storage) {
      try { this.storage.removeItem(this.backupKey); } catch { /* segue */ }
      try { this.storage.removeItem(this.key); } catch { /* segue */ }
    }
    return this.write(true);
  }

  startAutosave(intervalMs = GAME.autosaveMs, timers = {}) {
    const setIntervalFn = timers.setInterval || globalThis.setInterval;
    const clearIntervalFn = timers.clearInterval || globalThis.clearInterval;
    this.stopAutosave(timers);
    this._autosaveTimer = setIntervalFn(() => { if (this.dirty) this.write(); }, intervalMs);
    // Em node, não segurar o processo vivo por causa do autosave.
    this._autosaveTimer?.unref?.();
    this._clearIntervalFn = clearIntervalFn;
    return () => this.stopAutosave(timers);
  }

  stopAutosave(timers = {}) {
    if (this._autosaveTimer != null) {
      (timers.clearInterval || this._clearIntervalFn || globalThis.clearInterval)(this._autosaveTimer);
      this._autosaveTimer = null;
    }
  }

  // Flush ao esconder/fechar: é o que impede perder produção no iPhone ao
  // trocar de app ou bloquear a tela. Alvos injetáveis para teste.
  attachLifecycle(doc = typeof document !== "undefined" ? document : null,
                  win = typeof window !== "undefined" ? window : null) {
    const onVisibility = () => { if (doc?.visibilityState === "hidden") this.flush(); };
    const onPageHide = () => this.flush();
    doc?.addEventListener?.("visibilitychange", onVisibility);
    win?.addEventListener?.("pagehide", onPageHide);
    this._detachLifecycle = () => {
      doc?.removeEventListener?.("visibilitychange", onVisibility);
      win?.removeEventListener?.("pagehide", onPageHide);
    };
    return this._detachLifecycle;
  }
}

export { SAVE_SCHEMA };
