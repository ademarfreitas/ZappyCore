/**
 * O RESULTADO DO MÊS, numa regra só.
 *
 * Painel, barrinhas de tendência, Resultado (DRE) dos relatórios, DRE
 * gerencial e o fechamento do contador somavam os lançamentos cada um do seu
 * jeito. No mesmo mês (auditoria de 07/10, item 8) davam 850, 450 e 1150:
 * pró-labore contava num e não no outro, a "transferência entre contas"
 * lançada como saída virava despesa nas barrinhas, e o estorno do fornecedor
 * (dinheiro que VOLTOU) aumentava o custo no painel. Agora todos chamam isto.
 *
 * A regra:
 *   · base: movimentos do negócio, não cancelados, pela COMPETÊNCIA (a data do
 *     fato; gasto parcelado conta no mês de cada parcela — `competencia()`);
 *   · transferência fica FORA: tipo 'transferencia' e a categoria
 *     "Transferência entre contas" (grupo 'fora') são dinheiro mudando de lugar;
 *   · cada lançamento entra pelo efeito no resultado: entrada soma e saída
 *     subtrai, em qualquer grupo. Por isso o ESTORNO de fornecedor (entrada na
 *     categoria do gasto) reduz o custo/despesa daquela categoria, e a saída
 *     numa categoria de receita (estorno de venda) reduz a receita;
 *   · pró-labore e retirada do sócio (DISTRIBUICAO) ficam ABAIXO do resultado
 *     operacional: é o dono tirando o que o negócio gerou, não custo de operar.
 *     O "resultado" de todas as telas é o operacional; a "sobra" é o que fica
 *     depois da retirada;
 *   · CMV: quando houver custo da mercadoria vendida (cmvDoPeriodo), ele entra
 *     no lugar da "compra de mercadoria" (COMPRA_DE_MERCADORIA). Sem ele, a
 *     compra conta como custo no mês da compra, como sempre foi.
 *
 * Dois cortes do mesmo número: por tipo_dre (receita/custo/despesa — o DRE
 * simples e o painel) e por grupo gerencial (deduções, custos variáveis,
 * despesas fixas, financeiro — a DRE gerencial). As categorias do negócio têm
 * os dois, e a soma bate: receita − custos − despesas = EBITDA − financeiro.
 */
import { consulta } from './banco.js';
import { cmvParaResultado, linhasDeAjuste } from './cmv.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const pct = (v, base) => (base > 0 ? Math.round((v / base) * 1000) / 10 : null);

/**
 * O mês a que um lançamento pertence no RESULTADO. Gasto parcelado (IPTU em
 * 10x, compra em 3x) conta no mês de cada parcela — como o dono sente no
 * bolso; antes as 10 parcelas caíam todas no mês da compra e o lucro do mês
 * despencava. Venda parcelada continua no mês da venda (é quando se vendeu).
 */
export const competencia = (m = 'm') =>
  `(CASE WHEN ${m}.tipo = 'saida' AND ${m}.parcela_total IS NOT NULL THEN ${m}.data_caixa ELSE ${m}.data_fato END)`;

/** Categorias que são distribuição ao sócio, não despesa. */
export const DISTRIBUICAO = new Set(['prolabore']);
/** Categorias que o CMV substitui quando existe. */
export const COMPRA_DE_MERCADORIA = new Set(['mercadoria']);

export const GRUPOS = [
  ['receita', 'Receita bruta'],
  ['deducao', 'Deduções (impostos e devoluções)'],
  ['custo_variavel', 'Custos variáveis'],
  ['despesa_fixa', 'Despesas fixas'],
  ['financeiro', 'Resultado financeiro'],
];

/**
 * PONTO DE ENCAIXE DO CMV. A frente do custo médio troca o corpo desta função
 * para devolver o custo da mercadoria vendida no período (número ≥ 0), por
 * empresa. Enquanto devolve null, a compra de mercadoria é o custo.
 * `defineFonteDoCmv` existe para os testes (e para quem quiser plugar sem
 * mexer aqui).
 */
let fonteDoCmv = null;
export function defineFonteDoCmv(fn) { fonteDoCmv = fn ?? null; }
export async function cmvDoPeriodo(casaId, de, ate) {
  if (fonteDoCmv) return fonteDoCmv(casaId, de, ate);
  // custo médio de cada item vendido, menos o dos devolvidos (cmv.js); null para quem não controla estoque
  return cmvParaResultado(casaId, de, ate);
}

/**
 * As linhas do resultado: soma por empresa, centro de custo, categoria e
 * sentido, já sem transferência. `casaIds` é uma lista (consolidado do grupo).
 */
