import { Game } from "./core/Game.js";
import { SaveManager } from "./save/SaveManager.js";
import { UIManager } from "./ui/UIManager.js";
import { InputManager } from "./input/InputManager.js";

const save = new SaveManager();
const ui = new UIManager(save);
const input = new InputManager();
const game = new Game({canvas:document.querySelector("#game-canvas"),save,ui,input});
game.start();
document.querySelector("#reset-button").onclick=()=>{if(confirm("Resetar o jogo? O progresso salvo será apagado.")){localStorage.removeItem("fernanda-care-save-v1");location.reload()}};
window.gameDiagnostics=()=>game.diagnostics();
if("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(console.warn);