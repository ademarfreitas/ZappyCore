/**
 * O relatório do PDV (para o dono): o que o balcão vendeu num período e o que
 * precisa de atenção — forma de pagamento, operador, hora do dia, os mais
 * vendidos, descontos, cancelamentos, devoluções, diferenças de caixa, taxas
 * da maquininha, o que a operadora ainda vai depositar e os vales em aberto.
 */
import { consulta } from '../banco.js';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;

export async function relatorioPdv(casaId, de, ate) {
  const p = [casaId, de, ate];
  const daVenda = `v.casa_id = $1 AND v.caixa_sessao_id IS NOT NULL AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3`;
  const [geral, formas, operadores, horas, top, cancel, devol, caixas, maquininha, vales, vendedores, promos] = await Promise.all([
    consulta(`SELECT count(*)::int AS n, COALESCE(sum(total), 0)::float AS total, COALESCE(sum(desconto), 0)::float AS descontos,
                     count(*) FILTER (WHERE desconto_aprovado_por IS NOT NULL)::int AS aprovados,
                     COALESCE(sum(total - custo_total), 0)::float AS margem
                FROM venda v WHERE ${daVenda}`, p),
    consulta(`SELECT pg.forma, count(*)::int AS n, sum(pg.valor)::float AS valor, sum(pg.taxa)::float AS taxa
                FROM venda_pagamento pg JOIN venda v ON v.id = pg.venda_id WHERE ${daVenda} GROUP BY pg.forma ORDER BY 3 DESC`, p),
    consulta(`SELECT s.operador, count(DISTINCT v.id)::int AS n, sum(v.total)::float AS total
                FROM venda v JOIN caixa_sessao s ON s.id = v.caixa_sessao_id WHERE ${daVenda} GROUP BY s.operador ORDER BY 3 DESC`, p),
    consulta(`SELECT extract(hour FROM v.criado_em AT TIME ZONE 'America/Sao_Paulo')::int AS h, count(*)::int AS n, sum(v.total)::float AS total
                FROM venda v WHERE ${daVenda} GROUP BY 1 ORDER BY 1`, p),
    consulta(`SELECT i.descricao, sum(i.quantidade)::float AS q, sum(i.total)::float AS total
                FROM venda_item i JOIN venda v ON v.id = i.venda_id WHERE ${daVenda} GROUP BY i.descricao ORDER BY 3 DESC LIMIT 10`, p),
    consulta(`SELECT count(*)::int AS n, COALESCE(sum(valor), 0)::float AS valor FROM caixa_operacao
               WHERE casa_id = $1 AND tipo = 'cancelamento' AND (criado_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $2 AND $3`, p),
    consulta(`SELECT reembolso, count(*)::int AS n, sum(valor)::float AS valor FROM devolucao
               WHERE casa_id = $1 AND data BETWEEN $2 AND $3 GROUP BY reembolso`, p),
    consulta(`SELECT id, numero, operador, fechado_em, diferenca::float AS diferenca FROM caixa_sessao
               WHERE casa_id = $1 AND fechado_em IS NOT NULL AND (fechado_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $2 AND $3
               ORDER BY fechado_em DESC`, p),
    consulta(`SELECT COALESCE(sum(valor) FILTER (WHERE tipo = 'entrada'), 0)::float AS bruto,
                     COALESCE(sum(valor) FILTER (WHERE tipo = 'saida'), 0)::float AS taxas,
                     min(data_caixa)::text AS proximo
                FROM movimento WHERE casa_id = $1 AND auto_liquida AND situacao = 'pendente' AND cancelado_em IS NULL`, [casaId]),
    // vales: o que a loja deve hoje (passivo), separado em vale-troca e cashback, e o emitido e usado no período
    consulta(`SELECT count(*)::int AS n, COALESCE(sum(saldo), 0)::float AS saldo,
                     COALESCE(sum(saldo) FILTER (WHERE origem = 'troca'), 0)::float AS troca,
                     COALESCE(sum(saldo) FILTER (WHERE origem = 'cashback'), 0)::float AS cashback,
                     (SELECT COALESCE(sum(f.valor), 0) FROM devolucao_forma f JOIN devolucao d ON d.id = f.devolucao_id
                       WHERE d.casa_id = $1 AND d.data BETWEEN $2 AND $3 AND f.forma = 'vale')::float AS troca_emitido,
                     (SELECT COALESCE(sum(p.valor), 0) FROM venda_pagamento p JOIN venda v ON v.id = p.venda_id JOIN vale vl ON vl.id = p.vale_id
                       WHERE ${daVenda} AND p.forma = 'vale' AND vl.origem = 'troca')::float AS troca_usado,
                     (SELECT COALESCE(sum(m.valor), 0) FROM cashback_movimento m
                       WHERE m.casa_id = $1 AND m.tipo IN ('credito', 'bonus', 'reembolso') AND (m.criado_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $2 AND $3)::float AS cashback_emitido,
                     (SELECT COALESCE(sum(p.valor), 0) FROM venda_pagamento p JOIN venda v ON v.id = p.venda_id JOIN vale vl ON vl.id = p.vale_id
                       WHERE ${daVenda} AND p.forma = 'vale' AND vl.origem = 'cashback')::float AS cashback_usado
                FROM vale WHERE casa_id = $1 AND saldo > 0 AND (validade IS NULL OR validade >= (now() AT TIME ZONE 'America/Sao_Paulo')::date)`, p),
    // quem VENDEU (≠ quem estava no caixa): comissão e ranking
    consulta(`SELECT COALESCE(f.nome, 'Sem vendedor') AS vendedor, count(*)::int AS n, sum(v.total)::float AS total
                FROM venda v LEFT JOIN funcionario f ON f.id = v.vendedor_id WHERE ${daVenda} AND v.caixa_sessao_id IS NOT NULL
               GROUP BY 1 ORDER BY 3 DESC`, p),
    consulta(`SELECT pr.nome, count(DISTINCT v.id)::int AS vendas, sum(i.desconto_promocao)::float AS desconto, sum(i.total)::float AS total
                FROM venda_item i JOIN venda v ON v.id = i.venda_id JOIN promocao pr ON pr.id = i.promocao_id
               WHERE ${daVenda} GROUP BY pr.nome ORDER BY 4 DESC`, p),
  ]);
  const g = geral.rows[0];
  const difs = caixas.rows.filter((x) => Math.abs(x.diferenca ?? 0) >= 0.01);
  return {
    de, ate,
    vendas: { quantas: g.n, total: cent(g.total), ticket: g.n ? cent(g.total / g.n) : 0, descontos: cent(g.descontos), aprovados: g.aprovados, margem: cent(g.margem) },
    formas: formas.rows.map((x) => ({ ...x, valor: cent(x.valor), taxa: cent(x.taxa) })),
    taxas: cent(formas.rows.reduce((s, x) => s + (x.taxa ?? 0), 0)),
    operadores: operadores.rows,
    vendedores: vendedores.rows,
    promocoes: promos.rows.map((x) => ({ ...x, desconto: cent(x.desconto), total: cent(x.total) })),
    horas: horas.rows,
    top: top.rows,
    cancelamentos: cancel.rows[0],
    devolucoes: devol.rows,
    caixas: { fechados: caixas.rows.length, comDiferenca: difs, saldoDiferencas: cent(difs.reduce((s, x) => s + x.diferenca, 0)) },
    maquininha: { aReceber: cent(maquininha.rows[0].bruto - maquininha.rows[0].taxas), bruto: cent(maquininha.rows[0].bruto), taxas: cent(maquininha.rows[0].taxas), proximo: maquininha.rows[0].proximo },
    vales: vales.rows[0],
  };
}

/** Os caixas abertos agora (o card do painel): quem, desde quando e quanto vendeu. */
export async function caixasAbertos(casaId) {
  return (await consulta(
    `SELECT s.id, s.numero, s.operador, s.aberto_em,
            (SELECT count(*)::int FROM venda v WHERE v.caixa_sessao_id = s.id AND v.status = 'confirmada') AS vendas,
            (SELECT COALESCE(sum(total), 0)::float FROM venda v WHERE v.caixa_sessao_id = s.id AND v.status = 'confirmada') AS total
       FROM caixa_sessao s WHERE s.casa_id = $1 AND s.fechado_em IS NULL ORDER BY s.aberto_em`, [casaId])).rows;
}
