/**
 * O número da venda nunca volta. Venda desfeita/cancelada some da tabela, e o
 * próximo número era MAX(numero) + 1 — a venda nova herdava o número da que foi
 * apagada (recibo, nota e conversa com o cliente apontando para outra venda).
 * Agora o maior número que já existiu fica em casa.venda_numero_max (migração
 * 071), gravado por quem apaga, e o próximo é o maior dos dois + 1.
 *
 * Quem chama já segura a trava da casa (pg_advisory_xact_lock … 0).
 */
export async function proximoNumeroDeVenda(c, casaId) {
  return Number((await c.query(
    `SELECT GREATEST(COALESCE((SELECT MAX(numero) FROM venda WHERE casa_id = $1), 0),
                     COALESCE((SELECT venda_numero_max FROM casa WHERE id = $1), 0)) + 1 AS n`, [casaId])).rows[0].n);
}

/** Antes de apagar vendas: guarda o maior número delas, para não ser reaproveitado. */
export async function guardaNumerosApagados(c, casaId, vendaIds) {
  if (!vendaIds?.length) return;
  await c.query(
    `UPDATE casa SET venda_numero_max = GREATEST(COALESCE(venda_numero_max, 0),
            COALESCE((SELECT MAX(numero) FROM venda WHERE casa_id = $1 AND id = ANY($2::uuid[])), 0))
      WHERE id = $1`, [casaId, vendaIds]);
}
