/**
 * Controladoria para PME (PROPOSTA-ESTRATEGICA-2026-10.md, aposta 1):
 *
 *   Receita bruta
 *   − Deduções (impostos sobre a venda, devoluções)      = Receita líquida
 *   − Custos variáveis (mercadoria, terceiros, taxas de
 *     cartão, frete, comissões)                           = Margem de contribuição
 *   − Despesas fixas (pessoal, pró-labore, estrutura…)    = EBITDA
 *   − Resultado financeiro (juros e tarifas)              = Resultado
 *
 * A mesma base do DRE simples (relatorios.js): movimentos do negócio, pela
 * competência (consultas.js). Muda só a abertura. Por UNIDADE (cada empresa
 * do grupo, multiempresa) e CONSOLIDADA; e por CENTRO DE CUSTO (o do
 * lançamento ou, sem ele, o padrão da categoria).
 */
import { consulta } from './banco.js';
import { competencia, periodo as periodoDe } from './consultas.js';
import { ajustesDoPeriodo, ROTULO_CMV, ROTULO_DEVOLUCOES, ROTULO_VALE } from './cmv.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const pct = (v, base) => (base > 0 ? Math.round((v / base) * 1000) / 10 : null);

export const GRUPOS = [
  ['receita', 'Receita bruta'],
  ['deducao', 'Deduções (impostos e devoluções)'],
  ['custo_variavel', 'Custos variáveis'],
  ['despesa_fixa', 'Despesas fixas'],
  ['financeiro', 'Resultado financeiro'],
];

/**
 * A DRE gerencial a partir das linhas (grupo, categoria, rótulo, tipo, total). Pura.
 * Receita de entrada soma; saída nos grupos de custo subtrai. Entrada fora de
 * "receita" (ex.: juro recebido) entra no grupo dela com sinal trocado.
 */
export function montaDre(linhas) {
  const g = Object.fromEntries(GRUPOS.map(([k]) => [k, { total: 0, categorias: [] }]));
  for (const l of linhas) {
    if (!g[l.grupo]) continue;
    // valor positivo = aumenta o resultado
    const v = l.grupo === 'receita' ? (l.tipo === 'entrada' ? l.total : -l.total) : (l.tipo === 'saida' ? l.total : -l.total);
    g[l.grupo].total = cent(g[l.grupo].total + v);
    const c = g[l.grupo].categorias.find((x) => x.id === l.categoria);
    if (c) c.total = cent(c.total + v); else g[l.grupo].categorias.push({ id: l.categoria, rotulo: l.rotulo, total: cent(v) });
  }
  for (const k of Object.keys(g)) g[k].categorias.sort((a, b) => b.total - a.total);
  const receitaBruta = g.receita.total;
  const receitaLiquida = cent(receitaBruta - g.deducao.total);
  const margemContribuicao = cent(receitaLiquida - g.custo_variavel.total);
  const ebitda = cent(margemContribuicao - g.despesa_fixa.total);
  const resultado = cent(ebitda - g.financeiro.total);
  return {
    grupos: g,
    receitaBruta, deducoes: g.deducao.total, receitaLiquida,
    custosVariaveis: g.custo_variavel.total, margemContribuicao, margemContribuicaoPct: pct(margemContribuicao, receitaLiquida),
    despesasFixas: g.despesa_fixa.total, ebitda, ebitdaPct: pct(ebitda, receitaLiquida),
    financeiro: g.financeiro.total, resultado, resultadoPct: pct(resultado, receitaLiquida),
    // quanto precisa vender para empatar: fixas ÷ margem de contribuição %
    pontoEquilibrio: margemContribuicao > 0 && receitaLiquida > 0 ? cent(g.despesa_fixa.total / (margemContribuicao / receitaLiquida)) : null,
  };
}

/**
 * Linhas da DRE por empresa e centro de custo, num período. Mais as que não
 * estão nos movimentos (cmv.js): o CMV no lugar da compra de mercadoria (quem
 * controla estoque; no centro de custo da categoria "mercadoria"), as
 * devoluções como dedução, a venda paga com vale-troca e o abatimento de
 * conta a receber pela devolução, que voltam à receita.
 */
async function linhasDe(casaIds, de, ate) {
  const [movs, aj, centros] = await Promise.all([
    linhasDosMovimentos(casaIds, de, ate),
    ajustesDoPeriodo(casaIds, de, ate),
    consulta(`SELECT casa_id, centro_id FROM centro_custo_categoria WHERE casa_id = ANY($1) AND categoria = 'mercadoria'`, [casaIds]).then((r) => r.rows),
  ]);
  const centroMerc = Object.fromEntries(centros.map((c) => [c.casa_id, c.centro_id]));
  const extra = [];
  for (const [casa, a] of Object.entries(aj.porCasa)) {
    const l = (grupo, categoria, rotulo, tipo, total, centro = null) => { if (total) extra.push({ casa_id: casa, centro_id: centro, grupo, categoria, rotulo, tipo, total }); };
    if (a.controlaEstoque) l('custo_variavel', 'cmv', ROTULO_CMV, 'saida', a.cmv, centroMerc[casa] ?? null);
    l('deducao', 'devolucao_venda', ROTULO_DEVOLUCOES, 'saida', a.devolucoes);
    l('receita', 'venda_vale', ROTULO_VALE, 'entrada', a.valeTroca);
    l('receita', 'venda', 'Venda', 'entrada', a.abatimentos);
  }
  const controla = new Set(Object.entries(aj.porCasa).filter(([, a]) => a.controlaEstoque).map(([k]) => k));
  return [...movs.filter((m) => !(m.categoria === 'mercadoria' && controla.has(m.casa_id))), ...extra];
}

