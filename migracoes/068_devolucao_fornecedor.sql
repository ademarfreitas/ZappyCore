-- Devolução ao fornecedor (compras/devolucao.js). Não muda dado existente:
-- cria as tabelas e uma categoria nova.
--
-- A mercadoria sai do estoque e o valor vira, à escolha: CRÉDITO com o
-- fornecedor (abate da próxima compra — FORNECEDOR_CREDITO é o extrato:
-- positivo entra, negativo é o uso) ou CONTA A RECEBER do fornecedor (um
-- movimento de entrada pendente, categoria "Devolução a fornecedor"). A
-- categoria fica fora do DRE: o dinheiro que volta não é venda.

INSERT INTO categoria (id, rotulo, escopo, tipo_dre) VALUES ('devolucao_compra', 'Devolução a fornecedor', 'negocio', NULL)
ON CONFLICT (id) DO NOTHING;
UPDATE categoria SET grupo_gerencial = 'fora' WHERE id = 'devolucao_compra' AND grupo_gerencial IS NULL;

CREATE TABLE IF NOT EXISTS devolucao_fornecedor (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id        uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  numero         integer NOT NULL,
  fornecedor_id  uuid NOT NULL,
  nota_compra_id uuid REFERENCES nota_compra (id) ON DELETE SET NULL,
  destino        text NOT NULL CHECK (destino IN ('credito', 'receber')),
  valor          numeric(14,2) NOT NULL CHECK (valor >= 0),
  motivo         text CHECK (motivo IS NULL OR length(motivo) <= 300),
  vencimento     date,
  pessoa_id      uuid,
  criada_em      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (casa_id, numero),
  FOREIGN KEY (fornecedor_id, casa_id) REFERENCES fornecedor (id, casa_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS devolucao_fornecedor_item (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  devolucao_id  uuid NOT NULL REFERENCES devolucao_fornecedor (id) ON DELETE CASCADE,
  produto_id    uuid,
  nome          text NOT NULL,
  quantidade    numeric(14,3) NOT NULL CHECK (quantidade > 0),
  custo         numeric(14,4) NOT NULL DEFAULT 0,
  lote          text
);
CREATE INDEX IF NOT EXISTS devolucao_fornecedor_item_d ON devolucao_fornecedor_item (devolucao_id);

CREATE TABLE IF NOT EXISTS fornecedor_credito (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id        uuid NOT NULL,
  fornecedor_id  uuid NOT NULL,
  valor          numeric(14,2) NOT NULL CHECK (valor <> 0),
  descricao      text NOT NULL CHECK (length(descricao) BETWEEN 1 AND 200),
  devolucao_id   uuid REFERENCES devolucao_fornecedor (id) ON DELETE CASCADE,
  nota_compra_id uuid REFERENCES nota_compra (id) ON DELETE SET NULL,
  pessoa_id      uuid,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (fornecedor_id, casa_id) REFERENCES fornecedor (id, casa_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS fornecedor_credito_f ON fornecedor_credito (casa_id, fornecedor_id);
