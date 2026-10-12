/**
 * Devolução e troca no balcão.
 *
 * O cliente volta com a mercadoria: o operador acha a venda (número ou
 * recibo), marca o que voltou e escolhe como devolver o valor:
 *   · dinheiro (sai da gaveta e do esperado do caixa), Pix (sai do banco) ou
 *     estorno no cartão (sai da conta da maquininha);
 *   · VALE-TROCA: um código de 8 letras e números, com validade, que paga a
 *     próxima compra (é a troca do varejo: o dinheiro não sai da loja);
 *   · abatimento na caderneta, quando a venda foi fiado.
 * O estoque volta, pelo custo da venda. Precisa do gerente (PIN) quando a
 * empresa pede. O valor devolvido é o líquido do item (com o desconto que a
 * venda deu), nunca o preço de tabela.
 */
import { randomInt } from 'node:crypto';
import { consulta, transacao } from '../banco.js';
import { configPdv, contasPdv, aprovacao } from './config.js';
import { estornaDaVenda } from '../crm/cashback.js';
import { mexeNoDeposito } from '../deposito.js';
import { devolveAosLotes } from '../lote.js';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
const qtd = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
const somaDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
export const REEMBOLSOS = { vale: 'Vale-troca', dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Estorno no débito', credito: 'Estorno no crédito', caderneta: 'Abater da caderneta' };

// sem 0/O e 1/I: o cliente dita o código no balcão
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const novoCodigoDeVale = () => Array.from({ length: 8 }, () => LETRAS[randomInt(LETRAS.length)]).join('');

/** A venda para devolver: os itens, quanto de cada um já voltou e quanto ainda pode voltar. */
export async function vendaParaDevolver(casaId, numeroOuId) {
  const ehId = /^[0-9a-f-]{36}$/i.test(String(numeroOuId ?? ''));
  const n = ehId ? null : Number(String(numeroOuId ?? '').replace(/\D/g, ''));
  if (!ehId && !n) return { erro: 'Digite o número da venda.' };
  const v = (await consulta(
    `SELECT v.id, v.numero, v.data::text AS data, v.total::float AS total, v.cliente_id, c.nome AS cliente,
            EXISTS (SELECT 1 FROM nota_fiscal nf WHERE nf.venda_id = v.id AND nf.status = 'autorizada') AS com_nota
       FROM venda v LEFT JOIN cliente c ON c.id = v.cliente_id
      WHERE v.casa_id = $1 AND v.status = 'confirmada' AND ${ehId ? 'v.id = $2' : 'v.numero = $2'}`, [casaId, ehId ? numeroOuId : n])).rows[0];
  if (!v) return { erro: `Venda ${n ?? ''} não encontrada.`.replace('  ', ' ') };
  const itens = (await consulta(
    `SELECT i.id, i.produto_id, i.descricao, i.quantidade::float AS quantidade, i.total::float AS total,
            COALESCE((SELECT sum(d.quantidade) FROM devolucao_item d WHERE d.venda_item_id = i.id), 0)::float AS devolvido,
            COALESCE((SELECT sum(d.valor) FROM devolucao_item d WHERE d.venda_item_id = i.id), 0)::float AS devolvido_valor
       FROM venda_item i WHERE i.venda_id = $1 AND i.casa_id = $2 ORDER BY ctid`, [v.id, casaId])).rows
    .map((i) => ({ ...i, unitario: i.quantidade ? cent(i.total / i.quantidade) : 0, pode: qtd(i.quantidade - i.devolvido) }));
  const formas = (await consulta('SELECT forma, valor::float AS valor FROM venda_pagamento WHERE venda_id = $1', [v.id])).rows;
  const deve = v.cliente_id ? Number((await consulta(
    `SELECT COALESCE(sum(valor - valor_baixado), 0) AS d FROM movimento WHERE casa_id = $1 AND cliente_id = $2 AND tipo = 'entrada'
        AND situacao = 'pendente' AND cancelado_em IS NULL`, [casaId, v.cliente_id])).rows[0].d) : 0;
  return { ok: true, ...v, itens, formas, deve: cent(deve) };
}

/**
 * Registra a devolução. `p` = { vendaId, itens: [{ id, quantidade }], reembolso, motivo, pin };
 * `ctx` = { sessaoId, pessoaId, acesso, hoje }.
 */
export async function devolve(casaId, p, ctx) {
  if (!REEMBOLSOS[p?.reembolso]) return { erro: 'Escolha como devolver o valor.' };
  const pedidos = (Array.isArray(p?.itens) ? p.itens : [])
    .map((i) => ({ id: /^[0-9a-f-]{36}$/i.test(i?.id ?? '') ? i.id : null, quantidade: qtd(i?.quantidade) }))
    .filter((i) => i.id && i.quantidade > 0);
  if (!pedidos.length) return { erro: 'Marque o que o cliente está devolvendo.' };
  const venda = await vendaParaDevolver(casaId, p.vendaId);
  if (!venda.ok) return venda;

  let valor = 0;
  const linhas = [];
  for (const pd of pedidos) {
    const it = venda.itens.find((i) => i.id === pd.id);
    if (!it) return { erro: 'Item não é desta venda.' };
    if (pd.quantidade > it.pode + 0.0005) return { erro: `${it.descricao}: só ${String(it.pode).replace('.', ',')} pode voltar.` };
    // o que resta do item volta pelo que resta do valor (3 × 3,34 não passa de 10,01); parte, na proporção
    const v = pd.quantidade >= it.pode - 0.0005 ? cent(it.total - it.devolvido_valor) : cent((it.total * pd.quantidade) / it.quantidade);
    valor = cent(valor + v);
    linhas.push({ ...it, q: pd.quantidade, valor: v });
  }
  if (!(valor > 0)) return { erro: 'Esses itens não têm valor a devolver.' };
  if (p.reembolso === 'caderneta') {
    if (!venda.cliente_id) return { erro: 'Essa venda não tem cliente: não dá para abater da caderneta.' };
    if (venda.deve + 0.004 < valor) return { erro: `${venda.cliente} deve só R$ ${venda.deve.toFixed(2).replace('.', ',')} na caderneta. Devolva o resto em vale-troca.` };
  }

  const a = await aprovacao(casaId, ctx.acesso, { acao: 'devolver', pin: p?.pin, detalhe: `R$ ${valor.toFixed(2).replace('.', ',')}` });
  if (a.erro) return { erro: a.erro };
  if (a.precisa) return { precisaAprovacao: true, motivo: a.motivo, errado: !!a.errado, erro: a.errado ? 'PIN do gerente errado.' : null };
  const cfg = await configPdv(casaId);

  return transacao(async (c) => {
    const s = (await c.query('SELECT id FROM caixa_sessao WHERE id = $1 AND casa_id = $2 AND fechado_em IS NULL', [ctx.sessaoId, casaId])).rows[0];
    if (!s) return { erro: 'Abra o caixa para fazer a devolução.' };
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 11))', [casaId]);
    // confere de novo, dentro da trava (duas devoluções da mesma venda ao mesmo tempo)
    for (const l of linhas) {
      const ja = Number((await c.query('SELECT COALESCE(sum(quantidade), 0) AS q FROM devolucao_item WHERE venda_item_id = $1', [l.id])).rows[0].q);
      if (l.q > l.quantidade - ja + 0.0005) return { erro: `${l.descricao} já foi devolvido.` };
    }
    const contas = await contasPdv(c, casaId);
    const numero = (await c.query('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM devolucao WHERE casa_id = $1', [casaId])).rows[0].n;

    let vale = null;
    if (p.reembolso === 'vale') {
      for (let t = 0; t < 5 && !vale; t++) {
        const codigo = novoCodigoDeVale();
        vale = (await c.query(
          `INSERT INTO vale (casa_id, codigo, cliente_id, valor, saldo, validade) VALUES ($1, $2, $3, $4, $4, $5)
           ON CONFLICT (casa_id, codigo) DO NOTHING RETURNING id, codigo, validade::text AS validade`,
          [casaId, codigo, venda.cliente_id, valor, cfg.valeDias ? somaDias(ctx.hoje, cfg.valeDias) : null])).rows[0] ?? null;
      }
      if (!vale) return { erro: 'Não consegui gerar o código do vale. Tente de novo.' };
    }
    const dev = (await c.query(
      `INSERT INTO devolucao (casa_id, numero, venda_id, sessao_id, valor, reembolso, vale_id, motivo, pessoa_id, aprovado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [casaId, numero, venda.id, ctx.sessaoId, valor, p.reembolso, vale?.id ?? null, p.motivo ? String(p.motivo).slice(0, 200) : null, ctx.pessoaId ?? null, a.por])).rows[0];

    for (const l of linhas) {
      await c.query('INSERT INTO devolucao_item (devolucao_id, casa_id, venda_item_id, produto_id, descricao, quantidade, valor) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [dev.id, casaId, l.id, l.produto_id, l.descricao, l.q, l.valor]);
      // o produto volta para a prateleira (serviço não tem estoque)
      if (l.produto_id) {
        const up = (await c.query(`UPDATE produto SET estoque = estoque + $3, atualizado_em = now() WHERE id = $1 AND casa_id = $2 AND tipo = 'produto' RETURNING estoque`,
          [l.produto_id, casaId, l.q])).rows[0];
        if (up) {
          // volta para o depósito de onde saiu, e para os lotes que a venda consumiu
          const saiu = (await c.query(`SELECT deposito_id FROM estoque_movimento WHERE casa_id = $1 AND venda_id = $2 AND produto_id = $3 AND tipo = 'saida' LIMIT 1`, [casaId, venda.id, l.produto_id])).rows[0];
          const deposito = saiu?.deposito_id ?? null;
          const mov = (await c.query(`INSERT INTO estoque_movimento (casa_id, produto_id, tipo, quantidade, saldo_depois, venda_id, motivo, deposito_id) VALUES ($1, $2, 'entrada', $3, $4, $5, $6, $7) RETURNING id`,
            [casaId, l.produto_id, l.q, up.estoque, venda.id, `devolução nº ${numero}`, deposito])).rows[0];
          await mexeNoDeposito(c, casaId, l.produto_id, deposito, l.q);
          await devolveAosLotes(c, { casaId, produtoId: l.produto_id, vendaId: venda.id, quantidade: l.q, movimentoId: mov.id });
        }
      }
    }

    // o dinheiro
    const conta = { dinheiro: contas.gaveta, pix: contas.banco, debito: contas.maquininha, credito: contas.maquininha }[p.reembolso];
    if (conta) {
      await c.query(
        `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, cliente_id, carteira_id, venda_id, valor_baixado, baixado_em)
         VALUES ($1, 'saida', $2, $3, $3, 'baixado', 'negocio', 'devolucao', $4, $5, $6, $2, $3)`,
        [casaId, valor, ctx.hoje, venda.cliente_id, conta, venda.id]);
    } else if (p.reembolso === 'caderneta') {
      // abate das contas em aberto do cliente, da mais nova para a mais antiga
      let resta = valor;
      const abertas = (await c.query(
        `SELECT id, valor::float AS valor, valor_baixado::float AS baixado FROM movimento WHERE casa_id = $1 AND cliente_id = $2
            AND tipo = 'entrada' AND situacao = 'pendente' AND cancelado_em IS NULL ORDER BY (venda_id = $3) DESC NULLS LAST, data_caixa DESC FOR UPDATE`,
        [casaId, venda.cliente_id, venda.id])).rows;
      for (const m of abertas) {
        if (resta <= 0) break;
        const tira = Math.min(cent(m.valor - m.baixado), resta);
        resta = cent(resta - tira);
        const novo = cent(m.valor - tira);
        if (novo <= m.baixado + 0.004) {
          if (m.baixado > 0) await c.query(`UPDATE movimento SET valor = valor_baixado, situacao = 'baixado' WHERE id = $1`, [m.id]);
          else await c.query('UPDATE movimento SET cancelado_em = now() WHERE id = $1', [m.id]);
        } else {
          await c.query('UPDATE movimento SET valor = $2 WHERE id = $1', [m.id, novo]);
        }
      }
      if (resta > 0.004) throw new Error('caderneta mudou durante a devolução');
    }
    // o cashback da parte devolvida sai do saldo do cliente
    const cashbackEstornado = venda.total > 0 ? await estornaDaVenda(c, casaId, venda.id, { fracao: valor / venda.total, pessoaId: ctx.pessoaId ?? null }) : 0;
    await c.query('INSERT INTO caixa_operacao (casa_id, sessao_id, tipo, valor, motivo, pessoa_id, forma, referencia) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [casaId, ctx.sessaoId, 'devolucao', valor, `Devolução nº ${numero} da venda nº ${venda.numero}${a.por ? ` · aprovado: ${a.por}` : ''}`, ctx.pessoaId ?? null, p.reembolso, dev.id]);
    return {
      ok: true, id: dev.id, numero, valor, reembolso: p.reembolso, vendaNumero: venda.numero, cliente: venda.cliente,
      vale: vale ? { codigo: vale.codigo, validade: vale.validade, valor } : null, cashbackEstornado,
      aviso: venda.com_nota ? 'A venda tem NFC-e: a nota de devolução (entrada) se faz no módulo fiscal ou com o contador.' : null,
    };
  });
}

/** Uma devolução, para o comprovante (e o vale impresso). */
export async function devolucaoParaComprovante(casaId, id) {
  const d = (await consulta(
    `SELECT d.id, d.numero, d.valor::float AS valor, d.reembolso, d.motivo, d.criado_em, d.aprovado_por, v.numero AS venda_numero,
            c.nome AS cliente, c.telefone AS cliente_tel, vl.codigo AS vale, vl.validade::text AS vale_validade, vl.saldo::float AS vale_saldo
       FROM devolucao d LEFT JOIN venda v ON v.id = d.venda_id LEFT JOIN cliente c ON c.id = v.cliente_id LEFT JOIN vale vl ON vl.id = d.vale_id
      WHERE d.id = $1 AND d.casa_id = $2`, [id, casaId])).rows[0];
  if (!d) return null;
  d.itens = (await consulta('SELECT descricao, quantidade::float AS quantidade, valor::float AS valor FROM devolucao_item WHERE devolucao_id = $1', [id])).rows;
  return d;
}

/** As devoluções recentes (a lista da tela). */
export async function devolucoesRecentes(casaId, limite = 30) {
  return (await consulta(
    `SELECT d.id, d.numero, d.valor::float AS valor, d.reembolso, d.criado_em, v.numero AS venda_numero, c.nome AS cliente, vl.codigo AS vale
       FROM devolucao d LEFT JOIN venda v ON v.id = d.venda_id LEFT JOIN cliente c ON c.id = v.cliente_id LEFT JOIN vale vl ON vl.id = d.vale_id
      WHERE d.casa_id = $1 ORDER BY d.criado_em DESC LIMIT $2`, [casaId, limite])).rows;
}
