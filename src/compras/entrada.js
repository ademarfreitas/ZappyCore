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
 */
import { consulta, transacao } from '../banco.js';
import { chaveDoProduto, exibicao } from '../estoque.js';
import { cifra } from '../cifra.js';
import { precoSugerido, fatorSugerido, nomeLimpo } from './nota-xml.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

/**
 * O que a tela mostra antes de importar: o fornecedor, se a nota já entrou,
 * se é desta empresa, e a sugestão de cada item.
 */
export async function previaDaNota(casaId, nota) {
  const casa = (await consulta('SELECT cnpj FROM casa WHERE id = $1', [casaId])).rows[0];
  const ja = (await consulta('SELECT id, importada_em FROM nota_compra WHERE casa_id = $1 AND chave = $2', [casaId, nota.chave])).rows[0] ?? null;
  const forn = await fornecedorDaNota({ query: consulta }, casaId, nota.emitente, false);
  const mapa = forn ? new Map((await consulta('SELECT codigo, produto_id, fator::float AS fator FROM produto_fornecedor WHERE casa_id = $1 AND fornecedor_id = $2', [casaId, forn.id])).rows.map((x) => [x.codigo, x])) : new Map();
  const eans = nota.itens.map((i) => i.ean).filter(Boolean);
  const porEan = new Map(eans.length ? (await consulta('SELECT id, codigo_barras FROM produto WHERE casa_id = $1 AND codigo_barras = ANY($2)', [casaId, eans])).rows.map((p) => [p.codigo_barras, p.id]) : []);
  const chaves = nota.itens.map((i) => chaveDoProduto(i.nome));
  const porNome = new Map((await consulta('SELECT id, chave FROM produto WHERE casa_id = $1 AND chave = ANY($2)', [casaId, chaves])).rows.map((p) => [p.chave, p.id]));
  const produtos = (await consulta(`SELECT id, nome, preco::float AS preco, custo::float AS custo, estoque::float AS estoque, codigo_barras FROM produto WHERE casa_id = $1 AND ativo AND tipo = 'produto' ORDER BY nome LIMIT 3000`, [casaId])).rows;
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
  return { ja, fornecedor: forn, itens, produtos, destinoErrado };
}

/** Confere as escolhas da tela. Pura. `escolhas[n]` = { acao, produtoId, nome, preco, fator }. */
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
    return { n: i.n, acao, produtoId: acao === 'ligar' ? e.produtoId : null, nome, preco: Number.isFinite(preco) ? preco : 0, fator: fator > 0 ? fator : 1 };
  });
  if (limpas.every((x) => x.acao === 'pular')) erros.push('Todos os itens estão marcados para pular: nada entraria no estoque.');
  return erros.length ? { ok: false, erros } : { ok: true, escolhas: limpas };
}

