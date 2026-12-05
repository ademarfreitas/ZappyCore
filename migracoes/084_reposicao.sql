-- 084: Otimização da sugestão de reposição
--
-- A consulta original em src/reposicao.js (sugestoes()) usava uma subconsulta
-- correlacionada dentro do SELECT: para cada produto ativo da empresa, rodava
-- um SUM(venda_item.quantidade) JOIN venda dos últimos 60 dias. Com 500
-- produtos e histórico crescendo, eram 500 varreduras individuais.
--
-- A reescrita troca a subconsulta por um CTE que agrega venda_item × venda
-- dos últimos 60 dias agrupado por produto_id numa única passagem e depois
-- casa com a tabela de produto via LEFT JOIN. O resultado é idêntico; o
-- tempo cai de segundos para milissegundos.
--
-- O índice novo cobre o JOIN entre venda_item e venda pela ótica da venda
-- (venda_id + produto_id + quantidade), permitindo index-only scan quando o
-- plano filtra primeiro pelas vendas recentes (venda_periodo já cobre
-- casa_id, data WHERE status='confirmada') e depois busca os itens.

CREATE INDEX CONCURRENTLY IF NOT EXISTS venda_item_venda_produto
    ON venda_item (venda_id, produto_id, quantidade)
 WHERE produto_id IS NOT NULL;