import { Game } from "./core/Game.js";
import { SaveManager } from "./save/SaveManager.js";
import { UIManager } from "./ui/UIManager.js";
import { InputManager } from "./input/InputManager.js";
import { BUILD_ID } from "./config/gameConfig.js";

const save = new SaveManager();
const ui = new UIManager(save);

// Erro de escrita do save: aviso discreto, no máximo 1x por minuto.
// O dirty flag continua ativo e o autosave tenta de novo sozinho.
let lastSaveErrorToast = 0;
save.onError = () => {
  const now = Date.now();
  if (now - lastSaveErrorToast > 60000) {
    lastSaveErrorToast = now;
    ui.toast("Não foi possível salvar agora. Tentando de novo…");
  }
};

const input = new InputManager();
const game = new Game({ canvas: document.querySelector("#game-canvas"), save, ui, input });
game.start();

// Som v21: AudioContext só após gesto do usuário (regra do navegador e
// do consenso). Primeiro toque/clique destrava; mudo persistido manda.
window.addEventListener("pointerdown", () => ui.sound.unlock(), { passive: true });

// Jogo iniciou: cancela o watchdog de carregamento do index.html.
if (window.__fcLoadTimer) clearTimeout(window.__fcLoadTimer);

// Novo jogo (botão de reset e tela inicial): mesmo reset com
// confirmação existente — apaga o progresso salvo e recarrega.
const requestNewGame = () => {
  if (save.demo) {
    ui.toast("Você está na demo. Saia da demo para mexer no seu progresso real.");
    return;
  }
  if (confirm("Resetar o jogo? O progresso salvo será apagado.")) {
    save.reset();
    location.reload();
  }
};
document.querySelector("#reset-button").onclick = requestNewGame;
ui.onNewGameRequest = requestNewGame;

window.gameDiagnostics = () => game.diagnostics();

// Service worker com atualização controlada (VS06-B): nova versão com o
// jogo aberto gera aviso; só ativa quando o jogador tocar "Recarregar".
if ("serviceWorker" in navigator) {
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });

  const offerUpdate = registration => {
    ui.showUpdateNotice(() => {
      save.flush();
      if (registration.waiting) {
        registration.waiting.postMessage({ type: "SKIP_WAITING" });
      } else {
        location.reload();
      }
    });
  };

  navigator.serviceWorker.register("./sw.js")
    .then(registration => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        offerUpdate(registration);
      }
      registration.addEventListener("updatefound", () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (installing.state === "installed" && navigator.serviceWorker.controller) {
            offerUpdate(registration);
          }
        });
      });
      registration.update().catch(() => {});
    })
    .catch(console.warn);

  // Nome do cache ativo para o diagnóstico ?debug=perf.
  if (window.caches) {
    caches.keys()
      .then(keys => {
        game.activeCache = keys.find(k => k.startsWith("fernanda-care-")) || null;
      })
      .catch(() => {});
  }
}

console.info(`Fernanda Care build ${BUILD_ID}`);
