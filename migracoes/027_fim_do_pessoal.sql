-- Sai o plano Pessoal: o Zappy Core passa a ser só ERP (autônomo, micro e
-- pequena empresa). Entra o Essencial (R$ 29,90) como porta de entrada.
--
-- 'nenhum' = sem plano contratado. Conta nova começa assim, com o teste grátis
-- do Plus; terminado o teste (ou vencido o plano) sem contratar, a conta fica
-- SOMENTE LEITURA: vê painel e relatórios e exporta tudo, mas não lança nada
-- novo até contratar. Nada é apagado. (A regra mora em src/planos.js.)
ALTER TABLE casa DROP CONSTRAINT IF EXISTS casa_plano_check;
UPDATE casa SET plano = 'nenhum' WHERE plano = 'pessoal';
ALTER TABLE casa ALTER COLUMN plano SET DEFAULT 'nenhum';
ALTER TABLE casa ADD CONSTRAINT casa_plano_check CHECK (plano IN ('nenhum', 'essencial', 'plus', 'pro', 'premium'));
