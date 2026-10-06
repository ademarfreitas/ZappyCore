-- Endereço do fornecedor: as mesmas três colunas e as mesmas regras do
-- cliente (019) — rua em texto livre, cidade com o nome oficial do IBGE e a
-- sigla do estado (ou EX, fora do Brasil). Um formulário, uma regra.
ALTER TABLE fornecedor ADD COLUMN IF NOT EXISTS endereco text;
ALTER TABLE fornecedor ADD COLUMN IF NOT EXISTS cidade   text;
ALTER TABLE fornecedor ADD COLUMN IF NOT EXISTS uf       text;

ALTER TABLE fornecedor ADD CONSTRAINT fornecedor_endereco_tamanho CHECK (endereco IS NULL OR length(endereco) <= 300) NOT VALID;
ALTER TABLE fornecedor ADD CONSTRAINT fornecedor_cidade_tamanho   CHECK (cidade IS NULL OR length(cidade) <= 80)      NOT VALID;
ALTER TABLE fornecedor ADD CONSTRAINT fornecedor_uf_formato       CHECK (uf IS NULL OR uf ~ '^[A-Z]{2}$')            NOT VALID;
