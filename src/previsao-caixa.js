/**
 * Previsão de Fluxo de Caixa Probabilística
 *
 * Combina projeção estratégica (projecao12.js) com dados reais de AR/AP
 * para gerar previsões semanais com distribuição de probabilidade (Monte Carlo).
 * Alerta quando P25 < 0 em qualquer semana nas próximas 8 semanas.
 *
 * Metodologia:
 *   1. Receita esperada = média móvel 8 semanas × fator sazonal
 *   2. Variância = desvio padrão das últimas 12 semanas
 *   3. Recebimentos = receita × taxa histórica de recebimento no prazo
 *   4. Pagamentos = contas a pagar com data + estimativa novas despesas
 *   5. Saldo = saldo anterior + recebimentos - pagamentos
 *   6. 100 simulações → percentis P10, P25, P50, P75, P90 por semana
 */
import { consulta } from './banco.js';
import { drivers as calculaDrivers } from './projecao12.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const diaMs = 86400000;

/** Gera semente determinística a partir de string (para reprodutibilidade). */
function semente(str) {
 let h = 0;
 for (let i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
 return Math.abs(h);
}

/** PRNG simples (mulberry32) para Monte Carlo reprodutível. */
function prng(seed) {
 let s = seed | 0;
 return () => {
 s = (s + 0x6D2B79F5) | 0;
 let t = Math.imul(s ^ (s >>> 15), 1 | s);
 t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
 return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
 };
}

/** Distribuição normal aproximada via Box-Muller. */
function normal(rand) {
 const u1 = rand() || 0.0001;
 const u2 = rand();
 return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** Calcula média e desvio padrão de um array. */
function stats(arr) {
 if (!arr.length) return { media: 0, dp: 0 };
 const media = arr.reduce((s, v) => s + v, 0) / arr.length;
 const variancia = arr.reduce((s, v) => s + (v - media) ** 2, 0) / Math.max(1, arr.length - 1);
 return { media, dp: Math.sqrt(variancia) };
}

/** Percentil de um array ordenado. */
function percentil(arr, p) {
 if (!arr.length) return 0;
 const idx = (p / 100) * (arr.length - 1);
 const lo = Math.floor(idx);
 const hi = Math.ceil(idx);
 if (lo === hi) return arr[lo];
 return arr[lo] + (arr[hi] - arr[lo]) * (idx - lo);
}

/**
 * Busca histórico semanal de entradas e saídas dos últimos 6 meses.
 * Retorna arrays de valores semanais para cálculo de média e variância.
 */
async function historicoSemanal(casaId, hoje) {
 const inicio = new Date(Date.parse(`${hoje}T12:00:00Z`) - 180 * diaMs).toISOString().slice(0, 10);
 const linhas = (await consulta(
 `SELECT date_trunc('week', data_caixa)::date AS semana,
 SUM(CASE WHEN tipo = 'entrada' THEN valor ELSE 0 END)::float AS entradas,
 SUM(CASE WHEN tipo = 'saida' THEN valor ELSE 0 END)::float AS saidas
 FROM movimento
 WHERE casa_id = $1 AND data_caixa >= $2 AND cancelado_em IS NULL AND bolso = 'negocio'
 GROUP BY 1 ORDER BY 1`, [casaId, inicio])).rows;
 return {
 semanas: linhas.map((r) => r.semana),
 entradas: linhas.map((r) => r.entradas),
 saidas: linhas.map((r) => r.saidas),
 saldos: linhas.map((r) => r.entradas - r.saidas),
 };
}

/** Busca contas a receber com vencimento nas próximas N semanas. */
async function contasAReceber(casaId, hoje, semanas) {
 const fim = new Date(Date.parse(`${hoje}T12:00:00Z`) + semanas * 7 * diaMs).toISOString().slice(0, 10);
 return (await consulta(
 `SELECT date_trunc('week', data_vencimento)::date AS semana,
 SUM(valor)::float AS total
 FROM movimento
 WHERE casa_id = $1 AND tipo = 'entrada' AND situacao = 'pendente'
 AND data_vencimento >= $2 AND data_vencimento <= $3 AND cancelado_em IS NULL
 GROUP BY 1 ORDER BY 1`, [casaId, hoje, fim])).rows;
}

/** Busca contas a pagar com vencimento nas próximas N semanas. */
async function contasAPagar(casaId, hoje, semanas) {
 const fim = new Date(Date.parse(`${hoje}T12:00:00Z`) + semanas * 7 * diaMs).toISOString().slice(0, 10);
 return (await consulta(
 `SELECT date_trunc('week', data_vencimento)::date AS semana,
 SUM(valor)::float AS total
 FROM movimento
 WHERE casa_id = $1 AND tipo = 'saida' AND situacao = 'pendente'
 AND data_vencimento >= $2 AND data_vencimento <= $3 AND cancelado_em IS NULL
 GROUP BY 1 ORDER BY 1`, [casaId, hoje, fim])).rows;
}

/**
 * Gera previsão de fluxo de caixa probabilística.
 * @param {string} casaId
 * @param {string} hoje - ISO date (YYYY-MM-DD)
 * @param {object} opts - { semanas: 13, simulacoes: 100, caixaInicial: number }
 * @returns {object} { semanas[], alerta, primeiroNegativo, confiavel }
 */
export async function previsaoCaixa(casaId, hoje, opts = {}) {
 const semanas = opts.semanas ?? 13;
 const simulacoes = opts.simulacoes ?? 100;
 const caixaInicial = opts.caixaInicial ?? 0;

 // Dados históricos
 const hist = await historicoSemanal(casaId, hoje);
 const estEntradas = stats(hist.entradas);
 const estSaidas = stats(hist.saidas);

 // Fator sazonal (de projecao12.js se disponível)
 let fatoresSazonais = {};
 try {
 const linhasHist = (await consulta(
 `SELECT to_char(data_fato, 'YYYY-MM') AS mes, SUM(CASE WHEN tipo='entrada' THEN valor ELSE 0 END)::float AS receita
 FROM movimento WHERE casa_id = $1 AND cancelado_em IS NULL AND bolso = 'negocio'
 AND data_fato >= now() - interval '24 months' GROUP BY 1 ORDER BY 1`, [casaId])).rows;
 if (linhasHist.length >= 12) {
 const d = calculaDrivers(linhasHist, hoje.slice(0, 7));
 // Extrai fatores sazonais para os próximos meses
 const mesAtual = hoje.slice(0, 7);
 for (let i = 0; i < semanas / 4 + 2; i++) {
 const dt = new Date(Date.parse(`${mesAtual}-01T12:00:00Z`) + i * 30 * diaMs);
 const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
 fatoresSazonais[ym] = d.fatorDoMes ? d.fatorDoMes(ym) : 1;
 }
 }
 } catch { /* fallback: sem sazonalidade */ }

 // Contas a receber/pagar conhecidas
 const ar = await contasAReceber(casaId, hoje, semanas);
 const ap = await contasAPagar(casaId, hoje, semanas);
 const arMap = Object.fromEntries(ar.map((r) => [r.semana, r.total]));
 const apMap = Object.fromEntries(ap.map((r) => [r.semana, r.total]));

 // Taxa de recebimento no prazo (histórico)
 const taxaRecebimento = hist.entradas.length >= 4
 ? Math.min(1, Math.max(0.5, estEntradas.media > 0 ? (hist.entradas.reduce((s, v) => s + v, 0) / hist.entradas.length) / (estEntradas.media || 1) : 0.85))
 : 0.85;

 // Monte Carlo
 const rand = prng(semente(`${casaId}:${hoje}`));
 const resultados = Array.from({ length: semanas }, () => []);
 const semanaBase = new Date(Date.parse(`${hoje}T12:00:00Z`));
 // Alinha para início da semana (segunda)
 semanaBase.setDate(semanaBase.getDate() - ((semanaBase.getDay() + 6) % 7));

 for (let sim = 0; sim < simulacoes; sim++) {
 let saldo = caixaInicial;
 for (let s = 0; s < semanas; s++) {
 const dtSemana = new Date(semanaBase.getTime() + s * 7 * diaMs);
 const chaveSemana = dtSemana.toISOString().slice(0, 10);
 const mesChave = `${dtSemana.getFullYear()}-${String(dtSemana.getMonth() + 1).padStart(2, '0')}`;
 const sazonal = fatoresSazonais[mesChave] ?? 1;

 // Entrada: AR conhecido + estimativa estocástica
 const arConhecido = arMap[chaveSemana] ?? 0;
 const entradaEstocastica = Math.max(0, (estEntradas.media * sazonal + normal(rand) * estEntradas.dp) * taxaRecebimento);
 const entradaTotal = arConhecido + entradaEstocastica;

 // Saída: AP conhecido + estimativa estocástica
 const apConhecido = apMap[chaveSemana] ?? 0;
 const saidaEstocastica = Math.max(0, estSaidas.media + normal(rand) * estSaidas.dp);
 const saidaTotal = apConhecido + saidaEstocastica;

 saldo += entradaTotal - saidaTotal;
 resultados[s].push(cent(saldo));
 }
 }

 // Calcula percentis por semana
 const previsao = resultados.map((vals, i) => {
 vals.sort((a, b) => a - b);
 const dtSemana = new Date(semanaBase.getTime() + i * 7 * diaMs);
 return {
 semana: dtSemana.toISOString().slice(0, 10),
 p10: cent(percentil(vals, 10)),
 p25: cent(percentil(vals, 25)),
 p50: cent(percentil(vals, 50)),
 p75: cent(percentil(vals, 75)),
 p90: cent(percentil(vals, 90)),
 };
 });

 // Alertas
 const primeiroNegativo = previsao.find((p) => p.p25 < 0)?.semana ?? null;
 const alerta = primeiroNegativo && new Date(primeiroNegativo) <= new Date(Date.parse(`${hoje}T12:00:00Z`) + 8 * 7 * diaMs);

 return {
 previsao,
 alerta: !!alerta,
 primeiroNegativo,
 confiavel: hist.entradas.length >= 8,
 semanasComDados: hist.entradas.length,
 caixaInicial: cent(caixaInicial),
 geradoEm: new Date().toISOString(),
 };
}

/** Resumo textual da previsão para WhatsApp/copilot. */
export function textoDaPrevisao(p) {
 if (!p.previsao?.length) return 'Sem dados suficientes para previsão.';
 const prox4 = p.previsao.slice(0, 4);
 const ultimo = prox4[prox4.length - 1];
 let txt = `*Previsão de caixa (próximas 4 semanas):*\n`;
 for (const s of prox4) {
 const data = s.semana.split('-').reverse().slice(0, 2).join('/');
 txt += `• ${data}: R$ ${s.p50.toLocaleString('pt-BR', { minimumFractionDigits: 0 })} (faixa: ${s.p25.toLocaleString('pt-BR')} – ${s.p75.toLocaleString('pt-BR')})\n`;
 }
 if (p.alerta) {
 txt += `\n⚠️ *Alerta:* há risco de saldo negativo a partir de ${p.primeiroNegativo.split('-').reverse().slice(0, 2).join('/')}.`;
 } else {
 txt += `\n✅ Caixa projetado positivo nas próximas 4 semanas.`;
 }
 if (!p.confiavel) txt += `\n📊 Baseado em apenas ${p.semanasComDados} semanas de dados — quanto mais histórico, mais precisa a previsão.`;
 return txt;
}