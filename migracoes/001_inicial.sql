-- Esquema inicial.
--
-- As 23 "funcionalidades" da lista do mercado cabem em poucas tabelas:
--   Receitas, Despesas, Parcelamentos, Contas a pagar, Contas a receber,
--   Fluxo de caixa, Histórico e Resultado mensal  →  movimento
--   Contas e Cartões                              →  carteira
--   Despesas recorrentes                          →  recorrente
--   Orçamento mensal                              →  orcamento
--   Clientes / Fornecedores                       →  tabelas próprias
--
-- Ver src/dominio.js para o glossário completo.
--
-- PRINCÍPIO: o que dá para o banco garantir, o banco garante. Código erra em
-- silêncio; restrição não.

-- ---------------------------------------------------------------- categorias

CREATE TABLE categoria (
  id     text PRIMARY KEY,
  rotulo text NOT NULL,
  escopo text NOT NULL CHECK (escopo IN ('pessoal', 'negocio')),
  UNIQUE (id, escopo)      -- alvo da chave composta em movimento
);

INSERT INTO categoria (id, rotulo, escopo) VALUES
  ('moradia',        'Moradia',            'pessoal'),
  ('supermercado',   'Supermercado',       'pessoal'),
  ('alimentacao',    'Alimentação',        'pessoal'),
  ('transporte',     'Transporte',         'pessoal'),
  ('utilidades',     'Utilidades',         'pessoal'),
  ('saude',          'Saúde',              'pessoal'),
  ('educacao',       'Educação',           'pessoal'),
  ('cuidados',       'Beleza e cuidados',  'pessoal'),
  ('roupas',         'Roupas',             'pessoal'),
  ('lazer',          'Lazer',              'pessoal'),
  ('renda',          'Renda',              'pessoal'),
  ('outros',         'Outros',             'pessoal'),
  ('mercadoria',     'Mercadoria e insumo','negocio'),
  ('servico_terceiro','Serviço de terceiro','negocio'),
  ('pessoal_neg',    'Pessoal',            'negocio'),
  ('estrutura',      'Estrutura',          'negocio'),
  ('impostos',       'Impostos e taxas',   'negocio'),
  ('transporte_neg', 'Transporte e frete', 'negocio'),
  ('marketing',      'Marketing',          'negocio'),
  ('venda',          'Venda',              'negocio'),
  ('outros_neg',     'Outros',             'negocio');

-- --------------------------------------------------------------------- casa

CREATE TABLE casa (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome          text,
  criada_em     timestamptz NOT NULL DEFAULT now(),
  termos_versao text,
  termos_em     timestamptz
);

-- Só adulto. Filho menor não é usuário — é pasta. Ver PLANOS.md.
CREATE TABLE pessoa (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id    uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  nome       text NOT NULL,
  -- um WhatsApp pertence a uma casa só. Ver nota "telefone" no fim do arquivo.
  telefone   text NOT NULL UNIQUE,
  -- rótulo cosmético (esposa, marido, divide a casa...); não manda em permissão
  parentesco text,
  papel      text NOT NULL CHECK (papel IN ('titular', 'adulto', 'dependente')),
  criada_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, casa_id)
);
CREATE INDEX pessoa_casa ON pessoa (casa_id);

-- "Contas" e "Cartões" da lista do mercado.
CREATE TABLE carteira (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id   uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  pessoa_id uuid,
  nome      text NOT NULL,
  tipo      text NOT NULL CHECK (tipo IN ('conta', 'cartao', 'dinheiro')),
  bolso     text NOT NULL CHECK (bolso IN ('casa', 'meu', 'negocio')),
  dia_fecha smallint CHECK (dia_fecha BETWEEN 1 AND 31),
  dia_vence smallint CHECK (dia_vence BETWEEN 1 AND 31),
  -- cartão precisa dos dois dias; os outros tipos, de nenhum
  CHECK ((tipo = 'cartao') = (dia_fecha IS NOT NULL AND dia_vence IS NOT NULL)),
  UNIQUE (id, casa_id),
  FOREIGN KEY (pessoa_id, casa_id) REFERENCES pessoa (id, casa_id) ON DELETE SET NULL
);
CREATE INDEX carteira_casa ON carteira (casa_id, bolso);

-- Clientes e Fornecedores são tabelas distintas de propósito: o mesmo nome pode
-- ser os dois ao mesmo tempo, e cada um cresce para um lado.
CREATE TABLE cliente (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id    uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  nome       text NOT NULL,
  documento  text,
  telefone   text,
  observacao text,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (casa_id, nome),
  UNIQUE (id, casa_id)
);

CREATE TABLE fornecedor (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id    uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  nome       text NOT NULL,
  documento  text,
  telefone   text,
  observacao text,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (casa_id, nome),
  UNIQUE (id, casa_id)
);

