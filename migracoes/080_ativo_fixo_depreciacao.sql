-- 080: Módulo de Ativos Fixos e Depreciação Linear (CPC 27 / PME)
-- Registra ativos fixos, calcula depreciação mensal linear e gera lançamento
-- automático no movimento. Integrado ao DRE via grupo_gerencial 'depreciacao'.

CREATE TABLE IF NOT EXISTS ativo_fixo (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id UUID NOT NULL REFERENCES casa(id),
  nome TEXT NOT NULL,
  conta_contabil TEXT,              -- ex: '1.2.3.01 Veículos'
  valor_aquisicao NUMERIC(15,2) NOT NULL CHECK (valor_aquisicao > 0),
  data_aquisicao DATE NOT NULL,
  vida_util_meses INT NOT NULL CHECK (vida_util_meses > 0),
  valor_residual NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (valor_residual >= 0),
  metodo TEXT NOT NULL DEFAULT 'linear' CHECK (metodo IN ('linear')),
  centro_custo_id UUID REFERENCES centro_custo(id),
  ativo BOOLEAN NOT NULL DEFAULT true,
  baixado_em TIMESTAMPTZ,
  motivo_baixa TEXT,
  observacao TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ativo_fixo_casa ON ativo_fixo(casa_id);
CREATE INDEX IF NOT EXISTS idx_ativo_fixo_ativo ON ativo_fixo(casa_id, ativo) WHERE ativo;

CREATE TABLE IF NOT EXISTS ativo_fixo_depreciacao (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ativo_id UUID NOT NULL REFERENCES ativo_fixo(id),
  mes TEXT NOT NULL CHECK (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  valor NUMERIC(15,2) NOT NULL CHECK (valor > 0),
  movimento_id UUID REFERENCES movimento(id),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(ativo_id, mes)
);

CREATE INDEX IF NOT EXISTS idx_ativo_dep_ativo ON ativo_fixo_depreciacao(ativo_id);
CREATE INDEX IF NOT EXISTS idx_ativo_dep_mes ON ativo_fixo_depreciacao(mes);

-- View consolidada para relatórios
CREATE OR REPLACE VIEW v_ativo_fixo_resumo AS
SELECT
  af.id,
  af.casa_id,
  af.nome,
  af.conta_contabil,
  af.valor_aquisicao,
  af.data_aquisicao,
  af.vida_util_meses,
  af.valor_residual,
  af.ativo,
  af.baixado_em,
  COALESCE(SUM(afd.valor), 0) AS depreciacao_acumulada,
  af.valor_aquisicao - COALESCE(SUM(afd.valor), 0) AS valor_contabil,
  ROUND((af.valor_aquisicao - af.valor_residual) / af.vida_util_meses, 2) AS depreciacao_mensal,
  GREATEST(0, af.vida_util_meses - COUNT(afd.id)) AS meses_restantes
FROM ativo_fixo af
LEFT JOIN ativo_fixo_depreciacao afd ON afd.ativo_id = af.id
GROUP BY af.id, af.casa_id, af.nome, af.conta_contabil,
         af.valor_aquisicao, af.data_aquisicao, af.vida_util_meses,
         af.valor_residual, af.ativo, af.baixado_em;