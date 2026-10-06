-- CRM: o plano "+Empresa CRM" e o que o módulo guarda.
--
-- O que o CRM CALCULA (ritmo de compra, segmentos, o que o cliente mais leva,
-- quem compra o produto que chegou) sai das vendas na hora, por consulta —
-- nada disso é digitado nem fica guardado para envelhecer. Aqui fica só o
-- que é decisão ou conversa do dono:
--
-- 1) PLANO 'crm' acima do Premium (casa e assinatura).
-- 2) CLIENTE: aniversário, origem (de onde veio), aceite de ofertas (LGPD:
--    data e de onde veio o aceite) e o próximo passo com data.
-- 3) CLIENTE_ETIQUETA: os interesses marcados à mão (as automáticas vêm das
--    categorias que ele compra e não são gravadas).
-- 4) CLIENTE_NOTA: anotações da conversa, com quem escreveu.
-- 5) OPORTUNIDADE (+ eventos): o funil. Lead pode ainda não ser cliente
--    (nome e telefone soltos). Liga no orçamento e na venda que fecharam.
-- 6) CAMPANHA (+ envios): a mensagem para um grupo de clientes, mandada um a
--    um pelo WhatsApp do dono, e o retorno medido pelas vendas depois.

ALTER TABLE casa DROP CONSTRAINT IF EXISTS casa_plano_check;
ALTER TABLE casa ADD CONSTRAINT casa_plano_check CHECK (plano IN ('nenhum', 'essencial', 'plus', 'pro', 'premium', 'crm'));
ALTER TABLE assinatura DROP CONSTRAINT IF EXISTS assinatura_plano_check;
ALTER TABLE assinatura ADD CONSTRAINT assinatura_plano_check CHECK (plano IN ('essencial', 'plus', 'pro', 'premium', 'crm'));

ALTER TABLE cliente ADD COLUMN IF NOT EXISTS aniversario      date;
ALTER TABLE cliente ADD COLUMN IF NOT EXISTS origem           text;
ALTER TABLE cliente ADD COLUMN IF NOT EXISTS ofertas_aceite_em timestamptz;
ALTER TABLE cliente ADD COLUMN IF NOT EXISTS ofertas_origem   text;
ALTER TABLE cliente ADD COLUMN IF NOT EXISTS proximo_contato  date;
ALTER TABLE cliente ADD COLUMN IF NOT EXISTS proximo_passo    text;
ALTER TABLE cliente ADD CONSTRAINT cliente_origem_valida CHECK (origem IS NULL OR origem IN
  ('indicacao', 'instagram', 'facebook', 'google', 'whatsapp', 'balcao', 'site', 'evento', 'outro')) NOT VALID;
ALTER TABLE cliente ADD CONSTRAINT cliente_ofertas_origem_tamanho CHECK (ofertas_origem IS NULL OR length(ofertas_origem) <= 80) NOT VALID;
ALTER TABLE cliente ADD CONSTRAINT cliente_proximo_passo_tamanho CHECK (proximo_passo IS NULL OR length(proximo_passo) <= 200) NOT VALID;
CREATE INDEX IF NOT EXISTS cliente_proximo ON cliente (casa_id, proximo_contato) WHERE proximo_contato IS NOT NULL;

