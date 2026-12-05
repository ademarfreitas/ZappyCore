-- 083: Otimização Fiscal — simulações salvas
-- Armazena simulações de regime tributário para histórico e comparação temporal.

CREATE TABLE IF NOT EXISTS simulacao_fiscal (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 casa_id UUID NOT NULL REFERENCES casa(id),
 tipo TEXT NOT NULL CHECK (tipo IN ('comparacao_regimes', 'das_estimado', 'sublimite', 'reforma')),
 parametros_json JSONB NOT NULL DEFAULT '{}',
 resultado_json JSONB NOT NULL,
 regime_atual TEXT,
 regime_recomendado TEXT,
 economia_anual NUMERIC(15,2),
 criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
 pessoa_id UUID REFERENCES pessoa(id)
);

CREATE INDEX IF NOT EXISTS idx_simulacao_fiscal_casa ON simulacao_fiscal(casa_id);
CREATE INDEX IF NOT EXISTS idx_simulacao_fiscal_tipo ON simulacao_fiscal(casa_id, tipo);
CREATE INDEX IF NOT EXISTS idx_simulacao_fiscal_data ON simulacao_fiscal(criado_em DESC);