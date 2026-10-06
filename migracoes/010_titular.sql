-- Direitos do titular (LGPD, art. 18) e o aceite dos termos.
--
-- casa.termos_versao / termos_em já existem desde a 001; aqui ganham o registro
-- de QUEM aceitou (o telefone), porque numa casa com mais de uma pessoa o
-- aceite é de cada uma, não da casa.
ALTER TABLE pessoa ADD COLUMN IF NOT EXISTS termos_versao text;
ALTER TABLE pessoa ADD COLUMN IF NOT EXISTS termos_em timestamptz;

-- O canal de contato do titular. A ANPD não obriga agente de pequeno porte a
-- nomear encarregado (Res. CD/ANPD nº 2/2022), mas obriga a ter canal. Pedido
-- feito pelo WhatsApp fica aqui, com prazo, até alguém responder.
--
-- Sem chave para casa de propósito: o pedido de EXCLUSÃO precisa sobreviver à
-- exclusão da casa, como prova de que foi atendido. Guarda só o telefone
-- mascarado e o tipo — nada do conteúdo financeiro.
CREATE TABLE IF NOT EXISTS solicitacao (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  telefone_final text NOT NULL,          -- só os 4 últimos dígitos
  tipo        text NOT NULL CHECK (tipo IN ('exclusao', 'exportacao', 'contato')),
  texto       text,                      -- só em 'contato': o que a pessoa escreveu
  criada_em   timestamptz NOT NULL DEFAULT now(),
  prazo       date NOT NULL,             -- 15 dias (LGPD, art. 19, II)
  atendida_em timestamptz,
  CHECK (tipo = 'contato' OR texto IS NULL)
);
CREATE INDEX IF NOT EXISTS solicitacao_aberta ON solicitacao (criada_em) WHERE atendida_em IS NULL;
