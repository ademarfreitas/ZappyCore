/**
 * Benchmarking Setorial Anonimizado
 *
 * Compara KPIs anonimizados entre empresas do mesmo setor e região,
 * mostrando "seu ticket médio é 15% abaixo da média do setor".
 * Cria efeito de rede que retém clientes e atrai novos.
 *
 * Princípios de privacidade:
 * - Dados agregados em nível setor+estado, nunca individual
 * - Mínimo de 10 empresas por bucket para publicar
 * - Valores extremos winsorizados (P1-P99) para evitar identificação por outlier
 * - Hash irreversível do casa_id para agregar sem expor identidade
 * - Opt-in explícito + direito de exclusão a qualquer momento
 *
 * Setores (~30): pet_shop, restaurante, bar, salon, oficina, clinica,
 * loja_roupas, loja_calcados, material_construcao, farmacia, supermercado,
 * distribuidora, servicos_ti, consultoria, escola, academia, lavanderia, etc.
 */
import { createHash } from 'node:crypto';
import { consulta, transacao } from './banco.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

/** Mínimo de empresas por bucket para publicar benchmark. */
const MINIMO_EMPRESAS = 10;

/** Hash irreversível do casa_id para anonimização. */
export function hashCasaId(casaId) {
 return createHash('sha256').update(`benchmark:${casaId}`).digest('hex').slice(0, 16);
}

/** Winsorização: limita valores ao intervalo P1-P99 para evitar identificação por outlier. */
function winsorize(arr) {
 if (arr.length < 5) return arr;
 const sorted = [...arr].sort((a, b) => a - b);
 const p1 = sorted[Math.floor(sorted.length * 0.01)] ?? sorted[0];
 const p99 = sorted[Math.floor(sorted.length * 0.99)] ?? sorted[sorted.length - 1];
 return arr.map((v) => Math.max(p1, Math.min(p99, v)));
}

