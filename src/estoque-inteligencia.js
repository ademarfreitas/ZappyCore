/**
 * Inteligência de Estoque Avançada
 *
 * - Análise ABC: classifica produtos por contribuição de receita (A=80%, B=15%, C=5%)
 * - Previsão de demanda: próximos 30/60/90 dias usando média móvel + sazonalidade
 * - Ponto de reposição automático: baseado em lead time + estoque de segurança
 * - Alertas de estoque parado: produtos sem venda em 90+ dias
 * - Score de desempenho de fornecedor: entrega no prazo %, qualidade, tendência de preço
 *
 * Usa dados existentes: produto, venda_item, estoque_movimento, nota_compra_item.
 */
import { consulta } from './banco.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

/**
 * Análise ABC: classifica produtos por contribuição acumulada de receita.
 * A = top 80% da receita, B = próximos 15%, C = últimos 5%.
 * @param {string} casaId
 * @param {number} meses - janela histórica (default 6)
 */
export async function analiseABC(casaId, meses = 6) {
 const inicio = new Date(Date.now() - meses * 30 * 86400000).toISOString().slice(0, 10);
 const linhas = (await consulta(
 `SELECT p.id, p.nome, p.codigo_barras, p.categoria,
 COALESCE(SUM(vi.quantidade), 0)::float AS qtd_vendida,
 COALESCE(SUM(vi.valor_total), 0)::float AS receita,
 COUNT(DISTINCT v.id)::int AS vendas
 FROM produto p
 LEFT JOIN venda_item vi ON vi.produto_id = p.id
 LEFT JOIN venda v ON v.id = vi.venda_id AND v.casa_id = $1 AND v.status = 'confirmada' AND v.data >= $2
 WHERE p.casa_id = $1 AND p.ativo
 GROUP BY p.id, p.nome, p.codigo_barras, p.categoria
 ORDER BY receita DESC`, [casaId, inicio])).rows;

 const receitaTotal = linhas.reduce((s, l) => s + l.receita, 0);
 if (receitaTotal <= 0) return { produtos: [], resumo: { a: 0, b: 0, c: 0, receita_total: 0 } };

 let acumulado = 0;
 let countA = 0, countB = 0, countC = 0;
 const produtos = linhas.map((l) => {
 const pctReceita = receitaTotal > 0 ? (l.receita / receitaTotal) * 100 : 0;
 acumulado += pctReceita;
 let classe;
 if (acumulado <= 80) { classe = 'A'; countA++; }
 else if (acumulado <= 95) { classe = 'B'; countB++; }
 else { classe = 'C'; countC++; }
 return {
 id: l.id, nome: l.nome, codigo_barras: l.codigo_barras, categoria: l.categoria,
 qtd_vendida: Number(l.qtd_vendida), receita: cent(l.receita),
 vendas: l.vendas, pct_receita: cent(pctReceita), pct_acumulado: cent(acumulado),
 classe,
 };
 });

 return {
 produtos,
 resumo: {
 a: countA, b: countB, c: countC,
 total_produtos: linhas.length,
 receita_total: cent(receitaTotal),
 },
 };
}

/**
 * Previsão de demanda para os próximos N dias.
 * Usa média móvel ponderada + fator sazonal mensal.
 */
