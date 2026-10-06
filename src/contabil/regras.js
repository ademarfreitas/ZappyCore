/**
 * As regras fiscais que o módulo do contador usa — num lugar só, por ano,
 * cada número com a fonte. Mudou a lei, muda AQUI (e o teste diz o que mudou).
 *
 * Nada aqui é "o imposto que você deve": são as BASES e ESTIMATIVAS que o
 * contador confere. O sistema organiza o dado; quem assina é o contador.
 *
 * Fontes (conferidas em 29/09/2026):
 *   · IRPF 2026: tabela mensal, redutor da Lei 15.270/2025 e tabela anual —
 *     gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas/2026
 *   · Dividendos: Lei 15.270/2025 (retenção de 10% acima de R$ 50 mil/mês da
 *     mesma PJ para a mesma PF; lucros apurados até 2025 preservados)
 *   · Simples Nacional: LC 123/2006, Anexos I a V (redação da LC 155/2016)
 *   · MEI: limite R$ 81.000/ano (LC 123, art. 18-A); DASN-SIMEI até 31/05;
 *     Relatório Mensal de Receitas Brutas (Res. CGSN 140/2018, Anexo X)
 *   · Reforma do consumo: LC 214/2025; CGSN ago/2026 — opção pelo IBS/CBS
 *     "por fora" de 1 a 30/09/2026 (jan–jun/2027) e 1 a 31/03/2027 (jul–dez);
 *     DEFIS integrada ao PGDAS-D a partir de 2027
 */

export const FONTES = {
  irpf2026: 'Receita Federal — Tributação de 2026 (tabelas mensal e anual; redução da Lei 15.270/2025)',
  simples: 'LC 123/2006, Anexos I a V, com a redação da LC 155/2016',
  mei: 'LC 123/2006, art. 18-A; Res. CGSN 140/2018',
  dividendos: 'Lei 15.270/2025',
  reforma: 'LC 214/2025; CGSN, agosto de 2026',
};

// ------------------------------------------------------------------ IRPF

/** Tabela progressiva MENSAL: [até, alíquota, parcela a deduzir]. */
const TABELA_MENSAL = {
  2026: [[2428.80, 0, 0], [2826.65, 0.075, 182.16], [3751.05, 0.15, 394.16], [4664.68, 0.225, 675.49], [Infinity, 0.275, 908.73]],
};
/** Redução mensal (Lei 15.270/2025): zera até R$ 5.000; decresce até R$ 7.350. */
const REDUCAO_MENSAL = {
  2026: { zeraAte: 5000, reducaoMaxima: 312.89, faixaAte: 7350, a: 978.62, b: 0.133145 },
};
/** Tabela ANUAL (declaração de 2027, ano-calendário 2026). */
const TABELA_ANUAL = {
  2026: [[29145.60, 0, 0], [33919.80, 0.075, 2185.92], [45012.60, 0.15, 4729.91], [55976.16, 0.225, 8105.85], [Infinity, 0.275, 10904.66]],
};
export const DEDUCOES_2026 = { dependenteMensal: 189.59, simplificadoMensal: 607.20, dependenteAnual: 2275.08, simplificadoAnual: 17640.00 };

const cent = (v) => Math.round(v * 100) / 100;
const ultimoAno = (tab, ano) => tab[ano] ?? tab[Math.max(...Object.keys(tab).map(Number).filter((a) => a <= ano))] ?? tab[Math.min(...Object.keys(tab).map(Number))];

function pelaTabela(tabela, base) {
  if (!(base > 0)) return 0;
  const [, aliq, deduz] = tabela.find(([ate]) => base <= ate);
  return Math.max(0, cent(base * aliq - deduz));
}

/**
 * IR do mês (carnê-leão / retenção), já com a redução de 2026.
 * @param rendimentos  rendimento tributável do mês (o que o redutor olha)
 * @param deducoes     o que abate da base (livro-caixa, INSS, dependentes…)
 * @param simplificado usa o MAIOR entre as deduções e o desconto simplificado
 *                     mensal (R$ 607,20 em 2026) — um substitui o outro, não somam.
 *                     É com ele que R$ 5.000 dá imposto zero (5.000 − 607,20 →
 *                     R$ 312,89 pela tabela, que a redução zera).
 */
