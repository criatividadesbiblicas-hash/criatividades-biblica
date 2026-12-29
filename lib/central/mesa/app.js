"use strict";
/* Mesa de Postagens · tela. Lê tudo de /central/mesa/api e grava cada ação lá. Nada aqui publica sozinho. */
const API = "/central/mesa/api";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (tag, attrs = {}, html = "") => { const e = document.createElement(tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (html) e.innerHTML = html; return e; };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => (typeof n === "number" ? n.toLocaleString("pt-BR") : "–");
const pct = (a, b) => (b ? Math.round(((a - b) / b) * 100) : 0);
const marcar = (grupo, botao) => grupo.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === botao));
const pressionado = (sel) => document.querySelector(`${sel} [aria-pressed="true"]`);

const SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const SEM_SEG = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
const NOME_REDE = { ig: "Instagram", tt: "TikTok", pin: "Pinterest" };
const HORAS = ["10h", "11h", "12h", "17h30", "18h", "20h"];
const dataUTC = (iso) => new Date(`${iso}T12:00:00Z`);
const somaDias = (iso, n) => new Date(dataUTC(iso).getTime() + n * 864e5).toISOString().slice(0, 10);
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const diaLegivel = (iso) => (iso ? `${SEM[dataUTC(iso).getUTCDay()]} ${ddmm(iso)}` : "");
const isoBR = (instante) => new Date(new Date(instante).getTime() - 3 * 3600e3).toISOString();
const listaRedes = (r = []) => { const n = r.map((x) => NOME_REDE[x] || x); return n.length > 1 ? `${n.slice(0, -1).join(", ")} e ${n.at(-1)}` : n[0] || ""; };

function regras(txt = "") {
  const tags = (txt.match(/#[\p{L}\p{N}_]+/gu) || []).length;
  return [
    [!/—/.test(txt), "Sem travessão"],
    [!/\b(verdade|é real|pequenos|plantar a semente)\b/i.test(txt), "Sem palavras proibidas (verdade, é real, pequenos...)"],
    [tags === 5, `Exatamente 5 hashtags (tem ${tags})`],
    [!/R\$\s?\d/.test(txt), "Sem preço no post"],
    [!/arca de no[eé]/i.test(txt), "Sem Arca de Noé"],
    [!/\ba Criatividades\b/i.test(txt), "\"O Criatividades Bíblicas\", no masculino"],
  ];
}
const legendaPassa = (t) => regras(t).every((r) => r[0]);
const regrasHtml = (t) => regras(t).map(([ok, r]) => `<li><span class="s ${ok ? "ok" : "no"}">${ok ? "✓" : "!"}</span>${esc(r)}</li>`).join("");

/* ---------- estado e conversa com o servidor ---------- */
let E = null;
// Aba aberta desde antes de uma mudança no ar: recarrega sozinha, uma vez por versão e nunca com texto pela metade.
const VERSAO = "__VERSAO__";
function paginaVelha(noAr) {
  if (!noAr || noAr === VERSAO) return false;
  if (gravando() || prova || $("#pronto").open || $("#zoom").open || $$("textarea, input[type=text]").some((t) => t.value.trim())) return false;
  try { if (sessionStorage.getItem("mesa-versao") === noAr) return false; sessionStorage.setItem("mesa-versao", noAr); } catch { return false; }
  location.reload();
  return true;
}
async function carregar() {
  try {
    const r = await fetch(API, { cache: "no-store" });
    if (r.status === 401) { location.href = "/central/entrar"; return; }
    const j = await r.json();
    if (!r.ok) throw new Error(j.erro || "Não consegui abrir a Mesa.");
    if (paginaVelha(j.versao)) return;
    E = j; render();
  } catch (e) {
    $("#carregando").textContent = e.message || "Não consegui abrir a Mesa. Tente de novo em instantes.";
  }
}
async function agir(acao, dados = {}) {
  const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ acao, ...dados }) });
  if (r.status === 401) { location.href = "/central/entrar"; throw new Error("Entre de novo."); }
  let j = {}; try { j = await r.json(); } catch { }
  if (!r.ok || j.erro) throw new Error(j.erro || "Não consegui salvar agora. Tente de novo.");
  if (j.estado) { E = j.estado; render(); }
  return j;
}
const digitando = () => { const a = document.activeElement; return a && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && a.type !== "range" && a.id !== "prova-dia")); };
setInterval(() => { if (!document.hidden && !digitando() && !gravando() && !$("#pronto").open && !$("#zoom").open) carregar(); }, 25000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && !digitando() && !gravando()) carregar(); });

const posts = () => E?.posts || [];
const postPorId = (id) => posts().find((p) => p.id === id);
const versaoAtual = (c) => c.versoes[c.versoes.length - 1];
const capaDe = (p) => (p.capa ? (p.capas || []).find((c) => c.letra === p.capa) : null);
const thumbDe = (p) => p.video?.poster || capaDe(p)?.url || (p.cards?.[0] ? versaoAtual(p.cards[0]).url : (p.capas?.[0]?.url || "/central-mesa/biblinho-lendo-biblia.webp"));
const ocupadoTexto = (p) => (E?.pcLigado ? "Claude fazendo o seu pedido (leva alguns minutos; a versão nova aparece aqui)" : "Pedido guardado, esperando o computador ligar (ou o vigia voltar)");
const ehTeste = (p) => p?.tipo === "teste";
const TAG_TESTE = '<span class="tag-teste">TESTE</span>';

/* filtro Tudo · Normais · Testes (lembrado neste aparelho) */
let filtro = "tudo";
try { filtro = localStorage.getItem("mesa-filtro") || "tudo"; } catch { }
const etiquetaDe = (p) => p?.etiqueta || "Conteúdo";
// item = { teste, etiqueta }. Testes têm filtro próprio; as etiquetas valem pros posts normais.
const passaFiltro = (x) => filtro === "tudo" || (filtro === "teste" ? !!x.teste : !x.teste && filtro === "tag:" + (x.etiqueta || "Conteúdo"));
const filtroDoPost = (p) => ({ teste: ehTeste(p), etiqueta: etiquetaDe(p) });
const prefixoTag = (et) => (et && et !== "Conteúdo" ? `${et.toUpperCase()} · ` : "");
// Cor por campanha (pedido de 18/12): o post inteiro fica da cor da campanha no calendário e na Sala.
// Planner rosinha, Conteúdo verde, Testes azul claro. Campanha nova pega uma das cores de reserva.
const COR_FIXA = { Planner: "#F9C6DC", "Conteúdo": "#BFEBCB", Testes: "#C9E9F6" };
const CORES_RESERVA = ["#FCDDB0", "#DCD3F5", "#F7E9A8", "#D5E3F7"];
const corEtiqueta = (et) => {
  et = et || "Conteúdo";
  if (COR_FIXA[et]) return COR_FIXA[et];
  const l = etiquetasExistentes().filter((e) => !COR_FIXA[e]);
  return CORES_RESERVA[Math.max(0, l.indexOf(et)) % CORES_RESERVA.length];
};
const corDoItem = (x) => corEtiqueta(x.teste ? "Testes" : x.etiqueta);
const campanhaDaIdeia = (i) => i?.etiqueta || (/planner/i.test(i?.titulo || "") ? "Planner" : /\bteste\b/i.test(i?.titulo || "") ? "Testes" : "Conteúdo");
const corDoPost = (p) => corEtiqueta(ehTeste(p) ? "Testes" : etiquetaDe(p));
function etiquetasExistentes() {
  const s = new Set(["Conteúdo"]);
  for (const p of posts()) if (!ehTeste(p)) s.add(etiquetaDe(p));
  return [...s].sort((a, b) => (a === "Conteúdo") - (b === "Conteúdo") || a.localeCompare(b));
}
function montarFiltros() {
  const ops = [["tudo", "Tudo"], ...etiquetasExistentes().map((e) => ["tag:" + e, e]), ["teste", "Testes"]];
  if (!ops.some(([v]) => v === filtro)) filtro = "tudo";
  $$(".filtro-tipo").forEach((g) => { g.innerHTML = ops.map(([v, r]) => { const c = v.startsWith("tag:") ? corEtiqueta(r) : v === "teste" ? corEtiqueta("Testes") : null; return `<button type="button" aria-pressed="${v === filtro}" data-filtro="${esc(v)}">${c ? `<i class="bolinha" style="background:${c}"></i>` : ""}${esc(r)}</button>`; }).join(""); });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-filtro]"); if (!b) return;
  filtro = b.dataset.filtro; try { localStorage.setItem("mesa-filtro", filtro); } catch { }
  render();
});

function render() {
  const rasc = {}; $$("textarea").forEach((t) => { if (t.id && t.value) rasc[t.id] = t.value; });
  $("#carregando").hidden = true; $("#principal").hidden = false;
  $("#data-hoje").textContent = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(dataUTC(E.hoje));
  const temFila = (E.pedidos || []).some((p) => ["novo", "com_claude"].includes(p.situacao) && p.tipo !== "agendar");
  $("#barra-pc").hidden = !(temFila && !E.pcLigado);
  $("#barra-pc-texto").textContent = "Seus pedidos estão guardados, esperando o computador: ele está desligado ou o vigia parou. Assim que voltar, o Claude faz.";
  montarFiltros();
  montarPainel(); montarMes(); montarSemana(); montarPrateleira(); montarSemanasPedido(); montarDias(); montarPedidos(); montarIdeias(); montarSala(); montarReels(); montarFeed(); contadores();
  $$("textarea").forEach((t) => { ligarVoz(t); if (rasc[t.id] && !t.value) t.value = rasc[t.id]; });
  if ($("#pronto").open && ppId) abrirPronto(ppId, true);
}
function contadores() {
  const n = (id, v) => { const b = $(id); b.textContent = v; b.hidden = !v; };
  n("#bolha-aprovar", posts().filter((p) => p.situacao === "aguardando" || (p.situacao === "pronto" && !p.dia)).length);
  n("#bolha-ideias", (E.ideias || []).filter((i) => i.situacao === "nova").length);
}

/* ---------- navegação ---------- */
const ABAS = ["painel", "calendario", "pedido", "aprovar", "reels", "feed"];
const hist = []; let pos = -1, pulo = false;
function mostrar() {
  let a = (location.hash || "#painel").slice(1).split("/")[0]; if (!ABAS.includes(a)) a = "painel";
  if (!pulo && hist[pos] !== a) { hist.splice(pos + 1); hist.push(a); pos = hist.length - 1; }
  pulo = false;
  ABAS.forEach((x) => { $("#tela-" + x).hidden = x !== a; });
  $$(".abas a").forEach((l) => { if (l.dataset.aba === a) l.setAttribute("aria-current", "page"); else l.removeAttribute("aria-current"); });
  $("#nav-voltar").disabled = pos <= 0; $("#nav-avancar").disabled = pos >= hist.length - 1;
  window.scrollTo(0, 0);
}
function pularPara(p) { if (p < 0 || p >= hist.length) return; pos = p; pulo = true; if (location.hash.slice(1) === hist[pos]) mostrar(); else location.hash = hist[pos]; }
$("#nav-voltar").addEventListener("click", () => pularPara(pos - 1));
$("#nav-avancar").addEventListener("click", () => pularPara(pos + 1));
addEventListener("hashchange", () => { mostrar(); if (location.hash === "#feed" && !gravando()) carregar(); }); // o Feed abre sempre com os aprovados de agora

