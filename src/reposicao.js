/**
 * Reposição sugerida e pedido de compra (PROPOSTA-ESTRATEGICA, complementos).
 *
 * Sugestão por produto: giro dos últimos 60 dias × (prazo de entrega do
 * fornecedor + 30 dias de cobertura) + estoque mínimo − estoque atual − o que
 * JÁ ESTÁ A CAMINHO. A caminho = transferência de outra loja enviada e ainda
 * não recebida + o que falta chegar dos pedidos de compra abertos (rascunho,
 * enviado ou parcial). Sem isso a sugestão pedia de novo o que já foi pedido.
 * Agrupa por fornecedor (o da última compra do produto) e vira um pedido de
 * compra numerado, que se manda ao fornecedor pelo WhatsApp/PDF e se confere
 * com a NF-e quando ela chega (compras/tres-vias.js).
 *
 * O pedido anda só para a frente (TRANSICOES): rascunho → enviado → parcial →
 * recebido, e cancelado de qualquer um que ainda não chegou inteiro.
 */
import { consulta, transacao } from './banco.js';
import { chaveDoProduto } from './estoque.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const q3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
const COBERTURA = 30;

/**
 * As transições válidas do pedido de compra. "parcial → parcial" é a segunda
 * nota que ainda não completa o pedido. Recebido e cancelado são o fim.
 */
export const TRANSICOES = {
  rascunho: ['enviado', 'cancelado'],
  enviado: ['parcial', 'recebido', 'cancelado'],
  parcial: ['parcial', 'recebido', 'cancelado'],
  recebido: [],
  cancelado: [],
};
export const ABERTOS = ['rascunho', 'enviado', 'parcial'];
export const NOME_DA_SITUACAO = { rascunho: 'rascunho', enviado: 'enviado', parcial: 'chegou parte', recebido: 'recebido', cancelado: 'cancelado' };

/** Pode ir de `de` para `para`? Pura. */
export const transicaoValida = (de, para) => (TRANSICOES[de] ?? []).includes(para);

/** O que falta chegar de cada item do pedido (pedido − recebido, nunca negativo). Pura. */
export const faltaChegar = (item) => Math.max(0, q3(Number(item.quantidade) - Number(item.recebido ?? 0)));

/**
 * A situação depois de uma entrada (pura): tudo chegou → recebido; algo
 * chegou → parcial; nada → fica como está.
 */
export function situacaoDepoisDaEntrada(itens) {
  const chegou = itens.some((i) => Number(i.recebido ?? 0) > 0);
  if (!chegou) return null;
  return itens.every((i) => faltaChegar(i) <= 0) ? 'recebido' : 'parcial';
}

/** A sugestão (pura) para um produto. `chegando` = transferência a caminho + pedidos abertos. */
export function sugere({ estoque, minimo = 0, vendido60, prazo = 7, chegando = 0 }) {
  const porDia = vendido60 / 60;
  const precisa = porDia * (prazo + COBERTURA) + minimo - estoque - (Number(chegando) || 0);
  return { porDia: Math.round(porDia * 100) / 100, quantidade: Math.max(0, Math.ceil(precisa - 1e-9)), diasDeEstoque: porDia > 0 ? Math.floor(estoque / porDia) : null };
}

/**
 * O que já está a caminho de cada produto desta empresa: { [produtoId]: { transito, pedido } }.
 * Transferência: casa pelo código de barras ou pelo nome (como o recebimento faz).
 */
export async function aCaminho(casaId) {
  const [prods, transf, pedidos] = await Promise.all([
    consulta(`SELECT id, chave, codigo_barras FROM produto WHERE casa_id = $1 AND tipo = 'produto' AND ativo`, [casaId]),
    consulta(`SELECT i.nome, i.codigo_barras, i.quantidade::float AS quantidade FROM estoque_transferencia_item i JOIN estoque_transferencia t ON t.id = i.transferencia_id
               WHERE t.destino_id = $1 AND t.situacao = 'enviada'`, [casaId]),
    consulta(`SELECT itens FROM pedido_compra WHERE casa_id = $1 AND situacao = ANY($2)`, [casaId, ABERTOS]),
  ]);
  const porCodigo = new Map(), porChave = new Map();
  for (const p of prods.rows) { if (p.codigo_barras) porCodigo.set(p.codigo_barras, p.id); porChave.set(p.chave, p.id); }
  const r = {};
  const soma = (id, k, q) => { if (!id || !(q > 0)) return; (r[id] ??= { transito: 0, pedido: 0 })[k] = q3(r[id][k] + q); };
  for (const t of transf.rows) soma((t.codigo_barras && porCodigo.get(t.codigo_barras)) || porChave.get(chaveDoProduto(t.nome)), 'transito', t.quantidade);
  for (const p of pedidos.rows) for (const i of p.itens ?? []) soma(i.produtoId, 'pedido', faltaChegar(i));
  return r;
}

