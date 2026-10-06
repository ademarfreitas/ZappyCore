-- Zappy Diário (documento mestre, seção 4) e alertas proativos (seção 5).
--
-- 1) casa.resumo_diario: { ligado, hora (5–12, Brasília), para: dono|gerentes }.
--    Vazio = os padrões (ligado, 7h, só o dono) — diario.js → configDoResumo.
-- 2) envio_diario: cada envio agendado sai UMA vez por empresa e dia (grava
--    antes de mandar, apaga se não saiu): duas instâncias do Cloud Run não
--    mandam em dobro.
-- 3) aviso.tipo 'alerta' não precisa de nada (o tipo é texto livre).

ALTER TABLE casa ADD COLUMN IF NOT EXISTS resumo_diario jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS envio_diario (
  casa_id    uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  tipo       text NOT NULL CHECK (tipo IN ('resumo')),
  dia        date NOT NULL,
  enviado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (casa_id, tipo, dia)
);
