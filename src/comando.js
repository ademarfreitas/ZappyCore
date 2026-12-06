/**
 * Command Center (PROPOSTA-ESTRATEGICA-2026-10.md, aposta 2): a visão do dono
 * numa tela só — receita, margem de contribuição, EBITDA, caixa hoje e nas
 * próximas 12 semanas, inadimplência, as unidades do grupo, quem dá lucro e
 * o que fazer agora. Todo número leva ao detalhe (drill-down).
 *
 * Junta o que já existe (painel/análise, consultas.js) com a controladoria
 * (gerencial.js). Nada é calculado duas vezes de jeitos diferentes.
 */
import { painel } from './consultas.js';
import { dreGerencial, rentabilidade, unidadesDe } from './gerencial.js';
import { consulta } from './banco.js';

/** O que precisa para a tela. `estrategico`: o plano tem a controladoria (Empresa+). */
export async function dadosDoComando(casaId, hoje, { codigo = 'mes', consolidar = false, estrategico = true, teto = 81000 } = {}) {
  const unidades = await unidadesDe(casaId);
  const grupo = unidades.length > 1;
  const [pan, dre, clientes, vendedores, porUnidade, estoqueParado] = await Promise.all([
    painel(casaId, hoje, teto, codigo),
    dreGerencial(casaId, hoje, { codigo, consolidar: consolidar && grupo }),
    estrategico ? rentabilidade(casaId, hoje, { codigo, dimensao: 'cliente', consolidar: consolidar && grupo, limite: 200 }) : null,
    estrategico ? rentabilidade(casaId, hoje, { codigo, dimensao: 'vendedor', consolidar: consolidar && grupo, limite: 20 }) : null,
    estrategico && grupo ? rentabilidade(casaId, hoje, { codigo, dimensao: 'unidade', consolidar: true, limite: 20 }) : null,
    valorEmEstoqueParado(casaId, hoje),
  ]);
  const a = pan.analise ?? {};
  return {
    hoje, periodo: dre.periodo, grupo, consolidado: dre.consolidado, unidades,
    dre, estrategico,
    caixa: {
      menorSaldo: a.fluxo?.menorSaldo ?? null,
      primeiroAperto: a.fluxo?.primeiroAperto ?? null,
      diasDeCaixa: a.diasDeCaixa ?? null,
      semSaldo: !!a.semSaldo,
    },
    emAberto: pan.emAberto,
    quemDeve: pan.quemDeve ?? [],
    acoes: (a.acoes ?? []).slice(0, 6),
    clientes: clientes && { top: clientes.linhas.slice(0, 5), negativos: clientes.linhas.filter((l) => l.margem < 0).slice(0, 5), curvaA: clientes.linhas.filter((l) => l.curva === 'A').length, total: clientes.linhas.length },
    vendedores: vendedores?.linhas ?? null,
    porUnidade: porUnidade?.linhas ?? null,
    estoqueParado,
  };
}

/** Dinheiro parado: produtos com estoque e sem venda nos últimos 60 dias, a custo. */
async function valorEmEstoqueParado(casaId, hoje) {
  const r = (await consulta(
    `SELECT COALESCE(SUM(p.estoque * COALESCE(p.custo, 0)), 0)::float AS valor, COUNT(*)::int AS produtos
       FROM produto p
      WHERE p.casa_id = $1 AND p.tipo = 'produto' AND p.estoque > 0
        AND NOT EXISTS (SELECT 1 FROM venda_item vi JOIN venda v ON v.id = vi.venda_id
                         WHERE vi.produto_id = p.id AND v.status = 'confirmada' AND v.data >= $2::date - 60)`, [casaId, hoje])).rows[0];
  return { valor: Math.round(r.valor * 100) / 100, produtos: r.produtos };
}

/** Drill-down: os lançamentos por trás de uma linha da DRE. */
export async function lancamentosDaLinha(casaIds, { categoria = null, grupo = null, centro = null, de, ate, limite = 300 }) {
  const params = [casaIds, de, ate];
  const filtros = [];
  if (categoria) { params.push(categoria); filtros.push(`m.categoria = $${params.length}`); }
  if (grupo) { params.push(grupo); filtros.push(`c.grupo_gerencial = $${params.length}`); }
  if (centro === 'nenhum') filtros.push('COALESCE(m.centro_custo_id, cc.centro_id) IS NULL');
  else if (centro) { params.push(centro); filtros.push(`COALESCE(m.centro_custo_id, cc.centro_id) = $${params.length}`); }
  params.push(limite);
  return (await consulta(
    `SELECT m.id, m.tipo, m.valor::float AS valor, m.data_fato::text AS data, m.data_caixa::text AS vencimento, m.situacao, c.rotulo AS categoria,
            ca.negocio_nome AS unidade, cl.nome AS cliente, fo.nome AS fornecedor, v.numero AS venda
       FROM movimento m
       JOIN categoria c ON c.id = m.categoria
       JOIN casa ca ON ca.id = m.casa_id
       LEFT JOIN centro_custo_categoria cc ON cc.casa_id = m.casa_id AND cc.categoria = m.categoria
       LEFT JOIN cliente cl ON cl.id = m.cliente_id
       LEFT JOIN fornecedor fo ON fo.id = m.fornecedor_id
       LEFT JOIN venda v ON v.id = m.venda_id
      WHERE m.casa_id = ANY($1) AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo IN ('entrada', 'saida')
        AND (CASE WHEN m.tipo = 'saida' AND m.parcela_total IS NOT NULL THEN m.data_caixa ELSE m.data_fato END) BETWEEN $2 AND $3
        ${filtros.length ? `AND ${filtros.join(' AND ')}` : ''}
      ORDER BY m.valor DESC LIMIT $${params.length}`, params)).rows;
}
