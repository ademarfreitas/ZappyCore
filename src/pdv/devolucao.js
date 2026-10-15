/**
 * Devolução e troca no balcão.
 *
 * O cliente volta com a mercadoria: o operador acha a venda (número ou
 * recibo) e marca o que voltou. O valor volta NA FORMA EM QUE FOI PAGO
 * (auditoria 07/10/2026, item 6), e a venda dividida volta na proporção de
 * cada forma:
 *   · vale-troca → um vale-troca novo; cashback → de volta ao cashback do
 *     cliente (o dinheiro não sai da loja);
 *   · caderneta → abate a dívida em aberto do cliente, sem devolver dinheiro
 *     (o que ele já pagou e passa da dívida volta como o operador escolher);
 *   · cartão → estorno: abate as parcelas da maquininha que ainda não caíram
 *     (e a taxa delas); o que já caiu sai da conta da maquininha. Ou, se o
 *     cliente quiser trocar, vale-troca;
 *   · dinheiro e Pix → em dinheiro, Pix ou vale-troca, à escolha.
 * A devolução DEDUZ a receita bruta no mês em que acontece (cmv.js); o
 * dinheiro devolvido não é despesa (categoria 'reembolso', fora do
 * resultado). O estoque volta pelo custo médio vigente, e o custo do item
 * vendido sai do CMV. Precisa do gerente (PIN) quando a empresa pede. O valor
 * devolvido é o líquido do item (com o desconto que a venda deu), nunca o
 * preço de tabela.
 */
import { randomInt } from 'node:crypto';
import { consulta, transacao } from '../banco.js';
import { configPdv, contasPdv, aprovacao } from './config.js';
import { estornaDaVenda, credita, configDoCashback } from '../crm/cashback.js';
import { movimentaEstoque } from '../estoque.js';
import { mexeNoDeposito } from '../deposito.js';
import { devolveAosLotes } from '../lote.js';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
const qtd = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
const somaDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const reais = (v) => `R$ ${cent(v).toFixed(2).replace('.', ',')}`;

/** Como cada parte da devolução voltou (o comprovante e a lista). */
export const REEMBOLSOS = {
  vale: 'Vale-troca', dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Estorno no débito', credito: 'Estorno no crédito',
  caderneta: 'Abatido da caderneta', cashback: 'De volta ao cashback', misto: 'Em mais de uma forma',
};
/** O que o operador escolhe: vale para o que foi pago em dinheiro e Pix (e o cartão, se o cliente quiser trocar). */
export const ESCOLHAS = { original: 'Na forma em que foi pago', vale: 'Vale-troca', dinheiro: 'Dinheiro', pix: 'Pix' };

// sem 0/O e 1/I: o cliente dita o código no balcão
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const novoCodigoDeVale = () => Array.from({ length: 8 }, () => LETRAS[randomInt(LETRAS.length)]).join('');

/**
 * Para onde vai cada parte do valor devolvido. Pura (o teste chama direto).
 * `formas`: como a venda foi paga, [{ forma, valor, origemVale }] (origemVale
 * 'cashback' ou 'troca' na forma vale). `escolha`: ESCOLHAS. Devolve as
 * partes [{ destino, valor }], uma por destino, somando o valor exato (o
 * centavo do arredondamento fica na última).
 */
