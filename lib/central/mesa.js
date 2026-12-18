// Mesa de Postagens: acesso do servidor ao banco (Supabase REST, chave de servidor). Nunca importar em cliente.
import { criarPedido } from "./caderno";
import { faltaPraAgendar, textoRecado, diaLegivel, listaRedes, HORA_OK, DIA_OK, REDES } from "./mesa-regras";

const base = () => process.env.SUPABASE_URL;
const chave = () => process.env.SUPABASE_SERVICE_ROLE_KEY;
const cab = (extra = {}) => ({ apikey: chave(), Authorization: `Bearer ${chave()}`, "Content-Type": "application/json", ...extra });

async function rest(caminho, { method = "GET", body, prefer, fetchFn = fetch } = {}) {
  const r = await fetchFn(`${base()}/rest/v1/${caminho}`, {
    method, headers: cab(prefer ? { Prefer: prefer } : {}), cache: "no-store",
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10000),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`banco ${r.status}`);
  return t ? JSON.parse(t) : null;
}

const UUID = /^[0-9a-f-]{36}$/i;
const PC_LIGADO_MS = 3 * 60 * 1000;
const hojeBR = (agora = new Date()) => new Date(agora.getTime() - 3 * 3600e3).toISOString().slice(0, 10);
const somaDias = (iso, n) => new Date(new Date(`${iso}T12:00:00Z`).getTime() + n * 864e5).toISOString().slice(0, 10);

export async function estadoMesa({ fetchFn = fetch, agora = new Date() } = {}) {
  if (!base() || !chave()) return { erro: "A Mesa ainda não está ligada ao banco." };
  const hoje = hojeBR(agora);
  const de = `${somaDias(hoje, -10)}T00:00:00-03:00`, ate = `${somaDias(hoje, 60)}T23:59:59-03:00`;
  const o = { fetchFn };
  const [posts, ideias, pedidos, painel, agenda, vigia] = await Promise.all([
    rest("mesa_posts?situacao=neq.arquivado&select=*&order=dia.asc.nullslast,criado_em.asc&limit=200", o),
    rest("mesa_ideias?situacao=neq.usada&select=*&order=data.asc.nullslast,criado_em.asc&limit=200", o),
    rest("mesa_pedidos?select=id,tipo,texto,dados,situacao,resposta,criado_em,atualizado_em,post_id&order=criado_em.desc&limit=25", o),
    rest("mesa_painel?id=eq.instagram&select=dados,atualizado_em", o),
    rest(`central_itens?tipo=eq.post&prazo=gte.${encodeURIComponent(de)}&prazo=lte.${encodeURIComponent(ate)}&situacao=not.in.(arquivado,ignorado)&select=id,titulo,contexto,prazo,situacao&order=prazo.asc&limit=300`, o),
    rest("central_vigia?select=visto_em&id=eq.pc", o).catch(() => []),
  ]);
  const visto = vigia?.[0]?.visto_em ? new Date(vigia[0].visto_em).getTime() : null;
  await repassarErrosDoVigia(pedidos, posts, o).catch(() => {});
  return { hoje, posts, ideias, pedidos, painel: painel[0] || null, agenda, pcLigado: visto !== null && agora.getTime() - visto < PC_LIGADO_MS };
}

// Se o vigia não conseguiu entregar o recado (ex.: Claude do PC deslogado), o pedido da Mesa mostra o erro
// em vez de ficar "Claude fazendo" pra sempre, e o post fica livre pra pedir de novo.
async function repassarErrosDoVigia(pedidos, posts, o) {
  const abertos = pedidos.filter((p) => ["novo", "com_claude"].includes(p.situacao) && p.tipo !== "agendar");
  if (!abertos.length) return;
  const recados = await rest(`central_pedidos?tipo=eq.recado&situacao=eq.erro&texto=like.${encodeURIComponent("[Mesa de Postagens]*")}&select=texto,resposta&order=criado_em.desc&limit=50`, o);
  for (const p of abertos) {
    const r = recados.find((x) => String(x.texto || "").startsWith(`[Mesa de Postagens] Pedido ${p.id}`));
    if (!r) continue;
    const resposta = `Não deu certo: ${r.resposta || "o computador não conseguiu fazer o pedido."} Depois de resolver, mande o pedido de novo.`;
    await rest(`mesa_pedidos?id=eq.${p.id}`, { ...o, method: "PATCH", body: { situacao: "erro", resposta }, prefer: "return=minimal" });
    p.situacao = "erro"; p.resposta = resposta;
    const post = posts.find((x) => x.id === p.post_id && x.ocupado?.pedido === p.id);
    if (post) {
      await rest(`mesa_posts?id=eq.${post.id}`, { ...o, method: "PATCH", body: { ocupado: null, aviso: resposta }, prefer: "return=minimal" });
      post.ocupado = null; post.aviso = resposta;
    }
  }
}

