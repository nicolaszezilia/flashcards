// limites.js — Ajustes de estudo: limites diários, meta do dia e intercalação
(function () {
  const caixa = document.createElement("div");
  caixa.className = "limites";
  caixa.innerHTML = `
    <h3>Limites diários (por deck)</h3>
    <label for="lim-novos">Cartões novos por dia</label>
    <input type="number" id="lim-novos" inputmode="numeric" min="0" max="9999">
    <label for="lim-rev">Revisões por dia</label>
    <input type="number" id="lim-rev" inputmode="numeric" min="0" max="9999">
    <h3 class="limites-outro">Meta diária</h3>
    <label for="meta-dia">Respostas por dia (de 1 a ${META_MAX})</label>
    <input type="number" id="meta-dia" inputmode="numeric" min="1" max="${META_MAX}" step="1">
    <h3 class="limites-outro">Ordem do estudo</h3>
    <label class="limites-opcao"><input type="checkbox" id="intercalar"> Intercalar decks e temas</label>`;

  const ancora = document.getElementById("btn-exportar-anki") || document.getElementById("btn-importar");
  ancora.after(caixa);

  const campoNovos = document.getElementById("lim-novos");
  const campoRev = document.getElementById("lim-rev");
  const atuais = lerLimites();
  campoNovos.value = atuais.novos;
  campoRev.value = atuais.revisoes;

  // Guarda ao terminar de digitar; valor inválido volta ao padrão
  function guardar(chave, campo, padrao) {
    campo.addEventListener("change", () => {
      let v = parseInt(campo.value, 10);
      if (isNaN(v) || v < 0) v = padrao;
      localStorage.setItem(chave, String(v));
      campo.value = v;
    });
  }
  guardar("limiteNovos", campoNovos, 20);
  guardar("limiteRevisoes", campoRev, 200);

  // Meta: só número inteiro de 1 a META_MAX; qualquer outra coisa mantém a que estava
  const campoMeta = document.getElementById("meta-dia");
  campoMeta.value = lerMeta();
  campoMeta.addEventListener("change", () => {
    const v = Number(campoMeta.value);
    if (metaValida(v)) localStorage.setItem("metaDia", String(v));
    campoMeta.value = lerMeta();
    atualizarGamificacao(); // o selo de meta fica nesta mesma tela
  });

  const campoIntercalar = document.getElementById("intercalar");
  campoIntercalar.checked = intercalarLigado();
  campoIntercalar.addEventListener("change", () => {
    localStorage.setItem("intercalar", campoIntercalar.checked ? "1" : "0");
  });
})();
