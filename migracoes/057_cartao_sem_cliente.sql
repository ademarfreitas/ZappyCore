-- O recebível do cartão vendido no PDV é dívida da operadora, não do cliente.
-- As vendas no cartão com cliente gravavam o cliente nas parcelas, e ele aparecia
-- em "contas a receber", em "quem me deve", no limite de crédito e podia
-- "pagar" na caderneta o que a maquininha ia depositar. A venda continua
-- ligada ao cliente (venda.cliente_id); só as parcelas do cartão perdem o vínculo.
UPDATE movimento SET cliente_id = NULL
 WHERE auto_liquida AND tipo = 'entrada' AND cliente_id IS NOT NULL;
