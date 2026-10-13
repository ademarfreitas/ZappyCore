/**
 * O caixa do PDV: o turno de quem está na frente da loja.
 *
 *   abre (com o fundo de troco) → vende → sangria / suprimento → fecha
 *
 * O FECHAMENTO É CEGO, como nos PDVs de varejo sérios: o operador conta a
 * gaveta e digita o que contou ANTES de ver o esperado. Mostrar o esperado
 * primeiro convida a "acertar" a contagem — e a diferença some do relatório.
 *
 * Só o DINHEIRO precisa bater na gaveta. Pix, débito e crédito aparecem para
 * conferir com o extrato do banco e da maquininha; caderneta é conta a receber.
 */
import { consulta, transacao } from '../banco.js';
import { contasPdv, configPdv, recebiveisDoCartao } from './config.js';
import { marcaOperacao, gravaOperacao, novaOperacao } from '../operacoes.js';
import { normalizaDeposito } from '../deposito.js';
import { registraBaixa } from '../baixas.js';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
export const FORMAS = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Cartão de débito', credito: 'Cartão de crédito', caderneta: 'Caderneta (conta do cliente)', vale: 'Vale-troca' };

/** O caixa aberto desta pessoa (ou null). */
export async function caixaAberto(casaId, pessoaId) {
  const r = await consulta(
    `SELECT id, numero, operador, aberto_em, fundo_troco::float AS fundo FROM caixa_sessao
      WHERE casa_id = $1 AND fechado_em IS NULL AND pessoa_id IS NOT DISTINCT FROM $2 ORDER BY aberto_em DESC LIMIT 1`, [casaId, pessoaId ?? null]);
  return r.rows[0] ?? null;
}

export async function abreCaixa(casaId, { pessoaId = null, operador, fundo = 0, depositoId = null }) {
  const f = cent(fundo);
  if (!(f >= 0) || f > 100000) return { erro: 'Fundo de troco inválido.' };
  return transacao(async (c) => {
    // o depósito de onde o caixa vende (vazio = o principal)
    const dep = await normalizaDeposito(c, casaId, depositoId);
    if (dep.erro) return { erro: dep.erro };
    const ja = (await c.query('SELECT id FROM caixa_sessao WHERE casa_id = $1 AND fechado_em IS NULL AND pessoa_id IS NOT DISTINCT FROM $2', [casaId, pessoaId])).rows[0];
    if (ja) return { erro: 'Você já tem um caixa aberto.', id: ja.id };
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 7))', [casaId]);
    const numero = (await c.query('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM caixa_sessao WHERE casa_id = $1', [casaId])).rows[0].n;
    const id = (await c.query(
      'INSERT INTO caixa_sessao (casa_id, numero, pessoa_id, operador, fundo_troco, deposito_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
      [casaId, numero, pessoaId, String(operador || 'Caixa').slice(0, 80), f, dep.id])).rows[0].id;
    return { ok: true, id, numero };
  });
}

/**
 * Sangria (tira da gaveta e leva para o cofre ou o banco) ou suprimento (traz
 * troco do cofre ou do banco para a gaveta). Não é venda nem gasto: é
 * dinheiro mudando de conta — fica como transferência no financeiro.
 */
