-- Dinheiro que entrou ou saiu tem que ter DATA.
--
-- O saldo do Extrato e do Livro caixa soma só o que tem data de baixa (é por
-- ela que o dinheiro cai num dia e num mês); o Painel, o Fluxo de caixa e a
-- pergunta "quanto tenho em caixa" somavam tudo o que estava baixado. Uma
-- conta marcada como paga SEM data entrava num saldo e não no outro, e as
-- telas mostravam números diferentes (achado: 4 recebimentos antigos, R$ 3.635).
--
-- 1. Os antigos sem data ganham a data em que foram lançados.
-- 2. Daqui para frente o banco recusa: valor baixado exige data de baixa.
UPDATE movimento
   SET baixado_em = criado_em::date
 WHERE valor_baixado > 0 AND baixado_em IS NULL;

ALTER TABLE movimento ADD CONSTRAINT movimento_baixa_com_data
  CHECK (valor_baixado = 0 OR baixado_em IS NOT NULL);
