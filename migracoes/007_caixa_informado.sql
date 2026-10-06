-- Quanto o dono diz que tem no caixa.
--
-- O sistema só conhece o que foi lançado nele; o dinheiro que já estava no
-- banco antes do primeiro "vendi" é invisível. Sem isto, a projeção de caixa
-- parte de um saldo inventado e o painel afirma "vai faltar dinheiro" para quem
-- tem dinheiro sobrando.
--
-- Guarda o AJUSTE, não o saldo: ajuste = informado − (o que o livro somava
-- naquele instante). Daí em diante saldo = livro + ajuste, sem depender de data
-- de lançamento, e pagamento parcial entra certo.
ALTER TABLE casa ADD COLUMN IF NOT EXISTS caixa_informado    numeric(14,2);
ALTER TABLE casa ADD COLUMN IF NOT EXISTS caixa_ajuste       numeric(14,2);
ALTER TABLE casa ADD COLUMN IF NOT EXISTS caixa_informado_em timestamptz;
