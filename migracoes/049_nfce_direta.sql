-- NFC-e DIRETO na SEFAZ (sem provedor): o cupom do PDV sem custo por nota.
-- Desligado por padrão: vale só com FISCAL_DIRETO=1 no servidor e, por empresa,
-- quando ela escolhe o emissor direto (UF do piloto, Simples/MEI).
--
-- 1) FISCAL_CONFIG.EMISSOR_NFCE: 'provedor' (Focus, como sempre) ou 'sefaz'.
-- 2) A NUMERAÇÃO é nossa: série PRÓPRIA (padrão 10) para nunca cruzar com a
--    da Focus (série 1); o número é reservado com UPDATE … RETURNING (atômico)
--    e gravado na nota ANTES do envio.
-- 3) O CSC (código do QR Code) de cada ambiente, CIFRADO na aplicação (cifra.js).
-- 4) NOTA_FISCAL.EMISSOR diz quem emitiu ('sefaz' para as diretas — consultar
--    e cancelar voltam ao mesmo lugar) e XML_CONTINGENCIA guarda a nota assinada
--    que saiu sem SEFAZ, até ser transmitida (prazo legal: 24 h).

ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS emissor_nfce text NOT NULL DEFAULT 'provedor';
ALTER TABLE fiscal_config DROP CONSTRAINT IF EXISTS fiscal_config_emissor_nfce;
ALTER TABLE fiscal_config ADD CONSTRAINT fiscal_config_emissor_nfce CHECK (emissor_nfce IN ('provedor', 'sefaz'));
ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS nfce_serie_direta smallint NOT NULL DEFAULT 10;
ALTER TABLE fiscal_config DROP CONSTRAINT IF EXISTS fiscal_config_nfce_serie_direta;
ALTER TABLE fiscal_config ADD CONSTRAINT fiscal_config_nfce_serie_direta CHECK (nfce_serie_direta BETWEEN 0 AND 889);
ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS proximo_nfce bigint NOT NULL DEFAULT 1;
ALTER TABLE fiscal_config DROP CONSTRAINT IF EXISTS fiscal_config_proximo_nfce;
ALTER TABLE fiscal_config ADD CONSTRAINT fiscal_config_proximo_nfce CHECK (proximo_nfce BETWEEN 1 AND 999999999);
ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS csc_id_homologacao text;
ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS csc_homologacao bytea;
ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS csc_homologacao_chave smallint;
ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS csc_id_producao text;
ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS csc_producao bytea;
ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS csc_producao_chave smallint;

ALTER TABLE nota_fiscal ADD COLUMN IF NOT EXISTS emissor text;
ALTER TABLE nota_fiscal DROP CONSTRAINT IF EXISTS nota_fiscal_emissor;
ALTER TABLE nota_fiscal ADD CONSTRAINT nota_fiscal_emissor CHECK (emissor IS NULL OR emissor IN ('provedor', 'nacional', 'sefaz'));
ALTER TABLE nota_fiscal ADD COLUMN IF NOT EXISTS xml_contingencia bytea;
ALTER TABLE nota_fiscal ADD COLUMN IF NOT EXISTS contingencia_em timestamptz;
CREATE INDEX IF NOT EXISTS nota_fiscal_contingencia ON nota_fiscal (contingencia_em) WHERE xml_contingencia IS NOT NULL;
-- a mesma série + número não sai duas vezes pela SEFAZ direta
CREATE UNIQUE INDEX IF NOT EXISTS nota_fiscal_sefaz_numero ON nota_fiscal (casa_id, modelo, ambiente, serie, numero) WHERE emissor = 'sefaz' AND numero IS NOT NULL;
