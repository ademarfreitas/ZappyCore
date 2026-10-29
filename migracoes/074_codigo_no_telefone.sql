-- Login com código no telefone (mfa.js e parceiro-acesso.js).
--
-- Donos e funcionários: a segunda etapa do login com senha passa a poder ser
-- um código de 6 dígitos mandado no WhatsApp da pessoa, ou por SMS quando
-- houver provedor (além do app autenticador). Só o hash do código fica no banco, amarrado ao desafio.
--
-- Contador (parceiro): entra com e-mail, senha e código no WhatsApp, sempre.
-- Quando a senha existe, o link secreto do painel deixa de abrir o painel.
-- Só estrutura: nenhum dado existente muda.

ALTER TABLE mfa_desafio ADD COLUMN IF NOT EXISTS metodo text NOT NULL DEFAULT 'app' CHECK (metodo IN ('app', 'whatsapp', 'sms'));
ALTER TABLE mfa_desafio ADD COLUMN IF NOT EXISTS codigo_hash text CHECK (codigo_hash IS NULL OR length(codigo_hash) = 64);
ALTER TABLE mfa_desafio ADD COLUMN IF NOT EXISTS enviado_em timestamptz;
ALTER TABLE mfa_desafio ADD COLUMN IF NOT EXISTS envios smallint NOT NULL DEFAULT 0;

ALTER TABLE parceiro ADD COLUMN IF NOT EXISTS senha_hash text;
ALTER TABLE parceiro ADD COLUMN IF NOT EXISTS senha_em timestamptz;
ALTER TABLE parceiro ADD COLUMN IF NOT EXISTS senha_erros smallint NOT NULL DEFAULT 0;
ALTER TABLE parceiro ADD COLUMN IF NOT EXISTS senha_travada_ate timestamptz;
-- o e-mail é o login: um parceiro por e-mail
CREATE UNIQUE INDEX IF NOT EXISTS parceiro_email_login ON parceiro (lower(email)) WHERE email IS NOT NULL;

-- a sessão do parceiro (só o hash do token; 12 horas)
CREATE TABLE IF NOT EXISTS parceiro_sessao (
  token_hash   text PRIMARY KEY CHECK (length(token_hash) = 64),
  parceiro_id  uuid NOT NULL REFERENCES parceiro (id) ON DELETE CASCADE,
  aparelho     text CHECK (aparelho IS NULL OR length(aparelho) <= 300),
  criado_em    timestamptz NOT NULL DEFAULT now(),
  expira_em    timestamptz NOT NULL,
  encerrada_em timestamptz
);
CREATE INDEX IF NOT EXISTS parceiro_sessao_parceiro ON parceiro_sessao (parceiro_id) WHERE encerrada_em IS NULL;

-- o desafio do código: para entrar, ou para criar/trocar a senha (a senha
-- nova espera aqui, já em hash, até o código certo)
CREATE TABLE IF NOT EXISTS parceiro_desafio (
  token_hash   text PRIMARY KEY CHECK (length(token_hash) = 64),
  parceiro_id  uuid NOT NULL REFERENCES parceiro (id) ON DELETE CASCADE,
  finalidade   text NOT NULL CHECK (finalidade IN ('entrar', 'senha')),
  email_novo   text CHECK (email_novo IS NULL OR length(email_novo) <= 120),
  senha_nova   text,
  canal        text NOT NULL DEFAULT 'whatsapp' CHECK (canal IN ('whatsapp', 'sms')),
  codigo_hash  text CHECK (codigo_hash IS NULL OR length(codigo_hash) = 64),
  tentativas   smallint NOT NULL DEFAULT 0,
  envios       smallint NOT NULL DEFAULT 0,
  enviado_em   timestamptz,
  expira_em    timestamptz NOT NULL,
  usado_em     timestamptz
);
