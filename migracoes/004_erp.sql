-- Núcleo do Plano Empresa.
--
-- Três decisões de arquitetura que sustentam o resto:
--
-- 1) VENDA É DOCUMENTO, MOVIMENTO É DINHEIRO.
--    Uma venda gera de 1 a N contas a receber. Quem funde as duas trava no
--    primeiro pagamento parcial e de novo no parcelamento.
--
-- 2) ORÇAMENTO E VENDA SÃO A MESMA TABELA, mudando o status.
--    "Converter orçamento em venda" vira uma troca de campo, não um módulo.
--
-- 3) SITUAÇÃO DE CONTA (vencida, vence hoje) NUNCA É GRAVADA.
--    É calculada na leitura. Guardar exigiria uma rotina diária e ficaria
--    errada entre execuções.

-- ------------------------------------------------------------- produtos

CREATE TABLE produto (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id       uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  nome          text NOT NULL,
  sku           text,
  categoria     text,
  tipo          text NOT NULL DEFAULT 'produto' CHECK (tipo IN ('produto', 'servico')),
  preco         numeric(14,2) NOT NULL DEFAULT 0 CHECK (preco >= 0),
  custo         numeric(14,2) NOT NULL DEFAULT 0 CHECK (custo >= 0),

  -- Colunas geradas: o banco recalcula sozinho quando preço ou custo mudam.
  -- É a seção 3 da especificação resolvida sem código de aplicação.
  lucro_unidade numeric(14,2) GENERATED ALWAYS AS (preco - custo) STORED,
  margem        numeric(7,2)  GENERATED ALWAYS AS
                  (CASE WHEN preco > 0 THEN (preco - custo) / preco * 100 END) STORED,
  markup        numeric(9,2)  GENERATED ALWAYS AS
                  (CASE WHEN custo > 0 THEN (preco - custo) / custo * 100 END) STORED,

  -- estoque só faz sentido para produto físico
  estoque         numeric(14,3) NOT NULL DEFAULT 0,
  estoque_minimo  numeric(14,3),
  fornecedor_id   uuid,
  ativo           boolean NOT NULL DEFAULT true,
  criado_em       timestamptz NOT NULL DEFAULT now(),
  atualizado_em   timestamptz NOT NULL DEFAULT now(),

  CHECK (tipo = 'produto' OR (estoque = 0 AND estoque_minimo IS NULL)),
  UNIQUE (casa_id, nome),
  UNIQUE (id, casa_id),
  FOREIGN KEY (fornecedor_id, casa_id) REFERENCES fornecedor (id, casa_id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX produto_sku ON produto (casa_id, sku) WHERE sku IS NOT NULL;
CREATE INDEX produto_baixo ON produto (casa_id)
  WHERE ativo AND estoque_minimo IS NOT NULL;

-- --------------------------------------------------- venda (e orçamento)

CREATE TABLE venda (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id     uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  numero      integer NOT NULL,
  cliente_id  uuid,
  data        date NOT NULL DEFAULT current_date,

  -- um ciclo só: orçamento vira venda mudando o status
  status      text NOT NULL DEFAULT 'confirmada'
              CHECK (status IN ('orcamento', 'enviado', 'recusado', 'expirado',
                                'confirmada', 'cancelada')),
  validade    date,                    -- só orçamento

  desconto    numeric(14,2) NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  -- totais materializados no fechamento: preço de produto muda com o tempo e
  -- não pode reescrever o histórico
  total       numeric(14,2) NOT NULL DEFAULT 0,
  custo_total numeric(14,2) NOT NULL DEFAULT 0,

  forma_pagamento text,
  observacao      text,
  criado_em       timestamptz NOT NULL DEFAULT now(),

  CHECK (status <> 'orcamento' OR validade IS NOT NULL),
  UNIQUE (casa_id, numero),
  UNIQUE (id, casa_id),
  FOREIGN KEY (cliente_id, casa_id) REFERENCES cliente (id, casa_id) ON DELETE SET NULL
);
CREATE INDEX venda_periodo ON venda (casa_id, data) WHERE status = 'confirmada';
CREATE INDEX venda_cliente ON venda (cliente_id) WHERE cliente_id IS NOT NULL;

CREATE TABLE venda_item (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venda_id       uuid NOT NULL REFERENCES venda(id) ON DELETE CASCADE,
  casa_id        uuid NOT NULL,
  produto_id     uuid,                 -- nulo: serviço avulso, sem cadastro
  descricao      text NOT NULL,
  quantidade     numeric(14,3) NOT NULL CHECK (quantidade > 0),
  -- copiados do produto no momento da venda, de propósito
  preco_unitario numeric(14,2) NOT NULL CHECK (preco_unitario >= 0),
  custo_unitario numeric(14,2) NOT NULL DEFAULT 0 CHECK (custo_unitario >= 0),
  desconto       numeric(14,2) NOT NULL DEFAULT 0,

  total numeric(14,2) GENERATED ALWAYS AS
          (quantidade * preco_unitario - desconto) STORED,
  custo numeric(14,2) GENERATED ALWAYS AS (quantidade * custo_unitario) STORED,

  FOREIGN KEY (produto_id, casa_id) REFERENCES produto (id, casa_id) ON DELETE SET NULL
);
CREATE INDEX venda_item_venda ON venda_item (venda_id);
CREATE INDEX venda_item_produto ON venda_item (produto_id) WHERE produto_id IS NOT NULL;

-- ------------------------------------------------------------- estoque

CREATE TABLE estoque_movimento (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id    uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  produto_id uuid NOT NULL,
  tipo       text NOT NULL CHECK (tipo IN ('entrada', 'saida', 'ajuste', 'contagem')),
  -- positivo entra, negativo sai; contagem grava o valor absoluto conferido
  quantidade numeric(14,3) NOT NULL,
  saldo_depois numeric(14,3),
  venda_id   uuid REFERENCES venda(id) ON DELETE SET NULL,
  motivo     text,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (produto_id, casa_id) REFERENCES produto (id, casa_id) ON DELETE CASCADE
);
CREATE INDEX estoque_produto ON estoque_movimento (produto_id, criado_em DESC);

-- --------------------------------------- contas a pagar e a receber

-- Já existem como `movimento` com data_caixa futura. Faltavam três coisas:
ALTER TABLE movimento ADD COLUMN valor_baixado numeric(14,2) NOT NULL DEFAULT 0
  CHECK (valor_baixado >= 0);
ALTER TABLE movimento ADD COLUMN venda_id uuid REFERENCES venda(id) ON DELETE SET NULL;
ALTER TABLE movimento ADD COLUMN cancelado_em timestamptz;
ALTER TABLE movimento ADD CONSTRAINT movimento_baixa_ate_o_valor
  CHECK (valor_baixado <= valor);

/*
 * A situação da conta é CALCULADA, nunca gravada.
 *
 * E "em atraso" e "parcialmente pago" são fatos ORTOGONAIS: uma conta pode ser
 * os dois. Colapsar num enum só — como a especificação sugere — obriga a
 * escolher qual esconder. Aqui vão separados.
 */
-- ATENÇÃO: a view usa m.* e congela as colunas de movimento existentes AGORA.
-- Coluna nova em movimento depois daqui NÃO aparece aqui sozinha: recriar a view.
CREATE VIEW conta AS
SELECT
  m.*,
  (m.valor - m.valor_baixado) AS saldo,
  (m.valor_baixado > 0 AND m.valor_baixado < m.valor) AS parcial,
  CASE
    WHEN m.cancelado_em IS NOT NULL       THEN 'cancelado'
    WHEN m.valor_baixado >= m.valor       THEN 'pago'
    WHEN m.data_caixa < current_date      THEN 'em_atraso'
    WHEN m.data_caixa = current_date      THEN 'vence_hoje'
    ELSE 'a_vencer'
  END AS situacao_conta,
  GREATEST(0, current_date - m.data_caixa) AS dias_atraso
FROM movimento m
WHERE m.tipo IN ('entrada', 'saida');

-- ------------------------------------------------------------- cobrança

CREATE TABLE cobranca (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id     uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  movimento_id uuid NOT NULL REFERENCES movimento(id) ON DELETE CASCADE,
  cliente_id  uuid,
  texto       text NOT NULL,
  canal       text NOT NULL DEFAULT 'copiado' CHECK (canal IN ('copiado', 'whatsapp')),
  criada_em   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (cliente_id, casa_id) REFERENCES cliente (id, casa_id) ON DELETE SET NULL
);
CREATE INDEX cobranca_movimento ON cobranca (movimento_id, criada_em DESC);

-- --------------------------------------------------------------- metas

CREATE TABLE meta (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id   uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  tipo      text NOT NULL CHECK (tipo IN ('faturamento', 'lucro', 'vendas')),
  competencia date NOT NULL,          -- primeiro dia do mês
  valor     numeric(14,2) NOT NULL CHECK (valor > 0),
  UNIQUE (casa_id, tipo, competencia)
);

-- ------------------------------------------------------- agenda (serviço)

CREATE TABLE agenda (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id    uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  cliente_id uuid,
  servico    text NOT NULL,
  quando     timestamptz NOT NULL,
  valor      numeric(14,2),
  status     text NOT NULL DEFAULT 'agendado'
             CHECK (status IN ('agendado', 'confirmado', 'concluido', 'cancelado', 'faltou')),
  venda_id   uuid REFERENCES venda(id) ON DELETE SET NULL,
  observacao text,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (cliente_id, casa_id) REFERENCES cliente (id, casa_id) ON DELETE SET NULL
);
CREATE INDEX agenda_quando ON agenda (casa_id, quando)
  WHERE status IN ('agendado', 'confirmado');

-- ------------------------------------------------------------ DRE

-- Para o DRE gerencial a categoria precisa saber o que ela é. Quem classifica
-- somos nós, não o usuário — era a minha objeção antiga, e ela cai aqui.
ALTER TABLE categoria ADD COLUMN tipo_dre text
  CHECK (tipo_dre IN ('receita', 'custo', 'despesa'));

UPDATE categoria SET tipo_dre = 'custo'
  WHERE id IN ('mercadoria', 'servico_terceiro');
UPDATE categoria SET tipo_dre = 'despesa'
  WHERE id IN ('pessoal_neg', 'estrutura', 'impostos', 'transporte_neg',
               'marketing', 'outros_neg');
UPDATE categoria SET tipo_dre = 'receita' WHERE id IN ('venda', 'renda');
