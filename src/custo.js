/**
 * O custo do produto quando a mercadoria ENTRA (nota de compra, entrada pelo
 * WhatsApp, entrada na grade, transferência recebida, entrada com lote).
 *
 * Um lugar só de propósito: todas as entradas usam a mesma regra, o CUSTO
 * MÉDIO PONDERADO MÓVEL com 4 casas (auditoria 07/10/2026, item 4 — antes era
 * o custo da última compra, com 2 casas, e a arruela de R$ 0,015 virava
 * R$ 0,02):
 *
 *   (saldo × custo médio + quantidade × custo da entrada) ÷ (saldo + quantidade)
 *
 * Saldo zerado ou negativo não pesa (não há mercadoria com aquele custo): o
 * custo passa a ser o da entrada. Entrada sem custo (devolução de cliente,
 * "chegaram 20" sem preço) não muda o custo médio.
 *
 * Chamada DENTRO da transação de quem dá a entrada (trava a linha do
 * produto). `custoUnitario` null = entrada sem custo informado. Devolve
 * { estoque, custo, custoAnterior, custoUnitario } depois da entrada: quem
 * grava a linha do kardex (estoque_movimento) põe os três custos nela
 * (custoDoMovimento) — desfazer a entrada volta o custo anterior.
 */
export const custo4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;

/** O custo médio depois de uma entrada. Pura (o teste chama direto). */
export function custoMedioDepois({ saldo, custo }, quantidade, custoUnitario) {
  if (!(Number(quantidade) > 0) || custoUnitario === null || custoUnitario === undefined || !(Number(custoUnitario) >= 0)) return custo4(custo);
  const base = Math.max(0, Number(saldo) || 0);
  if (base <= 0.0005) return custo4(custoUnitario);
  return custo4((base * Number(custo) + Number(quantidade) * Number(custoUnitario)) / (base + Number(quantidade)));
}

export async function aplicaEntradaDeCusto(c, { casaId, produtoId, quantidade, custoUnitario = null }) {
  const p = (await c.query('SELECT estoque::float AS estoque, custo::float AS custo FROM produto WHERE id = $1 AND casa_id = $2 FOR UPDATE', [produtoId, casaId])).rows[0];
  if (!p) return null;
  const temCusto = custoUnitario !== null && custoUnitario !== undefined && Number.isFinite(Number(custoUnitario)) && Number(custoUnitario) >= 0;
  const medio = temCusto ? custoMedioDepois({ saldo: p.estoque, custo: p.custo }, quantidade, custoUnitario) : custo4(p.custo);
  const r = (await c.query(
    `UPDATE produto SET estoque = estoque + $3, custo = $4, atualizado_em = now()
      WHERE id = $1 AND casa_id = $2 RETURNING estoque::float AS estoque, custo::float AS custo`,
    [produtoId, casaId, quantidade, medio])).rows[0];
  return { ...r, custoAnterior: custo4(p.custo), custoUnitario: temCusto ? custo4(custoUnitario) : custo4(p.custo) };
}

/**
 * A DEVOLUÇÃO AO FORNECEDOR é a entrada ao contrário: sai pelo custo pelo qual
 * entrou (o da nota), e o custo médio do que fica tira essa parte da conta:
 *
 *   (saldo × custo médio − quantidade × custo da saída) ÷ (saldo − quantidade)
 *
 * Quando não sobra nada (ou a conta daria negativa) o custo médio fica como
 * está. Saída sem custo próprio (venda, perda) sai pelo médio e não o muda.
 * Pura (o teste chama direto).
 */
export function custoMedioNaSaida({ saldo, custo }, quantidade, custoUnitario) {
  const q = Number(quantidade), base = Number(saldo) || 0;
  if (!(q > 0) || custoUnitario === null || custoUnitario === undefined || !(Number(custoUnitario) >= 0)) return custo4(custo);
  const fica = base - q;
  if (fica <= 0.0005) return custo4(custo);
  const novo = (base * Number(custo) - q * Number(custoUnitario)) / fica;
  return novo >= 0 ? custo4(novo) : custo4(custo);
}

/** A saída com custo próprio (devolução ao fornecedor). Mesma forma de aplicaEntradaDeCusto; `quantidade` positiva. */
export async function aplicaSaidaDeCusto(c, { casaId, produtoId, quantidade, custoUnitario = null }) {
  const p = (await c.query('SELECT estoque::float AS estoque, custo::float AS custo FROM produto WHERE id = $1 AND casa_id = $2 FOR UPDATE', [produtoId, casaId])).rows[0];
  if (!p) return null;
  const medio = custoMedioNaSaida({ saldo: p.estoque, custo: p.custo }, quantidade, custoUnitario);
  const r = (await c.query(
    `UPDATE produto SET estoque = estoque - $3, custo = $4, atualizado_em = now()
      WHERE id = $1 AND casa_id = $2 RETURNING estoque::float AS estoque, custo::float AS custo`,
    [produtoId, casaId, quantidade, medio])).rows[0];
  const temCusto = custoUnitario !== null && custoUnitario !== undefined && Number(custoUnitario) >= 0;
  return { ...r, custoAnterior: custo4(p.custo), custoUnitario: temCusto ? custo4(custoUnitario) : custo4(p.custo) };
}

/**
 * Os três custos da linha do kardex, na ordem das colunas
 * (custo_unitario, custo_anterior, custo_medio), a partir do que
 * aplicaEntradaDeCusto devolveu. A linha gravada sem eles (saída, ajuste,
 * transferência entre depósitos) recebe o custo médio vigente nos três pelo
 * gatilho da migração 060.
 */
export const custoDoMovimento = (e) => [e?.custoUnitario ?? null, e?.custoAnterior ?? null, e?.custo ?? null];
