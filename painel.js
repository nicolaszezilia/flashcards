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

  const painel = document.getElementById("painel-hoje");
  const progresso = document.getElementById("progresso");
  const C = 263.9; // circunferência do anel (raio 42)

  function nivel(qtd) {
    if (!qtd) return 0;
    const meta = lerMeta();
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
        progresso.classList.add("oculto");
        return;
      }
      const m = await calcularMetricas();
      const dados = await exportarTudo();
      const porDia = new Map();
      (dados.revisoes || []).forEach((r) => {
        const k = chaveDia(r.quando);
        porDia.set(k, (porDia.get(k) || 0) + 1);
      });
      const meta = lerMeta();

      const textoTotal =
        hoje.total === 0
          ? '<b class="ph-zerado">Tudo em dia por hoje</b>'
          : '<b><span class="ph-num">' + hoje.total + "</span>" + (hoje.total === 1 ? " cartão para hoje" : " cartões para hoje") + "</b>";
      const streak =
        '<span class="ph-streak' + (m.streak === 0 ? " zero" : "") + '">' + icone("chama") +
        (m.streak === 1 ? "1 dia" : m.streak + " dias seguidos") + "</span>";

      painel.innerHTML =
        '<div class="ph-resumo' + (m.hoje >= meta ? " completo" : "") + '">' +
        '<div class="ph-meta"><svg class="ph-anel" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42"/>' +
        '<circle class="ph-anel-fill" cx="50" cy="50" r="42" style="stroke-dashoffset:' + C * (1 - Math.min(m.hoje / meta, 1)) + '"/></svg>' +
        '<p class="ph-sub"><b>' + m.hoje + "</b><span> de " + meta + "</span><small> respondidos hoje</small></p></div>" +
        '<div class="ph-topo">' + textoTotal + streak + "</div>" +
        '<button type="button" class="ph-estudar"' + (hoje.total === 0 ? " disabled" : "") + ">" +
        '<svg class="ico"><use href="#i-play"/></svg>Estudar tudo</button>' +
        "</div>";

      const nv = calcularNivel(m.total);
      progresso.querySelector(".ph-tira").innerHTML = celulas(porDia, DIAS_TIRA, "ph-dia");
      progresso.querySelector(".ph-mapa").innerHTML = celulas(porDia, DIAS_MAPA, "ph-dia");
      progresso.querySelector(".pg-numeros").innerHTML =
        '<div class="pg-num"><b>Nível ' + nv.n + '</b><div class="pg-barra"><i style="width:' + nv.pct + '%"></i></div><span>faltam ' + nv.faltam + "</span></div>" +
        '<div class="pg-num"><b>' + m.maior + "</b><span>melhor sequência (dias)</span></div>" +
        '<div class="pg-num"><b>' + m.total + "</b><span>respostas no total</span></div>" +
        '<div class="pg-num"><b id="est-hoje">0</b><span>cartões estudados hoje</span></div>';
      desenharSelos(m);
      desenharEstatisticas(dados.revisoes || []);

      painel.querySelector(".ph-estudar").addEventListener("click", () => {
        iniciarEstudo(TODOS_DECKS, "inicio");
      });
      painel.classList.remove("oculto");
      progresso.classList.remove("oculto");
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