export async function sugestoes(casaId, hoje) {
  // CTE pré-agrega as vendas dos últimos 60 dias por produto numa única
  // passagem (antes era subconsulta correlacionada: uma varredura por produto).
  const [r, caminho] = await Promise.all([consulta(
    `WITH vendas60 AS (
        SELECT vi.produto_id, SUM(vi.quantidade) AS vendido
          FROM venda_item vi
          JOIN venda v ON v.id = vi.venda_id
         WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data >= $2::date - 60
           AND vi.produto_id IS NOT NULL
         GROUP BY vi.produto_id
     )
     SELECT p.id, p.nome, p.estoque::float AS estoque, COALESCE(p.estoque_minimo, 0)::float AS minimo, p.custo::float AS custo,
            p.fornecedor_id, fo.nome AS fornecedor, COALESCE(fo.prazo_entrega_dias, 7) AS prazo,
            COALESCE(s.vendido, 0)::float AS vendido60
       FROM produto p
       LEFT JOIN fornecedor fo ON fo.id = p.fornecedor_id
       LEFT JOIN vendas60 s ON s.produto_id = p.id
      WHERE p.casa_id = $1 AND p.tipo = 'produto' AND p.ativo`, [casaId, hoje]), aCaminho(casaId)]);
  const linhas = r.rows.map((p) => {
    const c = caminho[p.id] ?? { transito: 0, pedido: 0 };
    return { ...p, transito: c.transito, pedido: c.pedido, ...sugere({ estoque: p.estoque, minimo: p.minimo, vendido60: p.vendido60, prazo: p.prazo, chegando: c.transito + c.pedido }) };
  }).filter((p) => p.quantidade > 0).sort((a, b) => (a.diasDeEstoque ?? 999) - (b.diasDeEstoque ?? 999));
  const grupos = {};
  for (const l of linhas) {
    const k = l.fornecedor_id ?? 'sem';
    (grupos[k] ??= { fornecedorId: l.fornecedor_id, fornecedor: l.fornecedor ?? 'Sem fornecedor definido', itens: [], total: 0 }).itens.push(l);
    grupos[k].total = cent(grupos[k].total + l.quantidade * (l.custo ?? 0));
  }
  return { linhas, porFornecedor: Object.values(grupos) };
}

export async function criaPedido(casaId, { fornecedorId = null, itens }) {
  const lista = (itens ?? []).map((i) => ({ produtoId: i.produtoId, nome: String(i.nome ?? '').slice(0, 120), quantidade: Number(i.quantidade), custo: cent(i.custo) }))
    .filter((i) => i.quantidade > 0 && i.nome);
  if (!lista.length) return { erro: 'O pedido está vazio.' };
  return transacao(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`pedido:${casaId}`]);
    const numero = (await c.query('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM pedido_compra WHERE casa_id = $1', [casaId])).rows[0].n;
    const total = cent(lista.reduce((s, i) => s + i.quantidade * i.custo, 0));
    const r = (await c.query(`INSERT INTO pedido_compra (casa_id, numero, fornecedor_id, itens, total) VALUES ($1,$2,$3,$4,$5) RETURNING id, numero`,
      [casaId, numero, fornecedorId, JSON.stringify(lista), total])).rows[0];
    return { ok: true, ...r };
  });
}

