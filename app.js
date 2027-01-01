const titulos = {
  decks: "Meus decks",
  estudo: "Estudar",
  ajustes: "Ajustes",
};

let deckEmEdicao = null;  // null = criando um deck novo
let paiNovo = null;       // pai do subdeck que está sendo criado (null = raiz)
let deckAberto = null;    // deck cujos cartões estão na tela
let cardEmEdicao = null;  // null = criando um cartão novo
let campoAtivo = null;    // campo de texto onde o botão Negrito atua

// ---------- Texto formatado ----------
function escaparHtml(t) {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// [img:1] vira <img> usando a lista card.imagens; sem lista, o marcador some
function trocarImagens(html, imagens) {
  return html.replace(/\[img:(\d+)\]/g, (_, n) => {
    const src = imagens && imagens[Number(n) - 1];
    return src ? '<img class="img-card" src="' + src + '" alt="">' : "";
  });
}

// **negrito** vira <strong>, e quebra de linha vira <br>
function formatarTexto(t, imagens) {
  const html = escaparHtml(t)
    .replace(/\*\*(.+?)\*\*/gs, "<strong>$1</strong>")
    .replace(/\n/g, "<br>");
  return trocarImagens(html, imagens);
}
// ---------- Cloze (lacunas) ----------
// Formato: {{c1::resposta}} ou {{c1::resposta::dica}}
const REGEX_CLOZE = /\{\{c\d+::(.+?)(?:::(.+?))?\}\}/gs;

const ehCloze = (card) => card.tipo === "cloze";

function temCloze(t) {
  return /\{\{c\d+::.+?\}\}/s.test(t);
}

// revelar = false: mostra [...] ; revelar = true: mostra a resposta em destaque
function formatarCloze(t, revelar, imagens) {
  const html = escaparHtml(t).replace(REGEX_CLOZE, (_, resp, dica) =>
    revelar
      ? '<span class="lacuna-resp">' + resp + "</span>"
      : '<span class="lacuna">[' + (dica || "...") + "]</span>"
  );
  return trocarImagens(
    html.replace(/\*\*(.+?)\*\*/gs, "<strong>$1</strong>").replace(/\n/g, "<br>"),
    imagens
  );
}
// Cloze na tela de estudo: cada lacuna tem um número (data-i).
// "abertas" = quais já foram reveladas; todas = true revela tudo
function formatarClozeEstudo(t, abertas, todas, imagens) {
  let i = 0;
  const html = escaparHtml(t).replace(REGEX_CLOZE, (_, resp, dica) => {
    const n = i++;
    return todas || abertas.has(n)
      ? '<span class="lacuna-resp" data-i="' + n + '">' + resp + "</span>"
      : '<span class="lacuna" data-i="' + n + '">[' + (dica || "...") + "]</span>";
  });
  return trocarImagens(
    html.replace(/\*\*(.+?)\*\*/gs, "<strong>$1</strong>").replace(/\n/g, "<br>"),
    imagens
  );
}
// Três pílulas: Novos / Aprender / Revisar (zerado fica apagado)
function htmlContadores(c) {
  const chip = (cls, n, rotulo) =>
    '<span class="chip ' + cls + (n === 0 ? " zero" : "") + '"><b>' + n + "</b> " + rotulo + "</span>";
  return (
    '<span class="chips">' +
    chip("c-novo", c.novos, "novos") +
    chip("c-aprender", c.aprender, "aprender") +
    chip("c-revisar", c.revisar, "revisar") +
    "</span>"
  );
}

// ---------- Avisos e confirmação (no lugar das janelas do navegador) ----------
const caixaAvisos = document.createElement("div");
caixaAvisos.id = "avisos";
caixaAvisos.setAttribute("role", "status");
document.body.appendChild(caixaAvisos);

// Aviso que some sozinho (ou com um toque). Não trava a tela.
function avisar(texto, erro = false) {
  [...caixaAvisos.children].find((x) => x.textContent === texto)?.remove(); // toque repetido não empilha
  const a = document.createElement("button");
  a.type = "button";
  a.className = "aviso" + (erro ? " erro" : "");
  a.innerHTML = '<svg class="ico" aria-hidden="true"><use href="#i-' + (erro ? "alerta" : "concluido") + '"/></svg><span></span>';
  a.lastChild.textContent = texto;
  a.addEventListener("click", () => a.remove());
  caixaAvisos.appendChild(a);
  setTimeout(() => a.remove(), Math.max(4000, texto.length * 70));
}

// Pergunta antes de uma ação. Devolve true só se tocar no botão da ação;
// Cancelar, Esc e toque fora devolvem false.
function confirmar(titulo, texto, acao, perigo = true) {
  return new Promise((resolve) => {
    const d = document.createElement("dialog");
    d.className = "modal";
    d.setAttribute("aria-labelledby", "confirma-titulo");
    d.innerHTML =
      '<form method="dialog" class="modal-caixa"><h2 id="confirma-titulo"></h2><p class="confirma-texto"></p>' +
      '<div class="confirma-botoes"><button class="btn" value="">Cancelar</button>' +
      '<button class="btn ' + (perigo ? "perigo-cheio" : "principal") + '" value="sim"></button></div></form>';
    d.querySelector("h2").textContent = titulo;
    d.querySelector("p").textContent = texto;
    d.querySelector('[value="sim"]').textContent = acao;
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
    d.addEventListener("close", () => { d.remove(); resolve(d.returnValue === "sim"); });
    document.body.appendChild(d);
    d.showModal();
  });
}

// ---------- Navegação entre telas ----------
function mostrarTela(nome) {
  document.querySelectorAll(".tela").forEach((t) => t.classList.remove("ativa"));
  document.getElementById("tela-" + nome).classList.add("ativa");

  const aba = nome === "deck" ? "decks" : nome;
  document.querySelectorAll("nav button").forEach((b) => {
    b.classList.toggle("ativo", b.dataset.tela === aba);
  });

  document.getElementById("titulo").textContent =
    nome === "deck" ? deckAberto.nome : titulos[nome];
}

document.querySelectorAll("nav button").forEach((b) => {
  b.addEventListener("click", () => {
    mostrarTela(b.dataset.tela);
    if (b.dataset.tela === "decks") renderizarDecks();
    if (b.dataset.tela === "estudo") renderizarEstudo();
  });
});

// ---------- Tema escuro / claro ----------
function aplicarTema(tema) {
  document.documentElement.dataset.tema = tema;
  localStorage.setItem("tema", tema);

  document.querySelectorAll(".botao-tema").forEach((b) => {
    b.classList.toggle("ativo", b.dataset.tema === tema);
  });

  document
    .querySelector('meta[name="theme-color"]')
    .setAttribute("content", tema === "claro" ? "#F5F6F7" : "#111214");
}

document.querySelectorAll(".botao-tema").forEach((b) => {
  b.addEventListener("click", () => aplicarTema(b.dataset.tema));
});

// ---------- Ícone da engrenagem (acrescenta ao conjunto de ícones da página) ----------
(function () {
  const svg = document.querySelector("body > svg");
  if (!svg) return;
  svg.insertAdjacentHTML(
    "beforeend",
    '<symbol id="i-engrenagem" viewBox="0 0 24 24">' +
      '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/>' +
      '<circle cx="12" cy="12" r="3"/></symbol>'
  );
})();

// ---------- Árvore de decks: ajudantes ----------
// Decks recolhidos ficam guardados neste aparelho (por padrão tudo vem expandido)
function lerRecolhidos() {
  try {
    return new Set(JSON.parse(localStorage.getItem("decksRecolhidos") || "[]"));
  } catch (e) {
    return new Set();
  }
}
function guardarRecolhidos(conjunto) {
  localStorage.setItem("decksRecolhidos", JSON.stringify([...conjunto]));
}

// Lista "achatada" do que aparece na tela, na ordem certa
function linhasVisiveis(decks, recolhidos) {
  const linhas = [];
  const visitar = (paiId, nivel) => {
    filhosDe(decks, paiId).forEach((d) => {
      const filhos = filhosDe(decks, d.id);
      linhas.push({ deck: d, nivel, temFilhos: filhos.length > 0, qtdFilhos: filhos.length });
      if (filhos.length && !recolhidos.has(String(d.id))) visitar(d.id, nivel + 1);
    });
  };
  visitar(null, 0);
  return linhas;
}

// Carrega os cartões de vários decks de uma vez: Map(deckId -> cartões)
async function mapaDeCards(ids) {
  const mapa = new Map();
  for (const id of ids) mapa.set(id, await listarCards(id));
  return mapa;
}

// Soma Novos / Aprender / Revisar de todos os decks da lista de ids
function somarContadores(ids, cardsMapa, feitosMapa, filtro = null) {
  const t = { novos: 0, aprender: 0, revisar: 0 };
  const agora = Date.now();
  for (const id of ids) {
    const c = contarPendentes(cardsMapa.get(id) || [], feitosDoDeck(feitosMapa, id), agora, filtro);
    t.novos += c.novos;
    t.aprender += c.aprender;
    t.revisar += c.revisar;
  }
  return t;
}

// Recuo da linha (máximo de 5 níveis, para não estourar a tela)
// Subdecks ganham classes para ter cor própria: sub-1, sub-2, sub-3 (repete depois)
function aplicarRecuo(item, nivel) {
  item.style.setProperty("--nivel", Math.min(nivel, 5));
  if (nivel > 0) {
    item.classList.add("sub", "sub-" + (((nivel - 1) % 3) + 1));
  }
}

// Botão "−" / "+" ao lado do deck. Sem filhos: fica invisível, só para alinhar.
function criarToggle(deck, temFilhos, recolhidos, aoMudar) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "deck-toggle" + (temFilhos ? "" : " sem");
  if (!temFilhos) {
    b.disabled = true;
    b.tabIndex = -1;
    b.setAttribute("aria-hidden", "true");
    return b;
  }
  const fechado = recolhidos.has(String(deck.id));
  b.textContent = fechado ? "+" : "−";
  b.setAttribute("aria-label", (fechado ? "Expandir " : "Recolher ") + deck.nome);
  b.setAttribute("aria-expanded", String(!fechado));
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    const r = lerRecolhidos();
    const chave = String(deck.id);
    if (r.has(chave)) r.delete(chave);
    else r.add(chave);
    guardarRecolhidos(r);
    aoMudar();
  });
  return b;
}

