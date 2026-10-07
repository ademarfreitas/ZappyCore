-- PDV: promoções automáticas (pdv/promocoes.js).
--
-- O vendedor da venda (≠ operador do caixa) não precisa de coluna nova: é o
-- venda.vendedor_id que já existe, agora escolhido na tela (F3).
--
-- Promoção: percentual, preço promocional, leve N pague M ou atacado, num
-- produto, numa categoria ou na loja, com período e dias da semana. O item
-- guarda qual promoção valeu e quanto ela deu (desconto_promocao, que já está
-- DENTRO de venda_item.desconto) — o relatório mostra o que cada promoção custou.

CREATE TABLE IF NOT EXISTS promocao (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id     uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  nome        text NOT NULL CHECK (length(nome) BETWEEN 1 AND 60),
  tipo        text NOT NULL CHECK (tipo IN ('percentual', 'preco', 'leve_pague', 'atacado')),
  produto_id  uuid,
  categoria   text CHECK (categoria IS NULL OR length(categoria) <= 60),
  percentual  numeric(5,2) CHECK (percentual IS NULL OR (percentual > 0 AND percentual <= 90)),
  preco       numeric(14,2) CHECK (preco IS NULL OR preco >= 0),
  leve        smallint CHECK (leve IS NULL OR leve BETWEEN 2 AND 100),
  pague       smallint CHECK (pague IS NULL OR pague >= 1),
  minimo      numeric(14,3) CHECK (minimo IS NULL OR minimo >= 2),
  inicio      date,
  fim         date,
  dias        smallint[] NOT NULL DEFAULT '{}',
  ativa       boolean NOT NULL DEFAULT true,
  encerrada_em timestamptz,
  criada_em   timestamptz NOT NULL DEFAULT now(),
  CHECK (fim IS NULL OR inicio IS NULL OR fim >= inicio),
  CHECK (tipo <> 'leve_pague' OR (leve IS NOT NULL AND pague IS NOT NULL AND pague < leve)),
  CHECK (tipo <> 'preco' OR (produto_id IS NOT NULL AND preco IS NOT NULL)),
  FOREIGN KEY (produto_id, casa_id) REFERENCES produto (id, casa_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS promocao_casa ON promocao (casa_id) WHERE ativa;

ALTER TABLE venda_item ADD COLUMN IF NOT EXISTS promocao_id uuid REFERENCES promocao (id) ON DELETE SET NULL;
ALTER TABLE venda_item ADD COLUMN IF NOT EXISTS desconto_promocao numeric(14,2) NOT NULL DEFAULT 0 CHECK (desconto_promocao >= 0);
