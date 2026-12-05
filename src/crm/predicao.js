/**
 * CRM Preditivo — Score de Churn, LTV e Análise de Coorte
 *
 * Extende crm/metricas.js com:
 * - Score de churn (0-100) baseado em desvio de ritmo de compra
 * - Lifetime Value (LTV) por cliente e segmento
 * - Análise de coorte mensal (retenção por mês de primeira compra)
 * - Automação de re-engajamento via WhatsApp (integrado com campanhas.js)
 *
 * Dados necessários: vendas históricas em `venda` + `cliente`.
 * Score não calculado para clientes com <3 compras (marcado como 'novo').
 */
import { consulta } from '../banco.js';
import { mede, classifica, SEGMENTOS } from './metricas.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

/** Pesos do score de churn (ajustáveis por empresa após calibração). */
const PESOS_CHURN = { desvio_ritmo: 0.35, dias_sem_compra: 0.30, tendencia_valor: 0.20, reducao_frequencia: 0.15 };

/**
 * Calcula score de churn para um cliente (0-100, maior = mais risco).
 * @param {object} dados - { dias_desde_ultima, ritmo_medio, valor_ultimas_3, valor_3_anteriores, compras_ultimos_90d, compras_90d_anteriores }
 * @returns {number} score 0-100
 */
export function scoreChurn(dados) {
 if (!dados || !dados.ritmo_medio || dados.ritmo_medio <= 0) return null;
 const desvioRitmo = Math.min(100, (dados.dias_desde_ultima / dados.ritmo_medio) * 30);
 const diasSemCompra = Math.min(100, dados.dias_desde_ultima * 1.5);
 const tendenciaValor = dados.valor_3_anteriores > 0
 ? Math.max(0, 100 - (dados.valor_ultimas_3 / dados.valor_3_anteriores) * 100)
 : 0;
 const reducaoFreq = dados.compras_90d_anteriores > 0
 ? Math.max(0, 100 - (dados.compras_ultimos_90d / dados.compras_90d_anteriores) * 100)
 : 0;
 const score =
 PESOS_CHURN.desvio_ritmo * desvioRitmo +
 PESOS_CHURN.dias_sem_compra * diasSemCompra +
 PESOS_CHURN.tendencia_valor * tendenciaValor +
 PESOS_CHURN.reducao_frequencia * reducaoFreq;
 return Math.round(Math.min(100, Math.max(0, score)));
}

/**
 * Calcula scores de churn para todos os clientes da empresa.
 * Retorna array ordenado por score decrescente (mais risco primeiro).
 */
