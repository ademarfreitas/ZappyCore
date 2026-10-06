-- 016 · Entrar no site pelo computador: número de WhatsApp ou e-mail, e um
-- código de 6 dígitos mandado no WhatsApp, válido por 5 minutos.
--
-- O link mágico continua existindo (pedir "painel" no chat). O código é para
-- quem está no computador e não quer trocar de aparelho.
--
-- O código é guardado só como hash, como o link (acesso.js). Tentativa errada
-- conta; 5 erradas queimam o código. Um código por vez por pessoa.
ALTER TABLE pessoa ADD COLUMN IF NOT EXISTS email text;
-- e-mail identifica a pessoa: dois cadastros não podem ter o mesmo
CREATE UNIQUE INDEX IF NOT EXISTS pessoa_email ON pessoa (lower(email)) WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS codigo_acesso (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id     uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  pessoa_id   uuid NOT NULL,
  -- sha256 do código; o número de 6 dígitos só existe na mensagem do WhatsApp
  codigo_hash text NOT NULL,
  -- como a pessoa se identificou, para o aviso na tela ("…4339") — nunca o valor inteiro
  destino     text NOT NULL,
  tentativas  smallint NOT NULL DEFAULT 0,
  criado_em   timestamptz NOT NULL DEFAULT now(),
  expira_em   timestamptz NOT NULL,
  usado_em    timestamptz,
  enviado     boolean NOT NULL DEFAULT false,
  FOREIGN KEY (pessoa_id, casa_id) REFERENCES pessoa (id, casa_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS codigo_acesso_pessoa ON codigo_acesso (pessoa_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS codigo_acesso_limpeza ON codigo_acesso (expira_em);
