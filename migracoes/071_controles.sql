-- Frente 7 (controles e relatórios).
--
-- Sobra de caixa: o dinheiro a mais na gaveta no fechamento entrava como
-- "venda" — inflava o faturamento, a DRE e o teto do MEI sem venda nenhuma.
-- Agora é uma categoria própria: fora da receita (tipo_dre vazio, como o
-- pró-labore) e, na DRE gerencial, no resultado financeiro.
-- Não muda dado existente: as sobras antigas continuam como estavam.
INSERT INTO categoria (id, rotulo, escopo) VALUES ('sobra_caixa', 'Sobra de caixa', 'negocio')
ON CONFLICT (id) DO NOTHING;
UPDATE categoria SET grupo_gerencial = 'financeiro' WHERE id = 'sobra_caixa' AND grupo_gerencial IS NULL;

-- Recebeu a mais: o excedente vira crédito do cliente (vale de origem
-- 'credito'), não venda. O dinheiro entra como "adiantamento de cliente",
-- fora do faturamento; a receita entra quando ele usa o crédito numa compra.
INSERT INTO categoria (id, rotulo, escopo) VALUES ('adiantamento_cliente', 'Adiantamento de cliente', 'negocio')
ON CONFLICT (id) DO NOTHING;
UPDATE categoria SET grupo_gerencial = 'fora' WHERE id = 'adiantamento_cliente' AND grupo_gerencial IS NULL;
ALTER TABLE vale DROP CONSTRAINT IF EXISTS vale_origem_ck;
ALTER TABLE vale ADD CONSTRAINT vale_origem_ck CHECK (origem IN ('troca', 'cashback', 'credito'));

-- Resumo do mês narrado no WhatsApp (resumo-mes.js): sai uma vez por empresa
-- e mês, controlado pela mesma tabela do resumo diário.
ALTER TABLE envio_diario DROP CONSTRAINT IF EXISTS envio_diario_tipo_check;
ALTER TABLE envio_diario ADD CONSTRAINT envio_diario_tipo_check CHECK (tipo IN ('resumo', 'resumo_mes'));
