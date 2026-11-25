-- O ambiente do contador, etapas 3 a 5: o que o vínculo precisa guardar a mais.
--
--   prazo_meses          o prazo que a EMPRESA escolheu ao pedir pelo código do
--                        escritório (o vínculo nasce pendente e só ganha o prazo
--                        de acesso, expira_em, quando o escritório aceita);
--   aceito_por_usuario   quem, do escritório, aceitou (convite ou código) — o
--                        dono vê o nome na tela de vínculos;
--   aceito_em            quando.
--
-- No estado 'pendente', expira_em é o fim do PEDIDO (15 dias depois de pedido_em);
-- só 'ativo' e 'pausado' usam expira_em como fim do ACESSO. O acesso (autoriza.js)
-- nunca olha para 'pendente', então nada muda para quem já tem vínculo.
-- Idempotente; não cita o esquema.

ALTER TABLE escritorio_vinculo ADD COLUMN IF NOT EXISTS prazo_meses smallint CHECK (prazo_meses IS NULL OR prazo_meses BETWEEN 1 AND 24);
ALTER TABLE escritorio_vinculo ADD COLUMN IF NOT EXISTS aceito_por_usuario uuid REFERENCES escritorio_usuario (id) ON DELETE SET NULL;
ALTER TABLE escritorio_vinculo ADD COLUMN IF NOT EXISTS aceito_em timestamptz;

-- achar os pedidos pendentes de uma empresa (tela do titular) e de um escritório (tela do escritório)
CREATE INDEX IF NOT EXISTS escritorio_vinculo_pendente_casa ON escritorio_vinculo (casa_id) WHERE estado = 'pendente';
CREATE INDEX IF NOT EXISTS escritorio_vinculo_pendente_escritorio ON escritorio_vinculo (escritorio_id) WHERE estado = 'pendente';
