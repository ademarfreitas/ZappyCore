-- 1) Membro convidado ainda não tem telefone.
-- O onboarding coleta só o nome de quem mora na casa; o telefone chega quando
-- a pessoa aceita o convite. NULL não conflita em índice único no Postgres,
-- então a unicidade do telefone continua valendo para quem tem um.
ALTER TABLE pessoa ALTER COLUMN telefone DROP NOT NULL;

-- quem já entrou tem telefone; quem foi só citado, não
ALTER TABLE pessoa ADD COLUMN convidada_em timestamptz;
ALTER TABLE pessoa ADD COLUMN entrou_em    timestamptz;

-- 2) Limite de mensagens por número.
-- Contra abuso e contra custo descontrolado: um número sozinho pode gerar
-- milhares de chamadas de IA. Contagem por dia, no banco, porque o Cloud Run
-- tem várias instâncias e memória não serve.
CREATE TABLE uso (
  telefone  text NOT NULL,
  dia       date NOT NULL,
  mensagens integer NOT NULL DEFAULT 0,
  PRIMARY KEY (telefone, dia)
);

CREATE INDEX uso_velho ON uso (dia);
