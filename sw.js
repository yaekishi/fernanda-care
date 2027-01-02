// Cache derivado do BUILD_ID (src/config/gameConfig.js). SW não importa
// módulos com segurança no Safari, então a string é repetida aqui e os
// testes automatizados conferem que ela bate com o BUILD_ID.
// Atualização controlada: o novo SW espera (sem skipWaiting no install);
// a página avisa o jogador e só ativa após ele tocar "Recarregar"
// (postMessage SKIP_WAITING), sem trocar recursos no meio da sessão.
const BUILD_ID = "VS06-v28-20270102";
const CACHE = "fernanda-care-" + BUILD_ID;
const SHELL = ["./", "./index.html", "./styles/base.css", "./styles/game.css", "./styles/mobile.css"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)));
});

self.addEventListener("message", e => {
  if (e.data && e.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-first: online sempre busca a versão atual e atualiza o cache;
// offline cai para o cache deste build (identificável pelo nome).
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(r => {
        if (r.ok) {
          const copy = r.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
        }
        return r;
      })
      .catch(() => caches.match(e.request).then(hit => hit || caches.match("./index.html")))
  );
});
