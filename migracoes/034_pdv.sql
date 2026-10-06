-- PDV (frente de caixa): o caixa com turno, as formas de pagamento de cada
-- venda e o código de barras do produto.
--
-- 1) CAIXA_SESSAO: o turno de um operador — abre com o fundo de troco, fecha
--    com a conferência (o dinheiro contado contra o esperado). Um caixa aberto
--    por pessoa por vez.
-- 2) CAIXA_OPERACAO: sangria (tirar dinheiro da gaveta), suprimento (pôr
--    troco) e o registro das vendas canceladas no turno. Sangria não é gasto:
--    é dinheiro mudando de lugar — não entra no resultado.
-- 3) VENDA_PAGAMENTO: uma venda pode ser paga em várias formas (parte em
--    dinheiro, parte no Pix). Dinheiro guarda o troco. "caderneta" é a conta
--    do cliente (fiado): vira conta a receber.
-- 4) VENDA: de qual caixa saiu e o id de envio do PDV (a mesma venda mandada
--    duas vezes — clique duplo, internet que voltou — é gravada uma vez só).
-- 5) PRODUTO.CODIGO_BARRAS: GTIN/EAN (8 a 14 dígitos) — o leitor de código de
--    barras digita o número e o Enter; a nota fiscal também usa.

CREATE TABLE IF NOT EXISTS caixa_sessao (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id       uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  numero        integer NOT NULL,
  pessoa_id     uuid,
  operador      text NOT NULL CHECK (length(operador) BETWEEN 1 AND 80),
  aberto_em     timestamptz NOT NULL DEFAULT now(),
  fundo_troco   numeric(14,2) NOT NULL DEFAULT 0 CHECK (fundo_troco >= 0),
  fechado_em    timestamptz,
  contado       jsonb,            -- {dinheiro, pix, debito, credito} informado no fechamento
  esperado      jsonb,            -- o que o sistema calculou, gravado no fechamento
  diferenca     numeric(14,2),    -- dinheiro contado − esperado
  observacao    text CHECK (observacao IS NULL OR length(observacao) <= 300),
  UNIQUE (casa_id, numero),
  UNIQUE (id, casa_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS caixa_um_aberto_por_pessoa ON caixa_sessao (casa_id, pessoa_id) WHERE fechado_em IS NULL;
CREATE INDEX IF NOT EXISTS caixa_sessao_casa ON caixa_sessao (casa_id, aberto_em DESC);

CREATE TABLE IF NOT EXISTS caixa_operacao (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id     uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  sessao_id   uuid NOT NULL,
  tipo        text NOT NULL CHECK (tipo IN ('sangria', 'suprimento', 'cancelamento')),
  valor       numeric(14,2) NOT NULL CHECK (valor >= 0),
  motivo      text CHECK (motivo IS NULL OR length(motivo) <= 200),
  pessoa_id   uuid,
  criado_em   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (sessao_id, casa_id) REFERENCES caixa_sessao (id, casa_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS caixa_operacao_sessao ON caixa_operacao (sessao_id);

ALTER TABLE venda ADD COLUMN IF NOT EXISTS caixa_sessao_id uuid;
ALTER TABLE venda ADD COLUMN IF NOT EXISTS pdv_envio uuid;
CREATE UNIQUE INDEX IF NOT EXISTS venda_pdv_envio ON venda (casa_id, pdv_envio) WHERE pdv_envio IS NOT NULL;
CREATE INDEX IF NOT EXISTS venda_caixa ON venda (caixa_sessao_id) WHERE caixa_sessao_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS venda_pagamento (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id    uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  venda_id   uuid NOT NULL REFERENCES venda (id) ON DELETE CASCADE,
  forma      text NOT NULL CHECK (forma IN ('dinheiro', 'debito', 'credito', 'pix', 'caderneta')),
  valor      numeric(14,2) NOT NULL CHECK (valor > 0),   -- o que esta forma pagou da venda (sem o troco)
  recebido   numeric(14,2),                               -- dinheiro: o que o cliente entregou
  troco      numeric(14,2) NOT NULL DEFAULT 0 CHECK (troco >= 0),
  parcelas   smallint CHECK (parcelas IS NULL OR parcelas BETWEEN 1 AND 24),
  criado_em  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS venda_pagamento_venda ON venda_pagamento (venda_id);

ALTER TABLE produto ADD COLUMN IF NOT EXISTS codigo_barras text;
ALTER TABLE produto ADD CONSTRAINT produto_codigo_barras CHECK (codigo_barras IS NULL OR codigo_barras ~ '^[0-9]{8,14}$') NOT VALID;
CREATE UNIQUE INDEX IF NOT EXISTS produto_codigo_barras_unico ON produto (casa_id, codigo_barras) WHERE codigo_barras IS NOT NULL;
