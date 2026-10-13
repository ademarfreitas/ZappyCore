/**
 * Estoque.
 *
 * Três regras:
 *   1. O produto é achado pelo NOME em qualquer forma: "camiseta", "Camisetas",
 *      "camisetas." são o mesmo. Plural em português não tem regra única, então
 *      a busca gera as formas prováveis de cada palavra (singular e plural) e
 *      procura qualquer uma — "pão"/"pães", "papel"/"papéis", "bombom"/"bombons".
 *   2. Venda de produto cadastrado baixa o estoque na MESMA transação da venda.
 *      Não existe venda gravada com estoque sem baixar, nem o contrário.
 *   3. Estoque pode ficar negativo. Se o dono vendeu, a mercadoria saiu — o
 *      registro é que estava errado. Recusar a venda perderia o dinheiro;
 *      o certo é gravar e avisar para ele conferir.
 *
 * Entrada de estoque NÃO lança gasto: o pagamento pode já ter sido lançado
 * ("paguei 1000 de mercadoria") e somar de novo contaria duas vezes. Quem
 * manda "comprei 50 camisetas a 20 cada" faz as duas coisas numa frase.
 */
import { consulta, transacao } from './banco.js';
import { saldoNoDeposito, mexeNoDeposito, temDepositos } from './deposito.js';
import { consomeLotes } from './lote.js';
import { aplicaEntradaDeCusto, custoDoMovimento, custo4, custoMedioDepois } from './custo.js';

const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const limpa = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
const cent = (v) => Math.round(Number(v) * 100) / 100;
const qtd3 = (v) => Math.round(Number(v) * 1000) / 1000;