// Preenche um <select> com os decks (nome completo com ::), em ordem alfabética
function opcoesDestino(selectEl, decks, permitidos, comRaiz, textoRaiz) {
  selectEl.innerHTML = "";
  const add = (valor, texto) => {
    const o = document.createElement("option");
    o.value = valor;
    o.textContent = texto;
    selectEl.appendChild(o);
  };
  if (comRaiz) add("", textoRaiz);
  permitidos
    .map((d) => ({ id: d.id, caminho: caminhoDoDeck(decks, d.id) }))
    .sort((a, b) => a.caminho.localeCompare(b.caminho, "pt-BR"))
    .forEach((x) => add(String(x.id), x.caminho));
}

// ---------- Cor de cada deck ----------
// Cada deck principal ganha uma cor fixa (sempre a mesma, em qualquer aparelho,
// porque vem do número do deck). Os subdecks usam a cor do deck principal.
const CORES_DECK = ["#1F5C4D", "#6D28D9", "#B45309", "#BE185D", "#0F766E", "#7F1D3A", "#15803D", "#5F7A0A", "#1D4ED8", "#C2410C"];
function raizDoDeck(decks, deck) {
  const porId = new Map(decks.map((d) => [d.id, d]));
  let atual = deck;
  const vistos = new Set();
  while (atual && atual.parentId != null && porId.has(atual.parentId) && !vistos.has(atual.id)) {
    vistos.add(atual.id);
    atual = porId.get(atual.parentId);
  }
  return atual || deck;
}
function corDoDeck(decks, deck) {
  const id = raizDoDeck(decks, deck).id;
  // "embaralha" os dígitos do número para decks criados juntos não ficarem da mesma cor
  let h = 2166136261;
  for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return CORES_DECK[(h >>> 0) % CORES_DECK.length];
}

// ---------- Lista de decks (árvore) ----------
async function renderizarDecks() {
  const decks = await listarDecks();
  const feitosMapa = await feitosHojePorDeck();
  const cardsMapa = await mapaDeCards(decks.map((d) => d.id));
  const recolhidos = lerRecolhidos();

  const lista = document.getElementById("lista-decks");
  lista.innerHTML = "";
  document.getElementById("vazio-decks").classList.toggle("oculto", decks.length > 0);

  for (const { deck, nivel, temFilhos, qtdFilhos } of linhasVisiveis(decks, recolhidos)) {
    const ids = idsDaSubarvore(decks, deck.id);
    const qtd = ids.reduce((s, id) => s + (cardsMapa.get(id) || []).length, 0);
    const pend = somarContadores(ids, cardsMapa, feitosMapa);

    const item = document.createElement("div");
    item.className = "deck-item deck-bloco";
    aplicarRecuo(item, nivel);
    item.style.setProperty("--cor-deck", corDoDeck(decks, deck));

    const toggle = criarToggle(deck, temFilhos, recolhidos, renderizarDecks);

    // Número grande: quantos cartões este deck tem para hoje
    const hoje = pend.novos + pend.aprender + pend.revisar;
    const num = document.createElement("span");
    num.className = "deck-hoje" + (hoje === 0 ? " zero" : "");
    num.textContent = hoje;
    num.addEventListener("click", () => abrirDeck(deck));

    const info = document.createElement("div");
    info.className = "deck-info";
    const nome = document.createElement("span");
    nome.className = "deck-nome";
    nome.textContent = deck.nome;
    const contador = document.createElement("span");
    contador.className = "deck-qtd";
    contador.textContent =
      qtd + (qtd === 1 ? " cartão" : " cartões") +
      (temFilhos ? " · " + qtdFilhos + (qtdFilhos === 1 ? " subdeck" : " subdecks") : "");
    const pendentes = document.createElement("span");
    pendentes.className = "deck-qtd";
    pendentes.innerHTML = htmlContadores(pend);
    info.append(nome, contador, pendentes);
    info.addEventListener("click", () => abrirDeck(deck));

    const btnMenu = document.createElement("button");
    btnMenu.className = "deck-editar";
    btnMenu.innerHTML = '<svg class="ico"><use href="#i-engrenagem"/></svg>';
    btnMenu.setAttribute("aria-label", "Opções do deck " + deck.nome);
    btnMenu.addEventListener("click", () => abrirMenuDeck(deck));

    item.append(num, toggle, btnMenu, info);
    lista.appendChild(item);
  }
}

// ---------- Menu da engrenagem ----------
let deckDoMenu = null;

const menuDeck = document.createElement("div");
menuDeck.id = "menu-deck";
menuDeck.className = "modal oculto";
menuDeck.innerHTML =
  '<div class="modal-caixa">' +
  '<h2 id="menu-deck-titulo"></h2>' +
  '<button class="btn" data-acao="sub">Adicionar subdeck</button>' +
  '<button class="btn" data-acao="renomear">Renomear</button>' +
  '<button class="btn" data-acao="mover">Mover</button>' +
  '<button class="btn perigo" data-acao="excluir">Excluir</button>' +
  '<button class="btn" data-acao="fechar">Cancelar</button>' +
  "</div>";
document.body.appendChild(menuDeck);

