/**
 * O custo do produto quando a mercadoria ENTRA (nota de compra, entrada pelo
 * WhatsApp, entrada na grade, transferência recebida, entrada com lote).
 *
 * Um lugar só de propósito: hoje o custo é o da última entrada (como sempre
 * foi); o custo médio ponderado vai entrar AQUI, sem mexer em quem chama.
 * Por isso a função soma a quantidade E ajusta o custo na mesma instrução —
 * o custo médio precisa do estoque de antes e do de depois juntos.
 *
 * Chamada DENTRO da transação de quem dá a entrada. `custoUnitario` null =
 * entrada sem custo informado: o custo do produto fica como está.
 * Devolve { estoque, custo } depois da entrada.
 */
export async function aplicaEntradaDeCusto(c, { casaId, produtoId, quantidade, custoUnitario = null }) {
  const cu = custoUnitario === null || custoUnitario === undefined || !Number.isFinite(Number(custoUnitario)) ? null : Math.round(Number(custoUnitario) * 100) / 100;
  const r = (await c.query(
    `UPDATE produto SET estoque = estoque + $3, custo = COALESCE($4::numeric, custo), atualizado_em = now()
      WHERE id = $1 AND casa_id = $2 RETURNING estoque::float AS estoque, custo::float AS custo`,
    [produtoId, casaId, quantidade, cu])).rows[0];
  return r ?? null;
}