/**
 * Importa. `opcoes` = { pessoaId, hoje, contas: 'duplicatas'|'pago'|'vencimento'|'nao', vencimento, limiteProdutos }.
 * Devolve { ok, id, novos, ligados, pulados, contas, fornecedor } ou { erro } / { ja }.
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
    const forn = await fornecedorDaNota(c, casaId, nota.emitente, true);
    const total = cent(nota.totais.nota || nota.itens.reduce((s, i) => s + i.custoTotal, 0));
    const reg = (await c.query(
      `INSERT INTO nota_compra (casa_id, chave, numero, serie, emissao, fornecedor_id, valor, itens, pessoa_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [casaId, nota.chave, nota.numero, nota.serie, nota.emissao, forn.id, total, nota.itens.length, opcoes.pessoaId ?? null])).rows[0];
    const motivo = `NF-e nº ${nota.numero ?? '?'} — ${forn.nome}`.slice(0, 200);
    let novos = 0, ligados = 0, pulados = 0;
    const resumo = [];
    for (const i of nota.itens) {
      const e = escolhas.find((x) => x.n === i.n);
      if (!e || e.acao === 'pular') { pulados++; continue; }
      let p;
      if (e.acao === 'ligar') {
        p = (await c.query(`SELECT id, nome, codigo_barras, ncm FROM produto WHERE id = $1 AND casa_id = $2 AND tipo = 'produto' FOR UPDATE`, [e.produtoId, casaId])).rows[0];
        if (!p) throw Object.assign(new Error(`Item ${i.n}: o produto escolhido não existe mais.`), { amigavel: true });
        ligados++;
      } else {
        const chave = chaveDoProduto(e.nome);
        p = (await c.query('SELECT id, nome, codigo_barras, ncm FROM produto WHERE casa_id = $1 AND chave = $2 FOR UPDATE', [casaId, chave])).rows[0];
        if (p) ligados++;
        else {
          p = (await c.query(
            `INSERT INTO produto (casa_id, nome, chave, tipo, preco, custo, ncm, unidade) VALUES ($1, $2, $3, 'produto', $4, 0, $5, $6)
             RETURNING id, nome, codigo_barras, ncm`, [casaId, exibicao(e.nome), chave, e.preco, i.ncm, i.unidade])).rows[0];
          novos++;
        }
      }
      // o EAN da nota vira o código de barras (se o produto não tem e ninguém mais usa)
      if (i.ean && !p.codigo_barras) {
        const usado = (await c.query('SELECT 1 FROM produto WHERE casa_id = $1 AND codigo_barras = $2 AND id <> $3', [casaId, i.ean, p.id])).rowCount;
        if (!usado) await c.query('UPDATE produto SET codigo_barras = $3 WHERE id = $1 AND casa_id = $2', [p.id, casaId, i.ean]);
      }
      if (i.ncm && !p.ncm) await c.query('UPDATE produto SET ncm = $3 WHERE id = $1 AND casa_id = $2', [p.id, casaId, i.ncm]);
      const quantidade = Math.round(i.quantidade * e.fator * 1000) / 1000;
      const custoUnit = quantidade > 0 ? Math.round((i.custoTotal / quantidade) * 100) / 100 : null;
      const up = (await c.query(
        `UPDATE produto SET estoque = estoque + $3, custo = COALESCE($4, custo), atualizado_em = now() WHERE id = $1 AND casa_id = $2 RETURNING estoque`,
        [p.id, casaId, quantidade, custoUnit])).rows[0];
      await c.query(
        `INSERT INTO estoque_movimento (casa_id, produto_id, tipo, quantidade, saldo_depois, motivo, nota_compra_id) VALUES ($1, $2, 'entrada', $3, $4, $5, $6)`,
        [casaId, p.id, quantidade, up.estoque, motivo, reg.id]);
      if (i.codigo) {
        await c.query(
          `INSERT INTO produto_fornecedor (casa_id, fornecedor_id, codigo, produto_id, fator) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (casa_id, fornecedor_id, codigo) DO UPDATE SET produto_id = EXCLUDED.produto_id, fator = EXCLUDED.fator, atualizado_em = now()`,
          [casaId, forn.id, String(i.codigo).slice(0, 60), p.id, e.fator]);
      }
      resumo.push({ nome: p.nome, quantidade, custo: custoUnit });
    }

    // contas a pagar
    let contas = 0;
    const desc = cifra(`Mercadoria — NF-e nº ${nota.numero ?? ''} ${forn.nome}`.trim());
    const conta = async ({ valor, vencimento, pago, n = null, de = null }) => {
      const carteira = (await c.query('SELECT id FROM carteira WHERE casa_id = $1 ORDER BY (papel IS NOT NULL), nome LIMIT 1', [casaId])).rows[0]?.id ?? null;
      await c.query(
        `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, fornecedor_id, carteira_id, valor_baixado,
                                parcela_n, parcela_total, baixado_em, descricao_cifrada, descricao_chave)
         VALUES ($1, 'saida', $2, $3, $4, $5, 'negocio', 'mercadoria', $6, $7, $8, $9, $10, $11, $12, $13)`,
        [casaId, valor, nota.emissao ?? opcoes.hoje, vencimento, pago ? 'baixado' : 'pendente', forn.id, carteira, pago ? valor : 0, n, de, pago ? vencimento : null, desc?.dado ?? null, desc?.versao ?? null]);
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
    return { ok: true, id: reg.id, novos, ligados, pulados, contas, fornecedor: forn.nome, fornecedorNovo: !!forn.novo, total, resumo };
  }).catch((e) => { if (e.amigavel) return { erro: e.message }; throw e; });
}

/** As últimas notas importadas. */
export async function notasImportadas(casaId, limite = 20) {
  return (await consulta(
    `SELECT n.id, n.numero, n.serie, n.emissao::text AS emissao, n.valor::float AS valor, n.itens, n.contas, n.importada_em, f.nome AS fornecedor
       FROM nota_compra n LEFT JOIN fornecedor f ON f.id = n.fornecedor_id WHERE n.casa_id = $1 ORDER BY n.importada_em DESC LIMIT $2`, [casaId, limite])).rows;
}