async function lerPost(id, o) {
  if (!UUID.test(id || "")) return null;
  const l = await rest(`mesa_posts?id=eq.${id}&select=*`, o);
  return l[0] || null;
}
const mudarPost = (id, campos, o) => rest(`mesa_posts?id=eq.${id}`, { ...o, method: "PATCH", body: campos, prefer: "return=minimal" });

// Grava o pedido e manda pro Claude do PC como recado (o vigia entrega).
async function pedirAoClaude({ tipo, post, texto, dados = {} }, o) {
  const [p] = await rest("mesa_pedidos", { ...o, method: "POST", prefer: "return=representation", body: [{ tipo, post_id: post?.id || null, texto: texto || null, dados }] });
  if (process.env.MESA_SEM_RECADO !== "1") {
    const ok = await criarPedido("recado", textoRecado(p, post), { fetchFn: o.fetchFn });
    if (!ok) {
      await rest(`mesa_pedidos?id=eq.${p.id}`, { ...o, method: "PATCH", body: { situacao: "erro", resposta: "Não consegui avisar o computador. Tente de novo." }, prefer: "return=minimal" });
      throw new Error("Não consegui mandar o pedido pro computador agora. Tente de novo.");
    }
  }
  return p;
}

export const slugDaIdeia = (id) => `ideia-${String(id).slice(0, 8)}`;
export function formatoDaIdeia(f = "") {
  if (/reel|v[ií]deo|anima/i.test(f)) return "reel";
  if (/imagem|foto|única|unica/i.test(f)) return "imagem";
  return "carrossel";
}
const vazio = (p) => !(p.cards || []).length && !(p.capas || []).length && !p.video?.url && !Object.keys(p.legendas || {}).length;

async function produzirIdeia(id, o) {
  const [ideia] = await rest(`mesa_ideias?id=eq.${id}&select=*`, o); if (!ideia) return;
  const slug = slugDaIdeia(ideia.id);
  const [ja] = await rest(`mesa_posts?slug=eq.${slug}&select=*`, o);
  // Já está na aba Aprovar: só manda de novo se ficou vazio e sem pedido andando (ex.: o aviso ao PC falhou).
  if (ja && ja.situacao !== "arquivado" && (!vazio(ja) || ja.ocupado)) return;
  const formato = formatoDaIdeia(ideia.formato || "");
  const linha = {
    slug, titulo: limpo(ideia.titulo, 200), formato, trilha: ideia.trilha ? String(ideia.trilha).toLowerCase() : null,
    situacao: "aguardando", dia: DIA_OK.test(ideia.data || "") ? ideia.data : null, hora: HORA_OK.test(ideia.hora || "") ? ideia.hora : null,
    etiqueta: ideia.etiqueta || (/planner/i.test(ideia.titulo || "") ? "Planner" : "Conteúdo"), cards: [], capas: [], capa: null, video: null, legendas: {}, legenda_ok: false, versao: 1,
    status: "ideia aprovada; Claude criando", aviso: null, ocupado: null, fonte: null, nota: null,
  };
  const [post] = await rest("mesa_posts?on_conflict=slug", { ...o, method: "POST", prefer: "resolution=merge-duplicates,return=representation", body: [linha] });
  const quando = linha.dia ? `${diaLegivel(linha.dia)} ${linha.hora || ""}`.trim() : "";
  const p = await pedirAoClaude({ tipo: "produzir_ideia", post, texto: ideia.porque ? `Motivo da ideia: ${limpo(ideia.porque, 600)}` : "", dados: { ideia: `${ideia.titulo} (${ideia.id})`, formato: ideia.formato || formato, quando, semana: ideia.semana, campanha: linha.etiqueta } }, o);
  await mudarPost(post.id, { ocupado: { pedido: p.id, tipo: "produzir_ideia" } }, o);
}