async function linhasDosMovimentos(casaIds, de, ate) {
  return (await consulta(
    `SELECT m.casa_id, COALESCE(m.centro_custo_id, cc.centro_id) AS centro_id, c.grupo_gerencial AS grupo, c.id AS categoria, c.rotulo, m.tipo,
            SUM(m.valor)::float AS total
       FROM movimento m
       JOIN categoria c ON c.id = m.categoria
       LEFT JOIN centro_custo_categoria cc ON cc.casa_id = m.casa_id AND cc.categoria = m.categoria
      WHERE m.casa_id = ANY($1) AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo IN ('entrada', 'saida')
        AND c.grupo_gerencial IS NOT NULL AND c.grupo_gerencial <> 'fora'
        AND ${competencia()} BETWEEN $2 AND $3
      GROUP BY 1, 2, 3, 4, 5, 6`, [casaIds, de, ate])).rows;
}

/** As empresas do grupo desta (a matriz e as filiais), com o nome. */
export async function unidadesDe(casaId) {
  return (await consulta(
    `WITH r AS (SELECT COALESCE(matriz_id, id) AS raiz FROM casa WHERE id = $1)
     SELECT c.id, c.negocio_nome AS nome, c.matriz_id IS NULL AS principal
       FROM casa c, r WHERE c.id = r.raiz OR c.matriz_id = r.raiz
      ORDER BY (c.matriz_id IS NULL) DESC, c.criada_em`, [casaId])).rows;
}

/**
 * A DRE gerencial do período: consolidada (as empresas pedidas), por
 * unidade, por centro de custo, e a do período anterior para comparar.
 */
export async function dreGerencial(casaId, hoje, { codigo = 'mes', consolidar = false } = {}) {
  const p = periodoDe(codigo, hoje);
  const unidades = consolidar ? await unidadesDe(casaId) : [{ id: casaId }];
  const ids = unidades.map((u) => u.id);
  const [linhas, anteriores, centros] = await Promise.all([
    linhasDe(ids, p.de, p.ate),
    linhasDe(ids, p.anterior.de, p.anterior.ate),
    consulta('SELECT id, nome, casa_id FROM centro_custo WHERE casa_id = ANY($1) ORDER BY nome', [ids]).then((r) => r.rows),
  ]);
  const porUnidade = unidades.map((u) => ({ ...u, dre: montaDre(linhas.filter((l) => l.casa_id === u.id)) }));
  const nomeCentro = Object.fromEntries(centros.map((c) => [c.id, c.nome]));
  const chavesCentro = [...new Set(linhas.map((l) => l.centro_id ?? null))];
  const porCentro = chavesCentro.map((k) => ({ id: k, nome: k ? nomeCentro[k] ?? 'Centro' : 'Sem centro de custo', dre: montaDre(linhas.filter((l) => (l.centro_id ?? null) === k)) }))
    .sort((a, b) => (a.id === null) - (b.id === null) || a.nome.localeCompare(b.nome));
  const atual = montaDre(linhas);
  const anterior = montaDre(anteriores);
  return { periodo: p, consolidado: consolidar && unidades.length > 1, unidades: porUnidade, centros: porCentro, atual, anterior,
    semCentro: porCentro.find((c) => c.id === null)?.dre.despesasFixas ?? 0 };
}

/**
 * Rentabilidade por dimensão (cliente, vendedor ou unidade): faturamento,
 * custo da mercadoria vendida e margem bruta das vendas do período. A
 * pergunta de ouro: quem dá lucro, e quem só dá trabalho.
 */
