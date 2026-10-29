-- Agentes que propõem e o dono aprova pelo WhatsApp, controle de custo do
-- WhatsApp por empresa e créditos de campanha (marketing à parte).
-- Só cria tabelas e colunas: não muda dado existente.

-- Custo por empresa (envios.js): além da resposta do bot (servico) e do código
-- de login (modelo), o que o Zappy manda por conta própria (proativo: resumo,
-- alertas, propostas, régua automática) e a campanha paga com crédito
-- (marketing, a categoria mais cara da Meta).
ALTER TABLE envio_mes DROP CONSTRAINT IF EXISTS envio_mes_tipo_check;
ALTER TABLE envio_mes ADD CONSTRAINT envio_mes_tipo_check CHECK (tipo IN ('servico', 'modelo', 'proativo', 'marketing'));

-- As propostas dos agentes (agentes.js): uma por tipo, empresa e dia, numeradas
-- no dia (o dono responde "sim 1"). `dados` guarda o que a aprovação executa.
CREATE TABLE IF NOT EXISTS agente_proposta (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id       uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  dia           date NOT NULL,
  numero        integer NOT NULL CHECK (numero > 0),
  tipo          text NOT NULL CHECK (tipo IN ('cobranca', 'compra', 'reconquista', 'conciliacao')),
  titulo        text NOT NULL,
  detalhe       text,
  dados         jsonb NOT NULL DEFAULT '{}',
  custo         numeric(10, 2) NOT NULL DEFAULT 0,
  situacao      text NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente', 'aprovada', 'recusada', 'expirada', 'falhou')),
  resultado     text,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  decidido_em   timestamptz,
  decidido_por  uuid,
  UNIQUE (casa_id, dia, numero),
  UNIQUE (casa_id, dia, tipo)
);
CREATE INDEX IF NOT EXISTS agente_proposta_pendente ON agente_proposta (casa_id, dia) WHERE situacao = 'pendente';

-- Quais agentes a empresa quer (padrão: todos os que existem no plano).
ALTER TABLE casa ADD COLUMN IF NOT EXISTS agentes jsonb;

-- Créditos de campanha: livro de entradas (compra, ajuste, devolução de envio
-- que falhou) e saídas (envio). Saldo = soma. Uma compra entra uma vez só.
CREATE TABLE IF NOT EXISTS credito_campanha (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id     uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  quantidade  integer NOT NULL CHECK (quantidade <> 0),
  motivo      text NOT NULL CHECK (motivo IN ('compra', 'envio', 'devolucao', 'estorno', 'ajuste')),
  referencia  text,
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS credito_campanha_casa ON credito_campanha (casa_id);
-- uma compra e um estorno por pagamento (o estorno tem a mesma referência da compra)
CREATE UNIQUE INDEX IF NOT EXISTS credito_campanha_compra ON credito_campanha (casa_id, motivo, referencia) WHERE motivo IN ('compra', 'estorno');

-- O pacote comprado (cobrança avulsa no Asaas, externalReference "pacote:…").
CREATE TABLE IF NOT EXISTS pacote_compra (
  id            text PRIMARY KEY,               -- id da cobrança no provedor
  casa_id       uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  pacote        text NOT NULL,
  mensagens     integer NOT NULL CHECK (mensagens > 0),
  valor         numeric(10, 2) NOT NULL,
  status        text NOT NULL,
  link          text,
  creditado_em  timestamptz,
  estornado_em  timestamptz,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pacote_compra_casa ON pacote_compra (casa_id, criado_em DESC);

-- Campanha que saiu pelo número do Zappy (com crédito): o canal e o número
-- para o SAIR achar de qual empresa era.
ALTER TABLE campanha_envio ADD COLUMN IF NOT EXISTS canal text NOT NULL DEFAULT 'link';
ALTER TABLE campanha_envio ADD COLUMN IF NOT EXISTS telefone text;
CREATE INDEX IF NOT EXISTS campanha_envio_telefone ON campanha_envio (telefone) WHERE canal = 'zappy';
