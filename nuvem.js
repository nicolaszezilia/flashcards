import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  query,
  where,
  onSnapshot,
  writeBatch,
  setDoc,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
  Timestamp,
  getDocsFromServer,
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";

let bd = null;
let uid = null;
let desligadores = [];
let iniciando = false;
let ultimoPedido = null; // { app, user } para tentar de novo quando a internet voltar
let erroOuvir = false;

const colecao = (nome) => collection(bd, "usuarios", uid, nome);
const ref = (nome, id) => doc(bd, "usuarios", uid, nome, String(id));
const aviso = (e) => console.warn("Sincronização:", e);

function diaDe(ts = Date.now()) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

function comTimeout(promessa, ms) {
  return Promise.race([
    promessa,
    new Promise((_, rejeitar) =>
      setTimeout(() => rejeitar(new Error("A conexão demorou demais. Tente de novo.")), ms)
    ),
  ]);
}

function criarBanco(app) {
  try {
    // Guarda uma fila no aparelho: alterações feitas offline são enviadas depois
    return initializeFirestore(app, {
      ignoreUndefinedProperties: true,
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    });
  } catch (e) {
    aviso(e);
    return getFirestore(app);
  }
}

const escritaDesfeita = (rev) => [
  ref("revisoes", diaDe(rev.quando)),
  { itens: arrayRemove(rev), apagadas: arrayUnion(rev.id), atualizadoEm: Date.now(), sv: serverTimestamp() },
  { merge: true },
];

// ---------- Usado pelo db.js a cada alteração ----------
window.nuvem = {
  pronta: false,
  ligando: false, // enquanto envia o que estava parado, não dá para desfazer resposta

  salvar(nome, obj) {
    setDoc(ref(nome, obj.id), { ...obj, sv: serverTimestamp() }).catch(aviso);
  },

  // Em vez de apagar de vez, deixa uma "marca de apagado" para o outro aparelho saber
  apagar(nome, id) {
    setDoc(ref(nome, id), {
      id, apagado: true, atualizadoEm: Date.now(), sv: serverTimestamp(),
    }).catch(aviso);
  },

  apagarDeck(id, idsCards) {
    const agora = Date.now();
    const itens = [["decks", id], ...idsCards.map((c) => ["cards", c])];
    for (let i = 0; i < itens.length; i += 400) {
      const lote = writeBatch(bd);
      itens.slice(i, i + 400).forEach(([nome, x]) =>
        lote.set(ref(nome, x), { id: x, apagado: true, atualizadoEm: agora, sv: serverTimestamp() })
      );
      lote.commit().catch(aviso);
    }
  },

  // As revisões ficam agrupadas por dia (1 documento por dia)
  salvarRevisao(rev) {
    setDoc(
      ref("revisoes", diaDe(rev.quando)),
      { itens: arrayUnion(rev), atualizadoEm: Date.now(), sv: serverTimestamp() },
      { merge: true }
    ).catch(aviso);
  },

  // Cartão e revisão vão no mesmo lote ("tudo ou nada"). O número da revisão fica em
  // "apagadas" para o aparelho que já a recebeu também tirar a cópia dele.
  desfazerResposta(card, rev) {
    const lote = writeBatch(bd);
    lote.set(ref("cards", card.id), { ...card, sv: serverTimestamp() });
    lote.set(...escritaDesfeita(rev));
    lote.commit().catch(aviso);
  },

    salvarVarios(cards) {
    for (let i = 0; i < cards.length; i += 5) {
      const lote = writeBatch(bd);
      cards.slice(i, i + 5).forEach((c) =>
        lote.set(ref("cards", c.id), { ...c, sv: serverTimestamp() })
      );
      lote.commit().catch(aviso);
    }
  },
};

