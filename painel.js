// painel.js — resumo do dia no topo da tela de decks (layout v3).
// No celular: cartão escuro com o total do dia, os últimos 28 dias e "Estudar tudo".
// No PC (tela larga): também mostra números da sequência e o mapa das últimas 16 semanas.
// Só LÊ os dados; não altera nada.
(function () {
  const DIAS_TIRA = 28;
  const DIAS_MAPA = 112; // 16 semanas

  // Marca na barra de navegação (aparece só no PC, quando ela vira barra lateral)
  const nav = document.querySelector("nav");
  if (nav && !nav.querySelector(".nav-marca")) {
    const marca = document.createElement("div");
    marca.className = "nav-marca";
    marca.innerHTML = '<span class="nav-logo"><svg class="ico"><use href="#i-decks"/></svg></span>Flashcards';
    nav.prepend(marca);
  }

  const tela = document.getElementById("tela-decks");
  const painel = document.createElement("section");
  painel.id = "painel-hoje";
  painel.className = "oculto";
  tela.prepend(painel);

  function nivel(qtd) {
    if (!qtd) return 0;
    const meta = typeof META_DIA === "number" ? META_DIA : 20;
    if (qtd >= meta) return 3;
    return qtd >= meta / 2 ? 2 : 1;
  }

  function celulas(porDia, n, classe) {
    let html = "";
    for (let i = n - 1; i >= 0; i--) {
      const qtd = porDia.get(chaveHaDias(i)) || 0;
      const quando = new Date();
      quando.setDate(quando.getDate() - i);
      const titulo = quando.toLocaleDateString("pt-BR") + ": " + qtd + (qtd === 1 ? " resposta" : " respostas");
      html += '<i class="' + classe + " n" + nivel(qtd) + '" title="' + titulo + '"></i>';
    }
    return html;
  }

  async function paraHoje() {
    const decks = await listarDecks();
    const feitosMapa = await feitosHojePorDeck();
    const cardsMapa = await mapaDeCards(decks.map((d) => d.id));
    const c = somarContadores(decks.map((d) => d.id), cardsMapa, feitosMapa);
    return { decks: decks.length, total: c.novos + c.aprender + c.revisar };
  }

  async function desenhar() {
    try {
      const hoje = await paraHoje();
      if (hoje.decks === 0) {
        painel.classList.add("oculto");
        return;
      }
      const m = await calcularMetricas();
      const dados = await exportarTudo();
      const porDia = new Map();
      (dados.revisoes || []).forEach((r) => {
        const k = chaveDia(r.quando);
        porDia.set(k, (porDia.get(k) || 0) + 1);
      });
      const meta = typeof META_DIA === "number" ? META_DIA : 20;

      const textoTotal =
        hoje.total === 0 ? "Tudo em dia por hoje" : hoje.total + (hoje.total === 1 ? " cartão para hoje" : " cartões para hoje");
      const streak =
        '<span class="ph-streak' + (m.streak === 0 ? " zero" : "") + '">' + icone("chama") +
        (m.streak === 1 ? "1 dia" : m.streak + " dias") + "</span>";

      painel.innerHTML =
        '<div class="ph-resumo">' +
        '<div class="ph-topo"><b>' + textoTotal + "</b>" + streak + "</div>" +
        '<div class="ph-tira" aria-hidden="true">' + celulas(porDia, DIAS_TIRA, "ph-dia") + "</div>" +
        '<p class="ph-sub">' + m.hoje + " de " + meta + " respondidos hoje</p>" +
        '<button type="button" class="ph-estudar"' + (hoje.total === 0 ? " disabled" : "") + ">" +
        '<svg class="ico"><use href="#i-play"/></svg>Estudar tudo</button>' +
        "</div>" +
        '<div class="ph-stats">' +
        '<div class="ph-stat"><b>' + m.streak + '</b><span>sequência atual (dias)</span></div>' +
        '<div class="ph-stat"><b>' + m.maior + '</b><span>melhor sequência (dias)</span></div>' +
        '<div class="ph-stat"><b>' + m.hoje + '</b><span>respondidos hoje</span></div>' +
        '<div class="ph-stat"><b>' + m.total + '</b><span>respostas no total</span></div>' +
        "</div>" +
        '<div class="ph-mapa-caixa"><h3>Últimas 16 semanas</h3>' +
        '<div class="ph-mapa">' + celulas(porDia, DIAS_MAPA, "ph-dia") + "</div></div>";

      painel.querySelector(".ph-estudar").addEventListener("click", () => {
        iniciarEstudo(TODOS_DECKS, "inicio");
      });
      painel.classList.remove("oculto");
    } catch (erro) {
      console.warn("Painel:", erro);
    }
  }

  // Redesenha sempre que a lista de decks é desenhada
  if (typeof renderizarDecks === "function") {
    const original = renderizarDecks;
    window.renderizarDecks = async function () {
      await original();
      desenhar();
    };
  }
  // A lista pode já ter sido desenhada antes deste arquivo carregar
  desenhar();
})();