export async function scoresDeChurn(casaId, hoje) {
 // Busca métricas de todos os clientes com compras
 const clientes = (await consulta(
 `SELECT c.id, COALESCE(c.nome, p.nome) AS nome, c.telefone,
 COUNT(v.id) AS total_compras,
 MIN(v.data)::text AS primeira_compra,
 MAX(v.data)::text AS ultima_compra,
 EXTRACT(EPOCH FROM ($1::date - MAX(v.data)::date)) / 86400 AS dias_desde_ultima,
 -- ritmo médio (dias entre compras)
 CASE WHEN COUNT(v.id) > 1
 THEN EXTRACT(EPOCH FROM (MAX(v.data)::date - MIN(v.data)::date)) / 86400.0 / (COUNT(v.id) - 1)
 ELSE NULL END AS ritmo_medio,
 -- valor últimas 3 compras vs 3 anteriores
 (SELECT COALESCE(SUM(v2.total), 0)::float FROM venda v2
 WHERE v2.cliente_id = c.id AND v2.casa_id = $2 AND v2.status = 'confirmada'
 ORDER BY v2.data DESC LIMIT 3) AS valor_ultimas_3_raw,
 -- compras últimos 90 dias vs 90 dias anteriores
 COUNT(v.id) FILTER (WHERE v.data >= $1::date - interval '90 days') AS compras_ultimos_90d,
 COUNT(v.id) FILTER (WHERE v.data >= $1::date - interval '180 days' AND v.data < $1::date - interval '90 days') AS compras_90d_anteriores
 FROM cliente c
 JOIN pessoa p ON p.id = c.pessoa_id
 LEFT JOIN venda v ON v.cliente_id = c.id AND v.casa_id = $2 AND v.status = 'confirmada'
 WHERE c.casa_id = $2
 GROUP BY c.id, c.nome, p.nome, c.telefone
 HAVING COUNT(v.id) >= 3`, [hoje, casaId])).rows;

 // Para cada cliente, calcular valor das 3 anteriores às últimas 3
 const resultados = [];
 for (const cl of clientes) {
 // Busca valor das 3 compras anteriores às últimas 3
 const valor3Anteriores = (await consulta(
 `SELECT COALESCE(SUM(total), 0)::float AS val FROM (
 SELECT total FROM venda WHERE cliente_id = $1 AND casa_id = $2 AND status = 'confirmada'
 ORDER BY data DESC OFFSET 3 LIMIT 3
 ) sub`, [cl.id, casaId])).rows[0].val;

 const score = scoreChurn({
 dias_desde_ultima: Number(cl.dias_desde_ultima ?? 0),
 ritmo_medio: Number(cl.ritmo_medio ?? 0),
 valor_ultimas_3: Number(cl.valor_ultimas_3_raw ?? 0),
 valor_3_anteriores: Number(valor3Anteriores ?? 0),
 compras_ultimos_90d: Number(cl.compras_ultimos_90d ?? 0),
 compras_90d_anteriores: Number(cl.compras_90d_anteriores ?? 0),
 });

 if (score !== null) {
 resultados.push({
 id: cl.id,
 nome: cl.nome,
 telefone: cl.telefone,
 score,
 total_compras: Number(cl.total_compras),
 ultima_compra: cl.ultima_compra,
 dias_desde_ultima: Math.round(Number(cl.dias_desde_ultima)),
 ritmo_medio: cent(Number(cl.ritmo_medio)),
 });
 }
 }

 return resultados.sort((a, b) => b.score - a.score);
}

/**
 * Calcula Lifetime Value (LTV) por cliente.
 * LTV = ticket_medio × compras_por_ano × vida_media_anos × margem_media
 */
export async function ltvDoCliente(casaId, clienteId) {
 const r = (await consulta(
 `SELECT
 COUNT(v.id) AS compras,
 COALESCE(AVG(v.total), 0)::float AS ticket_medio,
 MIN(v.data)::text AS primeira,
 MAX(v.data)::text AS ultima,
 EXTRACT(EPOCH FROM (MAX(v.data)::date - MIN(v.data)::date)) / 86400.0 AS dias_ativos,
 COALESCE(AVG(CASE WHEN v.total > 0 THEN (v.total - v.custo_total) / v.total ELSE 0 END), 0)::float AS margem_media
 FROM venda v
 WHERE v.cliente_id = $1 AND v.casa_id = $2 AND v.status = 'confirmada'`, [clienteId, casaId])).rows[0];

 if (!r.compras || r.compras < 2) return { ltv: null, motivo: 'compras_insuficientes' };

 const anosAtivos = Math.max(0.1, Number(r.dias_ativos) / 365);
 const comprasPorAno = r.compras / anosAtivos;
 // Taxa de churn mensal estimada pelo segmento (simplificada: 1/ritmo)
 const taxaChurnMensal = Math.min(0.5, 1 / Math.max(1, anosAtivos * 12 / r.compras));
 const vidaMediaAnos = 1 / (taxaChurnMensal * 12);

 const ltv = cent(Number(r.ticket_medio) * comprasPorAno * vidaMediaAnos * Number(r.margem_media));
 return {
 ltv,
 ticket_medio: cent(Number(r.ticket_medio)),
 compras_por_ano: cent(comprasPorAno),
 vida_media_anos: cent(vidaMediaAnos),
 margem_media: cent(Number(r.margem_media)),
 total_compras: Number(r.compras),
 };
}

/**
 * Análise de coorte: agrupa clientes por mês de primeira compra
 * e acompanha retenção nos meses subsequentes.
 * Retorna matriz { coortes: [{ mes, tamanho, retencao: [{ mes_offset, pct }] }] }
 */
