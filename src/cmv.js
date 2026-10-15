/**
 * CMV e devolução no resultado (auditoria 07/10/2026, itens 4 e 5).
 *
 * O resultado do mês sai dos movimentos do negócio (consultas.js). Três
 * coisas não estão nos movimentos do jeito que o resultado precisa:
 *
 *   · O CUSTO DA MERCADORIA VENDIDA. A compra de mercadoria vira estoque, não
 *     despesa: uma compra de R$ 5.000 com uma venda de R$ 200 não pode dar
 *     margem de −R$ 4.800. Quem controla estoque passa a ter como custo o CMV
 *     (o custo médio gravado em cada item vendido, menos o dos devolvidos), e
 *     a compra de mercadoria sai do resultado. Quem não controla estoque
 *     (nenhum movimento de estoque, ex.: um serviço que compra insumo) segue
 *     com a compra como custo — sem estoque não há CMV para pôr no lugar.
 *   · A DEVOLUÇÃO, que é dedução da receita bruta no mês em que acontece, em
 *     qualquer forma de reembolso. O dinheiro devolvido não é despesa (é a
 *     categoria 'reembolso', fora do resultado). A parte que volta como
 *     cashback não deduz: cashback usado já era desconto, nunca foi receita.
 *   · A receita que não passou pelo caixa: a venda paga com VALE-TROCA (o
 *     vale nasce de uma devolução, que agora deduz; a venda que o usa é
 *     receita de novo) e o ABATIMENTO de uma conta a receber pela devolução
 *     (caderneta ou parcela da maquininha): diminuir a conta diminuiu a
 *     receita do mês da VENDA; o abatimento a devolve àquele mês, e a dedução
 *     fica no mês da devolução.
 *
 * Este módulo dá esses números por empresa e por mês. O resultado do mês
 * (resultado.js, a regra única do painel, das DREs e do contador) pega o CMV
 * pelo gancho cmvDoPeriodo → cmvParaResultado e soma as linhas de
 * linhasDeAjuste; nenhuma tela calcula isso por conta própria.
 */
import { consulta } from './banco.js';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
const mesSql = (col) => `to_char(${col}, 'YYYY-MM')`;
// o mesmo critério do resultado (consultas.js → competencia): gasto parcelado conta no mês de cada parcela
const competencia = `(CASE WHEN m.tipo = 'saida' AND m.parcela_total IS NOT NULL THEN m.data_caixa ELSE m.data_fato END)`;

export const ROTULO_CMV = 'Custo da mercadoria vendida (CMV)';
export const ROTULO_DEVOLUCOES = 'Devoluções de venda';
export const ROTULO_VALE = 'Vendas pagas com vale-troca';

/** O CMV do período: o custo dos itens vendidos (venda confirmada, pela data) menos o dos devolvidos (pela data da devolução). */
export async function cmvDoPeriodo(casaId, de, ate) {
  const a = await ajustesDoPeriodo([casaId], de, ate);
  return a.porCasa[casaId]?.cmv ?? 0;
}

/** As devoluções do período que deduzem a receita (todas as formas, menos a que voltou como cashback). */
export async function devolucoesDoPeriodo(casaId, de, ate) {
  const a = await ajustesDoPeriodo([casaId], de, ate);
  return a.porCasa[casaId]?.devolucoes ?? 0;
}

/**
 * Os ajustes do resultado, por empresa e por mês ('AAAA-MM'):
 * { cmv, cmvVendido, cmvDevolvido, compraMercadoria, devolucoes, valeTroca,
 *   abatimentos, controlaEstoque }. `porCasa` soma os meses.
 */
