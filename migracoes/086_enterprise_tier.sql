-- 086: Criação do plano Enterprise (R$ 699/mês)
--
-- Novo tier topo de linha que compete com Omie R$900+ e oferece:
-- - 20 usuários (vs. 8 no Empresa+ CRM)
-- - 10 empresas (vs. 3 no Empresa+ CRM)
-- - NF-e/NFC-e/NFS-e ilimitadas
-- - WhatsApp ilimitado
-- - Open Finance (automatizado via Pluggy/Belvo)
-- - IVA Dual compliance
-- - Marketplace connectors (Mercado Livre, Shopee, Magalu)
-- - Multi-currency (USD, EUR, ARS)
-- - Accountant portal (white-label)
-- - Priority support (2h SLA)
--
-- Recursos exclusivos do Enterprise (lista completa em src/planos.js):
-- open_finance, iva_dual, marketplace_ml, marketplace_shopee, marketplace_magalu,
-- multi_currency, accountant_portal, priority_support, unlimited_nf, unlimited_whatsapp

-- Insere o plano enterprise na tabela de planos (se existir)
-- A definição real está em src/planos.js; esta migração prepara o schema

-- Cria tabela de configuração de plano (se não existir)
CREATE TABLE IF NOT EXISTS plano_config (
    plano text PRIMARY KEY,
    limite_usuarios integer NOT NULL DEFAULT 3,
    limite_empresas integer NOT NULL DEFAULT 1,
    nf_mensal integer, -- NULL = ilimitado
    whatsapp_mensal integer, -- NULL = ilimitado
    created_at timestamptz DEFAULT now()
);

-- Insere/atualiza a configuração do Enterprise
INSERT INTO plano_config (plano, limite_usuarios, limite_empresas, nf_mensal, whatsapp_mensal)
VALUES ('enterprise', 20, 10, NULL, NULL)
ON CONFLICT (plano) DO UPDATE SET
    limite_usuarios = 20,
    limite_empresas = 10,
    nf_mensal = NULL,
    whatsapp_mensal = NULL;

-- Cria tabela para tracking de recursos enterprise habilitados por empresa
CREATE TABLE IF NOT EXISTS enterprise_features (
    casa_id uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
    recurso text NOT NULL,
    habilitado boolean DEFAULT true,
    created_at timestamptz DEFAULT now(),
    PRIMARY KEY (casa_id, recurso)
);

-- Índices para performance
CREATE INDEX IF NOT EXISTS idx_enterprise_features_casa ON enterprise_features(casa_id);
CREATE INDEX IF NOT EXISTS idx_plano_config_plano ON plano_config(plano);

-- Comentários
COMMENT ON TABLE plano_config IS 'Configuração de limites por plano (usuários, empresas, NF, WhatsApp)';
COMMENT ON TABLE enterprise_features IS 'Recursos exclusivos do Enterprise habilitados por empresa (Open Finance, IVA Dual, marketplaces)';