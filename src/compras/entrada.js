/**
 * Entrada de mercadoria pela NF-e de compra: da nota lida (nota-xml.js) para
 * estoque, custo, código de barras, fornecedor e contas a pagar — numa
 * transação só, e a mesma nota nunca entra duas vezes.
 *
 * Cada item pode: virar produto NOVO (com o EAN da nota como código de
 * barras, o NCM e a unidade), LIGAR a um produto que já existe (o EAN, o
 * código do fornecedor já ligado antes, ou o nome igual decidem a sugestão)
 * ou ser PULADO (uso e consumo, brinde). O FATOR converte a unidade do
 * fornecedor na sua: 1 caixa com 12 = fator 12.
 *
 * As três vias (tres-vias.js): a nota se casa com o pedido de compra aberto
 * do fornecedor, cada item mostra a divergência de quantidade e de preço, e
 * só ENTRA no estoque o que quem conferiu diz que chegou. O pedido anda para
 * "chegou parte" ou "recebido". O frete, o seguro e as outras despesas sem
 * rateio na nota (e o frete pago à parte) vão para o custo, proporcional ao
 * valor de cada item. O custo entra por aplicaEntradaDeCusto (custo.js).
 */
import { consulta, transacao } from '../banco.js';
import { chaveDoProduto, exibicao } from '../estoque.js';
import { cifra } from '../cifra.js';
import { aplicaEntradaDeCusto, custoDoMovimento } from '../custo.js';
import { normalizaDeposito, mexeNoDeposito } from '../deposito.js';
import { entraNoLote, limpaLote, dataDeValidade } from '../lote.js';
import { pedidosAbertosDoFornecedor, situacaoDepoisDaEntrada, transicaoValida } from '../reposicao.js';
import { precoSugerido, fatorSugerido, nomeLimpo } from './nota-xml.js';
import { despesasSemRateio, rateia, confereTresVias, somaRecebido, lotesDoItem } from './tres-vias.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const c4 = (v) => Math.round(Number(v ?? 0) * 10000) / 10000;
const q3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const numBr = (t) => Number(String(t ?? '').trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));

/** O fornecedor da nota: pelo CNPJ, senão pelo nome. */
async function fornecedorDaNota(c, casaId, emit, criar = false) {
  const doc = emit.cnpj || null;
  let f = doc ? (await c.query(`SELECT id, nome FROM fornecedor WHERE casa_id = $1 AND regexp_replace(COALESCE(documento, ''), '[^0-9]', '', 'g') = $2 LIMIT 1`, [casaId, doc])).rows[0] : null;
  const nome = (emit.fantasia || emit.nome || 'Fornecedor').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!f) f = (await c.query('SELECT id, nome FROM fornecedor WHERE casa_id = $1 AND lower(nome) = lower($2) LIMIT 1', [casaId, nome])).rows[0] ?? null;
  if (!f && criar) {
    f = (await c.query(
      `INSERT INTO fornecedor (casa_id, nome, documento, telefone, cidade, uf) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (casa_id, nome) DO UPDATE SET documento = COALESCE(fornecedor.documento, EXCLUDED.documento) RETURNING id, nome`,
      [casaId, nome, doc, emit.telefone ? String(emit.telefone).replace(/\D/g, '').slice(0, 15) || null : null, emit.cidade?.slice(0, 80) ?? null, /^[A-Z]{2}$/.test(emit.uf ?? '') ? emit.uf : null])).rows[0];
    f.novo = true;
  }
  return f;
}

/** O crédito que a empresa tem com o fornecedor (devoluções − o que já abateu). */
export async function saldoDoCredito(casaId, fornecedorId, c = null) {
  if (!fornecedorId) return 0;
  const sql = 'SELECT COALESCE(sum(valor), 0)::float AS s FROM fornecedor_credito WHERE casa_id = $1 AND fornecedor_id = $2';
  return cent((c ? await c.query(sql, [casaId, fornecedorId]) : await consulta(sql, [casaId, fornecedorId])).rows[0].s);
}

/**
 * O pedido que a nota atende: o escolhido na tela (se é aberto e deste
 * fornecedor) ou, sem escolha, o aberto mais antigo que tem algum dos produtos
 * da nota. `pedidoId` = 'nenhum' desliga.
 */
function escolhePedido(pedidos, produtoIds, pedidoId) {
  if (pedidoId === 'nenhum') return null;
  if (pedidoId) return pedidos.find((p) => p.id === pedidoId) ?? null;
  return pedidos.find((p) => (p.itens ?? []).some((i) => produtoIds.includes(i.produtoId))) ?? null;
}

