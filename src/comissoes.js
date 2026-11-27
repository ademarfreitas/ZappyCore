/**
 * Comissões e metas por vendedor (PROPOSTA-ESTRATEGICA, complementos).
 *
 * Regra por pessoa (funcionario.comissao_pct + comissao_base): % sobre a
 * VENDA ou sobre a MARGEM (venda − custo), paga sobre o que foi RECEBIDO no mês
 * (não sobre o que foi vendido e ainda não entrou). Meta mensal por vendedor,
 * com o quanto falta e o ranking. "Lançar comissões" vira conta a pagar na
 * categoria Comissões (custo variável da DRE), uma vez por pessoa e mês.
 */
import { consulta, transacao } from './banco.js';
import { audita } from './auditoria.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

/** A comissão de uma pessoa (pura). */
export function calcula({ pct, base = 'venda', recebido = 0, margemRecebida = 0 }) {
  if (!pct) return 0;
  return cent((base === 'margem' ? Math.max(0, margemRecebida) : recebido) * pct / 100);
}

/**
 * O mês de cada vendedor: vendido, recebido (das vendas dele, pela data de
 * CADA pagamento, no livro movimento_baixa — 400 em setembro e 600 em outubro
 * pagam comissão em setembro sobre 400 e em outubro sobre 600, não sobre 1000
 * em outubro), margem proporcional ao recebido, comissão, meta e ranking.
 */
export async function comissoesDoMes(casaId, mes) {
  const de = `${mes}-01`;
  const ate = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const r = (await consulta(
    `SELECT f.id, f.nome, f.comissao_pct::float AS pct, f.comissao_base AS base, mv.valor::float AS meta, cl.valor::float AS lancada,
            COALESCE((SELECT SUM(v.total) FROM venda v WHERE v.vendedor_id = f.id AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3), 0)::float AS vendido,
            COALESCE((SELECT COUNT(*) FROM venda v WHERE v.vendedor_id = f.id AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3), 0)::int AS vendas,
            COALESCE((SELECT SUM(b.valor) FROM movimento_baixa b JOIN movimento m ON m.id = b.movimento_id JOIN venda v ON v.id = m.venda_id
                       WHERE v.vendedor_id = f.id AND m.tipo = 'entrada' AND m.cancelado_em IS NULL AND b.data BETWEEN $2 AND $3), 0)::float AS recebido,
            COALESCE((SELECT SUM(b.valor * CASE WHEN v.total > 0 THEN (v.total - v.custo_total) / v.total ELSE 0 END)
                        FROM movimento_baixa b JOIN movimento m ON m.id = b.movimento_id JOIN venda v ON v.id = m.venda_id
                       WHERE v.vendedor_id = f.id AND m.tipo = 'entrada' AND m.cancelado_em IS NULL AND b.data BETWEEN $2 AND $3), 0)::float AS margem_recebida
       FROM funcionario f
       LEFT JOIN meta_vendedor mv ON mv.funcionario_id = f.id AND mv.mes = $4
       LEFT JOIN comissao_lancada cl ON cl.funcionario_id = f.id AND cl.mes = $4
      WHERE f.casa_id = $1 AND f.ativo AND (f.cargo = 'vendedor' OR f.comissao_pct IS NOT NULL OR EXISTS (SELECT 1 FROM venda v WHERE v.vendedor_id = f.id AND v.data BETWEEN $2 AND $3))
      ORDER BY 7 DESC`, [casaId, de, ate, mes])).rows;
  const linhas = r.map((x, i) => ({
    ...x, posicao: i + 1,
    comissao: calcula({ pct: x.pct, base: x.base, recebido: x.recebido, margemRecebida: x.margem_recebida }),
    metaPct: x.meta ? Math.round((x.vendido / x.meta) * 1000) / 10 : null,
    faltaMeta: x.meta ? cent(Math.max(0, x.meta - x.vendido)) : null,
  }));
  return { mes, de, ate, linhas, total: cent(linhas.reduce((s, l) => s + l.comissao, 0)) };
}

export async function defineRegra(casaId, funcionarioId, { pct, base }, pessoaId = null) {
  const p = String(pct ?? '').trim() === '' ? null : Number(String(pct).replace(',', '.'));
  if (p !== null && !(p >= 0 && p <= 100)) return { erro: 'Percentual de 0 a 100.' };
  const antes = (await consulta('SELECT comissao_pct::float AS pct, comissao_base AS base FROM funcionario WHERE id = $1 AND casa_id = $2', [funcionarioId, casaId])).rows[0];
  if (!antes) return { erro: 'Pessoa não encontrada.' };
  const b = base === 'margem' ? 'margem' : 'venda';
  await consulta('UPDATE funcionario SET comissao_pct = $3, comissao_base = $4 WHERE id = $1 AND casa_id = $2', [funcionarioId, casaId, p, b]);
  await audita(casaId, { pessoaId, entidade: 'comissao', entidadeId: funcionarioId, acao: 'alterou', antes, depois: { pct: p, base: b } });
  return { ok: true };
}