/* ---------- painel ---------- */
const soma = (arr, i, j) => arr.slice(i, j).reduce((a, b) => a + b, 0);
function montarPainel() {
  const P = E.painel?.dados;
  if (!P) { $("#numeros").innerHTML = `<p class="mudo">Os números ainda não chegaram do computador.</p>`; return; }
  $("#painel-lido").textContent = `Números lidos do Instagram em ${new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(P.lido_em || E.painel.atualizado_em))}.`;
  const n = P.novos || [], al = P.alcance || [], L = n.length, d = P.dias || [];
  const novos7 = soma(n, L - 7, L), novosAnt = soma(n, L - 14, L - 7), alc7 = soma(al, L - 7, L), alcAnt = soma(al, L - 14, L - 7);
  const per = L >= 7 ? `${d[L - 7]} a ${d[L - 1]}` : "7 dias";
  const sinal = (v) => (v > 0 ? "+" : "") + v;
  const t7 = P.t7 || {};
  const itens = [
    ["n1", fmt(P.seguidores), "seguidores no Instagram", ""],
    ["n2", "+" + fmt(novos7), `seguidores novos (${per})`, `${sinal(pct(novos7, novosAnt))}% sobre a semana anterior (${fmt(novosAnt)})`],
    ["n3", fmt(alc7), `alcance somado dia a dia (${per})`, `${sinal(pct(alc7, alcAnt))}% sobre a semana anterior (${fmt(alcAnt)})`],
    ["n4", fmt(t7.saves), "salvamentos em 7 dias", `e ${fmt(t7.shares)} compartilhamentos`],
    ["n5", fmt(t7.total_interactions), "interações em 7 dias", "curtidas, comentários, salvos e envios"],
    ["n6", fmt(t7.profile_views), "visitas ao perfil em 7 dias", ""],
  ];
  $("#numeros").innerHTML = itens.map(([c, v, r, s]) => `<div class="numero ${c}"><b>${v}</b><span>${esc(r)}</span>${s ? `<small>${esc(s)}</small>` : ""}</div>`).join("");
  grafico("#graf-alcance", al, d, P.marcas || {}, "Pessoas alcançadas por dia");
  grafico("#graf-seg", n, d, P.marcas || {}, "Seguidores novos por dia");
  $("#chip-mediana").textContent = P.mediana ? `mediana do feed: ${fmt(P.mediana)}` : "";
  const top = P.top || [], max = top[0]?.alcance || 1;
  $("#top-posts").innerHTML = top.map((t) => `<div class="top-linha"><span style="min-width:0"><b>${esc(t.titulo)}</b> <small>(${esc(t.quando)})</small><br><small>${fmt(t.alcance)} pessoas${P.mediana ? ` · ${(t.alcance / P.mediana).toFixed(1).replace(".", ",")}x a mediana` : ""}</small></span><span class="barra" aria-hidden="true"><i style="width:${Math.round((t.alcance / max) * 100)}%"></i></span></div>`).join("") || `<p class="mudo">Sem posts nos últimos 30 dias.</p>`;
  montarAnalista(P.analista);
  montarPlacar();
}
function montarPlacar() {
  const grupos = {};
  for (const p of posts().filter(ehTeste)) (grupos[p.grupo] ||= {})[p.gancho] = p;
  const v = (x) => x?.resultado?.views ?? null;
  const linhas = Object.values(grupos).sort((a, b) => ((b.A || b.B).dia || "").localeCompare((a.A || a.B).dia || "")).map((ab) => {
    const base = ab.A || ab.B, tema = base.titulo.split(" · ")[0];
    const ganhou = v(ab.A) != null && v(ab.B) != null && v(ab.A) !== v(ab.B) ? (v(ab.A) > v(ab.B) ? "A" : "B") : null;
    const lado = (k) => {
      const x = ab[k]; if (!x) return "";
      const txt = x.situacao === "publicado" ? (v(x) != null ? `${fmt(v(x))} views` : "sem número ainda") : x.situacao === "segurado" ? "não saiu" : x.situacao === "aguardando" ? "esperando você" : "na fila";
      return `<button type="button" data-pronto="${x.id}" class="${ganhou === k ? "ganhou" : ""}" aria-label="Ver o gancho ${k} de ${esc(tema)}">${k}: ${txt}</button>`;
    };
    return `<div class="placar-linha"><span style="min-width:0"><b>${esc(tema)}</b><br><span class="mudo">${diaLegivel(base.dia)}${ganhou ? ` · gancho ${ganhou} na frente` : ""}</span></span><span class="placar-ab">${lado("A")}${lado("B")}</span></div>`;
  });
  $("#placar-testes").innerHTML = linhas.join("") || `<p class="mudo">Nenhum reel de teste ainda.</p>`;
}
function grafico(alvo, dados, dias, marcas, rotulo) {
  if (!dados.length) { $(alvo).innerHTML = ""; return; }
  const W = 680, H = 210, ml = 40, mr = 8, mt = 16, mb = 34, n = dados.length;
  const max = Math.max(...dados, 1), passo = max > 1000 ? 1000 : max > 40 ? 10 : 5, topo = Math.ceil(max / passo) * passo;
  const bw = (W - ml - mr) / n, y = (v) => mt + (H - mt - mb) * (1 - v / topo);
  let s = `<svg class="grafico" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(rotulo)}">`;
  const linhas = max > 1000 ? [0, 1000, 2000, topo].filter((v, i, a) => a.indexOf(v) === i && v <= topo) : [0, topo / 2, topo];
  linhas.forEach((v) => { s += `<line x1="${ml}" x2="${W - mr}" y1="${y(v)}" y2="${y(v)}" stroke="#1D1A4F" stroke-opacity=".12" stroke-width="1.5"/><text x="${ml - 6}" y="${y(v) + 4}" font-size="11" text-anchor="end">${fmt(v)}</text>`; });
  dados.forEach((v, i) => {
    const x = ml + i * bw + 2, h = H - mt - mb - (y(v) - mt);
    s += `<rect x="${x}" y="${y(v)}" width="${bw - 4}" height="${Math.max(h, 1)}" rx="3" fill="${i >= n - 7 ? "#FFC531" : "#90D8E4"}" stroke="#1D1A4F" stroke-width="1.5"><title>${esc(dias[i])}: ${fmt(v)}</title></rect>`;
    const m = marcas[dias[i]];
    if (m) s += `<circle cx="${x + (bw - 4) / 2}" cy="${y(v) - 8}" r="4.5" fill="#F06060" stroke="#1D1A4F" stroke-width="1.5"/><text x="${Math.min(Math.max(x + (bw - 4) / 2, ml + 40), W - mr - 50)}" y="${y(v) - 16}" font-size="11" text-anchor="middle">${esc(m)}</text>`;
    if (i % 7 === 0 || i === n - 1) s += `<text x="${x + (bw - 4) / 2}" y="${H - mb + 16}" font-size="11" text-anchor="middle">${esc(dias[i])}</text>`;
  });
  s += `<text x="${W - mr}" y="${H - 4}" font-size="11" text-anchor="end">em amarelo: últimos 7 dias</text></svg>`;
  $(alvo).innerHTML = s;
}
function montarAnalista(A) {
  if (!A) { $("#analista").innerHTML = `<p class="mudo">A analista ainda não comentou.</p>`; return; }
  const cores = { verde: ["#2FB56B", "Crescendo"], amarelo: ["#FFC531", "Estável ou misto"], vermelho: ["#F06060", "Caindo"] };
  const [c, rot] = cores[A.farol] || cores.amarelo;
  const data = (A.arquivo || "").match(/(\d{4})-(\d{2})-(\d{2})/);
  $("#analista").innerHTML = `
    <div style="display:flex;gap:.5rem;align-items:center;flex-wrap:wrap"><span class="farol"><i style="background:${c}"></i>${rot}</span><span class="mudo">Analista de métricas${data ? ` · ${data[3]}/${data[2]}` : ""}</span></div>
    <h2 class="manchete" id="h-analista">${esc(A.manchete)}</h2>
    <div class="achados" style="margin-top:.7rem">${(A.achados || []).map((a) => `<div class="achado"><h3>${esc(a.titulo)}</h3><p>${esc(a.texto)}</p></div>`).join("")}</div>
    <h3 style="font-weight:900;margin:1rem 0 .5rem">O que fazer na próxima semana</h3>
    <ol class="fazer">${(A.fazer_agora || []).map((f) => `<li><span><b>${esc(f.acao || f.titulo || "")}</b>${esc(f.porque || f.texto || "")}</span></li>`).join("")}</ol>
    ${A.falta_medir?.length ? `<details style="margin-top:.9rem"><summary style="cursor:pointer;font-weight:900">O que ainda não dá pra medir (${A.falta_medir.length})</summary><ul class="mudo" style="margin:.5rem 0 0;padding-left:1.1rem;display:grid;gap:.35rem">${A.falta_medir.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>` : ""}`;
}
$$(".redes button").forEach((b) => b.addEventListener("click", () => {
  marcar(b.parentElement, b);
  const r = b.dataset.rede;
  $("#painel-ig").hidden = r !== "ig"; $("#painel-outra").hidden = r === "ig";
  $("#outra-titulo").textContent = NOME_REDE[r];
  $("#outra-texto").textContent = r === "tt"
    ? "Os números do TikTok semana a semana entram na próxima etapa, quando a Mesa passar a ler o TikTok Studio sozinha."
    : "Os pins saem pelo Buffer. Os números do Pinterest entram na próxima etapa, junto com o TikTok.";
}));

/* ---------- o que acontece em cada dia ---------- */
function itensDoDia(iso, todos = false) {
  const lista = [];
  for (const a of E.agenda || []) {
    const b = isoBR(a.prazo); if (b.slice(0, 10) !== iso) continue;
    if (/teste/i.test(a.contexto || "")) continue; // os reels de teste vêm da própria Mesa, com etiqueta
    const hora = `${+b.slice(11, 13)}h${b.slice(14, 16) === "00" ? "" : b.slice(14, 16)}`;
    const rede = String(a.contexto || "").split("·")[0].trim().replace("Instagram", "IG");
    const publicado = a.situacao === "no_ar" || a.situacao === "enviado";
    const cls = publicado ? "s-pub" : a.situacao === "segurado" ? "s-apr" : "s-ok";
    const etiqueta = /planner/i.test(a.titulo || "") ? "Planner" : "Conteúdo";
    lista.push({ cls, txt: `${publicado ? "✓ " : ""}${hora} ${rede} · ${a.titulo}`, ordem: b, etiqueta, fmt: fmtDe(String(a.contexto || "").split("·").slice(1).join(" ")) });
  }
  for (const p of posts()) {
    if (p.dia !== iso) continue;
    const teste = ehTeste(p), etiqueta = etiquetaDe(p), ordem = iso + (p.hora || "").padStart(5, "0"), fmt = fmtDe(p.formato || "carrossel");
    const nome = `${teste ? "TESTE · " : ""}${(p.curto || p.titulo).replace(/^Planner 2027 · /, "")}`;
    if (p.situacao === "aguardando") lista.push({ cls: "s-apr", txt: `${p.hora || ""} ${nome} · aprovar`.trim(), post: p.id, ordem, teste, etiqueta, fmt });
    else if (p.situacao === "aprovado") lista.push({ cls: "s-ok", txt: `${p.hora} ${nome} · ${teste ? "aprovado, entrando na fila" : "agendado, sai sozinho"}`, pronto: p.id, ordem, teste, etiqueta, fmt });
    else if (p.situacao === "agendado") lista.push({ cls: "s-ok", txt: `${p.hora} ${nome} · ${teste ? "na fila" : "agendado"}`, pronto: p.id, ordem, teste, etiqueta, fmt });
    else if (p.situacao === "publicado") lista.push({ cls: "s-pub", txt: `✓ ${p.hora} ${nome} · publicado`, pronto: p.id, ordem, teste, etiqueta, fmt });
    else if (teste && p.situacao === "segurado") lista.push({ cls: "s-nao", txt: `${p.hora} ${nome} · não saiu`, pronto: p.id, ordem, teste, etiqueta, fmt });
  }
  for (const i of E.ideias || []) {
    continue; // desde 07/12 o calendário mostra só posts; as ideias ficam na aba Pedido e ideias
    lista.push({ cls: "s-ideia", txt: `${i.situacao === "aprovada" ? "✓ " : ""}${i.titulo}`, alvo: "pedido", ordem: iso + (i.hora || ""), etiqueta: "Conteúdo", ideia: true });
  }
  return lista.filter((x) => todos || x.ideia || passaFiltro(x)).sort((a, b) => String(a.ordem).localeCompare(String(b.ordem)));
}
const marcaDoDia = (iso) => E.painel?.dados?.marcas?.[ddmm(iso)] || "";
function segundaDe(iso) { const d = dataUTC(iso).getUTCDay(); return somaDias(iso, d === 0 ? -6 : 1 - d); }
function semanas(n = 5) { const s0 = segundaDe(E.hoje); return Array.from({ length: n }, (_, k) => { const ini = somaDias(s0, 7 * k); return { ini, dias: Array.from({ length: 7 }, (_, i) => somaDias(ini, i)) }; }); }
const rotSemana = (s) => `${s.dias[0].slice(8, 10)} a ${ddmm(s.dias[6])}`;

/* ---------- calendário ---------- */
// Ícone do formato no calendário (pedido dela, 18/12): carrossel, reels ou imagem. Figurinhas geradas no Flow (public/central-mesa/fmt-*.webp).
const FORMATO_ICONE = { carrossel: ["carrossel", "Carrossel"], reel: ["reel", "Reels"], imagem: ["imagem", "Imagem"] };
const imgFmt = (fmt, alt = "") => `<img class="fmt" src="/central-mesa/fmt-${fmt}.webp" alt="${alt}" width="128" height="128" loading="lazy">`;
function fmtDe(f = "") { return /reel|v[ií]deo|anima/i.test(f) ? "reel" : /imagem|foto|única|unica/i.test(f) ? "imagem" : /carross/i.test(f) ? "carrossel" : ""; }
function iconeFmt(fmt) { const i = FORMATO_ICONE[fmt]; return i ? imgFmt(fmt, i[1]) : ""; }
function botaoItem(x) {
  const t = esc(x.txt), tc = (x.teste ? " teste" : "") + `" style="--cor:${corDoItem(x)}`;
  const tt = esc((FORMATO_ICONE[x.fmt] ? FORMATO_ICONE[x.fmt][1] + " · " : "") + x.txt), ic = iconeFmt(x.fmt);
  if (x.pronto) return `<button class="p ${x.cls}${tc}" type="button" data-pronto="${x.pronto}" title="${tt}">${ic}${t}</button>`;
  if (x.post) return `<button class="p ${x.cls}${tc}" type="button" data-sala="${x.post}" title="${tt}">${ic}${t}</button>`;
  return `<button class="p ${x.cls}" type="button" data-alvo="${x.alvo || ""}" title="${t}">${t}</button>`;
}
function montarMes() {
  const cab = `<div class="mes-linha mes-cab"><span></span>${SEM_SEG.map((d) => `<span>${d}</span>`).join("")}</div>`;
  const linhas = semanas().map((s) => {
    const todos = s.dias.flatMap(itensDoDia);
    const ideiasNovas = (E.ideias || []).filter((i) => s.dias.includes(i.data) && i.situacao === "nova").length;
    const aprovar = todos.filter((x) => x.post).length;
    const estaSemana = s.dias.includes(E.hoje);
    let rotulo = "";
    if (estaSemana) rotulo += `<span class="chip chip--ok">Esta semana</span>`;
    if (ideiasNovas) rotulo += `<span class="chip chip--info">${ideiasNovas} ${ideiasNovas === 1 ? "ideia" : "ideias"} pra você</span>`;
    if (aprovar) rotulo += `<span class="chip chip--atencao">pra aprovar</span>`;
    if (!estaSemana) rotulo += `<button class="botao botao--p" type="button" data-pedir="${rotSemana(s)}">+ Fazer pedido</button>`;
    const dias = s.dias.map((iso) => {
      const ps = itensDoDia(iso), mk = marcaDoDia(iso), passado = iso < E.hoje;
      return `<div class="dia${!ps.length && !passado ? " livre" : ""}"${passado ? ' style="opacity:.6"' : ""}><span class="n">${+iso.slice(8, 10)}${iso === E.hoje ? " · hoje" : ""}</span>${mk ? `<span class="marca">${esc(mk)}</span>` : ""}${ps.map(botaoItem).join("")}</div>`;
    }).join("");
    return `<div class="mes-linha"><div class="sem-rot"><b>${rotSemana(s)}</b>${rotulo}</div>${dias}</div>`;
  }).join("");
  $("#mes-grade").innerHTML = cab + linhas;
}
function montarSemana() {
  const s = semanas(1)[0];
  $("#semana-lista").innerHTML = s.dias.map((iso, k) => {
    const ps = itensDoDia(iso);
    const corpo = ps.length ? ps.map((x) => {
      const p = x.pronto ? postPorId(x.pronto) : x.post ? postPorId(x.post) : null;
      const img = p ? `<img src="${esc(thumbDe(p))}" alt="" width="58" height="72" loading="lazy">` : `<span class="ideia-mini" style="width:3.6rem">${x.cls === "s-ideia" ? "ideia" : esc(x.txt.split("·")[0])}</span>`;
      const botao = x.pronto ? `<button class="botao botao--p botao--sol" type="button" data-pronto="${x.pronto}">Abrir</button>` : x.post ? `<button class="botao botao--p botao--sol" type="button" data-sala="${x.post}">Abrir</button>` : "";
      const estadoTeste = p && ehTeste(p) ? { aguardando: "pra você aprovar", aprovado: "entrando na fila", agendado: "na fila", publicado: "publicado", segurado: "não saiu" }[p.situacao] : null;
      const chip = estadoTeste ? ["chip", estadoTeste] : { "s-pub": ["chip--ok", "publicado"], "s-ok": ["chip--ok", p?.situacao === "aprovado" ? "aprovado" : "agendado"], "s-apr": ["chip--atencao", "pra você aprovar"], "s-nao": ["chip", "não saiu"], "s-ideia": ["chip--info", "ideia"] }[x.cls] || ["chip", ""];
      const titulo = p ? p.titulo : x.txt.split("·").slice(1).join("·").trim() || x.txt;
      return `<div class="post-l ${x.cls}" style="--cor:${corDoItem(x)}">${img}<div style="min-width:0"><p class="t">${esc(titulo)}</p><div class="m">${FORMATO_ICONE[x.fmt] ? `<span class="chip chip-fmt">${imgFmt(x.fmt)}${FORMATO_ICONE[x.fmt][1]}</span>` : ""}${p && ehTeste(p) ? TAG_TESTE : ""}<span class="chip ${chip[0]}">${chip[1]}</span> ${botao}</div></div></div>`;
    }).join("") : `<div class="vazio-dia">Dia livre. <button class="troca-versao" type="button" data-ir-prateleira>Puxe um post da prateleira</button> ou faça um pedido.</div>`;
    return `<div class="dia-l"><p class="d">${SEM_SEG[k]}<small>${ddmm(iso)}</small></p><div class="posts-dia">${corpo}</div></div>`;
  }).join("");
}
$$(".alterna [data-vista]").forEach((b) => b.addEventListener("click", () => {
  marcar(b.parentElement, b);
  const v = b.dataset.vista; $("#vista-mes").hidden = v !== "mes"; $("#vista-semana").hidden = v !== "semana";
  $("#cal-titulo").textContent = v === "mes" ? "Próximas semanas" : `Semana de ${rotSemana(semanas(1)[0])}`;
}));
document.addEventListener("click", (e) => {
  const pr = e.target.closest("[data-pronto]"); if (pr) { abrirPronto(pr.dataset.pronto); return; }
  const sl = e.target.closest("[data-sala]"); if (sl) { salaId = sl.dataset.sala; montarSala(); location.hash = "aprovar"; return; }
  if (e.target.closest("[data-ir-prateleira]")) { $("#prateleira").scrollIntoView({ behavior: "smooth", block: "start" }); return; }
  const p = e.target.closest("button.p"); if (p && p.dataset.alvo) { location.hash = p.dataset.alvo; return; }
  const pd = e.target.closest("[data-pedir]");
  if (pd) { location.hash = "pedido"; setTimeout(() => { trocarModo("semana"); escolherSemana(pd.dataset.pedir); $("#pedido-texto").focus(); }, 60); }
});

/* ---------- prateleira de prontos ---------- */
function pendencias(p) {
  const f = [];
  if (p.capas?.length && !p.capa) f.push("escolher capa");
  if (Object.values(p.legendas || {}).some((t) => !legendaPassa(t))) f.push("completar a legenda");
  if (p.situacao === "aguardando") f.push("falta aprovar");
  if (!p.dia) f.push("falta dia e hora");
  return f;
}
function montarPrateleira() {
  // Prontos (já aprovados), aprovados agendados, e os que ficaram sem dia (ainda pra aprovar).
  const lista = posts().filter((p) => (!ehTeste(p) && ["pronto", "aprovado"].includes(p.situacao)) || (p.situacao === "aguardando" && !p.dia)).filter((p) => passaFiltro(filtroDoPost(p)));
  const falta = lista.filter((p) => !p.dia).length;
  $("#cont-prontos").textContent = falta; $("#cont-prontos").className = "chip " + (falta ? "chip--atencao" : "chip--ok");
  $("#prontos").innerHTML = lista.map((p) => `
    <article class="pronto${p.situacao === "aprovado" ? " agendado" : ""}">
      <button type="button" class="pronto-capa" data-pronto="${p.id}" aria-label="Abrir ${esc(p.titulo)}"><img src="${esc(thumbDe(p))}" alt="" width="720" height="900" loading="lazy">${p.formato === "reel" ? '<svg class="reel" aria-hidden="true"><use href="#i-reel"/></svg>' : ""}${p.capas?.length && !p.capa ? '<span class="tag">capa ?</span>' : ""}</button>
      <div class="pronto-info">
        <h3>${ehTeste(p) ? TAG_TESTE + " " : ""}${esc(p.titulo)}</h3>
        <p class="mudo">${esc(formatoTexto(p))}${p.status ? " · " + esc(p.status) : ""}</p>
        <span class="tag-etiqueta">${esc(etiquetaDe(p))}</span>
        <div class="m">${p.situacao === "aprovado" ? `<span class="chip chip--ok">aprovado: ${diaLegivel(p.dia)}, ${esc(p.hora)}</span><span class="chip chip--info">sai sozinho</span>` : ""}${pendencias(p).map((x) => `<span class="chip chip--atencao">${x}</span>`).join("")}</div>
        ${p.ocupado ? `<p class="aviso">${ocupadoTexto(p)}</p>` : p.aviso ? `<p class="aviso">${esc(p.aviso)}</p>` : ""}
        <button class="botao botao--p botao--sol" type="button" data-pronto="${p.id}">${p.situacao === "aprovado" ? "Abrir ou mudar" : "Abrir"}</button>
      </div>
    </article>`).join("") || `<p class="mudo">Nenhum post pronto esperando dia.</p>`;
}
const formatoTexto = (p) => p.formato === "reel" ? "Reel" : p.formato === "imagem" ? "Imagem" : `Carrossel de ${(p.cards?.length || 0) + (p.capas?.length ? 1 : 0)}`;

/* ---------- painel do post (prateleira e aprovação) ---------- */
let ppId = null, pp = null, ppLeg = "ig";
function abrirPronto(id, soAtualizar = false) {
  const p = postPorId(id); if (!p) return;
  const mesmo = ppId === id && soAtualizar;
  ppId = id;
  if (!mesmo) pp = { dia: p.dia, hora: p.hora, redes: [...(p.redes || ["ig"])], outra: p.hora && !HORAS.includes(p.hora) };
  const teste = ehTeste(p), pub = p.situacao === "publicado";
  $("#pp-titulo").innerHTML = (teste ? TAG_TESTE + " " : "") + esc(p.titulo);
  $("#pp-sec-saiu").hidden = !pub; $("#pp-sec-quando").hidden = pub; $("#pp-sec-ajuste").hidden = pub; $("#pp-agendar").hidden = pub;
  if (pub) {
    const r = p.resultado, l = p.links || {};
    const quando = p.publicado_em ? new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(p.publicado_em)) : `${diaLegivel(p.dia)}, ${p.hora || ""}`;
    $("#pp-saiu").innerHTML = `<div class="saiu">
      <p><b>Publicado:</b> ${esc(quando)}</p>
      ${l.ig ? `<p><b>Instagram${teste ? " (só pra quem não segue)" : ""}:</b> <a href="${esc(l.ig)}" target="_blank" rel="noopener">abrir o post</a></p>` : ""}
      ${l.outras ? `<p><b>TikTok e Pinterest:</b> ${esc(l.outras)}.</p>` : ""}
      ${r ? `<p><b>Resultado no Instagram:</b> ${fmt(r.views)} visualizações, ${fmt(r.alcance)} pessoas alcançadas${r.lido_em ? ` (lido em ${ddmm(isoBR(r.lido_em))})` : ""}.</p>` : `<p class="mudo">O resultado aparece no dia seguinte.</p>`}
    </div>`;
  }
  $("#pp-formato").textContent = `${formatoTexto(p)}${p.status ? " · " + p.status : ""} · versão ${p.versao}`;
  const av = $("#pp-aviso"); av.hidden = !(p.ocupado || p.aviso); av.textContent = p.ocupado ? ocupadoTexto(p) : p.aviso || "";
  ppPecas(p);
  $("#pp-pecas-nota").textContent = p.nota || "";
  $("#pp-sec-capa").hidden = !p.capas?.length;
  if (p.capas?.length) {
    $("#pp-capas").innerHTML = p.capas.map((c) => `<button type="button" aria-pressed="${p.capa === c.letra}" data-capa="${esc(c.letra)}"><img src="${esc(c.url)}" alt="" width="720" height="900" loading="lazy"><span>Capa ${esc(c.letra)}${c.sugestao ? " · minha sugestão" : ""}</span>${c.texto && c.texto !== "Capa " + c.letra ? `<small>${esc(c.texto)}</small>` : ""}</button>`).join("");
    $("#pp-capa-nota").textContent = p.capa ? `Capa ${p.capa} escolhida. Ela entra como card 1.` : "Toque na capa que você quer. Ela entra como card 1.";
  }
  const dias = Array.from({ length: 21 }, (_, k) => somaDias(E.hoje, k));
  $("#pp-dias").innerHTML = dias.map((iso) => { const tem = itensDoDia(iso, true).filter((x) => x.pronto !== id && x.post !== id).length; return `<button type="button" aria-pressed="${pp.dia === iso}" data-d="${iso}" aria-label="${diaLegivel(iso)}${tem ? ", já tem post" : ", dia livre"}"><small>${SEM[dataUTC(iso).getUTCDay()]}</small><b>${iso.slice(8, 10)}</b><i class="${tem ? "tem" : ""}"></i></button>`; }).join("");
  $("#pp-horas").innerHTML = HORAS.map((h) => `<button type="button" aria-pressed="${pp.hora === h && !pp.outra}" data-h="${h}">${h}${h === "18h" ? " (sugerido)" : ""}</button>`).join("") + `<button type="button" aria-pressed="${!!pp.outra}" data-h="outro">Outro</button>`;
  $("#pp-outra-hora").hidden = !pp.outra;
  if (pp.outra && pp.hora) { const [hh, mm] = pp.hora.split("h"); $("#pp-hora-livre").value = `${hh.padStart(2, "0")}:${(mm || "00").padEnd(2, "0")}`; }
  $$("#pp-redes input").forEach((c) => { c.checked = pp.redes.includes(c.value); });
  ppNoDia();
  const redesLeg = ["ig", "tt", "pin"].filter((r) => p.legendas?.[r]);
  if (!redesLeg.includes(ppLeg)) ppLeg = redesLeg[0] || "ig";
  $("#pp-leg-abas").innerHTML = redesLeg.length > 1 ? redesLeg.map((r) => `<button type="button" aria-pressed="${r === ppLeg}" data-ppleg="${r}">${NOME_REDE[r]}</button>`).join("") : "";
  ppLegenda(p);
  const aprovado = ["aprovado", "agendado"].includes(p.situacao);
  const tudoAprovado = (p.cards || []).every((c) => c.ok) && p.legenda_ok;
  ppSoDia = p.situacao === "aguardando" && !tudoAprovado;
  const comecouASair = Object.keys(p.links || {}).some((r) => ["ig", "tt", "pin"].includes(r));
  $("#pp-tirar").hidden = pub || !p.dia || comecouASair;
  $("#pp-rejeitar").hidden = pub || comecouASair;
  $("#pp-rejeitar").textContent = "Rejeitar"; $("#pp-rejeitar").dataset.confirmar = "";
  $("#pp-etiqueta").innerHTML = teste ? "" : seletorEtiqueta(p, "pp");
  $("#pp-agendar").textContent = ppSoDia ? "Escolher este dia e ir pra aprovação" : aprovado ? "Salvar mudanças" : teste ? "Aprovar e pôr na fila" : "Aprovar e agendar";
  if (!mesmo) {
    $("#pp-msg").textContent = pub ? (teste ? "Reel de teste já publicado." : "Post já publicado.")
      : aprovado ? msgAprovado(p)
      : ppSoDia ? "Escolha o dia e o horário. O post vai pra Sala de aprovação, pra você aprovar."
      : teste ? "Reel de teste: só entra na fila depois que você aprovar. Escolha o dia e o horário." : "Escolha o dia e o horário. Depois é só aprovar.";
    $("#pp-msg").style.color = aprovado ? "var(--ok)" : ""; $("#pp-ajuste-erro").textContent = "";
  }
  const d = $("#pronto"); if (!d.open && d.showModal) { d.showModal(); $(".pp-corpo").scrollTop = 0; }
}
function ppPecas(p) {
  if (p.formato === "reel" && p.video) { if (!$("#pp-pecas video")) $("#pp-pecas").innerHTML = `<video src="${esc(p.video.url)}" poster="${esc(p.video.poster || "")}" controls playsinline preload="none" width="540" height="960"></video>`; }
  else {
    const capa = capaDe(p);
    const lista = [...(p.capas?.length ? [capa ? capa.url : null] : []), ...(p.cards || []).map((c) => versaoAtual(c).url)];
    $("#pp-pecas").innerHTML = lista.map((s, k) => s ? `<figure><button type="button" data-zoom-src="${esc(s)}" aria-label="Ver o card ${k + 1} grande"><img src="${esc(s)}" alt="" width="720" height="900" loading="lazy"></button><span class="num">${k + 1}</span></figure>` : `<figure><div class="ideia-mini capa-vazia">capa a<br>escolher</div><span class="num">1</span></figure>`).join("");
  }
  $("#pp-pecas").querySelector(".refazendo")?.remove();
  if (p.ocupado) { const cx = $("#pp-pecas"); cx.style.position = "relative"; cx.appendChild(el("div", { class: "refazendo" }, "Claude ajustando<br>o post")); }
}
function ppNoDia() {
  if (!pp.dia) { $("#pp-no-dia").textContent = "A bolinha vermelha mostra os dias que já têm post."; return; }
  const ja = itensDoDia(pp.dia, true).filter((x) => x.pronto !== ppId && x.post !== ppId).map((x) => x.txt);
  const mk = marcaDoDia(pp.dia);
  $("#pp-no-dia").textContent = (ja.length ? `Nesse dia já tem: ${ja.join("; ")}.` : "Dia livre, sem nenhum post.") + (mk ? ` Data: ${mk}.` : "");
}
function ppLegenda(p) {
  const t = p.legendas?.[ppLeg] || "";
  $("#pp-legenda").textContent = t || "Sem legenda ainda.";
  $("#pp-regras").innerHTML = t ? regrasHtml(t) : "";
  $("#pp-corrigir").hidden = !t || legendaPassa(t) || !!p.ocupado;
}
$("#pronto").addEventListener("click", async (e) => {
  const p = postPorId(ppId); if (!p) return;
  if (e.target === $("#pronto")) { $("#pronto").close(); return; }
  const z = e.target.closest("[data-zoom-src]"); if (z) { abrirZoom(z.dataset.zoomSrc, "Card em tamanho grande", $$("#pp-pecas [data-zoom-src]").map((b) => [b.dataset.zoomSrc, "Card em tamanho grande"])); return; }
  const c = e.target.closest("[data-capa]");
  if (c) { try { await agir("capa", { post: p.id, letra: c.dataset.capa }); } catch (er) { ppMsg(er.message, "erro"); } return; }
  const d = e.target.closest("[data-d]"); if (d) { pp.dia = d.dataset.d; marcar($("#pp-dias"), d); ppNoDia(); return; }
  const h = e.target.closest("[data-h]");
  if (h) { marcar($("#pp-horas"), h); if (h.dataset.h === "outro") { pp.outra = true; pp.hora = null; $("#pp-outra-hora").hidden = false; $("#pp-hora-livre").focus(); } else { pp.outra = false; pp.hora = h.dataset.h; $("#pp-outra-hora").hidden = true; } return; }
  const l = e.target.closest("[data-ppleg]"); if (l) { ppLeg = l.dataset.ppleg; marcar($("#pp-leg-abas"), l); ppLegenda(p); }
});
$("#pp-hora-livre").addEventListener("input", (e) => { const v = e.target.value; pp.hora = v ? v.replace(/^0(?=\d)/, "").replace(":00", "h").replace(":", "h") : null; });
$("#pp-redes").addEventListener("change", () => { pp.redes = $$("#pp-redes input:checked").map((c) => c.value); });
$("#pp-fechar").addEventListener("click", () => $("#pronto").close());
$("#pronto").addEventListener("close", () => { ppId = null; const v = $("#pp-pecas video"); if (v) v.pause(); $("#pp-pecas").innerHTML = ""; });
function ppMsg(t, tipo) { $("#pp-msg").textContent = t; $("#pp-msg").style.color = tipo === "erro" ? "var(--erro)" : tipo === "ok" ? "var(--ok)" : "var(--azul)"; }
$("#pp-corrigir").addEventListener("click", async () => {
  const b = $("#pp-corrigir"); b.disabled = true;
  try { await agir("ajuste_legenda", { post: ppId, rede: ppLeg, texto: "Completar a legenda pra passar nas regras da casa: 5 hashtags certeiras pro público do post, sem mexer no resto." }); ppMsg("Pedido enviado: o Claude corrige a legenda e ela volta aqui."); }
  catch (er) { ppMsg(er.message, "erro"); } finally { b.disabled = false; }
});
$("#pp-ajuste").addEventListener("input", () => { $("#pp-ajuste-erro").textContent = ""; });
$("#pp-enviar-ajuste").addEventListener("click", async () => {
  const t = $("#pp-ajuste").value.trim();
  if (!t) { $("#pp-ajuste-erro").textContent = "Escreva ou fale o que mudar."; return; }
  try { await agir("ajuste_pronto", { post: ppId, texto: t }); $("#pp-ajuste").value = ""; ppMsg("Ajuste enviado. O post volta aqui com a versão nova."); }
  catch (er) { $("#pp-ajuste-erro").textContent = er.message; }
});
$("#pp-agendar").addEventListener("click", async () => {
  const b = $("#pp-agendar"); b.disabled = true;
  try {
    if (ppSoDia) {
      await agir("definir_dia", { post: ppId, dia: pp.dia, hora: pp.hora, redes: pp.redes });
      ppMsg(`Dia marcado: ${diaLegivel(pp.dia)}, ${pp.hora}. O post está na Sala de aprovação.`, "ok");
    } else {
      await agir("agendar", { post: ppId, dia: pp.dia, hora: pp.hora, redes: pp.redes });
      ppMsg(msgAprovado(postPorId(ppId)), "ok");
    }
  } catch (er) { ppMsg(er.message, "erro"); } finally { b.disabled = false; }
});
$("#pp-tirar").addEventListener("click", async () => {
  try { await agir("tirar_data", { post: ppId }); pp.dia = null; pp.hora = null; ppMsg("Ficou sem data. Está em \"Prontos, esperando dia\", no fim da aba Aprovar."); }
  catch (er) { ppMsg(er.message, "erro"); }
});
$("#pp-rejeitar").addEventListener("click", async () => {
  const b = $("#pp-rejeitar");
  if (!b.dataset.confirmar) { b.dataset.confirmar = "1"; b.textContent = "Confirmar: rejeitar este post"; ppMsg("O post sai da Mesa. Os arquivos ficam guardados no computador.", "erro"); return; }
  try { await agir("rejeitar", { post: ppId }); $("#pronto").close(); }
  catch (er) { ppMsg(er.message, "erro"); }
});
function msgAprovado(p) {
  if (!p) return "Aprovado.";
  const quando = `${diaLegivel(p.dia)}, ${p.hora}`;
  if (ehTeste(p)) return `Aprovado. ${p.situacao === "agendado" ? "Está na fila" : "Entra na fila em até 5 minutos"} e sai sozinho ${quando}: Instagram só pra quem não segue${p.redes?.includes("tt") ? ", TikTok" : ""}${p.redes?.includes("pin") ? ", Pinterest" : ""}.`;
  const tt = p.redes?.includes("tt") ? (p.formato === "reel" ? "" : " No TikTok, o carrossel chega como lembrete no seu celular pra você pôr a música.") : "";
  return `Aprovado e agendado: sai sozinho ${quando} no ${listaRedes(p.redes)}.${tt} Pra cancelar, use Tirar a data ou Rejeitar.`;
}
// Tela cheia com setas: grupo = [[src, alt], ...] dos cards do mesmo post (ou do feed), pra passar sem fechar.
let zoomGrupo = [], zoomPos = 0, zoomEscolha = null;
// escolha = { post, rotulo } quando o zoom é das capas: cada item do grupo traz a letra em [2].
function abrirZoom(src, alt, grupo, escolha) {
  zoomEscolha = escolha || null;
  zoomGrupo = grupo && grupo.length ? grupo : [[src, alt]];
  zoomPos = Math.max(0, zoomGrupo.findIndex(([s]) => s === src));
  mostrarZoom();
  const z = $("#zoom"); if (z.showModal && !z.open) z.showModal();
}
function mostrarZoom() {
  const [s, a] = zoomGrupo[zoomPos] || [];
  $("#zoom-img").src = s; $("#zoom-img").alt = a || "Peça em tamanho grande";
  const varios = zoomGrupo.length > 1;
  $("#zoom-ant").hidden = !varios; $("#zoom-prox").hidden = !varios;
  $("#zoom-ant").disabled = zoomPos === 0; $("#zoom-prox").disabled = zoomPos === zoomGrupo.length - 1;
  $("#zoom-conta").textContent = varios ? `${zoomPos + 1} de ${zoomGrupo.length}` : "";
  const ze = $("#zoom-escolher"), letra = (zoomGrupo[zoomPos] || [])[2];
  ze.hidden = !(zoomEscolha && letra);
  if (!ze.hidden) { const atual = postPorId(zoomEscolha.post)?.capa === letra; ze.textContent = atual ? `${zoomEscolha.rotulo} ${letra} escolhida ✓` : `Escolher ${zoomEscolha.rotulo.toLowerCase()} ${letra}`; ze.disabled = atual; ze.dataset.letra = letra; }
  const prox = zoomGrupo[zoomPos + 1]; if (prox) { const i = new Image(); i.src = prox[0]; } // já carrega o próximo
}
const passarZoom = (d) => { const n = zoomPos + d; if (n >= 0 && n < zoomGrupo.length) { zoomPos = n; mostrarZoom(); } };
$("#zoom-ant").addEventListener("click", () => passarZoom(-1));
$("#zoom-prox").addEventListener("click", () => passarZoom(1));
$("#zoom").addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") { e.preventDefault(); passarZoom(-1); } if (e.key === "ArrowRight") { e.preventDefault(); passarZoom(1); } });
let toqueX = null;
$("#zoom").addEventListener("touchstart", (e) => { toqueX = e.touches[0].clientX; }, { passive: true });
$("#zoom").addEventListener("touchend", (e) => { if (toqueX === null) return; const dx = e.changedTouches[0].clientX - toqueX; toqueX = null; if (Math.abs(dx) > 45) passarZoom(dx < 0 ? 1 : -1); });
$("#zoom-fechar").addEventListener("click", () => $("#zoom").close());
$("#zoom-escolher").addEventListener("click", async () => {
  const b = $("#zoom-escolher"); if (!zoomEscolha) return;
  b.disabled = true;
  try { await agir("capa", { post: zoomEscolha.post, letra: b.dataset.letra }); $("#zoom").close(); }
  catch (er) { b.disabled = false; $("#zoom-conta").textContent = er.message; }
});

