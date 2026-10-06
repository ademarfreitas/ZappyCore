-- Custos da plataforma, para o console (/admin → Custos).
--
-- 1) PREMISSAS: os preços que transformam uso em dinheiro (câmbio, preço da
--    mensagem da Meta, tokens do Claude, minuto de áudio da Groq, nota fiscal).
--    Ficam no banco para mudar pelo console quando o fornecedor mudar o preço,
--    sem publicar. O uso (mensagens, tokens, segundos, notas) já é medido.
--
-- 2) CUSTOS FIXOS: o que se paga todo mês independente de uso (Cloud Run,
--    Neon, plano da Focus, domínio…). Rateados igualmente entre os clientes
--    pagantes do mês — é o que diz quanto cada plano precisa render.

CREATE TABLE IF NOT EXISTS admin_parametro (
  chave         text PRIMARY KEY CHECK (chave IN ('cambio_usd', 'meta_preco_mensagem', 'meta_franquia', 'meta_cobra_desde',
                  'claude_entrada_usd_milhao', 'claude_saida_usd_milhao', 'groq_audio_usd_hora', 'nota_fiscal_reais')),
  valor         text NOT NULL CHECK (length(valor) <= 20),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
INSERT INTO admin_parametro (chave, valor) VALUES
  ('cambio_usd', '5.50'),
  ('meta_preco_mensagem', '0.035'),
  ('meta_franquia', '1000'),
  ('meta_cobra_desde', '2026-10-01'),
  ('claude_entrada_usd_milhao', '5'),
  ('claude_saida_usd_milhao', '25'),
  ('groq_audio_usd_hora', '0.04'),
  ('nota_fiscal_reais', '0.14')
ON CONFLICT (chave) DO NOTHING;

CREATE TABLE IF NOT EXISTS admin_custo_fixo (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome          text NOT NULL CHECK (length(nome) BETWEEN 2 AND 60),
  fornecedor    text CHECK (fornecedor IS NULL OR length(fornecedor) <= 60),
  valor_mensal  numeric(12,2) NOT NULL CHECK (valor_mensal >= 0 AND valor_mensal <= 1000000),
  ativo         boolean NOT NULL DEFAULT true,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
