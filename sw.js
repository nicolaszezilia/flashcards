// REGRA DE PUBLICAÇÃO (vale para toda mudança no app, mesmo de um arquivo só):
// 1. Aumente o número da versão em CACHE, aqui embaixo (v26 -> v27).
// 2. Publique este sw.js junto com os arquivos alterados, na mesma vez.
// 3. Publique por upload de arquivo. Nunca copie e cole o texto deste arquivo.
// Arquivo novo no app: inclua também em uma das duas listas abaixo.
const CACHE = "flashcards-v27";
const CACHE_SDK = "flashcards-sdk"; // arquivos do Firebase: não é apagado nas atualizações
const ESPERA = 4000; // internet que não responde nesse tempo conta como sem internet

// Sem um destes o app não abre ou não estuda: a versão nova só entra com todos guardados
const ESSENCIAIS = [
  "index.html", "style.css", "app.js", "db.js", "srs.js", "limites.js",
  "cores.js", "stats.js", "visual.js", "painel.js",
];
// Se um destes falhar, a versão nova entra assim mesmo e ele é guardado no próximo uso
const OUTROS = [
  "auth.js", "nuvem.js", "import.js", "export.js", "apkg.js", "sw.js",
  "manifest.json", "icon-180.png", "icon-192.png", "icon-512.png",
];
const ENDERECOS = new Set([...ESSENCIAIS, ...OUTROS].map((a) => new URL(a, location).href));

const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Instalação: guarda uma cópia nova dos arquivos do app
self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const guardar = (a) => cache.add(new Request(a, { cache: "reload" }));
    const outros = Promise.allSettled(OUTROS.map(guardar));
    await Promise.all(ESSENCIAIS.map(guardar));
    await Promise.race([outros, esperar(15000)]);
    await self.skipWaiting();
  })());
});

// Ativação: apaga só as versões antigas deste app (o endereço é dividido com outros apps)
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const velhos = (await caches.keys()).filter((k) => k.startsWith("flashcards-v") && k !== CACHE);
    await Promise.all(velhos.map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Páginas abertas pela cópia guardada: o resto delas também vem da cópia, para não misturar versões
const pelaCopia = new Set();

// Rede primeiro; sem internet, demora ou erro do site, usa a cópia guardada
async function buscarDoApp(e) {
  const req = e.request;
  const navegacao = req.mode === "navigate";
  const url = new URL(req.url);
  const endereco = url.origin + url.pathname.replace(/\/$/, "/index.html");
  const cache = await caches.open(CACHE);
  const copia = async () =>
    (await cache.match(endereco)) || (navegacao ? cache.match("index.html") : undefined);

  if (pelaCopia.has(e.clientId)) {
    const guardada = await copia();
    if (guardada) return guardada;
  }

  const rede = fetch(req, { cache: "no-cache" }); // pergunta ao site mesmo se o navegador tiver uma cópia
  const resposta = await Promise.race([rede, esperar(ESPERA)]).catch(() => {});
  if (resposta && resposta.ok) {
    if (ENDERECOS.has(endereco) && !(await cache.match(endereco)))
      e.waitUntil(cache.put(endereco, resposta.clone())); // faltou na instalação
    return resposta;
  }

  const guardada = await copia();
  if (!guardada) return rede;
  if (navegacao) pelaCopia.add(e.resultingClientId);
  return guardada;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Arquivos do Firebase (a versão é fixa): guarda na primeira vez e depois usa do aparelho
  if (
    (url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/")) ||
    (url.hostname === "cdnjs.cloudflare.com" && url.pathname.startsWith("/ajax/libs/"))
  ) {
    e.respondWith(
      caches.open(CACHE_SDK).then(async (cache) => {
        const guardado = await cache.match(req);
        if (guardado) return guardado;
        const resposta = await fetch(req);
        if (resposta.ok) cache.put(req, resposta.clone());
        return resposta;
      })
    );
    return;
  }

  if (url.origin === location.origin) e.respondWith(buscarDoApp(e));
  // Todo o resto (o servidor do Firebase, por exemplo) passa direto
});
