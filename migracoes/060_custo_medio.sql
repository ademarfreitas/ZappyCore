-- CUSTO MÉDIO PONDERADO COM 4 CASAS E KARDEX (auditoria 07/10/2026, item 4).
--
-- ESTA MIGRAÇÃO MUDA DADO DE PRODUÇÃO:
--   · produto.custo, venda_item.custo_unitario e o custo da transferência entre
--     lojas passam de 2 para 4 casas decimais (arruela de R$ 0,015 não vira
--     mais R$ 0,02). Os valores que já existem não mudam (2 casas cabem em 4).
--   · as colunas calculadas do produto (lucro_unidade, margem, markup) e o
--     venda_item.custo são recriadas, porque o Postgres não muda o tipo de uma
--     coluna que outra calculada usa. O conteúdo sai igual.
--   · BACKFILL 1: cada estoque_movimento antigo ganha o custo atual do produto
--     (custo do movimento, custo médio antes e depois). Não há como saber o
--     custo de cada movimento antigo; o atual é a melhor aproximação, e o
--     kardex passa a ter valor desde o primeiro dia.
--   · BACKFILL 2: item de venda de PRODUTO gravado com custo zero, de produto
--     que hoje tem custo, recebe o custo atual (e o custo_total da venda é
--     recalculado). Sem isso, o CMV dos meses passados seria zero e a DRE,
--     que deixa de contar a compra de mercadoria como custo, mostraria lucro
--     que não houve. Serviço e item avulso não mudam.
--   · devolucao_item ganha o custo do item (o da venda) para o CMV abater a
--     parte devolvida; as devoluções antigas recebem o custo do item da venda.
--
-- Idempotente: rodar de novo não muda nada (as recriações são IF EXISTS / IF
-- NOT EXISTS e os backfills só tocam o que ainda está vazio ou zerado).

-- ------------------------------------------------------------ produto

ALTER TABLE produto DROP COLUMN IF EXISTS lucro_unidade;
ALTER TABLE produto DROP COLUMN IF EXISTS margem;
ALTER TABLE produto DROP COLUMN IF EXISTS markup;
ALTER TABLE produto ALTER COLUMN custo TYPE numeric(14,4);
ALTER TABLE produto ADD COLUMN IF NOT EXISTS lucro_unidade numeric(14,2) GENERATED ALWAYS AS (preco - custo) STORED;
ALTER TABLE produto ADD COLUMN IF NOT EXISTS margem numeric(7,2) GENERATED ALWAYS AS
  (CASE WHEN preco > 0 THEN (preco - custo) / preco * 100 END) STORED;
ALTER TABLE produto ADD COLUMN IF NOT EXISTS markup numeric(9,2) GENERATED ALWAYS AS
  (CASE WHEN custo > 0 THEN (preco - custo) / custo * 100 END) STORED;

-- ------------------------------------------------------- item da venda

ALTER TABLE venda_item DROP COLUMN IF EXISTS custo;
ALTER TABLE venda_item ALTER COLUMN custo_unitario TYPE numeric(14,4);
ALTER TABLE venda_item ADD COLUMN IF NOT EXISTS custo numeric(14,4) GENERATED ALWAYS AS (quantidade * custo_unitario) STORED;

-- ------------------------------------------------------------- kardex

-- custo_unitario: o custo de CADA unidade deste movimento (na entrada, o da
-- compra; na saída, o custo médio do momento). custo_anterior e custo_medio:
-- o custo médio do produto antes e depois — desfazer uma entrada volta o
-- anterior, e o kardex mostra o valor do estoque (saldo × custo médio).
ALTER TABLE estoque_movimento ADD COLUMN IF NOT EXISTS custo_unitario numeric(14,4);
ALTER TABLE estoque_movimento ADD COLUMN IF NOT EXISTS custo_anterior numeric(14,4);
ALTER TABLE estoque_movimento ADD COLUMN IF NOT EXISTS custo_medio numeric(14,4);

UPDATE estoque_movimento e
   SET custo_unitario = p.custo, custo_anterior = p.custo, custo_medio = p.custo
  FROM produto p
 WHERE p.id = e.produto_id AND e.custo_unitario IS NULL;

-- --------------------------------------------- transferência entre lojas

ALTER TABLE estoque_transferencia_item ALTER COLUMN custo TYPE numeric(14,4);

-- ------------------------------------------------------ backfill da venda

UPDATE venda_item vi
   SET custo_unitario = p.custo
  FROM produto p
 WHERE p.id = vi.produto_id AND p.tipo = 'produto' AND p.custo > 0 AND vi.custo_unitario = 0;

UPDATE venda v
   SET custo_total = s.custo
  FROM (SELECT venda_id, round(sum(quantidade * custo_unitario), 2) AS custo FROM venda_item GROUP BY venda_id) s
 WHERE s.venda_id = v.id AND v.custo_total = 0 AND s.custo > 0;

-- ---------------------------------------------------- custo da devolução

ALTER TABLE devolucao_item ADD COLUMN IF NOT EXISTS custo_unitario numeric(14,4) NOT NULL DEFAULT 0;
UPDATE devolucao_item d
   SET custo_unitario = vi.custo_unitario
  FROM venda_item vi
 WHERE vi.id = d.venda_item_id AND d.custo_unitario = 0 AND vi.custo_unitario > 0;

CREATE INDEX IF NOT EXISTS estoque_produto_kardex ON estoque_movimento (produto_id, criado_em, id);

-- A linha do kardex gravada sem custo (saída, ajuste, transferência entre
-- depósitos, devolução ao fornecedor) sai e entra pelo custo médio VIGENTE:
-- o gatilho põe o custo do produto nas três colunas. A entrada com custo
-- (custo.js → aplicaEntradaDeCusto) grava as três ela mesma.
CREATE OR REPLACE FUNCTION estoque_movimento_custo() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  atual numeric(14,4);
BEGIN
  IF NEW.custo_unitario IS NULL OR NEW.custo_anterior IS NULL OR NEW.custo_medio IS NULL THEN
    SELECT custo INTO atual FROM produto WHERE id = NEW.produto_id;
    NEW.custo_unitario := COALESCE(NEW.custo_unitario, atual);
    NEW.custo_anterior := COALESCE(NEW.custo_anterior, atual);
    NEW.custo_medio := COALESCE(NEW.custo_medio, atual);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS estoque_movimento_custo ON estoque_movimento;
CREATE TRIGGER estoque_movimento_custo BEFORE INSERT ON estoque_movimento
  FOR EACH ROW EXECUTE FUNCTION estoque_movimento_custo();
