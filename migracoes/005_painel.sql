-- Acesso ao painel: link mágico pelo WhatsApp, sem senha.
--
-- O link é o cofre do produto: é ele que transforma "tenho o número dela" em
-- "vejo tudo dela". Por isso: uso único, validade curta, preso ao telefone que
-- pediu, e o token guardado só como hash — um vazamento do banco não dá acesso.

CREATE TABLE link_magico (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id    uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  pessoa_id  uuid NOT NULL,
  -- sha256 do token; o valor cru só existe dentro da mensagem do WhatsApp
  token_hash text NOT NULL UNIQUE,
  -- o link só vale para quem pediu: reenviar para outro número não funciona
  telefone   text NOT NULL,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  expira_em  timestamptz NOT NULL,
  usado_em   timestamptz,
  FOREIGN KEY (pessoa_id, casa_id) REFERENCES pessoa (id, casa_id) ON DELETE CASCADE
);
CREATE INDEX link_magico_limpeza ON link_magico (expira_em);

CREATE TABLE sessao (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id      uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  pessoa_id    uuid NOT NULL,
  token_hash   text NOT NULL UNIQUE,
  criada_em    timestamptz NOT NULL DEFAULT now(),
  expira_em    timestamptz NOT NULL,
  encerrada_em timestamptz,
  -- descrição curta do aparelho, para a pessoa reconhecer o que está encerrando
  aparelho     text,
  FOREIGN KEY (pessoa_id, casa_id) REFERENCES pessoa (id, casa_id) ON DELETE CASCADE
);
CREATE INDEX sessao_pessoa ON sessao (pessoa_id) WHERE encerrada_em IS NULL;
CREATE INDEX sessao_limpeza ON sessao (expira_em);

-- LIMPEZA (junto com as outras, no job diário):
--   DELETE FROM link_magico WHERE expira_em < now() - interval '1 day';
--   DELETE FROM sessao WHERE expira_em < now() - interval '7 days';
