/**
 * Inteligência de Preços de Fornecedores
 *
 * Rastreia histórico de preços de compra por produto/fornecedor,
 * detecta aumentos anômalos (média ± 2σ), compara preços entre
 * fornecedores do mesmo produto e sugere troca quando economia > 10%.
 *
 * Integrado com reposicao.js para mostrar tendência de preço nas sugestões.
 */
import { consulta } from '../banco.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

/** Calcula média e desvio padrão. */
function stats(arr) {
 if (!arr.length) return { media: 0, dp: 0 };
 const media = arr.reduce((s, v) => s + v, 0) / arr.length;
 const variancia = arr.reduce((s, v) => s + (v - media) ** 2, 0) / Math.max(1, arr.length - 1);
 return { media, dp: Math.sqrt(variancia) };
}

/**
 * Histórico de preços de um produto por fornecedor.
 * @param {string} casaId
 * @param {string} produtoId
 * @param {number} meses - janela histórica (default 6)
 */
export async function historicoPrecos(casaId, produtoId, meses = 6) {
 const inicio = new Date(Date.now() - meses * 30 * 86400000).toISOString().slice(0, 10);
 return (await consulta(
 `SELECT f.id AS fornecedor_id, f.nome AS fornecedor,
 nci.custo_unitario::float, nci.quantidade::float, nci.valor_total::float,
 nc.data_emissao::text AS data, nc.numero_nota
 FROM nota_compra_item nci
 JOIN nota_compra nc ON nc.id = nci.nota_compra_id
 JOIN fornecedor f ON f.id = nc.fornecedor_id
 WHERE nc.casa_id = $1 AND nci.produto_id = $2 AND nc.data_emissao >= $3
 ORDER BY nc.data_emissao DESC`, [casaId, produtoId, inicio])).rows;
}

/**
 * Detecta anomalias de preço: último preço > média_6m + 2σ.
 * Retorna lista de produtos com aumentos anômalos.
 */
export async function detectaAnomalias(casaId, { meses = 6, limiarSigma = 2 } = {}) {
 const inicio = new Date(Date.now() - meses * 30 * 86400000).toISOString().slice(0, 10);
 // Agrupa preços por produto/fornecedor
 const linhas = (await consulta(
 `SELECT nci.produto_id, p.nome AS produto, f.id AS fornecedor_id, f.nome AS fornecedor,
 array_agg(nci.custo_unitario::float ORDER BY nc.data_emissao) AS precos,
 MAX(nc.data_emissao)::text AS ultima_data,
 (array_agg(nci.custo_unitario::float ORDER BY nc.data_emissao DESC))[1] AS ultimo_preco
 FROM nota_compra_item nci
 JOIN nota_compra nc ON nc.id = nci.nota_compra_id
 JOIN fornecedor f ON f.id = nc.fornecedor_id
 JOIN produto p ON p.id = nci.produto_id
 WHERE nc.casa_id = $1 AND nc.data_emissao >= $2
 GROUP BY nci.produto_id, p.nome, f.id, f.nome
 HAVING count(*) >= 3`, [casaId, inicio])).rows;

 const anomalias = [];
 for (const l of linhas) {
 const s = stats(l.precos);
 if (s.dp === 0) continue; // preço constante, sem variação
 const zScore = (l.ultimo_preco - s.media) / s.dp;
 if (zScore > limiarSigma) {
 anomalias.push({
 produto_id: l.produto_id,
 produto: l.produto,
 fornecedor_id: l.fornecedor_id,
 fornecedor: l.fornecedor,
 ultimo_preco: cent(l.ultimo_preco),
 media: cent(s.media),
 desvio_padrao: cent(s.dp),
 z_score: Math.round(zScore * 100) / 100,
 aumento_pct: cent(((l.ultimo_preco - s.media) / s.media) * 100),
 ultima_data: l.ultima_data,
 });
 }
 }
 return anomalias.sort((a, b) => b.z_score - a.z_score);
}

/**
 * Compara preços entre fornecedores do mesmo produto.
 * Retorna sugestões de troca quando diferença > 10%.
 */