-- Pasta: "quanto o Pedro custou", "Viagem", "Reforma".
-- A chave composta é o que faz a regra de privacidade existir no banco, e não
-- só no código: a pasta vive DENTRO de um bolso.
CREATE TABLE pasta (
  id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  nome    text NOT NULL,
  bolso   text NOT NULL CHECK (bolso IN ('casa', 'meu', 'negocio')),
  UNIQUE (casa_id, nome, bolso),
  UNIQUE (id, casa_id, bolso)
);

-- "Despesas recorrentes" — e receitas também (salário).
CREATE TABLE recorrente (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id       uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  rotulo        text NOT NULL,
  tipo          text NOT NULL CHECK (tipo IN ('entrada', 'saida')),
  valor         numeric(14,2) NOT NULL CHECK (valor > 0),
  periodicidade text NOT NULL CHECK (periodicidade IN ('mensal', 'semanal', 'anual')),
  dia           smallint NOT NULL,
  bolso         text NOT NULL CHECK (bolso IN ('casa', 'meu', 'negocio')),
  categoria     text NOT NULL REFERENCES categoria(id),
  carteira_id   uuid,
  inicio        date NOT NULL,
  fim           date,
  CHECK (fim IS NULL OR fim >= inicio),
  CHECK ((periodicidade = 'semanal' AND dia BETWEEN 0 AND 6)
      OR (periodicidade <> 'semanal' AND dia BETWEEN 1 AND 31)),
  UNIQUE (id, casa_id),
  FOREIGN KEY (carteira_id, casa_id) REFERENCES carteira (id, casa_id) ON DELETE SET NULL
);
-- a projeção lê sempre por casa + bolso + vigência
CREATE INDEX recorrente_ativo ON recorrente (casa_id, bolso, inicio)
  WHERE fim IS NULL;

-- --------------------------------------------------------------- movimento

CREATE TABLE movimento (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id       uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,

  -- TRANSFERÊNCIA nunca é gasto nem receita: pagar fatura e retirar do negócio
  -- são a mesma coisa, dinheiro mudando de lugar. Nenhum total a inclui.
  tipo          text NOT NULL CHECK (tipo IN ('entrada', 'saida', 'transferencia')),
  valor         numeric(14,2) NOT NULL CHECK (valor > 0),

  -- as DUAS datas: quando aconteceu, e quando o dinheiro sai/entra de verdade
  data_fato     date NOT NULL,   -- "Histórico financeiro", "Resultado mensal"
  data_caixa    date NOT NULL,   -- "Fluxo de caixa", "Contas a pagar/receber"

  situacao      text NOT NULL DEFAULT 'baixado' CHECK (situacao IN ('pendente', 'baixado')),

  bolso         text NOT NULL CHECK (bolso IN ('casa', 'meu', 'negocio')),
  -- derivada do bolso: impede categoria de empresa em lançamento da casa
  escopo        text GENERATED ALWAYS AS
                  (CASE WHEN bolso = 'negocio' THEN 'negocio' ELSE 'pessoal' END) STORED,
  categoria     text NOT NULL,

  lancou_id     uuid,
  pagou_id      uuid,          -- o acerto sai daqui
  carteira_id   uuid,          -- de onde saiu
  carteira_destino_id uuid,    -- só em transferência: para onde foi
  cliente_id    uuid,
  fornecedor_id uuid,
  pasta_id      uuid,
  recorrente_id uuid,

  parcela_n     smallint,
  parcela_total smallint,

  -- texto livre cifrado na aplicação; a versão da chave permite rotacionar
  descricao_cifrada bytea,
  descricao_chave   smallint,

  criado_em     timestamptz NOT NULL DEFAULT now(),

  CHECK ((parcela_n IS NULL) = (parcela_total IS NULL)),
  CHECK (parcela_n IS NULL OR parcela_n BETWEEN 1 AND parcela_total),
  CHECK ((descricao_cifrada IS NULL) = (descricao_chave IS NULL)),
  CHECK (cliente_id IS NULL OR fornecedor_id IS NULL),
  -- transferência tem destino; entrada e saída não têm
  CHECK ((tipo = 'transferencia') = (carteira_destino_id IS NOT NULL)),
  CHECK (carteira_destino_id IS NULL OR carteira_destino_id <> carteira_id),

  -- TODAS compostas com casa_id: impedem um movimento apontar para carteira,
  -- pessoa, cliente ou pasta de OUTRA casa. Sem isto, um JOIN errado vaza
  -- dado entre clientes, e o banco não reclama.
  FOREIGN KEY (categoria, escopo) REFERENCES categoria (id, escopo),
  FOREIGN KEY (lancou_id, casa_id) REFERENCES pessoa (id, casa_id) ON DELETE SET NULL,
  FOREIGN KEY (pagou_id, casa_id) REFERENCES pessoa (id, casa_id) ON DELETE SET NULL,
  FOREIGN KEY (carteira_id, casa_id) REFERENCES carteira (id, casa_id) ON DELETE SET NULL,
  FOREIGN KEY (carteira_destino_id, casa_id) REFERENCES carteira (id, casa_id) ON DELETE SET NULL,
  FOREIGN KEY (cliente_id, casa_id) REFERENCES cliente (id, casa_id) ON DELETE SET NULL,
  FOREIGN KEY (fornecedor_id, casa_id) REFERENCES fornecedor (id, casa_id) ON DELETE SET NULL,
  FOREIGN KEY (pasta_id, casa_id, bolso) REFERENCES pasta (id, casa_id, bolso) ON DELETE SET NULL,
  FOREIGN KEY (recorrente_id, casa_id) REFERENCES recorrente (id, casa_id) ON DELETE SET NULL
);

