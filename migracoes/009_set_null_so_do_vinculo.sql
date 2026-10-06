-- Chave estrangeira composta com ON DELETE SET NULL zera TODAS as colunas da
-- chave — inclusive casa_id, que é NOT NULL. Resultado: apagar um produto,
-- cliente, fornecedor ou pessoa que tenha lançamento ligado falhava; apagar a
-- casa inteira dependia da ordem em que o Postgres dispara a cascata (e falhou
-- no dia em que venda_item passou a apontar para produto). Sem isto não dá
-- para cumprir o pedido de exclusão da LGPD.
--
-- Postgres 15+ aceita SET NULL (coluna): zera só o vínculo e mantém casa_id.
-- Refaz todas as chaves assim, lendo a definição do próprio catálogo.
DO $$
DECLARE
  k record;
  coluna text;
  nova text;
BEGIN
  FOR k IN
    SELECT c.conname, c.conrelid::regclass AS tabela, c.conkey, pg_get_constraintdef(c.oid) AS def
      FROM pg_constraint c
     WHERE c.contype = 'f'
       AND c.confdeltype = 'n'                      -- ON DELETE SET NULL
       AND array_length(c.conkey, 1) > 1
       AND c.connamespace = current_schema()::regnamespace   -- public em produção; sandbox no teste
       AND pg_get_constraintdef(c.oid) NOT LIKE '%SET NULL (%'
  LOOP
    -- a coluna do vínculo é a primeira; casa_id é a segunda
    SELECT a.attname INTO coluna
      FROM pg_attribute a WHERE a.attrelid = k.tabela AND a.attnum = k.conkey[1];
    nova := replace(k.def, 'ON DELETE SET NULL', format('ON DELETE SET NULL (%I)', coluna));
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', k.tabela, k.conname);
    EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s', k.tabela, k.conname, nova);
    RAISE NOTICE '% . %: SET NULL (%)', k.tabela, k.conname, coluna;
  END LOOP;
END $$;
