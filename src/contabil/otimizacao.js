/**
 * Motor de Otimização Fiscal
 *
 * Simula cenários fiscais para recomendar o regime tributário ótimo,
 * estima DAS antes do vencimento, identifica oportunidades de ICMS-ST,
 * e planeja transição para IBS/CBS da reforma tributária.
 *
 * Usa fórmulas de contabil/regras.js (aliquotaEfetiva, situacaoMei, etc.)
 * e dados reais de movimento/venda para simulações baseadas em fatos.
 *
 * IMPORTANTE: Isto é uma SIMULAÇÃO educacional. Não substitui consultoria
 * tributária profissional. O contador deve sempre validar as recomendações.
 */
import { consulta } from '../banco.js';
import { audita } from '../auditoria.js';
import {
  aliquotaEfetiva, situacaoMei, ANEXOS, ANEXO_DA_NATUREZA, TETO_SIMPLES, SUBLIMITE_SIMPLES,
  MEI, PRESUNCAO, REFORMA, proximaOpcaoIbsCbs, REGIMES,
} from './regras.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

/**
 * Busca receita dos últimos 12 meses por natureza (revenda/industria/servico).
 * Retorna { total, por_natureza: { revenda, industria, servico }, meses_com_dados }.
 */
async function receitaUltimos12Meses(casaId) {
 const linhas = (await consulta(
 `SELECT to_char(v.data, 'YYYY-MM') AS mes,
 COALESCE(SUM(CASE WHEN p.tipo = 'servico' THEN vi.total ELSE 0 END), 0)::float AS servico,
 COALESCE(SUM(CASE WHEN p.tipo = 'produto' THEN vi.total ELSE 0 END), 0)::float AS produto,
 COALESCE(SUM(v.total), 0)::float AS total
 FROM venda v
 LEFT JOIN venda_item vi ON vi.venda_id = v.id
 LEFT JOIN produto p ON p.id = vi.produto_id
 WHERE v.casa_id = $1 AND v.status = 'confirmada'
 AND v.data >= now() - interval '12 months'
 GROUP BY 1 ORDER BY 1`, [casaId])).rows;

 const porNatureza = { revenda: 0, industria: 0, servico: 0 };
 let total = 0;
 for (const l of linhas) {
 // Classifica produto como revenda ou industria baseado na config da empresa
 porNatureza.revenda += l.produto; // simplificação: trata tudo como revenda
 porNatureza.servico += l.servico;
 total += l.total;
 }
 return { total: cent(total), por_natureza: porNatureza, meses_com_dados: linhas.length, mensal: linhas };
}

/**
 * Simula imposto anual pelo Simples Nacional.
 * @param {number} rbt12 - Receita bruta acumulada nos últimos 12 meses
 * @param {string} anexo - 'I', 'II', 'III', 'V'
 * @returns {{ imposto_anual, aliquota_efetiva, faixa }}
 */
export function simulaSimples(rbt12, anexo) {
 if (rbt12 > TETO_SIMPLES) return { imposto_anual: null, aliquota_efetiva: null, motivo: 'acima_do_teto' };
 const aliq = aliquotaEfetiva(rbt12, anexo);
 if (aliq === null) return { imposto_anual: null, aliquota_efetiva: null, motivo: 'anexo_invalido' };
 const imposto = cent(rbt12 * aliq);
 const a = ANEXOS[anexo];
 const faixa = a?.faixas.find(([ate]) => rbt12 <= ate);
 return {
 imposto_anual: imposto,
 aliquota_efetiva: cent(aliq * 10000) / 100, // em percentual com 2 casas
 faixa_nome: faixa ? `Até R$ ${faixa[0].toLocaleString('pt-BR')}` : 'Acima do teto',
 anexo: `${ANEXOS[anexo]?.nome || anexo}`,
 };
}

/**
 * Simula imposto anual pelo Lucro Presumido.
 * Presunções: comércio 8%, indústria 8%, serviços 32%.
 * IRPJ: 15% sobre lucro presumido (+ 10% sobre parcela > R$ 60k/trimestre)
 * CSLL: 9% sobre lucro presumido
 * PIS: 0,65% sobre receita bruta
 * COFINS: 3% sobre receita bruta
 */
