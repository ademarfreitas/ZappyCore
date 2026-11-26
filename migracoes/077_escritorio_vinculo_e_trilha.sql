-- O ambiente do contador (multiempresa), etapa 2: vínculo, convite, atribuição
-- e a trilha de acesso.
--
--   escritorio_vinculo    o consentimento da empresa: estado (pendente, ativo,
--                         pausado, revogado), escopos, prazo, quem pediu e quem
--                         aprovou. Um escritório com acesso por empresa.
--   escritorio_convite    token de uso único (SÓ O HASH) para o vínculo
--                         (empresa → contador) e para colaborador.
--   escritorio_atribuicao a carteira de cada colaborador 'auxiliar'.
--   escritorio_trilha     quem do escritório viu ou baixou o quê, em qual
--                         empresa. SÓ ACRESCENTA; leituras repetidas do mesmo dia
--                         viram uma linha com contador.
--
-- Os vínculos antigos (contador_empresa, 073, e "trouxe + permitiu") viram
-- vínculos ativos por 12 meses, para ninguém perder o acesso na troca.
-- Nenhuma tabela existente muda. Idempotente; não cita o esquema.

CREATE TABLE IF NOT EXISTS escritorio_vinculo (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escritorio_id uuid NOT NULL REFERENCES escritorio (id) ON DELETE CASCADE,
  casa_id       uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  estado        text NOT NULL CHECK (estado IN ('pendente', 'ativo', 'pausado', 'revogado')),
  iniciado_por  text NOT NULL CHECK (iniciado_por IN ('escritorio', 'empresa', 'legado')),
  -- o que o escritório pode fazer nesta empresa (lista fechada, escopos.js)
  escopos       text[] NOT NULL DEFAULT ARRAY['ver', 'pacote']
                CHECK (escopos <@ ARRAY['ver', 'pacote', 'mapa', 'fechar'] AND cardinality(escopos) >= 1),
  pedido_por_usuario uuid REFERENCES escritorio_usuario (id) ON DELETE SET NULL,
  pedido_em     timestamptz,
  cnpj_informado text CHECK (cnpj_informado IS NULL OR cnpj_informado ~ '^[0-9]{14}$'),
  aprovado_por  uuid REFERENCES pessoa (id) ON DELETE SET NULL,
  aprovado_em   timestamptz,
  -- 'ativo' sempre tem prazo; sem prazo não há acesso
  expira_em     timestamptz,
  pausado_em    timestamptz,
  pausado_por   uuid REFERENCES pessoa (id) ON DELETE SET NULL,
  revogado_em   timestamptz,
  revogado_por_pessoa  uuid REFERENCES pessoa (id) ON DELETE SET NULL,
  revogado_por_usuario uuid REFERENCES escritorio_usuario (id) ON DELETE SET NULL,
  motivo        text CHECK (motivo IS NULL OR motivo IN ('negado', 'revogado_empresa', 'revogado_escritorio', 'expirado', 'substituido', 'suspenso')),
  criado_em     timestamptz NOT NULL DEFAULT now(),
  CHECK (estado <> 'ativo' OR (aprovado_em IS NOT NULL AND expira_em IS NOT NULL)),
  CHECK (estado <> 'pausado' OR (aprovado_em IS NOT NULL AND expira_em IS NOT NULL)),
  CHECK (estado <> 'revogado' OR revogado_em IS NOT NULL)
);
-- um pedido ou vínculo vivo por par; e UM escritório com acesso por empresa (a regra da 073)
CREATE UNIQUE INDEX IF NOT EXISTS escritorio_vinculo_par  ON escritorio_vinculo (escritorio_id, casa_id) WHERE estado <> 'revogado';
CREATE UNIQUE INDEX IF NOT EXISTS escritorio_vinculo_casa ON escritorio_vinculo (casa_id) WHERE estado IN ('ativo', 'pausado');
CREATE INDEX IF NOT EXISTS escritorio_vinculo_carteira    ON escritorio_vinculo (escritorio_id) WHERE estado = 'ativo';

CREATE TABLE IF NOT EXISTS escritorio_convite (
  token_hash    text PRIMARY KEY CHECK (length(token_hash) = 64),
  finalidade    text NOT NULL CHECK (finalidade IN ('vinculo', 'colaborador')),
  email_destino text CHECK (email_destino IS NULL OR length(email_destino) <= 120),
  casa_id       uuid REFERENCES casa (id) ON DELETE CASCADE,
  escopos       text[] CHECK (escopos IS NULL OR escopos <@ ARRAY['ver', 'pacote', 'mapa', 'fechar']),
  prazo_meses   smallint CHECK (prazo_meses IS NULL OR prazo_meses BETWEEN 1 AND 24),
  convidado_por_pessoa  uuid REFERENCES pessoa (id) ON DELETE SET NULL,
  escritorio_id uuid REFERENCES escritorio (id) ON DELETE CASCADE,
  perfil        text CHECK (perfil IS NULL OR perfil IN ('admin', 'contador', 'auxiliar')),
  convidado_por_usuario uuid REFERENCES escritorio_usuario (id) ON DELETE SET NULL,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  expira_em     timestamptz NOT NULL,
  usado_em      timestamptz,
  usado_por     uuid REFERENCES escritorio_usuario (id) ON DELETE SET NULL,
  CHECK ((finalidade = 'vinculo' AND casa_id IS NOT NULL AND escopos IS NOT NULL AND prazo_meses IS NOT NULL)
      OR (finalidade = 'colaborador' AND escritorio_id IS NOT NULL AND perfil IS NOT NULL))
);

