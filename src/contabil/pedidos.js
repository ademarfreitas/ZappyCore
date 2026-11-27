/**
 * Pedidos de documento: o escritório pede à empresa "a nota da despesa de
 * R$ 1.250 do dia 12" dentro do Zappy, no lugar do WhatsApp (migração 079).
 *
 *   aberto      o escritório pediu; a empresa ainda não respondeu
 *   respondido  a empresa respondeu (texto) — o escritório confere
 *   resolvido   o escritório deu por resolvido
 *   cancelado   o escritório desistiu
 *
 * O dono vê os pedidos em "Contador e impostos" (o primeiro olhar marca
 * visto_em, e o escritório vê "visto em"). O escritório só chega aqui pelo
 * gateway (escritorio/dados.js), com o selo; o dono, pela sessão da empresa.
 * Cada função confere casa_id (e, do lado do escritório, escritorio_id).
 */
import { consulta } from '../banco.js';

export const LIMITE_ABERTOS_POR_EMPRESA = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Confere o que veio do formulário (puro). { ok, dados } ou { erros }. */
export function validaPedido({ texto, mes, prazo, movimentoId } = {}, hoje) {
  const erros = {};
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (t.length < 3) erros.texto = 'Escreva o que você precisa (por exemplo: "a nota da despesa de R$ 1.250 do dia 12").';
  else if (t.length > 1000) erros.texto = 'Até 1.000 letras.';
  const m = mes && MES.test(String(mes)) ? String(mes) : null;
  let p = prazo && DATA.test(String(prazo)) ? String(prazo) : null;
  if (p && hoje && p < hoje) erros.prazo = 'O prazo não pode ser no passado.';
  const mov = movimentoId && UUID.test(String(movimentoId)) ? String(movimentoId).toLowerCase() : null;
  return Object.keys(erros).length ? { erros } : { ok: true, dados: { texto: t, mes: m, prazo: p, movimentoId: mov } };
}

/** Cria o pedido (lado do escritório; quem chama é dados.js, com o selo já conferido). */
export async function criaPedido({ casaId, escritorioId, vinculoId, usuarioId, usuarioNome }, entrada, hoje) {
  const v = validaPedido(entrada, hoje);
  if (v.erros) return v;
  const abertos = (await consulta(`SELECT count(*)::int AS n FROM escritorio_pedido_documento WHERE casa_id = $1 AND escritorio_id = $2 AND estado IN ('aberto', 'respondido')`,
    [casaId, escritorioId])).rows[0].n;
  if (abertos >= LIMITE_ABERTOS_POR_EMPRESA) return { erros: { texto: `Esta empresa já tem ${abertos} pedidos em aberto. Resolva alguns antes de pedir mais.` } };
  // o lançamento citado tem de ser da própria empresa (senão o pedido sai sem ele)
  let movimentoId = v.dados.movimentoId;
  if (movimentoId && !(await consulta('SELECT 1 FROM movimento WHERE id = $1 AND casa_id = $2', [movimentoId, casaId])).rowCount) movimentoId = null;
  const r = await consulta(
    `INSERT INTO escritorio_pedido_documento (casa_id, escritorio_id, vinculo_id, usuario_id, usuario_nome, mes, movimento_id, texto, prazo)
     VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8, $9::date) RETURNING id`,
    [casaId, escritorioId, vinculoId ?? null, usuarioId ?? null, String(usuarioNome ?? 'Escritório').slice(0, 120), v.dados.mes ? `${v.dados.mes}-01` : null, movimentoId, v.dados.texto, v.dados.prazo]);
  return { ok: true, id: r.rows[0].id };
}

const COLUNAS = `p.id, p.texto, p.estado, to_char(p.mes, 'YYYY-MM') AS mes, p.prazo::text AS prazo, p.usuario_nome, p.criado_em, p.visto_em,
  p.resposta, p.respondido_em, p.resolvido_em, p.movimento_id, e.nome AS escritorio`;