function abrirMenuDeck(deck) {
  deckDoMenu = deck;
  document.getElementById("menu-deck-titulo").textContent = deck.nome;
  menuDeck.classList.remove("oculto");
}
function fecharMenuDeck() {
  menuDeck.classList.add("oculto");
  deckDoMenu = null;
}
menuDeck.addEventListener("click", (e) => {
  if (e.target === menuDeck) return fecharMenuDeck();
  const botao = e.target.closest("button[data-acao]");
  if (!botao) return;
  const deck = deckDoMenu;
  fecharMenuDeck();
  if (!deck) return;
  const acao = botao.dataset.acao;
  if (acao === "sub") abrirModal(null, deck);
  else if (acao === "renomear") abrirModal(deck);
  else if (acao === "mover") abrirModalMover(deck);
  else if (acao === "excluir") abrirModalExcluir(deck);
});

// ---------- Janela de criar / renomear deck ----------
function abrirModal(deck = null, pai = null) {
  deckEmEdicao = deck;
  paiNovo = pai ? pai.id : null;
  document.getElementById("modal-titulo").textContent = deck
    ? "Renomear deck"
    : pai
    ? 'Novo subdeck em "' + pai.nome + '"'
    : "Novo deck";
  document.getElementById("input-nome").value = deck ? deck.nome : "";
  document.getElementById("btn-apagar").classList.add("oculto"); // excluir agora fica no menu ⚙️
  document.getElementById("modal").classList.remove("oculto");
  document.getElementById("input-nome").focus();
}

function fecharModal() {
  document.getElementById("modal").classList.add("oculto");
  deckEmEdicao = null;
  paiNovo = null;
}

async function salvarModal() {
  const input = document.getElementById("input-nome");
  const nome = input.value.trim();
  if (!nome) {
    input.focus();
    return;
  }
  if (nome.includes("::")) {
    avisar('O nome não pode conter "::" (esse símbolo separa os níveis na importação).', true);
    input.focus();
    return;
  }

  const decks = await listarDecks();
  const atual = deckEmEdicao ? decks.find((d) => d.id === deckEmEdicao.id) || deckEmEdicao : null;
  const pai = atual ? atual.parentId ?? null : paiNovo;

  if (nomeDuplicado(decks, pai, nome, atual ? atual.id : null)) {
    avisar('Já existe um deck chamado "' + nome + '" aqui. Escolha outro nome.', true);
    input.focus();
    return;
  }

  if (atual) {
    await salvarDeck({ ...atual, nome });
  } else {
    await salvarDeck({ nome, parentId: pai, criadoEm: Date.now() });
    if (pai !== null) {
      // garante que o pai apareça expandido para você ver o subdeck novo
      const r = lerRecolhidos();
      r.delete(String(pai));
      guardarRecolhidos(r);
    }
  }

  fecharModal();
  renderizarDecks();
}

document.getElementById("btn-novo-deck").addEventListener("click", () => abrirModal());
document.getElementById("btn-salvar").addEventListener("click", salvarModal);
document.getElementById("btn-cancelar").addEventListener("click", fecharModal);
document.getElementById("input-nome").addEventListener("keydown", (e) => {
  if (e.key === "Enter") salvarModal();
});

// ---------- Janela de mover deck ----------
let deckParaMover = null;

const modalMover = document.createElement("div");
modalMover.id = "modal-mover";
modalMover.className = "modal oculto";
modalMover.innerHTML =
  '<div class="modal-caixa">' +
  '<h2 id="mover-titulo"></h2>' +
  '<label for="mover-destino">Novo deck pai</label>' +
  '<select id="mover-destino" class="sel-deck"></select>' +
  '<button id="mover-ok" class="btn principal">Mover</button>' +
  '<button id="mover-cancelar" class="btn">Cancelar</button>' +
  "</div>";
document.body.appendChild(modalMover);

async function abrirModalMover(deck) {
  const decks = await listarDecks();
  const proibidos = idsDaSubarvore(decks, deck.id); // nem ele mesmo, nem seus descendentes
  deckParaMover = deck;
  document.getElementById("mover-titulo").textContent = 'Mover "' + deck.nome + '"';
  const sel = document.getElementById("mover-destino");
  opcoesDestino(sel, decks, decks.filter((d) => !proibidos.includes(d.id)), true, "— Raiz (sem deck pai) —");
  const atual = decks.find((d) => d.id === deck.id);
  sel.value = atual && atual.parentId !== null ? String(atual.parentId) : "";
  modalMover.classList.remove("oculto");
}
function fecharModalMover() {
  modalMover.classList.add("oculto");
  deckParaMover = null;
}
document.getElementById("mover-cancelar").addEventListener("click", fecharModalMover);
modalMover.addEventListener("click", (e) => {
  if (e.target === modalMover) fecharModalMover();
});
document.getElementById("mover-ok").addEventListener("click", async () => {
  if (!deckParaMover) return;
  const v = document.getElementById("mover-destino").value;
  const destino = v === "" ? null : Number(v);
  try {
    await moverDeck(deckParaMover.id, destino);
    if (destino !== null) {
      const r = lerRecolhidos();
      r.delete(String(destino));
      guardarRecolhidos(r);
    }
    fecharModalMover();
    renderizarDecks();
  } catch (erro) {
    avisar(erro.message, true);
  }
});

// ---------- Janela de excluir deck ----------
let excluirCtx = null;

const modalExcluir = document.createElement("div");
modalExcluir.id = "modal-excluir";
modalExcluir.className = "modal oculto";
modalExcluir.innerHTML =
  '<div class="modal-caixa">' +
  '<h2 id="exc-titulo"></h2>' +
  '<p id="exc-resumo" class="texto-suave"></p>' +
  '<div id="exc-opcoes">' +
  '<button type="button" id="exc-tudo" class="btn opcao ativa">Excluir o deck, os subdecks e os cartões</button>' +
  '<button type="button" id="exc-mover" class="btn opcao">Mover subdecks e cartões para outro deck e excluir só este</button>' +
  '<div id="exc-destino-bloco" class="oculto">' +
  '<label for="exc-destino">Enviar para</label>' +
  '<select id="exc-destino" class="sel-deck"></select>' +
  "</div>" +
  "</div>" +
  '<button id="exc-ok" class="btn perigo">Excluir</button>' +
  '<button id="exc-cancelar" class="btn">Cancelar</button>' +
  "</div>";
document.body.appendChild(modalExcluir);

function definirModoExcluir(modo) {
  excluirCtx.modo = modo;
  document.getElementById("exc-tudo").classList.toggle("ativa", modo === "tudo");
  document.getElementById("exc-mover").classList.toggle("ativa", modo === "mover");
  document.getElementById("exc-destino-bloco").classList.toggle("oculto", modo !== "mover");
}

async function abrirModalExcluir(deck) {
  const decks = await listarDecks();
  const ids = idsDaSubarvore(decks, deck.id);
  const cardsMapa = await mapaDeCards(ids);
  const qtdCards = ids.reduce((s, id) => s + cardsMapa.get(id).length, 0);
  const proprios = cardsMapa.get(deck.id).length;
  const qtdSub = ids.length - 1;
  const vazio = qtdSub === 0 && qtdCards === 0;

  excluirCtx = { deck, decks, ids, qtdSub, qtdCards, vazio, modo: "tudo" };

  document.getElementById("exc-titulo").textContent = 'Excluir "' + deck.nome + '"';
  document.getElementById("exc-resumo").textContent = vazio
    ? "Este deck está vazio."
    : "Tem " + qtdSub + (qtdSub === 1 ? " subdeck" : " subdecks") +
      " e " + qtdCards + (qtdCards === 1 ? " cartão" : " cartões") + " (contando os subdecks).";
  document.getElementById("exc-opcoes").classList.toggle("oculto", vazio);

  // Destinos possíveis: qualquer deck fora desta árvore. A raiz só vale se o deck não tem cartões próprios.
  const sel = document.getElementById("exc-destino");
  opcoesDestino(
    sel,
    decks,
    decks.filter((d) => !ids.includes(d.id)),
    proprios === 0,
    "— Raiz (subdecks ficam sem pai) —"
  );
  document.getElementById("exc-mover").disabled = sel.options.length === 0;

  definirModoExcluir("tudo");
  modalExcluir.classList.remove("oculto");
}

