-- Índices que a varredura de 2026-10 achou faltando nas consultas mais usadas:
--
-- · movimento (casa_id, cliente_id): "quanto o cliente deve" — ficha e CRM
--   (todo cliente), caderneta do PDV, cobrança, linha do tempo. Sem ele, cada
--   ficha lia todos os lançamentos da empresa.
-- · movimento (venda_id): cancelar venda, devolução, recibo, faturas da venda.
-- · estoque_movimento (casa_id, criado_em) só das entradas: "chegou mercadoria"
--   do CRM (as entradas dos últimos 7 dias).
-- · pdv_cobranca (estado, criado_em) só das que esperam: a limpeza das
--   cobranças de maquininha esquecidas.
CREATE INDEX IF NOT EXISTS movimento_cliente ON movimento (casa_id, cliente_id) WHERE cliente_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS movimento_venda ON movimento (venda_id) WHERE venda_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS estoque_entradas ON estoque_movimento (casa_id, criado_em) WHERE tipo = 'entrada';
CREATE INDEX IF NOT EXISTS pdv_cobranca_esperando ON pdv_cobranca (criado_em) WHERE estado = 'aguardando';