export async function defineMeta(casaId, funcionarioId, mes, valor) {
  const v = String(valor ?? '').trim() === '' ? null : cent(String(valor).replace(/\./g, '').replace(',', '.'));
  if (v === null) { await consulta('DELETE FROM meta_vendedor WHERE casa_id = $1 AND funcionario_id = $2 AND mes = $3', [casaId, funcionarioId, mes]); return { ok: true }; }
  if (!(v >= 0)) return { erro: 'Meta inválida.' };
  await consulta(`INSERT INTO meta_vendedor (casa_id, funcionario_id, mes, valor) VALUES ($1,$2,$3,$4)
    ON CONFLICT (casa_id, funcionario_id, mes) DO UPDATE SET valor = EXCLUDED.valor`, [casaId, funcionarioId, mes, v]);
  return { ok: true };
}

/** Lança as comissões do mês como contas a pagar (uma vez por pessoa e mês). */
export async function lancaComissoes(casaId, mes, { vencimento, pessoaId = null } = {}) {
  const c = await comissoesDoMes(casaId, mes);
  let lancadas = 0;
  for (const l of c.linhas) {
    // lança o que falta: o recebido depois de um lançamento no meio do mês vira outra conta (só a diferença)
    if (!(l.comissao > 0) || cent(l.comissao - (l.lancada ?? 0)) <= 0) continue;
    const fez = await transacao(async (t) => {
      // trava a linha (ou a ausência dela) para dois cliques não lançarem a mesma diferença
      await t.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`comissao:${casaId}:${l.id}:${mes}`]);
      const ja = Number((await t.query('SELECT valor FROM comissao_lancada WHERE casa_id = $1 AND funcionario_id = $2 AND mes = $3', [casaId, l.id, mes])).rows[0]?.valor ?? 0);
      const falta = cent(l.comissao - ja);
      if (falta <= 0) return false;
      const m = (await t.query(
        `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria)
         VALUES ($1, 'saida', $2, $3, $4, 'pendente', 'negocio', 'comissoes') RETURNING id`, [casaId, falta, c.ate, vencimento ?? c.ate])).rows[0];
      await t.query(`INSERT INTO comissao_lancada (casa_id, funcionario_id, mes, valor, movimento_id) VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (casa_id, funcionario_id, mes) DO UPDATE SET valor = $4, movimento_id = $5, lancada_em = now()`, [casaId, l.id, mes, l.comissao, m.id]);
      return true;
    });
    if (fez) lancadas++;
  }
  if (lancadas) await audita(casaId, { pessoaId, entidade: 'comissao', acao: 'lancou', depois: { mes, pessoas: lancadas, total: c.total } });
  return { ok: true, lancadas };
}

/**
 * Estorna a comissão lançada quando uma venda é desfeita.
 * Chamado por `desfazOperacao` dentro da mesma transação (`c`).
 * Se a comissão do mês ainda não foi lançada como conta a pagar, nada a fazer.
 * Se já foi lançada, cancela o movimento de saída e ajusta o valor em `comissao_lancada`.
 */
export async function estornaComissaoDaVenda(c, casaId, vendaIds) {
  if (!vendaIds.length) return;
  // acha os vendedores e meses afetados pelas vendas canceladas
  const afetados = (await c.query(
    `SELECT DISTINCT v.vendedor_id, to_char(v.data, 'YYYY-MM') AS mes
       FROM venda v WHERE v.casa_id = $1 AND v.id = ANY($2::uuid[]) AND v.vendedor_id IS NOT NULL`, [casaId, vendaIds])).rows;
  for (const { vendedor_id, mes } of afetados) {
    const cl = (await c.query(
      'SELECT valor::float AS valor, movimento_id FROM comissao_lancada WHERE casa_id = $1 AND funcionario_id = $2 AND mes = $3', [casaId, vendedor_id, mes])).rows[0];
    if (!cl || !cl.movimento_id) continue;
    // recalcula a comissão sem as vendas canceladas
    const novoValor = Number((await c.query(
      `SELECT COALESCE(SUM(b.valor * CASE WHEN v.total > 0 THEN (v.total - v.custo_total) / v.total ELSE 0 END), 0)::float
         FROM movimento_baixa b JOIN movimento m ON m.id = b.movimento_id JOIN venda v ON v.id = m.venda_id
        WHERE v.casa_id = $1 AND v.vendedor_id = $2 AND m.tipo = 'entrada' AND m.cancelado_em IS NULL
          AND b.data BETWEEN $3 AND $4`,
      [casaId, vendedor_id, `${mes}-01`, new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).toISOString().slice(0, 10)]
    )).rows[0].sum ?? 0);
    const f = (await c.query('SELECT comissao_pct::float AS pct, comissao_base AS base FROM funcionario WHERE id = $1', [vendedor_id])).rows[0];
    const novaComissao = calcula({ pct: f?.pct, base: f?.base, recebido: novoValor, margemRecebida: novoValor });
    const diferenca = cent((cl.valor ?? 0) - novaComissao);
    if (diferenca <= 0) continue;
    // cancela o movimento original e cria um de entrada para estornar a diferença
    await c.query("UPDATE movimento SET cancelado_em = now() WHERE id = $1 AND casa_id = $2 AND tipo = 'saida' AND categoria = 'comissoes'", [cl.movimento_id, casaId]);
    await c.query(
      "INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria) VALUES ($1, 'entrada', $2, now(), now(), 'pendente', 'negocio', 'comissoes')",
      [casaId, diferenca]);
    await c.query('UPDATE comissao_lancada SET valor = $4, lancada_em = now() WHERE casa_id = $1 AND funcionario_id = $2 AND mes = $3', [casaId, vendedor_id, mes, novaComissao]);
  }
}