-- o 'auxiliar' só vê as empresas atribuídas; admin e contador veem as do escritório
CREATE TABLE IF NOT EXISTS escritorio_atribuicao (
  usuario_id uuid NOT NULL REFERENCES escritorio_usuario (id) ON DELETE CASCADE,
  vinculo_id uuid NOT NULL REFERENCES escritorio_vinculo (id) ON DELETE CASCADE,
  PRIMARY KEY (usuario_id, vinculo_id)
);

CREATE TABLE IF NOT EXISTS escritorio_trilha (
  id            bigserial PRIMARY KEY,
  quando        timestamptz NOT NULL DEFAULT now(),
  dia           date NOT NULL DEFAULT current_date,
  escritorio_id uuid NOT NULL REFERENCES escritorio (id) ON DELETE CASCADE,
  usuario_id    uuid REFERENCES escritorio_usuario (id) ON DELETE SET NULL,
  -- o nome na época (a pessoa pode sair do escritório)
  usuario_nome  text,
  casa_id       uuid REFERENCES casa (id) ON DELETE CASCADE,
  vinculo_id    uuid REFERENCES escritorio_vinculo (id) ON DELETE SET NULL,
  acao          text NOT NULL CHECK (acao IN ('carteira', 'ver_mes', 'pacote', 'pacote_lote', 'relatorio', 'mapa_ver', 'mapa_salvar',
                                              'fechar_mes', 'pedir', 'convite_aceito', 'login', 'login_falhou', 'negado')),
  mes           text CHECK (mes IS NULL OR mes ~ '^[0-9]{4}-[0-9]{2}$'),
  vezes         int NOT NULL DEFAULT 1,
  ip_hash       text CHECK (ip_hash IS NULL OR length(ip_hash) <= 32),
  aparelho      text CHECK (aparelho IS NULL OR length(aparelho) <= 120)
);
-- leitura repetida no mesmo dia vira UMA linha com contador (a carteira abre 80 empresas de uma vez)
CREATE UNIQUE INDEX IF NOT EXISTS escritorio_trilha_dia ON escritorio_trilha (usuario_id, casa_id, acao, dia, (COALESCE(mes, '')))
  WHERE acao IN ('carteira', 'ver_mes', 'mapa_ver');
CREATE INDEX IF NOT EXISTS escritorio_trilha_casa ON escritorio_trilha (casa_id, quando DESC);
CREATE INDEX IF NOT EXISTS escritorio_trilha_escritorio ON escritorio_trilha (escritorio_id, quando DESC);

-- só acrescenta: sem DELETE e sem UPDATE (menos o contador "vezes/quando" do agrupamento).
-- O que vem de dentro de outro gatilho (pg_trigger_depth > 1) é a própria chave
-- estrangeira: apagar a empresa por LGPD apaga a trilha dela (ON DELETE CASCADE), e a
-- saída de um usuário só zera o ponteiro (SET NULL). Um DELETE ou UPDATE direto é recusado.
CREATE OR REPLACE FUNCTION escritorio_trilha_imutavel() RETURNS trigger AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'escritorio_trilha só acrescenta'; END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.acao IS DISTINCT FROM OLD.acao OR NEW.casa_id IS DISTINCT FROM OLD.casa_id
     OR NEW.usuario_id IS DISTINCT FROM OLD.usuario_id OR NEW.escritorio_id IS DISTINCT FROM OLD.escritorio_id
     OR NEW.mes IS DISTINCT FROM OLD.mes OR NEW.dia IS DISTINCT FROM OLD.dia OR NEW.usuario_nome IS DISTINCT FROM OLD.usuario_nome
     OR NEW.vinculo_id IS DISTINCT FROM OLD.vinculo_id OR NEW.vezes < OLD.vezes THEN
    RAISE EXCEPTION 'escritorio_trilha só acrescenta';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS escritorio_trilha_imutavel ON escritorio_trilha;
CREATE TRIGGER escritorio_trilha_imutavel BEFORE UPDATE OR DELETE ON escritorio_trilha
  FOR EACH ROW EXECUTE FUNCTION escritorio_trilha_imutavel();

-- achar a empresa pelo CNPJ digitado (casa.cnpj é texto livre, pode ter pontuação)
CREATE INDEX IF NOT EXISTS casa_cnpj_digitos ON casa ((regexp_replace(cnpj, '[^0-9]', '', 'g'))) WHERE cnpj IS NOT NULL;

-- os vínculos antigos viram vínculos ativos por 12 meses (revisar na etapa 3):
-- 1) quem conectou o escritório pelo código (contador_empresa, 073)
INSERT INTO escritorio_vinculo (escritorio_id, casa_id, estado, iniciado_por, escopos, aprovado_em, expira_em)
SELECT e.id, ce.casa_id, 'ativo', 'legado', ARRAY['ver', 'pacote', 'mapa', 'fechar'], ce.conectado_em, now() + interval '12 months'
  FROM contador_empresa ce JOIN escritorio e ON e.parceiro_id = ce.parceiro_id
 WHERE ce.revogado_em IS NULL
ON CONFLICT DO NOTHING;
-- 2) o escritório que trouxe a empresa e ela deixou ver ("trouxe + permitiu")
INSERT INTO escritorio_vinculo (escritorio_id, casa_id, estado, iniciado_por, escopos, aprovado_em, expira_em)
SELECT e.id, c.id, 'ativo', 'legado', ARRAY['ver', 'pacote', 'mapa', 'fechar'], COALESCE(c.parceiro_desde, now()), now() + interval '12 months'
  FROM casa c JOIN escritorio e ON e.parceiro_id = c.parceiro_id
 WHERE c.parceiro_ve_contador
ON CONFLICT DO NOTHING;
