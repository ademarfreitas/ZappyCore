-- O produto passou a ser para microempresário e autônomo; o pessoal é opcional.
-- A conta deixa de ser "a casa" e passa a ser "o negócio da pessoa".
--
-- NOTA: a tabela ainda se chama `casa`, o que ficou errado depois da virada de
-- posicionamento. Renomear é uma migração só — está em aberto no PRODUTO.md.

ALTER TABLE casa ADD COLUMN negocio_nome text;

-- o que a pessoa faz: muda se produto e estoque importam
ALTER TABLE casa ADD COLUMN negocio_tipo text
  CHECK (negocio_tipo IN ('produto', 'servico', 'ambos'));

-- MEI liga a vigilância do teto anual
ALTER TABLE casa ADD COLUMN mei boolean;
ALTER TABLE casa ADD COLUMN teto_anual numeric(14,2) DEFAULT 81000;

-- a pessoa quis acompanhar também os gastos pessoais?
ALTER TABLE casa ADD COLUMN usa_pessoal boolean NOT NULL DEFAULT false;
