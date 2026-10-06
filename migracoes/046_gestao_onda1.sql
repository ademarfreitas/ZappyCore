-- Gestão, onda 1 (PROPOSTA-ESTRATEGICA-2026-10.md, Horizonte 1):
--
-- 1) DRE GERENCIAL COM EBITDA: cada categoria do negócio ganha o seu lugar na
--    DRE gerencial (grupo_gerencial): receita, deduções, custo variável,
--    despesa fixa ou resultado financeiro. A conta é a mesma do DRE simples
--    (competência), só que aberta até a margem de contribuição e o EBITDA.
--    Categorias novas: juros e tarifas bancárias (abaixo do EBITDA) e comissões
--    (custo variável).
-- 2) CENTRO DE CUSTO: cada empresa cria os seus (Comercial, Administrativo,
--    Operação…). O lançamento pode ter o centro; sem ele, vale o centro padrão
--    da categoria (centro_custo_categoria). A UNIDADE é a empresa do grupo
--    (multiempresa): DRE por unidade e consolidada.
-- 3) CRÉDITO DO CLIENTE: limite para vender a prazo/caderneta. Sem limite
--    (NULL) = sem trava, como sempre foi.
-- 4) VERIFICAÇÃO EM DUAS ETAPAS (TOTP): segredo cifrado, último passo usado
--    (o mesmo código não vale duas vezes) e quando foi ativada.

ALTER TABLE categoria ADD COLUMN IF NOT EXISTS grupo_gerencial text;
ALTER TABLE categoria DROP CONSTRAINT IF EXISTS categoria_grupo_gerencial;
ALTER TABLE categoria ADD CONSTRAINT categoria_grupo_gerencial
  CHECK (grupo_gerencial IS NULL OR grupo_gerencial IN ('receita', 'deducao', 'custo_variavel', 'despesa_fixa', 'financeiro', 'fora'));

INSERT INTO categoria (id, rotulo, escopo, tipo_dre) VALUES
  ('juros_tarifas', 'Juros e tarifas bancárias', 'negocio', 'despesa'),
  ('comissoes', 'Comissões de venda', 'negocio', 'custo')
ON CONFLICT (id) DO NOTHING;

UPDATE categoria SET grupo_gerencial = 'receita' WHERE id = 'venda';
UPDATE categoria SET grupo_gerencial = 'deducao' WHERE id IN ('impostos', 'devolucao');
UPDATE categoria SET grupo_gerencial = 'custo_variavel' WHERE id IN ('mercadoria', 'servico_terceiro', 'taxas_cartao', 'transporte_neg', 'comissoes');
UPDATE categoria SET grupo_gerencial = 'despesa_fixa' WHERE id IN ('pessoal_neg', 'prolabore', 'estrutura', 'marketing', 'outros_neg', 'quebra_caixa');
UPDATE categoria SET grupo_gerencial = 'financeiro' WHERE id = 'juros_tarifas';
UPDATE categoria SET grupo_gerencial = 'fora' WHERE id = 'transferencia_neg';
-- o que sobrar do negócio sem grupo: pelo tipo do DRE simples
UPDATE categoria SET grupo_gerencial = CASE tipo_dre WHEN 'receita' THEN 'receita' WHEN 'custo' THEN 'custo_variavel' ELSE 'despesa_fixa' END
 WHERE escopo = 'negocio' AND grupo_gerencial IS NULL;

CREATE TABLE IF NOT EXISTS centro_custo (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id   uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  nome      text NOT NULL CHECK (length(nome) BETWEEN 1 AND 60),
  ativo     boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (casa_id, nome)
);
CREATE TABLE IF NOT EXISTS centro_custo_categoria (
  casa_id   uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  categoria text NOT NULL,
  centro_id uuid NOT NULL REFERENCES centro_custo (id) ON DELETE CASCADE,
  PRIMARY KEY (casa_id, categoria)
);
ALTER TABLE movimento ADD COLUMN IF NOT EXISTS centro_custo_id uuid REFERENCES centro_custo (id) ON DELETE SET NULL;

ALTER TABLE cliente ADD COLUMN IF NOT EXISTS limite_credito numeric(14,2);
ALTER TABLE cliente DROP CONSTRAINT IF EXISTS cliente_limite_credito;
ALTER TABLE cliente ADD CONSTRAINT cliente_limite_credito CHECK (limite_credito IS NULL OR limite_credito >= 0);

ALTER TABLE pessoa ADD COLUMN IF NOT EXISTS mfa_segredo bytea;
ALTER TABLE pessoa ADD COLUMN IF NOT EXISTS mfa_chave smallint;
ALTER TABLE pessoa ADD COLUMN IF NOT EXISTS mfa_ultimo_passo bigint;
ALTER TABLE pessoa ADD COLUMN IF NOT EXISTS mfa_ativo_em timestamptz;

-- o desafio da segunda etapa: 5 minutos, 5 tentativas, uso único (só o hash do token)
CREATE TABLE IF NOT EXISTS mfa_desafio (
  token_hash text PRIMARY KEY,
  pessoa_id  uuid NOT NULL REFERENCES pessoa (id) ON DELETE CASCADE,
  casa_id    uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  tentativas smallint NOT NULL DEFAULT 0,
  expira_em  timestamptz NOT NULL,
  usado_em   timestamptz
);