export function planoDoReembolso(valor, formas, escolha = 'original') {
  valor = cent(valor);
  const livre = ['dinheiro', 'pix', 'vale'].includes(escolha) ? escolha : null;
  const destinoDe = (f) => {
    if (f.forma === 'vale') return f.origemVale === 'cashback' ? 'cashback' : 'vale';
    if (f.forma === 'caderneta') return 'caderneta';
    if (f.forma === 'debito' || f.forma === 'credito') return escolha === 'vale' ? 'vale' : f.forma;
    if (f.forma === 'dinheiro' || f.forma === 'pix') return livre ?? f.forma;
    return livre ?? 'dinheiro';
  };
  const lista = (formas ?? []).filter((f) => Number(f.valor) > 0);
  const base = lista.reduce((s, f) => s + Number(f.valor), 0);
  if (!(base > 0)) return valor > 0 ? [{ destino: livre ?? 'dinheiro', valor }] : [];
  const partes = new Map();
  let resta = valor;
  lista.forEach((f, k) => {
    const v = k === lista.length - 1 ? cent(resta) : cent((valor * Number(f.valor)) / base);
    resta = cent(resta - v);
    const d = destinoDe(f);
    partes.set(d, cent((partes.get(d) ?? 0) + v));
  });
  return [...partes].filter(([, v]) => v > 0).map(([destino, v]) => ({ destino, valor: v }));
}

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
    `SELECT i.id, i.produto_id, i.descricao, i.quantidade::float AS quantidade, i.total::float AS total, i.custo_unitario::float AS custo_unitario,
            COALESCE((SELECT sum(d.quantidade) FROM devolucao_item d WHERE d.venda_item_id = i.id), 0)::float AS devolvido,
            COALESCE((SELECT sum(d.valor) FROM devolucao_item d WHERE d.venda_item_id = i.id), 0)::float AS devolvido_valor
       FROM venda_item i WHERE i.venda_id = $1 AND i.casa_id = $2 ORDER BY ctid`, [v.id, casaId])).rows
    .map((i) => ({ ...i, unitario: i.quantidade ? cent(i.total / i.quantidade) : 0, pode: qtd(i.quantidade - i.devolvido) }));
  let formas = (await consulta(
    `SELECT p.forma, p.valor::float AS valor, vl.origem AS "origemVale"
       FROM venda_pagamento p LEFT JOIN vale vl ON vl.id = p.vale_id WHERE p.venda_id = $1 ORDER BY p.criado_em`, [v.id])).rows;
  const deve = v.cliente_id ? Number((await consulta(
    `SELECT COALESCE(sum(valor - valor_baixado), 0) AS d FROM movimento WHERE casa_id = $1 AND cliente_id = $2 AND tipo = 'entrada'
        AND situacao = 'pendente' AND cancelado_em IS NULL`, [casaId, v.cliente_id])).rows[0].d) : 0;
  // venda de fora do PDV (WhatsApp, orçamento) não tem as formas gravadas: a prazo
  // com cliente é caderneta; o resto, dinheiro
  if (!formas.length) {
    const aPrazo = v.cliente_id && (await consulta(
      `SELECT 1 FROM movimento WHERE venda_id = $1 AND casa_id = $2 AND tipo = 'entrada' AND cliente_id IS NOT NULL AND data_caixa > data_fato LIMIT 1`, [v.id, casaId])).rowCount;
    formas = [{ forma: aPrazo ? 'caderneta' : 'dinheiro', valor: v.total, origemVale: null }];
  }
  return { ok: true, ...v, itens, formas, deve: cent(deve) };
}

/**
 * Registra a devolução. `p` = { vendaId, itens: [{ id, quantidade }], reembolso, motivo, pin };
 * `p.reembolso` é a ESCOLHA (ESCOLHAS) para a parte paga em dinheiro e Pix
 * (o resto volta na forma original; ver planoDoReembolso). Os nomes antigos
 * (debito, credito, caderneta) valem como "na forma em que foi pago".
 * `ctx` = { sessaoId, pessoaId, acesso, hoje }.
 */
