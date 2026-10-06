-- PDV completo: o dinheiro no lugar certo, maquininha (simulada), devolução e
-- vale-troca, aprovação do gerente e o que o relatório do caixa precisa.
--
-- 1) CARTEIRA.PAPEL: as contas do PDV — gaveta (dinheiro do caixa), banco (Pix),
--    maquininha (o que a operadora vai depositar), vales (crédito de troca dos
--    clientes, um passivo) e cofre (para onde vai a sangria). A carteira
--    padrão do resto do sistema continua sendo a sem papel.
-- 2) CATEGORIAS: taxas de cartão, devolução de venda, diferença de caixa e
--    transferência (sangria/suprimento movem dinheiro, não são gasto).
-- 3) MOVIMENTO.AUTO_LIQUIDA: recebível de cartão e a taxa — dão baixa sozinhos
--    no dia do depósito da maquininha (não viram "conta atrasada").
-- 4) VENDA_PAGAMENTO: vale-troca como forma; bandeira e autorização do cartão
--    (o que a NFC-e e a conciliação pedem); a taxa e o dia do depósito.
-- 5) CAIXA_OPERACAO: recebimento de caderneta e devolução no caixa entram no
--    esperado da gaveta; aprovação do gerente fica registrada.
-- 6) VALE (vale-troca) e DEVOLUCAO (com os itens).
-- 7) CASA.PDV_CONFIG: taxas e prazos da maquininha, limite de desconto, o PIN
--    do gerente (só o hash).

ALTER TABLE carteira ADD COLUMN IF NOT EXISTS papel text;
ALTER TABLE carteira ADD CONSTRAINT carteira_papel CHECK (papel IS NULL OR papel IN ('gaveta', 'banco', 'maquininha', 'vales', 'cofre')) NOT VALID;
CREATE UNIQUE INDEX IF NOT EXISTS carteira_papel_unico ON carteira (casa_id, papel) WHERE papel IS NOT NULL;

INSERT INTO categoria (id, rotulo, escopo) VALUES
  ('taxas_cartao', 'Taxas de cartão', 'negocio'),
  ('devolucao', 'Devolução de venda', 'negocio'),
  ('quebra_caixa', 'Diferença de caixa', 'negocio'),
  ('transferencia_neg', 'Transferência entre contas', 'negocio')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE movimento ADD COLUMN IF NOT EXISTS auto_liquida boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS movimento_auto_liquida ON movimento (casa_id, data_caixa) WHERE auto_liquida AND situacao = 'pendente';

ALTER TABLE venda_pagamento DROP CONSTRAINT IF EXISTS venda_pagamento_forma_check;
ALTER TABLE venda_pagamento ADD CONSTRAINT venda_pagamento_forma_check CHECK (forma IN ('dinheiro', 'debito', 'credito', 'pix', 'caderneta', 'vale'));
ALTER TABLE venda_pagamento ADD COLUMN IF NOT EXISTS bandeira    text CHECK (bandeira IS NULL OR length(bandeira) <= 20);
ALTER TABLE venda_pagamento ADD COLUMN IF NOT EXISTS autorizacao text CHECK (autorizacao IS NULL OR length(autorizacao) <= 40);
ALTER TABLE venda_pagamento ADD COLUMN IF NOT EXISTS taxa        numeric(14,2) NOT NULL DEFAULT 0 CHECK (taxa >= 0);
ALTER TABLE venda_pagamento ADD COLUMN IF NOT EXISTS liquida_em  date;
ALTER TABLE venda_pagamento ADD COLUMN IF NOT EXISTS vale_id     uuid;

ALTER TABLE caixa_operacao DROP CONSTRAINT IF EXISTS caixa_operacao_tipo_check;
ALTER TABLE caixa_operacao ADD CONSTRAINT caixa_operacao_tipo_check
  CHECK (tipo IN ('sangria', 'suprimento', 'cancelamento', 'recebimento', 'devolucao', 'aprovacao'));
ALTER TABLE caixa_operacao ADD COLUMN IF NOT EXISTS forma text CHECK (forma IS NULL OR forma IN ('dinheiro', 'debito', 'credito', 'pix', 'caderneta', 'vale'));
ALTER TABLE caixa_operacao ADD COLUMN IF NOT EXISTS referencia uuid;

CREATE TABLE IF NOT EXISTS vale (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id     uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  codigo      text NOT NULL CHECK (codigo ~ '^[A-Z0-9]{8}$'),
  cliente_id  uuid,
  valor       numeric(14,2) NOT NULL CHECK (valor > 0),
  saldo       numeric(14,2) NOT NULL CHECK (saldo >= 0),
  validade    date,
  criado_em   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (casa_id, codigo),
  UNIQUE (id, casa_id),
  FOREIGN KEY (cliente_id, casa_id) REFERENCES cliente (id, casa_id) ON DELETE SET NULL (cliente_id)
);

CREATE TABLE IF NOT EXISTS devolucao (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id      uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  numero       integer NOT NULL,
  venda_id     uuid,
  sessao_id    uuid,
  valor        numeric(14,2) NOT NULL CHECK (valor > 0),
  reembolso    text NOT NULL CHECK (reembolso IN ('dinheiro', 'pix', 'debito', 'credito', 'vale', 'caderneta')),
  vale_id      uuid,
  motivo       text CHECK (motivo IS NULL OR length(motivo) <= 200),
  pessoa_id    uuid,
  aprovado_por text CHECK (aprovado_por IS NULL OR length(aprovado_por) <= 80),
  criado_em    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (casa_id, numero)
);
CREATE INDEX IF NOT EXISTS devolucao_venda ON devolucao (venda_id);

CREATE TABLE IF NOT EXISTS devolucao_item (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  devolucao_id  uuid NOT NULL REFERENCES devolucao (id) ON DELETE CASCADE,
  casa_id       uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  venda_item_id uuid,
  produto_id    uuid,
  descricao     text NOT NULL,
  quantidade    numeric(14,3) NOT NULL CHECK (quantidade > 0),
  valor         numeric(14,2) NOT NULL CHECK (valor >= 0)
);

ALTER TABLE casa ADD COLUMN IF NOT EXISTS pdv_config jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE venda ADD COLUMN IF NOT EXISTS desconto_aprovado_por text;
