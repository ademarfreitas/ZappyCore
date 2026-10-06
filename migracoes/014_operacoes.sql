-- 014 · Diário de operações: cada lançamento guarda de onde veio, como foi
-- entendido e o que mudou — para auditar, corrigir e desfazer.
--
-- A mensagem original e a descrição livre vão CIFRADAS (cifra.js), e a
-- mensagem é apagada em 90 dias (estado.js › limpaVelhos). O que fica para
-- sempre é o objeto estruturado, sem texto livre.
CREATE TABLE operacao (
  id              uuid PRIMARY KEY,
  casa_id         uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  pessoa_id       uuid,
  origem          text NOT NULL CHECK (origem IN ('texto', 'audio', 'foto', 'web')),
  acao            text NOT NULL,
  interpretacao   jsonb NOT NULL DEFAULT '{}',
  privado_cifrado bytea,
  privado_chave   smallint,
  efeitos         jsonb NOT NULL DEFAULT '{}',
  situacao        text NOT NULL DEFAULT 'aplicada' CHECK (situacao IN ('aplicada', 'desfeita')),
  corrige_id      uuid,
  criada_em       timestamptz NOT NULL DEFAULT now(),
  desfeita_em     timestamptz,
  CHECK ((privado_cifrado IS NULL) = (privado_chave IS NULL)),
  FOREIGN KEY (pessoa_id, casa_id) REFERENCES pessoa (id, casa_id) ON DELETE SET NULL (pessoa_id)
);
CREATE INDEX operacao_casa ON operacao (casa_id, criada_em DESC);

-- Sem chave estrangeira de propósito: a linha do diário é gravada depois do
-- lançamento (na mesma mensagem), e um lançamento antigo não tem operação.
ALTER TABLE movimento ADD COLUMN IF NOT EXISTS operacao_id uuid;
ALTER TABLE venda ADD COLUMN IF NOT EXISTS operacao_id uuid;
ALTER TABLE estoque_movimento ADD COLUMN IF NOT EXISTS operacao_id uuid;
CREATE INDEX IF NOT EXISTS movimento_operacao ON movimento (operacao_id) WHERE operacao_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS venda_operacao ON venda (operacao_id) WHERE operacao_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS estoque_operacao ON estoque_movimento (operacao_id) WHERE operacao_id IS NOT NULL;
