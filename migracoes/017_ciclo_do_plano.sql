-- Como o cliente paga: mensal ou anual. Sem isso não dá para dizer quantos
-- dias faltam para o vencimento — e "seu plano vence em 12 dias" é a única
-- informação sobre plano que o dono realmente quer ver no painel.
--
--   plano_ciclo  — 'mensal' ou 'anual' (null = contratado sem ciclo, ex.: cortesia)
--
-- plano_ate continua sendo a data que MANDA. O ciclo diz de quanto em quanto
-- tempo ela anda, e serve para a barra de "quanto já passou do período".
ALTER TABLE casa ADD COLUMN IF NOT EXISTS plano_ciclo text
  CHECK (plano_ciclo IS NULL OR plano_ciclo IN ('mensal', 'anual'));

-- O histórico também guarda o ciclo: quando houver cobrança, é daqui que sai
-- "este cliente é anual desde março".
ALTER TABLE plano_historico ADD COLUMN IF NOT EXISTS ciclo text
  CHECK (ciclo IS NULL OR ciclo IN ('mensal', 'anual'));