export function irMensal({ rendimentos, deducoes = 0, ano = 2026, simplificado = false }) {
  const abate = simplificado ? Math.max(deducoes, DEDUCOES_2026.simplificadoMensal) : deducoes;
  const base = Math.max(0, cent(rendimentos - abate));
  const pelaTab = pelaTabela(ultimoAno(TABELA_MENSAL, ano), base);
  const red = ultimoAno(REDUCAO_MENSAL, ano);
  let reducao = 0;
  if (red && rendimentos <= red.zeraAte) reducao = Math.min(pelaTab, red.reducaoMaxima);
  else if (red && rendimentos <= red.faixaAte) reducao = Math.max(0, cent(red.a - red.b * rendimentos));
  return { base, pelaTabela: pelaTab, reducao: cent(Math.min(reducao, pelaTab)), imposto: cent(Math.max(0, pelaTab - reducao)) };
}

/** IR anual pela tabela (sem a redução anual — estimativa para a conversa com o contador). */
export const irAnual = (base, ano = 2026) => pelaTabela(ultimoAno(TABELA_ANUAL, ano), base);

// ------------------------------------------------------------------ dividendos (Lei 15.270/2025)

export const DIVIDENDOS = { limiteMensal: 50000, aliquotaRetencao: 0.10, desde: '2026-01-01' };
/** Distribuição do mês a uma pessoa: acima de R$ 50 mil, 10% sobre o TOTAL do mês. */
export function retencaoDividendos(valorDoMes) {
  return valorDoMes > DIVIDENDOS.limiteMensal ? cent(valorDoMes * DIVIDENDOS.aliquotaRetencao) : 0;
}

// ------------------------------------------------------------------ Simples Nacional

/** [até RBT12, alíquota nominal, parcela a deduzir] por anexo. */
export const ANEXOS = {
  I: { nome: 'Anexo I — Comércio', faixas: [[180000, 0.04, 0], [360000, 0.073, 5940], [720000, 0.095, 13860], [1800000, 0.107, 22500], [3600000, 0.143, 87300], [4800000, 0.19, 378000]] },
  II: { nome: 'Anexo II — Indústria', faixas: [[180000, 0.045, 0], [360000, 0.078, 5940], [720000, 0.10, 13860], [1800000, 0.112, 22500], [3600000, 0.147, 85500], [4800000, 0.30, 720000]] },
  III: { nome: 'Anexo III — Serviços', faixas: [[180000, 0.06, 0], [360000, 0.112, 9360], [720000, 0.135, 17640], [1800000, 0.16, 35640], [3600000, 0.21, 125640], [4800000, 0.33, 648000]] },
  V: { nome: 'Anexo V — Serviços (fator R abaixo de 28%)', faixas: [[180000, 0.155, 0], [360000, 0.18, 4500], [720000, 0.195, 9900], [1800000, 0.205, 17100], [3600000, 0.23, 62100], [4800000, 0.305, 540000]] },
};
export const TETO_SIMPLES = 4800000;
export const SUBLIMITE_SIMPLES = 3600000;

/**
 * Alíquota efetiva = (RBT12 × nominal − parcela a deduzir) ÷ RBT12.
 * Empresa com menos de 12 meses: o RBT12 é proporcional (média × 12) — quem
 * passa `rbt12` já proporcional é o chamador.
 */
export function aliquotaEfetiva(rbt12, anexo) {
  const a = ANEXOS[anexo];
  if (!a) return null;
  if (!(rbt12 > 0)) return a.faixas[0][1];
  if (rbt12 > TETO_SIMPLES) return null;
  const [, nominal, deduz] = a.faixas.find(([ate]) => rbt12 <= ate);
  return Math.round(((rbt12 * nominal - deduz) / rbt12) * 100000) / 100000;
}

/** A natureza da receita → o anexo provável (serviço vai ao III; o fator R, o contador confirma). */
export const ANEXO_DA_NATUREZA = { revenda: 'I', industria: 'II', servico: 'III', transporte: 'III' };

// ------------------------------------------------------------------ MEI

