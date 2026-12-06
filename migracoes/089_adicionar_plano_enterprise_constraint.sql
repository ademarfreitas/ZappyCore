-- 089: Adiciona 'enterprise' à constraint CHECK da coluna plano
--
-- A constraint existente em casa.plano só aceitava os valores:
-- 'nenhum', 'essencial', 'empresa', 'pdv', 'crm'
-- Com a criação do plano Enterprise (migração 086), é necessário
-- adicionar 'enterprise' aos valores aceitos pela constraint.

-- Remove a constraint antiga
ALTER TABLE casa DROP CONSTRAINT IF EXISTS casa_plano_check;

-- Recria com o novo valor 'enterprise' incluído
ALTER TABLE casa ADD CONSTRAINT casa_plano_check
 CHECK (plano IN ('nenhum', 'essencial', 'empresa', 'pdv', 'crm', 'enterprise'));