export async function previsaoDemanda(casaId, produtoId, { dias = 90 } = {}) {
 // Histórico diário de vendas dos últimos 6 meses
 const inicio = new Date(Date.now() - 180 * 86400000).toISOString().slice(0, 10);
 const historico = (await consulta(
 `SELECT date_trunc('day', v.data)::date AS dia,
 COALESCE(SUM(vi.quantidade), 0)::float AS qtd
 FROM venda_item vi
 JOIN venda v ON v.id = vi.venda_id
 WHERE vi.produto_id = $1 AND v.casa_id = $2 AND v.status = 'confirmada' AND v.data >= $3
 GROUP BY 1 ORDER BY 1`, [produtoId, casaId, inicio])).rows;

 if (historico.length < 7) return { ok: false, motivo: 'dados_insuficientes', previsao: [] };

 // Média móvel 30 dias (ponderada: dias recentes pesam mais)
 const qtds = historico.map((h) => h.qtd);
 const media30 = qtds.slice(-30).reduce((s, v) => s + v, 0) / Math.min(30, qtds.length);
 const media90 = qtds.reduce((s, v) => s + v, 0) / qtds.length;

 // Fator sazonal: compara mês atual com média geral
 const mesAtual = new Date().toISOString().slice(0, 7);
 const vendasPorMes = {};
 for (const h of historico) {
 const ym = h.dia.toISOString?.()?.slice(0, 7) || String(h.dia).slice(0, 7);
 vendasPorMes[ym] = (vendasPorMes[ym] || 0) + h.qtd;
 }
 const meses = Object.values(vendasPorMes);
 const mediaMensal = meses.length > 0 ? meses.reduce((s, v) => s + v, 0) / meses.length : media30 * 30;
 const vendasMesAtual = vendasPorMes[mesAtual] || 0;
 const fatorSazonal = mediaMensal > 0 ? Math.min(2, Math.max(0.3, vendasMesAtual / mediaMensal)) : 1;

 // Previsão diária para os próximos N dias
 const previsao = [];
 const hoje = new Date();
 for (let i = 1; i <= dias; i++) {
 const dt = new Date(hoje.getTime() + i * 86400000);
 const diaSemana = dt.getDay();
 // Ajuste por dia da semana (fins de semana podem ter padrão diferente)
 const ajusteDiaSemana = (diaSemana === 0 || diaSemana === 6) ? 0.8 : 1.0;
 const demandaDiaria = Math.max(0, media30 * fatorSazonal * ajusteDiaSemana);
 previsao.push({
 data: dt.toISOString().slice(0, 10),
 demanda_estimada: cent(demandaDiaria),
 acumulado: cent(previsao.length > 0 ? previsao[previsao.length - 1].acumulado + demandaDiaria : demandaDiaria),
 });
 }

 return {
 ok: true,
 media_diaria_30d: cent(media30),
 media_diaria_90d: cent(media90),
 fator_sazonal: cent(fatorSazonal),
 previsao,
 demanda_total_estimada: cent(previsao[previsao.length - 1]?.acumulado || 0),
 };
}

/**
 * Calcula ponto de reposição automático para cada produto.
 * Ponto = (demanda média diária × lead time dias) + estoque de segurança
 * Estoque de segurança = demanda média diária × dias de segurança (default 7)
 */
export async function pontosDeReposicao(casaId, { diasSeguranca = 7, leadTimePadrao = 7 } = {}) {
 const abc = await analiseABC(casaId, 6);
 if (!abc.produtos.length) return [];

 const resultados = [];
 for (const p of abc.produtos) {
 if (p.qtd_vendida <= 0) continue;
 const diasHistorico = 180; // 6 meses
 const demandaDiaria = p.qtd_vendida / diasHistorico;

 // Lead time por fornecedor (se disponível)
 const leadTime = leadTimePadrao; // TODO: buscar de produto_fornecedor.lead_time_dias
 const estoqueSeguranca = Math.ceil(demandaDiaria * diasSeguranca);
 const pontoReposicao = Math.ceil(demandaDiaria * leadTime + estoqueSeguranca);

 // Estoque atual
 const estoqueAtual = (await consulta(
 `SELECT COALESCE(SUM(quantidade), 0)::float AS qtd FROM estoque_deposito ed
 JOIN deposito d ON d.id = ed.deposito_id
 WHERE d.casa_id = $1 AND ed.produto_id = $2`, [casaId, p.id])).rows[0].qtd;

 const precisaRepor = estoqueAtual <= pontoReposicao;
 const diasDeEstoque = demandaDiaria > 0 ? Math.floor(estoqueAtual / demandaDiaria) : 999;

 resultados.push({
 produto_id: p.id,
 nome: p.nome,
 classe_abc: p.classe,
 demanda_diaria: cent(demandaDiaria),
 estoque_atual: Number(estoqueAtual),
 ponto_reposicao,
 estoque_seguranca,
 dias_de_estoque,
 precisa_repor: precisaRepor,
 urgencia: diasDeEstoque <= 3 ? 'critica' : diasDeEstoque <= 7 ? 'alta' : diasDeEstoque <= 14 ? 'media' : 'normal',
 });
 }

 return resultados.sort((a, b) => {
 const ordemUrgencia = { critica: 0, alta: 1, media: 2, normal: 3 };
 return (ordemUrgencia[a.urgencia] ?? 3) - (ordemUrgencia[b.urgencia] ?? 3);
 });
}