export async function devolve(casaId, p, ctx) {
  if (!ESCOLHAS[p?.reembolso] && !REEMBOLSOS[p?.reembolso]) return { erro: 'Escolha como devolver o valor.' };
  const escolha = ESCOLHAS[p.reembolso] ? p.reembolso : 'original';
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
  const plano = planoDoReembolso(valor, venda.formas, escolha);

  const a = await aprovacao(casaId, ctx.acesso, { acao: 'devolver', pin: p?.pin, detalhe: reais(valor) });
  if (a.erro) return { erro: a.erro };
  if (a.precisa) return { precisaAprovacao: true, motivo: a.motivo, errado: !!a.errado, erro: a.errado ? 'PIN do gerente errado.' : null };
  const cfg = await configPdv(casaId);

  return transacao(async (c) => {
    const s = (await c.query('SELECT id FROM caixa_sessao WHERE id = $1 AND casa_id = $2 AND fechado_em IS NULL FOR SHARE', [ctx.sessaoId, casaId])).rows[0];
    if (!s) return { erro: 'Abra o caixa para fazer a devolução.' };
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 11))', [casaId]);
    // confere de novo, dentro da trava (duas devoluções da mesma venda ao mesmo tempo)
    for (const l of linhas) {
      const ja = Number((await c.query('SELECT COALESCE(sum(quantidade), 0) AS q FROM devolucao_item WHERE venda_item_id = $1', [l.id])).rows[0].q);
      if (l.q > l.quantidade - ja + 0.0005) return { erro: `${l.descricao} já foi devolvido.` };
    }
    const contas = await contasPdv(c, casaId);
    const numero = (await c.query('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM devolucao WHERE casa_id = $1', [casaId])).rows[0].n;
    const dev = (await c.query(
      `INSERT INTO devolucao (casa_id, numero, venda_id, sessao_id, valor, reembolso, motivo, pessoa_id, aprovado_por, data)
       VALUES ($1, $2, $3, $4, $5, 'misto', $6, $7, $8, $9) RETURNING id`,
      [casaId, numero, venda.id, ctx.sessaoId, valor, p.motivo ? String(p.motivo).slice(0, 200) : null, ctx.pessoaId ?? null, a.por, ctx.hoje])).rows[0];

    for (const l of linhas) {
      // o custo do item é o da venda: é ele que sai do CMV
      await c.query('INSERT INTO devolucao_item (devolucao_id, casa_id, venda_item_id, produto_id, descricao, quantidade, valor, custo_unitario) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [dev.id, casaId, l.id, l.produto_id, l.descricao, l.q, l.valor, l.custo_unitario ?? 0]);
      // o produto volta para a prateleira pelo custo médio vigente (serviço não tem estoque)
      if (l.produto_id) {
        const t = (await c.query(`SELECT tipo FROM produto WHERE id = $1 AND casa_id = $2`, [l.produto_id, casaId])).rows[0]?.tipo;
        if (t === 'produto') {
          // volta para o depósito de onde saiu, e para os lotes que a venda consumiu
          const saiu = (await c.query(`SELECT deposito_id FROM estoque_movimento WHERE casa_id = $1 AND venda_id = $2 AND produto_id = $3 AND tipo = 'saida' LIMIT 1`, [casaId, venda.id, l.produto_id])).rows[0];
          const deposito = saiu?.deposito_id ?? null;
          const mov = await movimentaEstoque(c, casaId, l.produto_id, { tipo: 'entrada', quantidade: l.q, motivo: `devolução nº ${numero}`, vendaId: venda.id, depositoId: deposito });
          await mexeNoDeposito(c, casaId, l.produto_id, deposito, l.q);
          await devolveAosLotes(c, { casaId, produtoId: l.produto_id, vendaId: venda.id, quantidade: l.q, movimentoId: mov.id });
        }
      }
    }

    // cada parte na sua forma
    const feitas = [];   // [{ forma, valor, vale_id }]
    const abatimentos = [];
    let paraVale = 0;
    const sai = (conta, v) => c.query(
      `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, cliente_id, carteira_id, venda_id, valor_baixado, baixado_em)
       VALUES ($1, 'saida', $2, $3, $3, 'baixado', 'negocio', 'reembolso', $4, $5, $6, $2, $3)`,
      [casaId, v, ctx.hoje, venda.cliente_id, conta, venda.id]);
    const livre = ['dinheiro', 'pix', 'vale'].includes(escolha) ? escolha : 'vale';
    const emDinheiroOuVale = async (forma, v) => {
      if (forma === 'vale') { paraVale = cent(paraVale + v); return; }
      await sai(forma === 'pix' ? contas.banco : contas.gaveta, v);
      feitas.push({ forma, valor: v });
    };

    for (const parte of plano) {
      const d = parte.destino;
      if (d === 'vale') paraVale = cent(paraVale + parte.valor);
      else if (d === 'dinheiro' || d === 'pix') await emDinheiroOuVale(d, parte.valor);
      else if (d === 'cashback') {
        const dono = (await c.query(
          `SELECT vl.cliente_id FROM venda_pagamento p JOIN vale vl ON vl.id = p.vale_id
            WHERE p.venda_id = $1 AND vl.origem = 'cashback' LIMIT 1`, [venda.id])).rows[0]?.cliente_id ?? venda.cliente_id;
        if (!dono) { paraVale = cent(paraVale + parte.valor); continue; }
        const cb = configDoCashback((await c.query('SELECT cashback FROM casa WHERE id = $1', [casaId])).rows[0]?.cashback);
        const r = await credita(c, casaId, { clienteId: dono, valor: parte.valor, tipo: 'reembolso', vendaId: venda.id, pessoaId: ctx.pessoaId ?? null, hoje: ctx.hoje, dias: cb.validade });
        feitas.push({ forma: 'cashback', valor: parte.valor, vale_id: r?.codigo ? (await c.query('SELECT id FROM vale WHERE casa_id = $1 AND codigo = $2', [casaId, r.codigo])).rows[0]?.id : null });
      } else if (d === 'caderneta') {
        // abate das contas em aberto do cliente: as desta venda primeiro, depois da mais nova para a mais antiga
        let resta = parte.valor;
        const abertas = venda.cliente_id ? (await c.query(
          `SELECT id, valor::float AS valor, valor_baixado::float AS baixado, data_fato::text AS competencia FROM movimento WHERE casa_id = $1 AND cliente_id = $2
              AND tipo = 'entrada' AND situacao = 'pendente' AND cancelado_em IS NULL ORDER BY (venda_id = $3) DESC NULLS LAST, data_caixa DESC FOR UPDATE`,
          [casaId, venda.cliente_id, venda.id])).rows : [];
        for (const m of abertas) {
          if (resta <= 0) break;
          const tira = cent(Math.min(cent(m.valor - m.baixado), resta));
          if (!(tira > 0)) continue;
          resta = cent(resta - tira);
          await abate(c, m, tira);
          abatimentos.push({ movimento: m.id, tipo: 'caderneta', valor: tira, competencia: m.competencia });
        }
        const abatido = cent(parte.valor - resta);
        if (abatido > 0) feitas.push({ forma: 'caderneta', valor: abatido });
        // o que o cliente já pagou e passa da dívida volta como o operador escolheu (sem escolha: vale-troca)
        if (resta > 0.004) await emDinheiroOuVale(livre, resta);
      } else if (d === 'debito' || d === 'credito') {
        // estorno: as parcelas da maquininha que ainda não caíram, da última para a primeira
        let resta = parte.valor;
        const parcelas = (await c.query(
          `SELECT id, valor::float AS valor, valor_baixado::float AS baixado, data_fato::text AS competencia, data_caixa::text AS dia FROM movimento
            WHERE casa_id = $1 AND venda_id = $2 AND tipo = 'entrada' AND auto_liquida AND situacao = 'pendente' AND cancelado_em IS NULL
            ORDER BY data_caixa DESC FOR UPDATE`, [casaId, venda.id])).rows;
        for (const m of parcelas) {
          if (resta <= 0) break;
          const tira = cent(Math.min(cent(m.valor - m.baixado), resta));
          if (!(tira > 0)) continue;
          resta = cent(resta - tira);
          // a taxa da parcela diminui na mesma proporção (a operadora não cobra taxa do que estornou)
          const taxa = (await c.query(
            `SELECT id, valor::float AS valor FROM movimento WHERE casa_id = $1 AND venda_id = $2 AND tipo = 'saida' AND categoria = 'taxas_cartao'
                AND auto_liquida AND situacao = 'pendente' AND cancelado_em IS NULL AND data_caixa = $3 LIMIT 1 FOR UPDATE`, [casaId, venda.id, m.dia])).rows[0];
          if (taxa) {
            const nova = cent(taxa.valor * ((m.valor - tira) / m.valor));
            if (nova > 0) await c.query('UPDATE movimento SET valor = $2 WHERE id = $1', [taxa.id, nova]);
            else await c.query('UPDATE movimento SET cancelado_em = now() WHERE id = $1', [taxa.id]);
          }
          await abate(c, m, tira);
          abatimentos.push({ movimento: m.id, tipo: 'cartao', valor: tira, competencia: m.competencia });
        }
        // o que já caiu na conta: a operadora desconta do próximo depósito (sai da conta da maquininha)
        if (resta > 0.004) await sai(contas.maquininha, resta);
        feitas.push({ forma: d, valor: parte.valor });
      }
    }

    let vale = null;
    if (paraVale > 0) {
      for (let t = 0; t < 5 && !vale; t++) {
        vale = (await c.query(
          `INSERT INTO vale (casa_id, codigo, cliente_id, valor, saldo, validade) VALUES ($1, $2, $3, $4, $4, $5)
           ON CONFLICT (casa_id, codigo) DO NOTHING RETURNING id, codigo, validade::text AS validade`,
          [casaId, novoCodigoDeVale(), venda.cliente_id, paraVale, cfg.valeDias ? somaDias(ctx.hoje, cfg.valeDias) : null])).rows[0] ?? null;
      }
      if (!vale) throw new Error('Não consegui gerar o código do vale.');
      feitas.push({ forma: 'vale', valor: paraVale, vale_id: vale.id });
    }

    // junta a mesma forma (ex.: Pix da venda e o excedente da caderneta, os dois em Pix)
    const porForma = new Map();
    for (const f of feitas) {
      const x = porForma.get(f.forma) ?? { forma: f.forma, valor: 0, vale_id: null };
      x.valor = cent(x.valor + f.valor); x.vale_id = x.vale_id ?? f.vale_id ?? null;
      porForma.set(f.forma, x);
    }
    const formas = [...porForma.values()];
    for (const f of formas) {
      await c.query('INSERT INTO devolucao_forma (casa_id, devolucao_id, forma, valor, vale_id) VALUES ($1, $2, $3, $4, $5)', [casaId, dev.id, f.forma, f.valor, f.vale_id]);
      // no caixa, uma linha por forma: o dinheiro devolvido sai do esperado da gaveta
      await c.query('INSERT INTO caixa_operacao (casa_id, sessao_id, tipo, valor, motivo, pessoa_id, forma, referencia) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [casaId, ctx.sessaoId, 'devolucao', f.valor, `Devolução nº ${numero} da venda nº ${venda.numero}${a.por ? ` · aprovado: ${a.por}` : ''}`, ctx.pessoaId ?? null, f.forma, dev.id]);
    }
    for (const ab of abatimentos) {
      await c.query('INSERT INTO devolucao_abatimento (casa_id, devolucao_id, movimento_id, tipo, valor, competencia) VALUES ($1, $2, $3, $4, $5, $6)',
        [casaId, dev.id, ab.movimento, ab.tipo, ab.valor, ab.competencia]);
    }
    const reembolso = formas.length === 1 ? formas[0].forma : 'misto';
    await c.query('UPDATE devolucao SET reembolso = $2, vale_id = $3 WHERE id = $1', [dev.id, reembolso, vale?.id ?? null]);

    // o cashback que a venda DEU, na parte devolvida, sai do saldo do cliente
    const cashbackEstornado = venda.total > 0 ? await estornaDaVenda(c, casaId, venda.id, { fracao: valor / venda.total, pessoaId: ctx.pessoaId ?? null }) : 0;
    return {
      ok: true, id: dev.id, numero, valor, reembolso, formas, vendaNumero: venda.numero, cliente: venda.cliente,
      vale: vale ? { codigo: vale.codigo, validade: vale.validade, valor: paraVale } : null, cashbackEstornado,
      aviso: venda.com_nota ? 'A venda tem NFC-e: a nota de devolução (entrada) se faz no módulo fiscal ou com o contador.' : null,
    };
  });
}

