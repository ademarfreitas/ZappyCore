/**
 * Crédito e risco do cliente (PROPOSTA-ESTRATEGICA-2026-10.md, 3.5):
 *
 *   · LIMITE de crédito por cliente (cliente.limite_credito; NULL = sem trava);
 *   · SCORE de pontualidade, com o que o sistema já sabe: das contas do cliente
 *     que venceram nos últimos 12 meses, quantas foram pagas em dia e quanto
 *     atrasaram — A (paga em dia), B, C, D (risco), ou "novo" (sem histórico);
 *   · a TRAVA: vender a prazo / na caderneta acima do limite, ou para quem está
 *     com conta vencida há mais de 30 dias, é recusado com o motivo.
 *
 * Quem decide o limite é a empresa; a trava só existe para quem tem limite ou
 * para quem está muito atrasado (sempre avisado, nunca escondido).
 */
import { consulta } from './banco.js';
import { audita } from './auditoria.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
export const DIAS_ATRASO_TRAVA = 30;
/** A regra da empresa para quem tem conta vencida há mais de 30 dias (casa.alcadas.atraso): 'travar' (padrão) ou 'livre' (só mostra na ficha). */
export const REGRAS_DE_ATRASO = { travar: 'Trava venda a prazo e caderneta até receber', livre: 'Não trava (só mostra o atraso na ficha)' };

/** O score a partir do histórico (pura). */
export function score({ pagas = 0, emDia = 0, diasMedioAtraso = 0, vencidasAbertas = 0, maiorAtrasoAberto = 0 }) {
  if (pagas + vencidasAbertas === 0) return { nota: 'novo', texto: 'Sem histórico de prazo' };
  if (maiorAtrasoAberto > 60 || (pagas > 0 && emDia / pagas < 0.5)) return { nota: 'D', texto: 'Risco alto: costuma atrasar muito' };
  if (maiorAtrasoAberto > DIAS_ATRASO_TRAVA || diasMedioAtraso > 15) return { nota: 'C', texto: 'Atenção: atrasa com frequência' };
  if (vencidasAbertas > 0 || diasMedioAtraso > 3 || (pagas > 0 && emDia / pagas < 0.9)) return { nota: 'B', texto: 'Bom, com atrasos pequenos' };
  return { nota: 'A', texto: 'Paga em dia' };
}

/** A situação de crédito do cliente: limite, em aberto, disponível, score. */
// o histórico de pagamento só olha venda A PRAZO (vencimento depois da venda): compra à vista
// sempre "em dia" diluía o atraso de quem paga o fiado com 45 dias
// `c`: dentro de uma transação, lê por ela (pedir outra conexão ao pool com a
// transação aberta podia travar quando o pool está cheio de vendas ao mesmo tempo)
export async function creditoDoCliente(casaId, clienteId, hoje, c = null) {
  const r = (await (c ? c.query.bind(c) : consulta)(
    `SELECT cl.limite_credito::float AS limite,
            COALESCE(SUM(m.valor - COALESCE(m.valor_baixado, 0)) FILTER (WHERE m.situacao = 'pendente'), 0)::float AS em_aberto,
            COUNT(*) FILTER (WHERE m.situacao = 'baixado' AND m.data_caixa > m.data_fato AND m.data_caixa >= $3::date - 365)::int AS pagas,
            COUNT(*) FILTER (WHERE m.situacao = 'baixado' AND m.data_caixa > m.data_fato AND m.data_caixa >= $3::date - 365 AND COALESCE(m.baixado_em, m.data_caixa) <= m.data_caixa)::int AS em_dia,
            COALESCE(AVG(GREATEST(0, COALESCE(m.baixado_em, m.data_caixa) - m.data_caixa)) FILTER (WHERE m.situacao = 'baixado' AND m.data_caixa > m.data_fato AND m.data_caixa >= $3::date - 365), 0)::float AS atraso_medio,
            COUNT(*) FILTER (WHERE m.situacao = 'pendente' AND m.data_caixa < $3::date)::int AS vencidas,
            COALESCE(MAX($3::date - m.data_caixa) FILTER (WHERE m.situacao = 'pendente' AND m.data_caixa < $3::date), 0)::int AS maior_atraso
       FROM cliente cl
       LEFT JOIN movimento m ON m.cliente_id = cl.id AND m.casa_id = cl.casa_id AND m.tipo = 'entrada' AND m.cancelado_em IS NULL
      WHERE cl.id = $1 AND cl.casa_id = $2
      GROUP BY cl.limite_credito`, [clienteId, casaId, hoje])).rows[0];
  if (!r) return null;
  const s = score({ pagas: r.pagas, emDia: r.em_dia, diasMedioAtraso: r.atraso_medio, vencidasAbertas: r.vencidas, maiorAtrasoAberto: r.maior_atraso });
  return {
    limite: r.limite === null ? null : cent(r.limite),
    emAberto: cent(r.em_aberto),
    disponivel: r.limite === null ? null : cent(Math.max(0, r.limite - r.em_aberto)),
    vencidas: r.vencidas,
    regraAtraso: await regraDeAtraso(casaId),
    maiorAtraso: r.maior_atraso,
    ...s,
  };
}

