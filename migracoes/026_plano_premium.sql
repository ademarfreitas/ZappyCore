-- Quarto plano: +Empresa Premium (R$ 99,00). O preço mora em src/planos.js;
-- aqui só o banco passa a aceitar o nome.
ALTER TABLE casa DROP CONSTRAINT IF EXISTS casa_plano_check;
ALTER TABLE casa ADD CONSTRAINT casa_plano_check CHECK (plano IN ('pessoal', 'plus', 'pro', 'premium'));