export async function movimentaCaixa(casaId, sessaoId, { tipo, valor, motivo = null, pessoaId = null, conta = 'cofre', hoje = null }) {
  if (!['sangria', 'suprimento'].includes(tipo)) return { erro: 'Operação desconhecida.' };
  const v = cent(valor);
  if (!(v > 0) || v > 1000000) return { erro: 'Valor inválido.' };
  const outra = conta === 'banco' ? 'banco' : 'cofre';
  const s = (await consulta('SELECT id FROM caixa_sessao WHERE id = $1 AND casa_id = $2 AND fechado_em IS NULL', [sessaoId, casaId])).rows[0];
  if (!s) return { erro: 'O caixa não está aberto.' };
  if (tipo === 'sangria') {
    const r = await resumoDoCaixa(casaId, sessaoId);
    if (v > r.esperado.dinheiro + 0.004) return { erro: `Não há tudo isso na gaveta: o esperado em dinheiro é R$ ${r.esperado.dinheiro.toFixed(2).replace('.', ',')}.` };
  }
  return transacao(async (c) => {
    if (!(await c.query('SELECT 1 FROM caixa_sessao WHERE id = $1 AND casa_id = $2 AND fechado_em IS NULL FOR SHARE', [sessaoId, casaId])).rowCount) return { erro: 'O caixa não está aberto.' };
    const contas = await contasPdv(c, casaId);
    const [de, para] = tipo === 'sangria' ? [contas.gaveta, contas[outra]] : [contas[outra], contas.gaveta];
    const dia = hoje ?? (await c.query("SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date::text AS d")).rows[0].d;
    const mov = (await c.query(
      `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, carteira_id, carteira_destino_id, valor_baixado, baixado_em)
       VALUES ($1, 'transferencia', $2, $3, $3, 'baixado', 'negocio', 'transferencia_neg', $4, $5, $2, $3) RETURNING id`, [casaId, v, dia, de, para])).rows[0];
    await c.query('INSERT INTO caixa_operacao (casa_id, sessao_id, tipo, valor, motivo, pessoa_id, referencia) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [casaId, sessaoId, tipo, v, motivo ? String(motivo).slice(0, 200) : (tipo === 'sangria' ? `Para o ${outra}` : `Do ${outra}`), pessoaId, mov.id]);
    return { ok: true };
  });
}

/**
 * O cliente vem ao balcão pagar a caderneta: baixa as contas dele, da mais
 * antiga para a mais nova (o mesmo "recebi" do WhatsApp). Em dinheiro, entra
 * no esperado da gaveta; em Pix ou cartão, vai para a conta certa. Fica no
 * Histórico (dá para desfazer).
 */
export async function recebeNoCaixa(casaId, sessaoId, { clienteId, valor, forma, parcelas = 1, pessoaId = null, hoje }) {
  if (!['dinheiro', 'pix', 'debito', 'credito'].includes(forma)) return { erro: 'Forma de pagamento inválida.' };
  const v = cent(valor);
  if (!(v > 0) || v > 1000000) return { erro: 'Valor inválido.' };
  if (!/^[0-9a-f-]{36}$/i.test(clienteId ?? '')) return { erro: 'Escolha o cliente.' };
  const cfg = await configPdv(casaId);
  const opId = novaOperacao();
  const r = await transacao(async (c) => {
    // FOR SHARE: o fechamento (FOR UPDATE) espera este recebimento terminar
    const s = (await c.query('SELECT id FROM caixa_sessao WHERE id = $1 AND casa_id = $2 AND fechado_em IS NULL FOR SHARE', [sessaoId, casaId])).rows[0];
    if (!s) return { erro: 'O caixa não está aberto.' };
    const cli = (await c.query('SELECT id, nome FROM cliente WHERE id = $1 AND casa_id = $2', [clienteId, casaId])).rows[0];
    if (!cli) return { erro: 'Cliente não encontrado.' };
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [cli.id]);
    const abertas = (await c.query(
      `SELECT id, valor::float AS valor, valor_baixado::float AS valor_baixado, situacao, baixado_em::text, carteira_id FROM movimento
        WHERE casa_id = $1 AND cliente_id = $2 AND tipo = 'entrada' AND situacao = 'pendente' AND cancelado_em IS NULL
        ORDER BY data_caixa, criado_em FOR UPDATE`, [casaId, cli.id])).rows;
    const deve = cent(abertas.reduce((t, m) => t + m.valor - m.valor_baixado, 0));
    if (!(deve > 0)) return { erro: `${cli.nome} não tem nada em aberto na caderneta.` };
    if (v > deve + 0.004) return { erro: `${cli.nome} deve R$ ${deve.toFixed(2).replace('.', ',')} — o valor passou disso.` };
    const contas = await contasPdv(c, casaId);
    const destino = { dinheiro: contas.gaveta, pix: contas.banco, debito: contas.maquininha, credito: contas.maquininha }[forma];
    let sobra = v, quitadas = 0;
    const antes = [];
    for (const m of abertas) {
      if (sobra <= 0) break;
      const paga = Math.min(cent(m.valor - m.valor_baixado), sobra);
      sobra = cent(sobra - paga);
      antes.push({ id: m.id, valor_baixado: m.valor_baixado, situacao: m.situacao, baixado_em: m.baixado_em });
      const total = cent(m.valor_baixado + paga);
      // uma linha no livro de pagamentos por conta paga (baixas.js), com a forma
      await registraBaixa(c, { casaId, movimentoId: m.id, valor: paga, data: hoje, operacaoId: opId, meio: forma });
      if (total >= m.valor) quitadas++;
      // o dinheiro entrou na conta do PDV, não na que a conta foi anotada
      if (m.carteira_id && m.carteira_id !== destino) {
        await c.query(
          `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, carteira_id, carteira_destino_id, valor_baixado, baixado_em)
           VALUES ($1, 'transferencia', $2, $3, $3, 'baixado', 'negocio', 'transferencia_neg', $4, $5, $2, $3)`, [casaId, paga, hoje, m.carteira_id, destino]);
      }
    }
    if (forma === 'debito' || forma === 'credito') {
      const rc = recebiveisDoCartao(cfg, { forma, valor: v, parcelas }, hoje);
      for (const p of rc.parcelas.filter((x) => x.taxa > 0)) {
        await c.query(
          `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, carteira_id, valor_baixado, auto_liquida)
           VALUES ($1, 'saida', $2, $3, $4, 'pendente', 'negocio', 'taxas_cartao', $5, 0, true)`, [casaId, p.taxa, hoje, p.dia, contas.maquininha]);
      }
    }
    const cxOp = (await c.query('INSERT INTO caixa_operacao (casa_id, sessao_id, tipo, valor, motivo, pessoa_id, forma, referencia) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id',
      [casaId, sessaoId, 'recebimento', v, `Caderneta de ${cli.nome}`, pessoaId, forma, cli.id])).rows[0].id;
    await marcaOperacao(c, casaId, opId);
    return { ok: true, cliente: cli.nome, recebido: v, quitadas, aindaDeve: cent(deve - v), antes, cxOp };
  });
  if (r.ok) {
    // caixaOperacao: o desfazer tira o recebimento do caixa também (operacoes.js)
    await gravaOperacao({ id: opId, casaId, pessoaId, origem: 'web', acao: 'recebimento',
      interpretacao: { valor: v, pdv: true, forma }, efeitos: { antes: r.antes, caixaOperacao: r.cxOp } });
  }
  return r;
}

