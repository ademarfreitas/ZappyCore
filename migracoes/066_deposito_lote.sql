-- Vários depósitos na mesma empresa e lote/validade (deposito.js, lote.js).
-- Não muda dado existente: só cria tabelas e colunas novas. Todo o estoque de
-- hoje continua onde está — no depósito principal, que é produto.estoque
-- menos o que estiver nos outros depósitos (estoque_deposito).
--
-- DEPOSITO: a loja, o depósito dos fundos, o galpão. O principal nasce quando
-- a empresa cria o primeiro depósito extra.
-- ESTOQUE_DEPOSITO: o saldo de cada produto nos depósitos que NÃO são o
-- principal. Assim tudo o que já mexe em produto.estoque (WhatsApp, contagem,
-- importação, desfazer) continua certo sem saber de depósito: mexe no principal.
-- ESTOQUE_LOTE: lote e validade de cada entrada (produto com "controla lote");
-- a saída consome o que vence primeiro (FEFO). ESTOQUE_LOTE_MOV liga cada
-- movimento de estoque aos lotes que ele mexeu — é o que o desfazer e a
-- devolução usam para devolver ao lote certo.

CREATE TABLE IF NOT EXISTS deposito (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id    uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  nome       text NOT NULL CHECK (length(nome) BETWEEN 1 AND 60),
  principal  boolean NOT NULL DEFAULT false,
  ativo      boolean NOT NULL DEFAULT true,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, casa_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS deposito_nome ON deposito (casa_id, lower(nome));
CREATE UNIQUE INDEX IF NOT EXISTS deposito_um_principal ON deposito (casa_id) WHERE principal;

CREATE TABLE IF NOT EXISTS estoque_deposito (
  casa_id     uuid NOT NULL,
  produto_id  uuid NOT NULL,
  deposito_id uuid NOT NULL,
  quantidade  numeric(14,3) NOT NULL DEFAULT 0,
  PRIMARY KEY (produto_id, deposito_id),
  FOREIGN KEY (produto_id, casa_id) REFERENCES produto (id, casa_id) ON DELETE CASCADE,
  FOREIGN KEY (deposito_id, casa_id) REFERENCES deposito (id, casa_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS estoque_deposito_dep ON estoque_deposito (deposito_id);

-- o caixa vende do depósito dele (vazio = o principal)
ALTER TABLE caixa_sessao ADD COLUMN IF NOT EXISTS deposito_id uuid;
DO $$ BEGIN
  ALTER TABLE caixa_sessao ADD CONSTRAINT caixa_sessao_deposito_fk FOREIGN KEY (deposito_id, casa_id) REFERENCES deposito (id, casa_id) ON DELETE SET NULL (deposito_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- de que depósito o movimento saiu ou entrou (vazio = o principal)
ALTER TABLE estoque_movimento ADD COLUMN IF NOT EXISTS deposito_id uuid;
DO $$ BEGIN
  ALTER TABLE estoque_movimento ADD CONSTRAINT estoque_movimento_deposito_fk FOREIGN KEY (deposito_id, casa_id) REFERENCES deposito (id, casa_id) ON DELETE SET NULL (deposito_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE produto ADD COLUMN IF NOT EXISTS controla_lote boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS estoque_lote (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id        uuid NOT NULL,
  produto_id     uuid NOT NULL,
  deposito_id    uuid,
  lote           text NOT NULL CHECK (length(lote) BETWEEN 1 AND 40),
  validade       date,
  quantidade     numeric(14,3) NOT NULL DEFAULT 0 CHECK (quantidade >= 0),
  entrou         numeric(14,3) NOT NULL DEFAULT 0,
  nota_compra_id uuid REFERENCES nota_compra (id) ON DELETE SET NULL,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (produto_id, casa_id) REFERENCES produto (id, casa_id) ON DELETE CASCADE,
  FOREIGN KEY (deposito_id, casa_id) REFERENCES deposito (id, casa_id) ON DELETE CASCADE
);
-- o mesmo lote do mesmo produto no mesmo depósito é uma linha só (a entrada soma)
CREATE UNIQUE INDEX IF NOT EXISTS estoque_lote_unico ON estoque_lote
  (produto_id, COALESCE(deposito_id, '00000000-0000-0000-0000-000000000000'::uuid), lote, COALESCE(validade, '2999-12-31'::date));
CREATE INDEX IF NOT EXISTS estoque_lote_validade ON estoque_lote (casa_id, validade) WHERE quantidade > 0;

CREATE TABLE IF NOT EXISTS estoque_lote_mov (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id      uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  lote_id      uuid NOT NULL REFERENCES estoque_lote (id) ON DELETE CASCADE,
  movimento_id uuid REFERENCES estoque_movimento (id) ON DELETE CASCADE,
  venda_id     uuid,
  quantidade   numeric(14,3) NOT NULL,
  criado_em    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS estoque_lote_mov_mov ON estoque_lote_mov (movimento_id);
CREATE INDEX IF NOT EXISTS estoque_lote_mov_venda ON estoque_lote_mov (venda_id) WHERE venda_id IS NOT NULL;

-- a transferência entre lojas leva o lote e a validade junto
ALTER TABLE estoque_transferencia_item ADD COLUMN IF NOT EXISTS lotes jsonb;
