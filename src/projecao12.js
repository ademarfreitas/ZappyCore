/**
 * Projeção de 12 meses por drivers e cenários what-if (PROPOSTA, 1.5).
 *
 * Os drivers saem do histórico, na mesma base da DRE gerencial:
 *   · receita: média dos últimos 3 meses, com a sazonalidade do mesmo mês do
 *     ano anterior quando existe (fator = mês ÷ média do ano anterior);
 *   · % de deduções e de custo variável sobre a receita (últimos 6 meses);
 *   · despesas fixas: média dos últimos 3 meses;
 *   · contratos a receber vigentes (receita recorrente) entram por cima.
 * O cenário mexe nos drivers: preço (%), volume (%), custo variável (%),
 * despesa fixa nova a partir de um mês (contratação), investimento único.
 * Saída mês a mês: receita, margem de contribuição, EBITDA e caixa acumulado.
 */
import { consulta } from './banco.js';
import { competencia } from './consultas.js';
import { receitaRecorrente } from './contratos.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const mesMais = (ym, n) => { const [a, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(a, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };

/** Histórico mensal por grupo da DRE gerencial (24 meses). */
async function historico(casaId, hoje) {
  const ate = hoje.slice(0, 7);
  return (await consulta(
    `SELECT to_char(${competencia()}, 'YYYY-MM') AS mes, c.grupo_gerencial AS grupo,
            SUM(CASE WHEN (c.grupo_gerencial = 'receita') = (m.tipo = 'entrada') THEN m.valor ELSE -m.valor END)::float AS valor
       FROM movimento m JOIN categoria c ON c.id = m.categoria
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo IN ('entrada', 'saida')
        AND c.grupo_gerencial IN ('receita', 'deducao', 'custo_variavel', 'despesa_fixa', 'financeiro')
        AND ${competencia()} >= ($2 || '-01')::date - interval '24 months' AND ${competencia()} < ($2 || '-01')::date
      GROUP BY 1, 2`, [casaId, ate])).rows;
}

/** Os drivers a partir do histórico (pura). `mesAtual` = 'YYYY-MM' (excluído: está pela metade). */
export function drivers(linhas, mesAtual) {
  const por = {};
  for (const l of linhas) (por[l.mes] ??= {})[l.grupo] = (por[l.mes]?.[l.grupo] ?? 0) + l.valor;
  const ult = (n) => Array.from({ length: n }, (_, i) => mesMais(mesAtual, -(i + 1)));
  const media = (meses, g) => { const v = meses.map((m) => por[m]?.[g] ?? 0); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0; };
  const r3 = media(ult(3), 'receita');
  const r6 = media(ult(6), 'receita');
  const pct = (g) => (r6 > 0 ? media(ult(6), g) / r6 : 0);
  // sazonalidade: mês do ano anterior ÷ média dos 12 meses do ano anterior
  const ano = Array.from({ length: 12 }, (_, i) => mesMais(mesAtual, -(i + 1)));
  const mediaAno = media(ano, 'receita');
  const fatorDoMes = (ym) => {
    const passado = por[mesMais(ym, -12)]?.receita;
    if (!passado || mediaAno <= 0 || ano.filter((m) => por[m]?.receita).length < 10) return 1;
    return Math.min(2.5, Math.max(0.4, passado / mediaAno));
  };
  return {
    receitaBase: cent(r3), pctDeducao: pct('deducao'), pctCustoVariavel: pct('custo_variavel'),
    despesaFixa: cent(media(ult(3), 'despesa_fixa')), financeiro: cent(media(ult(3), 'financeiro')),
    fatorDoMes, mesesComDado: Object.keys(por).length,
  };
}

/** A projeção (pura) a partir dos drivers e do cenário. */
export function projeta(d, { mesInicial, meses = 12, caixaInicial = 0, recorrente = 0, preco = 0, volume = 0, custo = 0, novaDespesa = 0, novaDespesaDesde = 1, investimento = 0, investimentoMes = 1 } = {}) {
  const linhas = [];
  let caixa = caixaInicial;
  for (let i = 0; i < meses; i++) {
    const ym = mesMais(mesInicial, i);
    const receita = cent(d.receitaBase * d.fatorDoMes(ym) * (1 + preco / 100) * (1 + volume / 100) + recorrente);
    const deducoes = cent(receita * d.pctDeducao);
    // custo variável acompanha o volume (não o preço) e o choque de custo
    const custoVar = cent(d.receitaBase * d.fatorDoMes(ym) * (1 + volume / 100) * d.pctCustoVariavel * (1 + custo / 100));
    const mc = cent(receita - deducoes - custoVar);
    const fixas = cent(d.despesaFixa + (i + 1 >= novaDespesaDesde ? novaDespesa : 0));
    const ebitda = cent(mc - fixas);
    const resultado = cent(ebitda - d.financeiro);
    const inv = i + 1 === investimentoMes ? investimento : 0;
    caixa = cent(caixa + resultado - inv);
    linhas.push({ mes: ym, receita, deducoes, custoVar, mc, mcPct: receita > 0 ? Math.round((mc / receita) * 1000) / 10 : null, fixas, ebitda, resultado, investimento: inv, caixa });
  }
  const soma = (k) => cent(linhas.reduce((s, l) => s + l[k], 0));
  return { linhas, receita: soma('receita'), ebitda: soma('ebitda'), resultado: soma('resultado'), caixaFinal: caixa, menorCaixa: Math.min(...linhas.map((l) => l.caixa)), primeiroNegativo: linhas.find((l) => l.caixa < 0)?.mes ?? null };
}

export async function projecao12(casaId, hoje, cenario = {}, { caixaInicial = 0 } = {}) {
  const [hist, rec] = await Promise.all([historico(casaId, hoje), receitaRecorrente(casaId, hoje).catch(() => ({ mrr: 0 }))]);
  const d = drivers(hist, hoje.slice(0, 7));
  const base = projeta(d, { mesInicial: hoje.slice(0, 7), caixaInicial, recorrente: 0 });
  const comCenario = projeta(d, { mesInicial: hoje.slice(0, 7), caixaInicial, recorrente: 0, ...cenario });
  return { drivers: { ...d, fatorDoMes: undefined }, recorrente: rec, base, cenario: comCenario, temHistorico: d.mesesComDado >= 3 };
}

/** O cenário a partir do formulário (números com vírgula; limites sãos). */
export function cenarioDe(q) {
  const n = (k, min, max) => { const v = Number(String(q.get?.(k) ?? q[k] ?? '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : 0; };
  return { preco: n('preco', -90, 200), volume: n('volume', -90, 500), custo: n('custo', -90, 300), novaDespesa: n('despesa', 0, 1e8),
    novaDespesaDesde: Math.round(n('desde', 1, 12)) || 1, investimento: n('investimento', 0, 1e9), investimentoMes: Math.round(n('mes_inv', 1, 12)) || 1 };
}
