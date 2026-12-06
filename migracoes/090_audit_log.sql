-- 090: Comprehensive audit log for all admin actions
--
-- Records every privileged action with user, timestamp, IP, action type,
-- target resource, and outcome. Essential for insider threat detection,
-- forensic investigation, and SOC 2 compliance.
--
-- Retention: 2 years (configurable via partitioning or archival)

CREATE TABLE IF NOT EXISTS audit_log (
    id bigserial PRIMARY KEY,
    criado_em timestamptz NOT NULL DEFAULT now(),
    usuario_id uuid,              -- quem executou (NULL = sistema/job)
    usuario_nome text,            -- nome legível para relatórios
    casa_id uuid,                 -- empresa afetada (NULL = ações globais)
    acao text NOT NULL,           -- ex: 'plano_alterado', 'usuario_criado', 'dados_exportados'
    alvo_tipo text,               -- ex: 'casa', 'pessoa', 'assinatura', 'webhook'
    alvo_id text,                 -- ID do recurso afetado
    detalhes jsonb,               -- contexto adicional (antes/depois, parâmetros)
    ip text,                      -- IP de origem
    user_agent text,              -- navegador/ferramenta
    resultado text NOT NULL CHECK (resultado IN ('sucesso', 'falha', 'negado')),
    erro text                     -- mensagem de erro se resultado != 'sucesso'
);

-- Índices para consultas frequentes
CREATE INDEX IF NOT EXISTS idx_audit_log_criado_em ON audit_log(criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_casa ON audit_log(casa_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_usuario ON audit_log(usuario_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_acao ON audit_log(acao, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_resultado ON audit_log(resultado, criado_em DESC);

-- Comentários
COMMENT ON TABLE audit_log IS 'Registro de auditoria: todas as ações administrativas com usuário, timestamp, IP e resultado';
COMMENT ON COLUMN audit_log.detalhes IS 'JSON com contexto da ação: valores anteriores/novos, parâmetros usados, etc.';