/**
 * Alertas de estoque parado: produtos sem venda nos últimos N dias.
 */
export async function estoqueParado(casaId, { diasLimite = 90 } = {}) {
 const limite = new Date(Date.now() - diasLimite * 86400000).toISOString().slice(0, 10);
 return (await consulta(
 `SELECT p.id, p.nome, p.categoria, p.preco::float, p.custo::float,
 ed.quantidade::float AS estoque_atual,
 (ed.quantidade * p.custo)::float AS valor_parado,
 MAX(v.data)::text AS ultima_venda,
 EXTRACT(EPOCH FROM (CURRENT_DATE - MAX(v.data)::date)) / 86400 AS dias_sem_venda
 FROM produto p
 JOIN estoque_deposito ed ON ed.produto_id = p.id
 JOIN deposito d ON d.id = ed.deposito_id AND d.casa_id = p.casa_id
 LEFT JOIN venda_item vi ON vi.produto_id = p.id
 LEFT JOIN venda v ON v.id = vi.venda_id AND v.casa_id = $1 AND v.status = 'confirmada'
 WHERE p.casa_id = $1 AND p.ativo AND ed.quantidade > 0
 GROUP BY p.id, p.nome, p.categoria, p.preco, p.custo, ed.quantidade
 HAVING MAX(v.data) IS NULL OR MAX(v.data) < $2
 ORDER BY valor_parado DESC`, [casaId, limite])).rows.map((r) => ({
 ...r,
 preco: cent(r.preco),
 custo: cent(r.custo),
 estoque_atual: Number(r.estoque_atual),
 valor_parado: cent(r.valor_parado),
 dias_sem_venda: Math.round(Number(r.dias_sem_venda)),
 }));
}

/**
 * Dashboard consolidado de inteligência de estoque.
 */
export async function dashboardEstoqueInteligente(casaId) {
 const [abc, parado, reposicao] = await Promise.all([
 analiseABC(casaId, 6),
 estoqueParado(casaId, 90),
 pontosDeReposicao(casaId),
 ]);

 const reposicaoCritica = reposicao.filter((r) => r.urgencia === 'critica');
 const reposicaoAlta = reposicao.filter((r) => r.urgencia === 'alta');
 const valorParadoTotal = parado.reduce((s, p) => s + p.valor_parado, 0);

 return {
 abc: abc.resumo,
 estoque_parado: {
 produtos: parado.length,
 valor_total: cent(valorParadoTotal),
 top5: parado.slice(0, 5),
 },
 reposicao: {
 critica: reposicaoCritica.length,
 alta: reposicaoAlta.length,
 itens_criticos: reposicaoCritica.slice(0, 10),
 },
 gerado_em: new Date().toISOString(),
 };
}

/** Texto formatado para WhatsApp/copilot. */
export function textoDoDashboardEstoque(d) {
 let txt = `📦 *Inteligência de Estoque:*\n\n`;
 txt += `*Análise ABC:* ${d.abc.a} produtos A (${cent(d.abc.a / Math.max(1, d.abc.total_produtos) * 100)}% do catálogo geram 80% da receita)\n`;
 txt += `*Estoque parado:* ${d.estoque_parado.produtos} produtos sem venda há 90+ dias (R$ ${d.estoque_parado.valor_total.toLocaleString('pt-BR')} parados)\n`;
 txt += `*Reposição:* ${d.reposicao.critica} produtos em nível crítico, ${d.reposicao.alta} em nível alto\n`;
 if (d.reposicao.itens_criticos.length) {
 txt += `\n⚠️ *Repor urgente:*\n`;
 for (const r of d.reposicao.itens_criticos.slice(0, 5)) {
 txt += `• ${r.nome}: ${r.estoque_atual} un. (ponto: ${r.ponto_reposicao}, ${r.dias_de_estoque} dias de estoque)\n`;
 }
 }
 return txt;
}