/** O custo por unidade SUA de cada item: (custo real da nota + rateio) ÷ (quantidade × fator). Puro. */
function custosDaNota(nota, fatores, extras = 0) {
  const r = rateia(nota.itens.map((i) => ({ n: i.n, base: cent((i.bruto ?? 0) - (i.desconto ?? 0)) })), cent(despesasSemRateio(nota) + (Number(extras) || 0)));
  return Object.fromEntries(nota.itens.map((i) => {
    const q = q3(i.quantidade * (fatores[i.n] ?? 1));
    return [i.n, { rateio: r[i.n] ?? 0, quantidade: q, custo: q > 0 ? c4((i.custoTotal + (r[i.n] ?? 0)) / q) : 0 }];
  }));
}

/**
 * O que a tela mostra antes de importar: o fornecedor, se a nota já entrou,
 * se é desta empresa, a sugestão de cada item, os pedidos abertos do
 * fornecedor e a conferência das três vias com o pedido escolhido.
 */
export async function previaDaNota(casaId, nota, { pedidoId = null, despesasExtras = 0 } = {}) {
  const casa = (await consulta('SELECT cnpj FROM casa WHERE id = $1', [casaId])).rows[0];
  const ja = (await consulta('SELECT id, importada_em FROM nota_compra WHERE casa_id = $1 AND chave = $2', [casaId, nota.chave])).rows[0] ?? null;
  const forn = await fornecedorDaNota({ query: consulta }, casaId, nota.emitente, false);
  const mapa = forn ? new Map((await consulta('SELECT codigo, produto_id, fator::float AS fator FROM produto_fornecedor WHERE casa_id = $1 AND fornecedor_id = $2', [casaId, forn.id])).rows.map((x) => [x.codigo, x])) : new Map();
  const eans = nota.itens.map((i) => i.ean).filter(Boolean);
  const porEan = new Map(eans.length ? (await consulta('SELECT id, codigo_barras FROM produto WHERE casa_id = $1 AND codigo_barras = ANY($2)', [casaId, eans])).rows.map((p) => [p.codigo_barras, p.id]) : []);
  const chaves = nota.itens.map((i) => chaveDoProduto(i.nome));
  const porNome = new Map((await consulta('SELECT id, chave FROM produto WHERE casa_id = $1 AND chave = ANY($2)', [casaId, chaves])).rows.map((p) => [p.chave, p.id]));
  const produtos = (await consulta(`SELECT id, nome, preco::float AS preco, custo::float AS custo, estoque::float AS estoque, codigo_barras, controla_lote FROM produto WHERE casa_id = $1 AND ativo AND tipo = 'produto' ORDER BY nome LIMIT 3000`, [casaId])).rows;
  const itens = nota.itens.map((i) => {
    const m = i.codigo ? mapa.get(i.codigo) : null;
    const id = m?.produto_id ?? (i.ean && porEan.get(i.ean)) ?? porNome.get(chaveDoProduto(i.nome)) ?? null;
    const porque = m ? 'ligado na nota anterior deste fornecedor' : id && i.ean && porEan.get(i.ean) === id ? 'mesmo código de barras' : id ? 'mesmo nome' : null;
    // produto novo: o fator da embalagem ("CX C/12" = 12) e o preço da UNIDADE, não da caixa
    const fator = m?.fator ?? fatorSugerido(i);
    return { ...i, sugestao: id ? { acao: 'ligar', produtoId: id, fator, porque }
      : { acao: 'novo', fator, nome: nomeLimpo(i.nome), preco: precoSugerido(i.custoUnitario / fator), porqueFator: fator > 1 ? `a nota diz ${i.unidade} com ${fator}` : null } };
  });
  const destinoErrado = nota.destinatario && casa?.cnpj && nota.destinatario !== String(casa.cnpj).replace(/\D/g, '');
  // as três vias com a sugestão (tudo chegou): a tela mostra o que diverge do pedido
  const pedidos = forn ? await pedidosAbertosDoFornecedor(casaId, forn.id) : [];
  const pedido = escolhePedido(pedidos, itens.map((i) => i.sugestao.produtoId).filter(Boolean), pedidoId);
  const custos = custosDaNota(nota, Object.fromEntries(itens.map((i) => [i.n, i.sugestao.fator ?? 1])), despesasExtras);
  const conferencia = confereTresVias(itens.map((i) => ({ n: i.n, nome: i.nome, produtoId: i.sugestao.produtoId ?? null,
    quantidadeNota: custos[i.n].quantidade, recebido: custos[i.n].quantidade, custo: custos[i.n].custo })), pedido?.itens ?? null);
  return { ja, fornecedor: forn, itens, produtos, destinoErrado, pedidos, pedido, custos, conferencia, semRateio: despesasSemRateio(nota),
    credito: forn ? await saldoDoCredito(casaId, forn.id) : 0 };
}

