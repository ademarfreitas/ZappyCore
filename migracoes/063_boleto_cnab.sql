-- Cobrança, parte 2: boleto registrado com baixa automática pelo CNAB 240
-- (cobranca/boletos.js).
--
-- Muda dado existente só numa coisa: acrescenta a categoria "Juros e multa
-- recebidos" (receita do grupo financeiro), onde entram os juros e a multa
-- que o cliente pagou no boleto atrasado. INSERT … ON CONFLICT DO NOTHING:
-- pode rodar de novo sem efeito. O resto são tabelas novas.
--
--   boleto_config  — o convênio da empresa com o banco: banco, agência,
--                    conta, carteira, convênio, juros e multa, e os contadores
--                    (o próximo nosso número e o número da próxima remessa).
--   boleto         — um por conta a receber que virou boleto: nosso número,
--                    linha digitável, código de barras e a situação no banco.
--   boleto_arquivo — cada remessa gerada e cada retorno importado, guardados
--                    inteiros (o banco pede de novo; e é a prova da baixa).

INSERT INTO categoria (id, rotulo, escopo, tipo_dre, grupo_gerencial)
VALUES ('juros_recebidos', 'Juros e multa recebidos', 'negocio', 'receita', 'financeiro')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS boleto_config (
  casa_id        uuid PRIMARY KEY REFERENCES casa (id) ON DELETE CASCADE,
  banco          text NOT NULL CHECK (banco ~ '^\d{3}$'),
  agencia        text NOT NULL CHECK (agencia ~ '^\d{1,5}$'),
  agencia_dv     text CHECK (agencia_dv IS NULL OR agencia_dv ~ '^[0-9Xx]$'),
  conta          text NOT NULL CHECK (conta ~ '^\d{1,12}$'),
  conta_dv       text CHECK (conta_dv IS NULL OR conta_dv ~ '^[0-9Xx]$'),
  carteira       text NOT NULL CHECK (carteira ~ '^\d{1,3}$'),
  convenio       text CHECK (convenio IS NULL OR convenio ~ '^\d{1,20}$'),
  -- juros ao mês (%) e multa (%) depois do vencimento
  juros_mes      numeric(5,2) NOT NULL DEFAULT 1 CHECK (juros_mes BETWEEN 0 AND 10),
  multa          numeric(5,2) NOT NULL DEFAULT 2 CHECK (multa BETWEEN 0 AND 2),
  -- onde o dinheiro do boleto entra (a conta do banco); null = a da conta a receber
  carteira_id    uuid,
  proximo_nosso_numero bigint NOT NULL DEFAULT 1 CHECK (proximo_nosso_numero > 0),
  proxima_remessa integer NOT NULL DEFAULT 1 CHECK (proxima_remessa > 0),
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (carteira_id, casa_id) REFERENCES carteira (id, casa_id) ON DELETE SET NULL (carteira_id)
);

CREATE TABLE IF NOT EXISTS boleto_arquivo (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id    uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  tipo       text NOT NULL CHECK (tipo IN ('remessa', 'retorno')),
  nsa        integer,
  nome       text NOT NULL CHECK (length(nome) <= 80),
  conteudo   text NOT NULL CHECK (length(conteudo) <= 2000000),
  hash       text NOT NULL,
  resumo     jsonb NOT NULL DEFAULT '{}'::jsonb,
  criado_em  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS boleto_arquivo_casa ON boleto_arquivo (casa_id, criado_em DESC);

CREATE TABLE IF NOT EXISTS boleto (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id        uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  movimento_id   uuid NOT NULL REFERENCES movimento (id) ON DELETE CASCADE,
  banco          text NOT NULL,
  sequencial     bigint NOT NULL,
  nosso_numero   text NOT NULL CHECK (length(nosso_numero) <= 20),
  vencimento     date NOT NULL,
  valor          numeric(14,2) NOT NULL CHECK (valor > 0),
  codigo_barras  text CHECK (codigo_barras IS NULL OR codigo_barras ~ '^\d{44}$'),
  linha_digitavel text CHECK (linha_digitavel IS NULL OR length(linha_digitavel) <= 60),
  -- gerado: ainda não foi ao banco · remessa: saiu num arquivo · registrado: o
  -- banco confirmou · pago · baixado (o banco tirou sem pagamento) · recusado
  status         text NOT NULL DEFAULT 'gerado' CHECK (status IN ('gerado', 'remessa', 'registrado', 'pago', 'baixado', 'recusado')),
  remessa_id     uuid REFERENCES boleto_arquivo (id) ON DELETE SET NULL,
  retorno_id     uuid REFERENCES boleto_arquivo (id) ON DELETE SET NULL,
  motivo         text CHECK (motivo IS NULL OR length(motivo) <= 200),
  pago_em        date,
  valor_pago     numeric(14,2),
  juros_pagos    numeric(14,2),
  tarifa         numeric(14,2),
  criado_em      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (casa_id, banco, sequencial)
);
-- uma conta tem no máximo um boleto valendo (o recusado e o baixado não contam)
CREATE UNIQUE INDEX IF NOT EXISTS boleto_vivo ON boleto (movimento_id) WHERE status NOT IN ('recusado', 'baixado');
CREATE INDEX IF NOT EXISTS boleto_casa ON boleto (casa_id, status, vencimento);
CREATE INDEX IF NOT EXISTS boleto_nosso_numero ON boleto (casa_id, banco, nosso_numero);
