-- Painel do contador (contabil/escritorio.js): o escritório de contabilidade
-- vê todas as empresas clientes num lugar só.
--
-- O escritório é um parceiro do tipo contador (069). Ele vê:
--   · as empresas que trouxe e que deram a permissão (casa.parceiro_ve_contador);
--   · as empresas que o conectaram pelo código dele, mesmo sem ter chegado por
--     ele (esta tabela). A conexão não mexe na comissão (casa.parceiro_id).
-- Só estrutura: nenhum dado existente muda.

CREATE TABLE IF NOT EXISTS contador_empresa (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parceiro_id   uuid NOT NULL REFERENCES parceiro (id) ON DELETE CASCADE,
  casa_id       uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  conectado_em  timestamptz NOT NULL DEFAULT now(),
  conectado_por uuid REFERENCES pessoa (id) ON DELETE SET NULL,
  revogado_em   timestamptz,
  revogado_por  uuid REFERENCES pessoa (id) ON DELETE SET NULL
);
-- um escritório de cada vez por empresa
CREATE UNIQUE INDEX IF NOT EXISTS contador_empresa_ativa ON contador_empresa (casa_id) WHERE revogado_em IS NULL;
CREATE INDEX IF NOT EXISTS contador_empresa_parceiro ON contador_empresa (parceiro_id) WHERE revogado_em IS NULL;

-- o fechamento pelo contador (link e painel) audita com canal 'contador', que
-- a regra da auditoria não aceitava: o registro se perdia sem erro
ALTER TABLE auditoria DROP CONSTRAINT IF EXISTS auditoria_canal_check;
ALTER TABLE auditoria ADD CONSTRAINT auditoria_canal_check CHECK (canal IS NULL OR canal IN ('site', 'whatsapp', 'sistema', 'api', 'contador'));
