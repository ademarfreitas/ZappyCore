-- O plano de cada conta. A definição dos planos (o que cada um libera) fica no
-- código, em src/planos.js; aqui só o que foi contratado e até quando.
--
--   plano      — o contratado: pessoal, plus ou pro
--   plano_ate  — até quando o contratado vale (null = sem vencimento)
--   teste_ate  — até quando vale o teste grátis do +Empresa Plus
--
-- Vencido o plano ou o teste, a conta segue no Pessoal. Nada é apagado.
ALTER TABLE casa ADD COLUMN IF NOT EXISTS plano text NOT NULL DEFAULT 'pessoal'
  CHECK (plano IN ('pessoal', 'plus', 'pro'));
ALTER TABLE casa ADD COLUMN IF NOT EXISTS plano_ate date;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS plano_desde timestamptz;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS teste_ate date;

-- Contas que já existiam antes dos planos: ninguém perde o que já usava.
-- Ficam no Pro, sem vencimento, até a cobrança começar.
UPDATE casa SET plano = 'pro', plano_desde = now() WHERE plano_desde IS NULL;

-- Histórico de mudança de plano: quem, quando, de qual para qual. É a trilha
-- que a cobrança vai precisar, e o que responde "por que perdi acesso?".
CREATE TABLE IF NOT EXISTS plano_historico (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id   uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  de        text,
  para      text NOT NULL,
  ate       date,
  origem    text NOT NULL,     -- 'comando', 'cadastro', e depois 'pagamento'
  criado_em timestamptz NOT NULL DEFAULT now()
);
