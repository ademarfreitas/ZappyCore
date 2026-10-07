-- Conciliação da maquininha (pdv/repasse.js).
--
-- A operadora deposita UM valor por dia (ou por fim de semana) que paga várias
-- vendas de uma vez, já sem a taxa. O repasse liga esse depósito aos
-- recebíveis do cartão que ele pagou: eles e as taxas ganham o repasse_id, a
-- diferença entre a taxa contratada e a cobrada vira lançamento, e o dinheiro
-- passa da conta "maquininha (a receber)" para o banco.
-- `efeitos` guarda o que mudou, para desfazer.

CREATE TABLE IF NOT EXISTS repasse_cartao (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id       uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  data          date NOT NULL,
  depositado    numeric(14,2) NOT NULL CHECK (depositado > 0),
  bruto         numeric(14,2) NOT NULL,
  taxa_prevista numeric(14,2) NOT NULL,
  diferenca     numeric(14,2) NOT NULL,
  vendas        integer NOT NULL,
  extrato_id    uuid REFERENCES extrato_bancario (id) ON DELETE SET NULL,
  efeitos       jsonb NOT NULL DEFAULT '{}',
  pessoa_id     uuid,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, casa_id)
);
CREATE INDEX IF NOT EXISTS repasse_cartao_casa ON repasse_cartao (casa_id, data DESC);

ALTER TABLE movimento ADD COLUMN IF NOT EXISTS repasse_id uuid REFERENCES repasse_cartao (id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS movimento_repasse_aberto ON movimento (casa_id, data_caixa) WHERE auto_liquida AND repasse_id IS NULL;
