-- Avisos do sistema ao dono: ficam no painel (sino) e só vão ao WhatsApp
-- conforme a preferência da empresa. Cada mensagem do bot é cobrada pela
-- Meta, e o WhatsApp deixou de ser o canal principal: nota autorizada,
-- caixa fechado e orçamento respondido não precisam virar mensagem — nota
-- rejeitada sim (pede ação).
--
-- avisos_whatsapp: 'todos' (como antes) | 'importantes' (padrão: só o que
-- pede ação) | 'nenhum' (só no painel).
ALTER TABLE casa ADD COLUMN IF NOT EXISTS avisos_whatsapp text NOT NULL DEFAULT 'importantes';
ALTER TABLE casa DROP CONSTRAINT IF EXISTS casa_avisos_whatsapp;
ALTER TABLE casa ADD CONSTRAINT casa_avisos_whatsapp CHECK (avisos_whatsapp IN ('todos', 'importantes', 'nenhum'));

CREATE TABLE IF NOT EXISTS aviso (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id    uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  tipo       text NOT NULL CHECK (length(tipo) <= 40),
  texto      text NOT NULL CHECK (length(texto) <= 2000),
  link       text CHECK (link IS NULL OR length(link) <= 300),
  importante boolean NOT NULL DEFAULT false,
  whatsapp   boolean NOT NULL DEFAULT false,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  lido_em    timestamptz
);
CREATE INDEX IF NOT EXISTS aviso_casa ON aviso (casa_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS aviso_nao_lido ON aviso (casa_id) WHERE lido_em IS NULL;