export function simulaLucroPresumido(receitaAnual, natureza = 'revenda') {
 const presuncaoMap = { revenda: 0.08, industria: 0.08, servico: 0.32, transporte: 0.16 };
 const presuncao = presuncaoMap[natureza] ?? 0.08;
 const lucroPresumido = cent(receitaAnual * presuncao);

 // IRPJ: 15% + adicional de 10% sobre o que exceder R$ 60k/trimestre (R$ 240k/ano)
 const irpjBase = lucroPresumido;
 const irpjNormal = cent(irpjBase * 0.15);
 const adicional = Math.max(0, cent((irpjBase - 240000) * 0.10));
 const irpj = cent(irpjNormal + adicional);

 const csll = cent(lucroPresumido * 0.09);
 const pis = cent(receitaAnual * 0.0065);
 const cofins = cent(receitaAnual * 0.03);

 const impostoTotal = cent(irpj + csll + pis + cofins);
 const aliquotaEfetivaPct = receitaAnual > 0 ? cent((impostoTotal / receitaAnual) * 10000) / 100 : 0;

 return {
 imposto_anual: impostoTotal,
 aliquota_efetiva: aliquotaEfetivaPct,
 detalhe: {
 lucro_presumido: cent(lucroPresumido),
 presuncao_pct: presuncao * 100,
 irpj: cent(irpj),
 irpj_adicional: cent(adicional),
 csll: cent(csll),
 pis: cent(pis),
 cofins: cent(cofins),
 },
 };
}

/**
 * Simula custo anual do MEI.
 * DAS fixo mensal (varia por atividade): ~R$ 70-76/mês em 2026.
 * Sem imposto sobre receita (até o limite).
 */
export function simulaMEI(receitaAnual, natureza = 'servico') {
 const situacao = situacaoMei(receitaAnual);
 // DAS aproximado por natureza (valores 2026)
 const dasMensal = { revenda: 70.60, industria: 71.60, servico: 75.60, transporte: 75.60 };
 const das = dasMensal[natureza] ?? 75.60;
 const dasAnual = cent(das * 12);

 return {
 imposto_anual: dasAnual,
 aliquota_efetiva: receitaAnual > 0 ? cent((dasAnual / receitaAnual) * 10000) / 100 : 0,
 das_mensal: das,
 situacao: situacao.nivel,
 dentro_do_limite: situacao.nivel === 'dentro' || situacao.nivel === 'perto',
 excesso: situacao.excesso,
 usado_pct: situacao.usado,
 limite: situacao.limite,
 };
}

/**
 * Compara todos os regimes aplicáveis e recomenda o melhor.
 * @param {string} casaId
 * @returns {{ comparacao, recomendacao, alerta }}
 */
export async function comparaRegimes(casaId) {
 const cfg = (await consulta(
 `SELECT mei, negocio_tipo, produtos_origem, natureza_padrao, cnpj, regime_tributario, criada_em::date::text AS criada
 FROM casa WHERE id = $1`, [casaId])).rows[0];
 if (!cfg) return { ok: false, erro: 'Empresa não encontrada.' };

 const receita = await receitaUltimos12Meses(casaId);
 if (receita.total <= 0) return { ok: false, erro: 'Sem dados de receita nos últimos 12 meses.' };

 const natureza = cfg.natureza_padrao ?? (cfg.negocio_tipo === 'servico' ? 'servico' : cfg.produtos_origem ?? 'revenda');
 const anexo = ANEXO_DA_NATUREZA[natureza] ?? 'I';

 const resultados = {};

 // MEI (só se elegível)
 if (cfg.mei || receita.total <= MEI.limiteAnual * 1.2) {
 resultados.mei = simulaMEI(receita.total, natureza);
 }

 // Simples Nacional (se dentro do teto)
 if (receita.total <= TETO_SIMPLES) {
 resultados.simples = simulaSimples(receita.total, anexo);
 }

 // Lucro Presumido (sempre disponível para PJ)
 const doc = String(cfg.cnpj ?? '').replace(/\D/g, '');
 if (doc.length === 14) {
 resultados.presumido = simulaLucroPresumido(receita.total, natureza);
 }

 // Determina o melhor regime (menor imposto anual válido)
 let melhor = null;
 let menorImposto = Infinity;
 for (const [regime, r] of Object.entries(resultados)) {
 if (r.imposto_anual !== null && r.imposto_anual < menorImposto) {
 menorImposto = r.imposto_anual;
 melhor = regime;
 }
 }

 const regimeAtual = cfg.regime_tributario ?? (cfg.mei ? 'mei' : 'simples');
 const economiaVsAtual = resultados[regimeAtual]
 ? cent((resultados[regimeAtual].imposto_anual ?? 0) - menorImposto)
 : null;

 // Alertas
 const alertas = [];
 if (resultados.mei && !resultados.mei.dentro_do_limite) {
 alertas.push({ tipo: 'atencao', texto: `MEI com excesso de R$ ${resultados.mei.excesso.toLocaleString('pt-BR')} (${resultados.mei.usado_pct}% do limite). Considere migrar para o Simples Nacional.` });
 }
 if (receita.total > SUBLIMITE_SIMPLES && receita.total <= TETO_SIMPLES) {
 alertas.push({ tipo: 'info', texto: `Receita acima do sublimite (R$ ${SUBLIMITE_SIMPLES.toLocaleString('pt-BR')}). ICMS/ISS serão cobrados separadamente no Simples.` });
 }
 if (receita.total > TETO_SIMPLES * 0.9) {
 alertas.push({ tipo: 'alerta', texto: `Receita próxima ao teto do Simples (R$ ${TETO_SIMPLES.toLocaleString('pt-BR')}). Planeje a migração para Lucro Presumido.` });
 }

 return {
 ok: true,
 receita_anual: receita.total,
 natureza,
 anexo,
 regime_atual: regimeAtual,
 comparacao: resultados,
 recomendacao: {
 melhor_regime: melhor,
 nome: REGIMES[melhor] || melhor,
 imposto_anual: menorImposto,
 economia_vs_atual: economiaVsAtual,
 },
 alertas,
 meses_com_dados: receita.meses_com_dados,
 gerado_em: new Date().toISOString(),
 };
}