/* ---------- pedido ---------- */
const DICA = {
  semana: "Claudinha, monta o cronograma dessa semana. Quero um carrossel de porquê pras professoras e um post pros pais.",
  sentido: "Mudar o sentido: quero um post que explique o que é a data, por que a gente comemora e como a criança pode agradecer a Deus.",
  todos: "Troca o fundo de todos os cards pra azul-céu e aumenta a letra do texto.",
};
let modoPedido = "semana";
function trocarModo(m) {
  modoPedido = m; marcar($("#modo-pedido"), $(`#modo-pedido [data-modo="${m}"]`));
  $$("#form-pedido [data-so]").forEach((x) => { x.hidden = x.dataset.so !== m; });
  $("#pedido-texto").placeholder = m === "semana" ? DICA.semana : DICA[pressionado("#tipo-mudar").dataset.tipo];
  $("#pedido-erro").textContent = "";
}
$$("#modo-pedido button").forEach((b) => b.addEventListener("click", () => trocarModo(b.dataset.modo)));
$$("#tipo-mudar button").forEach((b) => b.addEventListener("click", () => { marcar($("#tipo-mudar"), b); $("#pedido-texto").placeholder = DICA[b.dataset.tipo]; }));
let semanaEscolhida = "", campanhaPedido = "Conteúdo";
function montarCampanhaPedido() {
  const ops = ["Conteúdo", "Planner", "Testes"];
  $("#campanha-escolha").innerHTML = ops.map((c) => `<button type="button" aria-pressed="${c === campanhaPedido}" data-campanha="${c}" style="--cor:${corEtiqueta(c)}"><i class="bolinha" style="background:${corEtiqueta(c)}"></i>${c === "Testes" ? "Reels de teste" : c}</button>`).join("");
}
$("#campanha-escolha").addEventListener("click", (e) => { const b = e.target.closest("[data-campanha]"); if (!b) return; campanhaPedido = b.dataset.campanha; montarCampanhaPedido(); });
function montarSemanasPedido() {
  montarCampanhaPedido();
  const ops = semanas(5).slice(1).map(rotSemana).concat("Post avulso");
  $("#semanas-escolha").innerHTML = ops.map((s) => `<button type="button" aria-pressed="${s === semanaEscolhida}" data-sem="${esc(s)}">${esc(s)}</button>`).join("");
}
function escolherSemana(s) { semanaEscolhida = s; $$("#semanas-escolha button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.sem === s)); }
$("#semanas-escolha").addEventListener("click", (e) => { const b = e.target.closest("[data-sem]"); if (b) escolherSemana(b.dataset.sem); });
$("#pedido-texto").addEventListener("input", () => { $("#pedido-erro").textContent = ""; });

let diaMudar = null;
function postsDoDia(iso) {
  const l = posts().filter((p) => p.dia === iso && ["aguardando", "pronto", "aprovado"].includes(p.situacao)).map((p) => ({ id: p.id, img: thumbDe(p), t: p.titulo, est: `${formatoTexto(p)} · ${p.situacao === "aguardando" ? "pra você aprovar" : p.situacao === "aprovado" ? `aprovado, ${p.hora}` : "pronto"}` }));
  for (const i of E.ideias || []) if (i.data === iso && ["nova", "comentada", "aprovada"].includes(i.situacao) && !postDaIdeia(i)) l.push({ id: i.id, ideia: true, t: i.titulo, est: `${i.formato || ""} · ideia ${i.situacao === "aprovada" ? "aprovada" : "esperando você"}` });
  return l;
}
function montarDias() {
  const dias = Array.from({ length: 14 }, (_, k) => somaDias(E.hoje, k));
  if (!dias.includes(diaMudar)) diaMudar = dias.find((d) => postsDoDia(d).length) || dias[0];
  $("#dias-escolha").innerHTML = dias.map((iso) => { const tem = postsDoDia(iso).length; return `<button type="button" aria-pressed="${iso === diaMudar}" data-dia="${iso}" aria-label="${diaLegivel(iso)}${tem ? ", tem post" : ", dia livre"}"><small>${SEM[dataUTC(iso).getUTCDay()]}</small><b>${iso.slice(8, 10)}</b><i class="${tem ? "tem" : ""}"></i></button>`; }).join("");
  montarPostsDoDia();
}
function montarPostsDoDia() {
  const l = postsDoDia(diaMudar);
  $("#passo-posts").textContent = `Qual post de ${diaLegivel(diaMudar)}?`;
  $("#posts-do-dia").innerHTML = l.length
    ? l.map((p) => `<label class="post-esc"><input type="checkbox" name="post-mudar" value="${p.id}" data-ideia="${p.ideia ? 1 : 0}" ${l.length === 1 ? "checked" : ""}>${p.ideia ? '<span class="ideia-mini">ainda<br>é ideia</span>' : `<img src="${esc(p.img)}" alt="" width="58" height="72">`}<span style="min-width:0"><span class="t">${esc(p.t)}</span><br><span class="mudo">${esc(p.est)}</span></span></label>`).join("")
    : `<div class="vazio-dia" style="display:flex;gap:.6rem;align-items:center;justify-content:space-between;flex-wrap:wrap"><span>Nesse dia ainda não tem post.</span><button class="botao botao--p" type="button" data-avulso="${diaMudar}">Pedir um post pra esse dia</button></div>`;
}
$("#dias-escolha").addEventListener("click", (e) => { const b = e.target.closest("[data-dia]"); if (!b) return; diaMudar = b.dataset.dia; marcar($("#dias-escolha"), b); montarPostsDoDia(); $("#pedido-erro").textContent = ""; });
$("#posts-do-dia").addEventListener("click", (e) => {
  const b = e.target.closest("[data-avulso]"); if (!b) return;
  trocarModo("semana"); escolherSemana("Post avulso");
  $("#pedido-texto").value = `Post pro dia ${diaLegivel(b.dataset.avulso)}: `; $("#pedido-texto").focus();
});
$("#form-pedido").addEventListener("submit", async (e) => {
  e.preventDefault();
  const txt = $("#pedido-texto").value.trim(), erro = $("#pedido-erro"), b = $("#enviar-pedido");
  const ok = (m) => { $("#pedido-texto").value = ""; $("#pedido-msg").textContent = m; $("#pedido-msg").style.color = "var(--ok)"; statusLimpo($("#pedido-texto")); };
  b.disabled = true;
  try {
    if (modoPedido === "semana") {
      if (!semanaEscolhida) { erro.textContent = "Escolha a semana do pedido."; return; }
      if (!txt) { erro.textContent = "Escreva ou fale o que você quer pra essa semana."; return; }
      await agir("pedido_semana", { semana: semanaEscolhida, campanha: campanhaPedido, texto: txt, fontes: $$("#fontes input:checked").map((c) => c.value) });
      escolherSemana(""); ok("Pedido enviado. As ideias aparecem aqui embaixo quando a pesquisa terminar.");
    } else {
      const marcados = $$("#posts-do-dia input:checked");
      if (!marcados.length) { erro.textContent = "Marque o post que você quer mudar."; return; }
      if (!txt) { erro.textContent = "Escreva ou fale o que mudar no post."; return; }
      await agir("mudar_post", { tipo: pressionado("#tipo-mudar").dataset.tipo, texto: txt, posts: marcados.filter((m) => m.dataset.ideia === "0").map((m) => m.value), ideias: marcados.filter((m) => m.dataset.ideia === "1").map((m) => m.value) });
      ok("Pedido enviado. O post volta pra você com a versão nova.");
    }
  } catch (er) { erro.textContent = er.message; } finally { b.disabled = false; }
});
const TIPO = { semana: "Planejar semana", mudar_post: "Mudar post", ajuste_card: "Ajuste de card", ajuste_post: "Post inteiro", ajuste_legenda: "Legenda", ajuste_pronto: "Ajuste em pronto", comentario_ideia: "Comentário em ideia", montar_semana: "Montar semana", produzir_ideia: "Criar post da ideia", produzir_video: "Montar o vídeo", ajuste_capa: "Ajuste na capa", agendar: "Agendar" };
function montarPedidos() {
  // "agendar" era o pedido antigo (antes de 06/12) e ficava "novo" pra sempre: não entra mais na lista.
  const todos = (E.pedidos || []).filter((p) => p.tipo !== "agendar");
  const andando = todos.filter((p) => ["novo", "com_claude"].includes(p.situacao));
  // Pedido de 18/12: na lista fica só o que está sendo feito (e o que deu errado nos últimos 3 dias). Pronto e cancelado vão pra "Já feitos", fechado.
  const recente = (p) => Date.now() - new Date(p.atualizado_em || p.criado_em || 0).getTime() < 3 * 864e5;
  const l = [...andando, ...todos.filter((p) => p.situacao === "erro" && recente(p))];
  const feitos = todos.filter((p) => !l.includes(p)).slice(0, 10);
  // Linha curta (pedido de 09/12): miniatura do post, o que foi pedido numa linha, a resposta numa linha, a situação.
  const curto = (x, n) => { x = String(x || "").replace(/\s+/g, " ").trim(); return x.length > n ? x.slice(0, n - 1).trimEnd() + "…" : x; };
  const linhaPedido = (p) => {
    const post = p.post_id ? postPorId(p.post_id) : null;
    const desc = p.tipo === "semana" ? `semana ${p.dados?.semana || ""}` : post?.titulo || p.texto || "";
    const anda = ["novo", "com_claude"].includes(p.situacao);
    const cancelado = /^Cancelado/i.test(p.resposta || "");
    const cls = anda ? "ped--andando" : p.situacao === "erro" ? "ped--falhou" : cancelado ? "" : "ped--pronto";
    const chip = cancelado ? ["chip", "cancelado"] : anda ? ["chip--atencao", p.situacao === "novo" && !E.pcLigado ? "esperando o PC" : "em andamento"] : p.situacao === "erro" ? ["chip--erro", "não deu certo"] : ["chip--ok", "pronto"];
    const ver = post && post.situacao === "aguardando" && !anda ? `<button class="botao botao--p botao--sol" type="button" data-sala="${post.id}">Ver</button>` : "";
    const mini = post ? thumbDe(post) : "/central-mesa/biblinho-lendo-biblia.webp";
    const pedido = p.texto && post && p.texto !== post.titulo ? `Você pediu: ${p.texto}` : "";
    const tudo = [TIPO[p.tipo] || p.tipo, desc, pedido, p.resposta].filter(Boolean).join("\n");
    const linha2 = p.resposta || pedido;
    const corPed = post ? corDoPost(post) : p.dados?.campanha ? corEtiqueta(p.dados.campanha) : null;
    return `<div class="ped ${cls}${corPed ? " ped--cor" : ""}" title="${esc(tudo)}"${corPed ? ` style="--cor:${corPed}"` : ""}><img class="ped-mini" src="${esc(mini)}" alt="" width="80" height="100" loading="lazy"><span class="ped-txt"><b class="l1">${esc(curto(desc || TIPO[p.tipo] || p.tipo, 80))}</b><small>${esc(TIPO[p.tipo] || p.tipo)}${linha2 ? " · " + esc(curto(linha2, 110)) : ""}</small></span><span class="ped-fim">${cls === "ped--pronto" ? "" : `<span class="chip ${chip[0]}">${chip[1]}</span>`}${ver}</span></div>`;
  };
  $("#pedidos").innerHTML = l.map(linhaPedido).join("") || `<p class="mudo">Nada sendo feito agora. O que eu terminar vai pra aba Aprovar.</p>`;
  $("#pedidos-feitos").innerHTML = feitos.map(linhaPedido).join("");
  $("#cont-feitos").textContent = feitos.length; $("#caixa-feitos").hidden = !feitos.length;
}
$("#caixa-feitos").addEventListener("click", (e) => { const sl = e.target.closest("[data-sala]"); if (sl) { salaId = sl.dataset.sala; montarSala(); location.hash = "aprovar"; } });
$("#pedidos").addEventListener("click", (e) => { const sl = e.target.closest("[data-sala]"); if (sl) { salaId = sl.dataset.sala; montarSala(); location.hash = "aprovar"; } });

/* ---------- ideias ---------- */
// Ideia aprovada vira um post na aba Aprovar (slug "ideia-" + começo do id), que o Claude preenche.
const postDaIdeia = (d) => posts().find((p) => p.slug === `ideia-${String(d.id).slice(0, 8)}`);
const emProducao = (p) => p?.ocupado?.tipo === "produzir_ideia";
function estadoIdeiaAprovada(d) {
  const p = postDaIdeia(d);
  if (!p) return "Aprovada.";
  if (emProducao(p)) return E.pcLigado ? "Aprovada. Claude criando o post: ele aparece pronto na aba Aprovar." : "Aprovada. O post começa a ser criado assim que o computador ligar.";
  return p.situacao === "aguardando" ? "Post pronto na aba Aprovar, esperando você." : "Post já aprovado.";
}
// Formato: Carrossel, Reels ou Imagem. Regra dela (07/12): variar. Dois posts no mesmo dia, formatos diferentes;
// dia seguinte a um carrossel, vídeo (e vice-versa).
const FORMATOS_IDEIA = [["Carrossel", "carrossel"], ["Reels", "reel"], ["Imagem", "imagem"]];
const formatoNorm = (f = "") => (/reel|v[ií]deo|anima/i.test(f) ? "reel" : /imagem|foto|única|unica/i.test(f) ? "imagem" : f ? "carrossel" : "");
const NOME_FORMATO = { reel: "vídeo", carrossel: "carrossel", imagem: "imagem" };
function formatosDoDia(iso, foraIdeia) {
  const l = [];
  for (const p of posts()) if (!ehTeste(p) && p.dia === iso && p.situacao !== "arquivado") l.push({ f: p.formato, t: p.titulo });
  for (const i of E.ideias || []) if (i.id !== foraIdeia && i.data === iso && ["nova", "comentada", "aprovada"].includes(i.situacao) && !postDaIdeia(i)) l.push({ f: formatoNorm(i.formato), t: i.titulo });
  return l.filter((x) => x.f);
}
function alertaFormato(d) {
  const f = formatoNorm(d.formato); if (!f || !d.data || !["nova", "comentada"].includes(d.situacao)) return "";
  const mesmoDia = formatosDoDia(d.data, d.id).find((x) => x.f === f);
  if (mesmoDia) return `Nesse dia já tem ${NOME_FORMATO[f]} ("${mesmoDia.t.slice(0, 40)}"). Sugiro ${f === "reel" ? "carrossel" : "vídeo"}.`;
  const antes = formatosDoDia(somaDias(d.data, -1), d.id);
  if (f !== "imagem" && antes.length && antes.every((x) => x.f === f)) return `O dia anterior também é ${NOME_FORMATO[f]}. Pra variar, sugiro ${f === "reel" ? "carrossel" : "vídeo"}.`;
  return "";
}
// Pedido de 18/12: ideia aprovada (vai pra aba Aprovar) ou descartada sai da lista. Fica só o que falta ela decidir.
const decidida = (i) => i.situacao === "aprovada" || i.situacao === "descartada";
function montarIdeias() {
  const grupos = {}, decididas = [];
  for (const i of E.ideias || []) { if (decidida(i)) { decididas.push(i); continue; } (grupos[i.semana] ||= []).push(i); }
  const nomes = Object.keys(grupos);
  const avisoDecisao = ideiaMsg ? `<p class="mensagem ideia-msg" role="status">${esc(ideiaMsg)}</p>` : "";
  const legenda = `<div class="legenda-cores" aria-label="Cor de cada campanha" style="margin-top:.6rem">${[["Planner", "Planner"], ["Conteúdo", "Conteúdo"], ["Testes", "Reels de teste"]].map(([c, n]) => `<span><i style="background:${corEtiqueta(c)}"></i>${n}</span>`).join("")}</div>`;
  $("#bloco-ideias").innerHTML = avisoDecisao + legenda + nomes.map((sem) => {
    const l = grupos[sem];
    return `<div class="secao" style="padding-block:.5rem 0">
      <div class="resumo-ideias"><h2 class="titulo-secao">Ideias pra ${esc(sem)}</h2><span class="chip chip--atencao">${l.length} pra você decidir</span></div>
      <div class="ideias">${l.map((d) => `
        <article class="cartao ideia ideia--cor${d.situacao === "aprovada" ? " aprovada" : ""}${d.situacao === "descartada" ? " descartada" : ""}" data-ideia="${d.id}" style="--cor:${corEtiqueta(campanhaDaIdeia(d))}">
          <div class="meta"><span class="chip chip-campanha"><i class="bolinha" style="background:${corEtiqueta(campanhaDaIdeia(d))}"></i>${esc(campanhaDaIdeia(d) === "Testes" ? "Reels de teste" : campanhaDaIdeia(d))}</span>${d.data ? `<span class="chip">${diaLegivel(d.data)}${d.hora ? " · " + esc(d.hora) : ""}</span>` : ""}${d.trilha ? `<span class="chip chip--info">${esc(d.trilha)}</span>` : ""}${d.formato ? `<span class="chip">${esc(d.formato)}</span>` : ""}</div>
          <h3>${esc(d.titulo)}</h3>
          <div class="formato-ideia" role="group" aria-label="Formato"><span>Formato:</span>${FORMATOS_IDEIA.map(([nome, v]) => `<button class="botao botao--p" type="button" data-formato="${nome}" aria-pressed="${formatoNorm(d.formato) === v}"${postDaIdeia(d) ? " disabled" : ""}>${nome}</button>`).join("")}</div>
          ${!postDaIdeia(d) && alertaFormato(d) ? `<p class="alerta-formato">${esc(alertaFormato(d))}</p>` : ""}
          ${d.porque ? `<div class="porque"><b>${esc(d.fonte || "Por quê")}</b>${esc(d.porque)}</div>` : ""}
          <div class="caixa-desc" hidden><label class="mudo" for="desc-ideia-${d.id}" style="font-weight:800">Por que não gostou? Me conta e eu trago outra ideia pro mesmo dia</label><textarea id="desc-ideia-${d.id}" maxlength="3000" placeholder="Esse tema a gente já fez no mês passado"></textarea><div class="linha-bt" style="display:flex;gap:.4rem;flex-wrap:wrap"><button class="botao botao--p botao--azul" type="button" data-ac="descartar-outra">Descartar e trazer outra</button><button class="botao botao--p" type="button" data-ac="descartar-so">Só descartar</button></div></div>
          <div class="caixa-com" hidden><label class="mudo" for="com-ideia-${d.id}" style="font-weight:800">Seu comentário</label><textarea id="com-ideia-${d.id}" maxlength="3000" placeholder="Ideia legal, faz assim..."></textarea><p class="erro-campo"></p><button class="botao botao--p botao--azul" type="button" data-ac="enviar">Enviar comentário</button></div>
          <p class="estado" aria-live="polite">${d.situacao === "aprovada" ? estadoIdeiaAprovada(d) : d.situacao === "guardada" ? "Guardada pra outra semana." : d.situacao === "comentada" ? `Comentário enviado: "${esc((d.comentario || "").slice(0, 80))}"` : d.situacao === "descartada" ? "Descartada." : ""}</p>
          <div class="acoes">
            ${postDaIdeia(d) && !emProducao(postDaIdeia(d)) ? `<button class="botao botao--p botao--sol" type="button" data-sala="${postDaIdeia(d).id}">Ver na aba Aprovar</button>` : `<button class="botao botao--p botao--verde" type="button" data-ac="aprovada">${d.situacao === "aprovada" ? "Desaprovar" : "Aprovar"}</button>`}
            <button class="botao botao--p" type="button" data-ac="comentar">Comentar</button>
            <button class="botao botao--p" type="button" data-ac="guardada">Guardar</button>
            ${d.situacao === "descartada" ? "" : `<button class="botao botao--p" type="button" data-ac="descartar">Descartar</button>`}
          </div>
        </article>`).join("")}</div>
      <div class="cartao final"><p class="mensagem">Cada ideia que você aprova sai daqui e vai direto pra aba Aprovar: lá eu crio os cards, a legenda e o vídeo, e você aprova o post pronto.</p></div>
    </div>`;
  }).join("") + (nomes.length ? "" : `<div class="cartao"><p class="mudo">Nenhuma ideia esperando você. Peça uma semana aqui em cima e as ideias aparecem nesta área, cada uma com o motivo e o número que a justifica.</p></div>`)
  + (decididas.length ? `<details class="ja-feitos ideias-decididas"><summary>Ideias que você já decidiu <span class="chip">${decididas.length}</span></summary><div class="pedidos">${decididas.slice(-20).reverse().map((d) => `<div class="ped ped--cor ${d.situacao === "aprovada" ? "ped--pronto" : ""}" data-ideia="${d.id}" style="--cor:${corEtiqueta(campanhaDaIdeia(d))}"><span class="ped-txt" style="grid-column:1/3"><b class="l1">${esc(d.titulo)}</b><small>${d.situacao === "aprovada" ? "aprovada · foi pra aba Aprovar" : "descartada"}${d.data ? " · " + diaLegivel(d.data) : ""}</small></span><span class="ped-fim">${d.situacao === "aprovada" && postDaIdeia(d) ? `<button class="botao botao--p botao--sol" type="button" data-sala="${postDaIdeia(d).id}">Ver</button>` : ""}${d.situacao === "descartada" || !postDaIdeia(d) || emProducao(postDaIdeia(d)) ? `<button class="botao botao--p" type="button" data-volta="${d.id}">Voltar pra lista</button>` : ""}</span></div>`).join("")}</div></details>` : "");
}
let ideiaMsg = "", ideiaMsgT = null;
function avisarIdeia(t) { ideiaMsg = t; clearTimeout(ideiaMsgT); ideiaMsgT = setTimeout(() => { ideiaMsg = ""; montarIdeias(); }, 6000); }
$("#bloco-ideias").addEventListener("click", async (e) => {
  const sl = e.target.closest("[data-sala]"); if (sl) { salaId = sl.dataset.sala; montarSala(); location.hash = "aprovar"; return; }
  const vb = e.target.closest("[data-volta]");
  if (vb) { vb.disabled = true; try { avisarIdeia("A ideia voltou pra lista."); await agir("ideia", { id: vb.dataset.volta, situacao: "nova" }); } catch (er) { vb.disabled = false; avisarIdeia(er.message); montarIdeias(); } return; }
  const fb = e.target.closest("[data-formato]");
  if (fb) { const card = fb.closest(".ideia"); try { await agir("ideia_formato", { id: card.dataset.ideia, formato: fb.dataset.formato }); } catch (er) { card.querySelector(".estado").textContent = er.message; } return; }
  const b = e.target.closest("button[data-ac]"); if (!b) return;
  const card = b.closest(".ideia"), id = card.dataset.ideia, cx = card.querySelector(".caixa-com"), ac = b.dataset.ac;
  const atual = (E.ideias || []).find((i) => i.id === id);
  try {
    if (ac === "comentar") { cx.hidden = !cx.hidden; if (!cx.hidden) cx.querySelector("textarea").focus(); return; }
    const dx = card.querySelector(".caixa-desc");
    if (ac === "descartar") { dx.hidden = !dx.hidden; if (!dx.hidden) dx.querySelector("textarea").focus(); return; }
    if (ac === "descartar-outra") { const t = dx.querySelector("textarea"); if (!t.value.trim()) { t.focus(); card.querySelector(".estado").textContent = "Escreva por que não gostou, ou use Só descartar."; return; } avisarIdeia("Ideia descartada. Já pedi outra pro mesmo dia; ela aparece aqui quando ficar pronta."); await agir("ideia", { id, situacao: "descartada", texto: t.value.trim() }); return; }
    if (ac === "descartar-so") { avisarIdeia("Ideia descartada."); await agir("ideia", { id, situacao: "descartada" }); return; }
    if (ac === "enviar") { const t = cx.querySelector("textarea"), er = cx.querySelector(".erro-campo"); if (!t.value.trim()) { er.textContent = "Escreva o comentário primeiro."; return; } await agir("comentario_ideia", { id, texto: t.value.trim() }); return; }
    if (ac === "aprovada" && atual?.situacao !== "aprovada") avisarIdeia(`Ideia aprovada: "${(atual?.titulo || "").slice(0, 60)}" foi pra aba Aprovar, onde eu crio o post.`);
    await agir("ideia", { id, situacao: ac === "aprovada" && atual?.situacao === "aprovada" ? "nova" : ac });
  } catch (er) { card.querySelector(".estado").textContent = er.message; card.querySelector(".estado").style.color = "var(--erro)"; if (!card.isConnected) { avisarIdeia(er.message); montarIdeias(); } }
});
$("#bloco-ideias").addEventListener("input", (e) => { if (e.target.tagName === "TEXTAREA") { const er = e.target.closest(".caixa-com")?.querySelector(".erro-campo"); if (er) er.textContent = ""; } });

/* ---------- sala de aprovação ---------- */
let salaId = null, legSala = "ig";
const verAnterior = {};
function montarSala() {
  const lista = posts().filter((p) => p.situacao === "aguardando" && p.dia && passaFiltro(filtroDoPost(p)));
  if (!lista.some((p) => p.id === salaId)) salaId = lista[0]?.id || null;
  // Separado por campanha: Conteúdo primeiro, depois cada etiqueta (Planner...), testes no fim.
  const grupoDe = (p) => (ehTeste(p) ? "Testes" : etiquetaDe(p));
  const ordemG = (g) => (g === "Conteúdo" ? 0 : g === "Testes" ? 2 : 1);
  const grupos = [...new Set(lista.map(grupoDe))].sort((a, b) => ordemG(a) - ordemG(b) || a.localeCompare(b));
  $("#escolha-post").innerHTML = lista.length > 1 ? grupos.map((g) => { const l = lista.filter((p) => grupoDe(p) === g); return `<div class="grupo-sala"><h3><i class="bolinha" style="background:${corEtiqueta(g)}"></i>${esc(g)} <span class="mudo">(${l.length})</span></h3><div class="pilulas">${l.map((p) => `<button type="button" aria-pressed="${p.id === salaId}" data-escolher="${p.id}" style="--cor:${corDoPost(p)}">${p.ocupado?.tipo === "produzir_ideia" ? "⏳ " : ""}${esc(p.titulo)}${p.dia ? " · " + diaLegivel(p.dia) : ""}</button>`).join("")}</div></div>`; }).join("") : "";
  const p = postPorId(salaId);
  $("#sala-vazia").hidden = !!p; $("#sala").hidden = !p;
  if (!p) return;
  $("#sala-titulo").innerHTML = (ehTeste(p) ? TAG_TESTE + " " : "") + esc(p.titulo);
  $("#sala-etiqueta").innerHTML = ehTeste(p) ? "" : seletorEtiqueta(p, "sala");
  $("#sala-rejeitar").textContent = "Rejeitar"; $("#sala-rejeitar").dataset.confirmar = "";
  const reel = p.formato === "reel", quadros = reel && !p.video?.url && (p.cards || []).length > 0;
  const produzindo = p.ocupado?.tipo === "produzir_ideia";
  const montandoVideo = p.ocupado?.tipo === "produzir_video";
  $("#sala-producao").hidden = !(produzindo || montandoVideo);
  $("#sala-producao").querySelector("h2").textContent = montandoVideo ? "Claude montando o vídeo" : "Claude criando este post";
  $("#sala-producao-texto").textContent = !E.pcLigado ? "Pedido guardado: o computador está desligado e o Claude começa assim que ele ligar." : montandoVideo ? "Os quadros foram aprovados. O vídeo está sendo montado e aparece aqui pra você assistir e aprovar." : "Os cards, a legenda e o vídeo estão sendo feitos. Quando ficarem prontos, aparecem aqui pra você aprovar.";
  $("#sala-status").hidden = !(quadros && p.status); $("#sala-status").textContent = quadros ? p.status || "" : "";
  $("#massa").hidden = produzindo; $(".legenda-box").hidden = produzindo; $("#sala .final").hidden = produzindo;
  $("#sala-video").hidden = produzindo || !reel || quadros;
  $("#cards").hidden = $("#titulo-cards").hidden = produzindo || (reel && !quadros);
  $$("[data-ver-feed]").forEach((b) => { b.hidden = !podeProvar(p); });
  $("#titulo-cards").textContent = quadros ? "Quadros do vídeo (o desenho de cada cena, ainda não é o vídeo)" : "Ajuste card por card";
  const imagem = p.formato === "imagem" && !(p.cards || []).length;
  $("#sala-capas").hidden = produzindo || !p.capas?.length;
  if (p.capas?.length) {
    $("#sala-capas-titulo").firstChild.textContent = imagem ? "Escolha a imagem " : "Escolha a capa ";
    $("#sala-capas-dica").textContent = imagem ? "São opções do mesmo post com ganchos diferentes. Toque na que vai ser postada." : "Toque na capa que vai abrir o post. A escolhida fica marcada.";
    $("#estado-capa").textContent = p.capa ? `escolhida: ${p.capa}` : "esperando você";
    $("#estado-capa").className = "chip " + (p.capa ? "chip--ok" : "");
    const nomeOp = imagem ? "Opção" : "Capa";
    const html = p.capas.map((c) => { const esc_ = p.capa === c.letra; return `<div class="capa-op${esc_ ? " escolhida" : ""}"><button class="capa-ver" type="button" data-capa-ver="${esc(c.letra)}" aria-label="Ver ${nomeOp.toLowerCase()} ${esc(c.letra)} grande"><img src="${esc(c.url)}" alt="" width="720" height="900" loading="lazy"><span class="lupa" aria-hidden="true"><svg><use href="#i-lupa"/></svg></span></button><span>${nomeOp} ${esc(c.letra)}${c.sugestao ? " · minha sugestão" : ""}</span>${c.texto && c.texto !== "Capa " + c.letra ? `<small>${esc(c.texto)}</small>` : ""}<button class="botao botao--p${esc_ ? " botao--verde" : ""}" type="button" data-capa-sala="${esc(c.letra)}" aria-pressed="${esc_}">${esc_ ? "Escolhida ✓" : "Escolher"}</button></div>`; }).join("");
    if ($("#sala-capas-lista").dataset.html !== html) { $("#sala-capas-lista").dataset.html = html; $("#sala-capas-lista").innerHTML = html; }
  }
  if (reel && p.video) {
    if ($("#sala-video-corpo").dataset.url !== p.video.url) { $("#sala-video-corpo").dataset.url = p.video.url; $("#sala-video-corpo").innerHTML = `<video src="${esc(p.video.url)}" poster="${esc(p.video.poster || "")}" controls playsinline preload="none" width="540" height="960"></video>`; }
    $("#sala-video-nota").textContent = p.nota || "";
  }
  $("#sub-post").textContent = `Versão ${p.versao} · ${formatoTexto(p)}${p.dia ? ` · sugestão: ${diaLegivel(p.dia)}${p.hora ? ", " + p.hora : ""}` : ""}${p.redes?.length ? ` · ${listaRedes(p.redes)}` : ""}`;
  const av = $("#aviso-post"); av.hidden = !(p.ocupado || p.aviso); av.textContent = p.ocupado ? `${ocupadoTexto(p)}. ${p.aviso || ""}` : p.aviso || "";
  const todosOcupados = p.ocupado && ["ajuste_post", "mudar_post", "ajuste_pronto"].includes(p.ocupado.tipo);
  // guarda o que ela já escreveu (ou ditou) nas caixas dos cards antes de redesenhar
  const rascCards = {}; $$("#cards textarea").forEach((t) => { if (t.value) rascCards[t.id] = t.value; });
  $("#cards").innerHTML = (p.cards || []).map((c) => {
    const ver = verAnterior[`${p.id}-${c.n}`] && c.versoes.length > 1 ? c.versoes[c.versoes.length - 2] : versaoAtual(c);
    const ocupado = todosOcupados || (p.ocupado?.tipo === "ajuste_card" && p.ocupado.card === c.n);
    const estado = ocupado ? "Claude refazendo este card" : c.ok ? "Aprovado" : c.versoes.length > 1 ? `Versão ${versaoAtual(c).v} pronta.` : "Esperando você";
    return `<article class="cartao card-ap${c.ok ? " ok" : ""}" data-n="${c.n}">
      <div class="foto"><img src="${esc(ver.url)}" alt="Card ${c.n}" width="720" height="900" loading="lazy">
        <span class="num">${c.n}</span><span class="ver">${c.versoes.length > 1 ? `<span class="chip ${ver === versaoAtual(c) ? "chip--info" : ""}">versão ${ver.v}</span>` : ""}</span>
        <button class="zoom" type="button" data-zoom-src="${esc(ver.url)}" aria-label="Ver o card ${c.n} grande"><svg aria-hidden="true"><use href="#i-lupa"/></svg></button>
        ${ocupado ? `<div class="refazendo">${E.pcLigado ? "Claude refazendo" : "Na fila, esperando<br>o PC ligar"}</div>` : ""}
      </div>
      <p class="estado" style="color:${c.ok ? "var(--ok)" : ocupado ? "var(--atencao)" : ""}">${estado}${c.versoes.length > 1 ? ` <button class="troca-versao" type="button" data-trocar="${c.n}">${verAnterior[`${p.id}-${c.n}`] ? "voltar pra nova" : "ver a anterior"}</button>` : ""}</p>
      <label class="mudo" for="com-card-${p.id}-${c.n}" style="font-weight:800">O que ajustar neste card</label>
      <textarea id="com-card-${p.id}-${c.n}" maxlength="3000" placeholder="${c.n === 1 ? "Aumenta o letreiro de cima" : "Escreva ou fale o que quer mudar"}"></textarea>
      <p class="erro-campo"></p>
      <div class="linha-bt">
        <button class="botao botao--p" type="button" data-ac="enviar"${ocupado ? " disabled" : ""}>Enviar ajuste</button>
        <button class="botao botao--p botao--verde" type="button" data-ac="aprovar"${ocupado ? " disabled" : ""}>${c.ok ? "Desaprovar" : "Aprovar"}</button>
      </div>
    </article>`;
  }).join("");
  $$("#cards textarea").forEach((t) => { if (rascCards[t.id] && !t.value) t.value = rascCards[t.id]; ligarVoz(t); });
  const redes = ["ig", "tt", "pin"].filter((r) => p.legendas?.[r]);
  if (!redes.includes(legSala)) legSala = redes[0] || "ig";
  $("#legenda-abas").innerHTML = redes.length > 1 ? redes.map((r) => `<button type="button" aria-pressed="${r === legSala}" data-leg="${r}">${NOME_REDE[r]}</button>`).join("") : "";
  const t = p.legendas?.[legSala] || "";
  $("#legenda-texto").textContent = t || "Sem legenda ainda.";
  $("#regras").innerHTML = t ? regrasHtml(t) : "";
  const legOcupada = p.ocupado?.tipo === "ajuste_legenda";
  $("#estado-legenda").textContent = legOcupada ? "Claude ajustando" : p.legenda_ok ? "aprovada" : "esperando você";
  $("#estado-legenda").className = "chip " + (legOcupada ? "chip--atencao" : p.legenda_ok ? "chip--ok" : "");
  $("#ok-legenda").textContent = p.legenda_ok ? "Desaprovar legenda" : "Aprovar legenda";
  const contaCards = !reel || quadros;
  const n = contaCards ? (p.cards || []).filter((c) => c.ok).length : 0, total = contaCards ? (p.cards || []).length : 0;
  const temCapa = !!p.capas?.length, capaOk = temCapa && !!p.capa;
  const feitos = n + (p.legenda_ok ? 1 : 0) + (capaOk ? 1 : 0), passos = total + 1 + (temCapa ? 1 : 0);
  $("#cont-cards").textContent = produzindo ? "Claude criando" : feitos === passos ? "tudo aprovado" : [total ? `${n} de ${total} ${quadros ? "quadros" : "cards"}` : "", temCapa ? (capaOk ? "capa ok" : "falta a capa") : "", p.legenda_ok ? "legenda ok" : "falta a legenda"].filter(Boolean).join(" · ");
  $("#cont-cards").className = "chip " + (produzindo ? "chip--info" : feitos === passos ? "chip--ok" : "chip--atencao");
  $("#barra-prog").style.transform = `scaleX(${produzindo ? 0 : feitos / passos})`;
  $("#aprovar-tudo").textContent = quadros ? "Aprovar os quadros e montar o vídeo" : "Aprovar tudo e escolher o dia";
}
$("#sala-capas-lista").addEventListener("click", async (e) => {
  const v = e.target.closest("[data-capa-ver]");
  if (v) {
    const p = postPorId(salaId); if (!p) return;
    const imagem = p.formato === "imagem" && !(p.cards || []).length, rotulo = imagem ? "Opção" : "Capa";
    const grupo = p.capas.map((c) => [c.url, `${rotulo} ${c.letra} em tamanho grande`, c.letra]);
    const alvo = grupo.find((g) => g[2] === v.dataset.capaVer);
    abrirZoom(alvo[0], alvo[1], grupo, { post: p.id, rotulo });
    return;
  }
  const b = e.target.closest("[data-capa-sala]"); if (!b) return;
  if (b.getAttribute("aria-pressed") === "true") return;
  try { await agir("capa", { post: salaId, letra: b.dataset.capaSala }); } catch (er) { $("#erro-capa").textContent = er.message; }
});
$("#com-capa").addEventListener("input", () => { $("#erro-capa").textContent = ""; });
$("#env-capa").addEventListener("click", async () => {
  const t = $("#com-capa").value.trim();
  if (!t) { $("#erro-capa").textContent = "Escreva o ajuste primeiro."; return; }
  try { await agir("ajuste_capa", { post: salaId, texto: t }); $("#com-capa").value = ""; statusLimpo($("#com-capa")); }
  catch (er) { $("#erro-capa").textContent = er.message; }
});
$("#escolha-post").addEventListener("click", (e) => { const b = e.target.closest("[data-escolher]"); if (b) { salaId = b.dataset.escolher; montarSala(); $$("#cards textarea").forEach(ligarVoz); } });
$("#legenda-abas").addEventListener("click", (e) => { const b = e.target.closest("[data-leg]"); if (b) { legSala = b.dataset.leg; montarSala(); $$("#cards textarea").forEach(ligarVoz); } });
$("#cards").addEventListener("input", (e) => { if (e.target.tagName === "TEXTAREA") e.target.closest(".card-ap").querySelector(".erro-campo").textContent = ""; });
$("#cards").addEventListener("click", async (e) => {
  const z = e.target.closest("[data-zoom-src]") || e.target.closest(".card-ap .foto")?.querySelector("[data-zoom-src]");
  if (z) { abrirZoom(z.dataset.zoomSrc, "Card em tamanho grande", $$("#cards [data-zoom-src]").map((b) => [b.dataset.zoomSrc, "Card em tamanho grande"])); return; }
  const tv = e.target.closest("[data-trocar]"); if (tv) { const k = `${salaId}-${tv.dataset.trocar}`; verAnterior[k] = !verAnterior[k]; montarSala(); $$("#cards textarea").forEach(ligarVoz); return; }
  const b = e.target.closest("button[data-ac]"); if (!b) return;
  const art = b.closest(".card-ap"), n = +art.dataset.n, p = postPorId(salaId), c = p.cards.find((x) => x.n === n);
  const t = art.querySelector("textarea"), er = art.querySelector(".erro-campo");
  b.disabled = true;
  try {
    if (b.dataset.ac === "aprovar") await agir("card_ok", { post: p.id, n, ok: !c.ok });
    else { if (!t.value.trim()) { er.textContent = "Escreva o ajuste primeiro."; return; } await agir("ajuste_card", { post: p.id, n, texto: t.value.trim() }); }
  } catch (x) { er.textContent = x.message; } finally { b.disabled = false; }
});
$$("#tipo-massa button").forEach((b) => b.addEventListener("click", () => {
  marcar($("#tipo-massa"), b);
  $("#com-massa").placeholder = DICA[b.dataset.tipo];
  $("#env-massa").textContent = b.dataset.tipo === "sentido" ? "Refazer o post inteiro" : "Aplicar em todos os cards";
}));
$("#com-massa").addEventListener("input", () => { $("#erro-massa").textContent = ""; });
$("#env-massa").addEventListener("click", async () => {
  const t = $("#com-massa").value.trim();
  if (!t) { $("#erro-massa").textContent = "Escreva ou fale o que mudar no post."; return; }
  try { await agir("ajuste_post", { post: salaId, tipo: pressionado("#tipo-massa").dataset.tipo, texto: t }); $("#com-massa").value = ""; statusLimpo($("#com-massa")); }
  catch (er) { $("#erro-massa").textContent = er.message; }
});
$("#com-legenda").addEventListener("input", () => { $("#erro-legenda").textContent = ""; });
$("#env-legenda").addEventListener("click", async () => {
  const t = $("#com-legenda").value.trim();
  if (!t) { $("#erro-legenda").textContent = "Escreva o ajuste primeiro."; return; }
  try { await agir("ajuste_legenda", { post: salaId, rede: legSala, texto: t }); $("#com-legenda").value = ""; statusLimpo($("#com-legenda")); }
  catch (er) { $("#erro-legenda").textContent = er.message; }
});
$("#ok-legenda").addEventListener("click", async () => {
  const p = postPorId(salaId);
  try { await agir("legenda_ok", { post: p.id, ok: !p.legenda_ok }); } catch (er) { $("#erro-legenda").textContent = er.message; }
});
// Um clique: aprova todos os cards e a legenda e abre a escolha do dia.
$("#aprovar-tudo").addEventListener("click", async () => {
  const p = postPorId(salaId), m = $("#msg-final"), b = $("#aprovar-tudo"); if (!p) return;
  const quadros = p.formato === "reel" && !p.video?.url && (p.cards || []).length > 0;
  if (p.capas?.length && !p.capa) { m.textContent = "Escolha a capa primeiro (lá em cima, toque em Escolher embaixo da capa)."; m.style.color = "var(--erro)"; return; }
  if (p.formato === "reel" && !p.video?.url && !quadros) { m.textContent = "O vídeo ainda não está pronto."; m.style.color = "var(--erro)"; return; }
  b.disabled = true;
  try {
    if (quadros) {
      await agir("produzir_video", { post: p.id });
      m.textContent = "Quadros aprovados. Agora eu monto o vídeo e ele volta aqui pra você assistir."; m.style.color = "var(--ok)";
      return;
    }
    if (!((p.cards || []).every((c) => c.ok) && p.legenda_ok)) await agir("aprovar_tudo", { post: p.id });
    m.textContent = "Tudo aprovado. Agora confira o dia e o horário."; m.style.color = "var(--ok)";
    abrirPronto(p.id);
  } catch (er) { m.textContent = er.message; m.style.color = "var(--erro)"; } finally { b.disabled = false; }
});
$("#sala-tirar").addEventListener("click", async () => {
  const m = $("#msg-final");
  try { await agir("tirar_data", { post: salaId }); m.textContent = "Ficou sem data. Está em \"Prontos, esperando dia\", aqui embaixo."; m.style.color = "var(--ok)"; }
  catch (er) { m.textContent = er.message; m.style.color = "var(--erro)"; }
});
$("#sala-rejeitar").addEventListener("click", async () => {
  const b = $("#sala-rejeitar"), m = $("#msg-final");
  if (!b.dataset.confirmar) { b.dataset.confirmar = "1"; b.textContent = "Confirmar: rejeitar este post"; m.textContent = "O post sai da Mesa. Os arquivos ficam guardados no computador."; m.style.color = "var(--erro)"; return; }
  try { await agir("rejeitar", { post: salaId }); m.textContent = "Post rejeitado e tirado da Mesa."; m.style.color = "var(--tinta-suave)"; }
  catch (er) { m.textContent = er.message; m.style.color = "var(--erro)"; }
});
/* etiqueta do post (Planner, Conteúdo, ou uma nova) */
let ppSoDia = false;
function seletorEtiqueta(p, onde) {
  const atual = etiquetaDe(p);
  return `<label class="etiqueta-sel"><span>Etiqueta</span><select data-etiqueta-post="${p.id}" data-onde="${onde}">${etiquetasExistentes().map((e) => `<option${e === atual ? " selected" : ""}>${esc(e)}</option>`).join("")}<option value="__nova">Nova etiqueta...</option></select></label><span class="etiqueta-nova" hidden><input type="text" maxlength="30" placeholder="Nome da campanha" aria-label="Nome da etiqueta nova"><button class="botao botao--p" type="button" data-etiqueta-salvar="${p.id}">Usar</button></span>`;
}
document.addEventListener("change", async (e) => {
  const s = e.target.closest("[data-etiqueta-post]"); if (!s) return;
  const nova = s.parentElement.nextElementSibling;
  if (s.value === "__nova") { nova.hidden = false; nova.querySelector("input").focus(); return; }
  nova.hidden = true;
  try { await agir("etiqueta", { post: s.dataset.etiquetaPost, etiqueta: s.value }); } catch (er) { alert(er.message); }
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-etiqueta-salvar]"); if (!b) return;
  const v = b.previousElementSibling.value.trim(); if (!v) return;
  try { await agir("etiqueta", { post: b.dataset.etiquetaSalvar, etiqueta: v }); } catch (er) { b.previousElementSibling.value = er.message; }
});

/* ---------- reels: baixar o vídeo e copiar a legenda (pedido de 14/12) ---------- */
// Ela posta pelo app do Instagram quando quer música em alta. "Eu postei" marca como publicado e tira da publicação automática.
const nomeArquivo = (t) => (String(t || "reel").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "reel") + ".mp4";
const linkBaixar = (url, titulo) => `${url}${url.includes("?") ? "&" : "?"}download=${encodeURIComponent(nomeArquivo(titulo))}`;
function situacaoReel(p) {
  if (p.situacao === "publicado") return ["chip--ok", "publicado"];
  if (p.situacao === "segurado") return ["chip--erro", "não saiu"];
  if (ehTeste(p)) return ["chip--info", p.situacao === "aguardando" ? "teste, pra você aprovar" : "teste, na fila"];
  if (["aprovado", "agendado"].includes(p.situacao)) return ["chip--info", "sai sozinho"];
  if (p.situacao === "pronto") return ["chip--ok", "aprovado, sem dia"];
  if (p.situacao === "segurado") return ["chip--erro", "não saiu"];
  return ["chip--atencao", "pra aprovar"];
}
function avisoReel(p) {
  if (p.situacao === "publicado") return "";
  if (ehTeste(p)) return "Reel de teste: ele sai sozinho pela fila de testes, não precisa postar.";
  if (["aprovado", "agendado"].includes(p.situacao)) return `Vai sair sozinho ${p.dia ? diaLegivel(p.dia) : ""}${p.hora ? ", " + p.hora : ""}. Se preferir postar você mesma, poste e toque em Eu postei.`;
  if (p.situacao === "aguardando") return "Ainda não foi aprovado na aba Aprovar. Pode baixar e postar mesmo assim.";
  return "";
}
function reelHtml(p) {
  const ch = situacaoReel(p), av = avisoReel(p);
  const ig = p.legendas?.ig || "", tt = p.legendas?.tt || "";
  const podeMarcar = !ehTeste(p) && p.situacao !== "publicado" && !Object.keys(p.links || {}).some((r) => ["ig", "tt", "pin"].includes(r));
  return `<article class="cartao reel-item" data-reel="${p.id}">
    <video src="${esc(p.video.url)}"${p.video.poster ? ` poster="${esc(p.video.poster)}"` : ""} controls playsinline preload="none" width="540" height="960"></video>
    <div style="min-width:0"><h3 class="reel-titulo">${esc(p.titulo)}</h3>
    <p class="mudo">${p.dia ? diaLegivel(p.dia) + (p.hora ? ", " + esc(p.hora) : "") + " · " : ""}<span class="chip ${ch[0]}">${ch[1]}</span></p></div>
    <div class="reel-bts">
      <a class="botao botao--sol" href="${esc(linkBaixar(p.video.url, p.titulo))}" download="${esc(nomeArquivo(p.titulo))}">Baixar o vídeo</a>
      ${ig ? `<button class="botao botao--p" type="button" data-copiar="ig">Copiar a legenda</button>` : `<span class="mudo">Sem legenda ainda.</span>`}
      ${tt && tt !== ig ? `<button class="botao botao--p" type="button" data-copiar="tt">Copiar legenda do TikTok</button>` : ""}
    </div>
    ${ig ? `<details class="reel-leg"><summary>Ver a legenda</summary><div class="legenda-texto">${esc(ig)}</div></details>` : ""}
    ${av ? `<p class="aviso-reel">${esc(av)}</p>` : ""}
    ${podeMarcar ? `<div><button class="botao botao--p botao--verde" type="button" data-postei>Eu postei</button></div>` : ""}
    <p class="estado-reel" aria-live="polite"></p>
  </article>`;
}
function montarReels() {
  const lista = posts().filter((p) => p.video?.url && passaFiltro(filtroDoPost(p)));
  const pra = lista.filter((p) => p.situacao !== "publicado" && !(ehTeste(p) && p.situacao === "segurado")) // teste que não saiu fica de fora.sort((a, b) => (a.dia || "9999").localeCompare(b.dia || "9999"));
  const foi = lista.filter((p) => p.situacao === "publicado").sort((a, b) => (b.dia || "").localeCompare(a.dia || "")).slice(0, 12);
  $("#cont-reels").textContent = pra.length;
  // só redesenha se mudou, pra não parar um vídeo que ela está assistindo
  const h1 = pra.map(reelHtml).join("") || `<p class="mudo">Nenhum vídeo esperando agora. Quando eu terminar um reel, ele aparece aqui.</p>`;
  const h2 = foi.map(reelHtml).join("") || `<p class="mudo">Nenhum ainda.</p>`;
  if ($("#reels-postar").dataset.html !== h1) { $("#reels-postar").dataset.html = h1; $("#reels-postar").innerHTML = h1; }
  if ($("#reels-publicados").dataset.html !== h2) { $("#reels-publicados").dataset.html = h2; $("#reels-publicados").innerHTML = h2; }
}
async function copiarTexto(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch { }
  const a = el("textarea"); a.value = t; a.setAttribute("readonly", ""); a.style.position = "fixed"; a.style.opacity = "0"; document.body.appendChild(a); a.select();
  let ok = false; try { ok = document.execCommand("copy"); } catch { } a.remove(); return ok;
}
$("#tela-reels").addEventListener("click", async (e) => {
  const art = e.target.closest("[data-reel]"); if (!art) return;
  const p = postPorId(art.dataset.reel), est = art.querySelector(".estado-reel"); if (!p) return;
  const c = e.target.closest("[data-copiar]");
  if (c) { const ok = await copiarTexto(p.legendas?.[c.dataset.copiar] || ""); est.textContent = ok ? "Legenda copiada. É só colar no Instagram." : "Não consegui copiar. Abra \"Ver a legenda\" e copie à mão."; est.style.color = ok ? "var(--ok)" : "var(--erro)"; return; }
  const b = e.target.closest("[data-postei]");
  if (b) {
    if (!b.dataset.confirmar) { b.dataset.confirmar = "1"; b.textContent = "Confirmar: já postei este vídeo"; est.textContent = "Ele passa pra Já publicados e não sai mais sozinho em nenhuma rede."; est.style.color = "var(--tinta-suave)"; return; }
    b.disabled = true;
    try { await agir("postei_eu", { post: p.id }); } catch (er) { b.disabled = false; est.textContent = er.message; est.style.color = "var(--erro)"; }
  }
});

/* ---------- feed ---------- */
// Pedido dela (29/12): no feed entra só o que ela já aprovou (aprovado ou agendado), todos, com reels, pra ela ver as cores lado a lado.
const saiNoInsta = (p) => !ehTeste(p) && (!p.redes?.length || p.redes.includes("ig"));
const horaNum = (h = "") => { const m = /(\d+)h(\d*)/.exec(h || ""); return m ? +m[1] * 60 + +(m[2] || 0) : 0; };
const maisNovoAntes = (a, b) => (b.dia || "").localeCompare(a.dia || "") || horaNum(b.hora) - horaNum(a.hora);
function proximosNoFeed() {
  return posts().filter((p) => saiNoInsta(p) && p.dia && p.dia >= E.hoje && ["aprovado", "agendado"].includes(p.situacao)).sort(maisNovoAntes);
}
// O que saiu depois da última foto do painel (feita de manhã) ainda não está em P.feed: vem da própria Mesa.
function saiuDepoisDoPainel() {
  const foto = E.painel?.atualizado_em ? new Date(E.painel.atualizado_em).getTime() : 0;
  return foto ? posts().filter((p) => saiNoInsta(p) && p.situacao === "publicado" && p.publicado_em && new Date(p.publicado_em).getTime() > foto)
    .sort((a, b) => new Date(b.publicado_em) - new Date(a.publicado_em)) : [];
}
// "Ver no feed" (pedido dela, 29/12): testa na grade um post que ainda espera aprovação. Só na tela, nada é salvo.
let prova = null; // { id, letra, dia }
const podeProvar = (p) => !!p && saiNoInsta(p) && p.situacao === "aguardando" && p.ocupado?.tipo !== "produzir_ideia" && !!(p.capas?.length || p.cards?.length || p.video?.poster);
const urlProva = (p) => (p.capas || []).find((c) => c.letra === prova.letra)?.url || thumbDe(p);
function postEmProva() {
  const p = prova && postPorId(prova.id);
  if (!podeProvar(p)) { prova = null; return null; }
  if (!prova.dia || prova.dia < E.hoje) prova.dia = E.hoje;
  return p;
}
function montarProva(p) {
  const cx = $("#prova-feed"); cx.hidden = !p; $(".feed-col").classList.toggle("em-prova", !!p);
  if (!p) { cx.innerHTML = ""; cx.dataset.html = ""; return; }
  const nome = p.formato === "imagem" && !(p.cards || []).length ? "Opção" : "Capa";
  const venceu = p.dia && p.dia < E.hoje;
  const html = `<h2 class="titulo-secao">Testando no feed</h2>
    <p><b>${esc(p.titulo)}</b></p>
    ${(p.capas || []).length > 1 ? `<div class="pilulas" role="group" aria-label="Trocar no teste">${p.capas.map((c) => `<button type="button" aria-pressed="${c.letra === prova.letra}" data-prova-capa="${esc(c.letra)}">${nome} ${esc(c.letra)}</button>`).join("")}</div>` : ""}
    <label class="prova-dia">Se sair no dia <input type="date" id="prova-dia" min="${E.hoje}" value="${prova.dia}"></label>
    <p class="mudo">${venceu ? `A data sugerida (${ddmm(p.dia)}) já passou, então testei como se saísse hoje. ` : ""}É só um teste: nada muda no post.</p>
    <div class="prova-bts"><button class="botao botao--p botao--sol" type="button" data-prova-voltar>Voltar pro post</button><button class="botao botao--p" type="button" data-prova-tirar>Tirar do feed</button></div>`;
  if (cx.dataset.html !== html) { cx.dataset.html = html; cx.innerHTML = html; }
}
function abrirProva(id) {
  const p = postPorId(id); if (!podeProvar(p)) return;
  prova = { id, letra: p.capa || (p.capas || []).find((c) => c.sugestao)?.letra || p.capas?.[0]?.letra || null, dia: p.dia };
  montarFeed();
  location.hash = "feed";
  setTimeout(() => $("#prova-feed").scrollIntoView({ block: "start" }), 80); // depois do mostrar(), que sobe a tela
}
$("#sala").addEventListener("click", (e) => { if (e.target.closest("[data-ver-feed]")) abrirProva(salaId); });
$("#prova-feed").addEventListener("click", (e) => {
  const c = e.target.closest("[data-prova-capa]");
  if (c) { prova.letra = c.dataset.provaCapa; montarFeed(); $(`[data-prova-capa="${CSS.escape(prova.letra)}"]`)?.focus({ preventScroll: true }); return; }
  if (e.target.closest("[data-prova-voltar]")) { salaId = prova.id; montarSala(); location.hash = "aprovar"; return; }
  if (e.target.closest("[data-prova-tirar]")) { prova = null; montarFeed(); }
});
$("#prova-feed").addEventListener("change", (e) => { if (e.target.id === "prova-dia" && prova && e.target.value) { prova.dia = e.target.value; montarFeed(); } });
function montarFeed() {
  const P = E.painel?.dados || {};
  $("#ig-conta").textContent = P.conta || "criatividadesbiblicas";
  $("#ig-posts").textContent = fmt(P.posts); $("#ig-seg").textContent = P.seguidores >= 1000 ? `${(P.seguidores / 1000).toFixed(1).replace(".", ",")} mil` : fmt(P.seguidores);
  const prox = proximosNoFeed(), emProva = postEmProva();
  montarProva(emProva);
  const futuros = [...prox, ...(emProva ? [{ ...emProva, dia: prova.dia, provando: true }] : [])].sort(maisNovoAntes);
  const tiles = [
    ...futuros.map((p) => ({ url: p.provando ? urlProva(p) : thumbDe(p), titulo: p.titulo, data: diaLegivel(p.dia), selo: p.provando ? "testando" : ddmm(p.dia), proximo: true, provando: p.provando, reel: p.formato === "reel" })),
    ...saiuDepoisDoPainel().map((p) => ({ url: thumbDe(p), titulo: p.titulo, data: diaLegivel(isoBR(p.publicado_em).slice(0, 10)), reel: p.formato === "reel" })),
    ...(P.feed || []).map((f) => ({ url: f.url, titulo: f.titulo, data: f.data, reel: f.reel })),
  ];
  $("#ig-grade").innerHTML = tiles.map((t, i) => `<button type="button" class="${t.proximo ? "proximo" : ""}${t.provando ? " provando" : ""}" data-tile="${i}" title="${esc(t.data)} · ${esc(t.titulo)}" aria-label="${t.proximo ? (t.provando ? "Testando no dia " : "Agendado pra ") + esc(t.data) : "Post de " + esc(t.data)}: ${esc(t.titulo)}. Toque pra ver inteiro">${t.proximo ? `<span class="selo">${esc(t.selo)}</span>` : ""}${t.reel ? '<svg class="reel" aria-hidden="true"><use href="#i-reel"/></svg>' : ""}<img src="${esc(t.url)}" alt="" width="480" height="600" loading="lazy"></button>`).join("");
  $("#ig-grade").dataset.tiles = JSON.stringify(tiles.map((t) => [t.url, t.data, t.titulo]));
  $("#proximos-feed").innerHTML = prox.length ? [...prox].reverse().map((p) => `<div class="pedido-l"><span style="min-width:0"><b>${esc(p.titulo)}</b><br><span class="mudo">${diaLegivel(p.dia)}${p.hora ? ", " + esc(p.hora) : ""} · ${esc(formatoTexto(p))}</span></span><button class="botao botao--p botao--sol" type="button" data-pronto="${p.id}">Abrir</button></div>`).join("") : `<p class="mudo">Nenhum post aprovado com dia marcado ainda. Quando você aprovar um, ele aparece aqui e na grade.</p>`;
}
$("#ig-grade").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tile]"); if (!b) return;
  const todos = JSON.parse($("#ig-grade").dataset.tiles);
  const [s, d, t] = todos[+b.dataset.tile];
  abrirZoom(s, `${d}: ${t}`, todos.map(([u, dd, tt]) => [u, `${dd}: ${tt}`]));
});
$$("[data-grade]").forEach((b) => b.addEventListener("click", () => {
  marcar(b.parentElement, b);
  const inteiro = b.dataset.grade === "inteiro";
  $("#ig-grade").classList.toggle("inteiro", inteiro);
  $("#nota-grade").textContent = inteiro ? "Aqui cada post aparece inteiro, do tamanho que foi feito. No perfil, o Instagram corta uma faixa fina das laterais." : "No perfil, o Instagram mostra cada post um pouco mais estreito e corta uma faixa fina das laterais. Toque num post pra ver ele inteiro.";
}));
$("#tam-cel").addEventListener("input", (e) => $("#celular").style.setProperty("--larg", e.target.value + "px"));

