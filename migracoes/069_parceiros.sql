-- Programa de parceiros (contadores, consultores e agências que trazem
-- clientes). Separado da indicação de 30 dias (indicacao_recompensa): aquela é
-- empresa indicando empresa e paga em dias de plano; esta é um parceiro de fora
-- e paga em dinheiro, uma comissão recorrente sobre cada mensalidade paga.
--
-- Só cria tabelas e colunas novas (todas vazias ou com padrão): não muda
-- nenhum dado existente. Idempotente.

CREATE TABLE IF NOT EXISTS parceiro (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome        text NOT NULL CHECK (length(nome) BETWEEN 2 AND 120),
  -- CPF ou CNPJ, só dígitos: é para quem o Pix da comissão vai, e um
  -- documento é um parceiro só (o mesmo contador não ganha duas vezes)
  documento   text NOT NULL UNIQUE CHECK (documento ~ '^([0-9]{11}|[0-9]{14})$'),
  tipo        text NOT NULL CHECK (tipo IN ('contador', 'consultor', 'agencia', 'outro')),
  email       text CHECK (email IS NULL OR length(email) <= 120),
  telefone    text CHECK (telefone IS NULL OR length(telefone) <= 20),
  chave_pix   text CHECK (chave_pix IS NULL OR length(chave_pix) <= 140),
  -- o código do link (/p/CODIGO) e da mensagem "Parceiro: CODIGO"
  codigo      text NOT NULL UNIQUE CHECK (codigo ~ '^[A-Z0-9]{4,12}$'),
  -- a regra da comissão é DO PARCEIRO (negociável), e cada linha de comissão
  -- guarda a regra com que nasceu: mudar o percentual não reescreve o passado
  percentual  numeric(5,2) NOT NULL DEFAULT 10 CHECK (percentual >= 0 AND percentual <= 50),
  meses       smallint NOT NULL DEFAULT 12 CHECK (meses BETWEEN 1 AND 120),
  -- o painel do parceiro abre por um link secreto; aqui só o hash dele
  painel_hash text UNIQUE CHECK (painel_hash IS NULL OR length(painel_hash) = 64),
  ativo       boolean NOT NULL DEFAULT true,
  observacao  text CHECK (observacao IS NULL OR length(observacao) <= 500),
  criado_em   timestamptz NOT NULL DEFAULT now()
);

-- a empresa trazida pelo parceiro; o vínculo nasce no cadastro e não troca
ALTER TABLE casa ADD COLUMN IF NOT EXISTS parceiro_id uuid REFERENCES parceiro (id) ON DELETE SET NULL;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS parceiro_desde timestamptz;
-- o parceiro contador só vê o Contador e impostos se a empresa deixar
ALTER TABLE casa ADD COLUMN IF NOT EXISTS parceiro_ve_contador boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS casa_parceiro ON casa (parceiro_id) WHERE parceiro_id IS NOT NULL;

-- Uma linha por pagamento confirmado (tipo comissao) e, se o pagamento for
-- estornado ou contestado, outra linha negativa (tipo estorno). Nada se apaga:
-- o "a pagar" é a soma das linhas a pagar, e o estorno de uma comissão já paga
-- desconta da próxima.
CREATE TABLE IF NOT EXISTS parceiro_comissao (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parceiro_id  uuid NOT NULL REFERENCES parceiro (id) ON DELETE CASCADE,
  casa_id      uuid REFERENCES casa (id) ON DELETE SET NULL,
  empresa      text,           -- o nome na época: a empresa pode ser apagada (LGPD) e a comissão fica
  pagamento_id text NOT NULL,
  tipo         text NOT NULL CHECK (tipo IN ('comissao', 'estorno')),
  base         numeric(10,2) NOT NULL,
  percentual   numeric(5,2) NOT NULL,
  valor        numeric(10,2) NOT NULL,
  meses        numeric(5,2) NOT NULL DEFAULT 0,   -- quanto da janela de N meses esta linha usou
  competencia  date NOT NULL,                      -- o dia do pagamento (o "mês" da comissão)
  status       text NOT NULL DEFAULT 'a_pagar' CHECK (status IN ('a_pagar', 'paga')),
  paga_em      timestamptz,
  paga_por     text CHECK (paga_por IS NULL OR length(paga_por) <= 120),
  criado_em    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pagamento_id, tipo),
  CHECK ((tipo = 'comissao') = (valor >= 0)),
  CHECK ((status = 'paga') = (paga_em IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS parceiro_comissao_parceiro ON parceiro_comissao (parceiro_id, competencia DESC);

-- o acesso de contador que o parceiro abre pelo painel dele: o mesmo
-- acesso_contador de sempre, marcado, para cair junto quando a empresa tirar a permissão
ALTER TABLE acesso_contador ADD COLUMN IF NOT EXISTS parceiro_id uuid REFERENCES parceiro (id) ON DELETE CASCADE;
