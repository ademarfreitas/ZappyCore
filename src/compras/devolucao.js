/**
 * Devolução ao fornecedor: a mercadoria (com defeito, vencida, que veio a
 * mais ou errada) SAI do estoque e o valor dela vira, à escolha:
 *
 *   · CRÉDITO com o fornecedor — abate da próxima nota dele (entrada.js
 *     oferece o abatimento nas contas a pagar); ou
 *   · CONTA A RECEBER do fornecedor — ele devolve o dinheiro (um movimento de
 *     entrada pendente, categoria "Devolução a fornecedor", fora do DRE: o
 *     dinheiro que volta não é venda).
 *
 * O valor de cada item é o custo pelo qual ele ENTROU: o da nota de compra,
 * quando a devolução é de uma nota (e nunca mais do que ela deu entrada);
 * senão, o custo atual do produto. A saída tira do depósito escolhido e do
 * lote: o lote digitado (o vencido que vai voltar), ou o que vence primeiro.
 */
import { consulta, transacao } from '../banco.js';
import { cifra } from '../cifra.js';
import { chaveDoProduto } from '../estoque.js';
import { normalizaDeposito, saldoNoDeposito, mexeNoDeposito, temDepositos } from '../deposito.js';
import { consomeLotes, limpaLote } from '../lote.js';
import { aplicaSaidaDeCusto, custoDoMovimento } from '../custo.js';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
const q3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const amigavel = (m) => Object.assign(new Error(m), { amigavel: true });

/**
 * O formulário (puro). `f` = { fornecedor, nota, destino, vencimento, motivo,
 * deposito, produto: [], quantidade: [], lote: [] }. Os produtos chegam já
 * como id (web.js troca o nome pelo id).
 */
export function validaDevolucao(f) {
  const erros = [];
  if (!UUID.test(f.fornecedor ?? '')) erros.push('Escolha o fornecedor.');
  const destino = ['credito', 'receber'].includes(f.destino) ? f.destino : null;
  if (!destino) erros.push('Escolha o que fazer com o valor: crédito com o fornecedor ou receber dele.');
  const ids = [].concat(f.produto ?? []), qs = [].concat(f.quantidade ?? []), ls = [].concat(f.lote ?? []);
  const itens = [];
  ids.forEach((id, k) => {
    const q = q3(String(qs[k] ?? '').replace(',', '.'));
    if (!id && !String(qs[k] ?? '').trim()) return;
    if (!UUID.test(id ?? '')) { erros.push(`Linha ${k + 1}: escolha o produto da lista.`); return; }
    if (!(q > 0) || q > 1e6) { erros.push(`Linha ${k + 1}: digite a quantidade que volta.`); return; }
    itens.push({ produtoId: id, quantidade: q, lote: limpaLote(ls[k]) || null });
  });
  if (!itens.length && !erros.length) erros.push('Diga o que volta para o fornecedor.');
  const vencimento = ISO.test(f.vencimento ?? '') ? f.vencimento : null;
  return erros.length ? { ok: false, erros } : {
    ok: true, fornecedorId: f.fornecedor, notaCompraId: UUID.test(f.nota ?? '') ? f.nota : null, destino, vencimento, itens,
    motivo: String(f.motivo ?? '').replace(/\s+/g, ' ').trim().slice(0, 300) || null, depositoId: f.deposito || null,
  };
}

