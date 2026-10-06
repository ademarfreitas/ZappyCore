-- O logo da empresa, para ir no cabeçalho das planilhas e relatórios.
--
-- Fica no banco (e não num bucket) porque é um arquivo só, pequeno, por
-- empresa: o navegador já reduz a imagem antes de mandar, e o servidor recusa
-- acima de 512 kB. Assim o logo vai junto no backup e some junto quando a
-- conta é apagada, sem um segundo lugar para lembrar de limpar.
ALTER TABLE casa ADD COLUMN IF NOT EXISTS logo      bytea;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS logo_tipo text;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS logo_em   timestamptz;

ALTER TABLE casa ADD CONSTRAINT casa_logo_tamanho CHECK (logo IS NULL OR octet_length(logo) <= 524288) NOT VALID;
ALTER TABLE casa ADD CONSTRAINT casa_logo_tipo    CHECK (logo_tipo IS NULL OR logo_tipo IN ('png', 'jpeg')) NOT VALID;