CREATE TABLE IF NOT EXISTS cliente_etiqueta (
  casa_id    uuid NOT NULL,
  cliente_id uuid NOT NULL,
  etiqueta   text NOT NULL CHECK (length(etiqueta) BETWEEN 1 AND 30),
  criado_em  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cliente_id, etiqueta),
  FOREIGN KEY (cliente_id, casa_id) REFERENCES cliente (id, casa_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cliente_etiqueta_casa ON cliente_etiqueta (casa_id, etiqueta);

CREATE TABLE IF NOT EXISTS cliente_nota (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id    uuid NOT NULL,
  cliente_id uuid NOT NULL,
  texto      text NOT NULL CHECK (length(texto) BETWEEN 1 AND 1000),
  pessoa_id  uuid,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (cliente_id, casa_id) REFERENCES cliente (id, casa_id) ON DELETE CASCADE,
  FOREIGN KEY (pessoa_id, casa_id) REFERENCES pessoa (id, casa_id) ON DELETE SET NULL (pessoa_id)
);
CREATE INDEX IF NOT EXISTS cliente_nota_cliente ON cliente_nota (cliente_id, criado_em DESC);

CREATE TABLE IF NOT EXISTS oportunidade (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id        uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  numero         integer NOT NULL,
  cliente_id     uuid,
  -- lead que ainda não é cliente: nome e telefone soltos (vira cliente ao ganhar)
  contato_nome   text CHECK (contato_nome IS NULL OR length(contato_nome) <= 80),
  contato_tel    text CHECK (contato_tel IS NULL OR contato_tel ~ '^[0-9]{10,15}$'),
  titulo         text NOT NULL CHECK (length(titulo) BETWEEN 1 AND 120),
  valor          numeric(14,2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
  etapa          text NOT NULL DEFAULT 'contato'
                 CHECK (etapa IN ('contato', 'qualificado', 'orcamento', 'negociacao', 'ganho', 'perdido')),
  origem         text CHECK (origem IS NULL OR origem IN
                   ('indicacao', 'instagram', 'facebook', 'google', 'whatsapp', 'balcao', 'site', 'evento', 'orcamento', 'outro')),
  proxima_acao   text CHECK (proxima_acao IS NULL OR length(proxima_acao) <= 200),
  proxima_data   date,
  proposta_id    uuid,
  venda_id       uuid REFERENCES venda (id) ON DELETE SET NULL,
  motivo_perda   text CHECK (motivo_perda IS NULL OR motivo_perda IN ('preco', 'prazo', 'concorrente', 'desistiu', 'sem_resposta', 'outro')),
  motivo_texto   text CHECK (motivo_texto IS NULL OR length(motivo_texto) <= 300),
  responsavel_id uuid,
  criado_por     uuid,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  etapa_desde    timestamptz NOT NULL DEFAULT now(),
  fechado_em     timestamptz,
  UNIQUE (casa_id, numero),
  UNIQUE (id, casa_id),
  CHECK (cliente_id IS NOT NULL OR contato_nome IS NOT NULL),
  CHECK ((etapa IN ('ganho', 'perdido')) = (fechado_em IS NOT NULL)),
  CHECK (etapa <> 'perdido' OR motivo_perda IS NOT NULL),
  FOREIGN KEY (cliente_id, casa_id) REFERENCES cliente (id, casa_id) ON DELETE CASCADE,
  FOREIGN KEY (proposta_id, casa_id) REFERENCES proposta (id, casa_id) ON DELETE SET NULL (proposta_id),
  FOREIGN KEY (responsavel_id, casa_id) REFERENCES pessoa (id, casa_id) ON DELETE SET NULL (responsavel_id),
  FOREIGN KEY (criado_por, casa_id) REFERENCES pessoa (id, casa_id) ON DELETE SET NULL (criado_por)
);
CREATE INDEX IF NOT EXISTS oportunidade_casa ON oportunidade (casa_id, etapa, proxima_data);
-- um orçamento entra no funil uma vez só
CREATE UNIQUE INDEX IF NOT EXISTS oportunidade_proposta ON oportunidade (proposta_id) WHERE proposta_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS oportunidade_evento (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id         uuid NOT NULL,
  oportunidade_id uuid NOT NULL,
  de              text,
  para            text NOT NULL,
  texto           text CHECK (texto IS NULL OR length(texto) <= 300),
  pessoa_id       uuid,
  criado_em       timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (oportunidade_id, casa_id) REFERENCES oportunidade (id, casa_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS oportunidade_evento_op ON oportunidade_evento (oportunidade_id, criado_em);

CREATE TABLE IF NOT EXISTS campanha (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id    uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  numero     integer NOT NULL,
  nome       text NOT NULL CHECK (length(nome) BETWEEN 1 AND 80),
  -- o grupo escolhido: segmento, etiqueta, produto comprado, cidade (jsonb)
  filtro     jsonb NOT NULL DEFAULT '{}',
  mensagem   text NOT NULL CHECK (length(mensagem) BETWEEN 1 AND 1000),
  -- é oferta (só para quem aceitou) ou relacionamento (pós-venda, aniversário)
  tipo       text NOT NULL DEFAULT 'oferta' CHECK (tipo IN ('oferta', 'relacionamento')),
  criado_por uuid,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (casa_id, numero),
  UNIQUE (id, casa_id)
);

CREATE TABLE IF NOT EXISTS campanha_envio (
  campanha_id uuid NOT NULL,
  casa_id     uuid NOT NULL,
  cliente_id  uuid NOT NULL,
  enviado_em  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (campanha_id, cliente_id),
  FOREIGN KEY (campanha_id, casa_id) REFERENCES campanha (id, casa_id) ON DELETE CASCADE,
  FOREIGN KEY (cliente_id, casa_id) REFERENCES cliente (id, casa_id) ON DELETE CASCADE
);
