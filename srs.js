const MIN = 60 * 1000;
// Limites diários (guardados em Ajustes). Padrão: 20 novos e 200 revisões.
function lerLimites() {
  const ler = (chave, padrao) => {
    const v = localStorage.getItem(chave);
    return v === null ? padrao : Number(v);
  };
  return { novos: ler("limiteNovos", 20), revisoes: ler("limiteRevisoes", 200) };
}

// Meta de respostas por dia (Ajustes). Padrão: 20
const META_MAX = 1000;
const metaValida = (v) => Number.isInteger(v) && v >= 1 && v <= META_MAX;
function lerMeta() {
  const v = Number(localStorage.getItem("metaDia"));
  return metaValida(v) ? v : 20;
}

// Meia-noite de hoje + n dias
function somarDias(ts, n) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return d.getTime();
}

// Cartões criados antes desta etapa não têm estado: contam como "novo"
function estadoDoCard(card) {
  return card.estado || "novo";
}
// Lê as tags do cartão, esteja ela guardada como lista ou como texto
function tagsDoCard(card) {
  let t = card.tags;
  if (typeof t === "string") t = t.split(/[,;\s]+/);
  if (!Array.isArray(t)) return [];
  return t
    .map((x) => String(x).trim().replace(/^#/, "").toLowerCase())
    .filter(Boolean);
}

// filtro: { tipo: "todos" | "errados" | "tag", tag: "cardio" }
// Cartão suspenso fica fora de todas as filas e contadores
function filtrarCards(cards, filtro) {
  cards = cards.filter((c) => !c.suspenso);
  if (!filtro || filtro.tipo === "todos") return cards;

  if (filtro.tipo === "errados") {
    return cards.filter((c) => (c.erros ?? 0) > 0);
  }

  if (filtro.tipo === "tag") {
    const alvo = String(filtro.tag || "").trim().replace(/^#/, "").toLowerCase();
    return cards.filter((c) => tagsDoCard(c).includes(alvo));
  }

  return cards;
}
// Monta a fila de estudo: o que está vencido, depois os novos,
// respeitando o que ainda sobra do limite de hoje
function montarFila(cards, feitos = { novos: 0, revisoes: 0 }, agora = Date.now(), filtro = null) {
  cards = filtrarCards(cards, filtro);
  const lim = lerLimites();
  const vagasNovos = Math.max(0, lim.novos - feitos.novos);
  const vagasRev = Math.max(0, lim.revisoes - feitos.revisoes);
  const amanha = somarDias(agora, 1);

  const aprendendo = cards.filter(
    (c) => estadoDoCard(c) === "aprendendo" && c.proxima <= agora
  );

  const revisoes = cards
    .filter((c) => estadoDoCard(c) === "revisao" && c.proxima < amanha)
    .sort((a, b) => a.proxima - b.proxima)
    .slice(0, vagasRev);

  const novos = cards
    .filter((c) => estadoDoCard(c) === "novo")
    .sort((a, b) => a.criadoEm - b.criadoEm)
    .slice(0, vagasNovos);

  const pendentes = [...aprendendo, ...revisoes].sort((a, b) => a.proxima - b.proxima);
  return [...pendentes, ...novos];
}

// Intercalação ligada por padrão (Ajustes)
const intercalarLigado = () => localStorage.getItem("intercalar") !== "0";

// Espalha decks e tags pela lista. O i-ésimo cartão de um grupo de N, em uma lista de T, tem
// lugar ideal perto de i * T / N; sai sempre o cartão mais atrasado em relação ao ideal do
// seu deck e das suas tags, com desconto para quem repete o grupo do cartão anterior.
// No empate vale a ordem original. Só muda a ordem. anterior = cartão que vem antes da lista.
function intercalar(cards, anterior = null) {
  const gruposDe = (c) => ["d:" + c.deckId, ...new Set(tagsDoCard(c).map((t) => "t:" + t))];
  const grupos = new Map(); // "d:deck" ou "t:tag" -> { qtd, ideal }
  const montes = new Map(); // cartões com o mesmo deck e as mesmas tags, na ordem original
  cards.forEach((card, i) => {
    const chaves = gruposDe(card);
    chaves.forEach((g) => grupos.set(g, { qtd: (grupos.get(g)?.qtd || 0) + 1 }));
    const chave = [...chaves].sort().join(" ");
    if (!montes.has(chave)) montes.set(chave, { chaves, itens: [] });
    montes.get(chave).itens.push({ card, i });
  });
  // Ponto de partida diferente para cada grupo (o maior na frente): com todos no mesmo ponto,
  // os grupos pequenos sairiam juntos e deixariam uma sequência longa do maior.
  for (const tipo of ["d:", "t:"]) {
    [...grupos]
      .filter(([k]) => k.startsWith(tipo))
      .sort(([, a], [, b]) => b.qtd - a.qtd)
      .forEach(([, g], i) => (g.ideal = (cards.length / g.qtd) * ((i * 0.618034) % 1)));
  }

  const saida = [];
  let ultimos = anterior ? gruposDe(anterior) : [];
  for (let pos = 0; pos < cards.length; pos++) {
    const quando = (g) => grupos.get(g).ideal + (ultimos.includes(g) ? 2 : 0); // 2 posições
    let melhor = null;
    let menor = Infinity;
    for (const m of montes.values()) {
      if (m.itens.length === 0) continue;
      const [deck, ...tags] = m.chaves;
      // sem tag = nem adiantado nem atrasado
      const valor = quando(deck) + (tags.length ? tags.reduce((s, t) => s + quando(t), 0) / tags.length : pos);
      const empate = Math.abs(valor - menor) < 1e-9;
      if (empate ? m.itens[0].i < melhor.itens[0].i : valor < menor) {
        melhor = m;
        menor = valor;
      }
    }
    saida.push(melhor.itens.shift().card);
    melhor.chaves.forEach((g) => (grupos.get(g).ideal += cards.length / grupos.get(g).qtd));
    ultimos = melhor.chaves;
  }
  return saida;
}

// Ordem da sessão. pendentes e novos já chegam ordenados e cortados pelos limites diários.
function ordenarFila(pendentes, novos) {
  if (!intercalarLigado()) return [...pendentes, ...novos];
  // "aprendendo" vencido vai na frente: a intercalação nunca atrasa os passos curtos
  const fila = pendentes.filter((c) => estadoDoCard(c) === "aprendendo");
  const revisoes = pendentes.filter((c) => estadoDoCard(c) !== "aprendendo");
  fila.push(...intercalar(revisoes, fila.at(-1)));
  fila.push(...intercalar(novos, fila.at(-1)));
  return fila;
}

// nota: 0 = Errei, 1 = Difícil, 2 = Bom, 3 = Fácil
// Devolve uma CÓPIA do cartão com o novo agendamento
function calcularRevisao(card, nota, agora = Date.now()) {
  const estado = estadoDoCard(card);
  let facilidade = card.facilidade ?? 2.5;
  let intervalo = card.intervalo ?? 0;
  let erros = card.erros ?? 0;
  let novoEstado;
  let proxima;

  if (estado === "revisao") {
    if (nota === 0) {
      facilidade = Math.max(1.3, facilidade - 0.2);
      erros += 1;
      intervalo = 0;
      novoEstado = "aprendendo";
      proxima = agora + 1 * MIN;
    } else {
      if (nota === 1) {
        intervalo = Math.max(intervalo + 1, Math.round(intervalo * 1.2));
        facilidade = Math.max(1.3, facilidade - 0.15);
      } else if (nota === 2) {
        intervalo = Math.max(intervalo + 1, Math.round(intervalo * facilidade));
            } else {
        const bom = Math.max(intervalo + 1, Math.round(intervalo * facilidade));
        intervalo = Math.max(bom + 1, Math.round(intervalo * facilidade * 1.3));
        facilidade += 0.15;
      }
      novoEstado = "revisao";
      proxima = somarDias(agora, intervalo);
    }
  } else {
    // cartão novo ou ainda aprendendo
    if (nota === 0) {
      novoEstado = "aprendendo";
      proxima = agora + 1 * MIN;
    } else if (nota === 1) {
      novoEstado = "aprendendo";
      proxima = agora + 5 * MIN;
    } else {
      novoEstado = "revisao";
      intervalo = nota === 2 ? 1 : 4;
      proxima = somarDias(agora, intervalo);
    }
  }

  return {
    ...card,
    estado: novoEstado,
    facilidade,
    intervalo,
    erros,
    proxima,
    ultimaRevisao: agora,
  };
}

// Tudo que uma resposta muda no cartão (é o que o "Desfazer" devolve)
const CAMPOS_SRS = ["estado", "facilidade", "intervalo", "erros", "proxima", "ultimaRevisao"];

// Texto que aparece embaixo de cada botão (ex.: "10 min", "4 d")
function textoPrevia(card, nota) {
  const agora = Date.now();
  const r = calcularRevisao(card, nota, agora);

  if (r.estado === "aprendendo") {
    return Math.max(1, Math.round((r.proxima - agora) / MIN)) + " min";
  }

  const d = r.intervalo;
  if (d < 30) return d + " d";
  if (d < 365) {
    const m = Math.round(d / 30);
    return m + (m === 1 ? " mês" : " meses");
  }
  return (d / 365).toFixed(1).replace(".", ",") + " anos";
}

// Conta o que está pendente hoje, no mesmo critério de montarFila
function contarPendentes(cards, feitos = { novos: 0, revisoes: 0 }, agora = Date.now(), filtro = null) {
  cards = filtrarCards(cards, filtro);
  const lim = lerLimites();
  const amanha = somarDias(agora, 1);
  let novos = 0;
  let aprender = 0;
  let revisar = 0;

  for (const c of cards) {
    const e = estadoDoCard(c);
    if (e === "novo") novos++;
    else if (e === "aprendendo") {
      if (c.proxima <= agora) aprender++;
    } else if (c.proxima < amanha) {
      revisar++;
    }
  }

  return {
    novos: Math.min(novos, Math.max(0, lim.novos - feitos.novos)),
    aprender: aprender,
    revisar: Math.min(revisar, Math.max(0, lim.revisoes - feitos.revisoes)),
  };
}
