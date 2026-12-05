-- 082: Portal do Cliente (self-service)
-- Permite que clientes acessem seu histórico, saldo e paguem contas online

CREATE TABLE IF NOT EXISTS portal_cliente_token (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 casa_id UUID NOT NULL REFERENCES casa(id),
 pessoa_id UUID NOT NULL REFERENCES pessoa(id),
 token TEXT NOT NULL UNIQUE,
 criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
 ultimo_acesso_em TIMESTAMPTZ,
 acessos INT NOT NULL DEFAULT 0,
 ativo BOOLEAN NOT NULL DEFAULT true,
 UNIQUE(casa_id, pessoa_id)
);

CREATE INDEX IF NOT EXISTS idx_portal_cliente_token ON portal_cliente_token(token) WHERE ativo;
CREATE INDEX IF NOT EXISTS idx_portal_cliente_pessoa ON portal_cliente_token(pessoa_id) WHERE ativo;

-- View consolidada para o portal
CREATE OR REPLACE VIEW v_portal_cliente_resumo AS
SELECT
 pct.id,
 pct.casa_id,
 pct.pessoa_id,
 p.nome AS cliente_nome,
 p.telefone,
 p.email,
 pct.token,
 pct.criado_em,
 pct.ultimo_acesso_em,
 pct.acessos,
 COUNT(DISTINCT v.id) AS total_compras,
 COALESCE(SUM(v.total), 0)::float AS total_gasto,
 COALESCE(SUM(m.valor) FILTER (WHERE m.tipo = 'entrada' AND m.situacao = 'pendente'), 0)::float AS saldo_pendente,
 MAX(v.data) AS ultima_compra
FROM portal_cliente_token pct
JOIN pessoa p ON p.id = pct.pessoa_id
LEFT JOIN venda v ON v.cliente_id = pct.pessoa_id AND v.casa_id = pct.casa_id AND v.status = 'confirmada'
LEFT JOIN movimento m ON m.cliente_id = pct.pessoa_id AND m.casa_id = pct.casa_id AND m.situacao = 'pendente'
WHERE pct.ativo
GROUP BY pct.id, pct.casa_id, pct.pessoa_id, p.nome, p.telefone, p.email, pct.token, pct.criado_em, pct.ultimo_acesso_em, pct.acessos;