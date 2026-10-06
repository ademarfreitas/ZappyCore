-- Console do Zappy Core (/admin): quem administra a plataforma, não uma empresa.
--
-- Separado de pessoa/sessao de propósito: o administrador não é cliente, não
-- tem casa, e a sessão dele é mais curta (12 h), com cookie só para /admin.
--
-- Entrar exige DUAS coisas: o e-mail aqui (criado só pelo script admin, com a
-- conexão de dono do banco) E na lista ADMIN_EMAILS da configuração. Gravar no
-- banco sozinho não cria administrador.
--
-- Senha: scrypt com sal, nunca a senha. Cinco erros travam a conta por 15 min.
-- A primeira senha (e a troca) é por convite: link de uso único, 30 minutos,
-- só o hash guardado.

CREATE TABLE IF NOT EXISTS admin_usuario (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email            text NOT NULL UNIQUE CHECK (email = lower(email) AND email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$'),
  senha_hash       text,
  senha_em         timestamptz,
  tentativas       smallint NOT NULL DEFAULT 0,
  bloqueado_ate    timestamptz,
  ultimo_acesso_em timestamptz,
  criado_em        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_sessao (
  token_hash   text PRIMARY KEY,
  admin_id     uuid NOT NULL REFERENCES admin_usuario(id) ON DELETE CASCADE,
  criada_em    timestamptz NOT NULL DEFAULT now(),
  expira_em    timestamptz NOT NULL,
  encerrada_em timestamptz,
  aparelho     text CHECK (aparelho IS NULL OR length(aparelho) <= 120)
);
CREATE INDEX IF NOT EXISTS admin_sessao_admin ON admin_sessao (admin_id) WHERE encerrada_em IS NULL;

CREATE TABLE IF NOT EXISTS admin_convite (
  token_hash text PRIMARY KEY,
  admin_id   uuid NOT NULL REFERENCES admin_usuario(id) ON DELETE CASCADE,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  expira_em  timestamptz NOT NULL,
  usado_em   timestamptz
);

-- Quem entrou, quem errou a senha, quem trocou a senha. O IP não é guardado:
-- só um resumo (hash) para ver repetição sem guardar dado pessoal de ninguém.
CREATE TABLE IF NOT EXISTS admin_acesso (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id  uuid REFERENCES admin_usuario(id) ON DELETE CASCADE,
  evento    text NOT NULL CHECK (evento IN ('entrou', 'senha_errada', 'bloqueado', 'fora_da_lista', 'senha_definida', 'saiu')),
  ip_resumo text,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_acesso_recente ON admin_acesso (criado_em DESC);
