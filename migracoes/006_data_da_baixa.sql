-- Quando o dinheiro entrou de verdade.
--
-- Sem isto o painel sabe QUE o cliente pagou, mas não QUANDO — e "o Carlos
-- costuma pagar 20 dias depois" é a informação que decide se vale vender fiado
-- para ele de novo. Lançamentos antigos ficam sem data: o histórico começa hoje,
-- e o painel diz "ainda sem histórico" em vez de inventar.
ALTER TABLE movimento ADD COLUMN IF NOT EXISTS baixado_em date;

-- venda à vista e gasto pago na hora: a baixa é o próprio dia do caixa
UPDATE movimento SET baixado_em = data_caixa
 WHERE baixado_em IS NULL AND situacao = 'baixado' AND data_caixa <= data_fato;

CREATE INDEX IF NOT EXISTS movimento_baixa_cliente
  ON movimento (casa_id, cliente_id) WHERE baixado_em IS NOT NULL;
