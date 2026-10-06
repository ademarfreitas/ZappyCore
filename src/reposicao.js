/**
 * Reposição sugerida e pedido de compra (PROPOSTA-ESTRATEGICA, complementos).
 *
 * Sugestão por produto: giro dos últimos 60 dias × (prazo de entrega do
 * fornecedor + 30 dias de cobertura) + estoque mínimo − estoque atual.
 * Agrupa por fornecedor (o da última compra do produto) e vira um pedido de
 * compra numerado, que se manda ao fornecedor pelo WhatsApp/PDF e se confere
 * com a NF-e quando ela chega (quantidade e preço divergentes aparecem).
 */
import { consulta, transacao } from './banco.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const COBERTURA = 30;

/** A sugestão (pura) para um produto. */
export function sugere({ estoque, minimo = 0, vendido60, prazo = 7 }) {
  const porDia = vendido60 / 60;
  const precisa = porDia * (prazo + COBERTURA) + minimo - estoque;
  return { porDia: Math.round(porDia * 100) / 100, quantidade: Math.max(0, Math.ceil(precisa)), diasDeEstoque: porDia > 0 ? Math.floor(estoque / porDia) : null };
}

export async function sugestoes(casaId, hoje) {
  const r = (await consulta(
    `SELECT p.id, p.nome, p.estoque::float AS estoque, COALESCE(p.estoque_minimo, 0)::float AS minimo, p.custo::float AS custo,
            p.fornecedor_id, fo.nome AS fornecedor, COALESCE(fo.prazo_entrega_dias, 7) AS prazo,
            COALESCE((SELECT SUM(vi.quantidade) FROM venda_item vi JOIN venda v ON v.id = vi.venda_id
                       WHERE vi.produto_id = p.id AND v.status = 'confirmada' AND v.data >= $2::date - 60), 0)::float AS vendido60
       FROM produto p LEFT JOIN fornecedor fo ON fo.id = p.fornecedor_id
      WHERE p.casa_id = $1 AND p.tipo = 'produto' AND p.ativo`, [casaId, hoje])).rows;
  const linhas = r.map((p) => ({ ...p, ...sugere({ estoque: p.estoque, minimo: p.minimo, vendido60: p.vendido60, prazo: p.prazo }) }))
    .filter((p) => p.quantidade > 0).sort((a, b) => (a.diasDeEstoque ?? 999) - (b.diasDeEstoque ?? 999));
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

export async function mudaSituacao(casaId, id, situacao) {
  if (!['enviado', 'recebido', 'cancelado'].includes(situacao)) return { erro: 'Situação inválida.' };
  const col = situacao === 'enviado' ? ', enviado_em = now()' : situacao === 'recebido' ? ', recebido_em = now()' : '';
  const r = await consulta(`UPDATE pedido_compra SET situacao = $3${col} WHERE casa_id = $1 AND id = $2 RETURNING numero`, [casaId, id, situacao]);
  return r.rowCount ? { ok: true } : { erro: 'Pedido não encontrado.' };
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
