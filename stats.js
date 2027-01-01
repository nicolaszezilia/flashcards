// stats.js — Fase 2, Etapa 6: estatísticas simples
(function () {
  document.getElementById("estatisticas").innerHTML = `
    <div class="est-topo"><h3>Estatísticas</h3>
      <div class="est-periodo">
        <button type="button" id="est-7" class="est-ativo">7 dias</button>
        <button type="button" id="est-30">30 dias</button>
      </div></div>
    <div class="est-grafico" id="est-grafico"></div>
    <div class="est-resumo" id="est-resumo"></div>`;

  const $ = (id) => document.getElementById(id);
  let todas = [];   // todo o histórico de revisões
  let periodo = 7;  // 7 ou 30 dias

  // ---------- Datas ----------
  // "2026-11-22" no horário do aparelho
  function chaveDia(ts) {
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }

  // Meio-dia de n dias atrás (meio-dia evita problemas de horário de verão)
  function diasAtras(n) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - n);
    return d;
  }

  // ---------- Cálculo e desenho ----------
  function desenhar() {
    // Quais cartões diferentes foram estudados em cada dia
    const porDia = {};
    for (const r of todas) {
      const k = chaveDia(r.quando);
      if (!porDia[k]) porDia[k] = new Set();
      porDia[k].add(r.cardId);
    }
    const hoje = porDia[chaveDia(Date.now())];
    $("est-hoje").textContent = hoje ? hoje.size : 0;

    // Dias do período, do mais antigo ao de hoje
    const lista = [];
    for (let j = periodo - 1; j >= 0; j--) {
      const d = diasAtras(j);
      const k = chaveDia(d.getTime());
      lista.push({ d, qtd: porDia[k] ? porDia[k].size : 0 });
    }

    // Gráfico de barras (números e dias da semana só no de 7 dias)
    const maximo = Math.max(1, ...lista.map((x) => x.qtd));
    const semana = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
    $("est-grafico").innerHTML = lista
      .map((x) => {
        const altura = Math.max(2, Math.round((x.qtd / maximo) * 100));
        const rotulos = periodo <= 7;
        return '<div class="est-col" title="' + x.d.toLocaleDateString("pt-BR") + ": " + x.qtd + '">' +
          (rotulos ? "<span>" + x.qtd + "</span>" : "") +
          '<div class="est-trilho"><div class="est-barra' + (x.qtd ? "" : " est-vazia") + '" style="height:' + altura + '%"></div></div>' +
          (rotulos ? "<span>" + semana[x.d.getDay()] + "</span>" : "") + "</div>";
      })
      .join("");

    // Resumo do período
    if (todas.length === 0) {
      $("est-resumo").textContent = "Ainda não há revisões registradas. Estude alguns cartões e volte aqui.";
      return;
    }

    const inicio = new Date(lista[0].d);
    inicio.setHours(0, 0, 0, 0);
    let respostas = 0, acertos = 0;
    for (const r of todas) {
      if (r.quando >= inicio.getTime()) {
        respostas++;
        if (r.nota !== 0) acertos++;
      }
    }

    const total = lista.reduce((soma, x) => soma + x.qtd, 0);
    const media = (total / periodo).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    const dd = (d) => String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0");
    const taxa = respostas ? Math.round((acertos / respostas) * 100) + "%" : "—";

    $("est-resumo").innerHTML =
      "Período: " + dd(lista[0].d) + " a " + dd(lista[lista.length - 1].d) + "<br>" +
      "Cartões estudados: <b>" + total + "</b> (média de " + media + " por dia)<br>" +
      "Respostas: <b>" + respostas + "</b> · Taxa de acerto: <b>" + taxa + "</b>";
  }

  window.desenharEstatisticas = function (revisoes) {
    todas = revisoes;
    desenhar();
  };

  function escolherPeriodo(dias) {
    periodo = dias;
    $("est-7").classList.toggle("est-ativo", dias === 7);
    $("est-30").classList.toggle("est-ativo", dias === 30);
    desenhar();
  }

  $("est-7").addEventListener("click", () => escolherPeriodo(7));
  $("est-30").addEventListener("click", () => escolherPeriodo(30));

  // Botão em Ajustes: abre a seção Progresso na tela de decks
  const ancora = document.getElementById("btn-exportar-anki") || document.getElementById("btn-importar");
  const botao = document.createElement("button");
  botao.id = "btn-estatisticas";
  botao.className = ancora.className;
  botao.textContent = "Progresso";
  botao.addEventListener("click", () => {
    document.getElementById("progresso").open = true;
    mostrarTela("decks");
    renderizarDecks();
    window.scrollTo(0, 0);
  });
  ancora.after(botao);
})();