/**
 * O resumo do turno (relatório X durante, Z no fechamento): vendas, o que
 * entrou em cada forma, sangrias, suprimentos, cancelamentos e o dinheiro que
 * deveria estar na gaveta.
 */
export async function resumoDoCaixa(casaId, sessaoId, c = null) {
  // dentro do fechamento, lê pela mesma transação (a que travou o caixa)
  const q = c ? (sql, p) => c.query(sql, p) : consulta;
  const s = (await q(
    `SELECT id, numero, operador, aberto_em, fechado_em, fundo_troco::float AS fundo, contado, esperado AS esperado_gravado, diferenca::float AS diferenca, observacao
       FROM caixa_sessao WHERE id = $1 AND casa_id = $2`, [sessaoId, casaId])).rows[0];
  if (!s) return null;
  const [vendas, formas, ops, porOp, extras] = await Promise.all([
    q(`SELECT count(*)::int AS n, COALESCE(sum(total), 0)::float AS total FROM venda WHERE casa_id = $1 AND caixa_sessao_id = $2 AND status = 'confirmada'`, [casaId, sessaoId]),
    q(`SELECT p.forma, sum(p.valor)::float AS valor, sum(p.troco)::float AS troco, count(*)::int AS n
                FROM venda_pagamento p JOIN venda v ON v.id = p.venda_id
               WHERE v.casa_id = $1 AND v.caixa_sessao_id = $2 AND v.status = 'confirmada' GROUP BY p.forma`, [casaId, sessaoId]),
    // a devolução em mais de uma forma grava uma linha por forma: conta uma vez só (pela referência)
    q(`SELECT tipo, COALESCE(sum(valor), 0)::float AS valor, count(DISTINCT COALESCE(referencia, id))::int AS n FROM caixa_operacao WHERE casa_id = $1 AND sessao_id = $2 GROUP BY tipo`, [casaId, sessaoId]),
    q(`SELECT tipo, forma, COALESCE(sum(valor), 0)::float AS valor FROM caixa_operacao
               WHERE casa_id = $1 AND sessao_id = $2 AND tipo IN ('recebimento', 'devolucao') GROUP BY tipo, forma`, [casaId, sessaoId]),
    q(`SELECT COALESCE(sum((SELECT sum(taxa) FROM venda_pagamento p WHERE p.venda_id = v.id)), 0)::float AS taxas,
                     COALESCE(sum(v.desconto), 0)::float AS descontos
                FROM venda v WHERE v.casa_id = $1 AND v.caixa_sessao_id = $2 AND v.status = 'confirmada'`, [casaId, sessaoId]),
  ]);
  const vales = await valesDoCaixa(casaId, sessaoId, s, c);
  const porForma = Object.fromEntries(Object.keys(FORMAS).map((k) => [k, 0]));
  for (const f of formas.rows) porForma[f.forma] = cent(f.valor);
  const op = (t) => ops.rows.find((x) => x.tipo === t) ?? { valor: 0, n: 0 };
  const naForma = (t, f) => cent(porOp.rows.filter((x) => x.tipo === t && x.forma === f).reduce((a, x) => a + x.valor, 0));
  const recebimentos = Object.fromEntries(['dinheiro', 'pix', 'debito', 'credito'].map((f) => [f, naForma('recebimento', f)]));
  const devolucoes = Object.fromEntries(['dinheiro', 'pix', 'debito', 'credito', 'vale', 'caderneta', 'cashback'].map((f) => [f, naForma('devolucao', f)]));
  const esperadoDinheiro = cent(s.fundo + porForma.dinheiro + recebimentos.dinheiro - devolucoes.dinheiro - op('sangria').valor + op('suprimento').valor);
  const liquido = (f) => cent(porForma[f] + (recebimentos[f] ?? 0) - (devolucoes[f] ?? 0));
  return {
    sessao: s,
    vendas: { quantas: vendas.rows[0].n, total: cent(vendas.rows[0].total), ticket: vendas.rows[0].n ? cent(vendas.rows[0].total / vendas.rows[0].n) : 0 },
    porForma,
    sangrias: { valor: cent(op('sangria').valor), quantas: op('sangria').n },
    suprimentos: { valor: cent(op('suprimento').valor), quantas: op('suprimento').n },
    cancelamentos: { valor: cent(op('cancelamento').valor), quantas: op('cancelamento').n },
    recebimentos: { ...recebimentos, valor: cent(op('recebimento').valor), quantas: op('recebimento').n },
    devolucoes: { ...devolucoes, valor: cent(op('devolucao').valor), quantas: op('devolucao').n },
    aprovacoes: op('aprovacao').n,
    taxas: cent(extras.rows[0].taxas), descontos: cent(extras.rows[0].descontos),
    vales,
    esperado: { dinheiro: esperadoDinheiro, pix: liquido('pix'), debito: liquido('debito'), credito: liquido('credito') },
  };
}

