-- Mais maquininhas no PDV (pdv/maquininha.js) e o achado 12 da auditoria de 07/10.
--
-- 1. Provedores novos: Stone (Connect 2.0, pela API da Pagar.me) e Cielo LIO
--    (integração remota). As credenciais ficam cifradas em casa.pdv_config,
--    como a do Mercado Pago — nunca nesta tabela.
-- 2. `consultado_em`: a Stone pede que a consulta do pedido seja só para
--    resiliência (o aviso vem por webhook); o PDV pergunta a cada 1,5 s, então
--    guardamos quando foi a última consulta ao provedor para espaçar.
-- 3. Achado 12: uma cobrança aprovada podia pagar uma SEGUNDA venda depois que a
--    primeira foi cancelada e o estorno falhou (o cancelamento apaga a venda e o
--    venda_id volta a nulo). `usada_em` marca, para sempre, que a cobrança já
--    pagou uma venda; o servidor recusa usar de novo.
--
-- MUDA DADO EXISTENTE (idempotente): marca `usada_em` nas cobranças que já
-- pagaram uma venda (venda_id preenchido) ou que foram estornadas. As
-- aprovadas sem venda continuam livres (a venda ainda pode ser concluída).

ALTER TABLE pdv_cobranca DROP CONSTRAINT IF EXISTS pdv_cobranca_provedor_check;
ALTER TABLE pdv_cobranca ADD CONSTRAINT pdv_cobranca_provedor_check
  CHECK (provedor IN ('simulada', 'mercadopago', 'stone', 'cielo'));

ALTER TABLE pdv_cobranca ADD COLUMN IF NOT EXISTS usada_em timestamptz;
ALTER TABLE pdv_cobranca ADD COLUMN IF NOT EXISTS consultado_em timestamptz;

UPDATE pdv_cobranca SET usada_em = atualizado_em
 WHERE usada_em IS NULL AND (venda_id IS NOT NULL OR estado = 'estornado');

-- o aviso (webhook) do provedor acha a cobrança pelo id do pedido lá
CREATE INDEX IF NOT EXISTS pdv_cobranca_ext ON pdv_cobranca (provedor, ext_id) WHERE ext_id IS NOT NULL;