/**
 * Pode vender `valor` a prazo para este cliente? { ok } ou { ok: false, motivo }.
 * Pura sobre a situação (creditoDoCliente).
 */
export function podeVenderAPrazo(c, valor) {
  if (!c) return { ok: true };
  if (c.maiorAtraso > DIAS_ATRASO_TRAVA && c.regraAtraso !== 'livre') {
    return { ok: false, motivo: `tem conta vencida há ${c.maiorAtraso} dias (R$ ${c.emAberto.toFixed(2).replace('.', ',')} em aberto). Receba antes de vender a prazo de novo.` };
  }
  if (c.limite !== null && cent(c.emAberto + valor) > c.limite) {
    return { ok: false, motivo: `passaria do limite de crédito (R$ ${c.limite.toFixed(2).replace('.', ',')}; já deve R$ ${c.emAberto.toFixed(2).replace('.', ',')}). Disponível: R$ ${(c.disponivel ?? 0).toFixed(2).replace('.', ',')}.` };
  }
  return { ok: true };
}

export async function defineLimite(casaId, clienteId, valor) {
  const t = String(valor ?? '').trim();
  let v = null;
  if (t) {
    v = Number(t.replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, ''));
    if (!Number.isFinite(v) || v < 0 || v > 1e9) return { erro: 'Valor do limite inválido.' };
  }
  const antes = (await consulta('SELECT limite_credito::float AS limite FROM cliente WHERE id = $1 AND casa_id = $2', [clienteId, casaId])).rows[0];
  const r = await consulta('UPDATE cliente SET limite_credito = $3 WHERE id = $1 AND casa_id = $2', [clienteId, casaId, v === null ? null : cent(v)]);
  if (r.rowCount) await audita(casaId, { entidade: 'limite_credito', entidadeId: clienteId, acao: 'alterou', antes: { limite: antes?.limite ?? null }, depois: { limite: v === null ? null : cent(v) } });
  return r.rowCount ? { ok: true, limite: v } : { erro: 'Cliente não encontrado.' };
}

export async function regraDeAtraso(casaId) {
  const r = (await consulta(`SELECT alcadas->>'atraso' AS atraso FROM casa WHERE id = $1`, [casaId])).rows[0];
  return REGRAS_DE_ATRASO[r?.atraso] ? r.atraso : 'travar';
}

export async function defineRegraDeAtraso(casaId, regra, pessoaId = null) {
  if (!REGRAS_DE_ATRASO[regra]) return { erro: 'Regra inválida.' };
  const antes = await regraDeAtraso(casaId);
  await consulta(`UPDATE casa SET alcadas = COALESCE(alcadas, '{}'::jsonb) || jsonb_build_object('atraso', $2::text) WHERE id = $1`, [casaId, regra]);
  if (antes !== regra) await audita(casaId, { pessoaId, entidade: 'regra_atraso', acao: 'alterou', antes: { regra: antes }, depois: { regra } });
  return { ok: true };
}