// Ela desfez a aprovação: se o post ainda não tem nada, sai da aba Aprovar e o pedido é cancelado.
async function cancelarProducao(id, o) {
  if (!UUID.test(id || "")) return;
  const [post] = await rest(`mesa_posts?slug=eq.${slugDaIdeia(id)}&situacao=eq.aguardando&select=*`, o);
  if (!post || !vazio(post)) return;
  await mudarPost(post.id, { situacao: "arquivado", ocupado: null, status: "ideia desaprovada por você" }, o);
  if (post.ocupado?.pedido) await rest(`mesa_pedidos?id=eq.${post.ocupado.pedido}&situacao=in.(novo,com_claude)`, { ...o, method: "PATCH", body: { situacao: "feito", resposta: "Cancelado: você desaprovou a ideia." }, prefer: "return=minimal" });
}

const limpo = (t, max = 3000) => String(t || "").trim().slice(0, max);
const erro = (mensagem) => ({ erro: mensagem });

export async function acaoMesa(corpo, { fetchFn = fetch } = {}) {
  if (!base() || !chave()) return erro("A Mesa ainda não está ligada ao banco.");
  const o = { fetchFn };
  const { acao } = corpo || {};
  const texto = limpo(corpo?.texto);

  if (acao === "card_ok") {
    const post = await lerPost(corpo.post, o); if (!post) return erro("Post não encontrado.");
    const cards = (post.cards || []).map((c) => (c.n === Number(corpo.n) ? { ...c, ok: !!corpo.ok } : c));
    await mudarPost(post.id, { cards }, o);
    return { ok: true };
  }
  if (acao === "legenda_ok") {
    const post = await lerPost(corpo.post, o); if (!post) return erro("Post não encontrado.");
    await mudarPost(post.id, { legenda_ok: !!corpo.ok }, o);
    return { ok: true };
  }
  if (acao === "capa") {
    const post = await lerPost(corpo.post, o); if (!post) return erro("Post não encontrado.");
    if (!(post.capas || []).some((c) => c.letra === corpo.letra)) return erro("Essa capa não existe.");
    await mudarPost(post.id, { capa: corpo.letra }, o);
    return { ok: true };
  }
  if (acao === "produzir_video") {
    // Reel: ela aprovou os quadros (desenho das cenas) e a legenda; o Claude do PC monta o vídeo.
    const post = await lerPost(corpo.post, o); if (!post) return erro("Post não encontrado.");
    if (post.formato !== "reel" || post.video?.url) return erro("Esse post já tem o vídeo.");
    if (post.ocupado) return erro("Espere o pedido que está sendo feito ficar pronto.");
    const p = await pedirAoClaude({ tipo: "produzir_video", post, texto: "Quadros e legenda aprovados: montar o vídeo no padrão da casa e subir na Mesa pra ela assistir." }, o);
    await mudarPost(post.id, { cards: (post.cards || []).map((c) => ({ ...c, ok: true })), legenda_ok: true, ocupado: { pedido: p.id, tipo: "produzir_video" }, aviso: null, status: "quadros aprovados por você; Claude montando o vídeo" }, o);
    return { ok: true };
  }
  if (["ajuste_card", "ajuste_post", "ajuste_legenda", "ajuste_pronto", "ajuste_capa"].includes(acao)) {
    const post = await lerPost(corpo.post, o); if (!post) return erro("Post não encontrado.");
    if (!texto) return erro("Escreva ou fale o que mudar.");
    const dados = {};
    if (acao === "ajuste_card") dados.card = Number(corpo.n);
    if (acao === "ajuste_post") dados.tipo = corpo.tipo === "todos" ? "todos" : "sentido";
    if (acao === "ajuste_legenda") dados.rede = REDES.includes(corpo.rede) ? corpo.rede : "ig";
    const p = await pedirAoClaude({ tipo: acao, post, texto, dados }, o);
    const ocupado = { pedido: p.id, tipo: acao, card: dados.card || null };
    const extra = acao === "ajuste_post" ? { cards: (post.cards || []).map((c) => ({ ...c, ok: false })), ...(dados.tipo === "sentido" ? { legenda_ok: false } : {}) } : {};
    if (acao === "ajuste_card") extra.cards = (post.cards || []).map((c) => (c.n === dados.card ? { ...c, ok: false } : c));
    if (acao === "ajuste_legenda") extra.legenda_ok = false;
    if (acao === "ajuste_capa") extra.capa = null;
    await mudarPost(post.id, { ocupado, aviso: `Pedido enviado: "${texto.slice(0, 90)}"`, ...extra }, o);
    return { ok: true };
  }
  if (acao === "mudar_post") {
    const tipo = corpo.tipo === "todos" ? "todos" : "sentido";
    if (!texto) return erro("Escreva ou fale o que mudar no post.");
    const ids = Array.isArray(corpo.posts) ? corpo.posts.slice(0, 5) : [];
    const ideias = Array.isArray(corpo.ideias) ? corpo.ideias.filter((x) => UUID.test(x)).slice(0, 5) : [];
    if (!ids.length && !ideias.length) return erro("Marque o post que você quer mudar.");
    for (const id of ids) {
      const post = await lerPost(id, o); if (!post) continue;
      const p = await pedirAoClaude({ tipo: "mudar_post", post, texto, dados: { tipo } }, o);
      await mudarPost(post.id, { ocupado: { pedido: p.id, tipo: "mudar_post" }, aviso: `Pedido feito na aba Pedido: "${texto.slice(0, 90)}"`, cards: (post.cards || []).map((c) => ({ ...c, ok: false })) }, o);
    }
    for (const id of ideias) {
      const [ideia] = await rest(`mesa_ideias?id=eq.${id}&select=*`, o); if (!ideia) continue;
      await rest(`mesa_ideias?id=eq.${id}`, { ...o, method: "PATCH", body: { situacao: "comentada", comentario: texto }, prefer: "return=minimal" });
      await pedirAoClaude({ tipo: "comentario_ideia", texto, dados: { ideia: `${ideia.titulo} (${ideia.id})` } }, o);
    }
    return { ok: true };
  }
  if (acao === "agendar") {
    const post = await lerPost(corpo.post, o); if (!post) return erro("Post não encontrado.");
    const dia = String(corpo.dia || ""), hora = String(corpo.hora || ""), redes = Array.isArray(corpo.redes) ? corpo.redes : [];
    const falta = faltaPraAgendar(post, { dia, hora, redes });
    if (falta.length) return erro(`Ainda falta: ${falta.join(", ")}.`);
    if (post.tipo === "teste") {
      // Reel de teste: a fila do PC pega na próxima rodada (até 5 min) e publica sozinha no horário aprovado.
      if (post.situacao === "publicado") return erro("Esse reel de teste já foi publicado.");
      await mudarPost(post.id, { situacao: "aprovado", dia, hora, redes, aviso: null, status: "aprovado por você, entrando na fila" }, o);
      return { ok: true };
    }
    // Desde 06/12: aprovar com dia e hora = agendar. O PC (ferramentas/mesa/agendar.mjs) publica sozinho na hora.
    if (Object.keys(post.links || {}).some((r) => ["ig", "tt", "pin"].includes(r))) return erro("Esse post já começou a sair nas redes. Me peça pelo recado pra mexer nele.");
    await mudarPost(post.id, { situacao: "aprovado", dia, hora, redes, aviso: null, status: `agendado: sai sozinho ${diaLegivel(dia)}, ${hora}` }, o);
    return { ok: true };
  }
  if (acao === "tirar_agenda") {
    const post = await lerPost(corpo.post, o); if (!post) return erro("Post não encontrado.");
    if (post.tipo === "teste") {
      if (post.situacao === "publicado") return erro("Esse reel de teste já foi publicado.");
      // Volta a esperar aprovação; na próxima rodada a fila do PC deixa de publicar.
      await mudarPost(post.id, { situacao: "aguardando", legenda_ok: false, status: "esperando você" }, o);
      return { ok: true };
    }
    if (post.situacao === "agendado") return erro("Esse post já foi agendado nas redes. Me peça pelo recado pra tirar de lá.");
    // Já estava aprovado: volta pra prateleira de prontos, onde dá pra escolher outro dia.
    await mudarPost(post.id, { situacao: "pronto", dia: null, hora: null }, o);
    await rest(`central_itens?origem=eq.claude&id_externo=eq.mesa-agendar-${post.id}`, { ...o, method: "PATCH", body: { situacao: "arquivado" }, prefer: "return=minimal" });
    await rest(`mesa_pedidos?post_id=eq.${post.id}&tipo=eq.agendar&situacao=eq.novo`, { ...o, method: "PATCH", body: { situacao: "feito", resposta: "Você tirou da agenda." }, prefer: "return=minimal" });
    return { ok: true };
  }
  if (acao === "aprovar_tudo") {
    const post = await lerPost(corpo.post, o); if (!post) return erro("Post não encontrado.");
    if (post.ocupado) return erro("Espere o ajuste que está sendo feito ficar pronto.");
    await mudarPost(post.id, { cards: (post.cards || []).map((c) => ({ ...c, ok: true })), legenda_ok: true }, o);
    return { ok: true };
  }
  if (acao === "rejeitar") {
    // Sai da Mesa (arquivado). Os arquivos continuam no computador e no banco: dá pra recuperar.
    const post = await lerPost(corpo.post, o); if (!post) return erro("Post não encontrado.");
    if (post.situacao === "publicado") return erro("Esse post já foi publicado.");
    if (Object.keys(post.links || {}).some((r) => ["ig", "tt", "pin"].includes(r))) return erro("Esse post já começou a sair nas redes. Me peça pelo recado pra tirar de lá.");
    await mudarPost(post.id, { situacao: "arquivado", status: "rejeitado por você", ocupado: null }, o);
    await rest(`central_itens?origem=eq.claude&id_externo=eq.mesa-agendar-${post.id}`, { ...o, method: "PATCH", body: { situacao: "arquivado" }, prefer: "return=minimal" });
    return { ok: true };
  }
  if (acao === "postei_eu") {
    // Ela postou o reel pelo app do Instagram (música em alta): marca como publicado e tira da publicação automática.
    const post = await lerPost(corpo.post, o); if (!post) return erro("Post não encontrado.");
    if (post.tipo === "teste") return erro("Reel de teste sai sozinho pela fila de testes.");
    if (post.situacao === "publicado") return erro("Esse post já está como publicado.");
    if (Object.keys(post.links || {}).some((r) => ["ig", "tt", "pin"].includes(r))) return erro("Esse post já começou a sair sozinho nas redes. Me peça pelo recado pra ver.");
    await mudarPost(post.id, { situacao: "publicado", publicado_em: new Date().toISOString(), dia: post.dia || hojeBR(), status: "postado por você no Instagram", aviso: null, ocupado: null }, o);
    await rest(`central_itens?origem=eq.claude&id_externo=eq.mesa-agendar-${post.id}`, { ...o, method: "PATCH", body: { situacao: "arquivado" }, prefer: "return=minimal" });
    return { ok: true };
  }
  if (acao === "tirar_data") {
    // Fica sem dia, na prateleira "Prontos, esperando dia", até ela escolher.
    const post = await lerPost(corpo.post, o); if (!post) return erro("Post não encontrado.");
    if (post.situacao === "publicado") return erro("Esse post já foi publicado.");
    if (Object.keys(post.links || {}).some((r) => ["ig", "tt", "pin"].includes(r))) return erro("Esse post já começou a sair nas redes. Me peça pelo recado pra tirar de lá.");
    // Agendado e ainda não saiu: a fila é nossa, então tirar a data já cancela (nada pra apagar nas redes).
    const situacao = post.tipo === "teste" ? "aguardando" : ["aprovado", "agendado"].includes(post.situacao) ? "pronto" : post.situacao;
    await mudarPost(post.id, { dia: null, hora: null, situacao }, o);
    await rest(`central_itens?origem=eq.claude&id_externo=eq.mesa-agendar-${post.id}`, { ...o, method: "PATCH", body: { situacao: "arquivado" }, prefer: "return=minimal" });
    return { ok: true };
  }
  if (acao === "definir_dia") {
    // Post ainda não aprovado: escolhe o dia e ele volta pra Sala de aprovação.
    const post = await lerPost(corpo.post, o); if (!post) return erro("Post não encontrado.");
    const dia = String(corpo.dia || ""), hora = String(corpo.hora || ""), redes = Array.isArray(corpo.redes) ? corpo.redes : [];
    const f = [];
    if (!DIA_OK.test(dia)) f.push("o dia");
    if (!HORA_OK.test(hora)) f.push("o horário");
    if (!redes.length || redes.some((r) => !REDES.includes(r))) f.push("onde vai sair");
    if (f.length) return erro(`Ainda falta: ${f.join(", ")}.`);
    await mudarPost(post.id, { dia, hora, redes }, o);
    return { ok: true };
  }
  if (acao === "etiqueta") {
    const post = await lerPost(corpo.post, o); if (!post) return erro("Post não encontrado.");
    const etiqueta = limpo(corpo.etiqueta, 30);
    if (!etiqueta) return erro("Escreva o nome da etiqueta.");
    await mudarPost(post.id, { etiqueta }, o);
    return { ok: true };
  }
  if (acao === "pedido_semana") {
    const semana = limpo(corpo.semana, 40);
    if (!semana) return erro("Escolha a semana do pedido.");
    if (!texto) return erro("Escreva ou fale o que você quer pra essa semana.");
    const fontes = Array.isArray(corpo.fontes) ? corpo.fontes.map((f) => limpo(f, 80)).filter(Boolean).slice(0, 8) : [];
    const campanha = ["Conteúdo", "Planner", "Testes"].includes(corpo.campanha) ? corpo.campanha : "Conteúdo";
    await pedirAoClaude({ tipo: "semana", texto, dados: { semana, fontes, campanha } }, o);
    return { ok: true };
  }
  if (acao === "ideia") {
    if (!UUID.test(corpo.id || "")) return erro("Ideia não encontrada.");
    const situacao = ["aprovada", "guardada", "descartada", "nova"].includes(corpo.situacao) ? corpo.situacao : null;
    if (!situacao) return erro("Escolha o que fazer com a ideia.");
    await rest(`mesa_ideias?id=eq.${corpo.id}`, { ...o, method: "PATCH", body: { situacao }, prefer: "return=minimal" });
    // Desde 07/12: ideia aprovada vai direto pra aba Aprovar e o Claude cria o post (cards, legenda, vídeo).
    if (situacao === "aprovada") await produzirIdeia(corpo.id, o);
    else await cancelarProducao(corpo.id, o);
    // Descartou contando o motivo: o Claude traz outra ideia pro mesmo dia.
    if (situacao === "descartada" && texto) {
      const [ideia] = await rest(`mesa_ideias?id=eq.${corpo.id}&select=*`, o);
      if (ideia) {
        await rest(`mesa_ideias?id=eq.${ideia.id}`, { ...o, method: "PATCH", body: { comentario: texto }, prefer: "return=minimal" });
        await pedirAoClaude({ tipo: "comentario_ideia", texto: `Ela descartou esta ideia. Motivo: ${texto}. Trazer outra ideia no lugar, pro mesmo dia, olhando o calendário e variando o formato.`, dados: { ideia: `${ideia.titulo} (${ideia.id})`, semana: ideia.semana, quando: `${diaLegivel(ideia.data)} ${ideia.hora || ""}`.trim() } }, o);
      }
    }
    return { ok: true };
  }
  if (acao === "ideia_formato") {
    if (!UUID.test(corpo.id || "")) return erro("Ideia não encontrada.");
    const formato = { Carrossel: "Carrossel", Reels: "Reels", Imagem: "Imagem única" }[corpo.formato];
    if (!formato) return erro("Escolha Carrossel, Reels ou Imagem.");
    const [ja] = await rest(`mesa_posts?slug=eq.${slugDaIdeia(corpo.id)}&situacao=neq.arquivado&select=id`, o);
    if (ja) return erro("Esse post já está sendo feito. Pra mudar o formato, use Mudar o post inteiro na aba Aprovar.");
    await rest(`mesa_ideias?id=eq.${corpo.id}`, { ...o, method: "PATCH", body: { formato }, prefer: "return=minimal" });
    return { ok: true };
  }
  if (acao === "comentario_ideia") {
    if (!UUID.test(corpo.id || "")) return erro("Ideia não encontrada.");
    if (!texto) return erro("Escreva o comentário primeiro.");
    const [ideia] = await rest(`mesa_ideias?id=eq.${corpo.id}&select=*`, o); if (!ideia) return erro("Ideia não encontrada.");
    await rest(`mesa_ideias?id=eq.${ideia.id}`, { ...o, method: "PATCH", body: { situacao: "comentada", comentario: texto }, prefer: "return=minimal" });
    await pedirAoClaude({ tipo: "comentario_ideia", texto, dados: { ideia: `${ideia.titulo} (${ideia.id})`, semana: ideia.semana } }, o);
    return { ok: true };
  }
  if (acao === "montar_semana") {
    const semana = limpo(corpo.semana, 40);
    const aprovadas = await rest(`mesa_ideias?semana=eq.${encodeURIComponent(semana)}&situacao=eq.aprovada&select=id,titulo,data,hora,formato`, o);
    if (!aprovadas.length) return erro("Aprove pelo menos uma ideia antes de montar a semana.");
    await pedirAoClaude({ tipo: "montar_semana", dados: { semana, ideias: aprovadas.map((x) => `${x.titulo} · ${x.formato || ""} · ${diaLegivel(x.data)} ${x.hora || ""} (${x.id})`) } }, o);
    return { ok: true };
  }
  return erro("Ação desconhecida.");
}

export { HORA_OK, DIA_OK };