/**
 * Vale-troca e cashback no caixa: o que o turno emitiu e o que foi usado, e
 * o que a loja DEVE em vales (o saldo em aberto, dentro da validade): é
 * passivo — mercadoria que o cliente ainda vai levar sem pagar. No caixa
 * fechado, o em aberto é o do momento do fechamento (gravado no Z).
 */
export async function valesDoCaixa(casaId, sessaoId, sessao = null, c = null) {
  // no fechamento, pela mesma transação: pedir outra conexão ao pool com o caixa
  // travado podia esperar para sempre (as vendas na fila seguram as outras)
  const q = c ? (sql, p) => c.query(sql, p) : consulta;
  const [mov, aberto] = await Promise.all([
    q(
      `SELECT
         (SELECT COALESCE(sum(f.valor), 0) FROM devolucao_forma f JOIN devolucao d ON d.id = f.devolucao_id
           WHERE d.casa_id = $1 AND d.sessao_id = $2 AND f.forma = 'vale')::float AS troca_emitido,
         (SELECT COALESCE(sum(p.valor), 0) FROM venda_pagamento p JOIN venda v ON v.id = p.venda_id JOIN vale vl ON vl.id = p.vale_id
           WHERE v.casa_id = $1 AND v.caixa_sessao_id = $2 AND v.status = 'confirmada' AND p.forma = 'vale' AND vl.origem = 'troca')::float AS troca_usado,
         ((SELECT COALESCE(sum(m.valor), 0) FROM cashback_movimento m JOIN venda v ON v.id = m.venda_id
            WHERE m.casa_id = $1 AND v.caixa_sessao_id = $2 AND v.status = 'confirmada' AND m.tipo = 'credito')
          + (SELECT COALESCE(sum(f.valor), 0) FROM devolucao_forma f JOIN devolucao d ON d.id = f.devolucao_id
              WHERE d.casa_id = $1 AND d.sessao_id = $2 AND f.forma = 'cashback'))::float AS cashback_emitido,
         (SELECT COALESCE(sum(p.valor), 0) FROM venda_pagamento p JOIN venda v ON v.id = p.venda_id JOIN vale vl ON vl.id = p.vale_id
           WHERE v.casa_id = $1 AND v.caixa_sessao_id = $2 AND v.status = 'confirmada' AND p.forma = 'vale' AND vl.origem = 'cashback')::float AS cashback_usado`,
      [casaId, sessaoId]),
    valesEmAberto(casaId, c),
  ]);
  const m = mov.rows[0];
  const gravado = sessao?.fechado_em ? sessao.esperado_gravado?.vales?.emAberto : null;
  return {
    troca: { emitido: cent(m.troca_emitido), usado: cent(m.troca_usado) },
    cashback: { emitido: cent(m.cashback_emitido), usado: cent(m.cashback_usado) },
    emAberto: gravado ?? aberto,
  };
}

