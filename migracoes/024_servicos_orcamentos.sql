-- Serviços, orçamentos e faturas.
--
-- Tudo aqui ACRESCENTA: nenhuma coluna existente muda, nenhuma consulta de
-- hoje passa a ver algo diferente.
--
-- 1) SERVIÇO É ITEM DO CATÁLOGO. O produto já tem tipo = 'produto' | 'servico'
--    e é por ele que a venda, a margem, a curva ABC e a busca do WhatsApp
--    funcionam. O que é só de serviço (unidade, duração, descrição) mora numa
--    tabela 1:1 ao lado — o catálogo não se duplica.
--
-- 2) ORÇAMENTO TEM TABELA PRÓPRIA: `proposta` (a tabela `orcamento` já existe e
--    é outra coisa — o limite de gasto por categoria, de 001). A venda só nasce na aprovação, pelo mesmo
--    caminho de sempre (contas a receber, estoque, Histórico). Assim a
--    numeração das vendas não ganha buracos e nenhum relatório precisa saber
--    que orçamento existe. "Expirado" não é gravado: é a validade vencida,
--    calculada na leitura, como conta vencida.
--
-- 3) LINK PÚBLICO é um código aleatório; o banco guarda só o hash (quem lê o
--    banco não abre o documento). Cada envio gera um código novo.

CREATE TABLE IF NOT EXISTS servico_detalhe (
  produto_id  uuid PRIMARY KEY,
  casa_id     uuid NOT NULL,
  unidade     text NOT NULL DEFAULT 'servico'
              CHECK (unidade IN ('servico', 'hora', 'visita', 'dia', 'mes', 'projeto')),
  duracao_min integer CHECK (duracao_min IS NULL OR (duracao_min > 0 AND duracao_min <= 100000)),
  descricao   text CHECK (descricao IS NULL OR length(descricao) <= 1000),
  FOREIGN KEY (produto_id, casa_id) REFERENCES produto (id, casa_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS proposta (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id       uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  numero        integer NOT NULL,
  cliente_id    uuid NOT NULL,
  vendedor_id   uuid,
  criado_por    uuid,
  status        text NOT NULL DEFAULT 'rascunho'
                CHECK (status IN ('rascunho', 'enviado', 'aprovado', 'recusado', 'cancelado')),
  validade      date NOT NULL,
  -- condição de pagamento que vale na aprovação
  forma         text NOT NULL DEFAULT 'vista' CHECK (forma IN ('vista', 'prazo', 'parcelado')),
  parcelas      smallint NOT NULL DEFAULT 1 CHECK (parcelas BETWEEN 1 AND 12),
  prazo_dias    smallint NOT NULL DEFAULT 0 CHECK (prazo_dias BETWEEN 0 AND 365),
  desconto      numeric(14,2) NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  total         numeric(14,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
  observacao    text CHECK (observacao IS NULL OR length(observacao) <= 1000),
  -- quem respondeu pelo link: nome digitado, quando e de onde
  respondido_em timestamptz,
  resposta_nome text CHECK (resposta_nome IS NULL OR length(resposta_nome) <= 120),
  resposta_ip   text,
  motivo        text CHECK (motivo IS NULL OR length(motivo) <= 500),
  enviado_em    timestamptz,
  venda_id      uuid REFERENCES venda(id) ON DELETE SET NULL,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (casa_id, numero),
  UNIQUE (id, casa_id),
  CHECK (status <> 'aprovado' OR venda_id IS NOT NULL OR respondido_em IS NOT NULL),
  FOREIGN KEY (cliente_id, casa_id) REFERENCES cliente (id, casa_id),
  FOREIGN KEY (vendedor_id, casa_id) REFERENCES funcionario (id, casa_id) ON DELETE SET NULL (vendedor_id),
  FOREIGN KEY (criado_por, casa_id) REFERENCES pessoa (id, casa_id) ON DELETE SET NULL (criado_por)
);
CREATE INDEX IF NOT EXISTS proposta_casa ON proposta (casa_id, criado_em DESC);

CREATE TABLE IF NOT EXISTS proposta_item (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposta_id    uuid NOT NULL,
  casa_id        uuid NOT NULL,
  ordem          smallint NOT NULL DEFAULT 0,
  produto_id     uuid,
  descricao      text NOT NULL CHECK (length(descricao) BETWEEN 1 AND 200),
  unidade        text,
  quantidade     numeric(14,3) NOT NULL CHECK (quantidade > 0),
  preco_unitario numeric(14,2) NOT NULL CHECK (preco_unitario >= 0),
  total          numeric(14,2) GENERATED ALWAYS AS (round(quantidade * preco_unitario, 2)) STORED,
  FOREIGN KEY (proposta_id, casa_id) REFERENCES proposta (id, casa_id) ON DELETE CASCADE,
  FOREIGN KEY (produto_id, casa_id) REFERENCES produto (id, casa_id) ON DELETE SET NULL (produto_id)
);
CREATE INDEX IF NOT EXISTS proposta_item_proposta ON proposta_item (proposta_id);

-- a venda lembra de que orçamento veio
ALTER TABLE venda ADD COLUMN IF NOT EXISTS proposta_id uuid;

-- Links públicos (orçamento e fatura). Só o hash do código.
CREATE TABLE IF NOT EXISTS documento_publico (
  token_hash text PRIMARY KEY,
  casa_id    uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  tipo       text NOT NULL CHECK (tipo IN ('orcamento', 'fatura')),
  alvo_id    uuid NOT NULL,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  expira_em  timestamptz NOT NULL,
  visto_em   timestamptz
);
CREATE INDEX IF NOT EXISTS documento_publico_alvo ON documento_publico (tipo, alvo_id);

-- Pix da empresa: a chave e a cidade que vão no QR Code da fatura
ALTER TABLE casa ADD COLUMN IF NOT EXISTS pix_chave  text;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS pix_cidade text;
ALTER TABLE casa ADD CONSTRAINT casa_pix_chave_tamanho  CHECK (pix_chave IS NULL OR length(pix_chave) <= 77) NOT VALID;
ALTER TABLE casa ADD CONSTRAINT casa_pix_cidade_tamanho CHECK (pix_cidade IS NULL OR length(pix_cidade) <= 15) NOT VALID;