/** Calcula mediana de um array. */
function mediana(arr) {
 if (!arr.length) return 0;
 const sorted = [...arr].sort((a, b) => a - b);
 const mid = Math.floor(sorted.length / 2);
 return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Calcula percentil de um valor dentro de uma distribuição. */
function percentilDe(valor, arr) {
 if (!arr.length) return null;
 const abaixo = arr.filter((v) => v < valor).length;
 return cent((abaixo / arr.length) * 100);
}

/**
 * Calcula KPIs mensais de uma empresa para benchmarking.
 * @param {string} casaId
 * @param {string} mes - YYYY-MM
 * @returns {object|null} KPIs ou null se dados insuficientes
 */
export async function calculaKpisEmpresa(casaId, mes) {
 const [ano, m] = mes.split('-').map(Number);
 const inicio = `${mes}-01`;
 const fim = new Date(Date.UTC(ano, m, 0)).toISOString().slice(0, 10);

 // Receita total
 const receita = (await consulta(
 `SELECT COALESCE(SUM(valor), 0)::float AS total FROM movimento
 WHERE casa_id = $1 AND tipo = 'entrada' AND bolso = 'negocio'
 AND cancelado_em IS NULL AND data_fato BETWEEN $2 AND $3`, [casaId, inicio, fim])).rows[0].total;

 if (receita <= 0) return null;

 // Despesas totais
 const despesa = (await consulta(
 `SELECT COALESCE(SUM(valor), 0)::float AS total FROM movimento
 WHERE casa_id = $1 AND tipo = 'saida' AND bolso = 'negocio'
 AND cancelado_em IS NULL AND data_fato BETWEEN $2 AND $3`, [casaId, inicio, fim])).rows[0].total;

 // Número de vendas
 const vendas = (await consulta(
 `SELECT COUNT(*)::int AS n, COALESCE(AVG(total), 0)::float AS ticket_medio
 FROM venda WHERE casa_id = $1 AND status = 'confirmada'
 AND data BETWEEN $2 AND $3`, [casaId, inicio, fim])).rows[0];

 // Margem bruta (receita - custo variável) / receita
 const custoVar = (await consulta(
 `SELECT COALESCE(SUM(valor), 0)::float AS total FROM movimento
 WHERE casa_id = $1 AND tipo = 'saida' AND bolso = 'negocio'
 AND cancelado_em IS NULL AND data_fato BETWEEN $2 AND $3
 AND categoria IN ('cmv', 'custo_variavel', 'mercadoria')`, [casaId, inicio, fim])).rows[0].total;

 const margemBruta = receita > 0 ? cent(((receita - custoVar) / receita) * 100) : 0;
 const margemLiquida = receita > 0 ? cent(((receita - despesa) / receita) * 100) : 0;
 const despesaFixaPct = receita > 0 ? cent((despesa / receita) * 100) : 0;

 // Inadimplência (% de contas a receber vencidas)
 const inadimplencia = (await consulta(
 `SELECT
 COALESCE(SUM(valor) FILTER (WHERE situacao = 'pendente' AND data_vencimento < $4), 0)::float AS vencido,
 COALESCE(SUM(valor) FILTER (WHERE tipo = 'entrada'), 0)::float AS total
 FROM movimento WHERE casa_id = $1 AND tipo = 'entrada' AND bolso = 'negocio'
 AND cancelado_em IS NULL AND data_fato BETWEEN $2 AND $3`, [casaId, inicio, fim, fim])).rows[0];
 const inadimplenciaPct = inadimplencia.total > 0 ? cent((inadimplencia.vencido / inadimplencia.total) * 100) : 0;

 // Headcount
 const headcount = (await consulta(
 `SELECT COUNT(*)::int AS n FROM funcionario WHERE casa_id = $1 AND ativo`, [casaId])).rows[0].n || 1;

 return {
 receita: cent(receita),
 despesa: cent(despesa),
 margem_bruta_pct: margemBruta,
 margem_liquida_pct: margemLiquida,
 despesa_fixa_pct: despesaFixaPct,
 ticket_medio: cent(vendas.ticket_medio),
 volume_vendas: vendas.n,
 inadimplencia_pct: inadimplenciaPct,
 receita_por_funcionario: cent(receita / headcount),
 crescimento_mom: null, // calculado no batch comparando com mês anterior
 };
}

/**
 * Batch mensal: calcula KPIs de todas as empresas opt-in e agrega por setor+estado.
 * Chamado no dia 5 de cada mês via scheduled task ou manualmente.
 */
export async function batchBenchmarkMensal(mes, { pessoaId = null } = {}) {
 // Empresas opt-in com plano ativo e dados suficientes
 const empresas = (await consulta(
 `SELECT c.id, c.negocio_tipo, c.estado, cp.status
 FROM casa c
 JOIN benchmark_config bc ON bc.casa_id = c.id AND bc.opt_in
 LEFT JOIN casa_plano cp ON cp.casa_id = c.id
 WHERE cp.status = 'ativo' OR cp.status IS NULL`)).rows;

 if (!empresas.length) return { ok: true, processadas: 0, buckets_publicados: 0 };

 let processadas = 0;
 const kpisPorBucket = {};

 for (const emp of empresas) {
 const kpis = await calculaKpisEmpresa(emp.id, mes);
 if (!kpis) continue;

 const setor = emp.negocio_tipo || 'outros';
 const estado = emp.estado || 'BR';
 const chave = `${setor}:${estado}`;

 if (!kpisPorBucket[chave]) kpisPorBucket[chave] = { setor, estado, empresas: [] };
 kpisPorBucket[chave].empresas.push({
 hash: hashCasaId(emp.id),
 ...kpis,
 });
 processadas++;
 }

 // Agrega e publica buckets com mínimo de empresas
 let bucketsPublicados = 0;
 await transacao(async (c) => {
 for (const [chave, bucket] of Object.entries(kpisPorBucket)) {
 if (bucket.empresas.length < MINIMO_EMPRESAS) continue;

 const kpiNames = ['receita', 'margem_bruta_pct', 'margem_liquida_pct', 'ticket_medio',
 'inadimplencia_pct', 'receita_por_funcionario', 'despesa_fixa_pct'];

 for (const kpi of kpiNames) {
 const valores = winsorize(bucket.empresas.map((e) => e[kpi]).filter((v) => v != null));
 if (valores.length < MINIMO_EMPRESAS) continue;

 const sorted = [...valores].sort((a, b) => a - b);
 const p10 = sorted[Math.floor(sorted.length * 0.1)] ?? sorted[0];
 const p25 = sorted[Math.floor(sorted.length * 0.25)] ?? sorted[0];
 const p50 = mediana(valores);
 const p75 = sorted[Math.floor(sorted.length * 0.75)] ?? sorted[sorted.length - 1];
 const p90 = sorted[Math.floor(sorted.length * 0.9)] ?? sorted[sorted.length - 1];

 await c.query(
 `INSERT INTO benchmark_kpi_mensal (setor, estado, mes, kpi, empresas_count,
 p10, p25, mediana, p75, p90, media)
 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
 ON CONFLICT (setor, estado, mes, kpi) DO UPDATE SET
 empresas_count = EXCLUDED.empresas_count, p10 = EXCLUDED.p10, p25 = EXCLUDED.p25,
 mediana = EXCLUDED.mediana, p75 = EXCLUDED.p75, p90 = EXCLUDED.p90, media = EXCLUDED.media`,
 [bucket.setor, bucket.estado, mes, kpi, valores.length,
 cent(p10), cent(p25), cent(p50), cent(p75), cent(p90),
 cent(valores.reduce((s, v) => s + v, 0) / valores.length)]);
 }
 bucketsPublicados++;
 }
 });

 return { ok: true, processadas, buckets_publicados: bucketsPublicados };
}

/**
 * Retorna comparação de uma empresa contra o benchmark do seu setor.
 * @param {string} casaId
 * @param {string} mes - YYYY-MM
 */
export async function benchmarkDaEmpresa(casaId, mes) {
 const casa = (await consulta(
 'SELECT negocio_tipo, estado FROM casa WHERE id = $1', [casaId])).rows[0];
 if (!casa) return { ok: false, erro: 'Empresa não encontrada.' };

 const optIn = (await consulta(
 'SELECT opt_in FROM benchmark_config WHERE casa_id = $1', [casaId])).rows[0];
 if (!optIn?.opt_in) return { ok: false, erro: 'Empresa não optou pelo benchmarking.' };

 const setor = casa.negocio_tipo || 'outros';
 const estado = casa.estado || 'BR';

 // KPIs da empresa
 const kpisEmpresa = await calculaKpisEmpresa(casaId, mes);
 if (!kpisEmpresa) return { ok: false, erro: 'Dados insuficientes para calcular KPIs.' };

 // Benchmarks do setor
 const benchmarks = (await consulta(
 `SELECT kpi, empresas_count, p10::float, p25::float, mediana::float, p75::float, p90::float, media::float
 FROM benchmark_kpi_mensal
 WHERE setor = $1 AND estado = $2 AND mes = $3`, [setor, estado, mes])).rows;

 if (!benchmarks.length) {
 // Tenta benchmark nacional se não tiver estadual
 const nacional = (await consulta(
 `SELECT kpi, empresas_count, p10::float, p25::float, mediana::float, p75::float, p90::float, media::float
 FROM benchmark_kpi_mensal
 WHERE setor = $1 AND mes = $2 AND empresas_count >= $3
 ORDER BY empresas_count DESC LIMIT 10`, [setor, mes, MINIMO_EMPRESAS])).rows;
 if (!nacional.length) return { ok: false, erro: `Dados insuficientes para o setor "${setor}" neste mês.` };
 return montaComparacao(kpisEmpresa, nacional, setor, 'Brasil');
 }

 return montaComparacao(kpisEmpresa, benchmarks, setor, estado);
}

function montaComparacao(kpisEmpresa, benchmarks, setor, regiao) {
 const comparacoes = benchmarks.map((b) => {
 const valorEmpresa = kpisEmpresa[b.kpi];
 if (valorEmpresa == null) return null;
 const todosValores = [b.p10, b.p25, b.mediana, b.p75, b.p90];
 const pct = percentilDe(valorEmpresa, todosValores);
 const diffMediana = b.mediana !== 0 ? cent(((valorEmpresa - b.mediana) / b.mediana) * 100) : 0;
 return {
 kpi: b.kpi,
 valor_empresa: cent(valorEmpresa),
 mediana_setor: cent(b.mediana),
 diferenca_pct: diffMediana,
 percentil: pct,
 faixa: { p10: cent(b.p10), p25: cent(b.p25), p75: cent(b.p75), p90: cent(b.p90) },
 empresas_no_benchmark: b.empresas_count,
 };
 }).filter(Boolean);

 return {
 ok: true,
 setor,
 regiao,
 mes: null, // preenchido pelo chamador
 comparacoes,
 };
}

/** Texto formatado para WhatsApp/copilot com resultado do benchmark. */
export function textoDoBenchmark(resultado) {
 if (!resultado.ok) return `📊 ${resultado.erro}`;
 let txt = `📊 *Benchmark: ${resultado.setor} (${resultado.regiao})*\n\n`;
 for (const c of resultado.comparacoes.slice(0, 5)) {
 const nomeKpi = {
 receita: 'Receita', margem_bruta_pct: 'Margem bruta', margem_liquida_pct: 'Margem líquida',
 ticket_medio: 'Ticket médio', inadimplencia_pct: 'Inadimplência',
 receita_por_funcionario: 'Receita/funcionário', despesa_fixa_pct: 'Despesa fixa',
 }[c.kpi] || c.kpi;

 const emoji = c.diferenca_pct > 10 ? '🟢' : c.diferenca_pct > -10 ? '🟡' : '🔴';
 const sinal = c.diferenca_pct > 0 ? '+' : '';
 txt += `${emoji} *${nomeKpi}:* R$ ${c.valor_empresa.toLocaleString('pt-BR')} (mediana: R$ ${c.mediana_setor.toLocaleString('pt-BR')}, ${sinal}${c.diferenca_pct}%)\n`;
 }
 txt += `\nBaseado em ${resultado.comparacoes[0]?.empresas_no_benchmark || '?'} empresas do setor.`;
 return txt;
}

/** Habilita/desabilita opt-in de benchmarking para uma empresa. */
export async function setOptInBenchmark(casaId, optIn, { pessoaId = null } = {}) {
 await consulta(
 `INSERT INTO benchmark_config (casa_id, opt_in, atualizado_em)
 VALUES ($1, $2, now())
 ON CONFLICT (casa_id) DO UPDATE SET opt_in = $2, atualizado_em = now()`, [casaId, optIn]);
 return { ok: true, opt_in: optIn };
}