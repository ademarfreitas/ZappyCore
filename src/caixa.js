/**
 * A regra do saldo, num lugar só.
 *
 * Painel, Fluxo de caixa, Extrato, Livro caixa, "quanto tenho em caixa" no
 * WhatsApp e o "meu caixa tem X" somavam o dinheiro com filtros ligeiramente
 * diferentes — uns exigiam data de baixa, outros não — e mostravam saldos
 * diferentes para o mesmo dia. Agora todos usam isto.
 *
 * Dinheiro no caixa = o que foi de fato recebido menos o que foi de fato pago,
 * só do negócio, sem cancelados nem transferências. A fonte é o LIVRO DE
 * PAGAMENTOS (movimento_baixa, migração 058): uma linha por pagamento, na data
 * em que ele aconteceu. Antes somava movimento.valor_baixado na data
 * baixado_em — e 400 pagos em setembro + 600 em outubro viravam 1000 em
 * outubro.
 */

/** As linhas do livro com o movimento de cada uma: `b` é o pagamento, `m` a conta. */
export const BAIXAS = 'movimento_baixa b JOIN movimento m ON m.id = b.movimento_id';

/** Filtro dos pagamentos que mexem no caixa. Espera a casa em $1; usar com BAIXAS. */
export const MEXE_NO_CAIXA = `b.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL
  AND m.tipo <> 'transferencia'`;

/** Soma com sinal: entrada soma, saída subtrai. Usar com BAIXAS. */
export const SOMA_DO_CAIXA = `COALESCE(SUM(CASE WHEN m.tipo = 'entrada' THEN b.valor ELSE -b.valor END), 0)`;

/** Subconsulta do livro inteiro (sem o ajuste do dono). Espera a casa em $1. */
export const LIVRO_DO_CAIXA = `(SELECT ${SOMA_DO_CAIXA} FROM ${BAIXAS} WHERE ${MEXE_NO_CAIXA})`;