/* ---------- falar em vez de digitar ----------
   Do jeito do app do Claude: toca no microfone, fala o quanto quiser (pode pausar pra pensar),
   toca de novo pra parar. O texto aparece na caixa enquanto ela fala e fica lá pra conferir e enviar.
   O navegador desliga a escuta sozinho depois de um silêncio: aqui ela é religada até ela tocar em parar.
   O alvo é guardado pelo id da caixa, porque a tela se redesenha e a caixa antiga deixa de existir. */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const ANDROID = /Android/i.test(navigator.userAgent); // no Android o modo contínuo repete frases; lá cada fala é uma rodada
let voz = null; // { id, base, feito, sessao, rec, rodadas, falhas, parando }
const gravando = () => !!voz;
const statusDe = (t) => t?.closest(".campo-voz")?.nextElementSibling;
const juntar = (...l) => l.map((x) => (x || "").trim()).filter(Boolean).join(" ");
const caixaVoz = () => (voz ? document.getElementById(voz.id) : null);
function avisoVoz(t, msg, gravandoAgora) { const s = statusDe(t); if (s?.classList.contains("voz-status")) { s.textContent = msg; s.classList.toggle("gravando", !!gravandoAgora); } }
function statusLimpo(t) { avisoVoz(t, ""); }
function pintarMic() {
  $$(".mic").forEach((m) => {
    const on = !!voz && m.closest(".campo-voz")?.querySelector("textarea")?.id === voz.id;
    m.setAttribute("aria-pressed", on ? "true" : "false");
    m.setAttribute("aria-label", on ? "Parar de gravar" : "Falar em vez de digitar");
    m.title = on ? "Parar de gravar" : "Falar em vez de digitar";
  });
  const t = caixaVoz(); if (t && !voz.parando) avisoVoz(t, "● Gravando. Pode falar e pausar à vontade. Toque no botão vermelho pra parar.", true);
}
function escreverAoVivo() { const t = caixaVoz(); if (!t) return; t.value = juntar(voz.base, voz.feito, voz.sessao); t.scrollTop = t.scrollHeight; }
function ligarVoz(t) {
  if (t.closest(".campo-voz")) return;
  if (!t.id) t.id = "voz-" + Math.random().toString(36).slice(2, 9);
  const w = el("div", { class: "campo-voz" }); t.parentNode.insertBefore(w, t); w.appendChild(t);
  const b = el("button", { type: "button", class: "mic", "aria-pressed": "false", "aria-label": "Falar em vez de digitar", title: "Falar em vez de digitar" }, '<svg aria-hidden="true"><use href="#i-mic"/></svg>');
  w.appendChild(b); w.after(el("p", { class: "voz-status", "aria-live": "polite" }));
  b.addEventListener("click", (e) => { e.stopPropagation(); clicarMic(t.id); });
  if (voz && voz.id === t.id) pintarMic(); // a tela se redesenhou no meio da gravação
}
const SEM_VOZ = "Este navegador não grava voz. Use o microfone do próprio teclado pra ditar.";
function clicarMic(id) {
  const t = document.getElementById(id); if (!t) return;
  if (!SR) { t.focus(); avisoVoz(t, SEM_VOZ); return; }
  if (voz && voz.id === id) { pararVoz(); return; }
  if (voz) terminarVoz(); // estava gravando em outra caixa: fecha aquela primeiro
  voz = { id, base: t.value, feito: "", sessao: "", rec: null, rodadas: 0, falhas: 0, parando: false };
  pintarMic();
  abrirEscuta();
}
function abrirEscuta() {
  if (!voz || voz.parando) return;
  if (!caixaVoz()) { terminarVoz(); return; } // a caixa sumiu (trocou de post)
  const r = new SR(), v = voz; v.rec = r;
  r.lang = "pt-BR"; r.interimResults = true; r.continuous = !ANDROID; r.maxAlternatives = 1;
  r.onresult = (ev) => {
    if (voz !== v || v.rec !== r) return;
    const partes = []; for (let i = 0; i < ev.results.length; i++) partes.push(ev.results[i][0].transcript);
    v.sessao = juntar(...partes); v.falhas = 0; escreverAoVivo();
  };
  r.onerror = (ev) => {
    if (voz !== v || v.rec !== r) return;
    if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
      const t = caixaVoz();
      terminarVoz(v.rodadas ? "Parei de gravar. O que você falou ficou na caixa; toque no microfone pra continuar." : "O microfone não está liberado. Toque no cadeado ao lado do endereço do site e libere o microfone.");
      return void t;
    }
    if (ev.error !== "no-speech" && ev.error !== "aborted") v.falhas++;
  };
  r.onend = () => {
    if (voz !== v || v.rec !== r) return;
    v.feito = juntar(v.feito, v.sessao); v.sessao = ""; v.rec = null; v.rodadas++;
    if (v.parando) { terminarVoz(); return; }
    if (v.falhas >= 4) { terminarVoz("A internet falhou e parei de gravar. O que você falou ficou na caixa."); return; }
    setTimeout(abrirEscuta, v.falhas ? 600 * v.falhas : 120); // religa: ela ainda não tocou em parar
  };
  try { r.start(); } catch { v.rec = null; if (v.rodadas) setTimeout(abrirEscuta, 400); else terminarVoz(SEM_VOZ); }
}
// Parar pelo botão: espera o navegador entregar a última frase (até 1,5 s) e fecha.
function pararVoz() {
  if (!voz) return;
  const v = voz; v.parando = true; pintarMic();
  const t = caixaVoz(); if (t) avisoVoz(t, "Terminando de escrever...");
  if (v.rec) { try { v.rec.stop(); } catch { terminarVoz(); return; } setTimeout(() => { if (voz === v) terminarVoz(); }, 1500); }
  else terminarVoz();
}
// Fecha na hora, guardando na caixa tudo o que já apareceu.
function terminarVoz(msg) {
  if (!voz) return;
  const v = voz; voz = null;
  if (v.rec) { try { v.rec.abort(); } catch { } }
  const t = document.getElementById(v.id);
  if (t) {
    t.value = juntar(v.base, v.feito, v.sessao);
    t.dispatchEvent(new Event("input", { bubbles: true }));
    avisoVoz(t, msg || (juntar(v.feito, v.sessao) ? "Pronto. Confira o texto e toque em Enviar." : "Não ouvi nada. Toque no microfone e fale de novo."));
  }
  pintarMic();
}
// Tocou em qualquer outro botão (Enviar, Aprovar...) com o microfone ligado: fecha antes, pra o texto ir inteiro.
document.addEventListener("click", (e) => { if (voz && e.target.closest("button") && !e.target.closest(".mic")) terminarVoz(); }, true);
// Começou a digitar na caixa que está gravando: para a gravação e deixa ela editar.
document.addEventListener("beforeinput", (e) => { if (voz && e.isTrusted && e.target.id === voz.id) terminarVoz(); }, true);

/* ---------- início ---------- */
mostrar();
carregar();