export async function ajustesDoPeriodo(casaIds, de, ate) {
  const [vendido, devolvido, devolucoes, abat, vale, compra, estoque] = await Promise.all([
    consulta(
      `SELECT v.casa_id, ${mesSql('v.data')} AS mes, sum(vi.quantidade * vi.custo_unitario)::float AS v
         FROM venda v JOIN venda_item vi ON vi.venda_id = v.id
        WHERE v.casa_id = ANY($1) AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3 GROUP BY 1, 2`, [casaIds, de, ate]),
    consulta(
      `SELECT d.casa_id, ${mesSql('d.data')} AS mes, sum(di.quantidade * di.custo_unitario)::float AS v
         FROM devolucao d JOIN devolucao_item di ON di.devolucao_id = d.id
        WHERE d.casa_id = ANY($1) AND d.data BETWEEN $2 AND $3 GROUP BY 1, 2`, [casaIds, de, ate]),
    consulta(
      `SELECT d.casa_id, ${mesSql('d.data')} AS mes, sum(f.valor)::float AS v
         FROM devolucao d JOIN devolucao_forma f ON f.devolucao_id = d.id
        WHERE d.casa_id = ANY($1) AND d.data BETWEEN $2 AND $3 AND f.forma <> 'cashback' GROUP BY 1, 2`, [casaIds, de, ate]),
    consulta(
      `SELECT casa_id, ${mesSql('competencia')} AS mes, sum(valor)::float AS v
         FROM devolucao_abatimento WHERE casa_id = ANY($1) AND competencia BETWEEN $2 AND $3 GROUP BY 1, 2`, [casaIds, de, ate]),
    consulta(
      `SELECT v.casa_id, ${mesSql('v.data')} AS mes, sum(p.valor)::float AS v
         FROM venda_pagamento p JOIN venda v ON v.id = p.venda_id JOIN vale vl ON vl.id = p.vale_id
        WHERE v.casa_id = ANY($1) AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3
          AND p.forma = 'vale' AND vl.origem = 'troca' GROUP BY 1, 2`, [casaIds, de, ate]),
    consulta(
      `SELECT m.casa_id, ${mesSql(competencia)} AS mes, sum(m.valor)::float AS v
         FROM movimento m
        WHERE m.casa_id = ANY($1) AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo = 'saida'
          AND m.categoria = 'mercadoria' AND ${competencia} BETWEEN $2 AND $3 GROUP BY 1, 2`, [casaIds, de, ate]),
    consulta(
      `SELECT c AS casa_id FROM unnest($1::uuid[]) c WHERE EXISTS (SELECT 1 FROM estoque_movimento e WHERE e.casa_id = c)`, [casaIds]),
  ]);
  const controla = new Set(estoque.rows.map((r) => r.casa_id));
  const porMes = {};
  const vazio = (casa) => ({ cmvVendido: 0, cmvDevolvido: 0, compraMercadoria: 0, devolucoes: 0, valeTroca: 0, abatimentos: 0, controlaEstoque: controla.has(casa) });
  const soma = (rows, campo) => {
    for (const r of rows) {
      const k = `${r.casa_id}|${r.mes}`;
      porMes[k] ??= { casa: r.casa_id, mes: r.mes, ...vazio(r.casa_id) };
      porMes[k][campo] = cent(porMes[k][campo] + r.v);
    }
  };
  soma(vendido.rows, 'cmvVendido');
  soma(devolvido.rows, 'cmvDevolvido');
  soma(devolucoes.rows, 'devolucoes');
  soma(abat.rows, 'abatimentos');
  soma(vale.rows, 'valeTroca');
  soma(compra.rows, 'compraMercadoria');
  const porCasa = Object.fromEntries(casaIds.map((id) => [id, { ...vazio(id), meses: {} }]));
  for (const x of Object.values(porMes)) {
    x.cmv = cent(x.cmvVendido - x.cmvDevolvido);
    const c = porCasa[x.casa];
    if (!c) continue;
    c.meses[x.mes] = x;
    for (const k of ['cmvVendido', 'cmvDevolvido', 'compraMercadoria', 'devolucoes', 'valeTroca', 'abatimentos']) c[k] = cent(c[k] + x[k]);
  }
  for (const c of Object.values(porCasa)) c.cmv = cent(c.cmvVendido - c.cmvDevolvido);
  return { porCasa };
}

/**
 * O CMV para o resultado do mês (o gancho de resultado.js → cmvDoPeriodo):
 * o número quando a empresa controla estoque, null quando não controla (aí a
 * compra de mercadoria continua sendo o custo).
 */
export async function cmvParaResultado(casaId, de, ate) {
  const a = (await ajustesDoPeriodo([casaId], de, ate)).porCasa[casaId];
  return a?.controlaEstoque ? a.cmv : null;
}

/**
 * As linhas do resultado que não estão nos movimentos, no formato de
 * resultado.js (linhasDoResultado): a devolução (dedução: tipo_dre receita,
 * grupo dedução — o DRE simples tira do faturamento, o gerencial mostra entre
 * a receita bruta e a líquida), a venda paga com vale-troca e o abatimento da
 * conta a receber (de volta à receita do mês da venda). Com `porMes`, uma
 * linha por mês.
 */
export async function linhasDeAjuste(casaIds, de, ate, { porMes = false } = {}) {
  const a = await ajustesDoPeriodo(casaIds, de, ate);
  const out = [];
  for (const [casa, x] of Object.entries(a.porCasa)) {
    const fontes = porMes ? Object.values(x.meses) : [{ ...x, mes: null }];
    for (const m of fontes) {
      const l = (categoria, rotulo, tipoDre, grupo, tipo, total) => {
        if (total) out.push({ casa_id: casa, centro_id: null, categoria, rotulo, tipo_dre: tipoDre, grupo, tipo, mes: m.mes, total: cent(total) });
      };
      l('devolucao_venda', ROTULO_DEVOLUCOES, 'receita', 'deducao', 'saida', m.devolucoes);
      l('venda_vale', ROTULO_VALE, 'receita', 'receita', 'entrada', m.valeTroca);
      l('venda', 'Venda', 'receita', 'receita', 'entrada', m.abatimentos);
    }
  }
  return out;
}

/**
 * Valoração do estoque: saldo × custo médio de cada produto (o que está
 * parado na prateleira, pelo que custou). Saldo negativo não vale nada.
 */
export async function valoracaoDoEstoque(casaId) {
  const r = (await consulta(
    `SELECT id, nome, estoque::float AS saldo, custo::float AS custo FROM produto
      WHERE casa_id = $1 AND ativo AND tipo = 'produto' ORDER BY nome`, [casaId])).rows
    .map((p) => ({ ...p, valor: cent(Math.max(0, p.saldo) * p.custo) }));
  return { linhas: r, total: cent(r.reduce((s, p) => s + p.valor, 0)), semCusto: r.filter((p) => p.saldo > 0 && !(p.custo > 0)).length };
}