export async function pedidosDaCasa(casaId, limite = 50) {
  return (await consulta(`SELECT pc.*, fo.nome AS fornecedor, fo.telefone AS fornecedor_tel FROM pedido_compra pc LEFT JOIN fornecedor fo ON fo.id = pc.fornecedor_id
    WHERE pc.casa_id = $1 ORDER BY pc.criado_em DESC LIMIT $2`, [casaId, limite])).rows;
}

export async function pedidoDaCasa(casaId, id) {
  return (await consulta(`SELECT pc.*, fo.nome AS fornecedor, fo.telefone AS fornecedor_tel FROM pedido_compra pc LEFT JOIN fornecedor fo ON fo.id = pc.fornecedor_id
    WHERE pc.casa_id = $1 AND pc.id = $2`, [casaId, id])).rows[0] ?? null;
}

/**
 * Muda a situação à mão (enviar, encerrar como recebido, cancelar). Só as
 * transições de TRANSICOES; "parcial" só a nota de compra põe.
 */
export async function mudaSituacao(casaId, id, situacao) {
  if (!['enviado', 'recebido', 'cancelado'].includes(situacao)) return { erro: 'Situação inválida.' };
  return transacao(async (c) => {
    const p = (await c.query('SELECT id, numero, situacao FROM pedido_compra WHERE casa_id = $1 AND id = $2 FOR UPDATE', [casaId, id])).rows[0];
    if (!p) return { erro: 'Pedido não encontrado.' };
    if (!transicaoValida(p.situacao, situacao)) return { erro: `O pedido nº ${p.numero} está ${NOME_DA_SITUACAO[p.situacao]}: não pode ir para ${NOME_DA_SITUACAO[situacao]}.` };
    const col = situacao === 'enviado' ? ', enviado_em = now()' : situacao === 'recebido' ? ', recebido_em = now()' : ', cancelado_em = now()';
    await c.query(`UPDATE pedido_compra SET situacao = $3, atualizado_em = now()${col} WHERE casa_id = $1 AND id = $2`, [casaId, id, situacao]);
    return { ok: true, numero: p.numero, situacao };
  });
}

/** Os pedidos abertos do fornecedor (os que uma nota dele pode atender), o mais antigo primeiro. */
export async function pedidosAbertosDoFornecedor(casaId, fornecedorId, c = null) {
  if (!fornecedorId) return [];
  const sql = `SELECT id, numero, situacao, itens, total::float AS total, criado_em FROM pedido_compra
                WHERE casa_id = $1 AND fornecedor_id = $2 AND situacao IN ('enviado', 'parcial') ORDER BY criado_em`;
  return (c ? await c.query(sql, [casaId, fornecedorId]) : await consulta(sql, [casaId, fornecedorId])).rows;
}

/** O texto do pedido para o fornecedor (WhatsApp). Pura. */
export function textoDoPedido(p, empresa = '') {
  const itens = (p.itens ?? []).map((i) => `• ${String(i.quantidade).replace('.', ',')} × ${i.nome}`).join('\n');
  return `Olá! Pedido de compra nº ${p.numero}${empresa ? ` — ${empresa}` : ''}:\n\n${itens}\n\nPode confirmar prazo e valores? Obrigado!`;
}

/**
 * Confere o pedido com a NF-e de compra que chegou: quantidade e custo de
 * cada item (pelo produto). Devolve as divergências. Pura sobre os itens.
 */
export function confereComNota(itensPedido, itensNota) {
  const nota = new Map(itensNota.filter((i) => i.produtoId).map((i) => [i.produtoId, i]));
  const div = [];
  for (const p of itensPedido) {
    const n = nota.get(p.produtoId);
    if (!n) { div.push({ nome: p.nome, tipo: 'faltou', pedido: p.quantidade, veio: 0 }); continue; }
    if (Math.abs(n.quantidade - p.quantidade) > 0.0001) div.push({ nome: p.nome, tipo: 'quantidade', pedido: p.quantidade, veio: n.quantidade });
    if (p.custo > 0 && n.custo > p.custo * 1.02) div.push({ nome: p.nome, tipo: 'preco', pedido: p.custo, veio: n.custo });
  }
  for (const n of itensNota) if (n.produtoId && !itensPedido.some((p) => p.produtoId === n.produtoId)) div.push({ nome: n.nome, tipo: 'nao_pedido', pedido: 0, veio: n.quantidade });
  return div;
}
