-- Maquininha integrada ao PDV (TEF por API) e Pix com confirmação automática.
--
-- Cada cobrança mandada à maquininha (ou cada Pix dinâmico) vira uma linha:
-- o PDV acompanha o estado e, aprovada, a venda usa a cobrança. O servidor só
-- aceita uma forma de pagamento "integrada" se a cobrança desta empresa está
-- APROVADA, com o mesmo valor, e ainda não foi usada por outra venda — a tela
-- não consegue inventar uma aprovação.
--
-- provedor: 'simulada' (testes e demonstração) ou 'mercadopago' (Point + Pix).
-- O token do provedor fica cifrado em casa.pdv_config (nunca nesta tabela).

CREATE TABLE IF NOT EXISTS pdv_cobranca (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id      uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  sessao_id    uuid,
  provedor     text NOT NULL CHECK (provedor IN ('simulada', 'mercadopago')),
  ext_id       text CHECK (ext_id IS NULL OR length(ext_id) <= 80),
  pagamento_ext text CHECK (pagamento_ext IS NULL OR length(pagamento_ext) <= 80),
  forma        text NOT NULL CHECK (forma IN ('debito', 'credito', 'pix')),
  valor        numeric(14,2) NOT NULL CHECK (valor > 0),
  parcelas     smallint NOT NULL DEFAULT 1 CHECK (parcelas BETWEEN 1 AND 24),
  -- estornado: a venda foi cancelada e o dinheiro devolvido no cartão/Pix pelo provedor
  estado       text NOT NULL DEFAULT 'aguardando' CHECK (estado IN ('aguardando', 'aprovado', 'recusado', 'cancelado', 'erro', 'estornado')),
  motivo       text CHECK (motivo IS NULL OR length(motivo) <= 200),
  bandeira     text,
  autorizacao  text CHECK (autorizacao IS NULL OR length(autorizacao) <= 40),
  final_cartao text CHECK (final_cartao IS NULL OR final_cartao ~ '^[0-9]{4}$'),
  pix_copia    text CHECK (pix_copia IS NULL OR length(pix_copia) <= 600),
  venda_id     uuid REFERENCES venda (id) ON DELETE SET NULL,
  pessoa_id    uuid,
  criado_em    timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, casa_id)
);
CREATE INDEX IF NOT EXISTS pdv_cobranca_casa ON pdv_cobranca (casa_id, criado_em DESC);
-- "uma cobrança paga uma venda só": a venda toma a cobrança com
-- UPDATE … SET venda_id = … WHERE venda_id IS NULL (quem chega depois não acha)

ALTER TABLE venda_pagamento ADD COLUMN IF NOT EXISTS cobranca_id uuid;

-- (idempotente) a lista de estados com o 'estornado', também onde a tabela nasceu antes dele
ALTER TABLE pdv_cobranca DROP CONSTRAINT IF EXISTS pdv_cobranca_estado_check;
ALTER TABLE pdv_cobranca ADD CONSTRAINT pdv_cobranca_estado_check
  CHECK (estado IN ('aguardando', 'aprovado', 'recusado', 'cancelado', 'erro', 'estornado'));
