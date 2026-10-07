-- Estoque entre lojas (transferencia.js): as filiais são empresas do grupo
-- (casa.matriz_id), cada uma com o seu estoque. A transferência sai da origem
-- na hora (fica "em trânsito") e entra no destino quando a loja confirma que
-- recebeu; cancelar devolve à origem. O produto no destino é achado pelo
-- código de barras ou pelo nome — ou criado igual ao da origem.

CREATE TABLE IF NOT EXISTS estoque_transferencia (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero        integer NOT NULL,
  origem_id     uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  destino_id    uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  situacao      text NOT NULL DEFAULT 'enviada' CHECK (situacao IN ('enviada', 'recebida', 'cancelada')),
  observacao    text CHECK (observacao IS NULL OR length(observacao) <= 300),
  enviada_por   uuid,
  recebida_por  uuid,
  criada_em     timestamptz NOT NULL DEFAULT now(),
  fechada_em    timestamptz,
  CHECK (origem_id <> destino_id),
  UNIQUE (origem_id, numero)
);
CREATE INDEX IF NOT EXISTS estoque_transferencia_destino ON estoque_transferencia (destino_id, situacao);

CREATE TABLE IF NOT EXISTS estoque_transferencia_item (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transferencia_id uuid NOT NULL REFERENCES estoque_transferencia (id) ON DELETE CASCADE,
  produto_id      uuid REFERENCES produto (id) ON DELETE SET NULL,
  produto_destino_id uuid REFERENCES produto (id) ON DELETE SET NULL,
  nome            text NOT NULL,
  codigo_barras   text,
  quantidade      numeric(14,3) NOT NULL CHECK (quantidade > 0),
  custo           numeric(14,2) NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS estoque_transferencia_item_t ON estoque_transferencia_item (transferencia_id);