/**
 * Estima o DAS do mês corrente com base na receita acumulada até hoje.
 * @param {string} casaId
 * @param {string} hoje - YYYY-MM-DD
 */
export async function estimaDAS(casaId, hoje) {
 const cfg = (await consulta(
 `SELECT mei, negocio_tipo, produtos_origem, natureza_padrao, regime_tributario FROM casa WHERE id = $1`, [casaId])).rows[0];
 if (!cfg) return { ok: false, erro: 'Empresa não encontrada.' };

 const mesAtual = hoje.slice(0, 7);
 const inicioMes = `${mesAtual}-01`;

 // Receita do mês atual
 const receitaMes = (await consulta(
 `SELECT COALESCE(SUM(v.total), 0)::float AS total
 FROM venda v WHERE v.casa_id = $1 AND v.status = 'confirmada'
 AND v.data >= $2 AND v.data <= $3`, [casaId, inicioMes, hoje])).rows[0].total;

 // RBT12 (últimos 12 meses incluindo o mês parcial)
 const receita12 = await receitaUltimos12Meses(casaId);
 const natureza = cfg.natureza_padrao ?? (cfg.negocio_tipo === 'servico' ? 'servico' : cfg.produtos_origem ?? 'revenda');
 const anexo = ANEXO_DA_NATUREZA[natureza] ?? 'I';

 const regime = cfg.regime_tributario ?? (cfg.mei ? 'mei' : 'simples');

 if (regime === 'mei') {
 const dasMensal = { revenda: 70.60, industria: 71.60, servico: 75.60, transporte: 75.60 };
 return {
 ok: true, regime: 'mei', das_estimado: dasMensal[natureza] ?? 75.60,
 receita_mes: cent(receitaMes), vencimento: `${hoje.slice(0, 7)}-${MEI.vencimentoDas}`,
 };
 }

 if (regime === 'simples') {
 const aliq = aliquotaEfetiva(receita12.total, anexo);
 if (aliq === null) return { ok: false, erro: 'Receita acima do teto do Simples.' };
 // DAS estimado = alíquota efetiva × receita do mês
 const dasEstimado = cent(receitaMes * aliq);
 return {
 ok: true, regime: 'simples', das_estimado: dasEstimado,
 aliquota_efetiva: cent(aliq * 10000) / 100,
 rbt12: cent(receita12.total), receita_mes: cent(receitaMes),
 anexo: ANEXOS[anexo]?.nome || anexo,
 vencimento: `${hoje.slice(0, 7)}-20`,
 };
 }

 return { ok: false, erro: `Regime "${regime}" não suportado para estimativa de DAS.` };
}

/**
 * Verifica proximidade do sublimite e teto do Simples.
 * @param {string} casaId
 */