/** O saldo dos vales dentro da validade, hoje (no fuso da loja): o que a loja deve em vale-troca e em cashback. */
export async function valesEmAberto(casaId, c = null) {
  const q = c ? (sql, p) => c.query(sql, p) : consulta;
  const r = (await q(
    `SELECT COALESCE(sum(saldo) FILTER (WHERE origem = 'troca'), 0)::float AS troca, count(*) FILTER (WHERE origem = 'troca')::int AS n_troca,
            COALESCE(sum(saldo) FILTER (WHERE origem = 'cashback'), 0)::float AS cashback, count(*) FILTER (WHERE origem = 'cashback')::int AS n_cashback
       FROM vale WHERE casa_id = $1 AND saldo > 0 AND (validade IS NULL OR validade >= (now() AT TIME ZONE 'America/Sao_Paulo')::date)`, [casaId])).rows[0];
  return { troca: cent(r.troca), cashback: cent(r.cashback), total: cent(r.troca + r.cashback), vales: r.n_troca, clientesComCashback: r.n_cashback };
}

/**
 * Fecha com o que foi CONTADO. Grava o esperado junto (o relatório Z não muda
 * depois, mesmo que alguém desfaça uma venda amanhã).
 *
 * O caixa fica travado (FOR UPDATE) do cálculo do esperado até gravar o
 * fechamento. Vendas, recebimentos, sangrias e devoluções pegam a mesma linha
 * com FOR SHARE: as que já estavam no meio terminam antes do cálculo, e as que
 * chegam depois encontram o caixa fechado. Antes, com 12 vendas ao mesmo tempo
 * do fechamento, o relatório Z contava 8 e as outras 4 ficavam fora da conta.
 */
