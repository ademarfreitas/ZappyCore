-- Cobrança, parte 1: tolerância no atraso da assinatura e régua de cobrança
-- dos clientes da empresa pelo WhatsApp.
--
-- Não muda dado existente: só acrescenta colunas (todas vazias ou com o padrão
-- "desligado"), um índice e tabelas novas. Pode rodar de novo sem efeito.
--
-- 1) TOLERÂNCIA (planos.js → DIAS_DE_TOLERANCIA): a conta com assinatura viva
--    segue funcionando 5 dias depois do vencimento, com o aviso e o Pix na
--    tela. pagamento.pix_copia_cola guarda o "copia e cola" da cobrança em
--    aberto, lido no provedor uma vez. O índice do histórico serve à pergunta
--    "o último passo do plano foi um estorno?" (estorno corta sem tolerância),
--    feita a cada página.
--
-- 2) RÉGUA (cobranca/regua.js): casa.regua_cobranca guarda a configuração
--    (desligada por padrão). regua_envio é cada etapa de cada conta: uma linha
--    por (conta, etapa) — a mesma etapa nunca sai duas vezes. `grupo` junta as
--    contas do mesmo cliente que saíram na mesma mensagem. 'aguardando' é a
--    lista que o dono aprova (modo "aprovar").
--
-- 3) DESCADASTRO: o cliente responde SAIR e para de receber cobrança e
--    campanha. Fica no cliente (descadastrado_em + de onde veio), e a campanha
--    do CRM também respeita.

ALTER TABLE pagamento ADD COLUMN IF NOT EXISTS pix_copia_cola text;
ALTER TABLE pagamento DROP CONSTRAINT IF EXISTS pagamento_pix_copia_cola;
ALTER TABLE pagamento ADD CONSTRAINT pagamento_pix_copia_cola CHECK (pix_copia_cola IS NULL OR length(pix_copia_cola) <= 600);
CREATE INDEX IF NOT EXISTS plano_historico_ultimo ON plano_historico (casa_id, criado_em DESC);

ALTER TABLE casa ADD COLUMN IF NOT EXISTS regua_cobranca jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE cliente ADD COLUMN IF NOT EXISTS descadastrado_em timestamptz;
ALTER TABLE cliente ADD COLUMN IF NOT EXISTS descadastro_origem text;
ALTER TABLE cliente DROP CONSTRAINT IF EXISTS cliente_descadastro_origem;
ALTER TABLE cliente ADD CONSTRAINT cliente_descadastro_origem CHECK (descadastro_origem IS NULL OR descadastro_origem IN ('whatsapp', 'painel'));

CREATE TABLE IF NOT EXISTS regua_envio (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id      uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  movimento_id uuid NOT NULL REFERENCES movimento (id) ON DELETE CASCADE,
  cliente_id   uuid NOT NULL REFERENCES cliente (id) ON DELETE CASCADE,
  grupo        uuid NOT NULL,
  -- dias em relação ao vencimento: -3 lembrete, 0 no dia, 3 e 7 depois
  etapa        smallint NOT NULL CHECK (etapa BETWEEN -30 AND 90),
  telefone     text CHECK (telefone IS NULL OR length(telefone) <= 20),
  status       text NOT NULL CHECK (status IN ('aguardando', 'enviado', 'descartado')),
  -- automatico: o Zappy mandou sozinho · aprovado: o dono aprovou e o Zappy mandou ·
  -- link: o dono abriu no WhatsApp dele (wa.me)
  canal        text CHECK (canal IS NULL OR canal IN ('automatico', 'aprovado', 'link')),
  criado_em    timestamptz NOT NULL DEFAULT now(),
  enviado_em   timestamptz,
  UNIQUE (movimento_id, etapa)
);
CREATE INDEX IF NOT EXISTS regua_envio_casa ON regua_envio (casa_id, status, criado_em DESC);
CREATE INDEX IF NOT EXISTS regua_envio_grupo ON regua_envio (grupo);
-- o SAIR chega pelo número: quem recebeu cobrança do Zappy nesse telefone
CREATE INDEX IF NOT EXISTS regua_envio_telefone ON regua_envio (telefone, enviado_em DESC) WHERE canal IN ('automatico', 'aprovado');

-- o aviso ao dono de que há cobranças para aprovar: um por empresa e dia
CREATE TABLE IF NOT EXISTS regua_aviso (
  casa_id uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  dia     date NOT NULL,
  PRIMARY KEY (casa_id, dia)
);
