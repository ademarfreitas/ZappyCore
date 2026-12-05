-- 081: Benchmarking Setorial Anonimizado
-- Tabelas para agregação de KPIs anonimizados por setor+estado.
-- Dados são opt-in, winsorizados (P1-P99), e requerem mínimo de 10 empresas por bucket.

CREATE TABLE IF NOT EXISTS benchmark_config (
 casa_id UUID PRIMARY KEY REFERENCES casa(id),
 opt_in BOOLEAN NOT NULL DEFAULT false,
 criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
 atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS benchmark_kpi_mensal (
 setor TEXT NOT NULL,
 estado TEXT NOT NULL,
 mes TEXT NOT NULL CHECK (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
 kpi TEXT NOT NULL,
 empresas_count INT NOT NULL CHECK (empresas_count >= 10),
 p10 NUMERIC(15,2) NOT NULL,
 p25 NUMERIC(15,2) NOT NULL,
 mediana NUMERIC(15,2) NOT NULL,
 p75 NUMERIC(15,2) NOT NULL,
 p90 NUMERIC(15,2) NOT NULL,
 media NUMERIC(15,2) NOT NULL,
 criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY (setor, estado, mes, kpi)
);

CREATE INDEX IF NOT EXISTS idx_benchmark_kpi_mes ON benchmark_kpi_mensal(mes);
CREATE INDEX IF NOT EXISTS idx_benchmark_kpi_setor ON benchmark_kpi_mensal(setor, estado);

-- Pix notifications table (for Smart Reconciliation)
CREATE TABLE IF NOT EXISTS pix_notificacao (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 casa_id UUID NOT NULL REFERENCES casa(id),
 txid TEXT NOT NULL,
 valor NUMERIC(15,2) NOT NULL CHECK (valor > 0),
 pagador_nome TEXT,
 pagador_documento TEXT,
 recebido_em TIMESTAMPTZ NOT NULL DEFAULT now(),
 fonte TEXT NOT NULL DEFAULT 'webhook' CHECK (fonte IN ('webhook', 'whatsapp', 'manual')),
 end_to_end_id TEXT,
 movimento_id UUID REFERENCES movimento(id),
 conciliado_em TIMESTAMPTZ,
 situacao TEXT NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente', 'conciliado', 'ignorado')),
 criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(casa_id, txid)
);

CREATE INDEX IF NOT EXISTS idx_pix_notif_casa ON pix_notificacao(casa_id);
CREATE INDEX IF NOT EXISTS idx_pix_notif_pendente ON pix_notificacao(casa_id) WHERE movimento_id IS NULL;