export async function analiseDeCoorte(casaId, { meses = 12 } = {}) {
 // Clientes agrupados por mês de primeira compra
 const coortesRaw = (await consulta(
 `SELECT to_char(MIN(v.data), 'YYYY-MM') AS coorte_mes,
 COUNT(DISTINCT v.cliente_id) AS tamanho
 FROM venda v
 WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.cliente_id IS NOT NULL
 AND v.data >= now() - interval '${meses + 12} months'
 GROUP BY 1
 HAVING COUNT(DISTINCT v.cliente_id) >= 5
 ORDER BY 1 DESC
 LIMIT $2`, [casaId, meses])).rows;

 const coortes = [];
 for (const c of coortesRaw) {
 // Retenção: % de clientes da coorte que compraram em cada mês subsequente
 const retencao = (await consulta(
 `WITH clientes_coorte AS (
 SELECT DISTINCT v.cliente_id
 FROM venda v
 WHERE v.casa_id = $1 AND v.status = 'confirmada'
 AND to_char(v.data, 'YYYY-MM') = $2
 ),
 compras_posteriores AS (
 SELECT to_char(v.data, 'YYYY-MM') AS mes_compra,
 COUNT(DISTINCT v.cliente_id) AS ativos
 FROM venda v
 JOIN clientes_coorte cc ON cc.cliente_id = v.cliente_id
 WHERE v.casa_id = $1 AND v.status = 'confirmada'
 AND to_char(v.data, 'YYYY-MM') > $2
 GROUP BY 1
 )
 SELECT mes_compra, ativos
 FROM compras_posteriores
 ORDER BY 1`, [casaId, c.coorte_mes])).rows;

 const tamanho = Number(c.tamanho);
 const retencaoCalc = retencao.map((r, i) => ({
 mes: r.mes_compra,
 offset: i + 1,
 ativos: Number(r.ativos),
 pct: cent((Number(r.ativos) / tamanho) * 100),
 }));

 coortes.push({
 mes: c.coorte_mes,
 tamanho,
 retencao: retencaoCalc,
 });
 }

 return { coortes };
}

/**
 * Lista clientes elegíveis para re-engajamento automático.
 * Critérios: score > 70, telefone válido, aceitou ofertas, não descadastrado.
 */
export async function filaReengajamento(casaId, hoje, { scoreMinimo = 70, limite = 50 } = {}) {
 const scores = await scoresDeChurn(casaId, hoje);
 const elegiveis = scores.filter((s) => s.score >= scoreMinimo && s.telefone);
 if (!elegiveis.length) return [];

 // Filtra por LGPD: aceitou ofertas e não descadastrou
 const ids = elegiveis.slice(0, limite).map((s) => s.id);
 const placeholders = ids.map((_, i) => `$${i + 3}`).join(', ');
 const lgpd = (await consulta(
 `SELECT id FROM cliente
 WHERE id IN (${placeholders})
 AND ofertas_aceite_em IS NOT NULL
 AND descadastrado_em IS NULL
 AND casa_id = $1`, [casaId, ...ids])).rows.map((r) => r.id);

 const lgpdSet = new Set(lgpd);
 return elegiveis.filter((s) => lgpdSet.has(s.id)).slice(0, limite);
}

/** Resumo textual para WhatsApp/copilot. */
export function textoDoChurn(scores, { topN = 5 } = {}) {
 if (!scores?.length) return 'Nenhum cliente com dados suficientes para análise de churn.';
 const altoRisco = scores.filter((s) => s.score >= 70);
 let txt = `*Análise de churn:*\n`;
 txt += `• ${altoRisco.length} clientes em alto risco (score ≥ 70)\n`;
 txt += `• ${scores.filter((s) => s.score >= 50 && s.score < 70).length} em risco moderado\n`;
 txt += `• ${scores.filter((s) => s.score < 50).length} saudáveis\n\n`;
 if (altoRisco.length) {
 txt += `*Top ${Math.min(topN, altoRisco.length)} em risco:*\n`;
 for (const s of altoRisco.slice(0, topN)) {
 txt += `• ${s.nome}: score ${s.score} (última compra há ${s.dias_desde_ultima} dias)\n`;
 }
 }
 return txt;
}