// ---------- Texto de estado em Ajustes ----------
function status() {
  const el = document.getElementById("sync-status");
  if (!el) return;
  if (!window.nuvem.pronta) el.textContent = "";
  else if (erroOuvir) el.textContent = "Erro ao receber dados da conta. Feche e abra o app.";
  else if (navigator.onLine) el.textContent = "Sincronização ligada ✓";
  else el.textContent = "Sem internet: as alterações serão enviadas depois.";
}
window.addEventListener("online", () => {
  status();
  // Se não deu para ligar (ex.: abriu sem internet na primeira vez), tenta de novo
  if (ultimoPedido && !window.nuvem.pronta) iniciarNuvem(ultimoPedido.app, ultimoPedido.user);
});
window.addEventListener("offline", status);

// ---------- Janelinha da primeira sincronização ----------
function painel(html) {
  let caixa = document.getElementById("tela-sync");
  if (!caixa) {
    caixa = document.createElement("div");
    caixa.id = "tela-sync";
    document.body.appendChild(caixa);
  }
  caixa.innerHTML = '<div class="sync-cartao">' + html + "</div>";
  return caixa;
}
function fecharPainel() {
  const caixa = document.getElementById("tela-sync");
  if (caixa) caixa.remove();
}

function perguntarModo(local, nuvemDecks) {
  return new Promise((resolve) => {
    const caixa = painel(
      "<h2>Primeira sincronização</h2>" +
      "<p>Este aparelho tem <b>" + local.decks.length + "</b> deck(s) e <b>" +
      local.cards.length + "</b> cartão(ões).</p>" +
      "<p>Sua conta na nuvem já tem <b>" + nuvemDecks + "</b> deck(s).</p>" +
      "<p>Se os decks daqui são os mesmos que já estão na conta, escolha a segunda opção " +
      "para não duplicar.</p>" +
      '<button id="sync-enviar">Enviar os dados deste aparelho para a conta</button>' +
      '<button id="sync-nuvem" class="perigo">Usar só os dados da conta (apaga os deste aparelho)</button>'
    );
    caixa.querySelector("#sync-enviar").addEventListener("click", () => resolve("enviar"));
    caixa.querySelector("#sync-nuvem").addEventListener("click", async () => {
      if (await confirmar("Usar só os dados da conta", "Isso APAGA os decks e cartões deste aparelho e traz os da conta. Continuar?", "Continuar")) {
        resolve("nuvem");
      }
    });
  });
}

// ---------- Envia tudo que está neste aparelho ----------
async function enviarTudoDesteAparelho() {
  const dados = await exportarTudo();
  const agora = Date.now();
  const antigo = (id) => id < 1e14; // ids da época 1, 2, 3...

  const mapaDeck = new Map();
  const mapaCard = new Map();

  const decks = dados.decks.map((d) => {
    const id = antigo(d.id) ? novoId() : d.id;
    mapaDeck.set(d.id, id);
    return { ...d, id, atualizadoEm: d.atualizadoEm ?? agora };
  });
    decks.forEach((d) => {
    if (d.parentId != null) d.parentId = mapaDeck.get(d.parentId) ?? d.parentId;
  });
  const cards = dados.cards.map((c) => {
    const id = antigo(c.id) ? novoId() : c.id;
    mapaCard.set(c.id, id);
    return {
      ...c, id,
      deckId: mapaDeck.get(c.deckId) ?? c.deckId,
      atualizadoEm: c.atualizadoEm ?? agora,
    };
  });
  const revisoes = (dados.revisoes || []).map((r) => ({
    ...r,
    id: antigo(r.id) ? novoId() : r.id,
    cardId: mapaCard.get(r.cardId) ?? r.cardId,
    deckId: mapaDeck.get(r.deckId) ?? r.deckId,
  }));

  // Primeiro renumera aqui no aparelho ("tudo ou nada")
  await substituirTudo({ decks, cards, revisoes });

  // Depois sobe para a nuvem, aos poucos
  const itens = [...decks.map((d) => ["decks", d]), ...cards.map((c) => ["cards", c])];
  let feitos = 0;
  for (let i = 0; i < itens.length; i += 25) {
    const lote = writeBatch(bd);
    itens.slice(i, i + 25).forEach(([nome, x]) =>
      lote.set(ref(nome, x.id), { ...x, sv: serverTimestamp() })
    );
    await comTimeout(lote.commit(), 90000);
    feitos += Math.min(25, itens.length - i);
    painel("<h2>Enviando…</h2><p>" + feitos + " de " + itens.length + " itens</p>");
  }

  const porDia = new Map();
  revisoes.forEach((r) => {
    const k = diaDe(r.quando);
    if (!porDia.has(k)) porDia.set(k, []);
    porDia.get(k).push(r);
  });
  const dias = [...porDia.entries()];
  for (let i = 0; i < dias.length; i += 20) {
    const lote = writeBatch(bd);
    dias.slice(i, i + 20).forEach(([dia, lista]) =>
      lote.set(
        ref("revisoes", dia),
        { itens: arrayUnion(...lista), atualizadoEm: agora, sv: serverTimestamp() },
        { merge: true }
      )
    );
    await comTimeout(lote.commit(), 90000);
  }
}