/** Os pedidos de uma empresa para o escritório (os abertos primeiro). */
export async function pedidosParaOEscritorio(casaId, escritorioId, { limite = 100 } = {}) {
  return (await consulta(
    `SELECT ${COLUNAS} FROM escritorio_pedido_documento p JOIN escritorio e ON e.id = p.escritorio_id
      WHERE p.casa_id = $1 AND p.escritorio_id = $2 AND p.estado <> 'cancelado'
      ORDER BY (p.estado IN ('aberto', 'respondido')) DESC, p.criado_em DESC LIMIT $3`, [casaId, escritorioId, limite])).rows;
}

/** O escritório dá por resolvido (ou cancela). Só pedido dele, nesta empresa. */
export async function fechaPedido({ casaId, escritorioId }, pedidoId, { cancelar = false } = {}) {
  if (!UUID.test(String(pedidoId ?? ''))) return { naoAchou: true };
  const r = await consulta(
    `UPDATE escritorio_pedido_documento SET estado = $4, resolvido_em = CASE WHEN $4 = 'resolvido' THEN now() ELSE resolvido_em END
      WHERE id = $1 AND casa_id = $2 AND escritorio_id = $3 AND estado IN ('aberto', 'respondido') RETURNING id`,
    [pedidoId, casaId, escritorioId, cancelar ? 'cancelado' : 'resolvido']);
  return r.rowCount ? { ok: true } : { naoAchou: true };
}

/** Os pedidos abertos/respondidos de cada empresa (para a carteira): Map casaId → { abertos, respondidos }. */
export async function contaPedidos(casaIds, escritorioId) {
  if (!casaIds.length) return new Map();
  const r = await consulta(
    `SELECT casa_id, count(*) FILTER (WHERE estado = 'aberto')::int AS abertos, count(*) FILTER (WHERE estado = 'respondido')::int AS respondidos
       FROM escritorio_pedido_documento WHERE escritorio_id = $1 AND casa_id = ANY($2::uuid[]) AND estado IN ('aberto', 'respondido') GROUP BY casa_id`,
    [escritorioId, casaIds]);
  return new Map(r.rows.map((x) => [x.casa_id, { abertos: x.abertos, respondidos: x.respondidos }]));
}

// ------------------------------------------------------------ o lado da empresa (dono)

/** Os pedidos que o dono vê; o primeiro olhar marca visto_em nos abertos. */
export async function pedidosParaODono(casaId, { marcaVisto = true } = {}) {
  const r = (await consulta(
    `SELECT ${COLUNAS} FROM escritorio_pedido_documento p JOIN escritorio e ON e.id = p.escritorio_id
      WHERE p.casa_id = $1 AND p.estado IN ('aberto', 'respondido', 'resolvido') AND p.criado_em > now() - interval '180 days'
      ORDER BY (p.estado = 'aberto') DESC, p.criado_em DESC LIMIT 100`, [casaId])).rows;
  if (marcaVisto && r.some((p) => p.estado === 'aberto' && !p.visto_em)) {
    await consulta(`UPDATE escritorio_pedido_documento SET visto_em = now() WHERE casa_id = $1 AND estado = 'aberto' AND visto_em IS NULL`, [casaId]);
  }
  return r;
}

/** O dono responde (texto). Responder de novo troca a resposta enquanto não estiver resolvido. */
export async function respondePedido(casaId, pedidoId, resposta, { pessoaId = null } = {}) {
  if (!UUID.test(String(pedidoId ?? ''))) return { naoAchou: true };
  const t = String(resposta ?? '').trim();
  if (t.length < 1) return { erro: 'Escreva a resposta (por exemplo: "lancei a nota hoje" ou "essa despesa não tem nota").' };
  if (t.length > 2000) return { erro: 'Até 2.000 letras.' };
  const r = await consulta(
    `UPDATE escritorio_pedido_documento SET estado = 'respondido', resposta = $3, respondido_por = $4, respondido_em = now(), visto_em = COALESCE(visto_em, now())
      WHERE id = $1 AND casa_id = $2 AND estado IN ('aberto', 'respondido') RETURNING id`, [pedidoId, casaId, t, pessoaId]);
  return r.rowCount ? { ok: true } : { naoAchou: true };
}
