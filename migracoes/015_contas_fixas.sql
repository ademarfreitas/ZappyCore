-- 015 · Contas fixas ("aluguel de 1200 todo dia 10").
--
-- A tabela recorrente existia desde a 001, mas nada a usava: "todo dia 10"
-- virava uma conta só, e a projeção de caixa nunca via o aluguel dos meses
-- seguintes. Agora cada conta fixa GERA as suas ocorrências como contas em
-- aberto (movimento com recorrente_id), sempre uns 100 dias à frente — assim
-- pagar, relatório, pergunta e projeção funcionam sem saber que é fixa.
--
-- O que é a conta ("aluguel") vai cifrado, como no movimento (cifra.js).
ALTER TABLE recorrente ADD COLUMN IF NOT EXISTS descricao_cifrada bytea;
ALTER TABLE recorrente ADD COLUMN IF NOT EXISTS descricao_chave smallint;
ALTER TABLE recorrente ADD COLUMN IF NOT EXISTS fornecedor_id uuid;
ALTER TABLE recorrente ADD COLUMN IF NOT EXISTS cliente_id uuid;
ALTER TABLE recorrente ADD COLUMN IF NOT EXISTS operacao_id uuid;
ALTER TABLE recorrente ADD COLUMN IF NOT EXISTS criado_em timestamptz NOT NULL DEFAULT now();

DO $$ BEGIN
  ALTER TABLE recorrente ADD CONSTRAINT recorrente_descricao_chave
    CHECK ((descricao_cifrada IS NULL) = (descricao_chave IS NULL));
  ALTER TABLE recorrente ADD CONSTRAINT recorrente_fornecedor_fk
    FOREIGN KEY (fornecedor_id, casa_id) REFERENCES fornecedor (id, casa_id) ON DELETE SET NULL (fornecedor_id);
  ALTER TABLE recorrente ADD CONSTRAINT recorrente_cliente_fk
    FOREIGN KEY (cliente_id, casa_id) REFERENCES cliente (id, casa_id) ON DELETE SET NULL (cliente_id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Uma ocorrência por data: gerar de novo (duas instâncias, duas mensagens ao
-- mesmo tempo) não duplica o aluguel.
CREATE UNIQUE INDEX IF NOT EXISTS movimento_recorrente_data
  ON movimento (recorrente_id, data_caixa) WHERE recorrente_id IS NOT NULL;