export async function linhasDoResultado(casaIds, de, ate, { bolso = 'negocio', porMes = false } = {}) {
  const r = await consulta(
    `SELECT m.casa_id, COALESCE(m.centro_custo_id, cc.centro_id) AS centro_id,
            c.id AS categoria, c.rotulo, c.tipo_dre, c.grupo_gerencial AS grupo, m.tipo,
            ${porMes ? `to_char(${competencia()}, 'YYYY-MM')` : 'NULL::text'} AS mes,
            SUM(m.valor)::float AS total
       FROM movimento m
       JOIN categoria c ON c.id = m.categoria
       LEFT JOIN centro_custo_categoria cc ON cc.casa_id = m.casa_id AND cc.categoria = m.categoria
      WHERE m.casa_id = ANY($1::uuid[]) AND m.bolso = $2 AND m.cancelado_em IS NULL
        AND m.tipo IN ('entrada', 'saida')
        AND COALESCE(c.grupo_gerencial, '') <> 'fora'
        AND ${competencia()} BETWEEN $3::date AND $4::date
      GROUP BY 1, 2, 3, 4, 5, 6, 7, 8`, [casaIds, bolso, de, ate]);
  return r.rows;
}

/** Linha sintética do CMV, no lugar da compra de mercadoria. */
const linhaCmv = (casaId, valor) => ({
  casa_id: casaId, centro_id: null, categoria: 'cmv', rotulo: 'Custo da mercadoria vendida',
  tipo_dre: 'custo', grupo: 'custo_variavel', tipo: 'saida', total: cent(valor),
});

/**
 * Troca a compra de mercadoria pelo CMV, empresa por empresa, quando o CMV
 * existe. `cmvPorCasa`: { casaId: número | null }.
 */
export function aplicaCmv(linhas, cmvPorCasa = {}) {
  const comCmv = Object.entries(cmvPorCasa).filter(([, v]) => v !== null && v !== undefined && Number.isFinite(Number(v)));
  if (!comCmv.length) return linhas;
  const trocadas = new Set(comCmv.map(([k]) => k));
  return [
    ...linhas.filter((l) => !(trocadas.has(String(l.casa_id)) && COMPRA_DE_MERCADORIA.has(l.categoria))),
    ...comCmv.map(([casa, v]) => linhaCmv(casa, Number(v))),
  ];
}

/**
 * O resultado a partir das linhas. Pura. Devolve os dois cortes (DRE simples
 * e gerencial) do MESMO número.
 */
export function montaResultado(linhas) {
  const g = Object.fromEntries(GRUPOS.map(([k]) => [k, { total: 0, categorias: [] }]));
  const porTipo = { receita: 0, custo: 0, despesa: 0 };
  const categorias = new Map();
  let distribuicao = 0;
  for (const l of linhas) {
    // efeito no resultado: entrada soma, saída subtrai
    const efeito = l.tipo === 'entrada' ? Number(l.total) : -Number(l.total);
    if (DISTRIBUICAO.has(l.categoria)) { distribuicao = cent(distribuicao - efeito); continue; }
    const tipoDre = l.tipo_dre ?? ({ receita: 'receita', custo_variavel: 'custo' }[l.grupo] ?? (l.grupo ? 'despesa' : null));
    if (!tipoDre) continue;
    // valor positivo = receita (no grupo receita) ou gasto (nos outros)
    const v = tipoDre === 'receita' ? efeito : -efeito;
    porTipo[tipoDre] = cent(porTipo[tipoDre] + v);
    const cat = categorias.get(l.categoria) ?? { id: l.categoria, rotulo: l.rotulo, tipo: tipoDre, grupo: l.grupo, total: 0 };
    cat.total = cent(cat.total + v);
    categorias.set(l.categoria, cat);
    const grupo = g[l.grupo] ? l.grupo : (tipoDre === 'receita' ? 'receita' : tipoDre === 'custo' ? 'custo_variavel' : 'despesa_fixa');
    const vg = grupo === 'receita' ? efeito : -efeito;
    g[grupo].total = cent(g[grupo].total + vg);
    const c = g[grupo].categorias.find((x) => x.id === l.categoria);
    if (c) c.total = cent(c.total + vg); else g[grupo].categorias.push({ id: l.categoria, rotulo: l.rotulo, total: cent(vg) });
  }
  for (const k of Object.keys(g)) g[k].categorias.sort((a, b) => b.total - a.total);

  const faturamento = porTipo.receita, custos = porTipo.custo, despesas = porTipo.despesa;
  const lucroBruto = cent(faturamento - custos);
  const resultado = cent(lucroBruto - despesas);
  const receitaLiquida = cent(g.receita.total - g.deducao.total);
  const margemContribuicao = cent(receitaLiquida - g.custo_variavel.total);
  const ebitda = cent(margemContribuicao - g.despesa_fixa.total);
  return {
    // DRE simples / painel
    faturamento, custos, despesas, lucroBruto,
    resultado,                          // = resultado operacional, o número de todas as telas
    resultadoOperacional: resultado,
    distribuicao,                       // pró-labore e retirada do sócio
    sobra: cent(resultado - distribuicao),
    sobraPorCem: faturamento > 0 ? Math.round((resultado / faturamento) * 100) : null,
    margemBruta: pct(lucroBruto, faturamento),
    margem: pct(resultado, faturamento),
    categorias: [...categorias.values()].sort((a, b) => b.total - a.total),
    // a devolução já saiu do faturamento (dedução, cmv.js); aqui o quanto, para a tela mostrar a conta
    devolucoes: categorias.get('devolucao_venda') ? -categorias.get('devolucao_venda').total : 0,
    cmv: categorias.has('cmv') ? categorias.get('cmv').total : null,
    // DRE gerencial
    grupos: g,
    receitaBruta: g.receita.total, deducoes: g.deducao.total, receitaLiquida,
    custosVariaveis: g.custo_variavel.total, margemContribuicao, margemContribuicaoPct: pct(margemContribuicao, receitaLiquida),
    despesasFixas: g.despesa_fixa.total, ebitda, ebitdaPct: pct(ebitda, receitaLiquida),
    financeiro: g.financeiro.total, resultadoPct: pct(resultado, receitaLiquida),
    // quanto precisa vender para empatar: fixas ÷ margem de contribuição %
    pontoEquilibrio: margemContribuicao > 0 && receitaLiquida > 0 ? cent(g.despesa_fixa.total / (margemContribuicao / receitaLiquida)) : null,
  };
}

