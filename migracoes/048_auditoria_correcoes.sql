-- Correções da AUDITORIA-2026-10-05.md.

-- 1. Subir de plano no meio do período: a diferença é uma cobrança avulsa
--    (pagamento.diferenca) e o plano novo só vale quando ela é paga.
ALTER TABLE pagamento ADD COLUMN IF NOT EXISTS diferenca boolean NOT NULL DEFAULT false;

-- 3. Estorno ou contestação tira o plano uma vez só (estornado_em).
ALTER TABLE pagamento ADD COLUMN IF NOT EXISTS estornado_em timestamptz;

-- 5. Conciliação: um lançamento casa com UMA linha do extrato. Se já houver
--    duplicata, a mais nova volta para pendente antes do índice.
UPDATE extrato_bancario e SET situacao = 'pendente', movimento_id = NULL
 WHERE movimento_id IS NOT NULL
   AND EXISTS (SELECT 1 FROM extrato_bancario x
                WHERE x.movimento_id = e.movimento_id AND x.casa_id = e.casa_id
                  AND (x.importado_em, x.id) < (e.importado_em, e.id));
CREATE UNIQUE INDEX IF NOT EXISTS extrato_um_movimento ON extrato_bancario (movimento_id) WHERE movimento_id IS NOT NULL;
