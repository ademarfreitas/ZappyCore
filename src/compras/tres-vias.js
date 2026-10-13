/**
 * Nota de compra × pedido de compra × recebimento: as três vias (pura, sem banco).
 *
 *   · o que o PEDIDO pediu (e ainda falta chegar dele),
 *   · o que a NOTA cobra (quantidade e custo),
 *   · o que de fato CHEGOU (quem confere a mercadoria diz) — só isso entra no estoque.
 *
 * Divergência de quantidade (a nota cobra diferente do pedido, ou chegou menos
 * que a nota) e de preço (o custo da nota é outro que o do pedido) aparecem
 * item a item, para o dono cobrar do fornecedor.
 *
 * O frete, o seguro e as outras despesas que a nota traz SÓ no total (sem
 * repartir nos itens), e o frete pago à parte (CT-e da transportadora), vão
 * para o custo dos itens proporcionalmente ao valor de cada um.
 */

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
const q3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
/** Diferença de preço que conta: mais de 1% e mais de 1 centavo. */
export const TOLERANCIA_PRECO = 0.01;

/**
 * O que a nota traz de frete + seguro + outras despesas no TOTAL e não
 * repartiu nos itens (o que já está no item já está no custo dele).
 */
export function despesasSemRateio(nota) {
  const t = nota.totais ?? {};
  const doTotal = cent((t.frete ?? 0) + (t.seguro ?? 0) + (t.outras ?? 0));
  const nosItens = cent((nota.itens ?? []).reduce((s, i) => s + (i.despesas ?? 0), 0));
  return Math.max(0, cent(doTotal - nosItens));
}

/**
 * Reparte `valor` entre os itens proporcionalmente à base de cada um (o valor
 * do item, já com desconto). Em centavos, sem perder nem sobrar: a diferença
 * do arredondamento fica no item de maior valor.
 * `itens`: [{ n, base }]. Devolve { [n]: centavos em reais }.
 */
export function rateia(itens, valor) {
  const v = cent(valor);
  const r = Object.fromEntries(itens.map((i) => [i.n, 0]));
  const total = itens.reduce((s, i) => s + Math.max(0, Number(i.base) || 0), 0);
  if (!(v > 0) || !itens.length) return r;
  if (!(total > 0)) { // sem valor nos itens: por igual
    for (const i of itens) r[i.n] = cent(v / itens.length);
  } else {
    for (const i of itens) r[i.n] = cent((v * Math.max(0, Number(i.base) || 0)) / total);
  }
  const sobra = cent(v - Object.values(r).reduce((s, x) => s + x, 0));
  if (sobra) {
    const maior = [...itens].sort((a, b) => (Number(b.base) || 0) - (Number(a.base) || 0))[0];
    r[maior.n] = cent(r[maior.n] + sobra);
  }
  return r;
}

/**
 * As três vias de cada item que entra (pura).
 * `itens`: [{ n, nome, produtoId, quantidadeNota, recebido, custo }] — já na
 * unidade da empresa (quantidade × fator) e com o custo unitário final.
 * `pedido`: [{ produtoId, nome, quantidade, recebido, custo }] (o jsonb do pedido) ou null.
 * Devolve { itens: [{ ...item, pedida, custoPedido, divergencias: [...] }], faltou: [...], total }.
 */
export function confereTresVias(itens, pedido = null) {
  const doPedido = new Map();
  for (const p of pedido ?? []) if (p.produtoId) doPedido.set(p.produtoId, p);
  const usados = new Set();
  const linhas = itens.map((i) => {
    const p = i.produtoId ? doPedido.get(i.produtoId) : null;
    const div = [];
    let pedida = null, custoPedido = null;
    if (pedido) {
      if (!p) div.push({ tipo: 'nao_pedido', texto: 'não estava no pedido' });
      else {
        usados.add(p.produtoId);
        pedida = q3(Math.max(0, Number(p.quantidade) - Number(p.recebido ?? 0)));
        custoPedido = Number(p.custo) || null;
        if (Math.abs(i.quantidadeNota - pedida) > 0.0005) div.push({ tipo: 'quantidade', texto: `pedido ${pedida}, a nota cobra ${q3(i.quantidadeNota)}` });
        if (custoPedido && Math.abs(i.custo - custoPedido) > Math.max(0.01, custoPedido * TOLERANCIA_PRECO)) div.push({ tipo: 'preco', texto: `pedido a ${cent(custoPedido)}, a nota sai a ${cent(i.custo)}` });
      }
    }
    if (i.recebido + 0.0005 < i.quantidadeNota) div.push({ tipo: 'faltou', texto: `a nota cobra ${q3(i.quantidadeNota)}, chegaram ${q3(i.recebido)}` });
    if (i.recebido > i.quantidadeNota + 0.0005) div.push({ tipo: 'sobrou', texto: `chegaram ${q3(i.recebido)}, a nota cobra ${q3(i.quantidadeNota)}` });
    return { ...i, pedida, custoPedido, divergencias: div };
  });
  const faltou = (pedido ?? []).filter((p) => p.produtoId && !usados.has(p.produtoId) && Number(p.quantidade) - Number(p.recebido ?? 0) > 0.0005)
    .map((p) => ({ produtoId: p.produtoId, nome: p.nome, falta: q3(Number(p.quantidade) - Number(p.recebido ?? 0)) }));
  return { itens: linhas, faltou, total: linhas.reduce((s, l) => s + l.divergencias.length, 0) + faltou.length };
}

/**
 * Soma o que chegou aos itens do pedido (pura): devolve os itens novos com
 * "recebido" atualizado. `chegou`: [{ produtoId, quantidade }].
 */
export function somaRecebido(itensPedido, chegou) {
  const por = new Map();
  for (const c of chegou) if (c.produtoId && c.quantidade > 0) por.set(c.produtoId, q3((por.get(c.produtoId) ?? 0) + c.quantidade));
  return (itensPedido ?? []).map((p) => {
    const q = por.get(p.produtoId);
    if (!q) return p;
    por.delete(p.produtoId); // o mesmo produto em duas linhas do pedido: soma na primeira
    return { ...p, recebido: q3(Number(p.recebido ?? 0) + q) };
  });
}

/**
 * Os lotes do item (pura): o que o rastro da nota diz, ou o que a pessoa
 * digitou, cortado no que chegou. `rastro` na unidade da nota; `fator` converte.
 */
export function lotesDoItem({ rastro = [], lote = null, validade = null, recebido, fator = 1 }) {
  if (lote) return [{ lote, validade, quantidade: q3(recebido) }];
  const r = [];
  let resta = q3(recebido);
  for (const l of rastro) {
    if (resta <= 0) break;
    const q = q3(Math.min(resta, (Number(l.quantidade) || 0) * fator || resta));
    r.push({ lote: l.lote, validade: l.validade ?? null, quantidade: q });
    resta = q3(resta - q);
  }
  if (resta > 0 && r.length) r[r.length - 1].quantidade = q3(r[r.length - 1].quantidade + resta);
  return r;
}
