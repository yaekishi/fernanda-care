// BUILD_ID é a identidade única do release: chip do HUD, diagnóstico
// (?debug=perf), nome do cache do service worker e ?v= dos assets derivam
// dele. index.html e sw.js repetem a string literalmente (HTML/SW não
// importam módulos com segurança no Safari) — os testes automatizados
// conferem que as cópias batem. Ao publicar, subir a versão aqui e nas
// cópias literais.
export const BUILD_ID = "VS06-v27-20270102";
export const BUILD_LABEL = (() => {
  const m = BUILD_ID.match(/^(VS\d+)-v(\d+)-/);
  return m ? `${m[1]} · v${m[2]}` : BUILD_ID;
})();

export const DEBUG_PERF =
  typeof location !== "undefined" &&
  new URLSearchParams(location.search).get("debug") === "perf";

export const GAME = {
  buildId: BUILD_ID,
  startingMoney: 12500,
  worldSize: 64,
  playerSpeed: 6,
  productionPerMinute: 90,
  saveKey: "fernanda-care-save-v1",
  saveBackupKey: "fernanda-care-save-v1-backup",
  autosaveMs: 2000,
  camera: { minZoom: 16, maxZoom: 38, defaultZoom: 27 },
  colors: {
    navy: 0x18324e, blue: 0x31b9d9, teal: 0x28c8b0, coral: 0xf07c65,
    yellow: 0xf3c64f, grass: 0x79b86b, floor: 0xc6c4a4
  }
};