async function primeiraSincronizacao() {
  if (!navigator.onLine) {
    throw new Error("Conecte-se à internet para a primeira sincronização.");
  }
  painel("<h2>Verificando sua conta…</h2>");
  try {
    const local = await exportarTudo();
    const snap = await comTimeout(getDocsFromServer(query(colecao("decks"))), 30000);
    const nuvemDecks = snap.docs.filter((d) => !d.data().apagado).length;

    let modo;
    if (local.decks.length === 0) modo = "nuvem";
    else if (nuvemDecks === 0) modo = "enviar";
    else modo = await perguntarModo(local, nuvemDecks);

    if (modo === "enviar") {
      await enviarTudoDesteAparelho();
    } else {
      painel("<h2>Baixando seus dados…</h2>");
      await substituirTudo({ decks: [], cards: [], revisoes: [] });
    }
  } finally {
    fecharPainel();
  }
}

// ---------- Envia o que mudou enquanto a sincronização estava desligada ----------
async function enviarPendentes() {
  const p = await lerPendentes();
  const agora = Date.now();
  const escritas = [];
  ["decks", "cards"].forEach((nome) => {
    if (!p[nome]) return;
    p[nome].existem.forEach((x) => escritas.push([ref(nome, x.id), { ...x, sv: serverTimestamp() }]));
    p[nome].apagados.forEach((id) =>
      escritas.push([ref(nome, id), { id, apagado: true, atualizadoEm: agora, sv: serverTimestamp() }])
    );
  });
  const porDia = new Map();
  ((p.revisoes && p.revisoes.existem) || []).forEach((r) => {
    const k = diaDe(r.quando);
    if (!porDia.has(k)) porDia.set(k, []);
    porDia.get(k).push(r);
  });
  porDia.forEach((lista, dia) =>
    escritas.push([
      ref("revisoes", dia),
      { itens: arrayUnion(...lista), atualizadoEm: agora, sv: serverTimestamp() },
      { merge: true },
    ])
  );
  p.desfeitas.forEach((rev) => escritas.push(escritaDesfeita(rev)));

  // O Firestore guarda os lotes no aparelho e envia quando houver internet
  for (let i = 0; i < escritas.length; i += 400) {
    const lote = writeBatch(bd);
    escritas.slice(i, i + 400).forEach(([r, dados, opcoes]) =>
      opcoes ? lote.set(r, dados, opcoes) : lote.set(r, dados)
    );
    lote.commit().catch(aviso);
  }
  limparFila(p.chaves);
}

// ---------- Recebe alterações do outro aparelho ----------
const chaveEstado = () => "sync:" + uid;

