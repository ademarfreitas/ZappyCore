/**
 * A regra do saldo, num lugar só.
 *
 * Painel, Fluxo de caixa, Extrato, Livro caixa, "quanto tenho em caixa" no
 * WhatsApp e o "meu caixa tem X" somavam o dinheiro com filtros ligeiramente
 * diferentes — uns exigiam data de baixa, outros não — e mostravam saldos
 * diferentes para o mesmo dia. Agora todos usam isto.
 *
 * Dinheiro no caixa = o que foi de fato recebido menos o que foi de fato pago
 * (valor_baixado, então pagamento parcial conta pelo que entrou), só do
 * negócio, sem cancelados nem transferências, e só com data de baixa — é a
 * data que põe o dinheiro num dia e num mês do extrato.
 */

/** Filtro das linhas que mexem no caixa. Espera a casa em $1. */
export const MEXE_NO_CAIXA = `casa_id = $1 AND bolso = 'negocio' AND cancelado_em IS NULL
  AND tipo <> 'transferencia' AND baixado_em IS NOT NULL`;

/** Soma com sinal: entrada soma, saída subtrai. */
export const SOMA_DO_CAIXA = `COALESCE(SUM(CASE WHEN tipo = 'entrada' THEN valor_baixado ELSE -valor_baixado END), 0)`;

/** Subconsulta do livro inteiro (sem o ajuste do dono). Espera a casa em $1. */
export const LIVRO_DO_CAIXA = `(SELECT ${SOMA_DO_CAIXA} FROM movimento WHERE ${MEXE_NO_CAIXA})`;