export async function rentabilidade(casaId, hoje, { codigo = 'mes', dimensao = 'cliente', consolidar = false, limite = 50 } = {}) {
  const p = periodoDe(codigo, hoje);
  const ids = consolidar ? (await unidadesDe(casaId)).map((u) => u.id) : [casaId];
  const chave = {
    cliente: `COALESCE(cl.nome, 'Balcão (sem cliente)')`,
    vendedor: `COALESCE(f.nome, 'Sem vendedor')`,
    unidade: 'ca.negocio_nome',
  }[dimensao];
  if (!chave) throw new Error('dimensão desconhecida');
  const r = (await consulta(
    `SELECT ${chave} AS nome, COUNT(*)::int AS vendas, SUM(v.total)::float AS faturamento, SUM(COALESCE(v.custo_total, 0))::float AS custo,
            BOOL_OR(COALESCE(v.custo_total, 0) = 0 AND v.total > 0) AS sem_custo
       FROM venda v
       JOIN casa ca ON ca.id = v.casa_id
       LEFT JOIN cliente cl ON cl.id = v.cliente_id
       LEFT JOIN funcionario f ON f.id = v.vendedor_id
      WHERE v.casa_id = ANY($1) AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3
      GROUP BY 1 ORDER BY (SUM(v.total) - SUM(COALESCE(v.custo_total, 0))) DESC LIMIT $4`, [ids, p.de, p.ate, limite])).rows;
  const linhas = r.map((x) => {
    const margem = cent(x.faturamento - x.custo);
    return { nome: x.nome, vendas: x.vendas, faturamento: cent(x.faturamento), custo: cent(x.custo), margem, margemPct: pct(margem, x.faturamento), semCusto: x.sem_custo };
  });
  const total = linhas.reduce((s, l) => s + l.margem, 0);
  let acumulado = 0;
  // curva: quem faz os primeiros 80% da margem
  for (const l of linhas) { acumulado += l.margem; l.curva = total > 0 ? (acumulado - l.margem < total * 0.8 ? 'A' : acumulado - l.margem < total * 0.95 ? 'B' : 'C') : 'C'; }
  return { periodo: p, dimensao, linhas, margemTotal: cent(total), negativos: linhas.filter((l) => l.margem < 0).length };
}

// ------------------------------------------------------------ centros de custo

export const CENTROS_SUGERIDOS = [
  ['Comercial', ['marketing', 'comissoes', 'transporte_neg']],
  ['Administrativo', ['estrutura', 'prolabore', 'outros_neg', 'juros_tarifas']],
  ['Operação', ['mercadoria', 'servico_terceiro', 'pessoal_neg', 'taxas_cartao', 'quebra_caixa']],
];

export async function centrosDaCasa(casaId) {
  const [centros, mapa] = await Promise.all([
    consulta('SELECT id, nome, ativo FROM centro_custo WHERE casa_id = $1 ORDER BY nome', [casaId]).then((r) => r.rows),
    consulta('SELECT categoria, centro_id FROM centro_custo_categoria WHERE casa_id = $1', [casaId]).then((r) => r.rows),
  ]);
  return { centros, mapa: Object.fromEntries(mapa.map((m) => [m.categoria, m.centro_id])) };
}

/** Cria os três centros sugeridos e o padrão de cada categoria (se a empresa ainda não tem nenhum). */
export async function criaCentrosSugeridos(casaId) {
  const ja = (await consulta('SELECT count(*)::int n FROM centro_custo WHERE casa_id = $1', [casaId])).rows[0].n;
  if (ja) return { ja: true };
  for (const [nome, cats] of CENTROS_SUGERIDOS) {
    const id = (await consulta('INSERT INTO centro_custo (casa_id, nome) VALUES ($1, $2) RETURNING id', [casaId, nome])).rows[0].id;
    for (const c of cats) {
      await consulta('INSERT INTO centro_custo_categoria (casa_id, categoria, centro_id) VALUES ($1, $2, $3) ON CONFLICT (casa_id, categoria) DO NOTHING', [casaId, c, id]);
    }
  }
  return { ok: true };
}

export async function criaCentro(casaId, nome) {
  const n = String(nome ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!n) return { erro: 'Escreva o nome do centro de custo.' };
  const r = await consulta('INSERT INTO centro_custo (casa_id, nome) VALUES ($1, $2) ON CONFLICT (casa_id, nome) DO NOTHING RETURNING id', [casaId, n]);
  return r.rowCount ? { ok: true, id: r.rows[0].id } : { erro: 'Já existe um centro com esse nome.' };
}

/** O centro padrão de uma categoria (null tira). Só centros desta empresa. */
export async function mapeiaCategoria(casaId, categoria, centroId) {
  if (!centroId) {
    await consulta('DELETE FROM centro_custo_categoria WHERE casa_id = $1 AND categoria = $2', [casaId, categoria]);
    return { ok: true };
  }
  const ok = (await consulta('SELECT 1 FROM centro_custo WHERE id = $1 AND casa_id = $2', [centroId, casaId])).rowCount;
  if (!ok) return { erro: 'Centro de custo não encontrado.' };
  await consulta(`INSERT INTO centro_custo_categoria (casa_id, categoria, centro_id) VALUES ($1, $2, $3)
    ON CONFLICT (casa_id, categoria) DO UPDATE SET centro_id = EXCLUDED.centro_id`, [casaId, categoria, centroId]);
  return { ok: true };
}

/** As categorias de despesa/custo do negócio (para a tela de centros). */
export async function categoriasDeGasto() {
  return (await consulta(
    `SELECT id, rotulo, grupo_gerencial AS grupo FROM categoria
      WHERE escopo = 'negocio' AND grupo_gerencial IN ('custo_variavel', 'despesa_fixa', 'financeiro', 'deducao') ORDER BY grupo_gerencial, rotulo`)).rows;
}