/** Devolve. `d` = validaDevolucao().  Devolve { ok, id, numero, valor, destino } ou { erro }. */
export async function criaDevolucao(casaId, d, { pessoaId = null, hoje } = {}) {
  return transacao(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 68))', [casaId]);
    const forn = (await c.query('SELECT id, nome FROM fornecedor WHERE id = $1 AND casa_id = $2', [d.fornecedorId, casaId])).rows[0];
    if (!forn) return { erro: 'Fornecedor não encontrado.' };
    let nota = null;
    if (d.notaCompraId) {
      nota = (await c.query('SELECT id, numero, fornecedor_id FROM nota_compra WHERE id = $1 AND casa_id = $2', [d.notaCompraId, casaId])).rows[0];
      if (!nota) return { erro: 'Nota de compra não encontrada.' };
      if (nota.fornecedor_id !== forn.id) return { erro: `A nota nº ${nota.numero ?? '?'} não é de ${forn.nome}.` };
    }
    const dep = await normalizaDeposito(c, casaId, d.depositoId);
    if (dep.erro) return { erro: dep.erro };
    const comDepositos = dep.id || await temDepositos(c, casaId);
    const numero = (await c.query('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM devolucao_fornecedor WHERE casa_id = $1', [casaId])).rows[0].n;
    const dev = (await c.query(
      `INSERT INTO devolucao_fornecedor (casa_id, numero, fornecedor_id, nota_compra_id, destino, valor, motivo, vencimento, pessoa_id)
       VALUES ($1, $2, $3, $4, $5, 0, $6, $7, $8) RETURNING id`,
      [casaId, numero, forn.id, nota?.id ?? null, d.destino, d.motivo, d.destino === 'receber' ? (d.vencimento ?? hoje) : null, pessoaId])).rows[0];
    const motivo = `devolução nº ${numero} a ${forn.nome}`.slice(0, 80);
    let valor = 0;
    const resumo = [];
    for (const it of d.itens) {
      const p = (await c.query(`SELECT id, nome, tipo, estoque::float AS estoque, custo::float AS custo, controla_lote FROM produto WHERE id = $1 AND casa_id = $2 FOR UPDATE`, [it.produtoId, casaId])).rows[0];
      if (!p || p.tipo !== 'produto') throw amigavel('Produto não encontrado.');
      const tem = comDepositos ? await saldoNoDeposito(c, casaId, p.id, dep.id, p.estoque) : p.estoque;
      if (tem + 0.0005 < it.quantidade) throw amigavel(`${p.nome}: tem ${String(tem).replace('.', ',')}${comDepositos ? ` em ${dep.nome ?? 'Loja'}` : ''}, a devolução tira ${String(it.quantidade).replace('.', ',')}.`);
      let custo = p.custo;
      if (nota) {
        // da nota: o custo pelo qual entrou, e nunca mais do que ela deu entrada (menos o que já voltou)
        const ni = (await c.query(`SELECT COALESCE(sum(recebido), 0)::float AS recebido, max(custo_nota)::float AS custo FROM nota_compra_item WHERE nota_compra_id = $1 AND produto_id = $2`, [nota.id, p.id])).rows[0];
        if (!(ni.recebido > 0)) throw amigavel(`${p.nome} não entrou pela nota nº ${nota.numero ?? '?'}.`);
        const ja = Number((await c.query(`SELECT COALESCE(sum(i.quantidade), 0) AS q FROM devolucao_fornecedor_item i JOIN devolucao_fornecedor f ON f.id = i.devolucao_id
                                           WHERE f.nota_compra_id = $1 AND i.produto_id = $2 AND f.id <> $3`, [nota.id, p.id, dev.id])).rows[0].q);
        const doItem = d.itens.filter((x) => x.produtoId === p.id).reduce((s, x) => s + x.quantidade, 0);
        if (ja + doItem > ni.recebido + 0.0005) throw amigavel(`${p.nome}: a nota nº ${nota.numero ?? '?'} deu entrada em ${String(ni.recebido).replace('.', ',')}${ja ? ` e já voltaram ${String(ja).replace('.', ',')}` : ''}.`);
        custo = ni.custo;
      }
      // sai pelo custo da nota, e o custo médio do que fica tira essa parte (custo.js)
      const sc = await aplicaSaidaDeCusto(c, { casaId, produtoId: p.id, quantidade: it.quantidade, custoUnitario: custo });
      const saldo = sc.estoque;
      const mov = (await c.query(`INSERT INTO estoque_movimento (casa_id, produto_id, tipo, quantidade, saldo_depois, motivo, nota_compra_id, deposito_id, custo_unitario, custo_anterior, custo_medio) VALUES ($1, $2, 'saida', $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [casaId, p.id, -it.quantidade, saldo, motivo, nota?.id ?? null, dep.id, ...custoDoMovimento(sc)])).rows[0];
      await mexeNoDeposito(c, casaId, p.id, dep.id, -it.quantidade);
      let lote = null;
      if (p.controla_lote) {
        if (it.lote) {
          // o lote que volta (o vencido, o com defeito): sai dele, não do que vence primeiro
          const l = (await c.query(`SELECT id, quantidade::float AS q FROM estoque_lote WHERE casa_id = $1 AND produto_id = $2 AND deposito_id IS NOT DISTINCT FROM $3 AND lower(lote) = lower($4) AND quantidade > 0 ORDER BY validade NULLS LAST LIMIT 1 FOR UPDATE`,
            [casaId, p.id, dep.id, it.lote])).rows[0];
          if (!l) throw amigavel(`${p.nome}: não achei o lote ${it.lote} com saldo.`);
          if (l.q + 0.0005 < it.quantidade) throw amigavel(`${p.nome}: o lote ${it.lote} tem ${String(l.q).replace('.', ',')}.`);
          await c.query('UPDATE estoque_lote SET quantidade = quantidade - $2 WHERE id = $1', [l.id, it.quantidade]);
          await c.query('INSERT INTO estoque_lote_mov (casa_id, lote_id, movimento_id, quantidade) VALUES ($1, $2, $3, $4)', [casaId, l.id, mov.id, -it.quantidade]);
          lote = it.lote;
        } else {
          const r = await consomeLotes(c, { casaId, produtoId: p.id, depositoId: dep.id, quantidade: it.quantidade, movimentoId: mov.id, hoje });
          lote = r.usados.map((u) => u.lote).join(', ').slice(0, 40) || null;
        }
      }
      const v = cent(it.quantidade * custo);
      valor = cent(valor + v);
      await c.query('INSERT INTO devolucao_fornecedor_item (devolucao_id, produto_id, nome, quantidade, custo, lote) VALUES ($1, $2, $3, $4, $5, $6)',
        [dev.id, p.id, p.nome, it.quantidade, custo, lote]);
      resumo.push({ nome: p.nome, quantidade: it.quantidade, custo, valor: v, lote });
    }
    if (!(valor > 0) && d.destino === 'receber') throw amigavel('Os itens estão sem custo: não há o que receber. Escolha crédito ou corrija o custo do produto.');
    await c.query('UPDATE devolucao_fornecedor SET valor = $2 WHERE id = $1', [dev.id, valor]);
    if (valor > 0 && d.destino === 'credito') {
      await c.query(`INSERT INTO fornecedor_credito (casa_id, fornecedor_id, valor, descricao, devolucao_id, pessoa_id) VALUES ($1, $2, $3, $4, $5, $6)`,
        [casaId, forn.id, valor, `Devolução nº ${numero}${nota ? ` (NF-e nº ${nota.numero ?? '?'})` : ''}`.slice(0, 200), dev.id, pessoaId]);
    } else if (valor > 0) {
      const carteira = (await c.query('SELECT id FROM carteira WHERE casa_id = $1 ORDER BY (papel IS NOT NULL), nome LIMIT 1', [casaId])).rows[0]?.id ?? null;
      const desc = cifra(`Devolução nº ${numero} — ${forn.nome}`);
      await c.query(
        `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, fornecedor_id, carteira_id, descricao_cifrada, descricao_chave)
         VALUES ($1, 'entrada', $2, $3, $4, 'pendente', 'negocio', 'devolucao_compra', $5, $6, $7, $8)`,
        [casaId, valor, hoje, d.vencimento ?? hoje, forn.id, carteira, desc?.dado ?? null, desc?.versao ?? null]);
    }
    return { ok: true, id: dev.id, numero, valor, destino: d.destino, fornecedor: forn.nome, resumo };
  }).catch((e) => { if (e.amigavel) return { erro: e.message }; throw e; });
}

/** As últimas devoluções e o crédito com cada fornecedor (a tela). */
export async function devolucoesDaCasa(casaId, limite = 30) {
  const [devs, creditos, fornecedores, notas] = await Promise.all([
    consulta(`SELECT d.id, d.numero, d.destino, d.valor::float AS valor, d.motivo, d.criada_em, d.vencimento::text AS vencimento, f.nome AS fornecedor, n.numero AS nota,
                     (SELECT string_agg(i.nome || ' × ' || trim(to_char(i.quantidade, 'FM999999990.###')), ', ') FROM devolucao_fornecedor_item i WHERE i.devolucao_id = d.id) AS itens
                FROM devolucao_fornecedor d JOIN fornecedor f ON f.id = d.fornecedor_id LEFT JOIN nota_compra n ON n.id = d.nota_compra_id
               WHERE d.casa_id = $1 ORDER BY d.criada_em DESC LIMIT $2`, [casaId, limite]),
    consulta(`SELECT f.id, f.nome, sum(c.valor)::float AS saldo FROM fornecedor_credito c JOIN fornecedor f ON f.id = c.fornecedor_id
               WHERE c.casa_id = $1 GROUP BY f.id, f.nome HAVING sum(c.valor) <> 0 ORDER BY f.nome`, [casaId]),
    consulta('SELECT id, nome FROM fornecedor WHERE casa_id = $1 ORDER BY nome LIMIT 2000', [casaId]),
    consulta(`SELECT n.id, n.numero, n.fornecedor_id, n.emissao::text AS emissao, f.nome AS fornecedor FROM nota_compra n LEFT JOIN fornecedor f ON f.id = n.fornecedor_id
               WHERE n.casa_id = $1 ORDER BY n.importada_em DESC LIMIT 100`, [casaId]),
  ]);
  return { devolucoes: devs.rows, creditos: creditos.rows, fornecedores: fornecedores.rows, notas: notas.rows };
}

/** O nome do produto (datalist) → o id. */
export async function idsDosProdutos(casaId, nomes) {
  const chaves = nomes.map((n) => chaveDoProduto(n));
  const r = (await consulta(`SELECT id, chave FROM produto WHERE casa_id = $1 AND tipo = 'produto' AND chave = ANY($2)`, [casaId, chaves.filter(Boolean)])).rows;
  const por = new Map(r.map((x) => [x.chave, x.id]));
  return chaves.map((k) => (k ? por.get(k) ?? null : null));
}
