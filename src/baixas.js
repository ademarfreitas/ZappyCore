/**
 * Livro de pagamentos (movimento_baixa, migração 058): uma linha por pagamento.
 *
 * Antes, pagar uma conta era só somar em movimento.valor_baixado e trocar
 * baixado_em pela data de hoje. Pagamento em duas vezes, em meses diferentes,
 * virava um pagamento só no mês do último — o extrato de setembro perdia os
 * 400 e o de outubro ganhava 1000, e a comissão de outubro saía sobre os 1000.
 *
 * Agora todo pagamento passa por aqui e grava a linha dele, com a data, o meio
 * e a operação do Histórico. valor_baixado e baixado_em continuam no movimento
 * (o total pago e o dia do último pagamento), porque metade do sistema lê
 * "quanto falta" deles — e esta função os mantém iguais ao livro.
 *
 * Caminho que só mexe em valor_baixado (PDV, maquininha, scripts) não fica
 * fora: o gatilho da migração 058 grava a diferença sozinho. Aqui é o caminho
 * completo, com operação e meio.
 */

/**
 * Registra um pagamento de `valor` na conta `movimentoId`, no dia `data`.
 * Dentro da transação `c`. Devolve o total pago da conta depois dele.
 */
export async function registraBaixa(c, { casaId, movimentoId, valor, data, operacaoId = null, meio = null, carteiraId = null }) {
  // a linha do livro vem ANTES: quando o movimento muda, o gatilho já acha a soma certa e não duplica
  await c.query(
    `INSERT INTO movimento_baixa (movimento_id, casa_id, valor, data, carteira_id, meio, operacao_id)
     SELECT id, casa_id, $3, COALESCE($4::date, current_date), COALESCE($5::uuid, carteira_id), $6, $7
       FROM movimento WHERE id = $1 AND casa_id = $2`,
    [movimentoId, casaId, valor, data, carteiraId, meio, operacaoId]);
  const r = await c.query(
    `UPDATE movimento SET valor_baixado = valor_baixado + $3,
        situacao = CASE WHEN valor_baixado + $3 >= valor THEN 'baixado' ELSE 'pendente' END,
        baixado_em = (SELECT max(data) FROM movimento_baixa WHERE movimento_id = $1)
      WHERE id = $1 AND casa_id = $2 RETURNING valor_baixado`,
    [movimentoId, casaId, valor]);
  return Number(r.rows[0]?.valor_baixado ?? 0);
}

/**
 * Deixa valor_baixado, baixado_em e a situação iguais ao que o livro diz.
 * Para depois de apagar linhas do livro (desfazer um pagamento).
 */
export async function sincronizaComLivro(c, movimentoIds) {
  if (!movimentoIds?.length) return;
  await c.query(
    `UPDATE movimento m SET valor_baixado = s.pago, baixado_em = s.ultimo,
        situacao = CASE WHEN s.pago >= m.valor THEN 'baixado' ELSE 'pendente' END
       FROM (SELECT x.id, COALESCE(sum(b.valor), 0) AS pago, max(b.data) AS ultimo
               FROM unnest($1::uuid[]) AS x(id) LEFT JOIN movimento_baixa b ON b.movimento_id = x.id
              GROUP BY x.id) s
      WHERE m.id = s.id`, [movimentoIds]);
}

/**
 * Desfaz os pagamentos que uma operação do Histórico fez: apaga as linhas
 * dela no livro e devolve as contas ao que o livro diz que elas têm de pago.
 * Pagamento feito por outra operação (o 1º de dois) fica onde está.
 */
export async function desfazBaixasDaOperacao(c, casaId, operacaoId) {
  const r = await c.query(
    'DELETE FROM movimento_baixa WHERE casa_id = $1 AND operacao_id = $2 RETURNING movimento_id::text',
    [casaId, operacaoId]);
  const ids = [...new Set(r.rows.map((x) => x.movimento_id))];
  await sincronizaComLivro(c, ids);
  return ids;
}