/**
 * Confere as escolhas da tela. Pura. `escolhas[n]` = { acao, produtoId, nome,
 * preco, fator, recebido, lote, validade, custo }. `recebido` é na unidade da
 * NOTA (vazio = tudo o que a nota cobra); `custo` só chega aqui se a pessoa
 * pode mexer no custo (web.js).
 */
export function validaEscolhas(nota, escolhas) {
  const erros = [];
  const limpas = nota.itens.map((i) => {
    const e = escolhas?.[i.n] ?? {};
    const acao = ['novo', 'ligar', 'pular'].includes(e.acao) ? e.acao : 'novo';
    const fator = Math.round(Number(String(e.fator ?? '1').replace(',', '.')) * 1000) / 1000;
    if (acao !== 'pular' && !(fator > 0 && fator <= 10000)) erros.push(`Item ${i.n}: o fator (quantas unidades suas vêm em cada uma da nota) tem de ser um número maior que zero.`);
    if (acao === 'ligar' && !UUID.test(e.produtoId ?? '')) erros.push(`Item ${i.n} (${i.nome}): escolha o produto.`);
    const nome = String(e.nome ?? i.nome).replace(/\s+/g, ' ').trim().slice(0, 120);
    if (acao === 'novo' && nome.length < 2) erros.push(`Item ${i.n}: dê um nome ao produto.`);
    const preco = cent(String(e.preco ?? '').replace(/\./g, '').replace(',', '.'));
    if (acao === 'novo' && !(preco >= 0)) erros.push(`Item ${i.n}: preço de venda inválido.`);
    // o que chegou (na unidade da nota): só isso entra no estoque
    const rcTexto = String(e.recebido ?? '').trim();
    const recebido = rcTexto === '' ? i.quantidade : q3(numBr(rcTexto));
    if (acao !== 'pular' && !(recebido >= 0)) erros.push(`Item ${i.n}: diga quanto chegou (0 se não chegou nada).`);
    else if (acao !== 'pular' && recebido > i.quantidade + 0.0005) erros.push(`Item ${i.n}: chegou mais (${String(recebido).replace('.', ',')}) do que a nota cobra (${String(i.quantidade).replace('.', ',')}). Dê entrada no que a nota cobra e fale com o fornecedor sobre o resto.`);
    const lote = limpaLote(e.lote);
    const validade = dataDeValidade(e.validade);
    if (acao !== 'pular' && String(e.validade ?? '').trim() && !validade) erros.push(`Item ${i.n}: validade inválida. Use dia/mês/ano (ou mês/ano).`);
    const cuTexto = String(e.custo ?? '').trim();
    const custo = cuTexto === '' ? null : c4(numBr(cuTexto));
    if (acao !== 'pular' && custo !== null && !(custo >= 0)) erros.push(`Item ${i.n}: custo inválido.`);
    return { n: i.n, acao, produtoId: acao === 'ligar' ? e.produtoId : null, nome, preco: Number.isFinite(preco) ? preco : 0, fator: fator > 0 ? fator : 1,
      recebido: recebido >= 0 ? recebido : 0, lote: lote || null, validade, custo: custo >= 0 ? custo : null };
  });
  if (limpas.every((x) => x.acao === 'pular')) erros.push('Todos os itens estão marcados para pular: nada entraria no estoque.');
  return erros.length ? { ok: false, erros } : { ok: true, escolhas: limpas };
}

/**
 * Importa. `opcoes` = { pessoaId, hoje, contas: 'duplicatas'|'pago'|'vencimento'|'nao', vencimento,
 * limiteProdutos, pedidoId, despesasExtras, depositoId, sha256, usarCredito }.
 * Devolve { ok, id, novos, ligados, pulados, contas, fornecedor, divergencias, pedido } ou { erro } / { ja }.
 */
