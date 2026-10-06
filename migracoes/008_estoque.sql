-- Estoque ligado à venda.
--
-- O produto é achado pela CHAVE, não pelo nome: "vendi 3 camisetas" e
-- "chegaram 50 Camiseta" têm que baixar e somar no mesmo produto. A chave é
-- calculada na aplicação (minúsculas, sem acento, cada palavra no singular),
-- porque plural em português não cabe numa função SQL honesta.
ALTER TABLE produto ADD COLUMN IF NOT EXISTS chave text;
UPDATE produto SET chave = lower(nome) WHERE chave IS NULL;
ALTER TABLE produto ALTER COLUMN chave SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS produto_chave ON produto (casa_id, chave);

-- Histórico de estoque lido por produto, do mais novo para o mais velho.
CREATE INDEX IF NOT EXISTS estoque_venda ON estoque_movimento (venda_id) WHERE venda_id IS NOT NULL;
