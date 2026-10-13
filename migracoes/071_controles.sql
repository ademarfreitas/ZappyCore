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
