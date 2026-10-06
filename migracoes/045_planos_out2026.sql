-- Os planos de out/2026 (PLANOS.md): Essencial, Empresa+, Empresa+ PDV e
-- Empresa+ CRM. Os códigos antigos (+Empresa Plus, Pro e Premium) viram
-- "empresa" — o equivalente mais próximo, com tudo o que eles tinham.
-- Sem teste grátis: a conta nova nasce somente leitura e libera com o
-- primeiro pagamento confirmado.
--
-- Multiempresa: uma empresa pode ter MATRIZ (a conta principal, que assina e
-- paga). A filial usa o plano da matriz e quem entra nela vem da matriz
-- (sessao.dono_pessoa_id guarda quem trocou de empresa).
--
-- Mensagens no WhatsApp por mês (o Essencial tem 50): contadas por empresa.

-- a regra velha sai ANTES de trocar os códigos (ela não aceita "empresa")
ALTER TABLE casa DROP CONSTRAINT IF EXISTS casa_plano_check;
UPDATE casa SET plano = 'empresa' WHERE plano IN ('plus', 'pro', 'premium');
ALTER TABLE casa ADD CONSTRAINT casa_plano_check CHECK (plano IN ('nenhum', 'essencial', 'empresa', 'pdv', 'crm'));

ALTER TABLE assinatura DROP CONSTRAINT IF EXISTS assinatura_plano_check;
UPDATE assinatura SET plano = 'empresa' WHERE plano IN ('plus', 'pro', 'premium');
ALTER TABLE assinatura ADD CONSTRAINT assinatura_plano_check CHECK (plano IN ('essencial', 'empresa', 'pdv', 'crm'));

UPDATE plano_historico SET de = 'empresa' WHERE de IN ('plus', 'pro', 'premium');
UPDATE plano_historico SET para = 'empresa' WHERE para IN ('plus', 'pro', 'premium');

-- multiempresa
ALTER TABLE casa ADD COLUMN IF NOT EXISTS matriz_id uuid REFERENCES casa (id) ON DELETE CASCADE;
ALTER TABLE casa DROP CONSTRAINT IF EXISTS casa_matriz_nao_ela;
ALTER TABLE casa ADD CONSTRAINT casa_matriz_nao_ela CHECK (matriz_id IS NULL OR matriz_id <> id);
CREATE INDEX IF NOT EXISTS casa_filiais ON casa (matriz_id) WHERE matriz_id IS NOT NULL;
ALTER TABLE sessao ADD COLUMN IF NOT EXISTS dono_pessoa_id uuid;

-- mensagens no WhatsApp por empresa e mês
CREATE TABLE IF NOT EXISTS uso_whatsapp (
  casa_id    uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  mes        text NOT NULL CHECK (mes ~ '^[0-9]{4}-[0-9]{2}$'),
  mensagens  integer NOT NULL DEFAULT 0,
  avisado_em date,
  PRIMARY KEY (casa_id, mes)
);