-- "o que vai sair": só o que está em aberto, ordenado por vencimento
CREATE INDEX movimento_caixa ON movimento (casa_id, bolso, data_caixa)
  WHERE situacao = 'pendente';
-- "para onde foi" e "resultado mensal"
CREATE INDEX movimento_fato ON movimento (casa_id, bolso, data_fato)
  WHERE tipo <> 'transferencia';
CREATE INDEX movimento_pasta ON movimento (pasta_id) WHERE pasta_id IS NOT NULL;
-- fatura do cartão
CREATE INDEX movimento_carteira ON movimento (carteira_id, data_fato)
  WHERE carteira_id IS NOT NULL;
-- não lançar duas vezes a mesma ocorrência de um recorrente
CREATE UNIQUE INDEX recorrente_ocorrencia ON movimento (recorrente_id, data_caixa)
  WHERE recorrente_id IS NOT NULL;

-- ------------------------------------------------------ orçamento e regras

CREATE TABLE orcamento (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id   uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  bolso     text NOT NULL CHECK (bolso IN ('casa', 'meu', 'negocio')),
  categoria text NOT NULL REFERENCES categoria(id),
  valor     numeric(14,2) NOT NULL CHECK (valor > 0),
  UNIQUE (casa_id, bolso, categoria)
);

-- Classifica uma vez, aplica sozinha depois. É conforto de uso e controle de
-- custo ao mesmo tempo: cada acerto aqui é uma chamada de IA que não acontece.
CREATE TABLE regra (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id       uuid NOT NULL REFERENCES casa(id) ON DELETE CASCADE,
  -- normalizado na aplicação: minúsculo, sem acento, sem pontuação
  gatilho       text NOT NULL,
  categoria     text NOT NULL REFERENCES categoria(id),
  bolso         text NOT NULL CHECK (bolso IN ('casa', 'meu', 'negocio')),
  pasta_id      uuid,
  acertos       integer NOT NULL DEFAULT 1,
  atualizada_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (casa_id, gatilho),
  FOREIGN KEY (pasta_id, casa_id, bolso) REFERENCES pasta (id, casa_id, bolso) ON DELETE SET NULL
);

-- ------------------------------------------------------------- operacionais

-- Estas duas crescem para sempre se ninguém limpar. Ver o job no fim.
CREATE TABLE conversa (
  telefone      text PRIMARY KEY,
  estado        jsonb NOT NULL,
  atualizada_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX conversa_velha ON conversa (atualizada_em);

CREATE TABLE mensagem_vista (
  id       text PRIMARY KEY,
  vista_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mensagem_vista_velha ON mensagem_vista (vista_em);

-- ------------------------------------------------------------------- notas
--
-- APAGAR OS DADOS DE UMA CASA (LGPD): DELETE FROM casa WHERE id = $1.
-- Todo o resto cai em cascata. É o runbook de exclusão, e ele é testável.
--
-- LIMPEZA (rodar diariamente):
--   DELETE FROM mensagem_vista WHERE vista_em < now() - interval '7 days';
--   DELETE FROM conversa WHERE atualizada_em < now() - interval '30 days';
--
-- TELEFONE: pessoa.telefone é único no sistema inteiro, então um WhatsApp
-- pertence a uma casa só. Isso fecha a porta para quem participa de duas casas
-- (pai separado, por exemplo). É decisão de produto, não limitação técnica —
-- mudar depois exige tabela de vínculo e mexe em tudo. Ver PLANOS.md.
--
-- PARCELAS: a soma das parcelas pode não fechar com o total por arredondamento.
-- A aplicação joga a diferença na última parcela.