/** A forma guardada: minúsculas, sem acento, sem pontuação nas pontas. */
export function chaveDoProduto(nome) {
  return limpa(semAcento(nome).toLowerCase().replace(/[.,;:!?"']/g, ' '));
}

/** Formas prováveis de uma palavra, no singular e no plural. */
function formas(w) {
  const f = new Set([w]);
  if (w.length <= 2 || /^\d/.test(w)) return [...f];
  // do plural para o singular
  if (/(oes|aes|aos)$/.test(w)) f.add(w.slice(0, -3) + 'ao');
  if (w.endsWith('ais')) f.add(w.slice(0, -3) + 'al');
  if (w.endsWith('eis')) f.add(w.slice(0, -3) + 'el');
  if (w.endsWith('ois')) f.add(w.slice(0, -3) + 'ol');
  if (w.endsWith('uis')) f.add(w.slice(0, -3) + 'ul');
  if (w.endsWith('ns')) f.add(w.slice(0, -2) + 'm');
  if (w.endsWith('es')) f.add(w.slice(0, -2));
  if (w.endsWith('s')) f.add(w.slice(0, -1));
  // do singular para o plural
  f.add(w + 's');
  if (/[rzs]$/.test(w)) f.add(w + 'es');
  if (w.endsWith('ao')) { f.add(w.slice(0, -2) + 'oes'); f.add(w.slice(0, -2) + 'aes'); }
  if (w.endsWith('al')) f.add(w.slice(0, -2) + 'ais');
  if (w.endsWith('el')) f.add(w.slice(0, -2) + 'eis');
  if (w.endsWith('ol')) f.add(w.slice(0, -2) + 'ois');
  if (w.endsWith('m')) f.add(w.slice(0, -1) + 'ns');
  return [...f];
}

/** Todas as chaves que podem ser o mesmo produto. Palavras de ligação ficam como estão. */
export function chavesPossiveis(nome) {
  const palavras = chaveDoProduto(nome).split(' ').filter(Boolean);
  if (!palavras.length) return [];
  let combinacoes = [''];
  for (const p of palavras) {
    const opcoes = ['de', 'da', 'do', 'com', 'sem', 'e'].includes(p) ? [p] : formas(p);
    const prox = [];
    for (const c of combinacoes) for (const o of opcoes) prox.push(c ? `${c} ${o}` : o);
    combinacoes = prox.slice(0, 400);
  }
  return combinacoes;
}

/** Nome para mostrar: com a primeira letra maiúscula, do jeito que o dono escreveu. */
export const exibicao = (nome) => {
  const n = limpa(nome).replace(/[.,;:!?]+$/, '');
  return n.charAt(0).toUpperCase() + n.slice(1);
};

const exec = (c) => (c ? (sql, p) => c.query(sql, p) : consulta);

export async function achaProduto(casaId, nome, c = null) {
  const chaves = chavesPossiveis(nome);
  if (!chaves.length) return null;
  const r = await exec(c)(
    `SELECT id, nome, chave, tipo, preco, custo, estoque, estoque_minimo, controla_lote
       FROM produto WHERE casa_id = $1 AND ativo AND chave = ANY($2)
      ORDER BY (chave = $3) DESC LIMIT 1`,
    [casaId, chaves, chaveDoProduto(nome)],
  );
  return r.rows[0] ? normaliza(r.rows[0]) : null;
}

/**
 * Os produtos que o nome dito PODE ser: o exato, se houver; senão, os que
 * começam com ele ("camisetas" → Camiseta preta, Camiseta branca).
 *
 * Um só: é ele. Vários: quem chama pergunta qual — gravar a venda como item
 * solto deixava o estoque das duas camisetas parado e a venda fora da margem.
 * Nenhum: item livre, como sempre foi (nem toda venda é de produto).
 */
export async function candidatosDeProduto(casaId, nome, c = null) {
  const exato = await achaProduto(casaId, nome, c);
  if (exato) return [exato];
  const chaves = chavesPossiveis(nome);
  if (!chaves.length) return [];
  const r = await exec(c)(
    `SELECT id, nome, chave, tipo, preco, custo, estoque, estoque_minimo
       FROM produto WHERE casa_id = $1 AND ativo AND chave LIKE ANY($2::text[])
      ORDER BY nome LIMIT 10`,
    [casaId, chaves.map((k) => `${k.replace(/[%_]/g, '')} %`)],
  );
  return r.rows.map(normaliza);
}

function normaliza(p) {
  return {
    id: p.id, nome: p.nome, tipo: p.tipo,
    preco: Number(p.preco), custo: Number(p.custo),
    estoque: Number(p.estoque),
    minimo: p.estoque_minimo === null ? null : Number(p.estoque_minimo),
    controlaLote: !!p.controla_lote,
  };
}

/** Cadastra ou atualiza. Só muda o que foi informado. */
export async function cadastraProduto(casaId, { nome, preco = null, custo = null, minimo = null, tipo = 'produto' }, fora = null) {
  // `fora`: a transação de quem chamou (a importação grava tudo numa só)
  const faz = async (c) => {
    const existe = await achaProduto(casaId, nome, c);
    if (existe) {
      const r = await c.query(
        `UPDATE produto SET
            preco = COALESCE($2, preco), custo = COALESCE($3, custo),
            estoque_minimo = CASE WHEN tipo = 'produto' THEN COALESCE($4, estoque_minimo) END,
            atualizado_em = now()
          WHERE id = $1
          RETURNING id, nome, chave, tipo, preco, custo, estoque, estoque_minimo`,
        [existe.id, preco, custo, minimo],
      );
      return { novo: false, produto: normaliza(r.rows[0]) };
    }
    const r = await c.query(
      `INSERT INTO produto (casa_id, nome, chave, tipo, preco, custo, estoque_minimo)
       VALUES ($1, $2, $3, $4, COALESCE($5::numeric, 0), COALESCE($6::numeric, 0), $7::numeric)
       RETURNING id, nome, chave, tipo, preco, custo, estoque, estoque_minimo`,
      [casaId, exibicao(nome), chaveDoProduto(nome), tipo, preco, custo, tipo === 'produto' ? minimo : null],
    );
    return { novo: true, produto: normaliza(r.rows[0]) };
  };
  return fora ? faz(fora) : transacao(faz);
}

// ------------------------------------------------- custo médio e kardex

// o custo médio ponderado (4 casas) mora em custo.js: toda entrada usa a mesma regra
export { custo4, custoMedioDepois } from './custo.js';

/**
 * Mexe no saldo e no custo de um produto e grava a linha do kardex (custo da
 * unidade, custo médio antes e depois), com a regra de custo.js. Dentro da
 * transação de quem chama. Usada pela contagem; as outras entradas chamam
 * aplicaEntradaDeCusto direto (custo.js), por causa dos depósitos e lotes.
 *
 * `quantidade`: positiva entra, negativa sai; com `absoluto` (contagem), é o
 * saldo conferido. `custoUnitario`: só na entrada com custo; sem ele, entra e
 * sai pelo custo médio. Devolve null se o produto não é desta empresa.
 */
export async function movimentaEstoque(c, casaId, produtoId, { tipo, quantidade, custoUnitario = null, motivo = null, vendaId = null, notaCompraId = null, absoluto = false, depositoId = null }) {
  const p = (await c.query('SELECT estoque::float AS estoque, custo::float AS custo FROM produto WHERE id = $1 AND casa_id = $2 FOR UPDATE', [produtoId, casaId])).rows[0];
  if (!p) return null;
  const q = qtd3(quantidade);
  const delta = absoluto ? qtd3(q - p.estoque) : q;
  const comCusto = delta > 0 && custoUnitario !== null && custoUnitario !== undefined && Number(custoUnitario) >= 0;
  const medio = comCusto ? custoMedioDepois({ saldo: p.estoque, custo: p.custo }, delta, custoUnitario) : custo4(p.custo);
  const unitario = comCusto ? custo4(custoUnitario) : custo4(p.custo);
  const up = (await c.query(
    `UPDATE produto SET estoque = ${absoluto ? '$2::numeric' : 'estoque + $2::numeric'}, custo = $3, atualizado_em = now()
      WHERE id = $1 RETURNING estoque::float AS estoque`, [produtoId, q, medio])).rows[0];
  const mov = (await c.query(
    `INSERT INTO estoque_movimento (casa_id, produto_id, tipo, quantidade, saldo_depois, venda_id, motivo, nota_compra_id, custo_unitario, custo_anterior, custo_medio, deposito_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
    [casaId, produtoId, tipo, q, up.estoque, vendaId, motivo ? String(motivo).slice(0, 200) : null, notaCompraId, unitario, custo4(p.custo), medio, depositoId])).rows[0];
  return { id: mov.id, saldo: up.estoque, antes: p.estoque, custo: medio, custoAnterior: custo4(p.custo), custoUnitario: unitario };
}

/**
 * O kardex de um produto: cada movimento com a quantidade, o custo da
 * unidade, o saldo e o valor do estoque depois dele (saldo × custo médio).
 */
export async function kardex(casaId, produtoId, { limite = 200 } = {}) {
  const p = (await consulta(
    `SELECT id, nome, estoque::float AS estoque, custo::float AS custo FROM produto WHERE id = $1 AND casa_id = $2`, [produtoId, casaId])).rows[0];
  if (!p) return null;
  const linhas = (await consulta(
    `SELECT criado_em, tipo, quantidade::float AS quantidade, saldo_depois::float AS saldo, motivo,
            custo_unitario::float AS custo_unitario, custo_anterior::float AS custo_anterior, custo_medio::float AS custo_medio
       FROM estoque_movimento WHERE casa_id = $1 AND produto_id = $2
      ORDER BY criado_em DESC, id DESC LIMIT $3`, [casaId, produtoId, limite])).rows
    .map((l) => ({
      ...l,
      // na contagem a quantidade gravada é o saldo conferido; o kardex mostra a diferença
      movimento: l.tipo === 'contagem' ? null : l.quantidade,
      valorMovimento: l.tipo === 'contagem' ? null : cent(l.quantidade * (l.custo_unitario ?? 0)),
      valorEstoque: cent(Math.max(0, l.saldo ?? 0) * (l.custo_medio ?? 0)),
    }));
  return { produto: { ...p, valor: cent(Math.max(0, p.estoque) * p.custo) }, linhas };
}

/**
 * Soma ao estoque. Produto que não existe é criado — quem manda "chegaram 50
 * camisetas" está dizendo que camiseta é produto dele.
 * O custo informado entra no CUSTO MÉDIO (não substitui: 10 a R$ 2 com 10 a
 * R$ 4 dão R$ 3). Sem custo, o custo médio não muda.
 */
export async function entradaDeEstoque(casaId, { produto: nome, quantidade, custoUnitario = null, motivo = 'entrada' }, c = null) {
  const faz = async (c) => {
    let p = await achaProduto(casaId, nome, c);
    let criado = false;
    if (!p) {
      const r = await c.query(
        `INSERT INTO produto (casa_id, nome, chave, tipo, custo)
         VALUES ($1, $2, $3, 'produto', 0)
         RETURNING id, nome, chave, tipo, preco, custo, estoque, estoque_minimo`,
        [casaId, exibicao(nome), chaveDoProduto(nome)]);
      p = normaliza(r.rows[0]);
      criado = true;
    }
    if (p.tipo !== 'produto') return { servico: true, produto: p };
    // o custo da entrada passa por um lugar só (custo.js: custo médio, 4 casas)
    const r = await aplicaEntradaDeCusto(c, { casaId, produtoId: p.id, quantidade, custoUnitario });
    const saldo = Number(r.estoque);
    await c.query(
      `INSERT INTO estoque_movimento (casa_id, produto_id, tipo, quantidade, saldo_depois, motivo, custo_unitario, custo_anterior, custo_medio)
       VALUES ($1, $2, 'entrada', $3, $4, $5, $6, $7, $8)`,
      [casaId, p.id, quantidade, saldo, motivo, ...custoDoMovimento(r)]);
    return { criado, produto: { ...p, estoque: saldo, custo: Number(r.custo) }, quantidade: qtd3(quantidade), custoDaEntrada: r.custoUnitario, custoAnterior: r.custoAnterior };
  };
  return c ? faz(c) : transacao(faz);
}

/** "contei 42 camisetas": o estoque passa a ser 42, e a diferença fica registrada (pelo custo médio). */
export async function contagemDeEstoque(casaId, { produto: nome, quantidade, motivo = 'contagem' }, fora = null) {
  const faz = async (c) => {
    const p = await achaProduto(casaId, nome, c);
    if (!p) return { naoExiste: true, nome };
    if (p.tipo !== 'produto') return { servico: true, produto: p };
    const m = await movimentaEstoque(c, casaId, p.id, { tipo: 'contagem', quantidade, absoluto: true, motivo: String(motivo ?? 'contagem').slice(0, 80) });
    return { produto: { ...p, estoque: Number(quantidade) }, antes: Number(m.antes), diferenca: qtd3(quantidade - Number(m.antes)) };
  };
  return fora ? faz(fora) : transacao(faz);
}

export async function defineMinimo(casaId, { produto: nome, quantidade }) {
  const p = await achaProduto(casaId, nome);
  if (!p) return { naoExiste: true, nome };
  if (p.tipo !== 'produto') return { servico: true, produto: p };
  await consulta('UPDATE produto SET estoque_minimo = $2, atualizado_em = now() WHERE id = $1', [p.id, quantidade]);
  return { produto: { ...p, minimo: Number(quantidade) } };
}

/**
 * Venda maior que o estoque. Lançada DENTRO da transação da venda, que então
 * volta inteira: nem venda, nem parcela, nem baixa ficam gravadas pela metade.
 */
export class EstoqueInsuficiente extends Error {
  constructor(produto, estoque, quantidade) {
    super(`estoque insuficiente de ${produto.nome}`);
    this.produto = produto; this.estoque = estoque; this.quantidade = quantidade;
  }
}

/**
 * Chamada DENTRO da transação da venda. Devolve null quando o produto não
 * está cadastrado — aí a venda segue normal, sem estoque, como sempre foi.
 *
 * Produto com estoque: a venda só passa se o estoque cobre a quantidade. Com
 * estoque negativo, o valor parado, a reposição e o "o que mais vende" mentem
 * — o dono registra a entrada ("chegaram 20") ou a contagem antes de vender.
 * A linha do produto fica travada até o fim da transação: duas vendas ao
 * mesmo tempo não conseguem, juntas, passar do que tem.
 *
 * `produtoId`: quem já sabe QUAL produto é (o PDV, o orçamento) baixa por ele.
 * Pelo nome, "Camiseta M Preta" podia cair noutro produto de nome parecido.
 * `depositoId`: o depósito do caixa (deposito.js). Com depósitos, a venda
 * confere o saldo DELE, não o da empresa toda. Produto que controla lote
 * consome o que vence primeiro (lote.js).
 */
export async function baixaNaVenda(c, casaId, { produto: nome, produtoId = null, quantidade, vendaId, depositoId = null, hoje = null, permiteNegativo = false }) {
  if ((!nome && !produtoId) || !quantidade) return null;
  const p = produtoId ? await produtoPorId(casaId, produtoId, c) : await achaProduto(casaId, nome, c);
  if (!p) return null;
  if (p.tipo !== 'produto') return { produto: p, servico: true };
  // sai pelo custo médio do momento, lido com a linha travada: é ele que a venda grava no item (o CMV)
  const trava = (await c.query('SELECT estoque::float AS estoque, custo::float AS custo FROM produto WHERE id = $1 FOR UPDATE', [p.id])).rows[0];
  const tem = trava.estoque;
  // venda feita sem internet já saiu da loja: grava e deixa o negativo à mostra (avisoDeEstoque)
  if (!permiteNegativo && tem - Number(quantidade) < -0.0005) throw new EstoqueInsuficiente(p, tem, Number(quantidade));
  if (!permiteNegativo && (depositoId || await temDepositos(c, casaId))) {
    const noDeposito = await saldoNoDeposito(c, casaId, p.id, depositoId, tem);
    if (noDeposito - Number(quantidade) < -0.0005) throw new EstoqueInsuficiente(p, noDeposito, Number(quantidade));
  }
  const r = await c.query(
    'UPDATE produto SET estoque = estoque - $2, atualizado_em = now() WHERE id = $1 RETURNING estoque',
    [p.id, quantidade]);
  const saldo = Number(r.rows[0].estoque);
  const mov = (await c.query(
    `INSERT INTO estoque_movimento (casa_id, produto_id, tipo, quantidade, saldo_depois, venda_id, motivo, deposito_id)
     VALUES ($1, $2, 'saida', $3, $4, $5, 'venda', $6) RETURNING id`,
    [casaId, p.id, -quantidade, saldo, vendaId, depositoId])).rows[0];
  await mexeNoDeposito(c, casaId, p.id, depositoId, -quantidade);
  const lotes = p.controlaLote ? await consomeLotes(c, { casaId, produtoId: p.id, depositoId, quantidade, movimentoId: mov.id, vendaId, hoje }) : null;
  return {
    produto: { ...p, estoque: saldo, custo: custo4(trava.custo) },
    restante: saldo,
    negativo: saldo < 0,
    baixo: p.minimo !== null && saldo <= p.minimo,
    lotes,
  };
}

/** O produto pelo id (da empresa, ativo ou não: a venda do PDV já o escolheu). */
export async function produtoPorId(casaId, id, c = null) {
  const r = await exec(c)(
    'SELECT id, nome, chave, tipo, preco, custo, estoque, estoque_minimo, controla_lote FROM produto WHERE id = $1 AND casa_id = $2', [id, casaId]);
  return r.rows[0] ? normaliza(r.rows[0]) : null;
}

/** Frase curta sobre o estoque depois de uma venda, para a confirmação. */
export function avisoDeEstoque(b) {
  if (!b || b.servico) return '';
  const n = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  const nome = b.produto.nome.toLowerCase();
  if (b.negativo) {
    return `⚠️ O estoque de ${nome} ficou em ${n(b.restante)}. Vendeu mais do que eu tinha anotado — confere e me manda "contei X ${nome}".`;
  }
  if (b.restante === 0) return `Acabou o estoque de ${nome}.`;
  if (b.baixo) return `⚠️ Restam ${n(b.restante)} de ${nome} — abaixo do mínimo de ${n(b.produto.minimo)}. Hora de repor.`;
  return `Restam ${n(b.restante)} de ${nome} no estoque.`;
}

export { cent };