/** Tira `tira` de uma conta a receber (caderneta ou parcela do cartão); zerada, some (ou fica só o que já foi pago). */
async function abate(c, m, tira) {
  const novo = cent(m.valor - tira);
  if (novo <= m.baixado + 0.004) {
    if (m.baixado > 0) await c.query(`UPDATE movimento SET valor = valor_baixado, situacao = 'baixado' WHERE id = $1`, [m.id]);
    else await c.query('UPDATE movimento SET cancelado_em = now() WHERE id = $1', [m.id]);
  } else {
    await c.query('UPDATE movimento SET valor = $2 WHERE id = $1', [m.id, novo]);
  }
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
  d.formas = (await consulta('SELECT forma, valor::float AS valor FROM devolucao_forma WHERE devolucao_id = $1 ORDER BY valor DESC', [id])).rows;
  return d;
}

/** As devoluções recentes (a lista da tela). */
export async function devolucoesRecentes(casaId, limite = 30) {
  return (await consulta(
    `SELECT d.id, d.numero, d.valor::float AS valor, d.reembolso, d.criado_em, v.numero AS venda_numero, c.nome AS cliente, vl.codigo AS vale
       FROM devolucao d LEFT JOIN venda v ON v.id = d.venda_id LEFT JOIN cliente c ON c.id = v.cliente_id LEFT JOIN vale vl ON vl.id = d.vale_id
      WHERE d.casa_id = $1 ORDER BY d.criado_em DESC LIMIT $2`, [casaId, limite])).rows;
}
