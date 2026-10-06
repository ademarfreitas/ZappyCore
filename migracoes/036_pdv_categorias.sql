-- As categorias novas do PDV no DRE: taxa da maquininha, devolução de venda e
-- falta de caixa são despesas (diminuem o resultado). Transferência entre
-- contas (sangria, suprimento) não entra em total nenhum.
UPDATE categoria SET tipo_dre = 'despesa' WHERE id IN ('taxas_cartao', 'devolucao', 'quebra_caixa');
