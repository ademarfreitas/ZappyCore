-- Conciliação da maquininha e bancária, segunda parte (frente 4, out/2026).
--
-- 1. taxa_contratada: a taxa que a empresa contratou com a operadora, por
--    bandeira ('*' = qualquer), modalidade (débito/crédito) e faixa de
--    parcelas. O repasse compara a taxa cobrada de verdade com ela e alerta
--    quando passa (pdv/taxas-contratadas.js).
-- 2. repasse_cartao.taxa_contratada / taxa_cobrada: guardadas na hora de
--    conciliar (o contrato pode mudar depois; o alerta é sobre o de então).
-- 3. extrato_bancario.documento e origem: o CSV pode trazer o CPF/CNPJ de
--    quem pagou numa coluna; a origem diz se a linha veio do OFX ou do CSV.
-- 4. formato_extrato: como ler o CSV de cada empresa (colunas, separador,
--    data, decimal) — configurado uma vez na tela, lembrado para as próximas.
-- 5. regra_conciliacao: "se a descrição contém X, categoria Y" (conciliacao-regras.js).
--
-- Não muda dado existente: só tabelas e colunas novas (repasses antigos ficam
-- com taxa_contratada nula e não geram alerta).

CREATE TABLE IF NOT EXISTS taxa_contratada (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id      uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  bandeira     text NOT NULL CHECK (bandeira IN ('*', 'visa', 'master', 'elo', 'amex', 'hiper', 'outra')),
  modalidade   text NOT NULL CHECK (modalidade IN ('debito', 'credito')),
  parcelas_de  integer NOT NULL DEFAULT 1 CHECK (parcelas_de BETWEEN 1 AND 24),
  parcelas_ate integer NOT NULL DEFAULT 1 CHECK (parcelas_ate BETWEEN 1 AND 24),
  pct          numeric(6,3) NOT NULL CHECK (pct >= 0 AND pct <= 30),
  criado_em    timestamptz NOT NULL DEFAULT now(),
  CHECK (parcelas_ate >= parcelas_de),
  UNIQUE (casa_id, bandeira, modalidade, parcelas_de)
);

ALTER TABLE repasse_cartao ADD COLUMN IF NOT EXISTS taxa_contratada numeric(14,2);
ALTER TABLE repasse_cartao ADD COLUMN IF NOT EXISTS taxa_cobrada numeric(14,2);

ALTER TABLE extrato_bancario ADD COLUMN IF NOT EXISTS documento text CHECK (documento IS NULL OR documento ~ '^[0-9]{11,14}$');
ALTER TABLE extrato_bancario ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'ofx' CHECK (origem IN ('ofx', 'csv'));

CREATE TABLE IF NOT EXISTS formato_extrato (
  casa_id      uuid PRIMARY KEY REFERENCES casa (id) ON DELETE CASCADE,
  config       jsonb NOT NULL DEFAULT '{}',
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS regra_conciliacao (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  casa_id      uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  -- normalizado na aplicação: minúsculo, sem acento
  contem       text NOT NULL CHECK (length(contem) BETWEEN 2 AND 60),
  sentido      text NOT NULL DEFAULT 'qualquer' CHECK (sentido IN ('entrada', 'saida', 'qualquer')),
  categoria    text NOT NULL REFERENCES categoria (id),
  pessoa_id    uuid,
  criado_em    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (casa_id, contem, sentido)
);
