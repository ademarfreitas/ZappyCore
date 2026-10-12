-- Nota de compra × pedido × recebimento (compras/pedido.js, compras/entrada.js).
-- Muda dado existente só no CHECK da situação do pedido de compra (ganha
-- "parcial"); nenhum pedido muda de situação. O resto são colunas e tabelas
-- novas. Idempotente.
--
-- PEDIDO_COMPRA: rascunho → enviado → parcial → recebido, ou cancelado. Cada
-- item do pedido (itens jsonb) ganha "recebido": quanto já chegou por nota.
-- NOTA_COMPRA_PREVIA: o XML lido fica guardado NO SERVIDOR entre "ler" e "dar
-- entrada"; a tela só leva o id. Nada do XML volta do navegador.
-- NOTA_COMPRA_ITEM: o retrato das três vias de cada item — o que a nota diz,
-- o que foi pedido e o que de fato chegou (só isso entra no estoque), com o
-- custo já com o rateio do frete, seguro e outras despesas.

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conname FROM pg_constraint
            WHERE conrelid = (quote_ident(current_schema()) || '.pedido_compra')::regclass
              AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%situacao%' LOOP
    EXECUTE format('ALTER TABLE pedido_compra DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;
ALTER TABLE pedido_compra ADD CONSTRAINT pedido_compra_situacao_valida
  CHECK (situacao IN ('rascunho', 'enviado', 'parcial', 'recebido', 'cancelado'));
ALTER TABLE pedido_compra ADD COLUMN IF NOT EXISTS cancelado_em timestamptz;
ALTER TABLE pedido_compra ADD COLUMN IF NOT EXISTS atualizado_em timestamptz;

ALTER TABLE nota_compra ADD COLUMN IF NOT EXISTS xml_sha256 text;
ALTER TABLE nota_compra ADD COLUMN IF NOT EXISTS pedido_compra_id uuid REFERENCES pedido_compra (id) ON DELETE SET NULL;
ALTER TABLE nota_compra ADD COLUMN IF NOT EXISTS despesas numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE nota_compra ADD COLUMN IF NOT EXISTS divergencias integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS nota_compra_previa (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id    uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  pessoa_id  uuid,
  sha256     text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  xml        bytea NOT NULL,
  criada_em  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nota_compra_previa_casa ON nota_compra_previa (casa_id, criada_em);

CREATE TABLE IF NOT EXISTS nota_compra_item (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id          uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  nota_compra_id   uuid NOT NULL REFERENCES nota_compra (id) ON DELETE CASCADE,
  n                integer NOT NULL,
  produto_id       uuid,
  nome             text NOT NULL,
  quantidade_nota  numeric(14,3) NOT NULL,
  quantidade_pedida numeric(14,3),
  recebido         numeric(14,3) NOT NULL DEFAULT 0,
  custo_nota       numeric(14,4) NOT NULL DEFAULT 0,
  custo_pedido     numeric(14,4),
  rateio           numeric(14,2) NOT NULL DEFAULT 0,
  lote             text,
  validade         date,
  divergencia      text,
  FOREIGN KEY (produto_id, casa_id) REFERENCES produto (id, casa_id) ON DELETE SET NULL (produto_id)
);
CREATE INDEX IF NOT EXISTS nota_compra_item_nota ON nota_compra_item (nota_compra_id);
CREATE INDEX IF NOT EXISTS nota_compra_item_produto ON nota_compra_item (produto_id) WHERE produto_id IS NOT NULL;