export async function fechaCaixa(casaId, sessaoId, { contado, observacao = null, hoje = null }) {
  const dinheiro = cent(contado?.dinheiro);
  if (!(dinheiro >= 0)) return { erro: 'Informe quanto dinheiro há na gaveta (pode ser zero).' };
  const contadoLimpo = Object.fromEntries(['dinheiro', 'pix', 'debito', 'credito'].map((k) => [k, contado?.[k] === '' || contado?.[k] === undefined || contado?.[k] === null ? null : cent(contado[k])]));
  contadoLimpo.dinheiro = dinheiro;
  return transacao(async (c) => {
    const trava = (await c.query('SELECT fechado_em FROM caixa_sessao WHERE id = $1 AND casa_id = $2 FOR UPDATE', [sessaoId, casaId])).rows[0];
    if (!trava) return { erro: 'Caixa não encontrado.' };
    if (trava.fechado_em) return { erro: 'Este caixa já foi fechado.' };
    const r = await resumoDoCaixa(casaId, sessaoId, c);
    const diferenca = cent(dinheiro - r.esperado.dinheiro);
    await c.query(
      `UPDATE caixa_sessao SET fechado_em = now(), contado = $3, esperado = $4, diferenca = $5, observacao = $6
        WHERE id = $1 AND casa_id = $2`,
      [sessaoId, casaId, JSON.stringify(contadoLimpo), JSON.stringify({ ...r.esperado, vendas: r.vendas, porForma: r.porForma, vales: r.vales }), diferenca, observacao ? String(observacao).slice(0, 300) : null]);
    // a diferença vira lançamento: falta é despesa (diferença de caixa); sobra é
    // "sobra de caixa" — dinheiro que entrou, mas não é faturamento (não conta
    // no teto do MEI nem na receita da DRE; fica no resultado financeiro)
    if (Math.abs(diferenca) >= 0.01) {
      const contas = await contasPdv(c, casaId);
      const dia = hoje ?? (await c.query("SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date::text AS d")).rows[0].d;
      await c.query(
        `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, carteira_id, valor_baixado, baixado_em)
         VALUES ($1, $2, $3, $4, $4, 'baixado', 'negocio', $5, $6, $3, $4)`,
        [casaId, diferenca < 0 ? 'saida' : 'entrada', Math.abs(diferenca), dia, diferenca < 0 ? 'quebra_caixa' : 'sobra_caixa', contas.gaveta]);
    }
    return { ok: true, diferenca, esperado: r.esperado, resumo: r };
  });
}

/** Os últimos caixas (para o dono conferir os turnos). */
export async function caixasRecentes(casaId, limite = 15) {
  return (await consulta(
    `SELECT s.id, s.numero, s.operador, s.aberto_em, s.fechado_em, s.fundo_troco::float AS fundo, s.diferenca::float AS diferenca,
            (SELECT count(*)::int FROM venda v WHERE v.caixa_sessao_id = s.id AND v.status = 'confirmada') AS vendas,
            (SELECT COALESCE(sum(total), 0)::float FROM venda v WHERE v.caixa_sessao_id = s.id AND v.status = 'confirmada') AS total
       FROM caixa_sessao s WHERE s.casa_id = $1 ORDER BY s.aberto_em DESC LIMIT $2`, [casaId, limite])).rows;
}

/** O resumo do fechamento no WhatsApp do dono. */
export function textoDoFechamento(r, diferenca) {
  const b = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const s = r.sessao;
  const linhas = [`*Caixa ${s.numero} fechado* — ${s.operador}`, '',
    `${r.vendas.quantas} ${r.vendas.quantas === 1 ? 'venda' : 'vendas'} · ${b(r.vendas.total)}`,
    ...Object.entries(r.porForma).filter(([, v]) => v > 0).map(([k, v]) => `• ${FORMAS[k]}: ${b(v)}`)];
  if (r.sangrias.valor) linhas.push(`Sangrias: ${b(r.sangrias.valor)}`);
  if (r.recebimentos?.quantas) linhas.push(`Caderneta recebida: ${b(r.recebimentos.valor)}`);
  if (r.devolucoes?.quantas) linhas.push(`Devoluções: ${r.devolucoes.quantas} (${b(r.devolucoes.valor)})`);
  if (r.taxas) linhas.push(`Taxas da maquininha (estimadas): ${b(r.taxas)}`);
  if (r.cancelamentos.quantas) linhas.push(`Vendas canceladas: ${r.cancelamentos.quantas} (${b(r.cancelamentos.valor)})`);
  if (r.vales && (r.vales.emAberto.total || r.vales.troca.emitido || r.vales.cashback.emitido)) {
    linhas.push(`Vales: a loja deve ${b(r.vales.emAberto.troca)} em vale-troca e ${b(r.vales.emAberto.cashback)} em cashback`);
  }
  linhas.push('', diferenca === 0 ? '✅ Dinheiro da gaveta bateu.' : diferenca > 0 ? `⚠️ Sobrou ${b(diferenca)} na gaveta.` : `⚠️ Faltou ${b(-diferenca)} na gaveta.`);
  return linhas.join('\n');
}
