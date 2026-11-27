-- O ambiente do contador, onda 1 (estudo dos concorrentes, 27/11/2026).
--
--   escopo 'fiscal'              o vínculo e o convite ganham um escopo novo: as
--                                notas (XML de saída e entrada) e a conferência
--                                fiscal, sem o financeiro do pacote. O CHECK das
--                                duas tabelas é trocado; nenhum vínculo muda.
--   nota_compra.xml              o XML da nota de compra (gzip), guardado na
--                                entrada daqui em diante (as antigas ficam sem).
--   escritorio_pedido_documento  o escritório pede um documento ou explicação à
--                                empresa (no lugar do WhatsApp); a empresa vê,
--                                responde, e o escritório dá por resolvido.
--   periodo_retrato              os números do mês no momento em que foi fechado.
--                                Fica mesmo depois de o dono reabrir: é o que diz
--                                ao contador que o número mudou depois de fechado.
--
-- Não muda dado existente (só o CHECK dos escopos, que fica mais largo).
-- Idempotente; não cita o esquema.

DO $$
DECLARE r record; t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['escritorio_vinculo', 'escritorio_convite'] LOOP
    FOR r IN SELECT conname FROM pg_constraint
              WHERE conrelid = (quote_ident(current_schema()) || '.' || t)::regclass
                AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%escopos%' AND pg_get_constraintdef(oid) LIKE '%pacote%' LOOP
      EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', t, r.conname);
    END LOOP;
  END LOOP;
END $$;
ALTER TABLE escritorio_vinculo ADD CONSTRAINT escritorio_vinculo_escopos_validos
  CHECK (escopos <@ ARRAY['ver', 'pacote', 'fiscal', 'mapa', 'fechar'] AND cardinality(escopos) >= 1);
ALTER TABLE escritorio_convite ADD CONSTRAINT escritorio_convite_escopos_validos
  CHECK (escopos IS NULL OR escopos <@ ARRAY['ver', 'pacote', 'fiscal', 'mapa', 'fechar']);

-- as ações novas da trilha: notas, lançamentos no layout, pedidos de documento e
-- o administrador do escritório zerando o acesso de um colaborador
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conname FROM pg_constraint
            WHERE conrelid = (quote_ident(current_schema()) || '.escritorio_trilha')::regclass
              AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%acao%' LOOP
    EXECUTE format('ALTER TABLE escritorio_trilha DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;
ALTER TABLE escritorio_trilha ADD CONSTRAINT escritorio_trilha_acao_valida
  CHECK (acao IN ('carteira', 'ver_mes', 'pacote', 'pacote_lote', 'relatorio', 'mapa_ver', 'mapa_salvar', 'fechar_mes', 'pedir', 'convite_aceito',
                  'login', 'login_falhou', 'negado', 'fiscal', 'lancamentos', 'pedido_documento', 'pedido_resolvido', 'acesso_zerado'));

-- a equipe do escritório: o convite de colaborador ganha o usuário alvo quando é
-- para ZERAR o acesso de quem já existe (perdeu o celular ou a senha): o
-- administrador gera o link, a pessoa cria senha nova e ativa o app de novo
ALTER TABLE escritorio_convite ADD COLUMN IF NOT EXISTS usuario_alvo uuid REFERENCES escritorio_usuario (id) ON DELETE CASCADE;

ALTER TABLE nota_compra ADD COLUMN IF NOT EXISTS xml bytea;

CREATE TABLE IF NOT EXISTS escritorio_pedido_documento (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id        uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  escritorio_id  uuid NOT NULL REFERENCES escritorio (id) ON DELETE CASCADE,
  vinculo_id     uuid REFERENCES escritorio_vinculo (id) ON DELETE SET NULL,
  usuario_id     uuid REFERENCES escritorio_usuario (id) ON DELETE SET NULL,
  usuario_nome   text NOT NULL CHECK (length(usuario_nome) BETWEEN 1 AND 120),
  mes            date CHECK (mes IS NULL OR extract(day FROM mes) = 1),
  -- o lançamento a que o pedido se refere (opcional): "despesa de R$ 1.250 sem nota"
  movimento_id   uuid,
  texto          text NOT NULL CHECK (length(texto) BETWEEN 3 AND 1000),
  prazo          date,
  estado         text NOT NULL DEFAULT 'aberto' CHECK (estado IN ('aberto', 'respondido', 'resolvido', 'cancelado')),
  visto_em       timestamptz,
  resposta       text CHECK (resposta IS NULL OR length(resposta) <= 2000),
  respondido_por uuid REFERENCES pessoa (id) ON DELETE SET NULL,
  respondido_em  timestamptz,
  resolvido_em   timestamptz,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  CHECK (estado <> 'respondido' OR respondido_em IS NOT NULL),
  CHECK (estado <> 'resolvido' OR resolvido_em IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS escritorio_pedido_documento_casa ON escritorio_pedido_documento (casa_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS escritorio_pedido_documento_aberto ON escritorio_pedido_documento (escritorio_id, casa_id) WHERE estado IN ('aberto', 'respondido');

CREATE TABLE IF NOT EXISTS periodo_retrato (
  casa_id     uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  mes         date NOT NULL CHECK (extract(day FROM mes) = 1),
  fechado_em  timestamptz NOT NULL DEFAULT now(),
  receita     numeric(14,2) NOT NULL,
  despesas    numeric(14,2) NOT NULL,
  resultado   numeric(14,2) NOT NULL,
  lancamentos integer NOT NULL,
  PRIMARY KEY (casa_id, mes)
);
