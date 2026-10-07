-- Cashback e reconquista (crm/cashback.js).
--
-- O cashback é um vale (a mesma tabela do vale-troca), um por cliente, com
-- origem 'cashback': no caixa ele se usa como o vale-troca (forma "vale").
-- Cada crédito, uso, estorno e bônus de volta fica em cashback_movimento,
-- para o extrato do cliente e para medir quem voltou.
-- A configuração mora em casa.cashback: {ligado, pct, validade, minimo, bonus}.

ALTER TABLE casa ADD COLUMN IF NOT EXISTS cashback jsonb NOT NULL DEFAULT '{}';
ALTER TABLE vale ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'troca';
DO $$ BEGIN
  ALTER TABLE vale ADD CONSTRAINT vale_origem_ck CHECK (origem IN ('troca', 'cashback'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- um cashback por cliente
CREATE UNIQUE INDEX IF NOT EXISTS vale_cashback_cliente ON vale (casa_id, cliente_id) WHERE origem = 'cashback';

CREATE TABLE IF NOT EXISTS cashback_movimento (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id     uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  cliente_id  uuid NOT NULL,
  vale_id     uuid NOT NULL,
  venda_id    uuid,
  tipo        text NOT NULL CHECK (tipo IN ('credito', 'bonus', 'estorno')),
  valor       numeric(14,2) NOT NULL CHECK (valor > 0),
  pessoa_id   uuid,
  criado_em   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (cliente_id, casa_id) REFERENCES cliente (id, casa_id) ON DELETE CASCADE,
  FOREIGN KEY (vale_id, casa_id) REFERENCES vale (id, casa_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cashback_movimento_cliente ON cashback_movimento (casa_id, cliente_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS cashback_movimento_venda ON cashback_movimento (venda_id) WHERE venda_id IS NOT NULL;