export async function importaNota(casaId, nota, escolhas, opcoes) {
  return transacao(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 40))', [casaId]);
    const ja = (await c.query('SELECT id FROM nota_compra WHERE casa_id = $1 AND chave = $2', [casaId, nota.chave])).rows[0];
    if (ja) return { ja: true, id: ja.id };
    const novosPedidos = escolhas.filter((e) => e.acao === 'novo').length;
    if (novosPedidos && Number.isFinite(opcoes.limiteProdutos)) {
      const tem = Number((await c.query(`SELECT count(*) FROM produto WHERE casa_id = $1 AND ativo`, [casaId])).rows[0].count);
      if (tem + novosPedidos > opcoes.limiteProdutos) return { erro: `Seu plano permite ${opcoes.limiteProdutos} produtos e você tem ${tem}: a nota criaria ${novosPedidos}. Ligue itens a produtos que já existem ou veja os planos.` };
    }
    const dep = await normalizaDeposito(c, casaId, opcoes.depositoId ?? null);
    if (dep.erro) return { erro: dep.erro };
    const forn = await fornecedorDaNota(c, casaId, nota.emitente, true);
    const total = cent(nota.totais.nota || nota.itens.reduce((s, i) => s + i.custoTotal, 0));
    const extras = cent(Math.max(0, Number(opcoes.despesasExtras) || 0));
    const custos = custosDaNota(nota, Object.fromEntries(escolhas.map((e) => [e.n, e.fator])), extras);
    const reg = (await c.query(
      `INSERT INTO nota_compra (casa_id, chave, numero, serie, emissao, fornecedor_id, valor, itens, pessoa_id, xml_sha256, despesas)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [casaId, nota.chave, nota.numero, nota.serie, nota.emissao, forn.id, total, nota.itens.length, opcoes.pessoaId ?? null, opcoes.sha256 ?? null, extras])).rows[0];
    const motivo = `NF-e nº ${nota.numero ?? '?'} — ${forn.nome}`.slice(0, 200);
    let novos = 0, ligados = 0, pulados = 0;
    const resumo = [], entrou = [];
    for (const i of nota.itens) {
      const e = escolhas.find((x) => x.n === i.n);
      if (!e || e.acao === 'pular') {
        pulados++;
        await c.query(`INSERT INTO nota_compra_item (casa_id, nota_compra_id, n, nome, quantidade_nota, custo_nota, rateio) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [casaId, reg.id, i.n, i.nome, i.quantidade, i.custoUnitario, custos[i.n]?.rateio ?? 0]);
        continue;
      }
      let p;
      if (e.acao === 'ligar') {
        p = (await c.query(`SELECT id, nome, codigo_barras, ncm, controla_lote FROM produto WHERE id = $1 AND casa_id = $2 AND tipo = 'produto' FOR UPDATE`, [e.produtoId, casaId])).rows[0];
        if (!p) throw Object.assign(new Error(`Item ${i.n}: o produto escolhido não existe mais.`), { amigavel: true });
        ligados++;
      } else {
        const chave = chaveDoProduto(e.nome);
        p = (await c.query('SELECT id, nome, codigo_barras, ncm, controla_lote FROM produto WHERE casa_id = $1 AND chave = $2 FOR UPDATE', [casaId, chave])).rows[0];
        if (p) ligados++;
        else {
          p = (await c.query(
            `INSERT INTO produto (casa_id, nome, chave, tipo, preco, custo, ncm, unidade) VALUES ($1, $2, $3, 'produto', $4, 0, $5, $6)
             RETURNING id, nome, codigo_barras, ncm, controla_lote`, [casaId, exibicao(e.nome), chave, e.preco, i.ncm, i.unidade])).rows[0];
          novos++;
        }
      }
      // o EAN da nota vira o código de barras (se o produto não tem e ninguém mais usa)
      if (i.ean && !p.codigo_barras) {
        const usado = (await c.query('SELECT 1 FROM produto WHERE casa_id = $1 AND codigo_barras = $2 AND id <> $3', [casaId, i.ean, p.id])).rowCount;
        if (!usado) await c.query('UPDATE produto SET codigo_barras = $3 WHERE id = $1 AND casa_id = $2', [p.id, casaId, i.ean]);
      }
      if (i.ncm && !p.ncm) await c.query('UPDATE produto SET ncm = $3 WHERE id = $1 AND casa_id = $2', [p.id, casaId, i.ncm]);
      const qNota = custos[i.n].quantidade;
      const recebido = q3(e.recebido * e.fator);
      // o custo é o da nota (com o rateio); quem pode mexer no custo pode corrigir (web.js)
      const custoUnit = e.custo !== null && e.custo !== undefined ? e.custo : (qNota > 0 ? custos[i.n].custo : null);
      let lotes = [];
      if (recebido > 0) {
        const up = await aplicaEntradaDeCusto(c, { casaId, produtoId: p.id, quantidade: recebido, custoUnitario: custoUnit });
        const mov = (await c.query(
          `INSERT INTO estoque_movimento (casa_id, produto_id, tipo, quantidade, saldo_depois, motivo, nota_compra_id, deposito_id, custo_unitario, custo_anterior, custo_medio)
           VALUES ($1, $2, 'entrada', $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
          [casaId, p.id, recebido, up.estoque, motivo, reg.id, dep.id, ...custoDoMovimento(up)])).rows[0];
        await mexeNoDeposito(c, casaId, p.id, dep.id, recebido);
        // lote e validade: o rastro da nota, ou o que a pessoa digitou; produto que controla lote sem lote fica "sem lote"
        lotes = lotesDoItem({ rastro: i.rastro ?? [], lote: e.lote, validade: e.validade, recebido, fator: e.fator });
        if (!lotes.length && p.controla_lote) lotes = [{ lote: 'sem lote', validade: null, quantidade: recebido }];
        if (lotes.length && !p.controla_lote) await c.query('UPDATE produto SET controla_lote = true WHERE id = $1', [p.id]);
        for (const l of lotes) await entraNoLote(c, { casaId, produtoId: p.id, depositoId: dep.id, lote: l.lote, validade: l.validade, quantidade: l.quantidade, movimentoId: mov.id, notaCompraId: reg.id });
      }
      if (i.codigo) {
        await c.query(
          `INSERT INTO produto_fornecedor (casa_id, fornecedor_id, codigo, produto_id, fator) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (casa_id, fornecedor_id, codigo) DO UPDATE SET produto_id = EXCLUDED.produto_id, fator = EXCLUDED.fator, atualizado_em = now()`,
          [casaId, forn.id, String(i.codigo).slice(0, 60), p.id, e.fator]);
      }
      entrou.push({ n: i.n, nome: p.nome, produtoId: p.id, quantidadeNota: qNota, recebido, custo: custoUnit ?? 0, rateio: custos[i.n].rateio, lotes });
      resumo.push({ nome: p.nome, quantidade: recebido, nota: qNota, custo: custoUnit === null ? null : cent(custoUnit), lotes });
    }

    // as três vias: o pedido aberto deste fornecedor que a nota atende
    const pedidos = await pedidosAbertosDoFornecedor(casaId, forn.id, c);
    const pedido = escolhePedido(pedidos, entrou.map((x) => x.produtoId), opcoes.pedidoId ?? null);
    if (opcoes.pedidoId && opcoes.pedidoId !== 'nenhum' && !pedido) throw Object.assign(new Error('O pedido escolhido não está aberto para este fornecedor.'), { amigavel: true });
    const tres = confereTresVias(entrou, pedido?.itens ?? null);
    for (const l of tres.itens) {
      await c.query(
        `INSERT INTO nota_compra_item (casa_id, nota_compra_id, n, produto_id, nome, quantidade_nota, quantidade_pedida, recebido, custo_nota, custo_pedido, rateio, lote, validade, divergencia)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [casaId, reg.id, l.n, l.produtoId, l.nome, l.quantidadeNota, l.pedida, l.recebido, c4(l.custo), l.custoPedido, l.rateio,
          l.lotes[0]?.lote ?? null, l.lotes[0]?.validade ?? null, l.divergencias.map((d) => d.texto).join('; ').slice(0, 500) || null]);
    }
    let pedidoFim = null;
    if (pedido) {
      const p = (await c.query('SELECT id, numero, situacao, itens FROM pedido_compra WHERE id = $1 FOR UPDATE', [pedido.id])).rows[0];
      const itens = somaRecebido(p.itens, entrou.map((x) => ({ produtoId: x.produtoId, quantidade: x.recebido })));
      const nova = situacaoDepoisDaEntrada(itens) ?? p.situacao;
      if (nova !== p.situacao && !transicaoValida(p.situacao, nova)) throw Object.assign(new Error(`O pedido nº ${p.numero} não pode receber mercadoria agora.`), { amigavel: true });
      await c.query(`UPDATE pedido_compra SET itens = $2, situacao = $3, nota_compra_id = $4, atualizado_em = now(), recebido_em = CASE WHEN $3 = 'recebido' THEN now() ELSE recebido_em END WHERE id = $1`,
        [p.id, JSON.stringify(itens), nova, reg.id]);
      pedidoFim = { id: p.id, numero: p.numero, situacao: nova };
    }
    await c.query('UPDATE nota_compra SET pedido_compra_id = $2, divergencias = $3 WHERE id = $1', [reg.id, pedido?.id ?? null, tres.total]);

    // contas a pagar (o crédito com o fornecedor, se a pessoa quis, abate das primeiras)
    let contas = 0;
    let abate = 0;
    if (opcoes.usarCredito && opcoes.contas !== 'nao') {
      abate = Math.min(await saldoDoCredito(casaId, forn.id, c), total);
      if (abate > 0) await c.query(`INSERT INTO fornecedor_credito (casa_id, fornecedor_id, valor, descricao, nota_compra_id, pessoa_id) VALUES ($1, $2, $3, $4, $5, $6)`,
        [casaId, forn.id, -abate, `Abatido na NF-e nº ${nota.numero ?? ''}`.trim().slice(0, 200), reg.id, opcoes.pessoaId ?? null]);
    }
    let resta = abate;
    const desc = cifra(`Mercadoria — NF-e nº ${nota.numero ?? ''} ${forn.nome}`.trim());
    const conta = async ({ valor, vencimento, pago, n = null, de = null }) => {
      const usa = Math.min(resta, valor);
      resta = cent(resta - usa);
      const v = cent(valor - usa);
      if (!(v > 0)) return;
      const carteira = (await c.query('SELECT id FROM carteira WHERE casa_id = $1 ORDER BY (papel IS NOT NULL), nome LIMIT 1', [casaId])).rows[0]?.id ?? null;
      await c.query(
        `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, fornecedor_id, carteira_id, valor_baixado,
                                parcela_n, parcela_total, baixado_em, descricao_cifrada, descricao_chave)
         VALUES ($1, 'saida', $2, $3, $4, $5, 'negocio', 'mercadoria', $6, $7, $8, $9, $10, $11, $12, $13)`,
        [casaId, v, nota.emissao ?? opcoes.hoje, vencimento, pago ? 'baixado' : 'pendente', forn.id, carteira, pago ? v : 0, n, de, pago ? vencimento : null, desc?.dado ?? null, desc?.versao ?? null]);
      contas++;
    };
    if (opcoes.contas === 'duplicatas' && nota.duplicatas.length) {
      for (const [k, d] of nota.duplicatas.entries()) await conta({ valor: cent(d.valor), vencimento: d.vencimento, pago: false, n: nota.duplicatas.length > 1 ? k + 1 : null, de: nota.duplicatas.length > 1 ? nota.duplicatas.length : null });
    } else if (opcoes.contas === 'pago') {
      await conta({ valor: total, vencimento: opcoes.hoje, pago: true });
    } else if (opcoes.contas === 'vencimento' || (opcoes.contas === 'duplicatas' && !nota.duplicatas.length)) {
      await conta({ valor: total, vencimento: /^\d{4}-\d{2}-\d{2}$/.test(opcoes.vencimento ?? '') ? opcoes.vencimento : opcoes.hoje, pago: false });
    }
    await c.query('UPDATE nota_compra SET contas = $2 WHERE id = $1', [reg.id, contas]);
    return { ok: true, id: reg.id, novos, ligados, pulados, contas, fornecedor: forn.nome, fornecedorNovo: !!forn.novo, total, resumo,
      divergencias: tres, pedido: pedidoFim, credito: abate, rateado: cent(despesasSemRateio(nota) + extras) };
  }).catch((e) => { if (e.amigavel) return { erro: e.message }; throw e; });
}

/** As últimas notas importadas. */
export async function notasImportadas(casaId, limite = 20) {
  return (await consulta(
    `SELECT n.id, n.numero, n.serie, n.emissao::text AS emissao, n.valor::float AS valor, n.itens, n.contas, n.importada_em, n.divergencias, f.nome AS fornecedor,
            pc.numero AS pedido
       FROM nota_compra n LEFT JOIN fornecedor f ON f.id = n.fornecedor_id LEFT JOIN pedido_compra pc ON pc.id = n.pedido_compra_id
      WHERE n.casa_id = $1 ORDER BY n.importada_em DESC LIMIT $2`, [casaId, limite])).rows;
}
