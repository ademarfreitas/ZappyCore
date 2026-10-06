-- Endereço do cliente: rua em texto livre, cidade e estado separados.
--
-- Cidade e estado ficam em colunas próprias (e não dentro do endereço) porque
-- são o que se agrupa depois: "quanto vendi em Uberlândia", "clientes de MG".
-- A cidade é gravada com o nome oficial do IBGE, então "uberlandia" e
-- "Uberlândia" viram a mesma cidade. `uf` é a sigla (MG) ou EX para quem mora
-- fora do Brasil — há cliente com telefone de outro país.
ALTER TABLE cliente ADD COLUMN IF NOT EXISTS endereco text;
ALTER TABLE cliente ADD COLUMN IF NOT EXISTS cidade   text;
ALTER TABLE cliente ADD COLUMN IF NOT EXISTS uf       text;

ALTER TABLE cliente ADD CONSTRAINT cliente_endereco_tamanho CHECK (endereco IS NULL OR length(endereco) <= 300) NOT VALID;
ALTER TABLE cliente ADD CONSTRAINT cliente_cidade_tamanho   CHECK (cidade IS NULL OR length(cidade) <= 80)      NOT VALID;
ALTER TABLE cliente ADD CONSTRAINT cliente_uf_formato       CHECK (uf IS NULL OR uf ~ '^[A-Z]{2}$')            NOT VALID;
