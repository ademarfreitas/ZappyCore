-- Um número de WhatsApp só (26/09/2026).
--
-- A distribuição de clientes entre vários números (025) não entrou em produção:
-- saem a tabela de números e a "morada" da empresa num número. Fica a contagem
-- de mensagens por mês e por empresa (envio_mes), que é o custo real de cada
-- cliente desde que a Meta passou a cobrar cada resposta (01/10/2026).
-- Nada disso chegou a ser usado por código publicado.
ALTER TABLE casa DROP COLUMN IF EXISTS numero_whatsapp;
DROP TABLE IF EXISTS numero_whatsapp;
