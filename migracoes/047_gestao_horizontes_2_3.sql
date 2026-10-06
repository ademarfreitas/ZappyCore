-- Gestão, horizontes 2 e 3 (PROPOSTA-ESTRATEGICA-2026-10.md):
-- orçamento × realizado, Control Tower (tarefas), aprovações (alçadas),
-- trilha de auditoria, contratos (sobre as contas fixas), comissões e metas,
-- conciliação bancária (OFX), API pública e webhooks, pedido de compra.

-- ---------------------------------------------------------- orçamento anual
CREATE TABLE IF NOT EXISTS orcamento_gerencial (
  casa_id   uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  ano       smallint NOT NULL CHECK (ano BETWEEN 2020 AND 2100),
  mes       smallint NOT NULL CHECK (mes BETWEEN 1 AND 12),
  categoria text NOT NULL REFERENCES categoria (id),
  valor     numeric(14,2) NOT NULL CHECK (valor >= 0),
  PRIMARY KEY (casa_id, ano, mes, categoria)
);

-- ---------------------------------------------- Control Tower: tarefas
CREATE TABLE IF NOT EXISTS tarefa (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id         uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  numero          integer NOT NULL,
  titulo          text NOT NULL CHECK (length(titulo) <= 200),
  detalhe         text CHECK (detalhe IS NULL OR length(detalhe) <= 1000),
  link            text CHECK (link IS NULL OR length(link) <= 300),
  origem          text NOT NULL DEFAULT 'manual' CHECK (length(origem) <= 40),
  chave           text CHECK (chave IS NULL OR length(chave) <= 200),
  nivel           text NOT NULL DEFAULT 'ambar' CHECK (nivel IN ('vermelho', 'ambar', 'azul')),
  responsavel_id  uuid,
  prazo           date,
  situacao        text NOT NULL DEFAULT 'aberta' CHECK (situacao IN ('aberta', 'feita', 'descartada')),
  criada_em       timestamptz NOT NULL DEFAULT now(),
  encaminhada_em  timestamptz,
  feita_em        timestamptz,
  feita_por       uuid,
  UNIQUE (casa_id, numero),
  FOREIGN KEY (responsavel_id, casa_id) REFERENCES funcionario (id, casa_id) ON DELETE SET NULL (responsavel_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS tarefa_chave_aberta ON tarefa (casa_id, chave) WHERE chave IS NOT NULL AND situacao = 'aberta';

-- ---------------------------------------------- aprovações (alçadas)
ALTER TABLE casa ADD COLUMN IF NOT EXISTS alcadas jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE TABLE IF NOT EXISTS aprovacao (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id        uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  numero         integer NOT NULL,
  tipo           text NOT NULL CHECK (tipo IN ('pagamento', 'cancelamento_nota', 'desconto')),
  descricao      text NOT NULL CHECK (length(descricao) <= 300),
  valor          numeric(14,2),
  dados          jsonb NOT NULL DEFAULT '{}'::jsonb,
  pedida_por     uuid,
  situacao       text NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente', 'aprovada', 'recusada', 'executada', 'falhou')),
  decidida_por   uuid,
  decidida_em    timestamptz,
  motivo         text CHECK (motivo IS NULL OR length(motivo) <= 300),
  criada_em      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (casa_id, numero)
);

-- ---------------------------------------------- trilha de auditoria
CREATE TABLE IF NOT EXISTS auditoria (
  id         bigserial PRIMARY KEY,
  casa_id    uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  pessoa_id  uuid,
  entidade   text NOT NULL CHECK (length(entidade) <= 40),
  entidade_id text CHECK (entidade_id IS NULL OR length(entidade_id) <= 60),
  acao       text NOT NULL CHECK (length(acao) <= 40),
  antes      jsonb,
  depois     jsonb,
  canal      text CHECK (canal IS NULL OR canal IN ('site', 'whatsapp', 'sistema', 'api')),
  criado_em  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auditoria_casa ON auditoria (casa_id, criado_em DESC);

-- ---------------------------------------------- contratos (sobre as contas fixas)
ALTER TABLE recorrente ADD COLUMN IF NOT EXISTS cliente_id uuid;
ALTER TABLE recorrente ADD COLUMN IF NOT EXISTS contrato boolean NOT NULL DEFAULT false;
ALTER TABLE recorrente ADD COLUMN IF NOT EXISTS indice_reajuste text;
ALTER TABLE recorrente DROP CONSTRAINT IF EXISTS recorrente_indice;
ALTER TABLE recorrente ADD CONSTRAINT recorrente_indice CHECK (indice_reajuste IS NULL OR indice_reajuste IN ('ipca', 'igpm', 'fixo'));
ALTER TABLE recorrente ADD COLUMN IF NOT EXISTS reajuste_pct numeric(6,3);
ALTER TABLE recorrente ADD COLUMN IF NOT EXISTS proximo_reajuste date;
ALTER TABLE recorrente ADD COLUMN IF NOT EXISTS observacao text;
ALTER TABLE recorrente DROP CONSTRAINT IF EXISTS recorrente_observacao;
ALTER TABLE recorrente ADD CONSTRAINT recorrente_observacao CHECK (observacao IS NULL OR length(observacao) <= 500);
CREATE TABLE IF NOT EXISTS reajuste_contrato (
  id            bigserial PRIMARY KEY,
  casa_id       uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  recorrente_id uuid NOT NULL REFERENCES recorrente (id) ON DELETE CASCADE,
  data          date NOT NULL,
  indice        text NOT NULL,
  pct           numeric(6,3) NOT NULL,
  valor_antes   numeric(14,2) NOT NULL,
  valor_depois  numeric(14,2) NOT NULL
);

-- ---------------------------------------------- comissões e metas
ALTER TABLE funcionario ADD COLUMN IF NOT EXISTS comissao_pct numeric(5,2);
ALTER TABLE funcionario ADD COLUMN IF NOT EXISTS comissao_base text NOT NULL DEFAULT 'venda';
ALTER TABLE funcionario DROP CONSTRAINT IF EXISTS funcionario_comissao;
ALTER TABLE funcionario ADD CONSTRAINT funcionario_comissao CHECK ((comissao_pct IS NULL OR comissao_pct BETWEEN 0 AND 100) AND comissao_base IN ('venda', 'margem'));
CREATE TABLE IF NOT EXISTS meta_vendedor (
  casa_id        uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  funcionario_id uuid NOT NULL,
  mes            text NOT NULL CHECK (mes ~ '^[0-9]{4}-[0-9]{2}$'),
  valor          numeric(14,2) NOT NULL CHECK (valor >= 0),
  PRIMARY KEY (casa_id, funcionario_id, mes),
  FOREIGN KEY (funcionario_id, casa_id) REFERENCES funcionario (id, casa_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS comissao_lancada (
  casa_id        uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  funcionario_id uuid NOT NULL,
  mes            text NOT NULL CHECK (mes ~ '^[0-9]{4}-[0-9]{2}$'),
  valor          numeric(14,2) NOT NULL,
  movimento_id   uuid REFERENCES movimento (id) ON DELETE SET NULL,
  lancada_em     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (casa_id, funcionario_id, mes)
);

-- ---------------------------------------------- conciliação bancária (OFX)
CREATE TABLE IF NOT EXISTS extrato_bancario (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id      uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  conta        text NOT NULL CHECK (length(conta) <= 60),
  fitid        text NOT NULL CHECK (length(fitid) <= 120),
  data         date NOT NULL,
  valor        numeric(14,2) NOT NULL,
  memo         text CHECK (memo IS NULL OR length(memo) <= 300),
  movimento_id uuid REFERENCES movimento (id) ON DELETE SET NULL,
  situacao     text NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente', 'conciliado', 'ignorado')),
  importado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (casa_id, conta, fitid)
);

-- ---------------------------------------------- API pública e webhooks
CREATE TABLE IF NOT EXISTS api_chave (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id     uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  nome        text NOT NULL CHECK (length(nome) BETWEEN 1 AND 60),
  prefixo     text NOT NULL CHECK (length(prefixo) <= 16),
  token_hash  text NOT NULL UNIQUE,
  escrita     boolean NOT NULL DEFAULT false,
  criada_em   timestamptz NOT NULL DEFAULT now(),
  usada_em    timestamptz,
  revogada_em timestamptz
);
CREATE TABLE IF NOT EXISTS webhook (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id     uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  url         text NOT NULL CHECK (url ~ '^https://' AND length(url) <= 300),
  segredo     bytea NOT NULL,
  segredo_chave smallint NOT NULL,
  eventos     text[] NOT NULL DEFAULT '{}',
  ativo       boolean NOT NULL DEFAULT true,
  criado_em   timestamptz NOT NULL DEFAULT now(),
  ultimo_status integer,
  ultimo_em   timestamptz
);
CREATE TABLE IF NOT EXISTS webhook_envio (
  id          bigserial PRIMARY KEY,
  webhook_id  uuid NOT NULL REFERENCES webhook (id) ON DELETE CASCADE,
  evento      text NOT NULL,
  corpo       jsonb NOT NULL,
  tentativas  smallint NOT NULL DEFAULT 0,
  proxima_em  timestamptz NOT NULL DEFAULT now(),
  entregue_em timestamptz,
  ultimo_status integer
);
CREATE INDEX IF NOT EXISTS webhook_envio_fila ON webhook_envio (proxima_em) WHERE entregue_em IS NULL;

-- ---------------------------------------------- pedido de compra
ALTER TABLE fornecedor ADD COLUMN IF NOT EXISTS prazo_entrega_dias smallint;
CREATE TABLE IF NOT EXISTS pedido_compra (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id       uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  numero        integer NOT NULL,
  fornecedor_id uuid,
  situacao      text NOT NULL DEFAULT 'rascunho' CHECK (situacao IN ('rascunho', 'enviado', 'recebido', 'cancelado')),
  itens         jsonb NOT NULL DEFAULT '[]'::jsonb,
  total         numeric(14,2) NOT NULL DEFAULT 0,
  observacao    text CHECK (observacao IS NULL OR length(observacao) <= 500),
  nota_compra_id uuid REFERENCES nota_compra (id) ON DELETE SET NULL,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  enviado_em    timestamptz,
  recebido_em   timestamptz,
  UNIQUE (casa_id, numero),
  FOREIGN KEY (fornecedor_id, casa_id) REFERENCES fornecedor (id, casa_id) ON DELETE SET NULL (fornecedor_id)
);
