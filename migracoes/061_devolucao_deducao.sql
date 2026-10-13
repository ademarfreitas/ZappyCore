-- DEVOLUÇÃO COMO DEDUÇÃO DA RECEITA E REEMBOLSO NA FORMA ORIGINAL
-- (auditoria 07/10/2026, itens 5 e 6; "reembolso no cartão não abate as parcelas").
--
-- ESTA MIGRAÇÃO MUDA DADO DE PRODUÇÃO:
--   · o dinheiro devolvido no balcão (movimento de categoria 'devolucao' ligado
--     a uma devolução do PDV) passa para a categoria nova 'reembolso', que fica
--     FORA da DRE: é só o dinheiro saindo. A devolução em si passa a abater a
--     receita no mês em que aconteceu, lida da tabela devolucao (todas as
--     formas, inclusive vale-troca e caderneta, que antes não abatiam nada).
--     Efeito: o resultado de meses passados com devolução muda.
--   · cada devolução antiga ganha uma linha em devolucao_forma (a forma e o
--     valor que ela já tinha).
--   · a devolução antiga abatida da caderneta tinha diminuído a conta a
--     receber (e, com ela, a receita do mês da venda). Para a dedução não
--     contar duas vezes, ela ganha uma linha em devolucao_abatimento que
--     devolve essa receita ao mês da venda. O abatimento antigo não guardou
--     QUAL conta foi tocada: usa-se o mês da venda devolvida (o mais provável).
--
-- Idempotente: as inserções só acontecem para o que ainda não tem a linha.

INSERT INTO categoria (id, rotulo, escopo, tipo_dre, grupo_gerencial)
VALUES ('reembolso', 'Reembolso de devolução', 'negocio', NULL, 'fora')
ON CONFLICT (id) DO NOTHING;

UPDATE movimento m SET categoria = 'reembolso'
 WHERE m.categoria = 'devolucao' AND m.venda_id IS NOT NULL
   AND EXISTS (SELECT 1 FROM devolucao d WHERE d.venda_id = m.venda_id AND d.casa_id = m.casa_id);

-- as formas novas: cashback (crédito do cliente) e a devolução repartida em várias formas
ALTER TABLE devolucao DROP CONSTRAINT IF EXISTS devolucao_reembolso_check;
ALTER TABLE devolucao ADD CONSTRAINT devolucao_reembolso_check
  CHECK (reembolso IN ('dinheiro', 'pix', 'debito', 'credito', 'vale', 'caderneta', 'cashback', 'misto'));
ALTER TABLE caixa_operacao DROP CONSTRAINT IF EXISTS caixa_operacao_forma_check;
ALTER TABLE caixa_operacao ADD CONSTRAINT caixa_operacao_forma_check
  CHECK (forma IS NULL OR forma IN ('dinheiro', 'debito', 'credito', 'pix', 'caderneta', 'vale', 'cashback'));
ALTER TABLE cashback_movimento DROP CONSTRAINT IF EXISTS cashback_movimento_tipo_check;
ALTER TABLE cashback_movimento ADD CONSTRAINT cashback_movimento_tipo_check
  CHECK (tipo IN ('credito', 'bonus', 'estorno', 'reembolso'));

-- Como cada devolução foi paga: uma linha por forma (a venda dividida devolve
-- na proporção de cada forma). A dedução da receita soma daqui, menos o que
-- voltou como cashback (cashback usado já era desconto, nunca foi receita).
CREATE TABLE IF NOT EXISTS devolucao_forma (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id      uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  devolucao_id uuid NOT NULL REFERENCES devolucao (id) ON DELETE CASCADE,
  forma        text NOT NULL CHECK (forma IN ('dinheiro', 'pix', 'debito', 'credito', 'vale', 'cashback', 'caderneta')),
  valor        numeric(14,2) NOT NULL CHECK (valor > 0),
  vale_id      uuid,
  criado_em    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS devolucao_forma_dev ON devolucao_forma (devolucao_id);

INSERT INTO devolucao_forma (casa_id, devolucao_id, forma, valor, vale_id, criado_em)
SELECT d.casa_id, d.id, d.reembolso, d.valor, d.vale_id, d.criado_em
  FROM devolucao d
 WHERE d.reembolso IN ('dinheiro', 'pix', 'debito', 'credito', 'vale', 'caderneta')
   AND NOT EXISTS (SELECT 1 FROM devolucao_forma f WHERE f.devolucao_id = d.id);

-- O que a devolução tirou de uma conta a receber (caderneta ou parcela da
-- maquininha ainda não depositada). Diminuir a conta diminui a receita do mês
-- da VENDA; esta linha devolve essa receita àquele mês (competencia), e a
-- dedução fica no mês da devolução.
CREATE TABLE IF NOT EXISTS devolucao_abatimento (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id      uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  devolucao_id uuid NOT NULL REFERENCES devolucao (id) ON DELETE CASCADE,
  movimento_id uuid REFERENCES movimento (id) ON DELETE SET NULL,
  tipo         text NOT NULL CHECK (tipo IN ('caderneta', 'cartao')),
  valor        numeric(14,2) NOT NULL CHECK (valor > 0),
  competencia  date NOT NULL
);
CREATE INDEX IF NOT EXISTS devolucao_abatimento_comp ON devolucao_abatimento (casa_id, competencia);

INSERT INTO devolucao_abatimento (casa_id, devolucao_id, tipo, valor, competencia)
SELECT d.casa_id, d.id, 'caderneta', d.valor, v.data
  FROM devolucao d JOIN venda v ON v.id = d.venda_id
 WHERE d.reembolso = 'caderneta'
   AND NOT EXISTS (SELECT 1 FROM devolucao_abatimento a WHERE a.devolucao_id = d.id);

-- O dia da devolução (o do caixa, no fuso da loja): é o mês da dedução e do
-- CMV devolvido. As antigas recebem o dia em que foram gravadas.
ALTER TABLE devolucao ADD COLUMN IF NOT EXISTS data date;
UPDATE devolucao SET data = (criado_em AT TIME ZONE 'America/Sao_Paulo')::date WHERE data IS NULL;
ALTER TABLE devolucao ALTER COLUMN data SET DEFAULT ((now() AT TIME ZONE 'America/Sao_Paulo')::date);
ALTER TABLE devolucao ALTER COLUMN data SET NOT NULL;
DROP INDEX IF EXISTS devolucao_periodo;
CREATE INDEX IF NOT EXISTS devolucao_periodo_data ON devolucao (casa_id, data);