function fecharModalExcluir() {
  modalExcluir.classList.add("oculto");
  excluirCtx = null;
}

document.getElementById("exc-tudo").addEventListener("click", () => excluirCtx && definirModoExcluir("tudo"));
document.getElementById("exc-mover").addEventListener("click", () => excluirCtx && definirModoExcluir("mover"));
document.getElementById("exc-cancelar").addEventListener("click", fecharModalExcluir);
modalExcluir.addEventListener("click", (e) => {
  if (e.target === modalExcluir) fecharModalExcluir();
});

document.getElementById("exc-ok").addEventListener("click", async () => {
  const c = excluirCtx;
  if (!c) return;

  let destino = null;
  let texto;
  if (c.modo === "mover") {
    const v = document.getElementById("exc-destino").value;
    destino = v === "" ? null : Number(v);
    const nomeDestino = destino === null ? "a raiz" : '"' + caminhoDoDeck(c.decks, destino) + '"';
    texto =
      'Mover os subdecks e os cartões de "' + c.deck.nome + '" para ' + nomeDestino +
      ' e depois excluir só o deck "' + c.deck.nome + '"?';
  } else if (c.vazio) {
    texto = 'Excluir o deck "' + c.deck.nome + '"?';
  } else {
    texto =
      'APAGAR DEFINITIVAMENTE o deck "' + c.deck.nome + '", ' + c.qtdSub + " subdeck(s) e " +
      c.qtdCards + " cartão(ões)?\n\nIsso não pode ser desfeito.";
  }
  if (!(await confirmar("Excluir deck", texto, "Excluir"))) return;

  const botao = document.getElementById("exc-ok");
  botao.disabled = true; // evita toque duplo
  try {
    await apagarDeckArvore(c.deck.id, c.modo, destino);
    if (destino !== null) {
      const r = lerRecolhidos();
      r.delete(String(destino));
      guardarRecolhidos(r);
    }
    fecharModalExcluir();
    renderizarDecks();
  } catch (erro) {
    avisar("Não consegui excluir: " + erro.message, true);
  } finally {
    botao.disabled = false;
  }
});

// ---------- Busca nos cartões ----------
const inputBusca = document.createElement("input");
inputBusca.type = "search";
inputBusca.id = "input-busca";
inputBusca.placeholder = "Buscar (texto ou #tag)";
inputBusca.autocapitalize = "none";
inputBusca.autocomplete = "off";
inputBusca.setAttribute("aria-label", "Buscar cartões");

const msgBusca = document.createElement("p");
msgBusca.id = "msg-busca";
msgBusca.className = "oculto";

const listaCardsEl = document.getElementById("lista-cards");
listaCardsEl.before(inputBusca);
listaCardsEl.before(msgBusca);

// Tira acentos e maiúsculas: "Tríade" vira "triade"
function semAcento(t) {
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// Todas as palavras da busca precisam combinar.
// Palavra com # procura nas tags; as outras procuram em frente, verso e tags.
function cardCombina(card, busca) {
  const termos = semAcento(busca).split(/\s+/).filter(Boolean);
  const tags = (card.tags || []).map(semAcento);
  const texto = semAcento(card.frente + " " + card.verso) + " " + tags.join(" ");
  return termos.every((t) => {
    if (t === "#") return true;
    if (t.startsWith("#")) return tags.some((g) => g.startsWith(t.slice(1)));
    return texto.includes(t);
  });
}

// Espera 0,2 s depois da última tecla antes de filtrar
let temporizadorBusca = null;
inputBusca.addEventListener("input", () => {
  clearTimeout(temporizadorBusca);
  temporizadorBusca = setTimeout(renderizarCards, 200);
});

// ---------- Tela de um deck (lista de cartões) ----------
function abrirDeck(deck) {
  inputBusca.value = "";
  deckAberto = deck;
  mostrarTela("deck");
  renderizarCards();
}

async function renderizarCards() {
  const cards = await listarCards(deckAberto.id);
  cards.sort((a, b) => a.criadoEm - b.criadoEm);

  // Contadores do deck + todos os subdecks
  const decks = await listarDecks();
  const ids = idsDaSubarvore(decks, deckAberto.id);
  const feitosMapa = await feitosHojePorDeck();
  const cardsMapa = await mapaDeCards(ids);
  document.getElementById("deck-contadores").innerHTML =
    htmlContadores(somarContadores(ids, cardsMapa, feitosMapa));

  // Filtro da busca
  const busca = inputBusca.value.trim();
  const visiveis = busca ? cards.filter((c) => cardCombina(c, busca)) : cards;
  msgBusca.classList.toggle("oculto", !busca);
  msgBusca.textContent = visiveis.length
    ? visiveis.length + " de " + cards.length + (cards.length === 1 ? " cartão" : " cartões")
    : "Nenhum cartão encontrado.";

  const lista = document.getElementById("lista-cards");
  lista.innerHTML = "";
  document.getElementById("vazio-cards").classList.toggle("oculto", cards.length > 0);

  visiveis.forEach((card) => {
    const item = document.createElement("div");
    item.className = "card-item";

    const frente = document.createElement("div");
    frente.className = "card-frente";
   frente.innerHTML = ehCloze(card) ? formatarCloze(card.frente, true, card.imagens) : formatarTexto(card.frente, card.imagens);

    const verso = document.createElement("div");
    verso.className = "card-verso";
    verso.innerHTML = formatarTexto(card.verso, card.imagens);

    item.append(frente);
    if (card.verso) item.append(verso);

    if (card.tags && card.tags.length) {
      const linhaTags = document.createElement("div");
      linhaTags.className = "card-tags";
      card.tags.forEach((t) => {
        const chip = document.createElement("span");
        chip.className = "tag";
        chip.textContent = t;
        // Tocar na tag filtra por ela (sem abrir o cartão)
        chip.addEventListener("click", (e) => {
          e.stopPropagation();
          inputBusca.value = "#" + t;
          renderizarCards();
        });
        linhaTags.appendChild(chip);
      });
      item.appendChild(linhaTags);
    }

    if (card.suspenso) {
      const linha = document.createElement("div");
      linha.className = "card-suspenso";
      linha.innerHTML = '<span class="selo-suspenso">Suspenso</span>';
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-estudar-deck";
      btn.textContent = "Reativar";
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        btn.disabled = true;
        try {
          await alterarCard(card.id, { suspenso: false });
        } catch (erro) {
          avisar("Não consegui reativar: " + erro, true);
        }
        renderizarCards();
      });
      linha.appendChild(btn);
      item.appendChild(linha);
    }

    item.addEventListener("click", () => abrirModalCard(card));
    lista.appendChild(item);
  });
}

document.getElementById("btn-voltar").addEventListener("click", () => {
  mostrarTela("decks");
  renderizarDecks();
});

// ---------- Tags ----------
// Cria o campo de tags embaixo do verso, na janela do cartão
const inputTags = document.createElement("input");
inputTags.type = "text";
inputTags.id = "input-tags";
inputTags.placeholder = "Tags, separadas por espaço (ex.: cardio ecg)";
inputTags.autocapitalize = "none";
inputTags.autocomplete = "off";
inputTags.setAttribute("aria-label", "Tags");
document.getElementById("input-verso").after(inputTags);