export async function comparaFornecedores(casaId, { meses = 6, diferencaMinima = 10 } = {}) {
 const inicio = new Date(Date.now() - meses * 30 * 86400000).toISOString().slice(0, 10);
 // Preço médio por produto/fornecedor
 const linhas = (await consulta(
 `SELECT nci.produto_id, p.nome AS produto,
 f.id AS fornecedor_id, f.nome AS fornecedor,
 AVG(nci.custo_unitario)::float AS preco_medio,
 COUNT(*) AS compras,
 MAX(nc.data_emissao)::text AS ultima_compra
 FROM nota_compra_item nci
 JOIN nota_compra nc ON nc.id = nci.nota_compra_id
 JOIN fornecedor f ON f.id = nc.fornecedor_id
 JOIN produto p ON p.id = nci.produto_id
 WHERE nc.casa_id = $1 AND nc.data_emissao >= $2
 GROUP BY nci.produto_id, p.nome, f.id, f.nome
 HAVING count(*) >= 2`, [casaId, inicio])).rows;

 // Agrupa por produto
 const porProduto = {};
 for (const l of linhas) {
 if (!porProduto[l.produto_id]) porProduto[l.produto_id] = { produto: l.produto, fornecedores: [] };
 porProduto[l.produto_id].fornecedores.push(l);
 }

 const sugestoes = [];
 for (const [prodId, dados] of Object.entries(porProduto)) {
 if (dados.fornecedores.length < 2) continue;
 // Ordena por preço médio
 const ordenados = dados.fornecedores.sort((a, b) => a.preco_medio - b.preco_medio);
 const maisBarato = ordenados[0];
 const maisCaro = ordenados[ordenados.length - 1];
 const diferencaPct = ((maisCaro.preco_medio - maisBarato.preco_medio) / maisBarato.preco_medio) * 100;
 if (diferencaPct >= diferencaMinima) {
 sugestoes.push({
 produto_id: prodId,
 produto: dados.produto,
 fornecedor_atual: { id: maisCaro.fornecedor_id, nome: maisCaro.fornecedor, preco_medio: cent(maisCaro.preco_medio), compras: maisCaro.compras },
 alternativa: { id: maisBarato.fornecedor_id, nome: maisBarato.fornecedor, preco_medio: cent(maisBarato.preco_medio), compras: maisBarato.compras },
 economia_pct: cent(diferencaPct),
 economia_estimada_mensal: null, // precisa de volume mensal para calcular
 });
 }
 }
 return sugestoes.sort((a, b) => b.economia_pct - a.economia_pct);
}

/**
 * Tendência de preço de um produto nos últimos N meses.
 * Útil para integrar com reposicao.js nas sugestões de compra.
 */
export async function tendenciaPreco(casaId, produtoId, meses = 6) {
 const hist = await historicoPrecos(casaId, produtoId, meses);
 if (hist.length < 2) return { tendencia: 'insuficiente', dados: hist };
 const precos = hist.map((h) => h.custo_unitario);
 const primeiro = precos[precos.length - 1]; // mais antigo
 const ultimo = precos[0]; // mais recente
 const variacaoPct = ((ultimo - primeiro) / primeiro) * 100;
 let tendencia = 'estavel';
 if (variacaoPct > 10) tendencia = 'alta';
 else if (variacaoPct < -10) tendencia = 'baixa';
 return {
 tendencia,
 variacao_pct: cent(variacaoPct),
 preco_atual: cent(ultimo),
 preco_inicial: cent(primeiro),
 compras: hist.length,
 dados: hist.slice(0, 12), // últimas 12 compras
 };
}

/** Ranking de fornecedores por confiabilidade (% entregas sem divergência). */
export async function rankingFornecedores(casaId, { meses = 6 } = {}) {
 const inicio = new Date(Date.now() - meses * 30 * 86400000).toISOString().slice(0, 10);
 return (await consulta(
 `SELECT f.id, f.nome,
 COUNT(nc.id) AS total_notas,
 COUNT(nc.id) FILTER (WHERE nc.divergencia_valor IS NULL OR nc.divergencia_valor = 0) AS sem_divergencia,
 ROUND(100.0 * COUNT(nc.id) FILTER (WHERE nc.divergencia_valor IS NULL OR nc.divergencia_valor = 0) / NULLIF(COUNT(nc.id), 0), 1)::float AS taxa_confiabilidade,
 AVG(EXTRACT(EPOCH FROM (nc.data_entrada - nc.data_emissao)) / 86400)::float AS lead_time_dias
 FROM fornecedor f
 LEFT JOIN nota_compra nc ON nc.fornecedor_id = f.id AND nc.casa_id = $1 AND nc.data_emissao >= $2
 WHERE f.casa_id = $1
 GROUP BY f.id, f.nome
 HAVING COUNT(nc.id) >= 3
 ORDER BY taxa_confiabilidade DESC, lead_time_dias ASC`, [casaId, inicio])).rows;
}