function lerEstado() {
  try {
    return JSON.parse(localStorage.getItem(chaveEstado()) || "null");
  } catch (e) {
    return null;
  }
}
function guardarDesde(nome, valor) {
  const estado = lerEstado() || { decks: 0, cards: 0, revisoes: 0 };
  if (valor > (estado[nome] || 0)) {
    estado[nome] = valor;
    localStorage.setItem(chaveEstado(), JSON.stringify(estado));
  }
}

function desligar() {
  desligadores.forEach((f) => f());
  desligadores = [];
}

function ouvir(estado) {
  desligar();
  erroOuvir = false;
  ["decks", "cards", "revisoes"].forEach((nome) => {
    const desde = Timestamp.fromMillis(estado[nome] || 0);
    const q = query(colecao(nome), where("sv", ">", desde));
    let fila = Promise.resolve(); // processa um retrato por vez, na ordem de chegada

    const processar = async (snap) => {
      let mudou = false;
      let falhou = false;
      for (const c of snap.docChanges()) {
        if (c.type === "removed" || c.doc.metadata.hasPendingWrites) continue;
        const dados = c.doc.data();
        if (!dados.sv) continue;
        try {
          await aplicarRemoto(nome, dados);
          mudou = true;
        } catch (e) {
          falhou = true;
          aviso(e);
        }
      }
      // Só avança o marcador com um retrato confirmado pelo servidor. O primeiro retrato
      // vem do cache do aparelho, que tem as próprias alterações (mais novas) mas não as
      // do outro aparelho: avançar ali fazia perder de vez o que o outro enviou.
      if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites && !falhou) {
        let maior = 0;
        snap.docs.forEach((d) => {
          const sv = d.get("sv");
          if (sv && sv.toMillis) maior = Math.max(maior, sv.toMillis());
        });
        if (maior) guardarDesde(nome, maior - 1000);
      }
      if (mudou && window.atualizarTela) window.atualizarTela();
    };

    desligadores.push(
      onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snap) => {
          fila = fila.then(() => processar(snap)).catch(aviso);
        },
        (e) => {
          aviso(e);
          erroOuvir = true;
          status();
        }
      )
    );
  });
}

// ---------- Liga e desliga (chamados pelo auth.js) ----------
export async function iniciarNuvem(app, user) {
  ultimoPedido = { app, user };
  if (iniciando || (uid === user.uid && window.nuvem.pronta)) return;
  iniciando = window.nuvem.ligando = true;
  try {
    uid = user.uid;
    if (!bd) bd = criarBanco(app);

    let estado = lerEstado();
    if (!estado) {
      await primeiraSincronizacao();
      limparFila(); // já foi tudo enviado (ou trocado pelos dados da conta)
      estado = { decks: 0, cards: 0, revisoes: 0 };
      localStorage.setItem(chaveEstado(), JSON.stringify(estado));
    }

    // Uma vez por aparelho: relê as revisões, porque a versão anterior do app ignorava "apagadas"
    if (!estado.leuApagadas) {
      estado.revisoes = 0;
      estado.leuApagadas = true;
      localStorage.setItem(chaveEstado(), JSON.stringify(estado));
    }

    // Primeiro manda o que ficou parado neste aparelho, depois começa a ouvir
    await enviarPendentes();
    window.nuvem.pronta = true;
    status();
    ouvir(estado);
    if (window.atualizarTela) window.atualizarTela();
  } catch (e) {
    aviso(e);
    window.nuvem.pronta = false;
    status();
    avisar(
      "Não consegui ligar a sincronização: " + (e.message || e) +
      "\n\nO app continua funcionando neste aparelho. Tente de novo ao reabrir, com internet.",
      true
    );
  } finally {
    iniciando = window.nuvem.ligando = false;
  }
}

export function pararNuvem() {
  ultimoPedido = null;
  desligar();
  uid = null;
  window.nuvem.pronta = false;
  status();
}
