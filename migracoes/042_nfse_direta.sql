-- NFS-e Nacional DIRETO na Sefin (sem provedor): R$ 0,14 a menos por nota.
--
-- 1) FISCAL_CONFIG.EMISSOR_NFSE: quem emite a NFS-e do padrão nacional —
--    'provedor' (Focus, como sempre) ou 'nacional' (direto). Padrão: provedor;
--    a troca é por empresa, depois de homologar.
-- 2) O CERTIFICADO A1 PARA ASSINAR: para emitir direto, a empresa assina a DPS
--    com o próprio certificado, então o .pfx precisa ficar aqui — CIFRADO na
--    aplicação (AES-256-GCM, cifra.js), com a senha cifrada à parte. Só é
--    guardado quando a empresa escolhe o emissor direto.
-- 3) A NUMERAÇÃO DA DPS é nossa (com a Focus era dela): reservada com UPDATE …
--    RETURNING (atômico), gravada na nota ANTES do envio (nota_fiscal.dps_id),
--    para conferir pela DPS se a rede cair no meio.

ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS emissor_nfse text NOT NULL DEFAULT 'provedor';
ALTER TABLE fiscal_config DROP CONSTRAINT IF EXISTS fiscal_config_emissor_nfse;
ALTER TABLE fiscal_config ADD CONSTRAINT fiscal_config_emissor_nfse CHECK (emissor_nfse IN ('provedor', 'nacional'));
ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS certificado_cifrado bytea;
ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS certificado_chave smallint;
ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS certificado_senha bytea;
ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS certificado_senha_chave smallint;
ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS proximo_dps bigint NOT NULL DEFAULT 1;
ALTER TABLE fiscal_config DROP CONSTRAINT IF EXISTS fiscal_config_proximo_dps;
ALTER TABLE fiscal_config ADD CONSTRAINT fiscal_config_proximo_dps CHECK (proximo_dps BETWEEN 1 AND 999999999999999);

ALTER TABLE nota_fiscal ADD COLUMN IF NOT EXISTS dps_id text;
ALTER TABLE nota_fiscal DROP CONSTRAINT IF EXISTS nota_fiscal_dps_id;
ALTER TABLE nota_fiscal ADD CONSTRAINT nota_fiscal_dps_id CHECK (dps_id IS NULL OR dps_id ~ '^DPS[0-9]{42}$');
CREATE UNIQUE INDEX IF NOT EXISTS nota_fiscal_dps_unica ON nota_fiscal (dps_id) WHERE dps_id IS NOT NULL;