export async function verificaLimitesSimples(casaId) {
 const receita = await receitaUltimos12Meses(casaId);
 const pctSublimite = SUBLIMITE_SIMPLES > 0 ? cent((receita.total / SUBLIMITE_SIMPLES) * 100) : 0;
 const pctTeto = TETO_SIMPLES > 0 ? cent((receita.total / TETO_SIMPLES) * 100) : 0;

 const mesesRestantes = 12 - receita.meses_com_dados;
 const projecaoAnual = receita.meses_com_dados > 0
 ? cent(receita.total * 12 / receita.meses_com_dados)
 : receita.total;

 return {
 receita_12m: receita.total,
 sublimite: { valor: SUBLIMITE_SIMPLES, usado_pct: pctSublimite, ultrapassou: receita.total > SUBLIMITE_SIMPLES },
 teto: { valor: TETO_SIMPLES, usado_pct: pctTeto, ultrapassou: receita.total > TETO_SIMPLES },
 projecao_anual: projecaoAnual,
 projeta_ultrapassar_teto: projecaoAnual > TETO_SIMPLES,
 meses_com_dados: receita.meses_com_dados,
 };
}

/**
 * Planejamento da reforma tributária (IBS/CBS).
 * Mostra janela de opção e impacto estimado.
 */
export async function planejamentoReforma(casaId, hoje) {
 const receita = await receitaUltimos12Meses(casaId);
 const janela = proximaOpcaoIbsCbs(hoje);

 // Impacto estimado: CBS 0,9% + IBS 0,1% = 1% sobre receita
 // No Simples, pode ser "por fora" (adicional) ou incluído na alíquota
 const impactoCBS = cent(receita.total * REFORMA.teste2026.cbs);
 const impactoIBS = cent(receita.total * REFORMA.teste2026.ibs);
 const impactoTotal = cent(impactoCBS + impactoIBS);

 return {
 receita_anual: receita.total,
 janela_opcao: janela,
 reforma: REFORMA.teste2026,
 impacto_estimado: {
 cbs: impactoCBS,
 ibs: impactoIBS,
 total: impactoTotal,
 pct_receita: cent((REFORMA.teste2026.cbs + REFORMA.teste2026.ibs) * 10000) / 100,
 },
 nota: 'Valores estimados com base nas alíquotas de teste de 2026. As alíquotas definitivas serão definidas por lei complementar.',
 };
}

/**
 * Salva uma simulação para histórico.
 */
export async function salvaSimulacao(casaId, tipo, parametros, resultado, { pessoaId = null } = {}) {
 const id = (await consulta(
 `INSERT INTO simulacao_fiscal (casa_id, tipo, parametros_json, resultado_json, regime_atual, regime_recomendado, economia_anual, pessoa_id)
 VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
 [casaId, tipo, JSON.stringify(parametros), JSON.stringify(resultado),
 resultado.regime_atual || null, resultado.recomendacao?.melhor_regime || null,
 resultado.recomendacao?.economia_vs_atual || null, pessoaId]
 )).rows[0].id;
 return { ok: true, id };
}

/** Lista simulações salvas da empresa. */
export async function listaSimulacoes(casaId, { limite = 20 } = {}) {
 return (await consulta(
 `SELECT id, tipo, regime_atual, regime_recomendado, economia_anual::float,
 criado_em::text, parametros_json, resultado_json
 FROM simulacao_fiscal WHERE casa_id = $1
 ORDER BY criado_em DESC LIMIT $2`, [casaId, limite])).rows;
}

/** Texto formatado para WhatsApp/copilot com resultado da comparação. */
export function textoDaComparacao(r) {
 if (!r.ok) return `❌ ${r.erro}`;
 let txt = `️ *Análise de Regime Tributário:*\n\n`;
 txt += `Receita anual: R$ ${r.receita_anual.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}\n`;
 txt += `Regime atual: ${REGIMES[r.regime_atual] || r.regime_atual}\n\n`;

 txt += `*Comparação:*\n`;
 for (const [regime, dados] of Object.entries(r.comparacao)) {
 if (dados.imposto_anual === null) continue;
 const marca = regime === r.recomendacao.melhor_regime ? '✅' : ' ';
 txt += `${marca} ${REGIMES[regime] || regime}: R$ ${dados.imposto_anual.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/ano (${dados.aliquota_efetiva}%)\n`;
 }

 txt += `\n *Recomendação:* ${r.recomendacao.nome}`;
 if (r.recomendacao.economia_vs_atual > 0) {
 txt += ` — economia de R$ ${r.recomendacao.economia_vs_atual.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/ano vs regime atual.`;
 } else if (r.recomendacao.economia_vs_atual === 0) {
 txt += ` — seu regime atual já é o mais econômico.`;
 }

 if (r.alertas.length) {
 txt += `\n\n⚠️ *Alertas:*\n`;
 for (const a of r.alertas) txt += `• ${a.texto}\n`;
 }

 txt += `\n\n _Esta é uma simulação educacional. Consulte seu contador antes de mudar de regime._`;
 return txt;
}