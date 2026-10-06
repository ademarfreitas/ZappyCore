-- Ir ao mercado: primeiros passos, assinatura paga, indicação, lembrete do fim
-- do teste e depoimentos.
--
-- 1) PRIMEIROS PASSOS: a lista do painel de conta nova some sozinha quando
--    tudo foi feito, ou quando a pessoa fecha (passos_ocultos_em).
--
-- 2) ASSINATURA: uma linha por empresa — a assinatura de hoje no provedor de
--    cobrança (Asaas). O plano continua em casa.plano/plano_ate: é o aviso de
--    pagamento confirmado que chama definePlano (origem 'pagamento'). Nenhum
--    dado de cartão passa por aqui: o cliente paga na página do provedor.
--
-- 3) PAGAMENTO: cada cobrança do provedor (pay_…), com o que ela liberou.
--    aplicado_em marca a que já estendeu o plano — o mesmo aviso chega mais de
--    uma vez (entrega "pelo menos uma vez") e o plano não pode andar duas.
--    evento_cobranca guarda o id de cada aviso: repetido, responde 200 e sai.
--
-- 4) INDICAÇÃO: cada empresa tem um código; quem chega pelo link fica com
--    indicada_por. No PRIMEIRO pagamento da indicada, a indicadora ganha dias
--    (uma recompensa por indicada: a chave é a indicada).
--
-- 5) LEMBRETE: o que já foi mandado a quem está no fim do teste, para não
--    mandar duas vezes (mensagem fora da janela de 24 h é modelo pago).
--
-- 6) DEPOIMENTO: só de cliente de verdade, com consentimento registrado. O
--    site mostra os publicados; sem nenhum, a seção não aparece.

ALTER TABLE casa ADD COLUMN IF NOT EXISTS passos_ocultos_em timestamptz;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS codigo_indicacao  text;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS indicada_por      uuid REFERENCES casa (id) ON DELETE SET NULL;
ALTER TABLE casa ADD CONSTRAINT casa_codigo_indicacao_formato
  CHECK (codigo_indicacao IS NULL OR codigo_indicacao ~ '^[A-Z0-9]{6}$') NOT VALID;
ALTER TABLE casa ADD CONSTRAINT casa_nao_indica_a_si
  CHECK (indicada_por IS NULL OR indicada_por <> id) NOT VALID;
CREATE UNIQUE INDEX IF NOT EXISTS casa_codigo_indicacao ON casa (codigo_indicacao) WHERE codigo_indicacao IS NOT NULL;
CREATE INDEX IF NOT EXISTS casa_indicada_por ON casa (indicada_por) WHERE indicada_por IS NOT NULL;

CREATE TABLE IF NOT EXISTS assinatura (
  casa_id            uuid PRIMARY KEY REFERENCES casa (id) ON DELETE CASCADE,
  provedor           text NOT NULL DEFAULT 'asaas' CHECK (provedor IN ('asaas')),
  ambiente           text NOT NULL CHECK (ambiente IN ('sandbox', 'producao')),
  cliente_ext        text CHECK (cliente_ext IS NULL OR length(cliente_ext) <= 60),
  assinatura_ext     text CHECK (assinatura_ext IS NULL OR length(assinatura_ext) <= 60),
  plano              text NOT NULL CHECK (plano IN ('essencial', 'plus', 'pro', 'premium')),
  ciclo              text NOT NULL CHECK (ciclo IN ('mensal', 'anual')),
  valor              numeric(10,2) NOT NULL CHECK (valor > 0),
  -- aguardando: criada, primeira cobrança em aberto · ativa: paga em dia ·
  -- atrasada: cobrança vencida sem pagamento · cancelada: encerrada
  status             text NOT NULL CHECK (status IN ('aguardando', 'ativa', 'atrasada', 'cancelada')),
  proximo_vencimento date,
  link_pagamento     text CHECK (link_pagamento IS NULL OR length(link_pagamento) <= 300),
  criada_em          timestamptz NOT NULL DEFAULT now(),
  atualizada_em      timestamptz NOT NULL DEFAULT now(),
  cancelada_em       timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS assinatura_ext ON assinatura (assinatura_ext) WHERE assinatura_ext IS NOT NULL;

CREATE TABLE IF NOT EXISTS pagamento (
  id             text PRIMARY KEY CHECK (length(id) <= 60),
  casa_id        uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  assinatura_ext text CHECK (assinatura_ext IS NULL OR length(assinatura_ext) <= 60),
  plano          text NOT NULL,
  ciclo          text NOT NULL,
  valor          numeric(10,2) NOT NULL,
  valor_liquido  numeric(10,2),
  forma          text CHECK (forma IS NULL OR length(forma) <= 20),
  status         text NOT NULL CHECK (length(status) <= 40),
  vencimento     date,
  pago_em        date,
  link           text CHECK (link IS NULL OR length(link) <= 300),
  aplicado_em    timestamptz,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  atualizado_em  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pagamento_casa ON pagamento (casa_id, vencimento DESC);

CREATE TABLE IF NOT EXISTS evento_cobranca (
  id          text PRIMARY KEY CHECK (length(id) <= 120),
  evento      text NOT NULL CHECK (length(evento) <= 60),
  recebido_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS indicacao_recompensa (
  indicada_id   uuid PRIMARY KEY REFERENCES casa (id) ON DELETE CASCADE,
  indicadora_id uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  pagamento_id  text,
  dias          integer NOT NULL CHECK (dias BETWEEN 1 AND 366),
  -- pendente: a indicadora ainda não tem plano para estender (usa ao contratar)
  status        text NOT NULL CHECK (status IN ('pendente', 'aplicada')),
  criada_em     timestamptz NOT NULL DEFAULT now(),
  aplicada_em   timestamptz,
  CHECK (indicada_id <> indicadora_id)
);
CREATE INDEX IF NOT EXISTS indicacao_da_indicadora ON indicacao_recompensa (indicadora_id, status);

CREATE TABLE IF NOT EXISTS lembrete_enviado (
  casa_id    uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  tipo       text NOT NULL CHECK (tipo IN ('teste_2_dias', 'teste_hoje', 'teste_acabou')),
  referencia date NOT NULL,
  enviado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (casa_id, tipo, referencia)
);

CREATE TABLE IF NOT EXISTS depoimento (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id          uuid REFERENCES casa (id) ON DELETE SET NULL,
  nome             text NOT NULL CHECK (length(nome) BETWEEN 2 AND 60),
  empresa          text CHECK (empresa IS NULL OR length(empresa) <= 80),
  cidade           text CHECK (cidade IS NULL OR length(cidade) <= 60),
  texto            text NOT NULL CHECK (length(texto) BETWEEN 10 AND 400),
  -- como o consentimento foi dado (ex.: "WhatsApp 27/09/2026") — sem isto, não publica
  consentimento    text NOT NULL CHECK (length(consentimento) BETWEEN 3 AND 120),
  publicado        boolean NOT NULL DEFAULT false,
  ordem            integer NOT NULL DEFAULT 0,
  criado_em        timestamptz NOT NULL DEFAULT now(),
  atualizado_em    timestamptz NOT NULL DEFAULT now()
);
