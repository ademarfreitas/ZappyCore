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

-- Fiscal: numeração separada para homologação. Até aqui um contador só servia
-- aos dois ambientes — os testes em homologação consumiam números e a primeira
-- nota de produção saía com um buraco na sequência.
-- Muda dado existente (idempotente): a empresa que está em homologação continua
-- a sequência de lá no contador novo; o de produção volta a 1 se ela ainda não
-- emitiu nota direta em produção.
ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS proximo_nfce_homologacao bigint NOT NULL DEFAULT 1;
ALTER TABLE fiscal_config ADD COLUMN IF NOT EXISTS proximo_dps_homologacao bigint NOT NULL DEFAULT 1;
ALTER TABLE fiscal_config DROP CONSTRAINT IF EXISTS fiscal_config_proximo_nfce_homologacao;
ALTER TABLE fiscal_config ADD CONSTRAINT fiscal_config_proximo_nfce_homologacao CHECK (proximo_nfce_homologacao BETWEEN 1 AND 999999999);
ALTER TABLE fiscal_config DROP CONSTRAINT IF EXISTS fiscal_config_proximo_dps_homologacao;
ALTER TABLE fiscal_config ADD CONSTRAINT fiscal_config_proximo_dps_homologacao CHECK (proximo_dps_homologacao BETWEEN 1 AND 999999999999999);
UPDATE fiscal_config SET proximo_nfce_homologacao = proximo_nfce, proximo_dps_homologacao = proximo_dps
 WHERE ambiente = 'homologacao' AND proximo_nfce_homologacao = 1 AND proximo_dps_homologacao = 1;
UPDATE fiscal_config f SET proximo_nfce = 1
 WHERE f.ambiente = 'homologacao' AND f.proximo_nfce > 1
   AND NOT EXISTS (SELECT 1 FROM nota_fiscal n WHERE n.casa_id = f.casa_id AND n.ambiente = 'producao' AND n.modelo = 'nfce' AND n.emissor = 'sefaz');
UPDATE fiscal_config f SET proximo_dps = 1
 WHERE f.ambiente = 'homologacao' AND f.proximo_dps > 1
   AND NOT EXISTS (SELECT 1 FROM nota_fiscal n WHERE n.casa_id = f.casa_id AND n.ambiente = 'producao' AND n.dps_id IS NOT NULL);

-- O número da venda nunca volta: o maior número de venda já apagada (desfeita
-- ou cancelada) fica guardado, e a próxima venda passa dele (numero-venda.js).
-- Não muda dado existente.
ALTER TABLE casa ADD COLUMN IF NOT EXISTS venda_numero_max integer;
