-- O ambiente do contador (multiempresa), etapa 1: a conta do escritório.
--
-- O escritório vira entidade própria (escritorio), com usuários individuais
-- (escritorio_usuario): e-mail e senha (scrypt) e duas etapas (TOTP)
-- OBRIGATÓRIA, com códigos de recuperação de uso único (só o hash). A sessão
-- (escritorio_sessao) guarda só o hash do token e só vale para os dados depois
-- que a segunda etapa passou (mfa_ok_em). Nada aqui dá acesso a dado de empresa:
-- o vínculo e a trilha vêm na 077.
--
-- A comissão do parceiro continua em casa.parceiro_id (069), intocada; o
-- escritório de autocadastro nasce sem parceiro_id.
-- Só estrutura nova; o único dado que se cria é uma linha de escritório para
-- cada parceiro tipo contador (sem usuário: o login antigo é convertido pelo
-- script scripts/escritorio-converte-parceiros.mjs). Idempotente; não cita o
-- esquema (roda em public, teste e sandbox).

CREATE TABLE IF NOT EXISTS escritorio (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome           text NOT NULL CHECK (length(nome) BETWEEN 2 AND 120),
  -- CNPJ (ou CPF do contador autônomo), só dígitos
  documento      text NOT NULL UNIQUE CHECK (documento ~ '^([0-9]{11}|[0-9]{14})$'),
  crc_uf         char(2) CHECK (crc_uf IS NULL OR crc_uf ~ '^[A-Z]{2}$'),
  crc_numero     text CHECK (crc_numero IS NULL OR length(crc_numero) BETWEEN 3 AND 20),
  telefone       text CHECK (telefone IS NULL OR length(telefone) <= 20),
  email_contato  text CHECK (email_contato IS NULL OR length(email_contato) <= 120),
  -- o código curto que a empresa digita hoje (contabil/escritorio.js): mantido
  codigo         text NOT NULL UNIQUE CHECK (codigo ~ '^[A-Z0-9]{4,12}$'),
  situacao       text NOT NULL DEFAULT 'ativo' CHECK (situacao IN ('ativo', 'suspenso')),
  origem         text NOT NULL DEFAULT 'autocadastro' CHECK (origem IN ('autocadastro', 'console', 'legado')),
  -- alguém do Zappy conferiu CRC e CNPJ (console)
  verificado_em  timestamptz,
  verificado_por text CHECK (verificado_por IS NULL OR length(verificado_por) <= 120),
  termos_versao  text,
  termos_em      timestamptz,
  -- comissão, se o escritório também for parceiro do programa
  parceiro_id    uuid UNIQUE REFERENCES parceiro (id) ON DELETE SET NULL,
  criado_em      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS escritorio_usuario (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escritorio_id     uuid NOT NULL REFERENCES escritorio (id) ON DELETE CASCADE,
  nome              text NOT NULL CHECK (length(nome) BETWEEN 2 AND 120),
  email             text NOT NULL CHECK (length(email) <= 120),
  perfil            text NOT NULL DEFAULT 'contador' CHECK (perfil IN ('admin', 'contador', 'auxiliar')),
  ativo             boolean NOT NULL DEFAULT true,
  senha_hash        text CHECK (senha_hash IS NULL OR senha_hash LIKE 'scrypt$%'),
  senha_em          timestamptz,
  senha_erros       smallint NOT NULL DEFAULT 0,
  senha_travada_ate timestamptz,
  -- o segredo do TOTP, cifrado (cifra.js), como pessoa.mfa_segredo
  mfa_segredo       bytea,
  mfa_chave         smallint,
  mfa_ativo_em      timestamptz,
  mfa_ultimo_passo  bigint,
  mfa_erros         smallint NOT NULL DEFAULT 0,
  mfa_travada_ate   timestamptz,
  ultimo_acesso_em  timestamptz,
  criado_por        uuid REFERENCES escritorio_usuario (id) ON DELETE SET NULL,
  criado_em         timestamptz NOT NULL DEFAULT now()
);
-- o e-mail é o login: um usuário por e-mail no sistema inteiro
CREATE UNIQUE INDEX IF NOT EXISTS escritorio_usuario_email ON escritorio_usuario (lower(email));
CREATE INDEX IF NOT EXISTS escritorio_usuario_escritorio ON escritorio_usuario (escritorio_id) WHERE ativo;

-- a sessão: só o hash do token. mfa_ok_em NULL = só a senha passou: nada além
-- da verificação e da tela de segurança
CREATE TABLE IF NOT EXISTS escritorio_sessao (
  token_hash   text PRIMARY KEY CHECK (length(token_hash) = 64),
  usuario_id   uuid NOT NULL REFERENCES escritorio_usuario (id) ON DELETE CASCADE,
  aparelho     text CHECK (aparelho IS NULL OR length(aparelho) <= 300),
  criado_em    timestamptz NOT NULL DEFAULT now(),
  expira_em    timestamptz NOT NULL,
  mfa_ok_em    timestamptz,
  encerrada_em timestamptz
);
CREATE INDEX IF NOT EXISTS escritorio_sessao_usuario ON escritorio_sessao (usuario_id) WHERE encerrada_em IS NULL;

-- 10 códigos de recuperação do TOTP (para quem perdeu o celular); só o hash
CREATE TABLE IF NOT EXISTS escritorio_recuperacao (
  usuario_id  uuid NOT NULL REFERENCES escritorio_usuario (id) ON DELETE CASCADE,
  codigo_hash text NOT NULL CHECK (length(codigo_hash) = 64),
  usado_em    timestamptz,
  PRIMARY KEY (usuario_id, codigo_hash)
);

-- cada parceiro tipo contador vira escritório (sem usuário ainda)
INSERT INTO escritorio (nome, documento, telefone, email_contato, codigo, situacao, origem, parceiro_id, verificado_em, verificado_por)
SELECT nome, documento, telefone, email, codigo, CASE WHEN ativo THEN 'ativo' ELSE 'suspenso' END, 'legado', id, now(), 'migração 076'
  FROM parceiro WHERE tipo = 'contador'
ON CONFLICT DO NOTHING;
