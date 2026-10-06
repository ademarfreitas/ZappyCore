-- Entrada pela NF-e de compra (o XML do fornecedor).
--
-- NOTA_COMPRA: a nota importada (a chave de acesso não entra duas vezes na
-- mesma empresa — importar de novo devolve a que já existe).
-- PRODUTO_FORNECEDOR: "o código X deste fornecedor é o meu produto Y, e cada
-- unidade dele são N das minhas" (caixa com 12). Gravado na primeira nota; da
-- segunda em diante o item já vem ligado.
CREATE TABLE IF NOT EXISTS nota_compra (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id       uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  chave         text NOT NULL CHECK (chave ~ '^[0-9]{44}$'),
  numero        text,
  serie         text,
  emissao       date,
  fornecedor_id uuid,
  valor         numeric(14,2) NOT NULL DEFAULT 0,
  itens         integer NOT NULL DEFAULT 0,
  contas        integer NOT NULL DEFAULT 0,
  pessoa_id     uuid,
  importada_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (casa_id, chave),
  FOREIGN KEY (fornecedor_id, casa_id) REFERENCES fornecedor (id, casa_id) ON DELETE SET NULL (fornecedor_id)
);

CREATE TABLE IF NOT EXISTS produto_fornecedor (
  casa_id       uuid NOT NULL,
  fornecedor_id uuid NOT NULL,
  codigo        text NOT NULL CHECK (length(codigo) BETWEEN 1 AND 60),
  produto_id    uuid NOT NULL,
  fator         numeric(14,3) NOT NULL DEFAULT 1 CHECK (fator > 0),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (casa_id, fornecedor_id, codigo),
  FOREIGN KEY (fornecedor_id, casa_id) REFERENCES fornecedor (id, casa_id) ON DELETE CASCADE,
  FOREIGN KEY (produto_id, casa_id) REFERENCES produto (id, casa_id) ON DELETE CASCADE
);

ALTER TABLE estoque_movimento ADD COLUMN IF NOT EXISTS nota_compra_id uuid REFERENCES nota_compra (id) ON DELETE SET NULL;
