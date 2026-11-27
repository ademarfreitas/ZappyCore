-- 079: Programa Parceiro Contábil — rastreamento de indicações e status do parceiro
-- O vínculo escritório↔empresa já existe (migrações 076-078). Esta migração adiciona
-- a camada de AQUISIÇÃO: como o contador chegou até nós, quem ele indicou, e o status
-- do parceiro no programa.

-- Status do parceiro no programa
CREATE TABLE IF NOT EXISTS parceiro_programa (
  parceiro_id UUID PRIMARY KEY REFERENCES parceiro(id),
  status TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'pausado', 'inativo')),
  -- limite de empresas gratuitas no programa (padrão 10)
  limite_gratis INT NOT NULL DEFAULT 10,
  -- quantas empresas ativas ele tem vinculadas agora (atualizado por trigger/gatilho)
  empresas_vinculadas INT NOT NULL DEFAULT 0,
  -- código único de indicação do parceiro (ex: "CONTADOR-ABC") para links /parceiro/r/<codigo>
  codigo_indicacao TEXT UNIQUE,
  -- origem do parceiro: como ele nos conheceu
  origem TEXT, -- 'email_frio', 'webinar', 'indicacao', 'organico', 'evento'
  -- quem fez o primeiro contato interno
  responsavel_interno TEXT,
  -- datas
  entrou_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  pausado_em TIMESTAMPTZ,
  saida_em TIMESTAMPTZ,
  ultimo_login_em TIMESTAMPTZ
);

-- Cada empresa que entrou pelo link de indicação de um parceiro
CREATE TABLE IF NOT EXISTS parceiro_indicacao (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parceiro_id UUID NOT NULL REFERENCES parceiro_programa(parceiro_id),
  casa_id UUID NOT NULL REFERENCES casa(id),
  -- quando o clique no link de indicação aconteceu
  clicado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- quando a empresa se cadastrou (pode ser dias depois do clique)
  cadastrado_em TIMESTAMPTZ,
  -- quando a empresa pagou pela primeira vez
  primeiro_pagamento_em TIMESTAMPTZ,
  -- plano no momento do primeiro pagamento
  plano_primeiro_pagamento TEXT,
  UNIQUE(parceiro_id, casa_id)
);

-- Índice para buscar indicações por parceiro rapidamente
CREATE INDEX IF NOT EXISTS idx_parceiro_indicacao_parceiro ON parceiro_indicacao(parceiro_id);
CREATE INDEX IF NOT EXISTS idx_parceiro_indicacao_casa ON parceiro_indicacao(casa_id);

-- View consolidada para o painel admin do programa de parceiros
CREATE OR REPLACE VIEW v_parceiro_resumo AS
SELECT
  pp.parceiro_id,
  p.nome AS escritorio_nome,
  p.email AS escritorio_email,
  pp.status,
  pp.limite_gratis,
  pp.empresas_vinculadas,
  pp.codigo_indicacao,
  pp.origem,
  pp.entrou_em,
  COUNT(pi.id) AS total_indicacoes,
  COUNT(pi.cadastrado_em) AS convertidas,
  COUNT(pi.primeiro_pagamento_em) AS pagantes,
  pp.ultimo_login_em
FROM parceiro_programa pp
JOIN parceiro p ON p.id = pp.parceiro_id
LEFT JOIN parceiro_indicacao pi ON pi.parceiro_id = pp.parceiro_id
GROUP BY pp.parceiro_id, p.nome, p.email, pp.status, pp.limite_gratis,
         pp.empresas_vinculadas, pp.codigo_indicacao, pp.origem, pp.entrou_em, pp.ultimo_login_em;