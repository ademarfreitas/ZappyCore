-- Contador e impostos: o que o sistema precisa para fechar o mês, gerar o
-- relatório do MEI, as bases do IR e o link do contador.
--
-- 1) REGIME: como a empresa paga imposto. NULL = o sistema deduz (MEI marcado
--    no cadastro → mei; CNPJ → simples; CPF → autonomo). O dono corrige na tela.
-- 2) CONTADOR: nome e contato, para o link e para o texto "mande ao seu contador".
-- 3) PRÓ-LABORE: categoria de saída do negócio. É o "salário" do dono — despesa
--    da empresa e rendimento tributável dele. Sem ela, a retirada do dono ia para
--    "Pessoal" junto com a folha, e o IR do dono saía errado.
-- 4) ACESSO DO CONTADOR: link só de leitura, com prazo, revogável e com registro
--    de acesso. Guarda só o hash do código (o código em si só existe no link).

ALTER TABLE casa ADD COLUMN IF NOT EXISTS regime_tributario text;
ALTER TABLE casa ADD CONSTRAINT casa_regime_tributario
  CHECK (regime_tributario IS NULL OR regime_tributario IN ('mei', 'simples', 'presumido', 'real', 'autonomo')) NOT VALID;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS contador_nome     text;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS contador_email    text;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS contador_telefone text;
ALTER TABLE casa ADD CONSTRAINT casa_contador_tamanhos
  CHECK (length(coalesce(contador_nome, '')) <= 80 AND length(coalesce(contador_email, '')) <= 120 AND length(coalesce(contador_telefone, '')) <= 20) NOT VALID;

-- 5) NATUREZA DA RECEITA: o produto vendido é revenda ou fabricação própria
--    (MEI e Simples separam comércio de indústria); e a venda digitada sem item
--    ("vendi 80 pra Juliana") é produto ou serviço. NULL = pergunta na tela.
ALTER TABLE casa ADD COLUMN IF NOT EXISTS produtos_origem text;
ALTER TABLE casa ADD CONSTRAINT casa_produtos_origem CHECK (produtos_origem IS NULL OR produtos_origem IN ('revenda', 'industria')) NOT VALID;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS natureza_padrao text;
ALTER TABLE casa ADD CONSTRAINT casa_natureza_padrao CHECK (natureza_padrao IS NULL OR natureza_padrao IN ('revenda', 'industria', 'servico')) NOT VALID;

INSERT INTO categoria (id, rotulo, escopo) VALUES ('prolabore', 'Pró-labore (retirada do dono)', 'negocio')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS acesso_contador (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id          uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  token_hash       text NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  criado_em        timestamptz NOT NULL DEFAULT now(),
  expira_em        timestamptz NOT NULL,
  revogado_em      timestamptz,
  ultimo_acesso_em timestamptz,
  acessos          integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS acesso_contador_casa ON acesso_contador (casa_id, criado_em DESC);