export const MEI = { limiteAnual: 81000, limiteMensal: 6750, tolerancia: 0.20, prazoDasn: '05-31', vencimentoDas: 20 };
/** Presunção de lucro para a parcela isenta do IR do MEI. */
export const PRESUNCAO = { revenda: 0.08, industria: 0.08, transporte: 0.16, servico: 0.32 };

/** Limite do ano: cheio, ou proporcional ao número de meses (ano de abertura). */
export const limiteMei = (meses = 12) => cent(MEI.limiteMensal * Math.max(1, Math.min(12, meses)));

/**
 * Onde o MEI está em relação ao limite:
 *   · dentro;
 *   · excesso até 20%: paga a diferença como Simples e sai do MEI em 1º de janeiro seguinte;
 *   · excesso acima de 20%: sai do MEI com efeito retroativo a janeiro do ano do excesso.
 */
export function situacaoMei(receitaAnual, meses = 12) {
  const limite = limiteMei(meses);
  const excesso = cent(Math.max(0, receitaAnual - limite));
  const pct = limite > 0 ? receitaAnual / limite : 0;
  const nivel = excesso === 0 ? (pct >= 0.8 ? 'perto' : 'dentro') : excesso <= limite * MEI.tolerancia ? 'excesso_ate_20' : 'excesso_acima_20';
  return { limite, receita: cent(receitaAnual), usado: Math.round(pct * 1000) / 10, excesso, nivel };
}

/**
 * A parcela do lucro do MEI que é ISENTA no IR do dono: a presunção sobre a
 * receita de cada natureza. O que o livro-caixa mostrar acima disso é
 * tributável — a não ser que haja escrituração contábil (aí o lucro contábil
 * todo pode ser isento). O contador decide qual vale.
 */
export function parcelaIsentaMei({ receitas, lucroEvidenciado }) {
  const isenta = cent(Object.entries(receitas).reduce((s, [nat, v]) => s + (PRESUNCAO[nat] ?? PRESUNCAO.servico) * (v || 0), 0));
  const tributavel = cent(Math.max(0, (lucroEvidenciado ?? 0) - isenta));
  return { isenta, lucroEvidenciado: cent(lucroEvidenciado ?? 0), tributavel };
}

// ------------------------------------------------------------------ reforma do consumo (IBS/CBS)

export const REFORMA = {
  teste2026: { cbs: 0.009, ibs: 0.001, nota: 'Em 2026 a CBS (0,9%) e o IBS (0,1%) são de teste. Simples e MEI estão dispensados de destacar na nota; o destaque passa a ser exigido em 4/1/2027.' },
  opcoes: [
    { de: '2026-09-01', ate: '2026-09-30', vale: 'jan a jun de 2027' },
    { de: '2027-03-01', ate: '2027-03-31', vale: 'jul a dez de 2027' },
  ],
};
/** A próxima janela para o Simples escolher pagar IBS/CBS "por fora" (ou null). */
export const proximaOpcaoIbsCbs = (hoje) => REFORMA.opcoes.find((o) => o.ate >= hoje) ?? null;

// ------------------------------------------------------------------ regime

export const REGIMES = {
  mei: 'MEI (SIMEI)',
  simples: 'Simples Nacional',
  presumido: 'Lucro Presumido',
  real: 'Lucro Real',
  autonomo: 'Autônomo sem CNPJ (carnê-leão)',
};
/** O regime da casa: o escolhido; senão, deduzido do cadastro. */
export function regimeDa(casa) {
  if (REGIMES[casa?.regime_tributario]) return casa.regime_tributario;
  if (casa?.mei) return 'mei';
  const doc = String(casa?.cnpj ?? '').replace(/\D/g, '');
  if (doc.length === 14) return 'simples';
  return 'autonomo';
}

/**
 * Categorias de saída que o livro-caixa do autônomo PODE deduzir (despesas
 * de custeio necessárias à atividade). É o palpite inicial; o contador confere
 * item a item — transporte e marketing, por exemplo, dependem da atividade.
 */
export const DEDUTIVEL_LIVRO_CAIXA = new Set(['mercadoria', 'servico_terceiro', 'pessoal_neg', 'estrutura', 'impostos', 'taxas_cartao']);