// "Cardio, #ECG  ecg" vira ["cardio", "ecg"]
function lerTags(texto) {
  const vistos = new Set();
  texto.split(/[\s,;]+/).forEach((t) => {
    t = t.replace(/^#+/, "").toLowerCase();
    if (t) vistos.add(t);
  });
  return [...vistos];
}

// ---------- Tipo do cartão: básico ou cloze ----------
const barraTipo = document.createElement("div");
barraTipo.id = "barra-tipo";

const selectTipo = document.createElement("select");
selectTipo.id = "select-tipo";
selectTipo.setAttribute("aria-label", "Tipo de cartão");
selectTipo.innerHTML =
  '<option value="basico">Básico (frente e verso)</option>' +
  '<option value="cloze">Cloze (lacuna)</option>';

const btnLacuna = document.createElement("button");
btnLacuna.type = "button";
btnLacuna.id = "btn-lacuna";
btnLacuna.textContent = "[...] Lacuna";
btnLacuna.classList.add("oculto");

barraTipo.append(selectTipo, btnLacuna);
document.getElementById("input-frente").before(barraTipo);

function ajustarTipo() {
  const cloze = selectTipo.value === "cloze";
  btnLacuna.classList.toggle("oculto", !cloze);
  document.getElementById("input-frente").placeholder = cloze
    ? "Ex.: A {{c1::insulina}} reduz a glicemia"
    : "Frente";
  document.getElementById("input-verso").placeholder = cloze
    ? "Extra (opcional): explicação ou fonte"
    : "Verso";
}
selectTipo.addEventListener("change", ajustarTipo);

// Envolve o trecho selecionado na frente com {{c1:: }}
function aplicarLacuna() {
  const campo = document.getElementById("input-frente");
  const ini = campo.selectionStart;
  const fim = campo.selectionEnd;
  if (ini === fim) {
    avisar("Primeiro selecione a palavra ou o trecho que vai virar lacuna.", true);
    return;
  }
  const sel = campo.value.slice(ini, fim);
  campo.value = campo.value.slice(0, ini) + "{{c1::" + sel + "}}" + campo.value.slice(fim);
  campo.focus();
  campo.setSelectionRange(ini + 6, ini + 6 + sel.length);
}
btnLacuna.addEventListener("click", aplicarLacuna);
// ---------- Janela de criar / editar cartão ----------
function abrirModalCard(card = null) {
  cardEmEdicao = card;
  document.getElementById("modal-card-titulo").textContent = card ? "Editar cartão" : "Novo cartão";
  document.getElementById("input-frente").value = card ? card.frente : "";
  document.getElementById("input-verso").value = card ? card.verso : "";
  inputTags.value = card && card.tags ? card.tags.join(" ") : "";
  selectTipo.value = card && card.tipo === "cloze" ? "cloze" : "basico";
  ajustarTipo();
  document.getElementById("btn-apagar-card").classList.toggle("oculto", !card);
  document.getElementById("modal-card").classList.remove("oculto");
  document.getElementById("input-frente").focus();
}

function fecharModalCard() {
  document.getElementById("modal-card").classList.add("oculto");
  cardEmEdicao = null;
}

async function salvarModalCard() {
  const campoFrente = document.getElementById("input-frente");
  const campoVerso = document.getElementById("input-verso");
  const frente = campoFrente.value.trim();
  const verso = campoVerso.value.trim();
  const cloze = selectTipo.value === "cloze";

  if (!frente) {
    campoFrente.focus();
    return;
  }
  if (cloze && !temCloze(frente)) {
    avisar("Marque pelo menos uma lacuna: selecione um trecho e toque em [...] Lacuna.", true);
    campoFrente.focus();
    return;
  }
  if (!cloze && !verso) {
    campoVerso.focus();
    return;
  }

  const tags = lerTags(inputTags.value);
  const tipo = cloze ? "cloze" : "basico";
  if (cardEmEdicao) {
    if (sessao && sessao.ocupada) return;
    const gravar = () => alterarCard(cardEmEdicao.id, { frente, verso, tags, tipo });
    const r = sessao ? await gravarNaSessao(gravar) : await gravar();
    if (r === undefined) return;
    if (!r) {
      avisar("Este cartão foi apagado em outro aparelho. Nada foi salvo.", true);
      return;
    }
    fecharModalCard();
    if (sessao) trocarCardAtual(r.card);
    else renderizarCards();
    return;
  }

  await salvarCard({ deckId: deckAberto.id, frente, verso, tags, tipo, criadoEm: Date.now() });
  fecharModalCard();
  renderizarCards();
}

async function apagarModalCard() {
  if (!(await confirmar("Apagar cartão", "Apagar este cartão?", "Apagar"))) return;
  const id = cardEmEdicao.id;
  if (!sessao) {
    await apagarCard(id);
    fecharModalCard();
    renderizarCards();
    return;
  }
  if (sessao.ocupada) return;
  const r = await gravarNaSessao(() => apagarCard(id).then(() => true));
  if (!r) return;
  fecharModalCard();
  if (sessao.ultima && sessao.ultima.id === id) sessao.ultima = null;
  sessao.fila.shift();
  mostrarProximoCard();
}

// Envolve o texto selecionado com ** ** (negrito)
function aplicarNegrito() {
  const campo = campoAtivo || document.getElementById("input-frente");
  const ini = campo.selectionStart;
  const fim = campo.selectionEnd;
  const selecionado = campo.value.slice(ini, fim);

  campo.value = campo.value.slice(0, ini) + "**" + selecionado + "**" + campo.value.slice(fim);
  campo.focus();
  campo.setSelectionRange(ini + 2, ini + 2 + selecionado.length);
}

["input-frente", "input-verso"].forEach((id) => {
  document.getElementById(id).addEventListener("focus", (e) => {
    campoAtivo = e.target;
  });
});

document.getElementById("btn-novo-card").addEventListener("click", () => abrirModalCard());
document.getElementById("btn-negrito").addEventListener("click", aplicarNegrito);
document.getElementById("btn-salvar-card").addEventListener("click", salvarModalCard);
document.getElementById("btn-apagar-card").addEventListener("click", apagarModalCard);
document.getElementById("btn-cancelar-card").addEventListener("click", fecharModalCard);

// ---------- Filtro de estudo (todos / errados / tag) ----------
let filtroEstudo = { tipo: "todos", tag: "" };

const selectFiltro = document.createElement("select");
selectFiltro.id = "filtro-estudo";
selectFiltro.setAttribute("aria-label", "Filtro de estudo");
document.getElementById("lista-estudo").before(selectFiltro);

// Recria as opções (as tags mudam conforme seus cartões)
function popularFiltro(tags) {
  selectFiltro.innerHTML = "";
  const add = (valor, texto) => {
    const o = document.createElement("option");
    o.value = valor;
    o.textContent = texto;
    selectFiltro.appendChild(o);
  };
  add("todos", "Todos os cartões do dia");
  add("errados", "Só os que já errei");
  [...tags]
    .sort((a, b) => a.localeCompare(b, "pt-BR"))
    .forEach((t) => add("tag:" + t, "Tag: #" + t));

  const atual = filtroEstudo.tipo === "tag" ? "tag:" + filtroEstudo.tag : filtroEstudo.tipo;
  const existe = [...selectFiltro.options].some((o) => o.value === atual);
  if (!existe) filtroEstudo = { tipo: "todos", tag: "" };
  selectFiltro.value = existe ? atual : "todos";
}

selectFiltro.addEventListener("change", () => {
  const v = selectFiltro.value;
  filtroEstudo = v.startsWith("tag:")
    ? { tipo: "tag", tag: v.slice(4) }
    : { tipo: v, tag: "" };
  renderizarEstudo();
});

// ---------- Aba Estudar (árvore de decks com contadores) ----------
async function renderizarEstudo() {
  const decks = await listarDecks();
  const feitosMapa = await feitosHojePorDeck();
  const cardsMapa = await mapaDeCards(decks.map((d) => d.id));
  const recolhidos = lerRecolhidos();

  const todasTags = new Set();
  cardsMapa.forEach((cs) => cs.forEach((x) => (x.tags || []).forEach((t) => todasTags.add(t))));
  popularFiltro(todasTags);

  const lista = document.getElementById("lista-estudo");
  lista.innerHTML = "";
  document.getElementById("estudo-nada").classList.toggle("oculto", decks.length > 0);

  let totalHoje = 0;

  for (const { deck, nivel, temFilhos } of linhasVisiveis(decks, recolhidos)) {
    const ids = idsDaSubarvore(decks, deck.id);
    const c = somarContadores(ids, cardsMapa, feitosMapa, filtroEstudo);
    const total = c.novos + c.aprender + c.revisar;
    if (nivel === 0) totalHoje += total; // o deck da raiz já inclui os subdecks

    const item = document.createElement("div");
    item.className = "deck-item";
    aplicarRecuo(item, nivel);
    item.style.setProperty("--cor-deck", corDoDeck(decks, deck));

    const toggle = criarToggle(deck, temFilhos, recolhidos, renderizarEstudo);

    const info = document.createElement("div");
    info.className = "deck-info";
    const nome = document.createElement("span");
    nome.className = "deck-nome";
    nome.textContent = deck.nome;
    const pendentes = document.createElement("span");
    pendentes.className = "deck-qtd";
    pendentes.innerHTML = htmlContadores(c);
    info.append(nome, pendentes);

    const btn = document.createElement("button");
    btn.className = "btn-estudar-deck";
    btn.textContent = "Estudar";
    btn.disabled = total === 0;
    btn.addEventListener("click", () => iniciarEstudo(deck, "tab", { ...filtroEstudo }));

    item.append(toggle, info, btn);
    lista.appendChild(item);
  }

  const resumo = document.getElementById("resumo-hoje");
  if (decks.length === 0) {
    resumo.textContent = "";
  } else if (totalHoje === 0) {
    resumo.textContent =
      filtroEstudo.tipo === "todos"
        ? "Tudo em dia por hoje"
        : "Nada pendente hoje neste filtro.";
  } else {
    resumo.innerHTML =
      '<b class="num-hoje">' + totalHoje + "</b>" +
      (totalHoje === 1 ? " cartão" : " cartões") + " para estudar hoje";
  }
}

// ---------- Estudo ----------
const TODOS_DECKS = { id: "__todos", nome: "Todos os decks" };
// ultima = o que o "Desfazer" precisa: { id, campos, rev }; ocupada = gravação em andamento
let sessao = null; // { fila, respondidos, revelado, abertas, origem, ultima, ocupada }

async function iniciarEstudo(deck, origem, filtro = null) {
  if (deck) deckAberto = deck;

  // Estuda o deck e todos os subdecks juntos
  const decks = await listarDecks();
  // "Estudar tudo": junta todos os decks numa sessão só
  const ids = deckAberto.id === TODOS_DECKS.id ? decks.map((d) => d.id) : idsDaSubarvore(decks, deckAberto.id);
  const feitosMapa = await feitosHojePorDeck();
  const agora = Date.now();

  let totalCards = 0;
  const pendentes = [];
  const novos = [];
  for (const id of ids) {
    const cards = await listarCards(id);
    totalCards += cards.length;
    // cada deck respeita o seu próprio limite diário
    montarFila(cards, feitosDoDeck(feitosMapa, id), agora, filtro).forEach((c) => {
      if (estadoDoCard(c) === "novo") novos.push(c);
      else pendentes.push(c);
    });
  }

  document.getElementById("estudo-card").style.setProperty(
    "--cor-deck",
    deckAberto.id === TODOS_DECKS.id ? "var(--destaque)" : corDoDeck(decks, deckAberto)
  );

  if (totalCards === 0) {
    avisar("Este deck (e seus subdecks) ainda não tem cartões. Crie alguns primeiro.", true);
    return;
  }

  pendentes.sort((a, b) => a.proxima - b.proxima);
  novos.sort((a, b) => a.criadoEm - b.criadoEm);
  const fila = ordenarFila(pendentes, novos);

  if (fila.length === 0) {
    avisar("Nada para estudar neste deck agora (ou o limite de hoje já foi atingido). 🎉");
    return;
  }

  sessao = { fila, respondidos: 0, revelado: false, origem: origem || "deck", ultima: null, ocupada: false };
  document.body.classList.add("estudando");
  mostrarTela("estudo");
  document.getElementById("titulo").textContent = deckAberto.nome;

  document.getElementById("estudo-vazio").classList.add("oculto");
  document.getElementById("estudo-fim").classList.add("oculto");
  document.getElementById("estudo-sessao").classList.remove("oculto");
  mostrarProximoCard();
}

function mostrarProximoCard() {
  document.querySelectorAll(".btn-desfazer").forEach((b) => b.classList.toggle("oculto", !sessao.ultima));
  if (sessao.fila.length === 0) {
    terminarEstudo();
    return;
  }

  sessao.revelado = false;
  sessao.abertas = new Set();

  document.getElementById("estudo-progresso").textContent = "Restam " + sessao.fila.length;
  // Visual: barra de progresso e entrada suave do cartão
  const feitos = sessao.respondidos;
  const totalSessao = feitos + sessao.fila.length;
  document.getElementById("barra-sessao-fill").style.width =
    (totalSessao ? (feitos / totalSessao) * 100 : 0) + "%";
  const cartaoEl = document.getElementById("estudo-card");
  cartaoEl.classList.remove("entra");
  void cartaoEl.offsetWidth; // reinicia a animação
  cartaoEl.classList.add("entra");
  desenharCard();
  window.scrollTo(0, 0);
}

// Cartão atual com a resposta escondida (só as lacunas de sessao.abertas aparecem)
function desenharCard() {
  const card = sessao.fila[0];
    document.getElementById("estudo-frente").innerHTML = ehCloze(card)
    ? formatarClozeEstudo(card.frente, sessao.abertas, false, card.imagens)
    : formatarTexto(card.frente, card.imagens);
  document.getElementById("estudo-verso").innerHTML = formatarTexto(card.verso || "", card.imagens);
  document.getElementById("estudo-verso").classList.add("oculto");
  document.getElementById("estudo-linha").classList.add("oculto");
  document.getElementById("notas").classList.add("oculto");
  document.getElementById("btn-mostrar").classList.remove("oculto");
  document.getElementById("estudo-acoes").classList.remove("oculto");
}

function revelarResposta() {
  if (!sessao || sessao.revelado) return;
  sessao.revelado = true;

  const card = sessao.fila[0];
  if (ehCloze(card)) {
        document.getElementById("estudo-frente").innerHTML = formatarClozeEstudo(card.frente, sessao.abertas, true, card.imagens);
  }
    if (!ehCloze(card) || card.verso) {
    document.getElementById("estudo-verso").classList.remove("oculto");
  }
  document.getElementById("estudo-linha").classList.remove("oculto");
  document.getElementById("btn-mostrar").classList.add("oculto");
  document.getElementById("notas").classList.remove("oculto");

  [0, 1, 2, 3].forEach((n) => {
    document.getElementById("prev-" + n).textContent = textoPrevia(card, n);
  });
}

// Faz uma gravação por vez durante o estudo (evita toque duplo). Se falhar, avisa e não
// mexe na sessão. Devolve undefined quando não há o que atualizar na tela.
async function gravarNaSessao(operacao) {
  const s = sessao;
  s.ocupada = true;
  try {
    const r = await operacao();
    return sessao === s ? r : undefined; // saiu do estudo enquanto gravava
  } catch (erro) {
    avisar("Não consegui salvar, nada foi alterado: " + erro, true);
  } finally {
    s.ocupada = false;
  }
}

async function responder(nota) {
  if (!sessao || !sessao.revelado || sessao.ocupada) return;

  const card = sessao.fila[0];
  const novo = calcularRevisao(card, nota);
  const r = await gravarNaSessao(() =>
    alterarCard(card.id, Object.fromEntries(CAMPOS_SRS.map((k) => [k, novo[k]])), {
      incluirRev: {
        cardId: card.id,
        deckId: card.deckId,
        nota: nota,
        estadoAntes: estadoDoCard(card),
        quando: Date.now(),
      },
    })
  );
  if (r === undefined) return;

  sessao.fila.shift();
  if (r) { // null = apagado em outro aparelho: só sai da fila
    sessao.respondidos += 1;
    sessao.ultima = {
      id: card.id,
      campos: Object.fromEntries([...CAMPOS_SRS, "atualizadoEm"].map((k) => [k, r.antes[k]])),
      rev: r.rev,
    };
    if (r.card.estado === "aprendendo" && !r.card.suspenso) sessao.fila.push(r.card);
  }
  mostrarProximoCard();
}

// Volta a última resposta: agendamento do cartão, revisão, fila e progresso
async function desfazer() {
  if (!sessao || !sessao.ultima || sessao.ocupada) return;
  if (window.nuvem && window.nuvem.ligando) {
    avisar("A sincronização ainda está sendo ligada. Tente desfazer de novo em instantes.", true);
    return;
  }
  const { id, campos, rev } = sessao.ultima;
  const r = await gravarNaSessao(() => alterarCard(id, campos, { removerRev: rev }));
  if (r === undefined) return;

  sessao.ultima = null;
  if (r) {
    sessao.respondidos -= 1;
    sessao.fila = sessao.fila.filter((c) => c.id !== id);
    if (!r.card.suspenso) sessao.fila.unshift(r.card);
  } else {
    avisar("Não dá para desfazer: este cartão foi apagado em outro aparelho.", true);
  }
  if (sessao.fila.length) {
    document.getElementById("estudo-fim").classList.add("oculto");
    document.getElementById("estudo-sessao").classList.remove("oculto");
  }
  mostrarProximoCard();
}

function editarAtual() {
  if (sessao && sessao.fila.length && !sessao.ocupada) abrirModalCard(sessao.fila[0]);
}

async function suspenderAtual() {
  if (!sessao || !sessao.fila.length || sessao.ocupada) return;
  const id = sessao.fila[0].id;
  const r = await gravarNaSessao(() => alterarCard(id, { suspenso: true }));
  if (r === undefined) return;
  sessao.fila.shift();
  mostrarProximoCard();
}

// Depois de editar: mesmo ponto da sessão, com a resposta e as lacunas como estavam
function trocarCardAtual(card) {
  const antigas = sessao.fila[0].frente.match(REGEX_CLOZE) || [];
  const novas = card.frente.match(REGEX_CLOZE) || [];
  const abertas = new Set();
  sessao.abertas.forEach((i) => {
    let n = novas[i] === antigas[i] ? i : novas.indexOf(antigas[i]);
    if (n < 0 && novas.length === antigas.length) n = i; // só mudou o texto da própria lacuna
    if (n >= 0) abertas.add(n);
  });
  const revelado = sessao.revelado || (ehCloze(card) && abertas.size >= novas.length);

  sessao.fila[0] = card;
  sessao.abertas = abertas;
  sessao.revelado = false;
  desenharCard();
  if (revelado) revelarResposta();
}

function terminarEstudo() {
  document.getElementById("estudo-sessao").classList.add("oculto");
  document.getElementById("estudo-acoes").classList.add("oculto");
  document.getElementById("estudo-resumo").textContent =
    "Você respondeu " + sessao.respondidos + " vezes nesta sessão.";
  document.getElementById("estudo-fim").classList.remove("oculto");
}

function sairDoEstudo() {
  const origem = sessao ? sessao.origem : "deck";
  sessao = null;

  document.body.classList.remove("estudando");
  document.getElementById("estudo-sessao").classList.add("oculto");
  document.getElementById("estudo-acoes").classList.add("oculto");
  document.getElementById("estudo-fim").classList.add("oculto");
  document.getElementById("estudo-vazio").classList.remove("oculto");

  if (origem === "inicio") {
    deckAberto = null;
    mostrarTela("decks");
    renderizarDecks();
  } else if (origem === "tab") {
    mostrarTela("estudo");
    renderizarEstudo();
  } else {
    mostrarTela("deck");
    renderizarCards();
  }
}
// Revela só a lacuna tocada; se foi a última, mostra os botões de nota
function abrirLacuna(n) {
  const card = sessao.fila[0];
  sessao.abertas.add(n);
    document.getElementById("estudo-frente").innerHTML =
    formatarClozeEstudo(card.frente, sessao.abertas, false, card.imagens);
  const total = (card.frente.match(REGEX_CLOZE) || []).length;
  if (sessao.abertas.size >= total) revelarResposta();
}
document.getElementById("btn-estudar").addEventListener("click", () => iniciarEstudo(null, "deck"));
document.getElementById("estudo-card").addEventListener("click", (e) => {
  if (sessao && !sessao.revelado && ehCloze(sessao.fila[0])) {
    const alvo = e.target.closest(".lacuna");
    if (alvo) abrirLacuna(Number(alvo.dataset.i)); // cloze: só abre a lacuna tocada
    return;
  }
  revelarResposta(); // cartão básico: toque em qualquer lugar mostra o verso
});
document.getElementById("btn-mostrar").addEventListener("click", revelarResposta);
document.getElementById("btn-sair-estudo").addEventListener("click", sairDoEstudo);
document.getElementById("btn-fim-estudo").addEventListener("click", sairDoEstudo);
document.querySelectorAll(".nota").forEach((b) => {
  b.addEventListener("click", () => responder(Number(b.dataset.nota)));
});

// Sem o foco no botão, a barra de espaço volta a ser "mostrar resposta"
const aoClicar = (acao) => (e) => {
  e.currentTarget.blur();
  acao();
};
document.querySelectorAll(".btn-desfazer").forEach((b) => b.addEventListener("click", aoClicar(desfazer)));
document.getElementById("btn-editar-estudo").addEventListener("click", aoClicar(editarAtual));
document.getElementById("btn-suspender").addEventListener("click", aoClicar(suspenderAtual));

// ---------- Atalhos de teclado (só durante o estudo) ----------
const ATALHOS = {
  " ": () => sessao.fila.length && revelarResposta(),
  1: () => responder(0),
  2: () => responder(1),
  3: () => responder(2),
  4: () => responder(3),
  u: desfazer,
  e: editarAtual,
  s: suspenderAtual,
};
document.addEventListener("keydown", (e) => {
  if (!sessao || e.ctrlKey || e.metaKey || e.altKey) return;
  const acao = ATALHOS[e.key.toLowerCase()];
  if (!acao) return;
  const alvo = e.target instanceof Element ? e.target : document.body;
  if (alvo.closest("input, textarea, select, [contenteditable]")) return;
  if (document.querySelector(".modal:not(.oculto), .imp-aberto, #tela-sync, .tela-erro, body.bloqueado")) return;
  // Espaço em um botão alcançado pelo Tab continua acionando esse botão
  const botao = e.key === " " && alvo.closest("button");
  if (botao && botao.offsetParent) return;
  e.preventDefault(); // espaço não rola a página; "e" não cai no campo que abre
  if (!e.repeat) acao();
});

// ---------- Backup (exportar / importar) ----------
function dataLocal() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

function mostrarUltimoBackup() {
  const ts = Number(localStorage.getItem("ultimoBackup"));
  document.getElementById("ultimo-backup").textContent = ts
    ? "Último backup: " + new Date(ts).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
    : "Você ainda não fez nenhum backup.";
}

function baixarArquivo(arquivo) {
  const url = URL.createObjectURL(arquivo);
  const a = document.createElement("a");
  a.href = url;
  a.download = arquivo.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function exportarBackup() {
  try {
    const dados = await exportarTudo();
    const backup = {
      app: "flashcards",
      versao: 1,
      exportadoEm: new Date().toISOString(),
      decks: dados.decks,
      cards: dados.cards,
      revisoes: dados.revisoes,
      metaDia: lerMeta(),
    };
    const nome = "flashcards-backup-" + dataLocal() + ".json";
    const arquivo = new File([JSON.stringify(backup)], nome, { type: "application/json" });

    // No celular, abre a folha de compartilhar; no PC, baixa direto
    const ehToque = window.matchMedia("(pointer: coarse)").matches;
    let compartilhou = false;
    if (ehToque && navigator.canShare && navigator.canShare({ files: [arquivo] })) {
      try {
        await navigator.share({ files: [arquivo], title: "Backup Flashcards" });
        compartilhou = true;
      } catch (erro) {
        if (erro.name === "AbortError") return; // você cancelou
      }
    }
    if (!compartilhou) baixarArquivo(arquivo);

    localStorage.setItem("ultimoBackup", String(Date.now()));
    mostrarUltimoBackup();
  } catch (erro) {
    avisar("Não consegui exportar: " + erro, true);
  }
}

function validarBackup(d) {
  if (!d || d.app !== "flashcards" || !Array.isArray(d.decks) || !Array.isArray(d.cards)) {
    throw new Error("este arquivo não é um backup do Flashcards.");
  }
  const idsDecks = new Set();
  for (const deck of d.decks) {
    if (typeof deck.id !== "number" || typeof deck.nome !== "string") {
      throw new Error("há um deck inválido no arquivo.");
    }
    idsDecks.add(deck.id);
  }
  for (const c of d.cards) {
    if (
      typeof c.id !== "number" ||
      !idsDecks.has(c.deckId) ||
      typeof c.frente !== "string" ||
      typeof c.verso !== "string"
    ) {
      throw new Error("há um cartão inválido no arquivo.");
    }
  }
}

async function importarBackup(arquivo) {
  const sincronizando = () => {
    if (!(window.nuvem && window.nuvem.pronta)) return false;
    avisar("Com a sincronização ligada, importar backup ainda não está liberado (chega em uma próxima etapa). A importação de cartões por texto/CSV funciona normalmente.", true);
    return true;
  };
  if (sincronizando()) return;
  try {
    const dados = JSON.parse(await arquivo.text());
    validarBackup(dados);

    const aviso =
      "Importar backup com " + dados.decks.length + " deck(s) e " + dados.cards.length +
      " cartão(ões)?\n\nISSO APAGA tudo que está neste aparelho e coloca o conteúdo do backup no lugar.";
    if (!(await confirmar("Importar backup", aviso, "Importar"))) return;
    if (sincronizando()) return; // pode ter ligado enquanto a pergunta estava na tela

    await substituirTudo(dados);
    if (metaValida(dados.metaDia)) { // backup antigo não tem: fica a meta deste aparelho
      localStorage.setItem("metaDia", String(dados.metaDia));
      document.getElementById("meta-dia").value = dados.metaDia;
    }
    deckAberto = null;
    renderizarDecks();
    avisar("Backup importado com sucesso!");
  } catch (erro) {
    avisar("Não consegui importar: " + erro.message, true);
  }
}

document.getElementById("btn-exportar").addEventListener("click", exportarBackup);
document.getElementById("btn-importar").addEventListener("click", () => {
  document.getElementById("input-importar").click();
});
document.getElementById("input-importar").addEventListener("change", (e) => {
  const arquivo = e.target.files[0];
  e.target.value = ""; // permite escolher o mesmo arquivo de novo
  if (arquivo) importarBackup(arquivo);
});
// ---------- Atualiza a tela quando chegam dados da nuvem ----------
let temporizadorAtualizar = null;
window.atualizarTela = function () {
  clearTimeout(temporizadorAtualizar);
  temporizadorAtualizar = setTimeout(() => {
    if (sessao) return; // não interrompe um estudo em andamento
    const ativa = document.querySelector(".tela.ativa");
    if (!ativa) return;
    const nome = ativa.id.replace("tela-", "");
    if (nome === "decks") renderizarDecks();
    else if (nome === "estudo") renderizarEstudo();
    else if (nome === "deck" && deckAberto) renderizarCards();
  }, 300);
};

// ---------- Tela de erro ----------
function mostrarErro(titulo, detalhe) {
  const tela = document.createElement("div");
  tela.className = "tela-erro";
  tela.innerHTML =
    '<div class="erro-caixa">' +
    '<div class="erro-icone"><svg class="ico"><use href="#i-alerta"/></svg></div>' +
    "<h2></h2><p class=\"texto-suave\"></p>" +
    '<button class="btn principal" id="erro-tentar">Tentar de novo</button></div>';
  tela.querySelector("h2").textContent = titulo;
  tela.querySelector("p").textContent = detalhe;
  tela.querySelector("#erro-tentar").addEventListener("click", () => location.reload());
  document.body.appendChild(tela);
}
// ---------- Início ----------
async function iniciar() {
  // Layout novo (v3): na primeira abertura passa para o tema claro e a cor azul.
  // Depois disso, o que você escolher em Ajustes continua valendo.
  if (!localStorage.getItem("layoutV3")) {
    localStorage.setItem("tema", "claro");
    localStorage.setItem("corLayout", "azul");
    localStorage.setItem("layoutV3", "1");
  }
  aplicarTema(localStorage.getItem("tema") || "claro");
  mostrarUltimoBackup();
  mostrarTela("decks");

  try {
    await abrirBanco();
  } catch (erro) {
    mostrarErro("Não consegui abrir seus dados", String(erro));
    return;
  }

  // Pede ao navegador para não apagar os dados automaticamente
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

  renderizarDecks();
}

iniciar();

// ---------- Modo offline e versão nova (service worker) ----------
if ("serviceWorker" in navigator) {
  const sw = navigator.serviceWorker;
  // Versão dos arquivos que esta página recebeu (o sw.js vem do mesmo lugar que eles)
  const lerVersao = () =>
    fetch("sw.js").then((r) => r.text()).then((t) => t.match(/flashcards-v\d+/)[0]).catch(() => null);
  const aberta = lerVersao();

  // Uma versão nova assumiu com o app aberto: avisa e espera o toque, nunca recarrega sozinho
  sw.addEventListener("controllerchange", async () => {
    const [minha, nova] = [await aberta, await lerVersao()];
    if (minha !== nova) avisarVersaoNova();
  });

  // Procura versão nova ao abrir e ao voltar para o app. Sem internet, tenta na próxima vez
  const procurar = () =>
    sw.register("sw.js", { updateViaCache: "none" }).then((r) => r.update()).catch(() => {});
  window.addEventListener("load", procurar);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") procurar();
  });
}

// Fica na tela até um toque. Some durante o estudo e com janelas abertas (style.css)
function avisarVersaoNova() {
  if (document.querySelector(".aviso-versao")) return;
  const a = document.createElement("div");
  a.className = "aviso aviso-versao";
  a.innerHTML =
    "<span>Nova versão disponível</span>" +
    '<button type="button" class="btn principal">Atualizar</button>' +
    '<button type="button" class="aviso-fechar" aria-label="Agora não"><svg class="ico" aria-hidden="true"><use href="#i-fechar"/></svg></button>';
  const [atualizar, fechar] = a.querySelectorAll("button");
  atualizar.addEventListener("click", () => { atualizar.disabled = true; location.reload(); });
  fechar.addEventListener("click", () => a.remove());
  caixaAvisos.appendChild(a);
}