/**
 * As linhas do período com o CMV já no lugar da compra (quando existe). No
 * negócio, mais as que não estão nos movimentos (cmv.js → linhasDeAjuste): a
 * devolução deduzindo a receita no mês em que aconteceu, a venda paga com
 * vale-troca e o abatimento de conta a receber pela devolução.
 */
export async function linhasComCmv(casaIds, de, ate, opcoes = {}) {
  const [linhas, cmvs, ajustes] = await Promise.all([
    linhasDoResultado(casaIds, de, ate, opcoes),
    Promise.all(casaIds.map(async (id) => [String(id), await cmvDoPeriodo(id, de, ate)])),
    (opcoes.bolso ?? 'negocio') === 'negocio' ? linhasDeAjuste(casaIds, de, ate) : [],
  ]);
  return [...aplicaCmv(linhas, Object.fromEntries(cmvs)), ...ajustes];
}

/** O resultado de uma empresa num período. */
export async function resultadoDoPeriodo(casaId, de, ate, { bolso = 'negocio' } = {}) {
  return montaResultado(await linhasComCmv([casaId], de, ate, { bolso }));
}

const dois = (n) => String(n).padStart(2, '0');
const fimDoMes = (ym) => { const [a, m] = ym.split('-').map(Number); return `${ym}-${dois(new Date(Date.UTC(a, m, 0)).getUTCDate())}`; };

/** Os últimos N meses de resultado (até o mês de `ate`), com zero onde não houve nada. */
export async function resultadoPorMes(casaId, ate, meses = 6, bolso = 'negocio') {
  const [a, m] = ate.split('-').map(Number);
  const chaves = [];
  for (let i = meses - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(a, m - 1 - i, 1));
    chaves.push(`${d.getUTCFullYear()}-${dois(d.getUTCMonth() + 1)}`);
  }
  const de = `${chaves[0]}-01`, ate2 = fimDoMes(chaves[chaves.length - 1]);
  const [linhas, ajustes] = await Promise.all([
    linhasDoResultado([casaId], de, ate2, { bolso, porMes: true }),
    bolso === 'negocio' ? linhasDeAjuste([casaId], de, ate2, { porMes: true }) : [],
  ]);
  return Promise.all(chaves.map(async (chave) => {
    const cmv = await cmvDoPeriodo(casaId, `${chave}-01`, fimDoMes(chave));
    const r = montaResultado([...aplicaCmv(linhas.filter((l) => l.mes === chave), { [String(casaId)]: cmv }), ...ajustes.filter((l) => l.mes === chave)]);
    return { competencia: chave, total: r.resultado };
  }));
}
